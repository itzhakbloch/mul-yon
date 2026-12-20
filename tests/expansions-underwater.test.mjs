import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createRng,
  fbm2D,
  fbm3D,
  normalizeSeed,
  valueNoise2D,
  valueNoise3D
} from "../public/src/biomes/rng.js";
import {
  DEFAULT_SCHOOL_PARAMS,
  FISH_SCHOOLING_VERSION,
  MAX_FISH_PER_SCHOOL,
  SPECIES_PALETTES,
  createFishSchool,
  describeFishSchool,
  getSchoolCentroid,
  getSpeciesPalette,
  stepFishSchool
} from "../public/src/biomes/fish-schooling.js";
import {
  SHIPWRECK_GENERATOR_VERSION,
  SHIPWRECK_STYLES,
  generateShipwreck,
  validateShipwreck
} from "../public/src/biomes/shipwreck-generator.js";
import {
  UNDERWATER_SCENE_VERSION,
  buildUnderwaterZone,
  createBubblePlumes,
  createFloraField,
  createSeafloorHeightfield,
  getDepthLighting,
  snapshotUnderwaterZone,
  validateUnderwaterWorld
} from "../public/src/biomes/underwater-scene.js";

const slopedTerrain = (x, z) => -20 + 0.05 * x - 0.03 * z;
const within = (value, min, max) => value >= min - 1e-9 && value <= max + 1e-9;

function makeWorld(overrides = {}) {
  return {
    version: 1,
    id: "test-reef",
    worldId: "real-world:ocean:test-reef",
    name: "Test Reef",
    description: "Fixture reef for deterministic hydration.",
    realm: "real-world",
    environment: "ocean",
    safeZone: true,
    dimensions: { width: 200, depth: 200, maxDepth: 40 },
    spawn: { position: [0, -6, 0], yaw: 0 },
    seafloor: { seed: 42, baseDepth: 30, amplitude: 5, resolution: 32 },
    submarineDock: {
      id: "test-dock",
      position: [0, -2, 20],
      radius: 4,
      surfacePortal: { targetWorldId: "greenpoint-1984" }
    },
    portals: [{ id: "test-return", position: [0, -3, 60], targetWorldId: "greenpoint-1984" }],
    wrecks: [
      { id: "test-wreck-a", seed: 7, style: "wooden-hull", position: [-60, -30] },
      { id: "test-wreck-b", seed: 8, style: "steel-freighter", position: [60, -40] }
    ],
    flora: { seed: 11, count: 30, kinds: ["kelp", "coral-fan"], minSpacing: 3 },
    fishSchools: [{ id: "test-school", species: "reef-silver", count: 12, seed: 5, position: [0, -8, 0] }],
    vents: [{ id: "test-vent", position: [20, -10], rate: 6, riseHeight: 6 }],
    structures: [{ id: "test-dome", kind: "research-dome", position: [40, -20, 20], radius: 3 }],
    pressureZones: [{ id: "test-pressure", minDepth: 25, maxDepth: 40, warning: "Hull stress rising" }],
    ...overrides
  };
}

test("mulberry32 is deterministic with bounded helpers", () => {
  const a = createRng(1234);
  const b = createRng(1234);
  const c = createRng(1235);
  const seqA = Array.from({ length: 32 }, () => a.next());
  const seqB = Array.from({ length: 32 }, () => b.next());
  const seqC = Array.from({ length: 32 }, () => c.next());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
  assert.ok(seqA.every(value => value >= 0 && value < 1));
  const rng = createRng(9);
  for (let i = 0; i < 200; i += 1) {
    assert.ok(within(rng.range(-4, 6), -4, 6));
    assert.ok([2, 3, 4].includes(rng.int(2, 4)));
  }
  assert.equal([..."abc"].includes(rng.pick([..."abc"])), true);
  assert.equal(rng.pick([]), undefined);
  const forkA = createRng(77).fork();
  const forkB = createRng(77).fork();
  assert.equal(forkA.seed, forkB.seed);
  assert.equal(forkA.next(), forkB.next());
  assert.equal(normalizeSeed(3.9), 3);
  assert.equal(normalizeSeed(NaN), 0);
  assert.equal(normalizeSeed("reef"), normalizeSeed("reef"));
  assert.notEqual(normalizeSeed("reef"), normalizeSeed("trench"));
});

test("value noise and fbm are deterministic and bounded", () => {
  for (const [seed, x, y, z] of [[1, 0.3, 1.7, 2.2], [99, -4.2, 6.5, -1.1], [5, 12.5, -3.25, 8]]) {
    const n2 = valueNoise2D(seed, x, y);
    assert.ok(n2 >= 0 && n2 <= 1);
    assert.equal(n2, valueNoise2D(seed, x, y));
    const n3 = valueNoise3D(seed, x, y, z);
    assert.ok(n3 >= 0 && n3 <= 1);
    assert.equal(n3, valueNoise3D(seed, x, y, z));
    assert.ok(fbm2D(seed, x, y) >= 0 && fbm2D(seed, x, y) <= 1);
    assert.ok(fbm3D(seed, x, y, z) >= 0 && fbm3D(seed, x, y, z) <= 1);
  }
  assert.ok(Math.abs(valueNoise2D(4, 2.5, 2.5) - valueNoise2D(4, 2.51, 2.5)) < 0.1, "noise is continuous");
  const different = [0, 1, 2, 3].some(step => valueNoise2D(4, step * 2.3, 1.1) !== valueNoise2D(5, step * 2.3, 1.1));
  assert.equal(different, true);
});

test("fish schools are seeded, bounded, and stable across thousands of ticks", () => {
  const schoolA = createFishSchool({ seed: 2026, count: 24, species: "reef-silver" });
  const schoolB = createFishSchool({ seed: 2026, count: 24, species: "reef-silver" });
  assert.equal(schoolA.version, FISH_SCHOOLING_VERSION);
  assert.equal(schoolA.count, 24);
  assert.deepEqual(schoolA, schoolB);
  assert.notDeepEqual(createFishSchool({ seed: 2027, count: 24 }), schoolA);
  assert.equal(createFishSchool({ count: 9999 }).count, MAX_FISH_PER_SCHOOL);
  const bounds = schoolA.bounds;
  const speedRange = [DEFAULT_SCHOOL_PARAMS.minSpeed, DEFAULT_SCHOOL_PARAMS.maxSpeed];

  let school = schoolA;
  for (let tick = 0; tick < 3000; tick += 1) {
    school = stepFishSchool(school, { current: { x: 0.1, y: 0, z: -0.05 } }, 0.05);
  }
  assert.equal(school.tick, 3000);
  for (const fish of school.fish) {
    for (const axis of ["x", "y", "z"]) {
      assert.ok(Number.isFinite(fish.position[axis]));
      assert.ok(within(fish.position[axis], bounds.min[axis], bounds.max[axis]), `${fish.id} escaped ${axis}`);
      assert.ok(Number.isFinite(fish.velocity[axis]));
    }
    const speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
    assert.ok(within(speed, speedRange[0], speedRange[1]), `${fish.id} speed ${speed}`);
  }
  let replay = schoolA;
  for (let tick = 0; tick < 3000; tick += 1) replay = stepFishSchool(replay, { current: { x: 0.1, y: 0, z: -0.05 } }, 0.05);
  assert.deepEqual(school, replay, "identical seeds replay exactly");
  const centroid = getSchoolCentroid(school);
  assert.ok(Number.isFinite(centroid.x));
  assert.ok(describeFishSchool(school).includes("tick 3000"));
});

test("predators push fish away and extreme currents cannot escape bounds", () => {
  const base = createFishSchool({ seed: 3, count: 1 });
  const single = {
    ...base,
    fish: [{ id: "prey", species: "reef-silver", position: { x: 0, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: -0.5 } }]
  };
  const fled = stepFishSchool(single, { predator: { x: 1, y: 0, z: 0 } }, 0.1);
  assert.ok(fled.fish[0].velocity.x < 0, "flees away from the predator");

  let pushed = createFishSchool({ seed: 8, count: 12 });
  for (let tick = 0; tick < 500; tick += 1) pushed = stepFishSchool(pushed, { current: { x: 1e6, y: -1e6, z: 1e6 } }, 0.1);
  for (const fish of pushed.fish) {
    for (const axis of ["x", "y", "z"]) {
      assert.ok(within(fish.position[axis], pushed.bounds.min[axis], pushed.bounds.max[axis]));
    }
  }
});

test("species palettes separate reef and fictional deep-sea life", () => {
  const reef = getSpeciesPalette("reef-parrot");
  const deep = getSpeciesPalette("deep-lantern");
  assert.equal(reef.realm, "real-world");
  assert.equal(deep.realm, "fiction");
  assert.equal(reef.glow, 0);
  assert.ok(deep.glow > 0.5);
  assert.deepEqual(getSpeciesPalette("unknown"), getSpeciesPalette("reef-silver"));
  assert.ok(Object.keys(SPECIES_PALETTES).length >= 6);
  const school = createFishSchool({ seed: 1, species: "deep-vampire" });
  assert.equal(school.palette.realm, "fiction");
});

test("shipwrecks are deterministic and seated on the seafloor for every part", () => {
  const spec = { id: "Sloped Wreck", seed: 42, style: "wooden-hull", position: [10, -5], heading: 0.7, terrainHeight: slopedTerrain };
  const wreck = generateShipwreck(spec);
  assert.equal(wreck.version, SHIPWRECK_GENERATOR_VERSION);
  assert.equal(wreck.id, "sloped-wreck");
  assert.ok(SHIPWRECK_STYLES.includes(wreck.style));
  assert.deepEqual(generateShipwreck(spec), wreck);
  assert.notDeepEqual(generateShipwreck({ ...spec, seed: 43 }), wreck);
  const validation = validateShipwreck(wreck, slopedTerrain);
  assert.equal(validation.ok, true, validation.errors.join(", "));

  const ids = new Set();
  for (const part of wreck.parts) {
    assert.equal(ids.has(part.id), false, `duplicate part ${part.id}`);
    ids.add(part.id);
    if (part.grounded) {
      assert.equal(part.position[1], slopedTerrain(part.position[0], part.position[2]));
    }
    const box = wreck.aabbs.find(entry => entry.partId === part.id);
    assert.ok(box);
    const cx = (box.min[0] + box.max[0]) / 2;
    const cz = (box.min[2] + box.max[2]) / 2;
    assert.ok(box.min[1] >= slopedTerrain(cx, cz) - 1e-9, `${part.id} sinks into the slope`);
  }
  for (const anchor of wreck.salvageAnchors) assert.equal(ids.has(anchor.id), false);
  assert.equal(wreck.salvageAnchors.length, 2);
  assert.equal(wreck.deckOpenings.length, 2);
  assert.ok(wreck.bounds.min[1] > -100 && wreck.bounds.max[1] > wreck.bounds.min[1]);
});

test("wreck styles differ and flat terrain seats every keel exactly", () => {
  const flat = generateShipwreck({ id: "flat-wreck", seed: 5, style: "steel-freighter", position: [0, 0], baseY: -12 });
  assert.equal(validateShipwreck(flat, () => -12).ok, true);
  for (const part of flat.parts.filter(entry => entry.grounded)) assert.equal(part.position[1], -12);
  assert.ok(flat.parts.some(part => part.kind === "wheelhouse"));
  assert.ok(flat.parts.some(part => part.kind === "funnel"));
  const wooden = generateShipwreck({ id: "wood-wreck", seed: 5, style: "wooden-hull", baseY: -12 });
  assert.equal(wooden.parts.some(part => part.kind === "wheelhouse"), false);
  assert.notDeepEqual(flat.parts.map(part => part.kind), wooden.parts.map(part => part.kind));

  const tampered = structuredClone(flat);
  tampered.parts.find(part => part.grounded).position[1] -= 5;
  const bad = validateShipwreck(tampered, () => -12);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some(error => error.includes("grounded") || error.includes("seafloor")));
  assert.equal(validateShipwreck(null).ok, false);
});

test("seafloor heightfields are seeded and amplitude-bounded", () => {
  const field = createSeafloorHeightfield({ seed: 77, width: 200, depth: 200, baseDepth: 30, amplitude: 6 });
  assert.equal(field.version, UNDERWATER_SCENE_VERSION);
  assert.equal(field.seed, 77);
  for (let x = -100; x <= 100; x += 10) {
    for (let z = -100; z <= 100; z += 10) {
      const y = field.heightAt(x, z);
      assert.ok(Number.isFinite(y));
      assert.ok(within(y, -36, -24), `height ${y} outside amplitude band`);
      assert.equal(y, field.heightAt(x, z));
    }
  }
  const other = createSeafloorHeightfield({ seed: 78, width: 200, depth: 200, baseDepth: 30, amplitude: 6 });
  assert.notEqual(field.heightAt(12, -7), other.heightAt(12, -7));
});

test("depth lighting darkens monotonically from turquoise to abyss", () => {
  assert.deepEqual(getDepthLighting(0).waterColor, [86, 196, 204]);
  assert.deepEqual(getDepthLighting(15).waterColor, [38, 132, 150]);
  assert.equal(getDepthLighting(15).lightLevel, 0.65);
  assert.deepEqual(getDepthLighting(-10), getDepthLighting(0));
  assert.deepEqual(getDepthLighting(500), getDepthLighting(90));
  assert.equal(getDepthLighting(0).zone, "sunlit");
  assert.equal(getDepthLighting(90).zone, "abyssal");
  let previous = getDepthLighting(0);
  for (let depth = 1; depth <= 100; depth += 1) {
    const current = getDepthLighting(depth);
    assert.ok(current.lightLevel <= previous.lightLevel + 1e-12, `light rose at ${depth}`);
    assert.ok(current.fogDensity >= previous.fogDensity - 1e-12, `fog fell at ${depth}`);
    assert.ok(current.causticsIntensity <= previous.causticsIntensity + 1e-12, `caustics rose at ${depth}`);
    for (let channel = 0; channel < 3; channel += 1) {
      assert.ok(current.waterColor[channel] <= previous.waterColor[channel], `channel ${channel} brightened at ${depth}`);
    }
    previous = current;
  }
});

test("flora is grounded, deterministic, and never overlaps", () => {
  const heightAt = (x, z) => -20 + Math.sin(x / 10) * 2 + Math.cos(z / 14);
  const spec = {
    seed: 9,
    count: 25,
    kinds: ["kelp", "coral-fan"],
    area: { width: 100, depth: 100 },
    minSpacing: 4,
    exclude: [{ position: [0, 0], radius: 20 }]
  };
  const field = createFloraField(spec, heightAt);
  assert.equal(field.count, 25);
  assert.deepEqual(createFloraField(spec, heightAt), field);
  for (const item of field.descriptors) {
    assert.equal(item.position[1], heightAt(item.position[0], item.position[2]));
    assert.ok(["kelp", "coral-fan"].includes(item.kind));
    assert.ok(item.shader.phase >= 0 && item.shader.amplitude > 0);
  }
  for (let i = 0; i < field.descriptors.length; i += 1) {
    for (let j = i + 1; j < field.descriptors.length; j += 1) {
      const a = field.descriptors[i];
      const b = field.descriptors[j];
      const distance = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
      assert.ok(distance >= a.radius + b.radius - 1e-9, `${a.id} overlaps ${b.id}`);
    }
    const item = field.descriptors[i];
    assert.ok(Math.hypot(item.position[0], item.position[2]) >= 20 + item.radius - 1e-9, "exclusion zone respected");
  }
});

test("bubble plumes sit on the seafloor and stay deterministic", () => {
  const heightAt = (x, z) => -25 + x * 0.01 + z * 0.02;
  const spec = { seed: 4, vents: [{ id: "vent-a", position: [5, -5], rate: 10, riseHeight: 8 }] };
  const plumes = createBubblePlumes(spec, heightAt);
  assert.equal(plumes.count, 1);
  assert.equal(plumes.plumes[0].position[1], heightAt(5, -5) + 0.2);
  assert.equal(plumes.plumes[0].bubbleCount, 30);
  assert.deepEqual(createBubblePlumes(spec, heightAt), plumes);
  const generated = createBubblePlumes({ seed: 6, count: 5 }, heightAt);
  assert.equal(generated.count, 5);
  assert.equal(new Set(generated.plumes.map(plume => plume.id)).size, 5);
});

test("world validation accepts a clean reef and rejects unsafe specs", () => {
  const world = makeWorld();
  const validation = validateUnderwaterWorld(world);
  assert.equal(validation.ok, true, validation.errors.join(", "));

  const badRealm = validateUnderwaterWorld(makeWorld({ worldId: "fiction:ocean:test-reef" }));
  assert.equal(badRealm.ok, false);
  assert.ok(badRealm.errors.some(error => error.includes("prefix")));

  const duplicate = validateUnderwaterWorld(makeWorld({
    portals: [{ id: "test-dock", position: [0, -3, 60], targetWorldId: "greenpoint-1984" }]
  }));
  assert.equal(duplicate.ok, false);
  assert.ok(duplicate.errors.some(error => error.includes("duplicate")));

  const overlap = validateUnderwaterWorld(makeWorld({
    wrecks: [{ id: "test-wreck-c", seed: 1, style: "wooden-hull", position: [0, 20] }]
  }));
  assert.equal(overlap.ok, false);
  assert.ok(overlap.errors.some(error => error.includes("overlaps")));

  const external = validateUnderwaterWorld(makeWorld({ description: "see https://example.com" }));
  assert.equal(external.ok, false);
  assert.ok(external.errors.some(error => error.includes("external URL")));

  const privateData = validateUnderwaterWorld(makeWorld({ contact: { email: "diver@example.com" } }));
  assert.equal(privateData.ok, false);
  assert.ok(privateData.errors.some(error => error.includes("private")));

  const floatingSpawn = validateUnderwaterWorld(makeWorld({ spawn: { position: [0, 5, 0], yaw: 0 } }));
  assert.equal(floatingSpawn.ok, false);

  const missingDock = validateUnderwaterWorld(makeWorld({ submarineDock: undefined }));
  assert.equal(missingDock.ok, false);
});

test("world hydration builds every subsystem deterministically", () => {
  const world = makeWorld();
  const first = buildUnderwaterZone(world);
  const second = buildUnderwaterZone(world);
  assert.equal(first.ok, true, first.errors.join(", "));
  assert.equal(second.ok, true);
  const zone = first.zone;
  assert.equal(zone.worldId, world.worldId);
  assert.equal(zone.realm, "real-world");
  assert.equal(zone.wrecks.length, 2);
  assert.equal(zone.wrecks[0].id, "test-wreck-a");
  assert.equal(zone.flora.count, 30);
  assert.equal(zone.bubbles.count, 1);
  assert.equal(zone.schools.length, 1);
  assert.equal(zone.schools[0].fish.length, 12);
  assert.equal(zone.lighting.ramp.length, 9);
  assert.equal(zone.dock.groundY, zone.heightfield.heightAt(0, 20));
  assert.equal(zone.portals[0].groundY, zone.heightfield.heightAt(0, 60));
  assert.deepEqual(snapshotUnderwaterZone(zone), snapshotUnderwaterZone(second.zone));

  const failed = buildUnderwaterZone(makeWorld({ realm: "fiction" }));
  assert.equal(failed.ok, false);
  assert.equal(failed.zone, null);
  assert.ok(failed.errors.length > 0);
});
