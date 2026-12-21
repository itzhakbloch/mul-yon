// Lazy-loaded side-by-side Three.js WebGL2 engine adapter for Stage 2A & 2B.
// Supports ocean (harbor-reef-dive), space (solar-orbit), and Brooklyn street PBR
// (atlantic-ave & greenpoint) with cannon-es physics.

import * as THREE from "three";
import * as CANNON from "cannon-es";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { Sky } from "three/addons/objects/Sky.js";
import { createOceanSceneAdapter } from "./ocean-scene-adapter.js";
import { createSpaceSceneAdapter } from "./space-scene-adapter.js";
import { createBrooklynSceneAdapter } from "./brooklyn-scene-adapter.js";
import { computeCappedDpr, getMemorySnapshot } from "./disposal.js";

export function createThreeEngine({ shell, actions = {} } = {}) {
  const coarsePointerQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(pointer: coarse)")
    : null;
  const reducedMotionQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  let reducedMotionOverride = null;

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
  let activeAdapter = null;
  let currentDpr = 1;
  let lastCanvasWidth = 0;
  let lastCanvasHeight = 0;
  let resizeObserver = null;
  let dprQuery = null;

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: false
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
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
  }

  function resize() {
    if (!renderer || !supported) return;
    const width = Math.max(1, canvas.clientWidth || shell?.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, canvas.clientHeight || shell?.clientHeight || window.innerHeight || 720);
    lastCanvasWidth = width;
    lastCanvasHeight = height;
    const coarsePointer = Boolean(coarsePointerQuery?.matches);
    currentDpr = computeCappedDpr({
      devicePixelRatio: window.devicePixelRatio || 1,
      coarsePointer,
      qualityScale: 1
    });
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(width, height, false);
    if (activeAdapter?.camera) {
      // The projection aspect must always match the live CSS box: a stale
      // aspect is what smears the whole street sideways after any layout or
      // device-pixel-ratio change. Never hardcode 16/9 here.
      activeAdapter.camera.aspect = width / height;
      activeAdapter.camera.updateProjectionMatrix();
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
    if (activeAdapter) {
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

  function loadWorld(data, options = {}) {
    if (!supported || !renderer) {
      throw new Error(initError || "Three.js WebGL renderer is unavailable in this browser.");
    }
    unloadScene();
    canvas.hidden = false;
    canvas.style.display = "block";

    const reducedMotion = reducedMotionOverride !== null
      ? reducedMotionOverride
      : Boolean(reducedMotionQuery?.matches);
    const coarsePointer = Boolean(coarsePointerQuery?.matches);
    if (data?.environment === "ocean") {
      activeAdapter = createOceanSceneAdapter({ THREE, renderer, data, reducedMotion, actions });
    } else if (data?.environment === "space") {
      activeAdapter = createSpaceSceneAdapter({ THREE, renderer, data, reducedMotion, actions });
    } else if (data?.street && Array.isArray(data?.buildings)) {
      activeAdapter = createBrooklynSceneAdapter({
        THREE,
        CANNON,
        GLTFLoader,
        HDRLoader,
        Sky,
        renderer,
        data,
        siblingData: options.siblingData ?? null,
        reducedMotion,
        coarsePointer,
        initialPose: options.initialPose ?? null,
        stateRef: options.stateRef ?? null,
        domRefs: options.domRefs ?? null,
        actions
      });
    } else {
      unloadScene();
      throw new Error(`Unsupported Three.js environment: ${String(data?.environment ?? "unknown")}`);
    }

    resize();
    renderer.render(activeAdapter.scene, activeAdapter.camera);
    return activeAdapter.getDiagnostics();
  }

  function update(delta, time, controlInput = {}) {
    if (!supported || !renderer || !activeAdapter) return;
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
    renderer.render(activeAdapter.scene, activeAdapter.camera);
  }

  function releaseControls(eventName = "blur") {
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
    coarsePointerQuery?.removeEventListener?.("change", onCoarsePointerChange);
    reducedMotionQuery?.removeEventListener?.("change", onReducedMotionChange);
    resizeObserver?.disconnect?.();
    resizeObserver = null;
    dprQuery?.removeEventListener?.("change", onDevicePixelRatioChange);
    dprQuery = null;
    unloadScene();
    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
    if (canvas.parentNode) {
      canvas.parentNode.removeChild(canvas);
    }
  }

  return {
    getCanvas: () => canvas,
    isSupported: () => supported,
    getInitError: () => initError,
    resize,
    loadWorld,
    unloadScene,
    update,
    releaseControls,
    handleKeyAction,
    handleEscape,
    setReducedMotion,
    getNearbyPrompt,
    getTelemetryText,
    triggerPortal,
    triggerBoardingCutscene,
    skipBoardingCutscene,
    getMemoryInfo,
    getGlError,
    getDiagnostics,
    getLiveState,
    dispose
  };
}
