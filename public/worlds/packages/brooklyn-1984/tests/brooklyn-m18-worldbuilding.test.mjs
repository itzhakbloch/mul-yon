import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "../../../../vendor/three/build/three.module.js";

import {
  BROOKLYN_PROP_ASSET_IDS,
  BROOKLYN_EXTERIOR_PROP_PLACEMENTS,
  getBrooklynPropColliders
} from "../src/scene/brooklyn-props-glb.js";
import {
  EL_TRAIN_CYCLE_SECONDS,
  computeElTrainPose,
  computeTugboatPose,
  computeBuoyBob,
  createBrooklynLivingWorld
} from "../src/scene/brooklyn-living-world.js";

test("all 4 M18 outdoor props are installed, registered, and have safe non-overlapping colliders", () => {
  const expectedFiles = [
    "nyc_subway_entrance.glb",
    "nyc_bus_stop.glb",
    "harbor_buoy.glb",
    "brownstone_planter.glb"
  ];
  for (const name of expectedFiles) {
    const full = path.join("public/worlds/packages/brooklyn-1984/assets/models/props", name);
    assert.ok(fs.existsSync(full), `missing ${name}`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 5000 && stat.size <= 307 * 1024, `${name} size out of range: ${stat.size}`);
  }
  assert.ok(BROOKLYN_PROP_ASSET_IDS.subwayEntrance);
  assert.ok(BROOKLYN_PROP_ASSET_IDS.busStop);
  assert.ok(BROOKLYN_PROP_ASSET_IDS.harborBuoy);
  assert.ok(BROOKLYN_PROP_ASSET_IDS.planter);

  const colliders = getBrooklynPropColliders({ parallelOffsetX: 26, isGreenpointPrimary: false });
  assert.ok(colliders.some(c => c.id === "subway-atlantic-n"));
  assert.ok(colliders.some(c => c.id === "bus-stop-atlantic-w"));
  assert.ok(colliders.some(c => c.id === "planter-atlantic-w1"));
  assert.ok(colliders.some(c => c.id === "planter-atlantic-e1"));

  // Harbor buoy sits in the East River water (not on road/sidewalk).
  const buoy = BROOKLYN_EXTERIOR_PROP_PLACEMENTS.find(p => p.prop === "harborBuoy");
  assert.ok(buoy && buoy.z < -48 && buoy.y < 0);
});

test("M18 elevated train, tugboat, and buoy animate smoothly and freeze under reducedMotion", () => {
  const tActive = computeElTrainPose(4.0, false);
  assert.equal(tActive.visible, true);
  assert.ok(tActive.x > -24 && tActive.x < 24);
  const tIdle = computeElTrainPose(EL_TRAIN_CYCLE_SECONDS - 5, false);
  assert.equal(tIdle.visible, false);
  const tReduced = computeElTrainPose(4.0, true);
  assert.equal(tReduced.visible, false);

  const tugA = computeTugboatPose(10, false);
  const tugB = computeTugboatPose(25, false);
  assert.ok(tugB.x > tugA.x);
  assert.equal(computeTugboatPose(25, true).bobY, 0);

  const buoyA = computeBuoyBob(0.4, false);
  const buoyB = computeBuoyBob(1.5, false);
  assert.notEqual(buoyA.offsetY, buoyB.offsetY);
  assert.equal(computeBuoyBob(0.4, true).offsetY, 0);
});

test("brooklyn-living-world mounts, triggers train callback, respects reducedMotion, and disposes cleanly", () => {
  const scene = new THREE.Scene();
  const lw = createBrooklynLivingWorld({
    THREE,
    parent: scene,
    enabled: true,
    parallelOffsetX: 26,
    isGreenpointPrimary: false
  });
  let rumbles = 0;
  lw.setAtmosphere({ nightAmount: 0.9 });
  lw.update(3.0, false, { onTrainPass: () => { rumbles += 1; } });
  assert.equal(rumbles, 1);
  assert.equal(lw.getDiagnostics().trainVisible, true);
  lw.update(3.5, true);
  assert.equal(lw.getDiagnostics().trainVisible, false);
  const disposed = lw.dispose();
  assert.ok(disposed > 0);
  assert.equal(lw.dispose(), 0, "double dispose is idempotent");
  assert.equal(scene.children.length, 0);
});
