// Deterministic boids schooling simulation for reef and deep-sea fish.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.

import { createRng } from "./rng.js";

export const FISH_SCHOOLING_VERSION = 1;
export const MAX_FISH_PER_SCHOOL = 200;

export const SPECIES_PALETTES = Object.freeze({
  "reef-silver": Object.freeze({
    id: "reef-silver",
    label: "Silver reef sardine",
    realm: "real-world",
    bodyColor: [188, 198, 208],
    accentColor: [244, 242, 226],
    glow: 0,
    size: 0.32,
    schooling: 0.95
  }),
  "reef-parrot": Object.freeze({
    id: "reef-parrot",
    label: "Parrotfish",
    realm: "real-world",
    bodyColor: [86, 176, 148],
    accentColor: [244, 180, 96],
    glow: 0,
    size: 0.55,
    schooling: 0.55
  }),
  "reef-grouper": Object.freeze({
    id: "reef-grouper",
    label: "Harbor grouper",
    realm: "real-world",
    bodyColor: [128, 104, 80],
    accentColor: [212, 190, 150],
    glow: 0,
    size: 0.85,
    schooling: 0.35
  }),
  "deep-lantern": Object.freeze({
    id: "deep-lantern",
    label: "Lanternfish",
    realm: "fiction",
    bodyColor: [26, 38, 74],
    accentColor: [96, 246, 214],
    glow: 0.9,
    size: 0.3,
    schooling: 0.9
  }),
  "deep-vampire": Object.freeze({
    id: "deep-vampire",
    label: "Trench vampire squid",
    realm: "fiction",
    bodyColor: [74, 22, 52],
    accentColor: [226, 74, 120],
    glow: 0.6,
    size: 0.7,
    schooling: 0.4
  }),
  "vent-shrimp": Object.freeze({
    id: "vent-shrimp",
    label: "Vent shrimp",
    realm: "fiction",
    bodyColor: [206, 150, 120],
    accentColor: [255, 214, 150],
    glow: 0.25,
    size: 0.22,
    schooling: 0.8
  })
});

export const DEFAULT_SCHOOL_PARAMS = Object.freeze({
  neighborRadius: 4,
  separationRadius: 1.2,
  separationWeight: 1.4,
  alignmentWeight: 0.8,
  cohesionWeight: 0.6,
  avoidRadius: 8,
  avoidWeight: 3.2,
  boundaryMargin: 2,
  boundaryWeight: 2,
  currentWeight: 0.35,
  maxSpeed: 2.6,
  minSpeed: 0.5,
  maxForce: 4,
  maxStepSeconds: 0.1,
  bounds: Object.freeze({ min: Object.freeze([-20, -6, -20]), max: Object.freeze([20, 6, 20]) })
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

function vec(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

function sanitizeVec3(value, fallback = vec()) {
  if (Array.isArray(value) && value.length === 3) {
    return vec(numberOr(value[0], fallback.x), numberOr(value[1], fallback.y), numberOr(value[2], fallback.z));
  }
  if (isPlainObject(value)) {
    return vec(numberOr(value.x, fallback.x), numberOr(value.y, fallback.y), numberOr(value.z, fallback.z));
  }
  return { ...fallback };
}

function length(v) {
  return Math.hypot(v.x, v.y, v.z);
}

function resolveBounds(value, fallback) {
  const source = isPlainObject(value) ? value : {};
  const min = sanitizeVec3(source.min, { x: fallback.min[0], y: fallback.min[1], z: fallback.min[2] });
  const max = sanitizeVec3(source.max, { x: fallback.max[0], y: fallback.max[1], z: fallback.max[2] });
  const resolvedMin = { x: Math.min(min.x, max.x), y: Math.min(min.y, max.y), z: Math.min(min.z, max.z) };
  const resolvedMax = { x: Math.max(min.x, max.x), y: Math.max(min.y, max.y), z: Math.max(min.z, max.z) };
  const span = { x: resolvedMax.x - resolvedMin.x, y: resolvedMax.y - resolvedMin.y, z: resolvedMax.z - resolvedMin.z };
  if (span.x < 2) { resolvedMin.x -= 1; resolvedMax.x += 1; }
  if (span.y < 2) { resolvedMin.y -= 1; resolvedMax.y += 1; }
  if (span.z < 2) { resolvedMin.z -= 1; resolvedMax.z += 1; }
  return { min: resolvedMin, max: resolvedMax };
}

function resolveParams(params, bounds) {
  const source = isPlainObject(params) ? params : {};
  const resolved = {};
  for (const [key, fallback] of Object.entries(DEFAULT_SCHOOL_PARAMS)) {
    if (key === "bounds") continue;
    resolved[key] = isFiniteNumber(source[key]) && source[key] >= 0 ? source[key] : fallback;
  }
  resolved.maxSpeed = Math.max(0.1, resolved.maxSpeed);
  resolved.minSpeed = clamp(resolved.minSpeed, 0, resolved.maxSpeed);
  resolved.maxForce = Math.max(0.01, resolved.maxForce);
  resolved.bounds = bounds;
  return resolved;
}

export function isSpeciesId(value) {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(SPECIES_PALETTES, value);
}

export function getSpeciesPalette(speciesId) {
  const palette = SPECIES_PALETTES[isSpeciesId(speciesId) ? speciesId : "reef-silver"];
  return { ...palette, bodyColor: [...palette.bodyColor], accentColor: [...palette.accentColor] };
}

export function createFishSchool(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  const bounds = resolveBounds(input.bounds, DEFAULT_SCHOOL_PARAMS.bounds);
  const params = resolveParams(input.params, bounds);
  const rng = createRng(input.seed ?? 1);
  const species = isSpeciesId(input.species) ? input.species : "reef-silver";
  const palette = getSpeciesPalette(species);
  const count = clamp(Math.floor(numberOr(input.count, 24)), 1, MAX_FISH_PER_SCHOOL);
  const fish = [];
  for (let index = 0; index < count; index += 1) {
    const yaw = rng.range(0, Math.PI * 2);
    const pitch = rng.range(-0.35, 0.35);
    const speed = rng.range(params.minSpeed, params.maxSpeed * 0.6);
    fish.push({
      id: `${species}-${index}`,
      species,
      position: {
        x: rng.range(bounds.min.x + 0.5, bounds.max.x - 0.5),
        y: rng.range(bounds.min.y + 0.5, bounds.max.y - 0.5),
        z: rng.range(bounds.min.z + 0.5, bounds.max.z - 0.5)
      },
      velocity: {
        x: Math.sin(yaw) * Math.cos(pitch) * speed,
        y: Math.sin(pitch) * speed,
        z: -Math.cos(yaw) * Math.cos(pitch) * speed
      }
    });
  }
  return {
    version: FISH_SCHOOLING_VERSION,
    seed: rng.seed,
    species,
    palette,
    count,
    bounds,
    params,
    tick: 0,
    fish
  };
}

function normalizeSchool(school) {
  if (!isPlainObject(school) || school.version !== FISH_SCHOOLING_VERSION) return createFishSchool();
  const bounds = resolveBounds(school.bounds, DEFAULT_SCHOOL_PARAMS.bounds);
  const params = resolveParams(school.params, bounds);
  const fish = Array.isArray(school.fish)
    ? school.fish
        .filter(f => isPlainObject(f) && typeof f.id === "string")
        .map(f => {
          const position = sanitizeVec3(f.position);
          const velocity = sanitizeVec3(f.velocity);
          const inside = {
            x: clamp(position.x, bounds.min.x, bounds.max.x),
            y: clamp(position.y, bounds.min.y, bounds.max.y),
            z: clamp(position.z, bounds.min.z, bounds.max.z)
          };
          const speed = length(velocity);
          const safeVelocity = speed > 1e-9 && Number.isFinite(speed) ? velocity : vec(0, 0, -params.minSpeed);
          return { id: f.id, species: isSpeciesId(f.species) ? f.species : school.species, position: inside, velocity: safeVelocity };
        })
    : [];
  return {
    version: FISH_SCHOOLING_VERSION,
    seed: numberOr(school.seed, 1),
    species: isSpeciesId(school.species) ? school.species : "reef-silver",
    palette: getSpeciesPalette(school.species),
    count: fish.length,
    bounds,
    params,
    tick: Math.max(0, Math.floor(numberOr(school.tick, 0))),
    fish
  };
}

function steerAway(force, from, threat, radius, weight) {
  const dx = from.x - threat.x;
  const dy = from.y - threat.y;
  const dz = from.z - threat.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!(dist > 1e-9) || dist > radius) return;
  const strength = ((radius - dist) / radius) * weight;
  force.x += (dx / dist) * strength;
  force.y += (dy / dist) * strength;
  force.z += (dz / dist) * strength;
}

/**
 * Advance the school one tick. `environment` may carry `predator`,
 * `submarine`, and `current` vectors. Returns a fresh school; input untouched.
 */
export function stepFishSchool(school, environment = {}, dt = 0, paramsOverride = null) {
  const current = normalizeSchool(school);
  const params = resolveParams(paramsOverride ?? current.params, current.bounds);
  const delta = isFiniteNumber(dt) ? clamp(dt, 0, params.maxStepSeconds) : 0;
  if (delta === 0) return { ...current, params };
  const env = isPlainObject(environment) ? environment : {};
  const threats = [];
  if (isPlainObject(env.predator) || Array.isArray(env.predator)) threats.push(sanitizeVec3(env.predator));
  if (isPlainObject(env.submarine) || Array.isArray(env.submarine)) threats.push(sanitizeVec3(env.submarine));
  const currentVector = sanitizeVec3(env.current);

  const nextFish = current.fish.map((fish, index) => {
    const force = vec();
    const separation = vec();
    const alignment = vec();
    const cohesion = vec();
    let neighbors = 0;
    for (let other = 0; other < current.fish.length; other += 1) {
      if (other === index) continue;
      const mate = current.fish[other];
      const dx = mate.position.x - fish.position.x;
      const dy = mate.position.y - fish.position.y;
      const dz = mate.position.z - fish.position.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > params.neighborRadius * params.neighborRadius || distSq < 1e-12) continue;
      const dist = Math.sqrt(distSq);
      neighbors += 1;
      alignment.x += mate.velocity.x;
      alignment.y += mate.velocity.y;
      alignment.z += mate.velocity.z;
      cohesion.x += dx;
      cohesion.y += dy;
      cohesion.z += dz;
      if (dist < params.separationRadius) {
        const push = (params.separationRadius - dist) / params.separationRadius;
        separation.x -= (dx / dist) * push;
        separation.y -= (dy / dist) * push;
        separation.z -= (dz / dist) * push;
      }
    }
    if (neighbors > 0) {
      alignment.x /= neighbors;
      alignment.y /= neighbors;
      alignment.z /= neighbors;
      cohesion.x /= neighbors;
      cohesion.y /= neighbors;
      cohesion.z /= neighbors;
    }
    force.x += separation.x * params.separationWeight + alignment.x * params.alignmentWeight + cohesion.x * params.cohesionWeight;
    force.y += separation.y * params.separationWeight + alignment.y * params.alignmentWeight + cohesion.y * params.cohesionWeight;
    force.z += separation.z * params.separationWeight + alignment.z * params.alignmentWeight + cohesion.z * params.cohesionWeight;

    for (const threat of threats) steerAway(force, fish.position, threat, params.avoidRadius, params.avoidWeight);

    const margin = params.boundaryMargin;
    for (const axis of ["x", "y", "z"]) {
      if (fish.position[axis] < current.bounds.min[axis] + margin) {
        force[axis] += ((current.bounds.min[axis] + margin - fish.position[axis]) / margin) * params.boundaryWeight;
      } else if (fish.position[axis] > current.bounds.max[axis] - margin) {
        force[axis] -= ((fish.position[axis] - (current.bounds.max[axis] - margin)) / margin) * params.boundaryWeight;
      }
    }
    force.x += currentVector.x * params.currentWeight;
    force.y += currentVector.y * params.currentWeight;
    force.z += currentVector.z * params.currentWeight;

    const forceLength = length(force);
    if (forceLength > params.maxForce) {
      const scale = params.maxForce / forceLength;
      force.x *= scale;
      force.y *= scale;
      force.z *= scale;
    }

    let vx = fish.velocity.x + force.x * delta;
    let vy = fish.velocity.y + force.y * delta;
    let vz = fish.velocity.z + force.z * delta;
    let speed = Math.hypot(vx, vy, vz);
    if (!Number.isFinite(speed)) {
      vx = 0;
      vy = 0;
      vz = -params.minSpeed;
      speed = params.minSpeed;
    } else if (speed > params.maxSpeed) {
      const scale = params.maxSpeed / speed;
      vx *= scale;
      vy *= scale;
      vz *= scale;
      speed = params.maxSpeed;
    } else if (speed < params.minSpeed) {
      if (speed < 1e-9) {
        vx = 0;
        vy = 0;
        vz = -1;
        speed = 1;
      }
      const scale = params.minSpeed / speed;
      vx *= scale;
      vy *= scale;
      vz *= scale;
    }
    const position = {
      x: clamp(fish.position.x + vx * delta, current.bounds.min.x + 0.05, current.bounds.max.x - 0.05),
      y: clamp(fish.position.y + vy * delta, current.bounds.min.y + 0.05, current.bounds.max.y - 0.05),
      z: clamp(fish.position.z + vz * delta, current.bounds.min.z + 0.05, current.bounds.max.z - 0.05)
    };
    return { id: fish.id, species: fish.species, position, velocity: vec(vx, vy, vz) };
  });

  return { ...current, params, tick: current.tick + 1, fish: nextFish };
}

export function getSchoolCentroid(school) {
  const current = normalizeSchool(school);
  if (current.fish.length === 0) return vec();
  const total = current.fish.reduce(
    (sum, fish) => ({ x: sum.x + fish.position.x, y: sum.y + fish.position.y, z: sum.z + fish.position.z }),
    vec()
  );
  return { x: total.x / current.fish.length, y: total.y / current.fish.length, z: total.z / current.fish.length };
}

export function describeFishSchool(school) {
  const current = normalizeSchool(school);
  const centroid = getSchoolCentroid(current);
  return `${current.palette.label} school of ${current.count} at (${centroid.x.toFixed(1)}, ${centroid.y.toFixed(1)}, ${centroid.z.toFixed(1)}) · tick ${current.tick}.`;
}
