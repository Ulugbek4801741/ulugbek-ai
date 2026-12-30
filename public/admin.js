"use strict";
const $ = (id) => document.getElementById(id);
async function request(path, options = {}) {
  const response = await fetch(path, { ...options, credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", ...(options.headers || {}) } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "So‘rov bajarilmadi.");
  return body;
}
function metric(label, value) {
  const card = document.createElement("article"); card.className = "metric";
  const title = document.createElement("span"); title.textContent = label;
  const val = document.createElement("strong"); val.textContent = String(value);
  card.append(title, val); return card;
}
function showDashboard(show) { $("login-card").hidden = show; $("dashboard").hidden = !show; $("status").textContent = show ? "Himoyalangan sessiya" : "Kirish talab qilinadi"; }
async function loadOverview() {
  const data = await request("/api/admin/overview");
  const modelInfo = data.model && typeof data.model === "object" ? data.model : {};
  const modelName = modelInfo.model || data.modelName || "Noma’lum model";
  const modelProvider = modelInfo.provider || data.modelProvider || "provayder noma’lum";
  const modelLabel = data.aiConfigured ? String(modelName) + " · " + String(modelProvider) : "Ulanmagan";
  $("cards").replaceChildren(
    metric("Server ishlash vaqti", Math.floor(data.uptimeSeconds / 60) + " daqiqa"),
    metric("Node.js", data.nodeVersion),
    metric("AI modeli", modelLabel),
    metric("Navbatdagi vazifalar", data.queuedTasks ?? 0),
    metric("Ishlayotgan vazifalar", data.runningTasks ?? 0),
    metric("Xotira (RSS)", Math.round(data.memory.rssBytes / 1024 / 1024) + " MB")
  );
  const aiStatus = $("ai-connection-status");
  if (aiStatus) {
    const configured = data.aiConfigured === true;
    aiStatus.replaceChildren(
      metric("Ulanish holati", configured ? "Sozlangan" : "Ulanmagan"),
      metric("Provayder", data.modelProvider || data.model?.provider || "Aniqlanmagan"),
      metric("Model", data.modelName || data.model?.model || "Tanlanmagan"),
      metric("API kaliti", configured ? "Server sozlamasida mavjud" : "Sozlanmagan yoki noto‘g‘ri")
    );
    $("ai-connection-message").textContent = configured
      ? "Server AI provayder sozlanganini tasdiqladi. Bu belgi API so‘rovi muvaffaqiyatli bajarilganini o‘zi tasdiqlamaydi."
      : "AI API hali sozlanmagan. Render Environment’da OPENAI_API_KEY ni xavfsiz kiriting va serverni qayta ishga tushiring.";
  }
  $("details").textContent = JSON.stringify(data, null, 2);
}
async function loadLanguageCorpusReview() {
  const [statusData,queueData]=await Promise.all([
    request("/api/admin/language-corpus/status"),
    request("/api/admin/language-corpus/review-queue")
  ]);
  const corpus=statusData.corpus||{};
  $("language-corpus-review-summary").replaceChildren(
    metric("Manbalar",corpus.sources??0),
    metric("Ombordagi noyob gaplar (PostgreSQL)",corpus.unique_sentences??0),
    metric("Tekshiruvdagi fakt manbalari",corpus.pending_factual_review_sources??0),
    metric("Tasdiqlangan fakt manbalari",corpus.approved_factual_sources??0)
  );
  const list=$("language-corpus-review-queue");
  list.replaceChildren();
  const items=Array.isArray(queueData.items)?queueData.items:[];
  if(!items.length){list.textContent="Hozircha administrator ko‘rigini kutayotgan Wikipedia manbasi yo‘q.";return;}
  for(const item of items){
    const card=document.createElement("article");card.className="task-card";
    addText(card,"strong",String(item.title||"Nomsiz manba")+" · "+String(item.language||""));
    addText(card,"small",String(item.author||item.attribution||"Muallif ko‘rsatilmagan")+" · "+String(item.license||"Litsenziya noma’lum"));
    const source=document.createElement("a");source.href=String(item.source||"");source.textContent="Asl maqolani ochish";source.target="_blank";source.rel="noopener noreferrer";card.append(source);
    if(item.licenseUrl&&/^https:\/\//i.test(item.licenseUrl)){const license=document.createElement("a");license.href=item.licenseUrl;license.textContent="Litsenziyani ko‘rish";license.target="_blank";license.rel="noopener noreferrer";card.append(license);}
    addText(card,"p",String(item.content||"").slice(0,650)+(String(item.content||"").length>650?"…":""));
    const actions=document.createElement("div");actions.className="task-actions";
    const approve=document.createElement("button");approve.textContent="Tasdiqlash va qidiruvga qo‘shish";
    const reject=document.createElement("button");reject.className="secondary";reject.textContent="Rad etish";
    approve.addEventListener("click",async()=>{
      approve.disabled=true;reject.disabled=true;
      try{const result=await request("/api/admin/language-corpus/review",{method:"POST",body:JSON.stringify({sourceId:item.sourceId,decision:"approve"})});$("language-corpus-review-message").textContent=result.note||"Manba tasdiqlandi.";await loadLanguageCorpusReview();}
      catch(error){$("language-corpus-review-message").textContent=error.message;approve.disabled=false;reject.disabled=false;}
    });
    reject.addEventListener("click",async()=>{
      if(!window.confirm("Ushbu manbani rad etasizmi?"))return;
      approve.disabled=true;reject.disabled=true;
      try{const result=await request("/api/admin/language-corpus/review",{method:"POST",body:JSON.stringify({sourceId:item.sourceId,decision:"reject"})});$("language-corpus-review-message").textContent=result.note||"Manba rad etildi.";await loadLanguageCorpusReview();}
      catch(error){$("language-corpus-review-message").textContent=error.message;approve.disabled=false;reject.disabled=false;}
    });
    actions.append(approve,reject);card.append(actions);list.append(card);
  }
}
async function loadLanguageLearningStatus() {
  const data = await request("/api/language/status");
  const training = data.languageLearning || {};
  const model = training.modelType || data.language?.modelType || "Noma’lum";
  $("language-learning-status").replaceChildren(
    metric("Til modeli", model),
    metric("Korpus manbalari", training.corpusSources ?? training.sourceCount ?? "—"),
    metric("O‘rganilgan gaplar", training.sentenceCount ?? "—"),
    metric("O‘zbekcha lug‘at birliklari", training.languages?.uz?.vocabularySize ?? 0),
    metric("Inglizcha lug‘at birliklari", training.languages?.en?.vocabularySize ?? 0),
    metric("Ruscha lug‘at birliklari", training.languages?.ru?.vocabularySize ?? 0),
    metric("Modelga ajratilgan o‘quv gaplari", training.trainingSentenceCount ?? "—"),
    metric("Oxirgi o‘qitish", training.lastRunAt ? new Date(training.lastRunAt).toLocaleString() : "—"),
    metric("Neyron vaznlar", training.neuralWeightsTrained ? "O‘qitilgan" : "Hali o‘qitilmagan"),
    metric("Fon o‘rganuvchi", training.enabled ? (training.running ? "Ishlamoqda" : "Faol") : "To‘xtagan"),
    metric("Oxirgi xato", training.lastError || "Yo‘q"),
    metric("YouTube nutq transkripsiyasi", data.youtube?.autoCaptionTranscripts ? "Avtomatik subtitrlar mavjud bo‘lsa ishlaydi" : "Subtitr bilan cheklangan"),
    metric("Parallel korpus so‘rovlari", training.openSources?.maxConcurrentRequests ?? "—"),
    metric("Oxirgi yig‘ish tezligi", training.openSources?.lastSyncMetrics?.entriesPerMinute != null ? training.openSources.lastSyncMetrics.entriesPerMinute + " manba/daq." : "Hali o‘lchanmagan"),
    metric("Brauzer nutqni tanish", (window.SpeechRecognition || window.webkitSpeechRecognition) ? "Mavjud" : "Qo‘llanmaydi"),
    metric("Ovoz chiqarish", window.speechSynthesis ? "Mavjud" : "Qo‘llanmaydi")
  );
}
async function loadAutopilot() {
  const data = await request("/api/admin/autopilot/status");
  const status = data.autopilot || {};
  const monitored = status.monitored || {};
  $("autopilot-status").replaceChildren(
    metric("Watchdog", status.enabled ? (status.quarantined ? "Karantin" : "Faol") : "To‘xtagan"),
    metric("Oxirgi tekshiruv", status.lastCheckAt ? new Date(status.lastCheckAt).toLocaleString() : "—"),
    metric("Oxirgi sog‘lom holat", status.lastHealthyAt ? new Date(status.lastHealthyAt).toLocaleString() : "—"),
    metric("Xato ketma-ketligi", status.consecutiveErrors ?? 0),
    metric("Qayta tiklash urinishlari", (status.restartAttempts ?? 0) + " / " + (status.maxRestarts ?? 2)),
    metric("Developer Agent", monitored.developerAgent?.enabled ? "Faol" : "To‘xtagan"),
    metric("Learning Worker", monitored.learningWorker?.enabled ? "Faol" : "To‘xtagan"),
    metric("Navbatdagi vazifalar", monitored.queuedTasks ?? 0)
  );
  const events = $("autopilot-events");
  events.replaceChildren();
  const entries = status.recentEvents || [];
  if (!entries.length) events.textContent = "Hozircha hodisa yo‘q.";
  for (const item of entries) {
    const card = document.createElement("article"); card.className = "task-card";
    addText(card, "strong", item.type || "event");
    addText(card, "p", item.at + " · " + (item.detail || ""));
    events.append(card);
  }
  $("autopilot-message").textContent = status.quarantined
    ? "Agentlar karantinda: " + (status.quarantineReason || "xavfsizlik tekshiruvi")
    : (status.lastError ? "Oxirgi xato: " + status.lastError : status.note || "");
}
async function loadSafety() {
  const [policyData, runtimeData, eventData] = await Promise.all([
    request("/api/security/policy"),
    request("/api/admin/safety/status"),
    request("/api/admin/safety/events?limit=50")
  ]);
  const runtime = runtimeData.shield || {};
  $("safety-runtime").replaceChildren(
    metric("Qayd etilgan hodisalar (xotirada)", runtime.eventCount ?? 0),
    metric("Karantindagi sessiyalar", runtime.quarantinedSessions ?? 0),
    metric("Shubhali so‘rov chegarasi", runtime.suspiciousRequestThreshold ?? 3),
    metric("Kuzatuv oynasi", (runtime.windowMinutes ?? 10) + " daqiqa")
  );
  const quarantineList = $("safety-quarantines");
  quarantineList.replaceChildren();
  const quarantines = runtimeData.quarantines || [];
  if (!quarantines.length) quarantineList.textContent = "Faol karantin yo‘q.";
  for (const item of quarantines) {
    const card = document.createElement("article"); card.className = "task-card";
    addText(card, "strong", "Sessiya: " + item.sessionHash);
    addText(card, "p", "Vaqt: " + item.at + " · Sabab: " + (item.reason || "aniqlanmagan"));
    const release = document.createElement("button"); release.className = "secondary"; release.textContent = "Karantinni bekor qilish";
    release.addEventListener("click", async () => {
      const reason = window.prompt("Tekshiruv sababi (majburiy emas):", "admin_review") || "admin_review";
      release.disabled = true;
      try { await request("/api/admin/safety/quarantines/" + encodeURIComponent(item.sessionHash) + "/release", { method: "POST", body: JSON.stringify({ reason }) }); await loadSafety(); }
      catch (error) { $("safety-summary").textContent = error.message; release.disabled = false; }
    });
    card.append(release); quarantineList.append(card);
  }
  const eventList = $("safety-events");
  eventList.replaceChildren();
  const events = eventData.events || [];
  if (!events.length) eventList.textContent = "Hozircha xavfsizlik hodisasi qayd etilmagan.";
  for (const event of events) {
    const card = document.createElement("article"); card.className = "task-card";
    addText(card, "strong", (event.severity || "info").toUpperCase() + " · " + (event.type || "event"));
    addText(card, "p", event.at + " · " + (event.reason || "unspecified"));
    addText(card, "small", "Sessiya: " + (event.sessionHash || "—") + " · IP izi: " + (event.ipHash || "—") + " · Matn uzunligi: " + (event.messageLength ?? 0));
    eventList.append(card);
  }
  const data = policyData;
  const policy = data.policy || {};
  const summary = $("safety-summary");
  summary.replaceChildren();
  addText(summary, "strong", "Siyosat v" + (policy.version || "noma’lum"));
  addText(summary, "p", "Bajarish holati: " + (policy.executionEnabled ? "yoqilgan" : "tashqi bajarish o‘chiq"));
  addText(summary, "p", policy.note || "Izoh mavjud emas.");
  const list = $("safety-rules");
  list.replaceChildren();
  for (const rule of (Array.isArray(policy.rules) ? policy.rules : [])) {
    const card = document.createElement("article"); card.className = "task-card";
    addText(card, "strong", (rule.severity || "info").toUpperCase() + " · " + (rule.id || "qoida"));
    addText(card, "p", rule.rule || "");
    list.append(card);
  }
  if (!list.childElementCount) list.textContent = "Qoidalar ro‘yxati mavjud emas.";
}
function addText(parent, tag, value, cls) {
  const node = document.createElement(tag); node.textContent = value || "";
  if (cls) node.className = cls;
  parent.append(node); return node;
}
function renderTask(task) {
  const card = document.createElement("article"); card.className = "task-card";
  const top = document.createElement("div"); top.className = "task-top";
  addText(top, "strong", task.roleLabel + " · " + task.status);
  addText(top, "small", new Date(task.createdAt).toLocaleString());
  card.append(top);
  addText(card, "p", task.prompt, "task-prompt-text");
  if (task.error) addText(card, "p", "Xato: " + task.error, "error");
  if (task.output) addText(card, "pre", task.output, "task-output");
  addText(card, "p", "Ko‘rib chiqish: " + task.approvalStatus + (task.tests ? " · Sinov: " + task.tests.status : ""), "task-meta");
  if (task.status === "queued") {
    const cancel = document.createElement("button"); cancel.className = "secondary"; cancel.textContent = "Navbatdan bekor qilish";
    cancel.addEventListener("click", async () => { try { await request("/api/admin/tasks/" + encodeURIComponent(task.id) + "/cancel", { method: "POST", body: "{}" }); await loadTasks(); } catch (e) { $("task-message").textContent = e.message; } });
    card.append(cancel);
  }
  if (task.approvalStatus === "pending_review") {
    const actions = document.createElement("div"); actions.className = "task-actions";
    for (const [decision, label] of [["approved", "Taklifni ko‘rib chiqdim"], ["rejected", "Taklifni rad etish"]]) {
      const button = document.createElement("button"); button.className = "secondary"; button.textContent = label;
      button.addEventListener("click", async () => {
        try { await request("/api/admin/tasks/" + encodeURIComponent(task.id) + "/review", { method: "POST", body: JSON.stringify({ decision }) }); await loadTasks(); }
        catch (e) { $("task-message").textContent = e.message; }
      });
      actions.append(button);
    }
    card.append(actions);
  }
  if (task.logs?.length) {
    const details = document.createElement("details"); const summary = document.createElement("summary"); summary.textContent = "Jarayon jurnali (" + task.logs.length + ")";
    const log = document.createElement("pre"); log.textContent = task.logs.map(item => item.at + " — " + item.message).join("\n");
    details.append(summary, log); card.append(details);
  }
  return card;
}
async function loadTasks() {
  const data = await request("/api/admin/tasks");
  const list = $("task-list");
  list.replaceChildren();
  if (!data.tasks.length) { list.textContent = "Hozircha topshiriq yo‘q."; return; }
  for (const task of data.tasks) list.append(renderTask(task));
}

async function loadAgentPermissions() {
  const data = await request("/api/admin/agent-permissions");
  const policy = data.policy || {};
  const controls = $("permission-controls");
  controls.replaceChildren();
  for (const [key, item] of Object.entries(policy.capabilities || {})) {
    const card = document.createElement("label"); card.className = "task-card";
    const line = document.createElement("span");
    const input = document.createElement("input");
    input.type = "checkbox"; input.dataset.permission = key; input.checked = item.enabled === true;
    input.style.marginRight = "12px";
    line.append(input, document.createTextNode(item.label + (item.enabled ? " — yoqilgan" : " — o‘chirilgan")));
    input.addEventListener("change", () => { line.lastChild.textContent = item.label + (input.checked ? " — yoqilgan" : " — o‘chirilgan"); });
    card.append(line); controls.append(card);
  }
  const locks = $("permission-locks"); locks.replaceChildren();
  for (const label of Object.values(policy.locked || {})) addText(locks, "p", "🔒 " + label);
  const audit = $("permission-audit"); audit.replaceChildren();
  for (const entry of (policy.audit || [])) {
    const card = document.createElement("article"); card.className = "task-card";
    addText(card, "strong", new Date(entry.at).toLocaleString() + " · " + entry.by);
    addText(card, "p", Object.entries(entry.changes || {}).map(([key, value]) => key + ": " + (value ? "yoqildi" : "o‘chirildi")).join(" | "));
    audit.append(card);
  }
  if (!audit.childElementCount) audit.textContent = "Hali o‘zgarishlar yo‘q.";
  $("permissions-message").textContent = "Siyosat v" + (policy.version || 1) + " yuklandi.";
}
async function saveAgentPermissions() {
  const capabilities = {};
  document.querySelectorAll("[data-permission]").forEach(input => { capabilities[input.dataset.permission] = input.checked; });
  const button = $("permissions-save"); button.disabled = true;
  try {
    await request("/api/admin/agent-permissions", { method: "PUT", body: JSON.stringify({ capabilities }) });
    await loadAgentPermissions();
    $("permissions-message").textContent = "Ruxsatlar saqlandi. Agentlarning barcha amallari hali tegishli bajaruvchi modulda alohida tekshirilishi kerak.";
  } catch (error) { $("permissions-message").textContent = error.message; }
  finally { button.disabled = false; }
}

async function loadDeveloperAgent() {
  const [statusData, proposalData, codingData] = await Promise.all([
    request("/api/admin/developer-agent/status"),
    request("/api/admin/developer-agent/proposals"),
    request("/api/admin/developer-agent/coding-status")
  ]);
  const requiredPermissions = ["repository_read", "branch_write", "file_create", "file_update", "pull_request_create"];
  const permissionState = codingData.codingAgent?.permissions || {};
  const missingPermissions = requiredPermissions.filter(key => permissionState[key]?.enabled !== true);
  const codingReady = codingData.codingAgent?.model?.configured === true &&
    codingData.codingAgent?.workspace?.tokenConfigured === true && missingPermissions.length === 0;
  const codeButton = $("developer-code-submit");
  if (codeButton) codeButton.disabled = !codingReady;
  if (!codingReady && $("developer-code-message")) {
    const missing = [];
    if (codingData.codingAgent?.model?.configured !== true) missing.push("AI provayder kaliti/modeli");
    if (codingData.codingAgent?.workspace?.tokenConfigured !== true) missing.push("GITHUB_TOKEN");
    if (missingPermissions.length) missing.push("Admin ruxsatlari: " + missingPermissions.join(", "));
    $("developer-code-message").textContent = "Ishga tushirishdan oldin sozlang: " + missing.join("; ") + ".";
  } else if ($("developer-code-message")) {
    $("developer-code-message").textContent = "Agent tayyor: topshiriqni yuborishingiz mumkin.";
  }
  const agent = statusData.agent || {};
  $("developer-status").replaceChildren(
    metric("Holat", agent.running ? "Tekshiryapti" : (agent.enabled ? "Faol" : "To‘xtagan")),
    metric("Tekshiruvlar", agent.cycles ?? 0),
    metric("Tekshirilgan fayllar", agent.scannedFiles ?? 0),
    metric("Admin ko‘rigidagi takliflar", agent.pendingApprovals ?? 0),
    metric("Keyingi tekshiruv", agent.nextRunAt ? new Date(agent.nextRunAt).toLocaleString() : "—"),
    metric("Kod yozish modeli", codingData.codingAgent?.model?.configured ? "Ulangan" : "Ulanmagan"),
    metric("GitHub token", codingData.codingAgent?.workspace?.tokenConfigured ? "Serverda sozlangan" : "Sozlanmagan"),
    metric("Ishchi tarmoq", codingData.codingAgent?.workspace?.workBranch || "—")
  );
  const list = $("developer-proposals");
  list.replaceChildren();
  const proposals = proposalData.proposals || [];
  if (!proposals.length) list.textContent = "Hozircha taklif yo‘q. Agent navbatdagi tekshiruvda repozitoriydagi fayllarni tahlil qiladi.";
  for (const proposal of proposals) {
    const card = document.createElement("article"); card.className = "task-card";
    addText(card, "strong", proposal.severity.toUpperCase() + " · " + proposal.title);
    addText(card, "p", proposal.detail);
    addText(card, "small", "Fayl: " + (proposal.file || "—") + " · Holat: " + proposal.status);
    if (proposal.status === "pending_admin_review") {
      const actions = document.createElement("div"); actions.className = "task-actions";
      for (const [decision, label] of [["approved_for_release", "Chiqarishga ruxsat"], ["rejected", "Rad etish"]]) {
        const button = document.createElement("button"); button.className = "secondary"; button.textContent = label;
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            await request("/api/admin/developer-agent/proposals/" + encodeURIComponent(proposal.id) + "/review", {
              method: "POST", body: JSON.stringify({ decision })
            });
            await loadDeveloperAgent();
          } catch (error) { $("developer-message").textContent = error.message; button.disabled = false; }
        });
        actions.append(button);
      }
      card.append(actions);
    }
    list.append(card);
  }
  if (agent.lastError) $("developer-message").textContent = "Oxirgi xato: " + agent.lastError;
}


let pinLoginForm;
let pinLoginInput;
let pinSetupPanel;
function ensurePinLoginForm() {
  if (pinLoginForm) return;
  pinLoginForm = document.createElement("form");
  pinLoginForm.id = "pin-login-form";
  pinLoginForm.className = "panel";
  pinLoginForm.innerHTML = '<p class="eyebrow">10 KUNLIK QURILMA RUXSATI</p><h2>PIN-kod bilan kirish</h2><p class="muted">Administrator PIN-kodini kiriting. 10 kun ichida faol kirish bo‘lsa, muddat yangilanadi.</p>';
  const label=document.createElement("label"); label.textContent="4 xonali PIN-kod";
  pinLoginInput=document.createElement("input"); pinLoginInput.type="password"; pinLoginInput.inputMode="numeric";
  pinLoginInput.autocomplete="current-password"; pinLoginInput.maxLength=4; pinLoginInput.pattern="[0-9]{4}";
  pinLoginInput.required=true; pinLoginInput.placeholder="••••";
  const button=document.createElement("button"); button.type="submit"; button.textContent="PIN bilan kirish";
  const message=document.createElement("p"); message.id="pin-login-message"; message.className="error"; message.setAttribute("aria-live","polite");
  pinLoginForm.append(label,pinLoginInput,button,message);
  $("login-card").append(pinLoginForm);
  pinLoginForm.addEventListener("submit",async event=>{
    event.preventDefault(); button.disabled=true; message.textContent="PIN tekshirilmoqda…";
    try {
      await request("/api/admin/pin/login",{method:"POST",body:JSON.stringify({pin:pinLoginInput.value})});
      pinLoginInput.value=""; message.textContent=""; await checkSession();
    } catch(error) { pinLoginInput.value=""; message.textContent=error.message; }
    finally { button.disabled=false; }
  });
}
function ensurePinSetupPanel() {
  if (pinSetupPanel) return;
  pinSetupPanel=document.createElement("section"); pinSetupPanel.className="panel";
  pinSetupPanel.innerHTML='<p class="eyebrow">10 KUNLIK XAVFSIZ ESLAB QOLISH</p><h2>4 xonali PIN-kod yarating</h2><p class="muted">Bu qurilmada 10 kun davomida 10 ta maxfiy kodni qayta kiritmasdan PIN orqali kirishingiz mumkin. 10 kun davomida kirmasangiz, PIN eslab qolish ruxsati tugaydi.</p>';
  const first=document.createElement("input"); first.type="password"; first.inputMode="numeric"; first.maxLength=4; first.pattern="[0-9]{4}"; first.required=true; first.placeholder="Yangi 4 xonali PIN";
  const confirm=document.createElement("input"); confirm.type="password"; confirm.inputMode="numeric"; confirm.maxLength=4; confirm.pattern="[0-9]{4}"; confirm.required=true; confirm.placeholder="PIN-kodni takrorlang";
  const button=document.createElement("button"); button.type="button"; button.textContent="PIN-kodni saqlash";
  const message=document.createElement("p"); message.className="error";
  pinSetupPanel.append(first,confirm,button,message);
  $("dashboard").prepend(pinSetupPanel);
  button.addEventListener("click",async()=>{
    if(!/^\d{4}$/.test(first.value)||first.value!==confirm.value){message.textContent="PIN aynan 4 raqam bo‘lsin va ikkala maydon bir xil bo‘lsin.";return;}
    button.disabled=true; message.textContent="PIN xavfsiz saqlanmoqda…";
    try {
      await request("/api/admin/pin/setup",{method:"POST",body:JSON.stringify({pin:first.value})});
      first.value="";confirm.value="";message.textContent="PIN saqlandi. Ushbu qurilma 10 kun eslab qolinadi.";pinSetupPanel.hidden=true;
    } catch(error){message.textContent=error.message;}
    finally{button.disabled=false;}
  });
}
async function checkSession() {
  try {
    const status = await request("/api/admin/status");
    ensurePinLoginForm(); ensurePinSetupPanel();
    if (!status.configured) {
      showDashboard(false); $("login-form").hidden=true; pinLoginForm.hidden=true;
      $("login-error").textContent = "Serverda 10 ta ADMIN_ACCESS_CODES va ADMIN_SESSION_SECRET maxfiy sozlamalari to‘g‘ri kiritilmagan.";
      return;
    }
    if (status.authenticated) {
      showDashboard(true);
      pinSetupPanel.hidden = status.pinRemembered === true;
      document.dispatchEvent(new Event("admin-session-ready"));
      await Promise.all([loadOverview(), loadTasks(), loadSafety(), loadAgentPermissions(), loadDeveloperAgent(), loadAutopilot(), loadLanguageCorpusReview(), loadLanguageLearningStatus()]);
    } else {
      showDashboard(false);
      $("login-form").hidden = status.pinRemembered === true;
      pinLoginForm.hidden = status.pinRemembered !== true;
      $("login-error").textContent = "";
    }
  } catch (_) {
    showDashboard(false); $("status").textContent = "Backend server talab qilinadi";
  }
}
function buildCodeInputs(containerId, prefix, heading) {
  const container = $(containerId); container.replaceChildren();
  const inputs = [];
  for (let i=1;i<=10;i++) {
    const label=document.createElement("label"); label.htmlFor=prefix+"-"+i; label.textContent=heading+" "+i;
    const input=document.createElement("input"); input.id=prefix+"-"+i; input.type="password"; input.autocomplete="new-password"; input.maxLength=256; input.required=true;
    container.append(label,input); inputs.push(input);
  }
  return inputs;
}
const currentCodeInputs=buildCodeInputs("current-admin-codes","current-admin-code","Joriy kod");
const newCodeInputs=buildCodeInputs("new-admin-codes","new-admin-code","Yangi kod");
const confirmCodeInputs=buildCodeInputs("confirm-admin-codes","confirm-admin-code","Tasdiqlash kodi");
let loginStepNumber=1;
let loginStepInput;
function renderLoginStep() {
  const host=$("admin-login-codes"); host.replaceChildren();
  const label=document.createElement("label"); label.htmlFor="admin-login-step-code";
  label.textContent="Maxfiy bosqich "+loginStepNumber+" / 10";
  loginStepInput=document.createElement("input"); loginStepInput.id="admin-login-step-code";
  loginStepInput.type="password"; loginStepInput.autocomplete="off"; loginStepInput.maxLength=256;
  loginStepInput.required=true; loginStepInput.placeholder=" "+loginStepNumber+"-maxfiy kod";
  loginStepInput.setAttribute("aria-label",label.textContent);
  const progress=document.createElement("p"); progress.className="hint";
  progress.textContent="To‘g‘ri kod kiritilgach keyingi bosqich oynasi ochiladi.";
  host.append(label,loginStepInput,progress);
  $("login-submit").textContent=loginStepNumber===10?"10-bosqichni tasdiqlash":"Keyingi bosqich";
  loginStepInput.focus();
}
renderLoginStep();
$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button=$("login-submit"); button.disabled=true;
  $("login-error").textContent=loginStepNumber+"-bosqich tekshirilmoqda…";
  try {
    const result=await request("/api/admin/login-step",{method:"POST",body:JSON.stringify({step:loginStepNumber,code:loginStepInput.value})});
    loginStepInput.value="";
    if(result.completed){$("login-error").textContent="";loginStepNumber=1;await checkSession();return;}
    loginStepNumber=result.nextStep;
    $("login-error").textContent="To‘g‘ri! "+(loginStepNumber)+"-bosqich ochildi.";
    renderLoginStep();
  } catch(error) {
    loginStepNumber=1;
    $("login-error").textContent=error.message+" Barcha bosqichlar boshidan boshlanadi.";
    renderLoginStep();
  } finally {button.disabled=false;}
});
$("change-code-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const currentCodes=currentCodeInputs.map(input=>input.value);
  const newCodes=newCodeInputs.map(input=>input.value);
  const confirmations=confirmCodeInputs.map(input=>input.value);
  const button=$("change-code-submit");
  if(newCodes.some((code,index)=>code!==confirmations[index])) { $("change-code-message").textContent="Yangi 10 ta kod tasdiqlari mos emas."; return; }
  button.disabled=true; $("change-code-message").textContent="10 ta yangi kod xavfsiz xeshlanmoqda…";
  try {
    const result=await request("/api/admin/change-code",{method:"POST",body:JSON.stringify({currentCodes,newCodes})});
    $("change-code-message").textContent=result.note||"10 ta administrator kodi almashtirildi.";
    [...currentCodeInputs,...newCodeInputs,...confirmCodeInputs].forEach(input=>input.value="");
  } catch(error) { $("change-code-message").textContent=error.message; [...currentCodeInputs,...newCodeInputs,...confirmCodeInputs].forEach(input=>input.value=""); }
  finally { button.disabled=false; }
});
$("language-corpus-refresh").addEventListener("click", () => loadLanguageCorpusReview().catch(error => { $("language-corpus-review-message").textContent = error.message; }));
$("language-learning-refresh").addEventListener("click", () => loadLanguageLearningStatus().catch(error => { $("youtube-learning-message").textContent = error.message; }));
$("youtube-learning-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = $("youtube-learning-submit");
  button.disabled = true;
  $("youtube-learning-message").textContent = "Ochiq subtitr va litsenziya tekshirilmoqda…";
  try {
    const result = await request("/api/admin/youtube/learn", { method: "POST", body: JSON.stringify({ url: $("youtube-learning-url").value.trim() }) });
    $("youtube-learning-message").textContent = result.duplicate ? "Bu video avval qo‘shilgan." :
      "Videodars qo‘shildi. Til: " + result.language + ". Litsenziya: " + result.license + ". Matn " + result.characters + " belgi. Fakt sifatida tasdiqlanmagan.";
    await loadLanguageLearningStatus();
  } catch (error) { $("youtube-learning-message").textContent = error.message; }
  finally { button.disabled = false; }
});

let voiceRecognition = null;
let voiceListening = false;
const SpeechRecognitionApi = window.SpeechRecognition || window.webkitSpeechRecognition;
function voiceLocale() { return ({ uz: "uz-UZ", en: "en-US", ru: "ru-RU" })[$("voice-learning-language").value] || "uz-UZ"; }
$("voice-learning-start").addEventListener("click", () => {
  if (!SpeechRecognitionApi) { $("voice-learning-message").textContent = "Bu brauzer nutqni tanishni qo‘llamaydi. Chrome brauzeridan foydalaning yoki matnni qo‘lda kiriting."; return; }
  try {
    if (!voiceRecognition) {
      voiceRecognition = new SpeechRecognitionApi();
      voiceRecognition.continuous = true;
      voiceRecognition.interimResults = false;
      voiceRecognition.maxAlternatives = 1;
      voiceRecognition.onresult = event => {
        let added = "";
        for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) added += event.results[i][0].transcript + " ";
        const field = $("voice-learning-transcript");
        field.value = (field.value + " " + added).trim().slice(0, 4000);
      };
      voiceRecognition.onerror = event => { $("voice-learning-message").textContent = "Nutqni tanish xatosi: " + event.error + ". Matnni tekshirib, kerak bo‘lsa qo‘lda kiriting."; };
      voiceRecognition.onend = () => {
        voiceListening = false;
        $("voice-learning-start").disabled = false;
        $("voice-learning-stop").disabled = true;
      };
    }
    voiceRecognition.lang = voiceLocale();
    voiceRecognition.start();
    voiceListening = true;
    $("voice-learning-start").disabled = true;
    $("voice-learning-stop").disabled = false;
    $("voice-learning-message").textContent = "Mikrofon tinglamoqda. Gapiring…";
  } catch (error) { $("voice-learning-message").textContent = error.message || "Mikrofonni ishga tushirib bo‘lmadi."; }
});
$("voice-learning-stop").addEventListener("click", () => {
  voiceListening = false;
  try { voiceRecognition?.stop(); } catch (_) {}
  $("voice-learning-start").disabled = false;
  $("voice-learning-stop").disabled = true;
  $("voice-learning-message").textContent = "Nutqni yozib olish to‘xtatildi. Matnni tekshiring.";
});
$("voice-learning-speak").addEventListener("click", () => {
  const text = $("voice-learning-transcript").value.trim();
  if (!text) { $("voice-learning-message").textContent = "Avval matn kiriting yoki mikrofon orqali gapiring."; return; }
  if (!window.speechSynthesis) { $("voice-learning-message").textContent = "Bu brauzer ovoz chiqarishni qo‘llamaydi."; return; }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voiceLocale();
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
  $("voice-learning-message").textContent = "Brauzer matnni ovoz chiqarib o‘qimoqda.";
});
$("voice-learning-save").addEventListener("click", async () => {
  const button = $("voice-learning-save");
  const text = $("voice-learning-transcript").value.trim();
  if (!$("voice-learning-consent").checked) { $("voice-learning-message").textContent = "Saqlash uchun avval aniq rozilik katagini belgilang."; return; }
  if (text.length < 40) { $("voice-learning-message").textContent = "O‘quv matni kamida 40 belgidan iborat bo‘lsin."; return; }
  button.disabled = true;
  try {
    const result = await request("/api/admin/language/voice/learn", { method: "POST", body: JSON.stringify({ text, language: $("voice-learning-language").value, consent: true }) });
    $("voice-learning-message").textContent = result.duplicate ? "Bu matn avval saqlangan." : "Rozilik bilan til andozalarini o‘rganish bazasiga qo‘shildi. Fakt sifatida ishlatilmaydi.";
    await loadLanguageLearningStatus();
  } catch (error) { $("voice-learning-message").textContent = error.message; }
  finally { button.disabled = false; }
});
$("permissions-refresh").addEventListener("click", () => loadAgentPermissions().catch(error => { $("permissions-message").textContent = error.message; }));
$("permissions-save").addEventListener("click", saveAgentPermissions);
$("logout").addEventListener("click", async () => { try { await request("/api/admin/logout", { method: "POST", body: "{}" }); } finally { showDashboard(false); } });
$("refresh").addEventListener("click", async () => { try { await loadOverview(); $("status").textContent = "Yangilandi"; } catch (error) { $("details").textContent = error.message; } });
$("ai-connection-refresh")?.addEventListener("click", async () => { const button=$("ai-connection-refresh"); button.disabled=true; try { await loadOverview(); $("ai-connection-message").textContent="AI ulanish holati serverdan yangilandi."; } catch(error) { $("ai-connection-message").textContent=error.message; } finally { button.disabled=false; } });
$("refresh-tasks").addEventListener("click", async () => { try { await loadTasks(); $("task-message").textContent = ""; } catch (error) { $("task-message").textContent = error.message; } });
$("task-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("submit-task"); button.disabled = true; $("task-message").textContent = "Vazifa qo‘shilmoqda…";
  try {
    const data = await request("/api/admin/tasks", { method: "POST", body: JSON.stringify({ role: $("task-role").value, prompt: $("task-prompt").value }) });
    $("task-prompt").value = "";
    $("task-message").textContent = "Vazifa navbatga qo‘shildi: " + data.task.id;
    await Promise.all([loadTasks(), loadOverview()]);
  } catch (error) { $("task-message").textContent = error.message; }
  finally { button.disabled = false; }
});
$("developer-code-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = $("developer-code-submit");
  const prompt = $("developer-code-prompt").value.trim();
  if (!prompt) return;
  button.disabled = true;
  $("developer-code-message").textContent = "Agent repozitoriyni o‘qib, kod tayyorlamoqda…";
  $("developer-code-result").textContent = "Jarayon boshlandi.";
  try {
    const result = await request("/api/admin/developer-agent/code", { method: "POST", body: JSON.stringify({ prompt }) });
    $("developer-code-message").textContent = result.summary || "Kod ishchi tarmoqqa yozildi.";
    $("developer-code-result").textContent = JSON.stringify(result, null, 2);
    $("developer-code-prompt").value = "";
    await loadDeveloperAgent();
  } catch (error) {
    $("developer-code-message").textContent = error.message;
    $("developer-code-result").textContent = "Topshiriq qayta yuborish uchun saqlandi: matnni yuqorida qoldiring va kerakli ruxsat/ulanishni tekshiring.";
  } finally { button.disabled = false; }
});
$("developer-run").addEventListener("click", async () => {
  const button = $("developer-run"); button.disabled = true; $("developer-message").textContent = "Agent tekshiruvni bajaryapti…";
  try {
    await request("/api/admin/developer-agent/run", { method: "POST", body: "{}" });
    await loadDeveloperAgent();
    $("developer-message").textContent = "Tekshiruv yakunlandi yoki hozir davom etmoqda.";
  } catch (error) { $("developer-message").textContent = error.message; }
  finally { button.disabled = false; }
});
$("autopilot-check").addEventListener("click", async () => {
  const button = $("autopilot-check"); button.disabled = true;
  try { await request("/api/admin/autopilot/check", { method: "POST", body: "{}" }); await loadAutopilot(); }
  catch (error) { $("autopilot-message").textContent = error.message; }
  finally { button.disabled = false; }
});
$("autopilot-recover").addEventListener("click", async () => {
  const button = $("autopilot-recover"); button.disabled = true;
  try { await request("/api/admin/autopilot/recover", { method: "POST", body: "{}" }); await loadAutopilot(); }
  catch (error) { $("autopilot-message").textContent = error.message; }
  finally { button.disabled = false; }
});
$("autopilot-stop").addEventListener("click", async () => {
  const button = $("autopilot-stop"); button.disabled = true;
  try { await request("/api/admin/autopilot/stop", { method: "POST", body: "{}" }); await loadAutopilot(); }
  catch (error) { $("autopilot-message").textContent = error.message; }
  finally { button.disabled = false; }
});
$("refresh-safety").addEventListener("click", async () => { try { await loadSafety(); } catch (error) { $("safety-summary").textContent = error.message; } });
checkSession();
setInterval(() => {
  if (!$("dashboard").hidden) {
    request("/api/admin/status").then(data => { if (!data.authenticated) { showDashboard(false); $("login-error").textContent = "Administrator sessiyasi tugadi. Qayta kiring."; } }).catch(() => showDashboard(false));
    loadTasks().catch(() => {}); loadOverview().catch(() => {}); loadDeveloperAgent().catch(() => {}); loadAutopilot().catch(() => {}); loadLanguageCorpusReview().catch(() => {}); loadLanguageLearningStatus().catch(() => {});
  }
}, 10000);


function setupChatGptConnection() {
  const endpoint = $("mcp-endpoint");
  const copy = $("mcp-copy");
  const check = $("mcp-check");
  const status = $("mcp-status");
  const tokenField = $("mcp-token");
  const tokenShow = $("mcp-token-show");
  const tokenCopy = $("mcp-token-copy");
  if (!endpoint || !copy || !check || !status) return;
  async function loadMcpToken() {
    const data = await request("/api/admin/mcp-connection");
    if (!data || data.ok !== true || typeof data.token !== "string") throw new Error("MCP tokenini olish imkoni bo‘lmadi.");
    tokenField.value = data.token;
    return data.token;
  }
  if (tokenField && tokenShow && tokenCopy) {
    tokenShow.addEventListener("click", async () => {
      try {
        if (!tokenField.value) await loadMcpToken();
        tokenField.type = tokenField.type === "password" ? "text" : "password";
        tokenShow.textContent = tokenField.type === "password" ? "Tokenni ko‘rsatish" : "Tokenni yashirish";
      } catch (error) { status.textContent = error.message; }
    });
    tokenCopy.addEventListener("click", async () => {
      try {
        const token = tokenField.value || await loadMcpToken();
        await navigator.clipboard.writeText(token);
        status.textContent = "Bearer token nusxalandi. Uni faqat ChatGPT ulanish oynasiga kiriting.";
      } catch (error) { status.textContent = "Tokenni nusxalash xatosi: " + error.message; }
    });
  }
  endpoint.value = window.location.origin + "/mcp";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(endpoint.value);
      status.textContent = "MCP manzili nusxalandi.";
    } catch (_) {
      endpoint.focus(); endpoint.select();
      status.textContent = "Manzilni belgilang va nusxalang.";
    }
  });
  check.addEventListener("click", async () => {
    check.disabled = true; status.textContent = "Server tekshirilmoqda…";
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error("Server sog‘lom javob bermadi.");
      status.textContent = "Server ishlayapti · " + (data.version || data.app || "ULUGBEK AI") + " · MCP manzili: " + endpoint.value;
    } catch (error) {
      status.textContent = "Tekshiruv xatosi: " + error.message;
    } finally { check.disabled = false; }
  });
}
setupChatGptConnection();
