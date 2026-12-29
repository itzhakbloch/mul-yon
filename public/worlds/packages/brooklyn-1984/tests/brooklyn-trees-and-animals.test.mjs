import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "../../../../vendor/three/build/three.module.js";

import {
  BROOKLYN_TREES_GLB,
  BROOKLYN_APARTMENT_FACADE_CLEARANCE_ZONES,
  createBrooklynTreesGlbController,
  resolveTreeCanopyClearance,
  resolveTreePlacementTransform
} from "../src/scene/brooklyn-trees-glb.js";
import {
  BROOKLYN_ALLEY_CAT_ANCHORS,
  BROOKLYN_ANIMAL_ASSETS,
  createBrooklynAnimalsController,
  findProceduralDogMeshes
} from "../src/scene/brooklyn-animals.js";

const ROOT = process.cwd();

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67);
  assert.equal(buf.readUInt32LE(4), 2);
  assert.equal(buf.readUInt32LE(8), buf.length);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
}

test("street tree GLBs use alphaMode=MASK doubleSided foliage, zero BLEND, zero external URIs, and ground at 0", () => {
  for (const spec of BROOKLYN_TREES_GLB) {
    const filePath = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets", spec.path);
    assert.ok(fs.existsSync(filePath), `Missing ${spec.path}`);
    const gltf = parseGlb(filePath);
    assert.ok(fs.statSync(filePath).size <= 409600);
    for (const img of gltf.images || []) assert.equal(img.uri, undefined);
    let hasMask = false;
    for (const mat of gltf.materials || []) {
      assert.notEqual(mat.alphaMode, "BLEND", `${spec.id} must not use BLEND`);
      if (mat.alphaMode === "MASK") {
        hasMask = true;
        assert.equal(mat.doubleSided, true, `${spec.id} MASK foliage must be doubleSided`);
      }
    }
    assert.equal(hasMask, true, `${spec.id} must have MASK foliage material`);
    let minY = Infinity;
    for (const m of gltf.meshes || []) {
      for (const p of m.primitives || []) {
        const acc = gltf.accessors[p.attributes.POSITION];
        if (Array.isArray(acc?.min)) minY = Math.min(minY, acc.min[1]);
      }
    }
    assert.ok(Math.abs(minY) <= 0.015, `${spec.id} minY=${minY}`);
  }
});

test("trees GLB controller respects curb-safe pit centers, hides procedural trees after load, and bypasses procedural mode", async () => {
  const street = { width: 11 };
  const tr = resolveTreePlacementTransform({ position: [5.5, 0, -4], height: 6.0 }, 0, street);
  assert.ok(tr.pit.streetEdgeAbsX >= 5.5 + 0.029, "tree pit must clear curb");

  // Procedural bypass
  let loadCalls = 0;
  const bypassCtrl = createBrooklynTreesGlbController({
    THREE,
    parent: new THREE.Group(),
    assetLoader: { loadOptionalGltf: async () => { loadCalls += 1; return new THREE.Group(); } },
    enabled: false,
    streetProps: { furniture: { tree: [{ position: [6, 0, 0] }] }, proceduralMeshes: { tree: [] } },
    street
  });
  assert.equal(await bypassCtrl.load(), false);
  assert.equal(loadCalls, 0);

  // Active load hides procedural trees only after both GLBs load
  const procMesh = new THREE.Mesh();
  const parent = new THREE.Group();
  const ctrl = createBrooklynTreesGlbController({
    THREE,
    parent,
    assetLoader: { loadOptionalGltf: async () => new THREE.Group() },
    enabled: true,
    streetProps: {
      furniture: { tree: [{ position: [5.8, 0, -4], height: 6.0 }, { position: [-5.8, 0, 4], height: 5.8 }] },
      proceduralMeshes: { tree: [procMesh] }
    },
    street
  });
  assert.equal(await ctrl.load(), true);
  assert.equal(procMesh.visible, false);
  assert.equal(ctrl.getLoadedCount(), 2);
  ctrl.dispose();
  assert.equal(parent.children.length, 0);
});

test("alley_cat and sidewalk_dog GLBs pass clip, joint, budget, zero-BLEND, and grounding checks", () => {
  for (const [key, spec] of Object.entries(BROOKLYN_ANIMAL_ASSETS)) {
    const filePath = path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets", spec.path);
    assert.ok(fs.existsSync(filePath), `Missing ${spec.path}`);
    const gltf = parseGlb(filePath);
    assert.ok(fs.statSync(filePath).size <= 524288);
    for (const img of gltf.images || []) assert.equal(img.uri, undefined);
    for (const mat of gltf.materials || []) assert.notEqual(mat.alphaMode, "BLEND");
    const joints = Math.max(...(gltf.skins || []).map(s => s.joints.length));
    assert.ok(joints > 0 && joints <= 12, `${key} joints=${joints}`);
    assert.ok((gltf.animations || []).length >= 2, `${key} needs >=2 clips`);
    let minY = Infinity;
    for (const m of gltf.meshes || []) {
      for (const p of m.primitives || []) {
        const acc = gltf.accessors[p.attributes.POSITION];
        if (Array.isArray(acc?.min)) minY = Math.min(minY, acc.min[1]);
      }
    }
    assert.ok(Math.abs(minY) <= 0.015, `${key} minY=${minY}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, "public", BROOKLYN_ANIMAL_ASSETS.cat.tuxedoVariantPath)));
});

test("animals controller hides procedural static-dog once loaded, mounts 2 alley cats, respects reducedMotion, and disposes", async () => {
  const parent = new THREE.Group();
  const procDog = new THREE.Mesh();
  procDog.name = "static-dog";
  parent.add(procDog);
  assert.equal(findProceduralDogMeshes(parent).length, 1);

  const ctrl = createBrooklynAnimalsController({
    THREE,
    parent,
    assetLoader: { loadOptionalGltf: async () => new THREE.Group() },
    enabled: true,
    dogSpecs: [{ type: "dog", name: "Benny", position: [5.55, 0, 4.3] }],
    streetSurfaceY: () => 0.18,
    includeCats: true
  });
  assert.equal(await ctrl.load(), true);
  assert.equal(procDog.visible, false, "procedural dog hidden only after GLB loads");
  assert.equal(ctrl.getLoadedCount(), BROOKLYN_ALLEY_CAT_ANCHORS.length + 1);
  ctrl.update(0.016, { reducedMotion: true });
  ctrl.dispose();
  assert.equal(parent.children.length, 1, "only original hidden procDog remains on parent");
});
test("street trees adjacent to bedroom_apartment/piano_apartment stay clear of 2nd-floor facades and windows", () => {
  const world = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8"));
  const trees = (world.streetFurniture || []).filter(x => x.type === "tree");
  const street = world.street || { width: 11 };
  const zones = BROOKLYN_APARTMENT_FACADE_CLEARANCE_ZONES;
  const byId = new Map(zones.map(z => [z.id, z]));

  const constrained = [];
  trees.forEach((raw, i) => {
    const tr = resolveTreePlacementTransform(raw, i, street);
    // Pit must remain inside sidewalk curb boundary (zero curb overhang)
    assert.ok(tr.pit.streetEdgeAbsX >= (street.width * 0.5) + 0.029, `tree ${i} pit overhangs curb`);
    if (!tr.facadeConstrainedBy) return;
    constrained.push({ i, tr, raw });
    const zone = byId.get(tr.facadeConstrainedBy);
    assert.ok(zone, `known zone for tree ${i}`);
    // Never squash: XZ scale stays near-uniform with Y (the old 0.18 XZ clamp
    // against Y=1.0 made skinny trees). Window clearance is handled by the
    // Z-nudge asserted below instead of extreme non-uniform scaling.
    assert.ok((tr.scaleX ?? tr.scale) >= 0.75 * (tr.scaleY ?? tr.scale), `tree ${i} squashed: scaleX=${tr.scaleX} scaleY=${tr.scaleY}`);
    // Must not sit in front of the 2nd-floor window span.
    const inWindowSpan = tr.z >= zone.minZ - 0.2 && tr.z <= zone.maxZ + 0.2;
    assert.equal(inWindowSpan, false, `tree ${i} sits in ${zone.id} window span at z=${tr.z}`);
  });

  // Both apartment-adjacent buildings must be covered by at least one constrained tree check.
  const covered = new Set(constrained.map(c => c.tr.facadeConstrainedBy));
  assert.ok(covered.has("bedroom_apartment"), "bedroom_apartment must have a constrained adjacent tree");
  assert.ok(covered.has("piano_apartment"), "piano_apartment must have a constrained adjacent tree");
});
