import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_ALIASES,
  MAX_MANIFESTS,
  MAX_PORTALS_PER_WORLD,
  MAX_WORLDS_PER_MANIFEST,
  REALM_TYPES,
  WORLD_REGISTRY_VERSION,
  describeWorldRegistry,
  isSafeWorldPath,
  isWorldId,
  resolveWorldRegistry,
  validateRealmManifest,
  validateRootRegistry,
  validateWorldPortals,
  validateWorldRegistry
} from "../public/src/core/worlds/world-registry.js";

const clone = value => structuredClone(value);
const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const rootRegistry = readJson("../public/worlds/registry.json");
const eraManifest = readJson("../public/worlds/era/1980s/manifest.json");
const atlanticWorld = readJson("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const greenpointWorld = readJson("../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");
const manifestsInput = rootRegistry.manifests.map(entry => ({
  path: entry.path,
  manifest: readJson(`../public/worlds/${entry.path}`)
}));
const worldsInput = [
  { path: "era/1980s/nyc/brooklyn/atlantic-ave.json", document: atlanticWorld },
  { path: "era/1980s/nyc/brooklyn/greenpoint.json", document: greenpointWorld }
];
const targetRealmTypes = {
  "era/1980s/nyc/brooklyn/atlantic-ave.json": "era",
  "era/1980s/nyc/brooklyn/greenpoint.json": "era",
  "fiction/other/zone.json": "fiction"
};

assert.equal(WORLD_REGISTRY_VERSION, 1);
assert.deepEqual([...REALM_TYPES], ["real-world", "era", "fiction"]);
assert.equal(isSafeWorldPath("era/1980s/manifest.json"), true);
assert.equal(isSafeWorldPath("../secret.json"), false);
assert.equal(isSafeWorldPath("/absolute.json"), false);
assert.equal(isSafeWorldPath("back\\slash.json"), false);
assert.equal(isSafeWorldPath("not-json"), false);
assert.equal(isSafeWorldPath("a/../b.json"), false);
assert.equal(isWorldId("era:1980s:nyc:brooklyn"), true);
assert.equal(isWorldId("bad id"), false);
assert.equal(isWorldId("a..b"), false);
assert.equal(isWorldId(`a${"b".repeat(120)}`), false);

// ---- Root registry ----
assert.deepEqual(validateRootRegistry(rootRegistry), []);
for (const mutate of [
  registry => { registry.extra = true; },
  registry => { registry.version = 2; },
  registry => { registry.manifests = "none"; },
  registry => { registry.manifests[0].extra = true; },
  registry => { registry.manifests[0].realmType = "alternate"; },
  registry => { registry.manifests[0].path = "../secret.json"; },
  registry => { registry.manifests[0].path = "/absolute/manifest.json"; },
  registry => { registry.manifests[0].path = "era/1980s/manifest"; },
  registry => { registry.manifests[0].path = "fiction/1980s/manifest.json"; },
  registry => { registry.manifests.push(clone(registry.manifests[0])); },
  registry => { registry.aliases = "none"; },
  registry => { registry.aliases["Not Alias"] = "era/1980s/nyc/brooklyn/atlantic-ave.json"; },
  registry => { registry.aliases.mulyon = "../secret.json"; },
  registry => {
    registry.manifests = Array.from({ length: MAX_MANIFESTS + 1 }, (_, index) => ({
      realmType: "era",
      path: `era/${index}/manifest.json`
    }));
  },
  registry => {
    registry.aliases = Object.fromEntries(
      Array.from({ length: MAX_ALIASES + 1 }, (_, index) => [
        `alias-${index}`,
        "era/1980s/nyc/brooklyn/atlantic-ave.json"
      ])
    );
  }
]) {
  const bad = clone(rootRegistry);
  mutate(bad);
  assert.ok(validateRootRegistry(bad).length > 0);
}
assert.ok(validateRootRegistry(null).length > 0);

// ---- Realm manifest ----
assert.deepEqual(validateRealmManifest(eraManifest), []);
for (const mutate of [
  manifest => { manifest.extra = true; },
  manifest => { manifest.version = 2; },
  manifest => { manifest.realmType = "alternate"; },
  manifest => { manifest.realmId = "1980s"; },
  manifest => { manifest.label = "x"; },
  manifest => { manifest.bundles = "none"; },
  manifest => { manifest.bundles.Venues = "nyc/brooklyn/venues"; },
  manifest => { manifest.bundles.venues = "../outside"; },
  manifest => { manifest.worlds = "none"; },
  manifest => { manifest.worlds[0].extra = true; },
  manifest => { manifest.worlds[0].worldId = "bad id"; },
  manifest => { manifest.worlds[1].worldId = manifest.worlds[0].worldId; },
  manifest => { manifest.worlds[1].path = manifest.worlds[0].path; },
  manifest => { manifest.worlds[0].parentId = "fiction:other"; },
  manifest => { manifest.worlds[0].realmType = "fiction"; },
  manifest => { manifest.worlds[0].path = "../secret.json"; },
  manifest => { manifest.worlds[0].venues = "none"; },
  manifest => { manifest.worlds[0].venues = ["Bad Venue"]; },
  manifest => { manifest.worlds[0].venues = ["arcade", "arcade"]; },
  manifest => {
    manifest.worlds[0].venues = Array.from({ length: 33 }, (_, index) => `venue-${index}`);
  },
  manifest => {
    manifest.worlds = Array.from({ length: MAX_WORLDS_PER_MANIFEST + 1 }, (_, index) => ({
      worldId: `era:1980s:extra:${index}`,
      parentId: "era:1980s",
      realmType: "era",
      path: `extra/world-${index}.json`,
      venues: []
    }));
  }
]) {
  const bad = clone(eraManifest);
  mutate(bad);
  assert.ok(validateRealmManifest(bad).length > 0);
}
assert.ok(validateRealmManifest(null).length > 0);

// ---- Portal references ----
assert.deepEqual(validateWorldPortals(atlanticWorld.portals, { realmType: "era", targetRealmTypes }), []);
assert.deepEqual(validateWorldPortals(greenpointWorld.portals, { realmType: "era", targetRealmTypes }), []);
assert.deepEqual(validateWorldPortals([], { realmType: "era", targetRealmTypes }), []);
const basePortal = atlanticWorld.portals[0];
for (const mutate of [
  portal => { portal.extra = true; },
  portal => { portal.id = "Bad Portal"; },
  portal => { portal.label = "x"; },
  portal => { portal.position = [0]; },
  portal => { portal.position = [0, NaN]; },
  portal => { portal.direction = 0; },
  portal => { portal.width = 0.1; },
  portal => { portal.height = 11; },
  portal => { portal.targetWorld = "../secret.json"; },
  portal => { portal.targetSpawn = [0, 1]; },
  portal => { portal.targetYaw = NaN; },
  portal => { portal.targetYaw = 361; },
  portal => { portal.pillarColor = [1, 2]; },
  portal => { portal.pillarColor = [1, 2, 256]; },
  portal => { portal.targetRealmType = "alternate"; },
  portal => { portal.targetWorld = "era/1980s/nyc/brooklyn/missing.json"; },
  portal => { portal.targetWorld = "fiction/other/zone.json"; }
]) {
  const bad = clone(basePortal);
  mutate(bad);
  assert.ok(validateWorldPortals([bad], { realmType: "era", targetRealmTypes }).length > 0);
}
assert.ok(
  validateWorldPortals(
    Array.from({ length: MAX_PORTALS_PER_WORLD + 1 }, (_, index) => ({ ...clone(basePortal), id: `portal-${index}` })),
    { realmType: "era", targetRealmTypes }
  ).length > 0
);
assert.ok(validateWorldPortals("none", { realmType: "era", targetRealmTypes }).length > 0);
assert.ok(validateWorldPortals([], { realmType: "alternate" }).length > 0);
assert.ok(validateWorldPortals([], { targetRealmTypes: "none" }).length > 0);

// Explicit cross-realm gating: the portal must declare the target realm type.
const crossRealmPortal = { ...clone(basePortal), targetWorld: "fiction/other/zone.json" };
assert.ok(
  validateWorldPortals([crossRealmPortal], { realmType: "era", targetRealmTypes }).some(error =>
    /cross-realm portal/.test(error)
  )
);
assert.deepEqual(
  validateWorldPortals([{ ...clone(crossRealmPortal), targetRealmType: "fiction" }], {
    realmType: "era",
    targetRealmTypes
  }),
  []
);
assert.ok(
  validateWorldPortals([{ ...clone(crossRealmPortal), targetRealmType: "era" }], {
    realmType: "era",
    targetRealmTypes
  }).length > 0
);
assert.ok(
  validateWorldPortals([{ ...clone(basePortal), targetRealmType: "fiction" }], {
    realmType: "era",
    targetRealmTypes
  }).length > 0
);

// ---- Registry resolution ----
const resolution = resolveWorldRegistry({ registry: rootRegistry, manifests: manifestsInput });
assert.equal(resolution.ok, true);
assert.deepEqual(resolution.errors, []);
assert.equal(resolution.worlds.length, 13);
assert.deepEqual(
  resolution.worlds.filter(world => world.realmType === "era").map(world => world.worldId).sort(),
  ["era:1980s:nyc:brooklyn:atlantic-ave", "era:1980s:nyc:brooklyn:greenpoint"]
);
assert.equal(resolution.worlds.filter(world => world.realmType === "real-world").length, 6);
assert.equal(resolution.worlds.filter(world => world.realmType === "fiction").length, 5);
assert.deepEqual(resolution.aliases.mulyon, {
  path: "era/1980s/nyc/brooklyn/atlantic-ave.json",
  worldId: "era:1980s:nyc:brooklyn:atlantic-ave"
});
assert.equal(resolution.aliases["greenpoint-1984"].worldId, "era:1980s:nyc:brooklyn:greenpoint");

const missingManifest = resolveWorldRegistry({ registry: rootRegistry, manifests: [] });
assert.equal(missingManifest.ok, false);
assert.ok(missingManifest.errors.some(error => /was not provided/.test(error)));
const extraManifest = resolveWorldRegistry({
  registry: rootRegistry,
  manifests: [...manifestsInput, { path: "era/1990s/manifest.json", manifest: { ...clone(eraManifest), realmId: "era:1990s", worlds: [] } }]
});
assert.equal(extraManifest.ok, false);
assert.ok(extraManifest.errors.some(error => /not listed in registry/.test(error)));
const mismatchedManifest = resolveWorldRegistry({
  registry: rootRegistry,
  manifests: [{ path: "era/1980s/manifest.json", manifest: { ...clone(eraManifest), realmType: "fiction", realmId: "fiction:1980s", worlds: [] } }]
});
assert.equal(mismatchedManifest.ok, false);
assert.ok(mismatchedManifest.errors.some(error => /does not match registry/.test(error)));
const ghostAliasRegistry = clone(rootRegistry);
ghostAliasRegistry.aliases.ghost = "era/1980s/nyc/brooklyn/ghost.json";
const ghostAlias = resolveWorldRegistry({ registry: ghostAliasRegistry, manifests: manifestsInput });
assert.equal(ghostAlias.ok, false);
assert.ok(ghostAlias.errors.some(error => /not a registered world/.test(error)));
assert.equal(resolveWorldRegistry({ registry: rootRegistry, manifests: "none" }).ok, false);
assert.equal(resolveWorldRegistry({ registry: null, manifests: [] }).ok, false);

// ---- Full registry validation ----
assert.deepEqual(
  validateWorldRegistry({ registry: rootRegistry, manifests: manifestsInput, worlds: worldsInput }),
  []
);
for (const mutate of [
  input => { input.worlds = "none"; },
  input => { input.worlds[0].extra = true; },
  input => { input.worlds[0].path = "era/1980s/nyc/brooklyn/unregistered.json"; },
  input => { input.worlds[1].path = input.worlds[0].path; },
  input => { input.worlds[0].document = "none"; },
  input => { input.worlds[0].document.realmType = "fiction"; },
  input => { input.worlds[0].document.portals[0].targetWorld = "era/1980s/nyc/brooklyn/missing.json"; },
  input => { input.worlds[0].document.portals[0].id = "Bad Portal"; }
]) {
  const bad = {
    registry: clone(rootRegistry),
    manifests: clone(manifestsInput),
    worlds: clone(worldsInput)
  };
  mutate(bad);
  assert.ok(validateWorldRegistry(bad).length > 0);
}

// ---- Description ----
assert.ok(describeWorldRegistry(resolution).includes("13 world(s)"));
assert.ok(describeWorldRegistry(resolution).includes("3 alias(es)"));
assert.ok(describeWorldRegistry(resolution).includes("era 2"));
assert.ok(describeWorldRegistry(missingManifest).includes("unavailable"));
assert.ok(describeWorldRegistry(null).includes("unavailable"));

console.log(
  "World registry tests OK: registry/manifest schema, realmType gating, world id/path resolution, aliases, and typed portal targets."
);
