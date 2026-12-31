import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import * as THREE from "../../../../vendor/three/build/three.module.js";
import * as CANNON from "../../../../vendor/cannon-es/cannon-es.js";
import { parseGlbMetrics } from "../../../../../tools/check-asset-budget.mjs";
import {
  BROOKLYN_GLB_PEDESTRIAN_IDS,
  PEDESTRIAN_STEER_DEFAULTS,
  selectWalkClip,
  configureGlbMaterialAlpha,
  normalizeBoneName,
  sampleGroundingOffset,
  prepareGlbPrototype,
  refreshGlbPrototypeClips,
  instantiateGlbPedestrian,
  disposeGlbPedestrian,
  computeGlbPedestrianMoved,
  createGlbPedestrianPlacer,
  collectSidewalkObstacles,
  createGlbPedestrianSteerer,
  stepGlbPedestrianSteerer
} from "../src/scene/brooklyn-glb-pedestrian.js";
import { SMOKER_CYCLE_SECONDS } from "../src/scene/brooklyn-actors.js";
import {
  BENCH_MODEL_RAW_SEAT_TOP_Y,
  BENCH_MODEL_SCALE,
  BROOKLYN_GLB_CAST_SPECS,
  BROOKLYN_GLB_SKIP_PROCEDURAL_IDS,
  attachGlbCharacterLife,
  computeBenchSeatSurfaceY,
  computeBlinkAmount,
  computeClerkClipPhase,
  computeSmokerClipState,
  computeSmokerFacialOffsets,
  createOldManCrossingState,
  stepOldManCrossingState
} from "../src/scene/brooklyn-cast-glb.js";
import { buildActors } from "../src/scene/brooklyn-actors.js";
import { buildStreetProps, computeTreePitLayout } from "../src/scene/brooklyn-street-props.js";
import { createBrooklynSceneAdapter } from "../src/scene/brooklyn-scene-adapter.js";
import { createBrooklynRuntime } from "../src/scene/brooklyn-runtime.js";
import { createBrooklynAnimationLibrary } from "../src/scene/brooklyn-animation-library.js";

const ROOT = process.cwd();
const MODELS_DIR = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters");
const ANIM_GLB = path.join(MODELS_DIR, "animations.glb");
const ATLANTIC_AVE = path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const GREENPOINT = path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");

const V11_CHARACTER_FILES = [
  "baby_stroller.glb",
  "clerk_pharmacy.glb",
  "elder_guard.glb",
  "girl_kid.glb",
  "man_smoker.glb",
  "man_suit.glb",
  "man_worker.glb",
  "old_man_walker.glb",
  "woman_casual.glb"
];

let gltfLoaderPromise = null;
async function getGltfLoader() {
  if (!gltfLoaderPromise) {
    const threeUrl = pathToFileURL(path.join(ROOT, "public/vendor/three/build/three.module.js")).href;
    const hook = `export async function resolve(spec, ctx, next) { if (spec === "three") return { url: ${JSON.stringify(threeUrl)}, shortCircuit: true }; return next(spec, ctx); }`;
    register(`data:text/javascript,${encodeURIComponent(hook)}`);
    gltfLoaderPromise = import("../../../../vendor/three/examples/jsm/loaders/GLTFLoader.js")
      .then(mod => mod.GLTFLoader);
  }
  const GLTFLoader = await gltfLoaderPromise;
  return new GLTFLoader();
}

async function parseGlbWithThree(filePath) {
  const prevSelf = globalThis.self;
  const prevCreateImageBitmap = globalThis.createImageBitmap;
  if (!globalThis.self) globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  try {
    const buf = fs.readFileSync(filePath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const loader = await getGltfLoader();
    const gltf = await new Promise((resolve, reject) => loader.parse(ab, "", resolve, reject));
    const root = gltf.scene;
    root.animations = gltf.animations || [];
    return root;
  } finally {
    if (prevSelf === undefined) delete globalThis.self;
    else globalThis.self = prevSelf;
    if (prevCreateImageBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = prevCreateImageBitmap;
  }
}

function readGlbJson(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "GLB magic");
  assert.equal(buf.readUInt32LE(4), 2, "GLB version 2");
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString("utf8", 20, 20 + jsonLen).replace(/\0+$/, ""));
}

function makeSkinnedRoot({ restQuaternion = null } = {}) {
  const root = new THREE.Group();
  const hip = new THREE.Bone();
  hip.name = "root";
  const thigh = new THREE.Bone();
  thigh.name = "upperleg01.L";
  if (restQuaternion) thigh.quaternion.copy(restQuaternion);
  const head = new THREE.Bone();
  head.name = "head";
  const oculiL = new THREE.Bone();
  oculiL.name = "oculi01.L";
  const jaw = new THREE.Bone();
  jaw.name = "jaw";
  const upperArmR = new THREE.Bone();
  upperArmR.name = "upperarm01.R";
  const lowerArmR = new THREE.Bone();
  lowerArmR.name = "lowerarm01.R";
  const wristR = new THREE.Bone();
  wristR.name = "wrist.R";
  upperArmR.add(lowerArmR);
  lowerArmR.add(wristR);
  head.add(oculiL, jaw);
  hip.add(thigh, head, upperArmR);
  root.add(hip);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = "charMesh";
  root.add(mesh);
  mesh.bind(new THREE.Skeleton([hip, thigh, head, oculiL, jaw, upperArmR, lowerArmR, wristR]));
  return { root, thigh };
}

function constantQuaternionClip(name, boneName, quaternion) {
  const values = [
    quaternion.x, quaternion.y, quaternion.z, quaternion.w,
    quaternion.x, quaternion.y, quaternion.z, quaternion.w
  ];
  return new THREE.AnimationClip(name, 1, [
    new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, [0, 1], values)
  ]);
}

function makeCanvasMock() {
  const ctx = new Proxy({}, {
    get(_target, prop) {
      if (prop === "getImageData") return () => ({ data: new Uint8ClampedArray(16) });
      if (prop === "createImageData") return (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)) });
      if (prop === "createLinearGradient" || prop === "createRadialGradient") {
        return () => ({ addColorStop() {} });
      }
      if (prop === "measureText") return () => ({ width: 40 });
      return () => {};
    },
    set() { return true; }
  });
  return { width: 128, height: 128, getContext: () => ctx };
}

test("all 9 v11 Blender/MPFB character GLBs are valid glTF 2.0, 137-bone rigs, MASK+doubleSided cutouts, <=512px embedded textures, and zero deleted refs exist", () => {
  assert.equal(BROOKLYN_GLB_CAST_SPECS.length, 9);
  for (const fileName of V11_CHARACTER_FILES) {
    const filePath = path.join(MODELS_DIR, fileName);
    assert.ok(fs.existsSync(filePath), `${fileName} must exist`);
    const buf = fs.readFileSync(filePath);
    const metrics = parseGlbMetrics(buf);
    assert.equal(metrics.ok, true, `${fileName}: ${metrics.reason || "parse failed"}`);
    assert.equal(metrics.maxJoints, 137, `${fileName} must have 137 joints`);
    assert.ok(metrics.triangles <= 20000, `${fileName} triangles ${metrics.triangles}`);
    assert.ok(metrics.primitives <= 8, `${fileName} primitives ${metrics.primitives}`);
    assert.ok(metrics.materials <= 8, `${fileName} materials ${metrics.materials}`);
    assert.ok(metrics.maxTextureDim <= 512, `${fileName} maxTextureDim ${metrics.maxTextureDim}`);

    const gltf = readGlbJson(filePath);
    for (const img of gltf.images || []) {
      assert.equal(img.uri, undefined, `${fileName} has external image URI`);
      assert.ok(img.bufferView !== undefined, `${fileName} image must be embedded`);
    }
    for (const mat of gltf.materials || []) {
      const mName = String(mat.name || "");
      if (/hair|beard|brow|lash/i.test(mName)) {
        assert.equal(mat.alphaMode, "MASK", `${fileName} ${mName} must use alphaMode MASK`);
        assert.equal(mat.doubleSided, true, `${fileName} ${mName} must be doubleSided`);
      }
    }
  }

  // Zero live references to the 3 deleted GLBs in active runtime modules.
  const activeFiles = [
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-animation-library.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-glb-pedestrian.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-runtime.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-adapter.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-world.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-cast.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-subsystems.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-qa.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-glb.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-specs.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-acting.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-materials.js",
    "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-ik.js",
    "tools/smooth-glb-normals.mjs"
  ];
  const deletedRe = /\b(?:man1|1984_man2|1984_female1|brooklyn-man1|brooklyn-1984-man2|brooklyn-1984-female1)\b/i;
  for (const rel of activeFiles) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.equal(deletedRe.test(text), false, `${rel} still references a deleted GLB`);
  }
});

test("selectWalkClip picks the walk clip and returns null when empty", () => {
  assert.equal(selectWalkClip([]), null);
  assert.equal(selectWalkClip(null), null);
  const walk = { name: "WalkCycle" };
  assert.equal(selectWalkClip([{ name: "Idle" }, walk]), walk);
  const stride = { name: "Stride" };
  assert.equal(selectWalkClip([{ name: "Idle" }, stride]), stride);
  assert.equal(selectWalkClip([{ name: "Idle" }]).name, "Idle");
  assert.equal(selectWalkClip([{ name: "Locomotion" }, { name: "Run" }]).name, "Locomotion");
});

test("configureGlbMaterialAlpha keeps hair/beard/brows/lashes MASK+DoubleSide+matte and forces skin/cloth OPAQUE", () => {
  const solidBlend = new THREE.MeshStandardMaterial({ transparent: true });
  solidBlend.name = "man_worker_skin";
  configureGlbMaterialAlpha(THREE, solidBlend);
  assert.equal(solidBlend.transparent, false);
  assert.equal(solidBlend.depthWrite, true);
  assert.equal(solidBlend.alphaTest, 0);
  assert.equal(solidBlend.side, THREE.FrontSide);

  for (const name of ["man_smoker_hair", "elder_guard_beard", "woman_casual_brows_lashes"]) {
    const cutout = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.3, metalness: 0.8 });
    cutout.name = name;
    configureGlbMaterialAlpha(THREE, cutout);
    assert.equal(cutout.transparent, false, name);
    assert.equal(cutout.depthWrite, true, name);
    assert.ok(cutout.alphaTest >= 0.45, name);
    assert.equal(cutout.side, THREE.DoubleSide, name);
    assert.equal(cutout.metalness, 0, name);
    assert.ok(cutout.roughness >= 0.8, `${name} must stay matte`);
  }

  const cornea = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.9 });
  cornea.name = "high-poly";
  cornea.specularColor.setRGB(2, 2, 2);
  configureGlbMaterialAlpha(THREE, cornea);
  assert.equal(cornea.transparent, false);
  assert.ok(cornea.alphaTest >= 0.5);
  assert.equal(cornea.depthWrite, true);
  assert.equal(cornea.metalness, 0);
  assert.deepEqual(cornea.specularColor.toArray(), [1, 1, 1]);

  const charEyes = new THREE.MeshStandardMaterial({ metalness: 0.5, roughness: 0.6, envMapIntensity: 0.5 });
  charEyes.name = "man_smoker_eyes";
  configureGlbMaterialAlpha(THREE, charEyes);
  assert.equal(charEyes.transparent, false);
  assert.equal(charEyes.alphaTest, 0);
  assert.equal(charEyes.depthWrite, true);
  assert.equal(charEyes.metalness, 0);
  assert.equal(charEyes.roughness, 0.08);
  assert.ok(charEyes.envMapIntensity >= 1.3 && charEyes.envMapIntensity <= 1.5);
});

test("configureGlbMaterialAlpha clamps matte non-eye character envMapIntensity to 0.30 while eyes stay crisp", () => {
  const skin = new THREE.MeshStandardMaterial({ envMapIntensity: 1.0 });
  skin.name = "clerk_pharmacy_body";
  configureGlbMaterialAlpha(THREE, skin);
  assert.equal(skin.envMapIntensity, 0.3);

  const hair = new THREE.MeshStandardMaterial({ transparent: true, envMapIntensity: 1.0 });
  hair.name = "clerk_pharmacy_hair_brows";
  configureGlbMaterialAlpha(THREE, hair);
  assert.equal(hair.envMapIntensity, 0.3);
  assert.equal(hair.side, THREE.DoubleSide);

  const alreadyLow = new THREE.MeshStandardMaterial({ envMapIntensity: 0.12 });
  alreadyLow.name = "clerk_pharmacy_shirt";
  configureGlbMaterialAlpha(THREE, alreadyLow);
  assert.ok(alreadyLow.envMapIntensity <= 0.3);

  const eye = new THREE.MeshPhysicalMaterial({ envMapIntensity: 0.5 });
  eye.name = "high-poly";
  configureGlbMaterialAlpha(THREE, eye);
  assert.ok(eye.envMapIntensity >= 1.3 && eye.envMapIntensity <= 1.5);
});

test("facial blinking, smoker inhale/exhale cycle, and clerk bored schedule respect reducedMotion", () => {
  let sawBlink = false;
  for (let t = 0; t < 12; t += 0.02) {
    if (computeBlinkAmount(t, 3, false) > 0.5) { sawBlink = true; break; }
  }
  assert.equal(sawBlink, true, "natural blink must peak above 0.5 over a 12s window");
  assert.equal(computeBlinkAmount(1.2, 3, true), 0, "blink must freeze under reducedMotion");

  let sawInhale = false;
  let sawExhale = false;
  for (let t = 0; t < SMOKER_CYCLE_SECONDS; t += 0.05) {
    const f = computeSmokerFacialOffsets(t, 1, false);
    if (f.squint > 0.2) sawInhale = true;
    if (f.jawRelax > 0.05 && f.cheekRelax > 0.05) sawExhale = true;
  }
  assert.equal(sawInhale, true, "smoker must squint slightly on inhale");
  assert.equal(sawExhale, true, "smoker must relax jaw/cheek on exhale");
  const reduced = computeSmokerFacialOffsets(3.2, 1, true);
  assert.equal(reduced.squint, 0);
  assert.equal(reduced.jawRelax, 0);
  assert.equal(reduced.cheekRelax, 0);
  assert.equal(reduced.armLift, 0);
  assert.equal(reduced.blink, 0);

  assert.equal(computeClerkClipPhase(2, false), "standing_idle");
  // 13.5-17.0s stays standing_idle: bored clips the 0.42m pharmacy counter corridor (0.4527m reach, -0.203m).
  assert.equal(computeClerkClipPhase(14, false), "standing_idle");
  assert.equal(computeClerkClipPhase(14, true), "standing_idle");
});

test("man_smoker smoking_intro->smoking_loop schedule, woman_casual drinking cup, elder_guard newspaper-only, and clerk y=0.19 wire cleanly", async () => {
  const animRoot = await parseGlbWithThree(ANIM_GLB);
  const library = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: { loadOptionalGltf: async () => animRoot }
  });
  await library.load();

  // Pure smoker clip schedule assertions (60s intro cycle, pre-ignition ember suppression)
  const loopState = computeSmokerClipState(2.0);
  assert.equal(loopState.clip, "smoking_loop");
  assert.equal(loopState.emberLit, true);
  const preLight = computeSmokerClipState(62.0);
  assert.equal(preLight.clip, "smoking_intro");
  assert.equal(preLight.emberLit, false);
  assert.equal(preLight.puff, 0);
  const postLight = computeSmokerClipState(67.5);
  assert.equal(postLight.clip, "smoking_intro");
  assert.equal(postLight.emberLit, true);
  const backToLoop = computeSmokerClipState(72.0);
  assert.equal(backToLoop.clip, "smoking_loop");
  assert.equal(backToLoop.emberLit, true);

  // man_smoker
  const smokerSpec = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "man_smoker");
  assert.equal(smokerSpec.defaultClip, "smoking_loop");
  const smokerProto = prepareGlbPrototype(THREE, await parseGlbWithThree(path.join(MODELS_DIR, "man_smoker.glb")), {
    targetHeight: smokerSpec.targetHeight,
    animationLibrary: library,
    defaultClip: smokerSpec.defaultClip
  });
  const smoker = instantiateGlbPedestrian(THREE, smokerProto, {
    x: smokerSpec.worldX,
    y: 0.18,
    z: smokerSpec.worldZ,
    defaultClip: smokerSpec.defaultClip
  });
  const smokerLife = attachGlbCharacterLife(THREE, smoker, smokerSpec);
  assert.equal(smoker.userData.getActiveClipName(), "smoking_loop");
  assert.ok(smokerLife.cigarette, "man_smoker must have cigarette attached to wrist.R");
  assert.ok(smokerLife.emberMesh, "man_smoker must expose glowing ember mesh");
  assert.equal(smoker.userData.hasFacialBlink, true);
  smokerLife.applyLife(62.0, 0.016, { reducedMotion: false });
  assert.equal(smoker.userData.getActiveClipName(), "smoking_intro");
  assert.equal(smokerLife.emberMesh.visible, false, "ember must stay hidden before ignition at ~6.30s");
  assert.equal(smoker.userData.getSmokePuffAmount(), 0);
  smokerLife.applyLife(67.5, 0.016, { reducedMotion: false });
  assert.equal(smokerLife.emberMesh.visible, true, "ember must ignite after ~6.30s");
  smokerLife.applyLife(72.0, 0.016, { reducedMotion: false });
  assert.equal(smoker.userData.getActiveClipName(), "smoking_loop");
  assert.equal(smokerLife.emberMesh.visible, true);
  // man_smoker cigarette alignment: real-world scale, filter closer to mouth than ember
  const cigFilter = smokerLife.cigarette.getObjectByName("glb-smoker-filter");
  assert.ok(cigFilter, "man_smoker cigarette must have named filter mesh");
  const cigScale = new THREE.Vector3();
  smokerLife.cigarette.getWorldScale(cigScale);
  assert.ok(Math.abs(cigScale.y - 1.0) < 0.01, `cigarette world scale must be ~1.0, got ${cigScale.y}`);
  smoker.userData.actionsByName.get("smoking_intro")?.stop();
  const loopAct = smoker.userData.actionsByName.get("smoking_loop");
  loopAct.enabled = true;
  loopAct.setEffectiveWeight(1);
  loopAct.time = 3.65;
  smoker.userData.mixer.update(0);
  smokerLife.applyLife(3.65, 0.016, { reducedMotion: true });
  smoker.updateMatrixWorld(true);
  const mouthA = new THREE.Vector3();
  const mouthB = new THREE.Vector3();
  smoker.userData.instance.getObjectByName("oris02").getWorldPosition(mouthA);
  smoker.userData.instance.getObjectByName("oris06").getWorldPosition(mouthB);
  const mouthSmoker = mouthA.add(mouthB).multiplyScalar(0.5);
  const filterPos = new THREE.Vector3();
  const emberPos = new THREE.Vector3();
  cigFilter.getWorldPosition(filterPos);
  smokerLife.emberMesh.getWorldPosition(emberPos);
  assert.ok(filterPos.distanceTo(mouthSmoker) < emberPos.distanceTo(mouthSmoker), "cigarette filter must face mouth, ember outward");
  assert.ok(filterPos.distanceTo(mouthSmoker) < 0.125, `filter too far from mouth at inhale peak: ${filterPos.distanceTo(mouthSmoker)}`);
  // Verify cigarette origin anchors snugly inside the right-hand index/middle finger cleft.
  const idx1Pos = smoker.userData.instance.getObjectByName("finger2-1R").getWorldPosition(new THREE.Vector3());
  const idx2Pos = smoker.userData.instance.getObjectByName("finger2-2R").getWorldPosition(new THREE.Vector3());
  const mid1Pos = smoker.userData.instance.getObjectByName("finger3-1R").getWorldPosition(new THREE.Vector3());
  const mid2Pos = smoker.userData.instance.getObjectByName("finger3-2R").getWorldPosition(new THREE.Vector3());
  const cleftMid = idx1Pos.lerp(idx2Pos, 0.60).add(mid1Pos.lerp(mid2Pos, 0.60)).multiplyScalar(0.5);
  const cigOriginPos = smokerLife.cigarette.getWorldPosition(new THREE.Vector3());
  assert.ok(cigOriginPos.distanceTo(cleftMid) < 0.020, `cigarette origin too far from finger cleft: ${cigOriginPos.distanceTo(cleftMid)}`);
  disposeGlbPedestrian(THREE, smoker);

  // woman_casual drinking coffee with Blender-authored CoffeeCup_Hand + CoffeeSteamOrigin on wrist.L
  const womanSpec = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "woman_casual");
  assert.equal(womanSpec.defaultClip, "drinking");
  assert.equal(womanSpec.hasHandCoffeeCup, true);
  const womanProto = prepareGlbPrototype(THREE, await parseGlbWithThree(path.join(MODELS_DIR, "woman_casual.glb")), {
    targetHeight: womanSpec.targetHeight,
    animationLibrary: library,
    defaultClip: womanSpec.defaultClip
  });
  const woman = instantiateGlbPedestrian(THREE, womanProto, {
    x: womanSpec.worldX,
    y: 0.18,
    z: womanSpec.worldZ,
    defaultClip: womanSpec.defaultClip
  });
  const womanLife = attachGlbCharacterLife(THREE, woman, womanSpec);
  assert.equal(woman.userData.getActiveClipName(), "drinking");
  assert.ok(womanLife.coffeeCupMesh, "woman_casual must expose Blender CoffeeCup_Hand");
  assert.equal(womanLife.coffeeCupMesh.name, "CoffeeCup_Hand");
  assert.equal(womanLife.coffeeCupMesh.visible, true);
  assert.equal(womanLife.coffeeCupMesh.parent?.name, "wristL", "CoffeeCup_Hand must be parented to wrist.L");
  assert.ok(womanLife.coffeeSteamOrigin, "woman_casual must expose Blender CoffeeSteamOrigin");
  assert.equal(womanLife.coffeeSteamOrigin.name, "CoffeeSteamOrigin");
  assert.equal(womanLife.coffeeSteamOrigin.parent?.name, "CoffeeCup_Hand");
  const cupBox = new THREE.Box3().setFromObject(womanLife.coffeeCupMesh);
  const cupSize = cupBox.getSize(new THREE.Vector3());
  assert.ok(cupSize.y > 0.08 && cupSize.y < 0.13, `coffee cup world height must be realistic (~0.10m), got ${cupSize.y.toFixed(4)}`);

  // Verify round-trip drinking clip posture: gentle head pitch, elbow below shoulder, steam rises toward lips at sip peak
  const drinkAction = woman.userData.actionsByName.get("drinking");
  const headBone = woman.userData.instance.getObjectByName("head");
  const shLBone = woman.userData.instance.getObjectByName("upperarm01L");
  const elLBone = woman.userData.instance.getObjectByName("lowerarm01L");
  const wOris2 = woman.userData.instance.getObjectByName("oris02");
  const wOris6 = woman.userData.instance.getObjectByName("oris06");
  const wrapInv = new THREE.Matrix4();
  const sampleAt = u => {
    drinkAction.time = u * drinkAction.getClip().duration;
    woman.userData.mixer.update(0);
    woman.updateMatrixWorld(true);
    wrapInv.copy(woman.matrixWorld).invert();
    const wp = n => n.getWorldPosition(new THREE.Vector3()).applyMatrix4(wrapInv);
    return {
      shL: wp(shLBone),
      elL: wp(elLBone),
      steam: wp(womanLife.coffeeSteamOrigin),
      mouth: wp(wOris2).add(wp(wOris6)).multiplyScalar(0.5),
      headQ: headBone.getWorldQuaternion(new THREE.Quaternion())
    };
  };
  const restHeadQ = sampleAt(0.0).headQ;
  const holdS = sampleAt(0.05);
  const sipS = sampleAt(0.47);
  const headDelta = sipS.headQ.clone().multiply(restHeadQ.clone().invert());
  const headFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(headDelta);
  const headPitchDeg = Math.asin(Math.max(-1, Math.min(1, headFwd.y))) * 180 / Math.PI;
  assert.ok(Math.abs(headPitchDeg) <= 14, `drinking sip head pitch must stay gentle (<=14 deg), got ${headPitchDeg.toFixed(1)}`);
  assert.ok(holdS.elL.y < holdS.shL.y - 0.12, `hold elbow must sit comfortably below shoulder (${(holdS.elL.y - holdS.shL.y).toFixed(3)})`);
  assert.ok(sipS.elL.y < sipS.shL.y - 0.005, `sip elbow must stay below shoulder (${(sipS.elL.y - sipS.shL.y).toFixed(3)})`);
  assert.ok(sipS.steam.distanceTo(sipS.mouth) < holdS.steam.distanceTo(holdS.mouth) - 0.18, "cup steam origin must move toward lips at sip peak");
  assert.ok(sipS.steam.distanceTo(sipS.mouth) > 0.025 && sipS.steam.distanceTo(sipS.mouth) < 0.12, `sip steam-to-mouth dist out of range: ${sipS.steam.distanceTo(sipS.mouth).toFixed(3)}`);
  disposeGlbPedestrian(THREE, woman);

  // Clone without hasHandCoffeeCup must hide Blender's CoffeeCup_Hand
  const noCupWoman = instantiateGlbPedestrian(THREE, womanProto, {
    x: 0,
    y: 0.18,
    z: 0,
    defaultClip: "standing_idle"
  });
  attachGlbCharacterLife(THREE, noCupWoman, { ...womanSpec, hasHandCoffeeCup: false });
  const hiddenCup = noCupWoman.userData.instance.getObjectByName("CoffeeCup_Hand");
  assert.ok(hiddenCup, "CoffeeCup_Hand node should exist on clone");
  assert.equal(hiddenCup.visible, false, "CoffeeCup_Hand must be hidden when hasHandCoffeeCup is false");
  disposeGlbPedestrian(THREE, noCupWoman);

  // elder_guard on bench-west-north + newspaper only (NO coffee cup)
  const elderSpec = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "elder_guard");
  const suitSpec = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "man_suit");
  assert.notEqual(elderSpec.benchId, suitSpec.benchId, "seated NPCs must sit on distinct benches");
  assert.equal(elderSpec.benchId, "bench-west-north");
  assert.equal(Boolean(elderSpec.hasCoffeeCup), false, "elder_guard must not carry a coffee cup");

  const elderProto = prepareGlbPrototype(THREE, await parseGlbWithThree(path.join(MODELS_DIR, "elder_guard.glb")), {
    targetHeight: elderSpec.targetHeight,
    animationLibrary: library,
    defaultClip: "sitting"
  });
  const elder = instantiateGlbPedestrian(THREE, elderProto, {
    x: elderSpec.worldX,
    y: 0.18,
    z: elderSpec.worldZ,
    defaultClip: "sitting"
  });
  elder.rotation.y = elderSpec.yaw;
  const elderLife = attachGlbCharacterLife(THREE, elder, elderSpec);
  assert.ok(elderLife.newspaperMesh, "elder_guard must hold newspaper");
  assert.equal(elderLife.coffeeCupMesh, null, "elder_guard must have no coffee cup mesh");
  const expectedSeatY = computeBenchSeatSurfaceY(0.18);
  assert.ok(Math.abs(expectedSeatY - (0.18 + BENCH_MODEL_RAW_SEAT_TOP_Y * BENCH_MODEL_SCALE)) < 1e-6);
  disposeGlbPedestrian(THREE, elder);

  // clerk_pharmacy preserves y = 0.19 inside brooklyn-runtime.js
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const clerkSpec = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "clerk_pharmacy");
  const clerkWrapper = new THREE.Group();
  clerkWrapper.userData = {
    updateIdle() {},
    applyLife() {}
  };
  const fakePhysics = {
    getMode: () => "exterior",
    getActiveHome: () => null,
    getActiveBounds: () => world.movementBounds,
    getDrivingState: () => ({ active: false, speed: 0 }),
    getInspectState: () => ({ active: false }),
    getPlayerPosition: () => [0, 1.65, 19],
    getPlayerVelocity: () => [0, 0, 0],
    stepPlayer: () => ({ position: [0, 1.65, 19], surfaceY: 0.02, transition: null }),
    getStats: () => ({ bodyCount: 0, playerPosition: [0, 1.65, 19] })
  };
  const noop = () => {};
  const rt = createBrooklynRuntime({
    THREE,
    camera: new THREE.PerspectiveCamera(55, 1.6, 0.1, 100),
    physics: fakePhysics,
    data: world,
    runtime: { yaw: 0, pitch: 0, cameraMode: "third-person", headlightsOn: true, clockPhase: 0.5, clockHour: 12, nightAmount: 0, simTime: 0 },
    actors: { playerAvatar: { group: new THREE.Group() }, patrolPeople: [], step: noop, updateSmoke: noop, setAtmosphere: noop },
    vehicles: { heroRig: null, ambientState: null, updateAmbient: noop, setAtmosphere: noop },
    streetProps: { animatePortalRings: noop, setAtmosphere: noop },
    entries: { update: noop, setAtmosphere: noop },
    skyLighting: { update: () => null },
    architecture: { storefrontSigns: [], storefrontStates: {}, setAtmosphere: noop, refreshStorefrontStates: noop },
    skyline: { setAtmosphere: noop },
    inspectPropMeshes: new Map(),
    exteriorGroup: new THREE.Group(),
    interiorGroup: new THREE.Group(),
    woodTex: {},
    disposables: [],
    streetSurfaceY: () => 0.18,
    getGlbPedestrians: () => [{
      label: clerkSpec.label,
      wrapper: clerkWrapper,
      static: true,
      defaultClip: clerkSpec.defaultClip,
      x: clerkSpec.worldX,
      y: clerkSpec.worldY,
      z: clerkSpec.worldZ,
      yaw: clerkSpec.yaw
    }]
  });
  rt.update(0.016, 16, {});
  assert.equal(clerkWrapper.position.y, 0.19, "clerk_pharmacy must keep entry.y = 0.19 every frame");

  // old_man_walker: walk_old_man active, NO cane, upright, crosswalk yield, procedural fallback preserved
  const oldSpec = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "old_man_walker");
  assert.ok(oldSpec, "old_man_walker must exist in BROOKLYN_GLB_CAST_SPECS");
  assert.equal(oldSpec.defaultClip, "walk_old_man");
  assert.equal(oldSpec.replacesProceduralId, "crossing-elder");
  assert.ok(BROOKLYN_GLB_SKIP_PROCEDURAL_IDS.includes("crossing-elder"), "crossing-elder must be skipped in Three.js mode");

  const oldProto = prepareGlbPrototype(THREE, await parseGlbWithThree(path.join(MODELS_DIR, "old_man_walker.glb")), {
    targetHeight: oldSpec.targetHeight,
    animationLibrary: library,
    defaultClip: "walk_old_man"
  });
  const oldWalker = instantiateGlbPedestrian(THREE, oldProto, {
    x: oldSpec.worldX,
    y: 0.18,
    z: oldSpec.worldZ,
    yawOffset: oldSpec.yawOffset,
    defaultClip: "walk_old_man"
  });
  oldWalker.rotation.y = oldSpec.yaw;
  attachGlbCharacterLife(THREE, oldWalker, oldSpec);
  oldWalker.userData.updateWalk(0.2, 0.05, 0.1, { groundSpeed: 0.56, resting: false, reducedMotion: false });
  assert.equal(oldWalker.userData.getActiveClipName(), "walk_old_man", "updateWalk must preserve walk_old_man");
  let foundCane = false;
  oldWalker.traverse(node => { if (/cane/i.test(node.name)) foundCane = true; });
  assert.equal(foundCane, false, "old_man_walker must NOT have a cane prop");
  oldWalker.updateMatrixWorld(true);
  const headP = new THREE.Vector3();
  const pelvisP = new THREE.Vector3();
  const footP = new THREE.Vector3();
  oldWalker.userData.instance.getObjectByName("head").getWorldPosition(headP);
  oldWalker.userData.instance.getObjectByName("spine05").getWorldPosition(pelvisP);
  oldWalker.userData.instance.getObjectByName("footL").getWorldPosition(footP);
  assert.ok(headP.y > pelvisP.y && pelvisP.y > footP.y, "old_man_walker must stand upright");
  disposeGlbPedestrian(THREE, oldWalker);

  // Pure crosswalk state: waits for traffic, crosses smoothly, reverses back
  const cs = createOldManCrossingState(oldSpec.crossingRoute);
  for (let i = 0; i < 100; i += 1) {
    stepOldManCrossingState(cs, 0.05, { traffic: { active: true, z: oldSpec.crossingRoute.crosswalkZ } });
  }
  assert.equal(cs.phase, "wait", "old_man_walker must yield on curb to approaching traffic");
  let sawCross = false;
  let sawTurn = false;
  for (let i = 0; i < 1200; i += 1) {
    stepOldManCrossingState(cs, 0.05, { traffic: null });
    if (cs.phase === "cross") sawCross = true;
    if (cs.phase === "turn") sawTurn = true;
  }
  assert.ok(sawCross && sawTurn, "old_man_walker must cross and smoothly turn back");

  // Procedural fallback (?renderer=procedural passes skipProceduralIds=null) retains crossing-elder with cane
  const procParent = new THREE.Group();
  const procActors = buildActors({
    THREE,
    parent: procParent,
    scene: new THREE.Scene(),
    data: world,
    streetSurfaceY: () => 0.18,
    skipProceduralIds: null
  });
  assert.ok(procParent.getObjectByName("crossing-elder"), "procedural fallback must retain crossing-elder");
  assert.ok(procParent.getObjectByName("elder-cane"), "procedural crossing-elder must retain cane");
  assert.ok(procActors.getCrossingGuardPosition(), "procedural crossing-elder reports guard position");

  library.dispose();
});

test("clip mode plays through AnimationMixer and skips procedural bone overrides", () => {
  const { root } = makeSkinnedRoot();
  const clipQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  root.animations = [constantQuaternionClip("WalkCycle", "upperleg01.L", clipQuaternion)];

  const prototype = prepareGlbPrototype(THREE, root);
  const pedestrian = instantiateGlbPedestrian(THREE, prototype);
  assert.ok(pedestrian.userData.mixer instanceof THREE.AnimationMixer);
  assert.equal(pedestrian.userData.hasWalkClip, true);

  pedestrian.userData.updateWalk(0.5, 1, 0.016);
  const bone = pedestrian.userData.instance.getObjectByName("upperleg01.L");
  assert.ok(Math.abs(bone.quaternion.dot(clipQuaternion)) > 0.999);

  const before = bone.quaternion.clone();
  pedestrian.userData.updateWalk(0.5, 0, 0.016);
  assert.ok(bone.quaternion.equals(before));

  disposeGlbPedestrian(THREE, pedestrian);
});

test("no-clip fallback keeps non-zero rest poses and restores them when stopped", () => {
  const rest = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.3);
  const { root } = makeSkinnedRoot({ restQuaternion: rest });
  root.animations = [];

  const prototype = prepareGlbPrototype(THREE, root);
  const pedestrian = instantiateGlbPedestrian(THREE, prototype);
  assert.equal(pedestrian.userData.hasWalkClip, false);
  const bone = pedestrian.userData.instance.getObjectByName("upperleg01.L");
  assert.ok(bone.quaternion.angleTo(rest) < 1e-6);

  pedestrian.userData.updateWalk(0.4, 1, 0.016);
  assert.ok(bone.quaternion.angleTo(rest) > 1e-3);

  pedestrian.userData.updateWalk(0, 0, 0.016);
  assert.ok(bone.quaternion.angleTo(rest) < 1e-6);

  disposeGlbPedestrian(THREE, pedestrian);
});

test("disposeGlbPedestrian stops actions, uncaches root, disposes owned props, and leaves shared cache intact", () => {
  let stopCount = 0;
  let uncacheCount = 0;
  let removedCount = 0;
  let sharedDisposeCount = 0;
  let ownedPropDisposeCount = 0;

  const pedestrian = {
    userData: {
      walkAction: { stop: () => { stopCount += 1; } },
      mixer: { uncacheRoot: () => { uncacheCount += 1; } },
      ownedDisposables: [{ dispose: () => { ownedPropDisposeCount += 1; } }],
      instance: {
        traverse: cb => cb({
          geometry: { dispose: () => { sharedDisposeCount += 1; } },
          material: { dispose: () => { sharedDisposeCount += 1; }, map: { dispose: () => { sharedDisposeCount += 1; } } }
        })
      }
    },
    removeFromParent: () => { removedCount += 1; }
  };

  disposeGlbPedestrian(THREE, pedestrian);
  disposeGlbPedestrian(THREE, pedestrian);
  assert.equal(stopCount, 1);
  assert.equal(uncacheCount, 1);
  assert.equal(removedCount, 1);
  assert.equal(ownedPropDisposeCount, 1);
  assert.equal(sharedDisposeCount, 0);
});

test("createGlbPedestrianPlacer commits async GLB load promptly and resolves null on failure", async () => {
  const { root } = makeSkinnedRoot();
  const clipQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  root.animations = [constantQuaternionClip("WalkCycle", "upperleg01.L", clipQuaternion)];
  let loadCalls = 0;
  const placer = createGlbPedestrianPlacer({
    THREE,
    assetId: "brooklyn-man-worker",
    assetLoader: { loadOptionalGltf: () => { loadCalls += 1; return new Promise(res => setTimeout(() => res(root), 15)); } },
    deviceTier: "desktop"
  });
  const proto = await placer.getPrototype();
  assert.ok(proto);
  assert.equal(loadCalls, 1);
  const ped = await placer.createPedestrian({ x: 1, y: 0.18, z: 2 });
  assert.ok(ped);
  disposeGlbPedestrian(THREE, ped);
  placer.dispose();

  const nullPlacer = createGlbPedestrianPlacer({
    THREE,
    assetId: "brooklyn-missing",
    assetLoader: { loadOptionalGltf: async () => null },
    deviceTier: "desktop"
  });
  assert.equal(await nullPlacer.createPedestrian(), null);
  nullPlacer.dispose();
});

test("computeGlbPedestrianMoved tracks displacement and cloneSkinned isolates instance skeletons", () => {
  const { root } = makeSkinnedRoot();
  const clipQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  root.animations = [constantQuaternionClip("WalkCycle", "upperleg01.L", clipQuaternion)];
  const proto = prepareGlbPrototype(THREE, root);
  const a = instantiateGlbPedestrian(THREE, proto);
  const b = instantiateGlbPedestrian(THREE, proto);
  const person = { currentX: 0, currentZ: 0, lastX: 0, lastZ: 0 };
  computeGlbPedestrianMoved(a, person);
  person.currentX = 1;
  person.lastX = 1;
  assert.ok(Math.abs(computeGlbPedestrianMoved(a, person) - 1) < 1e-6);

  const meshA = [];
  const meshB = [];
  a.traverse(n => { if (n.isSkinnedMesh) meshA.push(n); });
  b.traverse(n => { if (n.isSkinnedMesh) meshB.push(n); });
  assert.notEqual(meshA[0].skeleton.bones[0], meshB[0].skeleton.bones[0]);
  disposeGlbPedestrian(THREE, a);
  disposeGlbPedestrian(THREE, b);
});

test("normalizeBoneName matches sanitized names and sampleGroundingOffset wraps/interpolates", () => {
  assert.equal(normalizeBoneName("upperleg01.L"), normalizeBoneName("upperleg01L"));
  assert.notEqual(normalizeBoneName("upperleg01.L"), normalizeBoneName("upperleg01.R"));
  assert.equal(sampleGroundingOffset(null, 0.5), 0);
  const profile = new Float32Array([0.0, 0.02, 0.01, 0.03]);
  assert.ok(Math.abs(sampleGroundingOffset(profile, 0.25) - 0.02) < 1e-6);
  assert.ok(Math.abs(sampleGroundingOffset(profile, 1.25) - 0.02) < 1e-6);
  assert.ok(Math.abs(sampleGroundingOffset(profile, -0.25) - 0.03) < 1e-6);
});

test("buildActors skips procedural GLB-replaced IDs (including smoker & seated-reader) while keeping ?renderer=procedural intact", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const threeParent = new THREE.Group();
  const skipIds = new Set(BROOKLYN_GLB_SKIP_PROCEDURAL_IDS);
  buildActors({
    THREE,
    parent: threeParent,
    scene: new THREE.Scene(),
    data: world,
    streetSurfaceY: () => 0.18,
    contactShadowMaterial: new THREE.MeshBasicMaterial({ transparent: true }),
    contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
    skipProceduralIds: skipIds
  });
  assert.equal(threeParent.getObjectByName("seated-bench-reader"), undefined, "Three.js mode must skip procedural seatedReader");
  assert.equal(threeParent.getObjectByName("person-cigarette"), undefined, "Three.js mode must skip procedural smoker");

  const procParent = new THREE.Group();
  buildActors({
    THREE,
    parent: procParent,
    scene: new THREE.Scene(),
    data: world,
    streetSurfaceY: () => 0.18,
    contactShadowMaterial: new THREE.MeshBasicMaterial({ transparent: true }),
    contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
    skipProceduralIds: null
  });
  assert.ok(procParent.getObjectByName("seated-bench-reader"), "procedural fallback must keep seatedReader");
  assert.ok(procParent.getObjectByName("person-cigarette"), "procedural fallback must keep smoker");
});

test("createBrooklynSceneAdapter spawns zero procedural duplicates for GLB slots in default Three.js mode", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const previousDocument = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  let adapter = null;
  try {
    adapter = createBrooklynSceneAdapter({ THREE, CANNON, Sky: null, renderer: null, data: world });
    assert.equal(adapter.getLiveState().proceduralMatchesForGlbSlots, 0);
    const skipIds = new Set(BROOKLYN_GLB_PEDESTRIAN_IDS);
    const hits = [];
    adapter.scene.traverse(obj => {
      const id = obj?.userData?.patrolId || obj?.userData?.personId;
      if (id && skipIds.has(id)) hits.push(id);
    });
    assert.deepEqual(hits, []);
  } finally {
    adapter?.dispose();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("tree pit frames clear inside sidewalk curb boundary across Atlantic Ave and Greenpoint", () => {
  const nudged = computeTreePitLayout(5.6, { width: 11 });
  assert.ok(nudged.streetEdgeAbsX >= 5.5);
  assert.ok(nudged.centerX > 5.6);

  for (const worldPath of [ATLANTIC_AVE, GREENPOINT]) {
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    const roadHalf = (world.street?.width || 11) * 0.5;
    const parent = new THREE.Group();
    const dummyTex = { map: null, bumpMap: null, roughnessMap: null };
    buildStreetProps({
      THREE,
      parent,
      data: world,
      disposables: [],
      homes: world.homes || [],
      streetIdentity: world.streetIdentity || {},
      street: world.street,
      streetSurfaceY: () => 0.18,
      asphaltTex: dummyTex,
      barkTex: dummyTex,
      foliageTex: null,
      woodTex: dummyTex,
      windowMaterials: [new THREE.MeshBasicMaterial()],
      contactShadowMaterial: null,
      contactShadowGeometry: null,
      unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
      unitPlaneGeo: new THREE.PlaneGeometry(1, 1)
    });
    const borders = parent.getObjectByName("tree-pit-borders");
    assert.ok(borders);
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    for (let i = 0; i < borders.count; i += 1) {
      borders.getMatrixAt(i, m);
      m.decompose(pos, quat, scl);
      assert.ok(Math.abs(pos.x) - scl.x * 0.5 >= roadHalf - 1e-6);
    }
  }
});

test("sidewalk steerer clamps innerDetourAbsX inside sidewalk (>= roadHalf + 0.12) with zero curb overhang", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const obs = collectSidewalkObstacles(world);
  const steerer = createGlbPedestrianSteerer({
    id: "curb-check",
    side: 1,
    startX: 5.0,
    startZ: 2.0,
    corridorMinZ: -2.0,
    corridorMaxZ: 7.0,
    obstacles: obs
  });
  assert.ok(steerer.innerDetourAbsX >= obs.roadHalf + 0.12 - 1e-6);
  assert.ok(Math.abs(steerer.x) >= obs.roadHalf + 0.12 - 1e-6);
  const dt = 1 / 30;
  for (let i = 0; i < 60 * 30; i += 1) {
    const step = stepGlbPedestrianSteerer(steerer, dt);
    assert.ok(Math.abs(step.x) >= obs.roadHalf + 0.12 - 1e-3, `step ${i} stepped off curb: x=${step.x}`);
    assert.ok(Math.abs(step.x) <= obs.facadeAbsX - PEDESTRIAN_STEER_DEFAULTS.pedRadius, `step ${i} clipped wall: x=${step.x}`);
  }
});

test('GLB pedestrian placer clears failed prototype latch and retries with backoff (fail once then succeed)', async () => {
  const file = path.join(MODELS_DIR, 'man_worker.glb');
  const root = await parseGlbWithThree(file);
  let calls = 0;
  const assetLoader = {
    async loadOptionalGltf() {
      calls += 1;
      if (calls === 1) throw new Error('transient');
      return root;
    }
  };
  const realNow = Date.now;
  let now = 10000;
  Date.now = () => now;
  try {
    const placer = createGlbPedestrianPlacer({
      THREE,
      assetLoader,
      enabled: true,
      assetId: './assets/models/characters/man_worker.glb',
      prototypeTimeoutMs: 50,
    });
    const first = await placer.createPedestrian({ x: 0, y: 0, z: 0 });
    assert.equal(first, null);
    assert.equal(calls, 1);

    // Immediate retry is bounded by backoff (no hot loop).
    const blocked = await placer.createPedestrian({ x: 0, y: 0, z: 0 });
    assert.equal(blocked, null);
    assert.equal(calls, 1);

    // After backoff, retry succeeds and prototype is reusable.
    now += 5000;
    const second = await placer.createPedestrian({ x: 1, y: 0, z: 2 });
    assert.ok(second, 'expected pedestrian after transient failure + backoff');
    assert.equal(calls, 2);
    const third = await placer.createPedestrian({ x: 2, y: 0, z: 3 });
    assert.ok(third, 'expected cached prototype to keep working');
    assert.equal(calls, 2);
    if (second) disposeGlbPedestrian(THREE, second);
    if (third) disposeGlbPedestrian(THREE, third);
    placer.dispose();
  } finally {
    Date.now = realNow;
  }
});

test("clerk_pharmacy v2.3 embedded clips take precedence over animation library retargeted clips", async () => {
  const clerkRoot = await parseGlbWithThree(path.join(MODELS_DIR, "clerk_pharmacy.glb"));
  const animRoot = await parseGlbWithThree(ANIM_GLB);
  const library = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: { loadOptionalGltf: async () => animRoot }
  });
  await library.load();
  const clerkSpec = BROOKLYN_GLB_CAST_SPECS.find((s) => s.label === "clerk_pharmacy");
  const proto = prepareGlbPrototype(THREE, clerkRoot, {
    targetHeight: clerkSpec.targetHeight,
    animationLibrary: library,
    defaultClip: clerkSpec.defaultClip
  });
  const embeddedNames = new Set((clerkRoot.animations || []).map((c) => c.name));
  for (const name of ["standing_idle", "weight_shift", "bored", "relieved_sigh", "head_nod_yes", "acknowledging", "happy_hand_gesture"]) {
    assert.equal(embeddedNames.has(name), true, `clerk GLB embeds ${name}`);
    const chosen = proto.clipsByName.get(name);
    const embedded = (clerkRoot.animations || []).find((c) => c.name === name);
    assert.ok(chosen, `prototype has ${name}`);
    assert.equal(chosen, embedded, `${name} uses native embedded clip (identity), not retargeted library clip`);
  }
  // Non-embedded library clip remains available as fallback.
  assert.equal(proto.clipsByName.has("walk_neutral"), true, "library fallback clip still present");
  assert.equal(proto.clipsByName.get("walk_neutral")?.name, "walk_neutral", "fallback clip resolves");
  library.dispose();
});

test("clip-less prototype recovers library clips once animation library load succeeds after backoff", async () => {
  const workerRoot = await parseGlbWithThree(path.join(MODELS_DIR, "woman_casual.glb"));
  const animRoot = await parseGlbWithThree(ANIM_GLB);

  let libAvailable = false;
  let libLoadCalls = 0;
  const library = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: {
      loadOptionalGltf: async () => {
        libLoadCalls += 1;
        return libAvailable ? animRoot : null;
      }
    }
  });
  const placer = createGlbPedestrianPlacer({
    THREE,
    enabled: true,
    assetId: "./assets/models/characters/woman_casual.glb",
    assetLoader: { loadOptionalGltf: async () => workerRoot },
    animationLibrary: library,
    targetHeight: 1.64,
    prototypeTimeoutMs: 500
  });

  const realNow = Date.now;
  let now = 1000000;
  Date.now = () => now;
  const spawned = [];
  try {
    // First prototype prepares while animations.glb fails to load -> needsClips=true.
    const w1 = await placer.createPedestrian({ x: 0, y: 0.18, z: 0 });
    assert.ok(w1, "pedestrian still mounts with procedural fallback while library unavailable");
    spawned.push(w1);
    const proto = await placer.getPrototype();
    assert.ok(proto, "prototype cached");
    assert.equal(library.isLoaded(), false);
    assert.equal(proto.needsClips, true, "prototype flagged needsClips when prepared before library load");
    assert.equal(proto.clipsByName.size, 0, "woman_casual has no embedded clips so prototype starts clip-less");
    assert.equal(proto.clipsByName.has("walk_neutral"), false);
    assert.equal(w1.userData.hasWalkClip, false, "initial wrapper has no library walk action");
    assert.ok(Array.isArray(w1.userData.fallback) && w1.userData.fallback.length > 0, "initial wrapper uses bone-swing fallback");
    assert.equal(libLoadCalls, 1, "ensureClips retry inside createPedestrian is bounded by library backoff");

    // Immediate second createPedestrian must not hammer loadOptionalGltf (self-throttled).
    const w1b = await placer.createPedestrian({ x: 1, y: 0.18, z: 0 });
    assert.ok(w1b);
    spawned.push(w1b);
    assert.equal(libLoadCalls, 1, "immediate in-backoff createPedestrian does not re-fetch animations.glb");

    // After 1s backoff, refreshClips retries load once; still unavailable -> stays clip-less.
    now += 2000;
    const failRefresh = await placer.refreshClips();
    assert.equal(failRefresh, false, "refreshClips returns false while library still unavailable");
    assert.equal(libLoadCalls, 2, "backoff elapsed -> one bounded retry of animations.glb");
    assert.equal(proto.needsClips, true, "needsClips stays true until library actually loads");

    // Library recovers on the server, but we are inside the new 2s backoff window: no fetch yet.
    libAvailable = true;
    const earlyRefresh = await placer.refreshClips();
    assert.equal(earlyRefresh, false, "retry inside new backoff window is deferred");
    assert.equal(libLoadCalls, 2, "loadOptionalGltf not called inside backoff");

    // Past the 2s backoff: library loads and prototype refreshes in place.
    now += 2000;
    const okRefresh = await placer.refreshClips();
    assert.equal(okRefresh, true, "refreshClips succeeds once library loads");
    assert.equal(library.isLoaded(), true);
    assert.equal(libLoadCalls, 3);
    assert.equal(proto.needsClips, false, "needsClips cleared after library overlay");
    assert.ok(proto.clipsByName instanceof Map);
    assert.equal(proto.clipsByName.has("walk_neutral"), true);
    assert.equal(proto.walkClipName, "walk_neutral");
    assert.equal(proto.defaultClip, "walk_neutral");
    assert.ok(Number.isFinite(proto.strideDisplacement) && proto.strideDisplacement > 0, "stride metrics recomputed from walk_neutral");
    assert.ok(Number.isFinite(proto.naturalStrideSpeed) && proto.naturalStrideSpeed > 0, "natural stride speed recomputed");
    assert.ok(proto.groundingProfile, "walk grounding profile recomputed");

    // Already-mounted w1 still references its original (pre-refresh) clip map until remounted.
    assert.equal(w1.userData.clipsByName.has("walk_neutral"), false, "pre-refresh wrapper keeps old clip map (why cast remounts)");

    // Newly created pedestrian binds the refreshed clips and real walk action.
    const w2 = await placer.createPedestrian({ x: 2, y: 0.18, z: 3 });
    assert.ok(w2);
    spawned.push(w2);
    assert.equal(w2.userData.clipsByName, proto.clipsByName);
    assert.equal(w2.userData.hasWalkClip, true, "post-recovery wrapper has walk action");
    assert.ok(w2.userData.getAvailableClips().includes("walk_neutral"), "walk_neutral available on recovered instance");
    assert.equal(libLoadCalls, 3, "no further library fetches once loaded");
  } finally {
    for (const w of spawned) disposeGlbPedestrian(THREE, w);
    placer.dispose();
    library.dispose();
    Date.now = realNow;
  }
});

test("refreshGlbPrototypeClips preserves clerk embedded clip identity and restPose cache key", async () => {
  const clerkRoot = await parseGlbWithThree(path.join(MODELS_DIR, "clerk_pharmacy.glb"));
  const animRoot = await parseGlbWithThree(ANIM_GLB);
  const library = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: { loadOptionalGltf: async () => animRoot }
  });
  const clerkSpec = BROOKLYN_GLB_CAST_SPECS.find((s) => s.label === "clerk_pharmacy");
  const embeddedNames = [
    "standing_idle",
    "weight_shift",
    "bored",
    "relieved_sigh",
    "head_nod_yes",
    "acknowledging",
    "happy_hand_gesture"
  ];

  try {
    // Prepare before the library is loaded -> needsClips=true with only embedded clips.
    const proto = prepareGlbPrototype(THREE, clerkRoot, {
      targetHeight: clerkSpec.targetHeight,
      animationLibrary: library,
      defaultClip: clerkSpec.defaultClip
    });
    assert.equal(library.isLoaded(), false);
    assert.equal(proto.needsClips, true, "clerk prototype prepared before library load flags needsClips");
    assert.equal(proto.clipsByName.has("walk_neutral"), false, "walk_neutral absent before library loads");

    // Refresh while library still unloaded: returns false and never wipes embedded clips.
    const early = refreshGlbPrototypeClips(THREE, proto, {
      animationLibrary: library,
      defaultClip: clerkSpec.defaultClip
    });
    assert.equal(early, false, "refresh returns false when library is not loaded");
    assert.equal(proto.needsClips, true);
    for (const name of embeddedNames) {
      const embedded = clerkRoot.animations.find((c) => c.name === name);
      assert.equal(proto.clipsByName.get(name), embedded, `${name} embedded clip untouched by failed refresh`);
    }

    assert.equal(await library.load(), true, "animation library loads");
    assert.equal(library.isLoaded(), true);

    const ok = refreshGlbPrototypeClips(THREE, proto, {
      animationLibrary: library,
      defaultClip: clerkSpec.defaultClip
    });
    assert.equal(ok, true, "refresh applies library overlay once loaded");
    assert.equal(proto.needsClips, false);
    assert.ok(proto.clipsByName instanceof Map);
    assert.equal(proto.clipsByName.has("walk_neutral"), true, "library walk_neutral now available");
    assert.equal(proto.clipsByName.get("walk_neutral")?.name, "walk_neutral");
    for (const name of embeddedNames) {
      const embedded = clerkRoot.animations.find((c) => c.name === name);
      assert.equal(proto.clipsByName.get(name), embedded, `${name} still uses native embedded clip identity after refresh`);
    }
    assert.ok(proto.restPose && proto.restPose.bones.size > 0, "restPose populated for retarget target");

    // Repeat refresh reuses restPose identity so WeakMap retarget cache hits instead of re-retargeting.
    const restBefore = proto.restPose;
    const beforeStats = library.getRetargetStats();
    const okAgain = refreshGlbPrototypeClips(THREE, proto, {
      animationLibrary: library,
      defaultClip: clerkSpec.defaultClip
    });
    const afterStats = library.getRetargetStats();
    assert.equal(okAgain, true);
    assert.equal(proto.restPose, restBefore, "restPose object identity preserved across repeat refreshes");
    assert.equal(afterStats.retargetCalls, beforeStats.retargetCalls, "no extra retarget work on repeat refresh (cache hits)");
    assert.ok(afterStats.cacheHits > beforeStats.cacheHits, "repeat refresh resolves walk clip via retarget cache hits");
    for (const name of embeddedNames) {
      const embedded = clerkRoot.animations.find((c) => c.name === name);
      assert.equal(proto.clipsByName.get(name), embedded, `${name} identity stable on repeat refresh`);
    }

    // Instantiated instance binds embedded standing_idle default and can play library walk_neutral.
    const npc = instantiateGlbPedestrian(THREE, proto, {
      x: 0,
      y: 0,
      z: 0,
      defaultClip: clerkSpec.defaultClip
    });
    assert.ok(npc);
    try {
      assert.equal(npc.userData.getActiveClipName(), "standing_idle", "default idle plays native embedded clip");
      assert.equal(npc.userData.hasWalkClip, true, "instance built from refreshed prototype has walk action");
      npc.userData.playClip("walk_neutral", { loop: true, fadeSeconds: 0, timeScale: 1 });
      assert.equal(npc.userData.getActiveClipName(), "walk_neutral", "instance can switch to library walk_neutral after refresh");
    } finally {
      disposeGlbPedestrian(THREE, npc);
    }
  } finally {
    library.dispose();
  }
});
