import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { loadBudgetConfig, parseGlbMetrics, parseImageDimensions } from "../../../../../tools/check-asset-budget.mjs";
import {
  BIRD_BEHAVIOR,
  BROOKLYN_BIRD_ANCHORS,
  createBirdFlockState,
  createBrooklynBirdsController,
  stepBirdFlockState
} from "../src/scene/brooklyn-birds.js";
import { PARALLEL_STREET_OFFSET_X } from "../src/scene/brooklyn-parallel-block.js";

const ROOT = process.cwd();
const BUDGET = loadBudgetConfig(path.join(ROOT, "config/asset-budget.json"));
const ATLANTIC = JSON.parse(fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8"));

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, "GLB magic");
  assert.equal(buf.readUInt32LE(4), 2, "GLB v2");
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8").replace(/\0+$/, ""));
  return { buf, gltf };
}

test("installed bird GLBs pass wildlife_rigged budget, 5 clips, MASK+doubleSided, zero BLEND, minY~0", () => {
  const targets = BUDGET.classes.wildlife_rigged;
  assert.ok(targets, "wildlife_rigged budget class must exist");
  const requiredClips = ["peck", "walk_bob", "takeoff", "flap_glide", "land"];
  for (const name of ["nyc_pigeon.glb", "house_sparrow.glb", "herring_gull.glb"]) {
    const rel = `worlds/packages/brooklyn-1984/assets/models/wildlife/${name}`;
    const full = path.join(ROOT, "public", rel);
    assert.ok(fs.existsSync(full), `${rel} must exist`);
    assert.equal(BUDGET.assetClasses[rel], "wildlife_rigged");
    const { buf, gltf } = parseGlb(full);
    const metrics = parseGlbMetrics(buf);
    assert.equal(metrics.ok, true);
    assert.ok(metrics.fileBytes <= targets.maxFileBytes, `${name} bytes ${metrics.fileBytes}`);
    assert.ok(metrics.triangles <= targets.maxTriangles, `${name} tris ${metrics.triangles}`);
    assert.ok(metrics.primitives <= targets.maxPrimitives, `${name} prims ${metrics.primitives}`);
    assert.ok(metrics.materials <= targets.maxMaterials, `${name} mats ${metrics.materials}`);
    assert.ok(metrics.maxTextureDim <= targets.maxTextureDim, `${name} tex ${metrics.maxTextureDim}`);
    assert.ok(metrics.maxJoints <= targets.maxJoints, `${name} joints ${metrics.maxJoints}`);
    assert.equal(gltf.images.every(img => !img.uri && Number.isInteger(img.bufferView)), true);
    const clipNames = (gltf.animations || []).map(a => a.name);
    for (const req of requiredClips) {
      assert.ok(clipNames.includes(req), `${name} missing clip ${req}`);
    }
    const mats = gltf.materials || [];
    assert.equal(mats.some(m => m.alphaMode === "BLEND"), false, `${name} must not use BLEND`);
    const maskMats = mats.filter(m => m.alphaMode === "MASK");
    assert.ok(maskMats.length >= 1, `${name} must have MASK feather material`);
    assert.ok(maskMats.every(m => m.doubleSided === true), `${name} MASK material must be doubleSided`);
    let minY = Infinity;
    for (const mesh of gltf.meshes || []) {
      for (const prim of mesh.primitives || []) {
        const acc = gltf.accessors?.[prim.attributes?.POSITION];
        if (acc?.min && Number.isFinite(acc.min[1])) minY = Math.min(minY, acc.min[1]);
      }
    }
    assert.ok(Math.abs(minY) <= 0.015, `${name} grounded minY=${minY}`);
  }
  for (const png of [
    "nyc_pigeon_dark_albedo.png",
    "nyc_pigeon_dark_feathers_albedo.png",
    "nyc_pigeon_pied_albedo.png",
    "nyc_pigeon_pied_feathers_albedo.png"
  ]) {
    const dim = parseImageDimensions(fs.readFileSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/textures/wildlife", png)));
    assert.ok(dim && dim.width <= 256 && dim.height <= 256, `${png} must be <=256px`);
  }
  // Variant GLBs must NOT be duplicated inside the repo.
  assert.equal(fs.existsSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/wildlife/nyc_pigeon_dark.glb")), false);
  assert.equal(fs.existsSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/assets/models/wildlife/nyc_pigeon_pied.glb")), false);
});

test("bird flock state machine cycles peck/walk_bob and flushes takeoff -> flap_glide -> land clearing rooftops", () => {
  const flock = createBirdFlockState({ parallelOffsetX: PARALLEL_STREET_OFFSET_X });
  const pigeon = flock.birds.find(b => b.id === "pigeon-01");
  assert.ok(pigeon);
  assert.equal(pigeon.state, "peck");

  // Natural idle cycle transitions peck -> walk_bob without startle.
  for (let i = 0; i < 60; i += 1) {
    stepBirdFlockState(flock, 0.1, { playerPos: [0, 1.65, 50] });
  }
  assert.ok(Math.abs(pigeon.x - pigeon.anchorX) <= BIRD_BEHAVIOR.maxStrutRadius + 0.25);

  // Player approach (<3.0m) triggers takeoff -> flap_glide -> land back at anchor.
  pigeon.state = "peck";
  stepBirdFlockState(flock, 0.05, { playerPos: [pigeon.x + 1.2, 1.65, pigeon.z] });
  assert.equal(pigeon.state, "takeoff");

  let maxY = 0;
  let sawGlide = false;
  let sawLand = false;
  for (let i = 0; i < 200; i += 1) {
    stepBirdFlockState(flock, 0.05, { playerPos: [0, 1.65, 50] });
    maxY = Math.max(maxY, pigeon.y);
    if (pigeon.state === "flap_glide") sawGlide = true;
    if (pigeon.state === "land") sawLand = true;
  }
  assert.equal(sawGlide, true, "must enter flap_glide");
  assert.equal(sawLand, true, "must enter land");
  assert.ok(maxY >= 14.0, `flight arc must clear 14m rooftops, got ${maxY.toFixed(2)}m`);
  assert.equal(pigeon.state, "peck", "must settle back to peck after landing");
  assert.ok(Math.hypot(pigeon.x - pigeon.anchorX, pigeon.z - pigeon.anchorZ) < 0.05);

  // Vehicle startle (<4.5m) triggers flush too.
  stepBirdFlockState(flock, 0.05, { playerPos: [0, 1.65, 50], vehiclePos: [pigeon.x - 3.6, 0, pigeon.z] });
  assert.equal(pigeon.state, "takeoff");
});

test("reducedMotion holds birds calm and grounded with zero startle flight", () => {
  const flock = createBirdFlockState({ parallelOffsetX: PARALLEL_STREET_OFFSET_X });
  const pigeon = flock.birds.find(b => b.id === "pigeon-01");
  const gull = flock.birds.find(b => b.id === "gull-01");
  const startGullX = gull.x;
  for (let i = 0; i < 40; i += 1) {
    stepBirdFlockState(flock, 0.05, { playerPos: [pigeon.x, 1.65, pigeon.z], reducedMotion: true });
  }
  assert.equal(pigeon.state, "peck");
  assert.equal(pigeon.y, pigeon.anchorY);
  assert.equal(gull.x, startGullX, "soaring gull must stay frozen under reducedMotion");
});

test("Atlantic Ave bird anchors stay clear of road lanes, cars, buildings, furniture, doors, and static NPCs", () => {
  const atlanticBirds = BROOKLYN_BIRD_ANCHORS.filter(a => a.street === "atlantic");
  assert.equal(atlanticBirds.filter(b => b.species === "pigeon").length, 7);
  assert.equal(atlanticBirds.filter(b => b.species === "sparrow").length, 4);
  for (const b of atlanticBirds) {
    assert.ok(Math.abs(b.x) >= 5.6 && Math.abs(b.x) <= 6.38, `${b.id} must stay on sidewalk (x=${b.x})`);
    for (const f of ATLANTIC.streetFurniture) {
      assert.ok(Math.hypot(b.x - f.position[0], b.z - f.position[2]) >= 0.55, `${b.id} too close to ${f.type}`);
    }
    for (const p of ATLANTIC.people) {
      if (p.patrol) continue;
      assert.ok(Math.hypot(b.x - p.position[0], b.z - p.position[2]) >= 0.5, `${b.id} overlaps static NPC`);
    }
    for (const c of ATLANTIC.cars) {
      assert.ok(Math.hypot(b.x - c.position[0], b.z - c.position[2]) >= 1.4, `${b.id} overlaps car`);
    }
  }
  const gulls = BROOKLYN_BIRD_ANCHORS.filter(a => a.street === "greenpoint" && a.species === "gull");
  assert.equal(gulls.length, 5);
});

test("procedural mode cleanly bypasses GLB bird loading", async () => {
  let loadCalls = 0;
  const ctrl = createBrooklynBirdsController({
    enabled: false,
    assetLoader: { loadOptionalGltf: async () => { loadCalls += 1; return null; } }
  });
  assert.equal(ctrl.enabled, false);
  assert.equal(await ctrl.load(), false);
  assert.equal(loadCalls, 0);
  assert.equal(ctrl.dispose(), 0);
});
