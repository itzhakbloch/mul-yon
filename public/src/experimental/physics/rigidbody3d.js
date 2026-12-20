/**
 * Minimal deterministic 3D rigid-body world + sequential impulse solver.
 * Pure, zero-dependency, no DOM.
 *
 * Supports sphere and box dynamic bodies, static planes/boxes/spheres.
 * Fixed-timestep friendly (caller can use stepper from step.js).
 */

import { assertFinite, assertNonNegative, clamp, EPSILON } from './math.js';
import { LAYERS, assertLayerBits } from './shapes.js';
import {
  vec3, cloneVec3, vec3Add, vec3Sub, vec3Scale, vec3Dot, vec3Cross, vec3LenSq, vec3Len,
  vec3Normalize, quatNormalize, quatRotateVec3, quatMultiply, mat3FromQuat, mat3MultiplyVec3,
  mat3Scale, mat3Identity, inertiaBox, inertiaSphere, inertiaCapsuleY, invertInertiaMat3, worldInverseInertia,
  VEC3_ZERO,
} from './math3d.js';
import { createBroadphase3D, upsertBroadphaseEntry, removeBroadphaseEntry, generatePairs3D, generatePairs3DInto, clearBroadphase } from './broadphase3d.js';
import { collideSphereSphere, collideSpherePlane, collideSphereBox, collideBoxPlane, collideBoxBox, collideCapsulePlane, collideCapsuleSphere, collideCapsuleBox, collideCapsuleCapsule } from './narrowphase.js';

const DEFAULT_GRAVITY = -9.81;
const DEFAULT_LINEAR_DAMPING = 0.01;
const DEFAULT_ANGULAR_DAMPING = 0.02;
const DEFAULT_SOLVER_ITERATIONS = 10;
const DEFAULT_SLEEP_SPEED = 0.05;
const DEFAULT_SLEEP_TIME = 0.5;
const PEN_SLOP = 0.005;
const BAUMGARTE = 0.2;
const MAX_CORRECTION = 0.2;
const RESTITUTION_THRESHOLD = 0.2; // relative normal speed below which restitution is 0

function finiteVec3(v, label) {
  if (!v || typeof v !== 'object') throw new TypeError(`${label} must be an object`);
  return { x: assertFinite(v.x, `${label}.x`), y: assertFinite(v.y, `${label}.y`), z: assertFinite(v.z, `${label}.z`) };
}

function normalizeShape(shape) {
  if (!shape || typeof shape !== 'object') throw new TypeError('shape must be an object');
  if (shape.kind === 'sphere') {
    const r = assertFinite(shape.radius, 'shape.radius'); if (r <= 0) throw new RangeError('sphere radius must be > 0');
    return { kind: 'sphere', radius: r };
  }
  if (shape.kind === 'box') {
    const half = shape.half ?? shape;
    const hx = assertFinite(half.halfX ?? half.x ?? half.hx, 'box.halfX');
    const hy = assertFinite(half.halfY ?? half.y ?? half.hy, 'box.halfY');
    const hz = assertFinite(half.halfZ ?? half.z ?? half.hz, 'box.halfZ');
    if (hx <= 0 || hy <= 0 || hz <= 0) throw new RangeError('box half extents must be > 0');
    return { kind: 'box', halfX: hx, halfY: hy, halfZ: hz };
  }
  if (shape.kind === 'capsule') {
    const r = assertFinite(shape.radius, 'capsule.radius');
    const hh = assertFinite(shape.halfHeight ?? shape.halfY ?? 0, 'capsule.halfHeight');
    if (r <= 0) throw new RangeError('capsule radius must be > 0');
    if (hh < 0) throw new RangeError('capsule halfHeight must be >= 0');
    return { kind: 'capsule', radius: r, halfHeight: hh };
  }
  if (shape.kind === 'plane') {
    const n = finiteVec3(shape.normal ?? { x: 0, y: 1, z: 0 }, 'plane.normal');
    const d = assertFinite(shape.distance ?? 0, 'plane.distance');
    const nn = vec3Normalize(n, { x: 0, y: 1, z: 0 });
    return { kind: 'plane', normal: nn, distance: d };
  }
  throw new TypeError(`unsupported shape kind "${shape.kind}"`);
}

function computeInertia(shape, mass) {
  if (mass <= 0) return mat3Identity();
  if (shape.kind === 'sphere') return inertiaSphere(mass, shape.radius);
  if (shape.kind === 'box') return inertiaBox(mass, shape.halfX, shape.halfY, shape.halfZ);
  if (shape.kind === 'capsule') return inertiaCapsuleY(mass, shape.radius, shape.halfHeight);
  return mat3Identity();
}

function boundsForBody(body) {
  const p = body.position;
  if (body.shape.kind === 'sphere') {
    const r = body.shape.radius;
    return { minX: p.x - r, minY: p.y - r, minZ: p.z - r, maxX: p.x + r, maxY: p.y + r, maxZ: p.z + r };
  }
  if (body.shape.kind === 'box') {
    const R = mat3FromQuat(body.rotation);
    const hx = body.shape.halfX, hy = body.shape.halfY, hz = body.shape.halfZ;
    const ex = Math.abs(R.m00) * hx + Math.abs(R.m01) * hy + Math.abs(R.m02) * hz;
    const ey = Math.abs(R.m10) * hx + Math.abs(R.m11) * hy + Math.abs(R.m12) * hz;
    const ez = Math.abs(R.m20) * hx + Math.abs(R.m21) * hy + Math.abs(R.m22) * hz;
    return { minX: p.x - ex, minY: p.y - ey, minZ: p.z - ez, maxX: p.x + ex, maxY: p.y + ey, maxZ: p.z + ez };
  }
  if (body.shape.kind === 'plane') {
    // Large bounds; planes are usually static so not in broadphase pairs as static-static.
    const B = 100000;
    return { minX: -B, minY: -B, minZ: -B, maxX: B, maxY: B, maxZ: B };
  }
  return { minX: p.x, minY: p.y, minZ: p.z, maxX: p.x, maxY: p.y, maxZ: p.z };
}

export function createBody3D(spec = {}) {
  const id = spec.id;
  if (typeof id !== 'string' && typeof id !== 'number') throw new TypeError('id must be string or number');
  const shape = normalizeShape(spec.shape);
  const type = spec.type ?? (spec.isStatic ? 'static' : 'dynamic');
  if (!['static', 'dynamic', 'kinematic'].includes(type)) throw new TypeError('type must be static|dynamic|kinematic');
  const isStatic = type === 'static';
  const isKinematic = type === 'kinematic';
  const mass = isStatic || isKinematic ? 0 : assertFinite(spec.mass ?? 1, 'mass');
  if (!isStatic && !isKinematic && mass <= 0) throw new RangeError('dynamic mass must be > 0');
  const invMass = mass > 0 ? 1 / mass : 0;
  const inertiaLocal = computeInertia(shape, mass);
  const invInertiaLocal = invertInertiaMat3(inertiaLocal);
  const layer = spec.layer ?? LAYERS.WORLD;
  assertLayerBits(layer, 'layer');

  return {
    id,
    type,
    shape,
    position: finiteVec3(spec.position ?? { x: 0, y: 0, z: 0 }, 'position'),
    rotation: quatNormalize(spec.rotation ?? { x: 0, y: 0, z: 0, w: 1 }),
    velocity: finiteVec3(spec.velocity ?? { x: 0, y: 0, z: 0 }, 'velocity'),
    angularVelocity: finiteVec3(spec.angularVelocity ?? { x: 0, y: 0, z: 0 }, 'angularVelocity'),
    mass,
    invMass,
    inertiaLocal,
    invInertiaLocal,
    restitution: clamp(assertFinite(spec.restitution ?? 0.1, 'restitution'), 0, 1, 'restitution'),
    friction: clamp(assertFinite(spec.friction ?? 0.6, 'friction'), 0, 10, 'friction'),
    linearDamping: clamp(assertFinite(spec.linearDamping ?? DEFAULT_LINEAR_DAMPING, 'linearDamping'), 0, 1, 'linearDamping'),
    angularDamping: clamp(assertFinite(spec.angularDamping ?? DEFAULT_ANGULAR_DAMPING, 'angularDamping'), 0, 1, 'angularDamping'),
    layer,
    ccd: !!spec.ccd,
    isStatic,
    isKinematic,
    isSleeping: !!spec.isSleeping,
    sleepTimer: 0,
    sleepMotion: 0,
    force: { x: 0, y: 0, z: 0 },
    torque: { x: 0, y: 0, z: 0 },
  };
}

export function createWorld3D(options = {}) {
  return {
    gravity: finiteVec3(options.gravity ?? { x: 0, y: DEFAULT_GRAVITY, z: 0 }, 'gravity'),
    solverIterations: Math.max(1, Math.floor(options.solverIterations ?? DEFAULT_SOLVER_ITERATIONS)),
    sleepSpeed: Math.max(0, assertFinite(options.sleepSpeed ?? DEFAULT_SLEEP_SPEED, 'sleepSpeed')),
    sleepTime: Math.max(0, assertFinite(options.sleepTime ?? DEFAULT_SLEEP_TIME, 'sleepTime')),
    bodies: new Map(),
    broadphase: createBroadphase3D({ cellSize: options.cellSize ?? 2 }),
    contactCache: new Map(), // pairKey -> {impulses:[{n,t1,t2}]}
    prevCollisionPairs: new Map(), // pairKey -> {bodyA,bodyB,impactSpeed}
    lastEvents: { onEnter: [], onStay: [], onExit: [] },
    time: 0,
    // Scratch buffers reused across steps (never exposed to callers).
    _pairScratch: [],
    _pairSeen: new Set(),
    _contactCacheNext: new Map(),
    _prevCollisionPairsScratch: new Map(),
    _eventsScratch: { onEnter: [], onStay: [], onExit: [] },
    _lastGravity: null,
  };
}

export function addBody3D(world, spec) {
  const body = createBody3D(spec);
  if (world.bodies.has(body.id)) throw new Error(`duplicate body id "${String(body.id)}"`);
  world.bodies.set(body.id, body);
  syncBroadphase(world, body);
  return body;
}

export function removeBody3D(world, id) {
  const existed = world.bodies.delete(id);
  removeBroadphaseEntry(world.broadphase, id);
  // purge contact cache entries involving id
  for (const key of Array.from(world.contactCache.keys())) {
    if (key.startsWith(String(id) + '|') || key.endsWith('|' + String(id)) || key.includes(`|${String(id)}|`)) {
      // simple check; better split
    }
  }
  for (const key of Array.from(world.contactCache.keys())) {
    const [a, b] = key.split('|');
    if (a === String(id) || b === String(id)) world.contactCache.delete(key);
  }
  return existed;
}

export function getBody3D(world, id) { return world.bodies.get(id) ?? null; }

function syncBroadphase(world, body) {
  // Infinite planes are handled separately (not inserted into spatial hash).
  if (body.shape.kind === 'plane') {
    removeBroadphaseEntry(world.broadphase, body.id);
    return;
  }
  upsertBroadphaseEntry(world.broadphase, {
    id: body.id,
    bounds: boundsForBody(body),
    isStatic: body.isStatic,
    isSleeping: !!body.isSleeping,
    layer: body.layer,
  });
}

function pairKey(a, b) { const sa = String(a), sb = String(b); return sa < sb ? `${sa}|${sb}` : `${sb}|${sa}`; }

function capSpec(body) { return { id: body.id, center: body.position, radius: body.shape.radius, halfHeight: body.shape.halfHeight, rotation: body.rotation }; }
function sphereSpec(body) { return { id: body.id, center: body.position, radius: body.shape.radius }; }
function boxSpec(body) { return { id: body.id, center: body.position, half: { x: body.shape.halfX, y: body.shape.halfY, z: body.shape.halfZ }, rotation: body.rotation }; }
function planeSpec(body) { return { id: body.id, normal: body.shape.normal, distance: body.shape.distance }; }
function swap(m, a, b) { return { bodyA: a.id, bodyB: b.id, normal: vec3Scale(m.normal, -1), points: m.points, touching: m.touching }; }

function detectContact(a, b) {
  const A = a.shape.kind, B = b.shape.kind;
  if (A === 'sphere' && B === 'sphere') return collideSphereSphere(sphereSpec(a), sphereSpec(b));
  if (A === 'sphere' && B === 'plane') return collideSpherePlane(sphereSpec(a), planeSpec(b));
  if (A === 'plane' && B === 'sphere') return swap(collideSpherePlane(sphereSpec(b), planeSpec(a)), a, b);
  if (A === 'box' && B === 'plane') return collideBoxPlane(boxSpec(a), planeSpec(b));
  if (A === 'plane' && B === 'box') return swap(collideBoxPlane(boxSpec(b), planeSpec(a)), a, b);
  if (A === 'sphere' && B === 'box') return collideSphereBox(sphereSpec(a), boxSpec(b));
  if (A === 'box' && B === 'sphere') return swap(collideSphereBox(sphereSpec(b), boxSpec(a)), a, b);
  if (A === 'box' && B === 'box') return collideBoxBox(boxSpec(a), boxSpec(b));
  // Capsule dispatch
  if (A === 'capsule' && B === 'plane') return collideCapsulePlane(capSpec(a), planeSpec(b));
  if (A === 'plane' && B === 'capsule') return swap(collideCapsulePlane(capSpec(b), planeSpec(a)), a, b);
  if (A === 'capsule' && B === 'sphere') return collideCapsuleSphere(capSpec(a), sphereSpec(b));
  if (A === 'sphere' && B === 'capsule') return swap(collideCapsuleSphere(capSpec(b), sphereSpec(a)), a, b);
  if (A === 'capsule' && B === 'box') return collideCapsuleBox(capSpec(a), boxSpec(b));
  if (A === 'box' && B === 'capsule') return swap(collideCapsuleBox(capSpec(b), boxSpec(a)), a, b);
  if (A === 'capsule' && B === 'capsule') return collideCapsuleCapsule(capSpec(a), capSpec(b));
  return { bodyA: a.id, bodyB: b.id, normal: { x: 0, y: 1, z: 0 }, points: [], touching: false };
}

const ZERO_INV_I = Object.freeze({ m00: 0, m01: 0, m02: 0, m10: 0, m11: 0, m12: 0, m20: 0, m21: 0, m22: 0 });

function applyImpulseInPlace(body, invI, ix, iy, iz, rx, ry, rz) {
  const im = body.invMass;
  if (im <= 0) return;
  body.velocity.x += ix * im;
  body.velocity.y += iy * im;
  body.velocity.z += iz * im;
  const cx = ry * iz - rz * iy;
  const cy = rz * ix - rx * iz;
  const cz = rx * iy - ry * ix;
  body.angularVelocity.x += invI.m00 * cx + invI.m01 * cy + invI.m02 * cz;
  body.angularVelocity.y += invI.m10 * cx + invI.m11 * cy + invI.m12 * cz;
  body.angularVelocity.z += invI.m20 * cx + invI.m21 * cy + invI.m22 * cz;
}

function effectiveMassScalar(invMassSum, invIA, rAx, rAy, rAz, invIB, rBx, rBy, rBz, ax, ay, az) {
  let k = invMassSum;
  // rnA = rA x axis
  const rnAx = rAy * az - rAz * ay;
  const rnAy = rAz * ax - rAx * az;
  const rnAz = rAx * ay - rAy * ax;
  // irnA = invIA * rnA
  const iax = invIA.m00 * rnAx + invIA.m01 * rnAy + invIA.m02 * rnAz;
  const iay = invIA.m10 * rnAx + invIA.m11 * rnAy + invIA.m12 * rnAz;
  const iaz = invIA.m20 * rnAx + invIA.m21 * rnAy + invIA.m22 * rnAz;
  // axis . (irnA x rA)
  k += ax * (iay * rAz - iaz * rAy) + ay * (iaz * rAx - iax * rAz) + az * (iax * rAy - iay * rAx);
  // rnB = rB x axis
  const rnBx = rBy * az - rBz * ay;
  const rnBy = rBz * ax - rBx * az;
  const rnBz = rBx * ay - rBy * ax;
  // irnB = invIB * rnB
  const ibx = invIB.m00 * rnBx + invIB.m01 * rnBy + invIB.m02 * rnBz;
  const iby = invIB.m10 * rnBx + invIB.m11 * rnBy + invIB.m12 * rnBz;
  const ibz = invIB.m20 * rnBx + invIB.m21 * rnBy + invIB.m22 * rnBz;
  k += ax * (iby * rBz - ibz * rBy) + ay * (ibz * rBx - ibx * rBz) + az * (ibx * rBy - iby * rBx);
  return k;
}

function getWorldInvInertiaCached(cache, body) {
  if (body.invMass <= 0 || body.isStatic || body.isKinematic) return ZERO_INV_I;
  let invI = cache.get(body.id);
  if (!invI) {
    invI = worldInverseInertia(mat3FromQuat(body.rotation), body.invInertiaLocal);
    cache.set(body.id, invI);
  }
  return invI;
}

function basisFromNormal(n) {
  // Build tangent basis t1,t2
  let t1;
  if (Math.abs(n.y) > 0.9) t1 = vec3Normalize(vec3Cross(n, { x: 1, y: 0, z: 0 }), { x: 0, y: 0, z: 1 });
  else t1 = vec3Normalize(vec3Cross(n, { x: 0, y: 1, z: 0 }), { x: 1, y: 0, z: 0 });
  const t2 = vec3Cross(n, t1);
  return { t1, t2 };
}

function wakeBody(body) {
  if (body.isSleeping) {
    body.isSleeping = false;
    body.sleepTimer = 0;
  }
}

export function wakeBody3D(world, id) {
  const b = world.bodies.get(id);
  if (b) wakeBody(b);
}


export function snapshotWorld3D(world) {
  if (!world || !(world.bodies instanceof Map)) throw new TypeError('world must be a world3d');
  const bodies = Array.from(world.bodies.values()).map((b) => ({
    id: b.id, type: b.type, shape: b.shape,
    position: { ...b.position }, rotation: { ...b.rotation },
    velocity: { ...b.velocity }, angularVelocity: { ...b.angularVelocity },
    mass: b.mass, restitution: b.restitution, friction: b.friction,
    linearDamping: b.linearDamping, angularDamping: b.angularDamping,
    layer: b.layer, ccd: !!b.ccd, isSleeping: b.isSleeping, sleepTimer: b.sleepTimer, sleepMotion: b.sleepMotion ?? 0,
  }));
  const contactCache = {};
  for (const [k,v] of world.contactCache.entries()) contactCache[k] = v;
  const prevCollisionPairs = {};
  for (const [k,v] of world.prevCollisionPairs.entries()) prevCollisionPairs[k] = v;
  const constraints = (world.constraints instanceof Map && world.constraints.size > 0)
    ? Array.from(world.constraints.values()).map((c) => JSON.parse(JSON.stringify(c)))
    : undefined;
  return {
    schemaVersion: 1,
    time: world.time,
    gravity: { ...world.gravity },
    solverIterations: world.solverIterations,
    sleepSpeed: world.sleepSpeed,
    sleepTime: world.sleepTime,
    bodies,
    contactCache,
    prevCollisionPairs,
    ...(constraints ? { constraints } : {}),
  };
}

export function restoreWorld3D(snapshot, options = {}) {
  if (!snapshot || typeof snapshot !== 'object') throw new TypeError('snapshot must be an object');
  if (snapshot.schemaVersion !== 1) throw new TypeError('unsupported snapshot schemaVersion');
  const world = createWorld3D({
    gravity: snapshot.gravity,
    solverIterations: snapshot.solverIterations,
    sleepSpeed: snapshot.sleepSpeed,
    sleepTime: snapshot.sleepTime,
    ...(options || {}),
  });
  world.time = assertFinite(snapshot.time ?? 0, 'snapshot.time');
  const bodies = Array.isArray(snapshot.bodies) ? snapshot.bodies : [];
  for (const b of bodies) {
    const body = addBody3D(world, b);
    // Restore exact state (avoid re-normalization drift).
    body.position = { x: b.position.x, y: b.position.y, z: b.position.z };
    body.rotation = { x: b.rotation.x, y: b.rotation.y, z: b.rotation.z, w: b.rotation.w };
    body.velocity = { x: b.velocity.x, y: b.velocity.y, z: b.velocity.z };
    body.angularVelocity = { x: b.angularVelocity.x, y: b.angularVelocity.y, z: b.angularVelocity.z };
    body.ccd = !!b.ccd;
    body.isSleeping = !!b.isSleeping;
    body.sleepTimer = assertFinite(b.sleepTimer ?? 0, 'sleepTimer');
    body.sleepMotion = assertFinite(b.sleepMotion ?? 0, 'sleepMotion');
    if (body.isSleeping) { body.velocity = {x:0,y:0,z:0}; body.angularVelocity = {x:0,y:0,z:0}; }
  }
  // Restore contact cache for bit-exact continuation.
  world.contactCache.clear();
  if (snapshot.contactCache && typeof snapshot.contactCache === 'object') {
    for (const [k,v] of Object.entries(snapshot.contactCache)) {
      world.contactCache.set(k, v);
    }
  }
  world.prevCollisionPairs.clear();
  if (snapshot.prevCollisionPairs && typeof snapshot.prevCollisionPairs === 'object') {
    for (const [k,v] of Object.entries(snapshot.prevCollisionPairs)) world.prevCollisionPairs.set(k, v);
  }
  world.lastEvents = { onEnter: [], onStay: [], onExit: [] };
  // Restore constraints (plain objects; constraints3d helpers can normalize if needed).
  if (Array.isArray(snapshot.constraints)) {
    world.constraints = new Map();
    for (const c of snapshot.constraints) {
      if (!c || typeof c !== 'object' || c.id == null) continue;
      world.constraints.set(c.id, JSON.parse(JSON.stringify(c)));
    }
  }
  return world;
}
function sweptSpherePlane(center, disp, radius, plane) {
  const n = plane.normal;
  const s0 = vec3Dot(n, center) - plane.distance - radius;
  const sd = vec3Dot(n, disp);
  if (s0 < -1e-6) return null; // already overlapping; let solver handle
  if (sd >= -1e-12) return null; // moving away or parallel
  const t = s0 / (-sd);
  if (t < 0 || t > 1) return null;
  return { t, normal: { x: n.x, y: n.y, z: n.z } };
}

function sweptSphereStaticBox(center, disp, radius, boxBody) {
  // Transform into box local space.
  const R = mat3FromQuat(boxBody.rotation);
  // local = R^T * (world - centerBox)
  const rel = vec3Sub(center, boxBody.position);
  const localC = { x: vec3Dot(rel, { x: R.m00, y: R.m10, z: R.m20 }), y: vec3Dot(rel, { x: R.m01, y: R.m11, z: R.m21 }), z: vec3Dot(rel, { x: R.m02, y: R.m12, z: R.m22 }) };
  const localD = { x: vec3Dot(disp, { x: R.m00, y: R.m10, z: R.m20 }), y: vec3Dot(disp, { x: R.m01, y: R.m11, z: R.m21 }), z: vec3Dot(disp, { x: R.m02, y: R.m12, z: R.m22 }) };
  const hx = boxBody.shape.halfX + radius;
  const hy = boxBody.shape.halfY + radius;
  const hz = boxBody.shape.halfZ + radius;

  // If starting inside expanded box, skip (solver will handle).
  if (localC.x >= -hx && localC.x <= hx && localC.y >= -hy && localC.y <= hy && localC.z >= -hz && localC.z <= hz) {
    return null;
  }

  let tmin = 0;
  let tmax = 1;
  let hitAxis = -1;
  let hitSign = 1;
  const axes = ['x', 'y', 'z'];
  const mins = [-hx, -hy, -hz];
  const maxs = [hx, hy, hz];
  for (let i = 0; i < 3; i++) {
    const axis = axes[i];
    const o = localC[axis];
    const d = localD[axis];
    const min = mins[i];
    const max = maxs[i];
    if (Math.abs(d) < 1e-12) {
      if (o < min || o > max) return null;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    let s1 = -1;
    let s2 = 1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s1 = 1; s2 = -1; }
    if (t1 > tmin) { tmin = t1; hitAxis = i; hitSign = s1; }
    if (t2 < tmax) { tmax = t2; }
    if (tmin > tmax) return null;
  }
  if (hitAxis < 0 || tmin < 0 || tmin > 1) return null;
  // Build world normal from hit axis.
  const localN = { x: 0, y: 0, z: 0 };
  localN[axes[hitAxis]] = hitSign;
  // world normal = R * localN
  const worldN = {
    x: R.m00 * localN.x + R.m01 * localN.y + R.m02 * localN.z,
    y: R.m10 * localN.x + R.m11 * localN.y + R.m12 * localN.z,
    z: R.m20 * localN.x + R.m21 * localN.y + R.m22 * localN.z,
  };
  return { t: tmin, normal: worldN };
}

function applyCCD3DSweep(world, body, dt) {
  // Opt-in CCD for dynamic spheres against static planes and static boxes.
  // Returns hit fraction t in [0,1] if a hit was resolved, else null.
  if (!body.ccd || body.isStatic || body.isKinematic) return null;
  if (body.shape.kind !== 'sphere') return null; // spheres first (documented scope)
  const radius = body.shape.radius;
  const disp = vec3Scale(body.velocity, dt);
  const dispLen = vec3Len(disp);
  if (dispLen <= 1e-9) return null;

  let best = null; // { t, normal }
  for (const other of world.bodies.values()) {
    if (other.id === body.id) continue;
    if (!other.isStatic) continue;
    if (other.shape.kind === 'plane') {
      const hit = sweptSpherePlane(body.position, disp, radius, other.shape);
      if (hit && (!best || hit.t < best.t)) best = hit;
    } else if (other.shape.kind === 'box') {
      const hit = sweptSphereStaticBox(body.position, disp, radius, other);
      if (hit && (!best || hit.t < best.t)) best = hit;
    }
  }
  if (!best) return null;

  const slop = 1e-4;
  const tHit = Math.max(0, best.t - slop / Math.max(dispLen, 1e-9));
  body.position = vec3Add(body.position, vec3Scale(disp, tHit));
  // Reflect normal velocity component with restitution.
  const vn = vec3Dot(body.velocity, best.normal);
  if (vn < 0) {
    const restitution = body.restitution;
    const vNormal = vec3Scale(best.normal, vn);
    const vTangent = vec3Sub(body.velocity, vNormal);
    body.velocity = vec3Add(vTangent, vec3Scale(best.normal, -vn * restitution));
  }
  return tHit;
}

export function stepWorld3D(world, dt, options = {}) {
  if (!world || !(world.bodies instanceof Map)) throw new TypeError('world must be a world3d');
  assertFinite(dt, 'dt');
  if (dt < 0) throw new RangeError('dt must be >= 0');
  const iterations = Math.max(1, Math.floor(options.solverIterations ?? world.solverIterations));
  const gravity = world.gravity;
  const nowFn = typeof options.now === 'function' ? options.now : null;
  const prof = nowFn ? { broadphase: 0, narrowphase: 0, solver: 0, events: 0, total: 0 } : null;
  const tTotal = nowFn ? nowFn() : 0;

  // Integrate forces -> velocities
  for (const body of world.bodies.values()) {
    if (body.isStatic || body.isKinematic || body.isSleeping) continue;
    body.velocity = vec3Add(body.velocity, vec3Scale(gravity, dt));
    // damping
    const lin = Math.max(0, 1 - body.linearDamping * dt);
    const ang = Math.max(0, 1 - body.angularDamping * dt);
    body.velocity = vec3Scale(body.velocity, lin);
    body.angularVelocity = vec3Scale(body.angularVelocity, ang);
  }

  // Optional constraint hook (e.g. constraints3d.stepConstraints3D). Kept explicit/composable.
  if (typeof options.beforeSolve === 'function') options.beforeSolve(world, dt);

  // Detect gravity change (wake sleeping dynamics so they respond; disable resting fast path this tick).
  const lg = world._lastGravity;
  const gravityChanged = !lg || lg.x !== gravity.x || lg.y !== gravity.y || lg.z !== gravity.z;
  if (gravityChanged) {
    world._lastGravity = { x: gravity.x, y: gravity.y, z: gravity.z };
    for (const body of world.bodies.values()) {
      if (body.isSleeping && !body.isStatic && !body.isKinematic) { body.isSleeping = false; body.sleepTimer = 0; }
    }
  }

  // Broadphase (incremental: static bodies synced at add time; dynamic synced when awake/moved)
  const tBp0 = nowFn ? nowFn() : 0;
  const planes = [];
  for (const body of world.bodies.values()) {
    if (body.shape.kind === 'plane') { planes.push(body); continue; }
    if (!body.isStatic && !body.isSleeping) syncBroadphase(world, body);
    else if (!world.broadphase.entries.has(body.id)) syncBroadphase(world, body);
  }
  const pairs = world._pairScratch || (world._pairScratch = []);
  const pairSeen = world._pairSeen || (world._pairSeen = new Set());
  generatePairs3DInto(world.broadphase, pairs, pairSeen, { includeStaticStatic: false, includeSleepingPairs: false });
  // Add plane-vs-body pairs explicitly.
  for (const plane of planes) {
    for (const body of world.bodies.values()) {
      if (body.id === plane.id) continue;
      if (body.shape.kind === 'plane') continue;
      if (plane.isStatic && body.isStatic) continue;
      if (plane.isSleeping && body.isSleeping) continue;
      const lo = plane.id < body.id ? plane.id : body.id;
      const hi = plane.id < body.id ? body.id : plane.id;
      // Reuse tuple objects from broadphase pool tail to reduce churn.
      const pool = (world.broadphase._pairTuplePool ??= []);
      let tuple = pool[pairs.length];
      if (tuple) { tuple[0] = lo; tuple[1] = hi; } else { tuple = [lo, hi]; pool[pairs.length] = tuple; }
      pairs.push(tuple);
    }
  }
  if (planes.length > 0) pairs.sort((p, q) => (p[0] > q[0] ? 1 : p[0] < q[0] ? -1 : (p[1] > q[1] ? 1 : p[1] < q[1] ? -1 : 0)));
  if (prof) prof.broadphase += nowFn() - tBp0;

  // Narrowphase + build solver contacts
  const tNp0 = nowFn ? nowFn() : 0;
  const manifolds = [];
  const carriedPairs = []; // sleeping-vs-static stable contacts preserved without narrowphase
  // Pre-scan: sleeping dynamics that will be woken by an awake dynamic contact this tick must not be fast-pathed.
  const wokenByContact = new Set();
  for (const [idA, idB] of pairs) {
    const a = world.bodies.get(idA); const b = world.bodies.get(idB);
    if (!a || !b) continue;
    const aDyn = !a.isStatic && !a.isKinematic;
    const bDyn = !b.isStatic && !b.isKinematic;
    if (aDyn && a.isSleeping && bDyn && !b.isSleeping) wokenByContact.add(a.id);
    if (bDyn && b.isSleeping && aDyn && !a.isSleeping) wokenByContact.add(b.id);
  }
  for (const [idA, idB] of pairs) {
    const a = world.bodies.get(idA);
    const b = world.bodies.get(idB);
    if (!a || !b) continue;
    if (a.isStatic && b.isStatic) continue;
    if (a.isSleeping && b.isSleeping) continue;
    // Fast path: sleeping dynamic resting against a static (non-kinematic) body.
    // Skip narrowphase/solver but preserve cached contact + onStay continuity.
    // Do NOT fast-path if the sleeping body will be woken by another contact this tick.
    const aRestingOnStatic = !gravityChanged && a.isSleeping && !a.isKinematic && b.isStatic && !b.isKinematic && !wokenByContact.has(a.id);
    const bRestingOnStatic = !gravityChanged && b.isSleeping && !b.isKinematic && a.isStatic && !a.isKinematic && !wokenByContact.has(b.id);
    if (aRestingOnStatic || bRestingOnStatic) {
      const key = pairKey(a.id, b.id);
      const prevPair = world.prevCollisionPairs.get(key);
      const prevCache = world.contactCache.get(key);
      if (prevPair && prevCache) {
        carriedPairs.push({ key, prevPair, prevCache });
        continue;
      }
      // No prior stable contact: fall through to establish contact normally.
    }
    const m = detectContact(a, b);
    if (!m.touching || m.points.length === 0) continue;
    const key = pairKey(a.id, b.id);
    const prev = world.contactCache.get(key);
    const points = m.points.map((p, i) => {
      const featureId = p.featureId ?? String(i);
      let warm = null;
      if (prev && prev.points) {
        warm = prev.points.find((pp) => pp.featureId === featureId) || null;
        if (!warm) {
          // Nearest-position fallback for stable warm-start when box-box featureIds churn.
          let bestD2 = 0.04 * 0.04; // 4cm
          for (let j = 0; j < prev.points.length; j++) {
            const pp = prev.points[j];
            if (!pp.position) continue;
            const dx = pp.position.x - p.position.x;
            const dy = pp.position.y - p.position.y;
            const dz = pp.position.z - p.position.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < bestD2) { bestD2 = d2; warm = pp; }
          }
        }
        if (!warm) warm = prev.points[i] || null;
      }
      return {
        position: p.position,
        penetration: p.penetration,
        featureId,
        nImpulse: warm ? warm.nImpulse : 0,
        tImpulse1: warm ? warm.tImpulse1 : 0,
        tImpulse2: warm ? warm.tImpulse2 : 0,
      };
    });
    const { t1, t2 } = basisFromNormal(m.normal);
    manifolds.push({ a, b, normal: m.normal, t1, t2, points, key });
  }

  if (prof) prof.narrowphase += nowFn() - tNp0;
  // Wake bodies that have contacts with awake dynamic bodies
  const tSol0 = nowFn ? nowFn() : 0;
  for (const m of manifolds) {
    const aDyn = !m.a.isStatic && !m.a.isKinematic;
    const bDyn = !m.b.isStatic && !m.b.isKinematic;
    if (aDyn && m.a.isSleeping && bDyn && !m.b.isSleeping) wakeBody(m.a);
    if (bDyn && m.b.isSleeping && aDyn && !m.a.isSleeping) wakeBody(m.b);
    // If sleeping body hit by non-sleeping (including static contact after wake?) keep simple: wake both if any is awake dynamic
    if (m.a.isSleeping && !m.b.isStatic && !m.b.isSleeping) wakeBody(m.a);
    if (m.b.isSleeping && !m.a.isStatic && !m.a.isSleeping) wakeBody(m.b);
  }

  // Precompute world inverse inertia once per awake dynamic body for this step.
  const invICache = world._invIScratch || (world._invIScratch = new Map());
  invICache.clear();

  // Precompute per-manifold & per-point invariants once before warm-start & solve.
  for (const m of manifolds) {
    const a = m.a, b = m.b;
    const aAsleep = a.isStatic || a.isSleeping;
    const bAsleep = b.isStatic || b.isSleeping;
    m.skip = aAsleep && bAsleep;
    if (m.skip) continue;
    const invMassSum = a.invMass + b.invMass;
    if (invMassSum <= 0) { m.skip = true; continue; }
    m.invMassSum = invMassSum;
    m.invIA = getWorldInvInertiaCached(invICache, a);
    m.invIB = getWorldInvInertiaCached(invICache, b);
    m.e = (a.restitution < 0.05 && b.restitution < 0.05) ? 0 : Math.min(a.restitution, b.restitution);
    m.mu = Math.sqrt((a.friction || 0) * (b.friction || 0));
    const nx = m.normal.x, ny = m.normal.y, nz = m.normal.z;
    const t1x = m.t1.x, t1y = m.t1.y, t1z = m.t1.z;
    const t2x = m.t2.x, t2y = m.t2.y, t2z = m.t2.z;
    for (const p of m.points) {
      const rAx = p.position.x - a.position.x;
      const rAy = p.position.y - a.position.y;
      const rAz = p.position.z - a.position.z;
      const rBx = p.position.x - b.position.x;
      const rBy = p.position.y - b.position.y;
      const rBz = p.position.z - b.position.z;
      p.rAx = rAx; p.rAy = rAy; p.rAz = rAz;
      p.rBx = rBx; p.rBy = rBy; p.rBz = rBz;
      p.kN = effectiveMassScalar(invMassSum, m.invIA, rAx, rAy, rAz, m.invIB, rBx, rBy, rBz, nx, ny, nz);
      p.kT1 = effectiveMassScalar(invMassSum, m.invIA, rAx, rAy, rAz, m.invIB, rBx, rBy, rBz, t1x, t1y, t1z);
      p.kT2 = effectiveMassScalar(invMassSum, m.invIA, rAx, rAy, rAz, m.invIB, rBx, rBy, rBz, t2x, t2y, t2z);
    }
  }

  // Warm start
  for (const m of manifolds) {
    if (m.skip) continue;
    const a = m.a, b = m.b;
    const aAsleep = a.isStatic || a.isSleeping;
    const bAsleep = b.isStatic || b.isSleeping;
    const nx = m.normal.x, ny = m.normal.y, nz = m.normal.z;
    const t1x = m.t1.x, t1y = m.t1.y, t1z = m.t1.z;
    const t2x = m.t2.x, t2y = m.t2.y, t2z = m.t2.z;
    for (const p of m.points) {
      if (p.nImpulse === 0 && p.tImpulse1 === 0 && p.tImpulse2 === 0) continue;
      const ix = nx * p.nImpulse + t1x * p.tImpulse1 + t2x * p.tImpulse2;
      const iy = ny * p.nImpulse + t1y * p.tImpulse1 + t2y * p.tImpulse2;
      const iz = nz * p.nImpulse + t1z * p.tImpulse1 + t2z * p.tImpulse2;
      if (!aAsleep) applyImpulseInPlace(a, m.invIA, -ix, -iy, -iz, p.rAx, p.rAy, p.rAz);
      if (!bAsleep) applyImpulseInPlace(b, m.invIB, ix, iy, iz, p.rBx, p.rBy, p.rBz);
    }
  }

  // Solve (zero-allocation scalar inner loop)
  for (let iter = 0; iter < iterations; iter++) {
    for (const m of manifolds) {
      if (m.skip) continue;
      const a = m.a, b = m.b;
      const invIA = m.invIA, invIB = m.invIB;
      const e = m.e, mu = m.mu;
      const nx = m.normal.x, ny = m.normal.y, nz = m.normal.z;
      const t1x = m.t1.x, t1y = m.t1.y, t1z = m.t1.z;
      const t2x = m.t2.x, t2y = m.t2.y, t2z = m.t2.z;
      const av = a.velocity, aw = a.angularVelocity;
      const bv = b.velocity, bw = b.angularVelocity;

      for (const p of m.points) {
        const rAx = p.rAx, rAy = p.rAy, rAz = p.rAz;
        const rBx = p.rBx, rBy = p.rBy, rBz = p.rBz;
        const rvx = (bv.x + (bw.y * rBz - bw.z * rBy)) - (av.x + (aw.y * rAz - aw.z * rAy));
        const rvy = (bv.y + (bw.z * rBx - bw.x * rBz)) - (av.y + (aw.z * rAx - aw.x * rAz));
        const rvz = (bv.z + (bw.x * rBy - bw.y * rBx)) - (av.z + (aw.x * rAy - aw.y * rAx));
        const vn = rvx * nx + rvy * ny + rvz * nz;

        // Normal impulse
        let jn = 0;
        if (p.kN > EPSILON) {
          const restitution = (-vn > RESTITUTION_THRESHOLD) ? e * -vn : 0;
          jn = -(vn - restitution) / p.kN;
        }
        const oldN = p.nImpulse;
        const newN = oldN + jn > 0 ? oldN + jn : 0;
        p.nImpulse = newN;
        jn = newN - oldN;
        if (jn !== 0) {
          const ix = nx * jn, iy = ny * jn, iz = nz * jn;
          applyImpulseInPlace(a, invIA, -ix, -iy, -iz, rAx, rAy, rAz);
          applyImpulseInPlace(b, invIB, ix, iy, iz, rBx, rBy, rBz);
        }

        const maxF = mu * p.nImpulse;

        // Tangent impulse axis 1
        if (p.kT1 > EPSILON) {
          const rvx2 = (bv.x + (bw.y * rBz - bw.z * rBy)) - (av.x + (aw.y * rAz - aw.z * rAy));
          const rvy2 = (bv.y + (bw.z * rBx - bw.x * rBz)) - (av.y + (aw.z * rAx - aw.x * rAz));
          const rvz2 = (bv.z + (bw.x * rBy - bw.y * rBx)) - (av.z + (aw.x * rAy - aw.y * rAx));
          const vt1 = rvx2 * t1x + rvy2 * t1y + rvz2 * t1z;
          const oldT1 = p.tImpulse1;
          let cand1 = oldT1 - vt1 / p.kT1;
          if (cand1 < -maxF) cand1 = -maxF;
          else if (cand1 > maxF) cand1 = maxF;
          p.tImpulse1 = cand1;
          const jt1 = cand1 - oldT1;
          if (jt1 !== 0) {
            const ix = t1x * jt1, iy = t1y * jt1, iz = t1z * jt1;
            applyImpulseInPlace(a, invIA, -ix, -iy, -iz, rAx, rAy, rAz);
            applyImpulseInPlace(b, invIB, ix, iy, iz, rBx, rBy, rBz);
          }
        }

        // Tangent impulse axis 2
        if (p.kT2 > EPSILON) {
          const rvx3 = (bv.x + (bw.y * rBz - bw.z * rBy)) - (av.x + (aw.y * rAz - aw.z * rAy));
          const rvy3 = (bv.y + (bw.z * rBx - bw.x * rBz)) - (av.y + (aw.z * rAx - aw.x * rAz));
          const rvz3 = (bv.z + (bw.x * rBy - bw.y * rBx)) - (av.z + (aw.x * rAy - aw.y * rAx));
          const vt2 = rvx3 * t2x + rvy3 * t2y + rvz3 * t2z;
          const oldT2 = p.tImpulse2;
          let cand2 = oldT2 - vt2 / p.kT2;
          if (cand2 < -maxF) cand2 = -maxF;
          else if (cand2 > maxF) cand2 = maxF;
          p.tImpulse2 = cand2;
          const jt2 = cand2 - oldT2;
          if (jt2 !== 0) {
            const ix = t2x * jt2, iy = t2y * jt2, iz = t2z * jt2;
            applyImpulseInPlace(a, invIA, -ix, -iy, -iz, rAx, rAy, rAz);
            applyImpulseInPlace(b, invIB, ix, iy, iz, rBx, rBy, rBz);
          }
        }
      }
    }
  }

  // Positional correction (Baumgarte-style split)
  for (const m of manifolds) {
    const a = m.a, b = m.b;
    const invMassSum = a.invMass + b.invMass;
    if (invMassSum <= 0) continue;
    for (const p of m.points) {
      const pen = p.penetration - PEN_SLOP;
      if (pen <= 0) continue;
      const corrMag = Math.min(MAX_CORRECTION, pen * BAUMGARTE) / invMassSum;
      const corr = vec3Scale(m.normal, corrMag);
      if (!a.isStatic && !a.isKinematic && !a.isSleeping) a.position = vec3Sub(a.position, vec3Scale(corr, a.invMass));
      if (!b.isStatic && !b.isKinematic && !b.isSleeping) b.position = vec3Add(b.position, vec3Scale(corr, b.invMass));
    }
  }

  // Integrate positions and rotations
  for (const body of world.bodies.values()) {
    if (body.isStatic || body.isSleeping) continue;
    if (body.isKinematic) {
      body.position = vec3Add(body.position, vec3Scale(body.velocity, dt));
      // skip angular integration for simplicity
      syncBroadphase(world, body);
      continue;
    }
    let ccdHit = false;
    if (body.ccd && body.shape.kind === 'sphere') {
      let remaining = dt;
      let didSweep = false;
      for (let sweep = 0; sweep < 3 && remaining > 1e-9; sweep++) {
        const hitT = applyCCD3DSweep(world, body, remaining);
        if (hitT == null) {
          if (sweep === 0) { didSweep = false; break; } // no hit at all -> normal integration
          body.position = vec3Add(body.position, vec3Scale(body.velocity, remaining));
          remaining = 0;
          didSweep = true;
          break;
        }
        didSweep = true;
        remaining = remaining * (1 - Math.max(0, Math.min(1, hitT)));
        if (vec3LenSq(body.velocity) <= 1e-12) { remaining = 0; break; }
      }
      if (didSweep && remaining > 1e-9) {
        // Sweeps exhausted; advance remaining without further CCD to avoid infinite loop.
        body.position = vec3Add(body.position, vec3Scale(body.velocity, remaining));
      }
      ccdHit = didSweep;
    }
    if (!ccdHit) {
      body.position = vec3Add(body.position, vec3Scale(body.velocity, dt));
    }
    // integrate rotation: q += 0.5 * w_quat * q * dt
    const w = body.angularVelocity;
    const wq = { x: w.x * 0.5 * dt, y: w.y * 0.5 * dt, z: w.z * 0.5 * dt, w: 0 };
    const q = body.rotation;
    const dq = {
      x: wq.w*q.x + wq.x*q.w + wq.y*q.z - wq.z*q.y,
      y: wq.w*q.y - wq.x*q.z + wq.y*q.w + wq.z*q.x,
      z: wq.w*q.z + wq.x*q.y - wq.y*q.x + wq.z*q.w,
      w: wq.w*q.w - wq.x*q.x - wq.y*q.y - wq.z*q.z,
    };
    body.rotation = quatNormalize({ x: q.x + dq.x, y: q.y + dq.y, z: q.z + dq.z, w: q.w + dq.w });

    // Update sleep timers; actual sleeping is committed per contact island below
    // so stacked boxes do not play round-robin wake-tag when one finishes first.
    const speedSq = vec3LenSq(body.velocity) + vec3LenSq(body.angularVelocity) * 0.01;
    if (speedSq < world.sleepSpeed * world.sleepSpeed) {
      body.sleepTimer += dt;
    } else {
      body.sleepTimer = 0;
      body.isSleeping = false;
    }
    syncBroadphase(world, body);
  }

  // Contact-island sleep: connected awake dynamic bodies sleep together once
  // every body in their manifold component satisfies sleepTimer >= sleepTime.
  {
    const sleepTime = world.sleepTime;
    const adj = new Map();
    for (const m of manifolds) {
      const aDyn = !m.a.isStatic && !m.a.isKinematic && !m.a.isSleeping;
      const bDyn = !m.b.isStatic && !m.b.isKinematic && !m.b.isSleeping;
      if (!aDyn || !bDyn) continue;
      let la = adj.get(m.a.id); if (!la) { la = []; adj.set(m.a.id, la); }
      let lb = adj.get(m.b.id); if (!lb) { lb = []; adj.set(m.b.id, lb); }
      la.push(m.b);
      lb.push(m.a);
    }
    const visited = new Set();
    for (const body of world.bodies.values()) {
      if (body.isStatic || body.isKinematic || body.isSleeping || visited.has(body.id)) continue;
      if (body.sleepTimer < sleepTime) continue;
      const component = [body];
      visited.add(body.id);
      let allReady = true;
      for (let i = 0; i < component.length; i++) {
        const cur = component[i];
        if (cur.sleepTimer < sleepTime) allReady = false;
        const neighbors = adj.get(cur.id);
        if (!neighbors) continue;
        for (let j = 0; j < neighbors.length; j++) {
          const nb = neighbors[j];
          if (visited.has(nb.id)) continue;
          visited.add(nb.id);
          component.push(nb);
        }
      }
      if (allReady) {
        for (let i = 0; i < component.length; i++) {
          const b = component[i];
          b.isSleeping = true;
          b.velocity.x = 0; b.velocity.y = 0; b.velocity.z = 0;
          b.angularVelocity.x = 0; b.angularVelocity.y = 0; b.angularVelocity.z = 0;
          syncBroadphase(world, b);
        }
      }
    }
  }

  if (prof) prof.solver += nowFn() - tSol0;

  // Optional post-solve constraint pass (e.g. limit projection after contact impulses).
  if (typeof options.afterSolve === 'function') {
    options.afterSolve(world, dt);
    for (const body of world.bodies.values()) {
      if (body.shape.kind === 'plane') continue;
      if (!body.isStatic && !body.isSleeping) syncBroadphase(world, body);
    }
  }

  // Save cache
  const tEv0 = nowFn ? nowFn() : 0;
  const nextCache = world._contactCacheNext || (world._contactCacheNext = new Map());
  nextCache.clear();
  const nextPairs = world._prevCollisionPairsScratch || (world._prevCollisionPairsScratch = new Map());
  nextPairs.clear();
  for (const m of manifolds) {
    nextCache.set(m.key, { points: m.points.map((p) => ({ featureId: p.featureId, nImpulse: p.nImpulse, tImpulse1: p.tImpulse1, tImpulse2: p.tImpulse2, position: { x: p.position.x, y: p.position.y, z: p.position.z } })) });
    // compute impact speed (max closing speed along normal)
    let impactSpeed = 0;
    for (const p of m.points) {
      const rA = vec3Sub(p.position, m.a.position);
      const rB = vec3Sub(p.position, m.b.position);
      const vA = vec3Add(m.a.velocity, vec3Cross(m.a.angularVelocity, rA));
      const vB = vec3Add(m.b.velocity, vec3Cross(m.b.angularVelocity, rB));
      const vn = vec3Dot(vec3Sub(vB, vA), m.normal); // positive = separating
      const closing = -vn;
      if (closing > impactSpeed) impactSpeed = closing;
    }
    const prev = world.prevCollisionPairs.get(m.key);
    const peak = prev ? Math.max(prev.impactSpeed || 0, impactSpeed) : impactSpeed;
    nextPairs.set(m.key, { bodyA: m.a.id, bodyB: m.b.id, impactSpeed: peak });
  }
  // Preserve stable sleeping-vs-static contacts (no narrowphase/solver work this tick).
  for (const c of carriedPairs) {
    nextCache.set(c.key, c.prevCache);
    nextPairs.set(c.key, c.prevPair);
  }
  const onEnter = [];
  const onStay = [];
  const onExit = [];
  for (const [key, info] of nextPairs.entries()) {
    if (world.prevCollisionPairs.has(key)) onStay.push({ key, bodyA: info.bodyA, bodyB: info.bodyB, impactSpeed: info.impactSpeed });
    else onEnter.push({ key, bodyA: info.bodyA, bodyB: info.bodyB, impactSpeed: info.impactSpeed });
  }
  for (const [key, info] of world.prevCollisionPairs.entries()) {
    if (!nextPairs.has(key)) onExit.push({ key, bodyA: info.bodyA, bodyB: info.bodyB, impactSpeed: info.impactSpeed });
  }
  // Swap maps to avoid per-step allocations while keeping returned/stored objects stable.
  world._prevCollisionPairsScratch = world.prevCollisionPairs;
  world.prevCollisionPairs = nextPairs;
  world.lastEvents = { onEnter, onStay, onExit };
  world._contactCacheNext = world.contactCache;
  world.contactCache = nextCache;
  world.time += dt;
  if (prof) { prof.events += nowFn() - tEv0; prof.total += nowFn() - tTotal; }
  return { dt, time: world.time, bodies: world.bodies.size, contacts: manifolds.length, events: world.lastEvents, profile: prof };
}
