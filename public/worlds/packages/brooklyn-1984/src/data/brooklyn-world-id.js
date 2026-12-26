// Pure Brooklyn worldId compatibility helpers (Stage 2B seam).
// Normalizes legacy Brooklyn JSON ids to manifest-canonical worldIds.
// Zero DOM, WebGL, storage, or network dependencies (Node-runnable).

export const BROOKLYN_CANONICAL_WORLD_IDS = Object.freeze([
  "era:1980s:nyc:brooklyn:atlantic-ave",
  "era:1980s:nyc:brooklyn:greenpoint"
]);

export const BROOKLYN_LEGACY_WORLD_ID_ALIASES = Object.freeze({
  // atlantic-ave.json still stores "id": "brooklyn-1984" for legacy/runtime compatibility.
  "brooklyn-1984": "era:1980s:nyc:brooklyn:atlantic-ave",
  // greenpoint.json stores "id": "greenpoint-1984"; registry also aliases this name to the greenpoint path.
  "greenpoint-1984": "era:1980s:nyc:brooklyn:greenpoint"
});

const CANONICAL_SET = new Set(BROOKLYN_CANONICAL_WORLD_IDS);
const LEGACY_TO_CANONICAL = new Map(Object.entries(BROOKLYN_LEGACY_WORLD_ID_ALIASES));
const CANONICAL_TO_LEGACY = new Map(
  Object.entries(BROOKLYN_LEGACY_WORLD_ID_ALIASES).map(([legacyId, canonicalId]) => [canonicalId, legacyId])
);

function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function isBrooklynCanonicalWorldId(value) {
  return CANONICAL_SET.has(normalizeText(value));
}

export function isBrooklynLegacyWorldId(value) {
  return LEGACY_TO_CANONICAL.has(normalizeText(value));
}

export function isBrooklynWorldId(value) {
  const id = normalizeText(value);
  return CANONICAL_SET.has(id) || LEGACY_TO_CANONICAL.has(id);
}

/**
 * Maps a legacy Brooklyn JSON id to its manifest-canonical worldId.
 * Canonical ids and unknown values are returned trimmed (unknowns unchanged except trimming).
 */
export function normalizeBrooklynWorldId(value) {
  const id = normalizeText(value);
  if (!id) return "";
  return LEGACY_TO_CANONICAL.get(id) ?? id;
}

/**
 * Returns the legacy JSON id for a canonical Brooklyn worldId, or null when unknown.
 * Useful for compatibility with older save/state payloads that still key by JSON id.
 */
export function legacyBrooklynWorldIdForCanonical(value) {
  const id = normalizeText(value);
  return CANONICAL_TO_LEGACY.get(id) ?? null;
}

/**
 * Structured resolution for Stage 2B lookup reconciliation.
 * - canonicalWorldId: manifest-canonical id when the input is a known Brooklyn id, else null
 * - legacyWorldId: legacy JSON id when known, else null
 * - input: trimmed input
 */
export function resolveBrooklynWorldId(value) {
  const input = normalizeText(value);
  if (!input) {
    return {
      input: "",
      canonicalWorldId: null,
      legacyWorldId: null,
      isBrooklyn: false,
      isLegacyAlias: false,
      isCanonical: false
    };
  }

  const canonicalFromLegacy = LEGACY_TO_CANONICAL.get(input) ?? null;
  if (canonicalFromLegacy) {
    return {
      input,
      canonicalWorldId: canonicalFromLegacy,
      legacyWorldId: input,
      isBrooklyn: true,
      isLegacyAlias: true,
      isCanonical: false
    };
  }

  if (CANONICAL_SET.has(input)) {
    return {
      input,
      canonicalWorldId: input,
      legacyWorldId: CANONICAL_TO_LEGACY.get(input) ?? null,
      isBrooklyn: true,
      isLegacyAlias: false,
      isCanonical: true
    };
  }

  return {
    input,
    canonicalWorldId: null,
    legacyWorldId: null,
    isBrooklyn: false,
    isLegacyAlias: false,
    isCanonical: false
  };
}
