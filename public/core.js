"use strict";
(() => {
 const $=id=>document.getElementById(id);
 const base=()=>{const v=window.ULUGBEK_API_BASE_URL;return typeof v==="string"&&v.trim()?v.trim().replace(/\/$/,""):location.origin};
 async function api(path,options={}){const r=await fetch(base()+path,{...options,cache:"no-store",headers:{"Content-Type":"application/json",...(options.headers||{})}});let d={};try{d=await r.json()}catch(_){}if(!r.ok)throw Error(d.error||("HTTP "+r.status));return d}
 function setText(id,value){$(id).textContent=value==null?"—":String(value)}
 function statusPill(ok,text){const n=$("overall");n.className="pill "+(ok?"ok":"bad");n.textContent=text}
 function sessionId(){
  try{
   let value=sessionStorage.getItem("ulugbek-core-session");
   if(!/^[a-zA-Z0-9_-]{8,80}$/.test(value||"")){
    value=typeof crypto!=="undefined"&&crypto.randomUUID?crypto.randomUUID().replace(/-/g,""):"core"+Date.now().toString(36)+Math.random().toString(36).slice(2);
    sessionStorage.setItem("ulugbek-core-session",value);
   }
   return value;
  }catch(_){return "core"+Date.now().toString(36)+Math.random().toString(36).slice(2)}
 }
 async function refresh(){
  $("notice").textContent="Server va agent holati tekshirilmoqda…";
  try{
   const [h,a,c]=await Promise.all([api("/api/health"),api("/api/ai/status"),api("/api/capabilities")]);
   const online=h.ok===true;statusPill(online,online?"Backend ishlayapti":"Backend xatosi");
   setText("backend",online?"ONLINE":"OFFLINE");setText("version","Versiya "+(h.version||"—")+" · Node "+(h.nodeVersion||"server"));
   const configured=a.model?.configured===true||h.aiConfigured===true;
   setText("model",configured?(a.model?.model||h.modelName||"Ulangan"):"Ulanmagan");
   setText("provider",configured?(a.model?.provider||h.modelProvider||"Model mavjud"):"Ichki fallback rejimi");
   setText("architecture",a.specialistFleet?"Universal CORE":"Universal agent");
   setText("agents",a.specialistFleet?.maxAgents||h.agentFleet?.maxAgents||"Dinamik");
   $("notice").textContent=configured?"AI modeli serverda sozlangan. Chat so‘rovlari CORE tahlili va mos mutaxassisliklar orqali yo‘naltiriladi.":"Backend ishlayapti, lekin tashqi/local AI modeli ulanmagan. Chat CORE orqali mavjud ichki bilim, tadqiqot va fallback imkoniyatlaridan foydalanadi; generativ model javoblari kafolatlanmaydi.";
   window.__coreCaps=c;
   setText("updated","Yangilandi: "+new Date().toLocaleTimeString("uz-UZ"));
  }catch(e){statusPill(false,"Ulanish tekshiruvi muvaffaqiyatsiz");$("notice").textContent="Server holatini olib bo‘lmadi: "+e.message;setText("backend","Tekshirib bo‘lmadi")}
 }
 $("refresh").addEventListener("click",refresh);
 $("task-form").addEventListener("submit",async e=>{
  e.preventDefault();const task=$("task").value.trim();if(!task)return;
  const button=$("plan"),out=$("result");button.disabled=true;button.textContent="CORE chat ishlayapti…";out.hidden=false;out.textContent="Topshiriq ULUGBEK AI chatiga yuborildi. CORE tahlil, bilim va mavjud tadqiqot imkoniyatlarini ishga solmoqda…";
  try{
   const d=await api("/api/chat",{method:"POST",body:JSON.stringify({message:task,sessionId:sessionId(),countryCode:"UZ"})});
   if(typeof d.reply!=="string"||!d.reply.trim())throw Error("Chat javob matnini qaytarmadi.");
   const meta=[];
   if(Array.isArray(d.agents)&&d.agents.length)meta.push("Agentlar: "+d.agents.join(", "));
   if(d.webSearchUsed===true)meta.push("Internet tadqiqoti: ishlatildi");
   else if(d.webSearchUsed===false)meta.push("Internet tadqiqoti: ishlatilmadi");
   if(d.reasoning?.answerable===false)meta.push("Tekshiruv: ishonchli javob uchun dalil yetarli emas");
   meta.push("Rejim: "+(d.mode||"ULUGBEK AI chat"));
   out.textContent=d.reply+(meta.length?"\n\n—\nCORE ma’lumoti\n"+meta.join("\n"):"");
  }catch(err){out.textContent="Chat javobi olinmadi: "+err.message+"\n\nAsosiy chat sahifasidan ham urinib ko‘rishingiz mumkin."}
  finally{button.disabled=false;button.textContent="Chat orqali javob olish"}
 });
 refresh();
})();