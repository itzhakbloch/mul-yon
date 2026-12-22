import test from "node:test";
import assert from "node:assert/strict";

import { createRoomCore } from "../public/src/net/room-core.js";
import { createWorldSync } from "../public/src/net/world-sync.js";
import { MSG, PROTOCOL_VERSION, decodeEnvelope, encodeEnvelope, validateEnvelope } from "../public/src/net/protocol.js";
import { createFaultTransport, createMulberry32 } from "../tools/net-dev/fault-transport.mjs";
import { runSmokeLoad } from "../tools/net-dev/smoke-load.mjs";

function env(type, seq, payload = {}, room) {
  return encodeEnvelope({ v: PROTOCOL_VERSION, type, seq, ts: 1000 + seq, ...(room ? { room } : {}), payload });
}

function makeMsg(type, seq, ts, payload = {}, room) {
  return { v: PROTOCOL_VERSION, type, seq, ts, ...(room ? { room } : {}), payload };
}

test("fault-transport + world-sync: impaired mobile link keeps clock bounded and samples finite", async (t) => {
  const delivered = [];
  const transport = createFaultTransport({
    seed: 42,
    baseLatencyMs: 120,
    jitterMs: 40,
    dropRate: 0.10,
    reorderRate: 0.10,
    duplicateRate: 0.05,
    disconnectBurst: { chance: 0.01, count: 2 },
    deliver: (msg) => delivered.push(msg),
  });
  t.after(() => transport.dispose());

  let now = 1000;
  const enters = [];
  const exits = [];
  const sync = createWorldSync({
    enabled: true,
    now: () => now,
    entityStaleMs: 4000,
    renderDelayMs: 100,
    maxClockSamples: 9,
    maxClockSlewMs: 50,
    onEntityEnter: (id) => enters.push(id),
    onEntityExit: (id, reason) => exits.push({ id, reason }),
  });

  // Impaired RTT clock samples (jittered). Target offset is +30ms.
  const rand = createMulberry32(99);
  for (let i = 0; i < 60; i += 1) {
    now += 100;
    const jitter = (rand() * 2 - 1) * 40; // +/-40ms
    const rtt = Math.max(1, 120 + jitter);
    const serverTs = now + 30 + (rand() * 2 - 1) * 5; // around +30ms offset
    const tClientSent = now - rtt;
    const tClientRecv = now;
    sync.ingestClockSample(tClientSent, serverTs, tClientRecv);
    assert.ok(Number.isFinite(sync.getClockOffsetMs()));
    assert.ok(Math.abs(sync.getClockOffsetMs()) < 5000, `clock offset runaway: ${sync.getClockOffsetMs()}`);
    assert.ok(Number.isFinite(sync.getRttMs()));
    assert.ok(sync.getRttMs() >= 0);
  }
  assert.ok(Math.abs(sync.getClockOffsetMs() - 30) < 80, `offset should converge near target, got ${sync.getClockOffsetMs()}`);

  // Feed reordered/duplicated/stale snapshots through fault transport.
  let seq = 0;
  for (let i = 0; i < 120; i += 1) {
    now += 33;
    seq += 1;
    const msg = makeMsg(MSG.STATE, seq, now + 30, { from: "remote-a", x: i * 0.1, y: 0, z: 2, yaw: 0.1 * i, flags: 0 });
    transport.send(msg);
    // Occasionally inject an old duplicate/reordered snapshot.
    if (i % 10 === 0 && i > 5) {
      const old = makeMsg(MSG.STATE, Math.max(1, seq - 3), now - 500, { from: "remote-a", x: -999, y: 0, z: -999, yaw: 3.14, flags: 0 });
      transport.send(old);
    }
    // Occasionally duplicate latest.
    if (i % 15 === 0) transport.send(msg);
  }

  // Deliver all pending (including out-of-order due delays).
  transport.flush();
  assert.ok(delivered.length > 0);

  // Apply delivered messages to sync (as if they arrived).
  for (const msg of delivered) {
    assert.doesNotThrow(() => sync.handleMessage(msg));
  }

  // Sample positions: must be finite and should not snap to old injected (-999) values.
  const out = { ok: false, id: "", x: 0, y: 0, z: 0, yaw: 0, seq: 0, ts: 0, teleported: false, extrapolated: false, stale: false };
  const renderTs = now;
  let sampled = 0;
  for (let i = 0; i < 10; i += 1) {
    const count = sync.sampleRemoteEntities(renderTs + i * 16, (_id, s) => {
      sampled += 1;
      for (const key of ["x", "y", "z", "yaw", "seq", "ts"]) {
        assert.equal(Number.isFinite(s[key]), true, `${key} must be finite`);
      }
      assert.ok(Math.abs(s.x - (-999)) > 1, "stale/reordered snapshot must not snap to old position");
      assert.ok(Math.abs(s.z - (-999)) > 1, "stale/reordered snapshot must not snap to old position");
    }, out);
    assert.ok(count >= 0);
  }
  assert.ok(sampled > 0, "should sample remote entity at least once");
  assert.ok(enters.includes("remote-a"));
  assert.equal(exits.filter((e) => e.id === "remote-a" && e.reason === "leave").length, 0);

  const stats = sync.getStats();
  assert.equal(Number.isFinite(stats.clockOffsetMs), true);
  assert.equal(Number.isFinite(stats.rttMs), true);
  assert.ok(stats.receivedSnapshots > 0);

  sync.dispose();
  transport.dispose();
  const tStats = transport.getStats();
  assert.equal(tStats.pending, 0);
  assert.equal(tStats.closed, true);
});

test("AOI walk-out / walk-back cycle removes ghost immediately and re-enters cleanly", () => {
  const sent = [];
  let t = 0;
  const core = createRoomCore({
    now: () => t,
    aoiRadius: 10,
    aoiHysteresis: 0,
    rateLimitCapacity: 500,
    rateLimitRefillPerSec: 500,
    onSend: (clientId, text) => sent.push({ clientId, msg: JSON.parse(text) }),
  });

  core.addClient("a");
  core.addClient("b");
  core.handleMessage("a", env(MSG.JOIN, 1, {}, "r"));
  core.handleMessage("b", env(MSG.JOIN, 1, {}, "r"));

  // Both in AOI range.
  sent.length = 0;
  core.handleMessage("b", env(MSG.STATE, 2, { x: 0, y: 0, z: 0, yaw: 0 }, "r"));
  core.handleMessage("a", env(MSG.STATE, 2, { x: 1, y: 0, z: 1, yaw: 0 }, "r"));
  const gotState = sent.some((s) => s.clientId === "b" && s.msg.type === MSG.STATE && s.msg.payload?.from === "a");
  assert.equal(gotState, true, "B should receive A state while in AOI");

  // A walks out of B's AOI radius.
  sent.length = 0;
  core.handleMessage("a", env(MSG.STATE, 3, { x: 100, y: 0, z: 100, yaw: 0 }, "r"));
  const leaveForB = sent.find((s) => s.clientId === "b" && s.msg.type === MSG.LEAVE && s.msg.payload?.id === "a");
  const leaveForA = sent.find((s) => s.clientId === "a" && s.msg.type === MSG.LEAVE && s.msg.payload?.id === "b");
  assert.ok(leaveForB, "B must be notified immediately when A leaves AOI (no stale timeout)");
  assert.equal(leaveForB.msg.payload.reason, "aoi");
  assert.ok(leaveForA, "A must also be notified symmetrically");

  // B should not receive A's out-of-range state as a normal state fanout.
  const stateToB = sent.find((s) => s.clientId === "b" && s.msg.type === MSG.STATE && s.msg.payload?.from === "a");
  assert.equal(stateToB, undefined);

  // A walks back in.
  sent.length = 0;
  core.handleMessage("a", env(MSG.STATE, 4, { x: 2, y: 0, z: 2, yaw: 1 }, "r"));
  const reentered = sent.find((s) => s.clientId === "b" && s.msg.type === MSG.STATE && s.msg.payload?.from === "a");
  assert.ok(reentered, "B should receive A state again after re-enter");
  assert.equal(reentered.msg.payload.x, 2);
  assert.equal(reentered.msg.payload.z, 2);
});

test("AOI walk-out / walk-back with world-sync: no ghost/stuck entity", () => {
  // Wire two world-sync instances through a room-core.
  const sendsA = [];
  const sendsB = [];
  let t = 1000;
  const core = createRoomCore({
    now: () => t,
    aoiRadius: 10,
    aoiHysteresis: 0,
    rateLimitCapacity: 1000,
    rateLimitRefillPerSec: 1000,
    onSend: (clientId, text) => {
      const msg = JSON.parse(text);
      if (clientId === "a") sendsA.push(msg);
      if (clientId === "b") sendsB.push(msg);
    },
  });
  core.addClient("a");
  core.addClient("b");
  core.handleMessage("a", env(MSG.JOIN, 1, {}, "room"));
  core.handleMessage("b", env(MSG.JOIN, 1, {}, "room"));

  let nowA = 1000;
  let nowB = 1000;
  const a = createWorldSync({ enabled: true, now: () => nowA, room: "room", entityStaleMs: 4000, renderDelayMs: 0, sendHz: 1000, keyframeMs: 0, posEpsilon: 0, yawEpsilon: 0,
    sendFn: (type, payload, room) => core.handleMessage("a", encodeEnvelope({ v: PROTOCOL_VERSION, type, seq: nextSeq("a"), ts: nowA, ...(room ? { room } : {}), payload })) });
  const b = createWorldSync({ enabled: true, now: () => nowB, room: "room", entityStaleMs: 4000, renderDelayMs: 0, sendHz: 1000, keyframeMs: 0, posEpsilon: 0, yawEpsilon: 0,
    sendFn: (type, payload, room) => core.handleMessage("b", encodeEnvelope({ v: PROTOCOL_VERSION, type, seq: nextSeq("b"), ts: nowB, ...(room ? { room } : {}), payload })) });

  const seqs = { a: 10, b: 10 };
  function nextSeq(id) { seqs[id] += 1; return seqs[id]; }

  // a near b
  nowA = nowB = t = 1100;
  a.setLocalState(0, 0, 0, 0, 0);
  a.tick(nowA);
  for (const msg of sendsB.splice(0)) b.handleMessage(msg);
  sendsA.length = 0;

  // b moves/ticks so b is known too
  nowA = nowB = t = 1200;
  b.setLocalState(1, 0, 1, 0, 0);
  b.tick(nowB);
  for (const msg of sendsA.splice(0)) a.handleMessage(msg);
  sendsB.length = 0;

  // a moves again in range
  nowA = nowB = t = 1300;
  a.setLocalState(2, 0, 2, 0.1, 0);
  a.tick(nowA);
  for (const msg of sendsB.splice(0)) b.handleMessage(msg);
  sendsA.length = 0;

  const out = { ok: false, id: "", x: 0, y: 0, z: 0, yaw: 0, seq: 0, ts: 0, teleported: false, extrapolated: false, stale: false };
  const seenBefore = b.sampleRemoteEntities(nowB, null, out);
  assert.ok(seenBefore >= 1, "B should see A while in range");
  assert.ok(out.ok);

  // a walks out of AOI
  sendsA.length = 0; sendsB.length = 0;
  nowA = nowB = t = 1400;
  a.setLocalState(100, 0, 100, 0.2, 0);
  a.tick(nowA);
  for (const msg of sendsB.splice(0)) b.handleMessage(msg);
  sendsA.length = 0;

  // B should have removed A immediately (no stale wait)
  const seenAfterExit = b.sampleRemoteEntities(nowB, null, out);
  assert.equal(seenAfterExit, 0, "B must remove A immediately on AOI exit");

  // A walks back in with fresh state
  sendsA.length = 0; sendsB.length = 0;
  nowA = nowB = t = 1500;
  a.setLocalState(2, 0, 2, 0.3, 0);
  a.tick(nowA);
  for (const msg of sendsB.splice(0)) b.handleMessage(msg);
  sendsA.length = 0;

  const seenAfterReenter = b.sampleRemoteEntities(nowB, null, out);
  assert.ok(seenAfterReenter >= 1, "B should re-enter A cleanly");
  assert.ok(out.ok);
  assert.equal(out.x, 2);
  assert.equal(out.z, 2);

  a.dispose();
  b.dispose();
});

test("deterministic protocol/room fuzz: hostile inputs never throw or pollute prototypes", () => {
  const rand = createMulberry32(0xC0FFEE);
  const room = createRoomCore({
    now: () => 1000,
    rateLimitCapacity: 10000,
    rateLimitRefillPerSec: 10000,
    aoiRadius: 10,
  });
  room.addClient("fuzz");
  room.handleMessage("fuzz", env(MSG.JOIN, 1, {}, "fuzz-room"));

  const beforeKeys = Object.getOwnPropertyNames(Object.prototype).sort();
  const beforeArrayKeys = Object.getOwnPropertyNames(Array.prototype).sort();

  const badStrings = [
    "",
    "{",
    "{\"v\":1",
    "null",
    "[]",
    "\"hi\"",
    "\u0000\u0001",
    "{\"v\":1,\"type\":\"state\",\"seq\":2,\"ts\":1002,\"payload\":{\"x\":1}}",
    "A".repeat(20000),
    "{\"v\":2,\"type\":\"state\",\"seq\":2,\"ts\":1,\"payload\":{}}",
    "{\"__proto__\":{\"polluted\":true},\"v\":1,\"type\":\"ping\",\"seq\":2,\"ts\":1,\"payload\":{}}",
    "{\"v\":1,\"type\":\"ping\",\"seq\":2,\"ts\":1,\"payload\":{\"__proto__\":{\"x\":1}}}",
    "{\"v\":1,\"type\":\"state\",\"seq\":2,\"ts\":1,\"payload\":{\"x\":NaN,\"y\":0,\"z\":0,\"yaw\":0}}",
  ];

  for (const s of badStrings) {
    assert.doesNotThrow(() => decodeEnvelope(s));
    assert.doesNotThrow(() => room.handleMessage("fuzz", s));
  }

  // Seeded random mutations.
  for (let i = 0; i < 500; i += 1) {
    const seq = 2 + i;
    const pick = Math.floor(rand() * 8);
    let raw;
    if (pick === 0) {
      raw = "{" + "\"x\":".repeat(1 + Math.floor(rand() * 4)) + "1";
    } else if (pick === 1) {
      raw = JSON.stringify({ v: 1, type: "state", seq, ts: 1000 + i, room: "fuzz-room", payload: { x: "bad", y: 0, z: 0, yaw: 0 } });
    } else if (pick === 2) {
      raw = JSON.stringify({ v: 1, type: "ping", seq, ts: 1000 + i, payload: { t: "oops" } });
    } else if (pick === 3) {
      const deep = { a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } } };
      raw = JSON.stringify({ v: 1, type: "state", seq, ts: 1000 + i, room: "fuzz-room", payload: deep });
    } else if (pick === 4) {
      raw = JSON.stringify({ v: 1, type: "state", seq, ts: 1000 + i, room: "fuzz-room", payload: { x: 0, y: 0, z: 0, yaw: 0, name: "x".repeat(5000) } });
    } else if (pick === 5) {
      raw = JSON.stringify({ v: 1, type: "state", seq, ts: 1000 + i, room: "fuzz-room", payload: { x: 1e308, y: -1e308, z: Infinity, yaw: -Infinity } });
    } else if (pick === 6) {
      raw = JSON.stringify({ v: 1, type: "join", seq, ts: 1000 + i, room: "bad room!", payload: {} });
    } else {
      raw = JSON.stringify({ v: 1, type: "state", seq, ts: 1000 + i, room: "fuzz-room", payload: { x: 0, y: 0, z: 0, yaw: -0 } });
    }

    assert.doesNotThrow(() => decodeEnvelope(raw));
    assert.doesNotThrow(() => room.handleMessage("fuzz", raw));
  }

  // Direct hostile object validation (bypass JSON.parse to include NaN/Infinity/-0/prototype keys).
  const hostile = [
    { v: 1, type: "ping", seq: 1, ts: 1, payload: { n: NaN } },
    { v: 1, type: "ping", seq: 1, ts: 1, payload: { n: Infinity } },
    { v: 1, type: "ping", seq: 1, ts: 1, payload: { n: -Infinity } },
    { v: 1, type: "ping", seq: 1, ts: 1, payload: { n: -0 } },
    { v: 1, type: "state", seq: 1, ts: 1, room: "fuzz-room", payload: { x: 0, y: 0, z: 0, yaw: 0, extra: Object.create(null) } },
  ];
  for (const value of hostile) {
    const res = validateEnvelope(value);
    // Should return a structured result, never throw.
    assert.equal(typeof res.ok, "boolean");
  }

  // Prototype pollution attempt via JSON parsing path.
  const protoPollution = '{"v":1,"type":"ping","seq":9000,"ts":1,"payload":{"__proto__":{"polluted":true}}}';
  const decoded = decodeEnvelope(protoPollution);
  assert.equal(decoded.ok, false);
  assert.equal({}.polluted, undefined);

  // Rapid room switching / malformed control flow.
  for (let i = 0; i < 50; i += 1) {
    const seq = 1000 + i;
    assert.doesNotThrow(() => room.handleMessage("fuzz", env(MSG.LEAVE, seq, {}, "fuzz-room")));
    assert.doesNotThrow(() => room.handleMessage("fuzz", env(MSG.JOIN, seq + 1000, {}, `r-${i % 3}`)));
    assert.doesNotThrow(() => room.handleMessage("fuzz", env(MSG.STATE, seq + 2000, { x: i, y: 0, z: i, yaw: 0 }, `r-${i % 3}`)));
  }

  // Unknown/missing client and bad join.
  assert.doesNotThrow(() => room.handleMessage("missing", env(MSG.PING, 1, { t: 1 })));
  assert.doesNotThrow(() => room.handleMessage("fuzz", env(MSG.JOIN, 5000, { room: "" }, "")));

  const afterKeys = Object.getOwnPropertyNames(Object.prototype).sort();
  const afterArrayKeys = Object.getOwnPropertyNames(Array.prototype).sort();
  assert.deepEqual(afterKeys, beforeKeys);
  assert.deepEqual(afterArrayKeys, beforeArrayKeys);
  assert.equal({}.polluted, undefined);
  assert.equal({}.pwn, undefined);
});

test("multi-room churn soak: 3 rounds across 2 rooms leave no ghosts", async (t) => {
  let wsMod;
  try {
    wsMod = await import("ws");
  } catch {
    t.skip("ws package not installed");
    return;
  }
  void wsMod;

  const result = await runSmokeLoad({
    clients: 10,
    durationMs: 250,
    tickHz: 15,
    rooms: 2,
    churn: 3,
    aoiRadius: 20,
    worldRadius: 60,
  });

  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.lingeringSockets, 0);
  assert.equal(result.crossRoomLeaks, 0);
  assert.equal(result.serverStatsAfterClose.clients, 0);
  assert.equal(result.serverStatsAfterClose.rooms, 0);
  assert.equal(result.serverStatsAfterClose.memberships, 0);
  assert.equal(result.rooms, 2);
  assert.equal(result.churnRounds, 3);
  assert.equal(result.totalClients, 30);

  // Emit a small metric line for the report.
  console.log(`[net-hardening] churn+rooms sample: ${JSON.stringify({
    totalClients: result.totalClients,
    rooms: result.rooms,
    churnRounds: result.churnRounds,
    sentStates: result.sentStates,
    delivered: result.delivered,
    p95Ms: result.p95Ms,
    rssDeltaBytes: result.rssDeltaBytes,
    ok: result.ok,
  })}`);
});
