import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { register } from "node:module";
import { pathToFileURL } from "node:url";
import * as THREE from "../public/vendor/three/build/three.module.js";
import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import { parseGlbMetrics } from "../tools/check-asset-budget.mjs";
import {
  BROOKLYN_GLB_PEDESTRIAN_IDS,
  PEDESTRIAN_STEER_DEFAULTS,
  selectWalkClip,
  configureGlbMaterialAlpha,
  normalizeBoneName,
  sampleGroundingOffset,
  prepareGlbPrototype,
  prepareMan1Prototype,
  instantiateGlbPedestrian,
  instantiateMan1Pedestrian,
  disposeMan1Pedestrian,
  computeMan1Moved,
  createMan1PedestrianPlacer,
  collectSidewalkObstacles,
  createGlbPedestrianSteerer,
  stepGlbPedestrianSteerer
} from "../public/src/three/brooklyn-glb-pedestrian.js";
import { buildActors } from "../public/src/three/brooklyn-actors.js";
import { buildStreetProps, computeTreePitLayout } from "../public/src/three/brooklyn-street-props.js";
import { createBrooklynSceneAdapter } from "../public/src/three/brooklyn-scene-adapter.js";
import { buildPatrolObstacles, createPatrolStates, stepPatrolStates } from "../public/src/patrol.js";

const ROOT = process.cwd();
const MAN1_GLB = path.join(ROOT, "public/assets/models/brooklyn/man1.glb");
const MAN2_GLB = path.join(ROOT, "public/assets/models/brooklyn/1984_man2.glb");
const FEMALE1_GLB = path.join(ROOT, "public/assets/models/brooklyn/1984_female1.glb");
const ATLANTIC_AVE = path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const GREENPOINT = path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");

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

test("cloneSkinned binds every instance to its own cloned skeleton, not the prototype", () => {
  const { root } = makeSkinnedRoot();
  const prototype = prepareMan1Prototype(THREE, root);
  const first = instantiateMan1Pedestrian(THREE, prototype);
  const second = instantiateMan1Pedestrian(THREE, prototype);

  const firstMesh = [];
  first.traverse(node => { if (node.isSkinnedMesh) firstMesh.push(node); });
  const secondMesh = [];
  second.traverse(node => { if (node.isSkinnedMesh) secondMesh.push(node); });

  assert.ok(firstMesh.length > 0 && secondMesh.length > 0);
  assert.notEqual(firstMesh[0].skeleton.bones[0], secondMesh[0].skeleton.bones[0], "instances must not share skeleton bones");
  assert.notEqual(firstMesh[0].skeleton.bones[0], prototype.skinnedMesh.skeleton.bones[0], "instance must not reuse prototype bones");

  for (const wrapper of [first, second]) {
    let mesh = null;
    wrapper.traverse(node => { if (node.isSkinnedMesh && !mesh) mesh = node; });
    for (const bone of mesh.skeleton.bones) {
      let node = bone;
      let inside = false;
      while (node) { if (node === wrapper) { inside = true; break; } node = node.parent; }
      assert.equal(inside, true, `bone ${bone.name} must live under its own wrapper`);
    }
  }

  disposeMan1Pedestrian(THREE, first);
  disposeMan1Pedestrian(THREE, second);
});

test("normalizeBoneName matches MakeHuman bone names after GLTFLoader sanitization", () => {
  assert.equal(normalizeBoneName("upperleg01.L"), normalizeBoneName("upperleg01L"));
  assert.equal(normalizeBoneName("upperarm01.R"), normalizeBoneName("upperarm01R"));
  assert.notEqual(normalizeBoneName("upperleg01.L"), normalizeBoneName("upperleg01.R"));
});

test("WalkCycle advances skeleton bone transforms between frames", () => {
  const { root } = makeSkinnedRoot();
  const q0 = new THREE.Quaternion();
  const q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.6);
  const track = new THREE.QuaternionKeyframeTrack(
    "upperleg01.L.quaternion",
    [0, 1],
    [q0.x, q0.y, q0.z, q0.w, q1.x, q1.y, q1.z, q1.w]
  );
  root.animations = [new THREE.AnimationClip("WalkCycle", 1, [track])];

  const prototype = prepareMan1Prototype(THREE, root);
  const pedestrian = instantiateMan1Pedestrian(THREE, prototype);
  const bone = pedestrian.userData.instance.getObjectByName("upperleg01.L");
  const before = bone.quaternion.clone();
  pedestrian.userData.updateWalk(0.5, 1, 0.25);
  const after = bone.quaternion.clone();
  assert.ok(before.angleTo(after) > 1e-3, "mixer must advance the skeleton over time");
  pedestrian.userData.updateWalk(0.5, 1, 0.25);
  assert.ok(after.angleTo(bone.quaternion) > 1e-3, "second update must keep advancing");
  disposeMan1Pedestrian(THREE, pedestrian);
});

test("configureGlbMaterialAlpha keeps the eye/cornea as MASK, solid parts OPAQUE, hair cutout, and clamps chrome PBR", () => {
  const cornea = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.9 });
  cornea.name = "high-poly";
  cornea.specularColor.setRGB(2, 2, 2);
  configureGlbMaterialAlpha(THREE, cornea);
  assert.equal(cornea.transparent, false);
  assert.ok(cornea.alphaTest >= 0.5, "cornea must be MASK, never a solid opaque shell");
  assert.equal(cornea.depthWrite, true);
  assert.equal(cornea.metalness, 0, "character materials are dielectric");
  assert.deepEqual(cornea.specularColor.toArray(), [1, 1, 1], "specular boost must be clamped");

  const body = new THREE.MeshPhysicalMaterial({ metalness: 1 });
  body.name = "1984_man2";
  configureGlbMaterialAlpha(THREE, body);
  assert.equal(body.transparent, false);
  assert.equal(body.alphaTest, 0);
  assert.equal(body.depthWrite, true);

  const hair = new THREE.MeshStandardMaterial({ transparent: true });
  hair.name = "mhair02";
  configureGlbMaterialAlpha(THREE, hair);
  assert.equal(hair.transparent, false);
  assert.ok(hair.alphaTest > 0);
  assert.equal(hair.side, THREE.DoubleSide);
});

test("man1/man2 patrol bindings stay on distinct sidewalks and man1 hides during loop cooldown", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const patrolPeople = (world.people || []).filter(person => person.patrol);
  const states = createPatrolStates(patrolPeople, world);
  const obstacles = buildPatrolObstacles(world);
  const man1 = states.find(state => state.id === "patrol-walker-1");
  const man2 = states.find(state => state.id === "patrol-walker-2");
  assert.ok(man1 && man2, "both GLB walkers must bind to a patrol");
  assert.ok(man1.currentX < -5 && man2.currentX > 5, `opposite sidewalks ${man1.currentX}/${man2.currentX}`);

  let man1HiddenSeen = false;
  let man1Respawned = false;
  for (let step = 0; step < 30 * 100; step += 1) {
    stepPatrolStates(states, obstacles, [0, 1.6, 0], 1 / 30, 20);
    // Gutter sidesteps may leave the curb, but never the sidewalk vicinity or
    // the road center where the double yellow lines are.
    assert.ok(Math.abs(man1.currentX) > 4, `man1 left the sidewalk: ${man1.currentX}`);
    assert.ok(Math.abs(man2.currentX) > 5, `man2 left the right sidewalk: ${man2.currentX}`);
    assert.ok(Math.abs(man1.currentX - man2.currentX) > 2, "walkers must never overlap");
    if (man1.hidden) man1HiddenSeen = true;
    else if (man1HiddenSeen) man1Respawned = true;
  }
  assert.equal(man1HiddenSeen, true, "man1 must disappear during loop cooldown");
  assert.equal(man1Respawned, true, "man1 must respawn after loop cooldown");
});

test("buildActors skips procedural meshes for registered GLB pedestrian IDs while keeping patrol simulation and other residents", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const parent = new THREE.Group();
  const scene = new THREE.Scene();
  const skipIds = new Set(BROOKLYN_GLB_PEDESTRIAN_IDS);
  const actors = buildActors({
    THREE,
    parent,
    scene,
    data: world,
    streetSurfaceY: () => 0.18,
    contactShadowMaterial: new THREE.MeshBasicMaterial({ transparent: true }),
    contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
    skipProceduralIds: skipIds
  });

  const matchingObjects = [];
  parent.traverse(object => {
    const id = object?.userData?.patrolId || object?.userData?.personId;
    if (id && skipIds.has(id)) matchingObjects.push(id);
  });
  assert.deepEqual(matchingObjects, [], "zero procedural actor meshes should be spawned for GLB slots");

  const patrolIds = actors.patrolPeople.map(p => p.id);
  assert.ok(patrolIds.includes("patrol-walker-1"), "patrol-walker-1 simulation must remain active");
  assert.ok(patrolIds.includes("patrol-walker-2"), "patrol-walker-2 simulation must remain active");
  assert.ok(patrolIds.includes("patrol-walker-4"), "non-GLB patrol must remain active");

  let walker4RigFound = false;
  parent.traverse(object => {
    if (object?.userData?.patrolId === "patrol-walker-4") walker4RigFound = true;
  });
  assert.equal(walker4RigFound, true, "non-GLB patrol-walker-4 must keep its procedural rig");

  // Stepping actors with null rigs for GLB slots must succeed cleanly.
  actors.step({
    eyePos: [0, 1.6, 0],
    dt: 0.05,
    clockHour: 10,
    simTime: 0.5,
    reducedMotion: false,
    mode: "exterior"
  });
});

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

test("createBrooklynSceneAdapter spawns zero procedural meshes for GLB slots in default Three.js mode", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const previousDocument = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  let adapter = null;
  try {
    adapter = createBrooklynSceneAdapter({
      THREE,
      CANNON,
      Sky: null,
      renderer: null,
      data: world
    });
    const live = adapter.getLiveState();
    assert.equal(live.proceduralMatchesForGlbSlots, 0, "default Three.js adapter must have zero procedural GLB-slot duplicates");
    const skipIds = new Set(BROOKLYN_GLB_PEDESTRIAN_IDS);
    const hits = [];
    adapter.scene.traverse(object => {
      const id = object?.userData?.patrolId || object?.userData?.personId;
      if (id && skipIds.has(id)) hits.push(id);
    });
    assert.deepEqual(hits, [], "scene scan must find zero procedural actor meshes for patrol-walker-1/2/3");
  } finally {
    adapter?.dispose();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("sampleGroundingOffset wraps and linearly interpolates grounding profile samples", () => {
  assert.equal(sampleGroundingOffset(null, 0.5), 0);
  assert.equal(sampleGroundingOffset([], 0.5), 0);
  const profile = new Float32Array([0.0, 0.02, 0.01, 0.03]);
  assert.ok(Math.abs(sampleGroundingOffset(profile, 0) - 0.0) < 1e-6);
  assert.ok(Math.abs(sampleGroundingOffset(profile, 0.25) - 0.02) < 1e-6);
  assert.ok(Math.abs(sampleGroundingOffset(profile, 0.125) - 0.01) < 1e-6);
  assert.ok(Math.abs(sampleGroundingOffset(profile, 1.25) - 0.02) < 1e-6);
  assert.ok(Math.abs(sampleGroundingOffset(profile, -0.25) - 0.03) < 1e-6);
});

test("1984_man2.glb grounding keeps animated shoe soles within 0.005m of y=0.18, adds contact shadow, and matches stride timeScale", async () => {
  const threeUrl = pathToFileURL(path.join(ROOT, "public/vendor/three/build/three.module.js")).href;
  const hook = `export async function resolve(spec, ctx, next) { if (spec === "three") return { url: ${JSON.stringify(threeUrl)}, shortCircuit: true }; return next(spec, ctx); }`;
  register(`data:text/javascript,${encodeURIComponent(hook)}`);
  const { GLTFLoader } = await import("../public/vendor/three/examples/jsm/loaders/GLTFLoader.js");

  const prevSelf = globalThis.self;
  const prevCreateImageBitmap = globalThis.createImageBitmap;
  if (!globalThis.self) globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });

  try {
    const buf = fs.readFileSync(MAN2_GLB);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => loader.parse(ab, "", resolve, reject));
    const root = gltf.scene;
    root.animations = gltf.animations || [];

    const proto = prepareGlbPrototype(THREE, root, { targetHeight: 1.75 });
    assert.ok(proto.groundingProfile && proto.groundingProfile.length >= 12, "grounding profile must be baked");
    assert.ok(proto.strideDisplacement > 0.4 && proto.strideDisplacement < 1.2, `unexpected strideDisplacement ${proto.strideDisplacement}`);
    assert.ok(proto.naturalStrideSpeed > 0.4 && proto.naturalStrideSpeed < 1.2, `unexpected naturalStrideSpeed ${proto.naturalStrideSpeed}`);

    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    const shadowMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6 });
    let disposedGeo = 0;
    let disposedMat = 0;
    shadowGeo.dispose = () => { disposedGeo += 1; };
    shadowMat.dispose = () => { disposedMat += 1; };

    const ped = instantiateGlbPedestrian(THREE, proto, {
      x: 5.9,
      y: 0.18,
      z: 10,
      name: "1984_man2-pedestrian",
      contactShadowMaterial: shadowMat,
      contactShadowGeometry: shadowGeo
    });
    assert.equal(ped.userData.hasContactShadow, true);
    const shadow = ped.getObjectByName("glb-contact-shadow");
    assert.ok(shadow, "contact shadow disc must exist under GLB pedestrian");
    assert.ok(Math.abs(shadow.position.y - 0.005) < 1e-6);

    // Confirm actual animated shoe-sole world minY sits within 0.005m of y=0.18 across WalkCycle.
    const action = ped.userData.walkAction;
    const dur = action.getClip().duration;
    const v = new THREE.Vector3();
    for (let f = 0; f <= 24; f += 1) {
      action.paused = false;
      action.time = (f / 24) * dur;
      ped.userData.mixer.update(0);
      ped.userData.instance.position.y = ped.userData.baseInstanceY + sampleGroundingOffset(proto.groundingProfile, action.time / dur);
      ped.updateMatrixWorld(true);
      let shoeMinY = Infinity;
      ped.traverse(node => {
        if (node.isSkinnedMesh && /shoe|boot/i.test(node.name)) {
          node.skeleton.update();
          const pos = node.geometry.attributes.position;
          for (let i = 0; i < pos.count; i += 1) {
            v.fromBufferAttribute(pos, i);
            node.applyBoneTransform(i, v);
            v.applyMatrix4(node.matrixWorld);
            if (v.y < shoeMinY) shoeMinY = v.y;
          }
        }
      });
      assert.ok(Math.abs(shoeMinY - 0.18) <= 0.005, `frame ${f}: shoeMinY=${shoeMinY.toFixed(5)} deviates > 0.005m from 0.18`);
    }

    // Confirm timeScale equals actualGroundSpeed / naturalStrideSpeed regardless of strideSwing.
    const targetSpeed = 0.76;
    const expectedScale = targetSpeed / proto.naturalStrideSpeed;
    ped.userData.updateWalk(0.05, targetSpeed * 0.016, 0.016, { groundSpeed: targetSpeed, resting: false });
    const ts1 = action.timeScale;
    ped.userData.updateWalk(0.35, targetSpeed * 0.016, 0.016, { groundSpeed: targetSpeed, resting: false });
    const ts2 = action.timeScale;
    assert.ok(Math.abs(ts1 - expectedScale) < 1e-4, `timeScale ${ts1} != ${expectedScale}`);
    assert.ok(Math.abs(ts2 - expectedScale) < 1e-4, "timeScale must not oscillate with sinusoidal strideSwing");

    // Confirm resting pauses cleanly at frame 0.
    ped.userData.updateWalk(0.3, targetSpeed * 0.016, 0.016, { groundSpeed: targetSpeed, resting: true });
    assert.equal(action.paused, true);
    assert.equal(action.timeScale, 0);
    assert.equal(action.time, 0);

    disposeMan1Pedestrian(THREE, ped);
    assert.equal(disposedGeo, 0, "shared contact shadow geometry must not be disposed");
    assert.equal(disposedMat, 0, "shared contact shadow material must not be disposed");
  } finally {
    if (prevSelf === undefined) delete globalThis.self;
    else globalThis.self = prevSelf;
    if (prevCreateImageBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = prevCreateImageBitmap;
  }
});

test("1984_female1.glb is welded smooth, rigged to the canonical 137-bone skeleton, under 3MB, and keeps embedded 512px-max textures", () => {
  assert.ok(fs.existsSync(FEMALE1_GLB), "1984_female1.glb must exist");
  const buf = fs.readFileSync(FEMALE1_GLB);
  const metrics = parseGlbMetrics(buf);
  assert.equal(metrics.ok, true, metrics.reason || "parse failed");
  assert.ok(buf.length <= 3145728, `bytes ${buf.length} exceeds 3MB`);
  assert.ok(metrics.triangles <= 20000, `triangles ${metrics.triangles}`);
  assert.ok(metrics.maxTextureDim <= 512, `maxTextureDim ${metrics.maxTextureDim}`);
  const gltf = readGlbJson(FEMALE1_GLB);
  assert.equal((gltf.skins || []).length, 1, "female1 is rigged to the canonical 137-joint MakeHuman skeleton");
  assert.equal(gltf.skins[0].joints.length, 137, "female1 must have exactly 137 joints");
  for (const image of gltf.images || []) {
    assert.equal(image.uri, undefined, "no external image URIs allowed");
  }
  // Check mean split normal angle on skin, suit, and boots < 1 deg.
  const jsonLen = buf.readUInt32LE(12);
  const bin = buf.subarray(20 + jsonLen + 8);
  for (const meshName of ["female_muscle_13442Mesh", "female_elegantsuit01Mesh", "boots_ankle_maleMesh"]) {
    const mesh = gltf.meshes.find(m => m.name === meshName);
    assert.ok(mesh, `missing ${meshName}`);
    const prim = mesh.primitives[0];
    const pAcc = gltf.accessors[prim.attributes.POSITION];
    const nAcc = gltf.accessors[prim.attributes.NORMAL];
    const pView = gltf.bufferViews[pAcc.bufferView];
    const nView = gltf.bufferViews[nAcc.bufferView];
    const pOff = (pView.byteOffset || 0) + (pAcc.byteOffset || 0);
    const nOff = (nView.byteOffset || 0) + (nAcc.byteOffset || 0);
    const pStride = pView.byteStride || 12;
    const nStride = nView.byteStride || 12;
    const posMap = new Map();
    for (let i = 0; i < pAcc.count; i += 1) {
      const k = `${bin.readFloatLE(pOff + i * pStride).toFixed(4)},${bin.readFloatLE(pOff + i * pStride + 4).toFixed(4)},${bin.readFloatLE(pOff + i * pStride + 8).toFixed(4)}`;
      const n = [bin.readFloatLE(nOff + i * nStride), bin.readFloatLE(nOff + i * nStride + 4), bin.readFloatLE(nOff + i * nStride + 8)];
      const list = posMap.get(k);
      if (list) list.push(n);
      else posMap.set(k, [n]);
    }
    let dup = 0;
    let sumAng = 0;
    for (const list of posMap.values()) {
      if (list.length < 2) continue;
      dup += 1;
      const [x0, y0, z0] = list[0];
      let maxAng = 0;
      for (let j = 1; j < list.length; j += 1) {
        const [x1, y1, z1] = list[j];
        const a = Math.acos(Math.max(-1, Math.min(1, x0 * x1 + y0 * y1 + z0 * z1))) * 180 / Math.PI;
        if (a > maxAng) maxAng = a;
      }
      sumAng += maxAng;
    }
    const meanAng = dup ? sumAng / dup : 0;
    assert.ok(meanAng < 1.0, `${meshName} mean split normal angle ${meanAng.toFixed(3)}deg must be < 1deg`);
  }
});

test("tree pit frames clear inside sidewalk curb boundary across all Atlantic Ave and Greenpoint trees", () => {
  // Too-close tree must nudge inward past roadHalf + curbMargin.
  const nudged = computeTreePitLayout(5.6, { width: 11 });
  assert.ok(nudged.streetEdgeAbsX >= 5.5, `expected street edge >= 5.5, got ${nudged.streetEdgeAbsX}`);
  assert.ok(nudged.centerX > 5.6, "too-close tree should be nudged inward");

  for (const worldPath of [ATLANTIC_AVE, GREENPOINT]) {
    const world = JSON.parse(fs.readFileSync(worldPath, "utf8"));
    const roadHalf = (world.street?.width || 11) * 0.5;
    const trees = (world.streetFurniture || []).filter(item => item.type === "tree");
    assert.ok(trees.length > 0, `expected trees in ${path.basename(worldPath)}`);

    for (const tree of trees) {
      const layout = computeTreePitLayout(tree.position[0], world.street);
      assert.ok(layout.streetEdgeAbsX >= roadHalf, `${path.basename(worldPath)} tree pit overhangs curb: ${layout.streetEdgeAbsX} < ${roadHalf}`);
      assert.ok(layout.buildingEdgeAbsX <= 6.5, `${path.basename(worldPath)} tree pit clips building: ${layout.buildingEdgeAbsX} > 6.5`);
    }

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
    assert.ok(borders, `tree-pit-borders missing in ${path.basename(worldPath)}`);
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    for (let i = 0; i < borders.count; i += 1) {
      borders.getMatrixAt(i, m);
      m.decompose(pos, quat, scl);
      const minAbsX = Math.abs(pos.x) - scl.x * 0.5;
      assert.ok(minAbsX >= roadHalf - 1e-6, `${path.basename(worldPath)} border[${i}] street edge ${minAbsX.toFixed(4)} overhangs roadHalf ${roadHalf}`);
    }
  }
});

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

test("collectSidewalkObstacles gathers real sidewalk furniture, tree pits, stoops, static pedestrians, and cars on clear lane", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const obs = collectSidewalkObstacles(world);
  const kinds = new Set(obs.items.map(item => item.kind));
  for (const required of ["lamp", "hydrant", "mailbox", "bench", "tree-pit", "stoop", "pedestrian-static", "car"]) {
    assert.ok(kinds.has(required), `missing obstacle kind: ${required}`);
  }
  assert.ok(
    obs.defaultLaneAbsX > obs.roadHalf && obs.defaultLaneAbsX < 6.0,
    `defaultLaneAbsX ${obs.defaultLaneAbsX} must sit on clear sidewalk strip`
  );
  const female1 = obs.items.find(item => item.id === "patrol-walker-3");
  assert.ok(female1, "static 1984_female1 (patrol-walker-3) must be collected as an obstacle");

  const treeItem = (world.streetFurniture || []).find(item => item.type === "tree");
  const expectedPit = computeTreePitLayout(treeItem.position[0], world.street);
  const matchedPit = obs.items.find(
    item => item.kind === "tree-pit" && Math.abs(item.z - treeItem.position[2]) < 1e-6
  );
  assert.ok(matchedPit, "tree pit obstacle must exist");
  assert.ok(Math.abs(matchedPit.x - expectedPit.centerX) < 1e-6, "tree pit X must match computeTreePitLayout");
  assert.ok(Math.abs(matchedPit.halfX - expectedPit.halfW) < 1e-6, "tree pit halfX must match computeTreePitLayout");
  assert.ok(Math.abs(matchedPit.halfZ - expectedPit.halfD) < 1e-6, "tree pit halfZ must match computeTreePitLayout");
});

test("GLB pedestrian steering runs continuously without mid-street resets, clips zero obstacles, bounds yaw rate, and syncs walk_neutral speed", () => {
  const world = JSON.parse(fs.readFileSync(ATLANTIC_AVE, "utf8"));
  const obs = collectSidewalkObstacles(world);
  const man1 = createGlbPedestrianSteerer({
    id: "patrol-walker-1",
    side: -1,
    startX: -5.98,
    startZ: 10.5,
    initialDirection: -1,
    speed: 0.82,
    obstacles: obs
  });
  const man2 = createGlbPedestrianSteerer({
    id: "patrol-walker-2",
    side: 1,
    startX: 6.2,
    startZ: 13.2,
    initialDirection: -1,
    speed: 0.76,
    obstacles: obs
  });

  const { root } = makeSkinnedRoot();
  const clipQuaternion = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.45);
  root.animations = [constantQuaternionClip("walk_neutral", "upperleg01.L", clipQuaternion)];
  const proto = prepareGlbPrototype(THREE, root, { targetHeight: 1.75 });
  const pedMesh = instantiateGlbPedestrian(THREE, proto, { x: man1.x, y: 0.18, z: man1.z, name: "man1-pedestrian" });

  const pedRadius = PEDESTRIAN_STEER_DEFAULTS.pedRadius;
  const maxYawRate = PEDESTRIAN_STEER_DEFAULTS.maxYawRate;
  const dt = 1 / 30;
  const totalSteps = 220 * 30;
  const stats = new Map([
    [man1.id, { minZ: Infinity, maxZ: -Infinity, turnNeg: false, turnPos: false, maxTurnRate: 0, prevYaw: man1.yaw, prevDir: man1.direction }],
    [man2.id, { minZ: Infinity, maxZ: -Infinity, turnNeg: false, turnPos: false, maxTurnRate: 0, prevYaw: man2.yaw, prevDir: man2.direction }]
  ]);

  try {
    for (let i = 0; i < totalSteps; i += 1) {
      const s1 = stepGlbPedestrianSteerer(man1, dt, {
        dynamicObstacles: [{ id: man2.id, kind: "pedestrian", x: man2.x, z: man2.z, halfX: 0.24, halfZ: 0.24, radius: 0.26 }]
      });
      const s2 = stepGlbPedestrianSteerer(man2, dt, {
        dynamicObstacles: [{ id: man1.id, kind: "pedestrian", x: man1.x, z: man1.z, halfX: 0.24, halfZ: 0.24, radius: 0.26 }]
      });

      // Keep walk_neutral playing and synced to ground speed on every frame.
      pedMesh.userData.updateWalk(Math.sin(man1.distance * 7.2) * 0.34, s1.moved, dt, {
        groundSpeed: s1.groundSpeed,
        resting: false
      });
      const act = pedMesh.userData.walkAction;
      assert.equal(act.paused, false, `step ${i}: walk_neutral must stay playing (including turns/detours)`);
      const expectedScale = Math.max(0.15, Math.min(2.5, s1.groundSpeed / pedMesh.userData.naturalStrideSpeed));
      assert.ok(
        Math.abs(act.timeScale - expectedScale) < 1e-4,
        `step ${i}: walk_neutral timeScale ${act.timeScale} != ${expectedScale}`
      );

      for (const [walker, step] of [[man1, s1], [man2, s2]]) {
        const st = stats.get(walker.id);
        assert.ok(
          step.moved <= walker.speed * dt * 1.5 + 1e-4,
          `${walker.id} step ${i} teleported/jumped: moved=${step.moved.toFixed(4)}m`
        );
        const turnRate = Math.abs(angleDiff(step.yaw, st.prevYaw)) / dt;
        if (turnRate > st.maxTurnRate) st.maxTurnRate = turnRate;
        assert.ok(
          turnRate <= maxYawRate + 1e-3,
          `${walker.id} step ${i} yaw snapped: ${turnRate.toFixed(3)} rad/s > ${maxYawRate}`
        );
        assert.ok(Math.abs(step.x) <= obs.facadeAbsX - pedRadius - 0.05 + 1e-3, `${walker.id} clipped building wall: x=${step.x.toFixed(3)}`);
        assert.ok(Math.abs(step.x) >= 4.7 - 1e-3, `${walker.id} walked into road center: x=${step.x.toFixed(3)}`);

        // Verify zero penetration into any static obstacle footprint.
        for (const ob of obs.items) {
          if (ob.x * walker.side < 0) continue;
          const dx = Math.abs(step.x - ob.x);
          const dz = Math.abs(step.z - ob.z);
          if (dx < ob.halfX + pedRadius - 0.015 && dz < ob.halfZ + pedRadius - 0.015) {
            assert.fail(`${walker.id} step ${i} clipped ${ob.kind} at (${ob.x.toFixed(2)}, ${ob.z.toFixed(2)}) from (${step.x.toFixed(2)}, ${step.z.toFixed(2)})`);
          }
        }

        if (step.z < st.minZ) st.minZ = step.z;
        if (step.z > st.maxZ) st.maxZ = step.z;
        if (step.direction !== st.prevDir) {
          if (st.prevDir < 0) st.turnNeg = true;
          else st.turnPos = true;
          st.prevDir = step.direction;
        }
        st.prevYaw = step.yaw;
      }
    }

    for (const walker of [man1, man2]) {
      const st = stats.get(walker.id);
      assert.equal(st.turnNeg, true, `${walker.id} must smoothly turn around at south corridor end`);
      assert.equal(st.turnPos, true, `${walker.id} must smoothly turn around at north corridor end`);
      assert.ok(st.minZ < obs.corridorMinZ + 2.0, `${walker.id} did not reach south corridor end: minZ=${st.minZ.toFixed(2)}`);
      assert.ok(st.maxZ > obs.corridorMaxZ - 2.0, `${walker.id} did not reach north corridor end: maxZ=${st.maxZ.toFixed(2)}`);
    }
  } finally {
    disposeMan1Pedestrian(THREE, pedMesh);
  }
});

test("dynamic pedestrian-to-pedestrian steering passes head-on without colliding or snapping yaw", () => {
  const obs = collectSidewalkObstacles({
    street: { width: 11, length: 60, centerZ: 0, sidewalkWidth: 1.5 },
    movementBounds: { minZ: -25, maxZ: 25 },
    streetFurniture: [],
    buildings: [],
    homes: [],
    people: [],
    animals: [],
    cars: []
  });
  const a = createGlbPedestrianSteerer({ id: "ped-a", side: -1, startZ: -6, initialDirection: 1, speed: 0.85, obstacles: obs });
  const b = createGlbPedestrianSteerer({ id: "ped-b", side: -1, startZ: 6, initialDirection: -1, speed: 0.85, obstacles: obs });
  const dt = 1 / 30;
  let minDist = Infinity;
  let prevYawA = a.yaw;
  let prevYawB = b.yaw;

  for (let i = 0; i < 600; i += 1) {
    const ax = a.x;
    const az = a.z;
    const bx = b.x;
    const bz = b.z;
    stepGlbPedestrianSteerer(a, dt, {
      dynamicObstacles: [{ id: b.id, kind: "pedestrian", x: bx, z: bz, halfX: 0.24, halfZ: 0.24, radius: 0.26 }]
    });
    stepGlbPedestrianSteerer(b, dt, {
      dynamicObstacles: [{ id: a.id, kind: "pedestrian", x: ax, z: az, halfX: 0.24, halfZ: 0.24, radius: 0.26 }]
    });
    const dist = Math.hypot(a.x - b.x, a.z - b.z);
    if (dist < minDist) minDist = dist;
    assert.ok(Math.abs(angleDiff(a.yaw, prevYawA)) / dt <= PEDESTRIAN_STEER_DEFAULTS.maxYawRate + 1e-3);
    assert.ok(Math.abs(angleDiff(b.yaw, prevYawB)) / dt <= PEDESTRIAN_STEER_DEFAULTS.maxYawRate + 1e-3);
    prevYawA = a.yaw;
    prevYawB = b.yaw;
  }

  assert.ok(
    minDist >= PEDESTRIAN_STEER_DEFAULTS.pedRadius * 1.8,
    `head-on pedestrians collided: minDist=${minDist.toFixed(3)}m`
  );
});
