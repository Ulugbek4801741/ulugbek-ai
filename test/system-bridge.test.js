"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createSystemBridge } = require("../modules/system-bridge");

const adminKey = "test-admin-key-not-for-production";
const adminKeyHash = crypto.createHash("sha256").update(adminKey).digest("hex");
const nodeSecret = "test-node-secret-at-least-thirty-two-characters";
function signed(bridge, step, payload, now = Date.now(), nonce = crypto.randomBytes(18).toString("hex")) {
  const timestamp = now / 1000;
  return { adminKey, step, payload, timestamp, nonce, proof: bridge.createProof(step, payload, timestamp, nonce) };
}

test("accepts a valid externally signed task and processes it", async () => {
  const handled = [];
  const bridge = createSystemBridge({ adminKeyHash, nodeSecret, processTask: async (step, payload) => {
    handled.push({ step, payload });
    return "done";
  } });
  const result = bridge.submitTask(signed(bridge, "sync_check", { node: "local-1" }));
  assert.equal(result.ok, true);
  const completed = await result.completion;
  assert.equal(completed.ok, true);
  assert.equal(completed.output, "done");
  assert.deepEqual(handled, [{ step: "sync_check", payload: { node: "local-1" } }]);
  assert.equal(bridge.status().completed, 1);
});

test("rejects invalid admin keys and invalid HMAC proofs", () => {
  const bridge = createSystemBridge({ adminKeyHash, nodeSecret, processTask: async () => true });
  const request = signed(bridge, "sync_check", { node: "local-1" });
  assert.equal(bridge.submitTask({ ...request, adminKey: "wrong" }).ok, false);
  assert.equal(bridge.submitTask({ ...request, proof: "0".repeat(64) }).ok, false);
});

test("rejects stale timestamps and replayed signed requests", async () => {
  const bridge = createSystemBridge({ adminKeyHash, nodeSecret, processTask: async () => true });
  const stale = signed(bridge, "sync_check", {}, Date.now() - 120_000);
  assert.match(bridge.submitTask(stale).error, /Vaqt tamg‘asi/);
  const request = signed(bridge, "sync_check", { node: "local-1" });
  const first = bridge.submitTask(request);
  assert.equal(first.ok, true);
  await first.completion;
  assert.match(bridge.submitTask(request).error, /Takroriy so‘rov/);
});

test("enforces bounded queue and drains accepted tasks on stop", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const handled = [];
  const bridge = createSystemBridge({
    adminKeyHash, nodeSecret, maxQueueSize: 2,
    processTask: async (step) => { handled.push(step); if (step === "first") await gate; }
  });
  const first = bridge.submitTask(signed(bridge, "first", {}));
  const second = bridge.submitTask(signed(bridge, "second", {}));
  const third = bridge.submitTask(signed(bridge, "third", {}));
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.match(third.error, /navbati to‘la/);
  const stopping = bridge.stop({ adminKey, timeoutMs: 2_000 });
  release();
  const stopped = await stopping;
  assert.equal(stopped.ok, true);
  assert.deepEqual(handled, ["first", "second"]);
  assert.equal(bridge.submitTask(signed(bridge, "after_stop", {})).ok, false);
});

test("stop requires the administrator key", async () => {
  const bridge = createSystemBridge({ adminKeyHash, nodeSecret, processTask: async () => true });
  assert.equal((await bridge.stop({ adminKey: "wrong" })).ok, false);
  assert.equal(bridge.status().accepting, true);
  assert.equal((await bridge.stop({ adminKey })).status, "stopped");
});

test("records processor failures without killing the worker", async () => {
  let calls = 0;
  const bridge = createSystemBridge({
    adminKeyHash, nodeSecret,
    processTask: async () => { calls++; if (calls === 1) throw new Error("processor failed"); return "ok"; }
  });
  const first = bridge.submitTask(signed(bridge, "first", {}));
  const second = bridge.submitTask(signed(bridge, "second", {}));
  assert.equal((await first.completion).ok, false);
  assert.equal((await second.completion).ok, true);
  assert.equal(bridge.status().failed, 1);
  assert.equal(bridge.status().completed, 1);
  await bridge.stop({ adminKey });
});

test("requires a strong node secret and a valid admin hash", () => {
  assert.throws(() => createSystemBridge({ adminKeyHash: "bad", nodeSecret, processTask() {} }), /SHA-256/);
  assert.throws(() => createSystemBridge({ adminKeyHash, nodeSecret: "short", processTask() {} }), /32 belgidan/);
});


test("emergency stop cancels queued tasks but waits for the active task", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const handled = [];
  const bridge = createSystemBridge({
    adminKeyHash, nodeSecret,
    processTask: async step => {
      handled.push(step);
      if (step === "active") await gate;
      return step;
    }
  });
  const active = bridge.submitTask(signed(bridge, "active", {}));
  const pending = bridge.submitTask(signed(bridge, "pending", {}));
  const stopping = bridge.stop({ adminKey, discardPending: true, timeoutMs: 2_000 });
  const cancelled = await pending.completion;
  assert.equal(cancelled.ok, false);
  assert.match(cancelled.error, /STOP_ALL/);
  release();
  const stopped = await stopping;
  assert.equal(stopped.ok, true);
  assert.deepEqual(handled, ["active"]);
  assert.equal(bridge.status().failed, 0);
  assert.equal(bridge.status().queued, 0);
});
