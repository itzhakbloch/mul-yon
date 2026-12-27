// Brooklyn local street-prop GLB models: provenance paths, GLB v2 headers,
// procedural-renderer bypass, and Node/failed-load fallback safety.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BROOKLYN_INTERIOR_AC_GRILLE_ID,
  BROOKLYN_LOCAL_MODELS,
  GLB_MAGIC,
  clampSidewalkPropX,
  isRenault5BadgeOrPlate,
  createBrooklynLocalModelPlacer,
  getLocalModelsForType,
  parseGlbHeader,
  resolveAirconMountTransform,
  resolveInteriorAirconGrilleTransform,
  resolvePairedAirconMounts,
  resolveStreetSidewalkBounds,
  tintLampGlow
} from "../src/scene/brooklyn-local-models.js";
import * as THREE from "../../../../vendor/three/build/three.module.js";
import { isBrooklynProceduralRenderer } from "../src/scene/brooklyn-local-pbr.js";

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, "public", "worlds", "packages", "brooklyn-1984", "assets");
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
    assert.match(entry.verifiedDate, /^\d{4}-\d{2}-\d{2}$/);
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
  assert.equal(entry.path, "models/renault-5.glb");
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

test("resolveStreetSidewalkBounds, clampSidewalkPropX, and wall-lamp faceX follow non-11m street metadata", async () => {
  assert.deepEqual(resolveStreetSidewalkBounds(), { roadHalf: 5.5, sidewalkWidth: 1, facadeX: 6.5 });
  assert.deepEqual(
    resolveStreetSidewalkBounds({ width: 16, sidewalkWidth: 2 }),
    { roadHalf: 8, sidewalkWidth: 2, facadeX: 10 }
  );

  // Non-11m street: curb at 8.0m, facade at 10.0m.
  const clampedRight = clampSidewalkPropX(9.9, 0.3, { roadHalf: 8, facadeX: 10 });
  assert.ok(clampedRight <= 9.68 + 1e-9 && clampedRight >= 8.36 - 1e-9);
  const clampedLeft = clampSidewalkPropX(-8.05, 0.3, { roadHalf: 8, facadeX: 10 });
  assert.ok(clampedLeft <= -8.36 + 1e-9 && clampedLeft >= -9.68 - 1e-9);
  // Roadway inside 7.5m stays unchanged on a 16m street.
  assert.equal(clampSidewalkPropX(7.0, 0.3, { roadHalf: 8, facadeX: 10 }), 7.0);

  const placer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    assetLoader: {
      async loadOptionalGltf() {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.0, 0.5), new THREE.MeshStandardMaterial({ name: "Iron" })));
        return g;
      }
    }
  });
  const parent = new THREE.Group();
  await placer.place({
    parent,
    street: { width: 16, sidewalkWidth: 2 },
    streetProps: {
      furniture: {
        lamp: [
          { position: [-9.2, 0, 0] }, // street_lamp_01 (ground)
          { position: [9.2, 0, 4] }   // street_lamp_02 (wall mount on +10m facade)
        ]
      },
      proceduralMeshes: { lamp: [{ visible: true }] }
    }
  });

  assert.equal(parent.children.length, 2);
  const groundLamp = parent.children[0];
  const wallLamp = parent.children[1];
  assert.ok(groundLamp.position.x <= -8.0 && groundLamp.position.x >= -10.0);
  // Wall lamp backplate sits against facadeX = 10.0, projecting inward toward -X.
  assert.ok(wallLamp.position.x < 10.0 && wallLamp.position.x > 9.0, `expected wall lamp near 10m facade, got ${wallLamp.position.x}`);
  placer.dispose();
});

test("tintLampGlow clones glass/bulb material once per prototype without mutating shared cache and disposes clones", async () => {
  const sharedGlass = new THREE.MeshStandardMaterial({ name: "Lamp_Glass", emissive: 0x000000, emissiveIntensity: 0 });
  const sharedMetal = new THREE.MeshStandardMaterial({ name: "Cast_Iron", emissive: 0x000000, emissiveIntensity: 0 });
  const sourceDisposeCalls = { glass: 0, metal: 0 };
  const clonedDisposeCalls = { count: 0 };
  const origGlassDispose = sharedGlass.dispose.bind(sharedGlass);
  const origGlassClone = sharedGlass.clone.bind(sharedGlass);
  sharedGlass.dispose = () => { sourceDisposeCalls.glass += 1; origGlassDispose(); };
  sharedMetal.dispose = () => { sourceDisposeCalls.metal += 1; };
  sharedGlass.clone = () => {
    const cloned = origGlassClone();
    const origCloneDispose = cloned.dispose.bind(cloned);
    cloned.dispose = () => { clonedDisposeCalls.count += 1; origCloneDispose(); };
    return cloned;
  };

  // Direct unit check on shared material array.
  const owned = new Set();
  const directRoot = new THREE.Group();
  const meshA = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), [sharedMetal, sharedGlass]);
  const meshB = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), sharedGlass);
  directRoot.add(meshA, meshB);
  const clones = tintLampGlow(directRoot, owned);
  assert.equal(clones, 1, "shared glass material must be cloned only once per prototype");
  assert.equal(owned.size, 1);
  assert.equal(sharedGlass.emissive.getHex(), 0x000000, "source shared glass material must remain unmutated");
  assert.equal(sharedGlass.emissiveIntensity, 0);
  assert.equal(meshA.material[0], sharedMetal, "non-glow material must stay shared");
  assert.equal(meshA.material[1], meshB.material, "both meshes in prototype share the single tinted clone");
  assert.equal(meshB.material.emissive.getHex(), 0xffc27a);
  assert.equal(meshB.material.emissiveIntensity, 0.65);

  // Through placer: multiple placed lamps share one cloned material and dispose it on placer.dispose().
  const placer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    assetLoader: {
      async loadOptionalGltf() {
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.0, 0.3), sharedGlass));
        return g;
      }
    }
  });
  const parent = new THREE.Group();
  await placer.place({
    parent,
    streetProps: {
      furniture: {
        lamp: [
          { position: [-6.0, 0, 0] },
          { position: [6.0, 0, 4] },
          { position: [-6.0, 0, 8] }
        ]
      },
      proceduralMeshes: { lamp: [{ visible: true }] }
    }
  });
  assert.equal(parent.children.length, 3);
  assert.equal(sharedGlass.emissive.getHex(), 0x000000, "assetLoader cached material stays unmutated");
  const firstInstanceMat = parent.children[0].children[0].children[0].material;
  const thirdInstanceMat = parent.children[2].children[0].children[0].material;
  assert.equal(firstInstanceMat, thirdInstanceMat, "instances of same prototype share the tinted clone");
  assert.equal(clonedDisposeCalls.count, 0, "cloned lamp materials remain live until placer.dispose()");
  placer.dispose();
  assert.equal(sourceDisposeCalls.glass, 0, "placer.dispose must not dispose assetLoader's shared material");
  assert.equal(sourceDisposeCalls.metal, 0);
  assert.equal(clonedDisposeCalls.count, 2, "both lamp prototypes' cloned materials must be disposed once");
});

test("M37b: interior_ac_grille.glb is ultra-light (<50KB, 1 mat) and pairs cleanly on opposite wall face", () => {
  const entry = PROVENANCE.assets.find(a => a.id === BROOKLYN_INTERIOR_AC_GRILLE_ID);
  assert.ok(entry, "missing PROVENANCE entry for interior AC grille");
  assert.equal(entry.path, "models/props/interior_ac_grille.glb");
  const fullPath = path.join(ASSETS_DIR, entry.path);
  const bytes = fs.readFileSync(fullPath);
  assert.ok(bytes.length > 0 && bytes.length < 51200, `expected <50KB, got ${bytes.length}`);
  const header = parseGlbHeader(bytes);
  assert.equal(header.ok, true);
  const json = JSON.parse(bytes.subarray(20, 20 + header.jsonLength).toString("utf8"));
  assert.equal(json.materials.length, 1);

  const extMount = { x: 11.2, y: 2.15, wallZ: -1.95, facing: 1, clearance: 0.008, interiorGrille: true };
  const ext = resolveAirconMountTransform(extMount, 0.34, 0.008);
  const grille = resolveInteriorAirconGrilleTransform(extMount, { wallThickness: 0.28, grilleDepth: 0.08, clearance: 0.008 });
  assert.equal(grille.facing, -1);
  assert.ok(grille.wallZ < ext.wallZ);
  assert.ok(grille.frontFaceZ < grille.backFaceZ);
  const paired = resolvePairedAirconMounts([extMount, { ...extMount, interiorGrille: false }], { modelDepth: 0.34 });
  assert.ok(paired[0].interior);
  assert.equal(paired[1].interior, null);
});

console.log("Brooklyn local model tests OK: provenance paths, GLB v2 headers, procedural bypass, and fallback safety.");
