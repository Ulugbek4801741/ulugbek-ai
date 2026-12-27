"use strict";

// ULUGBEK AI SystemBridge: bounded, sequential, externally verifiable task queue.
// This module deliberately does not execute shell commands, write source files,
// merge branches, or deploy. Callers must provide a proof created by a trusted
// node that knows the shared HMAC secret.
const crypto = require("node:crypto");

function stableJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  return "{" + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ":" + stableJson(value[key])
  ).join(",") + "}";
}

function cleanStep(value) {
  const step = String(value || "").trim();
  if (!/^[a-zA-Z0-9._:-]{1,100}$/.test(step)) {
    const error = new Error("Vazifa nomi noto‘g‘ri.");
    error.status = 400;
    throw error;
  }
  return step;
}

function createStepProof(secret, step, payload, timestamp, nonce) {
  const body = [cleanStep(step), stableJson(payload), String(timestamp), String(nonce)].join(":");
  return crypto.createHmac("sha256", String(secret)).update(body, "utf8").digest("hex");
}

function safeEqualHex(left, right) {
  if (typeof left !== "string" || typeof right !== "string" ||
      !/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return crypto.timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

function createSystemBridge(options = {}) {
  const adminKeyHash = String(options.adminKeyHash || "").toLowerCase();
  const nodeSecret = String(options.nodeSecret || "");
  const processTask = options.processTask;
  const maxDriftSeconds = Math.max(5, Math.min(300, Number(options.maxDriftSeconds) || 30));
  const maxQueueSize = Math.max(1, Math.min(100, Number(options.maxQueueSize) || 10));
  const maxSeenProofs = Math.max(100, Math.min(10_000, Number(options.maxSeenProofs) || 2_000));
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  if (!/^[a-f0-9]{64}$/.test(adminKeyHash)) throw new TypeError("adminKeyHash SHA-256 formatida bo‘lishi kerak.");
  if (nodeSecret.length < 32) throw new TypeError("nodeSecret kamida 32 belgidan iborat bo‘lishi kerak.");
  if (typeof processTask !== "function") throw new TypeError("processTask funksiyasi kerak.");

  const queue = [];
  const seenProofs = new Map();
  const results = [];
  let accepting = true;
  let workerPromise = null;
  let active = false;
  let idleWaiters = [];

  function adminKeyValid(value) {
    if (typeof value !== "string" || !value) return false;
    const digest = crypto.createHash("sha256").update(value, "utf8").digest();
    const expected = Buffer.from(adminKeyHash, "hex");
    return digest.length === expected.length && crypto.timingSafeEqual(digest, expected);
  }

  function status() {
    return {
      accepting, stopping: !accepting && (active || queue.length > 0),
      running: active, queued: queue.length, maxQueueSize,
      rememberedProofs: seenProofs.size,
      completed: results.filter(item => item.status === "completed").length,
      failed: results.filter(item => item.status === "failed").length,
      mode: "bounded-sequential-verified-queue",
      sourceCodeWrites: "disabled", shellExecution: "disabled",
      gitPushMerge: "disabled", productionDeployment: "disabled"
    };
  }

  function notifyIdle() {
    if (!active && queue.length === 0) {
      const waiters = idleWaiters;
      idleWaiters = [];
      for (const resolve of waiters) resolve();
    }
  }

  async function processLoop() {
    while (queue.length) {
      const task = queue.shift();
      active = true;
      try {
        const output = await processTask(task.step, task.payload);
        results.unshift({ id: task.id, step: task.step, status: "completed", finishedAt: new Date(now()).toISOString() });
        task.resolve({ ok: true, id: task.id, output });
      } catch (error) {
        const message = String(error && error.message || "Vazifa bajarilmadi.").slice(0, 300);
        results.unshift({ id: task.id, step: task.step, status: "failed", error: message, finishedAt: new Date(now()).toISOString() });
        task.resolve({ ok: false, id: task.id, error: message });
      } finally {
        active = false;
        results.splice(100);
      }
    }
    notifyIdle();
  }

  function startWorker() {
    if (workerPromise) return workerPromise;
    workerPromise = processLoop().finally(() => {
      workerPromise = null;
      if (queue.length) startWorker();
      else notifyIdle();
    });
    return workerPromise;
  }

  function submitTask(input = {}) {
    if (!accepting) return { ok: false, error: "SystemBridge yangi vazifalarni qabul qilmayapti." };
    if (!adminKeyValid(input.adminKey)) return { ok: false, error: "Admin kaliti noto‘g‘ri." };
    let step;
    try { step = cleanStep(input.step); } catch (error) { return { ok: false, error: error.message }; }
    let encoded;
    try {
      const json = JSON.stringify(input.payload);
      if (!json || !input.payload || typeof input.payload !== "object" || Array.isArray(input.payload)) {
        return { ok: false, error: "Payload JSON obyekt bo‘lishi kerak." };
      }
      encoded = stableJson(JSON.parse(json));
    } catch (_) {
      return { ok: false, error: "Payload JSON formatida bo‘lishi kerak." };
    }
    if (Buffer.byteLength(encoded, "utf8") > 32_768) return { ok: false, error: "Payload 32 KB dan katta." };

    const timestamp = Number(input.timestamp);
    const nonce = String(input.nonce || "");
    const proof = String(input.proof || "");
    const nowSeconds = now() / 1000;
    if (!Number.isFinite(timestamp) || Math.abs(nowSeconds - timestamp) > maxDriftSeconds) {
      return { ok: false, error: "Vaqt tamg‘asi eskirgan yoki noto‘g‘ri." };
    }
    if (!/^[a-zA-Z0-9_-]{16,100}$/.test(nonce)) return { ok: false, error: "Nonce formati noto‘g‘ri." };
    const expected = createStepProof(nodeSecret, step, JSON.parse(encoded), timestamp, nonce);
    if (!safeEqualHex(expected, proof)) return { ok: false, error: "HMAC imzosi noto‘g‘ri." };

    for (const [key, expiry] of seenProofs) if (expiry < nowSeconds) seenProofs.delete(key);
    const replayKey = proof.toLowerCase();
    if (seenProofs.has(replayKey)) return { ok: false, error: "Takroriy so‘rov bloklandi." };
    if (queue.length + (active ? 1 : 0) >= maxQueueSize) return { ok: false, error: "Vazifalar navbati to‘la." };
    if (seenProofs.size >= maxSeenProofs) {
      const oldest = seenProofs.keys().next().value;
      if (oldest) seenProofs.delete(oldest);
    }
    seenProofs.set(replayKey, nowSeconds + maxDriftSeconds * 2);

    const id = crypto.randomUUID();
    let resolve;
    const completion = new Promise(done => { resolve = done; });
    queue.push({ id, step, payload: JSON.parse(encoded), resolve });
    startWorker();
    return { ok: true, id, queuedStep: step, completion };
  }

  async function stop(options = {}) {
    if (!adminKeyValid(options.adminKey)) {
      return { ok: false, error: "To‘xtatish uchun admin ruxsati yo‘q." };
    }
    accepting = false;
    if (options.discardPending === true && queue.length) {
      const cancelled = queue.splice(0);
      for (const task of cancelled) {
        results.unshift({
          id: task.id, step: task.step, status: "cancelled",
          finishedAt: new Date(now()).toISOString()
        });
        task.resolve({ ok: false, id: task.id, error: "Vazifa administratorning favqulodda STOP_ALL buyrug‘i bilan bekor qilindi." });
      }
      results.splice(100);
    }
    if (!active && queue.length === 0) return { ok: true, status: "stopped", ...status() };
    const timeoutMs = Math.max(100, Math.min(30_000, Number(options.timeoutMs) || 5_000));
    let timeout;
    const idle = new Promise(resolve => idleWaiters.push(resolve));
    const completed = await Promise.race([
      idle.then(() => true),
      new Promise(resolve => { timeout = setTimeout(() => resolve(false), timeoutMs); })
    ]);
    if (timeout) clearTimeout(timeout);
    return { ok: completed, status: completed ? "stopped" : "draining", ...status() };
  }

  return { submitTask, stop, status, createProof: (step, payload, timestamp, nonce) =>
    createStepProof(nodeSecret, step, payload, timestamp, nonce) };
}

module.exports = { createSystemBridge, createStepProof, stableJson };
