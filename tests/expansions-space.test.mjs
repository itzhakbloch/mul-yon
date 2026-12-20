import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createOrbit,
  describeOrbit,
  float32Error,
  getGravityAcceleration,
  getGravityInfluence,
  getOrbitalPhase,
  getOrbitalPosition,
  isFloat32Safe,
  rebaseToOrigin,
  solveKepler
} from "../public/src/biomes/orbital-mechanics.js";
import {
  PLANET_STYLES,
  classifySlope,
  describePlanetSurface,
  generatePlanetSurface,
  getPlanetAtmosphere,
  snapshotPlanetSurface,
  validatePlanetSurface
} from "../public/src/biomes/planet-surface-generator.js";
import {
  SPECTRAL_CLASSES,
  buildSpaceZone,
  createWarpCorridor,
  describeSpaceZone,
  generateOrbitalStations,
  generateStarfield,
  getStationPosition,
  snapshotSpaceZone,
  validateSpaceWorld
} from "../public/src/biomes/space-scene.js";

const approx = (a, b, epsilon = 1e-9) => Math.abs(a - b) <= epsilon;
const TWO_PI = Math.PI * 2;

function makeSpaceWorld(overrides = {}) {
  return {
    version: 1,
    id: "test-orbit",
    worldId: "real-world:space:test-orbit",
    name: "Test Orbit",
    description: "Fixture orbit for generator hydration.",
    realm: "real-world",
    environment: "space",
    safeZone: true,
    dimensions: { radius: 20000, verticalRange: 8000 },
    spawn: { position: [0, 0, 0], yaw: 0 },
    starfield: { seed: 123, count: 300, radius: 3000 },
    gravity: { surfaceAcceleration: 1.62 },
    orbitalBodies: [
      {
        id: "test-planet",
        kind: "planet",
        mu: 398600.4418,
        radius: 6371,
        orbit: { semiMajorAxis: 0, eccentricity: 0, periodSeconds: 86400, phaseAtEpoch: 0, inclination: 0 }
      }
    ],
    stations: [
      { id: "test-station", kind: "station", orbitRadius: 1200, periodSeconds: 5400, phaseAtEpoch: 0.2, inclination: 0.05, realm: "real-world" }
    ],
    warpCorridors: [
      { id: "warp-test-return", fromWorldId: "test-orbit", toWorldId: "earth-launchpad", seed: 77, durationSeconds: 6 }
    ],
    portals: [
      { id: "test-portal", position: [0, 0, 1800], targetWorldId: "earth-launchpad", realmGate: false }
    ],
    surface: {
      style: "cratered-moon",
      seed: 4401,
      size: 600,
      amplitude: 7,
      landingPads: [{ id: "test-pad", position: [0, 0], radius: 22, outpostId: "test-dome" }],
      scatter: { rocks: 12, beacons: 2 }
    },
    ...overrides
  };
}

test("orbits are analytic and exactly periodic", () => {
  const circular = createOrbit({ id: "circle", semiMajorAxis: 100, eccentricity: 0, periodSeconds: 1000 });
  const epoch = getOrbitalPosition(circular, 0);
  assert.ok(approx(epoch.x, 100) && approx(epoch.y, 0) && approx(epoch.z, 0));
  const quarter = getOrbitalPosition(circular, 250);
  assert.ok(approx(quarter.x, 0, 1e-9));
  assert.ok(approx(quarter.z, -100, 1e-9));
  for (const t of [0, 123.4, 500, 999.9, -321]) {
    const now = getOrbitalPosition(circular, t);
    const later = getOrbitalPosition(circular, t + circular.periodSeconds);
    assert.ok(approx(now.x, later.x) && approx(now.y, later.y) && approx(now.z, later.z), `drift at t=${t}`);
  }
  const phase = getOrbitalPhase(circular, 125);
  assert.ok(phase >= 0 && phase < TWO_PI);
  assert.ok(approx(getOrbitalPhase(circular, -1000), circular.phaseAtEpoch, 1e-12));
  assert.ok(describeOrbit(circular).includes("Orbit circle"));
});

test("eccentric orbits honour the semi-major radius band and Kepler's equation", () => {
  const ellipse = createOrbit({ id: "ellipse", semiMajorAxis: 200, eccentricity: 0.5, periodSeconds: 800, inclination: 0.3 });
  let min = Infinity;
  let max = -Infinity;
  for (let sample = 0; sample <= 100; sample += 1) {
    const position = getOrbitalPosition(ellipse, (sample / 100) * ellipse.periodSeconds);
    const radius = Math.hypot(position.x, position.y, position.z);
    min = Math.min(min, radius);
    max = Math.max(max, radius);
    assert.ok(radius >= 100 - 1e-6 && radius <= 300 + 1e-6);
  }
  assert.ok(min < 101, `periapsis reached (${min})`);
  assert.ok(max > 299, `apoapsis reached (${max})`);
  for (const M of [0, 0.4, 1.7, 3.1, 5.9]) {
    const E = solveKepler(M, 0.5);
    assert.ok(Math.abs(E - 0.5 * Math.sin(E) - M) < 1e-9);
  }
  assert.equal(solveKepler(1, 0.5, 0), solveKepler(1, 0.5, 0), "fixed iteration count is deterministic");
});

test("origin rebasing keeps local render coordinates float32-safe", () => {
  const origin = { x: 1000000.1, y: 5, z: -2500000.3 };
  const points = [
    { id: "ship", position: [origin.x + 0.125, origin.y + 1.5, origin.z - 0.25] },
    { id: "planet", position: [origin.x + 1800, origin.y, origin.z + 2400] }
  ];
  const rebased = rebaseToOrigin(origin, points);
  assert.deepEqual(rebased.origin, origin);
  assert.equal(rebased.points.length, 2);
  const ship = rebased.points[0];
  assert.equal(ship.id, "ship");
  assert.ok(approx(ship.local.x, 0.125, 1e-6));
  assert.ok(approx(ship.local.y, 1.5, 1e-6));
  assert.ok(approx(ship.local.z, -0.25, 1e-6));
  assert.ok(rebased.points.every(point => point.local.x !== point.world.x));
  for (const axis of ["x", "y", "z"]) {
    assert.equal(isFloat32Safe(ship.local[axis]), true);
    assert.equal(isFloat32Safe(rebased.points[1].local[axis]), true);
  }
  assert.ok(float32Error(origin.x) > 0.01, "raw world coordinate jitters in float32");
  assert.ok(float32Error(ship.local.x) < 1e-6, "rebased local coordinate is stable in float32");
  assert.equal(isFloat32Safe(1e6), false);
  assert.equal(isFloat32Safe(NaN), false);
  assert.deepEqual(rebaseToOrigin(origin, []).points, []);
});

test("gravity wells are inverse-square with a smooth SOI handoff", () => {
  const ramp = [0, 20, 45, 50, 55, 80].map(distance => getGravityInfluence(distance, 50, 0.1));
  assert.deepEqual(ramp.slice(0, 3), [1, 1, 1]);
  assert.ok(approx(ramp[3], 0.5, 1e-12));
  assert.deepEqual(ramp.slice(4), [0, 0]);
  for (let distance = 0; distance <= 80; distance += 2) {
    const influence = getGravityInfluence(distance, 50, 0.1);
    assert.ok(influence >= 0 && influence <= 1);
    if (distance > 0) assert.ok(influence <= getGravityInfluence(distance - 2, 50, 0.1) + 1e-12);
  }
  const body = { id: "planet", position: { x: 0, y: 0, z: 0 }, mu: 100, radius: 1, soiRadius: 50 };
  const near = getGravityAcceleration({ x: 10, y: 0, z: 0 }, [body]);
  const far = getGravityAcceleration({ x: 20, y: 0, z: 0 }, [body]);
  const nearMagnitude = Math.hypot(near.acceleration.x, near.acceleration.y, near.acceleration.z);
  const farMagnitude = Math.hypot(far.acceleration.x, far.acceleration.y, far.acceleration.z);
  assert.ok(near.acceleration.x < 0, "gravity points toward the body");
  assert.ok(approx(nearMagnitude, 100 / (100 + 0.0625), 1e-9));
  assert.ok(Math.abs(nearMagnitude / farMagnitude - 4) < 0.01, "inverse-square falloff");
  assert.equal(near.dominant, "planet");
  const outside = getGravityAcceleration({ x: 500, y: 0, z: 0 }, [body]);
  assert.deepEqual(outside.acceleration, { x: 0, y: 0, z: 0 });
  const twoBodies = getGravityAcceleration({ x: 10, y: 0, z: 0 }, [
    { id: "a", position: { x: 0, y: 0, z: 0 }, mu: 100, radius: 1 },
    { id: "b", position: { x: 30, y: 0, z: 0 }, mu: 400, radius: 1 }
  ]);
  assert.equal(twoBodies.dominant, "b");
  assert.ok(Number.isFinite(twoBodies.acceleration.x));
});

test("planet surfaces are deterministic with flat landing pads and grounded scatter", () => {
  for (const style of PLANET_STYLES) {
    const realm = style === "bioluminescent-alien" ? "fiction" : "real-world";
    const spec = {
      seed: 42,
      style,
      realm,
      size: 400,
      amplitude: 8,
      landingPads: [
        { id: "pad-a", position: [0, 0], radius: 12 },
        { id: "pad-b", position: [120, -80], radius: 10 }
      ]
    };
    const surface = generatePlanetSurface(spec);
    assert.equal(surface.style, style);
    assert.equal(surface.realm, realm);
    assert.notEqual(surface.heightAt, generatePlanetSurface(spec).heightAt, "each build gets its own closure");
    assert.deepEqual(snapshotPlanetSurface(surface), snapshotPlanetSurface(generatePlanetSurface(spec)), `${style} must be seed-deterministic`);

    for (let ix = 0; ix <= 8; ix += 1) {
      for (let iz = 0; iz <= 8; iz += 1) {
        const x = -200 + ix * 50;
        const z = -200 + iz * 50;
        const height = surface.heightAt(x, z);
        assert.ok(Number.isFinite(height));
        assert.ok(Math.abs(height) <= 8 * 2 + 2, `${style} height ${height} escaped the band`);
      }
    }
    for (const pad of surface.landingPads) {
      assert.equal(surface.heightAt(pad.position[0], pad.position[2]), pad.position[1]);
      for (let sample = 0; sample < 8; sample += 1) {
        const angle = (sample / 8) * TWO_PI;
        const x = pad.position[0] + Math.cos(angle) * pad.radius * 0.8;
        const z = pad.position[2] + Math.sin(angle) * pad.radius * 0.8;
        assert.equal(surface.heightAt(x, z), pad.position[1], `${style} pad ${pad.id} must be flat`);
      }
      assert.ok(surface.slopeAt(pad.position[0], pad.position[2]) < 1e-9);
    }
    assert.ok(surface.scatter.length > 0);
    for (const item of surface.scatter) {
      assert.equal(item.position[1], surface.heightAt(item.position[0], item.position[2]));
      assert.ok(surface.landingPads.every(pad => Math.hypot(item.position[0] - pad.position[0], item.position[2] - pad.position[2]) > pad.radius));
    }
    const validation = validatePlanetSurface(surface);
    assert.equal(validation.ok, true, `${style}: ${validation.errors.join(", ")}`);
    assert.ok(describePlanetSurface(surface).includes(style));
  }
  assert.deepEqual(classifySlope(0), "flat");
  assert.deepEqual(classifySlope(0.2), "walkable");
  assert.deepEqual(classifySlope(0.5), "steep");
  assert.deepEqual(classifySlope(2), "cliff");
  assert.deepEqual(classifySlope(NaN), "unknown");
  assert.ok(getPlanetAtmosphere("cratered-moon").fogDensity < getPlanetAtmosphere("bioluminescent-alien").fogDensity);
});

test("fiction-only planet styles and scatter are rejected in the real world", () => {
  assert.throws(() => generatePlanetSurface({ style: "bioluminescent-alien", realm: "real-world" }), /fiction-only/);
  assert.throws(() => generatePlanetSurface({ style: "cratered-moon", realm: "real-world", scatter: { crystalFlora: 4 } }), /fiction-only/);
  const alien = generatePlanetSurface({
    style: "bioluminescent-alien",
    realm: "fiction",
    seed: 3,
    landingPads: [{ id: "alien-pad", position: [0, 0], radius: 10 }],
    scatter: { crystalFlora: 6 }
  });
  assert.ok(alien.scatter.some(item => item.kind === "crystal-flora" && item.glow > 0));
  assert.equal(validatePlanetSurface(alien).ok, true);
  const tampered = { ...alien, landingPads: alien.landingPads.map((pad, index) => index === 0 ? { ...pad, position: [pad.position[0], pad.position[1] + 1, pad.position[2]] } : pad) };
  assert.equal(validatePlanetSurface(tampered).ok, false);
  assert.equal(validatePlanetSurface(null).ok, false);
});

test("starfields are seeded, unit-sphere, and spectrally distributed", () => {
  const field = generateStarfield({ seed: 77, count: 600 });
  assert.equal(field.count, 600);
  assert.equal(field.stars.length, 600);
  assert.deepEqual(generateStarfield({ seed: 77, count: 600 }), field);
  assert.notDeepEqual(generateStarfield({ seed: 78, count: 600 }).stars[0], field.stars[0]);
  const distribution = field.spectralDistribution;
  assert.equal(Object.values(distribution).reduce((sum, value) => sum + value, 0), 600);
  assert.ok(Object.values(distribution).filter(value => value > 0).length > 1);
  for (const star of field.stars.slice(0, 80)) {
    const length = Math.hypot(...star.direction);
    assert.ok(approx(length, 1, 1e-12));
    assert.ok(star.magnitude >= 0.2 && star.magnitude <= 6);
    assert.equal(star.color.length, 3);
    assert.ok(star.color.every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255));
    assert.ok(SPECTRAL_CLASSES.some(entry => entry.id === star.spectralClass));
    assert.ok(star.size > 0);
  }
});

test("stations and beacons orbit analytically and stay realm-tagged", () => {
  const field = generateOrbitalStations({
    seed: 5,
    realm: "fiction",
    stations: [{ id: "Relay One", kind: "beacon", orbitRadius: 800, periodSeconds: 1200, phaseAtEpoch: 0.4, inclination: 0.2 }]
  });
  assert.equal(field.stations.length, 1);
  const station = field.stations[0];
  assert.equal(station.id, "relay-one");
  assert.equal(station.kind, "beacon");
  assert.equal(station.realm, "fiction");
  assert.deepEqual(generateOrbitalStations({ seed: 5, realm: "fiction", stations: [{ id: "Relay One", kind: "beacon", orbitRadius: 800, periodSeconds: 1200, phaseAtEpoch: 0.4, inclination: 0.2 }] }), field);
  const start = getStationPosition(station, 0);
  const later = getStationPosition(station, station.periodSeconds);
  assert.ok(approx(start.x, later.x) && approx(start.y, later.y) && approx(start.z, later.z));
  assert.ok(approx(Math.hypot(start.x, start.z), station.orbitRadius));
  assert.ok(Number.isFinite(start.y));
});

test("warp corridors are short local visuals that rebase to origin", () => {
  const corridor = createWarpCorridor({ fromWorldId: "solar-orbit", toWorldId: "lunar-base", seed: 9 });
  assert.equal(corridor.originRebase, true);
  assert.equal(corridor.renderScale, "local-only");
  assert.ok(corridor.visualLength <= 200, "no interplanetary geometry hacks");
  assert.equal(corridor.segments.length, 9);
  assert.ok(corridor.segments.every(segment => segment.offset.every(Number.isFinite) && segment.offset[2] < 0));
  assert.deepEqual(createWarpCorridor({ fromWorldId: "solar-orbit", toWorldId: "lunar-base", seed: 9 }), corridor);
  assert.notDeepEqual(createWarpCorridor({ fromWorldId: "solar-orbit", toWorldId: "lunar-base", seed: 10 }).segments[0], corridor.segments[0]);
  const invalid = createWarpCorridor({ fromWorldId: "Bad/Path", toWorldId: "https://example.com" });
  assert.equal(invalid.fromWorldId, "unknown-origin");
  assert.equal(invalid.toWorldId, "unknown-destination");
});

test("space worlds validate and hydrate every generator", () => {
  const world = makeSpaceWorld();
  const validation = validateSpaceWorld(world);
  assert.equal(validation.ok, true, validation.errors.join(", "));
  const hydrated = buildSpaceZone(world);
  assert.equal(hydrated.ok, true, hydrated.errors.join(", "));
  const zone = hydrated.zone;
  assert.equal(zone.worldId, world.worldId);
  assert.equal(zone.realm, "real-world");
  assert.equal(zone.starfield.count, 300);
  assert.equal(zone.stations.stations.length, 1);
  assert.equal(zone.warpCorridors.length, 1);
  assert.equal(zone.orbitalBodies.length, 1);
  assert.equal(zone.orbitalBodies[0].orbit.periodSeconds, 86400);
  assert.equal(zone.gravity.surfaceAcceleration, 1.62);
  assert.ok(zone.surface);
  assert.equal(zone.surface.landingPads.length, 1);
  assert.deepEqual(snapshotSpaceZone(zone), snapshotSpaceZone(buildSpaceZone(world).zone));
  assert.ok(describeSpaceZone(zone).includes("test-orbit"));

  const invalidCases = [
    makeSpaceWorld({ worldId: "fiction:space:test-orbit" }),
    makeSpaceWorld({ surface: { ...world.surface, style: "bioluminescent-alien" } }),
    makeSpaceWorld({ stations: [{ id: "test-station", realm: "fiction", orbitRadius: 100, periodSeconds: 100 }] }),
    makeSpaceWorld({ portals: [{ id: "test-station", position: [0, 0, 100], targetWorldId: "earth-launchpad" }] }),
    makeSpaceWorld({ surface: { ...world.surface, landingPads: [{ id: "pad-a", position: [0, 0], radius: 20 }, { id: "pad-b", position: [1, 1], radius: 20 }] } }),
    makeSpaceWorld({ description: "visit https://example.com" }),
    makeSpaceWorld({ contact: { wallet: "0xdeadbeefdeadbeef" } }),
    makeSpaceWorld({ spawn: { position: [999999, 0, 0], yaw: 0 } }),
    makeSpaceWorld({ warpCorridors: [] })
  ];
  for (const [index, invalid] of invalidCases.entries()) {
    const result = validateSpaceWorld(invalid);
    assert.equal(result.ok, false, `invalid case ${index} passed`);
    assert.ok(result.errors.length > 0);
    const failure = buildSpaceZone(invalid);
    assert.equal(failure.ok, false);
    assert.equal(failure.zone, null);
  }
});
