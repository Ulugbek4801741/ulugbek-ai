"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { fetchTatoeba } = require("../modules/open-language-sources");
const { splitSentences, createLanguageCognition } = require("../modules/language-cognition");
const { createAdminAutopilot } = require("../admin-autopilot");

test("Tatoeba API v1 search includes its required sort parameter", async () => {
  let requestedUrl = "";
  const rows = await fetchTatoeba("en", {
    fetchImpl: async (url) => {
      requestedUrl = String(url);
      return {
        ok: true,
        text: async () => JSON.stringify({ data: [{ id: 123, text: "Hello there, how are you?", owner: "tester" }] })
      };
    }
  });
  const parsed = new URL(requestedUrl);
  assert.equal(parsed.searchParams.get("sort"), "relevance");
  assert.equal(parsed.searchParams.get("lang"), "eng");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].source, "https://tatoeba.org/en/sentences/show/123");
});

test("GitHub API access failure is a dependency warning, not a watchdog quarantine", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-watchdog-"));
  const developerAgent = {
    status: () => ({ enabled: true, running: false, lastError: "GitHub API HTTP 403: anonim API limiti tugagan." }),
    stop: () => {},
    start: async () => ({ enabled: true })
  };
  const learningWorker = {
    status: () => ({ enabled: true, running: false, lastError: null }),
    stop: () => {},
    start: () => ({ enabled: true })
  };
  const agentRuntime = { listTasks: () => [] };
  const watchdog = createAdminAutopilot({
    developerAgent, learningWorker, agentRuntime,
    storePath: path.join(directory, "watchdog.json")
  });
  try {
    const status = await watchdog.start();
    assert.equal(status.quarantined, false);
    assert.equal(status.enabled, true);
    assert.match(status.lastError, /GitHub ulanishi/);
    await watchdog.stop();
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("admin overview displays the model name and provider, not an object string", async () => {
  const source = await fs.readFile(path.join(__dirname, "../public/admin.js"), "utf8");
  assert.match(source, /modelInfo\.model \|\| data\.modelName/);
  assert.match(source, /String\(modelName\).*String\(modelProvider\)/);
  assert.doesNotMatch(source, /metric\("AI modeli", data\.aiConfigured \? data\.model :/);
});


test("short Tatoeba sentences are retained for language-pattern training", () => {
  const sentences = splitSentences("Salom, yaxshimisiz? Men yaxshiman.");
  assert.deepEqual(sentences, ["Salom, yaxshimisiz?", "Men yaxshiman."]);
});

test("two-token Tatoeba sentences contribute to the local language corpus", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-language-corpus-"));
  const engine = createLanguageCognition({ dataDir: directory });
  try {
    const result = await engine.trainFromEntries([
      {
        source: "https://tatoeba.org/en/sentences/show/1001",
        content: "Hello there.",
        language: "en",
        agent: "AutonomousLanguageCorpusAgent",
        status: "pending-review",
        quality: "open-language-corpus-sentence-unverified"
      },
      {
        source: "https://tatoeba.org/en/sentences/show/1002",
        content: "Salom do‘stim.",
        language: "uz",
        agent: "AutonomousLanguageCorpusAgent",
        status: "pending-review",
        quality: "open-language-corpus-sentence-unverified"
      }
    ]);
    assert.equal(result.addedSources, 2);
    assert.equal(result.sentences, 2);
    assert.deepEqual(result.languages.sort(), ["en", "uz"]);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
