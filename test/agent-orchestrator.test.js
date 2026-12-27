"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAgentOrchestrator } = require("../modules/agent-orchestrator");

function makeDeps() {
  const calls = [];
  const selfRecovery = {
    async run() { calls.push("diagnostics"); await new Promise(resolve => setTimeout(resolve, 15)); return { status: "healthy" }; },
    report() { return { status: "healthy" }; },
    status() { return { status: "healthy" }; }
  };
  const developerAgent = {
    async auditOnce() { calls.push("audit"); await new Promise(resolve => setTimeout(resolve, 15)); return { cycles: 1 }; },
    listProposals() { return [{ id: "p1", status: "pending_admin_review" }]; },
    status() { return { enabled: true, running: false }; }
  };
  const adminAutopilot = {
    async checkOnce() { calls.push("watchdog"); await new Promise(resolve => setTimeout(resolve, 15)); return { enabled: true }; },
    status() { return { enabled: true }; }
  };
  const learningWorker = { status() { calls.push("learning-status"); return { enabled: true }; } };
  return { deps: { selfRecovery, developerAgent, adminAutopilot, learningWorker, intervalMs: 60_000 }, calls };
}

test("orchestrator runs independent checks and audit concurrently", async () => {
  const { deps, calls } = makeDeps();
  const orchestrator = createAgentOrchestrator(deps);
  const result = await orchestrator.runCycle();
  assert.equal(result.ok, true);
  assert.deepEqual(new Set(calls), new Set(["diagnostics", "audit", "watchdog", "learning-status"]));
  assert.equal(result.pendingProposals.length, 1);
  assert.equal(result.summary.completed, 4);
});

test("orchestrator prevents overlapping cycles", async () => {
  const { deps } = makeDeps();
  const orchestrator = createAgentOrchestrator(deps);
  const first = orchestrator.runCycle();
  const second = await orchestrator.runCycle();
  assert.equal(second.skipped, true);
  await first;
  assert.equal(orchestrator.status().running, false);
});

test("orchestrator start is idempotent and stop clears schedule", async () => {
  const { deps } = makeDeps();
  const orchestrator = createAgentOrchestrator(deps);
  await orchestrator.start();
  await orchestrator.start();
  assert.equal(orchestrator.status().enabled, true);
  orchestrator.stop();
  assert.equal(orchestrator.status().enabled, false);
});
