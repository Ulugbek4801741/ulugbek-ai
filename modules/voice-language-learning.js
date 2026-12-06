"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const DATA_DIR = path.resolve(process.env.ULUGBEK_DATA_DIR || path.join(__dirname, "..", "data"));
const KNOWLEDGE_FILE = path.join(DATA_DIR, "knowledge.json");
const LANGUAGES = new Set(["uz", "en", "ru"]);
let writeQueue = Promise.resolve();

function normalize(value) {
  return String(value || "").normalize("NFC").replace(/\s+/g, " ").trim();
}
async function readEntries() {
  try {
    const parsed = JSON.parse(await fs.readFile(KNOWLEDGE_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
async function saveTranscript(input = {}) {
  if (input.consent !== true) throw Object.assign(new Error("Ovozli matnni o‘quv bazasiga saqlash uchun aniq rozilik kerak."), { statusCode: 403 });
  const language = String(input.language || "").trim().toLowerCase();
  if (!LANGUAGES.has(language)) throw Object.assign(new Error("Til uz, en yoki ru bo‘lishi kerak."), { statusCode: 400 });
  const content = normalize(input.text);
  if (content.length < 40) throw Object.assign(new Error("Ovozli matn kamida 40 belgidan iborat bo‘lishi kerak."), { statusCode: 400 });
  if (content.length > 4000) throw Object.assign(new Error("Ovozli matn 4000 belgidan oshmasligi kerak."), { statusCode: 413 });
  if (/(?:<script|javascript:|\b(?:api[_ -]?key|password|secret token)\b)/iu.test(content)) {
    throw Object.assign(new Error("Maxfiy yoki faol kodga o‘xshash matn o‘quv bazasiga qabul qilinmadi."), { statusCode: 400 });
  }
  const digest = crypto.createHash("sha256").update(language + "\n" + content.toLocaleLowerCase()).digest("hex");
  const source = "user://voice/" + digest;
  const operation = writeQueue.then(async () => {
    const entries = await readEntries();
    if (entries.some(item => item && item.source === source)) {
      return { imported: false, duplicate: true, language, characters: content.length, source, status: "pending-review" };
    }
    const entry = {
      id: digest,
      title: "Foydalanuvchi roziligi bilan yozilgan nutq (" + language + ")",
      content,
      source,
      language,
      agent: "UserVoiceLanguageLearningAgent",
      status: "pending-review",
      quality: "user-consented-voice-transcript",
      license: "User-consented language-pattern training only",
      licenseUrl: "",
      author: "Consenting ULUGBEK AI administrator",
      attribution: "Explicit consent for language-pattern learning; not factual retrieval",
      factualUseAllowed: false,
      trainingScope: "user-consented-language-patterns-only",
      createdAt: new Date().toISOString()
    };
    await fs.mkdir(DATA_DIR, { recursive: true });
    const temp = KNOWLEDGE_FILE + ".voice-learning.tmp";
    await fs.writeFile(temp, JSON.stringify([...entries, entry].slice(-5000), null, 2), { mode: 0o600 });
    await fs.rename(temp, KNOWLEDGE_FILE);
    return { imported: true, duplicate: false, language, characters: content.length, source, status: entry.status, factualUseAllowed: false };
  });
  writeQueue = operation.catch(() => {});
  return operation;
}
function status() {
  return {
    ready: true,
    input: "browser-speech-recognition",
    output: "browser-speech-synthesis",
    serverAudioTranscription: false,
    consentRequiredForTraining: true,
    supportedLanguages: ["uz", "en", "ru"],
    note: "Jonli mikrofon transkripsiyasi brauzer imkoniyatiga bog‘liq; serverda YouTube audio ASR hozircha yo‘q."
  };
}
module.exports = { saveTranscript, status, normalize };
