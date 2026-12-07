"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createServer } = require("node:http");
const { createPrivateCalls } = require("../modules/private-in-app-calls");

test("private call signaling authenticates both sides and relays SDP/ICE events", async t => {
  const app = express();
  app.use(express.json());
  app.use("/api/private-calls", createPrivateCalls({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    authorize: async ({ service, contextId, token }) => {
      if (service !== "taxi" || contextId !== "ride-1") return null;
      if (token === "passenger-token-12345678901234567890") return {
        userId: "passenger:p1", role: "Yo‘lovchi", peerUserId: "driver:d1", peerRole: "Haydovchi"
      };
      if (token === "driver-token-12345678901234567890") return {
        userId: "driver:d1", role: "Haydovchi", peerUserId: "passenger:p1", peerRole: "Yo‘lovchi"
      };
      return null;
    }
  }));
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port + "/api/private-calls";
  const request = (path, token, body) => fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });

  const created = await request("/sessions", "passenger-token-12345678901234567890", {
    service: "taxi", contextId: "ride-1"
  });
  assert.equal(created.status, 201);
  const call = (await created.json()).session;
  assert.equal(call.status, "ringing");

  const incoming = await request("/incoming?service=taxi&contextId=ride-1", "driver-token-12345678901234567890");
  assert.equal(incoming.status, 200);
  assert.equal((await incoming.json()).calls[0].id, call.id);

  const joined = await request("/sessions/" + call.id + "/join", "driver-token-12345678901234567890", {});
  assert.equal(joined.status, 200);

  const offer = await request("/sessions/" + call.id + "/events", "passenger-token-12345678901234567890", {
    type: "offer", payload: { type: "offer", sdp: "test-sdp" }
  });
  assert.equal(offer.status, 201);

  const events = await request("/sessions/" + call.id + "/events?after=0", "driver-token-12345678901234567890");
  const eventData = await events.json();
  assert.equal(eventData.events.some(event => event.type === "offer"), true);

  const denied = await request("/sessions/" + call.id + "/events", "stranger-token-12345678901234567890", {
    type: "hangup", payload: {}
  });
  assert.equal(denied.status, 403);
});
