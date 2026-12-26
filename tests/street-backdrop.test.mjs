import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  BACKDROP_ELEMENT_TYPES,
  BACKDROP_PRESETS,
  MAX_BACKDROP_ELEMENTS,
  getStreetBackdropElements,
  validateBackdropPreset
} from "../public/worlds/packages/brooklyn-1984/src/data/street-backdrop.js";

const worlds = [
  ["atlantic-ave", "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"],
  ["greenpoint", "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"]
].map(([id, path]) => ({ id, data: JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) }));

const ELEMENT_TYPE_SET = new Set(BACKDROP_ELEMENT_TYPES);
const ELEMENT_KEYS = new Set(["type", "position", "size", "color", "capColor"]);

function layoutFor(data) {
  return {
    movementBounds: data.movementBounds,
    floorSize: data.floor.size,
    street: data.street,
    spawn: data.spawn.position
  };
}

function backdropFor(data) {
  const result = getStreetBackdropElements(data.backdrop, layoutFor(data));
  assert.equal(result.ok, true, `${data.id}: ${result.errors.join("; ")}`);
  return result;
}

function elementBox(element) {
  const [x, , z] = element.position;
  const [width, , depth] = element.size;
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

// Mirrors the main fragment shader's warm-surface term: cool backdrop colors
// must never trip it, or whole distant buildings would glow at night.
function warmSurface([r, g, b]) {
  const smoothstep = (edge0, edge1, value) => {
    const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };
  return smoothstep(0.58, 0.92, r / 255) * smoothstep(0.38, 0.78, g / 255) *
    (1 - smoothstep(0.62, 0.92, b / 255));
}

test("both Brooklyn worlds declare a valid, distinct backdrop preset", () => {
  const ids = new Set();
  for (const { id, data } of worlds) {
    assert.equal(typeof data.backdrop, "string", `${id}: world must declare a backdrop preset id`);
    const preset = BACKDROP_PRESETS[data.backdrop];
    assert.ok(preset, `${id}: unknown backdrop preset ${data.backdrop}`);
    const validation = validateBackdropPreset(preset);
    assert.equal(validation.ok, true, `${id}: ${validation.errors.join("; ")}`);
    ids.add(data.backdrop);
  }
  assert.equal(ids.size, worlds.length, "Brooklyn worlds must use distinct backdrop presets");
  assert.deepEqual([...ids].sort(), ["bridge-el", "waterfront-pier"]);
});

test("backdrop layout is deterministic for the same preset and layout", () => {
  for (const { data } of worlds) {
    const first = backdropFor(data);
    const second = backdropFor(data);
    assert.deepEqual(second.elements, first.elements);
    assert.ok(first.elements.length > 40, "a street-end backdrop should carry a full skyline");
    assert.ok(first.elements.length <= MAX_BACKDROP_ELEMENTS);
  }
});

test("backdrop silhouettes stay outside movementBounds and inside the floor quad", () => {
  for (const { id, data } of worlds) {
    const preset = BACKDROP_PRESETS[data.backdrop];
    const { elements } = backdropFor(data);
    const bounds = data.movementBounds;
    for (const element of elements) {
      const box = elementBox(element);
      const outside =
        box.maxX <= bounds.minX - preset.clearance ||
        box.minX >= bounds.maxX + preset.clearance ||
        box.maxZ <= bounds.minZ - preset.clearance ||
        box.minZ >= bounds.maxZ + preset.clearance;
      assert.ok(outside, `${id}: ${element.type} at (${element.position}) overlaps movementBounds`);
      const limit = data.floor.size - preset.floorMargin;
      assert.ok(
        box.minX >= -limit && box.maxX <= limit && box.minZ >= -limit && box.maxZ <= limit,
        `${id}: ${element.type} at (${element.position}) leaves the floor quad`
      );
    }
  }
});

test("backdrop silhouettes stay within the fog fade-out of spawn", () => {
  for (const { id, data } of worlds) {
    const preset = BACKDROP_PRESETS[data.backdrop];
    const { elements } = backdropFor(data);
    const [spawnX, , spawnZ] = data.spawn.position;
    for (const element of elements) {
      const box = elementBox(element);
      const dx = Math.max(box.minX - spawnX, 0, spawnX - box.maxX);
      const dz = Math.max(box.minZ - spawnZ, 0, spawnZ - box.maxZ);
      assert.ok(
        Math.hypot(dx, dz) <= preset.maxFogDistance,
        `${id}: ${element.type} at (${element.position}) is lost past the fog fade-out`
      );
    }
  }
});

test("backdrop elements are grounded, bounded, and never colliders", () => {
  for (const { id, data } of worlds) {
    const result = backdropFor(data);
    assert.deepEqual(Object.keys(result).sort(), ["elements", "errors", "ok"]);
    assert.equal(result.errors.length, 0);
    let grounded = 0;
    for (const element of result.elements) {
      assert.ok(ELEMENT_TYPE_SET.has(element.type), `${id}: unknown element type ${element.type}`);
      for (const key of Object.keys(element)) {
        assert.ok(ELEMENT_KEYS.has(key), `${id}: ${element.type} carries unexpected key ${key}`);
      }
      assert.ok(element.position[1] >= 0, `${id}: ${element.type} sinks below the ground plane`);
      if (element.position[1] === 0) grounded += 1;
      assert.ok(element.size.every(value => value > 0), `${id}: ${element.type} has a degenerate size`);
    }
    assert.ok(grounded > 20, `${id}: most silhouettes must sit directly on y = 0`);
  }
});

test("backdrop colors stay cool so the night glow cannot catch them", () => {
  for (const { id, data } of worlds) {
    for (const element of backdropFor(data).elements) {
      assert.equal(warmSurface(element.color), 0, `${id}: ${element.type} color ${element.color} is warm`);
      if (element.capColor) {
        assert.equal(warmSurface(element.capColor), 0, `${id}: ${element.type} cap color is warm`);
      }
    }
  }
});

test("bridge-el and waterfront-pier produce distinct period silhouettes", () => {
  const typesOf = id => new Set(
    backdropFor(worlds.find(world => world.id === id).data).elements.map(element => element.type)
  );
  const atlantic = typesOf("atlantic-ave");
  const greenpoint = typesOf("greenpoint");
  assert.ok(atlantic.has("truss-beam") && atlantic.has("truss-post"), "bridge-el must raise an elevated rail truss");
  assert.ok(!atlantic.has("water"), "bridge-el is inland and has no harbor water");
  assert.ok(greenpoint.has("water") && greenpoint.has("pier-deck"), "waterfront-pier must end at a pier edge");
  assert.ok(greenpoint.has("railing") && greenpoint.has("pier-post"), "waterfront-pier needs a railed pier edge");
  assert.ok(!greenpoint.has("truss-post"), "waterfront-pier must not reuse the elevated-rail silhouette");
  assert.ok(
    greenpoint.has("marker-lamp") && greenpoint.has("window-speck") && greenpoint.has("horizon-glow"),
    "waterfront-pier needs its night markers"
  );
  assert.ok(!atlantic.has("marker-lamp"), "bridge-el is inland and has no waterfront markers");
  for (const types of [atlantic, greenpoint]) {
    assert.ok(types.has("block") && types.has("roof") && types.has("water-tower"));
  }
});

test("unknown presets and malformed layouts are rejected with exact errors", () => {
  const world = worlds[0].data;
  const unknown = getStreetBackdropElements("harbor-fog", layoutFor(world));
  assert.equal(unknown.ok, false);
  assert.deepEqual(unknown.elements, []);
  assert.match(unknown.errors[0], /unknown backdrop preset "harbor-fog"/);

  const missingBounds = getStreetBackdropElements("bridge-el", { floorSize: 80 });
  assert.equal(missingBounds.ok, false);
  assert.ok(missingBounds.errors.some(error => error.startsWith("layout.movementBounds")));

  const inverted = getStreetBackdropElements("bridge-el", {
    movementBounds: { minX: 12, maxX: -12, minZ: -44, maxZ: 26 },
    floorSize: 80
  });
  assert.equal(inverted.ok, false);
  assert.ok(inverted.errors.some(error => error.includes("movementBounds.maxX")));

  const tooSmall = getStreetBackdropElements("bridge-el", {
    movementBounds: { minX: -12, maxX: 12, minZ: -44, maxZ: 26 },
    floorSize: 20
  });
  assert.equal(tooSmall.ok, false);
  assert.ok(tooSmall.errors.some(error => error.includes("falls outside the floor quad")));

  const badSpawn = getStreetBackdropElements("bridge-el", {
    movementBounds: { minX: -12, maxX: 12, minZ: -44, maxZ: 26 },
    floorSize: 80,
    spawn: [0, 1.65]
  });
  assert.equal(badSpawn.ok, false);
  assert.ok(badSpawn.errors.some(error => error.startsWith("layout.spawn")));
});

test("validateBackdropPreset rejects malformed presets without mutating the input", () => {
  const source = JSON.parse(JSON.stringify(BACKDROP_PRESETS["bridge-el"]));
  const snapshot = JSON.parse(JSON.stringify(source));
  const valid = validateBackdropPreset(source);
  assert.equal(valid.ok, true);
  assert.deepEqual(source, snapshot, "validation must not mutate the input preset");
  assert.notEqual(valid.preset, source, "validation must return a detached copy");

  const cases = [
    [{ ...source, kind: "space-elevator" }, "preset.kind"],
    [{ ...source, id: "Bridge EL" }, "preset.id"],
    [{ ...source, label: "" }, "preset.label"],
    [{ ...source, seed: -1 }, "preset.seed"],
    [{ ...source, clearance: 40 }, "preset.clearance"],
    [{ ...source, maxFogDistance: 500 }, "preset.maxFogDistance"],
    [{ ...source, minBlockHeight: 30, maxBlockHeight: 10 }, "preset.maxBlockHeight"],
    [{ ...source, palette: [[300, 0, 0]] }, "preset.palette[0]"],
    [{ ...source, roofColor: [1, 2] }, "preset.roofColor"],
    [{ ...source, mystery: true }, "preset.mystery: unknown field"]
  ];
  for (const [candidate, expected] of cases) {
    const result = validateBackdropPreset(candidate);
    assert.equal(result.ok, false, `expected rejection for ${expected}`);
    assert.ok(result.errors.some(error => error.includes(expected)), `missing ${expected} in ${result.errors.join("; ")}`);
    assert.equal(result.preset, null);
  }
  assert.equal(validateBackdropPreset(null).ok, false);
});
