"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAutopilotBridgeAdapter } = require("../modules/autopilot-bridge-adapter");

const nodeSecret = "unit-test-secret-with-at-least-thirty-two-characters";

test("DIAGNOSE is authenticated, queued, and calls the real recovery export", async () => {
  let runs = 0;
  const recovery = {
    async run() { runs++; return { status: "healthy", cycles: runs }; },
    report() { return { checks: [{ name: "node", ok: true }] }; }
  };
  const developer = { async auditOnce() { return {}; }, listProposals() { return []; } };
  const adapter = createAutopilotBridgeAdapter({ nodeSecret, selfRecovery: recovery, developerAgent: developer });
  const result = await adapter.dispatch("DIAGNOSE", { source: "admin-test" });
  assert.equal(result.ok, true);
  assert.equal(result.action, "DIAGNOSE");
  assert.equal(result.result.status.status, "healthy");
  assert.equal(runs, 1);
  assert.equal(result.bridge.completed, 1);
});

test("PROPOSE_PATCH performs a read-only audit and returns reviewable proposals", async () => {
  let audits = 0;
  const recovery = { async run() { return { status: "healthy" }; }, report() { return {}; } };
  const developer = {
    async auditOnce() { audits++; return { cycles: audits, executionMode: "read-only" }; },
    listProposals() {
      return [
        { id: "p1", status: "pending_admin_review", title: "Review me" },
        { id: "p2", status: "rejected", title: "Do not return" }
      ];
    }
  };
  const adapter = createAutopilotBridgeAdapter({ nodeSecret, selfRecovery: recovery, developerAgent: developer });
  const result = await adapter.dispatch("PROPOSE_PATCH", {});
  assert.equal(result.ok, true);
  assert.equal(audits, 1);
  assert.equal(result.result.proposals.length, 1);
  assert.equal(result.result.proposals[0].id, "p1");
  assert.equal(result.result.sourceCodeWrites, "disabled");
  await adapter.dispatch("STOP_ALL", {});
});

test("unknown actions and invalid payloads are rejected", async () => {
  const recovery = { async run() { return {}; }, report() { return {}; } };
  const developer = { async auditOnce() { return {}; }, listProposals() { return []; } };
  const adapter = createAutopilotBridgeAdapter({ nodeSecret, selfRecovery: recovery, developerAgent: developer });
  assert.equal((await adapter.dispatch("RUN_SHELL", {})).ok, false);
  assert.equal((await adapter.dispatch("DIAGNOSE", null)).ok, false);
  await adapter.dispatch("STOP_ALL", {});
});

test("STOP_ALL calls the admin stop hook and closes the bridge", async () => {
  let stopped = 0;
  const recovery = { async run() { return {}; }, report() { return {}; } };
  const developer = { async auditOnce() { return {}; }, listProposals() { return []; } };
  const adapter = createAutopilotBridgeAdapter({
    nodeSecret, selfRecovery: recovery, developerAgent: developer,
    async onStopAll() { stopped++; }
  });
  const result = await adapter.dispatch("STOP_ALL", {});
  assert.equal(result.ok, true);
  assert.equal(stopped, 1);
  assert.equal(adapter.status().accepting, false);
  assert.equal((await adapter.dispatch("DIAGNOSE", {})).ok, false);
});

test("requires real recovery/developer exports and a strong secret", () => {
  assert.throws(() => createAutopilotBridgeAdapter({
    nodeSecret: "short",
    selfRecovery: { run() {}, report() {} },
    developerAgent: { auditOnce() {}, listProposals() {} }
  }), /32 belgidan/);
  assert.throws(() => createAutopilotBridgeAdapter({
    nodeSecret,
    selfRecovery: { run() {} },
    developerAgent: { auditOnce() {}, listProposals() {} }
  }), /report/);
});
