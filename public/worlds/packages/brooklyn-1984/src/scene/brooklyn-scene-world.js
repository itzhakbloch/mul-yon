// Shared procedural PBR textures, local PBR batch hook, and exterior/parallel
// world assembly for the Brooklyn Three.js scene adapter.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { BROOKLYN_GLB_SKIP_PROCEDURAL_IDS } from "./brooklyn-cast-glb.js";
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
  loadBrooklynLocalPbrTextures
} from "./brooklyn-local-pbr.js";
import { applyTextureAnisotropy } from "./brooklyn-common.js";
import {
  buildArchitecture,
  createWindowMaterials
} from "./brooklyn-architecture.js";
import { buildStreet } from "./brooklyn-street.js";
import { buildStreetProps } from "./brooklyn-street-props.js";
import { buildActors } from "./brooklyn-actors.js";
import { buildVehicles } from "./brooklyn-vehicles.js";
import { buildSkyline } from "./brooklyn-skyline.js";
import { buildWorldEntries, buildPierAndSubmarine } from "./brooklyn-entries.js";
import { buildAvenueBend } from "./brooklyn-avenue-bend.js";
import {
  buildParallelBlock,
  PARALLEL_STREET_OFFSET_X,
  rearConnectorCut
} from "./brooklyn-parallel-block.js";
import { BROOKLYN_BUILDING_GLB_OVERRIDES } from "./brooklyn-building-glb.js";
import { buildSmartColliderSpecs, buildSmartRoomBounds } from "./brooklyn-smart-objects.js";
import { createBrooklynMirror } from "./brooklyn-mirror.js";

const FACE_EXPRESSIONS = [-0.2, 0.25, 0.5, 0.1, 0.35];

export function resolveBrooklynLocalPbrRepeats(data, siblingData) {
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

export function buildBrooklynSceneWorld({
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
  localParkedCarSlots,
  isDisposed
}) {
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
    onBuildingGlbLoaded: ({ buildingId, building, override, smartObjects, placement, gltfRoot }) => {
      if (isDisposed() || !override?.seamlessWalkIn || !smartObjects?.seamlessWalkIn) return;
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
      if (buildingId === "corner-pharmacy" && room && gltfRoot && typeof THREE.PointLight === "function") {
        // Warm low-cost interior fill: one non-shadowing point light near room center,
        // 2.4m above derived floor (no per-frame updates; parented to gltfRoot for disposal).
        const light = new THREE.PointLight(0xffd6a1, 0.30, 8, 2);
        light.name = "pharmacy-interior-fill";
        light.castShadow = false;
        light.position.set((room.minX + room.maxX) * 0.5, room.floorY + 2.4, (room.minZ + room.maxZ) * 0.5);
        gltfRoot.updateWorldMatrix(true, false);
        gltfRoot.worldToLocal(light.position);
        gltfRoot.add(light);
      }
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
    localParkedCarSlots: proceduralRenderer ? [] : localParkedCarSlots,
    disposables
  });
  // Use the single-source-of-truth GLB cast manifest so matching procedural
  // rigs are never spawned in Three.js mode (procedural fallback stays untouched
  // under ?renderer=procedural).
  const useGlbPedestrians = !proceduralRenderer && Boolean(assetLoader);
  const glbSkipIds = useGlbPedestrians ? new Set(BROOKLYN_GLB_SKIP_PROCEDURAL_IDS) : null;

  // In Three.js/GLB mode suppress every procedural NPC from the world data so no
  // low-poly residents/patrols/duplicates spawn on top of (or far away from) GLB
  // characters. Procedural/WebGL1 fallback keeps the full people list intact.
  const actorsData = useGlbPedestrians
    ? { ...data, people: [] }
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
    includeHeroVignettes: !useGlbPedestrians,
    skipProceduralIds: glbSkipIds
  });
  const parallelBlock = siblingData
    ? buildParallelBlock({
        THREE,
        parent: exteriorGroup,
        disposables,
        siblingData: useGlbPedestrians ? { ...siblingData, people: [] } : siblingData,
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

  return {
    textures: {
      brickTex,
      asphaltTex,
      sidewalkTex,
      stoneTex,
      woodTex,
      softParticleTex
    },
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
  };
}

export function startBrooklynSceneLocalPbr({
  THREE,
  scene,
  data,
  siblingData,
  disposables,
  anisotropy,
  proceduralRenderer,
  qualityProfile,
  textures
}) {
  const { brickTex, asphaltTex, sidewalkTex, woodTex, stoneTex } = textures;
  const localPbrRepeats = resolveBrooklynLocalPbrRepeats(data, siblingData);
  const disposedProceduralTextures = new Set();
  return loadBrooklynLocalPbrTextures(THREE, {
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
}
