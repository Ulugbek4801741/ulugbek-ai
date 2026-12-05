"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const marketplace = require("../modules/regional-marketplace-api");

test("marketplace PostgreSQL prefers the app's configured ULUGBEK_DATABASE_URL", async () => {
  const source = await fs.readFile(path.join(__dirname, "../modules/regional-marketplace-api.js"), "utf8");
  assert.match(source, /const DATABASE_URL = ULUGBEK_DB_URL \|\| LEGACY_DB_URL/);
  assert.match(source, /process\.env\.ULUGBEK_DATABASE_URL/);
  assert.match(source, /process\.env\.DATABASE_URL/);
});

test("Neon PostgreSQL connections use TLS when sslmode is omitted", () => {
  assert.deepEqual(
    marketplace.databaseSslOptions("postgresql://user:pass@ep-example.neon.tech/db"),
    { rejectUnauthorized: false }
  );
});

test("PostgreSQL URL sslmode remains authoritative", () => {
  assert.equal(
    marketplace.databaseSslOptions("postgresql://user:pass@ep-example.neon.tech/db?sslmode=require"),
    undefined
  );
});

test("database SSL can be explicitly disabled for trusted private databases", () => {
  assert.equal(
    marketplace.databaseSslOptions("postgresql://user:pass@localhost/db", { DATABASE_SSL: "disable" }),
    false
  );
});
