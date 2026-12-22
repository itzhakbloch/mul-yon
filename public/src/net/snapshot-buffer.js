// public/src/net/snapshot-buffer.js
// Fixed-capacity per-entity snapshot interpolation buffer. Zero per-frame allocations on sample().

import { NET_CONFIG } from "./net-config.js";

function finite(n) { return typeof n === "number" && Number.isFinite(n); }
function clamp(n, a, b) { return n < a ? a : (n > b ? b : n); }
function lerp(a, b, t) { return a + (b - a) * t; }

// Shortest-angle lerp across wrap boundaries. Works for radians in -pi..pi or 0..2pi.
function lerpAngle(a, b, t) {
  let d = b - a;
  // Normalize delta to [-PI, PI] for shortest path.
  d = ((d + Math.PI) % (Math.PI * 2) + (Math.PI * 2)) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

function distSq3(ax, ay, az, bx, by, bz) {
  const dx = ax - bx; const dy = ay - by; const dz = az - bz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * @param {{capacity?:number, interpolationDelayMs?:number, maxExtrapolationMs?:number, teleportDistance?:number}} [options]
 */
export function createSnapshotBuffer(options = {}) {
  const capacity = Number.isInteger(options.capacity) && options.capacity > 1 ? options.capacity : NET_CONFIG.snapshotCapacity;
  const interpolationDelayMs = finite(options.interpolationDelayMs) ? Math.max(0, options.interpolationDelayMs) : NET_CONFIG.interpolationDelayMs;
  const maxExtrapolationMs = finite(options.maxExtrapolationMs) ? Math.max(0, options.maxExtrapolationMs) : NET_CONFIG.maxExtrapolationMs;
  const teleportDistance = finite(options.teleportDistance) ? Math.max(0, options.teleportDistance) : NET_CONFIG.teleportDistance;
  const teleportDistSq = teleportDistance * teleportDistance;

  /** @type {Map<string, {buf:Array<object|null>, head:number, size:number, lastSeq:number, lastTs:number}>} */
  const entities = new Map();

  function getOrCreate(id) {
    let e = entities.get(id);
    if (!e) {
      e = { buf: Array(capacity).fill(null), head: 0, size: 0, lastSeq: -1, lastTs: -Infinity };
      entities.set(id, e);
    }
    return e;
  }

  function pushSnapshot(id, snap) {
    if (typeof id !== "string" || !id) return { ok: false, reason: "invalid-id" };
    if (!snap || typeof snap !== "object") return { ok: false, reason: "invalid-snapshot" };
    const ts = snap.ts;
    const seq = snap.seq;
    const x = snap.x; const y = snap.y; const z = snap.z; const yaw = snap.yaw;
    if (!finite(ts) || !finite(x) || !finite(y) || !finite(z) || !finite(yaw)) {
      return { ok: false, reason: "invalid-fields" };
    }
    if (Object.is(ts, -0)) return { ok: false, reason: "invalid-fields" };
    if (seq !== undefined && (!Number.isInteger(seq) || seq < 0 || Object.is(seq, -0))) {
      return { ok: false, reason: "invalid-seq" };
    }
    const e = getOrCreate(id);
    // Reject out-of-order/stale packets.
    if (finite(e.lastTs) && ts <= e.lastTs) return { ok: false, reason: "stale-ts" };
    if (seq !== undefined && e.lastSeq >= 0 && seq <= e.lastSeq) return { ok: false, reason: "stale-seq" };

    const entry = {
      seq: seq === undefined ? (e.lastSeq >= 0 ? e.lastSeq + 1 : 0) : seq,
      ts,
      x, y, z, yaw,
      flags: snap.flags === undefined ? 0 : (Number.isInteger(snap.flags) ? snap.flags : 0),
    };
    e.buf[e.head] = entry;
    e.head = (e.head + 1) % capacity;
    if (e.size < capacity) e.size += 1;
    e.lastSeq = entry.seq;
    e.lastTs = entry.ts;
    return { ok: true };
  }

  function getOrdered(e) {
    // Return indices in ascending timestamp order (oldest -> newest) without allocating.
    // We write into a reusable array attached to entity.
    if (!e._order || e._order.length !== capacity) e._order = Array(capacity).fill(-1);
    const order = e._order;
    let n = 0;
    const start = (e.head - e.size + capacity) % capacity;
    for (let i = 0; i < e.size; i += 1) {
      order[n++] = (start + i) % capacity;
    }
    e._orderLen = n;
    return order;
  }

  /**
   * Sample interpolated state at renderTs into `out` (mutated, no allocation).
   * @param {string} id
   * @param {number} renderTs
   * @param {object} out
   */
  function sample(id, renderTs, out) {
    if (!out || typeof out !== "object") return { ok: false, reason: "missing-out" };
    out.ok = false;
    out.id = id;
    out.x = 0; out.y = 0; out.z = 0; out.yaw = 0; out.seq = 0; out.ts = 0;
    out.teleported = false; out.extrapolated = false; out.stale = false;

    const e = entities.get(id);
    if (!e || e.size === 0 || !finite(renderTs)) return out;

    const order = getOrdered(e);
    const n = e._orderLen;
    const target = renderTs - interpolationDelayMs;

    // Find bracketing snapshots around target.
    let olderIdx = -1;
    let newerIdx = -1;
    for (let i = 0; i < n; i += 1) {
      const s = e.buf[order[i]];
      if (!s) continue;
      if (s.ts <= target) olderIdx = order[i];
      if (s.ts >= target && newerIdx === -1) { newerIdx = order[i]; break; }
    }

    const newest = e.buf[order[n - 1]];
    const oldest = e.buf[order[0]];
    if (!newest || !oldest) return out;

    // If target is before oldest, clamp to oldest.
    if (olderIdx === -1) {
      const s = oldest;
      out.ok = true; out.x = s.x; out.y = s.y; out.z = s.z; out.yaw = s.yaw; out.seq = s.seq; out.ts = s.ts; out.stale = true;
      return out;
    }

    // If no newer snapshot, extrapolate from last two (bounded) or hold.
    if (newerIdx === -1) {
      const a = e.buf[olderIdx];
      if (!a) return out;
      const dt = target - a.ts;
      if (dt <= 0 || n < 2) {
        out.ok = true; out.x = a.x; out.y = a.y; out.z = a.z; out.yaw = a.yaw; out.seq = a.seq; out.ts = a.ts;
        out.stale = dt > 0;
        return out;
      }
      // Use last two for velocity.
      const b = a;
      const aIdx = order[n - 2];
      const aSnap = e.buf[aIdx];
      if (!aSnap || b.ts <= aSnap.ts) {
        out.ok = true; out.x = b.x; out.y = b.y; out.z = b.z; out.yaw = b.yaw; out.seq = b.seq; out.ts = b.ts; out.stale = true;
        return out;
      }
      const span = b.ts - aSnap.ts;
      const ext = clamp(dt, 0, maxExtrapolationMs);
      const t = ext / span;
      const nx = b.x + (b.x - aSnap.x) * t;
      const ny = b.y + (b.y - aSnap.y) * t;
      const nz = b.z + (b.z - aSnap.z) * t;
      // Yaw extrapolation: continue shortest-path delta, bounded.
      let dyaw = b.yaw - aSnap.yaw;
      dyaw = ((dyaw + Math.PI) % (Math.PI * 2) + (Math.PI * 2)) % (Math.PI * 2) - Math.PI;
      out.ok = true; out.x = nx; out.y = ny; out.z = nz; out.yaw = b.yaw + dyaw * t;
      out.seq = b.seq; out.ts = b.ts; out.extrapolated = ext > 0; out.stale = dt > maxExtrapolationMs;
      return out;
    }

    const s0 = e.buf[olderIdx];
    const s1 = e.buf[newerIdx];
    if (!s0 || !s1) return out;
    if (s0 === s1 || s1.ts === s0.ts) {
      out.ok = true; out.x = s0.x; out.y = s0.y; out.z = s0.z; out.yaw = s0.yaw; out.seq = s0.seq; out.ts = s0.ts;
      return out;
    }
    const span = s1.ts - s0.ts;
    const t = clamp((target - s0.ts) / span, 0, 1);
    const teleported = distSq3(s0.x, s0.y, s0.z, s1.x, s1.y, s1.z) > teleportDistSq;
    if (teleported) {
      // Snap to newer snapshot to avoid long lerp through world.
      out.ok = true; out.x = s1.x; out.y = s1.y; out.z = s1.z; out.yaw = s1.yaw; out.seq = s1.seq; out.ts = s1.ts; out.teleported = true;
      return out;
    }
    out.ok = true;
    out.x = lerp(s0.x, s1.x, t);
    out.y = lerp(s0.y, s1.y, t);
    out.z = lerp(s0.z, s1.z, t);
    out.yaw = lerpAngle(s0.yaw, s1.yaw, t);
    out.seq = t >= 1 ? s1.seq : s0.seq;
    out.ts = target;
    return out;
  }

  function removeEntity(id) { return entities.delete(id); }
  function clear() { entities.clear(); }
  function getEntityCount() { return entities.size; }
  function getSnapshotCount(id) { const e = entities.get(id); return e ? e.size : 0; }

  return {
    pushSnapshot,
    sample,
    removeEntity,
    clear,
    getEntityCount,
    getSnapshotCount,
    capacity,
    interpolationDelayMs,
    maxExtrapolationMs,
    teleportDistance,
  };
}
