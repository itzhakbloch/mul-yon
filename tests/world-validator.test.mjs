import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { describeWorldValidation, validateWorldDocument, validateWorldPaths } from "../public/src/core/worlds/world-validator.js";

const atlantic = JSON.parse(fs.readFileSync("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", "utf8"));
const greenpoint = JSON.parse(fs.readFileSync("public/worlds/era/1980s/nyc/brooklyn/greenpoint.json", "utf8"));
const TARGET_REALM_TYPES = {
  "era/1980s/nyc/brooklyn/atlantic-ave.json": "era",
  "era/1980s/nyc/brooklyn/greenpoint.json": "era"
};

function makeMinimalFictionWorld(overrides = {}) {
  return {
    id: "kelp-bay",
    realmType: "fiction",
    sceneKind: "ocean",
    name: "Kelp Bay Basin",
    description: "An original fictional underwater basin.",
    spawn: { position: [0, -8, 0], yaw: 0 },
    movementBounds: { minX: -60, maxX: 60, minY: -50, maxY: -1, minZ: -60, maxZ: 60 },
    floor: { size: 120, height: -50, color: [10, 26, 38] },
    ...overrides
  };
}

test("both real Brooklyn world JSONs validate cleanly", () => {
  const resA = validateWorldDocument(atlantic, {
    expectedRealmType: "era",
    targetRealmTypes: TARGET_REALM_TYPES,
    requireStreet: true
  });
  const resG = validateWorldDocument(greenpoint, {
    expectedRealmType: "era",
    targetRealmTypes: TARGET_REALM_TYPES,
    requireStreet: true
  });
  assert.equal(resA.ok, true, resA.errors.join("; "));
  assert.equal(resG.ok, true, resG.errors.join("; "));
  assert.equal(resA.summary.sceneKind, "street");
  assert.equal(resG.summary.realmType, "era");
  assert.match(describeWorldValidation(resA), /valid/);
});

test("non-street fiction ocean and space worlds pass without street fields", () => {
  const ocean = makeMinimalFictionWorld({ sceneKind: "ocean" });
  const space = makeMinimalFictionWorld({
    id: "orbital-drift",
    sceneKind: "space",
    name: "Orbital Drift Station",
    spawn: { position: [0, 0, 0], yaw: 0 },
    movementBounds: { minX: -500, maxX: 500, minY: -200, maxY: 200, minZ: -500, maxZ: 500 },
    floor: { size: 1000, height: -200, color: [4, 6, 12] }
  });
  assert.equal(validateWorldDocument(ocean, { expectedRealmType: "fiction" }).ok, true);
  assert.equal(validateWorldDocument(space, { expectedRealmType: "fiction" }).ok, true);
});

test("rejects external, root-absolute, traversal, and backslash paths", () => {
  assert.ok(validateWorldPaths({ assetPath: "https://cdn.example.com/tex.png" }).length > 0);
  assert.ok(validateWorldPaths({ path: "/worlds/foo.json" }).length > 0);
  assert.ok(validateWorldPaths({ targetWorld: "../secret.json" }).length > 0);
  assert.ok(validateWorldPaths({ src: "foo\\bar.json" }).length > 0);
  assert.deepEqual(validateWorldPaths({ targetWorld: "era/1980s/nyc/brooklyn/greenpoint.json" }), []);
});

test("enforces realm typing and blocks real-world geo leaks in era/fiction", () => {
  const badRealm = makeMinimalFictionWorld({ realmType: "fantasy" });
  assert.ok(validateWorldDocument(badRealm).errors.some(e => e.includes("realmType")));

  const mismatch = makeMinimalFictionWorld({ realmType: "fiction" });
  assert.ok(
    validateWorldDocument(mismatch, { expectedRealmType: "era" }).errors.some(e => e.includes("expected \"era\""))
  );

  const leak = makeMinimalFictionWorld({ geo: { tileProvider: "google-3d" } });
  assert.ok(validateWorldDocument(leak).errors.some(e => e.includes("tileProvider")));
});

test("rejects duplicate IDs across buildings, homes, portals, and cars", () => {
  const dup = structuredClone(atlantic);
  dup.buildings[1].id = dup.buildings[0].id;
  dup.cars[1].id = dup.cars[0].id;
  const res = validateWorldDocument(dup, { expectedRealmType: "era", targetRealmTypes: TARGET_REALM_TYPES });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some(e => e.includes("world.buildings[1].id")));
  assert.ok(res.errors.some(e => e.includes("world.cars[1].id")));
});

test("rejects overlapping home doorways on the same street side", () => {
  const bad = structuredClone(atlantic);
  bad.homes.push({
    ...structuredClone(bad.homes[0]),
    id: "overlapping-door-home",
    doorCenterZ: bad.homes[0].doorCenterZ + 0.4
  });
  const res = validateWorldDocument(bad, { expectedRealmType: "era", targetRealmTypes: TARGET_REALM_TYPES });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some(e => e.includes("overlapping doorways")));
});

test("rejects overlapping zones and zones extending outside movementBounds", () => {
  const bad = structuredClone(atlantic);
  bad.zones.zones[1].bounds.maxZ = bad.zones.zones[0].bounds.minZ + 1;
  bad.zones.zones[1].bounds.minZ = bad.movementBounds.minZ - 10;
  const res = validateWorldDocument(bad, { expectedRealmType: "era", targetRealmTypes: TARGET_REALM_TYPES });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some(e => e.includes("overlapping zones")));
  assert.ok(res.errors.some(e => e.includes("outside movementBounds")));
});

test("rejects missing required fields and ungrounded entities", () => {
  const missing = validateWorldDocument({ id: "empty" });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.some(e => e.includes("world.name")));
  assert.ok(missing.errors.some(e => e.includes("world.spawn")));
  assert.ok(missing.errors.some(e => e.includes("world.movementBounds")));
  assert.ok(missing.errors.some(e => e.includes("world.floor")));

  const buried = makeMinimalFictionWorld({
    floor: { size: 100, height: 0, color: [10, 20, 30] },
    spawn: { position: [0, 1.65, 0], yaw: 0 },
    movementBounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 },
    cars: [{ id: "sunken-car", position: [0, -1, 0] }]
  });
  const res = validateWorldDocument(buried);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some(e => e.includes("below floor height")));
});
