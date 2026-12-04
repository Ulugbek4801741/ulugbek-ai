"use strict";

const MAX_SPECIALISTS_PER_TASK = 2;

function uniqueRoles(roles) {
  return [...new Set((Array.isArray(roles) ? roles : [])
    .filter(role => typeof role === "string")
    .map(role => role.trim())
    .filter(Boolean))].slice(0, MAX_SPECIALISTS_PER_TASK);
}

function createUniversalChatOrchestrator(options = {}) {
  const fleet = options.fleet;
  const isModelConfigured = typeof options.isModelConfigured === "function"
    ? options.isModelConfigured
    : () => false;
  const enabled = options.enabled !== false;

  async function run(input = {}) {
    const task = typeof input.task === "string" ? input.task.trim() : "";
    if (!task) return { used: false, reason: "empty-task" };
    if (!enabled) return { used: false, reason: "parallel-chat-disabled" };
    if (!fleet || typeof fleet.runTask !== "function") return { used: false, reason: "specialist-fleet-unavailable" };
    if (!isModelConfigured()) return { used: false, reason: "model-not-configured" };

    const roles = uniqueRoles(input.roles);
    if (roles.length < 2) return { used: false, reason: "multiple-specialists-not-required", roles };

    try {
      const result = await fleet.runTask(task, {
        roles,
        evidence: Array.isArray(input.evidence) ? input.evidence.slice(0, 8) : [],
        context: input.context || null
      });
      if (!result || result.ok !== true || typeof result.reply !== "string" || !result.reply.trim()) {
        return { used: false, reason: "specialist-run-did-not-produce-answer", result: result || null };
      }
      if (Number(result.completedAgents) < 2) {
        return { used: false, reason: "parallel-quorum-not-reached", result };
      }
      return { used: true, reason: null, result };
    } catch (error) {
      return {
        used: false,
        reason: "specialist-run-failed",
        error: String(error && error.message || "Parallel agent xatosi").slice(0, 240)
      };
    }
  }

  function status() {
    const configured = Boolean(isModelConfigured());
    return {
      enabled: enabled && Boolean(fleet),
      ready: enabled && Boolean(fleet) && configured,
      mode: "bounded-parallel-specialists",
      maxSpecialistsPerTask: MAX_SPECIALISTS_PER_TASK,
      maxConcurrentSpecialistCalls: 2,
      requiresConfiguredModel: true,
      modelConfigured: configured,
      fallback: "single-universal-agent",
      externalActions: "disabled-unless-scoped-adapter-and-human-approval"
    };
  }

  return { run, status };
}

module.exports = { createUniversalChatOrchestrator, MAX_SPECIALISTS_PER_TASK };
