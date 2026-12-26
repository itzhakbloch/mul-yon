// Pure math, stage normalization, 3-signal scoring, hysteresis evaluation,
// and zero-allocation animated ID ranking for asset-stream-scheduler.js.
// Zero Three.js, DOM, network, or sibling module imports (Node-runnable).

export const STREAM_STAGES = Object.freeze({
  PROXY: 0,
  LOD1: 1,
  LOD0: 2
});

export const RESIDENCY_POLICIES = Object.freeze({
  SHARED_PERSISTENT: "shared-persistent",
  STREAMABLE: "streamable"
});

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function normalizeStageSpec(spec, stage, hysteresisFactor) {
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

export function getStageSpec(asset, stage) {
  if (stage === STREAM_STAGES.LOD0) return asset.stages.lod0;
  if (stage === STREAM_STAGES.LOD1) return asset.stages.lod1;
  return null;
}

export function stageName(stage) {
  return stage === STREAM_STAGES.LOD0 ? "lod0" : stage === STREAM_STAGES.LOD1 ? "lod1" : "proxy";
}

export function hasFilterMatch(candidateIds, id) {
  if (!candidateIds) return true;
  if (typeof candidateIds.has === "function") return candidateIds.has(id);
  if (Array.isArray(candidateIds)) return candidateIds.indexOf(id) !== -1;
  return true;
}

export function sortRecordsDesc(list, count) {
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

export function createObserverScratch() {
  return {
    x: 0, z: 0, lookX: 0, lookZ: 0, fx: 0, fz: 0, hasForward: false
  };
}

export function fillObserver(observer, out, lookaheadSec, maxLookaheadMeters) {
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

  out.x = ox;
  out.z = oz;
  out.lookX = lookX;
  out.lookZ = lookZ;
  out.fx = fx;
  out.fz = fz;
  out.hasForward = hasForward;
  return out;
}

export function computeAssetSignal(asset, obs, forwardConeBoost) {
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

export function desiredStageForAsset(asset, inAoi = true) {
  if (!inAoi && asset.residency !== RESIDENCY_POLICIES.SHARED_PERSISTENT) {
    return STREAM_STAGES.PROXY;
  }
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

export function chooseProgressiveStage(asset, desired, lod1Ready) {
  if (
    asset.residency === RESIDENCY_POLICIES.STREAMABLE
    && asset.committedStage === STREAM_STAGES.PROXY
    && asset.stages.lod1
    && desired === STREAM_STAGES.LOD0
  ) {
    const lod1Fail = asset.failures[STREAM_STAGES.LOD1];
    if (lod1Ready || !lod1Fail.givenUp) {
      return STREAM_STAGES.LOD1;
    }
  }
  return desired;
}

/**
 * Select up to `maxActiveSkinnedCharacters` animated/rigged IDs ranked by
 * distance and forward cone, writing into caller-owned `outIds` (zero allocation).
 */
export function rankActiveAnimatedIds(
  assets,
  obs,
  outIds,
  animCandidates,
  maxActiveSkinnedCharacters,
  forwardConeBoost,
  candidateIds
) {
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
