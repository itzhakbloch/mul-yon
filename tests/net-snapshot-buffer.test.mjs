import test from "node:test";
import assert from "node:assert/strict";

import { createSnapshotBuffer } from "../public/src/net/snapshot-buffer.js";

function approx(actual, expected, eps = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ~= ${expected}`);
}

test("snapshot-buffer interpolates position linearly with caller-provided out", () => {
  const buf = createSnapshotBuffer({ interpolationDelayMs: 100, capacity: 8, teleportDistance: 100 });
  buf.pushSnapshot("e1", { seq: 1, ts: 0, x: 0, y: 0, z: 0, yaw: 0 });
  buf.pushSnapshot("e1", { seq: 2, ts: 100, x: 10, y: 0, z: 20, yaw: 0 });

  const out = {};
  const r = buf.sample("e1", 150, out); // target = 50ms
  assert.equal(r, out); // returns same object
  assert.equal(out.ok, true);
  approx(out.x, 5);
  approx(out.z, 10);
  approx(out.y, 0);
  assert.equal(out.teleported, false);
  assert.equal(out.extrapolated, false);

  // Reuse same out object (zero per-frame allocation pattern)
  const r2 = buf.sample("e1", 200, out); // target = 100ms
  assert.equal(r2, out);
  approx(out.x, 10);
  approx(out.z, 20);
});

test("snapshot-buffer wraps yaw across PI boundary (shortest angle)", () => {
  const buf = createSnapshotBuffer({ interpolationDelayMs: 0, capacity: 8 });
  // Wrap across +PI/-PI (equivalent to 359deg -> 1deg)
  buf.pushSnapshot("e1", { seq: 1, ts: 0, x: 0, y: 0, z: 0, yaw: Math.PI - 0.1 });
  buf.pushSnapshot("e1", { seq: 2, ts: 100, x: 0, y: 0, z: 0, yaw: -Math.PI + 0.1 });

  const out = {};
  buf.sample("e1", 50, out); // halfway
  // Should cross PI boundary, not go the long way through 0.
  const abs = Math.abs(out.yaw);
  assert.ok(abs > 3.0, `yaw should stay near PI, got ${out.yaw}`);
});

test("snapshot-buffer rejects out-of-order/stale/duplicate snapshots", () => {
  const buf = createSnapshotBuffer({ interpolationDelayMs: 0 });
  assert.equal(buf.pushSnapshot("e1", { seq: 1, ts: 100, x: 0, y: 0, z: 0, yaw: 0 }).ok, true);
  assert.equal(buf.pushSnapshot("e1", { seq: 2, ts: 90, x: 1, y: 0, z: 0, yaw: 0 }).ok, false); // stale ts
  assert.equal(buf.pushSnapshot("e1", { seq: 1, ts: 110, x: 1, y: 0, z: 0, yaw: 0 }).ok, false); // stale seq
  assert.equal(buf.pushSnapshot("e1", { seq: 2, ts: 100, x: 1, y: 0, z: 0, yaw: 0 }).ok, false); // duplicate ts
  assert.equal(buf.pushSnapshot("e1", { seq: 2, ts: 110, x: 1, y: 0, z: 0, yaw: 0 }).ok, true);
  assert.equal(buf.getSnapshotCount("e1"), 2);
});

test("snapshot-buffer snaps on teleport and bounds extrapolation", () => {
  const buf = createSnapshotBuffer({ interpolationDelayMs: 0, teleportDistance: 5, maxExtrapolationMs: 100 });
  buf.pushSnapshot("e1", { seq: 1, ts: 0, x: 0, y: 0, z: 0, yaw: 0 });
  buf.pushSnapshot("e1", { seq: 2, ts: 100, x: 100, y: 0, z: 0, yaw: 0 }); // teleport
  const out = {};
  buf.sample("e1", 50, out); // midpoint would interpolate, but teleport snaps
  assert.equal(out.ok, true);
  assert.equal(out.teleported, true);
  approx(out.x, 100);

  // Extrapolation bounded
  const buf2 = createSnapshotBuffer({ interpolationDelayMs: 0, teleportDistance: 100, maxExtrapolationMs: 100 });
  buf2.pushSnapshot("e2", { seq: 1, ts: 0, x: 0, y: 0, z: 0, yaw: 0 });
  buf2.pushSnapshot("e2", { seq: 2, ts: 100, x: 10, y: 0, z: 0, yaw: 0 });
  buf2.sample("e2", 1000, out); // 900ms past, but capped at 100ms extrapolation
  assert.equal(out.ok, true);
  assert.equal(out.extrapolated, true);
  assert.equal(out.stale, true);
  approx(out.x, 20); // 10 + (10/100)*100
});

test("snapshot-buffer has fixed capacity overwrite and remove/clear", () => {
  const buf = createSnapshotBuffer({ interpolationDelayMs: 0, capacity: 3 });
  buf.pushSnapshot("e1", { seq: 1, ts: 0, x: 0, y: 0, z: 0, yaw: 0 });
  buf.pushSnapshot("e1", { seq: 2, ts: 10, x: 1, y: 0, z: 0, yaw: 0 });
  buf.pushSnapshot("e1", { seq: 3, ts: 20, x: 2, y: 0, z: 0, yaw: 0 });
  buf.pushSnapshot("e1", { seq: 4, ts: 30, x: 3, y: 0, z: 0, yaw: 0 }); // overwrites oldest
  assert.equal(buf.getSnapshotCount("e1"), 3);
  const out = {};
  buf.sample("e1", 10, out); // oldest remaining is ts=10
  approx(out.x, 1);

  assert.equal(buf.removeEntity("e1"), true);
  assert.equal(buf.getEntityCount(), 0);
  buf.pushSnapshot("e2", { seq: 1, ts: 0, x: 0, y: 0, z: 0, yaw: 0 });
  buf.clear();
  assert.equal(buf.getEntityCount(), 0);
});
