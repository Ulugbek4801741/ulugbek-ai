"use strict";
const crypto=require("node:crypto");
const {Pool}=require("pg");
const pool=(process.env.TRANSPORT_DATABASE_URL||process.env.DATABASE_URL)?new Pool({connectionString:process.env.TRANSPORT_DATABASE_URL||process.env.DATABASE_URL,ssl:process.env.TRANSPORT_DATABASE_SSL==="require"?{rejectUnauthorized:true}:process.env.DATABASE_SSL==="require"?{rejectUnauthorized:false}:false,max:2,connectionTimeoutMillis:5000}):null;
const hash=v=>crypto.createHash("sha256").update(String(v)).digest("hex");
async function isVerified(phone,token){
 phone=String(phone||"").replace(/[^0-9]/g,"");if(phone.startsWith("0"))phone="998"+phone;
 if(!pool||!phone||!token||token.length<32)return false;
 try{
  const r=await pool.query("SELECT 1 FROM ulugbek_phone_verifications WHERE phone=$1 AND token_hash=$2 AND expires_at>NOW() LIMIT 1",[phone,hash(token)]);
  return r.rowCount===1;
 }catch(_){return false}
}
module.exports={pool,hash,isVerified};
