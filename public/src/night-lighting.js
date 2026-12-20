// Pure dusk/night lighting curves and light-element layout for Mul-Yon.
//
// Static street geometry bakes vertex colors once, so night-only elements
// (soft lamp ground pools, lamp halos, and the hero car's headlight/taillight
// road glow) are described here as plain quad layout data and rendered by
// world-renderer.js in a lightweight additive pass driven by nightAmount.
// No DOM, WebGL, storage, or network access.

export const NIGHT_LIGHTING_VERSION = 1;
// 5mm above the y=0.188 sidewalk overlay; road glow sits above the y=0.02
// asphalt, the 0.03 lane band, the 0.04 crosswalk, and the 0.05 zone paint.
export const LAMP_POOL_Y = 0.193;
export const ROAD_GLOW_Y = 0.052;
export const LAMP_HEAD_HEIGHT = 5.05;
export const LAMP_ARM_REACH = 0.9;
export const MAX_NIGHT_LAMPS = 32;

const LIGHTING_KEYS = [
  "nightAmount", "lights", "lampPoolOpacity", "lampHaloOpacity",
  "headlightOpacity", "taillightOpacity", "roadGlowOpacity", "windowWarmth"
];

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp01(value) {
  if (!isFiniteNumber(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}

function smoothstep(edge0, edge1, value) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Night amount (0 day .. 1 night) from the renderer's daylight value. */
export function getNightAmount(daylight) {
  return round(1 - clamp01(daylight));
}

/**
 * Pure nightAmount curve driving every dusk/night presentation term.
 * Lights fade in between 0.25 and 0.85 night so daytime stays crisp.
 */
export function getNightLighting(nightAmount) {
  const amount = clamp01(nightAmount);
  const lights = smoothstep(0.25, 0.85, amount);
  return {
    nightAmount: round(amount),
    lights: round(lights),
    lampPoolOpacity: round(0.32 * lights),
    lampHaloOpacity: round(0.2 * lights),
    headlightOpacity: round(0.32 * lights),
    taillightOpacity: round(0.24 * lights),
    roadGlowOpacity: round(0.16 * lights),
    windowWarmth: round(0.25 + 0.75 * smoothstep(0.08, 0.55, amount))
  };
}

function normalizeLighting(lighting) {
  if (!isPlainObject(lighting)) {
    return { ok: false, errors: ["lighting: expected getNightLighting() output"], values: null };
  }
  const values = {};
  for (const key of LIGHTING_KEYS) {
    if (!isFiniteNumber(lighting[key])) {
      return { ok: false, errors: [`lighting.${key}: expected a number`], values: null };
    }
    values[key] = clamp01(lighting[key]);
  }
  return { ok: true, errors: [], values };
}

/**
 * Light head position for a street lamp item, shared by the lamp mesh and its
 * night pool/halo so they can never drift apart.
 */
export function getLampHeadPosition(item) {
  const position = Array.isArray(item?.position) ? item.position : [0, 0, 0];
  const x = isFiniteNumber(position[0]) ? position[0] : 0;
  const z = isFiniteNumber(position[2]) ? position[2] : 0;
  return [x, LAMP_HEAD_HEIGHT, z - LAMP_ARM_REACH];
}

function groundQuad(centerX, centerZ, y, width, depth, yaw = 0) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const point = (localX, localZ) => [
    round(centerX + localX * cos + localZ * sin),
    y,
    round(centerZ - localX * sin + localZ * cos)
  ];
  return [
    point(-width / 2, -depth / 2),
    point(-width / 2, depth / 2),
    point(width / 2, depth / 2),
    point(width / 2, -depth / 2)
  ];
}

/**
 * Soft ground pools and subtle crossed halos under every street lamp.
 * Returns `{ ok, errors, elements }`; each element carries explicit quads.
 */
export function getNightLampElements(lamps, lighting) {
  const errors = [];
  if (!Array.isArray(lamps)) {
    errors.push("lamps: expected an array");
  } else if (lamps.length > MAX_NIGHT_LAMPS) {
    errors.push(`lamps: at most ${MAX_NIGHT_LAMPS} are allowed`);
  } else {
    lamps.forEach((lamp, index) => {
      if (!isPlainObject(lamp) || !Array.isArray(lamp.position) ||
        lamp.position.length < 3 || !lamp.position.every(isFiniteNumber)) {
        errors.push(`lamps[${index}].position: expected [x, y, z] numbers`);
      }
    });
  }
  const normalized = normalizeLighting(lighting);
  errors.push(...normalized.errors);
  if (errors.length) return { ok: false, errors, elements: [] };
  if (normalized.values.lights <= 0) return { ok: true, errors: [], elements: [] };

  const elements = [];
  const halo = 1.15;
  for (const lamp of lamps) {
    const [headX, headY, headZ] = getLampHeadPosition(lamp);
    const pool = groundQuad(headX, headZ, LAMP_POOL_Y, 3.4, 2.6);
    elements.push({
      kind: "lamp-pool-falloff",
      color: [255, 198, 120],
      opacity: round(normalized.values.lampPoolOpacity * .4),
      quads: [pool]
    });
    elements.push({
      kind: "lamp-pool",
      color: [255, 198, 120],
      opacity: normalized.values.lampPoolOpacity,
      quads: [scaleQuadAroundCenter(pool, .6)]
    });
    elements.push({
      kind: "lamp-halo",
      color: [255, 214, 150],
      opacity: normalized.values.lampHaloOpacity,
      quads: [
        [
          [round(headX - halo / 2), round(headY - halo / 2), headZ],
          [round(headX + halo / 2), round(headY - halo / 2), headZ],
          [round(headX + halo / 2), round(headY + halo / 2), headZ],
          [round(headX - halo / 2), round(headY + halo / 2), headZ]
        ],
        [
          [headX, round(headY - halo / 2), round(headZ - halo / 2)],
          [headX, round(headY - halo / 2), round(headZ + halo / 2)],
          [headX, round(headY + halo / 2), round(headZ + halo / 2)],
          [headX, round(headY + halo / 2), round(headZ - halo / 2)]
        ]
      ]
    });
  }
  return { ok: true, errors: [], elements };
}

/**
 * World-space point for a car-local offset. Mirrors the entity shader used by
 * renderHeroCar, which uploads `u_entityYaw = -hero.yaw`:
 *   x' = localX * cos(yaw) - localZ * sin(yaw)
 *   z' = localX * sin(yaw) + localZ * cos(yaw)
 */
export function transformCarLocalPoint(hero, localX, localZ) {
  const [x, , z] = Array.isArray(hero?.position) ? hero.position : [0, 0, 0];
  const yaw = isFiniteNumber(hero?.yaw) ? hero.yaw : 0;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return {
    x: round(x + localX * cos - localZ * sin),
    z: round(z + localX * sin + localZ * cos)
  };
}

function scaleQuadAroundCenter(quad, factor) {
  const centerX = quad.reduce((total, point) => total + point[0], 0) / quad.length;
  const centerZ = quad.reduce((total, point) => total + point[2], 0) / quad.length;
  return quad.map(([x, y, z]) => [round(centerX + (x - centerX) * factor), y, round(centerZ + (z - centerZ) * factor)]);
}

/**
 * Headlight/taillight road glow for the hero car, rotated to match the car.
 * Each light is a bright core plus a wider low-opacity falloff quad so the
 * additive glow fades instead of ending on a hard rectangle edge.
 * Returns `{ ok, errors, elements }`.
 */
export function getHeroCarLightElements(hero, lighting) {
  const errors = [];
  if (!isPlainObject(hero)) {
    errors.push("hero: expected a plain object");
  } else {
    if (!Array.isArray(hero.position) || hero.position.length < 3 || !hero.position.every(isFiniteNumber)) {
      errors.push("hero.position: expected [x, y, z] numbers");
    }
    if (!isFiniteNumber(hero.yaw)) errors.push("hero.yaw: expected a number");
  }
  const normalized = normalizeLighting(lighting);
  errors.push(...normalized.errors);
  if (errors.length) return { ok: false, errors, elements: [] };
  if (normalized.values.lights <= 0) return { ok: true, errors: [], elements: [] };

  const quad = (a, b, c, d, y) => [
    [a.x, y, a.z],
    [b.x, y, b.z],
    [c.x, y, c.z],
    [d.x, y, d.z]
  ];
  const point = (localX, localZ) => transformCarLocalPoint(hero, localX, localZ);

  const headlightQuads = [];
  const taillightQuads = [];
  for (const side of [-1, 1]) {
    headlightQuads.push(quad(
      point(side * 0.62 - 0.45, -2.0),
      point(side * 0.62 + 0.45, -2.0),
      point(side * 0.62 + 0.45, -4.6),
      point(side * 0.62 - 0.45, -4.6),
      ROAD_GLOW_Y
    ));
    taillightQuads.push(quad(
      point(side * 0.62 - 0.3, 2.0),
      point(side * 0.62 + 0.3, 2.0),
      point(side * 0.62 + 0.3, 3.2),
      point(side * 0.62 - 0.3, 3.2),
      ROAD_GLOW_Y
    ));
  }
  const roadGlow = quad(
    point(-1.7, -3.2),
    point(1.7, -3.2),
    point(2.4, -8.2),
    point(-2.4, -8.2),
    ROAD_GLOW_Y
  );

  return {
    ok: true,
    errors: [],
    elements: [
      { kind: "headlights-falloff", color: [255, 238, 196], opacity: round(normalized.values.headlightOpacity * .4), quads: headlightQuads },
      { kind: "headlights", color: [255, 238, 196], opacity: normalized.values.headlightOpacity, quads: headlightQuads.map(quad => scaleQuadAroundCenter(quad, .6)) },
      { kind: "road-glow-falloff", color: [255, 226, 170], opacity: round(normalized.values.roadGlowOpacity * .4), quads: [roadGlow] },
      { kind: "road-glow", color: [255, 226, 170], opacity: normalized.values.roadGlowOpacity, quads: [scaleQuadAroundCenter(roadGlow, .6)] },
      { kind: "taillights-falloff", color: [214, 58, 42], opacity: round(normalized.values.taillightOpacity * .4), quads: taillightQuads },
      { kind: "taillights", color: [214, 58, 42], opacity: normalized.values.taillightOpacity, quads: taillightQuads.map(quad => scaleQuadAroundCenter(quad, .6)) }
    ]
  };
}
