import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { loadBudgetConfig, parseGlbMetrics } from "../../../../../tools/check-asset-budget.mjs";
import { evaluateWorldCollisions } from "../../../../../tools/check-world-collisions.mjs";
import {
  BROOKLYN_EXTERIOR_PROP_PLACEMENTS,
  BROOKLYN_PHARMACY_PROP_PLACEMENTS,
  createBrooklynPropsGlbPlacer,
  getBrooklynPropColliders
} from "../src/scene/brooklyn-props-glb.js";
import { PARALLEL_STREET_OFFSET_X } from "../src/scene/brooklyn-parallel-block.js";

const ROOT = process.cwd();
const BUDGET = loadBudgetConfig(path.join(ROOT, "config/asset-budget.json"));
const ATLANTIC = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8"));

const EXPECTED_PROPS = [
  "pharmacy_bottle_pack.glb",
  "pharmacy_box_pack.glb",
  "vintage_cash_register.glb",
  "nyc_payphone_booth.glb",
  "alley_milk_crates.glb",
  "alley_cardboard_boxes.glb",
  "newspaper_honor_box.glb",
  "fire_escape_balcony.glb"
];

test("all 8 Brooklyn prop GLBs pass strict prop budget, grounding, zero BLEND, and MASK rules", () => {
  const targets = BUDGET.classes.prop;
  for (const name of EXPECTED_PROPS) {
    const rel = `worlds/packages/brooklyn-1984/assets/models/props/${name}`;
    const full = path.join(ROOT, "public", rel);
    assert.ok(fs.existsSync(full), `${rel} must exist`);
    assert.equal(BUDGET.assetClasses[rel], "prop");
    const buf = fs.readFileSync(full);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8").replace(/\0+$/, ""));
    const metrics = parseGlbMetrics(buf);
    assert.equal(metrics.ok, true);
    assert.ok(metrics.fileBytes <= targets.maxFileBytes, `${name} bytes ${metrics.fileBytes}`);
    assert.ok(metrics.triangles <= targets.maxTriangles, `${name} tris ${metrics.triangles}`);
    assert.ok(metrics.primitives <= targets.maxPrimitives, `${name} prims ${metrics.primitives}`);
    assert.ok(metrics.materials <= targets.maxMaterials, `${name} mats ${metrics.materials}`);
    assert.ok(metrics.maxTextureDim <= targets.maxTextureDim, `${name} tex ${metrics.maxTextureDim}`);
    assert.equal(gltf.images.every(i => !i.uri && Number.isInteger(i.bufferView)), true);
    for (const m of gltf.materials || []) {
      assert.notEqual(m.alphaMode, "BLEND", `${name} must not use BLEND`);
      if (m.alphaMode === "MASK") assert.equal(m.doubleSided, true);
    }
    let minY = Infinity;
    for (const mesh of gltf.meshes || []) {
      for (const prim of mesh.primitives || []) {
        const acc = gltf.accessors?.[prim.attributes?.POSITION];
        if (acc?.min && Number.isFinite(acc.min[1])) minY = Math.min(minY, acc.min[1]);
      }
    }
    assert.ok(Math.abs(minY) <= 0.015, `${name} minY=${minY}`);
  }
});

test("pharmacy props sit flush on exact counter and shelf Y planes with zero wall clipping", () => {
  const reg = BROOKLYN_PHARMACY_PROP_PLACEMENTS.find(p => p.id === "rx-register");
  assert.ok(reg);
  assert.equal(reg.y, 1.04, "cash register rests flush on checkout counter top 1.04m");
  assert.ok(reg.x > 7.97 && reg.x < 8.63 && reg.z > -22.33 && reg.z < -20.47);
  const validYs = new Set([1.04, 0.815, 1.265, 1.715, 2.165, 1.095, 1.575, 2.055]);
  for (const p of BROOKLYN_PHARMACY_PROP_PLACEMENTS) {
    assert.ok(validYs.has(p.y), `${p.id} unexpected Y=${p.y}`);
    assert.ok(p.x > 6.75 && p.x < 12.25 && p.z > -23.75 && p.z < -14.25, `${p.id} out of interior bounds`);
  }
});

test("exterior prop colliders preserve clear doorway, alley, and 65s walker clearance", () => {
  const cols = getBrooklynPropColliders({ parallelOffsetX: PARALLEL_STREET_OFFSET_X, includeAlley: true });
  assert.ok(cols.length >= 7);
  for (const c of cols) {
    for (const h of ATLANTIC.homes) {
      if (Math.sign(c.x) === Math.sign(h.entryPlaneX) && Math.abs(c.x - h.entryPlaneX) < 1.2) {
        assert.ok(Math.abs(c.z - h.doorCenterZ) > 1.2, `${c.id} blocks doorway ${h.id}`);
      }
    }
  }
  const fireEscapes = BROOKLYN_EXTERIOR_PROP_PLACEMENTS.filter(p => p.prop === "fireEscape");
  assert.ok(fireEscapes.length >= 2);
  for (const fe of fireEscapes) {
    assert.ok(fe.y >= 4.0, `${fe.id} must be mounted high >=4.0m`);
    assert.equal(fe.solid, false);
  }
  const report = evaluateWorldCollisions({ simSeconds: 65 });
  assert.equal(report.ok, true, report.violations.join("; "));
});

test("procedural mode cleanly bypasses GLB prop placement", async () => {
  let calls = 0;
  const placer = createBrooklynPropsGlbPlacer({
    enabled: false,
    assetLoader: { loadOptionalGltf: async () => { calls += 1; return null; } }
  });
  assert.equal(placer.enabled, false);
  assert.equal(await placer.load(), false);
  assert.equal(calls, 0);
  assert.equal(placer.dispose(), 0);
});
