import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  ASSET_CLASS_TARGETS,
  DEFAULT_DEVICE_TIERS,
  detectDeviceTier,
  estimateGeometryVramBytes,
  estimateObjectVramBytes,
  estimateTextureVramBytes,
  getDeviceTierBudget,
  measureObjectVram
} from "../public/src/core/engine/asset-budget.js";
import {
  classifyAssetResidency,
  evaluateAssetBudget,
  formatBudgetReport,
  loadBudgetConfig,
  parseGlbMetrics,
  parseHdrMetrics,
  parseImageDimensions
} from "../tools/check-asset-budget.mjs";

const ROOT = process.cwd();
const CONFIG_PATH = path.join(ROOT, "config", "asset-budget.json");
const ASSETS_DIR = path.join(ROOT, "public", "assets");

function makeTempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-budget-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function makePngHeader(width, height) {
  const buf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

function makeJpegHeader(width, height, marker = 0xc0) {
  const buf = Buffer.alloc(16);
  buf[0] = 0xff; buf[1] = 0xd8; // SOI
  buf[2] = 0xff; buf[3] = marker;
  buf.writeUInt16BE(11, 4); // segment length
  buf[6] = 8; // precision
  buf.writeUInt16BE(height, 7);
  buf.writeUInt16BE(width, 9);
  buf[11] = 3; // components
  buf[12] = 0xff; buf[13] = 0xd9; // EOI
  return buf;
}

function makeWebpVp8x(width, height) {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8X", 12, "ascii");
  buf.writeUInt32LE(10, 16);
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff; buf[25] = (w >> 8) & 0xff; buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff; buf[28] = (h >> 8) & 0xff; buf[29] = (h >> 16) & 0xff;
  return buf;
}

function makeWebpVp8l(width, height) {
  const buf = Buffer.alloc(25);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(17, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8L", 12, "ascii");
  buf.writeUInt32LE(5, 16);
  buf[20] = 0x2f;
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  buf.writeUInt32LE(packed >>> 0, 21);
  return buf;
}

function buildGlb(gltf, binChunks = []) {
  const jsonRaw = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonBuf = jsonPad > 0 ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw;

  const binRaw = binChunks.length > 0 ? Buffer.concat(binChunks) : Buffer.alloc(0);
  const binPad = (4 - (binRaw.length % 4)) % 4;
  const binBuf = binPad > 0 ? Buffer.concat([binRaw, Buffer.alloc(binPad, 0)]) : binRaw;

  const hasBin = binBuf.length > 0;
  const totalLen = 12 + 8 + jsonBuf.length + (hasBin ? 8 + binBuf.length : 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHead = Buffer.alloc(8);
  jsonHead.writeUInt32LE(jsonBuf.length, 0);
  jsonHead.writeUInt32LE(0x4e4f534a, 4);

  if (!hasBin) return Buffer.concat([header, jsonHead, jsonBuf]);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(binBuf.length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHead, jsonBuf, binHead, binBuf]);
}

test("config/asset-budget.json matches public/src/core/engine/asset-budget.js exactly", () => {
  const config = loadBudgetConfig(CONFIG_PATH);
  assert.deepEqual(config.classes, ASSET_CLASS_TARGETS);
  assert.deepEqual(config.deviceTiers, DEFAULT_DEVICE_TIERS);
  assert.equal(config.classes.prop.maxTriangles, 1500);
  assert.equal(config.classes.prop_large.maxTriangles, 3200);
  assert.equal(config.classes.prop_large.maxFileBytes, 409600);
  assert.equal(config.classes.texture.maxTextureDim, 512);
  const largeProps = Object.entries(config.assetClasses)
    .filter(([, cls]) => cls === "prop_large")
    .map(([asset]) => asset);
  assert.deepEqual(largeProps, ["worlds/packages/brooklyn-1984/assets/models/modular_street_seating.glb"]);
});

test("detectDeviceTier and VRAM estimators handle desktop, mobile, and shared resource dedup", () => {
  assert.equal(detectDeviceTier(null), "desktop");
  assert.equal(detectDeviceTier({ userAgent: "Mozilla/5.0 (Linux; Android 14)" }), "mobile");
  assert.equal(detectDeviceTier({ coarsePointer: true, screenWidth: 412 }), "mobile");
  assert.equal(detectDeviceTier({ deviceMemory: 4 }), "mobile");
  assert.equal(detectDeviceTier({ hardwareConcurrency: 4 }), "mobile");
  assert.equal(detectDeviceTier({ deviceMemory: 16, hardwareConcurrency: 12, screenWidth: 1920 }), "desktop");
  assert.equal(getDeviceTierBudget("mobile"), DEFAULT_DEVICE_TIERS.mobile);
  assert.equal(getDeviceTierBudget("desktop"), DEFAULT_DEVICE_TIERS.desktop);

  assert.equal(estimateTextureVramBytes(0, 512), 0);
  assert.equal(estimateTextureVramBytes(512, 512, { mipmaps: false }), 512 * 512 * 4);
  assert.equal(estimateTextureVramBytes(512, 512, { mipmaps: true }), Math.ceil((512 * 512 * 4 * 4) / 3));

  const geo = {
    uuid: "geo-shared",
    attributes: { position: { array: new Float32Array(12) } },
    index: { array: new Uint16Array(6) }
  };
  assert.equal(estimateGeometryVramBytes(geo), 48 + 12);
  assert.equal(estimateGeometryVramBytes(null), 0);

  const tex = { uuid: "tex-shared", image: { width: 256, height: 256 } };
  const matA = { map: tex, roughnessMap: tex };
  const matB = { map: tex, uniforms: { uTex: { value: { uuid: "tex-u", isTexture: true, image: { width: 64, height: 64 } } } } };
  const root = {
    children: [
      { geometry: geo, material: matA },
      { geometry: geo, material: [matB] }
    ]
  };
  const measured = measureObjectVram(root);
  assert.equal(measured.geometryCount, 1);
  assert.equal(measured.textureCount, 2);
  assert.equal(measured.geometryBytes, 60);
  assert.equal(
    measured.textureBytes,
    estimateTextureVramBytes(256, 256) + estimateTextureVramBytes(64, 64)
  );
  assert.equal(estimateObjectVramBytes(root), measured.totalBytes);
});

test("parseImageDimensions reads PNG, JPEG, WebP VP8X, and WebP VP8L headers", () => {
  assert.deepEqual(parseImageDimensions(makePngHeader(512, 256)), { width: 512, height: 256, format: "png" });
  assert.deepEqual(parseImageDimensions(makeJpegHeader(1024, 512, 0xc0)), { width: 1024, height: 512, format: "jpeg" });
  assert.deepEqual(parseImageDimensions(makeJpegHeader(640, 480, 0xc2)), { width: 640, height: 480, format: "jpeg" });
  assert.deepEqual(parseImageDimensions(makeWebpVp8x(800, 600)), { width: 800, height: 600, format: "webp" });
  assert.deepEqual(parseImageDimensions(makeWebpVp8l(320, 240)), { width: 320, height: 240, format: "webp" });
  assert.equal(parseImageDimensions(Buffer.from([1, 2, 3])), null);
});

test("parseGlbMetrics computes triangles by mode, joints, embedded images, data URI, VRAM, and rejects invalid headers", () => {
  const png = makePngHeader(256, 256);
  const jpg = makeJpegHeader(128, 64);
  const dataPng = makePngHeader(64, 64);
  const glb = buildGlb({
    asset: { version: "2.0" },
    accessors: [
      { count: 9, componentType: 5123, type: "SCALAR" }, // 0: TRIANGLES indices -> 3 tris
      { count: 6, componentType: 5126, type: "VEC3" },   // 1: TRIANGLE_STRIP pos -> 4 tris
      { count: 5, componentType: 5126, type: "VEC3" },   // 2: TRIANGLE_FAN pos -> 3 tris
      { count: 4, componentType: 5126, type: "VEC3" }    // 3: LINES (ignored) -> 0 tris
    ],
    bufferViews: [
      { byteOffset: 0, byteLength: png.length },
      { byteOffset: png.length, byteLength: jpg.length },
      { byteOffset: png.length + jpg.length, byteLength: 128 } // geometry bufferView
    ],
    images: [
      { bufferView: 0, mimeType: "image/png" },
      { bufferView: 1, mimeType: "image/jpeg" },
      { uri: `data:image/png;base64,${dataPng.toString("base64")}`, mimeType: "image/png" }
    ],
    materials: [{ name: "m0" }, { name: "m1" }],
    textures: [{ source: 0 }, { source: 1 }],
    nodes: [{ name: "root" }, { name: "joint0" }],
    skins: [{ joints: [1, 2, 3] }],
    animations: [{ name: "walk" }],
    meshes: [{
      primitives: [
        { mode: 4, indices: 0 },
        { mode: 5, attributes: { POSITION: 1 } },
        { mode: 6, attributes: { POSITION: 2 } },
        { mode: 1, attributes: { POSITION: 3 } }
      ]
    }]
  }, [png, jpg, Buffer.alloc(128)]);

  const metrics = parseGlbMetrics(glb);
  assert.equal(metrics.ok, true);
  assert.equal(metrics.triangles, 10);
  assert.equal(metrics.primitives, 4);
  assert.equal(metrics.materials, 2);
  assert.equal(metrics.maxJoints, 3);
  assert.equal(metrics.animations, 1);
  assert.equal(metrics.maxTextureDim, 256);
  assert.equal(metrics.estimatedGeometryVramBytes, 128);
  assert.equal(
    metrics.estimatedTextureVramBytes,
    estimateTextureVramBytes(256, 256) + estimateTextureVramBytes(128, 64) + estimateTextureVramBytes(64, 64)
  );

  // Bad magic / version / length / chunk
  const badMagic = Buffer.from(glb);
  badMagic.writeUInt32LE(0xdeadbeef, 0);
  assert.deepEqual(parseGlbMetrics(badMagic), { ok: false, reason: "magic" });

  const badVersion = Buffer.from(glb);
  badVersion.writeUInt32LE(1, 4);
  assert.deepEqual(parseGlbMetrics(badVersion), { ok: false, reason: "version" });

  assert.deepEqual(parseGlbMetrics(glb.subarray(0, glb.length - 4)), { ok: false, reason: "length" });

  const badChunk = Buffer.from(glb);
  badChunk.writeUInt32LE(0x00000000, 16);
  assert.deepEqual(parseGlbMetrics(badChunk), { ok: false, reason: "json-chunk" });
});

test("parseHdrMetrics parses Radiance RGBE resolution and rejects invalid headers", () => {
  const hdr = Buffer.from("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 512 +X 1024\nDATA");
  const m = parseHdrMetrics(hdr);
  assert.equal(m.ok, true);
  assert.equal(m.width, 1024);
  assert.equal(m.height, 512);
  assert.equal(m.estimatedVramBytes, 1024 * 512 * 8);
  assert.equal(m.estimatedFloat32Bytes, 1024 * 512 * 16);

  assert.deepEqual(parseHdrMetrics(Buffer.from("not an hdr file at all")), { ok: false, reason: "hdr-magic" });
  assert.deepEqual(parseHdrMetrics(Buffer.from("#?RADIANCE\n\nNO_RES_LINE\n")), { ok: false, reason: "hdr-resolution" });
});

test("real public/assets passes ratchet mode and strict mode across all provenance assets", () => {
  const config = loadBudgetConfig(CONFIG_PATH);
  const pkgProvenance = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "worlds", "packages", "brooklyn-1984", "assets", "PROVENANCE.json"), "utf8"));
  const rootProvenance = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "assets", "PROVENANCE.json"), "utf8"));
  // Count root + package provenance assets honestly so the budget total stays in
  // sync with the live ledgers (91 brooklyn-1984 + 1 splash_logo = 92).
  const expectedTotal = pkgProvenance.assets.length + rootProvenance.assets.length;
  const expectedTextures = pkgProvenance.assets.filter(a => a.kind === "texture").length;
  const ratchet = evaluateAssetBudget({ assetsDir: ASSETS_DIR, config, strict: false });
  assert.equal(ratchet.ok, true, formatBudgetReport(ratchet));
  assert.equal(ratchet.totalFiles, expectedTotal);
  assert.equal(ratchet.staleExceptions.length, 0);

  const strict = evaluateAssetBudget({ assetsDir: ASSETS_DIR, config, strict: true });
  assert.equal(strict.ok, true, formatBudgetReport(strict));
  const textureResults = strict.results.filter(r => r.assetClass === "texture");
  assert.equal(textureResults.length, expectedTextures);
  for (const tex of textureResults) {
    assert.equal(tex.status, "pass", `${tex.file} should pass strict texture budget`);
  }
  const expectedCharacters = [
    "worlds/packages/brooklyn-1984/assets/models/characters/baby_stroller.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/clerk_pharmacy.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/elder_guard.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/girl_kid.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/man_smoker.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/man_suit.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/man_worker.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/old_man_walker.glb",
    "worlds/packages/brooklyn-1984/assets/models/characters/woman_casual.glb"
  ];
  for (const relPath of expectedCharacters) {
    const res = strict.results.find(r => r.file === relPath);
    assert.ok(res, `${relPath} should be in budget results`);
    assert.equal(res.assetClass, "character_rigged", `${relPath} class`);
    assert.equal(res.status, "pass", `${relPath} strict status`);
  }

  const animLibResult = strict.results.find(r => r.file === "worlds/packages/brooklyn-1984/assets/models/characters/animations.glb");
  assert.ok(animLibResult, "animations.glb should be in results");
  assert.equal(animLibResult.assetClass, "animation_library");
  assert.equal(animLibResult.status, "pass");
});

test("ratchet detects oversized new asset, legacy regression, stale exception, and graduation", (t) => {
  const dir = makeTempDir(t);
  const smallGlb = buildGlb({
    asset: { version: "2.0" },
    accessors: [{ count: 3, componentType: 5126, type: "VEC3" }],
    materials: [{ name: "m" }],
    meshes: [{ primitives: [{ mode: 4, attributes: { POSITION: 0 } }] }]
  });
  const bigMatGlb = buildGlb({
    asset: { version: "2.0" },
    accessors: [{ count: 3, componentType: 5126, type: "VEC3" }],
    materials: [{ name: "m1" }, { name: "m2" }, { name: "m3" }], // exceeds prop maxMaterials=2
    meshes: [{ primitives: [{ mode: 4, attributes: { POSITION: 0 } }] }]
  });

  const baseConfig = {
    schemaVersion: 1,
    classes: loadBudgetConfig(CONFIG_PATH).classes,
    deviceTiers: loadBudgetConfig(CONFIG_PATH).deviceTiers,
    assetClasses: {},
    legacyExceptions: {}
  };

  // 1. Oversized new GLB fails target.
  fs.writeFileSync(path.join(dir, "new_prop.glb"), bigMatGlb);
  const newFail = evaluateAssetBudget({ assetsDir: dir, config: baseConfig });
  assert.equal(newFail.ok, false);
  assert.equal(newFail.results[0].status, "fail-target");

  // 2. Legacy regression above ceiling fails.
  const regConfig = {
    ...baseConfig,
    legacyExceptions: {
      "new_prop.glb": { fileBytes: bigMatGlb.length, triangles: 1, primitives: 1, materials: 2, maxTextureDim: 0, reason: "test" }
    }
  };
  const regFail = evaluateAssetBudget({ assetsDir: dir, config: regConfig });
  assert.equal(regFail.ok, false);
  assert.equal(regFail.results[0].status, "fail-regression");

  // 3. Stale exception fails.
  const staleConfig = {
    ...baseConfig,
    legacyExceptions: {
      "new_prop.glb": { fileBytes: bigMatGlb.length, triangles: 1, primitives: 1, materials: 3, maxTextureDim: 0, reason: "ok" },
      "deleted.glb": { fileBytes: 100, triangles: 1, primitives: 1, materials: 1, maxTextureDim: 0, reason: "gone" }
    }
  };
  const staleFail = evaluateAssetBudget({ assetsDir: dir, config: staleConfig });
  assert.equal(staleFail.ok, false);
  assert.deepEqual(staleFail.staleExceptions, ["deleted.glb"]);

  // 4. Legacy asset shrunk below strict target triggers graduation notice.
  fs.writeFileSync(path.join(dir, "new_prop.glb"), smallGlb);
  const gradConfig = {
    ...baseConfig,
    legacyExceptions: {
      "new_prop.glb": { fileBytes: 9999, triangles: 5000, primitives: 10, materials: 5, maxTextureDim: 1024, reason: "shrunk" }
    }
  };
  const gradReport = evaluateAssetBudget({ assetsDir: dir, config: gradConfig });
  assert.equal(gradReport.ok, true);
  assert.deepEqual(gradReport.graduationNotices, ["new_prop.glb"]);
  assert.match(formatBudgetReport(gradReport), /ready to graduate from legacyExceptions/);
});

test("evaluateAssetBudget and formatBudgetReport emit honest Total Assets EstVRAM breakdown and mobile warning", (t) => {
  const config = loadBudgetConfig(CONFIG_PATH);
  const strict = evaluateAssetBudget({ assetsDir: ASSETS_DIR, config, strict: true });
  assert.equal(strict.ok, true);
  const pkgProvenance = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "worlds", "packages", "brooklyn-1984", "assets", "PROVENANCE.json"), "utf8"));
  const rootProvenance = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "assets", "PROVENANCE.json"), "utf8"));
  assert.equal(strict.totalFiles, pkgProvenance.assets.length + rootProvenance.assets.length);
  const smokerResult = strict.results.find(r => r.file === "worlds/packages/brooklyn-1984/assets/models/characters/man_smoker.glb");
  assert.ok(smokerResult, "man_smoker.glb should be in results");
  assert.equal(smokerResult.assetClass, "character_rigged");
  assert.equal(smokerResult.status, "pass");

  const v = strict.vramSummary;
  assert.ok(v, "report must include vramSummary");
  // streamableBytes must equal the actual sum of streamable entries
  const streamableExpected = strict.results
    .filter(r => r.residency === "streamable")
    .reduce((sum, r) => sum + ((r.metrics && r.metrics.estimatedVramBytes) || 0), 0);
  assert.equal(v.streamableBytes, streamableExpected);
  assert.ok(v.sharedPersistentGlbBytes > 0);
  assert.ok(v.standaloneTextureBytes > 0);
  assert.ok(v.hdriBytes > 0);
  assert.equal(
    v.grandTotalBytes,
    v.streamableBytes + v.sharedPersistentGlbBytes + v.standaloneTextureBytes + v.hdriBytes
  );
  assert.equal(v.mobileVramBudgetBytes, config.deviceTiers.mobile.vramByteBudget);
  assert.equal(v.desktopVramBudgetBytes, config.deviceTiers.desktop.vramByteBudget);
  assert.equal(v.exceedsMobileBudget, true);

  const formatted = formatBudgetReport(strict);
  assert.match(formatted, /Total Assets EstVRAM:/);
  assert.match(formatted, /streamable:/);
  assert.match(formatted, /shared-persistent GLBs:/);
  assert.match(formatted, /standalone textures:/);
  assert.match(formatted, /HDRI:/);
  assert.match(formatted, /WARNING: Grand Total EstVRAM .* exceeds mobile 32\.00MB budget/);

  // Small temp-dir test with a streamable GLB under 32MB emits no mobile warning.
  const dir = makeTempDir(t);
  const streamGlb = buildGlb({
    asset: { version: "2.0" },
    accessors: [{ count: 3, componentType: 5126, type: "VEC3" }],
    bufferViews: [{ byteOffset: 0, byteLength: 36 }],
    materials: [{ name: "m" }],
    meshes: [{ primitives: [{ mode: 4, attributes: { POSITION: 0 } }] }]
  }, [Buffer.alloc(36)]);
  fs.mkdirSync(path.join(dir, "models", "other"), { recursive: true });
  fs.writeFileSync(path.join(dir, "models", "other", "crate.glb"), streamGlb);
  assert.equal(classifyAssetResidency("models/other/crate.glb", "prop", config), "streamable");
  const smallReport = evaluateAssetBudget({ assetsDir: dir, config, strict: true });
  assert.equal(smallReport.ok, true);
  assert.equal(smallReport.vramSummary.streamableBytes, 36);
  assert.equal(smallReport.vramSummary.sharedPersistentGlbBytes, 0);
  assert.equal(smallReport.vramSummary.exceedsMobileBudget, false);
  assert.doesNotMatch(formatBudgetReport(smallReport), /WARNING: Grand Total EstVRAM/);
});
