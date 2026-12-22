import test from "node:test";
import assert from "node:assert/strict";

import { createRoomCore } from "../public/src/net/room-core.js";
import { createWsClient, WS_STATE } from "../public/src/net/ws-client.js";
import { decodeEnvelope, encodeEnvelope, MSG, PROTOCOL_VERSION } from "../public/src/net/protocol.js";

function env(type, seq, payload = {}, room) {
  return encodeEnvelope({ v: PROTOCOL_VERSION, type, seq, ts: 1000 + seq, ...(room ? { room } : {}), payload });
}

test("room-core caps outbound STATE fan-out to maxEntitiesPerTick (nearest-first, deterministic)", () => {
  const sent = [];
  const core = createRoomCore({
    now: () => 0,
    aoiRadius: 100,
    aoiHysteresis: 0,
    maxEntitiesPerTick: 5,
    rateLimitCapacity: 1000,
    rateLimitRefillPerSec: 1000,
    onSend: (clientId, text) => sent.push({ clientId, msg: JSON.parse(text) }),
  });

  core.addClient("sender");
  core.handleMessage("sender", env(MSG.JOIN, 1, {}, "room"));

  // 20 nearby clients, all in range.
  for (let i = 0; i < 20; i += 1) {
    const id = `c${String(i).padStart(2, "0")}`;
    core.addClient(id);
    core.handleMessage(id, env(MSG.JOIN, 1, {}, "room"));
    // Place them at increasing distances from origin.
    core.handleMessage(id, env(MSG.STATE, 2, { x: i, y: 0, z: 0, yaw: 0 }, "room"));
  }

  sent.length = 0;
  core.handleMessage("sender", env(MSG.STATE, 2, { x: 0, y: 0, z: 0, yaw: 0 }, "room"));

  const deliveries = sent.filter((s) => s.msg.type === MSG.STATE && s.msg.payload?.from === "sender");
  assert.equal(deliveries.length, 5);
  const targets = deliveries.map((s) => s.clientId);
  // Nearest-first deterministic ordering (c00 is at x=0, closest).
  assert.deepEqual(targets, ["c00", "c01", "c02", "c03", "c04"]);
});

test("ws-client ignores non-string frames safely without throwing", () => {
  const states = [];
  const errors = [];
  const messages = [];

  class FakeSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSED = 3;
    constructor() {
      this.readyState = FakeSocket.CONNECTING;
      this.sent = [];
      this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
      FakeSocket.instance = this;
    }
    send(text) { this.sent.push(text); }
    close() { this.readyState = FakeSocket.CLOSED; this.onclose?.({ code: 1000, reason: "client" }); }
    serverOpen() { this.readyState = FakeSocket.OPEN; this.onopen?.({}); }
    emit(data) { this.onmessage?.({ data }); }
  }

  const client = createWsClient({
    enabled: true,
    url: "ws://127.0.0.1:9999/test",
    WebSocketImpl: FakeSocket,
    now: () => 0,
    setTimer: () => 1,
    clearTimer: () => {},
    random: () => 0,
    onStateChange: (s, d) => states.push({ s, d }),
    onError: (e) => errors.push(e),
    onMessage: (m) => messages.push(m),
  });

  client.connect();
  const sock = FakeSocket.instance;
  sock.serverOpen();
  assert.equal(client.getState(), WS_STATE.OPEN);

  // Binary / non-string frames must be ignored safely.
  assert.doesNotThrow(() => sock.emit(new Uint8Array([1, 2, 3]).buffer));
  assert.doesNotThrow(() => sock.emit(new Uint8Array([1, 2, 3])));
  assert.doesNotThrow(() => sock.emit({ bad: true }));
  assert.doesNotThrow(() => sock.emit(null));
  assert.doesNotThrow(() => sock.emit(undefined));

  assert.equal(messages.length, 0);
  assert.ok(errors.length >= 5);
  assert.ok(errors.every((e) => e.code === "ERR_INVALID_FRAME"));
  assert.equal(typeof client.getIgnoredNonStringFrames(), "number");
  assert.equal(client.getIgnoredNonStringFrames(), 5);

  // Valid string message still works after ignored frames.
  sock.emit(JSON.stringify({ v: PROTOCOL_VERSION, type: MSG.WELCOME, seq: 1, ts: 1, payload: { ok: true } }));
  assert.equal(messages.length, 1);
  assert.equal(messages[0].type, MSG.WELCOME);

  client.dispose();
});