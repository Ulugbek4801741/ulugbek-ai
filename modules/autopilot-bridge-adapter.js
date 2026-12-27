"use strict";

const crypto = require("node:crypto");
const { createSystemBridge } = require("./system-bridge");

const ALLOWED_ACTIONS = new Set(["DIAGNOSE", "PROPOSE_PATCH", "STOP_ALL"]);

function createAutopilotBridgeAdapter(options = {}) {
  const { selfRecovery, developerAgent } = options;
  const nodeSecret = String(options.nodeSecret || "");
  const onStopAll = typeof options.onStopAll === "function" ? options.onStopAll : async () => {};
  if (!selfRecovery || typeof selfRecovery.run !== "function" || typeof selfRecovery.report !== "function") {
    throw new TypeError("Self-recovery modulining run() va report() funksiyalari kerak.");
  }
  if (!developerAgent || typeof developerAgent.auditOnce !== "function" ||
      typeof developerAgent.listProposals !== "function") {
    throw new TypeError("Developer Agent auditOnce() va listProposals() funksiyalarini eksport qilishi kerak.");
  }
  if (nodeSecret.length < 32) throw new TypeError("ULUGBEK_SYSTEM_BRIDGE_SECRET kamida 32 belgidan iborat bo‘lishi kerak.");

  // This credential is generated in memory and never returned by the adapter.
  // Public admin routes must authenticate with requireAdmin before dispatch().
  const internalAdminKey = crypto.randomBytes(32).toString("hex");
  const adminKeyHash = crypto.createHash("sha256").update(internalAdminKey, "utf8").digest("hex");
  let adapter;
  const bridge = createSystemBridge({
    adminKeyHash,
    nodeSecret,
    maxQueueSize: 10,
    processTask: (step, payload) => adapter.handleQueuedTask(step, payload)
  });

  async function handleQueuedTask(step, payload) {
    if (step === "DIAGNOSE") {
      const status = await selfRecovery.run();
      return { status, report: selfRecovery.report() };
    }
    if (step === "PROPOSE_PATCH") {
      // Existing Developer Agent is read-only: it audits and records reviewable
      // proposals. It does not write patches, commit, merge, or deploy.
      const audit = await developerAgent.auditOnce();
      const proposals = developerAgent.listProposals()
        .filter(item => item.status === "pending_admin_review")
        .slice(0, 20);
      return {
        audit,
        proposals,
        executionMode: "read-only-audit-and-reviewable-proposals",
        sourceCodeWrites: "disabled",
        gitPushMerge: "disabled",
        productionDeployment: "disabled"
      };
    }
    throw new Error("Qo‘llab-quvvatlanmaydigan SystemBridge buyrug‘i.");
  }

  async function dispatch(action, payload = {}) {
    if (!ALLOWED_ACTIONS.has(action)) return { ok: false, error: "Noma’lum yoki ruxsat etilmagan buyruq." };
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return { ok: false, error: "Buyruq payload'i JSON obyekt bo‘lishi kerak." };
    }

    if (action === "STOP_ALL") {
      let stopError = null;
      try {
        await onStopAll();
      } catch (error) {
        stopError = String(error && error.message || "Agentlarni to‘xtatishda xato.").slice(0, 240);
      }
      const bridgeStop = await bridge.stop({ adminKey: internalAdminKey, timeoutMs: 5_000, discardPending: true });
      return {
        ok: !stopError && bridgeStop.ok,
        action,
        agentsStopped: !stopError,
        bridge: bridgeStop,
        ...(stopError ? { error: stopError } : {})
      };
    }

    const timestamp = Date.now() / 1000;
    const nonce = crypto.randomBytes(18).toString("hex");
    const proof = bridge.createProof(action, payload, timestamp, nonce);
    const queued = bridge.submitTask({
      adminKey: internalAdminKey,
      step: action,
      payload,
      timestamp,
      nonce,
      proof
    });
    if (!queued.ok) return { ok: false, action, error: queued.error };
    const completion = await queued.completion;
    return {
      ok: completion.ok,
      action,
      taskId: queued.id,
      ...(completion.ok ? { result: completion.output } : { error: completion.error }),
      bridge: bridge.status()
    };
  }

  adapter = { dispatch, handleQueuedTask, status: () => bridge.status() };
  return adapter;
}

module.exports = { createAutopilotBridgeAdapter, ALLOWED_ACTIONS };
