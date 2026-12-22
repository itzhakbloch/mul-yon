// public/src/net/protocol.js
// Versioned JSON envelope validation/encoding and a pure token-bucket rate limiter.

import { NET_LIMITS } from "./net-config.js";

export const PROTOCOL_VERSION = 1;

export const MSG = Object.freeze({
  HELLO: "hello",
  WELCOME: "welcome",
  JOIN: "join",
  LEAVE: "leave",
  STATE: "state",
  SNAPSHOT: "snapshot",
  PING: "ping",
  PONG: "pong",
  ERROR: "error",
});

const MSG_SET = new Set(Object.values(MSG));
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ROOM_RE = /^[A-Za-z0-9:_-]+$/;
const ENVELOPE_KEYS = new Set(["v", "type", "seq", "ts", "room", "payload"]);

export const ERR = Object.freeze({
  INVALID_ENVELOPE: "ERR_INVALID_ENVELOPE",
  RATE_LIMITED: "ERR_RATE_LIMITED",
  PAYLOAD_TOO_LARGE: "ERR_PAYLOAD_TOO_LARGE",
  ROOM_FULL: "ERR_ROOM_FULL",
  UNSUPPORTED_VERSION: "ERR_UNSUPPORTED_VERSION",
  UNKNOWN_TYPE: "ERR_UNKNOWN_TYPE",
  FORBIDDEN_KEY: "ERR_FORBIDDEN_KEY",
  INVALID_NUMBER: "ERR_INVALID_NUMBER",
  INVALID_STRING: "ERR_INVALID_STRING",
  INVALID_ROOM: "ERR_INVALID_ROOM",
  TOO_DEEP: "ERR_TOO_DEEP",
});

/** @param {unknown} value */
export function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function utf8Bytes(text) {
  if (typeof Buffer !== "undefined" && typeof Buffer.byteLength === "function") {
    return Buffer.byteLength(text, "utf8");
  }
  return new TextEncoder().encode(text).length;
}

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function checkString(name, value, maxLen) {
  if (typeof value !== "string") return fail(ERR.INVALID_STRING, `${name} must be a string`);
  if (value.length === 0 || value.length > maxLen) {
    return fail(ERR.INVALID_STRING, `${name} length must be 1..${maxLen}`);
  }
  return null;
}

function checkFiniteNumber(name, value, { min = -Number.MAX_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER, integer = false } = {}) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fail(ERR.INVALID_NUMBER, `${name} must be a finite number`);
  }
  if (integer && !Number.isInteger(value)) return fail(ERR.INVALID_NUMBER, `${name} must be an integer`);
  if (Object.is(value, -0)) return fail(ERR.INVALID_NUMBER, `${name} must not be -0`);
  if (value < min || value > max) return fail(ERR.INVALID_NUMBER, `${name} out of range`);
  return null;
}

function validateValue(value, limits, depth, path) {
  if (value === null) return null;
  const t = typeof value;
  if (t === "string") {
    if (value.length > limits.maxStringLength) {
      return fail(ERR.INVALID_STRING, `${path} exceeds max string length`);
    }
    return null;
  }
  if (t === "number") {
    if (!Number.isFinite(value) || Object.is(value, -0)) {
      return fail(ERR.INVALID_NUMBER, `${path} must be finite`);
    }
    return null;
  }
  if (t === "boolean") return null;
  if (t !== "object") return fail(ERR.INVALID_ENVELOPE, `${path} has unsupported type`);
  if (depth >= limits.maxDepth) return fail(ERR.TOO_DEEP, `${path} exceeds max depth`);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = validateValue(value[i], limits, depth + 1, `${path}[${i}]`);
      if (err) return err;
    }
    return null;
  }
  if (!isPlainObject(value)) return fail(ERR.INVALID_ENVELOPE, `${path} must be a plain object`);
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) return fail(ERR.FORBIDDEN_KEY, `forbidden key: ${key}`);
    const err = validateValue(value[key], limits, depth + 1, `${path}.${key}`);
    if (err) return err;
  }
  return null;
}

/**
 * Validate a raw envelope object against protocol and size limits.
 * @param {unknown} raw
 * @param {Partial<typeof NET_LIMITS> & {maxPayloadBytes?: number, maxDepth?: number, maxStringLength?: number, maxRoomIdLength?: number}} [limits]
 * @returns {{ok: true, value: {v:number,type:string,seq:number,ts:number,room?:string,payload:object}} | {ok:false,error:{code:string,message:string}}}
 */
export function validateEnvelope(raw, limits = NET_LIMITS) {
  const lim = { ...NET_LIMITS, ...limits };
  if (!isPlainObject(raw)) return fail(ERR.INVALID_ENVELOPE, "envelope must be a plain object");

  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(key)) return fail(ERR.FORBIDDEN_KEY, `forbidden key: ${key}`);
    if (!ENVELOPE_KEYS.has(key)) return fail(ERR.INVALID_ENVELOPE, `unknown field: ${key}`);
  }

  const vErr = checkFiniteNumber("v", raw.v, { min: 1, max: 1000, integer: true });
  if (vErr) return vErr;
  if (raw.v !== PROTOCOL_VERSION) return fail(ERR.UNSUPPORTED_VERSION, `unsupported version: ${raw.v}`);

  if (typeof raw.type !== "string" || !MSG_SET.has(raw.type)) {
    return fail(ERR.UNKNOWN_TYPE, "unknown or missing type");
  }
  const seqErr = checkFiniteNumber("seq", raw.seq, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true });
  if (seqErr) return seqErr;
  const tsErr = checkFiniteNumber("ts", raw.ts, { min: 0, max: Number.MAX_SAFE_INTEGER, integer: false });
  if (tsErr) return tsErr;

  if (raw.room !== undefined) {
    const roomErr = checkString("room", raw.room, lim.maxRoomIdLength);
    if (roomErr) return fail(ERR.INVALID_ROOM, roomErr.error.message);
    if (!ROOM_RE.test(raw.room)) return fail(ERR.INVALID_ROOM, "room has invalid characters");
  }

  if (!isPlainObject(raw.payload)) return fail(ERR.INVALID_ENVELOPE, "payload must be a plain object");
  const payloadErr = validateValue(raw.payload, lim, 1, "payload");
  if (payloadErr) return payloadErr;

  // Size check on canonicalized JSON form of the envelope fields we accept.
  const normalized = {
    v: raw.v,
    type: raw.type,
    seq: raw.seq,
    ts: raw.ts,
    ...(raw.room !== undefined ? { room: raw.room } : {}),
    payload: raw.payload,
  };
  const text = JSON.stringify(normalized);
  if (utf8Bytes(text) > lim.maxPayloadBytes) {
    return fail(ERR.PAYLOAD_TOO_LARGE, "payload exceeds maxPayloadBytes");
  }
  return { ok: true, value: normalized };
}

/**
 * Encode a validated envelope to JSON text.
 * @param {object} envelope
 * @param {Partial<typeof NET_LIMITS>} [limits]
 */
export function encodeEnvelope(envelope, limits = NET_LIMITS) {
  const validated = validateEnvelope(envelope, limits);
  if (!validated.ok) {
    const err = new Error(validated.error.message);
    err.code = validated.error.code;
    throw err;
  }
  return JSON.stringify(validated.value);
}

/**
 * Decode and validate a JSON envelope string.
 * @param {string} text
 * @param {Partial<typeof NET_LIMITS>} [limits]
 */
export function decodeEnvelope(text, limits = NET_LIMITS) {
  const lim = { ...NET_LIMITS, ...limits };
  if (typeof text !== "string") return fail(ERR.INVALID_ENVELOPE, "message must be a string");
  if (utf8Bytes(text) > lim.maxPayloadBytes) return fail(ERR.PAYLOAD_TOO_LARGE, "message exceeds maxPayloadBytes");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail(ERR.INVALID_ENVELOPE, "invalid JSON");
  }
  return validateEnvelope(raw, lim);
}

/**
 * Pure token bucket. Callers inject `now()` for deterministic tests.
 * @param {{capacity:number, refillPerSec:number, now?:()=>number}} opts
 */
export function createTokenBucket(opts) {
  const capacity = Math.max(1, Number(opts.capacity) || 1);
  const refillPerSec = Math.max(0, Number(opts.refillPerSec) || 0);
  const now = typeof opts.now === "function" ? opts.now : () => Date.now();
  let tokens = capacity;
  let lastMs = now();

  function refill() {
    const t = now();
    const elapsedMs = Math.max(0, t - lastMs);
    lastMs = t;
    if (elapsedMs > 0 && refillPerSec > 0) {
      tokens = Math.min(capacity, tokens + (elapsedMs / 1000) * refillPerSec);
    }
    return t;
  }

  return {
    /** @param {number} [cost=1] */
    take(cost = 1) {
      refill();
      const n = Number(cost);
      if (!Number.isFinite(n) || n <= 0) return { ok: false, remaining: tokens };
      if (tokens >= n) {
        tokens -= n;
        return { ok: true, remaining: tokens };
      }
      return { ok: false, remaining: tokens };
    },
    /** Current token count (after refill). */
    peek() {
      refill();
      return tokens;
    },
    /** For tests/diagnostics. */
    getState() {
      return { tokens, capacity, refillPerSec, lastMs };
    },
  };
}

/** @param {string} code @param {string} message @param {object} [extra] */
export function makeErrorPayload(code, message, extra = undefined) {
  const payload = { code: String(code), message: String(message) };
  if (extra && isPlainObject(extra)) payload.extra = extra;
  return payload;
}
