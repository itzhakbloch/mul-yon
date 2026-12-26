/**
 * Renderer info snapshot normalizer and round-trip leak tracker.
 * Duck-typed: works with Three.js renderer.info or plain objects in Node tests.
 * @module diag/renderer-probe
 */

/**
 * @typedef {Object} RendererSnapshot
 * @property {number} calls
 * @property {number} triangles
 * @property {number} lines
 * @property {number} points
 * @property {number} geometries
 * @property {number} textures
 * @property {number} programs
 * @property {number|null} jsHeapUsedBytes
 * @property {Record<string, unknown>|null} scheduler
 * @property {number|null} timestampMs
 */

/**
 * @typedef {Object} LeakDelta
 * @property {string} label
 * @property {string|null} baselineLabel
 * @property {number} geometriesDelta
 * @property {number} texturesDelta
 * @property {number} programsDelta
 * @property {number|null} jsHeapUsedBytesDelta
 * @property {string[]} warnings
 * @property {RendererSnapshot} baseline
 * @property {RendererSnapshot} current
 */

/**
 * @param {unknown} value
 * @returns {number}
 */
function toCount(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * @returns {number|null}
 */
function readJsHeapUsedBytes() {
  try {
    const perf = globalThis.performance;
    const memory = perf && typeof perf === "object" ? /** @type {any} */ (perf).memory : null;
    const used = memory && typeof memory === "object" ? memory.usedJSHeapSize : null;
    return typeof used === "number" && Number.isFinite(used) && used >= 0 ? used : null;
  } catch {
    return null;
  }
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>|null}
 */
function normalizeSchedulerStats(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "number" || typeof entry === "string" || typeof entry === "boolean" || entry === null) {
      out[key] = entry;
    }
  }
  return out;
}

/**
 * Normalize a Three.js-like renderer.info object into a stable JSON-safe snapshot.
 * @param {unknown} rendererInfo
 * @param {{ getSchedulerStats?: (() => Record<string, unknown> | null) | null, timestampMs?: number | null, includeHeap?: boolean }} [options]
 * @returns {RendererSnapshot}
 */
export function normalizeRendererInfo(rendererInfo, options = {}) {
  const info = rendererInfo && typeof rendererInfo === "object" ? /** @type {any} */ (rendererInfo) : null;
  const memory = info && typeof info.memory === "object" ? info.memory : null;
  const render = info && typeof info.render === "object" ? info.render : null;
  const programs = Array.isArray(info?.programs) ? info.programs.length : toCount(info?.programs);

  let scheduler = null;
  if (typeof options.getSchedulerStats === "function") {
    try {
      scheduler = normalizeSchedulerStats(options.getSchedulerStats());
    } catch {
      scheduler = null;
    }
  }

  const timestampMs = typeof options.timestampMs === "number" && Number.isFinite(options.timestampMs)
    ? options.timestampMs
    : null;

  return {
    calls: toCount(render?.calls),
    triangles: toCount(render?.triangles),
    lines: toCount(render?.lines),
    points: toCount(render?.points),
    geometries: toCount(memory?.geometries),
    textures: toCount(memory?.textures),
    programs,
    jsHeapUsedBytes: options.includeHeap === false ? null : readJsHeapUsedBytes(),
    scheduler,
    timestampMs
  };
}

/**
 * @param {RendererSnapshot | null | undefined} snapshot
 * @returns {RendererSnapshot}
 */
function cloneSnapshot(snapshot) {
  const s = snapshot && typeof snapshot === "object" ? snapshot : normalizeRendererInfo(null, { includeHeap: false });
  return {
    calls: toCount(s.calls),
    triangles: toCount(s.triangles),
    lines: toCount(s.lines),
    points: toCount(s.points),
    geometries: toCount(s.geometries),
    textures: toCount(s.textures),
    programs: toCount(s.programs),
    jsHeapUsedBytes: typeof s.jsHeapUsedBytes === "number" && Number.isFinite(s.jsHeapUsedBytes) ? s.jsHeapUsedBytes : null,
    scheduler: s.scheduler && typeof s.scheduler === "object" ? { ...s.scheduler } : null,
    timestampMs: typeof s.timestampMs === "number" && Number.isFinite(s.timestampMs) ? s.timestampMs : null
  };
}

/**
 * @typedef {Object} LeakTrackerOptions
 * @property {number} [geometryDeltaThreshold]
 * @property {number} [textureDeltaThreshold]
 * @property {number} [programDeltaThreshold]
 * @property {number} [heapDeltaBytesThreshold]
 */

/**
 * Create a round-trip leak tracker for renderer snapshots.
 * @param {LeakTrackerOptions} [options]
 */
export function createLeakTracker(options = {}) {
  const geometryDeltaThreshold = Number.isFinite(options.geometryDeltaThreshold) ? options.geometryDeltaThreshold : 0;
  const textureDeltaThreshold = Number.isFinite(options.textureDeltaThreshold) ? options.textureDeltaThreshold : 0;
  const programDeltaThreshold = Number.isFinite(options.programDeltaThreshold) ? options.programDeltaThreshold : 0;
  const heapDeltaBytesThreshold = Number.isFinite(options.heapDeltaBytesThreshold) ? options.heapDeltaBytesThreshold : null;

  /** @type {Map<string, { label: string, snapshot: RendererSnapshot }>} */
  const baselines = new Map();

  function markBaseline(label, snapshot) {
    const key = String(label || "default");
    const entry = { label: key, snapshot: cloneSnapshot(snapshot) };
    baselines.set(key, entry);
    return cloneSnapshot(entry.snapshot);
  }

  /**
   * @param {string} label
   * @param {RendererSnapshot} snapshot
   * @returns {LeakDelta}
   */
  function compare(label, snapshot) {
    const key = String(label || "default");
    const baseline = baselines.get(key);
    const current = cloneSnapshot(snapshot);
    const base = baseline ? baseline.snapshot : cloneSnapshot(normalizeRendererInfo(null, { includeHeap: false }));
    const geometriesDelta = current.geometries - base.geometries;
    const texturesDelta = current.textures - base.textures;
    const programsDelta = current.programs - base.programs;
    const jsHeapUsedBytesDelta = current.jsHeapUsedBytes !== null && base.jsHeapUsedBytes !== null
      ? current.jsHeapUsedBytes - base.jsHeapUsedBytes
      : null;

    /** @type {string[]} */
    const warnings = [];
    if (!baseline) {
      warnings.push(`No baseline marked for "${key}".`);
    }
    if (geometriesDelta > geometryDeltaThreshold) {
      warnings.push(`Geometry leak suspect: +${geometriesDelta} geometries (threshold ${geometryDeltaThreshold}).`);
    }
    if (texturesDelta > textureDeltaThreshold) {
      warnings.push(`Texture leak suspect: +${texturesDelta} textures (threshold ${textureDeltaThreshold}).`);
    }
    if (programsDelta > programDeltaThreshold) {
      warnings.push(`Program leak suspect: +${programsDelta} programs (threshold ${programDeltaThreshold}).`);
    }
    if (heapDeltaBytesThreshold !== null && jsHeapUsedBytesDelta !== null && jsHeapUsedBytesDelta > heapDeltaBytesThreshold) {
      warnings.push(`Heap growth suspect: +${jsHeapUsedBytesDelta} bytes (threshold ${heapDeltaBytesThreshold}).`);
    }

    return {
      label: key,
      baselineLabel: baseline ? baseline.label : null,
      geometriesDelta,
      texturesDelta,
      programsDelta,
      jsHeapUsedBytesDelta,
      warnings,
      baseline: base,
      current
    };
  }

  function getBaseline(label) {
    const key = String(label || "default");
    const entry = baselines.get(key);
    return entry ? cloneSnapshot(entry.snapshot) : null;
  }

  function clear(label) {
    if (label === undefined) {
      baselines.clear();
      return;
    }
    baselines.delete(String(label || "default"));
  }

  return {
    markBaseline,
    compare,
    getBaseline,
    clear
  };
}
