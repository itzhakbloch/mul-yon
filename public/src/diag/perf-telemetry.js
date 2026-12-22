/**
 * Opt-in runtime performance telemetry orchestrator for Three.js-style scenes.
 * Disabled by default; zero DOM/Three.js dependencies.
 * @module diag/perf-telemetry
 */

import { createFrameStats } from "./frame-stats.js";
import { createLeakTracker, normalizeRendererInfo } from "./renderer-probe.js";

const PERF_QUERY_RE = /(?:^|[?&])perf=(?:1|true)(?:&|$)/i;

/**
 * @param {string} [searchString]
 * @returns {boolean}
 */
export function shouldEnableTelemetry(searchString) {
  if (typeof searchString !== "string") return false;
  const trimmed = searchString.trim();
  if (!trimmed) return false;
  const normalized = trimmed.startsWith("?") || trimmed.startsWith("&") ? trimmed : `?${trimmed}`;
  return PERF_QUERY_RE.test(normalized);
}

/**
 * @returns {number}
 */
function defaultNow() {
  const perf = globalThis.performance;
  if (perf && typeof perf.now === "function") return perf.now();
  return Date.now();
}

function noopFalse() {
  return false;
}
function noopNull() {
  return null;
}
function noopUndefined() {}
function noopReport() {
  return {
    enabled: false,
    frame: null,
    renderer: null,
    checkpoints: [],
    leaks: [],
    meta: { disabled: true }
  };
}

/**
 * @typedef {Object} PerfTelemetryOptions
 * @property {boolean} [enabled]
 * @property {string} [search]
 * @property {number} [capacity]
 * @property {() => number} [now]
 * @property {boolean} [attachGlobal]
 * @property {Record<string, any>|null} [host]
 * @property {string} [globalKey]
 * @property {() => Record<string, unknown> | null} [getSchedulerStats]
 * @property {{ geometryDeltaThreshold?: number, textureDeltaThreshold?: number, programDeltaThreshold?: number, heapDeltaBytesThreshold?: number }} [leakThresholds]
 */

function createDisabledTelemetry() {
  let disposed = false;
  return {
    enabled: false,
    beginFrame: noopUndefined,
    endFrame: noopFalse,
    recordFrame: noopFalse,
    captureRenderer: noopNull,
    markWorldBaseline: noopNull,
    checkWorldReturn: noopNull,
    exportReport: noopReport,
    dispose() {
      disposed = true;
    },
    get disposed() {
      return disposed;
    }
  };
}

/**
 * Create a perf telemetry orchestrator.
 * @param {PerfTelemetryOptions} [options]
 */
export function createPerfTelemetry(options = {}) {
  const enabled = options.enabled === true || shouldEnableTelemetry(options.search);
  if (!enabled) return createDisabledTelemetry();

  const now = typeof options.now === "function" ? options.now : defaultNow;
  const frameStats = createFrameStats({ capacity: options.capacity });
  const leakTracker = createLeakTracker(options.leakThresholds || {});
  const globalKey = typeof options.globalKey === "string" && options.globalKey.trim()
    ? options.globalKey.trim()
    : "__mulYonPerfTelemetry";
  const host = options.host && typeof options.host === "object" ? options.host : null;

  /** @type {number|null} */
  let frameStartMs = null;
  /** @type {RendererSnapshot|null} */
  let lastRenderer = null;
  /** @type {Array<{ label: string, snapshot: RendererSnapshot }>} */
  const checkpoints = [];
  /** @type {Array<ReturnType<typeof leakTracker.compare>>} */
  const leaks = [];
  let disposed = false;
  let attachedGlobal = false;

  function attachGlobalIfRequested() {
    if (!options.attachGlobal || !host || attachedGlobal) return;
    try {
      host[globalKey] = api;
      attachedGlobal = true;
    } catch {
      // Ignore host assignment failures (frozen globals / non-extensible hosts).
    }
  }

  function detachGlobalIfOwned() {
    if (!attachedGlobal || !host) return;
    try {
      if (host[globalKey] === api) {
        delete host[globalKey];
      }
    } catch {
      // Ignore cleanup failures.
    }
    attachedGlobal = false;
  }

  function beginFrame() {
    if (disposed) return;
    frameStartMs = now();
  }

  function endFrame() {
    if (disposed || frameStartMs === null) return false;
    const endMs = now();
    const dtMs = endMs - frameStartMs;
    frameStartMs = null;
    return frameStats.recordFrame(dtMs);
  }

  function recordFrame(dtMs) {
    if (disposed) return false;
    return frameStats.recordFrame(dtMs);
  }

  function captureRenderer(rendererInfo, captureOptions = {}) {
    if (disposed) return null;
    lastRenderer = normalizeRendererInfo(rendererInfo, {
      getSchedulerStats: typeof captureOptions.getSchedulerStats === "function"
        ? captureOptions.getSchedulerStats
        : options.getSchedulerStats,
      timestampMs: typeof captureOptions.timestampMs === "number" ? captureOptions.timestampMs : now(),
      includeHeap: captureOptions.includeHeap !== false
    });
    return lastRenderer;
  }

  function markWorldBaseline(label, rendererInfo, captureOptions = {}) {
    if (disposed) return null;
    const snapshot = rendererInfo && typeof rendererInfo === "object" && "geometries" in rendererInfo
      ? /** @type {RendererSnapshot} */ (rendererInfo)
      : captureRenderer(rendererInfo, captureOptions);
    const normalized = snapshot && typeof snapshot === "object" && "textures" in snapshot
      ? snapshot
      : normalizeRendererInfo(rendererInfo, { getSchedulerStats: options.getSchedulerStats, timestampMs: now() });
    const stored = leakTracker.markBaseline(label, normalized);
    checkpoints.push({ label: String(label || "default"), snapshot: stored });
    return stored;
  }

  function checkWorldReturn(label, rendererInfo, captureOptions = {}) {
    if (disposed) return null;
    const snapshot = rendererInfo && typeof rendererInfo === "object" && "geometries" in rendererInfo && "textures" in rendererInfo && "calls" in rendererInfo
      ? /** @type {RendererSnapshot} */ (rendererInfo)
      : captureRenderer(rendererInfo, captureOptions);
    const normalized = snapshot && typeof snapshot === "object" && "textures" in snapshot
      ? snapshot
      : normalizeRendererInfo(rendererInfo, { getSchedulerStats: options.getSchedulerStats, timestampMs: now() });
    const delta = leakTracker.compare(label, normalized);
    leaks.push(delta);
    return delta;
  }

  function exportReport() {
    const frame = frameStats.getSnapshot({});
    return {
      enabled: true,
      frame,
      renderer: lastRenderer ? { ...lastRenderer, scheduler: lastRenderer.scheduler ? { ...lastRenderer.scheduler } : null } : null,
      checkpoints: checkpoints.map((entry) => ({
        label: entry.label,
        snapshot: { ...entry.snapshot, scheduler: entry.snapshot.scheduler ? { ...entry.snapshot.scheduler } : null }
      })),
      leaks: leaks.map((entry) => ({
        ...entry,
        warnings: entry.warnings.slice(),
        baseline: { ...entry.baseline, scheduler: entry.baseline.scheduler ? { ...entry.baseline.scheduler } : null },
        current: { ...entry.current, scheduler: entry.current.scheduler ? { ...entry.current.scheduler } : null }
      })),
      meta: {
        disabled: false,
        disposed,
        checkpointCount: checkpoints.length,
        leakCheckCount: leaks.length,
        globalKey: attachedGlobal ? globalKey : null
      }
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    frameStartMs = null;
    detachGlobalIfOwned();
  }

  const api = {
    enabled: true,
    beginFrame,
    endFrame,
    recordFrame,
    captureRenderer,
    markWorldBaseline,
    checkWorldReturn,
    exportReport,
    dispose,
    get disposed() {
      return disposed;
    }
  };

  attachGlobalIfRequested();
  return api;
}
