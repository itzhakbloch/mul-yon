import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildPatrolObstacles, clockHourFromPhase, createPatrolStates, stepPatrolStates } from "../public/src/patrol.js";
import { getStorefrontDoorZ } from "../public/src/world-renderer.js";

const SIDEWALK_TOP = 0.181;
const PLAYER_RADIUS = 0.34;
const PERSON_RADIUS = 0.2;
const MIN_CLEARANCE = 0.15;
const FURNITURE_HALF = {
  lamp: [0.12, 0.12],
  tree: [0.18, 0.18],
  hydrant: [0.21, 0.21],
  mailbox: [0.21, 0.21],
  trash: [0.24, 0.24],
  bench: [0.3, 0.74],
  newsstand: [0.36, 0.36]
};

const worlds = [
  ["atlantic-ave", "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"],
  ["greenpoint", "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"]
].map(([id, path]) => ({ id, data: JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) }));

function furnitureBoxes(data) {
  const boxes = [];
  for (const item of data.streetFurniture || []) {
    const half = FURNITURE_HALF[item.type];
    if (!half) continue;
    const [x, , z] = item.position;
    boxes.push({ kind: item.type, x, z, hx: half[0], hz: half[1] });
  }
  for (const prop of data.inspectableProps?.props || []) {
    const bounds = prop.inspect.bounds;
    boxes.push({
      kind: `inspectable:${prop.propId}`,
      x: prop.home.position.x,
      z: prop.home.position.z,
      hx: bounds.width / 2,
      hz: bounds.depth / 2
    });
  }
  return boxes;
}

test("static people keep clear of street furniture and inspectable props", () => {
  for (const { id, data } of worlds) {
    const boxes = furnitureBoxes(data);
    for (const person of (data.people || []).filter(entry => !entry.patrol)) {
      const [x, , z] = person.position;
      for (const box of boxes) {
        const gapX = Math.max(0, Math.abs(x - box.x) - (PERSON_RADIUS + box.hx));
        const gapZ = Math.max(0, Math.abs(z - box.z) - (PERSON_RADIUS + box.hz));
        assert.ok(
          Math.hypot(gapX, gapZ) >= MIN_CLEARANCE,
          `${id}: person at (${x}, ${z}) is too close to ${box.kind} at (${box.x}, ${box.z})`
        );
      }
    }
  }
});

test("street furniture, cars, and inspectables keep home doorways clear", () => {
  for (const { id, data } of worlds) {
    const boxes = [
      ...furnitureBoxes(data).map(box => ({
        kind: box.kind,
        minX: box.x - box.hx,
        maxX: box.x + box.hx,
        minZ: box.z - box.hz,
        maxZ: box.z + box.hz
      })),
      ...(data.cars || []).map(car => ({
        kind: "car",
        minX: car.position[0] - 1.15,
        maxX: car.position[0] + 1.15,
        minZ: car.position[2] - 2.2,
        maxZ: car.position[2] + 2.2
      }))
    ];
    for (const home of data.homes || []) {
      const zMin = home.doorCenterZ - (home.doorwayWidth || 1.45) / 2 - PLAYER_RADIUS;
      const zMax = home.doorCenterZ + (home.doorwayWidth || 1.45) / 2 + PLAYER_RADIUS;
      const xMin = home.entryPlaneX - 1;
      const xMax = home.entryPlaneX + 1;
      for (const box of boxes) {
        const blocked = box.maxX > xMin && box.minX < xMax && box.maxZ > zMin && box.minZ < zMax;
        assert.ok(!blocked, `${id}: ${box.kind} blocks doorway ${home.id} at z=${home.doorCenterZ}`);
      }
    }
  }
});

test("inspectable props rest on the sidewalk surface", () => {
  for (const { id, data } of worlds) {
    const props = data.inspectableProps?.props || [];
    for (const shelf of data.inspectableProps?.shelves || []) {
      for (const slot of shelf.slots) {
        assert.equal(slot.position.y, SIDEWALK_TOP, `${id}: shelf slot ${slot.slotId} must sit on the sidewalk`);
        const prop = props.find(candidate => candidate.propId === slot.propId);
        assert.ok(prop, `${id}: shelf slot ${slot.slotId} references a missing prop`);
        assert.deepEqual(
          { x: slot.position.x, y: slot.position.y, z: slot.position.z },
          prop.home.position,
          `${id}: shelf slot and prop home must agree`
        );
      }
    }
    for (const prop of props) {
      assert.ok(prop.home.position.y >= SIDEWALK_TOP, `${id}: ${prop.propId} sinks below the sidewalk`);
    }
  }
});

test("zones stay inside movement bounds and do not overlap", () => {
  for (const { id, data } of worlds) {
    const bounds = data.movementBounds;
    const zones = data.zones?.zones || [];
    assert.ok(zones.length > 0, `${id}: expected declared zones`);
    for (const zone of zones) {
      const zoneBounds = zone.bounds;
      assert.ok(
        zoneBounds.minX >= bounds.minX &&
          zoneBounds.maxX <= bounds.maxX &&
          zoneBounds.minZ >= bounds.minZ &&
          zoneBounds.maxZ <= bounds.maxZ,
        `${id}: zone ${zone.zoneId} falls outside movementBounds`
      );
    }
    for (let first = 0; first < zones.length; first += 1) {
      for (let second = first + 1; second < zones.length; second += 1) {
        const a = zones[first].bounds;
        const b = zones[second].bounds;
        const overlaps = a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
        assert.ok(!overlaps, `${id}: zones ${zones[first].zoneId} and ${zones[second].zoneId} overlap`);
      }
    }
    for (const home of data.homes || []) {
      for (const zone of zones.filter(entry => entry.type === "combat")) {
        const inside =
          home.entryPlaneX >= zone.bounds.minX &&
          home.entryPlaneX <= zone.bounds.maxX &&
          home.doorCenterZ >= zone.bounds.minZ &&
          home.doorCenterZ <= zone.bounds.maxZ;
        assert.ok(!inside, `${id}: home ${home.id} sits inside combat zone ${zone.zoneId}`);
      }
    }
  }
});

test("newsstand stays clear and matches the newspaper position", () => {
  for (const { id, data } of worlds) {
    const stand = (data.streetFurniture || []).find(item => item.type === "newsstand");
    if (!stand) continue;
    assert.deepEqual(data.newspaper.position, stand.position, `${id}: newspaper must track the newsstand`);
    const half = FURNITURE_HALF.newsstand;
    for (const car of data.cars || []) {
      const gapX = Math.max(0, Math.abs(car.position[0] - stand.position[0]) - (1.15 + half[0]));
      const gapZ = Math.max(0, Math.abs(car.position[2] - stand.position[2]) - (2.2 + half[1]));
      assert.ok(Math.hypot(gapX, gapZ) >= MIN_CLEARANCE, `${id}: newsstand clips a car`);
    }
    for (const person of (data.people || []).filter(entry => !entry.patrol)) {
      const gapX = Math.max(0, Math.abs(person.position[0] - stand.position[0]) - (PERSON_RADIUS + half[0]));
      const gapZ = Math.max(0, Math.abs(person.position[2] - stand.position[2]) - (PERSON_RADIUS + half[1]));
      assert.ok(Math.hypot(gapX, gapZ) >= MIN_CLEARANCE, `${id}: newsstand clips a pedestrian`);
    }
  }
});

test("day/night start phase begins outside patrol rest windows", () => {
  for (const { id, data } of worlds) {
    const hour = clockHourFromPhase(data.dayNight.startPhase);
    for (const person of (data.people || []).filter(entry => entry.patrol)) {
      const rest = person.patrol.schedule?.rest;
      if (!rest) continue;
      assert.ok(
        !(hour >= rest[0] && hour < rest[1]),
        `${id}: ${person.id} starts inside its rest window at hour ${hour}`
      );
    }
  }
});

test("patrol routes steer around furniture, props, and citizens", () => {
  for (const { id, data } of worlds) {
    const obstacles = buildPatrolObstacles(data);
    const states = createPatrolStates((data.people || []).filter(person => person.patrol), data);
    const initialZ = states.map(person => person.currentZ);
    const maxTravel = states.map(() => 0);
    for (let step = 0; step < 1600; step += 1) {
      stepPatrolStates(states, obstacles, null, 0.05, 18);
      states.forEach((person, index) => {
        maxTravel[index] = Math.max(maxTravel[index], Math.abs(person.currentZ - initialZ[index]));
        for (const box of obstacles.props) {
          const closestX = Math.max(box.minX, Math.min(person.currentX, box.maxX));
          const closestZ = Math.max(box.minZ, Math.min(person.currentZ, box.maxZ));
          const distance = Math.hypot(person.currentX - closestX, person.currentZ - closestZ);
          assert.ok(
            distance >= person.radius - 0.02,
            `${id}: ${person.id} clipped ${box.kind} at step ${step} (${person.currentX.toFixed(2)}, ${person.currentZ.toFixed(2)})`
          );
        }
      });
    }
    states.forEach((person, index) => {
      assert.ok(maxTravel[index] > 1, `${id}: ${person.id} got stuck after the obstacle pass`);
    });
  }
});

test("storefront visuals align with active doorways", () => {
  for (const { id, data } of worlds) {
    for (const building of data.buildings || []) {
      const doorZ = getStorefrontDoorZ(building, data.homes || []);
      const home = (data.homes || []).find(candidate => candidate.buildingId === building.id);
      if (home) assert.equal(doorZ, home.doorCenterZ, `${id}: ${building.id} door drifted from its home`);
      else assert.equal(doorZ, building.position[1], `${id}: ${building.id} door must center without a home`);
      assert.ok(
        doorZ >= building.position[1] - building.size[2] / 2 && doorZ <= building.position[1] + building.size[2] / 2,
        `${id}: ${building.id} door sits outside the building footprint`
      );
    }
  }
});
