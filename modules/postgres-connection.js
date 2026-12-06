"use strict";

/**
 * pg-connection-string currently treats these legacy SSL modes as verify-full,
 * but emits a forward-compatibility warning because pg v9 will change semantics.
 * Make the existing effective TLS verification explicit without weakening it.
 */
function normalizePostgresConnectionString(value) {
  const input = String(value || "");
  if (!input) return input;
  try {
    const url = new URL(input);
    const mode = String(url.searchParams.get("sslmode") || "").toLowerCase();
    if (["prefer", "require", "verify-ca"].includes(mode)) {
      url.searchParams.set("sslmode", "verify-full");
    }
    return url.toString();
  } catch {
    // Preserve the original value; the pg driver will report malformed URLs.
    return input;
  }
}

module.exports = { normalizePostgresConnectionString };
