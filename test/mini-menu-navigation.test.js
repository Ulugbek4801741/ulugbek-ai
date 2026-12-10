"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const menuSource = fs.readFileSync(path.join(__dirname, "../public/mini-menu.js"), "utf8");

test("top-right mini menu contains exactly the six requested services", () => {
  const expected = ["store", "courses", "taxi", "ads", "social", "business-automation"];
  const actual = [...menuSource.matchAll(/key:"([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(actual, expected);
  assert.ok(menuSource.includes("menu.replaceChildren()"));
  assert.ok(menuSource.includes("if(heading)menu.append(heading)"));
});

test("mini menu removes old quick actions and keeps accessible dismissal", () => {
  for (const removed of ["logistics", "business-create", "Ilovalarni yuklab olish", "Video Studio", "Virtual kompyuter", "Integratsiyalar", "Tarjima", "Dasturlash"]) {
    assert.equal(menuSource.includes(removed), false, "old menu entry remains: " + removed);
  }
  assert.ok(menuSource.includes("aria-expanded"));
  assert.ok(menuSource.includes('e.key==="Escape"'));
  assert.ok(menuSource.includes('addEventListener("click"'));
});

test("the six menu entries open their existing destinations", () => {
  assert.ok(menuSource.includes('window.location.href="./taxi.html"'));
  assert.ok(menuSource.includes('window.location.href="./courses.html"'));
  assert.ok(menuSource.includes('window.location.href="./social.html"'));
  assert.ok(menuSource.includes('document.getElementById("business-menu")'));
  assert.match(menuSource, /data-open=.*key/);
});
