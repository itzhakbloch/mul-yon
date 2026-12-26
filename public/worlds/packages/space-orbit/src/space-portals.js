// Validated, realm-safe portal anchors for space scenes. Pure metadata
// normalization, policy resolution, deterministic proximity lookup, and a thin
// geometry/material factory. Zero global allowlist mutation and zero DOM or
// network dependencies; the geometry layer only needs Three.js.

import { buildPortalBeacon } from "./space-fx.js";

export const SPACE_PORTAL_SCHEMA_VERSION = 1;
export const PORTAL_REALMS = Object.freeze(["real-world", "era", "fiction"]);
export const PORTAL_COLOR_PALETTE = Object.freeze([
  0x62e2ff,
  0xffc66e,
  0x9dffd0,
  0xff9ad5,
  0xc9a6ff
]);

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TARGET_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9.-]+)*$/;

const GATED_WORLD_IDS = Object.freeze([
  "real-world:ocean:coral-atoll-lagoon",
  "real-world:space:lunar-base",
  "real-world:space:mars-jezero-outpost",
  "real-world:space:saturn-ring-station",
  "fiction:deep-sea:abyssal-trench",
  "fiction:deep-sea:sunken-arch-sanctuary",
  "fiction:space:kepler-outpost",
  "fiction:space:europa-ice-citadel",
  "fiction:space:amber-nebula-relay"
]);

const GATED_SHORT_IDS = Object.freeze([
  "coral-atoll-lagoon",
  "lunar-base",
  "mars-jezero-outpost",
  "saturn-ring-station",
  "abyssal-trench",
  "sunken-arch-sanctuary",
  "kepler-outpost",
  "europa-ice-citadel",
  "amber-nebula-relay"
]);

const ALLOWED_WORLD_IDS = Object.freeze([
  "real-world:space:solar-orbit",
  "real-world:ocean:harbor-reef-dive",
  "solar-orbit",
  "harbor-reef-dive"
]);

const LEGACY_SOURCE_WORLD_ID = "real-world:space:solar-orbit";
export const BROOKLYN_WEBGL1_PORTAL_ID = "solar-to-brooklyn-webgl1";
export const BROOKLYN_WEBGL1_TARGET = "atlantic-ave";
const LEGACY_PORTAL_IDS = Object.freeze(["solar-to-lunar", "solar-to-launchpad"]);
const LEGACY_TARGET_IDS = Object.freeze([
  "lunar-base",
  "earth-launchpad",
  "real-world:space:lunar-base"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeWorldPath(input) {
  if (typeof input !== "string") return "";
  return input
    .trim()
    .replace(/\\/g, "/")
    .replace(/^(?:\.\/)+/, "")
    .replace(/^\/+/, "")
    .replace(/^worlds\//i, "");
}

export function inferRealmFromTarget(ref) {
  if (typeof ref !== "string") return null;
  const trimmed = ref.trim();
  if (trimmed.startsWith("real-world:")) return "real-world";
  if (trimmed.startsWith("fiction:")) return "fiction";
  if (trimmed.startsWith("era:")) return "era";
  const path = normalizeWorldPath(trimmed);
  if (path.startsWith("real-world/")) return "real-world";
  if (path.startsWith("fiction/")) return "fiction";
  if (path.startsWith("era/")) return "era";
  return null;
}

function parseColor(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 0xffffff) return null;
    if (value <= 0xff) {
      const gray = Math.round(value);
      return (gray << 16) | (gray << 8) | gray;
    }
    return value >>> 0;
  }
  if (Array.isArray(value) && value.length >= 3 && value.slice(0, 3).every(isFiniteNumber)) {
    const channel = item => Math.max(0, Math.min(255, Math.round(item)));
    return (channel(value[0]) << 16) | (channel(value[1]) << 8) | channel(value[2]);
  }
  if (typeof value === "string") {
    const trimmed = value.trim().replace(/^#/, "");
    if (/^[0-9a-f]{6}$/i.test(trimmed)) return parseInt(trimmed, 16) >>> 0;
    if (/^[0-9a-f]{3}$/i.test(trimmed)) {
      const expanded = trimmed.split("").map(channel => channel + channel).join("");
      return parseInt(expanded, 16) >>> 0;
    }
  }
  return null;
}

function validPosition3D(value) {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber);
}

function validPosition2D(value) {
  return Array.isArray(value) && value.length === 2 && value.every(isFiniteNumber);
}

function toPosition3D(value) {
  if (validPosition3D(value)) return [...value];
  if (isPlainObject(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y) && isFiniteNumber(value.z)) {
    return [value.x, value.y, value.z];
  }
  return null;
}

/**
 * Normalize one portal entry from the space schema:
 * { id, targetWorldId, targetRealm?, label?, position, radius?, color?, gated? }
 * Also accepts already-normalized fields (targetRef/position3D/position2D).
 */
export function normalizeSpacePortal(raw, options = {}) {
  const errors = [];
  if (!isPlainObject(raw)) {
    return { ok: false, errors: ["portal: expected a plain object"], portal: null };
  }

  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id) errors.push("portal.id: required non-empty string");
  else if (!ID_PATTERN.test(id)) errors.push("portal.id: expected a lowercase slug");

  const label = typeof raw.label === "string" && raw.label.trim().length > 0
    ? raw.label.trim()
    : (id || "Portal");

  const targetRef = typeof raw.targetWorldId === "string" && raw.targetWorldId.trim().length > 0
    ? raw.targetWorldId.trim()
    : (typeof raw.targetRef === "string" && raw.targetRef.trim().length > 0
      ? raw.targetRef.trim()
      : "");
  if (!targetRef) errors.push("portal: targetWorldId or targetRef is required");
  else if (!TARGET_PATTERN.test(targetRef)) errors.push("portal.targetWorldId: invalid world reference");

  const declaredRealm = typeof raw.targetRealm === "string" && raw.targetRealm.trim().length > 0
    ? raw.targetRealm.trim()
    : null;
  if (declaredRealm && !PORTAL_REALMS.includes(declaredRealm)) {
    errors.push("portal.targetRealm: expected real-world, era, or fiction");
  }

  const inferredRealm = inferRealmFromTarget(targetRef);
  const targetRealmTypes = isPlainObject(options.targetRealmTypes) ? options.targetRealmTypes : {};
  const mappedRealm = targetRealmTypes[targetRef]
    ?? targetRealmTypes[normalizeWorldPath(targetRef)]
    ?? null;
  const resolvedRealm = declaredRealm ?? inferredRealm
    ?? (PORTAL_REALMS.includes(mappedRealm) ? mappedRealm : null);
  if (declaredRealm && inferredRealm && declaredRealm !== inferredRealm) {
    errors.push("portal.targetRealm: does not match the targetWorldId realm");
  }

  let position = null;
  if (validPosition3D(raw.position)) position = [...raw.position];
  else if (validPosition3D(raw.position3D)) position = [...raw.position3D];
  else if (validPosition2D(raw.position)) position = [raw.position[0], 0, raw.position[1]];
  else if (validPosition2D(raw.position2D)) position = [raw.position2D[0], 0, raw.position2D[1]];
  else errors.push("portal.position: expected a finite [x, y, z] or [x, z] array");

  let radius = 9;
  if (raw.radius !== undefined && raw.radius !== null) {
    if (!isFiniteNumber(raw.radius) || raw.radius <= 0) {
      errors.push("portal.radius: expected a positive finite number");
    } else {
      radius = Math.min(200, raw.radius);
    }
  }

  let color = null;
  if (raw.color !== undefined && raw.color !== null) {
    color = parseColor(raw.color);
    if (color === null) errors.push("portal.color: expected a hex number, [r, g, b], or #rrggbb");
  }

  let gated = false;
  if (raw.gated !== undefined && raw.gated !== null) {
    if (typeof raw.gated !== "boolean") errors.push("portal.gated: expected a boolean");
    else gated = raw.gated;
  }

  if (errors.length > 0) return { ok: false, errors, portal: null };

  return {
    ok: true,
    errors: [],
    portal: {
      id,
      label,
      schema: "expansion",
      targetWorldId: targetRef,
      targetRef,
      targetRealm: resolvedRealm,
      targetRealmType: resolvedRealm,
      position,
      radius,
      color,
      gated,
      realmGate: raw.realmGate === true,
      sourceRealmType: typeof options.sourceRealmType === "string" && options.sourceRealmType
        ? options.sourceRealmType
        : null
    }
  };
}

/** Normalize a portal list, rejecting malformed entries without throwing. */
export function normalizeSpacePortalList(portals, options = {}) {
  if (!Array.isArray(portals)) {
    return { ok: false, errors: ["portals: expected an array"], portals: [] };
  }
  const normalized = [];
  const errors = [];
  const seen = new Set();
  portals.forEach((entry, index) => {
    const result = normalizeSpacePortal(entry, options);
    if (!result.ok) {
      errors.push(`portals[${index}]: ${result.errors.join("; ")}`);
      return;
    }
    if (seen.has(result.portal.id)) {
      errors.push(`portals[${index}]: duplicate portal id "${result.portal.id}"`);
      return;
    }
    seen.add(result.portal.id);
    normalized.push(result.portal);
  });
  return { ok: errors.length === 0, errors, portals: normalized };
}

function toSet(value) {
  if (value instanceof Set) return new Set(value);
  if (Array.isArray(value)) return new Set(value);
  if (typeof value === "string" && value.length > 0) return new Set([value]);
  return new Set();
}

export function createDefaultPortalPolicy() {
  const gated = new Set([...GATED_WORLD_IDS, ...GATED_SHORT_IDS]);
  const allow = new Set(ALLOWED_WORLD_IDS);
  return Object.freeze({
    version: SPACE_PORTAL_SCHEMA_VERSION,
    allowWorldIds: allow,
    gatedWorldIds: gated,
    allowCrossRealm: false,
    legacySourceWorldId: LEGACY_SOURCE_WORLD_ID,
    legacyPortalIds: new Set(LEGACY_PORTAL_IDS),
    legacyTargetIds: new Set(LEGACY_TARGET_IDS),
    sourceRealmType: null
  });
}

/** Create an immutable policy, merging arrays/Sets over the safe defaults. */
export function createPortalPolicy(overrides = null) {
  const base = createDefaultPortalPolicy();
  if (!isPlainObject(overrides)) return base;
  const allow = new Set(base.allowWorldIds);
  for (const entry of toSet(overrides.allowWorldIds)) allow.add(entry);
  const gated = new Set(base.gatedWorldIds);
  for (const entry of toSet(overrides.gatedWorldIds)) gated.add(entry);
  const legacyPortalIds = new Set(base.legacyPortalIds);
  for (const entry of toSet(overrides.legacyPortalIds)) legacyPortalIds.add(entry);
  const legacyTargetIds = new Set(base.legacyTargetIds);
  for (const entry of toSet(overrides.legacyTargetIds)) legacyTargetIds.add(entry);
  return Object.freeze({
    version: SPACE_PORTAL_SCHEMA_VERSION,
    allowWorldIds: allow,
    gatedWorldIds: gated,
    allowCrossRealm: overrides.allowCrossRealm === true,
    legacySourceWorldId: typeof overrides.legacySourceWorldId === "string"
      ? overrides.legacySourceWorldId
      : base.legacySourceWorldId,
    legacyPortalIds,
    legacyTargetIds,
    sourceRealmType: typeof overrides.sourceRealmType === "string" && overrides.sourceRealmType
      ? overrides.sourceRealmType
      : base.sourceRealmType
  });
}

/**
 * Resolve a portal against the immutable policy. Returns active, gated, or
 * blocked. Legacy solar-orbit hub targets keep their original adapter behavior
 * while the Launcher still enforces the Stage 2A renderability gate.
 */
export function resolvePortalTarget(portal, policy, sourceWorldId = "") {
  if (!isPlainObject(portal)) return { status: "blocked", reason: "portal is invalid" };
  const effectivePolicy = isPlainObject(policy) ? policy : createDefaultPortalPolicy();
  if (portal.gated === true) return { status: "gated", reason: "portal is explicitly gated" };

  const targetRef = typeof portal.targetWorldId === "string" && portal.targetWorldId
    ? portal.targetWorldId
    : (typeof portal.targetRef === "string" ? portal.targetRef : "");
  if (!targetRef) return { status: "blocked", reason: "portal has no target" };

  const sourceRealm = inferRealmFromTarget(sourceWorldId)
    ?? effectivePolicy.sourceRealmType
    ?? "real-world";
  const targetRealm = portal.targetRealmType ?? null;
  const isDeclaredCrossRealm = Boolean(
    targetRealm && targetRealm !== sourceRealm && portal.targetWorldId && !effectivePolicy.gatedWorldIds.has(targetRef) &&
    portal.realmGate === true
  );
  if (targetRealm && targetRealm !== sourceRealm && effectivePolicy.allowCrossRealm !== true && !isDeclaredCrossRealm) {
    return { status: "blocked", reason: "cross-realm target is not allowed" };
  }

  const isBrooklynWebgl1Return = sourceWorldId === effectivePolicy.legacySourceWorldId
    && portal.id === BROOKLYN_WEBGL1_PORTAL_ID
    && targetRef === BROOKLYN_WEBGL1_TARGET;
  if (isBrooklynWebgl1Return) {
    return { status: "active", reason: "solar hub return to Brooklyn Classic WebGL 1" };
  }

  const isLegacy = sourceWorldId === effectivePolicy.legacySourceWorldId
    && effectivePolicy.legacyPortalIds.has(portal.id)
    && effectivePolicy.legacyTargetIds.has(targetRef);
  if (isLegacy) return { status: "active", reason: "legacy hub target" };

  const gated = effectivePolicy.gatedWorldIds.has(targetRef)
    || (targetRealm !== null && effectivePolicy.gatedWorldIds.has(`${targetRealm}:${targetRef}`));
  if (gated) return { status: "gated", reason: "target world is gated" };

  const allowed = effectivePolicy.allowWorldIds.has(targetRef)
    || (targetRealm !== null && effectivePolicy.allowWorldIds.has(`${targetRealm}:${targetRef}`))
    || isDeclaredCrossRealm;
  if (allowed) return { status: "active", reason: null };

  return { status: "blocked", reason: "target is not allowlisted" };
}

/**
 * Deterministic registry with proximity lookup. `findNearby` includes every
 * state and is sorted by distance then id so UI layers stay stable.
 */
export function createPortalRegistry(portals, options = {}) {
  const policy = isPlainObject(options.policy) ? options.policy : createDefaultPortalPolicy();
  const sourceWorldId = typeof options.sourceWorldId === "string" ? options.sourceWorldId : "";
  const sourceRealmType = typeof options.sourceRealmType === "string" && options.sourceRealmType
    ? options.sourceRealmType
    : (inferRealmFromTarget(sourceWorldId) ?? "real-world");
  const entries = (Array.isArray(portals) ? portals : []).map((portal, index) => {
    const resolution = resolvePortalTarget(portal, policy, sourceWorldId);
    return {
      ...portal,
      index,
      state: resolution.status,
      reason: resolution.reason,
      sourceRealmType
    };
  });
  const byId = new Map(entries.map(portal => [portal.id, portal]));

  function findNearby(position, radius = 96) {
    if (!validPosition3D(position)) return [];
    const limit = Number.isFinite(radius) ? radius : 96;
    return entries
      .map(portal => {
        const anchor = toPosition3D(portal.anchorPosition ?? portal.position);
        if (!anchor) return null;
        return {
          ...portal,
          distance: Math.hypot(
            anchor[0] - position[0],
            anchor[1] - position[1],
            anchor[2] - position[2]
          )
        };
      })
      .filter(Boolean)
      .filter(portal => portal.distance <= limit)
      .sort((a, b) => a.distance - b.distance || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  return {
    portals: entries,
    byId,
    count: entries.length,
    activeCount: entries.filter(portal => portal.state === "active").length,
    gatedCount: entries.filter(portal => portal.state === "gated").length,
    blockedCount: entries.filter(portal => portal.state === "blocked").length,
    get(portalId) {
      return byId.get(portalId) ?? null;
    },
    findNearby,
    findActiveNearby(position, radius = 96) {
      return findNearby(position, radius).filter(portal => portal.state === "active");
    },
    findNearest(position, radius = 96) {
      return findNearby(position, radius)[0] ?? null;
    },
    list() {
      return entries;
    }
  };
}

/** Geometry factory for one validated portal anchor. */
export function buildPortalAnchor(THREE, portal, disposables, options = {}) {
  if (!isPlainObject(portal)) throw new Error("buildPortalAnchor: portal is required");
  const position = toPosition3D(options.position ?? portal.anchorPosition ?? portal.position);
  if (!position) throw new Error(`buildPortalAnchor: invalid position for "${portal.id}"`);
  const gated = options.state === "gated" || options.state === "blocked"
    || portal.gated === true
    || portal.state === "gated"
    || portal.state === "blocked";
  const color = gated ? 0xff6b6b : (options.color ?? portal.color ?? PORTAL_COLOR_PALETTE[0]);
  const radius = Number.isFinite(options.radius) && options.radius > 0
    ? options.radius
    : (Number.isFinite(portal.radius) && portal.radius > 0 ? portal.radius : 9);
  const beacon = buildPortalBeacon(THREE, portal, position, color, disposables, {
    radius,
    name: `portal-beacon-${portal.id}`,
    gated
  });
  const finalState = portal.gated === true || options.state === "gated" || portal.state === "gated"
    ? "gated"
    : (gated ? "blocked" : "active");
  beacon.group.userData.portalId = portal.id;
  beacon.group.userData.targetWorldId = portal.targetWorldId;
  beacon.group.userData.targetRealm = portal.targetRealmType ?? null;
  beacon.group.userData.state = finalState;
  return beacon;
}