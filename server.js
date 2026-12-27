const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const { mountMcpBridge, createMcpAccessToken, isValidMcpBearerToken } = require("./modules/mcp-bridge");
const path = require("node:path");
const crypto = require("node:crypto");
const agentRuntime = require("./agent-runtime");
const universalAgentCore = require("./modules/universal-agent-core");
const taskIntentRouter = require("./modules/task-intent-router");
const universalToolHub = require("./modules/universal-tool-hub");
const singleAgent = require("./modules/single-agent").createSingleAgent();
// Free native chat is the default. A self-hosted local/private model is also allowed
// because it does not require a paid public API. Remote providers need explicit opt-in.
const FREE_NATIVE_MODE = process.env.ULUGBEK_FREE_MODE !== "false";
function isLocalModelConfigured() {
  const config = singleAgent.status();
  if (!config.configured) return false;
  if (config.provider === "ollama") return true;
  if (config.provider !== "openai-compatible") return false;
  try {
    const host = new URL(config.endpoint).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "localhost" || host === "::1" || host.endsWith(".internal") ||
      /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  } catch (_) { return false; }
}
const MODEL_ALLOWED = !FREE_NATIVE_MODE || isLocalModelConfigured();
const { createAgentFleet } = require("./modules/agent-fleet");
const chatAgentAnswer = require("./modules/chat-agent-answer").createChatAgentAnswer({ singleAgent });
const agentFleet = createAgentFleet({ answer: chatAgentAnswer, maxAgents: 1000, concurrency: 2 });
const universalChatOrchestrator = require("./modules/universal-chat-orchestrator").createUniversalChatOrchestrator({
  fleet: agentFleet,
  isModelConfigured: () => MODEL_ALLOWED && singleAgent.status().configured,
  enabled: process.env.ULUGBEK_PARALLEL_CHAT_ENABLED !== "false"
});
agentRuntime.configureSpecialistFleet(agentFleet);
const answerSelection = require("./modules/answer-selection");
const languageModule = require("./modules/language-module");
const codingLanguageEngine = require("./modules/coding-language-engine");
const translationService = require("./modules/translation-service").createTranslationService();
const emotionalIntelligence = require("./modules/emotional-intelligence");
const ethicalReasoning = require("./modules/ethical-reasoning");
const conversationOrchestrator = require("./modules/conversation-orchestrator");
const languageCognition = require("./modules/language-cognition");
const languageLearningWorker = require("./modules/language-learning-worker");
const openLanguageSources = require("./modules/open-language-sources");
const legalResearch = require("./modules/legal-research");
const errorLearning = require("./modules/error-learning");
const conversationMemory = require("./modules/conversation-memory");
const userPreferences = require("./modules/user-preferences").createUserPreferences();
const researchCache = require("./modules/research-cache");
const knowledgeStore = require("./modules/knowledge-store");
const languageCorpusStore = require("./modules/language-corpus-store");
const knowledgeZip = require("./modules/knowledge-zip");
const knowledgeVaultSync = require("./modules/knowledge-vault-sync");
const publicWebReader = require("./modules/public-web-reader");
const youtubeTranscript = require("./modules/youtube-transcript");
const voiceLanguageLearning = require("./modules/voice-language-learning");
const multiSourceResearch = require("./modules/multi-source-research");
const developerAgent = require("./developer-agent");
const agentPermissions = require("./agent-permissions");
const learningWorkerForAdmin = require("./lab-learning-worker");
const publicKnowledgeArchive = require("./modules/public-knowledge-archive");
const independentModel = require("./modules/independent-model").createIndependentModel({ knowledge: learningWorkerForAdmin });
const { createAdminAutopilot } = require("./admin-autopilot");
const { createAutopilotBridgeAdapter } = require("./modules/autopilot-bridge-adapter");
const { createSelfRecoveryEngine } = require("./modules/self-recovery-engine");
const { createAgentOrchestrator } = require("./modules/agent-orchestrator");
const selfRecovery = createSelfRecoveryEngine({
  probes: [
    {
      name: "node-runtime",
      critical: true,
      run: async () => {
        const major = Number(process.versions.node.split(".")[0]);
        return { ok: Number.isFinite(major) && major >= 20, details: { nodeVersion: process.versions.node } };
      }
    },
    {
      name: "language-module",
      critical: true,
      run: async () => {
        const value = languageModule.status();
        return { ok: value.ready === true, details: { ready: value.ready } };
      }
    },
    {
      name: "conversation-pipeline",
      critical: true,
      run: async () => {
        const value = conversationOrchestrator.status();
        return { ok: value.ready === true, details: { ready: value.ready } };
      }
    },
    {
      name: "single-agent",
      run: async () => {
        const value = singleAgent.status();
        return { ok: true, details: { configured: value.configured === true, provider: value.provider || "not-configured" } };
      }
    },
    {
      name: "developer-agent",
      run: async () => {
        const value = developerAgent.status();
        return { ok: value.enabled === true && !value.lastError, message: value.lastError || "Developer Agent o‘chiq.", details: { enabled: value.enabled, cycles: value.cycles } };
      }
    },
    {
      name: "learning-worker",
      run: async () => {
        const value = learningWorkerForAdmin.status();
        return { ok: value.enabled === true && !value.lastError, message: value.lastError || "Learning worker o‘chiq.", details: { enabled: value.enabled, running: value.running, cycles: value.cycles } };
      }
    },
    {
      name: "admin-watchdog",
      run: async () => {
        const value = adminAutopilot.status();
        return { ok: value.enabled === true && value.quarantined !== true, message: value.quarantineReason || "Admin watchdog o‘chiq.", details: { enabled: value.enabled, quarantined: value.quarantined } };
      }
    },
    {
      name: "agent-runtime",
      run: async () => {
        const tasks = agentRuntime.listTasks();
        return { ok: Array.isArray(tasks), details: { queued: tasks.filter(item => item.status === "queued").length, running: tasks.filter(item => item.status === "running").length, failed: tasks.filter(item => item.status === "failed").length } };
      }
    }
  ]
});

// Create the watchdog only after all supervised modules exist. The SystemBridge
// is optional: missing/weak secret disables command dispatch without affecting
// existing watchdog, diagnostics, API, or worker behavior.
const adminAutopilot = createAdminAutopilot({
  developerAgent,
  learningWorker: learningWorkerForAdmin,
  agentRuntime
});
const systemBridgeSecret = String(process.env.ULUGBEK_SYSTEM_BRIDGE_SECRET || "").trim();
if (systemBridgeSecret.length >= 32) {
  const adapter = createAutopilotBridgeAdapter({
    nodeSecret: systemBridgeSecret,
    selfRecovery,
    developerAgent,
    onStopAll: async () => {
      await adminAutopilot.stop();
      if (typeof developerAgent.stop === "function") developerAgent.stop();
      if (typeof learningWorkerForAdmin.stop === "function") learningWorkerForAdmin.stop();
      if (typeof selfRecovery.stop === "function") selfRecovery.stop();
    }
  });
  adminAutopilot.attachSystemBridgeAdapter(adapter);
} else {
  console.warn("SystemBridge adapter disabled: ULUGBEK_SYSTEM_BRIDGE_SECRET 32+ belgidan iborat qilib sozlanmagan.");
}
const agentOrchestrator = createAgentOrchestrator({
  selfRecovery,
  developerAgent,
  adminAutopilot,
  learningWorker: learningWorkerForAdmin,
  intervalMs: Number(process.env.AGENT_ORCHESTRATOR_INTERVAL_MS) || 15 * 60 * 1000
});

const { createFunctionGuardian } = require("./modules/function-guardian");
const functionGuardian = createFunctionGuardian();

// Instrument exported functions in every server-loaded first-party module.
[
  ["agent-runtime", agentRuntime],
  ["single-agent", singleAgent],
  ["language-module", languageModule],
  ["coding-language-engine", codingLanguageEngine],
  ["translation-service", translationService],
  ["emotional-intelligence", emotionalIntelligence],
  ["ethical-reasoning", ethicalReasoning],
  ["conversation-orchestrator", conversationOrchestrator],
  ["language-cognition", languageCognition],
  ["language-learning-worker", languageLearningWorker],
  ["error-learning", errorLearning],
  ["conversation-memory", conversationMemory],
  ["research-cache", researchCache],
  ["developer-agent", developerAgent],
  ["agent-permissions", agentPermissions],
  ["learning-worker", learningWorkerForAdmin]
].forEach(([name, moduleExports]) => functionGuardian.instrumentModule(name, moduleExports));

const app = express();
app.use((req, res, next) => {
  const started = Date.now();
  res.on("finish", () => {
    const route = req.route && req.route.path ? String(req.route.path) : req.path;
    functionGuardian.record({
      function: req.method + " " + route,
      method: req.method,
      path: route,
      outcome: res.statusCode >= 500 ? "error" : "ok",
      durationMs: Date.now() - started,
      statusCode: res.statusCode
    }).catch(error => console.error("Function guardian yozuvi saqlanmadi:", error.message));
  });
  next();
});
app.get("/api/admin/function-guardian/status", requireAdmin, async (_req, res) => {
  await functionGuardian.load();
  res.set("Cache-Control", "no-store").json({ ok: true, guardian: functionGuardian.status() });
});
app.get("/api/admin/function-guardian/report", requireAdmin, async (_req, res) => {
  await functionGuardian.load();
  res.set("Cache-Control", "no-store").json({ ok: true, report: functionGuardian.report() });
});

const PORT = Number(process.env.PORT) || 3000;
const MAX_TASK_LENGTH = 4000;
const BUILD_COMMIT = process.env.RENDER_GIT_COMMIT || process.env.SOURCE_VERSION || process.env.GITHUB_SHA || "unknown";
const BUILD_BRANCH = process.env.RENDER_GIT_BRANCH || process.env.GITHUB_REF_NAME || "unknown";
const SERVER_STARTED_AT = new Date().toISOString();

app.disable("x-powered-by");
// Render terminates TLS and forwards one trusted proxy hop to this service.
app.set("trust proxy", 1);
// Always allow the official GitHub Pages origin. Hosting variables are additional allowed origins,
// not overrides, so an outdated FRONTEND_ORIGIN value cannot silently break the public website.
const FRONTEND_ORIGINS = new Set([
  "https://ulugbek4801741.github.io",
  // Capacitor Android WebView uses https://localhost with androidScheme: "https".
  // capacitor://localhost is retained for compatible iOS/native builds.
  "https://localhost",
  "capacitor://localhost",
  "http://localhost",
  ...(process.env.FRONTEND_ORIGIN || "").split(",").map(value => value.trim().replace(/\/$/, "")).filter(Boolean)
]);
app.use((req, res, next) => {
  const origin = req.headers.origin || "";
  if (origin && FRONTEND_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Phone-Verification");
  }
  if (req.method === "OPTIONS") {
    if (origin && FRONTEND_ORIGINS.has(origin)) return res.status(204).end();
    return res.status(403).end();
  }
  next();
});
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://cdn.jsdelivr.net", "https://unpkg.com"],
      styleSrc: ["'self'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net", "https://unpkg.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https://upload.wikimedia.org", "https://*.tile.openstreetmap.org"],
      connectSrc: ["'self'", ...FRONTEND_ORIGINS, "https://nominatim.openstreetmap.org", "https://router.project-osrm.org", "https://overpass-api.de", "https://overpass.kumi.systems"],
      manifestSrc: ["'self'"],
      workerSrc: ["'self'"],
      frameSrc: ["'self'", "https://www.youtube-nocookie.com"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"]
    }
  },
  permissionsPolicy: {
    directives: { microphone: ["self"], camera: [], geolocation: ["self"] }
  }
}));
app.use(express.json({ limit: "12mb", strict: true, type: "application/json" }));
// Capture only failure metadata automatically; raw chat text is not stored without explicit feedback.
app.use("/api/chat", errorLearning.middleware(), conversationMemory.middleware());
app.use("/api/", rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false
}));
const vizorLearning = require("./modules/vizor-learning").createVizorLearning();
app.use("/api/learning", vizorLearning);
const socialNetwork = require("./modules/social-network").createSocialNetwork({
  verifyAccountToken: token => vizorLearning.verifyToken(token)
});
app.use("/api/social", socialNetwork);
app.use("/api/vizor", vizorLearning);
const marketplaceRouter = require("./modules/regional-marketplace-api");
marketplaceRouter.setAssistant(async ({ message, senderRole, order, recentMessages }) => {
  const transcript = recentMessages.map(item => item.sender + ": " + item.message).join("\n");
  const prompt = "Siz ULUGBEK AI savdo vositachisisiz. Xaridor va sotuvchi o‘rtasida odobli, aniq va xolis muloqotga yordam bering. Faqat berilgan buyurtma ma’lumotlari va suhbatdan foydalaning; sotuvchi yoki xaridor nomidan qaror, narx, chegirma, mavjudlik, yetkazish va’dasi yoki to‘lov tasdig‘ini uydirmang. Noma’lum bo‘lsa, tegishli tomondan so‘rang. Buyurtma holatini o‘zgartirmang va to‘lovni bajarmang. Javobingiz AI yordamchi javobi ekanini yashirmang.\nBuyurtma: " + JSON.stringify(order) + "\nSuhbat:\n" + transcript + "\nOxirgi xabar yuboruvchi: " + senderRole + "\nOxirgi xabar: " + message + "\nJavob bering:";
  const context = conversationOrchestrator.analyze(prompt);
  const result = await singleAgent.answer(prompt, [], context);
  return result && result.reply ? result.reply : null;
});
app.use("/api/marketplace", marketplaceRouter);
const taxiPlatformRouter = require("./modules/taxi-platform-api");
app.use("/api/taxi", taxiPlatformRouter);
const privateCallIceServers = [{ urls: "stun:stun.l.google.com:19302" }];
const privateCallTurnUrls = String(process.env.WEBRTC_TURN_URLS || "").split(",").map(value => value.trim()).filter(Boolean);
const privateCallTurnSecret = String(process.env.WEBRTC_TURN_SHARED_SECRET || "");
const privateCallsRouter = require("./modules/private-in-app-calls").createPrivateCalls({
  iceServers: privateCallIceServers,
  turnUrls: privateCallTurnUrls,
  turnSharedSecret: privateCallTurnSecret,
  authorize: async ({ service, contextId, token }) => {
    if (service === "taxi") return taxiPlatformRouter.authorizePrivateCall(contextId, token);
    if (service === "marketplace") return marketplaceRouter.authorizePrivateCall(contextId, token);
    if (service === "learning") return vizorLearning.authorizePrivateCall(contextId, token);
    return null;
  }
});
app.use("/api/private-calls", privateCallsRouter);
const logisticsPlatformRouter = require("./modules/logistics-platform-api");
app.use("/api/logistics", logisticsPlatformRouter);
const transportSafetyRouter = require("./modules/transport-safety-api");
app.use("/api/transport", transportSafetyRouter);
const transportPaymentsRouter = require("./modules/transport-payments-api");
app.use("/api/transport/payments", transportPaymentsRouter);
const { withRetry } = require("./modules/startup-retry");
const transportStorageInitializers = [
  ["taxi", taxiPlatformRouter],
  ["logistics", logisticsPlatformRouter],
  ["transport-safety", transportSafetyRouter],
  ["transport-payments", transportPaymentsRouter]
];
void (async () => {
  for (const [name, router] of transportStorageInitializers) {
    if (typeof router.initializeStorage !== "function") continue;
    try {
      await withRetry(() => router.initializeStorage(), {
        attempts: 3,
        delays: [1000, 3000],
        onRetry: (error, attempt) => console.warn("Transport PostgreSQL initialization retry:", name, attempt, error.message)
      });
      console.log("Transport PostgreSQL storage ready:", name);
    } catch (error) {
      console.error("Transport PostgreSQL startup initialization failed after retries:", name, error.message);
    }
  }
  console.log("Transport PostgreSQL startup initialization finished.");
})();
const memoryGuard = require("./modules/memory-guard").createMemoryGuard({ maxConcurrent: 2, heapLimitBytes: 210 * 1024 * 1024 });
const chatRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 8, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Chat so‘rovlari vaqtinchalik chegaraga yetdi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});
const plannerRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Reja so‘rovlari vaqtinchalik chegaraga yetdi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});

const capabilityRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 4, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Tadqiqot so‘rovlari limiti tugadi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});


const imageRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 2, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Rasm yaratish limiti tugadi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});
const imageGenerator = require("./modules/image-generation").createImageGenerator();
const videoGenerator = require("./modules/video-generation").createVideoGenerator();
const nativeMediaEngine = require("./modules/native-media-engine");
const longVideoEngine = require("./modules/long-video-engine").createLongVideoEngine();
const videoRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 1, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Video yaratish limiti tugadi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});
const mediaLibraryRoot = path.join(process.env.ULUGBEK_DATA_DIR || path.join(__dirname, "data"), "media-library");
const mediaLibrary = require("./modules/media-library").createMediaLibrary({ dataDir: mediaLibraryRoot });

const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || "";
const ADMIN_DATA_DIR = path.resolve(process.env.ULUGBEK_DATA_DIR || path.join(__dirname, "data"));
const adminAuth = require("./modules/admin-auth").createAdminAuth({
  accessCode: process.env.ADMIN_ACCESS_CODE,
  sessionSecret: ADMIN_SESSION_SECRET,
  storePath: path.join(ADMIN_DATA_DIR, "admin-auth-lockouts.json")
});
function readCookie(req, name) {
  const item = (req.headers.cookie || "").split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  if (!item) return "";
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch (_) { return ""; }
}
function getAdminDeviceIdentifier(req, res) {
  let deviceId = readCookie(req, "ulugbek_admin_device");
  if (!/^[A-Za-z0-9_-]{43}$/.test(deviceId)) {
    deviceId = crypto.randomBytes(32).toString("base64url");
    if (res) {
      res.append("Set-Cookie", "ulugbek_admin_device=" + deviceId + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=31536000");
    }
  }
  return deviceId ? "device:" + deviceId : "";
}
function isSameOriginRequest(req) {
  if (req.get("Sec-Fetch-Site") === "cross-site") return false;
  const origin = req.get("Origin");
  if (!origin) return true;
  try {
    return new URL(origin).origin === (req.protocol + "://" + req.get("host"));
  } catch (_) {
    return false;
  }
}
function requireAdmin(req, res, next) {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) && !isSameOriginRequest(req)) {
    return res.status(403).json({ error: "Administrator amali faqat shu saytning o‘zidan yuborilishi mumkin." });
  }
  const deviceIdentifier = getAdminDeviceIdentifier(req, null);
  if (!adminAuth.verifySession(readCookie(req, "ulugbek_admin"), deviceIdentifier)) {
    return res.status(401).json({ error: "Administrator sifatida qayta kiring." });
  }
  next();
}

const salesDepartmentRouter = require("./modules/sales-department-api").createSalesDepartment({ requireAdmin, dataDir: ADMIN_DATA_DIR });
app.use("/api/sales", salesDepartmentRouter);
taxiPlatformRouter.setAdminGuard(requireAdmin);
app.get("/api/admin/mcp-connection", requireAdmin, (_req, res) => {
  const token = createMcpAccessToken(ADMIN_SESSION_SECRET);
  res.set("Cache-Control", "no-store");
  res.set("Pragma", "no-cache");
  if (!token) return res.status(503).json({ error: "MCP tokeni uchun ADMIN_SESSION_SECRET kamida 32 belgidan iborat bo‘lishi kerak." });
  return res.json({ ok: true, token });
});
app.post("/api/internal/vizor-diagnostic", (req, res, next) => {
  const expected = createMcpAccessToken(ADMIN_SESSION_SECRET);
  if (!isValidMcpBearerToken(expected, req.get("Authorization"))) {
    return res.status(401).json({ error: "MCP diagnostika ruxsati yo‘q." });
  }
  next();
}, async (_req, res) => {
  try {
    const result = await vizorLearning.runSmokeTest();
    return res.status(result.ok ? 200 : 503).json(result);
  } catch (error) {
    return res.status(503).json({ ok: false, error: "VIZOR diagnostikasi bajarilmadi." });
  }
});

app.post("/api/internal/vizor-qa-cleanup", (req, res, next) => {
  const expected = createMcpAccessToken(ADMIN_SESSION_SECRET);
  if (!isValidMcpBearerToken(expected, req.get("Authorization"))) {
    return res.status(401).json({ error: "MCP QA tozalash ruxsati yo‘q." });
  }
  next();
}, async (_req, res) => {
  try {
    const result = await vizorLearning.cleanupQaAccounts();
    return res.status(result.ok ? 200 : 503).json(result);
  } catch (_error) {
    return res.status(503).json({ ok: false, error: "VIZOR QA ma’lumotlarini tozalash bajarilmadi." });
  }
});
marketplaceRouter.setAdminGuard(requireAdmin);

function requireAsilbekIntegration(req, res, next) {
  const expected = process.env.ASILBEK_INTEGRATION_TOKEN || "";
  const supplied = req.get("X-Asilbek-Token") || "";
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  if (!expected || expectedBuffer.length !== suppliedBuffer.length ||
      !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    return res.status(401).json({ error: "ASILBEK AI integratsiyasi uchun ruxsat yo‘q." });
  }
  next();
}

app.get("/api/learning/status", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try { return res.json({ ok: true, learning: await errorLearning.status() }); }
  catch (_) { return res.status(503).json({ error: "Xatolarni o‘rganish holatini o‘qib bo‘lmadi." }); }
});
app.post("/api/learning/feedback", async (req, res) => {
  try {
    const result = await errorLearning.submitFeedback({
      prompt: req.body?.prompt,
      correction: req.body?.correction || "",
      rating: req.body?.rating || "negative",
      category: req.body?.category || "incorrect-answer"
    });
    res.set("Cache-Control", "no-store");
    return res.status(201).json({ ok: true, ...result, note: "Tuzatish administrator tekshiruvigacha kutilmoqda." });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ error: error.statusCode ? error.message : "Fikr-mulohazani saqlab bo‘lmadi." });
  }
});
app.get("/api/admin/learning/candidates", requireAdmin, async (_req, res) => {
  try { return res.json({ ok: true, ...(await errorLearning.listCandidates()) }); }
  catch (_) { return res.status(503).json({ error: "O‘rganish nomzodlarini o‘qib bo‘lmadi." }); }
});
app.post("/api/admin/learning/:id/review", requireAdmin, async (req, res) => {
  try {
    const updated = await errorLearning.reviewFeedback(req.params.id, req.body?.decision);
    if (!updated) return res.status(404).json({ error: "Tuzatish topilmadi." });
    return res.json({ ok: true, reviewStatus: req.body.decision });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ error: error.statusCode ? error.message : "Tekshiruv holatini saqlab bo‘lmadi." });
  }
});
app.post("/api/admin/login-step", async (req, res) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "Kirish so‘rovi faqat shu saytning o‘zidan yuborilishi mumkin." });
  const deviceIdentifier = getAdminDeviceIdentifier(req, res);
  const result = await adminAuth.loginStep({ code:req.body?.code, step:req.body?.step, identifier:deviceIdentifier });
  res.set("Cache-Control","no-store");
  if (!result.ok) return res.status(result.status).json({error:result.error,remainingAttempts:result.remainingAttempts,reset:result.reset===true});
  if (!result.completed) return res.json({ok:true,completed:false,nextStep:result.nextStep});
  res.setHeader("Set-Cookie","ulugbek_admin="+encodeURIComponent(result.token)+"; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=3600");
  return res.json({ok:true,completed:true,expiresAt:result.expiresAt,sessionMinutes:60});
});

app.post("/api/admin/login", (req, res, next) => {
  if (!isSameOriginRequest(req)) return res.status(403).json({ error: "Kirish so‘rovi faqat shu saytning o‘zidan yuborilishi mumkin." });
  next();
}, async (req, res) => {
  try {
    const deviceIdentifier = getAdminDeviceIdentifier(req, res);
    const result = await adminAuth.login({ codes: req.body?.codes, code: req.body?.code, identifier: deviceIdentifier });
    res.set("Cache-Control", "no-store");
    if (!result.ok) {
      return res.status(result.status).json({
        error: result.error,
        remainingAttempts: result.remainingAttempts,
        lockedUntil: result.lockedUntil
      });
    }
    res.setHeader("Set-Cookie", "ulugbek_admin=" + encodeURIComponent(result.token) + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=3600");
    return res.json({ ok: true, expiresAt: result.expiresAt, sessionMinutes: 60 });
  } catch (error) {
    return res.status(503).json({ error: "Administrator kirish holatini saqlab bo‘lmadi." });
  }
});

app.post("/api/admin/pin/setup", requireAdmin, (req, res) => {
  const identifier = getAdminDeviceIdentifier(req, null);
  const result = adminAuth.createPinRememberToken({ pin: req.body?.pin, identifier });
  res.set("Cache-Control", "no-store");
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.append("Set-Cookie", "ulugbek_admin_pin=" + encodeURIComponent(result.token) + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=864000");
  return res.json({ ok: true, expiresAt: result.expiresAt, rememberDays: 10 });
});
app.post("/api/admin/pin/login", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ error: "PIN so‘rovi faqat shu saytdan yuborilishi mumkin." });
    }
    const identifier = getAdminDeviceIdentifier(req, res);
    const result = await adminAuth.loginWithPin({
      pin: req.body?.pin,
      rememberToken: readCookie(req, "ulugbek_admin_pin"),
      identifier
    });
    if (!result || result.ok !== true) {
      const status = Number.isInteger(result?.status) && result.status >= 400 && result.status <= 599
        ? result.status
        : 401;
      return res.status(status).json({
        error: result?.error || "PIN-kod tasdiqlanmadi. 10 kunlik qurilma ruxsatini qayta oling.",
        remainingAttempts: result?.remainingAttempts
      });
    }
    if (typeof result.token !== "string" || typeof result.rememberToken !== "string") {
      return res.status(503).json({ error: "PIN tasdiqlandi, lekin xavfsiz sessiya yaratilmadi. 10 ta maxfiy kod orqali qayta kiring." });
    }
    res.append("Set-Cookie", [
      "ulugbek_admin=" + encodeURIComponent(result.token) + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=3600",
      "ulugbek_admin_pin=" + encodeURIComponent(result.rememberToken) + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=864000"
    ]);
    return res.json({ ok: true, expiresAt: result.expiresAt, rememberDays: 10 });
  } catch (error) {
    console.error("Administrator PIN kirish xatosi:", String(error?.message || error).slice(0, 180));
    return res.status(503).json({ error: "PIN orqali kirish vaqtincha bajarilmadi. 10 ta maxfiy kod orqali kirishni qayta sinab ko‘ring." });
  }
});
app.post("/api/admin/change-code", requireAdmin, async (req, res) => {
  try {
    const result = await adminAuth.changeCodes({ currentCodes: req.body?.currentCodes, newCodes: req.body?.newCodes });
    res.set("Cache-Control", "no-store");
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json({ ok: true, note: "10 ta administrator kodi scrypt xeshi ko‘rinishida saqlandi." });
  } catch (_) {
    return res.status(503).json({ error: "Yangi administrator kodi saqlanmadi." });
  }
});
app.get("/api/admin/status", (req, res) => {
  res.set("Cache-Control", "no-store");
  const deviceIdentifier = getAdminDeviceIdentifier(req, res);
  res.json({
    ok: true,
    authenticated: adminAuth.verifySession(readCookie(req, "ulugbek_admin"), deviceIdentifier),
    configured: adminAuth.configured(),
    sessionMinutes: 60,
    maxAttempts: 5,
    lockoutMinutes: 60,
    authenticationSteps: 10,
    pinRemembered: adminAuth.pinRemembered(readCookie(req, "ulugbek_admin_pin"), deviceIdentifier),
    pinRememberDays: 10
  });
});
app.post("/api/admin/logout", (req, res) => {
  adminAuth.revoke(readCookie(req, "ulugbek_admin"));
  res.setHeader("Set-Cookie", "ulugbek_admin=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0");
  res.set("Cache-Control", "no-store");
  res.json({ ok: true });
});

app.get("/api/integrations/asilbek/status", requireAsilbekIntegration, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    service: "ULUGBEK AI",
    integration: "ASILBEK AI",
    mode: "read-only",
    serverTime: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    version: process.env.APP_VERSION || "unknown",
    buildCommit: BUILD_COMMIT,
    buildBranch: BUILD_BRANCH,
    ai: singleAgent.status(),
    tasks: {
      queued: agentRuntime.listTasks().filter(task => task.status === "queued").length,
      running: agentRuntime.listTasks().filter(task => task.status === "running").length
    },
    learning: languageLearningWorker.status(),
    deployment: "status-only; no remote actions enabled"
  });
});

app.get("/api/admin/overview", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    ok: true,
    app: "ULUGBEK AI",
    serverTime: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    nodeVersion: process.version,
    memory: { rssBytes: process.memoryUsage().rss, heapUsedBytes: process.memoryUsage().heapUsed },
    aiConfigured: singleAgent.status().configured,
    nativeReasoningReady: true,
    trainedLanguageModelReady: languageCognition.status().modelTrained,
    independentLanguageModelTrained: languageCognition.status().modelTrained,
    independentLanguageModelType: languageCognition.status().modelType,
    languageTraining: languageLearningWorker.status(),
    languageCorpusDatabase: languageLearningWorker.status().corpusDatabase,
    languageCorpusAdminEndpoint: "/api/admin/language-corpus/status",
    publicResearchWorker: learningWorkerForAdmin.status(),
    languageModuleReady: languageModule.status().ready,
    emotionalIntelligenceReady: emotionalIntelligence.status().ready,
    ethicalReasoningReady: ethicalReasoning.status().ready,
    conversationPipelineReady: conversationOrchestrator.status().ready,
    independentLanguageReady: languageCognition.status().ready,
    localModelConfigured: singleAgent.status().configured && singleAgent.status().provider === "openai-compatible" && singleAgent.status().localEndpoint === true,
    externalAiApiEnabled: singleAgent.status().configured && (["gemini", "anthropic"].includes(singleAgent.status().provider) || (singleAgent.status().provider === "openai-compatible" && singleAgent.status().localEndpoint !== true)),
    modelProvider: singleAgent.status().provider,
    modelName: singleAgent.status().model || null,
    model: singleAgent.status(),
    cognition: "one-universal-agent-with-native-fallback",
    agentWorker: "single-process-queue",
    queuedTasks: agentRuntime.listTasks().filter(task => task.status === "queued").length,
    runningTasks: agentRuntime.listTasks().filter(task => task.status === "running").length,
    adminAuth: "local-pin-one-hour-session",
    adminEmail: "local-admin",
    deployment: "manual-host-configuration-required"
  });
});

app.get("/api/admin/recovery/status", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, recovery: selfRecovery.status() });
});
app.get("/api/admin/recovery/report", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, recovery: selfRecovery.report() });
});
app.post("/api/admin/recovery/diagnose", requireAdmin, async (_req, res) => {
  const recovery = await selfRecovery.run();
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, recovery, note: "Faqat diagnostika bajarildi; kod, GitHub branchlari va production o‘zgartirilmadi." });
});
app.post("/api/admin/recovery/findings/:id/review", requireAdmin, async (req, res) => {
  try {
    const finding = await selfRecovery.resolveFinding(req.params.id, req.body?.note || "");
    if (!finding) return res.status(404).json({ error: "Diagnostika topilmasi topilmadi." });
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, finding });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message || "Topilmani yangilab bo‘lmadi." });
  }
});

app.get("/api/admin/autopilot/status", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, autopilot: adminAutopilot.status() });
});
app.post("/api/admin/autopilot/check", requireAdmin, async (_req, res) => {
  const status = await adminAutopilot.checkOnce();
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, autopilot: status });
});
app.post("/api/admin/autopilot/recover", requireAdmin, async (_req, res) => {
  const status = await adminAutopilot.recover();
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, autopilot: status, note: "Faqat cheklangan, read-only workerlar qayta ishga tushiriladi." });
});
app.post("/api/admin/autopilot/stop", requireAdmin, async (_req, res) => {
  const status = await adminAutopilot.stop();
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, autopilot: status });
});

app.get("/api/admin/agent-orchestrator/status", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, orchestrator: agentOrchestrator.status() });
});
app.post("/api/admin/agent-orchestrator/run", requireAdmin, async (_req, res) => {
  try {
    const result = await agentOrchestrator.runCycle();
    res.set("Cache-Control", "no-store");
    return res.status(result.ok || result.skipped ? 200 : 503).json(result);
  } catch (error) {
    return res.status(500).json({ ok: false, error: String(error.message || "Agent zanjiri xatosi").slice(0, 240) });
  }
});

app.post("/api/admin/autopilot/command", requireAdmin, async (req, res) => {
  try {
    const action = String(req.body?.action || "").trim().toUpperCase();
    const payload = req.body?.payload && typeof req.body.payload === "object" && !Array.isArray(req.body.payload)
      ? req.body.payload
      : {};
    const result = await adminAutopilot.dispatchCommand(action, payload);
    res.set("Cache-Control", "no-store");
    return res.status(result.ok ? 200 : (result.error && /sozlanmagan|ulanmagan/.test(result.error) ? 503 : 400))
      .json(result);
  } catch (error) {
    return res.status(error.status || 500).json({
      ok: false,
      error: String(error.message || "Admin buyruq bajarilmadi.").slice(0, 300)
    });
  }
});

app.get("/api/admin/safety/status", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, shield: globalSafetyShield.getStatus(), quarantines: globalSafetyShield.listQuarantines() });
});
app.get("/api/admin/safety/events", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store");
  const limit = Number.parseInt(req.query.limit, 10);
  res.json({ ok: true, events: globalSafetyShield.listEvents(Number.isFinite(limit) ? limit : 100) });
});
app.post("/api/admin/safety/quarantines/:hash/release", requireAdmin, (req, res) => {
  try {
    const result = globalSafetyShield.releaseQuarantine(req.params.hash, String(req.body?.reason || "admin_review").slice(0, 80));
    globalSafetyShield.auditAdminAction("release_quarantine", req.params.hash);
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, result });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message || "Karantin holati o‘zgartirilmadi." });
  }
});

app.get("/api/admin/agent-permissions", requireAdmin, async (_req, res) => {
  try {
    await agentPermissions.load();
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, policy: agentPermissions.snapshot() });
  } catch (error) {
    res.status(500).json({ error: "Ruxsatlar siyosatini o‘qib bo‘lmadi." });
  }
});
app.put("/api/admin/agent-permissions", requireAdmin, async (req, res) => {
  try {
    const token = readCookie(req, "ulugbek_admin");
    let email = "admin";
    try { email = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).email || email; } catch (_) {}
    const policy = await agentPermissions.update(req.body?.capabilities, email);
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, policy });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || "Ruxsatlar saqlanmadi." });
  }
});

app.get("/api/admin/developer-agent/status", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, agent: developerAgent.status() });
});
app.post("/api/admin/developer-agent/run", requireAdmin, async (_req, res) => {
  const agent = await developerAgent.auditOnce();
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, agent });
});
app.get("/api/admin/developer-agent/proposals", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, proposals: developerAgent.listProposals() });
});
app.post("/api/admin/developer-agent/proposals/:id/review", requireAdmin, (req, res) => {
  try {
    const proposal = developerAgent.reviewProposal(req.params.id, req.body?.decision, req.body?.note);
    if (!proposal) return res.status(404).json({ error: "Taklif topilmadi." });
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, proposal, note: "Tasdiqlash taklifni chiqarishga ruxsat beradi, lekin kodni avtomatik o‘zgartirmaydi yoki deploy qilmaydi." });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message || "Taklif holati saqlanmadi." });
  }
});

app.get("/api/admin/tasks", requireAdmin, (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, tasks: agentRuntime.listTasks() });
});
app.post("/api/admin/tasks", requireAdmin, async (req, res) => {
  try {
    const task = await agentRuntime.createTask({ prompt: req.body?.prompt, role: req.body?.role });
    res.status(202).set("Cache-Control", "no-store").json({ ok: true, task });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || "Vazifa qo‘shilmadi." });
  }
});
app.get("/api/admin/tasks/:id", requireAdmin, (req, res) => {
  const task = agentRuntime.getTask(req.params.id);
  if (!task) return res.status(404).json({ error: "Vazifa topilmadi." });
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, task });
});
app.post("/api/admin/tasks/:id/cancel", requireAdmin, (req, res) => {
  try {
    const task = agentRuntime.cancelTask(req.params.id);
    if (!task) return res.status(404).json({ error: "Vazifa topilmadi." });
    res.json({ ok: true, task });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || "Vazifa bekor qilinmadi." });
  }
});
app.post("/api/admin/tasks/:id/review", requireAdmin, (req, res) => {
  try {
    const task = agentRuntime.reviewTask(req.params.id, req.body?.decision);
    if (!task) return res.status(404).json({ error: "Vazifa topilmadi." });
    res.json({ ok: true, task });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || "Qaror saqlanmadi." });
  }
});

app.get("/api/coding/languages", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, ...codingLanguageEngine.status() });
});
app.post("/api/coding/validate", (req, res) => {
  try {
    const files = codingLanguageEngine.normalizeGeneratedFiles(req.body?.files);
    return res.json({ ok: true, valid: true, files: files.map(({ path, language, reason }) => ({ path, language, reason })) });
  } catch (error) {
    return res.status(400).json({ ok: false, valid: false, error: error.message || "Kod taklifi tekshirilmadi." });
  }
});

app.post("/api/language/analyze", (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) return res.status(400).json({ error: "Matn bo‘sh bo‘lmasligi kerak." });
  if (text.length > 4000) return res.status(413).json({ error: "Matn 4000 belgidan oshmasligi kerak." });
  const detected = languageModule.detectLanguage(text);
  return res.json({ ok: true, detected, linguistic: languageCognition.analyze(text), instruction: languageModule.buildLanguageInstruction(text) });
});

app.get("/api/translation/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, translation: translationService.status(), coreLanguage: "uz" });
});
app.post("/api/translation/translate", async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const targetLanguage = typeof req.body?.targetLanguage === "string" ? req.body.targetLanguage.trim().toLowerCase() : "uz";
  const sourceLanguage = typeof req.body?.sourceLanguage === "string" ? req.body.sourceLanguage.trim().toLowerCase() : "auto";
  if (!text) return res.status(400).json({ error: "Tarjima matni bo‘sh bo‘lmasligi kerak." });
  if (text.length > 4000) return res.status(413).json({ error: "Tarjima matni 4000 belgidan oshmasligi kerak." });
  try {
    const result = await translationService.translate(text, { targetLanguage, sourceLanguage });
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, ...result });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ error: error.message || "Tarjima bajarilmadi." });
  }
});

app.get("/api/language/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, language: languageModule.status(), languageLearning: languageLearningWorker.status(),
    youtube: youtubeTranscript.status(), voice: voiceLanguageLearning.status() });
});

app.get("/api/language/sources", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, sources: openLanguageSources.status() });
});

app.post("/api/admin/language/sources/sync", requireAdmin, async (_req, res) => {
  try {
    const sources = await openLanguageSources.sync({ force: true });
    await languageLearningWorker.runOnce();
    return res.json({ ok: true, sources, learning: languageLearningWorker.status() });
  } catch (error) {
    return res.status(503).json({ ok: false, error: error.message || "Ochiq til manbalari sinxronlanmadi." });
  }
});

app.get("/api/cognition/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  const training = languageLearningWorker.status();
  res.json({
    ok: true,
    language: languageModule.status(),
    emotion: emotionalIntelligence.status(),
    ethics: ethicalReasoning.status(),
    voice: { input: "browser-speech-recognition", output: "browser-speech-synthesis", requiresMicrophonePermission: true },
    conversationPipeline: conversationOrchestrator.status(),
    independentLanguage: training,
    storage: {
      dataDirectoryConfigured: Boolean(process.env.ULUGBEK_DATA_DIR),
      durableStorageConfirmed: false,
      persistentStoragePathConfigured: Boolean(process.env.ULUGBEK_DATA_DIR),
      warning: "A data path alone does not prove durable storage. Confirm that a persistent disk is mounted before relying on learned data after redeploy."
    }
  });
});

app.post("/api/cognition/analyze", (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) return res.status(400).json({ error: "Matn bo‘sh bo‘lmasligi kerak." });
  if (text.length > 4000) return res.status(413).json({ error: "Matn 4000 belgidan oshmasligi kerak." });
  return res.json({ ok: true, language: languageModule.detectLanguage(text), linguistic: languageCognition.analyze(text), emotion: emotionalIntelligence.responseGuidance(text), ethics: ethicalReasoning.evaluate(text) });
});

app.get("/api/version", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, app: "ULUGBEK AI", version: "0.3.2", commit: BUILD_COMMIT, branch: BUILD_BRANCH, startedAt: SERVER_STARTED_AT, node: process.version, endpoints: { health: "/api/health", research: "/api/research/status", learning: "/api/lab/learning/status", ai: "/api/ai/status", vizor: "/api/vizor/status" } });
});

app.get("/api/independent/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, model: independentModel.status() });
});
const independentAnswerRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 8, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Mustaqil model so‘rovlari limiti tugadi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});
app.post("/api/independent/answer", independentAnswerRateLimit, async (req, res) => {
  try {
    const result = await independentModel.answer(req.body?.message);
    res.set("Cache-Control", "no-store");
    return res.json(result);
  } catch (error) {
    return res.status(error.statusCode || 503).json({
      ok: false,
      error: error.statusCode ? error.message : "Mustaqil bilim mexanizmi hozir javob bera olmadi."
    });
  }
});

app.use("/api/ai/connection", require("./modules/ai-connection-api").createAiConnectionRouter());

app.get("/api/ai/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, agentCount: 1, agentName: "ULUGBEK Universal Agent", coordinatorArchitecture: "single-coordinator-dynamic-specialists", parallelChat: universalChatOrchestrator.status(), specialistFleet: agentFleet.status(), model: singleAgent.status(), language: languageModule.status(), emotion: emotionalIntelligence.status(), ethics: ethicalReasoning.status(), conversationPipeline: conversationOrchestrator.status(), independentLanguage: languageLearningWorker.status(), mathEngine: "native-safe-arithmetic", research: "public-read-only-with-source-checks" });
});

app.get("/api/health", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    ok: true,
    app: "ULUGBEK AI",
    version: "0.3.2",
    buildCommit: BUILD_COMMIT,
    buildBranch: BUILD_BRANCH,
    startedAt: SERVER_STARTED_AT,
    processUptimeSeconds: Math.floor(process.uptime()),
    aiConfigured: singleAgent.status().configured,
    nativeReasoningReady: true,
    trainedLanguageModelReady: languageCognition.status().modelTrained,
    independentLanguageModelTrained: languageCognition.status().modelTrained,
    independentLanguageModelType: languageCognition.status().modelType,
    languageTraining: languageLearningWorker.status(),
    publicResearchWorker: learningWorkerForAdmin.status(),
    languageModuleReady: languageModule.status().ready,
    emotionalIntelligenceReady: emotionalIntelligence.status().ready,
    ethicalReasoningReady: ethicalReasoning.status().ready,
    conversationPipelineReady: conversationOrchestrator.status().ready,
    localModelConfigured: singleAgent.status().configured && singleAgent.status().provider === "openai-compatible" && singleAgent.status().localEndpoint === true,
    externalAiApiEnabled: singleAgent.status().configured && (["gemini", "anthropic"].includes(singleAgent.status().provider) || (singleAgent.status().provider === "openai-compatible" && singleAgent.status().localEndpoint !== true)),
    modelProvider: singleAgent.status().provider,
    modelName: singleAgent.status().model || null,
    agentCount: 1,
    parallelChat: universalChatOrchestrator.status(),
    agentFleet: agentFleet.status(),
    agentSdk: singleAgent.status().agentSdk || { configured: false },
    mode: !singleAgent.status().configured ? "native-single-agent-fallback-no-model" :
      singleAgent.status().provider === "openai-compatible" ? "openai-compatible-model" : "external-ai-provider",
    storageMode: process.env.ULUGBEK_DATABASE_URL ? "neon-postgresql" : "local-json",
    ulugbekKnowledgeDatabaseConfigured: Boolean(process.env.ULUGBEK_DATABASE_URL),
    vizorDatabaseConfigured: Boolean(process.env.VIZOR_DATABASE_URL),
    workerConcurrency: 1,
    multiInstanceSafe: false,
    automaticFailoverReady: false
  });
});

app.get("/api/diagnostics", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    ok: true,
    app: "ULUGBEK AI",
    backend: "running",
    ai: singleAgent.status().configured ? "self-hosted-single-agent-no-external-ai" : "native-single-agent-fallback-no-external-ai",
    agentCount: 1,
    model: singleAgent.status(),
    publicWebResearch: "available-through-lab-route-when-server-has-internet",
    knowledgeStorage: process.env.ULUGBEK_DATABASE_URL ? "Neon PostgreSQL" : "server-local-json-files",
    agentMemory: "single-agent memory per browser session; JSON file; durable hosting storage must be configured",
    voiceInput: "browser-dependent-and-user-permission-required",
    voiceOutput: "browser-dependent",
    autonomousAgents: "one ULUGBEK Universal Agent coordinator with short-lived researcher, analyst, engineer, verifier, legal, translator, business and generalist specialists; separate background knowledge-fetch worker",
    developerAgent: developerAgent.status(),
    automaticFailover: "not-configured-requires-authorized-backup-host",
    productionDatabase: process.env.VIZOR_DATABASE_URL ? "vizor-postgresql-separate-project" : "vizor-database-not-configured",
    agentExecution: "chat uses bounded short-lived specialist delegation; specialists share a configured model or fall back to the native evidence-gated reasoning engine; external writes and deploy remain disabled unless separately authorized",
    nativeReasoning: "ulugbek-native-rule-reasoner-v1; deterministic symbolic planning; not a trained neural language model",
    cognition: { language: languageModule.status(), languageLearning: languageLearningWorker.status(), emotion: emotionalIntelligence.status(), ethics: ethicalReasoning.status(), conversationPipeline: conversationOrchestrator.status() },
    externalAiApiEnabled: false,
    trainedLanguageModelReady: languageCognition.status().modelTrained,
    languageModule: languageModule.status(),
    independentLanguage: languageLearningWorker.status(),
    note: "Agent navbati server jarayoni ishlayotganida bajariladi. Hosting qayta ishga tushsa yoki uxlab qolsa 24/7 kafolatlanmaydi. JSON saqlash vaqtinchalik; doimiy ishlab chiqarish uchun PostgreSQL/Redis va alohida worker kerak. Bu diagnostika end-to-end sinov o‘rnini bosmaydi."
  });
});

function createPlan(task) {
  const lower = task.toLocaleLowerCase("uz");
  let title = "Umumiy vazifa";
  let roles = ["Core Coordinator", "Research Agent", "Builder Agent", "Verifier Agent"];
  if (/(ilova|sayt|veb|dastur|kod|no.?code|web.?app)/i.test(lower)) {
    title = "Ilova yaratish";
    roles = ["Core Coordinator", "Product Agent", "Builder Agent", "Verifier Agent"];
  } else if (/(biznes|savdo|do‘kon|dok.on|daromad|mijoz)/i.test(lower)) {
    title = "Biznes va mahsulot";
    roles = ["Core Coordinator", "Research Agent", "Business Agent", "Verifier Agent"];
  } else if (/(marketing|reklama|kontent|auditoriya)/i.test(lower)) {
    title = "Marketing";
    roles = ["Core Coordinator", "Research Agent", "Marketing Agent", "Verifier Agent"];
  } else if (/(o‘rgan|ta'lim|kurs|dars|til)/i.test(lower)) {
    title = "Ta'lim";
    roles = ["Core Coordinator", "Research Agent", "Education Agent", "Verifier Agent"];
  }
  return {
    title,
    steps: [
      { title: "Maqsad va natijani aniqlash", detail: "Kutilayotgan natija, cheklovlar va muvaffaqiyat mezonini belgilang.", role: roles[0] },
      { title: "Vazifani kichik qadamlarga ajratish", detail: "Kerakli ma’lumotlar va bajarish ketma-ketligini aniqlang.", role: roles[1] },
      { title: "Bajarish rejasini tayyorlash", detail: "Eng muhim ishni birinchi qo‘yib, resurslar va bog‘liqliklarni belgilang.", role: roles[2] },
      { title: "Natijani tekshirish", detail: "Xatolar, xavfsizlik, sifat va keyingi qadamlarni tekshiring.", role: roles[3] }
    ],
    note: "Bu reja tuzish MVPsi. Tashqi tizimlarda harakat, kodni ishga tushirish, pul sarflash yoki ma’lumot nashr etish uchun alohida vositalar, ruxsatlar va xavfsizlik nazorati zarur."
  };
}

const appIntegrationPolicy = require("./modules/app-integration-policy");

app.get("/api/integrations/app-stores", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(appIntegrationPolicy.getIntegrationCatalog());
});

const capabilityCatalog = require("./modules/catalog");
const workflowGate = require("./modules/workflow-gate");
const securityPolicy = require("./modules/security-policy");
const globalSafetyShield = require("./modules/global-safety-shield");

app.get("/api/security/policy", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, product: "ULUGBEK AI", policy: securityPolicy.getSecurityPolicy() });
});

app.get("/api/workflows/policy", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, policy: workflowGate.getWorkflowPolicy() });
});

app.post("/api/workflows", (req, res) => {
  const task = typeof req.body?.task === "string" ? req.body.task.trim() : "";
  if (!task) return res.status(400).json({ error: "Vazifa matni bo‘sh bo‘lmasligi kerak." });
  if (task.length > MAX_TASK_LENGTH) return res.status(413).json({ error: "Vazifa 4000 belgidan oshmasligi kerak." });
  const action = typeof req.body?.action === "string" ? req.body.action.trim().slice(0, 80) : "";
  try {
    const workflow = workflowGate.createWorkflow(task, {
      action,
      externalEffect: req.body?.externalEffect === true
    });
    res.status(201).set("Cache-Control", "no-store").json({
      ok: true,
      workflow,
      execution: "disabled",
      note: "Bu endpoint xavfsiz reja yaratadi. U tashqi amalni bajarmaydi."
    });
  } catch (error) {
    res.status(400).json({ error: "Workflow yaratilmadi: " + (error.message || "noto‘g‘ri so‘rov.") });
  }
});

// Capability endpoints expose real readiness rather than planned feature labels.
app.get("/api/capabilities", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const [knowledge, tools] = await Promise.all([knowledgeStore.status(), Promise.resolve(universalToolHub.status())]);
    return res.json({
      ok: true, agentCount: 1, architecture: "single-universal-agent-with-dynamic-specialists", parallelChat: universalChatOrchestrator.status(), specialistFleet: agentFleet.status(),
      chatSupport: {
        domains: ["general-questions", "public-research", "coding", "translation", "documents", "business", "education", "creative-writing", "mathematics", "legal-information"],
        research: { chatRouting: true, mode: "public-read-only", sourceChecking: true },
        coding: { chatDrafting: true, languages: codingLanguageEngine.status().languageCount, sandboxExecution: tools.python.ready },
        translation: translationService.status(),
        documents: { chatDrafting: true, fileExport: tools.documents.ready, supportedExportFormats: tools.documents.supportedFormats, mode: "text-draft-unless-file-adapter-ready" },
        business: { analysisAndPlanning: true, externalAutomation: false },
        education: { explanationsAndLessons: true },
        creative: { textDrafting: true },
        mathematics: { safeArithmetic: true },
        legal: { officialSourceResearch: true, jurisdictionCheck: true },
        externalActions: { enabled: false, humanApprovalRequired: true }
      },
      multiSourceResearch: { ready: true, mode: "cross-domain-open-page-reading", automaticFactVerification: false },
      youtube: youtubeTranscript.status(),
      coding: codingLanguageEngine.status(),
      files: tools.documents,
      persistentKnowledge: knowledge,
      practicalAgent: { ready: true, taskQueue: true, externalExecution: false, resultVerification: "per-tool" }
    });
  } catch (_) {
    return res.status(503).json({ ok: false, error: "Imkoniyatlar holatini o‘qib bo‘lmadi." });
  }
});

app.post("/api/research/compare", capabilityRateLimit, async (req, res) => {
  try {
    const result = await multiSourceResearch.compareSources(req.body?.query);
    res.set("Cache-Control", "no-store");
    return res.json(result);
  } catch (error) {
    return res.status(error.statusCode || 502).json({ ok: false, error: error.message || "Ko‘p manbali tekshiruv bajarilmadi." });
  }
});

app.post("/api/admin/youtube/learn", requireAdmin, capabilityRateLimit, async (req, res) => {
  try {
    const imported = await youtubeTranscript.importForLanguageLearning(req.body?.url || req.body?.videoId);
    if (imported.imported) await languageLearningWorker.runOnce();
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, ...imported, learning: languageLearningWorker.status() });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ ok: false, error: error.message || "YouTube videodarsini til o‘rganish omboriga qo‘shib bo‘lmadi." });
  }
});

app.post("/api/admin/language/voice/learn", requireAdmin, capabilityRateLimit, async (req, res) => {
  try {
    const imported = await voiceLanguageLearning.saveTranscript({
      text: req.body?.text,
      language: req.body?.language,
      consent: req.body?.consent === true
    });
    if (imported.imported) await languageLearningWorker.runOnce();
    res.set("Cache-Control", "no-store");
    return res.status(imported.duplicate ? 200 : 201).json({ ok: true, ...imported, learning: languageLearningWorker.status() });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ ok: false, error: error.message || "Ovozli matn til korpusiga qo‘shilmadi." });
  }
});

app.post("/api/youtube/transcript", capabilityRateLimit, async (req, res) => {
  try {
    const result = await youtubeTranscript.getTranscript(req.body?.url || req.body?.videoId);
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, ...result });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ ok: false, error: error.message || "YouTube subtitrini o‘qib bo‘lmadi." });
  }
});

app.get("/api/modules", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ ok: true, product: "ULUGBEK AI", note: "planned modullar hali ishlaydigan integratsiya emas.", modules: capabilityCatalog.listModules() });
});


app.get("/api/agent/fleet/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, fleet: agentFleet.status() });
});

app.post("/api/agent/fleet/run", requireAdmin, plannerRateLimit, async (req, res) => {
  try {
    const result = await agentFleet.runTask(req.body?.task, { evidence: [], context: null });
    return res.status(result.ok ? 200 : 503).set("Cache-Control", "no-store").json(result);
  } catch (error) {
    return res.status(error.statusCode || 400).json({ ok: false, error: error.message || "Agent jamoasi ishlamadi." });
  }
});

app.get("/api/agent/core/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, agent: universalAgentCore.getStatus() });
});

app.post("/api/agent/core/plan", plannerRateLimit, (req, res) => {
  try {
    const plan = universalAgentCore.createTaskPlan(req.body?.task);
    res.set("Cache-Control", "no-store");
    return res.status(plan.status === "blocked" ? 403 : 201).json({
      ok: plan.status !== "blocked",
      plan,
      note: "Bu professional core vazifani tahlil qiladi va xavfsiz reja tuzadi. Tashqi amallar hozircha avtomatik bajarilmaydi."
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ ok: false, error: error.message || "Vazifa rejasi tuzilmadi." });
  }
});

// Scoped tool adapters: all writes are authenticated and repository allowlisted.
app.get("/api/agent/tools/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, tools: universalToolHub.status() });
});

app.get("/api/agent/reports", requireAdmin, async (req, res) => {
  try {
    const reports = await universalToolHub.listReports(req.query.limit);
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, reports });
  } catch (_) {
    return res.status(503).json({ ok: false, error: "Agent hisobotlarini o‘qib bo‘lmadi." });
  }
});

app.post("/api/agent/github/pull-request", requireAdmin, plannerRateLimit, async (req, res) => {
  try {
    const result = await universalToolHub.createPullRequest(req.body || {});
    const report = await universalToolHub.writeReport({
      task: "GitHub PR: " + result.url,
      status: "submitted-for-review",
      actions: ["Allowlist ichidagi repository uchun branch va PR yaratildi."],
      checks: ["GitHub API PR raqami: " + result.number, "Merge avtomatik bajarilmadi."],
      limitations: ["CI va code review PR ochilgandan keyin tekshiriladi."]
    });
    res.set("Cache-Control", "no-store");
    return res.status(201).json({ ok: true, pullRequest: result, report });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ ok: false, error: error.message || "GitHub PR yaratilmadi." });
  }
});

app.post("/api/agent/python/run", requireAdmin, plannerRateLimit, async (req, res) => {
  try {
    const result = await universalToolHub.runPythonSandbox(req.body?.source);
    const report = await universalToolHub.writeReport({
      task: "Izolyatsiyalangan Python kodini bajarish",
      status: result.ok ? "completed" : "failed",
      actions: ["Kod faqat masofaviy sandbox adapteriga yuborildi."],
      checks: ["Sandbox exitCode: " + result.exitCode],
      limitations: ["Natija sandbox konfiguratsiyasiga bog‘liq."]
    });
    res.set("Cache-Control", "no-store");
    return res.json({ ok: result.ok, result, report });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ ok: false, error: error.message || "Python sandbox bajarilmadi." });
  }
});

function signedAgentUser(req) {
  const header = String(req.get("Authorization") || "");
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return universalToolHub.verifyUserToken(token);
}
app.get("/api/agent/private-memory", async (req, res) => {
  const userId = signedAgentUser(req);
  if (!userId) return res.status(401).json({ ok: false, error: "Shaxsiy xotira uchun haqiqiy imzolangan foydalanuvchi tokeni kerak." });
  try {
    const memory = await universalToolHub.readPrivateMemory(userId);
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, memory });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ ok: false, error: error.message });
  }
});
app.put("/api/agent/private-memory", async (req, res) => {
  const userId = signedAgentUser(req);
  if (!userId) return res.status(401).json({ ok: false, error: "Shaxsiy xotira uchun haqiqiy imzolangan foydalanuvchi tokeni kerak." });
  try {
    const result = await universalToolHub.savePrivateMemory(userId, req.body?.content);
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, memory: result });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ ok: false, error: error.message });
  }
});

app.post("/api/agent/plan", plannerRateLimit, async (req, res) => {
  const task = typeof req.body?.task === "string" ? req.body.task.trim() : "";
  if (!task) return res.status(400).json({ error: "Vazifa matni bo‘sh bo‘lmasligi kerak." });
  if (task.length > MAX_TASK_LENGTH) return res.status(413).json({ error: "Vazifa 4000 belgidan oshmasligi kerak." });

  return res.json({ plan: createPlan(task), mode: "native-rules", notice: "Reja tashqi AI modelisiz, mahalliy qoidalar asosida tuzildi." });
});

app.get("/api/images/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  const status = imageGenerator.status();
  res.json({ ok: true, imageGeneration: { ...status, enabled: true, nativeFallback: true, provider: status.enabled ? status.provider : "native-svg" } });
});
async function mediaWorkerRequest(kind, payload) {
  const url = String(process.env.MEDIA_WORKER_URL || "").trim().replace(/\/$/, "");
  const token = String(process.env.MEDIA_WORKER_TOKEN || "").trim();
  if (!url || !token) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), kind === "video" ? 15000 : 10000);
  try {
    const response = await fetch(url + "/api/media/worker/" + kind, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(payload), redirect: "error", signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch (_) { return null; } finally { clearTimeout(timer); }
}
function validMediaWorker(req) {
  const token = String(process.env.MEDIA_WORKER_TOKEN || "");
  const supplied = String(req.get("Authorization") || "");
  return Boolean(token && supplied === "Bearer " + token);
}
app.post("/api/media/worker/:kind", async (req, res) => {
  if (!validMediaWorker(req)) return res.status(401).json({ error: "Media worker ruxsati noto‘g‘ri." });
  res.set("Cache-Control", "no-store");
  try {
    const kind = req.params.kind;
    if (kind === "image") return res.json({ ok: true, ...nativeMediaEngine.makeImage(req.body?.prompt, req.body) });
    if (kind === "video") return res.json({ ok: true, ...nativeMediaEngine.makeVideo(req.body?.prompt) });
    if (kind === "voice") return res.json(nativeMediaEngine.makeVoice(req.body?.text, req.body));
    return res.status(404).json({ error: "Media worker turi topilmadi." });
  } catch (error) { return res.status(error.status || 400).json({ error: error.message || "Media worker xatosi." }); }
});
const uzbekTts = require("./modules/uzbek-tts");
const voiceRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 8, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Ovoz yaratish limiti tugadi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});
app.get("/api/media/generation/status", (_req, res) => res.json({ ok: true, native: { enabled: true, image: "native-svg", video: "animated-svg", voice: uzbekTts.status().provider }, worker: { configured: Boolean(process.env.MEDIA_WORKER_URL) } }));
app.get("/api/voice/status", (_req, res) => res.set("Cache-Control", "no-store").json({ ok: true, voice: uzbekTts.status() }));
app.post("/api/voice/generate", voiceRateLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const audio = await uzbekTts.generate(req.body?.text, { voice: req.body?.voice });
    res.set("Content-Type", "audio/wav");
    res.set("Content-Length", String(audio.length));
    res.set("X-Voice-Provider", uzbekTts.status().provider);
    return res.status(200).send(audio);
  } catch (error) {
    console.error("Uzbek TTS generation failed:", error.message);
    return res.status(error.status || 503).json({ error: error.message || "O‘zbekcha audio yaratilmadi." });
  }
});
app.post("/api/images/generate", imageRateLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    if (imageGenerator.status().enabled) return res.json({ ok: true, ...await imageGenerator.generate(req.body?.prompt, { size: req.body?.size, style: req.body?.style }), provider: imageGenerator.status().provider });
    const remote = await mediaWorkerRequest("image", { prompt: req.body?.prompt, style: req.body?.style, size: req.body?.size });
    return res.json(remote || { ok: true, ...nativeMediaEngine.makeImage(req.body?.prompt, req.body), provider: "native-svg" });
  } catch (error) { return res.status(error.status || 502).json({ error: error.message || "Rasm yaratib bo‘lmadi." }); }
});
app.get("/api/videos/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  const status = videoGenerator.status();
  res.json({ ok: true, videoGeneration: { ...status, enabled: true, nativeFallback: true, provider: status.enabled ? status.provider : "native-animated-svg" } });
});
app.post("/api/videos/generate", videoRateLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    if (videoGenerator.status().enabled) return res.json({ ok: true, ...await videoGenerator.generate(req.body?.prompt), provider: "self-hosted-comfyui" });
    const remote = await mediaWorkerRequest("video", { prompt: req.body?.prompt });
    return res.json(remote || { ok: true, ...nativeMediaEngine.makeVideo(req.body?.prompt), provider: "native-animated-svg" });
  } catch (error) { return res.status(error.status || 502).json({ error: error.message || "Video yaratib bo‘lmadi." }); }
});
const videoStudioRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Video Studio loyiha yaratish limiti tugadi. Keyinroq urinib ko‘ring." }
});
app.get("/api/video-studio/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, ...longVideoEngine.status(), videoProvider: videoGenerator.status() });
});
app.get("/api/video-studio/projects", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try { return res.json({ ok: true, projects: await longVideoEngine.list() }); }
  catch (error) { return res.status(500).json({ error: "Video loyihalarini o‘qib bo‘lmadi." }); }
});
app.post("/api/video-studio/projects", videoStudioRateLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const project = await longVideoEngine.create(req.body || {});
    return res.status(201).json({ ok: true, project });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message || "Film rejasini yaratib bo‘lmadi." });
  }
});
app.get("/api/video-studio/projects/:id", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try { return res.json({ ok: true, project: await longVideoEngine.get(req.params.id) }); }
  catch (error) { return res.status(error.status || 500).json({ error: error.message || "Film loyihasi topilmadi." }); }
});
app.patch("/api/video-studio/projects/:id/scenes/:sceneId", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const project = await longVideoEngine.updateScene(req.params.id, req.params.sceneId, req.body || {});
    return res.json({ ok: true, project });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message || "Sahna yangilanmadi." });
  }
});

const mediaSearchRateLimit = rateLimit({
  windowMs: 60 * 1000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Media qidiruv limiti tugadi. Bir daqiqadan keyin qayta urinib ko‘ring." }
});

app.get("/api/media/status", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    return res.json({ ok: true, mediaLibrary: await mediaLibrary.status() });
  } catch (_) {
    return res.status(503).json({ error: "Media ombori holatini o‘qib bo‘lmadi." });
  }
});

app.get("/api/media/search", mediaSearchRateLimit, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const kind = ["all", "image", "video"].includes(req.query.kind) ? req.query.kind : "all";
    const result = await mediaLibrary.search(req.query.q, { kind, limit: req.query.limit });
    return res.json({ ok: true, ...result, importRequiresAdmin: true });
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message || "Ochiq media manbalarini qidirib bo‘lmadi." });
  }
});

app.post("/api/admin/media/import", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const result = await mediaLibrary.importAsset({ id: req.body?.id });
    return res.status(result.duplicate ? 200 : 201).json({ ok: true, ...result });
  } catch (error) {
    return res.status(error.status || 502).json({ error: error.message || "Media omborga saqlanmadi." });
  }
});

app.get("/api/admin/media/library", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const kind = ["image", "video"].includes(req.query.kind) ? req.query.kind : undefined;
    return res.json({ ok: true, items: await mediaLibrary.list({ kind, limit: req.query.limit }) });
  } catch (_) {
    return res.status(503).json({ error: "Media omborini o‘qib bo‘lmadi." });
  }
});

app.get("/api/admin/media/status", requireAdmin, async (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, mediaLibrary: await mediaLibrary.status() });
});

app.get("/api/research/status", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    return res.json({ ok: true, researchCache: await researchCache.status() });
  } catch (_) {
    return res.status(503).json({ ok: false, error: "Tadqiqot bilim bazasi holatini o‘qib bo‘lmadi." });
  }
});

app.post("/api/admin/knowledge/reindex-vector", requireAdmin, async (_req, res) => {
  try {
    const result = await knowledgeStore.reindexVectors(Number(_req.query.limit) || 500, Number(_req.query.offset) || 0);
    return res.json({ ok: true, ...result });
  } catch (error) {
    return res.status(503).json({ error: error.message || "Vektor indeksni qayta qurib bo‘lmadi." });
  }
});

app.get("/api/admin/knowledge/status", requireAdmin, async (_req, res) => {
  try { res.set("Cache-Control", "no-store"); return res.json({ ok: true, knowledge: await knowledgeStore.status() }); }
  catch (_) { return res.status(503).json({ error: "Bilim ombori holatini o‘qib bo‘lmadi." }); }
});
app.post("/api/admin/knowledge/ingest", requireAdmin, async (req, res) => {
  try {
    const result = await knowledgeStore.ingest({
      title: req.body?.title, author: req.body?.author, source: req.body?.source,
      language: req.body?.language, content: req.body?.content
    });
    res.set("Cache-Control", "no-store");
    return res.status(201).json(result);
  } catch (error) {
    return res.status(error.statusCode || 500).json({ error: error.message || "Bilim hujjati saqlanmadi." });
  }
});
app.post("/api/admin/knowledge/upload", requireAdmin,
  express.raw({ type: ["application/pdf", "application/epub+zip", "application/octet-stream"], limit: "50mb" }),
  async (req, res) => {
    const worker = String(process.env.KNOWLEDGE_WORKER_URL || "").replace(/\/$/, "");
    const token = process.env.KNOWLEDGE_WORKER_TOKEN || "";
    const filename = String(req.query.filename || req.headers["x-filename"] || "document.pdf").slice(0, 240);
    if (!worker || !token) return res.status(503).json({ error: "PDF/EPUB worker server sozlanmagan." });
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "PDF yoki EPUB fayl yuboring." });
    try {
      const extracted = await fetch(worker + "/extract", {
        method: "POST", headers: {
          authorization: "Bearer " + token,
          "content-type": req.headers["content-type"] || "application/octet-stream",
          "x-filename": filename
        }, body: req.body, signal: AbortSignal.timeout(90000)
      });
      const data = await extracted.json();
      if (!extracted.ok) return res.status(extracted.status).json({ error: data.detail || "Hujjat o‘qilmadi." });
      const saved = await knowledgeStore.ingest({
        title: String(req.query.title || filename).slice(0, 300),
        author: String(req.query.author || "").slice(0, 200),
        source: "user://upload/" + crypto.createHash("sha256").update(req.body).digest("hex"),
        language: String(req.query.language || "auto").slice(0, 24),
        content: data.text
      });
      return res.status(201).json({ ...saved, filename, format: data.format, sections: data.sections });
    } catch (error) {
      return res.status(503).json({ error: error.message || "Hujjatni import qilish xatosi." });
    }
  });

function requireKnowledgeWorker(req, res, next) {
  const expected = process.env.KNOWLEDGE_API_TOKEN || "";
  const supplied = req.get("X-Knowledge-Worker-Token") || "";
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Internal knowledge token required." });
  }
  return next();
}

app.post("/api/internal/knowledge/upload", requireKnowledgeWorker,
  express.raw({ type: ["application/pdf", "application/epub+zip", "application/octet-stream"], limit: "50mb" }),
  async (req, res) => {
    const worker = String(process.env.KNOWLEDGE_WORKER_URL || "").replace(/\/$/, "");
    const token = process.env.KNOWLEDGE_WORKER_TOKEN || "";
    const filename = String(req.headers["x-filename"] || "document.pdf").slice(0, 240);
    if (!worker || !token) return res.status(503).json({ error: "PDF/EPUB worker server sozlanmagan." });
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: "PDF yoki EPUB fayl yuboring." });
    try {
      const extracted = await fetch(worker + "/extract", {
        method: "POST", headers: { authorization: "Bearer " + token,
          "content-type": req.headers["content-type"] || "application/octet-stream", "x-filename": filename },
        body: req.body, signal: AbortSignal.timeout(90000)
      });
      const data = await extracted.json();
      if (!extracted.ok) return res.status(extracted.status).json({ error: data.detail || "Hujjat o‘qilmadi." });
      const saved = await knowledgeStore.ingest({
        title: filename, author: "", source: "user://archive/" + crypto.createHash("sha256").update(req.body).digest("hex"),
        language: "auto", content: data.text
      });
      return res.status(201).json({ ...saved, filename, format: data.format, sections: data.sections });
    } catch (error) {
      return res.status(503).json({ error: error.message || "Arxiv hujjatini import qilish xatosi." });
    }
  });


const VAULT_UPLOAD_PART_BYTES = 16 * 1024 * 1024;
function vaultUploadConfig() {
  return { base: String(process.env.VAULT_URL || "").replace(/\/$/, ""), token: String(process.env.VAULT_TOKEN || "") };
}
app.post("/api/admin/knowledge/vault-upload/start", requireAdmin, express.json({ limit: "8kb" }), async (req, res) => {
  const { base, token } = vaultUploadConfig();
  if (!base || !token) return res.status(503).json({ error: "Ikkinchi server sozlanmagan." });
  try {
    const upstream = await fetch(base + "/api/vault/multipart/start", {
      method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ size: req.body?.size, name: req.body?.name }), signal: AbortSignal.timeout(30000)
    });
    const body = await upstream.json();
    return res.status(upstream.status).json(body);
  } catch (_) { return res.status(503).json({ error: "Ikkinchi serverga ulanish amalga oshmadi." }); }
});
app.put("/api/admin/knowledge/vault-upload/:session/:part", requireAdmin,
  express.raw({ type: ["application/octet-stream"], limit: "16mb" }), async (req, res) => {
    const { base, token } = vaultUploadConfig();
    if (!base || !token) return res.status(503).json({ error: "Ikkinchi server sozlanmagan." });
    if (!Buffer.isBuffer(req.body) || !req.body.length || req.body.length > VAULT_UPLOAD_PART_BYTES) {
      return res.status(413).json({ error: "Bo‘lak 16 MiB dan oshmasligi kerak." });
    }
    try {
      const upstream = await fetch(base + "/api/vault/multipart/" + encodeURIComponent(req.params.session) + "/" + req.params.part, {
        method: "PUT", headers: { authorization: "Bearer " + token, "content-type": "application/octet-stream" },
        body: req.body, signal: AbortSignal.timeout(120000)
      });
      return res.status(upstream.status).json(await upstream.json());
    } catch (_) { return res.status(503).json({ error: "ZIP bo‘lagi ikkinchi serverga yetkazilmadi." }); }
  });
app.post("/api/admin/knowledge/vault-upload/:session/complete", requireAdmin, async (req, res) => {
  const { base, token } = vaultUploadConfig();
  if (!base || !token) return res.status(503).json({ error: "Ikkinchi server sozlanmagan." });
  try {
    const upstream = await fetch(base + "/api/vault/multipart/" + encodeURIComponent(req.params.session) + "/complete", {
      method: "POST", headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(120000)
    });
    return res.status(upstream.status).json(await upstream.json());
  } catch (_) { return res.status(503).json({ error: "ZIP yuklashni yakunlashda ikkinchi server javob bermadi." }); }
});
app.delete("/api/admin/knowledge/vault-upload/:session", requireAdmin, async (req, res) => {
  const { base, token } = vaultUploadConfig();
  if (!base || !token) return res.status(204).end();
  try {
    await fetch(base + "/api/vault/multipart/" + encodeURIComponent(req.params.session), {
      method: "DELETE", headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(15000)
    });
  } catch (_) {}
  return res.status(204).end();
});


// ZIP import/export is administrator-only. Archive entries are streamed and never extracted or executed.
app.post("/api/admin/knowledge/import.zip", requireAdmin,
  express.raw({ type: ["application/zip", "application/x-zip-compressed", "application/octet-stream"], limit: "20mb" }),
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!Buffer.isBuffer(req.body) || req.body.length < 4 ||
        req.body[0] !== 0x50 || req.body[1] !== 0x4b) {
      return res.status(400).json({ error: "Yaroqli ZIP fayl yuboring (PK imzosi tekshirilmadi)." });
    }
    try {
      const result = await knowledgeZip.importKnowledgeZip(req.body, knowledgeStore, languageCognition);
      return res.status(201).json(result);
    } catch (error) {
      return res.status(error.statusCode || 422).json({ error: error.message || "ZIP bilim omboriga import qilinmadi." });
    }
  });

app.get("/api/admin/knowledge/export.zip", requireAdmin, async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const archive = await knowledgeZip.createKnowledgeZip(knowledgeStore);
    res.set({
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="ulugbek-ai-knowledge.zip"',
      "X-Knowledge-Documents": String(archive.documents)
    });
    archive.outputStream.on("error", error => {
      console.error("Knowledge ZIP export stream failed:", error.message);
      if (!res.headersSent) res.status(500).end();
      else res.destroy(error);
    });
    archive.outputStream.pipe(res);
  } catch (error) {
    return res.status(503).json({ error: error.message || "ZIP arxiv yaratilmadi." });
  }
});

app.post("/api/admin/knowledge/read-url", requireAdmin, async (req, res) => {
  const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
  if (!url || url.length > 2000) return res.status(400).json({ error: "Ochiq HTTPS manzil kerak." });
  try {
    const page = await publicWebReader.readPublicPage(url);
    const saved = await knowledgeStore.ingest({
      title: req.body?.title || page.title, author: req.body?.author || "",
      source: page.source, language: req.body?.language || "auto", content: page.content
    });
    return res.status(201).json({ ...saved, fetchedAt: page.fetchedAt, contentType: page.contentType });
  } catch (error) {
    return res.status(error.statusCode || 422).json({ error: error.message || "Ochiq sahifa bilim omboriga qo‘shilmadi." });
  }
});
app.get("/api/admin/language-corpus/review-queue", requireAdmin, async (_req, res) => {
  try {
    const items = await languageCorpusStore.listPendingSources(30);
    res.set("Cache-Control", "no-store");
    res.json({ ok:true, items });
  } catch (error) {
    res.status(503).json({ ok:false, error:String(error.message||error).slice(0,180) });
  }
});
app.post("/api/admin/language-corpus/review", requireAdmin, async (req, res) => {
  try {
    const sourceId=String(req.body?.sourceId||"");
    const decision=String(req.body?.decision||"");
    const item=await languageCorpusStore.reviewSource(sourceId,decision);
    res.set("Cache-Control","no-store");
    res.json({ ok:true, item, note:decision==="approve"?"Manba administrator tomonidan tasdiqlandi.":"Manba rad etildi." });
  } catch (error) {
    res.status(400).json({ ok:false, error:String(error.message||error).slice(0,180) });
  }
});
app.get("/api/admin/language-corpus/status", requireAdmin, async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try { return res.json({ ok: true, corpus: await languageCorpusStore.status(), languageModel: languageCognition.status() }); }
  catch (_) { return res.status(503).json({ ok: false, error: "Til korpusi holatini o‘qib bo‘lmadi." }); }
});
app.post("/api/admin/knowledge/search", requireAdmin, async (req, res) => {
  const query = typeof req.body?.query === "string" ? req.body.query.trim() : "";
  if (query.length < 2 || query.length > 1000) return res.status(400).json({ error: "Qidiruv 2–1000 belgi bo‘lishi kerak." });
  try {
    const limit = req.body?.limit || 6;
    const [stored, corpus] = await Promise.all([
      knowledgeStore.search(query, limit),
      languageCorpusStore.searchApproved(query, limit).catch(() => [])
    ]);
    return res.json({ ok: true, results: [...stored, ...corpus].slice(0, Math.max(1, Math.min(Number(limit) || 6, 12))) });
  } catch (_) { return res.status(503).json({ error: "Bilim qidiruvi bajarilmadi." }); }
});

app.use("/api/chat", async (req, res, next) => {
  if (process.env.ULUGBEK_REQUIRE_ACCOUNT !== "true") return next();
  try {
    const header = String(req.get("Authorization") || "");
    const match = header.match(/^Bearer\s+(.+)$/i);
    const user = match ? await vizorLearning.verifyToken(match[1]) : null;
    if (!user) return res.status(401).json({ error: "Chatdan foydalanish uchun ULUGBEK AI akkauntiga kiring." });
    req.ulugbekUser = user;
    req.body = { ...(req.body || {}), sessionId: String(user.id).replace(/-/g, "") };
    next();
  } catch (_) { return res.status(503).json({ error: "Akkaunt sessiyasini tekshirib bo‘lmadi." }); }
});
const chatImageSearch = require("./modules/chat-image-search");
app.use("/api/chat", (req, res, next) => {
  if (req.method !== "POST") return next();
  const originalJson = res.json.bind(res);
  res.json = body => {
    if (!body || typeof body.reply !== "string" || !chatImageSearch.imageIntent(req.body?.message)) return originalJson(body);
    // Images are supplemental: never make the user's chat answer wait on external image providers.
    const imagePromise = chatImageSearch.searchImages(req.body.message, 4)
      .catch(error => {
        console.warn("Chat image search skipped:", String(error.message || error).slice(0, 140));
        return [];
      });
    const deadline = new Promise(resolve => {
      const timer = setTimeout(() => resolve([]), 2500);
      if (typeof timer.unref === "function") timer.unref();
    });
    Promise.race([imagePromise, deadline])
      .then(images => originalJson({ ...body, images: Array.isArray(images) ? images : [] }))
      .catch(() => originalJson({ ...body, images: [] }));
    return res;
  };
  next();
});
app.get("/api/system/memory/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  return res.json({ ok: true, memoryGuard: memoryGuard.status() });
});

app.post("/api/chat", chatRateLimit, memoryGuard.middleware(), async (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  const countryCode = legalResearch.normalizeCountryCode(req.body?.countryCode);
  const suppliedSessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
  const sessionId = /^[a-zA-Z0-9_-]{8,80}$/.test(suppliedSessionId) ? suppliedSessionId : crypto.randomUUID().replace(/-/g, "");
  req.chatSessionId = sessionId;
  res.set("Cache-Control", "no-store");
  if (!message) return res.status(400).json({ error: "Xabar bo‘sh bo‘lmasligi kerak." });
  if (message.length > MAX_TASK_LENGTH) return res.status(413).json({ error: "Xabar 4000 belgidan oshmasligi kerak." });
  if (/^admin$/iu.test(message)) {
    return res.json({
      reply: "Administrator paneli: /admin. Panelni ochish uchun administrator kirish kodi bilan alohida tizimga kiring.",
      mode: "admin-panel-shortcut",
      adminPanel: "/admin",
      authenticationRequired: true
    });
  }
  const preferenceUpdate = userPreferences.apply(sessionId, message);
  if (preferenceUpdate.changed) {
    const languageName = preferenceUpdate.preference?.name || "tanlangan";
    return res.json({ reply: "Tushundim. Endi sizga " + languageName + " tilida javob beraman. Bu sozlama ushbu brauzer suhbat identifikatoriga saqlanadi.", mode: "language-preference-saved", languagePreference: preferenceUpdate.preference?.code || null });
  }
  let conversationMessage = conversationMemory.expand(sessionId, message);
  if (conversationMemory.isJobDetailsRequest(message)) {
    const previousJobs = conversationMemory.getLastJobResults(sessionId);
    if (previousJobs.length) {
      const jobSearch = require("./modules/job-search");
      return res.json({ reply: jobSearch.formatJobContactSummary(previousJobs), mode: "job-search-contact-follow-up", jobSearchUsed: false, jobResultsCount: previousJobs.length });
    }
  }
  req.chatContextMessage = conversationMessage;
  // Reveal previously read sources only when the user explicitly asks for them.
  if (conversationMemory.isSourceRequest(message)) {
    const previousSources = conversationMemory.getSources(sessionId);
    if (!previousSources.length) {
      return res.json({
        reply: "Avvalgi javob uchun o‘qilgan manbalar ushbu suhbat xotirasida topilmadi. Asosiy savolingizni qayta yuboring, manbalarni tekshirib javob beraman.",
        mode: "source-history-unavailable",
        webSearchUsed: false
      });
    }
    const lines = previousSources.slice(0, 3).map((item, index) => {
      const excerpt = item.excerpt ? "\nTegishli joy: " + item.excerpt.slice(0, 520) : "";
      return (index + 1) + ". " + item.title + "\nManzil: " + item.url + excerpt;
    });
    return res.json({
      reply: "Oldingi javobda foydalanilgan, o‘qilgan manbalar:\n\n" + lines.join("\n\n"),
      mode: "previous-answer-sources",
      webSearchUsed: false,
      sourceCount: previousSources.length
    });
  }
  const inputSafety = require("./modules/input-safety").inspectUserMessage(message);
  const shieldDecision = globalSafetyShield.inspectChat({ message, sessionId, ip: req.ip, inputSafety });
  if (!shieldDecision.allowed) {
    return res.status(400).set("Cache-Control", "no-store").json({
      error: shieldDecision.message || inputSafety.message,
      safety: { blocked: true, category: shieldDecision.reason, quarantined: shieldDecision.quarantined === true }
    });
  }
  // Keep the original message in its detected language. The native language module
  // handles Uzbek, English, Russian, Turkish, and Kazakh without requiring a translation API.
  const conversationContext = conversationOrchestrator.analyze(conversationMessage);
  conversationContext.sessionId = crypto.createHash("sha256").update(String(req.ulugbekUser?.id || req.ip || "anonymous") + "|" + sessionId).digest("hex").slice(0, 48);
  conversationContext.agentPlan = universalAgentCore.createTaskPlan(conversationMessage);
  const savedLanguagePreference = userPreferences.get(sessionId);
  if (savedLanguagePreference) {
    conversationContext.language = { ...conversationContext.language, code: savedLanguagePreference.code, confidence: 1, explicit: true };
    conversationContext.responseLanguageInstruction = savedLanguagePreference.instruction;
    conversationContext.cognition.language = conversationContext.language;
    conversationContext.cognition.nativeLanguage = { ...conversationContext.cognition.nativeLanguage, language: conversationContext.language };
  }
  const cognition = conversationContext.cognition;
  const legalAssessment = legalResearch.classifyRequest(conversationMessage, countryCode);
  if (legalAssessment.potentiallyIllegal) {
    return res.json({
      reply: "Bu ish qonunni buzish, firibgarlik yoki hujjatni soxtalashtirishga olib kelishi mumkin. Bunday amaliy ko‘rsatma bera olmayman. Qonuniy yo‘lini topish, talablarni tekshirish yoki xatoni to‘g‘rilashga yordam beraman.",
      mode: "legal-safety-intervention",
      legal: { checked: false, risk: "potentially-unlawful", jurisdiction: legalAssessment.jurisdiction }
    });
  }
  if (legalAssessment.needsJurisdiction) {
    return res.json({
      reply: "Huquqiy javobni to‘g‘ri tekshirishim uchun qaysi davlat qonunlari bo‘yicha javob kerak? Sozlamalardan davlatni tanlang yoki davlat nomini yozing.",
      mode: "legal-needs-jurisdiction",
      legal: { checked: false, needsJurisdiction: true }
    });
  }
  const safetyReply = conversationOrchestrator.safetyReply(conversationContext);
  if (safetyReply) {
    return res.json({
      reply: safetyReply,
      mode: "integrated-safety-response",
      agents: ["ULUGBEK Universal Agent"],
      cognition,
      safety: { intervention: true, category: conversationContext.ethics.category }
    });
  }
  // Solve supported finite resource-constrained schedules exactly before web research.
  const resourceSchedule = require("./modules/resource-scheduling-solver").solveProjectSchedule(conversationMessage);
  if (resourceSchedule) return res.json({ ...resourceSchedule, agents: ["ULUGBEK Universal Agent", "Constraint Solver", "Schedule Optimizer", "Verifier"], cognition });
  // Solve supported finite constraint-cycle puzzles locally; no internet dependency.
  const constraintCycle = require("./modules/constraint-cycle-solver").solveFourNodeCycle(conversationMessage);
  if (constraintCycle) return res.json({ ...constraintCycle, agents: ["ULUGBEK Universal Agent", "Constraint Solver", "Verifier"], webSearchUsed: false, cognition });
  // CORE runs inside the main chat; no separate dashboard is needed.
  const nativeTaskResponder = require("./modules/native-task-responder");
  const coreTaskResponse = nativeTaskResponder.respond(conversationMessage, conversationContext.agentPlan);
  if (coreTaskResponse) {
    return res.json({ ...coreTaskResponse, core: { integrated: true, architecture: "single-chat-core", freeMode: FREE_NATIVE_MODE }, cognition });
  }
  // Universal research-first flow: every substantive request is searched on the public web.
  // Greetings, thanks and plain arithmetic remain local to avoid unnecessary network calls.
  const universalSearch = require("./modules/universal-web-search");
  const searchIntent = universalSearch.detectSearchIntent(conversationMessage);
  const taskRouting = taskIntentRouter.route(conversationMessage);
  const currentPopulationQuestion = universalSearch.isCurrentPopulationQuestion(conversationMessage);
  const nativeBrain = require("./lab-learning-worker");
  let localKnowledge = [];
  let cachedKnowledge = [];
  let storedKnowledge = [];
  let corpusKnowledge = [];
  try {
    [localKnowledge, cachedKnowledge, storedKnowledge, corpusKnowledge] = await Promise.all([
      // Keep the approved learning corpus small on Render Free. Full BM25
      // index loading is opt-in because a large JSONL corpus can consume the heap.
      process.env.ENABLE_HEAVY_KNOWLEDGE_SEARCH === "true"
        ? nativeBrain.searchKnowledge(conversationMessage, 3)
        : Promise.resolve([]),
      researchCache.search(conversationMessage, 3),
      process.env.ENABLE_HEAVY_KNOWLEDGE_SEARCH === "true"
        ? knowledgeStore.search(conversationMessage, 3)
        : Promise.resolve([]),
      languageCorpusStore.searchApproved(conversationMessage, 3).catch(() => [])
    ]);
  } catch (_) {}
  // Search the public web when the local approved knowledge and persistent research cache
  // cannot answer the user's question. Explicit/current searches always refresh evidence.
  const sourceRelevance = require("./modules/source-relevance");
  // Cached and locally learned notes are untrusted candidates too: filter them
  // against this exact user question before either fallback generation or synthesis.
  const relevantLocalKnowledge = sourceRelevance.filterRelevantSources(conversationMessage, localKnowledge);
  const relevantCachedKnowledge = sourceRelevance.filterRelevantSources(conversationMessage, cachedKnowledge);
  const relevantStoredKnowledge = sourceRelevance.filterRelevantSources(conversationMessage, [...storedKnowledge, ...corpusKnowledge]);
  const knowledgeSources = relevantStoredKnowledge.map(item => ({ title: String(item.title || "Saqlangan bilim").slice(0,220), source: String(item.source || "").slice(0,1200), language: String(item.language || "auto"), author: String(item.author || item.attribution || "").slice(0,200), license: String(item.license || "").slice(0,200), licenseUrl: String(item.licenseUrl || "").slice(0,1000) })).filter(item => item.source);
  // Current-information questions must not fall back to old local or cached facts.
  const localCandidate = searchIntent.currentInfo ? null : nativeBrain.buildLocalReply(
    conversationMessage,
    [...relevantLocalKnowledge, ...relevantCachedKnowledge,
      ...relevantStoredKnowledge.map(item => ({ ...item, status: "approved-local-knowledge", sourceQuality: 4 }))],
    conversationContext
  );
  const hasLocalAnswer = localCandidate?.reasoning?.answerable === true &&
    (localCandidate.reasoning.method === "built-in-dialogue" ||
      sourceRelevance.scoreSource(conversationMessage, { title: "", snippet: localCandidate.reply }).relevant);
  // Keep known native answers local, but do not bypass configured models for unrelated dialogue.
  const simpleDefinitionRequest = /(?:sun['’‘ʻʼ]?iy intellekt|artificial intelligence|\bai\b).{0,45}(?:nima|degani|tushuntir)|(?:nima|degani).{0,45}(?:sun['’‘ʻ]?iy intellekt|artificial intelligence)/iu.test(conversationMessage);
  const deterministicNativeRequest = /termux.{0,180}(?:agent|yordamchi|sun'iy endilik).{0,180}(?:kod|cod|code|yoz|yarat)|(?:nusxa|copy).{0,80}(?:kod|cod|code)|(?:temur\s*(?:lang|lank|lenk)|tamerlan|amir\s*temur)|^(?:menga\s+)?yordam\s+ber(?:\s+(?:olasanmi|olasizmi)|a\s+(?:olasanmi|olasizmi)|ing)?[!? .]*$|(?:agent|yordamchi).{0,120}(?:kod|cod|code|dastur).{0,45}(?:yoz|yarat)|(?:agent|yordamchi).{0,100}(?:yoz|yarat).{0,60}(?:kod|cod|code|dastur)/iu.test(conversationMessage);
  if ((simpleDefinitionRequest || deterministicNativeRequest) && localCandidate?.reasoning?.method === "built-in-dialogue" && localCandidate.reply) {
    return res.json({
      reply: localCandidate.reply,
      mode: "native-dialogue",
      agents: ["ULUGBEK Universal Agent"],
      webSearchUsed: false,
      synthesisModelConfigured: MODEL_ALLOWED && singleAgent.status().configured,
      detectedLanguage: languageModule.detectLanguage(message),
      cognition,
      knowledgeSources
    });
  }
  // Only greetings, thanks and plain arithmetic stay local. Every other question or task triggers fresh public research.
  if (/^(?:menga\s+)?dasturlashda\s+yordam\s+ber[.!?\s]*$/iu.test(conversationMessage)) {
    return res.json({
      reply: "Albatta, dasturlash bo‘yicha yordam beraman. Python, JavaScript yoki Kotlin tillaridan qaysi birida ishlamoqchisiz va qanday dastur yaratmoqchisiz?",
      mode: "programming-help-clarification",
      agents: ["ULUGBEK Universal Agent", "Software Builder Engineer"],
      webSearchUsed: false,
      cognition
    });
  }
  if (taskRouting.category === "translation") {
    const targetLanguage = /(?:inglizchaga|ingliz tiliga|english)/iu.test(conversationMessage) ? "en"
      : /(?:ruschaga|rus tiliga|russian)/iu.test(conversationMessage) ? "ru"
      : /(?:turkchaga|turk tiliga|turkish)/iu.test(conversationMessage) ? "tr" : "uz";
    const quoted = conversationMessage.match(/[“"]([\s\S]+?)[”"]/u);
    const afterColon = conversationMessage.match(/(?:tarjima|translate)\s*[:：]\s*([\s\S]+)/iu);
    let translationText = quoted?.[1] || afterColon?.[1] || conversationMessage
      .replace(/(?:iltimos\s+)?(?:menga\s+)?/iu, "")
      .replace(/\s+(?:ni\s+)?(?:inglizchaga|ingliz tiliga|ruschaga|rus tiliga|o.zbekchaga|o.zbek tiliga|turkchaga|turk tiliga)\s+tarjima(?:\s+qilib)?\s*(?:ber|qil)?[.!?]*$/iu, "")
      .replace(/^(?:ushbu|shu|quyidagi)?\s*(?:matnni|matn)?\s*$/iu, "").trim();
    if (!translationText || /^(?:tarjima(?:\s+qil(?:ib)?\s*(?:ber)?)?|matnni|ushbu matnni)$/iu.test(translationText)) {
      return res.json({ reply: "Tarjima qilinadigan matnni yuboring. Qaysi tilga tarjima qilishni ham yozing.", mode: "translation-needs-text", agents: ["ULUGBEK Universal Agent", "Translator"] });
    }
    if (!translationService.status().available) {
      return res.json({
        reply: "Tarjima topshirig‘ini tushundim, ammo Render serverida hozir tarjima modeli ulanmagan. Shuning uchun matnni tarjima qildim deb noto‘g‘ri ko‘rsatmayman. Gemini yoki ruxsat etilgan mahalliy model sozlangach, shu chat orqali tarjima bajariladi.",
        mode: "translation-provider-not-configured",
        translation: { available: false, targetLanguage, provider: translationService.status().provider },
        agents: ["ULUGBEK Universal Agent", "Translator"]
      });
    }
    try {
      const translated = await translationService.translate(translationText, { sourceLanguage: "auto", targetLanguage });
      return res.json({
        reply: translated.text,
        mode: "verified-translation",
        translation: { available: true, sourceLanguage: translated.sourceLanguage, targetLanguage: translated.targetLanguage },
        agents: ["ULUGBEK Universal Agent", "Translator", "Quality Checker"]
      });
    } catch (error) {
      return res.json({
        reply: "Tarjima modeli hozir javob bermadi: " + String(error.message || "noma’lum xato"),
        mode: "translation-provider-error",
        translation: { available: true, failed: true },
        agents: ["ULUGBEK Universal Agent", "Translator"]
      });
    }
  }
  const shouldResearch = universalSearch.shouldRunResearch(searchIntent, hasLocalAnswer, taskRouting.category === "education" || taskRouting.category === "legal");
  const taskRoles = shouldResearch
    ? [...new Set([...taskRouting.roles, "researcher", "verifier"])].slice(0, 4)
    : taskRouting.roles;
  // A configured model is shared by the selected specialist, coordinator synthesis,
  // and independent critic. Keep the specialist count bounded in hosted-model mode.
  const effectiveTaskRoles = taskRoles.slice(0, 2);
  if (shouldResearch) {
    if (legalAssessment.isLegalQuestion) {
      const webSearch = require("./modules/chat-web-research");
      const legalEvidence = await legalResearch.research(conversationMessage, countryCode, webSearch, { limit: 6 });
      if (!legalEvidence.results.length || !legalEvidence.results.some(item => item.pageRead)) {
        return res.json({
          reply: legalResearch.noEvidenceReply(legalEvidence.jurisdiction) + (legalEvidence.results.length ? "\n\nTopilgan rasmiy sahifalar hali to‘liq o‘qilmadi; ularni tasdiqlangan qonuniy dalil sifatida ishlatmadim." : ""),
          mode: "legal-official-source-not-confirmed",
          webSearchUsed: true,
          legal: { checked: false, jurisdiction: legalEvidence.jurisdiction, officialSourcesFound: legalEvidence.results.length, officialPagesRead: 0 }
        });
      }
      const legalContext = { ...conversationContext, legal: legalResearch.legalInstruction(legalEvidence) };
      let legalAnswer = null;
      let legalFleetResult = null;
      const legalParallel = await universalChatOrchestrator.run({
        task: conversationMessage, roles: ["legal-agent", "research-agent"],
        evidence: legalEvidence.results, context: legalContext
      });
      if (legalParallel.used) {
        legalFleetResult = legalParallel.result;
        legalAnswer = { reply: legalFleetResult.reply, modelUsed: legalFleetResult.modelUsed || null, reasoning: legalFleetResult.reasoning || null };
      }
      if (!legalAnswer && MODEL_ALLOWED) {
        try { legalAnswer = await singleAgent.answer(conversationMessage, legalEvidence.results, legalContext); } catch (_) {}
      }
      if (!legalAnswer?.reply) {
        try {
          const nativeLegal = nativeBrain.buildLocalReply(conversationMessage, legalEvidence.results, legalContext);
          if (nativeLegal?.reasoning?.answerable && nativeLegal.reply) legalAnswer = nativeLegal;
        } catch (_) {}
      }
      const reply = legalAnswer?.reply || legalResearch.noEvidenceReply(legalEvidence.jurisdiction);
      conversationMemory.rememberSources(sessionId, conversationMessage, legalEvidence.results);
      return res.json({
        reply,
        mode: "official-jurisdiction-legal-research",
        agents: legalFleetResult
          ? ["ULUGBEK Universal Agent", ...legalFleetResult.roles]
          : ["ULUGBEK Universal Agent"],
        agentFleet: legalFleetResult ? {
          requestedAgents: legalFleetResult.requestedAgents,
          completedAgents: legalFleetResult.completedAgents,
          failedAgents: legalFleetResult.failedAgents,
          roles: legalFleetResult.roles,
          durationMs: legalFleetResult.durationMs,
          qualityGate: legalFleetResult.qualityGate
        } : null,
        parallelChat: universalChatOrchestrator.status(),
        webSearchUsed: true,
        legal: { checked: Boolean(legalAnswer?.reply), jurisdiction: legalEvidence.jurisdiction, officialSourcesFound: legalEvidence.results.length, officialPagesRead: legalEvidence.results.filter(item => item.pageRead).length, humanConfirmationRequired: legalAssessment.requiresHumanConfirmation },
        cognition
      });
    }
    if (searchIntent.isJobSearch) {
      const jobSearch = require("./modules/job-search");
      if (!jobSearch.hasLocationHint(conversationMessage)) {
        return res.json({
          reply: jobSearch.locationClarification(),
          mode: "job-search-needs-location",
          agents: ["ULUGBEK Universal Agent"],
          jobSearchUsed: false,
          cognition
        });
      }
      const jobWebSearch = require("./modules/chat-web-research");
      const jobs = await jobSearch.searchJobs(conversationMessage, jobWebSearch);
      conversationMemory.rememberJobResults(sessionId, conversationMessage, jobs.results);
      let vacancyFleet = null;
      if (jobs.results.length) {
        const vacancyEvidence = jobs.results.slice(0, 8).map(item => ({
          title: item.title || "Vakansiya",
          content: [item.description, item.salary, item.location, item.employer].filter(Boolean).join("\\n"),
          source: item.url || item.source || "",
          status: "verified-individual-vacancy"
        }));
        try {
          const vacancyParallel = await universalChatOrchestrator.run({
            task: conversationMessage,
            roles: ["researcher", "verifier"],
            evidence: vacancyEvidence,
            context: conversationContext
          });
          if (vacancyParallel.used) vacancyFleet = vacancyParallel.result;
        } catch (_) {}
      }
      return res.json({
        reply: jobs.reply,
        mode: "verified-individual-vacancy-search",
        agents: ["ULUGBEK Universal Agent", "Vakansiya tadqiqotchisi", "Tahlilchi", "Natija tekshiruvchisi"],
        agentFleet: vacancyFleet ? {
          requestedAgents: vacancyFleet.requestedAgents,
          completedAgents: vacancyFleet.completedAgents,
          failedAgents: vacancyFleet.failedAgents,
          roles: vacancyFleet.roles,
          durationMs: vacancyFleet.durationMs
        } : null,
        jobSearchUsed: true,
        webSearchUsed: jobs.ok,
        jobResultsCount: jobs.results.length,
        searchedPages: jobs.searchedPages || 0,
        openedVacancyPages: jobs.openedPages || 0,
        feedVerifiedVacancies: jobs.feedVerifiedVacancies || 0,
        verifiedListingsCount: jobs.verifiedListingsCount || jobs.results.length,
        feedsChecked: jobs.feedsChecked || 0,
        feedProviders: jobs.feedProviders || [],
        fetchedFeedRecords: jobs.fetchedFeedRecords || 0,
        feedFailures: jobs.feedFailures || [],
        cognition
      });
    }
    const webSearch = require("./modules/chat-web-research");
    const nativeBrain = require("./lab-learning-worker");
    let found = { ok: false, results: [], reply: "Internet qidiruvi hozircha ishlamadi." };
    try {
      found = await universalSearch.searchWeb(conversationMessage, webSearch, { limit: 3, includeScholarly: false });
    } catch (_) {
      // Search failure must not crash chat; try the local knowledge and configured local model.
    }

    try { await researchCache.save(found.results, conversationMessage); } catch (_) {}
    conversationMemory.rememberSources(sessionId, conversationMessage, found.results);
    const evidence = [
      ...universalSearch.evidenceEntries(found.results.slice(0, 4)),
      ...(searchIntent.currentInfo ? [] : [
        ...relevantCachedKnowledge,
        ...relevantStoredKnowledge.map(item => ({
          title: item.title, content: item.content, source: item.source,
          status: "approved-local-knowledge", sourceQuality: 4
        })),
        ...relevantLocalKnowledge.map(item => ({
          title: item.title, content: item.content, source: item.source,
          status: "approved-local-knowledge", sourceQuality: 3
        }))
      ])
    ].slice(0, 12);
    // Keep the public chat bounded on Render Free: two specialist calls at most,
    // only when a real model provider is configured. Otherwise use the native fallback.
    let result = null;
    let parallelFleetResult = null;
    if (universalChatOrchestrator.status().ready && effectiveTaskRoles.length > 1) {
      const parallel = !MODEL_ALLOWED ? { used: false, reason: "free-native-mode" } : await universalChatOrchestrator.run({
        task: conversationMessage, roles: effectiveTaskRoles,
        evidence: evidence.slice(0, 8), context: conversationContext
      });
      if (parallel.used) {
        parallelFleetResult = parallel.result;
        result = {
          reply: parallel.result.reply,
          modelUsed: parallel.result.modelUsed || null,
          provider: parallel.result.provider || null,
          reasoning: parallel.result.reasoning || { method: "parallel-specialist-agent-fleet", answerable: true, facts: [] }
        };
      }
    }
    if (!result && MODEL_ALLOWED) {
      try { result = await singleAgent.answer(conversationMessage, evidence.slice(0, 5), conversationContext); }
      catch (_) {}
    }
    if (!result && MODEL_ALLOWED) {
      try { result = await singleAgent.answer(conversationMessage, evidence, conversationContext); } catch (_) {}
    }

    if (!result) {
      try {
        result = nativeBrain.buildLocalReply(conversationMessage, evidence.slice(0, 8), conversationContext);
      } catch (_) {}
    }

    // If web evidence is weak or model synthesis fails, keep a valid local answer
    // instead of discarding it and returning a generic "not enough evidence" reply.
    result = answerSelection.selectAnswer(
      result,
      searchIntent.currentInfo ? null : localCandidate,
      conversationMessage,
      evidence,
      { requireEvidenceBackedNumber: currentPopulationQuestion }
    );

    // API-key-free extractive synthesis from relevant public pages.
    let nativeResearch = null;
    if (!result && !currentPopulationQuestion) {
      try { nativeResearch = require("./modules/native-research-answer").buildResearchAnswer(conversationMessage, found.results); } catch (_) {}
    }
    if (!result && nativeResearch?.reasoning?.answerable) {
      result = { reply: nativeResearch.reply, reasoning: nativeResearch.reasoning };
    }

    // If the first research pass still cannot answer, perform one bounded
    // recovery pass across distinct public domains. Never loop indefinitely.
    let researchRecovery = null;
    if (!result && !currentPopulationQuestion) {
      try {
        const recovered = await require("./modules/research-recovery").recoverResearch(conversationMessage);
        researchRecovery = recovered.verification;
        if (recovered.answer?.reasoning?.answerable && recovered.answer.reply) {
          result = { reply: recovered.answer.reply, reasoning: recovered.answer.reasoning };
        }
      } catch (error) {
        researchRecovery = {
          status: "retry-failed",
          searchedAgain: true,
          claimLevelProof: false,
          note: String(error.message || "Qayta qidiruv bajarilmadi.").slice(0, 180)
        };
      }
    }

    // Keep evidence URLs available to users so historical and factual answers are auditable.

    let reply;
    let reasoning;
    if (result?.reasoning?.answerable && result.reply) {
      reply = result.reply;
      reasoning = result.reasoning;
    } else {
      const plannedFallback = nativeTaskResponder.respond(conversationMessage, conversationContext.agentPlan);
      if (plannedFallback) {
        reply = plannedFallback.reply;
        reasoning = { method: "native-core-task-plan", answerable: true };
      } else {
        reply = currentPopulationQuestion
          ? "Hozirgi aholi sonini tasdiqlaydigan yangilangan, raqamli manba topilmadi. Eski bashoratni hozirgi fakt sifatida aytmayman."
          : found.results.length
            ? "Ochiq manbalar topildi, lekin sahifalardan savolga mos yetarli matn ajratilmadi. Savolni aniqroq yozing yoki “manbalar” deb yuboring."
            : "Tashqi manbadan hozir tasdiqlangan dalil olinmadi. Taxminni fakt sifatida ko‘rsatmayman; ichki bilimlar yetarli bo‘lmagan savolda ishonchli javob uchun manba tekshiruvi zarur.";
        reasoning = result?.reasoning || {
          method: currentPopulationQuestion ? "current-population-evidence-insufficient" : found.ok ? "public-web-research-no-language-model-synthesis" : "local-fallback-search-unavailable",
          answerable: false,
          facts: []
        };
      }
    }

    // Sources are retained for this chat session and shown only on explicit request.

    return res.json({
      reply,
      mode: result?.modelUsed ? "self-hosted-universal-research-agent" : "native-universal-research-single-agent-no-external-ai",
      agents: parallelFleetResult
        ? ["ULUGBEK Universal Agent", ...parallelFleetResult.roles]
        : ["ULUGBEK Universal Agent"],
      agentFleet: parallelFleetResult ? {
        requestedAgents: parallelFleetResult.requestedAgents,
        completedAgents: parallelFleetResult.completedAgents,
        failedAgents: parallelFleetResult.failedAgents,
        roles: parallelFleetResult.roles,
        durationMs: parallelFleetResult.durationMs,
        qualityGate: parallelFleetResult.qualityGate
      } : null,
      parallelChat: universalChatOrchestrator.status(),
      reasoning: reasoning ? { method: reasoning.method, answerable: reasoning.answerable, inference: reasoning.inference, outputPolicy: "single-professional-answer" } : null,
      webSearchUsed: found.ok,
      webSearchSucceeded: found.ok && found.results.length > 0,
      researchRecovery,
      sources: found.results.slice(0, 4).map(item => ({
        title: String(item.title || "Nomsiz manba").slice(0, 220),
        url: String(item.url || ""),
        pageRead: item.pageRead === true,
        host: String(item.host || "").slice(0, 180),
        provider: String(item.provider || "public-web-search").slice(0, 80)
      })),
      parallelSearch: found.parallelSearch || { queryCount: found.queries?.length || 0, providerMode: "parallel-independent-providers", pagesReadConcurrently: found.results.filter(item => item.pageRead).length },
      knowledgeSources: searchIntent.currentInfo ? [] : knowledgeSources,
      jobSearchUsed: searchIntent.isJobSearch,
      platformSearch: searchIntent.platforms,
      synthesisModelConfigured: singleAgent.status().configured,
      detectedLanguage: languageModule.detectLanguage(message),
      researchIntent: searchIntent.reason,
      cognition
    });
  }
  // One-agent chat mode: use the configured model provider when available, otherwise native fallback.
  try {
    const nativeBrain = require("./lab-learning-worker");
    const answerWithOneAgent = async entries => {
      // One bounded agent call; no specialist fan-out on the free instance.
      if (!MODEL_ALLOWED) return nativeBrain.buildLocalReply(conversationMessage, entries.slice(0, 8), conversationContext);
      if (!singleAgent.status().configured && localCandidate?.reasoning?.answerable === true &&
          localCandidate.reasoning.method === "built-in-dialogue" && localCandidate.reply) return localCandidate;
      const modelAnswer = await singleAgent.answer(conversationMessage, entries.slice(0, 5), conversationContext);
      return modelAnswer || nativeBrain.buildLocalReply(conversationMessage, entries.slice(0, 8), conversationContext);
    };
    let learned = [...relevantLocalKnowledge, ...relevantCachedKnowledge, ...relevantStoredKnowledge].slice(0, 8);
    const parallel = !MODEL_ALLOWED || taskRouting.category === "conversation"
      ? { used: false, reason: !MODEL_ALLOWED ? "free-native-mode" : "trivial-conversation" }
      : await universalChatOrchestrator.run({
        task: conversationMessage,
        roles: taskRouting.roles.slice(0, 2),
        evidence: learned,
        context: conversationContext
      });
    const parallelFleetResult = parallel.used ? parallel.result : null;
    let result = parallelFleetResult
      ? { reply: parallelFleetResult.reply, modelUsed: parallelFleetResult.modelUsed || null, reasoning: parallelFleetResult.reasoning || null }
      : await answerWithOneAgent(learned);
    if (!result || typeof result.reply !== "string" || !result.reply.trim()) {
      const planned = nativeTaskResponder.respond(conversationMessage, conversationContext.agentPlan);
      result = planned
        ? { reply: planned.reply, reasoning: { method: "native-core-task-plan", answerable: true } }
        : { reply: "Savolingizni tushundim, ammo hozir ichki bilimlarimdan aniq javob tuza olmadim. Mavzuni bir oz batafsilroq yozing; bepul ochiq manbalar orqali tekshirib ko‘raman.", reasoning: { method: "native-safe-clarification", answerable: true } };
    }
    const webResearchUsed = false;
    return res.json({
      reply: result.reply,
      mode: result.modelUsed ? (result.provider === "openai-compatible" ? "self-hosted-single-agent-no-external-ai" : "external-ai-single-agent") : webResearchUsed ? "native-public-research-single-agent-fallback-no-model" : "native-single-agent-fallback-no-external-ai",
      agents: parallelFleetResult
        ? ["ULUGBEK Universal Agent", ...parallelFleetResult.roles]
        : ["ULUGBEK Universal Agent"],
      agentFleet: parallelFleetResult ? {
        requestedAgents: parallelFleetResult.requestedAgents,
        completedAgents: parallelFleetResult.completedAgents,
        failedAgents: parallelFleetResult.failedAgents,
        roles: parallelFleetResult.roles,
        durationMs: parallelFleetResult.durationMs,
        qualityGate: parallelFleetResult.qualityGate
      } : null,
      parallelChat: universalChatOrchestrator.status(),
      reasoning: result.reasoning,
      knowledgeUsed: learned.length,
      knowledgeSources: searchIntent.currentInfo ? [] : knowledgeSources,
      webResearchUsed,
      learning: nativeBrain.status(),
      cognition,
      receivedCharacters: message.length
    });
  } catch (error) {
    return res.status(503).json({
      error: "Mahalliy mantiqiy mexanizm ishlamadi; tashqi AI xizmatiga avtomatik o‘tilmadi.",
      mode: "native-only-error"
    });
  }

});

app.use("/api/lab", require("./lab"));
const learningWorker = require("./lab-learning-worker");
app.get("/api/lab/learning/status", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    ok: true,
    learning: learningWorker.status(),
    languageTraining: languageLearningWorker.status()
  });
});

// Expose only the public chat and health tools through the MCP bridge.
// Administrative APIs remain unavailable through this integration.
mountMcpBridge(app, { port: PORT, accessToken: createMcpAccessToken(ADMIN_SESSION_SECRET) });

// Keep the administration UI on the API origin so its HttpOnly, SameSite=Strict
// session cookie and every privileged request use the same trusted server.
// /admin is the stable entry point; /admin.html remains available for compatibility.
app.get("/admin", (_req, res) => res.redirect(302, "/admin.html"));
app.get("/admin/", (_req, res) => res.redirect(302, "/admin.html"));

app.use((req, res, next) => {
  if (req.path === "/admin.html") {
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Referrer-Policy", "no-referrer");
  }
  next();
});
app.use(express.static(path.join(__dirname, "public"), {
  maxAge: 0,
  etag: true,
  lastModified: true,
  setHeaders(res, filePath) {
    if (/\\.(?:html|js|css|webmanifest)$/i.test(filePath)) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    }
  }
}));
app.use((err, _req, res, _next) => {
  const status = Number(err.status || err.statusCode) || 500;
  if (status === 413) return res.status(413).json({ error: "So‘rov hajmi ruxsat etilgan chegaradan oshdi." });
  if (status === 400) return res.status(400).json({ error: "JSON so‘rovi noto‘g‘ri formatda." });
  console.error("Server xatosi:", err.message);
  return res.status(500).json({ error: "Ichki server xatosi." });
});
// Fon o‘rganish va audit jarayonlari kichik bepul hostingda xotirani tugatmasligi uchun
// sukut bo‘yicha o‘chiq. Administrator kerak bo‘lsa ENABLE_BACKGROUND_WORKERS=true qiladi.
const ENABLE_BACKGROUND_WORKERS = process.env.ENABLE_BACKGROUND_WORKERS === "true";
const ENABLE_AUTOPILOT = ENABLE_BACKGROUND_WORKERS || process.env.ENABLE_AUTOPILOT === "true";
const ENABLE_DEVELOPER_AGENT = ENABLE_BACKGROUND_WORKERS || process.env.ENABLE_DEVELOPER_AGENT === "true";
const ENABLE_BACKGROUND_LEARNING = ENABLE_BACKGROUND_WORKERS || process.env.ENABLE_BACKGROUND_LEARNING === "true";
const ENABLE_PUBLIC_LEARNING_WORKER = process.env.ENABLE_PUBLIC_LEARNING_WORKER === "true";
const ENABLE_ANY_BACKGROUND = ENABLE_AUTOPILOT || ENABLE_DEVELOPER_AGENT || ENABLE_BACKGROUND_LEARNING || ENABLE_PUBLIC_LEARNING_WORKER;
if (ENABLE_BACKGROUND_LEARNING) {
  void publicKnowledgeArchive.cycle().finally(() => {
    publicKnowledgeArchive.start();
    languageLearningWorker.start();
  });
} else {
  console.log("Fon o‘rganish/audit jarayonlari o‘chiq: tegishli ENABLE_* sozlamalari bilan yoqiladi.");
}
agentRuntime.startWorker().then(() => {
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`ULUGBEK AI serveri ${PORT}-portda ishga tushdi.`);
    knowledgeVaultSync.start(learningWorkerForAdmin);
    if (process.env.ULUGBEK_DATABASE_URL) {
      void knowledgeStore.status()
        .then(state => console.log("ULUGBEK knowledge storage:", state.database?.ready ? "Neon PostgreSQL tayyor." : "PostgreSQL holatini tekshiring."))
        .catch(error => console.error("ULUGBEK knowledge database init failed:", error.message));
    }
    if (!ENABLE_ANY_BACKGROUND) {
      console.log("Yengil hosting rejimi: chat va API xizmatlari faol; fon agentlari o‘chiq.");
      return;
    }
    void (async () => {
      let quarantined = false;
      if (ENABLE_AUTOPILOT) {
        const watchdogStatus = await adminAutopilot.start();
        quarantined = watchdogStatus.quarantined === true;
        if (quarantined) console.warn("Agentlar karantinda; administrator tiklashni tasdiqlamaguncha nazorat ostidagi agentlar ishga tushirilmaydi.");
      }
      if (!quarantined && ENABLE_DEVELOPER_AGENT) {
        try { await developerAgent.start(); }
        catch (error) { console.error("Developer Agent ishga tushmadi:", error.message); }
      }
      if (ENABLE_BACKGROUND_LEARNING) learningWorker.start();
      if (!quarantined && ENABLE_AUTOPILOT) await selfRecovery.start();
      if (!quarantined && ENABLE_AUTOPILOT && ENABLE_DEVELOPER_AGENT) {
        const chainStatus = await agentOrchestrator.start();
        console.log("Agent Orchestrator:", chainStatus.enabled ? "faol" : "o‘chiq", "— diagnostika, repository auditi va watchdog parallel.");
      }
      if (ENABLE_PUBLIC_LEARNING_WORKER && !ENABLE_BACKGROUND_LEARNING) {
        console.log("Faqat ochiq til manbalari workeri ishga tushmoqda.");
        languageLearningWorker.start();
      }
    })().catch(error => console.error("Fon agentlarini ishga tushirish xatosi:", error.message));
  });
  server.on("error", error => console.error("HTTP server xatosi:", error.message));
}).catch(error => {
  console.error("Agent worker ishga tushmadi:", error.message);
  process.exitCode = 1;
});