import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { createSpaceSceneAdapter } from "../public/src/three/space-scene-adapter.js";
import {
  createDefaultPortalPolicy,
  createPortalPolicy,
  createPortalRegistry,
  inferRealmFromTarget,
  normalizeSpacePortalList,
  resolvePortalTarget
} from "../public/src/three/space-portals.js";
import {
  isExpansionWorld,
  isRenderableExpansionWorld,
  resolveTravelTarget
} from "../public/src/three/portal-normalizer.js";
import { resolveWorldRegistry } from "../public/src/world-registry.js";

const ROOT = process.cwd();

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), "utf8"));
}

const solarData = readJson("public/worlds/real-world/space/solar-orbit.json");

function makeCanvasMock() {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillText() {},
    translate() {},
    rotate() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData() {}
  };
  return {
    width: 0,
    height: 0,
    getContext(kind) {
      return kind === "2d" ? ctx : null;
    }
  };
}

function withCanvasDocument(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    return fn();
  } finally {
    globalThis.document = previous;
  }
}

function collectDisposableEvents(scene) {
  const resources = new Set();
  const addMaterial = material => {
    if (!material || typeof material !== "object") return;
    if (typeof material.dispose === "function") resources.add(material);
    const texKeys = [
      "map", "alphaMap", "aoMap", "bumpMap", "displacementMap", "emissiveMap",
      "envMap", "lightMap", "metalnessMap", "normalMap", "roughnessMap", "clearcoatMap",
      "specularMap", "gradientMap", "matcap"
    ];
    for (const key of texKeys) {
      if (material[key] && typeof material[key].dispose === "function") resources.add(material[key]);
    }
    if (material.uniforms) {
      for (const uniform of Object.values(material.uniforms)) {
        const value = uniform && uniform.value;
        if (value && typeof value.dispose === "function") resources.add(value);
      }
    }
  };
  scene.traverse(node => {
    if (node.geometry && typeof node.geometry.dispose === "function") resources.add(node.geometry);
    if (Array.isArray(node.material)) for (const mat of node.material) addMaterial(mat);
    else if (node.material) addMaterial(node.material);
    if (node.isInstancedMesh && typeof node.dispose === "function") resources.add(node);
  });
  const disposed = new Set();
  for (const resource of resources) {
    resource.addEventListener("dispose", () => disposed.add(resource));
  }
  return { resources, disposed };
}

function makeSyntheticWorld() {
  return {
    version: 1,
    id: "synthetic-orbit",
    worldId: "fiction:space:synthetic-orbit",
    name: "Synthetic Orbital Laboratory",
    realm: "fiction",
    environment: "space",
    safeZone: true,
    dimensions: { radius: 50000, verticalRange: 20000 },
    spawn: { position: [0, 0, 0], yaw: 0 },
    starfield: { seed: 2002, count: 320, radius: 3000 },
    orbitalBodies: [
      {
        id: "primary",
        kind: "planet",
        mu: 1000000000,
        radius: 5000,
        orbit: { semiMajorAxis: 5000, eccentricity: 0.1, periodSeconds: 12000, phaseAtEpoch: 0.4, inclination: 0.15 }
      },
      {
        id: "companion",
        kind: "moon",
        parentId: "primary",
        mu: 1000000,
        radius: 1000,
        orbit: { semiMajorAxis: 4000, eccentricity: 0.2, periodSeconds: 9000, phaseAtEpoch: 0.5, inclination: 0.2 }
      },
      {
        id: "boronce",
        kind: "gas-giant",
        mu: 50000000,
        radius: 900,
        orbit: { semiMajorAxis: 8000, eccentricity: 0, periodSeconds: 15000, phaseAtEpoch: 1.0, inclination: 0.3 },
        rings: [
          { inner: 260, outer: 420, seed: 9001, palette: "amber", tint: 0xffd9a0, opacity: 0.9 },
          { inner: 440, outer: 560, seed: 9002, palette: "dust", tint: 0xb9a78f, opacity: 0.65 }
        ]
      }
    ],
    stations: [
      {
        id: "relay-hub",
        kind: "station",
        orbitRadius: 2000,
        periodSeconds: 7200,
        phaseAtEpoch: 0.4,
        inclination: 0.15,
        realm: "fiction",
        color: [180, 220, 255]
      }
    ],
    warpCorridors: [
      { id: "warp-home", fromWorldId: "synthetic-orbit", toWorldId: "synthetic-destination", seed: 5, durationSeconds: 4 }
    ],
    portals: [
      {
        id: "synthetic-gate",
        label: "Synthetic gate",
        position: [300, 50, -200],
        targetWorldId: "fiction:space:synthetic-destination",
        targetRealm: "fiction",
        color: 0x9dffd0,
        radius: 26,
        gated: false
      }
    ],
    spaceLayout: {
      planet: {
        worldAnchor: [-300, -700, -1800],
        radius: 420,
        visualOrbitScale: 0.15,
        axialTilt: 0.4
      },
      moon: {
        worldAnchor: [600, 300, -2200],
        radius: 160,
        visualOrbitScale: 0.15,
        spinSpeed: 0.006
      },
      gasGiant: {
        worldAnchor: [-1800, 600, -2800],
        radius: 240,
        axialTilt: 0.5,
        tiltX: 0.5,
        tiltZ: 0.3,
        visualOrbitScale: 0.1,
        spinSpeed: 0.05
      },
      asteroidBelt: {
        center: [200, 80, -400],
        innerRadius: 300,
        outerRadius: 520,
        heightSpread: 50,
        flatten: 0.6,
        seed: 777,
        count: 96
      },
      station: {
        worldAnchor: [40, 20, -120],
        visualOrbitScale: 0.35
      },
      star: {
        haloColor: 0x9fc8ff,
        coreColor: 0xe8f4ff,
        haloScale: 900,
        coreScale: 300,
        distance: 3600
      },
      comet: {
        startX: -300,
        driftX: 500,
        driftZ: 200,
        baseY: 220,
        baseZ: -1000,
        frequency: 0.07
      },
      nebulaSprites: [
        { position: [-800, 400, -2000], scale: [900, 600], color: 0x5f4bd8, opacity: 0.2 }
      ]
    }
  };
}

function createAdapter(data, options = {}) {
  const { transitions, ...adapterOptions } = options;
  return withCanvasDocument(() => createSpaceSceneAdapter({
    THREE,
    data,
    actions: {
      showInteractionMessage() {},
      transitionThroughPortal(portal) {
        transitions?.push(portal);
      }
    },
    ...adapterOptions
  }));
}

test("space data-driven: solar-orbit default layout matches the original anchors, rings, belt, and beacons", () => {
  const adapter = createAdapter(solarData);
  try {
    const { scene } = adapter;
    const diagnostics = adapter.getDiagnostics();

    assert.equal(diagnostics.counts.bodies, 2);
    assert.equal(diagnostics.counts.stations, 1);
    assert.equal(diagnostics.counts.gasGiants, 1);
    assert.equal(diagnostics.counts.ringBands, 3);
    assert.equal(diagnostics.counts.asteroids, 180);
    assert.equal(diagnostics.counts.portals, 4);
    assert.equal(diagnostics.counts.nebulaSprites, 4);
    assert.equal(diagnostics.counts.probeComets, 1);
    assert.equal(diagnostics.layerDetails.cloudSwirls, 28);
    assert.equal(diagnostics.layerDetails.cityClusters, 46);
    assert.equal(diagnostics.layerDetails.lunarRays, 18);

    assert.deepEqual(scene.getObjectByName("planet-earth").position.toArray(), [-640, -980, -2450]);
    assert.deepEqual(scene.getObjectByName("planet-moon").position.toArray(), [760, 420, -2400]);
    assert.deepEqual(scene.getObjectByName("ringed-gas-giant").position.toArray(), [-1700, 520, -3100]);
    assert.deepEqual(scene.getObjectByName("orbital-station-alpha").position.toArray(), [18, 10, -68]);

    const ringGroup = scene.getObjectByName("gas-giant-ring-bands");
    assert.equal(ringGroup.children.length, 3);
    assert.deepEqual(
      ringGroup.children.map(ring => [ring.geometry.parameters.innerRadius, ring.geometry.parameters.outerRadius]),
      [[152, 206], [214, 312], [326, 384]]
    );

    const belt = scene.getObjectByName("asteroid-belt");
    assert.ok(belt?.isInstancedMesh);
    assert.equal(belt.count, 180);

    const sun = scene.getObjectByName("solar-corona");
    assert.equal(sun.children[0].scale.x, 1400);
    assert.equal(sun.children[1].scale.x, 430);

    const beacon = scene.getObjectByName("portal-beacon-solar-to-lunar");
    assert.ok(beacon);
    assert.deepEqual(beacon.position.toArray(), [110, 24, -210]);
    const lunarPortal = adapter.getPortals().find(portal => portal.id === "solar-to-lunar");
    assert.ok(lunarPortal);
    assert.equal(lunarPortal.state, "active");
    assert.deepEqual(lunarPortal.declaredPosition, [0, 0, 1800]);
    const fantasyPortal = adapter.getPortals().find(portal => portal.id === "solar-to-fantasy-454");
    assert.ok(fantasyPortal, "solar-orbit exposes the Fantasy 454 Sanctuary portal");
    assert.equal(fantasyPortal.targetWorldId, "fantasy-454");

    const webgl1Portal = adapter.getPortals().find(portal => portal.id === "solar-to-brooklyn-webgl1");
    assert.ok(webgl1Portal, "solar-orbit exposes the Classic Brooklyn WebGL 1 portal");
    assert.equal(webgl1Portal.state, "active");
    assert.equal(webgl1Portal.targetWorldId, "atlantic-ave");
    assert.deepEqual(webgl1Portal.declaredPosition, [0, 0, 3000]);
    assert.equal(solarData.portals.some(portal => portal.id === "solar-to-brooklyn-webgl1"), false, "source data stays unmutated");
  } finally {
    adapter.dispose();
  }
});

test("space data-driven: synthetic config builds different bodies, rings, station, belt, star, and portal", () => {
  const data = makeSyntheticWorld();
  const transitions = [];
  const adapter = createAdapter(data, { transitions, portalPolicy: { allowWorldIds: ["fiction:space:synthetic-destination"] } });
  try {
    const { scene } = adapter;
    const diagnostics = adapter.getDiagnostics();

    assert.equal(diagnostics.counts.bodies, 3);
    assert.equal(diagnostics.counts.stations, 1);
    assert.equal(diagnostics.counts.gasGiants, 1);
    assert.equal(diagnostics.counts.ringBands, 2);
    assert.equal(diagnostics.counts.asteroids, 96);
    assert.equal(diagnostics.counts.portals, 1);

    assert.deepEqual(diagnostics.layout.planet.worldAnchor, { x: -300, y: -700, z: -1800 });
    assert.equal(diagnostics.layout.planet.radius, 420);
    assert.equal(diagnostics.layout.moon.radius, 160);
    assert.deepEqual(diagnostics.layout.moon.worldAnchor, { x: 600, y: 300, z: -2200 });
    assert.equal(diagnostics.layout.gasGiant.radius, 240);
    assert.equal(diagnostics.layout.gasGiant.ringBands, 2);
    assert.equal(diagnostics.layout.station.id, "relay-hub");
    assert.deepEqual(diagnostics.layout.station.worldAnchor, { x: 40, y: 20, z: -120 });
    assert.equal(diagnostics.layout.asteroidBelts[0].count, 96);
    assert.deepEqual(diagnostics.layout.asteroidBelts[0].center, { x: 200, y: 80, z: -400 });
    assert.equal(diagnostics.layout.star.haloScale, 900);
    assert.equal(diagnostics.layout.comet.frequency, 0.07);

    const planet = scene.getObjectByName("planet-primary");
    const moon = scene.getObjectByName("planet-companion");
    const gas = scene.getObjectByName("ringed-boronce");
    const station = scene.getObjectByName("relay-hub");
    const belt = scene.getObjectByName("asteroid-belt");
    const beacon = scene.getObjectByName("portal-beacon-synthetic-gate");
    assert.ok(planet && moon && gas && station && belt && beacon, "synthetic objects exist");

    assert.equal(planet.children[0].geometry.parameters.radius, 420);
    assert.equal(moon.geometry.parameters.radius, 160);
    assert.equal(gas.getObjectByName("gas-giant-core").geometry.parameters.radius, 240);

    const ringGroup = gas.getObjectByName("gas-giant-ring-bands");
    assert.equal(ringGroup.children.length, 2);
    assert.deepEqual(
      ringGroup.children.map(ring => [ring.geometry.parameters.innerRadius, ring.geometry.parameters.outerRadius]),
      [[260, 420], [440, 560]]
    );
    assert.match(ringGroup.children[0].name, /amber/);
    assert.match(ringGroup.children[1].name, /dust/);

    assert.equal(belt.count, 96);
    assert.deepEqual(station.position.toArray(), [40, 20, -120]);
    assert.deepEqual(planet.position.toArray(), [-300, -700, -1800]);
    assert.deepEqual(moon.position.toArray(), [600, 300, -2200]);
    assert.deepEqual(beacon.position.toArray(), [300, 50, -200]);
    assert.ok(Math.abs(beacon.scale.x - 26 / 9) < 1e-9, "portal radius scales the beacon");

    const sun = scene.getObjectByName("solar-corona");
    assert.equal(sun.children[0].scale.x, 900);
    assert.equal(sun.children[1].scale.x, 300);
    assert.equal(sun.children[0].material.color.getHex(), 0x9fc8ff);
    assert.equal(sun.children[1].material.color.getHex(), 0xe8f4ff);

    const nebula = scene.getObjectByName("nebula-glow");
    assert.equal(nebula.children.length, 1);
    assert.deepEqual(nebula.children[0].position.toArray(), [-800, 400, -2000]);

    assert.equal(diagnostics.portals[0].state, "active");
    assert.equal(diagnostics.portals[0].targetRealm, "fiction");
    assert.deepEqual(diagnostics.portals[0].position, [300, 50, -200]);
    assert.equal(diagnostics.portals[0].radius, 26);
    assert.equal(diagnostics.portals[0].color, 0x9dffd0);

    const nearby = adapter.getNearbyPortals([300, 50, -200], 10);
    assert.equal(nearby.length, 1);
    assert.equal(nearby[0].id, "synthetic-gate");

    const before = {
      planet: planet.position.clone(),
      moon: moon.position.clone(),
      gas: gas.position.clone()
    };
    for (let i = 0; i < 200; i += 1) adapter.update(0.05, 0, {});
    assert.notDeepEqual(moon.position.toArray(), before.moon.toArray(), "moon orbit follows config");
    assert.notDeepEqual(gas.position.toArray(), before.gas.toArray(), "gas giant orbit follows config");
    assert.deepEqual(planet.position.toArray(), before.planet.toArray(), "planet stays at its configured anchor");
  } finally {
    adapter.dispose();
  }
});

test("space portals: validation, realm separation, policy refusal, deterministic proximity, and no allowlist mutation", () => {
  const valid = normalizeSpacePortalList([
    {
      id: "gate",
      label: "Gate",
      position: [1, 2, 3],
      targetWorldId: "fiction:space:destination",
      targetRealm: "fiction",
      radius: 18,
      color: [157, 255, 208],
      gated: false
    },
    {
      id: "legacy-shape",
      position3D: [4, 5, 6],
      targetRef: "real-world:space:solar-orbit",
      targetRealmType: "real-world"
    }
  ], { sourceRealmType: "fiction" });
  assert.equal(valid.ok, true, valid.errors.join("; "));
  assert.equal(valid.portals.length, 2);
  assert.deepEqual(valid.portals[0].position, [1, 2, 3]);
  assert.equal(valid.portals[0].radius, 18);
  assert.equal(valid.portals[0].color, 0x9dffd0);
  assert.equal(valid.portals[0].targetRealm, "fiction");
  assert.deepEqual(valid.portals[1].position, [4, 5, 6]);
  assert.equal(valid.portals[1].targetWorldId, "real-world:space:solar-orbit");

  const twoD = normalizeSpacePortalList([
    { id: "flat", position: [7, 8], targetWorldId: "fiction:space:destination" }
  ], { sourceRealmType: "fiction" });
  assert.equal(twoD.ok, true);
  assert.deepEqual(twoD.portals[0].position, [7, 0, 8]);

  const invalidCases = [
    { id: "no-target", position: [0, 0, 0] },
    { id: "bad-position", position: [0, 0, 0, 0], targetWorldId: "fiction:space:destination" },
    { id: "bad-radius", position: [0, 0, 0], targetWorldId: "fiction:space:destination", radius: 0 },
    { id: "bad-color", position: [0, 0, 0], targetWorldId: "fiction:space:destination", color: "not-a-color" },
    { id: "bad-gated", position: [0, 0, 0], targetWorldId: "fiction:space:destination", gated: "yes" },
    {
      id: "realm-mismatch",
      position: [0, 0, 0],
      targetWorldId: "real-world:ocean:coral-atoll-lagoon",
      targetRealm: "fiction"
    }
  ];
  for (const entry of invalidCases) {
    const result = normalizeSpacePortalList([entry], { sourceRealmType: "fiction" });
    assert.equal(result.ok, false, `expected rejection: ${entry.id}`);
    assert.ok(result.errors.length > 0);
  }
  assert.equal(normalizeSpacePortalList("nope").ok, false);

  const duplicates = normalizeSpacePortalList([
    { id: "dup", position: [0, 0, 0], targetWorldId: "fiction:space:destination" },
    { id: "dup", position: [1, 1, 1], targetWorldId: "fiction:space:destination" }
  ], { sourceRealmType: "fiction" });
  assert.equal(duplicates.ok, false);
  assert.ok(duplicates.errors.some(error => error.includes("duplicate portal id")));

  const defaultPolicy = createDefaultPortalPolicy();
  const allowSnapshot = [...defaultPolicy.allowWorldIds].sort();
  const gatedSnapshot = [...defaultPolicy.gatedWorldIds].sort();

  const registry = createPortalRegistry(
    normalizeSpacePortalList([
      { id: "solar", position: [0, 0, 0], targetWorldId: "real-world:space:solar-orbit" },
      { id: "coral", position: [10, 0, 0], targetWorldId: "real-world:ocean:coral-atoll-lagoon" },
      { id: "mystery", position: [30, 0, 0], targetWorldId: "fiction:space:unlisted-destination" },
      { id: "cross", position: [40, 0, 0], targetWorldId: "real-world:ocean:harbor-reef-dive" }
    ], { sourceRealmType: "real-world" }).portals,
    { policy: defaultPolicy, sourceWorldId: "real-world:space:solar-orbit" }
  );
  assert.equal(registry.get("solar").state, "active");
  assert.equal(registry.get("coral").state, "gated");
  assert.equal(registry.get("mystery").state, "blocked");
  assert.equal(registry.get("cross").state, "active");

  const fictionRegistry = createPortalRegistry(
    normalizeSpacePortalList([
      { id: "kepler", position: [0, 0, 0], targetWorldId: "fiction:space:kepler-outpost" },
      { id: "cross", position: [10, 0, 0], targetWorldId: "real-world:ocean:harbor-reef-dive" }
    ], { sourceRealmType: "fiction" }).portals,
    { policy: defaultPolicy, sourceWorldId: "fiction:space:synthetic-orbit" }
  );
  assert.equal(fictionRegistry.get("kepler").state, "gated");
  assert.equal(fictionRegistry.get("cross").state, "blocked");
  assert.equal(fictionRegistry.get("cross").reason, "cross-realm target is not allowed");

  const crossPolicy = createPortalPolicy({
    allowCrossRealm: true,
    allowWorldIds: ["real-world:ocean:harbor-reef-dive"]
  });
  const crossRegistry = createPortalRegistry(
    normalizeSpacePortalList([
      { id: "cross", position: [0, 0, 0], targetWorldId: "real-world:ocean:harbor-reef-dive", targetRealm: "real-world" }
    ], { sourceRealmType: "fiction" }).portals,
    { policy: crossPolicy, sourceWorldId: "fiction:space:synthetic-orbit" }
  );
  assert.equal(crossRegistry.get("cross").state, "active");

  const legacyRegistry = createPortalRegistry(
    normalizeSpacePortalList([
      { id: "solar-to-lunar", position: [0, 0, 0], targetWorldId: "lunar-base" }
    ], { sourceRealmType: "real-world" }).portals,
    { policy: defaultPolicy, sourceWorldId: "real-world:space:solar-orbit" }
  );
  assert.equal(legacyRegistry.get("solar-to-lunar").state, "active");
  const nonLegacyLunar = createPortalRegistry(
    normalizeSpacePortalList([
      { id: "lunar", position: [0, 0, 0], targetWorldId: "lunar-base" }
    ], { sourceRealmType: "fiction" }).portals,
    { policy: defaultPolicy, sourceWorldId: "fiction:space:synthetic-orbit" }
  );
  assert.equal(nonLegacyLunar.get("lunar").state, "gated");

  assert.deepEqual([...defaultPolicy.allowWorldIds].sort(), allowSnapshot);
  assert.deepEqual([...defaultPolicy.gatedWorldIds].sort(), gatedSnapshot);
  assert.equal(defaultPolicy.allowWorldIds.size, allowSnapshot.length);
  assert.equal(defaultPolicy.gatedWorldIds.size, gatedSnapshot.length);

  const proximity = createPortalRegistry(
    normalizeSpacePortalList([
      { id: "far", position: [0, 0, 100], targetWorldId: "real-world:space:solar-orbit" },
      { id: "near-b", position: [10, 0, 0], targetWorldId: "real-world:space:solar-orbit" },
      { id: "near-a", position: [-10, 0, 0], targetWorldId: "real-world:space:solar-orbit" },
      { id: "gated-near", position: [20, 0, 0], targetWorldId: "real-world:ocean:coral-atoll-lagoon" }
    ], { sourceRealmType: "real-world" }).portals,
    { policy: defaultPolicy, sourceWorldId: "real-world:space:solar-orbit" }
  );
  const nearby = proximity.findNearby([0, 0, 0], 25);
  assert.deepEqual(nearby.map(portal => portal.id), ["near-a", "near-b", "gated-near"]);
  assert.deepEqual(proximity.findNearby([0, 0, 0], 25).map(portal => portal.id), nearby.map(portal => portal.id));
  assert.equal(proximity.findNearest([0, 0, 0], 25).id, "near-a");
  assert.equal(proximity.findNearby([0, 0, 0], 5).length, 0);
  assert.deepEqual(proximity.findActiveNearby([0, 0, 0], 25).map(portal => portal.id), ["near-a", "near-b"]);
  assert.equal(proximity.get("missing"), null);
  assert.equal(inferRealmFromTarget("era/1980s/nyc/brooklyn/greenpoint.json"), "era");
  assert.equal(inferRealmFromTarget("fiction:space:kepler-outpost"), "fiction");
  assert.equal(inferRealmFromTarget("lunar-base"), null);

  const gatedResolution = resolvePortalTarget(
    { id: "x", targetWorldId: "real-world:ocean:coral-atoll-lagoon", targetRealmType: "real-world", gated: false },
    defaultPolicy,
    "real-world:space:solar-orbit"
  );
  assert.equal(gatedResolution.status, "gated");
  assert.equal(resolvePortalTarget({ id: "y", targetWorldId: "real-world:space:solar-orbit", targetRealmType: "real-world", gated: false }, defaultPolicy, "real-world:space:solar-orbit").status, "active");
  assert.equal(resolvePortalTarget({ id: "z", targetWorldId: "fiction:space:destination", targetRealmType: "fiction", gated: false }, defaultPolicy, "real-world:space:solar-orbit").status, "blocked");
  assert.equal(resolvePortalTarget({ id: "q", targetWorldId: "fiction:space:destination", targetRealmType: "fiction", gated: true }, defaultPolicy, "real-world:space:solar-orbit").status, "gated");
});

test("space portals: adapter refuses gated/blocked targets, keeps active shortcuts, distinguishes visuals, and disposes fully", () => {
  const base = makeSyntheticWorld();
  const data = JSON.parse(JSON.stringify(base));
  data.spawn.position = [0, 0, 0];
  data.portals = [
    {
      id: "active-gate",
      label: "Active gate",
      position: [0, 0, 0],
      targetWorldId: "fiction:space:synthetic-destination",
      targetRealm: "fiction",
      color: 0x9dffd0,
      radius: 18,
      gated: false
    },
    {
      id: "gated-world",
      label: "Kepler gate",
      position: [100, 0, 0],
      targetWorldId: "fiction:space:kepler-outpost",
      targetRealm: "fiction",
      color: 0xff9ad5,
      radius: 20,
      gated: false
    },
    {
      id: "explicit-gate",
      label: "Sealed gate",
      position: [-100, 0, 0],
      targetWorldId: "fiction:space:synthetic-destination",
      targetRealm: "fiction",
      color: 0xff9ad5,
      radius: 20,
      gated: true
    },
    {
      id: "cross-realm",
      label: "Coral gate",
      position: [0, 100, 0],
      targetWorldId: "real-world:ocean:coral-atoll-lagoon",
      targetRealm: "real-world",
      color: 0xff9ad5,
      radius: 20,
      gated: false
    },
    {
      id: "unlisted",
      label: "Unlisted gate",
      position: [0, -100, 0],
      targetWorldId: "fiction:space:unlisted-destination",
      targetRealm: "fiction",
      color: 0xff9ad5,
      radius: 20,
      gated: false
    }
  ];
  const transitions = [];
  let adapter = createAdapter(data, {
    transitions,
    portalPolicy: { allowWorldIds: ["fiction:space:synthetic-destination"] }
  });
  try {
    const byId = new Map(adapter.getPortals().map(portal => [portal.id, portal]));
    assert.equal(byId.get("active-gate").state, "active");
    assert.equal(byId.get("gated-world").state, "gated");
    assert.equal(byId.get("explicit-gate").state, "gated");
    assert.equal(byId.get("cross-realm").state, "blocked");
    assert.equal(byId.get("unlisted").state, "blocked");

    const prompt = adapter.getNearbyPrompt();
    assert.ok(prompt);
    assert.equal(prompt.id, "portal-active-gate");
    prompt.onTrigger();
    assert.equal(transitions.length, 1);
    assert.equal(transitions[0].id, "active-gate");

    assert.equal(adapter.triggerPortal("active-gate"), true);
    assert.equal(transitions.length, 2);
    assert.equal(adapter.triggerPortal("gated-world"), false);
    assert.equal(adapter.triggerPortal("explicit-gate"), false);
    assert.equal(adapter.triggerPortal("cross-realm"), false);
    assert.equal(adapter.triggerPortal("unlisted"), false);
    assert.equal(transitions.length, 2, "refused portals must not transition");

    const gatedBeacon = adapter.scene.getObjectByName("portal-beacon-gated-world");
    const blockedBeacon = adapter.scene.getObjectByName("portal-beacon-cross-realm");
    const activeBeacon = adapter.scene.getObjectByName("portal-beacon-active-gate");
    assert.equal(gatedBeacon.userData.state, "gated");
    assert.equal(blockedBeacon.userData.state, "blocked");
    assert.equal(activeBeacon.userData.state, "active");
    const gatedMaterial = gatedBeacon.children[0].material;
    const blockedMaterial = blockedBeacon.children[0].material;
    const activeMaterial = activeBeacon.children[0].material;
    assert.equal(gatedMaterial.color.getHex(), 0xff6b6b);
    assert.equal(blockedMaterial.color.getHex(), 0xff6b6b);
    assert.equal(activeMaterial.color.getHex(), 0x9dffd0);

    const { resources, disposed } = collectDisposableEvents(adapter.scene);
    assert.ok(resources.size >= 30);
    adapter.dispose();
    assert.equal(adapter.scene.children.length, 0);
    assert.equal(adapter.scene.background, null);
    assert.equal(disposed.size, resources.size, `all resources should dispose (${disposed.size}/${resources.size})`);
    adapter.scene.clear();
    adapter = null;
  } finally {
    adapter?.dispose();
  }

  // Leave/switch: disposing one adapter must not leak or poison the next build.
  let second = createAdapter(base);
  try {
    const secondResources = collectDisposableEvents(second.scene);
    second.dispose();
    assert.equal(second.scene.children.length, 0);
    assert.equal(secondResources.disposed.size, secondResources.resources.size);
    second = null;
  } finally {
    second?.dispose();
  }
});

test("gated worlds: all nine expansion worlds remain non-renderable and blocked by default", () => {
  const gatedIds = [
    "real-world:ocean:coral-atoll-lagoon",
    "fiction:deep-sea:abyssal-trench",
    "fiction:deep-sea:sunken-arch-sanctuary",
    "real-world:space:lunar-base",
    "real-world:space:mars-jezero-outpost",
    "fiction:space:kepler-outpost",
    "real-world:space:saturn-ring-station",
    "fiction:space:europa-ice-citadel",
    "fiction:space:amber-nebula-relay"
  ];
  assert.equal(gatedIds.length, 9);

  const registry = readJson("public/worlds/registry.json");
  const manifests = registry.manifests.map(entry => ({
    path: entry.path,
    manifest: readJson(`public/worlds/${entry.path}`)
  }));
  const registryIndex = resolveWorldRegistry({ registry, manifests });
  assert.equal(registryIndex.ok, true);

  for (const id of gatedIds) {
    assert.equal(isExpansionWorld(id), true, `${id} should be an expansion world`);
    assert.equal(isRenderableExpansionWorld(id), false, `${id} must stay gated`);
    const resolved = resolveTravelTarget(id, { registry, registryIndex });
    assert.equal(resolved.status, "gated", `${id} must resolve as gated`);
    assert.equal(createDefaultPortalPolicy().gatedWorldIds.has(id), true, `${id} must be in the portal gate`);
  }
  assert.equal(gatedIds.filter(id => isRenderableExpansionWorld(id)).length, 0);
  assert.equal(isRenderableExpansionWorld("real-world:space:solar-orbit"), true);
  assert.equal(isRenderableExpansionWorld("real-world:ocean:harbor-reef-dive"), true);
  assert.equal(resolveTravelTarget("lunar-base", { registry, registryIndex }).status, "gated");
  assert.equal(resolveTravelTarget("earth-launchpad", { registry, registryIndex }).status, "unknown");

  const policy = createDefaultPortalPolicy();
  const brooklynReturn = resolvePortalTarget(
    { id: "solar-to-brooklyn-webgl1", targetWorldId: "atlantic-ave", gated: false },
    policy,
    "real-world:space:solar-orbit"
  );
  assert.equal(brooklynReturn.status, "active");
  assert.equal(brooklynReturn.reason, "solar hub return to Brooklyn Classic WebGL 1");
  for (const id of gatedIds) {
    const resolution = resolvePortalTarget(
      { id: "expansion-probe", targetWorldId: id, gated: false },
      policy,
      "real-world:space:solar-orbit"
    );
    assert.equal(resolution.status, "gated", `${id} must stay gated through the portal resolver`);
  }
});