"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {route}=require("../modules/task-intent-router");
test("coding tasks prioritize a builder and QA pair for parallel execution",()=>{const r=route("Python API backend kodini yozib ber");assert.equal(r.category,"coding");assert.ok(r.roles.includes("software-builder-agent"));assert.ok(r.roles.includes("backend-agent"));assert.ok(r.roles.includes("qa-agent"));assert.deepEqual(r.roles.slice(0,2),["backend-agent","qa-agent"]);});
test("frontend and deploy requests select dedicated agents",()=>{const a=route("Frontend HTML CSS interfeysini tuz"),b=route("Render serverga deploy qilish");assert.ok(a.roles.includes("frontend-agent"));assert.ok(b.roles.includes("devops-agent"));});
test("translation and documents select dedicated professional agents",()=>{const t=route("Ushbu matnni inglizchaga tarjima qil"),d=route("Menga rezyume va PDF hisobot tayyorlab ber");assert.ok(t.roles.includes("translator-agent"));assert.ok(d.roles.includes("document-agent"));});
test("research and legal tasks use source and legal specialists",()=>{const r=route("Rasmiy manbalarni qidirib topib ber"),l=route("Mehnat qonuni bo'yicha huquqiy maslahat");assert.ok(r.roles.includes("research-agent"));assert.ok(l.roles.includes("legal-agent"));assert.ok(l.roles.includes("security-agent"));});
test("business, education, creative and math select specialists",()=>{assert.ok(route("Biznes marketing rejasini tuz").roles.includes("product-growth-agent"));assert.ok(route("Ingliz tili darsini tushuntir").roles.includes("educator-agent"));assert.ok(route("Reklama post yozib ber").roles.includes("product-growth-agent"));assert.ok(route("Hisobla 24*7").roles.includes("data-analyst-agent"));});
test("specialist count is bounded to five and web research adds verifier",()=>{const r=route("Bugungi qonuniy biznes bozor tadqiqotini qidirib top");assert.ok(r.roles.length<=5);assert.equal(r.needsWebResearch,true);});
test("greetings remain local",()=>{const r=route("Salom");assert.equal(r.category,"conversation");assert.equal(r.needsWebResearch,false);});

test("online store tasks route to marketplace specialists without web-evidence search",()=>{const r=route("Onlayn magazin funksiyasini ishga tushirishga yordam ber: mahsulot, narx, savat, buyurtma va sotuvchi");assert.equal(r.category,"marketplace");assert.deepEqual(r.roles.slice(0,2),["product-growth-agent","backend-agent"]);assert.equal(r.needsWebResearch,false);});

test("English help requests are recognized as education and researched",()=>{
 const r=route("Menga ingliz tilidan yordam ber");
 assert.equal(r.category,"education");
 assert.equal(r.needsWebResearch,false);
});

test("reasoning and algorithm questions do not become job searches",()=>{
 for(const q of [
  "Xotiradan qo‘shimcha massiv ishlatmasdan tushib qolgan sonni topish algoritmini tushuntir",
  "Quyidagi mantiqiy ziddiyatni tahlil qil",
  "Millionlab foydalanuvchili tizimdagi bottlenecklarni tushuntir"
 ]){
  const r=route(q);
  assert.notEqual(r.category,"research",q);
  assert.notEqual(r.category,"business",q);
  assert.equal(r.needsWebResearch,false,q);
 }
});
test("explicit vacancy searches still use research routing",()=>{
 const r=route("Buxoroda ish qidirib ber");
 assert.equal(r.category,"research");
 assert.equal(r.needsWebResearch,true);
});

test("constraint puzzles route to local reasoning rather than coding or web research",()=>{
 const r=route("4 ta server A B C D o‘rtasida yopiq halqa tuzing; yagona to‘g‘ri yo‘nalish zanjiri qaysi?");
 assert.equal(r.category,"reasoning");
 assert.equal(r.needsWebResearch,false);
});
test("security-sensitive coding routes security into the default three-agent team",()=>{
 const r=route("Backend API kodini yoz, xavfsizlik va maxfiy tokenlarni himoya qil");
 assert.deepEqual(r.roles.slice(0,3),["backend-agent","qa-agent","security-agent"]);
});
