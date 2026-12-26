// Pure adapter aligning world-interactions.js anchors with the browser
// interaction controller. Exterior street coordinates and interior room
// coordinates are strictly separated by mode, and every anchor carries the
// caller's canonical worldId. No DOM, storage, or network.

import {
  MAX_INTERACTION_ANCHORS,
  resolveWorldInteractions,
  validateInteractionAnchors
} from "../worlds/world-interactions.js";

export const INTERACTION_ANCHORS_VERSION = 1;
export const INTERACTION_REALM_TYPES = Object.freeze(["real-world", "era", "fiction"]);
export const STOREFRONT_ANCHOR_RADIUS_METERS = 6;
export const THEATER_ANCHOR_RADIUS_METERS = 10;
export const STOREFRONT_BUILDING_TYPES = Object.freeze(["store", "diner"]);

/**
 * Normalize the canonical world identity used for anchor matching.
 * `mode` decides which coordinate space (street vs interior) is authoritative.
 */
export function canonicalizeInteractionIdentity({ worldId, realmType, mode } = {}) {
  const errors = [];
  const id = typeof worldId === "string" ? worldId.trim() : "";
  if (!id) errors.push("worldId: expected a non-empty string");
  const realm = typeof realmType === "string" ? realmType.trim() : "";
  if (!INTERACTION_REALM_TYPES.includes(realm)) {
    errors.push(`realmType: expected one of ${INTERACTION_REALM_TYPES.join(", ")}`);
  }
  if (mode !== undefined && mode !== "exterior" && mode !== "interior") {
    errors.push('mode: expected "exterior" or "interior"');
  }
  const resolvedMode = mode === "interior" ? "interior" : "exterior";
  if (errors.length) return { ok: false, errors, worldId: "", realmType: "", mode: resolvedMode };
  return { ok: true, errors: [], worldId: id, realmType: realm, mode: resolvedMode };
}

function pushAnchor(anchors, anchor) {
  if (anchors.length >= MAX_INTERACTION_ANCHORS) return;
  anchors.push(anchor);
}

/**
 * Build a validated anchor document from world data.
 * - Storefront anchors come from street buildings and only exist in `exterior`
 *   (their positions are street-space building coordinates).
 * - Theater anchors come from interiors with a media fixture and only exist in
 *   `interior` (their positions are room-local coordinates).
 */
export function buildInteractionAnchorDocument(worldData, identity) {
  const canonical = canonicalizeInteractionIdentity(identity);
  if (!canonical.ok) return { ok: false, errors: canonical.errors, document: null };
  const anchors = [];
  for (const building of worldData?.buildings ?? []) {
    if (!STOREFRONT_BUILDING_TYPES.includes(building?.type)) continue;
    if (!Array.isArray(building.position) || building.position.length < 2) continue;
    pushAnchor(anchors, {
      anchorId: `storefront-${building.id}-exterior`,
      kind: "storefront",
      worldId: canonical.worldId,
      targetId: building.id,
      label: building.name,
      position: { x: building.position[0], z: building.position[1] },
      radiusMeters: STOREFRONT_ANCHOR_RADIUS_METERS,
      mode: "exterior"
    });
  }
  for (const home of worldData?.homes ?? []) {
    if (!home?.mediaFixture) continue;
    pushAnchor(anchors, {
      anchorId: `theater-${home.id}-interior`,
      kind: "theater",
      worldId: canonical.worldId,
      targetId: home.id,
      label: home.name,
      position: { x: 0, z: 0 },
      radiusMeters: THEATER_ANCHOR_RADIUS_METERS,
      mode: "interior"
    });
  }
  const document = { version: INTERACTION_ANCHORS_VERSION, anchors };
  const errors = validateInteractionAnchors(document);
  if (errors.length) return { ok: false, errors, document: null };
  return { ok: true, errors: [], document };
}

/**
 * Resolve the nearest storefront/theater anchors for one player snapshot.
 * The snapshot's mode picks exactly one coordinate space, so street and
 * interior positions can never be compared with each other.
 */
export function resolveControllerAnchors(worldData, snapshot, identity, options = {}) {
  const canonical = canonicalizeInteractionIdentity(identity);
  if (!canonical.ok) return { ok: false, errors: canonical.errors, document: null, result: null };
  const built = buildInteractionAnchorDocument(worldData, canonical);
  if (!built.ok) return { ok: false, errors: built.errors, document: null, result: null };
  const result = resolveWorldInteractions(
    built.document,
    {
      worldId: canonical.worldId,
      mode: canonical.mode,
      position: snapshot?.position
    },
    options
  );
  return { ok: true, errors: [], document: built.document, result };
}
