import test from "node:test";
import assert from "node:assert/strict";

import {
  createFrameStats,
  createLeakTracker,
  createPerfTelemetry,
  normalizeRendererInfo,
  shouldEnableTelemetry
} from "../public/src/core/diag/index.js";

test("frame-stats: steady 60fps reports stable averages and percentiles", () => {
  const stats = createFrameStats({ capacity: 300 });
  for (let i = 0; i < 120; i += 1) {
    const accepted = stats.recordFrame(16.6667);
    assert.equal(accepted, true);
  }

  const out = {};
  const snap = stats.getSnapshot(out);
  assert.equal(snap, out, "getSnapshot should reuse caller out object");
  assert.equal(snap.count, 120);
  assert.equal(snap.capacity, 300);
  assert.ok(Math.abs(snap.avgFps - 60) < 0.1, `avgFps=${snap.avgFps}`);
  assert.ok(Math.abs(snap.p50Ms - 16.6667) < 0.001);
  assert.ok(Math.abs(snap.p95Ms - 16.6667) < 0.001);
  assert.ok(Math.abs(snap.p99Ms - 16.6667) < 0.001);
  assert.ok(Math.abs(snap.maxMs - 16.6667) < 0.001);
  assert.ok(Math.abs(snap.onePercentLowFps - 60) < 0.1);
  assert.equal(snap.jankOver33ms, 0);
  assert.equal(snap.jankOver50ms, 0);
  assert.equal(snap.jankOver100ms, 0);
  assert.equal(snap.droppedFramesEstimate, 0);
});

test("frame-stats: jank spikes, percentiles, and 1% low are computed", () => {
  const stats = createFrameStats({ capacity: 100 });
  for (let i = 0; i < 95; i += 1) stats.recordFrame(16);
  stats.recordFrame(40);   // > 33.4
  stats.recordFrame(60);   // > 50
  stats.recordFrame(120);  // > 100
  stats.recordFrame(20);
  stats.recordFrame(16);

  const snap = stats.getSnapshot();
  assert.equal(snap.count, 100);
  assert.equal(snap.maxMs, 120);
  assert.equal(snap.jankOver33ms, 3);
  assert.equal(snap.jankOver50ms, 2);
  assert.equal(snap.jankOver100ms, 1);
  assert.ok(snap.p50Ms >= 16 && snap.p50Ms <= 16.1);
  // 96/100 samples are 16ms, so p95 is still 16ms (index 94 in sorted array).
  assert.ok(Math.abs(snap.p95Ms - 16) < 0.001);
  // p99 index 98 is 60ms in the sorted window.
  assert.ok(Math.abs(snap.p99Ms - 60) < 0.001);
  // Worst 1% of 100 samples = 1 sample (120ms) => 8.33 FPS.
  assert.ok(Math.abs(snap.onePercentLowFps - (1000 / 120)) < 0.01);
  assert.ok(snap.avgFps < 60);
  assert.ok(snap.droppedFramesEstimate > 0);
});

test("frame-stats: ring buffer wraps and evicted samples leave counts", () => {
  const stats = createFrameStats({ capacity: 3 });
  stats.recordFrame(100); // oldest; will be evicted on 4th write
  stats.recordFrame(10);
  stats.recordFrame(10);
  stats.recordFrame(10); // evicts 100ms

  const snap = stats.getSnapshot();
  assert.equal(snap.count, 3);
  assert.equal(snap.maxMs, 10);
  assert.equal(snap.jankOver33ms, 0);
  assert.equal(snap.jankOver50ms, 0);
  assert.equal(snap.jankOver100ms, 0);
  assert.ok(Math.abs(snap.avgFps - 100) < 0.001);
});

test("frame-stats: invalid deltas are rejected safely", () => {
  const stats = createFrameStats({ capacity: 10 });
  const invalid = [NaN, Infinity, -Infinity, -1, 0, "16", null, undefined];
  for (const value of invalid) {
    // @ts-ignore - intentional invalid inputs
    assert.equal(stats.recordFrame(value), false);
  }
  const snap = stats.getSnapshot();
  assert.equal(snap.count, 0);
  assert.equal(snap.avgFps, 0);
  assert.equal(snap.maxMs, 0);
  assert.equal(snap.onePercentLowFps, 0);
});

test("renderer-probe: normalizes duck-typed renderer.info and scheduler stats", () => {
  const snapshot = normalizeRendererInfo({
    render: { calls: 12, triangles: 3400, lines: 2, points: 5 },
    memory: { geometries: 7, textures: 9 },
    programs: [{}, {}, {}]
  }, {
    timestampMs: 1234,
    includeHeap: false,
    getSchedulerStats: () => ({ pendingLoads: 1, residentBytes: 2048, ignored: { bad: true } })
  });

  assert.deepEqual(snapshot, {
    calls: 12,
    triangles: 3400,
    lines: 2,
    points: 5,
    geometries: 7,
    textures: 9,
    programs: 3,
    jsHeapUsedBytes: null,
    scheduler: { pendingLoads: 1, residentBytes: 2048 },
    timestampMs: 1234
  });
});

test("renderer-probe: missing fields and missing performance.memory are safe", () => {
  const originalPerf = globalThis.performance;
  try {
    // Simulate an environment without memory (or missing performance).
    // @ts-ignore - test override
    globalThis.performance = {};
    const snapshot = normalizeRendererInfo(null);
    assert.equal(snapshot.calls, 0);
    assert.equal(snapshot.triangles, 0);
    assert.equal(snapshot.lines, 0);
    assert.equal(snapshot.points, 0);
    assert.equal(snapshot.geometries, 0);
    assert.equal(snapshot.textures, 0);
    assert.equal(snapshot.programs, 0);
    assert.equal(snapshot.jsHeapUsedBytes, null);
    assert.equal(snapshot.scheduler, null);
  } finally {
    // @ts-ignore - restore
    globalThis.performance = originalPerf;
  }
});

test("renderer-probe: leak tracker passes flat round-trip and flags +1 texture leak", () => {
  const tracker = createLeakTracker();
  const baseline = normalizeRendererInfo({
    render: { calls: 1, triangles: 100, lines: 0, points: 0 },
    memory: { geometries: 10, textures: 8 },
    programs: [1, 2]
  }, { includeHeap: false, timestampMs: 1 });

  tracker.markBaseline("atlantic-ave", baseline);

  const cleanReturn = normalizeRendererInfo({
    render: { calls: 2, triangles: 90, lines: 0, points: 0 },
    memory: { geometries: 10, textures: 8 },
    programs: [1, 2]
  }, { includeHeap: false, timestampMs: 2 });
  const clean = tracker.compare("atlantic-ave", cleanReturn);
  assert.deepEqual(clean.warnings, []);
  assert.equal(clean.geometriesDelta, 0);
  assert.equal(clean.texturesDelta, 0);
  assert.equal(clean.programsDelta, 0);

  // Harbor Reef depth-texture leak pattern: +1 texture after round trip.
  const leakyReturn = normalizeRendererInfo({
    render: { calls: 2, triangles: 90, lines: 0, points: 0 },
    memory: { geometries: 10, textures: 9 },
    programs: [1, 2]
  }, { includeHeap: false, timestampMs: 3 });
  const leaky = tracker.compare("atlantic-ave", leakyReturn);
  assert.equal(leaky.geometriesDelta, 0);
  assert.equal(leaky.texturesDelta, 1);
  assert.equal(leaky.warnings.length, 1);
  assert.match(leaky.warnings[0], /Texture leak suspect/);
  assert.match(leaky.warnings[0], /\+1/);
});

test("renderer-probe: leak tracker reports missing baseline and heap delta", () => {
  const tracker = createLeakTracker({ heapDeltaBytesThreshold: 1024 });
  const current = {
    calls: 0, triangles: 0, lines: 0, points: 0,
    geometries: 1, textures: 1, programs: 1,
    jsHeapUsedBytes: 5000, scheduler: null, timestampMs: 0
  };
  const result = tracker.compare("missing", current);
  assert.equal(result.baselineLabel, null);
  assert.ok(result.warnings.some((w) => w.includes("No baseline marked")));

  tracker.markBaseline("heap", { ...current, jsHeapUsedBytes: 1000 });
  const heapResult = tracker.compare("heap", { ...current, jsHeapUsedBytes: 5000 });
  assert.equal(heapResult.jsHeapUsedBytesDelta, 4000);
  assert.ok(heapResult.warnings.some((w) => w.includes("Heap growth suspect")));
});

test("perf-telemetry: shouldEnableTelemetry parses query strictly", () => {
  assert.equal(shouldEnableTelemetry("?perf=1"), true);
  assert.equal(shouldEnableTelemetry("?perf=true"), true);
  assert.equal(shouldEnableTelemetry("?foo=bar&perf=1"), true);
  assert.equal(shouldEnableTelemetry("perf=1"), true);
  assert.equal(shouldEnableTelemetry("?PERF=TRUE"), true);
  assert.equal(shouldEnableTelemetry("?perf=0"), false);
  assert.equal(shouldEnableTelemetry("?perf=10"), false);
  assert.equal(shouldEnableTelemetry("?perf=trueish"), false);
  assert.equal(shouldEnableTelemetry("?performance=1"), false);
  assert.equal(shouldEnableTelemetry(""), false);
  assert.equal(shouldEnableTelemetry(undefined), false);
  // @ts-ignore - invalid input
  assert.equal(shouldEnableTelemetry(null), false);
});

test("perf-telemetry: disabled mode is safe no-op and does not attach globals", () => {
  const host = {};
  const telemetry = createPerfTelemetry({ search: "?perf=0", attachGlobal: true, host, globalKey: "__diag" });
  assert.equal(telemetry.enabled, false);
  assert.equal(host.__diag, undefined);

  telemetry.beginFrame();
  assert.equal(telemetry.endFrame(), false);
  assert.equal(telemetry.recordFrame(16.7), false);
  assert.equal(telemetry.captureRenderer({ memory: { geometries: 1, textures: 1 } }), null);
  assert.equal(telemetry.markWorldBaseline("a", { memory: { geometries: 1, textures: 1 } }), null);
  assert.equal(telemetry.checkWorldReturn("a", { memory: { geometries: 1, textures: 1 } }), null);

  const report = telemetry.exportReport();
  assert.equal(report.enabled, false);
  assert.equal(report.frame, null);
  assert.deepEqual(report.checkpoints, []);
  assert.deepEqual(report.leaks, []);

  telemetry.dispose();
  telemetry.dispose(); // idempotent
  assert.equal(telemetry.disposed, true);
});

test("perf-telemetry: enabled mode records frames, world diffs, and exports report", () => {
  let t = 1000;
  const host = {};
  const telemetry = createPerfTelemetry({
    search: "?perf=1",
    now: () => t,
    attachGlobal: true,
    host,
    globalKey: "__diag"
  });

  assert.equal(telemetry.enabled, true);
  assert.equal(host.__diag, telemetry);

  telemetry.beginFrame();
  t += 16.7;
  assert.equal(telemetry.endFrame(), true);
  assert.equal(telemetry.recordFrame(20), true);
  assert.equal(telemetry.recordFrame(0), false);

  const baseline = telemetry.markWorldBaseline("atlantic-ave", {
    render: { calls: 4, triangles: 1000, lines: 0, points: 0 },
    memory: { geometries: 20, textures: 10 },
    programs: [1, 2]
  }, { includeHeap: false, timestampMs: 1000 });
  assert.ok(baseline);
  assert.equal(baseline.geometries, 20);

  const leak = telemetry.checkWorldReturn("atlantic-ave", {
    render: { calls: 5, triangles: 900, lines: 0, points: 0 },
    memory: { geometries: 20, textures: 11 }, // +1 texture leak
    programs: [1, 2]
  }, { includeHeap: false, timestampMs: 2000 });
  assert.ok(leak);
  assert.equal(leak.texturesDelta, 1);
  assert.equal(leak.warnings.length, 1);

  const report = telemetry.exportReport();
  assert.equal(report.enabled, true);
  assert.equal(report.frame.count, 2);
  assert.equal(report.checkpoints.length, 1);
  assert.equal(report.leaks.length, 1);
  assert.equal(report.renderer.textures, 11);
  assert.equal(report.meta.globalKey, "__diag");

  telemetry.dispose();
  telemetry.dispose(); // idempotent
  assert.equal(telemetry.disposed, true);
  assert.equal(host.__diag, undefined, "dispose should remove owned global hook");
  assert.equal(telemetry.recordFrame(16), false, "recording after dispose should no-op");
  assert.equal(telemetry.checkWorldReturn("atlantic-ave", { memory: { geometries: 1, textures: 1 } }), null);
});
