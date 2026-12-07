"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const tts = require("../modules/uzbek-tts");

test("Uzbek TTS reports the server-side WAV provider and attribution", () => {
  const status = tts.status();
  assert.equal(status.provider, "gapiring-uzbek-edge-v2");
  assert.equal(status.format, "audio/wav");
  assert.equal(status.license, "CC-BY-4.0");
  assert.match(status.attribution, /Gapiring by Gapi/);
});

test("Uzbek TTS rejects empty input before loading the model", async () => {
  await assert.rejects(tts.generate("   "), error => error.status === 400);
});

test("Uzbek TTS limits input size before loading the model", async () => {
  await assert.rejects(tts.generate("a".repeat(2501)), error => error.status === 413);
});
