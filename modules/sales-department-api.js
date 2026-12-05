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
const SERVICES=["Telegram bot","Biznes avtomatlashtirish","AI agent","Web sayt","CRM","Mobil ilova","AI mijozlar xizmati","Boshqa"];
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
function createSalesDepartment({requireAdmin,dataDir=path.join(process.cwd(),"data")}){
 const r=express.Router(),s=createSalesStore({filePath:path.join(dataDir,"sales-department.json")});
 r.use((q,p,n)=>{p.set("Cache-Control","no-store");return requireAdmin(q,p,n)});
 r.get("/status",async(q,p)=>{try{const d=await s.list(),counts=Object.fromEntries(STAGES.map(v=>[v,d.leads.filter(x=>x.stage===v).length]));p.json({ok:true,department:"ULUGBEK AI SALES",mode:"independent-sales-workflow",agents:SALES_AGENTS,services:SERVICES,stages:STAGES,counts,leadCount:d.leads.length,activityCount:d.activities.length,storage:"server-json",persistentStorageConfigured:Boolean(process.env.ULUGBEK_DATA_DIR),externalActions:"approval-required"})}catch(e){p.status(500).json({ok:false,error:"Sotuv holatini o‘qib bo‘lmadi."})}});
 r.get("/leads",async(q,p)=>{try{const d=await s.list();p.json({ok:true,leads:d.leads,activities:d.activities.slice(0,100)})}catch(e){p.status(500).json({ok:false,error:"CRM ma’lumotlarini o‘qib bo‘lmadi."})}});
 r.post("/leads",async(q,p)=>{const company=safe(q.body?.company,120),need=safe(q.body?.need,2000);if(!company||!need)return p.status(400).json({ok:false,error:"Kompaniya nomi va mijoz ehtiyoji majburiy."});try{const lead=await s.addLead({...q.body,company,need});p.status(201).json({ok:true,lead})}catch(e){p.status(500).json({ok:false,error:"Mijoz CRM bazasiga saqlanmadi."})}});
 r.patch("/leads/:id",async(q,p)=>{try{const lead=await s.updateLead(q.params.id,q.body||{});if(!lead)return p.status(404).json({ok:false,error:"Mijoz topilmadi."});p.json({ok:true,lead})}catch(e){p.status(500).json({ok:false,error:"Mijoz kartasi yangilanmadi."})}});
 r.post("/agents/run",async(q,p)=>{const id=safe(q.body?.leadId,80);if(!id)return p.status(400).json({ok:false,error:"leadId majburiy."});try{const d=await s.list(),l=d.leads.find(x=>x.id===id);if(!l)return p.status(404).json({ok:false,error:"Mijoz topilmadi."});const workflow=buildWorkflow(l);await s.addActivity({leadId:id,type:"agent_workflow_created",text:"Agentlar ish rejasini tayyorladi; tashqi xabar yuborilmadi."});p.status(201).json({ok:true,workflow})}catch(e){p.status(500).json({ok:false,error:"Agentlar ish rejasini tayyorlay olmadi."})}});
 r.get("/activities",async(q,p)=>{try{const d=await s.list();p.json({ok:true,activities:d.activities.slice(0,200)})}catch(e){p.status(500).json({ok:false,error:"Faoliyat jurnalini o‘qib bo‘lmadi."})}});
 return r
}
module.exports={createSalesDepartment,createSalesStore,buildWorkflow,SALES_AGENTS,STAGES,SERVICES};
