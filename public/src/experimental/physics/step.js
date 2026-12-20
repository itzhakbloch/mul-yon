/**
 * Deterministic fixed-timestep accumulator.
 * Pure, zero-dependency, no DOM.
 */

import { assertFinite, assertPositive, clamp } from './math.js';

const DEFAULT_FIXED_DT = 1 / 60;
const DEFAULT_MAX_FRAME_DT = 0.1;
const DEFAULT_MAX_SUBSTEPS = 8;

export function createFixedStepper(options = {}) {
  const fixedDt = options.fixedDt ?? DEFAULT_FIXED_DT;
  const maxFrameDt = options.maxFrameDt ?? DEFAULT_MAX_FRAME_DT;
  const maxSubsteps = options.maxSubsteps ?? DEFAULT_MAX_SUBSTEPS;

  assertPositive(fixedDt, 'fixedDt');
  assertPositive(maxFrameDt, 'maxFrameDt');
  if (!Number.isInteger(maxSubsteps) || maxSubsteps < 1) {
    throw new RangeError('maxSubsteps must be an integer >= 1');
  }

  return {
    fixedDt,
    maxFrameDt,
    maxSubsteps,
    accumulator: 0,
    elapsed: 0,
    frameCount: 0,
    stepCount: 0,
    lastFrameDt: 0,
    lastSteps: 0,
    lastDroppedTime: 0,
  };
}

/**
 * Advance the accumulator by frameDt and run fixed steps.
 *
 * @param {object} state - stepper state from createFixedStepper
 * @param {number} frameDt - seconds since last frame
 * @param {(dt: number, stepInfo: object) => void} stepFn - fixed-step callback
 * @returns {object} frame result including interpolation alpha in [0, 1)
 */
export function advanceStepper(state, frameDt, stepFn) {
  if (!state || typeof state !== 'object') {
    throw new TypeError('state must be a stepper object');
  }
  if (typeof stepFn !== 'function') {
    throw new TypeError('stepFn must be a function');
  }
  assertFinite(frameDt, 'frameDt');
  if (frameDt < 0) {
    throw new RangeError('frameDt must be >= 0');
  }

  const clampedFrameDt = clamp(frameDt, 0, state.maxFrameDt, 'frameDt');
  state.accumulator += clampedFrameDt;
  state.elapsed += clampedFrameDt;
  state.frameCount += 1;
  state.lastFrameDt = clampedFrameDt;
  state.lastSteps = 0;
  state.lastDroppedTime = 0;

  let steps = 0;
  while (state.accumulator + 1e-9 >= state.fixedDt && steps < state.maxSubsteps) {
    state.accumulator -= state.fixedDt;
    if (state.accumulator < 0 && state.accumulator > -1e-9) state.accumulator = 0;
    steps += 1;
    state.stepCount += 1;
    state.lastSteps = steps;
    stepFn(state.fixedDt, {
      fixedDt: state.fixedDt,
      stepIndex: steps - 1,
      totalStepsThisFrame: undefined,
      elapsed: state.elapsed,
      stepCount: state.stepCount,
    });
  }

  // Prevent spiral of death: drop leftover accumulated time if we hit the cap.
  let droppedTime = 0;
  if (state.accumulator + 1e-9 >= state.fixedDt && steps >= state.maxSubsteps) {
    droppedTime = state.accumulator;
    state.accumulator = 0;
  }
  state.lastDroppedTime = droppedTime;

  const alpha = state.fixedDt > 0 ? clamp(state.accumulator / state.fixedDt, 0, 0.999999999, 'alpha') : 0;
  return {
    frameDt: clampedFrameDt,
    fixedDt: state.fixedDt,
    steps,
    droppedTime,
    accumulator: state.accumulator,
    alpha,
    elapsed: state.elapsed,
    stepCount: state.stepCount,
  };
}

export function resetStepper(state) {
  if (!state || typeof state !== 'object') {
    throw new TypeError('state must be a stepper object');
  }
  state.accumulator = 0;
  state.elapsed = 0;
  state.frameCount = 0;
  state.stepCount = 0;
  state.lastFrameDt = 0;
  state.lastSteps = 0;
  state.lastDroppedTime = 0;
  return state;
}

export function interpolateScalar(previous, current, alpha) {
  assertFinite(previous, 'previous');
  assertFinite(current, 'current');
  assertFinite(alpha, 'alpha');
  return previous + (current - previous) * alpha;
}

export function interpolateVec3(previous, current, alpha) {
  if (!previous || !current) {
    throw new TypeError('previous and current vectors are required');
  }
  return {
    x: interpolateScalar(previous.x, current.x, alpha),
    y: interpolateScalar(previous.y, current.y, alpha),
    z: interpolateScalar(previous.z, current.z, alpha),
  };
}
