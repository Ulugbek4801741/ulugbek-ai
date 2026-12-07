"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { validateRide } = require("../modules/taxi-platform-rules");
const baseRide = { passengerName:"Ali", city:"Buxoro", pickup:"Kogon markazi", destination:"Buxoro markazi", carClass:"economy", offeredFare:25000 };

test("ride can be ordered without phone number or SMS verification", () => {
  const result = validateRide(baseRide);
  assert.deepEqual(result.errors, []);
  assert.equal(result.ride.passengerPhone, "");
});
test("optional phone is accepted when it uses Uzbekistan format", () => {
  const result = validateRide({ ...baseRide, passengerPhone:"+998901234567" });
  assert.deepEqual(result.errors, []);
});
test("malformed optional phone is rejected when supplied", () => {
  const result = validateRide({ ...baseRide, passengerPhone:"901234567" });
  assert.ok(result.errors.some(error => error.includes("+998")));
});
