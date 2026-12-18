import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  AABB_EPSILON,
  HISTORY_ACTIONS,
  HOME_EDITOR_SCHEMA_VERSION,
  MAX_COLLISION_PADDING_METERS,
  MAX_INTERIOR_METERS,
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
  findRawPiiFields,
  getInteriorAabb,
  getPlacementAabb,
  isPlacementWithinInterior,
  isValidHistoryEntryId,
  isValidSpaceId,
  parseHomeEditorState,
  serializeHomeEditorState,
  validateHistoryEntry,
  validateHomeEditorPolicy,
  validateHomeEditorState,
  validatePlacement,
  validatePlacementSnapshot,
  validateSpaceLayout,
  validateUndoRedoHistory
} from "../public/src/pillars/home-editor/schema.js";
import {
  createSpace,
  getHistory,
  getPlacement,
  getSpace,
  listPlacements,
  listSpaces,
  moveProp,
  placeProp,
  redo,
  removeProp,
  rotateProp,
  undo
} from "../public/src/pillars/home-editor/engine.js";
import {
  EDIT_ACTIONS,
  HOME_EDITOR_LOCALES,
  createHomeEditorLocaleAdapter
} from "../public/src/pillars/home-editor/locale.js";
import {
  HOME_EDITOR_PILLAR_ID,
  HOME_EDITOR_PILLAR_STATUSES,
  HOME_EDITOR_PILLAR_VERSION,
  dispose,
  getHomeEditorPillarLocale,
  init,
  update
} from "../public/src/pillars/home-editor/index.js";
import {
  MAX_PROP_BOUND_METERS as INSPECTOR_MAX_PROP_BOUND_METERS,
  MIN_PROP_BOUND_METERS as INSPECTOR_MIN_PROP_BOUND_METERS,
  PROP_PLACEMENTS
} from "../public/src/prop-inspector.js";

const SPACE_ID = "space-0001";
const clone = value => structuredClone(value);

function assertError(errors, fragment, label = "validation") {
  assert.ok(Array.isArray(errors), `${label}: expected an error array`);
  assert.ok(
    errors.some(error => error.includes(fragment)),
    `${label}: expected an error containing "${fragment}", got: ${errors.join(" | ") || "(none)"}`
  );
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

// A history snapshot is a full placement record.
function makeSnapshot(overrides = {}) {
  return makePlacement(overrides);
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

const INTERIOR = { width: 10, height: 4, depth: 10 };

function makeLayout(overrides = {}) {
  return createSpaceLayout({
    spaceId: SPACE_ID,
    ownerId: "player-0001",
    worldId: "home-studio-01",
    label: "My studio",
    spaceType: "studio",
    interior: INTERIOR,
    placements: [makePlacement()],
    history: createUndoRedoHistory([makeEntry()]),
    updatedAtMs: 0,
    ...overrides
  });
}

const SPACE_REQUEST = {
  ownerId: "player-0001",
  worldId: "home-studio-01",
  label: "My studio",
  spaceType: "studio",
  interior: INTERIOR
};

const CHAIR_REQUEST = {
  placementId: "chair-a",
  propId: "reading-chair",
  label: "Reading chair",
  surface: "floor",
  position: { x: -3, y: 0, z: 0 },
  rotationY: 0,
  bounds: { width: 1, height: 1, depth: 1 }
};

function makeStateWithSpace(requestOverrides = {}) {
  const created = createSpace(createHomeEditorState(), { ...SPACE_REQUEST, ...requestOverrides });
  assert.equal(created.ok, true, created.error);
  return created.state;
}

function makePillarWithSpace() {
  const created = update(init(), { type: "create-space", request: SPACE_REQUEST, now: 0 });
  assert.equal(created.ok, true, created.error);
  return created.pillar;
}

function makePillarWithChair() {
  const placed = update(makePillarWithSpace(), {
    type: "place-prop",
    spaceId: SPACE_ID,
    request: CHAIR_REQUEST,
    now: 10
  });
  assert.equal(placed.ok, true, placed.error);
  return placed.pillar;
}

// ---- M1: manifest, constants, schemas ----

test("manifest and progress docs describe the home-editor pillar", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../public/src/pillars/home-editor/pillar.json", import.meta.url), "utf8")
  );
  assert.equal(manifest.id, "home-editor");
  assert.equal(manifest.version, 1);
  assert.equal(manifest.folder, "public/src/pillars/home-editor");
  assert.equal(manifest.entry, "index.js");
  assert.equal(manifest.schemaModule, "schema.js");
  assert.equal(manifest.engineModule, "engine.js");
  assert.equal(manifest.localeModule, "locale.js");
  assert.equal(manifest.tests, "tests/pillar-home-editor.test.mjs");
  assert.deepEqual(manifest.lifecycle.exports, ["init", "update", "dispose"]);
  assert.equal(manifest.state.isolated, true);
  assert.equal(manifest.state.schemaVersion, HOME_EDITOR_SCHEMA_VERSION);
  assert.equal(manifest.status, "complete");
  assert.deepEqual(manifest.milestones.map(milestone => milestone.id), ["M1", "M2", "M3", "M4"]);
  assert.equal(manifest.milestones.find(milestone => milestone.id === "M1").status, "completed");
  assert.equal(manifest.milestones.find(milestone => milestone.id === "M2").status, "completed");
  assert.equal(manifest.milestones.find(milestone => milestone.id === "M3").status, "completed");
  assert.equal(manifest.milestones.find(milestone => milestone.id === "M4").status, "completed");

  const progress = readFileSync(
    new URL("../public/src/pillars/home-editor/PROGRESS.md", import.meta.url),
    "utf8"
  );
  assert.ok(progress.includes("M1"));
  assert.ok(progress.includes("M2"));
  assert.ok(progress.includes("M3"));
  assert.ok(progress.includes("M4"));
  assert.ok(progress.includes("pillar/home-editor"));
});

test("constants match the prop-inspector surface and bound contract", () => {
  assert.equal(HOME_EDITOR_SCHEMA_VERSION, 1);
  assert.ok(SPACE_TYPES.includes("studio"));
  assert.deepEqual([...PLACEMENT_SURFACES], [...PROP_PLACEMENTS]);
  assert.deepEqual([...PLACEMENT_ANCHORS], ["bottom-center"]);
  assert.deepEqual([...HISTORY_ACTIONS], ["place", "move", "rotate", "remove"]);
  assert.equal(MIN_PROP_BOUND_METERS, INSPECTOR_MIN_PROP_BOUND_METERS);
  assert.equal(MAX_PROP_BOUND_METERS, INSPECTOR_MAX_PROP_BOUND_METERS);
  assert.ok(MIN_INTERIOR_METERS < MAX_INTERIOR_METERS);
  assert.ok(MIN_PROP_BOUND_METERS < MAX_PROP_BOUND_METERS);
  assert.ok(MIN_LABEL_CHARS > 0);
  assert.ok(MAX_SPACES > 0 && MAX_PLACEMENTS_PER_SPACE > 0);
  assert.ok(MAX_COLLISION_PADDING_METERS > 0);
  assert.equal(MAX_ROTATION_DEGREES, 360);
  assert.ok(MAX_WORLD_POSITION > 0);
  assert.ok(isValidSpaceId("space-0001"));
  assert.ok(!isValidSpaceId("space-1"));
  assert.ok(!isValidSpaceId("space-1234567890123"));
  assert.ok(!isValidSpaceId("home-0001"));
  assert.ok(isValidHistoryEntryId("history-0001"));
  assert.ok(!isValidHistoryEntryId("history-1"));
});

test("policy factory validates every bounded limit", () => {
  const policy = createDefaultHomeEditorPolicy();
  assert.deepEqual(validateHomeEditorPolicy(policy), []);
  assert.notEqual(createDefaultHomeEditorPolicy(), policy);
  assertError(validateHomeEditorPolicy({ ...policy, maxSpaces: 0 }), "policy.maxSpaces");
  assertError(validateHomeEditorPolicy({ ...policy, maxSpaces: MAX_SPACES + 1 }), "policy.maxSpaces");
  assertError(validateHomeEditorPolicy({ ...policy, maxPlacementsPerSpace: 1.5 }), "maxPlacementsPerSpace");
  assertError(validateHomeEditorPolicy({ ...policy, maxHistoryEntries: 0 }), "maxHistoryEntries");
  assertError(validateHomeEditorPolicy({ ...policy, collisionPaddingMeters: -1 }), "collisionPaddingMeters");
  assertError(
    validateHomeEditorPolicy({ ...policy, collisionPaddingMeters: MAX_COLLISION_PADDING_METERS + 0.1 }),
    "collisionPaddingMeters"
  );
  assertError(validateHomeEditorPolicy({ ...policy, version: 2 }), "policy.version");
  assertError(validateHomeEditorPolicy({ ...policy, extra: true }), "unknown field");
  assert.deepEqual(validateHomeEditorPolicy(null), ["policy: expected a plain object"]);
});

test("placement validation enforces bottom-center surface records", () => {
  const placement = makePlacement();
  assert.deepEqual(validatePlacement(placement), []);
  assert.equal(placement.anchor, "bottom-center");
  assertError(validatePlacement({ ...placement, anchor: "center" }), "anchor");
  assertError(validatePlacement(makePlacement({ surface: "ceiling" })), "surface");
  assertError(validatePlacement(makePlacement({ placementId: "Bad Id" })), "placementId");
  assertError(validatePlacement(makePlacement({ propId: "" })), "propId");
  assertError(validatePlacement(makePlacement({ label: " " })), "label");
  assertError(validatePlacement(makePlacement({ rotationY: MAX_ROTATION_DEGREES })), "rotationY");
  assertError(validatePlacement(makePlacement({ rotationY: -1 })), "rotationY");
  assertError(
    validatePlacement(makePlacement({ position: { x: MAX_WORLD_POSITION + 1, y: 0, z: 0 } })),
    "position.x"
  );
  assertError(validatePlacement(makePlacement({ position: { x: 0, y: 0 } })), "position.z");
  assertError(
    validatePlacement(makePlacement({ bounds: { width: MIN_PROP_BOUND_METERS / 2, height: 1, depth: 1 } })),
    "bounds.width"
  );
  assertError(
    validatePlacement(makePlacement({ bounds: { width: 1, height: 1, depth: MAX_PROP_BOUND_METERS + 1 } })),
    "bounds.depth"
  );
  assertError(validatePlacement({ ...placement, extra: 1 }), "unknown field");
});

test("bottom-center anchoring produces rotated AABB math", () => {
  assert.deepEqual(
    getPlacementAabb(makePlacement({
      position: { x: 2, y: 1, z: -3 },
      bounds: { width: 2, height: 3, depth: 4 }
    })),
    { minX: 1, maxX: 3, minY: 1, maxY: 4, minZ: -5, maxZ: -1 }
  );
  assert.deepEqual(
    getPlacementAabb(makePlacement({ rotationY: 90, bounds: { width: 2, height: 1, depth: 4 } })),
    { minX: -2, maxX: 2, minY: 0, maxY: 1, minZ: -1, maxZ: 1 }
  );
  assert.deepEqual(
    getPlacementAabb(makePlacement({ rotationY: 180, bounds: { width: 2, height: 1, depth: 4 } })),
    getPlacementAabb(makePlacement({ rotationY: 0, bounds: { width: 2, height: 1, depth: 4 } }))
  );
  assert.equal(getPlacementAabb({ ...makePlacement(), anchor: "center" }), null);
  assert.equal(getPlacementAabb(makePlacement({ bounds: { width: 0, height: 1, depth: 1 } })), null);
  assert.equal(getPlacementAabb(null), null);
});

test("interior containment is inclusive at exact boundaries", () => {
  assert.deepEqual(getInteriorAabb({ width: 10, height: 4, depth: 8 }), {
    minX: -5,
    maxX: 5,
    minY: 0,
    maxY: 4,
    minZ: -4,
    maxZ: 4
  });
  assert.equal(getInteriorAabb({ width: 0.5, height: 4, depth: 8 }), null);
  assert.equal(
    isPlacementWithinInterior(
      makePlacement({ position: { x: 0, y: 0, z: 0 }, bounds: { width: 10, height: 4, depth: 8 } }),
      { width: 10, height: 4, depth: 8 }
    ),
    true
  );
  assert.equal(
    isPlacementWithinInterior(
      makePlacement({ position: { x: 4, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } }),
      INTERIOR
    ),
    true
  );
  assert.equal(
    isPlacementWithinInterior(
      makePlacement({ position: { x: 4.5, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } }),
      INTERIOR
    ),
    false
  );
  assert.equal(
    isPlacementWithinInterior(
      makePlacement({ position: { x: 0, y: 0.1, z: 0 }, bounds: { width: 1, height: 4, depth: 1 } }),
      INTERIOR
    ),
    false
  );
  assert.equal(
    isPlacementWithinInterior(
      makePlacement({ position: { x: 0, y: 0, z: -5.5 }, bounds: { width: 1, height: 1, depth: 2 } }),
      INTERIOR
    ),
    false
  );
  assert.equal(isPlacementWithinInterior(makePlacement(), { width: 0.5, height: 4, depth: 4 }), false);
  // Float noise at the shared epsilon stays inclusive.
  assert.equal(
    isPlacementWithinInterior(
      makePlacement({
        position: { x: 4 + AABB_EPSILON / 2, y: 0, z: 0 },
        bounds: { width: 2, height: 1, depth: 1 }
      }),
      INTERIOR
    ),
    true
  );
});

test("collision detection allows touching faces and vertical separation", () => {
  assert.deepEqual(
    findPlacementCollisions([
      makePlacement({ placementId: "chair-a" }),
      makePlacement({ placementId: "chair-b" })
    ]),
    [{ a: "chair-a", b: "chair-b" }]
  );
  assert.deepEqual(
    findPlacementCollisions([
      makePlacement({ placementId: "left", position: { x: 0, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } }),
      makePlacement({ placementId: "right", position: { x: 2, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } })
    ]),
    []
  );
  assert.deepEqual(
    findPlacementCollisions([
      makePlacement({ placementId: "floor-prop", position: { x: 0, y: 0, z: 0 }, bounds: { width: 1, height: 1, depth: 1 } }),
      makePlacement({
        placementId: "wall-art",
        surface: "wall",
        position: { x: 0, y: 2, z: 0 },
        bounds: { width: 1, height: 1, depth: 1 }
      })
    ]),
    []
  );
  assert.deepEqual(findPlacementCollisions("not-an-array"), []);
});

test("collision clearance padding separates near misses", () => {
  const nearMiss = [
    makePlacement({ placementId: "desk", position: { x: 0, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } }),
    makePlacement({ placementId: "stool", position: { x: 2.5, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } })
  ];
  assert.deepEqual(findPlacementCollisions(nearMiss), []);
  assert.deepEqual(findPlacementCollisions(nearMiss, 1), []);
  assert.deepEqual(findPlacementCollisions(nearMiss, 1.2), [{ a: "desk", b: "stool" }]);
});

test("space layout validation rejects duplicates, collisions, and out-of-bounds props", () => {
  const layout = makeLayout();
  assert.deepEqual(validateSpaceLayout(layout), []);
  assert.deepEqual(validateSpaceLayout(makeLayout({ spaceType: "house" })), []);
  assert.deepEqual(
    validateSpaceLayout(makeLayout({
      interior: { width: MIN_INTERIOR_METERS, height: MAX_INTERIOR_METERS, depth: 4 },
      placements: [],
      history: createUndoRedoHistory()
    })),
    []
  );
  assertError(validateSpaceLayout(makeLayout({ spaceId: "space-1" })), "spaceId");
  assertError(validateSpaceLayout(makeLayout({ ownerId: "Player One" })), "ownerId");
  assertError(validateSpaceLayout(makeLayout({ worldId: "../escape" })), "worldId");
  assertError(validateSpaceLayout(makeLayout({ label: "" })), "label");
  assertError(validateSpaceLayout(makeLayout({ spaceType: "dungeon" })), "spaceType");
  assertError(validateSpaceLayout(makeLayout({ interior: { width: 0.5, height: 4, depth: 4 } })), "interior.width");
  assertError(validateSpaceLayout(makeLayout({ updatedAtMs: -1 })), "updatedAtMs");
  assertError(validateSpaceLayout(makeLayout({ placements: "none" })), "placements");
  assertError(validateSpaceLayout(makeLayout({
    placements: [
      makePlacement({ placementId: "chair-a", position: { x: -3, y: 0, z: 0 } }),
      makePlacement({ placementId: "chair-a", position: { x: 3, y: 0, z: 0 } })
    ],
    history: createUndoRedoHistory()
  })), "duplicate placement");
  assertError(validateSpaceLayout(makeLayout({
    placements: [
      makePlacement({ placementId: "chair-a" }),
      makePlacement({ placementId: "chair-b" })
    ],
    history: createUndoRedoHistory()
  })), "collides with");
  assertError(validateSpaceLayout(makeLayout({
    placements: [makePlacement({ position: { x: 100, y: 0, z: 0 } })],
    history: createUndoRedoHistory()
  })), "fit inside the space interior");
});

test("space layout validation applies policy caps", () => {
  const policy = createDefaultHomeEditorPolicy();
  const tightPolicy = { ...policy, maxPlacementsPerSpace: 1, maxHistoryEntries: 1 };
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
      makeEntry({
        entryId: "history-0002",
        action: "move",
        before: makeSnapshot({ position: { x: 0, y: 0, z: 0 } }),
        after: makeSnapshot({ position: { x: 1, y: 0, z: 0 } })
      })
    ])
  }), tightPolicy), "at most 1 entries");
  assertError(validateSpaceLayout(makeLayout(), { ...policy, maxSpaces: 0 }), "policy.maxSpaces");
});

test("placement snapshots are full placement records", () => {
  assert.deepEqual(validatePlacementSnapshot(makeSnapshot()), []);
  assertError(validatePlacementSnapshot(makeSnapshot({ rotationY: MAX_ROTATION_DEGREES })), "rotationY");
  assertError(
    validatePlacementSnapshot(makeSnapshot({ bounds: { width: 0, height: 1, depth: 1 } })),
    "bounds.width"
  );
  assertError(
    validatePlacementSnapshot({ surface: "floor", rotationY: 0, bounds: { width: 1, height: 1, depth: 1 } }),
    "position"
  );
  assertError(validatePlacementSnapshot({ ...makeSnapshot(), extra: true }), "unknown field");
});

test("history entries enforce action-specific snapshot rules", () => {
  const snapshotA = makeSnapshot({ position: { x: 0, y: 0, z: 0 } });
  const snapshotB = makeSnapshot({ position: { x: 2, y: 0, z: 0 } });
  assert.deepEqual(validateHistoryEntry(makeEntry({ before: null, after: snapshotA })), []);
  assert.deepEqual(
    validateHistoryEntry(makeEntry({ entryId: "history-0002", action: "move", before: snapshotA, after: snapshotB })),
    []
  );
  assert.deepEqual(
    validateHistoryEntry(makeEntry({
      entryId: "history-0002",
      action: "rotate",
      before: snapshotA,
      after: makeSnapshot({ rotationY: 90 })
    })),
    []
  );
  assert.deepEqual(
    validateHistoryEntry(makeEntry({
      entryId: "history-0002",
      action: "move",
      before: snapshotA,
      after: makeSnapshot({ surface: "counter" })
    })),
    []
  );
  assert.deepEqual(
    validateHistoryEntry(makeEntry({
      entryId: "history-0002",
      action: "remove",
      before: snapshotA,
      after: null
    })),
    []
  );

  assertError(validateHistoryEntry(makeEntry({ before: snapshotA })), "place entries must start from null");
  assertError(validateHistoryEntry(makeEntry({ after: null })), "place entries must record");
  assertError(
    validateHistoryEntry(makeEntry({ action: "remove", before: null })),
    "remove entries must record"
  );
  assertError(
    validateHistoryEntry(makeEntry({ action: "remove", before: snapshotA, after: snapshotA })),
    "remove entries must end at null"
  );
  assertError(
    validateHistoryEntry(makeEntry({ action: "move", before: snapshotA, after: null })),
    "require both before and after"
  );
  assertError(
    validateHistoryEntry(makeEntry({ action: "move", before: snapshotA, after: snapshotA })),
    "must change position or surface"
  );
  assertError(
    validateHistoryEntry(makeEntry({
      action: "move",
      before: snapshotA,
      after: makeSnapshot({ position: { x: 2, y: 0, z: 0 }, rotationY: 90 })
    })),
    "must not change rotationY"
  );
  assertError(
    validateHistoryEntry(makeEntry({
      action: "move",
      before: snapshotA,
      after: makeSnapshot({ position: { x: 2, y: 0, z: 0 }, bounds: { width: 2, height: 1, depth: 1 } })
    })),
    "must not change prop bounds"
  );
  assertError(
    validateHistoryEntry(makeEntry({
      action: "move",
      before: snapshotA,
      after: makeSnapshot({ propId: "table", position: { x: 2, y: 0, z: 0 } })
    })),
    "keep prop identity"
  );
  assertError(
    validateHistoryEntry(makeEntry({ after: makeSnapshot({ placementId: "other-prop" }) })),
    "must match the history entry placementId"
  );
  assertError(
    validateHistoryEntry(makeEntry({
      action: "rotate",
      before: snapshotA,
      after: makeSnapshot({ position: { x: 2, y: 0, z: 0 }, rotationY: 90 })
    })),
    "may only change rotationY"
  );
  assertError(
    validateHistoryEntry(makeEntry({ action: "rotate", before: snapshotA, after: snapshotA })),
    "must change rotationY"
  );
  assertError(validateHistoryEntry(makeEntry({ entryId: "history-1" })), "entryId");
  assertError(validateHistoryEntry(makeEntry({ action: "resize" })), "action");
  assertError(validateHistoryEntry(makeEntry({ placementId: "Bad Id" })), "placementId");
  assertError(validateHistoryEntry(makeEntry({ appliedAtMs: -1 })), "appliedAtMs");
  assertError(validateHistoryEntry({ ...makeEntry(), version: 2 }), "version");
});

test("history chains continue per placement and respect cursor bounds", () => {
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
  const removeEntry = makeEntry({
    entryId: "history-0003",
    action: "remove",
    before: snapshotB,
    after: null,
    appliedAtMs: 30
  });
  const replaceEntry = makeEntry({ entryId: "history-0004", before: null, after: snapshotA, appliedAtMs: 40 });
  const chained = createUndoRedoHistory([placeEntry, moveEntry, removeEntry, replaceEntry]);
  assert.equal(chained.cursor, 4);
  assert.deepEqual(validateUndoRedoHistory(chained), []);
  assert.deepEqual(validateUndoRedoHistory({ ...chained, cursor: 2 }), []);
  assert.deepEqual(validateUndoRedoHistory({ ...chained, cursor: 0 }), []);

  assertError(validateUndoRedoHistory(createUndoRedoHistory([
    placeEntry,
    makeEntry({
      entryId: "history-0002",
      action: "move",
      before: makeSnapshot({ position: { x: 9, y: 0, z: 0 } }),
      after: snapshotB,
      appliedAtMs: 20
    })
  ])), "continue the previous after snapshot");
  assertError(validateUndoRedoHistory(createUndoRedoHistory([
    placeEntry,
    makeEntry({ entryId: "history-0002", before: null, after: snapshotB, appliedAtMs: 20 })
  ])), "continue the previous after snapshot");
  assertError(
    validateUndoRedoHistory(createUndoRedoHistory([placeEntry, placeEntry])),
    "duplicate history entry"
  );
  assertError(
    validateUndoRedoHistory(createUndoRedoHistory([moveEntry, placeEntry])),
    "history ids must increase"
  );
  assertError(
    validateUndoRedoHistory(createUndoRedoHistory([placeEntry, { ...moveEntry, appliedAtMs: 5 }])),
    "must not go backwards"
  );
  assertError(validateUndoRedoHistory({ ...chained, cursor: -1 }), "cursor");
  assertError(validateUndoRedoHistory({ ...chained, cursor: 5 }), "cursor");
  assertError(validateUndoRedoHistory({ ...chained, cursor: 1.5 }), "cursor");
  assertError(validateUndoRedoHistory({ ...chained, entries: "none" }), "entries");
  assertError(validateUndoRedoHistory({ ...chained, version: 2 }), "version");
  assertError(validateUndoRedoHistory(chained, 2), "at most 2 entries");
});

test("record factories return detached values", () => {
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
    placementId: "reading-chair",
    after: sourceSnapshot,
    appliedAtMs: 0
  });
  sourceSnapshot.position.x = 42;
  assert.equal(builtEntry.after.position.x, 0);

  const sourceEntries = [makeEntry()];
  const builtHistory = createUndoRedoHistory(sourceEntries);
  assert.equal(builtHistory.cursor, 1);
  sourceEntries[0].after.position.x = 42;
  assert.equal(builtHistory.entries[0].after.position.x, 0);
  assert.throws(() => createUndoRedoHistory("none"), TypeError);

  const sourceInterior = { width: 10, height: 4, depth: 10 };
  const builtLayout = createSpaceLayout({
    spaceId: SPACE_ID,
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
});

test("editor state validates unique bounded spaces", () => {
  const policy = createDefaultHomeEditorPolicy();
  const state = createHomeEditorState();
  assert.deepEqual(validateHomeEditorState(state), []);
  state.policy.maxSpaces = 1;
  assert.equal(createDefaultHomeEditorPolicy().maxSpaces, MAX_SPACES);

  const layout = makeLayout();
  const stateWithSpace = { ...createHomeEditorState(), nextSpaceNumber: 2, spaces: [layout] };
  assert.deepEqual(validateHomeEditorState(stateWithSpace), []);
  assert.deepEqual(
    validateHomeEditorState({ ...createHomeEditorState(), nextSpaceNumber: MAX_SPACE_ID_SERIAL + 1 }),
    []
  );
  assertError(validateHomeEditorState({ ...stateWithSpace, nextSpaceNumber: 1 }), "serial must be below nextSpaceNumber");
  assertError(validateHomeEditorState({ ...stateWithSpace, nextSpaceNumber: 0 }), "nextSpaceNumber");
  assertError(
    validateHomeEditorState({ ...stateWithSpace, nextSpaceNumber: MAX_SPACE_ID_SERIAL + 2 }),
    "nextSpaceNumber"
  );
  assertError(validateHomeEditorState({ ...stateWithSpace, spaces: [layout, makeLayout()] }), "duplicate space");
  assertError(validateHomeEditorState({
    ...createHomeEditorState({ ...policy, maxSpaces: 1 }),
    nextSpaceNumber: 3,
    spaces: [layout, makeLayout({ spaceId: "space-0002" })]
  }), "at most 1 spaces");
  assertError(
    validateHomeEditorState({ ...stateWithSpace, spaces: [{ ...layout, spaceType: "dungeon" }] }),
    "state.spaces[0].spaceType"
  );
  assertError(validateHomeEditorState({ ...stateWithSpace, version: 2 }), "state.version");
  assertError(validateHomeEditorState({ ...stateWithSpace, extra: true }), "unknown field");
  assert.deepEqual(validateHomeEditorState(null), ["state: expected a plain object"]);
});

// ---- M2: space registry ----

test("space registry creates, queries, and lists detached spaces", () => {
  let state = createHomeEditorState();
  const created = createSpace(state, SPACE_REQUEST, 0);
  assert.equal(created.ok, true);
  assert.equal(created.code, "space-created");
  assert.equal(created.error, "");
  assert.equal(created.state.nextSpaceNumber, 2);
  assert.equal(created.state.spaces.length, 1);
  state = created.state;

  const space = getSpace(state, SPACE_ID);
  assert.equal(space.spaceId, SPACE_ID);
  assert.equal(space.ownerId, "player-0001");
  assert.equal(space.worldId, "home-studio-01");
  assert.equal(space.updatedAtMs, 0);
  assert.deepEqual(space.placements, []);
  assert.equal(space.history.cursor, 0);
  space.placements.push(makePlacement());
  assert.equal(getSpace(state, SPACE_ID).placements.length, 0, "getSpace must detach");

  const listed = listSpaces(state);
  assert.equal(listed.length, 1);
  listed[0].label = "changed";
  assert.equal(getSpace(state, SPACE_ID).label, "My studio", "listSpaces must detach");

  assert.equal(getSpace(state, "space-1"), null);
  assert.equal(getSpace(state, "space-0002"), null);
  assert.deepEqual(listSpaces(null), []);

  const second = createSpace(state, { ...SPACE_REQUEST, label: "Guest room" }, 0);
  assert.equal(second.ok, true);
  assert.equal(second.state.spaces.length, 2);
  assert.equal(getSpace(second.state, "space-0002").label, "Guest room");
});

test("createSpace rejects invalid requests and registry limits", () => {
  const state = createHomeEditorState();
  const invalidRequest = createSpace(state, null, 0);
  assert.equal(invalidRequest.ok, false);
  assert.equal(invalidRequest.code, "invalid-request");
  assert.equal(invalidRequest.state, state);

  const unknownKey = createSpace(state, { ...SPACE_REQUEST, extra: true }, 0);
  assert.equal(unknownKey.code, "invalid-request");
  const invalidInterior = createSpace(state, { ...SPACE_REQUEST, interior: { width: 0.5, height: 4, depth: 4 } }, 0);
  assert.equal(invalidInterior.code, "invalid-space");
  assert.match(invalidInterior.error, /interior\.width/);
  for (const badNow of [-1, 1.5, null, "10"]) {
    const result = createSpace(state, SPACE_REQUEST, badNow);
    assert.equal(result.ok, false, `now ${String(badNow)} must be rejected`);
    assert.equal(result.code, "invalid-now");
  }

  const single = createHomeEditorState({ ...createDefaultHomeEditorPolicy(), maxSpaces: 1 });
  const first = createSpace(single, SPACE_REQUEST, 0);
  assert.equal(first.ok, true);
  const second = createSpace(first.state, SPACE_REQUEST, 0);
  assert.equal(second.ok, false);
  assert.equal(second.code, "space-limit");

  const exhausted = {
    ...createHomeEditorState(),
    nextSpaceNumber: MAX_SPACE_ID_SERIAL + 1
  };
  assert.deepEqual(validateHomeEditorState(exhausted), []);
  const atLimit = createSpace(exhausted, SPACE_REQUEST, 0);
  assert.equal(atLimit.ok, false);
  assert.equal(atLimit.code, "space-limit");
});

// ---- M2: placement engine ----

test("placeProp records placements and history immutably", () => {
  const state = makeStateWithSpace();
  const original = clone(state);
  const placed = placeProp(state, SPACE_ID, CHAIR_REQUEST, 10);
  assert.equal(placed.ok, true);
  assert.equal(placed.code, "placed");
  assert.notEqual(placed.state, state);
  assert.deepEqual(state, original, "placeProp must not mutate its input");

  const chair = getPlacement(placed.state, SPACE_ID, "chair-a");
  assert.equal(chair.anchor, "bottom-center");
  assert.deepEqual(chair.position, { x: -3, y: 0, z: 0 });

  const history = getHistory(placed.state, SPACE_ID);
  assert.equal(history.cursor, 1);
  assert.equal(history.entries.length, 1);
  assert.equal(history.entries[0].entryId, "history-0001");
  assert.equal(history.entries[0].action, "place");
  assert.equal(history.entries[0].before, null);
  assert.deepEqual(history.entries[0].after, chair);
  assert.equal(history.entries[0].appliedAtMs, 10);
  assert.deepEqual(validateSpaceLayout(getSpace(placed.state, SPACE_ID)), []);

  const second = placeProp(
    placed.state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "table-a", propId: "table", label: "Table", position: { x: 3, y: 0, z: 0 } },
    20
  );
  assert.equal(second.ok, true);
  assert.equal(getHistory(second.state, SPACE_ID).cursor, 2);
  assert.equal(getHistory(second.state, SPACE_ID).entries[1].entryId, "history-0002");
});

test("placeProp rejects duplicates, collisions, and out-of-bounds placements", () => {
  const state = placeProp(makeStateWithSpace(), SPACE_ID, CHAIR_REQUEST, 10).state;
  const duplicate = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, position: { x: 3, y: 0, z: 0 } },
    20
  );
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.code, "duplicate-placement");
  assert.equal(duplicate.state, state);

  const collision = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "chair-b", propId: "chair-b" },
    20
  );
  assert.equal(collision.code, "collision");
  assert.match(collision.error, /collides with/);

  const outOfBounds = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "far-a", position: { x: 100, y: 0, z: 0 } },
    20
  );
  assert.equal(outOfBounds.code, "out-of-bounds");

  const invalid = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "tiny-a", bounds: { width: 0, height: 1, depth: 1 } },
    20
  );
  assert.equal(invalid.code, "invalid-placement");
  assert.match(invalid.error, /bounds\.width/);

  const anchored = placeProp(state, SPACE_ID, { ...CHAIR_REQUEST, anchor: "bottom-center" }, 20);
  assert.equal(anchored.code, "invalid-request");
  assert.match(anchored.error, /anchor/);

  assert.equal(placeProp(state, "space-1", CHAIR_REQUEST, 20).code, "invalid-space-id");
  assert.equal(placeProp(state, "space-0002", CHAIR_REQUEST, 20).code, "space-not-found");
});

test("moveProp and rotateProp update placements with matching history", () => {
  let state = placeProp(makeStateWithSpace(), SPACE_ID, CHAIR_REQUEST, 10).state;
  const beforeMove = clone(state);
  const moved = moveProp(state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, 20);
  assert.equal(moved.ok, true);
  assert.equal(moved.code, "moved");
  assert.deepEqual(state, beforeMove, "moveProp must not mutate its input");
  assert.deepEqual(getPlacement(moved.state, SPACE_ID, "chair-a").position, { x: -2, y: 0, z: 0 });
  let history = getHistory(moved.state, SPACE_ID);
  assert.equal(history.cursor, 2);
  assert.equal(history.entries[1].action, "move");
  assert.deepEqual(history.entries[1].before.position, { x: -3, y: 0, z: 0 });
  assert.deepEqual(history.entries[1].after.position, { x: -2, y: 0, z: 0 });
  state = moved.state;

  const rotated = rotateProp(state, SPACE_ID, "chair-a", 90, 30);
  assert.equal(rotated.ok, true);
  assert.equal(rotated.code, "rotated");
  assert.equal(getPlacement(rotated.state, SPACE_ID, "chair-a").rotationY, 90);
  history = getHistory(rotated.state, SPACE_ID);
  assert.equal(history.cursor, 3);
  assert.equal(history.entries[2].action, "rotate");
  assert.equal(history.entries[2].before.rotationY, 0);
  assert.equal(history.entries[2].after.rotationY, 90);
  state = rotated.state;

  const samePosition = moveProp(state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, 40);
  assert.equal(samePosition.ok, false);
  assert.equal(samePosition.code, "no-change");
  const sameRotation = rotateProp(state, SPACE_ID, "chair-a", 90, 40);
  assert.equal(sameRotation.code, "no-change");
});

test("moveProp and rotateProp reject collisions and unknown ids", () => {
  let state = makeStateWithSpace();
  state = placeProp(state, SPACE_ID, CHAIR_REQUEST, 10).state;
  state = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "table-a", propId: "table", label: "Table", position: { x: 0, y: 0, z: 0 } },
    20
  ).state;
  const collision = moveProp(state, SPACE_ID, "chair-a", { x: 0, y: 0, z: 0 }, 30);
  assert.equal(collision.ok, false);
  assert.equal(collision.code, "collision");
  assert.equal(collision.state, state);

  // A quarter turn grows the z footprint of a wide prop into a neighbor.
  let rotatedState = makeStateWithSpace();
  rotatedState = placeProp(
    rotatedState,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "sofa-a", propId: "sofa", label: "Sofa", position: { x: 0, y: 0, z: 0 }, bounds: { width: 4, height: 1, depth: 1 } },
    10
  ).state;
  rotatedState = placeProp(
    rotatedState,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "lamp-a", propId: "lamp", label: "Lamp", position: { x: 0, y: 0, z: 1.2 } },
    20
  ).state;
  const rotateCollision = rotateProp(rotatedState, SPACE_ID, "sofa-a", 90, 30);
  assert.equal(rotateCollision.ok, false);
  assert.equal(rotateCollision.code, "collision");

  assert.equal(moveProp(state, SPACE_ID, "missing-a", { x: -2, y: 0, z: 0 }, 30).code, "placement-not-found");
  assert.equal(moveProp(state, SPACE_ID, "Bad Id", { x: -2, y: 0, z: 0 }, 30).code, "invalid-placement-id");
  assert.equal(moveProp(state, SPACE_ID, "chair-a", { x: 0, y: 0 }, 30).code, "invalid-placement");
  assert.equal(rotateProp(state, SPACE_ID, "chair-a", MAX_ROTATION_DEGREES, 30).code, "invalid-placement");
});

test("removeProp removes the placement and records a restorable history entry", () => {
  const state = placeProp(makeStateWithSpace(), SPACE_ID, CHAIR_REQUEST, 10).state;
  const chair = getPlacement(state, SPACE_ID, "chair-a");
  const removed = removeProp(state, SPACE_ID, "chair-a", 20);
  assert.equal(removed.ok, true);
  assert.equal(removed.code, "removed");
  assert.deepEqual(listPlacements(removed.state, SPACE_ID), []);
  const history = getHistory(removed.state, SPACE_ID);
  assert.equal(history.cursor, 2);
  assert.equal(history.entries[1].action, "remove");
  assert.deepEqual(history.entries[1].before, chair);
  assert.equal(history.entries[1].after, null);
  assert.equal(removeProp(removed.state, SPACE_ID, "chair-a", 30).code, "placement-not-found");
});

// ---- M2: undo / redo ----

test("undo and redo replay place, move, rotate, and remove", () => {
  let state = makeStateWithSpace();
  state = placeProp(state, SPACE_ID, CHAIR_REQUEST, 10).state;
  state = moveProp(state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, 20).state;
  state = rotateProp(state, SPACE_ID, "chair-a", 90, 30).state;
  state = removeProp(state, SPACE_ID, "chair-a", 40).state;
  assert.equal(getPlacement(state, SPACE_ID, "chair-a"), null);
  assert.equal(getHistory(state, SPACE_ID).cursor, 4);

  const undoRemove = undo(state, SPACE_ID, 50);
  assert.equal(undoRemove.ok, true);
  assert.equal(undoRemove.code, "undone");
  state = undoRemove.state;
  assert.equal(getPlacement(state, SPACE_ID, "chair-a").rotationY, 90);
  assert.equal(getHistory(state, SPACE_ID).cursor, 3);

  state = undo(state, SPACE_ID, 60).state;
  assert.equal(getPlacement(state, SPACE_ID, "chair-a").rotationY, 0);
  assert.equal(getHistory(state, SPACE_ID).cursor, 2);

  state = undo(state, SPACE_ID, 70).state;
  assert.deepEqual(getPlacement(state, SPACE_ID, "chair-a").position, { x: -3, y: 0, z: 0 });
  assert.equal(getHistory(state, SPACE_ID).cursor, 1);

  state = undo(state, SPACE_ID, 80).state;
  assert.equal(getPlacement(state, SPACE_ID, "chair-a"), null);
  assert.equal(getHistory(state, SPACE_ID).cursor, 0);
  const extraUndo = undo(state, SPACE_ID, 90);
  assert.equal(extraUndo.ok, false);
  assert.equal(extraUndo.code, "nothing-to-undo");
  assert.equal(extraUndo.state, state);

  state = redo(state, SPACE_ID, 100).state;
  assert.deepEqual(getPlacement(state, SPACE_ID, "chair-a").position, { x: -3, y: 0, z: 0 });
  state = redo(state, SPACE_ID, 110).state;
  assert.deepEqual(getPlacement(state, SPACE_ID, "chair-a").position, { x: -2, y: 0, z: 0 });
  state = redo(state, SPACE_ID, 120).state;
  assert.equal(getPlacement(state, SPACE_ID, "chair-a").rotationY, 90);
  state = redo(state, SPACE_ID, 130).state;
  assert.equal(getPlacement(state, SPACE_ID, "chair-a"), null);
  assert.equal(getHistory(state, SPACE_ID).cursor, 4);
  const extraRedo = redo(state, SPACE_ID, 140);
  assert.equal(extraRedo.ok, false);
  assert.equal(extraRedo.code, "nothing-to-redo");
  assert.equal(extraRedo.state, state);
});

test("new edits truncate the redo branch", () => {
  let state = makeStateWithSpace();
  state = placeProp(state, SPACE_ID, CHAIR_REQUEST, 10).state;
  state = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "table-a", propId: "table", label: "Table", position: { x: 3, y: 0, z: 0 } },
    20
  ).state;
  state = undo(state, SPACE_ID, 30).state;
  assert.equal(getHistory(state, SPACE_ID).cursor, 1);
  assert.equal(getHistory(state, SPACE_ID).entries.length, 2);

  const replaced = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "rug-a", propId: "rug", label: "Rug", position: { x: 3, y: 0, z: 0 } },
    40
  );
  assert.equal(replaced.ok, true);
  state = replaced.state;
  const history = getHistory(state, SPACE_ID);
  assert.equal(history.cursor, 2);
  assert.equal(history.entries.length, 2, "redo branch must be discarded");
  assert.equal(history.entries[1].placementId, "rug-a");
  assert.equal(history.entries[1].entryId, "history-0002");
  assert.equal(getPlacement(state, SPACE_ID, "table-a"), null);
  assert.equal(redo(state, SPACE_ID, 50).code, "nothing-to-redo");
});

test("engine mutations validate now strictly while accepting zero", () => {
  let state = makeStateWithSpace();
  const zero = placeProp(state, SPACE_ID, CHAIR_REQUEST, 0);
  assert.equal(zero.ok, true, "now 0 must be valid");
  assert.equal(getHistory(zero.state, SPACE_ID).entries[0].appliedAtMs, 0);
  state = zero.state;

  for (const badNow of [-1, 1.5, null, "10", NaN]) {
    const result = moveProp(state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, badNow);
    assert.equal(result.ok, false, `now ${String(badNow)} must be rejected`);
    assert.equal(result.code, "invalid-now");
    assert.equal(result.state, state);
  }

  state = rotateProp(state, SPACE_ID, "chair-a", 90, 10).state;
  const stale = moveProp(state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, 5);
  assert.equal(stale.ok, false);
  assert.equal(stale.code, "stale-now");

  assert.equal(undo(state, SPACE_ID, -1).code, "invalid-now");
  const undone = undo(state, SPACE_ID, 20);
  assert.equal(undone.ok, true);
  assert.equal(redo(undone.state, SPACE_ID, -1).code, "invalid-now");
  assert.equal(createSpace(createHomeEditorState(), SPACE_REQUEST, -1).code, "invalid-now");
});

test("query helpers enforce strict id formats", () => {
  const state = placeProp(makeStateWithSpace(), SPACE_ID, CHAIR_REQUEST, 10).state;
  assert.equal(getSpace(state, "space-1"), null);
  assert.equal(getSpace(state, "space-0002"), null);
  assert.equal(getSpace(state, SPACE_ID).spaceId, SPACE_ID);
  assert.equal(getPlacement(state, "space-1", "chair-a"), null);
  assert.equal(getPlacement(state, SPACE_ID, "Chair A"), null);
  assert.equal(getPlacement(state, SPACE_ID, "chair-a").placementId, "chair-a");
  assert.deepEqual(listPlacements(state, "space-1"), []);
  assert.equal(listPlacements(state, SPACE_ID).length, 1);
  assert.equal(getHistory(state, "space-1"), null);
  assert.equal(getHistory(state, SPACE_ID).cursor, 1);
  assert.deepEqual(listSpaces(null), []);
});

test("engine operations never mutate the input state", () => {
  const state = makeStateWithSpace();
  const original = clone(state);
  const placed = placeProp(state, SPACE_ID, CHAIR_REQUEST, 10);
  assert.equal(placed.ok, true);
  const moved = moveProp(placed.state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, 20);
  assert.equal(moved.ok, true);
  const undone = undo(moved.state, SPACE_ID, 30);
  assert.equal(undone.ok, true);
  assert.deepEqual(state, original);
  assert.equal(placed.state.spaces[0].placements[0].position.x, -3);
  assert.equal(moved.state.spaces[0].placements[0].position.x, -2);
  assert.deepEqual(validateSpaceLayout(getSpace(undone.state, SPACE_ID)), []);
});

// ---- M3: persistence, limits, edge cases, localization ----

test("state persistence round-trips and parses fail-closed", () => {
  const state = { ...createHomeEditorState(), nextSpaceNumber: 2, spaces: [makeLayout()] };
  assert.deepEqual(validateHomeEditorState(state), []);
  const serialized = serializeHomeEditorState(state);
  const parsed = parseHomeEditorState(serialized);
  assert.deepEqual(parsed, state);
  assert.notEqual(parsed, state);
  parsed.spaces[0].label = "changed";
  assert.equal(state.spaces[0].label, "My studio");
  parsed.policy.maxSpaces = 1;
  assert.equal(createDefaultHomeEditorPolicy().maxSpaces, MAX_SPACES);

  const fresh = createHomeEditorState();
  const badPayloads = [
    null,
    42,
    {},
    "",
    "   ",
    "not json",
    JSON.stringify({ ...state, version: 2 }),
    JSON.stringify({ version: 1 }),
    JSON.stringify({ ...state, spaces: "none" })
  ];
  for (const payload of badPayloads) {
    assert.deepEqual(parseHomeEditorState(payload), fresh, `payload ${String(payload)} must fall back`);
  }

  assert.deepEqual(findRawPiiFields({ email: "a@b.c" }), ["email"]);
  assert.deepEqual(findRawPiiFields({ spaces: [{ biometricData: {} }] }), ["spaces[0].biometricData"]);
  assert.deepEqual(parseHomeEditorState(JSON.stringify({ ...state, email: "a@b.c" })), fresh);
  assert.deepEqual(
    parseHomeEditorState(JSON.stringify({
      ...state,
      spaces: [{ ...state.spaces[0], biometricData: { sample: "x" } }]
    })),
    fresh
  );

  const fallback = { ...createDefaultHomeEditorPolicy(), maxSpaces: 3 };
  const recovered = parseHomeEditorState("broken", fallback);
  assert.deepEqual(recovered.policy, fallback);
  assert.notEqual(recovered.policy, fallback);
  recovered.policy.maxSpaces = 9;
  assert.equal(fallback.maxSpaces, 3);

  assert.throws(() => serializeHomeEditorState({ ...state, version: 2 }), /Invalid home editor state/);
  assert.throws(() => serializeHomeEditorState(null), /Invalid home editor state/);
});

test("history and record caps are enforced at the exact boundary", () => {
  const historyPolicy = {
    ...createDefaultHomeEditorPolicy(),
    maxHistoryEntries: 2,
    maxPlacementsPerSpace: 10
  };
  let state = createSpace(createHomeEditorState(historyPolicy), SPACE_REQUEST, 0).state;
  state = placeProp(state, SPACE_ID, { ...CHAIR_REQUEST, position: { x: -3, y: 0, z: 0 } }, 10).state;
  state = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "chair-b", propId: "chair-b", position: { x: 0, y: 0, z: 0 } },
    20
  ).state;
  const capped = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "chair-c", propId: "chair-c", position: { x: 3, y: 0, z: 0 } },
    30
  );
  assert.equal(capped.ok, false);
  assert.equal(capped.code, "history-limit");
  // Undo frees the redo branch, so a new edit fits the cap again.
  const undone = undo(state, SPACE_ID, 40);
  assert.equal(undone.ok, true);
  const reused = placeProp(
    undone.state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "chair-c", propId: "chair-c", position: { x: 3, y: 0, z: 0 } },
    50
  );
  assert.equal(reused.ok, true);
  assert.equal(getHistory(reused.state, SPACE_ID).entries.length, 2);

  const placementPolicy = { ...createDefaultHomeEditorPolicy(), maxPlacementsPerSpace: 2 };
  let small = createSpace(createHomeEditorState(placementPolicy), SPACE_REQUEST, 0).state;
  small = placeProp(small, SPACE_ID, { ...CHAIR_REQUEST, position: { x: -3, y: 0, z: 0 } }, 10).state;
  small = placeProp(
    small,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "chair-b", propId: "chair-b", position: { x: 3, y: 0, z: 0 } },
    20
  ).state;
  const full = placeProp(
    small,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "chair-c", propId: "chair-c", position: { x: 0, y: 0, z: 0 } },
    30
  );
  assert.equal(full.ok, false);
  assert.equal(full.code, "placement-limit");

  // History id space ceiling.
  const exhaustedLayout = makeLayout({
    placements: [],
    history: createUndoRedoHistory([
      makeEntry({ entryId: "history-999999999999", after: makeSnapshot() })
    ])
  });
  const exhausted = { ...createHomeEditorState(), nextSpaceNumber: 2, spaces: [exhaustedLayout] };
  assert.deepEqual(validateHomeEditorState(exhausted), []);
  const noId = placeProp(exhausted, SPACE_ID, CHAIR_REQUEST, 1);
  assert.equal(noId.ok, false);
  assert.equal(noId.code, "history-limit");
});

test("stale-now guards existing spaces while zero stays valid on creation", () => {
  const created = createSpace(createHomeEditorState(), SPACE_REQUEST, 0);
  assert.equal(created.ok, true);
  assert.equal(getSpace(created.state, SPACE_ID).updatedAtMs, 0);
  const state = placeProp(created.state, SPACE_ID, CHAIR_REQUEST, 10).state;
  assert.equal(getSpace(state, SPACE_ID).updatedAtMs, 10);
  for (const past of [0, 5]) {
    const stale = moveProp(state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, past);
    assert.equal(stale.ok, false);
    assert.equal(stale.code, "stale-now");
    assert.equal(stale.state, state);
  }
  assert.equal(moveProp(state, SPACE_ID, "chair-a", { x: -2, y: 0, z: 0 }, 10).ok, true);
  // A fresh space keeps its own clock: creation at 0 is still valid.
  const second = createSpace(state, { ...SPACE_REQUEST, label: "Guest room" }, 0);
  assert.equal(second.ok, true);
  assert.equal(getSpace(second.state, "space-0002").updatedAtMs, 0);
  // Undo/redo also reject backwards time.
  assert.equal(undo(state, SPACE_ID, 0).code, "stale-now");
  const undone = undo(state, SPACE_ID, 20);
  assert.equal(undone.ok, true);
  assert.equal(redo(undone.state, SPACE_ID, 0).code, "stale-now");
});

test("failed edits and undo/redo leave caller objects untouched", () => {
  let state = createSpace(createHomeEditorState(), SPACE_REQUEST, 0).state;
  state = placeProp(state, SPACE_ID, CHAIR_REQUEST, 10).state;
  state = placeProp(
    state,
    SPACE_ID,
    { ...CHAIR_REQUEST, placementId: "table-a", propId: "table", label: "Table", position: { x: 0, y: 0, z: 0 } },
    20
  ).state;
  const stateBefore = clone(state);
  const request = { ...CHAIR_REQUEST, placementId: "chair-b", propId: "chair-b" };
  const requestBefore = clone(request);
  const collision = placeProp(state, SPACE_ID, request, 30);
  assert.equal(collision.ok, false);
  assert.deepEqual(request, requestBefore);
  assert.deepEqual(state, stateBefore);
  assert.equal(collision.state, state);

  const position = { x: 0, y: 0, z: 0 };
  const positionBefore = clone(position);
  const moveCollision = moveProp(state, SPACE_ID, "chair-a", position, 30);
  assert.equal(moveCollision.ok, false);
  assert.deepEqual(position, positionBefore);
  assert.deepEqual(state, stateBefore);

  const rewound = {
    ...state,
    spaces: [{
      ...getSpace(state, SPACE_ID),
      history: { ...getHistory(state, SPACE_ID), cursor: 0 }
    }]
  };
  assert.equal(undo(rewound, SPACE_ID, 30).code, "nothing-to-undo");
  assert.equal(redo(state, SPACE_ID, 30).code, "nothing-to-redo");
  assert.deepEqual(state, stateBefore);

  // Success is detached too: later caller mutations cannot leak into state.
  const successRequest = {
    ...CHAIR_REQUEST,
    placementId: "rug-a",
    propId: "rug",
    label: "Rug",
    position: { x: -1.5, y: 0, z: 2 },
    bounds: { width: 1, height: 1, depth: 1 }
  };
  const successBefore = clone(successRequest);
  const placed = placeProp(state, SPACE_ID, successRequest, 40);
  assert.equal(placed.ok, true);
  assert.deepEqual(successRequest, successBefore);
  successRequest.position.x = 99;
  successRequest.bounds.width = 9;
  assert.equal(getPlacement(placed.state, SPACE_ID, "rug-a").position.x, -1.5);
  assert.equal(getPlacement(placed.state, SPACE_ID, "rug-a").bounds.width, 1);
});

test("locale adapter exposes en/he presentation hooks", () => {
  assert.deepEqual([...HOME_EDITOR_LOCALES], ["en", "he"]);
  assert.deepEqual([...EDIT_ACTIONS], ["place", "move", "rotate", "remove", "undo", "redo"]);
  const en = createHomeEditorLocaleAdapter("en");
  const he = createHomeEditorLocaleAdapter("he");
  assert.equal(en.direction, "ltr");
  assert.equal(he.direction, "rtl");
  for (const spaceType of SPACE_TYPES) {
    assert.ok(en.resolveSpaceType(spaceType), `en space type ${spaceType}`);
    assert.ok(he.resolveSpaceType(spaceType), `he space type ${spaceType}`);
  }
  for (const action of EDIT_ACTIONS) {
    assert.ok(en.resolveEditAction(action), `en action ${action}`);
    assert.ok(he.resolveEditAction(action), `he action ${action}`);
  }
  for (const surface of PLACEMENT_SURFACES) {
    assert.ok(en.resolveSurface(surface), `en surface ${surface}`);
    assert.ok(he.resolveSurface(surface), `he surface ${surface}`);
  }
  assert.equal(he.resolveSpaceType("studio"), "סטודיו");
  assert.equal(en.resolveSurface("floor"), "Floor");
  assert.equal(he.resolveEditAction("undo"), "ביטול");
  assert.equal(en.resolveSpaceType("dungeon"), null);
  assert.equal(en.resolveEditAction("resize"), null);
  assert.equal(en.resolveSurface("ceiling"), null);
  assert.equal(createHomeEditorLocaleAdapter("fr"), null);
  const detached = createHomeEditorLocaleAdapter("he");
  detached.spaceTypeLabels.studio = "changed";
  assert.equal(createHomeEditorLocaleAdapter("he").spaceTypeLabels.studio, "סטודיו");
});

// ---- M4: lifecycle adapter ----

test("lifecycle init returns detached isolated instances", () => {
  assert.deepEqual([...HOME_EDITOR_PILLAR_STATUSES], ["ready", "disposed"]);
  const pillar = init();
  assert.equal(pillar.id, HOME_EDITOR_PILLAR_ID);
  assert.equal(pillar.version, HOME_EDITOR_PILLAR_VERSION);
  assert.equal(pillar.status, "ready");
  assert.equal(pillar.locale, "en");
  assert.deepEqual(pillar.state, createHomeEditorState());
  pillar.state.spaces.push(makeLayout());
  assert.equal(init().state.spaces.length, 0, "instances must be isolated");

  assert.equal(init({ locale: "he" }).locale, "he");
  const policy = { ...createDefaultHomeEditorPolicy(), maxSpaces: 3 };
  const withPolicy = init({ policy });
  assert.deepEqual(withPolicy.state.policy, policy);
  assert.notEqual(withPolicy.state.policy, policy);
  withPolicy.state.policy.maxSpaces = 9;
  assert.equal(policy.maxSpaces, 3);

  const seededState = { ...createHomeEditorState(), nextSpaceNumber: 2, spaces: [makeLayout()] };
  const seeded = init({ state: seededState });
  assert.deepEqual(seeded.state, seededState);
  assert.notEqual(seeded.state, seededState);
  seeded.state.spaces[0].label = "changed";
  assert.equal(seededState.spaces[0].label, "My studio");
});

test("lifecycle init rejects invalid options", () => {
  assert.throws(() => init(null), TypeError);
  assert.throws(() => init({ extra: true }), /unknown field/);
  assert.throws(() => init({ locale: "fr" }), /locale/);
  assert.throws(
    () => init({ policy: createDefaultHomeEditorPolicy(), state: createHomeEditorState() }),
    /either policy or state/
  );
  assert.throws(
    () => init({ policy: { ...createDefaultHomeEditorPolicy(), maxSpaces: 0 } }),
    /Invalid home editor policy/
  );
  assert.throws(() => init({ state: { ...createHomeEditorState(), version: 2 } }), /Invalid home editor state/);
  assert.throws(() => init({ state: { ...createHomeEditorState(), email: "a@b.c" } }), /Invalid home editor state/);
  assert.throws(() => init({ state: "none" }), TypeError);
});

test("update handles create-space and place-prop events", () => {
  const empty = init();
  const emptySnapshot = clone(empty);
  const created = update(empty, { type: "create-space", request: SPACE_REQUEST, now: 0 });
  assert.equal(created.ok, true);
  assert.equal(created.code, "space-created");
  assert.equal(created.error, "");
  assert.equal(created.pillar.state.nextSpaceNumber, 2);
  assert.deepEqual(empty, emptySnapshot, "update must not mutate its input pillar");

  const placed = update(created.pillar, {
    type: "place-prop",
    spaceId: SPACE_ID,
    request: CHAIR_REQUEST,
    now: 10
  });
  assert.equal(placed.ok, true);
  assert.equal(placed.code, "placed");
  assert.equal(getPlacement(placed.pillar.state, SPACE_ID, "chair-a").anchor, "bottom-center");
  assert.equal(getHistory(placed.pillar.state, SPACE_ID).cursor, 1);

  const unknownKey = update(placed.pillar, {
    type: "place-prop",
    spaceId: SPACE_ID,
    request: CHAIR_REQUEST,
    now: 20,
    extra: true
  });
  assert.equal(unknownKey.ok, false);
  assert.equal(unknownKey.code, "invalid-update");
  assert.equal(unknownKey.pillar, placed.pillar);
});

test("update handles move-prop, rotate-prop, and remove-prop events", () => {
  let pillar = makePillarWithChair();
  const beforeMove = clone(pillar);
  const moved = update(pillar, {
    type: "move-prop",
    spaceId: SPACE_ID,
    placementId: "chair-a",
    position: { x: -2, y: 0, z: 0 },
    now: 20
  });
  assert.equal(moved.ok, true);
  assert.equal(moved.code, "moved");
  assert.deepEqual(getPlacement(moved.pillar.state, SPACE_ID, "chair-a").position, { x: -2, y: 0, z: 0 });
  assert.deepEqual(pillar, beforeMove, "move-prop must not mutate its input pillar");
  pillar = moved.pillar;

  const rotated = update(pillar, {
    type: "rotate-prop",
    spaceId: SPACE_ID,
    placementId: "chair-a",
    rotationY: 90,
    now: 30
  });
  assert.equal(rotated.ok, true);
  assert.equal(rotated.code, "rotated");
  assert.equal(getPlacement(rotated.pillar.state, SPACE_ID, "chair-a").rotationY, 90);
  pillar = rotated.pillar;

  const removed = update(pillar, {
    type: "remove-prop",
    spaceId: SPACE_ID,
    placementId: "chair-a",
    now: 40
  });
  assert.equal(removed.ok, true);
  assert.equal(removed.code, "removed");
  assert.equal(getPlacement(removed.pillar.state, SPACE_ID, "chair-a"), null);

  const missing = update(removed.pillar, {
    type: "move-prop",
    spaceId: SPACE_ID,
    placementId: "chair-a",
    position: { x: 0, y: 0, z: 0 },
    now: 50
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "placement-not-found");
  assert.equal(missing.pillar, removed.pillar);
});

test("update rounds undo and redo through the history cursor", () => {
  let pillar = makePillarWithChair();
  const moved = update(pillar, {
    type: "move-prop",
    spaceId: SPACE_ID,
    placementId: "chair-a",
    position: { x: -2, y: 0, z: 0 },
    now: 20
  });
  assert.equal(moved.ok, true);
  pillar = moved.pillar;

  const undone = update(pillar, { type: "undo", spaceId: SPACE_ID, now: 30 });
  assert.equal(undone.ok, true);
  assert.equal(undone.code, "undone");
  assert.deepEqual(getPlacement(undone.pillar.state, SPACE_ID, "chair-a").position, { x: -3, y: 0, z: 0 });
  assert.equal(getHistory(undone.pillar.state, SPACE_ID).cursor, 1);

  const redone = update(undone.pillar, { type: "redo", spaceId: SPACE_ID, now: 40 });
  assert.equal(redone.ok, true);
  assert.equal(redone.code, "redone");
  assert.deepEqual(getPlacement(redone.pillar.state, SPACE_ID, "chair-a").position, { x: -2, y: 0, z: 0 });
  assert.equal(getHistory(redone.pillar.state, SPACE_ID).cursor, 2);

  const nothingToRedo = update(redone.pillar, { type: "redo", spaceId: SPACE_ID, now: 50 });
  assert.equal(nothingToRedo.ok, false);
  assert.equal(nothingToRedo.code, "nothing-to-redo");
  assert.equal(nothingToRedo.pillar, redone.pillar);

  const first = update(makePillarWithChair(), { type: "undo", spaceId: SPACE_ID, now: 100 });
  assert.equal(first.ok, true);
  const nothingToUndo = update(first.pillar, { type: "undo", spaceId: SPACE_ID, now: 110 });
  assert.equal(nothingToUndo.ok, false);
  assert.equal(nothingToUndo.code, "nothing-to-undo");
});

test("update set-locale switches presentation only", () => {
  const pillar = makePillarWithChair();
  const before = clone(pillar);
  const hebrew = update(pillar, { type: "set-locale", locale: "he" });
  assert.equal(hebrew.ok, true);
  assert.equal(hebrew.code, "locale-updated");
  assert.equal(hebrew.pillar.locale, "he");
  assert.deepEqual(hebrew.pillar.state, pillar.state);
  assert.deepEqual(pillar, before, "set-locale must not mutate its input pillar");

  assert.equal(getHomeEditorPillarLocale(pillar).direction, "ltr");
  assert.equal(getHomeEditorPillarLocale(hebrew.pillar).direction, "rtl");
  assert.equal(getHomeEditorPillarLocale(hebrew.pillar).resolveEditAction("redo"), "ביצוע מחדש");
  assert.equal(getHomeEditorPillarLocale({ locale: "fr" }), null);
  assert.equal(getHomeEditorPillarLocale(null), null);

  const invalid = update(pillar, { type: "set-locale", locale: "fr" });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, "invalid-update");
  assert.equal(invalid.pillar, pillar);
  const extra = update(pillar, { type: "set-locale", locale: "he", now: 0 });
  assert.equal(extra.ok, false);
  assert.equal(extra.code, "invalid-update");
});

test("update rejects invalid events and pillars", () => {
  const pillar = makePillarWithChair();
  assert.equal(update(null, { type: "undo", spaceId: SPACE_ID }).code, "invalid-pillar");
  assert.equal(update({ ...pillar, id: "moderation" }, { type: "undo", spaceId: SPACE_ID }).code, "invalid-pillar");
  assert.equal(update({ ...pillar, locale: "fr" }, { type: "undo", spaceId: SPACE_ID }).code, "invalid-pillar");
  assert.equal(
    update({ ...pillar, state: { ...pillar.state, version: 2 } }, { type: "undo", spaceId: SPACE_ID }).code,
    "invalid-pillar"
  );
  assert.equal(update(pillar, null).code, "invalid-update");
  assert.equal(update(pillar, { type: "unknown" }).code, "invalid-update");
  for (const badNow of [-1, 1.5, null, "10"]) {
    const result = update(pillar, { type: "undo", spaceId: SPACE_ID, now: badNow });
    assert.equal(result.ok, false, `now ${String(badNow)} must be rejected`);
    assert.equal(result.code, "invalid-update");
    assert.equal(result.pillar, pillar);
  }
  const missingField = update(pillar, {
    type: "rotate-prop",
    spaceId: SPACE_ID,
    placementId: "chair-a",
    now: 20
  });
  assert.equal(missingField.ok, false);
  assert.equal(missingField.code, "invalid-placement");
  assert.equal(missingField.pillar, pillar);
});

test("dispose clears state, is idempotent, and blocks updates", () => {
  const pillar = makePillarWithChair();
  const snapshot = clone(pillar);
  const disposed = dispose(pillar);
  assert.equal(disposed.ok, true);
  assert.equal(disposed.code, "disposed");
  assert.equal(disposed.pillar.status, "disposed");
  assert.equal(disposed.pillar.state, null);
  assert.deepEqual(pillar, snapshot, "dispose must not mutate its input");

  const again = dispose(disposed.pillar);
  assert.equal(again.ok, true);
  assert.equal(again.code, "already-disposed");
  assert.equal(again.pillar.status, "disposed");

  const blocked = update(disposed.pillar, { type: "create-space", request: SPACE_REQUEST, now: 0 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, "pillar-disposed");
  assert.equal(blocked.pillar, disposed.pillar);

  assert.equal(dispose(null).code, "invalid-pillar");
  assert.equal(dispose({ ...pillar, id: "moderation" }).code, "invalid-pillar");
  assert.equal(dispose({ ...pillar, status: "broken" }).code, "invalid-pillar");
});
