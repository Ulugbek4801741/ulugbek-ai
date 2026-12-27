"use strict";

const MAX_TEXT_LENGTH = 2500;
// Keep generation serial to protect Render Free RAM, but allow short bursts to queue.
const MAX_PENDING_REQUESTS = 4;
// Nano is the default on Render Free (512 MiB RAM); set ULUGBEK_TTS_MODEL=edge only on larger instances.
const MODEL = process.env.ULUGBEK_TTS_MODEL === "edge" ? "edge" : "nano";
let enginePromise = null;
let engineReady = false;
let pendingRequests = 0;
let queue = Promise.resolve();

function getEngine() {
  if (!enginePromise) {
    enginePromise = import("gapiring").then(async ({ Gapiring, wav }) => {
      if (typeof Gapiring?.load !== "function" || typeof wav !== "function") {
        throw new Error("Gapiring TTS kutubxonasi kerakli API ni bermadi.");
      }
      const engine = await Gapiring.load({ model: MODEL, threads: 1 });
      engineReady = true;
      return { engine, wav };
    }).catch(error => {
      enginePromise = null;
      engineReady = false;
      throw error;
    });
  }
  return enginePromise;
}

function enqueue(task) {
  if (pendingRequests >= MAX_PENDING_REQUESTS) {
    throw Object.assign(new Error("Ovoz navbati to‘la. Birozdan keyin qayta urinib ko‘ring."), { status: 429 });
  }
  pendingRequests += 1;
  const current = queue.then(task, task);
  queue = current.catch(() => {}).finally(() => {
    pendingRequests = Math.max(0, pendingRequests - 1);
  });
  return current;
}

async function generate(text, options = {}) {
  const cleanText = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleanText) throw Object.assign(new Error("Ovoz matni bo‘sh."), { status: 400 });
  if (cleanText.length > MAX_TEXT_LENGTH) {
    throw Object.assign(new Error("Ovoz uchun matn 2500 belgidan oshmasligi kerak."), { status: 413 });
  }
  return enqueue(async () => {
    const { engine, wav } = await getEngine();
    const voice = MODEL === "nano" ? "f1" : (options.voice === "m1" ? "m1" : "f1");
    const samples = MODEL === "nano"
      ? await engine.speak(cleanText)
      : await engine.speak(cleanText, { voice, role: "assistant", manner: "warm" });
    const audio = wav(samples);
    if (!audio || audio.byteLength < 44) throw new Error("TTS audio fayl yaratmadi.");
    return Buffer.from(audio);
  });
}

function status() {
  return {
    provider: MODEL === "nano" ? "gapiring-uzbek-nano" : "gapiring-uzbek-edge-v2",
    model: MODEL,
    ready: engineReady,
    loading: Boolean(enginePromise) && !engineReady,
    queued: pendingRequests,
    maxPending: MAX_PENDING_REQUESTS,
    format: "audio/wav",
    sampleRate: 24000,
    license: "CC-BY-4.0",
    attribution: "Gapiring by Gapi, an adaptation of Kyutai Pocket TTS",
    maxTextLength: MAX_TEXT_LENGTH
  };
}

module.exports = { generate, status };
