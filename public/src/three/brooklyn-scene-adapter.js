// Side-by-side Three.js (0.187.0) + cannon-es (0.20.0) realism adapter for Brooklyn
// (atlantic-ave & greenpoint). Preserves all existing gameplay, camera, vehicle,
// storefront, newspaper, prop-inspection, zone, and portal contracts.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { buildPatrolObstacles, clockHourFromPhase, createPatrolStates, stepPatrolStates } from "../patrol.js";
import { getStreetBackdropElements } from "../street-backdrop.js";
import { getAlleyDressingElements } from "../alley-dressing.js";
import { getPortalThresholdElements, getZoneBoundaryElements } from "../zone-visuals.js";
import { describeZoneResolution, resolveWorldZone } from "../zone-rules.js";
import { resolveStorefrontAvailability } from "../storefront-hours.js";
import { findNearbyTalkTarget, getNpcGreeting } from "../npc-greetings.js";
import { createCameraRigState, getCameraPose, setCameraMode, stepCameraRig } from "../camera/camera-rig.js";
import { normalizePortalList } from "./portal-normalizer.js";
import { disposeObject3D, disposeSceneResources } from "./disposal.js";
import { createAssetLoader } from "./asset-loader.js";
import { PLAYER_EYE_HEIGHT, createBrooklynPhysicsWorld } from "./physics-world.js";
import {
  createAwningStripeTexture,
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
  createSignboardTexture,
  createSkylineFacadeTextures,
  createStorefrontWindowTextures,
  createTreeBarkTextures,
  createWoodPlankTextures
} from "./brooklyn-pbr.js";
import { createSoftParticleTexture } from "./procedural-pbr.js";
import { getBrooklynAtmosphere, getNightAmountForHour, resolveMaxAnisotropy } from "./brooklyn-look.js";

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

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

function rgbToHex(rgb, fallback = 0x888888) {
  if (!Array.isArray(rgb) || rgb.length < 3) return fallback;
  const r = clamp(Math.round(rgb[0]), 0, 255);
  const g = clamp(Math.round(rgb[1]), 0, 255);
  const b = clamp(Math.round(rgb[2]), 0, 255);
  return (r << 16) | (g << 8) | b;
}

function rgbColor(THREE, rgb, fallback = 0x888888) {
  return new THREE.Color(rgbToHex(rgb, fallback));
}

function hash01(seed, x, y = 0) {
  let h = Math.imul((x | 0) ^ seed, 374761393) + Math.imul((y | 0) ^ (seed >>> 1), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Desaturate a source RGB triplet toward a period-authentic muted palette while
 * preserving its recognizable hue (navy stays navy, rust stays rust).
 */
function mutedRgb(rgb, fallback = 0x666666, { saturation = 0.6, value = 0.94 } = {}) {
  const hex = rgbToHex(rgb, fallback);
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  const lum = r * 0.299 + g * 0.587 + b * 0.114;
  const channel = c => clamp(Math.round((lum + (c - lum) * saturation) * value), 0, 255);
  return (channel(r) << 16) | (channel(g) << 8) | channel(b);
}

function textureMapsOf(group) {
  if (!group || typeof group !== "object") return [];
  return ["map", "bumpMap", "roughnessMap", "emissiveMap"]
    .map(key => group[key])
    .filter(Boolean);
}

function setTextureRepeat(group, x, y) {
  for (const tex of textureMapsOf(group)) {
    if (tex?.repeat?.set) tex.repeat.set(x, y);
  }
}

function applyTextureAnisotropy(groups, anisotropy) {
  for (const group of groups) {
    for (const tex of textureMapsOf(group)) tex.anisotropy = anisotropy;
  }
}

function sharedGeometry(shared, key, factory) {
  const cache = shared?.geometryCache;
  if (!cache) return factory();
  if (!cache.has(key)) cache.set(key, factory());
  return cache.get(key);
}

/**
 * Compact InstancedMesh builder: every transform may set position, Euler or
 * quaternion rotation, scale, and per-instance color.
 */
function addInstancedMesh(THREE, parent, geometry, material, transforms, options = {}) {
  if (!Array.isArray(transforms) || transforms.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  let hasColor = false;
  transforms.forEach((t, index) => {
    dummy.position.set(t.p[0], t.p[1], t.p[2]);
    const r = t.r || [0, 0, 0];
    dummy.rotation.set(r[0], r[1], r[2]);
    if (t.q) dummy.quaternion.set(t.q[0], t.q[1], t.q[2], t.q[3]);
    const s = t.s || [1, 1, 1];
    dummy.scale.set(s[0], s[1], s[2]);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    if (t.color) {
      mesh.setColorAt(index, t.color);
      hasColor = true;
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (hasColor && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = Boolean(options.castShadow);
  mesh.receiveShadow = Boolean(options.receiveShadow);
  parent.add(mesh);
  return mesh;
}

function getDoorZ(building, homes) {
  const home = homes.find(h => h.buildingId === building.id);
  if (home) return home.doorCenterZ;
  return building.position[1] + building.size[2] * 0.24;
}

function formatClockDayLabel(clockHour) {
  if (clockHour >= 5 && clockHour < 8) return "DAWN";
  if (clockHour >= 8 && clockHour < 16.5) return "DAY";
  if (clockHour >= 16.5 && clockHour < 19.5) return "GOLDEN";
  return "NIGHT";
}

function createPersonMesh(THREE, person, disposables, shared = {}) {
  const group = new THREE.Group();
  const h = person.height || 1.72;
  group.scale.setScalar(h / 1.72);
  const geometry = (key, factory) => sharedGeometry(shared, key, factory);

  const skinColor = rgbToHex(person.skin, 0xc89a78);
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.78,
    metalness: 0,
    envMapIntensity: 0.25
  });
  const headMat = shared.faceTexture
    ? new THREE.MeshStandardMaterial({
        color: skinColor,
        map: shared.faceTexture,
        roughness: 0.8,
        metalness: 0,
        envMapIntensity: 0.2
      })
    : skinMat;
  const hairMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.hair, 0x3b2c24, { saturation: 0.7 }),
    roughness: 0.92,
    metalness: 0
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.shirt, 0x5c6e7f, { saturation: 0.52, value: 0.9 }),
    roughness: 0.92,
    metalness: 0,
    envMapIntensity: 0.22
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.pants, 0x323a46, { saturation: 0.48, value: 0.9 }),
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.2
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(person.shirt, 0x7a4a40, { saturation: 0.72, value: 0.76 }),
    roughness: 0.9,
    metalness: 0
  });
  const shoeMat = shared.shoeMaterial || new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.62, metalness: 0.05 });

  function buildLeg(side) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.085, 0.86, 0);
    const trouser = new THREE.Mesh(
      geometry("person-leg", () => new THREE.CylinderGeometry(0.078, 0.052, 0.78, 8)),
      pantsMat
    );
    trouser.position.y = -0.39;
    const shoe = new THREE.Mesh(
      geometry("person-shoe", () => new THREE.BoxGeometry(0.14, 0.08, 0.25)),
      shoeMat
    );
    shoe.position.set(0, -0.82, -0.045);
    trouser.castShadow = true;
    leg.add(trouser, shoe);
    return leg;
  }

  function buildArm(side) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.205, 1.35, 0);
    const sleeve = new THREE.Mesh(
      geometry("person-arm", () => new THREE.CylinderGeometry(0.068, 0.046, 0.56, 8)),
      shirtMat
    );
    sleeve.position.y = -0.28;
    const hand = new THREE.Mesh(
      geometry("person-hand", () => new THREE.SphereGeometry(0.055, 8, 6)),
      skinMat
    );
    hand.position.y = -0.59;
    sleeve.castShadow = true;
    arm.add(sleeve, hand);
    arm.rotation.z = -side * 0.055;
    return arm;
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  const torso = new THREE.Mesh(
    geometry("person-torso", () => {
      const profile = [
        new THREE.Vector2(0.0, 0),
        new THREE.Vector2(0.165, 0),
        new THREE.Vector2(0.19, 0.08),
        new THREE.Vector2(0.168, 0.22),
        new THREE.Vector2(0.185, 0.36),
        new THREE.Vector2(0.21, 0.47),
        new THREE.Vector2(0.185, 0.52),
        new THREE.Vector2(0.12, 0.555),
        new THREE.Vector2(0.055, 0.57),
        new THREE.Vector2(0.0, 0.575)
      ];
      const geo = new THREE.LatheGeometry(profile, 12);
      geo.scale(1, 1, 0.62);
      return geo;
    }),
    shirtMat
  );
  torso.position.y = 0.84;
  torso.castShadow = true;

  const belt = new THREE.Mesh(
    geometry("person-belt", () => new THREE.BoxGeometry(0.31, 0.04, 0.235)),
    accentMat
  );
  belt.position.y = 0.9;

  const neck = new THREE.Mesh(
    geometry("person-neck", () => new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8)),
    skinMat
  );
  neck.position.y = 1.43;

  const head = new THREE.Mesh(
    geometry("person-head", () => {
      const geo = new THREE.SphereGeometry(0.13, 12, 10);
      geo.scale(1, 1.08, 0.95);
      return geo;
    }),
    headMat
  );
  head.position.y = 1.56;
  head.castShadow = true;

  const hair = new THREE.Mesh(
    geometry("person-hair", () => {
      const geo = new THREE.SphereGeometry(0.138, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
      geo.scale(1.01, 1.08, 1.0);
      return geo;
    }),
    hairMat
  );
  hair.position.set(0, 1.565, 0.012);
  hair.rotation.x = 0.24;

  const collar = new THREE.Mesh(
    geometry("person-collar", () => new THREE.TorusGeometry(0.088, 0.018, 6, 10)),
    accentMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.415;

  group.add(leftLeg, rightLeg, leftArm, rightArm, torso, belt, neck, head, hair, collar);

  // Lapels / scarf / apron / bag add silhouette contrast without extra colliders.
  for (const side of [-1, 1]) {
    const lapel = new THREE.Mesh(
      geometry("person-lapel", () => new THREE.BoxGeometry(0.042, 0.16, 0.012)),
      accentMat
    );
    lapel.position.set(side * 0.045, 1.24, -0.114);
    lapel.rotation.z = side * -0.22;
    group.add(lapel);
  }
  if (person.apron) {
    const apron = new THREE.Mesh(
      geometry("person-apron", () => new THREE.BoxGeometry(0.34, 0.42, 0.02)),
      accentMat
    );
    apron.position.set(0, 0.96, -0.142);
    group.add(apron);
  }
  if (person.bag) {
    const bag = new THREE.Mesh(
      geometry("person-bag", () => new THREE.BoxGeometry(0.13, 0.24, 0.22)),
      accentMat
    );
    bag.position.set(0.275, 0.94, 0.02);
    const strap = new THREE.Mesh(
      geometry("person-strap", () => new THREE.BoxGeometry(0.03, 0.42, 0.02)),
      accentMat
    );
    strap.position.set(0.235, 1.2, 0.02);
    strap.rotation.z = -0.18;
    group.add(bag, strap);
  }

  // Deterministic headwear: brimmed hat, beanie, or bare hair.
  const seedX = Math.round((person.position?.[0] || 0) * 100);
  const seedZ = Math.round((person.position?.[2] || 0) * 100);
  const hatRoll = hash01(73, seedX, seedZ);
  if (person.hat && hatRoll > 0.42) {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.9, metalness: 0.02 });
    const brim = new THREE.Mesh(
      geometry("person-hat-brim", () => new THREE.CylinderGeometry(0.2, 0.2, 0.022, 12)),
      hatMat
    );
    brim.position.y = 1.63;
    const crown = new THREE.Mesh(
      geometry("person-hat-crown", () => new THREE.CylinderGeometry(0.12, 0.135, 0.11, 10)),
      hatMat
    );
    crown.position.y = 1.695;
    group.add(brim, crown);
  } else if (person.hat || hatRoll > 0.86) {
    const beanieMat = new THREE.MeshStandardMaterial({ color: mutedRgb(person.hair, 0x4a4f56, { saturation: 0.7, value: 0.8 }), roughness: 0.95 });
    const cap = new THREE.Mesh(
      geometry("person-beanie", () => new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      beanieMat
    );
    cap.position.y = 1.57;
    const band = new THREE.Mesh(
      geometry("person-beanie-band", () => new THREE.CylinderGeometry(0.143, 0.143, 0.05, 10)),
      beanieMat
    );
    band.position.y = 1.59;
    group.add(cap, band);
  }

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.006;
    shadow.scale.set(0.72, 0.5, 1);
    group.add(shadow);
  }

  return { group, leftLeg, rightLeg, leftArm, rightArm, torso };
}

function createHeroSedanRig(THREE, colorRgb, shared = {}) {
  const group = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({
    color: mutedRgb(colorRgb, 0x7d3a30, { saturation: 0.85, value: 0.82 }),
    metalness: 0.12,
    roughness: 0.55,
    envMapIntensity: 0.3
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x101820,
    metalness: 0.05,
    roughness: 0.22,
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 0.3
  });
  const paneGlassMat = new THREE.MeshStandardMaterial({
    color: 0x101820,
    metalness: 0.05,
    roughness: 0.22,
    transparent: true,
    opacity: 0.88,
    envMapIntensity: 0.3
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, metalness: 0.9, roughness: 0.2, envMapIntensity: 1.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x8f9498, metalness: 0.85, roughness: 0.3, envMapIntensity: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.72, metalness: 0.15 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.94, metalness: 0 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffd27a, emissiveIntensity: 0.35, roughness: 0.16, metalness: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7e1a15, emissive: 0xe62c1e, emissiveIntensity: 0.4, roughness: 0.22 });
  const interiorMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.88 });
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xd8d2bc, roughness: 0.6 });

  const part = (geometry, material, position, rotation = null, shadow = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(position[0], position[1], position[2]);
    if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.castShadow = shadow;
    group.add(mesh);
    return mesh;
  };
  const box = (w, h, d, material, position, rotation = null, shadow = true) =>
    part(new THREE.BoxGeometry(w, h, d), material, position, rotation, shadow);

  // Lower body, rocker, hood, trunk, and nose/tail panels.
  box(1.9, 0.58, 4.06, paintMat, [0, 0.63, 0]);
  box(1.96, 0.14, 3.7, darkMat, [0, 0.36, 0], null, false);
  box(1.8, 0.1, 1.2, paintMat, [0, 0.9, -1.38]);
  box(1.8, 0.1, 0.95, paintMat, [0, 0.9, 1.5]);
  box(1.88, 0.3, 0.18, paintMat, [0, 0.7, -1.98]);
  box(1.88, 0.3, 0.16, paintMat, [0, 0.7, 2.02]);
  box(1.92, 0.03, 4.0, chromeMat, [0, 0.92, 0], null, false);

  // Greenhouse: tinted glass core, painted roof, and A/B/C pillars.
  const cockpitHiddenMeshes = [];
  const glassCore = box(1.6, 0.42, 1.72, glassMat, [0, 1.12, 0.18], null, false);
  const roofMesh = box(1.58, 0.07, 1.72, paintMat, [0, 1.35, 0.18]);
  cockpitHiddenMeshes.push(glassCore, roofMesh);
  for (const sx of [-1, 1]) {
    cockpitHiddenMeshes.push(
      box(0.05, 0.46, 0.07, paintMat, [sx * 0.81, 1.14, -0.75], [0.5, 0, 0]),
      box(0.05, 0.44, 0.06, paintMat, [sx * 0.81, 1.13, 0.18]),
      box(0.05, 0.44, 0.07, paintMat, [sx * 0.81, 1.14, 1.02], [-0.46, 0, 0])
    );
  }
  cockpitHiddenMeshes.push(
    box(1.42, 0.44, 0.035, paneGlassMat, [0, 1.14, -0.82], [0.5, 0, 0], false),
    box(1.4, 0.4, 0.035, paneGlassMat, [0, 1.14, 1.1], [-0.46, 0, 0], false)
  );
  for (const sx of [-1, 1]) {
    cockpitHiddenMeshes.push(
      box(0.03, 0.32, 0.7, paneGlassMat, [sx * 0.795, 1.14, -0.34], null, false),
      box(0.03, 0.3, 0.65, paneGlassMat, [sx * 0.795, 1.13, 0.62], null, false)
    );

    // Door seams, chrome side trim, handles, and mirrors.
    box(0.015, 0.5, 0.02, darkMat, [sx * 0.956, 0.62, -0.5], null, false);
    box(0.015, 0.45, 0.02, darkMat, [sx * 0.956, 0.6, 0.45], null, false);
    box(0.02, 0.05, 3.7, chromeMat, [sx * 0.956, 0.68, 0], null, false);
    box(0.09, 0.03, 0.02, chromeMat, [sx * 0.965, 0.86, -0.28], null, false);
    box(0.09, 0.03, 0.02, chromeMat, [sx * 0.965, 0.86, 0.62], null, false);
    box(0.1, 0.07, 0.14, paintMat, [sx * 0.88, 1.0, -0.62]);
    box(0.04, 0.04, 0.1, chromeMat, [sx * 0.84, 0.98, -0.64], null, false);

    // Wheel-arch shadow framing.
    for (const wz of [-1.32, 1.28]) {
      box(0.06, 0.46, 0.95, darkMat, [sx * 0.95, 0.45, wz], null, false);
    }
  }

  // Chrome bumpers with dark rub strips, grille, and lamps.
  box(2.0, 0.13, 0.18, chromeMat, [0, 0.4, -2.12]);
  box(2.0, 0.13, 0.18, chromeMat, [0, 0.4, 2.12]);
  box(2.02, 0.05, 0.19, darkMat, [0, 0.4, -2.13], null, false);
  box(2.02, 0.05, 0.19, darkMat, [0, 0.4, 2.13], null, false);
  box(1.05, 0.2, 0.05, darkMat, [0, 0.64, -2.1], null, false);
  for (let i = 0; i < 5; i += 1) {
    box(1.0, 0.018, 0.06, chromeMat, [0, 0.56 + i * 0.04, -2.12], null, false);
  }
  for (const sx of [-1, 1]) {
    box(0.36, 0.17, 0.05, chromeMat, [sx * 0.66, 0.66, -2.09], null, false);
    box(0.3, 0.13, 0.04, headMat, [sx * 0.66, 0.66, -2.115], null, false);
    box(0.34, 0.15, 0.05, chromeMat, [sx * 0.66, 0.62, 2.09], null, false);
    box(0.3, 0.12, 0.04, tailMat, [sx * 0.66, 0.62, 2.115], null, false);
  }
  box(0.5, 0.14, 0.02, plateMat, [0, 0.34, -2.22], null, false);
  box(0.5, 0.14, 0.02, plateMat, [0, 0.34, 2.22], null, false);

  const exhaustGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8);
  exhaustGeo.rotateX(Math.PI / 2);
  part(exhaustGeo, chromeMat, [0.55, 0.28, 2.12], null, false);

  // Visible cabin furniture through the glass.
  box(1.3, 0.12, 0.5, interiorMat, [0, 0.95, -0.1], null, false);
  box(0.5, 0.16, 0.5, interiorMat, [0.35, 0.86, 0.15], null, false);
  box(0.5, 0.16, 0.5, interiorMat, [-0.35, 0.86, 0.15], null, false);

  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.235, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.248, 10);
  capGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.96, -1.32], [0.96, -1.32], [-0.96, 1.28], [0.96, 1.28]]) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, 0.32, wz);
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.castShadow = true;
    wGroup.add(tire, new THREE.Mesh(hubGeo, rimMat), new THREE.Mesh(capGeo, chromeMat));
    wheels.push(wGroup);
    group.add(wGroup);
  }

  // First-person cockpit steering wheel
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.35, 0.98, -0.55);
  steeringWheel.rotation.x = 0.25;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 18), darkMat);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.028, 10), darkMat);
  wheelHub.rotation.x = Math.PI / 2;
  const wheelSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.024, 0.02), darkMat);
  const wheelMarker = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.028), chromeMat);
  wheelMarker.position.set(0, 0.17, 0);
  steeringWheel.add(wheelRim, wheelHub, wheelSpoke, wheelMarker);
  steeringWheel.visible = false;

  function setCockpitView(inFirstPerson) {
    for (const mesh of cockpitHiddenMeshes) {
      mesh.visible = !inFirstPerson;
    }
    if (inFirstPerson) {
      paneGlassMat.color.setHex(0x88b4c8);
      paneGlassMat.opacity = 0.16;
      paneGlassMat.depthWrite = false;
    } else {
      paneGlassMat.color.setHex(0x101820);
      paneGlassMat.opacity = 0.88;
      paneGlassMat.depthWrite = true;
    }
  }

  const headLightSpot = new THREE.SpotLight(0xffe4ad, 0, 28, Math.PI / 5, 0.45, 1.3);
  headLightSpot.position.set(0, 0.72, -2.1);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0.2, -16);
  headLightSpot.target = spotTarget;

  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.026;
    shadow.scale.set(2.5, 4.6, 1);
    group.add(shadow);
  }

  group.add(steeringWheel, headLightSpot, spotTarget);
  return {
    group,
    wheels,
    steeringWheel,
    glassCore,
    paneGlassMat,
    setCockpitView,
    headMat,
    tailMat,
    headLightSpot,
    spotTarget,
    paintMat
  };
}

function createVinylCrateMesh(THREE, woodTex) {
  const group = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xa67449,
    map: woodTex.map,
    bumpMap: woodTex.bumpMap,
    bumpScale: 0.015,
    roughnessMap: woodTex.roughnessMap,
    roughness: 0.85
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.5), woodMat);
  base.position.set(0, 0.02, 0);
  base.castShadow = true;
  group.add(base);

  const sideGeo = new THREE.BoxGeometry(0.03, 0.3, 0.5);
  for (const sx of [-0.295, 0.295]) {
    const s = new THREE.Mesh(sideGeo, woodMat);
    s.position.set(sx, 0.17, 0);
    s.castShadow = true;
    group.add(s);
  }
  const endGeo = new THREE.BoxGeometry(0.62, 0.24, 0.03);
  for (const sz of [-0.235, 0.235]) {
    const e = new THREE.Mesh(endGeo, woodMat);
    e.position.set(0, 0.14, sz);
    e.castShadow = true;
    group.add(e);
  }

  const sleeveColors = [0xc94e3f, 0x3b6e8c, 0xd8a845, 0x4f7d58, 0x7b5280, 0xd9d2bf];
  const sleeveGeo = new THREE.BoxGeometry(0.46, 0.34, 0.018);
  sleeveColors.forEach((col, i) => {
    const sm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 });
    const sleeve = new THREE.Mesh(sleeveGeo, sm);
    sleeve.position.set(0, 0.21, -0.15 + i * 0.058);
    sleeve.rotation.x = (i % 2 === 0 ? -0.12 : 0.08);
    group.add(sleeve);
  });

  return group;
}

function buildInteriorGroup(THREE, home, woodTex, disposables) {
  const group = new THREE.Group();
  const interior = home?.interior;
  if (!interior) return group;
  const [w, h, d] = interior.size || [8, 3.2, 11];
  const halfW = w * 0.5;
  const halfD = d * 0.5;

  const floorMat = new THREE.MeshStandardMaterial({
    color: rgbToHex(interior.floorColor, 0x5c4230),
    map: interior.floorStyle === "tile" ? null : woodTex.map,
    roughness: interior.floorStyle === "tile" ? 0.48 : 0.72
  });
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

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), wallMat);
  backWall.position.set(0, h * 0.5, -halfD);
  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), wallMat);
  frontWall.position.set(0, h * 0.5, halfD);
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, d), wallMat);
  leftWall.position.set(-halfW, h * 0.5, 0);
  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, d), wallMat);
  rightWall.position.set(halfW, h * 0.5, 0);
  group.add(backWall, frontWall, leftWall, rightWall);

  // Exit door frame on south (+Z) wall
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry((home.doorwayWidth || 1.45) + 0.2, 2.35, 0.26), trimMat);
  doorFrame.position.set(0, 1.18, halfD - 0.05);
  group.add(doorFrame);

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
    const box = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), mat);
    box.position.set(fx, item.type === "theater-screen" ? 1.55 : fh * 0.5, fz);
    group.add(box);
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

/**
 * Create the Three.js + cannon-es Brooklyn scene adapter.
 */
export function createBrooklynSceneAdapter({
  THREE,
  CANNON,
  GLTFLoader = null,
  HDRLoader = null,
  Sky = null,
  renderer,
  data,
  reducedMotion = false,
  coarsePointer = false,
  initialPose = null,
  stateRef = null,
  domRefs = null,
  actions = {}
} = {}) {
  let isReducedMotion = Boolean(reducedMotion);
  const isCoarsePointer = Boolean(coarsePointer);
  const disposables = [];
  const scene = new THREE.Scene();

  // Horizon-matched atmosphere: the fog always samples the active sky horizon,
  // never a flat white wall. The first update() call refines it for the clock.
  const startPhase = ((data.dayNight?.startPhase ?? 0.2) % 1 + 1) % 1;
  const initialNightAmount = getNightAmountForHour(clockHourFromPhase(startPhase));
  const initialAtmosphere = getBrooklynAtmosphere(initialNightAmount);
  const fogColor = new THREE.Color(rgbToHex(initialAtmosphere.fogColor, 0x7a8a96));
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.0068 + initialNightAmount * 0.0038);
  scene.background = fogColor.clone();

  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 520);
  const physics = createBrooklynPhysicsWorld({ CANNON, worldData: data, initialPose });
  const assetLoader = createAssetLoader({
    THREE,
    renderer,
    GLTFLoader,
    HDRLoader
  });

  // Calm PMREM environment bake. The un-tonemapped Sky shader can easily flood
  // MeshStandardMaterial with white bounce, so the bake itself is subdued and
  // scene.environmentIntensity is throttled every frame.
  const anisotropy = resolveMaxAnisotropy(renderer?.capabilities);
  const previousToneMappingExposure = typeof renderer?.toneMappingExposure === "number"
    ? renderer.toneMappingExposure
    : null;
  const sunDirection = new THREE.Vector3(0.42, 0.55, -0.72).normalize();
  let envRenderTarget = null;
  const proceduralEnv = assetLoader.buildProceduralSkyEnvironment({
    Sky,
    sunDirection,
    turbidity: 3.2,
    rayleigh: 1.3,
    mieCoefficient: 0.0035,
    mieDirectionalG: 0.76
  });
  if (proceduralEnv) {
    scene.environment = proceduralEnv.envMap;
    envRenderTarget = proceduralEnv.renderTarget;
  }
  scene.environmentIntensity = initialAtmosphere.environmentIntensity;

  // Full sky dome
  let skyMesh = null;
  if (Sky) {
    skyMesh = new Sky();
    skyMesh.scale.setScalar(420);
    const u = skyMesh.material.uniforms;
    u.turbidity.value = initialAtmosphere.skyUniforms.turbidity;
    u.rayleigh.value = initialAtmosphere.skyUniforms.rayleigh;
    u.mieCoefficient.value = initialAtmosphere.skyUniforms.mieCoefficient;
    u.mieDirectionalG.value = initialAtmosphere.skyUniforms.mieDirectionalG;
    if (u.cloudCoverage) u.cloudCoverage.value = initialAtmosphere.skyUniforms.cloudCoverage;
    if (u.showSunDisc) u.showSunDisc.value = initialAtmosphere.skyUniforms.sunDisc;
    u.sunPosition.value.copy(sunDirection).multiplyScalar(400);
    scene.add(skyMesh);
  }

  // Non-blocking optional provenance-gated HDR override (no 404 when PROVENANCE.json is empty)
  let disposed = false;
  assetLoader.loadOptionalHdrEnvironment("brooklyn-golden-hour").then(hdr => {
    if (!hdr || disposed) return;
    scene.environment = hdr.envMap;
  }).catch(() => {});

  // Lighting: warm directional sun with soft shadows + subtle hemisphere fill.
  const sunLight = new THREE.DirectionalLight(
    rgbToHex(initialAtmosphere.sunColor, 0xfff0d6),
    initialAtmosphere.sunIntensity
  );
  sunLight.position.set(28, 42, -46);
  sunLight.castShadow = true;
  const shadowSize = isCoarsePointer ? 1024 : 2048;
  sunLight.shadow.mapSize.set(shadowSize, shadowSize);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 140;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 56;
  sunLight.shadow.camera.bottom = -56;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(
    rgbToHex(initialAtmosphere.hemiSkyColor, 0xbcd6ee),
    rgbToHex(initialAtmosphere.hemiGroundColor, 0x6b5a46),
    initialAtmosphere.hemiIntensity
  );
  scene.add(hemiLight);

  // Night starfield (strictly gated by the atmosphere curve; never visible by day)
  const starConfig = data.starField || { count: 600, seed: 1984, radius: 140, baseHeight: 3, minElevation: 0.18, maxElevation: 1.42 };
  const starCount = Math.min(900, starConfig.count || 600);
  const starPositions = new Float32Array(starCount * 3);
  let starSeed = (starConfig.seed || 1984) >>> 0;
  const nextRand = () => {
    starSeed = (1664525 * starSeed + 1013904223) >>> 0;
    return starSeed / 4294967296;
  };
  for (let i = 0; i < starCount; i += 1) {
    const az = nextRand() * Math.PI * 2;
    const el = (starConfig.minElevation ?? 0.18) + nextRand() * ((starConfig.maxElevation ?? 1.42) - (starConfig.minElevation ?? 0.18));
    const rad = (starConfig.radius ?? 140) + nextRand() * 20;
    const horiz = Math.cos(el) * rad;
    starPositions[i * 3] = Math.sin(az) * horiz;
    starPositions[i * 3 + 1] = Math.sin(el) * rad + (starConfig.baseHeight ?? 3);
    starPositions[i * 3 + 2] = -Math.cos(az) * horiz;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: rgbToHex(starConfig.color, 0xffeacc),
    size: Math.max(1, starConfig.minSize ? starConfig.minSize * 0.45 : 1.2),
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false
  });
  const starField = new THREE.Points(starGeo, starMat);
  starField.visible = false;
  scene.add(starField);

  // Shared PBR textures (all registered in disposables for world unload)
  const brickTex = createBrooklynBrickTextures(THREE, disposables, { repeat: [4, 4] });
  const asphaltTex = createBrooklynAsphaltTextures(THREE, disposables);
  const sidewalkTex = createBrooklynSidewalkTextures(THREE, disposables);
  const windowTexVariants = [0, 1, 2].map(variant => createStorefrontWindowTextures(THREE, disposables, { variant }));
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
  const skylineTex = createSkylineFacadeTextures(THREE, disposables);
  const faceTex = createPersonFaceTexture(THREE, disposables);
  applyTextureAnisotropy([
    brickTex, asphaltTex, sidewalkTex, woodTex, barkTex, manholeTex, grateTex, skylineTex,
    ...windowTexVariants,
    { map: foliageTex },
    { map: laneTex },
    { map: crosswalkTex },
    { map: softParticleTex },
    { map: contactShadowTex },
    { map: edgeShadowTex },
    { map: faceTex }
  ], anisotropy);

  const exteriorGroup = new THREE.Group();
  const interiorGroup = new THREE.Group();
  interiorGroup.visible = false;
  scene.add(exteriorGroup, interiorGroup);

  // Ground base
  const floorSize = (data.floor?.size ?? 80) * 2.4;
  const baseGround = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    new THREE.MeshStandardMaterial({ color: rgbToHex(data.floor?.color, 0x181c20), roughness: 0.96, metalness: 0.0 })
  );
  baseGround.rotation.x = -Math.PI / 2;
  baseGround.position.y = -0.02;
  baseGround.receiveShadow = true;
  exteriorGroup.add(baseGround);

  // Asphalt street, weathered paint, sidewalks, curbs, and gutter AO
  const street = data.street || { width: 11, length: 96, centerZ: -18, sidewalkWidth: 1, crosswalkAt: 13 };
  const roadHalf = street.width * 0.5;
  const swOuter = Math.max(street.sidewalkWidth || 1, 1.35);

  // World-space texel aspect: one asphalt tile per ~5.5m in both axes and one
  // sidewalk tile per ~2.4m, so glancing views never smear longitudinally.
  setTextureRepeat(asphaltTex, Math.max(1, street.width / 5.5), Math.max(1, street.length / 5.5));
  setTextureRepeat(sidewalkTex, Math.max(0.4, swOuter / 2.4), Math.max(1, street.length / 2.4));

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltTex.map,
    bumpMap: asphaltTex.bumpMap,
    bumpScale: 0.045,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
    envMapIntensity: 0.25
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(street.width, street.length), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, street.centerZ);
  road.receiveShadow = true;
  exteriorGroup.add(road);

  // Worn double-yellow center line (matte, polygon-offset, no z-fighting).
  const laneMat = new THREE.MeshStandardMaterial({
    map: laneTex,
    transparent: true,
    roughness: 0.85,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.65, street.length), laneMat);
  lane.rotation.x = -Math.PI / 2;
  lane.position.set(0, 0.032, street.centerZ);
  lane.receiveShadow = true;
  exteriorGroup.add(lane);

  const crosswalkMat = new THREE.MeshStandardMaterial({
    map: crosswalkTex,
    transparent: true,
    roughness: 0.86,
    metalness: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const crosswalk = new THREE.Mesh(new THREE.PlaneGeometry(street.width, 2.4), crosswalkMat);
  crosswalk.rotation.x = -Math.PI / 2;
  crosswalk.position.set(0, 0.035, street.crosswalkAt ?? 13);
  exteriorGroup.add(crosswalk);

  // Gutter grime strips each side of the road (fake AO under the curb line).
  const gutterMat = new THREE.MeshBasicMaterial({
    map: edgeShadowTex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  for (const side of [-1, 1]) {
    const gutter = new THREE.Mesh(new THREE.PlaneGeometry(0.75, street.length), gutterMat);
    gutter.rotation.x = -Math.PI / 2;
    gutter.position.set(side * (roadHalf - 0.375), 0.028, street.centerZ);
    gutter.scale.x = -side;
    exteriorGroup.add(gutter);
  }

  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xb8b2a6,
    map: sidewalkTex.map,
    bumpMap: sidewalkTex.bumpMap,
    bumpScale: 0.03,
    roughnessMap: sidewalkTex.roughnessMap,
    roughness: 1.0,
    metalness: 0,
    envMapIntensity: 0.3
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: rgbToHex(street.curb, 0xad9e8f), roughness: 0.86, envMapIntensity: 0.25 });
  const curbFaceMat = new THREE.MeshStandardMaterial({ color: 0x6f665c, roughness: 0.94 });
  const curbSeamMat = new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.96 });
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(swOuter, 0.18, street.length), sidewalkMat);
    sw.position.set(side * (roadHalf + swOuter * 0.5), 0.09, street.centerZ);
    sw.receiveShadow = true;
    exteriorGroup.add(sw);

    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, street.length), curbMat);
    curb.position.set(side * (roadHalf - 0.08), 0.1, street.centerZ);
    curb.receiveShadow = true;
    curb.castShadow = true;
    exteriorGroup.add(curb);

    // Dark curb face toward the asphalt + a recessed top seam.
    const face = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, street.length), curbFaceMat);
    face.position.set(side * (roadHalf - 0.175), 0.1, street.centerZ);
    exteriorGroup.add(face);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, street.length), curbSeamMat);
    seam.position.set(side * (roadHalf - 0.08), 0.196, street.centerZ);
    exteriorGroup.add(seam);
  }

  // Window materials: three interior variants share crisp sash/mullion maps and
  // ramp only their glass emissive at dusk/night.
  const windowMaterials = windowTexVariants.map(tex => new THREE.MeshStandardMaterial({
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

  const homes = Array.isArray(data.homes) ? data.homes : [];
  const streetIdentity = data.streetIdentity || {};
  const awningTex = createAwningStripeTexture(THREE, disposables, streetIdentity.awningAccent || [151, 59, 43]);
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.88, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  const storefrontSigns = [];
  const storefrontStates = {};
  const storefrontHoursList = Array.isArray(data.storefrontHours?.storefronts) ? data.storefrontHours.storefronts : [];
  let lastStorefrontUpdate = -Infinity;

  // Shared facade materials. Instanced trim carries per-instance colors so every
  // building keeps its own stone tone in a single draw call.
  const facadeTrimMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.02, envMapIntensity: 0.3 });
  const corniceShadowMat = new THREE.MeshStandardMaterial({ color: 0x3b322b, roughness: 0.92 });
  const corniceCapMat = new THREE.MeshStandardMaterial({ color: 0xb8a889, roughness: 0.8 });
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

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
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

  // Buildings: PBR brick, layered cornices, recessed window assemblies,
  // per-building tint variation, storefront assemblies, and brownstone stoops.
  for (const [bi, building] of (data.buildings || []).entries()) {
    const [cx, cz] = building.position;
    const [bw, bh, bd] = building.size;
    const dir = building.side === "left" ? 1 : -1;
    const faceX = cx + dir * (bw * 0.5);

    const brickColor = new THREE.Color(rgbToHex(building.brick, 0x824738));
    brickColor.offsetHSL(
      (hash01(41, bi, 3) - 0.5) * 0.02,
      (hash01(43, bi, 5) - 0.5) * 0.08,
      (hash01(47, bi, 7) - 0.5) * 0.06
    );
    const trimColor = new THREE.Color(rgbToHex(building.trim, 0xcab086));
    trimColor.offsetHSL(0, (hash01(53, bi, 2) - 0.5) * 0.05, (hash01(59, bi, 6) - 0.5) * 0.05);

    const bBrickMat = new THREE.MeshStandardMaterial({
      color: brickColor,
      map: brickTex.map,
      bumpMap: brickTex.bumpMap,
      bumpScale: 0.075,
      roughnessMap: brickTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.28
    });
    const bTrimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.78, metalness: 0.02, envMapIntensity: 0.3 });

    const mass = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bBrickMat);
    mass.position.set(cx, bh * 0.5, cz);
    mass.castShadow = true;
    mass.receiveShadow = true;
    exteriorGroup.add(mass);

    // Foundation plinth and belt course give the facade a real base.
    const plinthMat = new THREE.MeshStandardMaterial({
      color: trimColor.clone().multiplyScalar(0.5),
      bumpMap: sidewalkTex.bumpMap,
      bumpScale: 0.02,
      roughness: 0.92,
      metalness: 0.02
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, bd + 0.06), plinthMat);
    plinth.position.set(faceX + dir * BROOKLYN_FACADE_OFFSETS.plinth, 0.45, cz);
    plinth.receiveShadow = true;
    exteriorGroup.add(plinth);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, bd + 0.06), bTrimMat);
    belt.position.set(faceX + dir * BROOKLYN_FACADE_OFFSETS.belt, 3.62, cz);
    belt.castShadow = true;
    exteriorGroup.add(belt);
    const beltShadow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, bd + 0.08), corniceShadowMat);
    beltShadow.position.set(faceX + dir * BROOKLYN_FACADE_OFFSETS.beltShadow, 3.47, cz);
    exteriorGroup.add(beltShadow);

    // Three-band cornice + parapet cap.
    const corniceShadow = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.3, 0.14, bd + 0.2), corniceShadowMat);
    corniceShadow.position.set(cx, bh + 0.02, cz);
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.44, 0.24, bd + 0.3), bTrimMat);
    cornice.position.set(cx, bh + 0.2, cz);
    cornice.castShadow = true;
    const corniceCap = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.36, 0.1, bd + 0.24), corniceCapMat);
    corniceCap.position.set(cx, bh + 0.36, cz);
    exteriorGroup.add(corniceShadow, cornice, corniceCap);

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
      const signTex = createSignboardTexture(THREE, disposables, {
        text: building.name,
        subtext: home ? "WALK IN" : "",
        bgRgb: signBg,
        trimRgb: building.trim || [212, 184, 134],
        width: 640,
        height: 160
      });
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, metalness: 0.12, envMapIntensity: 0.5 });
      const signMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, bd * 0.68), signMat);
      signMesh.position.set(faceX + dir * 0.14, 3.12, cz);
      signMesh.castShadow = true;
      exteriorGroup.add(signMesh);

      awningEntries.push({
        p: [faceX + dir * 0.56, 2.7, cz],
        r: [0, 0, dir > 0 ? -0.34 : 0.34],
        s: [1.15, 0.08, bd * 0.72]
      });
      awningEntries.push({
        p: [faceX + dir * 1.08, 2.53, cz],
        s: [0.05, 0.3, bd * 0.72]
      });
      awningUnderEntries.push({
        p: [faceX + dir * 0.56, 2.62, cz],
        r: [0, 0, dir > 0 ? -0.34 : 0.34],
        s: [1.08, 0.02, bd * 0.7]
      });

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
      trimEntries.push({ p: [faceX + dir * 0.375, 0.26, doorZ], s: [0.75, 0.18, dw + 0.6], color: trimColor });
      trimEntries.push({ p: [faceX + dir * 0.25, 0.43, doorZ], s: [0.5, 0.18, dw + 0.5], color: trimColor });
      trimEntries.push({ p: [faceX + dir * 0.15, 0.6, doorZ], s: [0.3, 0.18, dw + 0.4], color: trimColor });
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

  // Instanced facade detail: about a dozen draw calls for the whole avenue.
  windowBuckets.forEach((entries, i) => addInstancedMesh(THREE, exteriorGroup, windowGeo, windowMaterials[i], entries, { receiveShadow: true }));
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, facadeTrimMat, trimEntries, { castShadow: true, receiveShadow: true });
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, storefrontFrameMat, frameEntries, { castShadow: true });
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, doorMat, doorEntries);
  addInstancedMesh(THREE, exteriorGroup, unitPlaneGeo, windowMaterials[2], displayEntries, { receiveShadow: true });
  addInstancedMesh(THREE, exteriorGroup, unitPlaneGeo, windowMaterials[0], doorGlassEntries);
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, awningMat, awningEntries, { castShadow: true });
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, awningUnderMat, awningUnderEntries);
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, brassMat, handleEntries);
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, ironTrimMat, railEntries);
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, flowerBoxMat, flowerBoxEntries);
  addInstancedMesh(THREE, exteriorGroup, hedgeGeo, hedgeMat, hedgeEntries);
  addInstancedMesh(THREE, exteriorGroup, unitPlaneGeo, edgeShadowMat, facadeAoEntries);
  disposables.push(flowerBoxMat, hedgeMat);

  // Alley dressing & street-end backdrop & zone boundary paint
  const alley = getAlleyDressingElements(data.buildings || [], { homes });
  if (alley.ok) {
    for (const el of alley.elements) {
      if (!Array.isArray(el.size) || !Array.isArray(el.position)) continue;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(el.size[0], el.size[1], el.size[2]),
        new THREE.MeshStandardMaterial({ color: rgbToHex(el.color, 0x454545), roughness: 0.86 })
      );
      m.position.set(el.position[0], el.position[1] + el.size[1] * 0.5, el.position[2]);
      exteriorGroup.add(m);
    }
  }
  function addZoneOrPortalElement(el, emissiveHex = 0x000000, emissiveIntensity = 0) {
    if (!el) return;
    if (el.kind === "paint" && Array.isArray(el.quads)) {
      const mat = new THREE.MeshStandardMaterial({
        color: rgbToHex(el.color, 0xc8a44d),
        emissive: emissiveHex,
        emissiveIntensity,
        roughness: 0.72,
        side: THREE.DoubleSide
      });
      for (const quad of el.quads) {
        if (!Array.isArray(quad) || quad.length < 4) continue;
        const pos = new Float32Array([
          quad[0][0], quad[0][1], quad[0][2],
          quad[1][0], quad[1][1], quad[1][2],
          quad[2][0], quad[2][1], quad[2][2],
          quad[0][0], quad[0][1], quad[0][2],
          quad[2][0], quad[2][1], quad[2][2],
          quad[3][0], quad[3][1], quad[3][2]
        ]);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        exteriorGroup.add(new THREE.Mesh(geo, mat));
      }
    } else if (el.kind === "sign") {
      for (const part of [el.post, el.board, el.face]) {
        if (!part?.size || !part?.position) continue;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(part.size[0], part.size[1], part.size[2]),
          new THREE.MeshStandardMaterial({ color: rgbToHex(part.color, 0x3b4448), roughness: 0.68 })
        );
        m.position.set(part.position[0], part.position[1] + part.size[1] * 0.5, part.position[2]);
        exteriorGroup.add(m);
      }
    } else if (Array.isArray(el.size) && Array.isArray(el.position)) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(el.size[0], Math.max(0.02, el.size[1]), el.size[2]),
        new THREE.MeshStandardMaterial({
          color: rgbToHex(el.color, 0xc8a44d),
          emissive: emissiveHex,
          emissiveIntensity,
          roughness: 0.78
        })
      );
      m.position.set(el.position[0], el.position[1], el.position[2]);
      exteriorGroup.add(m);
    }
  }

  // Distant street-end backdrop + layered skyline band. Backdrop elements are
  // batched by material family instead of one draw call per box.
  const distanceGlowMaterials = [];
  const backdropMasonryMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: skylineTex.map,
    emissive: 0xffc06a,
    emissiveMap: skylineTex.emissiveMap,
    emissiveIntensity: 0.05,
    roughness: 0.95,
    metalness: 0
  });
  distanceGlowMaterials.push(backdropMasonryMat);
  const backdropWaterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.35, envMapIntensity: 0.6 });
  const backdropSteelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0.35 });
  const backdropWoodMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
  const backdropGlowWarmMat = new THREE.MeshStandardMaterial({ color: 0xffc670, emissive: 0xffb45a, emissiveIntensity: 0.8, roughness: 0.4, transparent: true, opacity: 0, depthWrite: false });
  const backdropGlowCoolMat = new THREE.MeshStandardMaterial({ color: 0xbcd4e8, emissive: 0x9cc4e8, emissiveIntensity: 0.6, roughness: 0.4, transparent: true, opacity: 0, depthWrite: false });
  distanceGlowMaterials.push(backdropGlowWarmMat, backdropGlowCoolMat);

  if (data.backdrop) {
    const backdrop = getStreetBackdropElements(data.backdrop, {
      movementBounds: data.movementBounds,
      floorSize: data.floor?.size ?? 80,
      street,
      spawn: data.spawn?.position
    });
    if (backdrop.ok) {
      const masonry = [];
      const water = [];
      const steel = [];
      const wood = [];
      const glowWarm = [];
      const glowCool = [];
      for (const el of backdrop.elements) {
        if (!Array.isArray(el.size) || !Array.isArray(el.position)) continue;
        const transform = {
          p: [el.position[0], el.position[1] + el.size[1] * 0.5, el.position[2]],
          s: [el.size[0], el.size[1], el.size[2]],
          color: new THREE.Color(rgbToHex(el.color, 0x3b3f44))
        };
        switch (el.type) {
          case "block":
          case "roof":
            masonry.push({ ...transform, color: transform.color.clone().multiplyScalar(0.55) });
            break;
          case "water":
            water.push(transform);
            break;
          case "water-sheen":
            glowCool.push(transform);
            break;
          case "water-tower":
          case "pier-post":
          case "barge":
            wood.push(transform);
            break;
          case "marker-lamp":
          case "horizon-glow":
            glowWarm.push(transform);
            break;
          case "window-speck":
            glowCool.push(transform);
            break;
          default:
            steel.push({ ...transform, color: transform.color.clone().multiplyScalar(0.8) });
        }
      }
      addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, backdropMasonryMat, masonry, { castShadow: false });
      addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, backdropWaterMat, water);
      addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, backdropSteelMat, steel);
      addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, backdropWoodMat, wood);
      addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, backdropGlowWarmMat, glowWarm);
      addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, backdropGlowCoolMat, glowCool);
    }
  }

  // Multi-layered distant skyline so the avenue terminates in urban depth at
  // both ends instead of a flat rectangle. Near facades carry a faint window
  // grid; far masses fade into the horizon haze.
  const skylineNearMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: skylineTex.map,
    emissive: 0xffc06a,
    emissiveMap: skylineTex.emissiveMap,
    emissiveIntensity: 0.05,
    roughness: 0.96,
    metalness: 0
  });
  distanceGlowMaterials.push(skylineNearMat);
  const skylineFarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  const towerWoodMat = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.92 });
  const towerCapMat = new THREE.MeshStandardMaterial({ color: 0x3a332c, roughness: 0.88 });
  const skylineNear = [];
  const skylineFar = [];
  const towerBodies = [];
  const towerCaps = [];
  for (const end of [-1, 1]) {
    const streetEndZ = street.centerZ + end * (street.length * 0.5 + 14);
    for (let i = 0; i < 12; i += 1) {
      const n1 = hash01(811, i, end === -1 ? 3 : 7);
      const n2 = hash01(823, i, end === -1 ? 11 : 5);
      const width = 7 + n1 * 11;
      const height = 9 + n2 * 20;
      const x = -58 + i * 10 + (hash01(829, i, end === -1 ? 2 : 9) - 0.5) * 4;
      const depthZ = streetEndZ + end * (8 + n1 * 10);
      skylineNear.push({
        p: [x, height * 0.5, depthZ],
        s: [width, height, 7 + n2 * 6],
        color: new THREE.Color().setHSL(0.58, 0.08, 0.12 + n2 * 0.06)
      });
      if (i % 3 === 0) {
        skylineFar.push({
          p: [x + 5, 14 + n2 * 6, streetEndZ + end * 26],
          s: [width * 1.25, 28 + n1 * 14, 10],
          color: new THREE.Color().setHSL(0.58, 0.05, 0.26 + n1 * 0.04)
        });
      }
      if (i % 4 === 1) {
        towerBodies.push({ p: [x + width * 0.25, height + 2.2, depthZ], s: [2.6, 3.2, 2.6] });
        towerCaps.push({ p: [x + width * 0.25, height + 4.2, depthZ], s: [3.0, 1.2, 3.0] });
      }
    }
  }
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, skylineNearMat, skylineNear);
  addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, skylineFarMat, skylineFar);
  addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.5, 0.5, 1, 8), towerWoodMat, towerBodies);
  addInstancedMesh(THREE, exteriorGroup, new THREE.ConeGeometry(0.5, 1, 8), towerCapMat, towerCaps);

  // Sparse backdrop categories differ per world; register every material so
  // world unload releases even the ones no element attached this time.
  disposables.push(
    backdropMasonryMat, backdropWaterMat, backdropSteelMat, backdropWoodMat,
    backdropGlowWarmMat, backdropGlowCoolMat, skylineNearMat, skylineFarMat,
    towerWoodMat, towerCapMat
  );
  if (data.zones) {
    const zv = getZoneBoundaryElements(data.zones, { street });
    if (zv.ok) {
      for (const el of zv.elements) addZoneOrPortalElement(el);
    }
  }

  // Portals (normalized contract)
  const normalizedPortals = normalizePortalList(data.portals || [], { sourceRealmType: "era" }).portals;
  const portalRings = [];
  if (data.portals?.length) {
    const pv = getPortalThresholdElements(data.portals, { street });
    if (pv.ok) {
      for (const el of pv.elements) addZoneOrPortalElement(el, 0x2f7d6e, 0.35);
    }
  }
  for (const portal of data.portals || []) {
    const [px, pz] = portal.position;
    const pw = portal.width || 2.8;
    const ph = portal.height || 3.1;
    const pillarMat = new THREE.MeshStandardMaterial({ color: rgbToHex(portal.pillarColor, 0x6f6552), roughness: 0.72 });
    const leftP = new THREE.Mesh(new THREE.BoxGeometry(0.45, ph, 0.45), pillarMat);
    leftP.position.set(px - pw * 0.5 - 0.22, ph * 0.5, pz);
    leftP.castShadow = true;
    const rightP = new THREE.Mesh(new THREE.BoxGeometry(0.45, ph, 0.45), pillarMat);
    rightP.position.set(px + pw * 0.5 + 0.22, ph * 0.5, pz);
    rightP.castShadow = true;
    const pSignTex = createSignboardTexture(THREE, disposables, {
      text: portal.label,
      subtext: "WALK THROUGH",
      bgRgb: portal.signColor || [47, 77, 74],
      trimRgb: portal.trimColor || [178, 153, 113]
    });
    const header = new THREE.Mesh(
      new THREE.BoxGeometry(pw + 0.9, 0.62, 0.48),
      new THREE.MeshStandardMaterial({ map: pSignTex, roughness: 0.48 })
    );
    header.position.set(px, ph + 0.28, pz);
    const shimmer = new THREE.Mesh(
      new THREE.PlaneGeometry(pw, ph - 0.1),
      new THREE.MeshBasicMaterial({ color: 0x7ee0c6, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
    );
    shimmer.position.set(px, ph * 0.5, pz);
    portalRings.push(shimmer);
    exteriorGroup.add(leftP, rightP, header, shimmer);
  }

  // Street name blades on corner pole
  if (streetIdentity.avenueName) {
    const bladeTex = createSignboardTexture(THREE, disposables, {
      text: streetIdentity.avenueName,
      bgRgb: [36, 78, 56],
      trimRgb: [232, 230, 222],
      width: 384,
      height: 84
    });
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.3, 0.06),
      new THREE.MeshStandardMaterial({ map: bladeTex, roughness: 0.45 })
    );
    blade.position.set(-roadHalf - 0.1, 3.6, street.crosswalkAt ?? 13);
    exteriorGroup.add(blade);
  }

  // ---- Street furniture, instanced by part so the avenue stays light ----
  const furniture = Array.isArray(data.streetFurniture) ? data.streetFurniture : [];
  const lamps = furniture.filter(i => i.type === "lamp");
  const trees = furniture.filter(i => i.type === "tree");
  const benches = furniture.filter(i => i.type === "bench");
  const hydrants = furniture.filter(i => i.type === "hydrant");
  const mailboxes = furniture.filter(i => i.type === "mailbox");
  const trashes = furniture.filter(i => i.type === "trash");
  const newsstands = furniture.filter(i => i.type === "newsstand");
  const manholes = Array.isArray(data.streetDetails?.manholes) ? data.streetDetails.manholes : [];
  const drains = Array.isArray(data.streetDetails?.drainGrates) ? data.streetDetails.drainGrates : [];
  const heroCarData = (data.cars || []).find(c => c.drivable === true) || null;
  const parkedCars = (data.cars || []).filter(c => c !== heroCarData);

  const SIDEWALK_Y = 0.18;
  const ROAD_Y = 0.02;
  const streetSurfaceY = x => {
    const dist = Math.abs(x);
    const gutterEdge = roadHalf - 0.34;
    const curbEdge = roadHalf - 0.16;
    if (dist <= gutterEdge) return ROAD_Y;
    if (dist >= curbEdge) return SIDEWALK_Y;
    const t = (dist - gutterEdge) / (curbEdge - gutterEdge);
    const eased = t * t * (3 - 2 * t);
    return ROAD_Y + (SIDEWALK_Y - ROAD_Y) * eased;
  };
  let instancedPropCount = 0;

  // Shared soft contact AO for every grounded prop, car, and pedestrian.
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
  const groundShadow = (x, z, w, d, y) => ({ p: [x, y, z], r: [-Math.PI / 2, 0, 0], s: [w, d, 1] });

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x24282a, metalness: 0.62, roughness: 0.48, envMapIntensity: 0.6 });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x1d2523, metalness: 0.55, roughness: 0.48, envMapIntensity: 0.55 });
  const lampGlobeMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffb958, emissiveIntensity: 0.2, roughness: 0.32, metalness: 0, envMapIntensity: 0.3 });
  const vehicleLensMaterials = [];
  disposables.push(lampGlobeMat);

  if (lamps.length > 0) {
    const bases = [], collars = [], poles = [], necks = [], arms = [], hoods = [], finials = [], globes = [], shadows = [];
    for (const item of lamps) {
      const [lx, , lz] = item.position;
      const inward = lx < 0 ? 1 : -1;
      bases.push({ p: [lx, SIDEWALK_Y + 0.12, lz] });
      collars.push({ p: [lx, SIDEWALK_Y + 0.29, lz] });
      poles.push({ p: [lx, SIDEWALK_Y + 0.34 + 2.25, lz] });
      necks.push({ p: [lx, SIDEWALK_Y + 4.86, lz] });
      arms.push({ p: [lx + inward * 0.55, SIDEWALK_Y + 5.02, lz] });
      hoods.push({ p: [lx + inward * 1.05, SIDEWALK_Y + 4.94, lz] });
      finials.push({ p: [lx + inward * 1.05, SIDEWALK_Y + 5.1, lz] });
      globes.push({ p: [lx + inward * 1.05, SIDEWALK_Y + 4.78, lz] });
      shadows.push(groundShadow(lx, lz, 0.9, 0.9, SIDEWALK_Y + 0.004));
    }
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.16, 0.2, 0.24, 8), ironMat, bases, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.09, 0.13, 0.1, 8), ironMat, collars);
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.045, 0.075, 4.5, 8), lampPoleMat, poles, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.06, 0.045, 0.12, 8), ironMat, necks);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.1, 0.06, 0.06), ironMat, arms);
    addInstancedMesh(THREE, exteriorGroup, new THREE.ConeGeometry(0.26, 0.2, 10, 1, true), ironMat, hoods);
    addInstancedMesh(THREE, exteriorGroup, new THREE.SphereGeometry(0.035, 8, 6), ironMat, finials);
    addInstancedMesh(THREE, exteriorGroup, new THREE.SphereGeometry(0.15, 10, 8), lampGlobeMat, globes);
    addInstancedMesh(THREE, exteriorGroup, contactShadowGeo, contactShadowMat, shadows);
    instancedPropCount += lamps.length;
  }

  // Pooled warm street-lamp point lights (nearest 4 lamps to player)
  const lampPointLights = [];
  for (let i = 0; i < Math.min(4, lamps.length); i += 1) {
    const pl = new THREE.PointLight(0xffb85f, 0, 20, 1.6);
    scene.add(pl);
    lampPointLights.push(pl);
  }

  if (trees.length > 0) {
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x8a7158,
      map: barkTex.map,
      bumpMap: barkTex.bumpMap,
      bumpScale: 0.04,
      roughnessMap: barkTex.roughnessMap,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.25
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: foliageTex,
      roughness: 0.9,
      metalness: 0,
      flatShading: true,
      envMapIntensity: 0.24
    });
    const mulchMat = new THREE.MeshStandardMaterial({
      color: 0x2a2118,
      bumpMap: asphaltTex.bumpMap,
      bumpScale: 0.05,
      roughness: 0.98,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    const pitBorderMat = new THREE.MeshStandardMaterial({ color: 0x24282a, metalness: 0.55, roughness: 0.55 });

    const trunks = [], flares = [], boughs = [], clusters = [], pits = [], pitBorders = [];
    const up = new THREE.Vector3(0, 1, 0);
    trees.forEach((item, i) => {
      const [tx, , tz] = item.position;
      const th = item.height || 5.8;
      const trunkH = Math.min(3.1, th * 0.5);
      trunks.push({ p: [tx, SIDEWALK_Y + trunkH * 0.5, tz], s: [1, trunkH, 1] });
      flares.push({ p: [tx, SIDEWALK_Y + 0.17, tz] });

      for (let j = 0; j < 3; j += 1) {
        const angle = j * 2.4 + i * 1.3;
        const tilt = 0.55 + hash01(881, i, j) * 0.35;
        const dir = new THREE.Vector3(
          Math.sin(tilt) * Math.cos(angle),
          Math.cos(tilt),
          Math.sin(tilt) * Math.sin(angle)
        ).normalize();
        const length = th * 0.26;
        const start = new THREE.Vector3(tx, SIDEWALK_Y + trunkH * 0.82, tz);
        const mid = start.clone().addScaledVector(dir, length * 0.5);
        const q = new THREE.Quaternion().setFromUnitVectors(up, dir);
        boughs.push({ p: [mid.x, mid.y, mid.z], q: [q.x, q.y, q.z, q.w], s: [1, length, 1] });
      }

      for (let j = 0; j < 9; j += 1) {
        const angle = j * 2.399 + i * 0.7;
        const radial = j === 0 ? 0 : 0.7 + hash01(907, i, j) * 1.1;
        const cy = SIDEWALK_Y + th - 1.15 + (hash01(911, i, j) - 0.5) * 1.5 + (j === 0 ? 0.35 : 0);
        const size = (0.55 + hash01(919, i, j) * 0.5) * (j === 0 ? 1.4 : 1);
        const tone = new THREE.Color(rgbToHex(item.foliage, 0x416438));
        tone.offsetHSL(
          (hash01(929, i, j) - 0.5) * 0.02,
          0,
          0.06 + (cy - (SIDEWALK_Y + th - 1.15)) * 0.08 + (hash01(937, i, j) - 0.5) * 0.05
        );
        clusters.push({
          p: [tx + Math.cos(angle) * radial, cy, tz + Math.sin(angle) * radial],
          r: [hash01(941, i, j) * Math.PI, hash01(947, i, j) * Math.PI, 0],
          s: [size, size * 0.86, size],
          color: tone
        });
      }

      pits.push({ p: [tx, SIDEWALK_Y + 0.004, tz], r: [-Math.PI / 2, 0, 0], s: [1.15, 1.15, 1] });
      for (const [ox, oz, w, d] of [[0, 0.63, 1.32, 0.07], [0, -0.63, 1.32, 0.07], [0.63, 0, 0.07, 1.32], [-0.63, 0, 0.07, 1.32]]) {
        pitBorders.push({ p: [tx + ox, SIDEWALK_Y + 0.02, tz + oz], s: [w, 0.05, d] });
      }
    });

    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.11, 0.17, 1, 8), trunkMat, trunks, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.14, 0.24, 0.34, 8), trunkMat, flares, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.03, 0.055, 1, 6), trunkMat, boughs, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.IcosahedronGeometry(1, 1), canopyMat, clusters, { castShadow: true, receiveShadow: true });
    addInstancedMesh(THREE, exteriorGroup, unitPlaneGeo, mulchMat, pits);
    addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, pitBorderMat, pitBorders);
    instancedPropCount += trees.length;
  }

  if (benches.length > 0) {
    const benchWoodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: woodTex.map,
      bumpMap: woodTex.bumpMap,
      bumpScale: 0.012,
      roughnessMap: woodTex.roughnessMap,
      roughness: 1,
      envMapIntensity: 0.25
    });
    const seatSlats = [], backSlats = [], frames = [], armrests = [], shadows = [];
    for (const item of benches) {
      const [bx, , bz] = item.position;
      const face = item.facing === -1 ? -1 : 1;
      const woodColor = new THREE.Color(mutedRgb(item.color, 0x744e33, { saturation: 0.7, value: 0.9 }));
      for (let s = 0; s < 4; s += 1) {
        seatSlats.push({ p: [bx + face * 0.02 + (s - 1.5) * 0.12, SIDEWALK_Y + 0.44, bz], s: [0.11, 0.05, 1.44], color: woodColor });
      }
      for (let s = 0; s < 3; s += 1) {
        backSlats.push({ p: [bx - face * 0.27, SIDEWALK_Y + 0.6 + s * 0.14, bz], s: [0.05, 0.1, 1.44], color: woodColor });
      }
      for (const side of [-1, 1]) {
        frames.push({ p: [bx + face * 0.05, SIDEWALK_Y + 0.22, bz + side * 0.66], s: [0.5, 0.44, 0.08] });
        armrests.push({ p: [bx + face * 0.05, SIDEWALK_Y + 0.47, bz + side * 0.66], s: [0.5, 0.05, 0.07] });
      }
      shadows.push(groundShadow(bx, bz, 1.0, 1.7, SIDEWALK_Y + 0.004));
    }
    addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, benchWoodMat, seatSlats, { castShadow: true, receiveShadow: true });
    addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, benchWoodMat, backSlats, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, ironMat, frames, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, unitBoxGeo, ironMat, armrests);
    addInstancedMesh(THREE, exteriorGroup, contactShadowGeo, contactShadowMat, shadows);
    instancedPropCount += benches.length;
  }

  if (hydrants.length > 0) {
    const hydMat = new THREE.MeshStandardMaterial({ color: 0x8d221c, roughness: 0.52, metalness: 0.35, envMapIntensity: 0.4 });
    const hydDarkMat = new THREE.MeshStandardMaterial({ color: 0x5c1714, roughness: 0.62, metalness: 0.3 });
    const bases = [], bolts = [], barrels = [], ribs = [], bonnets = [], nuts = [], nozzles = [], caps = [], pumpers = [], shadows = [];
    for (const item of hydrants) {
      const [hx, , hz] = item.position;
      const inward = hx < 0 ? 1 : -1;
      bases.push({ p: [hx, SIDEWALK_Y + 0.035, hz] });
      bolts.push({ p: [hx, SIDEWALK_Y + 0.08, hz], r: [Math.PI / 2, 0, 0] });
      barrels.push({ p: [hx, SIDEWALK_Y + 0.34, hz] });
      for (let k = 0; k < 3; k += 1) ribs.push({ p: [hx, SIDEWALK_Y + 0.2 + k * 0.16, hz], r: [Math.PI / 2, 0, 0] });
      bonnets.push({ p: [hx, SIDEWALK_Y + 0.66, hz] });
      nuts.push({ p: [hx, SIDEWALK_Y + 0.82, hz] });
      for (const side of [-1, 1]) {
        nozzles.push({ p: [hx, SIDEWALK_Y + 0.42, hz + side * 0.15], r: [Math.PI / 2, 0, 0] });
        caps.push({ p: [hx, SIDEWALK_Y + 0.42, hz + side * 0.24], r: [Math.PI / 2, 0, 0] });
      }
      pumpers.push({ p: [hx + inward * 0.15, SIDEWALK_Y + 0.32, hz], r: [0, 0, Math.PI / 2] });
      shadows.push(groundShadow(hx, hz, 0.7, 0.7, SIDEWALK_Y + 0.004));
    }
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.19, 0.21, 0.07, 10), hydMat, bases, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.TorusGeometry(0.17, 0.014, 6, 12), hydDarkMat, bolts);
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.12, 0.145, 0.46, 10), hydMat, barrels, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.TorusGeometry(0.14, 0.012, 5, 12), hydMat, ribs);
    addInstancedMesh(THREE, exteriorGroup, new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), hydMat, bonnets);
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.055, 0.065, 0.07, 5), hydDarkMat, nuts);
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.05, 0.05, 0.14, 8), hydMat, nozzles);
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.065, 0.065, 0.035, 8), hydDarkMat, caps);
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8), hydMat, pumpers);
    addInstancedMesh(THREE, exteriorGroup, contactShadowGeo, contactShadowMat, shadows);
    instancedPropCount += hydrants.length;
  }

  if (mailboxes.length > 0) {
    const mailMat = new THREE.MeshStandardMaterial({ color: 0x27476f, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.5 });
    const mailDark = new THREE.MeshStandardMaterial({ color: 0x172b42, roughness: 0.55, metalness: 0.45 });
    const bodies = [], tops = [], legs = [], slots = [], plates = [], shadows = [];
    for (const item of mailboxes) {
      const [mx, , mz] = item.position;
      bodies.push({ p: [mx, SIDEWALK_Y + 0.63, mz] });
      tops.push({ p: [mx, SIDEWALK_Y + 1.05, mz] });
      for (const sx of [-0.15, 0.15]) {
        for (const sz of [-0.15, 0.15]) legs.push({ p: [mx + sx, SIDEWALK_Y + 0.18, mz + sz] });
      }
      slots.push({ p: [mx, SIDEWALK_Y + 0.95, mz - 0.226] });
      plates.push({ p: [mx, SIDEWALK_Y + 0.8, mz - 0.231] });
      shadows.push(groundShadow(mx, mz, 0.75, 0.75, SIDEWALK_Y + 0.004));
    }
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(0.46, 0.86, 0.44), mailMat, bodies, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.SphereGeometry(0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mailMat, tops);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(0.05, 0.4, 0.05), mailDark, legs);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(0.26, 0.035, 0.012), mailDark, slots);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(0.2, 0.12, 0.014), mailDark, plates);
    addInstancedMesh(THREE, exteriorGroup, contactShadowGeo, contactShadowMat, shadows);
    instancedPropCount += mailboxes.length;
  }

  if (trashes.length > 0) {
    const trashMat = new THREE.MeshStandardMaterial({ color: 0x33413a, roughness: 0.62, metalness: 0.4, envMapIntensity: 0.45 });
    const trashDark = new THREE.MeshStandardMaterial({ color: 0x1f2a24, roughness: 0.7, metalness: 0.35 });
    const bodies = [], ribs = [], rims = [], lids = [], finials = [], shadows = [];
    for (const item of trashes) {
      const [tx, , tz] = item.position;
      bodies.push({ p: [tx, SIDEWALK_Y + 0.39, tz] });
      for (let k = 0; k < 3; k += 1) ribs.push({ p: [tx, SIDEWALK_Y + 0.17 + k * 0.2, tz], r: [Math.PI / 2, 0, 0] });
      rims.push({ p: [tx, SIDEWALK_Y + 0.78, tz], r: [Math.PI / 2, 0, 0] });
      lids.push({ p: [tx, SIDEWALK_Y + 0.78, tz], s: [1, 0.5, 1] });
      finials.push({ p: [tx, SIDEWALK_Y + 0.9, tz] });
      shadows.push(groundShadow(tx, tz, 0.8, 0.8, SIDEWALK_Y + 0.004));
    }
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.29, 0.25, 0.78, 12), trashMat, bodies, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.TorusGeometry(0.285, 0.012, 5, 12), trashDark, ribs);
    addInstancedMesh(THREE, exteriorGroup, new THREE.TorusGeometry(0.3, 0.02, 6, 14), trashDark, rims);
    addInstancedMesh(THREE, exteriorGroup, new THREE.SphereGeometry(0.3, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), trashMat, lids);
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.03, 0.03, 0.08, 8), trashDark, finials);
    addInstancedMesh(THREE, exteriorGroup, contactShadowGeo, contactShadowMat, shadows);
    instancedPropCount += trashes.length;
  }

  if (manholes.length > 0) {
    const manholeMat = new THREE.MeshStandardMaterial({
      map: manholeTex.map,
      bumpMap: manholeTex.bumpMap,
      bumpScale: 0.02,
      roughnessMap: manholeTex.roughnessMap,
      metalness: 0.55,
      roughness: 0.68,
      envMapIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0x1c1e20, metalness: 0.5, roughness: 0.8 });
    const covers = [], collars = [];
    for (const m of manholes) {
      covers.push({ p: [m.position[0], ROAD_Y + 0.008, m.position[1]] });
      collars.push({ p: [m.position[0], ROAD_Y + 0.01, m.position[1]], r: [Math.PI / 2, 0, 0] });
    }
    addInstancedMesh(THREE, exteriorGroup, new THREE.CylinderGeometry(0.4, 0.4, 0.012, 24), manholeMat, covers);
    addInstancedMesh(THREE, exteriorGroup, new THREE.TorusGeometry(0.42, 0.035, 6, 24), collarMat, collars);
    instancedPropCount += manholes.length;
  }

  if (drains.length > 0) {
    const grateMat = new THREE.MeshStandardMaterial({
      map: grateTex.map,
      bumpMap: grateTex.bumpMap,
      bumpScale: 0.02,
      metalness: 0.5,
      roughness: 0.7,
      envMapIntensity: 0.4,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const grates = drains.map(d => ({ p: [d.position[0], ROAD_Y + 0.012, d.position[1]], r: [-Math.PI / 2, 0, 0] }));
    addInstancedMesh(THREE, exteriorGroup, new THREE.PlaneGeometry(0.56, 0.92), grateMat, grates);
    instancedPropCount += drains.length;
  }

  if (parkedCars.length > 0) {
    const pPaintMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.12, roughness: 0.55, envMapIntensity: 0.35 });
    const pGlassMat = new THREE.MeshStandardMaterial({ color: 0x1b252d, metalness: 0.2, roughness: 0.12, envMapIntensity: 0.9 });
    const pChromeMat = new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 0.88, roughness: 0.24, envMapIntensity: 1.0 });
    const pTireMat = new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.94, metalness: 0 });
    const pHeadMat = new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc46a, emissiveIntensity: 0.1, roughness: 0.2 });
    const pTailMat = new THREE.MeshStandardMaterial({ color: 0x6e1712, emissive: 0xd42a1c, emissiveIntensity: 0.12, roughness: 0.24 });
    vehicleLensMaterials.push(pHeadMat, pTailMat);

    const bodies = [], hoods = [], trunks = [], glassBands = [], roofs = [], bumpersF = [], bumpersR = [];
    const wheels = [], hubs = [], heads = [], tails = [], mirrors = [], shadows = [];
    for (const car of parkedCars) {
      const [cx, , cz] = car.position;
      const paint = new THREE.Color(mutedRgb(car.color, 0x3b5868, { saturation: 0.66, value: 0.88 }));
      bodies.push({ p: [cx, 0.63, cz], color: paint });
      hoods.push({ p: [cx, 0.9, cz - 1.35], color: paint });
      trunks.push({ p: [cx, 0.9, cz + 1.5], color: paint });
      glassBands.push({ p: [cx, 1.11, cz + 0.18] });
      roofs.push({ p: [cx, 1.33, cz + 0.18], color: paint });
      bumpersF.push({ p: [cx, 0.4, cz - 2.08] });
      bumpersR.push({ p: [cx, 0.4, cz + 2.08] });
      for (const [wx, wz] of [[-0.96, -1.3], [0.96, -1.3], [-0.96, 1.28], [0.96, 1.28]]) {
        wheels.push({ p: [cx + wx, 0.32, cz + wz] });
        hubs.push({ p: [cx + wx * 1.03, 0.32, cz + wz] });
      }
      for (const sx of [-1, 1]) {
        heads.push({ p: [cx + sx * 0.62, 0.64, cz - 2.06] });
        tails.push({ p: [cx + sx * 0.62, 0.62, cz + 2.06] });
        mirrors.push({ p: [cx + sx * 0.86, 1.0, cz - 0.6] });
      }
      shadows.push(groundShadow(cx, cz, 2.35, 4.5, ROAD_Y + 0.005));
    }

    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.9, 0.58, 4.06), pPaintMat, bodies, { castShadow: true, receiveShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.8, 0.1, 1.2), pPaintMat, hoods);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.8, 0.1, 0.95), pPaintMat, trunks);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.6, 0.42, 1.9), pGlassMat, glassBands);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.48, 0.07, 1.62), pPaintMat, roofs, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.98, 0.12, 0.16), pChromeMat, bumpersF);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(1.98, 0.12, 0.16), pChromeMat, bumpersR);

    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.23, 12);
    hubGeo.rotateZ(Math.PI / 2);
    addInstancedMesh(THREE, exteriorGroup, wheelGeo, pTireMat, wheels, { castShadow: true });
    addInstancedMesh(THREE, exteriorGroup, hubGeo, pChromeMat, hubs);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(0.3, 0.12, 0.05), pHeadMat, heads);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(0.3, 0.11, 0.05), pTailMat, tails);
    addInstancedMesh(THREE, exteriorGroup, new THREE.BoxGeometry(0.08, 0.06, 0.12), pChromeMat, mirrors);
    addInstancedMesh(THREE, exteriorGroup, contactShadowGeo, contactShadowMat, shadows);
    instancedPropCount += parkedCars.length;
  }

  // Newsstand booth: glazed street-facing window, magazine rack, stacked papers.
  for (const ns of newsstands) {
    const nsGroup = new THREE.Group();
    nsGroup.position.set(ns.position[0], streetSurfaceY(ns.position[0]), ns.position[2]);
    const inward = ns.position[0] < 0 ? 1 : -1;
    const nsMat = new THREE.MeshStandardMaterial({ color: 0x2f5348, roughness: 0.68, metalness: 0.08 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.28, 2.1, 1.28), nsMat);
    body.position.y = 1.05;
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.16, 1.56), ironMat);
    roof.position.y = 2.18;
    roof.castShadow = true;
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.05, 1.62), ironMat);
    roofCap.position.y = 2.28;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 1.1), ironMat);
    counter.position.set(inward * 0.72, 1.02, 0);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.02, 0.82), windowMaterials[0]);
    glass.position.set(inward * 0.646, 1.5, 0);
    glass.rotation.y = inward > 0 ? Math.PI / 2 : -Math.PI / 2;
    const rackMat = new THREE.MeshStandardMaterial({ color: 0x1d2b26, roughness: 0.8 });
    const racks = [];
    for (let r = 0; r < 3; r += 1) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.92), rackMat);
      rack.position.set(inward * 0.69, 1.2 - r * 0.16, 0);
      racks.push(rack);
    }
    const paperStack = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.16, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc2, roughness: 0.9 })
    );
    paperStack.position.set(inward * 0.72, 1.1, 0.43);
    const signTex = createSignboardTexture(THREE, disposables, {
      text: "NEWS",
      bgRgb: [36, 58, 50],
      trimRgb: [214, 196, 158],
      width: 256,
      height: 64
    });
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.24, 1.0),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
    );
    sign.position.set(inward * 0.68, 2.0, 0);
    const shadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    shadow.scale.set(1.7, 1.7, 1);
    nsGroup.add(body, roof, roofCap, counter, glass, ...racks, paperStack, sign, shadow);
    exteriorGroup.add(nsGroup);
  }

  // Hero drivable sedan + optional provenance-gated CC0 glTF upgrade hook
  let heroRig = null;
  if (heroCarData) {
    heroRig = createHeroSedanRig(THREE, heroCarData.color, {
      contactShadowMaterial: contactShadowMat,
      contactShadowGeometry: contactShadowGeo
    });
    heroRig.group.position.set(heroCarData.position[0], 0, heroCarData.position[2]);
    heroRig.group.rotation.y = -(heroCarData.yaw || 0);
    exteriorGroup.add(heroRig.group);
    assetLoader.loadOptionalGltf("hero-sedan").then(gltfRoot => {
      if (!gltfRoot || disposed || !heroRig) return;
      heroRig.group.add(gltfRoot);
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
      if (!gltfRoot || disposed) return;
      mesh.add(gltfRoot);
    }).catch(() => {});
  }

  // Residents, patrolling pedestrians, dogs, smoke
  const personShared = {
    geometryCache: new Map(),
    contactShadowMaterial: contactShadowMat,
    contactShadowGeometry: contactShadowGeo,
    faceTexture: faceTex,
    shoeMaterial: new THREE.MeshStandardMaterial({ color: 0x241f1b, roughness: 0.62, metalness: 0.05 })
  };
  const staticPeople = (data.people || []).filter(p => !p.patrol);
  for (const p of staticPeople) {
    const rig = createPersonMesh(THREE, p, disposables, personShared);
    rig.group.position.set(p.position[0], p.position[1] || streetSurfaceY(p.position[0]), p.position[2]);
    rig.group.rotation.y = p.position[0] < 0 ? -Math.PI / 2 : Math.PI / 2;
    exteriorGroup.add(rig.group);
  }

  const patrolObstacles = buildPatrolObstacles(data);
  const patrolPeople = createPatrolStates((data.people || []).filter(p => p.patrol), data);
  const patrolRigs = patrolPeople.map(p => {
    const rig = createPersonMesh(THREE, p, disposables, personShared);
    rig.group.position.set(p.currentX, streetSurfaceY(p.currentX), p.currentZ);
    rig.group.rotation.y = (p.yaw ?? 0) + Math.PI;
    exteriorGroup.add(rig.group);
    return rig;
  });

  for (const animal of data.animals || []) {
    if (animal.type !== "dog") continue;
    const dGroup = new THREE.Group();
    dGroup.position.set(animal.position[0], streetSurfaceY(animal.position[0]), animal.position[2]);
    const coat = new THREE.MeshStandardMaterial({ color: rgbToHex(animal.coat, 0x855b3d), roughness: 0.9 });
    const collar = new THREE.MeshStandardMaterial({ color: rgbToHex(animal.collar, 0x9d342b), roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.62), coat);
    body.position.y = 0.34;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.26), coat);
    head.position.set(0, 0.48, -0.34);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.08), collar);
    band.position.set(0, 0.41, -0.22);
    const paws = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.42), coat);
    paws.position.set(0, 0.1, 0.02);
    const dogShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    dogShadow.rotation.x = -Math.PI / 2;
    dogShadow.position.y = 0.005;
    dogShadow.scale.set(0.7, 0.9, 1);
    dGroup.add(body, head, band, paws, dogShadow);
    exteriorGroup.add(dGroup);
  }

  // Ambient smoke particles
  const smokeEmitters = Array.isArray(data.smokeEmitters) ? data.smokeEmitters : [];
  const smokePoints = [];
  for (const em of smokeEmitters) {
    const count = Math.min(8, em.count || 6);
    for (let i = 0; i < count; i += 1) {
      smokePoints.push({
        origin: em.origin || [0, 1.6, 0],
        phase: (i / count) * Math.PI * 2,
        speed: em.speed || 0.3,
        height: em.height || 1.7
      });
    }
  }
  const smokeGeo = new THREE.BufferGeometry();
  const smokeArr = new Float32Array(Math.max(1, smokePoints.length) * 3);
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokeArr, 3));
  const smokeMat = new THREE.PointsMaterial({
    map: softParticleTex,
    color: 0xc4c0b6,
    size: 0.4,
    transparent: true,
    opacity: 0.08,
    depthWrite: false
  });
  const smokeMesh = new THREE.Points(smokeGeo, smokeMat);
  smokeMesh.visible = smokePoints.length > 0;
  exteriorGroup.add(smokeMesh);

  // Player avatar indicator (visible only in third-person camera mode)
  const playerAvatar = createPersonMesh(THREE, { height: 1.72, shirt: [64, 128, 120], pants: [46, 52, 60] }, disposables, personShared);
  playerAvatar.group.visible = false;
  scene.add(playerAvatar.group);

  // Camera rig state
  const startPos = physics.getPlayerPosition();
  let yaw = typeof initialPose?.yaw === "number" ? initialPose.yaw : (data.spawn?.yaw ?? 0);
  let pitch = typeof initialPose?.pitch === "number" ? initialPose.pitch : 0;
  let cameraMode = "first-person";
  let headlightsOn = true;
  let rigState = createCameraRigState({
    mode: "third-person",
    position: { x: startPos[0], y: startPos[1], z: startPos[2] },
    yaw,
    pitch
  });

  // Clock / lighting state
  let clockPhase = ((data.dayNight?.startPhase ?? 0.2) % 1 + 1) % 1;
  let clockHour = clockHourFromPhase(clockPhase);
  let nightAmount = getNightAmountForHour(clockHour);
  let currentZone = null;
  let simTime = 0;
  let lastReleaseEvent = null;
  let interiorLoadedHomeId = null;

  function syncSharedWorldState() {
    if (!stateRef?.world) return;
    stateRef.world.mode = physics.getMode();
    stateRef.world.activeHome = physics.getActiveHome();
    stateRef.world.clockPhase = clockPhase;
    stateRef.world.clockHour = clockHour;
    stateRef.world.currentDaylight = 1 - nightAmount;
    stateRef.world.currentZone = currentZone;
    stateRef.world.driving = physics.getDrivingState();
    stateRef.world.inspect = physics.getInspectState();
    stateRef.world.newspaper = data.newspaper || null;
    stateRef.world.storefrontSigns = storefrontSigns;
    stateRef.world.storefrontStates = storefrontStates;
    if (domRefs?.timeOfDayLabel) {
      domRefs.timeOfDayLabel.textContent = formatClockDayLabel(clockHour);
    }
  }

  function updateStorefrontAvailability(nowMs) {
    if (nowMs - lastStorefrontUpdate < 15000) return;
    lastStorefrontUpdate = nowMs;
    const refMs = Date.now();
    for (const sign of storefrontSigns) {
      const res = resolveStorefrontAvailability(sign.schedule, refMs);
      if (res.ok) storefrontStates[sign.storefrontId] = res;
    }
  }

  function updateLightingAndSky(dt) {
    const duration = Math.max(30, data.dayNight?.durationSeconds ?? 90);
    clockPhase = (clockPhase + (dt / duration) * (isReducedMotion ? 0.3 : 1)) % 1;
    clockHour = clockHourFromPhase(clockPhase);
    nightAmount = getNightAmountForHour(clockHour);
    const atmo = getBrooklynAtmosphere(nightAmount);

    // Solar arc: elevation from the atmosphere curve, azimuth drifting with the clock.
    const azimuth = Math.cos(clockPhase * Math.PI * 2) * 0.9 - 0.2;
    const elevation = atmo.sunElevation;
    const cosEl = Math.cos(elevation);
    sunDirection.set(Math.sin(azimuth) * cosEl, Math.sin(elevation), -Math.cos(azimuth) * cosEl).normalize();

    if (skyMesh) {
      skyMesh.visible = physics.getMode() === "exterior";
      const u = skyMesh.material.uniforms;
      u.sunPosition.value.copy(sunDirection).multiplyScalar(400);
      u.turbidity.value = atmo.skyUniforms.turbidity;
      u.rayleigh.value = atmo.skyUniforms.rayleigh;
      u.mieCoefficient.value = atmo.skyUniforms.mieCoefficient;
      u.mieDirectionalG.value = atmo.skyUniforms.mieDirectionalG;
      if (u.cloudCoverage) u.cloudCoverage.value = atmo.skyUniforms.cloudCoverage;
      if (u.showSunDisc) u.showSunDisc.value = atmo.skyUniforms.sunDisc;
      if (u.time) u.time.value = isReducedMotion ? 0 : simTime;
    }

    // Directional light stays shadow-stable above the horizon; at night it
    // becomes a cool moon fill from the opposite azimuth.
    const lightElevation = Math.max(0.16, Math.abs(elevation));
    const lightAzimuth = nightAmount > 0.78 ? azimuth + Math.PI : azimuth;
    const cosL = Math.cos(lightElevation);
    sunLight.position
      .set(Math.sin(lightAzimuth) * cosL, Math.sin(lightElevation), -Math.cos(lightAzimuth) * cosL)
      .multiplyScalar(68);
    sunLight.intensity = atmo.sunIntensity;
    sunLight.color.setHex(rgbToHex(atmo.sunColor, 0xfff0d6));

    hemiLight.intensity = atmo.hemiIntensity;
    hemiLight.color.setHex(rgbToHex(atmo.hemiSkyColor, 0xbcd6ee));
    hemiLight.groundColor.setHex(rgbToHex(atmo.hemiGroundColor, 0x6b5a46));

    fogColor.setHex(rgbToHex(atmo.fogColor, 0x7a8a96));
    scene.fog.color.copy(fogColor);
    scene.fog.density = 0.0068 + nightAmount * 0.0038;
    scene.background.copy(fogColor);
    scene.environmentIntensity = atmo.environmentIntensity;
    if (renderer) renderer.toneMappingExposure = atmo.exposure;

    // Stars are strictly night-only so a bright sky can never show specks.
    starMat.opacity = atmo.starOpacity;
    starField.visible = atmo.starOpacity > 0.02 && physics.getMode() === "exterior";

    // Window, lamp, skyline, and vehicle-lens emissive ramps.
    for (const mat of windowMaterials) mat.emissiveIntensity = atmo.windowGlow;
    lampGlobeMat.emissiveIntensity = atmo.lampGlow;
    for (const mat of vehicleLensMaterials) mat.emissiveIntensity = 0.08 + nightAmount * 1.1;
    for (const mat of distanceGlowMaterials) mat.emissiveIntensity = 0.05 + nightAmount * 0.65;
    backdropGlowWarmMat.opacity = nightAmount * 0.55;
    backdropGlowCoolMat.opacity = nightAmount * 0.45;
    if (heroRig) {
      heroRig.headMat.emissiveIntensity = 0.16 + nightAmount * 1.35;
      heroRig.tailMat.emissiveIntensity = 0.2 + nightAmount * 1.05;
    }

    // Smoke stays pale and low-opacity by day so it never reads as a dark speck.
    smokeMat.color.setHex(nightAmount > 0.55 ? 0xd8d2c4 : 0xd8d5cc);
    smokeMat.opacity = 0.05 + nightAmount * 0.22;
    smokeMesh.visible = smokePoints.length > 0;

    // Nearest 4 lamps cast real warm point light at dusk/night
    const pPos = physics.getPlayerPosition();
    const sortedLamps = [...lamps].sort((a, b) =>
      Math.hypot(a.position[0] - pPos[0], a.position[2] - pPos[2]) -
      Math.hypot(b.position[0] - pPos[0], b.position[2] - pPos[2])
    );
    for (let i = 0; i < lampPointLights.length; i += 1) {
      const lamp = sortedLamps[i];
      if (!lamp || physics.getMode() !== "exterior" || nightAmount < 0.18) {
        lampPointLights[i].intensity = 0;
        continue;
      }
      const inward = lamp.position[0] < 0 ? 1 : -1;
      lampPointLights[i].position.set(lamp.position[0] + inward * 1.05, 4.85, lamp.position[2]);
      lampPointLights[i].intensity = atmo.lampGlow * 8;
    }
  }

  function showInteriorForHome(home) {
    if (interiorLoadedHomeId !== home.id) {
      // Protect shared exterior textures (wood planks are reused by benches and
      // crates) from the interior-only disposal pass.
      const sharedSeen = new Set([woodTex.map, woodTex.bumpMap, woodTex.roughnessMap].filter(Boolean));
      disposeObject3D(interiorGroup, { seen: sharedSeen });
      interiorGroup.add(buildInteriorGroup(THREE, home, woodTex, disposables));
      interiorLoadedHomeId = home.id;
    }
    exteriorGroup.visible = false;
    interiorGroup.visible = true;
    actions.recordJournalEntry?.("home", home.id, home.name);
    actions.showInteractionMessage?.(`Welcome inside ${home.name}. Walk back through the front door to return to the street.`);
  }

  function showExterior() {
    interiorGroup.visible = false;
    exteriorGroup.visible = true;
    actions.showInteractionMessage?.("You are back on the street.");
  }

  function updateZoneState() {
    if (!data.zones || physics.getMode() !== "exterior") return;
    const p = physics.getPlayerPosition();
    const res = resolveWorldZone(data.zones, { x: p[0], z: p[2] });
    if (!res.ok) return;
    const prev = currentZone;
    currentZone = res;
    if (prev && (prev.zoneId !== res.zoneId || prev.zoneType !== res.zoneType)) {
      actions.showInteractionMessage?.(describeZoneResolution(res));
    }
  }

  function update(delta, time, rawInput = {}) {
    if (disposed) return;
    if (rawInput?.event === "blur" || rawInput?.event === "pointercancel" || rawInput?.event === "visibilitychange") {
      physics.releaseControls(rawInput.event);
      lastReleaseEvent = rawInput.event;
      syncSharedWorldState();
      return;
    }

    const dt = clamp(Number.isFinite(delta) ? delta : 0.016, 0, 0.05);
    simTime += dt;
    const nowMs = Number.isFinite(time) ? time : simTime * 1000;

    // Look deltas
    const lookX = Number.isFinite(rawInput?.lookX) ? rawInput.lookX : 0;
    const lookY = Number.isFinite(rawInput?.lookY) ? rawInput.lookY : 0;
    const inspectState = physics.getInspectState();
    if (inspectState.active) {
      if (lookX || lookY) {
        physics.rotateInspectProp(-lookY * 0.35, -lookX * 0.35);
      }
    } else if (lookX || lookY) {
      yaw += lookX * 0.0025;
      pitch = clamp(pitch - lookY * 0.0025, -1.35, 1.35);
    }

    // Driving vs walking step
    const drivingState = physics.getDrivingState();
    let eyePos = physics.getPlayerPosition();
    let surfaceY = 0;
    if (drivingState.active) {
      const carRes = physics.stepDriving(dt, {
        throttle: rawInput?.throttle ?? 0,
        steer: rawInput?.steer ?? 0,
        event: rawInput?.event
      });
      if (carRes) {
        yaw += carRes.yawDelta || 0;
        eyePos = carRes.driverSeat;
        if (heroRig) {
          heroRig.group.position.set(carRes.x, 0, carRes.z);
          heroRig.group.rotation.y = -carRes.yaw;
          heroRig.setCockpitView(cameraMode === "first-person");
          heroRig.steeringWheel.visible = cameraMode === "first-person";
          heroRig.steeringWheel.rotation.z = -carRes.steerAngle;
          const wheelSpin = carRes.speed * dt * 2.8;
          for (const w of heroRig.wheels) w.rotation.x -= wheelSpin;
          heroRig.headLightSpot.intensity = headlightsOn ? (0.4 + nightAmount * 22) : 0;
        }
      }
    } else {
      if (heroRig) {
        heroRig.setCockpitView(false);
        heroRig.steeringWheel.visible = false;
        heroRig.headLightSpot.intensity = headlightsOn && nightAmount > 0.25 ? nightAmount * 14 : 0;
      }
      const stepRes = physics.stepPlayer(dt, {
        forward: rawInput?.throttle ?? 0,
        strafe: rawInput?.steer ?? 0,
        sprint: Boolean(rawInput?.sprint),
        yaw,
        patrolPeople: physics.getMode() === "exterior" ? patrolPeople : null,
        nowMs,
        event: rawInput?.event
      });
      if (stepRes) {
        eyePos = stepRes.position;
        surfaceY = stepRes.surfaceY;
        if (stepRes.transition?.kind === "home-enter") {
          yaw = stepRes.transition.pose.yaw;
          pitch = stepRes.transition.pose.pitch;
          showInteriorForHome(stepRes.transition.target);
        } else if (stepRes.transition?.kind === "home-exit") {
          yaw = stepRes.transition.pose.yaw;
          pitch = stepRes.transition.pose.pitch;
          showExterior();
        } else if (stepRes.transition?.kind === "portal") {
          actions.transitionThroughPortal?.(stepRes.transition.target);
        }
      }
    }

    // Camera sync (first-person or third-person chase via camera-rig.js)
    const walkVel = physics.getPlayerVelocity();
    const walkSpeed = Math.hypot(walkVel[0], walkVel[2]);
    const bob = (!isReducedMotion && !drivingState.active && !inspectState.active && walkSpeed > 0.4)
      ? Math.sin(simTime * (walkSpeed > 5 ? 11.5 : 8.2)) * 0.035
      : 0;

    if (cameraMode === "third-person") {
      const targetPos = drivingState.active && heroRig
        ? { x: heroRig.group.position.x, y: 1.35, z: heroRig.group.position.z }
        : { x: eyePos[0], y: PLAYER_EYE_HEIGHT, z: eyePos[2] };
      rigState = setCameraMode(rigState, "third-person");
      rigState.yaw = yaw;
      rigState.pitch = clamp(pitch - 0.14, -0.8, 0.5);
      rigState = stepCameraRig(rigState, { mode: "third-person", look: { x: 0, y: 0 } }, { anchor: targetPos, obstacles: [] }, dt);
      const pose = getCameraPose(rigState, { anchor: targetPos });
      camera.position.set(pose.position.x, Math.max(0.85, pose.position.y), pose.position.z);
      camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
      playerAvatar.group.visible = !drivingState.active;
      playerAvatar.group.position.set(eyePos[0], surfaceY, eyePos[2]);
      playerAvatar.group.rotation.y = -yaw;
    } else {
      playerAvatar.group.visible = false;
      camera.position.set(eyePos[0], eyePos[1] + bob, eyePos[2]);
      const dirX = Math.sin(yaw) * Math.cos(pitch);
      const dirY = Math.sin(pitch);
      const dirZ = -Math.cos(yaw) * Math.cos(pitch);
      camera.lookAt(eyePos[0] + dirX * 10, eyePos[1] + bob + dirY * 10, eyePos[2] + dirZ * 10);
    }

    // Update inspectable props (move in front of camera while inspecting)
    const activeInspect = physics.getInspectState();
    for (const [propId, entry] of inspectPropMeshes.entries()) {
      const { mesh, prop } = entry;
      if (activeInspect.active && activeInspect.propId === propId) {
        const fwdX = Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        mesh.position.set(
          camera.position.x + fwdX * 1.15,
          camera.position.y - 0.18,
          camera.position.z + fwdZ * 1.15
        );
        mesh.rotation.set(activeInspect.pitch, yaw + Math.PI + activeInspect.yaw, 0, "YXZ");
      } else {
        mesh.position.set(prop.home.position.x, prop.home.position.y, prop.home.position.z);
        mesh.rotation.set(0, ((prop.home.rotationY || 0) * Math.PI) / 180, 0);
      }
    }

    // Step patrols & ambient life in exterior mode
    if (physics.getMode() === "exterior") {
      stepPatrolStates(patrolPeople, patrolObstacles, eyePos, dt, clockHour);
      for (let i = 0; i < patrolPeople.length; i += 1) {
        const p = patrolPeople[i];
        const rig = patrolRigs[i];
        rig.group.position.set(p.currentX, streetSurfaceY(p.currentX), p.currentZ);
        rig.group.rotation.y = (p.yaw ?? 0) + Math.PI;
        const walkAmt = p.resting || p.offDuty || isReducedMotion ? 0 : clamp(p.walkIntensity ?? 1, 0, 1);
        const swing = Math.sin(simTime * 5.4 + i) * 0.34 * walkAmt;
        rig.leftLeg.rotation.x = swing;
        rig.rightLeg.rotation.x = -swing;
        rig.leftArm.rotation.x = -swing * 0.7;
        rig.rightArm.rotation.x = swing * 0.7;
      }

      if (smokePoints.length > 0) {
        const speedMul = isReducedMotion ? 0.15 : 1.0;
        const arr = smokeGeo.attributes.position.array;
        for (let i = 0; i < smokePoints.length; i += 1) {
          const sp = smokePoints[i];
          const t = ((simTime * sp.speed * speedMul + sp.phase) % 1);
          arr[i * 3] = sp.origin[0] + Math.sin(simTime + sp.phase) * 0.08 * t;
          arr[i * 3 + 1] = sp.origin[1] + t * sp.height * 0.7;
          arr[i * 3 + 2] = sp.origin[2] + Math.cos(simTime * 0.9 + sp.phase) * 0.08 * t;
        }
        smokeGeo.attributes.position.needsUpdate = true;
      }

      for (let i = 0; i < portalRings.length; i += 1) {
        portalRings[i].material.opacity = isReducedMotion
          ? 0.14
          : 0.1 + Math.sin(simTime * 2.2 + i) * 0.06;
      }
    }

    updateLightingAndSky(dt);
    updateStorefrontAvailability(nowMs);
    updateZoneState();
    syncSharedWorldState();
  }

  function handleKeyAction(code) {
    if (code === "KeyV") {
      cameraMode = cameraMode === "first-person" ? "third-person" : "first-person";
      actions.showInteractionMessage?.(`Camera: ${cameraMode}`);
      return true;
    }
    if (code === "KeyL") {
      headlightsOn = !headlightsOn;
      actions.showInteractionMessage?.(`Headlights: ${headlightsOn ? "ON" : "OFF"}`);
      return true;
    }
    return false;
  }

  function handleEscape() {
    if (physics.getInspectState().active) {
      const prop = physics.endInspectProp();
      actions.showInteractionMessage?.(prop ? `${prop.label} returned to its home anchor.` : "Prop returned.");
      syncSharedWorldState();
      return true;
    }
    if (physics.getDrivingState().active) {
      const res = physics.exitCar();
      if (res?.ok) {
        actions.showInteractionMessage?.("You step back onto the street.");
      } else if (res?.reason) {
        actions.showInteractionMessage?.(res.reason);
      }
      syncSharedWorldState();
      return true;
    }
    return false;
  }

  function getNearbyPrompt() {
    const inspectState = physics.getInspectState();
    if (inspectState.active) {
      const prop = physics.getInspectableProps().find(p => p.propId === inspectState.propId);
      return {
        id: "return-prop",
        label: `PUT BACK ${(prop?.label || "PROP").toUpperCase()}`,
        keyHint: "E",
        onTrigger: () => {
          physics.endInspectProp();
          actions.showInteractionMessage?.(prop ? `${prop.label} returned to its home anchor.` : "Prop returned.");
          syncSharedWorldState();
        }
      };
    }

    if (physics.getDrivingState().active) {
      return {
        id: "exit-car",
        label: "STEP OUT OF THE CAR",
        keyHint: "E",
        onTrigger: () => {
          const res = physics.exitCar();
          if (res?.ok) actions.showInteractionMessage?.("You step back onto the street.");
          else if (res?.reason) actions.showInteractionMessage?.(res.reason);
          syncSharedWorldState();
        }
      };
    }

    if (physics.getMode() !== "exterior") {
      const activeHome = physics.getActiveHome();
      if (activeHome?.mediaFixture) {
        return {
          id: `theater-${activeHome.id}`,
          label: "WATCH THE BIJOU SCREENING",
          keyHint: "E",
          onTrigger: () => actions.openTheaterPanel?.()
        };
      }
      const cabinet = actions.getNearbyArcadeCabinet?.();
      if (cabinet) {
        return {
          id: `arcade-${cabinet.cabinetId}`,
          label: `PLAY ${cabinet.name.toUpperCase()} · ${cabinet.tokenCost} TOKEN`,
          keyHint: "E",
          onTrigger: () => actions.openArcadeCabinet?.(cabinet.cabinetId)
        };
      }
      return null;
    }

    const pos = physics.getPlayerPosition();
    const heroCar = physics.getHeroCar();
    if (heroCar && Math.hypot(pos[0] - heroCar.position[0], pos[2] - heroCar.position[2]) <= 3.4) {
      return {
        id: "enter-car",
        label: "SIT IN THE CAR",
        keyHint: "E",
        onTrigger: () => {
          const entered = physics.enterCar();
          if (entered) {
            yaw = entered.yaw;
            pitch = 0;
            actions.showInteractionMessage?.("You slide into the driver's seat. W/Up accelerates, S/Down brakes, A/D steers, E steps out.");
            syncSharedWorldState();
          }
        }
      };
    }

    for (const prop of physics.getInspectableProps()) {
      const d = Math.hypot(pos[0] - prop.home.position.x, pos[2] - prop.home.position.z);
      if (d <= (prop.inspect.maxDistanceMeters || 2.5)) {
        return {
          id: `inspect-${prop.propId}`,
          label: `INSPECT ${prop.label.toUpperCase()}`,
          keyHint: "E",
          onTrigger: () => {
            const res = physics.beginInspectProp(prop.propId, { x: pos[0], y: pos[1], z: pos[2] });
            if (res.ok) {
              actions.recordJournalEntry?.("prop", prop.propId, res.inspection.accessibility.label, res.inspection.accessibility.description);
              actions.showInteractionMessage?.(`${res.inspection.accessibility.label}: ${res.inspection.accessibility.description}`);
              syncSharedWorldState();
            }
          }
        };
      }
    }

    if (data.newspaper) {
      const [nx, , nz] = data.newspaper.position;
      if (Math.hypot(pos[0] - nx, pos[2] - nz) <= 3.2) {
        return {
          id: "newsstand-read",
          label: "READ THE DAILY BULLETIN",
          keyHint: "E",
          onTrigger: () => actions.openNewspaper?.()
        };
      }
    }

    for (const sign of storefrontSigns) {
      if (Math.hypot(pos[0] - sign.position[0], pos[2] - sign.position[2]) <= 2.4) {
        const status = storefrontStates[sign.storefrontId];
        return {
          id: `storefront-hours-${sign.storefrontId}`,
          label: `${sign.name} · ${(status?.state || "closed").toUpperCase()}`,
          keyHint: "E",
          onTrigger: () => actions.openStorefrontCard?.(sign)
        };
      }
    }

    const candidates = patrolPeople.map(p => ({
      npcId: p.id,
      kind: "patrol",
      resting: Boolean(p.resting),
      position: [p.currentX, p.currentZ]
    }));
    const talk = findNearbyTalkTarget(candidates, { x: pos[0], z: pos[2] });
    if (talk.ok && talk.target) {
      return {
        id: `talk-${talk.target.npcId}`,
        label: "TALK TO A NEIGHBOR",
        keyHint: "E",
        onTrigger: () => {
          const g = getNpcGreeting({
            npcId: talk.target.npcId,
            kind: talk.target.kind,
            resting: talk.target.resting,
            clockPhase
          });
          if (g.ok) actions.showInteractionMessage?.(g.greeting.text);
        }
      };
    }

    return null;
  }

  function triggerPortal(portalId) {
    const portal = normalizedPortals.find(p => p.id === portalId) ?? normalizedPortals[0] ?? null;
    if (!portal) return false;
    actions.transitionThroughPortal?.(portal);
    return true;
  }

  function getTelemetryText() {
    const pos = physics.getPlayerPosition();
    const d = physics.getDrivingState();
    const prefix = d.active ? `CAR ${Math.abs(d.speed).toFixed(1)}m/s · ` : "";
    return `${prefix}PBR · X ${pos[0].toFixed(1)} · Z ${pos[2].toFixed(1)}`;
  }

  function setReducedMotion(next) {
    isReducedMotion = Boolean(next);
  }

  function getDiagnostics() {
    const physStats = physics.getStats();
    return {
      environment: "street",
      renderer: "three-pbr",
      worldId: data.zones?.worldId || data.id,
      legacyWorldId: data.id,
      position: physStats.playerPosition,
      yaw,
      pitch,
      cameraMode,
      reducedMotion: isReducedMotion,
      coarsePointer: isCoarsePointer,
      shadowMapSize: shadowSize,
      hasPmremEnv: Boolean(scene.environment),
      anisotropy,
      environmentIntensity: scene.environmentIntensity,
      toneMappingExposure: renderer?.toneMappingExposure,
      instancedPropCount,
      counts: {
        buildings: (data.buildings || []).length,
        homes: homes.length,
        portals: normalizedPortals.length,
        patrols: patrolPeople.length,
        instancedProps: instancedPropCount,
        physicsBodies: physStats.bodyCount
      },
      physics: physStats,
      lastReleaseEvent,
      portals: normalizedPortals.map(p => ({ id: p.id, targetRef: p.targetRef, realmGate: p.realmGate }))
    };
  }

  // Initial sync frame
  update(0, 0, {});

  return {
    scene,
    camera,
    physics,
    update,
    handleKeyAction,
    handleEscape,
    getNearbyPrompt,
    triggerPortal,
    getTelemetryText,
    setReducedMotion,
    getDiagnostics,
    dispose() {
      if (disposed) return;
      disposed = true;
      physics.dispose();
      assetLoader.dispose();
      if (renderer && previousToneMappingExposure !== null) {
        renderer.toneMappingExposure = previousToneMappingExposure;
      }
      if (envRenderTarget) disposables.push(envRenderTarget);
      disposeSceneResources(scene, disposables);
      inspectPropMeshes.clear();
      storefrontSigns.length = 0;
    }
  };
}
