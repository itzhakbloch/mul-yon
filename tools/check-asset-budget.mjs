#!/usr/bin/env node
/**
 * Pure-Node zero-dependency binary asset budget checker (ratchet pattern).
 * Reads GLB v2, Radiance HDR, and standalone image headers directly to enforce
 * `config/asset-budget.json` class targets and legacy exception ceilings.
 *
 * Usage:
 *   node tools/check-asset-budget.mjs            # ratchet mode (exit 0 unless regression/new overage/stale exception)
 *   node tools/check-asset-budget.mjs --strict   # evaluate all assets strictly against target budgets
 *   node tools/check-asset-budget.mjs --json     # emit machine-readable JSON summary
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { estimateTextureVramBytes } from "../public/src/core/engine/asset-budget.js";

const GLB_MAGIC = 0x46546c67;
const GLB_CHUNK_JSON = 0x4e4f534a;
const GLB_CHUNK_BIN = 0x004e4942;

const DEFAULT_CONFIG_REL = "config/asset-budget.json";
const DEFAULT_ASSETS_REL = "public/assets";
const SUPPORTED_EXTS = new Set([".glb", ".hdr", ".jpg", ".jpeg", ".png", ".webp", ".mp3"]);
const COMPRESSED_MIMES = new Set(["image/webp", "image/ktx2"]);

const COMPONENT_TYPE_BYTES = Object.freeze({
  5120: 1, // BYTE
  5121: 1, // UNSIGNED_BYTE
  5122: 2, // SHORT
  5123: 2, // UNSIGNED_SHORT
  5125: 4, // UNSIGNED_INT
  5126: 4  // FLOAT
});

const ACCESSOR_TYPE_COMPONENTS = Object.freeze({
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16
});

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  return null;
}

function toPosix(relPath) {
  return relPath.replace(/\\/g, "/");
}

function lexCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Parse embedded or standalone PNG, JPEG, or WebP dimensions directly from binary headers.
 */
export function parseImageDimensions(input) {
  const buf = toBuffer(input);
  if (!buf || buf.length < 12) return null;

  // PNG: 8-byte signature + IHDR chunk (width at 16, height at 20, big-endian)
  if (
    buf.length >= 24
    && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    && buf.toString("ascii", 12, 16) === "IHDR"
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width > 0 && height > 0) return { width, height, format: "png" };
    return null;
  }

  // JPEG: scan segments for SOF0 (0xC0), SOF1 (0xC1), or SOF2 (0xC2)
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 1 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < buf.length && buf[offset] === 0xff) offset += 1;
      if (offset >= buf.length) break;
      const marker = buf[offset];
      offset += 1;
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // standalone
      if (offset + 1 >= buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && segLen >= 7) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        if (width > 0 && height > 0) return { width, height, format: "jpeg" };
        return null;
      }
      offset += segLen;
    }
    return null;
  }

  // WebP: RIFF....WEBP followed by VP8X (30+ bytes), VP8  (30+ bytes), or VP8L (25+ bytes)
  if (
    buf.length >= 25
    && buf.toString("ascii", 0, 4) === "RIFF"
    && buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return width > 0 && height > 0 ? { width, height, format: "webp" } : null;
    }
    if (chunk === "VP8 " && buf.length >= 30 && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return width > 0 && height > 0 ? { width, height, format: "webp" } : null;
    }
    if (chunk === "VP8L" && buf[20] === 0x2f) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return width > 0 && height > 0 ? { width, height, format: "webp" } : null;
    }
  }

  return null;
}

function decodeDataUri(uri) {
  if (typeof uri !== "string" || !uri.startsWith("data:")) return null;
  const comma = uri.indexOf(",");
  if (comma === -1) return null;
  const meta = uri.slice(5, comma);
  const payload = uri.slice(comma + 1);
  if (/;base64/i.test(meta)) {
    try {
      return Buffer.from(payload, "base64");
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Parse a GLB v2 binary buffer into exact geometry/material/texture/VRAM metrics.
 */
export function parseGlbMetrics(input) {
  const buf = toBuffer(input);
  if (!buf || buf.length < 20) return { ok: false, reason: "too-short" };

  const magic = buf.readUInt32LE(0);
  if (magic !== GLB_MAGIC) return { ok: false, reason: "magic" };
  const version = buf.readUInt32LE(4);
  if (version !== 2) return { ok: false, reason: "version" };
  const length = buf.readUInt32LE(8);
  if (length !== buf.length) return { ok: false, reason: "length" };

  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== GLB_CHUNK_JSON) return { ok: false, reason: "json-chunk" };
  if (20 + jsonLen > buf.length) return { ok: false, reason: "json-bounds" };

  let gltf;
  try {
    gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8").replace(/\0+$/, ""));
  } catch {
    return { ok: false, reason: "invalid-json" };
  }
  if (!gltf || typeof gltf !== "object") return { ok: false, reason: "invalid-gltf" };

  let bin = Buffer.alloc(0);
  const binHeaderOffset = 20 + jsonLen;
  if (binHeaderOffset + 8 <= buf.length) {
    const binLen = buf.readUInt32LE(binHeaderOffset);
    const binType = buf.readUInt32LE(binHeaderOffset + 4);
    if (binType === GLB_CHUNK_BIN && binHeaderOffset + 8 + binLen <= buf.length) {
      bin = buf.subarray(binHeaderOffset + 8, binHeaderOffset + 8 + binLen);
    }
  }

  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  const bufferViews = Array.isArray(gltf.bufferViews) ? gltf.bufferViews : [];
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const images = Array.isArray(gltf.images) ? gltf.images : [];
  const skins = Array.isArray(gltf.skins) ? gltf.skins : [];

  let triangles = 0;
  let primitives = 0;
  for (const mesh of meshes) {
    const prims = Array.isArray(mesh?.primitives) ? mesh.primitives : [];
    for (const prim of prims) {
      primitives += 1;
      const mode = prim?.mode === undefined ? 4 : prim.mode;
      let count = 0;
      if (typeof prim?.indices === "number" && accessors[prim.indices]) {
        count = Number.isFinite(accessors[prim.indices].count) ? accessors[prim.indices].count : 0;
      } else if (typeof prim?.attributes?.POSITION === "number" && accessors[prim.attributes.POSITION]) {
        count = Number.isFinite(accessors[prim.attributes.POSITION].count) ? accessors[prim.attributes.POSITION].count : 0;
      }
      if (mode === 4) triangles += Math.floor(count / 3);
      else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2);
    }
  }

  const imageBufferViews = new Set();
  const imageDimensions = [];
  let maxTextureDim = 0;
  let estimatedTextureVramBytes = 0;
  let compressedCaveat = false;
  let hasUnknownImageDim = false;

  for (const image of images) {
    if (COMPRESSED_MIMES.has(image?.mimeType)) compressedCaveat = true;
    let imgBuf = null;
    if (typeof image?.bufferView === "number" && bufferViews[image.bufferView]) {
      imageBufferViews.add(image.bufferView);
      const bv = bufferViews[image.bufferView];
      const start = Number.isFinite(bv.byteOffset) ? bv.byteOffset : 0;
      const len = Number.isFinite(bv.byteLength) ? bv.byteLength : 0;
      if (start >= 0 && start + len <= bin.length) {
        imgBuf = bin.subarray(start, start + len);
      }
    } else if (typeof image?.uri === "string" && image.uri.startsWith("data:")) {
      imgBuf = decodeDataUri(image.uri);
    }

    const dim = parseImageDimensions(imgBuf);
    imageDimensions.push(dim);
    if (dim) {
      maxTextureDim = Math.max(maxTextureDim, dim.width, dim.height);
      estimatedTextureVramBytes += estimateTextureVramBytes(dim.width, dim.height, { mipmaps: true, bytesPerPixel: 4 });
      if (dim.format === "webp") compressedCaveat = true;
    } else {
      hasUnknownImageDim = true;
    }
  }

  const extensionsUsed = Array.isArray(gltf.extensionsUsed) ? gltf.extensionsUsed : [];
  const extensionsRequired = Array.isArray(gltf.extensionsRequired) ? gltf.extensionsRequired : [];
  if (extensionsUsed.includes("KHR_texture_basisu") || extensionsUsed.includes("EXT_texture_webp")) {
    compressedCaveat = true;
  }

  let estimatedGeometryVramBytes = 0;
  if (bufferViews.length > 0) {
    for (let i = 0; i < bufferViews.length; i += 1) {
      if (imageBufferViews.has(i)) continue;
      const len = bufferViews[i]?.byteLength;
      if (Number.isFinite(len) && len > 0) estimatedGeometryVramBytes += len;
    }
  } else {
    for (const acc of accessors) {
      const compBytes = COMPONENT_TYPE_BYTES[acc?.componentType] || 0;
      const numComps = ACCESSOR_TYPE_COMPONENTS[acc?.type] || 0;
      const count = Number.isFinite(acc?.count) ? acc.count : 0;
      estimatedGeometryVramBytes += compBytes * numComps * count;
    }
  }

  let maxJoints = 0;
  for (const skin of skins) {
    const joints = Array.isArray(skin?.joints) ? skin.joints.length : 0;
    if (joints > maxJoints) maxJoints = joints;
  }

  return {
    ok: true,
    kind: "glb",
    fileBytes: buf.length,
    meshes: meshes.length,
    primitives,
    triangles,
    materials: Array.isArray(gltf.materials) ? gltf.materials.length : 0,
    textures: Array.isArray(gltf.textures) ? gltf.textures.length : 0,
    images: images.length,
    nodes: Array.isArray(gltf.nodes) ? gltf.nodes.length : 0,
    maxJoints,
    animations: Array.isArray(gltf.animations) ? gltf.animations.length : 0,
    extensionsUsed,
    extensionsRequired,
    imageDimensions,
    maxTextureDim: images.length > 0 && maxTextureDim === 0 && hasUnknownImageDim ? null : maxTextureDim,
    estimatedTextureVramBytes,
    estimatedGeometryVramBytes,
    estimatedVramBytes: estimatedTextureVramBytes + estimatedGeometryVramBytes,
    compressedCaveat
  };
}

/**
 * Parse a Radiance RGBE (.hdr) header within the first 4 KB.
 */
export function parseHdrMetrics(input) {
  const buf = toBuffer(input);
  if (!buf || buf.length < 16) return { ok: false, reason: "too-short" };

  const headerText = buf.subarray(0, Math.min(buf.length, 4096)).toString("latin1");
  if (!/^#\?(RADIANCE|RGBE)\b/.test(headerText)) {
    return { ok: false, reason: "hdr-magic" };
  }
  const match = headerText.match(/([+-]Y)\s+(\d+)\s+([+-]X)\s+(\d+)/);
  if (!match) return { ok: false, reason: "hdr-resolution" };

  const height = Number.parseInt(match[2], 10);
  const width = Number.parseInt(match[4], 10);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { ok: false, reason: "hdr-dimensions" };
  }

  return {
    ok: true,
    kind: "hdr",
    fileBytes: buf.length,
    width,
    height,
    maxTextureDim: Math.max(width, height),
    estimatedVramBytes: width * height * 8,       // RGBA16F GPU texture
    estimatedFloat32Bytes: width * height * 16    // RGBA32F CPU/upload footprint
  };
}

/**
 * Parse a standalone texture image (.jpg, .png, .webp).
 */
export function parseStandaloneTextureMetrics(input) {
  const buf = toBuffer(input);
  if (!buf || buf.length === 0) return { ok: false, reason: "empty" };
  const dim = parseImageDimensions(buf);
  const width = dim ? dim.width : null;
  const height = dim ? dim.height : null;
  const maxTextureDim = dim ? Math.max(dim.width, dim.height) : null;
  const estimatedVramBytes = dim ? estimateTextureVramBytes(dim.width, dim.height, { mipmaps: true, bytesPerPixel: 4 }) : 0;
  return {
    ok: true,
    kind: "texture",
    fileBytes: buf.length,
    width,
    height,
    format: dim ? dim.format : null,
    maxTextureDim,
    estimatedVramBytes,
    compressedCaveat: dim?.format === "webp"
  };
}

/**
 * Determine the asset class using explicit config overrides first, then safe heuristics.
 */
export function classifyAsset(relPath, config = null, metrics = null) {
  const normalized = toPosix(relPath);
  if (config?.assetClasses && typeof config.assetClasses[normalized] === "string") {
    return config.assetClasses[normalized];
  }
  const lower = normalized.toLowerCase();
  if (lower.endsWith(".hdr")) return "hdri";
  if (lower.endsWith(".mp3") || (lower.startsWith("audio/") && lower.endsWith(".json"))) return "audio";
  if (/\.(?:jpe?g|png|webp)$/.test(lower)) return "texture";
  if (/tree|foliage|bush|shrub/.test(lower)) return "tree";
  if (/vehicle|car|sedan|truck|van|bus|renault|peugeot|anadol/.test(lower)) return "vehicle";
  if (metrics?.meshes === 0 && metrics?.animations > 0) return "animation_library";
  if (metrics?.maxJoints > 0 || /character|person|walker|human|npc/.test(lower)) {
    return metrics?.maxJoints > 0 ? "character_rigged" : "character_static";
  }
  return "prop";
}

function collectAssetFiles(rootDir, relDir = "", out = []) {
  const absDir = relDir ? path.join(rootDir, relDir) : rootDir;
  if (!fs.existsSync(absDir)) return out;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  entries.sort((a, b) => lexCompare(a.name, b.name));
  for (const entry of entries) {
    const childRel = relDir ? `${relDir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      collectAssetFiles(rootDir, childRel, out);
    } else if (entry.isFile()) {
      if (entry.name === ".gitkeep" || entry.name === "PROVENANCE.json") continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (SUPPORTED_EXTS.has(ext) || (ext === ".json" && toPosix(childRel).startsWith("audio/"))) out.push(toPosix(childRel));
    }
  }
  return out;
}

function metricChecksForClass(assetClass, targets, metrics) {
  const checks = [];
  const push = (metric, measured, limit) => {
    if (typeof limit !== "number" || !Number.isFinite(limit)) return;
    if (measured === null || measured === undefined) return;
    checks.push({ metric, measured, target: limit });
  };

  if (assetClass === "hdri") {
    push("fileBytes", metrics.fileBytes, targets.maxFileBytes);
    push("width", metrics.width, targets.maxWidth);
    return checks;
  }
  if (assetClass === "texture") {
    push("fileBytes", metrics.fileBytes, targets.maxFileBytes);
    push("maxTextureDim", metrics.maxTextureDim, targets.maxTextureDim);
    return checks;
  }
  if (assetClass === "audio") {
    push("fileBytes", metrics.fileBytes, targets.maxFileBytes);
    return checks;
  }

  push("fileBytes", metrics.fileBytes, targets.maxFileBytes);
  push("triangles", metrics.triangles, targets.maxTriangles);
  push("primitives", metrics.primitives, targets.maxPrimitives);
  push("materials", metrics.materials, targets.maxMaterials);
  push("maxTextureDim", metrics.maxTextureDim, targets.maxTextureDim);
  if (typeof targets.maxJoints === "number") {
    push("maxJoints", metrics.maxJoints, targets.maxJoints);
  }
  return checks;
}

export function loadBudgetConfig(configPath = path.resolve(process.cwd(), DEFAULT_CONFIG_REL)) {
  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

/**
 * Classify an asset's VRAM residency bucket for honest Grand Total reporting.
 */
export function classifyAssetResidency(relPath, assetClass, config = null) {
  const normalized = toPosix(relPath);
  if (config?.assetResidency && typeof config.assetResidency[normalized] === "string") {
    return config.assetResidency[normalized];
  }
  if (assetClass === "hdri") return "hdri";
  if (assetClass === "texture") return "texture";
  if (assetClass === "audio") return "audio";
  if (
    normalized.startsWith("models/brooklyn/")
    && (assetClass === "prop" || assetClass === "prop_large" || assetClass === "vehicle")
  ) {
    return "shared-persistent";
  }
  return "streamable";
}

function summarizeVram(results, effectiveConfig) {
  let streamableBytes = 0;
  let sharedPersistentGlbBytes = 0;
  let standaloneTextureBytes = 0;
  let hdriBytes = 0;

  for (const r of results) {
    const vram = r.metrics?.estimatedVramBytes || 0;
    if (!Number.isFinite(vram) || vram <= 0) continue;
    const residency = r.residency || classifyAssetResidency(r.file, r.assetClass, effectiveConfig);
    if (residency === "hdri") hdriBytes += vram;
    else if (residency === "texture") standaloneTextureBytes += vram;
    else if (residency === "shared-persistent") sharedPersistentGlbBytes += vram;
    else streamableBytes += vram;
  }

  const grandTotalBytes = streamableBytes + sharedPersistentGlbBytes + standaloneTextureBytes + hdriBytes;
  const mobileVramBudgetBytes = Number.isFinite(effectiveConfig?.deviceTiers?.mobile?.vramByteBudget)
    ? effectiveConfig.deviceTiers.mobile.vramByteBudget
    : 33554432;
  // Fallback matches config/asset-budget.js TEMP DEV CEILING (256 MB desktop).
  const desktopVramBudgetBytes = Number.isFinite(effectiveConfig?.deviceTiers?.desktop?.vramByteBudget)
    ? effectiveConfig.deviceTiers.desktop.vramByteBudget
    : 268435456;

  return {
    streamableBytes,
    sharedPersistentGlbBytes,
    standaloneTextureBytes,
    hdriBytes,
    grandTotalBytes,
    mobileVramBudgetBytes,
    desktopVramBudgetBytes,
    exceedsMobileBudget: grandTotalBytes > mobileVramBudgetBytes,
    exceedsDesktopBudget: grandTotalBytes > desktopVramBudgetBytes
  };
}

/**
 * Evaluate every supported asset under `assetsDir` against `config`.
 */
export function evaluateAssetBudget({
  assetsDir = path.resolve(process.cwd(), DEFAULT_ASSETS_REL),
  includeWorldPackages = assetsDir === path.resolve(process.cwd(), DEFAULT_ASSETS_REL),
  config = null,
  strict = false
} = {}) {
  const effectiveConfig = config || loadBudgetConfig();
  const publicDir = path.resolve(process.cwd(), "public");
  const entryList = collectAssetFiles(assetsDir).map(relPath => ({
    relPath,
    absPath: path.join(assetsDir, relPath)
  }));
  if (includeWorldPackages) {
    const pkgRoot = path.join(publicDir, "worlds", "packages");
    if (fs.existsSync(pkgRoot)) {
      for (const pkg of fs.readdirSync(pkgRoot, { withFileTypes: true }).sort((a, b) => lexCompare(a.name, b.name))) {
        if (!pkg.isDirectory()) continue;
        const pkgAssets = path.join(pkgRoot, pkg.name, "assets");
        if (!fs.existsSync(pkgAssets)) continue;
        for (const sub of collectAssetFiles(pkgAssets)) {
          const absPath = path.join(pkgAssets, sub);
          const relPath = toPosix(path.relative(publicDir, absPath));
          entryList.push({ relPath, absPath });
        }
      }
    }
  }
  const seenFiles = new Set(entryList.map(e => e.relPath));
  const legacyExceptions = effectiveConfig.legacyExceptions || {};
  const results = [];
  let hasFailure = false;

  for (const { relPath, absPath } of entryList) {
    const bytes = fs.readFileSync(absPath);
    const ext = path.extname(relPath).toLowerCase();
    const metrics = ext === ".glb"
      ? parseGlbMetrics(bytes)
      : ext === ".hdr"
        ? parseHdrMetrics(bytes)
        : (ext === ".mp3" || (ext === ".json" && /(?:^|\/)audio\//.test(relPath)))
          ? { ok: true, kind: "audio", fileBytes: bytes.length, maxTextureDim: null, estimatedVramBytes: 0 }
          : parseStandaloneTextureMetrics(bytes);

    if (!metrics.ok) {
      hasFailure = true;
      results.push({
        file: relPath,
        assetClass: classifyAsset(relPath, effectiveConfig, null),
        status: "parse-error",
        reason: metrics.reason,
        metrics,
        overages: [],
        regressions: [],
        readyToGraduate: false
      });
      continue;
    }

    const assetClass = classifyAsset(relPath, effectiveConfig, metrics);
    const targets = effectiveConfig.classes?.[assetClass];
    if (!targets) {
      hasFailure = true;
      results.push({
        file: relPath,
        assetClass,
        status: "unknown-class",
        metrics,
        overages: [],
        regressions: [],
        readyToGraduate: false
      });
      continue;
    }

    const exception = Object.prototype.hasOwnProperty.call(legacyExceptions, relPath)
      ? legacyExceptions[relPath]
      : null;
    const checks = metricChecksForClass(assetClass, targets, metrics);
    const overages = [];
    const regressions = [];

    for (const check of checks) {
      if (check.measured > check.target) {
        overages.push({
          metric: check.metric,
          measured: check.measured,
          target: check.target,
          overBy: check.measured - check.target
        });
        if (!strict) {
          if (exception && typeof exception[check.metric] === "number") {
            if (check.measured > exception[check.metric]) {
              regressions.push({
                metric: check.metric,
                measured: check.measured,
                ceiling: exception[check.metric],
                overBy: check.measured - exception[check.metric]
              });
            }
          } else {
            regressions.push({
              metric: check.metric,
              measured: check.measured,
              target: check.target,
              overBy: check.measured - check.target
            });
          }
        }
      }
    }

    const readyToGraduate = Boolean(exception && overages.length === 0);
    let status = "pass";
    if (strict) {
      if (overages.length > 0) {
        status = "fail-target";
        hasFailure = true;
      }
    } else if (regressions.length > 0) {
      status = exception ? "fail-regression" : "fail-target";
      hasFailure = true;
    } else if (overages.length > 0 && exception) {
      status = "legacy-ok";
    } else if (readyToGraduate) {
      status = "graduate";
    }

    results.push({
      file: relPath,
      assetClass,
      residency: classifyAssetResidency(relPath, assetClass, effectiveConfig),
      status,
      metrics,
      overages,
      regressions,
      readyToGraduate,
      exceptionReason: exception?.reason || null
    });
  }

  const staleExceptions = Object.keys(legacyExceptions)
    .filter(rel => !seenFiles.has(toPosix(rel)))
    .sort(lexCompare);
  if (staleExceptions.length > 0 && !strict) {
    hasFailure = true;
  }

  return {
    ok: !hasFailure,
    strict,
    assetsDir: toPosix(assetsDir),
    totalFiles: results.length,
    results,
    vramSummary: summarizeVram(results, effectiveConfig),
    staleExceptions,
    graduationNotices: results.filter(r => r.readyToGraduate).map(r => r.file)
  };
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0B";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${bytes}B`;
}

function pad(text, width) {
  const s = String(text);
  return s.length >= width ? s : s + " ".repeat(width - s.length);
}

/**
 * Format an evaluation report as a compact ASCII table plus overages and notices.
 */
export function formatBudgetReport(report) {
  const lines = [];
  const modeLabel = report.strict ? "STRICT" : "RATCHET";
  lines.push(`Asset Budget Report (${modeLabel}) — ${report.totalFiles} files`);
  lines.push("");

  const headers = ["File", "Class", "Size", "Tris", "Prims", "Mats", "MaxTex", "EstVRAM", "Status"];
  const rows = report.results.map(r => {
    const m = r.metrics || {};
    const maxTex = m.kind === "hdr"
      ? (m.width ? `${m.width}x${m.height}` : "?")
      : m.kind === "audio"
        ? "-"
        : (m.maxTextureDim !== null && m.maxTextureDim !== undefined ? String(m.maxTextureDim) : "?");
    return [
      r.file,
      r.assetClass,
      formatBytes(m.fileBytes || 0),
      m.kind === "glb" ? String(m.triangles) : "-",
      m.kind === "glb" ? String(m.primitives) : "-",
      m.kind === "glb" ? String(m.materials) : "-",
      maxTex,
      formatBytes(m.estimatedVramBytes || 0) + (m.compressedCaveat ? "*" : ""),
      r.status
    ];
  });

  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map(row => row[i].length)));
  lines.push(headers.map((h, i) => pad(h, widths[i])).join("  "));
  lines.push(widths.map(w => "-".repeat(w)).join("  "));
  for (const row of rows) {
    lines.push(row.map((cell, i) => pad(cell, widths[i])).join("  "));
  }

  const withOverages = report.results.filter(r => r.overages.length > 0);
  if (withOverages.length > 0 && (report.strict || report.results.some(r => r.regressions.length > 0))) {
    lines.push("");
    lines.push("Overages:");
    for (const r of withOverages) {
      const details = report.strict
        ? r.overages.map(o => `${o.metric} ${o.measured} > target ${o.target} (+${o.overBy})`).join(", ")
        : r.regressions.map(reg => (
          reg.ceiling !== undefined
            ? `${reg.metric} ${reg.measured} > ceiling ${reg.ceiling} (+${reg.overBy})`
            : `${reg.metric} ${reg.measured} > target ${reg.target} (+${reg.overBy})`
        )).join(", ");
      if (details) lines.push(`  - ${r.file} [${r.status}]: ${details}`);
    }
  }

  if (report.graduationNotices.length > 0) {
    lines.push("");
    for (const file of report.graduationNotices) {
      lines.push(`Notice: ${file} is ready to graduate from legacyExceptions`);
    }
  }

  if (report.staleExceptions.length > 0) {
    lines.push("");
    lines.push("Stale legacyExceptions (file missing):");
    for (const file of report.staleExceptions) {
      lines.push(`  - ${file}`);
    }
  }

  if (report.vramSummary) {
    const v = report.vramSummary;
    lines.push("");
    lines.push(
      `Total Assets EstVRAM: ${formatBytes(v.grandTotalBytes)} grand total `
      + `(mobile ${formatBytes(v.mobileVramBudgetBytes)} budget, desktop ${formatBytes(v.desktopVramBudgetBytes)} budget)`
    );
    lines.push(
      `  - streamable: ${formatBytes(v.streamableBytes)} / ${formatBytes(v.mobileVramBudgetBytes)} mobile vramByteBudget `
      + `(${formatBytes(v.desktopVramBudgetBytes)} desktop)`
    );
    lines.push(`  - shared-persistent GLBs: ${formatBytes(v.sharedPersistentGlbBytes)}`);
    lines.push(`  - standalone textures: ${formatBytes(v.standaloneTextureBytes)}`);
    lines.push(`  - HDRI: ${formatBytes(v.hdriBytes)}`);
    if (v.exceedsMobileBudget) {
      lines.push(
        `WARNING: Grand Total EstVRAM (${formatBytes(v.grandTotalBytes)}) exceeds mobile `
        + `${formatBytes(v.mobileVramBudgetBytes)} budget by ${formatBytes(v.grandTotalBytes - v.mobileVramBudgetBytes)} `
        + `even though per-file checks pass.`
      );
    }
  }

  if (report.results.some(r => r.metrics?.compressedCaveat)) {
    lines.push("");
    lines.push("* EstVRAM assumes decoded RGBA8 + mipmaps; compressed WebP/KTX2 GPU footprint may be lower.");
  }

  return lines.join("\n");
}

function parseCliArgs(argv) {
  const args = { strict: false, json: false, configPath: null, assetsDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--strict") args.strict = true;
    else if (arg === "--json") args.json = true;
    else if (arg === "--config" && argv[i + 1]) {
      args.configPath = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
    } else if (arg === "--assets" && argv[i + 1]) {
      args.assetsDir = path.resolve(process.cwd(), argv[i + 1]);
      i += 1;
    }
  }
  return args;
}

function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const config = loadBudgetConfig(cli.configPath || path.resolve(process.cwd(), DEFAULT_CONFIG_REL));
  const report = evaluateAssetBudget({
    assetsDir: cli.assetsDir || path.resolve(process.cwd(), DEFAULT_ASSETS_REL),
    config,
    strict: cli.strict
  });

  if (cli.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatBudgetReport(report));
  }
  if (!report.ok) process.exit(1);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) main();
