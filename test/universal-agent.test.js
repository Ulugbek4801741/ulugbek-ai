"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "../public/universal-agent.css"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "../public/universal-agent.js"), "utf8");

test("home page exposes one ULUGBEK CORE universal agent, not separate agent products", () => {
  assert.match(html, /id="core-agent"/);
  assert.match(html, /ULUGBEK CORE/);
  assert.match(html, /Yagona universal agent/);
  assert.match(html, /Bitta markaz/);
  assert.match(html, /universal-agent\.css/);
  assert.match(html, /universal-agent\.js/);
});

test("universal agent presents core capabilities and four practical starting actions", () => {
  for (const text of ["Tahlil va tadqiqot", "Dasturlash", "Biznes", "Ta’lim", "Avtomatlashtirish"]) {
    assert.ok(html.includes(text), "missing capability: " + text);
  }
  assert.equal((html.match(/data-core-prompt=/g) || []).length, 4);
  assert.ok(css.includes(".core-agent"));
  assert.ok(css.includes("@media(max-width:560px)"));
});

test("quick actions submit into the existing chat form without claiming unavailable integrations", () => {
  assert.ok(js.includes('getElementById("message")'));
  assert.ok(js.includes('getElementById("chat-form")'));
  assert.ok(js.includes("form.requestSubmit()"));
  assert.ok(html.includes("tashqi amallar uchun tasdiq talab qilinadi"));
});
