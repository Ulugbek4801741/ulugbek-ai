"use strict";

const MAX_TEXT_LENGTH = 2500;
let enginePromise = null;
let engineReady = false;
let queue = Promise.resolve();

function getEngine() {
  if (!enginePromise) {
    enginePromise = import("gapiring").then(async ({ Gapiring, wav }) => {
      if (typeof Gapiring?.load !== "function" || typeof wav !== "function") {
        throw new Error("Gapiring TTS kutubxonasi kerakli API ni bermadi.");
      }
      const engine = await Gapiring.load({
        model: process.env.ULUGBEK_TTS_MODEL === "nano" ? "nano" : "edge",
        threads: 1
      });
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
  const current = queue.then(task, task);
  queue = current.catch(() => {});
  return current;
}

async function generate(text, options = {}) {
  const cleanText = String(text || "").replace(/\\s+/g, " ").trim();
  if (!cleanText) throw Object.assign(new Error("Ovoz matni bo‘sh."), { status: 400 });
  if (cleanText.length > MAX_TEXT_LENGTH) {
    throw Object.assign(new Error("Ovoz uchun matn 2500 belgidan oshmasligi kerak."), { status: 413 });
  }
  return enqueue(async () => {
    const { engine, wav } = await getEngine();
    const voice = options.voice === "m1" ? "m1" : "f1";
    const samples = await engine.speak(cleanText, {
      voice,
      role: "assistant",
      manner: "warm"
    });
    const audio = wav(samples);
    if (!audio || audio.byteLength < 44) throw new Error("TTS audio fayl yaratmadi.");
    return Buffer.from(audio);
  });
}

function status() {
  return {
    provider: "gapiring-uzbek-edge-v2",
    ready: engineReady,
    loading: Boolean(enginePromise) && !engineReady,
    format: "audio/wav",
    sampleRate: 24000,
    license: "CC-BY-4.0",
    attribution: "Gapiring by Gapi, an adaptation of Kyutai Pocket TTS",
    maxTextLength: MAX_TEXT_LENGTH
  };
}

module.exports = { generate, status };
