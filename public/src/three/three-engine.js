// Lazy-loaded side-by-side Three.js WebGL2 engine adapter for Stage 2A.
// Mounted ONLY when entering real-world:ocean:harbor-reef-dive or real-world:space:solar-orbit.
// Keeps Brooklyn WebGL 1 startup cost unchanged and enforces single active rendering context.

import * as THREE from "three";
import { createOceanSceneAdapter } from "./ocean-scene-adapter.js";
import { createSpaceSceneAdapter } from "./space-scene-adapter.js";
import { computeCappedDpr, getMemorySnapshot } from "./disposal.js";

export function createThreeEngine({ shell, actions = {} } = {}) {
  const coarsePointerQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(pointer: coarse)")
    : null;
  const reducedMotionQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;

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
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    supported = true;
  } catch (error) {
    initError = error instanceof Error ? error.message : String(error);
    canvas.hidden = true;
    supported = false;
  }

  function resize() {
    if (!renderer || !supported) return;
    const width = Math.max(1, canvas.clientWidth || shell?.clientWidth || window.innerWidth || 1280);
    const height = Math.max(1, canvas.clientHeight || shell?.clientHeight || window.innerHeight || 720);
    const coarsePointer = Boolean(coarsePointerQuery?.matches);
    currentDpr = computeCappedDpr({
      devicePixelRatio: window.devicePixelRatio || 1,
      coarsePointer,
      qualityScale: 1
    });
    renderer.setPixelRatio(currentDpr);
    renderer.setSize(width, height, false);
    if (activeAdapter?.camera) {
      activeAdapter.camera.aspect = width / height;
      activeAdapter.camera.updateProjectionMatrix();
    }
  }

  function unloadScene() {
    if (activeAdapter) {
      activeAdapter.dispose();
      activeAdapter = null;
    }
    if (renderer) {
      renderer.renderLists?.dispose?.();
      renderer.clear?.();
    }
    canvas.hidden = true;
    canvas.style.display = "none";
  }

  function loadWorld(data) {
    if (!supported || !renderer) {
      throw new Error(initError || "Three.js WebGL renderer is unavailable in this browser.");
    }
    unloadScene();
    canvas.hidden = false;
    canvas.style.display = "block";

    const reducedMotion = Boolean(reducedMotionQuery?.matches);
    if (data?.environment === "ocean") {
      activeAdapter = createOceanSceneAdapter({ THREE, renderer, data, reducedMotion, actions });
    } else if (data?.environment === "space") {
      activeAdapter = createSpaceSceneAdapter({ THREE, renderer, data, reducedMotion, actions });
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

  function getNearbyPrompt() {
    return activeAdapter ? activeAdapter.getNearbyPrompt() : null;
  }

  function getTelemetryText() {
    return activeAdapter ? activeAdapter.getTelemetryText() : "";
  }

  function triggerPortal(portalId) {
    return activeAdapter ? activeAdapter.triggerPortal(portalId) : false;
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
    getNearbyPrompt,
    getTelemetryText,
    triggerPortal,
    getMemoryInfo,
    getGlError,
    getDiagnostics,
    dispose
  };
}
