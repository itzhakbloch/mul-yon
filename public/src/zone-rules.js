// World zone and safe/combat boundary evaluator.
// Pure and platform-neutral: no DOM, renderer, storage, or network access.
// Zones are declarative world data; shared combat outcomes remain a future
// server-authoritative concern, while this module predicts and enforces the
// local rules: safe zones forbid combat, combat zones require opt-in consent,
// and both participants must be inside the same arena bounds.

export const ZONE_DOCUMENT_VERSION = 1;
export const ZONE_TYPES = Object.freeze(["safe", "combat"]);
export const MAX_ZONES = 32;
export const MAX_ZONE_BOUNDS = 100000;
export const MIN_ZONE_PARTICIPANTS = 2;
export const MAX_ZONE_PARTICIPANTS = 64;
export const MAX_ZONE_LABEL = 60;
export const MAX_ZONE_REASON = 160;
export const MAX_CONSENT_TEXT = 240;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORLD_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const DOCUMENT_KEYS = new Set(["version", "worldId", "zones"]);
const ZONE_KEYS = new Set(["zoneId", "type", "label", "bounds", "reason", "consentText", "respawn", "maxParticipants"]);
const OPTIONAL_ZONE_KEYS = new Set(["reason", "consentText", "respawn", "maxParticipants"]);
const BOUNDS_KEYS = new Set(["minX", "maxX", "minZ", "maxZ"]);
const RESPAWN_KEYS = new Set(["x", "z"]);
const POSITION_KEYS = new Set(["x", "z"]);
const PARTICIPANT_KEYS = new Set(["position", "consented"]);
const COMBAT_CONTEXT_KEYS = new Set(["attacker", "target"]);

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

function isPosition(value) {
  return (
    isPlainObject(value) &&
    Object.keys(value).every(key => POSITION_KEYS.has(key)) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.z) &&
    Math.abs(value.x) <= MAX_ZONE_BOUNDS &&
    Math.abs(value.z) <= MAX_ZONE_BOUNDS
  );
}

function containsPosition(bounds, position) {
  return (
    position.x >= bounds.minX &&
    position.x <= bounds.maxX &&
    position.z >= bounds.minZ &&
    position.z <= bounds.maxZ
  );
}

function boundsArea(bounds) {
  return (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ);
}

function validateBounds(bounds, label, errors) {
  if (!isPlainObject(bounds)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  checkKeys(bounds, BOUNDS_KEYS, label, errors);
  let valid = true;
  for (const key of BOUNDS_KEYS) {
    if (!isFiniteNumber(bounds[key]) || Math.abs(bounds[key]) > MAX_ZONE_BOUNDS) {
      errors.push(`${label}.${key}: expected a number from -${MAX_ZONE_BOUNDS} to ${MAX_ZONE_BOUNDS}`);
      valid = false;
    }
  }
  if (valid && (bounds.minX >= bounds.maxX || bounds.minZ >= bounds.maxZ)) {
    errors.push(`${label}: minX/minZ must be smaller than maxX/maxZ`);
    valid = false;
  }
  return valid;
}

function validateZone(zone, index, seenZoneIds, errors) {
  const label = `zoneDocument.zones[${index}]`;
  if (!isPlainObject(zone)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(zone, ZONE_KEYS, label, errors, OPTIONAL_ZONE_KEYS);
  if (!isId(zone.zoneId)) {
    errors.push(`${label}.zoneId: expected a kebab-case identifier`);
  } else {
    if (seenZoneIds.has(zone.zoneId)) errors.push(`${label}.zoneId: duplicate zone "${zone.zoneId}"`);
    seenZoneIds.add(zone.zoneId);
  }
  if (!ZONE_TYPES.includes(zone.type)) errors.push(`${label}.type: expected one of ${ZONE_TYPES.join(", ")}`);
  if (!isBoundedText(zone.label, 2, MAX_ZONE_LABEL)) errors.push(`${label}.label: expected 2-${MAX_ZONE_LABEL} printable characters`);
  if ("reason" in zone && !isBoundedText(zone.reason, 0, MAX_ZONE_REASON)) {
    errors.push(`${label}.reason: expected at most ${MAX_ZONE_REASON} printable characters`);
  }
  if ("consentText" in zone && !isBoundedText(zone.consentText, 0, MAX_CONSENT_TEXT)) {
    errors.push(`${label}.consentText: expected at most ${MAX_CONSENT_TEXT} printable characters`);
  }
  if ("maxParticipants" in zone) {
    if (
      !Number.isInteger(zone.maxParticipants) ||
      zone.maxParticipants < MIN_ZONE_PARTICIPANTS ||
      zone.maxParticipants > MAX_ZONE_PARTICIPANTS
    ) {
      errors.push(`${label}.maxParticipants: expected an integer from ${MIN_ZONE_PARTICIPANTS} to ${MAX_ZONE_PARTICIPANTS}`);
    }
  }
  const boundsValid = validateBounds(zone.bounds, `${label}.bounds`, errors);
  if (zone.type === "combat") {
    if (!("consentText" in zone) || !isBoundedText(zone.consentText, 1, MAX_CONSENT_TEXT)) {
      errors.push(`${label}.consentText: combat zones require explicit consent text`);
    }
    if (!("respawn" in zone)) {
      errors.push(`${label}.respawn: combat zones require a respawn point`);
    }
  }
  if ("respawn" in zone) {
    if (!isPlainObject(zone.respawn)) {
      errors.push(`${label}.respawn: expected a plain object`);
    } else {
      checkKeys(zone.respawn, RESPAWN_KEYS, `${label}.respawn`, errors);
      for (const axis of RESPAWN_KEYS) {
        if (!isFiniteNumber(zone.respawn[axis]) || Math.abs(zone.respawn[axis]) > MAX_ZONE_BOUNDS) {
          errors.push(`${label}.respawn.${axis}: expected a number from -${MAX_ZONE_BOUNDS} to ${MAX_ZONE_BOUNDS}`);
        }
      }
      if (boundsValid && isPosition(zone.respawn) && containsPosition(zone.bounds, zone.respawn)) {
        errors.push(`${label}.respawn: must be outside the zone bounds`);
      }
    }
  }
}

export function validateZoneDocument(zoneDocument) {
  const errors = [];
  if (!isPlainObject(zoneDocument)) return ["zoneDocument: expected a plain object"];
  checkKeys(zoneDocument, DOCUMENT_KEYS, "zoneDocument", errors);
  if (zoneDocument.version !== ZONE_DOCUMENT_VERSION) {
    errors.push(`zoneDocument.version: expected ${ZONE_DOCUMENT_VERSION}`);
  }
  if (!isWorldId(zoneDocument.worldId)) errors.push("zoneDocument.worldId: expected a safe world identifier");
  if (!Array.isArray(zoneDocument.zones)) {
    errors.push("zoneDocument.zones: expected an array");
    return errors;
  }
  if (zoneDocument.zones.length > MAX_ZONES) errors.push(`zoneDocument.zones: at most ${MAX_ZONES} zones are allowed`);
  const seenZoneIds = new Set();
  for (let index = 0; index < zoneDocument.zones.length; index += 1) {
    validateZone(zoneDocument.zones[index], index, seenZoneIds, errors);
  }
  return errors;
}

export function parseZoneDocument(raw) {
  if (typeof raw !== "string") return { ok: false, zoneDocument: null, errors: ["zoneDocument: expected JSON text"] };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, zoneDocument: null, errors: ["zoneDocument: invalid JSON"] };
  }
  const errors = validateZoneDocument(data);
  if (errors.length) return { ok: false, zoneDocument: null, errors };
  return { ok: true, zoneDocument: structuredClone(data), errors: [] };
}

export function serializeZoneDocument(zoneDocument) {
  const errors = validateZoneDocument(zoneDocument);
  if (errors.length) throw new Error(`Invalid zone document: ${errors.join("; ")}`);
  return JSON.stringify(zoneDocument);
}

export function getZone(zoneDocument, zoneId) {
  if (!isPlainObject(zoneDocument) || !Array.isArray(zoneDocument.zones)) return null;
  const zone = zoneDocument.zones.find(entry => isPlainObject(entry) && entry.zoneId === zoneId);
  return zone ? structuredClone(zone) : null;
}

export function describeZoneDocument(zoneDocument) {
  const errors = validateZoneDocument(zoneDocument);
  if (errors.length) return `Zone document unavailable: ${errors[0]}`;
  const safeCount = zoneDocument.zones.filter(zone => zone.type === "safe").length;
  const combatCount = zoneDocument.zones.filter(zone => zone.type === "combat").length;
  return `Zone document for ${zoneDocument.worldId}: ${zoneDocument.zones.length} zone(s) (${safeCount} safe, ${combatCount} combat).`;
}

function zoneResolutionFailure(code, error) {
  return {
    ok: false,
    code,
    error,
    zoneId: null,
    zoneType: "safe",
    label: "",
    consentText: "",
    requiresConsent: false
  };
}

export function resolveWorldZone(zoneDocument, position) {
  const errors = validateZoneDocument(zoneDocument);
  if (errors.length) return zoneResolutionFailure("invalid-zones", errors[0]);
  if (!isPosition(position)) return zoneResolutionFailure("invalid-position", "Position requires finite x/z numbers within bounds.");
  const containing = zoneDocument.zones.filter(zone => containsPosition(zone.bounds, position));
  // Safety first: any overlapping safe zone outranks a combat zone.
  const safe = containing
    .filter(zone => zone.type === "safe")
    .sort((first, second) => boundsArea(first.bounds) - boundsArea(second.bounds) || (first.zoneId < second.zoneId ? -1 : 1));
  const combat = containing
    .filter(zone => zone.type === "combat")
    .sort((first, second) => boundsArea(first.bounds) - boundsArea(second.bounds) || (first.zoneId < second.zoneId ? -1 : 1));
  const zone = safe[0] || combat[0] || null;
  if (!zone) {
    return {
      ok: true,
      code: "outside",
      error: "",
      zoneId: null,
      zoneType: "safe",
      label: "Open world",
      consentText: "",
      requiresConsent: false
    };
  }
  return {
    ok: true,
    code: "in-zone",
    error: "",
    zoneId: zone.zoneId,
    zoneType: zone.type,
    label: zone.label,
    consentText: zone.consentText ?? "",
    requiresConsent: zone.type === "combat"
  };
}

function combatFailure(code, reason) {
  return { allowed: false, code, reason, zoneId: null };
}

function normalizeParticipant(participant) {
  if (!isPlainObject(participant)) return null;
  if (Object.keys(participant).some(key => !PARTICIPANT_KEYS.has(key))) return null;
  if (!isPosition(participant.position)) return null;
  if ("consented" in participant && typeof participant.consented !== "boolean") return null;
  return { position: { x: participant.position.x, z: participant.position.z }, consented: participant.consented === true };
}

/**
 * Decide whether combat between two participants is permitted.
 * Both must be inside the same combat arena and consent (player opt-in).
 * Hostile-NPC encounters pass `consented: true` for the NPC participant;
 * safe zones always deny, including hostile-NPC targeting.
 */
export function evaluateCombatPermission(zoneDocument, context) {
  if (!isPlainObject(context)) return combatFailure("invalid-context", "Combat context must be a plain object.");
  const contextErrors = [];
  checkKeys(context, COMBAT_CONTEXT_KEYS, "context", contextErrors);
  if (contextErrors.length) return combatFailure("invalid-context", contextErrors[0]);
  const attacker = normalizeParticipant(context.attacker);
  const target = normalizeParticipant(context.target);
  if (!attacker) return combatFailure("invalid-context", "context.attacker requires a valid position and optional boolean consent.");
  if (!target) return combatFailure("invalid-context", "context.target requires a valid position and optional boolean consent.");
  const attackerZone = resolveWorldZone(zoneDocument, attacker.position);
  const targetZone = resolveWorldZone(zoneDocument, target.position);
  if (!attackerZone.ok) return combatFailure("invalid-zones", attackerZone.error);
  if (!targetZone.ok) return combatFailure("invalid-zones", targetZone.error);
  if (
    (attackerZone.zoneId !== null && attackerZone.zoneType === "safe") ||
    (targetZone.zoneId !== null && targetZone.zoneType === "safe")
  ) {
    return combatFailure("safe-zone", "Combat is not allowed in a safe zone.");
  }
  if (attackerZone.zoneId === null || targetZone.zoneId === null) {
    const outside = [];
    if (attackerZone.zoneId === null) outside.push("context.attacker");
    if (targetZone.zoneId === null) outside.push("context.target");
    const subject = outside.length === 2 ? "Both participants are" : `${outside[0]} is`;
    return combatFailure(
      "outside-combat-zone",
      `${subject} outside all zones; combat requires both participants inside the same combat arena.`
    );
  }
  if (attackerZone.zoneId !== targetZone.zoneId) {
    return combatFailure("different-zones", "Both participants must share the same combat arena.");
  }
  if (!attacker.consented || !target.consented) {
    return combatFailure("consent-required", "Both participants must opt in before combat starts.");
  }
  return { allowed: true, code: "allowed", reason: "", zoneId: attackerZone.zoneId };
}

export function describeZoneResolution(resolution) {
  if (!isPlainObject(resolution) || resolution.ok !== true) {
    const reason = isPlainObject(resolution) && resolution.error ? resolution.error : "invalid result";
    return `Zone resolution unavailable: ${reason}`;
  }
  if (resolution.zoneId === null) return "Zone resolution: open world (safe by default).";
  return `Zone resolution: ${resolution.zoneType} zone "${resolution.label}" (${resolution.zoneId})${resolution.requiresConsent ? " - opt-in required" : ""}.`;
}
