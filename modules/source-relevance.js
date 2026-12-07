"use strict";

const STOP_WORDS = new Set((
  "ha yo'q yoq va yoki ammo lekin uchun haqida bilan bu shu u uni unga ular qanday nima qaysi qachon qancha necha nechta " +
  "ber bering berchi berib menga kerak ayt aytchi ayting gap gapir gapirib gapirsam gaplash hozir bugun bugungi ayni paytda " +
  "men meniki sen siz sizning mening iltimos shunchaki umumiy ma'lumot ma lumot lumot malumot malumotlar maʼlumot tushuntir tushuntirib izohla izoh " +
  "the a an and or but for about with from into on in at to of is are was were be been " +
  "what when where why how tell me explain give information facts please can could would should " +
  "это как что где когда почему для про о об и или но на в из к по с со " +
  "информация расскажи объясни пожалуйста " +
  "viloyat viloyati viloyatda viloyatida viloyatidagi shahar shahri shaharda shahrida shaharni tuman tumani tumanda tumandagi " +
  "region city town district province oblast"
).split(/\\s+/u));

const TERM_ALIASES = Object.freeze({
  india: "hindiston", bukhara: "buxoro", bharat: "hindiston",
  population: "ahol", inhabitants: "ahol", residents: "ahol", people: "ahol",
  number: "son", count: "son", total: "son", history: "tarix", historical: "tarix",
  kagan: "kogon", "каган": "kogon", "когон": "kogon"
});

const SUFFIXES = [
  "larining", "laridan", "lariga", "larning", "lardan", "larga", "larni",
  "ning", "dagi", "dan", "den", "gan", "gen", "kan", "ken", "ini", "iga",
  "ida", "idan", "lar", "lik", "chi", "cha", "si", "ni", "ga", "da", "ta", "mi", "i"
].sort((a, b) => b.length - a.length);

function normalizeToken(value) {
  let token = String(value || "").toLocaleLowerCase("uz")
    .replace(/[’‘ʼ`]/g, "'")
    .replace(/[^\\p{L}\\p{N}]+/gu, "");
  if (token.length < 3) return "";
  for (let pass = 0; pass < 2; pass++) {
    let stripped = false;
    for (const suffix of SUFFIXES) {
      if (token.length - suffix.length >= 3 && token.endsWith(suffix)) {
        token = token.slice(0, -suffix.length);
        stripped = true;
        break;
      }
    }
    if (!stripped) break;
  }
  return token;
}

function terms(value) {
  const raw = String(value || "")
    .toLocaleLowerCase("uz")
    .replace(/[’‘ʼ`]/g, "'")
    .match(/[\\p{L}\\p{N}]{3,}/gu) || [];
  return [...new Set(raw
    .filter(token => !STOP_WORDS.has(token))
    .map(normalizeToken)
    .map(token => TERM_ALIASES[token] || token)
    .filter(token => token && !STOP_WORDS.has(token)))];
}

function scoreSource(question, source) {
  const queryTerms = terms(question);
  const title = String(source?.title || "");
  const body = String(source?.snippet || source?.content || "");
  const titleTerms = new Set(terms(title));
  const bodyTerms = new Set(terms(body));
  if (!queryTerms.length) return { relevant: false, score: 0, matchedTerms: [], queryTerms: [] };

  const matchedTerms = queryTerms.filter(term => titleTerms.has(term) || bodyTerms.has(term));
  const titleMatches = queryTerms.filter(term => titleTerms.has(term));
  const phrase = queryTerms.length > 1 &&
    (title.toLocaleLowerCase("uz").includes(String(question).toLocaleLowerCase("uz")) ||
     body.toLocaleLowerCase("uz").includes(String(question).toLocaleLowerCase("uz")));
  const coverage = matchedTerms.length / queryTerms.length;
  const titleCoverage = titleMatches.length / queryTerms.length;
  const score = Math.min(1, coverage * 0.7 + titleCoverage * 0.2 + (phrase ? 0.1 : 0));
  const minimumMatches = queryTerms.length >= 4 ? 2 : 1;

  // Require at least two real subject terms in one sentence for multi-term
  // questions, but do not insist that they are the first two query terms.
  // This avoids rejecting good sources when the query contains extra wording.
  const sentenceTexts = [title, body].flatMap(text => text.split(/[.!?\\n]+/u));
  const maxSentenceMatches = queryTerms.length >= 2
    ? Math.max(0, ...sentenceTexts.map(sentence => {
      const sentenceTerms = new Set(terms(sentence));
      return queryTerms.filter(term => sentenceTerms.has(term)).length;
    }))
    : matchedTerms.length;
  const sentenceGate = queryTerms.length < 2 || maxSentenceMatches >= 2;
  const relevant = matchedTerms.length >= minimumMatches &&
    (coverage >= 0.25 || phrase) && sentenceGate;
  return { relevant, score: Number(score.toFixed(3)), matchedTerms, queryTerms };
}

function filterRelevantSources(question, sources) {
  return (Array.isArray(sources) ? sources : [])
    .map(source => ({ ...source, relevance: scoreSource(question, source) }))
    .filter(source => source.relevance.relevant)
    .sort((a, b) => b.relevance.score - a.relevance.score);
}

module.exports = { terms, scoreSource, filterRelevantSources };
