// Pure headless progressive proximity streaming, LOD, and LRU eviction scheduler.
// Zero Three.js, DOM, or network imports (Node-runnable).
// Uses plain (x, z) coordinates to align cleanly with future spatial-aoi.js feeds.

import { ASSET_CLASS_TARGETS, DEFAULT_DEVICE_TIERS } from "./asset-budget.js";
import { createAssetStreamCache } from "./asset-stream-cache.js";
import {
  chooseProgressiveStage, computeAssetSignal, createObserverScratch,
  desiredStageForAsset, fillObserver, getStageSpec, hasFilterMatch,
  normalizeStageSpec, rankActiveAnimatedIds, RESIDENCY_POLICIES,
  sortRecordsDesc, stageName, STREAM_STAGES
} from "./asset-stream-scoring.js";

export { RESIDENCY_POLICIES, STREAM_STAGES };

export const DEFAULT_SCHEDULER_OPTIONS = Object.freeze({
  tier: "desktop",
  hysteresisFactor: 1.3,
  minHoldMs: 3500,
  lruGraceMs: 5000,
  lookaheadSec: 1.5,
  maxLookaheadMeters: 24,
  forwardConeBoost: 0.45,
  retryBackoffMs: Object.freeze([2000, 6000, 18000]),
  maxRetries: 3
});

const nonNeg = (v, fb) => (Number.isFinite(v) && v >= 0 ? v : fb);
const posInt = (v, fb, min = 1) => (Number.isInteger(v) && v >= min ? v : fb);
const clearLoading = (a) => {
  a.loadingKey = null;
  a.loadingStage = STREAM_STAGES.PROXY;
  a.loadingEpoch = 0;
};
const makeFailure = () => ({ count: 0, givenUp: false, nextRetryMs: 0 });

/**
 * Create a deterministic, allocation-conscious progressive asset stream scheduler.
 */
export function createAssetStreamScheduler(options = {}) {
  const D = DEFAULT_SCHEDULER_OPTIONS;
  const tierName = options.tier === "mobile" || options.tier === "desktop" ? options.tier : D.tier;
  const tier = DEFAULT_DEVICE_TIERS[tierName];

  const vramByteBudget = nonNeg(options.vramByteBudget, tier.vramByteBudget);
  const maxConcurrentLoads = posInt(options.maxConcurrentLoads, tier.maxConcurrentLoads, 1);
  const maxActivationsPerStep = posInt(options.maxActivationsPerStep, tier.maxActivationsPerStep, 1);
  const frameCommitBudgetMs = nonNeg(options.frameCommitBudgetMs, tier.frameCommitBudgetMs);
  const maxActiveSkinnedCharacters = posInt(options.maxActiveSkinnedCharacters, tier.maxActiveSkinnedCharacters, 0);

  const hysteresisFactor = Number.isFinite(options.hysteresisFactor) && options.hysteresisFactor > 1
    ? options.hysteresisFactor : D.hysteresisFactor;
  const minHoldMs = nonNeg(options.minHoldMs, D.minHoldMs);
  const lruGraceMs = nonNeg(options.lruGraceMs, D.lruGraceMs);
  const lookaheadSec = nonNeg(options.lookaheadSec, D.lookaheadSec);
  const maxLookaheadMeters = nonNeg(options.maxLookaheadMeters, D.maxLookaheadMeters);
  const forwardConeBoost = nonNeg(options.forwardConeBoost, D.forwardConeBoost);
  const retryBackoffMs = Array.isArray(options.retryBackoffMs) && options.retryBackoffMs.length > 0
    ? options.retryBackoffMs : D.retryBackoffMs;
  const maxRetries = posInt(options.maxRetries, D.maxRetries, 0);

  const loadResource = typeof options.loadResource === "function" ? options.loadResource : null;
  const onCommitStage = typeof options.onCommitStage === "function" ? options.onCommitStage : null;
  const onDisposeResource = typeof options.onDisposeResource === "function" ? options.onDisposeResource : null;
  const clockMs = typeof options.clockMs === "function" ? options.clockMs : () => Date.now();

  const cacheStore = createAssetStreamCache({ vramByteBudget, lruGraceMs, onCommitStage, onDisposeResource });
  const assets = new Map();
  const pendingActivations = [];
  const loadQueue = [];
  // Reusable scratch buffers to keep update() and selectActiveAnimatedIds() allocation-free.
  const loadCandidates = [];
  const animCandidates = [];
  const observerScratch = createObserverScratch();
  const persistentKeysScratch = new Set();

  function computePersistentBytes() {
    persistentKeysScratch.clear();
    let total = 0;
    for (const asset of assets.values()) {
      if (asset.residency !== RESIDENCY_POLICIES.SHARED_PERSISTENT) continue;
      const key = asset.committedKey;
      if (!key || persistentKeysScratch.has(key)) continue;
      persistentKeysScratch.add(key);
      const entry = cacheStore.get(key);
      if (entry && entry.state === "ready" && Number.isFinite(entry.bytes) && entry.bytes > 0) {
        total += entry.bytes;
      }
    }
    return total;
  }

  let nextEpoch = 1;
  let activeLoads = 0;
  let failedCount = 0;
  let abortedCount = 0;
  let disposed = false;

  function abortLoadingEntry(entry) {
    entry.aborted = true;
    entry.epoch = ++nextEpoch;
    abortedCount += 1;
    try { entry.controller?.abort(); } catch { /* ignore abort errors */ }
  }

  function cancelWaiter(asset) {
    if (!asset.loadingKey) return;
    const key = asset.loadingKey;
    clearLoading(asset);
    cacheStore.removeWaiterIfUnused(key, asset.id, abortLoadingEntry);
  }

  function recordFailure(asset, stage, nowMs) {
    const fail = asset.failures[stage];
    fail.count += 1;
    failedCount += 1;
    const idx = Math.min(Math.max(0, fail.count - 1), retryBackoffMs.length - 1);
    const backoff = retryBackoffMs[idx] ?? 2000;
    if (fail.count >= maxRetries) {
      fail.givenUp = true;
      // Bounded retry with backoff: never hot-loop, never permanent.
      fail.nextRetryMs = nowMs + Math.min(30000, backoff);
      return;
    }
    fail.givenUp = false;
    fail.nextRetryMs = nowMs + backoff;
  }

  function failWaiters(entry, spec, epoch, nowMs) {
    cacheStore.delete(spec.key);
    for (const waiterId of entry.waiters) {
      const waiter = assets.get(waiterId);
      if (waiter && waiter.loadingKey === spec.key && waiter.loadingEpoch === epoch) {
        clearLoading(waiter);
        recordFailure(waiter, spec.stage, nowMs);
      }
    }
    entry.waiters.clear();
  }

  function queueActivation(assetId, stage, key, epoch) {
    for (let i = 0; i < pendingActivations.length; i += 1) {
      const item = pendingActivations[i];
      if (item.assetId === assetId) {
        item.stage = stage;
        item.key = key;
        item.epoch = epoch;
        return;
      }
    }
    pendingActivations.push({ assetId, stage, key, epoch });
  }

  function startLoadForAsset(asset, spec, nowMs) {
    const loaderFn = asset.loadResource || loadResource;
    if (disposed || !loaderFn) return;
    const existing = cacheStore.get(spec.key);
    if (existing && existing.state === "ready") {
      queueActivation(asset.id, spec.stage, spec.key, existing.epoch);
      return;
    }

    const epoch = existing && existing.state === "loading" ? existing.epoch : nextEpoch++;
    asset.loadingKey = spec.key;
    asset.loadingStage = spec.stage;
    asset.loadingEpoch = epoch;
    if (existing && existing.state === "loading") {
      cacheStore.joinLoadingEntry(existing, asset.residency, asset.id);
      return;
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const entry = cacheStore.createLoadingEntry(
      spec, asset.residency, epoch, controller, asset.id, nowMs, asset.onDisposeResource
    );
    activeLoads += 1;

    let promise;
    try {
      promise = Promise.resolve(loaderFn(spec.url, {
        signal: controller ? controller.signal : undefined,
        key: spec.key,
        stage: spec.stage,
        assetId: asset.id
      }));
    } catch (err) {
      promise = Promise.reject(err);
    }

    promise.then(
      result => {
        activeLoads = Math.max(0, activeLoads - 1);
        const current = cacheStore.get(spec.key);
        const stale = disposed || entry.aborted || !current || current !== entry || current.epoch !== epoch;
        const resource = result && typeof result === "object" && "resource" in result ? result.resource : result;
        const measuredBytes = result && typeof result === "object" && Number.isFinite(result.bytes) && result.bytes >= 0
          ? result.bytes : spec.estimatedBytes;
        if (stale || resource === null || resource === undefined) {
          cacheStore.disposeDetachedResource(spec.key, resource, spec.stage, entry.onDisposeResource);
          if (!stale) failWaiters(entry, spec, epoch, nowMs);
          return;
        }
        cacheStore.markEntryReady(entry, resource, measuredBytes, nowMs);
        let anyValidWaiter = false;
        for (const waiterId of entry.waiters) {
          const waiter = assets.get(waiterId);
          if (waiter && waiter.loadingKey === spec.key && waiter.loadingEpoch === epoch) {
            anyValidWaiter = true;
            const f = waiter.failures[spec.stage];
            f.count = 0;
            f.givenUp = false;
            f.nextRetryMs = 0;
            queueActivation(waiterId, spec.stage, spec.key, epoch);
          }
        }
        entry.waiters.clear();
        if (!anyValidWaiter) cacheStore.releaseUnusedReadyEntry(entry, nowMs);
      },
      () => {
        activeLoads = Math.max(0, activeLoads - 1);
        const current = cacheStore.get(spec.key);
        if (disposed || entry.aborted || !current || current !== entry || current.epoch !== epoch) return;
        failWaiters(entry, spec, epoch, nowMs);
      }
    );
  }

  function registerAsset(desc) {
    if (!desc || typeof desc !== "object" || typeof desc.id !== "string" || !desc.id.trim()) {
      throw new Error("asset descriptor requires a non-empty string id");
    }
    const id = desc.id.trim();
    if (assets.has(id)) unregisterAsset(id);
    const residency = desc.residency === RESIDENCY_POLICIES.SHARED_PERSISTENT
      ? RESIDENCY_POLICIES.SHARED_PERSISTENT : RESIDENCY_POLICIES.STREAMABLE;
    const classTarget = typeof desc.assetClass === "string" ? ASSET_CLASS_TARGETS[desc.assetClass] : null;
    const priorityWeight = Number.isFinite(desc.priorityWeight) && desc.priorityWeight > 0
      ? desc.priorityWeight : (classTarget?.priorityWeight || 1.0);
    const asset = {
      id,
      x: Number.isFinite(desc.x) ? desc.x : 0,
      z: Number.isFinite(desc.z) ? desc.z : 0,
      boundingRadius: Number.isFinite(desc.boundingRadius) && desc.boundingRadius > 0 ? desc.boundingRadius : 1,
      priorityWeight,
      residency,
      pinned: Boolean(desc.pinned),
      animated: Boolean(desc.animated),
      loadResource: typeof desc.loadResource === "function" ? desc.loadResource : null,
      onCommitStage: typeof desc.onCommitStage === "function" ? desc.onCommitStage : null,
      onDisposeResource: typeof desc.onDisposeResource === "function" ? desc.onDisposeResource : null,
      stages: {
        lod1: normalizeStageSpec(desc.stages?.lod1 || desc.lod1, STREAM_STAGES.LOD1, hysteresisFactor),
        lod0: normalizeStageSpec(desc.stages?.lod0 || desc.lod0, STREAM_STAGES.LOD0, hysteresisFactor)
      },
      committedStage: STREAM_STAGES.PROXY, committedKey: null,
      loadingStage: STREAM_STAGES.PROXY, loadingKey: null, loadingEpoch: 0,
      lastCommitMs: -Infinity, lastUsedMs: 0,
      lastDistance: Infinity, lastPreloadDistance: Infinity, lastScore: 0,
      failures: [makeFailure(), makeFailure(), makeFailure()]
    };
    assets.set(id, asset);
    return asset;
  }

  function unregisterAsset(id, nowMs = clockMs()) {
    const asset = assets.get(id);
    if (!asset) return false;
    cancelWaiter(asset);
    for (let i = pendingActivations.length - 1; i >= 0; i -= 1) {
      if (pendingActivations[i].assetId === id) pendingActivations.splice(i, 1);
    }
    cacheStore.releaseCommittedOnUnregister(asset, nowMs);
    assets.delete(id);
    return true;
  }

  function setAssetPosition(id, x, z) {
    const asset = assets.get(id);
    if (!asset) return false;
    if (Number.isFinite(x)) asset.x = x;
    if (Number.isFinite(z)) asset.z = z;
    return true;
  }

  function processActivations(nowMs) {
    const startMs = clockMs();
    let activated = 0;
    while (pendingActivations.length > 0 && activated < maxActivationsPerStep) {
      if (activated > 0 && clockMs() - startMs >= frameCommitBudgetMs) break;
      const item = pendingActivations.shift();
      const asset = assets.get(item.assetId);
      if (!asset) continue;
      if (asset.loadingKey === item.key && asset.loadingEpoch === item.epoch) clearLoading(asset);
      const entry = cacheStore.get(item.key);
      if (!entry || entry.state !== "ready" || item.stage <= asset.committedStage) continue;
      const spec = getStageSpec(asset, item.stage);
      if (spec && asset.residency === RESIDENCY_POLICIES.STREAMABLE && asset.lastDistance > spec.exitRadius) {
        // Asset exited range before commit completed; do not attach stale stage.
        continue;
      }
      cacheStore.commitAssetStage(asset, item.stage, item.key, entry.resource, nowMs);
      activated += 1;
    }
  }

  function update(observer = null, nowMs = clockMs(), updateOptions = null) {
    if (disposed) return getStats();
    const obs = fillObserver(observer, observerScratch, lookaheadSec, maxLookaheadMeters);
    const candidateIds = updateOptions?.candidateIds || null;
    const persistentBytes = computePersistentBytes();
    const criticalMemory = cacheStore.getManagedBytes() + persistentBytes > vramByteBudget;
    // 1. Commit at most maxActivationsPerStep ready loads within frameCommitBudgetMs.
    processActivations(nowMs);
    // 2. Score assets, apply anti-thrashing downgrades, cancel out-of-range loads, collect load candidates.
    let loadCount = 0;
    for (const asset of assets.values()) {
      const score = computeAssetSignal(asset, obs, forwardConeBoost);
      const desired = desiredStageForAsset(asset, hasFilterMatch(candidateIds, asset.id));
      // Update LRU timestamp while actively in range at a committed non-proxy stage.
      if (asset.committedStage > STREAM_STAGES.PROXY && desired >= asset.committedStage) asset.lastUsedMs = nowMs;
      // Cancel in-flight loads that moved past exitRadius.
      if (asset.loadingKey && asset.residency === RESIDENCY_POLICIES.STREAMABLE) {
        const loadingSpec = getStageSpec(asset, asset.loadingStage);
        if (loadingSpec && asset.lastDistance > loadingSpec.exitRadius) cancelWaiter(asset);
      }
      // Downgrade committed streamable assets outside exitRadius once minHoldMs elapses.
      if (
        asset.residency === RESIDENCY_POLICIES.STREAMABLE && !asset.pinned
        && desired < asset.committedStage && (criticalMemory || nowMs - asset.lastCommitMs >= minHoldMs)
      ) {
        cacheStore.downgradeAsset(asset, desired, nowMs);
      }
      // Progressive coarse-to-fine load selection: prefer LOD1 before LOD0 if available and not yet committed.
      if (desired > asset.committedStage && asset.loadingStage < desired) {
        const lod1Entry = asset.stages.lod1 ? cacheStore.get(asset.stages.lod1.key) : null;
        const nextStage = chooseProgressiveStage(asset, desired, Boolean(lod1Entry && lod1Entry.state === "ready"));
        const spec = getStageSpec(asset, nextStage);
        if (!spec) continue;
        const fail = asset.failures[nextStage];
        if (nowMs < fail.nextRetryMs || asset.loadingKey === spec.key) continue;
        const existing = cacheStore.get(spec.key);
        if (existing && existing.state === "ready") {
          queueActivation(asset.id, spec.stage, spec.key, existing.epoch);
          continue;
        }
        let slot = loadCandidates[loadCount];
        if (!slot) loadCandidates[loadCount] = slot = { asset: null, spec: null, score: 0 };
        slot.asset = asset;
        slot.spec = spec;
        slot.score = score;
        loadCount += 1;
      }
    }
    // 3. Reap expired unreferenced entries and enforce soft VRAM budget via two-phase LRU.
    cacheStore.reapUnreferenced(nowMs);
    const currentPersistentBytes = computePersistentBytes();
    const streamableBudget = Math.max(0, vramByteBudget - currentPersistentBytes);
    if (cacheStore.getManagedBytes() > streamableBudget) cacheStore.forceEvictTo(assets, streamableBudget, nowMs);
    // 4. Sort load candidates by 3-signal priority and launch up to maxConcurrentLoads.
    if (loadCount > 1) sortRecordsDesc(loadCandidates, loadCount);
    loadQueue.length = 0;
    for (let i = 0; i < loadCount; i += 1) {
      const candidate = loadCandidates[i];
      if (activeLoads < maxConcurrentLoads) startLoadForAsset(candidate.asset, candidate.spec, nowMs);
      else loadQueue.push(candidate.asset.id);
    }
    return getStats();
  }

  function selectActiveAnimatedIds(observer, outIds, selectOptions = null) {
    if (!Array.isArray(outIds)) return 0;
    outIds.length = 0;
    if (maxActiveSkinnedCharacters <= 0 || disposed) return 0;
    const obs = fillObserver(observer, observerScratch, lookaheadSec, maxLookaheadMeters);
    return rankActiveAnimatedIds(
      assets, obs, outIds, animCandidates, maxActiveSkinnedCharacters,
      forwardConeBoost, selectOptions?.candidateIds || null
    );
  }

  function forceEvictTo(targetBytes = vramByteBudget, nowMs = clockMs()) {
    const target = Number.isFinite(targetBytes) && targetBytes >= 0 ? targetBytes : vramByteBudget;
    const streamableTarget = Math.max(0, target - computePersistentBytes());
    return cacheStore.forceEvictTo(assets, streamableTarget, nowMs);
  }

  function forceEvictAsset(id, nowMs = clockMs()) {
    const asset = assets.get(id);
    if (!asset) return false;
    cancelWaiter(asset);
    cacheStore.forceEvictAssetCommitted(asset, nowMs);
    return true;
  }

  function getStats() {
    let proxy = 0; let lod1 = 0; let lod0 = 0;
    for (const asset of assets.values()) {
      if (asset.committedStage === STREAM_STAGES.LOD0) lod0 += 1;
      else if (asset.committedStage === STREAM_STAGES.LOD1) lod1 += 1;
      else proxy += 1;
    }
    const streamableBytes = cacheStore.getManagedBytes();
    const persistentBytes = computePersistentBytes();
    return {
      registered: assets.size, loading: activeLoads,
      committedByStage: { proxy, lod1, lod0 },
      queued: loadQueue.length, failed: failedCount, aborted: abortedCount,
      evictions: cacheStore.getEvictionCount(), downgrades: cacheStore.getDowngradeCount(),
      managedBytes: streamableBytes + persistentBytes,
      streamableBytes,
      persistentBytes,
      vramByteBudget
    };
  }

  function getAssetState(id) {
    const asset = assets.get(id);
    if (!asset) return null;
    return {
      id: asset.id, residency: asset.residency,
      committedStage: asset.committedStage, committedStageName: stageName(asset.committedStage),
      committedKey: asset.committedKey, loadingKey: asset.loadingKey,
      lastDistance: asset.lastDistance, lastScore: asset.lastScore,
      failures: asset.failures.map(f => ({ count: f.count, givenUp: f.givenUp }))
    };
  }

  function disposeAll() {
    if (disposed) return 0;
    disposed = true;
    pendingActivations.length = 0;
    loadQueue.length = 0;
    for (const asset of assets.values()) {
      asset.committedStage = STREAM_STAGES.PROXY;
      asset.committedKey = null;
      clearLoading(asset);
    }
    const count = cacheStore.disposeAllEntries(abortLoadingEntry);
    assets.clear();
    activeLoads = 0;
    return count;
  }

  return {
    registerAsset, unregisterAsset, setAssetPosition, update,
    selectActiveAnimatedIds, forceEvictTo, forceEvictAsset,
    getAssetState, getStats,
    getTierConfig: () => ({
      tier: tierName, vramByteBudget, maxConcurrentLoads,
      maxActivationsPerStep, frameCommitBudgetMs, maxActiveSkinnedCharacters
    }),
    disposeAll
  };
}
