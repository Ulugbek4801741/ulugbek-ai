"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const fs = require("node:fs/promises");
const express = require("express");
const { spawnSync } = require("node:child_process");

let server, base, dataDir, sellerToken, buyerToken, orderId;
const sellerPhone = "+998901234567";

test.before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-market-"));
  process.env.ULUGBEK_DATA_DIR = dataDir;
  const app = express();
  app.use(express.json({ limit: "1.2mb" }));
  const router = require("../modules/regional-marketplace-api");
  router.setAssistant(async ({ message }) => "AI vositachi: " + message);
  app.use("/api/marketplace", router);
  await new Promise(resolve => { server = app.listen(0, "127.0.0.1", resolve); });
  base = "http://127.0.0.1:" + server.address().port + "/api/marketplace";
  sellerToken = "a".repeat(64);
});

test.after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (dataDir) await fs.rm(dataDir, { recursive: true, force: true });
});


test("marketplace browser script has valid JavaScript syntax", () => {
  const script = path.join(__dirname, "../public/regional-marketplace.js");
  const result = spawnSync(process.execPath, ["--check", script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test("marketplace status reports seller auth and email readiness", async () => {
  const response = await fetch(base + "/status");
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.sellerAuthentication, "private-seller-access-token");
  assert.equal(data.emailDelivery, "not-configured");
});

test("seller can publish a product using a private seller token", async () => {
  const created = await fetch(base + "/products", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Buxoro gilami", price: 450000, category: "Uy-ro‘zg‘or",
      region: "Buxoro viloyati", district: "Kogon tumani",
      sellerName: "Sinov sotuvchi", sellerPhone,
      sellerAccessToken: sellerToken, description: "Qo‘lda to‘qilgan gilam",
      images: ["data:image/jpeg;base64,AA=="], colors: ["Qizil", "Ko‘k"], sizes: ["M", "L"]
    })
  });
  assert.equal(created.status, 201);
  const product = (await created.json()).product;
  assert.ok(product.id);
  const listing = await fetch(base + "/products?region=" + encodeURIComponent("Buxoro viloyati"));
  const result = await listing.json();
  assert.equal(result.total, 1);
  assert.equal(result.products[0].id, product.id);
  assert.deepEqual(result.products[0].colors, ["Qizil", "Ko‘k"]);
  assert.deepEqual(result.products[0].sizes, ["M", "L"]);
  assert.equal(result.products[0].images.length, 1);
  globalThis.testProductId = product.id;
});

test("seller token is required to publish and another token cannot claim same phone", async () => {
  const missing = await fetch(base + "/products", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Mahsulot", price: 10, sellerName: "Test", sellerPhone, region: "Buxoro", district: "Kogon", category: "Test" })
  });
  assert.equal(missing.status, 400);
  const wrong = await fetch(base + "/products", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Mahsulot", price: 10, sellerName: "Test", sellerPhone, sellerAccessToken: "b".repeat(64), region: "Buxoro", district: "Kogon", category: "Test" })
  });
  assert.equal(wrong.status, 409);
});

test("buyer order waits for seller and receives a private conversation token", async () => {
  const response = await fetch(base + "/orders", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      productId: globalThis.testProductId, buyerName: "Sinov xaridor",
      buyerPhone: "+998901112233", buyerEmail: "buyer@example.com",
      address: "Kogon tumani, markaziy ko‘cha", quantity: 2,
      selectedColor: "Qizil", selectedSize: "L",
      paymentMethod: "cash_on_delivery"
    })
  });
  const data = await response.json();
  assert.equal(response.status, 201);
  assert.equal(data.order.status, "awaiting_seller");
  assert.equal(data.order.total, 900000);
  assert.equal(typeof data.buyerAccessToken, "string");
  const orderDetails = await fetch(base + "/seller/orders", { headers: { authorization: "Bearer " + sellerToken } });
  const orderRecord = (await orderDetails.json()).orders[0];
  assert.equal(orderRecord.selectedColor, "Qizil");
  assert.equal(orderRecord.selectedSize, "L");
  buyerToken = data.buyerAccessToken;
  orderId = data.order.id;
});


test("buyer can open a private pre-order chat and only the buyer or seller can read it", async () => {
  const created = await fetch(base + "/conversations", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ productId: globalThis.testProductId, buyerName: "Chat xaridor", buyerPhone: "+998901112233" })
  });
  const data = await created.json();
  assert.equal(created.status, 201);
  assert.ok(data.conversation.id);
  const buyerHeaders = { authorization: "Bearer " + data.buyerAccessToken, "content-type": "application/json" };
  const denied = await fetch(base + "/conversations/" + data.conversation.id + "/messages", { headers: { authorization: "Bearer " + "x".repeat(64) } });
  assert.equal(denied.status, 403);
  const sent = await fetch(base + "/conversations/" + data.conversation.id + "/messages", {
    method: "POST", headers: buyerHeaders, body: JSON.stringify({ message: "Assalomu alaykum, mahsulot bormi?" })
  });
  assert.equal(sent.status, 201);
  const sellerInbox = await fetch(base + "/seller/conversations", { headers: { authorization: "Bearer " + sellerToken } });
  const inbox = await sellerInbox.json();
  assert.equal(sellerInbox.status, 200);
  assert.equal(inbox.conversations.length, 1);
  const sellerRead = await fetch(base + "/conversations/" + data.conversation.id + "/messages", { headers: { authorization: "Bearer " + sellerToken } });
  assert.equal(sellerRead.status, 200);
  assert.ok((await sellerRead.json()).messages.some(item => item.sender === "Xaridor"));
});

test("order rejects a color or size that the seller did not list", async () => {
  const response = await fetch(base + "/orders", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      productId: globalThis.testProductId, buyerName: "Sinov xaridor",
      buyerPhone: "+998901112233", buyerEmail: "buyer@example.com",
      address: "Kogon tumani, markaziy ko‘cha", quantity: 1,
      selectedColor: "Yashil", selectedSize: "L"
    })
  });
  assert.equal(response.status, 400);
});

test("only seller can confirm; email is blocked until seller approval", async () => {
  const prematureEmail = await fetch(base + "/orders/" + orderId + "/email", {
    method: "POST", headers: { authorization: "Bearer " + sellerToken }
  });
  assert.equal(prematureEmail.status, 409);
  const unauth = await fetch(base + "/orders/" + orderId + "/decision", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ decision: "accept" })
  });
  assert.equal(unauth.status, 401);
  const sellerOrders = await fetch(base + "/seller/orders", { headers: { authorization: "Bearer " + sellerToken } });
  const sellerOrderData = await sellerOrders.json();
  assert.equal(sellerOrderData.orders.length, 1);
  assert.equal("buyerEmail" in sellerOrderData.orders[0], false);
  const decision = await fetch(base + "/orders/" + orderId + "/decision", {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + sellerToken },
    body: JSON.stringify({ decision: "accept" })
  });
  const data = await decision.json();
  assert.equal(decision.status, 200);
  assert.equal(data.status, "confirmed");
  assert.equal(data.emailStatus, "not_configured");
  const duplicate = await fetch(base + "/orders/" + orderId + "/decision", {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + sellerToken },
    body: JSON.stringify({ decision: "accept" })
  });
  assert.equal(duplicate.status, 409);
});

test("buyer and seller can chat and ULUGBEK AI mediates the conversation", async () => {
  const response = await fetch(base + "/orders/" + orderId + "/messages", {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + buyerToken },
    body: JSON.stringify({ message: "Yetkazib berish qachon?" })
  });
  const data = await response.json();
  assert.equal(response.status, 201);
  assert.match(data.assistant.message, /AI vositachi/);
  const history = await fetch(base + "/orders/" + orderId + "/messages", { headers: { authorization: "Bearer " + sellerToken } });
  assert.equal((await history.json()).messages.length, 2);
});

test("seller can retry email only after seller approval", async () => {
  const response = await fetch(base + "/orders/" + orderId + "/email", {
    method: "POST", headers: { authorization: "Bearer " + sellerToken }
  });
  assert.equal(response.status, 200);
});

test("marketplace separates buyer and seller profile workspaces", async () => {
  const script = await fs.readFile(path.join(__dirname, "../public/regional-marketplace.js"), "utf8");
  assert.match(script, /data-profile-role="buyer"/);
  assert.match(script, /data-profile-role="seller"/);
  assert.match(script, /market-buyer-profile/);
  assert.match(script, /seller\/orders/);
  assert.match(script, /seller\/conversations/);
  assert.match(script, /market-profile-role/);
});



test("all visitors can like and comment on active products", async () => {
  const visitorId = "1234567890abcdef1234567890abcdef";
  const liked = await fetch(base + "/products/" + globalThis.testProductId + "/like", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ visitorId })
  });
  assert.equal(liked.status, 200);
  assert.deepEqual(await liked.json(), { ok: true, liked: true, likesCount: 1 });

  const duplicate = await fetch(base + "/products/" + globalThis.testProductId + "/like", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ visitorId })
  });
  assert.equal((await duplicate.json()).liked, false);

  const comment = await fetch(base + "/products/" + globalThis.testProductId + "/comments", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ authorName: "Mehmon", text: "Mahsulot menga yoqdi." })
  });
  assert.equal(comment.status, 201);
  const listing = await fetch(base + "/products?visitorId=" + visitorId);
  const product = (await listing.json()).products.find(item => item.id === globalThis.testProductId);
  assert.equal(product.likesCount, 0);
  assert.equal(product.commentsCount, 1);
  assert.equal(product.likedByViewer, false);
  const comments = await fetch(base + "/products/" + globalThis.testProductId + "/comments");
  assert.equal((await comments.json()).comments[0].text, "Mahsulot menga yoqdi.");
});

test("marketplace UI exposes long-press seller controls and public comments", async () => {
  const script = await fs.readFile(path.join(__dirname, "../public/regional-marketplace.js"), "utf8");
  assert.match(script, /setTimeout\(async\(\)=>/);
  assert.match(script, /},3000\)/);
  assert.match(script, /showSellerProductActions/);
  assert.match(script, /data-like=/);
  assert.match(script, /data-comments=/);
});

test("seller can edit and delete only their own products", async () => {
  const otherToken = "c".repeat(64);
  const other = await fetch(base + "/products", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Boshqa sotuvchi mahsuloti", price: 1000, category: "Elektronika",
      region: "Buxoro viloyati", district: "Buxoro tumani",
      sellerName: "Boshqa sotuvchi", sellerPhone: "+998907654321",
      sellerAccessToken: otherToken
    })
  });
  assert.equal(other.status, 201);
  const ownList = await fetch(base + "/seller/products", { headers: { authorization: "Bearer " + sellerToken } });
  assert.equal(ownList.status, 200);
  const ownProducts = (await ownList.json()).products;
  assert.ok(ownProducts.some(item => item.id === globalThis.testProductId));
  assert.ok(Array.isArray(ownProducts.find(item => item.id === globalThis.testProductId).images));

  const denied = await fetch(base + "/products/" + globalThis.testProductId, {
    method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer " + otherToken },
    body: JSON.stringify({ price: 1 })
  });
  assert.equal(denied.status, 403);

  const updated = await fetch(base + "/products/" + globalThis.testProductId, {
    method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer " + sellerToken },
    body: JSON.stringify({ name: "Yangilangan Buxoro gilami", price: 500000, description: "Yangi tavsif", colors: ["Oq"], stockQuantity: 17 })
  });
  assert.equal(updated.status, 200);
  const updatedProduct = (await updated.json()).product;
  assert.equal(updatedProduct.price, 500000);
  assert.equal(updatedProduct.stockQuantity, 17);

  const removed = await fetch(base + "/products/" + globalThis.testProductId, {
    method: "DELETE", headers: { authorization: "Bearer " + sellerToken }
  });
  assert.equal(removed.status, 200);
  const catalog = await fetch(base + "/products");
  assert.ok(!(await catalog.json()).products.some(item => item.id === globalThis.testProductId));
});
