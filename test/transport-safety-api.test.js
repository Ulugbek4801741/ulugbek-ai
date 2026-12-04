"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const express=require("express");
test("transport safety status reports external providers honestly",async()=>{
 const oldDb=process.env.DATABASE_URL,oldTransport=process.env.TRANSPORT_DATABASE_URL;
 process.env.DATABASE_URL="";process.env.TRANSPORT_DATABASE_URL="";
 try{
  const router=require("../modules/transport-safety-api"),app=express();app.use(express.json());app.use("/api/transport",router);
  const server=app.listen(0);await new Promise(resolve=>server.once("listening",resolve));
  try{
   const base="http://127.0.0.1:"+server.address().port+"/api/transport";
   const status=await fetch(base+"/status").then(r=>r.json());assert.equal(status.databaseConnected,false);assert.equal(status.sms.configured,false);assert.equal(status.sos.dispatchIntegration,false);assert.equal(status.radar.authoritative,false);
   const invalid=await fetch(base+"/cameras?lat=999&lng=0").then(async r=>({status:r.status,data:await r.json()}));assert.equal(invalid.status,400);
   const sms=await fetch(base+"/sms/request",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({phone:"+998901234567"})}).then(async r=>({status:r.status,data:await r.json()}));assert.equal(sms.status,503);
  }finally{await new Promise(resolve=>server.close(resolve))}
 }finally{if(oldDb===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=oldDb;if(oldTransport===undefined)delete process.env.TRANSPORT_DATABASE_URL;else process.env.TRANSPORT_DATABASE_URL=oldTransport}
});
