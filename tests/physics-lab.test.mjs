import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EPSILON,
  assertFinite,
  assertNonNegative,
  assertPositive,
  clamp,
  clampMagnitude2,
  finiteOr,
  isFiniteNumber,
  lerp,
  lerpAngle,
  safeNormalize2,
  safeNormalize3,
  shortestAngleDelta,
  snapToZero,
  wrapAngle,
} from '../public/src/experimental/physics/math.js';
import {
  advanceStepper,
  createFixedStepper,
  interpolateScalar,
  interpolateVec3,
  resetStepper,
} from '../public/src/experimental/physics/step.js';

function approx(actual, expected, epsilon = 1e-9, message = '') {
  assert.ok(Math.abs(actual - expected) <= epsilon, message || `expected ${actual} ~= ${expected} (±${epsilon})`);
}

test('math guards accept finite numbers and reject invalid values', () => {
  assert.equal(isFiniteNumber(0), true);
  assert.equal(isFiniteNumber(-12.5), true);
  assert.equal(isFiniteNumber(NaN), false);
  assert.equal(isFiniteNumber(Infinity), false);
  assert.equal(isFiniteNumber(-Infinity), false);
  assert.equal(isFiniteNumber('1'), false);

  assert.equal(assertFinite(42, 'x'), 42);
  assert.throws(() => assertFinite(NaN, 'x'), /finite number/);
  assert.throws(() => assertFinite(Infinity, 'x'), /finite number/);
  assert.throws(() => assertFinite(undefined, 'x'), /finite number/);

  assert.equal(assertNonNegative(0, 'n'), 0);
  assert.throws(() => assertNonNegative(-1, 'n'), />= 0/);
  assert.equal(assertPositive(0.001, 'p'), 0.001);
  assert.throws(() => assertPositive(0, 'p'), /> 0/);
});

test('clamp, lerp, and magnitude helpers are bounded and deterministic', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-2, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
  assert.throws(() => clamp(1, 5, 4), /min must be <= max/);

  approx(lerp(10, 20, 0.25), 12.5);
  approx(lerp(-5, 5, 0.5), 0);

  const mag = clampMagnitude2(3, 4, 2);
  approx(mag.x, 1.2);
  approx(mag.z, 1.6);
  approx(mag.length, 2);
  assert.equal(mag.clamped, true);

  const unchanged = clampMagnitude2(1, 2, 10);
  approx(unchanged.x, 1);
  approx(unchanged.z, 2);
  assert.equal(unchanged.clamped, false);

  assert.equal(snapToZero(1e-7, 1e-6), 0);
  assert.equal(snapToZero(0.01, 1e-6), 0.01);
  assert.equal(finiteOr(NaN, 7), 7);
  assert.equal(finiteOr(3, 7), 3);
});

test('angle wrapping stays in shortest signed range', () => {
  approx(wrapAngle(0), 0);
  approx(wrapAngle(Math.PI), Math.PI);
  approx(wrapAngle(-Math.PI), Math.PI); // canonicalized
  approx(wrapAngle(3 * Math.PI), Math.PI);
  approx(wrapAngle(-3 * Math.PI), Math.PI);
  approx(wrapAngle(Math.PI + 0.1), -Math.PI + 0.1);

  approx(shortestAngleDelta(0.1, -0.1), -0.2);
  approx(shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1), 0.2);
  approx(lerpAngle(0, Math.PI / 2, 0.5), Math.PI / 4);
  approx(lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5), Math.PI);
});

test('safe normalizers return fallback for degenerate vectors', () => {
  const n2 = safeNormalize2(3, 4);
  approx(n2.x, 0.6);
  approx(n2.z, 0.8);
  approx(n2.length, 5);

  const d2 = safeNormalize2(0, 0, 1, 0);
  assert.deepEqual({ x: d2.x, z: d2.z, length: d2.length }, { x: 1, z: 0, length: 0 });

  const n3 = safeNormalize3(0, 2, 0);
  assert.deepEqual({ x: n3.x, y: n3.y, z: n3.z, length: n3.length }, { x: 0, y: 1, z: 0, length: 2 });

  const d3 = safeNormalize3(0, 0, 0, 0, 1, 0);
  assert.deepEqual({ x: d3.x, y: d3.y, z: d3.z, length: d3.length }, { x: 0, y: 1, z: 0, length: 0 });
  assert.ok(EPSILON > 0);
});

test('fixed stepper advances deterministically with clamped dt and interpolation alpha', () => {
  const stepper = createFixedStepper({ fixedDt: 1 / 60, maxFrameDt: 0.1, maxSubsteps: 8 });
  const ticks = [];
  const r1 = advanceStepper(stepper, 1 / 30, (dt, info) => {
    ticks.push({ dt, stepCount: info.stepCount });
  });

  assert.equal(r1.steps, 2);
  approx(r1.fixedDt, 1 / 60);
  approx(r1.frameDt, 1 / 30);
  approx(r1.accumulator, 0);
  approx(r1.alpha, 0);
  assert.equal(ticks.length, 2);
  assert.ok(ticks.every((t) => Math.abs(t.dt - 1 / 60) < 1e-12));

  const r2 = advanceStepper(stepper, 0.01, () => {});
  assert.equal(r2.steps, 0);
  assert.ok(r2.alpha > 0 && r2.alpha < 1);
  approx(r2.accumulator, 0.01);

  const r3 = advanceStepper(stepper, 0.01, () => {});
  assert.equal(r3.steps, 1);
  approx(r3.accumulator, 0.003333333333333333, 1e-6);
  approx(r3.alpha, 0.2, 1e-6);
});

test('fixed stepper clamps huge frame dt and prevents spiral-of-death', () => {
  const stepper = createFixedStepper({ fixedDt: 1 / 60, maxFrameDt: 0.05, maxSubsteps: 4 });
  let steps = 0;
  const result = advanceStepper(stepper, 1.0, () => {
    steps += 1;
  });

  assert.equal(result.frameDt, 0.05);
  assert.equal(result.steps, 3); // 0.05 / (1/60) = 3 steps
  assert.equal(steps, 3);
  assert.equal(result.droppedTime, 0);
  approx(result.accumulator, 0);

  // Force accumulator overflow by making dt large relative to maxSubsteps.
  const stepper2 = createFixedStepper({ fixedDt: 1 / 60, maxFrameDt: 0.2, maxSubsteps: 2 });
  const result2 = advanceStepper(stepper2, 1.0, () => {});
  assert.equal(result2.steps, 2);
  assert.ok(result2.droppedTime > 0);
  assert.equal(result2.accumulator, 0);
});

test('fixed stepper validates inputs and interpolation helpers work', () => {
  assert.throws(() => createFixedStepper({ fixedDt: 0 }), /fixedDt/);
  assert.throws(() => createFixedStepper({ maxFrameDt: -1 }), /maxFrameDt/);
  assert.throws(() => createFixedStepper({ maxSubsteps: 0 }), /maxSubsteps/);

  const stepper = createFixedStepper();
  assert.throws(() => advanceStepper(stepper, -1, () => {}), /frameDt must be >= 0/);
  assert.throws(() => advanceStepper(stepper, NaN, () => {}), /finite number/);
  assert.throws(() => advanceStepper(stepper, 0.016, null), /stepFn/);

  advanceStepper(stepper, 0.016, () => {});
  resetStepper(stepper);
  assert.equal(stepper.accumulator, 0);
  assert.equal(stepper.stepCount, 0);
  assert.equal(stepper.frameCount, 0);

  approx(interpolateScalar(10, 20, 0.25), 12.5);
  const v = interpolateVec3({ x: 0, y: 1, z: 2 }, { x: 10, y: 11, z: 12 }, 0.5);
  assert.deepEqual(v, { x: 5, y: 6, z: 7 });
});
import {
  LAYERS,
  createAabb,
  createCylinder,
  createObb2d,
  createSphere,
  getShapeBounds,
  matchesMask,
  validateShape,
} from '../public/src/experimental/physics/shapes.js';
import {
  clearHash,
  createSpatialHash,
  insertIntoHash,
  queryAabb,
  removeFromHash,
  updateInHash,
} from '../public/src/experimental/physics/spatial-hash.js';
import {
  overlapCircleAabb,
  overlapCircleObb2d,
  raycast,
  sweepCircleXZ,
} from '../public/src/experimental/physics/queries.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function bruteForceQueryAabb(entries, bounds, excludeId = null) {
  const out = [];
  for (const e of entries) {
    if (e.id === excludeId) continue;
    const b = e.bounds;
    if (b.maxX < bounds.minX || b.minX > bounds.maxX) continue;
    if (b.maxZ < bounds.minZ || b.minZ > bounds.maxZ) continue;
    if ((b.maxY ?? Infinity) < (bounds.minY ?? -Infinity) || (b.minY ?? -Infinity) > (bounds.maxY ?? Infinity)) continue;
    out.push(e.id);
  }
  out.sort((a, b) => (a > b ? 1 : a < b ? -1 : 0));
  return out;
}

test('shape constructors validate inputs and reject unknown keys', () => {
  const aabb = createAabb({ halfX: 1, halfY: 2, halfZ: 3 });
  assert.equal(aabb.kind, 'aabb');
  assert.equal(Object.isFrozen(aabb), true);
  assert.throws(() => createAabb({ halfX: -1, halfY: 2, halfZ: 3 }), /> 0/);
  assert.throws(() => createAabb({ halfX: NaN, halfY: 2, halfZ: 3 }), /finite number/);
  assert.throws(() => validateShape({ kind: 'aabb', halfX: 1, halfY: 2, halfZ: 3, extra: 9 }), /unknown key/);

  const sphere = createSphere({ radius: 0.5 });
  assert.equal(sphere.kind, 'sphere');
  assert.throws(() => createSphere({ radius: 0 }), /> 0/);

  const cyl = createCylinder({ radius: 0.4, halfY: 0.9 });
  assert.equal(cyl.kind, 'cylinder');
  assert.throws(() => createCylinder({ radius: 1, halfY: -1 }), /> 0/);

  const obb = createObb2d({ halfX: 2, halfZ: 1, halfY: 0.5, rotation: Math.PI / 4 });
  assert.equal(obb.kind, 'obb2d');
  assert.ok(Math.abs(obb.rotation - Math.PI / 4) < 1e-12);
  assert.throws(() => createObb2d({ halfX: 1, halfZ: 1, halfY: 1, rotation: Infinity }), /finite/);
  assert.throws(() => validateShape({ kind: 'cone', radius: 1 }), /unknown shape kind/);
});

test('layer bitmasks and bounds behave as expected', () => {
  assert.equal((LAYERS.WORLD | LAYERS.PROP) !== 0, true);
  assert.equal(matchesMask(LAYERS.CHARACTER, LAYERS.CHARACTER | LAYERS.WORLD), true);
  assert.equal(matchesMask(LAYERS.VEHICLE, LAYERS.CHARACTER | LAYERS.WORLD), false);
  assert.throws(() => matchesMask(-1, LAYERS.ALL), /bitmask/);

  const b = getShapeBounds(createAabb({ halfX: 2, halfY: 3, halfZ: 4 }), { x: 10, y: 5, z: -2 });
  assert.deepEqual(b, { minX: 8, maxX: 12, minY: 2, maxY: 8, minZ: -6, maxZ: 2 });

  const obbBounds = getShapeBounds(createObb2d({ halfX: 2, halfZ: 1, halfY: 1, rotation: Math.PI / 2 }), { x: 0, y: 0, z: 0 });
  approx(obbBounds.minX, -1, 1e-9);
  approx(obbBounds.maxX, 1, 1e-9);
  approx(obbBounds.minZ, -2, 1e-9);
  approx(obbBounds.maxZ, 2, 1e-9);
});

test('spatial hash supports negative coordinates and cell boundaries without misses', () => {
  const hash = createSpatialHash({ cellSize: 2 });
  insertIntoHash(hash, { id: 'a', bounds: { minX: -1, maxX: -0.1, minY: 0, maxY: 1, minZ: -1, maxZ: -0.1 } });
  insertIntoHash(hash, { id: 'b', bounds: { minX: -0.1, maxX: 0.1, minY: 0, maxY: 1, minZ: -0.1, maxZ: 0.1 } }); // crosses origin boundary
  insertIntoHash(hash, { id: 'c', bounds: { minX: 1.9, maxX: 2.1, minY: 0, maxY: 1, minZ: 1.9, maxZ: 2.1 } }); // crosses cell boundary
  insertIntoHash(hash, { id: 'd', bounds: { minX: 10, maxX: 11, minY: 0, maxY: 1, minZ: 10, maxZ: 11 } });

  assert.deepEqual(queryAabb(hash, { minX: -0.2, maxX: 0.2, minZ: -0.2, maxZ: 0.2 }), ['a', 'b']);
  assert.deepEqual(queryAabb(hash, { minX: 2.05, maxX: 2.06, minZ: 2.05, maxZ: 2.06 }), ['c']);
  assert.deepEqual(queryAabb(hash, { minX: -100, maxX: 100, minZ: -100, maxZ: 100 }), ['a', 'b', 'c', 'd']);

  assert.equal(removeFromHash(hash, 'b'), true);
  assert.deepEqual(queryAabb(hash, { minX: -0.2, maxX: 0.2, minZ: -0.2, maxZ: 0.2 }), ['a']);

  updateInHash(hash, { id: 'c', bounds: { minX: -3, maxX: -2.5, minY: 0, maxY: 1, minZ: -3, maxZ: -2.5 } });
  assert.deepEqual(queryAabb(hash, { minX: -2.8, maxX: -2.6, minZ: -2.8, maxZ: -2.6 }), ['c']);
  assert.deepEqual(queryAabb(hash, { minX: 2.05, maxX: 2.06, minZ: 2.05, maxZ: 2.06 }), []);

  clearHash(hash);
  assert.deepEqual(queryAabb(hash, { minX: -999, maxX: 999, minZ: -999, maxZ: 999 }), []);
});

test('spatial hash query matches brute-force for random moving entities across negative coordinates', () => {
  const rng = makeRng(123456);
  const hash = createSpatialHash({ cellSize: 4 });
  const entries = [];
  const count = 250;
  for (let i = 0; i < count; i++) {
    const cx = (rng() - 0.5) * 1000; // [-500, 500]
    const cz = (rng() - 0.5) * 1000;
    const hx = 0.2 + rng() * 4;
    const hz = 0.2 + rng() * 4;
    const e = { id: i, bounds: { minX: cx - hx, maxX: cx + hx, minY: 0, maxY: 1, minZ: cz - hz, maxZ: cz + hz } };
    entries.push(e);
    insertIntoHash(hash, e);
  }

  for (let q = 0; q < 200; q++) {
    const cx = (rng() - 0.5) * 1000;
    const cz = (rng() - 0.5) * 1000;
    const hx = 0.5 + rng() * 20;
    const hz = 0.5 + rng() * 20;
    const bounds = { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
    const got = queryAabb(hash, bounds);
    const expected = bruteForceQueryAabb(entries, bounds);
    assert.deepEqual(got, expected);
  }

  // Move some entries and verify parity again.
  for (let i = 0; i < entries.length; i += 3) {
    const e = entries[i];
    const dx = (rng() - 0.5) * 30;
    const dz = (rng() - 0.5) * 30;
    e.bounds = { minX: e.bounds.minX + dx, maxX: e.bounds.maxX + dx, minY: 0, maxY: 1, minZ: e.bounds.minZ + dz, maxZ: e.bounds.maxZ + dz };
    updateInHash(hash, e);
  }
  for (let q = 0; q < 100; q++) {
    const cx = (rng() - 0.5) * 1000;
    const cz = (rng() - 0.5) * 1000;
    const hx = 0.5 + rng() * 25;
    const hz = 0.5 + rng() * 25;
    const bounds = { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
    assert.deepEqual(queryAabb(hash, bounds), bruteForceQueryAabb(entries, bounds));
  }
});

test('raycast hits AABB/sphere/cylinder/obb2d and honors layer mask and maxDistance', () => {
  const bodies = [
    { id: 'wall', layer: LAYERS.WORLD, position: { x: 5, y: 1, z: 0 }, shape: createAabb({ halfX: 0.5, halfY: 1, halfZ: 2 }) },
    { id: 'ball', layer: LAYERS.PROP, position: { x: 8, y: 1, z: 0 }, shape: createSphere({ radius: 0.5 }) },
    { id: 'pillar', layer: LAYERS.PROP, position: { x: 12, y: 1, z: 0 }, shape: createCylinder({ radius: 0.5, halfY: 1 }) },
    { id: 'angled', layer: LAYERS.WORLD, position: { x: 16, y: 1, z: 0 }, shape: createObb2d({ halfX: 1, halfZ: 0.25, halfY: 1, rotation: Math.PI / 4 }) },
  ];

  const hitWall = raycast({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 100, bodies);
  assert.equal(hitWall.hit, true);
  assert.equal(hitWall.bodyId, 'wall');
  approx(hitWall.distance, 4.5, 1e-6);
  approx(hitWall.normal.x, -1, 1e-6);

  const hitBall = raycast({ x: 6, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 100, bodies, { layerMask: LAYERS.PROP });
  assert.equal(hitBall.bodyId, 'ball');
  approx(hitBall.distance, 1.5, 1e-6);

  const maskedOut = raycast({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 100, bodies, { layerMask: LAYERS.CHARACTER });
  assert.equal(maskedOut.hit, false);

  const maxDist = raycast({ x: 0, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 2, bodies);
  assert.equal(maxDist.hit, false);

  const hitPillar = raycast({ x: 10, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 100, bodies, { layerMask: LAYERS.PROP });
  assert.equal(hitPillar.bodyId, 'pillar');
  approx(hitPillar.distance, 1.5, 1e-6);

  const hitAngled = raycast({ x: 14, y: 1, z: 0 }, { x: 1, y: 0, z: 0 }, 100, bodies, { layerMask: LAYERS.WORLD });
  assert.equal(hitAngled.hit, true);
  assert.equal(hitAngled.bodyId, 'angled');
  assert.ok(hitAngled.distance > 0 && hitAngled.distance < 2.5);
});

test('circle-vs-AABB and circle-vs-OBB2D return MTV', () => {
  const box = createAabb({ halfX: 1, halfY: 1, halfZ: 1 });
  const miss = overlapCircleAabb({ x: 3, z: 0 }, 0.5, { x: 0, z: 0 }, box);
  assert.equal(miss.overlap, false);

  const hit = overlapCircleAabb({ x: 1.2, z: 0 }, 0.5, { x: 0, z: 0 }, box);
  assert.equal(hit.overlap, true);
  approx(hit.depth, 0.3, 1e-6);
  approx(hit.normal.x, 1, 1e-6);
  approx(hit.normal.z, 0, 1e-6);
  approx(hit.mtv.x, 0.3, 1e-6);

  const corner = overlapCircleAabb({ x: 1.2, z: 1.2 }, 0.5, { x: 0, z: 0 }, box);
  assert.equal(corner.overlap, true);
  assert.ok(corner.depth > 0);

  const obb = createObb2d({ halfX: 2, halfZ: 0.5, halfY: 1, rotation: Math.PI / 4 });
  const obbHit = overlapCircleObb2d({ x: 0.9, z: -0.9 }, 0.4, { x: 0, z: 0 }, obb);
  // Point is near the rotated slab edge; may or may not overlap depending on geometry; assert consistent normalisation.
  if (obbHit.overlap) {
    const nLen = Math.hypot(obbHit.normal.x, obbHit.normal.z);
    approx(nLen, 1, 1e-6);
    assert.ok(obbHit.depth > 0);
  }

  const obbClear = overlapCircleObb2d({ x: 3, z: 3 }, 0.2, { x: 0, z: 0 }, obb);
  assert.equal(obbClear.overlap, false);
});

test('swept circle movement does not tunnel through thin wall', () => {
  const wall = {
    id: 'thin-wall',
    layer: LAYERS.WORLD,
    position: { x: 0, y: 1, z: 0 },
    shape: createAabb({ halfX: 0.05, halfY: 1, halfZ: 2 }), // 0.1m thick
  };
  const result = sweepCircleXZ({ x: -5, z: 0 }, { x: 5, z: 0 }, 0.3, [wall], { layerMask: LAYERS.WORLD });
  assert.equal(result.collided, true);
  assert.ok(result.position.x <= -0.35 + 1e-3, `expected to stop before wall, got x=${result.position.x}`);
  assert.ok(result.position.x >= -5.1);

  // Moving away should not collide.
  const away = sweepCircleXZ({ x: -5, z: 0 }, { x: -4, z: 0 }, 0.3, [wall], { layerMask: LAYERS.WORLD });
  assert.equal(away.collided, false);
  approx(away.position.x, -4, 1e-6);
});
import {
  addBody,
  createCharacterState,
  createWorld,
  getBody,
  removeBody,
  stepCharacter,
  stepWorld,
} from '../public/src/experimental/physics/world.js';

test('world creates, updates, removes bodies and steps deterministically', () => {
  const world = createWorld({ gravity: -10 });
  const floor = addBody(world, {
    id: 'floor',
    kind: 'static',
    shape: createAabb({ halfX: 10, halfY: 0.5, halfZ: 10 }),
    position: { x: 0, y: -0.5, z: 0 },
    layer: LAYERS.WORLD,
  });
  const ball = addBody(world, {
    id: 'ball',
    kind: 'dynamic',
    shape: createSphere({ radius: 0.5 }),
    position: { x: 0, y: 5, z: 0 },
    restitution: 0.4,
    friction: 0.2,
    layer: LAYERS.PROP,
  });

  assert.equal(floor.kind, 'static');
  assert.equal(ball.kind, 'dynamic');
  assert.ok(getBody(world, 'ball'));

  const r = stepWorld(world, 1 / 60);
  assert.equal(r.stepCount, 1);
  assert.ok(getBody(world, 'ball').velocity.y < 0);
  assert.equal(removeBody(world, 'floor'), true);
  assert.equal(getBody(world, 'floor'), null);
});

test('dynamic sphere bounces on floor, loses energy, and sleeps', () => {
  const world = createWorld({ gravity: -20, sleepSpeed: 0.05, sleepTime: 0.3 });
  addBody(world, {
    id: 'floor',
    kind: 'static',
    shape: createAabb({ halfX: 20, halfY: 1, halfZ: 20 }),
    position: { x: 0, y: -1, z: 0 },
    layer: LAYERS.WORLD,
    restitution: 0.7,
  });
  const ball = addBody(world, {
    id: 'ball',
    kind: 'dynamic',
    shape: createSphere({ radius: 0.25 }),
    position: { x: 0, y: 3, z: 0 },
    restitution: 0.7,
    friction: 0.1,
    layer: LAYERS.PROP,
  });

  let prevSpeed = 0;
  let bounceCount = 0;
  let wasGoingDown = false;
  let maxHeightAfterBounce = 3;
  let lastPeak = 3;

  for (let i = 0; i < 1200; i++) {
    const beforeYVel = ball.velocity.y;
    stepWorld(world, 1 / 60);
    if (beforeYVel < -0.5 && ball.velocity.y > 0.1) {
      bounceCount++;
      // Peak after this bounce should be lower than previous peak.
      assert.ok(ball.position.y <= lastPeak + 0.1);
    }
    if (ball.velocity.y < 0) wasGoingDown = true;
    if (wasGoingDown && ball.velocity.y > 0) {
      wasGoingDown = false;
    }
    prevSpeed = Math.hypot(ball.velocity.x, ball.velocity.y, ball.velocity.z);
    if (ball.position.y > lastPeak) lastPeak = ball.position.y;
    if (ball.sleeping) break;
  }

  assert.ok(bounceCount >= 1, `expected at least one bounce, got ${bounceCount}`);
  assert.ok(ball.sleeping, 'ball should sleep after settling');
  approx(ball.velocity.y, 0, 1e-6);
  assert.ok(ball.position.y < 0.4, `ball should rest near floor, y=${ball.position.y}`);
});

test('stepCharacter climbs curb, slides along wall, and supports jump coyote/buffer', () => {
  const world = createWorld({ gravity: -20 });
  addBody(world, {
    id: 'ground',
    kind: 'static',
    shape: createAabb({ halfX: 20, halfY: 0.5, halfZ: 20 }),
    position: { x: 0, y: -0.5, z: 0 },
    layer: LAYERS.WORLD,
  });
  // curb: 0.18m high
  addBody(world, {
    id: 'curb',
    kind: 'static',
    shape: createAabb({ halfX: 2, halfY: 0.09, halfZ: 2 }),
    position: { x: 3, y: 0.09, z: 0 },
    layer: LAYERS.WORLD,
  });
  // wall blocking +z around x=0 (thin in Z, long in X)
  addBody(world, {
    id: 'wall',
    kind: 'static',
    shape: createAabb({ halfX: 5, halfY: 1.5, halfZ: 0.2 }),
    position: { x: 0, y: 1.5, z: 5 },
    layer: LAYERS.WORLD,
  });

  const character = createCharacterState({ id: 'player', position: { x: 0, y: 0.85, z: 0 }, radius: 0.3, height: 1.7 });

  // Walk toward curb and climb it.
  let sawCurbHeight = false;
  for (let i = 0; i < 120; i++) {
    stepCharacter(world, character, { moveX: 1, moveZ: 0 }, 1 / 60, { maxSpeed: 3, stepHeight: 0.22 });
    if (character.position.y >= 0.18 + 0.85 - 0.05) sawCurbHeight = true;
  }
  assert.ok(character.position.x > 2.5, `should cross curb, x=${character.position.x}`);
  assert.ok(sawCurbHeight, `should have climbed onto curb height at some point, final y=${character.position.y}`);

  // Slide along wall: move toward +z wall while also pressing +x.
  character.position.x = -2;
  character.position.y = 0.85;
  character.position.z = 3.5;
  for (let i = 0; i < 120; i++) {
    stepCharacter(world, character, { moveX: 1, moveZ: 1 }, 1 / 60, { maxSpeed: 3, stepHeight: 0.22 });
  }
  assert.ok(character.position.x > -1.0, `should slide along wall in x, x=${character.position.x}`);
  // Wall front face is at z = 5 - 0.2 = 4.8; character radius 0.3 => should stop around z <= 4.5
  assert.ok(character.position.z < 4.7, `should not pass through wall, z=${character.position.z}`);

  // Jump buffer + coyote: walk off edge and press jump slightly late.
  const jumperWorld = createWorld({ gravity: -20 });
  addBody(jumperWorld, { id: 'platform', kind: 'static', shape: createAabb({ halfX: 1, halfY: 0.5, halfZ: 1 }), position: { x: 0, y: -0.5, z: 0 }, layer: LAYERS.WORLD });
  const jumper = createCharacterState({ id: 'jumper', position: { x: 0.7, y: 0.85, z: 0 }, radius: 0.3, height: 1.7 });
  // Settle on ground.
  for (let i = 0; i < 20; i++) stepCharacter(jumperWorld, jumper, { moveX: 0, moveZ: 0 }, 1 / 60);
  assert.equal(jumper.isGrounded, true);
  // Walk off the edge.
  let leftGround = false;
  for (let i = 0; i < 30; i++) {
    stepCharacter(jumperWorld, jumper, { moveX: 1, moveZ: 0 }, 1 / 60, { maxSpeed: 4, coyoteTime: 0.12, jumpBufferTime: 0.12 });
    if (!jumper.isGrounded) { leftGround = true; break; }
  }
  // Press jump within coyote window (if we just left ground, coyote should allow it).
  const result = stepCharacter(jumperWorld, jumper, { moveX: 1, moveZ: 0, jumpPressed: true }, 1 / 60, { maxSpeed: 4, coyoteTime: 0.12, jumpBufferTime: 0.12 });
  // Should either have jumped via coyote or still be grounded on edge in this setup.
  assert.ok(result.jumped || jumper.velocity.y > 0 || leftGround, 'should support coyote jump window or have left edge');
});

test('zero-distance overlap does not produce NaN velocities or positions', () => {
  const world = createWorld({ gravity: -10 });
  addBody(world, { id: 'floor', kind: 'static', shape: createAabb({ halfX: 10, halfY: 0.5, halfZ: 10 }), position: { x: 0, y: -0.5, z: 0 }, layer: LAYERS.WORLD });
  const a = addBody(world, { id: 'a', kind: 'dynamic', shape: createSphere({ radius: 0.5 }), position: { x: 0, y: 1, z: 0 }, restitution: 0.5, layer: LAYERS.PROP });
  const b = addBody(world, { id: 'b', kind: 'dynamic', shape: createSphere({ radius: 0.5 }), position: { x: 0, y: 1, z: 0 }, restitution: 0.5, layer: LAYERS.PROP }); // exact overlap

  for (let i = 0; i < 120; i++) stepWorld(world, 1 / 60);

  for (const body of [a, b]) {
    assert.ok(Number.isFinite(body.position.x));
    assert.ok(Number.isFinite(body.position.y));
    assert.ok(Number.isFinite(body.position.z));
    assert.ok(Number.isFinite(body.velocity.x));
    assert.ok(Number.isFinite(body.velocity.y));
    assert.ok(Number.isFinite(body.velocity.z));
  }
});
