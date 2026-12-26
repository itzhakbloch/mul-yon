// Extra camera modes: free-fly drone, photo orbit, motion-feel layer, and a
// scripted transition path. Pure and platform-neutral: no DOM or WebGL.

import { directionFromAngles } from "./camera-rig.js";

export const CAMERA_EXTRA_VERSION = 1;
export const MOTION_FEEL_KINDS = Object.freeze(["walk", "submarine", "spaceship"]);

export const DEFAULT_DRONE_CAMERA = Object.freeze({
  speed: 9,
  boostMultiplier: 2.4,
  slowMultiplier: 0.35,
  lookSensitivity: 0.0022,
  pitchSensitivity: 0.0018,
  pitchMin: -1.5,
  pitchMax: 1.5,
  leashStiffness: 6,
  leashSlack: 1,
  floorClearance: 1.2,
  ceilingY: 60,
  maxStepSeconds: 0.1
});

export const DEFAULT_PHOTO_ORBIT = Object.freeze({
  minDistance: 2,
  maxDistance: 20,
  minFov: 20,
  maxFov: 90,
  lookSensitivity: 0.003,
  zoomSensitivity: 0.08,
  pitchMin: -1.3,
  pitchMax: 1.3,
  ruleOfThirds: Object.freeze([1 / 3, 1 / 3]),
  maxStepSeconds: 0.1
});

export const DEFAULT_MOTION_FEEL = Object.freeze({
  walkBobAmplitude: 0.035,
  walkBobFrequency: 7.5,
  walkSwayAmplitude: 0.02,
  submarineSwayAmplitude: 0.05,
  submarineSwayFrequency: 0.9,
  shipLagAmplitude: 0.08,
  shipRumbleAmplitude: 0.03,
  maxPositionOffset: 0.12,
  maxRotationOffset: 0.08,
  maxStepSeconds: 0.1
});

export const DEFAULT_TRANSITION_PATH = Object.freeze({
  durationSeconds: 1.4,
  maxVelocity: 60,
  enforceVelocityBound: true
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

function triple(value, fallback = [0, 0, 0]) {
  if (!Array.isArray(value) || value.length < 3) return [...fallback];
  return [numberOr(value[0], fallback[0]), numberOr(value[1], fallback[1]), numberOr(value[2], fallback[2])];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpTriple(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function smoothstep(t) {
  const clamped = clamp(t, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function resolveConfig(defaults, config) {
  const resolved = { ...defaults };
  if (!isPlainObject(config)) return resolved;
  for (const [key, fallback] of Object.entries(defaults)) {
    if (key === "ruleOfThirds") continue;
    if (isFiniteNumber(config[key])) resolved[key] = config[key];
  }
  if (Array.isArray(config.ruleOfThirds) && config.ruleOfThirds.length === 2) {
    resolved.ruleOfThirds = [clamp(numberOr(config.ruleOfThirds[0], 1 / 3), 0, 1), clamp(numberOr(config.ruleOfThirds[1], 1 / 3), 0, 1)];
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Free-fly scout / drone camera
// ---------------------------------------------------------------------------

export function createDroneCameraState(options = {}) {
  return {
    version: CAMERA_EXTRA_VERSION,
    position: triple(options.position, [0, 12, 0]),
    yaw: numberOr(options.yaw, 0),
    pitch: clamp(numberOr(options.pitch, -0.25), DEFAULT_DRONE_CAMERA.pitchMin, DEFAULT_DRONE_CAMERA.pitchMax),
    speed: Math.max(0, numberOr(options.speed, DEFAULT_DRONE_CAMERA.speed)),
    boost: options.boost === true
  };
}

export function normalizeDroneCameraState(state) {
  if (!isPlainObject(state) || state.version !== CAMERA_EXTRA_VERSION) return createDroneCameraState();
  return createDroneCameraState(state);
}

/**
 * Free-fly drone step with a soft boundary leash and a terrain altitude floor.
 * Input: { move: {forward, strafe, up}, look: {x,y}, boost, slow }.
 * Context: { bounds: {min,max}, terrainHeightAt(x,z), ceilingY }.
 */
export function stepDroneCamera(state, input = {}, context = {}, dt = 0, config = DEFAULT_DRONE_CAMERA) {
  const current = normalizeDroneCameraState(state);
  const settings = resolveConfig(DEFAULT_DRONE_CAMERA, config);
  const delta = clamp(numberOr(dt, 0), 0, settings.maxStepSeconds);
  if (delta === 0) return current;
  const controls = isPlainObject(input) ? input : {};
  const look = isPlainObject(controls.look) ? controls.look : {};
  const move = isPlainObject(controls.move) ? controls.move : {};
  const yaw = current.yaw + numberOr(look.x, 0) * settings.lookSensitivity;
  const pitch = clamp(
    current.pitch + numberOr(look.y, 0) * settings.pitchSensitivity,
    settings.pitchMin,
    settings.pitchMax
  );
  const forward = directionFromAngles(yaw, pitch);
  const right = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
  const speed = settings.speed * (controls.boost ? settings.boostMultiplier : 1) * (controls.slow ? settings.slowMultiplier : 1);
  const velocity = {
    x: forward.x * clamp(numberOr(move.forward, 0), -1, 1) + right.x * clamp(numberOr(move.strafe, 0), -1, 1),
    y: forward.y * clamp(numberOr(move.forward, 0), -1, 1) + clamp(numberOr(move.up, 0), -1, 1),
    z: forward.z * clamp(numberOr(move.forward, 0), -1, 1) + right.z * clamp(numberOr(move.strafe, 0), -1, 1)
  };
  let position = [
    current.position[0] + velocity.x * speed * delta,
    current.position[1] + velocity.y * speed * delta,
    current.position[2] + velocity.z * speed * delta
  ];

  const bounds = isPlainObject(context.bounds) ? context.bounds : null;
  if (bounds) {
    const min = triple(bounds.min, [-100, -10, -100]);
    const max = triple(bounds.max, [100, 100, 100]);
    position = position.map((value, axis) => {
      const bounded = clamp(value, min[axis], max[axis]);
      if (bounded === value) return value;
      const excess = value - bounded;
      const pulled = bounded + excess * Math.exp(-settings.leashStiffness * delta);
      return clamp(pulled, min[axis] - settings.leashSlack, max[axis] + settings.leashSlack);
    });
  }

  const terrain = typeof context.terrainHeightAt === "function"
    ? numberOr(context.terrainHeightAt(position[0], position[2]), -Infinity)
    : numberOr(context.groundY, -Infinity);
  const ceiling = numberOr(context.ceilingY, settings.ceilingY);
  const floor = terrain + settings.floorClearance;
  position[1] = clamp(position[1], floor, Math.max(floor, ceiling));

  return { ...current, position, yaw, pitch, speed, boost: controls.boost === true };
}

export function getDroneCameraPose(state) {
  const current = normalizeDroneCameraState(state);
  const forward = directionFromAngles(current.yaw, current.pitch);
  return {
    mode: "drone",
    position: [...current.position],
    target: [
      current.position[0] + forward.x * 10,
      current.position[1] + forward.y * 10,
      current.position[2] + forward.z * 10
    ],
    forward,
    fov: 66,
    speed: current.speed
  };
}

export function snapshotDroneCamera(state) {
  const current = normalizeDroneCameraState(state);
  return { version: CAMERA_EXTRA_VERSION, position: [...current.position], yaw: current.yaw, pitch: current.pitch, speed: current.speed, boost: current.boost };
}

export function restoreDroneCamera(snapshot) {
  if (!isPlainObject(snapshot) || snapshot.version !== CAMERA_EXTRA_VERSION) return createDroneCameraState();
  return normalizeDroneCameraState({ ...snapshot, position: triple(snapshot.position, [0, 12, 0]) });
}

// ---------------------------------------------------------------------------
// Photo / orbit showcase camera
// ---------------------------------------------------------------------------

export function createPhotoOrbitState(options = {}) {
  const settings = DEFAULT_PHOTO_ORBIT;
  return {
    version: CAMERA_EXTRA_VERSION,
    target: triple(options.target, [0, 1.5, 0]),
    yaw: numberOr(options.yaw, 0),
    pitch: clamp(numberOr(options.pitch, -0.2), settings.pitchMin, settings.pitchMax),
    distance: clamp(numberOr(options.distance, 6), settings.minDistance, settings.maxDistance),
    fov: clamp(numberOr(options.fov, 50), settings.minFov, settings.maxFov)
  };
}

export function normalizePhotoOrbitState(state) {
  if (!isPlainObject(state) || state.version !== CAMERA_EXTRA_VERSION) return createPhotoOrbitState();
  return createPhotoOrbitState(state);
}

/** Orbit input with focal dolly zoom: fov follows distance to keep subject size. */
export function stepPhotoOrbitCamera(state, input = {}, dt = 0, config = DEFAULT_PHOTO_ORBIT) {
  const current = normalizePhotoOrbitState(state);
  const settings = resolveConfig(DEFAULT_PHOTO_ORBIT, config);
  const delta = clamp(numberOr(dt, 0), 0, settings.maxStepSeconds);
  if (delta === 0) return current;
  const controls = isPlainObject(input) ? input : {};
  const look = isPlainObject(controls.look) ? controls.look : {};
  const yaw = current.yaw + numberOr(look.x, 0) * settings.lookSensitivity;
  const pitch = clamp(current.pitch + numberOr(look.y, 0) * settings.lookSensitivity, settings.pitchMin, settings.pitchMax);
  const distance = clamp(
    current.distance + numberOr(controls.zoom, 0) * settings.zoomSensitivity,
    settings.minDistance,
    settings.maxDistance
  );
  const fov = clamp(
    2 * Math.atan(Math.tan((current.fov * Math.PI) / 360) * (current.distance / distance)) * (180 / Math.PI),
    settings.minFov,
    settings.maxFov
  );
  return { ...current, yaw, pitch, distance, fov };
}

/** Dolly zoom without moving the orbit angles. */
export function dollyZoom(state, zoomDelta, config = DEFAULT_PHOTO_ORBIT) {
  return stepPhotoOrbitCamera(state, { zoom: zoomDelta }, 0.016, config);
}

export function getPhotoOrbitPose(state, config = DEFAULT_PHOTO_ORBIT) {
  const current = normalizePhotoOrbitState(state);
  const settings = resolveConfig(DEFAULT_PHOTO_ORBIT, config);
  const forward = directionFromAngles(current.yaw, current.pitch);
  return {
    mode: "photo-orbit",
    position: [
      current.target[0] - forward.x * current.distance,
      current.target[1] - forward.y * current.distance,
      current.target[2] - forward.z * current.distance
    ],
    target: [...current.target],
    forward,
    fov: current.fov,
    framingOffset: [(settings.ruleOfThirds[0] - 0.5) * 2, (settings.ruleOfThirds[1] - 0.5) * 2]
  };
}

export function snapshotPhotoOrbit(state) {
  const current = normalizePhotoOrbitState(state);
  return { version: CAMERA_EXTRA_VERSION, target: [...current.target], yaw: current.yaw, pitch: current.pitch, distance: current.distance, fov: current.fov };
}

export function restorePhotoOrbit(snapshot) {
  if (!isPlainObject(snapshot) || snapshot.version !== CAMERA_EXTRA_VERSION) return createPhotoOrbitState();
  return normalizePhotoOrbitState({ ...snapshot, target: triple(snapshot.target, [0, 1.5, 0]) });
}

// ---------------------------------------------------------------------------
// Motion-feel layer (fully zeroed by reducedMotion)
// ---------------------------------------------------------------------------

export function createMotionFeelState() {
  return {
    version: CAMERA_EXTRA_VERSION,
    phase: 0,
    swayPhase: 0,
    rumblePhase: 0,
    intensity: 0,
    offsets: { position: [0, 0, 0], rotation: [0, 0, 0] }
  };
}

export function normalizeMotionFeelState(state) {
  if (!isPlainObject(state) || state.version !== CAMERA_EXTRA_VERSION) return createMotionFeelState();
  return {
    version: CAMERA_EXTRA_VERSION,
    phase: numberOr(state.phase, 0),
    swayPhase: numberOr(state.swayPhase, 0),
    rumblePhase: numberOr(state.rumblePhase, 0),
    intensity: clamp(numberOr(state.intensity, 0), 0, 1),
    offsets: {
      position: triple(state.offsets?.position),
      rotation: triple(state.offsets?.rotation)
    }
  };
}

/**
 * Subtle camera feel. `motion` = { kind, speed, verticalSpeed, throttle, heat,
 * reducedMotion }. reducedMotion zeroes every offset exactly.
 */
export function stepMotionFeel(state, motion = {}, dt = 0, config = DEFAULT_MOTION_FEEL) {
  const current = normalizeMotionFeelState(state);
  const settings = resolveConfig(DEFAULT_MOTION_FEEL, config);
  const delta = clamp(numberOr(dt, 0), 0, settings.maxStepSeconds);
  if (delta === 0) return current;
  const source = isPlainObject(motion) ? motion : {};
  const kind = MOTION_FEEL_KINDS.includes(source.kind) ? source.kind : "walk";
  const speed = clamp(numberOr(source.speed, 0), 0, 40);
  const speedFactor = clamp(speed / 6, 0, 1);
  const phase = (current.phase + delta * settings.walkBobFrequency * (0.4 + speedFactor)) % (Math.PI * 2);
  const swayPhase = (current.swayPhase + delta * settings.submarineSwayFrequency) % (Math.PI * 2);
  const rumblePhase = (current.rumblePhase + delta * 24) % (Math.PI * 2);

  if (source.reducedMotion === true) {
    return { ...current, phase, swayPhase, rumblePhase, intensity: 0, offsets: { position: [0, 0, 0], rotation: [0, 0, 0] } };
  }

  let position = [0, 0, 0];
  let rotation = [0, 0, 0];
  let intensity = 0;
  if (kind === "walk") {
    position = [Math.cos(phase / 2) * settings.walkSwayAmplitude * speedFactor, Math.sin(phase) * settings.walkBobAmplitude * speedFactor, 0];
    rotation = [0, 0, Math.sin(phase) * 0.01 * speedFactor];
    intensity = speedFactor;
  } else if (kind === "submarine") {
    const vertical = clamp(numberOr(source.verticalSpeed, 0), -4, 4);
    position = [Math.cos(swayPhase * 0.35) * settings.submarineSwayAmplitude * 0.5, Math.sin(swayPhase) * settings.submarineSwayAmplitude, 0];
    rotation = [Math.sin(swayPhase * 0.6) * 0.04, 0, -vertical * 0.01];
    intensity = clamp(Math.abs(vertical) / 2 + speedFactor * 0.4, 0, 1);
  } else {
    const throttle = clamp(numberOr(source.throttle, 0), -1, 1);
    const heat = clamp(numberOr(source.heat, 0), 0, 1);
    position = [0, Math.sin(rumblePhase) * settings.shipRumbleAmplitude * heat, -throttle * settings.shipLagAmplitude];
    rotation = [-throttle * 0.02, 0, Math.sin(rumblePhase * 0.5) * 0.01 * heat];
    intensity = clamp(Math.abs(throttle) * 0.5 + heat * 0.5, 0, 1);
  }
  const bound = (value, limit) => clamp(value, -limit, limit);
  return {
    ...current,
    phase,
    swayPhase,
    rumblePhase,
    intensity,
    offsets: {
      position: position.map(value => bound(value, settings.maxPositionOffset)),
      rotation: rotation.map(value => bound(value, settings.maxRotationOffset))
    }
  };
}

export function snapshotMotionFeel(state) {
  return normalizeMotionFeelState(state);
}

export function restoreMotionFeel(snapshot) {
  return normalizeMotionFeelState(snapshot);
}

// ---------------------------------------------------------------------------
// Scripted transition path (cubic Hermite, velocity-bounded)
// ---------------------------------------------------------------------------

function normalizePose(pose) {
  const source = isPlainObject(pose) ? pose : {};
  return {
    position: triple(source.position, [0, 0, 0]),
    target: triple(source.target, [0, 0, -1]),
    fov: clamp(numberOr(source.fov, 60), 1, 179)
  };
}

export function createTransitionPath(fromPose, toPose, options = {}) {
  const from = normalizePose(fromPose);
  const to = normalizePose(toPose);
  const requested = Math.max(0.1, numberOr(options.durationSeconds, DEFAULT_TRANSITION_PATH.durationSeconds));
  const maxVelocity = Math.max(0.1, numberOr(options.maxVelocity, DEFAULT_TRANSITION_PATH.maxVelocity));
  const enforceVelocityBound = options.enforceVelocityBound !== false;
  const distance = Math.hypot(to.position[0] - from.position[0], to.position[1] - from.position[1], to.position[2] - from.position[2]);
  const minimumDuration = enforceVelocityBound ? (1.5 * distance) / maxVelocity : 0;
  return {
    version: CAMERA_EXTRA_VERSION,
    from,
    to,
    durationSeconds: Math.max(requested, minimumDuration),
    requestedDurationSeconds: requested,
    maxVelocity
  };
}

function hermite(p0, p1, m0, m1, s, duration) {
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return h00 * p0 + h10 * m0 * duration + h01 * p1 + h11 * m1 * duration;
}

/** Evaluate the transition at time t (seconds); endpoints are exact. */
export function evaluateTransitionPath(path, t) {
  const source = isPlainObject(path) ? path : createTransitionPath({}, {});
  const from = normalizePose(source.from);
  const to = normalizePose(source.to);
  const duration = Math.max(0.1, numberOr(source.durationSeconds, DEFAULT_TRANSITION_PATH.durationSeconds));
  const seconds = clamp(numberOr(t, 0), 0, duration);
  const s = seconds / duration;
  const position = [0, 1, 2].map(axis => hermite(from.position[axis], to.position[axis], 0, 0, s, duration));
  const target = [0, 1, 2].map(axis => hermite(from.target[axis], to.target[axis], 0, 0, s, duration));
  const eased = smoothstep(s);
  return {
    progress: s,
    position,
    target,
    fov: lerp(from.fov, to.fov, eased),
    velocity: s > 0 && s < 1
      ? [0, 1, 2].map(axis => ((6 * s - 6 * s * s) * (to.position[axis] - from.position[axis])) / duration)
      : [0, 0, 0]
  };
}

export function describeExtraCamera(kind) {
  if (kind === "drone") return "Free-fly scout drone with a soft world leash and terrain floor.";
  if (kind === "photo") return "Photo orbit showcase camera with rule-of-thirds framing and dolly zoom.";
  if (kind === "feel") return "Motion-feel layer: walking bob, buoyancy sway, acceleration lag, reentry rumble.";
  return "Scripted cubic-Hermite transition path between camera poses.";
}
