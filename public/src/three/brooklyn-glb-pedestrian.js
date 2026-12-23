// GLB pedestrian/character integration for Brooklyn.
// Loads optimized MakeHuman GLBs via asset-loader and drives skeletons with
// embedded walk clips through THREE.AnimationMixer when available.
// Static characters (no joints / no clip) are grounded and posed without
// broken walk animation calls.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createAssetStreamScheduler, RESIDENCY_POLICIES, STREAM_STAGES } from "./asset-stream-scheduler.js";
import { detectDeviceTier, estimateObjectVramBytes } from "./asset-budget.js";
import { extractSkeletonRestPose } from "./brooklyn-animation-library.js";

export const MAN1_GLB_ID = "brooklyn-man1";
export const MAN1_TARGET_HEIGHT = 1.75;
export const WALK_REFERENCE_SPEED = 1.35;
export const DEFAULT_NATURAL_STRIDE_SPEED = 0.74;
export const GROUNDING_PROFILE_SAMPLES = 24;
export const BROOKLYN_GLB_PEDESTRIAN_IDS = Object.freeze([
  "patrol-walker-1",
  "patrol-walker-2",
  "patrol-walker-3"
]);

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

// Three's GLTFLoader sanitizes node names ("upperleg01.L" -> "upperleg01L"),
// so compare bones with punctuation and case stripped.
export function normalizeBoneName(name) {
  return String(name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function materialList(node) {
  if (!node || !node.material) return [];
  return Array.isArray(node.material) ? node.material : [node.material];
}

export function cloneSkinned(THREE, source) {
  if (!THREE || !source) return null;
  const clone = source.clone(true);
  // Pair bones by traversal order (hierarchy is preserved by clone) instead of
  // by name: MakeHuman rigs can contain duplicate bone names, and a name map
  // built from the source would leave every instance bound to the shared
  // prototype skeleton at the origin (frozen A-pose, all pedestrians stacked).
  const sourceBones = [];
  source.traverse(node => { if (node.isBone) sourceBones.push(node); });
  const cloneBones = [];
  clone.traverse(node => { if (node.isBone) cloneBones.push(node); });
  const boneMap = new Map();
  sourceBones.forEach((bone, index) => { boneMap.set(bone, cloneBones[index] || bone); });
  // Skeletons can outlive the object they were cloned from (asset-loader
  // returns a plain Object3D.clone, whose SkinnedMeshes still point at the
  // cached root's bones). Resolve those by name against the clone's own bones.
  const cloneBonesByName = new Map();
  for (const bone of cloneBones) {
    const list = cloneBonesByName.get(bone.name);
    if (list) list.push(bone); else cloneBonesByName.set(bone.name, [bone]);
  }
  const usedByName = new Map();
  const resolvedBones = new Map();
  function resolveBone(bone) {
    if (resolvedBones.has(bone)) return resolvedBones.get(bone);
    const direct = boneMap.get(bone);
    let resolved = direct;
    if (!resolved) {
      const list = cloneBonesByName.get(bone.name);
      if (list && list.length > 0) {
        const used = usedByName.get(bone.name) || 0;
        usedByName.set(bone.name, used + 1);
        resolved = list[Math.min(used, list.length - 1)];
      }
    }
    resolved = resolved || bone;
    resolvedBones.set(bone, resolved);
    return resolved;
  }
  const sourceSkinned = [];
  const cloneSkinnedMeshes = [];
  source.traverse(node => { if (node.isSkinnedMesh) sourceSkinned.push(node); });
  clone.traverse(node => { if (node.isSkinnedMesh) cloneSkinnedMeshes.push(node); });
  sourceSkinned.forEach((sourceMesh, index) => {
    const target = cloneSkinnedMeshes[index];
    if (!target || !sourceMesh.skeleton) return;
    const bones = sourceMesh.skeleton.bones.map(resolveBone);
    target.skeleton = new THREE.Skeleton(bones, sourceMesh.skeleton.boneInverses);
    target.bindMatrix.copy(sourceMesh.bindMatrix);
    target.bindMatrixInverse.copy(sourceMesh.bindMatrixInverse);
  });
  return clone;
}

const ALPHA_CUTOUT_NAME_RE = /hair|afro|braid|mhair|brow|lash|eyelash|eyebrow/i;
// MakeHuman eye meshes are named "high-poly"/"low-poly" (or "eye"/"cornea").
// They combine an opaque sclera/iris shell with an outer cornea shell whose
// texels are fully transparent, so they must stay MASK: forcing them OPAQUE
// turns the cornea into a solid shell that hides the iris and pupil.
const EYE_MATERIAL_NAME_RE = /(?:^|[._-])(?:eye|cornea|sclera|iris|pupil)(?:$|[._-])|^(?:high|low)-poly$/i;
const FORCE_OPAQUE_NAME_RE = /body|skin|suit|cloth|shoe|boot|muscle|teeth|tongue|man\d|female|casual|elegant|dress|shirt|pants/i;

/**
 * MakeHuman FBX materials arrive metallic with a non-physical specular boost
 * (metalness 1, KHR_materials_specular color [2,2,2]), which makes skin, hair,
 * and eyes look chrome-faceted. Characters are dielectric: clamp to a normal
 * PBR surface.
 */
export function normalizeGlbMaterialPbr(material) {
  if (!material || typeof material !== "object") return material;
  if ("metalness" in material) material.metalness = 0;
  if ("flatShading" in material) material.flatShading = false;
  if (material.specularColor && typeof material.specularColor.setRGB === "function") {
    material.specularColor.setRGB(1, 1, 1);
  }
  if ("specularIntensity" in material) {
    material.specularIntensity = Math.min(material.specularIntensity ?? 1, 1);
  }
  return material;
}

export function configureGlbMaterialAlpha(THREE, material) {
  if (!THREE || !material || typeof material !== "object") return;
  const name = String(material.name || "");
  const isCutout = ALPHA_CUTOUT_NAME_RE.test(name);
  const isEye = !isCutout && EYE_MATERIAL_NAME_RE.test(name);
  const forceOpaque = !isCutout && !isEye && FORCE_OPAQUE_NAME_RE.test(name);
  const hasAlphaTexture = Boolean(material.alphaMap);
  const wasBlend = Boolean(material.transparent) && (material.alphaTest ?? 0) === 0;

  if (isCutout) {
    // Hair/brows/lashes: alpha cutout (MASK) keeps depthWrite so road decals
    // and other transparent surfaces cannot render over the character.
    material.transparent = false;
    material.alphaTest = material.alphaTest > 0 ? material.alphaTest : 0.45;
    material.depthWrite = true;
    material.side = THREE.DoubleSide;
  } else if (isEye) {
    // Cornea texels are alpha 0: MASK removes the outer shell while the
    // sclera/iris stays solid with depthWrite, so the iris is not occluded.
    material.transparent = false;
    material.alphaTest = Math.max(material.alphaTest ?? 0, 0.5);
    material.depthWrite = true;
    material.side = THREE.FrontSide;
  } else if (forceOpaque || (wasBlend && !hasAlphaTexture)) {
    // Solid skin/cloth/shoes accidentally exported as BLEND: force OPAQUE.
    material.transparent = false;
    material.depthWrite = true;
    material.alphaTest = 0;
    material.side = THREE.FrontSide;
  } else if (wasBlend && hasAlphaTexture) {
    // Unknown textured BLEND: prefer MASK over BLEND to avoid depth-sort artifacts.
    material.transparent = false;
    material.alphaTest = material.alphaTest > 0 ? material.alphaTest : 0.5;
    material.depthWrite = true;
    material.side = THREE.FrontSide;
  } else if (material.alphaTest > 0) {
    // Already MASK.
    material.transparent = false;
    material.depthWrite = true;
  } else {
    // OPAQUE.
    material.transparent = false;
    material.depthWrite = true;
    material.alphaTest = 0;
  }
  normalizeGlbMaterialPbr(material);
  material.needsUpdate = true;
}

function countJoints(root) {
  let joints = 0;
  root?.traverse?.(node => { if (node?.isBone) joints += 1; });
  return joints;
}

export function sampleGroundingOffset(profile, phase01) {
  if (!Array.isArray(profile) && !(profile instanceof Float32Array)) return 0;
  const len = profile.length;
  if (len === 0) return 0;
  const raw = Number.isFinite(phase01) ? phase01 : 0;
  const u = ((raw % 1) + 1) % 1;
  const f = u * len;
  const i0 = Math.floor(f) % len;
  const i1 = (i0 + 1) % len;
  const frac = f - Math.floor(f);
  return profile[i0] + (profile[i1] - profile[i0]) * frac;
}

function analyzeClipMetrics(THREE, normalized, scale, baseOffsetY, clip, sampleCount = GROUNDING_PROFILE_SAMPLES) {
  if (!clip || !(clip.duration > 0)) {
    return {
      groundingProfile: null,
      strideDisplacement: null,
      naturalStrideSpeed: DEFAULT_NATURAL_STRIDE_SPEED
    };
  }

  const probe = cloneSkinned(THREE, normalized);
  if (!probe) {
    return {
      groundingProfile: null,
      strideDisplacement: null,
      naturalStrideSpeed: DEFAULT_NATURAL_STRIDE_SPEED
    };
  }
  probe.position.set(0, baseOffsetY, 0);
  probe.quaternion.identity();
  probe.scale.setScalar(scale);
  probe.updateMatrixWorld(true);

  const allSkinned = [];
  const shoeSkinned = [];
  let leftFoot = null;
  let rightFoot = null;
  let leftLower = null;
  let rightLower = null;
  probe.traverse(node => {
    if (node.isSkinnedMesh && node.geometry?.attributes?.position && typeof node.applyBoneTransform === "function") {
      allSkinned.push(node);
      if (/shoe|boot/i.test(node.name || "")) shoeSkinned.push(node);
    }
    if (node.isBone) {
      const key = normalizeBoneName(node.name);
      if (key === "footl") leftFoot = node;
      else if (key === "footr") rightFoot = node;
      else if (key === "lowerleg01l") leftLower = node;
      else if (key === "lowerleg01r") rightLower = node;
    }
  });
  const targetMeshes = shoeSkinned.length > 0 ? shoeSkinned : allSkinned;
  const footL = leftFoot || leftLower;
  const footR = rightFoot || rightLower;

  const mixer = new THREE.AnimationMixer(probe);
  const action = mixer.clipAction(clip);
  action.play();
  action.paused = false;
  action.timeScale = 1;

  const groundingProfile = new Float32Array(sampleCount);
  const dur = clip.duration;
  const v = new THREE.Vector3();
  const footPos = new THREE.Vector3();
  let minLZ = Infinity;
  let maxLZ = -Infinity;
  let minRZ = Infinity;
  let maxRZ = -Infinity;

  for (let k = 0; k < sampleCount; k += 1) {
    action.time = (k / sampleCount) * dur;
    mixer.update(0);
    probe.updateMatrixWorld(true);

    let frameMinY = Infinity;
    for (const mesh of targetMeshes) {
      mesh.skeleton?.update?.();
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        v.fromBufferAttribute(pos, i);
        mesh.applyBoneTransform(i, v);
        v.applyMatrix4(mesh.matrixWorld);
        if (v.y < frameMinY) frameMinY = v.y;
      }
    }
    groundingProfile[k] = Number.isFinite(frameMinY) ? -frameMinY : 0;

    if (footL) {
      footL.getWorldPosition(footPos);
      if (footPos.z < minLZ) minLZ = footPos.z;
      if (footPos.z > maxLZ) maxLZ = footPos.z;
    }
    if (footR) {
      footR.getWorldPosition(footPos);
      if (footPos.z < minRZ) minRZ = footPos.z;
      if (footPos.z > maxRZ) maxRZ = footPos.z;
    }
  }

  action.stop();
  mixer.uncacheRoot(probe);

  const lSpan = Number.isFinite(minLZ) && Number.isFinite(maxLZ) ? maxLZ - minLZ : 0;
  const rSpan = Number.isFinite(minRZ) && Number.isFinite(maxRZ) ? maxRZ - minRZ : 0;
  const validSpans = [];
  if (lSpan > 0.05) validSpans.push(lSpan);
  if (rSpan > 0.05) validSpans.push(rSpan);
  const stepSpan = validSpans.length > 0
    ? validSpans.reduce((sum, s) => sum + s, 0) / validSpans.length
    : 0;
  const strideDisplacement = stepSpan > 0 ? stepSpan * 2 : null;
  const naturalStrideSpeed = strideDisplacement && strideDisplacement > 1e-4
    ? strideDisplacement / dur
    : DEFAULT_NATURAL_STRIDE_SPEED;

  return {
    groundingProfile,
    strideDisplacement,
    naturalStrideSpeed
  };
}

export function prepareGlbPrototype(THREE, root, {
  targetHeight = MAN1_TARGET_HEIGHT,
  animationLibrary = null,
  defaultClip = null
} = {}) {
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

  const scale = size.y > 1e-6 ? targetHeight / size.y : 1;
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
    node.receiveShadow = !node.isSkinnedMesh;
    if (node.isSkinnedMesh) node.frustumCulled = false;
    for (const material of materialList(node)) {
      configureGlbMaterialAlpha(THREE, material);
    }
  });

  const animations = Array.isArray(normalized.animations) ? normalized.animations.slice() : [];
  const baseOffsetY = -fittedBox.min.y;
  const jointCount = countJoints(normalized);

  let clipsByName = new Map();
  let restPose = null;
  if (jointCount > 0 && animationLibrary && typeof animationLibrary.isLoaded === "function" && animationLibrary.isLoaded()) {
    restPose = extractSkeletonRestPose(normalized);
    if (restPose?.bones?.size > 0 && typeof animationLibrary.getAllClipsForTarget === "function") {
      clipsByName = animationLibrary.getAllClipsForTarget(restPose);
    }
  }

  const walkClip = clipsByName.get("walk_neutral") || selectWalkClip(animations);
  const idleClip = clipsByName.get("standing_idle") || null;
  const walkMetrics = analyzeClipMetrics(THREE, normalized, scale, baseOffsetY, walkClip, GROUNDING_PROFILE_SAMPLES);
  const idleMetrics = idleClip
    ? analyzeClipMetrics(THREE, normalized, scale, baseOffsetY, idleClip, 12)
    : null;

  return {
    root: normalized,
    scale,
    size: [fittedSize.x, fittedSize.y, fittedSize.z],
    offset: [-fittedCenter.x, baseOffsetY, -fittedCenter.z],
    skinnedMesh,
    jointCount,
    animations,
    clipsByName,
    restPose,
    defaultClip: defaultClip || (clipsByName.has("walk_neutral") ? "walk_neutral" : null),
    groundingProfile: walkMetrics.groundingProfile,
    idleGroundingProfile: idleMetrics ? idleMetrics.groundingProfile : null,
    strideDisplacement: walkMetrics.strideDisplacement,
    naturalStrideSpeed: walkMetrics.naturalStrideSpeed
  };
}

export function prepareMan1Prototype(THREE, root) {
  return prepareGlbPrototype(THREE, root, { targetHeight: MAN1_TARGET_HEIGHT });
}

function collectBones(root) {
  const bones = [];
  if (!root || typeof root.traverse !== "function") return bones;
  root.traverse(node => { if (node && node.isBone) bones.push(node); });
  return bones;
}

export function instantiateGlbPedestrian(THREE, prototype, {
  x = 0,
  y = 0,
  z = 0,
  yawOffset = 0,
  name = "glb-pedestrian",
  defaultClip = null,
  contactShadowMaterial = null,
  contactShadowGeometry = null
} = {}) {
  if (!THREE || !prototype?.root) return null;

  const wrapper = new THREE.Group();
  wrapper.name = name;
  wrapper.position.set(x, y, z);

  const instance = cloneSkinned(THREE, prototype.root);
  instance.scale.multiplyScalar(prototype.scale);
  instance.rotation.y = yawOffset;
  const cos = Math.cos(yawOffset);
  const sin = Math.sin(yawOffset);
  const baseInstanceY = prototype.offset[1];
  const groundingProfile = prototype.groundingProfile || null;
  const idleGroundingProfile = prototype.idleGroundingProfile || null;
  const clipsByName = prototype.clipsByName instanceof Map ? prototype.clipsByName : new Map();
  const resolvedDefaultClip = defaultClip || prototype.defaultClip || null;
  const initialProfile = (resolvedDefaultClip === "standing_idle" && idleGroundingProfile)
    ? idleGroundingProfile
    : groundingProfile;
  instance.position.set(
    prototype.offset[0] * cos + prototype.offset[2] * sin,
    baseInstanceY + sampleGroundingOffset(initialProfile, 0),
    -prototype.offset[0] * sin + prototype.offset[2] * cos
  );
  wrapper.add(instance);

  let contactShadow = null;
  if (contactShadowMaterial && contactShadowGeometry) {
    contactShadow = new THREE.Mesh(contactShadowGeometry, contactShadowMaterial);
    contactShadow.name = "glb-contact-shadow";
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.005, 0);
    contactShadow.scale.set(0.76, 0.56, 1);
    wrapper.add(contactShadow);
  }

  const mixer = new THREE.AnimationMixer(instance);
  const actionsByName = new Map();
  let activeClipName = null;
  let activeAction = null;

  function getOrCreateAction(clipName) {
    if (actionsByName.has(clipName)) return actionsByName.get(clipName);
    const clip = clipsByName.get(clipName);
    if (!clip) return null;
    const action = mixer.clipAction(clip);
    actionsByName.set(clipName, action);
    return action;
  }

  function playClip(clipName, { loop = true, fadeSeconds = 0.2, timeScale = 1 } = {}) {
    const next = getOrCreateAction(clipName);
    if (!next) return false;
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.timeScale = timeScale;
    next.paused = false;

    if (activeAction && activeAction !== next) {
      next.reset();
      next.play();
      if (fadeSeconds > 0 && typeof activeAction.crossFadeTo === "function") {
        activeAction.crossFadeTo(next, fadeSeconds, false);
      } else {
        activeAction.stop();
      }
    } else if (!activeAction) {
      next.reset();
      next.play();
    }
    activeAction = next;
    activeClipName = clipName;
    if (clipName === "walk_neutral") userData.walkAction = next;
    return true;
  }

  const clips = Array.isArray(prototype.animations) ? prototype.animations : [];
  const walkClip = clipsByName.get("walk_neutral") || selectWalkClip(clips);
  const clipDuration = walkClip && walkClip.duration > 1e-6 ? walkClip.duration : 0;
  const idleClip = clipsByName.get("standing_idle") || null;
  const idleDuration = idleClip && idleClip.duration > 1e-6 ? idleClip.duration : 0;
  const naturalStrideSpeed = Number.isFinite(prototype.naturalStrideSpeed) && prototype.naturalStrideSpeed > 1e-4
    ? prototype.naturalStrideSpeed
    : DEFAULT_NATURAL_STRIDE_SPEED;

  let walkAction = null;
  let fallback = null;
  if (clipsByName.size > 0 && resolvedDefaultClip && clipsByName.has(resolvedDefaultClip)) {
    const started = getOrCreateAction(resolvedDefaultClip);
    if (started) {
      started.setLoop(THREE.LoopRepeat, Infinity);
      started.play();
      activeAction = started;
      activeClipName = resolvedDefaultClip;
      if (resolvedDefaultClip === "walk_neutral") walkAction = started;
      else if (clipsByName.has("walk_neutral")) walkAction = getOrCreateAction("walk_neutral");
      mixer.update(0);
    }
  } else if (walkClip) {
    walkAction = mixer.clipAction(walkClip);
    walkAction.play();
    activeAction = walkAction;
    activeClipName = walkClip.name || "walk";
  } else {
    fallback = [];
    const walkBoneKeys = new Map(
      Object.keys(WALK_BONES).map(key => [normalizeBoneName(WALK_BONES[key]), key])
    );
    for (const bone of collectBones(instance)) {
      const key = walkBoneKeys.get(normalizeBoneName(bone.name));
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

  const hasWalkControls = Boolean(walkAction) || (Array.isArray(fallback) && fallback.length > 0);
  const userData = {
    mixer,
    walkAction,
    actionsByName,
    clipsByName,
    fallback,
    instance,
    contactShadow,
    hasContactShadow: Boolean(contactShadow),
    baseInstanceY,
    groundingProfile,
    idleGroundingProfile,
    strideDisplacement: prototype.strideDisplacement ?? null,
    naturalStrideSpeed,
    lastStrideSwing: 0,
    hasWalkClip: Boolean(walkAction),
    hasIdleClip: Boolean(idleClip),
    jointCount: prototype.jointCount || 0,
    playClip,
    getAvailableClips: () => [...clipsByName.keys()],
    getActiveClipName: () => activeClipName,
    updateIdle(delta, { reducedMotion = false } = {}) {
      if (!idleClip) return;
      const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
      if (activeClipName !== "standing_idle") {
        playClip("standing_idle", { loop: true, fadeSeconds: 0.2, timeScale: 1 });
      }
      const action = getOrCreateAction("standing_idle");
      if (!action) return;
      if (reducedMotion) {
        action.paused = true;
        action.timeScale = 0;
        action.time = 0;
        mixer.update(0);
      } else {
        action.paused = false;
        action.timeScale = 1;
        mixer.update(dt);
      }
      if (idleGroundingProfile && idleDuration > 0) {
        instance.position.y = baseInstanceY + sampleGroundingOffset(idleGroundingProfile, action.time / idleDuration);
      }
    },
    updateWalk(strideSwing, moved, delta, options = {}) {
      if (!hasWalkControls) return;
      const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
      const swing = Number.isFinite(strideSwing) ? strideSwing : 0;
      const resting = Boolean(options?.resting);
      const moving = !resting && Number.isFinite(moved) && moved > 1e-5;
      this.lastStrideSwing = moving ? swing : 0;
      const activeSwing = this.lastStrideSwing;

      if (walkAction) {
        if (moving) {
          if (clipsByName.has("walk_neutral") && activeClipName !== "walk_neutral") {
            playClip("walk_neutral", { loop: true, fadeSeconds: 0.15, timeScale: 1 });
          }
          const explicitSpeed = options?.groundSpeed;
          const actualGroundSpeed = Number.isFinite(explicitSpeed) && explicitSpeed > 0
            ? explicitSpeed
            : (dt > 1e-6 ? moved / dt : naturalStrideSpeed);
          walkAction.paused = false;
          walkAction.timeScale = Math.max(0.15, Math.min(2.5, actualGroundSpeed / naturalStrideSpeed));
          mixer.update(dt);
          const phase01 = clipDuration > 0 ? walkAction.time / clipDuration : 0;
          instance.position.y = baseInstanceY + sampleGroundingOffset(groundingProfile, phase01);
        } else if (idleClip) {
          this.updateIdle(dt, { reducedMotion: Boolean(options?.reducedMotion) });
        } else {
          walkAction.paused = true;
          walkAction.timeScale = 0;
          walkAction.time = 0;
          mixer.update(0);
          const phase01 = clipDuration > 0 ? walkAction.time / clipDuration : 0;
          instance.position.y = baseInstanceY + sampleGroundingOffset(groundingProfile, phase01);
        }
        return;
      }

      if (moving) {
        for (const entry of fallback) {
          entry.offset.setFromAxisAngle(entry.axis, activeSwing * entry.angle);
          entry.bone.quaternion.copy(entry.rest).multiply(entry.offset);
        }
      } else {
        for (const entry of fallback) {
          entry.bone.quaternion.copy(entry.rest);
        }
      }
      mixer.update(dt);
    }
  };

  wrapper.userData = userData;
  return wrapper;
}

export function instantiateMan1Pedestrian(THREE, prototype, options = {}) {
  return instantiateGlbPedestrian(THREE, prototype, { ...options, name: "man1-pedestrian" });
}

export function computeGlbPedestrianMoved(wrapper, patrolPerson) {
  if (!wrapper || !patrolPerson) return 0;
  const data = wrapper.userData || (wrapper.userData = {});
  const x = Number.isFinite(patrolPerson.currentX) ? patrolPerson.currentX : 0;
  const z = Number.isFinite(patrolPerson.currentZ) ? patrolPerson.currentZ : 0;
  const prevX = Number.isFinite(data.prevX) ? data.prevX : x;
  const prevZ = Number.isFinite(data.prevZ) ? data.prevZ : z;
  data.prevX = x;
  data.prevZ = z;
  return Math.hypot(x - prevX, z - prevZ);
}

export const computeMan1Moved = computeGlbPedestrianMoved;

export function disposeGlbPedestrian(THREE, wrapper) {
  if (!wrapper || !wrapper.userData || wrapper.userData.__glbDisposed) return;
  wrapper.userData.__glbDisposed = true;
  const data = wrapper.userData;
  if (data.actionsByName instanceof Map) {
    for (const action of data.actionsByName.values()) {
      if (action && typeof action.stop === "function") action.stop();
    }
    data.actionsByName.clear();
  }
  if (data.walkAction && typeof data.walkAction.stop === "function") data.walkAction.stop();
  if (data.mixer && typeof data.mixer.uncacheRoot === "function" && data.instance) {
    data.mixer.uncacheRoot(data.instance);
  }
  if (typeof wrapper.removeFromParent === "function") {
    wrapper.removeFromParent();
  } else if (wrapper.parent && typeof wrapper.parent.remove === "function") {
    wrapper.parent.remove(wrapper);
  }
}

export const disposeMan1Pedestrian = disposeGlbPedestrian;

export function createGlbPedestrianPlacer({
  THREE,
  assetLoader = null,
  animationLibrary = null,
  defaultClip = null,
  enabled = true,
  deviceTier = null,
  maxConcurrentLoads = 1,
  assetId = MAN1_GLB_ID,
  targetHeight = MAN1_TARGET_HEIGHT,
  name = "glb-pedestrian",
  estimatedBytes = 993104,
  prototypeTimeoutMs = 30000,
  contactShadowMaterial = null,
  contactShadowGeometry = null
} = {}) {
  let prototype = null;
  let prototypePromise = null;
  let disposed = false;
  const pendingWaiters = new Set();

  function settleWaiters(value) {
    for (const waiter of [...pendingWaiters]) waiter(value);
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
      loadPromise.then(() => {
        if (disposed) return;
        queueMicrotask(() => {
          if (disposed) return;
          scheduler.update(DEFAULT_OBSERVER);
          if (!prototype) {
            const state = scheduler.getAssetState(assetId);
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
    id: assetId,
    assetClass: "character_facial",
    residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
    priorityWeight: 1.8,
    lod0: {
      key: assetId,
      url: assetId,
      estimatedBytes,
      enterRadius: Infinity,
      exitRadius: Infinity
    }
  });

  async function loadPrototype() {
    if (!assetLoader) return null;
    try {
      const [root] = await Promise.all([
        assetLoader.loadOptionalGltf(assetId),
        animationLibrary && typeof animationLibrary.load === "function"
          ? animationLibrary.load().catch(() => false)
          : Promise.resolve(false)
      ]);
      if (disposed || !root) return null;
      const prepared = prepareGlbPrototype(THREE, root, {
        targetHeight,
        animationLibrary,
        defaultClip
      });
      if (!prepared) return null;
      return {
        resource: prepared,
        bytes: estimateObjectVramBytes(prepared.root) || estimatedBytes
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
        // A slow startup can outlast a short timeout; do not cache the null
        // forever, so a later createPedestrian() can still pick up the
        // prototype once the scheduler commits it.
        const timer = setTimeout(() => {
          prototypePromise = null;
          finish(null);
        }, Math.max(0, prototypeTimeoutMs));
        pendingWaiters.add(finish);
        scheduler.update(DEFAULT_OBSERVER);
        scheduler.update(DEFAULT_OBSERVER);
      });
    })();
    return prototypePromise;
  }

  async function createPedestrian({ x = 0, y = 0, z = 0, yawOffset = 0 } = {}) {
    const prepared = await getPrototype();
    if (disposed || !prepared) return null;
    return instantiateGlbPedestrian(THREE, prepared, {
      x,
      y,
      z,
      yawOffset,
      name,
      defaultClip,
      contactShadowMaterial,
      contactShadowGeometry
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scheduler.disposeAll();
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

export function createMan1PedestrianPlacer(options = {}) {
  return createGlbPedestrianPlacer({
    assetId: MAN1_GLB_ID,
    targetHeight: MAN1_TARGET_HEIGHT,
    name: "man1-pedestrian",
    estimatedBytes: 993104,
    ...options
  });
}
