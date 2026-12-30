// Shared Brooklyn character animation library loader and rest-pose retargeter.
// Loads public/worlds/packages/brooklyn-1984/assets/models/characters/animations.glb ONCE per scene via
// asset-loader and caches canonical AnimationClips for reuse across every
// rigged Brooklyn character (and all future NPCs).
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_ANIMATION_LIBRARY_ID = "brooklyn-animations";

export const BROOKLYN_ANIMATION_CLIPS = Object.freeze([
  "walk_neutral",
  "standing_idle",
  "walk_female",
  "walk_strut",
  "walk_sad",
  "walk_fear",
  "bored",
  "laughing",
  "sitting",
  "sitting_2",
  "stand_to_sit",
  "stand_up",
  "stand_up_from_floor",
  "sleep_to_stand_up",
  "hip_hop_dancing",
  "wheelbarrow_dump",
  "turn_right",
  "turn_left",
  "turn_right_soft",
  "turn_left_soft",
  "smoking_intro",
  "smoking_loop",
  "drinking",
  "walk_old_man",
  "walk_briefcase",
  "weight_shift",
  "relieved_sigh",
  "head_nod_yes",
  "shaking_head_no",
  "look_away_gesture",
  "acknowledging",
  "thoughtful_head_shake",
  "happy_hand_gesture",
  "dismissing_gesture",
  "annoyed_head_shake",
  "piano_playing",
  "laying_sleeping",
  "sleeping_idle"
]);

function normalizeBoneName(name) {
  return String(name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function splitTrackName(trackName) {
  const raw = String(trackName || "");
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return { nodeName: raw, property: "" };
  return {
    nodeName: raw.slice(0, dot),
    property: raw.slice(dot + 1)
  };
}

function findSkeletonRoot(root) {
  if (!root || typeof root.traverse !== "function") return null;
  let found = null;
  root.traverse(node => {
    if (found) return;
    if (normalizeBoneName(node.name) === "root") found = node;
  });
  return found;
}

function computeUniformScale(node, stopAt) {
  let sx = 1;
  let cur = node;
  while (cur && cur !== stopAt) {
    if (cur.scale && Number.isFinite(cur.scale.y)) sx *= cur.scale.y;
    cur = cur.parent || null;
  }
  return Math.abs(sx) > 1e-6 ? Math.abs(sx) : 1;
}

/**
 * Extract rest-pose bone quaternions (in armature space), local positions,
 * and armature uniform scale for basis-change retargeting between MakeHuman
 * character rigs (for example 137-bone MPFB/MakeHuman rigs vs 163-bone rigs).
 */
export function extractSkeletonRestPose(root) {
  const bones = new Map();
  if (!root || typeof root.traverse !== "function") {
    return { armatureScale: 1, rootKey: null, bones };
  }
  const skelRoot = findSkeletonRoot(root);
  const armatureNode = skelRoot?.parent || root;
  const armatureScale = computeUniformScale(armatureNode, null);

  function visit(node, parentKey, parentArmQuat) {
    if (!node) return;
    const key = normalizeBoneName(node.name);
    const localQuat = node.quaternion
      ? node.quaternion.clone()
      : { x: 0, y: 0, z: 0, w: 1 };
    const armQuat = parentArmQuat
      ? parentArmQuat.clone().multiply(localQuat)
      : localQuat.clone();
    const localPos = node.position ? node.position.clone() : null;

    if (key && !bones.has(key)) {
      bones.set(key, {
        key,
        name: node.name,
        parentKey,
        localQuat,
        armQuat,
        localPos
      });
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) visit(child, key || parentKey, armQuat);
    }
  }

  const startNode = skelRoot || root;
  visit(startNode, null, null);
  return {
    armatureScale,
    rootKey: skelRoot ? normalizeBoneName(skelRoot.name) : null,
    bones
  };
}

/**
 * Retarget an AnimationClip from sourceRest onto targetRest using exact
 * basis-change quaternion compensation:
 *   q_target(t) = (R_tgt_parent^-1 * R_src_parent) * q_src(t) * (R_src_bone^-1 * R_tgt_bone)
 * Keeps root position deltas scaled cleanly to meters; drops non-root
 * position/scale tracks so character proportions never distort.
 */
export function retargetClipToSkeleton(THREE, clip, sourceRest, targetRest) {
  if (!THREE || !clip) return null;
  if (!sourceRest?.bones?.size || !targetRest?.bones?.size) {
    return clip.clone ? clip.clone() : clip;
  }

  const outTracks = [];
  const scaleRatio = (Number.isFinite(sourceRest.armatureScale) && Number.isFinite(targetRest.armatureScale) && targetRest.armatureScale > 1e-6)
    ? sourceRest.armatureScale / targetRest.armatureScale
    : 1;

  const qLeft = new THREE.Quaternion();
  const qRight = new THREE.Quaternion();
  const qCur = new THREE.Quaternion();
  const qPrev = new THREE.Quaternion();

  for (const track of clip.tracks || []) {
    const { nodeName, property } = splitTrackName(track.name);
    const key = normalizeBoneName(nodeName);
    const tgtBone = targetRest.bones.get(key);
    if (!tgtBone) continue;
    const srcBone = sourceRest.bones.get(key);

    if (property === "quaternion") {
      if (!srcBone) continue;
      const srcParent = srcBone.parentKey ? sourceRest.bones.get(srcBone.parentKey) : null;
      const tgtParent = tgtBone.parentKey ? targetRest.bones.get(tgtBone.parentKey) : null;

      if (srcParent && tgtParent) {
        qLeft.copy(tgtParent.armQuat).invert().multiply(srcParent.armQuat);
      } else if (srcParent) {
        qLeft.copy(srcParent.armQuat);
      } else if (tgtParent) {
        qLeft.copy(tgtParent.armQuat).invert();
      } else {
        qLeft.identity();
      }
      qRight.copy(srcBone.armQuat).invert().multiply(tgtBone.armQuat);

      const srcVals = track.values;
      const count = Math.floor(srcVals.length / 4);
      const dstVals = new Float32Array(count * 4);
      let hasPrev = false;

      for (let i = 0; i < count; i += 1) {
        const o = i * 4;
        qCur.set(srcVals[o], srcVals[o + 1], srcVals[o + 2], srcVals[o + 3]);
        qCur.premultiply(qLeft).multiply(qRight).normalize();
        if (hasPrev && qCur.dot(qPrev) < 0) {
          qCur.set(-qCur.x, -qCur.y, -qCur.z, -qCur.w);
        }
        qPrev.copy(qCur);
        hasPrev = true;
        dstVals[o] = qCur.x;
        dstVals[o + 1] = qCur.y;
        dstVals[o + 2] = qCur.z;
        dstVals[o + 3] = qCur.w;
      }

      outTracks.push(new THREE.QuaternionKeyframeTrack(
        `${tgtBone.name}.quaternion`,
        track.times.slice(),
        dstVals,
        track.getInterpolation ? track.getInterpolation() : THREE.InterpolateLinear
      ));
    } else if (property === "position" && key === targetRest.rootKey) {
      if (!srcBone?.localPos || !tgtBone?.localPos) continue;
      const srcVals = track.values;
      const count = Math.floor(srcVals.length / 3);
      const dstVals = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) {
        const o = i * 3;
        dstVals[o] = tgtBone.localPos.x + (srcVals[o] - srcBone.localPos.x) * scaleRatio;
        dstVals[o + 1] = tgtBone.localPos.y + (srcVals[o + 1] - srcBone.localPos.y) * scaleRatio;
        dstVals[o + 2] = tgtBone.localPos.z + (srcVals[o + 2] - srcBone.localPos.z) * scaleRatio;
      }
      outTracks.push(new THREE.VectorKeyframeTrack(
        `${tgtBone.name}.position`,
        track.times.slice(),
        dstVals,
        track.getInterpolation ? track.getInterpolation() : THREE.InterpolateLinear
      ));
    }
    // Non-root position and all scale tracks are intentionally dropped.
  }

  return new THREE.AnimationClip(clip.name, clip.duration, outTracks);
}

class LazyRetargetedClipMap extends Map {
  constructor(sourceMap, resolveClip) {
    super();
    this._source = sourceMap;
    this._resolve = resolveClip;
  }

  get size() {
    return this._source.size;
  }

  has(name) {
    return this._source.has(String(name || ""));
  }

  get(name) {
    const key = String(name || "");
    if (!this._source.has(key)) return undefined;
    const clip = this._resolve(key);
    return clip === null ? undefined : clip;
  }

  keys() {
    return this._source.keys();
  }

  *values() {
    for (const key of this._source.keys()) {
      const clip = this._resolve(key);
      if (clip !== null && clip !== undefined) yield clip;
    }
  }

  *entries() {
    for (const key of this._source.keys()) {
      const clip = this._resolve(key);
      if (clip !== null && clip !== undefined) yield [key, clip];
    }
  }

  [Symbol.iterator]() {
    return this.entries();
  }

  forEach(callback, thisArg) {
    for (const [key, clip] of this.entries()) {
      callback.call(thisArg, clip, key, this);
    }
  }
}

/**
 * Create a per-scene shared Brooklyn animation library that loads
 * animations.glb once and exposes retargeted clips by canonical name.
 */
export function createBrooklynAnimationLibrary({
  THREE,
  assetLoader = null,
  assetId = BROOKLYN_ANIMATION_LIBRARY_ID,
  retargetFn = retargetClipToSkeleton
} = {}) {
  let loadPromise = null;
  let loaded = false;
  let disposed = false;
  let sourceRest = null;
  let retargetCalls = 0;
  let cacheHits = 0;
  let loadFailures = 0;
  let loadRetryAfterMs = 0;
  const clipsByName = new Map();
  let retargetCache = new WeakMap();

  function ingestRoot(root) {
    if (!root) return false;
    sourceRest = extractSkeletonRestPose(root);
    const animations = Array.isArray(root.animations) ? root.animations : [];
    for (const clip of animations) {
      if (!clip || typeof clip.name !== "string" || !clip.name) continue;
      clipsByName.set(clip.name, clip);
    }
    loaded = clipsByName.size > 0;
    return loaded;
  }

  function load() {
    if (loaded) return Promise.resolve(true);
    if (disposed || !assetLoader || !THREE) return Promise.resolve(false);
    if (loadPromise) return loadPromise;
    if (loadFailures > 0 && Date.now() < loadRetryAfterMs) return Promise.resolve(false);

    loadPromise = Promise.resolve()
      .then(() => assetLoader.loadOptionalGltf(assetId))
      .then(root => {
        if (disposed || !root) return false;
        return ingestRoot(root);
      })
      .catch(() => false)
      .then((ok) => {
        if (ok) {
          loadFailures = 0;
          loadRetryAfterMs = 0;
          return true;
        }
        // Clear failed latch so transient errors can recover; bounded by backoff.
        loadPromise = null;
        loaded = false;
        if (!disposed) {
          loadFailures += 1;
          const backoffMs = Math.min(30000, 1000 * (2 ** Math.min(loadFailures - 1, 4)));
          loadRetryAfterMs = Date.now() + backoffMs;
        }
        return false;
      });
    return loadPromise;
  }

  function getClip(name) {
    return clipsByName.get(String(name || "")) || null;
  }

  function listClipNames() {
    return [...clipsByName.keys()];
  }

  function getClipForTarget(name, targetRest) {
    const baseClip = getClip(name);
    if (!baseClip) return null;
    if (!targetRest || !sourceRest) return baseClip;
    let map = retargetCache.get(targetRest);
    if (!map) {
      map = new Map();
      retargetCache.set(targetRest, map);
    }
    if (map.has(baseClip.name)) {
      cacheHits += 1;
      return map.get(baseClip.name);
    }
    retargetCalls += 1;
    const retargeted = retargetFn(THREE, baseClip, sourceRest, targetRest);
    map.set(baseClip.name, retargeted);
    return retargeted;
  }

  function getAllClipsForTarget(targetRest) {
    return new LazyRetargetedClipMap(clipsByName, name => getClipForTarget(name, targetRest));
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    loaded = false;
    loadPromise = null;
    loadFailures = 0;
    loadRetryAfterMs = 0;
    sourceRest = null;
    clipsByName.clear();
    retargetCache = new WeakMap();
  }

  return {
    assetId,
    load,
    ingestRoot,
    isLoaded: () => loaded && !disposed,
    getClip,
    getClipForTarget,
    getAllClipsForTarget,
    listClipNames,
    getRetargetStats: () => ({ totalClips: clipsByName.size, retargetCalls, cacheHits }),
    dispose
  };
}
