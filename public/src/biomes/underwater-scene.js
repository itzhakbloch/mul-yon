// Underwater biome assembly: seafloor heightfield, flora, bubble plumes,
// depth lighting, and a deterministic zone builder for world JSON specs.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.

import { createRng, fbm2D, normalizeSeed, valueNoise2D } from "./rng.js";
import { createFishSchool, isSpeciesId } from "./fish-schooling.js";
import { generateShipwreck, SHIPWRECK_STYLES } from "./shipwreck-generator.js";

export const UNDERWATER_SCENE_VERSION = 1;
export const UNDERWATER_ZONES = Object.freeze(["sunlit", "twilight", "midnight", "abyssal"]);
export const FLORA_KINDS = Object.freeze(["kelp", "coral-fan", "coral-brain", "sea-grass", "glow-weed", "vent-tube"]);

export const UNDERWATER_LIGHTING_STOPS = Object.freeze([
  Object.freeze({ depth: 0, zone: "sunlit", lightLevel: 1, waterColor: Object.freeze([86, 196, 204]), fogDensity: 0.004, causticsIntensity: 1 }),
  Object.freeze({ depth: 15, zone: "twilight", lightLevel: 0.65, waterColor: Object.freeze([38, 132, 150]), fogDensity: 0.012, causticsIntensity: 0.7 }),
  Object.freeze({ depth: 40, zone: "midnight", lightLevel: 0.3, waterColor: Object.freeze([18, 64, 110]), fogDensity: 0.03, causticsIntensity: 0.25 }),
  Object.freeze({ depth: 90, zone: "abyssal", lightLevel: 0.08, waterColor: Object.freeze([6, 18, 52]), fogDensity: 0.06, causticsIntensity: 0 })
]);

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORLD_ID_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9.-]+)+$/;
const TARGET_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9.-]+)*$/;
const FORBIDDEN_KEYS = new Set([
  "email",
  "phone",
  "address",
  "wallet",
  "privatekey",
  "mnemonic",
  "seedphrase",
  "password",
  "creditcard",
  "iban",
  "ssn",
  "biometric"
]);

const FLORA_RADII = Object.freeze({
  kelp: 0.5,
  "coral-fan": 1.1,
  "coral-brain": 1.2,
  "sea-grass": 0.7,
  "glow-weed": 0.6,
  "vent-tube": 0.8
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

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sanitizeTriple(value, fallback = [0, 0, 0]) {
  if (!Array.isArray(value) || value.length !== 3) return [...fallback];
  return value.map((item, index) => numberOr(item, fallback[index]));
}

function sanitizePosition(value) {
  if (Array.isArray(value) && value.length === 2) {
    return [numberOr(value[0], 0), 0, numberOr(value[1], 0)];
  }
  return sanitizeTriple(value);
}

/** Depth-driven water color, fog, and caustics; monotonic by construction. */
export function getDepthLighting(depth) {
  const clamped = clamp(numberOr(depth, 0), 0, UNDERWATER_LIGHTING_STOPS.at(-1).depth);
  const stops = UNDERWATER_LIGHTING_STOPS;
  let index = 0;
  while (index < stops.length - 2 && clamped > stops[index + 1].depth) index += 1;
  const from = stops[index];
  const to = stops[index + 1];
  const span = Math.max(1e-9, to.depth - from.depth);
  const t = clamp((clamped - from.depth) / span, 0, 1);
  return {
    depth: clamped,
    zone: t < 0.5 ? from.zone : to.zone,
    lightLevel: lerp(from.lightLevel, to.lightLevel, t),
    waterColor: from.waterColor.map((channel, channelIndex) =>
      Math.round(lerp(channel, to.waterColor[channelIndex], t))
    ),
    fogDensity: lerp(from.fogDensity, to.fogDensity, t),
    causticsIntensity: lerp(from.causticsIntensity, to.causticsIntensity, t),
    absorptionPerMeter: lerp(0.02, 0.14, clamped / stops.at(-1).depth)
  };
}

export function createSeafloorHeightfield(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  const params = {
    seed: normalizeSeed(input.seed ?? 1),
    width: clamp(numberOr(input.width, 240), 20, 2000),
    depth: clamp(numberOr(input.depth, 240), 20, 2000),
    baseDepth: clamp(numberOr(input.baseDepth, 30), 2, 500),
    amplitude: clamp(numberOr(input.amplitude, 6), 0, 80),
    resolution: clamp(Math.floor(numberOr(input.resolution, 48)), 8, 256)
  };
  const frequency = 1 / Math.max(32, Math.min(params.width, params.depth) / 4);
  const heightAt = (x, z) => {
    const px = numberOr(x, 0);
    const pz = numberOr(z, 0);
    const rolling = fbm2D(params.seed, px * frequency, pz * frequency, { octaves: 4 });
    const ridge = Math.abs(valueNoise2D(params.seed + 913, px * frequency * 0.5, pz * frequency * 0.5) - 0.5) * 2;
    const shaped = (rolling - 0.5) * 1.6 + (ridge - 0.5) * 0.4;
    return Math.min(-0.5, -params.baseDepth + shaped * params.amplitude);
  };
  return {
    version: UNDERWATER_SCENE_VERSION,
    seed: params.seed,
    params,
    minHeight: -params.baseDepth - params.amplitude,
    maxHeight: Math.min(-0.5, -params.baseDepth + params.amplitude),
    heightAt
  };
}

/** Deterministic swaying kelp/coral descriptors, grounded on the heightfield. */
export function createFloraField(spec = {}, heightAt = () => -30) {
  const input = isPlainObject(spec) ? spec : {};
  const rng = createRng(input.seed ?? 1);
  const area = isPlainObject(input.area) ? input.area : {};
  const width = clamp(numberOr(area.width, 200), 2, 2000);
  const depth = clamp(numberOr(area.depth, 200), 2, 2000);
  const center = Array.isArray(area.center) ? [numberOr(area.center[0], 0), numberOr(area.center[1], 0)] : [0, 0];
  const count = clamp(Math.floor(numberOr(input.count, 40)), 0, 500);
  const minSpacing = clamp(numberOr(input.minSpacing, 3), 0.2, 50);
  const kinds = Array.isArray(input.kinds)
    ? [...new Set(input.kinds.filter(kind => FLORA_KINDS.includes(kind)))]
    : [];
  const allowedKinds = kinds.length > 0 ? kinds : ["kelp"];
  const exclude = (Array.isArray(input.exclude) ? input.exclude : [])
    .filter(entry => isPlainObject(entry) && Array.isArray(entry.position))
    .map(entry => ({
      x: numberOr(entry.position[0], 0),
      z: numberOr(entry.position[entry.position.length - 1], 0),
      radius: Math.max(0, numberOr(entry.radius, 0))
    }));
  const placed = [];
  const attempts = Math.max(count * 60, 120);
  for (let attempt = 0; attempt < attempts && placed.length < count; attempt += 1) {
    const kind = rng.pick(allowedKinds);
    const x = center[0] + rng.range(-width / 2, width / 2);
    const z = center[1] + rng.range(-depth / 2, depth / 2);
    const radius = FLORA_RADII[kind] * rng.range(0.8, 1.25);
    if (exclude.some(zone => Math.hypot(x - zone.x, z - zone.z) < zone.radius + radius)) continue;
    if (placed.some(other => Math.hypot(x - other.x, z - other.z) < Math.max(minSpacing, radius + other.radius))) continue;
    const swayPhase = rng.range(0, Math.PI * 2);
    const swayFrequency = rng.range(0.35, 1.1);
    placed.push({
      id: `flora-${kind}-${placed.length}`,
      kind,
      position: [x, heightAt(x, z), z],
      height: rng.range(0.8, kind === "kelp" ? 6.5 : 2.4),
      radius,
      swayPhase,
      swayFrequency,
      shader: {
        phase: swayPhase,
        amplitude: rng.range(0.04, 0.16),
        speed: swayFrequency,
        uniform: "u_floraSway"
      },
      glow: kind === "glow-weed" ? rng.range(0.4, 0.9) : 0
    });
  }
  return {
    version: UNDERWATER_SCENE_VERSION,
    seed: normalizeSeed(input.seed ?? 1),
    kinds: allowedKinds,
    count: placed.length,
    descriptors: placed
  };
}

export function createBubblePlumes(spec = {}, heightAt = () => -30) {
  const input = isPlainObject(spec) ? spec : {};
  const rng = createRng(input.seed ?? 1);
  const vents = Array.isArray(input.vents) ? input.vents.filter(isPlainObject) : [];
  const count = clamp(Math.floor(numberOr(input.count, vents.length || 4)), 0, 32);
  const area = isPlainObject(input.area) ? input.area : {};
  const width = clamp(numberOr(area.width, 200), 2, 2000);
  const depth = clamp(numberOr(area.depth, 200), 2, 2000);
  const center = Array.isArray(area.center) ? [numberOr(area.center[0], 0), numberOr(area.center[1], 0)] : [0, 0];
  const sources = vents.length > 0
    ? vents
    : Array.from({ length: count }, (_, index) => ({
        id: `vent-${index}`,
        position: [center[0] + rng.range(-width / 2, width / 2), center[1] + rng.range(-depth / 2, depth / 2)],
        rate: rng.range(4, 14),
        riseHeight: rng.range(4, 14)
      }));
  const plumes = sources.slice(0, count || sources.length).map((vent, index) => {
    const position = Array.isArray(vent.position) ? vent.position : [0, 0];
    const x = numberOr(position[0], 0);
    const z = numberOr(position[position.length - 1], 0);
    const ground = heightAt(x, z);
    return {
      id: typeof vent.id === "string" && ID_PATTERN.test(vent.id) ? vent.id : `vent-${index}`,
      kind: "bubble-plume",
      position: [x, ground + 0.2, z],
      groundY: ground,
      rate: clamp(numberOr(vent.rate, 8), 0.1, 60),
      bubbleCount: Math.round(clamp(numberOr(vent.rate, 8) * 3, 4, 120)),
      riseHeight: clamp(numberOr(vent.riseHeight, 8), 1, 40),
      riseSpeed: clamp(numberOr(vent.riseSpeed, 1.4), 0.2, 6),
      spread: clamp(numberOr(vent.spread, 0.5), 0.05, 3),
      size: [rng.range(0.06, 0.2), rng.range(0.2, 0.6)]
    };
  });
  return { version: UNDERWATER_SCENE_VERSION, seed: normalizeSeed(input.seed ?? 1), count: plumes.length, plumes };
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

function checkPosition(value, dimensions, label, errors, { allowSurface = true } = {}) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(isFiniteNumber)) {
    errors.push(`${label}: position must be a finite triple`);
    return false;
  }
  if (Math.abs(value[0]) > dimensions.width / 2 || Math.abs(value[2]) > dimensions.depth / 2) {
    errors.push(`${label}: position is outside the world bounds`);
  }
  const ceiling = allowSurface ? 0 : -0.5;
  if (value[1] > ceiling || value[1] < -dimensions.maxDepth - 2) {
    errors.push(`${label}: y must be under the water surface`);
  }
  return true;
}

function checkSafeId(value, pattern, label, errors) {
  if (typeof value !== "string" || value.length > 120 || !pattern.test(value)) {
    errors.push(`${label}: invalid id "${value}"`);
    return false;
  }
  return true;
}

/** Strict schema, uniqueness, realm, bounds, overlap, and privacy checks. */
export function validateUnderwaterWorld(world) {
  const errors = [];
  if (!isPlainObject(world)) return { ok: false, errors: ["world: not an object"] };
  if (world.version !== 1) errors.push("world.version: must be 1");
  checkSafeId(world.id, ID_PATTERN, "world.id", errors);
  checkSafeId(world.worldId, WORLD_ID_PATTERN, "world.worldId", errors);
  if (!["real-world", "fiction"].includes(world.realm)) errors.push("world.realm: must be real-world or fiction");
  if (typeof world.worldId === "string" && typeof world.realm === "string" && !world.worldId.startsWith(`${world.realm}:`)) {
    errors.push("world.worldId: prefix must match the realm");
  }
  if (world.environment !== "ocean") errors.push("world.environment: must be ocean");
  if (typeof world.safeZone !== "boolean") errors.push("world.safeZone: boolean flag required");
  if (typeof world.name !== "string" || world.name.length === 0) errors.push("world.name: required");

  const dimensions = isPlainObject(world.dimensions) ? world.dimensions : {};
  const width = numberOr(dimensions.width, 0);
  const depth = numberOr(dimensions.depth, 0);
  const maxDepth = numberOr(dimensions.maxDepth, 0);
  if (width < 40 || width > 2000) errors.push("world.dimensions.width: 40..2000");
  if (depth < 40 || depth > 2000) errors.push("world.dimensions.depth: 40..2000");
  if (maxDepth < 5 || maxDepth > 500) errors.push("world.dimensions.maxDepth: 5..500");
  const dims = { width, depth, maxDepth };

  const seafloor = isPlainObject(world.seafloor) ? world.seafloor : {};
  if (!Number.isInteger(seafloor.seed)) errors.push("world.seafloor.seed: integer required");
  if (!(numberOr(seafloor.baseDepth, 0) > 0 && numberOr(seafloor.baseDepth, 0) <= maxDepth)) {
    errors.push("world.seafloor.baseDepth: must be within maxDepth");
  }
  if (!(numberOr(seafloor.amplitude, -1) >= 0) || numberOr(seafloor.amplitude, 0) > maxDepth) {
    errors.push("world.seafloor.amplitude: invalid");
  }

  const spawn = isPlainObject(world.spawn) ? world.spawn : {};
  checkPosition(spawn.position, dims, "world.spawn", errors);

  const seen = new Map();
  const register = (value, label) => {
    if (typeof value !== "string") return;
    if (seen.has(value)) errors.push(`${label}: duplicate id "${value}" (also ${seen.get(value)})`);
    else seen.set(value, label);
  };

  const dock = isPlainObject(world.submarineDock) ? world.submarineDock : null;
  if (!dock) errors.push("world.submarineDock: required");
  else {
    checkSafeId(dock.id, ID_PATTERN, "world.submarineDock.id", errors);
    register(dock.id, "submarineDock");
    checkPosition(dock.position, dims, "world.submarineDock", errors);
    if (!isPlainObject(dock.surfacePortal)) errors.push("world.submarineDock.surfacePortal: required");
    else checkSafeId(dock.surfacePortal.targetWorldId, TARGET_PATTERN, "world.submarineDock.surfacePortal.targetWorldId", errors);
  }

  const portals = Array.isArray(world.portals) ? world.portals : [];
  if (portals.length === 0) errors.push("world.portals: at least one portal is required");
  portals.forEach((portal, index) => {
    if (!isPlainObject(portal)) return errors.push(`world.portals[${index}]: not an object`);
    checkSafeId(portal.id, ID_PATTERN, `world.portals[${index}].id`, errors);
    register(portal.id, `portals[${index}]`);
    checkPosition(portal.position, dims, `world.portals[${index}]`, errors);
    checkSafeId(portal.targetWorldId, TARGET_PATTERN, `world.portals[${index}].targetWorldId`, errors);
  });

  const wrecks = Array.isArray(world.wrecks) ? world.wrecks : [];
  wrecks.forEach((wreck, index) => {
    if (!isPlainObject(wreck)) return errors.push(`world.wrecks[${index}]: not an object`);
    checkSafeId(wreck.id, ID_PATTERN, `world.wrecks[${index}].id`, errors);
    register(wreck.id, `wrecks[${index}]`);
    if (!Number.isInteger(wreck.seed)) errors.push(`world.wrecks[${index}].seed: integer required`);
    if (!SHIPWRECK_STYLES.includes(wreck.style)) errors.push(`world.wrecks[${index}].style: unknown style`);
    if (!Array.isArray(wreck.position) || wreck.position.length !== 2 || !wreck.position.every(isFiniteNumber)) {
      errors.push(`world.wrecks[${index}].position: [x,z] required`);
    } else if (Math.abs(wreck.position[0]) > width / 2 || Math.abs(wreck.position[1]) > depth / 2) {
      errors.push(`world.wrecks[${index}].position: outside world bounds`);
    }
  });

  const flora = isPlainObject(world.flora) ? world.flora : {};
  if (!Number.isInteger(flora.seed)) errors.push("world.flora.seed: integer required");
  if (!Number.isInteger(flora.count) || flora.count < 0) errors.push("world.flora.count: non-negative integer required");
  if (Array.isArray(flora.kinds)) {
    for (const kind of flora.kinds) if (!FLORA_KINDS.includes(kind)) errors.push(`world.flora.kinds: unknown "${kind}"`);
  }

  const schools = Array.isArray(world.fishSchools) ? world.fishSchools : [];
  schools.forEach((school, index) => {
    if (!isPlainObject(school)) return errors.push(`world.fishSchools[${index}]: not an object`);
    checkSafeId(school.id, ID_PATTERN, `world.fishSchools[${index}].id`, errors);
    register(school.id, `fishSchools[${index}]`);
    if (!isSpeciesId(school.species)) errors.push(`world.fishSchools[${index}].species: unknown species`);
    if (!Number.isInteger(school.count) || school.count < 1) errors.push(`world.fishSchools[${index}].count: positive integer required`);
    checkPosition(school.position, dims, `world.fishSchools[${index}]`, errors);
  });

  const vents = Array.isArray(world.vents) ? world.vents : [];
  vents.forEach((vent, index) => {
    if (!isPlainObject(vent)) return errors.push(`world.vents[${index}]: not an object`);
    checkSafeId(vent.id, ID_PATTERN, `world.vents[${index}].id`, errors);
    register(vent.id, `vents[${index}]`);
    if (!Array.isArray(vent.position) || vent.position.length !== 2 || !vent.position.every(isFiniteNumber)) {
      errors.push(`world.vents[${index}].position: [x,z] required`);
    }
  });

  const structures = Array.isArray(world.structures) ? world.structures : [];
  structures.forEach((structure, index) => {
    if (!isPlainObject(structure)) return errors.push(`world.structures[${index}]: not an object`);
    checkSafeId(structure.id, ID_PATTERN, `world.structures[${index}].id`, errors);
    register(structure.id, `structures[${index}]`);
    checkPosition(structure.position, dims, `world.structures[${index}]`, errors);
  });

  const pressureZones = Array.isArray(world.pressureZones) ? world.pressureZones : [];
  pressureZones.forEach((zone, index) => {
    if (!isPlainObject(zone)) return errors.push(`world.pressureZones[${index}]: not an object`);
    checkSafeId(zone.id, ID_PATTERN, `world.pressureZones[${index}].id`, errors);
    register(zone.id, `pressureZones[${index}]`);
    if (!isFiniteNumber(zone.minDepth) || !isFiniteNumber(zone.maxDepth) || zone.minDepth > zone.maxDepth) {
      errors.push(`world.pressureZones[${index}]: minDepth must be <= maxDepth`);
    }
    if (zone.maxDepth > maxDepth) errors.push(`world.pressureZones[${index}]: deeper than the world`);
  });

  // Footprint separation for solid entities.
  const footprints = [];
  for (const wreck of wrecks) {
    if (isPlainObject(wreck) && Array.isArray(wreck.position)) {
      footprints.push({ id: wreck.id, x: wreck.position[0], z: wreck.position[1], radius: numberOr(wreck.clearance, 8) });
    }
  }
  if (dock && Array.isArray(dock.position)) {
    footprints.push({ id: dock.id, x: dock.position[0], z: dock.position[2], radius: numberOr(dock.radius, 4) });
  }
  for (const portal of portals) {
    if (isPlainObject(portal) && Array.isArray(portal.position)) {
      footprints.push({ id: portal.id, x: portal.position[0], z: portal.position[2], radius: numberOr(portal.radius, 2.5) });
    }
  }
  for (const structure of structures) {
    if (isPlainObject(structure) && Array.isArray(structure.position)) {
      footprints.push({ id: structure.id, x: structure.position[0], z: structure.position[2], radius: numberOr(structure.radius, 3) });
    }
  }
  for (let i = 0; i < footprints.length; i += 1) {
    for (let j = i + 1; j < footprints.length; j += 1) {
      const a = footprints[i];
      const b = footprints[j];
      const distance = Math.hypot(a.x - b.x, a.z - b.z);
      if (distance < a.radius + b.radius) {
        errors.push(`world: "${a.id}" overlaps "${b.id}" (${distance.toFixed(1)} < ${(a.radius + b.radius).toFixed(1)})`);
      }
    }
  }

  if (Array.isArray(world.safePockets)) {
    for (const pocket of world.safePockets) {
      if (!seen.has(pocket)) errors.push(`world.safePockets: unknown id "${pocket}"`);
    }
  }

  scanForbidden(world, "world", errors);
  return { ok: errors.length === 0, errors };
}

/** Hydrate a validated world JSON into render-ready biome descriptors. */
export function buildUnderwaterZone(world) {
  const validation = validateUnderwaterWorld(world);
  if (!validation.ok) return { ok: false, errors: validation.errors, zone: null };
  const heightfield = createSeafloorHeightfield({
    ...world.seafloor,
    width: world.dimensions.width,
    depth: world.dimensions.depth
  });
  const wrecks = (world.wrecks ?? []).map(spec =>
    generateShipwreck({ ...spec, terrainHeight: (x, z) => heightfield.heightAt(x, z) })
  );
  const exclude = [
    ...wrecks.map(wreck => ({ position: wreck.center, radius: 10 })),
    { position: [world.submarineDock.position[0], world.submarineDock.position[2]], radius: numberOr(world.submarineDock.radius, 4) + 2 },
    ...world.portals.map(portal => ({ position: [portal.position[0], portal.position[2]], radius: 4 })),
    ...(world.structures ?? []).map(structure => ({ position: [structure.position[0], structure.position[2]], radius: numberOr(structure.radius, 3) + 2 }))
  ];
  const flora = createFloraField(
    {
      ...world.flora,
      area: { width: world.dimensions.width, depth: world.dimensions.depth },
      exclude
    },
    (x, z) => heightfield.heightAt(x, z)
  );
  const bubbles = createBubblePlumes(
    {
      seed: world.flora.seed + 17,
      vents: world.vents ?? [],
      count: (world.vents ?? []).length,
      area: { width: world.dimensions.width, depth: world.dimensions.depth }
    },
    (x, z) => heightfield.heightAt(x, z)
  );
  const schools = (world.fishSchools ?? []).map(school =>
    createFishSchool({
      seed: school.seed ?? 1,
      species: school.species,
      count: school.count,
      bounds: {
        min: [school.position[0] - 12, Math.max(-world.dimensions.maxDepth, school.position[1] - 5), school.position[2] - 12],
        max: [school.position[0] + 12, Math.min(-0.5, school.position[1] + 5), school.position[2] + 12]
      }
    })
  );
  const depthRamp = [];
  for (let depth = 0; depth <= world.dimensions.maxDepth; depth += 5) depthRamp.push(getDepthLighting(depth));
  const zone = {
    version: UNDERWATER_SCENE_VERSION,
    worldId: world.worldId,
    id: world.id,
    realm: world.realm,
    safeZone: world.safeZone,
    dimensions: { ...world.dimensions },
    spawn: { position: [...world.spawn.position], yaw: numberOr(world.spawn.yaw, 0) },
    heightfield,
    wrecks,
    flora,
    bubbles,
    schools,
    lighting: {
      surface: getDepthLighting(0),
      deepest: getDepthLighting(world.dimensions.maxDepth),
      ramp: depthRamp
    },
    dock: {
      ...world.submarineDock,
      position: [...world.submarineDock.position],
      groundY: heightfield.heightAt(world.submarineDock.position[0], world.submarineDock.position[2])
    },
    portals: world.portals.map(portal => ({
      ...portal,
      position: [...portal.position],
      groundY: heightfield.heightAt(portal.position[0], portal.position[2])
    })),
    structures: (world.structures ?? []).map(structure => ({
      ...structure,
      position: [...structure.position],
      groundY: heightfield.heightAt(structure.position[0], structure.position[2])
    })),
    pressureZones: (world.pressureZones ?? []).map(zoneSpec => ({ ...zoneSpec }))
  };
  return { ok: true, errors: [], zone };
}

/** JSON-safe zone summary (functions removed) for determinism comparisons. */
export function snapshotUnderwaterZone(zone) {
  if (!isPlainObject(zone)) return null;
  return JSON.parse(JSON.stringify({
    version: zone.version,
    worldId: zone.worldId,
    id: zone.id,
    realm: zone.realm,
    safeZone: zone.safeZone,
    dimensions: zone.dimensions,
    spawn: zone.spawn,
    heightfield: { seed: zone.heightfield?.seed, params: zone.heightfield?.params },
    wrecks: zone.wrecks,
    flora: zone.flora,
    bubbles: zone.bubbles,
    schools: (zone.schools ?? []).map(school => ({
      seed: school.seed,
      species: school.species,
      count: school.count,
      bounds: school.bounds,
      fish: school.fish
    })),
    lighting: zone.lighting,
    dock: zone.dock,
    portals: zone.portals,
    structures: zone.structures,
    pressureZones: zone.pressureZones
  }));
}
