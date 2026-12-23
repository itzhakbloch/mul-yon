import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "../public/vendor/three/build/three.module.js";
import { parseGlbMetrics } from "../tools/check-asset-budget.mjs";
import {
  selectWalkClip,
  configureGlbMaterialAlpha,
  prepareMan1Prototype,
  instantiateMan1Pedestrian,
  disposeMan1Pedestrian,
  computeMan1Moved,
  createMan1PedestrianPlacer
} from "../public/src/three/brooklyn-glb-pedestrian.js";

const ROOT = process.cwd();
const MAN1_GLB = path.join(ROOT, "public/assets/models/brooklyn/man1.glb");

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
  hip.add(thigh);
  root.add(hip);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0], 4));
  geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0], 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial());
  mesh.name = "man1Mesh";
  root.add(mesh);
  mesh.bind(new THREE.Skeleton([hip, thigh]));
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

test("man1.glb exists with valid GLB header and budget metrics", () => {
  assert.ok(fs.existsSync(MAN1_GLB), "man1.glb must exist");
  const buf = fs.readFileSync(MAN1_GLB);
  const metrics = parseGlbMetrics(buf);
  assert.equal(metrics.ok, true, metrics.reason || "parse failed");
  assert.equal(metrics.kind, "glb");
  assert.ok(metrics.maxJoints <= 163, `joints ${metrics.maxJoints}`);
  assert.ok(metrics.triangles <= 8500, `triangles ${metrics.triangles}`);
  assert.ok(metrics.primitives <= 8, `primitives ${metrics.primitives}`);
  assert.ok(metrics.materials <= 8, `materials ${metrics.materials}`);
  assert.ok(metrics.maxTextureDim <= 512, `maxTextureDim ${metrics.maxTextureDim}`);
});

test("man1.glb preserves body/clothes/shoes/hair/eyebrows/eyelashes/eyes and drops teeth_base", () => {
  const gltf = readGlbJson(MAN1_GLB);
  const meshNames = (gltf.meshes || []).map(m => m.name);
  for (const required of [
    "man1Mesh",
    "female_casualsuit01Mesh",
    "shoes05Mesh",
    "afro01Mesh",
    "eyebrow001Mesh",
    "eyelashes01Mesh",
    "low-polyMesh"
  ]) {
    assert.ok(meshNames.includes(required), `missing mesh ${required}`);
  }
  assert.ok(
    !meshNames.some(name => typeof name === "string" && name.includes("teeth_base")),
    "teeth_base must be dropped"
  );
  assert.ok((gltf.materials || []).length >= 5, "expected multiple materials");
  assert.ok((gltf.skins || []).length >= 1, "expected a skin");
  assert.equal((gltf.skins || [])[0].joints.length, 163);
});

test("man1.glb embeds all images and ships at least one animation clip", () => {
  const gltf = readGlbJson(MAN1_GLB);
  for (const image of gltf.images || []) {
    assert.equal(image.uri, undefined, "external image uri found");
    assert.ok(image.bufferView !== undefined, "image must be embedded");
  }
  assert.ok((gltf.animations || []).length >= 1, "expected >= 1 animation clip");
  assert.match(String(gltf.animations[0].name || ""), /walk/i);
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

test("configureGlbMaterialAlpha forces solid BLEND materials OPAQUE and keeps cutouts as MASK", () => {
  // Solid material accidentally exported as BLEND must become OPAQUE (depthWrite on)
  // so transparent road decals cannot render over the character.
  const solidBlend = new THREE.MeshStandardMaterial({ transparent: true });
  solidBlend.name = "male_casualsuit01";
  configureGlbMaterialAlpha(THREE, solidBlend);
  assert.equal(solidBlend.transparent, false);
  assert.equal(solidBlend.depthWrite, true);
  assert.equal(solidBlend.alphaTest, 0);
  assert.equal(solidBlend.side, THREE.FrontSide);

  // Hair/brow/lash cutouts become MASK (alphaTest) with depthWrite on, not BLEND.
  const hairBlend = new THREE.MeshStandardMaterial({ transparent: true });
  hairBlend.name = "mhair02";
  configureGlbMaterialAlpha(THREE, hairBlend);
  assert.equal(hairBlend.transparent, false);
  assert.equal(hairBlend.depthWrite, true);
  assert.equal(hairBlend.alphaTest >= 0.4, true);
  assert.equal(hairBlend.side, THREE.DoubleSide);

  const mask = new THREE.MeshStandardMaterial({ alphaTest: 0.35 });
  mask.name = "eyebrow008";
  configureGlbMaterialAlpha(THREE, mask);
  assert.equal(mask.transparent, false);
  assert.equal(mask.alphaTest, 0.35);
  assert.equal(mask.depthWrite, true);

  const opaque = new THREE.MeshStandardMaterial();
  opaque.name = "1984_man2";
  configureGlbMaterialAlpha(THREE, opaque);
  assert.equal(opaque.transparent, false);
  assert.equal(opaque.alphaTest, 0);
  assert.equal(opaque.depthWrite, true);
});

test("clip mode plays through AnimationMixer and skips procedural bone overrides", () => {
  const { root } = makeSkinnedRoot();
  const clipQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  root.animations = [constantQuaternionClip("WalkCycle", "upperleg01.L", clipQuaternion)];

  const prototype = prepareMan1Prototype(THREE, root);
  assert.equal(prototype.animations.length, 1);
  assert.ok(Math.abs(prototype.scale - 1.75) < 1e-6, `scale ${prototype.scale}`);

  const pedestrian = instantiateMan1Pedestrian(THREE, prototype);
  assert.ok(pedestrian.userData.mixer instanceof THREE.AnimationMixer);
  assert.ok(pedestrian.userData.walkAction, "walk action should be configured");
  assert.equal(pedestrian.userData.hasWalkClip, true);

  pedestrian.userData.updateWalk(0.5, 1, 0.016);
  const bone = pedestrian.userData.instance.getObjectByName("upperleg01.L");
  assert.ok(Math.abs(bone.quaternion.dot(clipQuaternion)) > 0.999, "bone must follow the clip, not the procedural swing");

  const before = bone.quaternion.clone();
  pedestrian.userData.updateWalk(0.5, 0, 0.016);
  assert.ok(bone.quaternion.equals(before), "stopped clip must hold its pose");

  disposeMan1Pedestrian(THREE, pedestrian);
});

test("no-clip fallback keeps non-zero rest poses and restores them when stopped", () => {
  const rest = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.3);
  const { root } = makeSkinnedRoot({ restQuaternion: rest });
  root.animations = [];

  const prototype = prepareMan1Prototype(THREE, root);
  const pedestrian = instantiateMan1Pedestrian(THREE, prototype);
  assert.equal(pedestrian.userData.hasWalkClip, false);
  const bone = pedestrian.userData.instance.getObjectByName("upperleg01.L");
  assert.ok(bone.quaternion.angleTo(rest) < 1e-6, "rest pose must be preserved at setup");

  pedestrian.userData.updateWalk(0.4, 1, 0.016);
  assert.ok(bone.quaternion.angleTo(rest) > 1e-3, "walk offsets must move the bone");

  pedestrian.userData.updateWalk(0, 0, 0.016);
  assert.ok(bone.quaternion.angleTo(rest) < 1e-6, "stopping must restore the captured rest pose");

  disposeMan1Pedestrian(THREE, pedestrian);
});

test("disposeMan1Pedestrian stops action, uncaches root, detaches wrapper, and keeps shared cache resources alive", () => {
  let stopCount = 0;
  let uncacheCount = 0;
  let removedCount = 0;
  let geometryDisposeCount = 0;
  let materialDisposeCount = 0;
  let textureDisposeCount = 0;

  const geometry = { dispose: () => { geometryDisposeCount += 1; } };
  const material = {
    dispose: () => { materialDisposeCount += 1; },
    map: { dispose: () => { textureDisposeCount += 1; } }
  };
  const instance = {
    traverse: callback => { callback({ geometry, material }); }
  };
  const pedestrian = {
    userData: {
      walkAction: { stop: () => { stopCount += 1; } },
      mixer: { uncacheRoot: () => { uncacheCount += 1; } },
      instance
    },
    removeFromParent: () => { removedCount += 1; }
  };

  disposeMan1Pedestrian(THREE, pedestrian);
  disposeMan1Pedestrian(THREE, pedestrian);
  assert.equal(stopCount, 1);
  assert.equal(uncacheCount, 1);
  assert.equal(removedCount, 1);
  assert.equal(geometryDisposeCount, 0, "shared cached geometry must not be disposed");
  assert.equal(materialDisposeCount, 0, "shared cached material must not be disposed");
  assert.equal(textureDisposeCount, 0, "shared cached texture must not be disposed");
});

test("createMan1PedestrianPlacer commits async GLB load promptly without waiting for timeout", async () => {
  const { root } = makeSkinnedRoot();
  const clipQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  root.animations = [constantQuaternionClip("WalkCycle", "upperleg01.L", clipQuaternion)];
  let loadCalls = 0;
  const assetLoader = {
    loadOptionalGltf: () => {
      loadCalls += 1;
      return new Promise(resolve => setTimeout(() => resolve(root), 20));
    }
  };
  const placer = createMan1PedestrianPlacer({ THREE, assetLoader, deviceTier: "desktop" });
  const started = Date.now();
  const prototype = await placer.getPrototype();
  const elapsed = Date.now() - started;
  assert.ok(prototype, "prototype must resolve from async load");
  assert.equal(loadCalls, 1);
  assert.ok(elapsed < 1000, `resolved too slowly (${elapsed}ms)`);

  const pedestrian = await placer.createPedestrian({ x: 1, y: 0.188, z: 2 });
  assert.ok(pedestrian, "createPedestrian must return an instance");
  assert.equal(pedestrian.position.y, 0.188);
  disposeMan1Pedestrian(THREE, pedestrian);
  placer.dispose();
  placer.dispose();
});

test("createMan1PedestrianPlacer resolves null promptly when load returns null", async () => {
  const assetLoader = { loadOptionalGltf: async () => null };
  const placer = createMan1PedestrianPlacer({ THREE, assetLoader, deviceTier: "desktop" });
  const started = Date.now();
  const pedestrian = await placer.createPedestrian();
  const elapsed = Date.now() - started;
  assert.equal(pedestrian, null);
  assert.ok(elapsed < 1000, `null load stalled for ${elapsed}ms`);
  placer.dispose();
});

test("computeMan1Moved tracks displacement independently of p.lastX and pauses walk when stopped", () => {
  const { root } = makeSkinnedRoot();
  const clipQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  root.animations = [constantQuaternionClip("WalkCycle", "upperleg01.L", clipQuaternion)];
  const prototype = prepareMan1Prototype(THREE, root);
  const pedestrian = instantiateMan1Pedestrian(THREE, prototype);
  const person = { currentX: 0, currentZ: 0, lastX: 0, lastZ: 0, strideDistance: 0 };

  computeMan1Moved(pedestrian, person);
  person.currentX = 1;
  person.lastX = 1; // actors.step already reset lastX to currentX
  const moved = computeMan1Moved(pedestrian, person);
  assert.ok(Math.abs(moved - 1) < 1e-6, `moved ${moved} must use tracked previous position`);

  const action = pedestrian.userData.walkAction;
  pedestrian.userData.updateWalk(0.5, moved, 0.016);
  assert.ok(action.timeScale > 0, "walking must set a positive timeScale");
  const tAfterWalk = action.time;
  assert.ok(tAfterWalk > 0, "AnimationMixer must advance while moving");

  const stopped = computeMan1Moved(pedestrian, person);
  assert.equal(stopped, 0);
  pedestrian.userData.updateWalk(0.5, stopped, 0.016);
  assert.equal(action.timeScale, 0, "stopped walker must pause the action");
  assert.equal(action.time, 0, "paused action must reset to relaxed frame-0 idle pose");

  disposeMan1Pedestrian(THREE, pedestrian);
});
