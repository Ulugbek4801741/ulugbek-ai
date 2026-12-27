"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

test("Render HTTP listener is opened before agent worker initialization", async () => {
  const source = await fs.readFile(path.join(__dirname, "..", "server.js"), "utf8");
  const listener = source.indexOf('const server = app.listen(PORT, "0.0.0.0"');
  const worker = source.indexOf("void agentRuntime.startWorker()");
  assert.notEqual(listener, -1, "HTTP listener declaration must exist");
  assert.notEqual(worker, -1, "agent worker initialization must exist");
  assert.ok(listener < worker, "Render must see an open HTTP port before background worker initialization begins");
  assert.ok(
    source.includes("HTTP server ishlashda davom etadi"),
    "agent worker initialization failures must not mark the web service as failed"
  );
});
