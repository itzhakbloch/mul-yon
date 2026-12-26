import assert from "node:assert/strict";
import test from "node:test";

import { readVehicleKeyIntent } from "../public/src/core/app/input-controller.js";
import {
  createSubmarineState,
  stepSubmarine
} from "../public/src/vehicles/submarine-controller.js";

const keys = (...codes) => new Set(codes);

test("submarine ascent keys Space and R both command a positive dive intent", () => {
  assert.equal(readVehicleKeyIntent(keys("Space")).dive, 1);
  assert.equal(readVehicleKeyIntent(keys("KeyR")).dive, 1);
  assert.equal(readVehicleKeyIntent(keys()).dive, 0);
});

test("submarine dive keys Shift, Q, and Ctrl all command a negative dive intent", () => {
  for (const code of ["ShiftLeft", "ShiftRight", "KeyQ", "ControlLeft"]) {
    assert.equal(readVehicleKeyIntent(keys(code)).dive, -1, code);
  }
  // Opposing keys cancel instead of latching.
  assert.equal(readVehicleKeyIntent(keys("Space", "ShiftLeft")).dive, 0);
});

test("the Space/R intent raises the submarine toward maxY and stays clamped there", () => {
  const maxY = -0.6;
  let state = createSubmarineState({ y: -18 });
  const startY = state.y;
  for (let i = 0; i < 400; i += 1) {
    const intent = readVehicleKeyIntent(keys("Space"));
    state = stepSubmarine(state, { dive: intent.dive }, { maxY, minY: -40 }, 0.1);
  }
  assert.ok(state.y > startY, `expected ascent, got ${startY} -> ${state.y}`);
  assert.equal(state.y, maxY, "held ascent settles exactly on the ceiling");
  assert.ok(state.verticalSpeed <= 0, "ceiling clamps upward velocity");

  const rIntent = readVehicleKeyIntent(keys("KeyR"));
  const fromCeiling = stepSubmarine({ ...state, y: maxY - 3 }, { dive: rIntent.dive }, { maxY, minY: -40 }, 0.1);
  assert.ok(fromCeiling.y > maxY - 3, "KeyR also ascends");
});

test("dive intent lowers the submarine after the ballast settles", () => {
  let state = createSubmarineState({ y: -6 });
  for (let i = 0; i < 300; i += 1) {
    const intent = readVehicleKeyIntent(keys("ShiftLeft"));
    state = stepSubmarine(state, { dive: intent.dive }, { maxY: -0.6, minY: -40 }, 0.1);
  }
  assert.ok(state.y < -6, `expected descent, got ${state.y}`);
});
