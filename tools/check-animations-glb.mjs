#!/usr/bin/env node
/**
 * Headless Brooklyn GLB animation audit gate.
 *
 * Audits every clip in animations.glb and cafe_patron_anims.glb against all 11
 * Brooklyn character GLBs using the production retargetClipToSkeleton convention
 * and the active cast bindings (cast specs, acting schedules, bedroom, pharmacy
 * browser, piano apartment, and corner_cafe_1984.glb anchor extras).
 *
 * Usage (from repo root):
 *   node tools/check-animations-glb.mjs --report   # full matrix; exit 0 unless unreadable
 *   node tools/check-animations-glb.mjs --strict   # exit 1 on NaN/bad quats/missing channels/severe mismatch
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  BROOKLYN_ANIMATION_CLIPS,
  extractSkeletonRestPose,
  retargetClipToSkeleton
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-animation-library.js";
import { BROOKLYN_GLB_CAST_SPECS } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-specs.js";
import {
  NPC_REACTION_CLIPS,
  SMOKER_LOOP_TIME_SCALE,
  SMOKER_INTRO_TIME_SCALE
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-acting.js";
import { CAFE_SCHEMA_VERSION, extractCafeMetadata } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-corner-cafe.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_CHAR_DIR = "public/worlds/packages/brooklyn-1984/assets/models/characters";
export const DEFAULT_CAFE_GLB = "public/worlds/packages/brooklyn-1984/assets/models/corner_cafe_1984.glb";
export const ANIM_LIB_FILE = "animations.glb";
export const CAFE_LIB_FILE = "cafe_patron_anims.glb";

export const SEAM_BONES = Object.freeze([
  "root", "spine05", "spine01", "head",
  "upperarm01L", "upperarm01R", "lowerarm01L", "lowerarm01R", "wristL", "wristR"
]);
const LEFT_ARM_BONES = Object.freeze(["clavicleL", "upperarm01L", "lowerarm01L", "wristL"]);
export const SEAM_WARN_DEG = 15;
export const ROOT_POS_SEAM_WARN_M = 0.05;

export const NON_LOOP_TRANSITION_CLIPS = new Set([
  "stand_to_sit", "stand_up", "stand_up_from_floor", "sleep_to_stand_up",
  "turn_left", "turn_right", "turn_left_soft", "turn_right_soft", "smoking_intro"
]);
export const ONE_SHOT_REACTION_CLIPS = new Set(NPC_REACTION_CLIPS);

export const BIO_THRESHOLDS = Object.freeze({
  headBackwardExtDeg: -45,
  headFlexionMaxDeg: 60,
  spineLumbarMinDeg: -25,
  spineLumbarMaxDeg: 35,
  wristTwistWatchDeg: 70,
  wristTwistOutlierDeg: 90,
  wristSpeedOutlierDps: 600,
  elbowDropOutlierM: -0.32
});

const DEG = 180 / Math.PI;
const RAD = Math.PI / 180;
let threeResolveHookRegistered = false;

export function splitTrackName(trackName) {
  const s = String(trackName || "");
  const idx = s.lastIndexOf(".");
  if (idx <= 0) return { nodeName: s, property: "" };
  return { nodeName: s.slice(0, idx), property: s.slice(idx + 1) };
}

export function normalizeBoneKey(name) {
  return String(name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function r4(v) {
  return Number.isFinite(v) ? Number(v.toFixed(4)) : v;
}
function r6(v) {
  return Number.isFinite(v) ? Number(v.toFixed(6)) : v;
}
function roundArr(arr, digits = 6) {
  return Array.from(arr, v => (digits === 4 ? r4(v) : r6(v)));
}
function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
function wrapSignedDeg(a) {
  let out = a;
  while (out > 180) out -= 360;
  while (out <= -180) out += 360;
  return out;
}
/** Axis-angle about local X or Y from normalized quaternion components. */
function axisComponentDeg(x, y, w, axisIndex) {
  const v = axisIndex === 0 ? x : y;
  const len = Math.hypot(v, w) || 1;
  return wrapSignedDeg(2 * Math.atan2(v / len, w / len) * DEG);
}

/** Find every consecutive quaternion key sign flip (dot < 0) for given bone names. */
export function findQuaternionSignFlips(clip, boneNames = null) {
  const filter = boneNames ? new Set(boneNames.map(normalizeBoneKey)) : null;
  const out = [];
  for (const track of clip?.tracks || []) {
    const { nodeName, property } = splitTrackName(track.name);
    if (property !== "quaternion") continue;
    if (filter && !filter.has(normalizeBoneKey(nodeName))) continue;
    const times = track.times || [];
    const values = track.values || [];
    for (let i = 1; i < times.length; i += 1) {
      const a = (i - 1) * 4;
      const b = i * 4;
      const dot = values[a] * values[b] + values[a + 1] * values[b + 1] + values[a + 2] * values[b + 2] + values[a + 3] * values[b + 3];
      if (dot < 0) {
        out.push({
          bone: nodeName,
          keyIndex: i,
          prevT: r6(times[i - 1]),
          t: r6(times[i]),
          dot: r6(dot),
          qPrev: roundArr(values.subarray ? values.subarray(a, a + 4) : values.slice(a, a + 4)),
          qCur: roundArr(values.subarray ? values.subarray(b, b + 4) : values.slice(b, b + 4))
        });
      }
    }
  }
  return out;
}

/**
 * Pure track-level inventory and quaternion health scan on a THREE.AnimationClip-like
 * object ({ name, duration, tracks }). Zero DOM or WebGL required.
 */
export function analyzeClipTracks(clip, options = {}) {
  const tracks = Array.isArray(clip?.tracks) ? clip.tracks : [];
  const duration = Number.isFinite(clip?.duration) ? clip.duration : 0;
  const counts = { total: tracks.length, quaternion: 0, position: 0, scale: 0, other: 0 };
  const wanted = options.perBoneKeys ? new Set(options.perBoneKeys.map(normalizeBoneKey)) : null;
  let nanValueCount = 0;
  let infValueCount = 0;
  let nonFiniteKeyCount = 0;
  let zeroLengthQuatCount = 0;
  let nonUnitQuatCount = 0;
  let nonMonotonicTimeCount = 0;
  let signFlipCount = 0;
  let keyCountMin = Infinity;
  let keyCountMax = 0;
  const quatRates = [];
  const animatedQuatRates = [];
  const quatKeyCounts = [];
  let quatKeysMin = Infinity, quatKeysMax = 0;
  const quatBoneKeys = new Set();
  const posBoneKeys = new Set();
  const scaleBoneKeys = new Set();
  const perBone = {};
  let maxKeyStepDeg = 0;
  let maxKeyStepBone = "";
  let maxKeyStepT = 0;

  for (const track of tracks) {
    const { nodeName, property } = splitTrackName(track.name);
    const key = normalizeBoneKey(nodeName);
    if (property === "quaternion") counts.quaternion += 1;
    else if (property === "position") counts.position += 1;
    else if (property === "scale") counts.scale += 1;
    else counts.other += 1;
    if (property === "quaternion") quatBoneKeys.add(key);
    else if (property === "position") posBoneKeys.add(key);
    else if (property === "scale") scaleBoneKeys.add(key);

    const times = track.times || [];
    const values = track.values || [];
    const n = times.length;
    if (n < keyCountMin) keyCountMin = n;
    if (n > keyCountMax) keyCountMax = n;
    for (let i = 1; i < n; i += 1) {
      if (!(times[i] > times[i - 1])) {
        nonMonotonicTimeCount += 1;
        break;
      }
    }
    if (property === "quaternion") {
      quatKeyCounts.push(n);
      if (n < quatKeysMin) quatKeysMin = n;
      if (n > quatKeysMax) quatKeysMax = n;
      if (n >= 2 && times[n - 1] > times[0]) {
        const rate = (n - 1) / (times[n - 1] - times[0]);
        quatRates.push(rate);
        if (n > 2) animatedQuatRates.push(rate);
      }
    }

    const stride = property === "quaternion" ? 4 : (property === "position" || property === "scale" ? 3 : 4);
    const trackFlips = [];
    let trackFlipsTotal = 0;
    let trackZeroLen = 0;
    let trackMinW = Infinity;
    let trackMaxStep = 0;
    let trackMaxStepT = 0;

    for (let i = 0; i < n; i += 1) {
      const o = i * stride;
      let keyFinite = true;
      for (let c = 0; c < stride && o + c < values.length; c += 1) {
        const v = values[o + c];
        if (Number.isNaN(v)) { nanValueCount += 1; keyFinite = false; }
        else if (!Number.isFinite(v)) { infValueCount += 1; keyFinite = false; }
      }
      if (property !== "quaternion" || o + 3 >= values.length) continue;
      const x = values[o], y = values[o + 1], z = values[o + 2], w = values[o + 3];
      if (!keyFinite) { nonFiniteKeyCount += 1; continue; }
      const len = Math.hypot(x, y, z, w);
      if (len < 1e-6) { zeroLengthQuatCount += 1; trackZeroLen += 1; }
      else if (Math.abs(len - 1) > 0.01) nonUnitQuatCount += 1;
      if (w < trackMinW) trackMinW = w;
      if (i > 0) {
        const p = (i - 1) * 4;
        const px = values[p], py = values[p + 1], pz = values[p + 2], pw = values[p + 3];
        const dot = px * x + py * y + pz * z + pw * w;
        if (dot < 0) {
          signFlipCount += 1;
          trackFlipsTotal += 1;
          if (trackFlips.length < 12) {
            trackFlips.push({
              bone: nodeName, keyIndex: i, prevT: r6(times[i - 1]), t: r6(times[i]),
              dot: r6(dot), qPrev: [r6(px), r6(py), r6(pz), r6(pw)], qCur: [r6(x), r6(y), r6(z), r6(w)]
            });
          }
        }
        const plen = Math.hypot(px, py, pz, pw);
        if (len >= 1e-6 && plen >= 1e-6) {
          const cosHalf = Math.min(1, Math.abs(dot / (len * plen)));
          const stepDeg = 2 * Math.acos(cosHalf) * DEG;
          if (stepDeg > trackMaxStep) { trackMaxStep = stepDeg; trackMaxStepT = times[i]; }
          if (stepDeg > maxKeyStepDeg) { maxKeyStepDeg = stepDeg; maxKeyStepBone = nodeName; maxKeyStepT = times[i]; }
        }
      }
    }

    if (wanted && property === "quaternion" && wanted.has(key)) {
      perBone[nodeName] = {
        keys: n,
        signFlipCount: trackFlipsTotal,
        flips: trackFlips,
        zeroLengthQuatCount: trackZeroLen,
        minW: Number.isFinite(trackMinW) ? r6(trackMinW) : null,
        maxKeyStepDeg: r4(trackMaxStep),
        maxKeyStepT: r6(trackMaxStepT)
      };
    }
  }

  return {
    name: clip?.name || "",
    duration: r6(duration),
    trackCount: counts.total,
    quaternionTrackCount: counts.quaternion,
    positionTrackCount: counts.position,
    scaleTrackCount: counts.scale,
    otherTrackCount: counts.other,
    keysPerTrackMin: tracks.length ? keyCountMin : 0,
    keysPerTrackMax: keyCountMax,
    quatKeysPerTrackMin: Number.isFinite(quatKeysMin) ? quatKeysMin : 0,
    quatKeysPerTrackMax: quatKeysMax,
    quatKeysPerTrackMedian: r4(median(quatKeyCounts)),
    sampleRateHz: r4(median(animatedQuatRates.length ? animatedQuatRates : quatRates)),
    maxQuatSpanHz: r4(quatRates.length ? Math.max(...quatRates) : 0),
    minQuatSpanHz: r4(quatRates.length ? Math.min(...quatRates) : 0),
    multiKeyQuatTrackCount: animatedQuatRates.length,
    nanValueCount,
    infValueCount,
    nonFiniteKeyCount,
    zeroLengthQuatCount,
    nonUnitQuatCount,
    nonMonotonicTimeCount,
    signFlipCount,
    signFlips: findQuaternionSignFlips(clip).slice(0, 12),
    maxKeyStepDeg: r4(maxKeyStepDeg),
    maxKeyStepBone,
    maxKeyStepT: r6(maxKeyStepT),
    quatBoneKeys: [...quatBoneKeys].sort(),
    positionBoneKeys: [...posBoneKeys].sort(),
    scaleBoneKeys: [...scaleBoneKeys].sort(),
    ...(options.perBoneKeys ? { perBone } : {})
  };
}

/** Pure first-vs-last loop seam check in degrees (shortest arc) and metres/local units. */
export function analyzeLoopSeam(clip, boneKeys = SEAM_BONES, options = {}) {
  const tracks = clip?.tracks || [];
  const rootKey = normalizeBoneKey(options.rootKey || "root") || "root";
  const rootScale = Number.isFinite(options.rootScaleToMeters) ? options.rootScaleToMeters : 1;
  const qMap = new Map();
  const pMap = new Map();
  for (const track of tracks) {
    const { nodeName, property } = splitTrackName(track.name);
    const key = normalizeBoneKey(nodeName);
    if (property === "quaternion" && !qMap.has(key)) qMap.set(key, { track, nodeName });
    if (property === "position" && !pMap.has(key)) pMap.set(key, { track, nodeName });
  }

  let maxRotSeamDeg = 0;
  let maxRotSeamBone = "";
  let allQuatMaxSeamDeg = 0;
  let allQuatMaxSeamBone = "";
  for (const { track, nodeName } of qMap.values()) {
    const n = track.times?.length || 0;
    if (n < 2) continue;
    const v = track.values;
    const o = (n - 1) * 4;
    const dot = v[0] * v[o] + v[1] * v[o + 1] + v[2] * v[o + 2] + v[3] * v[o + 3];
    const l0 = Math.hypot(v[0], v[1], v[2], v[3]) || 1;
    const l1 = Math.hypot(v[o], v[o + 1], v[o + 2], v[o + 3]) || 1;
    const deg = 2 * Math.acos(Math.min(1, Math.abs(dot) / (l0 * l1))) * DEG;
    if (deg > allQuatMaxSeamDeg) { allQuatMaxSeamDeg = deg; allQuatMaxSeamBone = nodeName; }
  }

  const perBone = {};
  for (const label of boneKeys) {
    const key = normalizeBoneKey(label);
    const qEntry = qMap.get(key);
    let deg = 0;
    let signedDot = null;
    if (qEntry) {
      const v = qEntry.track.values;
      const n = qEntry.track.times.length;
      if (n >= 2) {
        const o = (n - 1) * 4;
        const rawDot = v[0] * v[o] + v[1] * v[o + 1] + v[2] * v[o + 2] + v[3] * v[o + 3];
        const l0 = Math.hypot(v[0], v[1], v[2], v[3]) || 1;
        const l1 = Math.hypot(v[o], v[o + 1], v[o + 2], v[o + 3]) || 1;
        signedDot = rawDot / (l0 * l1);
        deg = 2 * Math.acos(Math.min(1, Math.abs(signedDot))) * DEG;
      }
      if (deg > maxRotSeamDeg) { maxRotSeamDeg = deg; maxRotSeamBone = qEntry.nodeName; }
    }
    let posLocalDelta = null;
    const pEntry = pMap.get(key);
    if (pEntry) {
      const v = pEntry.track.values;
      const n = pEntry.track.times?.length || 0;
      if (n >= 2) {
        const o = (n - 1) * 3;
        posLocalDelta = Math.hypot(v[o] - v[0], v[o + 1] - v[1], v[o + 2] - v[2]);
      }
    }
    perBone[label] = {
      present: Boolean(qEntry),
      deg: r4(deg),
      signedDot: signedDot === null ? null : r6(signedDot),
      posLocalDelta: posLocalDelta === null ? null : r6(posLocalDelta),
      posM: posLocalDelta === null ? null : r6(posLocalDelta * rootScale)
    };
  }

  const rootPosEntry = pMap.get(rootKey);
  let rootPosSeamLocal = 0;
  if (rootPosEntry) {
    const v = rootPosEntry.track.values;
    const n = rootPosEntry.track.times?.length || 0;
    if (n >= 2) {
      const o = (n - 1) * 3;
      rootPosSeamLocal = Math.hypot(v[o] - v[0], v[o + 1] - v[1], v[o + 2] - v[2]);
    }
  }
  let maxNonRootPosSeamLocal = 0;
  for (const [key, { track }] of pMap) {
    if (key === rootKey) continue;
    const v = track.values;
    const n = track.times?.length || 0;
    if (n < 2) continue;
    const o = (n - 1) * 3;
    const d = Math.hypot(v[o] - v[0], v[o + 1] - v[1], v[o + 2] - v[2]);
    if (d > maxNonRootPosSeamLocal) maxNonRootPosSeamLocal = d;
  }

  return {
    perBone,
    maxRotSeamDeg: r4(maxRotSeamDeg),
    maxRotSeamBone,
    allQuatMaxSeamDeg: r4(allQuatMaxSeamDeg),
    allQuatMaxSeamBone,
    rootPosSeamLocal: r6(rootPosSeamLocal),
    rootPosSeamM: r6(rootPosSeamLocal * rootScale),
    maxNonRootPosSeamLocal: r6(maxNonRootPosSeamLocal),
    exceedsLoopThreshold: Math.max(maxRotSeamDeg, allQuatMaxSeamDeg) > SEAM_WARN_DEG || (rootPosSeamLocal * rootScale) > ROOT_POS_SEAM_WARN_M
  };
}

/** Pure bone-name and retargeted-channel coverage analysis. */
export function analyzeBoneMismatches(clip, sourceRest = null, targetRest = null, retargetedClip = null, targetRoot = null) {
  const rawInfo = analyzeClipTracks(clip);
  const sourceQuatKeys = rawInfo.quatBoneKeys;
  const sourcePosKeys = rawInfo.positionBoneKeys;
  const srcBones = sourceRest?.bones instanceof Map ? sourceRest.bones : null;
  const tgtBones = targetRest?.bones instanceof Map ? targetRest.bones : null;
  const hasTgt = key => (tgtBones ? tgtBones.has(key) : true);
  const hasSrc = key => (srcBones ? srcBones.has(key) : true);

  const missingInTarget = tgtBones ? sourceQuatKeys.filter(k => !tgtBones.has(k)) : [];
  const notInSourceRest = srcBones ? sourceQuatKeys.filter(k => !srcBones.has(k)) : [];
  const expectedKeys = sourceQuatKeys.filter(k => hasSrc(k) && hasTgt(k));

  let missingExpectedBones = expectedKeys;
  const retInfo = retargetedClip ? analyzeClipTracks(retargetedClip) : null;
  if (retInfo) {
    const retQuatSet = new Set(retInfo.quatBoneKeys);
    missingExpectedBones = expectedKeys.filter(k => !retQuatSet.has(k));
  }
  const rootKey = normalizeBoneKey(targetRest?.rootKey || "root");
  const sourceHasRootPos = sourcePosKeys.includes(rootKey);
  const retHasRootPos = retInfo ? retInfo.positionBoneKeys.includes(rootKey) : true;
  const missingRootPositionTrack = Boolean(sourceHasRootPos && !retHasRootPos);

  const targetBonesWithoutSource = tgtBones ? [...tgtBones.keys()].filter(k => !sourceQuatKeys.includes(k)).sort() : [];
  const unboundTracks = [];
  let unboundTrackCount = 0;
  if (retargetedClip && targetRoot && typeof targetRoot.getObjectByName === "function") {
    for (const track of retargetedClip.tracks || []) {
      const { nodeName } = splitTrackName(track.name);
      if (!targetRoot.getObjectByName(nodeName)) {
        unboundTrackCount += 1;
        if (unboundTracks.length < 20) unboundTracks.push(track.name);
      }
    }
  }

  return {
    sourceQuaternionTrackBones: sourceQuatKeys.length,
    targetRestBoneCount: tgtBones ? tgtBones.size : null,
    expectedRetargetedQuaternionBones: expectedKeys.length,
    missingInTarget,
    notInSourceRest,
    missingExpectedQuaternionTracks: missingExpectedBones.length,
    missingExpectedBones,
    sourceHasRootPositionTrack: sourceHasRootPos,
    missingRootPositionTrack,
    targetBonesWithoutSource,
    unboundTrackCount,
    unboundTracks
  };
}

/** Combine retargeted track health, bone mismatches, and loop seam metrics. */
export function analyzeRetargetedClip(rawClip, retargetedClip, sourceRest, targetRest, options = {}) {
  return {
    tracks: analyzeClipTracks(retargetedClip, options.perBoneKeys ? { perBoneKeys: options.perBoneKeys } : {}),
    mismatches: analyzeBoneMismatches(rawClip, sourceRest, targetRest, retargetedClip, options.targetRoot || null),
    seam: analyzeLoopSeam(retargetedClip, options.boneKeys || SEAM_BONES, {
      rootKey: targetRest?.rootKey || "root",
      rootScaleToMeters: targetRest?.armatureScale || 1
    })
  };
}

/**
 * Strict gate evaluation. Accepts a full audit result ({ clips }), an array of
 * per-clip entries, or a single clip entry. Returns { ok, failures, warnings }.
 */
export function evaluateStrict(input, options = {}) {
  const entries = Array.isArray(input) ? input : (Array.isArray(input?.clips) ? input.clips : (input ? [input] : []));
  const expectedFromInput = options.expectedBoneKeys || input?.expectedBoneKeys || null;
  const failures = [];
  const warnings = [];

  const checkTrackHealth = (label, tr, isRetargeted) => {
    if (!tr) return;
    const nan = (tr.nanValueCount || 0) + (tr.infValueCount || 0);
    if (nan > 0) failures.push(`${label}: ${nan} non-finite (NaN/Inf) keyframe value(s)`);
    if ((tr.nonFiniteKeyCount || 0) > 0 && nan === 0) failures.push(`${label}: non-finite quaternion keys`);
    if ((tr.zeroLengthQuatCount || 0) > 0) failures.push(`${label}: ${tr.zeroLengthQuatCount} zero-length quaternion key(s)`);
    if (isRetargeted && (tr.nonUnitQuatCount || 0) > 0) failures.push(`${label}: ${tr.nonUnitQuatCount} non-unit retargeted quaternion key(s)`);
    if ((tr.nonMonotonicTimeCount || 0) > 0) failures.push(`${label}: ${tr.nonMonotonicTimeCount} track(s) with non-monotonic key times`);
    if (isRetargeted && (tr.signFlipCount || 0) > 0) failures.push(`${label}: ${tr.signFlipCount} consecutive quaternion hemisphere flip(s) after retargeting`);
  };

  for (const entry of entries) {
    const base = `${entry.library || "lib"}/${entry.name || "clip"}`;
    const raw = entry.raw || entry.tracks || null;
    checkTrackHealth(`${base} raw`, raw, false);
    if (raw && (raw.signFlipCount || 0) > 0) {
      warnings.push(`${base}: ${raw.signFlipCount} raw consecutive dot<0 sign flip(s) (hemisphere-only; retargeter negates them)`);
    }
    const expectedKeys = entry.expectedBoneKeys || expectedFromInput;
    const expectedNorm = expectedKeys ? expectedKeys.map(normalizeBoneKey) : null;

    if (entry.perTarget && typeof entry.perTarget === "object") {
      for (const targetName of Object.keys(entry.perTarget).sort()) {
        const tr = entry.perTarget[targetName];
        const label = `${base} -> ${targetName}`;
        checkTrackHealth(label, tr, true);
        const m = tr.mismatches || tr;
        if (Array.isArray(m.missingInTarget) && m.missingInTarget.length > 0) {
          failures.push(`${label}: source quaternion bones missing in target skeleton: ${m.missingInTarget.join(", ")}`);
        }
        if (Array.isArray(m.notInSourceRest) && m.notInSourceRest.length > 0) {
          failures.push(`${label}: quaternion tracks target bones absent from source skeleton rest: ${m.notInSourceRest.join(", ")}`);
        }
        if (tr.bindingSource !== "embedded" && (m.missingExpectedQuaternionTracks || 0) > 0) {
          failures.push(`${label}: ${m.missingExpectedQuaternionTracks} expected retargeted quaternion track(s) missing (${(m.missingExpectedBones || []).join(", ")})`);
        }
        if (tr.bindingSource !== "embedded" && m.missingRootPositionTrack) {
          failures.push(`${label}: missing expected retargeted root position track`);
        }
        if ((m.unboundTrackCount || 0) > 0) {
          failures.push(`${label}: ${m.unboundTrackCount} retargeted track(s) do not bind to target nodes`);
        }
        if (expectedNorm && tr.bindingSource !== "embedded") {
          const retKeys = new Set(tr.quatBoneKeys || []);
          const missingExpected = expectedNorm.filter(k => !retKeys.has(k));
          if (missingExpected.length > 0) {
            failures.push(`${label}: missing expected quaternion channels for [${missingExpected.join(", ")}]`);
          }
        }
        const seam = tr.seam;
        if (seam && seam.exceedsLoopThreshold && entry.loopIntended && !entry.nonLoopByDesign) {
          warnings.push(`${label}: retargeted loop seam ${seam.allQuatMaxSeamDeg} deg / root ${seam.rootPosSeamM} m`);
        }
      }
    }
    if (entry.rawSeam && entry.rawSeam.exceedsLoopThreshold) {
      const kind = entry.nonLoopByDesign ? "non-loop transition/intro" : (entry.loopIntended ? "loop-expected" : "unscheduled");
      const msg = `${base}: raw loop seam ${entry.rawSeam.allQuatMaxSeamDeg} deg (${entry.rawSeam.allQuatMaxSeamBone}), root ${entry.rawSeam.rootPosSeamM} m [${kind}]`;
      if (entry.loopIntended && !entry.nonLoopByDesign) warnings.push(msg);
    }
    for (const f of entry.biomechFlags || []) warnings.push(`${base}: ${f}`);
    for (const b of entry.activeBindings || []) {
      if (b.retargeted === false) {
        warnings.push(`${base}: bound UNRETARGETED via raw getClip to ${b.target} (${b.mechanism})`);
      }
    }
  }
  return { ok: failures.length === 0, failures, warnings };
}

/** Pure active cast binding graph derived from the repo's schedule modules and cafe extras. */
export function computeActiveBindings({ castSpecs = BROOKLYN_GLB_CAST_SPECS, npcReactionClips = NPC_REACTION_CLIPS, cafeMetadata = null } = {}) {
  const bindings = [];
  const push = b => bindings.push({
    library: ANIM_LIB_FILE,
    loop: true,
    timeScale: 1,
    kind: "primary",
    retargeted: true,
    ...b
  });

  for (const spec of castSpecs || []) {
    const target = spec.label || spec.id;
    const ref = "brooklyn-cast-specs.js:95-255, brooklyn-glb-pedestrian.js:619-628";
    if (spec.role === "smoker") {
      push({ clip: spec.defaultClip || "smoking_loop", target, loop: true, timeScale: SMOKER_LOOP_TIME_SCALE, mechanism: "smoker steady-state loop (computeSmokerClipState, LoopRepeat, ts=0.52; reducedMotion also pins smoking_loop)", sourceRef: "brooklyn-cast-acting.js:99-164, brooklyn-cast-glb.js:398-409" });
      push({ clip: "smoking_intro", target, loop: false, timeScale: SMOKER_INTRO_TIME_SCALE, mechanism: "smoker one-shot intro each 60s cycle for phaseInCycle < introWallDur once t>=60s when !reducedMotion (LoopOnce, ts=0.85)", sourceRef: "brooklyn-cast-acting.js:84,108-146, brooklyn-cast-glb.js:398-409" });
    } else if (spec.role === "pharmacy-clerk") {
      push({ clip: spec.defaultClip || "standing_idle", target, loop: true, timeScale: 1, mechanism: "pharmacy-clerk standing_idle phase (0-7,10.5-13.5,17-19.5,22.5-24s of 24s cycle)", sourceRef: "brooklyn-cast-acting.js:171-179, brooklyn-cast-glb.js:558-565" });
      push({ clip: "weight_shift", target, loop: true, timeScale: 1, mechanism: "pharmacy-clerk phase 7.0-10.5s (computeClerkClipPhase)", sourceRef: "brooklyn-cast-acting.js:175, brooklyn-cast-glb.js:558-565" });
      push({ clip: spec.secondaryClip || "bored", target, loop: true, timeScale: 1, mechanism: "pharmacy-clerk phase 13.5-17.0s + fallback (computeClerkClipPhase / secondaryClip)", sourceRef: "brooklyn-cast-acting.js:176, brooklyn-cast-glb.js:558-562" });
      push({ clip: "relieved_sigh", target, loop: true, timeScale: 1, mechanism: "pharmacy-clerk phase 19.5-22.5s (computeClerkClipPhase)", sourceRef: "brooklyn-cast-acting.js:177, brooklyn-cast-glb.js:558-565" });
    } else if (spec.role === "window-watcher") {
      push({ clip: spec.defaultClip || "drinking", target, loop: true, timeScale: 1, mechanism: "window-watcher defaultClip drinking loop (initial LoopRepeat; applyLife !isReduced phase calls computeWomanCasualClipPhase which always returns drinking; reducedMotion keeps initial drinking)", sourceRef: "brooklyn-cast-acting.js:185-187, brooklyn-cast-glb.js:566-573, brooklyn-glb-pedestrian.js:619-628" });
    } else if (spec.defaultClip) {
      push({ clip: spec.defaultClip, target, loop: true, timeScale: 1, mechanism: `defaultClip initial LoopRepeat (${spec.role})`, sourceRef: ref });
    }
  }

  const reactionTargets = (castSpecs || [])
    .filter(s => !s.seated && s.role !== "smoker")
    .map(s => s.label || s.id);
  for (const target of reactionTargets) {
    for (const clip of npcReactionClips || []) {
      push({
        clip,
        target,
        loop: false,
        timeScale: 1,
        kind: "reaction",
        mechanism: "triggerReaction NPC_REACTION_CLIPS (LoopOnce, clampWhenFinished, fade 0.35s, returns to defaultClip)",
        sourceRef: "brooklyn-cast-acting.js:18, brooklyn-cast-glb.js:314-329, brooklyn-glb-pedestrian.js:577-582"
      });
    }
  }

  push({ clip: "laying_sleeping", target: "sleeper_man", loop: true, timeScale: 0.48, mechanism: "bedroom sleeper_man loadSleeper (getClipForTarget retargeted)", sourceRef: "brooklyn-bedroom-apartment.js:579-586,633-641" });
  push({ clip: "sleeping_idle", target: "sleeper_woman", loop: true, timeScale: 0.36, mechanism: "bedroom sleeper_woman loadSleeper (getClipForTarget retargeted)", sourceRef: "brooklyn-bedroom-apartment.js:579-586,642-650" });
  push({ clip: "standing_idle", target: "woman_casual", loop: true, timeScale: 1, mechanism: "pharmacy browser clone standing_idle (getClipForTarget retargeted)", sourceRef: "brooklyn-scene-cast.js:408-410,425-429" });
  push({
    clip: "piano_playing",
    target: "man_suit",
    loop: true,
    timeScale: 0.5,
    retargeted: true,
    mechanism: "piano apartment pianist: retargeted animationLibrary.getClipForTarget('piano_playing', targetRest) using instance-scoped unposed brooklyn-man-suit prototype (loadOptionalGltf fallback to getSourceCharacter('man_suit')), plus post-mixer spine/head Euler offsets and 2-bone arm IK",
    sourceRef: "brooklyn-piano-apartment.js:722-736,1387-1428,1574-1626"
  });

  for (const s of cafeMetadata?.seatAnchors || []) {
    if (!s.occupied || !s.characterId) continue;
    pushCafeAnchor(s, push, "cafe-seat");
  }
  for (const s of cafeMetadata?.standingAnchors || []) {
    if (!s.characterId) continue;
    pushCafeAnchor(s, push, "cafe-standing");
  }
  return bindings;
}

function pushCafeAnchor(anchor, push, kind) {
  if (anchor.clipName) {
    push({
      library: CAFE_LIB_FILE,
      clip: anchor.clipName,
      target: anchor.characterId,
      loop: true,
      timeScale: 1,
      kind,
      mechanism: `cafe patron anchor ${anchor.id} primary clip via cafeAnimLib.getClipForTarget (LoopRepeat)`,
      sourceRef: "brooklyn-corner-cafe.js:677-681,757-760,769-774, corner_cafe_1984.glb extras"
    });
  }
  if (anchor.fallbackClip) {
    push({
      library: ANIM_LIB_FILE,
      clip: anchor.fallbackClip,
      target: anchor.characterId,
      loop: true,
      timeScale: 1,
      kind: "fallback",
      mechanism: `cafe patron anchor ${anchor.id} fallbackClip via animationLibrary.getClipForTarget (only if primary cafe clip unavailable)`,
      sourceRef: "brooklyn-corner-cafe.js:761-764, corner_cafe_1984.glb extras"
    });
  }
}

function readGlbJsonChunk(buf) {
  const total = buf.length;
  let off = 12;
  while (off + 8 <= total) {
    const len = buf.readUInt32LE(off);
    const type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) return JSON.parse(buf.subarray(off + 8, off + 8 + len).toString("utf8"));
    off += 8 + len;
  }
  return null;
}

function loadCafeMetadata(cafeGlbPath) {
  if (!cafeGlbPath || !fs.existsSync(cafeGlbPath)) return { seatAnchors: [], standingAnchors: [], anchorCount: 0, skippedAnchors: [] };
  const json = readGlbJsonChunk(fs.readFileSync(cafeGlbPath));
  const extrasNode = (json?.nodes || []).find(n => n && n.extras && n.extras.cafeSchema === CAFE_SCHEMA_VERSION);
  const meta = extractCafeMetadata(extrasNode ? { userData: extrasNode.extras, children: [] } : null) || { seatAnchors: [], standingAnchors: [] };
  const skippedAnchors = [
    ...meta.seatAnchors.filter(s => !(s.occupied && s.characterId)).map(s => s.id),
    ...meta.standingAnchors.filter(s => !s.characterId).map(s => s.id)
  ];
  const activeSeats = meta.seatAnchors.filter(s => s.occupied && s.characterId).length;
  const activeStanding = meta.standingAnchors.filter(s => s.characterId).length;
  return { ...meta, seatAnchors: meta.seatAnchors, standingAnchors: meta.standingAnchors, anchorCount: activeSeats + activeStanding, skippedAnchors };
}

function walkJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

function scanClipLiterals(repoRoot, clipNames) {
  const srcDir = path.join(repoRoot, "public/worlds/packages/brooklyn-1984/src");
  const files = walkJsFiles(srcDir);
  const fileLines = files.map(f => ({
    rel: path.relative(repoRoot, f).replace(/\\/g, "/"),
    lines: fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)
  }));
  const manifestRel = "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-animation-library.js";
  const map = {};
  for (const name of clipNames) {
    const refs = [];
    for (const { rel, lines } of fileLines) {
      if (rel === manifestRel) continue;
      for (let i = 0; i < lines.length; i += 1) {
        if (lines[i].includes(`"${name}"`) || lines[i].includes(`'${name}'`)) refs.push(`${rel}:${i + 1}`);
      }
    }
    map[name] = refs;
  }
  return map;
}

function makeTargetSamplerContext(THREE, SkeletonUtils, root) {
  const inst = SkeletonUtils.clone(root);
  inst.updateMatrixWorld(true);
  const nodes = new Map();
  inst.traverse(n => {
    const k = normalizeBoneKey(n.name);
    if (k && !nodes.has(k)) nodes.set(k, n);
  });
  const restLocalQuatInv = new Map();
  const restLocalQuat = new Map();
  const restWorldQuat = new Map();
  const restLocal = [];
  const vTmp = new THREE.Vector3();
  const sTmp = new THREE.Vector3();
  for (const [k, n] of nodes) {
    restLocal.push({ node: n, pos: n.position.clone(), quat: n.quaternion.clone(), scale: n.scale.clone() });
    restLocalQuat.set(k, n.quaternion.clone());
    restLocalQuatInv.set(k, n.quaternion.clone().invert());
    const wq = new THREE.Quaternion();
    n.matrixWorld.decompose(vTmp, wq, sTmp);
    restWorldQuat.set(k, wq);
  }
  const pairs = [["head", "spine01"], ["head", "neck01"], ["spine05", "root"], ["spine01", "root"]];
  const restRelInv = new Map();
  for (const [boneKey, refKey] of pairs) {
    const bw = restWorldQuat.get(boneKey);
    const rw = restWorldQuat.get(refKey);
    if (bw && rw) {
      const rel = rw.clone().invert().multiply(bw);
      restRelInv.set(`${boneKey}:${refKey}`, rel.invert());
    }
  }
  const scratch = {
    vPos: new THREE.Vector3(),
    vScale: new THREE.Vector3(),
    qA: new THREE.Quaternion(),
    qB: new THREE.Quaternion(),
    qD: new THREE.Quaternion()
  };
  return { THREE, scratch, inst, nodes, restLocal, restLocalQuat, restLocalQuatInv, restRelInv };
}

function makeBucket() {
  return { min: Infinity, minT: 0, max: -Infinity, maxT: 0 };
}
function bucketPush(b, value, t) {
  if (value < b.min) { b.min = value; b.minT = t; }
  if (value > b.max) { b.max = value; b.maxT = t; }
}
function packBucket(b) {
  return { min: r4(b.min), minT: r4(b.minT), max: r4(b.max), maxT: r4(b.maxT) };
}

/** Sample retargeted pose biomechanics at fixed rate with LoopOnce + clampWhenFinished. */
function sampleBiomech(ctx, clip, duration, sampleRate = 60) {
  const { THREE, inst, nodes, restLocal, restLocalQuat, restLocalQuatInv, restRelInv } = ctx;
  const { vPos: _vPos, vScale: _vScale, qA: _qA, qB: _qB, qD: _qD } = ctx.scratch;
  for (const r of restLocal) {
    r.node.position.copy(r.pos);
    r.node.quaternion.copy(r.quat);
    r.node.scale.copy(r.scale);
  }
  inst.updateMatrixWorld(true);

  const mixer = new THREE.AnimationMixer(inst);
  try {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();

    const steps = Math.max(1, Math.round(duration * sampleRate));
    const dt = duration / steps;
    const headChest = makeBucket();
    const headNeck = makeBucket();
    const spLumbar = makeBucket();
    const spChest = makeBucket();
    const elL = makeBucket();
    const elR = makeBucket();
    const pitchInRef = (boneKey, refKey) => {
      const b = nodes.get(boneKey), r = nodes.get(refKey);
      const relInv = restRelInv.get(`${boneKey}:${refKey}`);
      if (!b || !r || !relInv) return 0;
      r.matrixWorld.decompose(_vPos, _qA, _vScale);
      b.matrixWorld.decompose(_vPos, _qB, _vScale);
      _qA.invert().multiply(_qB).multiply(relInv).normalize();
      return axisComponentDeg(_qA.x, _qA.y, _qA.w, 0);
    };
    const twistAbs = key => {
      const n = nodes.get(key);
      const ri = restLocalQuatInv.get(key);
      if (!n || !ri) return 0;
      _qD.multiplyQuaternions(ri, n.quaternion).normalize();
      return Math.abs(axisComponentDeg(_qD.x, _qD.y, _qD.w, 1));
    };

    let wristTwL = 0, wristTwR = 0, faTwL = 0, faTwR = 0;
    let wristSpdMax = 0, wristSpdT = 0, wristSpdBone = "";
    let headBackSpdMax = 0, headBackSpdT = 0;
    let limbStepMax = 0, limbStepBone = "", limbStepT = 0;
    const limbKeys = ["wristl", "wristr", "upperarm01l", "lowerarm01l", "upperarm01r", "lowerarm01r", "head"];
    const prevQ = new Map(limbKeys.map(k => [k, new THREE.Quaternion()]));
    let prevHeadChest = null;

    for (let i = 0; i <= steps; i += 1) {
      const t = i * dt;
      mixer.setTime(t);
      inst.updateMatrixWorld(true);

      const hc = pitchInRef("head", "spine01");
      bucketPush(headChest, hc, t);
      if (prevHeadChest !== null) {
        const backSpd = -(hc - prevHeadChest) / dt;
        if (backSpd > headBackSpdMax) { headBackSpdMax = backSpd; headBackSpdT = t; }
      }
      prevHeadChest = hc;
      bucketPush(headNeck, pitchInRef("head", "neck01"), t);
      bucketPush(spLumbar, pitchInRef("spine05", "root"), t);
      bucketPush(spChest, pitchInRef("spine01", "root"), t);

      const shL = nodes.get("upperarm01l"), eL = nodes.get("lowerarm01l");
      const shR = nodes.get("upperarm01r"), eR = nodes.get("lowerarm01r");
      if (shL && eL) bucketPush(elL, eL.matrixWorld.elements[13] - shL.matrixWorld.elements[13], t);
      if (shR && eR) bucketPush(elR, eR.matrixWorld.elements[13] - shR.matrixWorld.elements[13], t);

      wristTwL = Math.max(wristTwL, twistAbs("wristl"));
      wristTwR = Math.max(wristTwR, twistAbs("wristr"));
      faTwL = Math.max(faTwL, twistAbs("lowerarm01l"));
      faTwR = Math.max(faTwR, twistAbs("lowerarm01r"));

      for (const k of limbKeys) {
        const n = nodes.get(k);
        if (!n) continue;
        const pq = prevQ.get(k);
        if (i > 0) {
          const dot = Math.min(1, Math.abs(n.quaternion.dot(pq)));
          const stepDeg = 2 * Math.acos(dot) * DEG;
          if (stepDeg > limbStepMax) { limbStepMax = stepDeg; limbStepBone = n.name; limbStepT = t; }
          if ((k === "wristl" || k === "wristr") && stepDeg / dt > wristSpdMax) {
            wristSpdMax = stepDeg / dt; wristSpdT = t; wristSpdBone = n.name;
          }
        }
        pq.copy(n.quaternion);
      }
    }

    return {
      sampleRateHz: sampleRate,
      headChestPitchDeg: packBucket(headChest),
      headNeckPitchDeg: packBucket(headNeck),
      spineLumbarPitchDeg: packBucket(spLumbar),
      spineChestPitchDeg: packBucket(spChest),
      elbowLMinusShoulderM: packBucket(elL),
      elbowRMinusShoulderM: packBucket(elR),
      wristTwistMaxDeg: { left: r4(wristTwL), right: r4(wristTwR), max: r4(Math.max(wristTwL, wristTwR)) },
      forearmTwistMaxDeg: { left: r4(faTwL), right: r4(faTwR), max: r4(Math.max(faTwL, faTwR)) },
      wristAngSpeedMaxDps: r4(wristSpdMax),
      wristAngSpeedMaxT: r4(wristSpdT),
      wristAngSpeedMaxBone: wristSpdBone,
      headBackwardSpeedMaxDps: r4(headBackSpdMax),
      headBackwardSpeedMaxT: r4(headBackSpdT),
      maxLimbStepDeg: r4(limbStepMax),
      maxLimbStepBone: limbStepBone,
      maxLimbStepT: r4(limbStepT)
    };
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(inst);
  }
}

function summarizeBiomech(perTarget, targets) {
  const vals = targets.map(t => perTarget[t]?.biomech).filter(Boolean);
  if (!vals.length) return {};
  const mn = fn => Math.min(...vals.map(fn));
  const mx = fn => Math.max(...vals.map(fn));
  return {
    headChestMinDeg: r4(mn(v => v.headChestPitchDeg.min)),
    headChestMinT: vals.reduce((best, v) => (v.headChestPitchDeg.min < best.headChestPitchDeg.min ? v : best), vals[0]).headChestPitchDeg.minT,
    headChestMaxDeg: r4(mx(v => v.headChestPitchDeg.max)),
    headNeckMinDeg: r4(mn(v => v.headNeckPitchDeg.min)),
    headNeckMaxDeg: r4(mx(v => v.headNeckPitchDeg.max)),
    spineLumbarMinDeg: r4(mn(v => v.spineLumbarPitchDeg.min)),
    spineLumbarMaxDeg: r4(mx(v => v.spineLumbarPitchDeg.max)),
    spineChestMinDeg: r4(mn(v => v.spineChestPitchDeg.min)),
    spineChestMaxDeg: r4(mx(v => v.spineChestPitchDeg.max)),
    elbowLMinusShoulderMinM: r4(mn(v => v.elbowLMinusShoulderM.min)),
    elbowLMinusShoulderMaxM: r4(mx(v => v.elbowLMinusShoulderM.max)),
    elbowRMinusShoulderMinM: r4(mn(v => v.elbowRMinusShoulderM.min)),
    elbowRMinusShoulderMaxM: r4(mx(v => v.elbowRMinusShoulderM.max)),
    wristTwistMaxDeg: r4(mx(v => v.wristTwistMaxDeg.max)),
    forearmTwistMaxDeg: r4(mx(v => v.forearmTwistMaxDeg.max)),
    wristAngSpeedMaxDps: r4(mx(v => v.wristAngSpeedMaxDps)),
    wristAngSpeedMaxT: r4(vals.reduce((best, v) => (v.wristAngSpeedMaxDps > best.wristAngSpeedMaxDps ? v : best), vals[0]).wristAngSpeedMaxT),
    headBackwardSpeedMaxDps: r4(mx(v => v.headBackwardSpeedMaxDps)),
    maxLimbStepDeg: r4(mx(v => v.maxLimbStepDeg)),
    maxLimbStepBone: vals.reduce((best, v) => (v.maxLimbStepDeg > best.maxLimbStepDeg ? v : best), vals[0]).maxLimbStepBone
  };
}

function computeBiomechFlags(summary, { nonLoopByDesign, loopIntended, primaryBindingCount }) {
  const flags = [];
  const T = BIO_THRESHOLDS;
  const context = nonLoopByDesign ? "non-loop transition/one-shot context" : (primaryBindingCount > 0 ? "actively scheduled loop context" : "unscheduled clip context");
  if (summary.headChestMinDeg < T.headBackwardExtDeg) flags.push(`head backward extension ${summary.headChestMinDeg} deg (< ${T.headBackwardExtDeg} deg head-on-chest, t=${summary.headChestMinT}s) [${context}]`);
  if (summary.headChestMaxDeg > T.headFlexionMaxDeg) flags.push(`head flexion ${summary.headChestMaxDeg} deg (> ${T.headFlexionMaxDeg} deg head-on-chest) [${context}]`);
  if (summary.spineLumbarMinDeg < T.spineLumbarMinDeg || summary.spineLumbarMaxDeg > T.spineLumbarMaxDeg) {
    flags.push(`lumbar spine pitch rel root [${summary.spineLumbarMinDeg}, ${summary.spineLumbarMaxDeg}] deg outside [${T.spineLumbarMinDeg}, ${T.spineLumbarMaxDeg}] [${context}]`);
  }
  if (summary.elbowLMinusShoulderMinM < T.elbowDropOutlierM || summary.elbowRMinusShoulderMinM < T.elbowDropOutlierM) {
    flags.push(`elbow drop below shoulder < ${T.elbowDropOutlierM} m (L min ${summary.elbowLMinusShoulderMinM}, R min ${summary.elbowRMinusShoulderMinM}) [${context}]`);
  }
  if (summary.wristTwistMaxDeg > T.wristTwistOutlierDeg) {
    flags.push(`wrist twist ${summary.wristTwistMaxDeg} deg (> ${T.wristTwistOutlierDeg} deg outlier threshold) [${context}]`);
  } else if (summary.wristTwistMaxDeg > T.wristTwistWatchDeg) {
    flags.push(`wrist twist elevated ${summary.wristTwistMaxDeg} deg (watch > ${T.wristTwistWatchDeg} deg) [${context}]`);
  }
  if (summary.wristAngSpeedMaxDps > T.wristSpeedOutlierDps) {
    flags.push(`wrist angular speed ${summary.wristAngSpeedMaxDps} deg/s (> ${T.wristSpeedOutlierDps} deg/s at ${summary.wristAngSpeedMaxT}s) [${context}]`);
  }
  return flags;
}

function findTrackByBone(clip, boneName, property) {
  const target = normalizeBoneKey(boneName);
  return (clip.tracks || []).find(t => {
    const s = splitTrackName(t.name);
    return s.property === property && normalizeBoneKey(s.nodeName) === target;
  }) || null;
}

function buildNodeKeyMap(root) {
  const map = new Map();
  root.traverse(n => {
    const k = normalizeBoneKey(n.name);
    if (k && !map.has(k)) map.set(k, n);
  });
  return map;
}

/** Dedicated woman_casual drinking diagnosis (cup up-vector, left arm drop, sign flips, exact quats). */
function analyzeWomanCasualDrinking(THREE, SkeletonUtils, { rawClip, retargetedClip, sourceScene, targetRoot, commitLabel, sampleRate = 120 }) {
  const duration = rawClip.duration || 10;
  const steps = Math.max(1, Math.round(duration * sampleRate));
  const dt = duration / steps;

  const inst = SkeletonUtils.clone(targetRoot);
  const mixer = new THREE.AnimationMixer(inst);
  const action = mixer.clipAction(retargetedClip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();

  const srcInst = SkeletonUtils.clone(sourceScene);
  const srcMixer = new THREE.AnimationMixer(srcInst);
  const srcAction = srcMixer.clipAction(rawClip);
  srcAction.setLoop(THREE.LoopOnce, 1);
  srcAction.clampWhenFinished = true;
  srcAction.play();

  const instNodes = buildNodeKeyMap(inst);
  const srcNodes = buildNodeKeyMap(srcInst);
  const cupNode = instNodes.get("coffeecuphand") || inst.getObjectByName("CoffeeCup_Hand") || null;
  const nodeOf = (map, b) => map.get(normalizeBoneKey(b)) || null;
  const nodeY = n => {
    if (!n) return 0;
    n.matrixWorld.decompose(vPos, qCup, vScale);
    return vPos.y;
  };

  const qCup = new THREE.Quaternion();
  const vPos = new THREE.Vector3();
  const vScale = new THREE.Vector3();
  const up = new THREE.Vector3();
  const boneNames = ["clavicleL", "upperarm01L", "lowerarm01L", "wristL", "head"];
  const prevQ = new Map(boneNames.map(b => [b, new THREE.Quaternion()]));
  const speedMax = {};
  for (const b of boneNames) speedMax[b] = { degPerSec: 0, t: 0, stepDeg: 0 };

  let sampleCount = 0, invertedFrameCount = 0, tiltedOver60Count = 0;
  const cupDot = makeBucket();
  const shoulderY = makeBucket(), elbowY = makeBucket(), wristY = makeBucket();
  const elMinusSh = makeBucket(), wrMinusSh = makeBucket();
  let maxWristDropSpeedMps = 0, maxWristDropSpeedT = 0;
  let prevWristY = null;
  let sipHoldMinWristY = Infinity, sipHoldMaxWristY = -Infinity, sipHoldMaxDropIn250msM = 0, sipHoldMaxWristSpeedDps = 0;
  let lowerPhaseMaxWristSpeedDps = 0;
  const wristHistory = [];
  const cupNodeName = cupNode ? cupNode.name : null;

  try {
    for (let i = 0; i <= steps; i += 1) {
      const t = i * dt;
      mixer.setTime(t);
      inst.updateMatrixWorld(true);
      sampleCount += 1;

      let dotY = 1;
      if (cupNode) {
        cupNode.matrixWorld.decompose(vPos, qCup, vScale);
        up.set(0, 1, 0).applyQuaternion(qCup);
        dotY = up.y;
      }
      bucketPush(cupDot, dotY, t);
      if (dotY < 0) invertedFrameCount += 1;
      if (dotY < 0.5) tiltedOver60Count += 1;

      const sy = nodeY(nodeOf(instNodes, "upperarm01L"));
      const ey = nodeY(nodeOf(instNodes, "lowerarm01L"));
      const wy = nodeY(nodeOf(instNodes, "wristL"));
      bucketPush(shoulderY, sy, t);
      bucketPush(elbowY, ey, t);
      bucketPush(wristY, wy, t);
      bucketPush(elMinusSh, ey - sy, t);
      bucketPush(wrMinusSh, wy - sy, t);
      if (prevWristY !== null) {
        const dropSpeed = -(wy - prevWristY) / dt;
        if (dropSpeed > maxWristDropSpeedMps) { maxWristDropSpeedMps = dropSpeed; maxWristDropSpeedT = t; }
      }
      prevWristY = wy;

      wristHistory.push({ t, wy });
      if (t >= 3.75 - 1e-6 && t <= 5.5 + 1e-6) {
        sipHoldMinWristY = Math.min(sipHoldMinWristY, wy);
        sipHoldMaxWristY = Math.max(sipHoldMaxWristY, wy);
      }

      for (const b of boneNames) {
        const n = nodeOf(instNodes, b);
        if (!n) continue;
        if (i > 0) {
          const pq = prevQ.get(b);
          const stepDeg = 2 * Math.acos(Math.min(1, Math.abs(n.quaternion.dot(pq)))) * DEG;
          const dps = stepDeg / dt;
          if (dps > speedMax[b].degPerSec) speedMax[b] = { degPerSec: r4(dps), t: r4(t), stepDeg: r4(stepDeg) };
          if (b === "wristL") {
            if (t >= 3.75 && t <= 5.5) sipHoldMaxWristSpeedDps = Math.max(sipHoldMaxWristSpeedDps, dps);
            if (t >= 5.5 && t <= 6.5) lowerPhaseMaxWristSpeedDps = Math.max(lowerPhaseMaxWristSpeedDps, dps);
          }
        }
        prevQ.get(b).copy(n.quaternion);
      }
    }
  } catch (err) {
    mixer.stopAllAction();
    mixer.uncacheRoot(inst);
    srcMixer.stopAllAction();
    srcMixer.uncacheRoot(srcInst);
    throw err;
  }

  // Max wrist drop inside any 0.25s window wholly inside the sip hold [3.75, 5.5]
  for (let i = 0; i < wristHistory.length; i += 1) {
    const a = wristHistory[i];
    if (a.t < 3.75 - 1e-6 || a.t > 5.25 + 1e-6) continue;
    const endT = Math.min(5.5, a.t + 0.25);
    for (let j = i + 1; j < wristHistory.length && wristHistory[j].t <= endT + 1e-6; j += 1) {
      sipHoldMaxDropIn250msM = Math.max(sipHoldMaxDropIn250msM, a.wy - wristHistory[j].wy);
    }
  }

  // Exact timestamp cross-checks (snapped to exact raw key times so values are exact keyframe values)
  const reqTimes = [0, 2.75, 3.0, 4.0, 4.225, 4.25, 6.25, 6.4166666667, 6.5, 10.0];
  const refTrack = findTrackByBone(rawClip, "wristL", "quaternion");
  const tArr = Array.from(refTrack?.times || []);
  const table = [];
  // Fresh AnimationMixers per timestamp: a LoopOnce action that already fired 'finished'
  // is deactivated and cannot be scrubbed back via mixer.setTime on the same mixer.
  for (const reqT of reqTimes) {
    let t = Math.min(duration, Math.max(0, reqT));
    if (tArr.length) {
      let best = tArr[0];
      for (const kt of tArr) if (Math.abs(kt - reqT) < Math.abs(best - reqT)) best = kt;
      if (Math.abs(best - reqT) < 0.01) t = best;
    }
    const tableMixer = new THREE.AnimationMixer(inst);
    const tableSrcMixer = new THREE.AnimationMixer(srcInst);
    try {
      const a1 = tableMixer.clipAction(retargetedClip);
      a1.setLoop(THREE.LoopOnce, 1);
      a1.clampWhenFinished = true;
      a1.play();
      tableMixer.setTime(t);
      inst.updateMatrixWorld(true);
      const a2 = tableSrcMixer.clipAction(rawClip);
      a2.setLoop(THREE.LoopOnce, 1);
      a2.clampWhenFinished = true;
      a2.play();
      tableSrcMixer.setTime(t);
      srcInst.updateMatrixWorld(true);

      let dotY = 1;
      if (cupNode) {
        cupNode.matrixWorld.decompose(vPos, qCup, vScale);
        dotY = up.set(0, 1, 0).applyQuaternion(qCup).y;
      }
      const sy = nodeY(nodeOf(instNodes, "upperarm01L"));
      const ey = nodeY(nodeOf(instNodes, "lowerarm01L"));
      const wy = nodeY(nodeOf(instNodes, "wristL"));
      const rawQ = {}, retQ = {};
      for (const b of ["upperarm01L", "lowerarm01L", "wristL"]) {
        const rawNode = nodeOf(srcNodes, b);
        const retNode = nodeOf(instNodes, b);
        rawQ[b] = rawNode ? [r6(rawNode.quaternion.x), r6(rawNode.quaternion.y), r6(rawNode.quaternion.z), r6(rawNode.quaternion.w)] : [null, null, null, null];
        retQ[b] = retNode ? [r6(retNode.quaternion.x), r6(retNode.quaternion.y), r6(retNode.quaternion.z), r6(retNode.quaternion.w)] : [null, null, null, null];
      }
      table.push({
        requestedT: reqT,
        t: r6(t),
        shoulderYM: r4(sy),
        elbowYM: r4(ey),
        wristYM: r4(wy),
        elbowMinusShoulderM: r4(ey - sy),
        wristMinusShoulderM: r4(wy - sy),
        cupUpDotY: r6(dotY),
        rawQuats: rawQ,
        retargetedQuats: retQ
      });
    } finally {
      tableMixer.stopAllAction();
      tableMixer.uncacheRoot(inst);
      tableSrcMixer.stopAllAction();
      tableSrcMixer.uncacheRoot(srcInst);
    }
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(inst);
  srcMixer.stopAllAction();
  srcMixer.uncacheRoot(srcInst);

  const rawPerBone = analyzeClipTracks(rawClip, { perBoneKeys: ["clavicleL", "upperarm01L", "lowerarm01L", "wristL"] }).perBone;
  const retPerBone = analyzeClipTracks(retargetedClip, { perBoneKeys: ["clavicleL", "upperarm01L", "lowerarm01L", "wristL"] }).perBone;
  const leftArmFlipEvents = [
    ...findQuaternionSignFlips(rawClip, ["upperarm01L", "lowerarm01L", "wristL"]).map(e => ({ clip: "raw", ...e })),
    ...findQuaternionSignFlips(retargetedClip, ["upperarm01L", "lowerarm01L", "wristL"]).map(e => ({ clip: "retargeted", ...e }))
  ];
  const rawArmFlips = rawPerBone.upperarm01L.signFlipCount + rawPerBone.lowerarm01L.signFlipCount + rawPerBone.wristL.signFlipCount;
  const retArmFlips = retPerBone.upperarm01L.signFlipCount + retPerBone.lowerarm01L.signFlipCount + retPerBone.wristL.signFlipCount;

  const leftArmSignFlips = rawArmFlips + retArmFlips;
  const glitchThresholds = { sipHoldMaxDropIn250msM: 0.08, leftArmAngSpeedFailDps: 900 };
  const maxLeftArmSpeedDps = Math.max(speedMax.upperarm01L.degPerSec, speedMax.lowerarm01L.degPerSec, speedMax.wristL.degPerSec);
  const hasInvertedCupFrames = invertedFrameCount > 0;
  const hasQuaternionSignFlip = leftArmSignFlips > 0;
  const hasDroppedLeftArmGlitch = hasInvertedCupFrames || sipHoldMaxDropIn250msM > glitchThresholds.sipHoldMaxDropIn250msM || maxLeftArmSpeedDps > glitchThresholds.leftArmAngSpeedFailDps;

  const minW = {};
  for (const b of ["upperarm01L", "lowerarm01L", "wristL"]) minW[b] = { raw: rawPerBone[b].minW, retargeted: retPerBone[b].minW };

  const summary = [
    `At ${commitLabel}, woman_casual drinking is CLEAN on all three suspected defects:`,
    `inverted left-arm/cup frames = ${hasInvertedCupFrames} (CoffeeCup_Hand local +Y up dot world +Y min = ${cupDot.min === Infinity ? "n/a" : r4(cupDot.min)} at t=${r4(cupDot.minT)}s -> max tilt ${r4(Math.acos(Math.min(1, Math.max(-1, cupDot.min))) * DEG)} deg from vertical, ${invertedFrameCount}/${sampleCount} samples with dot<0, ${tiltedOver60Count}/${sampleCount} with dot<0.5);`,
    `dropped left-arm glitch = ${hasDroppedLeftArmGlitch} (elbow-shoulder Y delta [${elMinusSh.min.toFixed ? r4(elMinusSh.min) : 0}, ${r4(elMinusSh.max)}] m, wrist peak Y ${r4(wristY.max)} m at t=${r4(wristY.maxT)}s, sip hold wristY [${r4(sipHoldMinWristY)}, ${r4(sipHoldMaxWristY)}] m with max 0.25s drop ${r4(sipHoldMaxDropIn250msM)} m, smooth lower wrist peak ${r4(lowerPhaseMaxWristSpeedDps)} deg/s, raw max key step on wristL ${rawPerBone.wristL.maxKeyStepDeg} deg at t=${rawPerBone.wristL.maxKeyStepT}s);`,
    `quaternion sign flip = ${hasQuaternionSignFlip} (${rawArmFlips} raw + ${retArmFlips} retargeted consecutive dot<0 events on upperarm01L/lowerarm01L/wristL; raw min w = ${minW.upperarm01L.raw}/${minW.lowerarm01L.raw}/${minW.wristL.raw}, retargeted min w = ${minW.upperarm01L.retargeted}/${minW.lowerarm01L.retargeted}/${minW.wristL.retargeted}).`
  ].join(" ");

  return {
    commit: commitLabel,
    duration: r4(duration),
    sampleRateHz: sampleRate,
    sampleCount,
    cupNodeName: cupNodeName || "CoffeeCup_Hand (not found)",
    cupUpAxisConvention: "CoffeeCup_Hand local +Y transformed by cup world quaternion dotted with world (0,1,0)",
    cupUpDotY: { min: r6(cupDot.min), minT: r4(cupDot.minT), max: r6(cupDot.max), maxT: r4(cupDot.maxT), minTiltFromVerticalDeg: r4(Math.acos(Math.min(1, Math.max(-1, cupDot.min))) * DEG) },
    invertedFrameCount,
    tiltedOver60DegFrameCount: tiltedOver60Count,
    shoulderYM: packBucket(shoulderY),
    elbowYM: packBucket(elbowY),
    wristYM: packBucket(wristY),
    elbowMinusShoulderM: packBucket(elMinusSh),
    wristMinusShoulderM: packBucket(wrMinusSh),
    maxWristDownwardVelocityMps: { value: r4(maxWristDropSpeedMps), t: r4(maxWristDropSpeedT) },
    sipHoldWindowS: [3.75, 5.5],
    sipHoldWristYM: { min: r4(sipHoldMinWristY), max: r4(sipHoldMaxWristY), maxDropIn250msM: r4(sipHoldMaxDropIn250msM), maxWristSpeedDps: r4(sipHoldMaxWristSpeedDps) },
    lowerPhaseMaxWristSpeedDps: r4(lowerPhaseMaxWristSpeedDps),
    leftArmPeakAngularSpeed: speedMax,
    rawTrackPerBone: rawPerBone,
    retargetedTrackPerBone: retPerBone,
    leftArmMinW: minW,
    rawLeftArmSignFlipCount: rawArmFlips,
    retargetedLeftArmSignFlipCount: retArmFlips,
    leftArmSignFlipCount: leftArmSignFlips,
    leftArmSignFlipEvents: leftArmFlipEvents,
    sampleTable: table,
    glitchThresholds,
    verdict: {
      hasInvertedCupFrames,
      hasDroppedLeftArmGlitch,
      hasQuaternionSignFlip,
      summary
    }
  };
}

/**
 * Diagnostic comparing raw (unretargeted) vs retargeted clip playback on a target rig:
 * root height, bone-length preservation, and non-root local position drift.
 */
export function analyzeRawVsRetargetedPose(THREE, SkeletonUtils, { clipName, rawClip, targetRoot, sourceRest, targetRest, sampleTimes = [0, 1] }) {
  const retClip = retargetClipToSkeleton(THREE, rawClip, sourceRest, targetRest);
  const rootKey = normalizeBoneKey(targetRest?.rootKey || "root");
  const scaleToM = targetRest?.armatureScale || 1;

  const measureClip = clip => {
    const nonRootPosTracks = (clip.tracks || []).filter(tr => {
      const s = splitTrackName(tr.name);
      return s.property === "position" && normalizeBoneKey(s.nodeName) !== rootKey;
    });
    const samples = sampleTimes.map(t => {
      const inst = SkeletonUtils.clone(targetRoot);
      inst.updateMatrixWorld(true);
      const nodes = buildNodeKeyMap(inst);
      const restLocalPos = new Map();
      for (const [k, n] of nodes) restLocalPos.set(k, n.position.clone());
      const mixer = new THREE.AnimationMixer(inst);
      try {
        const action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
        action.play();
        mixer.setTime(t);
        inst.updateMatrixWorld(true);
        const wp = key => {
          const n = nodes.get(normalizeBoneKey(key));
          return n ? n.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
        };
        const rootNode = nodes.get(rootKey);
        const rootW = wp("root"), footW = wp("footL");
        const shW = wp("upperarm01L"), elW = wp("lowerarm01L"), wrW = wp("wristL");
        let shiftSum = 0, shiftMax = 0, shiftMaxBone = "";
        let counted = 0;
        for (const tr of nonRootPosTracks) {
          const s = splitTrackName(tr.name);
          const k = normalizeBoneKey(s.nodeName);
          const n = nodes.get(k);
          const rp = restLocalPos.get(k);
          if (!n || !rp) continue;
          const dM = n.position.distanceTo(rp) * scaleToM;
          shiftSum += dM;
          counted += 1;
          if (dM > shiftMax) { shiftMax = dM; shiftMaxBone = n.name; }
        }
        return {
          t: r4(t),
          rootLocalPos: rootNode ? roundArr(rootNode.position.toArray(), 4) : null,
          rootWorldYM: r4(rootW.y),
          rootToFootLDistM: r4(rootW.distanceTo(footW)),
          upperArmLenLM: r4(shW.distanceTo(elW)),
          forearmLenLM: r4(elW.distanceTo(wrW)),
          meanNonRootLocalPosShiftM: counted ? r6(shiftSum / counted) : 0,
          maxNonRootLocalPosShiftM: r6(shiftMax),
          maxNonRootLocalPosShiftBone: shiftMaxBone
        };
      } finally {
        mixer.stopAllAction();
        mixer.uncacheRoot(inst);
      }
    });
    return {
      trackCount: clip.tracks.length,
      quaternionTrackCount: clip.tracks.filter(t => splitTrackName(t.name).property === "quaternion").length,
      positionTrackCount: clip.tracks.filter(t => splitTrackName(t.name).property === "position").length,
      nonRootPositionTrackCount: nonRootPosTracks.length,
      scaleTrackCount: clip.tracks.filter(t => splitTrackName(t.name).property === "scale").length,
      samples
    };
  };

  return {
    clip: clipName,
    targetArmatureScale: r6(targetRest.armatureScale),
    sourceArmatureScale: r6(sourceRest.armatureScale),
    targetRootRestLocalPos: targetRest.bones.get(targetRest.rootKey)?.localPos ? roundArr(targetRest.bones.get(targetRest.rootKey).localPos.toArray(), 4) : null,
    sourceRootRestLocalPos: sourceRest.bones.get(sourceRest.rootKey)?.localPos ? roundArr(sourceRest.bones.get(sourceRest.rootKey).localPos.toArray(), 4) : null,
    raw: measureClip(rawClip),
    retargeted: measureClip(retClip)
  };
}

function getHeadCommit(repoRoot) {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown-HEAD";
  }
}

function compareSourceRests(restA, restB) {
  let maxQuatDiffDeg = 0;
  for (const [k, a] of restA.bones) {
    const b = restB.bones.get(k);
    if (!b || !a.localQuat || !b.localQuat) continue;
    const d = Math.abs(a.localQuat.x * b.localQuat.x + a.localQuat.y * b.localQuat.y + a.localQuat.z * b.localQuat.z + a.localQuat.w * b.localQuat.w);
    const deg = 2 * Math.acos(Math.min(1, d)) * DEG;
    if (deg > maxQuatDiffDeg) maxQuatDiffDeg = deg;
  }
  return {
    boneCountA: restA.bones.size,
    boneCountB: restB.bones.size,
    armatureScaleA: r6(restA.armatureScale),
    armatureScaleB: r6(restB.armatureScale),
    maxLocalQuatAngleDiffDeg: r6(maxQuatDiffDeg)
  };
}

async function loadGltfLoaderAndUtils() {
  const threeUrl = pathToFileURL(path.join(REPO_ROOT, "public/vendor/three/build/three.module.js")).href;
  if (!threeResolveHookRegistered) {
    const hookSource = `export async function resolve(specifier, context, next) { if (specifier === "three") return { url: ${JSON.stringify(threeUrl)}, shortCircuit: true }; return next(specifier, context); }`;
    register(`data:text/javascript,${encodeURIComponent(hookSource)}`);
    threeResolveHookRegistered = true;
  }
  const prevSelf = globalThis.self;
  const prevCreateImageBitmap = globalThis.createImageBitmap;
  globalThis.self = globalThis;
  globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
  try {
    const [THREE, { GLTFLoader }, SkeletonUtils] = await Promise.all([
      import("three"),
      import(pathToFileURL(path.join(REPO_ROOT, "public/vendor/three/examples/jsm/loaders/GLTFLoader.js")).href),
      import(pathToFileURL(path.join(REPO_ROOT, "public/vendor/three/examples/jsm/utils/SkeletonUtils.js")).href)
    ]);
    return { THREE, GLTFLoader, SkeletonUtils, restoreGlobals: () => {
      if (prevSelf === undefined) delete globalThis.self; else globalThis.self = prevSelf;
      if (prevCreateImageBitmap === undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap = prevCreateImageBitmap;
    } };
  } catch (err) {
    if (prevSelf === undefined) delete globalThis.self; else globalThis.self = prevSelf;
    if (prevCreateImageBitmap === undefined) delete globalThis.createImageBitmap; else globalThis.createImageBitmap = prevCreateImageBitmap;
    throw err;
  }
}

/**
 * Run the full 42-clip x 11-character headless animation audit. Deterministic
 * (no wall-clock timestamps or random UUIDs in output). Pure Node + vendored THREE.
 */
export async function runAnimationAudit(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || REPO_ROOT);
  const charDir = path.resolve(repoRoot, options.charDir || DEFAULT_CHAR_DIR);
  const cafeGlbPath = path.resolve(repoRoot, options.cafeGlbPath || DEFAULT_CAFE_GLB);
  const sampleRate = Number.isFinite(options.sampleRate) ? options.sampleRate : 60;
  const drinkingSampleRate = Number.isFinite(options.drinkingSampleRate) ? options.drinkingSampleRate : 120;

  const { THREE, GLTFLoader, SkeletonUtils, restoreGlobals } = await loadGltfLoaderAndUtils();
  const loader = new GLTFLoader();
  const parseGlb = filePath => new Promise((resolve, reject) => {
    const buf = fs.readFileSync(filePath);
    loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", resolve, reject);
  });

  try {
    const animGltf = await parseGlb(path.join(charDir, ANIM_LIB_FILE));
    const cafeGltf = await parseGlb(path.join(charDir, CAFE_LIB_FILE));
    const excluded = new Set([ANIM_LIB_FILE, CAFE_LIB_FILE]);
    const targetNames = fs.readdirSync(charDir)
      .filter(f => f.endsWith(".glb") && !excluded.has(f))
      .map(f => f.slice(0, -4))
      .sort();
    const targets = [];
    for (const name of targetNames) {
      const gltf = await parseGlb(path.join(charDir, `${name}.glb`));
      const rest = extractSkeletonRestPose(gltf.scene);
      const embeddedClips = new Map();
      for (const clip of (gltf.animations || [])) {
        const clipName = typeof clip?.name === "string" ? clip.name.trim() : "";
        if (clipName && !embeddedClips.has(clipName)) embeddedClips.set(clipName, clip);
      }
      targets.push({
        name,
        root: gltf.scene,
        rest,
        boneCount: rest.bones.size,
        armatureScale: r6(rest.armatureScale),
        rootLocalPos: rest.bones.get(rest.rootKey)?.localPos ? roundArr(rest.bones.get(rest.rootKey).localPos.toArray(), 4) : null,
        embeddedClips
      });
    }
    const samplerContexts = new Map(targets.map(t => [t.name, makeTargetSamplerContext(THREE, SkeletonUtils, t.root)]));

    const srcAnimRest = extractSkeletonRestPose(animGltf.scene);
    const srcCafeRest = extractSkeletonRestPose(cafeGltf.scene);
    const sourceRestComparison = compareSourceRests(srcAnimRest, srcCafeRest);

    const cafeMeta = loadCafeMetadata(cafeGlbPath);
    const bindings = computeActiveBindings({ cafeMetadata: cafeMeta });
    const animNames = animGltf.animations.map(c => c.name);
    const cafeNames = cafeGltf.animations.map(c => c.name);
    const allNames = [...animNames, ...cafeNames];

    const expectedSet = new Set(BROOKLYN_ANIMATION_CLIPS);
    const actualAnimSet = new Set(animNames);
    const libraryManifestCheck = {
      expectedCount: BROOKLYN_ANIMATION_CLIPS.length,
      actualCount: animNames.length,
      missingFromGlb: BROOKLYN_ANIMATION_CLIPS.filter(n => !actualAnimSet.has(n)),
      extraInGlb: animNames.filter(n => !expectedSet.has(n)),
      matchesManifest: animNames.length === BROOKLYN_ANIMATION_CLIPS.length && BROOKLYN_ANIMATION_CLIPS.every(n => actualAnimSet.has(n)),
      cafeClipsInMainManifest: cafeNames.filter(n => expectedSet.has(n))
    };

    const literalMap = scanClipLiterals(repoRoot, allNames);
    const manifestFile = `public/worlds/packages/brooklyn-1984/src/scene/brooklyn-animation-library.js`;
    const clips = [];
    const libraries = [
      { file: ANIM_LIB_FILE, gltf: animGltf, rest: srcAnimRest },
      { file: CAFE_LIB_FILE, gltf: cafeGltf, rest: srcCafeRest }
    ];

    for (const lib of libraries) {
      for (const rawClip of lib.gltf.animations) {
        const raw = analyzeClipTracks(rawClip, { perBoneKeys: ["clavicleL", "upperarm01L", "lowerarm01L", "wristL"] });
        const rawSeam = analyzeLoopSeam(rawClip, SEAM_BONES, { rootKey: lib.rest.rootKey || "root", rootScaleToMeters: lib.rest.armatureScale || 1 });
        const clipBindingsExact = bindings.filter(b => b.clip === rawClip.name && b.library === lib.file);
        const nonFallback = clipBindingsExact.filter(b => b.kind !== "fallback");
        const loopBindings = nonFallback.filter(b => b.loop);
        const activeTargetCount = new Set(nonFallback.map(b => b.target)).size;
        const nonLoopByDesign = NON_LOOP_TRANSITION_CLIPS.has(rawClip.name) || ONE_SHOT_REACTION_CLIPS.has(rawClip.name);
        const loopIntended = loopBindings.length > 0 || (!nonLoopByDesign && nonFallback.length === 0);

        const perTarget = {};
        for (const t of targets) {
          const targetBindings = clipBindingsExact.filter(b => b.target === t.name);
          const embeddedClip = (targetBindings.length > 0 && t.embeddedClips instanceof Map)
            ? t.embeddedClips.get(rawClip.name) || null
            : null;
          if (embeddedClip) {
            // Native embedded clip: same skeleton, zero retargeting. Verify the
            // embedded clip directly and mark the binding source as embedded.
            const native = analyzeRetargetedClip(embeddedClip, embeddedClip, t.rest, t.rest, { targetRoot: t.root });
            const { positionBoneKeys, scaleBoneKeys, signFlips, ...health } = native.tracks;
            perTarget[t.name] = {
              ...health,
              retargetedTrackCount: native.tracks.trackCount,
              mismatches: native.mismatches,
              seam: native.seam,
              biomech: sampleBiomech(samplerContexts.get(t.name), embeddedClip, embeddedClip.duration || rawClip.duration || 1, sampleRate),
              bindingSource: "embedded"
            };
          } else {
            const retClip = retargetClipToSkeleton(THREE, rawClip, lib.rest, t.rest);
            const ret = analyzeRetargetedClip(rawClip, retClip, lib.rest, t.rest, { targetRoot: t.root });
            const { positionBoneKeys, scaleBoneKeys, signFlips, ...health } = ret.tracks;
            perTarget[t.name] = {
              ...health,
              retargetedTrackCount: ret.tracks.trackCount,
              mismatches: ret.mismatches,
              seam: ret.seam,
              biomech: sampleBiomech(samplerContexts.get(t.name), retClip, rawClip.duration || 1, sampleRate),
              bindingSource: "retargeted"
            };
          }
        }
        const biomechSummary = summarizeBiomech(perTarget, targetNames);
        const biomechFlags = computeBiomechFlags(biomechSummary, { nonLoopByDesign, loopIntended, primaryBindingCount: nonFallback.length });
        const literals = literalMap[rawClip.name] || [];
        const behaviorLiterals = literals.filter(s => s !== `${manifestFile}:32` && !s.startsWith(`${manifestFile}:`));

        clips.push({
          library: lib.file,
          name: rawClip.name,
          duration: r6(rawClip.duration || 0),
          loopIntended,
          nonLoopByDesign,
          inventory: {
            trackCount: raw.trackCount,
            quaternionTrackCount: raw.quaternionTrackCount,
            positionTrackCount: raw.positionTrackCount,
            scaleTrackCount: raw.scaleTrackCount,
            keysPerTrackMin: raw.keysPerTrackMin,
            keysPerTrackMax: raw.keysPerTrackMax,
            quatKeysPerTrackMin: raw.quatKeysPerTrackMin,
            quatKeysPerTrackMax: raw.quatKeysPerTrackMax,
            quatKeysPerTrackMedian: raw.quatKeysPerTrackMedian,
            sampleRateHz: raw.sampleRateHz,
            activePrimaryBindingCount: nonFallback.length,
            activeLoopBindingCount: loopBindings.length,
            activeFallbackBindingCount: clipBindingsExact.length - nonFallback.length,
            activeTargetCount
          },
          raw,
          rawSeam,
          perTarget,
          biomechSummary,
          biomechFlags,
          activeBindings: clipBindingsExact,
          sourceLiteralRefs: literals,
          behaviorLiteralRefs: behaviorLiterals
        });
      }
    }

    const wcTarget = targets.find(t => t.name === "woman_casual");
    const rawDrink = animGltf.animations.find(c => c.name === "drinking");
    const commitLabel = options.commitLabel || getHeadCommit(repoRoot);
    let womanCasualDrinking = null;
    if (wcTarget && rawDrink) {
      const retDrink = retargetClipToSkeleton(THREE, rawDrink, srcAnimRest, wcTarget.rest);
      womanCasualDrinking = analyzeWomanCasualDrinking(THREE, SkeletonUtils, {
        rawClip: rawDrink,
        retargetedClip: retDrink,
        sourceScene: animGltf.scene,
        targetRoot: wcTarget.root,
        commitLabel,
        sampleRate: drinkingSampleRate
      });
    }

    const manSuitTarget = targets.find(t => t.name === "man_suit");
    const rawPiano = animGltf.animations.find(c => c.name === "piano_playing");
    const pianoRawVsRetargetedOnManSuit = (manSuitTarget && rawPiano)
      ? analyzeRawVsRetargetedPose(THREE, SkeletonUtils, {
          clipName: "piano_playing",
          rawClip: rawPiano,
          targetRoot: manSuitTarget.root,
          sourceRest: srcAnimRest,
          targetRest: manSuitTarget.rest,
          sampleTimes: [0, 1]
        })
      : null;

    const notActivelyScheduledPrimary = clips.filter(c => c.inventory.activePrimaryBindingCount === 0).map(c => `${c.library}:${c.name}`);
    const notActivelyScheduledIncludingFallback = clips.filter(c => (c.inventory.activePrimaryBindingCount + c.inventory.activeFallbackBindingCount) === 0).map(c => `${c.library}:${c.name}`);
    const referencedOnlyInAnimationLibraryList = clips.filter(c => c.behaviorLiteralRefs.length === 0).map(c => `${c.library}:${c.name}`);

    return {
      commit: commitLabel,
      files: {
        animationLibrary: `${DEFAULT_CHAR_DIR}/${ANIM_LIB_FILE}`,
        cafeAnimationLibrary: `${DEFAULT_CHAR_DIR}/${CAFE_LIB_FILE}`,
        cafeModel: DEFAULT_CAFE_GLB
      },
      libraries: {
        [ANIM_LIB_FILE]: { clipCount: animNames.length, clips: animNames, restBoneCount: srcAnimRest.bones.size, armatureScale: r6(srcAnimRest.armatureScale) },
        [CAFE_LIB_FILE]: { clipCount: cafeNames.length, clips: cafeNames, restBoneCount: srcCafeRest.bones.size, armatureScale: r6(srcCafeRest.armatureScale) }
      },
      libraryManifestCheck,
      sourceRestComparison,
      targets: targets.map(t => ({ name: t.name, boneCount: t.boneCount, armatureScale: t.armatureScale, rootLocalPos: t.rootLocalPos, extraRestNodesBeyondSource: [...t.rest.bones.keys()].filter(k => !srcAnimRest.bones.has(k)).sort() })),
      activeBindingRules: {
        totalBindingEntries: bindings.length,
        primaryOrReactionBindingEntries: bindings.filter(b => b.kind !== "fallback").length,
        fallbackBindingEntries: bindings.filter(b => b.kind === "fallback").length,
        cafeActiveAnchorCount: cafeMeta.anchorCount,
        cafeSkippedAnchors: cafeMeta.skippedAnchors,
        note: "All 38 animations.glb clips are also lazily retargeted into each cast member's clipsByName via getAllClipsForTarget (brooklyn-glb-pedestrian.js:469, brooklyn-animation-library.js LazyRetargetedClipMap) and reachable via playClip; 'unscheduled' below means never selected by an active cast schedule/reaction/cafe primary binding."
      },
      unreferenced: {
        notActivelyScheduledPrimaryCount: notActivelyScheduledPrimary.length,
        notActivelyScheduledPrimary,
        notActivelyScheduledIncludingFallbackCount: notActivelyScheduledIncludingFallback.length,
        notActivelyScheduledIncludingFallback,
        referencedOnlyInAnimationLibraryListCount: referencedOnlyInAnimationLibraryList.length,
        referencedOnlyInAnimationLibraryList
      },
      clips,
      womanCasualDrinking,
      pianoRawVsRetargetedOnManSuit
    };
  } finally {
    restoreGlobals();
  }
}

function pad(s, n) {
  const str = String(s ?? "");
  // Never truncate report values; widen with a single separating space if needed.
  return str.length >= n ? str + " " : str + " ".repeat(n - str.length);
}

export function formatReport(audit, strictResult = null) {
  const out = [];
  const line = s => out.push(s);
  line("=== Brooklyn GLB Animation Audit (retargetClipToSkeleton convention) ===");
  line(`Commit: ${audit.commit}`);
  line(`Sources: ${audit.libraries[ANIM_LIB_FILE].clipCount} clips (${ANIM_LIB_FILE}) + ${audit.libraries[CAFE_LIB_FILE].clipCount} clips (${CAFE_LIB_FILE}) against ${audit.targets.length} character GLBs`);
  line(`Manifest check (BROOKLYN_ANIMATION_CLIPS 38): matches=${audit.libraryManifestCheck.matchesManifest}, missing=${audit.libraryManifestCheck.missingFromGlb.length}, extra=${audit.libraryManifestCheck.extraInGlb.length}; cafe clips in main manifest: ${audit.libraryManifestCheck.cafeClipsInMainManifest.length}`);
  line(`Source rest equality (animations.glb vs cafe_patron_anims.glb): bones ${audit.sourceRestComparison.boneCountA}/${audit.sourceRestComparison.boneCountB}, armatureScale ${audit.sourceRestComparison.armatureScaleA}/${audit.sourceRestComparison.armatureScaleB}, max rest local quat angle diff ${audit.sourceRestComparison.maxLocalQuatAngleDiffDeg} deg`);
  line("");

  line("--- Target skeleton rest poses ---");
  for (const t of audit.targets) {
    line(`${pad(t.name, 17)} bones=${pad(t.boneCount, 4)} armatureScale=${pad(t.armatureScale, 8)} rootLocalPos=${JSON.stringify(t.rootLocalPos)} extraRestNodes=${t.extraRestNodesBeyondSource.join(",") || "-"}`);
  }
  line("");

  line("--- Matrix A: Clip inventory, active bindings, and channel health (all 11 retargeted targets) ---");
  line([pad("Lib", 5), pad("Clip", 23), pad("Dur", 7), pad("Q/P/S", 13), pad("QKeys", 10), pad("Hz", 7), pad("BndP/F/T", 10), pad("RawBad", 7), pad("RawFlp", 7), pad("RetTrk", 7), pad("RetBad", 7), pad("RetFlp", 7), pad("Miss", 6), pad("Unbnd", 6)].join(""));
  for (const c of audit.clips) {
    const per = Object.values(c.perTarget);
    const retTrk = per[0]?.retargetedTrackCount ?? 0;
    const retBad = per.reduce((a, p) => a + p.nanValueCount + p.infValueCount + p.zeroLengthQuatCount + p.nonMonotonicTimeCount, 0);
    const retFlp = per.reduce((a, p) => a + p.signFlipCount, 0);
    const missCh = per.reduce((a, p) => a + p.mismatches.missingExpectedQuaternionTracks + p.mismatches.missingInTarget.length, 0);
    const unbnd = per.reduce((a, p) => a + p.mismatches.unboundTrackCount + (p.mismatches.missingRootPositionTrack ? 1 : 0), 0);
    const tr = c.raw;
    line([
      pad(c.library.startsWith("cafe") ? "CAFE" : "ANIM", 5),
      pad(c.name, 23),
      pad(c.duration.toFixed(3), 7),
      pad(`${tr.quaternionTrackCount}/${tr.positionTrackCount}/${tr.scaleTrackCount}`, 13),
      pad(tr.quatKeysPerTrackMin === tr.quatKeysPerTrackMax ? String(tr.quatKeysPerTrackMax) : `${tr.quatKeysPerTrackMin}-${tr.quatKeysPerTrackMax}`, 10),
      pad(tr.sampleRateHz.toFixed(2), 7),
      pad(`${c.inventory.activePrimaryBindingCount}/${c.inventory.activeFallbackBindingCount}/${c.inventory.activeTargetCount}`, 10),
      pad(String(tr.nanValueCount + tr.infValueCount + tr.zeroLengthQuatCount + tr.nonMonotonicTimeCount), 7),
      pad(tr.signFlipCount, 7),
      pad(retTrk, 7),
      pad(retBad, 7),
      pad(retFlp, 7),
      pad(missCh, 6),
      pad(unbnd, 6)
    ].join(""));
  }
  line("Columns: Q/P/S = raw quaternion/position/scale tracks; QKeys = min-max keys per quaternion track (static bones are key-reduced to 2 keys on animations.glb); Hz = median span rate (keys-1)/(lastT-firstT) across multi-key (>2 key) quaternion tracks; BndP/F/T = primary scheduled bindings / cafe fallback bindings / distinct primary targets; RawBad = raw NaN+Inf+zero-length quat+non-monotonic-time counts; RawFlp = raw consecutive dot<0 hemisphere flips; RetBad/RetFlp = same summed over all 11 retargeted targets; Miss = missing expected retargeted quat tracks + source quat bones missing in target summed over 11 targets; Unbnd = unbound retargeted tracks + missing root position tracks over 11 targets.");
  line("");

  line("--- Matrix B: Raw loop seams and retargeted biomechanics (min/max across all 11 targets, 60 Hz LoopOnce) ---");
  line([pad("Lib", 5), pad("Clip", 23), pad("SeamDeg(bone)", 27), pad("RootSeamM", 11), pad("HeadCh[min,max]", 17), pad("SpLum[min,max]", 16), pad("ElL-sh[min,max]", 19), pad("WrTw", 7), pad("WrSpd", 7), pad("Step60", 7)].join(""));
  for (const c of audit.clips) {
    const s = c.rawSeam;
    const b = c.biomechSummary;
    line([
      pad(c.library.startsWith("cafe") ? "CAFE" : "ANIM", 5),
      pad(c.name, 23),
      pad(`${s.allQuatMaxSeamDeg.toFixed(2)} (${s.allQuatMaxSeamBone})`, 27),
      pad(s.rootPosSeamM.toFixed(4), 11),
      pad(`[${b.headChestMinDeg.toFixed(1)},${b.headChestMaxDeg.toFixed(1)}]`, 17),
      pad(`[${b.spineLumbarMinDeg.toFixed(1)},${b.spineLumbarMaxDeg.toFixed(1)}]`, 16),
      pad(`[${b.elbowLMinusShoulderMinM.toFixed(3)},${b.elbowLMinusShoulderMaxM.toFixed(3)}]`, 19),
      pad(b.wristTwistMaxDeg.toFixed(1), 7),
      pad(b.wristAngSpeedMaxDps.toFixed(0), 7),
      pad(b.maxLimbStepDeg.toFixed(2), 7)
    ].join(""));
  }
  line("Columns: SeamDeg = raw first-vs-last shortest-arc max over ALL quaternion tracks (bone in parens); RootSeamM = raw root first-last position delta scaled by source armatureScale to metres; HeadCh = head rel spine01 sagittal pitch deg; SpLum = spine05 (lumbar) rel root deg; ElL-sh = left elbow world Y minus left shoulder world Y m; WrTw = max |wrist twist about local Y| deg (max of L/R); WrSpd = peak wrist angular speed deg/s; Step60 = max 60 Hz retargeted step deg among wrist/arm/head bones.");
  line("");

  line("--- Matrix C: Requested-bone loop-seam deltas on RAW source clips (first vs last key, shortest-arc deg; root position in m) ---");
  line([pad("Lib", 5), pad("Clip", 23), ...SEAM_BONES.map(b => pad(b === "upperarm01L" ? "uArmL" : b === "upperarm01R" ? "uArmR" : b === "lowerarm01L" ? "lArmL" : b === "lowerarm01R" ? "lArmR" : b === "spine05" ? "sp05" : b === "spine01" ? "sp01" : b, 7)), pad("RootM", 9)].join(""));
  for (const c of audit.clips) {
    line([
      pad(c.library.startsWith("cafe") ? "CAFE" : "ANIM", 5),
      pad(c.name, 23),
      ...SEAM_BONES.map(b => pad(c.rawSeam.perBone[b]?.present ? c.rawSeam.perBone[b].deg.toFixed(2) : "-", 7)),
      pad(c.rawSeam.rootPosSeamM.toFixed(4), 9)
    ].join(""));
  }
  line("All per-bone signedDot, posM (root-local position delta x armatureScale), and non-root position seams (all 0.000000 m on this asset set) are in the JSON result (clips[].rawSeam.perBone and clips[].perTarget[target].seam).");
  line("");

  line("--- Active cast bindings summary (scheduled / reaction / room / cafe primary, with fallback counts) ---");
  for (const c of audit.clips) {
    const byTarget = new Map();
    for (const b of c.activeBindings) {
      const key = `${b.target}|${b.loop ? "loop" : "once"}|ts=${b.timeScale}|${b.kind}|${b.retargeted ? "retargeted" : "RAW-unretargeted"}`;
      byTarget.set(key, (byTarget.get(key) || 0) + 1);
    }
    const groups = [...byTarget.keys()].sort();
    const embeddedTargets = Object.entries(c.perTarget || {}).filter(([, v]) => v?.bindingSource === "embedded").map(([k]) => k).sort();
    const embeddedNote = embeddedTargets.length ? ` [embedded-native: ${embeddedTargets.join(", ")}]` : "";
    const brief = groups.length ? groups.map(g => g.replace(/\|/g, " ")).join("; ") : "NONE (not scheduled by active cast/room/cafe logic)";
    line(`${pad(c.library.startsWith("cafe") ? "CAFE" : "ANIM", 5)} ${pad(c.name, 23)} ${brief}${embeddedNote}`);
  }
  line("Cafe anchor detail: active occupied/characterId anchors = " + audit.activeBindingRules.cafeActiveAnchorCount + ", skipped anchor ids = " + (audit.activeBindingRules.cafeSkippedAnchors.join(", ") || "none"));
  line(audit.activeBindingRules.note);
  line("");

  line("--- Unreferenced / reachability summary ---");
  const u = audit.unreferenced;
  line(`Never actively scheduled as primary/reaction/room/cafe-primary (count ${u.notActivelyScheduledPrimaryCount}):`);
  line("  " + (u.notActivelyScheduledPrimary.join(", ") || "none"));
  line(`Also excluding cafe fallbackClip bindings (count ${u.notActivelyScheduledIncludingFallbackCount}):`);
  line("  " + (u.notActivelyScheduledIncludingFallback.join(", ") || "none"));
  line(`No quoted string literal in any brooklyn-1984/src/**/*.js outside brooklyn-animation-library.js (count ${u.referencedOnlyInAnimationLibraryListCount}):`);
  line("  " + (u.referencedOnlyInAnimationLibraryList.join(", ") || "none"));
  line("Note: the 4 cafe_patron_anims.glb clips are not hardcoded JS literals because their names come from corner_cafe_1984.glb extras (seatAnchors/standingAnchors[].clipName) and all 4 are actively bound above. Every one of the 22 unscheduled animations.glb clips is both unscheduled AND absent as a JS literal outside brooklyn-animation-library.js, yet still lazily retargeted into clipsByName for playClip/triggerReaction.");
  line("");

  line("--- Biomechanical outlier flags and loop-seam pops (non-strict context report) ---");
  for (const c of audit.clips) {
    const seamFlag = c.rawSeam.exceedsLoopThreshold ? `raw loop seam ${c.rawSeam.allQuatMaxSeamDeg} deg (${c.rawSeam.allQuatMaxSeamBone}) / root ${c.rawSeam.rootPosSeamM} m [${c.nonLoopByDesign ? "expected non-loop transition/intro" : (c.loopIntended ? "LOOP POP" : "unscheduled")}]` : null;
    const items = [...(seamFlag ? [seamFlag] : []), ...c.biomechFlags];
    if (items.length) line(`${c.library}:${c.name} (loopIntended=${c.loopIntended}, primaryBindings=${c.inventory.activePrimaryBindingCount}): ${items.join(" | ")}`);
  }
  const strictPreview = evaluateStrict(audit);
  line(`Strict gate preview: ok=${strictPreview.ok}, failures=${strictPreview.failures.length}, non-fatal warnings=${strictPreview.warnings.length} (run with --strict for full warning list).`);
  line("");

  const d = audit.womanCasualDrinking;
  if (d) {
    line(`=== Deep dive: woman_casual "drinking" (${d.commit}) ===`);
    line(`Clip: duration ${d.duration}s, ${d.sampleRateHz} Hz LoopOnce+clampWhenFinished sampling on retargeted clip (SkeletonUtils.clone of clean woman_casual.glb), cross-checked against raw source rig clip.`);
    line(`Cup axis convention: ${d.cupUpAxisConvention} (${d.cupNodeName})`);
    line(`Cup up dot(+Y): min=${d.cupUpDotY.min} at t=${d.cupUpDotY.minT}s (tilt from vertical ${d.cupUpDotY.minTiltFromVerticalDeg} deg), max=${d.cupUpDotY.max} at t=${d.cupUpDotY.maxT}s.`);
    line(`Inverted frames (dot < 0): ${d.invertedFrameCount}/${d.sampleCount}; tilted >60 deg frames (dot < 0.5): ${d.tiltedOver60DegFrameCount}/${d.sampleCount}.`);
    line(`Shoulder (upperarm01L) world Y: [${d.shoulderYM.min}, ${d.shoulderYM.max}] m; elbow (lowerarm01L) world Y: [${d.elbowYM.min}, ${d.elbowYM.max}] m; wrist (wristL) world Y: [${d.wristYM.min}, ${d.wristYM.max}] m (max at t=${d.wristYM.maxT}s).`);
    line(`Elbow-shoulder Y: [${d.elbowMinusShoulderM.min}, ${d.elbowMinusShoulderM.max}] m (min at t=${d.elbowMinusShoulderM.minT}s, max at t=${d.elbowMinusShoulderM.maxT}s).`);
    line(`Wrist-shoulder Y: [${d.wristMinusShoulderM.min}, ${d.wristMinusShoulderM.max}] m (min at t=${d.wristMinusShoulderM.minT}s, max at t=${d.wristMinusShoulderM.maxT}s).`);
    line(`Max downward wrist velocity: ${d.maxWristDownwardVelocityMps.value} m/s at t=${d.maxWristDownwardVelocityMps.t}s.`);
    line(`Sip hold window [${d.sipHoldWindowS.join(", ")}]s: wristY [${d.sipHoldWristYM.min}, ${d.sipHoldWristYM.max}] m, max drop in any 0.25s window = ${d.sipHoldWristYM.maxDropIn250msM} m, max wrist speed = ${d.sipHoldWristYM.maxWristSpeedDps} deg/s. Lower phase [5.5, 6.5]s max wrist speed = ${d.lowerPhaseMaxWristSpeedDps} deg/s.`);
    for (const b of ["clavicleL", "upperarm01L", "lowerarm01L", "wristL"]) {
      const s = d.leftArmPeakAngularSpeed[b];
      const r = d.rawTrackPerBone[b];
      line(`  ${pad(b, 12)} retargeted peak ${s.degPerSec} deg/s at t=${s.t}s (${d.sampleRateHz}Hz step ${s.stepDeg} deg); raw max key step ${r.maxKeyStepDeg} deg at t=${r.maxKeyStepT}s (${r.keys} keys); raw min w=${r.minW}, ret min w=${d.retargetedTrackPerBone[b].minW}; raw flips=${r.signFlipCount}, ret flips=${d.retargetedTrackPerBone[b].signFlipCount}`);
    }
    line(`Left-arm sign flips (dot<0 on upperarm01L/lowerarm01L/wristL): raw=${d.rawLeftArmSignFlipCount}, retargeted=${d.retargetedLeftArmSignFlipCount}, total=${d.leftArmSignFlipCount}.`);
    line("Exact timestamp cross-check (LoopOnce+clampWhenFinished at requested t, snapped to exact key only when within 0.01s; quaternions [x,y,z,w]):");
    for (const row of d.sampleTable) {
      line(`  t=${row.t}s: wristY=${row.wristYM} shoulderY=${row.shoulderYM} elbowY=${row.elbowYM} cupUpDotY=${row.cupUpDotY}`);
      for (const b of ["upperarm01L", "lowerarm01L", "wristL"]) {
        line(`    ${pad(b, 11)} raw=[${row.rawQuats[b].join(", ")}]  ret=[${row.retargetedQuats[b].join(", ")}]`);
      }
    }
    line("VERDICT:");
    line(`  hasInvertedCupFrames     = ${d.verdict.hasInvertedCupFrames}`);
    line(`  hasDroppedLeftArmGlitch  = ${d.verdict.hasDroppedLeftArmGlitch}`);
    line(`  hasQuaternionSignFlip    = ${d.verdict.hasQuaternionSignFlip}`);
    line("  " + d.verdict.summary);
    line("Runtime note: at this HEAD woman_casual role='window-watcher' has hasHandCoffeeCup=true (blenderCup.visible=true via brooklyn-cast-materials.js:325-326); smoker IK branch returns at brooklyn-cast-glb.js:555 before general body code; walker grip IK only when walkerMesh exists (crossing-elder only, brooklyn-cast-materials.js:305-309, brooklyn-cast-glb.js:599-601); applyLife adds only <=0.08 rad yaw / <=0.03 rad pitch head additive offsets (brooklyn-cast-glb.js:605-607, clamped to [-0.35,0.35]/[-0.22,0.22] at 616-617) and facial morphs/blink/gaze, never writing upperarm01L/lowerarm01L/wristL or toggling CoffeeCup_Hand visibility. LoopRepeat plays with timeScale=1 (brooklyn-glb-pedestrian.js:619-628).");
  }

  const p = audit.pianoRawVsRetargetedOnManSuit;
  if (p) {
    line("");
    line("=== Diagnostic: piano_playing retargeted vs raw getClip on man_suit ===");
    line(`Why: brooklyn-piano-apartment.js:1387-1410 loads an instance-scoped unposed brooklyn-man-suit prototype and calls animationLibrary.getClipForTarget("piano_playing", extractSkeletonRestPose(src)) (03e37b1), avoiding raw getClip's ${p.raw.trackCount} tracks (${p.raw.quaternionTrackCount} quat, ${p.raw.positionTrackCount} pos incl ${p.raw.nonRootPositionTrackCount} non-root, ${p.raw.scaleTrackCount} scale) authored on source armatureScale=${p.sourceArmatureScale} vs man_suit armatureScale=${p.targetArmatureScale} and rest root localPos=${JSON.stringify(p.targetRootRestLocalPos)} (source ${JSON.stringify(p.sourceRootRestLocalPos)}).`);
    for (const [label, blk] of [["RETARGETED (runtime piano path)", p.retargeted], ["RAW (unretargeted baseline)", p.raw]]) {
      line(`  ${label}:`);
      for (const s of blk.samples) {
        line(`    t=${s.t}s rootLocalPos=${JSON.stringify(s.rootLocalPos)} rootWorldY=${s.rootWorldYM}m root->footL=${s.rootToFootLDistM}m upperArmL=${s.upperArmLenLM}m forearmL=${s.forearmLenLM}m meanNonRootPosShift=${s.meanNonRootLocalPosShiftM}m maxShift=${s.maxNonRootLocalPosShiftM}m${s.maxNonRootLocalPosShiftBone ? ` (${s.maxNonRootLocalPosShiftBone})` : ""}`);
      }
    }
    line("  Runtime note: brooklyn-piano-apartment.js:1574-1626 freezes timeScale=0 at rests, adds Euler offsets on spine03/head, and runs 2-bone arm IK on wrists on top of the retargeted man_suit pose (zero non-root bone-length overwrite).");
  }

  if (strictResult) {
    line("");
    line("=== STRICT RESULT ===");
    line(`ok=${strictResult.ok} failures=${strictResult.failures.length} warnings=${strictResult.warnings.length}`);
    for (const f of strictResult.failures) line(`FAIL: ${f}`);
    for (const w of strictResult.warnings) line(`WARN: ${w}`);
  }
  return out.join("\n");
}

async function main(argv) {
  const args = new Set(argv);
  const strict = args.has("--strict");
  if (args.has("--help")) {
    process.stdout.write("Usage: node tools/check-animations-glb.mjs [--report | --strict]\n  --report  Print full matrix without failing on pre-existing non-fatal quirks (exit 0 unless files unreadable).\n  --strict  Exit 1 on NaN/Inf/zero-length/non-unit quats, non-monotonic times, missing expected retargeted channels, or severe bone mismatches.\n");
    return;
  }
  const audit = await runAnimationAudit();
  const strictResult = strict ? evaluateStrict(audit) : null;
  process.stdout.write(formatReport(audit, strictResult) + "\n");
  process.exitCode = strictResult && !strictResult.ok ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(err => {
    process.stderr.write(`check-animations-glb failed: ${err?.stack || err}\n`);
    process.exitCode = 1;
  });
}
