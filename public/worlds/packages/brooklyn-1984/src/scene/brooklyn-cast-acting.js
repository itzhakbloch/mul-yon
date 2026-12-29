// Pure clip scheduling, blink/facial offset helpers, and guarded additive
// facial/eye/head actuator for Brooklyn GLB cast characters.
// Zero DOM/WebGL access; zero external URLs, zero Hebrew.

import { SMOKER_CYCLE_SECONDS, getSmokerPose } from "./brooklyn-actors.js";
import { hash01 } from "./brooklyn-common.js";
import {
  applyMorphWeights,
  applyGuardedAdditiveQuat,
  clearGuardedAdditiveQuat,
  computeLocalEyeAxesFromHeadToEye
} from "./brooklyn-facial-rig.js";

const CLERK_CYCLE_SECONDS = 24.0;
const BLINK_PULSE_SECONDS = 0.24;
const WOMAN_CYCLE_SECONDS = 22.0;
export const NPC_REACTION_COOLDOWN_SECONDS = 12.0;
export const NPC_REACTION_RADIUS = 2.6;
export const NPC_REACTION_CLIPS = Object.freeze(["head_nod_yes", "acknowledging", "happy_hand_gesture"]);

/**
 * Deterministic staggered natural blink envelope [0..1].
 * Period varies smoothly per character seed (3.2-5.8s). Always 0 under reducedMotion.
 */
export function computeBlinkAmount(simTime, seed = 0, reducedMotion = false) {
  if (reducedMotion) return 0;
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const s = Math.abs(Math.floor(seed)) || 0;
  const period = 3.2 + hash01(1409, s, 1) * 2.6;
  const phaseOffset = hash01(1423, s, 3) * period;
  const t = (((raw + phaseOffset) % period) + period) % period;
  if (t > BLINK_PULSE_SECONDS) return 0;
  const u = t / BLINK_PULSE_SECONDS;
  // Asymmetric close (fast) / open (slightly gentler) curve.
  return u < 0.42
    ? Math.sin((u / 0.42) * Math.PI * 0.5)
    : Math.cos(((u - 0.42) / 0.58) * Math.PI * 0.5);
}

/**
 * Rest-pose-relative facial and arm offsets for man_smoker over the 6.4s smoking cycle.
 * Returns zeroed values when reducedMotion is enabled. Allocation-free when `out` is passed.
 */
export function computeSmokerFacialOffsets(simTime, seed = 1, reducedMotion = false, out = null) {
  const target = out || {
    blink: 0,
    squint: 0,
    jawRelax: 0,
    cheekRelax: 0,
    shoulder: 0,
    elbow: 0,
    armLift: 0,
    puff: 0
  };
  if (reducedMotion) {
    target.blink = 0;
    target.squint = 0;
    target.jawRelax = 0;
    target.cheekRelax = 0;
    target.shoulder = 0;
    target.elbow = 0;
    target.armLift = 0;
    target.puff = 0;
    return target;
  }
  const pose = getSmokerPose(simTime, target);
  const armLift = Math.max(0, Math.min(1, pose.shoulder / 0.9));
  const t = (((Number.isFinite(simTime) ? simTime : 0) % SMOKER_CYCLE_SECONDS) + SMOKER_CYCLE_SECONDS) % SMOKER_CYCLE_SECONDS / SMOKER_CYCLE_SECONDS;
  const inhale = armLift > 0.35 ? (armLift - 0.35) / 0.65 : 0;
  let exhale = 0;
  if (t > 0.58 && t < 0.84) {
    exhale = Math.sin(((t - 0.58) / 0.26) * Math.PI);
  }
  target.blink = computeBlinkAmount(simTime, seed, false);
  target.squint = inhale * 0.26;
  target.jawRelax = exhale * 0.08;
  target.cheekRelax = exhale * 0.10;
  target.armLift = armLift;
  return target;
}

// Action-scoped timeScales played by applyLife. updateIdle must preserve these
// (via idleTimeScale) instead of clobbering back to 1 every frame.
export const SMOKER_LOOP_TIME_SCALE = 0.52;
export const SMOKER_INTRO_TIME_SCALE = 0.85;

/**
 * Real-clip smoker schedule: loops `smoking_loop` normally and triggers the
 * one-shot `smoking_intro` (pull out + light) once every `cycleSeconds` (60s).
 * Keeps ember suppressed until `ignitionSeconds` (~6.30s) inside `smoking_intro`.
 *
 * The intro window lasts `introDuration / introTimeScale` wall-clock seconds so
 * the clip is never cut mid-gesture: at 0.85x a 9.37s clip needs ~11.0s.
 *
 * `smoking_loop` (measured wrist-to-mouth over the clip) holds the arm calmly
 * down for u<0.65, performs ONE raise to the lips peaking near u≈0.76, then
 * lowers. Derived state mirrors exactly that single cycle: calm rest, one
 * unhurried inhale sine, one exhale sine, rest. No second bob is synthesized.
 */
export function computeSmokerClipState(simTime, {
  reducedMotion = false,
  introDuration = 9.37,
  loopDuration = 4.43,
  cycleSeconds = 60,
  ignitionSeconds = 6.3,
  introTimeScale = SMOKER_INTRO_TIME_SCALE,
  clipTime = null
} = {}) {
  if (reducedMotion) {
    return {
      clip: "smoking_loop",
      isIntro: false,
      introTime: 0,
      emberLit: true,
      emberIntensity: 1.8,
      inhale: 0,
      loopPhase: 0,
      puff: 0
    };
  }
  const t = Number.isFinite(simTime) ? Math.max(0, simTime) : 0;
  const cycle = Math.max(1, Number.isFinite(cycleSeconds) ? cycleSeconds : 60);
  const introDur = Math.max(0.5, Number.isFinite(introDuration) ? introDuration : 9.37);
  const loopDur = Math.max(0.5, Number.isFinite(loopDuration) ? loopDuration : 4.43);
  const introScale = Math.max(0.1, Math.min(2, Number.isFinite(introTimeScale) && introTimeScale > 0 ? introTimeScale : SMOKER_INTRO_TIME_SCALE));
  const introWallDur = introDur / introScale;
  const igniteAt = Math.max(0, Math.min(introDur, Number.isFinite(ignitionSeconds) ? ignitionSeconds : 6.3));
  const phaseInCycle = t % cycle;
  const isIntro = t >= cycle && phaseInCycle < introWallDur;

  if (isIntro) {
    const introTime = phaseInCycle * introScale;
    const emberLit = introTime >= igniteAt;
    const emberIntensity = emberLit ? 1.8 : 0;
    const puff = emberLit
      ? Math.sin(Math.min(1, (introTime - igniteAt) / 1.5) * Math.PI) * 0.35
      : 0;
    return {
      clip: "smoking_intro",
      isIntro: true,
      introTime,
      emberLit,
      emberIntensity,
      inhale: 0,
      loopPhase: 0,
      puff
    };
  }

  const refTime = Number.isFinite(clipTime) && clipTime >= 0 ? clipTime : t;
  const u = ((refTime % loopDur) + loopDur) % loopDur / loopDur;
  // One relaxed cycle aligned to the measured clip raise (0.65..0.86, peak 0.76):
  // raise -> inhale -> lower -> exhale, calm standing everywhere else.
  const inhale = (u >= 0.66 && u <= 0.86) ? Math.sin(((u - 0.66) / 0.20) * Math.PI) : 0;
  const puff = (u >= 0.86 && u <= 0.99) ? Math.sin(((u - 0.86) / 0.13) * Math.PI) * 0.85 : 0;
  return {
    clip: "smoking_loop",
    isIntro: false,
    introTime: 0,
    emberLit: true,
    emberIntensity: 1.8 + inhale * 0.7,
    inhale,
    loopPhase: u,
    puff
  };
}

/**
 * Pharmacy clerk ambient clip schedule: cycles standing_idle, bored, weight_shift,
 * and relieved_sigh naturally while keeping standing_idle under reducedMotion.
 */
export function computeClerkClipPhase(simTime, reducedMotion = false) {
  if (reducedMotion) return "standing_idle";
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const t = ((raw % CLERK_CYCLE_SECONDS) + CLERK_CYCLE_SECONDS) % CLERK_CYCLE_SECONDS;
  if (t >= 7.0 && t < 10.5) return "weight_shift";
  if (t >= 13.5 && t < 17.0) return "bored";
  if (t >= 19.5 && t < 22.5) return "relieved_sigh";
  return "standing_idle";
}

/**
 * Window-watcher (woman_casual) idle clip rotation weaving weight_shift and
 * look_away_gesture smoothly between drinking cycles.
 */
export function computeWomanCasualClipPhase(simTime, reducedMotion = false) {
  if (reducedMotion) return "drinking";
  const raw = Number.isFinite(simTime) ? simTime : 0;
  const t = ((raw % WOMAN_CYCLE_SECONDS) + WOMAN_CYCLE_SECONDS) % WOMAN_CYCLE_SECONDS;
  if (t >= 12.5 && t < 16.0) return "weight_shift";
  if (t >= 17.5 && t < 20.5) return "look_away_gesture";
  return "drinking";
}

/** Deterministic one-shot reaction picker respecting cooldown and reducedMotion. */
export function shouldTriggerNpcReaction({
  distance = Infinity,
  lastReactionTime = -Infinity,
  simTime = 0,
  reducedMotion = false,
  radius = NPC_REACTION_RADIUS,
  cooldown = NPC_REACTION_COOLDOWN_SECONDS
} = {}) {
  if (reducedMotion) return false;
  if (!Number.isFinite(distance) || distance > radius) return false;
  const t = Number.isFinite(simTime) ? simTime : 0;
  return (t - (Number.isFinite(lastReactionTime) ? lastReactionTime : -Infinity)) >= cooldown;
}

/**
 * Pre-allocated eyelid/eye-gaze/head-neck/morph actuator bound to one GLB
 * character instance. Zero per-frame allocations in returned helpers.
 */
export function createGlbFacialActuator(THREE, {
  headEntry,
  neckEntry,
  eyeLEntry,
  eyeREntry,
  lidUpper,
  orbUpper,
  orbLower,
  morphMeshes,
  hasMorphBlink,
  axisX,
  axisY,
  qScratch
}) {
  const eyeGazeQ = new THREE.Quaternion();
  const eyeGazeQ2 = new THREE.Quaternion();
  const headAddQ = new THREE.Quaternion();
  const headAddQ2 = new THREE.Quaternion();

  // Precompute roll-invariant local eye yaw/pitch axes from rest world quaternions once.
  function initEyeAxes(entry, fallbackYaw, fallbackPitch) {
    if (!entry) return;
    entry.yawAxis = new THREE.Vector3(fallbackYaw[0], fallbackYaw[1], fallbackYaw[2]);
    entry.pitchAxis = new THREE.Vector3(fallbackPitch[0], fallbackPitch[1], fallbackPitch[2]);
    if (headEntry?.bone?.getWorldQuaternion && entry.bone?.getWorldQuaternion) {
      headEntry.bone.getWorldQuaternion(headAddQ);
      entry.bone.getWorldQuaternion(headAddQ2);
      computeLocalEyeAxesFromHeadToEye(headAddQ, headAddQ2, entry.yawAxis, entry.pitchAxis);
    }
  }
  initEyeAxes(eyeLEntry, [0.4994, -0.1386, 0.8552], [-0.8600, 0.0405, 0.5087]);
  initEyeAxes(eyeREntry, [-0.4994, -0.1386, 0.8552], [-0.8600, -0.0405, -0.5087]);

  function clearGazeAndHeadAdditive() {
    if (eyeLEntry?.bone?.quaternion) clearGuardedAdditiveQuat(eyeLEntry.bone.quaternion, eyeLEntry.additive);
    if (eyeREntry?.bone?.quaternion) clearGuardedAdditiveQuat(eyeREntry.bone.quaternion, eyeREntry.additive);
    if (headEntry?.bone?.quaternion) clearGuardedAdditiveQuat(headEntry.bone.quaternion, headEntry.additive);
    if (neckEntry?.bone?.quaternion) clearGuardedAdditiveQuat(neckEntry.bone.quaternion, neckEntry.additive);
  }

  function applyEyelidClosure(closure) {
    // When ARKit blink morphs exist (man_smoker.glb), blinking is driven via
    // morph targets to avoid double-closing (morph + orbicularis bone).
    if (hasMorphBlink) return;
    if (closure <= 0 && lidUpper.length === 0 && orbUpper.length === 0) return;
    // Verified from MPFB 137-bone rest axes: orbicularis03/04 sit at the eyeball
    // center with local +X horizontal [-1,0,0] and +Y forward; negative X closes
    // the upper lid downward, positive X raises the lower lid upward.
    // oculi01 local +X is nearly vertical and would twist eyelids sideways.
    if (orbUpper.length > 0) {
      qScratch.setFromAxisAngle(axisX, -closure * 0.52);
      for (let i = 0; i < orbUpper.length; i += 1) {
        orbUpper[i].bone.quaternion.copy(orbUpper[i].rest).multiply(qScratch);
      }
    } else if (lidUpper.length > 0) {
      qScratch.setFromAxisAngle(axisX, closure * 0.42);
      for (let i = 0; i < lidUpper.length; i += 1) {
        lidUpper[i].bone.quaternion.copy(lidUpper[i].rest).multiply(qScratch);
      }
    }
    if (orbLower.length > 0) {
      qScratch.setFromAxisAngle(axisX, closure * 0.2);
      for (let i = 0; i < orbLower.length; i += 1) {
        orbLower[i].bone.quaternion.copy(orbLower[i].rest).multiply(qScratch);
      }
    }
  }

  function applyEyeGaze(entry, yaw, pitch) {
    if (!entry?.bone?.quaternion || !entry.yawAxis || !entry.pitchAxis) return;
    // Roll-invariant local eye axes derived from head->eye rest transform:
    // both eyes rotate parallel in the same world direction (no mirror cross-eye/vertical flip).
    const y = Math.max(-0.32, Math.min(0.32, yaw || 0));   // ~18deg
    const p = Math.max(-0.22, Math.min(0.22, pitch || 0)); // ~12deg
    eyeGazeQ.setFromAxisAngle(entry.yawAxis, y);
    eyeGazeQ2.setFromAxisAngle(entry.pitchAxis, p);
    eyeGazeQ.multiply(eyeGazeQ2);
    applyGuardedAdditiveQuat(entry.bone.quaternion, eyeGazeQ, entry.additive);
  }

  function applyAdditiveHeadNeck(out) {
    // Guarded additive post-pass over AnimationMixer output (prevents drift if mixer pauses/skips track).
    if (headEntry?.bone?.quaternion) {
      const hy = Math.max(-0.35, Math.min(0.35, out.headYaw || 0));
      const hp = Math.max(-0.22, Math.min(0.22, out.headPitch || 0));
      headAddQ.setFromAxisAngle(axisY, hy);
      headAddQ2.setFromAxisAngle(axisX, hp);
      headAddQ.multiply(headAddQ2);
      applyGuardedAdditiveQuat(headEntry.bone.quaternion, headAddQ, headEntry.additive);
    }
    if (neckEntry?.bone?.quaternion) {
      const ny = Math.max(-0.2, Math.min(0.2, out.neckYaw || 0));
      const np = Math.max(-0.14, Math.min(0.14, out.neckPitch || 0));
      headAddQ.setFromAxisAngle(axisY, ny);
      headAddQ2.setFromAxisAngle(axisX, np);
      headAddQ.multiply(headAddQ2);
      applyGuardedAdditiveQuat(neckEntry.bone.quaternion, headAddQ, neckEntry.additive);
    }
  }

  function applyMorphRig(out) {
    for (let i = 0; i < morphMeshes.length; i += 1) {
      const m = morphMeshes[i];
      applyMorphWeights(m.dict, m.infl, out, { symmetricSmile: true, symmetricFrown: true });
    }
  }

  return {
    clearGazeAndHeadAdditive,
    applyEyelidClosure,
    applyEyeGaze,
    applyAdditiveHeadNeck,
    applyMorphRig
  };
}

/**
 * Discover ARKit-style morph targets per mesh without assuming identical indices.
 */
export function collectGlbMorphRigMeta(instance) {
  const morphMeshes = [];
  instance.traverse(node => {
    if (!node?.isMesh || !node.morphTargetDictionary || !node.morphTargetInfluences) return;
    morphMeshes.push({ dict: node.morphTargetDictionary, infl: node.morphTargetInfluences, name: node.name || "" });
  });
  let hasMorphBlink = false;
  let hasMorphSmileLR = false;
  let hasMorphFrownLR = false;
  let hasMorphJawOpen = false;
  for (let i = 0; i < morphMeshes.length; i += 1) {
    const d = morphMeshes[i].dict;
    if (d.eyeBlinkLeft !== undefined && d.eyeBlinkRight !== undefined) hasMorphBlink = true;
    if (d.mouthSmileLeft !== undefined || d.mouthSmileRight !== undefined) hasMorphSmileLR = true;
    if (d.mouthFrownLeft !== undefined || d.mouthFrownRight !== undefined) hasMorphFrownLR = true;
    if (d.jawOpen !== undefined) hasMorphJawOpen = true;
  }
  return { morphMeshes, hasMorphBlink, hasMorphSmileLR, hasMorphFrownLR, hasMorphJawOpen };
}
