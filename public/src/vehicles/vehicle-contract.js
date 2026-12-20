// Shared vehicle / locomotion contract for walk, car, submarine, and spaceship.
// Pure and platform-neutral: no DOM, WebGL, storage, or network access.
// Validates mount/dismount/transfer transitions, sanitizes control input, and
// emits the camera-mode hint the browser shell should apply.

export const VEHICLE_CONTRACT_VERSION = 1;
export const VEHICLE_KINDS = Object.freeze(["walk", "car", "submarine", "spaceship"]);

export const VEHICLE_TRANSITIONS = Object.freeze({
  walk: Object.freeze(["car", "submarine", "spaceship"]),
  car: Object.freeze(["walk"]),
  submarine: Object.freeze(["walk"]),
  spaceship: Object.freeze(["walk"])
});

export const DEFAULT_VEHICLE_CONTRACT = Object.freeze({
  mountRadius: 3.5,
  exitOffset: 0.9,
  playerRadius: 0.3,
  maxExitSlope: 0.6,
  maxGroundStep: 0.6,
  surfaceDismountDepth: 1.5,
  transferRequiresDock: true
});

export const CONTROL_CHANNELS = Object.freeze([
  "throttle",
  "steer",
  "pitch",
  "yaw",
  "roll",
  "brake",
  "boost",
  "dive"
]);

const VEHICLE_PROFILES = Object.freeze({
  walk: Object.freeze({
    kind: "walk",
    label: "On foot",
    defaultCameraMode: "third-person",
    cameraModes: Object.freeze(["first-person", "third-person", "overhead"]),
    requiresVehicleProximity: false,
    canExitUnderwater: true,
    requiresLanded: false
  }),
  car: Object.freeze({
    kind: "car",
    label: "Arcade car",
    defaultCameraMode: "third-person",
    cameraModes: Object.freeze(["first-person", "third-person", "overhead"]),
    requiresVehicleProximity: true,
    canExitUnderwater: false,
    requiresLanded: false
  }),
  submarine: Object.freeze({
    kind: "submarine",
    label: "Submarine",
    defaultCameraMode: "first-person",
    cameraModes: Object.freeze(["first-person", "third-person", "overhead"]),
    requiresVehicleProximity: true,
    canExitUnderwater: false,
    requiresLanded: false
  }),
  spaceship: Object.freeze({
    kind: "spaceship",
    label: "Spaceship",
    defaultCameraMode: "third-person",
    cameraModes: Object.freeze(["first-person", "third-person", "overhead"]),
    requiresVehicleProximity: true,
    canExitUnderwater: false,
    requiresLanded: true
  })
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function sanitizeVec3(value, fallback = { x: 0, y: 0, z: 0 }) {
  if (Array.isArray(value) && value.length === 3) {
    return { x: numberOr(value[0], fallback.x), y: numberOr(value[1], fallback.y), z: numberOr(value[2], fallback.z) };
  }
  if (isPlainObject(value)) {
    return { x: numberOr(value.x, fallback.x), y: numberOr(value.y, fallback.y), z: numberOr(value.z, fallback.z) };
  }
  return { ...fallback };
}

function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function pointInsideAabb(point, box, padding = 0) {
  if (!isPlainObject(box)) return false;
  const min = Array.isArray(box.min) ? box.min : box.min;
  const max = Array.isArray(box.max) ? box.max : box.max;
  if (!min || !max) return false;
  const axes = ["x", "y", "z"];
  return axes.every((axis, index) => {
    const lo = (Array.isArray(min) ? min[index] : min[axis]) - padding;
    const hi = (Array.isArray(max) ? max[index] : max[axis]) + padding;
    return isFiniteNumber(lo) && isFiniteNumber(hi) && point[axis] >= lo && point[axis] <= hi;
  });
}

export function isVehicleKind(value) {
  return VEHICLE_KINDS.includes(value);
}

export function getVehicleProfile(kind) {
  const profile = VEHICLE_PROFILES[isVehicleKind(kind) ? kind : "walk"];
  return { ...profile, cameraModes: [...profile.cameraModes] };
}

export function canTransitionVehicle(fromKind, toKind) {
  if (!isVehicleKind(fromKind) || !isVehicleKind(toKind) || fromKind === toKind) return false;
  return VEHICLE_TRANSITIONS[fromKind].includes(toKind);
}

export function createVehicleRigState(options = {}) {
  const kind = isVehicleKind(options.activeKind) ? options.activeKind : "walk";
  const profile = VEHICLE_PROFILES[kind];
  const requestedCamera = options.cameraMode;
  return {
    version: VEHICLE_CONTRACT_VERSION,
    activeKind: kind,
    vehicleId: typeof options.vehicleId === "string" && options.vehicleId.length > 0 ? options.vehicleId : null,
    cameraMode: profile.cameraModes.includes(requestedCamera) ? requestedCamera : profile.defaultCameraMode,
    paused: options.paused === true,
    menuOpen: options.menuOpen === true,
    locked: options.paused === true || options.menuOpen === true
  };
}

export function normalizeVehicleRigState(state) {
  if (!isPlainObject(state) || state.version !== VEHICLE_CONTRACT_VERSION) return createVehicleRigState();
  return createVehicleRigState({
    activeKind: state.activeKind,
    vehicleId: state.vehicleId,
    cameraMode: state.cameraMode,
    paused: state.paused,
    menuOpen: state.menuOpen
  });
}

export function isControlLocked(state) {
  const current = normalizeVehicleRigState(state);
  return current.paused || current.menuOpen;
}

function resolveConfig(config) {
  const resolved = { ...DEFAULT_VEHICLE_CONTRACT };
  if (isPlainObject(config)) {
    for (const key of Object.keys(DEFAULT_VEHICLE_CONTRACT)) {
      if (isFiniteNumber(config[key]) && config[key] >= 0) resolved[key] = config[key];
    }
  }
  return resolved;
}

function blocked(reason, state, extra = {}) {
  return {
    ok: false,
    reason,
    action: null,
    nextState: state,
    cameraMode: state.cameraMode,
    exitPosition: null,
    ...extra
  };
}

/**
 * Validate a mount / dismount / transfer request.
 * `context` carries the live pose: position, groundY, slope, obstacles,
 * vehiclePosition, waterSurfaceY, seafloorY, landed, docked, heading, paused.
 */
export function planVehicleTransition(state, request, context = {}, config = DEFAULT_VEHICLE_CONTRACT) {
  const current = normalizeVehicleRigState(state);
  const settings = resolveConfig(config);
  const ctx = isPlainObject(context) ? context : {};
  const paused = ctx.paused === true || ctx.menuOpen === true;
  const lockedState = { ...current, paused: ctx.paused === true, menuOpen: ctx.menuOpen === true, locked: paused };
  if (paused) return blocked("controls-locked", lockedState);

  const position = sanitizeVec3(ctx.position);
  const heading = numberOr(ctx.heading, 0);
  const req = isPlainObject(request) ? request : {};
  const action = req.type;
  const targetKind = req.targetKind ?? (action === "dismount" ? "walk" : undefined);

  if (action !== "mount" && action !== "dismount" && action !== "transfer") {
    return blocked("invalid-request", current);
  }
  if (!isVehicleKind(targetKind)) return blocked("unknown-vehicle", current);

  if (action === "mount") {
    if (current.activeKind !== "walk") return blocked("invalid-transition", current);
    if (!canTransitionVehicle("walk", targetKind)) return blocked("invalid-transition", current);
    const vehiclePosition = ctx.vehiclePosition
      ? sanitizeVec3(ctx.vehiclePosition, position)
      : position;
    if (distance2D(position, vehiclePosition) > settings.mountRadius) {
      return blocked("not-near-vehicle", current);
    }
    if (ctx.vehicleId !== undefined && typeof ctx.vehicleId !== "string") {
      return blocked("unknown-vehicle", current);
    }
    const nextState = createVehicleRigState({
      activeKind: targetKind,
      vehicleId: typeof ctx.vehicleId === "string" ? ctx.vehicleId : req.vehicleId ?? `${targetKind}-primary`,
      cameraMode: getVehicleProfile(targetKind).defaultCameraMode
    });
    return {
      ok: true,
      reason: null,
      action: "mount",
      nextState,
      cameraMode: nextState.cameraMode,
      exitPosition: null
    };
  }

  if (current.activeKind === "walk") return blocked("invalid-transition", current);

  const exitPosition = ctx.exitPosition
    ? sanitizeVec3(ctx.exitPosition)
    : { x: position.x - Math.sin(heading) * settings.exitOffset, y: position.y, z: position.z + Math.cos(heading) * settings.exitOffset };

  const obstacles = Array.isArray(ctx.obstacles) ? ctx.obstacles : [];
  if (obstacles.some(box => pointInsideAabb(exitPosition, box, settings.playerRadius))) {
    return blocked("blocked-exit", current, { exitPosition });
  }
  if (isFiniteNumber(ctx.groundY)) {
    const drop = Math.abs(exitPosition.y - ctx.groundY);
    if (drop > settings.maxGroundStep) return blocked("unsafe-ground", current, { exitPosition });
    exitPosition.y = ctx.groundY;
  }
  if (isFiniteNumber(ctx.slope) && ctx.slope > settings.maxExitSlope) {
    return blocked("unsafe-ground", current, { exitPosition });
  }
  if (current.activeKind === "submarine") {
    const nearSurface = isFiniteNumber(ctx.waterSurfaceY)
      ? exitPosition.y >= ctx.waterSurfaceY - settings.surfaceDismountDepth
      : false;
    const docked = ctx.docked === true;
    if (!nearSurface && !docked) return blocked("underwater-dismount", current, { exitPosition });
  }
  if (current.activeKind === "spaceship" && ctx.landed !== true && ctx.docked !== true) {
    return blocked("not-landed", current, { exitPosition });
  }

  if (action === "transfer") {
    if (targetKind === "walk" || targetKind === current.activeKind) {
      return blocked("invalid-transition", current);
    }
    if (settings.transferRequiresDock && ctx.docked !== true) {
      return blocked("transfer-requires-dock", current);
    }
    const vehiclePosition = ctx.vehiclePosition ? sanitizeVec3(ctx.vehiclePosition, position) : position;
    if (distance2D(exitPosition, vehiclePosition) > settings.mountRadius) {
      return blocked("not-near-vehicle", current);
    }
    const nextState = createVehicleRigState({
      activeKind: targetKind,
      vehicleId: typeof ctx.vehicleId === "string" ? ctx.vehicleId : `${targetKind}-primary`,
      cameraMode: getVehicleProfile(targetKind).defaultCameraMode
    });
    return {
      ok: true,
      reason: null,
      action: "transfer",
      nextState,
      cameraMode: nextState.cameraMode,
      exitPosition
    };
  }

  const nextState = createVehicleRigState({ activeKind: "walk" });
  return {
    ok: true,
    reason: null,
    action: "dismount",
    nextState,
    cameraMode: nextState.cameraMode,
    exitPosition
  };
}

/** Apply a successful plan; a rejected plan leaves the rig untouched. */
export function applyVehiclePlan(state, plan) {
  const current = normalizeVehicleRigState(state);
  if (!isPlainObject(plan) || plan.ok !== true || !isPlainObject(plan.nextState)) return current;
  return normalizeVehicleRigState(plan.nextState);
}

function sanitizeChannel(value, deadzone) {
  if (!isFiniteNumber(value)) return 0;
  const clamped = clamp(value, -1, 1);
  const magnitude = Math.abs(clamped);
  if (magnitude <= deadzone) return 0;
  const scaled = (magnitude - deadzone) / (1 - deadzone);
  return Math.sign(clamped) * clamp(scaled, 0, 1);
}

/**
 * Clamp and deadzone raw keyboard/touch/gamepad values. `options.event`
 * ("blur" | "pointercancel" | "visibilitychange") forces a neutral release so
 * a lost window can never leave a stuck throttle.
 */
export function normalizeControlInput(raw = {}, options = {}) {
  const opts = isPlainObject(options) ? options : {};
  const deadzone = clamp(numberOr(opts.deadzone, 0.12), 0, 0.9);
  const released = opts.event === "blur" || opts.event === "pointercancel" || opts.event === "visibilitychange";
  const input = isPlainObject(raw) ? raw : {};
  const output = {
    version: VEHICLE_CONTRACT_VERSION,
    released,
    source: typeof opts.source === "string" ? opts.source : "keyboard",
    throttle: 0,
    steer: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    brake: 0,
    boost: 0,
    dive: 0
  };
  if (released) return output;

  for (const channel of CONTROL_CHANNELS) {
    output[channel] = sanitizeChannel(input[channel], deadzone);
  }

  if (opts.radial === true) {
    const magnitude = Math.hypot(output.steer, output.throttle);
    if (magnitude <= deadzone) {
      output.steer = 0;
      output.throttle = 0;
    } else if (magnitude > 1) {
      output.steer /= magnitude;
      output.throttle /= magnitude;
    }
  }
  output.brake = Math.max(output.brake, input.brake === true ? 1 : 0);
  output.boost = Math.max(output.boost, input.boost === true ? 1 : 0);
  return output;
}

export function getCameraModeHint(state, preferredMode) {
  const current = normalizeVehicleRigState(state);
  const profile = getVehicleProfile(current.activeKind);
  return profile.cameraModes.includes(preferredMode) ? preferredMode : profile.defaultCameraMode;
}

export function describeVehicleState(state) {
  const current = normalizeVehicleRigState(state);
  const profile = getVehicleProfile(current.activeKind);
  return `${profile.label}${current.vehicleId ? ` (${current.vehicleId})` : ""} · camera ${current.cameraMode}${current.locked ? " · locked" : ""}.`;
}
