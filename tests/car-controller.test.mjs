import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAR_CONTROLLER_VERSION,
  DEFAULT_CAR_PHYSICS,
  createCarState,
  describeCarState,
  normalizeCarState,
  stepCarState
} from "../public/src/car-controller.js";

const clone = value => structuredClone(value);
const moving = (speed, yaw = 0) => ({ ...createCarState({ yaw }), speed });

test("createCarState returns a versioned idle state", () => {
  const state = createCarState({ x: 3, z: -2, yaw: .5 });
  assert.equal(state.version, CAR_CONTROLLER_VERSION);
  assert.deepEqual(state, { version: 1, x: 3, z: -2, yaw: .5, speed: 0, steer: 0 });
  assert.deepEqual(createCarState(), { version: 1, x: 0, z: 0, yaw: 0, speed: 0, steer: 0 });
  assert.equal(DEFAULT_CAR_PHYSICS.maxForwardSpeed, 9);
});

test("normalizeCarState recovers from invalid data", () => {
  assert.deepEqual(normalizeCarState(null), createCarState());
  assert.deepEqual(normalizeCarState({ version: 9, x: 5 }), createCarState());
  const normalized = normalizeCarState({ version: 1, x: NaN, z: 2, yaw: Infinity, speed: 99, steer: -4 });
  assert.equal(normalized.x, 0);
  assert.equal(normalized.yaw, 0);
  assert.equal(normalized.speed, DEFAULT_CAR_PHYSICS.maxForwardSpeed);
  assert.equal(normalized.steer, -1);
});

test("throttle accelerates and moves along the facing direction", () => {
  const next = stepCarState(createCarState(), { throttle: 1 }, .1);
  assert.ok(Math.abs(next.speed - 0.8) < 1e-9);
  assert.equal(next.x, 0);
  assert.ok(Math.abs(next.z - -0.08) < 1e-9);
  assert.equal(next.yaw, 0);
  assert.equal(next.steer, 0);
});

test("forward and reverse speeds are capped", () => {
  let state = createCarState();
  for (let step = 0; step < 40; step += 1) state = stepCarState(state, { throttle: 1 }, .1);
  assert.equal(state.speed, DEFAULT_CAR_PHYSICS.maxForwardSpeed);
  state = createCarState();
  for (let step = 0; step < 40; step += 1) state = stepCarState(state, { throttle: -1 }, .1);
  assert.equal(state.speed, -DEFAULT_CAR_PHYSICS.maxReverseSpeed);
});

test("braking stops forward motion before reversing", () => {
  const braked = stepCarState(moving(5), { throttle: -1 }, .1);
  assert.ok(Math.abs(braked.speed - 3.6) < 1e-9);
  const stopped = stepCarState(moving(.5), { throttle: -1 }, .1);
  assert.equal(stopped.speed, 0);
  const reversed = stepCarState(moving(0), { throttle: -1 }, .1);
  assert.equal(reversed.speed, -0.5);
  assert.ok(reversed.z > 0, "reversing moves backward along +Z at yaw 0");
});

test("rolling drag coasts to a stop", () => {
  const coasted = stepCarState(moving(1), {}, .1);
  assert.ok(Math.abs(coasted.speed - 0.88) < 1e-9);
  assert.equal(stepCarState(moving(.1), {}, .5).speed, 0);
});

test("steering scales with speed and needs motion", () => {
  const standstill = stepCarState(moving(0), { steer: 1 }, .5);
  assert.equal(standstill.yaw, 0);
  const fast = stepCarState(moving(4), { throttle: 1, steer: 1 }, .1);
  assert.ok(Math.abs(fast.yaw - .16) < 1e-9);
  const slow = stepCarState(moving(2), { steer: 1 }, .1);
  const quick = stepCarState(moving(8), { steer: 1 }, .1);
  assert.ok(slow.yaw < quick.yaw, "lower speed must steer less");
});

test("steering reverses when backing up", () => {
  const reversing = stepCarState(moving(-2), { steer: 1 }, .1);
  assert.ok(reversing.yaw < 0);
});

test("stepCarState is immutable and bounds bad input", () => {
  const state = moving(3);
  const before = clone(state);
  stepCarState(state, { throttle: 1, steer: 1 }, .1);
  assert.deepEqual(state, before);
  assert.deepEqual(stepCarState(null, null, NaN), createCarState());
  assert.deepEqual(stepCarState(createCarState(), { throttle: 1 }, 0), createCarState());
  const clamped = stepCarState(createCarState(), { throttle: 5, steer: -5 }, 5);
  assert.ok(Math.abs(clamped.speed - 0.8) < 1e-9, "delta is capped at 0.1 seconds");
  assert.equal(clamped.steer, -1);
});

test("describeCarState summarizes the pose", () => {
  const text = describeCarState({ ...moving(2.5), x: 1.26, z: -3.44 });
  assert.ok(text.includes("(1.3, -3.4)"));
  assert.ok(text.includes("2.50 m/s"));
  assert.ok(describeCarState(null).includes("0.00 m/s"));
});
