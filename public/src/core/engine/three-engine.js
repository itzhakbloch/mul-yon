// Lazy-loaded side-by-side Three.js WebGL2 engine adapter for Stage 2A & 2B.
// Supports ocean (harbor-reef-dive), space (solar-orbit), and Brooklyn street PBR
// (atlantic-ave & greenpoint) with cannon-es physics.

import * as THREE from "three";
import * as CANNON from "cannon-es";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { Sky } from "three/addons/objects/Sky.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import {
  buildWorldPackageIndex,
  loadWorldPackageModule,
  resolvePackageForWorld
} from "../worlds/world-package-loader.js";
import {
  QUALITY_TIER_IDS,
  QUALITY_STORAGE_KEY,
  createQualityAutoScaler,
  detectInitialQualityTier,
  getQualityTierKnobs,
  normalizeQualityMode,
  resolveAutoUpgradeMaxTier,
  resolveQualityPixelRatioCap
} from "./quality-profile.js";
import { computeCappedDpr, getMemorySnapshot } from "./disposal.js";
import { createPerfTelemetry, inspectSceneBreakdown, shouldEnableTelemetry } from "../diag/perf-telemetry.js";

const PERF_GLOBAL_KEY = "__mulYonPerfTelemetry";

function resolveWorldLabel(data) {
  const candidate = data?.id || data?.environment || data?.name;
  return typeof candidate === "string" && candidate.trim() ? candidate.trim() : "unknown-world";
}

export function createThreeEngine({ shell, actions = {}, now = null } = {}) {
  const perfSearch = typeof window !== "undefined" && typeof window.location?.search === "string"
    ? window.location.search
    : (typeof globalThis.location?.search === "string" ? globalThis.location.search : "");
  const perfEnabled = shouldEnableTelemetry(perfSearch);
  const readNowMs = typeof now === "function"
    ? now
    : () => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now());
  const perfTelemetry = createPerfTelemetry({
    enabled: perfEnabled,
    attachGlobal: false,
    getSchedulerStats: () => activeAdapter?.getStreamStats?.() ?? null
  });
  const seenWorldBaselines = new Set();
  let activeWorldLabel = null;
  let lastPerfNowMs = null;
  let lastPerfRafTimeMs = null;
  let perfHandle = null;

  function resetPerfFrameClock() {
    lastPerfNowMs = null;
    lastPerfRafTimeMs = null;
  }

  function getSceneBreakdown() {
    if (!perfTelemetry.enabled || !activeAdapter?.scene) return null;
    return inspectSceneBreakdown(activeAdapter.scene, { world: activeWorldLabel });
  }

  if (perfTelemetry.enabled && typeof window !== "undefined" && window) {
    perfHandle = Object.freeze({
      enabled: true,
      exportReport: () => {
        captureTelemetryRenderer();
        return perfTelemetry.exportReport();
      },
      getMemoryInfo: () => getMemoryInfo(),
      getSceneBreakdown: () => getSceneBreakdown()
    });
    try {
      window[PERF_GLOBAL_KEY] = perfHandle;
    } catch {
      perfHandle = null;
    }
  }
  const coarsePointerQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(pointer: coarse)")
    : null;
  const reducedMotionQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  let reducedMotionOverride = null;
  let qualityMode = "auto";
  let effectiveQualityTier = "high";
  let qualityScale = 1.0;
  let qualityAutoScaler = null;
  let skipNextQualityFrame = false;

  function onCoarsePointerChange() {
    resize();
  }
  function onReducedMotionChange() {
    if (reducedMotionOverride === null) {
      activeAdapter?.setReducedMotion?.(Boolean(reducedMotionQuery?.matches));
    }
  }
  coarsePointerQuery?.addEventListener?.("change", onCoarsePointerChange);
  reducedMotionQuery?.addEventListener?.("change", onReducedMotionChange);

  const canvas = document.createElement("canvas");
  canvas.id = "world-three";
  canvas.setAttribute("aria-label", "Three-dimensional expansion world");
  canvas.tabIndex = 0;
  canvas.hidden = true;
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.outline = "none";
  canvas.style.touchAction = "none";
  canvas.style.zIndex = "0";

  const existingCanvas = shell?.querySelector?.("#world") ?? null;
  if (existingCanvas && existingCanvas.parentNode) {
    existingCanvas.parentNode.insertBefore(canvas, existingCanvas.nextSibling);
  } else if (shell?.appendChild) {
    shell.appendChild(canvas);
  }

  let renderer = null;
  let initError = null;
  let supported = false;
  let contextLost = false;
  const qualityFrameMeta = { hidden: false };
  let activeAdapter = null;
  let activePackage = null;
  let loadGeneration = 0;
  let packageIndex = buildWorldPackageIndex([]);
  let currentDpr = 1;
  let lastCanvasWidth = 0;
  let lastCanvasHeight = 0;
  let resizeObserver = null;
  let dprQuery = null;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: coarsePointerQuery?.matches ? "default" : "high-performance",
      alpha: false
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    supported = true;
  } catch (error) {
    initError = error instanceof Error ? error.message : String(error);
    canvas.hidden = true;
    supported = false;
  }

  if (supported) {
    observeCanvasSize();
    watchDevicePixelRatio();
    canvas.addEventListener?.("webglcontextlost", onContextLost, false);
    canvas.addEventListener?.("webglcontextrestored", onContextRestored, false);
  }

  function onContextLost(event) {
    event?.preventDefault?.();
    contextLost = true;
  }

  function onContextRestored() {
    contextLost = false;
    if (!renderer || !supported) return;
    resetRendererState();
    resize(activeAdapter?.camera ?? null);
  }

  function resize(camera = activeAdapter?.camera ?? null) {
    if (!renderer || !supported) return;
    const width = Math.max(1, canvas.clientWidth || shell?.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, canvas.clientHeight || shell?.clientHeight || window.innerHeight || 720);
    lastCanvasWidth = width;
    lastCanvasHeight = height;
    const coarsePointer = Boolean(coarsePointerQuery?.matches);
    const tierCap = resolveQualityPixelRatioCap({ tier: effectiveQualityTier, coarsePointer });
    currentDpr = Math.min(tierCap, computeCappedDpr({
      devicePixelRatio: window.devicePixelRatio || 1,
      coarsePointer,
      qualityScale
    }));
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(width, height, false);
    const targetCamera = camera ?? activeAdapter?.camera ?? null;
    if (targetCamera) {
      // The projection aspect must always match the live CSS box: a stale
      // aspect is what smears the whole street sideways after any layout or
      // device-pixel-ratio change. Never hardcode 16/9 here.
      // (static guard pattern: activeAdapter.camera.aspect = width / height)
      targetCamera.aspect = width / height;
      targetCamera.updateProjectionMatrix?.();
    }
  }

  // Browser zoom, monitor swaps, and devtools emulation can change DPR without
  // firing a window resize, so re-arm a resolution media query each time.
  function watchDevicePixelRatio() {
    if (typeof window.matchMedia !== "function") return;
    dprQuery?.removeEventListener?.("change", onDevicePixelRatioChange);
    dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    dprQuery.addEventListener?.("change", onDevicePixelRatioChange);
  }

  function onDevicePixelRatioChange() {
    resize();
    watchDevicePixelRatio();
  }

  function observeCanvasSize() {
    if (typeof ResizeObserver !== "function") return;
    resizeObserver?.disconnect?.();
    resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(canvas);
  }

  function unloadScene() {
    loadGeneration += 1;
    resetPerfFrameClock();
    skipNextQualityFrame = false;
    activeWorldLabel = null;
    if (activePackage) {
      try { activePackage.unmount?.(); } catch {}
      try { activePackage.dispose?.(); } catch {}
      activePackage = null;
      activeAdapter = null;
    } else if (activeAdapter) {
      activeAdapter.dispose();
      activeAdapter = null;
    }
    if (renderer) {
      renderer.renderLists?.dispose?.();
      renderer.shadowMap.needsUpdate = true;
      renderer.clear?.();
    }
    canvas.hidden = true;
    canvas.style.display = "none";
  }

  function registerWorldPackages(packageEntries = []) {
    packageIndex = buildWorldPackageIndex(packageEntries);
    return packageIndex;
  }

  function resolvePackageEntry(data, options = {}) {
    const idx = options.packageIndex || packageIndex;
    const hit = resolvePackageForWorld(idx, options.packageId || data);
    if (hit) return hit;
    // Fallback descriptor when a caller passes raw world data without pre-registering packages.
    const env = typeof data?.environment === "string" ? data.environment : "";
    if (env === "ocean") {
      return { id: "ocean-reef", packagePath: "packages/ocean-reef/world.json", entryRelPath: "packages/ocean-reef/index.js" };
    }
    if (env === "space") {
      return { id: "space-orbit", packagePath: "packages/space-orbit/world.json", entryRelPath: "packages/space-orbit/index.js" };
    }
    if (data?.street && Array.isArray(data?.buildings)) {
      return { id: "brooklyn-1984", packagePath: "packages/brooklyn-1984/world.json", entryRelPath: "packages/brooklyn-1984/index.js" };
    }
    return null;
  }

  async function buildPackageForWorld(data, options = {}) {
    const reducedMotion = reducedMotionOverride !== null
      ? reducedMotionOverride
      : Boolean(reducedMotionQuery?.matches);
    const coarsePointer = Boolean(coarsePointerQuery?.matches);
    const pkgRecord = resolvePackageEntry(data, options);
    if (!pkgRecord) {
      throw new Error(`Unsupported Three.js environment: ${String(data?.environment ?? "unknown")}`);
    }
    const baseURI = options.baseURI
      || (typeof document !== "undefined" && document.baseURI ? document.baseURI : "");
    const mod = await loadWorldPackageModule(pkgRecord, {
      baseURI,
      importImpl: options.importPackageImpl || null
    });
    const ctx = {
      THREE,
      CANNON,
      GLTFLoader,
      HDRLoader,
      Sky,
      SkeletonUtils,
      renderer,
      data,
      siblingData: options.siblingData ?? null,
      reducedMotion,
      coarsePointer,
      initialPose: options.initialPose ?? null,
      stateRef: options.stateRef ?? null,
      domRefs: options.domRefs ?? null,
      portalPolicy: options.portalPolicy ?? null,
      actions
    };
    let pkgInstance = null;
    try {
      pkgInstance = mod.createWorldPackage(ctx);
      if (!pkgInstance || (!pkgInstance.scene || !pkgInstance.camera)) {
        pkgInstance?.mount?.(ctx);
      }
      return pkgInstance;
    } catch (err) {
      // Dispose partially constructed adapter resources before propagating.
      disposeAdapter(pkgInstance);
      throw err;
    }
  }

  function disposeAdapter(adapter) {
    if (!adapter) return;
    try {
      adapter.unmount?.();
    } catch {
      // Best-effort unmount
    }
    try {
      adapter.dispose?.();
    } catch {
      // Adapter dispose is best-effort so a broken adapter does not block swap/teardown.
    }
  }

  function resetRendererState() {
    if (!renderer) return;
    renderer.renderLists?.dispose?.();
    renderer.shadowMap.needsUpdate = true;
    renderer.clear?.();
  }

  async function loadWorld(data, options = {}) {
    if (!supported || !renderer) {
      throw new Error(initError || "Three.js WebGL renderer is unavailable in this browser.");
    }

    // Build/validate the next WorldPackage before touching the active scene so a failed
    // load cannot blank the current world (P5-1 safe swap).
    const token = ++loadGeneration;
    let nextAdapter = null;
    try {
      nextAdapter = await buildPackageForWorld(data, options);
    } catch (err) {
      disposeAdapter(nextAdapter);
      throw err;
    }
    if (token !== loadGeneration || !renderer || !supported) {
      disposeAdapter(nextAdapter);
      return { aborted: true };
    }

    const previousAdapter = activePackage || activeAdapter;
    const previousLabel = activeWorldLabel;
    canvas.hidden = false;
    canvas.style.display = "block";

    // P5-1 safe swap with a single render: clear stale renderer state and render
    // nextAdapter BEFORE disposing previousAdapter. If first render/resize throws,
    // previousAdapter is still intact and restored below.
    try {
      resetRendererState();
      resize(nextAdapter.camera ?? null);
      nextAdapter?.setQualityKnobs?.(getQualityTierKnobs(effectiveQualityTier));
      renderer.render(nextAdapter.scene, nextAdapter.camera);
    } catch (err) {
      // New adapter failed during first render/resize; keep the previous scene intact.
      disposeAdapter(nextAdapter);
      activeAdapter = previousAdapter;
      activePackage = previousAdapter;
      activeWorldLabel = previousLabel;
      if (previousAdapter) {
        canvas.hidden = false;
        canvas.style.display = "block";
        try {
          resetRendererState();
          resize(previousAdapter.camera ?? null);
          renderer.render(previousAdapter.scene, previousAdapter.camera);
        } catch {
          // Previous adapter could not be restored to a rendered frame; leave it attached.
        }
      } else {
        canvas.hidden = true;
        canvas.style.display = "none";
      }
      throw err;
    }

    activeAdapter = nextAdapter;
    activePackage = nextAdapter;
    activeWorldLabel = resolveWorldLabel(data);
    skipNextQualityFrame = true;
    qualityAutoScaler?.beginWarmup?.();
    disposeAdapter(previousAdapter);

    if (perfTelemetry.enabled) {
      const worldLabel = activeWorldLabel;
      const snapshot = captureTelemetryRenderer();
      if (snapshot) {
        if (seenWorldBaselines.has(worldLabel)) {
          perfTelemetry.checkWorldReturn(worldLabel, snapshot);
        } else {
          seenWorldBaselines.add(worldLabel);
          perfTelemetry.markWorldBaseline(worldLabel, snapshot);
        }
      }
    }
    return activeAdapter.getDiagnostics();
  }

  function update(delta, time, controlInput = {}) {
    if (!supported || !renderer || !activeAdapter || contextLost) return;
    // ResizeObserver covers normal layout changes, but browser zoom, window
    // bounds under automation, and DPR emulation can move the CSS box without a
    // delivered observer callback. One integer compare per frame guarantees the
    // drawing buffer and projection aspect never stay mismatched (no smear).
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width > 0 && height > 0 && (width !== lastCanvasWidth || height !== lastCanvasHeight)) {
      resize();
    }
    activeAdapter.update(delta, time, controlInput);
    activeAdapter.beforeRender?.(renderer);
    renderer.render(activeAdapter.scene, activeAdapter.camera);
    if (qualityMode === "auto" && qualityAutoScaler) {
      if (skipNextQualityFrame) {
        skipNextQualityFrame = false;
      } else {
        const frameMs = Number.isFinite(delta) ? delta * 1000 : 0;
        qualityFrameMeta.hidden = typeof document !== "undefined" ? Boolean(document.hidden) : false;
        const res = qualityAutoScaler.recordFrame(frameMs, qualityFrameMeta);
        if (res?.changed) {
          applyQualityTier(res.tier, res.pixelRatioScale);
        }
      }
    }
    if (perfTelemetry.enabled) {
      const nowMs = readNowMs();
      const hasRafTime = Number.isFinite(time) && time > 0;
      if (lastPerfNowMs === null) {
        // Skip the initial rendered frame in live browser runs (where `time` is page uptime
        // or `delta` is clamped from load latency), while preserving synthetic 0-origin test
        // calls like update(0.016, 16) where `time === delta * 1000` and delta < 50ms.
        if (hasRafTime && Number.isFinite(delta) && delta > 0 && delta < 0.05 && Math.abs(time - delta * 1000) < 0.5) {
          perfTelemetry.recordFrame(delta * 1000);
        }
      } else {
        const wallDtMs = nowMs - lastPerfNowMs;
        const rafDtMs = hasRafTime && lastPerfRafTimeMs !== null && time > lastPerfRafTimeMs
          ? time - lastPerfRafTimeMs
          : 0;
        // Use real wall-clock delta in live runs (>= 0.5ms); fall back to un-clamped RAF timestamp
        // delta in synchronous Node tests where wall clock advances < 0.5ms between calls.
        const measuredDtMs = wallDtMs >= 0.5 ? wallDtMs : (rafDtMs > 0 ? rafDtMs : wallDtMs);
        if (Number.isFinite(measuredDtMs) && measuredDtMs > 0) {
          perfTelemetry.recordFrame(measuredDtMs);
        }
      }
      lastPerfNowMs = nowMs;
      lastPerfRafTimeMs = hasRafTime ? time : null;
    }
  }

  function releaseControls(eventName = "blur") {
    if (eventName === "blur" || eventName === "visibilitychange") {
      resetPerfFrameClock();
    }
    if (!activeAdapter) return;
    activeAdapter.update(0, 0, { event: eventName });
  }

  function handleKeyAction(code) {
    return activeAdapter ? activeAdapter.handleKeyAction(code) : false;
  }

  function handleEscape() {
    return activeAdapter && typeof activeAdapter.handleEscape === "function"
      ? activeAdapter.handleEscape()
      : false;
  }

  function setReducedMotion(flag) {
    reducedMotionOverride = flag === null ? null : Boolean(flag);
    const effective = reducedMotionOverride !== null
      ? reducedMotionOverride
      : Boolean(reducedMotionQuery?.matches);
    activeAdapter?.setReducedMotion?.(effective);
    return effective;
  }

  function getNearbyPrompt() {
    return activeAdapter ? activeAdapter.getNearbyPrompt() : null;
  }

  function getTelemetryText() {
    return activeAdapter ? activeAdapter.getTelemetryText() : "";
  }

  function triggerPortal(portalId) {
    return activeAdapter ? activeAdapter.triggerPortal(portalId) : false;
  }

  function triggerBoardingCutscene(kind) {
    return activeAdapter && typeof activeAdapter.triggerBoardingCutscene === "function"
      ? activeAdapter.triggerBoardingCutscene(kind)
      : { ok: false, reason: "No active cutscene adapter." };
  }

  function skipBoardingCutscene() {
    return activeAdapter && typeof activeAdapter.skipBoardingCutscene === "function"
      ? activeAdapter.skipBoardingCutscene()
      : false;
  }

  function captureTelemetryRenderer() {
    if (!perfTelemetry.enabled || !renderer) return null;
    const snap = getMemorySnapshot(renderer.info);
    return perfTelemetry.captureRenderer({
      memory: { geometries: snap.geometries, textures: snap.textures },
      render: {
        calls: snap.calls,
        triangles: snap.triangles,
        lines: Number.isFinite(renderer.info?.render?.lines) ? renderer.info.render.lines : 0,
        points: Number.isFinite(renderer.info?.render?.points) ? renderer.info.render.points : 0
      },
      programs: snap.programs
    });
  }

  function getPerfReport() {
    if (perfTelemetry.enabled) captureTelemetryRenderer();
    return perfTelemetry.exportReport();
  }

  function getMemoryInfo() {
    if (!renderer) {
      return { geometries: 0, textures: 0, programs: 0, calls: 0, triangles: 0, dpr: currentDpr };
    }
    return {
      ...getMemorySnapshot(renderer.info),
      dpr: currentDpr
    };
  }

  function getGlError() {
    if (!renderer) return 0;
    const gl = renderer.getContext();
    return gl && typeof gl.getError === "function" ? gl.getError() : 0;
  }

  function getLiveState() {
    return activeAdapter?.getLiveState?.() ?? null;
  }

  /**
   * Zero-allocation per-frame camera sync: writes position (x, y, z) and yaw/pitch
   * directly into caller-owned targets. Never touches gl.getError() or memory info.
   */
  function copyCameraState(outPosition, outAngles) {
    if (!activeAdapter || typeof activeAdapter.copyCameraState !== "function") return false;
    return activeAdapter.copyCameraState(outPosition, outAngles) !== false;
  }

  function setQaState(opts) {
    if (!activeAdapter || typeof activeAdapter.setQaState !== "function") return null;
    const diag = activeAdapter.setQaState(opts);
    if (renderer && activeAdapter.scene && activeAdapter.camera) {
      activeAdapter.beforeRender?.(renderer);
      renderer.render(activeAdapter.scene, activeAdapter.camera);
    }
    return diag;
  }

  function getDiagnostics() {
    const base = activeAdapter ? activeAdapter.getDiagnostics() : null;
    return {
      supported,
      initError,
      dpr: currentDpr,
      memory: getMemoryInfo(),
      glError: getGlError(),
      ...(base || {})
    };
  }

  function dispose() {
    if (perfHandle && typeof window !== "undefined" && window) {
      try {
        if (window[PERF_GLOBAL_KEY] === perfHandle) {
          delete window[PERF_GLOBAL_KEY];
        }
      } catch {
        // Ignore cleanup failures on frozen globals.
      }
    }
    perfHandle = null;
    resetPerfFrameClock();
    seenWorldBaselines.clear();
    perfTelemetry.dispose();
    coarsePointerQuery?.removeEventListener?.("change", onCoarsePointerChange);
    reducedMotionQuery?.removeEventListener?.("change", onReducedMotionChange);
    resizeObserver?.disconnect?.();
    resizeObserver = null;
    dprQuery?.removeEventListener?.("change", onDevicePixelRatioChange);
    dprQuery = null;
    canvas.removeEventListener?.("webglcontextlost", onContextLost, false);
    canvas.removeEventListener?.("webglcontextrestored", onContextRestored, false);
    contextLost = false;
    unloadScene();
    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
    if (canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }
  }

  function applyQualityTier(tier, nextScale = 1.0) {
    effectiveQualityTier = tier === "low" || tier === "medium" || tier === "high" ? tier : "medium";
    qualityScale = Math.max(0.75, Math.min(1.0, Number(nextScale) || 1.0));
    const knobs = getQualityTierKnobs(effectiveQualityTier);
    if (renderer?.shadowMap) {
      renderer.shadowMap.enabled = Boolean(knobs.shadowsEnabled);
      renderer.shadowMap.needsUpdate = true;
    }
    activeAdapter?.setQualityKnobs?.(knobs);
    resize();
    return { mode: qualityMode, effectiveTier: effectiveQualityTier, knobs };
  }

  function readUnmaskedRendererString() {
    if (!renderer || typeof renderer.getContext !== "function") return "";
    try {
      const gl = renderer.getContext();
      if (!gl || typeof gl.getParameter !== "function") return "";
      if (typeof gl.getExtension === "function") {
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        if (ext && typeof ext.UNMASKED_RENDERER_WEBGL === "number") {
          const unmasked = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
          if (typeof unmasked === "string" && unmasked) return unmasked;
        }
      }
      if (typeof gl.RENDERER === "number") {
        const fallback = gl.getParameter(gl.RENDERER);
        if (typeof fallback === "string" && fallback) return fallback;
      }
    } catch {
      // Ignore context query failures on restricted/headless drivers.
    }
    return "";
  }

  function initQualityMode() {
    let stored = null;
    try { stored = window.localStorage?.getItem?.(QUALITY_STORAGE_KEY) ?? null; } catch {}
    const coarsePointer = Boolean(coarsePointerQuery?.matches);
    const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const rendererString = readUnmaskedRendererString();
    const queryString = typeof window !== "undefined" ? window.location?.search : "";
    const detected = detectInitialQualityTier({
      coarsePointer,
      userAgent,
      rendererString,
      queryString,
      storedTier: stored
    });
    const normStored = normalizeQualityMode(stored);
    qualityMode = normStored || "auto";
    qualityAutoScaler = createQualityAutoScaler({
      initialTier: detected,
      maxTier: resolveAutoUpgradeMaxTier({ coarsePointer, userAgent, rendererString })
    });
    applyQualityTier(qualityMode === "auto" ? detected : qualityMode, 1.0);
  }

  function setQualityMode(mode) {
    const norm = normalizeQualityMode(mode) || "auto";
    qualityMode = norm;
    try { window.localStorage?.setItem?.(QUALITY_STORAGE_KEY, norm); } catch {}
    if (norm === "auto") {
      const coarsePointer = Boolean(coarsePointerQuery?.matches);
      const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : "";
      const rendererString = readUnmaskedRendererString();
      const detected = detectInitialQualityTier({
        coarsePointer,
        userAgent,
        rendererString,
        queryString: typeof window !== "undefined" ? window.location?.search : ""
      });
      if (qualityAutoScaler) {
        qualityAutoScaler.reset(detected);
      } else {
        qualityAutoScaler = createQualityAutoScaler({
          initialTier: detected,
          maxTier: resolveAutoUpgradeMaxTier({ coarsePointer, userAgent, rendererString })
        });
      }
      return applyQualityTier(detected, 1.0);
    }
    qualityAutoScaler?.reset(norm);
    return applyQualityTier(norm, 1.0);
  }

  function cycleQualityMode() {
    const idx = QUALITY_TIER_IDS.indexOf(qualityMode);
    const next = QUALITY_TIER_IDS[(idx + 1) % QUALITY_TIER_IDS.length];
    return setQualityMode(next);
  }

  function getQualityState() {
    return { mode: qualityMode, effectiveTier: effectiveQualityTier, pixelRatioScale: qualityScale };
  }

  initQualityMode();

  return {
    getCanvas: () => canvas,
    isSupported: () => supported,
    getInitError: () => initError,
    resize,
    registerWorldPackages,
    loadWorld,
    unloadScene,
    update,
    releaseControls,
    handleKeyAction,
    handleEscape,
    getActiveWorldPackage: () => activePackage,
    getActiveAudioControls: () => activePackage?.getAudioControls?.() ?? null,
    isWorldOverlayOpen: () => Boolean(activePackage?.isOverlayOpen?.()),
    closeWorldOverlays: (restoreFocus = false) => activePackage?.closeOverlays?.(restoreFocus),
    handleWorldKeyDown: event => Boolean(activePackage?.onKeyDown?.(event)),
    setReducedMotion,
    setQualityMode,
    cycleQualityMode,
    getQualityState,
    getNearbyPrompt,
    getTelemetryText,
    triggerPortal,
    triggerBoardingCutscene,
    skipBoardingCutscene,
    getMemoryInfo,
    getPerfReport,
    getGlError,
    getDiagnostics,
    getLiveState,
    copyCameraState,
    setQaState,
    dispose
  };
}
