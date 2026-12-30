"use strict";

function validHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch (_) { return null; }
}

function providerFor(env) {
  const explicit = String(env.ULUGBEK_AI_PROVIDER || "").trim().toLowerCase();
  if (explicit) return explicit === "openai" ? "openai-responses" : explicit;
  if ((String(env.ULUGBEK_OLLAMA_URL || env.ULUGBEK_OLLAMA_BASE_URL || "").trim()) && String(env.ULUGBEK_OLLAMA_MODEL || "").trim()) return "ollama";
  if (String(env.ULUGBEK_LOCAL_MODEL_URL || "").trim() && String(env.ULUGBEK_LOCAL_MODEL_NAME || "").trim()) return "openai-compatible";
  if (String(env.GEMINI_API_KEY || "").trim()) return "gemini";
  if (String(env.OPENAI_API_KEY || "").trim() && String(env.OPENAI_BASE_URL || "").trim() && String(env.OPENAI_MODEL || "").trim()) return "openai-compatible";
  if (String(env.OPENAI_API_KEY || "").trim()) return "openai-responses";
  if (String(env.ANTHROPIC_API_KEY || "").trim()) return "anthropic";
  return "none";
}

function modelFor(provider, env) {
  if (provider === "ollama") return String(env.ULUGBEK_OLLAMA_MODEL || "").trim();
  if (provider === "openai-responses") return String(env.OPENAI_MODEL || "gpt-6.2-astra").trim();
  if (env.ULUGBEK_AI_MODEL) return String(env.ULUGBEK_AI_MODEL).trim();
  if (provider === "openai-compatible") return String(env.ULUGBEK_LOCAL_MODEL_NAME || env.OPENAI_MODEL || "").trim();
  if (provider === "gemini") return String(env.GEMINI_MODEL || "").trim();
  if (provider === "anthropic") return String(env.ANTHROPIC_MODEL || "").trim();
  return "";
}

function tokenFor(provider, env) {
  if (provider === "ollama") return String(env.ULUGBEK_OLLAMA_TOKEN || "").trim();
  if (provider === "openai-responses") return String(env.OPENAI_API_KEY || "").trim();
  if (env.ULUGBEK_AI_TOKEN || env.ULUGBEK_LOCAL_MODEL_TOKEN) {
    return String(env.ULUGBEK_AI_TOKEN || env.ULUGBEK_LOCAL_MODEL_TOKEN).trim();
  }
  if (provider === "gemini") return String(env.GEMINI_API_KEY || "").trim();
  if (provider === "openai-compatible") return String(env.OPENAI_API_KEY || "").trim();
  if (provider === "anthropic") return String(env.ANTHROPIC_API_KEY || "").trim();
  return "";
}

function endpointFor(provider, env) {
  if (provider === "openai-responses") return "https://api.openai.com/v1/responses";
  if (provider === "openai-compatible") {
    const configured = String(env.ULUGBEK_AI_BASE_URL || env.ULUGBEK_LOCAL_MODEL_URL || "").trim();
    if (configured) return configured;
    const base = String(env.OPENAI_BASE_URL || "").trim().replace(/\/+$/, "");
    return base ? base + "/chat/completions" : "";
  }
  if (provider === "anthropic") return String(env.ULUGBEK_AI_BASE_URL || "https://api.anthropic.com/v1/messages").trim();
  return "";
}

function configuration(env = process.env) {
  const provider = providerFor(env);
  if (provider === "ollama") {
    const local = require("./ollama-provider").configuration(env);
    return local.configured ? local : { ...local, apiKeyRequired: false };
  }
  const model = modelFor(provider, env);
  const token = tokenFor(provider, env);
  if (provider === "none" || !provider) return { configured: false, provider: "not-configured", apiKeyRequired: false };
  if (!model) return { configured: false, provider, reason: "model-name-missing", apiKeyRequired: provider !== "openai-compatible" };
  if (provider === "openai-responses") {
    return { configured: Boolean(model && token), provider, model, endpoint: endpointFor(provider, env), apiKeyRequired: true, tokenConfigured: Boolean(token), localEndpoint: false };
  }
  if (provider === "openai-compatible") {
    const url = validHttpUrl(endpointFor(provider, env));
    if (!url) return { configured: false, provider, reason: "endpoint-invalid", apiKeyRequired: false, tokenConfigured: Boolean(token) };
    const localEndpoint = ["localhost", "127.0.0.1", "::1"].includes(url.hostname.toLowerCase()) || url.hostname.toLowerCase().endsWith(".localhost");
    const apiKeyRequired = url.hostname.toLowerCase() === "api.openai.com";
    return {
      configured: Boolean(model) && (!apiKeyRequired || Boolean(token)),
      provider, model, endpoint: url.toString(), apiKeyRequired,
      tokenConfigured: Boolean(token), localEndpoint
    };
  }
  if (provider === "gemini") return { configured: Boolean(token && model), provider, model, apiKeyRequired: true, tokenConfigured: Boolean(token), reason: !model ? "model-name-missing" : null };
  if (provider === "anthropic") return { configured: Boolean(token), provider, model, apiKeyRequired: true, tokenConfigured: Boolean(token) };
  return { configured: false, provider, reason: "provider-unsupported", apiKeyRequired: true };
}

function request(prompt, systemPrompt, env = process.env) {
  const config = configuration(env);
  if (!config.configured) throw new Error("AI provider sozlanmagan yoki konfiguratsiya to‘liq emas.");
  const userText = String(prompt || "");
  const token = tokenFor(config.provider, env);
  if (config.provider === "ollama") {
    const local = require("./ollama-provider").request([{ role: "system", content: systemPrompt }, { role: "user", content: userText }], env);
    return local;
  }
  if (config.provider === "openai-responses") {
    return {
      url: config.endpoint,
      options: { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({
        model: config.model,
        instructions: systemPrompt,
        input: userText,
        tools: [{ type: "web_search" }],
        tool_choice: "auto",
        store: false,
        max_output_tokens: 2400
      }) }
    };
  }
  if (config.provider === "openai-compatible") {
    const headers = { "Content-Type": "application/json", Accept: "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    return {
      url: config.endpoint,
      options: { method: "POST", headers, body: JSON.stringify({
        model: config.model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userText }],
        temperature: 0.2, max_tokens: 2400, stream: false
      }) }
    };
  }
  if (config.provider === "gemini") {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(config.model) + ":generateContent?key=" + encodeURIComponent(token);
    return {
      url,
      options: { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userText }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 2400 }
        }) }
    };
  }
  const url = endpointFor(config.provider, env);
  const parsed = validHttpUrl(url);
  if (!parsed || parsed.hostname !== "api.anthropic.com") throw new Error("Anthropic endpoint faqat rasmiy api.anthropic.com bo‘lishi mumkin.");
  return {
    url: parsed.toString(),
    options: { method: "POST", headers: {
      "Content-Type": "application/json", Accept: "application/json",
      "x-api-key": token,
      "anthropic-version": "2023-06-01"
    }, body: JSON.stringify({
      model: config.model, system: systemPrompt,
      messages: [{ role: "user", content: userText }],
      temperature: 0.2, max_tokens: 2400
    }) }
  };
}

function extract(payload, provider) {
  if (provider === "ollama") return require("./ollama-provider").extract(payload);
  if (provider === "openai-responses") {
    if (typeof payload?.output_text === "string") return payload.output_text.trim();
    return (Array.isArray(payload?.output) ? payload.output : []).flatMap(item =>
      item?.type === "message" && Array.isArray(item.content) ? item.content : []
    ).filter(part => part?.type === "output_text" && typeof part.text === "string")
      .map(part => part.text).join("\\n").trim();
  }
  if (provider === "openai-compatible") {
    const value = payload?.choices?.[0]?.message?.content;
    return typeof value === "string" ? value.trim() : "";
  }
  if (provider === "gemini") {
    return (payload?.candidates?.[0]?.content?.parts || [])
      .map(part => typeof part?.text === "string" ? part.text : "").join("\n").trim();
  }
  if (provider === "anthropic") {
    return (payload?.content || [])
      .filter(part => part?.type === "text" && typeof part.text === "string")
      .map(part => part.text).join("\n").trim();
  }
  return "";
}

module.exports = { configuration, request, extract, validHttpUrl };
