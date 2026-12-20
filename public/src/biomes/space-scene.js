// Space scene assembly: seeded starfield, orbital stations/beacons, warp
// corridors, and space world hydration. Pure and platform-neutral.

import { createRng, normalizeSeed } from "./rng.js";
import { createOrbit } from "./orbital-mechanics.js";
import {
  FICTION_ONLY_STYLES,
  PLANET_STYLES,
  generatePlanetSurface,
  snapshotPlanetSurface
} from "./planet-surface-generator.js";

export const SPACE_SCENE_VERSION = 1;
export const SPACE_WORLD_VERSION = 1;
export const SPECTRAL_CLASSES = Object.freeze([
  Object.freeze({ id: "O", color: Object.freeze([155, 176, 255]), weight: 1, temperatureK: 30000 }),
  Object.freeze({ id: "B", color: Object.freeze([170, 191, 255]), weight: 2, temperatureK: 15000 }),
  Object.freeze({ id: "A", color: Object.freeze([202, 215, 255]), weight: 4, temperatureK: 9000 }),
  Object.freeze({ id: "F", color: Object.freeze([245, 244, 255]), weight: 6, temperatureK: 7000 }),
  Object.freeze({ id: "G", color: Object.freeze([255, 244, 232]), weight: 10, temperatureK: 5700 }),
  Object.freeze({ id: "K", color: Object.freeze([255, 214, 168]), weight: 12, temperatureK: 4500 }),
  Object.freeze({ id: "M", color: Object.freeze([255, 180, 140]), weight: 16, temperatureK: 3200 })
]);

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORLD_ID_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9.-]+)+$/;
const TARGET_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9.-]+)*$/;
const FORBIDDEN_KEYS = new Set([
  "email", "phone", "address", "wallet", "privatekey", "mnemonic",
  "seedphrase", "password", "creditcard", "iban", "ssn", "biometric"
]);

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

function sanitizeId(value, fallback) {
  if (typeof value === "string") {
    const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    if (slug.length > 0 && slug.length <= 48 && ID_PATTERN.test(slug)) return slug;
  }
  return fallback;
}

function triple(value, fallback = [0, 0, 0]) {
  if (!Array.isArray(value) || value.length !== 3) return [...fallback];
  return value.map((item, index) => numberOr(item, fallback[index]));
}

function scanForbidden(value, path, errors) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => scanForbidden(entry, `${path}[${index}]`, errors));
    return;
  }
  if (!isPlainObject(value)) {
    if (typeof value === "string" && /https?:\/\//i.test(value)) errors.push(`${path}: external URL is not allowed`);
    if (typeof value === "string" && (value.startsWith("/") || value.includes("\\"))) errors.push(`${path}: paths must be strictly relative`);
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase())) errors.push(`${path}.${key}: private or crypto data is not allowed`);
    scanForbidden(entry, `${path}.${key}`, errors);
  }
}

/** Seeded starfield with weighted spectral classes and magnitude spread. */
export function generateStarfield(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  const seed = normalizeSeed(input.seed ?? 1);
  const rng = createRng(seed);
  const count = clamp(Math.floor(numberOr(input.count, 600)), 1, 4000);
  const radius = clamp(numberOr(input.radius, 2000), 100, 100000);
  const minMagnitude = clamp(numberOr(input.minMagnitude, 0.2), -2, 8);
  const maxMagnitude = Math.max(minMagnitude, clamp(numberOr(input.maxMagnitude, 6), -2, 8));
  const totalWeight = SPECTRAL_CLASSES.reduce((sum, entry) => sum + entry.weight, 0);
  const distribution = Object.fromEntries(SPECTRAL_CLASSES.map(entry => [entry.id, 0]));
  const stars = [];
  for (let index = 0; index < count; index += 1) {
    const u = rng.range(-1, 1);
    const theta = rng.range(0, Math.PI * 2);
    const planar = Math.sqrt(Math.max(0, 1 - u * u));
    let roll = rng.range(0, totalWeight);
    let spectral = SPECTRAL_CLASSES[SPECTRAL_CLASSES.length - 1];
    for (const entry of SPECTRAL_CLASSES) {
      roll -= entry.weight;
      if (roll <= 0) {
        spectral = entry;
        break;
      }
    }
    distribution[spectral.id] += 1;
    const magnitude = rng.range(minMagnitude, maxMagnitude);
    const span = maxMagnitude - minMagnitude;
    const brightness = span > 0 ? 1 - (magnitude - minMagnitude) / span : 1;
    const jitter = rng.range(-8, 8);
    stars.push({
      id: `star-${index}`,
      direction: [planar * Math.cos(theta), u, planar * Math.sin(theta)],
      magnitude,
      spectralClass: spectral.id,
      color: spectral.color.map(channel => clamp(Math.round(channel + jitter), 0, 255)),
      size: 1.2 + brightness * 3.4,
      brightness
    });
  }
  return { version: SPACE_SCENE_VERSION, seed, count, radius, stars, spectralDistribution: distribution };
}

/** Station/beacon descriptors on circular scaled orbits. */
export function generateOrbitalStations(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  const seed = normalizeSeed(input.seed ?? 1);
  const realm = input.realm === "fiction" ? "fiction" : "real-world";
  const list = Array.isArray(input.stations) ? input.stations : [];
  return {
    version: SPACE_SCENE_VERSION,
    seed,
    realm,
    stations: list.filter(isPlainObject).slice(0, 32).map((station, index) => ({
      id: sanitizeId(station.id, `station-${index}`),
      kind: station.kind === "beacon" ? "beacon" : "station",
      realm: station.realm === "fiction" || station.realm === "real-world" ? station.realm : realm,
      orbitRadius: clamp(numberOr(station.orbitRadius, 500), 50, 100000),
      periodSeconds: Math.max(10, numberOr(station.periodSeconds, 3600)),
      phaseAtEpoch: numberOr(station.phaseAtEpoch, 0),
      inclination: clamp(numberOr(station.inclination, 0), -1.2, 1.2),
      color: Array.isArray(station.color)
        ? station.color.slice(0, 3).map(channel => clamp(Math.round(numberOr(channel, 255)), 0, 255))
        : [220, 235, 255]
    }))
  };
}

/** Analytic station position at time t (deterministic circular orbit). */
export function getStationPosition(station, t) {
  const source = isPlainObject(station) ? station : {};
  const radius = Math.max(0, numberOr(source.orbitRadius, 500));
  const period = Math.max(10, numberOr(source.periodSeconds, 3600));
  const inclination = clamp(numberOr(source.inclination, 0), -1.2, 1.2);
  const angle = numberOr(source.phaseAtEpoch, 0) + (Math.PI * 2 * numberOr(t, 0)) / period;
  return {
    x: radius * Math.cos(angle),
    y: radius * Math.sin(inclination) * Math.sin(angle),
    z: -radius * Math.sin(angle)
  };
}

/**
 * Warp corridor descriptor for clean portal jumps. It is deliberately a
 * short local visual tunnel (not 10,000 km of real geometry) and always
 * rebases to the ship origin.
 */
export function createWarpCorridor(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  const fromWorldId = typeof input.fromWorldId === "string" && TARGET_PATTERN.test(input.fromWorldId) ? input.fromWorldId : "unknown-origin";
  const toWorldId = typeof input.toWorldId === "string" && TARGET_PATTERN.test(input.toWorldId) ? input.toWorldId : "unknown-destination";
  const seed = normalizeSeed(input.seed ?? 1);
  const rng = createRng(seed);
  const durationSeconds = clamp(numberOr(input.durationSeconds, 6), 0.5, 120);
  const segments = Array.from({ length: 9 }, (_, index) => {
    const t = index / 8;
    return {
      t,
      offset: [rng.range(-8, 8), rng.range(-3, 3), rng.range(-60, -8)],
      twist: rng.range(-0.6, 0.6),
      color: [
        clamp(Math.round(120 + rng.range(0, 100)), 0, 255),
        clamp(Math.round(180 + rng.range(0, 70)), 0, 255),
        clamp(Math.round(220 + rng.range(0, 35)), 0, 255)
      ]
    };
  });
  return {
    version: SPACE_SCENE_VERSION,
    id: sanitizeId(input.id, `warp-${fromWorldId}-${toWorldId}`),
    fromWorldId,
    toWorldId,
    seed,
    durationSeconds,
    renderScale: "local-only",
    originRebase: true,
    visualLength: 80,
    segments
  };
}

function checkPosition(value, dimensions, label, errors) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(isFiniteNumber)) {
    errors.push(`${label}: position must be a finite triple`);
    return false;
  }
  if (Math.hypot(value[0], value[2]) > dimensions.radius) errors.push(`${label}: outside the radial bound`);
  if (Math.abs(value[1]) > dimensions.verticalRange) errors.push(`${label}: outside the vertical bound`);
  return true;
}

/** Space-world schema, realm separation, bounds, uniqueness, and privacy. */
export function validateSpaceWorld(world) {
  const errors = [];
  if (!isPlainObject(world)) return { ok: false, errors: ["world: not an object"] };
  if (world.version !== SPACE_WORLD_VERSION) errors.push("world.version: must be 1");
  if (typeof world.id !== "string" || !ID_PATTERN.test(world.id)) errors.push("world.id: invalid");
  if (typeof world.worldId !== "string" || !WORLD_ID_PATTERN.test(world.worldId)) errors.push("world.worldId: invalid");
  if (!["real-world", "fiction"].includes(world.realm)) errors.push("world.realm: must be real-world or fiction");
  if (typeof world.worldId === "string" && typeof world.realm === "string" && !world.worldId.startsWith(`${world.realm}:`)) {
    errors.push("world.worldId: prefix must match the realm");
  }
  if (world.environment !== "space") errors.push("world.environment: must be space");
  if (typeof world.safeZone !== "boolean") errors.push("world.safeZone: boolean flag required");
  if (typeof world.name !== "string" || world.name.length === 0) errors.push("world.name: required");

  const dimensions = isPlainObject(world.dimensions) ? world.dimensions : {};
  const radius = numberOr(dimensions.radius, 0);
  const verticalRange = numberOr(dimensions.verticalRange, 0);
  if (radius < 1000 || radius > 1000000) errors.push("world.dimensions.radius: 1000..1000000");
  if (verticalRange < 100 || verticalRange > 100000) errors.push("world.dimensions.verticalRange: 100..100000");
  const dims = { radius, verticalRange };

  const spawn = isPlainObject(world.spawn) ? world.spawn : {};
  checkPosition(spawn.position, dims, "world.spawn", errors);

  const starfield = isPlainObject(world.starfield) ? world.starfield : {};
  if (!Number.isInteger(starfield.seed)) errors.push("world.starfield.seed: integer required");
  if (!Number.isInteger(starfield.count) || starfield.count < 1 || starfield.count > 4000) errors.push("world.starfield.count: 1..4000");
  if (!(numberOr(starfield.radius, 0) >= 100) || numberOr(starfield.radius, 0) > radius * 2) errors.push("world.starfield.radius: out of range");

  const gravity = isPlainObject(world.gravity) ? world.gravity : null;
  if (gravity && !(numberOr(gravity.surfaceAcceleration, -1) >= 0 && numberOr(gravity.surfaceAcceleration, 0) <= 100)) {
    errors.push("world.gravity.surfaceAcceleration: 0..100");
  }

  const seen = new Map();
  const register = (value, label) => {
    if (typeof value !== "string") return;
    if (seen.has(value)) errors.push(`${label}: duplicate id "${value}" (also ${seen.get(value)})`);
    else seen.set(value, label);
  };

  const bodies = Array.isArray(world.orbitalBodies) ? world.orbitalBodies : [];
  if (bodies.length === 0) errors.push("world.orbitalBodies: at least one body is required");
  bodies.forEach((body, index) => {
    if (!isPlainObject(body)) return errors.push(`world.orbitalBodies[${index}]: not an object`);
    if (typeof body.id !== "string" || !ID_PATTERN.test(body.id)) errors.push(`world.orbitalBodies[${index}].id: invalid`);
    if (!(numberOr(body.mu, 0) > 0)) errors.push(`world.orbitalBodies[${index}].mu: must be positive`);
    if (!(numberOr(body.radius, 0) > 0)) errors.push(`world.orbitalBodies[${index}].radius: must be positive`);
    const orbit = isPlainObject(body.orbit) ? body.orbit : {};
    if (!(numberOr(orbit.semiMajorAxis, -1) >= 0)) errors.push(`world.orbitalBodies[${index}].orbit.semiMajorAxis: must be >= 0`);
    if (!(numberOr(orbit.eccentricity, -1) >= 0 && numberOr(orbit.eccentricity, 2) <= 0.9)) errors.push(`world.orbitalBodies[${index}].orbit.eccentricity: 0..0.9`);
    if (!(numberOr(orbit.periodSeconds, 0) > 0)) errors.push(`world.orbitalBodies[${index}].orbit.periodSeconds: must be positive`);
  });

  const stations = Array.isArray(world.stations) ? world.stations : [];
  stations.forEach((station, index) => {
    if (!isPlainObject(station)) return errors.push(`world.stations[${index}]: not an object`);
    if (typeof station.id !== "string" || !ID_PATTERN.test(station.id)) errors.push(`world.stations[${index}].id: invalid`);
    register(station.id, `stations[${index}]`);
    if (station.realm !== undefined && station.realm !== world.realm) errors.push(`world.stations[${index}].realm: must match the world realm`);
    if (!(numberOr(station.orbitRadius, 0) > 0) || numberOr(station.orbitRadius, 0) > radius) errors.push(`world.stations[${index}].orbitRadius: must be within the world radius`);
    if (!(numberOr(station.periodSeconds, 0) > 0)) errors.push(`world.stations[${index}].periodSeconds: must be positive`);
  });

  const corridors = Array.isArray(world.warpCorridors) ? world.warpCorridors : [];
  if (corridors.length === 0) errors.push("world.warpCorridors: at least one corridor is required");
  corridors.forEach((corridor, index) => {
    if (!isPlainObject(corridor)) return errors.push(`world.warpCorridors[${index}]: not an object`);
    if (typeof corridor.id !== "string" || !ID_PATTERN.test(corridor.id)) errors.push(`world.warpCorridors[${index}].id: invalid`);
    register(corridor.id, `warpCorridors[${index}]`);
    if (typeof corridor.fromWorldId !== "string" || !TARGET_PATTERN.test(corridor.fromWorldId)) errors.push(`world.warpCorridors[${index}].fromWorldId: invalid`);
    if (typeof corridor.toWorldId !== "string" || !TARGET_PATTERN.test(corridor.toWorldId)) errors.push(`world.warpCorridors[${index}].toWorldId: invalid`);
    if (corridor.fromWorldId === corridor.toWorldId) errors.push(`world.warpCorridors[${index}]: self-corridor`);
  });

  const portals = Array.isArray(world.portals) ? world.portals : [];
  if (portals.length === 0) errors.push("world.portals: at least one portal is required");
  portals.forEach((portal, index) => {
    if (!isPlainObject(portal)) return errors.push(`world.portals[${index}]: not an object`);
    if (typeof portal.id !== "string" || !ID_PATTERN.test(portal.id)) errors.push(`world.portals[${index}].id: invalid`);
    register(portal.id, `portals[${index}]`);
    checkPosition(portal.position, dims, `world.portals[${index}]`, errors);
    if (typeof portal.targetWorldId !== "string" || !TARGET_PATTERN.test(portal.targetWorldId)) errors.push(`world.portals[${index}].targetWorldId: invalid`);
  });

  const surface = isPlainObject(world.surface) ? world.surface : null;
  const padFootprints = [];
  if (surface) {
    if (!PLANET_STYLES.includes(surface.style)) errors.push("world.surface.style: unknown");
    if (FICTION_ONLY_STYLES.includes(surface.style) && world.realm !== "fiction") errors.push("world.surface.style: fiction-only style in a real-world world");
    if (!Number.isInteger(surface.seed)) errors.push("world.surface.seed: integer required");
    if (!(numberOr(surface.size, 0) >= 40) || numberOr(surface.size, 0) > 4000) errors.push("world.surface.size: 40..4000");
    const pads = Array.isArray(surface.landingPads) ? surface.landingPads : [];
    pads.forEach((pad, index) => {
      if (!isPlainObject(pad)) return errors.push(`world.surface.landingPads[${index}]: not an object`);
      if (typeof pad.id !== "string" || !ID_PATTERN.test(pad.id)) errors.push(`world.surface.landingPads[${index}].id: invalid`);
      register(pad.id, `surface.landingPads[${index}]`);
      const x = numberOr(pad.position?.[0], NaN);
      const z = numberOr(pad.position?.[1], NaN);
      const padRadius = numberOr(pad.radius, 0);
      if (!isFiniteNumber(x) || !isFiniteNumber(z) || padRadius <= 0) errors.push(`world.surface.landingPads[${index}]: invalid position/radius`);
      else padFootprints.push({ id: pad.id, x, z, radius: padRadius });
    });
    for (let i = 0; i < padFootprints.length; i += 1) {
      for (let j = i + 1; j < padFootprints.length; j += 1) {
        const a = padFootprints[i];
        const b = padFootprints[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) < a.radius + b.radius) errors.push(`world.surface.landingPads: ${a.id} overlaps ${b.id}`);
      }
    }
  }

  scanForbidden(world, "world", errors);
  return { ok: errors.length === 0, errors };
}

/** Hydrate a validated space world into stars, stations, corridors, and surface. */
export function buildSpaceZone(world) {
  const validation = validateSpaceWorld(world);
  if (!validation.ok) return { ok: false, errors: validation.errors, zone: null };
  const starfield = generateStarfield(world.starfield);
  const stationField = generateOrbitalStations({
    seed: world.starfield.seed,
    realm: world.realm,
    stations: world.stations ?? []
  });
  const warpCorridors = (world.warpCorridors ?? []).map(createWarpCorridor);
  const surface = isPlainObject(world.surface)
    ? generatePlanetSurface({ ...world.surface, realm: world.realm })
    : null;
  const orbitalBodies = (world.orbitalBodies ?? []).map(body => ({
    ...body,
    orbit: createOrbit({ ...(body.orbit ?? {}), id: `${body.id}-orbit`, parentId: body.parentId ?? null })
  }));
  return {
    ok: true,
    errors: [],
    zone: {
      version: SPACE_SCENE_VERSION,
      id: world.id,
      worldId: world.worldId,
      realm: world.realm,
      safeZone: world.safeZone,
      dimensions: { ...world.dimensions },
      gravity: isPlainObject(world.gravity) ? { ...world.gravity } : null,
      spawn: { position: [...world.spawn.position], yaw: numberOr(world.spawn.yaw, 0) },
      starfield,
      stations: stationField,
      warpCorridors,
      orbitalBodies,
      surface,
      portals: (world.portals ?? []).map(portal => ({ ...portal, position: [...portal.position] }))
    }
  };
}

/** JSON-safe space-zone snapshot (surface samplers summarized). */
export function snapshotSpaceZone(zone) {
  if (!isPlainObject(zone)) return null;
  return {
    version: zone.version,
    id: zone.id,
    worldId: zone.worldId,
    realm: zone.realm,
    safeZone: zone.safeZone,
    dimensions: zone.dimensions,
    gravity: zone.gravity,
    spawn: zone.spawn,
    starfield: zone.starfield,
    stations: zone.stations,
    warpCorridors: zone.warpCorridors,
    orbitalBodies: zone.orbitalBodies.map(body => ({ ...body, orbit: { ...body.orbit } })),
    surface: snapshotPlanetSurface(zone.surface),
    portals: zone.portals
  };
}

export function describeSpaceZone(zone) {
  if (!isPlainObject(zone)) return "No space zone.";
  return `${zone.id} (${zone.realm}) · ${zone.starfield?.count ?? 0} stars · ${zone.stations?.stations?.length ?? 0} stations · ${zone.warpCorridors?.length ?? 0} corridors.`;
}
