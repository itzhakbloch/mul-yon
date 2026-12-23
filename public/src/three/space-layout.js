// Pure layout resolver for the space scene engine. Zero Three.js, DOM, storage,
// or network dependencies so every default and override stays Node-testable.
//
// The adapter is data-driven: `world.spaceLayout` supplies anchors, visual
// radii, orbital scale factors, ring bands, asteroid belts, star and comet
// poses. When a world omits that section (the solar-orbit baseline), safe
// defaults reproduce the original renderer exactly.

import { SPACE_ASTEROID_COUNT, SPACE_LAYOUT } from "./space-config.js";

const LEGACY_SOLAR_PORTAL_ANCHORS = Object.freeze({
  "solar-to-lunar": Object.freeze({ x: 110, y: 24, z: -210 }),
  "solar-to-launchpad": Object.freeze({ x: -115, y: -12, z: -165 })
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function cloneVec3(value) {
  return { x: value.x, y: value.y, z: value.z };
}

function normalizeVec3(value, fallback) {
  if (Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber)) {
    return { x: value[0], y: value[1], z: value[2] };
  }
  if (isPlainObject(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y) && isFiniteNumber(value.z)) {
    return { x: value.x, y: value.y, z: value.z };
  }
  return cloneVec3(fallback);
}

function normalizeRingBand(band, fallback) {
  if (!isPlainObject(band)) return cloneRingBand(fallback);
  const inner = numberOr(band.inner, fallback.inner);
  const outer = numberOr(band.outer, fallback.outer);
  if (!(outer > inner)) return cloneRingBand(fallback);
  return {
    inner,
    outer,
    seed: numberOr(band.seed, fallback.seed),
    palette: typeof band.palette === "string" && band.palette.length > 0 ? band.palette : fallback.palette,
    tint: numberOr(band.tint, fallback.tint),
    opacity: clamp(numberOr(band.opacity, fallback.opacity), 0, 1)
  };
}

function cloneRingBand(band) {
  return {
    inner: band.inner,
    outer: band.outer,
    seed: band.seed,
    palette: band.palette,
    tint: band.tint,
    opacity: band.opacity
  };
}

function normalizeRingBands(value, fallback) {
  if (Array.isArray(value) && value.length > 0) {
    return value.map((band, index) => normalizeRingBand(band, fallback[index % fallback.length]));
  }
  return fallback.map(cloneRingBand);
}

function normalizeAsteroidBelt(belt, index) {
  const base = index === 0 ? SPACE_LAYOUT.asteroidBelt : SPACE_LAYOUT.asteroidBelt;
  const source = isPlainObject(belt) ? belt : {};
  const innerRadius = Math.max(1, numberOr(source.innerRadius, base.innerRadius));
  const outerRadius = Math.max(innerRadius + 1, numberOr(source.outerRadius, base.outerRadius));
  return {
    name: typeof source.name === "string" && source.name.length > 0 ? source.name : `asteroid-belt${index === 0 ? "" : `-${index}`}`,
    center: normalizeVec3(source.center, base.center),
    innerRadius,
    outerRadius,
    heightSpread: Math.max(0, numberOr(source.heightSpread, base.heightSpread)),
    flatten: clamp(numberOr(source.flatten, base.flatten), 0, 2),
    seed: numberOr(source.seed, base.seed),
    count: clamp(Math.floor(numberOr(source.count, SPACE_ASTEROID_COUNT)), 1, 4000)
  };
}

function normalizeNebulaSprite(sprite, index) {
  const base = SPACE_LAYOUT.nebulaSprites[index % SPACE_LAYOUT.nebulaSprites.length];
  const source = isPlainObject(sprite) ? sprite : {};
  const position = Array.isArray(source.position) && source.position.length === 2 && source.position.every(isFiniteNumber)
    ? [source.position[0], source.position[1], 0]
    : Array.isArray(source.position) && source.position.length === 3 && source.position.every(isFiniteNumber)
      ? [source.position[0], source.position[1], source.position[2]]
      : [...base.position];
  const scale = Array.isArray(source.scale) && source.scale.length === 2 && source.scale.every(isFiniteNumber)
    ? [source.scale[0], source.scale[1]]
    : [...base.scale];
  return {
    position,
    scale,
    color: numberOr(source.color, base.color),
    opacity: clamp(numberOr(source.opacity, base.opacity), 0, 1)
  };
}

function normalizeComet(comet) {
  const source = isPlainObject(comet) ? comet : {};
  return {
    startX: numberOr(source.startX, SPACE_LAYOUT.comet.startX),
    driftX: numberOr(source.driftX, SPACE_LAYOUT.comet.driftX),
    driftZ: numberOr(source.driftZ, SPACE_LAYOUT.comet.driftZ),
    baseY: numberOr(source.baseY, SPACE_LAYOUT.comet.baseY),
    baseZ: numberOr(source.baseZ, SPACE_LAYOUT.comet.baseZ),
    frequency: Math.max(0, numberOr(source.frequency, SPACE_LAYOUT.comet.frequency))
  };
}

function normalizeStar(star) {
  const source = isPlainObject(star) ? star : {};
  return {
    name: typeof source.name === "string" && source.name.length > 0 ? source.name : "solar-corona",
    haloColor: numberOr(source.haloColor, 0xffc982),
    coreColor: numberOr(source.coreColor, 0xfff3d6),
    haloScale: Math.max(1, numberOr(source.haloScale, 1400)),
    coreScale: Math.max(1, numberOr(source.coreScale, 430)),
    distance: Math.max(1, numberOr(source.distance, 4800))
  };
}

function bodyVisual(body) {
  return isPlainObject(body?.visual) ? body.visual : {};
}

function resolveBodies(zone) {
  const bodies = Array.isArray(zone?.orbitalBodies) ? zone.orbitalBodies : [];
  const planet = bodies.find(body => body.kind === "planet" && !body.parentId)
    ?? bodies.find(body => body.kind === "planet")
    ?? bodies.find(body => body.id === "earth")
    ?? null;
  const moon = bodies.find(body => body.kind === "moon" && body.parentId && planet && body.parentId === planet.id)
    ?? bodies.find(body => body.kind === "moon" && body.id === "moon")
    ?? null;
  const gasGiant = bodies.find(body => body.kind === "gas-giant")
    ?? bodies.find(body => /gas|jovian|saturn|giant/i.test(String(body.id ?? "")))
    ?? null;
  return { planet, moon, gasGiant };
}

function portalAnchorMap(custom, zone, isSolarBaseline) {
  if (isPlainObject(custom.portalAnchors)) {
    const anchors = {};
    for (const [id, value] of Object.entries(custom.portalAnchors)) {
      anchors[id] = normalizeVec3(value, { x: 0, y: 0, z: 0 });
    }
    return anchors;
  }
  if (isSolarBaseline) {
    const anchors = {};
    for (const [id, value] of Object.entries(LEGACY_SOLAR_PORTAL_ANCHORS)) {
      if (Array.isArray(zone?.portals) && zone.portals.some(portal => portal.id === id)) {
        anchors[id] = cloneVec3(value);
      }
    }
    return anchors;
  }
  return {};
}

/**
 * Resolve a world into a concrete space layout. Defaults reproduce the original
 * solar-orbit renderer; only explicit `world.spaceLayout` (or body `visual`
 * overrides) change the scene.
 */
export function normalizeSpaceLayout(world, zone) {
  const source = isPlainObject(world) ? world : {};
  const custom = isPlainObject(source.spaceLayout) ? source.spaceLayout : {};
  const { planet: planetBody, moon: moonBody, gasGiant: gasBody } = resolveBodies(zone);
  const isSolarBaseline = source.id === "solar-orbit"
    || source.worldId === "real-world:space:solar-orbit";

  const planetVisual = bodyVisual(planetBody);
  const moonVisual = bodyVisual(moonBody);
  const gasVisual = bodyVisual(gasBody);

  const planetCustom = isPlainObject(custom.planet) ? custom.planet : {};
  const moonCustom = isPlainObject(custom.moon) ? custom.moon : {};
  const gasCustom = isPlainObject(custom.gasGiant) ? custom.gasGiant : {};
  const stationCustom = isPlainObject(custom.station) ? custom.station : {};
  const beltSource = Array.isArray(custom.asteroidBelts) && custom.asteroidBelts.length > 0
    ? custom.asteroidBelts
    : isPlainObject(custom.asteroidBelt)
      ? [custom.asteroidBelt]
      : [SPACE_LAYOUT.asteroidBelt];

  const planet = {
    id: planetBody?.id ?? null,
    kind: "planet",
    worldAnchor: normalizeVec3(
      planetCustom.worldAnchor ?? planetVisual.worldAnchor,
      SPACE_LAYOUT.earthWorldAnchor
    ),
    radius: Math.max(1, numberOr(planetCustom.radius, planetVisual.radius ?? SPACE_LAYOUT.earthRadius)),
    orbit: planetBody?.orbit ?? null,
    visualOrbitScale: Math.max(0, numberOr(planetCustom.visualOrbitScale, planetVisual.orbitScale ?? 0)),
    axialTilt: numberOr(planetCustom.axialTilt, 0.24),
    spinSpeed: numberOr(planetCustom.spinSpeed, 0.012),
    reducedSpinSpeed: numberOr(planetCustom.reducedSpinSpeed, 0.002),
    cloudSpinSpeed: numberOr(planetCustom.cloudSpinSpeed, 0.018),
    reducedCloudSpinSpeed: numberOr(planetCustom.reducedCloudSpinSpeed, 0.003),
    cloudHighSpinSpeed: numberOr(planetCustom.cloudHighSpinSpeed, 0.009),
    reducedCloudHighSpinSpeed: numberOr(planetCustom.reducedCloudHighSpinSpeed, 0.0015),
    bodyRadius: numberOr(planetBody?.radius, 0)
  };

  const moon = {
    id: moonBody?.id ?? null,
    kind: "moon",
    worldAnchor: normalizeVec3(
      moonCustom.worldAnchor ?? moonVisual.worldAnchor,
      SPACE_LAYOUT.moonVisualOffset
    ),
    radius: Math.max(1, numberOr(moonCustom.radius, moonVisual.radius ?? 210)),
    orbit: moonBody?.orbit ?? null,
    visualOrbitScale: Math.max(0, numberOr(moonCustom.visualOrbitScale, moonVisual.orbitScale ?? 0.08)),
    spinSpeed: numberOr(moonCustom.spinSpeed, 0.004),
    reducedSpinSpeed: numberOr(moonCustom.reducedSpinSpeed, 0.0012),
    bodyRadius: numberOr(moonBody?.radius, 0)
  };

  const gasGiant = {
    id: gasBody?.id ?? null,
    kind: "gas-giant",
    enabled: gasCustom.enabled ?? true,
    decorative: !gasBody && planetBody !== null,
    worldAnchor: normalizeVec3(
      gasCustom.worldAnchor ?? gasVisual.worldAnchor,
      SPACE_LAYOUT.gasGiant.worldAnchor
    ),
    radius: Math.max(1, numberOr(gasCustom.radius, gasVisual.radius ?? SPACE_LAYOUT.gasGiant.radius)),
    axialTilt: numberOr(gasCustom.axialTilt, SPACE_LAYOUT.gasGiant.axialTilt),
    tiltX: numberOr(gasCustom.tiltX, SPACE_LAYOUT.gasGiant.tiltX),
    tiltZ: numberOr(gasCustom.tiltZ, SPACE_LAYOUT.gasGiant.tiltZ),
    ringBands: normalizeRingBands(
      gasCustom.ringBands ?? gasBody?.rings,
      SPACE_LAYOUT.gasGiant.ringBands
    ),
    orbit: gasBody?.orbit ?? null,
    visualOrbitScale: Math.max(0, numberOr(gasCustom.visualOrbitScale, gasVisual.orbitScale ?? 0)),
    spinSpeed: numberOr(gasCustom.spinSpeed, 0.03),
    reducedSpinSpeed: numberOr(gasCustom.reducedSpinSpeed, 0.004),
    bodyRadius: numberOr(gasBody?.radius, 0)
  };

  const stationSpec = Array.isArray(zone?.stations?.stations) ? zone.stations.stations[0] ?? null : null;
  const station = {
    id: stationSpec?.id ?? null,
    kind: "station",
    spec: stationSpec,
    worldAnchor: normalizeVec3(stationCustom.worldAnchor, SPACE_LAYOUT.stationVisualOffset),
    visualOrbitScale: Math.max(0, numberOr(stationCustom.visualOrbitScale, 0.25)),
    enabled: stationCustom.enabled ?? true
  };

  return {
    version: 1,
    worldId: source.worldId ?? null,
    world: source.id ?? null,
    isSolarBaseline,
    planet,
    moon,
    gasGiant,
    station,
    asteroidBelts: beltSource.map((belt, index) => normalizeAsteroidBelt(belt, index)),
    nebulaSprites: Array.isArray(custom.nebulaSprites) && custom.nebulaSprites.length > 0
      ? custom.nebulaSprites.map((sprite, index) => normalizeNebulaSprite(sprite, index))
      : SPACE_LAYOUT.nebulaSprites.map((sprite, index) => ({ ...sprite })),
    comet: normalizeComet(custom.comet),
    star: normalizeStar(custom.star),
    portalAnchors: portalAnchorMap(custom, zone, isSolarBaseline)
  };
}