/**
 * Composable 3D constraints/joints for the rigidbody3d world.
 * Pure, zero-dependency, no DOM.
 *
 * Designed to be called explicitly (NOT entangled in the contact solver loop):
 *   import { stepConstraints3D } from './constraints3d.js';
 *   stepWorld3D(world, dt, { beforeSolve: (w, dt) => stepConstraints3D(w, dt) });
 * or call stepConstraints3D(world, dt) before/around your own integration.
 */
import { assertFinite, clamp, EPSILON } from './math.js';
import {
  vec3Add, vec3Sub, vec3Scale, vec3Dot, vec3Cross, vec3LenSq, vec3Len,
  vec3Normalize, quatRotateVec3, mat3FromQuat, mat3Transpose,
} from './math3d.js';

function finiteVec3(v, label) {
  if (!v || typeof v !== 'object') throw new TypeError(`${label} must be an object`);
  return { x: assertFinite(v.x, `${label}.x`), y: assertFinite(v.y, `${label}.y`), z: assertFinite(v.z, `${label}.z`) };
}
function cloneV(v) { return { x: v.x, y: v.y, z: v.z }; }
function safeId(id, label) {
  if (typeof id !== 'string' && typeof id !== 'number') throw new TypeError(`${label} must be string or number`);
  return id;
}
function ensureConstraintsMap(world) {
  if (!world.constraints || !(world.constraints instanceof Map)) world.constraints = new Map();
  return world.constraints;
}
function getBody(world, id) {
  if (id == null) return null;
  return world.bodies.get(id) ?? null;
}
function wake(body) {
  if (!body || body.isStatic || body.isKinematic) return;
  if (body.isSleeping) { body.isSleeping = false; body.sleepTimer = 0; body.sleepMotion = 0; }
}
function wakePair(a, b) { wake(a); wake(b); }

function invMass(b) { return (b && !b.isStatic && !b.isKinematic && !b.isSleeping) ? (b.invMass || 0) : 0; }
function invIWorld(body) {
  if (!body || body.invMass <= 0 || body.isStatic || body.isKinematic || body.isSleeping) return null;
  const R = mat3FromQuat(body.rotation);
  const I = body.invInertiaLocal;
  const Rt = mat3Transpose(R);
  // RI = R * I
  const RI00 = R.m00*I.m00 + R.m01*I.m10 + R.m02*I.m20;
  const RI01 = R.m00*I.m01 + R.m01*I.m11 + R.m02*I.m21;
  const RI02 = R.m00*I.m02 + R.m01*I.m12 + R.m02*I.m22;
  const RI10 = R.m10*I.m00 + R.m11*I.m10 + R.m12*I.m20;
  const RI11 = R.m10*I.m01 + R.m11*I.m11 + R.m12*I.m21;
  const RI12 = R.m10*I.m02 + R.m11*I.m12 + R.m12*I.m22;
  const RI20 = R.m20*I.m00 + R.m21*I.m10 + R.m22*I.m20;
  const RI21 = R.m20*I.m01 + R.m21*I.m11 + R.m22*I.m21;
  const RI22 = R.m20*I.m02 + R.m21*I.m12 + R.m22*I.m22;
  return {
    m00: RI00*Rt.m00 + RI01*Rt.m10 + RI02*Rt.m20,
    m01: RI00*Rt.m01 + RI01*Rt.m11 + RI02*Rt.m21,
    m02: RI00*Rt.m02 + RI01*Rt.m12 + RI02*Rt.m22,
    m10: RI10*Rt.m00 + RI11*Rt.m10 + RI12*Rt.m20,
    m11: RI10*Rt.m01 + RI11*Rt.m11 + RI12*Rt.m21,
    m12: RI10*Rt.m02 + RI11*Rt.m12 + RI12*Rt.m22,
    m20: RI20*Rt.m00 + RI21*Rt.m10 + RI22*Rt.m20,
    m21: RI20*Rt.m01 + RI21*Rt.m11 + RI22*Rt.m21,
    m22: RI20*Rt.m02 + RI21*Rt.m12 + RI22*Rt.m22,
  };
}
function applyInvI(invI, v) {
  if (!invI) return { x: 0, y: 0, z: 0 };
  return { x: invI.m00*v.x + invI.m01*v.y + invI.m02*v.z, y: invI.m10*v.x + invI.m11*v.y + invI.m12*v.z, z: invI.m20*v.x + invI.m21*v.y + invI.m22*v.z };
}
function applyImpulse(body, impulse, r) {
  const im = invMass(body);
  if (im <= 0) return;
  body.velocity = vec3Add(body.velocity, vec3Scale(impulse, im));
  const iw = invIWorld(body);
  body.angularVelocity = vec3Add(body.angularVelocity, applyInvI(iw, vec3Cross(r, impulse)));
}
function applyAngularImpulse(body, angularImpulse) {
  const im = invMass(body);
  if (im <= 0) return;
  const iw = invIWorld(body);
  body.angularVelocity = vec3Add(body.angularVelocity, applyInvI(iw, angularImpulse));
}
function worldAnchor(body, local) {
  if (!body) return cloneV(local);
  return vec3Add(body.position, quatRotateVec3(body.rotation, local));
}
function worldDir(body, localDir) {
  if (!body) return vec3Normalize(localDir, { x: 0, y: 1, z: 0 });
  return vec3Normalize(quatRotateVec3(body.rotation, localDir), { x: 0, y: 1, z: 0 });
}
function pointVelocity(body, r) {
  if (!body || body.isStatic || body.isKinematic || body.isSleeping) return { x: 0, y: 0, z: 0 };
  return vec3Add(body.velocity, vec3Cross(body.angularVelocity, r));
}
function effectiveMass(a, b, rA, rB, dir) {
  const imA = invMass(a), imB = invMass(b);
  const iA = invIWorld(a), iB = invIWorld(b);
  const rnA = vec3Cross(rA, dir);
  const rnB = vec3Cross(rB, dir);
  return imA + imB
    + vec3Dot(dir, vec3Cross(applyInvI(iA, rnA), rA))
    + vec3Dot(dir, vec3Cross(applyInvI(iB, rnB), rB));
}

function basisFromAxis(n) {
  let t1;
  if (Math.abs(n.y) > 0.9) t1 = vec3Normalize(vec3Cross(n, { x: 1, y: 0, z: 0 }), { x: 0, y: 0, z: 1 });
  else t1 = vec3Normalize(vec3Cross(n, { x: 0, y: 1, z: 0 }), { x: 1, y: 0, z: 0 });
  const t2 = vec3Cross(n, t1);
  return { t1, t2 };
}

// ---------- Factories ----------
export function createDistanceConstraint(spec = {}) {
  const restLength = assertFinite(spec.restLength ?? 0, 'restLength');
  if (restLength < 0) throw new RangeError('restLength must be >= 0');
  return {
    id: safeId(spec.id, 'id'),
    type: 'distance',
    bodyA: spec.bodyA ?? null,
    bodyB: spec.bodyB ?? null,
    localAnchorA: finiteVec3(spec.localAnchorA ?? { x: 0, y: 0, z: 0 }, 'localAnchorA'),
    localAnchorB: finiteVec3(spec.localAnchorB ?? { x: 0, y: 0, z: 0 }, 'localAnchorB'),
    restLength,
    rope: !!spec.rope,
    enabled: spec.enabled !== false,
  };
}

export function createBallSocketConstraint(spec = {}) {
  return {
    id: safeId(spec.id, 'id'),
    type: 'ball_socket',
    bodyA: spec.bodyA ?? null,
    bodyB: spec.bodyB ?? null,
    localAnchorA: finiteVec3(spec.localAnchorA ?? { x: 0, y: 0, z: 0 }, 'localAnchorA'),
    localAnchorB: finiteVec3(spec.localAnchorB ?? { x: 0, y: 0, z: 0 }, 'localAnchorB'),
    enabled: spec.enabled !== false,
  };
}

export function createHingeConstraint(spec = {}) {
  return {
    id: safeId(spec.id, 'id'),
    type: 'hinge',
    bodyA: spec.bodyA ?? null,
    bodyB: spec.bodyB ?? null,
    localAnchorA: finiteVec3(spec.localAnchorA ?? { x: 0, y: 0, z: 0 }, 'localAnchorA'),
    localAnchorB: finiteVec3(spec.localAnchorB ?? { x: 0, y: 0, z: 0 }, 'localAnchorB'),
    localAxisA: vec3Normalize(finiteVec3(spec.localAxisA ?? { x: 0, y: 1, z: 0 }, 'localAxisA'), { x: 0, y: 1, z: 0 }),
    localAxisB: vec3Normalize(finiteVec3(spec.localAxisB ?? spec.localAxisA ?? { x: 0, y: 1, z: 0 }, 'localAxisB'), { x: 0, y: 1, z: 0 }),
    // reference axes in local space for measuring angle around hinge axis (optional)
    localRefA: spec.localRefA ? vec3Normalize(finiteVec3(spec.localRefA, 'localRefA'), { x: 1, y: 0, z: 0 }) : null,
    localRefB: spec.localRefB ? vec3Normalize(finiteVec3(spec.localRefB, 'localRefB'), { x: 1, y: 0, z: 0 }) : null,
    minAngle: spec.minAngle == null ? null : assertFinite(spec.minAngle, 'minAngle'),
    maxAngle: spec.maxAngle == null ? null : assertFinite(spec.maxAngle, 'maxAngle'),
    motorTargetSpeed: assertFinite(spec.motorTargetSpeed ?? 0, 'motorTargetSpeed'),
    motorMaxTorque: Math.max(0, assertFinite(spec.motorMaxTorque ?? 0, 'motorMaxTorque')),
    enabled: spec.enabled !== false,
  };
}

export function createSpringDamper(spec = {}) {
  const restLength = assertFinite(spec.restLength ?? 0, 'restLength');
  if (restLength < 0) throw new RangeError('restLength must be >= 0');
  return {
    id: safeId(spec.id, 'id'),
    type: 'spring_damper',
    bodyA: spec.bodyA ?? null,
    bodyB: spec.bodyB ?? null,
    localAnchorA: finiteVec3(spec.localAnchorA ?? { x: 0, y: 0, z: 0 }, 'localAnchorA'),
    localAnchorB: finiteVec3(spec.localAnchorB ?? { x: 0, y: 0, z: 0 }, 'localAnchorB'),
    restLength,
    stiffness: assertFinite(spec.stiffness ?? 0, 'stiffness'),
    damping: Math.max(0, assertFinite(spec.damping ?? 0, 'damping')),
    enabled: spec.enabled !== false,
  };
}

export function addConstraint3D(world, constraint) {
  if (!constraint || typeof constraint !== 'object') throw new TypeError('constraint must be object');
  const id = safeId(constraint.id, 'constraint.id');
  const type = constraint.type;
  if (!['distance','ball_socket','hinge','spring_damper'].includes(type)) throw new TypeError(`unsupported constraint type "${type}"`);
  const map = ensureConstraintsMap(world);
  if (map.has(id)) throw new Error(`duplicate constraint id "${String(id)}"`);
  // clone/store
  const c = { ...constraint, id, enabled: constraint.enabled !== false };
  if (c.localAnchorA) c.localAnchorA = cloneV(c.localAnchorA);
  if (c.localAnchorB) c.localAnchorB = cloneV(c.localAnchorB);
  if (c.localAxisA) c.localAxisA = cloneV(c.localAxisA);
  if (c.localAxisB) c.localAxisB = cloneV(c.localAxisB);
  if (c.localRefA) c.localRefA = cloneV(c.localRefA);
  if (c.localRefB) c.localRefB = cloneV(c.localRefB);
  map.set(id, c);
  return c;
}
export function removeConstraint3D(world, id) { return ensureConstraintsMap(world).delete(id); }
export function getConstraint3D(world, id) { return ensureConstraintsMap(world).get(id) ?? null; }
export function clearConstraints3D(world) { ensureConstraintsMap(world).clear(); }

function solveDistance(c, a, b, dt, biasFactor) {
  const pA = worldAnchor(a, c.localAnchorA);
  const pB = worldAnchor(b, c.localAnchorB);
  const delta = vec3Sub(pB, pA);
  const dist = vec3Len(delta);
  const err = dist - c.restLength;
  if (c.rope && err <= 0) return; // slack
  if (Math.abs(err) <= 1e-6 && !c.rope) return;
  const dir = dist > 1e-8 ? vec3Scale(delta, 1 / dist) : { x: 0, y: 1, z: 0 };
  const rA = a ? vec3Sub(pA, a.position) : { x: 0, y: 0, z: 0 };
  const rB = b ? vec3Sub(pB, b.position) : { x: 0, y: 0, z: 0 };
  const k = effectiveMass(a, b, rA, rB, dir);
  if (k <= EPSILON) return;
  const rel = vec3Dot(vec3Sub(pointVelocity(b, rB), pointVelocity(a, rA)), dir);
  // For rope, only pull when stretched (err > 0). For rod, correct both ways.
  let bias = 0;
  if (dt > 1e-9) bias = (biasFactor * err) / dt;
  let j = -(rel + bias) / k;
  if (c.rope) {
    // rope can only pull (impulse positive in dir pushes B away from A? Wait: impulse applied as -j to A and +j to B along dir (A->B).
    // Positive j means push B further in +dir and pull A in -dir => increases separation.
    // We want to reduce separation when stretched (err>0), so we want negative j.
    // Clamp so j <= 0 (pull only).
    if (j > 0) j = 0;
  }
  const impulse = vec3Scale(dir, j);
  applyImpulse(a, vec3Scale(impulse, -1), rA);
  applyImpulse(b, impulse, rB);
}

function solveBallSocket(c, a, b, dt, biasFactor) {
  const pA = worldAnchor(a, c.localAnchorA);
  const pB = worldAnchor(b, c.localAnchorB);
  const errVec = vec3Sub(pB, pA); // want 0
  const errLen = vec3Len(errVec);
  if (errLen <= 1e-8) {
    // still damp relative velocity at anchor
  }
  const rA = a ? vec3Sub(pA, a.position) : { x: 0, y: 0, z: 0 };
  const rB = b ? vec3Sub(pB, b.position) : { x: 0, y: 0, z: 0 };
  // Solve along 3 world axes for stability (or along error direction + 2 orthogonal). Use world axes.
  const axes = [{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}];
  for (const dir of axes) {
    const k = effectiveMass(a, b, rA, rB, dir);
    if (k <= EPSILON) continue;
    const rel = vec3Dot(vec3Sub(pointVelocity(b, rB), pointVelocity(a, rA)), dir);
    const errComp = vec3Dot(errVec, dir);
    let bias = 0;
    if (dt > 1e-9) bias = (biasFactor * errComp) / dt;
    const j = -(rel + bias) / k;
    const impulse = vec3Scale(dir, j);
    applyImpulse(a, vec3Scale(impulse, -1), rA);
    applyImpulse(b, impulse, rB);
  }
}

function angularEffectiveMass(a, b, axis) {
  const iA = invIWorld(a);
  const iB = invIWorld(b);
  const kA = iA ? vec3Dot(axis, applyInvI(iA, axis)) : 0;
  const kB = iB ? vec3Dot(axis, applyInvI(iB, axis)) : 0;
  return kA + kB;
}

function solveHinge(c, a, b, dt, biasFactor) {
  // 1) point-to-point
  solveBallSocket(c, a, b, dt, biasFactor);

  // 2) angular alignment: axisA and axisB should be parallel
  const axisA = worldDir(a, c.localAxisA);
  const axisB = worldDir(b, c.localAxisB);
  // error axis is cross(axisB, axisA) (torque to align B to A)
  const errAxis = vec3Cross(axisB, axisA);
  const errLen = vec3Len(errAxis);
  if (errLen > 1e-6) {
    const dir = vec3Scale(errAxis, 1 / errLen);
    const k = angularEffectiveMass(a, b, dir);
    if (k > EPSILON) {
      const relW = vec3Dot(vec3Sub(b ? b.angularVelocity : {x:0,y:0,z:0}, a ? a.angularVelocity : {x:0,y:0,z:0}), dir);
      const bias = dt > 1e-9 ? (biasFactor * errLen) / dt : 0;
      const j = -(relW + bias) / k;
      const impulse = vec3Scale(dir, j);
      applyAngularImpulse(a, vec3Scale(impulse, -1));
      applyAngularImpulse(b, impulse);
    }
  } else {
    // When nearly parallel, damp perpendicular relative angular velocity.
    // pick two perpendicular axes to hinge axis
    const basis = basisFromAxis(axisA);
    for (const dir of [basis.t1, basis.t2]) {
      const k = angularEffectiveMass(a, b, dir);
      if (k <= EPSILON) continue;
      const relW = vec3Dot(vec3Sub(b ? b.angularVelocity : {x:0,y:0,z:0}, a ? a.angularVelocity : {x:0,y:0,z:0}), dir);
      const j = -relW / k;
      const impulse = vec3Scale(dir, j);
      applyAngularImpulse(a, vec3Scale(impulse, -1));
      applyAngularImpulse(b, impulse);
    }
  }

  // 3) motor / limits around hinge axis
  const hingeAxis = axisA; // use A's axis as hinge axis
  const relAngVel = vec3Dot(vec3Sub(b ? b.angularVelocity : {x:0,y:0,z:0}, a ? a.angularVelocity : {x:0,y:0,z:0}), hingeAxis);

  // measure angle for limits
  let angle = 0;
  let hasLimits = (c.minAngle != null || c.maxAngle != null);
  if (hasLimits || c.motorMaxTorque > 0) {
    const refA = c.localRefA ? worldDir(a, c.localRefA) : basisFromAxis(hingeAxis).t1;
    const refB = c.localRefB ? worldDir(b, c.localRefB) : refA;
    const proj = (v) => {
      const d = vec3Dot(v, hingeAxis);
      return vec3Normalize(vec3Sub(v, vec3Scale(hingeAxis, d)), refA);
    };
    const pA = proj(refA);
    const pB = proj(refB);
    const sin = vec3Dot(hingeAxis, vec3Cross(pA, pB));
    const cos = vec3Dot(pA, pB);
    angle = Math.atan2(sin, cos);
  }

  let limitErr = 0;
  const limitSlop = 0.01;
  const atLower = (c.minAngle != null && angle <= c.minAngle + limitSlop);
  const atUpper = (c.maxAngle != null && angle >= c.maxAngle - limitSlop);
  if (c.minAngle != null && angle < c.minAngle) { limitErr = angle - c.minAngle; }
  if (c.maxAngle != null && angle > c.maxAngle) { limitErr = angle - c.maxAngle; }

  // motor (skip if driving into an active/near limit)
  if (c.motorMaxTorque > 0 && dt > 1e-9) {
    const wantsPositive = c.motorTargetSpeed > relAngVel + 1e-6;
    const wantsNegative = c.motorTargetSpeed < relAngVel - 1e-6;
    const blocked = (atUpper && wantsPositive) || (atLower && wantsNegative);
    if (!blocked) {
      const k = angularEffectiveMass(a, b, hingeAxis);
      if (k > EPSILON) {
        let j = -(relAngVel - c.motorTargetSpeed) / k;
        const maxJ = c.motorMaxTorque * dt;
        j = clamp(j, -maxJ, maxJ);
        const impulse = vec3Scale(hingeAxis, j);
        applyAngularImpulse(a, vec3Scale(impulse, -1));
        applyAngularImpulse(b, impulse);
      }
    }
  }

  // limits (one-sided positional correction + velocity stop at/near limit)
  if (atLower || atUpper) {
    const k = angularEffectiveMass(a, b, hingeAxis);
    if (k > EPSILON) {
      const relW2 = vec3Dot(vec3Sub(b ? b.angularVelocity : {x:0,y:0,z:0}, a ? a.angularVelocity : {x:0,y:0,z:0}), hingeAxis);
      let bias = 0;
      if (limitErr !== 0 && dt > 1e-9) {
        const maxBias = 2.0; // rad/s equivalent
        bias = clamp((biasFactor * limitErr) / dt, -maxBias, maxBias);
      }
      let j = -(relW2 + bias) / k;
      // one-sided: when near upper limit, do not allow positive impulse; near lower, do not allow negative.
      if (atUpper) j = Math.min(0, j);
      if (atLower) j = Math.max(0, j);
      // If within slop but not violated, only damp velocity into the limit (no bias).
      if (limitErr === 0) {
        // only stop motion toward limit
        if (atUpper && relW2 > 0) j = Math.min(j, -relW2 / k);
        else if (atLower && relW2 < 0) j = Math.max(j, -relW2 / k);
        else j = 0;
      }
      const maxJ = 5.0;
      j = clamp(j, -maxJ, maxJ);
      if (j !== 0) {
        const impulse = vec3Scale(hingeAxis, j);
        applyAngularImpulse(a, vec3Scale(impulse, -1));
        applyAngularImpulse(b, impulse);
      }
    }
  }
}

function applySpringDamper(c, a, b, dt) {
  if (dt <= 1e-9) return;
  const pA = worldAnchor(a, c.localAnchorA);
  const pB = worldAnchor(b, c.localAnchorB);
  const delta = vec3Sub(pB, pA);
  const dist = vec3Len(delta);
  const dir = dist > 1e-8 ? vec3Scale(delta, 1 / dist) : { x: 0, y: 1, z: 0 };
  const rA = a ? vec3Sub(pA, a.position) : { x: 0, y: 0, z: 0 };
  const rB = b ? vec3Sub(pB, b.position) : { x: 0, y: 0, z: 0 };
  const relVel = vec3Dot(vec3Sub(pointVelocity(b, rB), pointVelocity(a, rA)), dir);
  const stretch = dist - c.restLength;
  const forceMag = -(c.stiffness * stretch) - (c.damping * relVel);
  // Convert to impulse and apply along dir. Positive forceMag means push apart.
  const impulseMag = forceMag * dt;
  // Clamp to avoid explosions in degenerate cases
  const maxImpulse = 1000 * dt;
  const j = clamp(impulseMag, -maxImpulse, maxImpulse);
  const impulse = vec3Scale(dir, j);
  // wake connected bodies if spring will move them
  if (Math.abs(j) > 1e-6) wakePair(a, b);
  applyImpulse(a, vec3Scale(impulse, -1), rA);
  applyImpulse(b, impulse, rB);
}

/**
 * Solve all enabled constraints on a world.
 * Call before stepWorld3D() or via stepWorld3D(..., { beforeSolve: stepConstraints3D }).
 */
export function stepConstraints3D(world, dt, options = {}) {
  if (!world || !(world.bodies instanceof Map)) throw new TypeError('world must be a world3d');
  assertFinite(dt, 'dt');
  if (dt < 0) throw new RangeError('dt must be >= 0');
  const map = world.constraints;
  if (!map || map.size === 0) return { constraints: 0 };
  const iterations = Math.max(1, Math.floor(options.iterations ?? 8));
  const biasFactor = Math.max(0, assertFinite(options.biasFactor ?? 0.2, 'biasFactor'));

  // Wake pass: if a constraint connects a sleeping body to an awake/non-sleeping dynamic (or static anchor) and has error, wake it.
  for (const c of map.values()) {
    if (!c.enabled) continue;
    const a = getBody(world, c.bodyA);
    const b = getBody(world, c.bodyB);
    if (!a && !b) continue;
    // If either is null (world anchor) or awake dynamic, wake the other if it's sleeping and constraint is active.
    const aDyn = a && !a.isStatic && !a.isKinematic;
    const bDyn = b && !b.isStatic && !b.isKinematic;
    if (a && a.isSleeping && (b == null || (b && (!b.isSleeping || b.isStatic)))) wake(a);
    if (b && b.isSleeping && (a == null || (a && (!a.isSleeping || a.isStatic)))) wake(b);
    // if both dynamic and one awake, wake other
    if (aDyn && bDyn) {
      if (a.isSleeping && !b.isSleeping) wake(a);
      if (b.isSleeping && !a.isSleeping) wake(b);
    }
    // spring always considered active
    if (c.type === 'spring_damper') wakePair(a, b);
  }

  // Apply springs first (force-level)
  for (const c of map.values()) {
    if (!c.enabled) continue;
    if (c.type !== 'spring_damper') continue;
    const a = getBody(world, c.bodyA);
    const b = getBody(world, c.bodyB);
    applySpringDamper(c, a, b, dt);
  }

  // Iterative impulse solve for positional/angular constraints
  for (let i = 0; i < iterations; i++) {
    for (const c of map.values()) {
      if (!c.enabled) continue;
      const a = getBody(world, c.bodyA);
      const b = getBody(world, c.bodyB);
      if (c.type === 'distance') solveDistance(c, a, b, dt, biasFactor);
      else if (c.type === 'ball_socket') solveBallSocket(c, a, b, dt, biasFactor);
      else if (c.type === 'hinge') solveHinge(c, a, b, dt, biasFactor);
      // spring_damper already applied
    }
  }
  return { constraints: map.size, iterations };
}

export function snapshotConstraints3D(world) {
  const map = world && world.constraints instanceof Map ? world.constraints : new Map();
  return Array.from(map.values()).map((c) => JSON.parse(JSON.stringify(c)));
}

export function restoreConstraints3D(world, snapshot) {
  const map = ensureConstraintsMap(world);
  map.clear();
  if (!Array.isArray(snapshot)) return map;
  for (const c of snapshot) {
    if (!c || typeof c !== 'object') continue;
    // Recreate via factories to normalize
    let restored;
    if (c.type === 'distance') restored = createDistanceConstraint(c);
    else if (c.type === 'ball_socket') restored = createBallSocketConstraint(c);
    else if (c.type === 'hinge') restored = createHingeConstraint(c);
    else if (c.type === 'spring_damper') restored = createSpringDamper(c);
    else continue;
    // preserve enabled flag
    restored.enabled = c.enabled !== false;
    map.set(restored.id, restored);
  }
  return map;
}
