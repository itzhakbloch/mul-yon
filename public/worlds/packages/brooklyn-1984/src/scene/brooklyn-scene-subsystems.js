// Local GLB prop/car placement, inspectable props, ambient controllers,
// interior streaming, doors, and interior apartment/cafe subsystems for Brooklyn.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createVinylCrateMesh } from "./brooklyn-street-props.js";
import { ALLEY_WALL_CLEARANCE, resolveAlleyAirconMounts } from "./brooklyn-parallel-block.js";
import { BROOKLYN_RENAULT5_DIMENSIONS, createBrooklynLocalModelPlacer } from "./brooklyn-local-models.js";
import { createBrooklynBirdsController } from "./brooklyn-birds.js";
import {
  BROOKLYN_STEAM_STACK_ANCHORS,
  createBrooklynPropsGlbPlacer,
  getBrooklynTrafficSignalAnchors
} from "./brooklyn-props-glb.js";
import { createBrooklynTrafficSignalVisuals, createTrafficSignalState } from "./brooklyn-traffic-signals.js";
import { createBrooklynVehicles1984Controller } from "./brooklyn-vehicles-1984.js";
import { createBrooklynTreesGlbController } from "./brooklyn-trees-glb.js";
import { createBrooklynAnimalsController } from "./brooklyn-animals.js";
import { createBrooklynAtmosphereFx } from "./brooklyn-atmosphere-fx.js";
import { createBrooklynInteriorSignage } from "./brooklyn-interior-signage.js";
import { createBrooklynLivingWorld } from "./brooklyn-living-world.js";
import { createBrooklynDoorsController } from "./brooklyn-doors.js";
import { createBrooklynPianoApartment } from "./brooklyn-piano-apartment.js";
import { createBrooklynBedroomApartment } from "./brooklyn-bedroom-apartment.js";
import { createBrooklynCornerCafe } from "./brooklyn-corner-cafe.js";
import { createInteriorStreamer } from "../../../../../src/core/engine/interior-streamer.js";

export const BROOKLYN_RENAULT5_PARKED_CAR_SLOTS = Object.freeze([0, 2]);

export function buildExtraDrivableCars({ data, proceduralRenderer }) {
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
  return extraDrivableCars;
}

export function createBrooklynSceneSubsystems({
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
  streamScheduler = null,
  animationLibrary,
  getGlbPedestrians,
  softParticleTex,
  woodTex,
  disposables,
  proceduralRenderer,
  isReducedMotion,
  isGreenpointPrimary,
  actions,
  isDisposed
}) {
  // Local Poly Haven street-prop GLBs replace their matching procedural
  // stand-ins once every model for a type loads; procedural stays under
  // ?renderer=procedural, in Node, or on any failed load. AC units mount on
  // the walkable alley's brick walls, clear of windows, signs, and sconces.
  const localModels = createBrooklynLocalModelPlacer({
    THREE,
    assetLoader,
    enabled: !proceduralRenderer,
    scheduler: streamScheduler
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
      if (isDisposed() || !placed?.carId || !placed?.wrapper) return;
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

  // Inspectable props (vinyl-crate) + optional provenance-gated CC0 glTF hook
  const inspectPropMeshes = new Map();
  for (const prop of physics.getInspectableProps()) {
    const mesh = createVinylCrateMesh(THREE, woodTex);
    mesh.position.set(prop.home.position.x, prop.home.position.y, prop.home.position.z);
    mesh.rotation.y = ((prop.home.rotationY || 0) * Math.PI) / 180;
    exteriorGroup.add(mesh);
    inspectPropMeshes.set(prop.propId, { mesh, prop });
    assetLoader.loadOptionalGltf(prop.propId).then(gltfRoot => {
      if (!gltfRoot || isDisposed()) return;
      mesh.add(gltfRoot);
    }).catch(() => {});
  }

  // Brooklyn birds (pigeons, sparrows on Atlantic Ave; herring gulls at Greenpoint pier).
  // Bypassed cleanly under ?renderer=procedural.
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
      const hit = getGlbPedestrians().find(g => g.label === label);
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
      const hit = getGlbPedestrians().find(g => g.label === label);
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

  function disposeControllers(safeDispose) {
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
  }

  return {
    localModels,
    drivableCarRigs,
    inspectPropMeshes,
    birdsController,
    propsGlbPlacer,
    vehicles1984Controller,
    treesGlbController,
    parallelTreesGlbController,
    animalsController,
    parallelAnimalsController,
    atmosphereFx,
    interiorSignage,
    trafficSignalState,
    trafficSignalVisuals,
    seatedState,
    livingWorld,
    interiorStreamer,
    doorsController,
    pianoApartment,
    bedroomApartment,
    cornerCafe,
    disposeControllers
  };
}
