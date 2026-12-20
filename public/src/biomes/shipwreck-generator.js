// Procedural grounded shipwreck descriptors for underwater biomes.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.
// Every structural piece is seated on the seafloor heightfield at its own
// (x, z), so wrecks never float or sink into a sloped seabed.

import { createRng, normalizeSeed } from "./rng.js";

export const SHIPWRECK_GENERATOR_VERSION = 1;
export const SHIPWRECK_STYLES = Object.freeze(["wooden-hull", "steel-freighter"]);

const STYLE_PROFILES = Object.freeze({
  "wooden-hull": Object.freeze({
    label: "Ribbed wooden hull",
    hullLength: 18,
    hullBeam: 4.2,
    hullHeight: 2.4,
    ribCount: 9,
    mastCount: 2,
    mastHeight: 6.5,
    crateCount: 3,
    hasFunnel: false,
    hasWheelhouse: false,
    palette: Object.freeze({
      hull: [92, 66, 44],
      trim: [142, 112, 74],
      deck: [124, 96, 62],
      accent: [76, 104, 88]
    }),
    salvageItems: Object.freeze(["brass compass", "ship's log", "silver bell"])
  }),
  "steel-freighter": Object.freeze({
    label: "Broken steel freighter",
    hullLength: 26,
    hullBeam: 5.6,
    hullHeight: 3.2,
    ribCount: 12,
    mastCount: 1,
    mastHeight: 8,
    crateCount: 5,
    hasFunnel: true,
    hasWheelhouse: true,
    palette: Object.freeze({
      hull: [78, 84, 88],
      trim: [132, 138, 140],
      deck: [104, 108, 108],
      accent: [148, 78, 52]
    }),
    salvageItems: Object.freeze(["ship's telegraph", "cargo manifest", "porthole glass"])
  })
});

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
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

function position2D(value, fallback = [0, 0]) {
  if (Array.isArray(value) && value.length >= 2) {
    return [numberOr(value[0], fallback[0]), numberOr(value[1], fallback[1])];
  }
  if (isPlainObject(value)) {
    return [numberOr(value.x, fallback[0]), numberOr(value.z, fallback[1])];
  }
  return [...fallback];
}

function rotatedExtents(width, depth, heading) {
  const c = Math.abs(Math.cos(heading));
  const s = Math.abs(Math.sin(heading));
  return { halfX: (width / 2) * c + (depth / 2) * s, halfZ: (width / 2) * s + (depth / 2) * c };
}

function makePart({ id, kind, x, z, baseY, width, height, depth, heading, grounded, collision = true }) {
  const { halfX, halfZ } = rotatedExtents(width, depth, heading);
  return {
    part: {
      id,
      kind,
      position: [x, baseY, z],
      size: [width, height, depth],
      rotationY: heading,
      grounded,
      aabbId: `${id}-box`
    },
    aabb: {
      id: `${id}-box`,
      partId: id,
      min: [x - halfX, baseY, z - halfZ],
      max: [x + halfX, baseY + height, z + halfZ],
      collision
    }
  };
}

/**
 * Generate a deterministic wreck. `spec` accepts id, seed, style, position
 * [x,z], heading, and a `terrainHeight(x,z)` sampler (or a flat `baseY`).
 */
export function generateShipwreck(spec = {}) {
  const input = isPlainObject(spec) ? spec : {};
  const style = SHIPWRECK_STYLES.includes(input.style) ? input.style : "wooden-hull";
  const profile = STYLE_PROFILES[style];
  const seed = normalizeSeed(input.seed ?? 1);
  const rng = createRng(seed);
  const id = sanitizeId(input.id, `${style}-wreck`);
  const center = position2D(input.position, [0, 0]);
  const heading = numberOr(input.heading, rng.range(0, Math.PI * 2));
  const flatBase = numberOr(input.baseY, 0);
  const terrainHeight = typeof input.terrainHeight === "function" ? input.terrainHeight : () => flatBase;
  const forward = { x: Math.sin(heading), z: -Math.cos(heading) };
  const right = { x: Math.cos(heading), z: Math.sin(heading) };
  const at = t => [center[0] + forward.x * t, center[1] + forward.z * t];
  const groundAt = t => {
    const [x, z] = at(t);
    return { x, z, y: numberOr(terrainHeight(x, z), flatBase) };
  };

  const parts = [];
  const aabbs = [];
  const push = built => {
    parts.push(built.part);
    aabbs.push(built.aabb);
  };

  const halfLength = profile.hullLength / 2;
  const ribSpacing = profile.hullLength / (profile.ribCount - 1);
  for (let rib = 0; rib < profile.ribCount; rib += 1) {
    const t = -halfLength + rib * ribSpacing;
    const spot = groundAt(t);
    const ribHeight = profile.hullHeight * (1 - Math.abs(t) / (halfLength * 2.2)) * rng.range(0.85, 1.05);
    push(makePart({
      id: `${id}-rib-${rib}`,
      kind: "rib",
      x: spot.x,
      z: spot.z,
      baseY: spot.y,
      width: profile.hullBeam * rng.range(0.82, 1),
      height: Math.max(0.5, ribHeight),
      depth: 0.24,
      heading,
      grounded: true
    }));
    if (rib < profile.ribCount - 1) {
      const midSpot = groundAt(t + ribSpacing / 2);
      push(makePart({
        id: `${id}-keel-${rib}`,
        kind: "keel",
        x: midSpot.x,
        z: midSpot.z,
        baseY: midSpot.y,
        width: 0.34,
        height: 0.32,
        depth: ribSpacing * 0.9,
        heading,
        grounded: true
      }));
    }
  }

  const deckAt = (t, lateral = 0) => {
    const [x, z] = at(t);
    const y = numberOr(terrainHeight(x, z), flatBase) + profile.hullHeight * 0.72;
    return { x: x + right.x * lateral, z: z + right.z * lateral, y };
  };

  for (let mast = 0; mast < profile.mastCount; mast += 1) {
    const t = (mast === 0 ? -0.18 : 0.22) * profile.hullLength;
    const deck = deckAt(t);
    const lean = rng.range(-0.22, 0.22);
    push(makePart({
      id: `${id}-mast-${mast}`,
      kind: "mast",
      x: deck.x,
      z: deck.z,
      baseY: deck.y,
      width: 0.26,
      height: profile.mastHeight * rng.range(0.45, 0.7),
      depth: 0.26,
      heading: heading + lean,
      grounded: false
    }));
  }

  for (let crate = 0; crate < profile.crateCount; crate += 1) {
    const t = rng.range(-0.36, 0.36) * profile.hullLength;
    const lateral = rng.range(-0.34, 0.34) * profile.hullBeam;
    const deck = deckAt(t, lateral);
    const size = rng.range(0.55, 1.05);
    push(makePart({
      id: `${id}-crate-${crate}`,
      kind: "cargo-crate",
      x: deck.x,
      z: deck.z,
      baseY: deck.y,
      width: size,
      height: size * rng.range(0.7, 1),
      depth: size * rng.range(0.7, 1),
      heading: heading + rng.range(-0.5, 0.5),
      grounded: false
    }));
  }

  if (profile.hasWheelhouse) {
    const deck = deckAt(0.3 * profile.hullLength);
    push(makePart({
      id: `${id}-wheelhouse`,
      kind: "wheelhouse",
      x: deck.x,
      z: deck.z,
      baseY: deck.y,
      width: 3,
      height: 2.2,
      depth: 2.6,
      heading,
      grounded: false
    }));
  }
  if (profile.hasFunnel) {
    const deck = deckAt(-0.02 * profile.hullLength);
    push(makePart({
      id: `${id}-funnel`,
      kind: "funnel",
      x: deck.x,
      z: deck.z,
      baseY: deck.y,
      width: 1.1,
      height: 2.6,
      depth: 1.1,
      heading,
      grounded: false
    }));
  }

  const deckOpenings = [0.08, -0.3].map((fraction, index) => {
    const deck = deckAt(fraction * profile.hullLength);
    return { id: `${id}-opening-${index}`, position: [deck.x, deck.y, deck.z], radius: rng.range(0.6, 1.1) };
  });

  const salvageAnchors = [0.34, -0.12].map((fraction, index) => {
    const deck = deckAt(fraction * profile.hullLength, (index === 0 ? 1 : -1) * profile.hullBeam * 0.18);
    const item = profile.salvageItems[rng.int(0, profile.salvageItems.length - 1)];
    return {
      id: `${id}-salvage-${index}`,
      kind: "salvage",
      label: item,
      position: [deck.x, deck.y + 0.25, deck.z],
      aabbId: aabbs[index * 2]?.id ?? null
    };
  });

  const bounds = aabbs.reduce(
    (box, aabb) => ({
      min: [Math.min(box.min[0], aabb.min[0]), Math.min(box.min[1], aabb.min[1]), Math.min(box.min[2], aabb.min[2])],
      max: [Math.max(box.max[0], aabb.max[0]), Math.max(box.max[1], aabb.max[1]), Math.max(box.max[2], aabb.max[2])]
    }),
    { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
  );

  return {
    version: SHIPWRECK_GENERATOR_VERSION,
    id,
    style,
    seed,
    label: profile.label,
    heading,
    center: [center[0], center[1]],
    palette: {
      hull: [...profile.palette.hull],
      trim: [...profile.palette.trim],
      deck: [...profile.palette.deck],
      accent: [...profile.palette.accent]
    },
    dimensions: { length: profile.hullLength, beam: profile.hullBeam, height: profile.hullHeight },
    parts,
    aabbs,
    deckOpenings,
    salvageAnchors,
    bounds
  };
}

/** Verify ids, AABB sanity, and the seafloor-seating invariant. */
export function validateShipwreck(wreck, terrainHeight = null) {
  const errors = [];
  if (!isPlainObject(wreck) || wreck.version !== SHIPWRECK_GENERATOR_VERSION) {
    return { ok: false, errors: ["wreck: unsupported version"] };
  }
  if (!ID_PATTERN.test(wreck.id)) errors.push("wreck.id: invalid");
  if (!SHIPWRECK_STYLES.includes(wreck.style)) errors.push("wreck.style: invalid");
  if (!Array.isArray(wreck.parts) || wreck.parts.length === 0) errors.push("wreck.parts: required");
  if (!Array.isArray(wreck.aabbs) || wreck.aabbs.length !== wreck.parts?.length) errors.push("wreck.aabbs: must match parts");
  const sampler = typeof terrainHeight === "function" ? terrainHeight : () => 0;
  const ids = new Set();
  for (const part of wreck.parts ?? []) {
    if (!isPlainObject(part)) {
      errors.push("wreck.parts: entry is not an object");
      continue;
    }
    if (ids.has(part.id)) errors.push(`wreck.parts.${part.id}: duplicate id`);
    ids.add(part.id);
    if (!Array.isArray(part.position) || part.position.length !== 3 || !part.position.every(isFiniteNumber)) {
      errors.push(`wreck.parts.${part.id}: position must be finite`);
      continue;
    }
    if (!Array.isArray(part.size) || part.size.length !== 3 || !part.size.every(n => isFiniteNumber(n) && n > 0)) {
      errors.push(`wreck.parts.${part.id}: size must be positive`);
    }
    const ground = sampler(part.position[0], part.position[2]);
    if (part.grounded === true && Math.abs(part.position[1] - ground) > 1e-9) {
      errors.push(`wreck.parts.${part.id}: grounded part not seated on terrain (${part.position[1]} vs ${ground})`);
    }
    if (part.position[1] < ground - 1e-9) {
      errors.push(`wreck.parts.${part.id}: sinks below the seafloor`);
    }
  }
  for (const aabb of wreck.aabbs ?? []) {
    if (!Array.isArray(aabb.min) || !Array.isArray(aabb.max)) {
      errors.push(`wreck.aabbs.${aabb.id}: min/max required`);
      continue;
    }
    for (let axis = 0; axis < 3; axis += 1) {
      if (!(aabb.min[axis] <= aabb.max[axis])) errors.push(`wreck.aabbs.${aabb.id}: inverted axis ${axis}`);
    }
  }
  for (const anchor of wreck.salvageAnchors ?? []) {
    if (!isPlainObject(anchor) || !Array.isArray(anchor.position)) errors.push("wreck.salvageAnchors: malformed anchor");
  }
  return { ok: errors.length === 0, errors };
}
