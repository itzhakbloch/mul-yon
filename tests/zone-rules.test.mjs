import assert from "node:assert/strict";
import {
  MAX_ZONE_PARTICIPANTS,
  MAX_ZONES,
  ZONE_DOCUMENT_VERSION,
  ZONE_TYPES,
  describeZoneDocument,
  describeZoneResolution,
  evaluateCombatPermission,
  getZone,
  parseZoneDocument,
  resolveWorldZone,
  serializeZoneDocument,
  validateZoneDocument
} from "../public/src/zone-rules.js";

const clone = value => structuredClone(value);

const zoneDocument = {
  version: 1,
  worldId: "era:1980s:nyc:brooklyn:atlantic-ave",
  zones: [
    {
      zoneId: "market-square",
      type: "safe",
      label: "Market Square",
      bounds: { minX: -10, maxX: 10, minZ: -5, maxZ: 5 },
      reason: "Public square"
    },
    {
      zoneId: "rooftop-arena",
      type: "combat",
      label: "Rooftop Arena",
      bounds: { minX: -4, maxX: 4, minZ: 10, maxZ: 18 },
      consentText: "Entering the rooftop permits friendly combat; elimination respawns you outside.",
      respawn: { x: 0, z: 22 },
      maxParticipants: 8
    },
    {
      zoneId: "back-alley-arena",
      type: "combat",
      label: "Back Alley Arena",
      bounds: { minX: 20, maxX: 26, minZ: 10, maxZ: 16 },
      consentText: "The alley permits combat.",
      respawn: { x: 30, z: 10 }
    }
  ]
};

assert.equal(ZONE_DOCUMENT_VERSION, 1);
assert.deepEqual([...ZONE_TYPES], ["safe", "combat"]);

// ---- Document validation ----
assert.deepEqual(validateZoneDocument(zoneDocument), []);

for (const mutate of [
  document => { document.extra = true; },
  document => { document.version = 2; },
  document => { document.worldId = "../secret"; },
  document => { document.zones = "none"; },
  document => { document.zones.push(clone(document.zones[0])); },
  document => { document.zones[0].type = "pvp"; },
  document => { document.zones[0].label = "x"; },
  document => { document.zones[0].reason = "x".repeat(161); },
  document => { delete document.zones[0].bounds.maxZ; },
  document => { document.zones[0].bounds.minX = 10; },
  document => { document.zones[0].bounds.minZ = 6; },
  document => { document.zones[0].bounds.maxX = NaN; },
  document => { delete document.zones[1].consentText; },
  document => { document.zones[1].consentText = ""; },
  document => { document.zones[1].consentText = "x".repeat(241); },
  document => { delete document.zones[1].respawn; },
  document => { document.zones[1].respawn = { x: 0, z: 12 }; },
  document => { document.zones[1].respawn = { x: NaN, z: 22 }; },
  document => { document.zones[1].maxParticipants = 1; },
  document => { document.zones[1].maxParticipants = MAX_ZONE_PARTICIPANTS + 1; },
  document => { document.zones.push(null); }
]) {
  const bad = clone(zoneDocument);
  mutate(bad);
  assert.ok(validateZoneDocument(bad).length > 0);
}
assert.ok(validateZoneDocument(null).length > 0);

const tooManyZones = clone(zoneDocument);
tooManyZones.zones = Array.from({ length: MAX_ZONES + 1 }, (_, index) => ({
  zoneId: `zone-${index}`,
  type: "safe",
  label: `Zone ${index}`,
  bounds: { minX: index, maxX: index + 1, minZ: 0, maxZ: 1 }
}));
assert.ok(validateZoneDocument(tooManyZones).some(error => /at most 32 zones/.test(error)));

// ---- Parse / serialize / lookup / describe ----
const serialized = serializeZoneDocument(zoneDocument);
const parsed = parseZoneDocument(serialized);
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.zoneDocument, zoneDocument);
assert.notEqual(parsed.zoneDocument, zoneDocument, "parsed document must be detached");
parsed.zoneDocument.zones[0].label = "Mutated";
assert.equal(parseZoneDocument(serialized).zoneDocument.zones[0].label, "Market Square");
assert.equal(parseZoneDocument("not json").ok, false);
assert.equal(parseZoneDocument(JSON.stringify({ version: 9, zones: [] })).ok, false);
assert.equal(parseZoneDocument(42).ok, false);
assert.throws(() => serializeZoneDocument({ ...zoneDocument, version: 9 }), /Invalid zone document/);

const zone = getZone(zoneDocument, "rooftop-arena");
assert.equal(zone.type, "combat");
zone.label = "Mutated";
assert.equal(getZone(zoneDocument, "rooftop-arena").label, "Rooftop Arena");
assert.equal(getZone(zoneDocument, "missing-zone"), null);

assert.ok(describeZoneDocument(zoneDocument).includes("era:1980s:nyc:brooklyn:atlantic-ave"));
assert.ok(describeZoneDocument(zoneDocument).includes("3 zone(s)"));
assert.ok(describeZoneDocument(zoneDocument).includes("1 safe"));
assert.ok(describeZoneDocument(zoneDocument).includes("2 combat"));
assert.ok(describeZoneDocument({}).includes("unavailable"));

// ---- Zone resolution ----
const safe = resolveWorldZone(zoneDocument, { x: 0, z: 0 });
assert.equal(safe.ok, true);
assert.equal(safe.code, "in-zone");
assert.equal(safe.zoneId, "market-square");
assert.equal(safe.zoneType, "safe");
assert.equal(safe.requiresConsent, false);

const combat = resolveWorldZone(zoneDocument, { x: 0, z: 14 });
assert.equal(combat.zoneId, "rooftop-arena");
assert.equal(combat.zoneType, "combat");
assert.equal(combat.requiresConsent, true);
assert.ok(combat.consentText.length > 0);

const outside = resolveWorldZone(zoneDocument, { x: 50, z: 50 });
assert.equal(outside.ok, true);
assert.equal(outside.code, "outside");
assert.equal(outside.zoneId, null);
assert.equal(outside.zoneType, "safe");
assert.equal(outside.label, "Open world");

// Bounds are inclusive.
assert.equal(resolveWorldZone(zoneDocument, { x: 10, z: 5 }).zoneId, "market-square");
assert.equal(resolveWorldZone(zoneDocument, { x: 10.001, z: 5 }).zoneId, null);

// Overlaps: safe zones outrank combat, then the smallest area wins.
const overlapping = clone(zoneDocument);
overlapping.zones.push({
  zoneId: "rooftop-clinic",
  type: "safe",
  label: "Rooftop Clinic",
  bounds: { minX: -1, maxX: 1, minZ: 12, maxZ: 14 },
  reason: "Medical space"
});
overlapping.zones.push({
  zoneId: "market-gazebo",
  type: "safe",
  label: "Market Gazebo",
  bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 }
});
overlapping.zones.push({
  zoneId: "corner-arena",
  type: "combat",
  label: "Corner Arena",
  bounds: { minX: 21, maxX: 25, minZ: 11, maxZ: 15 },
  consentText: "Corner combat only.",
  respawn: { x: 40, z: 40 }
});
assert.equal(resolveWorldZone(overlapping, { x: 0, z: 13 }).zoneId, "rooftop-clinic");
assert.equal(resolveWorldZone(overlapping, { x: 0, z: 13 }).zoneType, "safe");
assert.equal(resolveWorldZone(overlapping, { x: 0, z: 0 }).zoneId, "market-gazebo");
assert.equal(resolveWorldZone(overlapping, { x: 23, z: 13 }).zoneId, "corner-arena");

assert.equal(resolveWorldZone({}, { x: 0, z: 0 }).code, "invalid-zones");
for (const badPosition of [null, { x: 0 }, { x: NaN, z: 0 }, { x: 0, z: 0, extra: 1 }]) {
  assert.equal(resolveWorldZone(zoneDocument, badPosition).code, "invalid-position");
}

// ---- Combat permission ----
const arenaFighter = (x, z, consented = true) => ({ position: { x, z }, consented });

const allowed = evaluateCombatPermission(zoneDocument, {
  attacker: arenaFighter(0, 12),
  target: arenaFighter(2, 16)
});
assert.equal(allowed.allowed, true);
assert.equal(allowed.code, "allowed");
assert.equal(allowed.zoneId, "rooftop-arena");

assert.equal(
  evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(0, 0), target: arenaFighter(2, 2) }).code,
  "safe-zone"
);
assert.equal(
  evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(0, 12), target: arenaFighter(0, 0) }).code,
  "safe-zone"
);
const targetOutside = evaluateCombatPermission(zoneDocument, {
  attacker: arenaFighter(0, 12),
  target: arenaFighter(50, 50)
});
assert.equal(targetOutside.allowed, false);
assert.equal(targetOutside.code, "outside-combat-zone");
assert.equal(targetOutside.zoneId, null);
assert.equal(
  targetOutside.reason,
  "context.target is outside all zones; combat requires both participants inside the same combat arena."
);

const attackerOutside = evaluateCombatPermission(zoneDocument, {
  attacker: arenaFighter(50, 50),
  target: arenaFighter(0, 12)
});
assert.equal(attackerOutside.code, "outside-combat-zone");
assert.equal(
  attackerOutside.reason,
  "context.attacker is outside all zones; combat requires both participants inside the same combat arena."
);

const bothOutside = evaluateCombatPermission(zoneDocument, {
  attacker: arenaFighter(50, 50),
  target: arenaFighter(60, 60)
});
assert.equal(bothOutside.code, "outside-combat-zone");
assert.equal(
  bothOutside.reason,
  "Both participants are outside all zones; combat requires both participants inside the same combat arena."
);

// Arena bounds are inclusive for both participants.
assert.equal(
  evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(-4, 10), target: arenaFighter(4, 18) }).code,
  "allowed"
);
// An overlapping safe zone outranks the combat arena even when both consent.
assert.equal(
  evaluateCombatPermission(overlapping, { attacker: arenaFighter(0, 13), target: arenaFighter(0, 13) }).code,
  "safe-zone"
);
assert.equal(
  evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(0, 12), target: arenaFighter(23, 13) }).code,
  "different-zones"
);
assert.equal(
  evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(0, 12), target: arenaFighter(2, 16, false) }).code,
  "consent-required"
);
assert.equal(
  evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(0, 12, false), target: arenaFighter(2, 16) }).code,
  "consent-required"
);

assert.equal(evaluateCombatPermission(zoneDocument, null).code, "invalid-context");
assert.equal(evaluateCombatPermission(zoneDocument, {}).code, "invalid-context");
assert.equal(evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(0, 12) }).code, "invalid-context");
assert.equal(
  evaluateCombatPermission(zoneDocument, { attacker: arenaFighter(0, 12), target: arenaFighter(2, 16), extra: true }).code,
  "invalid-context"
);
assert.equal(
  evaluateCombatPermission(zoneDocument, {
    attacker: { position: { x: 0, z: 12 }, consented: "yes" },
    target: arenaFighter(2, 16)
  }).code,
  "invalid-context"
);
assert.equal(
  evaluateCombatPermission(zoneDocument, {
    attacker: { position: { x: 0, z: 12 }, consented: true, extra: 1 },
    target: arenaFighter(2, 16)
  }).code,
  "invalid-context"
);
assert.equal(
  evaluateCombatPermission({}, { attacker: arenaFighter(0, 12), target: arenaFighter(2, 16) }).code,
  "invalid-zones"
);

// ---- Descriptions ----
assert.ok(describeZoneResolution(safe).includes("safe"));
assert.ok(describeZoneResolution(safe).includes("Market Square"));
assert.ok(describeZoneResolution(combat).includes("opt-in required"));
assert.ok(describeZoneResolution(outside).includes("open world"));
assert.ok(describeZoneResolution({}).includes("unavailable"));

console.log(
  "Zone rule tests OK: zone schema bounds, safe/combat resolution, overlap priority, arena consent, and same-zone enforcement."
);
