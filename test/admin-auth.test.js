"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createAdminAuth } = require("../modules/admin-auth");

const secret = "test-session-secret-that-is-at-least-32-characters";

test("wrong 10-code attempts escalate lockout per device: 5 minutes, 1 hour, 24 hours", async () => {
  let now = 1_800_000_000_000;
  const auth = createAdminAuth({ accessCode: "test-admin-pin-123", sessionSecret: secret, now: () => now });
  const durations = [5 * 60 * 1000, 60 * 60 * 1000, 24 * 60 * 60 * 1000];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await auth.login({ code: "wrong-pin", identifier: "device-a" });
    assert.equal(result.ok, false);
    assert.equal(result.status, 429);
    assert.equal(result.lockedUntil, now + durations[attempt]);
    now += durations[attempt] + 1;
  }
  const blocked = await auth.login({ code: "test-admin-pin-123", identifier: "device-a" });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.lockedUntil, now + 24 * 60 * 60 * 1000);
  const other = await auth.login({ code: "test-admin-pin-123", identifier: "device-b" });
  assert.equal(other.ok, true);
});

test("valid PIN creates a signed one-hour session and logout revokes it", async () => {
  let now = 1_800_000_000_000;
  const auth = createAdminAuth({ accessCode: "test-admin-pin-123", sessionSecret: secret, now: () => now });
  const result = await auth.login({ code: "test-admin-pin-123", identifier: "device-a" });
  assert.equal(result.ok, true);
  assert.equal(result.expiresAt, now + 60 * 60 * 1000);
  assert.ok(auth.verifySession(result.token, "device-a"));
  assert.equal(auth.verifySession(result.token, "device-b"), false);
  assert.equal(auth.revoke(result.token), true);
  assert.equal(auth.verifySession(result.token, "device-a"), false);
  const next = await auth.login({ code: "test-admin-pin-123", identifier: "device-a" });
  assert.equal(next.ok, true);
  now += 24 * 60 * 60 * 1000 + 1;
  assert.equal(auth.verifySession(next.token, "device-a"), false);
});

test("lockout survives auth-module restart and expires after one hour", async () => {
  let now = 1_800_000_000_000;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-admin-auth-"));
  const storePath = path.join(dir, "lockouts.json");
  try {
    const first = createAdminAuth({ accessCode: "test-admin-pin-123", sessionSecret: secret, storePath, now: () => now });
    for (let attempt = 0; attempt < 3; attempt += 1) { await first.login({ code: "wrong", identifier: "same-device" }); now += [5, 60, 1440][attempt] * 60 * 1000 + 1; }
    const restarted = createAdminAuth({ accessCode: "test-admin-pin-123", sessionSecret: secret, storePath, now: () => now });
    const blocked = await restarted.login({ code: "test-admin-pin-123", identifier: "same-device" });
    assert.equal(blocked.status, 429);
    now += 60 * 60 * 1000 + 1;
    const allowed = await restarted.login({ code: "test-admin-pin-123", identifier: "same-device" });
    assert.equal(allowed.ok, true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("administrator can change the PIN and the scrypt hash survives restart", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ulugbek-admin-pin-change-"));
  const storePath = path.join(dir, "lockouts.json");
  try {
    const auth = createAdminAuth({ accessCode: "test-admin-pin-123", sessionSecret: secret, storePath });
    const changed = await auth.changeCode({ currentCode: "test-admin-pin-123", newCode: "new-private-admin-code-123" });
    assert.equal(changed.ok, true);
    assert.equal((await auth.login({ code: "test-admin-pin-123", identifier: "device" })).ok, false);
    const restarted = createAdminAuth({ accessCode: "test-admin-pin-123", sessionSecret: secret, storePath });
    assert.equal((await restarted.login({ code: "new-private-admin-code-123", identifier: "device" })).ok, true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("admin login fails closed when server secrets are missing or too short", async () => {
  const auth = createAdminAuth({ accessCode: "", sessionSecret: "short" });
  assert.equal(auth.configured(), false);
  assert.equal((await auth.login({ code: "anything", identifier: "device" })).status, 503);
});

test("ten independent passcodes must all match in the correct order", async () => {
  const codes=Array.from({length:10},(_,i)=>"test-stage-"+(i+1)+"-secret-2026");
  const auth=createAdminAuth({accessCodes:codes,sessionSecret:secret});
  const wrong=codes.slice(); wrong[6]="wrong-stage-seven-secret";
  assert.equal((await auth.login({codes:wrong,identifier:"device-10"})).ok,false);
  const valid=await auth.login({codes,identifier:"device-10"});
  assert.equal(valid.ok,true);
  assert.equal(auth.verifySession(valid.token,"device-10"),true);
});
test("ten passcodes are changed as a complete set and persisted as scrypt hashes", async () => {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"ulugbek-admin-ten-codes-"));
  const storePath=path.join(dir,"auth.json");
  const current=Array.from({length:10},(_,i)=>"current-stage-"+(i+1)+"-secret");
  const next=Array.from({length:10},(_,i)=>"new-stage-"+(i+1)+"-secret-2026");
  try {
    const auth=createAdminAuth({accessCodes:current,sessionSecret:secret,storePath});
    assert.equal((await auth.changeCodes({currentCodes:current,newCodes:next})).ok,true);
    const restarted=createAdminAuth({accessCodes:current,sessionSecret:secret,storePath});
    assert.equal((await restarted.login({codes:next,identifier:"device"})).ok,true);
    const stored=JSON.parse(await fs.readFile(storePath,"utf8"));
    assert.equal(stored.codes.length,10);
    assert.equal(JSON.stringify(stored).includes(next[0]),false);
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test("four-digit PIN is remembered for 30 days and expires after 30 days", async () => {
  let now = 1_800_000_000_000;
  const codes = Array.from({length:10},(_,i)=>"admin-stage-"+(i+1)+"-secret-2026");
  const auth = createAdminAuth({accessCodes:codes,sessionSecret:secret,now:()=>now});
  const remembered = auth.createPinRememberToken({pin:"4826",identifier:"device-pin"});
  assert.equal(remembered.ok,true);
  assert.equal(auth.pinRemembered(remembered.token,"device-pin"),true);
  const login = await auth.loginWithPin({pin:"4826",rememberToken:remembered.token,identifier:"device-pin"});
  assert.equal(login.ok,true);
  assert.equal(auth.verifySession(login.token,"device-pin"),true);
  assert.equal(auth.pinRemembered(login.rememberToken,"device-pin"),true);
  now += 30*24*60*60*1000 + 1;
  assert.equal(auth.pinRemembered(login.rememberToken,"device-pin"),false);
  assert.equal((await auth.loginWithPin({pin:"4826",rememberToken:login.rememberToken,identifier:"device-pin"})).ok,false);
});
test("PIN must be four digits and wrong PIN attempts never lock the device", async () => {
  let now = 1_800_000_000_000;
  const codes = Array.from({length:10},(_,i)=>"admin-stage-"+(i+1)+"-secret-2026");
  const auth = createAdminAuth({accessCodes:codes,sessionSecret:secret,now:()=>now});
  assert.equal(auth.createPinRememberToken({pin:"123",identifier:"pin-device"}).ok,false);
  const remembered=auth.createPinRememberToken({pin:"7391",identifier:"pin-device"});
  for(let i=0;i<20;i++) assert.equal((await auth.loginWithPin({pin:"0000",rememberToken:remembered.token,identifier:"pin-device"})).status,401);
  assert.equal((await auth.loginWithPin({pin:"7391",rememberToken:remembered.token,identifier:"pin-device"})).ok,true);
});

test("ten admin codes are verified one screen at a time in strict order", async () => {
  const codes=Array.from({length:10},(_,i)=>"sequential-stage-"+(i+1)+"-secret-2026");
  const auth=createAdminAuth({accessCodes:codes,sessionSecret:secret});
  const first=await auth.loginStep({code:codes[0],step:1,identifier:"step-device"});
  assert.deepEqual({ok:first.ok,completed:first.completed,nextStep:first.nextStep},{ok:true,completed:false,nextStep:2});
  const skipped=await auth.loginStep({code:codes[2],step:3,identifier:"step-device"});
  assert.equal(skipped.ok,false);
  assert.equal(skipped.status,409);
  let result;
  for(let step=1;step<=10;step++) result=await auth.loginStep({code:codes[step-1],step,identifier:"step-device"});
  assert.equal(result.ok,true);
  assert.equal(result.completed,true);
  assert.equal(auth.verifySession(result.token,"step-device"),true);
});
test("a wrong sequential admin code resets progress and counts toward lockout", async () => {
  const codes=Array.from({length:10},(_,i)=>"sequential-lock-"+(i+1)+"-secret-2026");
  const auth=createAdminAuth({accessCodes:codes,sessionSecret:secret});
  await auth.loginStep({code:codes[0],step:1,identifier:"step-lock"});
  const wrong=await auth.loginStep({code:"incorrect-stage-two",step:2,identifier:"step-lock"});
  assert.equal(wrong.ok,false);
  assert.equal(wrong.reset,true);
  assert.equal((await auth.loginStep({code:codes[1],step:2,identifier:"step-lock"})).status,409);
});
