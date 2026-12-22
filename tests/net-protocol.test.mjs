import test from "node:test";
import assert from "node:assert/strict";

import {
  PROTOCOL_VERSION,
  MSG,
  ERR,
  createTokenBucket,
  decodeEnvelope,
  encodeEnvelope,
  validateEnvelope,
} from "../public/src/net/protocol.js";

function baseEnvelope(overrides = {}) {
  return {
    v: PROTOCOL_VERSION,
    type: MSG.STATE,
    seq: 1,
    ts: 1000,
    room: "room-1",
    payload: { x: 1, z: 2 },
    ...overrides,
  };
}

test("protocol validates and round-trips a valid envelope", () => {
  const env = baseEnvelope();
  const v = validateEnvelope(env);
  assert.equal(v.ok, true);
  assert.deepEqual(v.value, env);
  const text = encodeEnvelope(env);
  const decoded = decodeEnvelope(text);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.value, env);
});

test("protocol rejects malformed JSON and wrong types", () => {
  assert.equal(decodeEnvelope("{nope").ok, false);
  assert.equal(decodeEnvelope("{nope").error.code, ERR.INVALID_ENVELOPE);
  assert.equal(validateEnvelope(null).ok, false);
  assert.equal(validateEnvelope([]).ok, false);
  assert.equal(validateEnvelope("hi").ok, false);
  assert.equal(validateEnvelope(baseEnvelope({ payload: [] })).error.code, ERR.INVALID_ENVELOPE);
});

test("protocol rejects unknown type, version mismatch, and bad room", () => {
  const unknown = validateEnvelope(baseEnvelope({ type: "hack" }));
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, ERR.UNKNOWN_TYPE);

  const ver = validateEnvelope(baseEnvelope({ v: 2 }));
  assert.equal(ver.ok, false);
  assert.equal(ver.error.code, ERR.UNSUPPORTED_VERSION);

  const room = validateEnvelope(baseEnvelope({ room: "bad room!" }));
  assert.equal(room.ok, false);
  assert.equal(room.error.code, ERR.INVALID_ROOM);
});

test("protocol rejects oversized payloads", () => {
  const big = "x".repeat(200);
  const res = validateEnvelope(baseEnvelope({ payload: { big } }), { maxPayloadBytes: 64 });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, ERR.PAYLOAD_TOO_LARGE);

  const dec = decodeEnvelope(JSON.stringify(baseEnvelope()), { maxPayloadBytes: 10 });
  assert.equal(dec.ok, false);
  assert.equal(dec.error.code, ERR.PAYLOAD_TOO_LARGE);
});

test("protocol rejects NaN/Infinity/-0 numbers", () => {
  for (const bad of [NaN, Infinity, -Infinity]) {
    const res = validateEnvelope(baseEnvelope({ payload: { n: bad } }));
    assert.equal(res.ok, false);
    assert.equal(res.error.code, ERR.INVALID_NUMBER);
  }
  const negZero = validateEnvelope(baseEnvelope({ seq: -0 }));
  assert.equal(negZero.ok, false);
});

test("protocol rejects prototype-pollution keys and deep nesting", () => {
  const polluted = JSON.parse('{"v":1,"type":"state","seq":1,"ts":1,"payload":{"__proto__":{"pwned":true}}}');
  const res = validateEnvelope(polluted);
  assert.equal(res.ok, false);
  assert.equal(res.error.code, ERR.FORBIDDEN_KEY);

  const deep = { v: 1, type: "state", seq: 1, ts: 1, payload: { a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } } } };
  const deepRes = validateEnvelope(deep, { maxDepth: 4 });
  assert.equal(deepRes.ok, false);
  assert.equal(deepRes.error.code, ERR.TOO_DEEP);
});

test("protocol rejects unknown top-level fields and bad strings", () => {
  const extra = validateEnvelope({ ...baseEnvelope(), extra: true });
  assert.equal(extra.ok, false);
  assert.equal(extra.error.code, ERR.INVALID_ENVELOPE);

  const long = validateEnvelope(baseEnvelope({ payload: { name: "a".repeat(999) } }), { maxStringLength: 32 });
  assert.equal(long.ok, false);
  assert.equal(long.error.code, ERR.INVALID_STRING);
});

test("token bucket refills deterministically and throttles", () => {
  let t = 0;
  const bucket = createTokenBucket({ capacity: 2, refillPerSec: 1, now: () => t });
  assert.equal(bucket.take(1).ok, true);
  assert.equal(bucket.take(1).ok, true);
  assert.equal(bucket.take(1).ok, false); // empty
  t = 500; // +0.5 token
  assert.equal(bucket.take(1).ok, false);
  t = 1000; // +1 token total since empty
  const ok = bucket.take(1);
  assert.equal(ok.ok, true);
  assert.ok(ok.remaining < 0.001);
  t = 10000; // refill capped at capacity
  assert.equal(bucket.peek(), 2);
});
