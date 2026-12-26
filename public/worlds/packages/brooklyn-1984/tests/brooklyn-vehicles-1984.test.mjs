import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "../../../../vendor/three/build/three.module.js";

import {
  BROOKLYN_VEHICLES_1984,
  STEERING_WHEEL_NODE_NAME,
  WHEEL_NODE_NAMES,
  createBrooklynVehicles1984Controller,
  createVehicleGlbRigHandles,
  syncVehicleGlbRig
} from "../src/scene/brooklyn-vehicles-1984.js";

const ROOT = process.cwd();

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  assert.equal(magic, 0x46546c67, `${path.basename(filePath)} magic`);
  assert.equal(version, 2, `${path.basename(filePath)} glTF v2`);
  assert.equal(length, buf.length, `${path.basename(filePath)} exact byte length`);
  const jsonLen = buf.readUInt32LE(12);
  const jsonChunk = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  return jsonChunk;
}

test("1984 vehicle GLBs pass glTF header, node pivot, glass-only BLEND, and grounding checks", () => {
  for (const spec of BROOKLYN_VEHICLES_1984) {
    const filePath = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets", spec.path);
    assert.ok(fs.existsSync(filePath), `Missing ${spec.path}`);
    const gltf = parseGlb(filePath);

    const nodes = new Map((gltf.nodes || []).map(n => [n.name, n]));
    for (const wheelName of WHEEL_NODE_NAMES) {
      assert.ok(nodes.has(wheelName), `${spec.id} missing ${wheelName}`);
      const t = nodes.get(wheelName).translation || [0, 0, 0];
      assert.ok(Math.abs(t[1] - spec.wheelRadius) < 0.02, `${spec.id} ${wheelName} axle height ${t[1]}`);
    }
    assert.ok(nodes.has(STEERING_WHEEL_NODE_NAME), `${spec.id} missing ${STEERING_WHEEL_NODE_NAME}`);
    const swT = nodes.get(STEERING_WHEEL_NODE_NAME).translation || [0, 0, 0];
    assert.ok(swT[2] < -0.20, `${spec.id} steering wheel must sit ahead of driver center (z=${swT[2]})`);

    // Zero external URIs and BLEND only on glass materials.
    for (const img of gltf.images || []) {
      assert.equal(img.uri, undefined, `${spec.id} must embed all textures`);
    }
    for (const mat of gltf.materials || []) {
      if (mat.alphaMode === "BLEND") {
        assert.match(String(mat.name || ""), /glass/i, `${spec.id} unexpected BLEND on ${mat.name}`);
      }
    }

    // Grounded minY check using node translation + accessor min.
    let minY = Infinity;
    for (const node of gltf.nodes || []) {
      if (node.mesh === undefined) continue;
      const ty = (node.translation || [0, 0, 0])[1];
      for (const prim of gltf.meshes[node.mesh].primitives || []) {
        const acc = gltf.accessors[prim.attributes.POSITION];
        if (Array.isArray(acc?.min)) minY = Math.min(minY, acc.min[1] + ty);
      }
    }
    assert.ok(Math.abs(minY) <= 0.015, `${spec.id} grounded minY=${minY}`);
  }
});

test("createVehicleGlbRigHandles and syncVehicleGlbRig rotate wheels and steering column accurately", () => {
  const wrapper = new THREE.Group();
  const root = new THREE.Group();
  for (const name of WHEEL_NODE_NAMES) {
    const w = new THREE.Object3D();
    w.name = name;
    root.add(w);
  }
  const sw = new THREE.Object3D();
  sw.name = STEERING_WHEEL_NODE_NAME;
  // Simulate tilted steering column (-22 deg around X in Blender -> tilted around X in glTF)
  sw.rotation.set(-0.38, 0, 0);
  root.add(sw);
  wrapper.add(root);

  const rig = createVehicleGlbRigHandles(THREE, wrapper, { wheelRadius: 0.32, steeringRatio: 2.2 });
  assert.ok(rig);
  assert.equal(rig.wheels.length, 4);
  assert.equal(rig.frontWheels.length, 2);
  assert.equal(rig.wheels[0].rotation.order, "YXZ");

  const restQ = sw.quaternion.clone();
  // Drive forward (speed 3.2 m/s, dt 0.1s -> arc 0.32m -> 1.0 rad roll) & steer right (+0.2 rad).
  syncVehicleGlbRig(rig, { x: -4.2, y: 0.02, z: 5.0, yaw: 0.1, speed: 3.2, steerAngle: 0.2, dt: 0.1 });
  assert.equal(wrapper.position.x, -4.2);
  assert.equal(wrapper.rotation.y, -0.1);
  assert.ok(Math.abs(rig.wheels[0].rotation.x - (-1.0)) < 1e-6, "wheel rolls forward around local X");
  assert.ok(rig.frontWheels[0].rotation.y < 0, "right steer turns front wheels clockwise (-Y)");
  assert.equal(rig.wheels[2].rotation.y, 0, "rear wheels stay straight");

  // Steering wheel rotation must equal rest * R_localZ(-steerAngle * 2.2)
  const expectedQ = restQ.clone().multiply(
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.2 * 2.2)
  );
  assert.ok(sw.quaternion.angleTo(expectedQ) < 1e-6, "steering wheel spins cleanly around local +Z column axis");
});

test("vehicles 1984 controller bypasses cleanly under ?renderer=procedural", async () => {
  let loadCalls = 0;
  const parent = new THREE.Group();
  const controller = createBrooklynVehicles1984Controller({
    THREE,
    parent,
    assetLoader: { loadOptionalGltf: async () => { loadCalls += 1; return null; } },
    enabled: false,
    heroCarData: { id: "hero-sedan", position: [-4.25, 0, 8] }
  });
  const ok = await controller.load();
  assert.equal(ok, false);
  assert.equal(loadCalls, 0);
  assert.equal(parent.children.length, 0);
  controller.dispose();
});

test("vehicles 1984 controller mounts hero + parked GLBs, hides procedural slots, and disposes cleanly", async () => {
  const parent = new THREE.Group();
  const heroRig = { group: new THREE.Group() };
  const hiddenSlots = [];
  const drivableCarRigs = new Map();

  function makeFakeCar() {
    const g = new THREE.Group();
    for (const name of WHEEL_NODE_NAMES) {
      const w = new THREE.Object3D();
      w.name = name;
      g.add(w);
    }
    const sw = new THREE.Object3D();
    sw.name = STEERING_WHEEL_NODE_NAME;
    g.add(sw);
    return g;
  }

  const controller = createBrooklynVehicles1984Controller({
    THREE,
    parent,
    assetLoader: { loadOptionalGltf: async () => makeFakeCar() },
    enabled: true,
    heroCarData: { id: "hero-sedan", position: [-4.25, 0, 8], yaw: 0 },
    heroRig,
    parkedCars: [{ position: [4.25, 0, -12] }, { position: [-4.25, 0, -26] }, { position: [4.25, 0, 20] }, { position: [-4.25, 0, -40] }],
    hideParkedCarSlot: idx => hiddenSlots.push(idx),
    drivableCarRigs,
    streetSurfaceY: () => 0.02
  });

  const ok = await controller.load();
  assert.equal(ok, true);
  assert.equal(controller.getLoadedCount(), 3);
  assert.equal(heroRig.group.visible, false, "procedural hero hidden only after GLB loads");
  assert.ok(drivableCarRigs.has("hero-sedan"), "GLB hero rig registered for runtime driving");
  assert.deepEqual(hiddenSlots.sort((a, b) => a - b), [1, 3], "taxi=slot 1, wagon=slot 3, Renault 5 slots 0 & 2 untouched");
  assert.equal(parent.children.length, 3);

  controller.dispose();
  assert.equal(parent.children.length, 0);
});
