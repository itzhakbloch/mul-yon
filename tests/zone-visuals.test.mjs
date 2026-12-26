import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ZONE_PAINT_ROAD_Y,
  ZONE_PAINT_SIDEWALK_Y,
  getPortalThresholdElements,
  getZoneBoundaryElements,
  getZoneSignLabels
} from "../public/src/core/worlds/zone-visuals.js";

const worlds = [
  ["atlantic-ave", "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"],
  ["greenpoint", "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"]
].map(([id, path]) => ({ id, data: JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) }));

const ROAD_HALF = 5.5;
const SIDEWALK_OUTER = 6.5;

function allQuads(elements) {
  return elements.filter(element => element.kind === "paint").flatMap(element => element.quads);
}

function normalY(quad) {
  const [a, b, c] = quad;
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return ab[2] * ac[0] - ab[0] * ac[2];
}

test("paint sits above the road and sidewalk surfaces in both worlds", () => {
  for (const { id, data } of worlds) {
    const result = getZoneBoundaryElements(data.zones, { street: data.street });
    assert.equal(result.ok, true, `${id}: ${result.errors.join("; ")}`);
    const quads = allQuads(result.elements);
    assert.ok(quads.length > 20);
    for (const quad of quads) {
      assert.equal(quad.length, 4);
      for (const corner of quad) {
        assert.equal(corner.length, 3);
        assert.ok(corner.every(Number.isFinite));
        const absX = Math.abs(corner[0]);
        if (absX < ROAD_HALF - 1e-6) assert.equal(corner[1], ZONE_PAINT_ROAD_Y);
        else if (absX > ROAD_HALF + 1e-6) {
          assert.ok(absX <= SIDEWALK_OUTER + 1e-6);
          assert.equal(corner[1], ZONE_PAINT_SIDEWALK_Y);
        }
      }
      assert.ok(normalY(quad) > 0, `${id}: paint quad must face up`);
    }
  }
});

test("the combat boundary at Z -36 carries safe and ring stripes", () => {
  for (const { id, data } of worlds) {
    const result = getZoneBoundaryElements(data.zones, { street: data.street });
    const combat = data.zones.zones.find(zone => zone.type === "combat");
    const safe = result.elements.find(element => element.id === `${combat.zoneId}-threshold-safe`);
    const ring = result.elements.find(element => element.id === `${combat.zoneId}-threshold-ring`);
    assert.ok(safe && ring, `${id}: both threshold stripes must exist`);
    assert.notDeepEqual(safe.color, ring.color);
    for (const corner of safe.quads.flat()) {
      assert.ok(corner[2] > combat.bounds.maxZ && corner[2] <= combat.bounds.maxZ + 0.6);
    }
    for (const corner of ring.quads.flat()) {
      assert.ok(corner[2] < combat.bounds.maxZ && corner[2] >= combat.bounds.maxZ - 0.6);
    }
    const outline = result.elements.filter(element => element.id.includes("-outline-"));
    assert.equal(outline.length, 4);
  }
});

test("signposts separate the promenade from the ring without blocking the patrol lane", () => {
  for (const { id, data } of worlds) {
    const result = getZoneBoundaryElements(data.zones, { street: data.street });
    const signs = result.elements.filter(element => element.kind === "sign");
    assert.equal(signs.length, 2, `${id}: one sign per sidewalk`);
    const labels = signs.map(sign => sign.label).sort();
    assert.deepEqual(labels, ["SAFE PROMENADE", "SPARRING RING · OPT IN"]);
    for (const sign of signs) {
      assert.ok(sign.board.position[1] >= 1.85, `${id}: the board must clear NPC head height`);
      assert.ok(Math.abs(sign.post.position[0]) >= 6.26 + 0.05, `${id}: the post must stay outside the patrol lane`);
      assert.ok(Math.abs(sign.post.position[0]) + sign.post.size[0] / 2 <= SIDEWALK_OUTER);
      assert.deepEqual(getZoneSignLabels([sign]), [
        { text: sign.label, position: [sign.board.position[0], sign.board.position[1] + sign.labelHeight, sign.board.position[2]] }
      ]);
    }
  }
});

test("portal threshold pads and chevrons sit on the approach side", () => {
  for (const { id, data } of worlds) {
    const result = getPortalThresholdElements(data.portals, { street: data.street });
    assert.equal(result.ok, true, `${id}: ${result.errors.join("; ")}`);
    for (const portal of data.portals) {
      const pad = result.elements.find(element => element.id === `${portal.id}-threshold-pad`);
      assert.ok(pad, `${id}: ${portal.id} needs a threshold pad`);
      for (const corner of pad.quads.flat()) {
        assert.equal(corner[1], ZONE_PAINT_ROAD_Y);
        const relative = corner[2] - portal.position[1];
        assert.ok(relative * portal.direction < 0, `${id}: the pad must be on the approach side`);
      }
      const chevrons = result.elements.filter(element => element.id.startsWith(`${portal.id}-chevron-`));
      assert.equal(chevrons.length, 3);
      for (const chevron of chevrons) {
        assert.equal(chevron.quads.length, 2, "each chevron is two angled arms");
        for (const quad of chevron.quads) assert.ok(normalY(quad) > 0);
      }
    }
  }
});

test("zone visuals are deterministic and never mutate their inputs", () => {
  const data = worlds[0].data;
  const zonesSnapshot = JSON.parse(JSON.stringify(data.zones));
  const portalsSnapshot = JSON.parse(JSON.stringify(data.portals));
  assert.deepEqual(
    getZoneBoundaryElements(data.zones, { street: data.street }).elements,
    getZoneBoundaryElements(data.zones, { street: data.street }).elements
  );
  assert.deepEqual(
    getPortalThresholdElements(data.portals, { street: data.street }).elements,
    getPortalThresholdElements(data.portals, { street: data.street }).elements
  );
  assert.deepEqual(data.zones, zonesSnapshot);
  assert.deepEqual(data.portals, portalsSnapshot);
});

test("invalid zone documents and portals are rejected with exact errors", () => {
  const badZones = getZoneBoundaryElements({ version: 1, zones: [] }, {});
  assert.equal(badZones.ok, false);
  assert.ok(badZones.errors.some(error => error.includes("zoneDocument.worldId")));

  const badPortals = getPortalThresholdElements([
    { id: "Bad Id", position: [0, "x"], width: 0.1, direction: 0 }
  ], {});
  assert.equal(badPortals.ok, false);
  assert.ok(badPortals.errors.some(error => error.includes("portals[0].position")));
  assert.ok(badPortals.errors.some(error => error.includes("portals[0].width")));
  assert.ok(badPortals.errors.some(error => error.includes("portals[0].direction")));
  assert.ok(badPortals.errors.some(error => error.includes("portals[0].id")));

  assert.equal(getPortalThresholdElements(null, {}).ok, false);
  assert.equal(getZoneBoundaryElements(null, {}).ok, false);
  assert.equal(getPortalThresholdElements([], { street: { width: 1 } }).ok, false);
  assert.equal(getPortalThresholdElements([], { street: { width: 11, sidewalkWidth: 99 } }).ok, false);
});

test("element output is bounded and well formed", () => {
  for (const { data } of worlds) {
    const zone = getZoneBoundaryElements(data.zones, { street: data.street });
    const portal = getPortalThresholdElements(data.portals, { street: data.street });
    assert.ok(zone.elements.length < 200);
    assert.ok(portal.elements.length < 100);
    for (const element of [...zone.elements, ...portal.elements]) {
      assert.equal(typeof element.id, "string");
      if (element.kind === "paint") {
        assert.equal(element.color.length, 3);
        assert.ok(element.quads.length > 0);
      } else {
        assert.equal(element.kind, "sign");
        for (const part of [element.post, element.board, element.face]) {
          assert.equal(part.position.length, 3);
          assert.equal(part.size.length, 3);
          assert.equal(part.color.length, 3);
        }
      }
    }
  }
});
