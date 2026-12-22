// Brooklyn local street-prop GLB models: provenance paths, GLB v2 headers,
// procedural-renderer bypass, and Node/failed-load fallback safety.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BROOKLYN_LOCAL_MODELS,
  GLB_MAGIC,
  clampSidewalkPropX,
  isRenault5BadgeOrPlate,
  createBrooklynLocalModelPlacer,
  getLocalModelsForType,
  parseGlbHeader
} from "../public/src/three/brooklyn-local-models.js";
import { isBrooklynProceduralRenderer } from "../public/src/three/brooklyn-local-pbr.js";

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, "public", "assets");
const PROVENANCE = JSON.parse(fs.readFileSync(path.join(ASSETS_DIR, "PROVENANCE.json"), "utf8"));
const PROP_TYPES = ["lamp", "bench", "trash", "aircon", "car"];

function provenanceEntry(model) {
  return PROVENANCE.assets.find(asset => asset.id === model.id);
}

test("every local model id is a provenance-registered CC0 .glb under models/", () => {
  for (const model of BROOKLYN_LOCAL_MODELS) {
    const entry = provenanceEntry(model);
    assert.ok(entry, `missing PROVENANCE entry for ${model.id}`);
    assert.equal(entry.kind, "model");
    assert.match(entry.path, /^models\/.*\.glb$/, `${model.id} must live under models/ as .glb`);
    assert.equal(entry.license, "CC0-1.0");
    assert.equal(entry.verifiedDate, "2026-12-21");
    assert.equal(fs.existsSync(path.join(ASSETS_DIR, entry.path)), true, `missing GLB on disk: ${entry.path}`);
  }
});

test("every local model GLB has a valid v2 header and embedded 1K images", () => {
  for (const model of BROOKLYN_LOCAL_MODELS) {
    const entry = provenanceEntry(model);
    const bytes = fs.readFileSync(path.join(ASSETS_DIR, entry.path));
    const header = parseGlbHeader(bytes);
    assert.equal(header.ok, true, `${model.id} header invalid: ${header.reason}`);
    assert.equal(header.version, 2);
    assert.equal(header.length, bytes.length);

    const json = JSON.parse(bytes.subarray(20, 20 + header.jsonLength).toString("utf8"));
    assert.equal(json.asset?.version, "2.0");
    assert.equal(json.buffers?.[0]?.uri, undefined, `${model.id} buffer must be embedded`);
    assert.ok(Array.isArray(json.images) && json.images.length > 0);
    for (const image of json.images) {
      assert.equal(image.uri, undefined, `${model.id} images must be embedded`);
      assert.equal(typeof image.bufferView, "number");
      assert.ok(["image/jpeg", "image/png"].includes(image.mimeType));
      const view = json.bufferViews[image.bufferView];
      assert.ok(view.byteOffset + view.byteLength <= json.buffers[0].byteLength);
    }
  }
});

test("Renault 5 asset is a registered GLB v2 and omits optional CC0 attribution fields", () => {
  const entry = provenanceEntry({ id: "brooklyn-renault-5" });
  assert.ok(entry);
  assert.equal(entry.path, "models/brooklyn/renault-5.glb");
  assert.equal(fs.existsSync(path.join(ASSETS_DIR, entry.path)), true);
  const bytes = fs.readFileSync(path.join(ASSETS_DIR, entry.path));
  assert.equal(parseGlbHeader(bytes).ok, true);
  assert.equal("author" in entry, false);
  assert.equal("url" in entry, false);
});

test("Renault 5 badge and plate filter leaves ordinary body and wheel names intact", () => {
  for (const name of ["R5_Badge", "R5_PlateFront", "R5_PlateRear", "badge_renault", "Plate_Front"]) {
    assert.equal(isRenault5BadgeOrPlate(name), true, `${name} should be excluded`);
  }
  for (const name of ["R5_Body", "R5_Wheel_FL", "Tire_Rubber", "Paint_Yellow"]) {
    assert.equal(isRenault5BadgeOrPlate(name), false, `${name} should remain visible`);
  }
});

test("parseGlbHeader rejects short, bad-magic, and wrong-version buffers", () => {
  assert.equal(parseGlbHeader(Buffer.from([1, 2, 3])).ok, false);
  assert.equal(parseGlbHeader(null).ok, false);

  const header = Buffer.alloc(20);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20, 8);
  header.writeUInt32LE(0, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  assert.equal(parseGlbHeader(header).ok, true);

  const badMagic = Buffer.from(header);
  badMagic.writeUInt32LE(0x12345678, 0);
  assert.deepEqual(parseGlbHeader(badMagic), { ok: false, reason: "magic" });

  const badVersion = Buffer.from(header);
  badVersion.writeUInt32LE(1, 4);
  assert.deepEqual(parseGlbHeader(badVersion), { ok: false, reason: "version" });

  const badLength = Buffer.from(header);
  badLength.writeUInt32LE(24, 8);
  assert.deepEqual(parseGlbHeader(badLength), { ok: false, reason: "length" });
});

test("?renderer=procedural bypasses Renault 5 asset loading", async () => {
  assert.equal(isBrooklynProceduralRenderer("?renderer=procedural"), true);
  assert.equal(isBrooklynProceduralRenderer("?renderer=procedural&debug=1"), true);
  assert.equal(isBrooklynProceduralRenderer(""), false);
  assert.equal(isBrooklynProceduralRenderer("?renderer=three"), false);

  let loadCount = 0;
  const bypassed = createBrooklynLocalModelPlacer({
    enabled: !isBrooklynProceduralRenderer("?renderer=procedural"),
    assetLoader: {
      async loadOptionalGltf() {
        loadCount += 1;
        return null;
      }
    }
  });
  assert.equal(bypassed.isEnabled(), false);
  assert.deepEqual(await bypassed.placeRenault5({ parent: {}, slots: [{ position: [1, 0, 1] }] }), {
    placed: 0,
    hiddenNames: []
  });
  assert.equal(loadCount, 0);
  assert.equal(createBrooklynLocalModelPlacer({ assetLoader: {} }).isEnabled(), true);
});

test("Node fallback: missing browser/WebGL loader leaves procedural props visible", async () => {
  const proceduralMeshes = {
    lamp: [{ visible: true }],
    bench: [{ visible: true }],
    trash: [{ visible: true }]
  };
  const placer = createBrooklynLocalModelPlacer({ THREE: null, assetLoader: null, enabled: true });
  const parent = {
    add() {
      throw new Error("nothing may be added without a loader");
    }
  };
  const result = await placer.place({
    parent,
    streetProps: {
      furniture: { lamp: [{ position: [1, 0, 1] }] },
      proceduralMeshes
    }
  });
  assert.deepEqual(result, { placed: 0 });
  for (const meshes of Object.values(proceduralMeshes)) {
    for (const mesh of meshes) assert.equal(mesh.visible, true);
  }

  let loadCount = 0;
  const nodeSafe = createBrooklynLocalModelPlacer({
    THREE: null,
    assetLoader: {
      async loadOptionalGltf() {
        loadCount += 1;
        return null;
      }
    }
  });
  assert.deepEqual(await nodeSafe.placeRenault5({ parent, slots: [{ position: [1, 0, 1] }] }), {
    placed: 0,
    hiddenNames: []
  });
  assert.equal(loadCount, 0);
});

test("a failed GLB load keeps the procedural prop set untouched", async () => {
  const proceduralMeshes = { lamp: [{ visible: true }] };
  const placer = createBrooklynLocalModelPlacer({
    assetLoader: { loadOptionalGltf: async () => null },
    enabled: true
  });
  const parent = {
    children: [],
    add(child) {
      this.children.push(child);
    }
  };
  const result = await placer.place({
    parent,
    streetProps: {
      furniture: { lamp: [{ position: [0, 0, 0] }] },
      proceduralMeshes
    }
  });
  assert.deepEqual(result, { placed: 0 });
  assert.equal(proceduralMeshes.lamp[0].visible, true);
  assert.equal(parent.children.length, 0);
});

test("manifest covers every local model type with positive placement dimensions", () => {
  for (const type of PROP_TYPES) {
    assert.ok(getLocalModelsForType(type).length >= 1, `missing model for ${type}`);
  }
  const ids = BROOKLYN_LOCAL_MODELS.map(model => model.id);
  assert.equal(new Set(ids).size, ids.length, "model ids must be unique");
  for (const model of BROOKLYN_LOCAL_MODELS) {
    assert.ok((model.targetHeight || model.targetLength) > 0);
    assert.ok(PROP_TYPES.includes(model.propType));
  }
});

test("wall lamp scale/mount and sidewalk X clamping prevent oversized fixtures and curb overhang", () => {
  const wallLamp = BROOKLYN_LOCAL_MODELS.find(model => model.id === "brooklyn-street-lamp-02");
  assert.ok(wallLamp);
  assert.equal(wallLamp.mount, "wall");
  assert.ok(wallLamp.targetHeight > 0 && wallLamp.targetHeight <= 1.3);
  assert.ok(wallLamp.wallMountY >= 2.3 && wallLamp.wallMountY <= 3.1);

  // Sidewalk props stay strictly inside [5.5, 6.5] on both sides.
  assert.ok(clampSidewalkPropX(-5.8, 0.32) <= -5.88 + 1e-9);
  assert.ok(clampSidewalkPropX(-5.8, 0.32) >= -6.16 - 1e-9);
  assert.ok(clampSidewalkPropX(6.4, 0.34) <= 6.14 + 1e-9);
  assert.ok(clampSidewalkPropX(6.4, 0.34) >= 5.9 - 1e-9);
  // Roadway positions stay untouched.
  assert.equal(clampSidewalkPropX(0, 0.3), 0);
  assert.equal(clampSidewalkPropX(2.0, 0.3), 2.0);
});

console.log("Brooklyn local model tests OK: provenance paths, GLB v2 headers, procedural bypass, and fallback safety.");
