// Optional building-level GLB overrides for the Three.js Brooklyn block.
//
// A building id listed here is replaced by ONE unified glTF asset (single root
// node) instead of the fragmented procedural facade pieces (wall mass, window
// buckets, trim, sign, awning). The root is registered in
// `architecture.buildingMasses`, so entering an interior hides the whole
// building as one unit and no frame, sign, or awning can ever float separately.
//
// Pure data: no DOM, no Three.js import, so `node --test` can verify the map.
// Zero external URLs, zero CDNs, zero Hebrew.

export const BROOKLYN_BUILDING_GLB_OVERRIDES = Object.freeze({
  "corner-pharmacy": Object.freeze({
    assetId: "brooklyn-corner-pharmacy-building",
    path: "models/brooklyn/corner-pharmacy.glb",
    label: "Corner Pharmacy",
    seamlessWalkIn: true
  }),
  "empire-barber": Object.freeze({
    assetId: "brooklyn-empire-barber-building",
    path: "models/brooklyn/empire-barber.glb",
    label: "Empire Barber Shop",
    seamlessWalkIn: true
  }),
  "needle-groove": Object.freeze({
    assetId: "brooklyn-needle-groove-building",
    path: "models/brooklyn/needle-groove.glb",
    label: "Needle & Groove Records",
    seamlessWalkIn: true
  }),
  "marina-diner": Object.freeze({
    assetId: "brooklyn-marina-diner-building",
    path: "models/brooklyn/marina-diner.glb",
    label: "Marina Diner",
    seamlessWalkIn: true
  })
});

/** Return building ids marked for seamless walk-in (no teleport/cutaway). */
export function listSeamlessWalkInBuildingIds(overrides = BROOKLYN_BUILDING_GLB_OVERRIDES) {
  if (!overrides || typeof overrides !== "object") return [];
  const ids = [];
  for (const [id, entry] of Object.entries(overrides)) {
    if (entry && entry.seamlessWalkIn === true) ids.push(id);
  }
  return ids;
}

/** Resolve one building's GLB override descriptor, or null when it is procedural. */
export function resolveBuildingGlbOverride(buildingId) {
  if (typeof buildingId !== "string" || buildingId.length === 0) return null;
  return Object.prototype.hasOwnProperty.call(BROOKLYN_BUILDING_GLB_OVERRIDES, buildingId)
    ? BROOKLYN_BUILDING_GLB_OVERRIDES[buildingId]
    : null;
}
