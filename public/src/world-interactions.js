// World-to-storefront and theater interaction router.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or renderer access.
// Resolves proximity anchors from a plain world snapshot into deterministic
// storefront/theater interactions so the browser shell can do thin UI wiring.

export const WORLD_INTERACTIONS_VERSION = 1;
export const INTERACTION_KINDS = Object.freeze(["storefront", "theater"]);
export const INTERACTION_MODES = Object.freeze(["exterior", "interior", "any"]);
export const INTERACTION_ACTIONS = Object.freeze({
  storefront: "browse-storefront",
  theater: "watch-theater"
});
export const MAX_INTERACTION_ANCHORS = 128;
export const MIN_INTERACTION_RADIUS_METERS = 0.5;
export const MAX_INTERACTION_RADIUS_METERS = 50;
export const MAX_WORLD_POSITION = 100000;
export const DEFAULT_MAX_RESULTS = 3;
export const MAX_RESULTS_LIMIT = 10;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORLD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const DOCUMENT_KEYS = new Set(["version", "anchors"]);
const ANCHOR_KEYS = new Set([
  "anchorId",
  "kind",
  "worldId",
  "targetId",
  "label",
  "position",
  "radiusMeters",
  "mode"
]);
const OPTIONAL_ANCHOR_KEYS = new Set(["mode"]);
const POSITION_KEYS = new Set(["x", "z"]);
const OPTION_KEYS = new Set(["maxResults"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function isId(value) {
  return typeof value === "string" && value.length <= 48 && ID_PATTERN.test(value);
}

function isWorldId(value) {
  if (typeof value !== "string" || !WORLD_ID_PATTERN.test(value)) return false;
  return !value.includes("..");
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

function validateAnchorPosition(position, label, errors) {
  if (!isPlainObject(position)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(position, POSITION_KEYS, label, errors);
  for (const axis of POSITION_KEYS) {
    if (!isFiniteNumber(position[axis]) || Math.abs(position[axis]) > MAX_WORLD_POSITION) {
      errors.push(`${label}.${axis}: expected a number from -${MAX_WORLD_POSITION} to ${MAX_WORLD_POSITION}`);
    }
  }
}

function validateAnchor(anchor, index, seenAnchorIds, errors) {
  const label = `anchorsDocument.anchors[${index}]`;
  if (!isPlainObject(anchor)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(anchor, ANCHOR_KEYS, label, errors, OPTIONAL_ANCHOR_KEYS);
  if (!isId(anchor.anchorId)) {
    errors.push(`${label}.anchorId: expected a kebab-case identifier`);
  } else {
    if (seenAnchorIds.has(anchor.anchorId)) errors.push(`${label}.anchorId: duplicate anchor "${anchor.anchorId}"`);
    seenAnchorIds.add(anchor.anchorId);
  }
  if (!INTERACTION_KINDS.includes(anchor.kind)) {
    errors.push(`${label}.kind: expected one of ${INTERACTION_KINDS.join(", ")}`);
  }
  if (!isWorldId(anchor.worldId)) errors.push(`${label}.worldId: expected a safe world identifier`);
  if (!isId(anchor.targetId)) errors.push(`${label}.targetId: expected a kebab-case identifier`);
  if (!isBoundedText(anchor.label, 2, 80)) errors.push(`${label}.label: expected 2-80 printable characters`);
  validateAnchorPosition(anchor.position, `${label}.position`, errors);
  if (
    !isFiniteNumber(anchor.radiusMeters) ||
    anchor.radiusMeters < MIN_INTERACTION_RADIUS_METERS ||
    anchor.radiusMeters > MAX_INTERACTION_RADIUS_METERS
  ) {
    errors.push(
      `${label}.radiusMeters: expected a number from ${MIN_INTERACTION_RADIUS_METERS} to ${MAX_INTERACTION_RADIUS_METERS}`
    );
  }
  if ("mode" in anchor && !INTERACTION_MODES.includes(anchor.mode)) {
    errors.push(`${label}.mode: expected one of ${INTERACTION_MODES.join(", ")}`);
  }
}

export function validateInteractionAnchors(anchorsDocument) {
  const errors = [];
  if (!isPlainObject(anchorsDocument)) return ["anchorsDocument: expected a plain object"];
  checkKeys(anchorsDocument, DOCUMENT_KEYS, "anchorsDocument", errors);
  if (anchorsDocument.version !== WORLD_INTERACTIONS_VERSION) {
    errors.push(`anchorsDocument.version: expected ${WORLD_INTERACTIONS_VERSION}`);
  }
  if (!Array.isArray(anchorsDocument.anchors)) {
    errors.push("anchorsDocument.anchors: expected an array");
    return errors;
  }
  if (anchorsDocument.anchors.length > MAX_INTERACTION_ANCHORS) {
    errors.push(`anchorsDocument.anchors: at most ${MAX_INTERACTION_ANCHORS} anchors are allowed`);
  }
  const seenAnchorIds = new Set();
  for (let index = 0; index < anchorsDocument.anchors.length; index += 1) {
    validateAnchor(anchorsDocument.anchors[index], index, seenAnchorIds, errors);
  }
  return errors;
}

export function parseInteractionAnchors(raw) {
  const empty = { version: WORLD_INTERACTIONS_VERSION, anchors: [] };
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (validateInteractionAnchors(data).length) return empty;
  return structuredClone(data);
}

export function serializeInteractionAnchors(anchorsDocument) {
  const errors = validateInteractionAnchors(anchorsDocument);
  if (errors.length) throw new Error(`Invalid interaction anchors: ${errors.join("; ")}`);
  return JSON.stringify(anchorsDocument);
}

export function getInteractionAnchor(anchorsDocument, anchorId) {
  if (!isPlainObject(anchorsDocument) || !Array.isArray(anchorsDocument.anchors)) return null;
  const anchor = anchorsDocument.anchors.find(entry => isPlainObject(entry) && entry.anchorId === anchorId);
  return anchor ? structuredClone(anchor) : null;
}

export function describeInteractionAnchors(anchorsDocument) {
  const errors = validateInteractionAnchors(anchorsDocument);
  if (errors.length) return `Interaction anchors unavailable: ${errors[0]}`;
  const worldCount = new Set(anchorsDocument.anchors.map(anchor => anchor.worldId)).size;
  const storefrontCount = anchorsDocument.anchors.filter(anchor => anchor.kind === "storefront").length;
  const theaterCount = anchorsDocument.anchors.filter(anchor => anchor.kind === "theater").length;
  return `Interaction anchors: ${anchorsDocument.anchors.length} anchor(s) across ${worldCount} world(s) (${storefrontCount} storefront, ${theaterCount} theater).`;
}

export function normalizeInteractionSnapshot(snapshot) {
  if (!isPlainObject(snapshot)) return null;
  if (!isWorldId(snapshot.worldId)) return null;
  const mode = snapshot.mode === undefined ? "exterior" : snapshot.mode;
  if (mode !== "exterior" && mode !== "interior") return null;
  if (!isPlainObject(snapshot.position)) return null;
  const { x, z } = snapshot.position;
  if (!isFiniteNumber(x) || !isFiniteNumber(z)) return null;
  if (Math.abs(x) > MAX_WORLD_POSITION || Math.abs(z) > MAX_WORLD_POSITION) return null;
  return { worldId: snapshot.worldId, mode, position: { x, z } };
}

function interactionFailure(code, error) {
  return { ok: false, code, error, worldId: null, mode: null, primary: null, available: [] };
}

export function resolveWorldInteractions(anchorsDocument, snapshot, options = {}) {
  const documentErrors = validateInteractionAnchors(anchorsDocument);
  if (documentErrors.length) return interactionFailure("invalid-anchors", documentErrors[0]);
  const normalized = normalizeInteractionSnapshot(snapshot);
  if (!normalized) {
    return interactionFailure(
      "invalid-snapshot",
      "Snapshot requires a safe worldId, an exterior/interior mode, and finite x/z position."
    );
  }
  if (!isPlainObject(options)) return interactionFailure("invalid-options", "Options must be a plain object.");
  const optionErrors = [];
  checkKeys(options, OPTION_KEYS, "options", optionErrors, OPTION_KEYS);
  if (
    "maxResults" in options &&
    (!Number.isInteger(options.maxResults) || options.maxResults < 1 || options.maxResults > MAX_RESULTS_LIMIT)
  ) {
    optionErrors.push(`options.maxResults: expected an integer from 1 to ${MAX_RESULTS_LIMIT}`);
  }
  if (optionErrors.length) return interactionFailure("invalid-options", optionErrors[0]);
  const maxResults = "maxResults" in options ? options.maxResults : DEFAULT_MAX_RESULTS;

  const candidates = [];
  for (const anchor of anchorsDocument.anchors) {
    if (anchor.worldId !== normalized.worldId) continue;
    if (anchor.mode !== undefined && anchor.mode !== "any" && anchor.mode !== normalized.mode) continue;
    const dx = anchor.position.x - normalized.position.x;
    const dz = anchor.position.z - normalized.position.z;
    const distanceMeters = Math.hypot(dx, dz);
    if (distanceMeters > anchor.radiusMeters) continue;
    candidates.push({ anchor, distanceMeters });
  }
  candidates.sort((a, b) => {
    if (a.distanceMeters !== b.distanceMeters) return a.distanceMeters - b.distanceMeters;
    return a.anchor.anchorId < b.anchor.anchorId ? -1 : a.anchor.anchorId > b.anchor.anchorId ? 1 : 0;
  });
  const available = candidates.slice(0, maxResults).map(({ anchor, distanceMeters }) => ({
    anchorId: anchor.anchorId,
    kind: anchor.kind,
    targetId: anchor.targetId,
    label: anchor.label,
    action: INTERACTION_ACTIONS[anchor.kind],
    distanceMeters: Math.round(distanceMeters * 100) / 100
  }));
  return {
    ok: true,
    code: available.length ? "resolved" : "none",
    error: "",
    worldId: normalized.worldId,
    mode: normalized.mode,
    primary: available[0] || null,
    available
  };
}

export function describeWorldInteractions(result) {
  if (!isPlainObject(result) || result.ok !== true) {
    const reason = isPlainObject(result) && typeof result.error === "string" && result.error ? result.error : "invalid result";
    return `World interactions unavailable: ${reason}`;
  }
  if (!result.primary) return `World interactions: no storefront or theater in range (${result.worldId}, ${result.mode}).`;
  return `World interactions: ${result.available.length} in range; nearest is ${result.primary.kind} "${result.primary.targetId}" (${result.primary.distanceMeters} m).`;
}
