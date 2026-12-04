"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const express=require("express");
test("merchant payment callbacks stay disabled without credentials and database",async()=>{
 const keys=["TRANSPORT_DATABASE_URL","DATABASE_URL","PAYME_KEY","CLICK_SERVICE_ID","CLICK_SECRET_KEY","UZUM_SERVICE_ID","UZUM_API_USERNAME","UZUM_API_PASSWORD"],old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 for(const k of keys)process.env[k]="";
 try{
  const router=require("../modules/transport-payments-api"),app=express();app.use(express.json());app.use("/payments",router);
  const server=app.listen(0);await new Promise(resolve=>server.once("listening",resolve));
  try{
   const base="http://127.0.0.1:"+server.address().port+"/payments";
   const status=await fetch(base+"/status").then(r=>r.json());assert.equal(status.databaseConnected,false);assert.equal(status.payme.callbackEnabled,false);
   const payme=await fetch(base+"/payme",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:1,method:"CheckPerformTransaction",params:{}})}).then(r=>r.json());assert.equal(payme.error.code,-32400);
   const click=await fetch(base+"/click",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({action:"0"})}).then(r=>r.json());assert.equal(click.error,-1);
   const uzum=await fetch(base+"/uzum/check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({})});assert.equal(uzum.status,401);
  }finally{await new Promise(resolve=>server.close(resolve))}
 }finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}}
});
