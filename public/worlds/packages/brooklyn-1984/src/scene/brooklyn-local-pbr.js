// Local, provenance-registered Brooklyn PBR maps. Procedural maps remain the
// synchronous fallback until each local texture has loaded successfully.

import { TEXTURE_MATERIAL_KEYS } from "../../../../../src/core/engine/disposal.js";
import { computeDownscaledSize } from "../../../../../src/core/engine/quality-profile.js";

export const BROOKLYN_LOCAL_PBR_TEXTURES = Object.freeze([
  { surface: "brick", channel: "diffuse", file: "red_brick_diff_512.jpg" },
  { surface: "brick", channel: "normal", file: "red_brick_nor_gl_512.jpg" },
  { surface: "brick", channel: "roughness", file: "red_brick_rough_512.jpg" },
  { surface: "asphalt", channel: "diffuse", file: "asphalt_02_diff_512.jpg" },
  { surface: "asphalt", channel: "normal", file: "asphalt_02_nor_gl_512.jpg" },
  { surface: "asphalt", channel: "roughness", file: "asphalt_02_rough_512.jpg" },
  { surface: "concrete", channel: "diffuse", file: "concrete_layers_diff_512.jpg" },
  { surface: "concrete", channel: "normal", file: "concrete_layers_nor_gl_512.jpg" },
  { surface: "concrete", channel: "roughness", file: "concrete_layers_rough_512.jpg" },
  { surface: "wood", channel: "diffuse", file: "coated_pine_diff_512.jpg" },
  { surface: "wood", channel: "normal", file: "coated_pine_nor_gl_512.jpg" },
  { surface: "wood", channel: "roughness", file: "coated_pine_rough_512.jpg" },
  { surface: "stone", channel: "diffuse", file: "plastered_stone_wall_diff_512.jpg" },
  { surface: "stone", channel: "normal", file: "plastered_stone_wall_nor_gl_512.jpg" },
  { surface: "stone", channel: "roughness", file: "plastered_stone_wall_rough_512.jpg" }
]);

export const BROOKLYN_LOCAL_PBR_NORMAL_SCALES = Object.freeze({
  brick: 0.62,
  asphalt: 0.55,
  concrete: 0.62,
  wood: 0.58,
  stone: 0.58
});

export function isBrooklynProceduralRenderer(searchString = "") {
  if (typeof searchString !== "string") return false;
  const query = new URLSearchParams(searchString.trim());
  const value = query.get("renderer")?.toLowerCase() ?? "";
  return value.trim() === "procedural";
}

export function tagBrooklynLocalPbrMaterial(material, surface) {
  if (material?.userData) material.userData.brooklynLocalPbrSurface = surface;
  return material;
}

/**
 * Downscale a texture's image source in place before its first GPU upload.
 * The texture is rebound to a smaller canvas so only the target size is ever
 * uploaded; the original image is released (ImageBitmaps are closed explicitly,
 * HTMLImageElements are dropped and left to GC). Returns a small result record.
 */
export function downscaleTextureImage(texture, maxSize, { documentRef = null } = {}) {
  const image = texture?.image;
  const width = image?.naturalWidth ?? image?.width ?? 0;
  const height = image?.naturalHeight ?? image?.height ?? 0;
  const target = computeDownscaledSize(width, height, maxSize);
  if (!target) return { resized: false, width, height };
  const doc = documentRef || (typeof document !== "undefined" ? document : null);
  if (!doc || typeof doc.createElement !== "function") return { resized: false, width, height };
  const canvas = doc.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
  if (!ctx || typeof ctx.drawImage !== "function") return { resized: false, width, height };
  ctx.drawImage(image, 0, 0, target.width, target.height);
  texture.image = canvas;
  if (typeof image?.close === "function") image.close();
  return { resized: true, width: target.width, height: target.height, sourceWidth: width, sourceHeight: height };
}

export function applyBrooklynLocalPbrBatch({
  scene,
  loadedBySurface,
  proceduralTriplets = null,
  disposables = null,
  disposedTextures = null
} = {}) {
  if (!scene || !loadedBySurface || typeof loadedBySurface !== "object") {
    return { updatedMaterials: 0, disposedCount: 0 };
  }

  const visitedMaterials = new Set();
  const candidateDispose = new Set();
  const stillBoundTextures = new Set();
  let updatedMaterials = 0;

  scene.traverse(node => {
    if (!node?.material) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (!material || visitedMaterials.has(material)) continue;
      visitedMaterials.add(material);
      const surface = material.userData?.brooklynLocalPbrSurface;
      const channels = surface ? loadedBySurface[surface] : null;
      if (channels) {
        let changed = false;
        if (channels.diffuse && material.map !== channels.diffuse) {
          if (material.map) candidateDispose.add(material.map);
          material.map = channels.diffuse;
          changed = true;
        }
        if (channels.normal && material.normalMap !== channels.normal) {
          if (material.normalMap) candidateDispose.add(material.normalMap);
          if (material.bumpMap) candidateDispose.add(material.bumpMap);
          material.normalMap = channels.normal;
          material.normalScale?.setScalar?.(BROOKLYN_LOCAL_PBR_NORMAL_SCALES[surface] ?? 0.6);
          material.bumpMap = null;
          material.bumpScale = 0;
          changed = true;
        }
        if (channels.roughness && material.roughnessMap !== channels.roughness) {
          if (material.roughnessMap) candidateDispose.add(material.roughnessMap);
          material.roughnessMap = channels.roughness;
          material.roughness = 1.0;
          changed = true;
        }
        if (changed) {
          material.needsUpdate = true;
          updatedMaterials += 1;
        }
      }
      for (const key of TEXTURE_MATERIAL_KEYS) {
        const bound = material[key];
        if (bound && typeof bound === "object") stillBoundTextures.add(bound);
      }
    }
  });

  if (proceduralTriplets && typeof proceduralTriplets === "object") {
    for (const [surface, channels] of Object.entries(loadedBySurface)) {
      const triplet = proceduralTriplets[surface];
      if (!triplet || !channels) continue;
      if (channels.diffuse && triplet.map !== channels.diffuse) {
        if (triplet.map) candidateDispose.add(triplet.map);
        triplet.map = channels.diffuse;
      }
      if (channels.normal) {
        if (triplet.bumpMap && triplet.bumpMap !== channels.normal) candidateDispose.add(triplet.bumpMap);
        if (triplet.normalMap && triplet.normalMap !== channels.normal) candidateDispose.add(triplet.normalMap);
        triplet.normalMap = channels.normal;
        triplet.bumpMap = null;
      }
      if (channels.roughness && triplet.roughnessMap !== channels.roughness) {
        if (triplet.roughnessMap) candidateDispose.add(triplet.roughnessMap);
        triplet.roughnessMap = channels.roughness;
      }
    }
  }

  const alreadyDisposed = disposedTextures instanceof Set ? disposedTextures : new Set();
  let disposedCount = 0;
  for (const tex of candidateDispose) {
    if (!tex || stillBoundTextures.has(tex) || alreadyDisposed.has(tex)) continue;
    alreadyDisposed.add(tex);
    if (Array.isArray(disposables)) {
      let idx;
      while ((idx = disposables.indexOf(tex)) !== -1) {
        disposables.splice(idx, 1);
      }
    }
    if (typeof tex.dispose === "function") {
      tex.dispose();
      disposedCount += 1;
    }
  }

  return { updatedMaterials, disposedCount };
}

export function loadBrooklynLocalPbrTextures(THREE, {
  disposables = [],
  anisotropy = 1,
  repeats = {},
  enabled = true,
  maxTextureSize = 0,
  searchString = "",
  onTexture = null,
  onBatchReady = null
} = {}) {
  let disposed = false;
  if (!enabled || isBrooklynProceduralRenderer(searchString) || typeof THREE?.TextureLoader !== "function") {
    return { dispose() { disposed = true; } };
  }

  const loader = new THREE.TextureLoader();
  const safeAnisotropy = Math.max(1, Number.isFinite(anisotropy) ? anisotropy : 1);
  const registeredTextures = new Set();
  const trackTexture = texture => {
    if (Array.isArray(disposables) && texture && !registeredTextures.has(texture)) {
      registeredTextures.add(texture);
      disposables.push(texture);
    }
  };
  const total = BROOKLYN_LOCAL_PBR_TEXTURES.length;
  let settled = 0;
  let loadedCount = 0;
  const loadedBySurface = Object.create(null);
  function markSettled(state) {
    if (state.done) return;
    state.done = true;
    settled += 1;
    if (settled === total && !disposed && loadedCount > 0 && typeof onBatchReady === "function") {
      onBatchReady(loadedBySurface);
    }
  }

  for (const entry of BROOKLYN_LOCAL_PBR_TEXTURES) {
    const url = `./worlds/packages/brooklyn-1984/assets/textures/${entry.file}`;
    const entryState = { done: false };
    try {
      const texture = loader.load(url, loadedTexture => {
        if (disposed) {
          loadedTexture.dispose?.();
          return;
        }

        // Rebind oversized images to a smaller canvas before the first upload
        // (mobile only; the desktop cap equals the authored 512px source).
        if (maxTextureSize > 0) downscaleTextureImage(loadedTexture, maxTextureSize);

        loadedTexture.colorSpace = entry.channel === "diffuse"
          ? THREE.SRGBColorSpace
          : THREE.NoColorSpace;
        loadedTexture.wrapS = THREE.RepeatWrapping;
        loadedTexture.wrapT = THREE.RepeatWrapping;
        loadedTexture.generateMipmaps = true;
        loadedTexture.minFilter = THREE.LinearMipmapLinearFilter;
        loadedTexture.magFilter = THREE.LinearFilter;
        loadedTexture.anisotropy = safeAnisotropy;
        const repeat = repeats[entry.surface] || [1, 1];
        loadedTexture.repeat.set(repeat[0], repeat[1]);
        loadedTexture.needsUpdate = true;
        trackTexture(loadedTexture);
        if (!loadedBySurface[entry.surface]) loadedBySurface[entry.surface] = Object.create(null);
        loadedBySurface[entry.surface][entry.channel] = loadedTexture;
        loadedCount += 1;
        if (typeof onTexture === "function") onTexture(entry.surface, entry.channel, loadedTexture);
        markSettled(entryState);
      }, undefined, error => {
        if (!disposed) {
          console.warn(`Brooklyn texture failed to load; retaining procedural fallback: ${url}`, error);
        }
        markSettled(entryState);
      });
      trackTexture(texture);
    } catch (error) {
      console.warn(`Brooklyn texture failed to start loading; retaining procedural fallback: ${url}`, error);
      markSettled(entryState);
    }
  }

  return {
    dispose() {
      disposed = true;
    }
  };
}
