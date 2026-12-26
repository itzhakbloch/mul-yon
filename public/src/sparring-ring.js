// Pure consent-based friendly sparring ring state machine.
//
// Integrated with zone-rules.js: a player standing inside a declared combat
// arena is offered an explicit opt-in prompt, never an automatic bout. Once
// consented, a round timer drives the bout, leaving the arena (for example
// into the Safe Promenade) immediately cancels it, and forfeit or bout expiry
// returns a respawn point taken from the zone document. No DOM, renderer,
// storage, or network access lives here.

import { evaluateCombatPermission, getZone, resolveWorldZone } from "./core/worlds/zone-rules.js";

export const SPARRING_RING_VERSION = 1;
export const SPARRING_DEFAULT_ROUND_SECONDS = 45;
export const SPARRING_DEFAULT_MAX_ROUNDS = 3;
export const SPARRING_MAX_ROUNDS = 9;
export const SPARRING_MAX_DELTA_SECONDS = 0.25;
export const SPARRING_STATUSES = Object.freeze(["idle", "prompt", "active", "declined", "completed", "forfeited"]);

const STATE_KEYS = new Set([
  "version", "status", "zoneId", "zoneLabel", "round", "maxRounds",
  "roundSeconds", "roundSecondsLeft", "elapsedSeconds", "respawn", "respawnPending", "lastEvent"
]);
const RESPAWN_KEYS = new Set(["x", "z"]);
const POSITION_KEYS = new Set(["x", "z"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizePosition(value) {
  if (!isPlainObject(value)) return null;
  if (Object.keys(value).some(key => !POSITION_KEYS.has(key))) return null;
  if (!isFiniteNumber(value.x) || !isFiniteNumber(value.z)) return null;
  return { x: value.x, z: value.z };
}

function cloneRespawn(respawn) {
  return respawn ? { x: respawn.x, z: respawn.z } : null;
}

function idleState(base, lastEvent = "idle") {
  return {
    ...base,
    status: "idle",
    zoneId: null,
    zoneLabel: "",
    round: 0,
    roundSecondsLeft: 0,
    elapsedSeconds: 0,
    respawn: null,
    respawnPending: false,
    lastEvent
  };
}

/** Create the initial (idle) sparring ring state. */
export function createSparringRingState(options = {}) {
  const roundSeconds = Number.isFinite(options.roundSeconds) ? options.roundSeconds : SPARRING_DEFAULT_ROUND_SECONDS;
  const maxRounds = Number.isInteger(options.maxRounds) ? options.maxRounds : SPARRING_DEFAULT_MAX_ROUNDS;
  return {
    version: SPARRING_RING_VERSION,
    status: "idle",
    zoneId: null,
    zoneLabel: "",
    round: 0,
    maxRounds: Math.min(SPARRING_MAX_ROUNDS, Math.max(1, maxRounds)),
    roundSeconds: Math.max(5, Math.min(600, roundSeconds)),
    roundSecondsLeft: 0,
    elapsedSeconds: 0,
    respawn: null,
    respawnPending: false,
    lastEvent: "idle"
  };
}

/** Return every schema problem in a sparring ring state (empty when valid). */
export function validateSparringRingState(state) {
  const errors = [];
  if (!isPlainObject(state)) return ["state: expected a plain object"];
  for (const key of Object.keys(state)) {
    if (!STATE_KEYS.has(key)) errors.push(`state.${key}: unknown field`);
  }
  for (const key of STATE_KEYS) {
    if (!(key in state)) errors.push(`state.${key}: missing field`);
  }
  if (state.version !== SPARRING_RING_VERSION) errors.push(`state.version: expected ${SPARRING_RING_VERSION}`);
  if (!SPARRING_STATUSES.includes(state.status)) errors.push(`state.status: expected one of ${SPARRING_STATUSES.join(", ")}`);
  if (state.zoneId !== null && !(typeof state.zoneId === "string" && state.zoneId.length <= 48)) {
    errors.push("state.zoneId: expected null or a zone id");
  }
  if (typeof state.zoneLabel !== "string" || state.zoneLabel.length > 60) errors.push("state.zoneLabel: expected a short label");
  if (!Number.isInteger(state.round) || state.round < 0 || state.round > SPARRING_MAX_ROUNDS) {
    errors.push(`state.round: expected an integer from 0 to ${SPARRING_MAX_ROUNDS}`);
  }
  if (!Number.isInteger(state.maxRounds) || state.maxRounds < 1 || state.maxRounds > SPARRING_MAX_ROUNDS) {
    errors.push(`state.maxRounds: expected an integer from 1 to ${SPARRING_MAX_ROUNDS}`);
  }
  if (!isFiniteNumber(state.roundSeconds) || state.roundSeconds < 5 || state.roundSeconds > 600) {
    errors.push("state.roundSeconds: expected a number from 5 to 600");
  }
  if (!isFiniteNumber(state.roundSecondsLeft) || state.roundSecondsLeft < 0 || state.roundSecondsLeft > 600) {
    errors.push("state.roundSecondsLeft: expected a number from 0 to 600");
  }
  if (!isFiniteNumber(state.elapsedSeconds) || state.elapsedSeconds < 0) {
    errors.push("state.elapsedSeconds: expected a non-negative number");
  }
  if (state.respawn !== null) {
    if (!isPlainObject(state.respawn) || Object.keys(state.respawn).some(key => !RESPAWN_KEYS.has(key)) ||
      !isFiniteNumber(state.respawn.x) || !isFiniteNumber(state.respawn.z)) {
      errors.push("state.respawn: expected null or { x, z } numbers");
    }
  }
  if (typeof state.respawnPending !== "boolean") errors.push("state.respawnPending: expected a boolean");
  if (typeof state.lastEvent !== "string" || state.lastEvent.length > 40) errors.push("state.lastEvent: expected a short event name");
  return errors;
}

function zoneCenter(zone) {
  const bounds = zone?.bounds;
  if (!bounds) return null;
  return { x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 };
}

function prepareContext(context) {
  const errors = [];
  if (!isPlainObject(context)) {
    return { errors: ["context: expected a plain object"], position: null, delta: 0, zoneDocument: null };
  }
  const position = normalizePosition(context.position);
  if (!position) errors.push("context.position: expected { x, z } finite numbers");
  const delta = context.deltaSeconds === undefined ? 0 : context.deltaSeconds;
  if (!isFiniteNumber(delta) || delta < 0) errors.push("context.deltaSeconds: expected a non-negative number");
  if (!isPlainObject(context.zoneDocument)) errors.push("context.zoneDocument: expected a zone document");
  return {
    errors,
    position,
    delta: Math.min(isFiniteNumber(delta) ? delta : 0, SPARRING_MAX_DELTA_SECONDS),
    zoneDocument: context.zoneDocument
  };
}

/**
 * Advance the ring for one frame.
 *
 * Entering a combat ring only opens the consent prompt; an active bout ticks
 * its round timer and is cancelled the moment the player leaves the arena.
 */
export function stepSparringRing(state, context) {
  const stateErrors = validateSparringRingState(state);
  const prepared = prepareContext(context);
  if (stateErrors.length || prepared.errors.length) {
    return { ok: false, errors: [...stateErrors, ...prepared.errors], state };
  }
  const resolution = resolveWorldZone(prepared.zoneDocument, prepared.position);
  if (!resolution.ok) return { ok: false, errors: [resolution.error], state };
  const inCombatRing = resolution.zoneId !== null && resolution.zoneType === "combat";
  const sameRing = inCombatRing && resolution.zoneId === state.zoneId;

  if (!inCombatRing) {
    if (state.status === "prompt" || state.status === "declined") {
      return { ok: true, errors: [], state: idleState(state, "left-ring") };
    }
    if (state.status === "active") {
      return { ok: true, errors: [], state: idleState(state, "cancelled") };
    }
    if (state.status === "completed" || state.status === "forfeited") {
      if (state.respawnPending) return { ok: true, errors: [], state };
      return { ok: true, errors: [], state: idleState(state, "idle") };
    }
    return { ok: true, errors: [], state };
  }

  if (state.status === "idle") {
    const zone = getZone(prepared.zoneDocument, resolution.zoneId);
    return {
      ok: true,
      errors: [],
      state: {
        ...state,
        status: "prompt",
        zoneId: resolution.zoneId,
        zoneLabel: resolution.label,
        round: 0,
        roundSecondsLeft: 0,
        elapsedSeconds: 0,
        respawn: cloneRespawn(zone?.respawn),
        respawnPending: false,
        lastEvent: "prompt"
      }
    };
  }
  if (state.status === "prompt" || state.status === "declined") {
    if (sameRing) return { ok: true, errors: [], state };
    // Moved straight from one arena into another: re-prompt for the new ring.
    const zone = getZone(prepared.zoneDocument, resolution.zoneId);
    return {
      ok: true,
      errors: [],
      state: {
        ...state,
        status: "prompt",
        zoneId: resolution.zoneId,
        zoneLabel: resolution.label,
        respawn: cloneRespawn(zone?.respawn),
        lastEvent: "prompt"
      }
    };
  }
  if (state.status === "active") {
    if (!sameRing) return { ok: true, errors: [], state: idleState(state, "cancelled") };
    const roundSecondsLeft = state.roundSecondsLeft - prepared.delta;
    const elapsedSeconds = state.elapsedSeconds + prepared.delta;
    if (roundSecondsLeft > 0) {
      return { ok: true, errors: [], state: { ...state, roundSecondsLeft, elapsedSeconds } };
    }
    if (state.round < state.maxRounds) {
      return {
        ok: true,
        errors: [],
        state: {
          ...state,
          round: state.round + 1,
          roundSecondsLeft: state.roundSeconds,
          elapsedSeconds,
          lastEvent: "round-advanced"
        }
      };
    }
    return {
      ok: true,
      errors: [],
      state: {
        ...state,
        status: "completed",
        roundSecondsLeft: 0,
        elapsedSeconds,
        respawnPending: true,
        lastEvent: "completed"
      }
    };
  }
  return { ok: true, errors: [], state };
}

/**
 * Explicit opt-in. Only a pending prompt inside the same arena can start a
 * bout, and zone-rules.js must permit the consented sparring pair (the player
 * plus the ring's sparring post at the arena center).
 */
export function acceptSparringConsent(state, context) {
  const stateErrors = validateSparringRingState(state);
  const prepared = prepareContext(context);
  if (stateErrors.length || prepared.errors.length) {
    return { ok: false, errors: [...stateErrors, ...prepared.errors], state, permission: null };
  }
  if (state.status !== "prompt") {
    return { ok: false, errors: ["state.status: no consent prompt is pending"], state, permission: null };
  }
  const resolution = resolveWorldZone(prepared.zoneDocument, prepared.position);
  if (!resolution.ok || resolution.zoneType !== "combat" || resolution.zoneId !== state.zoneId) {
    return { ok: false, errors: ["position: you must remain inside the ring to spar"], state, permission: null };
  }
  const zone = getZone(prepared.zoneDocument, state.zoneId);
  const partner = normalizePosition(context.partnerPosition) || zoneCenter(zone);
  if (!partner) {
    return { ok: false, errors: ["partnerPosition: the ring has no sparring post"], state, permission: null };
  }
  const permission = evaluateCombatPermission(prepared.zoneDocument, {
    attacker: { position: prepared.position, consented: true },
    target: { position: partner, consented: true }
  });
  if (!permission.allowed) {
    return { ok: false, errors: [permission.reason], state, permission };
  }
  return {
    ok: true,
    errors: [],
    permission,
    state: {
      ...state,
      status: "active",
      round: 1,
      roundSecondsLeft: state.roundSeconds,
      elapsedSeconds: 0,
      respawnPending: false,
      lastEvent: "started"
    }
  };
}

/** Decline a pending prompt. It re-opens only after leaving and re-entering. */
export function declineSparringConsent(state) {
  const errors = validateSparringRingState(state);
  if (errors.length) return { ok: false, errors, state };
  if (state.status !== "prompt") return { ok: false, errors: ["state.status: no consent prompt is pending"], state };
  return { ok: true, errors: [], state: { ...state, status: "declined", lastEvent: "declined" } };
}

/** Give up an active bout; the respawn point stays pending until consumed. */
export function forfeitSparringRing(state) {
  const errors = validateSparringRingState(state);
  if (errors.length) return { ok: false, errors, state };
  if (state.status !== "active") return { ok: false, errors: ["state.status: no active bout"], state };
  return {
    ok: true,
    errors: [],
    state: { ...state, status: "forfeited", roundSecondsLeft: 0, respawnPending: true, lastEvent: "forfeited" }
  };
}

/**
 * Hand the pending respawn point to the caller and clear the bout.
 * Returns `{ ok, respawn, state }`; `respawn` is null when nothing is pending.
 */
export function consumeSparringRespawn(state) {
  const errors = validateSparringRingState(state);
  if (errors.length) return { ok: false, errors, respawn: null, state };
  if (!state.respawnPending || !state.respawn) {
    return { ok: false, errors: ["state.respawnPending: no respawn is pending"], respawn: null, state };
  }
  return {
    ok: true,
    errors: [],
    respawn: cloneRespawn(state.respawn),
    state: idleState(state, "respawned")
  };
}

/**
 * UI-neutral prompt descriptor for #interaction-prompt.
 * Returns `null` when the ring offers nothing.
 */
export function getSparringRingPrompt(state) {
  if (validateSparringRingState(state).length) return null;
  if (state.status === "prompt") {
    return {
      id: `spar-consent-${state.zoneId}`,
      label: `SPAR AT ${state.zoneLabel.toUpperCase()}`,
      keyHint: "E",
      action: "consent"
    };
  }
  if (state.status === "active") {
    const seconds = Math.max(0, Math.ceil(state.roundSecondsLeft));
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    return {
      id: "spar-forfeit",
      label: `SPARRING ${state.round}/${state.maxRounds} · ${clock} · FORFEIT`,
      keyHint: "E",
      action: "forfeit"
    };
  }
  return null;
}

/** One-line human summary for HUD messages. */
export function describeSparringRing(state) {
  if (validateSparringRingState(state).length) return "Sparring ring unavailable.";
  switch (state.status) {
    case "prompt":
      return `Friendly sparring at ${state.zoneLabel}: opt in to begin, or walk away to cancel.`;
    case "active":
      return `Friendly sparring: round ${state.round} of ${state.maxRounds}, ${Math.ceil(state.roundSecondsLeft)}s left.`;
    case "declined":
      return "Sparring declined. Leave the ring to reset the offer.";
    case "completed":
      return "Sparring bout complete. Returning you to the promenade.";
    case "forfeited":
      return "Sparring forfeited. Returning you to the promenade.";
    default:
      return "No sparring bout is active.";
  }
}
