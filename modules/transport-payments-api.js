"use strict";
const express=require("express");
const crypto=require("node:crypto");
const {Pool}=require("pg");
const router=express.Router();
const dbUrl=process.env.TRANSPORT_DATABASE_URL||process.env.DATABASE_URL;
const pool=dbUrl?new Pool({connectionString:require("./postgres-connection").normalizePostgresConnectionString(dbUrl),ssl:process.env.TRANSPORT_DATABASE_SSL==="require"?{rejectUnauthorized:true}:process.env.DATABASE_SSL==="require"?{rejectUnauthorized:false}:false,max:3,connectionTimeoutMillis:5000}):null;
const sha=v=>crypto.createHash("sha256").update(String(v)).digest("hex");
const md5=v=>crypto.createHash("md5").update(String(v)).digest("hex");
const equal=(a,b)=>{const x=Buffer.from(String(a||"")),y=Buffer.from(String(b||""));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
const clean=(v,n=100)=>String(v??"").replace(/[<>\u0000-\u001f]/g,"").trim().slice(0,n);
let schemaReady=null;
async function schema(){if(!pool)throw new Error("Transport PostgreSQL is not configured");if(!schemaReady)schemaReady=pool.query("CREATE TABLE IF NOT EXISTS ulugbek_transport_payments (id TEXT PRIMARY KEY, provider TEXT NOT NULL, service TEXT NOT NULL, reference_id TEXT NOT NULL, provider_tx_id TEXT NOT NULL, amount_tiyin BIGINT NOT NULL, status TEXT NOT NULL, create_time BIGINT NOT NULL, perform_time BIGINT, cancel_time BIGINT, reason INTEGER, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(provider,provider_tx_id)); CREATE INDEX IF NOT EXISTS ulugbek_transport_payments_order_idx ON ulugbek_transport_payments(service,reference_id,created_at); CREATE UNIQUE INDEX IF NOT EXISTS ulugbek_transport_payments_pending_idx ON ulugbek_transport_payments(provider,service,reference_id) WHERE status='created'").catch(e=>{schemaReady=null;throw e});await schemaReady}
async function getOrder(service,id){
 if(!["taxi","logistics"].includes(service))return null;
 const table=service==="taxi"?"ulugbek_taxi_records":"ulugbek_logistics_records";
 const r=await pool.query("SELECT payload FROM "+table+" WHERE kind=$1 AND record_id=$2",[service==="taxi"?"rides":"orders",id]);
 if(!r.rowCount)return null;const order=r.rows[0].payload;
 const amount=Number(service==="taxi"?(order.agreedFare||order.offeredFare):(order.offeredPrice));
 if(!Number.isSafeInteger(amount)||amount<1000||order.paymentStatus==="paid")return null;
 const status=String(order.status||"");
 if(service==="taxi"&&!["accepted","arrived","in_progress"].includes(status))return null;
 if(service==="logistics"&&!["searching","assigned","in_progress"].includes(status))return null;
 return {order,amountUZS:amount};
}
function parseReference(v){const s=String(v||"");const m=s.match(/^(taxi|logistics)[:_](.+)$/);return m?{service:m[1],id:m[2]}:null}
async function updateOrderPayment(service,id,status,provider,client=pool){
 const table=service==="taxi"?"ulugbek_taxi_records":"ulugbek_logistics_records",kind=service==="taxi"?"rides":"orders";
 await client.query("UPDATE "+table+" SET payload=payload||jsonb_build_object('paymentStatus',$3::text,'paymentProvider',$4::text,'paymentUpdatedAt',NOW()::text),updated_at=NOW() WHERE kind=$1 AND record_id=$2",[kind,id,status,provider]);
}
async function findPayment(provider,txId){const r=await pool.query("SELECT * FROM ulugbek_transport_payments WHERE provider=$1 AND provider_tx_id=$2",[provider,String(txId)]);return r.rows[0]||null}
async function insertPayment(provider,service,referenceId,txId,amountTiyin,metadata={}){
 const existing=await findPayment(provider,txId);if(existing)return existing;
 const id=crypto.randomUUID(),now=Date.now();
 const r=await pool.query("INSERT INTO ulugbek_transport_payments(id,provider,service,reference_id,provider_tx_id,amount_tiyin,status,create_time,metadata) VALUES($1,$2,$3,$4,$5,$6,'created',$7,$8::jsonb) ON CONFLICT(provider,provider_tx_id) DO NOTHING RETURNING *",[id,provider,service,referenceId,String(txId),amountTiyin,now,JSON.stringify(metadata)]);
 return r.rows[0]||await findPayment(provider,txId);
}
async function markPayment(payment,status,reason=null){
 const now=Date.now(),perform=status==="paid"?now:null,cancel=["cancelled","reversed"].includes(status)?now:null,client=await pool.connect();
 try{await client.query("BEGIN");await client.query("UPDATE ulugbek_transport_payments SET status=$2,perform_time=COALESCE(perform_time,$3),cancel_time=COALESCE(cancel_time,$4),reason=COALESCE($5,reason),updated_at=NOW() WHERE id=$1",[payment.id,status,perform,cancel,reason]);await updateOrderPayment(payment.service,payment.reference_id,status,payment.provider,client);await client.query("COMMIT")}catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{client.release()}
 return findPayment(payment.provider,payment.provider_tx_id);
}
function basicAuth(req,login,password){const header=String(req.get("authorization")||"");if(!header.startsWith("Basic "))return false;try{const value=Buffer.from(header.slice(6),"base64").toString("utf8"),i=value.indexOf(":");return i>=0&&equal(value.slice(0,i),login)&&equal(value.slice(i+1),password)}catch(_){return false}}
function paymeError(id,code,message,data){return {jsonrpc:"2.0",id:id??null,error:{code,message:{uz:message,ru:message,en:message},...(data?{data}:{})}}}
function paymeOk(id,result){return {jsonrpc:"2.0",id:id??null,result}}
router.get("/status",async(_req,res)=>{let db=false;if(pool){try{await schema();await pool.query("SELECT 1");db=true}catch(_){}}res.set("Cache-Control","no-store").json({ok:true,databaseConnected:db,payme:{credentialsPresent:Boolean(process.env.PAYME_KEY),callbackEnabled:Boolean(db&&process.env.PAYME_KEY)},click:{credentialsPresent:Boolean(process.env.CLICK_SERVICE_ID&&process.env.CLICK_SECRET_KEY),callbackEnabled:Boolean(db&&process.env.CLICK_SERVICE_ID&&process.env.CLICK_SECRET_KEY)},uzum:{credentialsPresent:Boolean(process.env.UZUM_SERVICE_ID&&process.env.UZUM_API_USERNAME&&process.env.UZUM_API_PASSWORD),callbackEnabled:Boolean(db&&process.env.UZUM_SERVICE_ID&&process.env.UZUM_API_USERNAME&&process.env.UZUM_API_PASSWORD)}})});
async function authorizedOrder(service,id,token){
 if(!token||token.length<32)return false;const tokenHash=sha(token);
 if(service==="taxi"){const r=await pool.query("SELECT payload FROM ulugbek_taxi_records WHERE kind='rides' AND record_id=$1",[id]);if(!r.rowCount)return false;const ride=r.rows[0].payload;if(ride.passengerTokenHash===tokenHash)return true;if(ride.driverId){const d=await pool.query("SELECT payload FROM ulugbek_taxi_records WHERE kind='drivers' AND record_id=$1",[ride.driverId]);if(d.rowCount&&d.rows[0].payload.tokenHash===tokenHash)return true}return false}
 if(service==="logistics"){const r=await pool.query("SELECT payload FROM ulugbek_logistics_records WHERE kind='orders' AND record_id=$1",[id]);return Boolean(r.rowCount&&(r.rows[0].payload.accessHash===tokenHash||r.rows[0].payload.driverHash===tokenHash))}
 return false;
}
router.post("/checkout",async(req,res)=>{
 const service=clean(req.body?.service,20),referenceId=clean(req.body?.referenceId,100),provider=clean(req.body?.provider,20).toLowerCase(),token=String(req.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
 if(!pool)return res.status(503).json({ok:false,error:"Transport PostgreSQL ulanmagan."});
 if(!["taxi","logistics"].includes(service)||!referenceId||!["click","payme","uzum"].includes(provider))return res.status(400).json({ok:false,error:"Xizmat, buyurtma ID va to‘lov provayderini kiriting."});
 try{
  await schema();if(!await authorizedOrder(service,referenceId,token))return res.status(403).json({ok:false,error:"Bu buyurtma uchun to‘lov yaratish huquqi yo‘q."});
  const order=await getOrder(service,referenceId);if(!order)return res.status(409).json({ok:false,error:"Buyurtma to‘lovga tayyor emas yoki allaqachon to‘langan."});
  const accountCode=service+":"+referenceId;
  if(provider==="click"){
   if(!process.env.CLICK_SERVICE_ID||!process.env.CLICK_MERCHANT_USER_ID||!process.env.CLICK_SECRET_KEY)return res.status(503).json({ok:false,error:"CLICK merchant hisob ma’lumotlari ulanmagan."});
   const phone=String(req.body?.phone||"").replace(/[^0-9]/g,"");if(!/^998\d{9}$/.test(phone))return res.status(400).json({ok:false,error:"CLICK hisobini yuborish uchun +998 telefon raqami kerak."});
   const timestamp=Math.floor(Date.now()/1000).toString(),digest=crypto.createHash("sha1").update(timestamp+process.env.CLICK_SECRET_KEY).digest("hex"),base=(process.env.CLICK_API_BASE_URL||"https://api.click.uz/v2/merchant").replace(/\/+$/,"");
   const r=await fetch(base+"/invoice/create",{method:"POST",headers:{"Auth":process.env.CLICK_MERCHANT_USER_ID+":"+digest+":"+timestamp,"Accept":"application/json","Content-Type":"application/json"},body:JSON.stringify({service_id:Number(process.env.CLICK_SERVICE_ID),amount:order.amountUZS,phone_number:phone,merchant_trans_id:accountCode}),signal:AbortSignal.timeout(12000)});
   const data=await r.json().catch(()=>({}));if(!r.ok||Number(data.error_code)!==0||!data.invoice_id)return res.status(502).json({ok:false,error:"CLICK hisob yaratishni qabul qilmadi."});
   return res.status(201).json({ok:true,provider:"click",invoiceId:String(data.invoice_id),amountUZS:order.amountUZS,accountCode,message:"CLICK hisob so‘rovi yuborildi. To‘lovni Click ilovasida yakunlang."});
  }
  if(provider==="payme"&&!process.env.PAYME_KEY)return res.status(503).json({ok:false,error:"Payme Business merchant kaliti ulanmagan."});
  if(provider==="uzum"&&(!process.env.UZUM_SERVICE_ID||!process.env.UZUM_API_USERNAME||!process.env.UZUM_API_PASSWORD))return res.status(503).json({ok:false,error:"Uzum Merchant API hisob ma’lumotlari ulanmagan."});
  return res.json({ok:true,provider,amountUZS:order.amountUZS,amountTiyin:order.amountUZS*100,accountCode,message:provider==="payme"?"Payme ilovasida ULUGBEK AI xizmatini tanlab, account maydoniga ushbu kodni kiriting.": "Uzum Bank ilovasida ULUGBEK AI xizmatini tanlab, account maydoniga ushbu kodni kiriting."});
 }catch(e){console.error("Payment checkout failed:",e.message);res.status(503).json({ok:false,error:"To‘lov hisobini yaratish vaqtincha bajarilmadi."})}
});
router.get("/order/:service/:id",async(req,res)=>{
 const service=clean(req.params.service,20),referenceId=clean(req.params.id,100),token=String(req.get("authorization")||"").replace(/^Bearer\s+/i,"").trim();
 try{await schema();if(!await authorizedOrder(service,referenceId,token))return res.status(403).json({ok:false,error:"Buyurtma to‘lov ma’lumoti uchun ruxsat yo‘q."});const order=await getOrder(service,referenceId);const r=await pool.query("SELECT provider,status,amount_tiyin,provider_tx_id,updated_at FROM ulugbek_transport_payments WHERE service=$1 AND reference_id=$2 ORDER BY created_at DESC",[service,referenceId]);res.json({ok:true,paymentStatus:order?.order.paymentStatus||"unpaid",payments:r.rows.map(x=>({provider:x.provider,status:x.status,amountTiyin:Number(x.amount_tiyin),transactionId:x.provider_tx_id,updatedAt:x.updated_at}))})}catch(e){res.status(503).json({ok:false,error:"To‘lov holati o‘qilmadi."})}
});
router.post("/payme",async(req,res)=>{
 const id=req.body?.id,method=req.body?.method,params=req.body?.params||{};
 if(!pool||!process.env.PAYME_KEY)return res.status(200).json(paymeError(id,-32400,"Payme merchant integration is not configured"));
 if(!basicAuth(req,"Paycom",process.env.PAYME_KEY))return res.status(200).json(paymeError(id,-32504,"Insufficient privileges"));
 try{
  await schema();
  if(method==="CheckPerformTransaction"){
   const account=params.account||{},service=clean(account.service,20),referenceId=clean(account.order_id,100),order=await getOrder(service,referenceId);
   if(!order)return res.status(200).json(paymeError(id,-31050,"Order not found",{field:"account"}));
   if(Number(params.amount)!==order.amountUZS*100)return res.status(200).json(paymeError(id,-31001,"Incorrect amount"));
   return res.json(paymeOk(id,{allow:true}));
  }
  if(method==="CreateTransaction"){
   const account=params.account||{},service=clean(account.service,20),referenceId=clean(account.order_id,100),order=await getOrder(service,referenceId),amount=Number(params.amount),txId=clean(params.id,64);
   if(!order)return res.status(200).json(paymeError(id,-31050,"Order not found",{field:"account"}));
   if(amount!==order.amountUZS*100)return res.status(200).json(paymeError(id,-31001,"Incorrect amount"));
   const existing=await findPayment("payme",txId);
   if(existing){if(existing.service!==service||existing.reference_id!==referenceId||Number(existing.amount_tiyin)!==amount)return res.status(200).json(paymeError(id,-31008,"Transaction conflict"));return res.json(paymeOk(id,{create_time:Number(existing.create_time),transaction:existing.id,state:existing.status==="paid"?2:existing.status==="cancelled"?-1:1}))}
   const other=await pool.query("SELECT 1 FROM ulugbek_transport_payments WHERE provider='payme' AND service=$1 AND reference_id=$2 AND status='created' LIMIT 1",[service,referenceId]);if(other.rowCount)return res.status(200).json(paymeError(id,-31008,"Order has another pending transaction"));
   const payment=await insertPayment("payme",service,referenceId,txId,amount,{paymeTime:params.time});
   return res.json(paymeOk(id,{create_time:Number(payment.create_time),transaction:payment.id,state:1}));
  }
  if(method==="PerformTransaction"){
   const payment=await findPayment("payme",params.id);if(!payment)return res.status(200).json(paymeError(id,-31003,"Transaction not found"));
   if(payment.status==="paid")return res.json(paymeOk(id,{transaction:payment.id,perform_time:Number(payment.perform_time),state:2}));
   if(payment.status!=="created")return res.status(200).json(paymeError(id,-31008,"Transaction cannot be performed"));
   const done=await markPayment(payment,"paid");return res.json(paymeOk(id,{transaction:done.id,perform_time:Number(done.perform_time),state:2}));
  }
  if(method==="CancelTransaction"){
   const payment=await findPayment("payme",params.id);if(!payment)return res.status(200).json(paymeError(id,-31003,"Transaction not found"));
   if(payment.status==="cancelled"||payment.status==="reversed")return res.json(paymeOk(id,{transaction:payment.id,cancel_time:Number(payment.cancel_time),state:payment.status==="reversed"?-2:-1}));
   if(payment.status==="paid"&&!params.reason)return res.status(200).json(paymeError(id,-31008,"Reason is required for a completed transaction"));
   const done=await markPayment(payment,payment.status==="paid"?"reversed":"cancelled",Number(params.reason)||null);
   return res.json(paymeOk(id,{transaction:done.id,cancel_time:Number(done.cancel_time),state:done.status==="reversed"?-2:-1}));
  }
  if(method==="CheckTransaction"){
   const payment=await findPayment("payme",params.id);if(!payment)return res.status(200).json(paymeError(id,-31003,"Transaction not found"));
   const state=payment.status==="paid"?2:payment.status==="reversed"?-2:payment.status==="cancelled"?-1:1;
   return res.json(paymeOk(id,{create_time:Number(payment.create_time),perform_time:Number(payment.perform_time||0),cancel_time:Number(payment.cancel_time||0),transaction:payment.id,state,reason:payment.reason??null}));
  }
  if(method==="GetStatement"){
   const from=Number(params.from)||0,to=Number(params.to)||Date.now();
   const q=await pool.query("SELECT * FROM ulugbek_transport_payments WHERE provider=$1 AND create_time >= $2 AND create_time <= $3 ORDER BY create_time",["payme",from,to]);
   const transactions=q.rows.map(p=>({id:p.provider_tx_id,time:Number(p.metadata?.paymeTime||p.create_time),amount:Number(p.amount_tiyin),account:{service:p.service,order_id:p.reference_id},create_time:Number(p.create_time),perform_time:Number(p.perform_time||0),cancel_time:Number(p.cancel_time||0),transaction:p.id,state:p.status==="paid"?2:p.status==="reversed"?-2:p.status==="cancelled"?-1:1,reason:p.reason??null}));
   return res.json(paymeOk(id,{transactions}));
  }
  return res.status(200).json(paymeError(id,-32601,"Method not found"));
 }catch(e){console.error("Payme callback failed:",e.message);return res.status(200).json(paymeError(id,-32400,"System error"))}
});
router.post("/click",express.urlencoded({extended:false}),async(req,res)=>{
 const b=req.body||{},serviceId=String(b.service_id||""),action=String(b.action||""),ref=parseReference(b.merchant_trans_id);
 const response=(error,note,extra={})=>res.json({click_trans_id:b.click_trans_id,merchant_trans_id:b.merchant_trans_id,...extra,error,error_note:note});
 if(!pool||!process.env.CLICK_SECRET_KEY||!process.env.CLICK_SERVICE_ID)return response(-1,"Merchant not configured");
 if(serviceId!==String(process.env.CLICK_SERVICE_ID))return response(-1,"Incorrect service_id");
 const parts=[b.click_trans_id,b.service_id,process.env.CLICK_SECRET_KEY,b.merchant_trans_id];
 if(action==="1")parts.push(b.merchant_prepare_id);
 parts.push(b.amount,b.action,b.sign_time);
 if(!equal(md5(parts.join("")),String(b.sign_string||"")))return response(-1,"SIGN CHECK FAILED");
 if(!ref)return response(-5,"Incorrect merchant_trans_id");
 try{
  await schema();const order=await getOrder(ref.service,ref.id),amount=Math.round(Number(b.amount)*100);
  if(!order)return response(-5,"Order not found");if(!Number.isSafeInteger(amount)||amount!==order.amountUZS*100)return response(-2,"Incorrect amount");
  if(action==="0"){
   const existing=await findPayment("click",b.click_trans_id);
   if(existing){if(existing.service!==ref.service||existing.reference_id!==ref.id||Number(existing.amount_tiyin)!==amount)return response(-5,"Duplicate transaction does not match order");return response(0,"Success",{merchant_prepare_id:String(existing.metadata?.prepareId||existing.create_time)})}
   const prepareId=String(Date.now());const payment=await insertPayment("click",ref.service,ref.id,b.click_trans_id,amount,{prepareId,clickTime:b.sign_time});
   return response(0,"Success",{merchant_prepare_id:prepareId});
  }
  if(action==="1"){
   if(Number(b.error||0)!==0)return response(-9,"CLICK payment failed");
   const payment=await findPayment("click",b.click_trans_id);
   if(!payment)return response(-6,"Transaction not found");
   if(payment.service!==ref.service||payment.reference_id!==ref.id||Number(payment.amount_tiyin)!==amount)return response(-2,"Transaction details mismatch");
   if(String(payment.metadata?.prepareId||"")!==String(b.merchant_prepare_id||""))return response(-6,"Prepare transaction mismatch");
   if(payment.status==="paid")return response(0,"Success",{merchant_confirm_id:String(payment.id)});
   if(payment.status!=="created")return response(-9,"Transaction cannot be completed");
   const done=await markPayment(payment,"paid");return response(0,"Success",{merchant_confirm_id:String(done.id)});
  }
  return response(-3,"Action not found");
 }catch(e){console.error("CLICK callback failed:",e.message);return response(-9,"System error")}
});
function uzumResponse(body,status,data={}){return {serviceId:body.serviceId,transId:body.transId,status,timestamp:Date.now(),...data}}
function uzumAuth(req){return Boolean(process.env.UZUM_API_USERNAME&&process.env.UZUM_API_PASSWORD)&&basicAuth(req,process.env.UZUM_API_USERNAME,process.env.UZUM_API_PASSWORD)}
async function uzumOrder(body){const a=body.params||{},account=a.account||a,ref=String(account.order_id||"").split(":");return {service:ref[0],id:ref.slice(1).join(":"),order:await getOrder(ref[0],ref.slice(1).join(":"))}}
for(const method of ["check","create","confirm","reverse","status"]){
 router.post("/uzum/"+method,async(req,res)=>{
  const b=req.body||{};
  if(!pool||!process.env.UZUM_SERVICE_ID||!uzumAuth(req))return res.status(401).json({errorCode:"10001"});
  if(String(b.serviceId)!==String(process.env.UZUM_SERVICE_ID))return res.status(400).json({errorCode:"10006"});
  try{
   await schema();
   if(method==="check"){const x=await uzumOrder(b);if(!x.order)return res.status(400).json({errorCode:"10007"});return res.json(uzumResponse(b,"OK",{data:{order_id:{value:x.id}}}))}
   if(method==="create"){const x=await uzumOrder(b),amount=Number(b.amount);if(!x.order)return res.status(400).json({errorCode:"10007"});if(amount!==x.order.amountUZS*100)return res.status(400).json({errorCode:"10011"});const prior=await findPayment("uzum",b.transId);if(prior&&(prior.service!==x.service||prior.reference_id!==x.id||Number(prior.amount_tiyin)!==amount))return res.status(400).json({errorCode:"10011"});const p=prior||await insertPayment("uzum",x.service,x.id,b.transId,amount,{phone:b.phone||null});return res.json(uzumResponse(b,"CREATED",{amount,transTime:Number(p.create_time),data:{order_id:{value:x.id}}}))}
   const p=await findPayment("uzum",b.transId);if(!p)return res.status(400).json({errorCode:"10014"});
   if(method==="confirm"){if(p.status==="paid")return res.json(uzumResponse(b,"CONFIRMED",{amount:Number(p.amount_tiyin),confirmTime:Number(p.perform_time)}));if(p.status!=="created")return res.status(400).json({errorCode:"10015"});const done=await markPayment(p,"paid");return res.json(uzumResponse(b,"CONFIRMED",{amount:Number(done.amount_tiyin),confirmTime:Number(done.perform_time)}))}
   if(method==="reverse"){if(p.status==="reversed")return res.json(uzumResponse(b,"REVERSED",{amount:Number(p.amount_tiyin),reverseTime:Number(p.cancel_time)}));const done=await markPayment(p,"reversed");return res.json(uzumResponse(b,"REVERSED",{amount:Number(done.amount_tiyin),reverseTime:Number(done.cancel_time)}))}
   return res.json(uzumResponse(b,p.status==="paid"?"CONFIRMED":p.status==="reversed"?"REVERSED":p.status==="created"?"CREATED":"FAILED",{amount:Number(p.amount_tiyin),transTime:Number(p.create_time),confirmTime:Number(p.perform_time||0),reverseTime:Number(p.cancel_time||0)}));
  }catch(e){console.error("Uzum callback failed:",e.message);return res.status(400).json({errorCode:"99999"})}
 });
}
router.initializeStorage=async()=>{if(pool)await schema()};
module.exports=router;
