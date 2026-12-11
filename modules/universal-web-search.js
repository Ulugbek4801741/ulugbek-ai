"use strict";

const sourceRelevance = require("./source-relevance");

const PLATFORM_HINTS = [
  { pattern: /\b(youtube|ютуб)\b|youtube\.com/i, domain: "site:youtube.com" },
  { pattern: /\b(facebook|фейсбук)\b|facebook\.com/i, domain: "site:facebook.com" },
  { pattern: /(?:\btelegram\w*|\bтелеграм\w*)|t\.me/i, domain: "(site:t.me OR site:telegram.org)" },
  { pattern: /\b(instagram|инстаграм)\b|instagram\.com/i, domain: "site:instagram.com" },
  { pattern: /\b(tiktok|тик-ток)\b|tiktok\.com/i, domain: "site:tiktok.com" },
  { pattern: /\b(google|гугл)\b|google\.com/i, domain: "site:google.com" }
];
const JOB_INTENT = /(?:\bish(?:lar(?:ini|ni|i|ga|dan)?|larini|ni)?\s+(?:top|to[pb]ib|qidir(?:ib)?|izla(?:b)?)(?:\s+ber)?\b|\bish\s*(?:topib\s*ber|qidirib\s*ber|izlab\s*ber|kerak)\b|\bish\s*o[‘'’ʻ]rin(?:i|lari|larini|laridan)?\b|\bvakans(?:iya|iyalar)(?:ni|ini|lar|lari)?\b|\bjob\s*(?:search|opening|vacanc(?:y|ies))\b|\bjobs?\b|\bfind\s+(?:me\s+)?a?\s*jobs?\b|\bemployment\s+(?:opportunit|jobs?)|\bработ(?:а|у)\s*(?:найти|ищу|нужна)|\bваканси)/iu;
const LINK_INTENT = /(?:\blink\w*|\bssilka\w*|\bhavola\w*|\bmanzil\w*|\bwebsite\w*|\bweb.?sayt\w*|\bsayt\w*|\bkanal\w*|\bakkaunt\w*|\bprofil\w*|\bvideo\w*|\bwhere\s+can\s+i\b)/iu;
const LOCAL_ONLY = /^(?:salom|assalomu alaykum|assalom alaykum|salom alaykum|hello|hi|hayrli tong|hayrli kun|hayrli kech|rahmat|katta rahmat|tashakkur|xayr|hayr|ko'rishguncha|ko'rishamiz|sen kimsan|siz kimsiz|isming nima|o'zing kimsan|nima qila olasan|nimalar qila olasan)[!.?\s]*$/iu;
const MATH_ONLY = /^\s*[\d\s.,()+*/×÷%^-]+\s*(?:=|\?)*\s*$/u;
const LOCAL_REASONING_INTENT = /(?:ma[’'ʻ]?lumotlar\s+bazasi|database|postgres(?:ql)?|mysql|mariadb|mongodb|sqlite|sql server|backup|zaxira nusxa|snapshot|pitr|point.in.time recovery|wal|binlog|transaction log|drop table|restore|recovery|tiklash|kvant\s+(?:kesh|cache)|mantiq|ziddiyat|xulosa|isbot|asoslab|tahlil qil|fikrlash|algoritm|chekka holat|edge case|bottleneck|bo.g.iq joy|yopiq halqa|yo.nalish zanjiri|shartlarga mos|yagona to.g.ri|raqamlar(?:ning)? yig.indisi|formula|tenglama|hisoblab ber|hisob-kitob|matematik|resurs taqsimot|ish rejasi|ishchilar?\s+taqsim|modullar?\s+jadval|eng kam umumiy vaqt|soatbay jadval|cheklovli jadval|log(?:\s+fayl\w*)?|timeout|timed\s+out|deadline\s+exceeded|exception|error\s+log|xato\s+xabari|hisobot\s+(?:chiqmadi|chiqmay|kechik)|sabab|taxmin|fakt|dalil)/iu;
const CURRENT_INFO_INTENT = /(?:bugun|bugungi|hozir|ayni paytda|so'nggi|eng yangi|joriy|ob[- ]?havo|weather|today|right now|current|latest|breaking|сегодня|сейчас|последн\w*)/iu;
const EXPLICIT_RESEARCH_INTENT = /(?:\bqidir(?:ib)?\s+ber\b|\bizla(?:b)?\s+ber\b|\btop(?:ib)?\s+ber\b|\binternetdan\s+(?:qidir|izla)\b|\bmanbalarni?\s+(?:qidir|izla|top)\b|\bhavolalarni?\s+top\b|\bsearch\s+(?:online|the web|for sources)\b|\bfind\s+(?:sources|official|evidence)\b|\blook up\b|\bнайди\b|\bпоищи\b)/iu;

function shouldRunResearch(intent, hasLocalAnswer, forceResearch = false) {
  if (!intent || intent.shouldSearch !== true) return false;
  if (forceResearch) return true;
  // Current facts and explicit discovery requests always require fresh evidence.
  if (intent.currentInfo || intent.explicitResearch || intent.isJobSearch || intent.isLinkSearch) return true;
  // For every other substantive question, use the approved local answer when
  // one exists; otherwise search public sources before returning an uncertainty
  // message. A provider outage must never be disguised as a verified answer.
  return hasLocalAnswer !== true;
}

function detectSearchIntent(value) {
  const text = String(value || "").trim();
  const isJobSearch = JOB_INTENT.test(text);
  const isLinkSearch = LINK_INTENT.test(text);
  const platforms = PLATFORM_HINTS.filter(item => item.pattern.test(text)).map(item => item.domain);
  const localOnly = !text || LOCAL_ONLY.test(text) || MATH_ONLY.test(text);
  const currentInfo = CURRENT_INFO_INTENT.test(text);
  const explicitResearch = EXPLICIT_RESEARCH_INTENT.test(text);
  const localReasoning = LOCAL_REASONING_INTENT.test(text) && !currentInfo && !explicitResearch && !isJobSearch && !isLinkSearch;
  const shouldSearch = !localOnly;
  return { shouldSearch, isJobSearch, isLinkSearch, platforms, currentInfo, explicitResearch, localReasoning,
    reason: localOnly ? "local-dialogue-or-arithmetic" : localReasoning ? "local-reasoning-or-mathematics" : isJobSearch ? "job-search" : isLinkSearch ? "link-discovery" : currentInfo ? "current-information" : explicitResearch ? "explicit-research-request" : "general-research" };
}
function cleanText(value, max = 1200) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}
function cleanResearchText(value, max = 5000) {
  const boilerplate = /(?:asosiy kontentga o['’ʻ]?tish|barcha yangiliklar|faoliyatlar yo['’ʻ]?nalishi|interaktiv xizmatlar|foydali havolalar|voqealar taqvimi|hujjatlar|so['’ʻ]?rovnomalar|barça|barcha xizmatlar|menyu|sayt xaritasi)/iu;
  const lines = String(value || "").replace(/\r/g, "\n").split(/\n+/)
    .map(line => line.replace(/\s+/g, " ").trim())
    .filter(line => line.length >= 35 && !boilerplate.test(line));
  return [...new Set(lines)].join("\n").slice(0, max);
}
function removeWeatherWidgetContent(value, question = "") {
  const text = String(value || "");
  if (/(?:ob[- ]?havo|weather|prognoz|harorat|temperatura)/iu.test(String(question || ""))) return text;
  return text
    .replace(/(?:hozirgi ob[- ]?havo|current weather|weather now)[\s\S]{0,900}?(?:open[- ]?meteo(?: api)?|yangilangan\s*[:：]?\s*\d{1,2}:\d{2})/giu, " ")
    .replace(/\b(?:his qilish|feels like|namlik|humidity|shamol tezligi|wind speed|yog['’ʻ]?in|precipitation)\s*[:：]?\s*\d+(?:[.,]\d+)?\s*(?:%|°?[cf]?|m\/s|mm)?/giu, " ")
    .replace(/\b\d{1,2}\s*°\s*(?:bulutli|cloudy|clear|sunny|yomg['’ʻ]?irli|rainy)\b/giu, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:k|ming|thousand)\s+aholi\b/giu, " ")
    .replace(/\b\d{2,4}\s*m(?:etr)?\b/giu, " ")
    .replace(/\s*[·|]\s*open[- ]?meteo(?: api)?/giu, " ")
    .replace(/\s+/g, " ").trim();
}
function isCurrentPopulationQuestion(value) {
  const text = String(value || "");
  return detectSearchIntent(text).currentInfo &&
    /(?:aholi|population|inhabitants|residents)/iu.test(text);
}
function isCurrentPopulationEvidence(item, currentYear = new Date().getUTCFullYear()) {
  const text = (String(item?.title || "") + " " + String(item?.snippet || item?.content || "")).toLowerCase();
  if (!/(?:population|aholi|inhabitants|residents)/iu.test(text)) return false;
  if (/(?:2025[- ]?yilga borib|by 2025|2025.{0,50}(?:kutil\w*|expected|projected|forecast|will overtake|will surpass))/iu.test(text)) return false;
  const explicitYears = [...text.matchAll(/\b(20\d{2})\b/g)].map(match => Number(match[1]));
  const sourceYear = Number(item?.year) || Number(item?.publishedYear) || 0;
  const hasRecentYear = [...explicitYears, sourceYear].some(year =>
    year >= currentYear - 1 && year <= currentYear
  );
  const hasPopulationNumber = /\b\d{1,3}(?:,\d{3}){2,}\b|\b\d+(?:\.\d+)?\s*(?:billion|milliard|million|mln|thousand|ming)\b/iu.test(text);
  return hasRecentYear && hasPopulationNumber;
}
function filterCurrentPopulationEvidence(results, currentYear = new Date().getUTCFullYear()) {
  return (Array.isArray(results) ? results : []).filter(item => isCurrentPopulationEvidence(item, currentYear));
}
function buildUniversalSearchQueries(value) {
  const original = cleanText(value, 220);
  const intent = detectSearchIntent(original);
  const suffix = [];
  if (intent.isJobSearch) suffix.push("vakansiya ish o'rinlari ish beruvchi maosh shartlari jobs vacancies employer salary hiring");
  if (intent.platforms.length) suffix.push(intent.platforms.join(" "));
  if (/\bpython\b/iu.test(original)) suffix.push("site:docs.python.org Python str input f-string variables types");
  if (intent.isLinkSearch) suffix.push("official website official page link");
  const historyIntent = require("./history-intent").normalizeHistoryIntent(original);
  if (historyIntent.isHistorical && historyIntent.queryBoost.length) suffix.push(historyIntent.queryBoost[0]);
  const cityMatch = original.match(/\b([\p{L}]{3,})\s+shahri\b/iu);
  const cityOverview = /\b(shahar|shahri|city|town)\b/iu.test(original);
  const queries = cityOverview && cityMatch
    ? [original, cityMatch[1] + " city history railway station Uzbekistan", cityMatch[1] + " city official statistics population history"]
    : [original, [original, ...suffix].join(" ")];
  const currentPopulation = isCurrentPopulationQuestion(original);
  if (currentPopulation && /(?:hindiston|india)/iu.test(original)) {
    queries.push("India population 2026 estimate United Nations UNFPA UNData 2025");
  }
  if (intent.isJobSearch) queries.push(original + " official employer careers application requirements");
  else if (historyIntent.isHistorical && historyIntent.queryBoost.length) {
    queries.push(historyIntent.queryBoost[1]);
    queries.push(historyIntent.queryBoost[2]);
  } else if (intent.isLinkSearch) queries.push(original + " rasmiy sayt official contact");
  else {
    queries.push(original + " official information facts explanation");
    queries.push(original + " evidence research detailed answer");
  }
  return [...new Set(queries.map(q => cleanText(q, 500)).filter(Boolean))]
    .slice(0, historyIntent.isHistorical ? 5 : 3);
}
function selectResearchQueries(message, allQueries) {
  const cityMatch = String(message || "").match(/\b([\p{L}]{3,})\s+shahri\b/iu);
  const cityOverview = cityMatch && /\b(shahar|shahri|city|town)\b/iu.test(String(message || ""));
  return cityOverview
    ? [allQueries[0], allQueries[2] || allQueries[1]].filter(Boolean).slice(0, 2)
    : allQueries.slice(0, Math.min(3, allQueries.length));
}
function buildUniversalSearchQuery(value) { return buildUniversalSearchQueries(value)[1] || cleanText(value, 500); }
function hostOf(value) {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ""); } catch (_) { return ""; }
}
function sourceQuality(item) {
  const host = hostOf(item.url);
  if (/\.gov(?:\.|$)|\.gov\.[a-z]{2,}$|\.go\.[a-z]{2,}$/.test(host)) return 5;
  if (/\.edu(?:\.|$)|\.ac\.[a-z]{2,}$|^tsuos\.uz$|^alishernavoicorpus\.uz$|^navoiyshunoslik\.uz$/.test(host)) return 4;
  if (/who\.int$|un\.org$|europa\.eu$|worldbank\.org$|oecd\.org$/.test(host)) return 4;
  if (/wikipedia\.org$/.test(host)) return 2;
  return item.pageRead ? 2 : 1;
}
async function searchWeb(message, webSearch, options = {}) {
  if (!webSearch || typeof webSearch.search !== "function") return {
    ok: false, results: [], reply: "ULUGBEK AI internet qidiruv moduliga ulana olmadi.", error: "search-adapter-unavailable"
  };
  const limit = Math.max(3, Math.min(10, Number(options.limit) || 8));
  const allQueries = buildUniversalSearchQueries(message);
  // City overviews keep the official-statistics query within the bounded search budget.
  const queries = selectResearchQueries(message, allQueries);
  let failedQueries = 0;
  const batches = await Promise.all(queries.map(async query => {
    try {
      const found = await Promise.race([
        webSearch.search(query),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Search deadline exceeded")), 6000))
      ]);
      return Array.isArray(found) ? found : [];
    } catch (_) { failedQueries += 1; return []; }
  }));
  const candidates = [];
  const seenUrls = new Set();
  for (const batch of batches) for (const item of batch) {
    if (!item?.url || seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    candidates.push(item);
  }
  const openResearch = require("./open-research-connectors");
  let scholarly = { results: [], providers: [], failedProviders: [] };
  let institutions = { results: [], providers: [], failedProviders: [] };
  if (options.includeScholarly === true) {
    const tasks = [
      openResearch.searchOpenResearch(message, { limit, perSource: 4 }).catch(() => ({ results: [], providers: [], failedProviders: [] })),
      openResearch.isUniversityQuery(message)
        ? openResearch.searchUniversities(message, { limit: 6 }).catch(() => ({ results: [], providers: [], failedProviders: [] }))
        : Promise.resolve({ results: [], providers: [], failedProviders: [] })
    ];
    [scholarly, institutions] = await Promise.all(tasks);
  }
  if (!candidates.length && !scholarly.results.length && !institutions.results.length) return {
    ok: true, searchFailed: failedQueries === queries.length, results: [], queries,
    error: failedQueries === queries.length ? "all-search-providers-failed" : undefined,
    reply: failedQueries === queries.length
      ? "Internet qidiruv manbalari hozircha javob bermadi. Keyinroq qayta urinib ko'ring."
      : "ULUGBEK AI bir nechta qidiruv so'rovi bilan izlandi, ammo hozircha mos ochiq manba topilmadi. Bu ma'lumot mavjud emas degani emas."
  };
  const pages = await Promise.all(candidates.slice(0, Math.min(5, limit)).map(async item => {
    let page = null;
    if (typeof webSearch.fetchPage === "function") {
      try {
        page = await Promise.race([
          webSearch.fetchPage(item.url),
          new Promise(resolve => setTimeout(() => resolve(null), 4000))
        ]);
      } catch (_) {}
    }
    const url = page?.url || item.url;
    const result = {
      title: cleanText(page?.title || item.title, 220),
      provider: cleanText(item.provider || "public-web-search", 80),
      snippet: page
        ? cleanResearchText(removeWeatherWidgetContent(page.content, message), 5000)
        : cleanText(removeWeatherWidgetContent(item.snippet, message), 1400),
      url, pageRead: Boolean(page), host: hostOf(url)
    };
    result.qualityScore = sourceQuality(result);
    return result;
  }));
  const academicPages = [...scholarly.results, ...institutions.results].map(item => ({
    ...item, host: hostOf(item.url), qualityScore: item.qualityScore || 3
  }));
  // Relevance is a hard gate: domain reputation or page-read status cannot rescue
  // a source that does not discuss the user's actual subject.
  const relevant = sourceRelevance.filterRelevantSources(message, [...pages, ...academicPages]);
  const ranked = relevant.sort((a, b) =>
    b.relevance.score - a.relevance.score ||
    Number(b.pageRead) - Number(a.pageRead) ||
    b.qualityScore - a.qualityScore
  );
  const currentPopulation = isCurrentPopulationQuestion(message);
  const eligible = currentPopulation ? filterCurrentPopulationEvidence(ranked) : ranked;
  const selected = [], hostCounts = new Map();
  for (const item of eligible) {
    const count = hostCounts.get(item.host) || 0;
    if (count >= 2) continue;
    selected.push(item); hostCounts.set(item.host, count + 1);
    if (selected.length >= limit) break;
  }
  return {
    ok: true, results: selected, queries,
    parallelSearch: { queryCount: queries.length, providerMode: "parallel-independent-providers", pagesReadConcurrently: pages.filter(item => item.pageRead).length },
    relevanceChecked: true,
    rejectedIrrelevantCount: pages.length + academicPages.length - relevant.length,
    reply: selected.length
      ? "ULUGBEK AI savolga mos " + selected.length + " ta manbani tanladi; " +
        selected.filter(x => x.pageRead).length + " ta sahifa o'qildi."
      : "Qidiruv natijalari topildi, ammo savolga bevosita mosligi tasdiqlanmadi. Noto'g'ri manbalarni javobga qo'shmayman."
  };
}
function evidenceEntries(results) {
  return (Array.isArray(results) ? results : []).map(item => ({
    title: item.title, content: item.snippet, source: item.url,
    status: item.recordRead ? "unverified-scholarly-api-record" :
      item.pageRead ? "unverified-public-page-content" : "unverified-search-snippet",
    sourceType: item.sourceType || "public-web-page",
    provider: item.provider || "",
    doi: item.doi || "",
    year: item.year || null,
    openAccess: item.openAccess === true,
    openAccessUrl: item.openAccessUrl || "",
    sourceQuality: item.qualityScore || 1,
    relevance: item.relevance || null
  }));
}
function formatEvidenceReply(results, reason = "") {
  const message = reason
    ? "Hozircha savolga ishonchli yakuniy javob tuzish uchun yetarli tasdiqlangan dalil topilmadi. " + cleanText(reason, 220)
    : "Hozircha savolga ishonchli yakuniy javob tuzish uchun yetarli tasdiqlangan dalil topilmadi. Qidiruv parchalari fakt sifatida qabul qilinmadi.";
  return message + " Bilmagan ma’lumotimni taxmin qilib aytmayman.";
}
module.exports = { selectResearchQueries, detectSearchIntent, shouldRunResearch, isCurrentPopulationQuestion, isCurrentPopulationEvidence, filterCurrentPopulationEvidence, buildUniversalSearchQuery, buildUniversalSearchQueries, searchWeb, cleanText, removeWeatherWidgetContent, evidenceEntries, formatEvidenceReply, sourceRelevance };
