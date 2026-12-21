"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const DATA_DIR = path.resolve(process.env.ULUGBEK_DATA_DIR || path.join(__dirname, "..", "data"));
const KNOWLEDGE_FILE = path.join(DATA_DIR, "knowledge.json");
const REFRESH_MS = 60 * 1000;
const WIKIPEDIA_TITLES = { uz:["Oʻzbekiston","Buxoro","Sunʼiy intellekt"], en:["Uzbekistan","Bukhara","Artificial intelligence"], ru:["Узбекистан","Бухара","Искусственный интеллект"] };
const wikiRobotsCache = new Map();
const wikiCrawlDelayMs = new Map();
const MAX_PER_LANGUAGE = 600;
const TATOEBA_REQUEST_GAP_MS = 100;
const TATOEBA_MAX_CONCURRENT_REQUESTS = 8;
let tatoebaActiveRequests = 0;
let tatoebaRequestQueue = [];
let tatoebaStartQueue = Promise.resolve();
let tatoebaLastRequestStartedAt = 0;
async function acquireTatoebaSlot() {
  if (tatoebaActiveRequests >= TATOEBA_MAX_CONCURRENT_REQUESTS) await new Promise(resolve => tatoebaRequestQueue.push(resolve));
  tatoebaActiveRequests++;
}
function releaseTatoebaSlot() {
  tatoebaActiveRequests = Math.max(0, tatoebaActiveRequests - 1);
  const next = tatoebaRequestQueue.shift();
  if (next) next();
}
async function paceTatoebaRequest() {
  const previous = tatoebaStartQueue;
  let unlock;
  tatoebaStartQueue = new Promise(resolve => { unlock = resolve; });
  await previous;
  const delay = Math.max(0, tatoebaLastRequestStartedAt + TATOEBA_REQUEST_GAP_MS - Date.now());
  if (delay) await wait(delay);
  tatoebaLastRequestStartedAt = Date.now();
  unlock();
}
const LANGUAGE_CONFIG = [
  { code: "uz", api: "uzb", queries: ["salom", "rahmat", "bugun", "kitob", "yaxshi", "kerak", "men", "siz", "vaqt", "ish", "oila", "maktab", "ta'lim", "do'st", "uy", "shahar", "suv", "non", "bola", "ona", "ota", "kun", "kecha", "ertaga", "yordam", "sevgi", "dunyo", "til", "so'z", "o'qish", "o'zbekiston", "buxoro", "tarix", "madaniyat", "tabiat", "fan", "matematika", "informatika", "dasturlash", "kompyuter", "internet", "sun'iy intellekt", "texnologiya", "muhandis", "biznes", "savdo", "iqtisod", "huquq", "sog'liq", "dehqonchilik", "mashina", "transport", "grammatika", "imlo", "lug'at", "sheva", "maqol", "hikoya", "ertak", "kasb"], name: "O‘zbekcha", share: 85, maxSentences: 1200 },
  { code: "en", api: "eng", queries: ["hello", "thanks", "today", "book", "good", "please", "people", "work", "family", "school", "time", "learn", "world"], name: "English", share: 10, maxSentences: 260 },
  { code: "ru", api: "rus", queries: ["привет", "спасибо", "сегодня", "книга", "хорошо", "пожалуйста", "люди", "работа"], name: "Русский", share: 5, maxSentences: 160 }
];
const SOURCE_CATALOG = [
  { id: "tatoeba", name: "Tatoeba", kind: "parallel-sentences-api", url: "https://api.tatoeba.org/v1/sentences", languages: ["uz","en","ru"], license: "Tatoeba text: CC BY 2.0 FR by default; CC0 1.0 where the sentence API reports it", mode: "api-sync", factualUse: false },
  { id: "universal-dependencies", name: "Universal Dependencies", kind: "annotated-grammar-treebanks", url: "https://universaldependencies.org/", languages: ["uz","en","ru"], license: "Each treebank has its own license; check before importing", mode: "catalog-only-until-license-checked", factualUse: false },
  { id: "opus", name: "OPUS", kind: "parallel-corpora", url: "https://opus.nlpl.eu/", languages: ["uz","en","ru"], license: "Varies by constituent corpus; check each corpus license", mode: "catalog-only-until-license-checked", factualUse: false },
  { id: "leipzig-corpora", name: "Leipzig Corpora Collection", kind: "monolingual-corpora", url: "https://corpora.uni-leipzig.de/", languages: ["uz","en","ru"], license: "Check dataset-specific terms before download", mode: "catalog-only-until-license-checked", factualUse: false },
  { id: "wikipedia-article-html", name: "Wikipedia article HTML", kind: "licensed-encyclopedia-article-text", url: "https://www.wikipedia.org/", languages: ["uz","en","ru"], license: "Only article pages whose visible license footer reports CC BY-SA 3.0/4.0 are accepted; attribution retained", mode: "robots-allowed-article-html-with-license-footer-check", factualUse: false }
];
let lastSyncAt = null;
let lastError = null;
let lastAdded = 0;
let running = false;
let lastCounts = { uz: 0, en: 0, ru: 0 };
let lastSyncMetrics = { rawResults: 0, uniqueSentences: 0, acceptedNewEntries: 0, requestCount: 0, durationMs: 0, entriesPerMinute: 0 };
let lastWikipediaSyncAt = null;
let lastWikipediaFetched = 0;
let lastWikipediaError = null;

function clean(value, max = 1200) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim().slice(0, max);
}
function safeSentence(item, language) {
  const text = clean(item?.text || item?.sentence || "", 1200);
  if (text.length < 12 || text.length > 1200 || /(?:<script|javascript:|api[_ -]?key|password|secret token)/iu.test(text)) return null;
  const id = String(item?.id || item?.sentence_id || "").replace(/[^0-9]/g, "");
  if (!id) return null;
  const username = clean(item?.owner?.username || item?.user?.username || item?.username || "Tatoeba contributor", 100);
  const rawLicense = item?.license?.name || item?.license?.title || item?.license?.label || item?.license?.url || item?.license || "";
  const licenseText = String(rawLicense);
  const isCc0 = /CC0|public domain|publicdomain\/zero\/1\.0/i.test(licenseText);
  const isCcBy = /CC[ -]BY\s*2\.0\s*(?:FR|France)?|creativecommons\.org\/licenses\/by\/2\.0\/fr|attribution 2\.0 france/i.test(licenseText);
  if (rawLicense && !isCc0 && !isCcBy) return null;
  const license = isCc0 ? "CC0 1.0" : "CC BY 2.0 FR";
  const licenseUrl = isCc0 ? "https://creativecommons.org/publicdomain/zero/1.0/" : "https://creativecommons.org/licenses/by/2.0/fr/";
  return {
    id: crypto.createHash("sha256").update("tatoeba:" + id + ":" + language).digest("hex"),
    title: "Tatoeba " + language.toUpperCase() + " sentence #" + id,
    content: text,
    source: "https://tatoeba.org/en/sentences/show/" + id,
    language,
    agent: "AutonomousLanguageCorpusAgent",
    status: "pending-review",
    quality: "open-language-corpus-sentence-unverified",
    license,
    licenseUrl,
    author: username,
    attribution: username,
    factualUseAllowed: false,
    trainingScope: "language-patterns-only",
    createdAt: new Date().toISOString()
  };
}
async function readKnowledge(file = KNOWLEDGE_FILE) {
  try {
    const data = JSON.parse(await fs.readFile(file, "utf8"));
    return Array.isArray(data) ? data : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
async function writeKnowledge(items, file = KNOWLEDGE_FILE) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = file + ".language.tmp";
  await fs.writeFile(temp, JSON.stringify(items.slice(-2000), null, 2), { mode: 0o600 });
  await fs.rename(temp, file);
}
async function fetchTatoeba(language, options = {}) {
  const config = LANGUAGE_CONFIG.find(item => item.code === language);
  if (!config) throw new Error("Unsupported language");
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const queries = Array.isArray(config.queries) && config.queries.length ? config.queries : [config.query].filter(Boolean);
  const queryResults = await Promise.all(queries.map(async query => {
    await acquireTatoebaSlot();
    try {
      const url = new URL("https://api.tatoeba.org/v1/sentences");
      url.searchParams.set("lang", config.api);
      url.searchParams.set("q", query);
      url.searchParams.set("sort", "relevance");
      url.searchParams.set("limit", "20");
      url.searchParams.set("showtrans", "all");
      await paceTatoebaRequest();
      const response = await fetchImpl(url.href, {
        headers: { Accept: "application/json", "User-Agent": "ULUGBEK-AI-Language-Corpus/1.0 (open dataset learning)" },
        redirect: "error",
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) throw new Error("Tatoeba HTTP " + response.status);
      const raw = await response.text();
      if (Buffer.byteLength(raw, "utf8") > 1_000_000) throw new Error("Tatoeba response too large");
      const payload = JSON.parse(raw);
      const rows = Array.isArray(payload.data) ? payload.data :
        Array.isArray(payload.results) ? payload.results :
        Array.isArray(payload.sentences) ? payload.sentences : [];
      if (options.metrics) { options.metrics.rawResults += rows.length; options.metrics.requestCount += 1; }
      return rows;
    } finally {
      releaseTatoebaSlot();
    }
  }));
  const collected = [];
  const seen = new Set();
  for (const rows of queryResults) {
    for (const item of rows) {
      const row = safeSentence(item, language);
      if (!row || seen.has(row.id)) continue;
      seen.add(row.id);
      collected.push(row);
      if (collected.length >= (config.maxSentences || MAX_PER_LANGUAGE)) return collected;
    }
  }
  return collected;
}

function wait(ms) { return new Promise(resolve => setTimeout(resolve, Math.max(0, ms))); }

const MAX_WIKIPEDIA_HTML_BYTES = 8 * 1024 * 1024;
async function readResponseTextLimited(response, maxBytes, label = "Response") {
  const limitLabel = maxBytes % (1024 * 1024) === 0 ? (maxBytes / (1024 * 1024)) + " MiB" : maxBytes + " byte";
  const declaredLength = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    try { await response.body?.cancel?.(); } catch (_) {}
    const error = new Error(label + " skipped: exceeds " + limitLabel + " safety limit");
    error.code = "ERR_RESPONSE_TOO_LARGE";
    throw error;
  }
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let output = "";
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > maxBytes) {
          try { await reader.cancel(); } catch (_) {}
          const error = new Error(label + " skipped: exceeds " + limitLabel + " safety limit");
          error.code = "ERR_RESPONSE_TOO_LARGE";
          throw error;
        }
        output += decoder.decode(part.value, { stream: true });
      }
      return output + decoder.decode();
    } finally {
      try { reader.releaseLock(); } catch (_) {}
    }
  }
  const raw = await response.text();
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    const error = new Error(label + " skipped: exceeds " + limitLabel + " safety limit");
    error.code = "ERR_RESPONSE_TOO_LARGE";
    throw error;
  }
  return raw;
}
function parseRobotsGroups(text) {
  const groups=[];let group=null;
  for(const raw of String(text||"").split(/\r?\n/)){
    const line=raw.split("#",1)[0].trim();if(!line||!line.includes(":"))continue;
    const at=line.indexOf(":"),key=line.slice(0,at).trim().toLowerCase(),value=line.slice(at+1).trim();
    if(key==="user-agent"){
      if(!group||group.directivesStarted){group={agents:[],rules:[],delayMs:0,directivesStarted:false};groups.push(group);}
      group.agents.push(value.toLowerCase());
    }else if(group&&key==="crawl-delay"){
      group.directivesStarted=true;const seconds=Number(value);
      if(Number.isFinite(seconds)&&seconds>=0)group.delayMs=Math.max(group.delayMs,Math.min(seconds*1000,60*60*1000));
    }else if(group&&(key==="allow"||key==="disallow")){
      group.directivesStarted=true;if(value)group.rules.push({allow:key==="allow",path:value});
    }
  }
  return groups;
}
function matchingRobotsGroups(groups) {
  const product="ulugbek-ai-language-corpus";
  const matches=groups.filter(group=>group.agents.some(agent=>{
    const token=String(agent||"").toLowerCase().split("/",1)[0].split(" ")[0];
    return token&&product.startsWith(token);
  }));
  return matches.length?matches:groups.filter(group=>group.agents.includes("*"));
}
function robotsPatternMatches(pattern,targetPath) {
  const anchored=pattern.endsWith("$");
  const parts=(anchored?pattern.slice(0,-1):pattern).split("*");
  let position=0;
  for(let index=0;index<parts.length;index++){
    const part=parts[index];
    const found=targetPath.indexOf(part,position);
    if(found<0||(index===0&&found!==0))return false;
    position=found+part.length;
  }
  return !anchored||position===targetPath.length;
}
function robotsPathAllowed(text,targetPath) {
  const groups=matchingRobotsGroups(parseRobotsGroups(text));
  const rules=groups.flatMap(group=>group.rules)
    .filter(rule=>robotsPatternMatches(rule.path,targetPath))
    .sort((a,b)=>b.path.length-a.path.length||Number(b.allow)-Number(a.allow));
  return !rules.length||rules[0].allow;
}
function robotsCrawlDelayMs(text) {
  return matchingRobotsGroups(parseRobotsGroups(text)).reduce((max,group)=>Math.max(max,group.delayMs),0);
}
async function wikiRequest(url, fetchImpl, minGapMs) {
  const host=new URL(url).hostname;
  const effectiveGap=Math.max(minGapMs,wikiCrawlDelayMs.get(host)||0);
  const delay=Math.max(0,(wikiRequest.lastAt||0)+effectiveGap-Date.now());
  if(delay)await wait(delay);
  const isRobots=url.endsWith("/robots.txt");
  const response=await fetchImpl(url,{headers:{Accept:isRobots?"text/plain":"application/json","User-Agent":"ULUGBEK-AI-Language-Corpus/1.0 (https://ulugbek-ai1.onrender.com; open licensed corpus research)"},redirect:"error",signal:AbortSignal.timeout(12000)});
  wikiRequest.lastAt=Date.now();
  if(response.status===403||response.status===429)throw new Error("Wikimedia HTTP "+response.status+"; requests paused");
  if(!response.ok)throw new Error("Wikimedia HTTP "+response.status);
  const raw=await readResponseTextLimited(response, 1_000_000, "Wikimedia response");
  return isRobots?raw:JSON.parse(raw);
}
async function wikipediaRobotsAllows(host, targetPath, fetchImpl, minGapMs) {
  if(!wikiRobotsCache.has(host)){
    const promise=(async()=>{
      try{return await wikiRequest("https://"+host+"/robots.txt",fetchImpl,minGapMs);}
      catch(error){if(String(error.message||error).includes("HTTP 404"))return "";throw error;}
    })();
    wikiRobotsCache.set(host,promise);
    promise.catch(()=>{if(wikiRobotsCache.get(host)===promise)wikiRobotsCache.delete(host);});
  }
  const text=await wikiRobotsCache.get(host);
  wikiCrawlDelayMs.set(host,robotsCrawlDelayMs(text));
  return robotsPathAllowed(text,targetPath);
}
async function wikiHtmlRequest(url,fetchImpl,minGapMs) {
  const host=new URL(url).hostname;
  const effectiveGap=Math.max(minGapMs,wikiCrawlDelayMs.get(host)||0);
  const delay=Math.max(0,(wikiRequest.lastAt||0)+effectiveGap-Date.now());
  if(delay)await wait(delay);
  const response=await fetchImpl(url,{headers:{Accept:"text/html","User-Agent":"ULUGBEK-AI-Language-Corpus/1.0 (https://ulugbek-ai1.onrender.com; open licensed corpus research)"},redirect:"error",signal:AbortSignal.timeout(12000)});
  wikiRequest.lastAt=Date.now();
  if(response.status===403||response.status===429)throw new Error("Wikimedia HTTP "+response.status+"; requests paused");
  if(!response.ok)throw new Error("Wikimedia HTTP "+response.status);
  return readResponseTextLimited(response, MAX_WIKIPEDIA_HTML_BYTES, "Wikimedia HTML");
}
function extractWikipediaLicense(html) {
  const matches=[...String(html||"").matchAll(/href=["']((?:https?:)?\/\/creativecommons\.org\/licenses\/by-sa\/(3\.0|4\.0)\/?[^"']*)["']/gi)];
  const match=matches[matches.length-1];
  if(!match)return null;
  const licenseUrl=match[1].startsWith("//")?"https:"+match[1]:match[1];
  return {licenseUrl,license:"Creative Commons Attribution-ShareAlike "+match[2]};
}
function extractWikipediaArticleHtml(html) {
  const value=String(html||"");
  const marker=value.indexOf("mw-parser-output");
  if(marker<0)return value;
  const start=value.lastIndexOf("<div",marker);
  const end=value.indexOf("</main>",marker);
  return value.slice(start>=0?start:marker,end>marker?end:undefined);
}
function cleanWikiHtml(value,max=12000) {
  const decode=value=>String(value||"")
    .replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"')
    .replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">")
    .replace(/&ndash;/gi,"–").replace(/&mdash;/gi,"—").replace(/&hellip;/gi,"…")
    .replace(/&#(\d+);/g,(_,n)=>{const code=Number(n);return code>0&&code<=0x10ffff?String.fromCodePoint(code):" ";})
    .replace(/&#x([0-9a-f]+);/gi,(_,n)=>{const code=parseInt(n,16);return code>0&&code<=0x10ffff?String.fromCodePoint(code):" ";});
  let html=String(value||"")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
    .replace(/<!--([\s\S]*?)-->/g," ")
    .replace(/<(?:table|figure|ol|ul)\b[^>]*>[\s\S]*?<\/(?:table|figure|ol|ul)>/gi," ")
    .replace(/<(?:sup|span|div|section|aside)\b[^>]*(?:class|id)=["'][^"']*(?:reference|mw-editsection|navbox|infobox|metadata|ambox|hatnote|shortdescription|noprint|mw-references)[^"']*["'][^>]*>[\s\S]*?<\/(?:sup|span|div|section|aside)>/gi," ")
    .replace(/<\/(?:p|div|li|h[1-6]|section|article|br|tr)>/gi,"\n");
  let text=decode(html.replace(/<[^>]*>/g," "));
  text=text.replace(/\{\{[\s\S]{0,2000}?\}\}/g," ")
    .replace(/\{\|[\s\S]{0,4000}?\|\}/g," ")
    .replace(/\b(?:\w+_)?(?:wt|template|params|target|href)\s*["']?\s*:/gi," ")
    .replace(/["']?wt["']?\s*:\s*["'][^"']{0,500}["']/gi," ")
    .replace(/\|\s*[\p{L}\w -]{1,50}\s*=\s*[^|]{0,200}/gu," ")
    .replace(/(?:\[\s*edit\s*\]|\[\s*source\s*\])/gi," ");
  return text.replace(/[{}]{2,}/g," ").replace(/\s+/g," ").trim().slice(0,max);
}
function isQualityWikiText(value) {
  const text=String(value||"").trim();
  if(text.length<100)return false;
  if(/(?:\bwt\s*["']?\s*:|\{\{|\}\}|\{\||\|\s*[\p{L}\w -]{1,40}\s*=)/iu.test(text))return false;
  const letters=(text.match(/[\p{L}\p{M}]/gu)||[]).length;
  const technical=(text.match(/[{}\[\]|=]/g)||[]).length;
  return letters>=80 && technical/Math.max(1,text.length)<0.025;
}
async function fetchWikipediaPages(language, options={}) {
  if(!WIKIPEDIA_TITLES[language])return [];
  const fetchImpl=options.fetchImpl||globalThis.fetch;
  const minGapMs=Number.isFinite(options.minRequestGapMs)?Math.max(0,options.minRequestGapMs):1000;
  const host=language+".wikipedia.org",rows=[];
  for(const title of WIKIPEDIA_TITLES[language]){
    const encoded=encodeURIComponent(title).replace(/%20/g,"_");
    const articlePath="/wiki/"+encoded;
    try{
      if(!await wikipediaRobotsAllows(host,articlePath,fetchImpl,minGapMs))continue;
      const html=await wikiHtmlRequest("https://"+host+articlePath,fetchImpl,minGapMs);
      const licenseInfo=extractWikipediaLicense(html);
      if(!licenseInfo)continue;
      const articleHtml=extractWikipediaArticleHtml(html);
      const content=cleanWikiHtml(articleHtml,12000);
      if(!isQualityWikiText(content))continue;
      const pageUrl="https://"+host+articlePath;
      const modified=html.match(/property=["']article:modified_time["']\s+content=["']([^"']+)["']/i);
      rows.push({
        id:crypto.createHash("sha256").update("wikipedia:"+language+":"+pageUrl).digest("hex"),
        title:"Wikipedia "+language.toUpperCase()+": "+title,
        content,source:pageUrl,language,agent:"AutonomousWikipediaArticleCorpusAgent",
        status:"pending-review",quality:"open-wikipedia-article-html-unverified",
        license:licenseInfo.license,licenseUrl:licenseInfo.licenseUrl,
        author:"Wikimedia contributors",
        attribution:"Wikimedia contributors; article history linked at source",
        factualUseAllowed:false,trainingScope:"language-patterns-only",
        createdAt:modified?.[1]||new Date().toISOString()
      });
    }catch(error){
      const message=String(error.message||error);
      if(!/HTTP 404/.test(message))lastWikipediaError=message.slice(0,160);
      if(/HTTP 403|HTTP 429/.test(message))break;
    }
  }
  return rows;
}

async function sync(options = {}) {
  if (running) return status();
  if (!options.force && lastSyncAt && Date.now() - Date.parse(lastSyncAt) < REFRESH_MS) return status();
  running = true;
  const startedAt = Date.now();
  const metrics = { rawResults: 0, requestCount: 0 };
  lastWikipediaError = null;
  try {
    const fetchImpl = options.fetchImpl || globalThis.fetch;
    const current = await readKnowledge(options.knowledgeFile || KNOWLEDGE_FILE);
    const known = new Set(current.map(item => item?.source).filter(Boolean));
    const additions = [];
    const errors = [];
    let uniqueTatoebaSentences = 0;
    lastWikipediaFetched = 0;
    for (const config of LANGUAGE_CONFIG) {
      let count = 0;
      try {
        const rows = await fetchTatoeba(config.code, { fetchImpl, metrics });
        uniqueTatoebaSentences += rows.length;
        for (const row of rows) if (!known.has(row.source)) { known.add(row.source); additions.push(row); count++; }
      } catch (error) { errors.push(config.code + " Tatoeba: " + String(error.message || error).slice(0, 100)); }
      try {
        const wikiRows = await fetchWikipediaPages(config.code, { fetchImpl });
        lastWikipediaSyncAt = new Date().toISOString();
        lastWikipediaFetched += wikiRows.length;
        if (lastWikipediaError && !lastWikipediaError.startsWith("Wikimedia HTML skipped:")) errors.push(config.code + " Wikipedia HTML: " + lastWikipediaError);
        for (const row of wikiRows) if (!known.has(row.source)) { known.add(row.source); additions.push(row); count++; }
      } catch (error) { errors.push(config.code + " Wikipedia REST: " + String(error.message || error).slice(0, 100)); }
      lastCounts[config.code] = count;
    }
    if (additions.length) await writeKnowledge([...current, ...additions], options.knowledgeFile || KNOWLEDGE_FILE);
    lastAdded = additions.length;
    lastSyncAt = new Date().toISOString();
    const durationMs = Math.max(1, Date.now() - startedAt);
    const uniqueSentences = LANGUAGE_CONFIG.reduce((sum, config) => sum + (lastCounts[config.code] || 0), 0);
    lastSyncMetrics = {
      rawResults: metrics.rawResults,
      uniqueSentences: uniqueTatoebaSentences,
      acceptedNewEntries: additions.length,
      requestCount: metrics.requestCount,
      durationMs,
      entriesPerMinute: Number((additions.length * 60000 / durationMs).toFixed(1))
    };
    lastError = errors.length ? errors.join("; ") : null;
    return status();
  } finally {
    running = false;
  }
}

function status() {
  return {
    ready: true,
    module: "ulugbek-open-language-sources",
    connectedSources: lastWikipediaFetched > 0 ? ["tatoeba", "wikipedia-article-html"] : ["tatoeba"],
    configuredSources: ["wikipedia-article-html"],
    lastWikipediaSyncAt,
    lastWikipediaFetched,
    lastWikipediaError,
    catalogSources: SOURCE_CATALOG,
    supportedLanguages: LANGUAGE_CONFIG.map(item => item.code),
    languagePriority: LANGUAGE_CONFIG.map(({ code, share }) => ({ language: code, sharePercent: share })),
    syncIntervalHours: 1 / 60,
    syncIntervalMinutes: 1,
    targetNewSentencesPerMinute: 1000,
    maxRawResultsPerMinute: LANGUAGE_CONFIG.reduce((sum, item) => sum + item.queries.length * 20, 0),
    requestGapMs: TATOEBA_REQUEST_GAP_MS,
    maxConcurrentRequests: TATOEBA_MAX_CONCURRENT_REQUESTS,
    parallelCollection: true,
    maxSentencesPerLanguage: LANGUAGE_CONFIG.map(({code,maxSentences})=>({language:code,limit:maxSentences})),
    queriesPerLanguage: LANGUAGE_CONFIG.map(item => ({ language: item.code, count: item.queries.length })),
    lastSyncAt,
    lastAdded,
    lastCounts,
    lastSyncMetrics,
    running,
    lastError,
    rightsPolicy: "Tatoeba text uses its default CC BY 2.0 FR license, preserving each contributor; CC0 is retained where the API reports it. The 1,000/minute figure is a collection target and raw-result ceiling, not a guarantee of 1,000 new unique sentences; actual accepted counts depend on API availability, deduplication, language coverage and license checks. Wikipedia article HTML is fetched only on robots-allowed /wiki/ paths and accepted only when its visible footer links to CC BY-SA 3.0/4.0. Both remain pending-review and are used only for language-pattern statistics; never auto-approved as factual knowledge.",
    attributionRequired: true
  };
}
module.exports = { sync, status, fetchTatoeba, fetchWikipediaPages, safeSentence, readResponseTextLimited, robotsPathAllowed, robotsCrawlDelayMs, extractWikipediaLicense, cleanWikiHtml, isQualityWikiText, SOURCE_CATALOG, LANGUAGE_CONFIG };
