"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../modules/taxi-platform-rules");

test("valid passenger ride details are normalized and accepted", () => {
  const result = rules.validateRide({
    passengerName: "Ali Valiyev", passengerPhone: "+998 90 123 45 67",
    city: "Buxoro", pickup: "Buxoro markazi", destination: "Kogon vokzali",
    carClass: "comfort", offeredFare: "35000"
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.ride.offeredFare, 35000);
  assert.equal(result.ride.carClass, "comfort");
  assert.equal(result.ride.passengerPhone, "+998901234567");
});

test("ride validation rejects invalid fare, phone and same pickup/destination", () => {
  const result = rules.validateRide({
    passengerName: "A", passengerPhone: "abc", city: "Buxoro",
    pickup: "Markaz", destination: "Markaz", offeredFare: 100
  });
  assert.ok(result.errors.length >= 4);
});

test("driver ride status follows safe ordered transitions", () => {
  assert.equal(rules.canTransition("accepted", "arrived"), true);
  assert.equal(rules.canTransition("arrived", "in_progress"), true);
  assert.equal(rules.canTransition("in_progress", "completed"), true);
  assert.equal(rules.canTransition("searching", "completed"), false);
  assert.equal(rules.canTransition("completed", "accepted"), false);
});

test("public driver view does not expose phone, token hash or license card", () => {
  const view = rules.publicDriver({
    id:"d1", name:"Ali", phone:"+998901234567", tokenHash:"secret",
    licenseCard:"ABC123", city:"Buxoro", car:"Cobalt", plate:"80A123BC",
    available:true, verificationStatus:"self-declared-unverified"
  });
  assert.equal(view.phone, undefined);
  assert.equal(view.tokenHash, undefined);
  assert.equal(view.licenseCard, undefined);
  assert.equal(view.verificationStatus, "self-declared-unverified");
});

test("taxi API module loads and browser script parses", () => {
  const fs = require("node:fs");
  const vm = require("node:vm");
  const router = require("../modules/taxi-platform-api");
  assert.equal(typeof router.handle, "function");
  assert.doesNotThrow(() => new vm.Script(fs.readFileSync(require.resolve("../public/taxi.js"), "utf8")));
});
