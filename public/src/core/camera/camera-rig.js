// Swappable third-person / overhead / first-person camera rig.
// Pure and platform-neutral: no DOM, WebGL, storage, or network access.
// The browser shell feeds a player anchor, optional look target, orbit input,
// and static obstacle AABBs; this module returns the smoothed camera pose.

export const CAMERA_RIG_VERSION = 1;
export const CAMERA_MODES = Object.freeze(["first-person", "third-person", "overhead"]);

export const DEFAULT_CAMERA_RIG = Object.freeze({
  transitionSeconds: 0.35,
  positionFollowRate: 14,
  targetFollowRate: 18,
  lookSensitivity: 0.0022,
  pitchSensitivity: 0.0018,
  zoomSensitivity: 0.0015,
  minZoom: 0.5,
  maxZoom: 1.8,
  minDistance: 0.8,
  maxDistance: 16,
  collisionMargin: 0.28,
  collisionBackoff: 0.02,
  maxStepSeconds: 0.1,
  defaultEyeHeight: 1.65
});

// Per-mode framing profiles. Radians, meters. Pitch is positive looking up.
const MODE_PROFILES = Object.freeze({
  "first-person": Object.freeze({
    mode: "first-person",
    distance: 0,
    lookAhead: 8,
    shoulderOffset: 0,
    targetHeight: 0,
    pitchMin: -1.35,
    pitchMax: 1.35,
    fov: 68,
    collisionPadding: 0.06,
    avatarVisible: false
  }),
  "third-person": Object.freeze({
    mode: "third-person",
    distance: 4.8,
    lookAhead: 0,
    shoulderOffset: 0.45,
    targetHeight: 0.12,
    pitchMin: -1.15,
    pitchMax: 0.55,
    fov: 56,
    collisionPadding: 0.28,
    avatarVisible: true
  }),
  overhead: Object.freeze({
    mode: "overhead",
    distance: 11,
    lookAhead: 2.5,
    shoulderOffset: 0,
    targetHeight: 0.4,
    pitchMin: -1.5,
    pitchMax: -0.95,
    fov: 48,
    collisionPadding: 0.32,
    avatarVisible: true
  })
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function sanitizeVec3(value, fallback) {
  if (Array.isArray(value) && value.length === 3) {
    return {
      x: numberOr(value[0], fallback.x),
      y: numberOr(value[1], fallback.y),
      z: numberOr(value[2], fallback.z)
    };
  }
  if (isPlainObject(value)) {
    return {
      x: numberOr(value.x, fallback.x),
      y: numberOr(value.y, fallback.y),
      z: numberOr(value.z, fallback.z)
    };
  }
  return { x: fallback.x, y: fallback.y, z: fallback.z };
}

function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function subtract(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scale(v, factor) {
  return { x: v.x * factor, y: v.y * factor, z: v.z * factor };
}

function lerpVec3(a, b, t) {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t
  };
}

function smoothstep(t) {
  const clamped = clamp(t, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

/** Unit view direction for a yaw/pitch pair (+Y up, yaw 0 faces -Z). */
export function directionFromAngles(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp
  };
}

function flatForward(yaw) {
  return { x: Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
}

function rightFromYaw(yaw) {
  return { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
}

export function isCameraMode(value) {
  return CAMERA_MODES.includes(value);
}

export function getCameraModeProfile(mode) {
  const profile = MODE_PROFILES[isCameraMode(mode) ? mode : "third-person"];
  return { ...profile };
}

/** Vertical FOV for a mode without allocating a profile copy (per-frame safe). */
export function getCameraModeFov(mode) {
  return MODE_PROFILES[isCameraMode(mode) ? mode : "third-person"].fov;
}

function normalizePose(pose) {
  return {
    position: sanitizeVec3(pose?.position, { x: 0, y: 0, z: 0 }),
    target: sanitizeVec3(pose?.target, { x: 0, y: 0, z: -1 })
  };
}

export function createCameraRigState(options = {}) {
  const mode = isCameraMode(options.mode) ? options.mode : "third-person";
  const profile = MODE_PROFILES[mode];
  const yaw = numberOr(options.yaw, 0);
  const pitch = clamp(
    numberOr(options.pitch, mode === "overhead" ? -1.35 : -0.22),
    profile.pitchMin,
    profile.pitchMax
  );
  const zoom = clamp(numberOr(options.zoom, 1), DEFAULT_CAMERA_RIG.minZoom, DEFAULT_CAMERA_RIG.maxZoom);
  const anchor = sanitizeVec3(options.anchor, { x: 0, y: DEFAULT_CAMERA_RIG.defaultEyeHeight, z: 0 });
  const base = {
    version: CAMERA_RIG_VERSION,
    mode,
    yaw,
    pitch,
    zoom,
    blend: 1,
    transition: null,
    position: { x: anchor.x, y: anchor.y, z: anchor.z },
    target: { x: anchor.x, y: anchor.y, z: anchor.z - 1 }
  };
  const pose = computeDesiredCameraPose(base, { anchor }, DEFAULT_CAMERA_RIG);
  return { ...base, position: pose.position, target: pose.target };
}

export function normalizeCameraRigState(state, fallbackAnchor) {
  if (!isPlainObject(state) || state.version !== CAMERA_RIG_VERSION) {
    return createCameraRigState({ anchor: fallbackAnchor });
  }
  const mode = isCameraMode(state.mode) ? state.mode : "third-person";
  const profile = MODE_PROFILES[mode];
  const anchor = sanitizeVec3(fallbackAnchor, { x: 0, y: DEFAULT_CAMERA_RIG.defaultEyeHeight, z: 0 });
  const normalized = {
    version: CAMERA_RIG_VERSION,
    mode,
    yaw: numberOr(state.yaw, 0),
    pitch: clamp(numberOr(state.pitch, -0.22), profile.pitchMin, profile.pitchMax),
    zoom: clamp(numberOr(state.zoom, 1), DEFAULT_CAMERA_RIG.minZoom, DEFAULT_CAMERA_RIG.maxZoom),
    blend: clamp(numberOr(state.blend, 1), 0, 1),
    transition: null,
    position: sanitizeVec3(state.position, anchor),
    target: sanitizeVec3(state.target, { x: anchor.x, y: anchor.y, z: anchor.z - 1 })
  };
  if (isPlainObject(state.transition) && normalized.blend < 1) {
    normalized.transition = {
      mode: isCameraMode(state.transition.mode) ? state.transition.mode : mode,
      position: sanitizeVec3(state.transition.position, normalized.position),
      target: sanitizeVec3(state.transition.target, normalized.target)
    };
  } else if (normalized.blend >= 1) {
    normalized.blend = 1;
  }
  return normalized;
}

/** Start a mode transition from the current pose; output stays continuous. */
export function setCameraMode(state, mode, config = DEFAULT_CAMERA_RIG) {
  const current = normalizeCameraRigState(state);
  if (!isCameraMode(mode) || mode === current.mode) return current;
  return {
    ...current,
    mode,
    blend: 0,
    transition: {
      mode: current.mode,
      position: { ...current.position },
      target: { ...current.target }
    },
    pitch: clamp(
      current.pitch,
      MODE_PROFILES[mode].pitchMin,
      MODE_PROFILES[mode].pitchMax
    ),
    zoom: clamp(current.zoom, config.minZoom, config.maxZoom)
  };
}

function computeDesiredCameraPose(state, context, config) {
  const profile = MODE_PROFILES[state.mode];
  const anchor = sanitizeVec3(context.anchor, { x: 0, y: config.defaultEyeHeight, z: 0 });
  const dir = directionFromAngles(state.yaw, state.pitch);
  const override = isPlainObject(context.lookTarget) || Array.isArray(context.lookTarget)
    ? sanitizeVec3(context.lookTarget, anchor)
    : null;

  if (state.mode === "first-person") {
    return {
      position: anchor,
      target: add(anchor, scale(dir, profile.lookAhead))
    };
  }

  const right = rightFromYaw(state.yaw);
  let target = add(override ?? anchor, scale(right, profile.shoulderOffset));
  target = { ...target, y: target.y + profile.targetHeight };
  if (state.mode === "overhead") {
    target = add(target, scale(flatForward(state.yaw), profile.lookAhead));
  }
  const distance = clamp(
    profile.distance * state.zoom,
    config.minDistance,
    config.maxDistance
  );
  return {
    position: subtract(target, scale(dir, distance)),
    target
  };
}

/**
 * Clip a desired camera boom against static world AABBs.
 * Boxes use `{ id?, min: [x,y,z], max: [x,y,z] }`; the camera is pulled toward
 * the anchor so a third-person view never leaves a room through a wall.
 */
export function resolveCameraObstacleClamp(anchor, desired, obstacles = [], margin = 0.28) {
  const origin = sanitizeVec3(anchor, { x: 0, y: 0, z: 0 });
  const goal = sanitizeVec3(desired, origin);
  const direction = subtract(goal, origin);
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!(length > 1e-9) || !Array.isArray(obstacles) || obstacles.length === 0) {
    return { position: goal, hit: false, obstacleId: null, t: 1 };
  }

  let bestT = 1;
  let bestId = null;
  for (const box of obstacles) {
    if (!isPlainObject(box) || !Array.isArray(box.min) || !Array.isArray(box.max)) continue;
    const min = box.min;
    const max = box.max;
    if (![0, 1, 2].every(axis => isFiniteNumber(min[axis]) && isFiniteNumber(max[axis]) && min[axis] <= max[axis])) {
      continue;
    }
    let tEnter = 0;
    let tExit = 1;
    let intersects = true;
    for (let axis = 0; axis < 3 && intersects; axis += 1) {
      const o = axis === 0 ? origin.x : axis === 1 ? origin.y : origin.z;
      const d = axis === 0 ? direction.x : axis === 1 ? direction.y : direction.z;
      const lo = min[axis] - margin;
      const hi = max[axis] + margin;
      if (Math.abs(d) < 1e-12) {
        if (o < lo || o > hi) intersects = false;
      } else {
        let t1 = (lo - o) / d;
        let t2 = (hi - o) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tEnter = Math.max(tEnter, t1);
        tExit = Math.min(tExit, t2);
        if (tEnter > tExit) intersects = false;
      }
    }
    if (intersects && tEnter < bestT) {
      bestT = tEnter;
      bestId = typeof box.id === "string" ? box.id : null;
    }
  }

  if (bestId === null && bestT === 1) {
    return { position: goal, hit: false, obstacleId: null, t: 1 };
  }
  const backoff = Math.min(0.5, DEFAULT_CAMERA_RIG.collisionBackoff / length);
  const t = clamp(bestT - backoff, 0, 1);
  return {
    position: add(origin, scale(direction, t)),
    hit: true,
    obstacleId: bestId,
    t
  };
}

/**
 * Advance the rig. `input` accepts `{ look: {x,y} }` pixel deltas, `zoom`,
 * and an optional `mode`. `context` accepts `{ anchor, lookTarget, obstacles }`.
 */
export function stepCameraRig(state, input = {}, context = {}, dt = 0, config = DEFAULT_CAMERA_RIG) {
  const settings = { ...DEFAULT_CAMERA_RIG, ...(isPlainObject(config) ? config : {}) };
  let current = normalizeCameraRigState(state, context.anchor);
  const look = isPlainObject(input) && isPlainObject(input.look) ? input.look : {};
  const modeRequest = isPlainObject(input) ? input.mode : undefined;
  if (isCameraMode(modeRequest) && modeRequest !== current.mode) {
    current = setCameraMode(current, modeRequest, settings);
  }
  const delta = isFiniteNumber(dt) ? clamp(dt, 0, settings.maxStepSeconds) : 0;
  if (delta === 0) return current;

  const profile = MODE_PROFILES[current.mode];
  const yaw = current.yaw + numberOr(look.x, 0) * settings.lookSensitivity;
  const pitch = clamp(
    current.pitch + numberOr(look.y, 0) * settings.pitchSensitivity,
    profile.pitchMin,
    profile.pitchMax
  );
  const zoom = clamp(
    current.zoom + numberOr(isPlainObject(input) ? input.zoom : 0, 0) * settings.zoomSensitivity,
    settings.minZoom,
    settings.maxZoom
  );

  const oriented = { ...current, yaw, pitch, zoom };
  const desired = computeDesiredCameraPose(oriented, context, settings);
  const clamped = resolveCameraObstacleClamp(
    context.anchor,
    desired.position,
    context.obstacles,
    profile.collisionPadding ?? settings.collisionMargin
  );

  let position;
  let target;
  let blend = current.blend;
  let transition = current.transition;
  if (transition) {
    blend = clamp(blend + delta / Math.max(1e-6, settings.transitionSeconds), 0, 1);
    const eased = smoothstep(blend);
    position = lerpVec3(transition.position, clamped.position, eased);
    target = lerpVec3(transition.target, desired.target, eased);
    if (blend >= 1) {
      transition = null;
      blend = 1;
    }
  } else {
    const positionFactor = 1 - Math.exp(-settings.positionFollowRate * delta);
    const targetFactor = 1 - Math.exp(-settings.targetFollowRate * delta);
    position = lerpVec3(current.position, clamped.position, positionFactor);
    target = lerpVec3(current.target, desired.target, targetFactor);
  }

  return {
    version: CAMERA_RIG_VERSION,
    mode: current.mode,
    yaw,
    pitch,
    zoom,
    blend,
    transition,
    position,
    target
  };
}

/** Current pose plus render hints for the browser shell. */
export function getCameraPose(state, context = {}, config = DEFAULT_CAMERA_RIG) {
  const current = normalizeCameraRigState(state, context.anchor);
  const profile = MODE_PROFILES[current.mode];
  const desired = computeDesiredCameraPose(current, context, { ...DEFAULT_CAMERA_RIG, ...config });
  const forward = directionFromAngles(current.yaw, current.pitch);
  return {
    mode: current.mode,
    position: { ...current.position },
    target: { ...current.target },
    forward,
    up: { x: 0, y: 1, z: 0 },
    fov: profile.fov,
    avatarVisible: profile.avatarVisible,
    desiredPosition: desired.position,
    blending: current.blend < 1
  };
}

/** JSON-safe snapshot (positions serialized as tuples). */
export function snapshotCameraState(state) {
  const current = normalizeCameraRigState(state);
  const tuple = v => [v.x, v.y, v.z];
  return {
    version: CAMERA_RIG_VERSION,
    mode: current.mode,
    yaw: current.yaw,
    pitch: current.pitch,
    zoom: current.zoom,
    blend: current.blend,
    transition: current.transition
      ? {
          mode: current.transition.mode,
          position: tuple(current.transition.position),
          target: tuple(current.transition.target)
        }
      : null,
    position: tuple(current.position),
    target: tuple(current.target)
  };
}

export function restoreCameraState(snapshot) {
  if (!isPlainObject(snapshot) || snapshot.version !== CAMERA_RIG_VERSION) {
    return createCameraRigState();
  }
  const vec = value =>
    Array.isArray(value)
      ? { x: numberOr(value[0], 0), y: numberOr(value[1], 0), z: numberOr(value[2], 0) }
      : value;
  return normalizeCameraRigState({
    ...snapshot,
    position: vec(snapshot.position),
    target: vec(snapshot.target),
    transition: isPlainObject(snapshot.transition)
      ? {
          mode: snapshot.transition.mode,
          position: vec(snapshot.transition.position),
          target: vec(snapshot.transition.target)
        }
      : null
  });
}

export function describeCameraState(state) {
  const current = normalizeCameraRigState(state);
  const p = current.position;
  return `${current.mode} camera at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}) yaw ${current.yaw.toFixed(2)} rad, pitch ${current.pitch.toFixed(2)} rad.`;
}
