"use strict";
const relevance = require("./source-relevance");
const NAVIGATION = /^(?:asosiy kontentga o'tish|batafsil|barcha yangiliklar|faoliyatlar yo'nalishi|interaktiv xizmatlar|voqealar taqvimi|foydali havolalar|hujjatlar|so'rovnomalar|amalga oshirilayotgan loyihalar|davlat tashkilotlari|menu|home|skip to content|read more|learn more|share|login|register)$/iu;
const NAV_WORDS = /\b(?:asosiy kontentga o'tish|barcha yangiliklar|faoliyatlar yo'nalishi|interaktiv xizmatlar|voqealar taqvimi|foydali havolalar|so'rovnomalar|davlat tashkilotlari|cookie policy|privacy policy|terms of service|sign in|log in|register|subscribe)\b/iu;
function clean(value) {
 return String(value||"").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ")
  .replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/[ \t\u00a0]+/g," ").replace(/\s*\n\s*/g,"\n").trim();
}
function sentenceList(value) {
 return clean(value).replace(/\s*[•▪►›]+\s*/g,". ")
  .split(/(?<=[.!?。])\s+|\n+/u).map(x=>x.trim())
  .filter(x=>x.length>=38 && x.length<=520 && !NAVIGATION.test(x) && !NAV_WORDS.test(x))
  .filter(x=>!/^https?:\/\//i.test(x) && !/^(?:\d+\s*[.)]|[|·•])/u.test(x));
}
function buildResearchAnswer(question, results, options={}) {
 const items=Array.isArray(results)?results:[];
 const queryTerms=relevance.terms(question);
 if(!queryTerms.length)return null;
 const candidates=[];
 for(const item of items){
  const title=clean(item?.title);
  const body=clean(item?.snippet||item?.content);
  const titleTerms=new Set(relevance.terms(title));
  const titleMatches=queryTerms.filter(t=>titleTerms.has(t));
  const sentences=sentenceList(body);
  for(const sentence of sentences){
   const sentenceTerms=new Set(relevance.terms(sentence));
   const matches=queryTerms.filter(t=>sentenceTerms.has(t));
   const titleBoost=titleMatches.length?1:0;
   const score=matches.length*2+titleBoost;
   if(!matches.length)continue;
   candidates.push({sentence,title,url:item?.url||item?.source||"",pageRead:item?.pageRead===true,score,matched:matches.length});
  }
 }
 candidates.sort((a,b)=>b.score-a.score||Number(b.pageRead)-Number(a.pageRead));
 const selected=[];
 const seen=new Set();
 for(const item of candidates){
  const key=item.sentence.toLocaleLowerCase("uz");
  if(seen.has(key))continue;
  seen.add(key);selected.push(item);
  if(selected.length>=4)break;
 }
 if(!selected.length)return null;
 const readable=selected.filter(x=>x.pageRead);
 const intro=readable.length
  ? "Ochiq internet manbalaridan topilgan va sahifasi o‘qilgan ma’lumotlarga asoslanib:"
  : "Ochiq qidiruv natijalaridagi qisqa parchalar asosida (sahifalar to‘liq tasdiqlanmagan):";
 const lines=selected.map((item,i)=>(i+1)+". "+item.sentence);
 const sourceLines=[...new Map(selected.filter(x=>x.url).map(x=>[x.url,x])).values()]
  .slice(0,3).map(x=>"- "+x.title+" — "+x.url);
 return {
  reply:intro+"\n\n"+lines.join("\n\n")+(sourceLines.length?"\n\nManbalar:\n"+sourceLines.join("\n"):""),
  reasoning:{method:"free-public-source-extractive-synthesis",answerable:true,grounded:true,matchedSentences:selected.length},
  sources:selected.filter(x=>x.url).map(x=>({title:x.title,url:x.url,pageRead:x.pageRead}))
 };
}
module.exports={clean,sentenceList,buildResearchAnswer};
