"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path");
const {createSalesStore,createOllamaClient,buildWorkflow,SALES_AGENTS,STAGES}=require("../modules/sales-department-api");
test("10 distinct agents and bounded sales pipeline",()=>{assert.equal(SALES_AGENTS.length,10);assert.equal(new Set(SALES_AGENTS.map(x=>x.id)).size,10);assert.deepEqual(STAGES,["new","qualified","proposal","negotiation","won","lost"])});
test("CRM persists leads and validates initial stage",async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),"sales-")),filePath=path.join(dir,"db.json");try{const s=createSalesStore({filePath}),l=await s.addLead({company:"Demo MChJ",need:"Telegram bot",service:"Telegram bot",stage:"won"});assert.equal(l.stage,"new");assert.equal(l.sourceVerified,false);const s2=createSalesStore({filePath});assert.equal((await s2.list()).leads[0].company,"Demo MChJ");const u=await s2.updateLead(l.id,{stage:"qualified",sourceVerified:true,note:"Manba tekshirildi"});assert.equal(u.stage,"qualified");assert.equal(u.notes.length,1)}finally{await fs.rm(dir,{recursive:true,force:true})}});
test("agent workflow is draft-only and does not send messages",()=>{const w=buildWorkflow({id:"1",company:"Demo",service:"CRM",need:"Mijozlar bazasi"});assert.equal(w.steps.length,6);assert.equal(w.execution,"draft_only");assert.equal(w.externalMessageSent,false);assert.match(w.steps[3].result,/Narx/);assert.match(w.outreachDraft,/Demo/)});

test("Ollama Cloud client uses bearer auth and selects an available model",async()=>{
 const calls=[],env={OLLAMA_API_KEY:"test-only-placeholder",OLLAMA_BASE_URL:"https://ollama.test/api"};
 const fetchImpl=async(url,options={})=>{calls.push({url,options});if(url.endsWith("/tags"))return{ok:true,json:async()=>({models:[{name:"test-model"}]})};return{ok:true,json:async()=>({message:{content:"Ulanish muvaffaqiyatli."}})}};
 const client=createOllamaClient({fetchImpl,env}),result=await client.chat("Salom");
 assert.equal(client.status().configured,true);assert.equal(result.model,"test-model");assert.equal(result.content,"Ulanish muvaffaqiyatli.");
 assert.equal(calls.length,2);assert.equal(calls[0].options.headers.Authorization,"Bearer test-only-placeholder");
 assert.equal(JSON.parse(calls[1].options.body).model,"test-model");
});
test("Ollama Cloud client reports missing key without network access",async()=>{
 let called=false;const client=createOllamaClient({env:{},fetchImpl:async()=>{called=true}});
 assert.equal(client.status().configured,false);await assert.rejects(()=>client.chat("test"),/OLLAMA_API_KEY/);assert.equal(called,false);
});
