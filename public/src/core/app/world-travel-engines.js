import {
  armTransitionGuard,
  getHomeExteriorExitPose,
  getHomeInteriorSpawnPose
} from "../worlds/door-transitions.js";
import {
  isBrooklynStreetData,
  resolveInitialBrooklynEnginePreference
} from "../worlds/renderer-preference.js";

export function createWorldTravelEngines({
  dom,
  state,
  renderer,
  actions,
  isRendererDisposed,
  beginTravelGeneration,
  isTravelCurrent,
  targets
}) {
  const { canvas, shell, worldName } = dom;

  function setActiveScene(scene, mode) {
    if (mode === "interior" && state.world.exterior) {
      for (const label of state.world.exterior.labels) label.element.hidden = true;
    }
    state.world.activeScene = scene;
    state.world.mode = mode;
    state.world.colliders = scene.colliders;
    state.world.labels = scene.labels;
    state.world.movementBounds = scene.movementBounds;
  }

  function enterHome(home) {
    const exitPose = getHomeExteriorExitPose(home, { height: state.camera.position[1], isBlocked: targets.isBlocked });
    state.world.exteriorPosition = exitPose;
    state.keys.clear();
    state.world.activeHome = home;
    setActiveScene(home.scene, "interior");
    const interiorPose = getHomeInteriorSpawnPose(home);
    state.camera.position = [...interiorPose.position];
    state.camera.yaw = interiorPose.yaw;
    state.camera.pitch = interiorPose.pitch;
    state.camera.velocity = [0, 0, 0];
    state.transitionGuard = armTransitionGuard(
      state.transitionGuard,
      {
        mode: "interior",
        triggerKind: "home-exit",
        triggerId: home.id,
        planeAxis: "z",
        planeCoord: home.interior.exitPlaneZ,
        crossCoord: 0,
        crossHalfWidth: (home.doorwayWidth || 1.45) / 2
      },
      performance.now()
    );
    worldName.textContent = home.name;
    actions.recordJournalEntry("home", home.id, home.name);
    actions.showInteractionMessage(`Welcome inside ${home.name}. Walk back through the front door to return to the street.`);
  }

  function exitHome(showMessage = true) {
    const exitedHome = state.world.activeHome;
    const savedPosition = state.world.exteriorPosition;
    if (!savedPosition) return;
    // Interior yaw 0 faces into the room; backing out means facing away from the exit door.
    const facing = Math.cos(state.camera.yaw) > 0 ? "inward" : "outward";
    state.keys.clear();
    state.world.activeHome = null;
    state.world.exteriorPosition = null;
    setActiveScene(state.world.exterior, "exterior");
    const exitPose = exitedHome
      ? getHomeExteriorExitPose(exitedHome, { height: savedPosition.position[1], isBlocked: targets.isBlocked, facing })
      : savedPosition;
    state.camera.position = [...exitPose.position];
    state.camera.yaw = exitPose.yaw;
    state.camera.pitch = exitPose.pitch ?? 0;
    state.camera.velocity = [0, 0, 0];
    if (exitedHome) {
      state.transitionGuard = armTransitionGuard(
        state.transitionGuard,
        {
          mode: "exterior",
          triggerKind: "home-enter",
          triggerId: exitedHome.id,
          planeAxis: "x",
          planeCoord: exitedHome.entryPlaneX,
          crossCoord: exitedHome.doorCenterZ,
          crossHalfWidth: (exitedHome.doorwayWidth || 1.45) / 2
        },
        performance.now()
      );
    }
    worldName.textContent = state.world.name;
    if (showMessage) actions.showInteractionMessage("You are back on the street.");
  }

  async function ensureThreeEngine() {
    if (isRendererDisposed()) return null;
    if (typeof renderer?.ensureThreeEngine === "function") {
      return renderer.ensureThreeEngine();
    }
    if (state.threeEngine) return state.threeEngine;
    const mod = await import("../engine/three-engine.js");
    if (isRendererDisposed()) return null;
    const engine = mod.createThreeEngine({ shell, actions });
    if (isRendererDisposed()) {
      engine?.dispose?.();
      return null;
    }
    state.threeEngine = engine;
    state.threeCanvas = engine.getCanvas();
    return engine;
  }

  async function ensureLegacyRenderer() {
    if (isRendererDisposed()) return null;
    if (typeof renderer?.ensureLegacyRenderer === "function") {
      return renderer.ensureLegacyRenderer();
    }
    return renderer;
  }

  function isLegacySupported() {
    if (typeof renderer?.ensureLegacyRenderer === "function" && typeof renderer?.isSupported === "function") {
      return Boolean(renderer.isSupported("webgl1"));
    }
    return typeof renderer?.isSupported === "function" ? Boolean(renderer.isSupported()) : true;
  }

  function showCanvasForEngine(engine) {
    if (typeof renderer?.setCanvasVisibility === "function") {
      renderer.setCanvasVisibility(engine);
      return;
    }
    if (engine === "three") {
      if (document.pointerLockElement === canvas) document.exitPointerLock?.();
      if (dom.worldLabels) dom.worldLabels.hidden = true;
      canvas.hidden = true;
      canvas.style.display = "none";
      return;
    }
    canvas.hidden = false;
    canvas.style.display = "block";
    if (dom.worldLabels) dom.worldLabels.hidden = false;
  }

  function activateEngine(engine, meta = {}) {
    if (typeof renderer?.activateEngine === "function") {
      return renderer.activateEngine(engine, meta);
    }
    showCanvasForEngine(engine);
    state.activeEngine = engine;
    return engine;
  }

  function unloadThree() {
    if (typeof renderer?.unloadThreeScene === "function") {
      renderer.unloadThreeScene();
      return;
    }
    state.threeEngine?.unloadScene?.();
  }

  function notifyWorldLoaded(world, data) {
    renderer?.notifyWorldLoad?.(world, data);
  }

  function readInitialBrooklynEnginePreference() {
    if (typeof renderer?.resolvePreferredEngine === "function") {
      return renderer.resolvePreferredEngine();
    }
    return resolveInitialBrooklynEnginePreference(
      window.location?.search || "",
      state.preferredBrooklynEngine
    );
  }

  async function switchBrooklynEngine(targetEngine, { announce = true } = {}) {
    if (isRendererDisposed()) return { ok: false, aborted: true, reason: "disposed" };
    const desired = targetEngine === "three" ? "three" : "webgl1";
    const data = state.world?.data;
    if (!isBrooklynStreetData(data)) {
      return { ok: false, reason: "Engine switch applies only to Brooklyn street worlds." };
    }
    const token = beginTravelGeneration();
    const previousWorld = state.world;
    const previousWorldPath = state.currentWorldPath;
    const previousEngine = state.activeEngine;
    state.preferredBrooklynEngine = desired;
    const pose = {
      position: Array.isArray(state.camera?.position) ? [...state.camera.position] : [...(data.spawn?.position || [0, 1.65, 19])],
      yaw: typeof state.camera?.yaw === "number" ? state.camera.yaw : (data.spawn?.yaw ?? 0),
      pitch: typeof state.camera?.pitch === "number" ? state.camera.pitch : 0
    };
    state.keys?.clear?.();
    actions.releaseVehicleControls?.("blur");

    if (desired === "three") {
      try {
        const threeEngine = await ensureThreeEngine();
        if (!threeEngine || !isTravelCurrent(token)) {
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        if (!threeEngine.isSupported()) {
          state.preferredBrooklynEngine = "webgl1";
          const msg = `Three.js unavailable (${threeEngine.getInitError() || "WebGL2 unsupported"}). Staying on WebGL 1.`;
          if (announce) actions.showInteractionMessage?.(msg);
          return { ok: false, reason: msg };
        }
        const siblingData = await targets.fetchSiblingBrooklynData(data);
        if (!isTravelCurrent(token)) {
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        actions.resetTouchState?.();
        showCanvasForEngine("three");
        const baseWorld = state.webgl1World || state.world;
        state.world = {
          ...baseWorld,
          engine: "three",
          environment: "street",
          data,
          name: data.name,
          mode: "exterior",
          activeHome: null,
          transitioning: false
        };
        threeEngine.registerWorldPackages?.(targets.getWorldPackageManifests());
        const loadResult = await threeEngine.loadWorld(data, { initialPose: pose, stateRef: state, domRefs: dom, siblingData });
        if (loadResult?.aborted || !isTravelCurrent(token)) {
          if (isTravelCurrent(token)) {
            state.world = previousWorld;
            state.currentWorldPath = previousWorldPath;
            activateEngine(previousEngine, { reason: "load-aborted" });
          }
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        activateEngine("three", { reason: "switch" });
        notifyWorldLoaded(state.world, data);
        state.camera.position = [...pose.position];
        state.camera.yaw = pose.yaw;
        state.camera.pitch = pose.pitch;
        state.camera.velocity = [0, 0, 0];
        if (announce) actions.showInteractionMessage?.("Switched Brooklyn to Three.js PBR + cannon-es.");
        return { ok: true, engine: "three" };
      } catch (error) {
        if (!isTravelCurrent(token)) {
          return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
        }
        state.preferredBrooklynEngine = "webgl1";
        state.world = previousWorld;
        state.currentWorldPath = previousWorldPath;
        unloadThree();
        activateEngine("webgl1", { reason: "fallback" });
        const msg = `Three.js Brooklyn failed (${error.message}). Reverted to WebGL 1.`;
        if (announce) actions.showInteractionMessage?.(msg);
        return { ok: false, reason: msg };
      }
    }

    // Switching back to WebGL 1 fallback
    const legacy = await ensureLegacyRenderer();
    if (!legacy || !isTravelCurrent(token)) {
      return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
    }
    if (!isLegacySupported()) {
      const msg = "WebGL 1 fallback renderer is unavailable in this browser.";
      if (announce) actions.showInteractionMessage?.(msg);
      return { ok: false, reason: msg };
    }
    let nextWorld = null;
    try {
      // Build legacy programs/geometry into a separate wrapper first; Three.js
      // stays intact until WebGL 1 geometry is built and activated cleanly.
      const baseWorld = state.webgl1World || renderer.createWorldPrograms(data.name);
      nextWorld = { ...baseWorld, engine: "webgl1", transitioning: false };
      if (baseWorld.data !== data || !baseWorld.exterior) {
        renderer.buildWorldGeometry(nextWorld, data);
      } else {
        notifyWorldLoaded(nextWorld, data);
      }
      if (!isTravelCurrent(token)) {
        return { ok: false, aborted: true, reason: isRendererDisposed() ? "disposed" : "superseded" };
      }
      activateEngine("webgl1", { reason: "switch" });
      renderer.resizeCanvas?.();
    } catch (error) {
      state.world = previousWorld;
      if (previousEngine) activateEngine(previousEngine, { reason: "webgl1-failure" });
      const msg = `WebGL 1 fallback failed (${error?.message || String(error)}). Keeping previous renderer.`;
      console.error("WebGL 1 fallback failed:", error);
      if (announce) actions.showInteractionMessage?.(msg);
      return { ok: false, reason: msg };
    }
    unloadThree();
    state.world = nextWorld;
    setActiveScene(state.world.exterior, "exterior");
    renderer.rebuildLabels?.(state.world);
    state.webgl1World = state.world;
    state.camera.position = [...pose.position];
    state.camera.yaw = pose.yaw;
    state.camera.pitch = pose.pitch;
    state.camera.velocity = [0, 0, 0];
    state.world.lastSkyUpdate = -Infinity;
    if (announce) actions.showInteractionMessage?.("Switched Brooklyn to WebGL 1 renderer.");
    return { ok: true, engine: "webgl1" };
  }

  function getBrooklynEngineMenuState() {
    const isThree = state.activeEngine === "three" && isBrooklynStreetData(state.world?.data);
    return {
      isThree,
      label: isThree ? "Brooklyn 3D · Three.js (Default)" : "Brooklyn 3D · WebGL 1 (Fallback)",
      description: isThree
        ? "Switch to the classic WebGL 1 fallback renderer."
        : "Switch back to the default Three.js PBR renderer."
    };
  }

  async function toggleBrooklynEngine() {
    const next = state.activeEngine === "three" ? "webgl1" : "three";
    const result = await switchBrooklynEngine(next);
    return result;
  }

  return {
    setActiveScene,
    enterHome,
    exitHome,
    ensureThreeEngine,
    ensureLegacyRenderer,
    isLegacySupported,
    showCanvasForEngine,
    activateEngine,
    unloadThree,
    notifyWorldLoaded,
    readInitialBrooklynEnginePreference,
    switchBrooklynEngine,
    getBrooklynEngineMenuState,
    toggleBrooklynEngine
  };
}
