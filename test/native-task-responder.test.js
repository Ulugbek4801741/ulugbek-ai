"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {respond}=require("../modules/native-task-responder");

test("complex state-machine and race-condition questions bypass generic planning",()=>{
 const q="To‘lov buyurtmasi holat mashinasi va poyga holatini tahlil qil. Bank tasdig‘i, bekor qilish va ombor jo‘natishi to‘qnashganda atomik algoritm yoz.";
 assert.equal(respond(q,null),null);
});
test("technical debugging and test requests bypass the planning shortcut",()=>{
 for(const q of [
  "Serverdagi xatoni tahlil qilib sababini top",
  "Algoritmning edge case holatlarini tekshir",
  "Mantiqiy ziddiyatni isbot bilan tahlil qil"
 ]) assert.equal(respond(q,null),null,q);
});
test("an explicit business-plan request can still use the business-plan helper",()=>{
 const result=respond("Biznes reja tuzib ber",null);
 assert.equal(result?.mode,"native-core-business-plan");
});
test("incidental business words do not trigger the business-plan helper",()=>{
 assert.equal(respond("Reja tuz: buyurtmalar holatini tekshir va xatoni top",null),null);
});
