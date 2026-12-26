import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  BROOKLYN_CANONICAL_WORLD_IDS,
  BROOKLYN_LEGACY_WORLD_ID_ALIASES,
  isBrooklynCanonicalWorldId,
  isBrooklynLegacyWorldId,
  isBrooklynWorldId,
  legacyBrooklynWorldIdForCanonical,
  normalizeBrooklynWorldId,
  resolveBrooklynWorldId
} from "../public/worlds/packages/brooklyn-1984/src/data/brooklyn-world-id.js";
import {
  normalizePortalEntry,
  normalizePortalList
} from "../public/src/core/engine/portal-normalizer.js";

const ROOT = process.cwd();

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
}

test("brooklyn-world-id: legacy aliases normalize to manifest-canonical worldIds", () => {
  assert.deepEqual(BROOKLYN_CANONICAL_WORLD_IDS, [
    "era:1980s:nyc:brooklyn:atlantic-ave",
    "era:1980s:nyc:brooklyn:greenpoint"
  ]);
  assert.deepEqual(BROOKLYN_LEGACY_WORLD_ID_ALIASES, {
    "brooklyn-1984": "era:1980s:nyc:brooklyn:atlantic-ave",
    "greenpoint-1984": "era:1980s:nyc:brooklyn:greenpoint"
  });

  assert.equal(normalizeBrooklynWorldId("brooklyn-1984"), "era:1980s:nyc:brooklyn:atlantic-ave");
  assert.equal(normalizeBrooklynWorldId("greenpoint-1984"), "era:1980s:nyc:brooklyn:greenpoint");
  assert.equal(normalizeBrooklynWorldId(" era:1980s:nyc:brooklyn:atlantic-ave "), "era:1980s:nyc:brooklyn:atlantic-ave");
  assert.equal(normalizeBrooklynWorldId("unknown-world"), "unknown-world");
  assert.equal(normalizeBrooklynWorldId(""), "");
  assert.equal(normalizeBrooklynWorldId(null), "");

  assert.equal(isBrooklynLegacyWorldId("brooklyn-1984"), true);
  assert.equal(isBrooklynLegacyWorldId("greenpoint-1984"), true);
  assert.equal(isBrooklynLegacyWorldId("era:1980s:nyc:brooklyn:atlantic-ave"), false);

  assert.equal(isBrooklynCanonicalWorldId("era:1980s:nyc:brooklyn:atlantic-ave"), true);
  assert.equal(isBrooklynCanonicalWorldId("era:1980s:nyc:brooklyn:greenpoint"), true);
  assert.equal(isBrooklynCanonicalWorldId("brooklyn-1984"), false);

  assert.equal(isBrooklynWorldId("brooklyn-1984"), true);
  assert.equal(isBrooklynWorldId("era:1980s:nyc:brooklyn:greenpoint"), true);
  assert.equal(isBrooklynWorldId("real-world:ocean:harbor-reef-dive"), false);

  assert.equal(legacyBrooklynWorldIdForCanonical("era:1980s:nyc:brooklyn:atlantic-ave"), "brooklyn-1984");
  assert.equal(legacyBrooklynWorldIdForCanonical("era:1980s:nyc:brooklyn:greenpoint"), "greenpoint-1984");
  assert.equal(legacyBrooklynWorldIdForCanonical("brooklyn-1984"), null);
});

test("brooklyn-world-id: resolveBrooklynWorldId returns structured compatibility metadata", () => {
  assert.deepEqual(resolveBrooklynWorldId("brooklyn-1984"), {
    input: "brooklyn-1984",
    canonicalWorldId: "era:1980s:nyc:brooklyn:atlantic-ave",
    legacyWorldId: "brooklyn-1984",
    isBrooklyn: true,
    isLegacyAlias: true,
    isCanonical: false
  });

  assert.deepEqual(resolveBrooklynWorldId("era:1980s:nyc:brooklyn:greenpoint"), {
    input: "era:1980s:nyc:brooklyn:greenpoint",
    canonicalWorldId: "era:1980s:nyc:brooklyn:greenpoint",
    legacyWorldId: "greenpoint-1984",
    isBrooklyn: true,
    isLegacyAlias: false,
    isCanonical: true
  });

  assert.deepEqual(resolveBrooklynWorldId("  mulyon  "), {
    input: "mulyon",
    canonicalWorldId: null,
    legacyWorldId: null,
    isBrooklyn: false,
    isLegacyAlias: false,
    isCanonical: false
  });

  assert.deepEqual(resolveBrooklynWorldId(undefined), {
    input: "",
    canonicalWorldId: null,
    legacyWorldId: null,
    isBrooklyn: false,
    isLegacyAlias: false,
    isCanonical: false
  });
});

test("stage2b seam: Brooklyn world JSON legacy ids coexist with canonical registry/zone ids", () => {
  const registry = readJson("public/worlds/registry.json");
  const manifest = readJson("public/worlds/era/1980s/manifest.json");
  const atlantic = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
  const greenpoint = readJson("public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");

  const aliases = registry.aliases;
  assert.equal(aliases.mulyon, "era/1980s/nyc/brooklyn/atlantic-ave.json");
  assert.equal(aliases["greenpoint-1984"], "era/1980s/nyc/brooklyn/greenpoint.json");

  const manifestByPath = new Map(manifest.worlds.map(entry => [entry.path, entry.worldId]));
  assert.equal(manifestByPath.get("nyc/brooklyn/atlantic-ave.json"), "era:1980s:nyc:brooklyn:atlantic-ave");
  assert.equal(manifestByPath.get("nyc/brooklyn/greenpoint.json"), "era:1980s:nyc:brooklyn:greenpoint");

  // Legacy JSON ids remain for compatibility; canonical ids are the registry contract.
  assert.equal(atlantic.id, "brooklyn-1984");
  assert.equal(greenpoint.id, "greenpoint-1984");
  assert.equal(normalizeBrooklynWorldId(atlantic.id), "era:1980s:nyc:brooklyn:atlantic-ave");
  assert.equal(normalizeBrooklynWorldId(greenpoint.id), "era:1980s:nyc:brooklyn:greenpoint");

  // Canonical ids already used by zone/inspectable-prop metadata should resolve as canonical Brooklyn ids.
  assert.equal(atlantic.zones.worldId, "era:1980s:nyc:brooklyn:atlantic-ave");
  assert.equal(greenpoint.zones.worldId, "era:1980s:nyc:brooklyn:greenpoint");
  assert.equal(isBrooklynCanonicalWorldId(atlantic.zones.worldId), true);
  assert.equal(isBrooklynCanonicalWorldId(greenpoint.zones.worldId), true);
});

test("portal schema compatibility: Brooklyn targetWorld 2D portals normalize with realm/type inference", () => {
  const atlantic = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
  const greenpoint = readJson("public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");
  const atlanticPortal = atlantic.portals[0];
  const greenpointPortal = greenpoint.portals[0];

  const a = normalizePortalEntry(atlanticPortal, { sourceRealmType: "era" });
  assert.equal(a.ok, true);
  assert.equal(a.portal.schema, "brooklyn");
  assert.equal(a.portal.targetRef, "era/1980s/nyc/brooklyn/greenpoint.json");
  assert.deepEqual(a.portal.position2D, [0, -42.5]);
  assert.deepEqual(a.portal.position3D, [0, 0, -42.5]);
  assert.equal(a.portal.targetRealmType, "era");
  assert.equal(a.portal.realmGate, false);

  const g = normalizePortalEntry(greenpointPortal, { sourceRealmType: "era" });
  assert.equal(g.ok, true);
  assert.equal(g.portal.schema, "brooklyn");
  assert.equal(g.portal.targetRef, "era/1980s/nyc/brooklyn/atlantic-ave.json");
  assert.deepEqual(g.portal.position2D, [0, 22.5]);
  assert.deepEqual(g.portal.position3D, [0, 0, 22.5]);
  assert.equal(g.portal.realmGate, false);

  const list = normalizePortalList(atlantic.portals, { sourceRealmType: "era" });
  assert.equal(list.ok, true);
  assert.equal(list.portals.length, 1);
});

test("portal schema compatibility: expansion targetWorldId 3D portals normalize and preserve realmGate semantics", () => {
  const reef = readJson("public/worlds/real-world/ocean/harbor-reef-dive.json");
  const orbit = readJson("public/worlds/real-world/space/solar-orbit.json");
  const reefReturn = reef.portals.find(portal => portal.id === "harbor-surface-return");
  const orbitToLunar = orbit.portals.find(portal => portal.id === "solar-to-lunar");
  const orbitToLaunchpad = orbit.portals.find(portal => portal.id === "solar-to-launchpad");

  assert.ok(reefReturn);
  assert.ok(orbitToLunar);
  assert.ok(orbitToLaunchpad);

  const r = normalizePortalEntry(reefReturn, { sourceRealmType: "real-world" });
  assert.equal(r.ok, true);
  assert.equal(r.portal.schema, "expansion");
  assert.equal(r.portal.targetRef, "greenpoint-1984");
  assert.deepEqual(r.portal.position3D, [0, -3, 95]);
  assert.deepEqual(r.portal.position2D, [0, 95]);
  assert.equal(r.portal.realmGate, true);
  assert.equal(r.portal.targetRealmType, null); // alias target cannot be inferred without registry map

  const lunar = normalizePortalEntry(orbitToLunar, { sourceRealmType: "real-world" });
  assert.equal(lunar.ok, true);
  assert.equal(lunar.portal.schema, "expansion");
  assert.deepEqual(lunar.portal.position3D, [0, 0, 1800]);
  assert.equal(lunar.portal.realmGate, false); // same realm, explicit false

  const launchpad = normalizePortalEntry(orbitToLaunchpad, { sourceRealmType: "real-world" });
  assert.equal(launchpad.ok, true);
  assert.equal(launchpad.portal.schema, "expansion");
  assert.deepEqual(launchpad.portal.position3D, [0, 0, -1800]);
  assert.equal(launchpad.portal.realmGate, false);

  // Cross-realm inference when realmGate is omitted.
  const inferred = normalizePortalEntry(
    { id: "cross-realm", label: "Dive", position: [1, 2, 3], targetWorldId: "real-world:ocean:harbor-reef-dive" },
    { sourceRealmType: "era" }
  );
  assert.equal(inferred.ok, true);
  assert.equal(inferred.portal.realmGate, true);
  assert.equal(inferred.portal.targetRealmType, "real-world");
});

test("portal schema compatibility: malformed portal contracts are rejected without throwing", () => {
  assert.deepEqual(normalizePortalEntry(null), {
    ok: false,
    errors: ["portal: expected a plain object"],
    portal: null
  });

  const missingTarget = normalizePortalEntry({ id: "bad", label: "Bad", position: [0, 0] });
  assert.equal(missingTarget.ok, false);
  assert.match(missingTarget.errors.join(" | "), /targetWorld or targetWorldId is required/);

  const badPosition = normalizePortalEntry({ id: "bad-pos", targetWorldId: "greenpoint-1984", position: [0, "x", 2] });
  assert.equal(badPosition.ok, false);
  assert.match(badPosition.errors.join(" | "), /position/);

  const mixedList = normalizePortalList([
    { id: "ok", label: "Ok", position: [0, 0], targetWorld: "era/1980s/nyc/brooklyn/greenpoint.json" },
    { id: "broken" }
  ], { sourceRealmType: "era" });
  assert.equal(mixedList.ok, false);
  assert.equal(mixedList.portals.length, 1);
  assert.equal(mixedList.errors.length > 0, true);
});
