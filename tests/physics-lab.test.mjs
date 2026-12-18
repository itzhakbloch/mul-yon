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
