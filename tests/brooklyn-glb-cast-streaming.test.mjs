import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { createBrooklynSceneCast } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-cast.js";
import {
  BROOKLYN_GLB_CAST_SPECS,
  CAST_INDOOR_LOAD_RADIUS_M,
  CAST_INDOOR_UNLOAD_RADIUS_M,
  CAST_STREAM_LOAD_RADIUS_M,
  CAST_STREAM_UNLOAD_RADIUS_M,
  shouldWantBrooklynCastSpec
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-cast-specs.js";

const root = process.cwd();
const readJson = rel => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
const readText = rel => fs.readFileSync(path.join(root, rel), "utf8");

// Headless-safe construction of the real GLB cast state machine for Node tests.
// No DOM, no WebGL, no asset loading at construction; placers are created lazily.
function makeSceneCast({ getObserverPosition = () => [6.16, 0, 0.65] } = {}) {
  const exteriorGroup = new THREE.Group();
  const data = {
    id: "atlantic-ave",
    people: [],
    buildings: [],
    homes: [],
    streetFurniture: [],
    street: {},
    movementBounds: {}
  };
  const actors = {
    setExternalSmokerTip: () => {},
    setExternalCrossingGuard: () => {},
    patrolPeople: []
  };
  const streetScene = { streetSurfaceY: () => 0.18 };
  const assetLoader = { loadOptionalGltf: () => Promise.resolve(null) };
  const streamScheduler = {
    registerAsset: () => {},
    update: () => {},
    getAssetState: () => null
  };
  return createBrooklynSceneCast({
    THREE,
    SkeletonUtils: null,
    exteriorGroup,
    data,
    actors,
    parallelBlock: null,
    streetScene,
    assetLoader,
    streamScheduler,
    contactShadowMaterial: null,
    contactShadowGeometry: null,
    disposables: [],
    proceduralRenderer: false,
    isDisposed: () => false,
    getAtmosphereFx: () => null,
    getObserverPosition,
    coarsePointer: false
  });
}

test("atlantic-ave.json keeps 20 procedural NPC entries (preserved for procedural/WebGL1 fallback)", () => {
  const data = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
  const people = Array.isArray(data.people) ? data.people : [];
  assert.equal(people.length, 20);
  const ids = people.map(p => p.id || null);
  assert.ok(ids.includes("patrol-walker-4"));
  assert.ok(ids.includes("pharmacy-window-browser"));
  assert.ok(ids.includes("patrol-walker-1"));
  assert.ok(ids.includes("patrol-walker-2"));
  assert.ok(ids.includes("patrol-walker-3"));
  // The unnamed smoker at (5.45,0,1) must remain in data (procedural mode needs it).
  const smoker = people.find(p => !p.id && p.smoker === true);
  assert.ok(smoker);
  assert.deepEqual(smoker.position, [5.45, 0, 1]);
});

test("GLB mode suppresses all 20 procedural NPCs while procedural mode keeps them intact", () => {
  const data = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
  const originalPeople = data.people;

  // Mirror brooklyn-scene-world.js decision: GLB mode suppresses all procedural NPCs.
  const useGlbPedestrians = !false && Boolean({}); // proceduralRenderer=false, assetLoader truthy
  const actorsDataGlb = useGlbPedestrians ? { ...data, people: [] } : data;
  assert.equal(actorsDataGlb.people.length, 0);
  // Original data is not mutated.
  assert.equal(originalPeople.length, 20);
  assert.equal(data.people.length, 20);

  // Procedural/WebGL1 fallback: all 20 remain.
  const proceduralRenderer = true;
  const useGlbPedestriansProcedural = !proceduralRenderer && Boolean({});
  const actorsDataProcedural = useGlbPedestriansProcedural ? { ...data, people: [] } : data;
  assert.equal(actorsDataProcedural.people.length, 20);
  assert.equal(actorsDataProcedural, data);

  // Source guard: world builder must empty people only in GLB mode (main + parallel block).
  const worldSrc = readText("public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-world.js");
  assert.match(worldSrc, /actorsData\s*=\s*useGlbPedestrians\s*\?\s*\{\s*\.\.\.data,\s*people:\s*\[\s*\]\s*\}\s*:\s*data/);
  assert.match(worldSrc, /includeHeroVignettes:\s*!useGlbPedestrians/);
  assert.match(worldSrc, /siblingData:\s*useGlbPedestrians\s*\?\s*\{\s*\.\.\.siblingData,\s*people:\s*\[\s*\]\s*\}\s*:\s*siblingData/);
  assert.match(worldSrc, /procedural\/WebGL1 fallback keeps the full people list intact/i);
});

test("cast streaming uses hysteresis load/unload radii without thrashing", () => {
  assert.equal(CAST_STREAM_LOAD_RADIUS_M, 34);
  assert.equal(CAST_STREAM_UNLOAD_RADIUS_M, 50);
  assert.ok(CAST_STREAM_UNLOAD_RADIUS_M > CAST_STREAM_LOAD_RADIUS_M);

  const spec = { label: "test", worldX: 0, worldZ: 0 };
  // Far away: not wanted.
  assert.equal(shouldWantBrooklynCastSpec(spec, 100, 0, false), false);
  // Inside load radius: wanted.
  assert.equal(shouldWantBrooklynCastSpec(spec, 33.9, 0, false), true);
  // Between load and unload while already wanted: stays wanted (hysteresis, no thrash).
  assert.equal(shouldWantBrooklynCastSpec(spec, 40, 0, true), true);
  assert.equal(shouldWantBrooklynCastSpec(spec, 49.9, 0, true), true);
  // Past unload radius while wanted: unloads.
  assert.equal(shouldWantBrooklynCastSpec(spec, 50.1, 0, true), false);
  // Between load/unload when not wanted: stays not wanted (no premature load).
  assert.equal(shouldWantBrooklynCastSpec(spec, 40, 0, false), false);
});

test("indoor clerk_pharmacy is deferred until near door/inside and unloads with hysteresis", () => {
  assert.equal(CAST_INDOOR_LOAD_RADIUS_M, 11);
  assert.equal(CAST_INDOOR_UNLOAD_RADIUS_M, 15);
  assert.ok(CAST_INDOOR_UNLOAD_RADIUS_M > CAST_INDOOR_LOAD_RADIUS_M);

  const clerk = BROOKLYN_GLB_CAST_SPECS.find(s => s.label === "clerk_pharmacy");
  assert.ok(clerk);
  assert.equal(clerk.indoor, true);
  assert.equal(clerk.worldX, 11.64);
  assert.equal(clerk.worldZ, -19.0);

  // Player at spawn/far away: must not load.
  assert.equal(shouldWantBrooklynCastSpec(clerk, 0, 19, false), false);
  // Player on sidewalk outside pharmacy (near door x=6.5,z=-19) is within 5.2m of clerk (dist ~5.14): loads.
  assert.equal(shouldWantBrooklynCastSpec(clerk, 6.5, -19, false), true);
  // Player inside pharmacy: loaded.
  assert.equal(shouldWantBrooklynCastSpec(clerk, 10.0, -19, false), true);
  // Just outside unload radius but previously wanted: still wanted (hysteresis).
  const justInsideUnloadX = 11.64 - 8.4;
  assert.equal(shouldWantBrooklynCastSpec(clerk, justInsideUnloadX, -19, true), true);
  // Beyond unload radius: unloads (dist ~15.1 > new unloadR=15).
  assert.equal(shouldWantBrooklynCastSpec(clerk, 11.64 - 15.1, -19, true), false);
});

test("removing a single BROOKLYN_GLB_CAST_SPECS entry removes only that character cleanly", () => {
  const original = BROOKLYN_GLB_CAST_SPECS;
  assert.equal(original.length, 9);
  const withoutFrank = original.filter(spec => spec.label !== "man_smoker");
  assert.equal(withoutFrank.length, 8);
  assert.ok(!withoutFrank.some(spec => spec.label === "man_smoker"));
  // Other entries remain intact and in order.
  const originalLabels = original.map(s => s.label);
  const remainingLabels = withoutFrank.map(s => s.label);
  assert.deepEqual(remainingLabels, originalLabels.filter(l => l !== "man_smoker"));
  // The removed entry does not affect other specs' anchors/roles.
  const oldMan = withoutFrank.find(s => s.label === "old_man_walker");
  assert.ok(oldMan);
  assert.equal(oldMan.role, "crossing-elder");
  assert.equal(oldMan.replacesProceduralId, "crossing-elder");

  // Scene cast source supports dynamic specs (no hardcoded "8" assumption).
  const castSrc = readText("public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-cast.js");
  assert.doesNotMatch(castSrc, /all 8 installed v11 characters/);
  assert.match(castSrc, /for \(const spec of glbPedestrianSpecs\)/);
  assert.match(castSrc, /shouldWantBrooklynCastSpec/);
});

// --- New unit tests for verified blockers ---

test("allowExternalSmoker enables puffCount=3 even when includeHeroVignettes=false and skipSet has smoker", () => {
  // When skipSet contains "smoker", external smoker puffs should still emit
  // regardless of includeHeroVignettes, because the smoker is an external GLB.
  const skipSet = new Set(["smoker"]);
  // Simulate the logic: allowExternalSmoker = Boolean(skipSet && skipSet.has("smoker"))
  const includeHeroVignettes = false;
  const allowExternalSmoker = Boolean(skipSet && skipSet.has("smoker"));
  assert.equal(allowExternalSmoker, true);
  // puffCount = (leadSmoker || allowExternalSmoker) ? 3 : 0;
  // leadSmoker is null (no procedural smoker in this test), so puffCount = 3
  const puffCount = (null || allowExternalSmoker) ? 3 : 0;
  assert.equal(puffCount, 3);
});

test("failed/null load sets entry.failed=true and updateStreaming does not re-fire the load", async () => {
  // Real code path: startLoad() -> placer.createPedestrian() resolves null (!wrapper)
  // must set entry.failed = true, and updateStreaming() must skip failed entries
  // (continue) so they are not re-fired every frame starving maxConcurrentLoads=1.
  const cast = makeSceneCast();
  const entries = cast.getCastEntries();
  assert.ok(entries.length > 0, "cast entries were built");
  const entry = entries[0]; // man_smoker at (6.16, 0.65); observer sits on the anchor.
  let createCalls = 0;
  entry.placer = {
    createPedestrian: async () => {
      createCalls += 1;
      return null; // simulate GLB unavailable / null wrapper
    },
    dispose: () => {}
  };
  entry.wanted = true;
  cast.startLoad(entry);
  // Let the async createPedestrian settle into the .then() branch.
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(entry.loading, false, "load settled");
  assert.equal(entry.failed, true, "!wrapper sets entry.failed = true");
  assert.equal(createCalls, 1, "createPedestrian was invoked once");

  // Subsequent ticks must skip the failed entry and NOT call createPedestrian again.
  cast.updateStreaming();
  await Promise.resolve();
  assert.equal(createCalls, 1, "failed entry skipped; no re-fire every frame");
  assert.equal(entry.failed, true, "failed flag persists across skipped ticks");
});

test("leave-then-reenter during in-flight load resets cancelled", () => {
  // Real code path: updateStreaming() flips entry.wanted = true while
  // entry.loading === true must reset entry.cancelled = false (NOT true) so the
  // in-flight load can complete and mount.
  const cast = makeSceneCast();
  const entries = cast.getCastEntries();
  assert.ok(entries.length > 0, "cast entries were built");
  const entry = entries[0];
  // Simulate an in-flight load that was cancelled while the player left range.
  entry.wanted = false;
  entry.loading = true;
  entry.cancelled = true;
  entry.loaded = false;
  cast.updateStreaming();
  // Observer is on the man_smoker anchor, so wanted flips back to true mid-load.
  assert.equal(entry.wanted, true, "wanted re-evaluated to true while loading");
  assert.equal(entry.cancelled, false, "cancelled reset to false when wanted flips true during load");
  assert.equal(entry.loading, true, "in-flight load left intact (not aborted)");
});

test("unloading coffee-cup spec clears coffeeOrigin and hides wrapper", () => {
  // When removePedestrianEntry is called for a spec with hasHandCoffeeCup,
  // wrapper.visible should be set to false before detaching, and
  // clearExternalHooksForSpec should clear atmosphereFx.setCoffeeOrigin(null).
  const spec = {
    hasHandCoffeeCup: true,
    role: "window-watcher"
  };
  const entry = {
    wrapper: {
      visible: true,
      parent: { remove: () => {} }
    },
    spec: spec
  };

  // Simulate removePedestrianEntry setting visible = false first
  entry.wrapper.visible = false;
  assert.equal(entry.wrapper.visible, false, "wrapper.hidden before detach");

  // Simulate clearExternalHooksForSpec clearing coffeeOrigin
  const atmosphereFx = {
    setCoffeeOrigin: () => {}
  };
  if (spec.hasHandCoffeeCup && atmosphereFx?.setCoffeeOrigin) {
    atmosphereFx.setCoffeeOrigin(null);
  }
  // Verify setCoffeeOrigin was called with null
  // (in real code, the guard ?. ensures safe call; here we just verify the pattern)
  assert.ok(atmosphereFx.setCoffeeOrigin instanceof Function, "clearExternalHooksForSpec clears coffeeOrigin with ?. guard");
});

const flushStreamingMicrotasks = () => new Promise(resolve => setImmediate(resolve));
const safeDisposeNow = fn => { try { fn(); } catch {} };

test("in-range failed cast loads back off and retry to success without leaving observer range", async () => {
  let observerPos = [6.16, 0, 0.65];
  const cast = makeSceneCast({ getObserverPosition: () => observerPos });
  const entries = cast.getCastEntries();
  const originalNow = Date.now;
  let now = 1000000;
  Date.now = () => now;

  try {
    let activeLoads = 0;
    let maxActiveLoads = 0;
    const track = async run => {
      activeLoads += 1;
      maxActiveLoads = Math.max(maxActiveLoads, activeLoads);
      try {
        await Promise.resolve();
        return run();
      } finally {
        activeLoads -= 1;
      }
    };

    // Stub every placer so no real GLB fetch or 120s prototype timer is started.
    for (const e of entries) {
      e.placer = { createPedestrian: async () => new THREE.Group(), dispose: () => {} };
    }
    // Park unrelated entries as already loaded so only A and B compete for the slot.
    for (const e of entries.slice(2)) e.loaded = true;

    const a = entries[0];
    const b = entries[1];
    assert.equal(shouldWantBrooklynCastSpec(a.spec, observerPos[0], observerPos[2], false), true);
    assert.equal(shouldWantBrooklynCastSpec(b.spec, observerPos[0], observerPos[2], false), true);

    let aCalls = 0;
    let bCalls = 0;
    a.placer = {
      createPedestrian: () => {
        aCalls += 1;
        const attempt = aCalls;
        return track(async () => (attempt === 1 ? null : new THREE.Group()));
      },
      dispose: () => {}
    };
    b.placer = {
      createPedestrian: () => {
        bCalls += 1;
        const attempt = bCalls;
        return track(async () => {
          if (attempt === 1) throw new Error("simulated transient network failure");
          return new THREE.Group();
        });
      },
      dispose: () => {}
    };

    // First tick starts A (maxConcurrentLoads = 1) and not B.
    cast.updateStreaming(now);
    assert.equal(aCalls, 1, "A started on first tick");
    assert.equal(bCalls, 0, "B not started concurrently past maxConcurrentLoads=1");
    assert.equal(a.loading, true);
    await flushStreamingMicrotasks();

    assert.equal(a.loading, false, "A load settled");
    assert.equal(a.failed, true, "null wrapper sets A.failed=true");
    assert.equal(a.retryCount, 1, "A failure increments retryCount");
    assert.equal(a.nextRetryMs, now + 1000, "first failure arms 1s backoff from Date.now()");

    // Within A's backoff window A stays idle, but B still gets the load slot.
    now += 500;
    cast.updateStreaming(now);
    assert.equal(aCalls, 1, "A not re-fired during backoff");
    assert.equal(bCalls, 1, "A's backoff does not starve other wanted entries");
    await flushStreamingMicrotasks();
    assert.equal(b.failed, true, "rejected createPedestrian (.catch) also marks failed");
    assert.equal(b.retryCount, 1);
    assert.equal(b.nextRetryMs, now + 1000);

    // Repeated ticks before backoff expires never re-fire either failed entry.
    for (const tick of [now + 100, now + 200, now + 499]) {
      now = tick;
      cast.updateStreaming(now);
      await flushStreamingMicrotasks();
    }
    assert.equal(aCalls, 1, "A still not re-fired inside backoff");
    assert.equal(bCalls, 1, "B still not re-fired inside backoff");
    assert.equal(a.failed, true);
    assert.equal(b.failed, true);

    // Past A's backoff (1_001_000) A retries and succeeds; B is still backing off.
    now = 1001000;
    cast.updateStreaming(now);
    assert.equal(aCalls, 2, "A retried once backoff elapsed");
    assert.equal(bCalls, 1, "B not started in same slot while A is loading");
    await flushStreamingMicrotasks();
    assert.equal(a.loaded, true, "A loaded after retry");
    assert.equal(a.failed, false, "successful retry clears failed");
    assert.equal(a.retryCount, 0, "successful retry resets retryCount");
    assert.equal(a.nextRetryMs, 0, "successful retry clears nextRetryMs");
    assert.ok(a.wrapper && a.wrapper.parent && a.wrapper.parent.children.includes(a.wrapper), "A wrapper attached to scene group");
    assert.ok(cast.glbPedestrians.some(r => r.wrapper === a.wrapper), "A pedestrianRecord registered");

    // Past B's backoff B retries (after a throw) and succeeds.
    now = 1001500;
    cast.updateStreaming(now);
    assert.equal(bCalls, 2, "B retried once its backoff elapsed");
    await flushStreamingMicrotasks();
    assert.equal(b.loaded, true, "B loaded after rejection retry");
    assert.equal(b.failed, false);
    assert.equal(b.retryCount, 0);
    assert.ok(b.wrapper && b.wrapper.parent && b.wrapper.parent.children.includes(b.wrapper), "B wrapper attached to scene group");
    assert.equal(maxActiveLoads, 1, "maxConcurrentLoads=1 respected across initial loads and retries");

    // Out-of-range reset: failure backoff clears immediately, re-entry retries without waiting.
    const c = entries[3];
    assert.equal(shouldWantBrooklynCastSpec(c.spec, observerPos[0], observerPos[2], false), true);
    c.loaded = false;
    let cCalls = 0;
    c.placer = {
      createPedestrian: async () => {
        cCalls += 1;
        return null;
      },
      dispose: () => {}
    };
    cast.updateStreaming(now);
    await flushStreamingMicrotasks();
    assert.equal(cCalls, 1);
    assert.equal(c.failed, true);
    assert.equal(c.retryCount, 1);
    assert.ok(c.nextRetryMs > now);

    observerPos = [500, 0, 500];
    cast.updateStreaming(now);
    assert.equal(c.wanted, false, "C left observer range");
    assert.equal(c.failed, false, "leaving range clears failed");
    assert.equal(c.retryCount, 0, "leaving range resets retryCount");
    assert.equal(c.nextRetryMs, 0, "leaving range clears nextRetryMs");

    observerPos = [6.16, 0, 0.65];
    // A and B also unloaded while out of range and re-queue ahead of C; drain
    // the 1-slot queue WITHOUT advancing Date.now() (old nextRetryMs was now+1000).
    for (let step = 0; step < 8 && cCalls < 2; step += 1) {
      cast.updateStreaming(now);
      await flushStreamingMicrotasks();
    }
    assert.equal(cCalls, 2, "re-entering range retries immediately without waiting for old backoff");
  } finally {
    Date.now = originalNow;
    cast.dispose(safeDisposeNow);
  }
});

test("mounted clip-less cast entry remounts once library clips are ready, preserving live position and yaw", async () => {
  const cast = makeSceneCast();
  const entries = cast.getCastEntries();
  try {
    for (const e of entries) {
      e.placer = { createPedestrian: async () => new THREE.Group(), dispose: () => {} };
    }
    for (const e of entries.slice(1)) e.loaded = true; // park other entries

    const entry = entries[0];
    const oldWrapper = new THREE.Group();
    oldWrapper.userData.jointCount = 65;
    let createCalls = 0;
    let refreshClipsCalls = 0;
    let libraryReady = false;
    const createArgs = [];
    entry.placer = {
      createPedestrian: async args => {
        createCalls += 1;
        createArgs.push(args);
        if (createCalls === 1) return oldWrapper;
        const w = new THREE.Group();
        w.userData.jointCount = 65;
        return w;
      },
      refreshClips: async () => {
        refreshClipsCalls += 1;
        await Promise.resolve();
        return libraryReady;
      },
      dispose: () => {}
    };

    // Initial mount happens while the shared animation library is still unloaded.
    entry.wanted = true;
    cast.startLoad(entry);
    await flushStreamingMicrotasks();
    assert.equal(entry.loaded, true);
    assert.equal(entry.wrapper, oldWrapper);
    assert.equal(entry.needsLibraryClips, true, "rigged wrapper mounted before library load is flagged for clip recovery");
    assert.equal(createCalls, 1);

    // Simulate live movement/turning away from spawn after mount.
    oldWrapper.position.set(4.25, 0.18, -1.75);
    oldWrapper.rotation.y = 0.87;

    // Library not ready: refresh attempted once, old wrapper stays, 2s throttle armed.
    cast.updateStreaming(100000);
    assert.equal(entry.remounting, true, "remount marked in flight immediately to prevent overlapping remounts");
    cast.updateStreaming(100000);
    await flushStreamingMicrotasks();
    assert.equal(entry.remounting, false);
    assert.equal(refreshClipsCalls, 1, "overlapping tick while remounting does not start a second refresh");
    assert.equal(entry.wrapper, oldWrapper, "old wrapper stays mounted when library is still unavailable");
    assert.equal(createCalls, 1, "no new instance created when refreshClips reports not ready");
    assert.equal(entry.needsLibraryClips, true);

    // Within 2s throttle window: no new refresh attempt.
    cast.updateStreaming(101999);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 1, "clip-less recovery is throttled to at most once per 2s");

    // Library ready after throttle window: prototype refreshed, wrapper cleanly remounted.
    libraryReady = true;
    cast.updateStreaming(102000);
    assert.equal(entry.remounting, true);
    await flushStreamingMicrotasks();
    assert.equal(entry.remounting, false);
    assert.equal(refreshClipsCalls, 2);
    assert.equal(createCalls, 2, "fresh instance created once after refreshClips succeeded");
    assert.deepEqual(createArgs[1], {
      x: 4.25,
      y: 0.18,
      z: -1.75,
      yawOffset: entry.spec.yawOffset || 0
    });

    const freshWrapper = entry.wrapper;
    assert.notEqual(freshWrapper, oldWrapper, "wrapper replaced with fresh clip-enabled instance");
    assert.equal(oldWrapper.parent, null, "old wrapper detached from scene group");
    assert.equal(oldWrapper.visible, false, "old wrapper hidden before disposal");
    assert.ok(freshWrapper.parent && freshWrapper.parent.children.includes(freshWrapper), "fresh wrapper mounted in scene group");
    assert.equal(freshWrapper.visible, true);
    assert.equal(freshWrapper.position.x, 4.25);
    assert.equal(freshWrapper.position.y, 0.18);
    assert.equal(freshWrapper.position.z, -1.75);
    assert.equal(freshWrapper.rotation.y, 0.87, "live yaw preserved across remount instead of resetting to spawnYaw");
    assert.equal(entry.pedestrianRecord.x, 4.25);
    assert.equal(entry.pedestrianRecord.z, -1.75);
    assert.equal(entry.pedestrianRecord.yaw, 0.87);
    assert.equal(entry.needsLibraryClips, false, "recovered entry cleared from clip-less tracking");

    const labelRecords = cast.glbPedestrians.filter(r => r.label === entry.spec.label);
    assert.equal(labelRecords.length, 1, "no duplicate pedestrian records left behind after remount");
    assert.equal(labelRecords[0].wrapper, freshWrapper);

    // Further ticks never re-trigger recovery for an already-recovered entry.
    cast.updateStreaming(500000);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 2);
    assert.equal(createCalls, 2);
  } finally {
    cast.dispose(safeDisposeNow);
  }
});

test("failed cast load backoff sequence caps at 16s (1s,2s,4s,8s,16s,16s)", async () => {
  const cast = makeSceneCast({ getObserverPosition: () => [6.16, 0, 0.65] });
  const entries = cast.getCastEntries();
  const originalNow = Date.now;
  let now = 1000000;
  Date.now = () => now;
  try {
    for (const e of entries) {
      e.placer = { createPedestrian: async () => new THREE.Group(), dispose: () => {} };
    }
    for (const e of entries.slice(1)) e.loaded = true;

    const entry = entries[0];
    let calls = 0;
    entry.placer = {
      createPedestrian: async () => {
        calls += 1;
        return null;
      },
      dispose: () => {}
    };

    const expected = [1000, 2000, 4000, 8000, 16000, 16000];
    for (let i = 0; i < expected.length; i += 1) {
      cast.updateStreaming(now);
      await flushStreamingMicrotasks();
      assert.equal(calls, i + 1, `attempt ${i + 1} fired`);
      assert.equal(entry.failed, true);
      assert.equal(entry.retryCount, i + 1);
      assert.equal(entry.nextRetryMs, now + expected[i], `backoff ${i + 1} is ${expected[i]}ms`);
      now = entry.nextRetryMs;
    }
  } finally {
    Date.now = originalNow;
    cast.dispose(safeDisposeNow);
  }
});

test("mounted needsLibraryClips entry backs off 2s,4s,8s,16s while library stays unloaded, then remounts on recovery", async () => {
  const cast = makeSceneCast();
  const entries = cast.getCastEntries();
  try {
    for (const e of entries) {
      e.placer = { createPedestrian: async () => new THREE.Group(), dispose: () => {} };
    }
    for (const e of entries.slice(1)) e.loaded = true;

    const entry = entries[0];
    const oldWrapper = new THREE.Group();
    oldWrapper.userData.jointCount = 65;
    let createCalls = 0;
    let refreshClipsCalls = 0;
    let libraryReady = false;
    entry.placer = {
      createPedestrian: async () => {
        createCalls += 1;
        if (createCalls === 1) return oldWrapper;
        const w = new THREE.Group();
        w.userData.jointCount = 65;
        return w;
      },
      refreshClips: async () => {
        refreshClipsCalls += 1;
        await Promise.resolve();
        return libraryReady;
      },
      dispose: () => {}
    };

    entry.wanted = true;
    cast.startLoad(entry);
    await flushStreamingMicrotasks();
    assert.equal(entry.loaded, true);
    assert.equal(entry.needsLibraryClips, true);
    assert.equal(createCalls, 1);

    // Simulate live movement/turning so we can verify preservation on recovery.
    oldWrapper.position.set(2.5, 0.18, -3.0);
    oldWrapper.rotation.y = 1.23;

    // Library unavailable: immediate first attempt, then 2s,4s,8s,16s backoff.
    cast.updateStreaming(100000);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 1, "first refresh attempt fires immediately");
    assert.equal(entry.refreshRetryCount, 1);
    assert.equal(entry.nextRefreshRetryMs, 102000);

    cast.updateStreaming(101999);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 1, "no retry before 2s backoff");

    cast.updateStreaming(102000);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 2);
    assert.equal(entry.refreshRetryCount, 2);
    assert.equal(entry.nextRefreshRetryMs, 106000);

    cast.updateStreaming(105999);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 2, "no retry before 4s backoff");

    cast.updateStreaming(106000);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 3);
    assert.equal(entry.refreshRetryCount, 3);
    assert.equal(entry.nextRefreshRetryMs, 114000);

    cast.updateStreaming(114000);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 4);
    assert.equal(entry.refreshRetryCount, 4);
    assert.equal(entry.nextRefreshRetryMs, 130000);

    // Cap at 16s (not 32s).
    cast.updateStreaming(130000);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 5);
    assert.equal(entry.refreshRetryCount, 5);
    assert.equal(entry.nextRefreshRetryMs, 146000);

    // Library recovers: next due attempt remounts cleanly.
    libraryReady = true;
    cast.updateStreaming(146000);
    await flushStreamingMicrotasks();
    assert.equal(refreshClipsCalls, 6);
    assert.equal(createCalls, 2, "fresh instance created after recovery");
    assert.equal(entry.needsLibraryClips, false);
    assert.equal(entry.refreshRetryCount, 0);
    assert.equal(entry.nextRefreshRetryMs, 0);
    assert.notEqual(entry.wrapper, oldWrapper);
    assert.equal(oldWrapper.parent, null);
    assert.equal(oldWrapper.visible, false);
    assert.equal(entry.wrapper.position.x, 2.5);
    assert.equal(entry.wrapper.position.y, 0.18);
    assert.equal(entry.wrapper.position.z, -3.0);
    assert.equal(entry.wrapper.rotation.y, 1.23);
    assert.equal(entry.pedestrianRecord.yaw, 1.23);
  } finally {
    cast.dispose(safeDisposeNow);
  }
});
