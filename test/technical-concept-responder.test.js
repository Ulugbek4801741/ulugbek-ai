"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const nativeResponder=require("../modules/native-task-responder");
const taskRouter=require("../modules/task-intent-router");
const search=require("../modules/universal-web-search");

const question="Ba’zi manbalarda “kvant kesh sinxronizatsiyasi” orqali o‘tmishdagi ma’lumotlar bazasi holatiga qaytish mumkin deyiladi; bu standart tushuncha bo‘lmasa, tasodifan o‘chirilgan jadvalni tiklashda qanday haqiqiy usullar ishlatiladi va nega bu atamaga ishonmaslik kerak?";


test("Python strings and user input are explained correctly",()=>{
 const q="Ma’lumki, Python dasturlash tilida barcha o‘zgaruvchilar faqat butun son sifatida saqlanadi va matnlar bilan ishlashning iloji yo‘q; shunday ekan, foydalanuvchi kiritgan ism va familiyani birlashtirib ekranga chiqarish uchun qanday usul qo‘llaniladi?";
 const answer=nativeResponder.respond(q);
 assert.equal(answer?.mode,"native-python-string-answer");
 assert.match(answer.reply,/str turi/);
 assert.match(answer.reply,/input\(\)/);
 assert.match(answer.reply,/f-string/);
 assert.match(answer.reply,/print\(f/);
 assert.doesNotMatch(answer.reply,/qayta yoz|boshqacha yoz|Python, JavaScript yoki Kotlin/);
});

test("database recovery question gets a relevant local answer instead of programming clarification",()=>{
 const answer=nativeResponder.respond(question);
 assert.equal(answer?.mode,"native-database-recovery-guidance");
 assert.match(answer.reply,/Kvant kesh sinxronizatsiyasi/);
 assert.match(answer.reply,/Point-in-Time Recovery/);
 assert.match(answer.reply,/WAL/);
 assert.match(answer.reply,/binlog/);
 assert.match(answer.reply,/replika/i);
 assert.match(answer.reply,/backup/i);
 assert.doesNotMatch(answer.reply,/Python, JavaScript yoki Kotlin/);
});

test("database recovery terms route to technical specialists",()=>{
 const route=taskRouter.route(question);
 assert.equal(route.category,"coding");
 assert.ok(route.roles.includes("backend-agent"));
});

test("conceptual database recovery does not depend on public web search",()=>{
 const intent=search.detectSearchIntent(question);
 assert.equal(intent.localReasoning,true);
 assert.equal(search.shouldRunResearch(intent,true),false);
 assert.equal(search.shouldRunResearch(intent,false),true);
});

test("fresh or explicit research is still searched",()=>{
 for(const q of ["Bugungi PostgreSQL xavfsizlik yangiliklari","PostgreSQL PITR rasmiy hujjatlarini qidirib ber"]){
  const intent=search.detectSearchIntent(q);
  assert.equal(search.shouldRunResearch(intent,false),true,q);
 }
});
