// Multi-touch mobile control state for the browser shell.
// Pure and platform-neutral: no DOM, Pointer Events, WebXR, storage, or
// network. The shell forwards pointer ids and coordinates; this module tracks
// one movement joystick and one look-drag pointer, applies the shared
// semantic-input deadzone math, and returns fresh immutable state.

import { clampStick } from "./semantic-input.js";

export const MOBILE_CONTROLS_VERSION = 1;
export const DEFAULT_JOYSTICK_RADIUS = 48;
export const DEFAULT_JOYSTICK_DEADZONE = 0.18;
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

export function resetTouchControls() {
  return { version: MOBILE_CONTROLS_VERSION, move: null, look: null };
}

function normalizeState(state) {
  if (!isPlainObject(state) || state.version !== MOBILE_CONTROLS_VERSION) return resetTouchControls();
  const normalized = resetTouchControls();
  if (
    isPlainObject(state.move) &&
    isPointerId(state.move.pointerId) &&
    isFiniteNumber(state.move.originX) &&
    isFiniteNumber(state.move.originY) &&
    isFiniteNumber(state.move.x) &&
    isFiniteNumber(state.move.y)
  ) {
    normalized.move = {
      pointerId: state.move.pointerId,
      originX: state.move.originX,
      originY: state.move.originY,
      x: state.move.x,
      y: state.move.y
    };
  }
  if (
    isPlainObject(state.look) &&
    isPointerId(state.look.pointerId) &&
    isFiniteNumber(state.look.x) &&
    isFiniteNumber(state.look.y)
  ) {
    normalized.look = { pointerId: state.look.pointerId, x: state.look.x, y: state.look.y };
  }
  if (normalized.move && normalized.look && normalized.move.pointerId === normalized.look.pointerId) {
    normalized.look = null;
  }
  return normalized;
}

/**
 * Claim a pointer for the movement joystick. `originX/originY` is the visual
 * stick center; `x/y` default to it so touching the base starts at rest.
 */
export function beginMovePointer(state, pointer) {
  const next = normalizeState(state);
  if (!isPlainObject(pointer)) return next;
  const { pointerId, originX, originY } = pointer;
  const x = pointer.x === undefined ? originX : pointer.x;
  const y = pointer.y === undefined ? originY : pointer.y;
  if (!isPointerId(pointerId) || !isFiniteNumber(originX) || !isFiniteNumber(originY) || !isFiniteNumber(x) || !isFiniteNumber(y)) {
    return next;
  }
  if (next.move || next.look?.pointerId === pointerId) return next;
  next.move = { pointerId, originX, originY, x, y };
  return next;
}

/** Claim a pointer for camera look-drag. */
export function beginLookPointer(state, pointer) {
  const next = normalizeState(state);
  if (!isPlainObject(pointer)) return next;
  const { pointerId, x, y } = pointer;
  if (!isPointerId(pointerId) || !isFiniteNumber(x) || !isFiniteNumber(y)) return next;
  if (next.look || next.move?.pointerId === pointerId) return next;
  next.look = { pointerId, x, y };
  return next;
}

/**
 * Update whichever pointer is active. Returns `{ state, look }`, where `look`
 * is the clamped incremental drag delta for the look pointer (or null).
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

/**
 * Movement intent from the joystick: `x` is right, `y` is forward, magnitude is
 * 0-1 after radial deadzone rescaling. Returns zeros when no pointer is active.
 */
export function getJoystickVector(
  state,
  { radius = DEFAULT_JOYSTICK_RADIUS, deadzone = DEFAULT_JOYSTICK_DEADZONE } = {}
) {
  const normalized = normalizeState(state);
  const zero = { x: 0, y: 0, magnitude: 0 };
  if (!normalized.move || !isFiniteNumber(radius) || radius <= 0) return zero;
  const effectiveDeadzone =
    isFiniteNumber(deadzone) && deadzone >= 0 && deadzone <= 0.9 ? deadzone : DEFAULT_JOYSTICK_DEADZONE;
  const rawX = (normalized.move.x - normalized.move.originX) / radius;
  const rawY = (normalized.move.originY - normalized.move.y) / radius;
  const vector = clampStick(rawX, rawY, effectiveDeadzone);
  return { x: round4(vector.x), y: round4(vector.y), magnitude: round4(vector.magnitude) };
}

/** Visual thumb offset in pixels, clamped to the joystick radius. */
export function getJoystickThumbOffset(state, radius = DEFAULT_JOYSTICK_RADIUS) {
  const normalized = normalizeState(state);
  if (!normalized.move || !isFiniteNumber(radius) || radius <= 0) return { x: 0, y: 0 };
  const dx = normalized.move.x - normalized.move.originX;
  const dy = normalized.move.y - normalized.move.originY;
  const distance = Math.hypot(dx, dy);
  if (distance <= radius || distance === 0) return { x: round4(dx), y: round4(dy) };
  const scale = radius / distance;
  return { x: round4(dx * scale), y: round4(dy * scale) };
}
