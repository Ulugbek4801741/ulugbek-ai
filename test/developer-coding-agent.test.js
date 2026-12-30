"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createDeveloperCodingAgent, extractJson, selectContextFiles, searchPermissiveExamples } = require("../developer-coding-agent");

test("extractJson accepts plain and fenced JSON", () => {
  assert.deepEqual(extractJson('{"summary":"ok","files":[]}'), { summary: "ok", files: [] });
  assert.deepEqual(extractJson('```json\n{"files":[]}\n```'), { files: [] });
});

test("extractJson rejects malformed model output", () => {
  assert.throws(() => extractJson("not json"), /JSON/);
});

test("selectContextFiles prioritizes core project files and bounds context", () => {
  const files = [
    { path: "README.md", size: 100 },
    { path: "package.json", size: 100 },
    { path: "server.js", size: 100 },
    ...Array.from({ length: 20 }, (_, i) => ({ path: "modules/file" + i + ".js", size: 100 }))
  ];
  const selected = selectContextFiles(files, "server.js chat");
  assert.equal(selected.length, 8);
  assert.ok(selected.some(item => item.path === "server.js"));
  assert.ok(selected.some(item => item.path === "package.json"));
});

test("coding agent writes validated patches to work branch and opens a PR", async () => {
  const writes = [];
  let modelCalls = 0;
  const model = {
    async answer(prompt, entries) {
      modelCalls++;
      if (modelCalls === 1) return { reply: "temporary malformed model output" };
      assert.ok(prompt.length < 4000);
      assert.ok(entries.some(entry => entry.title === "server.js"));
      return { reply: JSON.stringify({ summary: "Yangi modul", files: [
        { path: "modules/example.js", content: '"use strict";\nmodule.exports = true;\n', reason: "test" }
      ] }) };
    }
  };
  const workspace = {
    async listFiles() { return [{ path: "server.js", size: 20 }]; },
    async readFile(path) {
      if (path === "server.js") return { path, content: "module.exports = {};" };
      const error = new Error("not found"); error.status = 404; throw error;
    },
    async writeFile(path, content) {
      writes.push({ path, content });
      return { path, operation: "created", branch: "agent-work", commit: "abc", url: null };
    },
    async createPullRequest() { return { number: 17, url: "https://github.com/example/repo/pull/17" }; },
    status() { return { workBranch: "agent-work" }; }
  };
  const permissions = { snapshot: () => ({ capabilities: {
    repository_read: { enabled: true }, branch_write: { enabled: true },
    file_create: { enabled: true }, file_update: { enabled: true },
    pull_request_create: { enabled: true }
  } }) };
  const agent = createDeveloperCodingAgent({ model, workspace, permissions });
  const result = await agent.run({ prompt: "Yangi modul yarat" });
  assert.equal(modelCalls, 2);
  assert.equal(writes.length, 1);
  assert.equal(result.changedFiles[0].path, "modules/example.js");
  assert.equal(result.pullRequest.number, 17);
  assert.equal(result.tests.status, "ci_queued");
});

test("coding agent refuses writes when work-branch permissions are disabled", async () => {
  const agent = createDeveloperCodingAgent({
    model: { answer: async () => { throw new Error("model must not run"); } },
    workspace: { listFiles: async () => [], readFile: async () => null, writeFile: async () => null },
    permissions: { snapshot: () => ({ capabilities: { repository_read: { enabled: true }, branch_write: { enabled: false } } }) }
  });
  await assert.rejects(agent.run({ prompt: "kod yoz" }), /branch_write/);
});

test("open-source research accepts only explicitly permissive repository licenses", async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes("/search/code?")) return { ok: true, json: async () => ({ items: [
      { repository: { full_name: "sample/mit" }, path: "src/example.js", html_url: "https://github.com/sample/mit/blob/main/src/example.js" },
      { repository: { full_name: "sample/copyleft" }, path: "src/example.js", html_url: "https://github.com/sample/copyleft/blob/main/src/example.js" }
    ] }) };
    if (url.includes("/repos/sample/mit/license")) return { ok: true, json: async () => ({ license: { spdx_id: "MIT" } }) };
    if (url.includes("/repos/sample/copyleft/license")) return { ok: true, json: async () => ({ license: { spdx_id: "GPL-3.0" } }) };
    if (url.includes("/repos/sample/mit/contents/")) return { ok: true, json: async () => ({ encoding: "base64", content: Buffer.from("module.exports = 1;").toString("base64") }) };
    throw new Error("Unexpected URL");
  };
  const results = await searchPermissiveExamples("build a JavaScript module", { GITHUB_TOKEN: "test-token" }, fakeFetch);
  assert.equal(results.length, 1);
  assert.equal(results[0].status, "open-source-example-license-MIT");
  assert.ok(calls.some(url => url.includes("/repos/sample/copyleft/license")));
});
