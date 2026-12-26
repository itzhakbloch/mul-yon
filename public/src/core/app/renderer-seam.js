// Neutral renderer seam isolating app orchestration from concrete Three.js and
// legacy WebGL 1 renderer implementations. Both engines are lazy-loaded behind
// this boundary so default Three.js sessions never import world-renderer.js.
// Zero sibling or parent imports inside public/src/app/.

import {
  RENDERER_ENGINE_LEGACY,
  RENDERER_ENGINE_THREE,
  isBrooklynStreetData,
  normalizeEngineName,
  parseRendererPreferenceFromSearch,
  resolveInitialBrooklynEnginePreference
} from "../worlds/renderer-preference.js";

export {
  RENDERER_ENGINE_THREE,
  RENDERER_ENGINE_LEGACY,
  normalizeEngineName,
  parseRendererPreferenceFromSearch,
  resolveInitialBrooklynEnginePreference,
  isBrooklynStreetData
};

export const RENDERER_HOOK_NAMES = Object.freeze([
  "onEngineChange",
  "onWorldLoad",
  "onWorldDispose",
  "onFrame",
  "onSurfaceUpdate"
]);

const DEFAULT_HOOK_ENGINES = Object.freeze([RENDERER_ENGINE_THREE]);

function defaultLoadThreeEngineModule() {
  return import("../engine/three-engine.js");
}

function defaultLoadLegacyRendererModule() {
  return import("../../world-renderer.js");
}

function defaultMemorySnapshot() {
  const dpr = typeof window !== "undefined" ? (window.devicePixelRatio || 1) : 1;
  return { geometries: 0, textures: 0, programs: 0, calls: 0, triangles: 0, dpr };
}

export function createRendererSeam({
  dom = {},
  state = {},
  actions = {},
  loadThreeEngineModule = defaultLoadThreeEngineModule,
  loadLegacyRendererModule = defaultLoadLegacyRendererModule,
  onHookError = null
} = {}) {
  let legacyRenderer = null;
  let legacyLoadPromise = null;
  let threeLoadPromise = null;
  let disposed = false;
  let generation = 0;

  const hooks = new Map();
  for (const hookName of RENDERER_HOOK_NAMES) hooks.set(hookName, []);

  function isDisposed() {
    return disposed;
  }

  function getActiveEngine() {
    return state.activeEngine === RENDERER_ENGINE_THREE
      ? RENDERER_ENGINE_THREE
      : RENDERER_ENGINE_LEGACY;
  }

  function getActiveCanvas() {
    return state.activeEngine === RENDERER_ENGINE_THREE && state.threeCanvas
      ? state.threeCanvas
      : (dom.canvas ?? null);
  }

  function resolvePreferredEngine(searchString, preferredOverride) {
    const search = searchString !== undefined
      ? searchString
      : (typeof window !== "undefined" ? window.location?.search || "" : "");
    const preferred = preferredOverride !== undefined
      ? preferredOverride
      : (state.preferredBrooklynEngine ?? null);
    return resolveInitialBrooklynEnginePreference(search, preferred);
  }

  function hasLegacyRenderer() {
    return Boolean(legacyRenderer);
  }

  // Post-dispose contract:
  // - dispose() is sticky and idempotent via `disposed` and `generation`.
  // - Once disposed, cached engines/promises/hooks are cleared and
  //   state.threeEngine / state.threeCanvas are nulled; the captured Three.js
  //   engine's dispose() runs once.
  // - Subsequent ensureThreeEngine() / ensureLegacyRenderer() calls resolve
  //   cleanly to null (never throw, never reload modules, never return a
  //   torn-down engine).
  // - In-flight dynamic imports check `disposed || generation !== token`
  //   before and after await and resolve cleanly to null without creating or
  //   assigning an engine or mutating state/DOM.
  async function ensureThreeEngine() {
    if (disposed) return null;
    if (state.threeEngine) return state.threeEngine;
    const token = generation;
    if (!threeLoadPromise) {
      const loadPromise = (async () => {
        if (disposed || generation !== token) return null;
        let mod;
        try {
          mod = await loadThreeEngineModule();
        } catch (error) {
          if (disposed || generation !== token) return null;
          throw error;
        }
        if (disposed || generation !== token) return null;
        if (state.threeEngine) return state.threeEngine;
        const engine = mod.createThreeEngine({ shell: dom.shell, actions });
        if (disposed || generation !== token) {
          engine?.dispose?.();
          return null;
        }
        state.threeEngine = engine;
        state.threeCanvas = engine.getCanvas?.() ?? null;
        return engine;
      })().finally(() => {
        if (threeLoadPromise === loadPromise) {
          threeLoadPromise = null;
        }
      });
      threeLoadPromise = loadPromise;
    }
    const engine = await threeLoadPromise;
    if (disposed || generation !== token) return null;
    return engine;
  }

  async function ensureLegacyRenderer() {
    if (disposed) return null;
    if (legacyRenderer) return legacyRenderer;
    const token = generation;
    if (!legacyLoadPromise) {
      const loadPromise = (async () => {
        if (disposed || generation !== token) return null;
        let mod;
        try {
          mod = await loadLegacyRendererModule();
        } catch (error) {
          if (disposed || generation !== token) return null;
          throw error;
        }
        if (disposed || generation !== token) return null;
        if (!legacyRenderer) {
          const created = mod.createWorldRenderer({
            canvas: dom.canvas,
            shell: dom.shell,
            worldLabels: dom.worldLabels,
            timeOfDayLabel: dom.timeOfDayLabel
          });
          if (disposed || generation !== token) return null;
          legacyRenderer = created;
        }
        return legacyRenderer;
      })().finally(() => {
        if (legacyLoadPromise === loadPromise) {
          legacyLoadPromise = null;
        }
      });
      legacyLoadPromise = loadPromise;
    }
    const instance = await legacyLoadPromise;
    if (disposed || generation !== token) return null;
    return instance;
  }

  function isSupported(engine = null) {
    if (disposed) return false;
    const target = engine === null ? null : normalizeEngineName(engine, engine);
    if (target === RENDERER_ENGINE_THREE) {
      if (state.threeEngine) return Boolean(state.threeEngine.isSupported?.());
      return typeof WebGL2RenderingContext !== "undefined" || typeof WebGLRenderingContext !== "undefined";
    }
    if (target === RENDERER_ENGINE_LEGACY) {
      if (legacyRenderer) return Boolean(legacyRenderer.isSupported?.());
      return typeof WebGLRenderingContext !== "undefined" || typeof dom.canvas?.getContext === "function";
    }
    if (state.activeEngine === RENDERER_ENGINE_THREE && state.threeEngine) {
      return Boolean(state.threeEngine.isSupported?.());
    }
    if (legacyRenderer) return Boolean(legacyRenderer.isSupported?.());
    return (
      typeof WebGL2RenderingContext !== "undefined" ||
      typeof WebGLRenderingContext !== "undefined" ||
      typeof dom.canvas?.getContext === "function"
    );
  }

  function setCanvasVisibility(engine) {
    if (disposed) return;
    const target = normalizeEngineName(engine, RENDERER_ENGINE_LEGACY);
    if (target === RENDERER_ENGINE_THREE) {
      if (typeof document !== "undefined" && dom.canvas && document.pointerLockElement === dom.canvas) {
        document.exitPointerLock?.();
      }
      if (dom.worldLabels) dom.worldLabels.hidden = true;
      if (dom.canvas) {
        dom.canvas.hidden = true;
        if (dom.canvas.style) dom.canvas.style.display = "none";
      }
      return;
    }
    if (dom.canvas) {
      dom.canvas.hidden = false;
      if (dom.canvas.style) dom.canvas.style.display = "block";
    }
    if (dom.worldLabels) dom.worldLabels.hidden = false;
  }

  function invokeHook(hookName, payload = {}) {
    if (!hooks.has(hookName)) {
      throw new TypeError(`Unknown renderer hook: "${String(hookName)}"`);
    }
    const engine = getActiveEngine();
    const list = hooks.get(hookName);
    const matching = list.filter(entry => entry.engines.has(engine));
    if (matching.length === 0) {
      return { ok: true, invoked: 0, skipped: true, engine, errors: [] };
    }
    const errors = [];
    let invoked = 0;
    const context = {
      engine,
      world: state.world ?? null,
      threeEngine: state.threeEngine ?? null,
      ...payload
    };
    for (const entry of matching) {
      invoked += 1;
      try {
        entry.handler(context);
      } catch (error) {
        errors.push(error);
        if (typeof onHookError === "function") {
          onHookError({ hookName, engine, error });
        } else {
          console.warn(`Renderer hook "${hookName}" (${engine}) failed:`, error);
        }
      }
    }
    return { ok: errors.length === 0, invoked, skipped: false, engine, errors };
  }

  // Extension point for optional runtime features (e.g., Wave B Theater Screen
  // attaches via registerHook("onSurfaceUpdate", handler) and receives updates
  // from notifySurface("theater-screen", renderState)). Defaults to Three.js
  // only so hooks safely no-op while legacy WebGL 1 is active.
  function registerHook(hookName, handler, options = {}) {
    if (!hooks.has(hookName)) {
      throw new TypeError(`Unknown renderer hook: "${String(hookName)}"`);
    }
    if (typeof handler !== "function") {
      throw new TypeError(`Renderer hook handler for "${hookName}" must be a function.`);
    }
    if (disposed) return () => {};
    const rawEngines = Array.isArray(options.engines) && options.engines.length > 0
      ? options.engines
      : DEFAULT_HOOK_ENGINES;
    const engines = new Set(
      rawEngines
        .map(value => normalizeEngineName(value, null))
        .filter(Boolean)
    );
    const entry = { handler, engines };
    const list = hooks.get(hookName);
    list.push(entry);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      const index = list.indexOf(entry);
      if (index !== -1) list.splice(index, 1);
    };
  }

  function notifySurface(surfaceId, surfaceState, extra = {}) {
    return invokeHook("onSurfaceUpdate", {
      surfaceId,
      state: surfaceState,
      ...extra
    });
  }

  function activateEngine(engine, meta = {}) {
    if (disposed) return getActiveEngine();
    const nextEngine = normalizeEngineName(engine, RENDERER_ENGINE_LEGACY);
    const previousEngine = state.activeEngine ?? null;
    setCanvasVisibility(nextEngine);
    state.activeEngine = nextEngine;
    if (nextEngine !== previousEngine) {
      invokeHook("onEngineChange", { previousEngine, ...meta });
    }
    return nextEngine;
  }

  function resize() {
    if (disposed) return;
    if (state.activeEngine === RENDERER_ENGINE_THREE) {
      state.threeEngine?.resize?.();
      return;
    }
    if (legacyRenderer?.isSupported?.()) {
      legacyRenderer.resizeCanvas?.();
    }
  }

  function resizeCanvas() {
    if (disposed) return;
    if (legacyRenderer?.isSupported?.()) {
      legacyRenderer.resizeCanvas?.();
    }
  }

  function createWorldPrograms(name) {
    if (!legacyRenderer) {
      throw new Error("Legacy WebGL 1 renderer is not loaded.");
    }
    return legacyRenderer.createWorldPrograms(name);
  }

  function buildWorldGeometry(world, data) {
    if (disposed) return;
    legacyRenderer?.buildWorldGeometry?.(world, data);
    invokeHook("onWorldLoad", { world, data });
  }

  function notifyWorldLoad(world, data) {
    return invokeHook("onWorldLoad", { world, data });
  }

  function rebuildLabels(world) {
    if (disposed) return;
    legacyRenderer?.rebuildLabels?.(world);
  }

  function disposeWorldResources(previousWorld, currentWorld) {
    if (disposed) return;
    invokeHook("onWorldDispose", { world: previousWorld ?? null });
    legacyRenderer?.disposeWorldResources?.(previousWorld, currentWorld);
  }

  function unloadThreeScene() {
    if (disposed) return;
    if (state.activeEngine === RENDERER_ENGINE_THREE) {
      invokeHook("onWorldDispose", { world: state.world ?? null });
    }
    state.threeEngine?.unloadScene?.();
  }

  function renderFrame(world, camera, time) {
    if (disposed) return;
    if (legacyRenderer?.isSupported?.()) {
      legacyRenderer.renderFrame(world, camera, time);
    }
  }

  function getMemoryInfo() {
    return state.threeEngine?.getMemoryInfo?.() ?? defaultMemorySnapshot();
  }

  function getGlError() {
    let gl1Err = 0;
    if (legacyRenderer?.isSupported?.()) {
      const gl1 = dom.canvas?.getContext?.("webgl");
      gl1Err = gl1?.getError?.() || 0;
    }
    const gl2Err = state.threeEngine?.getGlError?.() || 0;
    return gl1Err || gl2Err || 0;
  }

  function getSceneStats() {
    return state.threeEngine?.getDiagnostics?.() ?? {
      environment: "street",
      worldId: state.world?.data?.id ?? null
    };
  }

  function getWorldVisible() {
    return {
      webgl1Hidden: Boolean(dom.canvas?.hidden),
      threeHidden: state.threeCanvas ? Boolean(state.threeCanvas.hidden) : true
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    generation += 1;
    if (state.world) {
      invokeHook("onWorldDispose", { world: state.world, terminal: true });
    }
    const threeEngine = state.threeEngine;
    state.threeEngine = null;
    state.threeCanvas = null;
    legacyRenderer = null;
    legacyLoadPromise = null;
    threeLoadPromise = null;
    for (const list of hooks.values()) list.length = 0;
    threeEngine?.dispose?.();
  }

  return {
    getActiveEngine,
    getActiveCanvas,
    resolvePreferredEngine,
    hasLegacyRenderer,
    isDisposed,
    ensureThreeEngine,
    ensureLegacyRenderer,
    isSupported,
    setCanvasVisibility,
    activateEngine,
    resize,
    resizeCanvas,
    createWorldPrograms,
    buildWorldGeometry,
    buildWorld: buildWorldGeometry,
    notifyWorldLoad,
    rebuildLabels,
    disposeWorldResources,
    disposeWorld: disposeWorldResources,
    unloadThreeScene,
    renderFrame,
    getMemoryInfo,
    getGlError,
    getSceneStats,
    getWorldVisible,
    registerHook,
    invokeHook,
    notifySurface,
    dispose
  };
}
