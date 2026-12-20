import { clampInspectRotation } from "./prop-inspector.js";

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Accumulates continuous, un-snapped inspect rotation degrees, clamps them to
 * the prop's rotation limits, and returns both the raw accumulator and the
 * snapped display angles. Keeping the raw degrees separate prevents small
 * drags from rounding back to the previous snap step and stalling.
 */
export function stepInspectRotation(raw, limits, pitchDeltaDegrees = 0, yawDeltaDegrees = 0) {
  if (!limits) throw new TypeError("limits are required.");
  const rawPitch = finiteOr(raw?.pitch, 0) + finiteOr(pitchDeltaDegrees, 0);
  const rawYaw = finiteOr(raw?.yaw, 0) + finiteOr(yawDeltaDegrees, 0);
  // Clamp the accumulator itself so dragging past a limit does not build up
  // dead travel that has to be unwound before the prop starts moving back.
  const clampedRawPitch = Math.max(limits.minPitch, Math.min(limits.maxPitch, rawPitch));
  const clampedRawYaw = Math.max(limits.minYaw, Math.min(limits.maxYaw, rawYaw));
  const display = clampInspectRotation(limits, { pitch: clampedRawPitch, yaw: clampedRawYaw });
  return {
    rawPitch: clampedRawPitch,
    rawYaw: clampedRawYaw,
    pitch: display.pitch,
    yaw: display.yaw,
    clamped: display.clamped,
    snapped: display.snapped
  };
}
