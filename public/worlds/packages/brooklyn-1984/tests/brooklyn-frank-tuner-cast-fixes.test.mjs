import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import * as THREE from "../../../../vendor/three/build/three.module.js";

import {
  BROOKLYN_GLB_CAST_SPECS,
  WOMAN_CASUAL_SKIN_TINT,
  applyDistinctOutfitTint,
  applyWomanCasualSkinTint,
  computeSmokerClipState,
  filterUnnamedProceduralPeopleNearGlbSlots,
  shouldSuppressUnnamedProceduralNearGlbSlot,
  SMOKER_LOOP_TIME_SCALE,
  attachGlbCharacterLife
} from "../src/scene/brooklyn-cast-glb.js";
import {
  applyMorphWeights,
  createFacialRigOutput,
  createFacialRigState,
  stepFacialRig
} from "../src/scene/brooklyn-facial-rig.js";
import {
  prepareGlbPrototype,
  instantiateGlbPedestrian,
  disposeGlbPedestrian
} from "../src/scene/brooklyn-glb-pedestrian.js";
import { createBrooklynAnimationLibrary } from "../src/scene/brooklyn-animation-library.js";
import { cloneAndTintMaterials } from "../src/scene/brooklyn-corner-cafe.js";
import { resolveTreeCanopyClearance, resolveTreePlacementTransform } from "../src/scene/brooklyn-trees-glb.js";
import {
  SMOKER_TUNE_DEFAULTS,
  clampSmokerTune,
  createSmokerTuneState,
  isSmokerTuneEnabled,
  mountSmokerTuner,
  resetSmokerTuneState
} from "../src/scene/brooklyn-smoker-tuner.js";

const ROOT = process.cwd();
const MODELS_DIR = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters");
const SCENE_DIR = path.join(ROOT, "public/worlds/packages/brooklyn-1984/src/scene");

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

test("smoker loop derives exactly one inhale/exhale cycle and a full-length intro window", () => {
  let peaks = 0;
  let prev = 0;
  for (let i = 0; i <= 200; i += 1) {
    const u = i / 200;
    const s = computeSmokerClipState(0, { clipTime: u * 4.43 });
    if (s.inhale > prev + 1e-9 && (i === 200 || computeSmokerClipState(0, { clipTime: (u + 0.005) * 4.43 }).inhale < s.inhale)) {
      if (s.inhale > 0.99) peaks += 1;
    }
    prev = s.inhale;
  }
  assert.equal(peaks, 1, "exactly one inhale peak per loop");
  assert.equal(computeSmokerClipState(0, { clipTime: 0.30 * 4.43 }).inhale, 0, "calm rest before raise");
  assert.equal(computeSmokerClipState(0, { clipTime: 0.95 * 4.43 }).inhale, 0, "calm rest after exhale");
  assert.ok(computeSmokerClipState(0, { clipTime: 0.76 * 4.43 }).inhale > 0.99, "inhale peaks at measured mouth raise");
  assert.ok(computeSmokerClipState(0, { clipTime: 0.92 * 4.43 }).puff > 0.5, "single exhale puff after inhale");

  // 9.37s intro at 0.85x needs ~11.02s of wall time inside the 60s cycle.
  assert.equal(computeSmokerClipState(70.5).clip, "smoking_intro");
  assert.equal(computeSmokerClipState(71.5).clip, "smoking_loop");
  assert.equal(computeSmokerClipState(62.0).emberLit, false);
  assert.equal(computeSmokerClipState(67.5).emberLit, true);
});

test("facial rig writes mouthClose morph weight with pursed inhale and no brow scowl", () => {
  const state = createFacialRigState({ seed: 1, hasMorphBlink: true, role: "smoker" });
  const out = createFacialRigOutput();
  const ctx = {
    t: 0, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true,
    charX: 0, charZ: 0, charYaw: 0, observerX: 100, observerZ: 100,
    role: "smoker", isSmokingClipActive: true, puffAmount: 0, inhaleAmount: 1, smokingPhase: 0.76
  };
  for (let i = 0; i < 90; i += 1) { ctx.t += ctx.dt; stepFacialRig(state, ctx, out); }
  const influences = [0, 0, 0, 0];
  const binding = { mouthClose: 0, mouthPucker: 1, jawOpen: 2, browDownLeft: 3 };
  applyMorphWeights(binding, influences, out);
  assert.ok(influences[0] >= 0.25 && influences[0] <= 0.38, `mouthClose morph=${influences[0]}`);
  assert.ok(influences[1] >= 0.68 && influences[1] <= 0.78, `mouthPucker morph=${influences[1]}`);
  assert.equal(influences[2], 0, "jawOpen stays 0 at inhale peak");
  assert.ok(influences[3] <= 0.02, `browDown morph=${influences[3]}`);
});

test("smoker tuner pure defaults, bounds, query gate, and zero DOM when not enabled", () => {
  assert.equal(SMOKER_TUNE_DEFAULTS.loopPhase, null);
  assert.equal(SMOKER_TUNE_DEFAULTS.mouthPucker, null);
  assert.equal(SMOKER_TUNE_DEFAULTS.cleftShift, 0.017);
  assert.equal(SMOKER_TUNE_DEFAULTS.paused, false);

  const clamped = clampSmokerTune({ mouthPucker: 5, cigOffsetX: -1, loopPhase: 2, indexCurl: -3, ikMouthOffsetZ: 9 });
  assert.equal(clamped.mouthPucker, 1);
  assert.equal(clamped.cigOffsetX, -0.05);
  assert.equal(clamped.loopPhase, 1);
  assert.equal(clamped.indexCurl, 0);
  assert.equal(clamped.ikMouthOffsetZ, 0.08);
  assert.equal(clampSmokerTune({}).cigPitch, 0);

  const state = createSmokerTuneState({ mouthClose: 0.3 });
  assert.equal(state.mouthClose, 0.3);
  resetSmokerTuneState(state);
  assert.deepEqual(state, { ...SMOKER_TUNE_DEFAULTS });

  assert.equal(isSmokerTuneEnabled("?tune=smoker"), true);
  assert.equal(isSmokerTuneEnabled("?tune=other"), false);
  assert.equal(isSmokerTuneEnabled(""), false);
  assert.equal(isSmokerTuneEnabled(new URLSearchParams("tune=smoker")), true);
  assert.equal(isSmokerTuneEnabled({ search: "?a=1&tune=smoker" }), true);
  assert.equal(isSmokerTuneEnabled(null), false);

  // No document in Node: mounting must be a no-op (zero DOM cost when absent).
  assert.equal(mountSmokerTuner({ doc: null, getTargetWrapper: () => null }), null);

  // The scene adapter must lazy-import the tuner, never static-import it.
  const adapterSrc = [
    "brooklyn-scene-adapter.js",
    "brooklyn-scene-world.js",
    "brooklyn-scene-cast.js",
    "brooklyn-scene-subsystems.js",
    "brooklyn-scene-qa.js"
  ].map(file => fs.readFileSync(path.join(SCENE_DIR, file), "utf8")).join("\n");
  assert.ok(adapterSrc.includes('import("./brooklyn-smoker-tuner.js")'), "adapter lazy-imports tuner");
  assert.ok(!adapterSrc.includes('from "./brooklyn-smoker-tuner.js"'), "adapter must not static-import tuner");
});

test("street trees never squash scaleXZ below 75% of scaleY", () => {
  const world = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8"));
  const trees = (world.streetFurniture || []).filter(x => x.type === "tree");
  trees.forEach((raw, i) => {
    const tr = resolveTreePlacementTransform(raw, i, world.street || { width: 11 });
    assert.ok(tr.scaleX >= 0.75 * tr.scaleY, `tree ${i} squashed: ${tr.scaleX} vs ${tr.scaleY}`);
    assert.ok(tr.scaleX > 0.5, `tree ${i} absurdly small: ${tr.scaleX}`);
  });
  const nearFacade = resolveTreeCanopyClearance(5.9, -5, 1.0);
  assert.ok(nearFacade.scaleXZ >= 0.75 * nearFacade.scaleY, `facade tree squashed: ${nearFacade.scaleXZ} vs ${nearFacade.scaleY}`);
  assert.ok(nearFacade.scaleXZ >= 0.78, `facade tree scale floored uniformly: ${nearFacade.scaleXZ}`);
});

test("unnamed procedural people near static GLB slots are suppressed, named/patrol/far kept", () => {
  const people = [
    { position: [5.45, 0, 1] },                                        // unnamed near Frank (6.16,0.65)
    { position: [6.15, 0, 7.6] },                                     // unnamed behind woman_casual (6.18,5.75)
    { id: "named-near-frank", position: [5.5, 0, 0.9] },              // named: kept (skip list handles ids)
    { patrol: true, position: [6.0, 0, 0.7] },                        // patrol: kept
    { position: [-5.9, 0, -18] }                                      // unnamed but far from static slots: kept
  ];
  assert.equal(shouldSuppressUnnamedProceduralNearGlbSlot(people[0]), true);
  assert.equal(shouldSuppressUnnamedProceduralNearGlbSlot(people[1]), true);
  assert.equal(shouldSuppressUnnamedProceduralNearGlbSlot(people[2]), false);
  assert.equal(shouldSuppressUnnamedProceduralNearGlbSlot(people[3]), false);
  const kept = filterUnnamedProceduralPeopleNearGlbSlots(people);
  assert.equal(kept.length, 3);
  assert.ok(kept.includes(people[2]) && kept.includes(people[3]) && kept.includes(people[4]));
  // Real atlantic-ave data: the two known overlaps are removed, count preserved otherwise.
  const world = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8"));
  const filtered = filterUnnamedProceduralPeopleNearGlbSlots(world.people || []);
  const hasNear = (list, x, z) => list.some(p => Math.abs(p.position[0] - x) < 0.01 && Math.abs(p.position[2] - z) < 0.01);
  // [5.45,0,1] carries smoker:true, so the pre-existing skipProceduralIds
  // "smoker" path already suppresses its procedural rig in GLB mode.
  const frankArea = (world.people || []).find(p => Math.abs(p.position[0] - 5.45) < 0.01 && Math.abs(p.position[2] - 1) < 0.01);
  assert.equal(frankArea?.smoker, true, "Frank-adjacent entry is the flagged procedural smoker (skipped via BROOKLYN_GLB_SKIP_PROCEDURAL_IDS)");
  assert.equal(hasNear(filtered, 6.15, 7.6), false, "unnamed NPC behind woman_casual suppressed");
});

test("woman_casual skin tint and distinct outfit clone tinting track owned materials", () => {
  // Skin: warm tint applied once to the shared skin material.
  const skinMat = new THREE.MeshStandardMaterial({ name: "woman_casual_skin" });
  const skinRoot = new THREE.Group();
  skinRoot.add(new THREE.Mesh(new THREE.BufferGeometry(), skinMat));
  assert.equal(applyWomanCasualSkinTint(skinRoot), 1);
  assert.equal(skinMat.color.r, WOMAN_CASUAL_SKIN_TINT[0]);
  assert.equal(applyWomanCasualSkinTint(skinRoot), 0, "second application is a no-op");

  // Pharmacy-style distinct tint: clones top/pants, original untouched, owned tracked.
  const topMat = new THREE.MeshStandardMaterial({ name: "woman_casual_top", color: 0xffffff });
  const pantsMat = new THREE.MeshStandardMaterial({ name: "woman_casual_pants", color: 0xffffff });
  const root = new THREE.Group();
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), topMat));
  root.add(new THREE.Mesh(new THREE.BufferGeometry(), pantsMat));
  const owned = [];
  const cloned = applyDistinctOutfitTint(root, { top: [0.22, 0.28, 0.48], pants: [0.42, 0.44, 0.50] }, owned);
  assert.equal(cloned, 2);
  assert.equal(owned.length, 2, "cloned materials registered for disposal");
  assert.equal(topMat.color.r, 1, "shared prototype material untouched");
  assert.ok(owned[0] !== topMat && owned[0].color.b > owned[0].color.r, "top tint is navy, not red");

  // Café regex expansion: sweater/jean material names tint too.
  const sweaterMat = new THREE.MeshStandardMaterial({ name: "knit_sweater", color: 0xffffff });
  const jeanMat = new THREE.MeshStandardMaterial({ name: "blue_jeans", color: 0xffffff });
  const cafeRoot = new THREE.Group();
  cafeRoot.add(new THREE.Mesh(new THREE.BufferGeometry(), sweaterMat));
  cafeRoot.add(new THREE.Mesh(new THREE.BufferGeometry(), jeanMat));
  const cafeOwned = [];
  const cafeCloned = cloneAndTintMaterials(cafeRoot, { top: [0.2, 0.42, 0.34], pants: [0.3, 0.26, 0.2] }, cafeOwned);
  assert.equal(cafeCloned, 2);
  assert.equal(cafeOwned.length, 2, "cafe cloned materials tracked in ownedResources");
});

test("Frank keeps action-scoped timeScale through updateIdle and IK pulls filter to lips", async () => {
  const castSrc = [
    "brooklyn-cast-glb.js",
    "brooklyn-cast-specs.js",
    "brooklyn-cast-acting.js",
    "brooklyn-cast-materials.js",
    "brooklyn-cast-ik.js"
  ].map(file => fs.readFileSync(path.join(SCENE_DIR, file), "utf8")).join("\n");
  assert.ok(!castSrc.includes("axisX, -0.34"), "backwards left-hand curl removed");
  assert.ok(castSrc.includes("axisX, 0.18"), "relaxed positive left-hand curl present");
  assert.ok(!castSrc.includes("Math.sin(t * 0.42) * 0.06"), "redundant head sway removed");

  const animRoot = await parseGlbWithThree(path.join(MODELS_DIR, "animations.glb"));
  const library = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: { loadOptionalGltf: async () => animRoot }
  });
  await library.load();

  const smokerSpec = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "man_smoker");
  const proto = prepareGlbPrototype(THREE, await parseGlbWithThree(path.join(MODELS_DIR, "man_smoker.glb")), {
    targetHeight: smokerSpec.targetHeight,
    animationLibrary: library,
    defaultClip: smokerSpec.defaultClip
  });
  const smoker = instantiateGlbPedestrian(THREE, proto, {
    x: smokerSpec.worldX, y: 0.18, z: smokerSpec.worldZ, defaultClip: smokerSpec.defaultClip
  });
  const life = attachGlbCharacterLife(THREE, smoker, smokerSpec);
  assert.ok(life?.cigarette && life?.emberMesh);
  assert.equal(smoker.userData.idleTimeScale, SMOKER_LOOP_TIME_SCALE);

  // playClip-scoped 0.52 must survive updateIdle (previously clobbered to 1).
  assert.equal(smoker.userData.playClip("smoking_loop", { loop: true, fadeSeconds: 0, timeScale: 0.52 }), true);
  smoker.userData.updateIdle(0.016, { reducedMotion: false });
  const loopAction = smoker.userData.actionsByName.get("smoking_loop");
  assert.ok(Math.abs(loopAction.timeScale - 0.52) < 1e-9, `timeScale preserved, got ${loopAction.timeScale}`);

  // At the measured inhale peak, IK moves the tan filter closer to the lips.
  loopAction.time = 3.4;
  smoker.userData.mixer.update(0);
  smoker.updateMatrixWorld(true);
  const mouthOf = () => {
    const a = smoker.userData.instance.getObjectByName("oris02").getWorldPosition(new THREE.Vector3());
    const b = smoker.userData.instance.getObjectByName("oris06").getWorldPosition(new THREE.Vector3());
    return a.add(b).multiplyScalar(0.5);
  };
  const filterMesh = life.cigarette.getObjectByName("glb-smoker-filter");
  const beforeDist = filterMesh.getWorldPosition(new THREE.Vector3()).distanceTo(mouthOf());
  life.applyLife(3.4, 0.016, { reducedMotion: false });
  smoker.updateMatrixWorld(true);
  const afterDist = filterMesh.getWorldPosition(new THREE.Vector3()).distanceTo(mouthOf());
  assert.ok(afterDist < beforeDist, `IK must pull filter to lips: before=${beforeDist.toFixed(3)} after=${afterDist.toFixed(3)}`);
  assert.ok(afterDist < 0.12, `filter should land near lips at inhale peak, got ${afterDist.toFixed(3)}`);

  disposeGlbPedestrian(THREE, smoker);
});
