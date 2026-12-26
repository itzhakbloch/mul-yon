// Three.js in-world screening surface controller for the Bijou theater room.
// Draws exclusively via the pure theater-screen.js state + Canvas 2D renderer,
// enforces quality-profile mobile canvas caps, throttles GPU uploads, and owns
// single-owner disposal across interior switches, world unload, and engine dispose.

import { buildTheaterScreenRenderState, drawTheaterScreen } from "../../../../../src/theater-screen.js";
import { QUALITY_PRESETS } from "../../../../../src/core/engine/quality-profile.js";

export const THEATER_SURFACE_ID = "theater-screen";
export const THEATER_SCREEN_ASPECT = 16 / 9;
export const THEATER_SCREEN_DEFAULT_WORLD_SIZE = Object.freeze({ width: 3.52, height: 1.98 });
export const THEATER_PROGRESS_QUANT_STEPS = 40;

const MOBILE_MAX_CANVAS_WIDTH = 512;

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function defaultCreateCanvas(width, height) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Resolve the CanvasTexture dimensions for the screening surface from a
 * quality profile. Mobile tiers are strictly capped at width <= 512 while
 * preserving the 16:9 aspect ratio.
 */
export function resolveTheaterCanvasSize(qualityProfile) {
  const desktopDefault = QUALITY_PRESETS.desktop.theaterScreenTextureSize;
  const raw = qualityProfile?.theaterScreenTextureSize || desktopDefault;
  let width = Number.isFinite(raw?.width) && raw.width > 0 ? Math.round(raw.width) : desktopDefault.width;
  if (qualityProfile?.tier === "mobile" && width > MOBILE_MAX_CANVAS_WIDTH) {
    width = MOBILE_MAX_CANVAS_WIDTH;
  }
  const height = Number.isFinite(raw?.height) && raw.height > 0 && raw.width === width
    ? Math.round(raw.height)
    : Math.max(1, Math.round(width / THEATER_SCREEN_ASPECT));
  return { width, height };
}

/**
 * Normalize any incoming surface payload through the pure theater-screen state
 * builder so default-deny rights gating and canvas-width line wrapping always hold.
 */
export function normalizeSurfaceRenderState(incoming, { width, height } = {}) {
  return buildTheaterScreenRenderState(incoming, { width, height });
}

/**
 * Deterministic dirty-check key for throttling Canvas 2D redraws and GPU
 * texture uploads (`texture.needsUpdate = true`).
 */
export function computeTheaterSurfaceDrawKey(renderState, { progressQuantSteps = THEATER_PROGRESS_QUANT_STEPS } = {}) {
  const s = renderState && typeof renderState === "object" ? renderState : {};
  const steps = Number.isFinite(progressQuantSteps) && progressQuantSteps > 0 ? Math.round(progressQuantSteps) : THEATER_PROGRESS_QUANT_STEPS;
  const posSec = Math.round((Number.isFinite(s.positionMs) ? s.positionMs : 0) / 1000);
  const durSec = Math.round((Number.isFinite(s.durationMs) ? s.durationMs : 0) / 1000);
  const qProgress = Math.round(clamp01(s.progress) * steps);
  return JSON.stringify([
    s.width || 0,
    s.height || 0,
    Boolean(s.approved),
    Boolean(s.fallback),
    s.status || "unavailable",
    s.title || "",
    s.locale || "",
    s.cueId || "",
    s.direction || "ltr",
    s.captionText || "",
    s.disclosure || "",
    posSec,
    durSec,
    qProgress
  ]);
}

export function createTheaterScreenSurface({
  THREE,
  qualityProfile = null,
  registerHook = null,
  createCanvas = null,
  progressQuantSteps = THEATER_PROGRESS_QUANT_STEPS
} = {}) {
  const canvasSize = resolveTheaterCanvasSize(qualityProfile);
  const canvasFactory = typeof createCanvas === "function" ? createCanvas : defaultCreateCanvas;

  let disposed = false;
  let visible = false;
  let anchor = null;
  let homeId = null;
  let canvas = null;
  let ctx = null;
  let texture = null;
  let geometry = null;
  let material = null;
  let mesh = null;
  let pendingDraw = false;
  let lastDrawKey = null;
  let latestRenderState = normalizeSurfaceRenderState(null, canvasSize);
  let drawCount = 0;
  let uploadCount = 0;
  const unsubscribes = [];

  function flushDraw() {
    if (disposed || !mesh || !visible || !ctx || !texture) {
      return { updated: false, reason: disposed ? "disposed" : !mesh ? "unmounted" : !visible ? "hidden" : "no-canvas", renderState: latestRenderState };
    }
    const nextKey = computeTheaterSurfaceDrawKey(latestRenderState, { progressQuantSteps });
    if (nextKey === lastDrawKey && !pendingDraw) {
      return { updated: false, reason: "throttled", renderState: latestRenderState };
    }
    const drawn = drawTheaterScreen(ctx, latestRenderState);
    if (!drawn) {
      return { updated: false, reason: "draw-failed", renderState: latestRenderState };
    }
    drawCount += 1;
    texture.needsUpdate = true;
    uploadCount += 1;
    lastDrawKey = nextKey;
    pendingDraw = false;
    return { updated: true, reason: "drawn", renderState: latestRenderState };
  }

  function updateState(incomingState) {
    if (disposed) {
      return { updated: false, reason: "disposed", renderState: latestRenderState };
    }
    const normalized = normalizeSurfaceRenderState(incomingState, canvasSize);
    const nextKey = computeTheaterSurfaceDrawKey(normalized, { progressQuantSteps });
    latestRenderState = normalized;
    if (!mesh) {
      if (nextKey !== lastDrawKey) pendingDraw = true;
      return { updated: false, reason: "unmounted", renderState: latestRenderState };
    }
    if (!visible) {
      if (nextKey !== lastDrawKey) pendingDraw = true;
      return { updated: false, reason: "hidden", renderState: latestRenderState };
    }
    if (nextKey === lastDrawKey && !pendingDraw) {
      return { updated: false, reason: "throttled", renderState: latestRenderState };
    }
    return flushDraw();
  }

  function unmount({ resetState = false } = {}) {
    const prevAnchor = anchor;
    const prevMesh = mesh;
    const prevGeometry = geometry;
    const prevMaterial = material;
    const prevTexture = texture;
    const prevCtx = ctx;

    anchor = null;
    homeId = null;
    mesh = null;
    geometry = null;
    material = null;
    texture = null;
    ctx = null;
    canvas = null;
    visible = false;
    pendingDraw = false;
    lastDrawKey = null;

    if (resetState) {
      latestRenderState = normalizeSurfaceRenderState(null, canvasSize);
    }
    if (prevCtx && prevTexture) {
      drawTheaterScreen(prevCtx, normalizeSurfaceRenderState(null, canvasSize));
      prevTexture.needsUpdate = true;
    }
    if (prevMaterial && "map" in prevMaterial) {
      prevMaterial.map = null;
    }
    if (prevAnchor && prevMesh && typeof prevAnchor.remove === "function") {
      prevAnchor.remove(prevMesh);
    }
    if (prevGeometry && typeof prevGeometry.dispose === "function") prevGeometry.dispose();
    if (prevMaterial && typeof prevMaterial.dispose === "function") prevMaterial.dispose();
    if (prevTexture && typeof prevTexture.dispose === "function") prevTexture.dispose();
  }

  function mount(targetAnchor, options = {}) {
    if (disposed || !targetAnchor || !THREE) return false;
    if (mesh) unmount();

    const meta = targetAnchor.userData && typeof targetAnchor.userData === "object" ? targetAnchor.userData : {};
    const planeWidth = Number.isFinite(options.width) && options.width > 0
      ? options.width
      : (Number.isFinite(meta.width) && meta.width > 0 ? meta.width : THEATER_SCREEN_DEFAULT_WORLD_SIZE.width);
    const planeHeight = Number.isFinite(options.height) && options.height > 0
      ? options.height
      : (Number.isFinite(meta.height) && meta.height > 0 ? meta.height : THEATER_SCREEN_DEFAULT_WORLD_SIZE.height);

    const nextCanvas = canvasFactory(canvasSize.width, canvasSize.height);
    if (!nextCanvas) return false;
    if (nextCanvas.width !== canvasSize.width) nextCanvas.width = canvasSize.width;
    if (nextCanvas.height !== canvasSize.height) nextCanvas.height = canvasSize.height;
    const nextCtx = typeof nextCanvas.getContext === "function" ? nextCanvas.getContext("2d") : null;
    if (!nextCtx) return false;

    const nextTexture = new THREE.CanvasTexture(nextCanvas);
    if ("minFilter" in nextTexture && "LinearFilter" in THREE) nextTexture.minFilter = THREE.LinearFilter;
    if ("magFilter" in nextTexture && "LinearFilter" in THREE) nextTexture.magFilter = THREE.LinearFilter;
    if ("generateMipmaps" in nextTexture) nextTexture.generateMipmaps = false;
    if ("colorSpace" in nextTexture && "SRGBColorSpace" in THREE) nextTexture.colorSpace = THREE.SRGBColorSpace;

    const nextGeometry = new THREE.PlaneGeometry(planeWidth, planeHeight);
    const nextMaterial = new THREE.MeshBasicMaterial({ map: nextTexture, toneMapped: false });
    const nextMesh = new THREE.Mesh(nextGeometry, nextMaterial);
    nextMesh.name = "theater-screen-surface";

    anchor = targetAnchor;
    homeId = typeof options.homeId === "string"
      ? options.homeId
      : (typeof meta.homeId === "string" ? meta.homeId : null);
    canvas = nextCanvas;
    ctx = nextCtx;
    texture = nextTexture;
    geometry = nextGeometry;
    material = nextMaterial;
    mesh = nextMesh;
    visible = true;
    mesh.visible = true;
    pendingDraw = true;
    lastDrawKey = null;

    if (typeof targetAnchor.add === "function") targetAnchor.add(nextMesh);
    flushDraw();
    return true;
  }

  function setVisible(flag) {
    if (disposed) return;
    const next = Boolean(flag);
    visible = next;
    if (mesh) mesh.visible = next;
    if (next && pendingDraw) flushDraw();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    while (unsubscribes.length > 0) {
      const unsub = unsubscribes.pop();
      if (typeof unsub === "function") unsub();
    }
    unmount({ resetState: true });
  }

  if (typeof registerHook === "function") {
    const unsubSurface = registerHook("onSurfaceUpdate", hookCtx => {
      if (!hookCtx || hookCtx.surfaceId !== THEATER_SURFACE_ID) return;
      updateState(hookCtx.state);
    });
    if (typeof unsubSurface === "function") unsubscribes.push(unsubSurface);

    const unsubDispose = registerHook("onWorldDispose", hookCtx => {
      if (hookCtx?.terminal) {
        dispose();
      } else {
        unmount({ resetState: true });
      }
    });
    if (typeof unsubDispose === "function") unsubscribes.push(unsubDispose);
  }

  function getDiagnostics() {
    return {
      disposed,
      mounted: Boolean(mesh),
      visible,
      homeId,
      canvasWidth: canvasSize.width,
      canvasHeight: canvasSize.height,
      drawCount,
      uploadCount,
      lastDirection: latestRenderState.direction,
      approved: latestRenderState.approved,
      fallback: latestRenderState.fallback
    };
  }

  return {
    mount,
    unmount,
    setVisible,
    updateState,
    dispose,
    getDiagnostics,
    getCanvasSize: () => ({ ...canvasSize })
  };
}
