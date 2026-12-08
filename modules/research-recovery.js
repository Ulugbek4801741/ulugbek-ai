"use strict";

const sourceRelevance = require("./source-relevance");
const defaultResearch = require("./multi-source-research");
const defaultAnswerBuilder = require("./native-research-answer");

function hostOf(value) {
  try { return new URL(String(value || "")).hostname.toLowerCase().replace(/^www\\./, ""); }
  catch (_) { return ""; }
}

function readableDistinctSources(sources, question) {
  const seen = new Set();
  const output = [];
  for (const item of Array.isArray(sources) ? sources : []) {
    if (item?.pageRead !== true) continue;
    const url = String(item.url || item.source || "").trim();
    const host = hostOf(url);
    const content = String(item.content || item.excerpt || item.snippet || "").trim();
    if (!host || !content || seen.has(host)) continue;
    const relevant = sourceRelevance.scoreSource(question, {
      title: item.title || "",
      content
    });
    if (!relevant.relevant) continue;
    seen.add(host);
    output.push({
      title: String(item.title || "Nomsiz manba").slice(0, 220),
      url,
      host,
      content: content.slice(0, 12000),
      snippet: content.slice(0, 12000),
      pageRead: true,
      relevance: relevant
    });
    if (output.length >= 6) break;
  }
  return output;
}

async function recoverResearch(question, options = {}) {
  const query = String(question || "").trim().slice(0, 500);
  if (query.length < 3) {
    return {
      answer: null,
      verification: { status: "invalid-query", distinctDomains: 0, claimLevelProof: false }
    };
  }
  const compareSources = options.compareSources || defaultResearch.compareSources;
  const buildAnswer = options.buildAnswer || defaultAnswerBuilder.buildResearchAnswer;
  const minimumDomains = Math.max(2, Math.min(4, Number(options.minimumDomains) || 2));

  // One bounded second attempt: search again, read full public pages, and discard
  // snippets or pages that cannot be opened and checked for topical relevance.
  const comparison = await compareSources(query);
  const sources = readableDistinctSources(comparison?.sources, query);
  const candidate = sources.length >= minimumDomains
    ? buildAnswer(query, sources)
    : null;
  const answerSources = Array.isArray(candidate?.sources) ? candidate.sources : [];
  const answerDomains = new Set(answerSources
    .filter(item => item?.pageRead === true)
    .map(item => hostOf(item.url))
    .filter(Boolean));
  const accepted = Boolean(candidate?.reasoning?.answerable === true &&
    typeof candidate.reply === "string" && candidate.reply.trim() &&
    answerDomains.size >= minimumDomains);

  return {
    answer: accepted ? candidate : null,
    verification: {
      status: accepted ? "multi-domain-pages-read" : "insufficient-independent-readable-evidence",
      searchedAgain: true,
      readableRelevantPages: sources.length,
      distinctDomains: sources.length,
      answerSupportingDomains: answerDomains.size,
      minimumDomains,
      claimLevelProof: false,
      note: "Bir nechta alohida domen sahifalari o‘qildi va mavzuga mosligi tekshirildi. Bu har bir da’vo to‘liq isbotlandi degani emas; javob faqat o‘qilgan sahifalardan ajratilgan matnga tayanadi."
    }
  };
}

module.exports = { hostOf, readableDistinctSources, recoverResearch };
