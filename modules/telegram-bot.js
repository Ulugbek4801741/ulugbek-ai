const crypto = require("node:crypto");

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createTelegramBot({ express, fetchImpl = fetch, env = process.env, logger = console } = {}) {
  if (!express || typeof express.Router !== "function") throw new TypeError("Express kerak.");
  const router = express.Router();
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const webhookSecret = String(env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  const internalSecret = String(env.TELEGRAM_INTERNAL_SECRET || "").trim();
  const publicBase = String(env.RENDER_EXTERNAL_URL || env.PUBLIC_BASE_URL || "").replace(/\/$/, "");
  const port = Number(env.PORT || 10000);
  const apiBase = token ? "https://api.telegram.org/bot" + token : "";
  let botInfo = null;
  let webhookState = "not_configured";

  async function telegram(method, payload) {
    if (!token) throw new Error("Telegram bot token sozlanmagan.");
    const response = await fetchImpl(apiBase + "/" + method, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload || {}),
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      const error = new Error(data.description || "Telegram API xatosi.");
      error.status = response.status;
      throw error;
    }
    return data.result;
  }

  async function answerMessage(message) {
    const chatId = message?.chat?.id;
    const text = typeof message?.text === "string" ? message.text.trim() : "";
    if (!chatId || !text || message?.from?.is_bot) return;
    if (message.chat?.type !== "private") {
      await telegram("sendMessage", {
        chat_id: chatId,
        text: "ULUGBEK AI hozircha shaxsiy chatda ishlaydi. Botga alohida yozing."
      });
      return;
    }

    if (text === "/start" || text === "/help") {
      await telegram("sendMessage", {
        chat_id: chatId,
        text: "Assalomu alaykum! Men ULUGBEK AI yordamchisiman. Savolingizni yozing — imkon qadar yordam beraman. Men sun’iy intellekt yordamchisiman."
      });
      return;
    }

    const sessionId = crypto.createHash("sha256")
      .update("telegram:" + String(chatId))
      .digest("hex")
      .slice(0, 40);

    const response = await fetchImpl("http://127.0.0.1:" + port + "/api/chat", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(internalSecret ? { "x-ulugbek-telegram-internal": internalSecret } : {})
      },
      body: JSON.stringify({ message: text, sessionId }),
      signal: AbortSignal.timeout(90000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.reply !== "string") {
      throw new Error(data.error || "ULUGBEK AI javob qaytara olmadi.");
    }

    const reply = data.reply.trim().slice(0, 4000) || "Hozircha javob tayyorlay olmadim. Birozdan keyin qayta urinib ko‘ring.";
    await telegram("sendMessage", { chat_id: chatId, text: reply });
  }

  router.get("/status", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({
      ok: true,
      enabled: Boolean(token && webhookSecret && internalSecret),
      botConfigured: Boolean(token),
      webhookConfigured: webhookState === "active",
      botUsername: botInfo?.username || null,
      mode: "telegram-bot-chat",
      note: "Bu alohida Telegram bot. Shaxsiy akkaunt nomidan xabar yubormaydi."
    });
  });

  router.post("/webhook", async (req, res) => {
    if (!token || !webhookSecret || !internalSecret) return res.sendStatus(503);
    if (!safeEqual(req.get("X-Telegram-Bot-Api-Secret-Token"), webhookSecret)) return res.sendStatus(401);
    res.sendStatus(200);
    try {
      const update = req.body || {};
      if (update.message) await answerMessage(update.message);
      else if (update.edited_message) await answerMessage(update.edited_message);
    } catch (error) {
      logger.error("Telegram agent update failed:", String(error.message || error).slice(0, 300));
    }
  });

  async function start() {
    if (!token || !webhookSecret || !internalSecret || !publicBase) {
      webhookState = "not_configured";
      logger.log("Telegram agent hozircha sozlanmagan; token, secret va public URL kerak.");
      return { enabled: false, reason: "missing_environment" };
    }
    try {
      botInfo = await telegram("getMe", {});
      await telegram("setWebhook", {
        url: publicBase + "/api/telegram/webhook",
        secret_token: webhookSecret,
        allowed_updates: ["message", "edited_message"],
        drop_pending_updates: false
      });
      webhookState = "active";
      logger.log("Telegram agent webhook ulandi: @" + (botInfo.username || "bot"));
      return { enabled: true, username: botInfo.username || null };
    } catch (error) {
      webhookState = "error";
      logger.error("Telegram webhook sozlanmadi:", String(error.message || error).slice(0, 300));
      return { enabled: false, reason: "webhook_setup_failed" };
    }
  }

  return { router, start };
}

module.exports = { createTelegramBot };
