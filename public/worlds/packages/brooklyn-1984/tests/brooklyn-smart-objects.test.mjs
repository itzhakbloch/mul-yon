import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as CANNON from "../../../../vendor/cannon-es/cannon-es.js";
import {
  SMART_OBJECT_SCHEMA_VERSION,
  buildSmartColliderSpecs,
  buildSmartRoomBounds,
  disposeSmartObjects,
  extractSmartObjects,
  findNearestSmartAnchor,
  transformSmartAnchor
} from "../src/scene/brooklyn-smart-objects.js";
import { createBrooklynPhysicsWorld } from "../src/scene/physics-world.js";

function loadGlbAsDuckTree(relPath) {
  const buf = fs.readFileSync(path.resolve(relPath));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString("utf8"));
  const nodes = (gltf.nodes || []).map(n => ({
    name: n.name || "",
    position: n.translation || [0, 0, 0],
    userData: n.extras || {},
    children: []
  }));
  (gltf.nodes || []).forEach((n, idx) => {
    for (const cIdx of n.children || []) nodes[idx].children.push(nodes[cIdx]);
  });
  const scene = gltf.scenes[gltf.scene || 0];
  return { name: "scene", position: [0, 0, 0], userData: {}, children: scene.nodes.map(i => nodes[i]) };
}

test("extractSmartObjects handles synthetic trees, malformed extras, and idempotent dispose", () => {
  const tree = {
    name: "gltf-scene",
    position: [0, 0, 0],
    userData: {},
    children: [{
      name: "demo-shop",
      position: [0, 0, 0],
      userData: { smartSchema: 1, buildingId: "demo-shop", seamlessWalkIn: true },
      children: [
        {
          name: "col_ok",
          position: [1, 1, 2],
          userData: { smartSchema: 1, role: "collider", shape: "box", size: [2, 2, 0.5], tag: "wall", blocksCamera: true, blocksPlayer: true }
        },
        {
          name: "col_bad_size",
          position: [0, 0, 0],
          userData: { smartSchema: 1, role: "collider", shape: "box", size: [-1, 2, 2] }
        },
        {
          name: "anchor_ok",
          position: [0, 0.19, 1],
          userData: { smartSchema: 1, role: "anchor", kind: "browse", facing: [3, 0, 4], interactable: true, radius: 1.5, prompt: "LOOK" }
        },
        {
          name: "anchor_bad_kind",
          position: [0, 0, 0],
          userData: { smartSchema: 1, role: "anchor", kind: "" }
        }
      ]
    }]
  };

  const smart = extractSmartObjects(tree);
  assert.equal(smart.schemaVersion, SMART_OBJECT_SCHEMA_VERSION);
  assert.equal(smart.buildingId, "demo-shop");
  assert.equal(smart.seamlessWalkIn, true);
  assert.equal(smart.colliders.length, 1);
  assert.equal(smart.anchors.length, 1);
  assert.ok(Math.abs(smart.anchors[0].facing[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(smart.anchors[0].facing[2] - 0.8) < 1e-6);

  const rot90 = buildSmartColliderSpecs(smart, { position: [10, 0, -5], yaw: Math.PI / 2 });
  assert.ok(Math.abs(rot90[0].center[0] - 12) < 1e-5);
  assert.ok(Math.abs(rot90[0].center[2] - (-6)) < 1e-5);
  assert.ok(Math.abs(rot90[0].size[0] - 0.5) < 1e-5);
  assert.ok(Math.abs(rot90[0].size[2] - 2.0) < 1e-5);

  const anchorRot = transformSmartAnchor(smart.anchors[0], { position: [10, 0, -5], yaw: Math.PI });
  assert.ok(Math.abs(anchorRot.worldPosition[2] - (-6)) < 1e-5);
  assert.ok(Math.abs(anchorRot.worldFacing[2] - (-0.8)) < 1e-5);

  disposeSmartObjects(smart);
  disposeSmartObjects(smart);
  assert.equal(smart.colliders.length, 0);
  assert.equal(smart.anchors.length, 0);
  assert.equal(smart.byId.size, 0);
});

test("corner-pharmacy.glb Smart Objects drive valid world colliders, anchors, and room bounds", () => {
  const tree = loadGlbAsDuckTree("public/worlds/packages/brooklyn-1984/assets/models/corner-pharmacy.glb");
  const smart = extractSmartObjects(tree);
  assert.equal(smart.buildingId, "corner-pharmacy");
  assert.equal(smart.seamlessWalkIn, true);
  assert.equal(smart.colliders.length, 11);
  assert.equal(smart.anchors.length, 5);

  const placement = { position: [9.5, 0, -19], yaw: 0, scale: 1 };
  const specs = buildSmartColliderSpecs(smart, placement);
  const frontA = specs.find(s => s.id === "col_wall_front_a");
  const frontB = specs.find(s => s.id === "col_wall_front_b");
  assert.ok(frontA && frontB);
  const gap = Math.max(frontA.aabb.minZ, frontB.aabb.minZ) - Math.min(frontA.aabb.maxZ, frontB.aabb.maxZ);
  assert.ok(gap >= 1.5, `Expected unobstructed doorway >= 1.5m, got ${gap}`);

  const room = buildSmartRoomBounds(smart, placement);
  assert.ok(room.innerMinX > 6.6 && room.innerMinX < 6.9);
  assert.ok(room.innerMaxX > 12.1 && room.innerMaxX < 12.4);
  assert.ok(Math.abs(room.floorY - 0.19) < 0.02);

  const nearCounter = findNearestSmartAnchor(smart, { x: 10.2, y: 1.65, z: -19 }, { interactableOnly: true, placement });
  assert.equal(nearCounter?.id, "anchor_counter_browse");
  assert.equal(nearCounter?.storefrontId, "corner-pharmacy");
  const tooFar = findNearestSmartAnchor(smart, { x: 5.0, y: 1.65, z: -19 }, { interactableOnly: true, placement });
  assert.equal(tooFar, null);
});

test("seamless walk-in physics lets player walk straight into corner-pharmacy without teleporting", () => {
  const worldData = JSON.parse(fs.readFileSync("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", "utf8"));
  const tree = loadGlbAsDuckTree("public/worlds/packages/brooklyn-1984/assets/models/corner-pharmacy.glb");
  const smart = extractSmartObjects(tree);
  const placement = { position: [9.5, 0, -19], yaw: 0, scale: 1 };
  const specs = buildSmartColliderSpecs(smart, placement);
  const room = buildSmartRoomBounds(smart, placement);

  const physics = createBrooklynPhysicsWorld({
    CANNON,
    worldData,
    seamlessWalkInIds: ["corner-pharmacy"]
  });
  physics.setBuildingSmartColliders("corner-pharmacy", specs, room);

  // Walk straight east through the doorway (yaw = +PI/2 faces +X).
  physics.setPlayerPose([5.8, 1.65, -19.0], Math.PI / 2);
  let last = null;
  for (let i = 0; i < 45; i += 1) {
    last = physics.stepPlayer(1 / 30, { forward: 1, yaw: Math.PI / 2 });
    assert.equal(last.transition, null, "Must never trigger home-enter teleport");
    assert.equal(physics.getMode(), "exterior");
  }
  assert.ok(last.position[0] > 8.5, `Expected player well inside pharmacy, got x=${last.position[0]}`);
  assert.ok(Math.abs(last.surfaceY - 0.19) < 0.02, `Expected floorY 0.19, got ${last.surfaceY}`);

  // Keep walking toward col_counter_back (minX ~ 10.77): must stop before it.
  for (let i = 0; i < 45; i += 1) {
    last = physics.stepPlayer(1 / 30, { forward: 1, yaw: Math.PI / 2 });
  }
  assert.ok(last.position[0] < 10.77, `Expected back counter to block player, got x=${last.position[0]}`);

  // Off-doorway front wall (z = -17.0) blocks entry from outside.
  physics.setPlayerPose([5.8, 1.65, -17.0], Math.PI / 2);
  for (let i = 0; i < 30; i += 1) {
    last = physics.stepPlayer(1 / 30, { forward: 1, yaw: Math.PI / 2 });
  }
  assert.ok(last.position[0] < 6.5, `Expected front wall to block player, got x=${last.position[0]}`);
  physics.dispose();

  // Without seamlessWalkInIds, corner-pharmacy keeps legacy teleport behavior.
  const legacy = createBrooklynPhysicsWorld({ CANNON, worldData });
  legacy.setPlayerPose([5.8, 1.65, -19.0], Math.PI / 2);
  let entered = false;
  for (let i = 0; i < 30; i += 1) {
    const res = legacy.stepPlayer(1 / 30, { forward: 1, yaw: Math.PI / 2 });
    if (res.transition?.kind === "home-enter" && res.transition.target?.buildingId === "corner-pharmacy") {
      entered = true;
      break;
    }
  }
  assert.equal(entered, true, "Legacy path without seamlessWalkInIds must still enterHome");
  legacy.dispose();
});
