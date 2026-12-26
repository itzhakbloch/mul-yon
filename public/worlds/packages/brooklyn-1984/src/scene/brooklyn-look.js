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
  sunIntensity: 2.4,
  hemiIntensity: 0.72,
  environmentIntensity: 0.6,
  exposure: 0.9,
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
  sunIntensity: 1.3,
  hemiIntensity: 0.5,
  environmentIntensity: 0.42,
  exposure: 0.9,
  cloudCoverage: 0.22,
  sunDisc: 0.25
});

const NIGHT = Object.freeze({
  fog: [38, 46, 68],
  sunColor: [182, 200, 234],
  hemiSky: [104, 118, 156],
  hemiGround: [92, 64, 46],
  turbidity: 10,
  rayleigh: 2.8,
  mieCoefficient: 0.0025,
  mieDirectionalG: 0.9,
  sunElevation: -0.16,
  sunIntensity: 0.56,
  hemiIntensity: 0.8,
  environmentIntensity: 0.46,
  exposure: 0.98,
  cloudCoverage: 0.14,
  sunDisc: 0
});

// Signed time-of-day palettes. `nightAmount` alone is symmetric around
// midnight, so 08:00 and 18:00 used to share one warm golden-hour look. These
// targets break that symmetry: mornings read as crisp blue-white daylight and
// only late afternoon keeps the amber sunset glow.
const MORNING = Object.freeze({
  fog: [180, 198, 214],
  sunColor: [255, 238, 216],
  hemiSky: [186, 202, 224]
});

const EVENING = Object.freeze({
  fog: [188, 122, 84],
  sunColor: [255, 168, 100],
  hemiSky: [138, 106, 132]
});

const MORNING_WINDOW = Object.freeze({ start: 5.5, fullStart: 6.5, fullEnd: 10.5, end: 12 });
const EVENING_WINDOW = Object.freeze({ start: 15.5, fullStart: 16.5, fullEnd: 19.5, end: 21 });

/** Trapezoid window: 0 at the edges, 1 across [fullStart, fullEnd]. */
function rampWindow(value, { start, fullStart, fullEnd, end }) {
  if (value <= start || value >= end) return 0;
  if (value < fullStart) return smoothstep(start, fullStart, value);
  if (value <= fullEnd) return 1;
  return 1 - smoothstep(fullEnd, end, value);
}

/**
 * Signed morning/evening split for a 24h clock hour. Morning is crisp and
 * cool-neutral (06:30-10:30), evening keeps the warm amber glow exclusively
 * for late afternoon (16:30-19:30), and midday stays neutral.
 */
export function getTimeOfDayShift(clockHour) {
  if (typeof clockHour !== "number" || !Number.isFinite(clockHour)) {
    return Object.freeze({ clockHour: null, morning: 0, evening: 0, warmth: 0 });
  }
  const hour = ((clockHour % 24) + 24) % 24;
  const morning = rampWindow(hour, MORNING_WINDOW);
  const evening = rampWindow(hour, EVENING_WINDOW);
  return Object.freeze({
    clockHour: round4(hour),
    morning: round4(morning),
    evening: round4(evening),
    warmth: round4(evening - morning)
  });
}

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

/** Warm window emissive ramp (day ~0.12, dusk/night cozy amber glow). */
export function getWindowGlow(nightAmount) {
  const amount = clamp01(nightAmount);
  return round4(0.12 + smoothstep(0.14, 0.72, amount) * 1.68);
}

/** Street-lamp globe emissive ramp. */
export function getLampGlow(nightAmount) {
  const amount = clamp01(nightAmount);
  return round4(0.2 + smoothstep(0.18, 0.75, amount) * 3.05);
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
 * `clockHour` (optional) adds the signed morning/evening split so equal
 * daylight elevations never share one sunset palette.
 */
export function getBrooklynAtmosphere(nightAmount = 0, clockHour = null) {
  const amount = clamp01(nightAmount);
  let from = DAY;
  let to = DUSK;
  let t = clamp01(amount / 0.55);
  if (amount > 0.55) {
    from = DUSK;
    to = NIGHT;
    t = clamp01((amount - 0.55) / 0.45);
  }
  // `nightAmount` is already smoothstep-eased over twilight; keep the
  // palette interpolation linear so dusk-to-night has no double-S kink.
  const blend = t;
  const pick = key => mix(from[key], to[key], blend);
  const pickRgb = key => mixRgb(from[key], to[key], blend);
  const shift = getTimeOfDayShift(clockHour);

  let fogColor = pickRgb("fog");
  let sunColor = pickRgb("sunColor");
  let hemiSkyColor = pickRgb("hemiSky");
  let turbidity = pick("turbidity");
  let rayleigh = pick("rayleigh");
  let mieCoefficient = pick("mieCoefficient");
  let environmentIntensity = pick("environmentIntensity");

  if (shift.morning > 0) {
    fogColor = mixRgb(fogColor, MORNING.fog, shift.morning * 0.8);
    sunColor = mixRgb(sunColor, MORNING.sunColor, shift.morning * 0.85);
    hemiSkyColor = mixRgb(hemiSkyColor, MORNING.hemiSky, shift.morning * 0.7);
    turbidity -= shift.morning * 0.9;
    rayleigh += shift.morning * 0.25;
    mieCoefficient -= shift.morning * 0.0012;
  }
  if (shift.evening > 0) {
    fogColor = mixRgb(fogColor, EVENING.fog, shift.evening * 0.55);
    sunColor = mixRgb(sunColor, EVENING.sunColor, shift.evening * 0.6);
    hemiSkyColor = mixRgb(hemiSkyColor, EVENING.hemiSky, shift.evening * 0.45);
    turbidity += shift.evening * 1.3;
    rayleigh += shift.evening * 0.2;
    mieCoefficient += shift.evening * 0.003;
  }

  // The local HDRI is a golden-hour bake: attenuate its warm cast while the
  // sky is in neutral daylight, and keep it full strength for the sunset.
  const hasClock = typeof clockHour === "number" && Number.isFinite(clockHour);
  const dayNeutral = hasClock ? clamp01(((1 - amount) - 0.15) / 0.85) * (1 - shift.evening) : 0;
  environmentIntensity *= 1 - 0.34 * dayNeutral;

  const sunElevation = round4(Math.max(-0.3, Math.min(0.75,
    pick("sunElevation") - shift.evening * 0.42 - shift.morning * 0.12
  )));
  const exposure = round4(Math.max(0.5, Math.min(1.0,
    pick("exposure") + shift.evening * 0.01 - shift.morning * 0.02
  )));

  return Object.freeze({
    version: BROOKLYN_LOOK_VERSION,
    nightAmount: round4(amount),
    dayAmount: round4(1 - amount),
    duskAmount: getDuskAmount(amount),
    timeOfDay: shift,
    fogColor,
    horizonColor: [...fogColor],
    sunColor,
    hemiSkyColor,
    hemiGroundColor: pickRgb("hemiGround"),
    sunElevation,
    sunIntensity: round4(pick("sunIntensity")),
    hemiIntensity: round4(pick("hemiIntensity")),
    environmentIntensity: round4(environmentIntensity),
    exposure,
    starOpacity: getStarOpacity(amount),
    windowGlow: getWindowGlow(amount),
    lampGlow: getLampGlow(amount),
    skyUniforms: Object.freeze({
      turbidity: round4(Math.max(0.5, turbidity)),
      rayleigh: round4(Math.max(0.2, rayleigh)),
      mieCoefficient: round4(Math.max(0, mieCoefficient) * 1000) / 1000,
      mieDirectionalG: round4(pick("mieDirectionalG")),
      cloudCoverage: round4(pick("cloudCoverage")),
      sunDisc: round4(pick("sunDisc"))
    })
  });
}
