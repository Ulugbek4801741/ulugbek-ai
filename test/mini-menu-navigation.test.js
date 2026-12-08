"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const menuSource = fs.readFileSync(path.join(__dirname, "../public/mini-menu.js"), "utf8");
const stylesSource = fs.readFileSync(path.join(__dirname, "../public/styles.css"), "utf8");

test("three-dot menu contains exactly the seven requested services", () => {
  const expected = [
    "store",
    "taxi",
    "courses",
    "social",
    "ads",
    "business-create",
    "business-automation"
  ];
  const actual = [...menuSource.matchAll(/key:"([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(actual, expected);
  assert.equal(actual.includes("logistics"), false);
  for (const label of [
    "Onlayn magazin",
    "Taksi xizmati",
    "O‘quv kurslari",
    "Ijtimoiy tarmoq",
    "Reklama joylashtirish",
    "Yangi biznes yaratish",
    "Biznesni avtomatlashtirish"
  ]) {
    assert.ok(menuSource.includes(label), "missing menu item: " + label);
  }
});

test("menu keeps accessible toggle, outside-close and Escape behavior without search", () => {
  assert.ok(menuSource.includes('aria-expanded'));
  assert.ok(menuSource.includes('e.key==="Escape"'));
  assert.ok(menuSource.includes('document.addEventListener("click"'));
  assert.ok(menuSource.includes('menu.replaceChildren()'));
  assert.ok(!menuSource.includes("data-menu-search"));
  assert.ok(stylesSource.includes(".mini-menu-group"));
});

test("the seven menu actions use existing destinations and service hub", () => {
  assert.ok(menuSource.includes('document.getElementById("business-menu")'));
  assert.ok(menuSource.includes("target.click()"));
  assert.ok(menuSource.includes('window.location.href="./taxi.html"'));
  assert.ok(menuSource.includes('window.location.href="./courses.html"'));
  assert.ok(menuSource.includes('window.location.href="./social.html"'));
  assert.ok(menuSource.includes("business-create") && menuSource.includes("business-automation"));
});
