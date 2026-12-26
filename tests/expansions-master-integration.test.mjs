import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  describeWorldRegistry,
  resolveWorldRegistry,
  validateRealmManifest,
  validateRootRegistry,
  validateWorldRegistry
} from "../public/src/core/worlds/world-registry.js";
import { validateWorldDocument } from "../public/src/core/worlds/world-validator.js";
import { createModuleRegistry } from "../public/src/module-registry.js";
import {
  EXPANSION_FEATURE_FLAG,
  EXPANSION_REGISTRY_VERSION,
  listExpansionModules,
  registerExpansionModules
} from "../public/src/expansion-registry.js";
import {
  createTransitGraph,
  findTransitPath,
  validateTransitGraph
} from "../public/src/biomes/transit-graph.js";

const readJson = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), "utf8"));

// The 11-world expansion atlas: [world JSON, environment, realm].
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

const EXTERNAL_REALMS = Object.freeze({ "greenpoint-1984": "era", "earth-launchpad": "real-world", "fiction-gate": "fiction" });

const loadAtlas = () => ATLAS.map(([relative, kind, realm]) => ({ kind, realm, path: relative.replace("../public/worlds/", ""), world: readJson(relative) }));

const rootRegistry = readJson("../public/worlds/registry.json");
const manifests = rootRegistry.manifests.map(entry => ({
  path: entry.path,
  manifest: readJson(`../public/worlds/${entry.path}`)
}));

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

test("all 11 expansion worlds validate through the shared world validator entry point", () => {
  for (const { kind, realm, world } of loadAtlas()) {
    const result = validateWorldDocument(world, { expectedRealmType: realm });
    assert.equal(result.ok, true, `${world.id}: ${result.errors.join(", ")}`);
    assert.equal(result.summary.sceneKind, kind, world.id);
    assert.equal(result.summary.realmType, realm, world.id);
    assert.equal(result.summary.id, world.id);
  }

  const harbor = readJson("../public/worlds/real-world/ocean/harbor-reef-dive.json");
  const mismatched = validateWorldDocument(harbor, { expectedRealmType: "fiction" });
  assert.equal(mismatched.ok, false);
  assert.ok(mismatched.errors.some(error => error.includes('world.realm: expected "fiction"')));

  const broken = structuredClone(harbor);
  broken.dimensions.width = 1;
  const brokenResult = validateWorldDocument(broken);
  assert.equal(brokenResult.ok, false);
  assert.ok(brokenResult.errors.some(error => error.includes("world.dimensions.width")));

  const street = readJson("../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");
  const streetResult = validateWorldDocument(street, { expectedRealmType: "era", requireStreet: true });
  assert.equal(streetResult.ok, true, streetResult.errors.join(", "));
  assert.equal(streetResult.summary.sceneKind, "street");
});

test("all 11 expansion worlds are registered under the correct realm with Brooklyn intact", () => {
  assert.deepEqual(validateRootRegistry(rootRegistry), []);
  for (const { path, manifest } of manifests) {
    assert.deepEqual(validateRealmManifest(manifest), [], path);
  }

  const resolution = resolveWorldRegistry({ registry: rootRegistry, manifests });
  assert.equal(resolution.ok, true, resolution.errors.join(", "));
  assert.equal(resolution.worlds.length, 13);
  assert.equal(resolution.worlds.filter(world => world.realmType === "real-world").length, 6);
  assert.equal(resolution.worlds.filter(world => world.realmType === "fiction").length, 5);

  // Existing Brooklyn entries and the default spawn alias stay unchanged.
  assert.deepEqual(
    resolution.worlds.filter(world => world.realmType === "era").map(world => world.path).sort(),
    ["era/1980s/nyc/brooklyn/atlantic-ave.json", "era/1980s/nyc/brooklyn/greenpoint.json"]
  );
  assert.equal(resolution.aliases.mulyon.path, "era/1980s/nyc/brooklyn/atlantic-ave.json");
  assert.equal(resolution.aliases["greenpoint-1984"].path, "era/1980s/nyc/brooklyn/greenpoint.json");

  // Zero duplicate ids/paths and zero realm leakage across the 11 expansion worlds.
  const seenIds = new Set();
  const seenPaths = new Set();
  for (const entry of resolution.worlds) {
    assert.equal(seenIds.has(entry.worldId), false, `duplicate worldId ${entry.worldId}`);
    assert.equal(seenPaths.has(entry.path), false, `duplicate path ${entry.path}`);
    seenIds.add(entry.worldId);
    seenPaths.add(entry.path);
    assert.equal(entry.path.startsWith(`${entry.realmType}/`), true, `${entry.path} leaks out of ${entry.realmType}`);
  }
  for (const { realm, path } of loadAtlas()) {
    const entry = resolution.worlds.find(world => world.path === path);
    assert.ok(entry, `${path} is missing from the registry`);
    assert.equal(entry.realmType, realm, `${path} resolved under the wrong realm`);
  }

  // Existing Brooklyn world documents still validate against the extended registry.
  const eraDocuments = [
    { path: "era/1980s/nyc/brooklyn/atlantic-ave.json", document: readJson("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json") },
    { path: "era/1980s/nyc/brooklyn/greenpoint.json", document: readJson("../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json") }
  ];
  assert.deepEqual(validateWorldRegistry({ registry: rootRegistry, manifests, worlds: eraDocuments }), []);
  assert.ok(describeWorldRegistry(resolution).includes("13 world(s)"));
});

test("registerExpansionModules mounts read-only descriptors and disposes cleanly", () => {
  assert.equal(EXPANSION_REGISTRY_VERSION, 1);
  const descriptors = listExpansionModules();
  assert.equal(descriptors.length, 12);
  assert.equal(new Set(descriptors.map(descriptor => descriptor.id)).size, 12);
  for (const descriptor of descriptors) {
    assert.match(descriptor.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(typeof descriptor.namespace, "string");
    assert.equal(descriptor.version, 1);
  }

  const registry = createModuleRegistry();
  const result = registerExpansionModules(registry);
  assert.equal(result.ok, true, result.errors.join(", "));
  assert.equal(result.registered.length, 12);
  assert.deepEqual(result.skipped, []);
  assert.equal(result.enabled, false);
  assert.equal(registry.isEnabled(EXPANSION_FEATURE_FLAG), false);
  assert.equal(registry.listModules().length, 12);
  assert.equal(registry.listModules().every(entry => entry.enabled === false), true);

  const second = registerExpansionModules(registry);
  assert.equal(second.ok, true);
  assert.equal(second.registered.length, 0);
  assert.equal(second.skipped.length, 12);

  const disposed = registry.disposeAll({});
  assert.equal(disposed.disposed, 12);
  assert.deepEqual(disposed.errors, []);
  assert.deepEqual(registry.getActiveOverlays(), []);

  const enabledRegistry = createModuleRegistry();
  const enabled = registerExpansionModules(enabledRegistry, { enabled: true });
  assert.equal(enabled.enabled, true);
  assert.equal(enabledRegistry.isEnabled(EXPANSION_FEATURE_FLAG), true);
  assert.equal(enabledRegistry.listModules().every(entry => entry.enabled === true), true);

  const rejected = registerExpansionModules(null);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.errors.length, 1);
});

test("transit graph routes across all 11 registered worlds", () => {
  const worlds = loadAtlas().map(entry => entry.world);
  const graph = buildAtlasGraph(worlds);
  const validation = validateTransitGraph(graph);
  assert.equal(validation.ok, true, validation.errors.join(", "));

  const nodeIds = new Set(graph.nodes.map(node => node.id));
  for (const world of worlds) assert.ok(nodeIds.has(world.id), `${world.id} missing from the graph`);

  for (const from of worlds) {
    for (const to of worlds) {
      if (from.id === to.id) continue;
      const path = findTransitPath(graph, from.id, to.id, { explicitPortalHop: true });
      assert.equal(path.ok, true, `${from.id} -> ${to.id}: ${path.reason}`);
      assert.equal(path.path[0], from.id);
      assert.equal(path.path.at(-1), to.id);
      assert.equal(path.hops.length, path.path.length - 1);
    }
  }

  const fictionRoute = findTransitPath(graph, "europa-ice-citadel", "amber-nebula-relay");
  assert.equal(fictionRoute.ok, true);
  assert.equal(fictionRoute.crossesRealm, false);

  const gatedRoute = findTransitPath(graph, "harbor-reef-dive", "kepler-outpost");
  assert.equal(gatedRoute.ok, false);
  assert.equal(gatedRoute.reason, "realm-boundary");
  assert.equal(findTransitPath(graph, "harbor-reef-dive", "kepler-outpost", { explicitPortalHop: true }).ok, true);
});
