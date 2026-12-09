"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateMarketplaceOrder } = require("../modules/marketplace-order-rules");

test("validates a normal order and applies a valid discount", () => {
  const result = validateMarketplaceOrder({ quantity: 2, selectedColor: "Qora", selectedSize: "L" }, {
    price: 100000, discountPrice: 80000, stockQuantity: 4, colors: ["Qora"], sizes: ["L"]
  });
  assert.equal(result.ok, true);
  assert.equal(result.quantity, 2);
  assert.equal(result.unitPrice, 80000);
  assert.equal(result.total, 160000);
});

test("rejects fractional, zero, negative and oversized quantities", () => {
  for (const quantity of [0, -1, 1.5, 100, "2.2", "not-a-number"]) {
    assert.equal(validateMarketplaceOrder({ quantity }, { price: 1000 }).ok, false, String(quantity));
  }
});

test("defaults an omitted quantity to one", () => {
  const result = validateMarketplaceOrder({}, { price: 1200 });
  assert.equal(result.ok, true);
  assert.equal(result.quantity, 1);
  assert.equal(result.total, 1200);
});

test("rejects orders above available stock and sold-out products", () => {
  assert.equal(validateMarketplaceOrder({ quantity: 3 }, { price: 100, stockQuantity: 2 }).code, "INSUFFICIENT_STOCK");
  assert.equal(validateMarketplaceOrder({}, { price: 100, stockQuantity: 0 }).code, "INSUFFICIENT_STOCK");
});

test("treats null stock as unlimited but rejects invalid stock values", () => {
  assert.equal(validateMarketplaceOrder({ quantity: 99 }, { price: 100, stockQuantity: null }).ok, true);
  assert.equal(validateMarketplaceOrder({}, { price: 100, stockQuantity: -1 }).code, "INVALID_STOCK");
  assert.equal(validateMarketplaceOrder({}, { price: 100, stockQuantity: 1.2 }).code, "INVALID_STOCK");
});

test("rejects unsafe prices and totals", () => {
  assert.equal(validateMarketplaceOrder({}, { price: -1 }).code, "INVALID_PRICE");
  assert.equal(validateMarketplaceOrder({ quantity: 99 }, { price: Number.MAX_SAFE_INTEGER }).code, "TOTAL_OUT_OF_RANGE");
});

test("requires a selected variant when the product defines variants", () => {
  assert.equal(validateMarketplaceOrder({}, { price: 100, colors: ["Oq"] }).code, "INVALID_COLOR");
  assert.equal(validateMarketplaceOrder({}, { price: 100, sizes: ["M"] }).code, "INVALID_SIZE");
});
