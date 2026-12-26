import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildPatrolObstacles, clockHourFromPhase, createPatrolStates, stepPatrolStates } from "../public/worlds/packages/brooklyn-1984/src/data/patrol.js";
import {
  ASPHALT_TOP,
  DRAIN_GRATE_TOP,
  MANHOLE_TOP,
  SIDEWALK_TOP,
  clampLabelScreenX,
  getPersonAnatomy,
  getPersonCigarettePose,
  getPersonCigaretteTip,
  getStaticGroundY,
  getStreetSurfaceHeight,
  getStorefrontDisplayPanels,
  getStorefrontDoorZ
} from "../public/worlds/packages/brooklyn-1984/src/data/street-geometry.js";
import { stepInspectRotation } from "../public/src/inspect-rotation.js";
import {
  ALLEY_MOUTH_X,
  ALLEY_PROP_X,
  ALLEY_SIDEWALK_EDGE,
  getAlleyDressingElements
} from "../public/worlds/packages/brooklyn-1984/src/data/alley-dressing.js";
import { getZoneBoundaryElements } from "../public/src/core/worlds/zone-visuals.js";

const PROP_REST_Y = 0.181;
const PLAYER_RADIUS = 0.34;
const PERSON_RADIUS = 0.2;
const MIN_CLEARANCE = 0.15;
const FURNITURE_HALF = {
  lamp: [0.12, 0.12],
  tree: [0.18, 0.18],
  hydrant: [0.21, 0.21],
  mailbox: [0.21, 0.21],
  trash: [0.32, 0.32],
  bench: [0.34, 0.92],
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
    // Benches must also clear visual (non-home) storefront doors, and every
    // bench/trash must stay inside the sidewalk envelope [5.5, 6.5].
    for (const item of data.streetFurniture || []) {
      if (item.type !== "bench" && item.type !== "trash") continue;
      const half = FURNITURE_HALF[item.type];
      const [x, , z] = item.position;
      const absInner = Math.abs(x) - half[0];
      const absOuter = Math.abs(x) + half[0];
      assert.ok(absInner >= 5.5, `${id}: ${item.type} at (${x}, ${z}) overhangs curb (inner ${absInner.toFixed(2)})`);
      assert.ok(absOuter <= 6.5, `${id}: ${item.type} at (${x}, ${z}) clips wall (outer ${absOuter.toFixed(2)})`);
      if (item.type === "bench") {
        for (const building of data.buildings || []) {
          if (building.type === "brownstone") continue;
          const sameSide = (building.side === "left") === (x < 0);
          if (!sameSide) continue;
          const doorZ = getStorefrontDoorZ(building, data.homes || []);
          const bMinZ = z - half[1];
          const bMaxZ = z + half[1];
          assert.ok(
            bMaxZ <= doorZ - 0.65 || bMinZ >= doorZ + 0.65,
            `${id}: bench ${item.id} at z=${z} overlaps doorway of ${building.id} at z=${doorZ}`
          );
        }
      }
    }
  }
});

test("inspectable props rest on the sidewalk surface", () => {
  for (const { id, data } of worlds) {
    const props = data.inspectableProps?.props || [];
    for (const shelf of data.inspectableProps?.shelves || []) {
      for (const slot of shelf.slots) {
        assert.equal(slot.position.y, PROP_REST_Y, `${id}: shelf slot ${slot.slotId} must sit on the sidewalk`);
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
      assert.ok(prop.home.position.y >= PROP_REST_Y, `${id}: ${prop.propId} sinks below the sidewalk`);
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

test("storefront display panels stay clear of doorways and inside the facade", () => {
  for (const { id, data } of worlds) {
    for (const building of data.buildings || []) {
      if (building.type === "brownstone") continue;
      const panels = getStorefrontDisplayPanels(building, data.homes || []);
      assert.ok(panels.length >= 1, `${id}: ${building.id} lost every display panel`);
      const doorZ = getStorefrontDoorZ(building, data.homes || []);
      const home = (data.homes || []).find(candidate => candidate.buildingId === building.id);
      const clearance = Math.max(1.05, home?.doorwayWidth ?? 0) / 2 + .15;
      const minZ = building.position[1] - building.size[2] / 2;
      const maxZ = building.position[1] + building.size[2] / 2;
      for (const panel of panels) {
        assert.ok(panel.centerZ - panel.span / 2 >= minZ, `${id}: ${building.id} panel leaves the facade`);
        assert.ok(panel.centerZ + panel.span / 2 <= maxZ, `${id}: ${building.id} panel leaves the facade`);
        assert.ok(
          panel.centerZ + panel.span / 2 <= doorZ - clearance || panel.centerZ - panel.span / 2 >= doorZ + clearance,
          `${id}: ${building.id} panel overlaps its doorway`
        );
      }
    }
  }
});

test("inspect rotation keeps an un-snapped accumulator before snapping", () => {
  const limits = { minPitch: -20, maxPitch: 20, minYaw: -50, maxYaw: 50, snapDegrees: 10 };
  let state = { pitch: 0, yaw: 0 };
  const displayedYaw = [];
  for (let step = 0; step < 10; step += 1) {
    const next = stepInspectRotation(state, limits, 0, 1);
    state = { pitch: next.rawPitch, yaw: next.rawYaw };
    displayedYaw.push(next.yaw);
  }
  assert.deepEqual(displayedYaw.slice(0, 4), [0, 0, 0, 0], "small drags must not jump the snap step");
  assert.equal(displayedYaw[4], 10, "the display must advance once the accumulator reaches half a snap step");
  assert.equal(displayedYaw[9], 10);
  assert.equal(state.yaw, 10, "ten 1-degree deltas must accumulate to 10 degrees");

  const clamped = stepInspectRotation({ pitch: 0, yaw: 0 }, limits, 500, 500);
  assert.equal(clamped.rawPitch, limits.maxPitch);
  assert.equal(clamped.rawYaw, limits.maxYaw);
  assert.equal(clamped.pitch, limits.maxPitch);
  assert.equal(clamped.yaw, limits.maxYaw);

  const reversed = stepInspectRotation({ pitch: clamped.rawPitch, yaw: clamped.rawYaw }, limits, 0, -1);
  assert.equal(reversed.rawYaw, limits.maxYaw - 1, "overshoot must not leave dead travel behind the limit");
});

test("smoker cigarette tip follows the raised hand and the smoke emitters", () => {
  for (const { id, data } of worlds) {
    const smokers = (data.people || []).filter(person => person.smoker && !person.patrol);
    const emitters = data.smokeEmitters || [];
    assert.ok(smokers.length > 0, `${id}: expected at least one smoker`);
    assert.equal(emitters.length, smokers.length, `${id}: every smoke emitter must belong to a smoker`);
    smokers.forEach((person, index) => {
      const pose = getPersonCigarettePose(person);
      const tip = getPersonCigaretteTip(person);
      assert.deepEqual(tip, pose.tip, `${id}: tip helper must match the shared pose`);
      assert.ok(tip[1] > pose.hand[1], `${id}: cigarette tip must rise above the hand`);
      const length = Math.hypot(pose.tip[0] - pose.grip[0], pose.tip[1] - pose.grip[1], pose.tip[2] - pose.grip[2]);
      assert.ok(Math.abs(length - 0.075) < 1e-9, `${id}: cigarette length drifted to ${length}`);
      const anatomy = getPersonAnatomy(person);
      const mouthY = anatomy.baseY + anatomy.headY - 0.1;
      assert.ok(Math.abs(tip[1] - mouthY) <= 0.08, `${id}: cigarette tip sits away from the mouth`);
      const origin = emitters[index].origin;
      assert.ok(
        Math.hypot(tip[0] - origin[0], tip[1] - origin[1], tip[2] - origin[2]) < 1e-3,
        `${id}: smoke emitter ${index} drifted from the cigarette tip`
      );
    });
  }
});

test("NPC shoes rest on the sidewalk and legs, pelvis, and torso overlap", () => {
  for (const { id, data } of worlds) {
    for (const person of (data.people || []).filter(entry => !entry.patrol)) {
      const anatomy = getPersonAnatomy(person);
      assert.equal(anatomy.baseY, SIDEWALK_TOP, `${id}: static NPC base must be the sidewalk top`);
      assert.equal(anatomy.shoeBottom, SIDEWALK_TOP, `${id}: shoe bottom is buried below the sidewalk`);
      assert.ok(anatomy.legTop >= anatomy.pelvisBottom, `${id}: legs and pelvis leave a vertical gap`);
      assert.ok(anatomy.pelvisTop >= anatomy.torsoBottom, `${id}: pelvis and torso leave a vertical gap`);
      assert.ok(anatomy.torsoTop > anatomy.torsoBottom, `${id}: torso must have height`);
    }
    for (const person of (data.people || []).filter(entry => entry.patrol)) {
      assert.equal(getPersonAnatomy(person).baseY, 0, `${id}: patrol NPC base is an entity offset`);
    }
    for (const animal of data.animals || []) {
      assert.equal(getStaticGroundY(animal.position), SIDEWALK_TOP, `${id}: dog paws must rest on the sidewalk`);
    }
    assert.equal(getStreetSurfaceHeight(0, data.street), ASPHALT_TOP, `${id}: road center must use the asphalt top`);
    assert.equal(getStreetSurfaceHeight(data.street.width / 2, data.street), SIDEWALK_TOP, `${id}: curb edge must use the sidewalk top`);
    assert.equal(getStreetSurfaceHeight(data.street.width / 2 + data.street.sidewalkWidth, data.street), SIDEWALK_TOP);
  }
});

test("alley dressing stays behind the sidewalk and clear of people, furniture, and patrol obstacles", () => {
  const INTERIOR_TYPES = new Set(["crate", "crate-lid", "dumpster", "dumpster-lid", "trash-can"]);
  const intersects = (box, other) =>
    box.maxX > other.minX && box.minX < other.maxX && box.maxZ > other.minZ && box.minZ < other.maxZ;
  for (const { id, data } of worlds) {
    const result = getAlleyDressingElements(data.buildings, { homes: data.homes || [] });
    assert.equal(result.ok, true, `${id}: ${result.errors.join("; ")}`);
    assert.equal(result.gaps.length, data.buildings.filter(building => building.side === "left").length +
      data.buildings.filter(building => building.side === "right").length - 2, `${id}: every 2m gap must be dressed`);
    const obstacles = buildPatrolObstacles(data);
    for (const element of result.elements) {
      const [x, y, z] = element.position;
      const [width, height, depth] = element.size;
      const box = { minX: x - width / 2, maxX: x + width / 2, minY: y, maxY: y + height, minZ: z - depth / 2, maxZ: z + depth / 2 };
      const nearestX = Math.min(Math.abs(box.minX), Math.abs(box.maxX));
      assert.ok(nearestX >= ALLEY_SIDEWALK_EDGE + 0.1, `${id}: ${element.type} intrudes on the sidewalk`);
      if (INTERIOR_TYPES.has(element.type)) {
        assert.ok(nearestX >= ALLEY_PROP_X, `${id}: ${element.type} is not tucked behind ${ALLEY_PROP_X}`);
      }
      assert.ok(box.minY >= 0, `${id}: ${element.type} sinks below the ground`);
      for (const doorway of obstacles.doorways) {
        assert.ok(!intersects(box, doorway), `${id}: ${element.type} blocks doorway ${doorway.id}`);
      }
      for (const prop of obstacles.props) {
        assert.ok(!intersects(box, prop), `${id}: ${element.type} clips ${prop.kind}`);
      }
    }
    for (const gap of result.gaps) {
      const fenceX = gap.xSign * ALLEY_MOUTH_X;
      assert.ok(Math.abs(fenceX) - 0.06 >= ALLEY_SIDEWALK_EDGE, `${id}: fence collider ${gap.id} intrudes on the sidewalk`);
    }
  }
});

test("zone paint and signposts stay clear of doorways, people, and street furniture", () => {
  const intersects = (box, other) =>
    box.maxX > other.minX && box.minX < other.maxX && box.maxZ > other.minZ && box.minZ < other.maxZ;
  for (const { id, data } of worlds) {
    const result = getZoneBoundaryElements(data.zones, { street: data.street });
    assert.equal(result.ok, true, `${id}: ${result.errors.join("; ")}`);
    const obstacles = buildPatrolObstacles(data);
    const signs = result.elements.filter(element => element.kind === "sign");
    assert.equal(signs.length, 2, `${id}: both sidewalks need boundary signage`);
    for (const sign of signs) {
      const [x, , z] = sign.post.position;
      const [width, , depth] = sign.post.size;
      const box = { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
      for (const doorway of obstacles.doorways) {
        assert.ok(!intersects(box, doorway), `${id}: signpost blocks doorway ${doorway.id}`);
      }
      for (const prop of obstacles.props) {
        assert.ok(!intersects(box, prop), `${id}: signpost clips ${prop.kind}`);
      }
      assert.ok(sign.board.position[1] >= 1.85, `${id}: sign board must hang above head height`);
    }
    const crosswalkHalf = 1.2;
    for (const element of result.elements.filter(entry => entry.kind === "paint")) {
      for (const quad of element.quads) {
        for (const [x, y, z] of quad) {
          assert.ok(Math.abs(x) <= data.street.width / 2 + data.street.sidewalkWidth + 1e-6);
          assert.ok(y > 0.04, `${id}: paint must sit above the 0.04 crosswalk band`);
          const inCrosswalk = Math.abs(z - data.street.crosswalkAt) <= crosswalkHalf + 0.2;
          assert.ok(!inCrosswalk, `${id}: zone paint ${element.id} overlaps the crosswalk band`);
        }
      }
    }
  }
});

test("street micro-details stay on the asphalt clear of cars, crosswalks, and doorways", () => {
  const intersects = (box, other) =>
    box.maxX > other.minX && box.minX < other.maxX && box.maxZ > other.minZ && box.minZ < other.maxZ;
  for (const { id, data } of worlds) {
    assert.ok(data.streetIdentity, `${id}: the street needs a name identity for corner blades`);
    assert.equal(typeof data.streetIdentity.avenueName, "string");
    assert.equal(typeof data.streetIdentity.crossStreetName, "string");
    assert.equal(data.streetIdentity.awningAccent.length, 3);
    assert.equal(data.streetIdentity.trimAccent.length, 3);
    const roadHalf = data.street.width / 2;
    const crosswalkHalf = 1.2;
    const details = [
      ...(data.streetDetails?.manholes ?? []).map(item => ({ kind: "manhole", x: item.position[0], z: item.position[1], hx: 0.42, hz: 0.42 })),
      ...(data.streetDetails?.drainGrates ?? []).map(item => ({ kind: "drain grate", x: item.position[0], z: item.position[1], hx: 0.31, hz: 0.46 }))
    ];
    assert.ok(details.length >= 4, `${id}: expected manholes and drain grates`);
    assert.ok(MANHOLE_TOP > ASPHALT_TOP && MANHOLE_TOP < 0.05, "manhole covers must clear the asphalt without hitting zone paint");
    assert.ok(DRAIN_GRATE_TOP > ASPHALT_TOP && DRAIN_GRATE_TOP < 0.05, "drain grates must clear the asphalt");
    for (const detail of details) {
      const box = { minX: detail.x - detail.hx, maxX: detail.x + detail.hx, minZ: detail.z - detail.hz, maxZ: detail.z + detail.hz };
      assert.ok(Math.abs(detail.x) + detail.hx <= roadHalf + 1e-9, `${id}: ${detail.kind} leaves the asphalt`);
      assert.ok(Math.abs(detail.z - data.street.crosswalkAt) > crosswalkHalf + detail.hz, `${id}: ${detail.kind} sits in the crosswalk`);
      assert.ok(detail.z >= data.street.centerZ - data.street.length / 2, `${id}: ${detail.kind} is off the street span`);
      assert.ok(detail.z <= data.street.centerZ + data.street.length / 2, `${id}: ${detail.kind} is off the street span`);
      for (const car of data.cars || []) {
        const gapX = Math.max(0, Math.abs(detail.x - car.position[0]) - (1.15 + detail.hx));
        const gapZ = Math.max(0, Math.abs(detail.z - car.position[2]) - (2.2 + detail.hz));
        assert.ok(Math.hypot(gapX, gapZ) > 0, `${id}: ${detail.kind} sits under a car at (${car.position[0]}, ${car.position[2]})`);
      }
      for (const home of data.homes || []) {
        const doorway = {
          minX: home.entryPlaneX - 1,
          maxX: home.entryPlaneX + 1,
          minZ: home.doorCenterZ - (home.doorwayWidth || 1.45) / 2 - 0.34,
          maxZ: home.doorCenterZ + (home.doorwayWidth || 1.45) / 2 + 0.34
        };
        assert.ok(!intersects(box, doorway), `${id}: ${detail.kind} blocks doorway ${home.id}`);
      }
    }
    for (const side of [-1, 1]) {
      const pole = { minX: side * 6.42 - 0.05, maxX: side * 6.42 + 0.05, minZ: 13 - 0.05, maxZ: 13 + 0.05 };
      assert.ok(Math.abs(side * 6.42) >= 6.26 + 0.05, `${id}: corner blade pole enters the patrol lane`);
      for (const home of data.homes || []) {
        const doorway = {
          minX: home.entryPlaneX - 1,
          maxX: home.entryPlaneX + 1,
          minZ: home.doorCenterZ - (home.doorwayWidth || 1.45) / 2 - 0.34,
          maxZ: home.doorCenterZ + (home.doorwayWidth || 1.45) / 2 + 0.34
        };
        assert.ok(!intersects(pole, doorway), `${id}: corner blade pole blocks doorway ${home.id}`);
      }
    }
  }
  assert.notDeepEqual(worlds[0].data.streetIdentity, worlds[1].data.streetIdentity, "neighborhoods must read differently");
  assert.notEqual(worlds[0].data.streetIdentity.awningAccent.join(","), worlds[1].data.streetIdentity.awningAccent.join(","));
});
test("projected world labels clamp fully inside the viewport", () => {
  assert.equal(clampLabelScreenX(10, 100, 390), 54, "left edge keeps half the label plus a margin");
  assert.equal(clampLabelScreenX(380, 100, 390), 336, "right edge keeps the label inside");
  assert.equal(clampLabelScreenX(195, 100, 390), 195, "centered labels are untouched");
  assert.equal(clampLabelScreenX(100, 145, 1280), 100, "wide viewports leave labels alone");
  assert.equal(clampLabelScreenX(10, 400, 390), 204, "a label wider than the viewport stays centered");
});