// Deterministic seeded PRNG and value-noise helpers for biome generators.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or wall clock.
// Mulberry32 keeps identical output for identical seeds across platforms.

export const BIOME_RNG_VERSION = 1;

/** Normalize any integer-ish seed into an unsigned 32-bit integer. */
export function normalizeSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) return Math.floor(seed) >>> 0;
  if (typeof seed === "string" && seed.length > 0) {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
  return 0;
}

/** Mulberry32 generator. All helpers are closure-bound, so destructuring is safe. */
export function createRng(seed = 0) {
  let state = normalizeSeed(seed);
  const initial = state;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const range = (min, max) => min + (max - min) * next();
  const int = (min, max) => Math.floor(range(min, max + 1));
  const chance = probability => next() < probability;
  const pick = array => (Array.isArray(array) && array.length > 0 ? array[int(0, array.length - 1)] : undefined);
  const fork = () => createRng(Math.floor(next() * 4294967296));
  return { version: BIOME_RNG_VERSION, seed: initial, next, range, int, chance, pick, fork };
}

function hash2D(seed, x, y) {
  let h = (seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), h | 1);
  h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
  return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
}

function hash3D(seed, x, y, z) {
  let h = (seed ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

export function valueNoise2D(seed, x, y) {
  const sx = normalizeSeed(seed);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const top = lerp(hash2D(sx, x0, y0), hash2D(sx, x0 + 1, y0), tx);
  const bottom = lerp(hash2D(sx, x0, y0 + 1), hash2D(sx, x0 + 1, y0 + 1), tx);
  return lerp(top, bottom, ty);
}

export function valueNoise3D(seed, x, y, z) {
  const sx = normalizeSeed(seed);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const tx = smooth(x - x0);
  const ty = smooth(y - y0);
  const tz = smooth(z - z0);
  const c000 = hash3D(sx, x0, y0, z0);
  const c100 = hash3D(sx, x0 + 1, y0, z0);
  const c010 = hash3D(sx, x0, y0 + 1, z0);
  const c110 = hash3D(sx, x0 + 1, y0 + 1, z0);
  const c001 = hash3D(sx, x0, y0, z0 + 1);
  const c101 = hash3D(sx, x0 + 1, y0, z0 + 1);
  const c011 = hash3D(sx, x0, y0 + 1, z0 + 1);
  const c111 = hash3D(sx, x0 + 1, y0 + 1, z0 + 1);
  const x00 = lerp(c000, c100, tx);
  const x10 = lerp(c010, c110, tx);
  const x01 = lerp(c001, c101, tx);
  const x11 = lerp(c011, c111, tx);
  return lerp(lerp(x00, x10, ty), lerp(x01, x11, ty), tz);
}

/** Fractal Brownian motion in [0, 1]; octave amplitudes are normalized. */
export function fbm2D(seed, x, y, options = {}) {
  const octaves = Math.max(1, Math.min(8, Math.floor(options.octaves ?? 4)));
  const lacunarity = Number.isFinite(options.lacunarity) ? options.lacunarity : 2;
  const gain = Number.isFinite(options.gain) ? options.gain : 0.5;
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += valueNoise2D(seed + octave * 1013, x * frequency, y * frequency) * amplitude;
    total += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return total > 0 ? sum / total : 0;
}

export function fbm3D(seed, x, y, z, options = {}) {
  const octaves = Math.max(1, Math.min(6, Math.floor(options.octaves ?? 3)));
  const lacunarity = Number.isFinite(options.lacunarity) ? options.lacunarity : 2;
  const gain = Number.isFinite(options.gain) ? options.gain : 0.5;
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let total = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    sum += valueNoise3D(seed + octave * 7919, x * frequency, y * frequency, z * frequency) * amplitude;
    total += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return total > 0 ? sum / total : 0;
}
