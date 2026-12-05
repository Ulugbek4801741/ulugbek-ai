"use strict";
const express=require("express"),fs=require("node:fs/promises"),path=require("node:path"),crypto=require("node:crypto");
const SALES_AGENTS=[
["director","Sotuv direktori","Vazifalarni taqsimlash va natijani nazorat qilish"],
["market-research","Bozor tadqiqotchisi","Mijoz segmenti va talabni tahlil qilish"],
["lead-finder","Mijoz qidiruvchi","Kiritilgan manbalarni tekshirish va leadlarni tartiblash"],
["needs-analyst","Ehtiyoj tahlilchisi","Mijoz muammosi va talablarini aniqlashtirish"],
["solution-architect","Yechim arxitektori","Mos xizmat va bajarish bosqichlarini taklif qilish"],
["proposal-writer","Taklif tayyorlovchi","Tijorat taklifi loyihasini yozish"],
["sales","Sotuv menejeri","Muloqot matni va keyingi qadamni tayyorlash"],
["negotiation","Muzokara yordamchisi","Kelishuv savollarini tayyorlash"],
["crm","CRM menejeri","Mijoz holati va tarixini yuritish"],
["quality","Sifat nazoratchisi","Dalillar, narx va va'dalarni tekshirish"]
].map(([id,name,task])=>({id,name,task}));
const STAGES=["new","qualified","proposal","negotiation","won","lost"];
const STAGE_LABELS={new:"Yangi",qualified:"Saralangan",proposal:"Taklif yuborildi",negotiation:"Muzokara",won:"Yakunlandi",lost:"Bekor qilindi"};
const SERVICES=["Telegram bot","Biznes avtomatlashtirish","AI agent","Web sayt","CRM","Mobil ilova","AI mijozlar xizmati","Windows dasturi","iOS ilova","Boshqa"];
const safe=(v,n=500)=>typeof v==="string"?v.trim().slice(0,n):"";
function createSalesStore({filePath}){
 let queue=Promise.resolve();
 async function read(){try{const x=JSON.parse(await fs.readFile(filePath,"utf8"));return{leads:Array.isArray(x.leads)?x.leads:[],activities:Array.isArray(x.activities)?x.activities:[]}}catch(e){if(e.code==="ENOENT")return{leads:[],activities:[]};throw e}}
 async function write(x){await fs.mkdir(path.dirname(filePath),{recursive:true});const t=filePath+"."+process.pid+".tmp";await fs.writeFile(t,JSON.stringify(x,null,2),{mode:0o600});await fs.rename(t,filePath)}
 function mutate(fn){const p=queue.catch(()=>{}).then(async()=>{const x=await read(),r=await fn(x);await write(x);return r});queue=p;return p}
 return{
 list:read,
 addLead:i=>mutate(x=>{const now=new Date().toISOString(),lead={id:crypto.randomUUID(),company:safe(i.company,120),contact:safe(i.contact,120),email:safe(i.email,180),phone:safe(i.phone,40),website:safe(i.website,500),service:SERVICES.includes(i.service)?i.service:"Boshqa",need:safe(i.need,2000),budget:safe(i.budget,100),source:safe(i.source,500),stage:"new",sourceVerified:false,createdAt:now,updatedAt:now,notes:[]};x.leads.unshift(lead);x.activities.unshift({id:crypto.randomUUID(),leadId:lead.id,type:"lead_created",text:"Yangi mijoz CRM bazasiga qo‘shildi.",at:now});return lead}),
 updateLead:(id,p)=>mutate(x=>{const l=x.leads.find(v=>v.id===id);if(!l)return null;if(STAGES.includes(p.stage))l.stage=p.stage;if(typeof p.sourceVerified==="boolean")l.sourceVerified=p.sourceVerified;if(typeof p.note==="string"&&p.note.trim())l.notes.unshift({text:safe(p.note,1000),at:new Date().toISOString()});l.updatedAt=new Date().toISOString();x.activities.unshift({id:crypto.randomUUID(),leadId:id,type:"lead_updated",text:"Mijoz kartasi yangilandi.",at:l.updatedAt});return l}),
 addActivity:a=>mutate(x=>{const v={id:crypto.randomUUID(),at:new Date().toISOString(),...a};x.activities.unshift(v);x.activities=x.activities.slice(0,500);return v})
 }
}
function buildWorkflow(l){return{leadId:l.id,title:(l.company||"Mijoz")+" uchun "+(l.service||"xizmat")+" sotuv rejasi",steps:[
{agent:"market-research",title:"Bozor segmentini tahlil qilish",result:"Mijoz faoliyati, auditoriyasi va muammosini aniqlashtiring."},
{agent:"needs-analyst",title:"Ehtiyojni aniqlashtirish",result:l.need||"Talabni mijozdan aniqlashtiring."},
{agent:"solution-architect",title:"Yechim loyihasi",result:(l.service||"Xizmat")+" uchun kichik MVP va qabul mezonlarini belgilang."},
{agent:"proposal-writer",title:"Tijorat taklifi",result:"Narx va muddat faqat texnik hajm hamda mijoz bilan kelishilgandan keyin belgilanadi."},
{agent:"sales",title:"Keyingi aloqa",result:"Ehtiyoj va uchrashuv vaqtini so‘raydigan xabar loyihasini tayyorlang."},
{agent:"quality",title:"Sifat nazorati",result:"Tasdiqlanmagan budjet, muddat yoki bajarilgan ish haqida da'vo qilmang."}],
outreachDraft:"Assalomu alaykum! "+(l.company||"kompaniyangiz")+" uchun "+(l.service||"xizmat").toLowerCase()+" bo‘yicha yechim taklif qilmoqchimiz. Sizga ayni paytda qaysi jarayonni yaxshilash muhim? Talablaringizni bilsak, mos yechim va ish hajmini tayyorlaymiz.",
execution:"draft_only",externalMessageSent:false,createdAt:new Date().toISOString()}}
function createOllamaClient({fetchImpl=globalThis.fetch,env=process.env}={}){
 const base=String(env.OLLAMA_BASE_URL||"https://ollama.com/api").replace(/\/+$/,"");
 const configured=()=>Boolean(String(env.OLLAMA_API_KEY||"").trim());
 const headers=()=>({Authorization:"Bearer "+env.OLLAMA_API_KEY,"Content-Type":"application/json"});
 async function models(){
  if(!configured())throw new Error("OLLAMA_API_KEY sozlanmagan.");
  const response=await fetchImpl(base+"/tags",{headers:headers(),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error("Ollama model ro‘yxatini qaytarmadi (HTTP "+response.status+").");
  const data=await response.json();
  return Array.isArray(data.models)?data.models.map(x=>x.name).filter(Boolean):[];
 }
 async function chat(prompt){
  const available=await models(),model=String(env.OLLAMA_MODEL||available[0]||"").trim();
  if(!model)throw new Error("Ollama hisobida foydalanish mumkin bo‘lgan model topilmadi.");
  const response=await fetchImpl(base+"/chat",{method:"POST",headers:headers(),signal:AbortSignal.timeout(30000),body:JSON.stringify({model,messages:[
   {role:"system",content:"Siz ULUGBEK AI savdo bo‘limining yordamchisiz. Faqat o‘zbek tilida aniq, odobli va halol savdo matni yozing. Narx, muddat, kafolat yoki bajarilgan ishni o‘ylab topmang. Faqat loyiha matnini qaytaring."},
   {role:"user",content:String(prompt||"").slice(0,5000)}
  ],stream:false})});
  if(!response.ok)throw new Error("Ollama javob bermadi (HTTP "+response.status+").");
  const data=await response.json(),content=String(data.message?.content||"").trim();
  if(!content)throw new Error("Ollama bo‘sh javob qaytardi.");
  return {model,content};
 }
 return {status:()=>({configured:configured(),provider:"ollama-cloud",baseUrl:base,model:env.OLLAMA_MODEL||null}),models,chat};
}
function createSalesDepartment({requireAdmin,dataDir=path.join(process.cwd(),"data"),ollamaClient=createOllamaClient()}){
 const r=express.Router(),s=createSalesStore({filePath:path.join(dataDir,"sales-department.json")});
 r.use((q,p,n)=>{p.set("Cache-Control","no-store");return requireAdmin(q,p,n)});
 r.get("/ai/status",(q,p)=>p.json({ok:true,ollama:ollamaClient.status()}));
 r.post("/ai/test",async(q,p)=>{try{const result=await ollamaClient.chat("ULUGBEK AI Ollama ulanishini tekshirish uchun faqat: Ulanish muvaffaqiyatli. deb javob bering.");p.json({ok:true,provider:"ollama-cloud",model:result.model,reply:result.content})}catch(e){p.status(503).json({ok:false,provider:"ollama-cloud",error:e.message||"Ollama ulanishini tekshirib bo‘lmadi."})}});
 r.get("/status",async(q,p)=>{try{const d=await s.list(),counts=Object.fromEntries(STAGES.map(v=>[v,d.leads.filter(x=>x.stage===v).length]));p.json({ok:true,department:"ULUGBEK AI BUSINESS",mode:"sales-workspace",agents:SALES_AGENTS,services:SERVICES,stages:STAGES,stageLabels:STAGE_LABELS,counts,leadCount:d.leads.length,activityCount:d.activities.length,storage:"server-json",persistentStorageConfigured:Boolean(process.env.ULUGBEK_DATA_DIR),externalActions:"approval-required",integrations:{telegram:{configured:false,status:"not-connected",note:"Telegram Bot yoki Business webhook hali sozlanmagan."},instagram:{configured:false,status:"not-connected",note:"Instagram API ruxsati hali sozlanmagan."},ollama:{configured:ollamaClient.status().configured,status:ollamaClient.status().configured?"credentials-configured":"not-configured"}}})}catch(e){p.status(500).json({ok:false,error:"Sotuv holatini o‘qib bo‘lmadi."})}});
 r.get("/leads",async(q,p)=>{try{const d=await s.list();p.json({ok:true,leads:d.leads,activities:d.activities.slice(0,100)})}catch(e){p.status(500).json({ok:false,error:"CRM ma’lumotlarini o‘qib bo‘lmadi."})}});
 r.post("/leads",async(q,p)=>{const company=safe(q.body?.company,120),need=safe(q.body?.need,2000);if(!company||!need)return p.status(400).json({ok:false,error:"Kompaniya nomi va mijoz ehtiyoji majburiy."});try{const lead=await s.addLead({...q.body,company,need});p.status(201).json({ok:true,lead})}catch(e){p.status(500).json({ok:false,error:"Mijoz CRM bazasiga saqlanmadi."})}});
 r.patch("/leads/:id",async(q,p)=>{try{const lead=await s.updateLead(q.params.id,q.body||{});if(!lead)return p.status(404).json({ok:false,error:"Mijoz topilmadi."});p.json({ok:true,lead})}catch(e){p.status(500).json({ok:false,error:"Mijoz kartasi yangilanmadi."})}});
 r.post("/agents/run",async(q,p)=>{const id=safe(q.body?.leadId,80);if(!id)return p.status(400).json({ok:false,error:"leadId majburiy."});try{const d=await s.list(),l=d.leads.find(x=>x.id===id);if(!l)return p.status(404).json({ok:false,error:"Mijoz topilmadi."});const workflow=buildWorkflow(l);let ai={used:false,provider:"native-fallback"};if(ollamaClient.status().configured){try{const generated=await ollamaClient.chat("Mijoz kompaniyasi: "+l.company+"\nXizmat: "+l.service+"\nEhtiyoj: "+l.need+"\nMijozga yuborish uchun qisqa, shaxsiylashtirilgan birinchi aloqa xabari loyihasini yozing. Narx yoki muddatni taxmin qilmang.");workflow.outreachDraft=generated.content;ai={used:true,provider:"ollama-cloud",model:generated.model}}catch(e){ai={used:false,provider:"native-fallback",error:e.message||"Ollama ishlamadi."}}}await s.addActivity({leadId:id,type:"agent_workflow_created",text:ai.used?"Ollama AI yordamida xabar loyihasi tayyorlandi; tashqi xabar yuborilmadi.":"Agentlar ish rejasini tayyorladi; tashqi xabar yuborilmadi."});p.status(201).json({ok:true,workflow,ai})}catch(e){p.status(500).json({ok:false,error:"Agentlar ish rejasini tayyorlay olmadi."})}});
 r.get("/activities",async(q,p)=>{try{const d=await s.list();p.json({ok:true,activities:d.activities.slice(0,200)})}catch(e){p.status(500).json({ok:false,error:"Faoliyat jurnalini o‘qib bo‘lmadi."})}});
 return r
}
module.exports={createSalesDepartment,createSalesStore,createOllamaClient,buildWorkflow,SALES_AGENTS,STAGES,STAGE_LABELS,SERVICES};