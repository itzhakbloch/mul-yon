// Rigged Brooklyn street animals controller (alley_cat tabby/tuxedo + sidewalk_dog).
// Clones via SkeletonUtils, applies tiny 256px tuxedo diffuse swap via cloned material
// (flipY = false), drives AnimationMixers respecting reducedMotion, hides matching
// procedural "static-dog" meshes ONLY after sidewalk_dog.glb loads, and disposes cleanly.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_ANIMAL_ASSETS = Object.freeze({
  cat: Object.freeze({
    id: "brooklyn-animal-alley-cat",
    path: "models/wildlife/alley_cat.glb",
    tuxedoVariantPath: "worlds/packages/brooklyn-1984/assets/textures/wildlife/alley_cat_tuxedo_albedo.png"
  }),
  dog: Object.freeze({
    id: "brooklyn-animal-sidewalk-dog",
    path: "models/wildlife/sidewalk_dog.glb"
  })
});

// Exact safe sidewalk/alley cat anchors (clear of doors, cars, benches, walkers).
export const BROOKLYN_ALLEY_CAT_ANCHORS = Object.freeze([
  Object.freeze({
    id: "alley-cat-tabby",
    variant: "tabby",
    position: Object.freeze([11.75, 0.18, -1.52]),
    yaw: Math.PI * 0.85,
    clip: "tail_flick"
  }),
  Object.freeze({
    id: "alley-cat-tuxedo",
    variant: "tuxedo",
    position: Object.freeze([-6.16, 0.18, -24.8]),
    yaw: Math.PI * 0.48,
    clip: "sitting_idle"
  })
]);

/** Pure helper returning matching procedural static-dog meshes under a parent. */
export function findProceduralDogMeshes(root) {
  const found = [];
  root?.traverse?.(node => {
    if (node && node.name === "static-dog") found.push(node);
  });
  return found;
}

export function createBrooklynAnimalsController({
  THREE,
  SkeletonUtils = null,
  parent,
  assetLoader = null,
  enabled = true,
  dogSpecs = [],
  streetSurfaceY = null,
  isGreenpointPrimary = false,
  includeCats = true,
  disposables = null
} = {}) {
  const active = Boolean(enabled) && Boolean(THREE) && Boolean(parent) && Boolean(assetLoader);
  const ownedMaterials = [];
  const ownedTextures = [];
  const mixers = [];
  const wrappers = [];
  let disposed = false;
  let loadedCount = 0;

  function cloneSkinned(proto) {
    if (SkeletonUtils && typeof SkeletonUtils.clone === "function") {
      return SkeletonUtils.clone(proto);
    }
    return proto.clone(true);
  }

  function loadVariantTexture(relUrl) {
    if (typeof THREE.TextureLoader !== "function") return Promise.resolve(null);
    return new Promise(resolve => {
      try {
        const loader = new THREE.TextureLoader();
        loader.load(
          relUrl,
          tex => {
            tex.flipY = false;
            if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
            tex.needsUpdate = true;
            ownedTextures.push(tex);
            if (Array.isArray(disposables)) disposables.push(tex);
            resolve(tex);
          },
          undefined,
          () => resolve(null)
        );
      } catch {
        resolve(null);
      }
    });
  }

  function applyTextureSwap(root, texture) {
    if (!texture) return;
    root.traverse?.(node => {
      if (!node.isMesh || !node.material) return;
      const mat = typeof node.material.clone === "function" ? node.material.clone() : node.material;
      mat.map = texture;
      mat.needsUpdate = true;
      node.material = mat;
      if (mat !== node.material) return;
      ownedMaterials.push(mat);
      if (Array.isArray(disposables)) disposables.push(mat);
    });
  }

  function mountAnimatedAnimal(proto, { name, position, yaw, preferredClip, swapTexture = null }) {
    const wrapper = new THREE.Group();
    wrapper.name = name;
    const model = cloneSkinned(proto);
    model.traverse?.(node => {
      if (node.isMesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    if (swapTexture) applyTextureSwap(model, swapTexture);
    wrapper.add(model);
    wrapper.position.set(position[0], position[1], position[2]);
    wrapper.rotation.y = yaw;
    parent.add(wrapper);
    wrappers.push(wrapper);

    const clips = Array.isArray(proto.animations) ? proto.animations : [];
    if (clips.length > 0 && typeof THREE.AnimationMixer === "function") {
      const mixer = new THREE.AnimationMixer(model);
      const chosen = clips.find(c => c.name === preferredClip) || clips[0];
      const action = mixer.clipAction(chosen);
      action.play();
      mixers.push({ mixer, action, clipName: chosen.name });
    }
    loadedCount += 1;
    return wrapper;
  }

  async function load() {
    if (!active || disposed) return false;
    const [catRes, dogRes] = await Promise.allSettled([
      includeCats && !isGreenpointPrimary ? assetLoader.loadOptionalGltf(BROOKLYN_ANIMAL_ASSETS.cat.id) : Promise.resolve(null),
      assetLoader.loadOptionalGltf(BROOKLYN_ANIMAL_ASSETS.dog.id)
    ]);
    if (disposed) return false;

    const catProto = catRes?.status === "fulfilled" ? catRes.value : null;
    const dogProto = dogRes?.status === "fulfilled" ? dogRes.value : null;

    if (catProto && includeCats && !isGreenpointPrimary) {
      const tuxedoTex = await loadVariantTexture(BROOKLYN_ANIMAL_ASSETS.cat.tuxedoVariantPath);
      if (disposed) return false;
      for (const anchor of BROOKLYN_ALLEY_CAT_ANCHORS) {
        mountAnimatedAnimal(catProto, {
          name: anchor.id,
          position: anchor.position,
          yaw: anchor.yaw,
          preferredClip: anchor.clip,
          swapTexture: anchor.variant === "tuxedo" ? tuxedoTex : null
        });
      }
    }

    if (dogProto && Array.isArray(dogSpecs) && dogSpecs.length > 0) {
      // Hide procedural static-dog stand-ins ONLY once rigged GLB dog loaded.
      const procDogs = findProceduralDogMeshes(parent);
      for (const m of procDogs) m.visible = false;

      for (let i = 0; i < dogSpecs.length; i += 1) {
        const spec = dogSpecs[i];
        if (!spec || spec.type !== "dog" || !Array.isArray(spec.position)) continue;
        const [dx, , dz] = spec.position;
        const dy = typeof streetSurfaceY === "function" ? streetSurfaceY(dx) : 0.18;
        mountAnimatedAnimal(dogProto, {
          name: `sidewalk-dog-${String(spec.name || i).toLowerCase()}`,
          position: [dx, dy, dz],
          yaw: i % 2 === 0 ? -Math.PI * 0.45 : Math.PI * 0.55,
          preferredClip: i % 2 === 0 ? "tail_wag" : "idle_sniff"
        });
      }
    }

    return loadedCount > 0;
  }

  function update(dt, { reducedMotion = false } = {}) {
    if (disposed || reducedMotion || !active) return;
    const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
    for (let i = 0; i < mixers.length; i += 1) {
      mixers[i].mixer.update(delta);
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const entry of mixers) {
      entry.mixer?.stopAllAction?.();
    }
    mixers.length = 0;
    for (const w of wrappers) {
      if (w.parent) w.parent.remove(w);
    }
    wrappers.length = 0;
    for (const mat of ownedMaterials) mat?.dispose?.();
    ownedMaterials.length = 0;
    for (const tex of ownedTextures) tex?.dispose?.();
    ownedTextures.length = 0;
  }

  return {
    enabled: active,
    load,
    update,
    dispose,
    getLoadedCount: () => loadedCount,
    getState: () => ({ enabled: active, loadedCount, mixerCount: mixers.length })
  };
}
