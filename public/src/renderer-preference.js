// Pure renderer/engine preference normalization shared by the app shell and
// neutral renderer seam. Zero DOM, WebGL, or bundler dependencies.

export const RENDERER_ENGINE_THREE = "three";
export const RENDERER_ENGINE_LEGACY = "webgl1";

export const LEGACY_RENDERER_ALIASES = Object.freeze(["webgl1", "legacy", "classic", "gl1"]);
export const THREE_RENDERER_ALIASES = Object.freeze(["three", "threejs", "pbr"]);

export function normalizeEngineName(value, fallback = RENDERER_ENGINE_THREE) {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  if (LEGACY_RENDERER_ALIASES.includes(normalized)) return RENDERER_ENGINE_LEGACY;
  if (THREE_RENDERER_ALIASES.includes(normalized)) return RENDERER_ENGINE_THREE;
  return fallback;
}

export function parseRendererPreferenceFromSearch(searchString = "") {
  try {
    const params = new URLSearchParams(searchString || "");
    const pref = params.get("renderer") || params.get("engine") || params.get("brooklyn") || "";
    return normalizeEngineName(pref, null);
  } catch {
    // ignore invalid URL search strings in minimal environments
    return null;
  }
}

export function resolveInitialBrooklynEnginePreference(searchString = "", preferredEngine = null) {
  // Explicit URL/query selection wins so a stale in-memory fallback cannot
  // poison normal travel when the user requested a renderer via URL.
  const fromUrl = parseRendererPreferenceFromSearch(searchString);
  if (fromUrl === RENDERER_ENGINE_THREE || fromUrl === RENDERER_ENGINE_LEGACY) return fromUrl;
  if (typeof preferredEngine === "string" && (preferredEngine === RENDERER_ENGINE_THREE || preferredEngine === RENDERER_ENGINE_LEGACY)) {
    return preferredEngine;
  }
  return RENDERER_ENGINE_THREE;
}

export function isBrooklynStreetData(data) {
  return Boolean(data && data.street && Array.isArray(data.buildings));
}
