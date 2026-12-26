import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  extractSmartObjects,
  buildSmartRoomBounds,
  findNearestSmartAnchor,
  isPointInsideSmartRoom
} from "../src/scene/brooklyn-smart-objects.js";
import { computeWalkerGroundTransform } from "../src/scene/brooklyn-cast-glb.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../../..");

function parseGlb(relPath) {
  const buf = fs.readFileSync(path.join(REPO_ROOT, relPath));
  const jlen = buf.readUInt32LE(12);
  return {
    json: JSON.parse(buf.subarray(20, 20 + jlen).toString("utf8")),
    bin: buf.subarray(20 + jlen + 8)
  };
}

function buildMarinaDinerMockSmartObjects() {
  // Mirrors marina-diner local layout placed at x=12, z=5 (facing -X toward Atlantic Ave).
  const root = {
    name: "marina-diner",
    position: [0, 0, 0],
    userData: { smartSchema: 1, buildingId: "marina-diner", seamlessWalkIn: true },
    children: [
      {
        name: "col_wall_front_a",
        position: [-2.875, 1.7, 0],
        userData: { smartSchema: 1, role: "collider", shape: "box", size: [0.25, 3.4, 10], tag: "wall", blocksPlayer: true }
      },
      {
        name: "col_wall_back",
        position: [2.875, 1.7, 0],
        userData: { smartSchema: 1, role: "collider", shape: "box", size: [0.25, 3.4, 10], tag: "wall", blocksPlayer: true }
      },
      {
        name: "col_wall_side_a",
        position: [0, 1.7, -4.875],
        userData: { smartSchema: 1, role: "collider", shape: "box", size: [6, 3.4, 0.25], tag: "wall", blocksPlayer: true }
      },
      {
        name: "col_wall_side_b",
        position: [0, 1.7, 4.875],
        userData: { smartSchema: 1, role: "collider", shape: "box", size: [6, 3.4, 0.25], tag: "wall", blocksPlayer: true }
      },
      {
        name: "anchor_jukebox_01",
        position: [1.1, 0.19, -3.9],
        userData: {
          smartSchema: 1, role: "anchor", kind: "music", interactable: true,
          radius: 2.2, facing: [-1, 0, 0], prompt: "PLAY / PAUSE DINER JUKEBOX"
        }
      },
      {
        name: "anchor_arcade_01",
        position: [1.05, 0.19, 3.95],
        userData: {
          smartSchema: 1, role: "anchor", kind: "arcade", interactable: true,
          radius: 2.0, facing: [-1, 0, 0], prompt: "PLAY GRID VIPER · 1 TOKEN"
        }
      },
      {
        name: "anchor_door_entry",
        position: [-2.88, 0.19, -3.1],
        userData: {
          smartSchema: 1, role: "anchor", kind: "door-entry", interactable: true,
          radius: 1.5, facing: [-1, 0, 0], prompt: "ENTER MARINA DINER"
        }
      }
    ]
  };
  const placement = { position: [12, 0, 5], yaw: 0, scale: 1 };
  const smartObjects = extractSmartObjects(root);
  const roomBounds = buildSmartRoomBounds(smartObjects, placement);
  return { smartObjects, roomBounds, placement };
}

test("M14: interior-only smart anchors never leak into mid-block alley or sidewalk", () => {
  const { smartObjects, roomBounds, placement } = buildMarinaDinerMockSmartObjects();

  // Standing in mid-block alley right outside Marina Diner's north side wall (z = -0.5, x = 13.0).
  assert.equal(isPointInsideSmartRoom({ x: 13.0, z: -0.5 }, roomBounds), false);
  const alleyHit = findNearestSmartAnchor(smartObjects, { x: 13.0, y: 0.18, z: -0.5 }, {
    interactableOnly: true,
    placement,
    roomBounds
  });
  assert.equal(alleyHit, null, "Jukebox/interior anchor must NOT leak into the alley");

  // Standing inside Marina Diner beside jukebox (x = 12.8, z = 1.1).
  assert.equal(isPointInsideSmartRoom({ x: 12.8, z: 1.1 }, roomBounds), true);
  const insideHit = findNearestSmartAnchor(smartObjects, { x: 12.8, y: 0.19, z: 1.1 }, {
    interactableOnly: true,
    placement,
    roomBounds
  });
  assert.ok(insideHit, "Jukebox must be reachable inside the diner");
  assert.equal(insideHit.id, "anchor_jukebox_01");

  // Standing on street apron outside Marina Diner door (x = 8.4, z = 1.9).
  const apronHit = findNearestSmartAnchor(smartObjects, { x: 8.4, y: 0.18, z: 1.9 }, {
    interactableOnly: true,
    placement,
    roomBounds
  });
  assert.ok(apronHit, "Door entry should remain reachable from the street apron");
  assert.equal(apronHit.id, "anchor_door_entry");

  // Standing behind the door plane (inside/rear side) rejects exterior door-entry leak.
  const rearDoorHit = findNearestSmartAnchor(smartObjects, { x: 10.2, y: 0.19, z: 1.9 }, {
    interactableOnly: true,
    placement,
    roomBounds
  });
  assert.notEqual(rearDoorHit?.id, "anchor_door_entry");
});

test("M14: old_man_walker aluminum walker stays strictly grounded at y = 0 across stride", () => {
  const out = { x: 0, y: 99, z: 0, gripY: 0, width: 0 };
  for (let i = 0; i <= 20; i += 1) {
    const ph = (i / 20) * Math.PI * 2;
    const tf = computeWalkerGroundTransform({
      leftWristX: -0.24 + Math.sin(ph) * 0.02,
      leftWristY: 0.87 + Math.sin(ph * 2) * 0.04,
      leftWristZ: 0.28 + Math.cos(ph) * 0.06,
      rightWristX: 0.24 - Math.sin(ph) * 0.02,
      rightWristY: 0.89 - Math.sin(ph * 2) * 0.04,
      rightWristZ: 0.26 - Math.cos(ph) * 0.06,
      out
    });
    assert.equal(tf, out, "must write into provided out scratch (zero allocation)");
    assert.equal(tf.y, 0.0, "walker rubber feet must remain locked to y = 0.0");
    assert.ok(tf.z >= 0.26 && tf.z <= 0.48, "walker forward offset must stay in safe bounds");
    assert.ok(tf.gripY >= 0.80 && tf.gripY <= 0.96, "walker grip height must track wrists");
  }
});

test("M14: marina-diner doorway is completely clear of stone-trim plinth blockers", () => {
  const world = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8"));
  const bldg = world.buildings.find(b => b.id === "marina-diner");
  const home = world.homes.find(h => h.buildingId === "marina-diner");
  assert.ok(bldg && home);
  const facadeX = (bldg.side === "left" ? 1 : -1) * bldg.size[0] * 0.5;
  const doorZ = home.doorCenterZ - bldg.position[1];
  const doorW = home.doorwayWidth || 1.45;
  const { json, bin } = parseGlb("public/worlds/packages/brooklyn-1984/assets/models/marina-diner.glb");
  let blockers = 0;
  for (const node of json.nodes) {
    if (node.mesh == null || !/stone-trim/i.test(node.name || "")) continue;
    const mesh = json.meshes[node.mesh];
    for (const prim of mesh.primitives) {
      const pAcc = json.accessors[prim.attributes.POSITION];
      const iAcc = json.accessors[prim.indices];
      const pOff = (json.bufferViews[pAcc.bufferView].byteOffset || 0) + (pAcc.byteOffset || 0);
      const iOff = (json.bufferViews[iAcc.bufferView].byteOffset || 0) + (iAcc.byteOffset || 0);
      const idx = k => iAcc.componentType === 5123 ? bin.readUInt16LE(iOff + k * 2) : bin.readUInt32LE(iOff + k * 4);
      const vtx = i => [bin.readFloatLE(pOff + i * 12), bin.readFloatLE(pOff + i * 12 + 4), bin.readFloatLE(pOff + i * 12 + 8)];
      for (let t = 0; t < iAcc.count; t += 3) {
        const a = vtx(idx(t));
        const b = vtx(idx(t + 1));
        const c = vtx(idx(t + 2));
        const nearFacade = Math.max(a[0], b[0], c[0]) >= facadeX - 0.15 && Math.min(a[0], b[0], c[0]) <= facadeX + 0.15;
        const inDoorZ = Math.max(a[2], b[2], c[2]) > doorZ - doorW * 0.42 && Math.min(a[2], b[2], c[2]) < doorZ + doorW * 0.42;
        const inDoorY = Math.max(a[1], b[1], c[1]) > 0.22 && Math.min(a[1], b[1], c[1]) < 2.15;
        if (nearFacade && inDoorZ && inDoorY) blockers += 1;
      }
    }
  }
  assert.equal(blockers, 0, "marina-diner doorway must have zero stone-trim triangles blocking entry");
  assert.ok(json.materials.length <= 8, "marina-diner must remain within 8-material budget");
  assert.ok(json.images.some(im => im.name === "diner-awning-menu-atlas"), "marina-diner must embed painted menu atlas");
});

test("M14: old_man_walker.glb preserves smooth hands (>= 800 hand verts, no claw spikes)", () => {
  const { json, bin } = parseGlb("public/worlds/packages/brooklyn-1984/assets/models/characters/old_man_walker.glb");
  const jnames = json.skins[0].joints.map(ji => json.nodes[ji].name);
  const handJ = new Set();
  jnames.forEach((n, i) => { if (/finger|wrist|hand|metacarp|palm/i.test(n)) handJ.add(i); });
  const bodyNode = json.nodes.find(n => n.name && n.name.includes("body") && n.mesh != null);
  const prim = json.meshes[bodyNode.mesh].primitives[0];
  const jAcc = json.accessors[prim.attributes.JOINTS_0];
  const wAcc = json.accessors[prim.attributes.WEIGHTS_0];
  const pAcc = json.accessors[prim.attributes.POSITION];
  const iAcc = json.accessors[prim.indices];
  const jOff = (json.bufferViews[jAcc.bufferView].byteOffset || 0) + (jAcc.byteOffset || 0);
  const wOff = (json.bufferViews[wAcc.bufferView].byteOffset || 0) + (wAcc.byteOffset || 0);
  const pOff = (json.bufferViews[pAcc.bufferView].byteOffset || 0) + (pAcc.byteOffset || 0);
  const iOff = (json.bufferViews[iAcc.bufferView].byteOffset || 0) + (iAcc.byteOffset || 0);
  const isHandV = new Uint8Array(pAcc.count);
  let handVerts = 0;
  for (let v = 0; v < pAcc.count; v += 1) {
    let hw = 0;
    for (let k = 0; k < 4; k += 1) {
      const ji = jAcc.componentType === 5121 ? bin[jOff + v * 4 + k] : bin.readUInt16LE(jOff + (v * 4 + k) * 2);
      const wt = bin.readFloatLE(wOff + (v * 4 + k) * 4);
      if (handJ.has(ji)) hw += wt;
    }
    if (hw > 0.3) { isHandV[v] = 1; handVerts += 1; }
  }
  let maxEdge = 0;
  const idx = k => iAcc.componentType === 5123 ? bin.readUInt16LE(iOff + k * 2) : bin.readUInt32LE(iOff + k * 4);
  for (let t = 0; t < iAcc.count; t += 3) {
    const a = idx(t);
    const b = idx(t + 1);
    const c = idx(t + 2);
    if (!isHandV[a] && !isHandV[b] && !isHandV[c]) continue;
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const len = Math.hypot(
        bin.readFloatLE(pOff + u * 12) - bin.readFloatLE(pOff + v * 12),
        bin.readFloatLE(pOff + u * 12 + 4) - bin.readFloatLE(pOff + v * 12 + 4),
        bin.readFloatLE(pOff + u * 12 + 8) - bin.readFloatLE(pOff + v * 12 + 8)
      );
      if (len > maxEdge) maxEdge = len;
    }
  }
  assert.ok(handVerts >= 800, `Expected >= 800 hand verts, got ${handVerts}`);
  assert.ok(maxEdge <= 0.08, `Expected max hand edge <= 8cm, got ${(maxEdge * 100).toFixed(1)}cm`);
});
