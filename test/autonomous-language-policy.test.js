"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { shouldSyncOpenLanguageSources } = require("../modules/autonomous-language-policy");

test("language corpus sync remains off when both save permission and opt-in are absent", () => {
  assert.equal(shouldSyncOpenLanguageSources({
    internet_research: { enabled: true },
    knowledge_save: { enabled: false }
  }, {}), false);
});

test("explicit opt-in enables only language corpus sync while internet research is allowed", () => {
  assert.equal(shouldSyncOpenLanguageSources({
    internet_research: { enabled: true },
    knowledge_save: { enabled: false }
  }, { ULUGBEK_AUTONOMOUS_LANGUAGE_LEARNING: "true" }), true);
});

test("autonomous opt-in cannot override disabled internet research", () => {
  assert.equal(shouldSyncOpenLanguageSources({
    internet_research: { enabled: false },
    knowledge_save: { enabled: false }
  }, { ULUGBEK_AUTONOMOUS_LANGUAGE_LEARNING: "true" }), false);
});

test("existing knowledge-save permission continues to allow licensed corpus sync", () => {
  assert.equal(shouldSyncOpenLanguageSources({
    internet_research: { enabled: true },
    knowledge_save: { enabled: true }
  }, {}), true);
});
