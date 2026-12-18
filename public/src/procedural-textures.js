/**
 * procedural-textures.js
 * Pure recipe/config exports (Node-safe, zero DOM) + browser Canvas generators
 * for Brooklyn stylized-realism textures.
 *
 * WebGL 1 strict rule: every generated texture uses power-of-two dimensions
 * (256x256 or 512x512) and exposes a deterministic seed + tileable flag so
 * seams repeat cleanly. No external assets, no dependencies.
 */

export const PROCEDURAL_TEXTURES_VERSION = 1;

export const POT_SIZES = Object.freeze([256, 512]);

export const TEXTURE_VARIANTS = Object.freeze({
  asphalt: Object.freeze(["plain", "lane", "crosswalk"]),
  "brick-brownstone": Object.freeze(["brick", "brownstone"]),
  sidewalk: Object.freeze(["default"]),
  "window-pane": Object.freeze(["warm", "cool"]),
  "wood-awning": Object.freeze(["planks", "striped"])
});

function freezeRecipe(recipe) {
  return Object.freeze({
    ...recipe,
    size: Object.freeze({ width: recipe.width, height: recipe.height }),
    variants: Object.freeze([...(recipe.variants || [])]),
    defaultOptions: Object.freeze({ ...(recipe.defaultOptions || {}) })
  });
}

export const PROCEDURAL_TEXTURE_RECIPES = Object.freeze([
  freezeRecipe({
    key: "asphalt",
    label: "Asphalt",
    width: 512,
    height: 512,
    seed: 1337,
    tileable: true,
    variants: TEXTURE_VARIANTS.asphalt,
    defaultOptions: { variant: "plain" },
    description: "Road asphalt with grit, subtle cracks, and optional lane/crosswalk markings."
  }),
  freezeRecipe({
    key: "brick-brownstone",
    label: "Brick / Brownstone",
    width: 512,
    height: 512,
    seed: 2048,
    tileable: true,
    variants: TEXTURE_VARIANTS["brick-brownstone"],
    defaultOptions: { variant: "brownstone" },
    description: "Brick or brownstone wall with mortar lines and subtle per-brick tint variation."
  }),
  freezeRecipe({
    key: "sidewalk",
    label: "Sidewalk",
    width: 512,
    height: 512,
    seed: 3141,
    tileable: true,
    variants: TEXTURE_VARIANTS.sidewalk,
    defaultOptions: { variant: "default" },
    description: "Concrete sidewalk flagstones with joints and subtle weathering."
  }),
  freezeRecipe({
    key: "window-pane",
    label: "Window Pane",
    width: 256,
    height: 256,
    seed: 4096,
    tileable: true,
    variants: TEXTURE_VARIANTS["window-pane"],
    defaultOptions: { variant: "warm" },
    description: "Window pane with warm/cool lit interior variation, mullions, and subtle reflection."
  }),
  freezeRecipe({
    key: "wood-awning",
    label: "Wood / Awning",
    width: 512,
    height: 256,
    seed: 5120,
    tileable: true,
    variants: TEXTURE_VARIANTS["wood-awning"],
    defaultOptions: { variant: "planks" },
    description: "Wood planks or striped storefront awning fabric."
  })
]);

const RECIPE_MAP = new Map(PROCEDURAL_TEXTURE_RECIPES.map((r) => [r.key, r]));

export function isPowerOfTwo(value) {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}

export function listProceduralTextureKeys() {
  return PROCEDURAL_TEXTURE_RECIPES.map((r) => r.key);
}

export function getProceduralTextureRecipe(key) {
  if (typeof key !== "string" || !key) return null;
  return RECIPE_MAP.get(key) || null;
}

export function validateTextureRecipe(recipe) {
  const errors = [];
  if (!recipe || typeof recipe !== "object" || Array.isArray(recipe)) {
    return { ok: false, errors: ["recipe must be an object"] };
  }
  if (typeof recipe.key !== "string" || !recipe.key.trim()) errors.push("key must be a non-empty string");
  if (typeof recipe.label !== "string" || !recipe.label.trim()) errors.push("label must be a non-empty string");
  if (!isPowerOfTwo(recipe.width)) errors.push("width must be a power of two");
  if (!isPowerOfTwo(recipe.height)) errors.push("height must be a power of two");
  if (!Number.isInteger(recipe.seed) || recipe.seed < 0) errors.push("seed must be a non-negative integer");
  if (typeof recipe.tileable !== "boolean") errors.push("tileable must be a boolean");
  if (!Array.isArray(recipe.variants) || recipe.variants.length === 0) {
    errors.push("variants must be a non-empty array");
  } else {
    const seen = new Set();
    for (const v of recipe.variants) {
      if (typeof v !== "string" || !v.trim()) errors.push("variant names must be non-empty strings");
      else if (seen.has(v)) errors.push(`duplicate variant: ${v}`);
      else seen.add(v);
    }
  }
  const defVariant = recipe.defaultOptions && recipe.defaultOptions.variant;
  if (typeof defVariant !== "string" || !recipe.variants?.includes(defVariant)) {
    errors.push("defaultOptions.variant must be a declared variant");
  }
  return { ok: errors.length === 0, errors };
}

export function validateAllProceduralTextureRecipes(recipes = PROCEDURAL_TEXTURE_RECIPES) {
  const errors = [];
  if (!Array.isArray(recipes)) return { ok: false, errors: ["recipes must be an array"] };
  const keys = new Set();
  for (const recipe of recipes) {
    const result = validateTextureRecipe(recipe);
    if (!result.ok) {
      errors.push(...result.errors.map((e) => `${recipe?.key ?? "?"}: ${e}`));
    }
    if (recipe && typeof recipe.key === "string") {
      if (keys.has(recipe.key)) errors.push(`duplicate key: ${recipe.key}`);
      keys.add(recipe.key);
    }
  }
  return { ok: errors.length === 0, errors };
}

function normalizeSeed(seed, fallback) {
  if (Number.isInteger(seed) && seed >= 0) return seed >>> 0;
  return (Number.isInteger(fallback) && fallback >= 0 ? fallback : 0) >>> 0;
}

export function resolveTextureOptions(key, options = {}) {
  const recipe = getProceduralTextureRecipe(key);
  if (!recipe) {
    throw new Error(`Unknown procedural texture key: ${String(key)}`);
  }
  const safe = options && typeof options === "object" && !Array.isArray(options) ? options : {};
  const variant = typeof safe.variant === "string" && recipe.variants.includes(safe.variant)
    ? safe.variant
    : recipe.defaultOptions.variant;
  const width = isPowerOfTwo(safe.width) ? safe.width : recipe.width;
  const height = isPowerOfTwo(safe.height) ? safe.height : recipe.height;
  const seed = normalizeSeed(safe.seed, recipe.seed);
  const tileable = typeof safe.tileable === "boolean" ? safe.tileable : recipe.tileable;
  return { key: recipe.key, variant, width, height, seed, tileable };
}

export function getTextureCacheKey(key, options = {}) {
  const resolved = resolveTextureOptions(key, options);
  // Stable, explicit cache key. Includes tileable so non-tileable debug renders don't collide.
  return [
    "ptx",
    PROCEDURAL_TEXTURES_VERSION,
    resolved.key,
    resolved.variant,
    resolved.width,
    resolved.height,
    resolved.seed,
    resolved.tileable ? "tile" : "notile"
  ].join(":");
}

// --- Deterministic RNG (Mulberry32) + helpers ---

export function createSeededRandom(seed) {
  let t = (seed >>> 0) || 1;
  return function rand() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function hash2(x, y, seed) {
  // Integer hash, deterministic. Wrap-friendly when caller wraps x/y.
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x, y, periodX, periodY, seed) {
  // Tileable value noise over integer lattice periods.
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const tx = smoothstep(x - x0);
  const ty = smoothstep(y - y0);
  const wrap = (v, p) => {
    const m = v % p;
    return m < 0 ? m + p : m;
  };
  const px0 = wrap(x0, periodX);
  const px1 = wrap(x1, periodX);
  const py0 = wrap(y0, periodY);
  const py1 = wrap(y1, periodY);
  const a = hash2(px0, py0, seed);
  const b = hash2(px1, py0, seed);
  const c = hash2(px0, py1, seed);
  const d = hash2(px1, py1, seed);
  return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
}

function fractalNoise2D(x, y, periodX, periodY, seed, octaves = 4) {
  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, y * freq, periodX * freq, periodY * freq, seed + i * 1013);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm > 0 ? sum / norm : 0;
}

function rgba(r, g, b, a = 1) {
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
}

function fillRect(ctx, x, y, w, h, style) {
  ctx.fillStyle = style;
  ctx.fillRect(x, y, w, h);
}

function wrapCoord(v, size) {
  const m = v % size;
  return m < 0 ? m + size : m;
}

function drawWrappedDot(ctx, x, y, r, sizeW, sizeH, style, tileable) {
  const positions = [[x, y]];
  if (tileable) {
    const xs = x - r < 0 ? [x, x + sizeW] : x + r > sizeW ? [x, x - sizeW] : [x];
    const ys = y - r < 0 ? [y, y + sizeH] : y + r > sizeH ? [y, y - sizeH] : [y];
    positions.length = 0;
    for (const px of xs) for (const py of ys) positions.push([px, py]);
  }
  ctx.fillStyle = style;
  for (const [px, py] of positions) {
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWrappedLine(ctx, x1, y1, x2, y2, width, height, style, lineWidth, tileable) {
  const offsets = [[0, 0]];
  if (tileable) {
    const xs = [0];
    const ys = [0];
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    if (minX < 0) xs.push(width);
    if (maxX > width) xs.push(-width);
    if (minY < 0) ys.push(height);
    if (maxY > height) ys.push(-height);
    offsets.length = 0;
    for (const ox of xs) for (const oy of ys) offsets.push([ox, oy]);
  }
  ctx.strokeStyle = style;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  for (const [ox, oy] of offsets) {
    ctx.beginPath();
    ctx.moveTo(x1 + ox, y1 + oy);
    ctx.lineTo(x2 + ox, y2 + oy);
    ctx.stroke();
  }
}

// --- Texture painters ---

function paintAsphalt(ctx, options) {
  const { width, height, seed, tileable, variant } = options;
  const rand = createSeededRandom(seed ^ 0xA5A5);
  // Base
  fillRect(ctx, 0, 0, width, height, "#4a4d52");

  // Tileable noise grit
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const period = 64; // divides 256/512
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = fractalNoise2D(x / 16, y / 16, width / 16, height / 16, seed, 4);
      const fine = fractalNoise2D(x / 4, y / 4, width / 4, height / 4, seed + 77, 2);
      const v = (n - 0.5) * 34 + (fine - 0.5) * 18;
      const i = (y * width + x) * 4;
      data[i] = clamp01((data[i] + v) / 255) * 255;
      data[i + 1] = clamp01((data[i + 1] + v + 1) / 255) * 255;
      data[i + 2] = clamp01((data[i + 2] + v + 2) / 255) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // Subtle speckles/pebbles
  const speckCount = Math.floor((width * height) / 220);
  for (let i = 0; i < speckCount; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const r = rand() * 1.6 + 0.2;
    const bright = rand() > 0.5 ? 160 : 40;
    const alpha = 0.08 + rand() * 0.12;
    drawWrappedDot(ctx, x, y, r, width, height, rgba(bright, bright, bright, alpha), tileable);
  }

  // Subtle cracks
  const crackCount = 10 + Math.floor(rand() * 8);
  ctx.save();
  for (let i = 0; i < crackCount; i++) {
    let x = rand() * width;
    let y = rand() * height;
    const segments = 3 + Math.floor(rand() * 5);
    for (let s = 0; s < segments; s++) {
      const len = 10 + rand() * 28;
      const ang = rand() * Math.PI * 2;
      const nx = x + Math.cos(ang) * len;
      const ny = y + Math.sin(ang) * len;
      const alpha = 0.08 + rand() * 0.1;
      const col = rgba(20, 20, 22, alpha);
      // draw wrapped by normalizing into bounds per segment
      const dx = nx - x;
      const dy = ny - y;
      const steps = Math.max(2, Math.ceil(len / 8));
      let px = x;
      let py = y;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const qx = x + dx * t;
        const qy = y + dy * t;
        const sx1 = tileable ? wrapCoord(px, width) : px;
        const sy1 = tileable ? wrapCoord(py, height) : py;
        const sx2 = tileable ? wrapCoord(qx, width) : qx;
        const sy2 = tileable ? wrapCoord(qy, height) : qy;
        // avoid drawing long jump across seam
        if (Math.abs(sx2 - sx1) < width / 2 && Math.abs(sy2 - sy1) < height / 2) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.8 + rand() * 0.8;
          ctx.beginPath();
          ctx.moveTo(sx1, sy1);
          ctx.lineTo(sx2, sy2);
          ctx.stroke();
        } else {
          // draw in local unwrapped space split into two
          drawWrappedLine(ctx, px, py, qx, qy, width, height, col, 0.8 + rand() * 0.6, tileable);
        }
        px = qx;
        py = qy;
      }
      x = tileable ? wrapCoord(nx, width) : nx;
      y = tileable ? wrapCoord(ny, height) : ny;
      if (!tileable && (x < 0 || x > width || y < 0 || y > height)) break;
    }
  }
  ctx.restore();

  // Variants: lane/crosswalk markings
  if (variant === "lane") {
    const stripeW = Math.max(10, Math.floor(width * 0.05));
    const stripeX = width / 2 - stripeW / 2;
    fillRect(ctx, stripeX, 0, stripeW, height, "rgba(235, 220, 150, 0.78)");
    // subtle wear
    for (let i = 0; i < 120; i++) {
      const x = stripeX + rand() * stripeW;
      const y = rand() * height;
      fillRect(ctx, x, y, 2 + rand() * 5, 1 + rand() * 3, "rgba(70,72,76,0.18)");
    }
  } else if (variant === "crosswalk") {
    const margin = Math.floor(width * 0.08);
    const stripeW = Math.floor((width - margin * 2) / 7);
    for (let i = 0; i < 7; i++) {
      const x = margin + i * stripeW;
      fillRect(ctx, x, margin, stripeW * 0.62, height - margin * 2, "rgba(240, 240, 232, 0.82)");
    }
    for (let i = 0; i < 200; i++) {
      const x = rand() * width;
      const y = rand() * height;
      fillRect(ctx, x, y, 2 + rand() * 6, 1 + rand() * 3, "rgba(70,72,76,0.12)");
    }
  }
}

function paintBrickBrownstone(ctx, options) {
  const { width, height, seed, tileable, variant } = options;
  const rand = createSeededRandom(seed ^ 0xBEEF);
  const isBrownstone = variant === "brownstone";
  const base = isBrownstone ? { r: 122, g: 86, b: 66 } : { r: 150, g: 78, b: 62 };
  const mortar = isBrownstone ? "#b8aa9a" : "#c8beb0";
  const brickH = isBrownstone ? 32 : 28;
  const brickW = isBrownstone ? 64 : 56;
  const mortarSize = 4;

  fillRect(ctx, 0, 0, width, height, mortar);

  const rows = Math.ceil(height / brickH);
  const cols = Math.ceil(width / brickW) + 1;
  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < cols; col++) {
      const x = col * brickW + offset;
      const y = row * brickH;
      const variation = (rand() - 0.5) * (isBrownstone ? 18 : 24);
      const warm = (rand() - 0.5) * 10;
      const r = base.r + variation + warm;
      const g = base.g + variation * 0.7;
      const b = base.b + variation * 0.55;
      const inset = mortarSize / 2;
      fillRect(ctx, x + inset, y + inset, brickW - mortarSize, brickH - mortarSize, rgba(r, g, b, 1));

      // subtle face mottling
      const mottles = 3 + Math.floor(rand() * 4);
      for (let m = 0; m < mottles; m++) {
        const mx = x + inset + rand() * (brickW - mortarSize);
        const my = y + inset + rand() * (brickH - mortarSize);
        const mw = 4 + rand() * 10;
        const mh = 2 + rand() * 6;
        const dark = rand() > 0.5;
        const a = 0.04 + rand() * 0.07;
        ctx.fillStyle = dark ? `rgba(40,20,15,${a})` : `rgba(210,170,140,${a})`;
        ctx.fillRect(mx, my, mw, mh);
      }

      // tiny edge wear
      if (rand() > 0.6) {
        ctx.fillStyle = "rgba(0,0,0,0.06)";
        ctx.fillRect(x + inset, y + brickH - inset - 2, brickW - mortarSize, 2);
      }
    }
  }

  // mortar noise overlay
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = fractalNoise2D(x / 8, y / 8, width / 8, height / 8, seed + 33, 3);
      const v = (n - 0.5) * 10;
      const i = (y * width + x) * 4;
      data[i] = clamp01((data[i] + v) / 255) * 255;
      data[i + 1] = clamp01((data[i + 1] + v) / 255) * 255;
      data[i + 2] = clamp01((data[i + 2] + v) / 255) * 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // Hairline mortar shadow
  ctx.strokeStyle = "rgba(0,0,0,0.08)";
  ctx.lineWidth = 1;
  for (let row = 0; row <= rows; row++) {
    const y = row * brickH + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // vertical joints (draw per row for offset)
  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col <= cols; col++) {
      const x = col * brickW + offset + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, row * brickH);
      ctx.lineTo(x, (row + 1) * brickH);
      ctx.stroke();
    }
  }

  // Brownstone gets a slightly smoother top glaze
  if (isBrownstone) {
    ctx.fillStyle = "rgba(255,235,215,0.04)";
    ctx.fillRect(0, 0, width, height);
  }
}

function paintSidewalk(ctx, options) {
  const { width, height, seed, tileable } = options;
  const rand = createSeededRandom(seed ^ 0x51DE);
  // Base concrete
  fillRect(ctx, 0, 0, width, height, "#b9b7b0");

  // Tileable noise for concrete variation
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = fractalNoise2D(x / 24, y / 24, width / 24, height / 24, seed, 4);
      const fine = fractalNoise2D(x / 6, y / 6, width / 6, height / 6, seed + 19, 2);
      const v = (n - 0.5) * 20 + (fine - 0.5) * 10;
      const i = (y * width + x) * 4;
      const warm = 2;
      data[i] = clamp01((data[i] + v + warm) / 255) * 255;
      data[i + 1] = clamp01((data[i + 1] + v + warm * 0.6) / 255) * 255;
      data[i + 2] = clamp01((data[i + 2] + v) / 255) * 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // Flagstone joints (tileable grid)
  const slabsX = 4;
  const slabsY = 4;
  const slabW = width / slabsX;
  const slabH = height / slabsY;
  const joint = 6;

  ctx.strokeStyle = "rgba(85, 82, 78, 0.55)";
  ctx.lineWidth = joint;
  for (let i = 0; i <= slabsX; i++) {
    const x = i * slabW + (i === 0 ? 0.5 : i === slabsX ? -0.5 : 0);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let i = 0; i <= slabsY; i++) {
    const y = i * slabH + (i === 0 ? 0.5 : i === slabsY ? -0.5 : 0);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // joint highlight/shadow lines for depth
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= slabsX; i++) {
    const x = i * slabW + joint * 0.35;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  }
  for (let i = 0; i <= slabsY; i++) {
    const y = i * slabH + joint * 0.35;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(40,38,35,0.18)";
  for (let i = 0; i <= slabsX; i++) {
    const x = i * slabW - joint * 0.35;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  }
  for (let i = 0; i <= slabsY; i++) {
    const y = i * slabH - joint * 0.35;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
  }

  // Weathering stains and speckles per slab
  for (let sy = 0; sy < slabsY; sy++) {
    for (let sx = 0; sx < slabsX; sx++) {
      const x0 = sx * slabW + joint;
      const y0 = sy * slabH + joint;
      const w = slabW - joint * 2;
      const h = slabH - joint * 2;
      // stain
      if (rand() > 0.35) {
        const cx = x0 + rand() * w;
        const cy = y0 + rand() * h;
        const rx = 10 + rand() * 28;
        const ry = 8 + rand() * 22;
        const grd = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
        grd.addColorStop(0, "rgba(70, 68, 60, 0.10)");
        grd.addColorStop(1, "rgba(70, 68, 60, 0)");
        ctx.fillStyle = grd;
        ctx.fillRect(x0, y0, w, h);
      }
      // tiny pits
      const pits = 10 + Math.floor(rand() * 18);
      for (let p = 0; p < pits; p++) {
        const px = x0 + rand() * w;
        const py = y0 + rand() * h;
        ctx.fillStyle = rand() > 0.5 ? "rgba(60,58,54,0.12)" : "rgba(255,255,250,0.10)";
        ctx.fillRect(px, py, 1 + rand() * 2, 1 + rand() * 2);
      }
    }
  }

  // Small cracks near some joints
  const cracks = 6;
  for (let i = 0; i < cracks; i++) {
    const vertical = rand() > 0.5;
    const x = vertical ? Math.floor(rand() * (slabsX + 1)) * slabW + (rand() - 0.5) * 10 : rand() * width;
    const y = vertical ? rand() * height : Math.floor(rand() * (slabsY + 1)) * slabH + (rand() - 0.5) * 10;
    const len = 12 + rand() * 24;
    const ang = vertical ? (Math.PI / 2 + (rand() - 0.5) * 0.8) : ((rand() - 0.5) * 0.8);
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;
    drawWrappedLine(ctx, x, y, x2, y2, width, height, "rgba(70,66,60,0.18)", 1, tileable);
  }
}

function paintWindowPane(ctx, options) {
  const { width, height, seed, tileable, variant } = options;
  const rand = createSeededRandom(seed ^ 0xC0DE);
  const isWarm = variant === "warm";
  // Interior glow base
  const top = isWarm ? "#f2cf87" : "#9ec7e8";
  const mid = isWarm ? "#d9a85a" : "#6ea3cc";
  const bottom = isWarm ? "#9a6a3a" : "#3f668f";
  const grd = ctx.createLinearGradient(0, 0, 0, height);
  grd.addColorStop(0, top);
  grd.addColorStop(0.55, mid);
  grd.addColorStop(1, bottom);
  fillRect(ctx, 0, 0, width, height, grd);

  // Interior variation (blinds/shapes) - subtle
  ctx.save();
  ctx.globalAlpha = isWarm ? 0.12 : 0.10;
  const rows = 8;
  for (let i = 0; i < rows; i++) {
    const y = (i / rows) * height;
    const h = (height / rows) * (0.3 + rand() * 0.5);
    ctx.fillStyle = isWarm ? "#6b3f1f" : "#1d3c5a";
    ctx.fillRect(0, y, width, h);
  }
  ctx.restore();

  // A few interior rectangles (furniture/silhouette hints)
  ctx.save();
  ctx.globalAlpha = isWarm ? 0.12 : 0.08;
  ctx.fillStyle = isWarm ? "#5a3418" : "#18324c";
  for (let i = 0; i < 4; i++) {
    const w = width * (0.15 + rand() * 0.35);
    const h = height * (0.08 + rand() * 0.25);
    const x = rand() * (width - w);
    const y = height * 0.35 + rand() * (height * 0.55 - h);
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();

  // Reflection band
  ctx.save();
  ctx.translate(width * 0.15, 0);
  ctx.rotate(-0.18);
  const refl = ctx.createLinearGradient(0, 0, width * 0.35, 0);
  refl.addColorStop(0, "rgba(255,255,255,0)");
  refl.addColorStop(0.45, "rgba(255,255,255,0.16)");
  refl.addColorStop(0.5, "rgba(255,255,255,0.28)");
  refl.addColorStop(0.55, "rgba(255,255,255,0.12)");
  refl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = refl;
  ctx.fillRect(-width * 0.2, -height * 0.2, width * 0.55, height * 1.6);
  ctx.restore();

  // Mullions/frame
  const frame = Math.max(6, Math.floor(width * 0.06));
  const mullion = Math.max(4, Math.floor(width * 0.035));
  ctx.fillStyle = "#5a544d";
  // outer frame
  ctx.fillRect(0, 0, width, frame);
  ctx.fillRect(0, height - frame, width, frame);
  ctx.fillRect(0, 0, frame, height);
  ctx.fillRect(width - frame, 0, frame, height);
  // inner cross mullions
  ctx.fillRect(width / 2 - mullion / 2, 0, mullion, height);
  ctx.fillRect(0, height / 2 - mullion / 2, width, mullion);

  // frame highlights/shadows
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 1;
  ctx.strokeRect(frame + 0.5, frame + 0.5, width - frame * 2 - 1, height - frame * 2 - 1);
  ctx.strokeRect(frame + 0.5, frame + 0.5, width / 2 - frame - mullion / 2 - 1, height / 2 - frame - mullion / 2 - 1);
  ctx.strokeRect(width / 2 + mullion / 2 + 0.5, frame + 0.5, width / 2 - frame - mullion / 2 - 1, height / 2 - frame - mullion / 2 - 1);
  ctx.strokeRect(frame + 0.5, height / 2 + mullion / 2 + 0.5, width / 2 - frame - mullion / 2 - 1, height / 2 - frame - mullion / 2 - 1);
  ctx.strokeRect(width / 2 + mullion / 2 + 0.5, height / 2 + mullion / 2 + 0.5, width / 2 - frame - mullion / 2 - 1, height / 2 - frame - mullion / 2 - 1);

  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  // subtle glass noise
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = fractalNoise2D(x / 10, y / 10, width / 10, height / 10, seed + 5, 2);
      const v = (n - 0.5) * 8;
      const i = (y * width + x) * 4;
      data[i] = clamp01((data[i] + v) / 255) * 255;
      data[i + 1] = clamp01((data[i + 1] + v) / 255) * 255;
      data[i + 2] = clamp01((data[i + 2] + v) / 255) * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

function paintWoodAwning(ctx, options) {
  const { width, height, seed, tileable, variant } = options;
  const rand = createSeededRandom(seed ^ 0xA11E);
  if (variant === "striped") {
    // Storefront awning stripes
    const colors = ["#b44a3c", "#efe7d8", "#3f6a5a", "#efe7d8"];
    const stripeW = Math.max(16, Math.floor(width / 8));
    for (let x = 0; x < width; x += stripeW) {
      const color = colors[Math.floor(x / stripeW) % colors.length];
      fillRect(ctx, x, 0, stripeW, height, color);
    }
    // fabric weave/noise
    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const n = fractalNoise2D(x / 8, y / 8, width / 8, height / 8, seed + 2, 3);
        const weave = ((x + y) % 4 === 0 ? -6 : 2);
        const v = (n - 0.5) * 16 + weave;
        const i = (y * width + x) * 4;
        data[i] = clamp01((data[i] + v) / 255) * 255;
        data[i + 1] = clamp01((data[i + 1] + v) / 255) * 255;
        data[i + 2] = clamp01((data[i + 2] + v) / 255) * 255;
      }
    }
    ctx.putImageData(image, 0, 0);

    // scalloped bottom edge shadow
    const scallopH = Math.max(10, Math.floor(height * 0.12));
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.fillRect(0, height - scallopH, width, scallopH);
    for (let x = 0; x < width; x += stripeW) {
      ctx.fillStyle = "rgba(0,0,0,0.10)";
      ctx.beginPath();
      ctx.arc(x + stripeW / 2, height - scallopH, stripeW / 2, 0, Math.PI, false);
      ctx.fill();
    }
    // fold shadows
    for (let i = 0; i < 5; i++) {
      const y = (i / 5) * height;
      ctx.fillStyle = "rgba(0,0,0,0.05)";
      ctx.fillRect(0, y, width, 2);
    }
    return;
  }

  // Wood planks
  fillRect(ctx, 0, 0, width, height, "#9a6a45");
  const plankH = Math.max(24, Math.floor(height / 4));
  const rows = Math.ceil(height / plankH);
  for (let row = 0; row < rows; row++) {
    const y = row * plankH;
    const baseV = (rand() - 0.5) * 18;
    fillRect(ctx, 0, y, width, plankH, rgba(154 + baseV, 106 + baseV * 0.8, 69 + baseV * 0.5, 1));

    // grain lines
    const grainLines = 18 + Math.floor(rand() * 10);
    for (let i = 0; i < grainLines; i++) {
      const gx = rand() * width;
      const gy = y + 2 + rand() * (plankH - 4);
      const gl = 20 + rand() * 90;
      const gy2 = gy + (rand() - 0.5) * 6;
      ctx.strokeStyle = `rgba(70, 40, 20, ${0.06 + rand() * 0.08})`;
      ctx.lineWidth = 0.8 + rand() * 1.2;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.bezierCurveTo(gx + gl * 0.3, gy + (rand() - 0.5) * 4, gx + gl * 0.7, gy2 + (rand() - 0.5) * 4, gx + gl, gy2);
      ctx.stroke();
    }

    // knot
    if (rand() > 0.45) {
      const kx = rand() * width;
      const ky = y + plankH * (0.3 + rand() * 0.4);
      ctx.strokeStyle = "rgba(60,35,18,0.18)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 6 + rand() * 8, 3 + rand() * 4, rand() * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // plank gap
    ctx.fillStyle = "rgba(45, 25, 12, 0.35)";
    ctx.fillRect(0, y, width, 2);
    ctx.fillStyle = "rgba(255, 220, 180, 0.12)";
    ctx.fillRect(0, y + 2, width, 1);
  }

  // vertical seam offsets (staggered plank ends) - tileable by wrapping
  ctx.strokeStyle = "rgba(45,25,12,0.28)";
  ctx.lineWidth = 2;
  for (let row = 0; row < rows; row++) {
    const y = row * plankH;
    const seams = 1 + (row % 2);
    for (let s = 0; s < seams; s++) {
      const x = ((row * 137 + s * 251) % width);
      ctx.beginPath();
      ctx.moveTo(x + 0.5, y);
      ctx.lineTo(x + 0.5, y + plankH);
      ctx.stroke();
    }
  }

  // subtle overall noise
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = fractalNoise2D(x / 12, y / 12, width / 12, height / 12, seed + 9, 2);
      const v = (n - 0.5) * 10;
      const i = (y * width + x) * 4;
      data[i] = clamp01((data[i] + v) / 255) * 255;
      data[i + 1] = clamp01((data[i + 1] + v) / 255) * 255;
      data[i + 2] = clamp01((data[i + 2] + v) / 255) * 255;
    }
  }
  ctx.putImageData(image, 0, 0);
}

const PAINTERS = Object.freeze({
  asphalt: paintAsphalt,
  "brick-brownstone": paintBrickBrownstone,
  sidewalk: paintSidewalk,
  "window-pane": paintWindowPane,
  "wood-awning": paintWoodAwning
});

export function drawProceduralTexture(ctx, key, options = {}) {
  if (!ctx || typeof ctx.getImageData !== "function" || typeof ctx.putImageData !== "function") {
    throw new Error("drawProceduralTexture requires a 2D canvas context");
  }
  const resolved = resolveTextureOptions(key, options);
  const painter = PAINTERS[resolved.key];
  if (!painter) {
    throw new Error(`No painter registered for texture key: ${resolved.key}`);
  }
  ctx.save();
  ctx.clearRect(0, 0, resolved.width, resolved.height);
  painter(ctx, resolved);
  ctx.restore();
  return resolved;
}

function getDefaultDocument() {
  if (typeof document !== "undefined" && document && typeof document.createElement === "function") {
    return document;
  }
  return null;
}

/**
 * Create a canvas and draw the requested procedural texture.
 * Browser-only (requires a document/canvas factory). Returns { canvas, ...resolved }.
 */
export function createCanvasTexture(key, options = {}, deps = {}) {
  const resolved = resolveTextureOptions(key, options);
  const doc = deps && typeof deps.document !== "undefined" ? deps.document : getDefaultDocument();
  if (!doc || typeof doc.createElement !== "function") {
    throw new Error("createCanvasTexture requires a document with createElement (browser/Canvas environment)");
  }
  const canvas = doc.createElement("canvas");
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new Error("createCanvasTexture could not create a canvas element");
  }
  canvas.width = resolved.width;
  canvas.height = resolved.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("createCanvasTexture could not acquire a 2D context");
  }
  drawProceduralTexture(ctx, resolved.key, resolved);
  return {
    key: resolved.key,
    variant: resolved.variant,
    width: resolved.width,
    height: resolved.height,
    seed: resolved.seed,
    tileable: resolved.tileable,
    cacheKey: getTextureCacheKey(resolved.key, resolved),
    canvas
  };
}

/**
 * Lightweight cache helper by key. Reuses generated canvases instead of regenerating per frame.
 * dispose() clears references; callers that uploaded to WebGL should delete their GL textures separately.
 */
export function createProceduralTextureRegistry(deps = {}) {
  const cache = new Map();
  const doc = deps && typeof deps.document !== "undefined" ? deps.document : undefined;

  function get(key, options = {}) {
    const cacheKey = getTextureCacheKey(key, options);
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const entry = createCanvasTexture(key, options, { document: doc });
    cache.set(cacheKey, entry);
    return entry;
  }

  function has(key, options = {}) {
    return cache.has(getTextureCacheKey(key, options));
  }

  function peek(key, options = {}) {
    return cache.get(getTextureCacheKey(key, options)) || null;
  }

  function size() {
    return cache.size;
  }

  function keys() {
    return [...cache.keys()];
  }

  function dispose() {
    // Release canvas pixel buffers where supported, then drop references.
    for (const entry of cache.values()) {
      if (entry && entry.canvas) {
        // Zeroing dimensions releases backing store in most browsers.
        try {
          entry.canvas.width = 0;
          entry.canvas.height = 0;
        } catch (_e) {
          // ignore
        }
      }
    }
    cache.clear();
  }

  return Object.freeze({ get, has, peek, size, keys, dispose });
}

// Convenience: list full manifest for UIs/tests.
export function getProceduralTextureManifest() {
  return PROCEDURAL_TEXTURE_RECIPES.map((recipe) => ({
    key: recipe.key,
    label: recipe.label,
    width: recipe.width,
    height: recipe.height,
    seed: recipe.seed,
    tileable: recipe.tileable,
    variants: [...recipe.variants],
    defaultOptions: { ...recipe.defaultOptions },
    description: recipe.description
  }));
}
