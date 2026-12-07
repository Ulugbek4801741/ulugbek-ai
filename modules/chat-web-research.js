"use strict";

const dns = require("node:dns/promises");
const net = require("node:net");
const http = require("node:http");
const https = require("node:https");

const MAX_QUERY = 240;
const TIMEOUT_MS = 10000;
const MAX_RESULTS = 10;
const MAX_PAGE_BYTES = 900000;
const MAX_PAGE_CHARS = 12000;
const MAX_REDIRECTS = 3;
const SEARCH_CACHE_TTL_MS = 3 * 60 * 1000;
const SEARCH_CACHE_MAX = 120;
const searchCache = new Map();
function rememberSearch(query, results) {
  const key = String(query || "").toLocaleLowerCase();
  searchCache.set(key, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, results });
  while (searchCache.size > SEARCH_CACHE_MAX) searchCache.delete(searchCache.keys().next().value);
}

function decodeEntities(value) {
  return String(value || "")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_match, digits) => {
      const code = Number(digits);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, digits) => {
      const code = Number.parseInt(digits, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    });
}
function clean(value, max = 800) {
  return decodeEntities(String(value || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ").trim().slice(0, max);
}
function isPrivateAddress(address) {
  let value = String(address || "").toLowerCase().split("%")[0];
  if (net.isIP(value) === 6) {
    if (value.startsWith("::ffff:")) return isPrivateAddress(value.slice(7));
    if (value === "::" || value === "::1" || value.startsWith("fc") ||
        value.startsWith("fd") || /^fe[89ab]/.test(value) ||
        value.startsWith("ff") || value.startsWith("2001:db8:")) return true;
    return false;
  }
  if (net.isIP(value) !== 4) return true;
  const p = value.split(".").map(Number), a = p[0], b = p[1], c = p[2];
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) || (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0 && c === 113);
}
function safePublicUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    const host = url.hostname.toLowerCase().replace("[", "").replace("]", "");
    if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return null;
    if (net.isIP(host) && isPrivateAddress(host)) return null;
    return url.href;
  } catch (_) { return null; }
}
function parseResults(html) {
  const source = String(html || "");
  const results = [];
  // DuckDuckGo has served several HTML layouts. Match result links independently
  // from their snippets so a markup change cannot silently turn every search empty.
  const pattern = /<a\b(?=[^>]*class=["'][^"']*\bresult__a\b[^"']*["'])[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = pattern.exec(source)) && results.length < MAX_RESULTS) {
    let href = clean(match[1], 2000);
    try {
      const candidate = new URL(href, "https://html.duckduckgo.com");
      if (candidate.hostname.endsWith("duckduckgo.com")) {
        const target = candidate.searchParams.get("uddg");
        if (target) href = target;
      }
    } catch (_) {}
    const url = safePublicUrl(href);
    const title = clean(match[2], 220);
    const next = source.slice(match.index + match[0].length, match.index + match[0].length + 3200);
    const snippetMatch = next.match(/class=["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span|td)>/i);
    const snippet = clean(snippetMatch?.[1] || "", 900);
    if (url && title && !results.some(item => item.url === url)) results.push({ title, url, snippet });
  }
  return results;
}
function stripHtml(html) {
  const text = String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|iframe|form|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/article|\/section)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_m, n) => { const p = Number(n); return p > 0 && p <= 0x10ffff ? String.fromCodePoint(p) : " "; })
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => { const p = parseInt(n, 16); return p > 0 && p <= 0x10ffff ? String.fromCodePoint(p) : " "; });
  return clean(text, MAX_PAGE_CHARS);
}
async function resolvePublicHost(host) {
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("Private address blocked");
    return [{ address: host, family: net.isIP(host) }];
  }
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records.length || records.some(item => isPrivateAddress(item.address))) throw new Error("Non-public DNS address blocked");
  return records;
}
// Use the already-validated DNS address for the actual socket connection.
// This prevents fetch() from resolving the hostname a second time (DNS rebinding).
function requestPinned(url, addresses, timeoutMs = TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    const chosen = addresses[0];
    const req = transport.request(url, {
      method: "GET",
      agent: false,
      headers: {
        "User-Agent": "ULUGBEK-AI-PublicResearch/1.0 (+read-only; contact: site owner via published policy)",
        "Accept": "text/html, text/plain;q=0.9, application/xhtml+xml;q=0.9"
      },
      lookup: (_hostname, _options, callback) => callback(null, chosen.address, chosen.family)
    }, response => {
      const chunks = [];
      let size = 0;
      response.on("data", chunk => {
        size += chunk.length;
        if (size > MAX_PAGE_BYTES) {
          req.destroy(new Error("Response size limit exceeded"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({
        status: response.statusCode || 0,
        headers: response.headers,
        body: Buffer.concat(chunks).toString("utf8")
      }));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error("Request timeout")));
    req.on("error", reject);
    req.end();
  });
}
async function fetchPage(value) {
  // Use the shared reader so every search-result fetch observes robots.txt,
  // crawl-delay, HTTPS-only policy, DNS pinning, and site access restrictions.
  try {
    const page = await require("./public-web-reader").readPublicPage(value);
    return { title: page.title, url: page.source, content: page.content };
  } catch (_) {
    return null;
  }
}

function parseBingRss(xml) {
  const source = String(xml || "");
  const results = [];
  const readTag = (block, name) => {
    const match = block.match(new RegExp("<" + name + ">([\\s\\S]*?)</" + name + ">", "i"));
    return match ? decodeEntities(match[1].replace("<![CDATA[", "").replace("]]>", "").trim()) : "";
  };
  for (const match of source.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)) {
    const block = match[1];
    const title = clean(readTag(block, "title"), 220);
    const url = safePublicUrl(readTag(block, "link"));
    const snippet = clean(readTag(block, "description"), 900);
    if (title && url && !results.some(item => item.url === url)) results.push({ title, url, snippet });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}
async function searchBingRss(query, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const endpoint = "https://www.bing.com/search?format=rss&q=" + encodeURIComponent(query);
    const response = await fetchImpl(endpoint, {
      headers: { "User-Agent": "ULUGBEK-AI-PublicResearch/1.0 (read-only search)", "Accept": "application/rss+xml, application/xml, text/xml" },
      signal: controller.signal,
      redirect: "error"
    });
    if (!response.ok) throw new Error("Fallback search HTTP " + response.status);
    const xml = await response.text();
    if (Buffer.byteLength(xml, "utf8") > 1000000) throw new Error("Fallback search response too large");
    return parseBingRss(xml);
  } finally { clearTimeout(timeout); }
}
async function search(query, options = {}) {
  const q = clean(query, MAX_QUERY);
  if (q.length < 3) return [];
  const cacheKey = q.toLocaleLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.results.map(item => ({ ...item }));
  if (cached) searchCache.delete(cacheKey);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const primarySearch = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const endpoint = "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q);
      const response = await fetchImpl(endpoint, {
        method: "GET",
        headers: { "User-Agent": "ULUGBEK-AI-PublicResearch/1.0 (read-only search)", "Accept": "text/html" },
        signal: controller.signal,
        redirect: "error"
      });
      if (!response.ok) throw new Error("Public search HTTP " + response.status);
      const html = await response.text();
      if (Buffer.byteLength(html, "utf8") > 1000000) throw new Error("Search response too large");
      return parseResults(html).map(item => ({ ...item, provider: "duckduckgo-html" }));
    } finally { clearTimeout(timeout); }
  })();
  // Query providers independently at the same time. A blocked or slow provider
  // must not delay the other provider's usable results.
  const settled = await Promise.allSettled([
    primarySearch,
    searchBingRss(q, { fetchImpl }).then(items => items.map(item => ({ ...item, provider: "bing-rss" })))
  ]);
  const fulfilled = settled.filter(item => item.status === "fulfilled");
  if (!fulfilled.length) throw settled.find(item => item.status === "rejected")?.reason || new Error("All public search providers failed");
  const results = [];
  const seen = new Set();
  for (const item of fulfilled) for (const result of item.value) {
    const key = String(result.url || "");
    if (!key || seen.has(key)) continue;
    seen.add(key);
    results.push(result);
    if (results.length >= MAX_RESULTS) break;
  }
  rememberSearch(cacheKey, results);
  return results.map(item => ({ ...item }));
}
async function fetchOfficialJob(value, options = {}) {
  return require("./job-board-connectors").fetchOfficialJob(value, options);
}
async function fetchExchangeRates() {
  return require("./currency-converter").getUsdRates();
}
module.exports = { search, parseResults, parseBingRss, searchBingRss, safePublicUrl, fetchPage, fetchOfficialJob, fetchExchangeRates, stripHtml, isPrivateAddress, resolvePublicHost };
