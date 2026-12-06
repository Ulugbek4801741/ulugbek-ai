"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizePostgresConnectionString } = require("../modules/postgres-connection");

test("upgrades legacy SSL aliases to explicit verify-full", () => {
  for (const mode of ["prefer", "require", "verify-ca", "PREFER"]) {
    const result = new URL(normalizePostgresConnectionString(`postgresql://user:pass@db.example/test?sslmode=${mode}&application_name=ulugbek`));
    assert.equal(result.searchParams.get("sslmode"), "verify-full");
    assert.equal(result.searchParams.get("application_name"), "ulugbek");
    assert.equal(result.username, "user");
    assert.equal(result.password, "pass");
  }
});

test("preserves explicit secure and disabled modes", () => {
  for (const mode of ["verify-full", "verify-ca", "disable"]) {
    const input = `postgresql://user:pass@db.example/test?sslmode=${mode}`;
    const result = new URL(normalizePostgresConnectionString(input));
    assert.equal(result.searchParams.get("sslmode"), mode === "verify-ca" ? "verify-full" : mode);
  }
});

test("leaves non-URL input unchanged for the driver to reject", () => {
  assert.equal(normalizePostgresConnectionString("not-a-database-url"), "not-a-database-url");
});
