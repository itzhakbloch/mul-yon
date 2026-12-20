import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DISCOVERY_CARDS,
  DISCOVERY_MISSIONS_VERSION,
  MISSION_CATALOG,
  MISSION_KINDS,
  abandonMission,
  acceptMission,
  createCartographyMap,
  createDiscoveryState,
  decodeCartographyRle,
  deserializeCartography,
  encodeCartographyRle,
  getCartographyCoverage,
  getCatalogEntries,
  getDiscoveredLandmarks,
  getDiscoveryCard,
  getMissionById,
  getMissionProgress,
  getVisitedGrid,
  listDiscoveryCards,
  markCartographyVisited,
  normalizeDiscoveryState,
  recordMissionEvent,
  restoreDiscoveryState,
  serializeCartography,
  snapshotDiscoveryState,
  worldToCartographyCell
} from "../public/src/expansion-systems/discovery-missions.js";

const frozen = value => JSON.stringify(value);

test("mission and card catalogs are coherent and realm-tagged", () => {
  assert.equal(MISSION_CATALOG.length, 6);
  assert.equal(DISCOVERY_CARDS.length, 6);
  assert.equal(new Set(MISSION_CATALOG.map(mission => mission.id)).size, 6);
  assert.equal(new Set(MISSION_CATALOG.map(mission => mission.badgeId)).size, 6);
  assert.equal(new Set(DISCOVERY_CARDS.map(card => card.id)).size, 6);
  for (const mission of MISSION_CATALOG) {
    assert.ok(MISSION_KINDS.includes(mission.kind));
    assert.ok(["real-world", "fiction"].includes(mission.realm));
    assert.ok(mission.requiredEvidence >= 1);
    const card = getDiscoveryCard(mission.cardId);
    assert.ok(card, `missing card ${mission.cardId}`);
    assert.equal(card.realm, mission.realm, `realm mismatch for ${mission.id}`);
    assert.equal(card.missionId, mission.id);
  }
  assert.equal(getMissionById("nope"), null);
  assert.equal(getDiscoveryCard("nope"), null);
  assert.deepEqual(listDiscoveryCards({ realm: "fiction" }).map(card => card.realm), ["fiction", "fiction"]);
  assert.equal(listDiscoveryCards({ category: "astronomy" }).length, 1);
});

test("mission lifecycle: accept, progress, complete, switch, abandon", () => {
  let state = createDiscoveryState();
  assert.equal(state.version, DISCOVERY_MISSIONS_VERSION);
  assert.deepEqual(getMissionProgress(state), { completed: 0, total: 6, percent: 0, activeMissionId: null, badgeCount: 0, catalogCount: 0 });
  state = acceptMission(state, "scan-harbor-tugboat");
  assert.equal(state.activeMissionId, "scan-harbor-tugboat");
  assert.equal(state.missions["scan-harbor-tugboat"].status, "active");

  const wrongKind = recordMissionEvent(state, { kind: "photograph", targetId: "harbor-tugboat" });
  assert.equal(wrongKind.missions["scan-harbor-tugboat"].progress, 0);
  assert.equal(wrongKind.step, 1);
  const wrongWorld = recordMissionEvent(state, { kind: "scan", targetId: "harbor-tugboat", worldId: "lunar-base" });
  assert.equal(wrongWorld.missions["scan-harbor-tugboat"].progress, 0);

  state = recordMissionEvent(state, { kind: "scan", targetId: "harbor-tugboat", worldId: "harbor-reef-dive" });
  assert.equal(state.missions["scan-harbor-tugboat"].status, "completed");
  assert.equal(state.missions["scan-harbor-tugboat"].progress, 1);
  assert.equal(state.activeMissionId, null);
  assert.deepEqual(state.badges.map(badge => badge.id), ["harbor-surveyor"]);
  assert.deepEqual(state.catalog, ["card-harbor-tug"]);
  assert.equal(state.badges[0].kind, "exploration");
  assert.equal(state.badges[0].monetary, false);
  assert.equal(state.badges[0].token, undefined);
  assert.equal(state.badges[0].price, undefined);
  assert.equal(getMissionProgress(state).completed, 1);
  assert.deepEqual(getCatalogEntries(state).map(card => card.id), ["card-harbor-tug"]);

  const reaccepted = acceptMission(state, "scan-harbor-tugboat");
  assert.equal(reaccepted.activeMissionId, null, "completed missions cannot be re-accepted");

  state = acceptMission(state, "photograph-reef-school");
  state = acceptMission(state, "reach-lunar-beacon");
  assert.equal(state.activeMissionId, "reach-lunar-beacon");
  assert.equal(state.missions["photograph-reef-school"].status, "available");
  state = abandonMission(state);
  assert.equal(state.activeMissionId, null);
  assert.equal(state.missions["reach-lunar-beacon"].status, "available");
  assert.equal(acceptMission(state, "unknown").activeMissionId, null);
});

test("multi-evidence missions progress once per unique evidence", () => {
  let state = acceptMission(createDiscoveryState(), "map-trench-ridge");
  const event = { kind: "map", targetId: "trench-vent-alpha", evidenceId: "cell-a" };
  state = recordMissionEvent(state, event);
  assert.ok(Math.abs(state.missions["map-trench-ridge"].progress - 1 / 3) < 1e-12);
  const duplicate = recordMissionEvent(state, event);
  assert.ok(Math.abs(duplicate.missions["map-trench-ridge"].progress - 1 / 3) < 1e-12, "duplicate evidence is idempotent");
  assert.equal(duplicate.missions["map-trench-ridge"].evidence.length, 1);
  state = recordMissionEvent(state, { ...event, evidenceId: "cell-b" });
  state = recordMissionEvent(state, { ...event, evidenceId: "cell-c" });
  assert.equal(state.missions["map-trench-ridge"].status, "completed");
  assert.equal(state.badges.length, 1);
  assert.equal(state.catalog.length, 1);
  const after = recordMissionEvent(state, event);
  assert.equal(after.badges.length, 1, "no duplicate badges after completion");
  assert.equal(after.catalog.length, 1, "no duplicate catalog cards after completion");
  assert.equal(after.step, state.step + 1);
});

test("fog-of-war cartography records visits and discovers landmarks", () => {
  let map = createCartographyMap({
    width: 32,
    height: 32,
    cellSize: 4,
    origin: [-64, -64],
    landmarks: [
      { id: "wreck-a", kind: "wreck", position: [0, 0] },
      { id: "vent-b", kind: "vent", position: [58, 58] }
    ]
  });
  assert.equal(getCartographyCoverage(map), 0);
  assert.equal(getDiscoveredLandmarks(map).length, 0);
  const cell = worldToCartographyCell(map, [0, 0]);
  assert.deepEqual(cell, { cx: 16, cz: 16, index: 16 * 32 + 16 });
  assert.deepEqual(worldToCartographyCell(map, [-999, 999]), { cx: 0, cz: 31, index: 31 * 32 });

  const visited = markCartographyVisited(map, [0, 0], 2);
  assert.deepEqual(markCartographyVisited(map, [0, 0], 2), visited, "deterministic");
  assert.ok(getCartographyCoverage(visited) > 0);
  assert.deepEqual(getDiscoveredLandmarks(visited).map(landmark => landmark.id), ["wreck-a"]);
  assert.equal(getDiscoveredLandmarks(visited)[0].discovered, true);

  const more = markCartographyVisited(visited, [58, 58], 1);
  assert.ok(getCartographyCoverage(more) > getCartographyCoverage(visited));
  assert.equal(getDiscoveredLandmarks(more).length, 2);
  assert.equal(more.landmarks.find(landmark => landmark.id === "vent-b").discovered, true);

  const grid = getVisitedGrid(more);
  assert.ok(grid instanceof Uint8Array);
  assert.equal(grid.length, 32 * 32);
  assert.equal(grid.reduce((sum, value) => sum + value, 0), more.visited.reduce((sum, value) => sum + value, 0));
});

test("cartography RLE and JSON round-trip exactly", () => {
  let map = createCartographyMap({
    width: 16,
    height: 16,
    cellSize: 2,
    origin: [-16, -16],
    landmarks: [{ id: "beacon", kind: "beacon", position: [0, 0] }]
  });
  for (const point of [[0, 0], [8, 8], [-12, 6], [15, -15]]) map = markCartographyVisited(map, point, 2);
  const rle = encodeCartographyRle(map);
  assert.equal(typeof rle, "string");
  assert.ok(rle.includes(":"));
  assert.deepEqual(decodeCartographyRle(rle, 16, 16), map.visited);

  const json = serializeCartography(map);
  assert.equal(json.includes("visitedRle"), true);
  assert.equal(json.includes("\"visited\":["), false, "grid is not stored raw");
  const restored = deserializeCartography(json);
  assert.deepEqual(restored, map);
  assert.equal(serializeCartography(restored), json);

  assert.equal(decodeCartographyRle("4:1", 16, 16), null, "short runs are rejected");
  assert.equal(decodeCartographyRle("9999:1", 16, 16), null, "overlong runs are rejected");
  assert.equal(decodeCartographyRle("x:1", 16, 16), null);
  assert.equal(decodeCartographyRle("", 16, 16), null);
  assert.equal(deserializeCartography("{not json"), null);
  assert.equal(deserializeCartography(JSON.stringify({ version: 9 })), null);
  assert.equal(deserializeCartography(JSON.stringify({ version: 1, width: 16, height: 16, visitedRle: "4:1" })), null);
});

test("discovery snapshots are deterministic, JSON-safe, and restorable", () => {
  let state = acceptMission(createDiscoveryState(), "dock-orbital-station");
  state = recordMissionEvent(state, { kind: "dock", targetId: "orbital-station-alpha" });
  state = acceptMission(state, "catalog-kepler-crystals");
  state = recordMissionEvent(state, { kind: "catalog", targetId: "crystal-flora-0" });
  const snapshot = snapshotDiscoveryState(state);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot);
  assert.deepEqual(restoreDiscoveryState(snapshot), normalizeDiscoveryState(state));

  const replay = [
    ["dock-orbital-station", { kind: "dock", targetId: "orbital-station-alpha" }],
    ["catalog-kepler-crystals", { kind: "catalog", targetId: "crystal-flora-0" }]
  ].reduce((current, [missionId, event]) => recordMissionEvent(acceptMission(current, missionId), event), createDiscoveryState());
  assert.deepEqual(replay, state);

  const corrupted = restoreDiscoveryState({
    version: 1,
    step: -4,
    activeMissionId: "ghost",
    missions: { "scan-harbor-tugboat": { status: "weird", progress: 9, evidence: [1, "x", "x"] } },
    badges: [{ id: "fake" }, { id: "harbor-surveyor" }, { id: "harbor-surveyor" }],
    catalog: ["card-harbor-tug", "fake-card", "card-harbor-tug"]
  });
  assert.equal(corrupted.step, 0);
  assert.equal(corrupted.activeMissionId, null);
  assert.equal(corrupted.missions["scan-harbor-tugboat"].progress, 0);
  assert.deepEqual(corrupted.missions["scan-harbor-tugboat"].evidence, ["x"]);
  assert.equal(corrupted.badges.length, 1);
  assert.deepEqual(corrupted.catalog, ["card-harbor-tug"]);
  assert.deepEqual(restoreDiscoveryState(null), createDiscoveryState());

  const before = frozen(state);
  recordMissionEvent(state, { kind: "scan", targetId: "harbor-tugboat" });
  assert.equal(frozen(state), before, "events never mutate the input state");
});
