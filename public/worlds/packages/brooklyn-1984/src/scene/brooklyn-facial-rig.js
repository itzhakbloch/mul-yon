/**
 * Pure facial-rig state machine for Brooklyn GLB characters.
 * Node-runnable: zero DOM, zero Three.js import, zero WebGL.
 * Zero per-frame allocations when callers reuse `state` and `out`.
 *
 * Drives: natural blinking, saccadic gaze + eye-bone offsets, subtle additive
 * head/neck follow, and restrained FACS-style morph weights for social/smoker/sleep.
 */

export const FACIAL_LOD_FULL = 0;
export const FACIAL_LOD_MID = 1;   // blink + gentle head only
export const FACIAL_LOD_SKIP = 2;  // off-frustum or far

export const FACIAL_LOD_FULL_DIST = 7;
export const FACIAL_LOD_MID_DIST = 16;
export const SOCIAL_GLANCE_DIST = 4.5;
export const SOCIAL_GLANCE_HALF_CONE_DEG = 55;
export const GAZE_REFLEX_BLINK_DEG = 18;

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Pure zero-allocation additive bone rotation guard.
 * Prevents cumulative quaternion drift when AnimationMixer does NOT overwrite
 * a bone every frame (paused mixer, missing track, or stripped constant track).
 * Works with any { x, y, z, w } quaternion objects (zero Three.js import).
 */
export function createAdditiveBoneState() {
  return {
    lastApplied: { x: 0, y: 0, z: 0, w: 1 },
    lastResult: { x: 0, y: 0, z: 0, w: 1 },
    hasLast: false
  };
}

function quatNormalize(q) {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  if (len > 1e-8) {
    const inv = 1 / len;
    q.x *= inv;
    q.y *= inv;
    q.z *= inv;
    q.w *= inv;
  } else {
    q.x = 0; q.y = 0; q.z = 0; q.w = 1;
  }
  return q;
}

function quatMulInto(a, b, out) {
  const ax = a.x, ay = a.y, az = a.z, aw = a.w;
  const bx = b.x, by = b.y, bz = b.z, bw = b.w;
  out.x = aw * bx + ax * bw + ay * bz - az * by;
  out.y = aw * by - ax * bz + ay * bw + az * bx;
  out.z = aw * bz + ax * by - ay * bx + az * bw;
  out.w = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

function quatVecInto(q, vx, vy, vz, out) {
  const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  out.x = vx + qw * tx + (qy * tz - qz * ty);
  out.y = vy + qw * ty + (qz * tx - qx * tz);
  out.z = vz + qw * tz + (qx * ty - qy * tx);
  return out;
}

const _undoQ = { x: 0, y: 0, z: 0, w: 1 };
const _tmpQ = { x: 0, y: 0, z: 0, w: 1 };
const _relQ = { x: 0, y: 0, z: 0, w: 1 };
const _invRelQ = { x: 0, y: 0, z: 0, w: 1 };

function quatsMatch(a, b) {
  const dot = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w;
  return Math.abs(dot) > 1 - 1e-6;
}

export function applyGuardedAdditiveQuat(boneQuat, deltaQuat, state) {
  if (!boneQuat || !deltaQuat || !state) return;
  if (state.hasLast && quatsMatch(boneQuat, state.lastResult)) {
    // Mixer did not overwrite this bone since last frame: undo previous offset first.
    const la = state.lastApplied;
    _undoQ.x = -la.x; _undoQ.y = -la.y; _undoQ.z = -la.z; _undoQ.w = la.w;
    quatMulInto(boneQuat, _undoQ, _tmpQ);
    boneQuat.x = _tmpQ.x; boneQuat.y = _tmpQ.y; boneQuat.z = _tmpQ.z; boneQuat.w = _tmpQ.w;
  }
  quatMulInto(boneQuat, deltaQuat, _tmpQ);
  quatNormalize(_tmpQ);
  boneQuat.x = _tmpQ.x; boneQuat.y = _tmpQ.y; boneQuat.z = _tmpQ.z; boneQuat.w = _tmpQ.w;

  state.lastApplied.x = deltaQuat.x;
  state.lastApplied.y = deltaQuat.y;
  state.lastApplied.z = deltaQuat.z;
  state.lastApplied.w = deltaQuat.w;
  state.lastResult.x = boneQuat.x;
  state.lastResult.y = boneQuat.y;
  state.lastResult.z = boneQuat.z;
  state.lastResult.w = boneQuat.w;
  state.hasLast = true;
}

export function clearGuardedAdditiveQuat(boneQuat, state) {
  if (!state || !state.hasLast) return;
  if (boneQuat && quatsMatch(boneQuat, state.lastResult)) {
    const la = state.lastApplied;
    _undoQ.x = -la.x; _undoQ.y = -la.y; _undoQ.z = -la.z; _undoQ.w = la.w;
    quatMulInto(boneQuat, _undoQ, _tmpQ);
    quatNormalize(_tmpQ);
    boneQuat.x = _tmpQ.x; boneQuat.y = _tmpQ.y; boneQuat.z = _tmpQ.z; boneQuat.w = _tmpQ.w;
  }
  state.lastApplied.x = 0; state.lastApplied.y = 0; state.lastApplied.z = 0; state.lastApplied.w = 1;
  state.hasLast = false;
}

/**
 * Compute roll-invariant local eye-bone yaw (+ = character left) and pitch (+ = down)
 * axes from head and eye world/armature rest quaternions.
 * Pure math, zero allocations when outYawAxis/outPitchAxis are passed.
 */
export function computeLocalEyeAxesFromHeadToEye(headQuat, eyeQuat, outYawAxis = null, outPitchAxis = null) {
  const yOut = outYawAxis || { x: 0, y: 1, z: 0 };
  const pOut = outPitchAxis || { x: 1, y: 0, z: 0 };
  if (!headQuat || !eyeQuat) return { yawAxis: yOut, pitchAxis: pOut };
  // headToEye = conj(headQuat) * eyeQuat
  _undoQ.x = -headQuat.x; _undoQ.y = -headQuat.y; _undoQ.z = -headQuat.z; _undoQ.w = headQuat.w;
  quatMulInto(_undoQ, eyeQuat, _relQ);
  quatNormalize(_relQ);
  _invRelQ.x = -_relQ.x; _invRelQ.y = -_relQ.y; _invRelQ.z = -_relQ.z; _invRelQ.w = _relQ.w;
  quatVecInto(_invRelQ, 0, 1, 0, yOut);
  quatVecInto(_invRelQ, 1, 0, 0, pOut);
  const yl = Math.hypot(yOut.x, yOut.y, yOut.z);
  if (yl > 1e-8) { yOut.x /= yl; yOut.y /= yl; yOut.z /= yl; }
  const pl = Math.hypot(pOut.x, pOut.y, pOut.z);
  if (pl > 1e-8) { pOut.x /= pl; pOut.y /= pl; pOut.z /= pl; }
  return { yawAxis: yOut, pitchAxis: pOut };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Deterministic hash -> [0,1)
export function hash01(seed) {
  const x = Math.sin((Number(seed) || 0) * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function fract(x) {
  return x - Math.floor(x);
}

/**
 * Critically damped scalar spring step (stable, no overshoot).
 * Mutates spring {v, x}. `target` and `halflife` in same time units as dt.
 */
export function stepDampedSpring(spring, target, halflife, dt) {
  const h = Number.isFinite(halflife) && halflife > 1e-4 ? halflife : 0.08;
  const t = Number.isFinite(dt) && dt > 0 ? (dt > 0.05 ? 0.05 : dt) : 0;
  // Analytical critically damped: exp decay factor
  const y = Math.exp(-0.6931471806 * t / h); // 2^(-t/halflife)
  const x = spring.x;
  const v = spring.v;
  // Critically damped closed form: x = (j + k*t)*e^(-omega*t) + target
  // Use omega = ln(2)/halflife for intuitive halflife control.
  const omega = 0.6931471806 / h;
  const j = x - target;
  const k = v + omega * j;
  const e = Math.exp(-omega * t);
  spring.x = target + (j + k * t) * e;
  spring.v = (k - omega * (j + k * t)) * e;
  // Guard tiny denormals
  if (Math.abs(spring.x - target) < 1e-5 && Math.abs(spring.v) < 1e-5) {
    spring.x = target;
    spring.v = 0;
  }
  return spring.x;
}

export function createSpring(value = 0) {
  return { x: Number.isFinite(value) ? value : 0, v: 0 };
}

export function resetSpring(spring, value = 0) {
  spring.x = Number.isFinite(value) ? value : 0;
  spring.v = 0;
  return spring;
}

function smooth01(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function createFacialRigState({
  seed = 0,
  hasMorphBlink = false,
  hasMorphSmileLR = false,
  hasMorphFrownLR = false,
  role = null
} = {}) {
  const s = (Number.isFinite(seed) ? seed : 0) * 1.0;
  return {
    seed: s,
    role: typeof role === "string" ? role : null,
    hasMorphBlink: Boolean(hasMorphBlink),
    hasMorphSmileLR: Boolean(hasMorphSmileLR),
    hasMorphFrownLR: Boolean(hasMorphFrownLR),

    // Blink state machine
    nextBlinkAt: 0.8 + hash01(s + 0.17) * 2.2,
    blinkStart: -999,
    blinkDurClose: 0.065,
    blinkDurOpen: 0.145,
    blinkClosing: false,
    blinkHold: 0,
    blinkAmount: 0,
    pendingDouble: false,

    // Gaze / saccade
    gazeYaw: createSpring(0),
    gazePitch: createSpring(0),
    gazeTargetYaw: 0,
    gazeTargetPitch: 0,
    nextSaccadeAt: 0.2 + hash01(s + 1.3) * 0.6,
    nextMicroAt: 0.1 + hash01(s + 2.1) * 0.25,
    microYaw: 0,
    microPitch: 0,
    lastGazeYawForBlink: 0,
    lastGazePitchForBlink: 0,

    // Head follow (lags eyes)
    headYaw: createSpring(0),
    headPitch: createSpring(0),

    // Social glance
    socialCooldownUntil: 2.0 + hash01(s + 3.7) * 3.0,
    socialActiveUntil: -999,
    socialBrowFlashUntil: -999,
    socialLookAwayUntil: -999,
    socialSide: hash01(s + 4.1) < 0.5 ? -1 : 1,

    // Smoker expression springs (restraint)
    mouthPucker: createSpring(0),
    mouthFunnel: createSpring(0),
    mouthClose: createSpring(0),
    jawOpen: createSpring(0),
    eyeSquint: createSpring(0),
    browDown: createSpring(0),
    mouthSmile: createSpring(0),

    // Output cache for LOD-skip frame continuity
    lastT: -999,
    initialized: false
  };
}

export function createFacialRigOutput() {
  return {
    blinkL: 0, blinkR: 0,
    gazeYaw: 0, gazePitch: 0,
    headYaw: 0, headPitch: 0,
    neckYaw: 0, neckPitch: 0,
    jawOpen: 0, mouthPucker: 0, mouthFunnel: 0, mouthClose: 0,
    mouthSmile: 0, mouthSmileL: 0, mouthSmileR: 0,
    mouthFrown: 0, mouthFrownL: 0, mouthFrownR: 0,
    mouthPress: 0, mouthShrugUpper: 0, mouthStretch: 0,
    browDownL: 0, browDownR: 0, browInnerUp: 0,
    browOuterUpL: 0, browOuterUpR: 0,
    eyeSquintL: 0, eyeSquintR: 0,
    eyeWideL: 0, eyeWideR: 0,
    noseSneerL: 0, noseSneerR: 0,
    cheekL: 0, cheekR: 0,
    useMorphBlink: false,
    lod: FACIAL_LOD_FULL,
    socialActive: false
  };
}

function resetOutput(out) {
  out.blinkL = 0; out.blinkR = 0;
  out.gazeYaw = 0; out.gazePitch = 0;
  out.headYaw = 0; out.headPitch = 0;
  out.neckYaw = 0; out.neckPitch = 0;
  out.jawOpen = 0; out.mouthPucker = 0; out.mouthFunnel = 0; out.mouthClose = 0;
  out.mouthSmile = 0; out.mouthSmileL = 0; out.mouthSmileR = 0;
  out.mouthFrown = 0; out.mouthFrownL = 0; out.mouthFrownR = 0;
  out.mouthPress = 0; out.mouthShrugUpper = 0; out.mouthStretch = 0;
  out.browDownL = 0; out.browDownR = 0; out.browInnerUp = 0;
  out.browOuterUpL = 0; out.browOuterUpR = 0;
  out.eyeSquintL = 0; out.eyeSquintR = 0;
  out.eyeWideL = 0; out.eyeWideR = 0;
  out.noseSneerL = 0; out.noseSneerR = 0;
  out.cheekL = 0; out.cheekR = 0;
  out.socialActive = false;
}

function computeBlinkEnvelope(state, t) {
  const dtSinceStart = t - state.blinkStart;
  if (dtSinceStart < 0) return 0;
  const closeDur = state.blinkDurClose;
  const hold = state.blinkHold;
  const openDur = state.blinkDurOpen;
  const total = closeDur + hold + openDur;
  if (dtSinceStart >= total) return 0;
  if (dtSinceStart < closeDur) {
    return smooth01(dtSinceStart / Math.max(1e-4, closeDur));
  }
  if (dtSinceStart < closeDur + hold) {
    return 1;
  }
  const openT = (dtSinceStart - closeDur - hold) / Math.max(1e-4, openDur);
  return 1 - smooth01(openT);
}

function scheduleNextBlink(state, t) {
  // 2.2 - 6.5s interval, deterministic
  const n = hash01(state.seed + t * 3.17 + state.nextBlinkAt * 1.91);
  state.nextBlinkAt = t + 2.2 + n * 4.3;
  state.pendingDouble = hash01(state.seed + t * 7.3 + 0.5) < 0.15;
}

function triggerBlink(state, t, { fast = false } = {}) {
  state.blinkStart = t;
  state.blinkDurClose = fast ? 0.055 : 0.065;
  state.blinkHold = fast ? 0.01 : 0.018;
  state.blinkDurOpen = fast ? 0.11 : 0.145;
  state.blinkClosing = true;
}

export function resolveFacialLod(distance, isVisible = true) {
  if (!isVisible) return FACIAL_LOD_SKIP;
  const d = Number.isFinite(distance) ? distance : 0;
  if (d > FACIAL_LOD_MID_DIST) return FACIAL_LOD_SKIP;
  if (d > FACIAL_LOD_FULL_DIST) return FACIAL_LOD_MID;
  return FACIAL_LOD_FULL;
}

function normalizeAngleRad(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

function degToRad(deg) { return deg * (Math.PI / 180); }

function computeSocialTarget(state, ctx, outTarget) {
  outTarget.active = false;
  outTarget.yaw = 0;
  outTarget.pitch = 0;
  outTarget.browFlash = 0;
  outTarget.smile = 0;
  if (ctx.role === "smoker") return outTarget; // smoker stays in own world; no social grin
  const dist = Number.isFinite(ctx.distance) ? ctx.distance : Infinity;
  if (dist > SOCIAL_GLANCE_DIST) return outTarget;

  const dx = (ctx.observerX ?? 0) - (ctx.charX ?? 0);
  const dz = (ctx.observerZ ?? 0) - (ctx.charZ ?? 0);
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return outTarget;
  // Character forward in world for GLB: (sin(yaw), cos(yaw)) for our convention?
  // In this project yaw 0 faces +Z in some places but GLB specs comment says +PI/2 faces +X (east), -PI/2 faces -X.
  // That means forward = (sin(yaw), cos(yaw)).
  const fwdX = Math.sin(ctx.charYaw ?? 0);
  const fwdZ = Math.cos(ctx.charYaw ?? 0);
  const toObsX = dx / len;
  const toObsZ = dz / len;
  const dot = fwdX * toObsX + fwdZ * toObsZ;
  const coneCos = Math.cos(degToRad(SOCIAL_GLANCE_HALF_CONE_DEG));
  if (dot < coneCos) return outTarget;

  const t = ctx.t;
  if (t < state.socialLookAwayUntil) return outTarget;
  if (t >= state.socialActiveUntil) {
    // Can start a new glance?
    if (t < state.socialCooldownUntil) return outTarget;
    // Start glance
    state.socialActiveUntil = t + 0.85 + hash01(state.seed + t * 2.3) * 0.55;
    state.socialBrowFlashUntil = t + 0.22;
    state.socialLookAwayUntil = state.socialActiveUntil + 4.0 + hash01(state.seed + t * 4.7) * 4.0;
    state.socialCooldownUntil = state.socialLookAwayUntil + 2.0 + hash01(state.seed + t * 5.1) * 3.0;
  }

  // Compute local yaw to observer relative to character facing
  // signed angle from forward to toObs around Y
  const cross = fwdX * toObsZ - fwdZ * toObsX; // sin component
  const relYaw = Math.atan2(-cross, dot); // positive = look left in our convention
  outTarget.active = true;
  outTarget.yaw = clamp(relYaw, -0.55, 0.55);
  outTarget.pitch = clamp((1.55 - (ctx.observerY ?? 1.6)) * 0.15, -0.18, 0.18);
  outTarget.browFlash = t < state.socialBrowFlashUntil ? (1 - (t - (state.socialBrowFlashUntil - 0.22)) / 0.22) : 0;
  // Subtle smile during active glance, fades out
  const glanceRemaining = state.socialActiveUntil - t;
  outTarget.smile = glanceRemaining > 0 ? clamp(glanceRemaining / 0.4, 0, 1) * 0.18 : 0;
  return outTarget;
}

// Reusable social target to avoid per-frame allocation
const _socialTarget = { active: false, yaw: 0, pitch: 0, browFlash: 0, smile: 0 };

/**
 * Step facial rig. Mutates `state` and `out`. Zero allocations.
 *
 * ctx: {
 *   t, dt, reducedMotion, distance, isVisible,
 *   observerX, observerY, observerZ,
 *   charX, charZ, charYaw,
 *   role, // 'smoker'|'pharmacy-clerk'|...
 *   smokingPhase, // 0..1 loop phase (optional)
 *   puffAmount,   // 0..1 (optional)
 *   isSmokingClipActive // bool
 * }
 */
export function stepFacialRig(state, ctx = {}, out = null) {
  const o = out || createFacialRigOutput();
  resetOutput(o);
  o.useMorphBlink = Boolean(state.hasMorphBlink);

  const t = Number.isFinite(ctx.t) ? ctx.t : 0;
  const dtRaw = Number.isFinite(ctx.dt) ? ctx.dt : 0.016;
  const dt = dtRaw < 0 ? 0 : (dtRaw > 0.05 ? 0.05 : dtRaw);
  const reducedMotion = Boolean(ctx.reducedMotion);
  const lod = resolveFacialLod(ctx.distance, ctx.isVisible !== false);
  o.lod = lod;

  if (lod === FACIAL_LOD_SKIP) {
    // Hold eyes mostly closed-ish? No, keep neutral/rest pose to avoid stuck blink.
    // Just leave output at zeros (rest).
    state.lastT = t;
    return o;
  }

  if (reducedMotion) {
    // Freeze gaze/saccades/head sway cleanly at rest.
    resetSpring(state.gazeYaw, 0);
    resetSpring(state.gazePitch, 0);
    resetSpring(state.headYaw, 0);
    resetSpring(state.headPitch, 0);
    resetSpring(state.mouthPucker, 0);
    resetSpring(state.mouthFunnel, 0);
    resetSpring(state.mouthClose, 0);
    resetSpring(state.jawOpen, 0);
    resetSpring(state.eyeSquint, 0);
    resetSpring(state.browDown, 0);
    resetSpring(state.mouthSmile, 0);
    state.blinkAmount = 0;
    state.nextBlinkAt = t + 3.0;
    state.lastT = t;
    // Keep peaceful sleep handling below? reducedMotion means no motion; sleep should still look closed if role is sleeper.
    if (ctx.role === "sleeper") {
      o.blinkL = 1; o.blinkR = 1;
      o.lod = lod;
      o.useMorphBlink = Boolean(state.hasMorphBlink);
      state.blinkAmount = 1;
      return o;
    }
    return o;
  }

  // --- Blink (all LODs except skip) ---
  if (!state.initialized) {
    state.initialized = true;
    state.nextBlinkAt = t + 0.8 + hash01(state.seed + 0.17) * 2.2;
  }

  // Reflexive blink on >18deg gaze shift
  const gazeDeltaDeg = Math.abs((state.gazeTargetYaw - state.lastGazeYawForBlink) * (180 / Math.PI))
    + Math.abs((state.gazeTargetPitch - state.lastGazePitchForBlink) * (180 / Math.PI)) * 0.5;
  if (gazeDeltaDeg > GAZE_REFLEX_BLINK_DEG && (t - state.blinkStart) > 0.35) {
    triggerBlink(state, t, { fast: true });
    state.lastGazeYawForBlink = state.gazeTargetYaw;
    state.lastGazePitchForBlink = state.gazeTargetPitch;
    // don't push nextBlinkAt too far; keep natural schedule
  }

  if (t >= state.nextBlinkAt && (t - state.blinkStart) > 0.25) {
    triggerBlink(state, t, { fast: false });
    scheduleNextBlink(state, t);
  }

  // Double blink
  if (state.pendingDouble && (t - state.blinkStart) > 0.22 && (t - state.blinkStart) < 0.26 && state.blinkAmount < 0.05) {
    // trigger second blink shortly after first finishes
    triggerBlink(state, t + 0.001, { fast: false });
    state.pendingDouble = false;
  }

  const blink = computeBlinkEnvelope(state, t);
  state.blinkAmount = blink;
  o.blinkL = blink;
  o.blinkR = blink;

  // --- Mid LOD: blink + gentle head only, no gaze saccades/social ---
  if (lod === FACIAL_LOD_MID) {
    // Keep blink alive at distance (cheap and reads well).
    const idleYaw = Math.sin(t * 0.28 + state.seed * 0.7) * 0.06;
    const idlePitch = Math.sin(t * 0.19 + state.seed * 1.3) * 0.025;
    stepDampedSpring(state.headYaw, idleYaw, 0.35, dt);
    stepDampedSpring(state.headPitch, idlePitch, 0.35, dt);
    o.headYaw = state.headYaw.x;
    o.headPitch = state.headPitch.x;
    o.neckYaw = state.headYaw.x * 0.35;
    o.neckPitch = state.headPitch.x * 0.35;
    // Blink envelope (no saccades/reflex/social).
    if (t >= state.nextBlinkAt && (t - state.blinkStart) > 0.25) {
      triggerBlink(state, t, { fast: false });
      scheduleNextBlink(state, t);
    }
    if (state.pendingDouble && (t - state.blinkStart) > 0.22 && (t - state.blinkStart) < 0.26 && state.blinkAmount < 0.05) {
      triggerBlink(state, t + 0.001, { fast: false });
      state.pendingDouble = false;
    }
    const blinkMid = computeBlinkEnvelope(state, t);
    state.blinkAmount = blinkMid;
    o.blinkL = blinkMid;
    o.blinkR = blinkMid;
    state.lastT = t;
    return o;
  }

  // --- Full LOD: gaze saccades + social + head follow + expressions ---
  // Saccade target updates
  if (t >= state.nextSaccadeAt) {
    const n1 = hash01(state.seed + t * 5.11 + 1.0);
    const n2 = hash01(state.seed + t * 3.73 + 2.0);
    // Base idle gaze range (restrained)
    state.gazeTargetYaw = (n1 - 0.5) * 0.42;
    state.gazeTargetPitch = (n2 - 0.5) * 0.22;
    state.nextSaccadeAt = t + 0.25 + hash01(state.seed + t * 2.9) * 1.15; // 0.25-1.4s fixation
  }
  // Micro-saccades
  if (t >= state.nextMicroAt) {
    state.microYaw = (hash01(state.seed + t * 11.3) - 0.5) * 0.035;
    state.microPitch = (hash01(state.seed + t * 13.7) - 0.5) * 0.02;
    state.nextMicroAt = t + 0.08 + hash01(state.seed + t * 9.1) * 0.18;
  }

  computeSocialTarget(state, ctx, _socialTarget);

  let targetYaw = state.gazeTargetYaw + state.microYaw;
  let targetPitch = state.gazeTargetPitch + state.microPitch;
  let socialSmile = 0;
  let socialBrow = 0;

  if (_socialTarget.active) {
    targetYaw = _socialTarget.yaw;
    targetPitch = _socialTarget.pitch;
    socialSmile = _socialTarget.smile;
    socialBrow = _socialTarget.browFlash * 0.18;
    o.socialActive = true;
  }

  // Smoking behavior: separate inhale peak (lips closed on filter, zero jawOpen),
  // exhale (released pucker, gentle funnel + tiny relaxed jawOpen), and calm resting (closed mouth).
  let smokePucker = 0;
  let smokeFunnel = 0;
  let smokeClose = 0;
  let smokeJaw = 0;
  let smokeSquint = 0;
  let smokeBrowDown = 0;
  if (ctx.role === "smoker" && ctx.isSmokingClipActive) {
    const p = clamp(Number(ctx.puffAmount) || 0, 0, 1);
    const hasInhale = Number.isFinite(ctx.inhaleAmount);
    const inh = hasInhale ? clamp(ctx.inhaleAmount, 0, 1) : 0;
    if (inh > 0.01) {
      // Inhale peak: genuinely pursed lips snug around the filter, zero jawOpen
      // (zero teeth poke-through). Brows stay at sculpt rest: Frank's base sculpt
      // already has lowered hooded brows, so any browDown reads as an angry scowl.
      smokePucker = clamp(inh * 0.73, 0, 0.78);
      smokeFunnel = clamp(inh * 0.26, 0, 0.30);
      smokeClose = clamp(inh * 0.32, 0, 0.38);
      smokeJaw = 0;
      smokeSquint = clamp(inh * 0.18, 0, 0.20);
      smokeBrowDown = 0;
    } else if (p > 0.01) {
      // Exhale: pucker fully releases (spring-decayed), soft funnel, calm jaw.
      smokePucker = hasInhale ? 0 : clamp(p * 0.55, 0, 0.55);
      smokeFunnel = clamp(p * 0.45, 0, 0.42);
      smokeClose = clamp(p * 0.10, 0, 0.18);
      smokeJaw = clamp(p * 0.02, 0, 0.02);
      smokeSquint = clamp(p * 0.06, 0, 0.10);
      smokeBrowDown = 0;
    } else {
      // Resting/idle: calm closed mouth.
      smokePucker = 0;
      smokeFunnel = 0;
      smokeClose = 0;
      smokeJaw = 0;
      smokeSquint = 0;
      smokeBrowDown = 0;
    }
    // Look slightly down/aside during inhale
    const focus = hasInhale ? inh : p;
    targetPitch += focus * 0.05;
    targetYaw += Math.sin(t * 0.25 + state.seed) * 0.04;
  } else if (ctx.role === "sleeper") {
    // peaceful sleep: eyes closed, no gaze
    o.blinkL = 1; o.blinkR = 1;
    state.blinkAmount = 1;
    resetSpring(state.gazeYaw, 0);
    resetSpring(state.gazePitch, 0);
    resetSpring(state.headYaw, 0);
    resetSpring(state.headPitch, 0);
    o.jawOpen = 0.02; // tiny relaxed jaw
    state.lastT = t;
    return o;
  }

  // Clamp targets
  targetYaw = clamp(targetYaw, -0.45, 0.45);
  targetPitch = clamp(targetPitch, -0.28, 0.24);

  // Detect big gaze shift for reflex blink tracking
  const gazeShift = Math.abs(targetYaw - state.lastGazeYawForBlink) * (180 / Math.PI);
  if (gazeShift > GAZE_REFLEX_BLINK_DEG) {
    // mark for reflex on next step/frame (handled above) by updating target history now
    // but only commit when we actually trigger; store pending via lastGazeYawForBlink comparison
  }

  // Eyes spring quickly to target
  stepDampedSpring(state.gazeYaw, targetYaw, 0.06, dt);
  stepDampedSpring(state.gazePitch, targetPitch, 0.06, dt);

  // After eye spring settles near a big shift, record for reflex comparison
  if (Math.abs(state.gazeYaw.x - state.lastGazeYawForBlink) > degToRad(GAZE_REFLEX_BLINK_DEG) * 0.6) {
    // handled by trigger condition above; update baseline when blink triggered or when small
  }
  // Update baseline continuously but slowly so a new large jump is detected
  const baseBlend = 1 - Math.exp(-dt * 1.5);
  state.lastGazeYawForBlink += (state.gazeYaw.x - state.lastGazeYawForBlink) * baseBlend;
  state.lastGazePitchForBlink += (state.gazePitch.x - state.lastGazePitchForBlink) * baseBlend;

  o.gazeYaw = state.gazeYaw.x;
  o.gazePitch = state.gazePitch.x;

  // Head follows eyes with lag (smaller amplitude)
  const headTargetYaw = clamp(targetYaw * 0.35, -0.22, 0.22);
  const headTargetPitch = clamp(targetPitch * 0.30, -0.12, 0.12);
  stepDampedSpring(state.headYaw, headTargetYaw, 0.22, dt);
  stepDampedSpring(state.headPitch, headTargetPitch, 0.22, dt);
  o.headYaw = state.headYaw.x;
  o.headPitch = state.headPitch.x;
  o.neckYaw = state.headYaw.x * 0.35;
  o.neckPitch = state.headPitch.x * 0.35;

  // Eyelid pitch droop when looking down
  const droop = clamp(o.gazePitch * 0.35, 0, 0.12);
  if (droop > 0) {
    o.blinkL = clamp(o.blinkL + droop, 0, 1);
    o.blinkR = clamp(o.blinkR + droop, 0, 1);
  }

  // Expression springs
  stepDampedSpring(state.mouthPucker, smokePucker, 0.10, dt);
  stepDampedSpring(state.mouthFunnel, smokeFunnel, 0.12, dt);
  stepDampedSpring(state.mouthClose, smokeClose, 0.10, dt);
  stepDampedSpring(state.jawOpen, smokeJaw, 0.12, dt);
  stepDampedSpring(state.eyeSquint, smokeSquint, 0.10, dt);
  stepDampedSpring(state.browDown, smokeBrowDown, 0.14, dt);
  stepDampedSpring(state.mouthSmile, socialSmile, 0.12, dt);

  o.mouthPucker = clamp(state.mouthPucker.x, 0, 0.85);
  o.mouthFunnel = clamp(state.mouthFunnel.x, 0, 0.6);
  o.mouthClose = clamp(state.mouthClose.x, 0, 0.6);
  o.jawOpen = clamp(state.jawOpen.x, 0, 0.35);
  o.eyeSquintL = clamp(state.eyeSquint.x, 0, 0.35);
  o.eyeSquintR = clamp(state.eyeSquint.x, 0, 0.35);
  o.browDownL = clamp(state.browDown.x + socialBrow * 0.2, 0, 0.35);
  o.browDownR = clamp(state.browDown.x + socialBrow * 0.2, 0, 0.35);
  o.browInnerUp = clamp(socialBrow, 0, 0.25);

  // Social smile: slight L/R asymmetry when available, else symmetric
  const smile = clamp(state.mouthSmile.x, 0, 0.28);
  if (state.hasMorphSmileLR) {
    o.mouthSmileL = smile;
    o.mouthSmileR = smile * 0.82; // slight asymmetry
  } else {
    o.mouthSmile = smile;
  }
  // frown not driven for now (kept for mapping completeness)
  if (state.hasMorphFrownLR) {
    o.mouthFrownL = 0;
    o.mouthFrownR = 0;
  } else {
    o.mouthFrown = 0;
  }

  // Cheek puff proxy for smoker inhale (for bone fallback / subtle)
  o.cheekL = clamp(smokePucker * 0.25, 0, 0.2);
  o.cheekR = clamp(smokePucker * 0.25, 0, 0.2);

  state.lastT = t;
  return o;
}

/**
 * Map canonical rig output to a mesh's morphTargetDictionary/influences.
 * `binding` is a per-mesh map built once: { morphName: index, ... }.
 * `out` is the facial rig output. Zero allocations.
 */
export function applyMorphWeights(binding, influences, out, { symmetricSmile = true, symmetricFrown = true } = {}) {
  if (!binding || !influences || !out) return;
  const set = (name, value) => {
    const idx = binding[name];
    if (idx === undefined) return;
    const v = Number.isFinite(value) ? value : 0;
    influences[idx] = v < 0 ? 0 : (v > 1 ? 1 : v);
  };

  if (out.useMorphBlink) {
    if (binding.eyeBlinkLeft !== undefined) set("eyeBlinkLeft", out.blinkL);
    if (binding.eyeBlinkRight !== undefined) set("eyeBlinkRight", out.blinkR);
  }

  set("jawOpen", out.jawOpen);
  set("mouthPucker", out.mouthPucker);
  set("mouthFunnel", out.mouthFunnel);
  set("mouthClose", out.mouthClose);
  set("mouthPress", out.mouthPress);
  set("mouthShrugUpper", out.mouthShrugUpper);
  set("mouthStretch", out.mouthStretch);

  // Smile: prefer L/R if present, else symmetric
  if (binding.mouthSmileLeft !== undefined || binding.mouthSmileRight !== undefined) {
    set("mouthSmileLeft", out.mouthSmileL ?? out.mouthSmile ?? 0);
    set("mouthSmileRight", out.mouthSmileR ?? out.mouthSmile ?? 0);
  } else if (binding.mouthSmile !== undefined) {
    // symmetric fallback (man_smoker.glb)
    const v = out.mouthSmile ?? ((Number(out.mouthSmileL) || 0) + (Number(out.mouthSmileR) || 0)) * 0.5;
    set("mouthSmile", symmetricSmile ? v : v);
  }

  // Frown: prefer L/R if present, else symmetric
  if (binding.mouthFrownLeft !== undefined || binding.mouthFrownRight !== undefined) {
    set("mouthFrownLeft", out.mouthFrownL ?? out.mouthFrown ?? 0);
    set("mouthFrownRight", out.mouthFrownR ?? out.mouthFrown ?? 0);
  } else if (binding.mouthFrown !== undefined) {
    const v = out.mouthFrown ?? ((Number(out.mouthFrownL) || 0) + (Number(out.mouthFrownR) || 0)) * 0.5;
    set("mouthFrown", symmetricFrown ? v : v);
  }

  set("browDownLeft", out.browDownL);
  set("browDownRight", out.browDownR);
  set("browInnerUp", out.browInnerUp);
  set("browOuterUpLeft", out.browOuterUpL);
  set("browOuterUpRight", out.browOuterUpR);

  set("eyeSquintLeft", out.eyeSquintL);
  set("eyeSquintRight", out.eyeSquintR);
  set("eyeWideLeft", out.eyeWideL);
  set("eyeWideRight", out.eyeWideR);

  set("noseSneerLeft", out.noseSneerL);
  set("noseSneerRight", out.noseSneerR);
}

/**
 * Build a per-mesh morph binding (name->index) for the morphs we care about.
 * Returns null when mesh has no morph targets.
 */
export function buildMorphBinding(mesh) {
  const dict = mesh?.morphTargetDictionary;
  const infl = mesh?.morphTargetInfluences;
  if (!dict || !infl) return null;
  // Only bind known names to avoid accidental writes; but we can just keep dict as binding.
  // Return the dict itself (reference) - caller uses it as name->index map.
  return dict;
}

export function hasMorph(meshBinding, name) {
  return Boolean(meshBinding && meshBinding[name] !== undefined);
}
