"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createUniversalChatOrchestrator, DEFAULT_MAX_SPECIALISTS_PER_TASK } = require("../modules/universal-chat-orchestrator");

test("parallel chat fans out to a bounded set of specialists when a model is configured", async () => {
  let calls = 0;
  let received;
  const orchestrator = createUniversalChatOrchestrator({
    enabled: true,
    isModelConfigured: () => true,
    fleet: {
      runTask: async (task, options) => {
        calls += 1;
        received = { task, options };
        return { ok: true, reply: "Tekshirilgan umumiy javob.", completedAgents: options.roles.length, requestedAgents: options.roles.length, roles: options.roles, qualityGate: { publishable: true, reviewPassed: true } };
      }
    }
  });
  const result = await orchestrator.run({
    task: "Murakkab dastur muammosini tahlil qil",
    roles: ["software-builder-agent", "qa-agent", "security-agent", "research-agent"],
    evidence: Array.from({ length: 12 }, (_, i) => ({ title: "source-" + i })),
    context: { language: "uz" }
  });
  assert.equal(calls, 1);
  assert.equal(result.used, true);
  assert.equal(received.task, "Murakkab dastur muammosini tahlil qil");
  assert.equal(received.options.roles.length, DEFAULT_MAX_SPECIALISTS_PER_TASK);
  assert.equal(received.options.evidence.length, 8);
  assert.deepEqual(received.options.roles, ["software-builder-agent", "qa-agent", "security-agent"]);
});

test("parallel chat does not pretend to run specialists when no model is configured", async () => {
  let calls = 0;
  const orchestrator = createUniversalChatOrchestrator({
    isModelConfigured: () => false,
    fleet: { runTask: async () => { calls += 1; return {}; } }
  });
  const result = await orchestrator.run({ task: "Vazifani bajar", roles: ["researcher", "verifier"] });
  assert.equal(result.used, false);
  assert.equal(result.reason, "model-not-configured");
  assert.equal(calls, 0);
  assert.equal(orchestrator.status().ready, false);
});

test("parallel chat falls back unless at least two specialists complete", async () => {
  const orchestrator = createUniversalChatOrchestrator({
    isModelConfigured: () => true,
    fleet: { runTask: async () => ({ ok: true, reply: "Bitta javob", completedAgents: 1, requestedAgents: 2, qualityGate: { publishable: true } }) }
  });
  const result = await orchestrator.run({ task: "Tahlil", roles: ["researcher", "verifier"] });
  assert.equal(result.used, false);
  assert.equal(result.reason, "parallel-quorum-not-reached");
});

test("parallel chat can be disabled without calling the fleet", async () => {
  let calls = 0;
  const orchestrator = createUniversalChatOrchestrator({
    enabled: false,
    isModelConfigured: () => true,
    fleet: { runTask: async () => { calls += 1; return {}; } }
  });
  const result = await orchestrator.run({ task: "Tahlil", roles: ["researcher", "verifier"] });
  assert.equal(result.reason, "parallel-chat-disabled");
  assert.equal(calls, 0);
});

test("specialist count can be configured but remains safely bounded", async () => {
  const calls = [];
  const orchestrator = createUniversalChatOrchestrator({
    enabled: true,
    maxSpecialistsPerTask: 4,
    isModelConfigured: () => true,
    fleet: {
      runTask: async (task, options) => {
        calls.push(options.roles);
        return { ok: true, reply: "Tekshirilgan javob.", completedAgents: options.roles.length, requestedAgents: options.roles.length, roles: options.roles, qualityGate: { publishable: true, reviewPassed: true } };
      }
    }
  });
  const result = await orchestrator.run({ task: "Murakkab vazifa", roles: ["researcher", "analyst", "qa-agent", "security-agent", "legal-agent"] });
  assert.equal(orchestrator.status().maxSpecialistsPerTask, 4);
  assert.equal(result.used, true);
  assert.deepEqual(calls[0], ["researcher", "analyst", "qa-agent", "security-agent"]);
});

test("parallel chat rejects specialist output when independent quality gate fails", async () => {
  const orchestrator = createUniversalChatOrchestrator({
    isModelConfigured: () => true,
    fleet: {
      runTask: async () => ({
        ok: true,
        reply: "Tekshirilmagan javob.",
        completedAgents: 2,
        requestedAgents: 2,
        qualityGate: { publishable: false, reviewPassed: false }
      })
    }
  });
  const result = await orchestrator.run({ task: "Murakkab tahlil", roles: ["researcher", "verifier"] });
  assert.equal(result.used, false);
  assert.equal(result.reason, "quality-gate-not-passed");
});
