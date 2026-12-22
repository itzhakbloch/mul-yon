import test from "node:test";
import assert from "node:assert/strict";

import { createWsClient, WS_STATE } from "../public/src/net/ws-client.js";
import { decodeEnvelope, encodeEnvelope, MSG, PROTOCOL_VERSION } from "../public/src/net/protocol.js";

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  constructor(url) {
    this.url = url;
    this.readyState = FakeSocket.CONNECTING;
    this.sent = [];
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    FakeSocket.instances.push(this);
  }
  send(text) {
    if (this.readyState !== FakeSocket.OPEN) throw new Error("not open");
    this.sent.push(text);
  }
  close() {
    if (this.readyState === FakeSocket.CLOSED) return;
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({ code: 1000, reason: "client" });
  }
  serverOpen() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.({});
  }
  serverMessage(obj) {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
  serverClose(code = 1006, reason = "drop") {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.({ code, reason });
  }
}
FakeSocket.instances = [];

function makeHarness(opts = {}) {
  FakeSocket.instances = [];
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const setTimer = (fn, ms) => { const id = nextId++; timers.set(id, { fn, ms, at: now + ms }); return id; };
  const clearTimer = (id) => { timers.delete(id); };
  const runDue = () => {
    // Run timers whose time has come (deterministic order by id).
    let ran = true;
    while (ran) {
      ran = false;
      const due = [...timers.entries()].filter(([, t]) => t.at <= now).sort((a, b) => a[0] - b[0]);
      if (due.length === 0) break;
      const [id, t] = due[0];
      timers.delete(id);
      t.fn();
      ran = true;
    }
  };
  const advance = (ms) => { now += ms; runDue(); };
  const states = [];
  const errors = [];
  const messages = [];
  const client = createWsClient({
    enabled: true,
    url: "ws://127.0.0.1:9999/test",
    WebSocketImpl: FakeSocket,
    now: () => now,
    setTimer,
    clearTimer,
    random: () => 0, // deterministic jitter
    heartbeatMs: 1000,
    staleMs: 3000,
    reconnectBaseMs: 100,
    reconnectMaxMs: 1000,
    reconnectJitter: 0.2,
    maxQueueSize: 2,
    queueOverflow: "drop-oldest",
    onStateChange: (s, d) => states.push({ s, d }),
    onError: (e) => errors.push(e),
    onMessage: (m) => messages.push(m),
    ...opts,
  });
  return { client, states, errors, messages, advance, timers, get now() { return now; }, set now(v) { now = v; } };
}

test("ws-client connects, sends, receives, and closes cleanly", () => {
  const h = makeHarness();
  assert.equal(h.client.getState(), WS_STATE.IDLE);
  h.client.connect();
  assert.equal(h.client.getState(), WS_STATE.CONNECTING);
  const sock = FakeSocket.instances[0];
  sock.serverOpen();
  assert.equal(h.client.getState(), WS_STATE.OPEN);

  const res = h.client.send(MSG.STATE, { x: 1, z: 2 }, "r1");
  assert.equal(res.ok, true);
  assert.equal(res.queued, false);
  assert.equal(sock.sent.length, 1);
  const decoded = decodeEnvelope(sock.sent[0]);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.value.type, MSG.STATE);
  assert.equal(decoded.value.room, "r1");

  sock.serverMessage({ v: PROTOCOL_VERSION, type: MSG.WELCOME, seq: 99, ts: 1, payload: { ok: true } });
  assert.equal(h.messages.length, 1);
  assert.equal(h.messages[0].type, MSG.WELCOME);

  h.client.close();
  assert.equal(h.client.getState(), WS_STATE.CLOSED);
});

test("ws-client queues while offline and flushes on open (drop-oldest)", () => {
  const h = makeHarness();
  h.client.connect();
  // not open yet: queue
  const r1 = h.client.send(MSG.STATE, { n: 1 });
  const r2 = h.client.send(MSG.STATE, { n: 2 });
  const r3 = h.client.send(MSG.STATE, { n: 3 }); // overflow, drops oldest
  assert.equal(r1.queued, true);
  assert.equal(r2.queued, true);
  assert.equal(r3.queued, true);
  assert.equal(h.client.getQueueSize(), 2);

  const sock = FakeSocket.instances[0];
  sock.serverOpen();
  assert.equal(h.client.getQueueSize(), 0);
  assert.equal(sock.sent.length, 2);
  const sentNs = sock.sent.map((t) => JSON.parse(t).payload.n);
  assert.deepEqual(sentNs, [2, 3]);
});

test("ws-client reconnects with exponential backoff and jitter (deterministic)", () => {
  const h = makeHarness();
  h.client.connect();
  const s1 = FakeSocket.instances[0];
  s1.serverOpen();
  assert.equal(h.client.getState(), WS_STATE.OPEN);
  s1.serverClose(1006, "drop");
  // Should schedule reconnect (attempt 1, base 100, jitter 0 => 100ms)
  assert.equal(h.client.getState(), WS_STATE.RECONNECTING);
  assert.equal(FakeSocket.instances.length, 1);
  h.advance(99);
  assert.equal(FakeSocket.instances.length, 1);
  h.advance(1);
  assert.equal(FakeSocket.instances.length, 2);
  assert.equal(h.client.getState(), WS_STATE.RECONNECTING); // connecting/reconnecting until open
  const s2 = FakeSocket.instances[1];
  s2.serverClose(1006, "drop-again");
  // attempt 2 => 200ms
  h.advance(199);
  assert.equal(FakeSocket.instances.length, 2);
  h.advance(1);
  assert.equal(FakeSocket.instances.length, 3);
});

test("ws-client heartbeat timeout triggers reconnect", () => {
  const h = makeHarness();
  h.client.connect();
  const s1 = FakeSocket.instances[0];
  s1.serverOpen();
  assert.equal(h.client.getState(), WS_STATE.OPEN);
  // Advance past heartbeat+stale without pong: heartbeat sends ping at 1000, stale at 3000.
  h.advance(1000); // heartbeat ping
  const pings = s1.sent.map((t) => JSON.parse(t)).filter((m) => m.type === MSG.PING);
  assert.equal(pings.length, 1);
  h.advance(2000); // stale timer fires (3000ms since last pong at connect)
  assert.equal(h.client.getState(), WS_STATE.RECONNECTING);
  assert.ok(h.errors.some((e) => e.code === "ERR_STALE_CONNECTION"));
});

test("ws-client is safe when disabled or URL missing, and dispose is idempotent", () => {
  const disabled = makeHarness({ enabled: false });
  const r = disabled.client.connect();
  assert.equal(r.ok, false);
  assert.equal(disabled.client.getState(), WS_STATE.IDLE);
  assert.equal(FakeSocket.instances.length, 0);

  FakeSocket.instances = [];
  const noUrl = makeHarness({ url: "" });
  const r2 = noUrl.client.connect();
  assert.equal(r2.ok, false);
  assert.equal(noUrl.client.getState(), WS_STATE.IDLE);

  // idempotent dispose
  const h = makeHarness();
  h.client.connect();
  FakeSocket.instances[0].serverOpen();
  h.client.dispose();
  h.client.dispose();
  assert.equal(h.client.getState(), WS_STATE.CLOSED);
  assert.equal(h.client.isDisposed(), true);
  const after = h.client.send(MSG.STATE, { x: 1 });
  assert.equal(after.ok, false);
});
