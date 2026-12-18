import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng, rngRange, rngInt } from '../public/src/experimental/physics/math3d.js';
import {
  createBroadphase3D,
  upsertBroadphaseEntry,
  removeBroadphaseEntry,
  queryAabb3,
  querySphere,
  generatePairs3D,
  bruteForcePairs3D,
  overlapAABB,
  overlapSphere,
} from '../public/src/experimental/physics/broadphase3d.js';

function makeBodies(seed, count) {
  const rng = createRng(seed);
  const bodies = [];
  for (let i = 0; i < count; i++) {
    const cx = rngRange(rng, -10, 10);
    const cy = rngRange(rng, -2, 6);
    const cz = rngRange(rng, -10, 10);
    const hx = rngRange(rng, 0.2, 1.2);
    const hy = rngRange(rng, 0.2, 1.2);
    const hz = rngRange(rng, 0.2, 1.2);
    bodies.push({
      id: i + 1,
      bounds: { minX: cx - hx, minY: cy - hy, minZ: cz - hz, maxX: cx + hx, maxY: cy + hy, maxZ: cz + hz },
      isStatic: i % 5 === 0,
      isSleeping: i % 7 === 0,
      layer: (i % 3 === 0) ? 0x0001 : 0x0002,
    });
  }
  return bodies;
}

test('broadphase3d generates deterministic sorted pairs and ignores static-static/sleeping-sleeping by default', () => {
  const bodies = makeBodies(42, 60);
  const bp = createBroadphase3D({ cellSize: 2 });
  for (const b of bodies) upsertBroadphaseEntry(bp, b);
  const p1 = generatePairs3D(bp);
  const p2 = generatePairs3D(bp);
  assert.deepEqual(p1, p2);
  // sorted
  for (let i = 1; i < p1.length; i++) {
    const prev = p1[i - 1]; const cur = p1[i];
    assert.ok(prev[0] < cur[0] || (prev[0] === cur[0] && prev[1] < cur[1]));
  }
  // no static-static or sleeping-sleeping
  const byId = new Map(bodies.map((b) => [b.id, b]));
  for (const [a, b] of p1) {
    const A = byId.get(a); const B = byId.get(b);
    assert.ok(!(A.isStatic && B.isStatic));
    assert.ok(!(A.isSleeping && B.isSleeping));
  }
});

test('broadphase3d pair generation matches brute force (zero false negatives) on random scenes', () => {
  for (const seed of [1, 2, 99, 12345]) {
    const bodies = makeBodies(seed, 80);
    const bp = createBroadphase3D({ cellSize: 1.5 });
    for (const b of bodies) upsertBroadphaseEntry(bp, b);
    const fast = generatePairs3D(bp);
    const brute = bruteForcePairs3D(bodies);
    assert.deepEqual(fast, brute, `pair mismatch for seed ${seed}`);
  }
});

test('broadphase3d matches brute force on dense overlapping scene (zero false negatives)', () => {
  const rng = createRng(777);
  const bodies = [];
  for (let i = 0; i < 120; i++) {
    const cx = rngRange(rng, -1, 1);
    const cy = rngRange(rng, -1, 1);
    const cz = rngRange(rng, -1, 1);
    bodies.push({
      id: i,
      bounds: { minX: cx - 0.6, minY: cy - 0.6, minZ: cz - 0.6, maxX: cx + 0.6, maxY: cy + 0.6, maxZ: cz + 0.6 },
      isStatic: false,
      isSleeping: false,
      layer: 0xffff,
    });
  }
  const bp = createBroadphase3D({ cellSize: 1 });
  for (const b of bodies) upsertBroadphaseEntry(bp, b);
  const fast = generatePairs3D(bp);
  const brute = bruteForcePairs3D(bodies);
  assert.deepEqual(fast, brute);
  // sanity: dense scene should actually produce pairs
  assert.ok(fast.length > 100);
});

test('queryAabb3 and querySphere respect layer masks and return sorted ids', () => {
  const bp = createBroadphase3D({ cellSize: 2 });
  upsertBroadphaseEntry(bp, { id: 'a', bounds: { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 }, layer: 0x0001 });
  upsertBroadphaseEntry(bp, { id: 'b', bounds: { minX: 0.5, minY: 0.5, minZ: 0.5, maxX: 1.5, maxY: 1.5, maxZ: 1.5 }, layer: 0x0002 });
  upsertBroadphaseEntry(bp, { id: 'c', bounds: { minX: 5, minY: 5, minZ: 5, maxX: 6, maxY: 6, maxZ: 6 }, layer: 0x0001 });

  const all = queryAabb3(bp, { minX: -1, minY: -1, minZ: -1, maxX: 2, maxY: 2, maxZ: 2 });
  assert.deepEqual(all, ['a', 'b']);
  const masked = overlapAABB(bp, { minX: -1, minY: -1, minZ: -1, maxX: 2, maxY: 2, maxZ: 2 }, { layerMask: 0x0002 });
  assert.deepEqual(masked, ['b']);

  const sph = querySphere(bp, { x: 0.5, y: 0.5, z: 0.5 }, 0.6);
  assert.deepEqual(sph, ['a', 'b']);
  const sphMasked = overlapSphere(bp, { x: 0.5, y: 0.5, z: 0.5 }, 0.6, { layerMask: 0x0001 });
  assert.deepEqual(sphMasked, ['a']);
  const none = querySphere(bp, { x: 100, y: 0, z: 0 }, 1);
  assert.deepEqual(none, []);
});

test('removeBroadphaseEntry prevents stale pair/query results', () => {
  const bp = createBroadphase3D({ cellSize: 2 });
  upsertBroadphaseEntry(bp, { id: 1, bounds: { minX: 0, minY: 0, minZ: 0, maxX: 1, maxY: 1, maxZ: 1 } });
  upsertBroadphaseEntry(bp, { id: 2, bounds: { minX: 0.2, minY: 0.2, minZ: 0.2, maxX: 1.2, maxY: 1.2, maxZ: 1.2 } });
  assert.equal(generatePairs3D(bp).length, 1);
  assert.equal(removeBroadphaseEntry(bp, 2), true);
  assert.deepEqual(generatePairs3D(bp), []);
  assert.deepEqual(queryAabb3(bp, { minX: -1, minY: -1, minZ: -1, maxX: 2, maxY: 2, maxZ: 2 }), [1]);
});
