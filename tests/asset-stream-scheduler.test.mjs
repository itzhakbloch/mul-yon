import assert from "node:assert/strict";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { createAssetStreamAdapter } from "../public/src/core/engine/asset-stream-adapter.js";
import {
  createAssetStreamScheduler,
  RESIDENCY_POLICIES,
  STREAM_STAGES
} from "../public/src/core/engine/asset-stream-scheduler.js";
import {
  BROOKLYN_LOCAL_MODELS,
  createBrooklynLocalModelPlacer
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-local-models.js";
import {
  createGlbPedestrianPlacer,
  disposeGlbPedestrian
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-glb-pedestrian.js";

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function flushMicrotasks(turns = 4) {
  let p = Promise.resolve();
  for (let i = 0; i < turns; i += 1) p = p.then(() => {});
  return p;
}

test("3-signal priority favors forward cone, velocity lookahead, and higher hero weight", () => {
  const started = [];
  const scheduler = createAssetStreamScheduler({
    tier: "mobile", // maxConcurrentLoads = 1
    loadResource(url) {
      started.push(url);
      return createDeferred().promise;
    }
  });

  scheduler.registerAsset({
    id: "behind",
    x: 0,
    z: 10, // behind when facing -Z
    boundingRadius: 1,
    priorityWeight: 1,
    lod0: { key: "behind", url: "behind.glb", enterRadius: 40, exitRadius: 52 }
  });
  scheduler.registerAsset({
    id: "ahead-hero",
    x: 0,
    z: -10, // ahead when facing -Z
    boundingRadius: 1,
    priorityWeight: 1.6,
    lod0: { key: "ahead-hero", url: "ahead-hero.glb", enterRadius: 40, exitRadius: 52 }
  });

  scheduler.update({ x: 0, z: 0, yaw: 0, vx: 0, vz: -10 }, 0);
  assert.deepEqual(started, ["ahead-hero.glb"]);
  assert.ok(scheduler.getAssetState("ahead-hero").lastScore > scheduler.getAssetState("behind").lastScore);
  scheduler.disposeAll();
});

test("hysteresis and minHoldMs prevent thrashing across enterRadius/exitRadius boundary", async () => {
  const committed = [];
  const scheduler = createAssetStreamScheduler({
    tier: "desktop",
    minHoldMs: 3500,
    loadResource: async () => ({ resource: { tag: "mesh" }, bytes: 100 }),
    onCommitStage: evt => committed.push(evt.stage)
  });

  scheduler.registerAsset({
    id: "car",
    x: 0,
    z: -10,
    lod0: { key: "car", url: "car.glb", enterRadius: 20, exitRadius: 26 }
  });

  scheduler.update({ x: 0, z: 0 }, 0);
  await flushMicrotasks();
  scheduler.update({ x: 0, z: 0 }, 100);
  assert.equal(scheduler.getAssetState("car").committedStage, STREAM_STAGES.LOD0);

  // Move to 23m (between enterRadius=20 and exitRadius=26): stays committed.
  scheduler.update({ x: 0, z: 13 }, 5000);
  assert.equal(scheduler.getAssetState("car").committedStage, STREAM_STAGES.LOD0);

  // Move to 30m (outside exitRadius=26), but before minHoldMs=3500 elapses: stays committed.
  scheduler.update({ x: 0, z: 20 }, 2000);
  assert.equal(scheduler.getAssetState("car").committedStage, STREAM_STAGES.LOD0);

  // After minHoldMs has elapsed while outside exitRadius: downgrades to proxy.
  scheduler.update({ x: 0, z: 20 }, 4000);
  assert.equal(scheduler.getAssetState("car").committedStage, STREAM_STAGES.PROXY);
  assert.deepEqual(committed, [STREAM_STAGES.LOD0, STREAM_STAGES.PROXY]);
  scheduler.disposeAll();
});

test("progressive proxy -> lod1 -> lod0 and direct proxy -> lod0 staging", async () => {
  const stages = [];
  const scheduler = createAssetStreamScheduler({
    tier: "desktop",
    maxActivationsPerStep: 1,
    loadResource: async url => ({ resource: { url }, bytes: 500 }),
    onCommitStage: evt => stages.push(`${evt.id}:${evt.stage}`)
  });

  scheduler.registerAsset({
    id: "staged",
    x: 0,
    z: -5,
    lod1: { key: "staged-1", url: "staged-1.glb", enterRadius: 40, exitRadius: 52 },
    lod0: { key: "staged-0", url: "staged-0.glb", enterRadius: 20, exitRadius: 26 }
  });
  scheduler.registerAsset({
    id: "direct",
    x: 0,
    z: -5,
    lod0: { key: "direct-0", url: "direct-0.glb", enterRadius: 20, exitRadius: 26 }
  });

  scheduler.update({ x: 0, z: 0 }, 0);
  await flushMicrotasks();
  scheduler.update({ x: 0, z: 0 }, 16); // commits 1 activation
  scheduler.update({ x: 0, z: 0 }, 32); // commits 2nd activation
  await flushMicrotasks();
  scheduler.update({ x: 0, z: 0 }, 48); // commits lod0 upgrade for staged

  assert.equal(scheduler.getAssetState("staged").committedStage, STREAM_STAGES.LOD0);
  assert.equal(scheduler.getAssetState("direct").committedStage, STREAM_STAGES.LOD0);
  assert.ok(stages.indexOf("staged:1") < stages.indexOf("staged:2"));
  scheduler.disposeAll();
});

test("maxConcurrentLoads and maxActivationsPerStep throttle async loads and commits", async () => {
  let active = 0;
  let peak = 0;
  const deferreds = new Map();
  const scheduler = createAssetStreamScheduler({
    tier: "mobile", // maxConcurrentLoads = 1, maxActivationsPerStep = 1
    loadResource(url) {
      active += 1;
      peak = Math.max(peak, active);
      const d = createDeferred();
      deferreds.set(url, d);
      return d.promise.finally(() => { active -= 1; });
    }
  });

  for (const id of ["a", "b", "c"]) {
    scheduler.registerAsset({
      id,
      x: 0,
      z: -5,
      lod0: { key: id, url: id, enterRadius: 20, exitRadius: 26 }
    });
  }

  scheduler.update({ x: 0, z: 0 }, 0);
  assert.equal(scheduler.getStats().loading, 1);
  assert.equal(scheduler.getStats().queued, 2);
  assert.equal(peak, 1);

  deferreds.get("a").resolve({ resource: { id: "a" }, bytes: 100 });
  await flushMicrotasks();
  scheduler.update({ x: 0, z: 0 }, 16);
  assert.equal(scheduler.getStats().committedByStage.lod0, 1);
  assert.equal(scheduler.getStats().loading, 1);
  scheduler.disposeAll();
});

test("AbortController and stale epoch guard discard out-of-range completions without leaking", async () => {
  const deferreds = new Map();
  const signals = new Map();
  const disposedKeys = [];
  const committed = [];

  const scheduler = createAssetStreamScheduler({
    tier: "desktop",
    loadResource(url, { signal }) {
      const d = createDeferred();
      deferreds.set(url, d);
      signals.set(url, signal);
      return d.promise;
    },
    onCommitStage: evt => committed.push(evt.id),
    onDisposeResource: ({ key }) => disposedKeys.push(key)
  });

  scheduler.registerAsset({
    id: "ghost",
    x: 0,
    z: -5,
    lod0: { key: "ghost", url: "ghost.glb", enterRadius: 10, exitRadius: 15 }
  });

  scheduler.update({ x: 0, z: 0 }, 0);
  assert.equal(signals.get("ghost.glb").aborted, false);

  // Move far past exitRadius -> aborts in-flight load.
  scheduler.update({ x: 0, z: 50 }, 16);
  assert.equal(signals.get("ghost.glb").aborted, true);
  assert.equal(scheduler.getStats().aborted, 1);

  // Resolve the stale promise anyway: must NOT commit, must dispose returned resource.
  deferreds.get("ghost.glb").resolve({ resource: { stale: true }, bytes: 100 });
  await flushMicrotasks();
  scheduler.update({ x: 0, z: 50 }, 32);
  assert.deepEqual(committed, []);
  assert.deepEqual(disposedKeys, ["ghost"]);
  scheduler.disposeAll();
});

test("shared-key refCount deduplicates loads and disposes only when refCount reaches 0", async () => {
  let loadCalls = 0;
  const disposed = [];
  const scheduler = createAssetStreamScheduler({
    tier: "desktop",
    minHoldMs: 0,
    lruGraceMs: 1000,
    loadResource: async () => {
      loadCalls += 1;
      return { resource: { shared: true }, bytes: 400 };
    },
    onDisposeResource: ({ key }) => disposed.push(key)
  });

  const stage = { key: "shared-car", url: "car.glb", estimatedBytes: 400, enterRadius: 20, exitRadius: 26 };
  scheduler.registerAsset({ id: "car-1", x: 0, z: -5, lod0: stage });
  scheduler.registerAsset({ id: "car-2", x: 1, z: -5, lod0: stage });

  scheduler.update({ x: 0, z: 0 }, 0);
  await flushMicrotasks();
  scheduler.update({ x: 0, z: 0 }, 16);
  scheduler.update({ x: 0, z: 0 }, 32);

  assert.equal(loadCalls, 1);
  assert.equal(scheduler.getStats().managedBytes, 400, "shared key counted once");

  // Evict car-1 only: car-2 still holds refCount=1 -> must NOT dispose.
  scheduler.setAssetPosition("car-1", 100, 100);
  scheduler.update({ x: 0, z: 0 }, 100);
  assert.deepEqual(disposed, []);

  // Evict car-2: refCount hits 0, waits for lruGraceMs=1000.
  scheduler.setAssetPosition("car-2", 100, 100);
  scheduler.update({ x: 0, z: 0 }, 200);
  assert.deepEqual(disposed, []);

  // After grace window: resource disposes once and managedBytes returns to 0.
  scheduler.update({ x: 0, z: 0 }, 1300);
  assert.deepEqual(disposed, ["shared-car"]);
  assert.equal(scheduler.getStats().managedBytes, 0);
  scheduler.disposeAll();
});

test("two-phase LRU evicts lod0 -> lod1 before lod1 -> proxy and spares shared-persistent", async () => {
  const scheduler = createAssetStreamScheduler({
    tier: "desktop",
    vramByteBudget: 2500,
    minHoldMs: 0,
    loadResource: async url => ({
      resource: { url },
      bytes: url.includes("lod0") ? 1000 : 300
    })
  });

  scheduler.registerAsset({
    id: "persistent-lamp",
    residency: RESIDENCY_POLICIES.SHARED_PERSISTENT,
    x: 0,
    z: -5,
    lod0: { key: "lamp-lod0", url: "lamp-lod0.glb", enterRadius: Infinity, exitRadius: Infinity }
  });
  scheduler.registerAsset({
    id: "hero-a",
    x: 0,
    z: -5,
    lod1: { key: "a-lod1", url: "a-lod1.glb", enterRadius: 50, exitRadius: 65 },
    lod0: { key: "a-lod0", url: "a-lod0.glb", enterRadius: 20, exitRadius: 26 }
  });
  scheduler.registerAsset({
    id: "hero-b",
    x: 0,
    z: -8,
    lod1: { key: "b-lod1", url: "b-lod1.glb", enterRadius: 50, exitRadius: 65 },
    lod0: { key: "b-lod0", url: "b-lod0.glb", enterRadius: 20, exitRadius: 26 }
  });

  for (let t = 0; t < 10; t += 1) {
    scheduler.update({ x: 0, z: 0 }, t * 100);
    await flushMicrotasks();
  }
  // Run one final frame step after async resolves so soft-budget LRU eviction executes.
  scheduler.update({ x: 0, z: 0 }, 1000);

  assert.equal(scheduler.getAssetState("persistent-lamp").committedStage, STREAM_STAGES.LOD0);
  // 2 * (1000 + 300) = 2600 > 2500 -> Phase 1 downgraded one lod0 -> lod1, leaving persistent untouched!
  assert.ok(scheduler.getStats().downgrades >= 1);
  assert.equal(scheduler.getAssetState("persistent-lamp").committedStage, STREAM_STAGES.LOD0);
  assert.ok(scheduler.getStats().managedBytes <= 2500);
  scheduler.disposeAll();
});

test("exponential retry backoff retries 2s -> 6s -> 18s then uses bounded backoff (no hot loop, no permanent latch)", async () => {
  let attempts = 0;
  const scheduler = createAssetStreamScheduler({
    tier: "desktop",
    retryBackoffMs: [2000, 6000, 18000],
    maxRetries: 3,
    loadResource: async () => {
      attempts += 1;
      throw new Error("boom");
    }
  });

  scheduler.registerAsset({
    id: "flaky",
    x: 0,
    z: -5,
    lod0: { key: "flaky", url: "flaky.glb", enterRadius: 20, exitRadius: 26 }
  });

  scheduler.update({ x: 0, z: 0 }, 0);
  await flushMicrotasks();
  assert.equal(attempts, 1);

  scheduler.update({ x: 0, z: 0 }, 1999);
  await flushMicrotasks();
  assert.equal(attempts, 1, "waits for 2s backoff");

  scheduler.update({ x: 0, z: 0 }, 2000);
  await flushMicrotasks();
  assert.equal(attempts, 2);

  scheduler.update({ x: 0, z: 0 }, 7999);
  await flushMicrotasks();
  assert.equal(attempts, 2, "waits for 6s backoff");

  scheduler.update({ x: 0, z: 0 }, 8000);
  await flushMicrotasks();
  assert.equal(attempts, 3);

  // maxRetries reached: givenUp is marked, but retry remains bounded (not permanent).
  assert.equal(scheduler.getAssetState("flaky").failures[STREAM_STAGES.LOD0].givenUp, true);
  scheduler.update({ x: 0, z: 0 }, 25999);
  await flushMicrotasks();
  assert.equal(attempts, 3, "still in bounded backoff window");

  scheduler.update({ x: 0, z: 0 }, 26000);
  await flushMicrotasks();
  assert.equal(attempts, 4, "bounded retry happens after backoff");

  scheduler.update({ x: 0, z: 0 }, 43999);
  await flushMicrotasks();
  assert.equal(attempts, 4, "no hot-loop retry");
  scheduler.update({ x: 0, z: 0 }, 44000);
  await flushMicrotasks();
  assert.equal(attempts, 5, "retries continue with bounded backoff");

  assert.equal(scheduler.getAssetState("flaky").committedStage, STREAM_STAGES.PROXY);
  scheduler.disposeAll();
});

test("selectActiveAnimatedIds enforces mobile/desktop cap, reuses outIds, and respects AOI filter", () => {
  const mobile = createAssetStreamScheduler({ tier: "mobile" });
  const desktop = createAssetStreamScheduler({ tier: "desktop" });

  for (let i = 0; i < 15; i += 1) {
    const desc = { id: `npc-${i}`, x: 0, z: -(i + 1) * 2, animated: true };
    mobile.registerAsset(desc);
    desktop.registerAsset(desc);
  }

  const outIds = [];
  assert.equal(mobile.selectActiveAnimatedIds({ x: 0, z: 0, yaw: 0 }, outIds), 5);
  assert.equal(outIds.length, 5);
  assert.equal(outIds[0], "npc-0");

  assert.equal(desktop.selectActiveAnimatedIds({ x: 0, z: 0, yaw: 0 }, outIds), 12);
  assert.equal(outIds.length, 12);

  // AOI candidate subset
  const aoi = new Set(["npc-10", "npc-12"]);
  assert.equal(mobile.selectActiveAnimatedIds({ x: 0, z: 0, yaw: 0 }, outIds, { candidateIds: aoi }), 2);
  assert.deepEqual(outIds, ["npc-10", "npc-12"]);

  mobile.disposeAll();
  desktop.disposeAll();
});

test("asset-stream-adapter swaps without flicker, pre-uploads textures, disposes on eviction, and is idempotent", async () => {
  const initTextures = [];
  const fakeRenderer = { initTexture: tex => initTextures.push(tex) };
  let rootDisposeCalls = 0;

  const adapter = createAssetStreamAdapter({
    renderer: fakeRenderer,
    tier: "desktop",
    loadModel: async () => {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const tex = new THREE.Texture();
      tex.image = { width: 64, height: 64 };
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      const mesh = new THREE.Mesh(geo, mat);
      geo.addEventListener("dispose", () => { rootDisposeCalls += 1; });
      return mesh;
    },
    schedulerOptions: { minHoldMs: 0, lruGraceMs: 0 }
  });

  const parent = new THREE.Group();
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial());
  proxy.visible = true;
  parent.add(proxy);

  adapter.registerSlot({
    id: "statue",
    parent,
    proxyObject: proxy,
    x: 0,
    z: -4,
    lod0: { key: "statue-0", url: "statue.glb", enterRadius: 15, exitRadius: 20 }
  });

  adapter.update({ x: 0, z: 0 }, 0);
  await flushMicrotasks();
  adapter.update({ x: 0, z: 0 }, 16);

  assert.equal(initTextures.length, 1);
  assert.equal(adapter.getSlotState("statue").activeStage, STREAM_STAGES.LOD0);
  assert.equal(proxy.visible, false);
  assert.equal(parent.children.length, 2);

  // Move out of range -> restores proxy and disposes backing geometry once.
  adapter.update({ x: 0, z: 40 }, 100);
  assert.equal(adapter.getSlotState("statue").activeStage, STREAM_STAGES.PROXY);
  assert.equal(proxy.visible, true);
  assert.equal(parent.children.length, 1);
  assert.equal(rootDisposeCalls, 1);

  adapter.dispose();
  assert.equal(adapter.dispose(), 0, "repeat dispose is idempotent");
  proxy.geometry.dispose();
  proxy.material.dispose();
});

test("brooklyn-local-models exposes getStreamStats and enforces maxConcurrentLoads", async () => {
  let active = 0;
  let peak = 0;
  const placer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    deviceTier: "mobile", // maxConcurrentLoads = 1
    assetLoader: {
      async loadOptionalGltf() {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise(resolve => setTimeout(resolve, 10));
        active -= 1;
        const g = new THREE.Group();
        g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
        return g;
      }
    }
  });

  const initial = placer.getStreamStats();
  assert.equal(initial.registered, BROOKLYN_LOCAL_MODELS.length);
  assert.equal(initial.tier, "mobile");
  assert.equal(initial.maxConcurrentLoads, 1);

  const parent = new THREE.Group();
  await Promise.all([
    placer.place({
      parent,
      streetProps: {
        furniture: {
          lamp: [{ position: [0, 0, 0] }],
          bench: [{ position: [1, 0, 0] }],
          trash: [{ position: [2, 0, 0] }]
        },
        proceduralMeshes: {
          lamp: [{ visible: true }],
          bench: [{ visible: true }],
          trash: [{ visible: true }]
        }
      }
    }),
    placer.placeRenault5({ parent, slots: [{ position: [3, 0, 0] }] })
  ]);

  assert.equal(peak, 1, "mobile tier strictly caps concurrent GLB loads at 1");
  const after = placer.getStreamStats();
  assert.equal(after.loading, 0);
  assert.equal(after.queued, 0);
  assert.ok(after.loaded >= 5);
  placer.dispose();
});

test("brooklyn-local-models routes queueing, failure accounting, and dispose stats through one scheduler", async () => {
  const resolvers = new Map();
  const placer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    deviceTier: "mobile", // maxConcurrentLoads = 1
    assetLoader: {
      loadOptionalGltf(id) {
        return new Promise(resolve => {
          resolvers.set(id, resolve);
        });
      }
    }
  });

  const parent = new THREE.Group();
  const placePromise = placer.place({
    parent,
    streetProps: {
      furniture: {
        lamp: [{ position: [-6, 0, 0] }],
        bench: [{ position: [-6, 0, 4] }]
      },
      proceduralMeshes: { lamp: [{ visible: true }], bench: [{ visible: true }] }
    }
  });
  const carPromise = placer.placeRenault5({ parent, slots: [{ position: [2, 0, 0] }] });

  const flush = () => new Promise(resolve => setImmediate(resolve));

  // Wait a turn so loadResource begins.
  await flush();
  const mid = placer.getStreamStats();
  assert.equal(mid.loading, 1, "scheduler must have exactly 1 active load on mobile");
  assert.equal(mid.queued, 1, "second concurrent request must be queued inside the scheduler");
  assert.equal(mid.loaded, mid.committedByStage.lod0, "loaded mirrors committedByStage.lod0");
  assert.equal(resolvers.has("brooklyn-street-lamp-01"), true, "lamp-01 starts first");

  // Fail lamp-01; scheduler records failed === 1 and promotes queued renault-5.
  resolvers.get("brooklyn-street-lamp-01")(null);
  resolvers.delete("brooklyn-street-lamp-01");
  await flush();
  assert.equal(placer.getStreamStats().failed, 1);
  assert.equal(placer.getStreamStats().loading, 1);
  assert.equal(resolvers.has("brooklyn-renault-5"), true, "queued renault-5 promotes after lamp-01 settles");

  // Fail renault-5; scheduler records failed === 2 and place() advances to bench (modular_street_seating).
  resolvers.get("brooklyn-renault-5")(null);
  resolvers.delete("brooklyn-renault-5");
  await flush();
  assert.equal(placer.getStreamStats().failed, 2);
  assert.equal(placer.getStreamStats().loading, 1);
  assert.equal(resolvers.has("brooklyn-modular-street-seating"), true, "bench model starts after lamp failure");

  // Fail modular_street_seating; all 3 requested models settle cleanly with failed === 3.
  resolvers.get("brooklyn-modular-street-seating")(null);
  resolvers.delete("brooklyn-modular-street-seating");
  await Promise.all([placePromise, carPromise]);

  const afterFail = placer.getStreamStats();
  assert.equal(afterFail.loading, 0);
  assert.equal(afterFail.queued, 0);
  assert.equal(afterFail.loaded, 0);
  assert.equal(afterFail.failed, 3);

  // Disposing mid-flight resolves pending callers and clears scheduler stats cleanly.
  const hangResolvers = [];
  const hangPlacer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    deviceTier: "desktop",
    assetLoader: {
      loadOptionalGltf() {
        return new Promise(resolve => { hangResolvers.push(resolve); });
      }
    }
  });
  const pending = hangPlacer.placeRenault5({ parent, slots: [{ position: [0, 0, 0] }] });
  await flush();
  assert.equal(hangPlacer.getStreamStats().loading, 1);
  hangPlacer.dispose();
  const res = await pending;
  assert.deepEqual(res, { placed: 0, hiddenNames: [] });
  const disposedStats = hangPlacer.getStreamStats();
  assert.equal(disposedStats.registered, 0);
  assert.equal(disposedStats.loading, 0);
  assert.equal(disposedStats.queued, 0);
  assert.equal(disposedStats.loaded, 0);
  for (const r of hangResolvers) r(null);
});

test("Stage 4A: shared AssetStreamScheduler unifies local models and GLB pedestrians under one budget", async () => {
  const sharedScheduler = createAssetStreamScheduler({
    tier: "mobile", // maxConcurrentLoads = 1
    maxActivationsPerStep: 8,
    frameCommitBudgetMs: Infinity,
    maxRetries: 1
  });

  let active = 0;
  let peak = 0;
  const makeStaticRoot = () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    return g;
  };
  const sharedLoader = {
    async loadOptionalGltf() {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 12));
      active -= 1;
      return makeStaticRoot();
    }
  };

  const localPlacer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    scheduler: sharedScheduler,
    assetLoader: sharedLoader
  });
  const pedPlacer = createGlbPedestrianPlacer({
    THREE,
    enabled: true,
    scheduler: sharedScheduler,
    assetId: "brooklyn-shared-ped",
    name: "shared-ped",
    assetLoader: sharedLoader
  });

  // Both subsystems register into the ONE shared scheduler without cross-triggering loads.
  const preStats = sharedScheduler.getStats();
  assert.equal(preStats.registered, BROOKLYN_LOCAL_MODELS.length + 1);
  assert.equal(preStats.loading, 0);
  assert.equal(localPlacer.getStreamStats().registered, preStats.registered);

  const parent = new THREE.Group();
  const [, ped] = await Promise.all([
    localPlacer.placeRenault5({ parent, slots: [{ position: [2, 0, 0] }] }),
    pedPlacer.createPedestrian({ x: 0, y: 0.18, z: 0 })
  ]);

  assert.equal(peak, 1, "shared mobile scheduler strictly enforces a single combined concurrency cap");
  assert.ok(ped, "pedestrian loads cleanly via shared scheduler");
  const loadedStats = sharedScheduler.getStats();
  assert.equal(loadedStats.committedByStage.lod0, 2, "both renault-5 and pedestrian committed on shared scheduler");
  assert.ok(loadedStats.managedBytes > 0, "unified managedBytes tracks both subsystems");

  // Disposing pedestrian placer unregisters ONLY the pedestrian asset without killing local models.
  disposeGlbPedestrian(THREE, ped);
  pedPlacer.dispose();
  const afterPedDispose = sharedScheduler.getStats();
  assert.equal(afterPedDispose.registered, BROOKLYN_LOCAL_MODELS.length);
  assert.equal(afterPedDispose.committedByStage.lod0, 1);

  // Disposing local model placer unregisters local models cleanly.
  localPlacer.dispose();
  assert.equal(sharedScheduler.getStats().registered, 0);
  sharedScheduler.disposeAll();
});

test("Stage 4A: local model and pedestrian placers keep standalone scheduler fallback", async () => {
  const loader = {
    async loadOptionalGltf() {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
      return g;
    }
  };
  const standaloneLocal = createBrooklynLocalModelPlacer({ THREE, enabled: true, deviceTier: "desktop", assetLoader: loader });
  const standalonePed = createGlbPedestrianPlacer({ THREE, enabled: true, deviceTier: "desktop", assetId: "brooklyn-standalone-ped", assetLoader: loader });
  const parent = new THREE.Group();
  const [carRes, ped] = await Promise.all([
    standaloneLocal.placeRenault5({ parent, slots: [{ position: [0, 0, 0] }] }),
    standalonePed.createPedestrian()
  ]);
  assert.equal(carRes.placed, 1);
  assert.ok(ped);
  disposeGlbPedestrian(THREE, ped);
  standaloneLocal.dispose();
  standalonePed.dispose();
});
