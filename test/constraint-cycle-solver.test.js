"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {solveFourNodeCycle}=require("../modules/constraint-cycle-solver");
const prompt=`4 ta server (A, B, C, D) o‘rtasida ma’lumot almashinuvi zanjirini tuzing. Har bir server faqat bitta serverga ma’lumot yuboradi va faqat bitta serverdan qabul qiladi (yopiq halqa shaklida).
Agar A server B ga yuborsa, C server D ga yubora olmaydi.
D server A ga yuborishi mumkin emas.
B server C dan ma’lumot qabul qilishi shart, lekin C ga to‘g‘ridan-to‘g‘ri ma’lumot yubora olmaydi.`;
test("solves the four-node directed cycle by exhaustive enumeration",()=>{
 const result=solveFourNodeCycle(prompt);
 assert.ok(result);
 assert.match(result.reply,/C→B→A→D→C/);
 assert.equal(result.reasoning.candidateCycles,6);
 assert.equal(result.reasoning.validCycles,1);
});
test("enforces exact four-sentence digit and forbidden-word constraints",()=>{
 const result=solveFourNodeCycle(prompt);
 const sentences=result.reply.match(/[^.!?]+[.!?]/gu)||[];
 assert.equal(sentences.length,4);
 for(const sentence of sentences)assert.match(sentence,/[0-9]/);
 assert.equal([...result.reply.matchAll(/[0-9]/g)].reduce((n,m)=>n+Number(m[0]),0),15);
 for(const word of ["server","chunki","demak","agar"])assert.doesNotMatch(result.reply,new RegExp("\\b"+word+"\\b","iu"));
 const first=sentences[0].trim().match(/([\\p{L}]+)[.!?]?$/u)[1];
 const last=sentences.at(-1).trim().match(/^([\\p{L}]+)/u)[1];
 assert.equal(first.toLocaleLowerCase("uz"),last.toLocaleLowerCase("uz"));
});
test("does not claim a solution for unrelated or incomplete puzzles",()=>{
 assert.equal(solveFourNodeCycle("Menga biznes reja tuzib ber"),null);
 assert.equal(solveFourNodeCycle("A dan B ga yuborish mumkin"),null);
});
