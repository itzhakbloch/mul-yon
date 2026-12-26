import assert from "node:assert/strict";
import test from "node:test";

import { auditGlbBuffer, runGlbQualityAudit } from "../tools/check-glb-quality.mjs";

function makeSyntheticGlb(gltfJson, binBytes = Buffer.alloc(0)) {
  const rawJson = Buffer.from(JSON.stringify(gltfJson), "utf8");
  const padLen = (4 - (rawJson.length % 4)) % 4;
  const jsonChunk = padLen > 0 ? Buffer.concat([rawJson, Buffer.alloc(padLen, 0x20)]) : rawJson;

  const hasBin = binBytes.length > 0;
  const binPad = (4 - (binBytes.length % 4)) % 4;
  const binChunk = binPad > 0 ? Buffer.concat([binBytes, Buffer.alloc(binPad, 0)]) : binBytes;

  const totalLen = 12 + 8 + jsonChunk.length + (hasBin ? 8 + binChunk.length : 0);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(jsonChunk.length, 0);
  jh.writeUInt32LE(0x4e4f534a, 4);

  const parts = [header, jh, jsonChunk];
  if (hasBin) {
    const bh = Buffer.alloc(8);
    bh.writeUInt32LE(binChunk.length, 0);
    bh.writeUInt32LE(0x004e4942, 4);
    parts.push(bh, binChunk);
  }
  return Buffer.concat(parts);
}

test("unified GLB quality gate passes every live Brooklyn GLB with zero errors", () => {
  const report = runGlbQualityAudit();
  assert.ok(report.totalFiles >= 36, `expected >=36 Brooklyn GLBs, got ${report.totalFiles}`);
  assert.equal(report.failedCount, 0, JSON.stringify(report.results.filter(r => !r.ok), null, 2));
  assert.equal(report.ok, true);
});

test("auditGlbBuffer rejects forbidden BLEND, single-sided MASK, external URIs, and ungrounded meshes", () => {
  const budgetConfig = {
    classes: {
      tree: { maxFileBytes: 409600, maxTriangles: 2500, maxPrimitives: 2, maxMaterials: 2, maxTextureDim: 512 }
    },
    assetClasses: { "worlds/packages/brooklyn-1984/assets/models/nature/bad_tree.glb": "tree" }
  };

  // 1) Forbidden BLEND on tree foliage
  const badBlend = makeSyntheticGlb({
    asset: { version: "2.0" },
    materials: [{ name: "LeafGlass", alphaMode: "BLEND" }],
    accessors: [{ count: 3, min: [0, 0, 0], max: [1, 1, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    nodes: [{ mesh: 0 }]
  });
  const r1 = auditGlbBuffer(badBlend, "worlds/packages/brooklyn-1984/assets/models/nature/bad_tree.glb", budgetConfig);
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some(e => e.includes("BLEND")));

  // 2) MASK without doubleSided
  const badMask = makeSyntheticGlb({
    asset: { version: "2.0" },
    materials: [{ name: "Leaf", alphaMode: "MASK", doubleSided: false }],
    accessors: [{ count: 3, min: [0, 0, 0], max: [1, 1, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    nodes: [{ mesh: 0 }]
  });
  const r2 = auditGlbBuffer(badMask, "worlds/packages/brooklyn-1984/assets/models/nature/bad_tree.glb", budgetConfig);
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some(e => e.includes("doubleSided")));

  // 3) External image URI
  const badUri = makeSyntheticGlb({
    asset: { version: "2.0" },
    images: [{ uri: "https://example.com/evil.png" }],
    accessors: [{ count: 3, min: [0, 0, 0], max: [1, 1, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }]
  });
  const r3 = auditGlbBuffer(badUri, "worlds/packages/brooklyn-1984/assets/models/nature/bad_tree.glb", budgetConfig);
  assert.equal(r3.ok, false);
  assert.ok(r3.errors.some(e => e.includes("external image URI")));

  // 4) Ungrounded minY > 0.025
  const badGround = makeSyntheticGlb({
    asset: { version: "2.0" },
    accessors: [{ count: 3, min: [0, 0.45, 0], max: [1, 1.5, 1] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }]
  });
  const r4 = auditGlbBuffer(badGround, "worlds/packages/brooklyn-1984/assets/models/nature/bad_tree.glb", budgetConfig);
  assert.equal(r4.ok, false);
  assert.ok(r4.errors.some(e => e.includes("grounding")));
});
