"use strict";

// Coordinates existing, bounded ULUGBEK AI workers in one process.
// Independent read-only checks run concurrently. This module never edits code,
// executes shell commands, merges branches, or deploys production.
function createAgentOrchestrator(options = {}) {
  const selfRecovery = options.selfRecovery;
  const developerAgent = options.developerAgent;
  const adminAutopilot = options.adminAutopilot;
  const learningWorker = options.learningWorker;
  const intervalMs = Math.max(60_000, Number(options.intervalMs) || 15 * 60_000);
  const now = typeof options.now === "function" ? options.now : () => Date.now();

  for (const [name, value, methods] of [
    ["selfRecovery", selfRecovery, ["run", "report"]],
    ["developerAgent", developerAgent, ["auditOnce", "listProposals", "status"]],
    ["adminAutopilot", adminAutopilot, ["checkOnce", "status"]],
    ["learningWorker", learningWorker, ["status"]]
  ]) {
    if (!value || methods.some(method => typeof value[method] !== "function")) {
      throw new TypeError(name + " modulining kerakli metodlari mavjud emas.");
    }
  }

  let timer = null;
  let started = false;
  let busy = false;
  let currentRun = null;
  let state = {
    enabled: false, running: false, startedAt: null, lastRunAt: null,
    lastSuccessAt: null, lastError: null, cycles: 0, lastResults: null
  };

  function snapshot() {
    return {
      ...state,
      running: busy,
      workers: {
        watchdog: adminAutopilot.status(),
        developerAgent: developerAgent.status(),
        learningWorker: learningWorker.status(),
        selfRecovery: selfRecovery.status ? selfRecovery.status() : null
      },
      safety: {
        parallelIndependentChecks: true,
        maxOrchestratorRuns: 1,
        sourceCodeWrites: "disabled",
        shellExecution: "disabled",
        gitPushMerge: "disabled",
        productionDeployment: "human-approval-required",
        tests: "run-by-github-ci-not-by-web-process"
      }
    };
  }

  async function runCycle() {
    if (busy) return { ok: false, skipped: true, reason: "cycle_already_running", status: snapshot() };
    busy = true;
    state.running = true;
    state.lastRunAt = new Date(now()).toISOString();

    const tasks = {
      diagnostics: () => selfRecovery.run(),
      repositoryAudit: () => developerAgent.auditOnce(),
      watchdog: () => adminAutopilot.checkOnce(),
      learningSnapshot: () => Promise.resolve(learningWorker.status())
    };

    try {
      const names = Object.keys(tasks);
      const settled = await Promise.allSettled(names.map(name => Promise.resolve().then(tasks[name])));
      const results = {};
      for (let index = 0; index < names.length; index++) {
        const item = settled[index];
        results[names[index]] = item.status === "fulfilled"
          ? { ok: true, data: item.value }
          : { ok: false, error: String(item.reason && item.reason.message || "Agent xatosi").slice(0, 240) };
      }
      const proposals = developerAgent.listProposals()
        .filter(item => item.status === "pending_admin_review").slice(0, 20);
      const failed = Object.values(results).filter(item => !item.ok).length;
      state.lastResults = {
        completedAt: new Date(now()).toISOString(),
        results,
        pendingProposals: proposals,
        summary: { totalAgents: names.length, completed: names.length - failed, failed }
      };
      state.lastError = failed ? "Bir yoki bir nechta agent tekshiruvi xato bilan tugadi." : null;
      state.lastSuccessAt = failed ? state.lastSuccessAt : state.lastResults.completedAt;
      state.cycles += 1;
      return { ok: failed === 0, ...state.lastResults };
    } finally {
      busy = false;
      state.running = false;
    }
  }

  function schedule() {
    if (!started) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      try { await runCycle(); }
      catch (error) { state.lastError = String(error.message || "Orchestrator xatosi").slice(0, 240); }
      schedule();
    }, intervalMs);
    if (typeof timer.unref === "function") timer.unref();
  }

  async function start() {
    if (started) return snapshot();
    started = true;
    state.enabled = true;
    state.startedAt = state.startedAt || new Date(now()).toISOString();
    await runCycle();
    schedule();
    return snapshot();
  }

  function stop() {
    started = false;
    state.enabled = false;
    if (timer) clearTimeout(timer);
    timer = null;
    return snapshot();
  }

  return { start, stop, runCycle, status: snapshot };
}

module.exports = { createAgentOrchestrator };
