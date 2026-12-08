"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {solveProjectSchedule,parseProjectSchedulePrompt}=require("../modules/resource-scheduling-solver");
const sample="Vazifa nomi: Qat'iy cheklovli ish rejasi va resurs taqsimoti\n\nSizda 4 ta modul (X, Y, Z, W) va 3 ta ishchi (A, B, C) bor.\n- X moduli 4 soat davom etadi.\n- Y moduli 6 soat davom etadi, lekin X tugamasdan boshlanmaydi.\n- Z moduli 5 soat davom etadi, lekin Y boshlanganidan kamida 2 soat o'tib boshlanishi kerak.\n- W moduli 3 soat davom etadi, lekin Z tugamasdan boshlanmaydi va X bilan bir vaqtda ishlay olmaydi.\n- Har bir ishchi bir vaqtda faqat bitta modulda ishlay oladi.\n- Agar biror modulga 2 ta ishchi birga biriktirilsa, vaqt 1.5 baravar tezlashadi (masalan, 6 soatlik ish 4 soatga tushadi), lekin ikkala ishchi ham boshidan oxirigacha birga ishlashi shart.";
test("parses the user's constrained four-module schedule",()=>{
 const parsed=parseProjectSchedulePrompt(sample);
 assert.ok(parsed);
 assert.deepEqual(Object.keys(parsed.tasks),["X","Y","Z","W"]);
 assert.equal(parsed.workers.length,3);
 assert.equal(parsed.speedup,1.5);
});
test("finds the globally optimal schedule and proves the critical-path lower bound",()=>{
 const result=solveProjectSchedule(sample);
 assert.equal(result.mode,"verified-resource-constrained-schedule");
 assert.equal(result.reasoning.optimal,true);
 assert.equal(result.reasoning.makespanHours,10);
 assert.match(result.reply,/10-soat/);
 assert.match(result.reply,/A \| B \| C/);
 assert.match(result.reply,/Matematik isbot/);
 assert.ok(Math.abs(result.reasoning.modules.find(x=>x.id==="X").start-0)<1e-9);
 assert.ok(Math.abs(result.reasoning.modules.find(x=>x.id==="Y").start-8/3)<1e-9);
 assert.ok(Math.abs(result.reasoning.modules.find(x=>x.id==="Z").start-14/3)<1e-9);
 assert.ok(Math.abs(result.reasoning.modules.find(x=>x.id==="W").start-8)<1e-9);
});
test("does not claim a schedule for unrelated or incomplete prompts",()=>{
 assert.equal(solveProjectSchedule("Menga biznes reja tuzib ber"),null);
 assert.equal(solveProjectSchedule("4 modul va 3 ishchi bor"),null);
});
