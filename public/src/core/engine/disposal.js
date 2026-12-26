// Deterministic disposal helpers, DPR clamping, and renderer memory snapshots.
// Pure and platform-neutral: zero Three.js or DOM imports (Node-runnable).

export const TEXTURE_MATERIAL_KEYS = Object.freeze([
  "map",
  "alphaMap",
  "aoMap",
  "bumpMap",
  "displacementMap",
  "emissiveMap",
  "envMap",
  "lightMap",
  "metalnessMap",
  "normalMap",
  "roughnessMap",
  "clearcoatMap",
  "clearcoatNormalMap",
  "clearcoatRoughnessMap",
  "iridescenceMap",
  "iridescenceThicknessMap",
  "sheenColorMap",
  "sheenRoughnessMap",
  "specularColorMap",
  "specularIntensityMap",
  "thicknessMap",
  "transmissionMap",
  "gradientMap",
  "matcap"
]);

function isDisposable(value) {
  return Boolean(value) && typeof value === "object" && typeof value.dispose === "function";
}

function disposeOnce(target, seen) {
  if (!isDisposable(target) || seen.has(target)) return false;
  seen.add(target);
  target.dispose();
  return true;
}

/**
 * Dispose all texture maps, shader uniform textures, and the material itself.
 */
export function disposeMaterial(material, seen = new Set()) {
  if (!material || typeof material !== "object" || seen.has(material)) return 0;
  let count = 0;

  for (const key of TEXTURE_MATERIAL_KEYS) {
    const tex = material[key];
    if (isDisposable(tex) && disposeOnce(tex, seen)) {
      count += 1;
    }
  }

  if (material.uniforms && typeof material.uniforms === "object") {
    for (const uniform of Object.values(material.uniforms)) {
      const value = uniform && typeof uniform === "object" ? uniform.value : null;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (isDisposable(item) && (item.isTexture || "image" in item) && disposeOnce(item, seen)) {
            count += 1;
          }
        }
      } else if (isDisposable(value) && (value.isTexture || "image" in value) && disposeOnce(value, seen)) {
        count += 1;
      }
    }
  }

  if (disposeOnce(material, seen)) count += 1;
  return count;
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
 * Recursively dispose geometries, materials, textures, and skeleton textures in a subtree.
 */
export function disposeObject3D(root, { seen = new Set() } = {}) {
  let count = 0;
  if (!root || typeof root !== "object") return count;

  visitNode(root, node => {
    if (isDisposable(node.geometry) && disposeOnce(node.geometry, seen)) {
      count += 1;
    }
    if (Array.isArray(node.material)) {
      for (const mat of node.material) {
        count += disposeMaterial(mat, seen);
      }
    } else if (node.material) {
      count += disposeMaterial(node.material, seen);
    }
    if (node.skeleton && isDisposable(node.skeleton.boneTexture) && disposeOnce(node.skeleton.boneTexture, seen)) {
      count += 1;
    }
    if (node.shadow) {
      if (isDisposable(node.shadow.map?.depthTexture) && disposeOnce(node.shadow.map.depthTexture, seen)) {
        count += 1;
      }
      if (isDisposable(node.shadow.map) && disposeOnce(node.shadow.map, seen)) {
        count += 1;
      }
      if (isDisposable(node.shadow.mapPass?.depthTexture) && disposeOnce(node.shadow.mapPass.depthTexture, seen)) {
        count += 1;
      }
      if (isDisposable(node.shadow.mapPass) && disposeOnce(node.shadow.mapPass, seen)) {
        count += 1;
      }
      if (isDisposable(node.shadow) && disposeOnce(node.shadow, seen)) {
        count += 1;
      }
    }
    if (node.isLight && typeof node.dispose === "function" && disposeOnce(node, seen)) {
      count += 1;
    }
    if (node.isInstancedMesh && isDisposable(node) && disposeOnce(node, seen)) {
      count += 1;
    }
  });

  if (typeof root.clear === "function") {
    root.clear();
  } else if (Array.isArray(root.children)) {
    root.children.length = 0;
  }
  return count;
}

/**
 * Dispose scene background/environment textures, every child Object3D resource,
 * and an explicit list of extra disposables (CanvasTextures, PMREM, render targets).
 */
export function disposeSceneResources(scene, extraDisposables = []) {
  const seen = new Set();
  let count = 0;

  if (scene && typeof scene === "object") {
    if (isDisposable(scene.background) && disposeOnce(scene.background, seen)) count += 1;
    if (isDisposable(scene.environment) && disposeOnce(scene.environment, seen)) count += 1;
    try {
      scene.background = null;
    } catch {
      // ignore non-writable scene mocks
    }
    try {
      scene.environment = null;
    } catch {
      // ignore non-writable scene mocks
    }
    count += disposeObject3D(scene, { seen });
  }

  if (Array.isArray(extraDisposables)) {
    for (const item of extraDisposables) {
      if (disposeOnce(item, seen)) count += 1;
    }
  }
  return count;
}

/**
 * Compute capped device pixel ratio (1.5 max on coarse/mobile pointers, 2.0 max desktop).
 */
export function computeCappedDpr({ devicePixelRatio = 1, coarsePointer = false, qualityScale = 1 } = {}) {
  const rawDpr = typeof devicePixelRatio === "number" && Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
    ? devicePixelRatio
    : 1;
  const scale = typeof qualityScale === "number" && Number.isFinite(qualityScale) && qualityScale > 0
    ? qualityScale
    : 1;
  const maxDpr = coarsePointer ? 1.5 : 2.0;
  return Math.max(0.6, Math.min(rawDpr, maxDpr) * scale);
}

/**
 * Read a JSON-safe snapshot of Three.js renderer.info memory and render stats.
 */
export function getMemorySnapshot(rendererInfo) {
  const memory = rendererInfo && typeof rendererInfo === "object" ? rendererInfo.memory : null;
  const render = rendererInfo && typeof rendererInfo === "object" ? rendererInfo.render : null;
  const programs = Array.isArray(rendererInfo?.programs) ? rendererInfo.programs.length : 0;
  return {
    geometries: Number.isFinite(memory?.geometries) ? memory.geometries : 0,
    textures: Number.isFinite(memory?.textures) ? memory.textures : 0,
    programs,
    calls: Number.isFinite(render?.calls) ? render.calls : 0,
    triangles: Number.isFinite(render?.triangles) ? render.triangles : 0
  };
}
