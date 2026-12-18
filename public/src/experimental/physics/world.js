/**
 * Pure world solver, character controller, and lightweight prop dynamics.
 * No DOM, no renderer dependencies.
 */

import {
  assertFinite,
  clamp,
  clampMagnitude2,
  finiteOr,
  isFiniteNumber,
  safeNormalize2,
  safeNormalize3,
  snapToZero,
} from './math.js';
import { LAYERS, assertLayerBits, getShapeBounds, validateShape } from './shapes.js';
import { overlapCircleAabb, overlapCircleObb2d } from './queries.js';

const DEFAULT_GRAVITY = -20;
const DEFAULT_LINEAR_DAMPING = 0.02;
const DEFAULT_SLEEP_SPEED = 0.05;
const DEFAULT_SLEEP_TIME = 0.6;
const MAX_SPEED = 80;
const MAX_ANGULAR_SPEED = 40;

function assertVec3(v, label) {
  if (!v || typeof v !== 'object') throw new TypeError(`${label} must be an object`);
  assertFinite(v.x, `${label}.x`);
  assertFinite(v.y, `${label}.y`);
  assertFinite(v.z, `${label}.z`);
  return { x: v.x, y: v.y, z: v.z };
}

function vec3(x = 0, y = 0, z = 0) {
  return { x: assertFinite(x, 'x'), y: assertFinite(y, 'y'), z: assertFinite(z, 'z') };
}

function cloneVec3(v) {
  return { x: v.x, y: v.y, z: v.z };
}

function normalizeKind(kind) {
  if (kind === 'static' || kind === 'kinematic' || kind === 'dynamic') return kind;
  throw new TypeError(`kind must be static|kinematic|dynamic, got "${kind}"`);
}

function defaultMassForShape(shape) {
  switch (shape.kind) {
    case 'sphere': {
      const r = shape.radius;
      return (4 / 3) * Math.PI * r * r * r;
    }
    case 'cylinder': {
      const r = shape.radius;
      return Math.PI * r * r * (shape.halfY * 2);
    }
    case 'aabb':
      return (shape.halfX * 2) * (shape.halfY * 2) * (shape.halfZ * 2);
    case 'obb2d':
      return (shape.halfX * 2) * (shape.halfY * 2) * (shape.halfZ * 2);
    default:
      return 1;
  }
}

function sanitizeVelocity(v, maxSpeed = MAX_SPEED) {
  const m = clampMagnitude2(v.x, v.z, maxSpeed);
  let y = clamp(v.y, -maxSpeed, maxSpeed);
  if (Math.abs(y) < 1e-6) y = 0;
  const x = Math.abs(m.x) < 1e-6 ? 0 : m.x;
  const z = Math.abs(m.z) < 1e-6 ? 0 : m.z;
  return { x, y, z };
}

function isDynamicPropShape(shape) {
  return shape.kind === 'sphere' || shape.kind === 'cylinder';
}

export function createWorld(options = {}) {
  const gravity = options.gravity ?? DEFAULT_GRAVITY;
  assertFinite(gravity, 'gravity');
  const linearDamping = options.linearDamping ?? DEFAULT_LINEAR_DAMPING;
  assertFinite(linearDamping, 'linearDamping');
  if (linearDamping < 0 || linearDamping >= 1) throw new RangeError('linearDamping must be in [0, 1)');

  return {
    gravity,
    linearDamping,
    sleepSpeed: options.sleepSpeed ?? DEFAULT_SLEEP_SPEED,
    sleepTime: options.sleepTime ?? DEFAULT_SLEEP_TIME,
    bodies: new Map(),
    nextId: 1,
    stepCount: 0,
    time: 0,
  };
}

export function addBody(world, spec = {}) {
  if (!world || !(world.bodies instanceof Map)) throw new TypeError('world must be a world object');
  if (!spec || typeof spec !== 'object') throw new TypeError('spec must be an object');

  const id = spec.id ?? world.nextId++;
  if (typeof id !== 'string' && typeof id !== 'number') throw new TypeError('id must be string or number');
  if (world.bodies.has(id)) throw new Error(`body id "${String(id)}" already exists`);

  const kind = normalizeKind(spec.kind ?? 'static');
  const shape = validateShape(spec.shape);
  const position = assertVec3(spec.position ?? { x: 0, y: 0, z: 0 }, 'position');
  const velocity = spec.velocity ? assertVec3(spec.velocity, 'velocity') : vec3(0, 0, 0);
  const layer = spec.layer ?? (kind === 'dynamic' ? LAYERS.PROP : LAYERS.WORLD);
  assertLayerBits(layer, 'layer');

  const mass = kind === 'dynamic' ? (spec.mass ?? defaultMassForShape(shape)) : Infinity;
  if (kind === 'dynamic') {
    assertFinite(mass, 'mass');
    if (mass <= 0) throw new RangeError('mass must be > 0 for dynamic bodies');
  }
  const invMass = kind === 'dynamic' ? 1 / mass : 0;
  const restitution = clamp(finiteOr(spec.restitution, 0.2), 0, 1, 'restitution');
  const friction = clamp(finiteOr(spec.friction, 0.8), 0, 1, 'friction');
  const linearDamping = spec.linearDamping ?? world.linearDamping;
  assertFinite(linearDamping, 'linearDamping');

  const body = {
    id,
    kind,
    shape,
    position,
    velocity: sanitizeVelocity(velocity),
    layer,
    mass: kind === 'dynamic' ? mass : Infinity,
    invMass,
    restitution,
    friction,
    linearDamping: clamp(linearDamping, 0, 0.999, 'linearDamping'),
    isGrounded: false,
    sleeping: false,
    sleepTime: 0,
    onGroundBodyId: null,
    userData: spec.userData ?? null,
  };

  world.bodies.set(id, body);
  if (typeof id === 'number' && Number.isInteger(id) && id >= world.nextId) {
    world.nextId = id + 1;
  }
  return body;
}

export function getBody(world, id) {
  return world.bodies.get(id) ?? null;
}

export function removeBody(world, id) {
  return world.bodies.delete(id);
}

export function updateBody(world, id, patch = {}) {
  const body = getBody(world, id);
  if (!body) throw new Error(`body "${String(id)}" not found`);
  if (patch.position) {
    const p = assertVec3(patch.position, 'patch.position');
    body.position.x = p.x; body.position.y = p.y; body.position.z = p.z;
  }
  if (patch.velocity) {
    const v = assertVec3(patch.velocity, 'patch.velocity');
    body.velocity = sanitizeVelocity(v);
  }
  if (patch.shape) body.shape = validateShape(patch.shape);
  if (patch.layer !== undefined) body.layer = assertLayerBits(patch.layer, 'patch.layer');
  if (patch.restitution !== undefined) body.restitution = clamp(patch.restitution, 0, 1, 'patch.restitution');
  if (patch.friction !== undefined) body.friction = clamp(patch.friction, 0, 1, 'patch.friction');
  if (patch.kind !== undefined) {
    body.kind = normalizeKind(patch.kind);
    body.invMass = body.kind === 'dynamic' ? 1 / (Number.isFinite(body.mass) && body.mass > 0 ? body.mass : 1) : 0;
    if (body.kind !== 'dynamic') body.mass = Infinity;
  }
  if (patch.sleeping !== undefined) body.sleeping = Boolean(patch.sleeping);
  if (patch.userData !== undefined) body.userData = patch.userData;
  return body;
}

function getSupportTopYForPoint(body, x, z, padding = 0) {
  const shape = body.shape;
  const p = body.position;
  if (shape.kind === 'aabb') {
    if (x < p.x - shape.halfX - padding || x > p.x + shape.halfX + padding) return null;
    if (z < p.z - shape.halfZ - padding || z > p.z + shape.halfZ + padding) return null;
    return p.y + shape.halfY;
  }
  if (shape.kind === 'cylinder') {
    const dx = x - p.x;
    const dz = z - p.z;
    const r = shape.radius + padding;
    if (dx * dx + dz * dz > r * r) return null;
    return p.y + shape.halfY;
  }
  if (shape.kind === 'sphere') {
    const dx = x - p.x;
    const dz = z - p.z;
    const r = shape.radius + padding;
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) return null;
    const dy = Math.sqrt(Math.max(0, r * r - d2));
    return p.y + dy;
  }
  if (shape.kind === 'obb2d') {
    const dx = x - p.x;
    const dz = z - p.z;
    const cos = Math.cos(-shape.rotation);
    const sin = Math.sin(-shape.rotation);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) > shape.halfX + padding || Math.abs(lz) > shape.halfZ + padding) return null;
    return p.y + shape.halfY;
  }
  return null;
}

function collectStaticObstacles(world, options = {}) {
  const out = [];
  for (const body of world.bodies.values()) {
    if (body.kind === 'dynamic' && !options.includeDynamic) continue;
    if (body.kind === 'kinematic' && options.includeKinematic === false) continue;
    if (options.excludeId != null && body.id === options.excludeId) continue;
    if (options.layerMask != null) {
      assertLayerBits(options.layerMask, 'layerMask');
      if ((body.layer & options.layerMask) === 0) continue;
    }
    out.push(body);
  }
  return out;
}

function overlapsBodyAtPosition(pos, radius, halfY, body) {
  // Vertical overlap check.
  const b = getShapeBounds(body.shape, body.position);
  const myMinY = pos.y - halfY;
  const myMaxY = pos.y + halfY;
  // Allow small sink tolerance (gravity integration before ground snap).
  if (myMaxY <= b.minY + 1e-6 || myMinY >= b.maxY - 0.03) return null;

  const shape = body.shape;
  if (shape.kind === 'aabb') {
    return overlapCircleAabb({ x: pos.x, z: pos.z }, radius, body.position, shape);
  }
  if (shape.kind === 'obb2d') {
    return overlapCircleObb2d({ x: pos.x, z: pos.z }, radius, body.position, shape);
  }
  if (shape.kind === 'cylinder' || shape.kind === 'sphere') {
    const dx = pos.x - body.position.x;
    const dz = pos.z - body.position.z;
    const r = radius + (shape.radius ?? 0);
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) return null;
    if (d2 <= 1e-12) return { overlap: true, normal: { x: 1, z: 0 }, mtv: { x: r, z: 0 }, depth: r };
    const d = Math.sqrt(d2);
    return { overlap: true, normal: { x: dx / d, z: dz / d }, mtv: { x: (dx / d) * (r - d), z: (dz / d) * (r - d) }, depth: r - d };
  }
  return null;
}

function resolveCharacterOverlaps(pos, radius, halfY, obstacles, iterations = 4) {
  let x = pos.x;
  let y = pos.y;
  let z = pos.z;
  let collided = false;
  let lastNormal = null;
  let lastBodyId = null;

  for (let iter = 0; iter < iterations; iter++) {
    let best = null;
    for (const body of obstacles) {
      const hit = overlapsBodyAtPosition({ x, y, z }, radius, halfY, body);
      if (!hit || !hit.overlap) continue;
      if (!best || hit.depth > best.depth) {
        best = { ...hit, bodyId: body.id, body };
      }
    }
    if (!best) break;
    collided = true;
    x += best.mtv.x;
    z += best.mtv.z;
    lastNormal = best.normal;
    lastBodyId = best.bodyId;
    x += best.normal.x * 1e-6;
    z += best.normal.z * 1e-6;
  }
  return { position: { x, y, z }, collided, normal: lastNormal, bodyId: lastBodyId };
}

function findGround(world, position, radius, halfY, options = {}) {
  const probeY = position.y - halfY;
  const snapDist = options.groundSnapDistance ?? 0.15;
  let bestY = -Infinity;
  let bestBodyId = null;

  // Flat ground plane at y=0.
  if (probeY <= snapDist && probeY >= -1) {
    bestY = 0;
    bestBodyId = null;
  }

  for (const body of world.bodies.values()) {
    if (body.kind === 'dynamic') continue;
    if (options.excludeId != null && body.id === options.excludeId) continue;
    if (options.layerMask != null && (body.layer & options.layerMask) === 0) continue;
    const topY = getSupportTopYForPoint(body, position.x, position.z, radius * 0.85);
    if (topY == null) continue;
    const d = probeY - topY;
    if (d >= -0.02 && d <= snapDist + Math.max(0, options.verticalVelocity ?? 0) * -0.0) {
      if (topY > bestY) {
        bestY = topY;
        bestBodyId = body.id;
      }
    } else if (d < -0.02 && d > -0.5) {
      // inside/under top but near edge: also consider if overlapping
      if (topY > bestY && topY <= position.y - halfY + 0.2) {
        bestY = topY;
        bestBodyId = body.id;
      }
    }
  }

  if (bestY === -Infinity) return { grounded: false, groundY: null, bodyId: null };
  return { grounded: true, groundY: bestY, bodyId: bestBodyId };
}

function moveCharacterHorizontal(world, state, dx, dz, obstacles, options) {
  const radius = state.radius;
  const halfY = state.halfY;
  const stepHeight = options.stepHeight ?? 0.2;
  const totalDist = Math.hypot(dx, dz);
  if (totalDist <= 1e-9) return { collided: false, stepped: false, normal: null, bodyId: null };

  const steps = Math.max(1, Math.ceil(totalDist / Math.max(0.02, Math.min(radius * 0.5, 0.1))));
  let x = state.position.x;
  let z = state.position.z;
  let y = state.position.y;
  let collided = false;
  let stepped = false;
  let lastNormal = null;
  let lastBodyId = null;
  const stepDx = dx / steps;
  const stepDz = dz / steps;

  for (let i = 0; i < steps; i++) {
    const candidateX = x + stepDx;
    const candidateZ = z + stepDz;
    let resolved = resolveCharacterOverlaps({ x: candidateX, y, z: candidateZ }, radius, halfY, obstacles, 4);
    if (!resolved.collided) {
      x = resolved.position.x;
      z = resolved.position.z;
      continue;
    }

    // Try step-up: only when on/near ground.
    let didStep = false;
    const canStepUp = state.isGrounded || options.allowAirStep || options.groundedForStep;
    if (canStepUp) {
      // 1) Find the highest steppable surface directly under/around the candidate.
      let bestStepY = null;
      const feetY = y - halfY;
      const probePoints = [
        { x: candidateX, z: candidateZ },
        { x: candidateX + stepDx * 0.5, z: candidateZ + stepDz * 0.5 },
        { x: candidateX + (stepDx === 0 && stepDz === 0 ? 0 : (stepDx / Math.max(1e-6, Math.hypot(stepDx, stepDz))) * (radius + 0.05)), z: candidateZ + (stepDx === 0 && stepDz === 0 ? 0 : (stepDz / Math.max(1e-6, Math.hypot(stepDx, stepDz))) * (radius + 0.05)) },
      ];
      for (const body of obstacles) {
        for (const pt of probePoints) {
          const topY = getSupportTopYForPoint(body, pt.x, pt.z, radius * 0.95);
          if (topY == null) continue;
          const rise = topY - feetY;
          if (rise > 0.001 && rise <= stepHeight + 0.001) {
            if (bestStepY == null || topY > bestStepY) bestStepY = topY;
          }
        }
      }

      if (bestStepY != null) {
        const liftedY = bestStepY + halfY;
        const lifted = resolveCharacterOverlaps({ x: candidateX, y: liftedY, z: candidateZ }, radius, halfY, obstacles, 4);
        if (!lifted.collided) {
          x = lifted.position.x;
          z = lifted.position.z;
          y = liftedY;
          stepped = true;
          didStep = true;
        } else {
          // Try small forward nudge after lift (helps curb edges).
          const lifted2 = resolveCharacterOverlaps({ x: candidateX + stepDx * 0.5, y: liftedY, z: candidateZ + stepDz * 0.5 }, radius, halfY, obstacles, 4);
          if (!lifted2.collided) {
            x = lifted2.position.x;
            z = lifted2.position.z;
            y = liftedY;
            stepped = true;
            didStep = true;
          }
        }
      }

      // 2) Fallback: generic lift-and-retry (handles walls with separate floor support).
      if (!didStep) {
        const liftedY = y + stepHeight;
        const lifted = resolveCharacterOverlaps({ x: candidateX, y: liftedY, z: candidateZ }, radius, halfY, obstacles, 4);
        if (!lifted.collided) {
          const ground = findGround(world, { x: lifted.position.x, y: liftedY, z: lifted.position.z }, radius, halfY, {
            excludeId: state.id ?? null,
            layerMask: options.layerMask,
            groundSnapDistance: stepHeight + 0.05,
          });
          if (ground.grounded && ground.groundY !== null) {
            const rise = ground.groundY - (y - halfY);
            if (rise > 0.001 && rise <= stepHeight + 0.001) {
              x = lifted.position.x;
              z = lifted.position.z;
              y = ground.groundY + halfY;
              stepped = true;
              didStep = true;
            }
          }
        }
      }
    }

    if (!didStep) {
      collided = true;
      lastNormal = resolved.normal;
      lastBodyId = resolved.bodyId;
      // Slide along wall: keep tangential component.
      x = resolved.position.x;
      z = resolved.position.z;
    }
  }

  // Final cleanup.
  const finalResolved = resolveCharacterOverlaps({ x, y, z }, radius, halfY, obstacles, 4);
  x = finalResolved.position.x;
  z = finalResolved.position.z;
  if (finalResolved.collided) {
    collided = true;
    lastNormal = finalResolved.normal ?? lastNormal;
    lastBodyId = finalResolved.bodyId ?? lastBodyId;
  }

  state.position.x = x;
  state.position.y = y;
  state.position.z = z;
  return { collided, stepped, normal: lastNormal, bodyId: lastBodyId };
}

export function createCharacterState(options = {}) {
  const radius = options.radius ?? 0.35;
  const height = options.height ?? 1.7;
  assertFinite(radius, 'radius');
  assertFinite(height, 'height');
  if (radius <= 0) throw new RangeError('radius must be > 0');
  if (height <= radius * 2) throw new RangeError('height must be > radius*2');
  const position = assertVec3(options.position ?? { x: 0, y: height / 2, z: 0 }, 'position');
  return {
    id: options.id ?? null,
    position,
    velocity: assertVec3(options.velocity ?? { x: 0, y: 0, z: 0 }, 'velocity'),
    radius,
    height,
    halfY: height / 2,
    isGrounded: false,
    groundBodyId: null,
    coyoteTimeLeft: 0,
    jumpBufferLeft: 0,
  };
}

export function stepCharacter(world, state, input = {}, dt = 1 / 60, options = {}) {
  if (!world || !(world.bodies instanceof Map)) throw new TypeError('world must be a world object');
  if (!state || typeof state !== 'object') throw new TypeError('state must be a character state');
  assertFinite(dt, 'dt');
  if (dt < 0) throw new RangeError('dt must be >= 0');

  const radius = state.radius;
  const halfY = state.halfY ?? state.height / 2;
  const gravity = options.gravity ?? world.gravity;
  const maxSpeed = options.maxSpeed ?? 6;
  const acceleration = options.acceleration ?? 40;
  const deceleration = options.deceleration ?? 30;
  const jumpSpeed = options.jumpSpeed ?? 7.5;
  const coyoteTime = options.coyoteTime ?? 0.1;
  const jumpBufferTime = options.jumpBufferTime ?? 0.1;
  const stepHeight = options.stepHeight ?? 0.2;
  const groundSnapDistance = options.groundSnapDistance ?? 0.15;
  const layerMask = options.layerMask ?? (LAYERS.WORLD | LAYERS.PROP | LAYERS.VEHICLE);

  const moveX = finiteOr(input.moveX, 0);
  const moveZ = finiteOr(input.moveZ, 0);
  const wantJump = Boolean(input.jumpPressed || input.jump);
  const jumpHeld = Boolean(input.jumpHeld);

  // Jump buffer.
  if (wantJump) state.jumpBufferLeft = jumpBufferTime;
  else state.jumpBufferLeft = Math.max(0, (state.jumpBufferLeft ?? 0) - dt);

  // Horizontal desired velocity.
  const inputMag = Math.hypot(moveX, moveZ);
  let desiredVx = 0;
  let desiredVz = 0;
  if (inputMag > 1e-6) {
    const clampedMag = Math.min(1, inputMag);
    desiredVx = (moveX / inputMag) * clampedMag * maxSpeed;
    desiredVz = (moveZ / inputMag) * clampedMag * maxSpeed;
  }

  const accel = inputMag > 1e-6 ? acceleration : deceleration;
  const blend = 1 - Math.exp(-accel * dt);
  state.velocity.x += (desiredVx - state.velocity.x) * clamp(blend, 0, 1, 'blend');
  state.velocity.z += (desiredVz - state.velocity.z) * clamp(blend, 0, 1, 'blend');
  state.velocity.x = snapToZero(state.velocity.x);
  state.velocity.z = snapToZero(state.velocity.z);

  // Gravity.
  state.velocity.y += gravity * dt;
  state.velocity.y = clamp(state.velocity.y, -MAX_SPEED, MAX_SPEED, 'velocity.y');

  // Coyote time tracking.
  if (state.isGrounded) state.coyoteTimeLeft = coyoteTime;
  else state.coyoteTimeLeft = Math.max(0, (state.coyoteTimeLeft ?? 0) - dt);

  // Jump.
  let jumped = false;
  if ((state.jumpBufferLeft ?? 0) > 0 && (state.isGrounded || (state.coyoteTimeLeft ?? 0) > 0)) {
    state.velocity.y = jumpSpeed;
    state.isGrounded = false;
    state.coyoteTimeLeft = 0;
    state.jumpBufferLeft = 0;
    jumped = true;
  }

  // Integrate vertical.
  state.position.y += state.velocity.y * dt;

  // Collect obstacles.
  const obstacles = collectStaticObstacles(world, { excludeId: state.id ?? null, layerMask });

  // Probe ground before horizontal move so step-up works even on first frame.
  const groundBeforeMove = findGround(world, state.position, radius, halfY, {
    excludeId: state.id ?? null,
    layerMask,
    groundSnapDistance,
  });
  const groundedForStep = state.isGrounded || groundBeforeMove.grounded;

  // Horizontal move with stepping/sliding.
  const moveResult = moveCharacterHorizontal(world, state, state.velocity.x * dt, state.velocity.z * dt, obstacles, {
    stepHeight,
    layerMask,
    allowAirStep: false,
    groundedForStep,
  });

  // Ground detection / snap.
  const ground = findGround(world, state.position, radius, halfY, {
    excludeId: state.id ?? null,
    layerMask,
    groundSnapDistance,
  });

  let grounded = false;
  if (ground.grounded && ground.groundY !== null) {
    const targetY = ground.groundY + halfY;
    if (state.position.y <= targetY + groundSnapDistance) {
      if (state.velocity.y <= 0 || state.position.y < targetY) {
        state.position.y = targetY;
        if (state.velocity.y < 0) state.velocity.y = 0;
        grounded = true;
      }
    }
  }

  // Ceiling clamp (basic): avoid sinking below floor.
  if (state.position.y < halfY && state.velocity.y <= 0) {
    state.position.y = halfY;
    state.velocity.y = 0;
    grounded = true;
  }

  state.isGrounded = grounded;
  state.groundBodyId = grounded ? ground.bodyId : null;
  if (grounded) state.coyoteTimeLeft = coyoteTime;

  // Cut jump short if released while rising (optional hook).
  if (!jumpHeld && !jumped && state.velocity.y > jumpSpeed * 0.5 && options.variableJump) {
    state.velocity.y = jumpSpeed * 0.5;
  }

  // Final overlap resolution (safety).
  const finalResolve = resolveCharacterOverlaps(state.position, radius, halfY, obstacles, 4);
  state.position.x = finalResolve.position.x;
  state.position.z = finalResolve.position.z;

  // NaN hardening.
  state.position.x = finiteOr(state.position.x, 0);
  state.position.y = finiteOr(state.position.y, halfY);
  state.position.z = finiteOr(state.position.z, 0);
  state.velocity.x = finiteOr(state.velocity.x, 0);
  state.velocity.y = finiteOr(state.velocity.y, 0);
  state.velocity.z = finiteOr(state.velocity.z, 0);

  return {
    grounded: state.isGrounded,
    jumped,
    stepped: moveResult.stepped,
    collided: moveResult.collided || finalResolve.collided,
    normal: moveResult.normal ?? finalResolve.normal,
    groundBodyId: state.groundBodyId,
  };
}function getBodyAabb(body) {
  return getShapeBounds(body.shape, body.position);
}

function getShapeHalfY(shape) {
  if (!shape) return 0.5;
  if (Number.isFinite(shape.halfY)) return shape.halfY;
  if (Number.isFinite(shape.radius)) return shape.radius;
  return 0.5;
}

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function applyGravityAndIntegrate(body, world, dt) {
  if (body.kind !== 'dynamic' || body.sleeping) return;

  if (body._wasGrounded && body.velocity.y <= 0) {
    // Prevent gravity jitter on resting contacts.
    body.velocity.y = 0;
  } else {
    body.velocity.y += world.gravity * dt;
  }

  // Drag / damping.
  const damp = clamp(body.linearDamping ?? world.linearDamping ?? 0, 0, 0.999, 'damping');
  const dragFactor = Math.max(0, 1 - damp);
  body.velocity.x *= dragFactor;
  body.velocity.z *= dragFactor;

  body.velocity = sanitizeVelocity(body.velocity);
  body.position.x += body.velocity.x * dt;
  body.position.y += body.velocity.y * dt;
  body.position.z += body.velocity.z * dt;
}

function resolveDynamicVsStatic(body, staticBody) {
  const a = body.shape;
  const b = staticBody.shape;
  if (!isDynamicPropShape(a)) return false;
  if (b.kind !== 'aabb' && b.kind !== 'obb2d' && b.kind !== 'cylinder' && b.kind !== 'sphere') return false;

  // Vertical gate (allow tiny touching epsilon so resting contacts are detected).
  const ab = getBodyAabb(body);
  const bb = getBodyAabb(staticBody);
  if (ab.maxY <= bb.minY - 1e-4 || ab.minY >= bb.maxY + 1e-4) return false;

  let hit = null;
  if (b.kind === 'aabb') {
    hit = overlapCircleAabb({ x: body.position.x, z: body.position.z }, a.radius, staticBody.position, b);
  } else if (b.kind === 'obb2d') {
    hit = overlapCircleObb2d({ x: body.position.x, z: body.position.z }, a.radius, staticBody.position, b);
  } else if (b.kind === 'cylinder' || b.kind === 'sphere') {
    const dx = body.position.x - staticBody.position.x;
    const dz = body.position.z - staticBody.position.z;
    const r = a.radius + b.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 > r * r) return false;
    if (d2 <= 1e-12) hit = { overlap: true, normal: { x: 1, z: 0 }, depth: r, mtv: { x: r, z: 0 } };
    else {
      const d = Math.sqrt(d2);
      hit = { overlap: true, normal: { x: dx / d, z: dz / d }, depth: r - d, mtv: { x: (dx / d) * (r - d), z: (dz / d) * (r - d) } };
    }
  }
  if (!hit || !hit.overlap) return false;

  // Determine if collision is primarily vertical (landing on top) or side.
  let topY = getSupportTopYForPoint(staticBody, body.position.x, body.position.z, a.radius * 0.85);
  // If XZ overlap exists with a flat-topped shape, use its top surface.
  if (topY == null && (b.kind === 'aabb' || b.kind === 'obb2d' || b.kind === 'cylinder')) {
    topY = staticBody.position.y + b.halfY;
  }
  const halfY = getShapeHalfY(a);
  const bottom = body.position.y - halfY;
  const penetrationY = topY != null ? (topY - bottom) : Infinity;
  const nearTopSurface = topY != null && Math.abs(bottom - topY) <= 0.08;
  const verticalPenetration = topY != null ? (topY - bottom) : Infinity;
  const sidePenetration = hit.depth ?? 0;
  const wasAbove = topY != null && bottom >= topY - 0.35 && body.velocity.y <= 0.5;
  const movingUpFromSurface = nearTopSurface && body.velocity.y > 0.1;
  if (movingUpFromSurface) {
    return false;
  }
  const preferVertical = topY != null && (
    wasAbove ||
    nearTopSurface ||
    (verticalPenetration >= -0.35 && verticalPenetration <= Math.max(0.35, sidePenetration * 0.5) && body.velocity.y <= 1)
  );

  if ((wasAbove || preferVertical) && topY != null) {
    body.position.y = topY + halfY;
    if (body.velocity.y < 0) {
      const restitution = Math.min(body.restitution, staticBody.restitution ?? body.restitution);
      const bounce = -body.velocity.y * restitution;
      body.velocity.y = bounce > 0.35 ? bounce : 0;
    } else if (body.velocity.y > 0 && preferVertical) {
      // moving upward but deeply embedded vertically; just clamp
      body.velocity.y = 0;
    }
    // Friction on ground contact.
    const friction = clamp(1 - ((body.friction + (staticBody.friction ?? 0.8)) * 0.5) * 0.2, 0, 1, 'frictionFactor');
    body.velocity.x *= friction;
    body.velocity.z *= friction;
    body.isGrounded = true;
    body.onGroundBodyId = staticBody.id;
    return true;
  }

  // Side collision.
  body.position.x += hit.mtv.x;
  body.position.z += hit.mtv.z;
  const n = safeNormalize2(hit.normal.x, hit.normal.z, 1, 0);
  const vn = body.velocity.x * n.x + body.velocity.z * n.z;
  if (vn < 0) {
    body.velocity.x -= vn * n.x;
    body.velocity.z -= vn * n.z;
  }
  // Small friction
  body.velocity.x *= 0.98;
  body.velocity.z *= 0.98;
  return true;
}

function resolveDynamicVsDynamic(aBody, bBody) {
  if (!isDynamicPropShape(aBody.shape) || !isDynamicPropShape(bBody.shape)) return false;
  if (aBody.sleeping && bBody.sleeping) return false;

  // Vertical overlap (allow tiny touching epsilon).
  const ab = getBodyAabb(aBody);
  const bb = getBodyAabb(bBody);
  if (ab.maxY <= bb.minY - 1e-4 || ab.minY >= bb.maxY + 1e-4) return false;

  const dx = bBody.position.x - aBody.position.x;
  const dz = bBody.position.z - aBody.position.z;
  const minDist = aBody.shape.radius + bBody.shape.radius;
  let distSq = dx * dx + dz * dz;
  let nx;
  let nz;
  let dist;

  if (distSq > minDist * minDist) return false;
  if (distSq <= 1e-12) {
    // Degenerate overlap: pick deterministic separation axis.
    const seed = String(aBody.id) < String(bBody.id) ? 1 : -1;
    nx = seed;
    nz = 0;
    dist = 0;
  } else {
    dist = Math.sqrt(distSq);
    nx = dx / dist;
    nz = dz / dist;
  }

  const penetration = minDist - dist;
  if (penetration < -1e-6) return false;

  const invA = aBody.invMass;
  const invB = bBody.invMass;
  const invSum = invA + invB;
  if (invSum <= 0) return false;

  // Positional correction (Baumgarte-style bias via slop).
  const slop = 0.01;
  const percent = 0.8;
  const correctionMag = Math.max(penetration - slop, 0) / invSum * percent;
  const corrAx = -correctionMag * invA * nx;
  const corrAz = -correctionMag * invA * nz;
  const corrBx = correctionMag * invB * nx;
  const corrBz = correctionMag * invB * nz;
  aBody.position.x += corrAx;
  aBody.position.z += corrAz;
  bBody.position.x += corrBx;
  bBody.position.z += corrBz;

  // Relative velocity along normal.
  const rvx = bBody.velocity.x - aBody.velocity.x;
  const rvz = bBody.velocity.z - aBody.velocity.z;
  const velAlongNormal = rvx * nx + rvz * nz;
  if (velAlongNormal > 0) {
    // separating
  } else {
    const restitution = Math.min(aBody.restitution, bBody.restitution);
    let j = -(1 + restitution) * velAlongNormal;
    j /= invSum;
    const impulseX = j * nx;
    const impulseZ = j * nz;
    aBody.velocity.x -= impulseX * invA;
    aBody.velocity.z -= impulseZ * invA;
    bBody.velocity.x += impulseX * invB;
    bBody.velocity.z += impulseZ * invB;
  }

  aBody.sleeping = false;
  bBody.sleeping = false;
  aBody.sleepTime = 0;
  bBody.sleepTime = 0;
  return true;
}

function applyGroundPlane(body, world) {
  if (!isDynamicPropShape(body.shape)) return;
  const halfY = getShapeHalfY(body.shape);
  const bottom = body.position.y - halfY;
  if (bottom < 0) {
    body.position.y = halfY;
    if (body.velocity.y < 0) {
      const bounce = -body.velocity.y * body.restitution;
      body.velocity.y = bounce > 0.35 ? bounce : 0;
    }
    const frictionFactor = clamp(1 - body.friction * 0.15, 0, 1, 'groundFriction');
    body.velocity.x *= frictionFactor;
    body.velocity.z *= frictionFactor;
    body.isGrounded = true;
    body.onGroundBodyId = null;
  }
}

function maybeSleep(body, world, dt) {
  if (body.kind !== 'dynamic') return;
  const speed = Math.hypot(body.velocity.x, body.velocity.y, body.velocity.z);
  if (speed <= world.sleepSpeed && body.isGrounded) {
    body.sleepTime += dt;
    if (body.sleepTime >= world.sleepTime) {
      body.sleeping = true;
      body.velocity.x = 0;
      body.velocity.y = 0;
      body.velocity.z = 0;
    }
  } else {
    body.sleepTime = 0;
    body.sleeping = false;
  }
}

export function stepWorld(world, dt, options = {}) {
  if (!world || !(world.bodies instanceof Map)) throw new TypeError('world must be a world object');
  assertFinite(dt, 'dt');
  if (dt < 0) throw new RangeError('dt must be >= 0');

  const substeps = options.substeps ?? 1;
  if (!Number.isInteger(substeps) || substeps < 1) throw new RangeError('substeps must be integer >= 1');
  const h = dt / substeps;

  for (let s = 0; s < substeps; s++) {
    const bodies = Array.from(world.bodies.values());

    // Integrate dynamic bodies.
    for (const body of bodies) {
      if (body.kind !== 'dynamic') continue;
      body.isGrounded = false;
      body.onGroundBodyId = null;
      applyGravityAndIntegrate(body, world, h);
      // NaN hardening on integration.
      body.position.x = finiteOr(body.position.x, 0);
      body.position.y = finiteOr(body.position.y, body.shape.halfY ?? 0.5);
      body.position.z = finiteOr(body.position.z, 0);
      body.velocity = sanitizeVelocity({
        x: finiteOr(body.velocity.x, 0),
        y: finiteOr(body.velocity.y, 0),
        z: finiteOr(body.velocity.z, 0),
      });
    }

    // Dynamic vs static/kinematic.
    for (const body of bodies) {
      if (body.kind !== 'dynamic' || body.sleeping) continue;
      for (const other of bodies) {
        if (other.id === body.id) continue;
        if (other.kind === 'dynamic') continue;
        resolveDynamicVsStatic(body, other);
      }
      applyGroundPlane(body, world);
    }

    // Dynamic vs dynamic (pairwise).
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (a.kind !== 'dynamic') continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j];
        if (b.kind !== 'dynamic') continue;
        resolveDynamicVsDynamic(a, b);
      }
    }

    // Second pass static resolution after dynamic pair corrections.
    for (const body of bodies) {
      if (body.kind !== 'dynamic') continue;
      for (const other of bodies) {
        if (other.id === body.id) continue;
        if (other.kind === 'dynamic') continue;
        resolveDynamicVsStatic(body, other);
      }
      applyGroundPlane(body, world);
      body.velocity = sanitizeVelocity(body.velocity);
      if (Math.abs(body.velocity.x) < 1e-4) body.velocity.x = 0;
      if (Math.abs(body.velocity.z) < 1e-4) body.velocity.z = 0;
      if (Math.abs(body.velocity.y) < 1e-4 && body.isGrounded) body.velocity.y = 0;
      body._wasGrounded = body.isGrounded;
      maybeSleep(body, world, h);
    }
  }

  world.stepCount += 1;
  world.time += dt;
  return { dt, stepCount: world.stepCount, time: world.time, bodyCount: world.bodies.size };
}

export function getWorldSnapshot(world) {
  const bodies = [];
  for (const body of world.bodies.values()) {
    bodies.push({
      id: body.id,
      kind: body.kind,
      position: cloneVec3(body.position),
      velocity: cloneVec3(body.velocity),
      sleeping: body.sleeping,
      isGrounded: body.isGrounded,
    });
  }
  bodies.sort((a, b) => (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0));
  return { time: world.time, stepCount: world.stepCount, bodies };
}
