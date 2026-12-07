"use strict";

const crypto = require("node:crypto");
const express = require("express");

function createPrivateCalls({ authorize, iceServers = [], turnUrls = [], turnSharedSecret = "" } = {}) {
  if (typeof authorize !== "function") throw new TypeError("authorize callback required");
  const router = express.Router();
  const sessions = new Map();
  const MAX_EVENTS = 160;
  const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
  const relayOnly = turnUrls.length > 0 && Boolean(turnSharedSecret);
  function iceServersFor(userId) {
    if (!relayOnly) return iceServers;
    const expiry = Math.floor(Date.now() / 1000) + 600;
    const username = expiry + ":" + userId;
    const credential = crypto.createHmac("sha1", turnSharedSecret).update(username).digest("base64");
    return [...iceServers, { urls: turnUrls, username, credential }];
  }

  function tokenFrom(req) {
    const match = String(req.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : "";
  }
  async function identity(req, service, contextId) {
    const token = tokenFrom(req);
    if (!token || token.length < 24) return null;
    try {
      const value = await authorize({ service, contextId, token });
      if (!value || !value.userId || !value.peerUserId || !value.role || !value.peerRole) return null;
      return { ...value, token };
    } catch (_) { return null; }
  }
  function safeSession(s) {
    return { id: s.id, service: s.service, contextId: s.contextId, status: s.status,
      callerRole: s.caller.role, recipientRole: s.recipient.role, createdAt: s.createdAt };
  }
  function prune() {
    const cutoff = Date.now() - SESSION_TTL_MS;
    for (const [id, s] of sessions) if (s.updatedAt < cutoff || s.status === "ringing" && s.updatedAt < Date.now() - 90000 || s.status === "ended" && s.updatedAt < Date.now() - 300000) sessions.delete(id);
  }
  setInterval(prune, 60000).unref?.();

  router.get("/status", (_req, res) => res.json({
    ok: true, service: "private-in-app-calls", signaling: "authenticated-http-polling",
    media: "browser-webrtc-peer-to-peer-audio", turnConfigured: relayOnly, relayOnly, peerToPeerIpExposurePossible: !relayOnly,
    iceServers: iceServers.map(x => ({ urls: x.urls })).concat(relayOnly ? [{ urls: turnUrls }] : [])
  }));

  router.post("/sessions", async (req, res) => {
    const service = String(req.body?.service || "");
    const contextId = String(req.body?.contextId || "").slice(0, 100);
    if (!["taxi", "marketplace", "learning"].includes(service) || !contextId) return res.status(400).json({ error: "Bo‘lim yoki suhbat identifikatori noto‘g‘ri." });
    const actor = await identity(req, service, contextId);
    if (!actor) return res.status(403).json({ error: "Bu suhbat uchun qo‘ng‘iroq qilish ruxsati yo‘q." });
    if (actor.peerUserId === actor.userId) return res.status(409).json({ error: "O‘zingizga qo‘ng‘iroq qila olmaysiz." });
    if (String(actor.peerUserId).startsWith("course-students:")) return res.status(400).json({ error: "O‘qituvchi o‘quvchini tanlashi kerak; bu rejim faqat kiruvchi qo‘ng‘iroqlarni qabul qiladi." });
    const now = Date.now();
    const session = {
      id: crypto.randomUUID(), service, contextId, status: "ringing",
      caller: { userId: actor.userId, role: actor.role },
      recipient: { userId: actor.peerUserId, role: actor.peerRole },
      events: [], createdAt: new Date().toISOString(), updatedAt: now
    };
    sessions.set(session.id, session);
    res.status(201).json({ ok: true, session: safeSession(session), iceServers: iceServersFor(actor.userId), relayOnly });
  });

  router.get("/incoming", async (req, res) => {
    const service = String(req.query.service || "");
    const contextId = String(req.query.contextId || "").slice(0, 100);
    const actor = await identity(req, service, contextId);
    if (!actor) return res.status(403).json({ error: "Qo‘ng‘iroqni tekshirish uchun ruxsat yo‘q." });
    prune();
    const calls = [...sessions.values()].filter(s => s.service === service && s.contextId === contextId &&
      s.recipient.userId === actor.userId && s.status === "ringing");
    res.set("Cache-Control", "no-store").json({ ok: true, calls: calls.map(safeSession) });
  });

  router.post("/sessions/:id/join", async (req, res) => {
    const s = sessions.get(req.params.id);
    if (!s || s.status !== "ringing") return res.status(404).json({ error: "Kiruvchi qo‘ng‘iroq topilmadi yoki muddati tugagan." });
    const actor = await identity(req, s.service, s.contextId);
    if (!actor || actor.userId !== s.recipient.userId || (actor.peerUserId !== s.caller.userId && !(s.service === "learning" && actor.role === "O‘qituvchi" && String(actor.peerUserId).startsWith("course-students:")))) return res.status(403).json({ error: "Bu qo‘ng‘iroqqa javob berish huquqi yo‘q." });
    s.status = "accepted"; s.updatedAt = Date.now();
    s.events.push({ seq: (s.events.at(-1)?.seq || 0) + 1, from: "system", type: "accepted", payload: {}, at: Date.now() });
    res.json({ ok: true, session: safeSession(s), iceServers: iceServersFor(actor.userId), relayOnly });
  });

  async function access(req, res) {
    const s = sessions.get(req.params.id);
    if (!s || s.status === "ended") { res.status(404).json({ error: "Qo‘ng‘iroq faol emas." }); return null; }
    const actor = await identity(req, s.service, s.contextId);
    if (!actor || ![s.caller.userId, s.recipient.userId].includes(actor.userId)) {
      res.status(403).json({ error: "Qo‘ng‘iroq sessiyasiga kirish taqiqlangan." }); return null;
    }
    const side = actor.userId === s.caller.userId ? "caller" : "recipient";
    if (side === "caller" && actor.peerUserId !== s.recipient.userId || side === "recipient" && actor.peerUserId !== s.caller.userId && !(s.service === "learning" && actor.role === "O‘qituvchi" && String(actor.peerUserId).startsWith("course-students:"))) {
      res.status(403).json({ error: "Qo‘ng‘iroq ishtirokchilari mos kelmadi." }); return null;
    }
    return { s, side };
  }

  router.get("/sessions/:id/events", async (req, res) => {
    const result = await access(req, res); if (!result) return;
    const after = Math.max(0, Number(req.query.after) || 0);
    const events = result.s.events.filter(e => e.seq > after);
    res.set("Cache-Control", "no-store").json({ ok: true, status: result.s.status, events });
  });

  router.post("/sessions/:id/events", async (req, res) => {
    const result = await access(req, res); if (!result) return;
    const { s, side } = result;
    const type = String(req.body?.type || "");
    if (!["offer", "answer", "ice-candidate", "hangup", "decline"].includes(type)) return res.status(400).json({ error: "Signal turi noto‘g‘ri." });
    if (s.status === "ringing" && side !== "caller") return res.status(409).json({ error: "Qo‘ng‘iroq hali qabul qilinmagan." });
    if (["hangup", "decline"].includes(type)) s.status = "ended";
    if (s.events.length >= MAX_EVENTS) return res.status(429).json({ error: "Signal limiti tugadi." });
    const payload = req.body?.payload && typeof req.body.payload === "object" ? req.body.payload : {};
    const raw = JSON.stringify(payload);
    if (raw.length > 160000) return res.status(413).json({ error: "Signal hajmi juda katta." });
    const event = { seq: (s.events.at(-1)?.seq || 0) + 1, from: side, type, payload, at: Date.now() };
    s.events.push(event); s.updatedAt = Date.now();
    res.status(201).json({ ok: true, event: { seq: event.seq }, status: s.status });
  });

  return router;
}

module.exports = { createPrivateCalls };
