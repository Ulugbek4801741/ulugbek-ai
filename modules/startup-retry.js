"use strict";

async function withRetry(operation, options = {}) {
  if (typeof operation !== "function") throw new TypeError("operation must be a function");
  const attempts = Number.isInteger(options.attempts) ? Math.max(1, Math.min(5, options.attempts)) : 3;
  const delays = Array.isArray(options.delays) ? options.delays : [500, 1500, 3000, 5000];
  const sleep = typeof options.sleep === "function" ? options.sleep : ms => new Promise(resolve => setTimeout(resolve, ms));
  const onRetry = typeof options.onRetry === "function" ? options.onRetry : () => {};
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try { return await operation(); }
    catch (error) {
      lastError = error;
      if (attempt >= attempts) break;
      try { onRetry(error, attempt + 1); } catch (_) {}
      const delay = Number(delays[attempt - 1]);
      if (Number.isFinite(delay) && delay > 0) await sleep(Math.min(delay, 30000));
    }
  }
  throw lastError;
}

module.exports = { withRetry };
