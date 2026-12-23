// GLB pedestrian (man1) integration for Brooklyn.
// Loads the optimized MakeHuman man1.glb via asset-loader and drives
// its skeleton with a walking AnimationMixer. Falls back to procedural
// pedestrian if the GLB fails to load or in procedural-renderer mode.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createAssetStreamScheduler, RESIDENCY_POLICIES, STREAM_STAGES } from "./asset-stream-scheduler.js";
import { detectDeviceTier, estimateObjectVramBytes } from "./asset-budget.js";

export const MAN1_GLB_ID = "brooklyn-man1";
export const MAN1_TARGET_HEIGHT = 1.75;

const DEFAULT_OBSERVER = Object.freeze({ x: 0, z: 0 });

/**
 * Bone name mapping for MakeHuman default rig -> walking animation.
 * We animate the leg/arm bones for stride swing.
 */
const WALK_BONES = Object.freeze({
  leftThigh: "upperleg01.L",
  rightThigh: "upperleg01.R",
  leftShin: "lowerleg01.L",
  rightShin: "lowerleg01.R",
  leftFoot: "foot.L",
  rightFoot: "foot.R",
  leftUpperArm: "upperarm01.L",
  rightUpperArm: "upperarm01.R",
  leftLowerArm: "lowerarm01.L",
  rightLowerArm: "lowerarm01.R",
});

/**
 * Create a GLB pedestrian prototype from the loaded glTF.
 * Returns a normalized prototype ready for instantiation.
 */
export function prepareMan1Prototype(THREE, root) {
  if (!THREE || !root) return null;

  // Clone and normalize
  const normalized = root.clone(true);
  normalized.position.set(0, 0, 0);
  normalized.scale.setScalar(1);
  normalized.rotation.y = 0;
  normalized.updateMatrixWorld(true);

  // Find the skinned mesh and skeleton
  let skinnedMesh = null;
  let armature = null;
  
  normalized.traverse(node => {
    if (node.isSkinnedMesh) {
      skinnedMesh = node;
    }
    if (node.isBone || (node.isObject3D && node.name === "root")) {
      if (!armature) armature = node;
    }
  });

  // The armature root is typically the "root" bone
  if (!armature) {
    normalized.traverse(node => {
      if (node.name === "root") armature = node;
    });
  }

  // Measure bounding box
  const box = new THREE.Box3().setFromObject(normalized);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Scale to target height
  const scale = size.y > 1e-6 ? MAN1_TARGET_HEIGHT / size.y : 1;
  normalized.scale.setScalar(scale);
  normalized.updateMatrixWorld(true);

  // Re-measure
  const fittedBox = new THREE.Box3().setFromObject(normalized);
  const fittedSize = new THREE.Vector3();
  const fittedCenter = new THREE.Vector3();
  fittedBox.getSize(fittedSize);
  fittedBox.getCenter(fittedCenter);

  // Reset transform for instancing
  normalized.position.set(0, 0, 0);
  normalized.scale.setScalar(1);
  normalized.rotation.y = 0;
  normalized.updateMatrixWorld(true);

  // Ensure cast/receive shadows
  normalized.traverse(node => {
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
      if (node.material) {
        if (Array.isArray(node.material)) {
          node.material.forEach(m => { m.side = THREE.FrontSide; });
        } else {
          node.material.side = THREE.FrontSide;
        }
      }
    }
  });

  return {
    root: normalized,
    scale,
    size: [fittedSize.x, fittedSize.y, fittedSize.z],
    offset: [-fittedCenter.x, -fittedBox.min.y, -fittedCenter.z],
    skinnedMesh,
    armature,
  };
}

/**
 * Instantiate a GLB pedestrian from the prototype.
 * Sets up AnimationMixer for walking animation.
 */
export function instantiateMan1Pedestrian(THREE, prototype, { x = 0, y = 0, z = 0, yawOffset = 0 } = {}) {
  if (!THREE || !prototype?.root) return null;

  const wrapper = new THREE.Group();
  wrapper.name = "man1-pedestrian";
  wrapper.position.set(x, y, z);

  const instance = prototype.root.clone(true);
  instance.scale.multiplyScalar(prototype.scale);
  instance.rotation.y = prototype.yaw + yawOffset;

  // Apply centering offset rotated by yawOffset
  const cos = Math.cos(yawOffset);
  const sin = Math.sin(yawOffset);
  instance.position.set(
    prototype.offset[0] * cos + prototype.offset[2] * sin,
    prototype.offset[1],
    -prototype.offset[0] * sin + prototype.offset[2] * cos
  );

  wrapper.add(instance);

  // Set up AnimationMixer for walking
  const mixer = new THREE.AnimationMixer(instance);
  
  // Add updateWalk method to userData
  const updateWalk = (strideSwing, moved, dt) => {
    if (mixer) mixer.update(dt);
    
    const bones = {};
    instance.traverse(node => {
      if (node.isBone) bones[node.name] = node;
    });
    
    if (!(moved > 1e-5)) {
      Object.values(bones).forEach(bone => bone.rotation.set(0, 0, 0));
      return;
    }
    
    const swing = strideSwing;
    const armSwing = -swing * 0.7;
    
    if (bones[WALK_BONES.leftThigh]) bones[WALK_BONES.leftThigh].rotation.x = swing;
    if (bones[WALK_BONES.rightThigh]) bones[WALK_BONES.rightThigh].rotation.x = -swing;
    if (bones[WALK_BONES.leftShin]) bones[WALK_BONES.leftShin].rotation.x = -swing * 0.5;
    if (bones[WALK_BONES.rightShin]) bones[WALK_BONES.rightShin].rotation.x = swing * 0.5;
    if (bones[WALK_BONES.leftFoot]) bones[WALK_BONES.leftFoot].rotation.x = -swing * 0.3;
    if (bones[WALK_BONES.rightFoot]) bones[WALK_BONES.rightFoot].rotation.x = swing * 0.3;
    if (bones[WALK_BONES.leftUpperArm]) bones[WALK_BONES.leftUpperArm].rotation.x = armSwing;
    if (bones[WALK_BONES.rightUpperArm]) bones[WALK_BONES.rightUpperArm].rotation.x = -armSwing;
    if (bones[WALK_BONES.leftLowerArm]) bones[WALK_BONES.leftLowerArm].rotation.x = -armSwing * 0.5;
    if (bones[WALK_BONES.rightLowerArm]) bones[WALK_BONES.rightLowerArm].rotation.x = armSwing * 0.5;
  };
  
  wrapper.userData.mixer = mixer;
  wrapper.userData.updateWalk = updateWalk;
  wrapper.userData.prototype = prototype;

  return wrapper;
}

/**
 * Create the async GLB pedestrian placer.
 * Loads man1.glb once, then provides instantiation for patrol walkers.
 */
export function createMan1PedestrianPlacer({
  THREE = null,
  assetLoader = null,
  enabled = true,
  deviceTier = undefined,
  maxConcurrentLoads = undefined,
} = {}) {
  let disposed = false;
  let prototypePromise = null;
  let prototype = null;
  const pendingWaiters = [];

  const resolvedTier = deviceTier === "mobile" || deviceTier === "desktop"
    ? deviceTier
    : detectDeviceTier();

  const scheduler = createAssetStreamScheduler({
    tier: resolvedTier,
    maxConcurrentLoads: maxConcurrentLoads || 1,
    maxActivationsPerStep: 1,
    frameCommitBudgetMs: 4,
    maxRetries: 1,
    loadResource(_url, { key, signal }) {
      if (disposed || signal?.aborted) return null;
      const rawPromise = Promise.resolve()
        .then(() => (disposed || signal?.aborted ? null : loadPrototype()))
        .catch(() => null);
      return rawPromise;
    },
    onCommitStage({ stage, resource }) {
      if (stage === STREAM_STAGES.LOD0 && resource !== null) {
        prototype = resource;
        for (const resolve of pendingWaiters) resolve(prototype);
        pendingWaiters.length = 0;
      }
    }
  });

  // Register the asset
  scheduler.registerAsset({
    id: MAN1_GLB_ID,
    assetClass: "character_rigged",
    residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
    priorityWeight: 1.8,
    lod0: {
      key: MAN1_GLB_ID,
      url: MAN1_GLB_ID,
      estimatedBytes: 268260, // Actual file size
      enterRadius: Infinity,
      exitRadius: Infinity
    }
  });

  async function loadPrototype() {
    if (!assetLoader) return null;
    try {
      const root = await assetLoader.loadOptionalGltf(MAN1_GLB_ID);
      if (disposed || !root) return null;
      const prepared = prepareMan1Prototype(THREE, root);
      if (!prepared) return null;
      return {
        resource: prepared,
        bytes: estimateObjectVramBytes(prepared.root) || 268260
      };
    } catch {
      return null;
    }
  }

  function getPrototype() {
    if (prototype) return Promise.resolve(prototype);
    if (prototypePromise) return prototypePromise;
    if (disposed || !enabled || !assetLoader || !THREE) return Promise.resolve(null);

    prototypePromise = (async () => {
      scheduler.update(DEFAULT_OBSERVER);
      const state = scheduler.getAssetState(MAN1_GLB_ID);
      if (state && state.committedStage === STREAM_STAGES.LOD0) {
        return prototype;
      }
      // Wait for load
      return new Promise(resolve => {
        pendingWaiters.push(resolve);
        scheduler.update(DEFAULT_OBSERVER);
        // Timeout fallback
        setTimeout(() => {
          const idx = pendingWaiters.indexOf(resolve);
          if (idx >= 0) {
            pendingWaiters.splice(idx, 1);
            resolve(null);
          }
        }, 5000);
      });
    })();
    return prototypePromise;
  }

  async function createPedestrian({ x = 0, y = 0, z = 0, yawOffset = 0 } = {}) {
    const proto = await getPrototype();
    if (disposed || !proto) return null;
    return instantiateMan1Pedestrian(THREE, proto, { x, y, z, yawOffset });
  }

  function dispose() {
    disposed = true;
    scheduler.disposeAll();
    prototype = null;
    prototypePromise = null;
    pendingWaiters.length = 0;
  }

  return {
    createPedestrian,
    getPrototype,
    dispose,
    isEnabled: () => Boolean(enabled) && !disposed && Boolean(assetLoader) && Boolean(THREE),
  };
}
