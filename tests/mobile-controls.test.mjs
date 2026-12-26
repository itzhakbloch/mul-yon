import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_JOYSTICK_DEADZONE,
  DEFAULT_JOYSTICK_RADIUS,
  DEFAULT_LOOK_PITCH_SPEED,
  DEFAULT_LOOK_YAW_SPEED,
  MAX_LOOK_DELTA,
  MAX_LOOK_PITCH,
  MOBILE_CONTROLS_VERSION,
  beginLookPointer,
  beginMovePointer,
  endTouchPointer,
  getJoystickThumbOffset,
  getJoystickVector,
  getLookJoystickRates,
  getLookJoystickThumbOffset,
  getLookJoystickVector,
  moveTouchPointer,
  resetTouchControls,
  stepLookAngles
} from "../public/src/core/input/mobile-controls.js";

const clone = value => structuredClone(value);

test("reset returns a fresh idle versioned state", () => {
  const first = resetTouchControls();
  const second = resetTouchControls();
  assert.deepEqual(first, { version: MOBILE_CONTROLS_VERSION, move: null, look: null });
  assert.notEqual(first, second);
  assert.equal(DEFAULT_JOYSTICK_RADIUS, 48);
  assert.equal(DEFAULT_JOYSTICK_DEADZONE, 0.18);
  assert.equal(MAX_LOOK_DELTA, 240);
});

test("move pointer claims one id and ignores a second", () => {
  let state = resetTouchControls();
  state = beginMovePointer(state, { pointerId: 1, originX: 100, originY: 100 });
  assert.deepEqual(state.move, { pointerId: 1, originX: 100, originY: 100, x: 100, y: 100 });
  const unchanged = beginMovePointer(state, { pointerId: 2, originX: 0, originY: 0 });
  assert.equal(unchanged.move.pointerId, 1);
});

test("joystick vector applies the deadzone and clamps to the radius", () => {
  let state = beginMovePointer(resetTouchControls(), { pointerId: 1, originX: 100, originY: 100 });
  state = moveTouchPointer(state, { pointerId: 1, x: 108, y: 100 }).state;
  assert.deepEqual(getJoystickVector(state), { x: 0, y: 0, magnitude: 0 });
  state = moveTouchPointer(state, { pointerId: 1, x: 124, y: 100 }).state;
  assert.deepEqual(getJoystickVector(state), { x: 0.3902, y: 0, magnitude: 0.3902 });
  state = moveTouchPointer(state, { pointerId: 1, x: 196, y: 100 }).state;
  assert.deepEqual(getJoystickVector(state), { x: 1, y: 0, magnitude: 1 });
});

test("joystick forward is up and diagonals cap at unit magnitude", () => {
  let state = beginMovePointer(resetTouchControls(), { pointerId: 1, originX: 100, originY: 100 });
  state = moveTouchPointer(state, { pointerId: 1, x: 100, y: 52 }).state;
  assert.deepEqual(getJoystickVector(state), { x: 0, y: 1, magnitude: 1 });
  state = moveTouchPointer(state, { pointerId: 1, x: 148, y: 52 }).state;
  assert.deepEqual(getJoystickVector(state), { x: 0.7071, y: 0.7071, magnitude: 1 });
});

test("thumb offset stays inside the joystick radius", () => {
  let state = beginMovePointer(resetTouchControls(), { pointerId: 1, originX: 100, originY: 100 });
  state = moveTouchPointer(state, { pointerId: 1, x: 196, y: 100 }).state;
  assert.deepEqual(getJoystickThumbOffset(state, 48), { x: 48, y: 0 });
  state = moveTouchPointer(state, { pointerId: 1, x: 130, y: 100 }).state;
  assert.deepEqual(getJoystickThumbOffset(state, 48), { x: 30, y: 0 });
});

test("look pointer reports clamped incremental deltas", () => {
  let state = beginLookPointer(resetTouchControls(), { pointerId: 9, x: 200, y: 300 });
  let result = moveTouchPointer(state, { pointerId: 9, x: 210, y: 290 });
  assert.deepEqual(result.look, { dx: 10, dy: -10 });
  state = result.state;
  result = moveTouchPointer(state, { pointerId: 9, x: 400, y: 300 });
  assert.deepEqual(result.look, { dx: 190, dy: 10 });
  state = result.state;
  result = moveTouchPointer(state, { pointerId: 9, x: 1000, y: 300 });
  assert.deepEqual(result.look, { dx: MAX_LOOK_DELTA, dy: 0 });
  state = result.state;
  result = moveTouchPointer(state, { pointerId: 9, x: 1000, y: 300 });
  assert.equal(result.look, null);
});

test("move and look pointers work simultaneously with distinct ids", () => {
  let state = resetTouchControls();
  state = beginMovePointer(state, { pointerId: 1, originX: 100, originY: 100 });
  state = beginLookPointer(state, { pointerId: 2, x: 300, y: 200 });
  state = beginMovePointer(state, { pointerId: 3, originX: 50, originY: 50 });
  state = beginLookPointer(state, { pointerId: 4, x: 400, y: 300 });
  assert.equal(state.move.pointerId, 1);
  assert.equal(state.look.pointerId, 2);
  const moved = moveTouchPointer(state, { pointerId: 1, x: 124, y: 100 });
  assert.equal(moved.look, null);
  assert.deepEqual(getJoystickVector(moved.state), { x: 0.3902, y: 0, magnitude: 0.3902 });
  const looked = moveTouchPointer(moved.state, { pointerId: 2, x: 310, y: 190 });
  assert.deepEqual(looked.look, { dx: 10, dy: -10 });
  assert.deepEqual(getJoystickVector(looked.state), { x: 0.3902, y: 0, magnitude: 0.3902 });
});

test("ending one pointer preserves the other", () => {
  let state = resetTouchControls();
  state = beginMovePointer(state, { pointerId: 1, originX: 0, originY: 0 });
  state = beginLookPointer(state, { pointerId: 2, x: 10, y: 10 });
  const afterMove = endTouchPointer(state, 1);
  assert.equal(afterMove.move, null);
  assert.equal(afterMove.look.pointerId, 2);
  const afterLook = endTouchPointer(afterMove, 2);
  assert.equal(afterLook.look, null);
  assert.deepEqual(endTouchPointer(afterLook, 1), resetTouchControls());
});

test("invalid pointers and states are ignored safely", () => {
  const idle = resetTouchControls();
  assert.deepEqual(beginMovePointer(idle, { pointerId: -1, originX: 0, originY: 0 }), idle);
  assert.deepEqual(beginMovePointer(idle, { pointerId: 1.5, originX: 0, originY: 0 }), idle);
  assert.deepEqual(beginMovePointer(idle, { pointerId: 1, originX: NaN, originY: 0 }), idle);
  assert.deepEqual(beginLookPointer(idle, { pointerId: 1, x: Infinity, y: 0 }), idle);
  assert.deepEqual(moveTouchPointer(idle, null), { state: idle, look: null });
  assert.deepEqual(endTouchPointer(idle, "1"), idle);
  assert.deepEqual(getJoystickVector(null), { x: 0, y: 0, magnitude: 0 });
  assert.deepEqual(getJoystickThumbOffset(null), { x: 0, y: 0 });
  const recovered = beginMovePointer({ version: 99 }, { pointerId: 5, originX: 0, originY: 0 });
  assert.equal(recovered.version, MOBILE_CONTROLS_VERSION);
  assert.equal(recovered.move.pointerId, 5);
});

test("operations never mutate the input state", () => {
  const state = beginMovePointer(resetTouchControls(), { pointerId: 7, originX: 0, originY: 0 });
  const before = clone(state);
  moveTouchPointer(state, { pointerId: 7, x: 10, y: 10 });
  getJoystickVector(state);
  getJoystickThumbOffset(state);
  endTouchPointer(state, 7);
  assert.deepEqual(state, before);
});

test("right look joystick applies deadzone, radial clamp, and continuous yaw/pitch rates", () => {
  let state = beginLookPointer(resetTouchControls(), { pointerId: 12, originX: 300, originY: 400 });
  // Inside deadzone (8px out of 48px = 0.166 < 0.18) -> zero rates
  state = moveTouchPointer(state, { pointerId: 12, x: 308, y: 400 }).state;
  assert.deepEqual(getLookJoystickVector(state), { x: 0, y: 0, magnitude: 0 });
  assert.deepEqual(getLookJoystickRates(state), { yawRate: 0, pitchRate: 0 });

  // Half-way right & full-up clamping
  state = moveTouchPointer(state, { pointerId: 12, x: 396, y: 400 }).state;
  assert.deepEqual(getLookJoystickVector(state), { x: 1, y: 0, magnitude: 1 });
  assert.deepEqual(getLookJoystickThumbOffset(state, 48), { x: 48, y: 0 });
  assert.deepEqual(getLookJoystickRates(state), { yawRate: DEFAULT_LOOK_YAW_SPEED, pitchRate: 0 });

  state = moveTouchPointer(state, { pointerId: 12, x: 300, y: 352 }).state;
  assert.deepEqual(getLookJoystickVector(state), { x: 0, y: 1, magnitude: 1 });
  assert.deepEqual(getLookJoystickRates(state), { yawRate: 0, pitchRate: DEFAULT_LOOK_PITCH_SPEED });
});

test("stepLookAngles scales by dt, clamps pitch without flipping, and preserves immutability", () => {
  let state = beginLookPointer(resetTouchControls(), { pointerId: 3, originX: 200, originY: 200 });
  state = moveTouchPointer(state, { pointerId: 3, x: 248, y: 152 }).state;
  const start = { yaw: 0.5, pitch: 1.25 };
  const stepped = stepLookAngles(start, state, 0.25);
  assert.ok(stepped.yaw > 0.5);
  assert.equal(stepped.pitch, MAX_LOOK_PITCH);
  assert.deepEqual(start, { yaw: 0.5, pitch: 1.25 });

  // Pitch down clamps at -MAX_LOOK_PITCH
  state = moveTouchPointer(state, { pointerId: 3, x: 200, y: 248 }).state;
  const pitchedDown = stepLookAngles({ yaw: 0, pitch: -1.3 }, state, 0.5);
  assert.equal(pitchedDown.pitch, -MAX_LOOK_PITCH);
});

test("twin-stick multi-touch isolates left move and right look ids across release and cancel", () => {
  let state = resetTouchControls();
  state = beginMovePointer(state, { pointerId: 10, originX: 80, originY: 500 });
  // Cannot reuse pointer 10 on right look stick
  assert.equal(beginLookPointer(state, { pointerId: 10, originX: 320, originY: 500 }).look, null);
  state = beginLookPointer(state, { pointerId: 11, originX: 320, originY: 500 });

  state = moveTouchPointer(state, { pointerId: 10, x: 80, y: 452 }).state;
  state = moveTouchPointer(state, { pointerId: 11, x: 368, y: 500 }).state;
  assert.deepEqual(getJoystickVector(state), { x: 0, y: 1, magnitude: 1 });
  assert.deepEqual(getLookJoystickVector(state), { x: 1, y: 0, magnitude: 1 });

  // Ending/cancelling right look pointer stops look rates immediately while keeping left movement intact
  const releasedLook = endTouchPointer(state, 11);
  assert.equal(releasedLook.look, null);
  assert.deepEqual(getLookJoystickRates(releasedLook), { yawRate: 0, pitchRate: 0 });
  assert.deepEqual(getLookJoystickThumbOffset(releasedLook), { x: 0, y: 0 });
  assert.deepEqual(getJoystickVector(releasedLook), { x: 0, y: 1, magnitude: 1 });
});
