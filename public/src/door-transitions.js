// Pure door, interior, and portal transition safety helpers.
// Platform-neutral: no DOM, WebGL, timers, or storage access.
// Computes outward spawn poses on entry/exit and enforces a cooldown plus
// trigger-clearance exit latch so transitions cannot ping-pong immediately.

export const DEFAULT_TRANSITION_COOLDOWN_MS = 750;
export const DEFAULT_DOOR_EXIT_OFFSET = 1.15;
export const DEFAULT_INTERIOR_EXIT_CLEARANCE = 1.1;
export const DEFAULT_LATCH_CLEARANCE = 0.85;
export const DEFAULT_PORTAL_LATCH_CLEARANCE = 1.25;

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

export function createTransitionGuardState() {
  return { cooldownUntilMs: 0, latch: null };
}

function normalizeGuard(guard) {
  if (!guard || typeof guard !== "object") return createTransitionGuardState();
  const cooldownUntilMs = isFiniteNumber(guard.cooldownUntilMs) ? guard.cooldownUntilMs : 0;
  const rawLatch = guard.latch;
  const latch =
    rawLatch &&
    typeof rawLatch === "object" &&
    (rawLatch.mode === "exterior" || rawLatch.mode === "interior") &&
    typeof rawLatch.triggerKind === "string" &&
    typeof rawLatch.triggerId === "string" &&
    (rawLatch.planeAxis === "x" || rawLatch.planeAxis === "z") &&
    isFiniteNumber(rawLatch.planeCoord) &&
    isFiniteNumber(rawLatch.crossCoord) &&
    isFiniteNumber(rawLatch.crossHalfWidth) &&
    isFiniteNumber(rawLatch.clearance) &&
    rawLatch.clearance > 0
      ? { ...rawLatch }
      : null;
  return { cooldownUntilMs, latch };
}

/**
 * Compute an exterior exit pose clearly outside `home.entryPlaneX`.
 * Default yaw faces directly away from the building into the street.
 * When exiting backward (`facing: "inward"`), yaw faces the building/door so
 * the player's orientation stays consistent with the exit direction of travel.
 */
export function getHomeExteriorExitPose(
  home,
  {
    exitOffset = DEFAULT_DOOR_EXIT_OFFSET,
    height = 1.65,
    isBlocked = null,
    facing = "outward"
  } = {}
) {
  const outwardX = home && home.entryDirection < 0 ? 1 : -1;
  const entryPlaneX = isFiniteNumber(home?.entryPlaneX) ? home.entryPlaneX : 0;
  const doorCenterZ = isFiniteNumber(home?.doorCenterZ) ? home.doorCenterZ : 0;
  const safeHeight = isFiniteNumber(height) ? height : 1.65;
  const baseOffset = isFiniteNumber(exitOffset) && exitOffset > 0 ? exitOffset : DEFAULT_DOOR_EXIT_OFFSET;
  const candidates = [baseOffset, 0.95, 0.85];
  let chosenOffset = baseOffset;
  if (typeof isBlocked === "function") {
    for (const candidate of candidates) {
      if (!isBlocked(entryPlaneX + outwardX * candidate, doorCenterZ)) {
        chosenOffset = candidate;
        break;
      }
    }
  }
  const outwardYaw = outwardX > 0 ? Math.PI / 2 : -Math.PI / 2;
  const yaw = facing === "inward" ? -outwardYaw : outwardYaw;
  return {
    position: [round4(entryPlaneX + outwardX * chosenOffset), round4(safeHeight), round4(doorCenterZ)],
    yaw: round4(yaw),
    pitch: 0
  };
}

/**
 * Compute an interior spawn pose clearly inside from `interior.exitPlaneZ`
 * facing away from the front door toward the back of the room (`yaw = 0`).
 */
export function getHomeInteriorSpawnPose(
  home,
  { minClearance = DEFAULT_INTERIOR_EXIT_CLEARANCE } = {}
) {
  const spawn = Array.isArray(home?.interior?.spawn) ? home.interior.spawn : [0, 1.65, 3.75];
  const exitPlaneZ = isFiniteNumber(home?.interior?.exitPlaneZ) ? home.interior.exitPlaneZ : 4.85;
  const clearance = isFiniteNumber(minClearance) && minClearance > 0 ? minClearance : DEFAULT_INTERIOR_EXIT_CLEARANCE;
  const sx = isFiniteNumber(spawn[0]) ? spawn[0] : 0;
  const sy = isFiniteNumber(spawn[1]) ? spawn[1] : 1.65;
  const sz = isFiniteNumber(spawn[2]) ? spawn[2] : exitPlaneZ - clearance;
  const safeZ = Math.min(sz, exitPlaneZ - clearance);
  return {
    position: [round4(sx), round4(sy), round4(safeZ)],
    yaw: 0,
    pitch: 0
  };
}

/** Arm cooldown and exit-latch after entering/exiting a door or portal. */
export function armTransitionGuard(
  guard,
  latchSpec,
  nowMs,
  { cooldownMs = DEFAULT_TRANSITION_COOLDOWN_MS } = {}
) {
  const safeNow = isFiniteNumber(nowMs) ? nowMs : 0;
  const safeCooldown = isFiniteNumber(cooldownMs) && cooldownMs >= 0 ? cooldownMs : DEFAULT_TRANSITION_COOLDOWN_MS;
  const base = normalizeGuard({ cooldownUntilMs: safeNow + safeCooldown, latch: latchSpec });
  return {
    cooldownUntilMs: Math.max(normalizeGuard(guard).cooldownUntilMs, base.cooldownUntilMs),
    latch: base.latch
  };
}

function hasClearedLatch(latch, position, mode) {
  if (!latch) return true;
  if (mode !== latch.mode) return true;
  if (!Array.isArray(position) || !isFiniteNumber(position[0]) || !isFiniteNumber(position[2])) return false;
  const planePos = latch.planeAxis === "x" ? position[0] : position[2];
  const crossPos = latch.planeAxis === "x" ? position[2] : position[0];
  if (Math.abs(planePos - latch.planeCoord) >= latch.clearance) return true;
  return Math.abs(crossPos - latch.crossCoord) > latch.crossHalfWidth + latch.clearance * 0.5;
}

/**
 * Release the exit latch once the player steps outside the latched trigger
 * clearance (or switches to a different scene mode).
 */
export function stepTransitionGuard(guard, { mode, position } = {}) {
  const next = normalizeGuard(guard);
  if (next.latch && hasClearedLatch(next.latch, position, mode)) {
    next.latch = null;
  }
  return next;
}

/**
 * Check whether a door or portal trigger is permitted at `nowMs`.
 * Blocks any trigger during the cooldown window and blocks the latched trigger
 * until the player has stepped clear of it.
 */
export function isTransitionAllowed(guard, { mode, triggerKind, triggerId, position } = {}, nowMs = 0) {
  const safeNow = isFiniteNumber(nowMs) ? nowMs : 0;
  const current = normalizeGuard(guard);
  if (safeNow < current.cooldownUntilMs) return false;
  if (!current.latch) return true;
  if (
    current.latch.mode === mode &&
    current.latch.triggerKind === triggerKind &&
    current.latch.triggerId === triggerId
  ) {
    return hasClearedLatch(current.latch, position, mode);
  }
  return true;
}
