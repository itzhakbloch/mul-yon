// Provenance-gated CC0 glTF/HDR asset loader and procedural Sky PMREM generator.
// Relative URLs resolved against document.baseURI (GitHub Pages subpath-safe).
// Zero external URLs, zero root-absolute paths, zero innerHTML, zero Hebrew.

import { disposeObject3D } from "./disposal.js";

export const ASSET_LOADER_VERSION = 1;

export const ALLOWED_ASSET_LICENSES = Object.freeze(new Set([
  "CC0-1.0",
  "MIT",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "ISC",
  "Mixamo-Royalty-Free",
  "User-Owned-Original"
]));

export const FORBIDDEN_ASSET_LICENSES = Object.freeze(new Set([
  "GPL",
  "AGPL",
  "LGPL",
  "CC-BY-NC",
  "editorial-only",
  "unlicensed"
]));

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const SCHEME_PREFIX_RE = /^[a-z][a-z0-9+.-]*:/i;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LICENSE_TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9.+-]*$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validate that an asset path is strictly relative to public/assets/ with no traversal or schemes.
 */
export function validateProvenanceAssetPath(assetPath) {
  const errors = [];
  if (typeof assetPath !== "string" || assetPath.length === 0 || assetPath.length > 200) {
    return { ok: false, errors: ["asset.path: expected 1-200 character relative path"] };
  }
  if (CONTROL_CHARS.test(assetPath)) errors.push("asset.path: control characters forbidden");
  if (assetPath.startsWith("/")) errors.push("asset.path: leading slash forbidden");
  if (assetPath.includes("\\")) errors.push("asset.path: backslashes forbidden");
  if (SCHEME_PREFIX_RE.test(assetPath)) errors.push("asset.path: URL scheme or drive prefix forbidden");
  if (assetPath.includes("?") || assetPath.includes("#")) errors.push("asset.path: query or fragment forbidden");
  const segments = assetPath.split("/");
  if (segments.includes("..")) errors.push("asset.path: parent traversal forbidden");
  if (segments.includes(".")) errors.push("asset.path: dot segment forbidden");
  if (!/\.[a-z0-9]+$/i.test(assetPath)) errors.push("asset.path: file extension required");
  return { ok: errors.length === 0, errors };
}

/**
 * Validate a PROVENANCE.json entry for runtime loading.
 */
export function validateProvenanceEntryForLoader(
  entry,
  allowedSet = ALLOWED_ASSET_LICENSES,
  forbiddenSet = FORBIDDEN_ASSET_LICENSES
) {
  const errors = [];
  if (!isPlainObject(entry)) {
    return { ok: false, errors: ["entry: expected plain object"] };
  }
  if (typeof entry.id !== "string" || !ID_PATTERN.test(entry.id) || entry.id.length > 64) {
    errors.push("entry.id: expected kebab-case identifier");
  }
  const pathCheck = validateProvenanceAssetPath(entry.path);
  if (!pathCheck.ok) errors.push(...pathCheck.errors);

  if (typeof entry.license !== "string" || !LICENSE_TOKEN_RE.test(entry.license)) {
    errors.push("entry.license: expected license token");
  } else if (forbiddenSet.has(entry.license)) {
    errors.push(`entry.license: forbidden license "${entry.license}"`);
  } else if (!allowedSet.has(entry.license)) {
    errors.push(`entry.license: unapproved license "${entry.license}"`);
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Resolve a validated asset path relative to baseURI (`assets/<path>`).
 */
export function resolveRelativeAssetUrl(assetPath, baseURI = "", assetsBase = "assets") {
  const pathCheck = validateProvenanceAssetPath(assetPath);
  if (!pathCheck.ok) {
    throw new Error(pathCheck.errors[0]);
  }
  const cleanBase = String(assetsBase || "assets").replace(/^\/+|\/+$/g, "");
  const resolvedBase = baseURI
    || (typeof document !== "undefined" && document.baseURI ? document.baseURI : "file:///");
  return new URL(`${cleanBase}/${assetPath}`, resolvedBase).href;
}

/**
 * Create a provenance-gated optional glTF/HDR loader and procedural Sky PMREM builder.
 */
export function createAssetLoader({
  THREE = null,
  renderer = null,
  GLTFLoader = null,
  HDRLoader = null,
  SkeletonUtils = null,
  baseURI = "",
  assetsBase = "assets",
  fetchImpl = null
} = {}) {
  const cleanAssetsBase = String(assetsBase || "assets").replace(/^\/+|\/+$/g, "");
  const effectiveBase = baseURI
    || (typeof document !== "undefined" && document.baseURI ? document.baseURI : "");
  const fetcher = typeof fetchImpl === "function"
    ? fetchImpl
    : (typeof fetch === "function" ? fetch.bind(globalThis) : null);

  let provenanceLoaded = false;
  let provenancePromise = null;
  const entriesById = new Map();
  const entriesByPath = new Map();
  const gltfCache = new Map();
  const gltfPromises = new Map();
  let sharedGltfLoader = null;
  const hdrCache = new Map();
  const hdrPromises = new Map();
  const hdrOwnedRecords = new Map();
  const disposables = [];
  let disposed = false;

  function protectCachedDisposable(target) {
    if (!target || typeof target !== "object" || typeof target.dispose !== "function") return null;
    const rawDispose = target.dispose.bind(target);
    if (Object.isExtensible(target)) {
      try {
        target.dispose = () => {};
      } catch {
        // Ignore non-writable dispose methods.
      }
    }
    return rawDispose;
  }

  async function loadProvenance() {
    if (provenanceLoaded) return { ok: true, count: entriesById.size };
    if (provenancePromise) return provenancePromise;

    provenancePromise = (async () => {
      if (!fetcher || !effectiveBase) {
        provenanceLoaded = true;
        return { ok: true, count: 0 };
      }
      try {
        const url = new URL(`${cleanAssetsBase}/PROVENANCE.json`, effectiveBase).href;
        const response = await fetcher(url);
        if (!response || !response.ok) {
          provenanceLoaded = true;
          return { ok: false, count: 0 };
        }
        const manifest = await response.json();
        if (!isPlainObject(manifest) || !Array.isArray(manifest.assets)) {
          provenanceLoaded = true;
          return { ok: false, count: 0 };
        }
        const allowed = new Set(
          Array.isArray(manifest.allowedLicenses)
            ? manifest.allowedLicenses.filter(l => ALLOWED_ASSET_LICENSES.has(l))
            : [...ALLOWED_ASSET_LICENSES]
        );
        const forbidden = new Set([
          ...FORBIDDEN_ASSET_LICENSES,
          ...(Array.isArray(manifest.forbiddenLicenses) ? manifest.forbiddenLicenses : [])
        ]);
        for (const entry of manifest.assets) {
          const check = validateProvenanceEntryForLoader(entry, allowed, forbidden);
          if (!check.ok) continue;
          entriesById.set(entry.id, entry);
          entriesByPath.set(entry.path, entry);
        }
        provenanceLoaded = true;
        return { ok: true, count: entriesById.size };
      } catch {
        provenanceLoaded = true;
        return { ok: false, count: 0 };
      }
    })();

    return provenancePromise;
  }

  function resolveAssetEntry(idOrPath) {
    if (typeof idOrPath !== "string" || !idOrPath.trim()) return null;
    const key = idOrPath.trim();
    const entry = entriesById.get(key) || entriesByPath.get(key) || null;
    if (!entry) return null;
    try {
      const url = resolveRelativeAssetUrl(entry.path, effectiveBase, cleanAssetsBase);
      return { entry, url };
    } catch {
      return null;
    }
  }

  function hasSkinnedMesh(root) {
    let found = false;
    root?.traverse?.(node => {
      if (node?.isSkinnedMesh) found = true;
    });
    return found;
  }

  function cloneCachedRoot(root) {
    if (!root) return null;
    let cloned;
    if (hasSkinnedMesh(root) && SkeletonUtils && typeof SkeletonUtils.clone === "function") {
      cloned = SkeletonUtils.clone(root);
    } else if (hasSkinnedMesh(root) && THREE && typeof THREE.Skeleton === "function") {
      cloned = root.clone(true);
      const srcBones = [];
      root.traverse?.(node => { if (node?.isBone) srcBones.push(node); });
      const dstBones = [];
      cloned.traverse?.(node => { if (node?.isBone) dstBones.push(node); });
      const boneMap = new Map();
      for (let i = 0; i < srcBones.length; i += 1) {
        boneMap.set(srcBones[i], dstBones[i] || srcBones[i]);
      }
      const srcSkinned = [];
      const dstSkinned = [];
      root.traverse?.(node => { if (node?.isSkinnedMesh) srcSkinned.push(node); });
      cloned.traverse?.(node => { if (node?.isSkinnedMesh) dstSkinned.push(node); });
      for (let i = 0; i < srcSkinned.length; i += 1) {
        const sm = srcSkinned[i];
        const dm = dstSkinned[i];
        if (!dm || !sm?.skeleton) continue;
        const bones = sm.skeleton.bones.map(b => boneMap.get(b) || b);
        dm.skeleton = new THREE.Skeleton(bones, sm.skeleton.boneInverses);
        if (dm.bindMatrix && sm.bindMatrix) dm.bindMatrix.copy(sm.bindMatrix);
        if (dm.bindMatrixInverse && sm.bindMatrixInverse) dm.bindMatrixInverse.copy(sm.bindMatrixInverse);
      }
    } else {
      cloned = root.clone(true);
    }
    if (Array.isArray(root.animations) && root.animations.length > 0 && (!Array.isArray(cloned.animations) || cloned.animations.length === 0)) {
      cloned.animations = root.animations.slice();
    }
    return cloned;
  }

  async function loadOptionalGltf(idOrPath) {
    if (disposed || !GLTFLoader) return null;
    await loadProvenance();
    if (disposed) return null;
    const resolved = resolveAssetEntry(idOrPath);
    if (!resolved) return null;
    const { entry, url } = resolved;
    if (!/\.(?:glb|gltf)$/i.test(entry.path)) return null;

    const cached = gltfCache.get(entry.id);
    if (cached) return cloneCachedRoot(cached);

    // Deduplicate in-flight fetches/parses on the canonical cached root, while
    // giving every caller its own cloneCachedRoot() instance.
    let loadPromise = gltfPromises.get(entry.id);
    if (!loadPromise) {
      loadPromise = (async () => {
        try {
          if (!sharedGltfLoader) sharedGltfLoader = new GLTFLoader();
          const gltf = await new Promise((resolve, reject) => {
            sharedGltfLoader.load(url, resolve, undefined, reject);
          });
          if (disposed) {
            if (gltf?.scene) disposeObject3D(gltf.scene);
            return null;
          }
          const root = gltf?.scene || null;
          if (!root) return null;
          const existing = gltfCache.get(entry.id);
          if (existing) {
            disposeObject3D(root);
            return existing;
          }
          // Object3D.clone() copies animations, so attach the glTF clips here
          // where every cached clone can keep them.
          root.animations = Array.isArray(gltf.animations) ? gltf.animations.slice() : [];
          root.traverse?.(node => {
            if (node.isMesh) {
              node.castShadow = true;
              node.receiveShadow = true;
            }
          });
          gltfCache.set(entry.id, root);
          return root;
        } catch {
          return null;
        } finally {
          if (gltfPromises.get(entry.id) === loadPromise) {
            gltfPromises.delete(entry.id);
          }
        }
      })();
      gltfPromises.set(entry.id, loadPromise);
    }

    const cachedRoot = await loadPromise;
    if (disposed || !cachedRoot) return null;
    return cloneCachedRoot(cachedRoot);
  }

  async function loadOptionalHdrEnvironment(idOrPath) {
    if (disposed || !THREE || !renderer || !HDRLoader || typeof THREE.PMREMGenerator !== "function") {
      return null;
    }
    await loadProvenance();
    if (disposed) return null;
    const resolved = resolveAssetEntry(idOrPath);
    if (!resolved) return null;
    const { entry, url } = resolved;
    if (!/\.hdr$/i.test(entry.path)) return null;

    const cached = hdrCache.get(entry.id);
    if (cached) return cached;
    const inFlight = hdrPromises.get(entry.id);
    if (inFlight) return inFlight;

    const loadPromise = (async () => {
      try {
        const loader = new HDRLoader();
        const hdrTex = await new Promise((resolve, reject) => {
          loader.load(url, resolve, undefined, reject);
        });
        if (disposed) {
          hdrTex?.dispose?.();
          return null;
        }
        hdrTex.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader?.();
        const renderTarget = pmrem.fromEquirectangular(hdrTex);
        hdrTex.dispose?.();
        pmrem.dispose?.();
        // Cached HDR targets are owned exclusively by assetLoader so a single
        // scene teardown (disposeSceneResources) cannot kill shared env maps.
        const rawTargetDispose = protectCachedDisposable(renderTarget);
        protectCachedDisposable(renderTarget?.texture);
        let ownedDisposed = false;
        const disposeOwned = () => {
          if (ownedDisposed) return false;
          ownedDisposed = true;
          if (rawTargetDispose) rawTargetDispose();
          return true;
        };
        const result = { envMap: renderTarget.texture, renderTarget, entry };
        hdrCache.set(entry.id, result);
        hdrOwnedRecords.set(entry.id, { result, disposeOwned });
        return result;
      } catch {
        return null;
      } finally {
        if (hdrPromises.get(entry.id) === loadPromise) {
          hdrPromises.delete(entry.id);
        }
      }
    })();

    hdrPromises.set(entry.id, loadPromise);
    return loadPromise;
  }

  function buildProceduralSkyEnvironment({
    Sky = null,
    sunDirection = null,
    turbidity = 6.5,
    rayleigh = 2.4,
    mieCoefficient = 0.006,
    mieDirectionalG = 0.84
  } = {}) {
    if (disposed || !THREE || !renderer || typeof THREE.PMREMGenerator !== "function") {
      return null;
    }
    const envScene = new THREE.Scene();
    const sunVec = sunDirection
      ? new THREE.Vector3(sunDirection.x, sunDirection.y, sunDirection.z).normalize()
      : new THREE.Vector3(0.42, 0.28, -0.86).normalize();

    if (Sky) {
      const sky = new Sky();
      sky.scale.setScalar(120);
      const uniforms = sky.material?.uniforms;
      if (uniforms) {
        if (uniforms.turbidity) uniforms.turbidity.value = turbidity;
        if (uniforms.rayleigh) uniforms.rayleigh.value = rayleigh;
        if (uniforms.mieCoefficient) uniforms.mieCoefficient.value = mieCoefficient;
        if (uniforms.mieDirectionalG) uniforms.mieDirectionalG.value = mieDirectionalG;
        // The sun disc and clouds only add baked white bounce to a PMREM probe.
        if (uniforms.showSunDisc) uniforms.showSunDisc.value = 0;
        if (uniforms.cloudCoverage) uniforms.cloudCoverage.value = 0;
        if (uniforms.sunPosition) uniforms.sunPosition.value.copy(sunVec).multiplyScalar(100);
      }
      envScene.add(sky);
    } else {
      const geo = new THREE.SphereGeometry(60, 16, 12);
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uSunDir: { value: sunVec.clone() }
        },
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uSunDir;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
            vec3 ground = vec3(0.18, 0.14, 0.12);
            vec3 horizon = vec3(0.95, 0.62, 0.34);
            vec3 zenith = vec3(0.24, 0.42, 0.72);
            vec3 col = mix(ground, horizon, smoothstep(0.38, 0.54, h));
            col = mix(col, zenith, smoothstep(0.54, 0.95, h));
            float sunGlow = pow(max(dot(normalize(vDir), normalize(uSunDir)), 0.0), 48.0);
            col += vec3(1.0, 0.82, 0.56) * sunGlow * 2.2;
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      envScene.add(new THREE.Mesh(geo, mat));
    }

    const pmrem = new THREE.PMREMGenerator(renderer);
    const renderTarget = pmrem.fromScene(envScene, 0.04);
    disposeObject3D(envScene);
    pmrem.dispose?.();
    disposables.push(renderTarget);
    return { envMap: renderTarget.texture, renderTarget };
  }

  function dispose() {
    if (disposed) return 0;
    disposed = true;
    let count = 0;
    gltfPromises.clear();
    for (const root of gltfCache.values()) {
      count += disposeObject3D(root);
    }
    gltfCache.clear();
    for (const record of hdrOwnedRecords.values()) {
      if (record.disposeOwned()) count += 1;
    }
    hdrOwnedRecords.clear();
    hdrCache.clear();
    hdrPromises.clear();
    entriesById.clear();
    entriesByPath.clear();
    while (disposables.length > 0) {
      const item = disposables.pop();
      if (item && typeof item.dispose === "function") {
        item.dispose();
        count += 1;
      }
    }
    return count;
  }

  return {
    loadProvenance,
    resolveAssetEntry,
    loadOptionalGltf,
    loadOptionalHdrEnvironment,
    buildProceduralSkyEnvironment,
    getRegisteredAssetCount: () => entriesById.size,
    getDisposableCount: () => disposables.length + gltfCache.size + hdrOwnedRecords.size,
    dispose
  };
}
