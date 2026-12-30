// Side-by-side Three.js (0.187.0) + cannon-es (0.20.0) realism adapter for Brooklyn
// (atlantic-ave & greenpoint). Thin orchestrator delegating world assembly to
// brooklyn-scene-world.js, shared GLB cast/tuner to brooklyn-scene-cast.js,
// local props/ambient/interior subsystems to brooklyn-scene-subsystems.js, and
// telemetry/diagnostics/QA helpers to brooklyn-scene-qa.js.
// Preserves all existing gameplay, camera, vehicle, storefront, newspaper,
// prop-inspection, zone, and portal contracts.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { clockHourFromPhase } from "../data/patrol.js";
import { normalizePortalList } from "../../../../../src/core/engine/portal-normalizer.js";
import { disposeSceneResources } from "../../../../../src/core/engine/disposal.js";
import { createAssetLoader } from "../../../../../src/core/engine/asset-loader.js";
import { createAssetStreamScheduler } from "../../../../../src/core/engine/asset-stream-scheduler.js";
import { createBrooklynPhysicsWorld } from "./physics-world.js";
import { isBrooklynProceduralRenderer } from "./brooklyn-local-pbr.js";
import { getNightAmountForHour, resolveMaxAnisotropy } from "./brooklyn-look.js";
import { resolveQualityProfile } from "../../../../../src/core/engine/quality-profile.js";
import { createSkyLighting } from "./brooklyn-sky-lighting.js";
import { BROOKLYN_FACADE_OFFSETS } from "./brooklyn-architecture.js";
import { createAvenuePathSpec } from "./brooklyn-avenue-bend.js";
import { isStreetToStreetBrooklynPortal } from "./brooklyn-parallel-block.js";
import { BROOKLYN_BUILDING_GLB_OVERRIDES, listSeamlessWalkInBuildingIds } from "./brooklyn-building-glb.js";
import { disposeSmartObjects } from "./brooklyn-smart-objects.js";
import { createBrooklynPlayerBody } from "./brooklyn-player-body.js";
import { createBrooklynInteractions } from "./brooklyn-interactions.js";
import { createBrooklynRuntime } from "./brooklyn-runtime.js";
import { createTheaterScreenSurface } from "./theater-screen-surface.js";
import {
  armBoardingReturnLatch,
  createBoardingCutsceneState,
  skipBoardingCutscene,
  startBoardingCutscene
} from "./brooklyn-cutscenes.js";
import { buildBrooklynSceneWorld, startBrooklynSceneLocalPbr } from "./brooklyn-scene-world.js";
import { createBrooklynSceneCast } from "./brooklyn-scene-cast.js";
import {
  BROOKLYN_RENAULT5_PARKED_CAR_SLOTS,
  buildExtraDrivableCars,
  createBrooklynSceneSubsystems
} from "./brooklyn-scene-subsystems.js";
import { createBrooklynSceneQa } from "./brooklyn-scene-qa.js";

export { BROOKLYN_FACADE_OFFSETS };

/**
 * Create the Three.js + cannon-es Brooklyn scene adapter.
 */
export function createBrooklynSceneAdapter({
  THREE,
  CANNON,
  GLTFLoader = null,
  HDRLoader = null,
  Sky = null,
  SkeletonUtils = null,
  renderer,
  data,
  siblingData = null,
  reducedMotion = false,
  coarsePointer = false,
  qualityTier = null,
  initialPose = null,
  stateRef = null,
  domRefs = null,
  actions = {}
} = {}) {
  let isReducedMotion = Boolean(reducedMotion);
  const isCoarsePointer = Boolean(coarsePointer);
  // One deterministic profile per world load. Desktop keeps every sharp asset;
  // mobile lowers VRAM-heavy procedural canvases, PBR map caps, and the sun shadow.
  const qualityProfile = resolveQualityProfile({ tier: qualityTier, coarsePointer: isCoarsePointer });
  const disposables = [];
  const scene = new THREE.Scene();
  let qualityMirrorEnabled = true;
  let qualityMirrorFrameSkip = 1;
  let mirrorFrameTick = 0;
  let disposed = false;
  const isDisposed = () => disposed;
  const proceduralRenderer = isBrooklynProceduralRenderer(
    typeof globalThis.location?.search === "string" ? globalThis.location.search : ""
  );

  // Shared 24h clock seed. The clock advances in brooklyn-runtime.js while the
  // atmosphere visuals are dirty-checked downstream.
  const startPhase = ((data.dayNight?.startPhase ?? 0.2) % 1 + 1) % 1;
  const startHour = clockHourFromPhase(startPhase);
  const startNightAmount = getNightAmountForHour(startHour);

  // Comfortable vertical FOV (not a fisheye). The initial aspect is measured
  // from the live canvas box (never a hardcoded 16/9) and re-synced by
  // three-engine.resize() on mount, resize, ResizeObserver, and DPR changes.
  const initialCanvasWidth = Math.max(1, renderer?.domElement?.clientWidth || 1280);
  const initialCanvasHeight = Math.max(1, renderer?.domElement?.clientHeight || 720);
  const camera = new THREE.PerspectiveCamera(55, initialCanvasWidth / initialCanvasHeight, 0.15, 520);
  const avenuePathSpec = createAvenuePathSpec(data.street);
  const seamlessWalkInIds = !proceduralRenderer
    ? listSeamlessWalkInBuildingIds(BROOKLYN_BUILDING_GLB_OVERRIDES)
    : [];
  const smartBuildings = new Map();
  const smartRooms = [];
  const activeMirrors = [];
  const extraDrivableCars = buildExtraDrivableCars({ data, proceduralRenderer });
  const physics = createBrooklynPhysicsWorld({
    CANNON,
    worldData: data,
    initialPose,
    avenuePathSpec,
    siblingData,
    seamlessWalkInIds,
    parallelEnabled: true,
    extraDrivableCars
  });
  const assetLoader = createAssetLoader({ THREE, renderer, GLTFLoader, HDRLoader, SkeletonUtils, assetsBase: "worlds/packages/brooklyn-1984/assets" });
  const streamScheduler = createAssetStreamScheduler({
    tier: qualityProfile.tier === "mobile" ? "mobile" : "desktop",
    maxActivationsPerStep: 8,
    frameCommitBudgetMs: Infinity,
    maxRetries: 1
  });

  const anisotropy = resolveMaxAnisotropy(renderer?.capabilities);
  const previousToneMappingExposure = typeof renderer?.toneMappingExposure === "number"
    ? renderer.toneMappingExposure
    : null;

  const skyLighting = createSkyLighting({
    THREE,
    scene,
    renderer,
    assetLoader,
    Sky,
    data,
    initialNightAmount: startNightAmount,
    initialClockHour: startHour,
    isCoarsePointer,
    qualityProfile
  });

  // The procedural renderer uses the procedural Sky environment and textures.
  // BUG-06: skyLighting.resolveEnvironment() always prefers the procedural sky
  // PMREM probe when one exists, so loading the golden-hour HDRI and baking a 4MB
  // PMREM render target in that case only burns download, GPU work, and VRAM on a
  // texture that is never shown. Only request it as a fallback when the scene has
  // no procedural environment map (setHdrEnvironment still works when called).
  if (!proceduralRenderer && !skyLighting.hasProceduralEnvironment) {
    assetLoader.loadOptionalHdrEnvironment("brooklyn-golden-hour").then(hdr => {
      if (!hdr?.envMap || disposed) return;
      skyLighting.setHdrEnvironment(hdr.envMap);
    }).catch(() => {});
  }

  const exteriorGroup = new THREE.Group();
  const interiorGroup = new THREE.Group();
  interiorGroup.visible = false;
  scene.add(exteriorGroup, interiorGroup);

  const homes = Array.isArray(data.homes) ? data.homes : [];
  const streetIdentity = data.streetIdentity || {};
  const isGreenpointPrimary = String(data.id || "").includes("greenpoint");

  const world = buildBrooklynSceneWorld({
    THREE,
    scene,
    exteriorGroup,
    disposables,
    data,
    siblingData,
    homes,
    streetIdentity,
    physics,
    assetLoader,
    skyLighting,
    qualityProfile,
    anisotropy,
    proceduralRenderer,
    isReducedMotion,
    isCoarsePointer,
    smartBuildings,
    smartRooms,
    activeMirrors,
    localParkedCarSlots: BROOKLYN_RENAULT5_PARKED_CAR_SLOTS,
    isDisposed
  });
  const {
    textures,
    contactShadowMaterial,
    contactShadowGeometry,
    architecture,
    streetScene,
    streetProps,
    skyline,
    entries,
    avenueBend,
    vehicles,
    actors,
    parallelBlock,
    instancedPropCount
  } = world;

  let subsystems = null;
  const sceneCast = createBrooklynSceneCast({
    THREE,
    SkeletonUtils,
    exteriorGroup,
    data,
    actors,
    parallelBlock,
    streetScene,
    assetLoader,
    streamScheduler,
    contactShadowMaterial,
    contactShadowGeometry,
    disposables,
    proceduralRenderer,
    isDisposed,
    getAtmosphereFx: () => subsystems?.atmosphereFx || null,
    getObserverPosition: () => physics.getPlayerPosition?.(),
    coarsePointer: isCoarsePointer,
    maxAnisotropy: anisotropy
  });
  const { glbPedestrians, getGlbPedestrians, animationLibrary } = sceneCast;

  // Shared mutable player state: camera controls, clock, and HUD sync.
  const runtime = {
    yaw: typeof initialPose?.yaw === "number" ? initialPose.yaw : (data.spawn?.yaw ?? 0),
    pitch: typeof initialPose?.pitch === "number" ? initialPose.pitch : 0,
    cameraMode: "third-person",
    headlightsOn: true,
    clockPhase: startPhase,
    clockHour: startHour,
    nightAmount: startNightAmount,
    simTime: 0,
    lastReleaseEvent: null
  };

  const normalizedPortals = normalizePortalList(data.portals || [], { sourceRealmType: "era" })
    .portals
    .filter(p => !isStreetToStreetBrooklynPortal(p));
  const combinedBoardings = [
    ...entries.boardings,
    ...(parallelBlock?.boardings || [])
  ];

  // Skippable boarding cutscene state + return latch so returning from Ocean
  // or Space near a boarding anchor does not immediately re-trigger boarding.
  const cutsceneState = createBoardingCutsceneState();
  if (initialPose && Array.isArray(initialPose.position)) {
    const px = initialPose.position[0];
    const pz = initialPose.position[2];
    for (const boarding of combinedBoardings) {
      if (!Array.isArray(boarding?.position)) continue;
      if (Math.hypot(px - boarding.position[0], pz - boarding.position[1]) <= (boarding.radius ?? 4.6) + 1.5) {
        armBoardingReturnLatch(cutsceneState);
        break;
      }
    }
  }

  function resolveVehicleOrigin(boarding) {
    if (boarding.kind === "spaceship" && entries.launchpad?.origin) {
      return entries.launchpad.origin;
    }
    if (boarding.kind === "submarine") {
      if (boarding.position[0] > 10 && parallelBlock?.submarine?.origin) {
        return parallelBlock.submarine.origin;
      }
      if (entries.submarine?.origin) return entries.submarine.origin;
    }
    return [boarding.position[0], 0, boarding.position[1]];
  }

  function triggerBoardingCutscene(kindOrBoarding, portalOverride = null) {
    const boarding = typeof kindOrBoarding === "string"
      ? (combinedBoardings.find(b => b.kind === kindOrBoarding) || combinedBoardings[0])
      : kindOrBoarding;
    if (!boarding) return { ok: false, reason: "No matching boarding anchor." };
    const portal = portalOverride || {
      id: boarding.id,
      label: boarding.label,
      targetWorldId: boarding.targetWorldId,
      position: [boarding.position[0], 0, boarding.position[1]],
      realmGate: true
    };
    const res = startBoardingCutscene(cutsceneState, {
      kind: boarding.kind,
      targetPortal: portal,
      vehicleOrigin: resolveVehicleOrigin(boarding),
      reducedMotion: isReducedMotion
    });
    if (res.ok && res.immediate) {
      actions.transitionThroughPortal?.(portal);
      cutsceneState.pendingImmediateTransition = null;
    }
    return res;
  }

  const theaterScreenSurface = createTheaterScreenSurface({
    THREE,
    qualityProfile,
    registerHook: actions.registerRendererHook
  });

  // Default player body (visible look-down in first-person, full body in 3rd/overhead/mirror).
  const playerBody = createBrooklynPlayerBody(THREE, { disposables });
  if (actors.playerAvatar?.group) actors.playerAvatar.group.visible = false;
  scene.add(playerBody.group);

  subsystems = createBrooklynSceneSubsystems({
    THREE,
    SkeletonUtils,
    exteriorGroup,
    physics,
    data,
    siblingData,
    parallelBlock,
    streetScene,
    streetProps,
    vehicles,
    smartRooms,
    assetLoader,
    streamScheduler,
    animationLibrary,
    getGlbPedestrians,
    softParticleTex: textures.softParticleTex,
    woodTex: textures.woodTex,
    disposables,
    proceduralRenderer,
    isReducedMotion,
    isGreenpointPrimary,
    actions,
    isDisposed
  });
  const {
    localModels,
    drivableCarRigs,
    inspectPropMeshes,
    birdsController,
    animalsController,
    parallelAnimalsController,
    atmosphereFx,
    trafficSignalState,
    trafficSignalVisuals,
    seatedState,
    livingWorld,
    interiorStreamer,
    doorsController,
    pianoApartment,
    bedroomApartment,
    cornerCafe
  } = subsystems;

  const localPbrTextures = startBrooklynSceneLocalPbr({
    THREE,
    scene,
    data,
    siblingData,
    disposables,
    anisotropy,
    proceduralRenderer,
    qualityProfile,
    textures
  });

  const runtimeLoop = createBrooklynRuntime({
    THREE,
    camera,
    physics,
    actions,
    data,
    siblingData,
    parallelBlock,
    runtime,
    actors,
    playerBody,
    birdsController,
    animalsController,
    parallelAnimalsController,
    atmosphereFx,
    livingWorld,
    doorsController,
    interiorStreamer,
    pianoApartment,
    bedroomApartment,
    cornerCafe,
    trafficSignalState,
    trafficSignalVisuals,
    vehicles,
    streetProps,
    entries,
    cutsceneState,
    skyLighting,
    architecture,
    skyline,
    inspectPropMeshes,
    exteriorGroup,
    interiorGroup,
    theaterScreenSurface,
    woodTex: textures.woodTex,
    disposables,
    stateRef,
    domRefs,
    isReducedMotion: () => isReducedMotion,
    streetSurfaceY: streetScene.streetSurfaceY,
    getGlbPedestrians,
    drivableCarRigs,
    smartRooms,
    seatedState,
    isGreenpointPrimary
  });

  const interactions = createBrooklynInteractions({
    physics,
    data,
    actions,
    storefrontSigns: architecture.storefrontSigns,
    storefrontStates: architecture.storefrontStates,
    patrolPeople: actors.patrolPeople,
    smartBuildings,
    doorsController,
    getGlbPedestrians,
    seatedState,
    parallelOffsetX: parallelBlock ? parallelBlock.offsetX : 0,
    isGreenpointPrimary,
    normalizedPortals,
    boardings: combinedBoardings,
    cutsceneState,
    onStartBoardingCutscene: (boarding, portal) => triggerBoardingCutscene(boarding, portal),
    onSkipBoardingCutscene: () => skipBoardingCutscene(cutsceneState),
    runtime,
    getClockPhase: () => runtime.clockPhase,
    syncSharedWorldState: runtimeLoop.syncSharedWorldState
  });

  const qa = createBrooklynSceneQa({
    scene,
    camera,
    renderer,
    physics,
    data,
    homes,
    runtime,
    qualityProfile,
    skyLighting,
    anisotropy,
    instancedPropCount,
    localModels,
    architecture,
    avenueBend,
    actors,
    normalizedPortals,
    cutsceneState,
    theaterScreenSurface,
    vehicles,
    brickTex: textures.brickTex,
    smartBuildings,
    animationLibrary,
    glbPedestrians,
    playerBody,
    birdsController,
    doorsController,
    pianoApartment,
    bedroomApartment,
    cornerCafe,
    interiorStreamer,
    getReducedMotion: () => isReducedMotion,
    isCoarsePointer,
    isDisposed,
    actions,
    runtimeLoop
  });

  function setReducedMotion(next) {
    isReducedMotion = Boolean(next);
  }

  function update(delta, time, rawInput) {
    if (disposed) return;
    sceneCast.update(delta, runtime.simTime, isReducedMotion);
    runtimeLoop.update(delta, time, rawInput);
  }

  // Initial sync frame
  runtimeLoop.update(0, 0, {});

  return {
    scene,
    camera,
    physics,
    update,
    beforeRender(activeRenderer) {
      if (disposed || proceduralRenderer || activeMirrors.length === 0 || !activeRenderer || !qualityMirrorEnabled) return;
      mirrorFrameTick += 1;
      if (qualityMirrorFrameSkip > 1 && (mirrorFrameTick % qualityMirrorFrameSkip) !== 0) return;
      const pPos = physics.getPlayerPosition();
      for (let i = 0; i < activeMirrors.length; i += 1) {
        activeMirrors[i].renderReflection(activeRenderer, scene, camera, {
          playerPos: pPos,
          playerBody
        });
      }
    },
    handleKeyAction: interactions.handleKeyAction,
    handleEscape: interactions.handleEscape,
    getNearbyPrompt: interactions.getNearbyPrompt,
    triggerPortal: interactions.triggerPortal,
    getTelemetryText: qa.getTelemetryText,
    setQualityKnobs(knobs = {}) {
      if (!knobs || typeof knobs !== "object") return;
      if (typeof knobs.mirrorEnabled === "boolean") qualityMirrorEnabled = knobs.mirrorEnabled;
      if (Number.isFinite(knobs.mirrorFrameSkip)) qualityMirrorFrameSkip = Math.max(1, Math.round(knobs.mirrorFrameSkip));
      atmosphereFx?.setQualityScale?.({
        particleScale: knobs.particleScale ?? 1.0,
        leafScale: knobs.leafScale ?? 1.0
      });
    },
    setReducedMotion,
    setPlayerMirrorMode: enabled => playerBody.setMirrorMode(enabled),
    setQaState: qa.setQaState,
    getDiagnostics: qa.getDiagnostics,
    copyCameraState(outPosition, outAngles) {
      physics.copyPlayerPosition?.(outPosition);
      if (outAngles) {
        outAngles.yaw = runtime.yaw;
        outAngles.pitch = runtime.pitch;
      }
      return true;
    },
    getStreamStats: () => localModels.getStreamStats(),
    triggerBoardingCutscene,
    skipBoardingCutscene: () => skipBoardingCutscene(cutsceneState),
    getLiveState: qa.getLiveState,
    dispose() {
      if (disposed) return;
      disposed = true;
      const safeDispose = fn => {
        try {
          fn();
        } catch {
          // Isolate each subsystem teardown so one failure never halts cleanup.
        }
      };
      sceneCast.dispose(safeDispose);
      safeDispose(() => {
        for (const entry of smartBuildings.values()) disposeSmartObjects(entry.smartObjects);
      });
      smartBuildings.clear();
      smartRooms.length = 0;
      drivableCarRigs.clear();
      safeDispose(() => animationLibrary?.dispose?.());
      safeDispose(() => theaterScreenSurface?.dispose?.());
      subsystems.disposeControllers(safeDispose);
      safeDispose(() => {
        for (const m of activeMirrors) m?.dispose?.();
      });
      activeMirrors.length = 0;
      safeDispose(() => localModels?.dispose?.());
      safeDispose(() => streamScheduler?.disposeAll?.());
      safeDispose(() => localPbrTextures?.dispose?.());
      safeDispose(() => runtimeLoop.resetFade());
      safeDispose(() => physics?.dispose?.());
      safeDispose(() => assetLoader?.dispose?.());
      safeDispose(() => {
        if (renderer && previousToneMappingExposure !== null) {
          renderer.toneMappingExposure = previousToneMappingExposure;
        }
      });
      safeDispose(() => {
        if (skyLighting.envRenderTarget) disposables.push(skyLighting.envRenderTarget);
        disposeSceneResources(scene, disposables);
      });
      safeDispose(() => inspectPropMeshes.clear());
      safeDispose(() => { architecture.storefrontSigns.length = 0; });
    }
  };
}
