"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {isFiveLetterArithmeticPuzzle,solveFiveLetterArithmeticPuzzle}=require("../modules/five-letter-arithmetic-puzzle");

const prompt=[
"Quyidagi 5 ta harfga 1 dan 9 gacha bo‘lgan har xil natural sonlar biriktirilgan: K, L, M, N, P.",
"K + L = M * 2",
"N - P = K",
"M * P = L + 5",
"N barcha sonlar ichida eng kattasi va toq son, L esa juft son.",
"Agar K > 2 bo‘lsa, P juft bo‘lishi shart; agar K <= 2 bo‘lsa, M toq bo‘lishi shart."
].join("\n");

test("recognizes the five-letter arithmetic puzzle",()=>{
 assert.equal(isFiveLetterArithmeticPuzzle(prompt),true);
});
test("proves the puzzle has no valid distinct-digit assignment",()=>{
 const result=solveFiveLetterArithmeticPuzzle(prompt);
 assert.ok(result);
 assert.equal(result.reasoning.answerable,false);
 assert.equal(result.reasoning.candidateCount,0);
 assert.match(result.reply,/yechim topilmadi|zid/u);
 assert.match(result.reply,/1×7|7×1|1×9|9×1/u);
});
test("does not intercept unrelated questions",()=>{
 assert.equal(solveFiveLetterArithmeticPuzzle("Kurs uchun reja tuz"),null);
});
