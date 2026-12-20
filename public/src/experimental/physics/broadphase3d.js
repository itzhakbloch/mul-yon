/**
 * Deterministic 3D spatial-hash broadphase and spatial queries.
 * Pure, zero-dependency, no DOM.
 */

import { assertFinite, assertPositive } from './math.js';
import { assertLayerBits, matchesMask } from './shapes.js';

const DEFAULT_CELL_SIZE = 2;

function cellIndex(v, cellSize) { return Math.floor(v / cellSize); }
function cellKey(cx, cy, cz) { return `${cx},${cy},${cz}`; }

function normalizeId(id) {
  if (typeof id !== 'string' && typeof id !== 'number') throw new TypeError('id must be a string or number');
  if (typeof id === 'number' && !Number.isFinite(id)) throw new TypeError('numeric id must be finite');
  return id;
}

function normalizeBounds(b) {
  if (!b || typeof b !== 'object') throw new TypeError('bounds must be an object');
  const out = {
    minX: assertFinite(b.minX, 'minX'), minY: assertFinite(b.minY, 'minY'), minZ: assertFinite(b.minZ, 'minZ'),
    maxX: assertFinite(b.maxX, 'maxX'), maxY: assertFinite(b.maxY, 'maxY'), maxZ: assertFinite(b.maxZ, 'maxZ'),
  };
  if (out.minX > out.maxX || out.minY > out.maxY || out.minZ > out.maxZ) throw new RangeError('bounds min must be <= max');
  return out;
}

function pairKey(a, b) { return a < b ? `${a}|${b}` : `${b}|${a}`; }

export function createBroadphase3D(options = {}) {
  const cellSize = options.cellSize ?? DEFAULT_CELL_SIZE;
  assertPositive(cellSize, 'cellSize');
  return { cellSize, cells: new Map(), entries: new Map() };
}

const MAX_CELLS_PER_ENTRY = 4096;

function entryKeys(entry, cellSize) {
  const minCx = cellIndex(entry.bounds.minX, cellSize);
  const maxCx = cellIndex(entry.bounds.maxX, cellSize);
  const minCy = cellIndex(entry.bounds.minY, cellSize);
  const maxCy = cellIndex(entry.bounds.maxY, cellSize);
  const minCz = cellIndex(entry.bounds.minZ, cellSize);
  const maxCz = cellIndex(entry.bounds.maxZ, cellSize);
  const count = (maxCx - minCx + 1) * (maxCy - minCy + 1) * (maxCz - minCz + 1);
  if (!Number.isFinite(count) || count > MAX_CELLS_PER_ENTRY) {
    // Oversized entry (e.g. infinite plane): mark as global sentinel.
    return { keys: ['__global__'], minCx, maxCx, minCy, maxCy, minCz, maxCz, global: true };
  }
  const keys = [];
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cz = minCz; cz <= maxCz; cz++) keys.push(cellKey(cx, cy, cz));
    }
  }
  return { keys, minCx, maxCx, minCy, maxCy, minCz, maxCz, global: false };
}

export function upsertBroadphaseEntry(bp, entry) {
  if (!bp || !(bp.cells instanceof Map)) throw new TypeError('bp must be a broadphase');
  if (!entry || typeof entry !== 'object') throw new TypeError('entry must be an object');
  const id = normalizeId(entry.id);
  const bounds = normalizeBounds(entry.bounds ?? entry);
  const layer = entry.layer ?? 0xffff;
  assertLayerBits(layer, 'layer');
  const isStatic = !!entry.isStatic;
  const isSleeping = !!entry.isSleeping;
  const prev = bp.entries.get(id);
  if (prev) {
    const minCx = cellIndex(bounds.minX, bp.cellSize);
    const maxCx = cellIndex(bounds.maxX, bp.cellSize);
    const minCy = cellIndex(bounds.minY, bp.cellSize);
    const maxCy = cellIndex(bounds.maxY, bp.cellSize);
    const minCz = cellIndex(bounds.minZ, bp.cellSize);
    const maxCz = cellIndex(bounds.maxZ, bp.cellSize);
    const count = (maxCx - minCx + 1) * (maxCy - minCy + 1) * (maxCz - minCz + 1);
    const isGlobal = !Number.isFinite(count) || count > MAX_CELLS_PER_ENTRY;
    if (
      prev._global === isGlobal &&
      prev.minCx === minCx && prev.maxCx === maxCx &&
      prev.minCy === minCy && prev.maxCy === maxCy &&
      prev.minCz === minCz && prev.maxCz === maxCz
    ) {
      prev.bounds.minX = bounds.minX; prev.bounds.minY = bounds.minY; prev.bounds.minZ = bounds.minZ;
      prev.bounds.maxX = bounds.maxX; prev.bounds.maxY = bounds.maxY; prev.bounds.maxZ = bounds.maxZ;
      prev.layer = layer;
      prev.isStatic = isStatic;
      prev.isSleeping = isSleeping;
      return id;
    }
    removeBroadphaseEntry(bp, id);
  }
  const rec = { id, bounds, layer, isStatic, isSleeping };
  const { keys, minCx, maxCx, minCy, maxCy, minCz, maxCz, global } = entryKeys(rec, bp.cellSize);
  rec.minCx = minCx; rec.maxCx = maxCx; rec.minCy = minCy; rec.maxCy = maxCy; rec.minCz = minCz; rec.maxCz = maxCz;
  rec._global = global;
  rec._keys = keys;
  for (const key of keys) {
    let bucket = bp.cells.get(key);
    if (!bucket) { bucket = []; bp.cells.set(key, bucket); }
    bucket.push(id);
  }
  bp.entries.set(id, rec);
  return id;
}

export function removeBroadphaseEntry(bp, id) {
  normalizeId(id);
  const rec = bp.entries.get(id);
  if (!rec) return false;
  const keys = rec._keys || [];
  if (keys.length > 0) {
    for (const key of keys) {
      const bucket = bp.cells.get(key);
      if (!bucket) continue;
      const idx = bucket.indexOf(id);
      if (idx >= 0) bucket.splice(idx, 1);
      if (bucket.length === 0) bp.cells.delete(key);
    }
  } else {
    for (let cx = rec.minCx; cx <= rec.maxCx; cx++) {
      for (let cy = rec.minCy; cy <= rec.maxCy; cy++) {
        for (let cz = rec.minCz; cz <= rec.maxCz; cz++) {
          const key = cellKey(cx, cy, cz);
          const bucket = bp.cells.get(key);
          if (!bucket) continue;
          const idx = bucket.indexOf(id);
          if (idx >= 0) bucket.splice(idx, 1);
          if (bucket.length === 0) bp.cells.delete(key);
        }
      }
    }
  }
  bp.entries.delete(id);
  return true;
}

export function clearBroadphase(bp) { bp.cells.clear(); bp.entries.clear(); }

export function queryAabb3(bp, bounds, options = {}) {
  if (!bp || !(bp.cells instanceof Map)) throw new TypeError('bp must be a broadphase');
  const b = normalizeBounds(bounds);
  const layerMask = options.layerMask ?? 0xffff;
  assertLayerBits(layerMask, 'layerMask');
  const excludeId = options.excludeId;
  const minCx = cellIndex(b.minX, bp.cellSize);
  const maxCx = cellIndex(b.maxX, bp.cellSize);
  const minCy = cellIndex(b.minY, bp.cellSize);
  const maxCy = cellIndex(b.maxY, bp.cellSize);
  const minCz = cellIndex(b.minZ, bp.cellSize);
  const maxCz = cellIndex(b.maxZ, bp.cellSize);
  const out = [];
  const seen = new Set();
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = bp.cells.get(cellKey(cx, cy, cz));
        if (!bucket) continue;
        for (const id of bucket) {
          if (id === excludeId || seen.has(id)) continue;
          seen.add(id);
          const rec = bp.entries.get(id);
          if (!rec) continue;
          if (!matchesMask(rec.layer, layerMask)) continue;
          const rb = rec.bounds;
          if (rb.maxX < b.minX || rb.minX > b.maxX || rb.maxY < b.minY || rb.minY > b.maxY || rb.maxZ < b.minZ || rb.minZ > b.maxZ) continue;
          out.push(id);
        }
      }
    }
  }
  out.sort((a, b2) => (a > b2 ? 1 : a < b2 ? -1 : 0));
  return out;
}

export function querySphere(bp, center, radius, options = {}) {
  if (!center || typeof center !== 'object') throw new TypeError('center must be an object');
  const r = assertPositive(radius, 'radius');
  const cx = assertFinite(center.x, 'center.x');
  const cy = assertFinite(center.y, 'center.y');
  const cz = assertFinite(center.z, 'center.z');
  const candidates = queryAabb3(bp, { minX: cx - r, minY: cy - r, minZ: cz - r, maxX: cx + r, maxY: cy + r, maxZ: cz + r }, options);
  // Narrow to sphere-vs-AABB distance check.
  const out = [];
  for (const id of candidates) {
    const rec = bp.entries.get(id);
    if (!rec) continue;
    const b = rec.bounds;
    const dx = Math.max(b.minX - cx, 0, cx - b.maxX);
    const dy = Math.max(b.minY - cy, 0, cy - b.maxY);
    const dz = Math.max(b.minZ - cz, 0, cz - b.maxZ);
    if (dx * dx + dy * dy + dz * dz <= r * r) out.push(id);
  }
  return out;
}

function _pairSort(a, b) {
  return (a[0] > b[0] ? 1 : a[0] < b[0] ? -1 : (a[1] > b[1] ? 1 : a[1] < b[1] ? -1 : 0));
}

export function generatePairs3DInto(bp, out, seen, options = {}) {
  if (!bp || !(bp.cells instanceof Map)) throw new TypeError('bp must be a broadphase');
  const includeStaticStatic = options.includeStaticStatic ?? false;
  const includeSleepingPairs = options.includeSleepingPairs ?? false;
  const layerMask = options.layerMask ?? 0xffff;
  assertLayerBits(layerMask, 'layerMask');
  out.length = 0;
  seen.clear();
  // Reusable tuple pool on bp to avoid per-pair [lo,hi] allocation.
  const pool = (bp._pairTuplePool ??= []);
  let poolIdx = 0;
  for (const bucket of bp.cells.values()) {
    for (let i = 0; i < bucket.length; i++) {
      const idA = bucket[i];
      const a = bp.entries.get(idA);
      if (!a) continue;
      for (let j = i + 1; j < bucket.length; j++) {
        const idB = bucket[j];
        const b = bp.entries.get(idB);
        if (!b) continue;
        const lo = idA < idB ? idA : idB;
        const hi = idA < idB ? idB : idA;
        const key = pairKey(lo, hi);
        if (seen.has(key)) continue;
        seen.add(key);
        if (!matchesMask(a.layer, layerMask) || !matchesMask(b.layer, layerMask)) continue;
        if (!includeStaticStatic && a.isStatic && b.isStatic) continue;
        if (!includeSleepingPairs && a.isSleeping && b.isSleeping) continue;
        const ab = a.bounds, bb = b.bounds;
        if (ab.maxX < bb.minX || ab.minX > bb.maxX || ab.maxY < bb.minY || ab.minY > bb.maxY || ab.maxZ < bb.minZ || ab.minZ > bb.maxZ) continue;
        let tuple = pool[poolIdx];
        if (tuple) { tuple[0] = lo; tuple[1] = hi; } else { tuple = [lo, hi]; pool[poolIdx] = tuple; }
        poolIdx++;
        out.push(tuple);
      }
    }
  }
  out.sort(_pairSort);
  return out;
}

export function generatePairs3D(bp, options = {}) {
  return generatePairs3DInto(bp, [], new Set(), options);
}

export function bruteForcePairs3D(entries, options = {}) {
  const includeStaticStatic = options.includeStaticStatic ?? false;
  const includeSleepingPairs = options.includeSleepingPairs ?? false;
  const layerMask = options.layerMask ?? 0xffff;
  assertLayerBits(layerMask, 'layerMask');
  const list = entries.map((e) => ({
    id: normalizeId(e.id),
    bounds: normalizeBounds(e.bounds ?? e),
    layer: e.layer ?? 0xffff,
    isStatic: !!e.isStatic,
    isSleeping: !!e.isSleeping,
  }));
  const out = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (!matchesMask(a.layer, layerMask) || !matchesMask(b.layer, layerMask)) continue;
      if (!includeStaticStatic && a.isStatic && b.isStatic) continue;
      if (!includeSleepingPairs && a.isSleeping && b.isSleeping) continue;
      const ab = a.bounds, bb = b.bounds;
      if (ab.maxX < bb.minX || ab.minX > bb.maxX || ab.maxY < bb.minY || ab.minY > bb.maxY || ab.maxZ < bb.minZ || ab.minZ > bb.maxZ) continue;
      const lo = a.id < b.id ? a.id : b.id;
      const hi = a.id < b.id ? b.id : a.id;
      out.push([lo, hi]);
    }
  }
  out.sort((p, q) => (p[0] > q[0] ? 1 : p[0] < q[0] ? -1 : (p[1] > q[1] ? 1 : p[1] < q[1] ? -1 : 0)));
  return out;
}

// Roadmap-friendly aliases.
export function overlapAABB(bp, bounds, options = {}) { return queryAabb3(bp, bounds, options); }
export function overlapSphere(bp, center, radius, options = {}) { return querySphere(bp, center, radius, options); }
export function getBroadphaseStats(bp) {
  let maxBucket = 0;
  for (const bucket of bp.cells.values()) if (bucket.length > maxBucket) maxBucket = bucket.length;
  return { cellSize: bp.cellSize, cellCount: bp.cells.size, entryCount: bp.entries.size, maxBucketSize: maxBucket };
}
