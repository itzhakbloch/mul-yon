import assert from "node:assert/strict";
import {
  MAX_PROPS,
  MAX_SHELVES,
  MAX_SNAP_DEGREES,
  PROP_DOCUMENT_VERSION,
  PROP_PLACEMENTS,
  clampInspectRotation,
  describePropDocument,
  describePropInspection,
  getProp,
  getShelf,
  parsePropDocument,
  resolvePropInspection,
  serializePropDocument,
  validatePropDocument,
  validatePropMetadata
} from "../public/src/prop-inspector.js";

const clone = value => structuredClone(value);
const world = "era:1980s:nyc:brooklyn:atlantic-ave";

assert.equal(PROP_DOCUMENT_VERSION, 1);
assert.deepEqual([...PROP_PLACEMENTS], ["shelf", "floor", "counter", "wall"]);

const propDocument = {
  version: 1,
  shelves: [
    {
      shelfId: "record-wall",
      worldId: world,
      label: "Record Wall",
      slots: [
        { slotId: "slot-a", propId: "brass-lamp", position: { x: 0, y: 1, z: 0 } },
        { slotId: "slot-b", propId: "vinyl-crate", position: { x: 0.5, y: 1, z: 0 } }
      ]
    },
    {
      shelfId: "counter-top",
      worldId: world,
      label: "Counter Top",
      slots: [{ slotId: "slot-c", propId: "ceramic-mug", position: { x: 1, y: 1.1, z: 1 } }]
    }
  ],
  props: [
    {
      propId: "brass-lamp",
      worldId: world,
      label: "Brass Lamp",
      placement: "shelf",
      home: { position: { x: 0, y: 1, z: 0 }, rotationY: 0 },
      inspect: {
        maxDistanceMeters: 2.5,
        bounds: { width: 0.4, height: 0.6, depth: 0.4 },
        rotation: { minPitch: -30, maxPitch: 45, minYaw: -90, maxYaw: 90, snapDegrees: 15 }
      },
      accessibility: { label: "Brass desk lamp", description: "A small brass lamp with a green glass shade." }
    },
    {
      propId: "vinyl-crate",
      worldId: world,
      label: "Vinyl Crate",
      placement: "shelf",
      home: { position: { x: 0.5, y: 1, z: 0 }, rotationY: 90 },
      inspect: {
        maxDistanceMeters: 1.5,
        bounds: { width: 0.5, height: 0.3, depth: 0.4 },
        rotation: { minPitch: 0, maxPitch: 0, minYaw: 0, maxYaw: 180, snapDegrees: 0 }
      },
      accessibility: { label: "Crate of vinyl records", description: "" }
    },
    {
      propId: "ceramic-mug",
      worldId: world,
      label: "Ceramic Mug",
      placement: "shelf",
      home: { position: { x: 1, y: 1.1, z: 1 }, rotationY: 180 },
      inspect: {
        maxDistanceMeters: 1,
        bounds: { width: 0.1, height: 0.1, depth: 0.1 },
        rotation: { minPitch: -10, maxPitch: 10, minYaw: -45, maxYaw: 45, snapDegrees: 5 }
      },
      accessibility: { label: "Ceramic coffee mug", description: "A cream mug with a chipped handle." }
    },
    {
      propId: "wooden-stool",
      worldId: world,
      label: "Wooden Stool",
      placement: "floor",
      home: { position: { x: 3, y: 0, z: 2 }, rotationY: 45 },
      inspect: {
        maxDistanceMeters: 3,
        bounds: { width: 0.4, height: 0.5, depth: 0.4 },
        rotation: { minPitch: -20, maxPitch: 20, minYaw: -60, maxYaw: 60, snapDegrees: 10 }
      },
      accessibility: { label: "Wooden stool", description: "A low stool with a worn seat." }
    }
  ]
};

// ---- Document validation ----
assert.deepEqual(validatePropDocument(propDocument), []);
assert.deepEqual(validatePropMetadata(propDocument.props[0]), []);

for (const mutate of [
  document => { document.extra = true; },
  document => { document.version = 2; },
  document => { document.props = "none"; },
  document => { document.shelves = "none"; },
  document => { document.props[0].extra = true; },
  document => { delete document.props[0].propId; },
  document => { document.props[0].propId = "Not Kebab"; },
  document => { document.props[1].propId = "brass-lamp"; },
  document => { document.props[0].worldId = "../secret"; },
  document => { document.props[0].label = "x"; },
  document => { document.props[0].placement = "ceiling"; },
  document => { document.props[0].home = "origin"; },
  document => { delete document.props[0].home.position; },
  document => { document.props[0].home.rotationY = 360; },
  document => { delete document.props[0].inspect.bounds; },
  document => { document.props[0].inspect.maxDistanceMeters = 0.4; },
  document => { document.props[0].inspect.maxDistanceMeters = 10.1; },
  document => { document.props[0].inspect.bounds.width = 0; },
  document => { document.props[0].inspect.bounds.height = 11; },
  document => { delete document.props[0].inspect.rotation.snapDegrees; },
  document => { document.props[0].inspect.rotation.minPitch = -91; },
  document => { document.props[0].inspect.rotation.maxPitch = 91; },
  document => { document.props[0].inspect.rotation.minPitch = 50; },
  document => { document.props[0].inspect.rotation.minYaw = -181; },
  document => { document.props[0].inspect.rotation.maxYaw = 181; },
  document => { document.props[0].inspect.rotation.minYaw = 100; },
  document => { document.props[0].inspect.rotation.snapDegrees = MAX_SNAP_DEGREES + 1; },
  document => { delete document.props[0].accessibility.description; },
  document => { document.props[0].accessibility.label = "x"; },
  document => { document.props[0].accessibility.description = "x".repeat(241); },
  document => { document.shelves[0].extra = true; },
  document => { document.shelves[0].shelfId = "Bad Shelf"; },
  document => { document.shelves[1].shelfId = "record-wall"; },
  document => { document.shelves[0].worldId = "../secret"; },
  document => { document.shelves[0].label = "x"; },
  document => { document.shelves[0].slots = "none"; },
  document => { document.shelves[0].slots[0].extra = true; },
  document => { document.shelves[0].slots[0].slotId = "Bad Slot"; },
  document => { document.shelves[0].slots[1].slotId = "slot-a"; },
  document => { document.shelves[0].slots[0].propId = "missing-prop"; },
  document => { document.shelves[0].slots[0].position = { x: 0, y: NaN, z: 0 }; },
  document => { document.shelves[1].worldId = "fiction:other-world"; },
  document => { document.shelves[0].slots[1].propId = "brass-lamp"; },
  document => { document.shelves[0].slots.shift(); },
  document => { document.shelves[0].slots[1].propId = "wooden-stool"; },
  document => {
    document.shelves[0].slots = Array.from({ length: 25 }, (_, index) => ({
      slotId: `slot-${index}`,
      propId: "brass-lamp",
      position: { x: index, y: 1, z: 0 }
    }));
  },
  document => {
    document.props = Array.from({ length: MAX_PROPS + 1 }, (_, index) => ({
      ...clone(document.props[0]),
      propId: `prop-${index}`,
      placement: "floor"
    }));
    document.shelves = [];
  },
  document => {
    document.shelves = Array.from({ length: MAX_SHELVES + 1 }, (_, index) => ({
      shelfId: `shelf-${index}`,
      worldId: world,
      label: `Shelf ${index}`,
      slots: []
    }));
  }
]) {
  const bad = clone(propDocument);
  mutate(bad);
  assert.ok(validatePropDocument(bad).length > 0);
}
assert.ok(validatePropDocument(null).length > 0);
assert.ok(validatePropMetadata({}).length > 0);

// ---- Parse / serialize / lookup / describe ----
const serialized = serializePropDocument(propDocument);
const parsed = parsePropDocument(serialized);
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.propDocument, propDocument);
assert.notEqual(parsed.propDocument, propDocument, "parsed document must be detached");
parsed.propDocument.props[0].label = "Mutated";
assert.equal(parsePropDocument(serialized).propDocument.props[0].label, "Brass Lamp");
assert.equal(parsePropDocument("not json").ok, false);
assert.equal(parsePropDocument(42).ok, false);
assert.equal(parsePropDocument(JSON.stringify({ version: 9, props: [], shelves: [] })).ok, false);
assert.throws(() => serializePropDocument({ ...clone(propDocument), version: 9 }), /Invalid prop document/);

const prop = getProp(propDocument, "brass-lamp");
assert.equal(prop.label, "Brass Lamp");
prop.inspect.rotation.minPitch = 99;
assert.equal(getProp(propDocument, "brass-lamp").inspect.rotation.minPitch, -30);
assert.equal(getProp(propDocument, "missing-prop"), null);

const shelf = getShelf(propDocument, "record-wall");
assert.equal(shelf.slots.length, 2);
shelf.slots[0].propId = "mutated";
assert.equal(getShelf(propDocument, "record-wall").slots[0].propId, "brass-lamp");
assert.equal(getShelf(propDocument, "missing-shelf"), null);

assert.ok(describePropDocument(propDocument).includes("4 prop(s)"));
assert.ok(describePropDocument(propDocument).includes("1 world(s)"));
assert.ok(describePropDocument(propDocument).includes("2 shelf/shelves"));
assert.ok(describePropDocument(propDocument).includes("3 slot(s)"));
assert.ok(describePropDocument({}).includes("unavailable"));

// ---- Rotation clamping and snapping ----
const limits = { minPitch: -30, maxPitch: 45, minYaw: -90, maxYaw: 90, snapDegrees: 15 };
assert.deepEqual(clampInspectRotation(limits, { pitch: 15, yaw: 30 }), {
  pitch: 15,
  yaw: 30,
  clamped: false,
  snapped: false
});
assert.deepEqual(clampInspectRotation(limits, { pitch: 10, yaw: 20 }), {
  pitch: 15,
  yaw: 15,
  clamped: false,
  snapped: true
});
assert.deepEqual(clampInspectRotation(limits, { pitch: 60, yaw: 120 }), {
  pitch: 45,
  yaw: 90,
  clamped: true,
  snapped: false
});
assert.deepEqual(clampInspectRotation(limits, { pitch: -50, yaw: -95 }), {
  pitch: -30,
  yaw: -90,
  clamped: true,
  snapped: false
});
const noSnap = { ...limits, snapDegrees: 0 };
assert.deepEqual(clampInspectRotation(noSnap, { pitch: 10, yaw: 20 }), {
  pitch: 10,
  yaw: 20,
  clamped: false,
  snapped: false
});
const tightSnap = { minPitch: 0, maxPitch: 10, minYaw: 0, maxYaw: 10, snapDegrees: 6 };
assert.deepEqual(clampInspectRotation(tightSnap, { pitch: 9, yaw: 9 }), {
  pitch: 10,
  yaw: 10,
  clamped: false,
  snapped: true
});
assert.throws(() => clampInspectRotation(null, { pitch: 0, yaw: 0 }), TypeError);
assert.throws(() => clampInspectRotation(limits, { pitch: NaN, yaw: 0 }), TypeError);
assert.throws(() => clampInspectRotation({ ...limits, snapDegrees: 91 }, { pitch: 0, yaw: 0 }), RangeError);
assert.throws(() => clampInspectRotation({ ...limits, minYaw: 100 }, { pitch: 0, yaw: 0 }), RangeError);

// ---- Inspection resolution ----
const lamp = propDocument.props[0];
const inRange = resolvePropInspection(lamp, { x: 1.5, y: 1, z: 0 });
assert.equal(inRange.ok, true);
assert.equal(inRange.code, "in-range");
assert.equal(inRange.inRange, true);
assert.equal(inRange.propId, "brass-lamp");
assert.equal(inRange.worldId, world);
assert.equal(inRange.distanceMeters, 1.5);
assert.equal(inRange.maxDistanceMeters, 2.5);
assert.deepEqual(inRange.rotationLimits, lamp.inspect.rotation);
assert.deepEqual(inRange.returnAnchor, { position: { x: 0, y: 1, z: 0 }, rotationY: 0 });
assert.deepEqual(inRange.accessibility, lamp.accessibility);

const atBoundary = resolvePropInspection(lamp, { x: 2.5, y: 1, z: 0 });
assert.equal(atBoundary.code, "in-range");
assert.equal(atBoundary.distanceMeters, 2.5);

const outOfRange = resolvePropInspection(lamp, { x: 2.51, y: 1, z: 0 });
assert.equal(outOfRange.ok, true);
assert.equal(outOfRange.code, "out-of-range");
assert.equal(outOfRange.inRange, false);

const diagonal = resolvePropInspection(lamp, { x: 1, y: 2, z: 1 });
assert.equal(diagonal.distanceMeters, 1.73);

assert.equal(resolvePropInspection({}, { x: 0, y: 0, z: 0 }).code, "invalid-prop");
for (const badPosition of [null, { x: 0, y: 0 }, { x: NaN, y: 0, z: 0 }, { x: 0, y: 0, z: 0, extra: 1 }]) {
  assert.equal(resolvePropInspection(lamp, badPosition).code, "invalid-position");
}

// Results and inputs stay detached and unmodified.
inRange.rotationLimits.minPitch = 99;
inRange.returnAnchor.position.x = 99;
inRange.accessibility.label = "mutated";
assert.deepEqual(clone(lamp), propDocument.props[0]);
assert.deepEqual(resolvePropInspection(lamp, { x: 1.5, y: 1, z: 0 }).rotationLimits, lamp.inspect.rotation);
assert.deepEqual(resolvePropInspection(lamp, { x: 1.5, y: 1, z: 0 }).returnAnchor.position, { x: 0, y: 1, z: 0 });

// ---- Descriptions ----
assert.ok(describePropInspection(inRange).includes("Brass Lamp"));
assert.ok(describePropInspection(inRange).includes("snap 15"));
assert.ok(describePropInspection(outOfRange).includes("out of range"));
assert.ok(describePropInspection({}).includes("unavailable"));

console.log(
  "Prop inspector tests OK: prop/shelf schema and cross-references, rotation clamping and snapping, inspection range, return anchors, accessibility text, and immutability."
);
