// Shared-key residency cache, refCount lifecycle, LRU grace disposal,
// managedBytes accounting, and two-phase LRU eviction for asset-stream-scheduler.js.
// Zero Three.js, DOM, or network imports (Node-runnable).

import { getStageSpec, RESIDENCY_POLICIES, STREAM_STAGES } from "./asset-stream-scoring.js";

export function sortEvictAsc(list, count) {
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

export function createAssetStreamCache({
  vramByteBudget,
  lruGraceMs,
  onCommitStage,
  onDisposeResource
}) {
  const cache = new Map(); // key -> cacheEntry
  const evictCandidates = [];

  let managedBytes = 0;
  let evictionCount = 0;
  let downgradeCount = 0;

  function disposeDetachedResource(key, resource, stage, assetOnDispose = null) {
    const disposeCb = typeof assetOnDispose === "function" ? assetOnDispose : onDisposeResource;
    if (resource === null || resource === undefined || !disposeCb) return;
    try {
      disposeCb({ key, resource, stage });
    } catch {
      // Dispose hooks must never break eviction/shutdown loops.
    }
  }

  function disposeCacheEntry(entry) {
    if (!entry || entry.disposed) return;
    entry.disposed = true;
    if (entry.countedBytes > 0) {
      managedBytes = Math.max(0, managedBytes - entry.countedBytes);
      entry.countedBytes = 0;
    }
    disposeDetachedResource(entry.key, entry.resource, entry.stage, entry.onDisposeResource);
    entry.resource = null;
    cache.delete(entry.key);
  }

  function createLoadingEntry(spec, residency, epoch, controller, assetId, nowMs, assetOnDispose = null) {
    const entry = {
      key: spec.key,
      url: spec.url,
      stage: spec.stage,
      residency,
      state: "loading",
      epoch,
      controller,
      aborted: false,
      disposed: false,
      onDisposeResource: typeof assetOnDispose === "function" ? assetOnDispose : null,
      waiters: new Set([assetId]),
      resource: null,
      bytes: spec.estimatedBytes,
      countedBytes: 0,
      refCount: 0,
      lastUsedMs: nowMs,
      lastReleasedMs: nowMs
    };
    cache.set(spec.key, entry);
    return entry;
  }

  function joinLoadingEntry(entry, residency, assetId) {
    if (residency === RESIDENCY_POLICIES.SHARED_PERSISTENT) {
      entry.residency = RESIDENCY_POLICIES.SHARED_PERSISTENT;
    }
    entry.waiters.add(assetId);
  }

  function removeWaiterIfUnused(key, assetId, onAbortLoading) {
    const entry = cache.get(key);
    if (!entry || entry.state !== "loading") return;
    entry.waiters.delete(assetId);
    if (entry.waiters.size === 0 && entry.refCount === 0) {
      onAbortLoading(entry);
      cache.delete(key);
    }
  }

  function markEntryReady(entry, resource, measuredBytes, nowMs) {
    entry.state = "ready";
    entry.resource = resource;
    entry.bytes = measuredBytes;
    entry.lastUsedMs = nowMs;
    if (entry.residency === RESIDENCY_POLICIES.STREAMABLE) {
      entry.countedBytes = measuredBytes;
      managedBytes += measuredBytes;
    }
  }

  function releaseUnusedReadyEntry(entry, nowMs) {
    if (entry.refCount !== 0) return;
    entry.lastReleasedMs = nowMs;
    if (entry.residency === RESIDENCY_POLICIES.STREAMABLE) {
      disposeCacheEntry(entry);
    }
  }

  function releaseKey(key, nowMs, immediate = false) {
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

  function commitAssetStage(asset, nextStage, key, resource, nowMs, immediateRelease = false) {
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

    const commitCb = typeof asset.onCommitStage === "function" ? asset.onCommitStage : onCommitStage;
    if (commitCb) {
      try {
        commitCb({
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
      releaseKey(prevKey, nowMs, immediateRelease);
    }
  }

  function downgradeAsset(asset, desired, nowMs) {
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

  function releaseCommittedOnUnregister(asset, nowMs) {
    const prevKey = asset.committedKey;
    if (!prevKey) return;
    commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs);
    const entry = cache.get(prevKey);
    if (entry && entry.refCount === 0 && entry.residency === RESIDENCY_POLICIES.STREAMABLE) {
      disposeCacheEntry(entry);
    }
  }

  function forceEvictAssetCommitted(asset, nowMs) {
    const prevKey = asset.committedKey;
    commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs);
    if (prevKey) {
      const entry = cache.get(prevKey);
      if (entry && entry.refCount === 0) disposeCacheEntry(entry);
    }
    evictionCount += 1;
  }

  function reapUnreferenced(nowMs, stageFilter = null, ignoreGrace = false) {
    for (const entry of cache.values()) {
      if (entry.state !== "ready") continue;
      if (entry.residency !== RESIDENCY_POLICIES.STREAMABLE) continue;
      if (entry.refCount > 0) continue;
      if (stageFilter !== null && entry.stage !== stageFilter) continue;
      if (!ignoreGrace && nowMs - entry.lastReleasedMs < lruGraceMs) continue;
      disposeCacheEntry(entry);
    }
  }

  function evictStage(assets, targetStage, targetBytes, nowMs) {
    // First clear already-unreferenced entries for this stage immediately.
    reapUnreferenced(nowMs, targetStage, true);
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
          commitAssetStage(asset, STREAM_STAGES.LOD1, lod1Spec.key, lod1Entry.resource, nowMs, true);
          downgradeCount += 1;
        } else {
          commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs, true);
          downgradeCount += 1;
          evictionCount += 1;
        }
      } else {
        commitAssetStage(asset, STREAM_STAGES.PROXY, null, null, nowMs, true);
        evictionCount += 1;
      }
    }
  }

  function forceEvictTo(assets, targetBytes = vramByteBudget, nowMs) {
    const target = Number.isFinite(targetBytes) && targetBytes >= 0 ? targetBytes : vramByteBudget;
    const before = managedBytes;
    if (managedBytes <= target) return 0;
    // Phase 1: downgrade/reap LOD0 first so coarse LOD1 stays visible when possible.
    evictStage(assets, STREAM_STAGES.LOD0, target, nowMs);
    // Phase 2: only if still over budget, evict LOD1 down to proxy.
    if (managedBytes > target) {
      evictStage(assets, STREAM_STAGES.LOD1, target, nowMs);
    }
    return Math.max(0, before - managedBytes);
  }

  function disposeAllEntries(onAbortLoading) {
    const count = cache.size;
    for (const entry of [...cache.values()]) {
      if (entry.state === "loading") {
        onAbortLoading(entry);
        cache.delete(entry.key);
      } else {
        disposeCacheEntry(entry);
      }
    }
    managedBytes = 0;
    return count;
  }

  return {
    get: key => cache.get(key),
    delete: key => cache.delete(key),
    size: () => cache.size,
    getManagedBytes: () => managedBytes,
    getEvictionCount: () => evictionCount,
    getDowngradeCount: () => downgradeCount,
    createLoadingEntry,
    joinLoadingEntry,
    removeWaiterIfUnused,
    markEntryReady,
    disposeCacheEntry,
    disposeDetachedResource,
    releaseUnusedReadyEntry,
    releaseKey,
    commitAssetStage,
    downgradeAsset,
    releaseCommittedOnUnregister,
    forceEvictAssetCommitted,
    reapUnreferenced,
    evictStage,
    forceEvictTo,
    disposeAllEntries
  };
}
