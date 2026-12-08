"use strict";
function permutations(a){return a.length<=1?[a]:a.flatMap((x,i)=>permutations(a.filter((_,j)=>i!==j)).map(r=>[x,...r]));}
function combinations(a,n){return n===1?a.map(x=>[x]):n===2?a.flatMap((x,i)=>a.slice(i+1).map(y=>[x,y])):[];}
function formatHour(v){
 const n=Math.abs(v)<1e-8?0:v;
 for(const d of [2,3,4,6,8]){const q=Math.round(n*d);if(Math.abs(n*d-q)<1e-7){const w=Math.floor(q/d),r=q%d,g={2:["","½"],3:["","⅓","⅔"],4:["","¼","½","¾"],6:["","⅙","⅓","½","⅔","⅚"],8:["","⅛","¼","⅜","½","⅝","¾","⅞"]};return (w||"")+g[d][r];}}
 return String(Number(n.toFixed(2)));
}
function parseProjectSchedulePrompt(value){
 const text=String(value||"").replace(/\r/g,"");
 if(!/modul/iu.test(text)||!/ishchi/iu.test(text)||!/baravar\s+tezlash/iu.test(text))return null;
 const tasks={};
 for(const line of text.split("\n")){
  const m=line.match(/\b([A-Z])\s+moduli\s+(\d+(?:[.,]\d+)?)\s+soat/iu);
  if(m)tasks[m[1].toUpperCase()]={id:m[1].toUpperCase(),duration:Number(m[2].replace(",",".")),predecessors:[],exclusive:[]};
 }
 const ids=Object.keys(tasks), wm=text.match(/(\d+)\s+ta\s+ishchi\s*\(([^)]+)\)/iu), sm=text.match(/(\d+(?:[.,]\d+)?)\s+baravar\s+tezlash/iu);
 if(ids.length<2||!wm||!sm)return null;
 const workers=[...wm[2].matchAll(/[A-Z]/gu)].map(x=>x[0]),speedup=Number(sm[1].replace(",","."));
 if(workers.length!==Number(wm[1])||new Set(workers).size!==workers.length||!(speedup>1))return null;
 for(const line of text.split("\n")){
  const t=line.match(/\b([A-Z])\s+moduli\b/iu);if(!t)continue;
  const target=t[1].toUpperCase();if(!tasks[target])continue;
  const p=line.match(/\b([A-Z])\s+tugamasdan\s+boshlanmaydi/iu);
  if(p&&tasks[p[1].toUpperCase()])tasks[target].predecessors.push({id:p[1].toUpperCase(),lag:0,type:"finish"});
  const lag=line.match(/\b([A-Z])\s+boshlanganidan\s+kamida\s+(\d+(?:[.,]\d+)?)\s+soat\s+o['’ʻ]?tib/iu);
  if(lag&&tasks[lag[1].toUpperCase()])tasks[target].predecessors.push({id:lag[1].toUpperCase(),lag:Number(lag[2].replace(",",".")),type:"start"});
  const ex=line.match(/\b([A-Z])\s+bilan\s+bir\s+vaqtda\s+ishlay\s+olmaydi/iu);
  if(ex&&tasks[ex[1].toUpperCase()])tasks[target].exclusive.push(ex[1].toUpperCase());
 }
 return {tasks,workers,speedup};
}
function solveParsedSchedule(parsed){
 const {tasks,workers,speedup}=parsed,ids=Object.keys(tasks),opts=Object.fromEntries(ids.map(id=>[id,[...combinations(workers,1),...combinations(workers,2)]]));
 let best=null,examined=0;
 for(const order of permutations(ids)){
  const pos=Object.fromEntries(order.map((id,i)=>[id,i]));
  if(ids.some(id=>tasks[id].predecessors.some(p=>pos[p.id]===undefined||pos[p.id]>=pos[id])))continue;
  function visit(i,teams){
   if(i<ids.length){for(const team of opts[ids[i]])visit(i+1,{...teams,[ids[i]]:team});return;}
   examined++;const done={};
   for(const id of order){
    const task=tasks[id],team=teams[id],duration=task.duration/(team.length===2?speedup:1);
    let start=Math.max(0,...task.predecessors.map(p=>(p.type==="start"?done[p.id].start:done[p.id].end)+p.lag)),changed=true;
    while(changed){changed=false;const conflicts=Object.entries(done).filter(([other,prior])=>{
     const overlap=start<prior.end-1e-9&&start+duration>prior.start+1e-9;
     return overlap&&(team.some(w=>teams[other].includes(w))||task.exclusive.includes(other)||tasks[other].exclusive.includes(id));
    });if(conflicts.length){start=Math.max(...conflicts.map(([,x])=>x.end));changed=true;}}
    done[id]={id,start,end:start+duration,duration,workers:team};
   }
   const makespan=Math.max(...Object.values(done).map(x=>x.end));
   if(!best||makespan<best.makespan-1e-9)best={makespan,order:[...order],scheduled:done};
  }
  visit(0,{});
 }
 return best?{...best,examined}:null;
}
function solveProjectSchedule(value){
 const parsed=parseProjectSchedulePrompt(value);if(!parsed)return null;
 const solution=solveParsedSchedule(parsed);if(!solution)return null;
 const {tasks,workers}=parsed,s=solution.scheduled;
 const times=[...new Set([...Object.values(s).flatMap(x=>[x.start,x.end]),...Array.from({length:Math.ceil(solution.makespan)},(_,i)=>i),solution.makespan])].sort((a,b)=>a-b),rows=[];
 for(let i=0;i<times.length-1;i++){
  const a=times[i],b=times[i+1],active=Object.values(s).filter(x=>x.start<=a+1e-8&&x.end>=b-1e-8);
  rows.push("| "+formatHour(a)+"–"+formatHour(b)+"-soat | "+workers.map(w=>active.find(x=>x.workers.includes(w))?.id||"Bo‘sh").join(" | ")+" |");
 }
 const table=["| Soat oralig‘i | "+workers.join(" | ")+" |","|---|"+workers.map(()=>"---").join("|")+"|",...rows].join("\n");
 const optimistic={};
 for(const id of solution.order){
  const task=tasks[id],start=Math.max(0,...task.predecessors.map(p=>(p.type==="start"?optimistic[p.id].start:optimistic[p.id].end)+p.lag));
  const duration=task.duration/parsed.speedup;optimistic[id]={start,end:start+duration};
 }
 const lower=Math.max(...Object.values(optimistic).map(x=>x.end));
 const proof=Math.abs(solution.makespan-lower)<1e-8
  ?"Matematik isbot: har bir modulga eng tez ruxsat etilgan ikki ishchi biriktirilganda davomiyliklar "+Object.values(tasks).map(x=>x.id+" — "+formatHour(x.duration/parsed.speedup)+"-soat").join(", ")+". Majburiy bog‘lanishlar va kutish oralig‘i bilan quyi chegara "+formatHour(lower)+"-soat. Jadval shu chegaraga yetadi; undan qisqa jadval yo‘q."
  :"Matematik isbot: barcha topologik tartiblar va ishchi biriktirishlari to‘liq tekshirildi ("+solution.examined+" ta holat). Har bir holatda resurs to‘qnashuvlari va majburiy kutishlar hisoblandi. Eng kichik yakunlanish "+formatHour(solution.makespan)+"-soat.";
 return {reply:"Eng qisqa yakunlanish: "+formatHour(solution.makespan)+"-soat.\n\n"+table+"\n\n"+proof,mode:"verified-resource-constrained-schedule",webSearchUsed:false,reasoning:{method:"exhaustive-topological-order-and-worker-assignment-enumeration",answerable:true,optimal:true,makespanHours:solution.makespan,examinedAssignments:solution.examined,workers,modules:Object.values(s)}};
}
module.exports={parseProjectSchedulePrompt,solveParsedSchedule,solveProjectSchedule,formatHour};
