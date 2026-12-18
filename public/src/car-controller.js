// Minimal arcade car controller.
// Pure and platform-neutral: no DOM, WebGL, storage, or network. The browser
// shell feeds a semantic movement intent (throttle/steer) and applies collision
// checks to the returned pose.

export const CAR_CONTROLLER_VERSION = 1;
export const DEFAULT_CAR_PHYSICS = Object.freeze({
  maxForwardSpeed: 9,
  maxReverseSpeed: 3,
  acceleration: 8,
  brakeDeceleration: 14,
  reverseAcceleration: 5,
  rollingDrag: 1.2,
  steerRate: 1.6,
  steerSpeedFactor: 4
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

function resolvePhysics(physics) {
  const resolved = {};
  for (const [key, fallback] of Object.entries(DEFAULT_CAR_PHYSICS)) {
    const value = isPlainObject(physics) ? physics[key] : undefined;
    resolved[key] = isFiniteNumber(value) && value >= 0 ? value : fallback;
  }
  return resolved;
}

export function createCarState({ x = 0, z = 0, yaw = 0 } = {}) {
  return {
    version: CAR_CONTROLLER_VERSION,
    x: isFiniteNumber(x) ? x : 0,
    z: isFiniteNumber(z) ? z : 0,
    yaw: isFiniteNumber(yaw) ? yaw : 0,
    speed: 0,
    steer: 0
  };
}

export function normalizeCarState(state) {
  if (!isPlainObject(state) || state.version !== CAR_CONTROLLER_VERSION) return createCarState();
  return {
    version: CAR_CONTROLLER_VERSION,
    x: isFiniteNumber(state.x) ? state.x : 0,
    z: isFiniteNumber(state.z) ? state.z : 0,
    yaw: isFiniteNumber(state.yaw) ? state.yaw : 0,
    speed: isFiniteNumber(state.speed)
      ? clamp(state.speed, -DEFAULT_CAR_PHYSICS.maxReverseSpeed, DEFAULT_CAR_PHYSICS.maxForwardSpeed)
      : 0,
    steer: isFiniteNumber(state.steer) ? clamp(state.steer, -1, 1) : 0
  };
}

/**
 * Advance one arcade-car step. `input.throttle` is forward/backward (-1..1) and
 * `input.steer` is right/left (-1..1); steering scales with the current speed
 * and reverses when backing up. Returns a fresh state; the input is unchanged.
 */
export function stepCarState(state, input = {}, delta = 0, physics = DEFAULT_CAR_PHYSICS) {
  const current = normalizeCarState(state);
  const config = resolvePhysics(physics);
  const dt = isFiniteNumber(delta) ? clamp(delta, 0, .1) : 0;
  if (dt === 0) return current;
  const throttle = isPlainObject(input) && isFiniteNumber(input.throttle) ? clamp(input.throttle, -1, 1) : 0;
  const steerInput = isPlainObject(input) && isFiniteNumber(input.steer) ? clamp(input.steer, -1, 1) : 0;
  let speed = current.speed;
  if (throttle > 0) {
    speed += config.acceleration * throttle * dt;
  } else if (throttle < 0) {
    if (speed > 0) speed = Math.max(0, speed + config.brakeDeceleration * throttle * dt);
    else speed -= config.reverseAcceleration * -throttle * dt;
  } else {
    const drag = config.rollingDrag * dt;
    speed = Math.abs(speed) <= drag ? 0 : speed - Math.sign(speed) * drag;
  }
  speed = clamp(speed, -config.maxReverseSpeed, config.maxForwardSpeed);
  const speedFactor = Math.min(1, Math.abs(speed) / config.steerSpeedFactor);
  const yaw = current.yaw + steerInput * config.steerRate * speedFactor * dt * Math.sign(speed || 0);
  return {
    version: CAR_CONTROLLER_VERSION,
    x: current.x + Math.sin(yaw) * speed * dt,
    z: current.z - Math.cos(yaw) * speed * dt,
    yaw,
    speed,
    steer: steerInput
  };
}

export function describeCarState(state) {
  const normalized = normalizeCarState(state);
  return `Car at (${normalized.x.toFixed(1)}, ${normalized.z.toFixed(1)}) yaw ${normalized.yaw.toFixed(2)} rad, speed ${normalized.speed.toFixed(2)} m/s.`;
}
