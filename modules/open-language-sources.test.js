"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const sources = require("./open-language-sources");

test("licensed multilingual collection has a faster bounded schedule", () => {
  assert.equal(sources.status().syncIntervalMinutes, 30);
  assert.deepEqual(sources.LANGUAGE_CONFIG.map(item => item.maxSentences), [240, 100, 60]);
  assert.deepEqual(sources.LANGUAGE_CONFIG.map(item => item.queries.length), [12, 12, 12]);
});

test("Tatoeba records retain attribution and language-only scope", () => {
  const row = sources.safeSentence({
    id: 12345,
    text: "Bu sinov uchun yetarlicha uzun o‘zbekcha jumla.",
    owner: { username: "test-author" },
    license: "CC BY 2.0 FR"
  }, "uz");
  assert.equal(row.language, "uz");
  assert.equal(row.attribution, "test-author");
  assert.equal(row.trainingScope, "language-patterns-only");
  assert.equal(row.factualUseAllowed, false);
  assert.equal(row.status, "pending-review");
});

test("unknown restrictive licenses are rejected", () => {
  const row = sources.safeSentence({
    id: 12346,
    text: "This is a sufficiently long sentence for the license test.",
    license: "All rights reserved"
  }, "en");
  assert.equal(row, null);
});
