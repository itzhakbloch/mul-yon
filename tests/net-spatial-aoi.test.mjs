import test from "node:test";
import assert from "node:assert/strict";

import { createSpatialAoi } from "../public/src/net/spatial-aoi.js";

test("spatial-aoi inserts, moves, removes and cleans empty buckets", () => {
  const aoi = createSpatialAoi({ cellSize: 10 });
  assert.deepEqual(aoi.upsert("a", 0, 0), { ok: true, created: true });
  assert.deepEqual(aoi.upsert("b", 5, 5), { ok: true, created: true });
  assert.deepEqual(aoi.getEntity("a"), { id: "a", x: 0, z: 0, meta: undefined });
  assert.equal(aoi.getStats().entities, 2);
  assert.ok(aoi.getStats().cells >= 1);

  // Move b to a different cell.
  assert.deepEqual(aoi.upsert("b", 50, 50), { ok: true, created: false });
  assert.deepEqual(aoi.getEntity("b"), { id: "b", x: 50, z: 50, meta: undefined });

  assert.equal(aoi.remove("a"), true);
  assert.equal(aoi.remove("a"), false);
  assert.equal(aoi.remove("b"), true);
  assert.equal(aoi.getStats().entities, 0);
  assert.equal(aoi.getStats().cells, 0); // empty buckets cleaned
});

test("spatial-aoi queryRadius returns ids within radius (XZ)", () => {
  const aoi = createSpatialAoi({ cellSize: 4 });
  aoi.upsert("center", 0, 0);
  aoi.upsert("near", 3, 4); // dist 5
  aoi.upsert("far", 10, 0);
  const out = [];
  aoi.queryRadius(0, 0, 5, out);
  assert.deepEqual(out.sort(), ["center", "near"]);
  // out array reused/filled
  aoi.queryRadius(0, 0, 1, out);
  assert.deepEqual(out, ["center"]);
});

test("spatial-aoi hysteresis prevents enter/exit flapping at boundary", () => {
  const aoi = createSpatialAoi({ cellSize: 10, defaultRadius: 10, hysteresis: 2 });
  aoi.upsert("obs", 0, 0);
  aoi.upsert("e", 9, 0); // inside near (10)
  const t1 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30 });
  assert.equal(t1.ok, true);
  assert.deepEqual(t1.entered.map((x) => [x.id, x.tier]), [["e", "near"]]);

  // Move just outside near (11) but within nearExit (12) -> should remain near (no exit/update).
  aoi.upsert("e", 11, 0);
  const t2 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30 });
  assert.deepEqual(t2.entered, []);
  assert.deepEqual(t2.exited, []);
  // no tier change reported
  assert.equal(t2.updated.find((x) => x.id === "e"), undefined);

  // Move beyond nearExit (13) -> demotes to mid.
  aoi.upsert("e", 13, 0);
  const t3 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30 });
  assert.deepEqual(t3.updated.map((x) => [x.id, x.from, x.to]), [["e", "near", "mid"]]);

  // Move back to 11 (inside mid, but not inside near enter radius) -> stays mid.
  aoi.upsert("e", 11, 0);
  const t4 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30 });
  assert.equal(t4.updated.find((x) => x.id === "e"), undefined);
});

test("spatial-aoi emits near/mid/far/unload deltas and caps nearest-N", () => {
  const aoi = createSpatialAoi({ cellSize: 5, defaultRadius: 10, hysteresis: 0 });
  aoi.upsert("obs", 0, 0);
  aoi.upsert("n1", 1, 0);
  aoi.upsert("n2", 2, 0);
  aoi.upsert("m1", 15, 0);
  aoi.upsert("f1", 25, 0);
  aoi.upsert("u1", 100, 0);

  const t1 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30, maxNear: 1 });
  // n1 is nearest so should stay near; n2 demoted to mid by cap.
  const entered = new Map(t1.entered.map((e) => [e.id, e.tier]));
  assert.equal(entered.get("n1"), "near");
  assert.equal(entered.get("n2"), "mid");
  assert.equal(entered.get("m1"), "mid");
  assert.equal(entered.get("f1"), "far");
  assert.equal(entered.has("u1"), false);

  // Move f1 out of far -> exit
  aoi.upsert("f1", 100, 0);
  const t2 = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30, maxNear: 1 });
  assert.deepEqual(t2.exited.map((x) => x.id).sort(), ["f1"]);
});

test("spatial-aoi remove() clears entity from observer known sets", () => {
  const aoi = createSpatialAoi({ cellSize: 10 });
  aoi.upsert("obs", 0, 0);
  aoi.upsert("e", 1, 0);
  aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30 });
  aoi.remove("e");
  // next update should not crash and should not report stale known entity except maybe not present
  const t = aoi.updateObserver("obs", 0, 0, { near: 10, mid: 20, far: 30 });
  assert.equal(t.ok, true);
  assert.equal(t.exited.some((x) => x.id === "e"), false);
});
