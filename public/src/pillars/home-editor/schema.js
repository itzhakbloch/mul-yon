// Pure home-editor pillar schemas, validators, and factories (M1).
// Platform-neutral: no DOM, storage, network, or WebGL dependencies.
//
// A personal space owns a declarative prop layout plus an undo/redo history.
// Placement concepts mirror public/src/prop-inspector.js so home layouts stay
// compatible with the existing world prop schema: kebab-case ids, finite
// bounded x/y/z positions, bounded width/height/depth, and shelf/floor/
// counter/wall surfaces.
//
// Coordinate assumptions (v1):
// - A placement's `position` is the BOTTOM-CENTER anchor of its bounding box:
//   x/z is the center of the footprint and y is the bottom face.
// - A space interior is centered on x/z with its floor at y = 0:
//   x in [-width/2, width/2], y in [0, height], z in [-depth/2, depth/2].
// - `rotationY` turns the prop around the anchor; collision bounds use the
//   axis-aligned bounding box of the rotated footprint.

export const HOME_EDITOR_SCHEMA_VERSION = 1;

export const SPACE_TYPES = Object.freeze(["studio", "apartment", "house", "gallery", "workshop"]);

// Same surfaces (and order) as PROP_PLACEMENTS in public/src/prop-inspector.js.
export const PLACEMENT_SURFACES = Object.freeze(["shelf", "floor", "counter", "wall"]);

// v1 supports exactly one anchor convention: bottom-center.
export const PLACEMENT_ANCHORS = Object.freeze(["bottom-center"]);

export const HISTORY_ACTIONS = Object.freeze(["place", "move", "rotate", "remove"]);

export const MAX_SPACES = 50;
export const MAX_PLACEMENTS_PER_SPACE = 64;
export const MAX_HISTORY_ENTRIES = 100;
export const MAX_SPACE_ID_SERIAL = 999999999999;

export const MIN_PROP_BOUND_METERS = 0.05;
export const MAX_PROP_BOUND_METERS = 10;
export const MIN_INTERIOR_METERS = 1;
export const MAX_INTERIOR_METERS = 100;
export const MAX_WORLD_POSITION = 100000;
export const MAX_ROTATION_DEGREES = 360;
export const MAX_COLLISION_PADDING_METERS = 2;

export const MIN_LABEL_CHARS = 2;
export const MAX_LABEL_CHARS = 80;

// Raw PII / biometric field names are never accepted in editor state.
export const RAW_PII_FIELD_NAMES = new Set([
  "biometricData",
  "biometric",
  "rawPii",
  "pii",
  "email",
  "phone",
  "fullName",
  "realName",
  "identityCard",
  "governmentId",
  "irisImage",
  "rawIris",
  "irisCode",
  "biometricSample",
  "template",
  "dateOfBirth",
  "socialId"
]);

// Geometry comparisons allow exactly-touching edges and absorb float noise.
export const AABB_EPSILON = 1e-6;
const AABB_PRECISION_DIGITS = 9;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORLD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const SPACE_ID_PATTERN = /^space-[0-9]{4,12}$/;
const HISTORY_ID_PATTERN = /^history-[0-9]{4,12}$/;

const POLICY_KEYS = new Set([
  "version",
  "maxSpaces",
  "maxPlacementsPerSpace",
  "maxHistoryEntries",
  "collisionPaddingMeters"
]);
const PLACEMENT_KEYS = new Set([
  "placementId",
  "propId",
  "label",
  "surface",
  "anchor",
  "position",
  "rotationY",
  "bounds"
]);
const POSITION_KEYS = new Set(["x", "y", "z"]);
const BOUNDS_KEYS = new Set(["width", "height", "depth"]);
const INTERIOR_KEYS = new Set(["width", "height", "depth"]);
const HISTORY_ENTRY_KEYS = new Set([
  "version",
  "entryId",
  "action",
  "placementId",
  "before",
  "after",
  "appliedAtMs"
]);
const HISTORY_KEYS = new Set(["version", "cursor", "entries"]);
const LAYOUT_KEYS = new Set([
  "version",
  "spaceId",
  "ownerId",
  "worldId",
  "label",
  "spaceType",
  "interior",
  "placements",
  "history",
  "updatedAtMs"
]);
const STATE_KEYS = new Set(["version", "policy", "nextSpaceNumber", "spaces"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function isMember(list, value) {
  return typeof value === "string" && list.includes(value);
}

function isPrintableText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  return value.trim().length >= minLength && value.length <= maxLength;
}

function isKebabId(value, maxLength = 48) {
  return typeof value === "string" && value.length <= maxLength && ID_PATTERN.test(value);
}

function isWorldId(value) {
  return typeof value === "string" && WORLD_ID_PATTERN.test(value) && !value.includes("..");
}

export function isValidSpaceId(value) {
  return typeof value === "string" && SPACE_ID_PATTERN.test(value);
}

export function isValidHistoryEntryId(value) {
  return typeof value === "string" && HISTORY_ID_PATTERN.test(value);
}

// Collects paths (e.g. "email", "spaces[0].biometricData") of raw PII /
// biometric field names anywhere inside a value.
export function findRawPiiFields(value) {
  const found = [];
  const visit = (node, path) => {
    if (Array.isArray(node)) {
      for (let index = 0; index < node.length; index += 1) visit(node[index], `${path}[${index}]`);
      return;
    }
    if (!isPlainObject(node)) return;
    for (const key of Object.keys(node)) {
      if (RAW_PII_FIELD_NAMES.has(key)) {
        found.push(path ? `${path}.${key}` : key);
      } else {
        visit(node[key], path ? `${path}.${key}` : key);
      }
    }
  };
  visit(value, "");
  return found;
}

function checkKeys(value, allowed, label, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function roundMeters(value) {
  const factor = 10 ** AABB_PRECISION_DIGITS;
  return Math.round(value * factor) / factor;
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

// ---- shape predicates used by geometry helpers ----

function isPosition(value) {
  return (
    isPlainObject(value) &&
    Object.keys(value).length === POSITION_KEYS.size &&
    Object.keys(value).every(key => POSITION_KEYS.has(key)) &&
    [...POSITION_KEYS].every(
      axis => isFiniteNumber(value[axis]) && Math.abs(value[axis]) <= MAX_WORLD_POSITION
    )
  );
}

function isBounds(value) {
  return (
    isPlainObject(value) &&
    Object.keys(value).length === BOUNDS_KEYS.size &&
    Object.keys(value).every(key => BOUNDS_KEYS.has(key)) &&
    [...BOUNDS_KEYS].every(
      dimension =>
        isFiniteNumber(value[dimension]) &&
        value[dimension] >= MIN_PROP_BOUND_METERS &&
        value[dimension] <= MAX_PROP_BOUND_METERS
    )
  );
}

function isInterior(value) {
  return (
    isPlainObject(value) &&
    Object.keys(value).length === INTERIOR_KEYS.size &&
    Object.keys(value).every(key => INTERIOR_KEYS.has(key)) &&
    [...INTERIOR_KEYS].every(
      dimension =>
        isFiniteNumber(value[dimension]) &&
        value[dimension] >= MIN_INTERIOR_METERS &&
        value[dimension] <= MAX_INTERIOR_METERS
    )
  );
}

// ---- field validators ----

function appendPositionErrors(position, label, errors) {
  if (!isPlainObject(position)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  checkKeys(position, POSITION_KEYS, label, errors);
  let valid = true;
  for (const axis of POSITION_KEYS) {
    const value = position[axis];
    if (!isFiniteNumber(value) || Math.abs(value) > MAX_WORLD_POSITION) {
      errors.push(`${label}.${axis}: expected a number from -${MAX_WORLD_POSITION} to ${MAX_WORLD_POSITION}`);
      valid = false;
    }
  }
  return valid;
}

function appendBoundsErrors(bounds, label, errors) {
  if (!isPlainObject(bounds)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  checkKeys(bounds, BOUNDS_KEYS, label, errors);
  let valid = true;
  for (const dimension of BOUNDS_KEYS) {
    const value = bounds[dimension];
    if (!isFiniteNumber(value) || value < MIN_PROP_BOUND_METERS || value > MAX_PROP_BOUND_METERS) {
      errors.push(`${label}.${dimension}: expected a number from ${MIN_PROP_BOUND_METERS} to ${MAX_PROP_BOUND_METERS}`);
      valid = false;
    }
  }
  return valid;
}

function appendInteriorErrors(interior, label, errors) {
  if (!isPlainObject(interior)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  checkKeys(interior, INTERIOR_KEYS, label, errors);
  let valid = true;
  for (const dimension of INTERIOR_KEYS) {
    const value = interior[dimension];
    if (!isFiniteNumber(value) || value < MIN_INTERIOR_METERS || value > MAX_INTERIOR_METERS) {
      errors.push(`${label}.${dimension}: expected a number from ${MIN_INTERIOR_METERS} to ${MAX_INTERIOR_METERS}`);
      valid = false;
    }
  }
  return valid && Object.keys(interior).every(key => INTERIOR_KEYS.has(key));
}

function appendRotationErrors(rotationY, label, errors) {
  if (!isFiniteNumber(rotationY) || rotationY < 0 || rotationY >= MAX_ROTATION_DEGREES) {
    errors.push(`${label}: expected a number from 0 (inclusive) to ${MAX_ROTATION_DEGREES} (exclusive)`);
    return false;
  }
  return true;
}

// ---- policy ----

export function createDefaultHomeEditorPolicy() {
  return {
    version: HOME_EDITOR_SCHEMA_VERSION,
    maxSpaces: MAX_SPACES,
    maxPlacementsPerSpace: MAX_PLACEMENTS_PER_SPACE,
    maxHistoryEntries: MAX_HISTORY_ENTRIES,
    collisionPaddingMeters: 0
  };
}

export function validateHomeEditorPolicy(policy) {
  const errors = [];
  if (!isPlainObject(policy)) return ["policy: expected a plain object"];
  checkKeys(policy, POLICY_KEYS, "policy", errors);
  if (policy.version !== HOME_EDITOR_SCHEMA_VERSION) {
    errors.push(`policy.version: expected ${HOME_EDITOR_SCHEMA_VERSION}`);
  }
  if (!Number.isInteger(policy.maxSpaces) || policy.maxSpaces < 1 || policy.maxSpaces > MAX_SPACES) {
    errors.push(`policy.maxSpaces: expected an integer from 1 to ${MAX_SPACES}`);
  }
  if (
    !Number.isInteger(policy.maxPlacementsPerSpace) ||
    policy.maxPlacementsPerSpace < 1 ||
    policy.maxPlacementsPerSpace > MAX_PLACEMENTS_PER_SPACE
  ) {
    errors.push(`policy.maxPlacementsPerSpace: expected an integer from 1 to ${MAX_PLACEMENTS_PER_SPACE}`);
  }
  if (
    !Number.isInteger(policy.maxHistoryEntries) ||
    policy.maxHistoryEntries < 1 ||
    policy.maxHistoryEntries > MAX_HISTORY_ENTRIES
  ) {
    errors.push(`policy.maxHistoryEntries: expected an integer from 1 to ${MAX_HISTORY_ENTRIES}`);
  }
  if (
    !isFiniteNumber(policy.collisionPaddingMeters) ||
    policy.collisionPaddingMeters < 0 ||
    policy.collisionPaddingMeters > MAX_COLLISION_PADDING_METERS
  ) {
    errors.push(`policy.collisionPaddingMeters: expected a number from 0 to ${MAX_COLLISION_PADDING_METERS}`);
  }
  return errors;
}

// ---- placements ----

export function createPlacement({
  placementId,
  propId,
  label,
  surface = "floor",
  position,
  rotationY = 0,
  bounds
} = {}) {
  return {
    placementId,
    propId,
    label,
    surface,
    anchor: "bottom-center",
    position: structuredClone(position),
    rotationY,
    bounds: structuredClone(bounds)
  };
}

function appendPlacementErrors(placement, label, errors) {
  if (!isPlainObject(placement)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(placement, PLACEMENT_KEYS, label, errors);
  if (!isKebabId(placement.placementId)) {
    errors.push(`${label}.placementId: expected a kebab-case identifier of at most 48 characters`);
  }
  if (!isKebabId(placement.propId)) {
    errors.push(`${label}.propId: expected a kebab-case identifier of at most 48 characters`);
  }
  if (!isPrintableText(placement.label, MIN_LABEL_CHARS, MAX_LABEL_CHARS)) {
    errors.push(`${label}.label: expected ${MIN_LABEL_CHARS}-${MAX_LABEL_CHARS} printable characters`);
  }
  if (!isMember(PLACEMENT_SURFACES, placement.surface)) {
    errors.push(`${label}.surface: expected one of ${PLACEMENT_SURFACES.join(", ")}`);
  }
  if (!isMember(PLACEMENT_ANCHORS, placement.anchor)) {
    errors.push(`${label}.anchor: expected "${PLACEMENT_ANCHORS.join('", "')}" (position is the bottom-center of the prop)`);
  }
  appendPositionErrors(placement.position, `${label}.position`, errors);
  appendRotationErrors(placement.rotationY, `${label}.rotationY`, errors);
  appendBoundsErrors(placement.bounds, `${label}.bounds`, errors);
}

export function validatePlacement(placement) {
  const errors = [];
  appendPlacementErrors(placement, "placement", errors);
  return errors;
}

/**
 * Axis-aligned bounding box of a bottom-center anchored placement.
 * x/z are centered on the anchor, y is the bottom face, and the footprint is
 * rotated around the anchor by `rotationY`. Returns null for malformed input.
 */
export function getPlacementAabb(placement) {
  if (!isPlainObject(placement)) return null;
  if (placement.anchor !== "bottom-center") return null;
  if (!isPosition(placement.position) || !isBounds(placement.bounds)) return null;
  if (!isFiniteNumber(placement.rotationY)) return null;
  const radians = (placement.rotationY * Math.PI) / 180;
  const normalize = value => (Math.abs(value) < 1e-12 ? 0 : Math.abs(value));
  const cos = normalize(Math.cos(radians));
  const sin = normalize(Math.sin(radians));
  const halfWidth = (placement.bounds.width * cos + placement.bounds.depth * sin) / 2;
  const halfDepth = (placement.bounds.width * sin + placement.bounds.depth * cos) / 2;
  const { x, y, z } = placement.position;
  return {
    minX: roundMeters(x - halfWidth),
    maxX: roundMeters(x + halfWidth),
    minY: roundMeters(y),
    maxY: roundMeters(y + placement.bounds.height),
    minZ: roundMeters(z - halfDepth),
    maxZ: roundMeters(z + halfDepth)
  };
}

export function getInteriorAabb(interior) {
  if (!isInterior(interior)) return null;
  return {
    minX: roundMeters(-interior.width / 2),
    maxX: roundMeters(interior.width / 2),
    minY: 0,
    maxY: roundMeters(interior.height),
    minZ: roundMeters(-interior.depth / 2),
    maxZ: roundMeters(interior.depth / 2)
  };
}

export function isPlacementWithinInterior(placement, interior) {
  const box = getPlacementAabb(placement);
  const room = getInteriorAabb(interior);
  if (!box || !room) return false;
  return (
    box.minX >= room.minX - AABB_EPSILON &&
    box.maxX <= room.maxX + AABB_EPSILON &&
    box.minY >= room.minY - AABB_EPSILON &&
    box.maxY <= room.maxY + AABB_EPSILON &&
    box.minZ >= room.minZ - AABB_EPSILON &&
    box.maxZ <= room.maxZ + AABB_EPSILON
  );
}

function aabbsOverlap(a, b, paddingMeters) {
  const inflate = paddingMeters / 2;
  return (
    a.minX - inflate < b.maxX &&
    a.maxX + inflate > b.minX &&
    a.minY - inflate < b.maxY &&
    a.maxY + inflate > b.minY &&
    a.minZ - inflate < b.maxZ &&
    a.maxZ + inflate > b.minZ
  );
}

/**
 * Deterministic list of colliding placement pairs ({ a, b } placement ids).
 * Exactly touching faces are allowed; `paddingMeters` demands that much
 * clearance between bounding boxes before a pair counts as separated.
 */
export function findPlacementCollisions(placements, paddingMeters = 0) {
  if (!Array.isArray(placements)) return [];
  const padding = isFiniteNumber(paddingMeters) && paddingMeters > 0 ? paddingMeters : 0;
  const entries = [];
  placements.forEach((placement, index) => {
    const box = getPlacementAabb(placement);
    if (!box) return;
    const id = isPlainObject(placement) && isKebabId(placement.placementId)
      ? placement.placementId
      : `#${index}`;
    entries.push({ id, box });
  });
  const collisions = [];
  for (let first = 0; first < entries.length; first += 1) {
    for (let second = first + 1; second < entries.length; second += 1) {
      if (aabbsOverlap(entries[first].box, entries[second].box, padding)) {
        collisions.push({ a: entries[first].id, b: entries[second].id });
      }
    }
  }
  return collisions;
}

// ---- placement snapshots & undo/redo history ----

// A snapshot is a full placement record at a point in time, so undo/redo can
// restore removed props (including prop id, label, and anchor) losslessly.
function appendSnapshotErrors(snapshot, label, errors) {
  appendPlacementErrors(snapshot, label, errors);
}

export function validatePlacementSnapshot(snapshot) {
  const errors = [];
  appendSnapshotErrors(snapshot, "snapshot", errors);
  return errors;
}

export function createHistoryEntry({
  entryId,
  action,
  placementId,
  before = null,
  after = null,
  appliedAtMs = 0
} = {}) {
  return {
    version: HOME_EDITOR_SCHEMA_VERSION,
    entryId,
    action,
    placementId,
    before: structuredClone(before),
    after: structuredClone(after),
    appliedAtMs
  };
}

function appendHistoryEntryErrors(entry, label, errors) {
  if (!isPlainObject(entry)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(entry, HISTORY_ENTRY_KEYS, label, errors);
  if (entry.version !== HOME_EDITOR_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${HOME_EDITOR_SCHEMA_VERSION}`);
  }
  if (!isValidHistoryEntryId(entry.entryId)) {
    errors.push(`${label}.entryId: expected an id such as history-0001`);
  }
  const actionValid = isMember(HISTORY_ACTIONS, entry.action);
  if (!actionValid) {
    errors.push(`${label}.action: expected one of ${HISTORY_ACTIONS.join(", ")}`);
  }
  if (!isKebabId(entry.placementId)) {
    errors.push(`${label}.placementId: expected a kebab-case identifier of at most 48 characters`);
  }
  if (!isTimestamp(entry.appliedAtMs)) {
    errors.push(`${label}.appliedAtMs: expected a non-negative integer`);
  }
  if (entry.before !== null) appendSnapshotErrors(entry.before, `${label}.before`, errors);
  if (entry.after !== null) appendSnapshotErrors(entry.after, `${label}.after`, errors);
  if (!actionValid) return;

  if (entry.action === "place") {
    if (entry.before !== null) errors.push(`${label}.before: place entries must start from null`);
    if (entry.after === null) errors.push(`${label}.after: place entries must record the placed snapshot`);
  } else if (entry.action === "remove") {
    if (entry.before === null) errors.push(`${label}.before: remove entries must record the removed snapshot`);
    if (entry.after !== null) errors.push(`${label}.after: remove entries must end at null`);
  } else if (entry.before === null || entry.after === null) {
    errors.push(`${label}: ${entry.action} entries require both before and after snapshots`);
  } else if (isPlainObject(entry.before) && isPlainObject(entry.after)) {
    if (!deepEqual(entry.before.bounds, entry.after.bounds)) {
      errors.push(`${label}: ${entry.action} entries must not change prop bounds`);
    }
    if (
      entry.before.propId !== entry.after.propId ||
      entry.before.label !== entry.after.label ||
      entry.before.anchor !== entry.after.anchor
    ) {
      errors.push(`${label}: ${entry.action} entries must keep prop identity and anchor`);
    }
    if (entry.action === "move") {
      if (entry.before.rotationY !== entry.after.rotationY) {
        errors.push(`${label}: move entries must not change rotationY`);
      }
      if (
        deepEqual(entry.before.position, entry.after.position) &&
        entry.before.surface === entry.after.surface
      ) {
        errors.push(`${label}: move entries must change position or surface`);
      }
    } else {
      if (
        !deepEqual(entry.before.position, entry.after.position) ||
        entry.before.surface !== entry.after.surface
      ) {
        errors.push(`${label}: rotate entries may only change rotationY`);
      }
      if (entry.before.rotationY === entry.after.rotationY) {
        errors.push(`${label}: rotate entries must change rotationY`);
      }
    }
  }
  for (const side of ["before", "after"]) {
    const snapshot = entry[side];
    if (!isPlainObject(snapshot)) continue;
    if (
      isKebabId(entry.placementId) &&
      isKebabId(snapshot.placementId) &&
      snapshot.placementId !== entry.placementId
    ) {
      errors.push(`${label}.${side}.placementId: must match the history entry placementId`);
    }
  }
}

export function validateHistoryEntry(entry) {
  const errors = [];
  appendHistoryEntryErrors(entry, "historyEntry", errors);
  return errors;
}

function appendHistoryErrors(history, label, errors, maxEntries) {
  if (!isPlainObject(history)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(history, HISTORY_KEYS, label, errors);
  if (history.version !== HOME_EDITOR_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${HOME_EDITOR_SCHEMA_VERSION}`);
  }
  const entries = history.entries;
  if (!Array.isArray(entries)) {
    errors.push(`${label}.entries: expected an array`);
  } else {
    if (Number.isInteger(maxEntries) && entries.length > maxEntries) {
      errors.push(`${label}.entries: at most ${maxEntries} entries are allowed`);
    }
    const seenEntryIds = new Set();
    // Snapshot chain per placement: the next `before` must equal the previous
    // `after` (null while the placement is absent). This keeps undo/redo
    // records replayable in order, on both sides of the cursor.
    const lastAfter = new Map();
    let previousTimestamp = null;
    let previousSerial = null;
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      const entryLabel = `${label}.entries[${index}]`;
      appendHistoryEntryErrors(entry, entryLabel, errors);
      if (!isPlainObject(entry)) continue;
      if (isValidHistoryEntryId(entry.entryId)) {
        if (seenEntryIds.has(entry.entryId)) {
          errors.push(`${entryLabel}.entryId: duplicate history entry "${entry.entryId}"`);
        } else {
          seenEntryIds.add(entry.entryId);
        }
        const serial = Number(entry.entryId.slice("history-".length));
        if (previousSerial !== null && serial <= previousSerial) {
          errors.push(`${entryLabel}.entryId: history ids must increase in order`);
        }
        previousSerial = serial;
      }
      if (isTimestamp(entry.appliedAtMs)) {
        if (previousTimestamp !== null && entry.appliedAtMs < previousTimestamp) {
          errors.push(`${entryLabel}.appliedAtMs: must not go backwards`);
        }
        previousTimestamp = entry.appliedAtMs;
      }
      if (isKebabId(entry.placementId)) {
        const expectedBefore = lastAfter.has(entry.placementId) ? lastAfter.get(entry.placementId) : null;
        if (!deepEqual(entry.before, expectedBefore)) {
          errors.push(
            `${entryLabel}.before: must continue the previous after snapshot for "${entry.placementId}"`
          );
        }
        lastAfter.set(entry.placementId, entry.after === undefined ? null : entry.after);
      }
    }
  }
  const entryCount = Array.isArray(entries) ? entries.length : 0;
  if (!Number.isInteger(history.cursor) || history.cursor < 0 || history.cursor > entryCount) {
    errors.push(`${label}.cursor: expected an integer from 0 to entries.length`);
  }
}

export function validateUndoRedoHistory(history, maxEntries = MAX_HISTORY_ENTRIES) {
  const errors = [];
  appendHistoryErrors(history, "history", errors, maxEntries);
  return errors;
}

// `cursor` counts applied entries: entries[0..cursor) are applied and
// entries[cursor..] are redoable.
export function createUndoRedoHistory(entries = []) {
  if (!Array.isArray(entries)) throw new TypeError("entries: expected an array");
  const cloned = structuredClone(entries);
  return {
    version: HOME_EDITOR_SCHEMA_VERSION,
    cursor: cloned.length,
    entries: cloned
  };
}

// ---- personal space layouts ----

export function createSpaceLayout({
  spaceId,
  ownerId,
  worldId,
  label,
  spaceType,
  interior,
  placements = [],
  history = createUndoRedoHistory(),
  updatedAtMs = 0
} = {}) {
  return {
    version: HOME_EDITOR_SCHEMA_VERSION,
    spaceId,
    ownerId,
    worldId,
    label,
    spaceType,
    interior: structuredClone(interior),
    placements: structuredClone(placements),
    history: structuredClone(history),
    updatedAtMs
  };
}

function appendSpaceLayoutErrors(layout, label, errors, policy) {
  if (!isPlainObject(layout)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(layout, LAYOUT_KEYS, label, errors);
  if (layout.version !== HOME_EDITOR_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${HOME_EDITOR_SCHEMA_VERSION}`);
  }
  if (!isValidSpaceId(layout.spaceId)) {
    errors.push(`${label}.spaceId: expected an id such as space-0001`);
  }
  if (!isKebabId(layout.ownerId)) {
    errors.push(`${label}.ownerId: expected an opaque kebab-case identifier of at most 48 characters`);
  }
  if (!isWorldId(layout.worldId)) {
    errors.push(`${label}.worldId: expected a safe world identifier`);
  }
  if (!isPrintableText(layout.label, MIN_LABEL_CHARS, MAX_LABEL_CHARS)) {
    errors.push(`${label}.label: expected ${MIN_LABEL_CHARS}-${MAX_LABEL_CHARS} printable characters`);
  }
  if (!isMember(SPACE_TYPES, layout.spaceType)) {
    errors.push(`${label}.spaceType: expected one of ${SPACE_TYPES.join(", ")}`);
  }
  const interiorValid = appendInteriorErrors(layout.interior, `${label}.interior`, errors);
  if (!isTimestamp(layout.updatedAtMs)) {
    errors.push(`${label}.updatedAtMs: expected a non-negative integer`);
  }

  if (!Array.isArray(layout.placements)) {
    errors.push(`${label}.placements: expected an array`);
  } else {
    if (Number.isInteger(policy.maxPlacementsPerSpace) && layout.placements.length > policy.maxPlacementsPerSpace) {
      errors.push(`${label}.placements: at most ${policy.maxPlacementsPerSpace} placements are allowed`);
    }
    const seenPlacementIds = new Set();
    layout.placements.forEach((placement, index) => {
      const placementLabel = `${label}.placements[${index}]`;
      appendPlacementErrors(placement, placementLabel, errors);
      if (isPlainObject(placement) && isKebabId(placement.placementId)) {
        if (seenPlacementIds.has(placement.placementId)) {
          errors.push(`${placementLabel}.placementId: duplicate placement "${placement.placementId}"`);
        } else {
          seenPlacementIds.add(placement.placementId);
        }
      }
      if (interiorValid && getPlacementAabb(placement) && !isPlacementWithinInterior(placement, layout.interior)) {
        errors.push(`${placementLabel}: bottom-center bounds must fit inside the space interior`);
      }
    });
    const padding = isFiniteNumber(policy.collisionPaddingMeters) ? policy.collisionPaddingMeters : 0;
    for (const collision of findPlacementCollisions(layout.placements, padding)) {
      const clearance = padding > 0 ? ` within ${padding} m clearance` : "";
      errors.push(`${label}.placements: "${collision.a}" collides with "${collision.b}"${clearance}`);
    }
  }

  appendHistoryErrors(layout.history, `${label}.history`, errors, policy.maxHistoryEntries);
}

export function validateSpaceLayout(layout, policy = createDefaultHomeEditorPolicy()) {
  const policyErrors = validateHomeEditorPolicy(policy);
  if (policyErrors.length) return policyErrors;
  const errors = [];
  appendSpaceLayoutErrors(layout, "space", errors, policy);
  return errors;
}

// ---- editor state ----

export function createHomeEditorState(policy = createDefaultHomeEditorPolicy()) {
  const policyErrors = validateHomeEditorPolicy(policy);
  if (policyErrors.length) {
    throw new Error(`Invalid home editor policy: ${policyErrors.join("; ")}`);
  }
  return {
    version: HOME_EDITOR_SCHEMA_VERSION,
    policy: structuredClone(policy),
    nextSpaceNumber: 1,
    spaces: []
  };
}

export function validateHomeEditorState(state) {
  const errors = [];
  if (!isPlainObject(state)) return ["state: expected a plain object"];
  for (const field of findRawPiiFields(state)) {
    errors.push(`state.${field}: raw PII/biometric fields are not allowed`);
  }
  checkKeys(state, STATE_KEYS, "state", errors);
  if (state.version !== HOME_EDITOR_SCHEMA_VERSION) {
    errors.push(`state.version: expected ${HOME_EDITOR_SCHEMA_VERSION}`);
  }
  const policyErrors = validateHomeEditorPolicy(state.policy);
  errors.push(...policyErrors);
  const policyValid = policyErrors.length === 0;
  const nextValid =
    Number.isInteger(state.nextSpaceNumber) &&
    state.nextSpaceNumber >= 1 &&
    state.nextSpaceNumber <= MAX_SPACE_ID_SERIAL + 1;
  if (!nextValid) {
    errors.push(`state.nextSpaceNumber: expected an integer from 1 to ${MAX_SPACE_ID_SERIAL + 1}`);
  }
  if (!Array.isArray(state.spaces)) {
    errors.push("state.spaces: expected an array");
    return errors;
  }
  if (policyValid && state.spaces.length > state.policy.maxSpaces) {
    errors.push(`state.spaces: at most ${state.policy.maxSpaces} spaces are allowed`);
  }
  const policy = policyValid ? state.policy : createDefaultHomeEditorPolicy();
  const seenSpaceIds = new Set();
  for (let index = 0; index < state.spaces.length; index += 1) {
    const space = state.spaces[index];
    const label = `state.spaces[${index}]`;
    appendSpaceLayoutErrors(space, label, errors, policy);
    if (!isPlainObject(space) || !isValidSpaceId(space.spaceId)) continue;
    if (seenSpaceIds.has(space.spaceId)) {
      errors.push(`${label}.spaceId: duplicate space "${space.spaceId}"`);
    } else {
      seenSpaceIds.add(space.spaceId);
    }
    if (nextValid && Number(space.spaceId.slice("space-".length)) >= state.nextSpaceNumber) {
      errors.push(`${label}.spaceId: serial must be below nextSpaceNumber`);
    }
  }
  return errors;
}

// ---- versioned state persistence (M3) ----
// Follows the repository account-store pattern: serialize refuses to write an
// invalid state, and parse always returns a valid, detached state, falling
// back to a fresh default on corrupt, wrong-version, incomplete, or unsafe
// payloads.

export function serializeHomeEditorState(state) {
  const errors = validateHomeEditorState(state);
  if (errors.length) throw new Error(`Invalid home editor state: ${errors.join("; ")}`);
  return JSON.stringify(state);
}

export function parseHomeEditorState(raw, fallbackPolicy = createDefaultHomeEditorPolicy()) {
  // Throws only when fallbackPolicy itself is invalid (a caller bug); every
  // payload problem falls back safely.
  const empty = createHomeEditorState(fallbackPolicy);
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!isPlainObject(data) || data.version !== HOME_EDITOR_SCHEMA_VERSION) return empty;
  // Never resurrect raw PII/biometric payloads from storage.
  if (findRawPiiFields(data).length) return empty;
  if (validateHomeEditorState(data).length) return empty;
  return structuredClone(data);
}
