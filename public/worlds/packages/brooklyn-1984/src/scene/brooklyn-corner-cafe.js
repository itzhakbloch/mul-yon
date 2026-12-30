// Authentic 1984 Brooklyn corner café ("Café Napoli") runtime scene module.
//
// ALL world/building/seat/table/planter/cup/steam/light/collision coordinates
// and material flags are read strictly from GLB node extras -> Three.js userData.
// Zero hardcoded coordinates, zero procedural stand-in boxes/cylinders, zero
// external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import {
  createBrooklynAnimationLibrary,
  extractSkeletonRestPose
} from "./brooklyn-animation-library.js";
import { configureGlbMaterialAlpha, normalizeBoneName } from "./brooklyn-glb-pedestrian.js";

const TARGET_PATRON_HEIGHTS = Object.freeze({
  woman_casual: 1.66,
  man_suit: 1.78,
  old_man_walker: 1.70,
  man_worker: 1.76,
  clerk_pharmacy: 1.68
});

export const CAFE_SCHEMA_VERSION = 1;
export const CAFE_ASSET_IDS = Object.freeze({
  building: "brooklyn-corner-cafe",
  tableSet: "brooklyn-cafe-table-set",
  planter: "brooklyn-cafe-planter",
  props: "brooklyn-cafe-props",
  patronAnims: "brooklyn-cafe-patron-anims"
});

const CHARACTER_ASSET_IDS = Object.freeze({
  woman_casual: "brooklyn-woman-casual",
  man_suit: "brooklyn-man-suit",
  man_worker: "brooklyn-man-worker",
  old_man_walker: "brooklyn-old-man-walker",
  clerk_pharmacy: "brooklyn-clerk-pharmacy",
  elder_guard: "brooklyn-elder-guard",
  man_smoker: "brooklyn-man-smoker"
});

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

function asVec3(v, fallback = [0, 0, 0]) {
  if (Array.isArray(v) && v.length >= 3 && isFiniteNum(v[0]) && isFiniteNum(v[1]) && isFiniteNum(v[2])) {
    return [v[0], v[1], v[2]];
  }
  return [fallback[0], fallback[1], fallback[2]];
}

function asArray(v) {
  return Array.isArray(v) ? v : [];
}

function findCafeRoot(root) {
  if (!root || typeof root !== "object") return null;
  const queue = [root];
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node || typeof node !== "object") continue;
    const ud = node.userData;
    if (ud && ud.cafeSchema === CAFE_SCHEMA_VERSION) return node;
    if (Array.isArray(node.children)) {
      for (const child of node.children) queue.push(child);
    }
  }
  return null;
}

/**
 * Pure Node-testable extractor reading all Café Napoli metadata from GLB userData.
 */
export function extractCafeMetadata(root) {
  const cafeRoot = findCafeRoot(root);
  if (!cafeRoot) return null;
  const ud = cafeRoot.userData || {};
  return {
    schemaVersion: ud.cafeSchema,
    worldOrigin: asVec3(ud.worldOrigin, [0, 0, 0]),
    glassMaterials: asArray(ud.glassMaterials).filter(s => typeof s === "string"),
    emissiveNightMaterials: asArray(ud.emissiveNightMaterials).filter(s => typeof s === "string"),
    doorPortal: ud.doorPortal && typeof ud.doorPortal === "object"
      ? {
          id: String(ud.doorPortal.id || "cafe-door"),
          label: String(ud.doorPortal.label || "Café"),
          position: asVec3(ud.doorPortal.position, [0, 0, 0]),
          facing: asVec3(ud.doorPortal.facing, [1, 0, 0]),
          width: isFiniteNum(ud.doorPortal.width) ? ud.doorPortal.width : 1.15,
          interactionRadius: isFiniteNum(ud.doorPortal.interactionRadius) ? ud.doorPortal.interactionRadius : 1.8
        }
      : null,
    collisionBoxes: asArray(ud.collisionBoxes)
      .filter(b => b && typeof b === "object" && Array.isArray(b.center) && Array.isArray(b.size))
      .map((b, i) => ({
        id: String(b.id || `col_cafe_${i}`),
        center: asVec3(b.center),
        size: asVec3(b.size, [0.5, 0.5, 0.5]),
        tag: typeof b.tag === "string" ? b.tag : "solid",
        blocksCamera: Boolean(b.blocksCamera),
        blocksPlayer: b.blocksPlayer !== false
      })),
    tableAnchors: asArray(ud.tableAnchors)
      .filter(t => t && Array.isArray(t.position))
      .map((t, i) => ({
        id: String(t.id || `table_${i}`),
        position: asVec3(t.position),
        yaw: isFiniteNum(t.yaw) ? t.yaw : 0,
        tableTopY: isFiniteNum(t.tableTopY) ? t.tableTopY : 0.74,
        serviceKind: typeof t.serviceKind === "string" ? t.serviceKind : "empty"
      })),
    planterAnchors: asArray(ud.planterAnchors)
      .filter(p => p && Array.isArray(p.position))
      .map((p, i) => ({
        id: String(p.id || `planter_${i}`),
        position: asVec3(p.position),
        yaw: isFiniteNum(p.yaw) ? p.yaw : 0
      })),
    seatAnchors: asArray(ud.seatAnchors)
      .filter(s => s && Array.isArray(s.position))
      .map((s, i) => ({
        id: String(s.id || `seat_${i}`),
        position: asVec3(s.position),
        yaw: isFiniteNum(s.yaw) ? s.yaw : 0,
        seatHeight: isFiniteNum(s.seatHeight) ? s.seatHeight : 0.46,
        chairYaw: isFiniteNum(s.chairYaw) ? s.chairYaw : (isFiniteNum(s.yaw) ? s.yaw : 0),
        occupied: Boolean(s.occupied),
        patronRole: typeof s.patronRole === "string" ? s.patronRole : null,
        characterId: typeof s.characterId === "string" ? s.characterId : null,
        clipName: typeof s.clipName === "string" ? s.clipName : null,
        fallbackClip: typeof s.fallbackClip === "string" ? s.fallbackClip : "sitting",
        outfitTint: s.outfitTint && typeof s.outfitTint === "object" ? s.outfitTint : null,
        hasHandCup: Boolean(s.hasHandCup)
      })),
    standingAnchors: asArray(ud.standingAnchors)
      .filter(s => s && Array.isArray(s.position))
      .map((s, i) => ({
        id: String(s.id || `standing_${i}`),
        position: asVec3(s.position),
        yaw: isFiniteNum(s.yaw) ? s.yaw : 0,
        patronRole: typeof s.patronRole === "string" ? s.patronRole : null,
        characterId: typeof s.characterId === "string" ? s.characterId : null,
        clipName: typeof s.clipName === "string" ? s.clipName : null,
        fallbackClip: typeof s.fallbackClip === "string" ? s.fallbackClip : "standing_idle",
        outfitTint: s.outfitTint && typeof s.outfitTint === "object" ? s.outfitTint : null,
        hasHandCup: Boolean(s.hasHandCup)
      })),
    cupAnchors: asArray(ud.cupAnchors).filter(c => c && typeof c === "object"),
    steamAnchors: asArray(ud.steamAnchors)
      .filter(s => s && Array.isArray(s.position))
      .map((s, i) => ({
        id: String(s.id || `steam_${i}`),
        position: asVec3(s.position),
        patronId: typeof s.patronId === "string" ? s.patronId : null,
        kind: typeof s.kind === "string" ? s.kind : "coffee",
        height: isFiniteNum(s.height) ? s.height : 0.45,
        spread: isFiniteNum(s.spread) ? s.spread : 0.08
      })),
    lightAnchors: asArray(ud.lightAnchors)
      .filter(l => l && Array.isArray(l.position))
      .map((l, i) => ({
        id: String(l.id || `light_${i}`),
        position: asVec3(l.position),
        kind: typeof l.kind === "string" ? l.kind : "pendant",
        color: asVec3(l.color, [1.0, 0.78, 0.48]),
        dayIntensity: isFiniteNum(l.dayIntensity) ? l.dayIntensity : 0.3,
        nightIntensity: isFiniteNum(l.nightIntensity) ? l.nightIntensity : 2.2,
        distance: isFiniteNum(l.distance) ? l.distance : 8.5,
        decay: isFiniteNum(l.decay) ? l.decay : 1.7
      }))
  };
}

/**
 * Pure Node-testable conversion of GLB local collisionBoxes into world-space AABBs
 * compatible with physics-world.js `registerGlbCollisionBoxes`.
 */
export function buildCafeColliderSpecs(meta) {
  if (!meta || !Array.isArray(meta.collisionBoxes)) return [];
  const [ox, oy, oz] = asVec3(meta.worldOrigin, [0, 0, 0]);
  return meta.collisionBoxes.map(box => {
    const cx = ox + box.center[0];
    const cy = oy + box.center[1];
    const cz = oz + box.center[2];
    const hx = Math.max(0.05, box.size[0] * 0.5);
    const hy = Math.max(0.05, box.size[1] * 0.5);
    const hz = Math.max(0.05, box.size[2] * 0.5);
    return {
      id: box.id,
      tag: box.tag || "solid",
      shape: "box",
      center: [cx, cy, cz],
      size: [box.size[0], box.size[1], box.size[2]],
      halfExtents: [hx, hy, hz],
      yaw: 0,
      blocksCamera: Boolean(box.blocksCamera),
      blocksPlayer: box.blocksPlayer !== false,
      aabb: {
        minX: cx - hx,
        maxX: cx + hx,
        minY: cy - hy,
        maxY: cy + hy,
        minZ: cz - hz,
        maxZ: cz + hz
      }
    };
  });
}

/**
 * Pure helper computing warm interior/patio glow across the day/night cycle.
 */
export function computeCafeNightParams(nightAmount = 0.5) {
  const n = Math.max(0, Math.min(1, isFiniteNum(nightAmount) ? nightAmount : 0.5));
  return {
    emissiveIntensity: 0.35 + n * 0.95,
    glassOpacity: 0.15 - n * 0.03,
    lightScale: 0.25 + n * 0.95
  };
}

function hash01(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function findBoneByNormalized(root, targetName) {
  if (!root || !targetName) return null;
  const norm = normalizeBoneName(targetName);
  let hit = null;
  root.traverse?.(node => {
    if (hit || !node?.name) return;
    if (normalizeBoneName(node.name) === norm) {
      hit = node;
    }
  });
  return hit;
}

function measureSkinnedHeightAndBounds(THREE, characterRoot) {
  characterRoot.updateMatrixWorld?.(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  let found = false;
  characterRoot.traverse?.(node => {
    if (!node?.isMesh || !node.geometry?.attributes?.position) return;
    const pos = node.geometry.attributes.position;
    if (node.isSkinnedMesh && typeof node.applyBoneTransform === "function") {
      node.skeleton?.update?.();
      for (let i = 0; i < pos.count; i += 2) {
        v.fromBufferAttribute(pos, i);
        node.applyBoneTransform(i, v);
        v.applyMatrix4(node.matrixWorld);
        box.expandByPoint(v);
        found = true;
      }
    } else {
      for (let i = 0; i < pos.count; i += 2) {
        v.fromBufferAttribute(pos, i);
        v.applyMatrix4(node.matrixWorld);
        box.expandByPoint(v);
        found = true;
      }
    }
  });
  if (!found || box.isEmpty()) {
    box.setFromObject(characterRoot);
  }
  const size = new THREE.Vector3();
  box.getSize(size);
  return { box, height: size.y };
}

function measurePatronContactPoints(THREE, characterRoot) {
  characterRoot.updateMatrixWorld?.(true);
  let pelvis = null;
  let thighL = null;
  let thighR = null;
  characterRoot.traverse?.(node => {
    if (!node?.isBone) return;
    const key = normalizeBoneName(node.name);
    if (key === "spine05") pelvis = node;
    else if (key === "upperleg01l") thighL = node;
    else if (key === "upperleg01r") thighR = node;
  });
  const refNode = pelvis || thighL || thighR;
  const refPos = refNode ? refNode.getWorldPosition(new THREE.Vector3()) : null;
  const v = new THREE.Vector3();
  let footMinY = Infinity;
  let buttockMinY = Infinity;
  characterRoot.traverse?.(node => {
    if (!node?.isSkinnedMesh || !node.geometry?.attributes?.position || typeof node.applyBoneTransform !== "function") return;
    node.skeleton?.update?.();
    const pos = node.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i);
      node.applyBoneTransform(i, v);
      v.applyMatrix4(node.matrixWorld);
      if (v.y < footMinY) footMinY = v.y;
      if (
        refPos &&
        Math.hypot(v.x - refPos.x, v.z - refPos.z) < 0.17 &&
        v.y > refPos.y - 0.28 &&
        v.y < refPos.y + 0.06 &&
        v.y < buttockMinY
      ) {
        buttockMinY = v.y;
      }
    }
  });
  return {
    footMinY: Number.isFinite(footMinY) ? footMinY : null,
    buttockMinY: Number.isFinite(buttockMinY) ? buttockMinY : (refPos ? refPos.y - 0.11 : null)
  };
}

export function cloneAndTintMaterials(characterRoot, outfitTint, ownedMaterials = null) {
  if (!outfitTint || !characterRoot?.traverse) return 0;
  let clonedCount = 0;
  characterRoot.traverse(node => {
    if (!node?.isMesh || !node.material) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    let changed = false;
    const nextMats = mats.map(m => {
      if (!m || typeof m.clone !== "function") return m;
      const mn = String(m.name || "").toLowerCase();
      const isTop = ["sweater", "pullover", "knit", "top", "shirt", "coat", "jacket", "dress"].some(k => mn.includes(k));
      const isBottom = ["pant", "trouser", "jean", "skirt", "bottom"].some(k => mn.includes(k));
      if (outfitTint.top && isTop) {
        const cm = m.clone();
        cm.color?.setRGB?.(outfitTint.top[0], outfitTint.top[1], outfitTint.top[2]);
        ownedMaterials?.push?.(cm);
        changed = true;
        clonedCount += 1;
        return cm;
      }
      if (outfitTint.pants && isBottom) {
        const cm = m.clone();
        cm.color?.setRGB?.(outfitTint.pants[0], outfitTint.pants[1], outfitTint.pants[2]);
        ownedMaterials?.push?.(cm);
        changed = true;
        clonedCount += 1;
        return cm;
      }
      return m;
    });
    if (changed) node.material = Array.isArray(node.material) ? nextMats : nextMats[0];
  });
  return clonedCount;
}

function stripExistingHandCups(characterRoot) {
  const remove = [];
  characterRoot?.traverse?.(node => {
    if (typeof node?.name !== "string") return;
    if (node.name === "CoffeeCup_Hand") {
      node.visible = false;
    } else if (/coffee-cup|cigarette|ember/i.test(node.name)) {
      remove.push(node);
    }
  });
  for (const node of remove) node.parent?.remove?.(node);
}

export function createBrooklynCornerCafe({
  THREE = null,
  SkeletonUtils = null,
  parent = null,
  physics = null,
  assetLoader = null,
  animationLibrary = null,
  softParticleTex = null,
  getSourceCharacter = null,
  enabled = true,
  isGreenpointPrimary = false,
  disposables = null
} = {}) {
  const active = Boolean(enabled && !isGreenpointPrimary && THREE && parent && assetLoader);
  let disposed = false;
  let loaded = false;
  let loadPromise = null;
  let meta = null;
  let rootGroup = null;

  const glassMats = [];
  const emissiveMats = [];
  const dynamicLights = [];
  const mixers = [];
  const stagedPatrons = [];
  const heldCups = [];
  const ownedResources = [];
  const _tmpCupPos = THREE?.Vector3 ? new THREE.Vector3() : { x: 0, y: 0, z: 0 };
  let steamPoints = null;
  let steamPositions = null;
  let steamMeta = [];
  let currentNightAmount = 0.5;
  let lastAppliedNight = -1;

  const cafeAnimLib = active
    ? createBrooklynAnimationLibrary({
        THREE,
        assetLoader,
        assetId: CAFE_ASSET_IDS.patronAnims
      })
    : null;

  const track = res => {
    if (!res) return res;
    ownedResources.push(res);
    disposables?.push?.(res);
    return res;
  };

  function tuneCafeMaterials(targetRoot, metadata = null) {
    if (!targetRoot?.traverse) return;
    const glassSet = new Set(metadata?.glassMaterials || []);
    const emSet = new Set(metadata?.emissiveNightMaterials || []);
    const seen = new Set();
    targetRoot.traverse(node => {
      if (!node?.isMesh) return;
      const hasVertexColor = Boolean(node.geometry?.attributes?.color);
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (!m || seen.has(m)) continue;
        seen.add(m);
        const mn = String(m.name || "");
        if ("vertexColors" in m && !hasVertexColor && m.vertexColors) {
          m.vertexColors = false;
        }
        if (m.map && "colorSpace" in m.map && THREE.SRGBColorSpace) {
          m.map.colorSpace = THREE.SRGBColorSpace;
          m.map.needsUpdate = true;
        }
        if (mn.includes("ivy") || m.alphaTest > 0) {
          m.transparent = false;
          m.alphaTest = 0.45;
          m.depthWrite = true;
          m.side = THREE.DoubleSide;
          if ("metalness" in m) m.metalness = 0.0;
          if ("roughness" in m) m.roughness = 0.78;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.16;
        } else if (glassSet.has(mn) || mn === "cafe_storefront_glass") {
          m.transparent = true;
          m.depthWrite = false;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.24;
          if (metadata && !glassMats.includes(m)) glassMats.push(m);
        } else if (emSet.has(mn) || mn === "cafe_emissive_glow") {
          m.color?.setRGB?.(0.96, 0.62, 0.24);
          m.emissive?.setRGB?.(1.0, 0.48, 0.12);
          if ("envMapIntensity" in m) m.envMapIntensity = 0.06;
          if (metadata && !emissiveMats.includes(m)) emissiveMats.push(m);
        } else if (mn === "cafe_wood_brass_atlas") {
          if ("envMapIntensity" in m) m.envMapIntensity = 0.08;
        } else if (mn === "cafe_awning_canvas") {
          m.side = THREE.DoubleSide;
          if ("metalness" in m) m.metalness = 0.0;
          if ("roughness" in m) m.roughness = 0.88;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.18;
        } else if (mn === "cafe_signage_chalkboard") {
          m.side = THREE.DoubleSide;
          if ("metalness" in m) m.metalness = 0.0;
          if ("roughness" in m) m.roughness = 0.86;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.16;
        } else if (mn === "cafe_ironwork_dark") {
          if ("metalness" in m) m.metalness = 0.65;
          if ("roughness" in m) m.roughness = 0.56;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.26;
        } else if (mn === "cafe_planter_box_mat") {
          if ("metalness" in m) m.metalness = 0.05;
          if ("roughness" in m) m.roughness = 0.84;
          if ("envMapIntensity" in m) m.envMapIntensity = 0.16;
        } else {
          if ("envMapIntensity" in m) m.envMapIntensity = 0.20;
        }
        m.needsUpdate = true;
      }
    });
  }

  function buildSteamEmitters(metadata) {
    if (!metadata.steamAnchors.length) return;
    const perEmitter = 8;
    steamMeta = [];
    for (const anchor of metadata.steamAnchors) {
      steamMeta.push({
        anchor,
        offset: steamMeta.length * perEmitter,
        count: perEmitter,
        liveCup: null
      });
    }
    const total = steamMeta.length * perEmitter;
    steamPositions = new Float32Array(total * 3);
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(steamPositions, 3));
    const mat = track(new THREE.PointsMaterial({
      map: softParticleTex || null,
      color: 0xe6e2d8,
      size: 0.14,
      transparent: true,
      opacity: 0.24,
      depthWrite: false
    }));
    steamPoints = new THREE.Points(geo, mat);
    steamPoints.name = "cafe-napoli-steam-wisps";
    steamPoints.frustumCulled = false;
    rootGroup.add(steamPoints);
  }

  function updateHeldCups() {
    for (let i = 0; i < heldCups.length; i += 1) {
      const entry = heldCups[i];
      entry.patronNode.updateMatrixWorld?.(true);
      entry.palmAnchor.getWorldPosition(_tmpCupPos);
      if (typeof rootGroup?.worldToLocal === "function") {
        rootGroup.worldToLocal(_tmpCupPos);
      }
      entry.cup.position.set(_tmpCupPos.x, _tmpCupPos.y - 0.045, _tmpCupPos.z);
      entry.cup.rotation.set(0, entry.yaw, 0);
    }
  }

  function updateSteam(simTime, reducedMotion) {
    if (!steamPoints || !steamPositions) return;
    if (reducedMotion) {
      steamPoints.visible = false;
      return;
    }
    steamPoints.visible = true;
    const t = Number.isFinite(simTime) ? simTime : 0;
    for (let e = 0; e < steamMeta.length; e += 1) {
      const em = steamMeta[e];
      let ox;
      let oy;
      let oz;
      if (em.liveCup) {
        ox = em.liveCup.position.x;
        oy = em.liveCup.position.y + 0.112;
        oz = em.liveCup.position.z;
      } else if (em.anchor.patronId) {
        // Hide unbound patron hand-cup steam until its live animated cup mesh attaches.
        for (let i = 0; i < em.count; i += 1) {
          const idx = (em.offset + i) * 3;
          steamPositions[idx] = 0;
          steamPositions[idx + 1] = -999;
          steamPositions[idx + 2] = 0;
        }
        continue;
      } else {
        [ox, oy, oz] = em.anchor.position;
      }
      const h = em.anchor.height;
      const sp = em.anchor.spread;
      for (let i = 0; i < em.count; i += 1) {
        const seed = (e + 1) * 31 + i * 7;
        const speed = 0.28 + hash01(seed) * 0.20;
        const life = ((t * speed + hash01(seed + 13)) % 1 + 1) % 1;
        const swirl = t * 1.1 + i * 1.7 + e * 2.1;
        const idx = (em.offset + i) * 3;
        steamPositions[idx] = ox + Math.sin(swirl) * life * sp + life * 0.03;
        steamPositions[idx + 1] = oy + life * h;
        steamPositions[idx + 2] = oz + Math.cos(swirl * 0.85) * life * sp;
      }
    }
    steamPoints.geometry.attributes.position.needsUpdate = true;
  }

  function buildLights(metadata) {
    if (typeof THREE.PointLight !== "function") return;
    // Use at most 2 pooled local PointLights (one warm interior pendant, one patio spillover)
    const chosen = metadata.lightAnchors.filter(l => l.id === "light_pendant_south" || l.id === "light_patio_spill");
    const list = chosen.length > 0 ? chosen : metadata.lightAnchors.slice(0, 2);
    for (const anchor of list) {
      const col = new THREE.Color(anchor.color[0], anchor.color[1], anchor.color[2]);
      const light = new THREE.PointLight(col, anchor.dayIntensity, anchor.distance, anchor.decay);
      light.name = `cafe-${anchor.id}`;
      light.position.set(anchor.position[0], anchor.position[1], anchor.position[2]);
      light.castShadow = false;
      rootGroup.add(light);
      dynamicLights.push({ light, anchor });
    }
  }

  function applyAtmosphere(nightAmount) {
    const params = computeCafeNightParams(nightAmount);
    for (const m of emissiveMats) {
      if ("emissiveIntensity" in m) m.emissiveIntensity = params.emissiveIntensity;
    }
    for (const m of glassMats) {
      if ("opacity" in m) m.opacity = params.glassOpacity;
    }
    for (const entry of dynamicLights) {
      const { light, anchor } = entry;
      light.intensity = anchor.dayIntensity + (anchor.nightIntensity - anchor.dayIntensity) * Math.max(0, Math.min(1, nightAmount));
    }
  }

  function placeModularProps(metadata, tableSetGltf, planterGltf, propsGltf) {
    const tableProto = tableSetGltf?.getObjectByName?.("cafe_bistro_table") || null;
    const chairProto = tableSetGltf?.getObjectByName?.("cafe_bistro_chair") || null;
    const serviceProto = propsGltf?.getObjectByName?.("cafe_tabletop_service") || null;
    const handCupProto = propsGltf?.getObjectByName?.("cafe_hand_cup") || null;

    tuneCafeMaterials(tableSetGltf);
    tuneCafeMaterials(planterGltf);
    tuneCafeMaterials(propsGltf);

    if (tableProto) {
      for (const ta of metadata.tableAnchors) {
        const tbl = tableProto.clone(true);
        tbl.name = `cafe-${ta.id}`;
        tbl.position.set(ta.position[0], ta.position[1], ta.position[2]);
        tbl.rotation.set(0, ta.yaw, 0);
        tbl.traverse?.(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
        rootGroup.add(tbl);
        if (serviceProto) {
          const svc = serviceProto.clone(true);
          svc.name = `cafe-service-${ta.id}`;
          svc.position.set(ta.position[0], ta.position[1] + ta.tableTopY, ta.position[2]);
          svc.rotation.set(0, ta.yaw, 0);
          rootGroup.add(svc);
        }
      }
    }

    if (chairProto) {
      for (const sa of metadata.seatAnchors) {
        const chair = chairProto.clone(true);
        chair.name = `cafe-chair-${sa.id}`;
        chair.position.set(sa.position[0], sa.position[1], sa.position[2]);
        chair.rotation.set(0, sa.chairYaw, 0);
        chair.traverse?.(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
        rootGroup.add(chair);
      }
    }

    if (planterGltf) {
      for (const pa of metadata.planterAnchors) {
        const pl = planterGltf.clone(true);
        pl.name = `cafe-${pa.id}`;
        pl.position.set(pa.position[0], pa.position[1], pa.position[2]);
        pl.rotation.set(0, pa.yaw, 0);
        pl.traverse?.(n => {
          if (n.isMesh) {
            n.castShadow = true;
            n.receiveShadow = true;
            if (n.material?.alphaTest > 0 || n.material?.name?.includes?.("ivy")) {
              n.material.transparent = false;
              n.material.alphaTest = 0.45;
              n.material.side = THREE.DoubleSide;
              n.material.depthWrite = true;
              n.material.needsUpdate = true;
            }
          }
        });
        rootGroup.add(pl);
      }
    }

    // Standalone tabletop NYC paper cups from cupAnchors
    if (handCupProto) {
      for (const ca of metadata.cupAnchors) {
        if (!Array.isArray(ca.position) || ca.kind !== "nyc_paper_cup") continue;
        const c = handCupProto.clone(true);
        c.name = `cafe-${ca.id || "paper-cup"}`;
        c.position.set(ca.position[0], ca.position[1], ca.position[2]);
        c.rotation.set(0, isFiniteNum(ca.yaw) ? ca.yaw : 0, 0);
        rootGroup.add(c);
      }
    }

    return handCupProto;
  }

  async function stagePatrons(metadata, handCupProto) {
    if (!SkeletonUtils?.clone) return;
    const seatsToFill = metadata.seatAnchors.filter(s => s.occupied && s.characterId);
    const allSpecs = [
      ...seatsToFill.map(s => ({ ...s, isSeated: true })),
      ...metadata.standingAnchors.filter(s => s.characterId).map(s => ({ ...s, isSeated: false }))
    ];

    for (let i = 0; i < allSpecs.length; i += 1) {
      if (disposed) return;
      const spec = allSpecs[i];
      // Always clone from clean cached rest-pose GLB first (never live mid-walk pedestrians).
      let src = null;
      if (CHARACTER_ASSET_IDS[spec.characterId]) {
        try {
          src = await assetLoader.loadOptionalGltf(CHARACTER_ASSET_IDS[spec.characterId]);
        } catch {
          src = null;
        }
      }
      if (!src && typeof getSourceCharacter === "function") {
        src = getSourceCharacter(spec.characterId);
      }
      if (!src || disposed) continue;

      const clone = SkeletonUtils.clone(src);
      clone.name = `cafe-patron-${spec.id}`;
      clone.position.set(0, 0, 0);
      clone.rotation.set(0, 0, 0);
      clone.scale.setScalar(1);
      stripExistingHandCups(clone);

      // Normalize PBR materials (skin/hair/eyes/cloth) before tinting & cloning
      clone.traverse?.(n => {
        if (!n.isMesh) return;
        n.castShadow = true;
        n.receiveShadow = true;
        const mats = Array.isArray(n.material) ? n.material : [n.material];
        for (const m of mats) configureGlbMaterialAlpha(THREE, m);
      });
      // The café woman_casual must not read as another red/grey copy of the
      // Marina diner watcher (or the navy pharmacy browser): give her a
      // distinct teal-green top / warm-brown bottoms over the red base texture.
      const effectiveTint = spec.characterId === "woman_casual"
        ? { top: [0.09, 0.82, 0.68], pants: [0.34, 0.28, 0.20] }
        : spec.outfitTint;
      cloneAndTintMaterials(clone, effectiveTint, ownedResources);

      // Normalize patron height cleanly in un-animated rest pose
      const restBounds = measureSkinnedHeightAndBounds(THREE, clone);
      const targetH = TARGET_PATRON_HEIGHTS[spec.characterId] || 1.72;
      const uniformScale = restBounds.height > 0.3 ? targetH / restBounds.height : 1.0;
      clone.scale.setScalar(uniformScale);
      clone.updateMatrixWorld?.(true);

      // Compute a generous padded local body boundingSphere once per skinned mesh
      // (radius >= 1.35m in world space) so frustum culling never recomputes
      // skinned bounds per frame. Particle systems keep frustumCulled = false.
      clone.traverse?.(n => {
        if (!n.isSkinnedMesh) return;
        n.computeBoundingSphere?.();
        const localScale = Math.max(n.matrixWorld?.getMaxScaleOnAxis?.() || 1, 1e-4);
        const minLocalRadius = 1.35 / localScale;
        if (n.boundingSphere) {
          n.boundingSphere.radius = Math.max(n.boundingSphere.radius * 1.25, minLocalRadius);
        } else if (typeof THREE.Sphere === "function") {
          n.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), minLocalRadius);
        }
        n.frustumCulled = true;
      });

      // Extract target skeleton rest pose BEFORE mixer plays any animation!
      const targetRest = extractSkeletonRestPose(clone);

      // Place at anchor and orient toward table/street
      clone.position.set(spec.position[0], spec.position[1], spec.position[2]);
      clone.rotation.set(0, spec.yaw, 0);
      rootGroup.add(clone);

      // Prefer custom café patron clip, gracefully fall back to shared animations.glb clip
      let clip = null;
      let usedClipName = null;
      if (spec.clipName && cafeAnimLib?.isLoaded?.()) {
        clip = cafeAnimLib.getClipForTarget?.(spec.clipName, targetRest) || null;
        if (clip) usedClipName = spec.clipName;
      }
      if (!clip && spec.fallbackClip && animationLibrary?.isLoaded?.()) {
        clip = animationLibrary.getClipForTarget?.(spec.fallbackClip, targetRest) || null;
        if (clip) usedClipName = spec.fallbackClip;
      }

      let mixer = null;
      let action = null;
      if (clip && typeof THREE.AnimationMixer === "function") {
        mixer = new THREE.AnimationMixer(clone);
        action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.time = 0;
        action.play();
        mixer.update(0);
        clone.updateMatrixWorld?.(true);
      }

      // Programmatic cushion seating & sidewalk foot grounding calibration
      const contacts = measurePatronContactPoints(THREE, clone);
      if (spec.isSeated) {
        const seatSurfaceY = spec.position[1] + (isFiniteNum(spec.seatHeight) ? spec.seatHeight : 0.46);
        let deltaY = contacts.buttockMinY !== null ? seatSurfaceY - contacts.buttockMinY : 0;
        if (contacts.footMinY !== null && contacts.footMinY + deltaY < spec.position[1] - 0.015) {
          deltaY = spec.position[1] - 0.015 - contacts.footMinY;
        }
        clone.position.y += deltaY;
      } else if (contacts.footMinY !== null) {
        clone.position.y += spec.position[1] - contacts.footMinY;
      }
      clone.updateMatrixWorld?.(true);

      // Offset loop phase after measuring t=0 grounding so patrons breathe out of sync
      if (mixer && action) {
        action.time = (i * 1.37) % Math.max(0.5, clip.duration || 1);
        mixer.update(0);
        clone.updateMatrixWorld?.(true);
        mixers.push({ mixer, action });
      }

      // Attach upright hand-held paper cup tracked via wrist.R palm anchor every frame
      if (spec.hasHandCup && handCupProto) {
        const wrist = findBoneByNormalized(clone, "wrist.R") || findBoneByNormalized(clone, "lowerarm02.R");
        if (wrist) {
          const palmNode = findBoneByNormalized(clone, "metacarpal2.R") || findBoneByNormalized(clone, "finger2-1.R");
          const palmAnchor = new THREE.Object3D();
          palmAnchor.name = `cafe-palm-anchor-${spec.id}`;
          if (palmNode) {
            const wPos = wrist.getWorldPosition(new THREE.Vector3());
            const pPos = palmNode.getWorldPosition(new THREE.Vector3());
            const mid = wPos.lerp(pPos, 0.72);
            wrist.worldToLocal?.(mid);
            palmAnchor.position.copy(mid);
          } else {
            palmAnchor.position.set(0, 0, 0.055);
          }
          wrist.add(palmAnchor);

          const cup = handCupProto.clone(true);
          cup.name = `cafe-patron-cup-${spec.id}`;
          cup.scale.setScalar(0.92);
          rootGroup.add(cup);
          heldCups.push({ cup, palmAnchor, patronNode: clone, patronId: spec.id, yaw: spec.yaw });

          for (const em of steamMeta) {
            if (em.anchor.patronId === spec.id) em.liveCup = cup;
          }
        }
      }

      stagedPatrons.push({
        id: spec.id,
        role: spec.patronRole,
        characterId: spec.characterId,
        isSeated: spec.isSeated,
        clip: usedClipName,
        node: clone
      });
    }
    updateHeldCups();
  }

  function load() {
    if (!active || disposed) return Promise.resolve(false);
    if (loaded) return Promise.resolve(true);
    if (loadPromise) return loadPromise;

    loadPromise = Promise.resolve()
      .then(async () => {
        await assetLoader.loadProvenance?.();
        if (disposed) return false;

        const [cafeGltf, tableSetGltf, planterGltf, propsGltf] = await Promise.all([
          assetLoader.loadOptionalGltf?.(CAFE_ASSET_IDS.building).catch(() => null),
          assetLoader.loadOptionalGltf?.(CAFE_ASSET_IDS.tableSet).catch(() => null),
          assetLoader.loadOptionalGltf?.(CAFE_ASSET_IDS.planter).catch(() => null),
          assetLoader.loadOptionalGltf?.(CAFE_ASSET_IDS.props).catch(() => null),
          cafeAnimLib?.load?.().catch(() => false),
          animationLibrary?.load?.().catch(() => false)
        ]);
        if (disposed || !cafeGltf) return false;

        meta = extractCafeMetadata(cafeGltf);
        if (!meta) return false;

        rootGroup = new THREE.Group();
        rootGroup.name = "brooklyn-corner-cafe-napoli";
        rootGroup.position.set(meta.worldOrigin[0], meta.worldOrigin[1], meta.worldOrigin[2]);
        cafeGltf.traverse?.(n => {
          if (n.isMesh) {
            const isGlass = meta.glassMaterials.includes(n.material?.name);
            n.castShadow = !isGlass;
            n.receiveShadow = !isGlass;
          }
        });
        rootGroup.add(cafeGltf);
        parent.add(rootGroup);

        tuneCafeMaterials(cafeGltf, meta);
        buildLights(meta);
        buildSteamEmitters(meta);
        applyAtmosphere(currentNightAmount);
        lastAppliedNight = currentNightAmount;

        // Register all GLB-baked collision boxes with cannon-es physics world
        const colliderSpecs = buildCafeColliderSpecs(meta);
        physics?.registerGlbCollisionBoxes?.("corner-cafe-1984", colliderSpecs);

        const handCupProto = placeModularProps(meta, tableSetGltf, planterGltf, propsGltf);
        loaded = true;

        // Stage patrons asynchronously once props & clips are ready
        await stagePatrons(meta, handCupProto);
        return true;
      })
      .catch(() => false);
    return loadPromise;
  }

  function setAtmosphere(atmo) {
    if (!active || disposed) return;
    if (typeof atmo?.nightAmount === "number" && Number.isFinite(atmo.nightAmount)) {
      currentNightAmount = Math.max(0, Math.min(1, atmo.nightAmount));
      if (loaded && Math.abs(currentNightAmount - lastAppliedNight) > 0.005) {
        applyAtmosphere(currentNightAmount);
        lastAppliedNight = currentNightAmount;
      }
    }
  }

  function update(dt, simTime, { nightAmount = null, reducedMotion = false } = {}) {
    if (!active || disposed || !loaded) return;
    if (isFiniteNum(nightAmount)) {
      currentNightAmount = Math.max(0, Math.min(1, nightAmount));
      if (Math.abs(currentNightAmount - lastAppliedNight) > 0.005) {
        applyAtmosphere(currentNightAmount);
        lastAppliedNight = currentNightAmount;
      }
    }
    const delta = Math.min(0.05, Math.max(0, isFiniteNum(dt) ? dt : 0));
    for (let i = 0; i < mixers.length; i += 1) {
      const m = mixers[i];
      m.action.timeScale = reducedMotion ? 0 : 1;
      m.mixer.update(delta);
    }
    updateHeldCups();
    updateSteam(simTime, reducedMotion);
  }

  function getCafeState() {
    return {
      enabled: active,
      loaded,
      worldOrigin: meta ? [...meta.worldOrigin] : null,
      patronCount: stagedPatrons.length,
      patrons: stagedPatrons.map(p => ({ id: p.id, role: p.role, characterId: p.characterId, isSeated: p.isSeated, clip: p.clip })),
      colliderCount: meta ? meta.collisionBoxes.length : 0,
      steamAnchorCount: meta ? meta.steamAnchors.length : 0,
      lightCount: dynamicLights.length
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const m of mixers) {
      try { m.mixer.stopAllAction(); } catch {}
    }
    mixers.length = 0;
    stagedPatrons.length = 0;
    heldCups.length = 0;
    dynamicLights.length = 0;
    glassMats.length = 0;
    emissiveMats.length = 0;
    cafeAnimLib?.dispose?.();
    if (rootGroup?.parent) rootGroup.parent.remove(rootGroup);
    rootGroup = null;
    for (const res of ownedResources) {
      try { res?.dispose?.(); } catch {}
    }
    ownedResources.length = 0;
  }

  return {
    enabled: active,
    load,
    setAtmosphere,
    update,
    getCafeState,
    getMetadata: () => meta,
    dispose
  };
}
