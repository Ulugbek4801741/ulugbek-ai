"use strict";
const express = require("express");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const rateLimit = require("express-rate-limit");
const { Pool } = require("pg");
const rules = require("./taxi-platform-rules");

const router = express.Router();
const root = path.resolve(process.env.ULUGBEK_DATA_DIR || path.join(__dirname, "..", "data"), "taxi-platform");
const file = path.join(root, "records.json");
const transportDatabaseUrl = process.env.TRANSPORT_DATABASE_URL || process.env.DATABASE_URL;
const pool = transportDatabaseUrl ? new Pool({
  connectionString: require("./postgres-connection").normalizePostgresConnectionString(transportDatabaseUrl),
  ssl: process.env.TRANSPORT_DATABASE_SSL === "require" ? { rejectUnauthorized: true } : process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: false } : false,
  max: 2, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000
}) : null;
let schemaReady = null;
let legacyMigration = null;
const legacyPool = process.env.DATABASE_URL && process.env.DATABASE_URL !== transportDatabaseUrl ? new Pool({connectionString:require("./postgres-connection").normalizePostgresConnectionString(process.env.DATABASE_URL),ssl:process.env.DATABASE_SSL==="require"?{rejectUnauthorized:false}:false,max:1,connectionTimeoutMillis:4000}) : null;
let writeQueue = Promise.resolve();
let adminGuard = null;
router.setAdminGuard = guard => { adminGuard = typeof guard === "function" ? guard : null; };
const REQUIRED_DRIVER_DOCUMENTS = ["driver_license", "vehicle_registration", "transport_license"];
const documentMime = new Set(["image/jpeg", "image/png", "application/pdf"]);
function validDocumentBytes(mime, bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) return false;
  if (mime === "application/pdf") return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
  if (mime === "image/jpeg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  return false;
}
const createLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false });
const gpsLimit = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false });
const tokenFrom = req => {
  const value = String(req.get("authorization") || "");
  return value.startsWith("Bearer ") ? value.slice(7).trim() : "";
};
const hash = value => crypto.createHash("sha256").update(String(value)).digest("hex");
const sameHash = (a, b) => {
  if (!a || !b) return false;
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const fail = (res, status, error) => res.status(status).json({ ok: false, error });
async function ensureSchema() {
  if (!pool) return;
  if (!schemaReady) schemaReady = pool.query([
    "CREATE TABLE IF NOT EXISTS ulugbek_taxi_records (kind TEXT NOT NULL, record_id TEXT NOT NULL, position BIGINT NOT NULL DEFAULT 0, payload JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(kind, record_id))",
    "CREATE INDEX IF NOT EXISTS ulugbek_taxi_records_order_idx ON ulugbek_taxi_records(kind, position)",
    "CREATE TABLE IF NOT EXISTS ulugbek_taxi_driver_documents (driver_id TEXT NOT NULL, document_type TEXT NOT NULL, mime_type TEXT NOT NULL, file_name TEXT NOT NULL, file_data BYTEA NOT NULL, review_status TEXT NOT NULL DEFAULT 'pending', review_note TEXT NOT NULL DEFAULT '', uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), reviewed_at TIMESTAMPTZ, PRIMARY KEY(driver_id, document_type))"
  ].join(";")).catch(error => { schemaReady = null; throw error; });
  await schemaReady;
  if (legacyPool && !legacyMigration) legacyMigration = (async () => { try { const oldRows = await legacyPool.query("SELECT kind,record_id,position,payload FROM ulugbek_taxi_records ORDER BY kind,position"); if (oldRows.rowCount) { const client = await pool.connect(); try { await client.query("BEGIN"); for (const row of oldRows.rows) await client.query("INSERT INTO ulugbek_taxi_records(kind,record_id,position,payload) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(kind,record_id) DO NOTHING",[row.kind,row.record_id,row.position,JSON.stringify(row.payload)]); await client.query("COMMIT"); } catch(e) { await client.query("ROLLBACK").catch(()=>{}); throw e; } finally { client.release(); } } } catch(e) { console.warn("Taxi legacy DB migration deferred:",e.message); } })();
  if (legacyMigration) await legacyMigration;
}
async function readDisk() {
  try { const value = JSON.parse(await fs.readFile(file, "utf8")); return Array.isArray(value) ? value : []; }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
}
async function list(kind) {
  let rows;
  if (!pool) rows = (await readDisk()).filter(item => item.kind === kind).map(item => item.payload);
  else {
    await ensureSchema();
    const result = await pool.query("SELECT payload FROM ulugbek_taxi_records WHERE kind=$1 ORDER BY position, record_id", [kind]);
    rows = result.rows.map(row => row.payload);
  }
  const contactField = kind === "drivers" ? "phone" : kind === "rides" ? "passengerPhone" : null;
  if (contactField && rows.some(item => Object.prototype.hasOwnProperty.call(item, contactField))) {
    await mutate(kind, storedRows => { for (const item of storedRows) delete item[contactField]; });
    for (const item of rows) delete item[contactField];
  }
  return rows;
}
function mutate(kind, fn) {
  const operation = writeQueue.then(async () => {
    if (!pool) {
      await fs.mkdir(root, { recursive: true });
      const all = await readDisk();
      const rows = all.filter(item => item.kind === kind).map(item => item.payload);
      const result = await fn(rows);
      const keep = all.filter(item => item.kind !== kind);
      rows.forEach((payload, position) => keep.push({ kind, id: payload.id, position, payload }));
      const temp = file + "." + crypto.randomUUID() + ".tmp";
      await fs.writeFile(temp, JSON.stringify(keep), { encoding: "utf8", mode: 0o600 });
      await fs.rename(temp, file);
      return result;
    }
    await ensureSchema();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["ulugbek-taxi-" + kind]);
      const selected = await client.query("SELECT payload FROM ulugbek_taxi_records WHERE kind=$1 ORDER BY position, record_id", [kind]);
      const rows = selected.rows.map(row => row.payload);
      const result = await fn(rows);
      await client.query("DELETE FROM ulugbek_taxi_records WHERE kind=$1", [kind]);
      for (let i = 0; i < rows.length; i++) {
        const item = rows[i];
        await client.query("INSERT INTO ulugbek_taxi_records(kind,record_id,position,payload,updated_at) VALUES($1,$2,$3,$4::jsonb,NOW())", [kind, String(item.id), i, JSON.stringify(item)]);
      }
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally { client.release(); }
  });
  writeQueue = operation.catch(() => {});
  return operation;
}
async function driverByToken(token) {
  if (!token || token.length < 32) return null;
  const tokenHash = hash(token);
  return (await list("drivers")).find(item => sameHash(item.tokenHash, tokenHash) || (Array.isArray(item.tokenHashes) && item.tokenHashes.some(value => sameHash(value, tokenHash)))) || null;
}
async function rideAccess(rideId, token) {
  if (!token || token.length < 32) return null;
  const ride = (await list("rides")).find(item => item.id === rideId);
  if (!ride) return null;
  if (sameHash(ride.passengerTokenHash, hash(token))) return { ride, role: "passenger" };
  const driver = await driverByToken(token);
  if (driver && ride.driverId === driver.id) return { ride, role: "driver", driver };
  return null;
}
function safeRide(ride, includeLiveLocation = false) {
  return {
    id: ride.id, city: ride.city, pickup: ride.pickup, destination: ride.destination,
    carClass: ride.carClass, offeredFare: ride.offeredFare, agreedFare: ride.agreedFare || null,
    scheduledAt: ride.scheduledAt || null, pickupLocation: includeLiveLocation ? (ride.pickupLocation || null) : null, status: ride.status, pinVerified: ride.pinVerified === true, rating: ride.rating || null, createdAt: ride.createdAt,
    passengerName: ride.passengerName,
    driver: ride.driver ? (includeLiveLocation ? { ...rules.publicDriver(ride.driver), plate: ride.driver.plate } : rules.publicDriver(ride.driver)) : null,
    ...(includeLiveLocation && ride.lastLocation ? { liveLocation: ride.lastLocation } : {}),
    offers: (ride.offers || []).map(item => ({
      id: item.id, amount: item.amount, note: item.note, createdAt: item.createdAt,
      driver: item.driver ? rules.publicDriver(item.driver) : null
    }))
  };
}
router.get("/status", async (_req, res) => {
  let connected = false;
  if (pool) { try { await pool.query("SELECT 1"); connected = true; } catch (_) {} }
  res.set("Cache-Control", "no-store").json({
    ok: true, service: "ulugbek-taxi-platform", version: "0.1.0",
    storage: pool ? "postgresql-jsonb" : "server-json",
    databaseConfigured: Boolean(pool), databaseConnected: connected,
    persistence: pool ? "postgresql" : "local-filesystem-may-reset-on-redeploy",
    dispatch: "driver-offers-and-passenger-selection",
    liveGps: "driver-browser-geolocation-5s-polling", payments: "cash-direct-to-driver",
    driverIdentityVerification: "manual-private-document-review-required",
    smsVerification: "not-used-phone-number-removed"
  });
});
router.get("/drivers", async (req, res) => {
  try {
    const city = rules.clean(req.query.city, 80).toLocaleLowerCase("uz");
    const drivers = (await list("drivers")).filter(item => item.available && (!city || item.city.toLocaleLowerCase("uz") === city));
    res.set("Cache-Control", "no-store").json({ ok: true, drivers: drivers.map(rules.publicDriver) });
  } catch (_) { fail(res, 503, "Haydovchilar ro‘yxatini yuklab bo‘lmadi."); }
});
router.post("/drivers/register", createLimit, async (req, res) => {
  const body = req.body || {};
  const name = rules.clean(body.name, 80);
  const city = rules.clean(body.city, 80);
  const car = rules.clean(body.car, 100);
  const plate = rules.clean(body.plate, 20).toUpperCase();
  const licenseCard = rules.clean(body.licenseCard, 50);
  const carClass = ["economy", "comfort", "business", "minivan"].includes(body.carClass) ? body.carClass : "economy";
  if (name.length < 2 || city.length < 2 || car.length < 2 || plate.length < 4 || licenseCard.length < 4) {
    return fail(res, 400, "Ism, shahar, avtomobil, davlat raqami va litsenziya kartasi ma’lumotini to‘liq kiriting.");
  }
  if (body.selfEmployed !== true || body.confirmLegal !== true) {
    return fail(res, 400, "Haydovchi sifatida ulanish uchun o‘zini o‘zi band qilish va amaldagi litsenziya kartasi borligini tasdiqlash zarur.");
  }
  try {
    const existing = await list("drivers");
    if (existing.some(item => String(item.plate || "").toUpperCase() === plate)) {
      return fail(res, 409, "Bu avtomobil davlat raqami avval ro‘yxatdan o‘tgan.");
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const driver = {
      id: crypto.randomUUID(), name, city, car, plate, licenseCard, carClass,
      selfEmployed: true, confirmLegal: true, available: false,
      verificationStatus: "documents-required", documentsSubmittedAt: null, tokenHash: hash(token), tokenHashes: [hash(token)],
      rating: 5, completedRides: 0, createdAt: new Date().toISOString()
    };
    await mutate("drivers", rows => { rows.unshift(driver); });
    res.status(201).json({ ok: true, driver: rules.publicDriver(driver), token, warning: "Profil yaratildi. Haydovchi hujjatlarini yuklang; administrator tekshirib tasdiqlamaguncha onlayn bo‘la olmaysiz." });
  } catch (_) { fail(res, 503, "Haydovchi profilini saqlab bo‘lmadi."); }
});
router.get("/driver/me", async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver) return fail(res, 401, "Haydovchi kaliti topilmadi. Qayta ro‘yxatdan o‘ting.");
  let documents = [];
  if (pool) { try { await ensureSchema(); const q = await pool.query("SELECT document_type, review_status, review_note, uploaded_at, reviewed_at FROM ulugbek_taxi_driver_documents WHERE driver_id=$1 ORDER BY document_type", [driver.id]); documents = q.rows; } catch (_) {} }
  res.set("Cache-Control", "no-store").json({ ok: true, driver: { ...rules.publicDriver(driver), plate: driver.plate }, documents, requiredDocuments: REQUIRED_DRIVER_DOCUMENTS, canGoOnline: driver.verificationStatus === "approved" && REQUIRED_DRIVER_DOCUMENTS.every(type => documents.some(doc => doc.document_type === type && doc.review_status === "approved")) });
});
router.post("/drivers/:id/documents", async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver || driver.id !== req.params.id) return fail(res, 403, "Hujjat yuklash uchun o‘z haydovchi profilingizga kiring.");
  if (!pool) return fail(res, 503, "Hujjatlarni xavfsiz saqlash uchun PostgreSQL ulanmagan.");
  const documents = Array.isArray(req.body?.documents) ? req.body.documents : [];
  if (!documents.length || documents.length > REQUIRED_DRIVER_DOCUMENTS.length) return fail(res, 400, "Uch turdagi haydovchi hujjatini yuboring.");
  const prepared = [];
  for (const item of documents) {
    const type = String(item?.type || "");
    const mime = String(item?.mimeType || "").toLowerCase();
    const fileName = rules.clean(item?.fileName, 120).replace(/[^a-zA-Z0-9._-]/g, "_") || (type + ".bin");
    const encoded = String(item?.dataBase64 || "").replace(/^data:[^;]+;base64,/, "");
    if (!REQUIRED_DRIVER_DOCUMENTS.includes(type) || !documentMime.has(mime) || !encoded || encoded.length > 2_800_000) return fail(res, 400, "Hujjat turi yoki fayl hajmi noto‘g‘ri. JPG, PNG yoki PDF (2 MB gacha) yuboring.");
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length > 2 * 1024 * 1024 || !validDocumentBytes(mime, bytes)) return fail(res, 400, "Fayl turi mazmuniga mos emas yoki 4 MB dan katta.");
    prepared.push({ type, mime, fileName, bytes });
  }
  if (new Set(prepared.map(item => item.type)).size !== prepared.length) return fail(res, 400, "Bir hujjat turini ikki marta yubormang.");
  try {
    await ensureSchema();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const item of prepared) await client.query("INSERT INTO ulugbek_taxi_driver_documents(driver_id,document_type,mime_type,file_name,file_data,review_status,review_note,uploaded_at,reviewed_at) VALUES($1,$2,$3,$4,$5,'pending','',NOW(),NULL) ON CONFLICT(driver_id,document_type) DO UPDATE SET mime_type=EXCLUDED.mime_type,file_name=EXCLUDED.file_name,file_data=EXCLUDED.file_data,review_status='pending',review_note='',uploaded_at=NOW(),reviewed_at=NULL", [driver.id, item.type, item.mime, item.fileName, item.bytes]);
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
    finally { client.release(); }
    await mutate("drivers", rows => { const current = rows.find(item => item.id === driver.id); if (current) { current.verificationStatus = "documents-pending-review"; current.documentsSubmittedAt = new Date().toISOString(); current.available = false; } });
    res.status(201).json({ ok: true, submitted: prepared.map(item => item.type), verificationStatus: "documents-pending-review", message: "Hujjatlar maxfiy saqlandi. Administrator tekshiruvini kuting." });
  } catch (error) { console.error("Taxi driver document upload failed:", error.message); fail(res, 503, "Hujjatlarni xavfsiz saqlab bo‘lmadi."); }
});
router.post("/driver/availability", async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver) return fail(res, 401, "Haydovchi kaliti noto‘g‘ri.");
  const available = req.body?.available === true;
  if (available) {
    if (!pool) return fail(res, 503, "Haydovchi hujjatlarini tekshirish uchun doimiy ma’lumotlar bazasi talab qilinadi.");
    try {
      await ensureSchema();
      const q = await pool.query("SELECT document_type FROM ulugbek_taxi_driver_documents WHERE driver_id=$1 AND review_status='approved'", [driver.id]);
      if (driver.verificationStatus !== "approved" || !REQUIRED_DRIVER_DOCUMENTS.every(type => q.rows.some(row => row.document_type === type))) return fail(res, 403, "Haydovchi hali tasdiqlanmagan. Uchta hujjat administrator tomonidan tasdiqlanishi kerak.");
    } catch (_) { return fail(res, 503, "Hujjatlar tekshiruv holatini aniqlab bo‘lmadi."); }
  }
  try {
    await mutate("drivers", rows => {
      const current = rows.find(item => item.id === driver.id);
      if (!current) throw new Error("DRIVER_NOT_FOUND");
      current.available = available;
      current.updatedAt = new Date().toISOString();
    });
    res.json({ ok: true, available });
  } catch (_) { fail(res, 503, "Holatni yangilab bo‘lmadi."); }
});
router.get("/driver/rides", async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver) return fail(res, 401, "Haydovchi kaliti noto‘g‘ri.");
  try {
    const rides = (await list("rides")).filter(ride =>
      (ride.status === "searching" && driver.available && ride.city.toLocaleLowerCase("uz") === driver.city.toLocaleLowerCase("uz")) ||
      (ride.driverId === driver.id && !["completed", "cancelled"].includes(ride.status))
    );
    res.set("Cache-Control", "no-store").json({ ok: true, rides: rides.map(ride => { const item = safeRide(ride); if (ride.status === "searching") { item.passengerName = "Yo‘lovchi"; item.pickup = ride.city + " — aniq manzil safar tanlangandan keyin ko‘rsatiladi"; item.destination = "Tanlangan haydovchiga ko‘rsatiladi"; } return item; }) });
  } catch (_) { fail(res, 503, "Buyurtmalarni yuklab bo‘lmadi."); }
});
router.post("/rides", createLimit, async (req, res) => {
  const checked = rules.validateRide(req.body);
  if (checked.errors.length) return fail(res, 400, checked.errors.join(" "));
  try {
    const token = crypto.randomBytes(32).toString("base64url");
    const ride = {
      id: crypto.randomUUID(), ...checked.ride, status: "searching",
      passengerTokenHash: hash(token), driverId: null, driver: null, agreedFare: null,
      pinVerified: false, pinAttempts: 0, messages: [], rating: null, offers: [], createdAt: new Date().toISOString()
    };
    const ridePin = String(crypto.randomInt(1000, 10000)); ride.pinHash = hash(ridePin);
    await mutate("rides", rows => { rows.unshift(ride); });
    res.status(201).json({ ok: true, ride: safeRide(ride), token, pin: ridePin });
  } catch (_) { fail(res, 503, "Safar buyurtmasini saqlab bo‘lmadi."); }
});
router.get("/rides/:id", async (req, res) => {
  const access = await rideAccess(req.params.id, tokenFrom(req));
  if (!access) return fail(res, 404, "Safar topilmadi yoki kirish kaliti noto‘g‘ri.");
  res.set("Cache-Control", "no-store").json({ ok: true, ride: safeRide(access.ride, true), role: access.role });
});
router.post("/rides/:id/offers", async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver) return fail(res, 401, "Avval haydovchi kabinetiga kiring.");
  const amount = Number(req.body?.amount);
  if (!driver.available) return fail(res, 409, "Narx taklif qilish uchun avval onlayn holatga o‘ting.");
  if (!rules.validFare(amount)) return fail(res, 400, "Taklif narxi 1 000–5 000 000 so‘m oralig‘ida bo‘lsin.");
  try {
    let error = "";
    await mutate("rides", rows => {
      const ride = rows.find(item => item.id === req.params.id);
      if (!ride) { error = "Safar topilmadi."; return; }
      if (ride.status !== "searching" || ride.city.toLocaleLowerCase("uz") !== driver.city.toLocaleLowerCase("uz")) { error = "Bu safarga taklif yuborib bo‘lmaydi."; return; }
      if (ride.offers.some(item => item.driverId === driver.id)) { error = "Bu safarga taklif yuborgansiz."; return; }
      ride.offers.push({ id: crypto.randomUUID(), driverId: driver.id, amount, note: rules.clean(req.body?.note, 120), driver: { ...rules.publicDriver(driver), plate: driver.plate }, createdAt: new Date().toISOString() });
    });
    if (error) return fail(res, 409, error);
    res.status(201).json({ ok: true });
  } catch (_) { fail(res, 503, "Taklif yuborilmadi."); }
});
router.post("/rides/:id/offers/:offerId/accept", async (req, res) => {
  const access = await rideAccess(req.params.id, tokenFrom(req));
  if (!access || access.role !== "passenger") return fail(res, 404, "Safar yoki yo‘lovchi kaliti topilmadi.");
  let selected = null, error = "";
  try {
    await mutate("rides", rows => {
      const ride = rows.find(item => item.id === req.params.id);
      if (!ride || ride.status !== "searching") { error = "Safar endi taklif qabul qilmaydi."; return; }
      const offer = ride.offers.find(item => item.id === req.params.offerId);
      if (!offer) { error = "Taklif topilmadi."; return; }
      ride.driverId = offer.driverId;
      ride.driver = offer.driver;
      ride.agreedFare = offer.amount;
      ride.status = "accepted";
      ride.acceptedAt = new Date().toISOString();
      selected = ride;
    });
    if (error) return fail(res, 409, error);
    let driverAvailable = false;
    await mutate("drivers", rows => {
      const driver = rows.find(item => item.id === selected.driverId);
      if (driver && driver.available) { driver.available = false; driverAvailable = true; }
    });
    if (!driverAvailable) {
      await mutate("rides", rows => { const ride = rows.find(item => item.id === req.params.id); if (ride && ride.driverId === selected.driverId) { ride.status = "searching"; ride.driverId = null; ride.driver = null; ride.agreedFare = null; } });
      return fail(res, 409, "Haydovchi hozir oflayn. Boshqa taklifni tanlang.");
    }
    res.json({ ok: true, ride: safeRide(selected, true) });
  } catch (_) { fail(res, 503, "Taklifni qabul qilib bo‘lmadi."); }
});

router.get("/rides/:id/messages",async(req,res)=>{const a=await rideAccess(req.params.id,tokenFrom(req));if(!a)return fail(res,404,"Chatga kirish ruxsati topilmadi.");res.set("Cache-Control","no-store").json({ok:true,messages:(a.ride.messages||[]).slice(-100)});});
router.post("/rides/:id/messages",createLimit,async(req,res)=>{const a=await rideAccess(req.params.id,tokenFrom(req));if(!a)return fail(res,404,"Chatga kirish ruxsati topilmadi.");if(["completed","cancelled"].includes(a.ride.status))return fail(res,409,"Safar yakunlangan; chat yopilgan.");const message=rules.clean(req.body?.message,1000);if(!message)return fail(res,400,"Xabar matnini kiriting.");const item={id:crypto.randomUUID(),role:a.role,message,createdAt:new Date().toISOString()};try{await mutate("rides",rows=>{const ride=rows.find(x=>x.id===req.params.id);if(!ride||["completed","cancelled"].includes(ride.status))throw Error("CHAT_CLOSED");ride.messages=Array.isArray(ride.messages)?ride.messages:[];ride.messages.push(item);ride.messages=ride.messages.slice(-100);});res.status(201).json({ok:true,message:item});}catch(e){fail(res,e.message==="CHAT_CLOSED"?409:503,"Xabarni saqlab bo‘lmadi.");}});
router.post("/rides/:id/verify-pin",createLimit,async(req,res)=>{const d=await driverByToken(tokenFrom(req));if(!d)return fail(res,401,"Haydovchi sessiyasi talab qilinadi.");const pin=String(req.body?.pin||"").trim();if(!/^\d{4}$/.test(pin))return fail(res,400,"4 xonali PIN-kodni kiriting.");let result="NOT_FOUND";try{await mutate("rides",rows=>{const r=rows.find(x=>x.id===req.params.id);if(!r||r.driverId!==d.id)return;if(r.status!=="arrived"){result="WRONG_STATUS";return;}if(Number(r.pinAttempts||0)>=5){result="LOCKED";return;}if(!sameHash(r.pinHash,hash(pin))){r.pinAttempts=Number(r.pinAttempts||0)+1;result="INVALID";return;}r.pinVerified=true;r.pinVerifiedAt=new Date().toISOString();result="OK";});if(result==="OK")return res.json({ok:true,verified:true});if(result==="INVALID")return fail(res,400,"PIN-kod noto‘g‘ri.");if(result==="LOCKED")return fail(res,429,"PIN tekshiruvi bloklandi.");if(result==="WRONG_STATUS")return fail(res,409,"PIN faqat haydovchi yetib kelganidan keyin tekshiriladi.");return fail(res,404,"Faol safar topilmadi.");}catch(_){fail(res,503,"PIN-kodni tekshirib bo‘lmadi.");}});
router.post("/rides/:id/rating",async(req,res)=>{const a=await rideAccess(req.params.id,tokenFrom(req));if(!a||a.role!=="passenger")return fail(res,404,"Yo‘lovchi sessiyasi talab qilinadi.");const score=Number(req.body?.score);if(!Number.isInteger(score)||score<1||score>5)return fail(res,400,"Baho 1 dan 5 yulduzgacha bo‘lishi kerak.");if(a.ride.status!=="completed"||!a.ride.driverId)return fail(res,409,"Faqat yakunlangan safarni baholash mumkin.");if(a.ride.rating)return fail(res,409,"Bu safar avval baholangan.");try{await mutate("rides",rows=>{const r=rows.find(x=>x.id===req.params.id);if(!r||r.rating)throw Error("ALREADY_RATED");r.rating={score,createdAt:new Date().toISOString()};});await mutate("drivers",rows=>{const d=rows.find(x=>x.id===a.ride.driverId);if(d){const n=Number(d.ratingCount||0),avg=Number(d.rating||5);d.rating=Number(((avg*n+score)/(n+1)).toFixed(2));d.ratingCount=n+1;}});res.json({ok:true,rating:score});}catch(e){fail(res,e.message==="ALREADY_RATED"?409:503,"Bahoni saqlab bo‘lmadi.");}});
router.post("/driver/location", gpsLimit, async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver) return fail(res, 401, "Haydovchi kaliti noto‘g‘ri.");
  const rideId = rules.clean(req.body?.rideId, 64);
  const lat = Number(req.body?.lat), lng = Number(req.body?.lng);
  const accuracy = Number(req.body?.accuracy);
  const heading = req.body?.heading == null ? null : Number(req.body.heading);
  const speed = req.body?.speed == null ? null : Number(req.body.speed);
  if (!rideId || !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180 ||
      !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 200 ||
      (heading !== null && (!Number.isFinite(heading) || heading < 0 || heading > 360)) ||
      (speed !== null && (!Number.isFinite(speed) || speed < 0 || speed > 100))) {
    return fail(res, 400, "GPS koordinatalari yoki aniqlik qiymati noto‘g‘ri.");
  }
  let error = "", updatedAt = null;
  try {
    await mutate("rides", rows => {
      const ride = rows.find(item => item.id === rideId);
      if (!ride || ride.driverId !== driver.id) { error = "Bu safar sizga biriktirilmagan."; return; }
      if (!["accepted", "arrived", "in_progress"].includes(ride.status)) { error = "GPS faqat faol safar davomida yuboriladi."; return; }
      updatedAt = new Date().toISOString();
      ride.lastLocation = { lat, lng, accuracy: Math.round(accuracy), heading, speed, updatedAt };
    });
    if (error) return fail(res, 409, error);
    res.set("Cache-Control", "no-store").json({ ok: true, updatedAt });
  } catch (_) { fail(res, 503, "GPS joylashuvini saqlab bo‘lmadi."); }
});
router.post("/driver/location/stop", gpsLimit, async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver) return fail(res, 401, "Haydovchi kaliti noto‘g‘ri.");
  const rideId = rules.clean(req.body?.rideId, 64);
  let error = "";
  try {
    await mutate("rides", rows => {
      const ride = rows.find(item => item.id === rideId);
      if (!ride || ride.driverId !== driver.id) { error = "Bu safar sizga biriktirilmagan."; return; }
      delete ride.lastLocation;
    });
    if (error) return fail(res, 409, error);
    res.set("Cache-Control", "no-store").json({ ok: true, sharing: false });
  } catch (_) { fail(res, 503, "GPS kuzatuvini to‘xtatib bo‘lmadi."); }
});
router.get("/rides/:id/location", async (req, res) => {
  const access = await rideAccess(req.params.id, tokenFrom(req));
  if (!access) return fail(res, 404, "Safar topilmadi yoki kirish kaliti noto‘g‘ri.");
  const ride = access.ride;
  if (!["accepted", "arrived", "in_progress"].includes(ride.status)) {
    return res.set("Cache-Control", "no-store").json({ ok: true, location: null, tracking: false });
  }
  const location = ride.lastLocation || null;
  const ageMs = location ? Date.now() - Date.parse(location.updatedAt) : Infinity;
  const fresh = Boolean(location && Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= 60000);
  res.set("Cache-Control", "no-store").json({
    ok: true, tracking: fresh, location: fresh ? location : null,
    lastSeenAt: location?.updatedAt || null,
    stale: Boolean(location && !fresh)
  });
});
router.post("/rides/:id/status", async (req, res) => {
  const driver = await driverByToken(tokenFrom(req));
  if (!driver) return fail(res, 401, "Haydovchi kaliti noto‘g‘ri.");
  const next = rules.clean(req.body?.status, 30);
  let updated = null, error = "";
  try {
    await mutate("rides", rows => {
      const ride = rows.find(item => item.id === req.params.id);
      if (!ride || ride.driverId !== driver.id) { error = "Bu safar sizga biriktirilmagan."; return; }
      if (!rules.canTransition(ride.status, next)) { error = "Safar holatini bu tartibda o‘zgartirib bo‘lmaydi."; return; }
      if (next === "in_progress" && ride.pinVerified !== true) { error = "Safar boshlanishi uchun yo‘lovchining 4 xonali PIN-kodini tekshiring."; return; }
      ride.status = next;
      ride.updatedAt = new Date().toISOString();
      if (next === "completed" || next === "cancelled") delete ride.lastLocation;
      updated = ride;
    });
    if (error) return fail(res, 409, error);
    if (next === "completed" || next === "cancelled") await mutate("drivers", rows => { const d = rows.find(item => item.id === driver.id); if (d) { d.available = false; if (next === "completed") d.completedRides = Number(d.completedRides || 0) + 1; } });
    res.json({ ok: true, ride: safeRide(updated) });
  } catch (_) { fail(res, 503, "Safar holatini yangilab bo‘lmadi."); }
});
router.post("/rides/:id/cancel", async (req, res) => {
  const access = await rideAccess(req.params.id, tokenFrom(req));
  if (!access || access.role !== "passenger") return fail(res, 404, "Safar yoki yo‘lovchi kaliti topilmadi.");
  if (!["searching", "accepted"].includes(access.ride.status)) return fail(res, 409, "Boshlangan safarni bu oynadan bekor qilib bo‘lmaydi.");
  try {
    await mutate("rides", rows => { const ride = rows.find(item => item.id === req.params.id); if (ride) { ride.status = "cancelled"; ride.updatedAt = new Date().toISOString(); delete ride.lastLocation; } });
    if (access.ride.driverId) await mutate("drivers", rows => { const d = rows.find(item => item.id === access.ride.driverId); if (d) d.available = false; });
    res.json({ ok: true });
  } catch (_) { fail(res, 503, "Safarni bekor qilib bo‘lmadi."); }
});

router.get("/admin/drivers/pending", (req, res, next) => adminGuard ? adminGuard(req, res, next) : fail(res, 503, "Administrator tekshiruv xizmati sozlanmagan."), async (_req, res) => {
  if (!pool) return fail(res, 503, "PostgreSQL ulanmagan.");
  try {
    await ensureSchema();
    const drivers = (await list("drivers")).filter(driver => driver.verificationStatus !== "approved");
    const result = [];
    for (const driver of drivers) {
      const docs = await pool.query("SELECT document_type, mime_type, file_name, review_status, review_note, uploaded_at, reviewed_at FROM ulugbek_taxi_driver_documents WHERE driver_id=$1 ORDER BY document_type", [driver.id]);
      result.push({ driver: rules.publicDriver(driver), documents: docs.rows, missingDocuments: REQUIRED_DRIVER_DOCUMENTS.filter(type => !docs.rows.some(doc => doc.document_type === type)) });
    }
    res.set("Cache-Control", "no-store").json({ ok: true, drivers: result });
  } catch (_) { fail(res, 503, "Tekshiruv ro‘yxatini yuklab bo‘lmadi."); }
});
router.get("/admin/drivers/:id/documents/:type", (req, res, next) => adminGuard ? adminGuard(req, res, next) : fail(res, 503, "Administrator tekshiruv xizmati sozlanmagan."), async (req, res) => {
  if (!pool || !REQUIRED_DRIVER_DOCUMENTS.includes(req.params.type)) return fail(res, 404, "Hujjat topilmadi.");
  try {
    await ensureSchema();
    const q = await pool.query("SELECT mime_type, file_name, file_data FROM ulugbek_taxi_driver_documents WHERE driver_id=$1 AND document_type=$2", [req.params.id, req.params.type]);
    if (!q.rowCount) return fail(res, 404, "Hujjat topilmadi.");
    res.set("Cache-Control", "no-store");
    res.set("Content-Type", q.rows[0].mime_type);
    res.set("Content-Disposition", "inline; filename*=UTF-8''" + encodeURIComponent(q.rows[0].file_name));
    res.set("X-Content-Type-Options", "nosniff");
    res.send(q.rows[0].file_data);
  } catch (_) { fail(res, 503, "Hujjatni ochib bo‘lmadi."); }
});
router.post("/admin/drivers/:id/documents/:type/review", (req, res, next) => adminGuard ? adminGuard(req, res, next) : fail(res, 503, "Administrator tekshiruv xizmati sozlanmagan."), async (req, res) => {
  if (!pool || !REQUIRED_DRIVER_DOCUMENTS.includes(req.params.type)) return fail(res, 404, "Hujjat turi topilmadi.");
  const decision = String(req.body?.decision || "");
  if (!["approved", "rejected"].includes(decision)) return fail(res, 400, "Qaror approved yoki rejected bo‘lishi kerak.");
  try {
    await ensureSchema();
    const note = rules.clean(req.body?.note, 300);
    const updated = await pool.query("UPDATE ulugbek_taxi_driver_documents SET review_status=$3,review_note=$4,reviewed_at=NOW() WHERE driver_id=$1 AND document_type=$2 RETURNING driver_id", [req.params.id, req.params.type, decision, note]);
    if (!updated.rowCount) return fail(res, 404, "Hujjat topilmadi.");
    const docs = await pool.query("SELECT document_type,review_status FROM ulugbek_taxi_driver_documents WHERE driver_id=$1", [req.params.id]);
    const rejected = docs.rows.some(doc => doc.review_status === "rejected");
    const allApproved = REQUIRED_DRIVER_DOCUMENTS.every(type => docs.rows.some(doc => doc.document_type === type && doc.review_status === "approved"));
    const verificationStatus = rejected ? "documents-rejected" : allApproved ? "approved" : "documents-pending-review";
    await mutate("drivers", rows => { const driver = rows.find(item => item.id === req.params.id); if (driver) { driver.verificationStatus = verificationStatus; if (verificationStatus !== "approved") driver.available = false; driver.reviewedAt = new Date().toISOString(); } });
    res.set("Cache-Control", "no-store").json({ ok: true, verificationStatus, canGoOnline: allApproved && !rejected });
  } catch (_) { fail(res, 503, "Hujjat tekshiruv qarorini saqlab bo‘lmadi."); }
});


router.authorizePrivateCall = async (contextId, token) => {
  const access = await rideAccess(contextId, token);
  if (!access || !access.ride.driverId || !["accepted", "arrived", "in_progress"].includes(access.ride.status)) return null;
  const passengerId = "passenger:" + access.ride.passengerTokenHash;
  const driverId = "driver:" + access.ride.driverId;
  return access.role === "passenger"
    ? { userId: passengerId, role: "Yo‘lovchi", peerUserId: driverId, peerRole: "Haydovchi" }
    : { userId: driverId, role: "Haydovchi", peerUserId: passengerId, peerRole: "Yo‘lovchi" };
};

router.initializeStorage = async () => { if (pool) await ensureSchema(); };

module.exports = router;
