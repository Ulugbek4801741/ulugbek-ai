"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { Pool } = require("pg");
const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;
const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL, ssl: process.env.DATABASE_SSL === "false" ? false : { rejectUnauthorized: false }, max: 5 }) : null;
const html = path.join(__dirname, "index.html");
const sessions = new Map();
const attempts = new Map();
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".svg":"image/svg+xml" };
const schema = `
CREATE TABLE IF NOT EXISTS market_users (
 id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL,
 email TEXT UNIQUE, role TEXT NOT NULL CHECK(role IN ('seller','buyer')),
 password_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS market_products (
 id BIGSERIAL PRIMARY KEY, seller_id BIGINT NOT NULL REFERENCES market_users(id) ON DELETE CASCADE,
 title TEXT NOT NULL, category TEXT NOT NULL, description TEXT DEFAULT '', price NUMERIC(14,2) NOT NULL CHECK(price > 0),
 stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0), image_url TEXT DEFAULT '',
 active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS market_orders (
 id BIGSERIAL PRIMARY KEY, buyer_id BIGINT NOT NULL REFERENCES market_users(id),
 product_id BIGINT NOT NULL REFERENCES market_products(id), quantity INTEGER NOT NULL CHECK(quantity > 0),
 total NUMERIC(14,2) NOT NULL, status TEXT NOT NULL DEFAULT 'new',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS market_sessions (
 token_hash TEXT PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES market_users(id) ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL
);`;
function send(res, status, data, headers={}) { res.writeHead(status, { "Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff", ...headers }); res.end(JSON.stringify(data)); }
function cookie(res, token) { res.setHeader("Set-Cookie", "um_session="+token+"; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800"); }
function readBody(req) { return new Promise((resolve,reject)=>{ let s=""; req.on("data",c=>{s+=c; if(s.length>20000) reject(new Error("So‘rov hajmi juda katta"));}); req.on("end",()=>{try{resolve(s?JSON.parse(s):{});}catch{reject(new Error("JSON noto‘g‘ri"));}}); req.on("error",reject); }); }
function hashPassword(p) { const salt=crypto.randomBytes(16); return new Promise((resolve,reject)=>crypto.scrypt(p,salt,64,(e,k)=>e?reject(e):resolve(salt.toString("hex")+":"+k.toString("hex")))); }
function verifyPassword(p, stored) { const [s,k]=String(stored).split(":"); if(!s||!k) return Promise.resolve(false); return new Promise((resolve,reject)=>crypto.scrypt(p,Buffer.from(s,"hex"),64,(e,key)=>e?reject(e):resolve(crypto.timingSafeEqual(key,Buffer.from(k,"hex"))))); }
function getToken(req){return (req.headers.cookie||"").split(";").map(x=>x.trim()).find(x=>x.startsWith("um_session="))?.slice(11)||"";}
async function userFor(req){ if(!pool) return null; const t=getToken(req); if(!t)return null; const q=await pool.query("SELECT u.id,u.name,u.phone,u.email,u.role FROM market_sessions s JOIN market_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()",[crypto.createHash("sha256").update(t).digest("hex")]); return q.rows[0]||null; }
async function init(){ if(pool) await pool.query(schema); }
async function route(req,res){
 const url=new URL(req.url,"http://localhost");
 if(req.method==="GET" && url.pathname==="/health") return send(res,200,{ok:true,service:"ulugbek-online-magazin",database:pool?"configured":"required",status:pool?"ready":"waiting_for_DATABASE_URL"});
 if(req.method==="GET" && url.pathname==="/api/status") return send(res,200,{ok:true,database:!!pool,registration:!!pool});
 if(url.pathname.startsWith("/api/") && !pool) return send(res,503,{ok:false,error:"Ro‘yxatdan o‘tish va savdo uchun serverga DATABASE_URL (PostgreSQL) ulanishi kerak."});
 if(req.method==="POST" && url.pathname==="/api/register"){
  const ip=req.socket.remoteAddress||"unknown"; const now=Date.now(); const a=attempts.get(ip)||[]; const recent=a.filter(x=>now-x<60000); if(recent.length>=8)return send(res,429,{ok:false,error:"Juda ko‘p urinish. Bir daqiqadan keyin qayta urinib ko‘ring."}); recent.push(now);attempts.set(ip,recent);
  const b=await readBody(req); const name=String(b.name||"").trim(), phone=String(b.phone||"").replace(/[^+\d]/g,""), email=String(b.email||"").trim().toLowerCase()||null, role=b.role, password=String(b.password||"");
  if(name.length<2||name.length>80||phone.length<9||phone.length>16||!["seller","buyer"].includes(role)||password.length<8||password.length>128)return send(res,400,{ok:false,error:"Ism, telefon, rol va kamida 8 belgili parolni to‘g‘ri kiriting."});
  const ph=await hashPassword(password); try{const q=await pool.query("INSERT INTO market_users(name,phone,email,role,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id,name,phone,email,role",[name,phone,email,role,ph]); const token=crypto.randomBytes(32).toString("hex"); await pool.query("INSERT INTO market_sessions(token_hash,user_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')",[crypto.createHash("sha256").update(token).digest("hex"),q.rows[0].id]); cookie(res,token); return send(res,201,{ok:true,user:q.rows[0]});}catch(e){if(e.code==="23505")return send(res,409,{ok:false,error:"Bu telefon yoki email bilan hisob mavjud."});throw e;}
 }
 if(req.method==="POST" && url.pathname==="/api/login"){
  const b=await readBody(req), phone=String(b.phone||"").replace(/[^+\d]/g,""), password=String(b.password||""); const q=await pool.query("SELECT * FROM market_users WHERE phone=$1",[phone]); if(!q.rows[0]||!(await verifyPassword(password,q.rows[0].password_hash)))return send(res,401,{ok:false,error:"Telefon yoki parol noto‘g‘ri."}); const u=q.rows[0], token=crypto.randomBytes(32).toString("hex"); await pool.query("INSERT INTO market_sessions(token_hash,user_id,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')",[crypto.createHash("sha256").update(token).digest("hex"),u.id]); cookie(res,token); return send(res,200,{ok:true,user:{id:u.id,name:u.name,phone:u.phone,email:u.email,role:u.role}});
 }
 if(req.method==="POST" && url.pathname==="/api/logout"){const t=getToken(req);if(t)await pool.query("DELETE FROM market_sessions WHERE token_hash=$1",[crypto.createHash("sha256").update(t).digest("hex")]);return send(res,200,{ok:true},{ "Set-Cookie":"um_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" });}
 const user=await userFor(req);
 if(req.method==="GET" && url.pathname==="/api/me")return user?send(res,200,{ok:true,user}):send(res,401,{ok:false,error:"Kirish talab qilinadi."});
 if(req.method==="GET" && url.pathname==="/api/products"){const q=await pool.query("SELECT p.id,p.title,p.category,p.description,p.price,p.stock,p.image_url,u.name AS seller_name FROM market_products p JOIN market_users u ON u.id=p.seller_id WHERE p.active=TRUE AND p.stock>0 ORDER BY p.created_at DESC LIMIT 100");return send(res,200,{ok:true,products:q.rows});}
 if(req.method==="POST" && url.pathname==="/api/products"){if(!user||user.role!=="seller")return send(res,403,{ok:false,error:"Faqat sotuvchi mahsulot joylay oladi."});const b=await readBody(req),title=String(b.title||"").trim(),category=String(b.category||"Boshqa"),description=String(b.description||"").trim(),price=Number(b.price),stock=Number(b.stock),image=String(b.image_url||"").trim();if(title.length<3||title.length>120||!Number.isFinite(price)||price<=0||!Number.isInteger(stock)||stock<0||stock>100000)return send(res,400,{ok:false,error:"Mahsulot nomi, narxi va qoldig‘ini tekshiring."});const q=await pool.query("INSERT INTO market_products(seller_id,title,category,description,price,stock,image_url) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *",[user.id,title,category,description,price,stock,image]);return send(res,201,{ok:true,product:q.rows[0]});}
 if(req.method==="GET" && url.pathname==="/api/dashboard"){if(!user)return send(res,401,{ok:false,error:"Kirish talab qilinadi."});if(user.role==="seller"){const p=await pool.query("SELECT COUNT(*)::int AS products,COALESCE(SUM(stock),0)::int AS stock FROM market_products WHERE seller_id=$1",[user.id]);const o=await pool.query("SELECT COUNT(*)::int AS orders,COALESCE(SUM(total),0)::numeric AS revenue FROM market_orders o JOIN market_products p ON p.id=o.product_id WHERE p.seller_id=$1",[user.id]);return send(res,200,{ok:true,role:"seller",stats:{...p.rows[0],...o.rows[0]}});}const o=await pool.query("SELECT COUNT(*)::int AS orders,COALESCE(SUM(total),0)::numeric AS spent FROM market_orders WHERE buyer_id=$1",[user.id]);return send(res,200,{ok:true,role:"buyer",stats:o.rows[0]});}
 if(req.method==="POST" && url.pathname==="/api/orders"){if(!user||user.role!=="buyer")return send(res,403,{ok:false,error:"Buyurtma berish uchun xaridor kabinetiga kiring."});const b=await readBody(req),pid=Number(b.product_id),qty=Number(b.quantity);if(!Number.isInteger(pid)||!Number.isInteger(qty)||qty<1||qty>100)return send(res,400,{ok:false,error:"Buyurtma miqdori noto‘g‘ri."});const c=await pool.connect();try{await c.query("BEGIN");const p=await c.query("SELECT * FROM market_products WHERE id=$1 AND active=TRUE FOR UPDATE",[pid]);if(!p.rows[0]||p.rows[0].stock<qty){await c.query("ROLLBACK");return send(res,409,{ok:false,error:"Mahsulot mavjud emas yoki qoldiq yetarli emas."});}const total=Number(p.rows[0].price)*qty;await c.query("UPDATE market_products SET stock=stock-$1 WHERE id=$2",[qty,pid]);const o=await c.query("INSERT INTO market_orders(buyer_id,product_id,quantity,total) VALUES($1,$2,$3,$4) RETURNING *",[user.id,pid,qty,total]);await c.query("COMMIT");return send(res,201,{ok:true,order:o.rows[0]});}catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}}
 if(req.method==="GET" && url.pathname==="/api/orders"){if(!user)return send(res,401,{ok:false,error:"Kirish talab qilinadi."});const q=user.role==="buyer"?await pool.query("SELECT o.*,p.title FROM market_orders o JOIN market_products p ON p.id=o.product_id WHERE o.buyer_id=$1 ORDER BY o.created_at DESC",[user.id]):await pool.query("SELECT o.*,p.title,u.name AS buyer_name FROM market_orders o JOIN market_products p ON p.id=o.product_id JOIN market_users u ON u.id=o.buyer_id WHERE p.seller_id=$1 ORDER BY o.created_at DESC",[user.id]);return send(res,200,{ok:true,orders:q.rows});}
 return send(res,404,{ok:false,error:"Topilmadi."});
}

const TELEGRAM_BOT_TOKEN=String(process.env.TELEGRAM_BOT_TOKEN||"").trim();
const TELEGRAM_WEBAPP_URL=String(process.env.TELEGRAM_WEBAPP_URL||"https://ulugbek-online-magazin.onrender.com").trim();
let telegramOffset=0, telegramPolling=false;
async function telegramCall(method, body){
 const response=await fetch("https://api.telegram.org/bot"+TELEGRAM_BOT_TOKEN+"/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(40000)});
 const data=await response.json();
 if(!response.ok||!data.ok) throw new Error("Telegram API "+method+" failed: "+(data.description||response.status));
 return data.result;
}
async function handleTelegramUpdate(update){
 const msg=update.message;
 if(!msg||!msg.chat||!msg.text)return;
 const chatId=msg.chat.id, textValue=msg.text.trim();
 if(textValue==="/start"||textValue==="/magazin"||textValue.toLowerCase()==="magazin"){
  await telegramCall("sendMessage",{chat_id:chatId,text:"Assalomu alaykum! 🛍 ULUGBEK MARKET’ga xush kelibsiz. Magazin tugmasini bosing — mahsulotlarni ko‘ring va buyurtma bering.",reply_markup:{keyboard:[[{text:"🛒 Magazin",web_app:{url:TELEGRAM_WEBAPP_URL}}]],resize_keyboard:true,is_persistent:true}});
 }else if(textValue==="/help"){
  await telegramCall("sendMessage",{chat_id:chatId,text:"🛒 Magazin — onlayn do‘konni ochadi. /start yoki /magazin buyrug‘ini yuboring."});
 }
}
async function telegramPollingLoop(){
 if(!TELEGRAM_BOT_TOKEN||telegramPolling)return;
 telegramPolling=true;
 console.log("Telegram bot polling enabled; token configured.");
 while(telegramPolling){
  try{
   const updates=await telegramCall("getUpdates",{offset:telegramOffset,timeout:25,allowed_updates:["message"]});
   for(const update of updates){
    telegramOffset=update.update_id+1;
    try{await handleTelegramUpdate(update);}catch(e){console.error("Telegram update handling failed:",e.message);}
   }
  }catch(e){console.error("Telegram polling error:",e.message);await new Promise(resolve=>setTimeout(resolve,5000));}
 }
}

const server=http.createServer(async(req,res)=>{try{if(req.method==="GET"&&!req.url.startsWith("/api/")&&new URL(req.url,"http://localhost").pathname!=="/health"){const pathname=new URL(req.url,"http://localhost").pathname;const f=pathname==="/" ? html : path.join(__dirname,decodeURIComponent(pathname).replace(/^\/+/, ""));if(!f.startsWith(__dirname))return send(res,403,{ok:false});if(!fs.existsSync(f)||!fs.statSync(f).isFile())return send(res,404,{ok:false});res.writeHead(200,{"Content-Type":mime[path.extname(f)]||"application/octet-stream","X-Content-Type-Options":"nosniff"});return fs.createReadStream(f).pipe(res);}await route(req,res);}catch(e){console.error(e);if(!res.headersSent)send(res,500,{ok:false,error:"Server xatosi. Keyinroq qayta urinib ko‘ring."});}});
init().then(()=>server.listen(PORT,"0.0.0.0",()=>{console.log("ULUGBEK ONLAYN MAGAZIN listening on "+PORT);if(TELEGRAM_BOT_TOKEN)telegramPollingLoop();else console.log("Telegram bot disabled: TELEGRAM_BOT_TOKEN is not configured.");})).catch(e=>{console.error("Database initialization failed:",e.message);process.exit(1);});
