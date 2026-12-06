"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

test("voice transcripts require explicit consent and are deduplicated", async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-voice-learning-"));
  const previous = process.env.ULUGBEK_DATA_DIR;
  process.env.ULUGBEK_DATA_DIR = directory;
  const modulePath = require.resolve("../modules/voice-language-learning");
  delete require.cache[modulePath];
  const voice = require("../modules/voice-language-learning");
  t.after(async () => {
    if (previous === undefined) delete process.env.ULUGBEK_DATA_DIR;
    else process.env.ULUGBEK_DATA_DIR = previous;
    delete require.cache[modulePath];
    await fs.rm(directory, { recursive: true, force: true });
  });
  const text = "Bugun men o‘zbek tilida ravon gapirishni mashq qilyapman va yangi so‘zlarni o‘rganmoqdaman.";
  await assert.rejects(() => voice.saveTranscript({ text, language: "uz", consent: false }), error => error.statusCode === 403);
  const saved = await voice.saveTranscript({ text, language: "uz", consent: true });
  assert.equal(saved.imported, true);
  assert.equal(saved.factualUseAllowed, false);
  const duplicate = await voice.saveTranscript({ text, language: "uz", consent: true });
  assert.equal(duplicate.duplicate, true);
  const entries = JSON.parse(await fs.readFile(path.join(directory, "knowledge.json"), "utf8"));
  assert.equal(entries.length, 1);
  assert.equal(entries[0].agent, "UserVoiceLanguageLearningAgent");
  assert.match(entries[0].source, /^user:\/\/voice\/[a-f0-9]{64}$/);
});

test("voice transcript validates language and length", async () => {
  const voice = require("../modules/voice-language-learning");
  await assert.rejects(() => voice.saveTranscript({ text: "short", language: "uz", consent: true }), error => error.statusCode === 400);
  await assert.rejects(() => voice.saveTranscript({ text: "This is a sufficiently long sample transcript for a test.", language: "fr", consent: true }), error => error.statusCode === 400);
});
