#!/usr/bin/env node
/**
 * Unified glTF 2.0 / GLB quality gate for all Brooklyn assets under
 * public/assets/models/brooklyn/**.
 *
 * Checks:
 *  - Valid GLB v2 header, exact byte length, JSON chunk, optional BIN chunk
 *  - Zero external URIs in images/buffers
 *  - Zero NaN/Infinity values in accessor min/max bounds
 *  - Forbidden alphaMode="BLEND" rejected (allowed only on glass materials
 *    outside character_*, wildlife_*, and tree classes)
 *  - Every alphaMode="MASK" material has doubleSided === true
 *  - Node-transformed grounding check (|minY| <= 0.025m; exempting meshless
 *    animation_library and explicit wall-bracket assets like street_lamp_02.glb)
 *  - Exact config/asset-budget.json class ceilings (bytes, tris, prims, mats,
 *    texture dimensions, joint counts)
 *
 * Usage:
 *   node tools/check-glb-quality.mjs [--json]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GLB_MAGIC = 0x46546c67;
const GLB_JSON_CHUNK = 0x4e4f534a;
const GLB_BIN_CHUNK = 0x004e4942;
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Wall-mounted bracket assets whose origin sits on the mounting bracket.
export const GROUNDING_EXEMPT_PATHS = new Set([
  "models/brooklyn/street_lamp_02.glb",
  "worlds/packages/brooklyn-1984/assets/models/street_lamp_02.glb"
]);

function discoverGlbRoots(repoRoot) {
  const roots = [path.join(repoRoot, "public", "assets")];
  const pkgRoot = path.join(repoRoot, "public", "worlds", "packages");
  if (fs.existsSync(pkgRoot)) {
    for (const entry of fs.readdirSync(pkgRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const assetsDir = path.join(pkgRoot, entry.name, "assets");
      if (fs.existsSync(assetsDir)) roots.push(assetsDir);
    }
  }
  return roots;
}

function readPngDims(buf) {
  if (!buf || buf.length < 24) return [0, 0];
  if (!buf.subarray(0, 8).equals(PNG_SIG) || buf.subarray(12, 16).toString("ascii") !== "IHDR") return [0, 0];
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

function readJpegDims(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return [0, 0];
  let off = 2;
  while (off + 8 < buf.length) {
    if (buf[off] !== 0xff) { off += 1; continue; }
    const marker = buf[off + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      return [buf.readUInt16BE(off + 7), buf.readUInt16BE(off + 5)];
    }
    const segLen = buf.readUInt16BE(off + 2);
    if (segLen < 2) break;
    off += 2 + segLen;
  }
  return [0, 0];
}

function readImageDims(buf, mimeType) {
  if (mimeType === "image/jpeg" || (buf?.length >= 2 && buf[0] === 0xff && buf[1] === 0xd8)) {
    return readJpegDims(buf);
  }
  return readPngDims(buf);
}

/**
 * Audit a single GLB buffer against structural, alpha-mode, grounding, and
 * config/asset-budget.json ceiling rules. Returns a structured report object.
 */
export function auditGlbBuffer(buf, relPath, budgetConfig = null) {
  const normRel = String(relPath || "").replace(/\\/g, "/");
  const errors = [];
  const warnings = [];
  const bytes = buf?.length ?? 0;

  if (!buf || bytes < 20) {
    return { path: normRel, ok: false, bytes, errors: ["GLB buffer too short (<20 bytes)"], warnings };
  }
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const totalLen = buf.readUInt32LE(8);
  if (magic !== GLB_MAGIC) errors.push(`invalid GLB magic: 0x${magic.toString(16)}`);
  if (version !== 2) errors.push(`unsupported glTF version: ${version}`);
  if (totalLen !== bytes) errors.push(`header length ${totalLen} !== actual bytes ${bytes}`);

  let off = 12;
  let gltf = null;
  let binChunk = Buffer.alloc(0);
  while (off + 8 <= bytes) {
    const chunkLen = buf.readUInt32LE(off);
    const chunkType = buf.readUInt32LE(off + 4);
    off += 8;
    if (off + chunkLen > bytes) {
      errors.push("chunk extends past end of file");
      break;
    }
    const chunkData = buf.subarray(off, off + chunkLen);
    off += chunkLen;
    if (chunkType === GLB_JSON_CHUNK) {
      try {
        gltf = JSON.parse(chunkData.toString("utf8"));
      } catch (err) {
        errors.push(`invalid JSON chunk: ${err.message}`);
      }
    } else if (chunkType === GLB_BIN_CHUNK) {
      binChunk = chunkData;
    }
  }
  if (!gltf) {
    if (errors.length === 0) errors.push("missing JSON chunk");
    return { path: normRel, ok: false, bytes, errors, warnings };
  }

  // Zero external URIs in buffers/images.
  for (const b of gltf.buffers || []) {
    if (b && b.uri !== undefined) errors.push(`external buffer URI forbidden: ${b.uri}`);
  }
  for (const img of gltf.images || []) {
    if (img && img.uri !== undefined) errors.push(`external image URI forbidden: ${img.uri}`);
  }

  // Accessor min/max finiteness check.
  for (let i = 0; i < (gltf.accessors || []).length; i += 1) {
    const acc = gltf.accessors[i];
    for (const key of ["min", "max"]) {
      const arr = acc?.[key];
      if (!Array.isArray(arr)) continue;
      for (const v of arr) {
        if (typeof v !== "number" || !Number.isFinite(v)) {
          errors.push(`accessor[${i}].${key} contains non-finite value: ${v}`);
        }
      }
    }
  }

  // Count geometry totals.
  let triangles = 0;
  let primitives = 0;
  for (const mesh of gltf.meshes || []) {
    for (const prim of mesh.primitives || []) {
      primitives += 1;
      if (prim.indices !== undefined) {
        triangles += Math.floor((gltf.accessors?.[prim.indices]?.count || 0) / 3);
      } else if (prim.attributes?.POSITION !== undefined) {
        triangles += Math.floor((gltf.accessors?.[prim.attributes.POSITION]?.count || 0) / 3);
      }
    }
  }

  // Node-transformed grounding minY.
  let minY = Infinity;
  for (const node of gltf.nodes || []) {
    if (node.mesh === undefined) continue;
    const ty = Array.isArray(node.translation) && Number.isFinite(node.translation[1]) ? node.translation[1] : 0;
    const mesh = gltf.meshes?.[node.mesh];
    for (const prim of mesh?.primitives || []) {
      const posIdx = prim.attributes?.POSITION;
      const acc = posIdx !== undefined ? gltf.accessors?.[posIdx] : null;
      if (Array.isArray(acc?.min) && Number.isFinite(acc.min[1])) {
        minY = Math.min(minY, acc.min[1] + ty);
      }
    }
  }

  const materials = gltf.materials || [];
  const joints = Math.max(0, ...(gltf.skins || []).map(s => (s.joints || []).length));
  const className = budgetConfig?.assetClasses?.[normRel] || null;
  const spec = className ? budgetConfig?.classes?.[className] : null;

  // Alpha mode audit.
  const blendDisallowedClass = className && (
    className.startsWith("character_") ||
    className.startsWith("wildlife_") ||
    className === "tree"
  );
  for (const mat of materials) {
    const mName = String(mat?.name || "unnamed");
    if (mat?.alphaMode === "BLEND") {
      const isGlass = /glass/i.test(mName);
      if (blendDisallowedClass || !isGlass) {
        errors.push(`forbidden alphaMode=BLEND on material "${mName}" (class=${className || "unknown"})`);
      }
    } else if (mat?.alphaMode === "MASK" && mat?.doubleSided !== true) {
      errors.push(`alphaMode=MASK material "${mName}" must set doubleSided=true`);
    }
  }

  // Texture dimensions.
  let maxTexDim = 0;
  for (const img of gltf.images || []) {
    if (img.bufferView === undefined) continue;
    const bv = gltf.bufferViews?.[img.bufferView];
    if (!bv) continue;
    const start = bv.byteOffset || 0;
    const slice = binChunk.subarray(start, start + bv.byteLength);
    const [w, h] = readImageDims(slice, img.mimeType);
    maxTexDim = Math.max(maxTexDim, w, h);
  }

  // Grounding check (skip animation_library and wall-mounted bracket assets).
  const isAnimLib = className === "animation_library";
  const isGroundingExempt = GROUNDING_EXEMPT_PATHS.has(normRel);
  if (!isAnimLib && !isGroundingExempt && Number.isFinite(minY)) {
    if (Math.abs(minY) > 0.025) {
      errors.push(`grounding failed: minY=${minY.toFixed(4)} (expected |minY| <= 0.025)`);
    }
  }

  // Budget class ceiling verification.
  if (budgetConfig && !className) {
    warnings.push("asset not mapped in config/asset-budget.json assetClasses");
  }
  if (spec) {
    if (Number.isFinite(spec.maxFileBytes) && bytes > spec.maxFileBytes) {
      errors.push(`file bytes ${bytes} > ${spec.maxFileBytes} (${className})`);
    }
    if (Number.isFinite(spec.maxTriangles) && triangles > spec.maxTriangles) {
      errors.push(`triangles ${triangles} > ${spec.maxTriangles} (${className})`);
    }
    if (Number.isFinite(spec.maxPrimitives) && primitives > spec.maxPrimitives) {
      errors.push(`primitives ${primitives} > ${spec.maxPrimitives} (${className})`);
    }
    if (Number.isFinite(spec.maxMaterials) && materials.length > spec.maxMaterials) {
      errors.push(`materials ${materials.length} > ${spec.maxMaterials} (${className})`);
    }
    if (Number.isFinite(spec.maxTextureDim) && maxTexDim > spec.maxTextureDim) {
      errors.push(`maxTexDim ${maxTexDim} > ${spec.maxTextureDim} (${className})`);
    }
    if (Number.isFinite(spec.maxJoints) && joints > spec.maxJoints) {
      errors.push(`joints ${joints} > ${spec.maxJoints} (${className})`);
    }
  }

  return {
    path: normRel,
    className,
    ok: errors.length === 0,
    bytes,
    triangles,
    primitives,
    materials: materials.length,
    maxTexDim,
    joints,
    minY: Number.isFinite(minY) ? Number(minY.toFixed(4)) : null,
    errors,
    warnings
  };
}

function walkGlbs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkGlbs(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".glb")) out.push(full);
  }
  return out.sort();
}

/** Run the unified GLB quality gate across all assets and world packages. */
export function runGlbQualityAudit({ rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..") } = {}) {
  const publicDir = path.join(rootDir, "public");
  const budgetPath = path.join(rootDir, "config/asset-budget.json");
  const budgetConfig = fs.existsSync(budgetPath) ? JSON.parse(fs.readFileSync(budgetPath, "utf8")) : null;

  const files = discoverGlbRoots(rootDir).flatMap(r => walkGlbs(r)).sort();
  const results = files.map(absPath => {
    const relFromPublic = path.relative(publicDir, absPath).replace(/\\/g, "/");
    const relPath = relFromPublic.startsWith("assets/") ? relFromPublic.slice("assets/".length) : relFromPublic;
    return auditGlbBuffer(fs.readFileSync(absPath), relPath, budgetConfig);
  });
  const failed = results.filter(r => !r.ok);
  return {
    ok: failed.length === 0,
    totalFiles: results.length,
    passedCount: results.length - failed.length,
    failedCount: failed.length,
    results
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const asJson = process.argv.includes("--json");
  const report = runGlbQualityAudit();
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`GLB Quality Gate — ${report.totalFiles} Brooklyn GLBs`);
    for (const r of report.results) {
      const tag = r.ok ? "PASS" : "FAIL";
      const my = r.minY === null ? "   -   " : r.minY.toFixed(4).padStart(7);
      console.log(`  [${tag}] ${r.path.padEnd(48)} ${(r.className || "-").padEnd(18)} ${String(r.triangles).padStart(5)} tris  ${String(r.maxTexDim).padStart(4)}px  minY=${my}`);
      for (const e of r.errors) console.log(`         ERROR: ${e}`);
      for (const w of r.warnings) console.log(`         WARN:  ${w}`);
    }
    console.log(`Summary: ${report.passedCount}/${report.totalFiles} passed, ${report.failedCount} failed.`);
  }
  process.exit(report.ok ? 0 : 1);
}
