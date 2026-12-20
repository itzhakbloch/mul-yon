import test from 'node:test';
import assert from 'node:assert/strict';

import {
  VEC3_ZERO,
  vec3, cloneVec3, vec3Add, vec3Sub, vec3Scale, vec3Dot, vec3Cross, vec3Len, vec3LenSq,
  vec3Normalize, vec3ApproxEqual, vec3ClampMagnitude,
  QUAT_IDENTITY, quatNormalize, quatFromAxisAngle, quatToAxisAngle, quatMultiply, quatRotateVec3, quatConjugate,
  mat3FromQuat, mat3MultiplyVec3, mat3Transpose, mat3Multiply, mat3FromDiagonal,
  inertiaBox, inertiaSphere, inertiaCylinderY, inertiaCapsuleY, invertInertiaMat3, worldInverseInertia,
  aabb3, aabb3Overlaps, aabb3ContainsPoint, aabb3ExpandByRadius,
  createRng, rngRange, rngInt,
} from '../public/src/experimental/physics/math3d.js';

function approx(a, b, eps = 1e-6) {
  assert.ok(Math.abs(a - b) <= eps, `expected ${a} ~= ${b} (eps ${eps})`);
}

test('vec3 basics and zero-length normalize guard', () => {
  assert.deepEqual(vec3(1, 2, 3), { x: 1, y: 2, z: 3 });
  assert.deepEqual(vec3Add({ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 }), { x: 5, y: 7, z: 9 });
  assert.deepEqual(vec3Sub({ x: 4, y: 5, z: 6 }, { x: 1, y: 2, z: 3 }), { x: 3, y: 3, z: 3 });
  assert.deepEqual(vec3Scale({ x: 1, y: -2, z: 3 }, 2), { x: 2, y: -4, z: 6 });
  approx(vec3Dot({ x: 1, y: 2, z: 3 }, { x: 4, y: -5, z: 6 }), 12);
  assert.deepEqual(vec3Cross({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), { x: 0, y: 0, z: 1 });
  approx(vec3Len({ x: 3, y: 4, z: 0 }), 5);

  const zn = vec3Normalize({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  assert.deepEqual(zn, { x: 0, y: 1, z: 0 });
  const n = vec3Normalize({ x: 0, y: 0, z: 5 });
  assert.ok(vec3ApproxEqual(n, { x: 0, y: 0, z: 1 }));

  const clamped = vec3ClampMagnitude({ x: 10, y: 0, z: 0 }, 3);
  assert.deepEqual(clamped, { x: 3, y: 0, z: 0 });
  assert.deepEqual(vec3ClampMagnitude({ x: 1, y: 0, z: 0 }, 3), { x: 1, y: 0, z: 0 });
});

test('quat normalize/axis-angle/rotate are stable and deterministic', () => {
  assert.deepEqual(quatNormalize({ x: 0, y: 0, z: 0, w: 0 }), { ...QUAT_IDENTITY });

  const q = quatFromAxisAngle({ x: 0, y: 10, z: 0 }, Math.PI / 2);
  const aa = quatToAxisAngle(q);
  approx(aa.angle, Math.PI / 2);
  assert.ok(vec3ApproxEqual(aa.axis, { x: 0, y: 1, z: 0 }));

  // Zero-length axis or tiny angle => identity
  assert.deepEqual(quatFromAxisAngle({ x: 0, y: 0, z: 0 }, 1), { ...QUAT_IDENTITY });
  assert.deepEqual(quatFromAxisAngle({ x: 0, y: 1, z: 0 }, 0), { ...QUAT_IDENTITY });

  const v = quatRotateVec3(q, { x: 1, y: 0, z: 0 });
  assert.ok(vec3ApproxEqual(v, { x: 0, y: 0, z: -1 }, 1e-5));

  // Rotation matrix matches quaternion rotation.
  const m = mat3FromQuat(q);
  const v2 = mat3MultiplyVec3(m, { x: 1, y: 0, z: 0 });
  assert.ok(vec3ApproxEqual(v2, v, 1e-5));

  // Multiply with conjugate gives identity rotation effect.
  const qi = quatMultiply(q, quatConjugate(q));
  const v3 = quatRotateVec3(qi, { x: 1, y: 2, z: 3 });
  assert.ok(vec3ApproxEqual(v3, { x: 1, y: 2, z: 3 }, 1e-5));
});

test('inertia builders and world inverse inertia produce finite symmetric results', () => {
  const box = inertiaBox(10, 0.5, 1, 2);
  assert.ok(box.m00 > 0 && box.m11 > 0 && box.m22 > 0);
  assert.equal(box.m01, 0);
  const sphere = inertiaSphere(5, 0.5);
  approx(sphere.m00, sphere.m11);
  approx(sphere.m11, sphere.m22);
  const cyl = inertiaCylinderY(2, 0.3, 0.8);
  approx(cyl.m00, cyl.m22);
  const cap = inertiaCapsuleY(3, 0.3, 0.5);
  assert.ok(Number.isFinite(cap.m00) && cap.m00 > 0);

  const invLocal = invertInertiaMat3(box);
  approx(invLocal.m00 * box.m00, 1, 1e-9);
  // World inverse inertia for 90deg yaw should swap x/z diagonal terms.
  const q = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2);
  const R = mat3FromQuat(q);
  const invWorld = worldInverseInertia(R, invLocal);
  assert.ok(Number.isFinite(invWorld.m00) && Number.isFinite(invWorld.m22));
  approx(invWorld.m11, invLocal.m11, 1e-9);
  approx(invWorld.m00, invLocal.m22, 1e-5);
  approx(invWorld.m22, invLocal.m00, 1e-5);
});

test('aabb3 helpers validate and detect overlap/containment', () => {
  const a = aabb3(-1, -1, -1, 1, 1, 1);
  const b = aabb3(0.5, 0, 0, 2, 2, 2);
  const c = aabb3(2.1, 0, 0, 3, 1, 1);
  assert.equal(aabb3Overlaps(a, b), true);
  assert.equal(aabb3Overlaps(a, c), false);
  assert.equal(aabb3ContainsPoint(a, { x: 0, y: 0.5, z: -1 }), true);
  assert.equal(aabb3ContainsPoint(a, { x: 1.1, y: 0, z: 0 }), false);
  const e = aabb3ExpandByRadius(a, 0.2);
  assert.deepEqual(e, { minX: -1.2, minY: -1.2, minZ: -1.2, maxX: 1.2, maxY: 1.2, maxZ: 1.2 });
  assert.throws(() => aabb3(1, 0, 0, 0, 1, 1), /min must be <= max/);
});

test('seeded RNG is deterministic and bounded', () => {
  const a = createRng(12345);
  const b = createRng(12345);
  const seqA = Array.from({ length: 8 }, () => a());
  const seqB = Array.from({ length: 8 }, () => b());
  assert.deepEqual(seqA, seqB);
  for (const n of seqA) {
    assert.ok(n >= 0 && n < 1);
  }
  const c = createRng(999);
  const vals = Array.from({ length: 100 }, () => rngRange(c, -2, 5));
  assert.ok(vals.every((v) => v >= -2 && v <= 5));
  const d = createRng(7);
  const ints = Array.from({ length: 100 }, () => rngInt(d, -3, 3));
  assert.ok(ints.every((v) => Number.isInteger(v) && v >= -3 && v <= 3));
});
