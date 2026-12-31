// GLB pedestrian/character integration for Brooklyn.
// Loads optimized MakeHuman GLBs via asset-loader and drives skeletons with
// embedded walk clips through THREE.AnimationMixer when available.
// Static characters (no joints / no clip) are grounded and posed without
// broken walk animation calls.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import { createAssetStreamScheduler, RESIDENCY_POLICIES, STREAM_STAGES } from "../../../../../src/core/engine/asset-stream-scheduler.js";
import { detectDeviceTier, estimateObjectVramBytes } from "../../../../../src/core/engine/asset-budget.js";
import { extractSkeletonRestPose } from "./brooklyn-animation-library.js";
import { computeTreePitLayout } from "./brooklyn-street-props.js";
import { BROOKLYN_GLB_SKIP_PROCEDURAL_IDS } from "./brooklyn-cast-glb.js";

export const DEFAULT_GLB_TARGET_HEIGHT = 1.75;
export const WALK_REFERENCE_SPEED = 1.35;
export const DEFAULT_NATURAL_STRIDE_SPEED = 0.74;
export const GROUNDING_PROFILE_SAMPLES = 24;
export const BROOKLYN_GLB_PEDESTRIAN_IDS = BROOKLYN_GLB_SKIP_PROCEDURAL_IDS;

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

const ALPHA_CUTOUT_NAME_RE = /hair|beard|afro|braid|mhair|brow|lash|eyelash|eyebrow/i;
// MakeHuman eye meshes are named "high-poly"/"low-poly" (or "eye"/"cornea").
// They combine an opaque sclera/iris shell with an outer cornea shell whose
// texels are fully transparent, so they must stay MASK: forcing them OPAQUE
// turns the cornea into a solid shell that hides the iris and pupil.
const EYE_MATERIAL_NAME_RE = /(?:^|[._-])(?:eyes?|cornea|sclera|iris|pupil)(?:$|[._-])|^(?:high|low)-poly$/i;
const FORCE_OPAQUE_NAME_RE = /body|skin|suit|cloth|shoe|boot|muscle|teeth|tongue|casual|elegant|dress|shirt|pants|top/i;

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

const CHARACTER_ANISOTROPY_SLOTS = Object.freeze(["map", "normalMap", "roughnessMap", "metalnessMap"]);

export function applyGlbTextureAnisotropy(material, { maxAnisotropy = 0, coarsePointer = false } = {}) {
  if (!material || typeof material !== "object") return false;
  const cap = Number.isFinite(maxAnisotropy) ? Math.floor(maxAnisotropy) : 0;
  if (cap <= 1) return false;
  const target = Math.min(coarsePointer ? 4 : 8, cap);
  if (target <= 1) return false;
  let changed = false;
  for (let i = 0; i < CHARACTER_ANISOTROPY_SLOTS.length; i += 1) {
    const tex = material[CHARACTER_ANISOTROPY_SLOTS[i]];
    if (!tex || typeof tex !== "object" || !("anisotropy" in tex)) continue;
    if (tex.anisotropy === target) continue;
    tex.anisotropy = target;
    tex.needsUpdate = true;
    changed = true;
  }
  return changed;
}

export function configureGlbMaterialAlpha(THREE, material, { maxAnisotropy = 0, coarsePointer = false } = {}) {
  if (!THREE || !material || typeof material !== "object") return;
  const name = String(material.name || "");
  const isCutout = ALPHA_CUTOUT_NAME_RE.test(name);
  const isEye = !isCutout && EYE_MATERIAL_NAME_RE.test(name);
  const forceOpaque = !isCutout && !isEye && FORCE_OPAQUE_NAME_RE.test(name);
  const hasAlphaTexture = Boolean(material.alphaMap);
  const wasBlend = Boolean(material.transparent) && (material.alphaTest ?? 0) === 0;

  if (isCutout) {
    // Hair/beard/brows/lashes: alpha cutout (MASK) keeps depthWrite so road decals
    // and other transparent surfaces cannot render over the character. Keep matte.
    material.transparent = false;
    material.alphaTest = material.alphaTest > 0 ? material.alphaTest : 0.45;
    material.depthWrite = true;
    material.side = THREE.DoubleSide;
    if ("roughness" in material) {
      material.roughness = Math.max(Number.isFinite(material.roughness) ? material.roughness : 0.85, 0.8);
    }
  } else if (isEye) {
    // Cornea shells (high-poly/low-poly or alpha-blended) use MASK so the outer
    // transparent shell does not occlude the iris; opaque <char>_eyes stay OPAQUE.
    const needsMask = wasBlend || hasAlphaTexture || /^(?:high|low)-poly$/i.test(name) || (material.alphaTest ?? 0) > 0;
    material.transparent = false;
    material.alphaTest = needsMask ? Math.max(material.alphaTest ?? 0, 0.5) : 0;
    material.depthWrite = true;
    material.side = THREE.FrontSide;
    // Crisp readable cornea catchlight (kept modest to avoid milky/plastic glare).
    if ("roughness" in material) material.roughness = 0.08;
    if ("envMapIntensity" in material) material.envMapIntensity = Math.max(Math.min(material.envMapIntensity ?? 1.4, 1.5), 1.3);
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
  // Ground matte non-eye character materials: cool scene IBL at default 1.0 washes
  // out indoor polo/skin under the warm pharmacy fill. Match Brooklyn's grounded
  // actor/interior convention (0.20-0.30) while keeping eyes crisp (1.3-1.5 above).
  if (!isEye && "envMapIntensity" in material) {
    material.envMapIntensity = Math.min(Number.isFinite(material.envMapIntensity) ? material.envMapIntensity : 0.3, 0.3);
  }
  normalizeGlbMaterialPbr(material);
  applyGlbTextureAnisotropy(material, { maxAnisotropy, coarsePointer });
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

function analyzeSittingMetrics(THREE, normalized, scale, baseOffsetY, sittingClip) {
  if (!sittingClip || !(sittingClip.duration > 0)) return null;
  const probe = cloneSkinned(THREE, normalized);
  if (!probe) return null;
  probe.position.set(0, baseOffsetY, 0);
  probe.quaternion.identity();
  probe.scale.setScalar(scale);
  probe.updateMatrixWorld(true);

  const mixer = new THREE.AnimationMixer(probe);
  const action = mixer.clipAction(sittingClip);
  action.play();
  action.time = 0;
  mixer.update(0);
  probe.updateMatrixWorld(true);

  let pelvis = null;
  let thighL = null;
  let thighR = null;
  probe.traverse(node => {
    if (!node.isBone) return;
    const key = normalizeBoneName(node.name);
    if (key === "spine05") pelvis = node;
    else if (key === "upperleg01l") thighL = node;
    else if (key === "upperleg01r") thighR = node;
  });

  const v = new THREE.Vector3();
  const refNode = pelvis || thighL || thighR;
  const refPos = refNode ? refNode.getWorldPosition(new THREE.Vector3()) : null;
  let seatContactY = Infinity;
  let sittingMinY = Infinity;

  probe.traverse(node => {
    if (!node.isSkinnedMesh || !node.geometry?.attributes?.position || typeof node.applyBoneTransform !== "function") return;
    node.skeleton?.update?.();
    const pos = node.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i);
      node.applyBoneTransform(i, v);
      v.applyMatrix4(node.matrixWorld);
      if (v.y < sittingMinY) sittingMinY = v.y;
      if (
        refPos &&
        Math.abs(v.z - refPos.z) < 0.14 &&
        v.y > refPos.y - 0.28 &&
        v.y < refPos.y + 0.05 &&
        v.y < seatContactY
      ) {
        seatContactY = v.y;
      }
    }
  });

  action.stop();
  mixer.uncacheRoot(probe);

  return {
    seatContactY: Number.isFinite(seatContactY) ? seatContactY : (refPos ? refPos.y - 0.12 : null),
    sittingMinY: Number.isFinite(sittingMinY) ? sittingMinY : null
  };
}

function collectEmbeddedClips(animations) {
  const embeddedClips = new Map();
  for (const clip of Array.isArray(animations) ? animations : []) {
    const name = typeof clip?.name === "string" ? clip.name.trim() : "";
    if (name && !embeddedClips.has(name)) embeddedClips.set(name, clip);
  }
  return embeddedClips;
}

function buildClipsOverlay(embeddedClips, libClips) {
  // Overlay embedded clips over the lazy library map without iterating
  // library values (iterating would eagerly retarget every clip).
  const overlay = new Map();
  overlay.has = (name) => embeddedClips.has(name) || libClips.has(name);
  overlay.get = (name) => (embeddedClips.has(name) ? embeddedClips.get(name) : libClips.get(name));
  overlay.keys = function* keys() {
    const seen = new Set();
    for (const k of embeddedClips.keys()) { seen.add(k); yield k; }
    for (const k of libClips.keys()) { if (!seen.has(k)) yield k; }
  };
  overlay.values = function* values() { for (const k of overlay.keys()) yield overlay.get(k); };
  overlay.entries = function* entries() { for (const k of overlay.keys()) yield [k, overlay.get(k)]; };
  overlay[Symbol.iterator] = overlay.entries;
  overlay.forEach = (cb, thisArg) => { for (const [k, v] of overlay.entries()) cb.call(thisArg, v, k, overlay); };
  Object.defineProperty(overlay, "size", {
    get() {
      let n = embeddedClips.size;
      for (const k of libClips.keys()) { if (!embeddedClips.has(k)) n += 1; }
      return n;
    },
    configurable: true
  });
  return overlay;
}

function computePrototypeClipSet(THREE, normalized, {
  animations,
  jointCount,
  scale,
  baseOffsetY,
  animationLibrary,
  defaultClip,
  restPose = null
}) {
  // Prefer native embedded clips (same-skeleton, zero retargeting). Fill any
  // missing names from the shared animation library as fallback so existing
  // characters that ship without embedded clips keep their retargeted behavior.
  const embeddedClips = collectEmbeddedClips(animations);
  const libraryLoaded = Boolean(
    jointCount > 0
    && animationLibrary
    && typeof animationLibrary.isLoaded === "function"
    && animationLibrary.isLoaded()
  );
  let clipsByName = embeddedClips;
  let resolvedRestPose = restPose || null;
  let libraryApplied = false;
  if (libraryLoaded) {
    if (!resolvedRestPose) resolvedRestPose = extractSkeletonRestPose(normalized);
    if (resolvedRestPose?.bones?.size > 0 && typeof animationLibrary.getAllClipsForTarget === "function") {
      const libClips = animationLibrary.getAllClipsForTarget(resolvedRestPose);
      if (libClips && typeof libClips.get === "function") {
        clipsByName = buildClipsOverlay(embeddedClips, libClips);
        libraryApplied = true;
      }
    }
  }

  const preferredWalkClipName = (defaultClip && WALK_CLIP_RE.test(defaultClip) && clipsByName.has(defaultClip))
    ? defaultClip
    : (clipsByName.has("walk_neutral") ? "walk_neutral" : null);
  const walkClip = (preferredWalkClipName ? clipsByName.get(preferredWalkClipName) : null) || selectWalkClip(animations);
  const idleClip = clipsByName.get("standing_idle") || null;
  const sittingClip = defaultClip === "sitting" ? (clipsByName.get("sitting") || null) : null;
  const walkMetrics = analyzeClipMetrics(THREE, normalized, scale, baseOffsetY, walkClip, GROUNDING_PROFILE_SAMPLES);
  const idleMetrics = idleClip
    ? analyzeClipMetrics(THREE, normalized, scale, baseOffsetY, idleClip, 12)
    : null;
  const sittingMetrics = (defaultClip === "sitting" && sittingClip)
    ? analyzeSittingMetrics(THREE, normalized, scale, baseOffsetY, sittingClip)
    : null;

  return {
    clipsByName,
    restPose: resolvedRestPose,
    walkClipName: preferredWalkClipName || walkClip?.name || null,
    defaultClip: defaultClip || (clipsByName.has("walk_neutral") ? "walk_neutral" : null),
    groundingProfile: walkMetrics.groundingProfile,
    idleGroundingProfile: idleMetrics ? idleMetrics.groundingProfile : null,
    seatContactY: sittingMetrics ? sittingMetrics.seatContactY : null,
    sittingMinY: sittingMetrics ? sittingMetrics.sittingMinY : null,
    strideDisplacement: walkMetrics.strideDisplacement,
    naturalStrideSpeed: walkMetrics.naturalStrideSpeed,
    needsClips: Boolean(
      jointCount > 0
      && !libraryApplied
      && animationLibrary
      && typeof animationLibrary.isLoaded === "function"
      && !animationLibrary.isLoaded()
    )
  };
}

export function prepareGlbPrototype(THREE, root, {
  targetHeight = DEFAULT_GLB_TARGET_HEIGHT,
  animationLibrary = null,
  defaultClip = null,
  maxAnisotropy = 0,
  coarsePointer = false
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
    if (node.isSkinnedMesh) {
      // Compute a generous padded local body boundingSphere once (radius >= 1.35m
      // in world space after instance `scale` is applied) and enable frustum
      // culling. Three.js never recomputes a non-null boundingSphere per frame.
      node.computeBoundingSphere?.();
      const localScale = Math.max(node.matrixWorld?.getMaxScaleOnAxis?.() || 1, 1e-4);
      const minLocalRadius = 1.35 / Math.max(scale * localScale, 1e-4);
      if (node.boundingSphere) {
        node.boundingSphere.radius = Math.max(node.boundingSphere.radius * 1.25, minLocalRadius);
      } else if (typeof THREE.Sphere === "function") {
        node.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), minLocalRadius);
      }
      node.frustumCulled = true;
    }
    for (const material of materialList(node)) {
      configureGlbMaterialAlpha(THREE, material, { maxAnisotropy, coarsePointer });
    }
  });

  const animations = Array.isArray(normalized.animations)
    ? normalized.animations.slice()
    : (Array.isArray(root?.animations) ? root.animations.slice() : []);
  const baseOffsetY = -fittedBox.min.y;
  const jointCount = countJoints(normalized);

  const clipSet = computePrototypeClipSet(THREE, normalized, {
    animations,
    jointCount,
    scale,
    baseOffsetY,
    animationLibrary,
    defaultClip
  });

  return {
    root: normalized,
    scale,
    size: [fittedSize.x, fittedSize.y, fittedSize.z],
    offset: [-fittedCenter.x, baseOffsetY, -fittedCenter.z],
    skinnedMesh,
    jointCount,
    animations,
    clipsByName: clipSet.clipsByName,
    restPose: clipSet.restPose,
    needsClips: clipSet.needsClips,
    walkClipName: clipSet.walkClipName,
    defaultClip: clipSet.defaultClip,
    groundingProfile: clipSet.groundingProfile,
    idleGroundingProfile: clipSet.idleGroundingProfile,
    seatContactY: clipSet.seatContactY,
    sittingMinY: clipSet.sittingMinY,
    strideDisplacement: clipSet.strideDisplacement,
    naturalStrideSpeed: clipSet.naturalStrideSpeed
  };
}

/**
 * Overlay shared-library clips + refresh metrics onto an already-prepared
 * prototype once the library is loaded. Keeps embedded-clip precedence and
 * reuses prototype.restPose object identity (the retarget WeakMap cache key).
 * Returns false without wiping existing clips when the library is not ready.
 */
export function refreshGlbPrototypeClips(THREE, prototype, { animationLibrary = null, defaultClip } = {}) {
  if (!THREE || !prototype?.root) return false;
  const libraryReady = Boolean(
    animationLibrary
    && typeof animationLibrary.isLoaded === "function"
    && animationLibrary.isLoaded()
  );
  if (!libraryReady) {
    if (animationLibrary && typeof animationLibrary.isLoaded === "function" && !animationLibrary.isLoaded()) {
      prototype.needsClips = (prototype.jointCount || 0) > 0;
    }
    return false;
  }
  const next = computePrototypeClipSet(THREE, prototype.root, {
    animations: Array.isArray(prototype.animations) ? prototype.animations : [],
    jointCount: prototype.jointCount || 0,
    scale: prototype.scale || 1,
    baseOffsetY: Array.isArray(prototype.offset) ? prototype.offset[1] : 0,
    animationLibrary,
    defaultClip: defaultClip === undefined ? (prototype.defaultClip || null) : defaultClip,
    restPose: prototype.restPose || null
  });
  prototype.clipsByName = next.clipsByName;
  prototype.restPose = next.restPose;
  prototype.walkClipName = next.walkClipName;
  prototype.defaultClip = next.defaultClip;
  prototype.groundingProfile = next.groundingProfile;
  prototype.idleGroundingProfile = next.idleGroundingProfile;
  prototype.seatContactY = next.seatContactY;
  prototype.sittingMinY = next.sittingMinY;
  prototype.strideDisplacement = next.strideDisplacement;
  prototype.naturalStrideSpeed = next.naturalStrideSpeed;
  prototype.needsClips = next.needsClips;
  return true;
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
  const initialProfile = (resolvedDefaultClip === "sitting")
    ? null
    : ((resolvedDefaultClip === "standing_idle" && idleGroundingProfile)
      ? idleGroundingProfile
      : groundingProfile);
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
    if (clipName === resolvedWalkClipName) userData.walkAction = next;
    return true;
  }

  const clips = Array.isArray(prototype.animations) ? prototype.animations : [];
  const resolvedWalkClipName = (resolvedDefaultClip && WALK_CLIP_RE.test(resolvedDefaultClip) && clipsByName.has(resolvedDefaultClip))
    ? resolvedDefaultClip
    : ((prototype.walkClipName && clipsByName.has(prototype.walkClipName))
      ? prototype.walkClipName
      : (clipsByName.has("walk_neutral") ? "walk_neutral" : null));
  const walkClip = (resolvedWalkClipName ? clipsByName.get(resolvedWalkClipName) : null) || selectWalkClip(clips);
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
      if (resolvedDefaultClip === resolvedWalkClipName) walkAction = started;
      else if (resolvedWalkClipName && clipsByName.has(resolvedWalkClipName)) walkAction = getOrCreateAction(resolvedWalkClipName);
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
    seatContactY: prototype.seatContactY ?? null,
    sittingMinY: prototype.sittingMinY ?? null,
    seatAlignedY: null,
    strideDisplacement: prototype.strideDisplacement ?? null,
    naturalStrideSpeed,
    lastStrideSwing: 0,
    hasWalkClip: Boolean(walkAction),
    hasIdleClip: Boolean(idleClip),
    hasSittingClip: Boolean(clipsByName.has("sitting")),
    jointCount: prototype.jointCount || 0,
    ownedDisposables: [],
    playClip,
    getAvailableClips: () => [...clipsByName.keys()],
    getActiveClipName: () => activeClipName,
    updateIdle(delta, { reducedMotion = false, clipName = null } = {}) {
      const targetClipName = clipName
        || (activeClipName && clipsByName.has(activeClipName) ? activeClipName : null)
        || (resolvedDefaultClip && clipsByName.has(resolvedDefaultClip) ? resolvedDefaultClip : null)
        || "standing_idle";
      const targetClip = clipsByName.get(targetClipName);
      if (!targetClip) return;
      const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
      if (activeClipName !== targetClipName) {
        playClip(targetClipName, { loop: true, fadeSeconds: 0.25, timeScale: 1 });
      }
      const action = getOrCreateAction(targetClipName);
      if (!action) return;
      if (reducedMotion) {
        action.paused = true;
        action.timeScale = 0;
        action.time = 0;
        mixer.update(0);
      } else {
        action.paused = false;
        // Preserve an action-scoped timeScale set by playClip (e.g. Frank's
        // 0.52 smoking_loop) unless an explicit idleTimeScale override exists.
        // A zero timeScale left by a reduced-motion frame falls back to 1.
        if (Number.isFinite(this.idleTimeScale) && this.idleTimeScale > 0) {
          action.timeScale = this.idleTimeScale;
        } else if (!(Number.isFinite(action.timeScale) && action.timeScale > 0)) {
          action.timeScale = 1;
        }
        mixer.update(dt);
      }
      if (targetClipName === "sitting" && Number.isFinite(this.seatAlignedY)) {
        instance.position.y = this.seatAlignedY;
      } else if (targetClipName === "standing_idle" && idleGroundingProfile && idleDuration > 0) {
        instance.position.y = this.baseInstanceY + sampleGroundingOffset(idleGroundingProfile, action.time / idleDuration);
      } else {
        instance.position.y = this.baseInstanceY;
      }
    },
    updateWalk(strideSwing, moved, delta, options = {}) {
      if (!hasWalkControls) return;
      const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
      const swing = Number.isFinite(strideSwing) ? strideSwing : 0;
      const resting = Boolean(options?.resting);
      const moving = !resting && Number.isFinite(moved) && moved > 1e-5;
      const cadenceScale = Number.isFinite(options?.strideCadenceScale) && options.strideCadenceScale > 0
        ? options.strideCadenceScale
        : 1;
      this.lastStrideSwing = moving ? swing : 0;
      const activeSwing = this.lastStrideSwing;

      if (walkAction) {
        if (moving) {
          if (resolvedWalkClipName && clipsByName.has(resolvedWalkClipName) && activeClipName !== resolvedWalkClipName) {
            playClip(resolvedWalkClipName, { loop: true, fadeSeconds: 0.15, timeScale: 1 });
          }
          const explicitSpeed = options?.groundSpeed;
          const actualGroundSpeed = Number.isFinite(explicitSpeed) && explicitSpeed > 0
            ? explicitSpeed
            : (dt > 1e-6 ? moved / dt : naturalStrideSpeed);
          walkAction.paused = false;
          walkAction.timeScale = Math.max(0.15, Math.min(2.5, (actualGroundSpeed / naturalStrideSpeed) * cadenceScale));
          mixer.update(dt);
          const phase01 = clipDuration > 0 ? walkAction.time / clipDuration : 0;
          instance.position.y = baseInstanceY + sampleGroundingOffset(groundingProfile, phase01);
        } else if (idleClip) {
          this.updateIdle(dt, { reducedMotion: Boolean(options?.reducedMotion), clipName: "standing_idle" });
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
  if (Array.isArray(data.ownedDisposables)) {
    for (const resource of data.ownedDisposables) {
      if (resource && typeof resource.dispose === "function") resource.dispose();
    }
    data.ownedDisposables.length = 0;
  }
  if (typeof wrapper.removeFromParent === "function") {
    wrapper.removeFromParent();
  } else if (wrapper.parent && typeof wrapper.parent.remove === "function") {
    wrapper.parent.remove(wrapper);
  }
}

export function createGlbPedestrianPlacer({
  THREE,
  assetLoader = null,
  animationLibrary = null,
  defaultClip = null,
  yawOffset = 0,
  enabled = true,
  deviceTier = null,
  maxConcurrentLoads = 1,
  scheduler = null,
  assetId = null,
  targetHeight = DEFAULT_GLB_TARGET_HEIGHT,
  name = "glb-pedestrian",
  estimatedBytes = 1200000,
  prototypeTimeoutMs = 120000,
  contactShadowMaterial = null,
  contactShadowGeometry = null,
  maxAnisotropy = 0,
  coarsePointer = null
} = {}) {
  let prototype = null;
  let prototypePromise = null;
  let prototypeFailures = 0;
  let prototypeRetryAfterMs = 0;
  let disposed = false;
  let loadRegistered = false;
  const pendingWaiters = new Set();
  const assetKey = assetId || name;
  const MAX_PROTOTYPE_RETRIES = 3;

  function settleWaiters(value) {
    for (const waiter of [...pendingWaiters]) waiter(value);
  }

  const resolvedTier = deviceTier === "mobile" || deviceTier === "desktop"
    ? deviceTier
    : detectDeviceTier();
  const ownsScheduler = !scheduler;

  function pedLoadResource(_url, { signal }) {
    if (disposed || signal?.aborted) return null;
    const loadPromise = Promise.resolve()
      .then(() => (disposed || signal?.aborted ? null : loadPrototype()))
      .catch(() => null);
    loadPromise.then(() => {
      if (disposed) return;
      queueMicrotask(() => {
        if (disposed) return;
        activeScheduler.update(DEFAULT_OBSERVER);
        if (!prototype) {
          const state = activeScheduler.getAssetState(assetKey);
          if (
            !state
            || (state.loadingKey === null && state.committedStage === STREAM_STAGES.PROXY)
            || state.failures.some(f => f.givenUp)
          ) {
            settleWaiters(null);
          }
        }
      });
    });
    return loadPromise;
  }

  function pedOnCommitStage({ stage, resource }) {
    if (stage === STREAM_STAGES.LOD0 && resource !== null) {
      prototype = resource;
      prototypeFailures = 0;
      prototypeRetryAfterMs = 0;
      settleWaiters(prototype);
    }
  }

  const activeScheduler = scheduler || createAssetStreamScheduler({
    tier: resolvedTier,
    maxConcurrentLoads: maxConcurrentLoads || 1,
    maxActivationsPerStep: 1,
    frameCommitBudgetMs: 4,
    maxRetries: 1
  });

  if (enabled) {
    activeScheduler.registerAsset({
      id: assetKey,
      assetClass: "character_rigged",
      residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
      priorityWeight: 1.8,
      loadResource: pedLoadResource,
      onCommitStage: pedOnCommitStage
    });
  }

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
        defaultClip,
        maxAnisotropy,
        coarsePointer: coarsePointer === true || (coarsePointer == null && resolvedTier === "mobile")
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
    if (prototypeFailures > 0 && Date.now() < prototypeRetryAfterMs) {
      return Promise.resolve(null);
    }

    if (!loadRegistered) {
      loadRegistered = true;
      activeScheduler.registerAsset({
        id: assetKey,
        assetClass: "character_rigged",
        residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
        priorityWeight: 1.8,
        loadResource: pedLoadResource,
        onCommitStage: pedOnCommitStage,
        lod0: {
          key: assetKey,
          url: assetKey,
          estimatedBytes,
          enterRadius: Infinity,
          exitRadius: Infinity
        }
      });
    }

    prototypePromise = (async () => {
      return new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          pendingWaiters.delete(finish);
          if (value && !disposed) {
            prototypeFailures = 0;
            prototypeRetryAfterMs = 0;
          } else if (!prototype && !disposed) {
            prototypePromise = null;
            prototypeFailures += 1;
            const backoffMs = Math.min(30000, 1000 * (2 ** Math.min(prototypeFailures - 1, 4)));
            prototypeRetryAfterMs = Date.now() + backoffMs;
          }
          resolve(value);
        };
        // A slow startup can outlast a short timeout; do not cache the null
        // forever, so a later createPedestrian() can still pick up the
        // prototype once the scheduler commits it.
        const timer = setTimeout(() => {
          prototypePromise = null;
          if (!prototype && !disposed) {
            prototypeFailures += 1;
            const backoffMs = Math.min(30000, 1000 * (2 ** Math.min(prototypeFailures - 1, 4)));
            prototypeRetryAfterMs = Date.now() + backoffMs;
          }
          finish(null);
        }, Math.max(0, prototypeTimeoutMs));
        pendingWaiters.add(finish);
        activeScheduler.update(DEFAULT_OBSERVER);
        activeScheduler.update(DEFAULT_OBSERVER);
      });
    })();
    return prototypePromise;
  }

  async function ensureClips(prepared) {
    if (!prepared?.needsClips) return Boolean(prepared);
    if (!animationLibrary || typeof animationLibrary.load !== "function") return false;
    if (typeof animationLibrary.isLoaded === "function" && animationLibrary.isLoaded()) {
      return refreshGlbPrototypeClips(THREE, prepared, { animationLibrary, defaultClip });
    }
    try {
      await animationLibrary.load().catch(() => false);
    } catch {
      return false;
    }
    if (disposed || !prepared.needsClips) return Boolean(prepared && !prepared.needsClips);
    if (typeof animationLibrary.isLoaded === "function" && animationLibrary.isLoaded()) {
      return refreshGlbPrototypeClips(THREE, prepared, { animationLibrary, defaultClip });
    }
    return false;
  }

  async function createPedestrian({ x = 0, y = 0, z = 0, yawOffset: callYawOffset = yawOffset } = {}) {
    const prepared = await getPrototype();
    if (disposed || !prepared) return null;
    await ensureClips(prepared);
    if (disposed) return null;
    return instantiateGlbPedestrian(THREE, prepared, {
      x,
      y,
      z,
      yawOffset: callYawOffset,
      name,
      defaultClip,
      contactShadowMaterial,
      contactShadowGeometry
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (ownsScheduler) {
      activeScheduler.disposeAll();
    } else {
      activeScheduler.unregisterAsset(assetKey);
    }
    settleWaiters(null);
    prototype = null;
    prototypePromise = null;
  }

  return {
    createPedestrian,
    getPrototype,
    refreshClips: async () => {
      if (disposed) return false;
      const prepared = await getPrototype();
      if (disposed || !prepared) return false;
      await ensureClips(prepared);
      return !prepared.needsClips;
    },
    dispose,
    isEnabled: () => Boolean(enabled) && !disposed && Boolean(assetLoader) && Boolean(THREE)
  };
}

// ---------------------------------------------------------------------------
// Smooth sidewalk steering, obstacle avoidance & continuous end-of-block turns
// ---------------------------------------------------------------------------

export const PEDESTRIAN_STEER_DEFAULTS = Object.freeze({
  pedRadius: 0.19,
  clearancePad: 0.04,
  maxYawRate: 1.6,
  endTurnYawRate: 1.55,
  yawDamping: 5.5,
  lateralSmoothRate: 2.8,
  lookaheadDistance: 3.1,
  shortLookaheadDistance: 1.25,
  carrotDistance: 0.9,
  clearLaneOffset: 0.20,
  turnSpeedFactor: 0.48,
  wallMargin: 0.08
});

function normalizeSteerAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Matches patrolYawForMovement: model forward vector is (-sin(yaw), -cos(yaw)).
function steerYawForVector(dx, dz) {
  if (Math.abs(dx) + Math.abs(dz) <= 1e-9) return 0;
  return normalizeSteerAngle(Math.atan2(dx, dz) + Math.PI);
}

/**
 * Collect real sidewalk obstacle footprints from world data:
 * lamp poles, fire hydrants, mailboxes, benches, curb-safe tree pits, trash cans,
 * newsstands, building edges / brownstone stoops, static pedestrians,
 * dogs, and parked cars. Optional `extraObstacles` accepts runtime props/NPCs.
 */
export function collectSidewalkObstacles(worldData, { excludeIds = null, extraObstacles = null } = {}) {
  const world = worldData && typeof worldData === "object" ? worldData : {};
  const street = world.street || {};
  const bounds = world.movementBounds || {};
  const streetIdentity = world.streetIdentity || {};
  const openAlleySide = streetIdentity.openAlleySide || "right";

  const roadHalf = (Number.isFinite(street.width) ? street.width : 11) * 0.5;
  const sidewalkWidth = Number.isFinite(street.sidewalkWidth) ? street.sidewalkWidth : 1;
  const facadeAbsX = roadHalf + sidewalkWidth;
  const streetCenterZ = Number.isFinite(street.centerZ) ? street.centerZ : 0;
  const streetHalfLen = (Number.isFinite(street.length) ? street.length : 80) * 0.5;
  const streetMinZ = streetCenterZ - streetHalfLen;
  const streetMaxZ = streetCenterZ + streetHalfLen;
  const corridorMinZ = Number.isFinite(bounds.minZ)
    ? Math.max(streetMinZ + 3, bounds.minZ + 1.5)
    : streetMinZ + 4;
  const corridorMaxZ = Number.isFinite(bounds.maxZ)
    ? Math.min(streetMaxZ - 3, bounds.maxZ - 2)
    : streetMaxZ - 4;
  const defaultLaneAbsX = roadHalf + Math.min(PEDESTRIAN_STEER_DEFAULTS.clearLaneOffset, sidewalkWidth * 0.25);

  const items = [];
  const excluded = excludeIds instanceof Set
    ? excludeIds
    : (Array.isArray(excludeIds) ? new Set(excludeIds) : null);

  // Street furniture footprints matching brooklyn-street-props.js geometry.
  for (const item of world.streetFurniture || []) {
    if (!item || !Array.isArray(item.position)) continue;
    const [rawX, , z] = item.position;
    if (!Number.isFinite(rawX) || !Number.isFinite(z)) continue;
    // Skip open mid-block alley gap (mirrors brooklyn-street-props.js filter).
    if (openAlleySide === "right" && rawX > 4.8 && z >= -2.2 && z <= 0.3) continue;
    if (openAlleySide === "left" && rawX < -4.8 && z >= -2.2 && z <= 0.3) continue;

    switch (item.type) {
      case "lamp":
        items.push({ kind: "lamp", x: rawX, z, halfX: 0.16, halfZ: 0.16, radius: 0.18 });
        break;
      case "hydrant":
        items.push({ kind: "hydrant", x: rawX, z, halfX: 0.22, halfZ: 0.24, radius: 0.24 });
        break;
      case "mailbox":
        items.push({ kind: "mailbox", x: rawX, z, halfX: 0.24, halfZ: 0.24, radius: 0.26 });
        break;
      case "bench":
        items.push({ kind: "bench", x: rawX, z, halfX: 0.34, halfZ: 0.78, radius: 0.38 });
        break;
      case "tree": {
        const pit = computeTreePitLayout(rawX, street);
        items.push({
          kind: "tree-pit",
          x: pit.centerX,
          z,
          halfX: pit.halfW,
          halfZ: pit.halfD,
          radius: pit.halfW
        });
        break;
      }
      case "trash":
        items.push({ kind: "trash", x: rawX, z, halfX: 0.30, halfZ: 0.30, radius: 0.30 });
        break;
      case "newsstand":
        items.push({ kind: "newsstand", x: rawX, z, halfX: 0.72, halfZ: 0.72, radius: 0.72 });
        break;
      default:
        break;
    }
  }

  // Building edges protruding inward past facadeAbsX & brownstone stoops.
  const buildingsById = new Map();
  for (const b of world.buildings || []) {
    if (!b) continue;
    if (b.id) buildingsById.set(b.id, b);
    if (!Array.isArray(b.position) || !Array.isArray(b.size)) continue;
    const [bx, bz] = b.position;
    const [bw, , bd] = b.size;
    if (!Number.isFinite(bx) || !Number.isFinite(bz) || !Number.isFinite(bw) || !Number.isFinite(bd)) continue;
    const halfX = bw * 0.5;
    const halfZ = bd * 0.5;
    const streetFaceAbsX = bx < 0 ? Math.abs(bx + halfX) : Math.abs(bx - halfX);
    if (streetFaceAbsX < facadeAbsX - 1e-3) {
      items.push({ kind: "building", x: bx, z: bz, halfX, halfZ, radius: Math.min(halfX, halfZ) });
    }
  }

  for (const home of world.homes || []) {
    if (!home) continue;
    const building = buildingsById.get(home.buildingId);
    if (building?.type !== "brownstone") continue;
    const doorX = home.entryPlaneX;
    const doorZ = home.doorCenterZ;
    if (!Number.isFinite(doorX) || !Number.isFinite(doorZ)) continue;
    const outsideDir = -(home.entryDirection || (doorX < 0 ? -1 : 1));
    const depth = 0.95;
    const xB = doorX + outsideDir * depth;
    const halfZ = (Number.isFinite(home.doorwayWidth) ? home.doorwayWidth : 1.45) * 0.5 + 0.04;
    items.push({
      kind: "stoop",
      x: (doorX + xB) * 0.5,
      z: doorZ,
      halfX: Math.abs(xB - doorX) * 0.5,
      halfZ,
      radius: Math.min(depth * 0.5, halfZ)
    });
  }

  // Static pedestrians from world JSON.
  for (const person of world.people || []) {
    if (!person || person.patrol || !Array.isArray(person.position)) continue;
    if (excluded && person.id && excluded.has(person.id)) continue;
    const [px, , pz] = person.position;
    if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
    items.push({
      kind: "pedestrian-static",
      id: person.id || null,
      x: px,
      z: pz,
      halfX: 0.22,
      halfZ: 0.22,
      radius: 0.24
    });
  }

  for (const animal of world.animals || []) {
    if (!animal || animal.type !== "dog" || !Array.isArray(animal.position)) continue;
    const [ax, , az] = animal.position;
    if (!Number.isFinite(ax) || !Number.isFinite(az)) continue;
    items.push({ kind: "dog", x: ax, z: az, halfX: 0.24, halfZ: 0.45, radius: 0.26 });
  }

  for (const car of world.cars || []) {
    if (!car || !Array.isArray(car.position)) continue;
    const [cx, , cz] = car.position;
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) continue;
    items.push({ kind: "car", x: cx, z: cz, halfX: 0.86, halfZ: 2.0, radius: 0.86 });
  }

  if (Array.isArray(extraObstacles)) {
    for (const ob of extraObstacles) {
      if (!ob || !Number.isFinite(ob.x) || !Number.isFinite(ob.z)) continue;
      items.push({
        kind: ob.kind || "extra",
        id: ob.id || null,
        x: ob.x,
        z: ob.z,
        halfX: Number.isFinite(ob.halfX) ? ob.halfX : 0.22,
        halfZ: Number.isFinite(ob.halfZ) ? ob.halfZ : 0.22,
        radius: Number.isFinite(ob.radius) ? ob.radius : 0.24
      });
    }
  }

  return {
    items,
    roadHalf,
    sidewalkWidth,
    facadeAbsX,
    corridorMinZ,
    corridorMaxZ,
    defaultLaneAbsX
  };
}

function isBoxListClear(items, cx, zMin, zMax, pedRadius, pad) {
  for (let i = 0; i < items.length; i += 1) {
    const ob = items[i];
    const ex = ob.halfX + pedRadius + pad;
    const ez = ob.halfZ + pedRadius + pad;
    if (zMax > ob.z - ez && zMin < ob.z + ez && cx > ob.x - ex && cx < ob.x + ex) {
      return false;
    }
  }
  return true;
}

function resolveSteerPushOut(x, z, items, pedRadius, side, innerAbsX, outerAbsX) {
  let outX = x;
  let outZ = z;
  const minX = side < 0 ? -outerAbsX : innerAbsX;
  const maxX = side < 0 ? -innerAbsX : outerAbsX;
  outX = Math.max(minX, Math.min(maxX, outX));

  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < items.length; i += 1) {
      const ob = items[i];
      const ex = ob.halfX + pedRadius + 0.005;
      const ez = ob.halfZ + pedRadius + 0.005;
      const dx = outX - ob.x;
      const dz = outZ - ob.z;
      const ox = ex - Math.abs(dx);
      const oz = ez - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ob.kind === "pedestrian" || ob.kind === "player" || ob.kind === "pedestrian-static") {
          const minR = ob.radius + pedRadius + 0.01;
          const dist = Math.hypot(dx, dz);
          if (dist < minR) {
            const nx = dist > 1e-5 ? dx / dist : -side;
            const nz = dist > 1e-5 ? dz / dist : 0;
            const push = minR - dist;
            outX += nx * push;
            outZ += nz * push;
            outX = Math.max(minX, Math.min(maxX, outX));
            continue;
          }
        }
        if (ox < oz) {
          const pushSign = dx >= 0 ? 1 : -1;
          let candX = ob.x + pushSign * ex;
          if (candX < minX || candX > maxX) {
            candX = ob.x - pushSign * ex;
          }
          outX = Math.max(minX, Math.min(maxX, candX));
        } else {
          outZ = ob.z + (dz >= 0 ? 1 : -1) * ez;
        }
      }
    }
  }
  return { x: outX, z: outZ };
}

function collectRelevantObstacles(state, dynamicObstacles, playerPos) {
  const out = [];
  const staticItems = state.obstacles?.items || [];
  const side = state.side;
  for (let i = 0; i < staticItems.length; i += 1) {
    const ob = staticItems[i];
    // Keep same-side obstacles and anything near the curb/sidewalk edge.
    if ((ob.x * side >= 0) || Math.abs(ob.x - state.x) < 2.2) {
      out.push(ob);
    }
  }
  if (Array.isArray(dynamicObstacles)) {
    for (let i = 0; i < dynamicObstacles.length; i += 1) {
      const ob = dynamicObstacles[i];
      if (!ob || (ob.id && ob.id === state.id)) continue;
      if (!Number.isFinite(ob.x) || !Number.isFinite(ob.z)) continue;
      out.push({
        kind: ob.kind || "pedestrian",
        id: ob.id || null,
        x: ob.x,
        z: ob.z,
        halfX: Number.isFinite(ob.halfX) ? ob.halfX : 0.24,
        halfZ: Number.isFinite(ob.halfZ) ? ob.halfZ : 0.24,
        radius: Number.isFinite(ob.radius) ? ob.radius : 0.26
      });
    }
  }
  if (Array.isArray(playerPos) && Number.isFinite(playerPos[0]) && Number.isFinite(playerPos[2])) {
    out.push({
      kind: "player",
      x: playerPos[0],
      z: playerPos[2],
      halfX: 0.30,
      halfZ: 0.30,
      radius: 0.32
    });
  }
  return out;
}

function pickClearLaneX(state, items, lookahead, pad) {
  const { cfg, side, innerDetourAbsX, outerAbsX, defaultLaneX, roadHalf } = state;
  const dir = state.direction;
  const zMin = Math.min(state.z - 0.15 * dir, state.z + lookahead * dir);
  const zMax = Math.max(state.z - 0.15 * dir, state.z + lookahead * dir);
  const nearMin = state.z - 0.30;
  const nearMax = state.z + 0.30;

  const candidates = [];
  const steps = 24;
  for (let i = 0; i <= steps; i += 1) {
    const absX = innerDetourAbsX + ((outerAbsX - innerDetourAbsX) * i) / steps;
    candidates.push(side * absX);
  }
  candidates.push(defaultLaneX, state.x);

  let bestX = null;
  let bestScore = Infinity;
  for (let i = 0; i < candidates.length; i += 1) {
    const cx = candidates[i];
    if (
      !isBoxListClear(items, cx, zMin, zMax, cfg.pedRadius, pad) ||
      !isBoxListClear(items, cx, nearMin, nearMax, cfg.pedRadius, pad)
    ) {
      continue;
    }
    const laneErr = cx - defaultLaneX;
    const prevErr = cx - state.prevTargetX;
    const gutterDepth = Math.max(0, (roadHalf - 0.10) - Math.abs(cx));
    let proximityPenalty = 0;
    for (let j = 0; j < items.length; j += 1) {
      const ob = items[j];
      const ez = ob.halfZ + cfg.pedRadius + pad;
      if (zMax <= ob.z - ez || zMin >= ob.z + ez) continue;
      const edgeDist = Math.abs(cx - ob.x) - (ob.halfX + cfg.pedRadius);
      if (edgeDist < 0.14) {
        const deficit = 0.14 - Math.max(0, edgeDist);
        proximityPenalty += deficit * deficit * 6.0;
      }
    }
    const score = 1.6 * laneErr * laneErr + 0.55 * prevErr * prevErr + 2.2 * gutterDepth + proximityPenalty;
    if (score < bestScore) {
      bestScore = score;
      bestX = cx;
    }
  }
  return bestX;
}

/**
 * Create a smooth sidewalk steering controller for one walking GLB pedestrian.
 * Uses damped, rate-bounded yaw, clear-lane preference, local obstacle detour
 * steering, and wide continuous end-of-block U-turns (zero mid-street resets).
 */
export function createGlbPedestrianSteerer({
  id = "glb-ped",
  side = -1,
  startX = null,
  startZ = 0,
  corridorMinZ = null,
  corridorMaxZ = null,
  initialDirection = -1,
  speed = 0.8,
  obstacles = null,
  config = null
} = {}) {
  const cfg = { ...PEDESTRIAN_STEER_DEFAULTS, ...(config || {}) };
  const obs = obstacles || collectSidewalkObstacles({});
  const resolvedSide = side < 0 ? -1 : 1;
  const defaultLaneX = resolvedSide * obs.defaultLaneAbsX;
  const outerAbsX = obs.facadeAbsX - cfg.pedRadius - cfg.wallMargin;
  // Keep walkers strictly inside the sidewalk (no stepping off the curb into the road).
  const innerDetourAbsX = Math.min(outerAbsX, obs.roadHalf + 0.14);
  const resolvedMinZ = Number.isFinite(corridorMinZ) ? corridorMinZ : obs.corridorMinZ;
  const resolvedMaxZ = Number.isFinite(corridorMaxZ) ? corridorMaxZ : obs.corridorMaxZ;
  const clampedZ = Math.max(
    resolvedMinZ + 0.35,
    Math.min(resolvedMaxZ - 0.35, Number.isFinite(startZ) ? startZ : 0)
  );
  const minX = resolvedSide < 0 ? -outerAbsX : innerDetourAbsX;
  const maxX = resolvedSide < 0 ? -innerDetourAbsX : outerAbsX;
  let spawnX = Number.isFinite(startX) ? Math.max(minX, Math.min(maxX, startX)) : defaultLaneX;

  const sameSide = (obs.items || []).filter(ob => ob.x * resolvedSide >= 0);
  if (!isBoxListClear(sameSide, spawnX, clampedZ - 0.35, clampedZ + 0.35, cfg.pedRadius, cfg.clearancePad)) {
    if (isBoxListClear(sameSide, defaultLaneX, clampedZ - 0.35, clampedZ + 0.35, cfg.pedRadius, cfg.clearancePad)) {
      spawnX = defaultLaneX;
    } else {
      const pushed = resolveSteerPushOut(spawnX, clampedZ, sameSide, cfg.pedRadius, resolvedSide, innerDetourAbsX, outerAbsX);
      spawnX = pushed.x;
    }
  }

  const direction = initialDirection >= 0 ? 1 : -1;
  const yaw = steerYawForVector(0, direction);
  return {
    id,
    side: resolvedSide,
    x: spawnX,
    z: clampedZ,
    yaw,
    direction,
    speed: Number.isFinite(speed) && speed > 0.1 ? speed : 0.8,
    defaultLaneX,
    smoothedTargetX: spawnX,
    prevTargetX: spawnX,
    turning: null,
    distance: 0,
    groundSpeed: 0,
    corridorMinZ: resolvedMinZ,
    corridorMaxZ: resolvedMaxZ,
    outerAbsX,
    innerDetourAbsX,
    roadHalf: obs.roadHalf,
    obstacles: obs,
    cfg
  };
}

/**
 * Advance one walking GLB pedestrian steering controller by `delta` seconds.
 * Keeps motion continuous with damped, rate-bounded yaw (no stop-and-spin,
 * no single-frame snaps, no mid-street disappearing or wrapping).
 */
export function stepGlbPedestrianSteerer(state, delta, { dynamicObstacles = null, playerPos = null } = {}) {
  if (!state) {
    return { x: 0, z: 0, yaw: 0, moved: 0, groundSpeed: 0, turning: false, direction: 1 };
  }
  const totalDt = Math.min(0.1, Math.max(0, Number.isFinite(delta) ? delta : 0));
  if (totalDt <= 0) {
    return {
      x: state.x,
      z: state.z,
      yaw: state.yaw,
      moved: 0,
      groundSpeed: 0,
      turning: Boolean(state.turning),
      direction: state.direction
    };
  }

  const startX = state.x;
  const startZ = state.z;
  const cfg = state.cfg || PEDESTRIAN_STEER_DEFAULTS;
  const items = collectRelevantObstacles(state, dynamicObstacles, playerPos);
  const steps = totalDt > 0.05 ? Math.ceil(totalDt / 0.05) : 1;
  const dt = totalDt / steps;

  for (let s = 0; s < steps; s += 1) {
    // Initiate a wide, damped U-turn at the far ends of the sidewalk corridor.
    if (
      !state.turning &&
      ((state.direction > 0 && state.z >= state.corridorMaxZ - 0.9) ||
        (state.direction < 0 && state.z <= state.corridorMinZ + 0.9))
    ) {
      const targetDirection = -state.direction;
      // Always arc away from the building wall toward the open curb side.
      const turnSign = state.side * (-state.direction);
      const targetYaw = steerYawForVector(0, targetDirection);
      let remaining = ((turnSign * (targetYaw - state.yaw)) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (remaining < 0.05 || remaining > Math.PI * 1.95) remaining = Math.PI;
      state.turning = { targetDirection, turnSign, targetYaw, remaining };
    }

    if (state.turning) {
      const turn = state.turning;
      const stepAngle = Math.min(turn.remaining, cfg.endTurnYawRate * dt);
      turn.remaining -= stepAngle;
      state.yaw = normalizeSteerAngle(state.yaw + turn.turnSign * stepAngle);

      const moveSpeed = state.speed * cfg.turnSpeedFactor;
      const fwdX = -Math.sin(state.yaw);
      const fwdZ = -Math.cos(state.yaw);
      const nextX = state.x + fwdX * moveSpeed * dt;
      const nextZ = state.z + fwdZ * moveSpeed * dt;
      const turnInnerAbsX = Math.max(state.innerDetourAbsX, state.roadHalf + 0.14);
      const pushed = resolveSteerPushOut(nextX, nextZ, items, cfg.pedRadius, state.side, Math.min(turnInnerAbsX, state.outerAbsX), state.outerAbsX);
      state.x = pushed.x;
      state.z = Math.max(state.corridorMinZ - 0.2, Math.min(state.corridorMaxZ + 0.2, pushed.z));

      if (turn.remaining <= 1e-4) {
        state.yaw = turn.targetYaw;
        state.direction = turn.targetDirection;
        state.turning = null;
        state.smoothedTargetX = state.x;
        state.prevTargetX = state.x;
      }
      continue;
    }

    // Normal walking: choose a clear sidewalk lane ahead with fallback tiers.
    let desiredX = pickClearLaneX(state, items, cfg.lookaheadDistance, cfg.clearancePad);
    if (desiredX === null) {
      desiredX = pickClearLaneX(state, items, cfg.shortLookaheadDistance, cfg.clearancePad);
    }
    if (desiredX === null) {
      desiredX = pickClearLaneX(state, items, cfg.shortLookaheadDistance, 0);
    }
    if (desiredX === null) {
      desiredX = state.defaultLaneX;
    }
    state.prevTargetX = desiredX;

    const latAlpha = 1 - Math.exp(-cfg.lateralSmoothRate * dt);
    state.smoothedTargetX += (desiredX - state.smoothedTargetX) * latAlpha;

    const rawSteerDx = state.smoothedTargetX - state.x;
    const steerDx = Math.abs(rawSteerDx) < 0.035 ? 0 : rawSteerDx;
    const steerDz = state.direction * cfg.carrotDistance;
    const desiredYaw = steerYawForVector(steerDx, steerDz);
    const yawDiff = normalizeSteerAngle(desiredYaw - state.yaw);
    const damped = yawDiff * (1 - Math.exp(-cfg.yawDamping * dt));
    const maxStep = cfg.maxYawRate * dt;
    state.yaw = normalizeSteerAngle(state.yaw + Math.max(-maxStep, Math.min(maxStep, damped)));

    const fwdX = -Math.sin(state.yaw);
    const fwdZ = -Math.cos(state.yaw);
    const speedScale = Math.max(0.68, Math.cos(Math.min(Math.PI * 0.45, Math.abs(yawDiff))));
    const moveSpeed = state.speed * speedScale;
    const nextX = state.x + fwdX * moveSpeed * dt;
    const nextZ = state.z + fwdZ * moveSpeed * dt;
    const pushed = resolveSteerPushOut(
      nextX,
      nextZ,
      items,
      cfg.pedRadius,
      state.side,
      state.innerDetourAbsX,
      state.outerAbsX
    );
    state.x = pushed.x;
    state.z = pushed.z;
  }

  const moved = Math.hypot(state.x - startX, state.z - startZ);
  state.distance += moved;
  if (state.distance > 4096) state.distance -= 4096;
  state.groundSpeed = totalDt > 1e-6 ? moved / totalDt : 0;

  return {
    x: state.x,
    z: state.z,
    yaw: state.yaw,
    moved,
    groundSpeed: state.groundSpeed,
    turning: Boolean(state.turning),
    direction: state.direction
  };
}
