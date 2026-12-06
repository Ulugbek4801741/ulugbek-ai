"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

function mockFetch({ license = "Creative Commons Attribution license (reuse allowed)", language = "en" } = {}) {
  return async url => {
    const parsed = new URL(url);
    if (parsed.pathname === "/watch") {
      const html = '<meta property="og:title" content="Open language lesson"><meta name="author" content="Open Teacher">' +
        (license ? '"license":"' + license + '",' : "") +
        '"captionTracks":[{"baseUrl":"https://www.youtube.com/api/timedtext?lang=' + language + '","languageCode":"' + language + '"}]';
      return { ok: true, status: 200, text: async () => html };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify({ events: [
      { segs: [{ utf8: "This is a complete open language learning sentence with enough words for a small training corpus." }] },
      { segs: [{ utf8: "The teacher explains grammar and everyday conversation with clear examples." }] }
    ] }) };
  };
}

test("YouTube transcript parser validates video ids and extracts caption text", () => {
  const youtube = require("../modules/youtube-transcript");
  assert.equal(youtube.extractVideoId("https://youtu.be/abcdefghijk"), "abcdefghijk");
  assert.equal(youtube.extractVideoId("https://example.com/watch?v=abcdefghijk"), null);
  assert.match(youtube.parseTranscriptPayload({ events: [{ segs: [{ utf8: "Hello world, this is a caption." }] }] }), /Hello world/);
});

test("only explicitly Creative Commons or public-domain YouTube captions enter the language corpus", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-youtube-learning-"));
  const previous = process.env.ULUGBEK_DATA_DIR;
  process.env.ULUGBEK_DATA_DIR = directory;
  const modulePath = require.resolve("../modules/youtube-transcript");
  delete require.cache[modulePath];
  const youtube = require("../modules/youtube-transcript");
  try {
    const imported = await youtube.importForLanguageLearning("https://www.youtube.com/watch?v=abcdefghijk", { fetchImpl: mockFetch() });
    assert.equal(imported.imported, true);
    assert.equal(imported.language, "en");
    const rows = JSON.parse(await fs.readFile(path.join(directory, "knowledge.json"), "utf8"));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "pending-review");
    assert.equal(rows[0].factualUseAllowed, false);
    assert.equal(rows[0].trainingScope, "language-patterns-only");
    assert.equal(rows[0].license, "Creative Commons Attribution license (reuse allowed)");
    const { createLanguageCognition } = require("../modules/language-cognition");
    const engine = createLanguageCognition({ dataDir: directory });
    await engine.initialize();
    const trained = await engine.trainFromEntries(rows);
    assert.equal(trained.addedSources, 1);
    assert.equal(trained.neuralWeightsTrained, false);
    assert.ok(trained.languages.includes("en"));
    const duplicate = await youtube.importForLanguageLearning("https://www.youtube.com/watch?v=abcdefghijk", { fetchImpl: mockFetch() });
    assert.equal(duplicate.duplicate, true);
    await assert.rejects(
      youtube.importForLanguageLearning("https://www.youtube.com/watch?v=abcdefghijk", { fetchImpl: mockFetch({ license: "" }) }),
      error => error.statusCode === 403
    );
  } finally {
    if (previous === undefined) delete process.env.ULUGBEK_DATA_DIR;
    else process.env.ULUGBEK_DATA_DIR = previous;
    delete require.cache[modulePath];
    await fs.rm(directory, { recursive: true, force: true });
  }
});
