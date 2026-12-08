"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { isFiveNodeCyclePrompt, solveFiveNodeCycle } = require("../modules/five-node-cycle-solver");

const prompt = [
  "5 ta tugun (N1, N2, N3, N4, N5) orasida ma’lumot uzatishning eng qisqa aylanma marshrutini toping. Marshrut aynan 5 ta tugundan o‘tib, boshlang‘ich tugunga qaytishi kerak.",
  "N1 dan keyin faqat N3 yoki N4 kelishi mumkin.",
  "N3 hech qachon N5 ga to‘g‘ridan-to‘g‘ri o‘ta olmaydi.",
  "N4 o‘zidan keyin faqat N2 ga o‘tadi.",
  "N2 dan keyin faqat N5 ga o‘tish mumkin, N5 o‘zidan keyin faqat N1 ga o‘tadi.",
  "Agar marshrut N3 dan o‘tsa, N4 undan oldin kelishi shart."
].join("\n");
test("recognizes the constrained five-node cycle puzzle", () => {
  assert.equal(isFiveNodeCyclePrompt(prompt), true);
});
test("detects the ordering contradiction and validates exact formatting", () => {
  const result = solveFiveNodeCycle(prompt);
  assert.ok(result);
  assert.deepEqual(result.reasoning.candidateCycle, ["N1", "N3", "N4", "N2", "N5", "N1"]);
  assert.equal(result.reasoning.baseConstraintsHold, true);
  assert.equal(result.reasoning.orderingConstraintHolds, false);
  const sentences = result.reply.match(/[^.!?]+[.!?]/gu) || [];
  assert.equal(sentences.length, 3);
  const firstWords = sentences[0].match(/[\p{L}]+/gu) || [];
  const secondWords = sentences[1].match(/[\p{L}]+/gu) || [];
  assert.ok(firstWords.length >= secondWords.length + 4);
  assert.ok(secondWords.every(word => !/[aou]/iu.test(word)));
  const digits = [...result.reply.matchAll(/[0-9]/g)].map(match => Number(match[0]));
  assert.equal(digits.length, 4);
  assert.equal(digits.reduce((sum, digit) => sum + digit, 0), 19);
  for (const word of ["marshrut", "tugun", "chunki", "lekin", "shart"]) {
    assert.doesNotMatch(result.reply, new RegExp("\\b" + word + "\\b", "iu"));
  }
  const lastWord = (sentences[2].match(/[\p{L}]+(?=[.!?]?\s*$)/u) || [])[0];
  assert.equal(lastWord.toLocaleLowerCase("uz"), firstWords[0].toLocaleLowerCase("uz"));
});
test("does not classify unrelated prompts as this puzzle", () => {
  assert.equal(solveFiveNodeCycle("Menga biznes reja tuzib ber"), null);
});
