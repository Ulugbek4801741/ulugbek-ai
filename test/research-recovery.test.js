"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { recoverResearch, readableDistinctSources } = require("../modules/research-recovery");

const pages = [
  { title: "Buxoro iqtisodiyoti", url: "https://example.uz/bukhara", pageRead: true, excerpt: "Buxoro viloyatida iqtisodiy faoliyat va ishlab chiqarish haqida batafsil ma'lumot." },
  { title: "Buxoro iqtisodiyoti statistikasi", url: "https://data.example.org/bukhara", pageRead: true, excerpt: "Buxoro iqtisodiyoti, iqtisodiy faoliyat, sanoat va ishlab chiqarish ko'rsatkichlari." }
];

test("second-pass research accepts an extractive answer only when two readable domains support it", async () => {
  let builtFrom = [];
  const result = await recoverResearch("Buxoro iqtisodiyoti haqida ma'lumot", {
    compareSources: async () => ({ sources: pages }),
    buildAnswer: (_question, sources) => {
      builtFrom = sources;
      return {
        reply: "Buxoro iqtisodiy faoliyat va ishlab chiqarish haqida ma'lumot.",
        reasoning: { answerable: true, method: "test-extractive" },
        sources: sources.map(item => ({ title: item.title, url: item.url, pageRead: true }))
      };
    }
  });
  assert.equal(result.verification.status, "multi-domain-pages-read");
  assert.equal(result.verification.answerSupportingDomains, 2);
  assert.equal(result.answer.reasoning.answerable, true);
  assert.equal(builtFrom.length, 2);
});

test("second-pass research refuses to promote a single-domain answer", async () => {
  const result = await recoverResearch("Buxoro iqtisodiyoti haqida ma'lumot", {
    compareSources: async () => ({ sources: [pages[0]] }),
    buildAnswer: () => {
      throw new Error("answer builder must not run with one source");
    }
  });
  assert.equal(result.answer, null);
  assert.equal(result.verification.status, "insufficient-independent-readable-evidence");
  assert.equal(result.verification.distinctDomains, 1);
});

test("unreadable, duplicate-domain, and off-topic pages are excluded", () => {
  const selected = readableDistinctSources("Buxoro iqtisodiyoti haqida ma'lumot", [
    ...pages,
    { title: "Buxoro yangiliklari", url: "https://example.uz/news", pageRead: true, excerpt: "Buxoro iqtisodiyoti va ishlab chiqarish haqida boshqa maqola." },
    { title: "Weather", url: "https://weather.example.net/", pageRead: true, excerpt: "Bugun havo quyoshli, shamol tezligi past." },
    { title: "Buxoro", url: "https://third.example.net/", pageRead: false, excerpt: "Buxoro iqtisodiyoti." }
  ]);
  assert.equal(selected.length, 2);
  assert.deepEqual(selected.map(item => item.host), ["example.uz", "data.example.org"]);
});

test("empty or short query does not start another search", async () => {
  let called = false;
  const result = await recoverResearch("  ", {
    compareSources: async () => { called = true; return { sources: [] }; }
  });
  assert.equal(called, false);
  assert.equal(result.verification.status, "invalid-query");
});
