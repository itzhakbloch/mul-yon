import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "../../../../vendor/three/build/three.module.js";

import {
  BROOKLYN_BUILDING_GLB_OVERRIDES,
  listSeamlessWalkInBuildingIds
} from "../src/scene/brooklyn-building-glb.js";
import {
  buildSmartRoomBounds,
  extractSmartObjects
} from "../src/scene/brooklyn-smart-objects.js";
import {
  BROOKLYN_DINER_PROP_PLACEMENTS,
  BROOKLYN_RECORDS_PROP_PLACEMENTS,
  createBrooklynPropsGlbPlacer
} from "../src/scene/brooklyn-props-glb.js";

const ROOT = process.cwd();

function parseGlbNodes(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67);
  assert.equal(buf.readUInt32LE(4), 2);
  assert.equal(buf.readUInt32LE(8), buf.length);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
}

function gltfToSmartRoot(gltf) {
  const nodes = gltf.nodes.map(n => ({
    name: n.name || "",
    position: n.translation || [0, 0, 0],
    userData: n.extras || {},
    children: []
  }));
  gltf.nodes.forEach((n, i) => {
    for (const c of n.children || []) nodes[i].children.push(nodes[c]);
  });
  return { children: gltf.scenes[gltf.scene || 0].nodes.map(i => nodes[i]) };
}

test("all 4 Atlantic Ave storefronts are registered as seamless walk-in GLBs", () => {
  const ids = listSeamlessWalkInBuildingIds(BROOKLYN_BUILDING_GLB_OVERRIDES);
  for (const id of ["corner-pharmacy", "empire-barber", "needle-groove", "marina-diner"]) {
    assert.ok(ids.includes(id), `missing seamless walk-in id ${id}`);
  }
});

test("needle-groove.glb exports valid Smart Objects, clear doorway, and turntable anchor", () => {
  const glbPath = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/needle-groove.glb");
  assert.ok(fs.existsSync(glbPath));
  assert.ok(fs.statSync(glbPath).size <= 1572864);
  const gltf = parseGlbNodes(glbPath);
  const smart = extractSmartObjects(gltfToSmartRoot(gltf));
  assert.equal(smart.buildingId, "needle-groove");
  assert.equal(smart.seamlessWalkIn, true);
  assert.ok(smart.anchors.some(a => a.kind === "music" && a.action === "music-toggle"));
  assert.ok(smart.anchors.some(a => a.kind === "browse" && a.storefrontId === "needle-groove"));

  const room = buildSmartRoomBounds(smart, { position: [9.5, 0, -7], yaw: 0, scale: 1 });
  assert.ok(room && room.innerMaxX > room.innerMinX + 4.5);
  for (const p of BROOKLYN_RECORDS_PROP_PLACEMENTS) {
    assert.equal(p.y, 0.19, `${p.id} must rest flush on interior floor Y=0.19`);
    assert.ok(p.x > 6.75 && p.x < 12.25 && p.z > -11.75 && p.z < -2.25, `${p.id} outside Records bounds`);
  }
});

test("marina-diner.glb exports valid Smart Objects, Grid Viper arcade anchor, and jukebox anchor", () => {
  const glbPath = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/marina-diner.glb");
  assert.ok(fs.existsSync(glbPath));
  assert.ok(fs.statSync(glbPath).size <= 1572864);
  const gltf = parseGlbNodes(glbPath);
  const smart = extractSmartObjects(gltfToSmartRoot(gltf));
  assert.equal(smart.buildingId, "marina-diner");
  assert.equal(smart.seamlessWalkIn, true);
  assert.ok(smart.anchors.some(a => a.kind === "arcade" && a.action === "arcade"));
  assert.ok(smart.anchors.some(a => a.kind === "music" && a.action === "music-toggle"));

  const room = buildSmartRoomBounds(smart, { position: [9.5, 0, 5], yaw: 0, scale: 1 });
  assert.ok(room && room.innerMaxX > room.innerMinX + 4.5);
  for (const p of BROOKLYN_DINER_PROP_PLACEMENTS) {
    const validY = p.prop === "pieDisplay" ? 1.06 : 0.19;
    assert.equal(p.y, validY, `${p.id} must sit flush at Y=${validY}`);
    assert.ok(p.x > 6.75 && p.x < 12.25 && p.z > 0.25 && p.z < 9.75, `${p.id} outside Diner bounds`);
  }
});

test("createBrooklynPropsGlbPlacer batches repeated single-mesh props via InstancedMesh and disposes cleanly", async () => {
  const parent = new THREE.Group();
  const makeProto = name => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial());
    m.name = name;
    g.add(m);
    return g;
  };
  const placer = createBrooklynPropsGlbPlacer({
    THREE,
    parent,
    enabled: true,
    assetLoader: {
      loadProvenance: async () => ({ ok: true }),
      loadOptionalGltf: async id => makeProto(id)
    }
  });
  const ok = await placer.load();
  assert.equal(ok, true);
  assert.ok(placer.getInstancedGroupCount() >= 6, "repeated props should render via InstancedMesh");
  assert.equal(parent.children.length, 1);
  placer.dispose();
  assert.equal(parent.children.length, 0);
  assert.equal(placer.getPlacedCount(), 0);
});
