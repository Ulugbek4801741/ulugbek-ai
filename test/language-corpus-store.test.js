"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const store=require("../modules/language-corpus-store");

test("corpus store normalizes apostrophes and whitespace for stable hashes",()=>{
 assert.equal(store.normalize("Oʻzbek   TILI"),"o'zbek tili");
});
test("corpus store splits and bounds multilingual sentences",()=>{
 const rows=store.splitSentences("Salom, bu o‘zbekcha namunaviy gap. Hello, this is a valid English sample sentence. Короткое предложение для русского корпуса.");
 assert.equal(rows.length,3);
 assert.ok(rows.every(row=>row.length>=12&&row.length<=1200));
});
test("corpus store requires the dedicated Neon URL before database writes",async()=>{
 if(!store.isConfigured()) await assert.rejects(()=>store.ensureSchema(),/ULUGBEK_DATABASE_URL/);
});

test("corpus review queue requires Neon and only accepts explicit admin decisions",async()=>{
 await assert.rejects(()=>store.reviewSource("bad-id","approve"),/identifikatori/);
 await assert.rejects(()=>store.reviewSource("a".repeat(64),"delete"),/approve yoki reject/);
 if(!store.isConfigured()){
  await assert.rejects(()=>store.listPendingSources(10),/ULUGBEK_DATABASE_URL/);
  await assert.rejects(()=>store.reviewSource("a".repeat(64),"approve"),/ULUGBEK_DATABASE_URL/);
 }
});
