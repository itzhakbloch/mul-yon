// Orchestrator and backward-compatible barrel for the Brooklyn GLB character
// cast: coordinates specs, material tint/props, facial acting, and arm/hand IK.
// Pure helpers live in sibling modules; zero external URLs, zero Hebrew.

import { SMOKER_CYCLE_SECONDS } from "./brooklyn-actors.js";
import {
  createFacialRigState,
  createFacialRigOutput,
  stepFacialRig,
  createAdditiveBoneState,
  FACIAL_LOD_SKIP
} from "./brooklyn-facial-rig.js";
import {
  BENCH_MODEL_RAW_SEAT_TOP_Y,
  BENCH_MODEL_SCALE
} from "./brooklyn-cast-specs.js";
import {
  applyWomanCasualSkinTint,
  mountGlbCastProps
} from "./brooklyn-cast-materials.js";
import {
  NPC_REACTION_COOLDOWN_SECONDS,
  NPC_REACTION_CLIPS,
  SMOKER_LOOP_TIME_SCALE,
  SMOKER_INTRO_TIME_SCALE,
  computeBlinkAmount,
  computeSmokerFacialOffsets,
  computeSmokerClipState,
  computeClerkClipPhase,
  computeWomanCasualClipPhase,
  collectGlbMorphRigMeta,
  createGlbFacialActuator
} from "./brooklyn-cast-acting.js";
import { createGlbCastIkController } from "./brooklyn-cast-ik.js";

// Explicit named re-exports preserve full caller/test parity and repo-map indexing.
export {
  BENCH_MODEL_RAW_HEIGHT,
  BENCH_MODEL_TARGET_HEIGHT,
  BENCH_MODEL_RAW_SEAT_TOP_Y,
  BENCH_MODEL_SCALE,
  computeBenchSeatSurfaceY,
  computeSeatedBenchPlacement,
  BROOKLYN_GLB_SKIP_PROCEDURAL_IDS,
  BROOKLYN_FAMILY_TRIO_OBSTACLE,
  BROOKLYN_VINYL_CRATE_OBSTACLE,
  BROOKLYN_GLB_CAST_SPECS,
  CAST_STREAM_LOAD_RADIUS_M,
  CAST_STREAM_UNLOAD_RADIUS_M,
  CAST_INDOOR_LOAD_RADIUS_M,
  CAST_INDOOR_UNLOAD_RADIUS_M,
  getBrooklynCastSpecAnchor,
  shouldWantBrooklynCastSpec,
  UNNAMED_PROCEDURAL_SUPPRESSION_RADIUS_M,
  isUnnamedStaticPerson,
  shouldSuppressUnnamedProceduralNearGlbSlot,
  filterUnnamedProceduralPeopleNearGlbSlots,
  createOldManCrossingState,
  stepOldManCrossingState
} from "./brooklyn-cast-specs.js";

export {
  WOMAN_CASUAL_SKIN_TINT,
  applyWomanCasualSkinTint,
  applyDistinctOutfitTint
} from "./brooklyn-cast-materials.js";

export {
  NPC_REACTION_COOLDOWN_SECONDS,
  NPC_REACTION_RADIUS,
  NPC_REACTION_CLIPS,
  computeBlinkAmount,
  computeSmokerFacialOffsets,
  SMOKER_LOOP_TIME_SCALE,
  SMOKER_INTRO_TIME_SCALE,
  computeSmokerClipState,
  computeClerkClipPhase,
  computeWomanCasualClipPhase,
  shouldTriggerNpcReaction
} from "./brooklyn-cast-acting.js";

export { computeWalkerGroundTransform } from "./brooklyn-cast-ik.js";

function normalizeKey(name) {
  return String(name || "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function captureBone(boneMap, key) {
  const bone = boneMap.get(key);
  if (!bone || !bone.quaternion) return null;
  return { bone, rest: bone.quaternion.clone(), additive: createAdditiveBoneState() };
}

/**
 * Attach facial blinking, role-specific expressions/clips, seated bench grounding
 * and props (cigarette + ember, newspaper + coffee cup) to an instantiated GLB
 * character wrapper. Zero per-frame allocations inside applyLife().
 */
export function attachGlbCharacterLife(THREE, wrapper, spec = {}, { disposables = null } = {}) {
  if (!THREE || !wrapper?.userData?.instance) return null;
  const ud = wrapper.userData;
  const instance = ud.instance;
  const localOwned = Array.isArray(ud.ownedDisposables) ? ud.ownedDisposables : (ud.ownedDisposables = []);

  const boneMap = new Map();
  instance.traverse(node => {
    if (!node?.isBone) return;
    const key = normalizeKey(node.name);
    if (key && !boneMap.has(key)) boneMap.set(key, node);
  });

  const lidUpper = [captureBone(boneMap, "oculi01l"), captureBone(boneMap, "oculi01r")].filter(Boolean);
  const orbUpper = [captureBone(boneMap, "orbicularis03l"), captureBone(boneMap, "orbicularis03r")].filter(Boolean);
  const orbLower = [captureBone(boneMap, "orbicularis04l"), captureBone(boneMap, "orbicularis04r")].filter(Boolean);
  const jawEntry = captureBone(boneMap, "jaw");
  const lipLowerEntry = captureBone(boneMap, "oris02");
  const lipUpperEntry = captureBone(boneMap, "oris06");
  const cheekEntries = [
    captureBone(boneMap, "risorius02l"),
    captureBone(boneMap, "risorius03l"),
    captureBone(boneMap, "risorius02r"),
    captureBone(boneMap, "risorius03r")
  ].filter(Boolean);
  const headEntry = captureBone(boneMap, "head");
  const neckEntry = captureBone(boneMap, "neck02");
  const eyeLEntry = captureBone(boneMap, "eyel");
  const eyeREntry = captureBone(boneMap, "eyer");
  const upperArmL = captureBone(boneMap, "upperarm01l");
  const lowerArmL = captureBone(boneMap, "lowerarm01l");
  const upperArmR = captureBone(boneMap, "upperarm01r");
  const lowerArmR = captureBone(boneMap, "lowerarm01r");
  const wristREntry = captureBone(boneMap, "wristr");
  const wristLEntry = captureBone(boneMap, "wristl");
  const wristR = wristREntry?.bone || null;
  const wristL = wristLEntry?.bone || null;
  const smokerRelaxFingersL = [
    "finger21l", "finger22l", "finger31l", "finger32l",
    "finger41l", "finger42l", "finger51l", "finger52l"
  ].map(k => captureBone(boneMap, k)).filter(Boolean);
  const smokerIdx1 = captureBone(boneMap, "finger21r");
  const smokerIdx2 = captureBone(boneMap, "finger22r");
  const smokerIdx3 = captureBone(boneMap, "finger23r");
  const smokerMid1 = captureBone(boneMap, "finger31r");
  const smokerMid2 = captureBone(boneMap, "finger32r");
  const smokerMid3 = captureBone(boneMap, "finger33r");
  const walkerGripFingersL = [
    "finger21l", "finger22l", "finger31l", "finger32l",
    "finger41l", "finger42l", "finger51l", "finger52l"
  ].map(k => captureBone(boneMap, k)).filter(Boolean);
  const walkerGripFingersR = [
    "finger21r", "finger22r", "finger31r", "finger32r",
    "finger41r", "finger42r", "finger51r", "finger52r"
  ].map(k => captureBone(boneMap, k)).filter(Boolean);

  const axisX = new THREE.Vector3(1, 0, 0);
  const axisY = new THREE.Vector3(0, 1, 0);
  const axisZ = new THREE.Vector3(0, 0, 1);
  const qScratch = new THREE.Quaternion();
  const qScratch2 = new THREE.Quaternion();
  const smokerScratch = {
    blink: 0,
    squint: 0,
    jawRelax: 0,
    cheekRelax: 0,
    shoulder: 0,
    elbow: 0,
    armLift: 0,
    puff: 0
  };
  let smokePuffAmount = 0;

  // Seated bench vertical alignment so hips/thighs sit cleanly on bench slats.
  if (spec.seated) {
    const targetSeatAboveSidewalk = BENCH_MODEL_RAW_SEAT_TOP_Y * BENCH_MODEL_SCALE;
    const rawSeatContactY = Number.isFinite(ud.seatContactY) ? ud.seatContactY : null;
    if (rawSeatContactY !== null) {
      const seatShift = targetSeatAboveSidewalk - rawSeatContactY;
      const seatedBaseY = Math.max(-0.6, Math.min(0.6, (ud.baseInstanceY || 0) + seatShift));
      ud.baseInstanceY = seatedBaseY;
      ud.seatAlignedY = seatedBaseY;
      instance.position.y = seatedBaseY;
    } else {
      ud.seatAlignedY = ud.baseInstanceY || 0;
    }
    if (ud.contactShadow) {
      ud.contactShadow.scale.set(0.68, 0.48, 1);
    }
  }

  // Compute true wrist world scale so mounted props render in exact real-world meters.
  wrapper.updateMatrixWorld?.(true);

  // Warm-tint woman_casual's over-bright skin atlas once (shared material, guarded).
  if (spec.label === "woman_casual") applyWomanCasualSkinTint(instance);

  const {
    cigarette,
    emberMesh,
    cigFilterMesh,
    walkerMesh,
    newspaperMesh,
    coffeeCupMesh,
    coffeeSteamOrigin
  } = mountGlbCastProps(THREE, {
    wrapper,
    instance,
    spec,
    ud,
    wristR,
    wristL,
    benchSeatOffsetY: BENCH_MODEL_RAW_SEAT_TOP_Y * BENCH_MODEL_SCALE,
    localOwned,
    disposables
  });

  const ikController = createGlbCastIkController(THREE, {
    wrapper,
    instance,
    ud,
    axisX,
    axisY,
    axisZ,
    qScratch,
    qScratch2,
    bones: {
      upperArmL,
      lowerArmL,
      upperArmR,
      lowerArmR,
      wristLEntry,
      wristREntry,
      wristL,
      wristR,
      headEntry,
      jawEntry,
      lipLowerEntry,
      lipUpperEntry,
      smokerRelaxFingersL,
      smokerIdx1,
      smokerIdx2,
      smokerIdx3,
      smokerMid1,
      smokerMid2,
      smokerMid3,
      walkerGripFingersL,
      walkerGripFingersR
    },
    props: {
      cigarette,
      emberMesh,
      cigFilterMesh,
      walkerMesh
    }
  });
  if (cigarette) ikController.applySmokerPinchAndCigarette(1.0);

  const blinkSeed = Number.isFinite(spec.blinkSeed) ? spec.blinkSeed : 0;

  const {
    morphMeshes,
    hasMorphBlink,
    hasMorphSmileLR,
    hasMorphFrownLR,
    hasMorphJawOpen
  } = collectGlbMorphRigMeta(instance);
  const facialRigState = createFacialRigState({
    seed: blinkSeed,
    hasMorphBlink,
    hasMorphSmileLR,
    hasMorphFrownLR,
    role: spec.role || null
  });
  const facialRigOut = createFacialRigOutput();
  facialRigOut.useMorphBlink = hasMorphBlink;
  const facialCtx = {
    t: 0, dt: 0.016, reducedMotion: false, distance: 0, isVisible: true,
    observerX: 0, observerY: 1.6, observerZ: 0,
    charX: 0, charZ: 0, charYaw: 0,
    role: spec.role || null,
    smokingPhase: 0, puffAmount: 0, inhaleAmount: 0, isSmokingClipActive: false
  };
  const facialActuator = createGlbFacialActuator(THREE, {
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
  });

  const hasSmokingClips = Boolean(ud.clipsByName?.has("smoking_loop"));
  if (spec.role === "smoker" && hasSmokingClips) ud.idleTimeScale = SMOKER_LOOP_TIME_SCALE;
  const smokingIntroDuration = spec.role === "smoker"
    ? (ud.clipsByName?.get("smoking_intro")?.duration || 9.37)
    : 9.37;
  const smokingLoopDuration = spec.role === "smoker"
    ? (ud.clipsByName?.get("smoking_loop")?.duration || 4.43)
    : 4.43;
  let lastSmokerClip = hasSmokingClips ? (ud.getActiveClipName?.() || spec.defaultClip || "smoking_loop") : null;
  let lastClerkClip = spec.defaultClip || "standing_idle";
  let lastWomanClip = spec.defaultClip || "drinking";
  let reactionUntil = -Infinity;
  let lastReactionTime = -Infinity;
  let reactionClip = null;
  let reactionCount = 0;
  let lastBlink = 0;

  function triggerReaction(clipName = null, simTime = 0, { force = false, reducedMotion = false } = {}) {
    if (reducedMotion || spec.role === "smoker" || spec.seated) return false;
    const t = Number.isFinite(simTime) ? simTime : 0;
    if (!force && (t - lastReactionTime) < NPC_REACTION_COOLDOWN_SECONDS) return false;
    let requested = (typeof clipName === "string" && ud.clipsByName?.has?.(clipName)) ? clipName : null;
    // Pharmacy clerk: happy_hand_gesture reaches 0.3599m (-0.110m into the 0.42m
    // counter corridor), so remap to a safe in-place acknowledgement.
    if (spec.role === "pharmacy-clerk" && requested === "happy_hand_gesture") {
      requested = ud.clipsByName?.has?.("acknowledging") ? "acknowledging"
        : (ud.clipsByName?.has?.("head_nod_yes") ? "head_nod_yes" : "standing_idle");
    }
    const chosen = requested || NPC_REACTION_CLIPS.find(name => {
      if (spec.role === "pharmacy-clerk" && name === "happy_hand_gesture") return false;
      return ud.clipsByName?.has?.(name);
    }) || null;
    if (!chosen || typeof ud.playClip !== "function") return false;
    const dur = Math.min(3.0, Math.max(1.2, ud.clipsByName?.get?.(chosen)?.duration || 2.0));
    if (ud.playClip(chosen, { loop: false, fadeSeconds: 0.35, timeScale: 1 })) {
      reactionClip = chosen;
      reactionUntil = t + dur;
      lastReactionTime = t;
      reactionCount += 1;
      return true;
    }
    return false;
  }

  function applyLife(simTime, _delta = 0.016, opts = {}) {
    const t = Number.isFinite(simTime) ? simTime : 0;
    const isReduced = Boolean(opts?.reducedMotion);
    const dt = Number.isFinite(_delta) ? _delta : 0.016;

    // Optional observer/LOD context (pooled scalars, backward-compatible).
    facialCtx.t = t;
    facialCtx.dt = dt;
    facialCtx.reducedMotion = isReduced;
    facialCtx.role = spec.role || null;
    facialCtx.isSmokingClipActive = false;
    facialCtx.puffAmount = 0;
    facialCtx.inhaleAmount = 0;
    facialCtx.smokingPhase = 0;
    const obsX = Number.isFinite(opts?.observerX) ? opts.observerX : NaN;
    const obsZ = Number.isFinite(opts?.observerZ) ? opts.observerZ : NaN;
    const obsY = Number.isFinite(opts?.observerY) ? opts.observerY : 1.6;
    const charX = wrapper?.position?.x ?? 0;
    const charZ = wrapper?.position?.z ?? 0;
    const charYaw = wrapper?.rotation?.y ?? 0;
    facialCtx.charX = charX;
    facialCtx.charZ = charZ;
    facialCtx.charYaw = charYaw;
    if (Number.isFinite(obsX) && Number.isFinite(obsZ)) {
      facialCtx.observerX = obsX;
      facialCtx.observerZ = obsZ;
      facialCtx.observerY = obsY;
      const dx = obsX - charX;
      const dz = obsZ - charZ;
      facialCtx.distance = Math.hypot(dx, dz);
    } else {
      facialCtx.observerX = charX;
      facialCtx.observerZ = charZ;
      facialCtx.observerY = obsY;
      facialCtx.distance = 0; // unknown observer => keep full fidelity (safe default)
    }
    facialCtx.isVisible = opts?.isVisible !== false;

    // One-shot social gesture reaction in progress (blends back once complete).
    if (reactionClip && !isReduced && t < reactionUntil) {
      const blink = computeBlinkAmount(t, blinkSeed, false);
      lastBlink = blink;
      facialActuator.applyEyelidClosure(blink);
      return;
    }
    if (reactionClip && (isReduced || t >= reactionUntil)) {
      reactionClip = null;
      const base = spec.defaultClip || "standing_idle";
      if (typeof ud.playClip === "function") {
        ud.playClip(base, { loop: true, fadeSeconds: 0.4, timeScale: 1 });
        if (spec.role === "pharmacy-clerk") lastClerkClip = base;
        if (spec.role === "window-watcher") lastWomanClip = base;
      }
    }

    if (spec.role === "smoker") {
      if (hasSmokingClips) {
        const tune = ud.smokerTune || null;
        const activeAction = ud.actionsByName?.get?.("smoking_loop") || null;
        let clipTime = (lastSmokerClip === "smoking_loop" && activeAction && Number.isFinite(activeAction.time))
          ? activeAction.time
          : null;
        if (tune && Number.isFinite(tune.loopPhase)) {
          clipTime = Math.max(0, Math.min(1, tune.loopPhase)) * smokingLoopDuration;
        }
        const state = computeSmokerClipState(t, {
          reducedMotion: isReduced,
          introDuration: smokingIntroDuration,
          loopDuration: smokingLoopDuration,
          introTimeScale: SMOKER_INTRO_TIME_SCALE,
          clipTime
        });
        if (state.clip !== lastSmokerClip && typeof ud.playClip === "function") {
          if (ud.playClip(state.clip, { loop: !state.isIntro, fadeSeconds: 0.75, timeScale: state.isIntro ? SMOKER_INTRO_TIME_SCALE : SMOKER_LOOP_TIME_SCALE })) {
            lastSmokerClip = state.clip;
            ud.idleTimeScale = state.isIntro ? SMOKER_INTRO_TIME_SCALE : SMOKER_LOOP_TIME_SCALE;
          }
        }
        // ?tune=smoker phase scrub: pin the loop action at the requested phase
        // and re-sample once (zero-alloc; mixer already updated this frame).
        if (tune && Number.isFinite(tune.loopPhase) && !state.isIntro && ud.actionsByName?.get?.("smoking_loop")) {
          const scrubAction = ud.actionsByName.get("smoking_loop");
          scrubAction.time = Math.max(0, Math.min(1, tune.loopPhase)) * smokingLoopDuration;
          ud.mixer?.update(0);
        }
        if (emberMesh) {
          emberMesh.visible = state.emberLit;
          if (emberMesh.material && "emissiveIntensity" in emberMesh.material) {
            emberMesh.material.emissiveIntensity = state.emberIntensity;
          }
        }
        if (cigarette) {
          const held = !state.isIntro || state.introTime >= 1.4;
          cigarette.visible = held;
          if (held) {
            const pinchWeight = (!state.isIntro || isReduced)
              ? 1.0
              : Math.min(1, Math.max(0, (state.introTime - 1.4) / 0.8));
            ikController.applySmokerPinchAndCigarette(pinchWeight);
          }
        }
        smokePuffAmount = state.puff;
        const fCalm = computeSmokerFacialOffsets(t, blinkSeed, isReduced, smokerScratch);
        facialCtx.isSmokingClipActive = true;
        facialCtx.puffAmount = state.puff;
        facialCtx.inhaleAmount = state.inhale || 0;
        facialCtx.smokingPhase = state.isIntro ? (state.introTime / Math.max(0.001, smokingIntroDuration)) : (state.loopPhase || 0);
        stepFacialRig(facialRigState, facialCtx, facialRigOut);
        if (tune) {
          if (Number.isFinite(tune.mouthPucker)) facialRigOut.mouthPucker = Math.max(0, Math.min(1, tune.mouthPucker));
          if (Number.isFinite(tune.mouthFunnel)) facialRigOut.mouthFunnel = Math.max(0, Math.min(1, tune.mouthFunnel));
          if (Number.isFinite(tune.mouthClose)) facialRigOut.mouthClose = Math.max(0, Math.min(1, tune.mouthClose));
          if (Number.isFinite(tune.jawOpen)) facialRigOut.jawOpen = Math.max(0, Math.min(1, tune.jawOpen));
          if (Number.isFinite(tune.browDown)) {
            facialRigOut.browDownL = Math.max(0, Math.min(1, tune.browDown));
            facialRigOut.browDownR = facialRigOut.browDownL;
          }
          if (Number.isFinite(tune.eyeSquint)) {
            facialRigOut.eyeSquintL = Math.max(0, Math.min(1, tune.eyeSquint));
            facialRigOut.eyeSquintR = facialRigOut.eyeSquintL;
          }
        }

        // Morph-driven facial acting (ARKit) when available.
        facialActuator.applyMorphRig(facialRigOut);

        // Blink: morph blink is handled by applyMorphRig; orbicularis fallback only when no morph blink.
        if (hasMorphBlink) {
          lastBlink = facialRigOut.blinkL;
        } else {
          lastBlink = fCalm.blink;
          facialActuator.applyEyelidClosure(Math.min(1, Math.max(isReduced ? 0 : 0.06, fCalm.blink + fCalm.squint * 0.35)));
        }

        // Eye gaze (guarded additive, roll-invariant parallel axes).
        if (!isReduced && facialRigOut.lod !== FACIAL_LOD_SKIP) {
          facialActuator.applyEyeGaze(eyeLEntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
          facialActuator.applyEyeGaze(eyeREntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
        } else {
          facialActuator.clearGazeAndHeadAdditive();
        }

        // Jaw/cheek acting moved into live smoking loop, synced to puff/phase.
        // Prefer jawOpen morph when present; otherwise use subtle bone jaw.
        if (!isReduced) {
          if (!hasMorphJawOpen && jawEntry) {
            qScratch.setFromAxisAngle(axisX, fCalm.jawRelax * 0.22);
            jawEntry.bone.quaternion.copy(jawEntry.rest).multiply(qScratch);
          }
          if (cheekEntries.length > 0) {
            qScratch.setFromAxisAngle(axisZ, fCalm.cheekRelax * 0.14);
            for (let i = 0; i < cheekEntries.length; i += 1) {
              cheekEntries[i].bone.quaternion.copy(cheekEntries[i].rest).multiply(qScratch);
            }
          }
        }

        // Additive head/neck over AnimationMixer output (preserves clip coupling).
        if (!isReduced) {
          facialActuator.applyAdditiveHeadNeck(facialRigOut);
        }

        if (!isReduced) {
          ikController.applySmokerLeftHandRelax();
        }

        if (!isReduced && !state.isIntro) {
          ikController.applySmokerMouthIk(state.inhale || 0, tune);
        }
        return;
      }

      const f = computeSmokerFacialOffsets(t, blinkSeed, isReduced, smokerScratch);
      smokePuffAmount = f.puff;
      facialCtx.isSmokingClipActive = false;
      facialCtx.puffAmount = f.puff;
      facialCtx.smokingPhase = (t % SMOKER_CYCLE_SECONDS) / SMOKER_CYCLE_SECONDS;
      stepFacialRig(facialRigState, facialCtx, facialRigOut);
      // Blend fallback puff into morph weights when no clip drives the arm.
      facialRigOut.mouthPucker = Math.max(facialRigOut.mouthPucker, Math.min(0.55, f.puff * 0.55));
      facialRigOut.mouthFunnel = Math.max(facialRigOut.mouthFunnel, Math.min(0.4, f.puff * 0.28));
      facialRigOut.jawOpen = Math.max(facialRigOut.jawOpen, Math.min(0.25, f.jawRelax * 0.45));
      facialActuator.applyMorphRig(facialRigOut);
      if (hasMorphBlink) {
        lastBlink = facialRigOut.blinkL;
      } else {
        lastBlink = f.blink;
        facialActuator.applyEyelidClosure(Math.min(1, f.blink + f.squint));
      }
      if (!isReduced && facialRigOut.lod !== FACIAL_LOD_SKIP) {
        facialActuator.applyEyeGaze(eyeLEntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
        facialActuator.applyEyeGaze(eyeREntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
      } else {
        facialActuator.clearGazeAndHeadAdditive();
      }

      if (!hasMorphJawOpen && jawEntry) {
        qScratch.setFromAxisAngle(axisX, f.jawRelax * 0.22);
        jawEntry.bone.quaternion.copy(jawEntry.rest).multiply(qScratch);
      }
      if (cheekEntries.length > 0) {
        qScratch.setFromAxisAngle(axisZ, f.cheekRelax * 0.14);
        for (let i = 0; i < cheekEntries.length; i += 1) {
          cheekEntries[i].bone.quaternion.copy(cheekEntries[i].rest).multiply(qScratch);
        }
      }
      // Verified from MPFB right-arm rest axes: +X lifts forward/up toward the
      // face on both upperarm01.R and lowerarm01.R, and +Z brings the arm inward.
      if (upperArmR && !isReduced && f.armLift > 0.001) {
        qScratch.setFromAxisAngle(axisX, f.armLift * 0.96);
        qScratch2.setFromAxisAngle(axisZ, f.armLift * 0.28);
        upperArmR.bone.quaternion.copy(upperArmR.rest).multiply(qScratch).multiply(qScratch2);
      }
      if (lowerArmR && !isReduced && f.armLift > 0.001) {
        qScratch.setFromAxisAngle(axisX, f.armLift * 1.05);
        lowerArmR.bone.quaternion.copy(lowerArmR.rest).multiply(qScratch);
      }
      if (!isReduced && facialRigOut.lod !== FACIAL_LOD_SKIP) {
        facialRigOut.headYaw = Math.max(-0.35, Math.min(0.35, facialRigOut.headYaw + Math.sin(t * 0.42) * 0.05));
        facialRigOut.headPitch = Math.max(-0.22, Math.min(0.22, facialRigOut.headPitch - f.jawRelax * 0.08));
        facialActuator.applyAdditiveHeadNeck(facialRigOut);
      }
      return;
    }

    if (spec.role === "pharmacy-clerk") {
      const desired = computeClerkClipPhase(t, isReduced);
      const fallback = (desired !== "standing_idle" && !ud.clipsByName?.has?.(desired)) ? "bored" : desired;
      if (fallback !== lastClerkClip && typeof ud.playClip === "function") {
        if (ud.playClip(fallback, { loop: true, fadeSeconds: 0.45, timeScale: 1 })) {
          lastClerkClip = fallback;
        }
      }
    } else if (spec.role === "window-watcher" && !isReduced) {
      const desired = computeWomanCasualClipPhase(t, isReduced);
      const fallback = (desired !== "drinking" && !ud.clipsByName?.has?.(desired)) ? "drinking" : desired;
      if (fallback !== lastWomanClip && typeof ud.playClip === "function") {
        if (ud.playClip(fallback, { loop: true, fadeSeconds: 0.45, timeScale: 1 })) {
          lastWomanClip = fallback;
        }
      }
    }

    stepFacialRig(facialRigState, facialCtx, facialRigOut);
    facialActuator.applyMorphRig(facialRigOut);

    if (hasMorphBlink) {
      lastBlink = facialRigOut.blinkL;
    } else {
      const blink = computeBlinkAmount(t, blinkSeed, isReduced);
      lastBlink = blink;
      // Use the rig's blink envelope when available (more natural timing) for non-morph chars too.
      const blinkAmount = (facialRigOut.lod === FACIAL_LOD_SKIP || isReduced) ? blink : Math.max(blink, facialRigOut.blinkL);
      lastBlink = blinkAmount;
      facialActuator.applyEyelidClosure(blinkAmount);
    }

    if (facialRigOut.lod !== FACIAL_LOD_SKIP && !isReduced) {
      facialActuator.applyEyeGaze(eyeLEntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
      facialActuator.applyEyeGaze(eyeREntry, facialRigOut.gazeYaw, facialRigOut.gazePitch);
    } else {
      facialActuator.clearGazeAndHeadAdditive();
    }

    if (isReduced) return;

    if (walkerMesh) {
      ikController.applyWalkerGripIk();
    }

    // Additive head/neck offsets (preserve AnimationMixer clip coupling).
    if (facialRigOut.lod !== FACIAL_LOD_SKIP) {
      if (spec.role === "window-watcher") {
        facialRigOut.headYaw += Math.sin(t * 0.55) * 0.08;
        facialRigOut.headPitch += Math.sin(t * 0.35 + 1.1) * 0.03;
      } else if (spec.role === "seated-reader") {
        facialRigOut.headPitch += 0.12;
        facialRigOut.headYaw += Math.sin(t * 0.48) * 0.06;
      } else if (spec.headTurn) {
        facialRigOut.headYaw += Math.sin(t * 0.38 + blinkSeed) * 0.10;
        facialRigOut.neckYaw += Math.sin(t * 0.38 + blinkSeed) * 0.04;
      }
      // Clamp after role biases.
      facialRigOut.headYaw = Math.max(-0.35, Math.min(0.35, facialRigOut.headYaw));
      facialRigOut.headPitch = Math.max(-0.22, Math.min(0.22, facialRigOut.headPitch));
      facialRigOut.neckYaw = Math.max(-0.2, Math.min(0.2, facialRigOut.neckYaw));
      facialRigOut.neckPitch = Math.max(-0.14, Math.min(0.14, facialRigOut.neckPitch));
      facialActuator.applyAdditiveHeadNeck(facialRigOut);
    }
  }

  ud.applyLife = applyLife;
  ud.triggerReaction = triggerReaction;
  ud.getLastReactionTime = () => lastReactionTime;
  ud.getReactionCount = () => reactionCount;
  ud.getSmokePuffAmount = () => smokePuffAmount;
  ud.getBlinkAmount = () => lastBlink;
  ud.hasFacialBlink = lidUpper.length > 0 || orbUpper.length > 0;
  ud.role = spec.role || null;
  ud.benchId = spec.benchId || null;

  return {
    emberMesh,
    cigarette,
    walkerMesh,
    newspaperMesh,
    coffeeCupMesh,
    coffeeSteamOrigin,
    applyLife,
    triggerReaction
  };
}
