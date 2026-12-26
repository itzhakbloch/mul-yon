// Pure Node-runnable 1984 Brooklyn soundscape profile & acoustic isolation math.
// Zero DOM, zero Web Audio API, zero external URLs, zero innerHTML, zero Hebrew.

export const BROOKLYN_SOUNDSCAPE_VERSION = 1;

export const SHOP_AMBIENCE_SOURCES = Object.freeze([
  Object.freeze({
    id: "empire-barber-radio",
    buildingId: "empire-barber",
    kind: "radio",
    stationId: "late-night-jazz",
    pos: Object.freeze([-9.2, 1.4, -5.5]),
    maxDist: 9.5
  }),
  Object.freeze({
    id: "needle-groove-radio",
    buildingId: "needle-groove",
    kind: "radio",
    stationId: "street-beat",
    pos: Object.freeze([9.8, 1.2, -7.2]),
    maxDist: 11.5
  }),
  Object.freeze({
    id: "marina-diner-radio",
    buildingId: "marina-diner",
    kind: "radio",
    stationId: "fm-synth-funk",
    pos: Object.freeze([11.2, 1.2, 5.2]),
    maxDist: 12.0
  }),
  Object.freeze({
    id: "marina-diner-fridge",
    buildingId: "marina-diner",
    kind: "hum",
    pos: Object.freeze([11.4, 1.1, 2.2]),
    maxDist: 8.5
  }),
  Object.freeze({
    id: "corner-pharmacy-hum",
    buildingId: "corner-pharmacy",
    kind: "hum",
    pos: Object.freeze([10.4, 2.4, -19.0]),
    maxDist: 9.5
  })
]);

const DEFAULT_PIANO_BOUNDS = Object.freeze({
  minX: -12.25,
  maxX: -6.75,
  minZ: -9.90,
  maxZ: -2.25,
  floorY: 3.55,
  ceilingY: 6.30
});

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function atten(distance, maxDistance, rolloff = 1.4) {
  if (!Number.isFinite(distance) || distance < 0 || maxDistance <= 0 || distance >= maxDistance) return 0;
  return Math.pow(1 - distance / maxDistance, rolloff);
}

/**
 * Pure soundscape resolver: computes street chatter, city/harbor beds,
 * passing-car whoosh scaling, shop radios/hums, tire hiss, and strict
 * 2nd-floor piano apartment acoustic isolation.
 */
export function resolveSoundscapeProfile({
  mode = "exterior",
  x = 0,
  y = 1.65,
  z = 0,
  parallelOffsetX = 26,
  isGreenpointPrimary = false,
  activeSmartBuildingId = null,
  pianoRoomBounds = null,
  pianoDoorOpenAmount = 0,
  driving = false,
  carSpeed = 0,
  trafficActive = false,
  trafficDist = 99,
  trafficSpeed = 0,
  clockHour = 10,
  reducedMotion = false
} = {}) {
  const inInterior = mode !== "exterior";
  const b = pianoRoomBounds || DEFAULT_PIANO_BOUNDS;
  const feetY = (Number(y) || 1.65) - 1.65;
  const doorOpen = clamp01(pianoDoorOpenAmount);
  const inPianoRoom = (
    !inInterior &&
    feetY >= b.floorY - 0.55 &&
    feetY <= b.ceilingY &&
    x >= b.minX && x <= b.maxX &&
    z >= b.minZ && z <= b.maxZ
  );

  // Strict piano apartment acoustic isolation:
  // Closing the 2nd-floor door muffles street traffic & chatter down to a quiet window hush.
  const isolationFactor = inPianoRoom
    ? (0.10 + doorOpen * 0.28) // <= 0.10 closed, <= 0.38 fully open
    : (inInterior ? 0.35 : (activeSmartBuildingId ? 0.52 : 1.0));

  const cityFilterHz = inPianoRoom
    ? Math.round(210 + doorOpen * 320) // <= 210 Hz closed, <= 530 Hz open
    : (inInterior ? 420 : (activeSmartBuildingId ? 680 : 1200));

  const chatterFilterHz = inPianoRoom
    ? Math.round(230 + doorOpen * 380) // <= 230 Hz closed
    : (inInterior ? 520 : (activeSmartBuildingId ? 760 : 1180));

  const inGreenpoint = isGreenpointPrimary
    ? true
    : (parallelOffsetX > 0 && x > parallelOffsetX * 0.65);
  const nearPier = !inInterior && !inPianoRoom && inGreenpoint && z < -28;
  const harborDist = nearPier ? Math.max(0, -z - 28) : -1;
  const harborGain = inInterior || inPianoRoom
    ? 0
    : (harborDist >= 0 ? Math.min(1, 0.28 + harborDist / 22) : 0);

  // Alley between Atlantic Ave & Greenpoint Ave is noticeably quieter.
  const inAlley = !inInterior && !inPianoRoom && parallelOffsetX > 0 && x > 6.5 && x < parallelOffsetX - 6.5;
  const onAtlantic = !inInterior && !inPianoRoom && !inGreenpoint && !inAlley;

  // Busy Atlantic Ave storefront corridor (-26 <= z <= 12) has gentle sidewalk murmur.
  const storefrontFactor = onAtlantic && z >= -26 && z <= 12
    ? 1.0 - Math.min(0.45, Math.abs(z + 6) / 36)
    : (inAlley ? 0.22 : (nearPier ? 0.15 : 0.42));

  // Late night (23:00–05:30) drops sidewalk chatter naturally.
  const nightCalm = (clockHour >= 23 || clockHour < 5.5) ? 0.42 : (clockHour >= 20 ? 0.75 : 1.0);
  const chatterRaw = activeSmartBuildingId ? 0.38 : storefrontFactor;
  const chatterGain = reducedMotion
    ? 0
    : Math.max(0, Math.min(0.22, chatterRaw * 0.13 * nightCalm * isolationFactor));

  const cityBase = inInterior ? 0.14 : Math.max(0.28, 0.68 - harborGain * 0.38);
  const cityGain = cityBase * isolationFactor;

  const speedNorm = clamp01(Math.abs(carSpeed) / 14);
  const tireHissGain = driving ? speedNorm * 0.055 : 0;

  const trafficSpdNorm = clamp01(Math.abs(trafficSpeed) / 10.5 || 0.65);
  const trafficPassGain = (!driving && trafficActive && !inInterior)
    ? atten(trafficDist, 15, 1.35) * (0.03 + trafficSpdNorm * 0.055) * isolationFactor
    : 0;
  const trafficPassHz = 240 + trafficSpdNorm * 260;

  // Shop refrigerator / fluorescent hum inside Corner Pharmacy & Marina Diner.
  let shopHumGain = 0;
  if (!inPianoRoom && !driving) {
    for (const src of SHOP_AMBIENCE_SOURCES) {
      if (src.kind !== "hum") continue;
      const dist = Math.hypot(x - src.pos[0], z - src.pos[2]);
      const base = src.buildingId === activeSmartBuildingId ? 0.048 : 0.012;
      const a = atten(dist, src.maxDist, 1.5);
      shopHumGain = Math.max(shopHumGain, a * base);
    }
  }

  // Closest ambient shop radio (silent inside piano apartment and muted when driving).
  let shopRadio = { active: false, stationId: "off", gain: 0, sourceId: null };
  if (!inPianoRoom && !driving && !inInterior) {
    for (const src of SHOP_AMBIENCE_SOURCES) {
      if (src.kind !== "radio") continue;
      const dist = Math.hypot(x - src.pos[0], z - src.pos[2]);
      const insideShop = activeSmartBuildingId === src.buildingId;
      const effDist = insideShop ? Math.min(dist, 2.2) : dist;
      const maxD = insideShop ? src.maxDist : Math.min(src.maxDist, 8.2);
      const scale = insideShop ? 0.42 : 0.14;
      const g = atten(effDist, maxD, 1.35) * scale;
      if (g > shopRadio.gain) {
        shopRadio = {
          active: g > 0.012,
          stationId: src.stationId,
          gain: g,
          sourceId: src.id
        };
      }
    }
  }

  const interiorToneGain = inPianoRoom
    ? 0.028
    : (inInterior ? 0.022 : (activeSmartBuildingId ? 0.016 : 0));

  return {
    inPianoRoom,
    isolationFactor,
    nearPier,
    inAlley,
    cityGain,
    cityFilterHz,
    chatterGain,
    chatterFilterHz,
    harborGain,
    tireHissGain,
    trafficPassGain,
    trafficPassHz,
    shopHumGain,
    shopRadio,
    interiorToneGain
  };
}

export function shouldTriggerHarborFoghorn({
  nearPier = false,
  cooldownSec = 0,
  minSpacingSec = 45,
  reducedMotion = false
} = {}) {
  if (!nearPier || reducedMotion) return false;
  return Number.isFinite(cooldownSec) && cooldownSec <= 0 && minSpacingSec >= 45;
}
