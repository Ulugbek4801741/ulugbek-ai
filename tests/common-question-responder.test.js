"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { softwareTestingTimezoneAnswer } = require("../modules/common-question-responder");
const nativeTaskResponder = require("../modules/native-task-responder");

const question = "Loyihada 48 ta test yozilgan, 6 ta muhit mavjud, jamoa 9 kishidan iborat va 3 oylik sprint rejalashtirilgan; agar 1 ta test faqat tungi soat 02:00 da vaqt mintaqasi farqi sababli yiqilsa, muammo testlar sonining 48 taligidami yoki vaqt mintaqasi (timezone) hisob-kitobidami?";

test("answers a straightforward timezone diagnosis without public-web research", () => {
  const result = softwareTestingTimezoneAnswer(question);
  assert.ok(result);
  assert.equal(result.reasoning.answerable, true);
  assert.equal(result.reasoning.webRequired, false);
  assert.match(result.reply, /48 ta test borligida emas/u);
  assert.match(result.reply, /vaqt mintaqasi/u);
  assert.match(result.reply, /fake\/frozen clock/u);
});

test("native chat responder selects the timezone diagnosis before generic research fallback", () => {
  const result = nativeTaskResponder.respond(question, null);
  assert.ok(result);
  assert.equal(result.mode, "native-software-testing-timezone-diagnosis");
});

test("does not guess a timezone cause when the required symptoms are absent", () => {
  assert.equal(softwareTestingTimezoneAnswer("Loyihada 48 ta test bor. Nega bittasi yiqildi?"), null);
});
