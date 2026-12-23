import test from "node:test";
import assert from "node:assert/strict";

import { createWsClient, WS_STATE } from "../public/src/net/ws-client.js";
import { decodeEnvelope, MSG, PROTOCOL_VERSION } from "../public/src/net/protocol.js";
import { createSpatialAoi } from "../public/src/net/spatial-aoi.js";
import { createSnapshotBuffer } from "../public/src/net/snapshot-buffer.js";
import { startRelayServer } from "../tools/net-dev/relay-server.mjs";

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  constructor(url) {
    this.url = url;
    this.readyState = FakeSocket.CONNECTING;
    this.sent = [];
    this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
    FakeSocket.instances.push(this);
  }
  send(text) { if (this.readyState !== FakeSocket.OPEN) throw new Error("not open"); this.sent.push(text); }
  close() { if (this.readyState === FakeSocket.CLOSED) return; this.readyState = FakeSocket.CLOSED; this.onclose?.({ code: 1000, reason: "client" }); }
  serverOpen() { this.readyState = FakeSocket.OPEN; this.onopen?.({}); }
  serverClose(code = 1006, reason = "drop") { this.readyState = FakeSocket.CLOSED; this.onclose?.({ code, reason }); }
}
FakeSocket.instances = [];

function makeHarness(opts = {}) {
  FakeSocket.instances = [];
  let now = 0; let nextId = 1; const timers = new Map();
  const setTimer = (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms, at: now + ms }); return id; };
  const clearTimer = (id) => { timers.delete(id); };
  const runDue = () => {
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[0] - b[0]);
      if (due.length === 0) break;
      const [id, t] = due[0];
      timers.delete(id);
      t.fn();
    }
  };
  const advance = (ms) => { now += ms; runDue(); };
  const client = createWsClient({
    enabled: true,
    url: "ws://127.0.0.1:9999/test",
    WebSocketImpl: FakeSocket,
    now: () => now,
    setTimer,
    clearTimer,
    random: () => 0,
    heartbeatMs: 10000,
    staleMs: 30000,
    reconnectBaseMs: 100,
    reconnectMaxMs: 1000,
    reconnectJitter: 0,
    ...opts,
  });
  return { client, advance, timers, get socketCount() { return FakeSocket.instances.length; }, lastSocket() { return FakeSocket.instances.at(-1); } };
}

test("regression: ws-client manual connect during pending reconnect does not create double socket", () => {
  const h = makeHarness();
  h.client.connect();
  const s1 = h.lastSocket();
  s1.serverOpen();
  assert.equal(h.client.getState(), WS_STATE.OPEN);

  // Drop connection -> schedules reconnect (timer pending).
  s1.serverClose(1006, "drop");
  assert.equal(h.client.getState(), WS_STATE.RECONNECTING);
  assert.equal(h.timers.size > 0, true);

  // Manual connect() while reconnect timer is pending should cancel timer and create only one new socket.
  h.client.connect();
  assert.equal(h.socketCount, 2);
  const s2 = h.lastSocket();
  assert.notEqual(s2, s1);

  // Advance past the old reconnect delay; no third socket should be created.
  h.advance(1000);
  assert.equal(h.socketCount, 2);

  s2.serverOpen();
  assert.equal(h.client.getState(), WS_STATE.OPEN);
});

test("regression: spatial-aoi maxNear demotion does not emit no-op updated delta", () => {
  const aoi = createSpatialAoi({ cellSize: 10, defaultRadius: 10, hysteresis: 0 });
  aoi.upsert("obs", 0, 0);
  aoi.upsert("n1", 1, 0);   // nearest
  aoi.upsert("m1", 15, 0);  // mid

  // First tick: m1 enters as mid.
  const t1 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30, maxNear: 1 });
  assert.equal(t1.entered.find((e) => e.id === "m1")?.tier, "mid");

  // Move m1 into near range, but maxNear=1 means n1 keeps near and m1 would be demoted back to mid.
  aoi.upsert("m1", 5, 0);
  const t2 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30, maxNear: 1 });
  // No-op update (mid->mid) must not be emitted.
  const m1Updates = t2.updated.filter((u) => u.id === "m1");
  assert.deepEqual(m1Updates, []);
  const m1Entered = t2.entered.filter((u) => u.id === "m1");
  assert.deepEqual(m1Entered, []);
});

test("regression: snapshot-buffer rejects -0 seq/ts", () => {
  const buf = createSnapshotBuffer({ interpolationDelayMs: 0 });
  const badTs = buf.pushSnapshot("e1", { seq: 1, ts: -0, x: 0, y: 0, z: 0, yaw: 0 });
  assert.equal(badTs.ok, false);
  const badSeq = buf.pushSnapshot("e1", { seq: -0, ts: 1, x: 0, y: 0, z: 0, yaw: 0 });
  assert.equal(badSeq.ok, false);
  assert.equal(buf.getEntityCount(), 0);
});

test("regression: relay-server close handles active clients cleanly", async (t) => {
  let wsMod;
  try { wsMod = await import("ws"); } catch { t.skip("ws package not installed"); return; }
  const WebSocket = wsMod.WebSocket ?? wsMod.default;
  const server = await startRelayServer({ host: "127.0.0.1", port: 0, rateLimitCapacity: 10, rateLimitRefillPerSec: 10 });
  const ws = new WebSocket(server.url);
  await new Promise((resolve, reject) => { ws.once("open", resolve); ws.once("error", reject); });

  const closed = new Promise((resolve) => {
    ws.once("close", () => resolve(true));
    ws.once("error", () => resolve(false));
  });

  await server.close();
  assert.equal(server.getStats().clients, 0);

  // Ensure the client socket is not left dangling after server close.
  if (ws.readyState !== WebSocket.CLOSED) {
    ws.close();
  }
  await closed;
});