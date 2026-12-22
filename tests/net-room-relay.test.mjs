import test from "node:test";
import assert from "node:assert/strict";

import { createRoomCore } from "../public/src/net/room-core.js";
import { MSG, PROTOCOL_VERSION, encodeEnvelope } from "../public/src/net/protocol.js";
import { startRelayServer } from "../tools/net-dev/relay-server.mjs";

function env(type, seq, payload = {}, room) {
  return encodeEnvelope({ v: PROTOCOL_VERSION, type, seq, ts: 1000 + seq, ...(room ? { room } : {}), payload });
}

test("room-core join/leave/full/rate-limit/invalid/aoi filtering", () => {
  const sent = [];
  let t = 0;
  const core = createRoomCore({
    now: () => t,
    roomMaxClients: 2,
    rateLimitCapacity: 2,
    rateLimitRefillPerSec: 0,
    aoiRadius: 10,
    onSend: (clientId, text) => sent.push({ clientId, msg: JSON.parse(text) }),
  });

  assert.equal(core.addClient("a").ok, true);
  assert.equal(core.addClient("b").ok, true);
  assert.equal(core.addClient("c").ok, true);

  // join
  assert.equal(core.handleMessage("a", env(MSG.HELLO, 1, { name: "a" })).ok, true);
  assert.equal(core.handleMessage("a", env(MSG.JOIN, 2, {}, "room1")).ok, true);
  assert.equal(core.handleMessage("b", env(MSG.JOIN, 1, {}, "room1")).ok, true);
  // room full
  const full = core.handleMessage("c", env(MSG.JOIN, 1, {}, "room1"));
  assert.equal(full.ok, false);
  const fullErr = sent.find((s) => s.clientId === "c" && s.msg.type === MSG.ERROR);
  assert.equal(fullErr.msg.payload.code, "ERR_ROOM_FULL");

  // invalid envelope (fresh client to avoid rate-limit confusion)
  const coreBad = createRoomCore({ now: () => 0, rateLimitCapacity: 10, rateLimitRefillPerSec: 0, onSend: (clientId, text) => sent.push({ clientId, msg: JSON.parse(text) }) });
  coreBad.addClient("x");
  const bad = coreBad.handleMessage("x", "{not-json");
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "ERR_INVALID_ENVELOPE");
  const badErr = sent.filter((s) => s.clientId === "x" && s.msg.type === MSG.ERROR).at(-1);
  assert.equal(badErr.msg.payload.code, "ERR_INVALID_ENVELOPE");

  // rate limit (capacity 1)
  const core2 = createRoomCore({ now: () => 0, rateLimitCapacity: 1, rateLimitRefillPerSec: 0, onSend: () => {} });
  core2.addClient("z");
  assert.equal(core2.handleMessage("z", env(MSG.HELLO, 1, {})).ok, true);
  const limited2 = core2.handleMessage("z", env(MSG.PING, 2, {}));
  assert.equal(limited2.ok, false);
  assert.equal(limited2.code, "ERR_RATE_LIMITED");

  // AOI filtering: a and b in room1, c in room2 far away
  sent.length = 0;
  const core3 = createRoomCore({ now: () => 0, aoiRadius: 10, rateLimitCapacity: 50, rateLimitRefillPerSec: 10, onSend: (clientId, text) => sent.push({ clientId, msg: JSON.parse(text) }) });
  core3.addClient("a"); core3.addClient("b"); core3.addClient("c");
  core3.handleMessage("a", env(MSG.JOIN, 1, {}, "r"));
  core3.handleMessage("b", env(MSG.JOIN, 1, {}, "r"));
  core3.handleMessage("c", env(MSG.JOIN, 1, {}, "r"));
  sent.length = 0;
  // place a and b near, c far
  core3.handleMessage("b", env(MSG.STATE, 2, { x: 0, z: 0 }, "r"));
  core3.handleMessage("c", env(MSG.STATE, 2, { x: 1000, z: 1000 }, "r"));
  sent.length = 0;
  // a sends state near b but far from c
  core3.handleMessage("a", env(MSG.STATE, 2, { x: 1, z: 1 }, "r"));
  const targets = sent.filter((s) => s.msg.type === MSG.STATE).map((s) => s.clientId).sort();
  assert.deepEqual(targets, ["b"]); // c is out of AOI

  // leave
  const left = core3.handleMessage("b", env(MSG.LEAVE, 3, {}, "r"));
  assert.equal(left.ok, true);
  assert.equal(core3.getClient("b").room, null);
});

test("relay-server loopback with two ws clients (127.0.0.1 ephemeral port)", async (t) => {
  let wsMod;
  try {
    wsMod = await import("ws");
  } catch {
    t.skip("ws package not installed");
    return;
  }
  const WebSocket = wsMod.WebSocket ?? wsMod.default;

  const server = await startRelayServer({
    host: "127.0.0.1",
    port: 0,
    aoiRadius: 50,
    rateLimitCapacity: 100,
    rateLimitRefillPerSec: 100,
  });
  t.after(async () => { await server.close(); });

  function waitOpen(ws) {
    return new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
  }
  function nextMessage(ws, predicate, timeoutMs = 2000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.off("message", onMsg);
        reject(new Error("timeout waiting for message"));
      }, timeoutMs);
      function onMsg(data) {
        const msg = JSON.parse(data.toString());
        if (!predicate || predicate(msg)) {
          clearTimeout(timer);
          ws.off("message", onMsg);
          resolve(msg);
        }
      }
      ws.on("message", onMsg);
    });
  }

  const a = new WebSocket(server.url);
  const b = new WebSocket(server.url);
  await Promise.all([waitOpen(a), waitOpen(b)]);

  // hello/join
  a.send(env(MSG.HELLO, 1, { name: "a" }));
  await nextMessage(a, (m) => m.type === MSG.WELCOME);
  b.send(env(MSG.HELLO, 1, { name: "b" }));
  await nextMessage(b, (m) => m.type === MSG.WELCOME);

  a.send(env(MSG.JOIN, 2, {}, "lobby"));
  await nextMessage(a, (m) => m.type === MSG.WELCOME && m.room === "lobby");
  b.send(env(MSG.JOIN, 2, {}, "lobby"));
  await nextMessage(b, (m) => m.type === MSG.WELCOME && m.room === "lobby");

  // Position b near origin so it can receive a's AOI-filtered state.
  b.send(env(MSG.STATE, 3, { x: 0, z: 0, yaw: 0 }, "lobby"));
  // a sends state near b
  const got = nextMessage(b, (m) => m.type === MSG.STATE && m.payload?.from);
  a.send(env(MSG.STATE, 3, { x: 1, z: 1, yaw: 0.5 }, "lobby"));
  const msg = await got;
  assert.equal(msg.type, MSG.STATE);
  assert.equal(typeof msg.payload.from, "string");
  assert.equal(msg.room, "lobby");

  a.close();
  b.close();
});
