"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const express=require("express");
const vm=require("node:vm");
test("logistics order, registered carrier claim and private GPS flow",async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),"ulugbek-logistics-"));
 const previousDir=process.env.ULUGBEK_DATA_DIR,previousDb=process.env.DATABASE_URL,previousTransportDb=process.env.TRANSPORT_DATABASE_URL;
 process.env.ULUGBEK_DATA_DIR=temp;process.env.DATABASE_URL="";process.env.TRANSPORT_DATABASE_URL="";
 try{
  const browserScript=await fs.readFile(require.resolve("../public/logistics.js"),"utf8");assert.doesNotThrow(()=>new vm.Script(browserScript));
  const router=require("../modules/logistics-platform-api");
  const app=express();app.use(express.json());app.use("/api/logistics",router);
  const server=app.listen(0);await new Promise(resolve=>server.once("listening",resolve));
  const base="http://127.0.0.1:"+server.address().port+"/api/logistics";
  const request=async(url,method="GET",body=null,token="")=>{const r=await fetch(base+url,{method,headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:body?JSON.stringify(body):undefined});const d=await r.json();assert.equal(r.ok,true,JSON.stringify(d));return d};
  try{
   const carrier=await request("/drivers/register","POST",{name:"Ali Valiyev",phone:"+998901234567",city:"Buxoro",vehicle:"Gazel",plate:"80A123BC"});
   const order=await request("/orders","POST",{senderName:"Vali",phone:"+998911234567",city:"Buxoro",pickup:"Buxoro markazi",destination:"Kogon",cargo:"Qutilar",weightKg:500,offeredPrice:350000});
   const list=await request("/orders?city=Buxoro");assert.equal(list.orders.length,1);
   const claimed=await request("/orders/"+order.order.id+"/claim","POST",{},carrier.token);assert.equal(claimed.order.status,"assigned");
   await request("/orders/"+order.order.id+"/location","POST",{lat:39.7747,lng:64.4286,accuracy:9},carrier.token);
   const gps=await request("/orders/"+order.order.id+"/location","GET",null,order.token);assert.equal(gps.location.lat,39.7747);
   const denied=await fetch(base+"/orders/"+order.order.id+"/location");assert.equal(denied.status,404);
  }finally{await new Promise(resolve=>server.close(resolve))}
 }finally{
  if(previousDir===undefined)delete process.env.ULUGBEK_DATA_DIR;else process.env.ULUGBEK_DATA_DIR=previousDir;
  if(previousDb===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=previousDb;
  if(previousTransportDb===undefined)delete process.env.TRANSPORT_DATABASE_URL;else process.env.TRANSPORT_DATABASE_URL=previousTransportDb;
  await fs.rm(temp,{recursive:true,force:true});
 }
});
