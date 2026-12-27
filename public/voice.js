"use strict";
const $ = (id) => document.getElementById(id);
const messages = $("messages"), status = $("status"), orb = $("orb");
const STORE = "ulugbek_voice_profile_v1", CHAT = "ulugbek_voice_chat_v1";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null, lastReply = "", objectUrl = "", audioUrl = "", audioPlayer = null, micStream = null, sending = false, voiceReplyEnabled = false;
const SESSION_KEY = "ulugbek_voice_session_v1";
function voiceSessionId(){
  try {
    let id=localStorage.getItem(SESSION_KEY)||"";
    if(!/^[a-zA-Z0-9_-]{8,80}$/.test(id)){id=(crypto.randomUUID?crypto.randomUUID().replace(/-/g,""):"v"+Date.now().toString(36)+Math.random().toString(36).slice(2));localStorage.setItem(SESSION_KEY,id);}
    return "voice-"+id;
  } catch (_) { return "voice-"+Date.now().toString(36)+Math.random().toString(36).slice(2); }
}
function setStatus(text){status.textContent=text;}
function speakOnDevice(text){
 if(!("speechSynthesis" in window)||typeof SpeechSynthesisUtterance==="undefined")return false;
 try{
  const synth=window.speechSynthesis;synth.cancel();synth.resume();
  const utterance=new SpeechSynthesisUtterance(String(text||"").slice(0,2500));
  const voices=synth.getVoices()||[];
  const uzVoice=voices.find(v=>/^uz(-|$)/i.test(v.lang||""));
  const fallbackVoice=uzVoice||voices.find(v=>/^ru(-|$)/i.test(v.lang||""))||voices.find(v=>/^en(-|$)/i.test(v.lang||""))||voices[0];
  if(fallbackVoice){utterance.voice=fallbackVoice;utterance.lang=fallbackVoice.lang||"uz-UZ";}
  else utterance.lang="uz-UZ";
  utterance.rate=0.95;utterance.pitch=1;utterance.volume=1;
  utterance.onstart=()=>setStatus(uzVoice?"Telefonning o‘zbekcha ovozi ishlayapti…":"Telefon ovozi ishlayapti (o‘zbekcha ovoz topilmasa, mavjud ovoz ishlatiladi)…");
  utterance.onend=()=>{if(!audioPlayer)setStatus("Telefon ovozi tugadi.");};
  utterance.onerror=(event)=>{if(!audioPlayer)setStatus("Telefon TTS xatosi: "+(event.error||"ovoz mavjud emas"));};
  synth.speak(utterance);return true;
 }catch(_){return false;}
}
function apiUrl(path){
 const base=typeof window.ULUGBEK_API_BASE_URL==="string"?window.ULUGBEK_API_BASE_URL.trim().replace(/\/$/,""):"";
 if(!base)throw new Error("Backend manzili public/config.js faylida sozlanmagan.");
 return base+path;
}
function addMessage(text, role, save=true){
  const p=document.createElement("div"); p.className="bubble "+role;
  const body=document.createElement("span"); body.textContent=text; p.append(body);
  if(role==="assistant"){
    const read=document.createElement("button"); read.type="button"; read.className="voice-read-button";
    read.textContent="🔊 Ovozli o‘qish"; read.setAttribute("aria-label","Javobni ovoz chiqarib o‘qish");
    read.addEventListener("click",()=>{unlockSpeech();speak(text);});
    p.append(read);
  }
  messages.append(p);
  if(save){try{const items=JSON.parse(localStorage.getItem(CHAT)||"[]");items.push({text,role});localStorage.setItem(CHAT,JSON.stringify(items.slice(-80)));}catch(_){}}
  p.scrollIntoView({block:"nearest",behavior:"smooth"});
}
function showHistory(){
  try{const items=JSON.parse(localStorage.getItem(CHAT)||"[]");items.forEach(x=>{if(x&&typeof x.text==="string"&&["user","assistant"].includes(x.role))addMessage(x.text,x.role,false);});}catch(_){}
  if(messages.children.length){$("welcome").hidden=true;}
}
function avatarName(){return $("name").value.trim()||"ULUGBEK AI";}
function saveProfile(){try{localStorage.setItem(STORE,JSON.stringify({name:$("name").value,lang:$("lang").value}));}catch(_){}}
function loadProfile(){try{const p=JSON.parse(localStorage.getItem(STORE)||"{}");if(typeof p.name==="string")$("name").value=p.name;if(typeof p.lang==="string"&&[...$("lang").options].some(o=>o.value===p.lang))$("lang").value=p.lang;}catch(_){} $("greeting").textContent="Salom! Men "+avatarName();}
async function requestMicPermission(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$("permission-status").textContent="Bu brauzer mikrofon ruxsatini boshqarishni qo‘llamaydi. HTTPS orqali Chrome’da oching.";throw new Error("Mikrofon uchun HTTPS va mos brauzer kerak.");}
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  stream.getTracks().forEach(track=>track.stop());
  $("permission-status").textContent="Mikrofonga ruxsat berildi. Gapirish tugmasini bosing.";
  return true;
}
async function speakThroughHttp(text){
  try{
    const response=await fetch(apiUrl("/api/voice/generate"),{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({text,language:$("lang").value}),cache:"no-store"
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok||data.ok!==true||typeof data.text!=="string"||!data.text.trim())
      throw new Error(data.error||("HTTP ovoz xizmati HTTP "+response.status));
    setStatus("HTTP ovoz xizmati ulandi — telefon ovozida o‘qilmoqda");
    speak(data.text);
    return true;
  }catch(error){
    setStatus("HTTP ovoz xizmati vaqtincha ishlamadi; brauzer ovoziga o‘tildi");
    speak(text);
    return false;
  }
}
let speechUnlocked=false;
let speechQueueToken=0;
function unlockSpeech(){
  if(!("speechSynthesis" in window))return false;
  try{
    window.speechSynthesis.getVoices();
    window.speechSynthesis.resume();
    speechUnlocked=true;
    return true;
  }catch(_){return false;}
}
function splitSpeech(text,max=180){
  const sentences=String(text||"").replace(/\s+/g," ").trim().match(/[^.!?。！？]+[.!?。！？]?/g)||[String(text||"")];
  const chunks=[];let current="";
  for(const sentence of sentences){
    const s=sentence.trim();if(!s)continue;
    if((current+" "+s).trim().length<=max){current=(current+" "+s).trim();continue;}
    if(current)chunks.push(current);
    if(s.length<=max){current=s;continue;}
    let rest=s;while(rest.length>max){let cut=rest.lastIndexOf(" ",max);if(cut<40)cut=max;chunks.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trim();}current=rest;
  }
  if(current)chunks.push(current);
  return chunks;
}
async function speak(text){
  const value=String(text||"").replace(/\\s+/g," ").trim().slice(0,2500);
  if(!value){setStatus("O‘qish uchun matn yo‘q.");return;}
  if(audioPlayer){audioPlayer.pause();audioPlayer.removeAttribute("src");audioPlayer.load();audioPlayer=null;}
  if(audioUrl){URL.revokeObjectURL(audioUrl);audioUrl="";}
  // Start device speech synchronously from the tap; Android may block delayed TTS.
  const deviceStarted=speakOnDevice(value);
  setStatus("ULUGBEK AI serverida o‘zbekcha audio yaratilmoqda…");
  try{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),120000);
    let response;
    try{
      response=await fetch(apiUrl("/api/voice/generate"),{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({text:value,language:"uz-UZ",voice:"f1"}),cache:"no-store",signal:controller.signal
      });
    }finally{clearTimeout(timeout)}
    if(!response.ok){let detail={};try{detail=await response.json();}catch(_){}throw new Error(detail.error||("Ovoz serveri HTTP "+response.status));}
    if(!(response.headers.get("content-type")||"").toLowerCase().includes("audio/wav"))throw new Error("Server haqiqiy WAV audio qaytarmadi.");
    const blob=await response.blob();if(!blob.size)throw new Error("Server bo‘sh audio qaytardi.");
    if("speechSynthesis" in window)window.speechSynthesis.cancel();
    audioUrl=URL.createObjectURL(blob);audioPlayer=new Audio(audioUrl);audioPlayer.controls=true;
    audioPlayer.onplay=()=>{orb.classList.add("speaking");setStatus("Server yaratgan o‘zbekcha ovoz ijro etilmoqda…");};
    audioPlayer.onended=()=>{orb.classList.remove("speaking");setStatus("Ovozli javob tugadi.");};
    audioPlayer.onerror=()=>{orb.classList.remove("speaking");setStatus("WAV audio ijro etilmadi.");};
    try{await audioPlayer.play();}catch(_){messages.lastElementChild?.appendChild(audioPlayer);setStatus("Audio tayyor. Pastdagi ▶ tugmasini bosing.");}
  }catch(error){orb.classList.remove("speaking");if(deviceStarted){setStatus("Server TTS ishlamadi; telefon ovozi orqali o‘qish boshlandi. "+(error.message||""));}else setStatus("Server va telefon ovozi ishga tushmadi: "+(error.message||"TTS xatosi"));}
}
async function send(text){
 const clean=String(text||"").trim();
 if(!clean||sending)return;
 sending=true;
 $("welcome").hidden=true;
 addMessage(clean,"user");
 $("message").value="";
 setStatus("ULUGBEK AI serveriga yuborilmoqda…");
 try{
  const response=await fetch(apiUrl("/api/chat"),{
   method:"POST",
   headers:{"Content-Type":"application/json"},
   body:JSON.stringify({message:clean,sessionId:voiceSessionId()}),
   cache:"no-store"
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||("Server HTTP "+response.status));
  if(typeof data.reply!=="string"||!data.reply.trim())throw new Error("Server javob matnini qaytarmadi.");
  lastReply=data.reply.trim();
  addMessage(lastReply,"assistant");
  if(voiceReplyEnabled) speak(lastReply);
  setStatus(data.mode==="native-only-error"?"Server AI xatosi":"Server javobi tayyor");
  setStatus("Javob tayyor. Ovoz uchun «Ovozli o‘qish» tugmasini bosing.");
 }catch(error){
  const message=error&&error.message?error.message:"Noma’lum ulanish xatosi";
  addMessage("Server bilan aloqa amalga oshmadi: "+message,"assistant");
  setStatus("Serverga ulanish xatosi — qayta urinib ko‘ring");
 }finally{
  sending=false;
 }
}
$("form").addEventListener("submit",e=>{e.preventDefault();unlockSpeech();send($("message").value);});
$("name").addEventListener("input",()=>{$("greeting").textContent="Salom! Men "+avatarName();saveProfile();});
$("lang").addEventListener("change",saveProfile);
$("profile-open").addEventListener("click",()=>{$("profile-drawer").hidden=!$("profile-drawer").hidden;});
$("profile-close").addEventListener("click",()=>$("profile-drawer").hidden=true);
$("permission").addEventListener("click",async()=>{try{await requestMicPermission();}catch(e){$("permission-status").textContent=e.message||"Mikrofonga ruxsat berilmadi.";setStatus("Mikrofon ruxsati kerak");}});
$("tts-test").addEventListener("click",()=>{unlockSpeech();const voices=("speechSynthesis"in window)?window.speechSynthesis.getVoices():[];setStatus("Telefon ovozlari: "+voices.length+" ta. Sinov boshlandi.");if(!speakOnDevice("Assalomu alaykum. ULUGBEK AI ovoz sinovi."))setStatus("Brauzerda Speech Synthesis mavjud emas.");});
$("image").addEventListener("change",()=>{
 const file=$("image").files&&$("image").files[0];if(!file)return;
 if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5*1024*1024){setStatus("PNG, JPG yoki WebP rasm 5 MB gacha bo‘lishi kerak.");$("image").value="";return;}
 if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(file);
 $("avatar-preview").src=objectUrl;$("avatar-preview").hidden=false;$("orb").querySelector(".face").hidden=true;
});
$("listen").addEventListener("click",async()=>{
 unlockSpeech();
 voiceReplyEnabled=true;
 if(!SpeechRecognition){setStatus("Ovoz tanish bu brauzerda mavjud emas. Matn yozing yoki Chrome’da HTTPS orqali oching.");return;}
 try{await requestMicPermission();}catch(e){setStatus("Mikrofon ruxsati berilmadi. Brauzer sozlamalarini tekshiring.");return;}
 if(recognizer){try{recognizer.stop();}catch(_){}}
 recognizer=new SpeechRecognition();recognizer.lang=$("lang").value;recognizer.continuous=false;recognizer.interimResults=true;recognizer.maxAlternatives=1;
 recognizer.onstart=()=>{setStatus("Tinglayapman… Gapiring.");$("listen").classList.add("active");};
 recognizer.onresult=e=>{let interim="";for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;if(e.results[i].isFinal){send(t);return;}interim+=t;}if(interim)setStatus("Eshitildi: "+interim);};
 recognizer.onerror=e=>{setStatus(e.error==="not-allowed"?"Mikrofonga ruxsat yo‘q.":"Ovoz xatosi: "+e.error);};
 recognizer.onend=()=>{$("listen").classList.remove("active");if(status.textContent.startsWith("Tinglayapman"))setStatus("Tayyor");};
 try{recognizer.start();}catch(_){setStatus("Mikrofon band. Bir ozdan qayta urinib ko‘ring.");}
});
$("clear").addEventListener("click",()=>{if(confirm("Suhbat tarixini tozalaysizmi?")){messages.replaceChildren();localStorage.removeItem(CHAT);$("welcome").hidden=false;lastReply="";setStatus("Suhbat tozalandi.");}});
document.querySelectorAll("[data-prompt]").forEach(b=>b.addEventListener("click",()=>send(b.dataset.prompt)));
window.addEventListener("beforeunload",()=>{if("speechSynthesis"in window)window.speechSynthesis.cancel();if(recognizer)try{recognizer.stop();}catch(_){}if(objectUrl)URL.revokeObjectURL(objectUrl);});
loadProfile();showHistory();