/**
 * 2D XZ uniform-grid spatial hash for broadphase queries.
 * Deterministic insertion/query ordering by numeric id / insertion sequence.
 * Pure, zero-dependency, no DOM.
 */

import { assertFinite, assertPositive } from './math.js';
import { getShapeBounds } from './shapes.js';

const DEFAULT_CELL_SIZE = 4;

function cellIndex(value, cellSize) {
  // Math.floor handles negative coordinates correctly.
  return Math.floor(value / cellSize);
}

function cellKey(cx, cz) {
  return `${cx},${cz}`;
}

function normalizeId(id) {
  if (typeof id !== 'string' && typeof id !== 'number') {
    throw new TypeError('id must be a string or number');
  }
  if (typeof id === 'number' && !Number.isFinite(id)) {
    throw new TypeError('numeric id must be finite');
  }
  return id;
}

function boundsFromEntry(entry) {
  if (entry.bounds) return entry.bounds;
  if (entry.shape && entry.position) return getShapeBounds(entry.shape, entry.position);
  throw new TypeError('entry requires bounds or shape+position');
}

export function createSpatialHash(options = {}) {
  const cellSize = options.cellSize ?? DEFAULT_CELL_SIZE;
  assertPositive(cellSize, 'cellSize');
  return {
    cellSize,
    cells: new Map(), // key -> Set<id>
    entries: new Map(), // id -> { id, bounds, minCx, maxCx, minCz, maxCz }
  };
}

function getCellKeysForBounds(bounds, cellSize) {
  assertFinite(bounds.minX, 'bounds.minX');
  assertFinite(bounds.maxX, 'bounds.maxX');
  assertFinite(bounds.minZ, 'bounds.minZ');
  assertFinite(bounds.maxZ, 'bounds.maxZ');
  if (bounds.minX > bounds.maxX || bounds.minZ > bounds.maxZ) {
    throw new RangeError('bounds min must be <= max');
  }
  const minCx = cellIndex(bounds.minX, cellSize);
  const maxCx = cellIndex(bounds.maxX, cellSize);
  const minCz = cellIndex(bounds.minZ, cellSize);
  const maxCz = cellIndex(bounds.maxZ, cellSize);
  const keys = [];
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      keys.push(cellKey(cx, cz));
    }
  }
  return { keys, minCx, maxCx, minCz, maxCz };
}

export function insertIntoHash(hash, entry) {
  if (!hash || typeof hash !== 'object' || !(hash.cells instanceof Map)) {
    throw new TypeError('hash must be a spatial hash');
  }
  if (!entry || typeof entry !== 'object') throw new TypeError('entry must be an object');
  const id = normalizeId(entry.id);
  if (hash.entries.has(id)) {
    throw new Error(`spatial hash already contains id "${String(id)}"`);
  }
  const bounds = boundsFromEntry(entry);
  const { keys, minCx, maxCx, minCz, maxCz } = getCellKeysForBounds(bounds, hash.cellSize);
  for (const key of keys) {
    let bucket = hash.cells.get(key);
    if (!bucket) {
      bucket = new Set();
      hash.cells.set(key, bucket);
    }
    bucket.add(id);
  }
  hash.entries.set(id, {
    id,
    bounds: { minX: bounds.minX, maxX: bounds.maxX, minY: bounds.minY, maxY: bounds.maxY, minZ: bounds.minZ, maxZ: bounds.maxZ },
    minCx, maxCx, minCz, maxCz,
  });
  return id;
}

export function removeFromHash(hash, id) {
  normalizeId(id);
  const record = hash.entries.get(id);
  if (!record) return false;
  for (let cx = record.minCx; cx <= record.maxCx; cx++) {
    for (let cz = record.minCz; cz <= record.maxCz; cz++) {
      const key = cellKey(cx, cz);
      const bucket = hash.cells.get(key);
      if (!bucket) continue;
      bucket.delete(id);
      if (bucket.size === 0) hash.cells.delete(key);
    }
  }
  hash.entries.delete(id);
  return true;
}

export function updateInHash(hash, entry) {
  if (!entry || typeof entry !== 'object') throw new TypeError('entry must be an object');
  const id = normalizeId(entry.id);
  removeFromHash(hash, id);
  return insertIntoHash(hash, entry);
}

export function upsertInHash(hash, entry) {
  const id = normalizeId(entry?.id);
  if (hash.entries.has(id)) removeFromHash(hash, id);
  return insertIntoHash(hash, entry);
}

export function clearHash(hash) {
  hash.cells.clear();
  hash.entries.clear();
}

export function queryAabb(hash, bounds, options = {}) {
  if (!hash || typeof hash !== 'object' || !(hash.cells instanceof Map)) {
    throw new TypeError('hash must be a spatial hash');
  }
  const b = {
    minX: bounds.minX, maxX: bounds.maxX,
    minY: bounds.minY ?? -Infinity, maxY: bounds.maxY ?? Infinity,
    minZ: bounds.minZ, maxZ: bounds.maxZ,
  };
  const { keys } = getCellKeysForBounds({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ }, hash.cellSize);
  const out = [];
  const seen = new Set();
  const excludeId = options.excludeId;
  for (const key of keys) {
    const bucket = hash.cells.get(key);
    if (!bucket) continue;
    for (const id of bucket) {
      if (id === excludeId || seen.has(id)) continue;
      seen.add(id);
      const record = hash.entries.get(id);
      if (!record) continue;
      const rb = record.bounds;
      // AABB overlap (inclusive on touching; broadphase may include touching).
      if (rb.maxX < b.minX || rb.minX > b.maxX) continue;
      if (rb.maxZ < b.minZ || rb.minZ > b.maxZ) continue;
      if (rb.maxY < b.minY || rb.minY > b.maxY) continue;
      out.push(id);
    }
  }
  // Deterministic order for tests/debugging.
  out.sort((a, b2) => (a > b2 ? 1 : a < b2 ? -1 : 0));
  return out;
}

export function getHashEntry(hash, id) {
  const record = hash.entries.get(id);
  if (!record) return null;
  return {
    id: record.id,
    bounds: { ...record.bounds },
  };
}

export function getHashStats(hash) {
  let maxBucket = 0;
  for (const bucket of hash.cells.values()) {
    if (bucket.size > maxBucket) maxBucket = bucket.size;
  }
  return {
    cellSize: hash.cellSize,
    cellCount: hash.cells.size,
    entryCount: hash.entries.size,
    maxBucketSize: maxBucket,
  };
}
