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


test("taxi requires verified phones and blocks unreviewed drivers", async () => {
  const fs = require("node:fs/promises");
  const os = require("node:os");
  const path = require("node:path");
  const express = require("express");
  const vm = require("node:vm");
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-taxi-test-"));
  const previousDir = process.env.ULUGBEK_DATA_DIR;
  const previousDb = process.env.DATABASE_URL;
  const previousTransportDb = process.env.TRANSPORT_DATABASE_URL;
  process.env.ULUGBEK_DATA_DIR = temp;
  process.env.DATABASE_URL = "";
  process.env.TRANSPORT_DATABASE_URL = "";
  const phoneVerification = require("../modules/phone-verification");
  const originalIsVerified = phoneVerification.isVerified;
  phoneVerification.isVerified = async () => true;
  try {
    const router = require("../modules/taxi-platform-api");
    assert.equal(typeof router.handle, "function");
    const browserScript = await fs.readFile(require.resolve("../public/taxi.js"), "utf8");
    assert.doesNotThrow(() => new vm.Script(browserScript));
    const app = express();
    app.use(express.json({ limit: "12mb" }));
    app.use("/api/taxi", router);
    const server = app.listen(0);
    await new Promise(resolve => server.once("listening", resolve));
    const base = "http://127.0.0.1:" + server.address().port + "/api/taxi";
    const request = async (url, method="GET", body=null, token="") => {
      const response = await fetch(base + url, {
        method, headers: { "Content-Type":"application/json", ...(token ? { Authorization:"Bearer "+token } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      const data = await response.json();
      assert.equal(response.ok, true, JSON.stringify(data));
      return data;
    };
    try {
      const registration = await request("/drivers/register", "POST", {
        name:"Ali Valiyev", phone:"+998901234567", city:"Buxoro",
        car:"Chevrolet Cobalt", plate:"80A123BC", licenseCard:"LIC-12345",
        carClass:"economy", selfEmployed:true, confirmLegal:true
      });
      assert.equal(registration.driver.verificationStatus, "documents-required");
      const blockedOnline = await fetch(base+"/driver/availability", {
        method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+registration.token},
        body:JSON.stringify({available:true})
      });
      assert.equal(blockedOnline.status, 503);
      const created = await request("/rides", "POST", {
        passengerName:"Vali", passengerPhone:"+998911234567", city:"Buxoro",
        pickup:"Buxoro markazi", destination:"Kogon vokzali",
        carClass:"economy", offeredFare:25000
      });
      assert.equal(created.ride.status, "searching");
      const passengerView = await request("/rides/"+created.ride.id, "GET", null, created.token);
      assert.equal(passengerView.ride.id, created.ride.id);
      assert.equal(passengerView.ride.offers.length, 0);
      const publicDrivers = await request("/drivers");
      assert.equal(publicDrivers.drivers.length, 0);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  } finally {
    phoneVerification.isVerified = originalIsVerified;
    if (previousDir === undefined) delete process.env.ULUGBEK_DATA_DIR; else process.env.ULUGBEK_DATA_DIR = previousDir;
    if (previousDb === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousDb;
    if (previousTransportDb === undefined) delete process.env.TRANSPORT_DATABASE_URL; else process.env.TRANSPORT_DATABASE_URL = previousTransportDb;
    await fs.rm(temp, { recursive:true, force:true });
  }
});
