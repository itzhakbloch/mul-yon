// Device-tier quality presets for Brooklyn Three.js textures and shadows.
// Pure and platform-neutral: zero DOM, Three.js, or Node imports (Node-runnable).
// Desktop presets are the pre-existing sharp values; mobile presets are strictly
// lower VRAM allocations for the same procedural/PBR generators.

import { detectDeviceTier } from "./asset-budget.js";

export const QUALITY_PROFILE_VERSION = 1;

function deepFreeze(value) {
  if (!value || typeof value !== "object") return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

/**
 * Immutable per-tier presets.
 * - `signboard` feeds `computeSignboardCanvasSize`; the desktop values are the
 *   historical defaults (128 target height / 1536 max width / 64 min height).
 *   The mobile preset (60 / 768 / 40) keeps the 12.8:1 storefront aspect exact
 *   at 768x60 instead of squashing it to 512x64.
 * - `localPbrMaxTextureSize` is a loader cap applied before the first GPU
 *   upload, so a 512px source image is never uploaded on mobile.
 * - `sunShadowMapSize` is the directional sun shadow map edge length.
 */
export const QUALITY_PRESETS = deepFreeze({
  desktop: {
    tier: "desktop",
    storefrontWindowTextureSize: 256,
    personFaceTextureSize: 256,
    skylineTextureSize: { width: 512, height: 256 },
    theaterScreenTextureSize: { width: 1024, height: 576 },
    signboard: { targetHeight: 128, maxWidth: 1536, minHeight: 64 },
    localPbrMaxTextureSize: 512,
    sunShadowMapSize: 2048
  },
  mobile: {
    tier: "mobile",
    storefrontWindowTextureSize: 128,
    personFaceTextureSize: 128,
    skylineTextureSize: { width: 256, height: 128 },
    theaterScreenTextureSize: { width: 512, height: 288 },
    signboard: { targetHeight: 60, maxWidth: 768, minHeight: 40 },
    localPbrMaxTextureSize: 256,
    sunShadowMapSize: 512
  }
});

/**
 * Resolve "mobile" or "desktop" deterministically.
 * Explicit `tier` wins; otherwise the shared asset-budget heuristic runs, with
 * `coarsePointer` as the final hint (matching the renderer DPR cap semantics).
 */
export function resolveQualityTier({ tier = null, coarsePointer = null, env = undefined } = {}) {
  if (tier === "mobile" || tier === "desktop") return tier;
  if (detectDeviceTier(env) === "mobile") return "mobile";
  return coarsePointer === true ? "mobile" : "desktop";
}

/** Immutable preset for a tier name (unknown names fall back to desktop). */
export function getQualityPreset(tier) {
  return QUALITY_PRESETS[tier === "mobile" ? "mobile" : "desktop"];
}

/** Convenience wrapper: resolve a tier from hints and return its preset. */
export function resolveQualityProfile(options = {}) {
  return getQualityPreset(resolveQualityTier(options));
}

/**
 * Longest-edge downscale target for an image, or null when no resize is needed.
 * Aspect ratio is preserved and dimensions never drop below 1px.
 */
export function computeDownscaledSize(width, height, maxSize) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  if (!Number.isFinite(maxSize) || maxSize <= 0) return null;
  const longest = Math.max(width, height);
  if (longest <= maxSize) return null;
  const scale = maxSize / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}
