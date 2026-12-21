// Shared helpers for the Brooklyn procedural PBR texture generators.
// Split out of brooklyn-pbr.js. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

// Procedural PBR Canvas texture factory for Brooklyn (atlantic-ave & greenpoint).
// Every texture is pushed into `disposables` so realm transitions release 100% of GPU memory.
// Every factory is Node-safe: without a DOM canvas it returns null maps instead of throwing.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function hash2D(seed, x, y) {
  let h = Math.imul(x ^ seed, 374761393) + Math.imul(y ^ (seed >>> 1), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function hasCanvasSupport() {
  return typeof document !== "undefined" && typeof document.createElement === "function";
}

export function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function registerTexture(THREE, canvas, disposables, options = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = options.wrapS ?? THREE.RepeatWrapping;
  tex.wrapT = options.wrapT ?? THREE.RepeatWrapping;
  if (options.repeat) {
    tex.repeat.set(options.repeat[0], options.repeat[1]);
  }
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  // Trilinear mip filtering is what keeps dense brick courses, sidewalk joints,
  // and asphalt grit from moire-shimmering as the camera slides past a facade.
  // Anisotropy is raised afterwards by the adapter from the renderer's real max.
  tex.generateMipmaps = true;
  if (THREE.LinearMipmapLinearFilter !== undefined) tex.minFilter = THREE.LinearMipmapLinearFilter;
  if (THREE.LinearFilter !== undefined) tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = options.anisotropy ?? 4;
  tex.needsUpdate = true;
  if (Array.isArray(disposables)) disposables.push(tex);
  return tex;
}

export function emptyTriplet() {
  return { map: null, bumpMap: null, roughnessMap: null };
}

export function grain(ctx, width, height, count, seed, alpha = 0.08) {
  for (let i = 0; i < count; i += 1) {
    const x = hash2D(seed + i, i, 3) * width;
    const y = hash2D(seed + i * 7, i, 11) * height;
    const light = hash2D(seed + i * 13, i, 19) > 0.5;
    ctx.fillStyle = light ? `rgba(255,246,232,${alpha})` : `rgba(36,30,26,${alpha})`;
    ctx.fillRect(x, y, 1 + (i % 2), 1);
  }
}

/**
 * Tileable running-bond brick maps (neutral warm albedo so building.brick tints cleanly).
 * Dense 1980s Brooklyn courses with per-brick tone variation, recessed mortar,
 * soot streaks, chipped edges, and a crisp bump/roughness split.
 */
