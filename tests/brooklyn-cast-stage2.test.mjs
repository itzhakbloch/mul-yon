import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildActors, computeStrideSwing, resolveStoopSurfaceY } from "../public/src/three/brooklyn-actors.js";
import {
  READER_GREETING_RADIUS,
  createFamilyStrollerTrio,
  createSeatedReader
} from "../public/src/three/brooklyn-cast-props.js";
import {
  createCrossingElder,
  createSeatedBeggar,
  findWallSpot
} from "../public/src/three/brooklyn-cast-vignettes.js";
import { FACE_IRIS_PALETTES, createPersonFaceTexture } from "../public/src/three/brooklyn-pbr.js";
import { HORIZON_WALKER, buildPatrolObstacles, createPatrolStates, stepPatrolStates } from "../public/src/patrol.js";
import { disposeSceneResources } from "../public/src/three/disposal.js";

const ROOT = process.cwd();
const atlanticData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8")
);

function makeCanvasMock() {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    scale() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillText() {},
    translate() {},
    rotate() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData() {}
  };
  return {
    width: 0,
    height: 0,
    getContext: kind => (kind === "2d" ? ctx : null)
  };
}

const documentMock = {
  baseURI: "",
  createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
};

function withDocument(fn) {
  const previous = globalThis.document;
  globalThis.document = documentMock;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function buildCast() {
  const parent = new THREE.Group();
  const scene = new THREE.Group();
  const actors = buildActors({
    THREE,
    parent,
    scene,
    data: atlanticData,
    streetSurfaceY: () => 0.18,
    contactShadowMaterial: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 }),
    contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
    faceTex: null,
    faceTextures: null,
    softParticleTex: null
  });
  return { parent, scene, actors };
}

test("cast breaks up similarity with rich curls, a bald scalp, and at least three long loose manes", () => withDocument(() => {
  const { parent, scene } = buildCast();
  const counts = { curly: 0, bald: 0, long: 0 };
  parent.traverse(object => {
    if (object.name === "person-hair-curly") counts.curly += 1;
    else if (object.name === "person-hair-bald") counts.bald += 1;
    else if (object.name === "person-hair-long") counts.long += 1;
  });
  assert.ok(counts.curly >= 1, `curly hair count ${counts.curly}`);
  assert.ok(counts.bald >= 1, `bald count ${counts.bald}`);
  assert.ok(counts.long >= 3, `long loose hair count ${counts.long}`);
  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("hands are sculpted palms with fanned fingers and mirrored opposed thumbs", () => withDocument(() => {
  const { parent, scene } = buildCast();
  const hands = [];
  parent.traverse(object => {
    if (object.name === "person-hand") hands.push(object);
  });
  assert.ok(hands.length >= 4, `expected several hands, got ${hands.length}`);
  for (const hand of hands) {
    assert.ok(hand.geometry.getAttribute("position").count > 120, "merged hand keeps finger detail");
    assert.ok(hand.geometry.getAttribute("normal"));
    assert.ok(hand.geometry.getAttribute("uv"));
  }
  const unique = [...new Set(hands.map(hand => hand.geometry))];
  assert.equal(unique.length, 2, "one shared left geometry and one shared right geometry");
  const [a, b] = unique;
  assert.notDeepEqual(
    [...a.getAttribute("position").array],
    [...b.getAttribute("position").array],
    "left and right hands mirror their thumbs"
  );
  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("face variants span five vivid iris tones and register exactly once each", () => withDocument(() => {
  assert.equal(FACE_IRIS_PALETTES.length, 5);
  const keys = new Set(FACE_IRIS_PALETTES.map(rgb => rgb.join(",")));
  assert.equal(keys.size, 5, "every iris tone is distinct");
  for (const iris of FACE_IRIS_PALETTES) {
    assert.ok(Math.max(...iris) - Math.min(...iris) >= 30, `iris ${iris} must stay saturated, not grey`);
  }
  const disposables = [];
  const textures = FACE_IRIS_PALETTES.map((iris, index) =>
    createPersonFaceTexture(THREE, disposables, { size: 128, iris, expression: index / 4 })
  );
  assert.equal(textures.filter(Boolean).length, 5);
  assert.equal(disposables.length, 5);
  assert.equal(new Set(textures).size, 5);
  for (const tex of disposables) tex.dispose();
}));

test("ambient walkers head for the horizon while exactly one earring-ponytail pacer stays put", () => withDocument(() => {
  const states = createPatrolStates(atlanticData.people.filter(person => person.patrol), atlanticData);
  const pacers = states.filter(state => state.mode === "pacer");
  const walkers = states.filter(state => state.mode === "horizon");
  const loopers = states.filter(state => state.mode === "loop");
  assert.equal(pacers.length, 1, "exactly one pacer");
  assert.equal(pacers[0].pacer, true);
  assert.equal(loopers.length, 1, "exactly one one-way loop walker");
  assert.equal(walkers.length, states.length - pacers.length - loopers.length);
  for (const pacer of pacers) {
    assert.ok(pacer.endZ - pacer.startZ <= HORIZON_WALKER.pacerHalfSpan * 2 + 1e-9, "pacer owns a short spot");
  }

  const obstacles = buildPatrolObstacles(atlanticData);
  const directions = new Map(walkers.map(walker => [walker.id, walker.direction]));
  const previousZ = states.map(state => state.currentZ);
  let recycles = 0;
  for (let step = 0; step < 9000; step += 1) {
    // Mid-afternoon keeps the pacer on its route instead of in a bench rest window.
    stepPatrolStates(states, obstacles, null, 0.05, 18);
    for (let i = 0; i < states.length; i += 1) {
      const state = states[i];
      if (state.mode !== "horizon") continue;
      assert.equal(state.direction, directions.get(state.id), "horizon walker never U-turns");
      const jump = Math.abs(state.currentZ - previousZ[i]);
      if (jump > 5) {
        assert.ok(state.fade <= 0.02, `recycled at fade ${state.fade}`);
        recycles += 1;
      } else {
        assert.ok(jump <= 0.12, `smooth step ${jump}`);
      }
      previousZ[i] = state.currentZ;
    }
  }
  assert.ok(recycles > 0, "walkers recycle across the horizon");

  const { parent, scene } = buildCast();
  let ponytails = 0;
  let earrings = 0;
  parent.traverse(object => {
    if (object.name === "person-ponytail") ponytails += 1;
    if (object.name === "person-earring") earrings += 1;
  });
  assert.equal(ponytails, 1, "one ponytail in the cast");
  assert.equal(earrings, 1, "one earring in the cast");
  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("crossing elder has contiguous joints, a hand-held cane, and respawns each 60s", () => withDocument(() => {
  const elder = createCrossingElder(THREE, {}, { crosswalkZ: 13, nearX: -6.05, farX: 6.05 });
  const cane = elder.group.getObjectByName("elder-cane");
  assert.ok(cane, "walking cane exists");
  const rightHand = elder.group.getObjectByName("elder-hand-right");
  assert.ok(rightHand, "right hand exists");
  assert.equal(cane.parent, rightHand, "cane is parented directly to the right hand");
  assert.equal(rightHand.parent.name, "elder-elbow-right");
  assert.equal(rightHand.parent.parent.name, "elder-shoulder-right");
  const pelvis = elder.group.getObjectByName("elder-pelvis");
  assert.ok(pelvis, "pelvis bridges torso and legs");
  const spine = pelvis.parent.parent.children.find(child => child.children?.some(c => c.name === "elder-shoulder-right"));
  assert.ok(spine, "arms live inside the stooped spine");
  assert.ok(spine.rotation.x <= -0.15, "elder keeps a forward-hunched posture");

  // Cane ferrule kisses the pavement plane at rest.
  elder.group.updateMatrixWorld(true);
  const tip = new THREE.Vector3();
  elder.group.getObjectByName("elder-cane-tip").getWorldPosition(tip);
  const root = new THREE.Vector3();
  elder.group.getWorldPosition(root);
  assert.ok(Math.abs(tip.y - root.y) <= 0.02, `cane tip ${tip.y - root.y} sits on the pavement`);

  for (let i = 0; i < 120; i += 1) elder.update(0.05, i * 0.05, false, { active: true, z: 14, direction: 1 });
  assert.equal(elder.getPhase(), "wait", "traffic keeps him on the curb");
  assert.equal(elder.getPosition()[0], -6.05);

  for (let i = 0; i < 120; i += 1) elder.update(0.05, i * 0.05, false, { active: false, z: 0, direction: 1 });
  assert.equal(elder.getPhase(), "cross");
  assert.ok(elder.getPosition()[0] > -6.05, "he advances across the street");

  elder.update(0.05, 3, true, null);
  assert.equal(elder.getPhase(), "wait", "reduced motion parks him");
  assert.equal(elder.getPosition()[0], -6.05);

  // Cross, walk off along the far sidewalk, despawn.
  const firstVariant = elder.getVariant();
  let sawHidden = false;
  for (let i = 0; i < 2000 && !sawHidden; i += 1) {
    elder.update(0.05, i * 0.05, false, null);
    if (elder.getPhase() === "hidden") sawHidden = true;
  }
  assert.ok(sawHidden, "he disappears after walking off");
  assert.equal(elder.group.visible, false);

  // A fresh, differently-toned elder emerges on the next ~60s cycle.
  let respawned = false;
  for (let i = 0; i < 2000 && !respawned; i += 1) {
    elder.update(0.05, i * 0.05, false, null);
    if (elder.group.visible && elder.getPhase() === "wait") respawned = true;
  }
  assert.ok(respawned, "a fresh elder respawns");
  assert.notEqual(elder.getVariant(), firstVariant, "coat/hat/hair variant changes each spawn");
}));

test("seated beggar stays clear of doorways with a battered guitar, cup, and idle nod", () => withDocument(() => {
  const obstacles = buildPatrolObstacles(atlanticData);
  const spot = findWallSpot({
    doorways: obstacles.doorways,
    props: obstacles.props,
    street: atlanticData.street,
    movementBounds: atlanticData.movementBounds,
    crosswalkZ: atlanticData.street.crosswalkAt,
    preferredZ: -31,
    side: -1
  });
  assert.ok(Math.abs(spot.z - atlanticData.street.crosswalkAt) >= 3.4, "clear of the crosswalk");
  for (const box of obstacles.doorways) {
    assert.ok(spot.z + 1.45 < box.minZ || spot.z - 1.45 > box.maxZ, `doorway ${box.id} cleared`);
  }

  const beggar = createSeatedBeggar(THREE, {}, { x: spot.x, z: spot.z, groundY: 0.18, rotationY: -Math.PI / 2 });
  assert.ok(beggar.group.getObjectByName("beggar-guitar"), "battered guitar exists");
  assert.ok(beggar.group.getObjectByName("beggar-cup"), "weathered cup exists");
  const strum = beggar.group.getObjectByName("beggar-strum-arm");
  beggar.update(0.4, false);
  const moving = strum.rotation.x;
  beggar.update(1.2, false);
  assert.notEqual(strum.rotation.x, moving, "strumming arm animates");
  beggar.update(1.2, true);
  const frozen = strum.rotation.x;
  beggar.update(2.8, true);
  assert.equal(strum.rotation.x, frozen, "reduced motion holds a static pose");

  // Patches sit flush on the curved torso (no floating boxes behind the back).
  const patches = [];
  beggar.group.traverse(object => { if (object.name === "beggar-patch") patches.push(object); });
  assert.equal(patches.length, 3);
  for (const patch of patches) {
    const { x, y, z } = patch.position;
    const radius = 0.2 - 0.04 * (y / 0.46);
    const surfaceZ = Math.sqrt(Math.max(0, radius * radius - x * x));
    assert.ok(z >= surfaceZ && z - surfaceZ <= 0.02, `patch at ${x.toFixed(2)},${y.toFixed(2)} hugs the torso (${(z - surfaceZ).toFixed(3)}m gap)`);
  }

  // Strumming hand hovers IN FRONT of the soundboard, never through it.
  const guitar = beggar.group.getObjectByName("beggar-guitar");
  const hand = beggar.group.getObjectByName("beggar-strum-hand");
  assert.ok(guitar && hand);
  beggar.group.updateMatrixWorld(true);
  const handWorld = new THREE.Vector3();
  hand.getWorldPosition(handWorld);
  const handLocal = guitar.worldToLocal(handWorld.clone());
  assert.ok(handLocal.y > 0.06, `strumming hand clears the soundboard by ${handLocal.y.toFixed(3)}m`);
}));

test("stroller baby is lifted into view with cap, eyes, tiny hands, and a raised canopy", () => withDocument(() => {
  const trio = createFamilyStrollerTrio(THREE, {}, { x: -6.02, centerZ: 18, groundY: 0.18 });
  const baby = trio.group.getObjectByName("family-baby");
  assert.ok(baby, "baby group exists");
  const head = baby.getObjectByName("baby-head");
  assert.ok(head, "baby head exists");
  assert.ok(head.position.y + baby.position.y > 0.65, "head clears the pram basket rim");
  assert.ok(baby.getObjectByName("baby-knit-cap"), "knit cap exists");
  let eyes = 0;
  let hands = 0;
  baby.traverse(object => {
    if (object.name === "baby-eye") eyes += 1;
    if (object.name === "baby-hand") hands += 1;
  });
  assert.equal(eyes, 2, "two visible eyes");
  assert.equal(hands, 2, "two tiny hands");
  const forward = new THREE.Vector3(0, 0, -1).applyEuler(baby.rotation);
  assert.ok(forward.x > 0.5, "face turned toward the street camera");
  assert.ok(forward.y > 0.2, "face tipped up toward the overhead V camera");
  const canopy = trio.group.getObjectByName("stroller-canopy");
  assert.ok(canopy.position.y >= 0.64, "canopy raised");
  assert.ok(canopy.position.z >= 0.2, "canopy rolled back");
}));

test("bench reader waves 3s out to the side, head lifted, then returns to reading", () => withDocument(() => {
  const reader = createSeatedReader(THREE, {}, []);
  const head = reader.group.getObjectByName("reader-head");
  const paper = reader.group.getObjectByName("reader-newspaper");
  // The reader group sits at the origin here; 1.8m away is inside the greeting radius.
  const near = [1.2, 1.7, 1.4];
  const far = [80, 1.7, 80];

  reader.update(0, false, 0.016, far);
  assert.equal(reader.getWaveAmount(), 0);
  assert.ok(READER_GREETING_RADIUS >= 3.5);
  const readingTilt = head.rotation.x;

  // 1.5s near: full wave, arm out to the side, head lifted.
  for (let i = 0; i < 94; i += 1) reader.update(i * 0.016, false, 0.016, near);
  assert.equal(reader.getWavePhase(), "waving");
  assert.ok(reader.getWaveAmount() > 0.9, `wave amount ${reader.getWaveAmount()}`);
  assert.ok(head.rotation.x > readingTilt + 0.3, "head lifts warmly toward the player");
  assert.ok(reader.rightArm.group.rotation.z > 1.0, "waving arm raises OUT to the side");

  const handWorld = new THREE.Vector3();
  const headWorld = new THREE.Vector3();
  const paperWorld = new THREE.Vector3();
  reader.rightArm.hand.getWorldPosition(handWorld);
  head.getWorldPosition(headWorld);
  paper.getWorldPosition(paperWorld);
  assert.ok(handWorld.y > headWorld.y - 0.15, "waving hand stays at shoulder/ear height");
  assert.ok(Math.abs(handWorld.x - headWorld.x) > 0.35, "waving hand never crosses the face");

  const leftHandWorld = new THREE.Vector3();
  // Left hand rests on the outer lower edge of the broadsheet.
  const leftHands = [];
  reader.torso.traverse(object => {
    if (object.isMesh && object.name === "person-hand" && object !== reader.rightArm.hand) leftHands.push(object);
  });
  assert.equal(leftHands.length, 1, "left hand exists");
  leftHands[0].getWorldPosition(leftHandWorld);
  assert.ok(leftHandWorld.x - paperWorld.x < -0.15, "left hand sits at the outer page edge");
  assert.ok(leftHandWorld.y - paperWorld.y < 0.02, "left hand rests at the lower page edge");

  // After ~3s the wave ends and the arm lowers back to the newspaper.
  for (let i = 0; i < 140; i += 1) reader.update(3 + i * 0.016, false, 0.016, near);
  assert.equal(reader.getWavePhase(), "cooldown");
  assert.ok(reader.getWaveAmount() < 0.1, "wave lasts about three seconds");

  // Lingering nearby must not re-trigger.
  for (let i = 0; i < 300; i += 1) reader.update(10 + i * 0.016, false, 0.016, near);
  assert.ok(reader.getWaveAmount() < 0.05, "no spasmodic re-wave while lingering");

  // Leave and approach again: the gate re-arms.
  for (let i = 0; i < 40; i += 1) reader.update(20 + i * 0.016, false, 0.016, far);
  for (let i = 0; i < 120; i += 1) reader.update(21 + i * 0.016, false, 0.016, near);
  assert.ok(reader.getWaveAmount() > 0.5, "re-approaching re-arms the wave");

  // Reduced motion: attentive pose, perfectly still arm.
  reader.update(0, true, 0.016, near);
  assert.equal(reader.getWaveAmount(), 1);
  const elbowZ = reader.rightArm.elbow.rotation.z;
  reader.update(1.7, true, 0.016, near);
  assert.equal(reader.rightArm.elbow.rotation.z, elbowZ, "no wave oscillation under reduced motion");
}));

test("stroller family is present, visible, and unblocked on the main atlantic sidewalk", () => withDocument(() => {
  const { parent, scene } = buildCast();
  let trio = null;
  parent.traverse(object => { if (object.name === "family-stroller-trio") trio = object; });
  assert.ok(trio, "family stroller trio exists");
  for (let node = trio; node; node = node.parent) {
    assert.notEqual(node.visible, false, `no hidden ancestor (${node.name || node.type})`);
  }
  const worldPos = new THREE.Vector3();
  trio.getWorldPosition(worldPos);
  assert.ok(worldPos.x > 5.5 && worldPos.x < 6.5, `on the east sidewalk (x=${worldPos.x})`);
  assert.ok(worldPos.z >= atlanticData.movementBounds.minZ && worldPos.z <= atlanticData.movementBounds.maxZ);
  assert.ok(worldPos.z < atlanticData.spawn.position[2] - 4, `ahead of spawn facing down the avenue (z=${worldPos.z})`);

  // The trio walks toward the spawn, so the pram hood is behind the baby and
  // the baby/girl both face the street instead of the building wall.
  trio.updateMatrixWorld(true);
  const baby = trio.getObjectByName("family-baby");
  const girl = trio.getObjectByName("family-little-girl");
  const stroller = trio.getObjectByName("family-stroller");
  const woman = trio.getObjectByName("family-woman");
  assert.ok(baby && girl && stroller && woman);
  assert.equal(woman.children.filter(child => child.name === "woman-shoulder-cap").length, 2);
  assert.equal(woman.getObjectByName("woman-bodice").geometry.type, "LatheGeometry");
  const babyForward = new THREE.Vector3(0, 0, -1)
    .applyQuaternion(baby.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(babyForward.x < -0.5, `baby faces the street (${babyForward.x.toFixed(2)})`);
  assert.ok(girl.getWorldPosition(new THREE.Vector3()).x < worldPos.x - 0.3, "little girl walks on the street side");
  assert.ok(stroller.getWorldPosition(new THREE.Vector3()).z > woman.getWorldPosition(new THREE.Vector3()).z, "pram leads the woman toward the player");
  const obstacles = buildPatrolObstacles(atlanticData);
  for (const box of [...obstacles.doorways, ...obstacles.props]) {
    const overlaps = worldPos.z + 0.9 > box.minZ && worldPos.z - 0.9 < box.maxZ &&
      worldPos.x + 0.9 > box.minX && worldPos.x - 0.9 < box.maxX;
    assert.equal(overlaps, false, `clear of ${box.id || box.kind} (${box.minZ}..${box.maxZ})`);
  }
  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("standing stoop resident stands on a stair tread instead of sinking inside it", () => {
  const home = atlanticData.homes.find(candidate => candidate.id === "brownstone-west-home");
  assert.ok(home);
  const resident = atlanticData.people.find(person =>
    !person.patrol && Math.abs(person.position[2] - home.doorCenterZ) < 0.6
  );
  assert.ok(resident, "a resident stands at the brownstone stoop");
  const groundY = resolveStoopSurfaceY(resident.position[0], resident.position[2], atlanticData, 0.18);
  assert.ok(groundY >= 0.35, `feet raised onto a tread (${groundY})`);
  assert.ok(groundY <= 0.69, `never above the top tread (${groundY})`);
  // Away from the stoop the ordinary sidewalk height is untouched.
  assert.equal(resolveStoopSurfaceY(0, 0, atlanticData, 0.18), 0.18);
});

test("walker stride is strictly gated by actual displacement", () => {
  assert.equal(computeStrideSwing(10, 0, 0.04, 0.5), 0, "blocked walker never swings");
  assert.equal(computeStrideSwing(10, 1e-6, 0.04, 0.5), 0, "micro-jitter never swings");
  const peakDistance = (Math.PI / 2) / 7.2;
  assert.ok(Math.abs(computeStrideSwing(peakDistance, 0.04, 0.04, 0) - 0.34) < 1e-9, "full stride at full speed");
  assert.ok(Math.abs(computeStrideSwing(peakDistance, 0.02, 0.04, 0) - 0.17) < 1e-9, "half stride at half speed");
});

test("a sealed horizon lane recycles cleanly instead of freezing in place", () => {
  const seed = {
    id: "sealed-walker",
    position: [-6, 0, 0],
    height: 1.7,
    patrol: { startZ: -10, endZ: 10, speed: 0.8 }
  };
  const world = {
    street: atlanticData.street,
    movementBounds: { minZ: -20, maxZ: 20 },
    people: [],
    streetFurniture: []
  };
  const states = createPatrolStates([{ id: "pacer-seed", position: [-6, 0, 15], height: 1.7, patrol: { startZ: 14, endZ: 16, speed: 0.7 } }, seed], world);
  const walker = states[1];
  assert.equal(walker.mode, "horizon");
  const wallCenter = walker.currentZ + walker.direction * 2;
  const obstacles = {
    doorways: [],
    props: [{ kind: "wall", minX: walker.laneBounds.minX - 3, maxX: walker.laneBounds.maxX + 3, minZ: wallCenter - 1, maxZ: wallCenter + 1 }],
    street: atlanticData.street
  };
  for (let i = 0; i < 60; i += 1) stepPatrolStates(states, obstacles, null, 0.1, 12);
  assert.ok(walker.stuckTimer > 0, "he is wedged against the wall, not walking through it");
  const stoppedZ = walker.currentZ;
  let rescued = false;
  for (let i = 0; i < 200; i += 1) {
    stepPatrolStates(states, obstacles, null, 0.1, 12);
    if (Math.abs(walker.currentZ - stoppedZ) > 5) {
      rescued = true;
      break;
    }
  }
  assert.ok(rescued, "a permanently sealed lane recycles him at the horizon");
  const recycledZ = walker.currentZ;
  for (let i = 0; i < 10; i += 1) stepPatrolStates(states, obstacles, null, 0.1, 12);
  assert.ok(Math.abs(walker.currentZ - recycledZ) > 0, "he resumes travelling after the recycle");
});
