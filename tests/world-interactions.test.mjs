import assert from "node:assert/strict";
import {
  DEFAULT_MAX_RESULTS,
  INTERACTION_ACTIONS,
  INTERACTION_KINDS,
  INTERACTION_MODES,
  MAX_INTERACTION_ANCHORS,
  MAX_RESULTS_LIMIT,
  WORLD_INTERACTIONS_VERSION,
  describeInteractionAnchors,
  describeWorldInteractions,
  getInteractionAnchor,
  normalizeInteractionSnapshot,
  parseInteractionAnchors,
  resolveWorldInteractions,
  serializeInteractionAnchors,
  validateInteractionAnchors
} from "../public/src/world-interactions.js";

const clone = value => structuredClone(value);

const atlanticWorld = "era:1980s:nyc:brooklyn:atlantic-ave";
const greenpointWorld = "era:1980s:nyc:brooklyn:greenpoint";

const anchorsDocument = {
  version: 1,
  anchors: [
    {
      anchorId: "atlantic-books-door",
      kind: "storefront",
      worldId: atlanticWorld,
      targetId: "atlantic-books",
      label: "Browse Atlantic Books & Curios",
      position: { x: 0, z: 0 },
      radiusMeters: 3
    },
    {
      anchorId: "marina-diner-door",
      kind: "storefront",
      worldId: atlanticWorld,
      targetId: "marina-diner-counter",
      label: "Order at the Marina Diner counter",
      position: { x: 3, z: 4 },
      radiusMeters: 6
    },
    {
      anchorId: "theater-screen",
      kind: "theater",
      worldId: atlanticWorld,
      targetId: "theater-corner-clip",
      label: "Watch the theater screening",
      position: { x: 10, z: 10 },
      radiusMeters: 5,
      mode: "interior"
    },
    {
      anchorId: "greenpoint-florist-door",
      kind: "storefront",
      worldId: greenpointWorld,
      targetId: "greenpoint-florist",
      label: "Browse Greenpoint Florist",
      position: { x: 0, z: 0 },
      radiusMeters: 2.5
    }
  ]
};

const snapshot = (worldId, mode, x, z) => ({ worldId, mode, position: { x, z } });

assert.equal(WORLD_INTERACTIONS_VERSION, 1);
assert.deepEqual([...INTERACTION_KINDS], ["storefront", "theater"]);
assert.deepEqual([...INTERACTION_MODES], ["exterior", "interior", "any"]);
assert.equal(INTERACTION_ACTIONS.storefront, "browse-storefront");
assert.equal(INTERACTION_ACTIONS.theater, "watch-theater");
assert.equal(DEFAULT_MAX_RESULTS, 3);

// ---- Anchor document validation ----
assert.deepEqual(validateInteractionAnchors(anchorsDocument), []);

const unknownDocumentField = clone(anchorsDocument);
unknownDocumentField.extra = true;
assert.ok(validateInteractionAnchors(unknownDocumentField).some(error => /unknown field/.test(error)));

const badVersion = clone(anchorsDocument);
badVersion.version = 2;
assert.ok(validateInteractionAnchors(badVersion).some(error => /version/.test(error)));

assert.ok(validateInteractionAnchors({ ...clone(anchorsDocument), anchors: "none" }).some(error => /expected an array/.test(error)));
assert.ok(validateInteractionAnchors(null).length > 0);

const duplicateAnchor = clone(anchorsDocument);
duplicateAnchor.anchors.push(clone(duplicateAnchor.anchors[0]));
assert.ok(validateInteractionAnchors(duplicateAnchor).some(error => /duplicate anchor/.test(error)));

for (const mutate of [
  anchor => { anchor.extra = true; },
  anchor => { anchor.kind = "arcade"; },
  anchor => { anchor.worldId = "../secret"; },
  anchor => { anchor.targetId = "Not_Kebab"; },
  anchor => { anchor.label = "x"; },
  anchor => { anchor.position = { x: 0 }; },
  anchor => { anchor.position = { x: Infinity, z: 0 }; },
  anchor => { anchor.position = { x: 0, z: 100001 }; },
  anchor => { anchor.radiusMeters = 0.4; },
  anchor => { anchor.radiusMeters = 51; },
  anchor => { anchor.mode = "outside"; }
]) {
  const bad = clone(anchorsDocument);
  mutate(bad.anchors[0]);
  assert.ok(validateInteractionAnchors(bad).length > 0);
}

const tooManyAnchors = {
  version: 1,
  anchors: Array.from({ length: MAX_INTERACTION_ANCHORS + 1 }, (_, index) => ({
    anchorId: `anchor-${index}`,
    kind: "storefront",
    worldId: "world-a",
    targetId: `target-${index}`,
    label: `Anchor ${index}`,
    position: { x: index, z: 0 },
    radiusMeters: 1
  }))
};
assert.ok(validateInteractionAnchors(tooManyAnchors).some(error => /at most 128 anchors/.test(error)));

// ---- Parse / serialize / lookup / describe ----
const serialized = serializeInteractionAnchors(anchorsDocument);
const parsed = parseInteractionAnchors(serialized);
assert.deepEqual(parsed, anchorsDocument);
assert.notEqual(parsed, anchorsDocument, "parsed anchors must be detached");
parsed.anchors[0].label = "Mutated";
assert.equal(parseInteractionAnchors(serialized).anchors[0].label, "Browse Atlantic Books & Curios");
assert.deepEqual(parseInteractionAnchors("not json"), { version: 1, anchors: [] });
assert.deepEqual(parseInteractionAnchors(JSON.stringify({ version: 9, anchors: [] })), { version: 1, anchors: [] });
assert.deepEqual(parseInteractionAnchors(""), { version: 1, anchors: [] });
assert.throws(() => serializeInteractionAnchors(unknownDocumentField), /Invalid interaction anchors/);

const anchor = getInteractionAnchor(anchorsDocument, "theater-screen");
assert.equal(anchor.kind, "theater");
assert.equal(anchor.mode, "interior");
anchor.label = "Mutated";
assert.equal(getInteractionAnchor(anchorsDocument, "theater-screen").label, "Watch the theater screening");
assert.equal(getInteractionAnchor(anchorsDocument, "missing"), null);

const describedAnchors = describeInteractionAnchors(anchorsDocument);
assert.ok(describedAnchors.includes("4 anchor(s)"));
assert.ok(describedAnchors.includes("2 world(s)"));
assert.ok(describedAnchors.includes("3 storefront"));
assert.ok(describedAnchors.includes("1 theater"));
assert.ok(describeInteractionAnchors({}).includes("unavailable"));

// ---- Snapshot normalization ----
assert.deepEqual(normalizeInteractionSnapshot({ worldId: "world-a", position: { x: 1, z: 2 } }), {
  worldId: "world-a",
  mode: "exterior",
  position: { x: 1, z: 2 }
});
assert.deepEqual(normalizeInteractionSnapshot({ worldId: "world-a", mode: "interior", position: { x: 1, z: 2 }, extra: true }), {
  worldId: "world-a",
  mode: "interior",
  position: { x: 1, z: 2 }
});
assert.equal(normalizeInteractionSnapshot(null), null);
assert.equal(normalizeInteractionSnapshot({ position: { x: 0, z: 0 } }), null);
assert.equal(normalizeInteractionSnapshot({ worldId: "../bad", position: { x: 0, z: 0 } }), null);
assert.equal(normalizeInteractionSnapshot({ worldId: "world-a" }), null);
assert.equal(normalizeInteractionSnapshot({ worldId: "world-a", position: { x: NaN, z: 0 } }), null);
assert.equal(normalizeInteractionSnapshot({ worldId: "world-a", mode: "any", position: { x: 0, z: 0 } }), null);
assert.equal(normalizeInteractionSnapshot({ worldId: "world-a", mode: "outside", position: { x: 0, z: 0 } }), null);

// ---- Resolution ----
const documentSnapshot = clone(anchorsDocument);
const inputSnapshot = snapshot(atlanticWorld, "exterior", 0, 0);
const inputSnapshotCopy = clone(inputSnapshot);
const resolved = resolveWorldInteractions(anchorsDocument, inputSnapshot);
assert.equal(resolved.ok, true);
assert.equal(resolved.code, "resolved");
assert.equal(resolved.worldId, atlanticWorld);
assert.equal(resolved.mode, "exterior");
assert.equal(resolved.primary.anchorId, "atlantic-books-door");
assert.equal(resolved.primary.kind, "storefront");
assert.equal(resolved.primary.targetId, "atlantic-books");
assert.equal(resolved.primary.action, "browse-storefront");
assert.equal(resolved.primary.distanceMeters, 0);
assert.deepEqual(resolved.available.map(entry => entry.anchorId), ["atlantic-books-door", "marina-diner-door"]);
assert.equal(resolved.available[1].distanceMeters, 5);
assert.deepEqual(anchorsDocument, documentSnapshot, "anchor document must not be mutated");
assert.deepEqual(inputSnapshot, inputSnapshotCopy, "snapshot must not be mutated");

const marinaFirst = resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 3, 4));
assert.equal(marinaFirst.primary.anchorId, "marina-diner-door");
assert.equal(marinaFirst.available.length, 1);

const interiorTheater = resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "interior", 10, 10));
assert.equal(interiorTheater.primary.anchorId, "theater-screen");
assert.equal(interiorTheater.primary.action, "watch-theater");

const exteriorAtTheater = resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 10, 10));
assert.equal(exteriorAtTheater.code, "none");
assert.equal(exteriorAtTheater.primary, null);
assert.deepEqual(exteriorAtTheater.available, []);

const otherWorld = resolveWorldInteractions(anchorsDocument, snapshot(greenpointWorld, "exterior", 0, 0));
assert.equal(otherWorld.primary.anchorId, "greenpoint-florist-door");
assert.equal(otherWorld.available.length, 1);

const emptyWorld = resolveWorldInteractions(anchorsDocument, snapshot(greenpointWorld, "exterior", 50, 50));
assert.equal(emptyWorld.code, "none");

// Radius boundary is inclusive, and one millimeter past it is not.
const boundary = resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 3, 0));
assert.ok(boundary.available.some(entry => entry.anchorId === "atlantic-books-door"));
const pastBoundary = resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 3.001, 0));
assert.ok(!pastBoundary.available.some(entry => entry.anchorId === "atlantic-books-door"));

// Distances are rounded to centimeters.
const rounded = resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 1, 1));
assert.equal(rounded.primary.anchorId, "atlantic-books-door");
assert.equal(rounded.primary.distanceMeters, 1.41);
assert.equal(rounded.available[1].distanceMeters, 3.61);

// Equal distances fall back to anchor id order.
const tieDocument = {
  version: 1,
  anchors: [
    { anchorId: "b-anchor", kind: "storefront", worldId: "world-a", targetId: "shop-b", label: "Anchor B", position: { x: 1, z: 0 }, radiusMeters: 2 },
    { anchorId: "a-anchor", kind: "theater", worldId: "world-a", targetId: "screen-a", label: "Anchor A", position: { x: -1, z: 0 }, radiusMeters: 2 }
  ]
};
const tieResult = resolveWorldInteractions(tieDocument, snapshot("world-a", "exterior", 0, 0));
assert.deepEqual(tieResult.available.map(entry => entry.anchorId), ["a-anchor", "b-anchor"]);

// ---- Result limiting ----
const crowdDocument = {
  version: 1,
  anchors: Array.from({ length: 4 }, (_, index) => ({
    anchorId: `crowd-anchor-${index}`,
    kind: index % 2 === 0 ? "storefront" : "theater",
    worldId: "world-a",
    targetId: `target-${index}`,
    label: `Crowd anchor ${index}`,
    position: { x: index, z: 0 },
    radiusMeters: 10
  }))
};
assert.equal(resolveWorldInteractions(crowdDocument, snapshot("world-a", "exterior", 0, 0)).available.length, DEFAULT_MAX_RESULTS);
assert.equal(resolveWorldInteractions(crowdDocument, snapshot("world-a", "exterior", 0, 0), { maxResults: 1 }).available.length, 1);
assert.equal(resolveWorldInteractions(crowdDocument, snapshot("world-a", "exterior", 0, 0), { maxResults: 4 }).available.length, 4);

// ---- Rejection paths ----
assert.equal(resolveWorldInteractions({}, snapshot("world-a", "exterior", 0, 0)).code, "invalid-anchors");
assert.equal(resolveWorldInteractions(anchorsDocument, null).code, "invalid-snapshot");
assert.equal(resolveWorldInteractions(anchorsDocument, { worldId: "../bad", position: { x: 0, z: 0 } }).code, "invalid-snapshot");
assert.equal(resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 0, 0), { maxResults: 0 }).code, "invalid-options");
assert.equal(
  resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 0, 0), { maxResults: MAX_RESULTS_LIMIT + 1 }).code,
  "invalid-options"
);
assert.equal(resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 0, 0), { extra: true }).code, "invalid-options");
assert.equal(resolveWorldInteractions(anchorsDocument, snapshot(atlanticWorld, "exterior", 0, 0), null).code, "invalid-options");

// ---- Result description ----
const describedResult = describeWorldInteractions(resolved);
assert.ok(describedResult.includes("storefront"));
assert.ok(describedResult.includes("atlantic-books"));
assert.ok(describeWorldInteractions(emptyWorld).includes("no storefront or theater in range"));
assert.ok(describeWorldInteractions({ ok: false, error: "broken" }).includes("unavailable"));

console.log(
  "World interaction tests OK: anchor schema bounds, world/mode/radius filtering, deterministic ordering, result limits, snapshot normalization, and rejection paths."
);
