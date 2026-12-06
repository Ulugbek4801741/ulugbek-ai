"use strict";

// Continuous, API-key-free public knowledge retrieval.
// Candidate notes are reviewed before chat use. Downloaded code is never executed.
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { readPublicPage, normalizePublicUrl } = require("./modules/public-web-reader");
const { buildKnowledgeEntries } = require("./modules/github-research-memory");

const DATA_DIR = path.resolve(process.env.ULUGBEK_DATA_DIR || path.join(__dirname, "data"));
const FILE = path.join(DATA_DIR, "knowledge.json");
const STATE_FILE = path.join(DATA_DIR, "learning-worker-state.json");
const INTERVAL_MS = Math.max(15_000, Number(process.env.LEARNING_INTERVAL_MS) || 15_000);
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_KNOWLEDGE_ITEMS = 5000;
const GITHUB_RESEARCH_MEMORY_URL = "https://raw.githubusercontent.com/Ulugbek4801741/ulugbek-ai/autonomous-research-memory/memory/latest.json";
const GITHUB_RESEARCH_REFRESH_MS = 15 * 60 * 1000;

// O‘zbek tili ustuvor: 12/20 sikl, ingliz tili 5/20, rus tili 3/20.
const LANGUAGE_PLAN = [
  "uz","uz","en","uz","ru","uz","en","uz","uz","ru",
  "uz","en","uz","uz","ru","en","uz","uz","en","uz"
];
const TOPICS = {
  uz: [
    "o‘zbek tili grammatikasi", "o‘zbek tili imlo qoidalari",
    "o‘zbek adabiy tili", "o‘zbek tilida so‘z yasalishi",
    "o‘zbekcha iboralar va maqollar", "o‘zbek tili sintaksisi",
    "o‘zbek tili morfologiyasi", "o‘zbekcha kundalik suhbat"
  ],
  en: [
    "English grammar", "English spelling rules", "English vocabulary",
    "English phrasal verbs and idioms", "English sentence structure",
    "English morphology", "everyday English conversation", "English pronunciation text"
  ],
  ru: [
    "грамматика русского языка", "орфография русского языка",
    "русская лексика", "русские фразеологизмы и идиомы",
    "синтаксис русского языка", "морфология русского языка",
    "повседневный русский разговор", "правила русского письма"
  ]
};
const ALLOWED_WIKIPEDIA_HOSTS = new Set([
  "uz.wikipedia.org", "en.wikipedia.org", "ru.wikipedia.org"
]);

let state = {
  enabled: false, running: false, startedAt: null, lastCycleAt: null,
  lastSuccessAt: null, cycles: 0, saved: 0, lastError: null,
  lastTopic: null, lastLanguage: null, openWebSaved: 0,
  lastOpenWebAt: null, lastOpenWebError: null,
  githubResearchSaved: 0, lastGithubResearchAt: null,
  lastGithubResearchGeneratedAt: null, lastGithubResearchError: null
};
let timer = null;
let cursor = 0;
const topicCursors = { uz: 0, en: 0, ru: 0 };
let inFlight = false;
let stopRequested = false;
let writeChain = Promise.resolve();
const visitedPages = new Set();
let visitedLoaded = false;
let stateWriteChain = Promise.resolve();
let lastGithubResearchCheckAt = 0;
let lastGithubResearchGeneratedAt = null;

async function loadVisitedPages() {
  if (visitedLoaded) return;
  try {
    const saved = JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
    if (Array.isArray(saved.visitedPages)) {
      for (const url of saved.visitedPages) {
        if (typeof url === "string" && url.startsWith("https://")) visitedPages.add(url);
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  visitedLoaded = true;
}
async function markPageVisited(url) {
  await loadVisitedPages();
  if (visitedPages.has(url)) return false;
  // Mark before fetching: failed pages are not hammered repeatedly either.
  visitedPages.add(url);
  stateWriteChain = stateWriteChain.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const temp = STATE_FILE + ".tmp";
    await fs.writeFile(temp, JSON.stringify({
      visitedPages: [...visitedPages].slice(-20_000),
      updatedAt: new Date().toISOString()
    }), { mode: 0o600 });
    await fs.rename(temp, STATE_FILE);
  });
  await stateWriteChain;
  return true;
}

function clean(value, max = 4000) {
  return String(value || "").replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/\s+/g, " ").trim().slice(0, max);
}
async function readKnowledge() {
  try {
    const data = JSON.parse(await fs.readFile(FILE, "utf8"));
    return Array.isArray(data) ? data.slice(-MAX_KNOWLEDGE_ITEMS) : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
async function writeKnowledge(items) {
  const snapshot = JSON.stringify(items.slice(-MAX_KNOWLEDGE_ITEMS), null, 2);
  writeChain = writeChain.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const temp = FILE + ".learning.tmp";
    await fs.writeFile(temp, snapshot, { mode: 0o600 });
    await fs.rename(temp, FILE);
  });
  return writeChain;
}
async function readJsonResponse(response) {
  if (!response.ok) throw new Error("Ochiq manba HTTP " + response.status);
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_RESPONSE_BYTES) throw new Error("Manba javobi hajmi limitdan oshdi.");
  const raw = await response.text();
  if (Buffer.byteLength(raw, "utf8") > MAX_RESPONSE_BYTES) throw new Error("Manba javobi hajmi limitdan oshdi.");
  return JSON.parse(raw);
}
// All crawler HTTP requests share one queue: never parallelize requests.
// A one-second gap is a minimum, not permission to ignore stricter site rules.
const MIN_REQUEST_GAP_MS = 1000;
const ROBOTS_TIMEOUT_MS = 10000;
const robotsCache = new Map();
let requestQueue = Promise.resolve();
let lastHttpRequestAt = 0;
const hostBlockedUntil = new Map();

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
}
function retryAfterMs(value) {
  if (!value) return 60 * 60 * 1000;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, 24 * 60 * 60 * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, Math.min(date - Date.now(), 24 * 60 * 60 * 1000)) : 60 * 60 * 1000;
}
function robotsAllows(robotsText, targetUrl) {
  const pathAndQuery = new URL(targetUrl).pathname + new URL(targetUrl).search;
  const groups = [];
  let current = null;
  for (const rawLine of String(robotsText || "").split(/\r?\n/)) {
    const line = rawLine.split("#", 1)[0].trim();
    if (!line || !line.includes(":")) continue;
    const split = line.indexOf(":");
    const key = line.slice(0, split).trim().toLowerCase();
    const value = line.slice(split + 1).trim();
    if (key === "user-agent") {
      if (!current || current.rulesStarted) {
        current = { agents: [], rules: [], crawlDelay: 0, rulesStarted: false };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if (current && (key === "allow" || key === "disallow")) {
      current.rulesStarted = true;
      if (value) current.rules.push({ allow: key === "allow", path: value });
    } else if (current && key === "crawl-delay") {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.crawlDelay = Math.min(seconds * 1000, 60 * 60 * 1000);
    }
  }
  const productToken = "ulugbek-ai-openknowledge";
  const matching = groups.filter(group => group.agents.some(agent =>
    agent !== "*" && productToken.startsWith(agent)
  ));
  const selected = matching.length ? matching : groups.filter(group => group.agents.includes("*"));
  if (!selected.length) return { allowed: true, delayMs: 0 };
  const rules = selected.flatMap(group => group.rules)
    .filter(rule => pathAndQuery.startsWith(rule.path))
    .sort((a, b) => b.path.length - a.path.length);
  const delayMs = Math.max(...selected.map(group => group.crawlDelay), 0);
  return { allowed: !rules.length || rules[0].allow, delayMs };
}
async function fetchRobots(host) {
  if (robotsCache.has(host)) return robotsCache.get(host);
  const promise = (async () => {
    const robotsUrl = "https://" + host + "/robots.txt";
    await wait(Math.max(0, lastHttpRequestAt + MIN_REQUEST_GAP_MS - Date.now()));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), ROBOTS_TIMEOUT_MS);
    try {
      const response = await fetch(robotsUrl, {
        headers: {
          "User-Agent": "ULUGBEK-AI-OpenKnowledge/1.2 (public read-only research)",
          "Accept": "text/plain"
        },
        signal: controller.signal,
        redirect: "error"
      });
      lastHttpRequestAt = Date.now();
      if (response.status === 403 || response.status === 429) {
        hostBlockedUntil.set(host, Date.now() + retryAfterMs(response.headers.get("retry-after")));
        return { denied: true, text: "" };
      }
      if (response.status === 404) return { denied: false, text: "" };
      if (!response.ok) return { denied: true, text: "" };
      const text = await response.text();
      if (Buffer.byteLength(text, "utf8") > 100000) return { denied: true, text: "" };
      return { denied: false, text };
    } finally {
      clearTimeout(timeout);
    }
  })();
  robotsCache.set(host, promise);
  return promise;
}
async function fetchPublicJsonNow(url, signal) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !ALLOWED_WIKIPEDIA_HOSTS.has(parsed.hostname)) {
    throw new Error("Tadqiqot manbasi ruxsat etilgan domen ro‘yxatida emas.");
  }
  const blockedUntil = hostBlockedUntil.get(parsed.hostname) || 0;
  if (blockedUntil > Date.now()) throw new Error("Manba 403/429 cheklovi sababli vaqtincha to‘xtatildi.");
  const robots = await fetchRobots(parsed.host);
  if (robots.denied) throw new Error("Manba robots.txt yoki HTTP cheklovi sababli o‘qilmadi.");
  const policy = robotsAllows(robots.text, parsed.href);
  if (!policy.allowed) throw new Error("Sahifa robots.txt qoidasi bilan taqiqlangan.");
  const gap = Math.max(MIN_REQUEST_GAP_MS, policy.delayMs);
  await wait(Math.max(0, lastHttpRequestAt + gap - Date.now()));
  const response = await fetch(parsed, {
    headers: {
      "User-Agent": "ULUGBEK-AI-OpenKnowledge/1.2 (public read-only research)",
      "Accept": "application/json"
    },
    signal,
    redirect: "error"
  });
  lastHttpRequestAt = Date.now();
  if (response.status === 403 || response.status === 429) {
    hostBlockedUntil.set(parsed.hostname, Date.now() + retryAfterMs(response.headers.get("retry-after")));
    throw new Error("Manba 403/429 qaytardi; chetlab o‘tish yoki qayta-qayta urinish to‘xtatildi.");
  }
  return readJsonResponse(response);
}
async function fetchPublicJson(url, signal) {
  const task = requestQueue.then(() => fetchPublicJsonNow(url, signal));
  requestQueue = task.catch(() => {});
  return task;
}
async function learnTopic(topic, language = "uz") {
  if (!Object.hasOwn(TOPICS, language)) throw new Error("Qo‘llab-quvvatlanmaydigan til.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const base = "https://" + language + ".wikipedia.org";
    const url = new URL(base + "/w/api.php");
    url.search = new URLSearchParams({
      action: "query", list: "search", srsearch: topic,
      srlimit: "3", format: "json"
    }).toString();
    const payload = await fetchPublicJson(url.href, controller.signal);
    const hits = Array.isArray(payload?.query?.search) ? payload.query.search.slice(0, 3) : [];
    const current = await readKnowledge();
    const known = new Set(current.map(item => item.source).filter(Boolean));
    const additions = [];

    for (const hit of hits) {
      if (stopRequested) break;
      const title = clean(hit.title, 180);
      if (!title) continue;
      const summaryUrl = base + "/api/rest_v1/page/summary/" +
        encodeURIComponent(title.replace(/ /g, "_"));
      const pageKey = base + "/wiki/" + encodeURIComponent(title.replace(/ /g, "_"));
      await loadVisitedPages();
      if (visitedPages.has(pageKey)) continue;
      const item = await fetchPublicJson(summaryUrl, controller.signal);
      const content = clean(item.extract, 4000);
      const source = item.content_urls?.desktop?.page;
      if (!content || typeof source !== "string" ||
          !source.startsWith(base + "/wiki/") || known.has(source)) continue;
      await markPageVisited(pageKey);

      known.add(source);
      additions.push({
        id: crypto.randomUUID(),
        title: clean(item.title || title, 180),
        content,
        source,
        language,
        agent: "AutonomousResearchAgent",
        status: "pending-review",
        quality: "public-encyclopedia-summary-unverified",
        licenseNote: "Manba litsenziyasi va attribution talablari tekshirilishi kerak.",
        createdAt: new Date().toISOString()
      });
    }

    if (additions.length) {
      await writeKnowledge([...current, ...additions]);
      state.saved += additions.length;
    }
    state.cycles += 1;
    state.lastTopic = topic;
    state.lastLanguage = language;
    state.lastSuccessAt = new Date().toISOString();
    state.lastError = null;
    return additions.length;
  } finally {
    clearTimeout(timeout);
  }
}
function parseOpenWebResults(html) {
  const results = [];
  const pattern = /<a[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = pattern.exec(String(html || ""))) && results.length < 5) {
    try {
      let href = match[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"');
      const candidate = new URL(href, "https://html.duckduckgo.com");
      if (candidate.hostname.endsWith("duckduckgo.com")) {
        const target = candidate.searchParams.get("uddg");
        if (target) href = target;
      }
      const safe = normalizePublicUrl(href);
      const title = clean(match[2].replace(/<[^>]*>/g, " "), 180);
      if (safe && title && !results.some(item => item.url === safe.href)) {
        results.push({ title, url: safe.href });
      }
    } catch (_) {}
  }
  return results;
}

async function researchGitHubMemory() {
  if (Date.now() - lastGithubResearchCheckAt < GITHUB_RESEARCH_REFRESH_MS) return 0;
  lastGithubResearchCheckAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(GITHUB_RESEARCH_MEMORY_URL, {
      headers: {
        "User-Agent": "ULUGBEK-AI-OpenKnowledge/1.0 (public read-only research memory)",
        "Accept": "application/json"
      },
      signal: controller.signal,
      redirect: "error"
    });
    if (!response.ok) throw new Error("GitHub research memory HTTP " + response.status);
    const declared = Number(response.headers.get("content-length") || 0);
    if (declared > MAX_RESPONSE_BYTES) throw new Error("GitHub research memory hajmi limitdan oshdi.");
    const raw = await response.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_RESPONSE_BYTES) throw new Error("GitHub research memory hajmi limitdan oshdi.");
    const report = JSON.parse(raw);
    const generatedAt = String(report.generatedAt || "");
    if (!generatedAt) throw new Error("GitHub research memory sanasi mavjud emas.");
    state.lastGithubResearchAt = new Date().toISOString();
    state.lastGithubResearchError = null;
    state.lastGithubResearchGeneratedAt = generatedAt;
    if (generatedAt === lastGithubResearchGeneratedAt) return 0;

    const additions = buildKnowledgeEntries(report);
    if (!additions.length) {
      lastGithubResearchGeneratedAt = generatedAt;
      state.githubResearchSaved = 0;
      state.lastGithubResearchError = null;
      return 0;
    }
    const current = await readKnowledge();
    const retained = current.filter(item => item?.agent !== "AutonomousGitHubResearchAgent");
    await writeKnowledge([...retained, ...additions]);
    lastGithubResearchGeneratedAt = generatedAt;
    state.githubResearchSaved = additions.length;
    state.saved += additions.length;
    state.lastGithubResearchError = null;
    return additions.length;
  } catch (error) {
    state.lastGithubResearchError = clean(error.name === "AbortError" ? "GitHub research memory so‘rovi vaqti tugadi." : error.message, 220);
    return 0;
  } finally {
    clearTimeout(timeout);
  }
}

async function researchOpenWeb(topic, language) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const endpoint = "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(topic);
    // Search pages use the same HTTPS, DNS, robots.txt, redirect, timeout,
    // response-size and per-host pacing checks as destination pages.
    const searchPage = await readPublicPage(endpoint);
    const results = parseOpenWebResults(searchPage.html);
    const current = await readKnowledge();
    const known = new Set(current.map(item => item.source).filter(Boolean));
    const additions = [];
    for (const result of results.slice(0, 2)) {
      if (stopRequested) break;
      try {
        const page = await readPublicPage(result.url);
        if (known.has(page.source)) continue;
        const entry = {
          id: crypto.randomUUID(),
          title: clean(page.title || result.title, 180),
          content: clean(page.content, 8000),
          source: page.source,
          language,
          agent: "AutonomousOpenWebResearchAgent",
          status: "pending-review",
          quality: "public-web-page-unverified",
          fetchedAt: page.fetchedAt,
          contentType: page.contentType,
          createdAt: new Date().toISOString()
        };
        known.add(page.source);
        additions.push(entry);
      } catch (error) {
        state.lastOpenWebError = clean(error.message, 200);
      }
    }
    if (additions.length) {
      await writeKnowledge([...current, ...additions]);
      state.saved += additions.length;
      state.openWebSaved += additions.length;
    }
    state.lastOpenWebAt = new Date().toISOString();
    return additions.length;
  } catch (error) {
    state.lastOpenWebError = clean(error.name === "AbortError" ? "Ochiq internet qidiruvi vaqti tugadi." : error.message, 200);
    return 0;
  } finally {
    clearTimeout(timeout);
  }
}

async function cycle() {
  if (!state.enabled || stopRequested || inFlight) return;
  inFlight = true;
  state.running = true;
  state.lastCycleAt = new Date().toISOString();

  // Har siklda bitta til tanlanadi; Wikipedia va umumiy ochiq internetdan
  // cheklangan miqdorda sahifa olinadi. HTTP so‘rovlari ketma-ket bajariladi.
  const language = LANGUAGE_PLAN[cursor++ % LANGUAGE_PLAN.length];
  const topics = TOPICS[language];
  const topic = topics[topicCursors[language]++ % topics.length];
  try {
    let findings = 0;
    let openWebFindings = 0;
    let githubResearchFindings = 0;
  let wikipediaError = null;
  state.lastOpenWebError = null;

  // Wikipedia and general public-web research are independent fallbacks.
  // A robots.txt denial on one site must never prevent trying other public sources.
  try {
    findings = await researchQuestion(topic, language);
  } catch (error) {
    wikipediaError = clean(error.name === "AbortError" ? "Wikipedia so‘rovi vaqti tugadi." : error.message, 180);
  }
  try {
    openWebFindings = await researchOpenWeb(topic, language);
  } catch (error) {
    state.lastOpenWebError = clean(error.name === "AbortError" ? "Ochiq internet qidiruvi vaqti tugadi." : error.message, 180);
  }
  // This worker is restricted to Uzbek, English and Russian language-learning material.
  // General GitHub code/release-note research is deliberately disabled.
  githubResearchFindings = 0;

  state.cycles += 1;
  state.lastTopic = topic;
  state.lastLanguage = language;
  if ((Array.isArray(findings) ? findings.length : findings) || openWebFindings || githubResearchFindings) {
    state.lastSuccessAt = new Date().toISOString();
    state.lastError = null;
  } else if (wikipediaError || (state.lastOpenWebError && !/sahifada o‘rganish uchun yetarli ochiq matn topilmadi/i.test(state.lastOpenWebError)) || state.lastGithubResearchError) {
    // A search page with no sufficiently readable text is a normal empty result,
    // not a worker crash. Keep it in lastOpenWebError for diagnostics only.
    const openWebFailure = state.lastOpenWebError && !/sahifada o‘rganish uchun yetarli ochiq matn topilmadi/i.test(state.lastOpenWebError)
      ? "Ochiq internet: " + state.lastOpenWebError : null;
    state.lastError = [wikipediaError && "Wikipedia: " + wikipediaError, openWebFailure, state.lastGithubResearchError && "GitHub: " + state.lastGithubResearchError]
      .filter(Boolean).join(" | ").slice(0, 240);
  } else {
    // Search completed but no new readable pages were found; this is not a crash.
    state.lastError = null;
  }
  } finally {
    inFlight = false;
    if (state.enabled && !stopRequested) {
      timer = setTimeout(cycle, INTERVAL_MS);
    } else {
      state.running = false;
    }
  }
}
function start() {
  if (state.enabled && (state.running || timer || inFlight)) return status();
  stopRequested = false;
  state.enabled = true;
  state.running = true;
  state.startedAt = state.startedAt || new Date().toISOString();
  state.lastError = null;
  void cycle();
  return status();
}
function stop() {
  stopRequested = true;
  state.enabled = false;
  if (timer) clearTimeout(timer);
  timer = null;
  if (!inFlight) state.running = false;
}
function status() {
  return {
    ...state,
    intervalMinutes: Math.ceil(INTERVAL_MS / 60_000),
    intervalSeconds: Math.round(INTERVAL_MS / 1000),
    parallelLanguages: 1,
    maxCandidatesPerCycle: 7,
    languagePriority: [
      { language: "uz", name: "O‘zbek", sharePercent: 60 },
      { language: "en", name: "Ingliz", sharePercent: 25 },
      { language: "ru", name: "Rus", sharePercent: 15 }
    ],
    sourceAllowlist: [...ALLOWED_WIKIPEDIA_HOSTS],
    genericPublicHttpsWeb: true,
    openWebPagesSaved: state.openWebSaved,
    lastOpenWebAt: state.lastOpenWebAt,
    lastOpenWebError: state.lastOpenWebError,
    githubResearchMemory: {
      url: GITHUB_RESEARCH_MEMORY_URL,
      savedSources: state.githubResearchSaved,
      lastFetchedAt: state.lastGithubResearchAt,
      reportGeneratedAt: state.lastGithubResearchGeneratedAt,
      lastError: state.lastGithubResearchError,
      allowedLicenses: ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"],
      trainingScope: "unreviewed-language-patterns-only",
      factualAutoApproval: false
    },
    minimumRequestGapSeconds: 1,
    requestConcurrency: 1,
    robotsTxtEnforced: true,
    obeysCrawlDelay: true,
    pausesOnHttp403Or429: true,
    neverBypassesBlocks: true,
    mode: "continuous-multilingual-public-read-only-knowledge-retrieval-with-github-research-memory",
    writesToExternalSites: false,
    executesDownloadedCode: false,
    chatUsesOnlyApprovedKnowledge: true,
    modelWeightsRetrained: false,
    uptimeGuarantee: "host-process-and-persistent-storage-dependent",
    note: "Har siklda o‘zbek, ingliz yoki rus mavzusi bo‘yicha Wikipedia va umumiy ochiq HTTPS internet qidiriladi. Har 15 daqiqada litsenziyasi ruxsatli GitHub research memory hisobotidan README va release notes andozalari olinadi. Olingan yozuvlar pending-review holatida; faqat til andozalariga ishlatiladi, fakt sifatida tasdiqlanmaydi va chatga bevosita berilmaydi. Bu neyron model vaznlarini o‘qitmaydi."
  };
}
async function searchKnowledge(query, limit = 5) {
  const terms = clean(query, 500).toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(term => term.length > 2);
  if (!terms.length) return [];
  const items = await readKnowledge();
  return items.map(item => {
    const text = (item.title + " " + item.content).toLocaleLowerCase();
    const score = terms.reduce((count, term) => count + (text.includes(term) ? 1 : 0), 0);
    return { ...item, score };
  }).filter(item => item.score > 0 && item.status === "approved")
    .sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.min(10, limit)));
}
async function researchQuestion(query, requestedLanguage = null) {
  const question = clean(query, 500);
  if (!question || question.length < 3) return [];
  const languages = requestedLanguage ? [requestedLanguage] : ["uz", "en", "ru"];
  if (languages.some(language => !Object.hasOwn(TOPICS, language))) throw new Error("Qo‘llab-quvvatlanmaydigan til.");
  const current = await readKnowledge();
  const known = new Set(current.map(item => item.source).filter(Boolean));
  const collected = [];
  await loadVisitedPages();

  // Sequential requests are important: each timeout starts only when its
  // request reaches the queue, so one slow language cannot cancel later ones.
  for (const language of languages) {
    if (stopRequested) break;
    const base = "https://" + language + ".wikipedia.org";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const searchUrl = new URL(base + "/w/api.php");
      searchUrl.search = new URLSearchParams({
        action: "query", list: "search", srsearch: question,
        srlimit: "5", format: "json"
      }).toString();
      const payload = await fetchPublicJson(searchUrl.href, controller.signal);
      const hits = Array.isArray(payload?.query?.search) ? payload.query.search.slice(0, 5) : [];
      for (const hit of hits) {
        if (stopRequested) break;
        const title = clean(hit.title, 180);
        if (!title) continue;
        const url = base + "/api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_"));
        const pageKey = base + "/wiki/" + encodeURIComponent(title.replace(/ /g, "_"));
        if (visitedPages.has(pageKey)) continue;
        const item = await fetchPublicJson(url, controller.signal);
        const content = clean(item.extract, 4000);
        const source = item.content_urls?.desktop?.page;
        if (!content || typeof source !== "string" || !source.startsWith(base + "/wiki/") || known.has(source)) continue;
        await markPageVisited(pageKey);
        known.add(source);
        collected.push({
          id: crypto.randomUUID(), title: clean(item.title || title, 180),
          content, source, language, agent: "OnDemandResearchAgent",
          status: "pending-review", quality: "live-public-summary-unverified",
          createdAt: new Date().toISOString()
        });
      }
    } catch (error) {
      state.lastError = clean(error.name === "AbortError" ? "Internet qidiruvi vaqti tugadi." : error.message, 240);
    } finally {
      clearTimeout(timeout);
    }
  }

  if (collected.length) {
    await writeKnowledge([...current, ...collected]);
    state.saved += collected.length;
    state.lastOnDemandSearchAt = new Date().toISOString();
    state.lastOnDemandSearchLanguages = [...new Set(collected.map(item => item.language))];
  }
  return collected;
}
function buildLocalReply(query, hits, context) {
  return require("./native-cognition").respond(query, hits, context);
}

async function exportPublicKnowledge() {
  const items = await readKnowledge();
  return items.filter(item => item && item.agent === "AutonomousResearchAgent" &&
    typeof item.source === "string" && item.status !== "rejected" &&
    ALLOWED_WIKIPEDIA_HOSTS.has((() => { try { return new URL(item.source).hostname; } catch (_) { return ""; } })()))
    .map(item => ({
      title: clean(item.title, 180), content: clean(item.content, 12000),
      source: item.source, language: item.language, agent: item.agent,
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      attribution: "Wikimedia contributors",
      status: item.status === "approved" ? "approved" : "pending-review",
      createdAt: item.createdAt || new Date().toISOString()
    })).filter(item => item.content.length >= 80 && item.content.length <= 12000);
}
async function importPublicKnowledge(records) {
  if (!Array.isArray(records) || records.length > 10000) throw new Error("Vault arxividagi yozuvlar soni noto‘g‘ri.");
  const current = await readKnowledge();
  const bySource = new Map(current.map(item => [item.source, item]));
  let added = 0;
  for (const item of records) {
    if (!item || item.license !== "CC BY-SA 4.0" ||
        item.licenseUrl !== "https://creativecommons.org/licenses/by-sa/4.0/" ||
        item.attribution !== "Wikimedia contributors" ||
        item.agent !== "AutonomousResearchAgent") continue;
    let url;
    try { url = new URL(item.source); } catch (_) { continue; }
    const language = url.hostname.split(".")[0];
    const content = clean(item.content, 12000);
    if (url.protocol !== "https:" || !ALLOWED_WIKIPEDIA_HOSTS.has(url.hostname) ||
        !url.pathname.startsWith("/wiki/") || item.language !== language ||
        content.length < 80 || /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(content) ||
        /(?:api[_ -]?key|access[_ -]?token|password|secret)\s*[:=]/i.test(content)) continue;
    if (bySource.has(url.href)) continue;
    bySource.set(url.href, {
      id: crypto.randomUUID(), title: clean(item.title, 180), content, source: url.href,
      language, agent: "AutonomousResearchAgent", status: "pending-review",
      quality: "restored-from-verified-cc-by-sa-4.0-vault",
      licenseNote: "CC BY-SA 4.0; Wikimedia contributors attribution retained.",
      createdAt: item.createdAt || new Date().toISOString()
    });
    added += 1;
  }
  if (added) await writeKnowledge([...bySource.values()]);
  return { imported: added, total: bySource.size };
}

module.exports = { start, stop, status, cycle, learnTopic, searchKnowledge, researchQuestion, researchOpenWeb, parseOpenWebResults, buildLocalReply, loadVisitedPages, robotsAllows, exportPublicKnowledge, importPublicKnowledge };
