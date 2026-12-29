// Side-by-side Three.js (0.187.0) + cannon-es (0.20.0) realism adapter for Brooklyn
// (atlantic-ave & greenpoint). This file is a thin orchestrator: buildings live in
// brooklyn-architecture.js, the road in brooklyn-street.js, street dressing in
// brooklyn-street-props.js, people in brooklyn-actors.js, vehicles in
// brooklyn-vehicles.js, the horizon in brooklyn-skyline.js, atmosphere in
// brooklyn-sky-lighting.js, and the frame loop in brooklyn-runtime.js.
// Preserves all existing gameplay, camera, vehicle, storefront, newspaper,
// prop-inspection, zone, and portal contracts.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { clockHourFromPhase } from "../data/patrol.js";
import { normalizePortalList } from "../../../../../src/core/engine/portal-normalizer.js";
import { disposeSceneResources } from "../../../../../src/core/engine/disposal.js";
import { createAssetLoader } from "../../../../../src/core/engine/asset-loader.js";
import { createBrooklynPhysicsWorld } from "./physics-world.js";
import { extractSkeletonRestPose } from "./brooklyn-animation-library.js";
import { applyDistinctOutfitTint, computeBlinkAmount, filterUnnamedProceduralPeopleNearGlbSlots } from "./brooklyn-cast-glb.js";
import {
  createBrooklynAsphaltTextures,
  createBrooklynBrickTextures,
  createBrooklynSidewalkTextures,
  createContactShadowTexture,
  createCrosswalkTexture,
  createDrainGrateTextures,
  createEdgeShadowTexture,
  createFoliageClusterTexture,
  createLaneStripeTexture,
  createManholeTextures,
  createPersonFaceTexture,
  FACE_IRIS_PALETTES,
  createSkylineFacadeTextures,
  createStorefrontWindowTextures,
  createTreeBarkTextures,
  createWoodPlankTextures
} from "./brooklyn-pbr.js";
import { createSoftParticleTexture } from "../../../../../src/core/engine/procedural-pbr.js";
import {
  applyBrooklynLocalPbrBatch,
  isBrooklynProceduralRenderer,
  loadBrooklynLocalPbrTextures
} from "./brooklyn-local-pbr.js";
import { getNightAmountForHour, resolveMaxAnisotropy } from "./brooklyn-look.js";
import { applyTextureAnisotropy } from "./brooklyn-common.js";
import { resolveQualityProfile } from "../../../../../src/core/engine/quality-profile.js";
import { createSkyLighting } from "./brooklyn-sky-lighting.js";
import {
  BROOKLYN_FACADE_OFFSETS,
  buildArchitecture,
  createWindowMaterials
} from "./brooklyn-architecture.js";
import { buildStreet } from "./brooklyn-street.js";
import { buildStreetProps, createVinylCrateMesh } from "./brooklyn-street-props.js";
import { buildActors } from "./brooklyn-actors.js";
import { buildVehicles } from "./brooklyn-vehicles.js";
import { buildSkyline } from "./brooklyn-skyline.js";
import { buildWorldEntries, buildPierAndSubmarine } from "./brooklyn-entries.js";
import { buildAvenueBend, createAvenuePathSpec } from "./brooklyn-avenue-bend.js";
import { buildParallelBlock, isStreetToStreetBrooklynPortal, PARALLEL_ALLEY, PARALLEL_STREET_OFFSET_X, ALLEY_WALL_CLEARANCE, resolveAlleyAirconMounts, rearConnectorCut } from "./brooklyn-parallel-block.js";
import { BROOKLYN_RENAULT5_DIMENSIONS, createBrooklynLocalModelPlacer } from "./brooklyn-local-models.js";
import { BROOKLYN_BUILDING_GLB_OVERRIDES, listSeamlessWalkInBuildingIds } from "./brooklyn-building-glb.js";
import { buildSmartColliderSpecs, buildSmartRoomBounds, disposeSmartObjects } from "./brooklyn-smart-objects.js";
import {
  BROOKLYN_GLB_PEDESTRIAN_IDS,
  collectSidewalkObstacles,
  createGlbPedestrianPlacer,
  createGlbPedestrianSteerer,
  disposeGlbPedestrian
} from "./brooklyn-glb-pedestrian.js";
import {
  BROOKLYN_FAMILY_TRIO_OBSTACLE,
  BROOKLYN_GLB_CAST_SPECS,
  BROOKLYN_GLB_SKIP_PROCEDURAL_IDS,
  BROOKLYN_VINYL_CRATE_OBSTACLE,
  attachGlbCharacterLife,
  createOldManCrossingState
} from "./brooklyn-cast-glb.js";
import { createBrooklynPlayerBody } from "./brooklyn-player-body.js";
import { createBrooklynBirdsController } from "./brooklyn-birds.js";
import {
  BROOKLYN_STEAM_STACK_ANCHORS,
  createBrooklynPropsGlbPlacer,
  getBrooklynPropColliders,
  getBrooklynTrafficSignalAnchors
} from "./brooklyn-props-glb.js";
import { createBrooklynTrafficSignalVisuals, createTrafficSignalState } from "./brooklyn-traffic-signals.js";
import { createBrooklynVehicles1984Controller } from "./brooklyn-vehicles-1984.js";
import { createBrooklynMirror } from "./brooklyn-mirror.js";
import { createBrooklynTreesGlbController } from "./brooklyn-trees-glb.js";
import { createBrooklynAnimalsController } from "./brooklyn-animals.js";
import { createBrooklynAtmosphereFx } from "./brooklyn-atmosphere-fx.js";
import { createBrooklynInteriorSignage } from "./brooklyn-interior-signage.js";
import { createBrooklynLivingWorld } from "./brooklyn-living-world.js";
import { createBrooklynDoorsController } from "./brooklyn-doors.js";
import { createBrooklynPianoApartment } from "./brooklyn-piano-apartment.js";
import { createBrooklynBedroomApartment } from "./brooklyn-bedroom-apartment.js";
import { createBrooklynCornerCafe } from "./brooklyn-corner-cafe.js";
import { createBrooklynAnimationLibrary } from "./brooklyn-animation-library.js";
import { createInteriorStreamer } from "../../../../../src/core/engine/interior-streamer.js";
import { createBrooklynInteractions } from "./brooklyn-interactions.js";
import { createBrooklynRuntime } from "./brooklyn-runtime.js";
import { createTheaterScreenSurface } from "./theater-screen-surface.js";
import {
  armBoardingReturnLatch,
  createBoardingCutsceneState,
  skipBoardingCutscene,
  startBoardingCutscene
} from "./brooklyn-cutscenes.js";

export { BROOKLYN_FACADE_OFFSETS };

const BROOKLYN_RENAULT5_PARKED_CAR_SLOTS = Object.freeze([0, 2]);

function resolveBrooklynLocalPbrRepeats(data, siblingData) {
  const buildings = [...(data.buildings || []), ...(siblingData?.buildings || [])];
  const dimensions = buildings.filter(building => Array.isArray(building.size) && building.size.length >= 3);
  const facadeWidth = dimensions.length
    ? dimensions.reduce((total, building) => total + building.size[2], 0) / dimensions.length
    : 1.4;
  const facadeHeight = dimensions.length
    ? dimensions.reduce((total, building) => total + building.size[1], 0) / dimensions.length
    : 1.4;
  const street = data.street || { width: 11, length: 96, sidewalkWidth: 1 };
  return {
    brick: [Math.max(1, facadeWidth / 1.4), Math.max(1, facadeHeight / 1.4)],
    asphalt: [Math.max(1, street.width / 5.5), Math.max(1, street.length / 5.5)],
    concrete: [Math.max(0.4, Math.max(street.sidewalkWidth || 1, 1.35) / 2.4), Math.max(1, street.length / 2.4)],
    wood: [2, 2],
    stone: [1.5, 1.5]
  };
}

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
  const heroCarDef = (data.cars || []).find(c => c.drivable === true) || null;
  const parkedCarDefs = (data.cars || []).filter(c => c !== heroCarDef);
  const extraDrivableCars = [];
  if (!proceduralRenderer) {
    for (const slotIndex of BROOKLYN_RENAULT5_PARKED_CAR_SLOTS) {
      if (!parkedCarDefs[slotIndex]) continue;
      extraDrivableCars.push({
        id: `renault-5-slot-${slotIndex}`,
        label: "Renault 5",
        position: parkedCarDefs[slotIndex].position,
        yaw: parkedCarDefs[slotIndex].yaw || 0,
        halfWidth: BROOKLYN_RENAULT5_DIMENSIONS.halfWidth,
        halfHeight: BROOKLYN_RENAULT5_DIMENSIONS.halfHeight,
        halfLength: BROOKLYN_RENAULT5_DIMENSIONS.halfLength,
        parkHalfX: BROOKLYN_RENAULT5_DIMENSIONS.parkHalfX,
        parkHalfZ: BROOKLYN_RENAULT5_DIMENSIONS.parkHalfZ,
        seatLateral: 0.31,
        seatHeight: 1.18,
        seatBack: 0.08
      });
    }
    if (parkedCarDefs[1]) {
      extraDrivableCars.push({
        id: "taxi-1984-slot-1",
        label: "NYC Taxi",
        position: parkedCarDefs[1].position,
        yaw: parkedCarDefs[1].yaw || 0,
        halfWidth: 0.90,
        halfHeight: 0.78,
        halfLength: 2.21,
        parkHalfX: 0.92,
        parkHalfZ: 2.25,
        seatLateral: 0.35,
        seatHeight: 1.24,
        seatBack: 0.14
      });
    }
    if (parkedCarDefs[3]) {
      extraDrivableCars.push({
        id: "wagon-1984-slot-3",
        label: "Station Wagon",
        position: parkedCarDefs[3].position,
        yaw: parkedCarDefs[3].yaw || 0,
        halfWidth: 0.91,
        halfHeight: 0.78,
        halfLength: 2.31,
        parkHalfX: 0.93,
        parkHalfZ: 2.34,
        seatLateral: 0.35,
        seatHeight: 1.25,
        seatBack: 0.15
      });
    }
  }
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

  // Shared PBR textures (all registered in disposables for world unload)
  const brickTex = createBrooklynBrickTextures(THREE, disposables, { repeat: [4, 4] });
  const asphaltTex = createBrooklynAsphaltTextures(THREE, disposables);
  // Sidewalk and stone share one procedural texture set (identical generator/options).
  // Keep separate triplet wrappers so local PBR batch can swap concrete/stone surfaces independently.
  const sidewalkTex = createBrooklynSidewalkTextures(THREE, disposables);
  const stoneTex = { map: sidewalkTex.map, bumpMap: sidewalkTex.bumpMap, roughnessMap: sidewalkTex.roughnessMap };
  const windowTexVariants = [0, 1, 2].map(variant => createStorefrontWindowTextures(THREE, disposables, {
    variant,
    size: qualityProfile.storefrontWindowTextureSize
  }));
  const woodTex = createWoodPlankTextures(THREE, disposables);
  const foliageTex = createFoliageClusterTexture(THREE, disposables);
  const laneTex = createLaneStripeTexture(THREE, disposables);
  const crosswalkTex = createCrosswalkTexture(THREE, disposables);
  const softParticleTex = createSoftParticleTexture(THREE, disposables);
  const manholeTex = createManholeTextures(THREE, disposables);
  const grateTex = createDrainGrateTextures(THREE, disposables);
  const barkTex = createTreeBarkTextures(THREE, disposables);
  const contactShadowTex = createContactShadowTexture(THREE, disposables);
  const edgeShadowTex = createEdgeShadowTexture(THREE, disposables);
  const skylineTex = createSkylineFacadeTextures(THREE, disposables, qualityProfile.skylineTextureSize);
  // One face per iris tone so the cast reads as different people, not clones.
  const FACE_EXPRESSIONS = [-0.2, 0.25, 0.5, 0.1, 0.35];
  const faceTextures = FACE_IRIS_PALETTES.map((iris, index) => createPersonFaceTexture(THREE, disposables, {
    size: qualityProfile.personFaceTextureSize,
    iris,
    expression: FACE_EXPRESSIONS[index] ?? 0.3
  }));
  const faceTex = faceTextures[0] || null;
  applyTextureAnisotropy([
    brickTex, asphaltTex, sidewalkTex, stoneTex, woodTex, barkTex, manholeTex, grateTex, skylineTex,
    ...windowTexVariants,
    { map: foliageTex },
    { map: laneTex },
    { map: crosswalkTex },
    { map: softParticleTex },
    { map: contactShadowTex },
    { map: edgeShadowTex },
    ...faceTextures.map(map => ({ map }))
  ], anisotropy);

  const exteriorGroup = new THREE.Group();
  const interiorGroup = new THREE.Group();
  interiorGroup.visible = false;
  scene.add(exteriorGroup, interiorGroup);

  const homes = Array.isArray(data.homes) ? data.homes : [];
  const streetIdentity = data.streetIdentity || {};
  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);

  // Shared soft contact AO for every grounded prop, car, and pedestrian.
  const contactShadowMaterial = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const contactShadowGeometry = new THREE.PlaneGeometry(1, 1);

  const windowMaterials = createWindowMaterials(THREE, windowTexVariants);
  const architectureMaterialCache = new Map();
  const activeMirrors = [];
  const architecture = buildArchitecture({
    THREE,
    parent: exteriorGroup,
    disposables,
    data,
    homes,
    streetIdentity,
    brickTex,
    sidewalkTex,
    stoneTex,
    edgeShadowTex,
    windowMaterials,
    unitBoxGeo,
    unitPlaneGeo,
    materialCache: architectureMaterialCache,
    qualityProfile,
    assetLoader,
    buildingGlbOverrides: proceduralRenderer ? null : BROOKLYN_BUILDING_GLB_OVERRIDES,
    onBuildingGlbLoaded: ({ buildingId, building, override, smartObjects, placement }) => {
      if (disposed || !override?.seamlessWalkIn || !smartObjects?.seamlessWalkIn) return;
      const colliderSpecs = buildSmartColliderSpecs(smartObjects, placement);
      const room = buildSmartRoomBounds(smartObjects, placement);
      const doorEntry = smartObjects.anchors.find(a => a.kind === "door-entry");
      if (room) {
        room.label = override.label || building?.name || buildingId;
        room.zoneId = doorEntry?.zoneId || buildingId;
        const existingIdx = smartRooms.findIndex(r => r.buildingId === buildingId);
        if (existingIdx >= 0) smartRooms[existingIdx] = room;
        else smartRooms.push(room);
      }
      smartBuildings.set(buildingId, { buildingId, smartObjects, placement, room });
      physics.setBuildingSmartColliders?.(buildingId, colliderSpecs, room);
      const mirrorAnchor = smartObjects.anchors.find(a => a.kind === "mirror");
      if (mirrorAnchor && Array.isArray(mirrorAnchor.position) && Array.isArray(placement?.position)) {
        const mx = placement.position[0] + mirrorAnchor.position[0];
        const my = placement.position[1] + mirrorAnchor.position[1];
        const mz = placement.position[2] + mirrorAnchor.position[2];
        const mirror = createBrooklynMirror({
          THREE,
          parent: exteriorGroup,
          mirrorCenter: [mx, my, mz],
          mirrorNormal: Array.isArray(mirrorAnchor.facing) ? mirrorAnchor.facing : [1, 0, 0],
          width: Number.isFinite(mirrorAnchor.width) ? mirrorAnchor.width : 1.9,
          height: Number.isFinite(mirrorAnchor.height) ? mirrorAnchor.height : 1.98,
          roomBounds: room,
          coarsePointer: isCoarsePointer,
          name: `mirror-${buildingId}`
        });
        activeMirrors.push(mirror);
      }
    }
  });
  const streetScene = buildStreet({
    THREE,
    parent: exteriorGroup,
    data,
    asphaltTex,
    sidewalkTex,
    laneTex,
    crosswalkTex,
    edgeShadowTex,
    manholeTex,
    grateTex,
    crossStreetCut: siblingData ? rearConnectorCut(1) : null
  });
  const streetProps = buildStreetProps({
    THREE,
    parent: exteriorGroup,
    data,
    disposables,
    homes,
    streetIdentity,
    street: streetScene.street,
    streetSurfaceY: streetScene.streetSurfaceY,
    asphaltTex,
    barkTex,
    foliageTex,
    woodTex,
    windowMaterials,
    contactShadowMaterial,
    contactShadowGeometry,
    unitBoxGeo,
    unitPlaneGeo,
    qualityProfile,
    skipProceduralMailboxes: !proceduralRenderer
  });
  const skyline = buildSkyline({
    THREE,
    parent: exteriorGroup,
    data,
    street: streetScene.street,
    skylineTex,
    unitBoxGeo,
    disposables,
    excludeBoxes: siblingData
      ? [{
          minX: PARALLEL_STREET_OFFSET_X * 0.5,
          maxX: PARALLEL_STREET_OFFSET_X + 24,
          minZ: -120,
          maxZ: (siblingData.movementBounds?.maxZ ?? 26) + 2.0
        }]
      : []
  });
  const entries = buildWorldEntries({
    THREE,
    parent: exteriorGroup,
    street: streetScene.street,
    unitBoxGeo,
    disposables,
    reducedMotion: isReducedMotion
  });
  const avenueBend = buildAvenueBend({
    THREE,
    parent: exteriorGroup,
    street: streetScene.street,
    unitBoxGeo,
    disposables
  });
  const vehicles = buildVehicles({
    THREE,
    parent: exteriorGroup,
    data,
    contactShadowMaterial,
    contactShadowGeometry,
    localParkedCarSlots: proceduralRenderer ? [] : BROOKLYN_RENAULT5_PARKED_CAR_SLOTS,
    disposables
  });
  // Use the single-source-of-truth GLB cast manifest so matching procedural
  // rigs are never spawned in Three.js mode (procedural fallback stays untouched
  // under ?renderer=procedural).
  const glbPedestrianSpecs = BROOKLYN_GLB_CAST_SPECS;
  const useGlbPedestrians = !proceduralRenderer && Boolean(assetLoader);
  const glbSkipIds = useGlbPedestrians ? new Set(BROOKLYN_GLB_SKIP_PROCEDURAL_IDS) : null;

  // GLB mode only: drop unnamed static procedural people sitting on top of a
  // static GLB slot (skipProceduralIds cannot match id-less entries). The data
  // object is left untouched, so ?renderer=procedural behaves exactly as before.
  const actorsData = useGlbPedestrians
    ? { ...data, people: filterUnnamedProceduralPeopleNearGlbSlots(data.people || []) }
    : data;
  const actors = buildActors({
    THREE,
    parent: exteriorGroup,
    scene,
    data: actorsData,
    streetSurfaceY: streetScene.streetSurfaceY,
    contactShadowMaterial,
    contactShadowGeometry,
    faceTex,
    faceTextures,
    softParticleTex,
    disposables,
    skipProceduralIds: glbSkipIds
  });
  const parallelBlock = siblingData
    ? buildParallelBlock({
        THREE,
        parent: exteriorGroup,
        disposables,
        siblingData,
        buildArchitecture,
        buildStreet,
        buildStreetProps,
        buildActors,
        buildVehicles,
        textures: {
          brickTex, asphaltTex, sidewalkTex, laneTex, crosswalkTex,
          stoneTex, edgeShadowTex, manholeTex, grateTex, barkTex, foliageTex,
          woodTex, faceTex, faceTextures, softParticleTex
        },
        windowMaterials,
        contactShadowMaterial,
        contactShadowGeometry,
        unitBoxGeo,
        unitPlaneGeo,
        buildPierAndSubmarine,
        materialCache: architectureMaterialCache,
        qualityProfile,
        assetLoader,
        buildingGlbOverrides: proceduralRenderer ? null : BROOKLYN_BUILDING_GLB_OVERRIDES,
        skipProceduralMailboxes: !proceduralRenderer
      })
    : null;
  skyLighting.setLampPositions([
    ...(streetProps.lamps || []),
    ...(parallelBlock?.lightFixtures || []),
    {
      x: -8.65,
      y: 5.15,
      z: -3.75,
      color: 0xffb85e,
      distance: 7.5,
      decay: 1.6,
      dayEnabled: true,
      baseIntensity: 3.2,
      nightIntensity: 6.0,
      fadeStartSq: 9 * 9,
      fadeEndSq: 16 * 16
    }
  ]);
  const instancedPropCount = streetScene.instancedPropCount + streetProps.instancedPropCount + vehicles.instancedPropCount;

  // Local Poly Haven street-prop GLBs replace their matching procedural
  // stand-ins once every model for a type loads; procedural stays under
  // ?renderer=procedural, in Node, or on any failed load. AC units mount on
  // the walkable alley's brick walls, clear of windows, signs, and sconces.
  const localModels = createBrooklynLocalModelPlacer({
    THREE,
    assetLoader,
    enabled: !proceduralRenderer
  });
  // Mount AC units on the decorative alley brick inner faces (not the building
  // mass planes at wallZNorth/South). Clearance keeps the bracket flush without
  // Z-fighting or sinking into brick.
  const alleyAirconMounts = resolveAlleyAirconMounts({
    clearance: ALLEY_WALL_CLEARANCE,
    mountClearance: 0.008
  });
  // AC units mount on the walkable alley's brick walls (alley.group is at
  // identity world transform). Parenting them under alley.group keeps world
  // coordinates unchanged and ties their lifecycle to the alley walls, which
  // runtime hides during interior mode so no AC pokes through the room.
  const alleyAirconParent = parallelBlock?.alley?.group || exteriorGroup;
  localModels.place({
    parent: exteriorGroup,
    airconParent: alleyAirconParent,
    streetProps,
    streetSurfaceY: streetScene.streetSurfaceY,
    airconMounts: alleyAirconMounts,
    street: data.street
  }).catch(() => {});
  const drivableCarRigs = new Map();
  localModels.placeRenault5({
    parent: exteriorGroup,
    slots: vehicles.parkedCarSlots,
    roadSurfaceY: streetScene.streetSurfaceY,
    hideProceduralSlot: vehicles.hideParkedCarSlot,
    onPlacedInstance(placed) {
      if (disposed || !placed?.carId || !placed?.wrapper) return;
      const steeringWheel = typeof placed.wrapper.getObjectByName === "function"
        ? placed.wrapper.getObjectByName("R5_Steering_Wheel")
        : null;
      drivableCarRigs.set(placed.carId, {
        group: placed.wrapper,
        isGlb: true,
        steeringWheel: steeringWheel || null,
        steeringWheelRestQuat: steeringWheel?.quaternion?.clone ? steeringWheel.quaternion.clone() : null,
        steeringWheelSpinQuat: steeringWheel ? new THREE.Quaternion() : null,
        steeringWheelAxis: steeringWheel ? new THREE.Vector3(0, 1, 0) : null
      });
    }
  }).catch(() => {});
  if (parallelBlock?.streetProps) {
    localModels.place({
      parent: parallelBlock.siblingGroup,
      streetProps: parallelBlock.streetProps,
      streetSurfaceY: parallelBlock.streetSurfaceY,
      street: siblingData?.street
    }).catch(() => {});
  }

  // Shared GLB cast (8 Blender 5.3 + MPFB 2.0.18 characters). Matching
  // procedural rigs were skipped during buildActors so zero duplicates exist in
  // Three.js. One shared animation library (animations.glb) loads once per scene.
  const glbPedestrians = [];
  const glbPlacers = [];
  const getGlbPedestrians = () => glbPedestrians;
  const animationLibrary = useGlbPedestrians
    ? createBrooklynAnimationLibrary({ THREE, assetLoader })
    : null;
  if (animationLibrary) {
    animationLibrary.load().catch(() => false);
  }
  const extraSidewalkObstacles = useGlbPedestrians
    ? [
        BROOKLYN_FAMILY_TRIO_OBSTACLE,
        BROOKLYN_VINYL_CRATE_OBSTACLE,
        ...getBrooklynPropColliders({
          parallelOffsetX: parallelBlock ? parallelBlock.offsetX : 0,
          isGreenpointPrimary: String(data.id || "").includes("greenpoint"),
          includeAlley: Boolean(parallelBlock)
        }),
        ...glbPedestrianSpecs
          .filter(spec => spec.static && !spec.indoor && !spec.seated)
          .map(spec => ({
            kind: "glb-static-npc",
            id: spec.label,
            x: spec.worldX,
            z: spec.worldZ,
            halfX: 0.22,
            halfZ: 0.22,
            radius: 0.24
          }))
      ]
    : null;
  const sidewalkObstacles = useGlbPedestrians
    ? collectSidewalkObstacles(data, { excludeIds: glbSkipIds, extraObstacles: extraSidewalkObstacles })
    : null;
  if (useGlbPedestrians) {
    for (const spec of glbPedestrianSpecs) {
      const placer = createGlbPedestrianPlacer({
        THREE,
        assetLoader,
        animationLibrary,
        defaultClip: spec.defaultClip || null,
        yawOffset: spec.yawOffset || 0,
        enabled: true,
        assetId: spec.assetId,
        targetHeight: spec.targetHeight,
        name: `${spec.label}-pedestrian`,
        estimatedBytes: spec.estimatedBytes,
        contactShadowMaterial,
        contactShadowGeometry
      });
      glbPlacers.push(placer);

      const hasWorldAnchor = Number.isFinite(spec.worldX) && Number.isFinite(spec.worldZ);
      const patrol = spec.patrolId ? (actors.patrolPeople || []).find(p => p.id === spec.patrolId) : null;
      const staticPerson = (spec.static && !hasWorldAnchor) ? (data.people || []).find(p => p.id === spec.staticPersonId) : null;
      if (!spec.static && !hasWorldAnchor && !patrol) {
        console.warn(`[brooklyn] ${spec.label} patrol "${spec.patrolId}" not found; skipping GLB pedestrian.`);
        placer.dispose();
        continue;
      }
      if (spec.static && !hasWorldAnchor && !staticPerson) {
        console.warn(`[brooklyn] ${spec.label} person "${spec.staticPersonId}" not found; skipping GLB pedestrian.`);
        placer.dispose();
        continue;
      }
      const rawSpawnX = hasWorldAnchor ? spec.worldX : (patrol ? patrol.currentX : staticPerson.position[0]);
      const rawSpawnZ = hasWorldAnchor ? spec.worldZ : (patrol ? patrol.currentZ : staticPerson.position[2]);
      const crossingState = spec.crossingRoute
        ? createOldManCrossingState(spec.crossingRoute)
        : null;
      const steerer = (!spec.static && !crossingState)
        ? createGlbPedestrianSteerer({
            id: spec.patrolId || spec.label,
            side: Number.isFinite(spec.side) ? spec.side : (rawSpawnX < 0 ? -1 : 1),
            startX: rawSpawnX,
            startZ: rawSpawnZ,
            corridorMinZ: spec.corridorMinZ,
            corridorMaxZ: spec.corridorMaxZ,
            initialDirection: Number.isFinite(spec.initialDirection) ? spec.initialDirection : (patrol?.direction ?? -1),
            speed: Number.isFinite(spec.speed) ? spec.speed : (patrol?.patrol?.speed || 0.8),
            config: Number.isFinite(spec.pedRadius) ? { pedRadius: spec.pedRadius } : null,
            obstacles: sidewalkObstacles
          })
        : null;
      const spawnX = crossingState ? crossingState.x : (steerer ? steerer.x : rawSpawnX);
      const spawnZ = crossingState ? crossingState.z : (steerer ? steerer.z : rawSpawnZ);
      const spawnY = Number.isFinite(spec.worldY) ? spec.worldY : streetScene.streetSurfaceY(spawnX);
      const spawnYaw = crossingState
        ? crossingState.yaw
        : (steerer
          ? steerer.yaw
          : (Number.isFinite(spec.yaw) ? spec.yaw : (((staticPerson?.rotationY ?? 0) * Math.PI) / 180)));

      placer.createPedestrian({
        x: spawnX,
        y: spawnY,
        z: spawnZ,
        yawOffset: spec.yawOffset || 0
      }).then(wrapper => {
        if (disposed) {
          disposeGlbPedestrian(THREE, wrapper);
          return;
        }
        if (!wrapper) {
          console.warn(`[brooklyn] ${spec.label} GLB unavailable; keeping empty slot.`);
          return;
        }
        const life = attachGlbCharacterLife(THREE, wrapper, spec, { disposables });
        if (spec.role === "smoker" && life?.emberMesh) {
          actors.setExternalSmokerTip?.(life.emberMesh, wrapper.userData.getSmokePuffAmount);
        }
        if (spec.hasHandCoffeeCup && life?.coffeeCupMesh && atmosphereFx) {
          const cupWorld = new THREE.Vector3();
          atmosphereFx.setCoffeeOrigin(out => {
            if (!wrapper.visible || !life.coffeeCupMesh) return null;
            life.coffeeCupMesh.getWorldPosition(cupWorld);
            out[0] = cupWorld.x;
            out[1] = cupWorld.y + 0.085;
            out[2] = cupWorld.z;
            return out;
          });
        }
        if (crossingState && spec.role === "crossing-elder") {
          const crossingPosScratch = [crossingState.x, spawnY, crossingState.z];
          const crossingSnapScratch = { position: crossingPosScratch, phase: crossingState.phase };
          actors.setExternalCrossingGuard?.(() => {
            crossingPosScratch[0] = crossingState.x;
            crossingPosScratch[1] = streetScene.streetSurfaceY(crossingState.x);
            crossingPosScratch[2] = crossingState.z;
            crossingSnapScratch.phase = crossingState.phase;
            return crossingSnapScratch;
          });
        }
        wrapper.rotation.y = spawnYaw;
        wrapper.visible = true;
        exteriorGroup.add(wrapper);
        glbPedestrians.push({
          label: spec.label,
          wrapper,
          patrolId: spec.static ? null : (spec.patrolId || null),
          defaultClip: spec.defaultClip || null,
          strideCadenceScale: spec.strideCadenceScale || 1,
          static: Boolean(spec.static),
          steerer,
          crossingState,
          x: spawnX,
          y: Number.isFinite(spec.worldY) ? spawnY : null,
          z: spawnZ,
          yaw: spawnYaw
        });
      }).catch(error => {
        console.warn(`[brooklyn] ${spec.label} GLB setup failed.`, error);
      });
    }
  }

  // Inspectable props (vinyl-crate) + optional provenance-gated CC0 glTF hook
  const inspectPropMeshes = new Map();
  for (const prop of physics.getInspectableProps()) {
    const mesh = createVinylCrateMesh(THREE, woodTex);
    mesh.position.set(prop.home.position.x, prop.home.position.y, prop.home.position.z);
    mesh.rotation.y = ((prop.home.rotationY || 0) * Math.PI) / 180;
    exteriorGroup.add(mesh);
    inspectPropMeshes.set(prop.propId, { mesh, prop });
    assetLoader.loadOptionalGltf(prop.propId).then(gltfRoot => {
      if (!gltfRoot || disposed) return;
      mesh.add(gltfRoot);
    }).catch(() => {});
  }

  const localPbrRepeats = resolveBrooklynLocalPbrRepeats(data, siblingData);
  const disposedProceduralTextures = new Set();
  const localPbrTextures = loadBrooklynLocalPbrTextures(THREE, {
    disposables,
    anisotropy,
    repeats: localPbrRepeats,
    enabled: !proceduralRenderer,
    maxTextureSize: qualityProfile.localPbrMaxTextureSize,
    onBatchReady(loadedBySurface) {
      applyBrooklynLocalPbrBatch({
        scene,
        loadedBySurface,
        proceduralTriplets: {
          brick: brickTex,
          asphalt: asphaltTex,
          concrete: sidewalkTex,
          wood: woodTex,
          stone: stoneTex
        },
        disposables,
        disposedTextures: disposedProceduralTextures
      });
    }
  });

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

  // Brooklyn birds (pigeons, sparrows on Atlantic Ave; herring gulls at Greenpoint pier).
  // Bypassed cleanly under ?renderer=procedural.
  const isGreenpointPrimary = String(data.id || "").includes("greenpoint");
  const birdsController = createBrooklynBirdsController({
    THREE,
    SkeletonUtils,
    parent: exteriorGroup,
    assetLoader,
    enabled: !proceduralRenderer,
    streetSurfaceY: streetScene.streetSurfaceY,
    parallelOffsetX: parallelBlock ? parallelBlock.offsetX : 0,
    isGreenpointPrimary,
    disposables
  });
  if (birdsController.enabled) {
    birdsController.load().catch(() => false);
  }

  // Brooklyn M2 GLB props (pharmacy goods, payphones, newsboxes, alley crates/boxes, fire escapes).
  const propsGlbPlacer = createBrooklynPropsGlbPlacer({
    THREE,
    parent: exteriorGroup,
    assetLoader,
    enabled: !proceduralRenderer,
    parallelOffsetX: parallelBlock ? parallelBlock.offsetX : 0,
    isGreenpointPrimary,
    disposables
  });
  if (propsGlbPlacer.enabled) {
    propsGlbPlacer.load().catch(() => false);
  }

  // Brooklyn M3 1984 GLB vehicles (sedan_1984 hero, taxi_1984 slot 1, wagon_1984 slot 3).
  const heroCarData = (data.cars || []).find(c => c.drivable === true) || null;
  const parkedCarEntries = (data.cars || []).filter(c => c !== heroCarData);
  const vehicles1984Controller = createBrooklynVehicles1984Controller({
    THREE,
    parent: exteriorGroup,
    assetLoader,
    enabled: !proceduralRenderer,
    heroCarData,
    heroRig: vehicles.heroRig,
    parkedCars: parkedCarEntries,
    hideParkedCarSlot: vehicles.hideParkedCarSlot,
    drivableCarRigs,
    streetSurfaceY: streetScene.streetSurfaceY,
    isGreenpointPrimary,
    disposables
  });
  if (vehicles1984Controller.enabled) {
    vehicles1984Controller.load().catch(() => false);
  }

  // Brooklyn M5 alphaMode="MASK" street trees (London Plane + Honey Locust) & rigged animals (cats + dogs).
  const treesGlbController = createBrooklynTreesGlbController({
    THREE,
    parent: exteriorGroup,
    assetLoader,
    enabled: !proceduralRenderer,
    streetProps,
    street: data.street
  });
  if (treesGlbController.enabled) {
    treesGlbController.load().catch(() => false);
  }
  const parallelTreesGlbController = parallelBlock?.streetProps
    ? createBrooklynTreesGlbController({
        THREE,
        parent: parallelBlock.siblingGroup,
        assetLoader,
        enabled: !proceduralRenderer,
        streetProps: parallelBlock.streetProps,
        street: siblingData?.street
      })
    : null;
  if (parallelTreesGlbController?.enabled) {
    parallelTreesGlbController.load().catch(() => false);
  }

  const animalsController = createBrooklynAnimalsController({
    THREE,
    SkeletonUtils,
    parent: exteriorGroup,
    assetLoader,
    enabled: !proceduralRenderer,
    dogSpecs: data.animals || [],
    streetSurfaceY: streetScene.streetSurfaceY,
    isGreenpointPrimary,
    includeCats: !isGreenpointPrimary,
    disposables
  });
  if (animalsController.enabled) {
    animalsController.load().catch(() => false);
  }
  const parallelAnimalsController = (parallelBlock?.siblingGroup && Array.isArray(siblingData?.animals))
    ? createBrooklynAnimalsController({
        THREE,
        SkeletonUtils,
        parent: parallelBlock.siblingGroup,
        assetLoader,
        enabled: !proceduralRenderer,
        dogSpecs: siblingData.animals,
        streetSurfaceY: parallelBlock.streetSurfaceY,
        isGreenpointPrimary: true,
        includeCats: false,
        disposables
      })
    : null;
  if (parallelAnimalsController?.enabled) {
    parallelAnimalsController.load().catch(() => false);
  }

  // Brooklyn M9 lightweight atmospheric micro-FX (street steam, coffee steam, interior dust motes).
  const atmosphereFx = createBrooklynAtmosphereFx({
    THREE,
    parent: exteriorGroup,
    softParticleTex,
    isGreenpointPrimary,
    parallelOffsetX: parallelBlock ? parallelBlock.offsetX : 0,
    reducedMotion: isReducedMotion,
    disposables
  });
  const interiorSignage = !proceduralRenderer
    ? createBrooklynInteriorSignage({
        THREE,
        parent: exteriorGroup,
        disposables,
        isGreenpointPrimary
      })
    : null;
  if (!proceduralRenderer && !isGreenpointPrimary) {
    for (const s of BROOKLYN_STEAM_STACK_ANCHORS) {
      atmosphereFx.addSteamAnchor(s.x, s.y, s.z, { id: s.id });
    }
  }

  // Brooklyn M10 live crosswalk traffic signals synced with vehicles & old_man_walker.
  const trafficSignalState = createTrafficSignalState({
    initialTime: 0,
    crosswalkZ: Number.isFinite(data.street?.crosswalkAt) ? data.street.crosswalkAt : 13.0
  });
  const trafficSignalVisuals = createBrooklynTrafficSignalVisuals({
    THREE,
    parent: exteriorGroup,
    anchors: getBrooklynTrafficSignalAnchors({
      parallelOffsetX: parallelBlock ? parallelBlock.offsetX : 0,
      isGreenpointPrimary
    }),
    enabled: !proceduralRenderer,
    disposables
  });

  // Brooklyn M11 shared seated bench state (unoccupied sidewalk benches).
  const seatedState = { active: false, benchId: null, eyeY: 1.18 };

  const livingWorld = createBrooklynLivingWorld({
    THREE,
    parent: exteriorGroup,
    enabled: !proceduralRenderer,
    parallelOffsetX: parallelBlock?.offsetX ?? 26,
    isGreenpointPrimary,
    disposables
  });

  const interiorStreamer = !proceduralRenderer && !isGreenpointPrimary
    ? createInteriorStreamer({ defaultUnloadGraceMs: 25000, loadingDoorRateScale: 0.42 })
    : null;

  const doorsController = createBrooklynDoorsController({
    THREE,
    parent: exteriorGroup,
    physics,
    enabled: !proceduralRenderer,
    isGreenpointPrimary,
    onDoorSwing: (doorId, isOpen) => {
      if (isOpen) interiorStreamer?.notifyDoorInteraction?.(doorId, performance.now());
      actions.getBrooklynAudio?.()?.playDoorCreak?.(isOpen);
    },
    disposables
  });

  const pianoApartment = createBrooklynPianoApartment({
    THREE,
    SkeletonUtils,
    parent: exteriorGroup,
    physics,
    assetLoader,
    animationLibrary,
    getSourceCharacter: label => {
      const hit = glbPedestrians.find(g => g.label === label);
      return hit?.wrapper?.userData?.instance || hit?.wrapper?.children?.[0] || null;
    },
    smartRooms,
    enabled: !proceduralRenderer,
    isGreenpointPrimary,
    disposables
  });

  const bedroomApartment = createBrooklynBedroomApartment({
    THREE,
    parent: exteriorGroup,
    physics,
    assetLoader,
    animationLibrary,
    enabled: !proceduralRenderer,
    isGreenpointPrimary,
    streamManaged: Boolean(interiorStreamer),
    disposables
  });

  const cornerCafe = createBrooklynCornerCafe({
    THREE,
    SkeletonUtils,
    parent: exteriorGroup,
    physics,
    assetLoader,
    animationLibrary,
    softParticleTex,
    getSourceCharacter: label => {
      const hit = glbPedestrians.find(g => g.label === label);
      return hit?.wrapper?.userData?.instance || hit?.wrapper?.children?.[0] || null;
    },
    enabled: !proceduralRenderer,
    isGreenpointPrimary,
    disposables
  });
  if (cornerCafe.enabled) {
    cornerCafe.load().catch(() => false);
  }

  if (interiorStreamer) {
    interiorStreamer.registerZone({
      id: "bedroom_apartment",
      doorIds: ["bedroom-stairwell-door", "bedroom-entry-door"],
      prewarmed: false,
      unloadGraceMs: 25000,
      isInsideOrApproach: pos => {
        const px = Number(pos?.[0]) || 0;
        const py = Number(pos?.[1]) || 0;
        const pz = Number(pos?.[2]) || 0;
        // Stairwell door approach, vestibule, stairs, upper landing, and 2nd-floor bedroom.
        const inFootprint = px >= 6.2 && px <= 12.6 && pz >= -12.2 && pz <= -2.0;
        const nearStairDoor = Math.hypot(px - 6.54, pz + 10.85) <= 2.4 && py < 3.0;
        return (inFootprint && py >= 2.8) || (px >= 6.4 && px <= 12.6 && pz >= -12.0 && pz <= -9.8) || nearStairDoor;
      },
      load: () => bedroomApartment.loadFurnishings(),
      dispose: () => bedroomApartment.disposeFurnishings()
    });
    interiorStreamer.registerZone({
      id: "piano_apartment",
      doorIds: ["stairwell-street-door", "apartment-entry-door"],
      prewarmed: true,
      load: () => pianoApartment.loadFurnishings(),
      dispose: () => pianoApartment.disposeFurnishings()
    });
  }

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
    woodTex,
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

  function setReducedMotion(next) {
    isReducedMotion = Boolean(next);
  }

  // Zero-extra-VRAM GLB clone replacing the low-poly procedural mannequin outside Corner Pharmacy window.
  let pharmacyBrowserWrap = null;
  let pharmacyBrowserMixer = null;
  let pharmacyBrowserAction = null;
  let pharmacyBrowserTried = false;
  let pharmacyBrowserBlink = null;
  function mountPharmacyBrowserClone(srcRoot, liveScale) {
    const cloned = SkeletonUtils.clone(srcRoot);
    if (liveScale && cloned.scale && typeof cloned.scale.setScalar === "function") {
      cloned.scale.setScalar(liveScale);
    }
    // Remove any mounted handheld coffee cup clone so her hands rest naturally at the window.
    const toRemove = [];
    cloned.traverse?.(node => {
      if (node?.name === "woman-casual-coffee-cup") toRemove.push(node);
    });
    for (const node of toRemove) node.parent?.remove?.(node);
    const restPose = typeof extractSkeletonRestPose === "function" ? extractSkeletonRestPose(cloned) : null;
    const clip = (restPose && typeof animationLibrary.getClipForTarget === "function")
      ? animationLibrary.getClipForTarget("standing_idle", restPose)
      : animationLibrary.getClip?.("standing_idle");
    if (!clip) return false;
    // Distinct from the Marina diner watcher (red top): navy top, slate pants,
    // darker hair. Cloned materials are registered for disposal.
    applyDistinctOutfitTint(cloned, {
      top: [0.09, 0.32, 0.88],
      pants: [0.38, 0.42, 0.50],
      hair: [0.55, 0.46, 0.40]
    }, disposables);
    const wrap = new THREE.Group();
    wrap.name = "pharmacy-window-browser-glb";
    wrap.position.set(6.18, 0.18, -15.6);
    wrap.rotation.y = Math.PI * 0.5;
    wrap.add(cloned);
    exteriorGroup.add(wrap);
    const mixer = new THREE.AnimationMixer(cloned);
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    mixer.update(0);

    // Minimal gentle blink (orbicularis fallback) for the browser clone.
    const blinkBones = [];
    const blinkScratchQ = new THREE.Quaternion();
    const blinkAxisX = new THREE.Vector3(1, 0, 0);
    cloned.traverse?.(node => {
      if (!node?.isBone) return;
      const key = String(node.name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
      if (key === "orbicularis03l" || key === "orbicularis03r") {
        blinkBones.push({ bone: node, rest: node.quaternion.clone(), sign: -1, scale: 0.52 });
      } else if (key === "orbicularis04l" || key === "orbicularis04r") {
        blinkBones.push({ bone: node, rest: node.quaternion.clone(), sign: 1, scale: 0.2 });
      }
    });
    pharmacyBrowserBlink = blinkBones.length > 0 ? { bones: blinkBones, q: blinkScratchQ, axisX: blinkAxisX, seed: 2.7 } : null;

    pharmacyBrowserWrap = wrap;
    pharmacyBrowserMixer = mixer;
    pharmacyBrowserAction = action;
    return true;
  }

  function tryMountPharmacyBrowser() {
    if (disposed || proceduralRenderer || pharmacyBrowserTried || !SkeletonUtils?.clone || !animationLibrary?.isLoaded?.()) return;
    const hit = glbPedestrians.find(g => g.label === "woman_casual");
    const liveSrc = hit?.wrapper?.userData?.instance || hit?.wrapper?.children?.[0] || null;
    if (!liveSrc) return;
    pharmacyBrowserTried = true;
    // Clone from the UNPOSED cached GLB root when available. Cloning the live
    // instance copied her mid-`drinking` bone pose (raised left arm, cup-grip
    // fingers, torso lean); tracks missing from standing_idle kept that pose,
    // which read as a twisted left arm/hand.
    const loadRoot = assetLoader && typeof assetLoader.loadOptionalGltf === "function"
      ? assetLoader.loadOptionalGltf("brooklyn-woman-casual").catch(() => null)
      : Promise.resolve(null);
    Promise.resolve(loadRoot).then(root => {
      if (disposed) return;
      try {
        const liveScale = liveSrc.scale?.x && liveSrc.scale.x > 0 ? liveSrc.scale.x : 1;
        if (root && mountPharmacyBrowserClone(root, liveScale)) return;
        mountPharmacyBrowserClone(liveSrc, liveScale);
      } catch {
        pharmacyBrowserTried = false;
        pharmacyBrowserBlink = null;
      }
    }).catch(() => {
      pharmacyBrowserTried = false;
    });
  }

  // Opt-in ?tune=smoker dev tuner: lazy import only when the query asks for it,
  // so normal play pays zero parse/DOM cost for brooklyn-smoker-tuner.js.
  let smokerTuner = null;
  let smokerTunerWanted = null;
  function tryMountSmokerTuner() {
    if (disposed || smokerTuner) return;
    if (smokerTunerWanted === null) {
      try {
        smokerTunerWanted = typeof location !== "undefined"
          && typeof location.search === "string"
          && new URLSearchParams(location.search).get("tune") === "smoker";
      } catch {
        smokerTunerWanted = false;
      }
    }
    if (!smokerTunerWanted) return;
    const frank = glbPedestrians.find(g => g.label === "man_smoker");
    if (!frank?.wrapper) return;
    import("./brooklyn-smoker-tuner.js").then(mod => {
      if (disposed || smokerTuner || !mod?.mountSmokerTuner) return;
      smokerTuner = mod.mountSmokerTuner({
        getTargetWrapper: () => glbPedestrians.find(g => g.label === "man_smoker")?.wrapper || null
      });
    }).catch(() => {});
  }

  function update(delta, time, rawInput) {
    if (disposed) return;
    tryMountPharmacyBrowser();
    tryMountSmokerTuner();
    if (pharmacyBrowserMixer && pharmacyBrowserAction) {
      pharmacyBrowserAction.timeScale = isReducedMotion ? 0 : 1;
      pharmacyBrowserMixer.update(Math.min(0.05, Math.max(0, delta || 0)));
      if (pharmacyBrowserBlink && !isReducedMotion) {
        const blink = computeBlinkAmount(runtime.simTime, pharmacyBrowserBlink.seed, false);
        const bones = pharmacyBrowserBlink.bones;
        for (let i = 0; i < bones.length; i += 1) {
          const b = bones[i];
          pharmacyBrowserBlink.q.setFromAxisAngle(pharmacyBrowserBlink.axisX, b.sign * blink * b.scale);
          b.bone.quaternion.copy(b.rest).multiply(pharmacyBrowserBlink.q);
        }
      } else if (pharmacyBrowserBlink && isReducedMotion) {
        const bones = pharmacyBrowserBlink.bones;
        for (let i = 0; i < bones.length; i += 1) {
          bones[i].bone.quaternion.copy(bones[i].rest);
        }
      }
    }
    runtimeLoop.update(delta, time, rawInput);
  }

  function getTelemetryText() {
    const pos = physics.getPlayerPosition();
    const d = physics.getDrivingState();
    const prefix = d.active ? `CAR ${Math.abs(d.speed).toFixed(1)}m/s · ` : "";
    return `${prefix}PBR · X ${pos[0].toFixed(1)} · Z ${pos[2].toFixed(1)}`;
  }

  function getDiagnostics() {
    const physStats = physics.getStats();
    return {
      environment: "street",
      renderer: "three-pbr",
      worldId: data.zones?.worldId || data.id,
      legacyWorldId: data.id,
      position: physStats.playerPosition,
      yaw: runtime.yaw,
      pitch: runtime.pitch,
      clockPhase: runtime.clockPhase,
      clockHour: runtime.clockHour,
      cameraMode: runtime.cameraMode,
      cameraFov: camera.fov,
      cameraAspect: camera.aspect,
      reducedMotion: isReducedMotion,
      coarsePointer: isCoarsePointer,
      qualityTier: qualityProfile.tier,
      shadowMapSize: skyLighting.shadowSize,
      hasPmremEnv: Boolean(scene.environment),
      anisotropy,
      environmentIntensity: scene.environmentIntensity,
      toneMappingExposure: renderer?.toneMappingExposure,
      instancedPropCount,
      localModelCount: localModels.getPlacedCount(),
      bauhausBuildingId: architecture.bauhausBuildingId,
      buildingGlbIds: architecture.buildingGlbIds,
      avenueBend: {
        length: avenueBend.length,
        buildings: avenueBend.buildingCount,
        lamps: avenueBend.lampCount
      },
      counts: {
        buildings: (data.buildings || []).length,
        homes: homes.length,
        portals: normalizedPortals.length,
        patrols: actors.patrolPeople.length,
        instancedProps: instancedPropCount,
        physicsBodies: physStats.bodyCount
      },
      physics: physStats,
      lastReleaseEvent: runtime.lastReleaseEvent,
      cutscene: {
        active: cutsceneState.active,
        kind: cutsceneState.kind,
        elapsed: cutsceneState.elapsed,
        duration: cutsceneState.duration,
        latched: cutsceneState.returnLatchSeconds > 0
      },
      theaterScreen: theaterScreenSurface.getDiagnostics(),
      portals: normalizedPortals.map(p => ({ id: p.id, targetRef: p.targetRef, realmGate: p.realmGate }))
    };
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
    getTelemetryText,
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
    setQaState(opts = {}) {
      if (disposed || !opts || typeof opts !== "object") return null;
      if (opts.exitCar) {
        physics.exitCar();
      }
      if (typeof opts.enterCarId === "string" && opts.enterCarId) {
        const entered = physics.enterCar(opts.enterCarId);
        if (entered && Number.isFinite(entered.yaw)) runtime.yaw = entered.yaw;
      } else if (opts.enterHeroCar) {
        const hero = physics.getHeroCar?.();
        if (hero?.id) {
          const entered = physics.enterCar(hero.id);
          if (entered && Number.isFinite(entered.yaw)) runtime.yaw = entered.yaw;
        }
      }
      if (Number.isFinite(opts.x) || Number.isFinite(opts.z)) {
        const cur = physics.getPlayerPosition();
        const nextX = Number.isFinite(opts.x) ? opts.x : cur[0];
        const nextY = Number.isFinite(opts.y) ? opts.y : cur[1];
        const nextZ = Number.isFinite(opts.z) ? opts.z : cur[2];
        const nextYaw = Number.isFinite(opts.yaw) ? opts.yaw : runtime.yaw;
        physics.setPlayerPose([nextX, nextY, nextZ], nextYaw);
        runtime.smoothedEyeY = NaN;
      }
      if (Number.isFinite(opts.yaw)) runtime.yaw = opts.yaw;
      if (Number.isFinite(opts.pitch)) runtime.pitch = opts.pitch;
      if (typeof opts.cameraMode === "string" && ["third-person", "overhead", "first-person"].includes(opts.cameraMode)) {
        runtime.cameraMode = opts.cameraMode;
        actions.syncCameraButton?.();
      }
      if (Number.isFinite(opts.clockHour)) {
        const hour = ((opts.clockHour % 24) + 24) % 24;
        // clockHourFromPhase(phase) maps phase 0 -> 12:00, so invert by -12h.
        runtime.clockPhase = (((hour - 12) / 24) % 1 + 1) % 1;
        runtime.clockHour = hour;
        runtime.nightAmount = getNightAmountForHour(hour);
      }
      if (Number.isFinite(opts.simTime)) {
        runtime.simTime = Math.max(0, opts.simTime);
      }
      if (typeof opts.headlightsOn === "boolean") {
        runtime.headlightsOn = opts.headlightsOn;
      }
      if (typeof opts.toggleDoorId === "string" && opts.toggleDoorId) {
        doorsController?.toggleDoor?.(opts.toggleDoorId, opts.doorOpen);
        doorsController?.update?.(1.0, { playerPos: physics.getPlayerPosition(), reducedMotion: true });
      }
      if (Number.isFinite(opts.streamerNowMs)) {
        interiorStreamer?.update?.(opts.streamerNowMs, physics.getPlayerPosition());
      }
      if (typeof opts.streamerRequestZone === "string" && opts.streamerRequestZone) {
        interiorStreamer?.requestLoad?.(opts.streamerRequestZone, Number.isFinite(opts.streamerNowMs) ? opts.streamerNowMs : performance.now());
      }
      runtimeLoop.update(0.016, runtime.simTime * 1000, {});
      return getDiagnostics();
    },
    getDiagnostics,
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
    // QA-only snapshot (allocates on demand, never in the frame loop).
    getLiveState() {
      const traffic = vehicles.ambientState;
      const glbSlotIdSet = new Set(BROOKLYN_GLB_PEDESTRIAN_IDS);
      let proceduralMatchesForGlbSlots = 0;
      scene.traverse(object => {
        const id = object?.userData?.patrolId || object?.userData?.personId;
        if (id && glbSlotIdSet.has(id)) proceduralMatchesForGlbSlots += 1;
      });
      return {
        ambientTraffic: {
          active: Boolean(traffic?.active),
          z: Math.round((traffic?.z ?? 0) * 100) / 100,
          direction: traffic?.direction ?? 0,
          speed: Math.round((traffic?.speed ?? 0) * 100) / 100,
          passCount: traffic?.passCount ?? 0
        },
        brickTexture: {
          anisotropy: brickTex.map?.anisotropy ?? 0,
          minFilter: brickTex.map?.minFilter ?? 0,
          magFilter: brickTex.map?.magFilter ?? 0,
          generateMipmaps: Boolean(brickTex.map?.generateMipmaps),
          hasBumpMap: Boolean(brickTex.bumpMap)
        },
        proceduralMatchesForGlbSlots,
        smartBuildings: Array.from(smartBuildings.values()).map(entry => ({
          buildingId: entry.buildingId,
          colliderCount: entry.smartObjects.colliders.length,
          anchorCount: entry.smartObjects.anchors.length,
          seamlessWalkIn: Boolean(entry.smartObjects.seamlessWalkIn)
        })),
        animationLibrary: {
          loaded: Boolean(animationLibrary?.isLoaded?.()),
          clipCount: animationLibrary ? animationLibrary.listClipNames().length : 0,
          clipNames: animationLibrary ? animationLibrary.listClipNames() : []
        },
        glbPedestrians: glbPedestrians.map(entry => {
          const w = entry.wrapper;
          const ud = w?.userData || {};
          const activeClip = typeof ud.getActiveClipName === "function" ? ud.getActiveClipName() : null;
          const act = (activeClip && ud.actionsByName instanceof Map ? ud.actionsByName.get(activeClip) : null)
            || ud.walkAction
            || null;
          return {
            label: entry.label || w?.name || null,
            patrolId: entry.patrolId,
            static: Boolean(entry.static),
            visible: Boolean(w?.visible),
            activeClip,
            availableClipCount: typeof ud.getAvailableClips === "function" ? ud.getAvailableClips().length : 0,
            x: Math.round((w?.position?.x ?? 0) * 1000) / 1000,
            y: Math.round((w?.position?.y ?? 0) * 1000) / 1000,
            z: Math.round((w?.position?.z ?? 0) * 1000) / 1000,
            yaw: Math.round((w?.rotation?.y ?? 0) * 10000) / 10000,
            hasContactShadow: Boolean(ud.hasContactShadow),
            naturalStrideSpeed: Math.round((ud.naturalStrideSpeed ?? 0) * 10000) / 10000,
            strideDisplacement: ud.strideDisplacement == null ? null : Math.round(ud.strideDisplacement * 10000) / 10000,
            timeScale: Math.round((act?.timeScale ?? 0) * 10000) / 10000,
            paused: Boolean(act?.paused),
            time: Math.round((act?.time ?? 0) * 10000) / 10000,
            instanceOffsetY: Math.round((ud.instance?.position?.y ?? 0) * 100000) / 100000
          };
        }),
        cast: actors.getLiveCastState(),
        playerBody: playerBody.getSnapshot(),
        birds: birdsController.getState(),
        doors: {
          stairwell: doorsController?.getOpenAmount?.("stairwell-street-door") ?? 0,
          apartment: doorsController?.getOpenAmount?.("apartment-entry-door") ?? 0,
          bedroomStairwell: doorsController?.getOpenAmount?.("bedroom-stairwell-door") ?? 0,
          bedroom: doorsController?.getOpenAmount?.("bedroom-entry-door") ?? 0
        },
        pianoApartment: pianoApartment?.getPianistState?.() ?? { loaded: false },
        bedroomApartment: bedroomApartment?.getSleepersState?.() ?? { man: { loaded: false }, woman: { loaded: false } },
        cornerCafe: cornerCafe?.getCafeState?.() ?? { enabled: false, loaded: false },
        interiorStreamer: interiorStreamer?.getSnapshot?.() ?? null
      };
    },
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
      safeDispose(() => smokerTuner?.dispose?.());
      smokerTuner = null;
      safeDispose(() => {
        for (const entry of glbPedestrians) {
          if (entry?.wrapper) {
            disposeGlbPedestrian(THREE, entry.wrapper);
            if (entry.wrapper.parent) entry.wrapper.parent.remove(entry.wrapper);
          }
        }
      });
      glbPedestrians.length = 0;
      safeDispose(() => {
        if (pharmacyBrowserMixer) pharmacyBrowserMixer.stopAllAction();
      });
      pharmacyBrowserMixer = null;
      pharmacyBrowserAction = null;
      safeDispose(() => {
        if (pharmacyBrowserWrap?.parent) {
          pharmacyBrowserWrap.parent.remove(pharmacyBrowserWrap);
        }
      });
      pharmacyBrowserWrap = null;
      safeDispose(() => {
        for (const placer of glbPlacers) placer?.dispose?.();
      });
      glbPlacers.length = 0;
      safeDispose(() => {
        for (const entry of smartBuildings.values()) disposeSmartObjects(entry.smartObjects);
      });
      smartBuildings.clear();
      smartRooms.length = 0;
      drivableCarRigs.clear();
      safeDispose(() => animationLibrary?.dispose?.());
      safeDispose(() => theaterScreenSurface?.dispose?.());
      safeDispose(() => birdsController?.dispose?.());
      safeDispose(() => propsGlbPlacer?.dispose?.());
      safeDispose(() => vehicles1984Controller?.dispose?.());
      safeDispose(() => treesGlbController?.dispose?.());
      safeDispose(() => parallelTreesGlbController?.dispose?.());
      safeDispose(() => animalsController?.dispose?.());
      safeDispose(() => parallelAnimalsController?.dispose?.());
      safeDispose(() => atmosphereFx?.dispose?.());
      safeDispose(() => interiorSignage?.dispose?.());
      safeDispose(() => livingWorld?.dispose?.());
      safeDispose(() => interiorStreamer?.disposeAll?.());
      safeDispose(() => doorsController?.dispose?.());
      safeDispose(() => pianoApartment?.dispose?.());
      safeDispose(() => bedroomApartment?.dispose?.());
      safeDispose(() => cornerCafe?.dispose?.());
      safeDispose(() => trafficSignalVisuals?.dispose?.());
      safeDispose(() => {
        for (const m of activeMirrors) m?.dispose?.();
      });
      activeMirrors.length = 0;
      safeDispose(() => localModels?.dispose?.());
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
