"use strict";
const RULES = [
 ["marketplace", /(?:onlayn\s+(?:magazin|do.kon|bozor)|internet\s+do.koni|marketplace|e.?commerce|mahsulot(?:lar)?|savat|buyurtma(?:lar)?|sotuvchi(?:lar)?)/iu],
 ["legal", /(?:qonun|qonuniy|huquq|shartnoma|sud|soliq|litsenziya|mehnat kodeksi|legal|law|contract)/iu],
 ["coding", /(?:kod|dastur|program|debug|xato|bug|github|repo|android|apk|sayt|web.?app|api|render|deploy|python|javascript|kotlin|frontend|backend|interfeys|css|html|mikroservis|microservice|kubernetes|redis|kafka|grpc|ma.lumotlar bazasi|database|postgresql|postgres|mysql|mariadb|mongodb|sqlite|sql server|backup|zaxira nusxa|snapshot|pitr|point.in.time recovery|wal|binlog|transaction log|tiklash|tikla|recovery|restore|drop table|autentifikats|authentication|latency|kechikish|login|parol|password|credential|jwt|oauth|token)/iu],
 ["translation", /(?:tarjima|translate|translation|inglizchaga|ruschaga|o.zbekchaga|tilga o.gir)/iu],
 ["document", /(?:hujjat|pdf|docx|word|excel|xlsx|hisobot|rezyume|resume|ariza|taqdimot|pptx)/iu],
 ["business", /(?:biznes|savdo|bozor|mijoz|daromad|xarajat|marketing|kompaniya|startap|business|sales)/iu],
 ["education", /(?:ingliz|english).{0,40}(?:tilidan|language).{0,40}(?:yordam|help)|(?:o.rgan|dars|ta.lim|kurs|tushuntir|misol bilan|mashq|lesson|teach|learn)/iu],
 ["creative", /(?:yozib ber|she.r|hikoya|ssenariy|post|reklama matni|g.oya|design|dizayn|logo|ijodiy|creative)/iu],
 ["math", /(?:hisobla|matematika|formula|tenglama|foiz|percentage|calculate|\d\s*[+*\/×÷-]\s*\d)/iu],
 ["reasoning", /(?:mantiq|ziddiyat|xulosa|isbot|asoslab|tahlil qil|fikrlash|algoritm|chekka holat|edge case|bottleneck|bo.g.iq joy|sababini tushuntir|taqqosla|solishtir|yopiq halqa|yo.nalish zanjiri|yagona to.g.ri|boshqa variantlar|shartlarga mos|resurs taqsimot|ish rejasi|ishchilar?\s+taqsim|modullar?\s+jadval|eng kam umumiy vaqt|soatbay jadval|cheklovli jadval)/iu],
 ["research", /(?:qidir(?:ib)?(?:\s+\w+){0,2}\s+ber|izla(?:b)?\s+ber|manbalarni?\s+(?:qidir|izla|top)|havolalarni?\s+top|internetdan\s+(?:qidir|izla)|tadqiqot|yangiliklar|bugun|hozir|so.nggi|latest|current|find|search|research|vakansiya|ish\s+o.rn\w*)/iu],
];
const ROLE_MAP = Object.freeze({
 marketplace:["product-growth-agent","backend-agent","qa-agent","security-agent"],
 legal:["legal-agent","research-agent","security-agent","qa-agent"],
 research:["research-agent","verifier","analyst","qa-agent"],
 coding:["software-builder-agent","qa-agent","backend-agent","security-agent"],
 translation:["translator-agent","qa-agent"],
 document:["document-agent","qa-agent"],
 business:["product-growth-agent","research-agent","analyst","data-analyst-agent"],
 education:["educator-agent","core-architect"],
 creative:["product-growth-agent","chat-coordinator"],
 math:["data-analyst-agent","qa-agent"],
 reasoning:["analyst","verifier","qa-agent"],
 conversation:["generalist","chat-coordinator"],
 general:["generalist","core-architect","verifier"]
});
function cleanTask(value){return String(value||"").replace(/\s+/g," ").trim().slice(0,4000);}
function route(value){
 const task=cleanTask(value), text=task.toLocaleLowerCase("uz");
 const current=/(?:bugun|bugungi|hozir|ayni paytda|so.nggi|joriy|today|right now|current|latest|202[5-9])/iu.test(text);
 const explicitSearch=/(?:qidir(?:ib)?(?:\s+\w+){0,2}\s+ber|izla(?:b)?\s+ber|internetdan\s+(?:qidir|izla)|manbalarni?\s+(?:qidir|izla|top)|havolalarni?\s+top|search\s+(?:online|the web)|find\s+(?:sources|official|evidence)|look up|research)/iu.test(text);
 let category="general";
 if(/^(?:salom|assalomu alaykum|rahmat|hello|hi|xayr)[!.?\s]*$/iu.test(text)) category="conversation";
 else {const match=RULES.find(([,pattern])=>pattern.test(text));if(match)category=match[0];}
 if(category==="general"&&explicitSearch)category="research";
 const needsWebResearch=Boolean(task)&&(current||explicitSearch||category==="research"||category==="legal"||
  (category==="business"&&/(?:bozor|raqobatchi|narx|trend|mijozlar|market|competitor)/iu.test(text))||
  (category==="general"&&/[?？]/u.test(text)));
 let roles=[...(ROLE_MAP[category]||ROLE_MAP.general)];
 if(category==="coding" && /(?:frontend|interfeys|dizayn|css|html)/iu.test(text)) roles=["frontend-agent","qa-agent","software-builder-agent","security-agent"];
 if(category==="coding" && /(?:backend|api|server|database|ma.lumotlar bazasi)/iu.test(text)) roles=["backend-agent","qa-agent","software-builder-agent","security-agent"];
 if(category==="coding" && /(?:deploy|render|hosting|serverga joyla)/iu.test(text)) roles=["devops-agent","qa-agent","backend-agent","software-builder-agent"];
 if(/(?:xavfsiz|himoya|parol|maxfiy|security|hujum|ruxsat)/iu.test(text) && !roles.includes("security-agent")) roles.splice(Math.max(0,roles.length-1),0,"security-agent");
 if(needsWebResearch&&!roles.includes("research-agent"))roles.unshift("research-agent");
 if(needsWebResearch&&!roles.includes("verifier"))roles.push("verifier");
 roles=[...new Set(roles)].slice(0,5);
 return {category,roles,needsWebResearch,current,explicitSearch};
}
module.exports={route,cleanTask,ROLE_MAP};
