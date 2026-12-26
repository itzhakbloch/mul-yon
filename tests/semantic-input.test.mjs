import assert from "node:assert/strict";
import {
  DEFAULT_DEADZONE,
  DEFAULT_INPUT_MAP,
  INPUT_SOURCES,
  MAX_DEADZONE,
  REQUIRED_ACTIONS,
  SEMANTIC_ACTIONS,
  SEMANTIC_INPUT_VERSION,
  clampAxis,
  clampStick,
  describeInputMap,
  describeSemanticInput,
  getActionBindings,
  parseInputMap,
  resolveSemanticInput,
  serializeInputMap,
  validateInputMap,
  validateInputSnapshot
} from "../public/src/core/input/semantic-input.js";

const clone = value => structuredClone(value);

assert.equal(SEMANTIC_INPUT_VERSION, 1);
assert.deepEqual([...INPUT_SOURCES], ["keyboard", "touch", "gamepad", "xr"]);
assert.ok(SEMANTIC_ACTIONS.includes("interact"));
assert.ok(REQUIRED_ACTIONS.every(action => SEMANTIC_ACTIONS.includes(action)));

// ---- Default map ----
assert.deepEqual(validateInputMap(DEFAULT_INPUT_MAP), []);
assert.ok(Object.isFrozen(DEFAULT_INPUT_MAP));
assert.ok(Object.isFrozen(DEFAULT_INPUT_MAP.bindings.keyboard["move-forward"]));
const defaultActions = new Set();
for (const source of INPUT_SOURCES) {
  for (const action of Object.keys(DEFAULT_INPUT_MAP.bindings[source])) defaultActions.add(action);
}
for (const action of REQUIRED_ACTIONS) assert.ok(defaultActions.has(action));

// ---- Map validation ----
for (const mutate of [
  map => { map.extra = true; },
  map => { map.version = 2; },
  map => { map.deadzone = 1; },
  map => { map.deadzone = -0.1; },
  map => { map.bindings = "none"; },
  map => { map.bindings.arcade = {}; },
  map => { map.bindings.keyboard = {}; },
  map => { map.bindings.keyboard.teleport = ["KeyT"]; },
  map => { map.bindings.keyboard.jump = []; },
  map => { map.bindings.keyboard.jump = ["Space", "Space"]; },
  map => { map.bindings.keyboard.jump = ["KeyW"]; },
  map => { map.bindings.keyboard.jump = ["bad key!"]; },
  map => { map.bindings.keyboard.jump = ["Space", "Enter", "ShiftLeft", "ControlLeft", "AltLeft"]; },
  map => { map.bindings.touch.jump = ["pinch"]; },
  map => { map.bindings.gamepad.jump = [{ button: 32 }]; },
  map => { map.bindings.gamepad.jump = [{ button: -1 }]; },
  map => { map.bindings.gamepad["arcade-up"] = [{ axis: 1, direction: "up" }]; },
  map => { map.bindings.gamepad.jump = [{ axis: 1, direction: "negative", button: 0 }]; },
  map => { map.bindings.xr.interact = [{ input: "wand", hand: "right" }]; },
  map => { map.bindings.xr.interact = [{ input: "trigger", hand: "head" }]; },
  map => { map.bindings.xr["look-up"] = [{ input: "thumbstick", hand: "right", axis: "z", direction: "negative" }]; },
  map => { map.bindings.xr.interact = [{ input: "trigger", hand: "right", axis: "x" }]; },
  map => {
    for (const source of Object.values(map.bindings)) {
      delete source["move-forward"];
    }
  }
]) {
  const bad = clone(DEFAULT_INPUT_MAP);
  mutate(bad);
  assert.ok(validateInputMap(bad).length > 0);
}
assert.ok(validateInputMap(null).length > 0);

const conflicting = {
  version: 1,
  bindings: {
    keyboard: {
      "move-forward": ["KeyW"],
      "move-back": ["KeyS"],
      "strafe-left": ["KeyA"],
      "strafe-right": ["KeyD"],
      interact: ["KeyE"],
      menu: ["Escape"],
      jump: ["KeyW"]
    }
  }
};
assert.ok(validateInputMap(conflicting).some(error => /already bound to "move-forward"/.test(error)));

const crossSource = clone(conflicting);
crossSource.bindings.keyboard.jump = ["Space"];
crossSource.bindings.gamepad = { jump: [{ button: 0 }] };
assert.deepEqual(validateInputMap(crossSource), []);

// ---- Parse / serialize ----
const serialized = serializeInputMap(DEFAULT_INPUT_MAP);
const parsed = parseInputMap(serialized);
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.inputMap, DEFAULT_INPUT_MAP);
assert.notEqual(parsed.inputMap, DEFAULT_INPUT_MAP, "parsed map must be detached");
parsed.inputMap.bindings.keyboard.jump[0] = "Enter";
assert.equal(parseInputMap(serialized).inputMap.bindings.keyboard.jump[0], "Space");
assert.equal(parseInputMap("not json").ok, false);
assert.equal(parseInputMap(42).ok, false);
assert.equal(parseInputMap(JSON.stringify({ version: 9, bindings: {} })).ok, false);
assert.throws(() => serializeInputMap({ ...clone(DEFAULT_INPUT_MAP), version: 9 }), /Invalid semantic input map/);

// ---- Action lookup ----
const interactBindings = getActionBindings(DEFAULT_INPUT_MAP, "interact");
assert.deepEqual(interactBindings.keyboard, ["KeyE"]);
assert.deepEqual(interactBindings.xr, [{ input: "trigger", hand: "right" }]);
interactBindings.keyboard.push("KeyQ");
interactBindings.xr[0].hand = "left";
assert.deepEqual(getActionBindings(DEFAULT_INPUT_MAP, "interact").keyboard, ["KeyE"]);
assert.equal(getActionBindings(DEFAULT_INPUT_MAP, "interact").xr[0].hand, "right");
assert.equal(getActionBindings(DEFAULT_INPUT_MAP, "teleport"), null);
assert.equal(getActionBindings(null, "jump"), null);

// ---- Descriptions ----
const mapDescription = describeInputMap(DEFAULT_INPUT_MAP);
assert.ok(mapDescription.includes("4 source(s)"));
assert.ok(mapDescription.includes("deadzone 0.15"));
assert.ok(describeInputMap({}).includes("unavailable"));

// ---- Deadzone math ----
assert.equal(clampAxis(0, 0.2), 0);
assert.equal(clampAxis(0.2, 0.2), 0);
assert.equal(clampAxis(-0.2, 0.2), 0);
assert.equal(clampAxis(0.5, 0), 0.5);
assert.equal(clampAxis(1, MAX_DEADZONE), 1);
assert.equal(clampAxis(-1, DEFAULT_DEADZONE), -1);
assert.equal(clampAxis(2, DEFAULT_DEADZONE), 1);
assert.equal(clampAxis(-2, DEFAULT_DEADZONE), -1);
assert.ok(Math.abs(clampAxis(0.5, 0.25) - 1 / 3) < 1e-12);
assert.throws(() => clampAxis(NaN), TypeError);
assert.throws(() => clampAxis(Infinity), TypeError);
assert.throws(() => clampAxis(0.5, -0.1), RangeError);
assert.throws(() => clampAxis(0.5, MAX_DEADZONE + 0.01), RangeError);

assert.deepEqual(clampStick(0, 0, 0.2), { x: 0, y: 0, magnitude: 0 });
assert.deepEqual(clampStick(0.1, 0, 0.2), { x: 0, y: 0, magnitude: 0 });
const cappedStick = clampStick(3, 4, 0);
assert.equal(cappedStick.magnitude, 1);
assert.ok(Math.abs(cappedStick.x - 0.6) < 1e-12);
assert.ok(Math.abs(cappedStick.y - 0.8) < 1e-12);
const partialStick = clampStick(0.3, 0.4, 0.2);
assert.ok(Math.abs(partialStick.magnitude - 0.375) < 1e-12);
assert.ok(Math.abs(partialStick.x - 0.225) < 1e-12);
assert.ok(Math.abs(partialStick.y - 0.3) < 1e-12);
assert.throws(() => clampStick(NaN, 0), TypeError);
assert.throws(() => clampStick(0, 0, 1), RangeError);

// ---- Snapshot validation ----
assert.deepEqual(validateInputSnapshot({}), []);
assert.deepEqual(
  validateInputSnapshot({
    keyboard: ["KeyW"],
    touch: ["tap"],
    gamepad: { buttons: [true], axes: [0.5] },
    xr: [
      { input: "trigger", hand: "right", pressed: true, value: 0.5 },
      { input: "thumbstick", hand: "left", axis: "y", value: -0.5 }
    ]
  }),
  []
);
for (const badSnapshot of [
  null,
  { extra: true },
  { keyboard: "KeyW" },
  { keyboard: ["bad key!"] },
  { keyboard: ["KeyW", "KeyW"] },
  { touch: ["pinch"] },
  { gamepad: { buttons: [1] } },
  { gamepad: { axes: ["x"] } },
  { gamepad: { trigger: true } },
  { gamepad: { buttons: new Array(33).fill(false) } },
  { xr: [{ input: "trigger", hand: "right" }] },
  { xr: [{ input: "trigger", hand: "right", pressed: true, value: 2 }] },
  { xr: [{ input: "thumbstick", hand: "left", axis: "z", value: 0.5 }] },
  { xr: [{ input: "thumbstick", hand: "left", axis: "y" }] },
  {
    xr: [
      { input: "trigger", hand: "right", pressed: true },
      { input: "trigger", hand: "right", pressed: false }
    ]
  },
  { keyboard: new Array(65).fill("Space") }
]) {
  assert.ok(validateInputSnapshot(badSnapshot).length > 0);
}

// ---- Resolution ----
const keyboardOnly = {
  version: 1,
  bindings: {
    keyboard: {
      "move-forward": ["KeyW"],
      "move-back": ["KeyS"],
      "strafe-left": ["KeyA"],
      "strafe-right": ["KeyD"],
      interact: ["KeyE"],
      menu: ["Escape"]
    }
  }
};
assert.deepEqual(validateInputMap(keyboardOnly), []);

const idle = resolveSemanticInput(keyboardOnly, {});
assert.equal(idle.ok, true);
assert.equal(idle.code, "resolved");
assert.equal(idle.deadzone, DEFAULT_DEADZONE);
assert.equal(idle.actions["move-forward"].active, false);
assert.deepEqual(idle.movement, { x: 0, y: 0, magnitude: 0 });
assert.equal(idle.actions["menu"].value, 0);

const forward = resolveSemanticInput(keyboardOnly, { keyboard: ["KeyW"] });
assert.equal(forward.actions["move-forward"].active, true);
assert.equal(forward.actions["move-forward"].value, 1);
assert.deepEqual(forward.movement, { x: 0, y: 1, magnitude: 1 });

const diagonal = resolveSemanticInput(keyboardOnly, { keyboard: ["KeyW", "KeyD"] });
assert.deepEqual(diagonal.movement, { x: 0.7071, y: 0.7071, magnitude: 1 });

const mixed = clone(keyboardOnly);
mixed.deadzone = 0.25;
mixed.bindings.touch = { interact: ["tap"], menu: ["double-tap"] };
mixed.bindings.gamepad = {
  jump: [{ button: 0 }],
  "arcade-up": [{ axis: 1, direction: "negative" }],
  "arcade-down": [{ axis: 1, direction: "positive" }]
};
mixed.bindings.xr = {
  interact: [{ input: "trigger", hand: "right" }],
  "look-up": [{ input: "thumbstick", hand: "left", axis: "y", direction: "negative" }]
};
assert.deepEqual(validateInputMap(mixed), []);

const analog = resolveSemanticInput(mixed, { gamepad: { axes: [0, -0.5] } });
assert.equal(analog.actions["arcade-up"].active, true);
assert.equal(analog.actions["arcade-up"].value, 0.3333);
assert.equal(analog.actions["arcade-down"].value, 0);

const insideDeadzone = resolveSemanticInput(mixed, { gamepad: { axes: [0, -0.2] } });
assert.equal(insideDeadzone.actions["arcade-up"].value, 0);

const gamepadButton = resolveSemanticInput(mixed, { gamepad: { buttons: [true] } });
assert.equal(gamepadButton.actions.jump.value, 1);

const xrAnalog = resolveSemanticInput(mixed, {
  xr: [{ input: "thumbstick", hand: "left", axis: "y", value: -0.5 }]
});
assert.equal(xrAnalog.actions["look-up"].value, 0.3333);

const xrButton = resolveSemanticInput(mixed, {
  xr: [{ input: "trigger", hand: "right", pressed: true, value: 0.5 }]
});
assert.equal(xrButton.actions.interact.value, 0.5);

const combined = resolveSemanticInput(mixed, {
  keyboard: ["KeyE"],
  xr: [{ input: "trigger", hand: "right", pressed: true, value: 0.5 }]
});
assert.equal(combined.actions.interact.value, 1);

const released = resolveSemanticInput(mixed, {
  xr: [{ input: "trigger", hand: "right", pressed: false, value: 0.9 }]
});
assert.equal(released.actions.interact.value, 0);

const touch = resolveSemanticInput(mixed, { touch: ["tap"] });
assert.equal(touch.actions.interact.value, 1);

const invalidMap = resolveSemanticInput({}, {});
assert.equal(invalidMap.ok, false);
assert.equal(invalidMap.code, "invalid-map");
assert.ok(invalidMap.error.length > 0);
assert.deepEqual(invalidMap.movement, { x: 0, y: 0, magnitude: 0 });

const invalidSnapshot = resolveSemanticInput(keyboardOnly, { keyboard: ["bad key!"] });
assert.equal(invalidSnapshot.ok, false);
assert.equal(invalidSnapshot.code, "invalid-snapshot");
assert.ok(invalidSnapshot.error.length > 0);

// Resolution never mutates its inputs.
const mapBefore = clone(DEFAULT_INPUT_MAP);
const snapshot = {
  keyboard: ["KeyW", "KeyD"],
  gamepad: { axes: [0.4, -0.6] },
  xr: [{ input: "trigger", hand: "right", pressed: true }]
};
const snapshotBefore = clone(snapshot);
resolveSemanticInput(DEFAULT_INPUT_MAP, snapshot);
assert.deepEqual(DEFAULT_INPUT_MAP, mapBefore);
assert.deepEqual(snapshot, snapshotBefore);

// ---- Result descriptions ----
assert.ok(describeSemanticInput(forward).includes("move-forward"));
assert.ok(describeSemanticInput(idle).includes("no active actions"));
assert.ok(describeSemanticInput(invalidMap).includes("unavailable"));
assert.ok(describeSemanticInput({}).includes("unavailable"));

console.log(
  "Semantic input tests OK: binding-map schema and conflicts, deadzone clamping, touch/gamepad/XR snapshot resolution, and input immutability."
);
