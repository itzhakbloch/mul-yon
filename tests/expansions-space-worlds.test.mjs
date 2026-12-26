import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { validateUnderwaterWorld } from "../public/src/biomes/underwater-scene.js";
import { buildSpaceZone, snapshotSpaceZone, validateSpaceWorld } from "../public/src/biomes/space-scene.js";
import {
  canTraverse,
  createTransitGraph,
  describeTransitGraph,
  resolveTransitRoute,
  validateTransitGraph
} from "../public/src/biomes/transit-graph.js";

const WORLD_FILES = [
  ["../public/worlds/real-world/ocean/harbor-reef-dive.json", "ocean", "real-world"],
  ["../public/worlds/fiction/deep-sea/abyssal-trench.json", "ocean", "fiction"],
  ["../public/worlds/real-world/space/solar-orbit.json", "space", "real-world"],
  ["../public/worlds/real-world/space/lunar-base.json", "space", "real-world"],
  ["../public/worlds/fiction/space/kepler-outpost.json", "space", "fiction"]
];

const load = async ([relative, kind, realm]) => {
  const url = new URL(relative, import.meta.url);
  const raw = await readFile(url, "utf8");
  return { url, kind, realm, raw, world: JSON.parse(raw) };
};

const loadAll = () => Promise.all(WORLD_FILES.map(load));
const validate = world => (world.environment === "ocean" ? validateUnderwaterWorld(world) : validateSpaceWorld(world));

function buildExpansionGraph(worlds) {
  const realms = { "greenpoint-1984": "era", "earth-launchpad": "real-world", "fiction-gate": "fiction" };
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
        nodes.push({ id: "fantasy-454", realm: "fiction", kind: "sanctuary", label: "Fantasy 454" });
      }
      addEdge({
        from: world.id,
        to: portal.targetWorldId,
        portalId: portal.id,
        bidirectional: true,
        requiresPortalHop: realms[world.id] !== realms[portal.targetWorldId]
      });
    }
  }
  addEdge({ from: "greenpoint-1984", to: "earth-launchpad", portalId: "pier-launchpad-ferry", bidirectional: true, requiresPortalHop: true });
  addEdge({ from: "greenpoint-1984", to: "fiction-gate", portalId: "fiction-gate-entrance", bidirectional: true, requiresPortalHop: true });
  return createTransitGraph({ nodes, edges });
}

test("all five expansion worlds load, validate, and keep realm separation", async () => {
  const worlds = await loadAll();
  const worldIds = new Set();
  for (const { url, kind, realm, world } of worlds) {
    assert.equal(world.realm, realm, `${world.id} realm`);
    assert.ok(world.worldId.startsWith(`${realm}:`), `${world.id} worldId prefix`);
    assert.equal(worldIds.has(world.worldId), false, `duplicate worldId ${world.worldId}`);
    worldIds.add(world.worldId);
    assert.equal(typeof world.safeZone, "boolean");
    const validation = validate(world);
    assert.equal(validation.ok, true, `${world.id}: ${validation.errors.join(", ")}`);
    if (kind === "ocean") assert.match(url.pathname, new RegExp(`/${realm}/`));
    else assert.match(url.pathname, new RegExp(`/${realm}/space/`));
  }
  assert.equal(worldIds.size, 5);
});

test("space worlds hydrate stars, stations, corridors, and surfaces", async () => {
  const spaceWorlds = (await loadAll()).filter(entry => entry.kind === "space").map(entry => entry.world);
  const byId = Object.fromEntries(spaceWorlds.map(world => [world.id, world]));
  for (const world of spaceWorlds) {
    const hydrated = buildSpaceZone(world);
    assert.equal(hydrated.ok, true, hydrated.errors.join(", "));
    const zone = hydrated.zone;
    assert.equal(zone.realm, world.realm);
    assert.equal(zone.starfield.count, world.starfield.count);
    assert.equal(zone.stations.stations.length, world.stations.length);
    assert.equal(zone.warpCorridors.length, world.warpCorridors.length);
    assert.equal(zone.portals.length, world.portals.length);
    for (const station of zone.stations.stations) assert.equal(station.realm, world.realm);
    assert.deepEqual(snapshotSpaceZone(zone), snapshotSpaceZone(buildSpaceZone(world).zone), `${world.id} determinism`);
  }
  assert.equal(byId["solar-orbit"] && buildSpaceZone(byId["solar-orbit"]).zone.surface, null, "orbital hub has no surface");

  const lunar = buildSpaceZone(byId["lunar-base"]).zone;
  assert.equal(lunar.gravity.surfaceAcceleration, 1.62);
  assert.equal(lunar.surface.realm, "real-world");
  assert.equal(lunar.surface.scatter.some(item => item.kind === "crystal-flora"), false);
  for (const pad of lunar.surface.landingPads) {
    assert.equal(lunar.surface.heightAt(pad.position[0], pad.position[2]), pad.position[1]);
    assert.ok(lunar.surface.slopeAt(pad.position[0], pad.position[2]) < 1e-9);
  }
  const kepler = buildSpaceZone(byId["kepler-outpost"]).zone;
  assert.equal(kepler.realm, "fiction");
  assert.equal(kepler.surface.realm, "fiction");
  assert.ok(kepler.surface.scatter.some(item => item.kind === "crystal-flora" && item.glow > 0));
  assert.ok(byId["kepler-outpost"].nebula.palette.length >= 4);
});

test("static space anchors never overlap and stay inside the radial bound", async () => {
  const spaceWorlds = (await loadAll()).filter(entry => entry.kind === "space").map(entry => entry.world);
  for (const world of spaceWorlds) {
    const anchors = [
      ...world.portals.map(portal => ({ id: portal.id, x: portal.position[0], z: portal.position[2], radius: 8 })),
      ...(world.surface?.landingPads ?? []).map(pad => ({ id: pad.id, x: pad.position[0], z: pad.position[1], radius: pad.radius })),
      ...(world.structures ?? []).map(structure => ({ id: structure.id, x: structure.position[0], z: structure.position[2], radius: structure.radius ?? 5 }))
    ];
    for (const anchor of anchors) {
      assert.ok(Math.hypot(anchor.x, anchor.z) <= world.dimensions.radius, `${world.id}/${anchor.id} outside radius`);
    }
    for (let i = 0; i < anchors.length; i += 1) {
      for (let j = i + 1; j < anchors.length; j += 1) {
        const a = anchors[i];
        const b = anchors[j];
        const distance = Math.hypot(a.x - b.x, a.z - b.z);
        assert.ok(distance >= a.radius + b.radius - 1e-9, `${world.id}: ${a.id} overlaps ${b.id}`);
      }
    }
  }
});

test("transit graph resolves every portal and enforces realm boundaries", async () => {
  const worlds = (await loadAll()).map(entry => entry.world);
  const graph = buildExpansionGraph(worlds);
  const validation = validateTransitGraph(graph);
  assert.equal(validation.ok, true, validation.errors.join(", "));
  for (const world of worlds) assert.ok(graph.nodes.some(node => node.id === world.id), `${world.id} missing from graph`);
  for (const world of worlds) {
    for (const portal of world.portals) {
      const hop = canTraverse(graph, world.id, portal.targetWorldId, { explicitPortalHop: true });
      assert.equal(hop.ok, true, `${world.id} -> ${portal.targetWorldId}: ${hop.reason}`);
    }
  }

  const blocked = canTraverse(graph, "harbor-reef-dive", "greenpoint-1984");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "realm-boundary");
  const allowed = canTraverse(graph, "harbor-reef-dive", "greenpoint-1984", { explicitPortalHop: true });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.crossesRealm, true);
  const sameRealm = canTraverse(graph, "solar-orbit", "lunar-base");
  assert.equal(sameRealm.ok, true);
  assert.equal(sameRealm.crossesRealm, false);

  const blockedRoute = resolveTransitRoute(graph, "harbor-reef-dive", "lunar-base");
  assert.equal(blockedRoute.ok, false);
  assert.equal(blockedRoute.reason, "realm-boundary");
  const route = resolveTransitRoute(graph, "harbor-reef-dive", "lunar-base", { explicitPortalHop: true });
  assert.equal(route.ok, true, route.reason ?? "");
  assert.equal(route.hops.length, 4);
  assert.equal(route.crossesRealm, true);
  assert.ok(route.realms.includes("era"));
  assert.ok(route.realms.includes("real-world"));

  const fictionRoute = resolveTransitRoute(graph, "abyssal-trench", "kepler-outpost");
  assert.equal(fictionRoute.ok, true);
  assert.equal(fictionRoute.crossesRealm, false);
  assert.deepEqual(fictionRoute.realms, ["fiction", "fiction", "fiction"]);

  const crossRealmRoute = resolveTransitRoute(graph, "harbor-reef-dive", "abyssal-trench", { explicitPortalHop: true });
  assert.equal(crossRealmRoute.ok, true);
  assert.equal(crossRealmRoute.hops.length, 3);
  assert.equal(crossRealmRoute.crossesRealm, true);

  assert.equal(resolveTransitRoute(graph, "harbor-reef-dive", "atlantis").reason, "unknown-node");

  const cut = createTransitGraph({
    nodes: graph.nodes,
    edges: graph.edges.filter(edge => !(edge.from === "solar-orbit" && edge.to === "lunar-base"))
  });
  const stranded = resolveTransitRoute(cut, "lunar-base", "harbor-reef-dive", { explicitPortalHop: true });
  assert.equal(stranded.ok, false);
  assert.equal(stranded.reason, "no-route");

  assert.ok(describeTransitGraph(graph).includes("real-world"));
  assert.ok(describeTransitGraph(graph).includes("fiction"));
});

test("transit graph validation rejects unsafe or ambiguous links", async () => {
  const base = [
    { id: "alpha", realm: "real-world" },
    { id: "beta", realm: "fiction" },
    { id: "gamma", realm: "real-world" }
  ];
  const blur = createTransitGraph({
    nodes: base,
    edges: [{ from: "alpha", to: "beta", portalId: "alpha-beta", requiresPortalHop: false }]
  });
  assert.equal(validateTransitGraph(blur).ok, false);
  assert.ok(validateTransitGraph(blur).errors.some(error => error.includes("explicit portal hop")));

  const duplicatePair = createTransitGraph({
    nodes: base,
    edges: [
      { from: "alpha", to: "gamma", portalId: "alpha-gamma" },
      { from: "gamma", to: "alpha", portalId: "gamma-alpha" }
    ]
  });
  assert.ok(validateTransitGraph(duplicatePair).errors.some(error => error.includes("duplicate connection")));

  const duplicatePortal = createTransitGraph({
    nodes: base,
    edges: [
      { from: "alpha", to: "gamma", portalId: "shared" },
      { from: "alpha", to: "beta", portalId: "shared", requiresPortalHop: true }
    ]
  });
  assert.ok(validateTransitGraph(duplicatePortal).errors.some(error => error.includes("duplicate \"shared\"")));

  const unknown = createTransitGraph({
    nodes: base,
    edges: [{ from: "alpha", to: "delta", portalId: "alpha-delta" }]
  });
  assert.ok(validateTransitGraph(unknown).errors.some(error => error.includes("unknown node")));

  const selfLoop = createTransitGraph({
    nodes: base,
    edges: [{ from: "alpha", to: "alpha", portalId: "loop" }]
  });
  assert.ok(validateTransitGraph(selfLoop).errors.some(error => error.includes("self loop")));
  assert.equal(validateTransitGraph(null).ok, false);
});

test("space world JSON carries no PII, crypto secrets, or external URLs", async () => {
  const worlds = (await loadAll()).filter(entry => entry.kind === "space");
  for (const { world, raw } of worlds) {
    assert.doesNotMatch(raw, /https?:\/\//i);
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
