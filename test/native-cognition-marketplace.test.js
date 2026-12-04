"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { quickReply } = require("../native-cognition");

test("online marketplace request gets actionable in-app guidance without evidence lookup", () => {
  const reply = quickReply("Onlayn magazin funksiyasini ishga tushirishga yordam ber: mahsulot, narx, savat, buyurtma va sotuvchi");
  assert.match(reply, /uch nuqtali menyu/u);
  assert.match(reply, /Sotish/u);
  assert.match(reply, /Savat/u);
  assert.match(reply, /Click\/Payme\/Uzum/u);
});
