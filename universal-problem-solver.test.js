"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createUniversalProblemSolver } = require("./modules/universal-problem-solver");

test("solver builds a seven-step plan", () => {
  const solver = createUniversalProblemSolver();
  const plan = solver.plan("Sayt ishlamayapti");
  assert.equal(plan.steps.length, 7);
  assert.equal(plan.steps[0].id, "diagnose");
  assert.equal(plan.steps.at(-1).id, "deliver");
});

test("solver stops before high-impact action without explicit approval", async () => {
  const solver = createUniversalProblemSolver({ handlers: { diagnose: async () => ({ ok: true }) } });
  const result = await solver.solve("production deploy", { action: "deploy_production", approved: false });
  assert.equal(result.blocked, true);
  assert.equal(result.workflow.steps.find(s => s.id === "execute").status, "blocked");
  assert.equal(result.ok, false);
});

test("missing execution adapter is reported as incomplete, not success", async () => {
  const solver = createUniversalProblemSolver({ handlers: {
    diagnose: async () => ({ ok: true }), research: async () => ({ ok: true }), design: async () => ({ ok: true }), test: async () => ({ ok: true })
  } });
  const result = await solver.solve("Test task");
  assert.equal(result.workflow.steps.find(s => s.id === "execute").status, "skipped");
  assert.ok(result.missingAdapters.includes("execute"));
  assert.equal(result.ok, false);
});

test("solver succeeds only when required handlers explicitly return ok", async () => {
  const solver = createUniversalProblemSolver({ handlers: {
    diagnose: async () => ({ ok: true }), research: async () => ({ ok: true }), design: async () => ({ ok: true }),
    execute: async () => ({ ok: true, output: "done" }), test: async () => ({ ok: true, passed: 1 })
  } });
  const result = await solver.solve("Test task");
  assert.equal(result.ok, true);
  assert.equal(result.missingAdapters.includes("execute"), false);
  assert.equal(solver.status().executionReady, true);
});

test("test failure keeps the task from being reported successful", async () => {
  const solver = createUniversalProblemSolver({ handlers: {
    diagnose: async () => ({ ok: true }), research: async () => ({ ok: true }), design: async () => ({ ok: true }),
    execute: async () => ({ ok: true }), test: async () => ({ ok: false, error: "regression" })
  } });
  const result = await solver.solve("Test task");
  assert.equal(result.workflow.steps.find(s => s.id === "test").status, "needs_review");
  assert.equal(result.ok, false);
});

test("failed test is fixed, executed again, and retested before success", async () => {
  let tests = 0, executions = 0, fixes = 0;
  const solver = createUniversalProblemSolver({ handlers: {
    diagnose: async () => ({ ok: true }), research: async () => ({ ok: true }), design: async () => ({ ok: true }),
    execute: async ({ phase }) => { executions++; return { ok: true, phase: phase || "initial" }; },
    test: async ({ phase }) => { tests++; return { ok: phase === "retest" && tests === 2, phase }; },
    iterate: async () => { fixes++; return { ok: true, fix: "patched" }; }
  } });
  const result = await solver.solve("Fix and verify");
  assert.equal(result.ok, true);
  assert.equal(fixes, 1);
  assert.equal(executions, 2);
  assert.equal(tests, 2);
  assert.equal(result.workflow.steps.find(s => s.id === "test").status, "completed");
});

test("iteration is bounded to three attempts", async () => {
  let attempts = 0;
  const solver = createUniversalProblemSolver({ handlers: { iterate: async () => { attempts++; return { ok: false }; } }, maxIterations: 99 });
  await solver.solve("Improve solution");
  assert.equal(attempts, 3);
});

test("rejects empty task", () => {
  const solver = createUniversalProblemSolver();
  assert.throws(() => solver.plan(" "), /non-empty string/);
});
