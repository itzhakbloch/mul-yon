import assert from "node:assert/strict";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildActors, getSmokerPose, SMOKER_CYCLE_SECONDS } from "../public/src/three/brooklyn-actors.js";
import { getReaderPageTurnAngle, READER_PAGE_TURN_CYCLE } from "../public/src/three/brooklyn-cast-props.js";
import {
  AMBIENT_TRAFFIC,
  createAmbientTrafficState,
  getAmbientLaneX,
  stepAmbientTraffic
} from "../public/src/three/brooklyn-vehicles.js";
import { disposeSceneResources } from "../public/src/three/disposal.js";

const PEOPLE = [
  { position: [-6.15, 0, 6], height: 1.72, skin: [190, 142, 111], hair: [69, 48, 40], shirt: [102, 113, 127], pants: [48, 54, 67], bag: true },
  { position: [6.15, 0, -0.2], height: 1.78, skin: [173, 123, 92], hair: [55, 44, 39], shirt: [115, 77, 60], pants: [52, 59, 65], smoker: true },
  { position: [-6.15, 0, -5], height: 1.66, skin: [211, 166, 133], hair: [106, 70, 46], shirt: [133, 72, 68], pants: [69, 73, 82] }
];

function buildCast() {
  const parent = new THREE.Group();
  const scene = new THREE.Group();
  const actors = buildActors({
    THREE,
    parent,
    scene,
    data: {
      people: PEOPLE,
      animals: [],
      smokeEmitters: [],
      streetFurniture: [{ type: "bench", position: [6.22, 0, 8.5], facing: -1 }]
    },
    streetSurfaceY: () => 0.18,
    contactShadowMaterial: null,
    contactShadowGeometry: null,
    faceTex: null,
    softParticleTex: null
  });
  return { parent, scene, actors };
}

const stepOptions = {
  eyePos: [0, 1.7, 12],
  dt: 0.016,
  clockHour: 12,
  simTime: 0,
  reducedMotion: false,
  mode: "exterior"
};

test("Brooklyn cast adds a seated bench reader with coffee and newspaper, a beard, a dress, and a cigarette", () => {
  const { parent } = buildCast();
  assert.ok(parent.getObjectByName("reader-coffee-cup"), "seated reader holds a coffee cup");
  assert.ok(parent.getObjectByName("reader-newspaper"), "seated reader holds a newspaper");
  assert.ok(parent.getObjectByName("person-beard"), "one resident has a sculpted beard");
  assert.ok(parent.getObjectByName("person-dress-skirt"), "one resident wears a period dress");
  assert.ok(parent.getObjectByName("person-cigarette"), "the smoker holds a cigarette");

  // The reader sits on the bench, not on the pavement.
  const cup = parent.getObjectByName("reader-coffee-cup");
  let reader = cup;
  while (reader.parent && reader.parent !== parent) reader = reader.parent;
  assert.ok(reader.position.y > 0.5, "seated reader is at bench height");
});

test("smoker hand cycle advances over dt, puffs, and freezes under reduced motion", () => {
  assert.equal(getSmokerPose(0).shoulder, 0);
  const lifted = getSmokerPose(SMOKER_CYCLE_SECONDS * 0.5);
  assert.ok(lifted.shoulder > 0.8, `expected a lifted arm, got ${lifted.shoulder}`);
  assert.ok(lifted.puff > 0.5, `expected a puff envelope, got ${lifted.puff}`);

  const { parent, actors } = buildCast();
  const cigarette = parent.getObjectByName("person-cigarette");
  const elbow = cigarette.parent;

  actors.step({ ...stepOptions, simTime: 0 });
  const restingAngle = elbow.rotation.x;
  actors.step({ ...stepOptions, simTime: SMOKER_CYCLE_SECONDS * 0.5 });
  const raisedAngle = elbow.rotation.x;
  assert.ok(raisedAngle > restingAngle + 0.5, `arm moves toward the mouth (${restingAngle} -> ${raisedAngle})`);

  actors.step({ ...stepOptions, simTime: SMOKER_CYCLE_SECONDS * 0.5, reducedMotion: true });
  assert.equal(elbow.rotation.x, 0, "reduced motion keeps a static pose");
});

test("ambient passing car spawns in the player's sightline, crosses them in ~3-5s, then alternates ~52s passes", () => {
  const state = createAmbientTrafficState();
  const player = [0, 1.65, 19];
  for (let i = 0; i < 5; i += 1) stepAmbientTraffic(state, 0.1, { playerPosition: player });
  assert.equal(state.active, false, "no car before the first delay (~0.8s)");
  for (let i = 0; i < 5; i += 1) stepAmbientTraffic(state, 0.1, { playerPosition: player });
  assert.equal(state.active, true);
  assert.equal(state.direction, 1);
  assert.equal(state.variantIndex, 0);
  assert.ok(state.z < player[2], "first car starts ahead of the player, inside the forward view");

  const spawnElapsed = state.elapsed;
  let guard = 0;
  while (state.z < player[2] && guard < 300) {
    stepAmbientTraffic(state, 0.05, { playerPosition: player });
    guard += 1;
  }
  const passSeconds = state.elapsed - spawnElapsed;
  assert.ok(passSeconds >= 3 && passSeconds <= 5, `first car crosses the player in ${passSeconds.toFixed(2)}s`);

  // Drive the car off the far end.
  while (state.active && guard < 3000) {
    stepAmbientTraffic(state, 0.1, {});
    guard += 1;
  }
  assert.equal(state.active, false, "car despawns at the street end");
  const intervalStart = state.elapsed;

  for (let i = 0; i < 510; i += 1) stepAmbientTraffic(state, 0.1, {});
  assert.equal(state.active, false, "waits out the ~52s interval");
  for (let i = 0; i < 15; i += 1) stepAmbientTraffic(state, 0.1, {});
  assert.equal(state.active, true);
  assert.equal(state.direction, -1, "direction alternates each pass");
  assert.equal(state.variantIndex, 1, "a different car variant each pass");
  assert.ok(state.elapsed - intervalStart >= AMBIENT_TRAFFIC.intervalSeconds - 0.5);
});

test("ambient traffic reuses its state object, holds under reduced motion, and slows for the player", () => {
  const state = createAmbientTrafficState();
  assert.equal(stepAmbientTraffic(state, 0.1, {}), state, "same state object, zero allocation");

  const held = createAmbientTrafficState();
  for (let i = 0; i < 400; i += 1) stepAmbientTraffic(held, 0.5, { reducedMotion: true });
  assert.equal(held.active, false);
  assert.equal(held.speed, 0);

  const yielding = createAmbientTrafficState();
  for (let i = 0; i < 9; i += 1) stepAmbientTraffic(yielding, 0.1, {});
  assert.equal(yielding.active, true);
  const laneX = getAmbientLaneX(yielding.direction);
  for (let i = 0; i < 30; i += 1) {
    stepAmbientTraffic(yielding, 0.1, { playerPosition: [laneX, 1.65, yielding.z + yielding.direction * 6] });
  }
  assert.ok(yielding.speed < AMBIENT_TRAFFIC.cruiseSpeed * 0.6, `car yields to the player (speed ${yielding.speed})`);
});

test("ambient traffic stops for a crossing guard in the crosswalk", () => {
  const state = createAmbientTrafficState();
  for (let i = 0; i < 9; i += 1) stepAmbientTraffic(state, 0.1, {});
  const laneX = getAmbientLaneX(state.direction);
  const crosswalkZ = state.z + state.direction * 12;
  for (let i = 0; i < 40; i += 1) {
    stepAmbientTraffic(state, 0.1, { crossingGuard: [laneX, 0.18, crosswalkZ] });
  }
  assert.ok(state.speed < AMBIENT_TRAFFIC.cruiseSpeed * 0.35, `car stops for the elder (speed ${state.speed})`);
});

test("cast and traffic rigs dispose back to zero", () => {
  const { parent, scene } = buildCast();
  const geometries = new Set();
  const materials = new Set();
  for (const root of [parent, scene]) {
    root.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      }
    });
  }
  assert.ok(geometries.size > 0);
  const disposedGeometries = new Set();
  for (const geometry of geometries) {
    const original = geometry.dispose.bind(geometry);
    geometry.dispose = () => { disposedGeometries.add(geometry); original(); };
  }
  disposeSceneResources(scene, []);
  disposeSceneResources(parent, []);
  assert.equal(disposedGeometries.size, geometries.size, "geometries -> 0");
  assert.equal(parent.children.length, 0);
  assert.equal(scene.children.length, 0);
});

test("Stage 3 cast: cross-legged reader, page-turn cycle, grounded cup, child ember, and family stroller trio", () => {
  const { parent, actors } = buildCast();

  // Cross-legged reader + open broadsheet + page-turn leaf + grounded coffee cup.
  assert.ok(parent.getObjectByName("reader-crossed-leg"), "reader sits cross-legged");
  assert.ok(parent.getObjectByName("reader-newspaper"), "wide open broadsheet newspaper exists");
  const leaf = parent.getObjectByName("reader-newspaper-turn-leaf");
  assert.ok(leaf, "hinged page-turn leaf exists");
  const cup = parent.getObjectByName("reader-coffee-cup");
  assert.ok(cup, "coffee cup exists");
  assert.equal(cup.position.y, 0, "coffee cup sits flat on the bench slat (local y = 0)");

  assert.equal(getReaderPageTurnAngle(0, false), 0);
  assert.equal(getReaderPageTurnAngle(READER_PAGE_TURN_CYCLE - 1.05, true), 0, "reduced motion freezes page turn");
  const midTurn = getReaderPageTurnAngle(READER_PAGE_TURN_CYCLE - 1.05, false);
  assert.ok(midTurn > 0.4 && midTurn < Math.PI - 0.1, `expected mid-turn angle, got ${midTurn}`);
  actors.step({ ...stepOptions, simTime: READER_PAGE_TURN_CYCLE - 1.05, reducedMotion: false });
  assert.ok(leaf.rotation.y > 0.4, "leaf rotates during active page turn");
  actors.step({ ...stepOptions, simTime: READER_PAGE_TURN_CYCLE - 1.05, reducedMotion: true });
  assert.equal(leaf.rotation.y, 0, "reduced motion flattens page leaf");

  // Smoker ember is a child of the white cigarette cylinder (never floats detached).
  const cigarette = parent.getObjectByName("person-cigarette");
  const ember = parent.getObjectByName("person-ember");
  assert.ok(cigarette && ember, "cigarette and ember exist");
  assert.equal(ember.parent, cigarette, "ember is parented to the cigarette cylinder");

  // Family stroller trio: woman, stroller, baby, little girl holding side rail, 4 grounded wheels.
  assert.ok(parent.getObjectByName("family-stroller-trio"), "family trio root exists");
  assert.ok(parent.getObjectByName("family-woman"), "woman exists");
  assert.ok(parent.getObjectByName("family-baby"), "baby exists");
  assert.ok(parent.getObjectByName("family-little-girl"), "little girl exists");
  assert.ok(parent.getObjectByName("stroller-side-rail"), "side rail exists");
  assert.ok(parent.getObjectByName("girl-grip-arm"), "girl grip arm exists");
  const stroller = parent.getObjectByName("family-stroller");
  const wheelGroups = stroller.children.filter(c => c.type === "Group" && c.children.length === 2);
  assert.equal(wheelGroups.length, 4, "stroller has 4 wheels");
  for (const wg of wheelGroups) {
    assert.ok(Math.abs(wg.position.y - 0.11) < 1e-6, "wheel axle matches radius (grounded at y = 0)");
  }
});
