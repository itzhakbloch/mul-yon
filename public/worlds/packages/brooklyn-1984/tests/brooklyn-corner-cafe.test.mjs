import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CAFE_ASSET_IDS,
  buildCafeColliderSpecs,
  computeCafeNightParams,
  extractCafeMetadata
} from "../src/scene/brooklyn-corner-cafe.js";

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "../../../..");

function readGlbJson(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "GLB magic");
  assert.equal(buf.readUInt32LE(4), 2, "GLB v2");
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8").replace(/\0+$/, ""));
}

function loadCafeRootAsUserData() {
  const gltf = readGlbJson(path.join(PKG_ROOT, "assets/models/corner_cafe_1984.glb"));
  const rootNode = gltf.nodes.find(n => n.name === "corner_cafe_1984");
  assert.ok(rootNode && rootNode.extras, "corner_cafe_1984 root node with extras must exist");
  return { name: rootNode.name, userData: rootNode.extras, children: [] };
}

test("corner_cafe_1984.glb exports valid Café Napoli metadata extras", () => {
  const meta = extractCafeMetadata(loadCafeRootAsUserData());
  assert.ok(meta);
  assert.equal(meta.schemaVersion, 1);
  assert.deepEqual(meta.worldOrigin, [-11.4, 0, -43.9]);
  assert.ok(meta.collisionBoxes.length >= 6);
  assert.ok(meta.tableAnchors.length === 3);
  assert.ok(meta.planterAnchors.length === 3);
  assert.ok(meta.seatAnchors.length === 4);
  assert.ok(meta.standingAnchors.length === 2);
  assert.ok(meta.steamAnchors.length >= 4);
  assert.ok(meta.lightAnchors.length >= 4);
  assert.deepEqual(meta.glassMaterials, ["cafe_storefront_glass"]);
  assert.deepEqual(meta.emissiveNightMaterials, ["cafe_emissive_glow"]);
  assert.ok(meta.doorPortal && meta.doorPortal.id === "cafe-napoli-door");
});

test("Café Napoli colliders stay strictly clear of beggar, subway entrance, and west sidewalk walk lane", () => {
  const meta = extractCafeMetadata(loadCafeRootAsUserData());
  const specs = buildCafeColliderSpecs(meta);
  const beggar = { minX: -6.7, maxX: -5.9, minZ: -37.3, maxZ: -35.7 };
  const subway = { minX: -9.0, maxX: -6.2, minZ: -40.3, maxZ: -38.1 };

  for (const s of specs) {
    const a = s.aabb;
    const hitBeggar = a.minX < beggar.maxX && a.maxX > beggar.minX && a.minZ < beggar.maxZ && a.maxZ > beggar.minZ;
    const hitSubway = a.minX < subway.maxX && a.maxX > subway.minX && a.minZ < subway.maxZ && a.maxZ > subway.minZ;
    assert.equal(hitBeggar, false, `${s.id} must not overlap street-beggar`);
    assert.equal(hitSubway, false, `${s.id} must not overlap subway-atlantic-n`);
    // West public sidewalk walk lane x in [-6.65, -5.50] must stay open
    assert.ok(a.maxX <= -6.80, `${s.id} maxX=${a.maxX} encroaches on public sidewalk walk lane`);
  }
});

test("computeCafeNightParams ramps warm glow and adjusts glass readability smoothly", () => {
  const day = computeCafeNightParams(0);
  const night = computeCafeNightParams(1);
  assert.ok(night.emissiveIntensity > day.emissiveIntensity);
  assert.ok(night.lightScale > day.lightScale);
  assert.ok(night.glassOpacity < day.glassOpacity);
  assert.ok(day.glassOpacity > 0 && night.glassOpacity > 0);
});

test("all 5 Café Napoli GLBs are registered in PROVENANCE.json and asset-budget.json with zero studio paths", () => {
  const prov = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "assets/PROVENANCE.json"), "utf8"));
  const budget = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "config/asset-budget.json"), "utf8"));

  for (const assetId of Object.values(CAFE_ASSET_IDS)) {
    const entry = prov.assets.find(a => a.id === assetId);
    assert.ok(entry, `PROVENANCE.json missing ${assetId}`);
    assert.equal(entry.license, "User-Owned-Original");
    assert.equal(/studio\\/i.test(JSON.stringify(entry)), false, `${assetId} must not leak studio paths`);
    const budgetKey = `worlds/packages/brooklyn-1984/assets/${entry.path}`;
    assert.ok(budget.assetClasses[budgetKey], `asset-budget.json missing class for ${budgetKey}`);
    assert.ok(fs.existsSync(path.join(PKG_ROOT, "assets", entry.path)), `missing GLB file ${entry.path}`);
  }
});

test("cafe_patron_anims.glb contains all 4 looping patron clips with 0 meshes", () => {
  const gltf = readGlbJson(path.join(PKG_ROOT, "assets/models/characters/cafe_patron_anims.glb"));
  assert.equal((gltf.meshes || []).length, 0);
  const names = (gltf.animations || []).map(a => a.name).sort();
  assert.deepEqual(names, [
    "barista_counter_idle",
    "seated_read_paper",
    "seated_sip_coffee",
    "standing_lean_cup"
  ]);
});
