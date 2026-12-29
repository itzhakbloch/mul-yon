// Multi-touch mobile twin-stick control state for the browser shell.
// Pure and platform-neutral: no DOM, Pointer Events, WebXR, storage, or
// network. The shell forwards pointer ids and coordinates; this module tracks
// independent movement and look joysticks, applies the shared semantic-input
// deadzone math, and returns fresh immutable state.

import { clampStick } from "./semantic-input.js";

export const MOBILE_CONTROLS_VERSION = 1;
export const DEFAULT_JOYSTICK_RADIUS = 48;
export const DEFAULT_JOYSTICK_DEADZONE = 0.18;
export const DEFAULT_LOOK_YAW_SPEED = 2.1;
export const DEFAULT_LOOK_PITCH_SPEED = 1.4;
export const DEFAULT_THREE_TOUCH_LOOK_GAIN = 840;
export const MAX_TOUCH_LOOK_DELTA_SEC = 0.05;
export const MAX_LOOK_PITCH = 1.35;
export const MAX_LOOK_DELTA = 240;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isPointerId(value) {
  return Number.isInteger(value) && value >= 0;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function clampLookDelta(value) {
  return Math.max(-MAX_LOOK_DELTA, Math.min(MAX_LOOK_DELTA, value));
}

function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function resetTouchControls() {
  return { version: MOBILE_CONTROLS_VERSION, move: null, look: null };
}

function normalizeStickEntry(entry) {
  if (!isPlainObject(entry) || !isPointerId(entry.pointerId) || !isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) {
    return null;
  }
  const originX = entry.originX === undefined ? entry.x : entry.originX;
  const originY = entry.originY === undefined ? entry.y : entry.originY;
  if (!isFiniteNumber(originX) || !isFiniteNumber(originY)) return null;
  return { pointerId: entry.pointerId, originX, originY, x: entry.x, y: entry.y };
}

function normalizeState(state) {
  if (!isPlainObject(state) || state.version !== MOBILE_CONTROLS_VERSION) return resetTouchControls();
  const normalized = resetTouchControls();
  normalized.move = normalizeStickEntry(state.move);
  normalized.look = normalizeStickEntry(state.look);
  if (normalized.move && normalized.look && normalized.move.pointerId === normalized.look.pointerId) {
    normalized.look = null;
  }
  return normalized;
}

function beginStickPointer(state, slot, pointer) {
  const next = normalizeState(state);
  const otherSlot = slot === "move" ? "look" : "move";
  if (!isPlainObject(pointer)) return next;
  const { pointerId } = pointer;
  const originX = pointer.originX === undefined ? pointer.x : pointer.originX;
  const originY = pointer.originY === undefined ? pointer.y : pointer.originY;
  const x = pointer.x === undefined ? originX : pointer.x;
  const y = pointer.y === undefined ? originY : pointer.y;
  if (!isPointerId(pointerId) || !isFiniteNumber(originX) || !isFiniteNumber(originY) || !isFiniteNumber(x) || !isFiniteNumber(y)) {
    return next;
  }
  if (next[slot] || next[otherSlot]?.pointerId === pointerId) return next;
  next[slot] = { pointerId, originX, originY, x, y };
  return next;
}

/**
 * Claim a pointer for the left movement joystick. `originX/originY` is the
 * visual stick center; `x/y` default to it so touching the base starts at rest.
 */
export function beginMovePointer(state, pointer) {
  return beginStickPointer(state, "move", pointer);
}

/** Claim a pointer for the right look joystick. */
export function beginLookPointer(state, pointer) {
  return beginStickPointer(state, "look", pointer);
}

/**
 * Update whichever pointer is active. Returns `{ state, look }`, where `look`
 * is the clamped incremental pointer delta for the look pointer (or null).
 */
export function moveTouchPointer(state, pointer) {
  const next = normalizeState(state);
  if (!isPlainObject(pointer) || !isPointerId(pointer.pointerId) || !isFiniteNumber(pointer.x) || !isFiniteNumber(pointer.y)) {
    return { state: next, look: null };
  }
  if (next.move && next.move.pointerId === pointer.pointerId) {
    next.move = { ...next.move, x: pointer.x, y: pointer.y };
    return { state: next, look: null };
  }
  if (next.look && next.look.pointerId === pointer.pointerId) {
    const dx = clampLookDelta(pointer.x - next.look.x);
    const dy = clampLookDelta(pointer.y - next.look.y);
    next.look = { ...next.look, x: pointer.x, y: pointer.y };
    return { state: next, look: dx === 0 && dy === 0 ? null : { dx, dy } };
  }
  return { state: next, look: null };
}

/** Release the matching pointer id; other active pointers are preserved. */
export function endTouchPointer(state, pointerId) {
  const next = normalizeState(state);
  if (!isPointerId(pointerId)) return next;
  if (next.move?.pointerId === pointerId) next.move = null;
  if (next.look?.pointerId === pointerId) next.look = null;
  return next;
}

function resolveStickVector(stick, { radius = DEFAULT_JOYSTICK_RADIUS, deadzone = DEFAULT_JOYSTICK_DEADZONE } = {}) {
  const zero = { x: 0, y: 0, magnitude: 0 };
  if (!stick || !isFiniteNumber(radius) || radius <= 0) return zero;
  const effectiveDeadzone =
    isFiniteNumber(deadzone) && deadzone >= 0 && deadzone <= 0.9 ? deadzone : DEFAULT_JOYSTICK_DEADZONE;
  const rawX = (stick.x - stick.originX) / radius;
  const rawY = (stick.originY - stick.y) / radius;
  const vector = clampStick(rawX, rawY, effectiveDeadzone);
  return { x: round4(vector.x), y: round4(vector.y), magnitude: round4(vector.magnitude) };
}

function resolveThumbOffset(stick, radius = DEFAULT_JOYSTICK_RADIUS) {
  if (!stick || !isFiniteNumber(radius) || radius <= 0) return { x: 0, y: 0 };
  const dx = stick.x - stick.originX;
  const dy = stick.y - stick.originY;
  const distance = Math.hypot(dx, dy);
  if (distance <= radius || distance === 0) return { x: round4(dx), y: round4(dy) };
  const scale = radius / distance;
  return { x: round4(dx * scale), y: round4(dy * scale) };
}

/**
 * Movement intent from the left joystick: `x` is right, `y` is forward,
 * magnitude is 0-1 after radial deadzone rescaling.
 */
export function getJoystickVector(state, options) {
  return resolveStickVector(normalizeState(state).move, options);
}

/** Look intent from the right joystick: `x` is right, `y` is look-up, magnitude 0-1. */
export function getLookJoystickVector(state, options) {
  return resolveStickVector(normalizeState(state).look, options);
}

/** Left stick visual thumb offset in pixels, clamped to the joystick radius. */
export function getJoystickThumbOffset(state, radius = DEFAULT_JOYSTICK_RADIUS) {
  return resolveThumbOffset(normalizeState(state).move, radius);
}

/** Right look stick visual thumb offset in pixels, clamped to the joystick radius. */
export function getLookJoystickThumbOffset(state, radius = DEFAULT_JOYSTICK_RADIUS) {
  return resolveThumbOffset(normalizeState(state).look, radius);
}

/** Continuous camera angular rates (rad/s) driven by the right look joystick. */
export function getLookJoystickRates(
  state,
  {
    radius = DEFAULT_JOYSTICK_RADIUS,
    deadzone = DEFAULT_JOYSTICK_DEADZONE,
    yawSpeed = DEFAULT_LOOK_YAW_SPEED,
    pitchSpeed = DEFAULT_LOOK_PITCH_SPEED
  } = {}
) {
  const vector = getLookJoystickVector(state, { radius, deadzone });
  const safeYawSpeed = isFiniteNumber(yawSpeed) && yawSpeed >= 0 ? yawSpeed : DEFAULT_LOOK_YAW_SPEED;
  const safePitchSpeed = isFiniteNumber(pitchSpeed) && pitchSpeed >= 0 ? pitchSpeed : DEFAULT_LOOK_PITCH_SPEED;
  return {
    yawRate: round4(vector.x * safeYawSpeed),
    pitchRate: round4(vector.y * safePitchSpeed)
  };
}

/** Advance yaw and pitch over `deltaSeconds`, clamping pitch so the camera never flips. */
export function stepLookAngles(
  angles,
  state,
  deltaSeconds,
  {
    radius = DEFAULT_JOYSTICK_RADIUS,
    deadzone = DEFAULT_JOYSTICK_DEADZONE,
    yawSpeed = DEFAULT_LOOK_YAW_SPEED,
    pitchSpeed = DEFAULT_LOOK_PITCH_SPEED,
    maxPitch = MAX_LOOK_PITCH
  } = {}
) {
  const currentYaw = isFiniteNumber(angles?.yaw) ? angles.yaw : 0;
  const safeMaxPitch = isFiniteNumber(maxPitch) && maxPitch > 0 ? maxPitch : MAX_LOOK_PITCH;
  const currentPitch = clampNumber(isFiniteNumber(angles?.pitch) ? angles.pitch : 0, -safeMaxPitch, safeMaxPitch);
  if (!isFiniteNumber(deltaSeconds) || deltaSeconds <= 0) {
    return { yaw: currentYaw, pitch: currentPitch };
  }
  const { yawRate, pitchRate } = getLookJoystickRates(state, { radius, deadzone, yawSpeed, pitchSpeed });
  return {
    yaw: currentYaw + yawRate * deltaSeconds,
    pitch: clampNumber(currentPitch + pitchRate * deltaSeconds, -safeMaxPitch, safeMaxPitch)
  };
}

/**
 * Convert continuous look-stick angular rates (rad/s) into frame-rate-independent
 * Three.js look deltas scaled by clamped `deltaSeconds`.
 * Defaults to 1/60s when omitted so legacy callers match the 60Hz feel exactly.
 */
export function scaleTouchLookRates(rates, deltaSeconds, gain = DEFAULT_THREE_TOUCH_LOOK_GAIN) {
  const dt = deltaSeconds === undefined ? 1 / 60 : deltaSeconds;
  if (!isFiniteNumber(dt) || dt <= 0) return { lookX: 0, lookY: 0 };
  const clampedDt = Math.min(dt, MAX_TOUCH_LOOK_DELTA_SEC);
  const safeGain = isFiniteNumber(gain) && gain >= 0 ? gain : DEFAULT_THREE_TOUCH_LOOK_GAIN;
  const yawRate = isFiniteNumber(rates?.yawRate) ? rates.yawRate : 0;
  const pitchRate = isFiniteNumber(rates?.pitchRate) ? rates.pitchRate : 0;
  const lookX = yawRate * safeGain * clampedDt;
  const lookY = -pitchRate * safeGain * clampedDt;
  return {
    lookX: lookX === 0 ? 0 : lookX,
    lookY: lookY === 0 ? 0 : lookY
  };
}

/** Return true if `pointerId` is already owned by the move or look joystick. */
export function isTouchPointerClaimed(state, pointerId) {
  if (!isPointerId(pointerId)) return false;
  return Boolean(state?.move?.pointerId === pointerId || state?.look?.pointerId === pointerId);
}

/** Return true when `clientX` falls on the right half of `rect`. */
export function isRightHalfCanvasTouch(clientX, rect) {
  if (!isFiniteNumber(clientX) || !rect || !isFiniteNumber(rect.left) || !isFiniteNumber(rect.width) || rect.width <= 0) {
    return false;
  }
  return clientX >= rect.left + rect.width * 0.5;
}

/** Fresh idle canvas-drag look state. */
export function createCanvasDragState() {
  return { active: false, pointerId: null, pointerType: null, lastX: 0, lastY: 0 };
}

/**
 * Begin a relative camera-look drag on the canvas.
 * Touch pointers are accepted only when unclaimed by either joystick and
 * (when `rect` is provided) started on the right half of the canvas.
 */
export function beginCanvasDrag(dragState, touchState, pointer) {
  const current = isPlainObject(dragState) && dragState.active ? dragState : createCanvasDragState();
  if (current.active || !isPlainObject(pointer)) return current;
  const { pointerId, x, y, pointerType = "mouse", rect = null } = pointer;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) return current;
  if (pointerType === "touch") {
    if (!isPointerId(pointerId)) return current;
    if (isTouchPointerClaimed(touchState, pointerId)) return current;
    if (rect !== null && !isRightHalfCanvasTouch(x, rect)) return current;
  }
  return {
    active: true,
    pointerId: isPointerId(pointerId) ? pointerId : null,
    pointerType: typeof pointerType === "string" ? pointerType : "mouse",
    lastX: x,
    lastY: y
  };
}

/** Advance an active canvas drag, ignoring unrelated pointers and clamping large jumps. */
export function moveCanvasDrag(dragState, pointer) {
  if (!isPlainObject(dragState) || !dragState.active || !isPlainObject(pointer)) {
    return { state: dragState, delta: null };
  }
  const { pointerId, x, y } = pointer;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
    return { state: dragState, delta: null };
  }
  if (dragState.pointerId !== null && pointerId !== dragState.pointerId) {
    return { state: dragState, delta: null };
  }
  const dx = clampLookDelta(x - dragState.lastX);
  const dy = clampLookDelta(y - dragState.lastY);
  const next = { ...dragState, lastX: x, lastY: y };
  return { state: next, delta: dx === 0 && dy === 0 ? null : { dx, dy } };
}

/** End the active canvas drag only when the matching pointer finishes (or no id is supplied). */
export function endCanvasDrag(dragState, pointerId) {
  if (!isPlainObject(dragState) || !dragState.active) {
    return dragState;
  }
  if (pointerId !== undefined && dragState.pointerId !== null && dragState.pointerId !== pointerId) {
    return dragState;
  }
  return createCanvasDragState();
}
