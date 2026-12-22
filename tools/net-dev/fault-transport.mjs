#!/usr/bin/env node
// tools/net-dev/fault-transport.mjs
// Deterministic fault-injection wrapper for in-memory/ws-style message pipes.
// Pure ESM, zero deps, zero leaked timers on dispose.

export function createMulberry32(seed = 1) {
  let t = (Number(seed) >>> 0) || 1;
  return function rand() {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(n) {
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function toInt(n, fallback = 0) {
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

/**
 * @param {{
 *   deliver: (message:any) => void,
 *   seed?: number,
 *   random?: () => number,
 *   baseLatencyMs?: number,
 *   jitterMs?: number,
 *   dropRate?: number,
 *   reorderRate?: number,
 *   duplicateRate?: number,
 *   disconnectBurst?: number | { chance?: number, count?: number },
 *   setTimer?: (fn:Function, ms:number) => any,
 *   clearTimer?: (id:any) => void,
 * }} options
 */
export function createFaultTransport(options = {}) {
  if (typeof options.deliver !== "function") {
    throw new Error("createFaultTransport: deliver(message) function is required");
  }
  const deliver = options.deliver;
  const rand = typeof options.random === "function" ? options.random : createMulberry32(options.seed ?? 1);
  const baseLatencyMs = Math.max(0, Number(options.baseLatencyMs ?? 0) || 0);
  const jitterMs = Math.max(0, Number(options.jitterMs ?? 0) || 0);
  const dropRate = clamp01(Number(options.dropRate ?? 0));
  const reorderRate = clamp01(Number(options.reorderRate ?? 0));
  const duplicateRate = clamp01(Number(options.duplicateRate ?? 0));
  const disconnectBurstOpt = options.disconnectBurst;
  const disconnectBurstChance = clamp01(Number(
    typeof disconnectBurstOpt === "object" && disconnectBurstOpt
      ? (disconnectBurstOpt.chance ?? 0)
      : 0
  ));
  const disconnectBurstCount = Math.max(0, toInt(
    typeof disconnectBurstOpt === "object" && disconnectBurstOpt
      ? (disconnectBurstOpt.count ?? 0)
      : (disconnectBurstOpt ?? 0),
    0
  ));

  const setTimer = typeof options.setTimer === "function" ? options.setTimer : (fn, ms) => setTimeout(fn, ms);
  const clearTimerFn = typeof options.clearTimer === "function" ? options.clearTimer : (id) => clearTimeout(id);

  /** @type {Set<any>} */
  const pendingTimers = new Set();
  /** @type {Array<{message:any, due:number, timer:any, cancelled:boolean}>} */
  const pending = [];
  let closed = false;
  let burstRemaining = 0;
  let virtualNow = 0;

  const stats = {
    sent: 0,
    delivered: 0,
    dropped: 0,
    duplicated: 0,
    reordered: 0,
    bursts: 0,
  };

  function scheduleDelivery(message, delayMs) {
    if (closed) return;
    const ms = Math.max(0, Math.floor(delayMs));
    const item = { message, due: virtualNow + ms, timer: null, cancelled: false };
    pending.push(item);
    const timer = setTimer(() => {
      pendingTimers.delete(timer);
      if (item.cancelled || closed) return;
      const idx = pending.indexOf(item);
      if (idx !== -1) pending.splice(idx, 1);
      stats.delivered += 1;
      try { deliver(message); } catch { /* do not leak timers */ }
    }, ms);
    item.timer = timer;
    pendingTimers.add(timer);
  }

  function computeDelayMs() {
    let delay = baseLatencyMs;
    if (jitterMs > 0) {
      delay += (rand() * 2 - 1) * jitterMs;
    }
    if (delay < 0) delay = 0;
    if (rand() < reorderRate) {
      const extra = rand() * (jitterMs * 2 + baseLatencyMs + 20);
      delay += extra;
      stats.reordered += 1;
    }
    return delay;
  }

  function send(message) {
    if (closed) return { ok: false, reason: "closed" };
    stats.sent += 1;

    if (burstRemaining <= 0 && disconnectBurstCount > 0) {
      const trigger = disconnectBurstChance > 0 ? (rand() < disconnectBurstChance) : false;
      if (trigger) {
        burstRemaining = disconnectBurstCount;
        stats.bursts += 1;
      }
    }
    if (burstRemaining > 0) {
      burstRemaining -= 1;
      stats.dropped += 1;
      return { ok: true, dropped: true, burst: true };
    }

    if (rand() < dropRate) {
      stats.dropped += 1;
      return { ok: true, dropped: true };
    }

    const delay = computeDelayMs();
    scheduleDelivery(message, delay);

    if (rand() < duplicateRate) {
      stats.duplicated += 1;
      scheduleDelivery(message, computeDelayMs());
    }

    return { ok: true, dropped: false, delayMs: delay };
  }

  function flush() {
    if (closed) return 0;
    const items = pending.slice().sort((a, b) => a.due - b.due || 0);
    let deliveredCount = 0;
    for (const item of items) {
      if (item.cancelled) continue;
      item.cancelled = true;
      if (item.timer != null) {
        clearTimerFn(item.timer);
        pendingTimers.delete(item.timer);
        item.timer = null;
      }
      const idx = pending.indexOf(item);
      if (idx !== -1) pending.splice(idx, 1);
      if (closed) break;
      stats.delivered += 1;
      deliveredCount += 1;
      try { deliver(item.message); } catch { /* ignore */ }
    }
    return deliveredCount;
  }

  function dispose() {
    if (closed) return;
    closed = true;
    for (const timer of pendingTimers) {
      try { clearTimerFn(timer); } catch { /* ignore */ }
    }
    pendingTimers.clear();
    for (const item of pending) item.cancelled = true;
    pending.length = 0;
  }

  function getStats() {
    return { ...stats, pending: pending.length, closed, burstRemaining };
  }

  return {
    send,
    flush,
    dispose,
    getStats,
    isClosed: () => closed,
  };
}
