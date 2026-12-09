"use strict";

const express = require("express");

function partnerReadiness(env, prefix) {
  const configured = Boolean(
    String(env[prefix + "_PARTNER_ID"] || "").trim() &&
    String(env[prefix + "_PARTNER_API_URL"] || "").trim() &&
    String(env[prefix + "_PARTNER_LICENSE"] || "").trim() &&
    String(env[prefix + "_PARTNER_API_KEY"] || "").trim() &&
    String(env[prefix + "_PARTNER_WEBHOOK_SECRET"] || "").trim()
  );
  // Configuration alone never proves that a licence or integration is valid.
  return {
    configured,
    licenceVerified: false,
    apiConnected: false,
    tradingEnabled: false,
    status: "not_connected"
  };
}

function getWalletStatus(env = process.env) {
  const crypto = partnerReadiness(env, "WALLET_CRYPTO");
  const stocks = partnerReadiness(env, "WALLET_STOCKS");
  return {
    ok: true,
    product: "ULUGBEK AI Onlayn hamyon",
    audience: "all_users",
    mode: "real_partner_integration",
    realMoney: true,
    walletCreationEnabled: false,
    depositsEnabled: false,
    withdrawalsEnabled: false,
    cryptoTradingEnabled: false,
    stockTradingEnabled: false,
    providers: { crypto, stocks },
    nextStep: "Litsenziyali hamkor bilan shartnoma, API hujjatlari, sandbox va xavfsizlik tekshiruvi talab qilinadi.",
    updatedAt: new Date().toISOString()
  };
}

function createOnlineWalletApi(options = {}) {
  const router = express.Router();
  const env = options.env || process.env;
  router.get("/status", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(getWalletStatus(env));
  });
  return router;
}

module.exports = { createOnlineWalletApi, getWalletStatus, partnerReadiness };
