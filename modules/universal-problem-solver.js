"use strict";

const MAX_ITERATIONS = 3;
const REQUIRED_STEPS = ["diagnose", "research", "design", "execute", "test"];
const HIGH_IMPACT_ACTIONS = new Set([
  "deploy_production", "restart_server", "change_secret", "change_permissions",
  "charge_payment", "delete_data", "migrate_data", "send_external_message"
]);


function cleanText(value, name, max = 4000) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(name + " must be a non-empty string");
  return value.trim().slice(0, max);
}


function createUniversalProblemSolver(options = {}) {
  const handlers = options.handlers || {};
  const maxIterations = Math.min(Math.max(Number(options.maxIterations) || MAX_ITERATIONS, 1), MAX_ITERATIONS);


  function plan(task, context = {}) {
    const normalized = cleanText(task, "task");
    const category = context.category || "general";
    return {
      task: normalized,
      category,
      createdAt: new Date().toISOString(),
      steps: [
        { id: "diagnose", title: "Muammoni aniqlash", status: "pending" },
        { id: "research", title: "Kerakli manbalarni izlash", status: "pending" },
        { id: "design", title: "Yechim va reja tuzish", status: "pending" },
        { id: "execute", title: "Ruxsat doirasida bajarish", status: "pending" },
        { id: "test", title: "Natijani tekshirish", status: "pending" },
        { id: "iterate", title: "Xatolarni tuzatish", status: "pending" },
        { id: "deliver", title: "Natijani topshirish", status: "pending" }
      ],
      safety: { approvalRequiredForHighImpact: true, highImpactActions: [...HIGH_IMPACT_ACTIONS] }
    };
  }


  async function solve(task, context = {}) {
    const workflow = plan(task, context);
    const history = [];
    const notes = [];
    const maxRounds = Math.min(Math.max(Number(context.maxIterations) || maxIterations, 1), MAX_ITERATIONS);
    let finalResult = null;
    let halted = false;

    for (const step of workflow.steps) {
      step.status = "running";
      if (step.id === "execute" && context.action && HIGH_IMPACT_ACTIONS.has(context.action) && context.approved !== true) {
        step.status = "blocked";
        step.reason = "Yuqori ta'sirli amal uchun foydalanuvchi tasdig'i talab qilinadi.";
        halted = true;
        break;
      }
      const handler = handlers[step.id];
      if (step.id === "iterate" && finalResult && finalResult.ok === true) {
        step.status = "skipped";
        step.reason = "Test muvaffaqiyatli; tuzatish va qayta test talab qilinmadi.";
        continue;
      }
      if (typeof handler !== "function") {
        step.status = "skipped";
        step.reason = "Adapter sozlanmagan; bu bosqich bajarilmadi.";
        notes.push(step.id + ": adapter sozlanmagan, bosqich bajarilmadi.");
        continue;
      }
      try {
        const input = { task: workflow.task, context, workflow, history, notes, step };
        if (step.id === "iterate") {
          let result = { ok: false, skipped: true, reason: "Tuzatish va qayta test yakunlanmadi." };
          for (let round = 1; round <= maxRounds; round++) {
            const correction = await handler({ ...input, round, previous: finalResult });
            history.push({ step: "iterate", round, result: correction });
            if (!correction || correction.ok !== true) {
              result = correction || { ok: false, reason: "Tuzatish adapteri natija bermadi." };
              continue;
            }
            const execution = await handlers.execute({ ...input, round, phase: "retest", correction });
            history.push({ step: "execute", round, phase: "retest", result: execution });
            const executionStep = workflow.steps.find(s => s.id === "execute");
            executionStep.status = execution && execution.ok === true ? "completed" : "needs_review";
            executionStep.result = execution;
            if (!execution || execution.ok !== true) {
              finalResult = execution;
              result = { ok: false, round, correction, execution, reason: "Qayta bajarish tasdiqlanmadi." };
              continue;
            }
            const retest = await handlers.test({ ...input, round, phase: "retest", correction, execution });
            history.push({ step: "test", round, phase: "retest", result: retest });
            finalResult = retest;
            const testStep = workflow.steps.find(s => s.id === "test");
            testStep.status = retest && retest.ok === true ? "completed" : "needs_review";
            testStep.result = retest;
            if (retest && retest.ok === true) {
              result = { ok: true, round, correction, execution, retest };
              break;
            }
            result = { ok: false, round, correction, execution, retest, reason: "Qayta test muvaffaqiyatsiz." };
          }
          step.status = result.ok === true ? "completed" : "needs_review";
          step.result = result;
          continue;
        }
        const result = await handler(input);
        history.push({ step: step.id, result });
        if (result && typeof result === "object" && Array.isArray(result.notes)) notes.push(...result.notes);
        if (step.id === "test") finalResult = result;
        step.status = result && typeof result === "object" && result.ok === true ? "completed" : "needs_review";
        step.result = result;
      } catch (error) {
        step.status = "failed";
        step.error = String(error && error.message || "Step failed").slice(0, 300);
        halted = true;
        break;
      }
    }
    const requiredCompleted = REQUIRED_STEPS.every(id => workflow.steps.some(s => s.id === id && s.status === "completed"));
    const failedStep = workflow.steps.some(s => ["failed", "needs_review", "blocked"].includes(s.status));
    const missingAdapters = workflow.steps.filter(s => s.status === "skipped").map(s => s.id);
    return {
      ok: !halted && requiredCompleted && !failedStep,
      task: workflow.task,
      workflow,
      history,
      notes,
      finalResult,
      missingAdapters,
      blocked: halted,
      limitations: ["Tashqi internet, fayl yozish, deploy va boshqa real amallar faqat tegishli adapter hamda ruxsat bo‘lsa ishlaydi."]
    };
  }

  return {
    plan,
    solve,
    status: () => ({
      ready: true,
      executionReady: REQUIRED_STEPS.every(id => typeof handlers[id] === "function"),
      requiredHandlers: [...REQUIRED_STEPS],
      maxIterations,
      handlers: Object.keys(handlers)
    })
  };
}


module.exports = { createUniversalProblemSolver, HIGH_IMPACT_ACTIONS: [...HIGH_IMPACT_ACTIONS] };
