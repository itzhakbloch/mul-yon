import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildActors } from "../public/src/three/brooklyn-actors.js";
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
  assert.equal(pacers.length, 1, "exactly one pacer");
  assert.equal(pacers[0].pacer, true);
  assert.equal(walkers.length, states.length - 1);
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

test("crossing elder waits for traffic, crosses with a cane, and freezes under reduced motion", () => withDocument(() => {
  const elder = createCrossingElder(THREE, {}, { crosswalkZ: 13, nearX: -6.05, farX: 6.05 });
  assert.ok(elder.group.getObjectByName("elder-cane"), "walking cane exists");

  for (let i = 0; i < 120; i += 1) elder.update(0.05, i * 0.05, false, { active: true, z: 14, direction: 1 });
  assert.equal(elder.getPhase(), "wait", "traffic keeps him on the curb");
  assert.equal(elder.getPosition()[0], -6.05);

  for (let i = 0; i < 120; i += 1) elder.update(0.05, i * 0.05, false, { active: false, z: 0, direction: 1 });
  assert.equal(elder.getPhase(), "cross");
  assert.ok(elder.getPosition()[0] > -6.05, "he advances across the street");

  elder.update(0.05, 3, true, null);
  assert.equal(elder.getPhase(), "wait", "reduced motion parks him");
  assert.equal(elder.getPosition()[0], -6.05);

  for (let i = 0; i < 2000 && elder.getPhase() !== "rest"; i += 1) elder.update(0.05, i * 0.05, false, null);
  assert.equal(elder.getPhase(), "rest", "he reaches the far curb");
  assert.ok(Math.abs(elder.getPosition()[0] - 6.05) < 1e-6);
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

test("bench reader looks up and waves near the player, then returns to the newspaper", () => withDocument(() => {
  const reader = createSeatedReader(THREE, {}, []);
  const head = reader.group.getObjectByName("reader-head");
  // The reader group sits at the origin here; 1.8m away is inside the greeting radius.
  const near = [1.2, 1.7, 1.4];
  const far = [80, 1.7, 80];

  reader.update(0, false, 0.016, far);
  assert.equal(reader.getWaveAmount(), 0);
  const readingTilt = head.rotation.x;

  for (let i = 0; i < 240; i += 1) reader.update(i * 0.016, false, 0.016, near);
  assert.ok(reader.getWaveAmount() > 0.9, `wave amount ${reader.getWaveAmount()}`);
  assert.ok(head.rotation.x < readingTilt - 0.3, "head lifts toward the player");
  assert.ok(READER_GREETING_RADIUS >= 3.5);

  // Reduced motion: instant attentive pose with a perfectly still waving arm.
  reader.update(0, true, 0.016, near);
  assert.equal(reader.getWaveAmount(), 1);
  const elbowZ = reader.rightArm.elbow.rotation.z;
  reader.update(1.7, true, 0.016, near);
  assert.equal(reader.rightArm.elbow.rotation.z, elbowZ, "no wave oscillation under reduced motion");

  for (let i = 0; i < 500; i += 1) reader.update(i * 0.016, false, 0.016, far);
  assert.ok(reader.getWaveAmount() < 0.05, "returns smoothly to the newspaper");
}));
