"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeDiagnosticEvidence, extractTimeout } = require("../modules/evidence-diagnostic-reasoner");
const nativeTaskResponder = require("../modules/native-task-responder");
const universalSearch = require("../modules/universal-web-search");

const reportQuestion = 'Tizimda muhim hisobot vaqtida chiqmadi, rahbar darhol javob kutyapti, hamma xavotirda — lekin log faylida faqat "timeout after 30s" degan yozuv bor; hisobotning chiqmasligiga aniq nimani sabab deb koʻrsatish toʻgʻri, nimani esa taxmin sifatida aytish kerak?';

test("separates observed timeout fact from unverified root-cause hypotheses", () => {
  const result = analyzeDiagnosticEvidence(reportQuestion);
  assert.ok(result);
  assert.equal(result.reasoning.answerable, true);
  assert.equal(result.reasoning.webRequired, false);
  assert.equal(result.reasoning.rootCauseConfirmed, false);
  assert.match(result.reply, /30 soniya ichida tugamaganini/u);
  assert.match(result.reply, /ildiz sababi hozircha aniqlanmagan/u);
  assert.match(result.reply, /Rahbarga yuborish uchun qisqa bayonot/u);
  assert.match(result.reply, /ma’lumotlar bazasi/u);
  assert.match(result.reply, /tarmoq/u);
});

test("routes a log-based incident question through the main chat's native fast path", () => {
  const result = nativeTaskResponder.respond(reportQuestion, null);
  assert.ok(result);
  assert.equal(result.mode, "native-evidence-based-diagnostic-reasoning");
  assert.equal(result.reasoning.rootCauseConfirmed, false);
});

test("classifies supplied diagnostic evidence as local reasoning, not mandatory web research", () => {
  const intent = universalSearch.detectSearchIntent(reportQuestion);
  assert.equal(intent.localReasoning, true);
  assert.equal(universalSearch.shouldRunResearch(intent, true, false), false);
  assert.equal(universalSearch.shouldRunResearch(intent, false, false), true);
});

test("extracts explicit timeout duration and unit", () => {
  assert.deepEqual(extractTimeout("worker failed: timeout after 30s"), {
    amount: 30, unit: "s", raw: "timeout after 30s"
  });
  assert.equal(extractTimeout("deadline exceeded").raw, "deadline exceeded");
});

test("does not manufacture a diagnosis without a supplied diagnostic record", () => {
  assert.equal(analyzeDiagnosticEvidence("Rahbar hisobotni so‘rayapti, nima qilay?"), null);
  assert.equal(analyzeDiagnosticEvidence("Tizim ishlamayapti, sabab nima?"), null);
});
