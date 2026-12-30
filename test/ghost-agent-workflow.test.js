"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPlan, markStage, verificationGate } = require("../modules/ghost-agent-workflow");

test("Ghost-inspired workflow creates bounded stages and safety invariants", () => {
  const plan = buildPlan("ULUGBEK AI kod modulini yangila");
  assert.ok(plan.stages.length <= 9);
  assert.ok(plan.stages.some(stage => stage.id === "write_branch"));
  assert.ok(plan.invariants.some(item => item.includes("main branch")));
  assert.ok(!plan.stages.some(stage => stage.id === "research"));
});

test("workflow includes research for documentation and source lookup tasks", () => {
  const plan = buildPlan("API docs manbalarini internetdan qidir");
  assert.ok(plan.stages.some(stage => stage.id === "research"));
});

test("workflow stage updates reject unknown stages and invalid states", () => {
  const plan = buildPlan("Oddiy vazifa");
  assert.equal(markStage(plan, "inspect", "completed", "Repo ko‘rildi").stages[0].status, "completed");
  assert.throws(() => markStage(plan, "missing", "completed"), /Noma’lum/);
  assert.throws(() => markStage(plan, "inspect", "running"), /holati/);
});

test("release gate requires CI, tests, and review", () => {
  assert.equal(verificationGate({ ci: "success", tests: "passed", review: "passed" }).passed, true);
  assert.equal(verificationGate({ ci: "success", tests: "passed" }).passed, false);
});
