// Inspectable world prop and shelf metadata validator.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or renderer.
// Props are declarative world data; this module validates their inspect bounds,
// rotation limits, safe return anchor, and accessibility text, and resolves a
// player inspection from a plain position snapshot.

export const PROP_DOCUMENT_VERSION = 1;
export const PROP_PLACEMENTS = Object.freeze(["shelf", "floor", "counter", "wall"]);
export const MAX_PROPS = 64;
export const MAX_SHELVES = 32;
export const MAX_SLOTS_PER_SHELF = 24;
export const MIN_PROP_BOUND_METERS = 0.05;
export const MAX_PROP_BOUND_METERS = 10;
export const MIN_INSPECT_DISTANCE_METERS = 0.5;
export const MAX_INSPECT_DISTANCE_METERS = 10;
export const MAX_WORLD_POSITION = 100000;
export const MAX_SNAP_DEGREES = 90;
export const MAX_PROP_LABEL = 80;
export const MAX_ACCESSIBILITY_DESCRIPTION = 240;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORLD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const DOCUMENT_KEYS = new Set(["version", "props", "shelves"]);
const PROP_KEYS = new Set(["propId", "worldId", "label", "placement", "home", "inspect", "accessibility"]);
const HOME_KEYS = new Set(["position", "rotationY"]);
const POSITION_KEYS = new Set(["x", "y", "z"]);
const INSPECT_KEYS = new Set(["maxDistanceMeters", "bounds", "rotation"]);
const BOUNDS_KEYS = new Set(["width", "height", "depth"]);
const ROTATION_KEYS = new Set(["minPitch", "maxPitch", "minYaw", "maxYaw", "snapDegrees"]);
const ACCESSIBILITY_KEYS = new Set(["label", "description"]);
const SHELF_KEYS = new Set(["shelfId", "worldId", "label", "slots"]);
const SLOT_KEYS = new Set(["slotId", "propId", "position"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  return value.trim().length >= minLength && value.length <= maxLength;
}

function isId(value) {
  return typeof value === "string" && value.length <= 48 && ID_PATTERN.test(value);
}

function isWorldId(value) {
  return typeof value === "string" && WORLD_ID_PATTERN.test(value) && !value.includes("..");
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

function validatePosition(position, label, errors) {
  if (!isPlainObject(position)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  checkKeys(position, POSITION_KEYS, label, errors);
  let valid = true;
  for (const axis of POSITION_KEYS) {
    if (!isFiniteNumber(position[axis]) || Math.abs(position[axis]) > MAX_WORLD_POSITION) {
      errors.push(`${label}.${axis}: expected a number from -${MAX_WORLD_POSITION} to ${MAX_WORLD_POSITION}`);
      valid = false;
    }
  }
  return valid;
}

function isPosition3D(value) {
  return (
    isPlainObject(value) &&
    Object.keys(value).every(key => POSITION_KEYS.has(key)) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    isFiniteNumber(value.z) &&
    Math.abs(value.x) <= MAX_WORLD_POSITION &&
    Math.abs(value.y) <= MAX_WORLD_POSITION &&
    Math.abs(value.z) <= MAX_WORLD_POSITION
  );
}

function validateRotationLimits(rotation, label, errors) {
  if (!isPlainObject(rotation)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(rotation, ROTATION_KEYS, label, errors);
  for (const key of ROTATION_KEYS) {
    if (!isFiniteNumber(rotation[key])) errors.push(`${label}.${key}: expected a finite number`);
  }
  if (!isFiniteNumber(rotation.minPitch) || !isFiniteNumber(rotation.maxPitch)) return;
  if (rotation.minPitch < -90 || rotation.maxPitch > 90 || rotation.minPitch > rotation.maxPitch) {
    errors.push(`${label}: pitch limits must satisfy -90 <= minPitch <= maxPitch <= 90`);
  }
  if (!isFiniteNumber(rotation.minYaw) || !isFiniteNumber(rotation.maxYaw)) return;
  if (rotation.minYaw < -180 || rotation.maxYaw > 180 || rotation.minYaw > rotation.maxYaw) {
    errors.push(`${label}: yaw limits must satisfy -180 <= minYaw <= maxYaw <= 180`);
  }
  if (!isFiniteNumber(rotation.snapDegrees) || rotation.snapDegrees < 0 || rotation.snapDegrees > MAX_SNAP_DEGREES) {
    errors.push(`${label}.snapDegrees: expected a number from 0 to ${MAX_SNAP_DEGREES}`);
  }
}

function validatePropEntry(prop, label, errors, seenPropIds) {
  if (!isPlainObject(prop)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(prop, PROP_KEYS, label, errors);
  if (!isId(prop.propId)) {
    errors.push(`${label}.propId: expected a kebab-case identifier`);
  } else {
    if (seenPropIds.has(prop.propId)) errors.push(`${label}.propId: duplicate prop "${prop.propId}"`);
    seenPropIds.add(prop.propId);
  }
  if (!isWorldId(prop.worldId)) errors.push(`${label}.worldId: expected a safe world identifier`);
  if (!isBoundedText(prop.label, 2, MAX_PROP_LABEL)) {
    errors.push(`${label}.label: expected 2-${MAX_PROP_LABEL} printable characters`);
  }
  if (!PROP_PLACEMENTS.includes(prop.placement)) {
    errors.push(`${label}.placement: expected one of ${PROP_PLACEMENTS.join(", ")}`);
  }
  if (!isPlainObject(prop.home)) {
    errors.push(`${label}.home: expected a plain object`);
  } else {
    checkKeys(prop.home, HOME_KEYS, `${label}.home`, errors);
    validatePosition(prop.home.position, `${label}.home.position`, errors);
    if (!isFiniteNumber(prop.home.rotationY) || prop.home.rotationY < 0 || prop.home.rotationY >= 360) {
      errors.push(`${label}.home.rotationY: expected a number from 0 (inclusive) to 360 (exclusive)`);
    }
  }
  if (!isPlainObject(prop.inspect)) {
    errors.push(`${label}.inspect: expected a plain object`);
  } else {
    checkKeys(prop.inspect, INSPECT_KEYS, `${label}.inspect`, errors);
    if (
      !isFiniteNumber(prop.inspect.maxDistanceMeters) ||
      prop.inspect.maxDistanceMeters < MIN_INSPECT_DISTANCE_METERS ||
      prop.inspect.maxDistanceMeters > MAX_INSPECT_DISTANCE_METERS
    ) {
      errors.push(
        `${label}.inspect.maxDistanceMeters: expected a number from ${MIN_INSPECT_DISTANCE_METERS} to ${MAX_INSPECT_DISTANCE_METERS}`
      );
    }
    if (!isPlainObject(prop.inspect.bounds)) {
      errors.push(`${label}.inspect.bounds: expected a plain object`);
    } else {
      checkKeys(prop.inspect.bounds, BOUNDS_KEYS, `${label}.inspect.bounds`, errors);
      for (const dimension of BOUNDS_KEYS) {
        const value = prop.inspect.bounds[dimension];
        if (!isFiniteNumber(value) || value < MIN_PROP_BOUND_METERS || value > MAX_PROP_BOUND_METERS) {
          errors.push(
            `${label}.inspect.bounds.${dimension}: expected a number from ${MIN_PROP_BOUND_METERS} to ${MAX_PROP_BOUND_METERS}`
          );
        }
      }
    }
    validateRotationLimits(prop.inspect.rotation, `${label}.inspect.rotation`, errors);
  }
  if (!isPlainObject(prop.accessibility)) {
    errors.push(`${label}.accessibility: expected a plain object`);
  } else {
    checkKeys(prop.accessibility, ACCESSIBILITY_KEYS, `${label}.accessibility`, errors);
    if (!isBoundedText(prop.accessibility.label, 2, MAX_PROP_LABEL)) {
      errors.push(`${label}.accessibility.label: expected 2-${MAX_PROP_LABEL} printable characters`);
    }
    if (!isBoundedText(prop.accessibility.description, 0, MAX_ACCESSIBILITY_DESCRIPTION)) {
      errors.push(
        `${label}.accessibility.description: expected at most ${MAX_ACCESSIBILITY_DESCRIPTION} printable characters`
      );
    }
  }
}

function validateShelfEntry(shelf, label, errors, seenShelfIds, seenSlotIds) {
  if (!isPlainObject(shelf)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(shelf, SHELF_KEYS, label, errors);
  if (!isId(shelf.shelfId)) {
    errors.push(`${label}.shelfId: expected a kebab-case identifier`);
  } else {
    if (seenShelfIds.has(shelf.shelfId)) errors.push(`${label}.shelfId: duplicate shelf "${shelf.shelfId}"`);
    seenShelfIds.add(shelf.shelfId);
  }
  if (!isWorldId(shelf.worldId)) errors.push(`${label}.worldId: expected a safe world identifier`);
  if (!isBoundedText(shelf.label, 2, MAX_PROP_LABEL)) {
    errors.push(`${label}.label: expected 2-${MAX_PROP_LABEL} printable characters`);
  }
  if (!Array.isArray(shelf.slots)) {
    errors.push(`${label}.slots: expected an array`);
    return;
  }
  if (shelf.slots.length > MAX_SLOTS_PER_SHELF) {
    errors.push(`${label}.slots: at most ${MAX_SLOTS_PER_SHELF} slots are allowed`);
  }
  shelf.slots.forEach((slot, index) => {
    const slotLabel = `${label}.slots[${index}]`;
    if (!isPlainObject(slot)) {
      errors.push(`${slotLabel}: expected a plain object`);
      return;
    }
    checkKeys(slot, SLOT_KEYS, slotLabel, errors);
    if (!isId(slot.slotId)) {
      errors.push(`${slotLabel}.slotId: expected a kebab-case identifier`);
    } else {
      const slotIdentity = `${shelf.shelfId}:${slot.slotId}`;
      if (seenSlotIds.has(slotIdentity)) errors.push(`${slotLabel}.slotId: duplicate slot "${slot.slotId}"`);
      seenSlotIds.add(slotIdentity);
    }
    if (!isId(slot.propId)) errors.push(`${slotLabel}.propId: expected a kebab-case identifier`);
    validatePosition(slot.position, `${slotLabel}.position`, errors);
  });
}

function validateCrossReferences(props, shelves, errors) {
  const propById = new Map();
  for (const prop of props) {
    if (isPlainObject(prop) && isId(prop.propId) && !propById.has(prop.propId)) propById.set(prop.propId, prop);
  }
  const placementByProp = new Map();
  for (const shelf of shelves) {
    if (!isPlainObject(shelf) || !Array.isArray(shelf.slots)) continue;
    for (const slot of shelf.slots) {
      if (!isPlainObject(slot) || !isId(slot.propId)) continue;
      const prop = propById.get(slot.propId);
      const slotLabel = `shelves.${shelf.shelfId}.slot.${slot.slotId}`;
      if (!prop) {
        errors.push(`${slotLabel}: references missing prop "${slot.propId}"`);
        continue;
      }
      if (isWorldId(shelf.worldId) && isWorldId(prop.worldId) && shelf.worldId !== prop.worldId) {
        errors.push(`${slotLabel}: prop "${slot.propId}" belongs to a different world`);
      }
      if (placementByProp.has(slot.propId)) {
        errors.push(`${slotLabel}: prop "${slot.propId}" is already placed in "${placementByProp.get(slot.propId)}"`);
      } else {
        placementByProp.set(slot.propId, shelf.shelfId);
      }
    }
  }
  props.forEach((prop, index) => {
    if (!isPlainObject(prop) || !isId(prop.propId) || !PROP_PLACEMENTS.includes(prop.placement)) return;
    const slotCount = placementByProp.has(prop.propId) ? 1 : 0;
    if (prop.placement === "shelf" && slotCount !== 1) {
      errors.push(`props[${index}]: shelf placement requires exactly one shelf slot`);
    }
    if (prop.placement !== "shelf" && slotCount > 0) {
      errors.push(`props[${index}]: ${prop.placement} placement must not be assigned to a shelf slot`);
    }
  });
}

export function validatePropMetadata(prop) {
  const errors = [];
  validatePropEntry(prop, "prop", errors, new Set());
  return errors;
}

export function validatePropDocument(propDocument) {
  const errors = [];
  if (!isPlainObject(propDocument)) return ["propDocument: expected a plain object"];
  checkKeys(propDocument, DOCUMENT_KEYS, "propDocument", errors);
  if (propDocument.version !== PROP_DOCUMENT_VERSION) {
    errors.push(`propDocument.version: expected ${PROP_DOCUMENT_VERSION}`);
  }
  const props = Array.isArray(propDocument.props) ? propDocument.props : null;
  const shelves = Array.isArray(propDocument.shelves) ? propDocument.shelves : null;
  if (!props) {
    errors.push("propDocument.props: expected an array");
  } else {
    if (props.length > MAX_PROPS) errors.push(`propDocument.props: at most ${MAX_PROPS} props are allowed`);
    const seenPropIds = new Set();
    props.forEach((prop, index) => {
      validatePropEntry(prop, `props[${index}]`, errors, seenPropIds);
    });
  }
  if (!shelves) {
    errors.push("propDocument.shelves: expected an array");
  } else {
    if (shelves.length > MAX_SHELVES) errors.push(`propDocument.shelves: at most ${MAX_SHELVES} shelves are allowed`);
    const seenShelfIds = new Set();
    const seenSlotIds = new Set();
    shelves.forEach((shelf, index) => {
      validateShelfEntry(shelf, `shelves[${index}]`, errors, seenShelfIds, seenSlotIds);
    });
  }
  if (props && shelves) validateCrossReferences(props, shelves, errors);
  return errors;
}

export function parsePropDocument(raw) {
  if (typeof raw !== "string") return { ok: false, propDocument: null, errors: ["propDocument: expected JSON text"] };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, propDocument: null, errors: ["propDocument: invalid JSON"] };
  }
  const errors = validatePropDocument(data);
  if (errors.length) return { ok: false, propDocument: null, errors };
  return { ok: true, propDocument: structuredClone(data), errors: [] };
}

export function serializePropDocument(propDocument) {
  const errors = validatePropDocument(propDocument);
  if (errors.length) throw new Error(`Invalid prop document: ${errors.join("; ")}`);
  return JSON.stringify(propDocument);
}

export function getProp(propDocument, propId) {
  if (!isPlainObject(propDocument) || !Array.isArray(propDocument.props)) return null;
  const prop = propDocument.props.find(entry => isPlainObject(entry) && entry.propId === propId);
  return prop ? structuredClone(prop) : null;
}

export function getShelf(propDocument, shelfId) {
  if (!isPlainObject(propDocument) || !Array.isArray(propDocument.shelves)) return null;
  const shelf = propDocument.shelves.find(entry => isPlainObject(entry) && entry.shelfId === shelfId);
  return shelf ? structuredClone(shelf) : null;
}

export function describePropDocument(propDocument) {
  const errors = validatePropDocument(propDocument);
  if (errors.length) return `Prop document unavailable: ${errors[0]}`;
  const worlds = new Set(propDocument.props.map(prop => prop.worldId));
  const slotCount = propDocument.shelves.reduce((total, shelf) => total + shelf.slots.length, 0);
  return `Prop document: ${propDocument.props.length} prop(s) across ${worlds.size} world(s), ${propDocument.shelves.length} shelf/shelves with ${slotCount} slot(s).`;
}

function round(value, places) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

/**
 * Clamp a requested inspect rotation to the prop's limits, then snap it to the
 * configured increment (if any) without leaving the limits.
 */
export function clampInspectRotation(rotationLimits, requested) {
  if (!isPlainObject(rotationLimits)) throw new TypeError("rotationLimits must be a plain object.");
  if (!isPlainObject(requested)) throw new TypeError("requested rotation must be a plain object.");
  for (const key of ROTATION_KEYS) {
    if (!isFiniteNumber(rotationLimits[key])) throw new TypeError(`rotationLimits.${key} must be a finite number.`);
  }
  if (!isFiniteNumber(requested.pitch) || !isFiniteNumber(requested.yaw)) {
    throw new TypeError("requested.pitch and requested.yaw must be finite numbers.");
  }
  if (
    rotationLimits.minPitch < -90 ||
    rotationLimits.maxPitch > 90 ||
    rotationLimits.minPitch > rotationLimits.maxPitch ||
    rotationLimits.minYaw < -180 ||
    rotationLimits.maxYaw > 180 ||
    rotationLimits.minYaw > rotationLimits.maxYaw
  ) {
    throw new RangeError("rotationLimits must describe valid pitch/yaw ranges.");
  }
  if (rotationLimits.snapDegrees < 0 || rotationLimits.snapDegrees > MAX_SNAP_DEGREES) {
    throw new RangeError(`rotationLimits.snapDegrees must be from 0 to ${MAX_SNAP_DEGREES}.`);
  }
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  let pitch = clamp(requested.pitch, rotationLimits.minPitch, rotationLimits.maxPitch);
  let yaw = clamp(requested.yaw, rotationLimits.minYaw, rotationLimits.maxYaw);
  const clamped = pitch !== requested.pitch || yaw !== requested.yaw;
  let snapped = false;
  if (rotationLimits.snapDegrees > 0) {
    const snap = rotationLimits.snapDegrees;
    const snappedPitch = clamp(Math.round(pitch / snap) * snap, rotationLimits.minPitch, rotationLimits.maxPitch);
    const snappedYaw = clamp(Math.round(yaw / snap) * snap, rotationLimits.minYaw, rotationLimits.maxYaw);
    snapped = snappedPitch !== pitch || snappedYaw !== yaw;
    pitch = snappedPitch;
    yaw = snappedYaw;
  }
  return { pitch: round(pitch, 3), yaw: round(yaw, 3), clamped, snapped };
}

function inspectionFailure(code, error) {
  return {
    ok: false,
    code,
    error,
    propId: null,
    worldId: "",
    label: "",
    distanceMeters: null,
    maxDistanceMeters: null,
    inRange: false,
    rotationLimits: null,
    returnAnchor: null,
    accessibility: null,
    reason: ""
  };
}

/**
 * Resolve whether a player position can inspect a prop, returning the allowed
 * rotation limits, the safe return anchor, and the accessibility text.
 */
export function resolvePropInspection(prop, playerPosition) {
  const propErrors = validatePropMetadata(prop);
  if (propErrors.length) return inspectionFailure("invalid-prop", propErrors[0]);
  if (!isPosition3D(playerPosition)) {
    return inspectionFailure("invalid-position", "Player position requires finite x/y/z numbers within bounds.");
  }
  const home = prop.home.position;
  const distance = Math.hypot(playerPosition.x - home.x, playerPosition.y - home.y, playerPosition.z - home.z);
  const inRange = distance <= prop.inspect.maxDistanceMeters;
  return {
    ok: true,
    code: inRange ? "in-range" : "out-of-range",
    error: "",
    propId: prop.propId,
    worldId: prop.worldId,
    label: prop.label,
    distanceMeters: round(distance, 2),
    maxDistanceMeters: prop.inspect.maxDistanceMeters,
    inRange,
    rotationLimits: { ...prop.inspect.rotation },
    returnAnchor: { position: { ...home }, rotationY: prop.home.rotationY },
    accessibility: { ...prop.accessibility },
    reason: inRange
      ? `"${prop.label}" is within reach; rotate within limits and return it home afterwards.`
      : `"${prop.label}" is too far away; move closer before inspecting.`
  };
}

export function describePropInspection(result) {
  if (!isPlainObject(result) || result.ok !== true) {
    const reason =
      isPlainObject(result) && typeof result.error === "string" && result.error ? result.error : "invalid result";
    return `Prop inspection unavailable: ${reason}`;
  }
  if (!result.inRange) {
    return `Prop inspection: "${result.label}" is out of range (${result.distanceMeters} m > ${result.maxDistanceMeters} m).`;
  }
  const rotation = result.rotationLimits;
  return `Prop inspection: "${result.label}" in range at ${result.distanceMeters} m; pitch ${rotation.minPitch}..${rotation.maxPitch}, yaw ${rotation.minYaw}..${rotation.maxYaw}${rotation.snapDegrees > 0 ? `, snap ${rotation.snapDegrees}°` : ""}.`;
}
