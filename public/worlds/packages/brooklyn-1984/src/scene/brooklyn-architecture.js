// Brooklyn building facades: brick masses, cornices, plinths, window bays,
// storefronts, signs, awnings, brownstone stoops, and reusable interiors.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { resolveStorefrontAvailability } from "../../../../../src/storefront-hours.js";
import { createAwningStripeTexture, createSignboardTexture } from "./brooklyn-pbr.js";
import { resolveBrooklynFacade } from "./brooklyn-facades.js";
import { resolveBuildingGlbOverride } from "./brooklyn-building-glb.js";
import { extractSmartObjects } from "./brooklyn-smart-objects.js";
import { BROOKLYN_LOCAL_PBR_NORMAL_SCALES, tagBrooklynLocalPbrMaterial } from "./brooklyn-local-pbr.js";
import { QUALITY_PRESETS } from "../../../../../src/core/engine/quality-profile.js";
import { addInstancedMesh, bakeGeometryColor, hash01, rgbToHex } from "./brooklyn-common.js";
import { buildBauhausFacade, pickBauhausBuilding } from "./brooklyn-bauhaus.js";

/**
 * Facade depth stack, measured in metres from the building wall plane.
 * Parallel layers that overlap must stay at least 0.02m apart so the depth
 * buffer never sees two coplanar faces; decals alone rely on polygonOffset.
 */
export const BROOKLYN_FACADE_OFFSETS = Object.freeze({
  windowGlass: 0.02,
  windowJamb: 0.08,
  windowLintel: 0.12,
  windowSill: 0.14,
  flowerBox: 0.23,
  storefrontGlass: 0.045,
  storefrontFrame: 0.1,
  shopDoorGlass: 0.05,
  shopDoorFrame: 0.11,
  shopDoorHandle: 0.17,
  plinth: 0.03,
  beltShadow: 0.05,
  belt: 0.06,
  brownstoneTransom: 0.04,
  brownstoneDoor: 0.05,
  brownstoneFrame: 0.12
});

/**
 * Awning depth stack for one storefront. Pure geometry so tests can verify the
 * clearances: the fabric clears the sign above and the brick behind, the
 * underlay sits inside the fabric's tilted slab without piercing it, and the
 * valance hangs below both.
 */
export function resolveAwningLayout({ faceX = 0, dir = 1, depth = 10, centerZ = 0 }) {
  const tilt = dir > 0 ? -0.28 : 0.28;
  return {
    sign: { p: [faceX + dir * 0.14, 3.18, centerZ], s: [0.14, 0.5, depth * 0.64] },
    fabric: { p: [faceX + dir * 0.3, 2.7, centerZ], r: [0, 0, tilt], s: [0.5, 0.05, depth * 0.56] },
    valance: { p: [faceX + dir * 0.52, 2.47, centerZ], s: [0.04, 0.2, depth * 0.56] },
    underlay: { p: [faceX + dir * 0.3, 2.645, centerZ], r: [0, 0, tilt], s: [0.36, 0.02, depth * 0.54] }
  };
}

/**
 * Clamp a furnishing footprint inside an inset interior shell with a 2cm
 * breathing gap, so shelves and menu boards never slice through walls.
 */
export function clampInteriorFurnishing({ x = 0, z = 0, width = 1, depth = 1, halfWidth = 4, halfDepth = 5.5, wallInset = 0.05, gap = 0.02 }) {
  const innerHalfW = Math.max(0.1, halfWidth - wallInset - 0.1);
  const innerBackZ = -halfDepth + wallInset + 0.1;
  const innerFrontZ = halfDepth - 0.1;
  return {
    x: Math.max(-innerHalfW + width * 0.5 + gap, Math.min(innerHalfW - width * 0.5 - gap, x)),
    z: Math.max(innerBackZ + depth * 0.5 + gap, Math.min(innerFrontZ - depth * 0.5 - gap, z))
  };
}

// Interior doorway/window trim clearance. Every trim box overhangs a wall
// strip edge, so it is pulled this far off the shared plane instead of sitting
// coplanar with it (1cm, far above depth-buffer precision at room distances).
export const INTERIOR_TRIM_CLEARANCE = 0.01;

/**
 * Resolved interior trim placements: jambs move outward off x = +/-doorW/2 and
 * shrink off y = 0 / y = doorH, the header clears both the wall above the door
 * and the jamb tops, the window hBar stays inside x = wx +/- windowW/2, and the
 * sill drops below the wall-below-window top at y = windowSill.
 */
export function resolveInteriorTrimClearances({
  clearance = INTERIOR_TRIM_CLEARANCE,
  doorW = 1.45,
  doorH = 2.35,
  windowW = 1.35,
  windowSill = 1.02,
  jambWidth = 0.12,
  headerHeight = 0.14,
  sillHeight = 0.08
} = {}) {
  return {
    clearance,
    jamb: {
      width: jambWidth,
      height: doorH - clearance * 2,
      centerX: doorW * 0.5 + jambWidth * 0.5 + clearance,
      centerY: doorH * 0.5
    },
    header: {
      height: headerHeight,
      centerY: doorH + headerHeight * 0.5 + clearance
    },
    hBar: {
      width: windowW - clearance * 2
    },
    sill: {
      height: sillHeight,
      centerY: windowSill - sillHeight * 0.5 - clearance
    }
  };
}

// In-world screening surface depth stack, measured in metres from the front
// face of the screen's backing box toward the room. Every layer clears the next
// by at least THEATER_SCREEN_LAYER_GAP so no two faces are coplanar or
// interleaved: the canvas plane used to sit inside the rail/curtain depth and
// only 14mm off the backing box, which read as a blank brown rectangle.
export const THEATER_SCREEN_LAYER_GAP = 0.02;
export const THEATER_SCREEN_RAIL_DEPTH = 0.02;
export const THEATER_SCREEN_CURTAIN_DEPTH = 0.02;

/** Ordered z-offsets from the backing-box front face: rail < canvas < curtain. */
export function resolveTheaterScreenDepthStack() {
  const gap = THEATER_SCREEN_LAYER_GAP;
  const rail = gap + THEATER_SCREEN_RAIL_DEPTH * 0.5;
  const canvas = rail + THEATER_SCREEN_RAIL_DEPTH * 0.5 + gap;
  const curtain = canvas + gap + THEATER_SCREEN_CURTAIN_DEPTH * 0.5;
  return { rail, canvas, curtain };
}

function getDoorZ(building, homes) {
  const home = homes.find(h => h.buildingId === building.id);
  if (home) return home.doorCenterZ;
  return building.position[1] + building.size[2] * 0.24;
}

export function createWindowMaterials(THREE, windowTexVariants) {
  // Window materials: three interior variants share crisp sash/mullion maps and
  // ramp only their glass emissive at dusk/night.
  return windowTexVariants.map(tex => new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.map,
    emissive: 0xffb45a,
    emissiveMap: tex.emissiveMap,
    emissiveIntensity: 0.1,
    roughnessMap: tex.roughnessMap,
    roughness: 1.0,
    metalness: 0.12,
    envMapIntensity: 0.65
  }));
}

export function buildArchitecture({
  THREE,
  parent,
  disposables,
  data,
  homes = [],
  streetIdentity = {},
  brickTex,
  sidewalkTex,
  stoneTex = sidewalkTex,
  edgeShadowTex,
  windowMaterials,
  unitBoxGeo,
  unitPlaneGeo,
  materialCache = null,
  qualityProfile = null,
  assetLoader = null,
  buildingGlbOverrides = null,
  onBuildingGlbLoaded = null
}) {
  const signboardOptions = qualityProfile?.signboard || QUALITY_PRESETS.desktop.signboard;
  const awningTex = createAwningStripeTexture(THREE, disposables, streetIdentity.awningAccent || [151, 59, 43]);
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.88, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  const sharedMats = materialCache instanceof Map ? materialCache : new Map();
  function getCachedMaterial(key, factory) {
    if (sharedMats.has(key)) return sharedMats.get(key);
    const mat = factory();
    sharedMats.set(key, mat);
    if (Array.isArray(disposables)) disposables.push(mat);
    return mat;
  }
  const storefrontSigns = [];
  const storefrontStates = {};
  const buildingMasses = new Map();
  const storefrontHoursList = Array.isArray(data.storefrontHours?.storefronts) ? data.storefrontHours.storefronts : [];
  let lastStorefrontUpdate = -Infinity;

  // Shared facade materials. Instanced trim carries per-instance colors so every
  // building keeps its own stone tone in a single draw call.
  const facadeTrimMat = tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.012,
    roughnessMap: stoneTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
    envMapIntensity: 0.3
  }), "stone");
  // Shared base architecture materials: per-building HSL tint moves into
  // vertexColors (masses) or instanceColor (plinths, belts, cornices).
  const brickTexKey = `${brickTex?.map?.uuid || ""}:${brickTex?.roughnessMap?.uuid || ""}`;
  const stoneTexKey = `${stoneTex?.map?.uuid || ""}:${stoneTex?.bumpMap?.uuid || ""}:${stoneTex?.roughnessMap?.uuid || ""}`;
  const sharedBrickMat = getCachedMaterial(
    `brick:shared:${brickTexKey}`,
    () => tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: brickTex.map,
      roughnessMap: brickTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.28
    }), "brick")
  );
  // Stone/plaster family for limestone, brownstone, stucco, and painted
  // masonry. Same local stone maps as the plinth/trim, so zero extra VRAM.
  const sharedStoneMassMat = getCachedMaterial(
    `stone-mass:shared:${stoneTexKey}`,
    () => tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: stoneTex.map,
      bumpMap: stoneTex.bumpMap,
      bumpScale: 0.012,
      roughnessMap: stoneTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.3
    }), "stone")
  );
  const sharedPlinthMat = getCachedMaterial(
    `plinth:shared:${stoneTexKey}`,
    () => tagBrooklynLocalPbrMaterial(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: stoneTex.map,
      bumpMap: stoneTex.bumpMap,
      bumpScale: 0.02,
      roughnessMap: stoneTex.roughnessMap,
      roughness: 0.92,
      metalness: 0.02
    }), "stone")
  );
  const sharedTrimMat = getCachedMaterial(
    "trim:shared",
    () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.02, envMapIntensity: 0.3 })
  );
  const corniceBandMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const corniceShadowColor = new THREE.Color(0x3b322b);
  const corniceCapColor = new THREE.Color(0xb8a889);
  const storefrontFrameMat = new THREE.MeshStandardMaterial({ color: 0x241f1a, roughness: 0.6, metalness: 0.1 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2a1b12, emissive: 0x805122, emissiveIntensity: 0.22, roughness: 0.55 });
  const ironTrimMat = new THREE.MeshStandardMaterial({ color: 0x24282a, metalness: 0.6, roughness: 0.5, envMapIntensity: 0.5 });
  const flowerBoxMat = new THREE.MeshStandardMaterial({ color: 0x6b3f2c, roughness: 0.9 });
  const hedgeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, envMapIntensity: 0.2 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08d4f, metalness: 0.8, roughness: 0.35, envMapIntensity: 0.7 });
  const awningUnderMat = new THREE.MeshStandardMaterial({ color: 0x2f2520, roughness: 0.95 });
  const edgeShadowMat = new THREE.MeshBasicMaterial({
    map: edgeShadowTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  const windowGeo = new THREE.PlaneGeometry(1.15, 1.52);
  const hedgeGeo = new THREE.IcosahedronGeometry(0.5, 0);

  const windowBuckets = [[], [], []];
  const doorGlassEntries = [];
  const trimEntries = [];
  const frameEntries = [];
  const doorEntries = [];
  const displayEntries = [];
  const awningEntries = [];
  const awningUnderEntries = [];
  const handleEntries = [];
  const railEntries = [];
  const flowerBoxEntries = [];
  const hedgeEntries = [];
  const facadeAoEntries = [];
  const plinthEntries = [];
  const trimCourseEntries = [];
  const corniceBandEntries = [];
  const glbEntries = [];
  const signMats = [];

  // Buildings: PBR brick, layered cornices, recessed window assemblies,
  // per-building tint variation, storefront assemblies, and brownstone stoops.
  const bauhausBuilding = pickBauhausBuilding(data, homes);
  for (const [bi, building] of (data.buildings || []).entries()) {
    const [cx, cz] = building.position;
    const [bw, bh, bd] = building.size;
    const dir = building.side === "left" ? 1 : -1;
    const faceX = cx + dir * (bw * 0.5);

    // One International-Style contrast building replaces the brick facade of a
    // single non-home storefront; its footprint, doorway, and collider contract
    // stay exactly as declared in the world JSON.
    if (bauhausBuilding && building.id === bauhausBuilding.id) {
      const bauhaus = buildBauhausFacade({ THREE, parent, building, doorZ: getDoorZ(building, homes), disposables });
      // Register the mass so entering any interior can cull it like every other
      // building shell (it is the only facade that bypasses the brick path).
      if (bauhaus?.mass) buildingMasses.set(bauhaus.buildingId, bauhaus.mass);
      continue;
    }

    // Optional unified GLB building: one root replaces every fragmented
    // facade piece (mass, window buckets, trim, sign, awning) so interior
    // entry hides the entire building as a single unit.
    const glbOverride = buildingGlbOverrides ? resolveBuildingGlbOverride(building.id) : null;
    if (glbOverride) {
      const overrideFacade = resolveBrooklynFacade(building);
      const root = new THREE.Group();
      root.name = `building-glb-${building.id}`;
      root.position.set(cx, 0, cz);
      root.userData.buildingId = building.id;
      root.userData.glbAssetId = glbOverride.assetId;
      parent.add(root);
      buildingMasses.set(building.id, root);
      const schedule = storefrontHoursList.find(entry => entry.storefrontId === building.id);
      if (schedule) {
        storefrontSigns.push({
          storefrontId: building.id,
          name: building.name,
          schedule,
          position: [faceX + dir * 0.35, 2.45, getDoorZ(building, homes)]
        });
      }
      glbEntries.push({
        root,
        building,
        override: glbOverride,
        facadeColor: new THREE.Color(rgbToHex(overrideFacade.tint, 0x824738))
      });
      continue;
    }

    const facade = resolveBrooklynFacade(building);
    const facadeColor = new THREE.Color(rgbToHex(facade.tint, 0x824738));
    facadeColor.offsetHSL(
      (hash01(41, bi, 3) - 0.5) * 0.02,
      (hash01(43, bi, 5) - 0.5) * 0.08,
      (hash01(47, bi, 7) - 0.5) * 0.06
    );
    const trimColor = new THREE.Color(rgbToHex(building.trim, 0xcab086));
    trimColor.offsetHSL(0, (hash01(53, bi, 2) - 0.5) * 0.05, (hash01(59, bi, 6) - 0.5) * 0.05);

    // Per-building facade material inside its texture family (brick or
    // stone/plaster): subtle tint + roughness variation across adjacent
    // buildings using the shared maps (zero extra VRAM).
    const baseMassMat = facade.surface === "stone" ? sharedStoneMassMat : sharedBrickMat;
    const massMat = baseMassMat.clone();
    massMat.color = new THREE.Color().setHSL(
      0.04 + (hash01(61, bi, 11) - 0.5) * 0.03,
      0.08 + hash01(67, bi, 13) * 0.06,
      0.94 + (hash01(71, bi, 17) - 0.5) * 0.08
    );
    massMat.roughness = Math.max(0.55, Math.min(1, facade.roughness + (hash01(73, bi, 19) - 0.5) * 0.18));
    massMat.envMapIntensity = facade.envMapIntensity;
    if (Array.isArray(disposables)) disposables.push(massMat);

    const mass = new THREE.Mesh(bakeGeometryColor(THREE, new THREE.BoxGeometry(bw, bh, bd), facadeColor), massMat);
    mass.position.set(cx, bh * 0.5, cz);
    mass.castShadow = true;
    mass.receiveShadow = true;
    mass.name = `building-mass-${building.id}`;
    mass.userData.facadeStyle = facade.style;
    mass.userData.facadeSurface = facade.surface;
    parent.add(mass);
    buildingMasses.set(building.id, mass);

    // Foundation plinth, belt course, and three-band cornice (instanced below).
    plinthEntries.push({
      p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.plinth, 0.45, cz],
      s: [0.12, 0.9, bd + 0.06],
      color: trimColor.clone().multiplyScalar(0.5)
    });
    trimCourseEntries.push(
      { p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.belt, 3.62, cz], s: [0.18, 0.22, bd + 0.06], color: trimColor },
      { p: [cx, bh + 0.2, cz], s: [bw + 0.44, 0.24, bd + 0.3], color: trimColor }
    );
    corniceBandEntries.push(
      { p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.beltShadow, 3.47, cz], s: [0.14, 0.05, bd + 0.08], color: corniceShadowColor },
      { p: [cx, bh + 0.02, cz], s: [bw + 0.3, 0.14, bd + 0.2], color: corniceShadowColor },
      { p: [cx, bh + 0.36, cz], s: [bw + 0.36, 0.1, bd + 0.24], color: corniceCapColor }
    );

    // Upper-story window bays (glass instanced per interior variant).
    const floors = Math.max(2, building.floors || 3);
    const cols = 3;
    for (let f = 1; f < floors; f += 1) {
      const wy = 4.65 + (f - 1) * ((bh - 5.2) / Math.max(1, floors - 1));
      for (let c = 0; c < cols; c += 1) {
        const wz = cz - bd * 0.3 + c * (bd * 0.3);
        const variant = Math.floor(hash01(503, bi, f * 10 + c) * 3) % 3;
        windowBuckets[variant].push({
          p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.windowGlass, wy, wz],
          r: [0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0]
        });
        trimEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.windowLintel, wy + 0.86, wz], s: [0.2, 0.14, 1.4], color: trimColor });
        trimEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.windowSill, wy - 0.83, wz], s: [0.22, 0.1, 1.48], color: trimColor });
        trimEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.windowJamb, wy, wz - 0.66], s: [0.12, 1.68, 0.1], color: trimColor });
        trimEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.windowJamb, wy, wz + 0.66], s: [0.12, 1.68, 0.1], color: trimColor });
        if (hash01(601, bi, f * 31 + c) > 0.67) {
          flowerBoxEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.flowerBox, wy - 0.98, wz], s: [0.18, 0.16, 1.05] });
          for (let t = 0; t < 3; t += 1) {
            hedgeEntries.push({
              p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.flowerBox, wy - 0.86, wz - 0.32 + t * 0.32],
              s: [0.34, 0.26 + hash01(701, bi, t) * 0.12, 0.34],
              color: new THREE.Color().setHSL(0.27 + hash01(703, bi, t) * 0.04, 0.32, 0.24 + hash01(707, bi, t) * 0.08)
            });
          }
        }
      }
    }

    // Dentil blocks under the cornice.
    for (let d = 0; d < 11; d += 1) {
      trimEntries.push({
        p: [faceX + dir * 0.13, bh - 0.06, cz - bd * 0.45 + d * (bd * 0.09)],
        s: [0.16, 0.16, 0.14],
        color: trimColor
      });
    }

    // Storefront ground floor: sign, awning, recessed display, and shop door.
    const signBg = building.signColor || streetIdentity.awningAccent || [47, 77, 74];
    const home = homes.find(h => h.buildingId === building.id);
    const doorZ = getDoorZ(building, homes);
    if (building.type !== "brownstone") {
      const signW = bd * 0.64;
      const signH = 0.5;
      const signTex = createSignboardTexture(THREE, disposables, {
        text: building.name,
        subtext: home ? "WALK IN" : "",
        bgRgb: signBg,
        trimRgb: building.trim || [212, 184, 134],
        meshWidth: signW,
        meshHeight: signH,
        ...signboardOptions
      });
      const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffe1b0),
      emissiveMap: signTex,
      emissiveIntensity: 0.06,
      roughness: 0.45,
      metalness: 0.12,
      envMapIntensity: 0.5
    });
    signMats.push(signMat);
      const signMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, signH, signW), signMat);
      signMesh.position.set(faceX + dir * 0.14, 3.18, cz);
      signMesh.castShadow = false;
      parent.add(signMesh);

      // Layered awning with real clearance in the rotated frame (see
      // resolveAwningLayout): fabric 6cm off the brick and under the sign,
      // underlay 2cm inside the fabric, valance below both.
      const awning = resolveAwningLayout({ faceX, dir, depth: bd, centerZ: cz });
      awningEntries.push(awning.fabric, awning.valance);
      awningUnderEntries.push(awning.underlay);

      const displayCenter = doorZ <= cz ? cz + bd * 0.18 : cz - bd * 0.18;
      displayEntries.push({
        p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.storefrontGlass, 1.44, displayCenter],
        r: [0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0],
        s: [bd * 0.32, 1.56, 1]
      });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.storefrontFrame, 2.32, displayCenter], s: [0.16, 0.16, bd * 0.38] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.storefrontFrame, 1.38, displayCenter - bd * 0.18], s: [0.16, 1.82, 0.12] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.storefrontFrame, 1.38, displayCenter + bd * 0.18], s: [0.16, 1.82, 0.12] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.storefrontFrame, 0.42, displayCenter], s: [0.16, 0.36, bd * 0.38] });

      doorGlassEntries.push({
        p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.shopDoorGlass, 1.275, doorZ],
        r: [0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0],
        s: [0.92, 1.55, 1]
      });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.shopDoorFrame, 2.2, doorZ], s: [0.18, 0.14, 1.1] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.shopDoorFrame, 1.2, doorZ - 0.52], s: [0.18, 2.0, 0.1] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.shopDoorFrame, 1.2, doorZ + 0.52], s: [0.18, 2.0, 0.1] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.shopDoorFrame, 0.32, doorZ], s: [0.18, 0.34, 1.0] });
      handleEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.shopDoorHandle, 1.15, doorZ + 0.32], s: [0.05, 0.22, 0.04] });
      trimEntries.push({ p: [faceX + dir * 0.2, 0.2, doorZ], s: [0.45, 0.08, 1.3], color: trimColor });
    } else {
      // Brownstone: paneled door, transom, stone surround, stepped stoop, rails.
      const dw = home?.doorwayWidth || 1.45;
      doorEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.brownstoneDoor, 1.15, doorZ], s: [0.14, 2.3, dw * 0.9] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.brownstoneFrame, 1.35, doorZ - dw * 0.5 - 0.08], s: [0.2, 2.7, 0.16] });
      frameEntries.push({ p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.brownstoneFrame, 1.35, doorZ + dw * 0.5 + 0.08], s: [0.2, 2.7, 0.16] });
      trimEntries.push({ p: [faceX + dir * 0.12, 2.67, doorZ], s: [0.24, 0.3, dw + 0.44], color: trimColor });
      displayEntries.push({
        p: [faceX + dir * BROOKLYN_FACADE_OFFSETS.brownstoneTransom, 2.375, doorZ],
        r: [0, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0],
        s: [dw * 0.82, 0.25, 1]
      });
      // Stepped stoop: each slab's back face stays 2cm proud of the brick plane
      // (half-depth + 0.02) so no trim box is flush/coplanar with the facade.
      trimEntries.push({ p: [faceX + dir * 0.395, 0.26, doorZ], s: [0.75, 0.18, dw + 0.6], color: trimColor });
      trimEntries.push({ p: [faceX + dir * 0.27, 0.43, doorZ], s: [0.5, 0.18, dw + 0.5], color: trimColor });
      trimEntries.push({ p: [faceX + dir * 0.17, 0.6, doorZ], s: [0.3, 0.18, dw + 0.4], color: trimColor });
      for (const side of [-1, 1]) {
        railEntries.push({ p: [faceX + dir * 0.42, 0.62, doorZ + side * (dw * 0.5 + 0.2)], s: [0.05, 0.62, 0.05] });
        railEntries.push({ p: [faceX + dir * 0.3, 0.9, doorZ + side * (dw * 0.5 + 0.2)], s: [0.78, 0.05, 0.05] });
      }
    }

    // Soft contact strip where the facade meets the sidewalk.
    facadeAoEntries.push({
      p: [faceX + dir * 0.275, 0.183, cz],
      r: [-Math.PI / 2, 0, 0],
      s: [dir * 0.55, bd, 1]
    });

    const schedule = storefrontHoursList.find(entry => entry.storefrontId === building.id);
    if (schedule) {
      storefrontSigns.push({
        storefrontId: building.id,
        name: building.name,
        schedule,
        position: [faceX + dir * 0.35, 2.45, getDoorZ(building, homes)]
      });
    }
  }

  // Mount each unified building GLB under its root. Until (or unless) the
  // asset resolves, one solid fallback mass keeps the block complete; the
  // legible canvas sign overlay is reused from the procedural path but stays
  // a child of the same root, so it can never float separately.
  const buildingGlbIds = [];
  for (const entry of glbEntries) {
    const { root, building, override, facadeColor } = entry;
    const [bw, bh, bd] = building.size;
    const dir = building.side === "left" ? 1 : -1;
    const home = homes.find(h => h.buildingId === building.id);
    buildingGlbIds.push(building.id);

    const fallback = new THREE.Mesh(
      bakeGeometryColor(THREE, new THREE.BoxGeometry(bw, bh, bd), facadeColor),
      sharedBrickMat
    );
    fallback.name = `building-mass-${building.id}-glb-fallback`;
    fallback.position.set(0, bh * 0.5, 0);
    fallback.castShadow = true;
    fallback.receiveShadow = true;
    root.add(fallback);

    const signW = bd * 0.64;
    const signH = 0.5;
    const signTex = createSignboardTexture(THREE, disposables, {
      text: building.name,
      subtext: home ? "WALK IN" : "",
      bgRgb: building.signColor || streetIdentity.awningAccent || [47, 77, 74],
      trimRgb: building.trim || [212, 184, 134],
      meshWidth: signW,
      meshHeight: signH,
      ...signboardOptions
    });
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffe1b0),
      emissiveMap: signTex,
      emissiveIntensity: 0.06,
      roughness: 0.45,
      metalness: 0.12,
      envMapIntensity: 0.5
    });
    signMats.push(signMat);
    const signMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, signH, signW), signMat);
    signMesh.name = `storefront-sign-${building.id}`;
    signMesh.position.set(dir * (bw * 0.5 + 0.15), 3.18, 0);
    root.add(signMesh);

    if (assetLoader?.loadOptionalGltf) {
      assetLoader.loadOptionalGltf(override.assetId).then(gltfRoot => {
        if (!gltfRoot || !root.parent) return;
        gltfRoot.name = `${building.id}-glb`;
        root.add(gltfRoot);
        root.remove(fallback);
        fallback.geometry.dispose();
        if (typeof onBuildingGlbLoaded === "function") {
          onBuildingGlbLoaded({
            buildingId: building.id,
            building,
            override,
            gltfRoot,
            smartObjects: extractSmartObjects(gltfRoot),
            placement: { position: [root.position.x, root.position.y, root.position.z], yaw: root.rotation.y || 0, scale: 1 }
          });
        }
      }).catch(() => {});
    }
  }

  // Instanced facade detail: about a dozen draw calls for the whole avenue.
  windowBuckets.forEach((entries, i) => addInstancedMesh(THREE, parent, windowGeo, windowMaterials[i], entries, { receiveShadow: true }));
  addInstancedMesh(THREE, parent, unitBoxGeo, facadeTrimMat, trimEntries, { castShadow: true, receiveShadow: true });
  addInstancedMesh(THREE, parent, unitBoxGeo, storefrontFrameMat, frameEntries, { castShadow: true });
  addInstancedMesh(THREE, parent, unitBoxGeo, doorMat, doorEntries);
  addInstancedMesh(THREE, parent, unitPlaneGeo, windowMaterials[2], displayEntries, { receiveShadow: true });
  addInstancedMesh(THREE, parent, unitPlaneGeo, windowMaterials[0], doorGlassEntries);
  const awningInst = addInstancedMesh(THREE, parent, unitBoxGeo, awningMat, awningEntries, { castShadow: true });
  addInstancedMesh(THREE, parent, unitBoxGeo, awningUnderMat, awningUnderEntries);
  addInstancedMesh(THREE, parent, unitBoxGeo, brassMat, handleEntries);
  addInstancedMesh(THREE, parent, unitBoxGeo, ironTrimMat, railEntries);
  addInstancedMesh(THREE, parent, unitBoxGeo, flowerBoxMat, flowerBoxEntries);
  addInstancedMesh(THREE, parent, hedgeGeo, hedgeMat, hedgeEntries);
  addInstancedMesh(THREE, parent, unitPlaneGeo, edgeShadowMat, facadeAoEntries);
  const plinthInst = addInstancedMesh(THREE, parent, unitBoxGeo, sharedPlinthMat, plinthEntries, { receiveShadow: true });
  if (plinthInst) plinthInst.name = "building-plinths";
  const trimCourseInst = addInstancedMesh(THREE, parent, unitBoxGeo, sharedTrimMat, trimCourseEntries, { castShadow: true });
  if (trimCourseInst) trimCourseInst.name = "building-trim-courses";
  const corniceBandInst = addInstancedMesh(THREE, parent, unitBoxGeo, corniceBandMat, corniceBandEntries);
  if (corniceBandInst) corniceBandInst.name = "building-cornice-bands";
  disposables.push(flowerBoxMat, hedgeMat, corniceBandMat);

  return {
    storefrontSigns,
    storefrontStates,
    buildingMasses,
    buildingGlbIds,
    bauhausBuildingId: bauhausBuilding?.id ?? null,
    refreshStorefrontStates(nowMs, force = false) {
      if (!force && nowMs - lastStorefrontUpdate < 15000) return;
      lastStorefrontUpdate = nowMs;
      const refMs = Date.now();
      for (const sign of storefrontSigns) {
        const res = resolveStorefrontAvailability(sign.schedule, refMs);
        if (res.ok) storefrontStates[sign.storefrontId] = res;
      }
    },
    setAtmosphere(atmo) {
      for (const mat of windowMaterials) mat.emissiveIntensity = atmo.windowGlow;
      const signGlow = Math.max(0.06, Math.min(0.85, (atmo.windowGlow - 0.12) * 0.42));
      for (const mat of signMats) mat.emissiveIntensity = signGlow;
    },
    updateBreeze(simTime, reducedMotion = false) {
      if (!awningInst) return;
      awningInst.position.y = reducedMotion ? 0 : Math.sin(simTime * 1.45) * 0.008;
    }
  };
}

export function buildInteriorGroup({ THREE, home, woodTex, disposables }) {
  const group = new THREE.Group();
  const interior = home?.interior;
  if (!interior) return group;
  const [w, h, d] = interior.size || [8, 3.2, 11];
  const halfW = w * 0.5;
  const halfD = d * 0.5;

  const isWoodFloor = interior.floorStyle !== "tile";
  const hasWoodNormal = isWoodFloor && Boolean(woodTex?.normalMap);
  const hasWoodRoughness = isWoodFloor && Boolean(woodTex?.roughnessMap);
  const floorMat = new THREE.MeshStandardMaterial({
    color: rgbToHex(interior.floorColor, 0x5c4230),
    map: isWoodFloor ? (woodTex?.map || null) : null,
    ...(hasWoodNormal ? {
      normalMap: woodTex.normalMap,
      normalScale: new THREE.Vector2(BROOKLYN_LOCAL_PBR_NORMAL_SCALES.wood, BROOKLYN_LOCAL_PBR_NORMAL_SCALES.wood)
    } : {}),
    ...(hasWoodRoughness ? {
      roughnessMap: woodTex.roughnessMap,
      roughness: 1.0
    } : {
      roughness: isWoodFloor ? 0.72 : 0.48
    })
  });
  if (isWoodFloor) tagBrooklynLocalPbrMaterial(floorMat, "wood");
  const wallMat = new THREE.MeshStandardMaterial({
    color: rgbToHex(interior.wallColor, 0xb8a284),
    roughness: 0.9
  });
  const ceilMat = new THREE.MeshStandardMaterial({
    color: rgbToHex(interior.ceilingColor, 0xcdc2a9),
    roughness: 0.92
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: rgbToHex(interior.trimColor, 0x6c4831),
    roughness: 0.65
  });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ceilMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = h;
  group.add(ceiling);

  // Shell walls sit 5cm inside the room envelope so no exterior facade layer
  // (plinth, trim base, door frame) can share their plane when an interior is
  // aligned to the street, and the inner faces never touch the floor edge.
  const wallInset = 0.05;
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), wallMat);
  backWall.position.set(0, h * 0.5, -halfD + wallInset);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, d), wallMat);
  leftWall.position.set(-halfW + wallInset, h * 0.5, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, d), wallMat);
  rightWall.position.set(halfW - wallInset, h * 0.5, 0);
  group.add(backWall, leftWall, rightWall);

  // Street-facing wall is built around real apertures: an open doorway plus two
  // framed windows with lightly tinted glass so the live street shows through.
  const frontZ = halfD;
  const doorW = home.doorwayWidth || 1.45;
  const doorH = 2.35;
  const windowW = 1.35;
  const windowH = 1.15;
  const windowSill = 1.02;
  const windowCenters = [-2.35, 2.35];
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0xbcd8e0,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    roughness: 0.08,
    metalness: 0.1,
    envMapIntensity: 0.9,
    side: THREE.DoubleSide
  });
  disposables.push(windowGlassMat);

  const openings = [
    { x0: -doorW / 2, x1: doorW / 2, y0: 0, y1: doorH },
    ...windowCenters.map(wx => ({ x0: wx - windowW / 2, x1: wx + windowW / 2, y0: windowSill, y1: windowSill + windowH }))
  ];
  const cuts = [-halfW, ...openings.flatMap(opening => [opening.x0, opening.x1]), halfW].sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i += 1) {
    const x0 = cuts[i];
    const x1 = cuts[i + 1];
    const mid = (x0 + x1) / 2;
    const opening = openings.find(entry => mid > entry.x0 && mid < entry.x1);
    const spans = opening
      ? [[0, opening.y0], [opening.y1, h]]
      : [[0, h]];
    for (const [y0, y1] of spans) {
      if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) continue;
      const segment = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.2), wallMat);
      segment.position.set((x0 + x1) / 2, (y0 + y1) / 2, frontZ);
      group.add(segment);
    }
  }

  // Trim boxes overhang wall-strip edges, so each is pulled off the shared
  // plane by INTERIOR_TRIM_CLEARANCE instead of sitting coplanar with it.
  const trimLayout = resolveInteriorTrimClearances({ doorW, windowW, windowSill });
  for (const wx of windowCenters) {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(windowW - 0.06, windowH - 0.06), windowGlassMat);
    glass.position.set(wx, windowSill + windowH / 2, frontZ - 0.02);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, windowH, 0.06), trimMat);
    vBar.position.set(wx, windowSill + windowH / 2, frontZ - 0.05);
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(trimLayout.hBar.width, 0.05, 0.06), trimMat);
    hBar.position.set(wx, windowSill + windowH * 0.55, frontZ - 0.05);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(windowW + 0.16, trimLayout.sill.height, 0.18), trimMat);
    sill.position.set(wx, trimLayout.sill.centerY, frontZ - 0.04);
    group.add(glass, vBar, hBar, sill);
  }

  // Open doorway trim (jambs + header) instead of a solid blocking slab.
  // Depth stays 1cm behind the front-wall face so the trim never shares a
  // plane with the wall slab (which would z-fight at the doorway edges).
  for (const side of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(trimLayout.jamb.width, trimLayout.jamb.height, 0.24), trimMat);
    jamb.position.set(side * trimLayout.jamb.centerX, trimLayout.jamb.centerY, halfD - 0.03);
    jamb.name = "doorway-jamb";
    group.add(jamb);
  }
  const header = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.24, trimLayout.header.height, 0.24), trimMat);
  header.position.set(0, trimLayout.header.centerY, halfD - 0.03);
  header.name = "doorway-header";
  group.add(header);

  // Street-to-interior threshold: the sidewalk sits at y = 0.18 while the wood
  // floor is at y = 0, so a shallow sill bridges the seam instead of leaving a
  // floating floor-edge gap in the doorway. It stays narrower than the jambs.
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.06, 0.19, 0.4), trimMat);
  threshold.position.set(0, 0.095, halfD - 0.02);
  group.add(threshold);

  if (typeof interior.partitionZ === "number") {
    const opening = interior.partitionOpeningWidth || 1.9;
    const wingW = (w - opening) * 0.5;
    if (wingW > 0.2) {
      const leftPart = new THREE.Mesh(new THREE.BoxGeometry(wingW, h, 0.22), wallMat);
      leftPart.position.set(-opening * 0.5 - wingW * 0.5, h * 0.5, interior.partitionZ);
      const rightPart = new THREE.Mesh(new THREE.BoxGeometry(wingW, h, 0.22), wallMat);
      rightPart.position.set(opening * 0.5 + wingW * 0.5, h * 0.5, interior.partitionZ);
      group.add(leftPart, rightPart);
    }
  }

  if (interior.rug) {
    const rugMat = new THREE.MeshStandardMaterial({ color: rgbToHex(interior.rug.color, 0x662f2a), roughness: 0.96 });
    const rug = new THREE.Mesh(new THREE.BoxGeometry(interior.rug.size[0], 0.02, interior.rug.size[1]), rugMat);
    rug.position.set(interior.rug.position[0], 0.015, interior.rug.position[1]);
    group.add(rug);
  }

  for (const item of interior.furnishings || []) {
    const [fx, , fz] = item.position || [0, 0, 0];
    const col = rgbToHex(item.color, 0x734b30);
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 });
    let fh = 0.85;
    let fw = 1.1;
    let fd = 0.7;
    if (item.type === "sofa" || item.type === "booth") { fw = 1.9; fh = 0.82; fd = 0.85; }
    else if (item.type === "counter" || item.type === "kitchen") { fw = 2.0; fh = 0.96; fd = 0.8; }
    else if (item.type === "coffee-table") { fw = 1.1; fh = 0.45; fd = 0.65; }
    else if (item.type === "theater-screen") { fw = 4.6; fh = 2.1; fd = 0.16; }
    else if (item.type === "arcade-cabinet") { fw = 0.72; fh = 1.75; fd = 0.7; }
    else if (item.type === "jukebox") { fw = 0.82; fh = 1.52; fd = 0.62; }
    else if (item.type === "record-bin" || item.type === "pharmacy-shelf" || item.type === "grocery-shelf") { fw = 1.25; fh = 1.4; fd = 0.6; }
    else if (item.type === "laundry-machine") { fw = 0.85; fh = 1.05; fd = 0.8; }
    // Keep every furnishing clear of the inset shell walls (2cm breathing room)
    // so shelves, mirrors, and menu boards never slice into the back wall.
    const clamped = clampInteriorFurnishing({ x: fx, z: fz, width: fw, depth: fd, halfWidth: halfW, halfDepth: halfD, wallInset });
    const box = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), mat);
    const centerY = item.type === "theater-screen" ? 1.55 : fh * 0.5;
    box.position.set(clamped.x, centerY, clamped.z);
    if (item.type === "theater-screen") box.name = "theater-screen-backing";
    group.add(box);
    if (item.type === "theater-screen") {
      const screenW = 3.52;
      const screenH = 1.98;
      const stack = resolveTheaterScreenDepthStack();
      const backingZ = clamped.z + fd * 0.5;
      const frameMat = new THREE.MeshStandardMaterial({ color: rgbToHex(item.frameColor, 0xa88652), roughness: 0.42, metalness: 0.35 });
      const curtainMat = new THREE.MeshStandardMaterial({ color: rgbToHex(item.curtainColor, 0x7e272b), roughness: 0.92 });
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(screenW + 0.16, 0.06, THEATER_SCREEN_RAIL_DEPTH), frameMat);
      topRail.position.set(clamped.x, centerY + screenH * 0.5 + 0.03, backingZ + stack.rail);
      const bottomRail = new THREE.Mesh(new THREE.BoxGeometry(screenW + 0.16, 0.06, THEATER_SCREEN_RAIL_DEPTH), frameMat);
      bottomRail.position.set(clamped.x, centerY - screenH * 0.5 - 0.03, backingZ + stack.rail);
      const curtainW = (fw - screenW) * 0.5;
      const leftCurtain = new THREE.Mesh(new THREE.BoxGeometry(curtainW, fh, THEATER_SCREEN_CURTAIN_DEPTH), curtainMat);
      leftCurtain.position.set(clamped.x - screenW * 0.5 - curtainW * 0.5, centerY, backingZ + stack.curtain);
      const rightCurtain = new THREE.Mesh(new THREE.BoxGeometry(curtainW, fh, THEATER_SCREEN_CURTAIN_DEPTH), curtainMat);
      rightCurtain.position.set(clamped.x + screenW * 0.5 + curtainW * 0.5, centerY, backingZ + stack.curtain);
      group.add(topRail, bottomRail, leftCurtain, rightCurtain);
      disposables.push(frameMat, curtainMat);

      const mount = new THREE.Group();
      mount.name = "theater-screen-mount";
      mount.position.set(clamped.x, centerY, backingZ + stack.canvas);
      mount.userData = {
        theaterScreenAnchor: true,
        homeId: home.id || null,
        width: screenW,
        height: screenH,
        aspect: 16 / 9
      };
      group.add(mount);
      group.userData.theaterScreenAnchor = mount;
    }
  }

  const lampColor = rgbToHex(interior.lampColor, 0xf2d38f);
  const lampLight1 = new THREE.PointLight(lampColor, 18, 16, 1.5);
  lampLight1.position.set(0, h - 0.55, -2.2);
  const lampLight2 = new THREE.PointLight(lampColor, 14, 14, 1.5);
  lampLight2.position.set(0, h - 0.55, 2.5);
  group.add(lampLight1, lampLight2);

  disposables.push(floorMat, wallMat, ceilMat, trimMat);
  return group;
}
