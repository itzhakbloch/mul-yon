// Deterministic planet-surface heightfields with flat landing pads, slope
// classification, grounded scatter, and biome atmosphere ramps.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.

import { createRng, fbm2D, normalizeSeed } from "./rng.js";

export const PLANET_SURFACE_VERSION = 1;
export const PLANET_STYLES = Object.freeze(["cratered-moon", "dust-mesa", "ice-ridge", "bioluminescent-alien"]);
export const FICTION_ONLY_STYLES = Object.freeze(["bioluminescent-alien"]);
export const FICTION_ONLY_SCATTER = Object.freeze(["crystal-flora"]);
export const SLOPE_THRESHOLDS = Object.freeze({ flat: 0.08, walkable: 0.35, steep: 0.8 });

const ATMOSPHERES = Object.freeze({
  "cratered-moon": Object.freeze({
    skyColor: [6, 8, 16],
    horizonColor: [18, 22, 34],
    fogDensity: 0.0005,
    ambientLight: 0.25,
    starVisibility: 0.95,
    sunColor: [255, 244, 214],
    palette: [32, 32, 36]
  }),
  "dust-mesa": Object.freeze({
    skyColor: [210, 150, 96],
    horizonColor: [236, 196, 140],
    fogDensity: 0.006,
    ambientLight: 0.6,
    starVisibility: 0.2,
    sunColor: [255, 224, 170],
    palette: [156, 96, 60]
  }),
  "ice-ridge": Object.freeze({
    skyColor: [146, 196, 222],
    horizonColor: [220, 238, 246],
    fogDensity: 0.004,
    ambientLight: 0.55,
    starVisibility: 0.4,
    sunColor: [230, 244, 255],
    palette: [188, 216, 228]
  }),
  "bioluminescent-alien": Object.freeze({
    skyColor: [32, 10, 58],
    horizonColor: [74, 22, 96],
    fogDensity: 0.012,
    ambientLight: 0.35,
    starVisibility: 0.8,
    sunColor: [180, 120, 255],
    palette: [64, 26, 96]
  })
});

const DEFAULT_SCATTER = Object.freeze({
  "cratered-moon": Object.freeze({ rocks: 24, vents: 0, beacons: 3, crystalFlora: 0 }),
  "dust-mesa": Object.freeze({ rocks: 18, vents: 4, beacons: 1, crystalFlora: 0 }),
  "ice-ridge": Object.freeze({ rocks: 14, vents: 3, beacons: 2, crystalFlora: 0 }),
  "bioluminescent-alien": Object.freeze({ rocks: 10, vents: 6, beacons: 2, crystalFlora: 20 })
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function smoothstep(t) {
  const clamped = clamp(t, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

function sanitizeId(value, fallback) {
  if (typeof value === "string") {
    const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (slug.length > 0 && slug.length <= 48) return slug;
  }
  return fallback;
}

export function isPlanetStyle(value) {
  return PLANET_STYLES.includes(value);
}

export function getPlanetAtmosphere(style) {
  const source = ATMOSPHERES[isPlanetStyle(style) ? style : "cratered-moon"];
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, Array.isArray(value) ? [...value] : value])
  );
}

export function classifySlope(slope) {
  if (!isFiniteNumber(slope) || slope < 0) return "unknown";
  if (slope < SLOPE_THRESHOLDS.flat) return "flat";
  if (slope < SLOPE_THRESHOLDS.walkable) return "walkable";
  if (slope < SLOPE_THRESHOLDS.steep) return "steep";
  return "cliff";
}

/** Build a seeded surface. `terrainHeight`-style sampling is exposed as heightAt. */
export function generatePlanetSurface(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  const style = isPlanetStyle(input.style) ? input.style : "cratered-moon";
  const realm = input.realm === "fiction" ? "fiction" : "real-world";
  if (FICTION_ONLY_STYLES.includes(style) && realm !== "fiction") {
    throw new Error(`planet style "${style}" is fiction-only`);
  }
  const seed = normalizeSeed(input.seed ?? 1);
  const size = clamp(numberOr(input.size, 400), 40, 4000);
  const amplitude = clamp(numberOr(input.amplitude, 8), 0, 200);
  const rng = createRng(seed);
  const half = size / 2;
  const frequency = 1 / Math.max(24, size / 5);

  const craters = [];
  if (style === "cratered-moon") {
    const count = clamp(Math.floor(numberOr(input.craters, 14)), 0, 60);
    for (let index = 0; index < count; index += 1) {
      craters.push({
        x: rng.range(-half, half),
        z: rng.range(-half, half),
        radius: rng.range(6, Math.max(8, size * 0.09)),
        depth: rng.range(0.5, Math.max(1, amplitude * 0.8))
      });
    }
  }

  const pads = (Array.isArray(input.landingPads) ? input.landingPads : [])
    .filter(isPlainObject)
    .slice(0, 12)
    .map((pad, index) => ({
      id: sanitizeId(pad.id, `pad-${index}`),
      x: clamp(numberOr(pad.position?.[0], numberOr(pad.x, 0)), -half, half),
      z: clamp(numberOr(pad.position?.[1], numberOr(pad.z, 0)), -half, half),
      radius: clamp(numberOr(pad.radius, 8), 2, 60),
      blend: clamp(numberOr(pad.blend, 8), 1, 40),
      outpostId: typeof pad.outpostId === "string" ? pad.outpostId : null,
      elevation: 0
    }));

  const rawHeight = (x, z) => {
    const px = numberOr(x, 0);
    const pz = numberOr(z, 0);
    const base = (fbm2D(seed, px * frequency, pz * frequency, { octaves: 5 }) - 0.5) * amplitude;
    if (style === "cratered-moon") {
      let height = base;
      for (const crater of craters) {
        const distance = Math.hypot(px - crater.x, pz - crater.z);
        if (distance < crater.radius) {
          const falloff = 1 - (distance / crater.radius) ** 2;
          height -= crater.depth * falloff * falloff;
        } else if (distance < crater.radius * 1.18) {
          const rim = 1 - (distance - crater.radius) / (crater.radius * 0.18);
          height += crater.depth * 0.16 * rim * rim;
        }
      }
      return height + (fbm2D(seed + 7, px * frequency * 4, pz * frequency * 4) - 0.5) * 0.4;
    }
    if (style === "dust-mesa") {
      const rolling = fbm2D(seed, px * frequency, pz * frequency, { octaves: 4 });
      const terraced = Math.floor(rolling * 4) / 4 - 0.5;
      return terraced * amplitude + base * 0.15 + (fbm2D(seed + 11, px * frequency * 3, pz * frequency * 3) - 0.5) * 0.3;
    }
    if (style === "ice-ridge") {
      const rolling = fbm2D(seed, px * frequency, pz * frequency, { octaves: 4 });
      const ridge = 1 - Math.abs(2 * rolling - 1);
      return (ridge - 0.5) * amplitude + base * 0.2;
    }
    return (
      base +
      Math.sin(px * 0.07) * Math.cos(pz * 0.06) * amplitude * 0.18 +
      (fbm2D(seed + 3, px * frequency * 3, pz * frequency * 3) - 0.5) * amplitude * 0.1
    );
  };

  for (const pad of pads) pad.elevation = rawHeight(pad.x, pad.z);

  const heightAt = (x, z) => {
    const raw = rawHeight(x, z);
    let bestBlend = Infinity;
    let bestElevation = raw;
    for (const pad of pads) {
      const distance = Math.hypot(numberOr(x, 0) - pad.x, numberOr(z, 0) - pad.z);
      if (distance <= pad.radius) return pad.elevation;
      const outer = pad.radius + pad.blend;
      if (distance < outer) {
        const blend = smoothstep((distance - pad.radius) / pad.blend);
        if (blend < bestBlend) {
          bestBlend = blend;
          bestElevation = pad.elevation;
        }
      }
    }
    return bestBlend === Infinity ? raw : bestElevation * (1 - bestBlend) + raw * bestBlend;
  };

  const epsilon = 0.5;
  const slopeAt = (x, z) => {
    const dx = (heightAt(x + epsilon, z) - heightAt(x - epsilon, z)) / (2 * epsilon);
    const dz = (heightAt(x, z + epsilon) - heightAt(x, z - epsilon)) / (2 * epsilon);
    return Math.hypot(dx, dz);
  };

  const requestedScatter = { ...DEFAULT_SCATTER[style], ...(isPlainObject(input.scatter) ? input.scatter : {}) };
  if (numberOr(requestedScatter.crystalFlora, 0) > 0 && realm !== "fiction") {
    throw new Error("crystal-flora scatter is fiction-only");
  }
  const scatterKinds = [
    ["rock", Math.floor(clamp(numberOr(requestedScatter.rocks, 0), 0, 200))],
    ["vent", Math.floor(clamp(numberOr(requestedScatter.vents, 0), 0, 100))],
    ["beacon-tower", Math.floor(clamp(numberOr(requestedScatter.beacons, 0), 0, 50))],
    ["crystal-flora", Math.floor(clamp(numberOr(requestedScatter.crystalFlora, 0), 0, 200))]
  ];
  const scatter = [];
  for (const [kind, count] of scatterKinds) {
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 60) {
      attempts += 1;
      const x = rng.range(-half * 0.92, half * 0.92);
      const z = rng.range(-half * 0.92, half * 0.92);
      if (pads.some(pad => Math.hypot(x - pad.x, z - pad.z) < pad.radius + 2.5)) continue;
      if (scatter.some(item => Math.hypot(x - item.position[0], z - item.position[2]) < 2)) continue;
      const y = heightAt(x, z);
      scatter.push({
        id: `${kind}-${placed}`,
        kind,
        position: [x, y, z],
        scale: kind === "crystal-flora" ? rng.range(0.6, 2.1) : rng.range(0.4, 1.6),
        rotationY: rng.range(0, Math.PI * 2),
        glow: kind === "crystal-flora" || kind === "beacon-tower" ? rng.range(0.4, 1) : 0
      });
      placed += 1;
    }
  }

  return {
    version: PLANET_SURFACE_VERSION,
    seed,
    style,
    realm,
    params: { size, amplitude, frequency },
    bounds: { minX: -half, maxX: half, minZ: -half, maxZ: half },
    landingPads: pads.map(pad => ({
      id: pad.id,
      position: [pad.x, pad.elevation, pad.z],
      radius: pad.radius,
      blend: pad.blend,
      outpostId: pad.outpostId
    })),
    craters: craters.map(crater => ({ ...crater })),
    scatter,
    atmosphere: getPlanetAtmosphere(style),
    heightAt,
    slopeAt
  };
}

/** Structural and physical invariants for a generated surface. */
export function validatePlanetSurface(surface) {
  const errors = [];
  if (!isPlainObject(surface) || surface.version !== PLANET_SURFACE_VERSION) {
    return { ok: false, errors: ["surface: unsupported version"] };
  }
  if (!isPlanetStyle(surface.style)) errors.push("surface.style: invalid");
  if (!["real-world", "fiction"].includes(surface.realm)) errors.push("surface.realm: invalid");
  if (FICTION_ONLY_STYLES.includes(surface.style) && surface.realm !== "fiction") {
    errors.push("surface.style: fiction-only style in a real-world surface");
  }
  if (typeof surface.heightAt !== "function") errors.push("surface.heightAt: missing sampler");
  const pads = Array.isArray(surface.landingPads) ? surface.landingPads : [];
  const padIds = new Set();
  for (const [index, pad] of pads.entries()) {
    if (padIds.has(pad.id)) errors.push(`surface.landingPads[${index}].id: duplicate`);
    padIds.add(pad.id);
    if (!Array.isArray(pad.position) || pad.position.length !== 3 || !pad.position.every(isFiniteNumber)) {
      errors.push(`surface.landingPads[${index}]: position must be finite`);
      continue;
    }
    for (let sample = 0; sample < 8; sample += 1) {
      const angle = (sample / 8) * Math.PI * 2;
      const x = pad.position[0] + Math.cos(angle) * pad.radius * 0.7;
      const z = pad.position[2] + Math.sin(angle) * pad.radius * 0.7;
      const height = surface.heightAt(x, z);
      if (Math.abs(height - pad.position[1]) > 1e-9) {
        errors.push(`surface.landingPads.${pad.id}: not flat at sample ${sample} (${height} vs ${pad.position[1]})`);
        break;
      }
    }
    if (typeof surface.slopeAt === "function" && surface.slopeAt(pad.position[0], pad.position[2]) > 1e-9) {
      errors.push(`surface.landingPads.${pad.id}: center slope must be zero`);
    }
    for (let other = index + 1; other < pads.length; other += 1) {
      const distance = Math.hypot(pad.position[0] - pads[other].position[0], pad.position[2] - pads[other].position[2]);
      if (distance < pad.radius + pads[other].radius) errors.push(`surface.landingPads: ${pad.id} overlaps ${pads[other].id}`);
    }
  }
  const scatterIds = new Set();
  for (const item of surface.scatter ?? []) {
    if (scatterIds.has(item.id)) errors.push(`surface.scatter.${item.id}: duplicate`);
    scatterIds.add(item.id);
    if (!Array.isArray(item.position) || !item.position.every(isFiniteNumber)) {
      errors.push(`surface.scatter.${item.id}: position must be finite`);
      continue;
    }
    if (typeof surface.heightAt === "function" && Math.abs(item.position[1] - surface.heightAt(item.position[0], item.position[2])) > 1e-9) {
      errors.push(`surface.scatter.${item.id}: not grounded on the heightfield`);
    }
    if (FICTION_ONLY_SCATTER.includes(item.kind) && surface.realm !== "fiction") {
      errors.push(`surface.scatter.${item.id}: fiction-only scatter in a real-world surface`);
    }
    if (pads.some(pad => Math.hypot(item.position[0] - pad.position[0], item.position[2] - pad.position[2]) <= pad.radius)) {
      errors.push(`surface.scatter.${item.id}: inside a landing pad`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/** JSON-safe surface snapshot for determinism comparisons (drops samplers). */
export function snapshotPlanetSurface(surface) {
  if (!isPlainObject(surface)) return null;
  const samples = [];
  if (typeof surface.heightAt === "function" && isPlainObject(surface.bounds)) {
    for (let ix = 0; ix < 5; ix += 1) {
      for (let iz = 0; iz < 5; iz += 1) {
        const x = surface.bounds.minX + ((surface.bounds.maxX - surface.bounds.minX) * ix) / 4;
        const z = surface.bounds.minZ + ((surface.bounds.maxZ - surface.bounds.minZ) * iz) / 4;
        samples.push([Number(x.toFixed(3)), Number(z.toFixed(3)), surface.heightAt(x, z)]);
      }
    }
  }
  return {
    version: surface.version,
    seed: surface.seed,
    style: surface.style,
    realm: surface.realm,
    params: surface.params,
    bounds: surface.bounds,
    landingPads: surface.landingPads,
    craters: surface.craters,
    scatter: surface.scatter,
    atmosphere: surface.atmosphere,
    heightSamples: samples
  };
}

export function describePlanetSurface(surface) {
  if (!isPlainObject(surface)) return "No planet surface.";
  return `${surface.style} surface (${surface.realm}) · seed ${surface.seed} · ${surface.landingPads?.length ?? 0} pads · ${surface.scatter?.length ?? 0} scatter props.`;
}
