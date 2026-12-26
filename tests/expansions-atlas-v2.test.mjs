import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { buildUnderwaterZone, validateUnderwaterWorld } from "../public/src/biomes/underwater-scene.js";
import { buildSpaceZone, validateSpaceWorld } from "../public/src/biomes/space-scene.js";
import {
  canTraverse,
  createTransitGraph,
  estimateTransitFuel,
  findTransitPath,
  validateTransitGraph
} from "../public/src/biomes/transit-graph.js";
import { validateMeshBuffer } from "../public/src/expansion-meshes/mesh-core.js";
import { buildShipwreckMesh, buildTerrainMesh } from "../public/src/expansion-meshes/underwater-meshes.js";
import { buildLandingPadMarkerMesh, buildOrbitalStationMesh, buildPlanetPatchMesh, packStarfieldVertices } from "../public/src/expansion-meshes/space-meshes.js";
import { getSpeciesPalette } from "../public/src/biomes/fish-schooling.js";

const ATLAS = [
  ["../public/worlds/real-world/ocean/harbor-reef-dive.json", "ocean", "real-world"],
  ["../public/worlds/fiction/deep-sea/abyssal-trench.json", "ocean", "fiction"],
  ["../public/worlds/real-world/space/solar-orbit.json", "space", "real-world"],
  ["../public/worlds/real-world/space/lunar-base.json", "space", "real-world"],
  ["../public/worlds/fiction/space/kepler-outpost.json", "space", "fiction"],
  ["../public/worlds/real-world/ocean/coral-atoll-lagoon.json", "ocean", "real-world"],
  ["../public/worlds/fiction/deep-sea/sunken-arch-sanctuary.json", "ocean", "fiction"],
  ["../public/worlds/real-world/space/mars-jezero-outpost.json", "space", "real-world"],
  ["../public/worlds/real-world/space/saturn-ring-station.json", "space", "real-world"],
  ["../public/worlds/fiction/space/europa-ice-citadel.json", "space", "fiction"],
  ["../public/worlds/fiction/space/amber-nebula-relay.json", "space", "fiction"]
];

const loadAtlas = () => Promise.all(ATLAS.map(async ([relative, kind, realm]) => {
  const url = new URL(relative, import.meta.url);
  const raw = await readFile(url, "utf8");
  return { url, kind, realm, raw, world: JSON.parse(raw) };
}));

const EXTERNAL_REALMS = Object.freeze({ "greenpoint-1984": "era", "earth-launchpad": "real-world", "fiction-gate": "fiction" });

function buildAtlasGraph(worlds) {
  const realms = { ...EXTERNAL_REALMS };
  for (const world of worlds) realms[world.id] = world.realm;
  const nodes = Object.entries(realms).map(([id, realm]) => ({ id, realm }));
  const edges = [];
  const pairs = new Set();
  const addEdge = edge => {
    const key = [edge.from, edge.to].sort().join("::");
    if (pairs.has(key)) return;
    pairs.add(key);
    edges.push(edge);
  };
  for (const world of worlds) {
    for (const portal of world.portals) {
      if (portal.targetWorldId === "fantasy-454" && !nodes.some(n => n.id === "fantasy-454")) {
        nodes.push({ id: "fantasy-454", realm: "fiction" });
      }
      addEdge({
        from: world.id,
        to: portal.targetWorldId,
        portalId: portal.id,
        bidirectional: true,
        requiresPortalHop: realms[world.id] !== realms[portal.targetWorldId],
        fuelCost: portal.fuelCost,
        travelSeconds: portal.travelSeconds
      });
    }
  }
  addEdge({ from: "greenpoint-1984", to: "earth-launchpad", portalId: "pier-launchpad-ferry", bidirectional: true, requiresPortalHop: true, fuelCost: 1, travelSeconds: 40 });
  addEdge({ from: "greenpoint-1984", to: "fiction-gate", portalId: "fiction-gate-entrance", bidirectional: true, requiresPortalHop: true, fuelCost: 1, travelSeconds: 40 });
  return createTransitGraph({ nodes, edges });
}

const assertValidMesh = (mesh, label, maxTriangles) => {
  const result = validateMeshBuffer(mesh, maxTriangles ? { maxTriangles } : {});
  assert.equal(result.ok, true, `${label}: ${result.errors.join(", ")}`);
  return result.stats;
};

test("the 11-world atlas loads with unique ids and clean realm separation", async () => {
  const entries = await loadAtlas();
  assert.equal(entries.length, 11);
  const worldIds = new Set();
  const ids = new Set();
  for (const { world, realm, kind } of entries) {
    assert.equal(world.realm, realm, world.id);
    assert.ok(world.worldId.startsWith(`${realm}:`));
    assert.equal(worldIds.has(world.worldId), false, `duplicate worldId ${world.worldId}`);
    assert.equal(ids.has(world.id), false, `duplicate id ${world.id}`);
    worldIds.add(world.worldId);
    ids.add(world.id);
    assert.equal(typeof world.safeZone, "boolean");
    assert.ok(Array.isArray(world.portals) && world.portals.length > 0);
    const validation = kind === "ocean" ? validateUnderwaterWorld(world) : validateSpaceWorld(world);
    assert.equal(validation.ok, true, `${world.id}: ${validation.errors.join(", ")}`);
  }
  assert.equal(worldIds.size, 11);

  const byId = Object.fromEntries(entries.map(entry => [entry.world.id, entry.world]));
  assert.equal(byId["mars-jezero-outpost"].gravity.surfaceAcceleration, 3.72);
  assert.ok(byId["saturn-ring-station"].ringSystem);
  assert.equal(byId["europa-ice-citadel"].surface.realm ?? "fiction", "fiction");
  assert.ok(byId["amber-nebula-relay"].nebula.palette.length >= 4);
  for (const world of [byId["harbor-reef-dive"], byId["coral-atoll-lagoon"]]) {
    for (const school of world.fishSchools) assert.equal(getSpeciesPalette(school.species).realm, "real-world");
  }
  for (const world of [byId["abyssal-trench"], byId["sunken-arch-sanctuary"]]) {
    for (const school of world.fishSchools) assert.equal(getSpeciesPalette(school.species).realm, "fiction");
  }
});

test("every atlas world hydrates through its scene and mesh builders", async () => {
  const entries = await loadAtlas();
  for (const { world, kind } of entries) {
    if (kind === "ocean") {
      const hydrated = buildUnderwaterZone(world);
      assert.equal(hydrated.ok, true, `${world.id}: ${hydrated.errors.join(", ")}`);
      const zone = hydrated.zone;
      assertValidMesh(buildTerrainMesh(zone.heightfield, { segments: 12 }), `${world.id} terrain`, 20000);
      for (const wreck of zone.wrecks) assertValidMesh(buildShipwreckMesh(wreck), `${world.id}/${wreck.id}`, 5000);
      assert.equal(hydrated.zone.realm, world.realm);
    } else {
      const hydrated = buildSpaceZone(world);
      assert.equal(hydrated.ok, true, `${world.id}: ${hydrated.errors.join(", ")}`);
      const zone = hydrated.zone;
      const packed = packStarfieldVertices(zone.starfield);
      assert.equal(packed.count, world.starfield.count);
      assert.ok(Array.from(packed.positions).every(Number.isFinite));
      if (zone.surface) {
        const patch = buildPlanetPatchMesh(zone.surface, { segments: 6 });
        assertValidMesh(patch, `${world.id} patch`, 20000);
        for (const pad of zone.surface.landingPads) {
          assert.equal(zone.surface.heightAt(pad.position[0], pad.position[2]), pad.position[1]);
          assert.ok(zone.surface.slopeAt(pad.position[0], pad.position[2]) < 1e-9);
        }
      }
      assert.equal(zone.realm, world.realm);
      for (const station of zone.stations.stations) {
        if (station.realm) assert.equal(station.realm, world.realm, `${world.id}/${station.id} realm leak`);
      }
    }
  }
  assertValidMesh(buildOrbitalStationMesh(), "orbital station");
  assertValidMesh(buildLandingPadMarkerMesh({ radius: 8 }), "pad marker");
});

test("the full 11-world transit graph is connected, flagged, and routable", async () => {
  const worlds = (await loadAtlas()).map(entry => entry.world);
  const graph = buildAtlasGraph(worlds);
  const validation = validateTransitGraph(graph);
  assert.equal(validation.ok, true, validation.errors.join(", "));
  const nodeIds = new Set(graph.nodes.map(node => node.id));
  for (const world of worlds) {
    assert.ok(nodeIds.has(world.id), `${world.id} missing from the graph`);
    const degree = graph.edges.filter(edge => edge.from === world.id || edge.to === world.id).length;
    assert.ok(degree > 0, `${world.id} is an orphan world`);
  }
  assert.equal(graph.nodes.length, 15);

  for (const world of worlds) {
    for (const portal of world.portals) {
      const hop = canTraverse(graph, world.id, portal.targetWorldId, { explicitPortalHop: true });
      assert.equal(hop.ok, true, `${world.id} -> ${portal.targetWorldId}: ${hop.reason}`);
    }
  }

  const blocked = canTraverse(graph, "harbor-reef-dive", "greenpoint-1984");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "realm-boundary");
  assert.equal(canTraverse(graph, "harbor-reef-dive", "greenpoint-1984", { explicitPortalHop: true }).ok, true);
  assert.equal(canTraverse(graph, "mars-jezero-outpost", "solar-orbit").ok, true);

  const blockedPath = findTransitPath(graph, "coral-atoll-lagoon", "lunar-base");
  assert.equal(blockedPath.ok, false);
  assert.equal(blockedPath.reason, "realm-boundary");
  assert.deepEqual(blockedPath.path, []);

  const path = findTransitPath(graph, "coral-atoll-lagoon", "lunar-base", { explicitPortalHop: true });
  assert.equal(path.ok, true, path.reason ?? "");
  assert.deepEqual(path.path, ["coral-atoll-lagoon", "harbor-reef-dive", "greenpoint-1984", "earth-launchpad", "solar-orbit", "lunar-base"]);
  assert.equal(path.hops.length, 5, "BFS finds the shortest hop count");
  assert.equal(path.hops.length, path.path.length - 1);
  assert.equal(path.crossesRealm, true);
  assert.ok(path.realms.includes("era"));
  assert.ok(path.fuelCost > 0);
  assert.ok(path.travelSeconds > 0);
  assert.equal(path.fuelCost, path.hops.reduce((sum, hop) => sum + hop.fuelCost, 0));
  assert.equal(path.travelSeconds, path.hops.reduce((sum, hop) => sum + hop.travelSeconds, 0));

  const fictionPath = findTransitPath(graph, "europa-ice-citadel", "amber-nebula-relay");
  assert.equal(fictionPath.ok, true);
  assert.deepEqual(fictionPath.path, ["europa-ice-citadel", "kepler-outpost", "amber-nebula-relay"]);
  assert.equal(fictionPath.crossesRealm, false);
  assert.equal(fictionPath.hops.length, 2);

  const estimate = estimateTransitFuel(graph, "coral-atoll-lagoon", "lunar-base", { explicitPortalHop: true });
  assert.equal(estimate.ok, true);
  assert.equal(estimate.hops, 5);
  assert.equal(estimate.fuelCost, path.fuelCost);
  assert.equal(estimate.travelSeconds, path.travelSeconds);
  const missing = estimateTransitFuel(graph, "lunar-base", "atlantis", { explicitPortalHop: true });
  assert.equal(missing.ok, false);
  assert.equal(missing.hops, 0);
  assert.equal(missing.fuelCost, 0);
});

test("route costs sum correctly and defaults stay stable", () => {
  const graph = createTransitGraph({
    nodes: [{ id: "a", realm: "real-world" }, { id: "b", realm: "real-world" }, { id: "c", realm: "real-world" }],
    edges: [
      { from: "a", to: "b", portalId: "a-b", fuelCost: 2, travelSeconds: 30 },
      { from: "b", to: "c", portalId: "b-c", fuelCost: 3, travelSeconds: 45 }
    ]
  });
  assert.equal(validateTransitGraph(graph).ok, true);
  const path = findTransitPath(graph, "a", "c");
  assert.deepEqual(path.path, ["a", "b", "c"]);
  assert.equal(path.fuelCost, 5);
  assert.equal(path.travelSeconds, 75);
  const estimate = estimateTransitFuel(graph, "a", "c");
  assert.deepEqual({ hops: estimate.hops, fuelCost: estimate.fuelCost, travelSeconds: estimate.travelSeconds }, { hops: 2, fuelCost: 5, travelSeconds: 75 });
  const defaults = createTransitGraph({
    nodes: [{ id: "a", realm: "real-world" }, { id: "b", realm: "real-world" }],
    edges: [{ from: "a", to: "b", portalId: "a-b" }]
  });
  assert.equal(defaults.edges[0].fuelCost, 1);
  assert.equal(defaults.edges[0].travelSeconds, 60);
  assert.equal(estimateTransitFuel(defaults, "a", "b").fuelCost, 1);
});

test("the atlas graph refuses accidental realm leaks", async () => {
  const worlds = (await loadAtlas()).map(entry => entry.world);
  const graph = buildAtlasGraph(worlds);
  const leaky = createTransitGraph({
    nodes: graph.nodes,
    edges: graph.edges.map(edge => edge.from === "harbor-reef-dive" && edge.to === "greenpoint-1984"
      ? { ...edge, requiresPortalHop: false }
      : edge)
  });
  const validation = validateTransitGraph(leaky);
  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some(error => error.includes("explicit portal hop")));
  assert.equal(canTraverse(leaky, "harbor-reef-dive", "greenpoint-1984", { explicitPortalHop: true }).ok, false);
});

test("the 6 new world files carry no PII, crypto secrets, or external URLs", async () => {
  const entries = (await loadAtlas()).slice(5);
  assert.equal(entries.length, 6);
  for (const { world, raw } of entries) {
    assert.doesNotMatch(raw, /https?:\/\//i, world.id);
    assert.doesNotMatch(raw, /[\w.+-]+@[\w-]+\.[\w.]+/);
    assert.doesNotMatch(raw, /\b0x[0-9a-f]{16,}\b/i);
    assert.doesNotMatch(raw, /\b[0-9a-f]{64}\b/i);
    const walk = (value, path) => {
      if (Array.isArray(value)) return value.forEach((entry, index) => walk(entry, `${path}[${index}]`));
      if (!value || typeof value !== "object") return;
      for (const [key, entry] of Object.entries(value)) {
        assert.ok(!["email", "phone", "address", "wallet", "privatekey", "mnemonic", "seedphrase", "password", "creditcard", "iban", "ssn", "biometric"].includes(key.toLowerCase()), `${path}.${key}`);
        walk(entry, `${path}.${key}`);
      }
    };
    walk(world, world.id);
  }
});
