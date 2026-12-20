/**
 * Street-scale arcade vehicle kinematics.
 * Pure, zero-dependency, no DOM.
 */

import { assertFinite, clamp, safeNormalize2, wrapAngle, shortestAngleDelta } from './math.js';
import { getShapeBounds } from './shapes.js';
import { overlapCircleAabb, overlapCircleObb2d } from './queries.js';

const DEFAULTS = {
  length: 4.4,
  width: 1.8,
  height: 1.45,
  mass: 1200,
  maxSteer: 0.62,          // rad at low speed
  minSteer: 0.18,          // rad at high speed
  steerSpeedRef: 18,       // m/s where steering is reduced
  engineForce: 9500,
  brakeForce: 14000,
  reverseForce: 4500,
  maxForwardSpeed: 28,
  maxReverseSpeed: 7,
  rollingResistance: 1.8,
  drag: 0.35,
  lateralGrip: 10.5,
  handbrakeGrip: 2.4,
  wheelBase: 2.6,
  suspensionStiffness: 38,
  suspensionDamping: 7,
  suspensionRest: 0.35,
  centerHeight: 0.72,
};

function finite(v, name) {
  assertFinite(v, name);
  return v;
}

export function createVehicleState(options = {}) {
  const position = options.position ?? { x: 0, y: 0, z: 0 };
  const yaw = options.yaw ?? 0;
  finite(position.x, 'position.x');
  finite(position.y, 'position.y');
  finite(position.z, 'position.z');
  finite(yaw, 'yaw');
  return {
    position: { x: position.x, y: position.y, z: position.z },
    yaw: wrapAngle(yaw),
    velocity: { x: 0, y: 0, z: 0 }, // world-space
    angularVelocity: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
    gear: 'drive', // 'drive' | 'reverse'
    suspension: { pitch: 0, roll: 0, heave: 0, pitchVel: 0, rollVel: 0, heaveVel: 0 },
    isGrounded: true,
  };
}

function localToWorld(xLocal, zLocal, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    x: xLocal * c - zLocal * s,
    z: xLocal * s + zLocal * c,
  };
}

function worldToLocal(vx, vz, yaw) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return {
    forward: vx * c + vz * s,
    lateral: -vx * s + vz * c,
  };
}

function clampAbs(value, maxAbs) {
  const m = Math.abs(maxAbs);
  return clamp(value, -m, m);
}

function resolveVehicleObstacle(position, yaw, config, body) {
  // Treat vehicle as a circle in XZ for robust corner sliding, plus a small
  // footprint radius derived from width/length. Good enough for arcade street use.
  const radius = Math.max(config.width * 0.5, 0.6);
  const shape = body.shape;
  if (!shape) return null;

  // Vertical gate (vehicle vs obstacle height range)
  const b = getShapeBounds(shape, body.position);
  const vehicleMinY = position.y;
  const vehicleMaxY = position.y + config.height;
  if (vehicleMaxY <= b.minY + 0.01 || vehicleMinY >= b.maxY - 0.01) return null;

  if (shape.kind === 'aabb') {
    const hit = overlapCircleAabb({ x: position.x, z: position.z }, radius, body.position, shape);
    return hit.overlap ? { ...hit, bodyId: body.id } : null;
  }
  if (shape.kind === 'obb2d') {
    const hit = overlapCircleObb2d({ x: position.x, z: position.z }, radius, body.position, shape);
    return hit.overlap ? { ...hit, bodyId: body.id } : null;
  }
  if (shape.kind === 'cylinder' || shape.kind === 'sphere') {
    const dx = position.x - body.position.x;
    const dz = position.z - body.position.z;
    const minDist = radius + (shape.radius ?? 0);
    const d2 = dx * dx + dz * dz;
    if (d2 > minDist * minDist) return null;
    if (d2 <= 1e-9) return { overlap: true, normal: { x: 1, z: 0 }, mtv: { x: minDist, z: 0 }, depth: minDist, bodyId: body.id };
    const d = Math.sqrt(d2);
    return { overlap: true, normal: { x: dx / d, z: dz / d }, mtv: { x: (dx / d) * (minDist - d), z: (dz / d) * (minDist - d) }, depth: minDist - d, bodyId: body.id };
  }
  return null;
}

function resolveVehicleCollisions(state, config, obstacles, maxIterations = 4) {
  let collided = false;
  let lastNormal = null;
  let lastBodyId = null;

  for (let iter = 0; iter < maxIterations; iter++) {
    let best = null;
    for (const body of obstacles) {
      const hit = resolveVehicleObstacle(state.position, state.yaw, config, body);
      if (!hit) continue;
      if (!best || hit.depth > best.depth) best = hit;
    }
    if (!best) break;
    collided = true;
    state.position.x += best.mtv.x;
    state.position.z += best.mtv.z;
    lastNormal = best.normal;
    lastBodyId = best.bodyId;

    // Reflect/slide velocity against wall normal.
    const n = safeNormalize2(best.normal.x, best.normal.z, 1, 0);
    const vn = state.velocity.x * n.x + state.velocity.z * n.z;
    if (vn < 0) {
      // Remove into-wall component and keep some tangential slide.
      state.velocity.x -= (1.2) * vn * n.x;
      state.velocity.z -= (1.2) * vn * n.z;
      // Dampen on impact.
      state.velocity.x *= 0.85;
      state.velocity.z *= 0.85;
    }
  }

  return { collided, normal: lastNormal, bodyId: lastBodyId };
}

export function stepVehicle(state, input = {}, dt = 1 / 60, options = {}) {
  if (!state || typeof state !== 'object') throw new TypeError('state must be a vehicle state');
  assertFinite(dt, 'dt');
  if (dt < 0) throw new RangeError('dt must be >= 0');

  const config = { ...DEFAULTS, ...(options.config ?? {}) };
  const obstacles = Array.isArray(options.obstacles) ? options.obstacles : [];

  const throttle = clamp(Number(input.throttle ?? 0), 0, 1, 'throttle');
  const brake = clamp(Number(input.brake ?? 0), 0, 1, 'brake');
  const steerInput = clamp(Number(input.steer ?? 0), -1, 1, 'steer');
  const handbrake = clamp(Number(input.handbrake ?? 0), 0, 1, 'handbrake');

  state.throttle = throttle;
  state.brake = brake;
  state.handbrake = handbrake;

  // Local velocity decomposition.
  let local = worldToLocal(state.velocity.x, state.velocity.z, state.yaw);
  let forward = local.forward;
  let lateral = local.lateral;

  // Gear / reverse hysteresis.
  const speed = Math.abs(forward);
  const stopThreshold = 0.35;
  const reverseEngageThreshold = 0.4;
  if (typeof state._stoppedBrakeTime !== 'number') state._stoppedBrakeTime = 0;

  if (state.gear === 'drive') {
    if (brake > 0.1 && speed < reverseEngageThreshold && throttle < 0.05) {
      state._stoppedBrakeTime += dt;
      if (state._stoppedBrakeTime > 0.25) {
        state.gear = 'reverse';
        state._stoppedBrakeTime = 0;
      }
    } else {
      state._stoppedBrakeTime = 0;
    }
  } else {
    if (throttle > 0.1 && speed < reverseEngageThreshold && brake < 0.05) {
      state.gear = 'drive';
      state._stoppedBrakeTime = 0;
    } else {
      state._stoppedBrakeTime = 0;
    }
  }

  // Engine / brake forces.
  let driveForce = 0;
  if (state.gear === 'drive') {
    if (throttle > 0) driveForce += throttle * config.engineForce;
    if (brake > 0) {
      if (forward > stopThreshold) driveForce -= brake * config.brakeForce;
      else forward = Math.max(0, forward - brake * (config.brakeForce / config.mass) * dt);
      // If moving backward while in drive, brake brings toward zero then can reverse next frame.
      if (forward < 0) forward = Math.min(0, forward + brake * (config.brakeForce / config.mass) * dt);
    }
  } else {
    // reverse gear: brake pedal acts as reverse throttle, throttle acts as forward brake/drive intent
    if (brake > 0) {
      if (forward <= stopThreshold) driveForce -= brake * config.reverseForce;
    }
    if (throttle > 0) {
      if (forward < -stopThreshold) driveForce += throttle * config.brakeForce; // brake while rolling backward
      else if (forward < 0) forward = Math.min(0, forward + throttle * (config.brakeForce / config.mass) * dt);
      // if nearly stopped and throttle pressed, switch to drive
      if (Math.abs(forward) < reverseEngageThreshold) state.gear = 'drive';
    }
  }

  // Rolling resistance and drag.
  const rolling = -forward * config.rollingResistance;
  const drag = -forward * Math.abs(forward) * config.drag;
  const accelForward = (driveForce + rolling + drag) / config.mass;
  forward += accelForward * dt;

  // Clamp speed ranges.
  if (state.gear === 'drive') {
    if (forward < -1.5) forward = -1.5; // small rollback allowed
    forward = clamp(forward, -2, config.maxForwardSpeed, 'forwardSpeed');
  } else {
    forward = clamp(forward, -config.maxReverseSpeed, 2, 'reverseSpeed');
    // If player is clearly accelerating forward while in reverse, switch.
    if (throttle > 0.2 && forward > -0.2) state.gear = 'drive';
    if (brake > 0.2 && forward > 0.2) {
      // braking in reverse pushes more negative
    }
  }

  // Prevent stutter around zero.
  if (Math.abs(forward) < 0.05 && throttle === 0 && brake === 0) forward = 0;

  // Speed-scaled steering.
  const speedAbs = Math.abs(forward);
  const steerScale = 1 - clamp(speedAbs / config.steerSpeedRef, 0, 1) * (1 - (config.minSteer / config.maxSteer));
  const targetSteer = steerInput * config.maxSteer * steerScale;
  const steerRate = 4.5; // rad/s
  const steerDelta = clamp(targetSteer - state.steer, -steerRate * dt, steerRate * dt);
  state.steer += steerDelta;

  // Yaw update (bicycle-like, reduced when nearly stopped).
  const turnFactor = clamp(speedAbs / 1.5, 0, 1);
  const wheelBase = config.wheelBase;
  const yawRate = (forward / Math.max(0.1, wheelBase)) * Math.tan(state.steer) * turnFactor;
  state.yaw = wrapAngle(state.yaw + yawRate * dt);

  // Lateral grip / drift.
  const baseGrip = config.lateralGrip;
  const grip = handbrake > 0.05 ? baseGrip * (1 - 0.7 * handbrake) + config.handbrakeGrip * (1 - handbrake) : baseGrip;
  const lateralDamping = Math.exp(-grip * dt);
  lateral *= lateralDamping;

  // Extra drift slip at speed when steering hard / handbrake.
  if (handbrake > 0.05 && speedAbs > 5) {
    lateral += Math.sign(state.steer || 1) * speedAbs * 0.02 * handbrake;
  }

  // Recompose world velocity.
  const world = localToWorld(forward, lateral, state.yaw);
  state.velocity.x = world.x;
  state.velocity.z = world.z;
  state.speed = Math.hypot(state.velocity.x, state.velocity.z);

  // Integrate position.
  state.position.x += state.velocity.x * dt;
  state.position.z += state.velocity.z * dt;

  // Collisions.
  const collision = resolveVehicleCollisions(state, config, obstacles, 4);
  if (collision.collided) {
    // Recompute local speed after collision.
    const loc = worldToLocal(state.velocity.x, state.velocity.z, state.yaw);
    forward = loc.forward;
    lateral = loc.lateral;
    state.speed = Math.hypot(state.velocity.x, state.velocity.z);
  }

  // Suspension (visual values).
  const targetPitch = clamp((-accelForward * 0.012) - (forward * 0.002), -0.08, 0.08);
  const targetRoll = clamp((-state.steer * speedAbs * 0.0025) - (lateral * 0.01), -0.09, 0.09);
  const targetHeave = clamp(Math.abs(speedAbs) * 0.002 + (collision.collided ? 0.02 : 0), 0, 0.08);

  const spring = (value, vel, target, stiffness, damping) => {
    const a = (target - value) * stiffness - vel * damping;
    const nextVel = vel + a * dt;
    const nextVal = value + nextVel * dt;
    return { value: nextVal, vel: nextVel };
  };

  const p = spring(state.suspension.pitch, state.suspension.pitchVel, targetPitch, config.suspensionStiffness, config.suspensionDamping);
  const r = spring(state.suspension.roll, state.suspension.rollVel, targetRoll, config.suspensionStiffness, config.suspensionDamping);
  const h = spring(state.suspension.heave, state.suspension.heaveVel, targetHeave, config.suspensionStiffness * 0.8, config.suspensionDamping);
  state.suspension.pitch = p.value; state.suspension.pitchVel = p.vel;
  state.suspension.roll = r.value; state.suspension.rollVel = r.vel;
  state.suspension.heave = h.value; state.suspension.heaveVel = h.vel;

  // Keep yaw wrapped and values finite.
  state.yaw = wrapAngle(state.yaw);
  if (!Number.isFinite(state.speed)) state.speed = 0;

  return {
    speed: state.speed,
    forwardSpeed: forward,
    lateralSpeed: lateral,
    yaw: state.yaw,
    gear: state.gear,
    collided: collision.collided,
    collisionNormal: collision.normal,
    collisionBodyId: collision.bodyId,
    suspension: { ...state.suspension },
  };
}

function isPointBlocked(point, radius, obstacles, y = 0, height = 1.8) {
  for (const body of obstacles) {
    const shape = body.shape;
    if (!shape) continue;
    const b = getShapeBounds(shape, body.position);
    if (y + height <= b.minY + 0.01 || y >= b.maxY - 0.01) continue;

    if (shape.kind === 'aabb') {
      if (overlapCircleAabb({ x: point.x, z: point.z }, radius, body.position, shape).overlap) return true;
    } else if (shape.kind === 'obb2d') {
      if (overlapCircleObb2d({ x: point.x, z: point.z }, radius, body.position, shape).overlap) return true;
    } else if (shape.kind === 'cylinder' || shape.kind === 'sphere') {
      const dx = point.x - body.position.x;
      const dz = point.z - body.position.z;
      const minDist = radius + (shape.radius ?? 0);
      if (dx * dx + dz * dz <= minDist * minDist) return true;
    }
  }
  return false;
}

/**
 * Find a safe exit point around a vehicle (door exit clearance).
 * Checks left, right, behind, front in that order.
 */
export function findSafeExitPoint(state, obstacles = [], options = {}) {
  if (!state || typeof state !== 'object') throw new TypeError('state must be a vehicle state');
  const config = { ...DEFAULTS, ...(options.config ?? {}) };
  const radius = options.radius ?? 0.35;
  const clearance = options.clearance ?? 0.6;
  const y = options.y ?? 0;
  const height = options.height ?? 1.8;

  const halfW = config.width * 0.5;
  const halfL = config.length * 0.5;

  const candidates = [
    { side: 'left', localX: -(halfW + clearance), localZ: 0.2 },
    { side: 'right', localX: (halfW + clearance), localZ: 0.2 },
    { side: 'rear', localX: 0, localZ: -(halfL + clearance) },
    { side: 'front', localX: 0, localZ: (halfL + clearance) },
  ];

  const checked = [];
  for (const c of candidates) {
    const world = localToWorld(c.localX, c.localZ, state.yaw);
    const point = { x: state.position.x + world.x, y, z: state.position.z + world.z };
    const blocked = isPointBlocked(point, radius, obstacles, y, height);
    checked.push({ side: c.side, point, blocked });
    if (!blocked) {
      return { found: true, side: c.side, point, blocked: false, checked };
    }
  }

  return { found: false, side: null, point: null, blocked: true, checked };
}
