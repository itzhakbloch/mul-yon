// public/src/net/spatial-aoi.js
// Pure 2D/XZ spatial hash grid with hysteresis and tiered interest deltas.

import { NET_CONFIG } from "./net-config.js";

const TIERS = Object.freeze(["near", "mid", "far", "unload"]);

/** @param {number} n */
function finite(n) {
  return typeof n === "number" && Number.isFinite(n);
}

function distSq(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

function normTiers(tiers, fallbackRadius, fallbackHysteresis) {
  const h = finite(fallbackHysteresis) ? Math.max(0, fallbackHysteresis) : 0;
  const src = tiers && typeof tiers === "object" ? tiers : {};
  const near = finite(src.near) ? Math.max(0, src.near) : Math.max(0, fallbackRadius);
  const mid = finite(src.mid) ? Math.max(near, src.mid) : near;
  const far = finite(src.far) ? Math.max(mid, src.far) : mid;
  return {
    near,
    mid,
    far,
    // Exit radii include hysteresis (enter is base radius).
    nearExit: near + h,
    midExit: mid + h,
    farExit: far + h,
    maxNear: Number.isInteger(src.maxNear) && src.maxNear >= 0 ? src.maxNear : Infinity,
  };
}

/**
 * @param {{cellSize?: number, defaultRadius?: number, hysteresis?: number}} [options]
 */
export function createSpatialAoi(options = {}) {
  const cellSize = finite(options.cellSize) && options.cellSize > 0 ? options.cellSize : NET_CONFIG.aoiCellSize;
  const defaultRadius = finite(options.defaultRadius) ? options.defaultRadius : NET_CONFIG.aoiRadius;
  const hysteresis = finite(options.hysteresis) ? options.hysteresis : NET_CONFIG.aoiHysteresis;

  /** @type {Map<string, {id:string,x:number,z:number,meta:any,cellKey:string}>} */
  const entities = new Map();
  /** @type {Map<string, Set<string>>} */
  const cells = new Map();
  /** @type {Map<string, {x:number,z:number,tiers:any,known:Map<string,string>}>} */
  const observers = new Map();

  // Scratch reused per query/update to reduce GC churn.
  const scratchIds = [];
  const scratchNear = [];
  const scratchKnown = new Set();

  function cellCoord(v) { return Math.floor(v / cellSize); }
  function cellKey(cx, cz) { return `${cx},${cz}`; }
  function keyFor(x, z) { return cellKey(cellCoord(x), cellCoord(z)); }

  function addToCell(id, key) {
    let bucket = cells.get(key);
    if (!bucket) { bucket = new Set(); cells.set(key, bucket); }
    bucket.add(id);
  }
  function removeFromCell(id, key) {
    const bucket = cells.get(key);
    if (!bucket) return;
    bucket.delete(id);
    if (bucket.size === 0) cells.delete(key); // clean empty bucket
  }

  function classify(dist, prevTier, t) {
    // Hysteresis: keep current tier until it exits the larger exit radius.
    if (prevTier === "near") {
      if (dist <= t.nearExit) return "near";
      if (dist <= t.midExit) return "mid";
      if (dist <= t.farExit) return "far";
      return "unload";
    }
    if (prevTier === "mid") {
      if (dist <= t.near) return "near";
      if (dist <= t.midExit) return "mid";
      if (dist <= t.farExit) return "far";
      return "unload";
    }
    if (prevTier === "far") {
      if (dist <= t.near) return "near";
      if (dist <= t.mid) return "mid";
      if (dist <= t.farExit) return "far";
      return "unload";
    }
    // new / unloaded
    if (dist <= t.near) return "near";
    if (dist <= t.mid) return "mid";
    if (dist <= t.far) return "far";
    return "unload";
  }

  function upsert(id, x, z, meta = undefined) {
    if (typeof id !== "string" || !id) return { ok: false, reason: "invalid-id" };
    if (!finite(x) || !finite(z)) return { ok: false, reason: "invalid-position" };
    const nextKey = keyFor(x, z);
    const prev = entities.get(id);
    if (prev) {
      if (prev.cellKey !== nextKey) {
        removeFromCell(id, prev.cellKey);
        addToCell(id, nextKey);
      }
      prev.x = x; prev.z = z; prev.meta = meta; prev.cellKey = nextKey;
      return { ok: true, created: false };
    }
    entities.set(id, { id, x, z, meta, cellKey: nextKey });
    addToCell(id, nextKey);
    return { ok: true, created: true };
  }

  function remove(id) {
    const prev = entities.get(id);
    if (!prev) return false;
    removeFromCell(id, prev.cellKey);
    entities.delete(id);
    for (const obs of observers.values()) {
      obs.known.delete(id);
    }
    return true;
  }

  function queryRadius(cx, cz, radius, out = null) {
    const r = finite(radius) ? Math.max(0, radius) : 0;
    const result = Array.isArray(out) ? out : [];
    result.length = 0;
    if (!finite(cx) || !finite(cz)) return result;
    const minCx = cellCoord(cx - r);
    const maxCx = cellCoord(cx + r);
    const minCz = cellCoord(cz - r);
    const maxCz = cellCoord(cz + r);
    const rSq = r * r;
    for (let gz = minCz; gz <= maxCz; gz += 1) {
      for (let gx = minCx; gx <= maxCx; gx += 1) {
        const bucket = cells.get(cellKey(gx, gz));
        if (!bucket) continue;
        for (const id of bucket) {
          const e = entities.get(id);
          if (!e) continue;
          if (distSq(cx, cz, e.x, e.z) <= rSq) result.push(id);
        }
      }
    }
    return result;
  }

  function updateObserver(observerId, cx, cz, tiersInput = undefined) {
    if (typeof observerId !== "string" || !observerId) {
      return { ok: false, reason: "invalid-observer" };
    }
    if (!finite(cx) || !finite(cz)) return { ok: false, reason: "invalid-position" };
    const t = normTiers(tiersInput, defaultRadius, hysteresis);
    let obs = observers.get(observerId);
    if (!obs) {
      obs = { x: cx, z: cz, tiers: t, known: new Map() };
      observers.set(observerId, obs);
    } else {
      obs.x = cx; obs.z = cz; obs.tiers = t;
    }

    const maxR = t.farExit;
    scratchIds.length = 0;
    queryRadius(cx, cz, maxR, scratchIds);

    scratchNear.length = 0;
    const entered = [];
    const updated = [];
    const exited = [];
    scratchKnown.clear();

    for (let i = 0; i < scratchIds.length; i += 1) {
      const id = scratchIds[i];
      if (id === observerId) continue;
      const e = entities.get(id);
      if (!e) continue;
      const d = Math.sqrt(distSq(cx, cz, e.x, e.z));
      const prevTier = obs.known.get(id) || "unload";
      const nextTier = classify(d, prevTier, t);
      scratchKnown.add(id);
      if (nextTier === "unload") {
        if (prevTier !== "unload") { obs.known.delete(id); exited.push({ id, tier: prevTier }); }
        continue;
      }
      if (nextTier === "near") scratchNear.push({ id, d, prevTier, nextTier });
      if (prevTier === "unload") {
        obs.known.set(id, nextTier);
        entered.push({ id, tier: nextTier, d, x: e.x, z: e.z, meta: e.meta });
      } else if (prevTier !== nextTier) {
        obs.known.set(id, nextTier);
        updated.push({ id, from: prevTier, to: nextTier, d, x: e.x, z: e.z, meta: e.meta });
      } else {
        // Same tier: no delta, but keep known.
      }
    }

    // Anything previously known but no longer in radius is exited.
    for (const [id, prevTier] of obs.known) {
      if (scratchKnown.has(id)) continue;
      obs.known.delete(id);
      exited.push({ id, tier: prevTier });
    }

    // Cap near tier by nearest distance.
    scratchNear.sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    let nearCount = 0;
    for (let i = 0; i < scratchNear.length; i += 1) {
      const item = scratchNear[i];
      nearCount += 1;
      if (nearCount > t.maxNear) {
        // Demote overflow near -> mid in deltas/known state.
        obs.known.set(item.id, "mid");
        if (item.prevTier === "near") {
          // Was near, now demoted: report as update.
          updated.push({ id: item.id, from: "near", to: "mid", d: item.d, x: entities.get(item.id)?.x, z: entities.get(item.id)?.z, meta: entities.get(item.id)?.meta });
          // Remove stale entered record if any.
          for (let j = entered.length - 1; j >= 0; j -= 1) {
            if (entered[j].id === item.id) { entered[j].tier = "mid"; break; }
          }
        } else if (item.prevTier === "unload") {
          for (let j = entered.length - 1; j >= 0; j -= 1) {
            if (entered[j].id === item.id) { entered[j].tier = "mid"; break; }
          }
        } else if (item.prevTier === "mid" || item.prevTier === "far") {
          // Would have been promoted to near, but cap demotes: keep as mid (no-op delta).
          for (let j = updated.length - 1; j >= 0; j -= 1) {
            if (updated[j].id === item.id) { updated.splice(j, 1); break; }
          }
        }
      }
    }

    return { ok: true, observerId, entered, updated, exited, tiers: { near: t.near, mid: t.mid, far: t.far } };
  }

  function removeObserver(observerId) {
    return observers.delete(observerId);
  }

  function getEntity(id) {
    const e = entities.get(id);
    return e ? { id: e.id, x: e.x, z: e.z, meta: e.meta } : null;
  }

  function getStats() {
    let bucketCount = 0;
    for (const b of cells.values()) bucketCount += b.size;
    return { entities: entities.size, cells: cells.size, cellMemberships: bucketCount, observers: observers.size };
  }

  function clear() {
    entities.clear();
    cells.clear();
    observers.clear();
  }

  return {
    upsert,
    remove,
    queryRadius,
    updateObserver,
    removeObserver,
    getEntity,
    getStats,
    clear,
    cellSize,
    tiers: TIERS,
  };
}
