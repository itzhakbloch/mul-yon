import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ALLEY_MOUTH_X,
  ALLEY_PROP_X,
  ALLEY_SIDEWALK_EDGE,
  getAlleyDressingElements,
  getAlleyGaps
} from "../public/worlds/packages/brooklyn-1984/src/data/alley-dressing.js";

const worlds = [
  ["atlantic-ave", "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"],
  ["greenpoint", "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"]
].map(([id, path]) => ({ id, data: JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) }));

const INTERIOR_TYPES = new Set(["crate", "crate-lid", "dumpster", "dumpster-lid", "trash-can"]);
const ELEMENT_KEYS = new Set(["gapId", "type", "position", "size", "color"]);

function elementBox(element) {
  const [x, y, z] = element.position;
  const [width, height, depth] = element.size;
  return { minX: x - width / 2, maxX: x + width / 2, minY: y, maxY: y + height, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

function nearestAbsX(box) {
  return Math.min(Math.abs(box.minX), Math.abs(box.maxX));
}

function boxesIntersect(first, second) {
  return first.maxX > second.minX && first.minX < second.maxX &&
    first.maxZ > second.minZ && first.minZ < second.maxZ;
}

test("both Brooklyn worlds expose a 2m alley between every adjacent building", () => {
  for (const { id, data } of worlds) {
    const gaps = getAlleyGaps(data.buildings);
    assert.equal(gaps.ok, true);
    const perSide = side => data.buildings.filter(building => building.side === side).length - 1;
    assert.equal(gaps.gaps.length, perSide("left") + perSide("right"), `${id}: one gap between each adjacent pair`);
    assert.equal(new Set(gaps.gaps.map(gap => gap.id)).size, gaps.gaps.length, `${id}: gap ids must be unique`);
    assert.equal(gaps.gaps.filter(gap => gap.side === "left").length, perSide("left"));
    assert.equal(gaps.gaps.filter(gap => gap.side === "right").length, perSide("right"));
    for (const gap of gaps.gaps) {
      assert.ok(Math.abs(gap.width - 2) < 1e-9, `${id}: ${gap.id} is ${gap.width}m wide`);
      assert.equal(gap.xSign, gap.side === "left" ? -1 : 1);
      assert.ok(gap.zMin < gap.centerZ && gap.centerZ < gap.zMax);
    }
  }
});

test("alley dressing is deterministic for the same buildings", () => {
  for (const { data } of worlds) {
    const first = getAlleyDressingElements(data.buildings, { homes: data.homes });
    const second = getAlleyDressingElements(data.buildings, { homes: data.homes });
    assert.equal(first.ok, true);
    assert.deepEqual(second.elements, first.elements);
    assert.deepEqual(second.gaps, first.gaps);
    assert.ok(first.elements.length > 100, "every gap should receive a full dressing set");
  }
});

test("every dressed element stays inside its own alley gap", () => {
  for (const { id, data } of worlds) {
    const result = getAlleyDressingElements(data.buildings, { homes: data.homes });
    const gaps = new Map(result.gaps.map(gap => [gap.id, gap]));
    for (const element of result.elements) {
      const gap = gaps.get(element.gapId);
      assert.ok(gap, `${id}: ${element.type} references an unknown gap ${element.gapId}`);
      const box = elementBox(element);
      assert.ok(box.minZ >= gap.zMin - 0.01 && box.maxZ <= gap.zMax + 0.01,
        `${id}: ${element.type} spills out of ${gap.id}`);
      assert.ok(Math.min(Math.abs(box.minX), Math.abs(box.maxX)) >= 0 && Math.max(Math.abs(box.minX), Math.abs(box.maxX)) <= 12.5,
        `${id}: ${element.type} leaves the building depth`);
      assert.ok(box.minY >= 0, `${id}: ${element.type} sinks below the ground`);
    }
  }
});

test("fence line sits proud of the sidewalk and interior props stay behind 7.1", () => {
  for (const { id, data } of worlds) {
    const result = getAlleyDressingElements(data.buildings, { homes: data.homes });
    for (const element of result.elements) {
      const nearest = nearestAbsX(elementBox(element));
      assert.ok(nearest >= ALLEY_SIDEWALK_EDGE + 0.1, `${id}: ${element.type} reaches the sidewalk at ${nearest}`);
      if (INTERIOR_TYPES.has(element.type)) {
        assert.ok(nearest >= ALLEY_PROP_X, `${id}: ${element.type} is not tucked behind ${ALLEY_PROP_X}`);
      }
      if (["fence-post", "fence-rail", "gate"].includes(element.type)) {
        assert.ok(Math.abs(element.position[0]) === ALLEY_MOUTH_X, `${id}: ${element.type} left the fence line`);
      }
    }
  }
});

test("alley dressing keeps clear of home doorways", () => {
  for (const { id, data } of worlds) {
    const result = getAlleyDressingElements(data.buildings, { homes: data.homes });
    for (const element of result.elements) {
      const box = elementBox(element);
      for (const home of data.homes) {
        const doorway = {
          minX: home.entryPlaneX - 1,
          maxX: home.entryPlaneX + 1,
          minZ: home.doorCenterZ - home.doorwayWidth / 2 - 0.34,
          maxZ: home.doorCenterZ + home.doorwayWidth / 2 + 0.34
        };
        assert.ok(!boxesIntersect(box, doorway), `${id}: ${element.type} blocks doorway ${home.id}`);
      }
    }
  }
});

test("dressing that would enter a doorway is dropped", () => {
  const data = worlds[0].data;
  const gaps = getAlleyGaps(data.buildings).gaps;
  const target = gaps[0];
  const plantedHome = {
    id: "planted-door",
    buildingId: "corner-theater",
    entryPlaneX: target.xSign * 6.5,
    doorCenterZ: target.centerZ,
    doorwayWidth: 1.45
  };
  const result = getAlleyDressingElements(data.buildings, { homes: [plantedHome] });
  assert.equal(result.ok, true);
  const doorway = {
    minX: plantedHome.entryPlaneX - 1,
    maxX: plantedHome.entryPlaneX + 1,
    minZ: plantedHome.doorCenterZ - plantedHome.doorwayWidth / 2 - 0.34,
    maxZ: plantedHome.doorCenterZ + plantedHome.doorwayWidth / 2 + 0.34
  };
  const inGap = result.elements.filter(element => element.gapId === target.id);
  for (const element of inGap) {
    assert.ok(!boxesIntersect(elementBox(element), doorway), `doorway dressing ${element.type} was not dropped`);
  }
  assert.equal(inGap.filter(element => ["fence-post", "fence-rail", "gate"].includes(element.type)).length, 0);
  assert.ok(result.elements.some(element => element.gapId !== target.id));
  const withoutHome = getAlleyDressingElements(data.buildings, { homes: data.homes });
  assert.ok(withoutHome.elements.some(element => element.gapId === target.id && element.type === "gate"));
});

test("malformed buildings and homes are rejected with exact errors", () => {
  const notArray = getAlleyGaps(null);
  assert.equal(notArray.ok, false);
  assert.deepEqual(notArray.gaps, []);
  assert.match(notArray.errors[0], /buildings: expected an array/);

  const badSide = getAlleyGaps([{ id: "x", side: "middle", position: [0, 0], size: [6, 10, 10] }]);
  assert.equal(badSide.ok, false);
  assert.ok(badSide.errors.some(error => error.includes("buildings[0].side")));

  const badSize = getAlleyGaps([{ id: "x", side: "left", position: [0, 0], size: [6, 10, 0] }]);
  assert.equal(badSize.ok, false);
  assert.ok(badSize.errors.some(error => error.includes("buildings[0].size")));

  const badHomes = getAlleyDressingElements(worlds[0].data.buildings, { homes: [{ id: "x" }] });
  assert.equal(badHomes.ok, false);
  assert.ok(badHomes.errors.some(error => error.includes("homes[0]")));
});

test("gap detection ignores buildings that are too far apart", () => {
  const gaps = getAlleyGaps([
    { id: "a", side: "left", position: [-9.5, 0], size: [6, 12, 10] },
    { id: "b", side: "left", position: [-9.5, 20], size: [6, 12, 10] },
    { id: "c", side: "right", position: [9.5, 0], size: [6, 12, 10] },
    { id: "d", side: "right", position: [9.5, 12], size: [6, 12, 10] }
  ]);
  assert.equal(gaps.ok, true);
  assert.equal(gaps.gaps.length, 1);
  assert.equal(gaps.gaps[0].side, "right");
  assert.equal(gaps.gaps[0].width, 2);
});

test("dressing elements are plain layout data with no colliders", () => {
  for (const { data } of worlds) {
    const result = getAlleyDressingElements(data.buildings, { homes: data.homes });
    assert.deepEqual(Object.keys(result).sort(), ["elements", "errors", "gaps", "ok"]);
    for (const element of result.elements) {
      for (const key of Object.keys(element)) {
        assert.ok(ELEMENT_KEYS.has(key), `${element.type} carries unexpected key ${key}`);
      }
      assert.ok(element.size.every(value => value > 0));
      assert.equal(element.color.length, 3);
    }
  }
});
