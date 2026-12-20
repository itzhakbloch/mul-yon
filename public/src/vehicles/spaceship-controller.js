// Quaternion-safe spaceship flight controller with assisted/inertial modes,
// regime speed caps, boost energy, atmosphere heat, and a landing assist.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.

export const SPACESHIP_CONTROLLER_VERSION = 1;
export const SPACESHIP_MODES = Object.freeze(["assisted", "inertial"]);
export const FLIGHT_REGIMES = Object.freeze(["surface", "atmosphere", "orbit", "cruise"]);
export const LANDING_PHASES = Object.freeze(["cruise", "approach", "flare", "landed", "docked"]);

export const DEFAULT_SPACESHIP_PHYSICS = Object.freeze({
  pitchRate: 1.2,
  yawRate: 1,
  rollRate: 1.6,
  angularDamping: 3,
  thrust: 12,
  assistDamping: 1.6,
  brakeThrust: 14,
  boostThrust: 18,
  boostDrain: 0.35,
  boostRecharge: 0.12,
  horizonLevelRate: 1.4,
  regimeSpeedCaps: Object.freeze({ surface: 30, atmosphere: 60, orbit: 120, cruise: 200 }),
  maxTiltForLanding: 0.35,
  maxTouchdownSpeed: 3,
  maxTouchdownDrift: 2,
  approachRadius: 120,
  flareRadius: 18,
  touchdownAltitude: 0.6,
  heatRate: 1.2,
  heatCooldown: 0.6,
  maxStepSeconds: 0.1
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

function vec(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

function sanitizeVec3(value, fallback = vec()) {
  if (Array.isArray(value) && value.length === 3) {
    return vec(numberOr(value[0], fallback.x), numberOr(value[1], fallback.y), numberOr(value[2], fallback.z));
  }
  if (isPlainObject(value)) {
    return vec(numberOr(value.x, fallback.x), numberOr(value.y, fallback.y), numberOr(value.z, fallback.z));
  }
  return { ...fallback };
}

function add(a, b) {
  return vec(a.x + b.x, a.y + b.y, a.z + b.z);
}

function scale(v, factor) {
  return vec(v.x * factor, v.y * factor, v.z * factor);
}

function length(v) {
  return Math.hypot(v.x, v.y, v.z);
}

function normalize(v) {
  const magnitude = length(v);
  return magnitude > 1e-9 ? scale(v, 1 / magnitude) : vec();
}

function cross(a, b) {
  return vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function lerpVec3(a, b, t) {
  return vec(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
}

// ---------------------------------------------------------------------------
// Quaternion helpers (unit quaternions, +Y up, forward = -Z at identity).
// ---------------------------------------------------------------------------

export function quatIdentity() {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function quatMultiply(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
  };
}

export function quatNormalize(q) {
  if (!isPlainObject(q)) return quatIdentity();
  const x = numberOr(q.x, 0);
  const y = numberOr(q.y, 0);
  const z = numberOr(q.z, 0);
  const w = numberOr(q.w, 1);
  const magnitude = Math.hypot(x, y, z, w);
  if (!(magnitude > 1e-9)) return quatIdentity();
  return { x: x / magnitude, y: y / magnitude, z: z / magnitude, w: w / magnitude };
}

export function quatFromAxisAngle(axis, angle) {
  const unit = normalize(sanitizeVec3(axis));
  if (length(unit) < 1e-9 || !isFiniteNumber(angle)) return quatIdentity();
  const half = angle / 2;
  const sine = Math.sin(half);
  return { x: unit.x * sine, y: unit.y * sine, z: unit.z * sine, w: Math.cos(half) };
}

/** Rotate a vector by a unit quaternion. */
export function quatRotate(q, v) {
  const unit = quatNormalize(q);
  const vector = sanitizeVec3(v);
  const u = vec(unit.x, unit.y, unit.z);
  const t = scale(cross(u, vector), 2);
  return add(add(vector, scale(t, unit.w)), cross(u, t));
}

export function quatForward(q) {
  return quatRotate(q, vec(0, 0, -1));
}

export function quatUp(q) {
  return quatRotate(q, vec(0, 1, 0));
}

/** Tilt of the hull's up vector away from world up, in radians. */
export function quatTiltAngle(q) {
  return Math.acos(clamp(quatUp(q).y, -1, 1));
}

function resolvePhysics(physics) {
  const resolved = { ...DEFAULT_SPACESHIP_PHYSICS, regimeSpeedCaps: { ...DEFAULT_SPACESHIP_PHYSICS.regimeSpeedCaps } };
  if (isPlainObject(physics)) {
    for (const [key, fallback] of Object.entries(DEFAULT_SPACESHIP_PHYSICS)) {
      if (key === "regimeSpeedCaps") {
        if (isPlainObject(physics.regimeSpeedCaps)) {
          for (const regime of FLIGHT_REGIMES) {
            if (isFiniteNumber(physics.regimeSpeedCaps[regime]) && physics.regimeSpeedCaps[regime] > 0) {
              resolved.regimeSpeedCaps[regime] = physics.regimeSpeedCaps[regime];
            }
          }
        }
      } else if (isFiniteNumber(physics[key]) && physics[key] >= 0) {
        resolved[key] = physics[key];
      }
    }
  }
  return resolved;
}

export function getRegimeSpeedCap(regime, physics = DEFAULT_SPACESHIP_PHYSICS) {
  const config = resolvePhysics(physics);
  return config.regimeSpeedCaps[FLIGHT_REGIMES.includes(regime) ? regime : "cruise"];
}

function normalizeLanding(landing) {
  const input = isPlainObject(landing) ? landing : {};
  return {
    phase: LANDING_PHASES.includes(input.phase) ? input.phase : "cruise",
    padId: typeof input.padId === "string" ? input.padId : null,
    reason: typeof input.reason === "string" ? input.reason : null,
    flareTime: Math.max(0, numberOr(input.flareTime, 0))
  };
}

export function createSpaceshipState(options = {}) {
  const physics = resolvePhysics(options.physics);
  return {
    version: SPACESHIP_CONTROLLER_VERSION,
    position: sanitizeVec3(options.position, vec(0, 0, 0)),
    velocity: sanitizeVec3(options.velocity, vec()),
    orientation: quatNormalize(options.orientation ?? quatIdentity()),
    angularVelocity: sanitizeVec3(options.angularVelocity, vec()),
    mode: SPACESHIP_MODES.includes(options.mode) ? options.mode : "assisted",
    throttle: 0,
    boostEnergy: clamp(numberOr(options.boostEnergy, 1), 0, 1),
    boosting: false,
    regime: FLIGHT_REGIMES.includes(options.regime) ? options.regime : "atmosphere",
    landing: normalizeLanding(options.landing),
    heat: clamp(numberOr(options.heat, 0), 0, 1),
    hull: clamp(numberOr(options.hull, 1), 0, 1),
    physics: { ...physics, regimeSpeedCaps: { ...physics.regimeSpeedCaps } }
  };
}

export function normalizeSpaceshipState(state) {
  if (!isPlainObject(state) || state.version !== SPACESHIP_CONTROLLER_VERSION) return createSpaceshipState();
  const physics = resolvePhysics(state.physics);
  const base = createSpaceshipState({
    position: state.position,
    velocity: state.velocity,
    orientation: state.orientation,
    angularVelocity: state.angularVelocity,
    mode: state.mode,
    regime: state.regime,
    landing: state.landing,
    physics
  });
  return {
    ...base,
    throttle: clamp(numberOr(state.throttle, 0), -1, 1),
    boostEnergy: clamp(numberOr(state.boostEnergy, 1), 0, 1),
    boosting: state.boosting === true,
    heat: clamp(numberOr(state.heat, 0), 0, 1),
    hull: clamp(numberOr(state.hull, 1), 0, 1)
  };
}

function sanitizeInput(input) {
  const source = isPlainObject(input) ? input : {};
  return {
    pitch: clamp(numberOr(source.pitch, 0), -1, 1),
    yaw: clamp(numberOr(source.yaw, 0), -1, 1),
    roll: clamp(numberOr(source.roll, 0), -1, 1),
    throttle: clamp(numberOr(source.throttle, 0), -1, 1),
    brake: clamp(numberOr(source.brake, 0), 0, 1),
    boost: clamp(numberOr(source.boost, 0), 0, 1),
    landingRequest: source.landingRequest === true,
    mode: SPACESHIP_MODES.includes(source.mode) ? source.mode : null
  };
}

/** Landing envelope: touchdown speed, drift, tilt, pad footprint. */
export function evaluateLandingEnvelope(state, pad, config = DEFAULT_SPACESHIP_PHYSICS) {
  const current = normalizeSpaceshipState(state);
  const settings = resolvePhysics(config);
  if (!isPlainObject(pad) || !isPlainObject(pad.position)) {
    return { ok: false, reasons: ["no-pad"], altitude: Infinity, verticalSpeed: 0, horizontalSpeed: 0, tilt: quatTiltAngle(current.orientation), horizontalDistance: Infinity };
  }
  const padPosition = sanitizeVec3(pad.position);
  const radius = Math.max(1, numberOr(pad.radius, 6));
  const dx = current.position.x - padPosition.x;
  const dz = current.position.z - padPosition.z;
  const altitude = current.position.y - padPosition.y;
  const horizontalDistance = Math.hypot(dx, dz);
  const verticalSpeed = -current.velocity.y;
  const horizontalSpeed = Math.hypot(current.velocity.x, current.velocity.z);
  const tilt = quatTiltAngle(current.orientation);
  const reasons = [];
  if (verticalSpeed > settings.maxTouchdownSpeed) reasons.push("too-fast");
  if (horizontalSpeed > settings.maxTouchdownDrift) reasons.push("too-much-drift");
  if (tilt > settings.maxTiltForLanding) reasons.push("too-much-tilt");
  if (horizontalDistance > radius) reasons.push("off-pad");
  return { ok: reasons.length === 0, reasons, altitude, verticalSpeed, horizontalSpeed, tilt, horizontalDistance };
}

function stepLanding(landing, state, pad, request, config, dt) {
  if (!isPlainObject(pad) || !isPlainObject(pad.position)) {
    return { landing: normalizeLanding({ ...landing, phase: "cruise", padId: null, reason: null }), state };
  }
  const padPosition = sanitizeVec3(pad.position);
  const current = normalizeLanding(landing);
  if (current.phase === "landed" || current.phase === "docked") {
    return {
      landing: current,
      state: {
        ...state,
        position: vec(padPosition.x, padPosition.y + 0.05, padPosition.z),
        velocity: vec()
      }
    };
  }
  const dx = state.position.x - padPosition.x;
  const dz = state.position.z - padPosition.z;
  const horizontalDistance = Math.hypot(dx, dz);
  const altitude = state.position.y - padPosition.y;
  let phase = current.phase;
  let reason = null;
  let flareTime = current.flareTime;
  let nextState = state;
  if (phase === "cruise" && horizontalDistance <= config.approachRadius) phase = "approach";
  if (phase === "approach" && horizontalDistance <= config.flareRadius && altitude <= 12) phase = "flare";
  if (phase === "flare") {
    flareTime += dt;
    if (altitude <= config.touchdownAltitude) {
      const envelope = evaluateLandingEnvelope(state, pad, config);
      if (envelope.ok && request) {
        phase = pad.kind === "dock" ? "docked" : "landed";
      } else {
        reason = envelope.ok ? "awaiting-confirmation" : envelope.reasons.join(",");
        nextState = {
          ...state,
          position: vec(state.position.x, padPosition.y + config.touchdownAltitude, state.position.z),
          velocity: vec(state.velocity.x, 0, state.velocity.z)
        };
      }
    }
  }
  return {
    landing: normalizeLanding({ phase, padId: typeof pad.id === "string" ? pad.id : null, reason, flareTime }),
    state: nextState
  };
}

/** Advance one flight step. `environment` may carry gravity, atmosphereDensity, regime, and pad. */
export function stepSpaceship(state, input = {}, environment = {}, dt = 0, physics = DEFAULT_SPACESHIP_PHYSICS) {
  const current = normalizeSpaceshipState(state);
  const config = resolvePhysics(physics);
  const delta = isFiniteNumber(dt) ? clamp(dt, 0, config.maxStepSeconds) : 0;
  if (delta === 0) return current;

  const controls = sanitizeInput(input);
  const env = isPlainObject(environment) ? environment : {};
  const mode = controls.mode ?? current.mode;
  const regime = FLIGHT_REGIMES.includes(env.regime) ? env.regime : current.regime;
  const cap = config.regimeSpeedCaps[regime];
  const atmosphereDensity = clamp(numberOr(env.atmosphereDensity, 0), 0, 1);
  const gravity = sanitizeVec3(env.gravity, vec());

  // Orientation: body-local angular rates, integrated as a quaternion.
  const targetAngular = vec(
    controls.pitch * config.pitchRate,
    controls.yaw * config.yawRate,
    controls.roll * config.rollRate
  );
  const angularBlend = 1 - Math.exp(-config.angularDamping * delta);
  const angularVelocity = lerpVec3(current.angularVelocity, targetAngular, angularBlend);
  let orientation = current.orientation;
  const deltaYaw = quatFromAxisAngle(vec(0, 1, 0), angularVelocity.y * delta);
  const deltaPitch = quatFromAxisAngle(vec(1, 0, 0), angularVelocity.x * delta);
  const deltaRoll = quatFromAxisAngle(vec(0, 0, 1), angularVelocity.z * delta);
  orientation = quatNormalize(quatMultiply(orientation, quatMultiply(deltaYaw, quatMultiply(deltaPitch, deltaRoll))));

  if (mode === "assisted") {
    const up = quatUp(orientation);
    const axis = cross(up, vec(0, 1, 0));
    const axisLength = length(axis);
    if (axisLength > 1e-6) {
      const angle = Math.atan2(axisLength, clamp(up.y, -1, 1));
      const correction = quatFromAxisAngle(scale(axis, 1 / axisLength), angle * clamp(config.horizonLevelRate * delta, 0, 1));
      orientation = quatNormalize(quatMultiply(correction, orientation));
    }
  }

  const forward = quatForward(orientation);

  // Boost energy.
  const wantsBoost = controls.boost > 0.5;
  const boosting = wantsBoost && current.boostEnergy > 0;
  let boostEnergy = current.boostEnergy;
  if (boosting) boostEnergy -= config.boostDrain * delta;
  else if (!wantsBoost) boostEnergy += config.boostRecharge * delta;
  boostEnergy = clamp(boostEnergy, 0, 1);

  // Linear motion.
  let velocity = current.velocity;
  if (mode === "assisted") {
    const targetSpeed = clamp(controls.throttle + (boosting ? 0.5 : 0), -1, 1.5) * cap;
    const target = scale(forward, targetSpeed);
    velocity = lerpVec3(velocity, target, 1 - Math.exp(-config.assistDamping * delta));
    if (controls.brake > 0) {
      velocity = lerpVec3(velocity, vec(), 1 - Math.exp(-config.brakeThrust * controls.brake * delta));
    }
  } else {
    const thrust = controls.throttle * config.thrust + (boosting ? config.boostThrust : 0);
    velocity = add(velocity, scale(forward, thrust * delta));
    velocity = add(velocity, scale(gravity, delta));
    if (controls.brake > 0) {
      const speed = length(velocity);
      if (speed > 1e-9) {
        const reduced = Math.max(0, speed - config.brakeThrust * controls.brake * delta);
        velocity = scale(velocity, reduced / speed);
      }
    }
  }

  const speed = length(velocity);
  if (speed > cap) velocity = scale(velocity, cap / speed);

  const position = add(current.position, scale(velocity, delta));

  // Atmosphere heat glow.
  const targetHeat = clamp((Math.min(speed, cap) / cap) * atmosphereDensity, 0, 1);
  const heat = targetHeat > current.heat
    ? clamp(current.heat + config.heatRate * delta, 0, targetHeat)
    : clamp(current.heat - config.heatCooldown * delta, targetHeat, current.heat);

  let next = {
    ...current,
    position,
    velocity,
    orientation,
    angularVelocity,
    mode,
    regime,
    throttle: controls.throttle,
    boostEnergy,
    boosting,
    heat,
    physics: config
  };
  const landingResult = stepLanding(current.landing, next, env.pad, controls.landingRequest, config, delta);
  next = { ...next, ...landingResult.state, landing: landingResult.landing };
  return next;
}

/** Thruster plume descriptors for the renderer. */
export function getThrusterPlumes(state) {
  const current = normalizeSpaceshipState(state);
  const main = clamp(Math.abs(current.throttle) + (current.boosting ? 0.6 : 0), 0, 1.5);
  return [
    {
      id: "main-engine",
      intensity: main,
      length: 1.5 + main * 3,
      color: current.boosting ? [180, 236, 255] : [255, 186, 112],
      boosting: current.boosting
    },
    {
      id: "retro-thrusters",
      intensity: current.velocity && length(current.velocity) > 1 ? 0.4 : 0,
      length: 0.8,
      color: [255, 140, 96],
      boosting: false
    },
    {
      id: "landing-thrusters",
      intensity: current.landing.phase === "flare" ? 0.9 : 0,
      length: 1.1,
      color: [255, 224, 168],
      boosting: false
    }
  ];
}

/** Camera anchor hints for the swappable camera rig. */
export function getSpaceshipCameraHints(state) {
  const current = normalizeSpaceshipState(state);
  const forward = quatForward(current.orientation);
  const up = quatUp(current.orientation);
  return {
    recommended: "third-person",
    "first-person": {
      anchor: add(current.position, add(scale(forward, 1.4), scale(up, 0.5))),
      orientation: current.orientation,
      fov: 78
    },
    "third-person": {
      anchor: add(current.position, scale(up, 0.8)),
      orientation: current.orientation,
      distance: 9,
      fov: 64
    },
    overhead: {
      anchor: current.position,
      orientation: current.orientation,
      pitch: -1.4,
      distance: 22,
      fov: 46
    }
  };
}

export function snapshotSpaceshipState(state) {
  const current = normalizeSpaceshipState(state);
  return {
    version: SPACESHIP_CONTROLLER_VERSION,
    position: { ...current.position },
    velocity: { ...current.velocity },
    orientation: { ...current.orientation },
    angularVelocity: { ...current.angularVelocity },
    mode: current.mode,
    throttle: current.throttle,
    boostEnergy: current.boostEnergy,
    boosting: current.boosting,
    regime: current.regime,
    landing: { ...current.landing },
    heat: current.heat,
    hull: current.hull,
    physics: { ...current.physics, regimeSpeedCaps: { ...current.physics.regimeSpeedCaps } }
  };
}

export function restoreSpaceshipState(snapshot) {
  if (!isPlainObject(snapshot) || snapshot.version !== SPACESHIP_CONTROLLER_VERSION) return createSpaceshipState();
  return normalizeSpaceshipState(snapshot);
}

export function describeSpaceshipState(state) {
  const current = normalizeSpaceshipState(state);
  const speed = length(current.velocity);
  return `${current.mode} spaceship · ${current.regime} regime · ${speed.toFixed(1)} m/s · heat ${(current.heat * 100).toFixed(0)}% · landing ${current.landing.phase}.`;
}
