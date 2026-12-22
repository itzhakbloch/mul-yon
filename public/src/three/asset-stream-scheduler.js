// Pure headless progressive proximity streaming, LOD, and LRU eviction scheduler.
// Zero Three.js, DOM, or network imports (Node-runnable).
// Uses plain (x, z) coordinates to align cleanly with future spatial-aoi.js feeds.

import { ASSET_CLASS_TARGETS, DEFAULT_DEVICE_TIERS } from "./asset-budget.js";

export const STREAM_STAGES = Object.freeze({
  PROXY: 0,
  LOD1: 1,
  LOD0: 2
});

export const RESIDENCY_POLICIES = Object.freeze({
  SHARED_PERSISTENT: "shared-persistent",
  STREAMABLE: "streamable"
});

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

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function normalizeStageSpec(spec, stage, hysteresisFactor) {
  if (!spec || typeof spec !== "object") return null;
  if (typeof spec.key !== "string" || !spec.key.trim()) return null;
  const enterRadius = Number.isFinite(spec.enterRadius) && spec.enterRadius > 0
    ? spec.enterRadius
    : Infinity;
  const minExit = Number.isFinite(enterRadius) ? enterRadius * 1.05 : Infinity;
  const rawExit = Number.isFinite(spec.exitRadius) && spec.exitRadius > 0
    ? spec.exitRadius
    : (Number.isFinite(enterRadius) ? enterRadius * hysteresisFactor : Infinity);
  return {
    stage,
    key: spec.key,
    url: typeof spec.url === "string" ? spec.url : spec.key,
    estimatedBytes: Number.isFinite(spec.estimatedBytes) && spec.estimatedBytes >= 0 ? spec.estimatedBytes : 0,
    enterRadius,
    exitRadius: Math.max(rawExit, minExit)
  };
}

function sortRecordsDesc(list, count) {
  for (let i = 1; i < count; i += 1) {
    const cur = list[i];
    const curScore = cur.score;
    let j = i - 1;
    while (j >= 0 && list[j].score < curScore) {
      list[j + 1] = list[j];
      j -= 1;
    }
    list[j + 1] = cur;
  }
}

function sortEvictAsc(list, count) {
  // Priority order: out-of-range first, then oldest lastUsedMs (LRU), then farthest distance.
  for (let i = 1; i < count; i += 1) {
    const cur = list[i];
    let j = i - 1;
    while (j >= 0) {
      const prev = list[j];
      const prevBetter = prev.inRange !== cur.inRange
        ? !prev.inRange
        : prev.lastUsedMs !== cur.lastUsedMs
          ? prev.lastUsedMs < cur.lastUsedMs
          : prev.dist > cur.dist;
      if (prevBetter) break;
      list[j + 1] = prev;
      j -= 1;
    }
    list[j + 1] = cur;
  }
}

function stageName(stage) {
  return stage === STREAM_STAGES.LOD0 ? "lod0" : stage === STREAM_STAGES.LOD1 ? "lod1" : "proxy";
}

function hasFilterMatch(candidateIds, id) {
  if (!candidateIds) return true;
  if (typeof candidateIds.has === "function") return candidateIds.has(id);
  if (Array.isArray(candidateIds)) return candidateIds.indexOf(id) !== -1;
  return true;
}

/**
 * Create a deterministic, allocation-conscious progressive asset stream scheduler.
 */
export function createAssetStreamScheduler(options = {}) {
  const tierName = options.tier === "mobile" || options.tier === "desktop"
    ? options.tier
    : DEFAULT_SCHEDULER_OPTIONS.tier;
  const tierBudget = DEFAULT_DEVICE_TIERS[tierName];

  const vramByteBudget = Number.isFinite(options.vramByteBudget) && options.vramByteBudget >= 0
    ? options.vramByteBudget
    : tierBudget.vramByteBudget;
  const maxConcurrentLoads = Number.isInteger(options.maxConcurrentLoads) && options.maxConcurrentLoads >= 1
    ? options.maxConcurrentLoads
    : tierBudget.maxConcurrentLoads;
  const maxActivationsPerStep = Number.isInteger(options.maxActivationsPerStep) && options.maxActivationsPerStep >= 1
    ? options.maxActivationsPerStep
    : tierBudget.maxActivationsPerStep;
  const frameCommitBudgetMs = Number.isFinite(options.frameCommitBudgetMs) && options.frameCommitBudgetMs >= 0
    ? options.frameCommitBudgetMs
    : tierBudget.frameCommitBudgetMs;
  const maxActiveSkinnedCharacters = Number.isInteger(options.maxActiveSkinnedCharacters) && options.maxActiveSkinnedCharacters >= 0
    ? options.maxActiveSkinnedCharacters
    : tierBudget.maxActiveSkinnedCharacters;

  const hysteresisFactor = Number.isFinite(options.hysteresisFactor) && options.hysteresisFactor > 1
    ? options.hysteresisFactor
    : DEFAULT_SCHEDULER_OPTIONS.hysteresisFactor;
  const minHoldMs = Number.isFinite(options.minHoldMs) && options.minHoldMs >= 0
    ? options.minHoldMs
    : DEFAULT_SCHEDULER_OPTIONS.minHoldMs;
  const lruGraceMs = Number.isFinite(options.lruGraceMs) && options.lruGraceMs >= 0
    ? options.lruGraceMs
    : DEFAULT_SCHEDULER_OPTIONS.lruGraceMs;
  const lookaheadSec = Number.isFinite(options.lookaheadSec) && options.lookaheadSec >= 0
    ? options.lookaheadSec
    : DEFAULT_SCHEDULER_OPTIONS.lookaheadSec;
  const maxLookaheadMeters = Number.isFinite(options.maxLookaheadMeters) && options.maxLookaheadMeters >= 0
    ? options.maxLookaheadMeters
    : DEFAULT_SCHEDULER_OPTIONS.maxLookaheadMeters;
  const forwardConeBoost = Number.isFinite(options.forwardConeBoost) && options.forwardConeBoost >= 0
    ? options.forwardConeBoost
    : DEFAULT_SCHEDULER_OPTIONS.forwardConeBoost;
  const retryBackoffMs = Array.isArray(options.retryBackoffMs) && options.retryBackoffMs.length > 0
    ? options.retryBackoffMs
    : DEFAULT_SCHEDULER_OPTIONS.retryBackoffMs;
  const maxRetries = Number.isInteger(options.maxRetries) && options.maxRetries >= 0
    ? options.maxRetries
    : DEFAULT_SCHEDULER_OPTIONS.maxRetries;

  const loadResource = typeof options.loadResource === "function" ? options.loadResource : null;
  const onCommitStage = typeof options.onCommitStage === "function" ? options.onCommitStage : null;
  const onDisposeResource = typeof options.onDisposeResource === "function" ? options.onDisposeResource : null;
  const clockMs = typeof options.clockMs === "function" ? options.clockMs : () => Date.now();

  const assets = new Map();
  const cache = new Map(); // key -> cacheEntry
  const pendingActivations = [];
  const loadQueue = [];

  // Reusable scratch buffers to keep update() and selectActiveAnimatedIds() allocation-free.
  const loadCandidates = [];
  const evictCandidates = [];
  const animCandidates = [];
  const observerScratch = {
    x: 0, z: 0, lookX: 0, lookZ: 0, fx: 0, fz: 0, hasForward: false
  };

  let nextEpoch = 1;
  let activeLoads = 0;
  let managedBytes = 0;
  let failedCount = 0;
  let abortedCount = 0;
  let evictionCount = 0;
  let downgradeCount = 0;
  let disposed = false;

  function fillObserver(observer) {
    const ox = Number.isFinite(observer?.x) ? observer.x : 0;
    const oz = Number.isFinite(observer?.z) ? observer.z : 0;
    const vx = Number.isFinite(observer?.vx) ? observer.vx : 0;
    const vz = Number.isFinite(observer?.vz) ? observer.vz : 0;
    const speed = Math.hypot(vx, vz);
    let lookX = ox;
    let lookZ = oz;
    if (speed > 1e-4 && lookaheadSec > 0 && maxLookaheadMeters > 0) {
      const lead = Math.min(speed * lookaheadSec, maxLookaheadMeters);
      lookX = ox + (vx / speed) * lead;
      lookZ = oz + (vz / speed) * lead;
    }

    let fx = 0;
    let fz = 0;
    let hasForward = false;
    if (Number.isFinite(observer?.forwardX) && Number.isFinite(observer?.forwardZ)) {
      const flen = Math.hypot(observer.forwardX, observer.forwardZ);
      if (flen > 1e-4) {
        fx = observer.forwardX / flen;
        fz = observer.forwardZ / flen;
        hasForward = true;
      }
    } else if (Number.isFinite(observer?.yaw)) {
      fx = -Math.sin(observer.yaw);
      fz = -Math.cos(observer.yaw);
      hasForward = true;
    }

    observerScratch.x = ox;
    observerScratch.z = oz;
    observerScratch.lookX = lookX;
    observerScratch.lookZ = lookZ;
    observerScratch.fx = fx;
    observerScratch.fz = fz;
    observerScratch.hasForward = hasForward;
    return observerScratch;
  }

  function computeSignal(asset, obs) {
    const dxActual = asset.x - obs.x;
    const dzActual = asset.z - obs.z;
    const rawActualDist = Math.hypot(dxActual, dzActual);
    const actualDist = Math.max(0, rawActualDist - asset.boundingRadius);

    const dxLook = asset.x - obs.lookX;
    const dzLook = asset.z - obs.lookZ;
    const lookaheadDist = Math.max(0, Math.hypot(dxLook, dzLook) - asset.boundingRadius);

    const preloadDist = actualDist < lookaheadDist ? actualDist : lookaheadDist;

    let coneFactor = 1;
    if (obs.hasForward && rawActualDist > 1e-4) {
      const cosAngle = clamp((dxActual * obs.fx + dzActual * obs.fz) / rawActualDist, -1, 1);
      coneFactor = 1 + forwardConeBoost * cosAngle;
    }

    const screenRel = (Math.max(asset.boundingRadius, 0.5) / Math.max(lookaheadDist, 1)) * asset.priorityWeight;
    asset.lastDistance = actualDist;
    asset.lastPreloadDistance = preloadDist;
    asset.lastScore = screenRel * coneFactor;
    return asset.lastScore;
  }

  function getStageSpec(asset, stage) {
    if (stage === STREAM_STAGES.LOD0) return asset.stages.lod0;
    if (stage === STREAM_STAGES.LOD1) return asset.stages.lod1;
    return null;
  }

  function disposeCacheEntry(entry) {
    if (!entry || entry.disposed) return;
    entry.disposed = true;
    if (entry.countedBytes > 0) {
      managedBytes = Math.max(0, managedBytes - entry.countedBytes);
      entry.countedBytes = 0;
    }
    if (entry.resource !== null && entry.resource !== undefined && onDisposeResource) {
      try {
        onDisposeResource({ key: entry.key, resource: entry.resource, stage: entry.stage });
      } catch {
        // Dispose hooks must never break eviction/shutdown loops.
      }
    }
    entry.resource = null;
    cache.delete(entry.key);
  }

  function releaseAssetKey(asset, key, nowMs, { immediate = false } = {}) {
    if (!key) return;
    const entry = cache.get(key);
    if (!entry) return;
    if (entry.refCount > 0) entry.refCount -= 1;
    entry.lastUsedMs = nowMs;
    if (entry.refCount === 0) {
      entry.lastReleasedMs = nowMs;
      if (immediate && entry.residency === RESIDENCY_POLICIES.STREAMABLE) {
        disposeCacheEntry(entry);
      }
    }
  }

  function commitAssetStage(asset, nextStage, key, resource, nowMs, { immediateRelease = false } = {}) {
    const prevStage = asset.committedStage;
    const prevKey = asset.committedKey;
    if (prevStage === nextStage && prevKey === key) return;

    if (key) {
      const entry = cache.get(key);
      if (entry) {
        entry.refCount += 1;
        entry.lastUsedMs = nowMs;
      }
    }

    if (onCommitStage) {
      try {
        onCommitStage({
          id: asset.id,
          asset,
          stage: nextStage,
          prevStage,
          key,
          resource: resource ?? null
        });
      } catch {
        // Roll back refCount if commit listener throws synchronously.
        if (key) {
          const entry = cache.get(key);
          if (entry && entry.refCount > 0) entry.refCount -= 1;
        }
        return;
      }
    }

    asset.committedStage = nextStage;
    asset.committedKey = key;
    asset.lastCommitMs = nowMs;
    asset.lastUsedMs = nowMs;

    if (prevKey && prevKey !== key) {
      releaseAssetKey(asset, prevKey, nowMs, { immediate: immediateRelease });
    }
  }

  function cancelWaiter(asset) {
    if (!asset.loadingKey) return;
    const key = asset.loadingKey;
    const entry = cache.get(key);
    asset.loadingKey = null;
    asset.loadingStage = STREAM_STAGES.PROXY;
    asset.loadingEpoch = 0;

    if (entry && entry.state === "loading") {
      entry.waiters.delete(asset.id);
      if (entry.waiters.size === 0 && entry.refCount === 0) {
        entry.aborted = true;
        entry.epoch = ++nextEpoch;
        abortedCount += 1;
        try {
          entry.controller?.abort();
        } catch {
          // ignore abort errors
        }
        cache.delete(key);
      }
    }
  }

  function recordFailure(asset, stage, nowMs) {
    const fail = asset.failures[stage];
    fail.count += 1;
    failedCount += 1;
    if (fail.count >= maxRetries) {
      fail.givenUp = true;
      fail.nextRetryMs = Infinity;
      return;
    }
    const idx = Math.min(fail.count - 1, retryBackoffMs.length - 1);
    fail.nextRetryMs = nowMs + retryBackoffMs[idx];
  }

  function startLoadForAsset(asset, spec, nowMs) {
    if (disposed || !loadResource) return;

    const existing = cache.get(spec.key);
    if (existing && existing.state === "ready") {
      queueActivation(asset.id, spec.stage, spec.key, existing.epoch);
      return;
    }

    const epoch = existing && existing.state === "loading" ? existing.epoch : nextEpoch++;
    asset.loadingKey = spec.key;
    asset.loadingStage = spec.stage;
    asset.loadingEpoch = epoch;

    if (existing && existing.state === "loading") {
      if (asset.residency === RESIDENCY_POLICIES.SHARED_PERSISTENT) {
        existing.residency = RESIDENCY_POLICIES.SHARED_PERSISTENT;
      }
      existing.waiters.add(asset.id);
      return;
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const entry = {
      key: spec.key,
      url: spec.url,
      stage: spec.stage,
      residency: asset.residency,
      state: "loading",
      epoch,
      controller,
      aborted: false,
      disposed: false,
      waiters: new Set([asset.id]),
      resource: null,
      bytes: spec.estimatedBytes,
      countedBytes: 0,
      refCount: 0,
      lastUsedMs: nowMs,
      lastReleasedMs: nowMs
    };
    cache.set(spec.key, entry);
    activeLoads += 1;

    let promise;
    try {
      promise = Promise.resolve(loadResource(spec.url, {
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
        const current = cache.get(spec.key);
        const stale = disposed || entry.aborted || !current || current !== entry || current.epoch !== epoch;
        const resource = result && typeof result === "object" && "resource" in result ? result.resource : result;
        const measuredBytes = result && typeof result === "object" && Number.isFinite(result.bytes) && result.bytes >= 0
          ? result.bytes
          : spec.estimatedBytes;

        if (stale || resource === null || resource === undefined) {
          if (resource !== null && resource !== undefined && onDisposeResource) {
            try {
              onDisposeResource({ key: spec.key, resource, stage: spec.stage });
            } catch {
              // ignore
            }
          }
          if (!stale) {
            cache.delete(spec.key);
            for (const waiterId of entry.waiters) {
              const waiter = assets.get(waiterId);
              if (waiter && waiter.loadingKey === spec.key && waiter.loadingEpoch === epoch) {
                waiter.loadingKey = null;
                waiter.loadingStage = STREAM_STAGES.PROXY;
                waiter.loadingEpoch = 0;
                recordFailure(waiter, spec.stage, nowMs);
              }
            }
            entry.waiters.clear();
          }
          return;
        }

        entry.state = "ready";
        entry.resource = resource;
        entry.bytes = measuredBytes;
        entry.lastUsedMs = nowMs;
        if (entry.residency === RESIDENCY_POLICIES.STREAMABLE) {
          entry.countedBytes = measuredBytes;
          managedBytes += measuredBytes;
        }

        let anyValidWaiter = false;
        for (const waiterId of entry.waiters) {
          const waiter = assets.get(waiterId);
          if (waiter && waiter.loadingKey === spec.key && waiter.loadingEpoch === epoch) {
            anyValidWaiter = true;
            waiter.failures[spec.stage].count = 0;
            waiter.failures[spec.stage].givenUp = false;
            waiter.failures[spec.stage].nextRetryMs = 0;
            queueActivation(waiterId, spec.stage, spec.key, epoch);
          }
        }
        entry.waiters.clear();

        if (!anyValidWaiter && entry.refCount === 0) {
          entry.lastReleasedMs = nowMs;
          if (entry.residency === RESIDENCY_POLICIES.STREAMABLE) {
            disposeCacheEntry(entry);
          }
        }
      },
      () => {
        activeLoads = Math.max(0, activeLoads - 1);
        const current = cache.get(spec.key);
        if (disposed || entry.aborted || !current || current !== entry || current.epoch !== epoch) return;
        cache.delete(spec.key);
        for (const waiterId of entry.waiters) {
          const waiter = assets.get(waiterId);
          if (waiter && waiter.loadingKey === spec.key && waiter.loadingEpoch === epoch) {
            waiter.loadingKey = null;
            waiter.loadingStage = STREAM_STAGES.PROXY;
            waiter.loadingEpoch = 0;
            recordFailure(waiter, spec.stage, nowMs);
          }
        }
        entry.waiters.clear();
      }
    );
  }

  function queueActivation(assetId, stage, key, epoch) {
    for (let i = 0; i < pendingActivations.length; i += 1) {
      if (pendingActivations[i].assetId === assetId) {
        pendingActivations[i].stage = stage;
        pendingActivations[i].key = key;
        pendingActivations[i].epoch = epoch;
        return;
      }
    }
    pendingActivations.push({ assetId, stage, key, epoch });
  }

  function reapUnreferenced(nowMs, { stageFilter = null, ignoreGrace = false } = {}) {
    for (const entry of cache.values()) {
      if (entry.state !== "ready") continue;
      if (entry.residency !== RESIDENCY_POLICIES.STREAMABLE) continue;
      if (entry.refCount > 0) continue;
      if (stageFilter !== null && entry.stage !== stageFilter) continue;
      if (!ignoreGrace && nowMs - entry.lastReleasedMs < lruGraceMs) continue;
      disposeCacheEntry(entry);
    }
  }

  function evictStage(targetStage, targetBytes, nowMs) {
    // First clear already-unreferenced entries for this stage immediately.
    reapUnreferenced(nowMs, { stageFilter: targetStage, ignoreGrace: true });
    if (managedBytes <= targetBytes) return;

    let count = 0;
    for (const asset of assets.values()) {
      if (asset.residency !== RESIDENCY_POLICIES.STREAMABLE) continue;
      if (asset.pinned) continue;
      if (asset.committedStage !== targetStage) continue;
      const spec = getStageSpec(asset, targetStage);
      if (!spec) continue;
      let slot = evictCandidates[count];
      if (!slot) {
        slot = { asset: null, inRange: false, lastUsedMs: 0, dist: 0 };
        evictCandidates[count] = slot;
      }
      slot.asset = asset;
      slot.inRange = asset.lastDistance <= spec.exitRadius;
      slot.lastUsedMs = asset.lastUsedMs;
      slot.dist = asset.lastDistance;
      count += 1;
    }

    if (count > 1) sortEvictAsc(evictCandidates, count);

    for (let i = 0; i < count && managedBytes > targetBytes; i += 1) {
      const asset = evictCandidates[i].asset;
      if (targetStage === STREAM_STAGES.LOD0) {
        const lod1Spec = asset.stages.lod1;
        const lod1Entry = lod1Spec ? cache.get(lod1Spec.key) : null;
        if (lod1Entry && lod1Entry.state === "ready") {
          commitAssetStage(asset, STREAM_STAGES.LOD1, lod1Spec.key, lod1Entry.resource, nowMs, { immediateRelease: true });
          downgradeCount += 1;
        } else {
          commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs, { immediateRelease: true });
          downgradeCount += 1;
          evictionCount += 1;
        }
      } else {
        commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs, { immediateRelease: true });
        evictionCount += 1;
      }
    }
  }

  function forceEvictTo(targetBytes = vramByteBudget, nowMs = clockMs()) {
    const target = Number.isFinite(targetBytes) && targetBytes >= 0 ? targetBytes : vramByteBudget;
    const before = managedBytes;
    if (managedBytes <= target) return 0;
    // Phase 1: downgrade/reap LOD0 first so coarse LOD1 stays visible when possible.
    evictStage(STREAM_STAGES.LOD0, target, nowMs);
    // Phase 2: only if still over budget, evict LOD1 down to proxy.
    if (managedBytes > target) {
      evictStage(STREAM_STAGES.LOD1, target, nowMs);
    }
    return Math.max(0, before - managedBytes);
  }

  function forceEvictAsset(id, nowMs = clockMs()) {
    const asset = assets.get(id);
    if (!asset) return false;
    cancelWaiter(asset);
    const prevKey = asset.committedKey;
    commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs);
    if (prevKey) {
      const entry = cache.get(prevKey);
      if (entry && entry.refCount === 0) disposeCacheEntry(entry);
    }
    evictionCount += 1;
    return true;
  }

  function registerAsset(desc) {
    if (!desc || typeof desc !== "object" || typeof desc.id !== "string" || !desc.id.trim()) {
      throw new Error("asset descriptor requires a non-empty string id");
    }
    const id = desc.id.trim();
    if (assets.has(id)) unregisterAsset(id);

    const residency = desc.residency === RESIDENCY_POLICIES.SHARED_PERSISTENT
      ? RESIDENCY_POLICIES.SHARED_PERSISTENT
      : RESIDENCY_POLICIES.STREAMABLE;
    const classTarget = typeof desc.assetClass === "string" ? ASSET_CLASS_TARGETS[desc.assetClass] : null;
    const priorityWeight = Number.isFinite(desc.priorityWeight) && desc.priorityWeight > 0
      ? desc.priorityWeight
      : (classTarget?.priorityWeight || 1.0);

    const lod0 = normalizeStageSpec(desc.stages?.lod0 || desc.lod0, STREAM_STAGES.LOD0, hysteresisFactor);
    const lod1 = normalizeStageSpec(desc.stages?.lod1 || desc.lod1, STREAM_STAGES.LOD1, hysteresisFactor);

    const asset = {
      id,
      x: Number.isFinite(desc.x) ? desc.x : 0,
      z: Number.isFinite(desc.z) ? desc.z : 0,
      boundingRadius: Number.isFinite(desc.boundingRadius) && desc.boundingRadius > 0 ? desc.boundingRadius : 1,
      priorityWeight,
      residency,
      pinned: Boolean(desc.pinned),
      animated: Boolean(desc.animated),
      stages: { lod1, lod0 },
      committedStage: STREAM_STAGES.PROXY,
      committedKey: null,
      loadingStage: STREAM_STAGES.PROXY,
      loadingKey: null,
      loadingEpoch: 0,
      lastCommitMs: -Infinity,
      lastUsedMs: 0,
      lastDistance: Infinity,
      lastPreloadDistance: Infinity,
      lastScore: 0,
      failures: [
        { count: 0, givenUp: false, nextRetryMs: 0 },
        { count: 0, givenUp: false, nextRetryMs: 0 },
        { count: 0, givenUp: false, nextRetryMs: 0 }
      ]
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
    const prevKey = asset.committedKey;
    if (prevKey) {
      commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs);
      const entry = cache.get(prevKey);
      if (entry && entry.refCount === 0 && entry.residency === RESIDENCY_POLICIES.STREAMABLE) {
        disposeCacheEntry(entry);
      }
    }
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

  function desiredStageForAsset(asset) {
    if (asset.residency === RESIDENCY_POLICIES.SHARED_PERSISTENT) {
      if (asset.stages.lod0) return STREAM_STAGES.LOD0;
      if (asset.stages.lod1) return STREAM_STAGES.LOD1;
      return STREAM_STAGES.PROXY;
    }

    const lod0 = asset.stages.lod0;
    const lod1 = asset.stages.lod1;
    const cur = asset.committedStage;

    if (lod0) {
      const r0 = cur >= STREAM_STAGES.LOD0 ? lod0.exitRadius : lod0.enterRadius;
      const d0 = cur >= STREAM_STAGES.LOD0 ? asset.lastDistance : asset.lastPreloadDistance;
      if (d0 <= r0) return STREAM_STAGES.LOD0;
    }
    if (lod1) {
      const r1 = cur >= STREAM_STAGES.LOD1 ? lod1.exitRadius : lod1.enterRadius;
      const d1 = cur >= STREAM_STAGES.LOD1 ? asset.lastDistance : asset.lastPreloadDistance;
      if (d1 <= r1) return STREAM_STAGES.LOD1;
    }
    return STREAM_STAGES.PROXY;
  }

  function processActivations(nowMs) {
    const startMs = clockMs();
    let activated = 0;
    while (pendingActivations.length > 0 && activated < maxActivationsPerStep) {
      if (activated > 0 && clockMs() - startMs >= frameCommitBudgetMs) break;
      const item = pendingActivations.shift();
      const asset = assets.get(item.assetId);
      if (!asset) continue;
      if (asset.loadingKey === item.key && asset.loadingEpoch === item.epoch) {
        asset.loadingKey = null;
        asset.loadingStage = STREAM_STAGES.PROXY;
        asset.loadingEpoch = 0;
      }
      const entry = cache.get(item.key);
      if (!entry || entry.state !== "ready") continue;
      if (item.stage <= asset.committedStage) continue;

      const spec = getStageSpec(asset, item.stage);
      if (spec && asset.residency === RESIDENCY_POLICIES.STREAMABLE && asset.lastDistance > spec.exitRadius) {
        // Asset exited range before commit completed; do not attach stale stage.
        continue;
      }

      commitAssetStage(asset, item.stage, item.key, entry.resource, nowMs);
      activated += 1;
    }
  }

  function update(observer = null, nowMs = clockMs(), updateOptions = null) {
    if (disposed) return getStats();
    const obs = fillObserver(observer);
    const candidateIds = updateOptions?.candidateIds || null;
    const criticalMemory = managedBytes > vramByteBudget;

    // 1. Commit at most maxActivationsPerStep ready loads within frameCommitBudgetMs.
    processActivations(nowMs);

    // 2. Score assets, apply anti-thrashing downgrades, cancel out-of-range loads, collect load candidates.
    let loadCount = 0;
    for (const asset of assets.values()) {
      const score = computeSignal(asset, obs);
      const inAoi = hasFilterMatch(candidateIds, asset.id);
      const desired = inAoi ? desiredStageForAsset(asset) : (
        asset.residency === RESIDENCY_POLICIES.SHARED_PERSISTENT ? desiredStageForAsset(asset) : STREAM_STAGES.PROXY
      );

      // Update LRU timestamp while actively in range at a committed non-proxy stage.
      if (asset.committedStage > STREAM_STAGES.PROXY && desired >= asset.committedStage) {
        asset.lastUsedMs = nowMs;
      }

      // Cancel in-flight loads that moved past exitRadius.
      if (asset.loadingKey && asset.residency === RESIDENCY_POLICIES.STREAMABLE) {
        const loadingSpec = getStageSpec(asset, asset.loadingStage);
        if (loadingSpec && asset.lastDistance > loadingSpec.exitRadius) {
          cancelWaiter(asset);
        }
      }

      // Downgrade committed streamable assets outside exitRadius once minHoldMs elapses.
      if (
        asset.residency === RESIDENCY_POLICIES.STREAMABLE
        && !asset.pinned
        && desired < asset.committedStage
        && (criticalMemory || nowMs - asset.lastCommitMs >= minHoldMs)
      ) {
        const targetSpec = getStageSpec(asset, desired);
        if (desired === STREAM_STAGES.PROXY) {
          commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs);
          downgradeCount += 1;
        } else if (targetSpec) {
          const targetEntry = cache.get(targetSpec.key);
          if (targetEntry && targetEntry.state === "ready") {
            commitAssetStage(asset, desired, targetSpec.key, targetEntry.resource, nowMs);
            downgradeCount += 1;
          } else {
            commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs);
            downgradeCount += 1;
          }
        }
      }

      // Progressive coarse-to-fine load selection: prefer LOD1 before LOD0 if available and not yet committed.
      if (desired > asset.committedStage && asset.loadingStage < desired) {
        let nextStage = desired;
        if (
          asset.residency === RESIDENCY_POLICIES.STREAMABLE
          && asset.committedStage === STREAM_STAGES.PROXY
          && asset.stages.lod1
          && desired === STREAM_STAGES.LOD0
        ) {
          const lod1Fail = asset.failures[STREAM_STAGES.LOD1];
          const lod1Entry = cache.get(asset.stages.lod1.key);
          if ((!lod1Entry || lod1Entry.state !== "ready") && !lod1Fail.givenUp) {
            nextStage = STREAM_STAGES.LOD1;
          } else if (lod1Entry && lod1Entry.state === "ready") {
            nextStage = STREAM_STAGES.LOD1;
          }
        }

        const spec = getStageSpec(asset, nextStage);
        if (!spec) continue;
        const fail = asset.failures[nextStage];
        if (fail.givenUp || nowMs < fail.nextRetryMs) continue;
        if (asset.loadingKey === spec.key) continue;

        const existing = cache.get(spec.key);
        if (existing && existing.state === "ready") {
          queueActivation(asset.id, spec.stage, spec.key, existing.epoch);
          continue;
        }

        let slot = loadCandidates[loadCount];
        if (!slot) {
          slot = { asset: null, spec: null, score: 0 };
          loadCandidates[loadCount] = slot;
        }
        slot.asset = asset;
        slot.spec = spec;
        slot.score = score;
        loadCount += 1;
      }
    }

    // 3. Reap expired unreferenced entries and enforce soft VRAM budget via two-phase LRU.
    reapUnreferenced(nowMs);
    if (managedBytes > vramByteBudget) {
      forceEvictTo(vramByteBudget, nowMs);
    }

    // 4. Sort load candidates by 3-signal priority and launch up to maxConcurrentLoads.
    if (loadCount > 1) sortRecordsDesc(loadCandidates, loadCount);
    loadQueue.length = 0;
    for (let i = 0; i < loadCount; i += 1) {
      const candidate = loadCandidates[i];
      if (activeLoads < maxConcurrentLoads) {
        startLoadForAsset(candidate.asset, candidate.spec, nowMs);
      } else {
        loadQueue.push(candidate.asset.id);
      }
    }

    return getStats();
  }

  /**
   * Select up to `maxActiveSkinnedCharacters` animated/rigged IDs ranked by
   * distance and forward cone, writing into caller-owned `outIds` (zero allocation).
   */
  function selectActiveAnimatedIds(observer, outIds, selectOptions = null) {
    if (!Array.isArray(outIds)) return 0;
    outIds.length = 0;
    if (maxActiveSkinnedCharacters <= 0 || disposed) return 0;

    const obs = fillObserver(observer);
    const candidateIds = selectOptions?.candidateIds || null;
    let count = 0;

    for (const asset of assets.values()) {
      if (!asset.animated) continue;
      if (!hasFilterMatch(candidateIds, asset.id)) continue;
      const dx = asset.x - obs.x;
      const dz = asset.z - obs.z;
      const dist = Math.hypot(dx, dz);
      let cone = 1;
      if (obs.hasForward && dist > 1e-4) {
        const cos = clamp((dx * obs.fx + dz * obs.fz) / dist, -1, 1);
        cone = 1 + forwardConeBoost * cos;
      }
      let slot = animCandidates[count];
      if (!slot) {
        slot = { id: "", score: 0 };
        animCandidates[count] = slot;
      }
      slot.id = asset.id;
      slot.score = (cone * asset.priorityWeight) / Math.max(dist, 0.5);
      count += 1;
    }

    if (count > 1) sortRecordsDesc(animCandidates, count);
    const limit = Math.min(count, maxActiveSkinnedCharacters);
    for (let i = 0; i < limit; i += 1) {
      outIds.push(animCandidates[i].id);
    }
    return limit;
  }

  function getStats() {
    let proxy = 0;
    let lod1 = 0;
    let lod0 = 0;
    for (const asset of assets.values()) {
      if (asset.committedStage === STREAM_STAGES.LOD0) lod0 += 1;
      else if (asset.committedStage === STREAM_STAGES.LOD1) lod1 += 1;
      else proxy += 1;
    }
    return {
      registered: assets.size,
      loading: activeLoads,
      committedByStage: { proxy, lod1, lod0 },
      queued: loadQueue.length,
      failed: failedCount,
      aborted: abortedCount,
      evictions: evictionCount,
      downgrades: downgradeCount,
      managedBytes,
      vramByteBudget
    };
  }

  function getAssetState(id) {
    const asset = assets.get(id);
    if (!asset) return null;
    return {
      id: asset.id,
      residency: asset.residency,
      committedStage: asset.committedStage,
      committedStageName: stageName(asset.committedStage),
      committedKey: asset.committedKey,
      loadingKey: asset.loadingKey,
      lastDistance: asset.lastDistance,
      lastScore: asset.lastScore,
      failures: asset.failures.map(f => ({ count: f.count, givenUp: f.givenUp }))
    };
  }

  function disposeAll() {
    if (disposed) return 0;
    disposed = true;
    const count = cache.size;
    pendingActivations.length = 0;
    loadQueue.length = 0;
    for (const asset of assets.values()) {
      asset.committedStage = STREAM_STAGES.PROXY;
      asset.committedKey = null;
      asset.loadingKey = null;
      asset.loadingEpoch = 0;
    }
    for (const entry of [...cache.values()]) {
      if (entry.state === "loading") {
        entry.aborted = true;
        entry.epoch = ++nextEpoch;
        abortedCount += 1;
        try {
          entry.controller?.abort();
        } catch {
          // ignore
        }
        cache.delete(entry.key);
      } else {
        disposeCacheEntry(entry);
      }
    }
    assets.clear();
    managedBytes = 0;
    activeLoads = 0;
    return count;
  }

  return {
    registerAsset,
    unregisterAsset,
    setAssetPosition,
    update,
    selectActiveAnimatedIds,
    forceEvictTo,
    forceEvictAsset,
    getAssetState,
    getStats,
    getTierConfig: () => ({
      tier: tierName,
      vramByteBudget,
      maxConcurrentLoads,
      maxActivationsPerStep,
      frameCommitBudgetMs,
      maxActiveSkinnedCharacters
    }),
    disposeAll
  };
}
