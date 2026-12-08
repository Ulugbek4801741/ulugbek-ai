"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {buildResearchAnswer}=require("../modules/native-research-answer");
const {respond}=require("../modules/native-task-responder");
test("extracts topical city facts and ignores navigation boilerplate",()=>{
 const result=buildResearchAnswer("Buxoro Kogon shahri haqida ma'lumot ber",[{
  title:"Kogon — Buxoro viloyati",
  url:"https://example.org/kogon",
  pageRead:true,
  snippet:"Asosiy kontentga o'tish. Barcha yangiliklar. Kogon temiryo'l stansiyasi atrofida shakllangan transport tuguni va sanoat shahri hisoblanadi. Interaktiv xizmatlar. "
 }]);
 assert.ok(result);
 assert.match(result.reply,/transport tuguni/);
 assert.doesNotMatch(result.reply,/Asosiy kontentga o'tish|Interaktiv xizmatlar/);
});
test("creates an API-key-free practical business plan",()=>{
 const result=respond("Menga biznes reja, mijoz topish, reklama va sotuv bo‘yicha bepul amaliy yordam ber.");
 assert.ok(result);
 assert.match(result.reply,/Birinchi 7 kunlik maqsad/);
 assert.equal(result.mode,"native-core-business-plan");
});
test("returns no extractive answer for unrelated snippets",()=>{
 assert.equal(buildResearchAnswer("ChatGPT haqida ma'lumot ber",[{title:"Weather today",snippet:"Bugun havo iliq va shamol esadi."}]),null);
});
