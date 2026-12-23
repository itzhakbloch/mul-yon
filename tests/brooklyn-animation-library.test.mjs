import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import * as THREE from "../public/vendor/three/build/three.module.js";
import { parseGlbMetrics } from "../tools/check-asset-budget.mjs";
import {
  BROOKLYN_ANIMATION_CLIPS,
  BROOKLYN_ANIMATION_LIBRARY_ID,
  createBrooklynAnimationLibrary,
  extractSkeletonRestPose
} from "../public/src/three/brooklyn-animation-library.js";
import {
  prepareGlbPrototype,
  instantiateGlbPedestrian,
  disposeGlbPedestrian,
  sampleGroundingOffset
} from "../public/src/three/brooklyn-glb-pedestrian.js";

const ROOT = process.cwd();
const ANIM_GLB = path.join(ROOT, "public/assets/models/brooklyn/animations.glb");
const MAN1_GLB = path.join(ROOT, "public/assets/models/brooklyn/man1.glb");
const MAN2_GLB = path.join(ROOT, "public/assets/models/brooklyn/1984_man2.glb");
const FEMALE1_GLB = path.join(ROOT, "public/assets/models/brooklyn/1984_female1.glb");

let gltfLoaderPromise = null;
async function getGltfLoader() {
  if (!gltfLoaderPromise) {
    const threeUrl = pathToFileURL(path.join(ROOT, "public/vendor/three/build/three.module.js")).href;
    const hook = `export async function resolve(spec, ctx, next) { if (spec === "three") return { url: ${JSON.stringify(threeUrl)}, shortCircuit: true }; return next(spec, ctx); }`;
    register(`data:text/javascript,${encodeURIComponent(hook)}`);
    gltfLoaderPromise = import("../public/vendor/three/examples/jsm/loaders/GLTFLoader.js")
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

test("animations.glb is an animation-only GLB with all 16 canonical clips, 0 meshes, 0 textures, and 0 external URIs", () => {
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
  assert.equal(metrics.animations, BROOKLYN_ANIMATION_CLIPS.length, "must contain all 16 canonical clips");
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

  // Helper: evaluate actual world-space pelvis (spine05) position at start & end of clip.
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

  for (const walkName of ["walk_neutral", "walk_female", "walk_strut", "walk_sad", "walk_fear"]) {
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

test("shared animation library loads once and drives female1 (standing_idle), man1 & man2 (walk_neutral), plus Smart Object clips", async () => {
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

  // 1984_female1: standing_idle lowers arms from A-pose and keeps boots grounded.
  const femaleRoot = await parseGlbWithThree(FEMALE1_GLB);
  const femaleProto = prepareGlbPrototype(THREE, femaleRoot, {
    targetHeight: 1.75,
    animationLibrary: library,
    defaultClip: "standing_idle"
  });
  const female = instantiateGlbPedestrian(THREE, femaleProto, {
    x: 6.2,
    y: 0.18,
    z: -17.4,
    defaultClip: "standing_idle",
    name: "1984_female1-pedestrian"
  });
  assert.equal(female.userData.getActiveClipName(), "standing_idle");
  assert.equal(female.userData.getAvailableClips().length, BROOKLYN_ANIMATION_CLIPS.length);

  female.userData.updateIdle(0, { reducedMotion: false });
  female.updateMatrixWorld(true);
  const fShoulder = female.userData.instance.getObjectByName("upperarm01L");
  const fElbow = female.userData.instance.getObjectByName("lowerarm01L");
  assert.ok(fShoulder && fElbow, "female1 must have arm bones");
  const sPos = new THREE.Vector3();
  const ePos = new THREE.Vector3();
  fShoulder.getWorldPosition(sPos);
  fElbow.getWorldPosition(ePos);
  const armDir = ePos.sub(sPos).normalize();
  // In standing_idle, upper arm hangs sharply downward (armDir.y < -0.75), never wide A-pose (~-0.70 or flatter).
  assert.ok(armDir.y < -0.75, `female1 standing_idle arm must hang down beside torso, got armDir.y=${armDir.y.toFixed(3)}`);

  // Check female1 boot soles stay grounded near sidewalk y=0.18.
  const v = new THREE.Vector3();
  let fMinY = Infinity;
  female.traverse(node => {
    if (node.isSkinnedMesh && /boot|shoe/i.test(node.name)) {
      node.skeleton.update();
      const pos = node.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        v.fromBufferAttribute(pos, i);
        node.applyBoneTransform(i, v);
        v.applyMatrix4(node.matrixWorld);
        if (v.y < fMinY) fMinY = v.y;
      }
    }
  });
  assert.ok(Math.abs(fMinY - 0.18) <= 0.015, `female1 bootMinY=${fMinY.toFixed(4)} deviates from 0.18`);

  // Verify Smart Object clip switching works cleanly on female1.
  assert.equal(female.userData.playClip("sitting"), true);
  assert.equal(female.userData.getActiveClipName(), "sitting");
  assert.equal(female.userData.playClip("laughing"), true);
  assert.equal(female.userData.getActiveClipName(), "laughing");
  assert.equal(female.userData.playClip("nonexistent_clip"), false);
  disposeGlbPedestrian(THREE, female);

  // man1 (163 joints) & 1984_man2 (137 joints): both play walk_neutral cleanly.
  for (const [label, file] of [["man1", MAN1_GLB], ["1984_man2", MAN2_GLB]]) {
    const charRoot = await parseGlbWithThree(file);
    const proto = prepareGlbPrototype(THREE, charRoot, {
      targetHeight: 1.75,
      animationLibrary: library,
      defaultClip: "walk_neutral"
    });
    const ped = instantiateGlbPedestrian(THREE, proto, {
      x: 5.9,
      y: 0.18,
      z: 10,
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
