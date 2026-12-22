// Pure look-dev curves for the Brooklyn Three.js street adapter.
//
// Zero DOM, zero WebGL, zero Three.js imports: every value here is plain data
// so `node --test` can verify exposure/sky/fog guardrails without a browser.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export const BROOKLYN_LOOK_VERSION = 1;

function clamp01(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function mixRgb(a, b, t) {
  return [
    Math.round(mix(a[0], b[0], t)),
    Math.round(mix(a[1], b[1], t)),
    Math.round(mix(a[2], b[2], t))
  ];
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

// Baseline palettes. Fog always tracks the horizon so the avenue terminates in
// atmospheric haze instead of a blinding white wall.
const DAY = Object.freeze({
  fog: [150, 178, 198],
  sunColor: [255, 238, 210],
  hemiSky: [176, 204, 232],
  hemiGround: [98, 84, 68],
  turbidity: 2.8,
  rayleigh: 1.55,
  mieCoefficient: 0.0035,
  mieDirectionalG: 0.78,
  sunElevation: 0.6,
  sunIntensity: 2.2,
  hemiIntensity: 0.44,
  environmentIntensity: 0.42,
  exposure: 0.84,
  cloudCoverage: 0.32,
  sunDisc: 1
});

const DUSK = Object.freeze({
  fog: [168, 110, 86],
  sunColor: [255, 158, 96],
  hemiSky: [122, 102, 148],
  hemiGround: [78, 56, 50],
  turbidity: 5.8,
  rayleigh: 2.6,
  mieCoefficient: 0.012,
  mieDirectionalG: 0.9,
  sunElevation: 0.03,
  sunIntensity: 1.2,
  hemiIntensity: 0.34,
  environmentIntensity: 0.3,
  exposure: 0.85,
  cloudCoverage: 0.22,
  sunDisc: 0.25
});

const NIGHT = Object.freeze({
  fog: [32, 42, 66],
  sunColor: [172, 198, 236],
  hemiSky: [78, 102, 146],
  hemiGround: [48, 44, 52],
  turbidity: 10,
  rayleigh: 2.8,
  mieCoefficient: 0.0025,
  mieDirectionalG: 0.9,
  sunElevation: -0.16,
  sunIntensity: 0.48,
  hemiIntensity: 0.52,
  environmentIntensity: 0.3,
  exposure: 0.92,
  cloudCoverage: 0.14,
  sunDisc: 0
});

/** Dusk peak at the halfway point between full day and full night. */
export function getDuskAmount(nightAmount) {
  const amount = clamp01(nightAmount);
  return round4(1 - Math.abs(amount - 0.5) * 2);
}

/**
 * Night amount from the shared 24-hour clock (0 bright day .. 1 deep night).
 * Keeps the sky, fog, lamps, and the HUD time label on the same timeline.
 */
export function getNightAmountForHour(hour) {
  const h = typeof hour === "number" && Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 12;
  const distFromMidnight = Math.min(h, 24 - h);
  return round4(1 - smoothstep(1.8, 6.2, distFromMidnight));
}

/**
 * Star opacity: strictly zero through daylight and early dusk, then a smooth
 * ramp so bright sky never shows dark specks.
 */
export function getStarOpacity(nightAmount) {
  const amount = clamp01(nightAmount);
  if (amount <= 0.05) return 0;
  return round4(smoothstep(0.55, 0.95, amount) * 0.92);
}

/** Warm window emissive ramp (day ~0.1, full night > 1). */
export function getWindowGlow(nightAmount) {
  const amount = clamp01(nightAmount);
  return round4(0.1 + smoothstep(0.15, 0.7, amount) * 1.45);
}

/** Street-lamp globe emissive ramp. */
export function getLampGlow(nightAmount) {
  const amount = clamp01(nightAmount);
  return round4(0.2 + smoothstep(0.2, 0.75, amount) * 2.8);
}

/**
 * Renderer-safe anisotropy: min(8, maxAnisotropy) with a graceful fallback for
 * headless/Node mocks that expose no capabilities at all.
 */
export function resolveMaxAnisotropy(capabilities, cap = 8) {
  const limit = typeof cap === "number" && Number.isFinite(cap) && cap > 0 ? cap : 8;
  let available = 4;
  if (typeof capabilities === "number" && Number.isFinite(capabilities)) {
    available = capabilities;
  } else if (capabilities && typeof capabilities.getMaxAnisotropy === "function") {
    try {
      const value = capabilities.getMaxAnisotropy();
      if (typeof value === "number" && Number.isFinite(value) && value > 0) available = value;
    } catch {
      available = 4;
    }
  } else if (capabilities && typeof capabilities.maxAnisotropy === "number" && Number.isFinite(capabilities.maxAnisotropy)) {
    available = capabilities.maxAnisotropy;
  }
  return Math.max(1, Math.min(limit, Math.floor(available)));
}

/**
 * Full time-of-day atmosphere for the Brooklyn adapter. `nightAmount` is
 * 0 (bright day) .. 1 (deep night), matching getNightAmount(clockPhase).
 */
export function getBrooklynAtmosphere(nightAmount = 0) {
  const amount = clamp01(nightAmount);
  let from = DAY;
  let to = DUSK;
  let t = clamp01(amount / 0.55);
  if (amount > 0.55) {
    from = DUSK;
    to = NIGHT;
    t = clamp01((amount - 0.55) / 0.45);
  }
  const blend = t * t * (3 - 2 * t);
  const pick = key => mix(from[key], to[key], blend);
  const pickRgb = key => mixRgb(from[key], to[key], blend);
  const fogColor = pickRgb("fog");
  const sunElevation = round4(pick("sunElevation"));

  return Object.freeze({
    version: BROOKLYN_LOOK_VERSION,
    nightAmount: round4(amount),
    dayAmount: round4(1 - amount),
    duskAmount: getDuskAmount(amount),
    fogColor,
    horizonColor: [...fogColor],
    sunColor: pickRgb("sunColor"),
    hemiSkyColor: pickRgb("hemiSky"),
    hemiGroundColor: pickRgb("hemiGround"),
    sunElevation,
    sunIntensity: round4(pick("sunIntensity")),
    hemiIntensity: round4(pick("hemiIntensity")),
    environmentIntensity: round4(pick("environmentIntensity")),
    exposure: round4(pick("exposure")),
    starOpacity: getStarOpacity(amount),
    windowGlow: getWindowGlow(amount),
    lampGlow: getLampGlow(amount),
    skyUniforms: Object.freeze({
      turbidity: round4(pick("turbidity")),
      rayleigh: round4(pick("rayleigh")),
      mieCoefficient: round4(pick("mieCoefficient") * 1000) / 1000,
      mieDirectionalG: round4(pick("mieDirectionalG")),
      cloudCoverage: round4(pick("cloudCoverage")),
      sunDisc: round4(pick("sunDisc"))
    })
  });
}
