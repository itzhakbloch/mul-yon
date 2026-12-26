import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createRng } from "../public/src/biomes/rng.js";
import { buildUnderwaterZone } from "../public/src/biomes/underwater-scene.js";
import { buildSpaceZone } from "../public/src/biomes/space-scene.js";
import { rebaseToOrigin, float32Error, isFloat32Safe } from "../public/src/biomes/orbital-mechanics.js";
import {
  CAMERA_MODES,
  DEFAULT_CAMERA_RIG,
  createCameraRigState,
  getCameraModeProfile,
  normalizeCameraRigState,
  restoreCameraState,
  snapshotCameraState,
  stepCameraRig
} from "../public/src/core/camera/camera-rig.js";
import {
  createDroneCameraState,
  createMotionFeelState,
  createPhotoOrbitState,
  normalizeDroneCameraState,
  normalizeMotionFeelState,
  normalizePhotoOrbitState,
  restoreDroneCamera,
  restoreMotionFeel,
  restorePhotoOrbit,
  snapshotDroneCamera,
  snapshotMotionFeel,
  snapshotPhotoOrbit,
  stepDroneCamera,
  stepMotionFeel,
  stepPhotoOrbitCamera
} from "../public/src/core/camera/camera-modes-extra.js";
import {
  DEFAULT_SUBMARINE_PHYSICS,
  createSonarState,
  createSubmarineState,
  normalizeSubmarineState,
  restoreSubmarineState,
  snapshotSubmarineState,
  startSonarPing,
  stepSonar,
  stepSubmarine
} from "../public/src/vehicles/submarine-controller.js";
import {
  FLIGHT_REGIMES,
  LANDING_PHASES,
  SPACESHIP_MODES,
  createSpaceshipState,
  getRegimeSpeedCap,
  normalizeSpaceshipState,
  restoreSpaceshipState,
  snapshotSpaceshipState,
  stepSpaceship
} from "../public/src/vehicles/spaceship-controller.js";
import {
  createSpaceshipSystems,
  createSubmarineSystems,
  normalizeSpaceshipSystems,
  normalizeSubmarineSystems,
  restoreVehicleSystems,
  snapshotVehicleSystems,
  stepSpaceshipSystems,
  stepSubmarineSystems
} from "../public/src/expansion-systems/vehicle-systems.js";
import {
  acceptMission,
  createCartographyMap,
  createDiscoveryState,
  deserializeCartography,
  markCartographyVisited,
  normalizeDiscoveryState,
  recordMissionEvent,
  restoreDiscoveryState,
  serializeCartography,
  snapshotDiscoveryState
} from "../public/src/expansion-systems/discovery-missions.js";
import {
  createAudioCueState,
  normalizeAudioCueState,
  stepAudioCues
} from "../public/src/expansion-systems/audio-cues.js";
import { createFishSchool, stepFishSchool } from "../public/src/biomes/fish-schooling.js";
import { buildTerrainMesh, buildShipwreckMesh, buildKelpFrondMesh, buildFishBodyMesh, packFloraInstances, packFishInstances } from "../public/src/expansion-meshes/underwater-meshes.js";
import { buildLandingPadMarkerMesh, buildOrbitalStationMesh, buildPlanetPatchMesh, buildWarpTunnelMesh, packStarfieldVertices } from "../public/src/expansion-meshes/space-meshes.js";

const SEEDS = [1, 7, 42, 1337, 9001];

function assertFiniteDeep(value, label) {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `${label}: ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assertFiniteDeep(entry, `${label}[${index}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) assertFiniteDeep(entry, `${label}.${key}`);
  }
}

function within(value, min, max, epsilon = 1e-9) {
  return value >= min - epsilon && value <= max + epsilon;
}

test("camera rig survives 5 seeds x 5000 steps of rapid mode swaps", () => {
  for (const seed of SEEDS) {
    const rng = createRng(seed);
    let state = createCameraRigState({ mode: "third-person", anchor: { x: 0, y: 1.65, z: 0 } });
    for (let step = 0; step < 5000; step += 1) {
      const input = {
        look: { x: rng.range(-1e6, 1e6), y: rng.range(-1e6, 1e6) },
        zoom: rng.range(-1e6, 1e6),
        mode: step % 37 === 0 ? rng.pick(CAMERA_MODES) : undefined
      };
      const anchor = { x: Math.sin(step * 0.01 + seed) * 30, y: 1.65 + Math.sin(step * 0.02) * 2, z: Math.cos(step * 0.013) * 30 };
      const context = {
        anchor,
        lookTarget: step % 211 === 0 ? { x: 0, y: 2, z: 0 } : undefined,
        obstacles: step % 97 === 0
          ? [{ id: "wall", min: [anchor.x - 20, -5, anchor.z + 4], max: [anchor.x + 20, 20, anchor.z + 6] }]
          : []
      };
      state = stepCameraRig(state, input, context, rng.range(0, 0.5));
      assertFiniteDeep(state, `camera seed ${seed} step ${step}`);
      const profile = getCameraModeProfile(state.mode);
      assert.ok(within(state.pitch, profile.pitchMin, profile.pitchMax));
      assert.ok(within(state.zoom, DEFAULT_CAMERA_RIG.minZoom, DEFAULT_CAMERA_RIG.maxZoom));
      assert.ok(within(state.blend, 0, 1));
    }
  }
});

test("drone and photo cameras survive 5 seeds x 5000 steps of hostile input", () => {
  for (const seed of SEEDS) {
    const rng = createRng(seed + 100);
    const bounds = { min: [-100, -20, -100], max: [100, 60, 100] };
    const terrainHeightAt = (x, z) => -8 + Math.sin(x * 0.08) * 4 + Math.cos(z * 0.06) * 3;
    let drone = createDroneCameraState();
    let photo = createPhotoOrbitState();
    for (let step = 0; step < 5000; step += 1) {
      drone = stepDroneCamera(drone, {
        move: { forward: rng.range(-1, 1), strafe: rng.range(-1, 1), up: rng.range(-1, 1) },
        look: { x: rng.range(-1e6, 1e6), y: rng.range(-1e6, 1e6) },
        boost: rng.chance(0.2),
        slow: rng.chance(0.2)
      }, { bounds, terrainHeightAt, ceilingY: 50 }, rng.range(0, 0.4));
      assertFiniteDeep(drone, `drone seed ${seed} step ${step}`);
      assert.ok(within(drone.position[0], bounds.min[0] - 1, bounds.max[0] + 1));
      assert.ok(within(drone.position[2], bounds.min[2] - 1, bounds.max[2] + 1));
      assert.ok(drone.position[1] >= terrainHeightAt(drone.position[0], drone.position[2]) + 1.2 - 1e-9);
      assert.ok(drone.position[1] <= 50 + 1e-9);
      assert.ok(within(drone.pitch, -1.5, 1.5));

      photo = stepPhotoOrbitCamera(photo, { look: { x: rng.range(-1e6, 1e6), y: rng.range(-1e6, 1e6) }, zoom: rng.range(-1e6, 1e6) }, rng.range(0, 0.4));
      assertFiniteDeep(photo, `photo seed ${seed} step ${step}`);
      assert.ok(within(photo.distance, 2, 20));
      assert.ok(within(photo.fov, 20, 90));
      assert.ok(within(photo.pitch, -1.3, 1.3));
    }
  }
});

test("submarine survives 5000 steps with random seas, currents, and sonar contacts", () => {
  const contacts = Array.from({ length: 9 }, (_, index) => ({
    id: `contact-${index}`,
    kind: index % 2 === 0 ? "wreck" : "landmark",
    position: { x: (index - 4) * 14, y: -30, z: index * 8 }
  }));
  for (const seed of SEEDS) {
    const rng = createRng(seed + 200);
    let state = createSubmarineState({ y: -20 });
    let sonar = createSonarState();
    for (let step = 0; step < 5000; step += 1) {
      state = stepSubmarine(
        state,
        { throttle: rng.range(-1, 1), steer: rng.range(-1, 1), dive: rng.range(-1, 1) },
        { current: { x: rng.range(-2, 2), y: 0, z: rng.range(-2, 2) }, minY: -80, maxY: 0, safeZone: rng.chance(0.5) },
        rng.range(0, 0.3)
      );
      if (step % 100 === 0) sonar = startSonarPing(sonar);
      sonar = stepSonar(sonar, 0.1, contacts, { origin: { x: state.x, y: state.y, z: state.z } });
      assertFiniteDeep(state, `submarine seed ${seed} step ${step}`);
      assertFiniteDeep(sonar, `sonar seed ${seed} step ${step}`);
      assert.ok(within(state.y, -80, 0));
      assert.ok(within(state.pitch, -1.2, 1.2));
      assert.ok(within(state.roll, -1.2, 1.2));
      assert.ok(within(state.forwardSpeed, -DEFAULT_SUBMARINE_PHYSICS.maxReverseSpeed, DEFAULT_SUBMARINE_PHYSICS.maxForwardSpeed));
      assert.ok(within(state.verticalSpeed, -DEFAULT_SUBMARINE_PHYSICS.maxVerticalSpeed, DEFAULT_SUBMARINE_PHYSICS.maxVerticalSpeed));
      assert.ok(within(state.pressure, 0, 1));
      assert.ok(within(state.hullIntegrity, 0, 1));
      for (let index = 1; index < sonar.echoes.length; index += 1) {
        assert.ok(sonar.echoes[index].distance >= sonar.echoes[index - 1].distance, "echoes stay sorted");
      }
    }
  }
});

test("spaceship quaternion drift stays below 1e-5 across 5000 steps per seed", () => {
  let maxDrift = 0;
  for (const seed of SEEDS) {
    const rng = createRng(seed + 300);
    let state = createSpaceshipState({ mode: "assisted" });
    for (let step = 0; step < 5000; step += 1) {
      const regime = rng.pick(FLIGHT_REGIMES);
      state = stepSpaceship(
        state,
        {
          pitch: rng.range(-1, 1),
          yaw: rng.range(-1, 1),
          roll: rng.range(-1, 1),
          throttle: rng.range(-1, 1),
          brake: rng.chance(0.2) ? 1 : 0,
          boost: rng.chance(0.2) ? 1 : 0,
          landingRequest: rng.chance(0.05),
          mode: step % 50 === 0 ? rng.pick(SPACESHIP_MODES) : undefined
        },
        {
          regime,
          gravity: { x: rng.range(-2, 2), y: rng.range(-12, 2), z: rng.range(-2, 2) },
          atmosphereDensity: rng.range(0, 1),
          pad: step % 173 === 0 ? { id: "pad-fuzz", kind: "pad", position: { x: 0, y: 0, z: 0 }, radius: 10 } : undefined
        },
        rng.range(0, 0.4)
      );
      assertFiniteDeep(state, `spaceship seed ${seed} step ${step}`);
      const norm = Math.hypot(state.orientation.x, state.orientation.y, state.orientation.z, state.orientation.w);
      maxDrift = Math.max(maxDrift, Math.abs(norm - 1));
      assert.ok(within(state.boostEnergy, 0, 1));
      assert.ok(within(state.heat, 0, 1));
      assert.ok(LANDING_PHASES.includes(state.landing.phase));
      const speed = Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
      assert.ok(speed <= getRegimeSpeedCap(state.regime) + 1e-6, `speed ${speed} over cap ${state.regime}`);
    }
  }
  assert.ok(maxDrift < 1e-5, `quaternion drift ${maxDrift}`);
});

test("fish schooling stays bounded and conserves the school for 3000 ticks", () => {
  for (const seed of [1, 7, 42]) {
    const rng = createRng(seed + 400);
    let school = createFishSchool({ seed, count: 32, species: seed % 2 === 0 ? "deep-lantern" : "reef-silver" });
    for (let tick = 0; tick < 3000; tick += 1) {
      const environment = tick % 50 === 0
        ? {
            predator: { x: rng.range(-12, 12), y: rng.range(-4, 4), z: rng.range(-12, 12) },
            current: { x: rng.range(-0.6, 0.6), y: 0, z: rng.range(-0.6, 0.6) }
          }
        : {};
      school = stepFishSchool(school, environment, 0.05);
    }
    assert.equal(school.tick, 3000);
    assert.equal(school.count, 32, "school size is conserved");
    assert.equal(school.fish.length, 32);
    for (const fish of school.fish) {
      assertFiniteDeep(fish, `fish ${seed}/${fish.id}`);
      for (const axis of ["x", "y", "z"]) {
        assert.ok(within(fish.position[axis], school.bounds.min[axis], school.bounds.max[axis]), `${fish.id} escaped ${axis}`);
      }
      const speed = Math.hypot(fish.velocity.x, fish.velocity.y, fish.velocity.z);
      assert.ok(within(speed, school.params.minSpeed, school.params.maxSpeed));
    }
  }
  let replay = createFishSchool({ seed: 7, count: 32, species: "reef-silver" });
  let expected = createFishSchool({ seed: 7, count: 32, species: "reef-silver" });
  const rngA = createRng(407);
  const rngB = createRng(407);
  for (let tick = 0; tick < 3000; tick += 1) {
    const environmentA = tick % 50 === 0 ? { predator: { x: rngA.range(-12, 12), y: rngA.range(-4, 4), z: rngA.range(-12, 12) } } : {};
    const environmentB = tick % 50 === 0 ? { predator: { x: rngB.range(-12, 12), y: rngB.range(-4, 4), z: rngB.range(-12, 12) } } : {};
    replay = stepFishSchool(replay, environmentA, 0.05);
    expected = stepFishSchool(expected, environmentB, 0.05);
  }
  assert.deepEqual(replay, expected, "same seed and inputs replay exactly");
});

test("origin rebasing keeps 1,000,000-unit scenes float32-precise", () => {
  const origin = { x: 1000000.53, y: 5.25, z: -1000000.17 };
  assert.ok(float32Error(origin.x) > 0.01, "raw world coordinate is not float32-safe");
  const points = Array.from({ length: 7 }, (_, index) => ({
    id: `point-${index}`,
    position: [origin.x + (index - 3) * 700.25, origin.y + index * 10.5, origin.z - (index - 3) * 400.5]
  }));
  const rebased = rebaseToOrigin(origin, points);
  assert.equal(rebased.points.length, 7);
  rebased.points.forEach((point, index) => {
    const expected = [(index - 3) * 700.25, index * 10.5, -(index - 3) * 400.5];
    assert.ok(Math.abs(point.local.x - expected[0]) < 1e-6);
    assert.ok(Math.abs(point.local.y - expected[1]) < 1e-6);
    assert.ok(Math.abs(point.local.z - expected[2]) < 1e-6);
    for (const axis of ["x", "y", "z"]) {
      assert.equal(isFloat32Safe(point.local[axis]), true);
      assert.ok(float32Error(point.local[axis]) < 0.01, `float32 local error ${float32Error(point.local[axis])}`);
    }
  });
});

test("mesh budgets stay inside a mobile envelope for all 11 worlds", async () => {
  const files = [
    "../public/worlds/real-world/ocean/harbor-reef-dive.json",
    "../public/worlds/fiction/deep-sea/abyssal-trench.json",
    "../public/worlds/real-world/space/solar-orbit.json",
    "../public/worlds/real-world/space/lunar-base.json",
    "../public/worlds/fiction/space/kepler-outpost.json",
    "../public/worlds/real-world/ocean/coral-atoll-lagoon.json",
    "../public/worlds/fiction/deep-sea/sunken-arch-sanctuary.json",
    "../public/worlds/real-world/space/mars-jezero-outpost.json",
    "../public/worlds/real-world/space/saturn-ring-station.json",
    "../public/worlds/fiction/space/europa-ice-citadel.json",
    "../public/worlds/fiction/space/amber-nebula-relay.json"
  ];
  const report = [];
  for (const relative of files) {
    const world = JSON.parse(await readFile(new URL(relative, import.meta.url), "utf8"));
    let vertices = 0;
    let triangles = 0;
    let points = 0;
    if (world.environment === "ocean") {
      const zone = buildUnderwaterZone(world).zone;
      const terrain = buildTerrainMesh(zone.heightfield, { segments: 16 });
      vertices += terrain.vertexCount;
      triangles += terrain.triangleCount;
      for (const wreck of zone.wrecks) {
        const mesh = buildShipwreckMesh(wreck);
        vertices += mesh.vertexCount;
        triangles += mesh.triangleCount;
      }
      const kelp = buildKelpFrondMesh();
      triangles += zone.flora.count * kelp.triangleCount;
      for (const school of zone.schools) {
        triangles += school.count * buildFishBodyMesh(school.species).triangleCount;
      }
    } else {
      const zone = buildSpaceZone(world).zone;
      const stars = packStarfieldVertices(zone.starfield);
      points += stars.count;
      const station = buildOrbitalStationMesh();
      triangles += zone.stations.stations.length * station.triangleCount;
      vertices += zone.stations.stations.length * station.vertexCount;
      for (const corridor of zone.warpCorridors) {
        const tunnel = buildWarpTunnelMesh(corridor);
        triangles += tunnel.triangleCount;
        vertices += tunnel.vertexCount;
      }
      if (zone.surface) {
        const patch = buildPlanetPatchMesh(zone.surface, { segments: 10 });
        vertices += patch.vertexCount;
        triangles += patch.triangleCount;
        const marker = buildLandingPadMarkerMesh({ radius: 6 });
        triangles += zone.surface.landingPads.length * marker.triangleCount;
        vertices += zone.surface.landingPads.length * marker.vertexCount;
      }
    }
    assert.ok(triangles < 150000, `${world.id} triangle budget ${triangles}`);
    assert.ok(vertices < 250000, `${world.id} vertex budget ${vertices}`);
    report.push({ worldId: world.id, realm: world.realm, vertices, triangles, points });
  }
  assert.equal(report.length, 11);
  assert.ok(report.every(entry => entry.vertices >= 0 && entry.triangles >= 0));
});

test("every stateful module round-trips through JSON snapshots", () => {
  for (const seed of [3, 21, 88]) {
    const rng = createRng(seed + 500);
    const roundTrip = (label, state, snapshot, restore, normalize) => {
      const snap = snapshot(state);
      const json = JSON.parse(JSON.stringify(snap));
      assert.deepEqual(json, snap, `${label}: snapshot is JSON-safe`);
      assert.deepEqual(restore(json), normalize(state), `${label}: restore mismatch`);
    };

    let camera = createCameraRigState({ mode: "third-person", anchor: { x: 1, y: 2, z: 3 } });
    camera = stepCameraRig(camera, { look: { x: rng.range(-500, 500), y: rng.range(-500, 500) } }, { anchor: { x: 1, y: 2, z: 3 } }, 0.05);
    camera = stepCameraRig(camera, { mode: "overhead" }, { anchor: { x: 1, y: 2, z: 3 } }, 0.05);
    roundTrip("camera", camera, snapshotCameraState, restoreCameraState, normalizeCameraRigState);

    const drone = stepDroneCamera(createDroneCameraState(), { move: { forward: 1 }, look: { x: 20, y: 5 } }, {}, 0.05);
    roundTrip("drone", drone, snapshotDroneCamera, restoreDroneCamera, normalizeDroneCameraState);
    const photo = stepPhotoOrbitCamera(createPhotoOrbitState(), { zoom: 3, look: { x: 5 } }, 0.05);
    roundTrip("photo", photo, snapshotPhotoOrbit, restorePhotoOrbit, normalizePhotoOrbitState);
    const feel = stepMotionFeel(createMotionFeelState(), { kind: "submarine", verticalSpeed: 1.2 }, 0.05);
    roundTrip("feel", feel, snapshotMotionFeel, restoreMotionFeel, normalizeMotionFeelState);

    let sub = createSubmarineState({ y: -18 });
    sub = stepSubmarine(sub, { throttle: 0.7, steer: 0.3, dive: -0.2 }, { current: { x: 0.2 }, maxY: 0 }, 0.05);
    roundTrip("submarine", sub, snapshotSubmarineState, restoreSubmarineState, normalizeSubmarineState);

    let ship = createSpaceshipState({ mode: "inertial" });
    ship = stepSpaceship(ship, { pitch: 0.4, yaw: -0.2, roll: 0.5, throttle: 0.8, boost: 1 }, { atmosphereDensity: 0.3, gravity: { y: -3 } }, 0.05);
    roundTrip("spaceship", ship, snapshotSpaceshipState, restoreSpaceshipState, normalizeSpaceshipState);

    const subSystems = stepSubmarineSystems(createSubmarineSystems({ battery: 0.4, oxygen: 0.3 }), { thrust: 1, sonar: true }, { depth: 80, maxDepth: 140 }, 0.1);
    roundTrip("submarine-systems", subSystems, snapshotVehicleSystems, restoreVehicleSystems, normalizeSubmarineSystems);
    const shipSystems = stepSpaceshipSystems(createSpaceshipSystems({ fuel: 0.4 }), { throttle: 1, boost: true }, { atmosphereDensity: 0.8, speed: 40 }, 0.1);
    roundTrip("spaceship-systems", shipSystems, snapshotVehicleSystems, restoreVehicleSystems, normalizeSpaceshipSystems);

    let discovery = acceptMission(createDiscoveryState(), "scan-harbor-tugboat");
    discovery = recordMissionEvent(discovery, { kind: "scan", targetId: "harbor-tugboat" });
    roundTrip("discovery", discovery, snapshotDiscoveryState, restoreDiscoveryState, normalizeDiscoveryState);

    const audio = stepAudioCues(createAudioCueState(), { environment: "ocean", depth: 40, speed: 3 }, 0.05);
    roundTrip("audio", audio, value => JSON.parse(JSON.stringify(value)), normalizeAudioCueState, normalizeAudioCueState);

    let cartography = createCartographyMap({ width: 24, height: 24, cellSize: 2, origin: [-24, -24], landmarks: [{ id: "beacon", position: [0, 0] }] });
    cartography = markCartographyVisited(cartography, [rng.range(-20, 20), rng.range(-20, 20)], 2);
    const serialized = serializeCartography(cartography);
    assert.deepEqual(deserializeCartography(serialized), cartography, "cartography round-trip");

    const school = stepFishSchool(createFishSchool({ seed, count: 12 }), {}, 0.05);
    assert.deepEqual(JSON.parse(JSON.stringify(school)), school, "fish school JSON round-trip");
  }
});
