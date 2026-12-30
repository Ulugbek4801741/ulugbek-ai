"use strict";

// Ghost-inspired, bounded workflow planner for ULUGBEK AI.
// This module plans and records safe stages; it never executes repository code.
const MAX_STAGES = 9;
const STAGE_DEFINITIONS = Object.freeze([
  { id: "inspect", label: "Loyihani va mavjud agentlarni tekshirish", safety: "read-only" },
  { id: "plan", label: "Vazifani bosqichlarga ajratish", safety: "read-only" },
  { id: "research", label: "Kerak bo‘lsa rasmiy hujjat va ochiq manbalarni izlash", safety: "read-only" },
  { id: "generate", label: "Orqaga mos kod patchini tayyorlash", safety: "proposal" },
  { id: "validate", label: "Fayl yo‘llari, hajm va formatni tekshirish", safety: "local-validation" },
  { id: "write_branch", label: "Faqat alohida GitHub ishchi tarmog‘iga yozish", safety: "branch-write" },
  { id: "pull_request", label: "Pull Request tayyorlash", safety: "review-required" },
  { id: "ci", label: "GitHub Actions testlarini kutish va natijani tekshirish", safety: "isolated-ci" },
  { id: "release_gate", label: "Merge va production deploy uchun alohida nazorat", safety: "human-approval" }
]);

function cleanPrompt(value) {
  return String(value || "").replace(/[\\u0000-\\u001f]/g, " ").trim().slice(0, 2500);
}

function buildPlan(prompt) {
  const task = cleanPrompt(prompt);
  if (!task) throw new TypeError("Vazifa matni bo‘sh.");
  const researchRequired = /\\b(internet|izla|qidir|manba|hujjat|api|kutubxona|library|docs)\\b/i.test(task);
  const selected = STAGE_DEFINITIONS.filter(stage =>
    stage.id !== "research" || researchRequired
  ).slice(0, MAX_STAGES);
  return {
    workflow: "ghost-inspired-safe-coding",
    taskPreview: task.slice(0, 180),
    stages: selected.map((stage, index) => ({
      ...stage,
      order: index + 1,
      status: "planned"
    })),
    invariants: [
      "main branchga to‘g‘ridan-to‘g‘ri yozilmaydi",
      "repo ichidagi kod Render web processida ishga tushirilmaydi",
      "maxfiy fayllar va kalitlar o‘qilmaydi",
      "CI muvaffaqiyati tekshirilmaguncha natija tasdiqlangan deyilmaydi",
      "production deploy va ma’lumotlarni o‘chirish alohida ruxsat talab qiladi"
    ]
  };
}

function markStage(plan, stageId, status, detail) {
  if (!plan || !Array.isArray(plan.stages)) throw new TypeError("Workflow rejasi noto‘g‘ri.");
  if (!["completed", "pending", "blocked", "failed"].includes(status)) {
    throw new TypeError("Workflow holati noto‘g‘ri.");
  }
  const stage = plan.stages.find(item => item.id === stageId);
  if (!stage) throw new TypeError("Noma’lum workflow bosqichi: " + stageId);
  stage.status = status;
  if (detail) stage.detail = String(detail).slice(0, 240);
  return plan;
}

function verificationGate(checks = {}) {
  const ci = checks.ci === "success";
  const review = checks.review === "passed";
  const tests = checks.tests === "passed";
  return {
    passed: ci && review && tests,
    status: ci && review && tests ? "verified" : "pending_or_blocked",
    checks: { ci, review, tests },
    note: ci && review && tests
      ? "CI, test va kod ko‘rigi tasdiqlandi."
      : "CI, test va kod ko‘rigining barchasi tasdiqlanmaguncha release tasdiqlanmaydi."
  };
}

module.exports = { STAGE_DEFINITIONS, buildPlan, markStage, verificationGate };
