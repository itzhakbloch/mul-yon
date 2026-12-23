// Data-driven Brooklyn facade styles. Pure data: no DOM, no WebGL, no
// Three.js import, so `node --test` can verify the world JSON assignments.
//
// Every style reuses one of the two texture families the street already loads
// (brick or stone/plaster), so adding variety costs zero extra VRAM:
// - brick      -> procedural brick / red_brick local PBR set
// - stone      -> procedural stone / plastered_stone_wall local PBR set
// Per-building tints ride on vertex colors (mass) exactly like brick did.
//
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_FACADE_SURFACES = Object.freeze(["brick", "stone"]);

export const BROOKLYN_FACADE_STYLES = Object.freeze({
  "red-brick": Object.freeze({
    surface: "brick",
    tint: null,
    roughness: 0.94,
    envMapIntensity: 0.28,
    label: "Red brick"
  }),
  "painted-brick": Object.freeze({
    surface: "stone",
    tint: [212, 200, 174],
    roughness: 0.9,
    envMapIntensity: 0.3,
    label: "Painted brick"
  }),
  limestone: Object.freeze({
    surface: "stone",
    tint: [204, 195, 176],
    roughness: 0.86,
    envMapIntensity: 0.32,
    label: "Limestone"
  }),
  brownstone: Object.freeze({
    surface: "stone",
    tint: [150, 100, 78],
    roughness: 0.92,
    envMapIntensity: 0.26,
    label: "Brownstone"
  }),
  stucco: Object.freeze({
    surface: "stone",
    tint: [209, 201, 185],
    roughness: 0.95,
    envMapIntensity: 0.28,
    label: "Stucco"
  })
});

export const DEFAULT_BROOKLYN_FACADE_STYLE = "red-brick";

function normalizeTint(value) {
  if (!Array.isArray(value) || value.length < 3) return null;
  const out = [];
  for (let i = 0; i < 3; i += 1) {
    const channel = value[i];
    if (typeof channel !== "number" || !Number.isFinite(channel)) return null;
    out.push(Math.round(Math.max(0, Math.min(255, channel))));
  }
  return out;
}

function normalizeNumber(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Resolve one building's facade contract from `building.facade`:
 * - `"limestone"` shorthand, or
 * - `{ style, tint?, roughness?, envMapIntensity? }`.
 * Unknown styles, malformed tints, and missing fields fall back safely to the
 * legacy red brick look driven by `building.brick`.
 */
export function resolveBrooklynFacade(building) {
  const raw = building?.facade;
  const spec = typeof raw === "string"
    ? { style: raw }
    : (raw && typeof raw === "object" ? raw : {});
  const requested = typeof spec.style === "string" ? spec.style : DEFAULT_BROOKLYN_FACADE_STYLE;
  const styleName = BROOKLYN_FACADE_STYLES[requested] ? requested : DEFAULT_BROOKLYN_FACADE_STYLE;
  const style = BROOKLYN_FACADE_STYLES[styleName];
  const tint = normalizeTint(spec.tint)
    || normalizeTint(style.tint)
    || normalizeTint(building?.brick)
    || [130, 72, 56];
  return Object.freeze({
    style: styleName,
    surface: style.surface,
    tint,
    roughness: Math.max(0.5, Math.min(1, normalizeNumber(spec.roughness, style.roughness))),
    envMapIntensity: Math.max(0, Math.min(2, normalizeNumber(spec.envMapIntensity, style.envMapIntensity))),
    label: style.label
  });
}

/** Compact per-building facade summary used by tests and diagnostics. */
export function summarizeBrooklynFacades(data) {
  const buildings = Array.isArray(data?.buildings) ? data.buildings : [];
  return buildings.map(building => {
    const facade = resolveBrooklynFacade(building);
    return Object.freeze({
      id: building?.id ?? null,
      style: facade.style,
      surface: facade.surface,
      tint: facade.tint
    });
  });
}
