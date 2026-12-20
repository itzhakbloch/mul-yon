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
import { getNightAmount } from "../night-lighting.js";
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
  createCrosswalkTexture,
  createFoliageClusterTexture,
  createLaneStripeTexture,
  createSignboardTexture,
  createStorefrontWindowTextures,
  createWoodPlankTextures
} from "./brooklyn-pbr.js";
import { createSoftParticleTexture } from "./procedural-pbr.js";

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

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

function createPersonMesh(THREE, person, disposables) {
  const group = new THREE.Group();
  const h = person.height || 1.72;
  const scale = h / 1.72;

  const skinMat = new THREE.MeshStandardMaterial({ color: rgbToHex(person.skin, 0xc89a78), roughness: 0.72, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: rgbToHex(person.hair, 0x3b2c24), roughness: 0.88, metalness: 0.0 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: rgbToHex(person.shirt, 0x5c6e7f), roughness: 0.82, metalness: 0.0 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: rgbToHex(person.pants, 0x323a46), roughness: 0.86, metalness: 0.0 });

  const legGeo = new THREE.BoxGeometry(0.14 * scale, 0.74 * scale, 0.16 * scale);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.09 * scale, 0.37 * scale, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.09 * scale, 0.37 * scale, 0);
  rightLeg.castShadow = true;

  const torsoGeo = new THREE.BoxGeometry(0.38 * scale, 0.54 * scale, 0.22 * scale);
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.set(0, 1.01 * scale, 0);
  torso.castShadow = true;

  const armGeo = new THREE.BoxGeometry(0.1 * scale, 0.5 * scale, 0.11 * scale);
  const leftArm = new THREE.Mesh(armGeo, shirtMat);
  leftArm.position.set(-0.24 * scale, 0.99 * scale, 0);
  leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(armGeo, shirtMat);
  rightArm.position.set(0.24 * scale, 0.99 * scale, 0);
  rightArm.castShadow = true;

  const headGeo = new THREE.SphereGeometry(0.14 * scale, 12, 10);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 1.44 * scale, 0);
  head.castShadow = true;

  const hairGeo = new THREE.SphereGeometry(0.148 * scale, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const hair = new THREE.Mesh(hairGeo, hairMat);
  hair.position.set(0, 1.45 * scale, 0);

  group.add(leftLeg, rightLeg, torso, leftArm, rightArm, head, hair);

  if (person.hat) {
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.9 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.2 * scale, 0.025 * scale, 12), hatMat);
    brim.position.set(0, 1.54 * scale, 0);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * scale, 0.14 * scale, 0.1 * scale, 12), hatMat);
    crown.position.set(0, 1.59 * scale, 0);
    group.add(brim, crown);
    disposables.push(hatMat);
  }
  if (person.bag) {
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.85 });
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.14 * scale, 0.28 * scale, 0.24 * scale), bagMat);
    bag.position.set(0.28 * scale, 0.72 * scale, 0);
    group.add(bag);
    disposables.push(bagMat);
  }

  return { group, leftLeg, rightLeg, leftArm, rightArm, torso };
}

function createHeroSedanRig(THREE, colorRgb) {
  const group = new THREE.Group();
  const bodyColor = rgbToHex(colorRgb, 0x89362b);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    metalness: 0.42,
    roughness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1c2832,
    metalness: 0.15,
    roughness: 0.08,
    transparent: true,
    opacity: 0.72
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d4d8, metalness: 0.88, roughness: 0.22 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.92, metalness: 0.0 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd27a, emissiveIntensity: 0.4, roughness: 0.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x8f1f18, emissive: 0xe62c1e, emissiveIntensity: 0.45, roughness: 0.25 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.62, 4.18), paintMat);
  chassis.position.set(0, 0.56, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.52, 2.05), paintMat);
  cabin.position.set(0, 1.08, 0.18);
  cabin.castShadow = true;

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 0.06), glassMat);
  windshield.position.set(0, 1.07, -0.84);
  windshield.rotation.x = 0.26;

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.4, 0.06), glassMat);
  rearGlass.position.set(0, 1.07, 1.2);
  rearGlass.rotation.x = -0.24;

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.16), chromeMat);
  frontBumper.position.set(0, 0.36, -2.14);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.16), chromeMat);
  rearBumper.position.set(0, 0.36, 2.14);

  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.24, 12);
  hubGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-0.96, -1.32], [0.96, -1.32], [-0.96, 1.28], [0.96, 1.28]]) {
    const wGroup = new THREE.Group();
    wGroup.position.set(wx, 0.32, wz);
    wGroup.add(new THREE.Mesh(wheelGeo, tireMat), new THREE.Mesh(hubGeo, chromeMat));
    wheels.push(wGroup);
    group.add(wGroup);
  }

  for (const hx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.06), headMat);
    hl.position.set(hx, 0.62, -2.1);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.06), tailMat);
    tl.position.set(hx, 0.62, 2.1);
    group.add(hl, tl);
  }

  // First-person cockpit steering wheel
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 18), tireMat);
  steeringWheel.position.set(-0.35, 0.96, -0.58);
  steeringWheel.visible = false;

  const headLightSpot = new THREE.SpotLight(0xffe4ad, 0, 28, Math.PI / 5, 0.45, 1.3);
  headLightSpot.position.set(0, 0.72, -2.1);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0.2, -16);
  headLightSpot.target = spotTarget;

  group.add(chassis, cabin, windshield, rearGlass, frontBumper, rearBumper, steeringWheel, headLightSpot, spotTarget);
  return { group, wheels, steeringWheel, headMat, tailMat, headLightSpot, spotTarget, paintMat };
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

  const fogColor = new THREE.Color(0xcfa57a);
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.0085);
  scene.background = fogColor.clone();

  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 520);
  const physics = createBrooklynPhysicsWorld({ CANNON, worldData: data, initialPose });
  const assetLoader = createAssetLoader({
    THREE,
    renderer,
    GLTFLoader,
    HDRLoader
  });

  // Procedural Sky & golden-hour PMREM environment
  const sunDirection = new THREE.Vector3(0.45, 0.26, -0.85).normalize();
  let envRenderTarget = null;
  const proceduralEnv = assetLoader.buildProceduralSkyEnvironment({
    Sky,
    sunDirection,
    turbidity: 6.5,
    rayleigh: 2.35,
    mieCoefficient: 0.006,
    mieDirectionalG: 0.84
  });
  if (proceduralEnv) {
    scene.environment = proceduralEnv.envMap;
    envRenderTarget = proceduralEnv.renderTarget;
  }

  // Full sky dome
  let skyMesh = null;
  if (Sky) {
    skyMesh = new Sky();
    skyMesh.scale.setScalar(420);
    const u = skyMesh.material.uniforms;
    u.turbidity.value = 6.5;
    u.rayleigh.value = 2.35;
    u.mieCoefficient.value = 0.006;
    u.mieDirectionalG.value = 0.84;
    u.sunPosition.value.copy(sunDirection).multiplyScalar(400);
    scene.add(skyMesh);
  }

  // Non-blocking optional provenance-gated HDR override (no 404 when PROVENANCE.json is empty)
  let disposed = false;
  assetLoader.loadOptionalHdrEnvironment("brooklyn-golden-hour").then(hdr => {
    if (!hdr || disposed) return;
    scene.environment = hdr.envMap;
  }).catch(() => {});

  // Lighting: directional golden-hour sun with soft shadows + hemisphere fill
  const sunLight = new THREE.DirectionalLight(0xffcf94, 2.75);
  sunLight.position.set(28, 22, -46);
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

  const hemiLight = new THREE.HemisphereLight(0xbcd3ec, 0x5d4939, 0.92);
  scene.add(hemiLight);

  // Night starfield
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
  const starMat = new THREE.PointsMaterial({ color: 0xffeacc, size: 1.4, sizeAttenuation: true, transparent: true, opacity: 0 });
  const starField = new THREE.Points(starGeo, starMat);
  scene.add(starField);

  // Shared PBR textures
  const brickTex = createBrooklynBrickTextures(THREE, disposables);
  const asphaltTex = createBrooklynAsphaltTextures(THREE, disposables);
  const sidewalkTex = createBrooklynSidewalkTextures(THREE, disposables);
  const windowTex = createStorefrontWindowTextures(THREE, disposables);
  const woodTex = createWoodPlankTextures(THREE, disposables);
  const foliageTex = createFoliageClusterTexture(THREE, disposables);
  const laneTex = createLaneStripeTexture(THREE, disposables);
  const crosswalkTex = createCrosswalkTexture(THREE, disposables);
  const softParticleTex = createSoftParticleTexture(THREE, disposables);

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

  // Asphalt street, lane markings, crosswalk, sidewalks, curbs
  const street = data.street || { width: 11, length: 96, centerZ: -18, sidewalkWidth: 1, crosswalkAt: 13 };
  const roadHalf = street.width * 0.5;
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: asphaltTex.map,
    bumpMap: asphaltTex.bumpMap,
    bumpScale: 0.03,
    roughnessMap: asphaltTex.roughnessMap,
    roughness: 0.92,
    metalness: 0.04
  });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(street.width, street.length), roadMat);
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0.02, street.centerZ);
  road.receiveShadow = true;
  exteriorGroup.add(road);

  const laneMat = new THREE.MeshStandardMaterial({
    map: laneTex,
    transparent: true,
    roughness: 0.78,
    depthWrite: false
  });
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.65, street.length), laneMat);
  lane.rotation.x = -Math.PI / 2;
  lane.position.set(0, 0.032, street.centerZ);
  lane.receiveShadow = true;
  exteriorGroup.add(lane);

  const crosswalkMat = new THREE.MeshStandardMaterial({
    map: crosswalkTex,
    transparent: true,
    roughness: 0.82,
    depthWrite: false
  });
  const crosswalk = new THREE.Mesh(new THREE.PlaneGeometry(street.width, 2.4), crosswalkMat);
  crosswalk.rotation.x = -Math.PI / 2;
  crosswalk.position.set(0, 0.035, street.crosswalkAt ?? 13);
  exteriorGroup.add(crosswalk);

  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xd9d2c4,
    map: sidewalkTex.map,
    bumpMap: sidewalkTex.bumpMap,
    bumpScale: 0.02,
    roughnessMap: sidewalkTex.roughnessMap,
    roughness: 0.88
  });
  const curbMat = new THREE.MeshStandardMaterial({ color: rgbToHex(street.curb, 0xad9e8f), roughness: 0.84 });
  const swOuter = Math.max(street.sidewalkWidth || 1, 1.35);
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
  }

  // Shared window material so emissive ramps up smoothly at golden hour & night
  const windowMat = new THREE.MeshPhysicalMaterial({
    color: 0xffe6b8,
    map: windowTex.map,
    emissive: 0xffb84f,
    emissiveMap: windowTex.emissiveMap,
    emissiveIntensity: 0.28,
    roughnessMap: windowTex.roughnessMap,
    roughness: 0.45,
    metalness: 0.25,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12
  });

  const homes = Array.isArray(data.homes) ? data.homes : [];
  const streetIdentity = data.streetIdentity || {};
  const awningTex = createAwningStripeTexture(THREE, disposables, streetIdentity.awningAccent || [151, 59, 43]);
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.86, side: THREE.DoubleSide });
  const storefrontSigns = [];
  const storefrontStates = {};
  const storefrontHoursList = Array.isArray(data.storefrontHours?.storefronts) ? data.storefrontHours.storefronts : [];
  let lastStorefrontUpdate = -Infinity;

  // Buildings with PBR brick, cornices, window bays, awnings, signboards, and doorways
  for (const building of data.buildings || []) {
    const [cx, cz] = building.position;
    const [bw, bh, bd] = building.size;
    const dir = building.side === "left" ? 1 : -1;
    const faceX = cx + dir * (bw * 0.5);

    const bBrickMat = new THREE.MeshStandardMaterial({
      color: rgbToHex(building.brick, 0x824738),
      map: brickTex.map,
      bumpMap: brickTex.bumpMap,
      bumpScale: 0.055,
      roughnessMap: brickTex.roughnessMap,
      roughness: 0.88,
      metalness: 0.02
    });
    const bTrimMat = new THREE.MeshStandardMaterial({
      color: rgbToHex(building.trim, 0xcab086),
      roughness: 0.74
    });

    const mass = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bBrickMat);
    mass.position.set(cx, bh * 0.5, cz);
    mass.castShadow = true;
    mass.receiveShadow = true;
    exteriorGroup.add(mass);

    // Cornice & belt course trim
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.36, 0.42, bd + 0.24), bTrimMat);
    cornice.position.set(cx, bh + 0.14, cz);
    cornice.castShadow = true;
    exteriorGroup.add(cornice);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, bd + 0.08), bTrimMat);
    belt.position.set(faceX + dir * 0.06, 3.65, cz);
    exteriorGroup.add(belt);

    // Upper-story window bays
    const floors = Math.max(2, building.floors || 3);
    const cols = 3;
    const winGeo = new THREE.PlaneGeometry(1.15, 1.52);
    for (let f = 1; f < floors; f += 1) {
      const wy = 4.65 + (f - 1) * ((bh - 5.2) / Math.max(1, floors - 1));
      for (let c = 0; c < cols; c += 1) {
        const wz = cz - bd * 0.3 + c * (bd * 0.3);
        const wMesh = new THREE.Mesh(winGeo, windowMat);
        wMesh.position.set(faceX + dir * 0.035, wy, wz);
        wMesh.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        exteriorGroup.add(wMesh);

        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 1.28), bTrimMat);
        sill.position.set(faceX + dir * 0.06, wy - 0.8, wz);
        exteriorGroup.add(sill);
      }
    }

    // Storefront ground floor sign + awning + display glass
    const signBg = building.signColor || streetIdentity.awningAccent || [47, 77, 74];
    const home = homes.find(h => h.buildingId === building.id);
    if (building.type !== "brownstone") {
      const signTex = createSignboardTexture(THREE, disposables, {
        text: building.name,
        subtext: home ? "WALK IN" : "",
        bgRgb: signBg,
        trimRgb: building.trim || [212, 184, 134]
      });
      const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, metalness: 0.12 });
      const signMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, bd * 0.68), signMat);
      signMesh.position.set(faceX + dir * 0.12, 3.22, cz);
      exteriorGroup.add(signMesh);

      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, bd * 0.72), awningMat);
      awning.position.set(faceX + dir * 0.56, 2.7, cz);
      awning.rotation.z = dir > 0 ? -0.34 : 0.34;
      awning.castShadow = true;
      exteriorGroup.add(awning);

      // Display glass window
      const disp = new THREE.Mesh(new THREE.PlaneGeometry(bd * 0.46, 1.85), windowMat);
      disp.position.set(faceX + dir * 0.04, 1.4, cz - bd * 0.12);
      disp.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      exteriorGroup.add(disp);
    }

    if (home) {
      const doorMat = new THREE.MeshStandardMaterial({
        color: 0x2a1b12,
        emissive: 0x805122,
        emissiveIntensity: 0.35,
        roughness: 0.55
      });
      const doorway = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.45, home.doorwayWidth || 1.45), doorMat);
      doorway.position.set(faceX + dir * 0.02, 1.24, home.doorCenterZ);
      exteriorGroup.add(doorway);

      const stoop = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, (home.doorwayWidth || 1.45) + 0.5), bTrimMat);
      stoop.position.set(faceX + dir * 0.38, 0.11, home.doorCenterZ);
      stoop.receiveShadow = true;
      exteriorGroup.add(stoop);
    }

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

  if (data.backdrop) {
    const backdrop = getStreetBackdropElements(data.backdrop, {
      movementBounds: data.movementBounds,
      floorSize: data.floor?.size ?? 80,
      street,
      spawn: data.spawn?.position
    });
    if (backdrop.ok) {
      for (const el of backdrop.elements) {
        if (!Array.isArray(el.size) || !Array.isArray(el.position)) continue;
        const isGlow = el.type === "marker-lamp" || el.type === "window-speck" || el.type === "horizon-glow";
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(el.size[0], el.size[1], el.size[2]),
          new THREE.MeshStandardMaterial({
            color: rgbToHex(el.color, 0x3b3f44),
            emissive: isGlow ? rgbToHex(el.color, 0xffc670) : 0x000000,
            emissiveIntensity: isGlow ? 0.65 : 0,
            roughness: 0.88
          })
        );
        m.position.set(el.position[0], el.position[1] + el.size[1] * 0.5, el.position[2]);
        exteriorGroup.add(m);
      }
    }
  }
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

  // ---- Instanced street props (lamps, trees, benches, hydrants, mailboxes, trash, manholes, drains, parked cars) ----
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

  const instDummy = new THREE.Object3D();
  let instancedPropCount = 0;

  const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3032, metalness: 0.72, roughness: 0.42 });
  const lampGlobeMat = new THREE.MeshStandardMaterial({ color: 0xffebb8, emissive: 0xffb958, emissiveIntensity: 0.45, roughness: 0.25 });

  if (lamps.length > 0) {
    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.12, 5.2, 8), ironMat, lamps.length);
    const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.08, 0.08), ironMat, lamps.length);
    const globeInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 10, 8), lampGlobeMat, lamps.length);
    poleInst.castShadow = true;
    lamps.forEach((item, i) => {
      const [lx, , lz] = item.position;
      const inward = lx < 0 ? 1 : -1;
      instDummy.position.set(lx, 2.6, lz);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      poleInst.setMatrixAt(i, instDummy.matrix);

      instDummy.position.set(lx + inward * 0.55, 5.12, lz);
      instDummy.updateMatrix();
      armInst.setMatrixAt(i, instDummy.matrix);

      instDummy.position.set(lx + inward * 1.05, 4.95, lz);
      instDummy.updateMatrix();
      globeInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(poleInst, armInst, globeInst);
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
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x523b28, map: woodTex.map, roughness: 0.94 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: foliageTex, roughness: 0.88 });
    const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 3.0, 8), trunkMat, trees.length);
    const canopyInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.75, 1), canopyMat, trees.length);
    trunkInst.castShadow = true;
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;
    trees.forEach((item, i) => {
      const [tx, , tz] = item.position;
      const th = item.height || 5.8;
      instDummy.position.set(tx, 1.5, tz);
      instDummy.rotation.set(0, i * 1.1, 0);
      instDummy.scale.set(1, th / 5.8, 1);
      instDummy.updateMatrix();
      trunkInst.setMatrixAt(i, instDummy.matrix);

      instDummy.position.set(tx, th - 1.35, tz);
      instDummy.scale.set(1.05, 0.92, 1.05);
      instDummy.updateMatrix();
      canopyInst.setMatrixAt(i, instDummy.matrix);
      canopyInst.setColorAt(i, rgbColor(THREE, item.foliage, 0x416438));
    });
    exteriorGroup.add(trunkInst, canopyInst);
    instancedPropCount += trees.length;
  }

  if (benches.length > 0) {
    const slatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTex.map, roughness: 0.8 });
    const seatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.54, 0.08, 1.44), slatMat, benches.length);
    const backInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.48, 1.44), slatMat, benches.length);
    const legInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.44, 1.36), ironMat, benches.length);
    seatInst.castShadow = true;
    benches.forEach((item, i) => {
      const [bx, , bz] = item.position;
      const face = item.facing === -1 ? -1 : 1;
      instDummy.position.set(bx, 0.48, bz);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      seatInst.setMatrixAt(i, instDummy.matrix);
      seatInst.setColorAt(i, rgbColor(THREE, item.color, 0x744e33));

      instDummy.position.set(bx - face * 0.24, 0.78, bz);
      instDummy.updateMatrix();
      backInst.setMatrixAt(i, instDummy.matrix);
      backInst.setColorAt(i, rgbColor(THREE, item.color, 0x744e33));

      instDummy.position.set(bx, 0.24, bz);
      instDummy.updateMatrix();
      legInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(seatInst, backInst, legInst);
    instancedPropCount += benches.length;
  }

  if (hydrants.length > 0) {
    const hydMat = new THREE.MeshStandardMaterial({ color: 0xb1362b, roughness: 0.48, metalness: 0.35 });
    const hydInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.16, 0.82, 10), hydMat, hydrants.length);
    hydInst.castShadow = true;
    hydrants.forEach((item, i) => {
      instDummy.position.set(item.position[0], 0.41, item.position[2]);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      hydInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(hydInst);
    instancedPropCount += hydrants.length;
  }

  if (mailboxes.length > 0) {
    const mailMat = new THREE.MeshStandardMaterial({ color: 0x264c7d, roughness: 0.42, metalness: 0.55 });
    const mailInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 1.15, 0.48), mailMat, mailboxes.length);
    mailInst.castShadow = true;
    mailboxes.forEach((item, i) => {
      instDummy.position.set(item.position[0], 0.58, item.position[2]);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      mailInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(mailInst);
    instancedPropCount += mailboxes.length;
  }

  if (trashes.length > 0) {
    const trashMat = new THREE.MeshStandardMaterial({ color: 0x3b483d, roughness: 0.65, metalness: 0.45 });
    const trashInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.24, 0.88, 10), trashMat, trashes.length);
    trashInst.castShadow = true;
    trashes.forEach((item, i) => {
      instDummy.position.set(item.position[0], 0.44, item.position[2]);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      trashInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(trashInst);
    instancedPropCount += trashes.length;
  }

  if (manholes.length > 0) {
    const mhInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 14), ironMat, manholes.length);
    manholes.forEach((m, i) => {
      instDummy.position.set(m.position[0], 0.032, m.position[1]);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      mhInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(mhInst);
    instancedPropCount += manholes.length;
  }

  if (drains.length > 0) {
    const drInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.56, 0.03, 0.92), ironMat, drains.length);
    drains.forEach((d, i) => {
      instDummy.position.set(d.position[0], 0.032, d.position[1]);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      drInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(drInst);
    instancedPropCount += drains.length;
  }

  if (parkedCars.length > 0) {
    const pBodyMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.38, roughness: 0.32, clearcoat: 0.72 });
    const pCabMat = new THREE.MeshStandardMaterial({ color: 0x202b33, roughness: 0.16, metalness: 0.4 });
    const pBodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.92, 0.62, 4.1), pBodyMat, parkedCars.length);
    const pCabInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.62, 0.5, 2.0), pCabMat, parkedCars.length);
    pBodyInst.castShadow = true;
    pBodyInst.receiveShadow = true;
    parkedCars.forEach((car, i) => {
      const [cx, , cz] = car.position;
      instDummy.position.set(cx, 0.54, cz);
      instDummy.rotation.set(0, 0, 0);
      instDummy.scale.set(1, 1, 1);
      instDummy.updateMatrix();
      pBodyInst.setMatrixAt(i, instDummy.matrix);
      pBodyInst.setColorAt(i, rgbColor(THREE, car.color, 0x3b5868));

      instDummy.position.set(cx, 1.06, cz + 0.15);
      instDummy.updateMatrix();
      pCabInst.setMatrixAt(i, instDummy.matrix);
    });
    exteriorGroup.add(pBodyInst, pCabInst);
    instancedPropCount += parkedCars.length;
  }

  // Newsstand hero booth
  for (const ns of newsstands) {
    const nsGroup = new THREE.Group();
    nsGroup.position.set(ns.position[0], 0, ns.position[2]);
    const nsMat = new THREE.MeshStandardMaterial({ color: 0x2f5348, roughness: 0.72 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.28, 2.1, 1.28), nsMat);
    body.position.y = 1.05;
    body.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.18, 1.52), ironMat);
    roof.position.y = 2.18;
    const paperStack = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.2, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc2, roughness: 0.9 })
    );
    paperStack.position.set(0, 0.92, 0.58);
    nsGroup.add(body, roof, paperStack);
    exteriorGroup.add(nsGroup);
  }

  // Hero drivable sedan + optional provenance-gated CC0 glTF upgrade hook
  let heroRig = null;
  if (heroCarData) {
    heroRig = createHeroSedanRig(THREE, heroCarData.color);
    heroRig.group.position.set(heroCarData.position[0], 0, heroCarData.position[2]);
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
  const staticPeople = (data.people || []).filter(p => !p.patrol);
  for (const p of staticPeople) {
    const rig = createPersonMesh(THREE, p, disposables);
    rig.group.position.set(p.position[0], p.position[1] || 0, p.position[2]);
    rig.group.rotation.y = p.position[0] < 0 ? Math.PI / 2 : -Math.PI / 2;
    exteriorGroup.add(rig.group);
  }

  const patrolObstacles = buildPatrolObstacles(data);
  const patrolPeople = createPatrolStates((data.people || []).filter(p => p.patrol), data);
  const patrolRigs = patrolPeople.map(p => {
    const rig = createPersonMesh(THREE, p, disposables);
    rig.group.position.set(p.currentX, 0.18, p.currentZ);
    exteriorGroup.add(rig.group);
    return rig;
  });

  for (const animal of data.animals || []) {
    if (animal.type !== "dog") continue;
    const dGroup = new THREE.Group();
    dGroup.position.set(animal.position[0], 0.18, animal.position[2]);
    const coat = new THREE.MeshStandardMaterial({ color: rgbToHex(animal.coat, 0x855b3d), roughness: 0.9 });
    const collar = new THREE.MeshStandardMaterial({ color: rgbToHex(animal.collar, 0x9d342b), roughness: 0.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.62), coat);
    body.position.y = 0.34;
    body.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.26), coat);
    head.position.set(0, 0.48, -0.34);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.08), collar);
    band.position.set(0, 0.41, -0.22);
    dGroup.add(body, head, band);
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
    color: 0xd0cec4,
    size: 0.42,
    transparent: true,
    opacity: 0.28,
    depthWrite: false
  });
  const smokeMesh = new THREE.Points(smokeGeo, smokeMat);
  smokeMesh.visible = smokePoints.length > 0;
  exteriorGroup.add(smokeMesh);

  // Player avatar indicator (visible only in third-person camera mode)
  const playerAvatar = createPersonMesh(THREE, { height: 1.72, shirt: [64, 128, 120], pants: [46, 52, 60] }, disposables);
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
  let nightAmount = getNightAmount(clockPhase);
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
    nightAmount = getNightAmount(clockPhase);

    // Golden-hour skewed solar arc so Brooklyn looks warm and dimensional
    const sunAngle = (clockPhase - 0.08) * Math.PI * 2;
    const elev = Math.sin(sunAngle) * 0.62 + 0.14;
    const az = Math.cos(sunAngle) * 0.85;
    sunDirection.set(0.42, clamp(elev, 0.06, 0.92), -az - 0.25).normalize();

    sunLight.position.copy(sunDirection).multiplyScalar(68);
    const dayFactor = 1 - nightAmount;
    sunLight.intensity = 0.25 + dayFactor * 2.65;
    sunLight.color.setRGB(
      1.0,
      0.72 + dayFactor * 0.18,
      0.48 + dayFactor * 0.34
    );

    hemiLight.intensity = 0.38 + dayFactor * 0.58;
    const skyR = 0.07 + dayFactor * 0.64;
    const skyG = 0.09 + dayFactor * 0.56;
    const skyB = 0.18 + dayFactor * 0.5;
    fogColor.setRGB(skyR, skyG, skyB);
    scene.fog.color.copy(fogColor);
    scene.fog.density = 0.0068 + nightAmount * 0.0035;
    scene.background.copy(fogColor);

    if (skyMesh) {
      skyMesh.visible = physics.getMode() === "exterior";
      skyMesh.material.uniforms.sunPosition.value.copy(sunDirection).multiplyScalar(400);
      skyMesh.material.uniforms.turbidity.value = 5.5 + nightAmount * 6;
    }

    starMat.opacity = clamp((nightAmount - 0.35) * 1.4, 0, 0.92);
    starField.visible = starMat.opacity > 0.02 && physics.getMode() === "exterior";

    // Window & lamp emissive ramp smoothly from day into golden hour / night
    windowMat.emissiveIntensity = 0.18 + nightAmount * 0.95;
    lampGlobeMat.emissiveIntensity = 0.25 + nightAmount * 2.2;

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
      lampPointLights[i].position.set(lamp.position[0] + inward * 1.05, 4.75, lamp.position[2]);
      lampPointLights[i].intensity = nightAmount * 24;
    }
  }

  function showInteriorForHome(home) {
    if (interiorLoadedHomeId !== home.id) {
      disposeObject3D(interiorGroup);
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
      yaw -= lookX * 0.0025;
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
          heroRig.group.rotation.y = carRes.yaw;
          heroRig.steeringWheel.visible = cameraMode === "first-person";
          heroRig.steeringWheel.rotation.z = -carRes.steerAngle;
          const wheelSpin = carRes.speed * dt * 2.8;
          for (const w of heroRig.wheels) w.rotation.x -= wheelSpin;
          heroRig.headLightSpot.intensity = headlightsOn ? (0.4 + nightAmount * 22) : 0;
        }
      }
    } else {
      if (heroRig) {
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
      playerAvatar.group.rotation.y = yaw;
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
        rig.group.position.set(p.currentX, p.resting ? 0.08 : 0.18, p.currentZ);
        rig.group.rotation.y = p.yaw ?? 0;
        const swing = p.resting || isReducedMotion ? 0 : Math.sin(simTime * 5.4 + i) * 0.34;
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
      if (envRenderTarget) disposables.push(envRenderTarget);
      disposeSceneResources(scene, disposables);
      inspectPropMeshes.clear();
      storefrontSigns.length = 0;
    }
  };
}
