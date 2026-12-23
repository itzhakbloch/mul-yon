// GLB pedestrian (man1) integration for Brooklyn.
// Loads the optimized MakeHuman man1.glb via asset-loader and drives its
// skeleton with the embedded walk clip through THREE.AnimationMixer.
// Falls back to rest-pose-relative offsets only when the GLB has no clip.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createAssetStreamScheduler, RESIDENCY_POLICIES, STREAM_STAGES } from "./asset-stream-scheduler.js";
import { detectDeviceTier, estimateObjectVramBytes } from "./asset-budget.js";

export const MAN1_GLB_ID = "brooklyn-man1";
export const MAN1_TARGET_HEIGHT = 1.75;
export const WALK_REFERENCE_SPEED = 1.35;

const DEFAULT_OBSERVER = Object.freeze({ x: 0, z: 0 });
const WALK_CLIP_RE = /walk|stride|locomotion|stroll|run/i;

export function selectWalkClip(animations) {
  if (!Array.isArray(animations) || animations.length === 0) return null;
  for (const clip of animations) {
    if (clip && WALK_CLIP_RE.test(String(clip.name || ""))) return clip;
  }
  return animations[0] || null;
}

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
  rightLowerArm: "lowerarm01.R"
});

const SWING_ANGLES = Object.freeze({
  leftThigh: Math.PI / 6,
  rightThigh: -Math.PI / 6,
  leftShin: Math.PI / 12,
  rightShin: -Math.PI / 12,
  leftFoot: Math.PI / 18,
  rightFoot: -Math.PI / 18,
  leftUpperArm: Math.PI / 4,
  rightUpperArm: -Math.PI / 4,
  leftLowerArm: Math.PI / 8,
  rightLowerArm: -Math.PI / 8
});

function materialList(node) {
  if (!node || !node.material) return [];
  return Array.isArray(node.material) ? node.material : [node.material];
}

/**
 * Clone an Object3D subtree, rebinding cloned SkinnedMeshes to cloned bones.
 * Mirrors the official SkeletonUtils helper without importing three addons
 * (their bare "three" specifier is browser-import-map only).
 */
export function cloneSkinned(THREE, source) {
  if (!THREE || !source) return null;
  const clone = source.clone(true);
  const sourceBones = [];
  const cloneBones = new Map();
  source.traverse(node => { if (node.isBone) sourceBones.push(node); });
  clone.traverse(node => { if (node.isBone) cloneBones.set(node.name, node); });
  const sourceSkinned = [];
  const cloneSkinnedMeshes = [];
  source.traverse(node => { if (node.isSkinnedMesh) sourceSkinned.push(node); });
  clone.traverse(node => { if (node.isSkinnedMesh) cloneSkinnedMeshes.push(node); });
  sourceSkinned.forEach((sourceMesh, index) => {
    const target = cloneSkinnedMeshes[index];
    if (!target || !sourceMesh.skeleton) return;
    const bones = sourceMesh.skeleton.bones.map(bone => cloneBones.get(bone.name) || bone);
    target.skeleton = new THREE.Skeleton(bones, sourceMesh.skeleton.boneInverses);
    target.bindMatrix.copy(sourceMesh.bindMatrix);
    target.bindMatrixInverse.copy(sourceMesh.bindMatrixInverse);
  });
  return clone;
}

/**
 * Normalize a loaded glTF material's alpha flags from the alphaMode state
 * GLTFLoader already decoded (BLEND -> transparent, MASK -> alphaTest).
 */
export function configureGlbMaterialAlpha(THREE, material) {
  if (!THREE || !material || typeof material !== "object") return;
  const mode = material.transparent ? "BLEND" : material.alphaTest > 0 ? "MASK" : "OPAQUE";
  if (mode === "BLEND") {
    material.transparent = true;
    material.depthWrite = false;
    material.alphaTest = 0;
    material.side = THREE.DoubleSide;
  } else if (mode === "MASK") {
    material.transparent = false;
    material.depthWrite = true;
  } else {
    material.transparent = false;
    material.depthWrite = true;
    material.alphaTest = 0;
  }
  material.needsUpdate = true;
}

/**
 * Create the GLB pedestrian prototype from the loaded glTF root.
 * Returns a normalized prototype ready for instantiation.
 */
export function prepareMan1Prototype(THREE, root) {
  if (!THREE || !root) return null;

  const normalized = cloneSkinned(THREE, root);
  normalized.position.set(0, 0, 0);
  normalized.quaternion.identity();
  normalized.scale.setScalar(1);
  normalized.updateMatrixWorld(true);

  let skinnedMesh = null;
  normalized.traverse(node => {
    if (node.isSkinnedMesh && !skinnedMesh) skinnedMesh = node;
  });

  const box = new THREE.Box3().setFromObject(normalized);
  const size = new THREE.Vector3();
  box.getSize(size);

  const scale = size.y > 1e-6 ? MAN1_TARGET_HEIGHT / size.y : 1;
  normalized.scale.setScalar(scale);
  normalized.updateMatrixWorld(true);

  const fittedBox = new THREE.Box3().setFromObject(normalized);
  const fittedSize = new THREE.Vector3();
  const fittedCenter = new THREE.Vector3();
  fittedBox.getSize(fittedSize);
  fittedBox.getCenter(fittedCenter);

  normalized.position.set(0, 0, 0);
  normalized.quaternion.identity();
  normalized.scale.setScalar(1);
  normalized.updateMatrixWorld(true);

  normalized.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    // Skinned GLB meshes (the MakeHuman man1 character) cast a grounded
    // shadow but must not receive shadow-map self-shadowing: the directional
    // shadow bias smears dark diagonal acne streaks across face/neck/arms.
    node.receiveShadow = !node.isSkinnedMesh;
    if (node.isSkinnedMesh) node.frustumCulled = false;
    for (const material of materialList(node)) {
      configureGlbMaterialAlpha(THREE, material);
    }
  });

  return {
    root: normalized,
    scale,
    size: [fittedSize.x, fittedSize.y, fittedSize.z],
    offset: [-fittedCenter.x, -fittedBox.min.y, -fittedCenter.z],
    skinnedMesh,
    animations: Array.isArray(normalized.animations) ? normalized.animations.slice() : []
  };
}

function collectBones(root) {
  const bones = [];
  if (!root || typeof root.traverse !== "function") return bones;
  root.traverse(node => { if (node && node.isBone) bones.push(node); });
  return bones;
}

/**
 * Instantiate a GLB pedestrian from the prototype.
 * Clip mode: AnimationMixer only, no procedural bone overrides.
 * No-clip mode: relative offsets applied on the captured rest pose.
 */
export function instantiateMan1Pedestrian(THREE, prototype, { x = 0, y = 0, z = 0, yawOffset = 0 } = {}) {
  if (!THREE || !prototype?.root) return null;

  const wrapper = new THREE.Group();
  wrapper.name = "man1-pedestrian";
  wrapper.position.set(x, y, z);

  const instance = cloneSkinned(THREE, prototype.root);
  instance.scale.multiplyScalar(prototype.scale);
  instance.rotation.y = yawOffset;
  const cos = Math.cos(yawOffset);
  const sin = Math.sin(yawOffset);
  instance.position.set(
    prototype.offset[0] * cos + prototype.offset[2] * sin,
    prototype.offset[1],
    -prototype.offset[0] * sin + prototype.offset[2] * cos
  );
  wrapper.add(instance);

  const mixer = new THREE.AnimationMixer(instance);
  const clips = Array.isArray(prototype.animations) ? prototype.animations : [];
  const walkClip = selectWalkClip(clips);

  let walkAction = null;
  let fallback = null;
  if (walkClip) {
    walkAction = mixer.clipAction(walkClip);
    walkAction.play();
  } else {
    fallback = [];
    for (const bone of collectBones(instance)) {
      const key = Object.keys(WALK_BONES).find(name => WALK_BONES[name] === bone.name);
      if (!key) continue;
      fallback.push({
        bone,
        rest: bone.quaternion.clone(),
        axis: new THREE.Vector3(1, 0, 0),
        offset: new THREE.Quaternion(),
        angle: SWING_ANGLES[key]
      });
    }
  }

  const updateWalk = (strideSwing, moved, dt) => {
    if (walkAction) {
      if (moved > 1e-5 && dt > 1e-6) {
        const speed = Math.min(4, moved / dt);
        walkAction.timeScale = Math.min(1.8, Math.max(0.3, speed / WALK_REFERENCE_SPEED));
      } else {
        // Paused/resting walkers hold frame 0 of WalkCycle, the relaxed
        // standing base pose (arms down beside the torso), never a wide A-pose.
        walkAction.timeScale = 0;
        walkAction.time = 0;
      }
      mixer.update(dt);
      return;
    }
    if (!fallback) return;
    const swing = moved > 1e-5 ? strideSwing : 0;
    for (const entry of fallback) {
      entry.offset.setFromAxisAngle(entry.axis, entry.angle * swing);
      entry.bone.quaternion.copy(entry.rest).multiply(entry.offset);
    }
  };

  wrapper.userData.instance = instance;
  wrapper.userData.mixer = mixer;
  wrapper.userData.walkAction = walkAction;
  wrapper.userData.hasWalkClip = Boolean(walkClip);
  wrapper.userData.updateWalk = updateWalk;

  return wrapper;
}

/**
 * Dispose a pedestrian instance: stop its clip action, uncache the mixer
 * root, and detach the wrapper. Geometry/material/texture resources are shared
 * with the assetLoader cache root, so they are NOT disposed here.
 * Safe to call twice (idempotent).
 */
export function disposeMan1Pedestrian(THREE, pedestrian) {
  if (!pedestrian || !pedestrian.userData || pedestrian.userData.__man1Disposed) return;
  pedestrian.userData.__man1Disposed = true;
  const data = pedestrian.userData;
  if (data.walkAction && typeof data.walkAction.stop === "function") data.walkAction.stop();
  if (data.mixer && typeof data.mixer.uncacheRoot === "function" && data.instance) {
    data.mixer.uncacheRoot(data.instance);
  }
  if (typeof pedestrian.removeFromParent === "function") {
    pedestrian.removeFromParent();
  } else if (pedestrian.parent && typeof pedestrian.parent.remove === "function") {
    pedestrian.parent.remove(pedestrian);
  }
}

/**
 * Track actual per-frame displacement for a GLB pedestrian, independent of
 * patrol state fields (p.lastX/p.lastZ are reset inside actors.step).
 */
export function computeMan1Moved(pedestrian, person) {
  if (!pedestrian || !person) return 0;
  const data = pedestrian.userData || (pedestrian.userData = {});
  const x = Number.isFinite(person.currentX) ? person.currentX : 0;
  const z = Number.isFinite(person.currentZ) ? person.currentZ : 0;
  const prevX = Number.isFinite(data.prevX) ? data.prevX : x;
  const prevZ = Number.isFinite(data.prevZ) ? data.prevZ : z;
  data.prevX = x;
  data.prevZ = z;
  return Math.hypot(x - prevX, z - prevZ);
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
  maxConcurrentLoads = undefined
} = {}) {
  let disposed = false;
  let prototypePromise = null;
  let prototype = null;
  const pendingWaiters = new Set();

  function settleWaiters(value) {
    if (pendingWaiters.size === 0) return;
    const waiters = Array.from(pendingWaiters);
    pendingWaiters.clear();
    for (const waiter of waiters) waiter(value);
  }

  const resolvedTier = deviceTier === "mobile" || deviceTier === "desktop"
    ? deviceTier
    : detectDeviceTier();

  const scheduler = createAssetStreamScheduler({
    tier: resolvedTier,
    maxConcurrentLoads: maxConcurrentLoads || 1,
    maxActivationsPerStep: 1,
    frameCommitBudgetMs: 4,
    maxRetries: 1,
    loadResource(_url, { signal }) {
      if (disposed || signal?.aborted) return null;
      const loadPromise = Promise.resolve()
        .then(() => (disposed || signal?.aborted ? null : loadPrototype()))
        .catch(() => null);
      // When the load settles, tick the scheduler so the ready entry is
      // committed (and failed/null loads settle waiters promptly).
      loadPromise.then(() => {
        if (disposed) return;
        queueMicrotask(() => {
          if (disposed) return;
          scheduler.update(DEFAULT_OBSERVER);
          if (!prototype) {
            const state = scheduler.getAssetState(MAN1_GLB_ID);
            if (!state || state.failures.some(f => f.givenUp)) settleWaiters(null);
          }
        });
      });
      return loadPromise;
    },
    onCommitStage({ stage, resource }) {
      if (stage === STREAM_STAGES.LOD0 && resource !== null) {
        prototype = resource;
        settleWaiters(prototype);
      }
    }
  });

  scheduler.registerAsset({
    id: MAN1_GLB_ID,
    assetClass: "character_facial",
    residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
    priorityWeight: 1.8,
    lod0: {
      key: MAN1_GLB_ID,
      url: MAN1_GLB_ID,
      estimatedBytes: 993104,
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
        bytes: estimateObjectVramBytes(prepared.root) || 993104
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
      return new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          pendingWaiters.delete(finish);
          resolve(value);
        };
        const timer = setTimeout(() => finish(null), 5000);
        pendingWaiters.add(finish);
        // First update starts the async load; second commits a cached ready entry.
        scheduler.update(DEFAULT_OBSERVER);
        scheduler.update(DEFAULT_OBSERVER);
      });
    })();
    return prototypePromise;
  }

  async function createPedestrian({ x = 0, y = 0, z = 0, yawOffset = 0 } = {}) {
    const prepared = await getPrototype();
    if (disposed || !prepared) return null;
    return instantiateMan1Pedestrian(THREE, prepared, { x, y, z, yawOffset });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scheduler.disposeAll();
    // Loaded geometry/materials/textures belong to assetLoader's cache; only
    // resolve pending waiters and drop references here.
    settleWaiters(null);
    prototype = null;
    prototypePromise = null;
  }

  return {
    createPedestrian,
    getPrototype,
    dispose,
    isEnabled: () => Boolean(enabled) && !disposed && Boolean(assetLoader) && Boolean(THREE)
  };
}
