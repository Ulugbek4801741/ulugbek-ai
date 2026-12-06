"use strict";
const express=require("express");
const crypto=require("node:crypto");
const rateLimit=require("express-rate-limit");
const {Pool}=require("pg");
const router=express.Router();
const pool=(process.env.TRANSPORT_DATABASE_URL||process.env.DATABASE_URL)?new Pool({connectionString:require("./postgres-connection").normalizePostgresConnectionString(process.env.TRANSPORT_DATABASE_URL||process.env.DATABASE_URL),ssl:process.env.TRANSPORT_DATABASE_SSL==="require"?{rejectUnauthorized:true}:process.env.DATABASE_SSL==="require"?{rejectUnauthorized:false}:false,max:3,connectionTimeoutMillis:5000}):null;
const hash=v=>crypto.createHash("sha256").update(String(v)).digest("hex");
const otpHash=v=>crypto.createHmac("sha256",process.env.SMS_OTP_SECRET||process.env.TRANSPORT_DATABASE_URL||process.env.DATABASE_URL||"ulugbek-sms-unconfigured").update(String(v)).digest("hex");
const timingSafe=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const clean=(v,n=180)=>String(v??"").replace(/[<>\u0000-\u001f]/g," ").trim().slice(0,n);
const normalizePhone=v=>String(v||"").replace(/[^0-9]/g,"").replace(/^0/,"998");
const requestLimit=rateLimit({windowMs:10*60*1000,limit:3,standardHeaders:"draft-8",legacyHeaders:false});
const sosLimit=rateLimit({windowMs:60*1000,limit:3,standardHeaders:"draft-8",legacyHeaders:false});
let schemaPromise=null;
async function schema(){
 if(!pool)throw new Error("DATABASE_URL is not configured");
 if(!schemaPromise)schemaPromise=pool.query([
 "CREATE TABLE IF NOT EXISTS ulugbek_phone_otps (id TEXT PRIMARY KEY, phone TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, verified_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
 "CREATE INDEX IF NOT EXISTS ulugbek_phone_otps_lookup_idx ON ulugbek_phone_otps(phone,created_at DESC)",
 "CREATE TABLE IF NOT EXISTS ulugbek_phone_verifications (phone TEXT NOT NULL, token_hash TEXT PRIMARY KEY, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
 "CREATE INDEX IF NOT EXISTS ulugbek_phone_verifications_phone_idx ON ulugbek_phone_verifications(phone,expires_at DESC)",
 "CREATE TABLE IF NOT EXISTS ulugbek_transport_sos (id TEXT PRIMARY KEY, service TEXT NOT NULL, reference_id TEXT NOT NULL, phone TEXT, lat DOUBLE PRECISION, lng DOUBLE PRECISION, description TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), status TEXT NOT NULL DEFAULT 'received')",
 "CREATE INDEX IF NOT EXISTS ulugbek_transport_sos_created_idx ON ulugbek_transport_sos(created_at DESC)"
 ].join(";")).catch(e=>{schemaPromise=null;throw e});
 await schemaPromise;
}
const smsConfigured=()=>{try{return Boolean(process.env.PLAYMOBILE_API_BASE_URL&&new URL(process.env.PLAYMOBILE_API_BASE_URL).protocol==="https:"&&process.env.PLAYMOBILE_USERNAME&&process.env.PLAYMOBILE_PASSWORD&&process.env.PLAYMOBILE_SENDER)}catch(_){return false}};
router.get("/status",async(_req,res)=>{
 let db=false;if(pool){try{await schema();await pool.query("SELECT 1");db=true}catch(_){}}
 res.set("Cache-Control","no-store").json({ok:true,databaseConnected:db,sms:{provider:"PlayMobile",configured:smsConfigured(),required:process.env.REQUIRE_SMS_VERIFICATION==="true"},payments:{click:{credentialsPresent:Boolean(process.env.CLICK_SERVICE_ID&&process.env.CLICK_MERCHANT_ID&&process.env.CLICK_MERCHANT_USER_ID&&process.env.CLICK_SECRET_KEY),integrationReady:Boolean(pool&&process.env.CLICK_SERVICE_ID&&process.env.CLICK_SECRET_KEY)},payme:{credentialsPresent:Boolean(process.env.PAYME_KEY),integrationReady:Boolean(pool&&process.env.PAYME_KEY)},uzum:{credentialsPresent:Boolean(process.env.UZUM_SERVICE_ID&&process.env.UZUM_API_USERNAME&&process.env.UZUM_API_PASSWORD),integrationReady:Boolean(pool&&process.env.UZUM_SERVICE_ID&&process.env.UZUM_API_USERNAME&&process.env.UZUM_API_PASSWORD)}},driverDocuments:{automaticGovernmentVerification:false,workflow:"manual-review-required-until-official-provider-contract"},sos:{stored:db,emergencyNumber:"112",dispatchIntegration:false},radar:{source:"OpenStreetMap community data",authoritative:false}});
});
router.post("/sms/session",async(req,res)=>{
 const phone=normalizePhone(req.body?.phone),token=String(req.get("x-phone-verification")||"");
 if(!/^998\d{9}$/.test(phone)||token.length<32)return res.status(400).json({ok:false,error:"Telefon yoki tasdiqlash sessiyasi noto‘g‘ri."});
 try{await schema();const q=await pool.query("SELECT expires_at FROM ulugbek_phone_verifications WHERE phone=$1 AND token_hash=$2 AND expires_at>NOW() LIMIT 1",[phone,hash(token)]);if(!q.rowCount)return res.status(401).json({ok:false,verified:false,error:"Telefon tasdiqlash muddati tugagan. Qayta SMS tasdiqlang."});res.set("Cache-Control","no-store").json({ok:true,verified:true,phone,expiresAt:q.rows[0].expires_at});}
 catch(e){res.status(503).json({ok:false,error:"Telefon sessiyasini tekshirib bo‘lmadi."})}
});
router.post("/sms/request",requestLimit,async(req,res)=>{
 const phone=normalizePhone(req.body?.phone);
 if(!/^998\d{9}$/.test(phone))return res.status(400).json({ok:false,error:"Telefon +998 formatida bo‘lishi kerak."});
 if(!pool)return res.status(503).json({ok:false,error:"SMS tasdiqlash uchun doimiy ma’lumotlar bazasi ulanmagan."});
 if(!smsConfigured())return res.status(503).json({ok:false,error:"PlayMobile SMS provayderi hali hisob ma’lumotlari bilan sozlanmagan."});
 try{
  await schema();
  const code=String(crypto.randomInt(100000,1000000)),id=crypto.randomUUID(),messageId=("ulb"+crypto.randomBytes(8).toString("hex")).slice(0,20);
  const base=process.env.PLAYMOBILE_API_BASE_URL.replace(/\/+$/,"");
  if(new URL(base).protocol!=="https:")return res.status(503).json({ok:false,error:"SMS provayderining xavfsiz HTTPS API manzili talab qilinadi."});
  await pool.query("DELETE FROM ulugbek_phone_otps WHERE expires_at<NOW()-INTERVAL '7 days'");
  await pool.query("DELETE FROM ulugbek_phone_verifications WHERE expires_at<NOW()");
  const response=await fetch(base+"/send",{method:"POST",headers:{"Authorization":"Basic "+Buffer.from(process.env.PLAYMOBILE_USERNAME+":"+process.env.PLAYMOBILE_PASSWORD).toString("base64"),"Content-Type":"application/json; charset=UTF-8"},body:JSON.stringify({sms:{originator:process.env.PLAYMOBILE_SENDER,ttl:"300",content:{text:"ULUGBEK AI tasdiqlash kodi: "+code+". Kodni hech kimga bermang."}},messages:[{recipient:phone,"message-id":messageId}] }),signal:AbortSignal.timeout(12000)});
  if(!response.ok){const detail=(await response.text()).slice(0,300);console.error("PlayMobile HTTP",response.status,detail);return res.status(502).json({ok:false,error:"SMS provayderi xabarni qabul qilmadi."})}
  await pool.query("INSERT INTO ulugbek_phone_otps(id,phone,code_hash,expires_at) VALUES($1,$2,$3,NOW()+INTERVAL '5 minutes')",[id,phone,otpHash(code)]);
  res.status(202).json({ok:true,message:"Tasdiqlash kodi SMS orqali yuborildi.",expiresInSeconds:300});
 }catch(e){console.error("SMS request failed:",e.message);res.status(503).json({ok:false,error:"SMS yuborish vaqtincha amalga oshmadi."})}
});
router.post("/sms/verify",requestLimit,async(req,res)=>{
 const phone=normalizePhone(req.body?.phone),code=String(req.body?.code||"").replace(/\D/g,"");
 if(!/^998\d{9}$/.test(phone)||!/^\d{6}$/.test(code))return res.status(400).json({ok:false,error:"Telefon yoki 6 xonali kod noto‘g‘ri."});
 try{
  await schema();const q=await pool.query("SELECT id,code_hash,attempts FROM ulugbek_phone_otps WHERE phone=$1 AND verified_at IS NULL AND expires_at>NOW() ORDER BY created_at DESC LIMIT 1",[phone]);
  if(!q.rowCount)return res.status(400).json({ok:false,error:"Kod topilmadi yoki muddati tugagan. Yangi kod so‘rang."});
  const row=q.rows[0];if(row.attempts>=5)return res.status(429).json({ok:false,error:"Urinishlar limiti tugadi. Yangi kod so‘rang."});
  await pool.query("UPDATE ulugbek_phone_otps SET attempts=attempts+1 WHERE id=$1",[row.id]);
  if(!timingSafe(otpHash(code),row.code_hash))return res.status(400).json({ok:false,error:"Tasdiqlash kodi noto‘g‘ri."});
  const token=crypto.randomBytes(32).toString("base64url");
  await pool.query("UPDATE ulugbek_phone_otps SET verified_at=NOW() WHERE id=$1",[row.id]);
  await pool.query("INSERT INTO ulugbek_phone_verifications(phone,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '24 hours')",[phone,hash(token)]);
  res.json({ok:true,verified:true,token,expiresInSeconds:86400});
 }catch(e){console.error("SMS verify failed:",e.message);res.status(503).json({ok:false,error:"Telefonni tasdiqlash amalga oshmadi."})}
});
async function authorizeReference(service,id,token){
 if(!pool||!id||!token)return false;const tokenHash=hash(token);
 if(service==="taxi"){
  const r=await pool.query("SELECT payload FROM ulugbek_taxi_records WHERE kind='rides' AND record_id=$1",[id]);
  if(!r.rowCount)return false;const ride=r.rows[0].payload;
  if(ride.passengerTokenHash===tokenHash)return true;
  if(ride.driverId){const d=await pool.query("SELECT payload FROM ulugbek_taxi_records WHERE kind='drivers' AND record_id=$1",[ride.driverId]);if(d.rowCount&&d.rows[0].payload.tokenHash===tokenHash)return true}
  return false;
 }
 const r=await pool.query("SELECT payload FROM ulugbek_logistics_records WHERE kind='orders' AND record_id=$1",[id]);
 if(!r.rowCount)return false;const order=r.rows[0].payload;return order.accessHash===tokenHash||order.driverHash===tokenHash;
}
router.post("/sos",sosLimit,async(req,res)=>{
 const service=req.body?.service==="logistics"?"logistics":"taxi",referenceId=clean(req.body?.referenceId,80),token=String(req.get("authorization")||"").replace(/^Bearer\s+/i,"").trim(),lat=Number(req.body?.lat),lng=Number(req.body?.lng),phone=normalizePhone(req.body?.phone),description=clean(req.body?.description,240);
 if(!referenceId||token.length<32||!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180)return res.status(400).json({ok:false,error:"Faol buyurtma, kirish tokeni va GPS koordinatalari talab qilinadi."});
 try{await schema();if(!await authorizeReference(service,referenceId,token))return res.status(403).json({ok:false,error:"SOS so‘rovi uchun buyurtma egasi yoki unga biriktirilgan haydovchi bo‘lishingiz kerak."});
 const id=crypto.randomUUID();await pool.query("INSERT INTO ulugbek_transport_sos(id,service,reference_id,phone,lat,lng,description) VALUES($1,$2,$3,$4,$5,$6,$7)",[id,service,referenceId,phone||null,lat,lng,description]);
 res.status(201).json({ok:true,alertId:id,stored:true,emergencyNumber:"112",operatorNotified:false,message:"SOS hodisasi serverga yozildi. Favqulodda yordam kerak bo‘lsa, 112 raqamiga qo‘ng‘iroq qiling."});
 }catch(e){console.error("SOS failed:",e.message);res.status(503).json({ok:false,error:"SOS xabarini serverga yuborib bo‘lmadi. 112 raqamiga bevosita qo‘ng‘iroq qiling."})}
});
const cache=new Map();
const haversine=(a,b,c,d)=>{const rad=x=>x*Math.PI/180,R=6371000,dl=rad(c-a),dn=rad(d-b),v=Math.sin(dl/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(v))};
router.get("/cameras",async(req,res)=>{
 const lat=Number(req.query.lat),lng=Number(req.query.lng),radius=Math.min(15000,Math.max(1000,Number(req.query.radius)||5000));
 if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180)return res.status(400).json({ok:false,error:"GPS koordinatalari noto‘g‘ri."});
 const key=[lat.toFixed(2),lng.toFixed(2),Math.round(radius/1000)].join(":");const old=cache.get(key);
 if(old&&Date.now()-old.at<15*60*1000)return res.json({...old.data,cached:true});
 const dLat=radius/111320,dLng=radius/(111320*Math.max(.1,Math.cos(lat*Math.PI/180))),south=lat-dLat,west=lng-dLng,north=lat+dLat,east=lng+dLng;
 const bbox=[south,west,north,east].join(",");
 const query='[out:json][timeout:12];(node["highway"="speed_camera"]('+bbox+');way["highway"="speed_camera"]('+bbox+');node["enforcement"="maxspeed"]('+bbox+');way["enforcement"="maxspeed"]('+bbox+'););out center tags;';
 const endpoints=["https://overpass-api.de/api/interpreter","https://overpass.kumi.systems/api/interpreter"];let raw=null,lastError=null;
 for(const endpoint of endpoints){try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","User-Agent":"ULUGBEK-AI-Transport/1.0 contact: support@ulugbek-ai.example"},body:"data="+encodeURIComponent(query),signal:AbortSignal.timeout(14000)});if(!r.ok)throw new Error("Overpass HTTP "+r.status);raw=await r.json();break}catch(e){lastError=e}}
 if(!raw)return res.status(503).json({ok:false,error:"Radar ma’lumotlar manbasi vaqtincha javob bermadi.",source:"OpenStreetMap"});
 const cameras=(raw.elements||[]).map(el=>{const p=el.type==="node"?el:el.center;if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return null;const tags=el.tags||{};return {id:String(el.type+"/"+el.id),lat:p.lat,lng:p.lon,maxspeed:clean(tags.maxspeed,24)||null,kind:tags.highway==="speed_camera"?"speed-camera":"speed-enforcement",distanceMeters:Math.round(haversine(lat,lng,p.lat,p.lon))}}).filter(Boolean).sort((a,b)=>a.distanceMeters-b.distanceMeters);
 const data={ok:true,cameras,source:"OpenStreetMap contributors",attribution:"© OpenStreetMap contributors · ODbL",checkedAt:new Date().toISOString(),dataQuality:"community-mapped-not-authoritative",warning:"Bu ro‘yxat to‘liq yoki rasmiy radar reyestri emas. Ma’lumot yo‘qligi yo‘lda kamera yo‘qligini anglatmaydi. Tezlik belgilariga rioya qiling."};
 cache.set(key,{at:Date.now(),data});res.set("Cache-Control","public, max-age=60").json(data);
});
router.initializeStorage=async()=>{if(pool)await schema();console.log("Transport integration readiness:",JSON.stringify({database:Boolean(pool),sms:smsConfigured(),payme:Boolean(process.env.PAYME_KEY),click:Boolean(process.env.CLICK_SERVICE_ID&&process.env.CLICK_SECRET_KEY),uzum:Boolean(process.env.UZUM_SERVICE_ID&&process.env.UZUM_API_USERNAME&&process.env.UZUM_API_PASSWORD)}))};
module.exports=router;
