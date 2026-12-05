"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { configuration } = require("../modules/provider-router");

test("official OpenAI endpoint is not marked ready without its API key", () => {
  const status = configuration({
    ULUGBEK_AI_PROVIDER: "openai-compatible",
    OPENAI_BASE_URL: "https://api.openai.com/v1",
    OPENAI_MODEL: "gpt-4.1-mini"
  });
  assert.equal(status.configured, false);
  assert.equal(status.apiKeyRequired, true);
  assert.equal(status.tokenConfigured, false);
  assert.equal(status.localEndpoint, false);
});

test("official OpenAI endpoint becomes ready when a key is configured", () => {
  const status = configuration({
    ULUGBEK_AI_PROVIDER: "openai-compatible",
    OPENAI_BASE_URL: "https://api.openai.com/v1",
    OPENAI_MODEL: "gpt-4.1-mini",
    OPENAI_API_KEY: "test-key"
  });
  assert.equal(status.configured, true);
  assert.equal(status.apiKeyRequired, true);
  assert.equal(status.tokenConfigured, true);
  assert.equal(status.localEndpoint, false);
});

test("a loopback OpenAI-compatible local model can work without a cloud API key", () => {
  const status = configuration({
    ULUGBEK_AI_PROVIDER: "openai-compatible",
    ULUGBEK_LOCAL_MODEL_URL: "http://127.0.0.1:1234/v1/chat/completions",
    ULUGBEK_LOCAL_MODEL_NAME: "local-test-model"
  });
  assert.equal(status.configured, true);
  assert.equal(status.apiKeyRequired, false);
  assert.equal(status.tokenConfigured, false);
  assert.equal(status.localEndpoint, true);
});
