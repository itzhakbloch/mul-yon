import { validateWorldDocument } from "../worlds/world-validator.js";
import { fetchWithTimeout } from "../fetch-with-timeout.js";
import { createSparringRingState } from "../../sparring-ring.js";
import {
  DEFAULT_PORTAL_LATCH_CLEARANCE,
  armTransitionGuard
} from "../worlds/door-transitions.js";
import {
  UNSUPPORTED_WORLD_TOAST,
  formatRealmGateNotice,
  isExpansionWorld,
  isRenderableExpansionWorld,
  normalizePortalEntry,
  normalizePortalList,
  resolveTravelTarget
} from "../engine/portal-normalizer.js";
import { BROOKLYN_WEBGL1_PORTAL_ID } from "../../../worlds/packages/space-orbit/src/space-portals.js";
import {
  isBrooklynStreetData,
  resolveInitialBrooklynEnginePreference
} from "../worlds/renderer-preference.js";
import { createWorldTravelTargets, worldUrl } from "./world-travel-targets.js";
import { createWorldTravelEngines } from "./world-travel-engines.js";

export { resolveInitialBrooklynEnginePreference, worldUrl };

export function createWorldTravelController({
  dom,
  state,
  renderer,
  moduleRegistry,
  getModuleContext,
  actions
}) {
  const { canvas, shell, welcomeCard, connectionLabel, worldName, arcadePanel, storefrontPanel } = dom;
  if (!Number.isInteger(state.travelGeneration)) state.travelGeneration = 0;

  function isRendererDisposed() {
    return Boolean(renderer?.isDisposed?.());
  }

  function beginTravelGeneration() {
    const next = (Number.isInteger(state.travelGeneration) ? state.travelGeneration : 0) + 1;
    state.travelGeneration = next;
    return next;
  }

  function isTravelCurrent(token) {
    return !isRendererDisposed() && state.travelGeneration === token;
  }

  const targets = createWorldTravelTargets({ state, actions });
  const {
    resolveRelativeWorldUrl,
    loadWorldRegistry,
    validateLoadedPortals,
    resolveWorldReference,
    resolveWorldUrl,
    getCurrentRealmType,
    getTargetRealmTypes,
    getWorldRegistry,
    getWorldRegistryIndex,
    getWorldPackageManifests,
    fetchSiblingBrooklynData,
    isBlocked,
    crossedHomeDoor,
    crossedHomeExit,
    crossedWorldPortal
  } = targets;

  const engines = createWorldTravelEngines({
    dom,
    state,
    renderer,
    actions,
    isRendererDisposed,
    beginTravelGeneration,
    isTravelCurrent,
    targets
  });
  const {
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
  } = engines;

  function announceRealmGate(text) {
    actions.showInteractionMessage(text);
    if (dom.realmGateNotice) {
      dom.realmGateNotice.textContent = text;
    }
  }

  async function transitionThroughPortal(portal) {
    if (isRendererDisposed()) return;
    if (state.world?.transitioning) return;
    const sourceRealmType = getCurrentRealmType();
    const targetRealmTypes = getTargetRealmTypes();
    const normalizedResult = normalizePortalEntry(portal, { sourceRealmType, targetRealmTypes });
    if (!normalizedResult.ok) {
      actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
      return;
    }
    const normalized = normalizedResult.portal;
    const token = beginTravelGeneration();
    const lockedWorld = state.world;
    state.transitionOwnerToken = token;

    state.world.transitioning = true;
    state.keys.clear();
    state.camera.velocity = [0, 0, 0];
    actions.releaseVehicleControls?.("blur");
    actions.showInteractionMessage(`Traveling to ${normalized.label}...`);
    const previousWorld = state.world;
    const previousWorldPath = state.currentWorldPath;
    const previousEngine = state.activeEngine || "webgl1";
    try {
      await loadWorldRegistry();
      if (!isTravelCurrent(token)) return;
      const resolved = resolveTravelTarget(normalized.targetRef, {
        registry: getWorldRegistry(),
        registryIndex: getWorldRegistryIndex()
      });
      if (resolved.status !== "ok" || !resolved.path) {
        actions.showInteractionMessage(resolved.reason || UNSUPPORTED_WORLD_TOAST);
        return;
      }

      const target = resolveWorldUrl(resolved.path);
      if (target.origin !== window.location.origin) throw new Error("World portals must load from this server.");
      const response = await fetchWithTimeout(target.href);
      if (!isTravelCurrent(token)) return;
      if (!response.ok) throw new Error(`Could not load ${normalized.label} (${response.status}).`);
      const data = await response.json();
      if (!isTravelCurrent(token)) return;

      const worldPackageManifests = getWorldPackageManifests();
      const matchedPkgManifest = worldPackageManifests.find(p =>
        p.id === resolved.packageId || p.id === resolved.worldId || p.packagePath === resolved.path
      ) ?? null;

      if (data?.environment === "ocean" || data?.environment === "space" || matchedPkgManifest?.proceduralOnly || data?.entry) {
        if (!matchedPkgManifest && !isRenderableExpansionWorld(data, { packages: worldPackageManifests })) {
          actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
          return;
        }
        const threeEngine = await ensureThreeEngine();
        if (!threeEngine || !isTravelCurrent(token)) return;
        if (!threeEngine.isSupported()) {
          const fallback = `3D renderer unavailable (${threeEngine.getInitError() || "WebGL unsupported"}). Staying in ${previousWorld.name}.`;
          actions.showInteractionMessage(fallback);
          return;
        }
        actions.resetTouchState?.();
        showCanvasForEngine("three");

        threeEngine.registerWorldPackages?.(worldPackageManifests);
        const loadResult = await threeEngine.loadWorld(data, { packageId: matchedPkgManifest?.id || resolved.packageId || undefined });
        if (loadResult?.aborted || !isTravelCurrent(token)) {
          if (isTravelCurrent(token)) {
            state.world = previousWorld;
            state.currentWorldPath = previousWorldPath;
            activateEngine(previousEngine, { reason: "load-aborted" });
          }
          return;
        }
        activateEngine("three", { reason: "portal" });
        state.currentWorldPath = resolved.path;
        const envLabel = data.environment || matchedPkgManifest?.environment || "fantasy-sanctuary";
        const displayName = data.name || data.title || matchedPkgManifest?.title || normalized.label;
        state.world = {
          engine: "three",
          environment: envLabel,
          data,
          name: displayName,
          mode: "exterior",
          transitioning: false,
          portals: normalizePortalList(data.portals ?? [], {
            sourceRealmType: data.realm ?? resolved.realmType ?? "real-world",
            targetRealmTypes
          }).portals
        };
        notifyWorldLoaded(state.world, data);
        if (Array.isArray(data.spawn?.position)) {
          state.camera.position = [...data.spawn.position];
        }
        state.camera.velocity = [0, 0, 0];
        worldName.textContent = displayName;
        if (dom.timeOfDayLabel) {
          dom.timeOfDayLabel.textContent = envLabel === "space" ? "ORBIT" : envLabel === "ocean" ? "REEF" : "SANCTUARY";
        }
        connectionLabel.textContent = "WORLD ONLINE";
        actions.recordJournalEntry("world", data.id, displayName);
        announceRealmGate(formatRealmGateNotice({
          fromRealm: sourceRealmType,
          toRealm: data.realm ?? resolved.realmType ?? "real-world",
          targetName: displayName,
          portalLabel: normalized.label,
          realmGate: normalized.realmGate
        }));
        if (envLabel === "ocean" || envLabel === "space") {
          actions.showBoardingCue?.(envLabel === "ocean" ? "submarine" : "spaceship");
        }
        moduleRegistry.notifyWorldLoad(getModuleContext());
        return;
      }

      // Avoid blocking non-world packages (worldTravel checks world.json packages too).
      if (data?.environment !== "ocean" && data?.environment !== "space" && !data?.street && !matchedPkgManifest) {
        actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
        return;
      }
      const comingFromThree = previousEngine === "three" || previousWorld?.engine === "three";
      const spawn = normalized.targetSpawn || data.spawn.position;
      const targetYaw = normalized.targetYaw === undefined ? data.spawn.yaw : normalized.targetYaw;
      if (normalized.id === BROOKLYN_WEBGL1_PORTAL_ID) {
        state.preferredBrooklynEngine = "webgl1";
      } else {
        // Normal portal travel must not inherit a sticky WebGL1 fallback from a
        // prior failure/toggle; explicit fallback is opt-in (WebGL1 portal or URL).
        state.preferredBrooklynEngine = null;
      }
      const useThreeForBrooklyn = readInitialBrooklynEnginePreference() === "three" && isBrooklynStreetData(data);

      if (useThreeForBrooklyn) {
        try {
          const threeEngine = await ensureThreeEngine();
          if (!threeEngine || !isTravelCurrent(token)) return;
          if (threeEngine.isSupported()) {
            const siblingData = await fetchSiblingBrooklynData(data);
            if (!isTravelCurrent(token)) return;
            actions.resetTouchState?.();
            showCanvasForEngine("three");
            state.currentWorldPath = resolved.path;
            const baseWorld = state.webgl1World || previousWorld;
            state.world = {
              ...baseWorld,
              engine: "three",
              environment: "street",
              data,
              name: data.name,
              mode: "exterior",
              activeHome: null,
              transitioning: false,
              portals: data.portals || []
            };
            threeEngine.registerWorldPackages?.(worldPackageManifests);
            const loadResult = await threeEngine.loadWorld(data, {
              initialPose: { position: [...spawn], yaw: targetYaw, pitch: 0 },
              stateRef: state,
              domRefs: dom,
              siblingData
            });
            if (loadResult?.aborted || !isTravelCurrent(token)) {
              if (isTravelCurrent(token)) {
                state.world = previousWorld;
                state.currentWorldPath = previousWorldPath;
                activateEngine(previousEngine, { reason: "load-aborted" });
              }
              return;
            }
            activateEngine("three", { reason: "portal" });
            notifyWorldLoaded(state.world, data);
            state.camera.position = [...spawn];
            state.camera.yaw = targetYaw;
            state.camera.pitch = 0;
            state.camera.velocity = [0, 0, 0];
            worldName.textContent = data.name;
            connectionLabel.textContent = "WORLD ONLINE";
            state.sparringRing = createSparringRingState();
            actions.recordJournalEntry("world", data.id, data.name);
            announceRealmGate(formatRealmGateNotice({
              fromRealm: sourceRealmType,
              toRealm: data.realmType ?? resolved.realmType ?? "era",
              targetName: data.name,
              portalLabel: normalized.label,
              realmGate: normalized.realmGate || previousWorld?.environment === "ocean" || previousWorld?.environment === "space"
            }));
            validateLoadedPortals(data);
            const validation = validateWorldDocument(data);
            if (!validation.ok) console.warn("World validation:", validation.errors[0]);
            moduleRegistry.notifyWorldLoad(getModuleContext());
            return;
          }
        } catch (threeErr) {
          if (!isTravelCurrent(token)) return;
          console.warn("Three.js Brooklyn unavailable, falling back to WebGL 1:", threeErr);
          // Do not persist a sticky fallback here; normal travel should retry Three.js.
        }
      }

      const legacy = await ensureLegacyRenderer();
      if (!legacy || !isTravelCurrent(token)) return;
      if (!isLegacySupported()) {
        throw new Error("WebGL 1 fallback renderer is unavailable in this browser.");
      }
      const baseWorld = comingFromThree
        ? (state.webgl1World || renderer.createWorldPrograms(data.name))
        : previousWorld;
      const nextWorld = { ...baseWorld, engine: "webgl1", transitioning: true };
      // Build WebGL 1 geometry before unloading Three.js so a failed fallback
      // build leaves the active Three.js scene intact for the catch handler.
      renderer.buildWorldGeometry(nextWorld, data);
      if (!isTravelCurrent(token)) return;
      if (comingFromThree) {
        activateEngine("webgl1", { reason: "portal" });
        renderer.resizeCanvas?.();
      }
      state.currentWorldPath = resolved.path;
      state.world = nextWorld;
      setActiveScene(state.world.exterior, "exterior");
      state.webgl1World = state.world;
      if (comingFromThree) {
        unloadThree();
      } else {
        renderer.disposeWorldResources(previousWorld, state.world);
      }
      state.camera.position = [...spawn];
      state.camera.yaw = targetYaw;
      state.camera.pitch = 0;
      state.camera.velocity = [0, 0, 0];
      const nearbyReturnPortal = (state.world.portals || []).find(candidate =>
        Math.abs(candidate.position[1] - state.camera.position[2]) < 6 &&
        Math.abs(candidate.position[0] - state.camera.position[0]) <= candidate.width
      );
      state.transitionGuard = armTransitionGuard(
        state.transitionGuard,
        nearbyReturnPortal
          ? {
              mode: "exterior",
              triggerKind: "portal",
              triggerId: nearbyReturnPortal.id,
              planeAxis: "z",
              planeCoord: nearbyReturnPortal.position[1],
              crossCoord: nearbyReturnPortal.position[0],
              crossHalfWidth: nearbyReturnPortal.width / 2,
              clearance: DEFAULT_PORTAL_LATCH_CLEARANCE
            }
          : {
              mode: "exterior",
              triggerKind: "portal",
              triggerId: normalized.id,
              planeAxis: "z",
              planeCoord: state.camera.position[2],
              crossCoord: state.camera.position[0],
              crossHalfWidth: 1,
              clearance: DEFAULT_PORTAL_LATCH_CLEARANCE
            },
        performance.now()
      );
      state.world.name = data.name;
      state.world.lastSkyUpdate = -Infinity;
      worldName.textContent = data.name;
      connectionLabel.textContent = "WORLD ONLINE";
      state.sparringRing = createSparringRingState();
      actions.recordJournalEntry("world", data.id, data.name);
      announceRealmGate(formatRealmGateNotice({
        fromRealm: sourceRealmType,
        toRealm: data.realmType ?? resolved.realmType ?? "era",
        targetName: data.name,
        portalLabel: normalized.label,
        realmGate: normalized.realmGate || comingFromThree
      }));
      validateLoadedPortals(data);
      const validation = validateWorldDocument(data);
      if (!validation.ok) console.warn("World validation:", validation.errors[0]);
      moduleRegistry.notifyWorldLoad(getModuleContext());
    } catch (error) {
      if (!isTravelCurrent(token)) return;
      state.world = previousWorld;
      state.currentWorldPath = previousWorldPath;
      state.activeEngine = previousEngine;
      if (previousEngine === "three") {
        showCanvasForEngine("three");
      } else {
        showCanvasForEngine("webgl1");
        if (state.world?.activeScene) setActiveScene(state.world.activeScene, state.world.mode);
        renderer.rebuildLabels?.(state.world);
      }
      state.camera.velocity = [0, 0, 0];
      if (state.world) state.world.lastSkyUpdate = -Infinity;
      console.error("World portal transition failed.", error);
      actions.showInteractionMessage(`Could not enter ${normalized.label}: ${error.message}`);
    } finally {
      if (state.transitionOwnerToken === token) {
        if (state.world) state.world.transitioning = false;
        if (lockedWorld && lockedWorld !== state.world && lockedWorld.transitioning) {
          lockedWorld.transitioning = false;
        }
        state.transitionOwnerToken = null;
      } else if (isTravelCurrent(token) && state.world) {
        // Defensive fallback: should not happen, but keep the old behavior.
        state.world.transitioning = false;
      }
    }
  }

  function travelThroughMenu(path) {
    if (isExpansionWorld(path) && !isRenderableExpansionWorld(path)) {
      actions.showInteractionMessage(UNSUPPORTED_WORLD_TOAST);
      return;
    }
    if (state.world?.driving?.active) {
      actions.showInteractionMessage("Step out of the car before traveling.");
      return;
    }
    if (state.world?.inspect?.active) actions.endPropInspect();
    actions.closeMenu({ restoreFocus: false, relock: false });
    transitionThroughPortal({ id: "menu-travel", label: "your destination", targetWorld: path });
  }

  function leaveWorld() {
    if (actions.isMenuOpen()) actions.closeMenu({ restoreFocus: false, relock: false });
    if (actions.isCompanionOpen()) actions.closeCompanion(false);
    if (!storefrontPanel.hidden) actions.closeStorefrontCard(false);
    if (!arcadePanel.hidden) actions.closeArcadePanel();
    state.sparringRing = createSparringRingState();
    if (state.world?.driving?.active) {
      if (state.world.driving.savedColliders) state.world.activeScene.colliders = state.world.driving.savedColliders;
      state.world.driving = { active: false };
      state.world.walkingPose = null;
    }
    if (state.world?.inspect?.active) {
      state.world.inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
    }
    if (state.world && state.world.activeHome) exitHome(false);
    state.keys.clear();
    state.dragging = false;
    actions.releaseVehicleControls?.("blur");
    shell.classList.remove("is-playing");
    welcomeCard.classList.remove("is-hidden");
    const locked = document.pointerLockElement;
    if (locked === canvas || (state.threeCanvas && locked === state.threeCanvas)) {
      document.exitPointerLock();
    }
    actions.resetTouchState();
    actions.syncTouchControls();
    actions.updateResumeLook();
  }

  async function loadInitialWorld(onReady) {
    if (isRendererDisposed()) return;
    let token = beginTravelGeneration();
    try {
      await loadWorldRegistry();
      if (!isTravelCurrent(token)) return;
      actions.reportSplashStage?.("world");
      state.currentWorldPath = resolveWorldReference("mulyon");
      const response = await fetchWithTimeout(resolveWorldUrl("mulyon"));
      if (!isTravelCurrent(token)) return;
      if (!response.ok) throw new Error(`Could not load world configuration (${response.status}).`);
      const data = await response.json();
      if (!isTravelCurrent(token)) return;

      let initialMetadataRecorded = false;
      function recordInitialWorldMetadata() {
        if (initialMetadataRecorded) return;
        initialMetadataRecorded = true;
        state.camera.position = [...data.spawn.position];
        state.camera.yaw = data.spawn.yaw;
        worldName.textContent = data.name;
        connectionLabel.textContent = "WORLD ONLINE";
        actions.recordJournalEntry("world", data.id, data.name);
        validateLoadedPortals(data);
        const validation = validateWorldDocument(data);
        if (!validation.ok) console.warn("World validation:", validation.errors[0]);
      }

      if (readInitialBrooklynEnginePreference() === "three" && isBrooklynStreetData(data)) {
        state.world = {
          engine: "three",
          environment: "street",
          data,
          name: data.name,
          mode: "exterior",
          activeHome: null,
          transitioning: false,
          portals: data.portals || []
        };
        actions.reportSplashStage?.("street");
        recordInitialWorldMetadata();
        actions.reportSplashStage?.("dusk");
        const switched = await switchBrooklynEngine("three", { announce: false });
        if (switched.aborted || isRendererDisposed()) return;
        if (switched.ok) {
          actions.reportSplashStage?.("details");
          moduleRegistry.notifyWorldLoad(getModuleContext());
          onReady();
          return;
        }
        token = beginTravelGeneration();
      }

      const legacy = await ensureLegacyRenderer();
      if (!legacy || !isTravelCurrent(token)) return;
      if (!isLegacySupported()) {
        actions.dismissSplash?.("error");
        actions.showError("This browser does not support WebGL. Try a current version of Chrome, Edge, or Firefox.");
        return;
      }
      state.world = renderer.createWorldPrograms(data.name);
      state.webgl1World = state.world;
      activateEngine("webgl1", { reason: "initial" });
      renderer.buildWorldGeometry(state.world, data);
      if (!initialMetadataRecorded) actions.reportSplashStage?.("street");
      setActiveScene(state.world.exterior, "exterior");
      recordInitialWorldMetadata();
      actions.reportSplashStage?.("details");
      moduleRegistry.notifyWorldLoad(getModuleContext());
      onReady();
    } catch (error) {
      if (isRendererDisposed()) return;
      actions.dismissSplash?.("error");
      actions.showError(`Unable to start the world: ${error.message}`);
    }
  }

  return {
    worldUrl: resolveRelativeWorldUrl,
    resolveWorldUrl,
    isBlocked,
    crossedHomeDoor,
    crossedHomeExit,
    crossedWorldPortal,
    enterHome,
    exitHome,
    transitionThroughPortal,
    travelThroughMenu,
    switchBrooklynEngine,
    toggleBrooklynEngine,
    getBrooklynEngineMenuState,
    leaveWorld,
    loadInitialWorld
  };
}
