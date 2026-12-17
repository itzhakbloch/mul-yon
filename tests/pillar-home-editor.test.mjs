import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AABB_EPSILON,
  HISTORY_ACTIONS,
  HOME_EDITOR_SCHEMA_VERSION,
  MAX_COLLISION_PADDING_METERS,
  MAX_HISTORY_ENTRIES,
  MAX_INTERIOR_METERS,
  MAX_LABEL_CHARS,
  MAX_PLACEMENTS_PER_SPACE,
  MAX_PROP_BOUND_METERS,
  MAX_ROTATION_DEGREES,
  MAX_SPACE_ID_SERIAL,
  MAX_SPACES,
  MAX_WORLD_POSITION,
  MIN_INTERIOR_METERS,
  MIN_LABEL_CHARS,
  MIN_PROP_BOUND_METERS,
  PLACEMENT_ANCHORS,
  PLACEMENT_SURFACES,
  SPACE_TYPES,
  createDefaultHomeEditorPolicy,
  createHistoryEntry,
  createHomeEditorState,
  createPlacement,
  createSpaceLayout,
  createUndoRedoHistory,
  findPlacementCollisions,
  getInteriorAabb,
  getPlacementAabb,
  isPlacementWithinInterior,
  isValidHistoryEntryId,
  isValidSpaceId,
  validateHistoryEntry,
  validateHomeEditorPolicy,
  validateHomeEditorState,
  validatePlacement,
  validatePlacementSnapshot,
  validateSpaceLayout,
  validateUndoRedoHistory
} from "../public/src/pillars/home-editor/schema.js";
import {
  MAX_PROP_BOUND_METERS as INSPECTOR_MAX_PROP_BOUND_METERS,
  MIN_PROP_BOUND_METERS as INSPECTOR_MIN_PROP_BOUND_METERS,
  PROP_PLACEMENTS
} from "../public/src/prop-inspector.js";

const clone = value => structuredClone(value);

function assertError(errors, fragment, label = "validation") {
  assert.ok(Array.isArray(errors), `${label}: expected an error array`);
  assert.ok(
    errors.some(error => error.includes(fragment)),
    `${label}: expected an error containing "${fragment}", got: ${errors.join(" | ") || "(none)"}`
  );
}

function makeSnapshot({
  surface = "floor",
  position = { x: 0, y: 0, z: 0 },
  rotationY = 0,
  bounds = { width: 1, height: 1, depth: 1 }
} = {}) {
  return { surface, position: clone(position), rotationY, bounds: clone(bounds) };
}

function makePlacement(overrides = {}) {
  return createPlacement({
    placementId: "reading-chair",
    propId: "chair",
    label: "Reading chair",
    surface: "floor",
    position: { x: 0, y: 0, z: 0 },
    rotationY: 0,
    bounds: { width: 1, height: 1, depth: 1 },
    ...overrides
  });
}

function makeEntry(overrides = {}) {
  return createHistoryEntry({
    entryId: "history-0001",
    action: "place",
    placementId: "reading-chair",
    before: null,
    after: makeSnapshot(),
    appliedAtMs: 0,
    ...overrides
  });
}

const interior = { width: 10, height: 4, depth: 10 };

function makeLayout(overrides = {}) {
  return createSpaceLayout({
    spaceId: "space-0001",
    ownerId: "player-0001",
    worldId: "home-studio-01",
    label: "My studio",
    spaceType: "studio",
    interior,
    placements: [makePlacement()],
    history: createUndoRedoHistory([makeEntry()]),
    updatedAtMs: 0,
    ...overrides
  });
}

// ---- Manifest & progress docs ----
const manifest = JSON.parse(
  readFileSync(new URL("../public/src/pillars/home-editor/pillar.json", import.meta.url), "utf8")
);
assert.equal(manifest.id, "home-editor");
assert.equal(manifest.version, 1);
assert.equal(manifest.folder, "public/src/pillars/home-editor");
assert.equal(manifest.entry, "index.js");
assert.equal(manifest.schemaModule, "schema.js");
assert.equal(manifest.tests, "tests/pillar-home-editor.test.mjs");
assert.deepEqual(manifest.lifecycle.exports, ["init", "update", "dispose"]);
assert.equal(manifest.state.isolated, true);
assert.equal(manifest.state.schemaVersion, HOME_EDITOR_SCHEMA_VERSION);
assert.equal(manifest.status, "in-progress");
assert.deepEqual(manifest.milestones.map(milestone => milestone.id), ["M1", "M2", "M3", "M4"]);
assert.equal(manifest.milestones.find(milestone => milestone.id === "M1").status, "completed");
for (const pending of ["M2", "M3", "M4"]) {
  assert.equal(manifest.milestones.find(milestone => milestone.id === pending).status, "pending");
}

const progress = readFileSync(
  new URL("../public/src/pillars/home-editor/PROGRESS.md", import.meta.url),
  "utf8"
);
assert.ok(progress.includes("M1"));
assert.ok(progress.includes("M2"));
assert.ok(progress.includes("pillar/home-editor"));

// ---- Constants & prop-inspector compatibility ----
assert.equal(HOME_EDITOR_SCHEMA_VERSION, 1);
assert.ok(SPACE_TYPES.includes("studio"));
assert.deepEqual([...PLACEMENT_SURFACES], [...PROP_PLACEMENTS], "surfaces must match prop-inspector");
assert.deepEqual([...PLACEMENT_ANCHORS], ["bottom-center"]);
assert.deepEqual([...HISTORY_ACTIONS], ["place", "move", "rotate", "remove"]);
assert.equal(MIN_PROP_BOUND_METERS, INSPECTOR_MIN_PROP_BOUND_METERS);
assert.equal(MAX_PROP_BOUND_METERS, INSPECTOR_MAX_PROP_BOUND_METERS);
assert.ok(MIN_INTERIOR_METERS < MAX_INTERIOR_METERS);
assert.ok(MIN_PROP_BOUND_METERS < MAX_PROP_BOUND_METERS);
assert.ok(MIN_LABEL_CHARS < MAX_LABEL_CHARS);
assert.ok(MAX_SPACES > 0 && MAX_PLACEMENTS_PER_SPACE > 0 && MAX_HISTORY_ENTRIES > 0);
assert.ok(MAX_COLLISION_PADDING_METERS > 0);
assert.equal(MAX_ROTATION_DEGREES, 360);
assert.ok(MAX_WORLD_POSITION > 0);
assert.ok(MAX_SPACE_ID_SERIAL > 0);
assert.ok(isValidSpaceId("space-0001"));
assert.ok(!isValidSpaceId("space-1"));
assert.ok(!isValidSpaceId("space-1234567890123"));
assert.ok(!isValidSpaceId("home-0001"));
assert.ok(isValidHistoryEntryId("history-0001"));
assert.ok(!isValidHistoryEntryId("history-1"));
assert.ok(!isValidHistoryEntryId("entry-0001"));

// ---- Policy ----
const defaultPolicy = createDefaultHomeEditorPolicy();
assert.deepEqual(validateHomeEditorPolicy(defaultPolicy), []);
assert.notEqual(createDefaultHomeEditorPolicy(), defaultPolicy, "policy factory must return fresh objects");
assertError(validateHomeEditorPolicy({ ...defaultPolicy, maxSpaces: 0 }), "policy.maxSpaces");
assertError(validateHomeEditorPolicy({ ...defaultPolicy, maxSpaces: MAX_SPACES + 1 }), "policy.maxSpaces");
assertError(validateHomeEditorPolicy({ ...defaultPolicy, maxPlacementsPerSpace: 1.5 }), "maxPlacementsPerSpace");
assertError(validateHomeEditorPolicy({ ...defaultPolicy, maxHistoryEntries: 0 }), "maxHistoryEntries");
assertError(validateHomeEditorPolicy({ ...defaultPolicy, collisionPaddingMeters: -1 }), "collisionPaddingMeters");
assertError(
  validateHomeEditorPolicy({ ...defaultPolicy, collisionPaddingMeters: MAX_COLLISION_PADDING_METERS + 0.1 }),
  "collisionPaddingMeters"
);
assertError(validateHomeEditorPolicy({ ...defaultPolicy, version: 2 }), "policy.version");
assertError(validateHomeEditorPolicy({ ...defaultPolicy, extra: true }), "unknown field");
assert.deepEqual(validateHomeEditorPolicy(null), ["policy: expected a plain object"]);

// ---- Placement validation ----
const placement = makePlacement();
assert.deepEqual(validatePlacement(placement), []);
assert.equal(placement.anchor, "bottom-center");
assertError(validatePlacement({ ...makePlacement(), anchor: "center" }), "anchor");
assertError(validatePlacement(makePlacement({ surface: "ceiling" })), "surface");
assertError(validatePlacement(makePlacement({ placementId: "Bad Id" })), "placementId");
assertError(validatePlacement(makePlacement({ propId: "" })), "propId");
assertError(validatePlacement(makePlacement({ label: " " })), "label");
assertError(validatePlacement(makePlacement({ rotationY: MAX_ROTATION_DEGREES })), "rotationY");
assertError(validatePlacement(makePlacement({ rotationY: -1 })), "rotationY");
assertError(validatePlacement(makePlacement({ position: { x: MAX_WORLD_POSITION + 1, y: 0, z: 0 } })), "position.x");
assertError(validatePlacement(makePlacement({ position: { x: 0, y: 0 } })), "position.z");
assertError(validatePlacement(makePlacement({ bounds: { width: MIN_PROP_BOUND_METERS / 2, height: 1, depth: 1 } })), "bounds.width");
assertError(validatePlacement(makePlacement({ bounds: { width: 1, height: 1, depth: MAX_PROP_BOUND_METERS + 1 } })), "bounds.depth");
assertError(validatePlacement({ ...placement, extra: 1 }), "unknown field");

// ---- Bottom-center anchoring & AABB math ----
assert.deepEqual(getPlacementAabb(makePlacement({
  position: { x: 2, y: 1, z: -3 },
  bounds: { width: 2, height: 3, depth: 4 }
})), {
  minX: 1,
  maxX: 3,
  minY: 1,
  maxY: 4,
  minZ: -5,
  maxZ: -1
});
// A quarter turn swaps the footprint extents around the same anchor.
assert.deepEqual(getPlacementAabb(makePlacement({
  rotationY: 90,
  bounds: { width: 2, height: 1, depth: 4 }
})), {
  minX: -2,
  maxX: 2,
  minY: 0,
  maxY: 1,
  minZ: -1,
  maxZ: 1
});
// Half turns restore the original footprint.
assert.deepEqual(
  getPlacementAabb(makePlacement({ rotationY: 180, bounds: { width: 2, height: 1, depth: 4 } })),
  getPlacementAabb(makePlacement({ rotationY: 0, bounds: { width: 2, height: 1, depth: 4 } }))
);
assert.equal(getPlacementAabb({ ...makePlacement(), anchor: "center" }), null);
assert.equal(getPlacementAabb(makePlacement({ bounds: { width: 0, height: 1, depth: 1 } })), null);
assert.equal(getPlacementAabb(null), null);

assert.deepEqual(getInteriorAabb({ width: 10, height: 4, depth: 8 }), {
  minX: -5,
  maxX: 5,
  minY: 0,
  maxY: 4,
  minZ: -4,
  maxZ: 4
});
assert.equal(getInteriorAabb({ width: 0.5, height: 4, depth: 8 }), null);

// Exact boundaries are allowed: the y = 0 floor and the centered x/z walls.
assert.equal(isPlacementWithinInterior(makePlacement({
  position: { x: 0, y: 0, z: 0 },
  bounds: { width: 10, height: 4, depth: 8 }
}), { width: 10, height: 4, depth: 8 }), true);
assert.equal(isPlacementWithinInterior(makePlacement({
  position: { x: 4, y: 0, z: 0 },
  bounds: { width: 2, height: 1, depth: 1 }
}), interior), true);
assert.equal(isPlacementWithinInterior(makePlacement({
  position: { x: 4.5, y: 0, z: 0 },
  bounds: { width: 2, height: 1, depth: 1 }
}), interior), false);
assert.equal(isPlacementWithinInterior(makePlacement({
  position: { x: 0, y: 0.1, z: 0 },
  bounds: { width: 1, height: 4, depth: 1 }
}), interior), false);
assert.equal(isPlacementWithinInterior(makePlacement({
  position: { x: 0, y: 0, z: -5.5 },
  bounds: { width: 1, height: 1, depth: 2 }
}), interior), false);
assert.equal(isPlacementWithinInterior(makePlacement(), { width: 0.5, height: 4, depth: 4 }), false);

// ---- Collision invariants ----
const overlapping = [
  makePlacement({ placementId: "chair-a" }),
  makePlacement({ placementId: "chair-b" })
];
assert.deepEqual(findPlacementCollisions(overlapping), [{ a: "chair-a", b: "chair-b" }]);
// Exactly touching faces are allowed.
assert.deepEqual(findPlacementCollisions([
  makePlacement({ placementId: "left", position: { x: 0, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } }),
  makePlacement({ placementId: "right", position: { x: 2, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } })
]), []);
// Different vertical bands (floor prop vs wall art) do not collide.
assert.deepEqual(findPlacementCollisions([
  makePlacement({ placementId: "floor-prop", position: { x: 0, y: 0, z: 0 }, bounds: { width: 1, height: 1, depth: 1 } }),
  makePlacement({ placementId: "wall-art", surface: "wall", position: { x: 0, y: 2, z: 0 }, bounds: { width: 1, height: 1, depth: 1 } })
]), []);
// Clearance padding turns a near miss into a collision.
const nearMiss = [
  makePlacement({ placementId: "desk", position: { x: 0, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } }),
  makePlacement({ placementId: "stool", position: { x: 2.5, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } })
];
assert.deepEqual(findPlacementCollisions(nearMiss), []);
assert.deepEqual(findPlacementCollisions(nearMiss, 1), []);
assert.deepEqual(findPlacementCollisions(nearMiss, 1.2), [{ a: "desk", b: "stool" }]);
assert.deepEqual(findPlacementCollisions("not-an-array"), []);

// ---- Personal space layout validation ----
const layout = makeLayout();
assert.deepEqual(validateSpaceLayout(layout), []);
assert.deepEqual(validateSpaceLayout(makeLayout({ spaceType: "house" })), []);
assert.deepEqual(validateSpaceLayout(makeLayout({ interior: { width: MIN_INTERIOR_METERS, height: MAX_INTERIOR_METERS, depth: 4 }, placements: [] , history: createUndoRedoHistory() })), []);
assertError(validateSpaceLayout(makeLayout({ spaceId: "space-1" })), "spaceId");
assertError(validateSpaceLayout(makeLayout({ ownerId: "Player One" })), "ownerId");
assertError(validateSpaceLayout(makeLayout({ worldId: "../escape" })), "worldId");
assertError(validateSpaceLayout(makeLayout({ label: "" })), "label");
assertError(validateSpaceLayout(makeLayout({ spaceType: "dungeon" })), "spaceType");
assertError(validateSpaceLayout(makeLayout({ interior: { width: 0.5, height: 4, depth: 4 } })), "interior.width");
assertError(validateSpaceLayout(makeLayout({ updatedAtMs: -1 })), "updatedAtMs");
assertError(validateSpaceLayout(makeLayout({ placements: "none" })), "placements");

// Duplicate placement ids are rejected even when they do not overlap.
assertError(validateSpaceLayout(makeLayout({
  placements: [
    makePlacement({ placementId: "chair-a", position: { x: -3, y: 0, z: 0 } }),
    makePlacement({ placementId: "chair-a", position: { x: 3, y: 0, z: 0 } })
  ],
  history: createUndoRedoHistory()
})), "duplicate placement");

// Overlapping placements are a layout collision.
assertError(validateSpaceLayout(makeLayout({
  placements: [
    makePlacement({ placementId: "chair-a" }),
    makePlacement({ placementId: "chair-b" })
  ],
  history: createUndoRedoHistory()
})), "collides with");

// The policy clearance feeds layout collision checks; near misses are legal
// only while the requested padding is smaller than the gap.
assert.deepEqual(validateSpaceLayout(makeLayout({ placements: nearMiss, history: createUndoRedoHistory() })), []);
assertError(validateSpaceLayout(
  makeLayout({ placements: nearMiss, history: createUndoRedoHistory() }),
  { ...defaultPolicy, collisionPaddingMeters: 1.2 }
), "collides with");

// Out-of-interior placements are rejected.
assertError(validateSpaceLayout(makeLayout({
  placements: [makePlacement({ position: { x: 100, y: 0, z: 0 } })],
  history: createUndoRedoHistory()
})), "fit inside the space interior");

// Policy caps apply to placements and history entries.
const tightPolicy = { ...defaultPolicy, maxPlacementsPerSpace: 1, maxHistoryEntries: 1 };
assertError(validateSpaceLayout(makeLayout({
  placements: [
    makePlacement({ placementId: "chair-a", position: { x: -3, y: 0, z: 0 } }),
    makePlacement({ placementId: "chair-b", position: { x: 3, y: 0, z: 0 } })
  ],
  history: createUndoRedoHistory()
}), tightPolicy), "at most 1 placements");
assertError(validateSpaceLayout(makeLayout({
  placements: [],
  history: createUndoRedoHistory([
    makeEntry({ entryId: "history-0001", after: makeSnapshot({ position: { x: 0, y: 0, z: 0 } }) }),
    makeEntry({ entryId: "history-0002", action: "move", before: makeSnapshot({ position: { x: 0, y: 0, z: 0 } }), after: makeSnapshot({ position: { x: 1, y: 0, z: 0 } }) })
  ])
}), tightPolicy), "at most 1 entries");
assertError(validateSpaceLayout(layout, { ...defaultPolicy, maxSpaces: 0 }), "policy.maxSpaces");

// ---- Placement snapshots ----
assert.deepEqual(validatePlacementSnapshot(makeSnapshot()), []);
assertError(validatePlacementSnapshot(makeSnapshot({ rotationY: MAX_ROTATION_DEGREES })), "rotationY");
assertError(validatePlacementSnapshot(makeSnapshot({ bounds: { width: 0, height: 1, depth: 1 } })), "bounds.width");
assertError(validatePlacementSnapshot({ surface: "floor", rotationY: 0, bounds: { width: 1, height: 1, depth: 1 } }), "position");
assertError(validatePlacementSnapshot({ ...makeSnapshot(), extra: true }), "unknown field");

// ---- Undo/redo history records ----
const snapshotA = makeSnapshot({ position: { x: 0, y: 0, z: 0 } });
const snapshotB = makeSnapshot({ position: { x: 2, y: 0, z: 0 } });
const placeEntry = makeEntry({ entryId: "history-0001", before: null, after: snapshotA, appliedAtMs: 10 });
const moveEntry = makeEntry({
  entryId: "history-0002",
  action: "move",
  before: snapshotA,
  after: snapshotB,
  appliedAtMs: 20
});
assert.deepEqual(validateHistoryEntry(placeEntry), []);
assert.deepEqual(validateHistoryEntry(moveEntry), []);
assert.deepEqual(validateHistoryEntry(makeEntry({
  entryId: "history-0002",
  action: "rotate",
  before: snapshotA,
  after: makeSnapshot({ rotationY: 90 }),
  appliedAtMs: 20
})), []);
assert.deepEqual(validateHistoryEntry(makeEntry({
  entryId: "history-0002",
  action: "move",
  before: snapshotA,
  after: makeSnapshot({ surface: "counter" }),
  appliedAtMs: 20
})), []);
assert.deepEqual(validateHistoryEntry(makeEntry({
  entryId: "history-0002",
  action: "remove",
  before: snapshotA,
  after: null,
  appliedAtMs: 20
})), []);

assertError(validateHistoryEntry(makeEntry({ before: snapshotA })), "place entries must start from null");
assertError(validateHistoryEntry(makeEntry({ after: null })), "place entries must record");
assertError(validateHistoryEntry(makeEntry({ action: "remove", before: null })), "remove entries must record");
assertError(validateHistoryEntry(makeEntry({ action: "remove", before: snapshotA, after: snapshotA })), "remove entries must end at null");
assertError(validateHistoryEntry(makeEntry({ action: "move", before: snapshotA, after: null })), "require both before and after");
assertError(validateHistoryEntry(makeEntry({ action: "move", before: snapshotA, after: snapshotA })), "must change position or surface");
assertError(validateHistoryEntry(makeEntry({
  action: "move",
  before: snapshotA,
  after: makeSnapshot({ position: { x: 2, y: 0, z: 0 }, rotationY: 90 })
})), "must not change rotationY");
assertError(validateHistoryEntry(makeEntry({
  action: "move",
  before: snapshotA,
  after: makeSnapshot({ position: { x: 2, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } })
})), "must not change prop bounds");
assertError(validateHistoryEntry(makeEntry({
  action: "rotate",
  before: snapshotA,
  after: makeSnapshot({ position: { x: 2, y: 0, z: 0 }, rotationY: 90 })
})), "may only change rotationY");
assertError(validateHistoryEntry(makeEntry({
  action: "rotate",
  before: snapshotA,
  after: snapshotA
})), "must change rotationY");
assertError(validateHistoryEntry(makeEntry({ entryId: "history-1" })), "entryId");
assertError(validateHistoryEntry(makeEntry({ action: "resize" })), "action");
assertError(validateHistoryEntry(makeEntry({ placementId: "Bad Id" })), "placementId");
assertError(validateHistoryEntry(makeEntry({ appliedAtMs: -1 })), "appliedAtMs");
assertError(validateHistoryEntry({ ...makeEntry(), version: 2 }), "version");

// Chain: place → move → remove → place again.
const removeEntry = makeEntry({ entryId: "history-0003", action: "remove", before: snapshotB, after: null, appliedAtMs: 30 });
const replaceEntry = makeEntry({ entryId: "history-0004", before: null, after: snapshotA, appliedAtMs: 40 });
const chained = createUndoRedoHistory([placeEntry, moveEntry, removeEntry, replaceEntry]);
assert.equal(chained.cursor, 4);
assert.deepEqual(validateUndoRedoHistory(chained), []);
// Undo (cursor in the middle) keeps the same record chain valid.
assert.deepEqual(validateUndoRedoHistory({ ...chained, cursor: 2 }), []);
assert.deepEqual(validateUndoRedoHistory({ ...chained, cursor: 0 }), []);

assertError(validateUndoRedoHistory(createUndoRedoHistory([
  placeEntry,
  makeEntry({ entryId: "history-0002", action: "move", before: makeSnapshot({ position: { x: 9, y: 0, z: 0 } }), after: snapshotB, appliedAtMs: 20 })
])), "continue the previous after snapshot");
assertError(validateUndoRedoHistory(createUndoRedoHistory([
  placeEntry,
  makeEntry({ entryId: "history-0002", before: null, after: snapshotB, appliedAtMs: 20 })
])), "continue the previous after snapshot");
assertError(validateUndoRedoHistory(createUndoRedoHistory([placeEntry, placeEntry])), "duplicate history entry");
assertError(validateUndoRedoHistory(createUndoRedoHistory([moveEntry, placeEntry])), "history ids must increase");
assertError(validateUndoRedoHistory(createUndoRedoHistory([
  placeEntry,
  { ...moveEntry, appliedAtMs: 5 }
])), "must not go backwards");
assertError(validateUndoRedoHistory({ ...chained, cursor: -1 }), "cursor");
assertError(validateUndoRedoHistory({ ...chained, cursor: 5 }), "cursor");
assertError(validateUndoRedoHistory({ ...chained, cursor: 1.5 }), "cursor");
assertError(validateUndoRedoHistory({ ...chained, entries: "none" }), "entries");
assertError(validateUndoRedoHistory({ ...chained, version: 2 }), "version");
assertError(validateUndoRedoHistory(chained, 2), "at most 2 entries");

// ---- Factories are detached ----
const sourcePosition = { x: 1, y: 2, z: 3 };
const sourceBounds = { width: 1, height: 2, depth: 3 };
const builtPlacement = createPlacement({
  placementId: "lamp",
  propId: "floor-lamp",
  label: "Floor lamp",
  surface: "floor",
  position: sourcePosition,
  bounds: sourceBounds
});
sourcePosition.x = 99;
sourceBounds.width = 9;
assert.equal(builtPlacement.position.x, 1);
assert.equal(builtPlacement.bounds.width, 1);
assert.equal(builtPlacement.anchor, "bottom-center");

const sourceSnapshot = makeSnapshot();
const builtEntry = createHistoryEntry({
  entryId: "history-0001",
  action: "place",
  placementId: "lamp",
  after: sourceSnapshot,
  appliedAtMs: 0
});
sourceSnapshot.position.x = 42;
assert.equal(builtEntry.after.position.x, 0);

const sourceEntries = [placeEntry];
const builtHistory = createUndoRedoHistory(sourceEntries);
assert.equal(builtHistory.cursor, 1);
sourceEntries[0].after.position.x = 42;
assert.equal(builtHistory.entries[0].after.position.x, 0);
assert.throws(() => createUndoRedoHistory("none"), TypeError);

const sourceInterior = { width: 10, height: 4, depth: 10 };
const builtLayout = createSpaceLayout({
  spaceId: "space-0001",
  ownerId: "player-0001",
  worldId: "home-studio-01",
  label: "My studio",
  spaceType: "studio",
  interior: sourceInterior
});
sourceInterior.width = 99;
assert.equal(builtLayout.interior.width, 10);
assert.equal(builtLayout.updatedAtMs, 0);
assert.deepEqual(builtLayout.placements, []);
assert.equal(builtLayout.history.cursor, 0);

// ---- Editor state ----
const state = createHomeEditorState();
assert.deepEqual(validateHomeEditorState(state), []);
state.policy.maxSpaces = 1;
assert.equal(createDefaultHomeEditorPolicy().maxSpaces, MAX_SPACES, "state policy must be detached");
assert.throws(() => createHomeEditorState({ ...defaultPolicy, maxSpaces: 0 }), /Invalid home editor policy/);

const stateWithSpace = {
  ...createHomeEditorState(),
  nextSpaceNumber: 2,
  spaces: [layout]
};
assert.deepEqual(validateHomeEditorState(stateWithSpace), []);
assert.deepEqual(
  validateHomeEditorState({ ...createHomeEditorState(), nextSpaceNumber: MAX_SPACE_ID_SERIAL + 1 }),
  []
);
assertError(validateHomeEditorState({ ...stateWithSpace, nextSpaceNumber: 1 }), "serial must be below nextSpaceNumber");
assertError(validateHomeEditorState({ ...stateWithSpace, nextSpaceNumber: 0 }), "nextSpaceNumber");
assertError(validateHomeEditorState({ ...stateWithSpace, nextSpaceNumber: MAX_SPACE_ID_SERIAL + 2 }), "nextSpaceNumber");
assertError(validateHomeEditorState({
  ...stateWithSpace,
  spaces: [layout, makeLayout()]
}), "duplicate space");

const singleSpacePolicy = { ...defaultPolicy, maxSpaces: 1 };
assertError(validateHomeEditorState({
  ...createHomeEditorState(singleSpacePolicy),
  nextSpaceNumber: 3,
  spaces: [layout, makeLayout({ spaceId: "space-0002" })]
}), "at most 1 spaces");

assertError(validateHomeEditorState({
  ...stateWithSpace,
  spaces: [{ ...layout, spaceType: "dungeon" }]
}), "state.spaces[0].spaceType");
assertError(validateHomeEditorState({ ...stateWithSpace, version: 2 }), "state.version");
assertError(validateHomeEditorState({ ...stateWithSpace, extra: true }), "unknown field");
assert.deepEqual(validateHomeEditorState(null), ["state: expected a plain object"]);

// Floating-point boundaries stay inclusive within the shared epsilon.
const boundary = makePlacement({ position: { x: 4 + AABB_EPSILON / 2, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } });
assert.equal(isPlacementWithinInterior(boundary, interior), true);
assert.ok(MAX_HISTORY_ENTRIES >= 1 && MAX_PLACEMENTS_PER_SPACE >= 1);
