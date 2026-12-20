/**
 * Deterministic math guards and helpers for the physics kernel.
 * Pure, zero-dependency, no DOM.
 */

export const EPSILON = 1e-6;
export const TAU = Math.PI * 2;

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function assertFinite(value, label = 'value') {
  if (!isFiniteNumber(value)) {
    throw new TypeError(`${label} must be a finite number`);
  }
  return value;
}

export function assertNonNegative(value, label = 'value') {
  assertFinite(value, label);
  if (value < 0) {
    throw new RangeError(`${label} must be >= 0`);
  }
  return value;
}

export function assertPositive(value, label = 'value') {
  assertFinite(value, label);
  if (value <= 0) {
    throw new RangeError(`${label} must be > 0`);
  }
  return value;
}

export function clamp(value, min, max, label = 'value') {
  assertFinite(value, label);
  assertFinite(min, 'min');
  assertFinite(max, 'max');
  if (min > max) {
    throw new RangeError('min must be <= max');
  }
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clamp01(value, label = 'value') {
  return clamp(value, 0, 1, label);
}

export function lerp(a, b, t) {
  assertFinite(a, 'a');
  assertFinite(b, 'b');
  assertFinite(t, 't');
  return a + (b - a) * t;
}

export function lerpClamped(a, b, t) {
  return lerp(a, b, clamp01(t, 't'));
}

/**
 * Wrap an angle (radians) to the shortest signed delta in [-PI, PI].
 */
export function wrapAngle(angle) {
  assertFinite(angle, 'angle');
  let a = angle % TAU;
  if (a > Math.PI) a -= TAU;
  if (a < -Math.PI) a += TAU;
  // Normalize -PI to PI for a stable canonical range.
  if (Object.is(a, -Math.PI)) return Math.PI;
  return a;
}

export function shortestAngleDelta(from, to) {
  return wrapAngle(assertFinite(to, 'to') - assertFinite(from, 'from'));
}

export function lerpAngle(from, to, t) {
  return wrapAngle(assertFinite(from, 'from') + shortestAngleDelta(from, to) * assertFinite(t, 't'));
}

export function approxEqual(a, b, epsilon = EPSILON) {
  assertFinite(a, 'a');
  assertFinite(b, 'b');
  assertFinite(epsilon, 'epsilon');
  return Math.abs(a - b) <= epsilon;
}

export function safeNormalize2(x, z, fallbackX = 0, fallbackZ = 0) {
  assertFinite(x, 'x');
  assertFinite(z, 'z');
  const lenSq = x * x + z * z;
  if (lenSq <= EPSILON * EPSILON) {
    return { x: fallbackX, z: fallbackZ, length: 0 };
  }
  const len = Math.sqrt(lenSq);
  return { x: x / len, z: z / len, length: len };
}

export function safeNormalize3(x, y, z, fallbackX = 0, fallbackY = 0, fallbackZ = 0) {
  assertFinite(x, 'x');
  assertFinite(y, 'y');
  assertFinite(z, 'z');
  const lenSq = x * x + y * y + z * z;
  if (lenSq <= EPSILON * EPSILON) {
    return { x: fallbackX, y: fallbackY, z: fallbackZ, length: 0 };
  }
  const len = Math.sqrt(lenSq);
  return { x: x / len, y: y / len, z: z / len, length: len };
}

export function dot2(ax, az, bx, bz) {
  return ax * bx + az * bz;
}

export function length2(x, z) {
  return Math.sqrt(x * x + z * z);
}

export function clampMagnitude2(x, z, maxLength) {
  assertFinite(x, 'x');
  assertFinite(z, 'z');
  assertNonNegative(maxLength, 'maxLength');
  const len = length2(x, z);
  if (len <= maxLength || len <= EPSILON) {
    return { x, z, length: len, clamped: false };
  }
  const scale = maxLength / len;
  return { x: x * scale, z: z * scale, length: maxLength, clamped: true };
}

export function snapToZero(value, epsilon = EPSILON) {
  assertFinite(value, 'value');
  return Math.abs(value) <= epsilon ? 0 : value;
}

export function finiteOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}
