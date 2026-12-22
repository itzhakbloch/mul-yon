/**
 * Fixed-capacity frame-time ring buffer with zero per-frame allocations.
 * @module diag/frame-stats
 */

const DEFAULT_CAPACITY = 300;
const JANK_33_MS = 33.4;
const JANK_50_MS = 50;
const JANK_100_MS = 100;

/**
 * @typedef {Object} FrameStatsSnapshot
 * @property {number} count
 * @property {number} capacity
 * @property {number} avgFps
 * @property {number} p50Ms
 * @property {number} p95Ms
 * @property {number} p99Ms
 * @property {number} maxMs
 * @property {number} onePercentLowFps
 * @property {number} jankOver33ms
 * @property {number} jankOver50ms
 * @property {number} jankOver100ms
 * @property {number} droppedFramesEstimate
 * @property {number} totalMs
 */

/**
 * @param {number} value
 * @returns {boolean}
 */
function isValidDelta(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * @param {Float64Array} sorted
 * @param {number} count
 * @param {number} p
 * @returns {number}
 */
function percentile(sorted, count, p) {
  if (count <= 0) return 0;
  const index = Math.min(count - 1, Math.max(0, Math.ceil(p * count) - 1));
  return sorted[index];
}

/**
 * Create a fixed-capacity frame-time stats collector.
 * @param {{ capacity?: number }} [options]
 */
export function createFrameStats(options = {}) {
  const requested = Number(options.capacity);
  const capacity = Number.isInteger(requested) && requested > 0 ? requested : DEFAULT_CAPACITY;
  const samples = new Float64Array(capacity);
  const scratch = new Float64Array(capacity);
  let writeIndex = 0;
  let count = 0;
  let totalMs = 0;
  let maxMs = 0;
  let jankOver33ms = 0;
  let jankOver50ms = 0;
  let jankOver100ms = 0;
  let droppedFramesEstimate = 0;

  function recordFrame(dtMs) {
    if (!isValidDelta(dtMs)) return false;

    if (count === capacity) {
      const removed = samples[writeIndex];
      totalMs -= removed;
      if (removed > JANK_33_MS) jankOver33ms -= 1;
      if (removed > JANK_50_MS) jankOver50ms -= 1;
      if (removed > JANK_100_MS) jankOver100ms -= 1;
      if (removed > 16.6667) droppedFramesEstimate -= Math.max(0, Math.round(removed / 16.6667) - 1);
      // maxMs may have been removed; recomputed lazily in getSnapshot when needed.
    } else {
      count += 1;
    }

    samples[writeIndex] = dtMs;
    writeIndex = (writeIndex + 1) % capacity;
    totalMs += dtMs;
    if (dtMs > maxMs) maxMs = dtMs;
    if (dtMs > JANK_33_MS) jankOver33ms += 1;
    if (dtMs > JANK_50_MS) jankOver50ms += 1;
    if (dtMs > JANK_100_MS) jankOver100ms += 1;
    if (dtMs > 16.6667) droppedFramesEstimate += Math.max(0, Math.round(dtMs / 16.6667) - 1);
    return true;
  }

  /**
   * @param {Partial<FrameStatsSnapshot>} [out]
   * @returns {FrameStatsSnapshot}
   */
  function getSnapshot(out = {}) {
    const target = out;
    if (count === 0) {
      target.count = 0;
      target.capacity = capacity;
      target.avgFps = 0;
      target.p50Ms = 0;
      target.p95Ms = 0;
      target.p99Ms = 0;
      target.maxMs = 0;
      target.onePercentLowFps = 0;
      target.jankOver33ms = 0;
      target.jankOver50ms = 0;
      target.jankOver100ms = 0;
      target.droppedFramesEstimate = 0;
      target.totalMs = 0;
      return /** @type {FrameStatsSnapshot} */ (target);
    }

    for (let i = 0; i < count; i += 1) scratch[i] = samples[i];
    // Sort only the active window. subarray() is a view (no copy); sorting it
    // sorts the first `count` entries in place.
    const view = scratch.subarray(0, count);
    view.sort();

    const worstWindow = Math.max(1, Math.ceil(count * 0.01));
    let worstSum = 0;
    for (let i = count - worstWindow; i < count; i += 1) {
      worstSum += scratch[i];
    }
    const worstAvgMs = worstSum / worstWindow;
    const avgMs = totalMs / count;
    const accurateMax = scratch[count - 1];
    maxMs = accurateMax;

    target.count = count;
    target.capacity = capacity;
    target.avgFps = avgMs > 0 ? 1000 / avgMs : 0;
    target.p50Ms = percentile(scratch, count, 0.5);
    target.p95Ms = percentile(scratch, count, 0.95);
    target.p99Ms = percentile(scratch, count, 0.99);
    target.maxMs = accurateMax;
    target.onePercentLowFps = worstAvgMs > 0 ? 1000 / worstAvgMs : 0;
    target.jankOver33ms = Math.max(0, jankOver33ms);
    target.jankOver50ms = Math.max(0, jankOver50ms);
    target.jankOver100ms = Math.max(0, jankOver100ms);
    target.droppedFramesEstimate = Math.max(0, droppedFramesEstimate);
    target.totalMs = totalMs;
    return /** @type {FrameStatsSnapshot} */ (target);
  }

  function reset() {
    samples.fill(0);
    scratch.fill(0);
    writeIndex = 0;
    count = 0;
    totalMs = 0;
    maxMs = 0;
    jankOver33ms = 0;
    jankOver50ms = 0;
    jankOver100ms = 0;
    droppedFramesEstimate = 0;
  }

  return {
    recordFrame,
    getSnapshot,
    reset,
    get capacity() {
      return capacity;
    },
    get size() {
      return count;
    }
  };
}
