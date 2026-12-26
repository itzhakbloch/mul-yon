// Semantic input action mapper.
// Pure and platform-neutral: no DOM, event listeners, Gamepad API, WebXR API,
// storage, or network access. The browser shell reads raw devices and passes
// plain snapshots here; this module validates declarative binding maps,
// clamps analog deadzones, and resolves semantic action state.

export const SEMANTIC_INPUT_VERSION = 1;
export const INPUT_SOURCES = Object.freeze(["keyboard", "touch", "gamepad", "xr"]);
export const SEMANTIC_ACTIONS = Object.freeze([
  "move-forward",
  "move-back",
  "strafe-left",
  "strafe-right",
  "look-up",
  "look-down",
  "turn-left",
  "turn-right",
  "jump",
  "interact",
  "menu",
  "companion",
  "pause",
  "arcade-up",
  "arcade-down",
  "arcade-left",
  "arcade-right",
  "arcade-primary",
  "arcade-secondary"
]);
export const REQUIRED_ACTIONS = Object.freeze([
  "move-forward",
  "move-back",
  "strafe-left",
  "strafe-right",
  "interact",
  "menu"
]);
export const TOUCH_GESTURES = Object.freeze([
  "tap",
  "double-tap",
  "hold",
  "swipe-up",
  "swipe-down",
  "swipe-left",
  "swipe-right"
]);
export const XR_INPUTS = Object.freeze(["trigger", "grip", "thumbstick", "button-a", "button-b", "menu"]);
export const XR_HANDS = Object.freeze(["left", "right"]);
export const GAMEPAD_AXIS_DIRECTIONS = Object.freeze(["negative", "positive"]);
export const DEFAULT_DEADZONE = 0.15;
export const MAX_DEADZONE = 0.9;
export const MAX_BINDINGS_PER_ACTION = 4;
export const MAX_GAMEPAD_BUTTONS = 32;
export const MAX_GAMEPAD_AXES = 16;
export const MAX_XR_INPUTS = 16;
export const MAX_SNAPSHOT_ENTRIES = 64;

const KEY_CODE_PATTERN = /^[A-Za-z][A-Za-z0-9]{0,31}$/;

const DOCUMENT_KEYS = new Set(["version", "deadzone", "bindings"]);
const OPTIONAL_DOCUMENT_KEYS = new Set(["deadzone"]);
const SNAPSHOT_KEYS = new Set(["keyboard", "touch", "gamepad", "xr"]);
const GAMEPAD_SNAPSHOT_KEYS = new Set(["buttons", "axes"]);
const GAMEPAD_BUTTON_BINDING_KEYS = new Set(["button"]);
const GAMEPAD_AXIS_BINDING_KEYS = new Set(["axis", "direction"]);
const XR_BUTTON_BINDING_KEYS = new Set(["input", "hand"]);
const XR_AXIS_BINDING_KEYS = new Set(["input", "hand", "axis", "direction"]);
const XR_BUTTON_SNAPSHOT_KEYS = new Set(["input", "hand", "pressed", "value"]);
const OPTIONAL_XR_BUTTON_SNAPSHOT_KEYS = new Set(["value"]);
const XR_AXIS_SNAPSHOT_KEYS = new Set(["input", "hand", "axis", "value"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedIndex(value, limit) {
  return Number.isInteger(value) && value >= 0 && value < limit;
}

function checkKeys(value, allowed, label, errors, optional = null) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (optional?.has(key)) continue;
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function assertDeadzone(deadzone) {
  if (!isFiniteNumber(deadzone) || deadzone < 0 || deadzone > MAX_DEADZONE) {
    throw new RangeError(`deadzone must be a number from 0 to ${MAX_DEADZONE}.`);
  }
}

/**
 * Clamp one analog axis against a radial deadzone.
 * Values inside the deadzone become 0; the rest is rescaled so |1| stays 1.
 */
export function clampAxis(value, deadzone = DEFAULT_DEADZONE) {
  if (!isFiniteNumber(value)) throw new TypeError("clampAxis requires a finite number.");
  assertDeadzone(deadzone);
  const magnitude = Math.min(1, Math.abs(value));
  if (magnitude <= deadzone) return 0;
  return Math.sign(value) * ((magnitude - deadzone) / (1 - deadzone));
}

/**
 * Clamp a 2D stick vector against a radial deadzone and cap its length at 1.
 * Returns a fresh `{ x, y, magnitude }` without mutating the inputs.
 */
export function clampStick(x, y, deadzone = DEFAULT_DEADZONE) {
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) throw new TypeError("clampStick requires finite x and y numbers.");
  assertDeadzone(deadzone);
  const magnitude = Math.hypot(x, y);
  if (magnitude <= deadzone) return { x: 0, y: 0, magnitude: 0 };
  const capped = Math.min(1, magnitude);
  const scaled = (capped - deadzone) / (1 - deadzone);
  const scale = scaled / magnitude;
  return { x: x * scale, y: y * scale, magnitude: scaled };
}

function validateBindingEntry(source, entry, label, errors) {
  if (source === "keyboard") {
    if (typeof entry !== "string" || !KEY_CODE_PATTERN.test(entry)) {
      errors.push(`${label}: expected a key code such as "KeyW"`);
      return null;
    }
    return `key:${entry}`;
  }
  if (source === "touch") {
    if (!TOUCH_GESTURES.includes(entry)) {
      errors.push(`${label}: expected one of ${TOUCH_GESTURES.join(", ")}`);
      return null;
    }
    return `gesture:${entry}`;
  }
  if (!isPlainObject(entry)) {
    errors.push(`${label}: expected a plain object`);
    return null;
  }
  if (source === "gamepad") {
    if ("button" in entry) {
      checkKeys(entry, GAMEPAD_BUTTON_BINDING_KEYS, label, errors);
      if (!isBoundedIndex(entry.button, MAX_GAMEPAD_BUTTONS)) {
        errors.push(`${label}.button: expected an integer from 0 to ${MAX_GAMEPAD_BUTTONS - 1}`);
        return null;
      }
      return `button:${entry.button}`;
    }
    checkKeys(entry, GAMEPAD_AXIS_BINDING_KEYS, label, errors);
    if (!isBoundedIndex(entry.axis, MAX_GAMEPAD_AXES)) {
      errors.push(`${label}.axis: expected an integer from 0 to ${MAX_GAMEPAD_AXES - 1}`);
      return null;
    }
    if (!GAMEPAD_AXIS_DIRECTIONS.includes(entry.direction)) {
      errors.push(`${label}.direction: expected one of ${GAMEPAD_AXIS_DIRECTIONS.join(", ")}`);
      return null;
    }
    return `axis:${entry.axis}:${entry.direction}`;
  }
  if (!XR_INPUTS.includes(entry.input)) {
    errors.push(`${label}.input: expected one of ${XR_INPUTS.join(", ")}`);
    return null;
  }
  if (!XR_HANDS.includes(entry.hand)) {
    errors.push(`${label}.hand: expected one of ${XR_HANDS.join(", ")}`);
    return null;
  }
  if (entry.input === "thumbstick") {
    checkKeys(entry, XR_AXIS_BINDING_KEYS, label, errors);
    if (entry.axis !== "x" && entry.axis !== "y") {
      errors.push(`${label}.axis: expected "x" or "y"`);
      return null;
    }
    if (!GAMEPAD_AXIS_DIRECTIONS.includes(entry.direction)) {
      errors.push(`${label}.direction: expected one of ${GAMEPAD_AXIS_DIRECTIONS.join(", ")}`);
      return null;
    }
    return `thumbstick:${entry.hand}:${entry.axis}:${entry.direction}`;
  }
  checkKeys(entry, XR_BUTTON_BINDING_KEYS, label, errors);
  return `${entry.input}:${entry.hand}`;
}

function validateSourceBindings(source, sourceMap, label, errors) {
  if (!isPlainObject(sourceMap)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  const actions = Object.keys(sourceMap);
  if (actions.length === 0) {
    errors.push(`${label}: expected at least one action binding`);
    return;
  }
  const owners = new Map();
  for (const action of actions) {
    if (!SEMANTIC_ACTIONS.includes(action)) {
      errors.push(`${label}.${action}: unknown semantic action`);
      continue;
    }
    const list = sourceMap[action];
    if (!Array.isArray(list) || list.length < 1 || list.length > MAX_BINDINGS_PER_ACTION) {
      errors.push(`${label}.${action}: expected an array of 1-${MAX_BINDINGS_PER_ACTION} bindings`);
      continue;
    }
    const seen = new Set();
    for (let index = 0; index < list.length; index += 1) {
      const entryLabel = `${label}.${action}[${index}]`;
      const identity = validateBindingEntry(source, list[index], entryLabel, errors);
      if (!identity) continue;
      if (seen.has(identity)) {
        errors.push(`${entryLabel}: duplicate binding "${identity}"`);
        continue;
      }
      seen.add(identity);
      const owner = owners.get(identity);
      if (owner && owner !== action) {
        errors.push(`${entryLabel}: "${identity}" is already bound to "${owner}"`);
        continue;
      }
      owners.set(identity, action);
    }
  }
}

export function validateInputMap(inputMap) {
  const errors = [];
  if (!isPlainObject(inputMap)) return ["inputMap: expected a plain object"];
  checkKeys(inputMap, DOCUMENT_KEYS, "inputMap", errors, OPTIONAL_DOCUMENT_KEYS);
  if (inputMap.version !== SEMANTIC_INPUT_VERSION) {
    errors.push(`inputMap.version: expected ${SEMANTIC_INPUT_VERSION}`);
  }
  if (
    "deadzone" in inputMap &&
    (!isFiniteNumber(inputMap.deadzone) || inputMap.deadzone < 0 || inputMap.deadzone > MAX_DEADZONE)
  ) {
    errors.push(`inputMap.deadzone: expected a number from 0 to ${MAX_DEADZONE}`);
  }
  if (!isPlainObject(inputMap.bindings)) {
    errors.push("inputMap.bindings: expected a plain object");
    return errors;
  }
  const sources = Object.keys(inputMap.bindings);
  if (sources.length === 0) errors.push("inputMap.bindings: expected at least one input source");
  for (const source of sources) {
    if (!INPUT_SOURCES.includes(source)) {
      errors.push(`inputMap.bindings.${source}: unknown input source`);
      continue;
    }
    validateSourceBindings(source, inputMap.bindings[source], `inputMap.bindings.${source}`, errors);
  }
  const boundActions = new Set();
  for (const source of INPUT_SOURCES) {
    const sourceMap = inputMap.bindings[source];
    if (!isPlainObject(sourceMap)) continue;
    for (const action of Object.keys(sourceMap)) {
      if (SEMANTIC_ACTIONS.includes(action)) boundActions.add(action);
    }
  }
  for (const action of REQUIRED_ACTIONS) {
    if (!boundActions.has(action)) {
      errors.push(`inputMap.bindings: required action "${action}" is not bound in any source`);
    }
  }
  return errors;
}

export function parseInputMap(raw) {
  if (typeof raw !== "string") return { ok: false, inputMap: null, errors: ["inputMap: expected JSON text"] };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, inputMap: null, errors: ["inputMap: invalid JSON"] };
  }
  const errors = validateInputMap(data);
  if (errors.length) return { ok: false, inputMap: null, errors };
  return { ok: true, inputMap: structuredClone(data), errors: [] };
}

export function serializeInputMap(inputMap) {
  const errors = validateInputMap(inputMap);
  if (errors.length) throw new Error(`Invalid semantic input map: ${errors.join("; ")}`);
  return JSON.stringify(inputMap);
}

export function getActionBindings(inputMap, action) {
  if (!SEMANTIC_ACTIONS.includes(action)) return null;
  if (!isPlainObject(inputMap) || !isPlainObject(inputMap.bindings)) return null;
  const result = { keyboard: [], touch: [], gamepad: [], xr: [] };
  for (const source of INPUT_SOURCES) {
    const list = inputMap.bindings[source]?.[action];
    if (Array.isArray(list)) result[source] = structuredClone(list);
  }
  return result;
}

export function describeInputMap(inputMap) {
  const errors = validateInputMap(inputMap);
  if (errors.length) return `Semantic input map unavailable: ${errors[0]}`;
  const sources = INPUT_SOURCES.filter(source => isPlainObject(inputMap.bindings[source]));
  let bindingCount = 0;
  for (const source of sources) {
    for (const list of Object.values(inputMap.bindings[source])) bindingCount += list.length;
  }
  const deadzone = "deadzone" in inputMap ? inputMap.deadzone : DEFAULT_DEADZONE;
  return `Semantic input map: ${bindingCount} binding(s) across ${sources.length} source(s) (${sources.join(", ")}) with deadzone ${deadzone}.`;
}

function validateSnapshotList(value, label, errors, isValidEntry, expected) {
  if (!Array.isArray(value)) {
    errors.push(`${label}: expected an array`);
    return;
  }
  if (value.length > MAX_SNAPSHOT_ENTRIES) {
    errors.push(`${label}: at most ${MAX_SNAPSHOT_ENTRIES} entries are allowed`);
  }
  const seen = new Set();
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (!isValidEntry(entry)) {
      errors.push(`${label}[${index}]: expected ${expected}`);
      continue;
    }
    if (seen.has(entry)) errors.push(`${label}[${index}]: duplicate "${entry}"`);
    seen.add(entry);
  }
}

function validateGamepadSnapshot(gamepad, errors) {
  if (!isPlainObject(gamepad)) {
    errors.push("snapshot.gamepad: expected a plain object");
    return;
  }
  checkKeys(gamepad, GAMEPAD_SNAPSHOT_KEYS, "snapshot.gamepad", errors, GAMEPAD_SNAPSHOT_KEYS);
  if ("buttons" in gamepad) {
    if (!Array.isArray(gamepad.buttons)) {
      errors.push("snapshot.gamepad.buttons: expected an array");
    } else {
      if (gamepad.buttons.length > MAX_GAMEPAD_BUTTONS) {
        errors.push(`snapshot.gamepad.buttons: at most ${MAX_GAMEPAD_BUTTONS} entries are allowed`);
      }
      gamepad.buttons.forEach((pressed, index) => {
        if (typeof pressed !== "boolean") errors.push(`snapshot.gamepad.buttons[${index}]: expected a boolean`);
      });
    }
  }
  if ("axes" in gamepad) {
    if (!Array.isArray(gamepad.axes)) {
      errors.push("snapshot.gamepad.axes: expected an array");
    } else {
      if (gamepad.axes.length > MAX_GAMEPAD_AXES) {
        errors.push(`snapshot.gamepad.axes: at most ${MAX_GAMEPAD_AXES} entries are allowed`);
      }
      gamepad.axes.forEach((value, index) => {
        if (!isFiniteNumber(value)) errors.push(`snapshot.gamepad.axes[${index}]: expected a finite number`);
      });
    }
  }
}

function validateXrSnapshot(entries, errors) {
  if (!Array.isArray(entries)) {
    errors.push("snapshot.xr: expected an array");
    return;
  }
  if (entries.length > MAX_XR_INPUTS) errors.push(`snapshot.xr: at most ${MAX_XR_INPUTS} entries are allowed`);
  const seen = new Set();
  entries.forEach((entry, index) => {
    const label = `snapshot.xr[${index}]`;
    if (!isPlainObject(entry)) {
      errors.push(`${label}: expected a plain object`);
      return;
    }
    if (!XR_INPUTS.includes(entry.input)) {
      errors.push(`${label}.input: expected one of ${XR_INPUTS.join(", ")}`);
      return;
    }
    if (!XR_HANDS.includes(entry.hand)) {
      errors.push(`${label}.hand: expected one of ${XR_HANDS.join(", ")}`);
      return;
    }
    let identity;
    if (entry.input === "thumbstick") {
      checkKeys(entry, XR_AXIS_SNAPSHOT_KEYS, label, errors);
      if (entry.axis !== "x" && entry.axis !== "y") errors.push(`${label}.axis: expected "x" or "y"`);
      if (!isFiniteNumber(entry.value)) errors.push(`${label}.value: expected a finite number`);
      identity = `thumbstick:${entry.hand}:${entry.axis}`;
    } else {
      checkKeys(entry, XR_BUTTON_SNAPSHOT_KEYS, label, errors, OPTIONAL_XR_BUTTON_SNAPSHOT_KEYS);
      if (typeof entry.pressed !== "boolean") errors.push(`${label}.pressed: expected a boolean`);
      if ("value" in entry && (!isFiniteNumber(entry.value) || entry.value < 0 || entry.value > 1)) {
        errors.push(`${label}.value: expected a number from 0 to 1`);
      }
      identity = `${entry.input}:${entry.hand}`;
    }
    if (seen.has(identity)) errors.push(`${label}: duplicate XR input "${identity}"`);
    seen.add(identity);
  });
}

export function validateInputSnapshot(snapshot) {
  const errors = [];
  if (!isPlainObject(snapshot)) return ["snapshot: expected a plain object"];
  checkKeys(snapshot, SNAPSHOT_KEYS, "snapshot", errors, SNAPSHOT_KEYS);
  if ("keyboard" in snapshot) {
    validateSnapshotList(
      snapshot.keyboard,
      "snapshot.keyboard",
      errors,
      entry => typeof entry === "string" && KEY_CODE_PATTERN.test(entry),
      'a key code such as "KeyW"'
    );
  }
  if ("touch" in snapshot) {
    validateSnapshotList(
      snapshot.touch,
      "snapshot.touch",
      errors,
      entry => TOUCH_GESTURES.includes(entry),
      `one of ${TOUCH_GESTURES.join(", ")}`
    );
  }
  if ("gamepad" in snapshot) validateGamepadSnapshot(snapshot.gamepad, errors);
  if ("xr" in snapshot) validateXrSnapshot(snapshot.xr, errors);
  return errors;
}

function inputFailure(code, error) {
  return {
    ok: false,
    code,
    error,
    deadzone: DEFAULT_DEADZONE,
    actions: {},
    movement: { x: 0, y: 0, magnitude: 0 }
  };
}

function normalizeSnapshot(snapshot) {
  const xrButtons = new Map();
  const xrAxes = new Map();
  for (const entry of snapshot.xr ?? []) {
    if (entry.input === "thumbstick") {
      xrAxes.set(`${entry.hand}:${entry.axis}`, entry.value);
    } else {
      const analog = entry.pressed ? Math.max(0, Math.min(1, entry.value ?? 1)) : 0;
      xrButtons.set(`${entry.input}:${entry.hand}`, analog);
    }
  }
  return {
    keyboard: new Set(snapshot.keyboard ?? []),
    touch: new Set(snapshot.touch ?? []),
    gamepad: {
      buttons: snapshot.gamepad?.buttons ?? [],
      axes: snapshot.gamepad?.axes ?? []
    },
    xrButtons,
    xrAxes
  };
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function raiseAction(actions, action, value) {
  const bounded = round4(Math.max(0, Math.min(1, value)));
  if (bounded > actions[action].value) actions[action].value = bounded;
}

function normalizeMovement(x, y) {
  const magnitude = Math.hypot(x, y);
  if (magnitude <= 1) return { x: round4(x), y: round4(y), magnitude: round4(magnitude) };
  return { x: round4(x / magnitude), y: round4(y / magnitude), magnitude: 1 };
}

export function resolveSemanticInput(inputMap, snapshot) {
  const mapErrors = validateInputMap(inputMap);
  if (mapErrors.length) return inputFailure("invalid-map", mapErrors[0]);
  const snapshotErrors = validateInputSnapshot(snapshot);
  if (snapshotErrors.length) return inputFailure("invalid-snapshot", snapshotErrors[0]);
  const deadzone = "deadzone" in inputMap ? inputMap.deadzone : DEFAULT_DEADZONE;
  const normalized = normalizeSnapshot(snapshot);
  const actions = {};
  for (const action of SEMANTIC_ACTIONS) actions[action] = { active: false, value: 0 };
  const bindings = inputMap.bindings;

  for (const action of Object.keys(bindings.keyboard ?? {})) {
    for (const code of bindings.keyboard[action]) {
      if (normalized.keyboard.has(code)) raiseAction(actions, action, 1);
    }
  }
  for (const action of Object.keys(bindings.touch ?? {})) {
    for (const gesture of bindings.touch[action]) {
      if (normalized.touch.has(gesture)) raiseAction(actions, action, 1);
    }
  }
  for (const action of Object.keys(bindings.gamepad ?? {})) {
    for (const entry of bindings.gamepad[action]) {
      if ("button" in entry) {
        if (normalized.gamepad.buttons[entry.button] === true) raiseAction(actions, action, 1);
      } else {
        const raw = normalized.gamepad.axes[entry.axis] ?? 0;
        const directed = entry.direction === "negative" ? -raw : raw;
        raiseAction(actions, action, clampAxis(directed, deadzone));
      }
    }
  }
  for (const action of Object.keys(bindings.xr ?? {})) {
    for (const entry of bindings.xr[action]) {
      if (entry.input === "thumbstick") {
        const raw = normalized.xrAxes.get(`${entry.hand}:${entry.axis}`) ?? 0;
        const directed = entry.direction === "negative" ? -raw : raw;
        raiseAction(actions, action, clampAxis(directed, deadzone));
      } else {
        raiseAction(actions, action, normalized.xrButtons.get(`${entry.input}:${entry.hand}`) ?? 0);
      }
    }
  }

  for (const action of SEMANTIC_ACTIONS) actions[action].active = actions[action].value > 0;
  const movement = normalizeMovement(
    actions["strafe-right"].value - actions["strafe-left"].value,
    actions["move-forward"].value - actions["move-back"].value
  );
  return { ok: true, code: "resolved", error: "", deadzone, actions, movement };
}

export function describeSemanticInput(result) {
  if (!isPlainObject(result) || result.ok !== true) {
    const reason = isPlainObject(result) && typeof result.error === "string" && result.error ? result.error : "invalid result";
    return `Semantic input unavailable: ${reason}`;
  }
  const active = SEMANTIC_ACTIONS.filter(action => result.actions?.[action]?.active === true);
  if (active.length === 0) return "Semantic input: no active actions; movement (0, 0).";
  return `Semantic input: ${active.length} active action(s) [${active.join(", ")}]; movement (${result.movement.x}, ${result.movement.y}).`;
}

function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) deepFreeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

export const DEFAULT_INPUT_MAP = deepFreeze({
  version: SEMANTIC_INPUT_VERSION,
  deadzone: DEFAULT_DEADZONE,
  bindings: {
    keyboard: {
      "move-forward": ["KeyW"],
      "move-back": ["KeyS"],
      "strafe-left": ["KeyA"],
      "strafe-right": ["KeyD"],
      "look-up": ["ArrowUp"],
      "look-down": ["ArrowDown"],
      "turn-left": ["ArrowLeft"],
      "turn-right": ["ArrowRight"],
      jump: ["Space"],
      interact: ["KeyE"],
      menu: ["Escape"],
      companion: ["KeyC"],
      pause: ["KeyP"]
    },
    touch: {
      "move-forward": ["swipe-up"],
      "move-back": ["swipe-down"],
      "strafe-left": ["swipe-left"],
      "strafe-right": ["swipe-right"],
      interact: ["tap"],
      menu: ["double-tap"],
      jump: ["hold"]
    },
    gamepad: {
      "move-forward": [{ axis: 1, direction: "negative" }],
      "move-back": [{ axis: 1, direction: "positive" }],
      "strafe-left": [{ axis: 0, direction: "negative" }],
      "strafe-right": [{ axis: 0, direction: "positive" }],
      "look-up": [{ axis: 3, direction: "negative" }],
      "look-down": [{ axis: 3, direction: "positive" }],
      "turn-left": [{ axis: 2, direction: "negative" }],
      "turn-right": [{ axis: 2, direction: "positive" }],
      jump: [{ button: 0 }],
      interact: [{ button: 1 }],
      menu: [{ button: 9 }],
      pause: [{ button: 8 }],
      companion: [{ button: 4 }],
      "arcade-up": [{ button: 12 }],
      "arcade-down": [{ button: 13 }],
      "arcade-left": [{ button: 14 }],
      "arcade-right": [{ button: 15 }],
      "arcade-primary": [{ button: 2 }],
      "arcade-secondary": [{ button: 3 }]
    },
    xr: {
      "move-forward": [{ input: "thumbstick", hand: "left", axis: "y", direction: "negative" }],
      "move-back": [{ input: "thumbstick", hand: "left", axis: "y", direction: "positive" }],
      "strafe-left": [{ input: "thumbstick", hand: "left", axis: "x", direction: "negative" }],
      "strafe-right": [{ input: "thumbstick", hand: "left", axis: "x", direction: "positive" }],
      "look-up": [{ input: "thumbstick", hand: "right", axis: "y", direction: "negative" }],
      "look-down": [{ input: "thumbstick", hand: "right", axis: "y", direction: "positive" }],
      interact: [{ input: "trigger", hand: "right" }],
      jump: [{ input: "button-a", hand: "right" }],
      menu: [{ input: "menu", hand: "left" }],
      "arcade-primary": [{ input: "trigger", hand: "left" }],
      "arcade-secondary": [{ input: "grip", hand: "left" }]
    }
  }
});
