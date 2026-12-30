import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import * as THREE from "../../../../vendor/three/build/three.module.js";
import { parseGlbMetrics } from "../../../../../tools/check-asset-budget.mjs";
import {
  BROOKLYN_ANIMATION_CLIPS,
  BROOKLYN_ANIMATION_LIBRARY_ID,
  createBrooklynAnimationLibrary,
  extractSkeletonRestPose,
  retargetClipToSkeleton
} from "../src/scene/brooklyn-animation-library.js";
import {
  prepareGlbPrototype,
  instantiateGlbPedestrian,
  disposeGlbPedestrian,
  sampleGroundingOffset
} from "../src/scene/brooklyn-glb-pedestrian.js";

const ROOT = process.cwd();
const ANIM_GLB = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/animations.glb");
const WOMAN_CASUAL_GLB = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/woman_casual.glb");
const CLERK_GLB = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/clerk_pharmacy.glb");
const WORKER_GLB = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/man_worker.glb");
const GIRL_GLB = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/girl_kid.glb");
const ELDER_GLB = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/elder_guard.glb");
const SUIT_GLB = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/man_suit.glb");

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

test("animations.glb is an animation-only GLB with all 35 canonical clips, 0 meshes, 0 textures, and 0 external URIs", () => {
  assert.ok(fs.existsSync(ANIM_GLB), "animations.glb must exist");
  const buf = fs.readFileSync(ANIM_GLB);
  const metrics = parseGlbMetrics(buf);
  assert.equal(metrics.ok, true, metrics.reason || "parse failed");
  assert.equal(metrics.meshes, 0, "must embed zero meshes");
  assert.equal(metrics.triangles, 0, "must embed zero triangles");
  assert.equal(metrics.primitives, 0, "must embed zero primitives");
  assert.equal(metrics.materials, 0, "must embed zero materials");
  assert.equal(metrics.textures, 0, "must embed zero textures");
  assert.equal(metrics.images, 0, "must embed zero images");
  assert.equal(metrics.animations, BROOKLYN_ANIMATION_CLIPS.length, "must contain all 35 canonical clips");
  assert.ok(buf.length <= 8388608, `bytes ${buf.length} exceeds 8MB animation_library ceiling`);

  const gltf = readGlbJson(ANIM_GLB);
  for (const img of gltf.images || []) {
    assert.equal(img.uri, undefined, "external image URI forbidden");
  }
  for (const buffer of gltf.buffers || []) {
    assert.equal(buffer.uri, undefined, "external buffer URI forbidden");
  }

  const clipNames = (gltf.animations || []).map(a => a.name);
  for (const expected of BROOKLYN_ANIMATION_CLIPS) {
    assert.ok(clipNames.includes(expected), `missing canonical clip "${expected}"`);
  }
});

test("animations.glb clips have positive durations, finite keyframes, stripped locomotion drift, and intact vertical transitions", async () => {
  const animRoot = await parseGlbWithThree(ANIM_GLB);
  const byName = new Map(animRoot.animations.map(c => [c.name, c]));
  const srcRest = extractSkeletonRestPose(animRoot);
  const armScale = srcRest.armatureScale || 1;

  for (const name of BROOKLYN_ANIMATION_CLIPS) {
    const clip = byName.get(name);
    assert.ok(clip, `clip "${name}" missing after GLTFLoader parse`);
    assert.ok(clip.duration > 0.5, `clip "${name}" duration too short: ${clip.duration}`);
    assert.ok(clip.tracks.length > 20, `clip "${name}" has too few tracks: ${clip.tracks.length}`);
    for (const track of clip.tracks) {
      for (let i = 0; i < track.values.length; i += 1) {
        assert.ok(Number.isFinite(track.values[i]), `non-finite value in ${name}:${track.name}[${i}]`);
      }
    }
  }

  function measurePelvisStartEnd(clip) {
    const clone = animRoot.clone(true);
    const mixer = new THREE.AnimationMixer(clone);
    const action = mixer.clipAction(clip);
    action.play();
    const pelvis = clone.getObjectByName("spine05");
    assert.ok(pelvis, "spine05 missing in animations.glb");
    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    action.time = 0;
    mixer.update(0);
    clone.updateMatrixWorld(true);
    pelvis.getWorldPosition(p0);
    action.time = clip.duration;
    mixer.update(0);
    clone.updateMatrixWorld(true);
    pelvis.getWorldPosition(p1);
    action.stop();
    mixer.uncacheRoot(clone);
    return { p0, p1, horizDrift: Math.hypot(p1.x - p0.x, p1.z - p0.z), dy: p1.y - p0.y };
  }

  for (const walkName of ["walk_neutral", "walk_female", "walk_strut", "walk_sad", "walk_fear", "walk_old_man", "walk_briefcase"]) {
    const { horizDrift } = measurePelvisStartEnd(byName.get(walkName));
    assert.ok(
      horizDrift < 0.08,
      `locomotion clip "${walkName}" retained excessive horizontal drift: ${horizDrift.toFixed(4)}m`
    );
  }

  for (const vertName of ["stand_to_sit", "stand_up", "stand_up_from_floor", "sleep_to_stand_up"]) {
    const { dy } = measurePelvisStartEnd(byName.get(vertName));
    assert.ok(
      Math.abs(dy) > 0.15,
      `vertical transition clip "${vertName}" lost vertical displacement: dy=${dy.toFixed(4)}m (armScale=${armScale})`
    );
  }
});

test("shared animation library loads once and drives standing_idle, bored, sitting, and walk_neutral on the v11 MPFB characters", async () => {
  const animRoot = await parseGlbWithThree(ANIM_GLB);
  let loadCalls = 0;
  const fakeAssetLoader = {
    loadOptionalGltf: async id => {
      assert.equal(id, BROOKLYN_ANIMATION_LIBRARY_ID);
      loadCalls += 1;
      return animRoot;
    }
  };
  const library = createBrooklynAnimationLibrary({ THREE, assetLoader: fakeAssetLoader });
  const [ok1, ok2] = await Promise.all([library.load(), library.load()]);
  assert.equal(ok1, true);
  assert.equal(ok2, true);
  assert.equal(loadCalls, 1, "animations.glb must be loaded ONCE per scene");
  assert.equal(library.listClipNames().length, BROOKLYN_ANIMATION_CLIPS.length);

  // Standing idle & grounding check on woman_casual & clerk_pharmacy.
  for (const [label, file, h] of [["woman_casual", WOMAN_CASUAL_GLB, 1.67], ["clerk_pharmacy", CLERK_GLB, 1.69]]) {
    const root = await parseGlbWithThree(file);
    const proto = prepareGlbPrototype(THREE, root, {
      targetHeight: h,
      animationLibrary: library,
      defaultClip: "standing_idle"
    });
    const npc = instantiateGlbPedestrian(THREE, proto, {
      x: 6.18,
      y: 0.18,
      z: 5.75,
      defaultClip: "standing_idle",
      name: `${label}-pedestrian`
    });
    assert.equal(npc.userData.getActiveClipName(), "standing_idle");
    assert.equal(npc.userData.getAvailableClips().length, BROOKLYN_ANIMATION_CLIPS.length);

    npc.userData.updateIdle(0, { reducedMotion: false });
    npc.updateMatrixWorld(true);
    const shoulder = npc.userData.instance.getObjectByName("upperarm01L");
    const elbow = npc.userData.instance.getObjectByName("lowerarm01L");
    assert.ok(shoulder && elbow, `${label} must have arm bones`);
    const sPos = new THREE.Vector3();
    const ePos = new THREE.Vector3();
    shoulder.getWorldPosition(sPos);
    elbow.getWorldPosition(ePos);
    const armDir = ePos.sub(sPos).normalize();
    assert.ok(armDir.y < -0.75, `${label} standing_idle arm must hang down beside torso, got armDir.y=${armDir.y.toFixed(3)}`);

    assert.equal(npc.userData.playClip("bored"), true);
    assert.equal(npc.userData.getActiveClipName(), "bored");
    assert.equal(npc.userData.playClip("nonexistent_clip"), false);
    disposeGlbPedestrian(THREE, npc);
  }

  // Sitting contact metrics check on elder_guard & man_suit.
  for (const [label, file, h] of [["elder_guard", ELDER_GLB, 1.68], ["man_suit", SUIT_GLB, 1.81]]) {
    const root = await parseGlbWithThree(file);
    const proto = prepareGlbPrototype(THREE, root, {
      targetHeight: h,
      animationLibrary: library,
      defaultClip: "sitting"
    });
    assert.ok(Number.isFinite(proto.seatContactY), `${label} must compute sitting seatContactY`);
    const seated = instantiateGlbPedestrian(THREE, proto, {
      x: 0,
      y: 0.18,
      z: 0,
      defaultClip: "sitting",
      name: `${label}-pedestrian`
    });
    assert.equal(seated.userData.getActiveClipName(), "sitting");
    seated.userData.updateIdle(0.1, { reducedMotion: false, clipName: "sitting" });
    assert.equal(seated.userData.getActiveClipName(), "sitting", `${label} must remain on sitting clip`);
    disposeGlbPedestrian(THREE, seated);
  }

  // Walkers man_worker & girl_kid play walk_neutral and animate legs cleanly.
  for (const [label, file, h] of [["man_worker", WORKER_GLB, 1.78], ["girl_kid", GIRL_GLB, 1.28]]) {
    const charRoot = await parseGlbWithThree(file);
    const proto = prepareGlbPrototype(THREE, charRoot, {
      targetHeight: h,
      animationLibrary: library,
      defaultClip: "walk_neutral"
    });
    const ped = instantiateGlbPedestrian(THREE, proto, {
      x: 5.75,
      y: 0.18,
      z: 0,
      defaultClip: "walk_neutral",
      name: `${label}-pedestrian`
    });
    assert.equal(ped.userData.getActiveClipName(), "walk_neutral", `${label} must start on walk_neutral`);
    const thigh = ped.userData.instance.getObjectByName("upperleg01L");
    assert.ok(thigh, `${label} missing upperleg01L`);
    const q0 = thigh.quaternion.clone();
    ped.userData.updateWalk(0.3, 0.25, 0.2, { groundSpeed: 0.8 });
    const q1 = thigh.quaternion.clone();
    assert.ok(q0.angleTo(q1) > 0.05, `${label} walk_neutral must animate leg bones`);
    assert.ok(Number.isFinite(sampleGroundingOffset(proto.groundingProfile, 0.25)));
    disposeGlbPedestrian(THREE, ped);
  }

  library.dispose();
});

test("retargeted standing_idle, walk_neutral, and sitting remain upright, forward-facing, and low-sway across characters", async () => {
  const animRoot = await parseGlbWithThree(ANIM_GLB);
  const library = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: { loadOptionalGltf: async () => animRoot }
  });
  await library.load();
  const cos25 = Math.cos((25 * Math.PI) / 180);
  const targets = [
    ["man_worker", WORKER_GLB, 1.78],
    ["man_smoker", path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/man_smoker.glb"), 1.80],
    ["elder_guard", ELDER_GLB, 1.68],
    ["baby_stroller", path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/baby_stroller.glb"), 0.72],
    ["old_man_walker", path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/old_man_walker.glb"), 1.68],
    ["clerk_pharmacy", CLERK_GLB, 1.69]
  ];
  for (const [label, file, h] of targets) {
    const proto = prepareGlbPrototype(THREE, await parseGlbWithThree(file), {
      targetHeight: h,
      animationLibrary: library,
      defaultClip: "standing_idle"
    });
    const npc = instantiateGlbPedestrian(THREE, proto, { x: 0, y: 0, z: 0, defaultClip: "standing_idle" });
    const inst = npc.userData.instance;
    const head = inst.getObjectByName("head");
    const pelvis = inst.getObjectByName("spine05");
    const shL = inst.getObjectByName("upperarm01L");
    const shR = inst.getObjectByName("upperarm01R");
    const footL = inst.getObjectByName("footL");
    const footR = inst.getObjectByName("footR");
    const inv = new THREE.Matrix4();
    for (const [clipName, maxSwayX] of [["standing_idle", 0.025], ["walk_neutral", 0.06], ["sitting", 0.025]]) {
      const clip = npc.userData.clipsByName.get(clipName);
      assert.ok(clip, `${label} missing ${clipName}`);
      const action = npc.userData.mixer.clipAction(clip);
      action.reset().play();
      let minX = Infinity;
      let maxX = -Infinity;
      for (const frac of [0, 0.25, 0.5, 0.75]) {
        action.time = frac * clip.duration;
        npc.userData.mixer.update(0);
        npc.updateMatrixWorld(true);
        inv.copy(npc.matrixWorld).invert();
        const hp = head.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const pp = pelvis.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const fl = footL.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const fr = footR.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        assert.ok(hp.y > pp.y && pp.y > Math.min(fl.y, fr.y), `${label}:${clipName}@${frac} must stay upright`);
        const left = shL.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)
          .sub(shR.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)).normalize();
        const up = hp.clone().sub(pp).normalize();
        const fwd = new THREE.Vector3().crossVectors(left, up).normalize();
        assert.ok(fwd.z >= cos25, `${label}:${clipName}@${frac} fwd.z=${fwd.z.toFixed(3)} < ${cos25.toFixed(3)}`);
      }
      for (let k = 0; k < 24; k += 1) {
        action.time = (k / 24) * clip.duration;
        npc.userData.mixer.update(0);
        npc.updateMatrixWorld(true);
        const px = pelvis.getWorldPosition(new THREE.Vector3()).x;
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
      }
      assert.ok(maxX - minX <= maxSwayX, `${label}:${clipName} spanX=${(maxX - minX).toFixed(4)}m > ${maxSwayX}m`);
      action.stop();
    }
    disposeGlbPedestrian(THREE, npc);
  }
});

test("Stage 4A: animation library retargets lazily per (targetRest, clipName) and caches results", async () => {
  const animRoot = await parseGlbWithThree(ANIM_GLB);
  const retargetedLog = [];
  const library = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: { loadOptionalGltf: async () => animRoot },
    retargetFn: (threeMod, clip, srcRest, tgtRest) => {
      retargetedLog.push(clip.name);
      return retargetClipToSkeleton(threeMod, clip, srcRest, tgtRest);
    }
  });
  assert.equal(await library.load(), true);

  const workerRoot = await parseGlbWithThree(WORKER_GLB);
  const clerkRoot = await parseGlbWithThree(CLERK_GLB);
  const restA = extractSkeletonRestPose(workerRoot);
  const restB = extractSkeletonRestPose(clerkRoot);

  // getAllClipsForTarget returns a lazy Map with zero eager retargets.
  const lazyMapA = library.getAllClipsForTarget(restA);
  assert.ok(lazyMapA instanceof Map);
  assert.equal(lazyMapA.size, BROOKLYN_ANIMATION_CLIPS.length);
  assert.equal([...lazyMapA.keys()].length, BROOKLYN_ANIMATION_CLIPS.length);
  assert.equal(lazyMapA.has("bored"), true);
  assert.equal(lazyMapA.has("nonexistent_clip"), false);
  assert.equal(library.getRetargetStats().retargetCalls, 0);
  assert.deepEqual(retargetedLog, []);

  // First request retargets once; repeat request hits cache and returns identical object.
  const walkA1 = lazyMapA.get("walk_neutral");
  const walkA2 = library.getClipForTarget("walk_neutral", restA);
  assert.ok(walkA1);
  assert.equal(walkA1, walkA2);
  assert.equal(library.getRetargetStats().retargetCalls, 1);
  assert.equal(library.getRetargetStats().cacheHits, 1);

  // Second distinct target skeleton retargets independently.
  const walkB = library.getClipForTarget("walk_neutral", restB);
  assert.ok(walkB);
  assert.notEqual(walkA1, walkB);
  assert.equal(library.getRetargetStats().retargetCalls, 2);

  // Real prepareGlbPrototype + instantiateGlbPedestrian only retargets the requested clips.
  const protoLibrary = createBrooklynAnimationLibrary({
    THREE,
    assetLoader: { loadOptionalGltf: async () => animRoot }
  });
  await protoLibrary.load();
  const proto = prepareGlbPrototype(THREE, clerkRoot, {
    targetHeight: 1.69,
    animationLibrary: protoLibrary,
    defaultClip: "standing_idle"
  });
  const npc = instantiateGlbPedestrian(THREE, proto, {
    x: 0, y: 0, z: 0, defaultClip: "standing_idle"
  });
  const statsBefore = protoLibrary.getRetargetStats();
  assert.equal(statsBefore.totalClips, BROOKLYN_ANIMATION_CLIPS.length);
  assert.ok(
    statsBefore.retargetCalls > 0 && statsBefore.retargetCalls < 5,
    `expected < 5 lazy retargets on load, got ${statsBefore.retargetCalls}`
  );
  assert.equal(npc.userData.getAvailableClips().length, BROOKLYN_ANIMATION_CLIPS.length);
  // Requesting an unrequested clip triggers exactly one lazy retarget.
  assert.equal(npc.userData.playClip("hip_hop_dancing"), true);
  assert.equal(protoLibrary.getRetargetStats().retargetCalls, statsBefore.retargetCalls + 1);
  // Re-playing hits the cache with zero additional retargets.
  assert.equal(npc.userData.playClip("hip_hop_dancing"), true);
  assert.equal(protoLibrary.getRetargetStats().retargetCalls, statsBefore.retargetCalls + 1);

  disposeGlbPedestrian(THREE, npc);
  library.dispose();
  protoLibrary.dispose();
});

test('animation library clears a failed load latch and retries with backoff (fail once then succeed)', async () => {
  let calls = 0;
  const loader = {
    async loadOptionalGltf() {
      calls += 1;
      if (calls === 1) throw new Error('transient');
      return { animations: [{ name: 'idle', tracks: [], duration: 1 }] };
    }
  };
  const library = createBrooklynAnimationLibrary({ THREE: { AnimationClip: class {} }, assetLoader: loader });
  const realNow = Date.now;
  let now = 1000;
  Date.now = () => now;
  try {
    assert.equal(await library.load(), false);
    assert.equal(calls, 1);
    // Immediate retry is bounded by backoff.
    assert.equal(await library.load(), false);
    assert.equal(calls, 1);
    // After backoff window, a retry is allowed and can succeed.
    now += 5000;
    assert.equal(await library.load(), true);
    assert.equal(calls, 2);
    assert.equal(library.isLoaded(), true);
    // Loaded state stays cached.
    assert.equal(await library.load(), true);
    assert.equal(calls, 2);
  } finally {
    Date.now = realNow;
    library.dispose();
  }
});
