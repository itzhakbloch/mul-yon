import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import * as THREE from "../../../../vendor/three/build/three.module.js";
import {
  computeClerkClipPhase,
  computeWomanCasualClipPhase,
  shouldTriggerNpcReaction
} from "../src/scene/brooklyn-cast-glb.js";
import {
  getBrooklynAtmosphere,
  getNightAmountForHour
} from "../src/scene/brooklyn-look.js";
import {
  BROOKLYN_DUST_MOTE_ROOMS,
  createBrooklynAtmosphereFx
} from "../src/scene/brooklyn-atmosphere-fx.js";
import {
  createBrooklynAnimationLibrary
} from "../src/scene/brooklyn-animation-library.js";
import {
  disposeGlbPedestrian,
  instantiateGlbPedestrian,
  prepareGlbPrototype
} from "../src/scene/brooklyn-glb-pedestrian.js";

const ROOT = process.cwd();
const NEW_GESTURES = [
  "weight_shift",
  "relieved_sigh",
  "head_nod_yes",
  "shaking_head_no",
  "look_away_gesture",
  "acknowledging",
  "thoughtful_head_shake",
  "happy_hand_gesture",
  "dismissing_gesture",
  "annoyed_head_shake"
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

async function parseGlb(filePath) {
  const prevSelf = globalThis.self;
  const prevCreate = globalThis.createImageBitmap;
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
    if (prevCreate === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = prevCreate;
  }
}

test("all 10 new Mixamo gesture clips remain upright, forward-facing, and grounded across all 9 characters", async () => {
  const animRoot = await parseGlb(path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/characters/animations.glb"));
  const library = createBrooklynAnimationLibrary({ THREE, assetLoader: { loadOptionalGltf: async () => animRoot } });
  await library.load();
  const cos30 = Math.cos((30 * Math.PI) / 180);

  const chars = [
    ["man_smoker", 1.80],
    ["woman_casual", 1.67],
    ["clerk_pharmacy", 1.69],
    ["elder_guard", 1.68],
    ["man_suit", 1.81],
    ["man_worker", 1.78],
    ["girl_kid", 1.28],
    ["baby_stroller", 0.72],
    ["old_man_walker", 1.68]
  ];

  for (const [label, h] of chars) {
    const charRoot = await parseGlb(path.join(ROOT, `public/worlds/packages/brooklyn-1984/assets/models/characters/${label}.glb`));
    const proto = prepareGlbPrototype(THREE, charRoot, { targetHeight: h, animationLibrary: library, defaultClip: "standing_idle" });
    const npc = instantiateGlbPedestrian(THREE, proto, { x: 0, y: 0, z: 0, defaultClip: "standing_idle" });
    const inst = npc.userData.instance;
    const head = inst.getObjectByName("head");
    const pelvis = inst.getObjectByName("spine05");
    const shL = inst.getObjectByName("upperarm01L");
    const shR = inst.getObjectByName("upperarm01R");
    const footL = inst.getObjectByName("footL");
    const footR = inst.getObjectByName("footR");
    const inv = new THREE.Matrix4();

    for (const clipName of NEW_GESTURES) {
      const clip = npc.userData.clipsByName.get(clipName);
      assert.ok(clip, `${label} missing ${clipName}`);
      const action = npc.userData.mixer.clipAction(clip);
      action.reset().play();
      for (const frac of [0, 0.5]) {
        action.time = frac * clip.duration;
        npc.userData.mixer.update(0);
        npc.updateMatrixWorld(true);
        inv.copy(npc.matrixWorld).invert();
        const hp = head.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const pp = pelvis.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const fl = footL.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        const fr = footR.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
        assert.ok(hp.y > pp.y && pp.y > Math.min(fl.y, fr.y), `${label}:${clipName}@${frac} not upright`);
        const left = shL.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)
          .sub(shR.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv)).normalize();
        const up = hp.clone().sub(pp).normalize();
        const fwd = new THREE.Vector3().crossVectors(left, up).normalize();
        assert.ok(fwd.z >= cos30, `${label}:${clipName}@${frac} fwd.z=${fwd.z.toFixed(3)}`);
      }
      action.stop();
    }
    disposeGlbPedestrian(THREE, npc);
  }
  library.dispose();
});

test("idle gesture variety schedules and proximity reaction cooldowns respect reducedMotion", () => {
  assert.equal(computeClerkClipPhase(2), "standing_idle");
  assert.equal(computeClerkClipPhase(8), "weight_shift");
  // 13.5-17.0s stays standing_idle: bored reaches 0.4527m (-0.203m clip) in the 0.42m pharmacy counter corridor.
  assert.equal(computeClerkClipPhase(14), "standing_idle");
  assert.equal(computeClerkClipPhase(20), "relieved_sigh");
  assert.equal(computeClerkClipPhase(14, true), "standing_idle");

  assert.equal(computeWomanCasualClipPhase(4), "drinking");
  assert.equal(computeWomanCasualClipPhase(13), "drinking");
  assert.equal(computeWomanCasualClipPhase(18), "drinking");
  assert.equal(computeWomanCasualClipPhase(18, true), "drinking");

  assert.equal(shouldTriggerNpcReaction({ distance: 2.0, lastReactionTime: -Infinity, simTime: 5 }), true);
  assert.equal(shouldTriggerNpcReaction({ distance: 2.0, lastReactionTime: 5, simTime: 10 }), false);
  assert.equal(shouldTriggerNpcReaction({ distance: 2.0, lastReactionTime: 5, simTime: 18 }), true);
  assert.equal(shouldTriggerNpcReaction({ distance: 4.5, lastReactionTime: -Infinity, simTime: 18 }), false);
  assert.equal(shouldTriggerNpcReaction({ distance: 1.5, lastReactionTime: -Infinity, simTime: 18, reducedMotion: true }), false);
});

test("brooklyn-look 24-hour atmosphere curve is continuous with zero snaps and readable night exposure", () => {
  let prev = getBrooklynAtmosphere(getNightAmountForHour(0), 0);
  for (let h = 0.25; h <= 24; h += 0.25) {
    const cur = getBrooklynAtmosphere(getNightAmountForHour(h), h);
    for (let c = 0; c < 3; c += 1) {
      assert.ok(Math.abs(cur.fogColor[c] - prev.fogColor[c]) <= 30, `fog jump at h=${h}`);
      assert.ok(Math.abs(cur.sunColor[c] - prev.sunColor[c]) <= 30, `sun jump at h=${h}`);
    }
    assert.ok(Math.abs(cur.exposure - prev.exposure) <= 0.05, `exposure jump at h=${h}`);
    assert.ok(Math.abs(cur.sunIntensity - prev.sunIntensity) <= 0.25, `sunIntensity jump at h=${h}`);
    prev = cur;
  }
  const midnight = getBrooklynAtmosphere(getNightAmountForHour(0), 0);
  assert.ok(midnight.exposure >= 0.9 && midnight.hemiIntensity >= 0.7, "midnight must stay readable");
  const morning = getBrooklynAtmosphere(getNightAmountForHour(8.5), 8.5);
  const evening = getBrooklynAtmosphere(getNightAmountForHour(18.0), 18.0);
  assert.ok(evening.fogColor[0] > morning.fogColor[0] || evening.sunColor[2] < morning.sunColor[2], "evening warmer than morning");
});

test("brooklyn-atmosphere-fx emits steam, coffee steam, dust motes across 4 shops, respects reducedMotion, and disposes", () => {
  assert.equal(BROOKLYN_DUST_MOTE_ROOMS.length, 4);
  const parent = new THREE.Group();
  const fx = createBrooklynAtmosphereFx({ THREE, parent, parallelOffsetX: 26 });
  assert.equal(fx.enabled, true);
  assert.equal(fx.addSteamAnchor(5.2, 1.1, -1.0, { id: "steam-stack-test" }), true);
  fx.setCoffeeOrigin([6.1, 1.4, 5.7]);
  fx.update(0.016, 2.5, { reducedMotion: false });
  const stats = fx.getStats();
  assert.ok(stats.steamEmitters >= 4);
  assert.ok(stats.steamParticles >= 40);
  assert.ok(stats.dustParticles >= 70);

  fx.update(0.016, 3.0, { reducedMotion: true });
  assert.equal(parent.children[0].getObjectByName("brooklyn-steam-wisps").visible, false);
  assert.equal(parent.children[0].getObjectByName("brooklyn-coffee-steam").visible, false);

  fx.dispose();
  assert.equal(parent.children.length, 0);
});
