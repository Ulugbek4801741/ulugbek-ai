"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const sources = require("../modules/open-language-sources");
const { createLanguageCognition } = require("../modules/language-cognition");

test("open language sources declare Uzbek, English and Russian public corpora", () => {
  const status = sources.status();
  assert.deepEqual(status.supportedLanguages, ["uz", "en", "ru"]);
  assert.deepEqual(status.languagePriority.map(x => x.sharePercent), [60, 25, 15]);
  assert.ok(status.connectedSources.includes("tatoeba"));
  assert.ok(status.catalogSources.some(x => x.id === "universal-dependencies"));
  assert.ok(status.catalogSources.some(x => x.id === "opus"));
});

test("Tatoeba sentences retain attribution and are never factual auto-approval", () => {
  const row = sources.safeSentence({ id: 123, text: "Salom, siz bugun qanday yordam bera olasiz?", owner: { username: "sample-user" } }, "uz");
  assert.equal(row.status, "pending-review");
  assert.equal(row.license, "CC BY 2.0 FR");
  assert.equal(row.licenseUrl, "https://creativecommons.org/licenses/by/2.0/fr/");
  assert.equal(row.attribution, "sample-user");
  assert.equal(row.factualUseAllowed, false);
  assert.match(row.source, /tatoeba\.org/);
});

test("invalid or unidentifiable Tatoeba rows are rejected", () => {
  assert.equal(sources.safeSentence({ id: 0, text: "This is a sufficiently long sentence." }, "en"), null);
  assert.equal(sources.safeSentence({ id: 42, text: "short" }, "en"), null);
  assert.equal(sources.safeSentence({ id: 43, text: "This sentence has a non-compatible license and must be excluded.", license: { name: "CC BY-NC" } }, "en"), null);
});

test("sync imports bounded open sentences for all three languages as review-pending data", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-language-"));
  const file = path.join(dir, "knowledge.json");
  const calls = [];
  const fetchImpl = async url => {
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.pathname === "/robots.txt") return { ok: true, status: 200, text: async () => "User-agent: *\nAllow: /wiki/" };
    if (parsed.pathname.startsWith("/wiki/")) return { ok: true, status: 200, text: async () => "<main><div class=\"mw-parser-output\"><p>Unlicensed article body that is long enough for language pattern tests but has no license footer link.</p></div></main>" };
    const lang = parsed.searchParams.get("lang");
    const row = lang === "uzb" ? { id: 101, text: "Salom, bu o‘zbek tilidagi ochiq namuna gapidir." } :
      lang === "eng" ? { id: 202, text: "Hello, this is an open example sentence in English." } :
      { id: 303, text: "Привет, это открытое примерное предложение на русском языке." };
    return { ok: true, status: 200, text: async () => JSON.stringify({ data: [row] }) };
  };
  try {
    const result = await sources.sync({ force: true, fetchImpl, knowledgeFile: file });
    const rows = JSON.parse(await fs.readFile(file, "utf8"));
    assert.equal(calls.filter(url => new URL(url).hostname === "api.tatoeba.org").length, 51);
    assert.ok(calls.some(url => new URL(url).pathname.startsWith("/wiki/")));
    assert.deepEqual([...new Set(calls.filter(url => new URL(url).hostname === "api.tatoeba.org").map(url => new URL(url).searchParams.get("lang")))].sort(), ["eng", "rus", "uzb"]);
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map(x => x.language).sort(), ["en", "ru", "uz"]);
    assert.ok(rows.every(x => x.status === "pending-review" && x.factualUseAllowed === false));
    assert.equal(result.lastAdded, 3);
    assert.deepEqual(sources.status().maxSentencesPerLanguage,[{language:"uz",limit:600},{language:"en",limit:260},{language:"ru",limit:160}]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});


test("short open corpus sentences enter the language-pattern model, not factual knowledge", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-cognition-"));
  try {
    const engine = createLanguageCognition({ dataDir: dir });
    await engine.initialize();
    const result = await engine.trainFromEntries([{
      source: "https://tatoeba.org/en/sentences/show/90909",
      title: "Tatoeba Uzbek sentence",
      content: "Salom, bugun havo juda yaxshi.",
      language: "uz",
      agent: "AutonomousLanguageCorpusAgent",
      status: "pending-review",
      quality: "open-language-corpus-sentence-unverified",
      license: "CC BY 2.0 FR"
    }]);
    assert.equal(result.addedSources, 1);
    assert.equal(result.neuralWeightsTrained, false);
    const status = engine.status();
    assert.equal(status.factualAutoApproval, false);
    assert.equal(status.corpusSources, 1);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("Wikipedia article HTML is imported only when its footer declares CC BY-SA",async()=>{
 const fetchImpl=async url=>{
  const parsed=new URL(url);
  if(parsed.pathname==="/robots.txt")return{ok:true,status:200,text:async()=>"User-agent: *\nAllow: /wiki/"};
  return{ok:true,status:200,text:async()=>"<main><div class=\"mw-parser-output\"><p>Uzbekistan is a country in Central Asia. This long sample article body is used for the licensed corpus test and contains enough text for language pattern processing.</p></div></main><footer>Text is available under <a href=\"https://creativecommons.org/licenses/by-sa/4.0/\">Creative Commons Attribution-ShareAlike 4.0 License</a>.</footer>"};

 };
 const rows=await sources.fetchWikipediaPages("en",{fetchImpl,minRequestGapMs:0});
 assert.equal(rows.length,3);
 assert.ok(rows.every(row=>row.licenseUrl.includes("by-sa/4.0")&&row.status==="pending-review"&&row.factualUseAllowed===false));
 assert.ok(rows.every(row=>row.attribution.includes("Wikimedia contributors")));
});

test("Tatoeba fetch respects expanded per-language sentence collection caps",async()=>{
 const queryIds = new Map();
 const fetchImpl=async url=>{
  const q=new URL(url).searchParams.get("q")||"x";
  const queryIndex = queryIds.has(q) ? queryIds.get(q) : queryIds.size;
  queryIds.set(q, queryIndex);
  const base = (queryIndex + 1) * 100;
  const rows=Array.from({length:20},(_,i)=>({id:String(base+i),text:"This is a sufficiently long corpus sentence for the quota test "+q+" "+i+"."}));
  return{ok:true,status:200,text:async()=>JSON.stringify({data:rows})};
 };
 const [uz,en,ru]=await Promise.all(["uz","en","ru"].map(language=>sources.fetchTatoeba(language,{fetchImpl})));
 assert.equal(uz.length,600);
 assert.equal(en.length,260);
 assert.equal(ru.length,160);
});

test("Wikimedia robots policy honors allow rules and crawl-delay",()=>{
 const policy="User-agent: *\nDisallow: /api/\nAllow: /api/rest_v1/\nCrawl-delay: 3\nUser-agent: AnotherBot\nCrawl-delay: 20";
 assert.equal(sources.robotsPathAllowed(policy,"/api/rest_v1/page/summary/Test"),true);
 assert.equal(sources.robotsPathAllowed(policy,"/api/private"),false);
 assert.equal(sources.robotsPathAllowed("User-agent: *\nDisallow: /api/*/secret","/api/rest_v1/secret"),false);
 assert.equal(sources.robotsCrawlDelayMs(policy),3000);
});

test("Tatoeba preserves sentence-level CC0 licensing when the API provides it",()=>{
 const row=sources.safeSentence({id:987,text:"This sentence is explicitly released into the public domain.",license:{name:"CC0 1.0"},owner:{username:"cc0-author"}},"en");
 assert.equal(row.license,"CC0 1.0");
 assert.equal(row.licenseUrl,"https://creativecommons.org/publicdomain/zero/1.0/");
 assert.equal(row.author,"cc0-author");
});

test("Wikipedia article path respects its robots.txt /w and /api blocks without bypassing them",()=>{
 const policy="User-agent: *\nDisallow: /w/\nDisallow: /api/\nDisallow: /wiki/Special:";
 assert.equal(sources.robotsPathAllowed(policy,"/wiki/Uzbekistan"),true);
 assert.equal(sources.robotsPathAllowed(policy,"/w/rest.php/v1/page/Uzbekistan/with_html"),false);
 assert.equal(sources.robotsPathAllowed(policy,"/api/rest_v1/page/summary/Uzbekistan"),false);
});


test("bounded response reader cancels oversized streaming bodies without buffering them", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("123456789")); },
    cancel() { cancelled = true; }
  });
  await assert.rejects(
    sources.readResponseTextLimited({ headers: { get: () => null }, body }, 8, "Test HTML"),
    error => error.code === "ERR_RESPONSE_TOO_LARGE" && /8 byte/.test(error.message)
  );
  assert.equal(cancelled, true);
});

test("Wikipedia sync skips an oversized article and continues with later pages", async () => {
  let articleRequests = 0;
  const fetchImpl = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === "/robots.txt") {
      return { ok: true, status: 200, text: async () => "User-agent: *\nAllow: /wiki/" };
    }
    if (parsed.pathname.startsWith("/wiki/") && articleRequests++ === 0) {
      return {
        ok: true, status: 200,
        headers: { get: name => name.toLowerCase() === "content-length" ? String(9 * 1024 * 1024) : null },
        body: { cancel: async () => {} }
      };
    }
    return {
      ok: true, status: 200,
      text: async () => "<main><div class=\"mw-parser-output\"><p>This licensed article has enough text to be retained as a safe language corpus sample and should continue after another page was too large.</p></div></main><footer><a href=\"https://creativecommons.org/licenses/by-sa/4.0/\">CC BY-SA 4.0</a></footer>"
    };
  };
  const rows = await sources.fetchWikipediaPages("uz", { fetchImpl, minRequestGapMs: 0 });
  assert.equal(rows.length, 2);
  assert.ok(rows.every(row => row.licenseUrl.includes("by-sa/4.0")));
  assert.match(sources.status().lastWikipediaError, /skipped: exceeds 8 MiB safety limit/);
});

test("Wikipedia cleaner removes infobox template serialization and rejects contaminated article text", () => {
  const raw = '<main><div class="mw-parser-output"><table class="infobox"><tr><td>{"wt":"Uzbekistan"}</td></tr></table><p>Uzbekistan is a country in Central Asia. It has a long history and many regions. The country has a rich culture, language, and historical cities that are studied by researchers.</p><div class="navbox">Navigation links</div><sup class="reference">[1]</sup></div></main>';
  const cleaned = sources.cleanWikiHtml(raw);
  assert.match(cleaned, /Uzbekistan is a country in Central Asia/);
  assert.doesNotMatch(cleaned, /wt|infobox|navbox|Navigation links|\{\{|\}\}/i);
  assert.equal(sources.isQualityWikiText(cleaned), true);
  assert.equal(sources.isQualityWikiText('{"wt":"template"} | title = raw markup'), false);
});


test("Tatoeba searches are parallel but globally bounded and rate paced", async () => {
  let active = 0, peak = 0;
  const fetchImpl = async url => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, 20));
    active -= 1;
    const query = new URL(url).searchParams.get("q") || "x";
    return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ id: String(query.charCodeAt(0) + Math.floor(Math.random()*1000000)), text: "This is a sufficiently long sentence for testing parallel Tatoeba corpus requests." }] }) };
  };
  await sources.fetchTatoeba("en", { fetchImpl });
  assert.ok(peak > 1, "more than one Tatoeba request should overlap");
  assert.ok(peak <= 8, "the global concurrency limit must not be exceeded");
  assert.equal(sources.status().parallelCollection, true);
  assert.equal(sources.status().maxConcurrentRequests, 8);\n  assert.ok(sources.status().lastSyncMetrics === undefined || sources.status().lastSyncMetrics.entriesPerMinute >= 0);
});
