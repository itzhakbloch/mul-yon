// Arcade submarine controller with ballast, hydrodynamic drag, sonar, and
// soft crush-depth feedback. Pure and platform-neutral: no DOM, WebGL,
// storage, or network access. Deterministic: no wall clock, no Math.random.

export const SUBMARINE_CONTROLLER_VERSION = 1;

export const DEFAULT_SUBMARINE_PHYSICS = Object.freeze({
  thrust: 6,
  reverseThrust: 3,
  linearDrag: 0.25,
  quadraticDrag: 0.12,
  maxForwardSpeed: 7,
  maxReverseSpeed: 3,
  ballastAccel: 2.2,
  verticalDrag: 1.4,
  maxVerticalSpeed: 1.8,
  ballastResponse: 2,
  yawRate: 1.1,
  pitchRate: 2.4,
  rollRate: 3.2,
  rollBankFactor: 0.35,
  pitchTrimFactor: 0.12,
  hullRadius: 0.6,
  safeDepth: 40,
  crushDepth: 120,
  hullStressRate: 0.05,
  maxStepSeconds: 0.1,
  sonarPingSpeed: 22,
  sonarMaxRadius: 45,
  sonarCooldown: 3.5,
  floodlightRange: 24,
  floodlightCone: 0.55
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

function resolvePhysics(physics) {
  const resolved = { ...DEFAULT_SUBMARINE_PHYSICS };
  if (isPlainObject(physics)) {
    for (const key of Object.keys(DEFAULT_SUBMARINE_PHYSICS)) {
      if (isFiniteNumber(physics[key]) && physics[key] >= 0) resolved[key] = physics[key];
    }
  }
  return resolved;
}

function sanitizeVec3(value, fallback = { x: 0, y: 0, z: 0 }) {
  if (Array.isArray(value) && value.length === 3) {
    return { x: numberOr(value[0], fallback.x), y: numberOr(value[1], fallback.y), z: numberOr(value[2], fallback.z) };
  }
  if (isPlainObject(value)) {
    return { x: numberOr(value.x, fallback.x), y: numberOr(value.y, fallback.y), z: numberOr(value.z, fallback.z) };
  }
  return { ...fallback };
}

export function createSonarState() {
  return { active: false, pingRadius: 0, cooldownRemaining: 0, echoes: [] };
}

function normalizeSonar(sonar, physics = DEFAULT_SUBMARINE_PHYSICS) {
  if (!isPlainObject(sonar)) return createSonarState();
  const echoes = Array.isArray(sonar.echoes)
    ? sonar.echoes
        .filter(echo => isPlainObject(echo) && typeof echo.id === "string" && isFiniteNumber(echo.distance))
        .map(echo => ({
          id: echo.id,
          kind: typeof echo.kind === "string" ? echo.kind : "contact",
          distance: Math.max(0, echo.distance),
          bearing: numberOr(echo.bearing, 0)
        }))
    : [];
  return {
    active: sonar.active === true,
    pingRadius: clamp(numberOr(sonar.pingRadius, 0), 0, physics.sonarMaxRadius),
    cooldownRemaining: Math.max(0, numberOr(sonar.cooldownRemaining, 0)),
    echoes
  };
}

export function createSubmarineState(options = {}) {
  const physics = resolvePhysics(options.physics);
  return {
    version: SUBMARINE_CONTROLLER_VERSION,
    x: numberOr(options.x, 0),
    y: numberOr(options.y, -6),
    z: numberOr(options.z, 0),
    yaw: numberOr(options.yaw, 0),
    pitch: 0,
    roll: 0,
    forwardSpeed: 0,
    verticalSpeed: 0,
    ballast: 0,
    depth: 0,
    pressure: 0,
    hullIntegrity: 1,
    warnings: [],
    sonar: createSonarState(),
    physics: { ...physics }
  };
}

export function normalizeSubmarineState(state) {
  if (!isPlainObject(state) || state.version !== SUBMARINE_CONTROLLER_VERSION) {
    return createSubmarineState();
  }
  const physics = resolvePhysics(state.physics);
  const base = createSubmarineState({ x: state.x, y: state.y, z: state.z, yaw: state.yaw, physics });
  return {
    ...base,
    pitch: clamp(numberOr(state.pitch, 0), -1.2, 1.2),
    roll: clamp(numberOr(state.roll, 0), -1.2, 1.2),
    forwardSpeed: clamp(numberOr(state.forwardSpeed, 0), -physics.maxReverseSpeed, physics.maxForwardSpeed),
    verticalSpeed: clamp(numberOr(state.verticalSpeed, 0), -physics.maxVerticalSpeed, physics.maxVerticalSpeed),
    ballast: clamp(numberOr(state.ballast, 0), -1, 1),
    depth: Math.max(0, numberOr(state.depth, 0)),
    pressure: clamp(numberOr(state.pressure, 0), 0, 1),
    hullIntegrity: clamp(numberOr(state.hullIntegrity, 1), 0, 1),
    warnings: Array.isArray(state.warnings) ? state.warnings.filter(w => typeof w === "string") : [],
    sonar: normalizeSonar(state.sonar, physics)
  };
}

export function getSubmarinePressure(depth, physics = DEFAULT_SUBMARINE_PHYSICS) {
  const config = resolvePhysics(physics);
  const span = Math.max(1e-6, config.crushDepth - config.safeDepth);
  return clamp((Math.max(0, depth) - config.safeDepth) / span, 0, 1);
}

/**
 * Advance one submarine step.
 * `input`: { throttle, steer, dive } each -1..1.
 * `environment`: { current: vec3, minY, maxY, safeZone }.
 */
export function stepSubmarine(state, input = {}, environment = {}, dt = 0, physics = DEFAULT_SUBMARINE_PHYSICS) {
  const current = normalizeSubmarineState(state);
  const config = resolvePhysics(physics);
  const delta = isFiniteNumber(dt) ? clamp(dt, 0, config.maxStepSeconds) : 0;
  if (delta === 0) return current;

  const controls = isPlainObject(input) ? input : {};
  const throttle = clamp(numberOr(controls.throttle, 0), -1, 1);
  const steer = clamp(numberOr(controls.steer, 0), -1, 1);
  const dive = clamp(numberOr(controls.dive, 0), -1, 1);
  const env = isPlainObject(environment) ? environment : {};
  const current_ = sanitizeVec3(env.current, { x: 0, y: 0, z: 0 });

  const thrust = throttle >= 0 ? config.thrust * throttle : config.reverseThrust * throttle;
  const drag = config.linearDrag * current.forwardSpeed + config.quadraticDrag * current.forwardSpeed * Math.abs(current.forwardSpeed);
  let forwardSpeed = current.forwardSpeed + (thrust - drag) * delta;
  forwardSpeed = clamp(forwardSpeed, -config.maxReverseSpeed, config.maxForwardSpeed);

  const ballast = current.ballast + clamp(dive - current.ballast, -config.ballastResponse * delta, config.ballastResponse * delta);
  let verticalSpeed = current.verticalSpeed + (ballast * config.ballastAccel - config.verticalDrag * current.verticalSpeed) * delta;
  verticalSpeed = clamp(verticalSpeed, -config.maxVerticalSpeed, config.maxVerticalSpeed);

  const speedFactor = clamp(Math.abs(forwardSpeed) / 3, 0, 1);
  const yaw = current.yaw + steer * config.yawRate * (0.4 + 0.6 * speedFactor) * delta;
  const targetRoll = -steer * clamp(Math.abs(forwardSpeed) / 4, 0, 1) * config.rollBankFactor;
  const roll = current.roll + (targetRoll - current.roll) * Math.min(1, config.rollRate * delta);
  const targetPitch = verticalSpeed * config.pitchTrimFactor;
  const pitch = current.pitch + (targetPitch - current.pitch) * Math.min(1, config.pitchRate * delta * 0.35);

  let x = current.x + (Math.sin(yaw) * forwardSpeed + current_.x) * delta;
  let z = current.z + (-Math.cos(yaw) * forwardSpeed + current_.z) * delta;
  let y = current.y + (verticalSpeed + current_.y) * delta;

  const minY = isFiniteNumber(env.minY) ? env.minY : -Infinity;
  const maxY = isFiniteNumber(env.maxY) ? env.maxY : Infinity;
  if (y < minY) {
    y = minY;
    if (verticalSpeed < 0) verticalSpeed = 0;
  } else if (y > maxY) {
    y = maxY;
    if (verticalSpeed > 0) verticalSpeed = 0;
  }

  const depth = Number.isFinite(maxY) ? Math.max(0, maxY - y) : Math.max(0, -y);
  const pressure = getSubmarinePressure(depth, config);
  const safeZone = env.safeZone === true;
  let hullIntegrity = current.hullIntegrity;
  if (!safeZone && pressure > 0.75) {
    hullIntegrity = clamp(hullIntegrity - (pressure - 0.75) * config.hullStressRate * delta, 0, 1);
  }
  const warnings = [];
  if (pressure > 0.75) warnings.push("hull-stress");
  if (pressure >= 1) warnings.push("crush-depth");
  if (Number.isFinite(maxY) && maxY - y < 1.5) warnings.push("near-surface");
  if (Number.isFinite(minY) && y - minY < 1.5) warnings.push("near-seafloor");
  if (hullIntegrity < 0.5) warnings.push("hull-damaged");

  return {
    ...current,
    x,
    y,
    z,
    yaw,
    pitch,
    roll,
    forwardSpeed,
    verticalSpeed,
    ballast,
    depth,
    pressure,
    hullIntegrity,
    warnings,
    physics: { ...config }
  };
}

/** Begin a sonar ping when idle and off cooldown. */
export function startSonarPing(sonar, physics = DEFAULT_SUBMARINE_PHYSICS) {
  const config = resolvePhysics(physics);
  const current = normalizeSonar(sonar, config);
  if (current.active || current.cooldownRemaining > 0) return current;
  return { ...current, active: true, pingRadius: 0, echoes: [] };
}

/**
 * Expand an active ping and collect deterministic echo blips.
 * `contacts`: [{ id, kind, position: {x,y,z} }]; `options.origin` is the hull.
 */
export function stepSonar(sonar, dt, contacts = [], options = {}, physics = DEFAULT_SUBMARINE_PHYSICS) {
  const config = resolvePhysics(physics);
  const current = normalizeSonar(sonar, config);
  const delta = isFiniteNumber(dt) ? clamp(dt, 0, config.maxStepSeconds) : 0;
  if (!current.active) {
    return { ...current, cooldownRemaining: Math.max(0, current.cooldownRemaining - delta) };
  }
  const origin = sanitizeVec3(isPlainObject(options) ? options.origin : null, { x: 0, y: 0, z: 0 });
  const radius = Math.min(config.sonarMaxRadius, current.pingRadius + config.sonarPingSpeed * delta);
  const echoes = (Array.isArray(contacts) ? contacts : [])
    .filter(contact => isPlainObject(contact) && typeof contact.id === "string")
    .map(contact => {
      const position = sanitizeVec3(contact.position, origin);
      const dx = position.x - origin.x;
      const dy = position.y - origin.y;
      const dz = position.z - origin.z;
      return {
        id: contact.id,
        kind: typeof contact.kind === "string" ? contact.kind : "contact",
        distance: Math.hypot(dx, dy, dz),
        bearing: Math.atan2(dx, -dz),
        dy
      };
    })
    .filter(contact => contact.distance <= radius)
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .map(({ id, kind, distance, bearing }) => ({ id, kind, distance, bearing }));
  const complete = radius >= config.sonarMaxRadius;
  return {
    active: !complete,
    pingRadius: radius,
    cooldownRemaining: complete ? config.sonarCooldown : 0,
    echoes
  };
}

/** Floodlight cone descriptor for the renderer. */
export function getFloodlightDescriptor(state, physics = DEFAULT_SUBMARINE_PHYSICS) {
  const current = normalizeSubmarineState(state);
  const config = resolvePhysics(physics);
  const cosYaw = Math.cos(current.yaw);
  return {
    origin: { x: current.x, y: current.y - 0.3, z: current.z },
    direction: {
      x: Math.sin(current.yaw) * Math.cos(current.pitch),
      y: Math.sin(current.pitch),
      z: -cosYaw * Math.cos(current.pitch)
    },
    coneAngle: config.floodlightCone,
    range: config.floodlightRange,
    intensity: clamp(1 - current.pressure * 0.25, 0.4, 1)
  };
}

/** Camera anchor hints for the swappable camera rig. */
export function getSubmarineCameraHints(state) {
  const current = normalizeSubmarineState(state);
  const forward = { x: Math.sin(current.yaw), y: 0, z: -Math.cos(current.yaw) };
  const cockpit = { x: current.x + forward.x * 1.6, y: current.y + 0.35, z: current.z + forward.z * 1.6 };
  return {
    recommended: "first-person",
    "first-person": { anchor: cockpit, yaw: current.yaw, pitch: current.pitch, fov: 74 },
    "third-person": {
      anchor: { x: current.x, y: current.y + 0.8, z: current.z },
      yaw: current.yaw,
      pitch: -0.18,
      distance: 7.5,
      fov: 62
    },
    overhead: {
      anchor: { x: current.x, y: current.y, z: current.z },
      yaw: current.yaw,
      pitch: -1.4,
      distance: 18,
      fov: 46
    }
  };
}

/** JSON-safe snapshot; the sonar buffer is copied, not referenced. */
export function snapshotSubmarineState(state) {
  const current = normalizeSubmarineState(state);
  return {
    version: SUBMARINE_CONTROLLER_VERSION,
    x: current.x,
    y: current.y,
    z: current.z,
    yaw: current.yaw,
    pitch: current.pitch,
    roll: current.roll,
    forwardSpeed: current.forwardSpeed,
    verticalSpeed: current.verticalSpeed,
    ballast: current.ballast,
    depth: current.depth,
    pressure: current.pressure,
    hullIntegrity: current.hullIntegrity,
    warnings: [...current.warnings],
    sonar: {
      active: current.sonar.active,
      pingRadius: current.sonar.pingRadius,
      cooldownRemaining: current.sonar.cooldownRemaining,
      echoes: current.sonar.echoes.map(echo => ({ ...echo }))
    },
    physics: { ...current.physics }
  };
}

export function restoreSubmarineState(snapshot) {
  if (!isPlainObject(snapshot) || snapshot.version !== SUBMARINE_CONTROLLER_VERSION) {
    return createSubmarineState();
  }
  return normalizeSubmarineState(snapshot);
}

export function describeSubmarineState(state) {
  const current = normalizeSubmarineState(state);
  return `Submarine at (${current.x.toFixed(1)}, ${current.y.toFixed(1)}, ${current.z.toFixed(1)}) · ${current.forwardSpeed.toFixed(2)} m/s · depth ${current.depth.toFixed(1)} m · pressure ${(current.pressure * 100).toFixed(0)}%.`;
}
