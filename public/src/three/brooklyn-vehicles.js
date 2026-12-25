// Brooklyn vehicles: the hero drivable sedan rig (with first-person cockpit
// view) and the instanced parked cars along the avenue.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { addInstancedMesh, groundShadow, mergeStaticGeometries, mutedRgb } from "./brooklyn-common.js";
import {
  CAR_VARIANTS,
  buildSpokedWheel,
  createContouredBodyGeometry,
  createContouredGreenhouseGeometry,
  createContouredRoofGeometry,
  createSharedWheelGeometries
} from "./brooklyn-car-geometry.js";

export const AMBIENT_TRAFFIC = Object.freeze({
  intervalSeconds: 52,
  firstPassSeconds: 0.8,
  // First car spawns this far ahead of the player and drives toward them, so a
  // moving car crosses the view within ~3-5 seconds of entering the street.
  firstPassLeadZ: 26,
  cruiseSpeed: 7,
  slowSpeed: 2.4,
  stopSpeed: 0,
  laneOffset: 2.0,
  slowAheadZ: 10,
  // Narrow yield cone: only a body actually in (or beside) the lane stops traffic,
  // so walking down the middle of the street can never freeze the first car.
  slowLaneX: 1.3,
  stopAheadZ: 3.6
});

const AMBIENT_VARIANTS = CAR_VARIANTS;

export function getAmbientLaneX(direction) {
  return direction < 0 ? -AMBIENT_TRAFFIC.laneOffset : AMBIENT_TRAFFIC.laneOffset;
}

/** Fresh deterministic traffic runner state (first pass arrives quickly). */
export function createAmbientTrafficState() {
  return {
    elapsed: 0,
    nextPassAt: AMBIENT_TRAFFIC.firstPassSeconds,
    active: false,
    direction: -1,
    variantIndex: -1,
    z: 0,
    speed: 0,
    passCount: 0
  };
}

/**
 * Advance the ambient traffic runner. Mutates and returns the same state object
 * (zero per-frame allocation). One car passes roughly every 120 seconds,
 * alternating direction and rotating car variants; reduced motion holds it.
 */
export function stepAmbientTraffic(state, dt, {
  reducedMotion = false,
  playerPosition = null,
  crossingGuard = null,
  signalState = null,
  bounds = null
} = {}) {
  if (!state || typeof state !== "object" || !Number.isFinite(state.elapsed)) return createAmbientTrafficState();
  const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
  if (reducedMotion) {
    state.speed = 0;
    return state;
  }
  state.elapsed += delta;
  const minZ = Number.isFinite(bounds?.minZ) ? bounds.minZ : -44;
  const maxZ = Number.isFinite(bounds?.maxZ) ? bounds.maxZ : 26;

  if (!state.active && state.elapsed >= state.nextPassAt) {
    state.active = true;
    state.passCount += 1;
    // Odd passes drive +Z toward a player facing down the avenue (spawn yaw 0),
    // even passes alternate back in the opposite lane.
    state.direction = state.passCount % 2 === 1 ? 1 : -1;
    state.variantIndex = (state.variantIndex + 1) % AMBIENT_VARIANTS.length;
    if (state.passCount === 1) {
      const anchorZ = Array.isArray(playerPosition) ? playerPosition[2] : maxZ - 4;
      state.z = Math.max(minZ - 8, Math.min(maxZ + 8, anchorZ - AMBIENT_TRAFFIC.firstPassLeadZ));
    } else {
      state.z = state.direction < 0 ? maxZ + 8 : minZ - 8;
    }
    state.speed = AMBIENT_TRAFFIC.cruiseSpeed;
  }
  if (!state.active) return state;

  let targetSpeed = AMBIENT_TRAFFIC.cruiseSpeed;
  if (Array.isArray(playerPosition)) {
    const laneX = getAmbientLaneX(state.direction);
    const ahead = (playerPosition[2] - state.z) * state.direction;
    if (Math.abs(playerPosition[0] - laneX) <= AMBIENT_TRAFFIC.slowLaneX && ahead > 0.5 && ahead < AMBIENT_TRAFFIC.slowAheadZ) {
      targetSpeed = ahead < AMBIENT_TRAFFIC.stopAheadZ ? AMBIENT_TRAFFIC.stopSpeed : AMBIENT_TRAFFIC.slowSpeed;
    }
  }
  // Yield to the elder (or anyone) in the crosswalk / lane ahead.
  if (Array.isArray(crossingGuard)) {
    const laneX = getAmbientLaneX(state.direction);
    const ahead = (crossingGuard[2] - state.z) * state.direction;
    if (Math.abs(crossingGuard[0] - laneX) <= 3.4 && ahead > 2 && ahead < AMBIENT_TRAFFIC.slowAheadZ + 6) {
      targetSpeed = Math.min(targetSpeed, ahead < 8 ? AMBIENT_TRAFFIC.stopSpeed : AMBIENT_TRAFFIC.slowSpeed);
    }
  }
  // Obey crosswalk traffic signal (red/amber) at the stop line ahead.
  if (signalState && (signalState.phase === "red" || signalState.phase === "amber")) {
    const stopZ = Number.isFinite(signalState.crosswalkZ) ? signalState.crosswalkZ : 13.0;
    const ahead = (stopZ - state.z) * state.direction;
    if (ahead > 2.2 && ahead < AMBIENT_TRAFFIC.slowAheadZ + 3) {
      targetSpeed = Math.min(targetSpeed, ahead < 6.2 ? AMBIENT_TRAFFIC.stopSpeed : AMBIENT_TRAFFIC.slowSpeed);
    }
  }
  const blend = Math.min(1, delta * 2.5);
  state.speed += (targetSpeed - state.speed) * blend;
  state.z += state.direction * state.speed * delta;

  const beyond = state.direction < 0 ? state.z < minZ - 8 : state.z > maxZ + 8;
  if (beyond) {
    state.active = false;
    state.speed = 0;
    state.nextPassAt = state.elapsed + AMBIENT_TRAFFIC.intervalSeconds;
  }
  return state;
}

function mergeBoxList(THREE, defs, mat, trackOwned, { bakeColor = false, name = "" } = {}) {
  const geo = trackOwned(mergeStaticGeometries(THREE, defs.map(([w, h, d, p, r, c]) => ({
    geometry: new THREE.BoxGeometry(w, h, d), position: p, rotation: r, color: c
  })), { bakeColor, includeUv: false, disposeSources: true }));
  const mesh = new THREE.Mesh(geo, mat);
  if (name) mesh.name = name;
  return mesh;
}

function createAmbientCarRig(THREE, variant, shared = {}, trackOwned = x => x) {
  const group = new THREE.Group();
  group.name = `ambient-car-${variant.id}`;
  const paintMat = trackOwned(new THREE.MeshStandardMaterial({
    color: mutedRgb([(variant.color >> 16) & 255, (variant.color >> 8) & 255, variant.color & 255], variant.color, { saturation: 0.72, value: 0.9 }),
    metalness: 0.22, roughness: 0.44, envMapIntensity: 0.5
  }));
  const sm = shared.ambientMaterials || {};
  const glassMat = sm.glassMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0x16222d, metalness: 0.25, roughness: 0.14, envMapIntensity: 0.85 }));
  const chromeMat = sm.chromeMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.9, roughness: 0.22 }));
  const rimMat = sm.rimMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0x90969a, metalness: 0.85, roughness: 0.28 }));
  const tireMat = sm.tireMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.94 }));
  const darkMat = sm.darkMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.7 }));
  const headMat = sm.headMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc46a, emissiveIntensity: 0.2, roughness: 0.2 }));
  const blinkerMat = sm.blinkerMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0xf09b32, emissive: 0xd97a16, emissiveIntensity: 0.18, roughness: 0.28 }));
  const tailMat = sm.tailMat || trackOwned(new THREE.MeshStandardMaterial({ color: 0x6e1712, emissive: 0xd42a1c, emissiveIntensity: 0.2, roughness: 0.24 }));

  const sedanGeos = variant.id === "sedan" ? shared.sedanGeos : null;
  const bodyMesh = new THREE.Mesh(trackOwned(sedanGeos?.bodyGeo || createContouredBodyGeometry(THREE, variant.id)), paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.name = `ambient-body-${variant.id}`;
  const glassMesh = new THREE.Mesh(trackOwned(sedanGeos?.glassGeo || createContouredGreenhouseGeometry(THREE, variant.id)), glassMat);
  const roofMesh = new THREE.Mesh(trackOwned(sedanGeos?.roofGeo || createContouredRoofGeometry(THREE, variant.id)), paintMat);
  roofMesh.castShadow = true;
  group.add(bodyMesh, glassMesh, roofMesh);

  const halfB = variant.bumperZ;
  const w = variant.width;
  const addMerged = (defs, mat) => group.add(mergeBoxList(THREE, defs, mat, trackOwned));
  addMerged([[w + 0.06, 0.11, 0.16, [0, 0.39, -halfB]], [w + 0.06, 0.11, 0.16, [0, 0.39, halfB]]], chromeMat);
  addMerged([[w + 0.08, 0.04, 0.17, [0, 0.39, -halfB - 0.01]], [w + 0.08, 0.04, 0.17, [0, 0.39, halfB + 0.01]], [w - 0.34, 0.14, 0.06, [0, 0.59, -halfB + 0.04]]], darkMat);
  addMerged([[w - 0.28, 0.1, 0.05, [0, 0.62, halfB - 0.03]]], tailMat);
  addMerged([[0.3, 0.12, 0.04, [-w * 0.32, 0.61, -halfB + 0.04]], [0.3, 0.12, 0.04, [w * 0.32, 0.61, -halfB + 0.04]]], headMat);
  addMerged([[0.11, 0.09, 0.045, [-w * 0.44, 0.61, -halfB + 0.05]], [0.11, 0.09, 0.045, [w * 0.44, 0.61, -halfB + 0.05]]], blinkerMat);
  addMerged([[0.09, 0.055, 0.12, [-w * 0.47, 0.96, -0.58]], [0.09, 0.055, 0.12, [w * 0.47, 0.96, -0.58]]], paintMat);

  const wheelGeos = shared.ambientWheelGeos || createSharedWheelGeometries(THREE, 0.3, 0.2);
  if (!shared.ambientWheelGeos) for (const geo of Object.values(wheelGeos)) trackOwned(geo);
  const wheelZ = variant.id === "coupe" ? 1.08 : variant.id === "wagon" ? 1.38 : 1.3;
  const wheelX = w * 0.49;
  const wheels = [[-wheelX, -wheelZ], [wheelX, -wheelZ], [-wheelX, wheelZ], [wheelX, wheelZ]].map(([wx, wz]) => {
    const wheel = buildSpokedWheel(THREE, { tireMat, rimMat, chromeMat, ...wheelGeos });
    wheel.position.set(wx, 0.3, wz);
    group.add(wheel);
    return wheel;
  });
  if (shared.contactShadowMaterial && shared.contactShadowGeometry) {
    const shadow = new THREE.Mesh(shared.contactShadowGeometry, shared.contactShadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    shadow.scale.set(w + 0.45, variant.length + 0.35, 1);
    group.add(shadow);
  }
  return { group, wheels, headMat, tailMat };
}

function createHeroSedanRig(THREE, colorRgb, shared = {}, trackOwned = x => x) {
  const group = new THREE.Group();
  const paintMat = trackOwned(new THREE.MeshStandardMaterial({ color: mutedRgb(colorRgb, 0x7d3a30, { saturation: 0.85, value: 0.82 }), metalness: 0.12, roughness: 0.55, envMapIntensity: 0.3 }));
  const glassMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x101820, metalness: 0.05, roughness: 0.22, transparent: true, opacity: 0.88, envMapIntensity: 0.3 }));
  const paneGlassMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x101820, metalness: 0.05, roughness: 0.22, transparent: true, opacity: 0.88, envMapIntensity: 0.3 }));
  const chromeMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0xc9cdd0, metalness: 0.9, roughness: 0.2, envMapIntensity: 1.1 }));
  const rimMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x8f9498, metalness: 0.85, roughness: 0.3, envMapIntensity: 0.9 }));
  const tireMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.94, metalness: 0 }));
  const headMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0xfff2cc, emissive: 0xffd27a, emissiveIntensity: 0.35, roughness: 0.16, metalness: 0.1 }));
  const tailMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x7e1a15, emissive: 0xe62c1e, emissiveIntensity: 0.4, roughness: 0.22 }));
  const extTrimMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0.08 }));
  const addMerged = (defs, mat, opts) => {
    const mesh = mergeBoxList(THREE, defs, mat, trackOwned, opts);
    group.add(mesh);
    return mesh;
  };
  const sedanGeos = shared.sedanGeos;
  const bodyMesh = new THREE.Mesh(trackOwned(sedanGeos?.bodyGeo || createContouredBodyGeometry(THREE, "sedan")), paintMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.name = "hero-sedan-body";
  const glassCore = new THREE.Mesh(trackOwned(sedanGeos?.glassGeo || createContouredGreenhouseGeometry(THREE, "sedan")), glassMat);
  glassCore.name = "hero-sedan-glass-core";
  const roofMesh = new THREE.Mesh(trackOwned(sedanGeos?.roofGeo || createContouredRoofGeometry(THREE, "sedan")), paintMat);
  roofMesh.castShadow = true;
  group.add(bodyMesh, glassCore, roofMesh);

  const pillarDefs = [-1, 1].flatMap(sx => [
    [0.05, 0.48, 0.06, [sx * 0.77, 1.09, -0.64], [0.58, 0, 0]],
    [0.05, 0.44, 0.055, [sx * 0.77, 1.09, 0.08]],
    [0.05, 0.46, 0.07, [sx * 0.77, 1.09, 0.98], [-0.52, 0, 0]]
  ]);
  const cockpitHiddenMeshes = [
    glassCore, roofMesh, addMerged(pillarDefs, paintMat),
    addMerged([[1.38, 0.46, 0.03, [0, 1.1, -0.68], [0.58, 0, 0]], [1.36, 0.44, 0.03, [0, 1.1, 1.0], [-0.52, 0, 0]]], paneGlassMat, { name: "hero-sedan-windshield" })
  ];
  const exhaustGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8);
  exhaustGeo.rotateX(Math.PI / 2);
  const chromeParts = [
    [1.94, 0.03, 3.7, [0, 0.87, 0.04]], [2.0, 0.13, 0.18, [0, 0.4, -2.12]], [2.0, 0.13, 0.18, [0, 0.4, 2.12]],
    ...[0, 1, 2, 3, 4].map(i => [1.0, 0.018, 0.06, [0, 0.56 + i * 0.04, -2.12]]),
    ...[-1, 1].flatMap(sx => [
      [0.02, 0.045, 3.3, [sx * 0.946, 0.64, 0]], [0.09, 0.03, 0.02, [sx * 0.955, 0.82, -0.24]],
      [0.09, 0.03, 0.02, [sx * 0.955, 0.82, 0.6]], [0.04, 0.04, 0.1, [sx * 0.84, 0.95, -0.64]],
      [0.36, 0.17, 0.05, [sx * 0.66, 0.66, -2.09]], [0.34, 0.15, 0.05, [sx * 0.66, 0.62, 2.09]]
    ])
  ];
  group.add(new THREE.Mesh(trackOwned(mergeStaticGeometries(THREE, [
    ...chromeParts.map(([w, h, d, p]) => ({ geometry: new THREE.BoxGeometry(w, h, d), position: p })),
    { geometry: exhaustGeo, position: [0.55, 0.28, 2.12] }
  ], { includeUv: false, disposeSources: true })), chromeMat));

  const trimDefs = [
    [1.9, 0.12, 3.62, [0, 0.34, 0], null, 0x17191b], [2.02, 0.05, 0.19, [0, 0.4, -2.13], null, 0x17191b],
    [2.02, 0.05, 0.19, [0, 0.4, 2.13], null, 0x17191b], [1.05, 0.2, 0.05, [0, 0.64, -2.1], null, 0x17191b],
    [1.3, 0.12, 0.5, [0, 0.95, -0.1], null, 0x2a2420], [0.5, 0.16, 0.5, [0.35, 0.86, 0.15], null, 0x2a2420],
    [0.5, 0.16, 0.5, [-0.35, 0.86, 0.15], null, 0x2a2420], [0.5, 0.14, 0.02, [0, 0.34, -2.22], null, 0xd8d2bc],
    [0.5, 0.14, 0.02, [0, 0.34, 2.22], null, 0xd8d2bc],
    ...[-1, 1].flatMap(sx => [[0.015, 0.48, 0.02, [sx * 0.946, 0.62, -0.45], null, 0x17191b], [0.015, 0.44, 0.02, [sx * 0.946, 0.6, 0.46], null, 0x17191b]])
  ];
  addMerged(trimDefs, extTrimMat, { bakeColor: true });
  addMerged([[-0.88, 0.97, -0.62], [0.88, 0.97, -0.62]].map(p => [0.11, 0.065, 0.14, p]), paintMat);
  addMerged([[-0.66, 0.66, -2.115], [0.66, 0.66, -2.115]].map(p => [0.3, 0.13, 0.04, p]), headMat);
  addMerged([[-0.66, 0.62, 2.115], [0.66, 0.62, 2.115]].map(p => [0.3, 0.12, 0.04, p]), tailMat);

  // First-person cockpit furniture (hidden in exterior views).
  const cockpitFurniture = new THREE.Group();
  cockpitFurniture.name = "hero-cockpit-furniture";
  cockpitFurniture.visible = false;
  group.add(cockpitFurniture);
  const cabinPart = (name, w, h, d, p, r, color) => {
    const marker = new THREE.Object3D();
    marker.name = name;
    cockpitFurniture.add(marker);
    return [w, h, d, p, r, color];
  };
  const cabinDefs = [
    ...[-1, 1].flatMap(sx => {
      const seatZ = sx < 0 ? 0.48 : 0.06;
      return [
        cabinPart(sx < 0 ? "hero-seat-driver-back" : "hero-seat-passenger-back", 0.44, 0.42, 0.12, [sx * 0.35, 0.96, seatZ], [-0.12, 0, 0], 0x5a4232),
        cabinPart(sx < 0 ? "hero-headrest-driver" : "hero-headrest-passenger", 0.26, 0.13, 0.1, [sx * 0.35, 1.16, seatZ + 0.06], null, 0x5a4232),
        [0.02, 0.02, 0.02, [sx * 0.35, 1.08, seatZ + 0.06], null, 0xc9cdd0],
        [0.46, 0.1, 0.44, [sx * 0.35, 0.72, seatZ - 0.24], null, 0x5a4232],
        [0.03, 0.28, 1.3, [sx * 0.9, 0.76, 0.55], null, 0x3d2c22],
        [0.04, 0.05, 0.24, [sx * 0.88, 0.86, 0.2], null, 0xc9cdd0]
      ];
    }),
    cabinPart("hero-seat-rear-bench", 1.34, 0.13, 0.42, [0, 0.72, 1.06], null, 0x5a4232),
    [1.34, 0.3, 0.12, [0, 0.84, 1.24], [-0.1, 0, 0], 0x5a4232],
    ...[-0.44, 0, 0.44].map(sx => cabinPart("hero-headrest-rear", 0.24, 0.12, 0.1, [sx, 1.02, 1.29], null, 0x5a4232)),
    cabinPart("hero-parcel-shelf", 1.5, 0.04, 0.3, [0, 0.9, 1.58], null, 0x241f1b),
    cabinPart("hero-dashboard", 1.58, 0.16, 0.3, [0, 0.86, -0.62], null, 0x2a2420),
    [1.46, 0.035, 0.22, [0, 0.95, -0.58], null, 0x3d2c22],
    [0.4, 0.13, 0.07, [-0.35, 0.98, -0.68], null, 0x3d2c22],
    ...[-0.45, -0.25].map(gx => cabinPart("hero-gauge", 0.09, 0.09, 0.02, [gx, 0.99, -0.72], null, 0x17191b)),
    [0.22, 0.18, 0.5, [0, 0.68, 0.28], null, 0x3d2c22],
    [0.1, 0.04, 0.14, [0, 0.79, 0.42], null, 0xc9cdd0]
  ];
  cockpitFurniture.add(mergeBoxList(THREE, cabinDefs, extTrimMat, trackOwned, { bakeColor: true }));

  const wheelGeos = createSharedWheelGeometries(THREE, 0.32, 0.22);
  for (const geo of Object.values(wheelGeos)) trackOwned(geo);
  const wheels = [[-0.95, -1.32], [0.95, -1.32], [-0.95, 1.28], [0.95, 1.28]].map(([wx, wz]) => {
    const wGroup = buildSpokedWheel(THREE, { tireMat, rimMat, chromeMat, ...wheelGeos });
    wGroup.position.set(wx, 0.32, wz);
    group.add(wGroup);
    return wGroup;
  });

  // First-person cockpit steering wheel (merged single draw call).
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.35, 0.98, -0.55);
  steeringWheel.rotation.x = 0.25;
  steeringWheel.add(new THREE.Mesh(trackOwned(mergeStaticGeometries(THREE, [
    { geometry: new THREE.TorusGeometry(0.17, 0.022, 8, 18), color: 0x17191b },
    { geometry: new THREE.CylinderGeometry(0.042, 0.042, 0.028, 10), rotation: [Math.PI / 2, 0, 0], color: 0x17191b },
    { geometry: new THREE.BoxGeometry(0.31, 0.024, 0.02), color: 0x17191b },
    { geometry: new THREE.BoxGeometry(0.022, 0.03, 0.028), position: [0, 0.17, 0], color: 0xc9cdd0 }
  ], { bakeColor: true, includeUv: false, disposeSources: true })), extTrimMat));
  steeringWheel.visible = false;

  function setCockpitView(inFirstPerson) {
    for (const mesh of cockpitHiddenMeshes) {
      mesh.visible = !inFirstPerson;
    }
    cockpitFurniture.visible = inFirstPerson;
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
    cockpitFurniture,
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

export function buildVehicles({
  THREE,
  parent,
  data,
  contactShadowMaterial,
  contactShadowGeometry,
  includeAmbient = true,
  localParkedCarSlots = [],
  disposables = null
}) {
  const ownedDisposables = new Set();
  const sharedExclusions = new Set([contactShadowMaterial, contactShadowGeometry].filter(Boolean));
  const trackedObjects = [];
  const trackOwned = resource => {
    if (!resource || sharedExclusions.has(resource) || ownedDisposables.has(resource)) return resource;
    ownedDisposables.add(resource);
    if (Array.isArray(disposables)) disposables.push(resource);
    return resource;
  };

  const heroCarData = (data.cars || []).find(c => c.drivable === true) || null;
  const parkedCars = (data.cars || []).filter(c => c !== heroCarData);
  const sedanGeos = (heroCarData || parkedCars.length > 0 || includeAmbient)
    ? {
        bodyGeo: trackOwned(createContouredBodyGeometry(THREE, "sedan")),
        glassGeo: trackOwned(createContouredGreenhouseGeometry(THREE, "sedan")),
        roofGeo: trackOwned(createContouredRoofGeometry(THREE, "sedan"))
      }
    : null;

  // Hero drivable sedan
  let heroRig = null;
  if (heroCarData) {
    heroRig = createHeroSedanRig(THREE, heroCarData.color, {
      contactShadowMaterial,
      contactShadowGeometry,
      sedanGeos
    }, trackOwned);
    heroRig.group.position.set(heroCarData.position[0], 0, heroCarData.position[2]);
    heroRig.group.rotation.y = -(heroCarData.yaw || 0);
    parent.add(heroRig.group);
    trackedObjects.push(heroRig.group);
  }

  const lensMaterials = [];
  const parkedLensMaterials = [];
  const parkedParts = parkedCars.map(() => []);
  const addParkedInstancedMesh = (geometry, material, transforms, options = {}, partsPerCar = 1) => {
    trackOwned(geometry);
    trackOwned(material);
    const mesh = addInstancedMesh(THREE, parent, geometry, material, transforms, options);
    if (!mesh) return;
    trackedObjects.push(mesh);
    for (let carIndex = 0; carIndex < parkedParts.length; carIndex += 1) {
      for (let partIndex = 0; partIndex < partsPerCar; partIndex += 1) {
        parkedParts[carIndex].push({ mesh, instanceIndex: carIndex * partsPerCar + partIndex });
      }
    }
  };
  let instancedPropCount = 0;

  if (parkedCars.length > 0) {
    const pPaintMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.2, roughness: 0.46, envMapIntensity: 0.48 }));
    const pGlassMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x16222d, metalness: 0.25, roughness: 0.14, envMapIntensity: 0.9 }));
    const pChromeMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 0.88, roughness: 0.24, envMapIntensity: 1.0 }));
    const pTireMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.94, metalness: 0 }));
    const pHeadMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc46a, emissiveIntensity: 0.03, roughness: 0.2 }));
    const pTailMat = trackOwned(new THREE.MeshStandardMaterial({ color: 0x6e1712, emissive: 0xd42a1c, emissiveIntensity: 0.04, roughness: 0.24 }));
    // Parked cars keep dim glass lenses: only moving traffic and the hero car
    // light up at night.
    parkedLensMaterials.push(pHeadMat, pTailMat);

    const bodies = [], glassBands = [], roofs = [], carRoots = [];
    const wheels = [], hubs = [], heads = [], tails = [], shadows = [];
    for (const car of parkedCars) {
      const [cx, , cz] = car.position;
      const paint = new THREE.Color(mutedRgb(car.color, 0x3b5868, { saturation: 0.68, value: 0.88 }));
      bodies.push({ p: [cx, 0, cz], color: paint });
      glassBands.push({ p: [cx, 0, cz] });
      roofs.push({ p: [cx, 0, cz], color: paint });
      carRoots.push({ p: [cx, 0, cz] });
      for (const [wx, wz] of [[-0.95, -1.3], [0.95, -1.3], [-0.95, 1.28], [0.95, 1.28]]) {
        wheels.push({ p: [cx + wx, 0.31, cz + wz] });
        hubs.push({ p: [cx + wx * 1.03, 0.31, cz + wz] });
      }
      for (const sx of [-1, 1]) {
        heads.push({ p: [cx + sx * 0.62, 0.61, cz - 2.06] });
        tails.push({ p: [cx + sx * 0.62, 0.6, cz + 2.06] });
      }
      shadows.push(groundShadow(cx, cz, 2.35, 4.5, 0.025));
    }

    const pBodyGeo = sedanGeos.bodyGeo;
    const pGlassGeo = sedanGeos.glassGeo;
    const pRoofGeo = sedanGeos.roofGeo;
    addParkedInstancedMesh(pBodyGeo, pPaintMat, bodies, { castShadow: true, receiveShadow: true });
    addParkedInstancedMesh(pGlassGeo, pGlassMat, glassBands);
    addParkedInstancedMesh(pRoofGeo, pPaintMat, roofs, { castShadow: true });
    const parkedChromeGeo = mergeStaticGeometries(THREE, [
      { geometry: new THREE.BoxGeometry(1.94, 0.11, 0.16), position: [0, 0.39, -2.1] },
      { geometry: new THREE.BoxGeometry(1.94, 0.11, 0.16), position: [0, 0.39, 2.1] },
      { geometry: new THREE.BoxGeometry(0.08, 0.06, 0.12), position: [-0.86, 0.96, -0.6] },
      { geometry: new THREE.BoxGeometry(0.08, 0.06, 0.12), position: [0.86, 0.96, -0.6] }
    ], { includeUv: false, disposeSources: true });
    addParkedInstancedMesh(parkedChromeGeo, pChromeMat, carRoots);

    const wheelGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.22, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.235, 12);
    hubGeo.rotateZ(Math.PI / 2);
    addParkedInstancedMesh(wheelGeo, pTireMat, wheels, { castShadow: true }, 4);
    addParkedInstancedMesh(hubGeo, pChromeMat, hubs, {}, 4);
    addParkedInstancedMesh(new THREE.BoxGeometry(0.3, 0.12, 0.05), pHeadMat, heads, {}, 2);
    addParkedInstancedMesh(new THREE.BoxGeometry(0.34, 0.1, 0.05), pTailMat, tails, {}, 2);
    addParkedInstancedMesh(contactShadowGeometry, contactShadowMaterial, shadows);
    instancedPropCount += parkedCars.length;
  }

  const ambientState = createAmbientTrafficState();
  const ambientShared = includeAmbient
    ? {
        contactShadowMaterial,
        contactShadowGeometry,
        sedanGeos,
        ambientMaterials: {
          glassMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0x16222d, metalness: 0.25, roughness: 0.14, envMapIntensity: 0.85 })),
          chromeMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0xc4c8cc, metalness: 0.9, roughness: 0.22 })),
          rimMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0x90969a, metalness: 0.85, roughness: 0.28 })),
          tireMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.94 })),
          darkMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.7 })),
          headMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffc46a, emissiveIntensity: 0.2, roughness: 0.2 })),
          blinkerMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0xf09b32, emissive: 0xd97a16, emissiveIntensity: 0.18, roughness: 0.28 })),
          tailMat: trackOwned(new THREE.MeshStandardMaterial({ color: 0x6e1712, emissive: 0xd42a1c, emissiveIntensity: 0.2, roughness: 0.24 }))
        },
        ambientWheelGeos: createSharedWheelGeometries(THREE, 0.3, 0.2)
      }
    : null;
  if (ambientShared) {
    for (const geo of Object.values(ambientShared.ambientWheelGeos)) trackOwned(geo);
  }
  const ambientPool = includeAmbient
    ? AMBIENT_VARIANTS.map(variant => createAmbientCarRig(THREE, variant, ambientShared, trackOwned))
    : [];
  for (const rig of ambientPool) {
    rig.group.visible = false;
    parent.add(rig.group);
    trackedObjects.push(rig.group);
    if (!lensMaterials.includes(rig.headMat)) lensMaterials.push(rig.headMat);
    if (!lensMaterials.includes(rig.tailMat)) lensMaterials.push(rig.tailMat);
  }
  const ambientBounds = data.movementBounds || null;
  const hiddenParkedSlots = new Set();
  let vehiclesDisposed = false;

  function dispose() {
    if (vehiclesDisposed) return 0;
    vehiclesDisposed = true;
    for (const obj of trackedObjects) {
      parent?.remove?.(obj);
      if (obj?.isInstancedMesh && typeof obj.dispose === "function") obj.dispose();
    }
    trackedObjects.length = 0;
    let count = 0;
    for (const resource of ownedDisposables) {
      if (sharedExclusions.has(resource)) continue;
      if (typeof resource.dispose === "function") {
        resource.dispose();
        count += 1;
      }
    }
    ownedDisposables.clear();
    return count;
  }

  function hideParkedCarSlot(slotIndex) {
    const parts = parkedParts[slotIndex];
    if (!parts || hiddenParkedSlots.has(slotIndex)) return false;
    const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const part of parts) {
      part.mesh.setMatrixAt(part.instanceIndex, hiddenMatrix);
      part.mesh.instanceMatrix.needsUpdate = true;
    }
    hiddenParkedSlots.add(slotIndex);
    return true;
  }

  function updateAmbient(dt, { reducedMotion = false, playerPosition = null, crossingGuard = null, signalState = null } = {}) {
    if (!includeAmbient) return;
    stepAmbientTraffic(ambientState, dt, { reducedMotion, playerPosition, crossingGuard, signalState, bounds: ambientBounds });
    for (let i = 0; i < ambientPool.length; i += 1) {
      const rig = ambientPool[i];
      const active = ambientState.active && ambientState.variantIndex === i;
      rig.group.visible = active;
      if (!active) continue;
      rig.group.position.set(getAmbientLaneX(ambientState.direction), 0, ambientState.z);
      rig.group.rotation.y = ambientState.direction < 0 ? 0 : Math.PI;
      const spin = ambientState.speed * dt * 2.6;
      for (const wheel of rig.wheels) wheel.rotation.x -= spin;
    }
  }

  return {
    heroRig,
    parkedCarSlots: localParkedCarSlots
      .filter(slotIndex => Number.isInteger(slotIndex) && parkedCars[slotIndex])
      .map(slotIndex => ({
        slotIndex,
        position: parkedCars[slotIndex].position,
        yaw: -(parkedCars[slotIndex].yaw || 0)
      })),
    hideParkedCarSlot,
    instancedPropCount,
    ambientState,
    parkedLensMaterials,
    ambientLensMaterials: lensMaterials,
    updateAmbient,
    dispose,
    setAtmosphere(atmo) {
      // Moving ambient traffic: lenses ON at night.
      for (const mat of lensMaterials) mat.emissiveIntensity = 0.08 + atmo.nightAmount * 1.1;
      // Parked cars: dim glass only, never a glow beam.
      for (const mat of parkedLensMaterials) mat.emissiveIntensity = 0.02 + atmo.nightAmount * 0.04;
      if (!heroRig) return;
      heroRig.headMat.emissiveIntensity = 0.16 + atmo.nightAmount * 1.35;
      heroRig.tailMat.emissiveIntensity = 0.2 + atmo.nightAmount * 1.05;
    }
  };
}

export function syncHeroDriving(heroRig, carRes, { dt, cameraMode, headlightsOn, nightAmount }) {
  if (!heroRig) return;
  heroRig.group.position.set(carRes.x, 0, carRes.z);
  heroRig.group.rotation.y = -carRes.yaw;
  heroRig.setCockpitView(cameraMode === "first-person");
  heroRig.steeringWheel.visible = cameraMode === "first-person";
  heroRig.steeringWheel.rotation.z = -carRes.steerAngle;
  const wheelSpin = carRes.speed * dt * 2.8;
  for (const w of heroRig.wheels) w.rotation.x -= wheelSpin;
  heroRig.headLightSpot.intensity = headlightsOn ? (0.4 + nightAmount * 22) : 0;
}

export function syncHeroWalking(heroRig, { headlightsOn, nightAmount }) {
  if (!heroRig) return;
  heroRig.setCockpitView(false);
  heroRig.steeringWheel.visible = false;
  heroRig.headLightSpot.intensity = headlightsOn && nightAmount > 0.25 ? nightAmount * 14 : 0;
}
