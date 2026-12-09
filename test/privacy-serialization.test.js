"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { publicMarketplaceProduct, publicSellerSummary, publicSocialPost } = require("../modules/privacy-serialization");
const taxiRules = require("../modules/taxi-platform-rules");

test("public marketplace product never exposes seller or buyer contact fields", () => {
  const result = publicMarketplaceProduct({ id:"p1", sellerPhone:"+998901234567", buyerPhone:"+998991234567", buyerEmail:"private@example.com", address:"Private street", name:"Book" });
  assert.equal(result.name, "Book");
  for (const key of ["sellerPhone","buyerPhone","buyerEmail","address","accessToken"]) assert.equal(key in result, false);
});
test("public seller summary never exposes phone or credentials", () => {
  const result = publicSellerSummary({ name:"Seller", phone:"+998901234567", tokenHash:"secret", token:"secret", email:"private@example.com" });
  assert.equal(result.name, "Seller");
  for (const key of ["phone","tokenHash","token","email","address"]) assert.equal(key in result, false);
});
test("public social post is a strict allow-list projection", () => {
  const result = publicSocialPost({ id:"1", text:"hello", userId:"private-id", visibility:"public", createdAt:"now", secret:"x" }, {id:"u",username:"user",displayName:"Name",passwordHash:"x"}, [{id:"c",username:"friend",text:"ok",userId:"private",secret:"x"}], 3);
  assert.deepEqual(Object.keys(result), ["id","text","mediaUrl","visibility","createdAt","author","comments","likes"]);
  assert.equal("passwordHash" in result.author, false);
  assert.equal("userId" in result.comments[0], false);
});
test("public taxi driver profile omits vehicle plate", () => {
  const result = taxiRules.publicDriver({ id:"d", name:"Driver", plate:"01A123BC", city:"Buxoro", car:"Cobalt" });
  assert.equal("plate" in result, false);
});
