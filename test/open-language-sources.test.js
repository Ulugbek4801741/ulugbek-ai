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
    if (parsed.pathname === "/robots.txt") return { ok: true, status: 200, text: async () => "User-agent: *\nAllow: /w/rest.php/\nAllow: /api/rest_v1/" };
    if (parsed.pathname.startsWith("/w/rest.php/")) return { ok: true, status: 200, text: async () => JSON.stringify({ title: "Unlicensed test page", license: { url: "https://example.org/license", title: "Unknown" } }) };
    if (parsed.pathname.startsWith("/api/rest_v1/")) return { ok: true, status: 200, text: async () => JSON.stringify({ extract: "A sufficiently long Wikipedia summary used only as a mocked test response and not imported without a verified page license." }) };
    const lang = parsed.searchParams.get("lang");
    const row = lang === "uzb" ? { id: 101, text: "Salom, bu o‘zbek tilidagi ochiq namuna gapidir." } :
      lang === "eng" ? { id: 202, text: "Hello, this is an open example sentence in English." } :
      { id: 303, text: "Привет, это открытое примерное предложение на русском языке." };
    return { ok: true, status: 200, text: async () => JSON.stringify({ data: [row] }) };
  };
  try {
    const result = await sources.sync({ force: true, fetchImpl, knowledgeFile: file });
    const rows = JSON.parse(await fs.readFile(file, "utf8"));
    assert.equal(calls.filter(url => new URL(url).hostname === "api.tatoeba.org").length, 18);
    assert.ok(calls.some(url => url.includes("/w/rest.php/v1/page/")));
    assert.deepEqual([...new Set(calls.filter(url => new URL(url).hostname === "api.tatoeba.org").map(url => new URL(url).searchParams.get("lang")))].sort(), ["eng", "rus", "uzb"]);
    assert.equal(rows.length, 3);
    assert.deepEqual(rows.map(x => x.language).sort(), ["en", "ru", "uz"]);
    assert.ok(rows.every(x => x.status === "pending-review" && x.factualUseAllowed === false));
    assert.equal(result.lastAdded, 3);
    assert.deepEqual(sources.status().maxSentencesPerLanguage,[{language:"uz",limit:120},{language:"en",limit:50},{language:"ru",limit:30}]);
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

test("Wikipedia REST summaries are imported only when per-page CC BY-SA metadata is present",async()=>{
 const fetchImpl=async url=>{
  const parsed=new URL(url);
  if(parsed.pathname==="/robots.txt")return{ok:true,status:200,text:async()=>"User-agent: *\nAllow: /w/rest.php/\nAllow: /api/rest_v1/"};
  if(parsed.pathname.startsWith("/w/rest.php/"))return{ok:true,status:200,text:async()=>JSON.stringify({title:"Uzbekistan",key:"Uzbekistan",license:{url:"https://creativecommons.org/licenses/by-sa/4.0/",title:"CC BY-SA 4.0"},latest:{timestamp:"2026-01-01T00:00:00Z"},html:"<p>Uzbekistan is a country in Central Asia. This long sample summary is used for the licensed corpus test and contains enough text for language pattern processing.</p>"})};
  return{ok:true,status:200,text:async()=>JSON.stringify({title:"Uzbekistan",extract:"Uzbekistan is a country in Central Asia. This long sample summary is used for the licensed corpus test and contains enough text for language pattern processing.",content_urls:{desktop:{page:"https://en.wikipedia.org/wiki/Uzbekistan"}}})};
 };
 const rows=await sources.fetchWikipediaPages("en",{fetchImpl,minRequestGapMs:0});
 assert.equal(rows.length,3);
 assert.ok(rows.every(row=>row.licenseUrl.includes("by-sa/4.0")&&row.status==="pending-review"&&row.factualUseAllowed===false));
 assert.ok(rows.every(row=>row.attribution.includes("Wikimedia contributors")));
});

test("Tatoeba fetch respects per-language 60/25/15 sentence collection caps",async()=>{
 const fetchImpl=async url=>{
  const q=new URL(url).searchParams.get("q")||"x";
  const base=Array.from(q).reduce((sum,ch)=>sum+ch.charCodeAt(0),0)*100;
  const rows=Array.from({length:20},(_,i)=>({id:String(base+i),text:"This is a sufficiently long corpus sentence for the quota test "+q+" "+i+"."}));
  return{ok:true,status:200,text:async()=>JSON.stringify({data:rows})};
 };
 const [uz,en,ru]=await Promise.all(["uz","en","ru"].map(language=>sources.fetchTatoeba(language,{fetchImpl})));
 assert.equal(uz.length,120);
 assert.equal(en.length,50);
 assert.equal(ru.length,30);
});

test("Wikimedia robots policy honors allow rules and crawl-delay",()=>{
 const policy="User-agent: *\\nDisallow: /api/\\nAllow: /api/rest_v1/\\nCrawl-delay: 3\\nUser-agent: AnotherBot\\nCrawl-delay: 20";
 assert.equal(sources.robotsPathAllowed(policy,"/api/rest_v1/page/summary/Test"),true);
 assert.equal(sources.robotsPathAllowed(policy,"/api/private"),false);
 assert.equal(sources.robotsPathAllowed("User-agent: *\\nDisallow: /api/*/secret","/api/rest_v1/secret"),false);
 assert.equal(sources.robotsCrawlDelayMs(policy),3000);
});

test("Tatoeba preserves sentence-level CC0 licensing when the API provides it",()=>{
 const row=sources.safeSentence({id:987,text:"This sentence is explicitly released into the public domain.",license:{name:"CC0 1.0"},owner:{username:"cc0-author"}},"en");
 assert.equal(row.license,"CC0 1.0");
 assert.equal(row.licenseUrl,"https://creativecommons.org/publicdomain/zero/1.0/");
 assert.equal(row.author,"cc0-author");
});
