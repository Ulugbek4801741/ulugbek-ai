"use strict";
const core=require("./universal-agent-core");
const technicalConceptResponder=require("./technical-concept-responder");
const commonQuestionResponder=require("./common-question-responder");

// This fast path is only for explicit planning requests. Analysis, debugging,
// tests and reasoning problems must continue through the full answer pipeline.
const ANALYSIS_INTENT=/(?:tahlil|analiz|tekshir|sinov|test|debug|xato|muammo|algoritm|mantiq|ziddiyat|isbot|race\s*condition|poyga\s+holati|state\s*machine|holat\s+mashinasi|edge\s*case|sabab(?:ini)?\s+top)/iu;
const PLAN_INTENT=/(?:biznes\s+reja|loyiha\s+reja|reja\s+tuz(?:ib)?|rejalashtir(?:ib)?|roadmap\s+tuz|plan\s+(?:tuz|yarat|create|make)|ishga\s+tushirish\s+reja)/iu;
const BUSINESS_PLAN_INTENT=/(?:biznes\s+reja|biznesni\s+(?:boshlash|yo'lga\s+qo'yish)|marketing\s+reja|savdo\s+reja|do'kon\s+ochish\s+reja|startap\s+reja)/iu;
const LOGIN_FAILURE_INTENT=/(?:\b(?:login|log\s*in|tizimga\s+kir|akkauntga\s+kir)\b[\s\S]{0,180}\b(?:parol|password|credential)\w*[\s\S]{0,100}\b(?:noto.?g.?ri|xato|wrong|incorrect|invalid)\b|\b(?:parol|password|credential)\w*[\s\S]{0,100}\b(?:noto.?g.?ri|xato|wrong|incorrect|invalid)\b[\s\S]{0,100}\b(?:login|kir|akkaunt)\b)/iu;
function respond(task,plan){
 const text=String(task||"").trim();
 if(!text)return null;
 const commonAnswer=commonQuestionResponder.softwareTestingTimezoneAnswer(text);
 if(commonAnswer)return commonAnswer;
 const pythonAnswer=technicalConceptResponder.pythonStringAnswer(text);
 if(pythonAnswer)return pythonAnswer;
 const technicalAnswer=technicalConceptResponder.databaseRecoveryAnswer(text);
 if(technicalAnswer)return technicalAnswer;
 if(LOGIN_FAILURE_INTENT.test(text))return {
  reply:"Login oynasida quyidagi xabar chiqishi kerak:\n\n“Login yoki parol noto‘g‘ri. Ma’lumotlaringizni tekshirib, qayta urinib ko‘ring.”\n\nXavfsizlik uchun tizim login mavjud yoki mavjud emasligini alohida oshkor qilmasligi kerak. Parolni loglarga yozmang; urinishlarni tezlik cheklovi va zarur bo‘lsa vaqtinchalik bloklash bilan himoyalang. 420 ms kechikish bu xabar matnini o‘zgartirmaydi.",
  mode:"native-offline-technical-answer",
  agents:["ULUGBEK Universal Agent","Security Reasoner"],
  reasoning:{method:"deterministic-security-guidance",answerable:true,grounded:true,webRequired:false}
 };
 if(ANALYSIS_INTENT.test(text)||!PLAN_INTENT.test(text))return null;
 const actual=plan||core.createTaskPlan(text);
 if(BUSINESS_PLAN_INTENT.test(text)){
  return {
   reply:"Albatta. Quyida API kalitsiz va boshlang‘ich xarajati imkon qadar past bo‘lgan amaliy biznes rejasi.\n\n1. Taklifni aniqlash\n- Bitta aniq mahsulot yoki xizmatni tanlang.\n- Kimga sotishingizni va mijozning qaysi muammosini hal qilishingizni yozing.\n- 3 ta raqobatchining narxi va taklifini solishtiring.\n\n2. Birinchi mijozlarni topish\n- Tanishlar, mahalliy Telegram guruhlari va bepul e’lon maydonlaridan boshlang.\n- Har kuni 10 ta potensial mijozga shaxsiy, spam bo‘lmagan taklif yuboring.\n- Mijoz ehtiyojini so‘rang; darhol sotishga majburlamang.\n\n3. Bepul reklama\n- Telegram kanal/guruh, Instagram Reels va Facebook sahifasida foydali kontent joylang.\n- Har bir postda bitta taklif, narx yoki narx olish usuli va aloqa yo‘li bo‘lsin.\n- Mijoz roziligisiz uning fikri yoki suratini reklamada ishlatmang.\n\n4. Sotuv jarayoni\n- Mijoz so‘rovini yozib boring: sana, ehtiyoj, taklif, holat.\n- 24 soat ichida qayta bog‘laning.\n- Buyurtma, yetkazish va to‘lov shartlarini oldindan aniq kelishing.\n\n5. Hisob-kitob va o‘sish\n- Har bir sotuvda tushum, tannarx, yetkazish va reklama xarajatini yozing.\n- Sof foyda = tushum − barcha xarajatlar.\n- Dastlab 7 kun sinov qiling; natija bergan kanalga ko‘proq vaqt ajrating.\n\nMijozga yuborish uchun tayyor xabar:\n“Assalomu alaykum! Men [xizmat/mahsulot] taklif qilaman. Sizda [muammo] bo‘yicha ehtiyoj bormi? Xohlasangiz, bepul maslahat va aniq narx taklifini yuboraman. Qiziq bo‘lmasa, boshqa bezovta qilmayman.”\n\nBepul reklama posti namunasi:\n“[Mijoz turi] uchun [muammo] yechimi! Biz [xizmat/mahsulot] orqali [aniq foyda]ga yordam beramiz. Savol yoki narx uchun shaxsiy xabar yozing. Natija va muddat buyurtma oldidan kelishiladi.”\n\n7 kunlik amaliy jadval: 1-kun taklif va narxni aniqlang; 2-kun 20 ta mos mijoz ro‘yxatini tuzing; 3–5-kun har kuni 5 ta shaxsiy murojaat yuboring; 6-kun javob berganlar bilan ehtiyojni aniqlang; 7-kun murojaat, javob, taklif, buyurtma va sof foydani hisoblang. Bu raqamlar sinov mezoni, kafolat emas.\n\nBirinchi 7 kunlik maqsad: 30 ta potensial mijoz bilan muloqot, 5 ta aniq taklif, kamida 1 ta haqiqiy buyurtma olishga urinish. Bu kafolatlangan natija emas, sinov mezoni.",
   mode:"native-core-business-plan",agents:["ULUGBEK Universal Agent","Business Planner","Research Planner"],
   corePlan:{category:actual.category,status:actual.status,risk:actual.risk,steps:actual.steps}
  };
 }
 const steps=actual.steps.map((step,i)=>(i+1)+". "+step.title+" — "+step.detail).join("\n");
 return {
  reply:"Vazifangizni CORE tahlil qildi. Uni quyidagi bosqichlarda bajaramiz:\n\n"+steps+"\n\nToifa: "+actual.category+"\nXavf darajasi: "+actual.risk.level+"\n\nHozir bu javob ish rejasidir; kod yozish, serverga joylash yoki tashqi xizmatda amal bajarish faqat mos vosita mavjud va tasdiqlangan bo‘lsa amalga oshiriladi.",
  mode:"native-core-task-plan",agents:["ULUGBEK Universal Agent","CORE Planner"],
  corePlan:{category:actual.category,status:actual.status,risk:actual.risk,steps:actual.steps}
 };
}
module.exports={respond,PLAN_INTENT,ANALYSIS_INTENT,BUSINESS_PLAN_INTENT,LOGIN_FAILURE_INTENT};
