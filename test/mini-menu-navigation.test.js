"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const menuSource = fs.readFileSync(path.join(__dirname, "../public/mini-menu.js"), "utf8");
const stylesSource = fs.readFileSync(path.join(__dirname, "../public/styles.css"), "utf8");

test("top menu groups the business services and learning destinations", () => {
  for (const service of ["store", "logistics", "ads", "taxi", "courses", "social", "business-create", "business-automation"]) {
    assert.match(menuSource, new RegExp('key:"' + service + '"'));
  }
  for (const group of ["Biznes xizmatlari", "Ta’lim va media", "AI yordamchi va vositalar"]) {
    assert.ok(menuSource.includes(group), "missing menu group: " + group);
  }
});

test("top menu supports searching and accessible open state", () => {
  assert.ok(menuSource.includes('data-menu-search'));
  assert.ok(menuSource.includes('addEventListener("input"'));
  assert.ok(menuSource.includes('aria-expanded'));
  assert.ok(menuSource.includes('e.key==="Escape"'));
  assert.ok(stylesSource.includes(".mini-menu-search"));
  assert.ok(stylesSource.includes(".mini-menu-group"));
});

test("business services route to the existing service hub without claiming external integrations", () => {
  assert.ok(menuSource.includes('document.getElementById("business-menu")'));
  assert.ok(menuSource.includes("target.click()"));
  assert.ok(menuSource.includes("const matchText={store:"));
  assert.ok(menuSource.includes("business-create") && menuSource.includes("business-automation"));
  assert.ok(menuSource.includes('window.location.href="./courses.html"'));
  assert.ok(menuSource.includes('window.location.href="./social.html"'));
});
