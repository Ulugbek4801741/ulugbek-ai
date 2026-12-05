"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const express=require("express");
const {createAiConnectionRouter}=require("../modules/ai-connection-api");

async function withServer(router,run){
 const app=express();app.use(express.json());app.use("/api/ai/connection",router);
 const server=app.listen(0,"127.0.0.1");
 await new Promise(resolve=>server.once("listening",resolve));
 try{return await run("http://127.0.0.1:"+server.address().port)}finally{await new Promise(resolve=>server.close(resolve))}
}

test("ChatGPT connection status never exposes the API key",async()=>{
 const env={ULUGBEK_AI_PROVIDER:"openai-compatible",OPENAI_BASE_URL:"https://api.openai.com/v1",OPENAI_MODEL:"gpt-4.1-mini",OPENAI_API_KEY:"test-secret-key"};
 await withServer(createAiConnectionRouter({env,fetchImpl:async()=>{throw new Error("must not call")}}),async base=>{
  const response=await fetch(base+"/api/ai/connection/status"),data=await response.json();
  assert.equal(response.status,200);assert.equal(data.chatGptReady,true);assert.equal(data.provider,"openai-compatible");assert.equal(data.model,"gpt-4.1-mini");
  assert.equal(JSON.stringify(data).includes("test-secret-key"),false);
 });
});

test("ChatGPT test sends a real authenticated request through the configured provider",async()=>{
 const env={ULUGBEK_AI_PROVIDER:"openai-compatible",OPENAI_BASE_URL:"https://api.openai.com/v1",OPENAI_MODEL:"gpt-4.1-mini",OPENAI_API_KEY:"test-secret-key"};
 const calls=[];
 const fetchImpl=async(url,options)=>{calls.push({url,options});return{ok:true,json:async()=>({choices:[{message:{content:"ChatGPT ulanishi muvaffaqiyatli."}}]})}};
 await withServer(createAiConnectionRouter({env,fetchImpl}),async base=>{
  const response=await fetch(base+"/api/ai/connection/test",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}),data=await response.json();
  assert.equal(response.status,200);assert.equal(data.ok,true);assert.equal(data.model,"gpt-4.1-mini");
  assert.equal(calls.length,1);assert.equal(calls[0].url,"https://api.openai.com/v1/chat/completions");
  assert.equal(calls[0].options.headers.Authorization,"Bearer test-secret-key");
 });
});

test("ChatGPT test refuses to call upstream when the API key is missing",async()=>{
 const env={ULUGBEK_AI_PROVIDER:"openai-compatible",OPENAI_BASE_URL:"https://api.openai.com/v1",OPENAI_MODEL:"gpt-4.1-mini"};
 let called=false;
 await withServer(createAiConnectionRouter({env,fetchImpl:async()=>{called=true}}),async base=>{
  const response=await fetch(base+"/api/ai/connection/test",{method:"POST",headers:{"content-type":"application/json"},body:"{}"}),data=await response.json();
  assert.equal(response.status,503);assert.equal(data.ok,false);assert.equal(called,false);
 });
});
