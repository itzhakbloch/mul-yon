import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  buildUnderwaterZone,
  snapshotUnderwaterZone,
  validateUnderwaterWorld
} from "../public/src/biomes/underwater-scene.js";
import { getSpeciesPalette } from "../public/src/biomes/fish-schooling.js";
import { validateShipwreck } from "../public/src/biomes/shipwreck-generator.js";

const HARBOR_URL = new URL("../public/worlds/real-world/ocean/harbor-reef-dive.json", import.meta.url);
const TRENCH_URL = new URL("../public/worlds/fiction/deep-sea/abyssal-trench.json", import.meta.url);

const load = async url => {
  const raw = await readFile(url, "utf8");
  return { raw, world: JSON.parse(raw) };
};

const entityIds = world => [
  world.submarineDock.id,
  ...world.portals.map(entry => entry.id),
  ...world.wrecks.map(entry => entry.id),
  ...world.fishSchools.map(entry => entry.id),
  ...world.vents.map(entry => entry.id),
  ...world.structures.map(entry => entry.id),
  ...world.pressureZones.map(entry => entry.id)
];

const footprints = world => [
  ...world.wrecks.map(wreck => ({ id: wreck.id, x: wreck.position[0], z: wreck.position[1], radius: wreck.clearance ?? 8 })),
  { id: world.submarineDock.id, x: world.submarineDock.position[0], z: world.submarineDock.position[2], radius: world.submarineDock.radius ?? 4 },
  ...world.portals.map(portal => ({ id: portal.id, x: portal.position[0], z: portal.position[2], radius: portal.radius ?? 2.5 })),
  ...world.structures.map(structure => ({ id: structure.id, x: structure.position[0], z: structure.position[2], radius: structure.radius ?? 3 }))
];

test("both dive worlds load as valid JSON and pass the ocean schema", async () => {
  for (const [url, realm] of [[HARBOR_URL, "real-world"], [TRENCH_URL, "fiction"]]) {
    const { world } = await load(url);
    assert.equal(world.realm, realm);
    assert.ok(world.worldId.startsWith(`${realm}:`));
    assert.equal(world.environment, "ocean");
    assert.equal(typeof world.safeZone, "boolean");
    const validation = validateUnderwaterWorld(world);
    assert.equal(validation.ok, true, `${world.id}: ${validation.errors.join(", ")}`);
  }
  const harbor = (await load(HARBOR_URL)).world;
  const trench = (await load(TRENCH_URL)).world;
  assert.match(HARBOR_URL.pathname, /\/real-world\/ocean\//);
  assert.match(TRENCH_URL.pathname, /\/fiction\/deep-sea\//);
  assert.notEqual(harbor.id, trench.id);
  assert.notEqual(harbor.worldId, trench.worldId);
});

test("world and entity ids are unique and safe pockets resolve", async () => {
  const worlds = [(await load(HARBOR_URL)).world, (await load(TRENCH_URL)).world];
  assert.equal(new Set(worlds.map(world => world.worldId)).size, 2);
  assert.equal(new Set(worlds.map(world => world.id)).size, 2);
  for (const world of worlds) {
    const ids = entityIds(world);
    assert.equal(new Set(ids).size, ids.length, `${world.id} has duplicate entity ids`);
    for (const pocket of world.safePockets) assert.ok(ids.includes(pocket), `${world.id} safe pocket ${pocket} is unknown`);
  }
});

test("portals target world ids, never paths or external URLs", async () => {
  const knownTargets = new Set(["greenpoint-1984", "fiction-gate"]);
  for (const url of [HARBOR_URL, TRENCH_URL]) {
    const { world } = await load(url);
    const targets = [world.submarineDock.surfacePortal.targetWorldId, ...world.portals.map(portal => portal.targetWorldId)];
    for (const target of targets) {
      assert.equal(typeof target, "string");
      assert.ok(!target.startsWith("/") && !target.includes("\\") && !target.endsWith(".json"));
      assert.match(target, /^[a-z][a-z0-9-]*$/);
      assert.ok(knownTargets.has(target), `unexpected target ${target}`);
    }
    assert.ok(world.portals.some(portal => portal.realmGate === true), "cross-realm exits must be explicit gates");
  }
});

test("solid anchors never overlap and stay inside bounded dimensions", async () => {
  for (const url of [HARBOR_URL, TRENCH_URL]) {
    const { world } = await load(url);
    const { width, depth, maxDepth } = world.dimensions;
    assert.ok(width >= 40 && width <= 2000);
    assert.ok(depth >= 40 && depth <= 2000);
    assert.ok(maxDepth >= 5 && maxDepth <= 500);
    const spawn = world.spawn.position;
    assert.ok(Math.abs(spawn[0]) <= width / 2 && Math.abs(spawn[2]) <= depth / 2);
    assert.ok(spawn[1] <= 0 && spawn[1] >= -maxDepth);
    for (const entity of footprints(world)) {
      assert.ok(Math.abs(entity.x) <= width / 2 && Math.abs(entity.z) <= depth / 2, `${entity.id} out of bounds`);
    }
    const list = footprints(world);
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const distance = Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z);
        assert.ok(distance >= list[i].radius + list[j].radius - 1e-9, `${list[i].id} overlaps ${list[j].id}`);
      }
    }
    for (const zone of world.pressureZones) {
      assert.ok(zone.minDepth <= zone.maxDepth);
      assert.ok(zone.maxDepth <= maxDepth);
      assert.equal(typeof zone.warning, "string");
    }
  }
});

test("generator hydration succeeds for both worlds and grounds every wreck", async () => {
  for (const url of [HARBOR_URL, TRENCH_URL]) {
    const { world } = await load(url);
    const hydrated = buildUnderwaterZone(world);
    assert.equal(hydrated.ok, true, hydrated.errors.join(", "));
    const zone = hydrated.zone;
    assert.equal(zone.worldId, world.worldId);
    assert.equal(zone.realm, world.realm);
    assert.equal(zone.safeZone, world.safeZone);
    assert.equal(zone.wrecks.length, world.wrecks.length);
    assert.equal(zone.bubbles.count, world.vents.length);
    assert.equal(zone.schools.length, world.fishSchools.length);
    assert.equal(zone.flora.count, world.flora.count, `flora ${zone.flora.count}`);
    for (const wreck of zone.wrecks) {
      const validation = validateShipwreck(wreck, (x, z) => zone.heightfield.heightAt(x, z));
      assert.equal(validation.ok, true, `${wreck.id}: ${validation.errors.join(", ")}`);
      for (const part of wreck.parts.filter(entry => entry.grounded)) {
        assert.equal(part.position[1], zone.heightfield.heightAt(part.position[0], part.position[2]));
      }
    }
    assert.ok(zone.lighting.ramp.length > 2);
    assert.ok(zone.lighting.deepest.fogDensity >= zone.lighting.surface.fogDensity);

    const replay = buildUnderwaterZone(world);
    assert.deepEqual(snapshotUnderwaterZone(zone), snapshotUnderwaterZone(replay.zone), "hydration is deterministic");
  }
});

test("real-world and fiction biology stay separated", async () => {
  const harbor = (await load(HARBOR_URL)).world;
  const trench = (await load(TRENCH_URL)).world;
  const fictionalKinds = ["glow-weed", "vent-tube"];
  assert.equal(harbor.flora.kinds.some(kind => fictionalKinds.includes(kind)), false);
  assert.ok(trench.flora.kinds.includes("glow-weed"));
  for (const school of harbor.fishSchools) assert.equal(getSpeciesPalette(school.species).realm, "real-world");
  for (const school of trench.fishSchools) assert.equal(getSpeciesPalette(school.species).realm, "fiction");
  assert.equal(harbor.safeZone, true, "harbor reef is a protected practice zone");
  assert.equal(typeof trench.safeZone, "boolean");
  assert.ok(trench.safePockets.length > 0, "trench still declares protected pockets");
});

test("world JSON carries no PII, crypto secrets, or external URLs", async () => {
  for (const url of [HARBOR_URL, TRENCH_URL]) {
    const { raw, world } = await load(url);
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
