"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAgentFleet } = require("../modules/agent-fleet");

test("specialist fleet runs independent roles concurrently and synthesizes a result", async () => {
  let active = 0;
  let peak = 0;
  const fleet = createAgentFleet({
    maxAgents: 20,
    concurrency: 3,
    answer: async (prompt) => {
      if (prompt.includes("bosh koordinatorsiz")) {
        return { reply: "Koordinator sintezi: umumiy yechim.", modelUsed: "test-model", provider: "test" };
      }
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 20));
      active -= 1;
      const role = (prompt.match(/vaqtinchalik ([^ ]+)/) || [])[1] || "mutaxassis";
      return { reply: role + " tahlili tayyor.", modelUsed: "test-model", provider: "test" };
    }
  });

  const result = await fleet.runTask("Murakkab tizim muammosini tahlil qil va yechim taklif et.", {
    roles: ["researcher", "analyst", "verifier"]
  });

  assert.equal(result.ok, true);
  assert.equal(result.requestedAgents, 3);
  assert.equal(result.completedAgents, 3);
  assert.ok(peak > 1, "at least two specialists should overlap in execution");
  assert.match(result.reply, /umumiy yechim/);
  assert.equal(result.lifecycle, "ephemeral-agents-deleted-after-task");
  assert.equal(fleet.status().activeAgents, 0);
});

test("specialist fleet respects configured concurrency limit", async () => {
  let active = 0;
  let peak = 0;
  const fleet = createAgentFleet({
    maxAgents: 20,
    concurrency: 2,
    answer: async (prompt) => {
      if (prompt.includes("bosh koordinatorsiz")) return { reply: "Sintez." };
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 15));
      active -= 1;
      return { reply: "Mutaxassis xulosasi." };
    }
  });
  const result = await fleet.runTask("Murakkab muammoni batafsil tahlil qil.", {
    roles: ["researcher", "analyst", "engineer", "verifier"]
  });
  assert.equal(result.ok, true);
  assert.ok(peak <= 2, "active specialist calls must not exceed configured concurrency");
  assert.ok(peak >= 2, "configured parallel slots should be used");
});
