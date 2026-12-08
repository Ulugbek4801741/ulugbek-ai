"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const nativeTaskResponder = require("../modules/native-task-responder");
const universalSearch = require("../modules/universal-web-search");
const taskIntentRouter = require("../modules/task-intent-router");

const loginQuestion = "Foydalanuvchi tizimga kirishda parolini noto‘g‘ri kiritgan bo‘lsa, login oynasida qanday xabar chiqishi kerak?";

test("invalid-password login question receives a useful offline Uzbek answer", () => {
  const result = nativeTaskResponder.respond(loginQuestion);
  assert.equal(result?.mode, "native-offline-technical-answer");
  assert.match(result.reply, /Login yoki parol noto‘g‘ri/);
  assert.match(result.reply, /login mavjud yoki mavjud emasligini/);
  assert.equal(result.reasoning.webRequired, false);
});

test("technical microservice questions route to the technical/coding specialist", () => {
  const route = taskIntentRouter.route("Kubernetes, Redis, Kafka va gRPC autentifikatsiya moduli haqida savol");
  assert.equal(route.category, "coding");
  assert.equal(route.needsWebResearch, false);
});

test("ordinary conceptual questions do not require web search when local cache misses", () => {
  const intent = universalSearch.detectSearchIntent("Parol xato kiritilsa login oynasida nima yozish kerak?");
  assert.equal(universalSearch.shouldRunResearch(intent, false), false);
});

test("explicit/current research still uses web search", () => {
  for (const question of [
    "Bugungi O‘zbekiston ob-havosi qanday?",
    "Internetdan rasmiy manbalarni qidirib ber",
    "Buxoroda ish topib ber",
    "Rasmiy sayt havolasini top"
  ]) {
    const intent = universalSearch.detectSearchIntent(question);
    assert.equal(universalSearch.shouldRunResearch(intent, false), true, question);
  }
});
