"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { getWalletStatus, partnerReadiness } = require("./online-wallet-api");

test("wallet remains read-only until a licensed partner integration is reviewed", () => {
  const status = getWalletStatus({});
  assert.equal(status.audience, "all_users");
  assert.equal(status.mode, "real_partner_integration");
  assert.equal(status.walletCreationEnabled, false);
  assert.equal(status.depositsEnabled, false);
  assert.equal(status.withdrawalsEnabled, false);
  assert.equal(status.cryptoTradingEnabled, false);
  assert.equal(status.stockTradingEnabled, false);
  assert.equal(status.providers.crypto.licenceVerified, false);
  assert.equal(status.providers.stocks.apiConnected, false);
});

test("partner environment configuration does not mark licence or trading as verified", () => {
  const env = {
    WALLET_CRYPTO_PARTNER_ID: "partner",
    WALLET_CRYPTO_PARTNER_API_URL: "https://partner.example/api",
    WALLET_CRYPTO_PARTNER_LICENSE: "CE-0000",
    WALLET_CRYPTO_PARTNER_API_KEY: "test-key",
    WALLET_CRYPTO_PARTNER_WEBHOOK_SECRET: "test-secret"
  };
  const result = partnerReadiness(env, "WALLET_CRYPTO");
  assert.equal(result.configured, true);
  assert.equal(result.licenceVerified, false);
  assert.equal(result.apiConnected, false);
  assert.equal(result.tradingEnabled, false);
});
