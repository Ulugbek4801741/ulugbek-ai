"use strict";
const express=require("express");
const providerRouter=require("./provider-router");

function createAiConnectionRouter({env=process.env,fetchImpl=globalThis.fetch}={}){
 const router=express.Router();
 router.use((_req,res,next)=>{res.set("Cache-Control","no-store");next()});
 router.get("/status",(_req,res)=>{
  const config=providerRouter.configuration(env);
  const openAi=config.provider==="openai-compatible";
  res.json({ok:true,provider:config.provider,model:config.model||null,configured:config.configured===true,
   tokenConfigured:config.tokenConfigured===true,endpointConfigured:Boolean(config.endpoint),
   chatGptReady:openAi&&config.configured===true&&config.tokenConfigured===true,
   reason:config.reason||null});
 });
 router.post("/test",async(_req,res)=>{
  const config=providerRouter.configuration(env);
  if(config.provider!=="openai-compatible")return res.status(409).json({ok:false,error:"ChatGPT (OpenAI) provayderi tanlanmagan."});
  if(!config.configured||!config.tokenConfigured)return res.status(503).json({ok:false,error:"OpenAI API kaliti, model yoki API manzili sozlanmagan."});
  if(typeof fetchImpl!=="function")return res.status(503).json({ok:false,error:"Server HTTP so‘rovlarini bajara olmaydi."});
  try{
   const request=providerRouter.request("Ulanish testi. Faqat: ChatGPT ulanishi muvaffaqiyatli. deb javob bering.","Siz ulanishni tekshiruvchi yordamchisiz. Faqat qisqa javob qaytaring.",env);
   const response=await fetchImpl(request.url,{...request.options,redirect:"error",signal:AbortSignal.timeout(20000)});
   if(!response.ok)return res.status(502).json({ok:false,error:"OpenAI API so‘rovi bajarilmadi (HTTP "+response.status+"). Kalit, billing va loyiha ruxsatlarini tekshiring."});
   const payload=await response.json();
   const reply=providerRouter.extract(payload,config.provider);
   if(!reply)return res.status(502).json({ok:false,error:"OpenAI API bo‘sh yoki noma’lum javob qaytardi."});
   return res.json({ok:true,provider:"openai-compatible",model:config.model,reply:reply.slice(0,500)});
  }catch(error){
   const message=error&&error.name==="TimeoutError"?"OpenAI API javobi 20 soniyada kelmadi.":"OpenAI API bilan aloqa o‘rnatilmadi.";
   return res.status(502).json({ok:false,error:message});
  }
 });
 return router;
}
module.exports={createAiConnectionRouter};
