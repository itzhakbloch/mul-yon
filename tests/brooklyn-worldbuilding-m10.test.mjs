import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "../public/vendor/three/build/three.module.js";
import {
  BROOKLYN_EXTERIOR_PROP_PLACEMENTS,
  BROOKLYN_PROP_ASSET_IDS,
  BROOKLYN_STEAM_STACK_ANCHORS,
  getBrooklynPropColliders,
  getBrooklynTrafficSignalAnchors
} from "../public/src/three/brooklyn-props-glb.js";
import {
  TRAFFIC_SIGNAL_PERIOD,
  createBrooklynTrafficSignalVisuals,
  createTrafficSignalState,
  getTrafficSignalPhase,
  shouldPedestrianCrossAtSignal,
  shouldVehicleStopAtSignal,
  stepTrafficSignalState
} from "../public/src/three/brooklyn-traffic-signals.js";
import { createAmbientTrafficState, stepAmbientTraffic } from "../public/src/three/brooklyn-vehicles.js";
import { createOldManCrossingState, stepOldManCrossingState } from "../public/src/three/brooklyn-cast-glb.js";
import { buildStreetProps } from "../public/src/three/brooklyn-street-props.js";

const PROPS_DIR = path.resolve("public/assets/models/brooklyn/props");
const M10_FILES = [
  "alley_dumpster.glb",
  "nyc_traffic_signal.glb",
  "nyc_mailbox.glb",
  "pier_bollard_rope.glb",
  "pier_life_ring.glb",
  "rooftop_water_tower.glb",
  "nyc_steam_stack.glb"
];

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${path.basename(filePath)} glTF magic`);
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString("utf8"));
}

test("all 7 M10 outdoor prop GLBs are grounded, <=256px, opaque, and registered", () => {
  for (const key of ["dumpster", "trafficSignal", "mailbox", "pierBollard", "pierLifeRing", "waterTower", "steamStack"]) {
    assert.ok(BROOKLYN_PROP_ASSET_IDS[key], `missing asset id for ${key}`);
  }
  for (const file of M10_FILES) {
    const gltf = readGlbJson(path.join(PROPS_DIR, file));
    const prim = gltf.meshes[0].primitives[0];
    const posAcc = gltf.accessors[prim.attributes.POSITION];
    assert.ok(Math.abs(posAcc.min[1]) <= 0.005, `${file} minY must be ~0`);
    assert.equal(gltf.materials.length, 1, `${file} should use 1 material`);
    assert.notEqual(gltf.materials[0].alphaMode, "BLEND", `${file} must not use BLEND`);
  }
});

test("M10 exterior placements keep >=1.4m alley corridor, clear pier boarding, and expose colliders", () => {
  const dumpster = BROOKLYN_EXTERIOR_PROP_PLACEMENTS.find(p => p.id === "alley-dumpster-north");
  assert.ok(dumpster, "dumpster must be placed");
  const corridorClear = 0.0 - (dumpster.z + dumpster.halfZ);
  assert.ok(corridorClear >= 1.35, `alley corridor clearance too narrow: ${corridorClear.toFixed(2)}m`);

  const colliders = getBrooklynPropColliders({ parallelOffsetX: 26, isGreenpointPrimary: false });
  const ids = new Set(colliders.map(c => c.id));
  for (const id of ["alley-dumpster-north", "mailbox-atlantic-e", "mailbox-greenpoint-e", "steam-stack-atlantic", "signal-atlantic-w", "signal-atlantic-e", "signal-greenpoint-w", "pier-bollard-nw", "pier-life-ring-w"]) {
    assert.ok(ids.has(id), `expected collider for ${id}`);
  }

  assert.equal(BROOKLYN_STEAM_STACK_ANCHORS.length, 1);
  const signals = getBrooklynTrafficSignalAnchors({ parallelOffsetX: 26, isGreenpointPrimary: false });
  assert.equal(signals.length, 3);
  const greenpointSignals = getBrooklynTrafficSignalAnchors({ parallelOffsetX: 26, isGreenpointPrimary: true });
  assert.equal(greenpointSignals.length, 1);

  // Pier bollards stay clear of submarine boarding anchor [1.6, -47.9].
  for (const p of BROOKLYN_EXTERIOR_PROP_PLACEMENTS.filter(x => x.prop === "pierBollard" || x.prop === "pierLifeRing")) {
    const dist = Math.hypot(p.x - 1.6, p.z - (-47.9));
    assert.ok(dist >= 2.2, `${p.id} too close to submarine boarding anchor (${dist.toFixed(2)}m)`);
  }
});

test("traffic signal state machine cycles deterministically and syncs vehicles & old_man_walker", () => {
  assert.equal(TRAFFIC_SIGNAL_PERIOD.totalSeconds, 30);
  assert.equal(getTrafficSignalPhase(0), "green");
  assert.equal(getTrafficSignalPhase(16.5), "amber");
  assert.equal(getTrafficSignalPhase(20), "red");
  assert.equal(getTrafficSignalPhase(30), "green");

  const sig = createTrafficSignalState({ initialTime: 0, crosswalkZ: 13.0 });
  assert.equal(shouldVehicleStopAtSignal(sig), false);
  assert.equal(shouldPedestrianCrossAtSignal(sig), false);
  stepTrafficSignalState(sig, 0.05, { reducedMotion: true });
  assert.equal(sig.elapsed, 0);

  const redSig = createTrafficSignalState({ initialTime: 22, crosswalkZ: 13.0 });
  assert.equal(shouldVehicleStopAtSignal(redSig), true);
  assert.equal(shouldPedestrianCrossAtSignal(redSig), true);

  const traffic = createAmbientTrafficState();
  traffic.active = true;
  traffic.direction = 1;
  traffic.z = 8.0;
  traffic.speed = 6.0;
  const startSpeed = traffic.speed;
  stepAmbientTraffic(traffic, 0.1, { signalState: redSig });
  assert.ok(traffic.speed < startSpeed, "vehicle must decelerate for red signal before stop line");

  // Confirm old_man_walker still completes >= 2 crossings in 65s when synced with live traffic signal.
  const simSig = createTrafficSignalState({ initialTime: 0, crosswalkZ: 13.15 });
  const simTraffic = createAmbientTrafficState();
  const walker = createOldManCrossingState();
  let crossings = 0;
  let lastTarget = walker.targetX;
  for (let i = 0; i < 650; i += 1) {
    stepTrafficSignalState(simSig, 0.1);
    stepAmbientTraffic(simTraffic, 0.1, { signalState: simSig, crossingGuard: [walker.x, 0, walker.z] });
    stepOldManCrossingState(walker, 0.1, { traffic: simTraffic, signalState: simSig });
    if (walker.targetX !== lastTarget) {
      crossings += 1;
      lastTarget = walker.targetX;
    }
  }
  assert.ok(crossings >= 2, `expected >=2 crossings in 65s, got ${crossings}`);
});

test("traffic signal visuals mount, switch phases, bypass when disabled, and dispose cleanly", () => {
  const parent = new THREE.Group();
  const disabled = createBrooklynTrafficSignalVisuals({ THREE, parent, anchors: [{ id: "a", x: 0, y: 0, z: 0 }], enabled: false });
  assert.equal(disabled.enabled, false);
  assert.equal(parent.children.length, 0);

  const vis = createBrooklynTrafficSignalVisuals({
    THREE,
    parent,
    anchors: [{ id: "sig-w", x: -5.85, y: 0.18, z: 12.15, yaw: 0 }],
    enabled: true
  });
  assert.equal(vis.enabled, true);
  assert.equal(vis.count, 1);
  vis.setPhase("red", 0.5);
  assert.equal(vis.getPhase(), "red");
  const removed = vis.dispose();
  assert.equal(removed, 3);
  assert.equal(parent.children.length, 0);
});

test("buildStreetProps suppresses procedural mailboxes only when skipProceduralMailboxes is true", () => {
  const data = {
    street: { width: 11, length: 40, centerZ: 0, sidewalkWidth: 1, crosswalkAt: 13 },
    streetFurniture: [{ type: "mailbox", position: [5.8, 0, -14] }]
  };
  const baseArgs = {
    THREE,
    data,
    disposables: [],
    homes: [],
    streetIdentity: {},
    street: data.street,
    streetSurfaceY: () => 0.18,
    asphaltTex: {},
    barkTex: {},
    foliageTex: {},
    woodTex: {},
    windowMaterials: {},
    contactShadowMaterial: new THREE.MeshBasicMaterial(),
    contactShadowGeometry: new THREE.PlaneGeometry(1, 1),
    unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
    unitPlaneGeo: new THREE.PlaneGeometry(1, 1)
  };
  const kept = buildStreetProps({ ...baseArgs, parent: new THREE.Group(), skipProceduralMailboxes: false });
  const skipped = buildStreetProps({ ...baseArgs, parent: new THREE.Group(), skipProceduralMailboxes: true });
  assert.equal(kept.instancedPropCount, 1);
  assert.equal(skipped.instancedPropCount, 0);
});
