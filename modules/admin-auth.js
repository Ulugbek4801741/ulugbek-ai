"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

function createAdminAuth(options = {}) {
  const legacyCode = String(options.accessCode ?? process.env.ADMIN_ACCESS_CODE ?? "");
  let configuredCodes = options.accessCodes || null;
  if (!configuredCodes) {
    try { configuredCodes = JSON.parse(String(process.env.ADMIN_ACCESS_CODES || "null")); } catch (_) { configuredCodes = null; }
  }
  if (!Array.isArray(configuredCodes) && legacyCode) configuredCodes = [legacyCode];
  if (!Array.isArray(configuredCodes)) configuredCodes = [];
  configuredCodes = configuredCodes.map(value => String(value));
  const sessionSecret = String(options.sessionSecret ?? process.env.ADMIN_SESSION_SECRET ?? "");
  const storePath = options.storePath ? path.resolve(options.storePath) : null;
  const now = typeof options.now === "function" ? options.now : Date.now;
  const maxAttempts = Number.isInteger(options.maxAttempts) ? options.maxAttempts : 5;
  const lockoutMs = Number.isFinite(options.lockoutMs) ? options.lockoutMs : 60 * 60 * 1000;
  const sessionTtlMs = Number.isFinite(options.sessionTtlMs) ? options.sessionTtlMs : 60 * 60 * 1000;
  const attempts = new Map();
  const revoked = new Set();
  let persistedCodes = null;
  let loaded = false;
  let writeChain = Promise.resolve();

  function configured() {
    return (configuredCodes.length === 10 || configuredCodes.length === 1) &&
      configuredCodes.every(code => code.length >= 12) && sessionSecret.length >= 32;
  }
  function keyFor(identifier) {
    return crypto.createHmac("sha256", sessionSecret || "unconfigured").update(String(identifier || "unknown")).digest("hex");
  }
  function makeHashes(codes) {
    return codes.map(code => {
      const salt = crypto.randomBytes(16);
      return { salt: salt.toString("hex"), hash: crypto.scryptSync(code, salt, 64).toString("hex") };
    });
  }
  function verifyCodes(candidates) {
    const hashes = persistedCodes || makeHashes(configuredCodes);
    if (!persistedCodes) persistedCodes = hashes;
    if (!Array.isArray(candidates) || candidates.length !== hashes.length) return false;
    let valid = true;
    for (let i = 0; i < hashes.length; i += 1) {
      const item = hashes[i];
      const actual = crypto.scryptSync(String(candidates[i] ?? ""), Buffer.from(item.salt, "hex"), 64);
      const expected = Buffer.from(item.hash, "hex");
      valid = crypto.timingSafeEqual(actual, expected) && valid;
    }
    return valid;
  }
  async function load() {
    if (loaded) return;
    loaded = true;
    if (!storePath) return;
    try {
      const saved = JSON.parse(await fs.readFile(storePath, "utf8"));
      if (Array.isArray(saved.codes) && saved.codes.length === configuredCodes.length &&
          saved.codes.every(item => item && /^[a-f0-9]{32}$/.test(item.salt || "") && /^[a-f0-9]{128}$/.test(item.hash || ""))) {
        persistedCodes = saved.codes;
      } else if (configuredCodes.length === 1 && saved.pin && /^[a-f0-9]{32}$/.test(saved.pin.salt || "") && /^[a-f0-9]{128}$/.test(saved.pin.hash || "")) {
        persistedCodes = [saved.pin];
      }
      for (const [key, value] of Object.entries(saved.entries || {})) {
        if (/^[a-f0-9]{64}$/.test(key) && value && Number.isInteger(value.count) && Number.isFinite(value.lockUntil)) {
          attempts.set(key, { count: Math.max(0, Math.min(maxAttempts, value.count)), lockUntil: Math.max(0, value.lockUntil) });
        }
      }
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  async function persist() {
    if (!storePath) return;
    const entries = Object.fromEntries([...attempts.entries()]);
    const snapshot = JSON.stringify({ version: 2, entries, codes: persistedCodes }, null, 2);
    writeChain = writeChain.then(async () => {
      await fs.mkdir(path.dirname(storePath), { recursive: true });
      const temp = storePath + ".tmp";
      await fs.writeFile(temp, snapshot, { mode: 0o600 });
      await fs.rename(temp, storePath);
    });
    await writeChain;
  }
  function sign(payload) {
    const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto.createHmac("sha256", sessionSecret).update(encoded).digest("base64url");
    return encoded + "." + signature;
  }
  function verifySession(token, identifier) {
    if (!configured() || typeof token !== "string") return false;
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    const expected = crypto.createHmac("sha256", sessionSecret).update(parts[0]).digest("base64url");
    const left = Buffer.from(parts[1]); const right = Buffer.from(expected);
    if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return false;
    try {
      const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
      const a = Buffer.from(payload.deviceKey || ""); const b = Buffer.from(keyFor(identifier));
      return payload.role === "admin" && typeof payload.jti === "string" && typeof identifier === "string" &&
        identifier.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b) &&
        Number.isFinite(payload.exp) && payload.exp > now() && !revoked.has(payload.jti);
    } catch (_) { return false; }
  }
  async function loginInternal({ codes, code, identifier } = {}) {
    if (!configured()) return { ok: false, status: 503, error: "Administratorning 10 ta maxfiy kodi serverda sozlanmagan." };
    const candidates = Array.isArray(codes) ? codes : (configuredCodes.length === 1 ? [code] : null);
    if (!Array.isArray(candidates) || candidates.length !== configuredCodes.length ||
        candidates.some(value => typeof value !== "string" || value.length < 1 || value.length > 256)) {
      return { ok: false, status: 400, error: "Barcha 10 ta maxfiy kodni kiriting." };
    }
    await load();
    const key = keyFor(identifier);
    const current = attempts.get(key) || { count: 0, lockUntil: 0 };
    if (current.lockUntil > now()) return { ok: false, status: 429, lockedUntil: current.lockUntil, error: "Qurilma 1 soatga bloklangan." };
    if (!verifyCodes(candidates)) {
      current.count += 1;
      if (current.count >= maxAttempts) { current.count = maxAttempts; current.lockUntil = now() + lockoutMs; }
      attempts.set(key, current); await persist();
      const locked = current.lockUntil > now();
      return { ok: false, status: locked ? 429 : 401, remainingAttempts: Math.max(0, maxAttempts-current.count),
        lockedUntil: locked ? current.lockUntil : null,
        error: locked ? "5 ta noto‘g‘ri urinishdan keyin qurilma 1 soatga bloklandi." : "Maxfiy kodlardan kamida bittasi noto‘g‘ri." };
    }
    attempts.delete(key); await persist();
    const issuedAt = now();
    const token = sign({ role:"admin", jti:crypto.randomUUID(), deviceKey:keyFor(identifier), iat:issuedAt, exp:issuedAt+sessionTtlMs });
    return { ok:true, token, expiresAt:issuedAt+sessionTtlMs };
  }
  async function changeCodes({ currentCodes, newCodes } = {}) {
    if (!configured()) return { ok:false, status:503, error:"Administrator kodlari sozlanmagan." };
    await load();
    if (!verifyCodes(currentCodes)) return { ok:false, status:401, error:"Joriy 10 ta maxfiy kod noto‘g‘ri." };
    if (!Array.isArray(newCodes) || newCodes.length !== configuredCodes.length ||
        newCodes.some(code => typeof code !== "string" || code.length < 16 || code.length > 256)) {
      return { ok:false, status:400, error:"Yangi 10 ta kodning har biri kamida 16 belgidan iborat bo‘lsin." };
    }
    if (new Set(newCodes).size !== newCodes.length) return { ok:false, status:400, error:"10 ta kod bir-biridan farq qilishi kerak." };
    persistedCodes = makeHashes(newCodes);
    await persist();
    return { ok:true };
  }
  async function changeCode({ currentCode, newCode } = {}) {
    if (configuredCodes.length !== 1) return { ok:false, status:400, error:"10 bosqichli himoyada changeCodes ishlatiladi." };
    return changeCodes({ currentCodes:[currentCode], newCodes:[newCode] });
  }
  let loginQueue = Promise.resolve();
  function login(input) {
    const operation = loginQueue.then(() => loginInternal(input));
    loginQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }
  function revoke(token) {
    if (typeof token !== "string") return false;
    const parts = token.split(".");
    if (parts.length !== 2) return false;
    try { const payload=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8")); if(typeof payload.jti!=="string")return false; revoked.add(payload.jti); return true; }
    catch (_) { return false; }
  }
  return { configured, load, login, changeCode, changeCodes, verifySession, revoke };
}
module.exports = { createAdminAuth };
