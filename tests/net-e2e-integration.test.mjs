import test from "node:test";
import assert from "node:assert/strict";

import { startRelayServer } from "../tools/net-dev/relay-server.mjs";
import { createWorldSync } from "../public/src/net/world-sync.js";
import { MSG, PROTOCOL_VERSION, encodeEnvelope } from "../public/src/net/protocol.js";
import { runSmokeLoad } from "../tools/net-dev/smoke-load.mjs";

async function loadWs() {
  const mod = await import("ws");
  return { WebSocket: mod.WebSocket ?? mod.default, WebSocketServer: mod.WebSocketServer ?? mod.default?.WebSocketServer };
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function waitFor(predicate, timeoutMs = 2000, stepMs = 10) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (predicate()) return true;
    await sleep(stepMs);
  }
  return predicate();
}

function closeSocket(ws) {
  return new Promise((resolve) => {
    if (!ws) return resolve();
    if (ws.readyState === ws.CLOSED) return resolve();
    ws.once("close", () => resolve());
    ws.once("error", () => resolve());
    try { ws.close(); } catch { resolve(); }
  });
}

test("e2e: 3 real ws+world-sync clients sync by AOI, interpolate, and evict ghosts on disconnect", async (t) => {
  let ws;
  try { ws = await loadWs(); } catch { t.skip("ws package not installed"); return; }
  const { WebSocket } = ws;

  const server = await startRelayServer({
    host: "127.0.0.1",
    port: 0,
    aoiRadius: 20,
    rateLimitCapacity: 200,
    rateLimitRefillPerSec: 200,
    staleMs: 5000,
  });

  function openRaw() {
    const socket = new WebSocket(server.url);
    return new Promise((resolve, reject) => {
      socket.once("open", () => resolve(socket));
      socket.once("error", reject);
    });
  }
  function nextMsg(socket, pred, timeoutMs = 2000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { socket.off("message", onMsg); reject(new Error("timeout")); }, timeoutMs);
      function onMsg(data) {
        const msg = JSON.parse(data.toString());
        if (!pred || pred(msg)) { clearTimeout(timer); socket.off("message", onMsg); resolve(msg); }
      }
      socket.on("message", onMsg);
    });
  }

  const aWs = await openRaw();
  const bWs = await openRaw();
  const cWs = await openRaw();
  t.after(async () => {
    await closeSocket(cWs);
    await closeSocket(bWs);
    await closeSocket(aWs);
    await server.close();
  });

  const send = (socket, type, seq, payload, room = "room1") => {
    socket.send(encodeEnvelope({ v: PROTOCOL_VERSION, type, seq, ts: Date.now(), room, payload }));
  };

  // Join all.
  send(aWs, MSG.JOIN, 1, {}, "room1");
  send(bWs, MSG.JOIN, 1, {}, "room1");
  send(cWs, MSG.JOIN, 1, {}, "room1");
  await nextMsg(aWs, (m) => m.type === MSG.WELCOME);
  await nextMsg(bWs, (m) => m.type === MSG.WELCOME);
  await nextMsg(cWs, (m) => m.type === MSG.WELCOME);

  const seenCFromA = [];
  const exitsB = [];
  const entersB = [];
  const syncB = createWorldSync({ enabled: true, now: () => Date.now(), renderDelayMs: 30, entityStaleMs: 500, sendHz: 20, keyframeMs: 100, onEntityExit: (id, reason) => exitsB.push({ id, reason }), onEntityEnter: (id) => entersB.push(id) });
  const syncC = createWorldSync({ enabled: true, now: () => Date.now(), renderDelayMs: 30, entityStaleMs: 500, sendHz: 20, keyframeMs: 100 });

  bWs.on("message", (data) => { syncB.handleMessage(JSON.parse(data.toString())); });
  cWs.on("message", (data) => {
    const msg = JSON.parse(data.toString());
    if ((msg.type === MSG.STATE || msg.type === MSG.SNAPSHOT) && msg.payload?.from) {
      seenCFromA.push(msg.payload.from);
    }
    syncC.handleMessage(msg);
  });

  // A and B near each other, C far away.
  send(bWs, MSG.STATE, 2, { x: 0, y: 0, z: 0, yaw: 0 }, "room1"); // place B
  send(cWs, MSG.STATE, 2, { x: 1000, y: 0, z: 1000, yaw: 0 }, "room1"); // place C far
  await waitFor(() => true, 0); // yield once

  // A sends near B (two snapshots with distinct timestamps).
  send(aWs, MSG.STATE, 2, { x: 1, y: 0, z: 1, yaw: 0 }, "room1");
  await waitFor(() => entersB.length >= 1, 2000);
  send(aWs, MSG.STATE, 3, { x: 2, y: 0, z: 1, yaw: 0.1 }, "room1");

  // B should have seen A and have a remote entity.
  const sawA = await waitFor(() => entersB.length >= 1 && syncB.getStats().remoteCount >= 1, 2000);
  assert.equal(sawA, true, "B should observe A after nearby state updates");
  assert.equal(syncB.getStats().remoteCount >= 1, true);

  // C should receive zero state updates from A (A is far from C).
  // B has already observed A, so any same-tick delivery to C would have arrived too.
  const aId = entersB[0];
  const fromASeenByC = seenCFromA.filter((id) => id === aId);
  assert.deepEqual(fromASeenByC, []);

  // Interpolation sample on B for A should produce a valid position.
  const sampleOut = { ok: false, id: "", x: 0, y: 0, z: 0, yaw: 0, seq: 0, ts: 0, teleported: false, extrapolated: false, stale: false };
  let sampled = false;
  syncB.sampleRemoteEntities(Date.now(), (id, o) => {
    if (id === aId) {
      sampled = true;
      assert.equal(o.ok, true);
      assert.equal(Number.isFinite(o.x), true);
      assert.equal(Number.isFinite(o.y), true);
      assert.equal(Number.isFinite(o.z), true);
    }
  }, sampleOut);
  assert.equal(sampled, true);

  // Disconnect A -> B should evict A promptly (server sends leave notification on disconnect).
  await closeSocket(aWs);
  const evicted = await waitFor(() => {
    syncB.tick(Date.now());
    return exitsB.some((e) => e.id === aId && (e.reason === "leave" || e.reason === "stale"))
      && syncB.getStats().remoteCount === 0;
  }, 3000);
  assert.equal(evicted, true, "B should evict A after disconnect");
  assert.ok(exitsB.some((e) => e.id === aId && (e.reason === "leave" || e.reason === "stale")));
  assert.equal(syncB.getStats().remoteCount, 0);
});

test("e2e: relay rejects disallowed origin and enforces rate limit without crashing", async (t) => {
  let ws;
  try { ws = await loadWs(); } catch { t.skip("ws package not installed"); return; }
  const { WebSocket } = ws;

  const server = await startRelayServer({
    host: "127.0.0.1",
    port: 0,
    allowedOrigins: ["http://allowed.test"],
    rateLimitCapacity: 2,
    rateLimitRefillPerSec: 0,
  });
  t.after(async () => { await server.close(); });

  // Disallowed origin.
  const bad = new WebSocket(server.url, { headers: { origin: "http://evil.test" } });
  const badCode = await new Promise((resolve) => {
    bad.once("close", (code) => resolve(code));
    bad.once("error", () => {});
  });
  assert.equal(badCode, 1008);

  // Allowed origin but over rate limit.
  const ok = new WebSocket(server.url, { headers: { origin: "http://allowed.test" } });
  await new Promise((resolve, reject) => { ok.once("open", resolve); ok.once("error", reject); });
  t.after(async () => { await closeSocket(ok); });
  const errors = [];
  ok.on("message", (data) => { const msg = JSON.parse(data.toString()); if (msg.type === MSG.ERROR) errors.push(msg.payload.code); });

  // Send 4 messages quickly; capacity is 2 so some should be rate-limited.
  for (let i = 1; i <= 4; i += 1) {
    ok.send(encodeEnvelope({ v: PROTOCOL_VERSION, type: MSG.HELLO, seq: i, ts: Date.now(), payload: { i } }));
  }
  const rateLimited = await waitFor(() => errors.includes("ERR_RATE_LIMITED"), 2000);
  assert.equal(rateLimited, true, "server should emit ERR_RATE_LIMITED when over capacity");
  // Server still alive and serving the connected client.
  const stats = server.getStats();
  assert.equal(Number.isFinite(stats.clients), true);
  assert.equal(stats.clients, 1);
});

test("e2e: smoke-load sanity (clean shutdown, AOI reduction <= naive)", async (t) => {
  let ws;
  try { ws = await loadWs(); } catch { t.skip("ws package not installed"); return; }
  const result = await runSmokeLoad({ clients: 6, durationMs: 500, tickHz: 15, worldRadius: 120, aoiRadius: 30 });
  assert.equal(result.ok, true);
  assert.equal(result.lingeringSockets, 0);
  assert.ok(result.sentStates > 0);
  assert.ok(result.delivered <= result.naiveBroadcast);
  assert.equal(Number.isFinite(result.aoiReductionPct), true);
  assert.ok(result.aoiReductionPct >= 0 && result.aoiReductionPct <= 100);
  assert.equal(Number.isFinite(result.p50Ms), true);
  assert.equal(Number.isFinite(result.p95Ms), true);
  assert.ok(result.p50Ms >= 0 && result.p50Ms <= 5000);
  assert.ok(result.p95Ms >= result.p50Ms && result.p95Ms <= 5000);
});
