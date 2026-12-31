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

// M26: Full 4-way quality selector ("auto" | "low" | "medium" | "high") &
// rolling 120-frame median hysteresis auto-scaler.
export const QUALITY_TIER_IDS = Object.freeze(["auto", "low", "medium", "high"]);
export const QUALITY_STORAGE_KEY = "mulyon.quality.v1";

export const QUALITY_TIER_KNOBS = deepFreeze({
  low: {
    id: "low",
    label: "Low",
    pixelRatioCap: 1.0,
    minPixelRatioScale: 0.75,
    shadowsEnabled: false,
    shadowMapSize: 512,
    mirrorEnabled: false,
    mirrorSize: 0,
    mirrorFrameSkip: 4,
    clutterScale: 0.35,
    particleScale: 0.0,
    leafScale: 0.25
  },
  medium: {
    id: "medium",
    label: "Medium",
    pixelRatioCap: 1.25,
    minPixelRatioScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    mirrorEnabled: true,
    mirrorSize: 256,
    mirrorFrameSkip: 2,
    clutterScale: 0.7,
    particleScale: 0.4,
    leafScale: 0.65
  },
  high: {
    id: "high",
    label: "High",
    pixelRatioCap: 2.0,
    minPixelRatioScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    mirrorEnabled: true,
    mirrorSize: 512,
    mirrorFrameSkip: 1,
    clutterScale: 1.0,
    particleScale: 1.0,
    leafScale: 1.0
  }
});

export function getQualityTierKnobs(tier = "medium") {
  return QUALITY_TIER_KNOBS[tier] || QUALITY_TIER_KNOBS.medium;
}

// Coarse-pointer devices never render above 1.25 DPR, even if a user forced
// the high tier: fill-rate on phones is the bottleneck, not texture sharpness.
export const COARSE_POINTER_DPR_CAP = 1.25;

export function resolveQualityPixelRatioCap({ tier = "medium", coarsePointer = false } = {}) {
  const tierCap = getQualityTierKnobs(tier).pixelRatioCap;
  return coarsePointer ? Math.min(tierCap, COARSE_POINTER_DPR_CAP) : tierCap;
}

export function normalizeQualityMode(value) {
  const s = String(value || "").trim().toLowerCase();
  return QUALITY_TIER_IDS.includes(s) ? s : null;
}

const FLAGSHIP_MOBILE_GPU_RE = /\b(?:Apple\s+(?:A1[5-9]|A[2-9]\d|M\d)|Adreno\s*(?:\(TM\)\s*)?(?:7[3-9]\d|[89]\d\d)|Immortalis-G\d+|Mali-G(?:71[05]|72[05]|7[3-9]\d|9\d\d)|Xclipse\s*9[2-9]\d)\b/i;
const SOFTWARE_GPU_RE = /SwiftShader|llvmpipe|Software/i;

export function detectInitialQualityTier({
  coarsePointer = false,
  userAgent = "",
  rendererString = "",
  queryString = "",
  storedTier = null
} = {}) {
  const qs = String(queryString || "");
  const m = /(?:^\?|&)quality=(auto|low|medium|high)(?:&|$)/i.exec(qs);
  if (m && m[1].toLowerCase() !== "auto") return m[1].toLowerCase();
  const stored = normalizeQualityMode(storedTier);
  if (stored && stored !== "auto") return stored;
  const ua = String(userAgent || "");
  const gpu = String(rendererString || "");
  const isMobile = Boolean(coarsePointer || /Android|iPhone|iPad|iPod/i.test(ua));
  if (isMobile) {
    if (gpu && !SOFTWARE_GPU_RE.test(gpu) && FLAGSHIP_MOBILE_GPU_RE.test(gpu)) {
      return "medium";
    }
    return "low";
  }
  if (/Intel|UHD|HD Graphics|SwiftShader|llvmpipe/i.test(gpu)) return "medium";
  return "high";
}

// Upper bound for auto-upgrades. Software renderers and non-flagship mobile
// devices stay capped to avoid oscillation / GPU overload; flagship mobile is
// capped at medium (coarse-pointer DPR cap and shadow cost make high unsafe).
export function resolveAutoUpgradeMaxTier({
  coarsePointer = false,
  userAgent = "",
  rendererString = ""
} = {}) {
  const gpu = String(rendererString || "");
  if (SOFTWARE_GPU_RE.test(gpu)) return "medium";
  const ua = String(userAgent || "");
  const isMobile = Boolean(coarsePointer || /Android|iPhone|iPad|iPod/i.test(ua));
  if (isMobile) {
    if (gpu && !SOFTWARE_GPU_RE.test(gpu) && FLAGSHIP_MOBILE_GPU_RE.test(gpu)) return "medium";
    return "low";
  }
  return "high";
}

function medianOf(values) {
  if (!values.length) return 16.67;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return (sorted.length & 1) ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

/**
 * Rolling 120-frame median frame-time auto-scaler with hysteresis:
 * - Startup warmup: ignores sampling for `warmupSec` (default 3s) after
 *   creation/reset/scene activation so shader-compile and load stutter do not
 *   trigger an immediate downgrade.
 * - Downgrades if median > 22 ms (> 36 ms on low) for 3s, stepping DPR down
 *   by 0.1 before dropping a full tier.
 * - Upgrades if median <= 17.8 ms for 10s (sustained ~60Hz), capped by
 *   `maxUpgrades` per session (default 2) and `maxTier`, with 15s cooldown.
 */
export function createQualityAutoScaler({
  initialTier = "medium",
  windowSize = 120,
  warmupSec = 3.0,
  maxUpgrades = 2,
  maxTier = "high",
  upgradeThresholdMs = 17.8
} = {}) {
  const order = ["low", "medium", "high"];
  let tier = order.includes(initialTier) ? initialTier : "medium";
  let pixelRatioScale = 1.0;
  const samples = [];
  let slowSec = 0;
  let fastSec = 0;
  let cooldownSec = 0;
  let upgradesUsed = 0;
  const warmupDefaultSec = Math.max(0, Number(warmupSec) || 0);
  let warmupRemainingSec = warmupDefaultSec;
  const maxTierIdx = order.includes(maxTier) ? order.indexOf(maxTier) : (order.length - 1);
  const upgradeLimit = Math.max(0, Number(maxUpgrades) || 0);
  const upgradeMs = Number.isFinite(upgradeThresholdMs) ? upgradeThresholdMs : 17.8;

  function recordFrame(frameMs, { hidden = false } = {}) {
    if (hidden || !Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 500) {
      return { changed: false, tier, pixelRatioScale, medianMs: medianOf(samples) };
    }
    const dtSec = frameMs / 1000;
    if (warmupRemainingSec > 1e-6) {
      warmupRemainingSec = Math.max(0, warmupRemainingSec - dtSec);
      if (warmupRemainingSec < 1e-6) warmupRemainingSec = 0;
      return { changed: false, tier, pixelRatioScale, medianMs: medianOf(samples), reason: "warmup" };
    }
    if (cooldownSec > 0) cooldownSec = Math.max(0, cooldownSec - dtSec);
    samples.push(frameMs);
    if (samples.length > windowSize) samples.shift();
    if (samples.length < Math.min(30, windowSize)) {
      return { changed: false, tier, pixelRatioScale, medianMs: medianOf(samples) };
    }
    const med = medianOf(samples);
    if (cooldownSec > 0) {
      return { changed: false, tier, pixelRatioScale, medianMs: med };
    }
    const slowThreshold = tier === "low" ? 36 : 22;
    if (med > slowThreshold) {
      slowSec += dtSec;
      fastSec = 0;
      if (slowSec >= 3.0) {
        slowSec = 0;
        const floor = getQualityTierKnobs(tier).minPixelRatioScale;
        if (pixelRatioScale > floor + 0.001) {
          pixelRatioScale = Math.max(floor, Math.round((pixelRatioScale - 0.1) * 10) / 10);
          cooldownSec = 15.0;
          return { changed: true, tier, pixelRatioScale, medianMs: med, reason: "dpr-step-down" };
        }
        const idx = order.indexOf(tier);
        if (idx > 0) {
          tier = order[idx - 1];
          pixelRatioScale = 1.0;
          cooldownSec = 15.0;
          return { changed: true, tier, pixelRatioScale, medianMs: med, reason: "tier-downgrade" };
        }
      }
    } else if (med <= upgradeMs && upgradesUsed < upgradeLimit) {
      fastSec += dtSec;
      slowSec = 0;
      if (fastSec >= 10.0) {
        fastSec = 0;
        const idx = order.indexOf(tier);
        if (idx < maxTierIdx) {
          tier = order[idx + 1];
          pixelRatioScale = 1.0;
          upgradesUsed += 1;
          cooldownSec = 15.0;
          return { changed: true, tier, pixelRatioScale, medianMs: med, reason: "tier-upgrade" };
        }
      }
    } else {
      slowSec = Math.max(0, slowSec - dtSec * 0.5);
      fastSec = Math.max(0, fastSec - dtSec * 0.5);
    }
    return { changed: false, tier, pixelRatioScale, medianMs: med };
  }

  return {
    recordFrame,
    getState: () => ({
      tier, pixelRatioScale, medianMs: medianOf(samples), upgradesUsed, sampleCount: samples.length,
      warmupRemainingSec
    }),
    beginWarmup(sec = warmupDefaultSec) {
      warmupRemainingSec = Math.max(0, Number(sec) || 0);
      samples.length = 0;
      slowSec = 0;
      fastSec = 0;
    },
    reset(nextTier = tier) {
      tier = order.includes(nextTier) ? nextTier : "medium";
      pixelRatioScale = 1.0;
      samples.length = 0;
      slowSec = 0;
      fastSec = 0;
      cooldownSec = 0;
      upgradesUsed = 0;
      warmupRemainingSec = warmupDefaultSec;
    }
  };
}
