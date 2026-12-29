// Browser-safe asset budget constants, device-tier detection, and VRAM estimators.
// Pure and platform-neutral: zero Node, DOM, or Three.js imports (Node-runnable).
// Mirrors `classes` and `deviceTiers` in `config/asset-budget.json` (verified by tests).

import { TEXTURE_MATERIAL_KEYS } from "./disposal.js";

export const ASSET_BUDGET_VERSION = 1;

function deepFreeze(value) {
  if (!value || typeof value !== "object") return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

export const ASSET_CLASS_TARGETS = deepFreeze({
  prop: {
    maxFileBytes: 307200,
    maxTriangles: 1500,
    maxPrimitives: 2,
    maxMaterials: 2,
    maxTextureDim: 512,
    priorityWeight: 1.0
  },
  prop_large: {
    maxFileBytes: 409600,
    maxTriangles: 3200,
    maxPrimitives: 2,
    maxMaterials: 2,
    maxTextureDim: 512,
    priorityWeight: 1.1
  },
  tree: {
    maxFileBytes: 409600,
    maxTriangles: 2500,
    maxPrimitives: 2,
    maxMaterials: 2,
    maxTextureDim: 1024,
    priorityWeight: 1.1
  },
  vehicle: {
    maxFileBytes: 614400,
    maxTriangles: 6000,
    lod1MaxTriangles: 1500,
    maxPrimitives: 6,
    maxMaterials: 5,
    maxTextureDim: 1024,
    priorityWeight: 1.6
  },
  building: {
    maxFileBytes: 1572864,
    maxTriangles: 12000,
    maxPrimitives: 8,
    maxMaterials: 8,
    maxTextureDim: 512,
    priorityWeight: 2.0
  },
  character_static: {
    maxFileBytes: 3145728,
    maxTriangles: 20000,
    lod1MaxTriangles: 1000,
    maxPrimitives: 8,
    maxMaterials: 8,
    maxTextureDim: 512,
    style: "realistic",
    priorityWeight: 1.5
  },
  character_rigged: {
    maxFileBytes: 3145728,
    maxTriangles: 20000,
    lod1MaxTriangles: 1200,
    maxPrimitives: 8,
    maxMaterials: 8,
    maxTextureDim: 512,
    maxJoints: 163,
    style: "realistic",
    priorityWeight: 1.8
  },
  character_facial: {
    maxFileBytes: 3145728,
    maxTriangles: 20000,
    maxPrimitives: 8,
    maxMaterials: 8,
    maxTextureDim: 512,
    maxJoints: 163,
    residency: "streamable"
  },
  animation_library: {
    maxFileBytes: 8388608,
    maxTriangles: 0,
    maxPrimitives: 0,
    maxMaterials: 0,
    maxTextureDim: 0,
    maxJoints: 163,
    priorityWeight: 1.8
  },
  hdri: {
    maxFileBytes: 921600,
    maxWidth: 1024,
    priorityWeight: 1.0
  },
  texture: {
    maxFileBytes: 512000,
    maxTextureDim: 512,
    priorityWeight: 1.0
  },
  wildlife_rigged: {
    maxFileBytes: 524288,
    maxTriangles: 1000,
    maxPrimitives: 2,
    maxMaterials: 2,
    maxTextureDim: 256,
    maxJoints: 16,
    priorityWeight: 1.2
  },
  audio: {
    maxFileBytes: 4194304,
    priorityWeight: 1.0
  },
  splash_hero: {
    maxFileBytes: 802816,
    maxTriangles: 15000,
    maxPrimitives: 24,
    maxMaterials: 18,
    maxTextureDim: 512,
    priorityWeight: 1.0,
    residency: "streamable",
    note: "Tight caps matching current public/assets/models/splash_logo.glb reality (759,472 bytes, 14,004 tris, 23 prims, 17 mats, 512px); marked for optimization/decimation review in Milestone 5 (Production VRAM cap review)."
  }
});

// vramByteBudget values are tunable soft caps for streamable managed assets only.
// TEMP DEV CEILING (2026-12-23): desktop raised to 256 MB during active development
// so agents do not downgrade texture resolution/geometry quality. Restore to a
// production-verified cap during the final optimization/compression pass.
export const DEFAULT_DEVICE_TIERS = deepFreeze({
  mobile: {
    vramByteBudget: 33554432,
    maxConcurrentLoads: 1,
    maxActivationsPerStep: 1,
    frameCommitBudgetMs: 4,
    maxActiveSkinnedCharacters: 5,
    worldAssetPayloadTargetBytes: 4194304
  },
  desktop: {
    vramByteBudget: 268435456,
    maxConcurrentLoads: 2,
    maxActivationsPerStep: 1,
    frameCommitBudgetMs: 4,
    maxActiveSkinnedCharacters: 12,
    worldAssetPayloadTargetBytes: 6291456
  }
});

const MOBILE_UA_RE = /android|iphone|ipad|ipod|mobile|blackberry|iemobile|opera mini/i;
const NODE_UA_RE = /^node\.js(?:\/|\b)/i;

function readDefaultEnv() {
  const win = typeof globalThis.window === "object" && globalThis.window ? globalThis.window : null;
  if (!win) return null;
  const nav = typeof globalThis.navigator === "object" && globalThis.navigator ? globalThis.navigator : null;
  const ua = typeof nav?.userAgent === "string" ? nav.userAgent : "";
  const isNodeNav = NODE_UA_RE.test(ua);
  let coarsePointer = false;
  if (typeof win.matchMedia === "function") {
    try {
      coarsePointer = Boolean(win.matchMedia("(pointer: coarse)")?.matches);
    } catch {
      coarsePointer = false;
    }
  }
  return {
    userAgent: isNodeNav ? "" : ua,
    deviceMemory: !isNodeNav && typeof nav?.deviceMemory === "number" ? nav.deviceMemory : null,
    hardwareConcurrency: !isNodeNav && typeof nav?.hardwareConcurrency === "number" ? nav.hardwareConcurrency : null,
    maxTouchPoints: !isNodeNav && typeof nav?.maxTouchPoints === "number" ? nav.maxTouchPoints : 0,
    coarsePointer,
    screenWidth: typeof win.innerWidth === "number" ? win.innerWidth : null
  };
}

/**
 * Pure heuristic classifying the runtime environment as "mobile" or "desktop".
 * Safely defaults to "desktop" in Node or when no signals are provided.
 */
export function detectDeviceTier(env = undefined) {
  const source = env === undefined ? readDefaultEnv() : env;
  if (!source || typeof source !== "object") return "desktop";
  if (source.tier === "mobile" || source.tier === "desktop") return source.tier;
  if (typeof source.userAgent === "string" && NODE_UA_RE.test(source.userAgent)) {
    return "desktop";
  }

  if (typeof source.userAgent === "string" && MOBILE_UA_RE.test(source.userAgent)) {
    return "mobile";
  }
  const hasTouch = Boolean(source.coarsePointer) || (Number.isFinite(source.maxTouchPoints) && source.maxTouchPoints > 0);
  if (hasTouch && Number.isFinite(source.screenWidth) && source.screenWidth > 0 && source.screenWidth <= 960) {
    return "mobile";
  }
  if (Number.isFinite(source.deviceMemory) && source.deviceMemory > 0 && source.deviceMemory <= 4) {
    return "mobile";
  }
  if (Number.isFinite(source.hardwareConcurrency) && source.hardwareConcurrency > 0 && source.hardwareConcurrency <= 4) {
    return "mobile";
  }
  return "desktop";
}

/**
 * Resolve the immutable budget preset for a tier name or environment descriptor.
 */
export function getDeviceTierBudget(tierOrEnv) {
  const tier = tierOrEnv === "mobile" || tierOrEnv === "desktop"
    ? tierOrEnv
    : detectDeviceTier(tierOrEnv);
  return DEFAULT_DEVICE_TIERS[tier];
}

/**
 * Estimate decoded GPU texture memory in bytes (RGBA8 + optional mip chain).
 */
export function estimateTextureVramBytes(width, height, { mipmaps = true, bytesPerPixel = 4 } = {}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return 0;
  const bpp = Number.isFinite(bytesPerPixel) && bytesPerPixel > 0 ? bytesPerPixel : 4;
  const base = Math.ceil(width) * Math.ceil(height) * bpp;
  return mipmaps ? Math.ceil((base * 4) / 3) : base;
}

function bufferByteLength(attr) {
  if (!attr || typeof attr !== "object") return 0;
  if (Number.isFinite(attr.array?.byteLength) && attr.array.byteLength >= 0) {
    return attr.array.byteLength;
  }
  if (Number.isFinite(attr.count) && attr.count > 0) {
    const itemSize = Number.isFinite(attr.itemSize) && attr.itemSize > 0 ? attr.itemSize : 1;
    const elementBytes = Number.isFinite(attr.array?.BYTES_PER_ELEMENT) ? attr.array.BYTES_PER_ELEMENT : 4;
    return Math.ceil(attr.count * itemSize * elementBytes);
  }
  return 0;
}

/**
 * Estimate GPU vertex + index buffer bytes for a Three.js BufferGeometry (or mock).
 */
export function estimateGeometryVramBytes(geometry) {
  if (!geometry || typeof geometry !== "object") return 0;
  let total = 0;
  if (geometry.attributes && typeof geometry.attributes === "object") {
    for (const attr of Object.values(geometry.attributes)) {
      total += bufferByteLength(attr);
    }
  }
  if (geometry.index) {
    total += bufferByteLength(geometry.index);
  }
  return total;
}

function readTextureDimensions(tex) {
  const image = tex?.image || tex?.source?.data || null;
  const width = Number.isFinite(image?.width) ? image.width
    : Number.isFinite(image?.naturalWidth) ? image.naturalWidth
      : Number.isFinite(tex?.width) ? tex.width : 0;
  const height = Number.isFinite(image?.height) ? image.height
    : Number.isFinite(image?.naturalHeight) ? image.naturalHeight
      : Number.isFinite(tex?.height) ? tex.height : 0;
  return { width, height };
}

function recordTexture(tex, seenTextures, mipmaps) {
  if (!tex || typeof tex !== "object") return 0;
  const key = typeof tex.uuid === "string" && tex.uuid.length > 0 ? tex.uuid : tex;
  if (seenTextures.has(key)) return 0;
  seenTextures.add(key);
  const { width, height } = readTextureDimensions(tex);
  return estimateTextureVramBytes(width, height, { mipmaps });
}

function visitNode(node, callback) {
  if (!node || typeof node !== "object") return;
  if (typeof node.traverse === "function") {
    node.traverse(callback);
    return;
  }
  callback(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) visitNode(child, callback);
  }
}

/**
 * Measure deduplicated geometry and texture VRAM for an Object3D subtree.
 * Shared geometries and textures are counted once by `uuid` (or object identity).
 */
export function measureObjectVram(object3D, { mipmaps = true } = {}) {
  const seenGeometries = new Set();
  const seenTextures = new Set();
  let geometryBytes = 0;
  let textureBytes = 0;

  if (!object3D || typeof object3D !== "object") {
    return { totalBytes: 0, geometryBytes: 0, textureBytes: 0, geometryCount: 0, textureCount: 0 };
  }

  visitNode(object3D, node => {
    const geom = node?.geometry;
    if (geom && typeof geom === "object") {
      const gKey = typeof geom.uuid === "string" && geom.uuid.length > 0 ? geom.uuid : geom;
      if (!seenGeometries.has(gKey)) {
        seenGeometries.add(gKey);
        geometryBytes += estimateGeometryVramBytes(geom);
      }
    }

    const materials = Array.isArray(node?.material) ? node.material : node?.material ? [node.material] : [];
    for (const mat of materials) {
      if (!mat || typeof mat !== "object") continue;
      for (const prop of TEXTURE_MATERIAL_KEYS) {
        const tex = mat[prop];
        if (tex && typeof tex === "object") {
          textureBytes += recordTexture(tex, seenTextures, mipmaps);
        }
      }
      if (mat.uniforms && typeof mat.uniforms === "object") {
        for (const uniform of Object.values(mat.uniforms)) {
          const val = uniform && typeof uniform === "object" ? uniform.value : null;
          if (Array.isArray(val)) {
            for (const item of val) {
              if (item && typeof item === "object" && (item.isTexture || "image" in item)) {
                textureBytes += recordTexture(item, seenTextures, mipmaps);
              }
            }
          } else if (val && typeof val === "object" && (val.isTexture || "image" in val)) {
            textureBytes += recordTexture(val, seenTextures, mipmaps);
          }
        }
      }
    }
  });

  return {
    totalBytes: geometryBytes + textureBytes,
    geometryBytes,
    textureBytes,
    geometryCount: seenGeometries.size,
    textureCount: seenTextures.size
  };
}

/**
 * Convenience wrapper returning only the deduplicated total estimated VRAM bytes.
 */
export function estimateObjectVramBytes(object3D, options) {
  return measureObjectVram(object3D, options).totalBytes;
}
