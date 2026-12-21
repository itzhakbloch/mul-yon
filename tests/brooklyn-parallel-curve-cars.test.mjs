import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import * as THREE from "../public/vendor/three/build/three.module.js";
import {
  CAR_VARIANTS,
  createContouredBodyGeometry,
  createContouredGreenhouseGeometry,
  createContouredRoofGeometry
} from "../public/src/three/brooklyn-car-geometry.js";
import { buildVehicles, AMBIENT_TRAFFIC } from "../public/src/three/brooklyn-vehicles.js";
import { createAvenuePathSpec, evaluateAvenuePath } from "../public/src/three/brooklyn-avenue-bend.js";
import {
  PARALLEL_ALLEY,
  PARALLEL_STREET_OFFSET_X,
  REAR_CONNECTOR,
  isInParallelAlley,
  isInRearConnector,
  isStreetToStreetBrooklynPortal,
  resolveParallelStreetLabel
} from "../public/src/three/brooklyn-parallel-block.js";
import { createBrooklynPhysicsWorld } from "../public/src/three/physics-world.js";
import { disposeSceneResources } from "../public/src/three/disposal.js";

const ROOT = process.cwd();
const atlanticData = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8"));
const greenpointData = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"), "utf8"));

test("contoured beveled car geometries build for sedan, wagon, and coupe and dispose cleanly", () => {
  const disposables = [];
  for (const variant of CAR_VARIANTS) {
    const body = createContouredBodyGeometry(THREE, variant.id, disposables);
    const glass = createContouredGreenhouseGeometry(THREE, variant.id, disposables);
    const roof = createContouredRoofGeometry(THREE, variant.id, disposables);
    assert.equal(body.type, "ExtrudeGeometry");
    assert.equal(glass.type, "ExtrudeGeometry");
    assert.equal(roof.type, "ExtrudeGeometry");
    assert.ok(body.attributes.position.count > 100, `${variant.id} body has contoured vertices`);
  }
  assert.ok(AMBIENT_TRAFFIC.firstPassSeconds <= 6.0, "first passing car arrives within 6s");

  const parent = new THREE.Group();
  const vehicles = buildVehicles({ THREE, parent, data: atlanticData });
  assert.ok(vehicles.heroRig, "hero sedan exists");
  const heroBody = parent.getObjectByName("hero-sedan-body");
  assert.equal(heroBody.geometry.type, "ExtrudeGeometry", "hero sedan uses extruded beveled profile");
  vehicles.heroRig.setCockpitView(true);
  assert.equal(vehicles.heroRig.glassCore.visible, false, "cockpit hides greenhouse glass");
  assert.equal(vehicles.heroRig.cockpitFurniture.visible, true, "cockpit shows the cabin seats");
  for (const name of [
    "hero-seat-driver-back",
    "hero-headrest-driver",
    "hero-seat-passenger-back",
    "hero-headrest-passenger",
    "hero-seat-rear-bench",
    "hero-headrest-rear",
    "hero-parcel-shelf"
  ]) {
    assert.ok(parent.getObjectByName(name), `${name} is built inside the hero car`);
  }
  vehicles.heroRig.setCockpitView(false);
  assert.equal(vehicles.heroRig.glassCore.visible, true);
  assert.equal(vehicles.heroRig.cockpitFurniture.visible, false, "cabin furniture stays out of the exterior silhouette");

  // Selective night lights: moving traffic + hero glow, parked cars stay dark.
  vehicles.setAtmosphere({ nightAmount: 1 });
  assert.ok(vehicles.parkedLensMaterials.length > 0);
  assert.ok(vehicles.ambientLensMaterials.length > 0);
  for (const mat of vehicles.parkedLensMaterials) {
    assert.ok(mat.emissiveIntensity <= 0.1, `parked lens ${mat.emissiveIntensity} stays dim`);
  }
  for (const mat of vehicles.ambientLensMaterials) {
    assert.ok(mat.emissiveIntensity > 1, `moving lens ${mat.emissiveIntensity} lights up`);
  }
  assert.ok(vehicles.heroRig.headMat.emissiveIntensity > 1, "hero car headlamps light up");

  disposeSceneResources(parent, disposables);
  assert.equal(parent.children.length, 0);
});

test("no parked, hero, or ambient car footprint overlaps a building or curb", () => {
  const carHalfX = 1.0;
  const carHalfZ = 2.05;
  for (const [world, offsetX] of [[atlanticData, 0], [greenpointData, PARALLEL_STREET_OFFSET_X]]) {
    const buildings = (world.buildings || []).map(building => ({
      id: building.id,
      minX: offsetX + building.position[0] - building.size[0] * 0.5,
      maxX: offsetX + building.position[0] + building.size[0] * 0.5,
      minZ: building.position[1] - building.size[2] * 0.5,
      maxZ: building.position[1] + building.size[2] * 0.5
    }));
    const roadHalf = (world.street?.width || 11) * 0.5;
    const curbs = [-1, 1].map(side => ({
      id: `curb-${side}`,
      minX: offsetX + side * (roadHalf - 0.08) - 0.09,
      maxX: offsetX + side * (roadHalf - 0.08) + 0.09,
      minZ: -Infinity,
      maxZ: Infinity
    }));
    for (const car of world.cars || []) {
      const footprint = {
        minX: offsetX + car.position[0] - carHalfX,
        maxX: offsetX + car.position[0] + carHalfX,
        minZ: car.position[2] - carHalfZ,
        maxZ: car.position[2] + carHalfZ
      };
      for (const box of [...buildings, ...curbs]) {
        const overlaps = footprint.maxX > box.minX && footprint.minX < box.maxX &&
          footprint.maxZ > box.minZ && footprint.minZ < box.maxZ;
        assert.equal(overlaps, false, `${car.id || "car"} at ${car.position} clears ${box.id}`);
      }
    }
  }
});

test("walkable curved avenue and continuation allow walking continuously past the straight block end", () => {
  const spec = createAvenuePathSpec(atlanticData.street);
  assert.ok(spec, "path spec builds from street");
  assert.ok(spec.totalLength > 55, `bend + continuation length ${spec.totalLength}`);

  const out = {};
  const atStart = evaluateAvenuePath(0, spec.startZ + 0.5, spec, { out });
  assert.equal(atStart.inside, true);
  assert.equal(evaluateAvenuePath(0, spec.startZ + 0.5, spec, { out }), out, "reuses scratch object");

  // Sample far along the straight continuation past the bend.
  const lastSeg = spec.segments[spec.segments.length - 1];
  const midContX = (lastSeg.ax + lastSeg.bx) * 0.5;
  const midContZ = (lastSeg.az + lastSeg.bz) * 0.5;
  const onCont = evaluateAvenuePath(midContX, midContZ, spec);
  assert.equal(onCont.inside, true, "continuation segment after the curve is walkable");
  assert.ok(onCont.alongDist > 35, "player travels well past the bend");

  // Physics lets player walk past z = 26 without hitting an invisible wall.
  const physics = createBrooklynPhysicsWorld({ CANNON, worldData: atlanticData });
  physics.setPlayerPose([0, 1.65, 25.4], Math.PI); // yaw PI faces +Z
  let res = null;
  for (let i = 0; i < 40; i += 1) {
    res = physics.stepPlayer(0.05, { forward: 1, strafe: 0, sprint: true, yaw: Math.PI, nowMs: i * 50 });
  }
  assert.ok(res.position[2] > 28, `player walked past z=26 onto curved bend (${res.position[2]})`);
  physics.dispose();
});

test("rear connector street lets players and cars loop between Atlantic and Greenpoint behind the end buildings", () => {
  const physics = createBrooklynPhysicsWorld({
    CANNON,
    worldData: atlanticData,
    siblingData: greenpointData,
    parallelEnabled: true
  });
  assert.equal(isInRearConnector(13, -40), true);
  assert.equal(isInRearConnector(13, -1), false, "mid-block alley is a separate opening");
  assert.ok(REAR_CONNECTOR.centerZ - REAR_CONNECTOR.halfWidthZ > atlanticData.movementBounds.minZ);
  assert.ok(REAR_CONNECTOR.centerZ + REAR_CONNECTOR.halfWidthZ < -38, "connector roadway stays behind the end buildings");
  for (const world of [atlanticData, greenpointData]) {
    for (const building of world.buildings || []) {
      const overlaps = REAR_CONNECTOR.roadMaxX > building.position[0] - building.size[0] * 0.5 &&
        REAR_CONNECTOR.roadMinX < building.position[0] + building.size[0] * 0.5 &&
        REAR_CONNECTOR.centerZ + REAR_CONNECTOR.halfWidthZ > building.position[1] - building.size[2] * 0.5 &&
        REAR_CONNECTOR.centerZ - REAR_CONNECTOR.halfWidthZ < building.position[1] + building.size[2] * 0.5;
      assert.equal(overlaps, false, `rear connector clears ${building.id}`);
    }
  }
  assert.equal(physics.isBlocked(13, -40), false, "rear connector roadway is walkable");
  assert.equal(physics.isCarBlocked(13, -40, 0), false, "rear connector roadway is drivable");

  physics.setPlayerPose([5.5, 1.65, -40], Math.PI / 2);
  let res = null;
  for (let i = 0; i < 60; i += 1) {
    res = physics.stepPlayer(0.05, { forward: 1, strafe: 0, sprint: true, yaw: Math.PI / 2, nowMs: i * 50 });
    assert.equal(res.transition, null, "no teleport while looping behind the block");
  }
  assert.ok(res.position[0] > 19.5, `player crossed the rear connector (${res.position[0]})`);
  physics.dispose();
});

test("parallel streets connect via the walkable mid-block alley with zero street-to-street teleport", () => {
  assert.equal(isStreetToStreetBrooklynPortal({ id: "atlantic-to-greenpoint", targetWorld: "era/1980s/nyc/brooklyn/greenpoint.json" }), true);
  assert.equal(isStreetToStreetBrooklynPortal({ id: "board-submarine", targetWorldId: "real-world:ocean:harbor-reef-dive" }), false);

  assert.equal(isInParallelAlley(13.0, -1.0), true);
  assert.equal(isInParallelAlley(13.0, -6.0), false);
  assert.equal(resolveParallelStreetLabel(5.0, "Atlantic", "Greenpoint", PARALLEL_STREET_OFFSET_X), "Atlantic");
  assert.equal(resolveParallelStreetLabel(PARALLEL_ALLEY.midX + 0.5, "Atlantic", "Greenpoint", PARALLEL_STREET_OFFSET_X), "Greenpoint");

  const physics = createBrooklynPhysicsWorld({
    CANNON,
    worldData: atlanticData,
    siblingData: greenpointData,
    parallelEnabled: true
  });

  // Walk continuously east from Atlantic sidewalk through alley to Greenpoint sidewalk.
  physics.setPlayerPose([5.5, 1.65, -1.0], Math.PI / 2); // yaw +PI/2 faces +X
  let res = null;
  for (let i = 0; i < 120; i += 1) {
    res = physics.stepPlayer(0.05, { forward: 1, strafe: 0, sprint: true, yaw: Math.PI / 2, nowMs: i * 50 });
    assert.equal(res.transition, null, "zero teleport portal while walking between parallel streets");
  }
  assert.ok(res.position[0] > 19.5, `player crossed alley onto Greenpoint (${res.position[0]})`);
  assert.equal(physics.isBlocked(13.0, -1.0), false, "mid-alley is unobstructed");
  assert.equal(physics.isBlocked(26.0, 10.0), false, "Greenpoint roadway is walkable");
  assert.equal(physics.isBlocked(26.0 - 9.5, 5.0), true, "Greenpoint buildings still collide");
  physics.dispose();
});
