/**
 * Opt-in runtime performance telemetry orchestrator for Three.js-style scenes.
 * Disabled by default; zero DOM/Three.js dependencies.
 * @module diag/perf-telemetry
 */

import { createFrameStats } from "./frame-stats.js";
import { createLeakTracker, normalizeRendererInfo } from "./renderer-probe.js";

const PERF_QUERY_RE = /(?:^|[?&])perf=(?:1|true)(?:&|$)/i;

const SCENE_TEXTURE_MATERIAL_KEYS = Object.freeze([
  "map",
  "alphaMap",
  "aoMap",
  "bumpMap",
  "displacementMap",
  "emissiveMap",
  "envMap",
  "lightMap",
  "metalnessMap",
  "normalMap",
  "roughnessMap",
  "clearcoatMap",
  "clearcoatNormalMap",
  "clearcoatRoughnessMap",
  "iridescenceMap",
  "iridescenceThicknessMap",
  "sheenColorMap",
  "sheenRoughnessMap",
  "specularColorMap",
  "specularIntensityMap",
  "thicknessMap",
  "transmissionMap",
  "gradientMap",
  "matcap"
]);

function readTextureDims(tex) {
  const image = tex?.image || tex?.source?.data || null;
  const width = Number.isFinite(image?.width) ? Math.max(0, image.width)
    : Number.isFinite(image?.naturalWidth) ? Math.max(0, image.naturalWidth)
      : Number.isFinite(tex?.width) ? Math.max(0, tex.width) : 0;
  const height = Number.isFinite(image?.height) ? Math.max(0, image.height)
    : Number.isFinite(image?.naturalHeight) ? Math.max(0, image.naturalHeight)
      : Number.isFinite(tex?.height) ? Math.max(0, tex.height) : 0;
  return { width: Math.ceil(width), height: Math.ceil(height) };
}

function classifySceneTexture(tex, kindHint = null) {
  if (kindHint === "shadowMap") return "shadowMap";
  if (kindHint === "hdrPmremRenderTarget") return "hdrPmremRenderTarget";
  if (tex.isRenderTargetTexture || tex.isDepthTexture || tex.isCubeTexture) return "hdrPmremRenderTarget";
  if (tex.mapping === 303 || tex.mapping === 306) return "hdrPmremRenderTarget";
  const texName = typeof tex.name === "string" ? tex.name : "";
  if (texName && /pmrem|hdr|env/i.test(texName)) return "hdrPmremRenderTarget";

  const image = tex.image || tex.source?.data || null;
  const ctorName = typeof image?.constructor?.name === "string" ? image.constructor.name : "";
  if (
    tex.isCanvasTexture === true
    || typeof image?.getContext === "function"
    || image?.tagName === "CANVAS"
    || ctorName.includes("Canvas")
  ) {
    return "proceduralCanvas";
  }

  if (
    tex.isCompressedTexture === true
    || (typeof image?.src === "string" && image.src.length > 0)
    || (typeof image?.currentSrc === "string" && image.currentSrc.length > 0)
    || (Number.isFinite(image?.naturalWidth) && image.naturalWidth > 0)
    || image?.tagName === "IMG"
    || ctorName === "ImageBitmap"
    || ctorName === "HTMLImageElement"
    || typeof tex.userData?.mimeType === "string"
  ) {
    return "loadedImageOrGlb";
  }

  return "other";
}

function resolveTextureLabel(tex, kind) {
  if (typeof tex?.name === "string" && tex.name.trim()) return tex.name.trim();
  const image = tex?.image || tex?.source?.data || null;
  const rawSrc = typeof image?.currentSrc === "string" && image.currentSrc
    ? image.currentSrc
    : (typeof image?.src === "string" ? image.src : "");
  if (rawSrc && !rawSrc.startsWith("data:")) {
    const clean = rawSrc.split("?")[0].split("#")[0];
    const parts = clean.split("/");
    const tail = parts[parts.length - 1];
    if (tail) return tail;
  }
  return kind;
}

function estimateSceneTextureBytes(tex, width, height) {
  if (width <= 0 || height <= 0) return 0;
  const base = width * height * 4;
  return tex?.generateMipmaps === false ? base : Math.ceil((base * 4) / 3);
}

function countGeometryTriangles(geometry) {
  if (!geometry || typeof geometry !== "object") return 0;
  const indexCount = Number.isFinite(geometry.index?.count) ? geometry.index.count : 0;
  const posCount = Number.isFinite(geometry.attributes?.position?.count) ? geometry.attributes.position.count : 0;
  const totalVertices = indexCount > 0 ? indexCount : posCount;
  if (totalVertices <= 0) return 0;
  const drawRange = geometry.drawRange;
  let effectiveVertices = totalVertices;
  if (drawRange && Number.isFinite(drawRange.count) && drawRange.count !== Infinity) {
    const start = Number.isFinite(drawRange.start) && drawRange.start > 0 ? drawRange.start : 0;
    const remaining = Math.max(0, totalVertices - start);
    effectiveVertices = Math.min(remaining, Math.max(0, drawRange.count));
  }
  return Math.floor(effectiveVertices / 3);
}

function isTextureLike(value) {
  return Boolean(value) && typeof value === "object" && (value.isTexture === true || "image" in value || value.isRenderTargetTexture === true || value.isDepthTexture === true);
}

/**
 * Inspect a Three.js-like scene graph and return a compact JSON-safe breakdown.
 * Zero DOM or Three.js imports.
 * @param {any} scene
 * @param {{ world?: string | null, topRepeatedLimit?: number, topTexturesLimit?: number }} [options]
 */
export function inspectSceneBreakdown(scene, {
  world = null,
  topRepeatedLimit = 15,
  topTexturesLimit = 10
} = {}) {
  if (!scene || typeof scene !== "object") return null;

  const meshes = {
    visible: 0,
    hidden: 0,
    instanced: 0,
    totalInstances: 0,
    drawEquivalent: 0,
    shadowCasting: 0,
    triangles: 0
  };
  const groupStats = new Map();
  const seenTextures = new Map();
  const lights = {
    total: 0,
    shadowCasting: 0,
    byType: Object.create(null)
  };

  function recordTexture(tex, kindHint = null) {
    if (!tex || typeof tex !== "object") return;
    const key = typeof tex.uuid === "string" && tex.uuid.length > 0 ? tex.uuid : tex;
    const kind = classifySceneTexture(tex, kindHint);
    const existing = seenTextures.get(key);
    if (existing) {
      // Preserve the more specific classification when the same texture is seen again.
      if (kindHint === "shadowMap" && existing.kind !== "shadowMap") {
        existing.kind = "shadowMap";
      } else if (kindHint === "hdrPmremRenderTarget" && existing.kind !== "hdrPmremRenderTarget" && existing.kind !== "shadowMap") {
        existing.kind = "hdrPmremRenderTarget";
      }
      return;
    }
    const { width, height } = readTextureDims(tex);
    seenTextures.set(key, {
      name: resolveTextureLabel(tex, kind),
      kind,
      width,
      height,
      estimatedBytes: estimateSceneTextureBytes(tex, width, height)
    });
  }

  function recordMaterialTextures(material) {
    if (!material || typeof material !== "object") return;
    for (let i = 0; i < SCENE_TEXTURE_MATERIAL_KEYS.length; i += 1) {
      const tex = material[SCENE_TEXTURE_MATERIAL_KEYS[i]];
      if (tex && typeof tex === "object") recordTexture(tex, null);
    }
    if (material.uniforms && typeof material.uniforms === "object") {
      for (const uniform of Object.values(material.uniforms)) {
        const val = uniform && typeof uniform === "object" ? uniform.value : null;
        if (Array.isArray(val)) {
          for (let i = 0; i < val.length; i += 1) {
            if (isTextureLike(val[i])) recordTexture(val[i], null);
          }
        } else if (isTextureLike(val)) {
          recordTexture(val, null);
        }
      }
    }
  }

  if (scene.environment && typeof scene.environment === "object") {
    recordTexture(scene.environment, "hdrPmremRenderTarget");
  }
  if (scene.background && typeof scene.background === "object" && isTextureLike(scene.background)) {
    recordTexture(scene.background, "hdrPmremRenderTarget");
  }

  function visit(node, ancestorVisible, brooklynAncestor, nearestNamedAncestor) {
    if (!node || typeof node !== "object") return;
    const visible = ancestorVisible && node.visible !== false;
    const nodeName = typeof node.name === "string" && node.name.trim() ? node.name.trim() : "";
    const nextBrooklyn = nodeName.startsWith("brooklyn-") ? nodeName : brooklynAncestor;
    const nextNamed = nodeName || nearestNamedAncestor;

    const isLight = node.isLight === true || (typeof node.type === "string" && /Light$/.test(node.type));
    if (isLight && visible) {
      lights.total += 1;
      const lightType = typeof node.type === "string" && node.type
        ? node.type
        : (node.isDirectionalLight ? "DirectionalLight"
          : node.isHemisphereLight ? "HemisphereLight"
            : node.isPointLight ? "PointLight"
              : node.isSpotLight ? "SpotLight"
                : node.isAmbientLight ? "AmbientLight"
                  : "Light");
      lights.byType[lightType] = (lights.byType[lightType] || 0) + 1;
      if (node.castShadow === true) lights.shadowCasting += 1;
      if (node.shadow?.map?.texture) recordTexture(node.shadow.map.texture, "shadowMap");
      else if (node.shadow?.map) recordTexture(node.shadow.map, "shadowMap");
      if (node.shadow?.mapPass?.texture) recordTexture(node.shadow.mapPass.texture, "shadowMap");
      else if (node.shadow?.mapPass) recordTexture(node.shadow.mapPass, "shadowMap");
    }

    if (node.isMesh === true || node.isInstancedMesh === true) {
      if (!visible) {
        meshes.hidden += 1;
      } else {
        meshes.visible += 1;
        const isInstanced = node.isInstancedMesh === true;
        const instanceCount = isInstanced && Number.isFinite(node.count) ? Math.max(0, Math.floor(node.count)) : 1;
        if (isInstanced) {
          meshes.instanced += 1;
          meshes.totalInstances += instanceCount;
        }
        const geo = node.geometry;
        const isMultiMat = Array.isArray(node.material);
        const drawCalls = isInstanced && instanceCount <= 0
          ? 0
          : (isMultiMat && Array.isArray(geo?.groups) && geo.groups.length > 0 ? geo.groups.length : 1);
        const triangles = countGeometryTriangles(geo) * (isInstanced ? instanceCount : 1);
        meshes.drawEquivalent += drawCalls;
        meshes.triangles += triangles;
        if (node.castShadow === true) meshes.shadowCasting += 1;

        const label = nextBrooklyn
          || nodeName
          || nextNamed
          || (typeof geo?.name === "string" && geo.name.trim())
          || (typeof geo?.type === "string" && geo.type.trim())
          || "unnamed-mesh";
        let stat = groupStats.get(label);
        if (!stat) {
          stat = { name: label, count: 0, drawCalls: 0, triangles: 0, instanced: 0 };
          groupStats.set(label, stat);
        }
        stat.count += 1;
        stat.drawCalls += drawCalls;
        stat.triangles += triangles;
        if (isInstanced) stat.instanced += 1;

        if (isMultiMat) {
          for (let i = 0; i < node.material.length; i += 1) recordMaterialTextures(node.material[i]);
        } else if (node.material) {
          recordMaterialTextures(node.material);
        }
      }
    }

    if (Array.isArray(node.children)) {
      for (let i = 0; i < node.children.length; i += 1) {
        visit(node.children[i], visible, nextBrooklyn, nextNamed);
      }
    }
  }

  visit(scene, true, "", "");

  const topRepeated = [...groupStats.values()]
    .sort((a, b) => (b.drawCalls - a.drawCalls) || (b.triangles - a.triangles) || (b.count - a.count) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .slice(0, Math.max(1, topRepeatedLimit));

  const byKind = {
    proceduralCanvas: 0,
    loadedImageOrGlb: 0,
    hdrPmremRenderTarget: 0,
    shadowMap: 0,
    other: 0
  };
  let estimatedBytes = 0;
  const sizedTextures = [];
  for (const entry of seenTextures.values()) {
    byKind[entry.kind] = (byKind[entry.kind] || 0) + 1;
    estimatedBytes += entry.estimatedBytes;
    if (entry.width > 0 && entry.height > 0) sizedTextures.push(entry);
  }
  sizedTextures.sort((a, b) => (b.width * b.height) - (a.width * a.height) || b.estimatedBytes - a.estimatedBytes);
  const largest = sizedTextures.slice(0, Math.max(1, topTexturesLimit));

  return {
    world: typeof world === "string" && world.trim() ? world.trim() : null,
    meshes,
    topRepeated,
    textures: {
      total: seenTextures.size,
      byKind,
      estimatedBytes,
      largest
    },
    lights: {
      total: lights.total,
      shadowCasting: lights.shadowCasting,
      byType: { ...lights.byType }
    }
  };
}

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
