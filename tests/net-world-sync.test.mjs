import test from "node:test";
import assert from "node:assert/strict";

import { createWorldSync } from "../public/src/net/world-sync.js";
import { createWsClient, WS_STATE } from "../public/src/net/ws-client.js";
import { decodeEnvelope, encodeEnvelope, MSG, PROTOCOL_VERSION } from "../public/src/net/protocol.js";
import { createSpatialAoi } from "../public/src/net/spatial-aoi.js";
import { createSnapshotBuffer } from "../public/src/net/snapshot-buffer.js";

function approx(actual, expected, eps = 1e-6) {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ~= ${expected} (eps ${eps})`);
}

test("world-sync is disabled by default and safe no-op", () => {
  const sync = createWorldSync();
  assert.equal(sync.isEnabled(), false);
  assert.equal(sync.setLocalState(1, 2, 3, 0), false);
  const tick = sync.tick(1000);
  assert.equal(tick.ok, false);
  assert.equal(sync.sampleRemoteEntities(1000, () => { throw new Error("should not visit"); }), 0);
  const stats = sync.getStats();
  assert.equal(stats.enabled, false);
  assert.equal(stats.remoteCount, 0);
  assert.equal(stats.sentStates, 0);
});

test("world-sync clock offset estimator: accuracy, outlier RTT rejection, bounded slew", () => {
  let t = 1000;
  const sync = createWorldSync({ enabled: true, now: () => t, maxClockSamples: 5, maxClockSlewMs: 50, maxRttMs: 500 });

  // Client sent at t=1000, server is +200ms ahead, recv at t=1100 (RTT 100). Offset should be +200.
  t = 1100;
  const ok = sync.ingestClockSample(1000, 1250, 1100); // server time 1250 at midpoint 1050 => offset +200
  assert.equal(ok, true);
  approx(sync.getRttMs(), 100);
  approx(sync.getClockOffsetMs(), 50); // bounded slew from 0 by +50
  // Another sample same offset should slew again.
  t = 1200;
  sync.ingestClockSample(1100, 1350, 1200);
  approx(sync.getClockOffsetMs(), 100);
  t = 1300;
  sync.ingestClockSample(1200, 1450, 1300);
  t = 1400;
  sync.ingestClockSample(1300, 1550, 1400);
  t = 1500;
  sync.ingestClockSample(1400, 1650, 1500);
  approx(sync.getClockOffsetMs(), 200, 0.01);

  // Huge RTT outlier is rejected.
  const before = sync.getClockOffsetMs();
  t = 2000;
  const bad = sync.ingestClockSample(1500, 3000, 2600); // RTT 1100ms > 500
  assert.equal(bad, false);
  approx(sync.getClockOffsetMs(), before);

  // Negative RTT rejected.
  assert.equal(sync.ingestClockSample(100, 100, 99), false);
});

test("world-sync outbound throttle, epsilon deadband, yaw wrap, and forced keyframe", () => {
  let t = 0;
  const sent = [];
  const sync = createWorldSync({
    enabled: true,
    now: () => t,
    sendHz: 10, // 100ms interval
    keyframeMs: 1000,
    posEpsilon: 0.05,
    yawEpsilon: 0.02,
    sendFn: (type, payload, room) => { sent.push({ type, payload, room }); return { ok: true }; },
    room: "r1",
  });

  sync.setLocalState(0, 0, 0, 0, 0);
  t = 0;
  sync.tick(t); // first send (keyframe)
  assert.equal(sent.length, 1);
  assert.equal(sent[0].type, MSG.STATE);
  assert.equal(sent[0].payload.keyframe, 1);

  // Too soon (throttled)
  t = 50;
  sync.tick(t);
  assert.equal(sent.length, 1);

  // After interval but no movement: skipped by deadband.
  t = 100;
  sync.tick(t);
  assert.equal(sent.length, 1);

  // Tiny movement below epsilon: skipped.
  t = 200;
  sync.setLocalState(0.01, 0, 0.01, 0.005, 0);
  sync.tick(t);
  assert.equal(sent.length, 1);

  // Meaningful movement: sent.
  t = 300;
  sync.setLocalState(1, 0, 0, 0, 0);
  sync.tick(t);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].payload.keyframe, 0);

  // Yaw wraparound deadband: near PI boundary, tiny shortest-angle delta should be skipped.
  t = 400;
  sync.setLocalState(1, 0, 0, Math.PI - 0.005, 0);
  sync.tick(t);
  assert.equal(sent.length, 3); // moved yaw meaningfully from 0
  t = 500;
  sync.setLocalState(1, 0, 0, -Math.PI + 0.005, 0); // shortest delta ~0.01, below epsilon? 0.01 < 0.02 => skip
  sync.tick(t);
  assert.equal(sent.length, 3);

  // Forced keyframe after keyframeMs.
  t = 1500;
  sync.setLocalState(1, 0, 0, -Math.PI + 0.005, 0);
  sync.tick(t);
  assert.equal(sent.length, 4);
  assert.equal(sent[3].payload.keyframe, 1);
});

test("world-sync remote enter/interpolate/leave/stale eviction and zero-alloc sample out reuse", () => {
  let t = 0;
  const events = [];
  const sync = createWorldSync({
    enabled: true,
    now: () => t,
    renderDelayMs: 100,
    entityStaleMs: 500,
    onEntityEnter: (id, snap) => events.push({ kind: "enter", id, x: snap.x }),
    onEntityExit: (id, reason) => events.push({ kind: "exit", id, reason }),
  });

  // Two snapshots for entity "a".
  sync.handleMessage({ type: MSG.STATE, seq: 1, ts: 0, room: "r", payload: { from: "a", x: 0, y: 0, z: 0, yaw: 0 } });
  sync.handleMessage({ type: MSG.STATE, seq: 2, ts: 100, room: "r", payload: { from: "a", x: 10, y: 0, z: 0, yaw: 0 } });
  assert.deepEqual(events, [{ kind: "enter", id: "a", x: 0 }]);
  assert.equal(sync.getStats().remoteCount, 1);

  const out = { ok: false, id: "", x: 0, y: 0, z: 0, yaw: 0, seq: 0, ts: 0, teleported: false, extrapolated: false, stale: false };
  const seen = [];
  t = 150; // renderTs = 150 - 100 = 50
  const count = sync.sampleRemoteEntities(t, (id, o) => {
    seen.push({ id, x: o.x, same: o === out });
  }, out);
  assert.equal(count, 1);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].id, "a");
  assert.equal(seen[0].same, true); // zero-alloc out reuse
  approx(seen[0].x, 5);

  // Explicit leave.
  sync.handleMessage({ type: MSG.LEAVE, seq: 3, ts: 200, room: "r", payload: { id: "a" } });
  assert.equal(sync.getStats().remoteCount, 0);
  assert.deepEqual(events[1], { kind: "exit", id: "a", reason: "leave" });

  // Stale eviction.
  t = 0;
  sync.handleMessage({ type: MSG.STATE, seq: 10, ts: 0, room: "r", payload: { from: "b", x: 1, y: 0, z: 2, yaw: 0 } });
  assert.equal(sync.getStats().remoteCount, 1);
  t = 600; // > entityStaleMs
  sync.tick(t); // tick evicts stale
  assert.equal(sync.getStats().remoteCount, 0);
  assert.ok(events.some((e) => e.kind === "exit" && e.id === "b" && e.reason === "stale"));
});

test("world-sync reconnect/room-switch epoch clears remotes and forces resend", () => {
  let t = 0;
  const sent = [];
  const exits = [];
  const sync = createWorldSync({
    enabled: true,
    now: () => t,
    sendHz: 10,
    keyframeMs: 5000,
    posEpsilon: 0.01,
    yawEpsilon: 0.01,
    room: "room-a",
    sendFn: (type, payload, room) => { sent.push({ type, payload, room }); return { ok: true }; },
    onEntityExit: (id, reason) => exits.push({ id, reason }),
  });

  sync.setLocalState(1, 2, 3, 0.5, 0);
  t = 0;
  sync.tick(t);
  assert.equal(sent.length, 1);

  // Remote appears.
  sync.handleMessage({ type: MSG.STATE, seq: 1, ts: 0, payload: { from: "r1", x: 0, y: 0, z: 0, yaw: 0 } });
  assert.equal(sync.getStats().remoteCount, 1);

  // Room switch clears remotes and bumps epoch.
  const changed = sync.setRoom("room-b");
  assert.equal(changed.ok, true);
  assert.equal(changed.changed, true);
  assert.equal(sync.getStats().remoteCount, 0);
  assert.deepEqual(exits, [{ id: "r1", reason: "room-switch" }]);

  // Next tick after switch should resend immediately (deadband reset).
  t = 10; // too soon by interval except we reset lastSendAt
  sync.tick(t);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].room, "room-b");
  assert.equal(sent[1].payload.keyframe, 1);

  // Explicit resetSession also clears.
  sync.handleMessage({ type: MSG.STATE, seq: 2, ts: 10, payload: { from: "r2", x: 0, y: 0, z: 0, yaw: 0 } });
  assert.equal(sync.getStats().remoteCount, 1);
  sync.resetSession("manual-reset");
  assert.equal(sync.getStats().remoteCount, 0);
  assert.ok(exits.some((e) => e.id === "r2" && e.reason === "manual-reset"));
});