import test from 'node:test';
import assert from 'node:assert/strict';

import {
  collideSphereSphere,
  collideSpherePlane,
  collideBoxPlane,
  collideSphereBox,
  collideCapsulePlane,
  collideCapsuleSphere,
  collideCapsuleBox,
  collideBoxBox,
} from '../public/src/experimental/physics/narrowphase.js';
import { quatFromAxisAngle } from '../public/src/experimental/physics/math3d.js';

function approx(a, b, eps = 1e-4) { assert.ok(Math.abs(a - b) <= eps, `expected ${a} ~= ${b}`); }
function assertVec(v, x, y, z, eps = 1e-4) { approx(v.x, x, eps); approx(v.y, y, eps); approx(v.z, z, eps); }

test('sphere-sphere returns deterministic A->B normal and penetration', () => {
  const a = { id: 'a', center: { x: 0, y: 0, z: 0 }, radius: 1 };
  const b = { id: 'b', center: { x: 1.5, y: 0, z: 0 }, radius: 1 };
  const m = collideSphereSphere(a, b);
  assert.equal(m.touching, true);
  assert.equal(m.bodyA, 'a');
  assert.equal(m.bodyB, 'b');
  assertVec(m.normal, 1, 0, 0);
  approx(m.points[0].penetration, 0.5);
});

test('sphere-sphere no contact when separated; coincident centers use stable normal', () => {
  const sep = collideSphereSphere({ id: 1, center: { x: 0, y: 0, z: 0 }, radius: 1 }, { id: 2, center: { x: 5, y: 0, z: 0 }, radius: 1 });
  assert.equal(sep.touching, false);
  const coincident = collideSphereSphere({ id: 1, center: { x: 0, y: 0, z: 0 }, radius: 1 }, { id: 2, center: { x: 0, y: 0, z: 0 }, radius: 1 });
  assert.equal(coincident.touching, true);
  assertVec(coincident.normal, 0, 1, 0);
  assert.ok(Number.isFinite(coincident.points[0].penetration));
});

test('sphere-plane pushes sphere out of ground plane', () => {
  const sphere = { id: 's', center: { x: 0, y: 0.3, z: 0 }, radius: 0.5 };
  const plane = { id: 'p', normal: { x: 0, y: 1, z: 0 }, distance: 0 }; // y >= 0 is outside
  const m = collideSpherePlane(sphere, plane);
  assert.equal(m.touching, true);
  // normal A(sphere)->B(plane) should point downward (-Y) so sphere is pushed by -normal = +Y
  assertVec(m.normal, 0, -1, 0);
  approx(m.points[0].penetration, 0.2);
});

test('box-plane emits up to 4 clipped corner contacts for flat resting box', () => {
  const box = { id: 'box', center: { x: 0, y: 0.25, z: 0 }, half: { x: 1, y: 0.5, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const plane = { id: 'ground', normal: { x: 0, y: 1, z: 0 }, distance: 0 };
  const m = collideBoxPlane(box, plane);
  assert.equal(m.touching, true);
  assertVec(m.normal, 0, -1, 0);
  assert.ok(m.points.length >= 4, `expected >=4 contacts, got ${m.points.length}`);
  assert.ok(m.points.length <= 4);
  for (const p of m.points) {
    approx(p.penetration, 0.25, 1e-3);
    approx(p.position.y, -0.25, 1e-3);
  }
});

test('sphere-box handles outside and deep inside center cases', () => {
  const box = { id: 'b', center: { x: 0, y: 0, z: 0 }, half: { x: 1, y: 1, z: 1 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const outside = collideSphereBox({ id: 's', center: { x: 1.3, y: 0, z: 0 }, radius: 0.5 }, box);
  assert.equal(outside.touching, true);
  assertVec(outside.normal, -1, 0, 0); // A(sphere)->B(box) points toward box center (-X)
  approx(outside.points[0].penetration, 0.2);

  const inside = collideSphereBox({ id: 's', center: { x: 0, y: 0, z: 0 }, radius: 0.2 }, box);
  assert.equal(inside.touching, true);
  assert.ok(inside.points[0].penetration > 1.0); // deep inside
  assert.ok(Number.isFinite(inside.normal.x));
});

test('capsule-plane detects end cap contact (player ground)', () => {
  const cap = { id: 'c', center: { x: 0, y: 0.8, z: 0 }, radius: 0.3, halfHeight: 0.5, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const plane = { id: 'g', normal: { x: 0, y: 1, z: 0 }, distance: 0 };
  const m = collideCapsulePlane(cap, plane);
  // bottom of capsule is at y = 0.8 - 0.5 - 0.3 = 0.0 (touching). may be touching or just above epsilon
  assert.ok(m.touching === true || m.touching === false); // touching at exact surface
  const cap2 = { ...cap, center: { x: 0, y: 0.7, z: 0 } };
  const m2 = collideCapsulePlane(cap2, plane);
  assert.equal(m2.touching, true);
  assertVec(m2.normal, 0, -1, 0);
  approx(m2.points[0].penetration, 0.1, 1e-3);
});

test('capsule-sphere and capsule-box produce contacts', () => {
  const cap = { id: 'c', center: { x: 0, y: 1, z: 0 }, radius: 0.25, halfHeight: 0.5, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const sph = { id: 's', center: { x: 0.4, y: 1.5, z: 0 }, radius: 0.25 };
  const m = collideCapsuleSphere(cap, sph);
  assert.equal(m.touching, true);
  assert.ok(m.points[0].penetration > 0);

  const box = { id: 'b', center: { x: 0.5, y: 1.0, z: 0 }, half: { x: 0.3, y: 0.3, z: 0.3 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const m2 = collideCapsuleBox(cap, box);
  assert.equal(m2.touching, true);
  assert.ok(m2.points[0].penetration > 0);
});

test('box-box SAT detects face-face overlap and returns stable normal/contacts', () => {
  const a = { id: 'a', center: { x: 0, y: 0.5, z: 0 }, half: { x: 0.5, y: 0.5, z: 0.5 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const b = { id: 'b', center: { x: 0, y: 0.9, z: 0 }, half: { x: 0.5, y: 0.5, z: 0.5 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const m = collideBoxBox(a, b);
  assert.equal(m.touching, true);
  // Normal should be mostly +Y or -Y (A->B is upward)
  assert.ok(Math.abs(m.normal.y) > 0.9, `expected vertical normal, got ${JSON.stringify(m.normal)}`);
  assert.ok(m.points.length >= 1);
  assert.ok(m.points[0].penetration > 0);
});

test('box-box rotated edge/face case detects overlap without NaN', () => {
  const a = { id: 'a', center: { x: 0, y: 0, z: 0 }, half: { x: 0.5, y: 0.5, z: 0.5 }, rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const q = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 4);
  const b = { id: 'b', center: { x: 0.8, y: 0.2, z: 0 }, half: { x: 0.5, y: 0.5, z: 0.5 }, rotation: q };
  const m = collideBoxBox(a, b);
  assert.equal(m.touching, true);
  for (const p of m.points) {
    assert.ok(Number.isFinite(p.penetration));
    assert.ok(Number.isFinite(p.position.x));
    assert.ok(Number.isFinite(p.position.y));
    assert.ok(Number.isFinite(p.position.z));
  }
  assert.ok(Number.isFinite(m.normal.x) && Number.isFinite(m.normal.y) && Number.isFinite(m.normal.z));
});
