// Pure state machine for skippable spaceship liftoff and submarine dive
// cutscenes. Zero DOM, zero WebGL, zero per-frame allocations when `out` is
// supplied.

export const CUTSCENE_DURATIONS = Object.freeze({
  spaceship: 3.3,
  submarine: 3.2
});

export const RETURN_LATCH_SECONDS = 2.5;

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

/**
 * Allocate a mutable boarding-cutscene state object once per scene adapter.
 */
export function createBoardingCutsceneState() {
  return {
    active: false,
    kind: null,
    elapsed: 0,
    duration: 0,
    targetPortal: null,
    vehicleOrigin: [0, 0, 0],
    transitionFired: false,
    skipRequested: false,
    pendingImmediateTransition: null,
    returnLatchSeconds: 0
  };
}

export function armBoardingReturnLatch(state, seconds = RETURN_LATCH_SECONDS) {
  if (!state) return;
  const dur = Number.isFinite(seconds) && seconds > 0 ? seconds : RETURN_LATCH_SECONDS;
  state.returnLatchSeconds = Math.max(state.returnLatchSeconds || 0, dur);
}

export function isBoardingLatched(state) {
  return Boolean(state && state.returnLatchSeconds > 0);
}

/**
 * Start a boarding cutscene. When `reducedMotion` is enabled, queues an
 * immediate transition without running the camera/vehicle animation.
 */
export function startBoardingCutscene(state, {
  kind,
  targetPortal = null,
  vehicleOrigin = null,
  reducedMotion = false
} = {}) {
  if (!state || !targetPortal) return { ok: false, reason: "Missing cutscene state or target portal." };
  if (state.active) return { ok: false, reason: "Cutscene already active." };
  const resolvedKind = kind === "submarine" ? "submarine" : (kind === "spaceship" ? "spaceship" : null);
  if (!resolvedKind) return { ok: false, reason: `Unsupported cutscene kind: ${String(kind)}` };

  if (reducedMotion) {
    state.pendingImmediateTransition = targetPortal;
    state.returnLatchSeconds = RETURN_LATCH_SECONDS;
    return { ok: true, immediate: true, kind: resolvedKind };
  }

  const ox = Number.isFinite(vehicleOrigin?.[0]) ? vehicleOrigin[0] : (Number.isFinite(targetPortal.position?.[0]) ? targetPortal.position[0] : 0);
  const oy = Number.isFinite(vehicleOrigin?.[1]) ? vehicleOrigin[1] : 0;
  const oz = Number.isFinite(vehicleOrigin?.[2]) ? vehicleOrigin[2] : (Number.isFinite(targetPortal.position?.[2]) ? targetPortal.position[2] : 0);

  state.active = true;
  state.kind = resolvedKind;
  state.elapsed = 0;
  state.duration = CUTSCENE_DURATIONS[resolvedKind];
  state.targetPortal = targetPortal;
  state.vehicleOrigin[0] = ox;
  state.vehicleOrigin[1] = oy;
  state.vehicleOrigin[2] = oz;
  state.transitionFired = false;
  state.skipRequested = false;
  state.pendingImmediateTransition = null;
  return { ok: true, immediate: false, kind: resolvedKind, duration: state.duration };
}

/**
 * Request an immediate skip on the active cutscene. The next
 * `stepBoardingCutscene` call ends the animation and fires the transition once.
 */
export function skipBoardingCutscene(state) {
  if (!state || !state.active) return false;
  state.skipRequested = true;
  return true;
}

export function createCutsceneFrameScratch() {
  return {
    active: false,
    kind: null,
    t: 0,
    liftY: 0,
    rumble: 0,
    flameScale: 0,
    smokeExpand: 0,
    diveY: 0,
    pitchRad: 0,
    foamExpand: 0,
    propSpeed: 0,
    fade: 0,
    camPos: [0, 0, 0],
    lookAt: [0, 0, 0],
    fireTransition: false,
    ended: false,
    targetPortal: null
  };
}

/**
 * Advance cutscene state by `dt` seconds and write the animation frame into
 * `out` (reused in place for zero per-frame allocations).
 */
export function stepBoardingCutscene(state, dt, out = null) {
  const frame = out || createCutsceneFrameScratch();
  const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);

  frame.active = false;
  frame.kind = null;
  frame.t = 0;
  frame.liftY = 0;
  frame.rumble = 0;
  frame.flameScale = 0;
  frame.smokeExpand = 0;
  frame.diveY = 0;
  frame.pitchRad = 0;
  frame.foamExpand = 0;
  frame.propSpeed = 0;
  frame.fade = 0;
  frame.fireTransition = false;
  frame.ended = false;
  frame.targetPortal = null;

  if (!state) return frame;

  if (state.pendingImmediateTransition) {
    const portal = state.pendingImmediateTransition;
    state.pendingImmediateTransition = null;
    state.transitionFired = true;
    frame.fireTransition = true;
    frame.ended = true;
    frame.targetPortal = portal;
    return frame;
  }

  if (!state.active) {
    if (state.returnLatchSeconds > 0) {
      state.returnLatchSeconds = Math.max(0, state.returnLatchSeconds - safeDt);
    }
    return frame;
  }

  state.elapsed = Math.min(state.duration, state.elapsed + safeDt);
  const t = state.duration > 0 ? clamp(state.elapsed / state.duration, 0, 1) : 1;
  const ox = state.vehicleOrigin[0];
  const oy = state.vehicleOrigin[1];
  const oz = state.vehicleOrigin[2];

  frame.kind = state.kind;
  frame.t = t;
  frame.fade = t > 0.8 ? clamp((t - 0.8) / 0.2, 0, 1) : 0;

  if (state.kind === "spaceship") {
    if (t <= 0.22) {
      const igniteT = t / 0.22;
      frame.liftY = 0;
      frame.flameScale = 1 + igniteT * 1.8;
      frame.rumble = igniteT;
    } else {
      const u = (t - 0.22) / 0.78;
      frame.liftY = 38 * Math.pow(u, 2.35);
      frame.flameScale = 2.8 + u * 1.4;
      frame.rumble = Math.max(0, 1 - u * 1.8);
    }
    frame.smokeExpand = clamp(t * 1.35, 0, 1);
    frame.camPos[0] = ox - 7.4;
    frame.camPos[1] = oy + 2.3 + t * 2.2;
    frame.camPos[2] = oz + 6.4;
    frame.lookAt[0] = ox;
    frame.lookAt[1] = oy + 2.4 + frame.liftY * 0.85;
    frame.lookAt[2] = oz;
  } else {
    const u = clamp((t - 0.14) / 0.86, 0, 1);
    const s = u * u * (3 - 2 * u);
    frame.diveY = -4.2 * s;
    frame.pitchRad = -0.24 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.65);
    frame.foamExpand = clamp(t * 1.4, 0, 1);
    frame.propSpeed = 4.5 + t * 8;
    frame.camPos[0] = ox - 5.2;
    frame.camPos[1] = oy + 4.4;
    frame.camPos[2] = oz + 6.6;
    frame.lookAt[0] = ox;
    frame.lookAt[1] = oy - 0.4 + frame.diveY * 0.55;
    frame.lookAt[2] = oz;
  }

  if (state.skipRequested || state.elapsed >= state.duration) {
    const portal = state.targetPortal;
    state.active = false;
    state.skipRequested = false;
    state.returnLatchSeconds = RETURN_LATCH_SECONDS;
    frame.active = false;
    frame.ended = true;
    frame.fade = 1;
    if (!state.transitionFired) {
      state.transitionFired = true;
      frame.fireTransition = true;
      frame.targetPortal = portal;
    }
    return frame;
  }

  frame.active = true;
  return frame;
}
