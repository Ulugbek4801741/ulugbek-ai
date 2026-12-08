"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const search = require("../modules/universal-web-search");

test("evidence fallback returns one concise answer without exposing source links", () => {
  const reply = search.formatEvidenceReply([
    { title: "Search snippet only", url: "https://example.org/snippet", snippet: "Not a fully read page", pageRead: false },
    { title: "Read page one", url: "https://example.org/one", snippet: "Read content", pageRead: true },
    { title: "Read page two", url: "https://example.org/two", snippet: "Read content", pageRead: true },
    { title: "Read page three", url: "https://example.org/three", snippet: "Read content", pageRead: true }
  ]);
  assert.match(reply, /yetarli tasdiqlangan dalil topilmadi/i);
  assert.doesNotMatch(reply, /Search snippet only|Read page one|\n1\./);
  assert.doesNotMatch(reply, /https:\/\/example\.org\//);
  assert.ok(reply.length < 500);
});

test("evidence fallback does not present search snippets as verified facts", () => {
  const reply = search.formatEvidenceReply([
    { title: "Snippet", url: "https://example.org/snippet", snippet: "Unverified result", pageRead: false }
  ]);
  assert.match(reply, /Qidiruv parchalari fakt sifatida qabul qilinmadi/);
  assert.doesNotMatch(reply, /https:\/\/example\.org\/snippet/);
});

test("ordinary questions use a relevant local answer before doing web research", () => {
  const intent = search.detectSearchIntent("Kogon shahri haqida ma'lumot ber?");
  assert.equal(intent.shouldSearch, true);
  assert.equal(search.shouldRunResearch(intent, true), false);
});

test("current, explicit, job and link searches always refresh public evidence", () => {
  for (const question of [
    "Bugungi ob-havo qanday?",
    "Internetdan Kogon haqida qidirib ber",
    "Kogondan ish topib ber",
    "Telegram kanalining havolasini topib ber"
  ]) {
    const intent = search.detectSearchIntent(question);
    assert.equal(search.shouldRunResearch(intent, true), true, question);
  }
});

test("ordinary conceptual questions search public sources when no local answer exists", () => {
  const intent = search.detectSearchIntent("Fotosintez qanday ishlaydi?");
  assert.equal(search.shouldRunResearch(intent, false), true);
  assert.equal(search.shouldRunResearch(intent, true), false);
});


test("Python fallback searches prefer official Python documentation",()=>{
  const queries=search.buildUniversalSearchQueries("Python str input f-string qanday ishlaydi?");
  assert.ok(queries.some(query=>query.includes("site:docs.python.org")));
});

test("greetings and arithmetic remain local", () => {
  for (const question of ["Salom", "18 * 7"]) {
    const intent = search.detectSearchIntent(question);
    assert.equal(search.shouldRunResearch(intent, false), false);
  }
});

test("business planning replies do not leak internal CORE diagnostics", () => {
  const planner = require("../modules/native-task-responder");
  const result = planner.respond("Menga biznes reja, mijoz topish, reklama va sotuv bo'yicha amaliy yordam ber");
  assert.ok(result && result.reply);
  assert.doesNotMatch(result.reply, /CORE reja toifasi|Xavf:|Tashqi amallar avtomatik bajarilmadi/i);
  assert.ok(result.corePlan);
});

test("education requests can force fresh sources even when local knowledge exists", () => {
  const intent = search.detectSearchIntent("Ingliz tilini o'rganish uchun dars ber");
  assert.equal(search.shouldRunResearch(intent, true, true), true);
});

test("algorithm wording is not mistaken for job or link search",()=>{
 for(const q of [
  "Xotiradan qo‘shimcha massiv ishlatmasdan sonni topish algoritmi",
  "Bir million foydalanuvchi uchun keshlash nima?",
  "Bu xulosadagi mantiqiy xatoni tushuntir"
 ]){
  const intent=search.detectSearchIntent(q);
  assert.equal(intent.isJobSearch,false,q);
  assert.equal(intent.isLinkSearch,false,q);
  assert.equal(intent.explicitResearch,false,q);
 }
});
test("explicit job and link discovery remain searchable",()=>{
 assert.equal(search.detectSearchIntent("Buxoroda ish qidirib ber").isJobSearch,true);
 assert.equal(search.detectSearchIntent("Telegram kanal havolasini topib ber").isLinkSearch,true);
});
test("business plan includes practical outreach and advertisement templates",()=>{
 const planner=require("../modules/native-task-responder");
 const result=planner.respond("Menga biznes reja, mijoz topish, reklama va sotuv bo‘yicha amaliy yordam ber");
 assert.match(result.reply,/Mijozga yuborish uchun tayyor xabar/);
 assert.match(result.reply,/Bepul reklama posti namunasi/);
 assert.doesNotMatch(result.reply,/CORE reja toifasi|Tashqi amallar avtomatik bajarilmadi/i);
});

test("complex reasoning questions search only when no relevant local answer exists",()=>{
 const intent=search.detectSearchIntent("Yagona to‘g‘ri yo‘nalish zanjiri qaysi va nega boshqa variantlar imkonsiz?");
 assert.equal(intent.localReasoning,true);
 assert.equal(intent.shouldSearch,true);
 assert.equal(search.shouldRunResearch(intent,false),true);
 assert.equal(search.shouldRunResearch(intent,true),false);
});

test("provider outage is never exposed as the chat answer", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const server = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  assert.doesNotMatch(server, /Bepul internet qidiruvi hozir javob bermadi/);
  assert.match(server, /Tashqi manbadan hozir tasdiqlangan dalil olinmadi/);
});
