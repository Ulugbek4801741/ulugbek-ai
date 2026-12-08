"use strict";
(() => {
 const $=id=>document.getElementById(id);
 const base=()=>{const v=window.ULUGBEK_API_BASE_URL;return typeof v==="string"&&v.trim()?v.trim().replace(/\/$/,""):location.origin};
 async function api(path,options={}){const r=await fetch(base()+path,{...options,cache:"no-store",headers:{"Content-Type":"application/json",...(options.headers||{})}});let d={};try{d=await r.json()}catch(_){}if(!r.ok)throw Error(d.error||("HTTP "+r.status));return d}
 function setText(id,value){$(id).textContent=value==null?"—":String(value)}
 function statusPill(ok,text){const n=$("overall");n.className="pill "+(ok?"ok":"bad");n.textContent=text}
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
   $("notice").textContent=configured?"AI modeli serverda sozlangan. Mutaxassisliklar vazifaga qarab tanlanadi.":"Backend ishlayapti, lekin tashqi/local AI modeli ulanmagan. Ichki imkoniyatlar va xavfsiz rejalash mavjud; generativ model javoblari kafolatlanmaydi.";
   setText("updated","Yangilandi: "+new Date().toLocaleTimeString("uz-UZ"));
   window.__coreCaps=c;
  }catch(e){statusPill(false,"Ulanish tekshiruvi muvaffaqiyatsiz");$("notice").textContent="Server holatini olib bo‘lmadi: "+e.message;setText("backend","Tekshirib bo‘lmadi")}
 }
 $("refresh").addEventListener("click",refresh);
 $("task-form").addEventListener("submit",async e=>{
  e.preventDefault();const task=$("task").value.trim();if(!task)return;
  const button=$("plan"),out=$("result");button.disabled=true;button.textContent="Reja tuzilmoqda…";out.hidden=false;out.textContent="CORE topshiriqni xavfsizlik va bajarish mezonlari bo‘yicha tahlil qilmoqda…";
  try{const d=await api("/api/workflows",{method:"POST",body:JSON.stringify({task})});const w=d.workflow||{};const steps=Array.isArray(w.steps)?w.steps:[];out.textContent=["HOLAT: "+(w.status||"reja tayyor"),"XAVF: "+(w.risk?.level||w.riskLevel||"baholanmoqda"),"",...steps.map((s,i)=>(i+1)+". "+(s.title||s.name||"Bosqich")+(s.detail?" — "+s.detail:"")),"","TASHQI AMAL: bajarilmadi. Bu panel faqat reja tuzadi; tashqi ishlar uchun alohida ruxsat va tasdiq kerak."].join("\n");}
  catch(err){out.textContent="Reja tuzilmadi: "+err.message}
  finally{button.disabled=false;button.textContent="Reja tuzish"}
 });
 refresh();
})();