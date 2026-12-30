"use strict";
(() => {
  const form = document.getElementById("developer-chat-form");
  if (!form) return;
  const input = document.getElementById("developer-chat-input");
  const log = document.getElementById("developer-chat-log");
  const status = document.getElementById("developer-chat-status");
  const send = document.getElementById("developer-chat-send");
  const addMessage = (kind, title, body) => {
    const item = document.createElement("article");
    item.className = "task-card";
    const heading = document.createElement("strong");
    heading.textContent = title;
    const content = document.createElement("p");
    content.textContent = body;
    item.append(heading, content);
    log.prepend(item);
  };
  const showTask = task => {
    if (!task) return;
    const state = {
      queued: "Navbatda",
      running: "Bajarilmoqda",
      completed: "Tahlil tayyor",
      failed: "Xato",
      blocked: "Xavfsizlik sababli to‘xtatildi",
      cancelled: "Bekor qilindi"
    }[task.status] || task.status;
    status.textContent = "Holat: " + state + (task.id ? " · " + task.id.slice(0, 8) : "");
    if (task.output) addMessage("assistant", "ULUGBEK AI · " + state, task.output);
    else if (task.error) addMessage("assistant", "ULUGBEK AI · " + state, task.error);
  };
  async function pollTask(id) {
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      const response = await fetch("/api/admin/tasks", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Vazifa holatini olib bo‘lmadi.");
      const task = (data.tasks || []).find(item => item.id === id);
      if (!task) continue;
      status.textContent = "Holat: " + (task.status === "completed" ? "Tahlil tayyor" : task.status === "failed" ? "Xato" : "Agent ishlayapti");
      if (["completed", "failed", "blocked", "cancelled"].includes(task.status)) {
        if (task.output) addMessage("assistant", "ULUGBEK AI · Natija", task.output);
        else if (task.error) addMessage("assistant", "ULUGBEK AI · Xabar", task.error);
        return;
      }
    }
    status.textContent = "Agent vazifasi davom etmoqda. Natijani Vazifalar bo‘limidan yangilang.";
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const prompt = input.value.trim();
    if (!prompt) return;
    send.disabled = true;
    addMessage("user", "Siz", prompt);
    input.value = "";
    status.textContent = "Buyruq agentga yuborilmoqda…";
    try {
      const response = await fetch("/api/admin/tasks", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "software-builder-agent", prompt })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Buyruq yuborilmadi.");
      status.textContent = "Vazifa navbatga qo‘shildi.";
      await pollTask(data.task.id);
    } catch (error) {
      status.textContent = "Xato: " + error.message;
    } finally {
      send.disabled = false;
      input.focus();
    }
  });
  status.textContent = "Tayyor. Dasturiy vazifani o‘zbekcha yozing.";
})();