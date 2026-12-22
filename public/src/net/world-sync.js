// public/src/net/world-sync.js
// Client-side remote-entity sync: clock-offset estimation, outbound delta throttling,
// ghost-entity stale eviction, and reconnect/room epoch safety. Pure ESM, zero DOM/Three.js.

import { NET_CONFIG } from "./net-config.js";
import { MSG } from "./protocol.js";
import { createWsClient } from "./ws-client.js";
import { createSnapshotBuffer } from "./snapshot-buffer.js";

function finite(n) { return typeof n === "number" && Number.isFinite(n); }
function clamp(n, a, b) { return n < a ? a : (n > b ? b : n); }
function angleDelta(a, b) {
  let d = b - a;
  d = ((d + Math.PI) % (Math.PI * 2) + (Math.PI * 2)) % (Math.PI * 2) - Math.PI;
  return Math.abs(d);
}
function medianOf(arr) {
  // arr is a small plain array of numbers; copy+sort is bounded by maxClockSamples (<= ~9).
  const n = arr.length;
  if (n === 0) return 0;
  const tmp = arr.slice().sort((a, b) => a - b);
  const mid = n >> 1;
  return n % 2 ? tmp[mid] : (tmp[mid - 1] + tmp[mid]) / 2;
}

/**
 * @param {object} [options]
 * @param {boolean} [options.enabled]
 * @param {object} [options.client] Optional injected transport with send()/connect()/close()/dispose()/getState().
 * @param {(type:string,payload?:object,room?:string)=>any} [options.sendFn] Optional low-level send function (used if no client).
 * @param {() => number} [options.now] Monotonic/epoch ms clock.
 * @param {number} [options.sendHz]
 * @param {number} [options.keyframeMs]
 * @param {number} [options.posEpsilon]
 * @param {number} [options.yawEpsilon]
 * @param {number} [options.renderDelayMs]
 * @param {number} [options.entityStaleMs]
 * @param {number} [options.maxClockSamples]
 * @param {number} [options.maxClockSlewMs]
 * @param {number} [options.maxRttMs] Drop RTT samples above this (outlier guard).
 * @param {string} [options.room]
 * @param {(id:string, snap:object)=>void} [options.onEntityEnter]
 * @param {(id:string, reason:string)=>void} [options.onEntityExit]
 */
export function createWorldSync(options = {}) {
  const cfg = { ...NET_CONFIG, ...options };
  const enabled = options.enabled ?? NET_CONFIG.enabled ?? false;
  const now = options.now ?? (() => Date.now());
  const sendHz = finite(options.sendHz) ? Math.max(1, options.sendHz) : (NET_CONFIG.sendHz ?? 15);
  const keyframeMs = finite(options.keyframeMs) ? Math.max(0, options.keyframeMs) : (NET_CONFIG.keyframeMs ?? 1000);
  const posEpsilon = finite(options.posEpsilon) ? Math.max(0, options.posEpsilon) : (NET_CONFIG.posEpsilon ?? 0.02);
  const yawEpsilon = finite(options.yawEpsilon) ? Math.max(0, options.yawEpsilon) : (NET_CONFIG.yawEpsilon ?? 0.01);
  const renderDelayMs = finite(options.renderDelayMs) ? Math.max(0, options.renderDelayMs) : (NET_CONFIG.renderDelayMs ?? 100);
  const entityStaleMs = finite(options.entityStaleMs) ? Math.max(1, options.entityStaleMs) : (NET_CONFIG.entityStaleMs ?? 4000);
  const maxClockSamples = Number.isInteger(options.maxClockSamples) && options.maxClockSamples > 1 ? options.maxClockSamples : (NET_CONFIG.maxClockSamples ?? 9);
  const maxClockSlewMs = finite(options.maxClockSlewMs) ? Math.max(0, options.maxClockSlewMs) : (NET_CONFIG.maxClockSlewMs ?? 50);
  const maxRttMs = finite(options.maxRttMs) ? Math.max(1, options.maxRttMs) : (NET_CONFIG.maxRttMs ?? 5000);
  const sendIntervalMs = 1000 / sendHz;

  let client = options.client ?? null;
  const ownsClient = !options.client;
  let room = typeof options.room === "string" ? options.room : undefined;
  let epoch = 0;
  let local = { x: 0, y: 0, z: 0, yaw: 0, flags: 0, has: false };
  let lastSent = { x: NaN, y: NaN, z: NaN, yaw: NaN, flags: -1, ts: -Infinity, seq: -1 };
  let lastSendAt = -Infinity;
  let nextKeyframeAt = 0;
  let rttMs = 0;
  let clockOffsetMs = 0;
  const clockSamples = [];
  /** @type {Map<string, {lastSeen:number, lastSeq:number, known:boolean}>} */
  const remotes = new Map();
  const snapshots = createSnapshotBuffer({
    capacity: cfg.snapshotCapacity,
    interpolationDelayMs: renderDelayMs,
    maxExtrapolationMs: cfg.maxExtrapolationMs,
    teleportDistance: cfg.teleportDistance,
  });
  // Reusable sample out object to avoid per-frame allocation when caller does not provide one.
  const sampleOut = { ok: false, id: "", x: 0, y: 0, z: 0, yaw: 0, seq: 0, ts: 0, teleported: false, extrapolated: false, stale: false };

  const stats = {
    sentStates: 0,
    skippedIdleStates: 0,
    keyframesSent: 0,
    receivedSnapshots: 0,
    evictedStale: 0,
    resets: 0,
  };

  function emitEnter(id, snap) { options.onEntityEnter?.(id, snap); }
  function emitExit(id, reason) { options.onEntityExit?.(id, reason); }

  function clearRemotes(reason) {
    for (const id of remotes.keys()) {
      remotes.delete(id);
      snapshots.removeEntity(id);
      emitExit(id, reason);
    }
  }

  function resetSession(reason) {
    epoch += 1;
    stats.resets += 1;
    clearRemotes(reason);
    // Force next local state to transmit after reset/reconnect.
    lastSent.x = NaN; lastSent.y = NaN; lastSent.z = NaN; lastSent.yaw = NaN; lastSent.flags = -1;
    lastSent.ts = -Infinity; lastSent.seq = -1;
    lastSendAt = -Infinity;
    nextKeyframeAt = 0;
  }

  function ensureClient() {
    if (!enabled || client || !ownsClient) return client;
    // Only create a client when explicitly enabled and a URL is present.
    const url = typeof options.url === "string" ? options.url : cfg.url;
    if (!url) return null;
    client = createWsClient({
      ...cfg,
      ...options,
      enabled: true,
      url,
      now,
      onMessage: (msg) => handleMessage(msg),
      onError: (err) => { options.onError?.(err); },
      onStateChange: (state, detail) => {
        options.onStateChange?.(state, detail);
        // On any transition to reconnecting/closed from open-ish context, clear remote ghosts.
        if (state === "reconnecting" || state === "closed") {
          // Only reset when this is a transport interruption; manual close is followed by dispose in app flow.
          if (!detail?.manual && !detail?.disposed) resetSession("reset");
        }
        if (state === "open") {
          // New connection epoch: force a fresh keyframe.
          lastSent.x = NaN; lastSent.y = NaN; lastSent.z = NaN; lastSent.yaw = NaN; lastSent.flags = -1;
          lastSent.ts = -Infinity;
          nextKeyframeAt = 0;
        }
      },
    });
    return client;
  }

  function send(type, payload, targetRoom = room) {
    if (!enabled) return { ok: false, code: "ERR_DISABLED" };
    if (options.sendFn) return options.sendFn(type, payload, targetRoom);
    const c = ensureClient();
    if (!c) return { ok: false, code: "ERR_NO_CLIENT" };
    return c.send(type, payload, targetRoom);
  }

  function ingestClockSample(tClientSent, tServer, tClientRecv) {
    if (!finite(tClientSent) || !finite(tServer) || !finite(tClientRecv)) return false;
    const rtt = tClientRecv - tClientSent;
    if (!finite(rtt) || rtt < 0 || rtt > maxRttMs) return false;
    const offset = tServer - (tClientSent + rtt / 2);
    if (!finite(offset)) return false;
    rttMs = rtt;
    clockSamples.push(offset);
    if (clockSamples.length > maxClockSamples) clockSamples.splice(0, clockSamples.length - maxClockSamples);
    const target = medianOf(clockSamples);
    // Bounded slew to avoid jarring jumps.
    const delta = clamp(target - clockOffsetMs, -maxClockSlewMs, maxClockSlewMs);
    clockOffsetMs += delta;
    // If we're very close, snap to target to avoid long tails.
    if (Math.abs(target - clockOffsetMs) < 0.01) clockOffsetMs = target;
    return true;
  }

  function serverNowMs() {
    return now() + clockOffsetMs;
  }

  function shouldSendState(tMs) {
    if (!local.has) return { send: false, keyframe: false };
    if (tMs - lastSendAt < sendIntervalMs) return { send: false, keyframe: false };
    const keyframe = tMs >= nextKeyframeAt || !finite(lastSent.ts);
    if (keyframe) return { send: true, keyframe: true };
    if (local.flags !== lastSent.flags) return { send: true, keyframe: false };
    const dx = local.x - lastSent.x;
    const dy = local.y - lastSent.y;
    const dz = local.z - lastSent.z;
    const posDistSq = dx * dx + dy * dy + dz * dz;
    if (posDistSq > posEpsilon * posEpsilon) return { send: true, keyframe: false };
    if (angleDelta(local.yaw, lastSent.yaw) > yawEpsilon) return { send: true, keyframe: false };
    return { send: false, keyframe: false };
  }

  function markSent(tMs, keyframe) {
    lastSent.x = local.x; lastSent.y = local.y; lastSent.z = local.z; lastSent.yaw = local.yaw;
    lastSent.flags = local.flags; lastSent.ts = tMs; lastSent.seq += 1;
    lastSendAt = tMs;
    if (keyframe) {
      nextKeyframeAt = tMs + keyframeMs;
      stats.keyframesSent += 1;
    }
    stats.sentStates += 1;
  }

  function handleMessage(msg) {
    if (!enabled || !msg || typeof msg !== "object") return { ok: false, reason: "disabled-or-invalid" };
    const type = msg.type;
    if (type === MSG.PONG) {
      const p = msg.payload || {};
      if (finite(p.t)) ingestClockSample(p.t, msg.ts, now());
      return { ok: true, type };
    }
    if (type === MSG.SNAPSHOT || type === MSG.STATE) {
      const p = msg.payload;
      if (!p || typeof p !== "object") return { ok: false, reason: "invalid-payload" };
      const id = typeof p.from === "string" ? p.from : (typeof p.id === "string" ? p.id : null);
      if (!id) return { ok: false, reason: "missing-id" };
      const snap = { seq: msg.seq, ts: msg.ts, x: p.x, y: p.y, z: p.z, yaw: p.yaw, flags: p.flags };
      const pushed = snapshots.pushSnapshot(id, snap);
      if (!pushed.ok) return { ok: false, reason: pushed.reason };
      stats.receivedSnapshots += 1;
      let meta = remotes.get(id);
      if (!meta) {
        meta = { lastSeen: now(), lastSeq: msg.seq, known: true };
        remotes.set(id, meta);
        emitEnter(id, { id, x: snap.x, y: snap.y, z: snap.z, yaw: snap.yaw, ts: snap.ts, seq: snap.seq, flags: snap.flags });
      } else {
        meta.lastSeen = now();
        meta.lastSeq = msg.seq;
      }
      return { ok: true, type, id };
    }
    if (type === MSG.LEAVE) {
      const p = msg.payload || {};
      const id = typeof p.id === "string" ? p.id : (typeof p.from === "string" ? p.from : null);
      if (id && remotes.has(id)) {
        remotes.delete(id);
        snapshots.removeEntity(id);
        emitExit(id, "leave");
        return { ok: true, type, id };
      }
      return { ok: true, type };
    }
    if (type === MSG.ERROR) {
      options.onError?.(msg.payload || { code: "ERR_UNKNOWN", message: "error" });
      return { ok: true, type };
    }
    return { ok: true, type: type || "unknown" };
  }

  function evictStale(tMs) {
    for (const [id, meta] of remotes) {
      if (tMs - meta.lastSeen > entityStaleMs) {
        remotes.delete(id);
        snapshots.removeEntity(id);
        stats.evictedStale += 1;
        emitExit(id, "stale");
      }
    }
  }

  function setLocalState(x, y, z, yaw, flags = 0) {
    if (!enabled) return false;
    if (!finite(x) || !finite(y) || !finite(z) || !finite(yaw)) return false;
    local.x = x; local.y = y; local.z = z; local.yaw = yaw;
    local.flags = Number.isInteger(flags) ? flags : 0;
    local.has = true;
    return true;
  }

  function tick(tMs = now()) {
    if (!enabled) return { ok: false, reason: "disabled" };
    ensureClient();
    evictStale(tMs);
    const decision = shouldSendState(tMs);
    if (!decision.send) {
      if (local.has) stats.skippedIdleStates += 1;
      return { ok: true, sent: false };
    }
    const payload = { x: local.x, y: local.y, z: local.z, yaw: local.yaw, flags: local.flags, keyframe: decision.keyframe ? 1 : 0 };
    const res = send(MSG.STATE, payload, room);
    if (res && res.ok === false) return { ok: false, reason: res.code || "send-failed" };
    markSent(tMs, decision.keyframe);
    return { ok: true, sent: true, keyframe: decision.keyframe };
  }

  function sampleRemoteEntities(tMs = now(), visitFn = null, out = sampleOut) {
    if (!enabled) return 0;
    // snapshot-buffer applies interpolationDelayMs internally; pass clock-adjusted now.
    const renderTs = tMs + clockOffsetMs;
    let count = 0;
    for (const id of remotes.keys()) {
      snapshots.sample(id, renderTs, out);
      if (!out.ok) continue;
      count += 1;
      if (typeof visitFn === "function") visitFn(id, out);
    }
    return count;
  }

  function setRoom(nextRoom) {
    const next = typeof nextRoom === "string" && nextRoom ? nextRoom : undefined;
    if (next === room) return { ok: true, changed: false };
    room = next;
    resetSession("room-switch");
    return { ok: true, changed: true, room };
  }

  function connect() {
    if (!enabled) return { ok: false, code: "ERR_DISABLED" };
    const c = ensureClient();
    if (!c || typeof c.connect !== "function") return { ok: false, code: "ERR_NO_CLIENT" };
    return c.connect();
  }

  function dispose() {
    if (client && typeof client.dispose === "function") client.dispose();
    if (!ownsClient) {
      // We don't own it, but still clear local state.
    }
    clearRemotes("disposed");
    clockSamples.length = 0;
  }

  function getStats() {
    return {
      enabled,
      state: client && typeof client.getState === "function" ? client.getState() : "idle",
      rttMs,
      clockOffsetMs,
      remoteCount: remotes.size,
      sentStates: stats.sentStates,
      skippedIdleStates: stats.skippedIdleStates,
      keyframesSent: stats.keyframesSent,
      receivedSnapshots: stats.receivedSnapshots,
      evictedStale: stats.evictedStale,
      resets: stats.resets,
      epoch,
      room: room ?? null,
    };
  }

  return {
    connect,
    dispose,
    tick,
    setLocalState,
    handleMessage,
    sampleRemoteEntities,
    ingestClockSample,
    setRoom,
    resetSession: (reason = "reset") => resetSession(reason),
    getStats,
    getClockOffsetMs: () => clockOffsetMs,
    getRttMs: () => rttMs,
    serverNowMs,
    isEnabled: () => enabled,
  };
}