"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { withRetry } = require("../modules/startup-retry");

test("withRetry recovers after a transient startup failure", async () => {
  let calls = 0;
  const result = await withRetry(async () => {
    calls++;
    if (calls < 3) throw new Error("temporary database timeout");
    return "ready";
  }, { attempts: 3, delays: [1, 1], sleep: async () => {} });
  assert.equal(result, "ready");
  assert.equal(calls, 3);
});

test("withRetry stops after the configured attempt limit", async () => {
  let calls = 0;
  await assert.rejects(() => withRetry(async () => {
    calls++;
    throw new Error("database unavailable");
  }, { attempts: 2, delays: [1], sleep: async () => {} }), /database unavailable/);
  assert.equal(calls, 2);
});

test("withRetry validates the operation", async () => {
  await assert.rejects(() => withRetry(null), /operation must be a function/);
});
