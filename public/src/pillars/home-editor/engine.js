// Home editor pillar engine (M2).
// Pure and platform-neutral: no DOM, storage, network, or WebGL access, and no
// sibling-pillar imports. Operates on the isolated editor state from
// schema.js, validates every mutation, and never mutates its inputs.
//
// Every mutation returns { ok, code, error, state }: on success `state` is a
// new state, on failure it is the unchanged input state. Space edits append an
// undo/redo history entry (truncating any redo branch first), so undo/redo can
// replay place/move/rotate/remove losslessly from full placement snapshots.

import {
  HOME_EDITOR_SCHEMA_VERSION,
  MAX_SPACE_ID_SERIAL,
  createHistoryEntry,
  createPlacement,
  createSpaceLayout,
  createUndoRedoHistory,
  findPlacementCollisions,
  isPlacementWithinInterior,
  isValidSpaceId,
  validateHomeEditorState,
  validatePlacement,
  validateSpaceLayout
} from "./schema.js";

const MAX_HISTORY_SERIAL = 999999999999;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SPACE_REQUEST_KEYS = new Set(["ownerId", "worldId", "label", "spaceType", "interior"]);
const PLACEMENT_REQUEST_KEYS = new Set([
  "placementId",
  "propId",
  "label",
  "surface",
  "position",
  "rotationY",
  "bounds"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function isKebabId(value) {
  return typeof value === "string" && value.length <= 48 && ID_PATTERN.test(value);
}

function clone(value) {
  return structuredClone(value);
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, index) => deepEqual(value, b[index]));
  }
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every(key => Object.hasOwn(b, key) && deepEqual(a[key], b[key]));
}

function failure(code, error, state) {
  return { ok: false, code, error, state };
}

function success(code, state) {
  return { ok: true, code, error: "", state };
}

function stateGuard(state) {
  const errors = validateHomeEditorState(state);
  return errors.length ? failure("invalid-state", errors[0], state) : null;
}

function spaceGuard(state, spaceId) {
  if (!isValidSpaceId(spaceId)) {
    return failure("invalid-space-id", "spaceId: expected an id such as space-0001", state);
  }
  const index = state.spaces.findIndex(space => space.spaceId === spaceId);
  if (index === -1) {
    return failure("space-not-found", `spaceId: no space "${spaceId}"`, state);
  }
  return { ok: true, index, space: state.spaces[index] };
}

function requestKeyError(request, allowed) {
  for (const key of Object.keys(request)) {
    if (!allowed.has(key)) return `request.${key}: unknown field`;
  }
  return null;
}

// Explicit `now` must be a non-negative integer (0 is valid) and must not move
// time backwards for the space; omitted `now` continues from the latest stamp.
function latestTimestamp(space) {
  const entries = space.history.entries;
  const last = entries.length ? entries[entries.length - 1].appliedAtMs : 0;
  return Math.max(space.updatedAtMs, Number.isInteger(last) ? last : 0);
}

function resolveNow(now, minimum) {
  if (now === undefined) return { ok: true, now: minimum };
  if (!isTimestamp(now)) {
    return { ok: false, code: "invalid-now", error: "now: expected a non-negative integer" };
  }
  if (now < minimum) {
    return { ok: false, code: "stale-now", error: `now: must not be before ${minimum}` };
  }
  return { ok: true, now };
}

function collidesWith(placement, others, paddingMeters) {
  const pairs = findPlacementCollisions([...others, placement], paddingMeters);
  return pairs.find(pair => pair.a === placement.placementId || pair.b === placement.placementId) || null;
}

// ---- space registry ----

export function createSpace(state, request, now) {
  const guard = stateGuard(state);
  if (guard) return guard;
  if (!isPlainObject(request)) return failure("invalid-request", "request: expected a plain object", state);
  const keyError = requestKeyError(request, SPACE_REQUEST_KEYS);
  if (keyError) return failure("invalid-request", keyError, state);
  const time = resolveNow(now, 0);
  if (!time.ok) return failure(time.code, time.error, state);
  if (state.spaces.length >= state.policy.maxSpaces) {
    return failure("space-limit", `spaces: at most ${state.policy.maxSpaces} spaces are allowed`, state);
  }
  if (state.nextSpaceNumber > MAX_SPACE_ID_SERIAL) {
    return failure("space-limit", "spaceId: id space is exhausted", state);
  }
  const spaceId = `space-${String(state.nextSpaceNumber).padStart(4, "0")}`;
  const layout = createSpaceLayout({
    spaceId,
    ownerId: request.ownerId,
    worldId: request.worldId,
    label: request.label,
    spaceType: request.spaceType,
    interior: request.interior,
    placements: [],
    history: createUndoRedoHistory(),
    updatedAtMs: time.now
  });
  const errors = validateSpaceLayout(layout, state.policy);
  if (errors.length) return failure("invalid-space", errors[0], state);
  return success("space-created", {
    ...state,
    nextSpaceNumber: state.nextSpaceNumber + 1,
    spaces: [...state.spaces, layout]
  });
}

export function getSpace(state, spaceId) {
  if (!isValidSpaceId(spaceId) || !isPlainObject(state) || !Array.isArray(state.spaces)) return null;
  const space = state.spaces.find(entry => isPlainObject(entry) && entry.spaceId === spaceId);
  return space ? clone(space) : null;
}

export function listSpaces(state) {
  if (!isPlainObject(state) || !Array.isArray(state.spaces)) return [];
  return state.spaces.filter(isPlainObject).map(clone);
}

export function getPlacement(state, spaceId, placementId) {
  if (!isValidSpaceId(spaceId) || !isKebabId(placementId)) return null;
  const space = getSpace(state, spaceId);
  if (!space || !Array.isArray(space.placements)) return null;
  const placement = space.placements.find(
    entry => isPlainObject(entry) && entry.placementId === placementId
  );
  return placement ? clone(placement) : null;
}

export function listPlacements(state, spaceId) {
  if (!isValidSpaceId(spaceId)) return [];
  const space = getSpace(state, spaceId);
  if (!space || !Array.isArray(space.placements)) return [];
  return space.placements.filter(isPlainObject).map(clone);
}

export function getHistory(state, spaceId) {
  if (!isValidSpaceId(spaceId)) return null;
  const space = getSpace(state, spaceId);
  return space && isPlainObject(space.history) ? clone(space.history) : null;
}

// ---- placement engine ----

// Appends one entry for an edit. Redo entries are discarded first, matching a
// fresh edit after undo, and the policy cap is checked on the kept prefix.
function commitEdit(state, spaceIndex, space, {
  placements,
  action,
  placementId,
  before,
  after,
  now,
  code
}) {
  const applied = space.history.entries.slice(0, space.history.cursor);
  if (applied.length + 1 > state.policy.maxHistoryEntries) {
    return failure(
      "history-limit",
      `history: at most ${state.policy.maxHistoryEntries} entries are allowed`,
      state
    );
  }
  const serial = applied.length
    ? Number(applied[applied.length - 1].entryId.slice("history-".length)) + 1
    : 1;
  if (!Number.isInteger(serial) || serial > MAX_HISTORY_SERIAL) {
    return failure("history-limit", "history: id space is exhausted", state);
  }
  const entry = createHistoryEntry({
    entryId: `history-${String(serial).padStart(4, "0")}`,
    action,
    placementId,
    before,
    after,
    appliedAtMs: now
  });
  const nextSpace = {
    ...space,
    placements,
    history: {
      version: HOME_EDITOR_SCHEMA_VERSION,
      cursor: applied.length + 1,
      entries: [...applied, entry]
    },
    updatedAtMs: now
  };
  const errors = validateSpaceLayout(nextSpace, state.policy);
  if (errors.length) return failure("invalid-state", errors[0], state);
  const spaces = state.spaces.slice();
  spaces[spaceIndex] = nextSpace;
  return success(code, { ...state, spaces });
}

function placementEditGuard(state, spaceId, placementId) {
  const guard = stateGuard(state);
  if (guard) return guard;
  const spaceResult = spaceGuard(state, spaceId);
  if (!spaceResult.ok) return spaceResult;
  if (!isKebabId(placementId)) {
    return failure(
      "invalid-placement-id",
      "placementId: expected a kebab-case identifier of at most 48 characters",
      state
    );
  }
  const index = spaceResult.space.placements.findIndex(
    placement => placement.placementId === placementId
  );
  if (index === -1) {
    return failure("placement-not-found", `placementId: no placement "${placementId}"`, state);
  }
  return { ...spaceResult, placementIndex: index, placement: spaceResult.space.placements[index] };
}

function checkEditedPlacement(state, space, next, placementIndex) {
  const errors = validatePlacement(next);
  if (errors.length) return failure("invalid-placement", errors[0], state);
  if (!isPlacementWithinInterior(next, space.interior)) {
    return failure(
      "out-of-bounds",
      "placement: bottom-center bounds must fit inside the space interior",
      state
    );
  }
  const others = space.placements.filter((_, index) => index !== placementIndex);
  const collision = collidesWith(next, others, state.policy.collisionPaddingMeters);
  if (collision) {
    return failure("collision", `placement: "${collision.a}" collides with "${collision.b}"`, state);
  }
  return null;
}

export function placeProp(state, spaceId, request, now) {
  const guard = stateGuard(state);
  if (guard) return guard;
  const spaceResult = spaceGuard(state, spaceId);
  if (!spaceResult.ok) return spaceResult;
  const { index, space } = spaceResult;
  if (!isPlainObject(request)) return failure("invalid-request", "request: expected a plain object", state);
  const keyError = requestKeyError(request, PLACEMENT_REQUEST_KEYS);
  if (keyError) return failure("invalid-request", keyError, state);
  const placement = createPlacement({
    placementId: request.placementId,
    propId: request.propId,
    label: request.label,
    surface: request.surface === undefined ? "floor" : request.surface,
    position: request.position,
    rotationY: request.rotationY === undefined ? 0 : request.rotationY,
    bounds: request.bounds
  });
  const errors = validatePlacement(placement);
  if (errors.length) return failure("invalid-placement", errors[0], state);
  if (space.placements.some(entry => entry.placementId === placement.placementId)) {
    return failure(
      "duplicate-placement",
      `placementId: "${placement.placementId}" already exists in ${spaceId}`,
      state
    );
  }
  if (space.placements.length >= state.policy.maxPlacementsPerSpace) {
    return failure(
      "placement-limit",
      `placements: at most ${state.policy.maxPlacementsPerSpace} placements are allowed`,
      state
    );
  }
  if (!isPlacementWithinInterior(placement, space.interior)) {
    return failure(
      "out-of-bounds",
      "placement: bottom-center bounds must fit inside the space interior",
      state
    );
  }
  const collision = collidesWith(placement, space.placements, state.policy.collisionPaddingMeters);
  if (collision) {
    return failure("collision", `placement: "${collision.a}" collides with "${collision.b}"`, state);
  }
  const time = resolveNow(now, latestTimestamp(space));
  if (!time.ok) return failure(time.code, time.error, state);
  return commitEdit(state, index, space, {
    placements: [...space.placements, placement],
    action: "place",
    placementId: placement.placementId,
    before: null,
    after: clone(placement),
    now: time.now,
    code: "placed"
  });
}

export function moveProp(state, spaceId, placementId, position, now) {
  const guard = placementEditGuard(state, spaceId, placementId);
  if (guard && !guard.ok) return guard;
  const { index, space, placementIndex, placement } = guard;
  const next = {
    ...placement,
    position: isPlainObject(position) ? { ...position } : position
  };
  if (deepEqual(placement.position, next.position)) {
    return failure("no-change", "position: must change", state);
  }
  const placementError = checkEditedPlacement(state, space, next, placementIndex);
  if (placementError) return placementError;
  const time = resolveNow(now, latestTimestamp(space));
  if (!time.ok) return failure(time.code, time.error, state);
  const placements = space.placements.slice();
  placements[placementIndex] = next;
  return commitEdit(state, index, space, {
    placements,
    action: "move",
    placementId,
    before: clone(placement),
    after: clone(next),
    now: time.now,
    code: "moved"
  });
}

export function rotateProp(state, spaceId, placementId, rotationY, now) {
  const guard = placementEditGuard(state, spaceId, placementId);
  if (guard && !guard.ok) return guard;
  const { index, space, placementIndex, placement } = guard;
  const next = { ...placement, rotationY };
  if (placement.rotationY === rotationY) {
    return failure("no-change", "rotationY: must change", state);
  }
  const placementError = checkEditedPlacement(state, space, next, placementIndex);
  if (placementError) return placementError;
  const time = resolveNow(now, latestTimestamp(space));
  if (!time.ok) return failure(time.code, time.error, state);
  const placements = space.placements.slice();
  placements[placementIndex] = next;
  return commitEdit(state, index, space, {
    placements,
    action: "rotate",
    placementId,
    before: clone(placement),
    after: clone(next),
    now: time.now,
    code: "rotated"
  });
}

export function removeProp(state, spaceId, placementId, now) {
  const guard = placementEditGuard(state, spaceId, placementId);
  if (guard && !guard.ok) return guard;
  const { index, space, placementIndex, placement } = guard;
  const time = resolveNow(now, latestTimestamp(space));
  if (!time.ok) return failure(time.code, time.error, state);
  return commitEdit(state, index, space, {
    placements: space.placements.filter((_, position) => position !== placementIndex),
    action: "remove",
    placementId,
    before: clone(placement),
    after: null,
    now: time.now,
    code: "removed"
  });
}

// ---- undo / redo replay ----

function applyHistoryEntry(placements, entry, direction) {
  const from = direction === "undo" ? entry.after : entry.before;
  const to = direction === "undo" ? entry.before : entry.after;
  const index = placements.findIndex(placement => placement.placementId === entry.placementId);
  if (to === null) {
    if (index === -1) {
      return {
        ok: false,
        code: "history-mismatch",
        error: `placementId: "${entry.placementId}" is missing from the layout`
      };
    }
    if (!deepEqual(placements[index], from)) {
      return {
        ok: false,
        code: "history-mismatch",
        error: `placementId: "${entry.placementId}" does not match the history snapshot`
      };
    }
    return { ok: true, placements: placements.filter((_, position) => position !== index) };
  }
  if (index === -1) {
    if (from !== null) {
      return {
        ok: false,
        code: "history-mismatch",
        error: `placementId: "${entry.placementId}" is missing from the layout`
      };
    }
    return { ok: true, placements: [...placements, clone(to)] };
  }
  if (!deepEqual(placements[index], from)) {
    return {
      ok: false,
      code: "history-mismatch",
      error: `placementId: "${entry.placementId}" does not match the history snapshot`
    };
  }
  const next = placements.slice();
  next[index] = clone(to);
  return { ok: true, placements: next };
}

function replay(state, spaceId, direction, now) {
  const guard = stateGuard(state);
  if (guard) return guard;
  const spaceResult = spaceGuard(state, spaceId);
  if (!spaceResult.ok) return spaceResult;
  const { index, space } = spaceResult;
  const { cursor, entries } = space.history;
  if (direction === "undo" && cursor <= 0) {
    return failure("nothing-to-undo", "history: cursor is at the beginning", state);
  }
  if (direction === "redo" && cursor >= entries.length) {
    return failure("nothing-to-redo", "history: cursor is at the end", state);
  }
  const entry = direction === "undo" ? entries[cursor - 1] : entries[cursor];
  const applied = applyHistoryEntry(space.placements, entry, direction);
  if (!applied.ok) return failure(applied.code, applied.error, state);
  const time = resolveNow(now, latestTimestamp(space));
  if (!time.ok) return failure(time.code, time.error, state);
  const nextSpace = {
    ...space,
    placements: applied.placements,
    history: { ...space.history, cursor: cursor + (direction === "undo" ? -1 : 1) },
    updatedAtMs: time.now
  };
  const errors = validateSpaceLayout(nextSpace, state.policy);
  if (errors.length) return failure("invalid-state", errors[0], state);
  const spaces = state.spaces.slice();
  spaces[index] = nextSpace;
  return success(direction === "undo" ? "undone" : "redone", { ...state, spaces });
}

export function undo(state, spaceId, now) {
  return replay(state, spaceId, "undo", now);
}

export function redo(state, spaceId, now) {
  return replay(state, spaceId, "redo", now);
}
