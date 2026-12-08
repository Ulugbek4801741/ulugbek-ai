"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildProblemDiagnosis, extractErrorEvidence } = require("../modules/problem-diagnosis-responder");
const nativeTaskResponder = require("../modules/native-task-responder");

test("separates observed timeout fact from possible root causes", () => {
  const question = 'Tizimda muhim hisobot vaqtida chiqmadi, rahbar darhol javob kutyapti; log faylida faqat "timeout after 30s" yozilgan. Sababni qanday ko‘rsatish kerak?';
  const result = buildProblemDiagnosis(question);
  assert.ok(result);
  assert.equal(result.reasoning.rootCauseConfirmed, false);
  assert.match(result.reply, /Aniq kuzatilgan fakt/u);
  assert.match(result.reply, /faqat taxmin/u);
  assert.match(result.reply, /timeout after 30s/u);
  assert.match(result.reply, /Rahbarga beriladigan qisqa hisobot/u);
  assert.match(result.reply, /ma’lumotlar bazasi|tashqi API/u);
});

test("recognizes several reusable infrastructure error classes", () => {
  for (const token of ["ECONNREFUSED", "ENOTFOUND", "HTTP 401", "HTTP 403", "HTTP 429", "HTTP 503", "Out of memory"]) {
    assert.ok(extractErrorEvidence("Service failed: " + token), token);
  }
});

test("native chat responder selects general incident diagnosis before clarification fallback", () => {
  const result = nativeTaskResponder.respond('Logda timeout after 30s yozuvi bor, hisobot tugamadi. Tahlil qilib bering.');
  assert.ok(result);
  assert.equal(result.mode, "native-evidence-separated-problem-diagnosis");
});

test("does not invent a diagnosis without a recognized error signature", () => {
  assert.equal(buildProblemDiagnosis("Hisobot kechikdi, lekin log va boshqa ma’lumot yo‘q."), null);
});
