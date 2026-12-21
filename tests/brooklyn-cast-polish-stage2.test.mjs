import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildActors, computeHeadTurn, resolveStaticFacing } from "../public/src/three/brooklyn-actors.js";
import {
  HEAD_ARCHETYPES,
  SHOE_VARIANTS,
  createHeadArchetypeGeometry,
  createShoeGeometry,
  createShoulderCapGeometry,
  getShoeMaterial,
  pickHeadArchetype
} from "../public/src/three/brooklyn-cast-looks.js";
import {
  PATROL_MIN_SEPARATION,
  buildPatrolObstacles,
  createPatrolStates,
  measureMinPatrolSpacing,
  patrolYawForMovement,
  stepPatrolStates
} from "../public/src/patrol.js";
import { disposeSceneResources } from "../public/src/three/disposal.js";

const ROOT = process.cwd();
const atlanticData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8")
);
const greenpointData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"), "utf8")
);

function makeCanvasMock() {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "#000", strokeStyle: "#000", lineWidth: 1, globalAlpha: 1,
    globalCompositeOperation: "source-over", font: "10px sans-serif",
    textAlign: "start", textBaseline: "alphabetic",
    save() {}, restore() {}, scale() {}, clearRect() {}, fillRect() {}, strokeRect() {},
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    arc() {}, ellipse() {}, rect() {}, clip() {}, fill() {}, stroke() {}, fillText() {},
    translate() {}, rotate() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData() {}
  };
  return { width: 0, height: 0, getContext: kind => (kind === "2d" ? ctx : null) };
}

const documentMock = { baseURI: "", createElement: tag => (tag === "canvas" ? makeCanvasMock() : null) };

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

function buildCast(data = atlanticData, options = {}) {
  const parent = new THREE.Group();
  const scene = new THREE.Group();
  const actors = buildActors({
    THREE,
    parent,
    scene,
    data,
    streetSurfaceY: () => 0.18,
    contactShadowMaterial: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5 }),
    contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
    faceTex: null,
    faceTextures: null,
    softParticleTex: null,
    ...options
  });
  return { parent, scene, actors };
}

const DEG = Math.PI / 180;

test("head archetypes are deterministic, cached, and majority angular", () => {
  assert.equal(HEAD_ARCHETYPES.length, 5);
  assert.equal(HEAD_ARCHETYPES.filter(entry => entry.angular).length, 4);
  let total = 0;
  let angular = 0;
  for (let x = -8; x <= 8; x += 1) {
    for (let z = -40; z <= 24; z += 2) {
      const index = pickHeadArchetype(x * 100, z * 100, 1.72);
      assert.ok(index >= 0 && index < HEAD_ARCHETYPES.length);
      assert.equal(index, pickHeadArchetype(x * 100, z * 100, 1.72), "selection is deterministic");
      total += 1;
      if (HEAD_ARCHETYPES[index].angular) angular += 1;
    }
  }
  assert.ok(angular / total > 0.75, `angular share ${(angular / total).toFixed(2)}`);
  let childRound = 0;
  for (let x = 0; x < 40; x += 1) {
    if (pickHeadArchetype(x * 97, 0, 1.2) === 4) childRound += 1;
  }
  assert.ok(childRound / 40 > 0.5, "children lean round");
  const geometries = new Set();
  for (let i = 0; i < 5; i += 1) {
    const geometry = createHeadArchetypeGeometry(THREE, i);
    assert.equal(geometry.type, "SphereGeometry", "all archetypes preserve spherical front UVs");
    const positions = geometry.getAttribute("position");
    const uvs = geometry.getAttribute("uv");
    let frontIndex = 0;
    for (let vertex = 1; vertex < positions.count; vertex += 1) {
      if (positions.getZ(vertex) < positions.getZ(frontIndex)) frontIndex = vertex;
    }
    assert.ok(Math.abs(uvs.getX(frontIndex) - 0.75) < 1e-6, "u=0.75 remains centered on the -Z face");
    geometries.add(geometry.getAttribute("position").array.join(","));
    geometry.dispose();
  }
  assert.equal(geometries.size, 5, "each archetype is its own geometry");
});

test("shoe variants are sculpted, grounded, distinct, and material-cached", () => {
  assert.equal(SHOE_VARIANTS, 4);
  const shoes = [];
  for (let v = 0; v < SHOE_VARIANTS; v += 1) {
    const shoe = createShoeGeometry(THREE, v);
    shoe.computeBoundingBox();
    const box = shoe.boundingBox;
    assert.ok(Math.abs(box.min.y) < 1e-6, `sole flush at the surface for variant ${v}`);
    assert.ok(box.max.x - box.min.x <= 0.118, "sole and upper stay compact");
    assert.ok(box.min.z < -0.1, "rounded toe reaches forward of the ankle");
    assert.ok(box.max.z > 0.05, "heel cap reaches behind the ankle");
    assert.ok(shoe.getAttribute("position").count > 150, "shoe is sculpted, not a box");
    shoes.push(shoe);
  }
  const signatures = new Set(shoes.map(shoe => shoe.getAttribute("position").array.join(",")));
  assert.equal(signatures.size, SHOE_VARIANTS, "every variant is visibly different");
  const shared = {};
  const first = getShoeMaterial(shared, THREE, 2);
  assert.equal(first, getShoeMaterial(shared, THREE, 2), "same variant reuses one material");
  assert.notEqual(first, getShoeMaterial(shared, THREE, 3));
  assert.equal(shared.shoeMaterials.length, SHOE_VARIANTS);
});

test("patrol yaw keeps the local -Z face aligned with both travel directions", () => {
  for (const [dx, dz] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-0.4, 1], [0.4, -1]]) {
    const yaw = patrolYawForMovement(dx, dz);
    const front = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const velocity = new THREE.Vector3(dx, 0, dz).normalize();
    assert.ok(front.dot(velocity) > 0.99, `velocity (${dx}, ${dz}) dot ${front.dot(velocity)}`);
  }
});

test("live patrol rigs apply the matching face yaw at spawn and during motion", () => withDocument(() => {
  const { parent, scene, actors } = buildCast();
  const rigs = new Map();
  parent.traverse(object => {
    if (object.name === "person-patrol") rigs.set(object.userData.patrolId, object);
  });
  const verifyFacing = () => {
    for (const direction of [-1, 1]) {
      const person = actors.patrolPeople.find(candidate => candidate.direction === direction);
      assert.ok(person, `patrol exists for direction ${direction}`);
      const rig = rigs.get(person.id);
      assert.ok(rig, `rig exists for ${person.id}`);
      const front = new THREE.Vector3(0, 0, -1)
        .applyQuaternion(rig.getWorldQuaternion(new THREE.Quaternion()));
      assert.ok(front.dot(new THREE.Vector3(0, 0, direction)) > 0.99, `rig faces direction ${direction}`);
    }
  };
  verifyFacing();
  for (let frame = 0; frame < 180; frame += 1) {
    const previous = new Map(actors.patrolPeople.map(person => [
      person.id,
      { x: person.currentX, z: person.currentZ }
    ]));
    actors.step({
      eyePos: [100, 1.65, 100],
      dt: 1 / 60,
      clockHour: 9,
      simTime: (frame + 1) / 60,
      reducedMotion: true,
      mode: "exterior"
    });
    for (const person of actors.patrolPeople) {
      if (person.resting || person.offDuty) continue;
      const start = previous.get(person.id);
      const dx = person.currentX - start.x;
      const dz = person.currentZ - start.z;
      if (Math.hypot(dx, dz) <= 1e-6) continue;
      const rig = rigs.get(person.id);
      const front = new THREE.Vector3(0, 0, -1)
        .applyQuaternion(rig.getWorldQuaternion(new THREE.Quaternion()));
      const velocity = new THREE.Vector3(dx, 0, dz).normalize();
      assert.ok(
        front.dot(velocity) > 0.99,
        `${person.id} facing disagrees with movement (${dx.toFixed(3)}, ${dz.toFixed(3)})`
      );
    }
  }
  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("head turns are staggered, bounded, held, returned, and frozen under reduced motion", () => {
  assert.deepEqual(computeHeadTurn(2.3, 11), computeHeadTurn(2.3, 11), "deterministic");
  let maxYaw = 0;
  let maxPitch = 0;
  const signatures = new Set();
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    let signature = "";
    for (let t = 0; t < 24; t += 0.05) {
      const pose = computeHeadTurn(t, seed);
      maxYaw = Math.max(maxYaw, Math.abs(pose.yaw));
      maxPitch = Math.max(maxPitch, Math.abs(pose.pitch));
      if (Math.abs(t % 0.25) < 1e-9) signature += `${pose.yaw.toFixed(5)}|`;
    }
    signatures.add(signature);
  }
  assert.ok(maxYaw >= 18 * DEG - 1e-9 && maxYaw <= 36 * DEG + 1e-9, `yaw ${(maxYaw / DEG).toFixed(1)}deg`);
  assert.ok(maxPitch <= 5 * DEG + 1e-9);
  assert.equal(signatures.size, 8, "every seed gets its own staggered cycle");
  const samples = [];
  for (let t = 0; t < 20; t += 0.1) samples.push(computeHeadTurn(t, 7).yaw);
  let run = 0;
  let bestRun = 0;
  for (let i = 1; i < samples.length; i += 1) {
    if (Math.abs(samples[i] - samples[i - 1]) < 1e-9 && Math.abs(samples[i]) > 1e-6) {
      run += 1;
      bestRun = Math.max(bestRun, run);
    } else {
      run = 0;
    }
  }
  assert.ok(bestRun * 0.1 >= 1.4, "a turn holds for at least 1.5s of samples");
  for (let t = 0; t < 12; t += 0.25) {
    assert.deepEqual(computeHeadTurn(t, 9, true), { yaw: 0, pitch: 0 });
  }
});

test("live cast uses tapered torsos, sloped shoulders, tailored hems, and angular heads", () => withDocument(() => {
  const { parent, scene } = buildCast();
  let torsoGeo = null;
  let shoulderGeo = null;
  let hemGeo = null;
  let beltGeo = null;
  let heads = 0;
  let angularHeads = 0;
  let hairCaps = 0;
  parent.traverse(object => {
    if (object.name === "person-torso") torsoGeo = object.geometry;
    else if (object.name === "person-shoulder-cap") shoulderGeo = object.geometry;
    else if (object.name === "person-coat-hem") hemGeo = object.geometry;
    else if (object.name === "person-belt") beltGeo = object.geometry;
    else if (object.name === "person-head") {
      heads += 1;
      if (object.userData.angular) angularHeads += 1;
      const cap = object.children.find(child => child.name === "person-hair-cap");
      if (cap) {
        hairCaps += 1;
        assert.ok(cap.geometry.parameters.thetaLength <= Math.PI * 0.46);
        const headPositions = object.geometry.getAttribute("position");
        const capPositions = cap.geometry.getAttribute("position");
        let headRadius = 0;
        let capRadius = 0;
        for (let i = 0; i < headPositions.count; i += 1) {
          headRadius = Math.max(headRadius, Math.hypot(headPositions.getX(i), headPositions.getZ(i)));
        }
        for (let i = 0; i < capPositions.count; i += 1) {
          capRadius = Math.max(
            capRadius,
            Math.hypot(capPositions.getX(i) * cap.scale.x, capPositions.getZ(i) * cap.scale.z)
          );
        }
        assert.ok(capRadius >= headRadius + 0.012 - 1e-4, "hair clears each sculpted head with a margin");
      }
    }
  });
  assert.ok(heads >= 8, `cast head count ${heads}`);
  assert.ok(angularHeads >= Math.ceil(heads * 0.6), `angular heads ${angularHeads}/${heads}`);
  assert.ok(hairCaps > 0);

  const radiusAt = (geometry, targetY) => {
    const pos = geometry.getAttribute("position");
    let best = 0;
    for (let i = 0; i < pos.count; i += 1) {
      if (Math.abs(pos.getY(i) - targetY) > 0.03) continue;
      best = Math.max(best, Math.abs(pos.getX(i)));
    }
    return best;
  };
  const hips = radiusAt(torsoGeo, 0.06);
  const waist = radiusAt(torsoGeo, 0.26);
  const chest = radiusAt(torsoGeo, 0.47);
  assert.ok(hips > waist, `hips ${hips} > waist ${waist}`);
  assert.ok(chest > waist, `chest ${chest} > waist ${waist}`);

  shoulderGeo.computeBoundingBox();
  const shoulderSize = shoulderGeo.boundingBox.getSize(new THREE.Vector3());
  assert.equal(shoulderGeo.type, "SphereGeometry", "rounded caps blend into the upper arm");
  assert.ok(shoulderSize.x <= 0.124, "shoulder cap stays within the shoulder line");
  assert.ok(0.143 + shoulderSize.x / 2 <= 0.205 + 1e-6, "outer shoulder line stays compact");
  assert.ok(beltGeo.type === "CylinderGeometry", "belt follows the elliptical waist curve");

  hemGeo.computeBoundingBox();
  assert.equal(hemGeo.parameters.openEnded, false, "hem is capped");
  assert.ok(hemGeo.boundingBox.getSize(new THREE.Vector3()).z < hemGeo.boundingBox.getSize(new THREE.Vector3()).x * 0.7, "hem matches the torso depth");
  const hemRadius = y => {
    const pos = hemGeo.getAttribute("position");
    let best = 0;
    for (let i = 0; i < pos.count; i += 1) {
      if (Math.abs(pos.getY(i) - y) > 1e-5) continue;
      best = Math.max(best, Math.hypot(pos.getX(i), pos.getZ(i)));
    }
    return best;
  };
  assert.ok(hemRadius(hemGeo.boundingBox.max.y) > hemRadius(hemGeo.boundingBox.min.y), "coat hem tapers in at the bottom");

  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("sibling actors omit hero vignettes and smokers but retain regular residents and walkers", () => withDocument(() => {
  const { parent, scene, actors } = buildCast(greenpointData, { includeHeroVignettes: false });
  assert.ok(actors.patrolPeople.length > 0, "Greenpoint keeps its own patrol walkers");
  assert.ok(parent.getObjectByName("person-head"), "Greenpoint keeps regular residents");
  assert.equal(parent.getObjectByName("reader-crossed-leg"), undefined);
  assert.equal(parent.getObjectByName("street-beggar"), undefined);
  assert.equal(parent.getObjectByName("crossing-elder"), undefined);
  assert.equal(parent.getObjectByName("family-stroller-trio"), undefined);
  assert.equal(parent.getObjectByName("person-cigarette"), undefined, "sibling smokers are not cloned");
  assert.equal(actors.getLiveCastState().markers.beggarGuitar, 0);
  assert.equal(actors.getLiveCastState().crossingElder, null);
  assert.equal(actors.getCrossingGuardPosition(), null);
  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("live cast head turns animate, stay deterministic, and freeze under reduced motion", () => withDocument(() => {
  const { parent, scene, actors } = buildCast();
  const baseStep = { eyePos: [0, 1.65, 0], dt: 1 / 60, clockHour: 9, mode: "exterior" };
  const collect = () => {
    const out = [];
    parent.traverse(object => {
      if (object.name === "person-head") out.push(object.rotation.y);
    });
    return out.join(",");
  };
  let turned = false;
  for (let i = 0; i < 10; i += 1) {
    actors.step({ ...baseStep, simTime: 1.2 + i * 0.9, reducedMotion: false });
    if (collect().split(",").some(value => Math.abs(Number(value)) > 1e-6)) turned = true;
  }
  assert.ok(turned, "at least one cast member glances aside");
  actors.step({ ...baseStep, simTime: 4.2, reducedMotion: false });
  const first = collect();
  actors.step({ ...baseStep, simTime: 4.2, reducedMotion: false });
  assert.equal(collect(), first, "same sim time reproduces the same pose");
  actors.step({ ...baseStep, simTime: 4.2, reducedMotion: true });
  assert.ok(collect().split(",").every(value => Number(value) === 0), "reduced motion freezes every head");
  disposeSceneResources(parent, []);
  disposeSceneResources(scene, []);
}));

test("stationary cast faces the street or a storefront, never along a blank wall", () => {
  let street = 0;
  let storefront = 0;
  for (let i = 0; i < 40; i += 1) {
    const x = i % 2 === 0 ? -6.15 : 6.15;
    const yaw = resolveStaticFacing(x, i);
    assert.ok(Math.abs(Math.sin(yaw)) > 0.94, `actor ${i} faces across the avenue (yaw ${yaw.toFixed(2)})`);
    assert.equal(yaw, resolveStaticFacing(x, i), "deterministic");
    const facesStreet = x > 0 ? Math.sin(yaw) > 0 : Math.sin(yaw) < 0;
    if (facesStreet) street += 1;
    else storefront += 1;
  }
  assert.ok(street > 0, "some residents watch the street");
  assert.ok(storefront > 0, "some residents face the lit storefront window");
});

test("walkers preserve 0.68m center spacing across a long simulation", () => {
  assert.ok(PATROL_MIN_SEPARATION >= 0.68);
  const worldData = atlanticData;
  const states = createPatrolStates(worldData.people.filter(person => person.patrol), worldData);
  const obstacles = buildPatrolObstacles(worldData);
  assert.ok(states.length >= 2);
  let min = Infinity;
  for (let tick = 0; tick < 1800; tick += 1) {
    stepPatrolStates(states, obstacles, null, 1 / 60, 9);
    min = Math.min(min, measureMinPatrolSpacing(states));
  }
  assert.ok(min >= PATROL_MIN_SEPARATION - 1e-6, `closest walker pair ${min.toFixed(3)}m`);
});
