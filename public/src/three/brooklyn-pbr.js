// Procedural PBR Canvas texture factory for Brooklyn (atlantic-ave & greenpoint).
// Every texture is pushed into `disposables` so realm transitions release 100% of GPU memory.
// Every factory is Node-safe: without a DOM canvas it returns null maps instead of throwing.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hash2D(seed, x, y) {
  let h = Math.imul(x ^ seed, 374761393) + Math.imul(y ^ (seed >>> 1), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function hasCanvasSupport() {
  return typeof document !== "undefined" && typeof document.createElement === "function";
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function registerTexture(THREE, canvas, disposables, options = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = options.wrapS ?? THREE.RepeatWrapping;
  tex.wrapT = options.wrapT ?? THREE.RepeatWrapping;
  if (options.repeat) {
    tex.repeat.set(options.repeat[0], options.repeat[1]);
  }
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = options.anisotropy ?? 4;
  tex.needsUpdate = true;
  if (Array.isArray(disposables)) disposables.push(tex);
  return tex;
}

function emptyTriplet() {
  return { map: null, bumpMap: null, roughnessMap: null };
}

function grain(ctx, width, height, count, seed, alpha = 0.08) {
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
export function createBrooklynBrickTextures(THREE, disposables, options = {}) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const size = options.size || 512;
  const rows = options.rows || 20;
  const cols = options.cols || 8;
  const repeat = options.repeat || [4, 4];
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");

  // Mortar bed
  ctxM.fillStyle = "rgb(151,145,135)";
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = "rgb(46,46,46)";
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(247,247,247)";
  ctxR.fillRect(0, 0, size, size);

  const rowH = size / rows;
  const colW = size / cols;
  const mortar = Math.max(2, Math.round(size / 170));

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const keyX = (c + cols) % cols;
      const n = hash2D(1984, keyX, r);
      const n2 = hash2D(4219, keyX, r * 3 + 1);
      const n3 = hash2D(8623, keyX, r * 7 + 5);
      const tone = Math.round(lerp(188, 247, n));
      const warm = Math.round(lerp(-12, 14, n2));
      const cr = clamp(tone + warm, 150, 255);
      const cg = clamp(tone - 5 + Math.round(warm * 0.25), 140, 250);
      const cb = clamp(tone - 16 - Math.max(0, warm * 0.4), 124, 242);

      const x = c * colW + offset + mortar * 0.5;
      const y = r * rowH + mortar * 0.5;
      const w = colW - mortar;
      const h = rowH - mortar;

      ctxM.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctxM.fillRect(x, y, w, h);

      // Chipped top edge + subtle bottom shadow keeps courses readable.
      ctxM.fillStyle = "rgba(58,46,40,0.22)";
      ctxM.fillRect(x, y, w, 1);
      ctxM.fillStyle = "rgba(255,244,228,0.10)";
      ctxM.fillRect(x, y + h - 1, w, 1);

      const bump = Math.round(lerp(196, 250, n));
      ctxB.fillStyle = `rgb(${bump},${bump},${bump})`;
      ctxB.fillRect(x + 1, y + 1, w - 2, h - 2);
      ctxB.fillStyle = "rgba(28,28,28,0.55)";
      ctxB.fillRect(x, y + h - 1, w, 1);
      ctxB.fillStyle = "rgba(255,255,255,0.35)";
      ctxB.fillRect(x, y + 1, w, 1);

      const rough = Math.round(lerp(184, 222, n2) + (n3 > 0.82 ? 22 : 0));
      ctxR.fillStyle = `rgb(${rough},${rough},${rough})`;
      ctxR.fillRect(x, y, w, h);

      // Per-brick weathering flecks / lime bloom
      for (let f = 0; f < 7; f += 1) {
        const fx = x + hash2D(101 + f, keyX + 10, r) * w;
        const fy = y + hash2D(307 + f, keyX + 10, r) * h;
        const dark = hash2D(709 + f, keyX + 10, r) > 0.45;
        ctxM.fillStyle = dark ? "rgba(52,44,38,0.16)" : "rgba(255,248,234,0.12)";
        ctxM.fillRect(fx, fy, 3 + (f % 4), 1 + (f % 3));
      }
    }
  }

  // Soot/rain streaks and a grimy base wash.
  for (let s = 0; s < 18; s += 1) {
    const sx = hash2D(9101, s, 5) * size;
    const width = 2 + hash2D(9203, s, 9) * 9;
    const grad = ctxM.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, "rgba(34,28,24,0.16)");
    grad.addColorStop(0.55, "rgba(34,28,24,0.05)");
    grad.addColorStop(1, "rgba(34,28,24,0.02)");
    ctxM.fillStyle = grad;
    ctxM.fillRect(sx, 0, width, size);
    ctxR.fillStyle = "rgba(236,236,236,0.5)";
    ctxR.fillRect(sx, 0, width, size);
  }
  const baseGrad = ctxM.createLinearGradient(0, size * 0.7, 0, size);
  baseGrad.addColorStop(0, "rgba(30,26,22,0)");
  baseGrad.addColorStop(1, "rgba(30,26,22,0.16)");
  ctxM.fillStyle = baseGrad;
  ctxM.fillRect(0, size * 0.7, size, size * 0.3);
  grain(ctxM, size, size, 1400, 3301, 0.07);
  grain(ctxB, size, size, 900, 4409, 0.1);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat })
  };
}

/**
 * Tileable dark NYC asphalt aggregate PBR maps with worn tire tracks, tar-crack
 * seams, oil patches, and rough dusty shoulders.
 */
export function createBrooklynAsphaltTextures(THREE, disposables) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const size = 512;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");

  const imgM = ctxM.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const fine = hash2D(2029, x, y);
      const med = hash2D(4111, x >> 1, y >> 1);
      const coarse = hash2D(6187, x >> 2, y >> 2);
      const patch = hash2D(8191, x >> 5, y >> 5);
      const grit = fine * 0.38 + med * 0.3 + coarse * 0.2 + patch * 0.12;

      // Longitudinal tire polish bands (texture repeats across the roadway).
      const across = x / size;
      const track = Math.exp(-((across - 0.3) ** 2) / 0.012) + Math.exp(-((across - 0.7) ** 2) / 0.012);
      const polished = clamp(track, 0, 1);

      const base = Math.round(lerp(30, 66, grit) - polished * 5);
      const bump = Math.round(lerp(70, 224, grit) * (1 - polished * 0.22));
      const rough = Math.round(lerp(228, 244, grit) - polished * 52);

      const idx = (y * size + x) * 4;
      imgM.data[idx] = base;
      imgM.data[idx + 1] = base + 1;
      imgM.data[idx + 2] = base + 4;
      imgM.data[idx + 3] = 255;

      imgB.data[idx] = bump;
      imgB.data[idx + 1] = bump;
      imgB.data[idx + 2] = bump;
      imgB.data[idx + 3] = 255;

      imgR.data[idx] = rough;
      imgR.data[idx + 1] = rough;
      imgR.data[idx + 2] = rough;
      imgR.data[idx + 3] = 255;
    }
  }
  ctxM.putImageData(imgM, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  // Tar-crack seams with a faint raised lip.
  for (let k = 0; k < 7; k += 1) {
    let x = hash2D(7001, k, 2) * size;
    let y = hash2D(7013, k, 6) * size;
    ctxM.strokeStyle = "rgba(12,12,13,0.8)";
    ctxM.lineWidth = 1.4 + (k % 3);
    ctxB.strokeStyle = "rgba(24,24,24,0.8)";
    ctxB.lineWidth = ctxM.lineWidth;
    ctxM.beginPath();
    ctxB.beginPath();
    ctxM.moveTo(x, y);
    ctxB.moveTo(x, y);
    for (let s = 0; s < 16; s += 1) {
      x += (hash2D(7100 + s, k, 3) - 0.5) * 42;
      y += 8 + hash2D(7200 + s, k, 8) * 26;
      ctxM.lineTo(x, y);
      ctxB.lineTo(x, y);
    }
    ctxM.stroke();
    ctxB.stroke();
  }

  // Occasional oil patches (dark, low roughness sheen).
  for (let o = 0; o < 3; o += 1) {
    const ox = hash2D(8101, o, 4) * size;
    const oy = hash2D(8117, o, 9) * size;
    const orad = 18 + hash2D(8123, o, 2) * 34;
    const grad = ctxM.createRadialGradient(ox, oy, 2, ox, oy, orad);
    grad.addColorStop(0, "rgba(10,10,12,0.42)");
    grad.addColorStop(0.7, "rgba(10,10,12,0.18)");
    grad.addColorStop(1, "rgba(10,10,12,0)");
    ctxM.fillStyle = grad;
    ctxM.beginPath();
    ctxM.ellipse(ox, oy, orad, orad * 0.55, hash2D(8131, o, 1) * Math.PI, 0, Math.PI * 2);
    ctxM.fill();
    const rgrad = ctxR.createRadialGradient(ox, oy, 2, ox, oy, orad);
    rgrad.addColorStop(0, "rgba(150,150,150,0.55)");
    rgrad.addColorStop(1, "rgba(150,150,150,0)");
    ctxR.fillStyle = rgrad;
    ctxR.beginPath();
    ctxR.ellipse(ox, oy, orad, orad * 0.55, hash2D(8131, o, 1) * Math.PI, 0, Math.PI * 2);
    ctxR.fill();
  }

  grain(ctxM, size, size, 2600, 5501, 0.1);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 19] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 19] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 19] })
  };
}

/**
 * Concrete sidewalk flagstones: 3x3 slabs per tile with expansion joints,
 * slab-to-slab tonal variation, aggregate speckle, hairline cracks, and stains.
 */
export function createBrooklynSidewalkTextures(THREE, disposables) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const size = 512;
  const slabs = 3;
  const slabSize = size / slabs;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");

  ctxM.fillStyle = "rgb(139,133,123)";
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = "rgb(44,44,44)";
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(238,238,238)";
  ctxR.fillRect(0, 0, size, size);

  for (let sy = 0; sy < slabs; sy += 1) {
    for (let sx = 0; sx < slabs; sx += 1) {
      const n = hash2D(5501, sx, sy);
      const n2 = hash2D(5519, sx * 3 + 1, sy * 5 + 2);
      const tone = Math.round(lerp(150, 184, n));
      ctxM.fillStyle = `rgb(${tone},${tone - 5},${tone - 15})`;
      ctxM.fillRect(sx * slabSize + 3, sy * slabSize + 3, slabSize - 6, slabSize - 6);

      ctxB.fillStyle = `rgb(${Math.round(lerp(196, 230, n2))},${Math.round(lerp(196, 230, n2))},${Math.round(lerp(196, 230, n2))})`;
      ctxB.fillRect(sx * slabSize + 3, sy * slabSize + 3, slabSize - 6, slabSize - 6);

      const rough = Math.round(lerp(204, 238, n2));
      ctxR.fillStyle = `rgb(${rough},${rough},${rough})`;
      ctxR.fillRect(sx * slabSize + 3, sy * slabSize + 3, slabSize - 6, slabSize - 6);

      // Chipped corners / edge wear.
      for (let corner = 0; corner < 4; corner += 1) {
        if (hash2D(6101 + corner, sx, sy) < 0.55) continue;
        const cx = sx * slabSize + (corner % 2 === 0 ? 4 : slabSize - 4);
        const cy = sy * slabSize + (corner < 2 ? 4 : slabSize - 4);
        ctxM.fillStyle = "rgba(82,76,68,0.5)";
        ctxM.beginPath();
        ctxM.arc(cx, cy, 4 + hash2D(6203 + corner, sx, sy) * 7, 0, Math.PI * 2);
        ctxM.fill();
      }
    }
  }

  // Aggregate speckle across the whole tile.
  for (let i = 0; i < 2400; i += 1) {
    const px = hash2D(17, i, 3) * size;
    const py = hash2D(29, i, 7) * size;
    const light = hash2D(53, i, 11) > 0.5;
    ctxM.fillStyle = light ? "rgba(255,248,236,0.14)" : "rgba(58,54,48,0.16)";
    ctxM.fillRect(px, py, 2, 2);
  }

  // Expansion joints (deep, slightly irregular).
  for (let k = 0; k <= slabs; k += 1) {
    const pos = k * slabSize;
    ctxM.strokeStyle = "rgba(52,48,42,0.9)";
    ctxM.lineWidth = 5;
    ctxB.strokeStyle = "rgb(26,26,26)";
    ctxB.lineWidth = 6;
    ctxR.strokeStyle = "rgb(250,250,250)";
    ctxR.lineWidth = 5;
    for (const ctx of [ctxM, ctxB, ctxR]) {
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }
  }

  // Hairline cracks.
  for (let c = 0; c < 9; c += 1) {
    let x = hash2D(7301, c, 2) * size;
    let y = hash2D(7319, c, 5) * size;
    ctxM.strokeStyle = "rgba(48,44,39,0.55)";
    ctxM.lineWidth = 1;
    ctxM.beginPath();
    ctxM.moveTo(x, y);
    for (let s = 0; s < 7; s += 1) {
      x += (hash2D(7400 + s, c, 3) - 0.5) * 26;
      y += (hash2D(7500 + s, c, 8) - 0.5) * 26;
      ctxM.lineTo(x, y);
    }
    ctxM.stroke();
  }

  // Water stains near joints.
  for (let w = 0; w < 5; w += 1) {
    const wx = hash2D(8301, w, 4) * size;
    const wy = hash2D(8317, w, 9) * size;
    const grad = ctxM.createRadialGradient(wx, wy, 1, wx, wy, 22 + hash2D(8323, w, 6) * 26);
    grad.addColorStop(0, "rgba(60,58,52,0.18)");
    grad.addColorStop(1, "rgba(60,58,52,0)");
    ctxM.fillStyle = grad;
    ctxM.fillRect(wx - 48, wy - 48, 96, 96);
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [1, 22] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [1, 22] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [1, 22] })
  };
}

/**
 * Weathered double-yellow lane stripe with grit breakup and worn edges.
 */
export function createLaneStripeTexture(THREE, disposables) {
  if (!hasCanvasSupport()) return null;
  const width = 128;
  const height = 512;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "#b99a43";
  ctx.fillRect(36, 0, 18, height);
  ctx.fillRect(74, 0, 18, height);

  // Edge wear + grit holes.
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 900; i += 1) {
    const x = hash2D(401, i, 2) * width;
    const y = hash2D(409, i, 5) * height;
    const onStripe = (x >= 36 && x <= 54) || (x >= 74 && x <= 92);
    if (!onStripe) continue;
    const edge = Math.min(Math.abs(x - 36), Math.abs(x - 54), Math.abs(x - 74), Math.abs(x - 92));
    if (edge > 4 && hash2D(421, i, 7) > 0.22) continue;
    ctx.fillStyle = `rgba(0,0,0,${0.25 + hash2D(431, i, 3) * 0.65})`;
    ctx.fillRect(x, y, 1 + hash2D(443, i, 11) * 4, 1 + hash2D(457, i, 13) * 5);
  }
  ctx.globalCompositeOperation = "source-over";

  // Fine grime tint.
  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, "rgba(38,34,28,0.18)");
  grad.addColorStop(0.5, "rgba(38,34,28,0.04)");
  grad.addColorStop(1, "rgba(38,34,28,0.18)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [1, 10] });
}

/**
 * Worn zebra crosswalk bars with chipped paint edges.
 */
export function createCrosswalkTexture(THREE, disposables) {
  if (!hasCanvasSupport()) return null;
  const width = 512;
  const height = 128;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "#b7b0a1";
  for (let i = 0; i < 8; i += 1) {
    ctx.fillRect(i * 64 + 13, 8, 38, height - 16);
  }

  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 1600; i += 1) {
    const x = hash2D(1201, i, 2) * width;
    const y = hash2D(1213, i, 5) * height;
    const edge = Math.abs(((x % 64) - 32));
    if (edge < 15 && hash2D(1231, i, 7) > 0.2) continue;
    ctx.fillStyle = `rgba(0,0,0,${0.2 + hash2D(1249, i, 11) * 0.6})`;
    ctx.fillRect(x, y, 1 + hash2D(1277, i, 13) * 4, 1 + hash2D(1289, i, 17) * 3);
  }
  ctx.globalCompositeOperation = "source-over";

  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [1, 1] });
}

/**
 * Multi-layer window assembly maps. `variant` selects a dark room, pale
 * Venetian blinds, or a warm curtain glow. Frames/mullions stay crisp and matte;
 * only the glass is low-roughness.
 */
export function createStorefrontWindowTextures(THREE, disposables, options = {}) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const size = options.size || 256;
  const variant = clamp(Math.round(options.variant || 0), 0, 2);
  const cMap = makeCanvas(size, size);
  const cEmit = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxE = cEmit.getContext("2d");
  const ctxR = cRough.getContext("2d");

  // Outer sash
  ctxM.fillStyle = "#26221d";
  ctxM.fillRect(0, 0, size, size);
  ctxE.fillStyle = "#000000";
  ctxE.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(214,214,214)";
  ctxR.fillRect(0, 0, size, size);

  const outer = Math.round(size * 0.1);
  const glassW = size - outer * 2;
  const glassH = size - outer * 2;

  // Glass base: sky reflection at top fading into interior warmth.
  const gradM = ctxM.createLinearGradient(0, outer, 0, size - outer);
  gradM.addColorStop(0, "#8c9ea8");
  gradM.addColorStop(0.42, "#7f7d74");
  gradM.addColorStop(0.75, "#9c8060");
  gradM.addColorStop(1, "#4e4032");
  ctxM.fillStyle = gradM;
  ctxM.fillRect(outer, outer, glassW, glassH);

  ctxR.fillStyle = "rgb(46,46,46)";
  ctxR.fillRect(outer, outer, glassW, glassH);

  // Interior treatment per variant.
  if (variant === 1) {
    // Pale Venetian blinds
    ctxM.fillStyle = "#c9bda0";
    ctxM.fillRect(outer + 4, outer + 4, glassW - 8, glassH - 8);
    for (let y = outer + 6; y < size - outer - 4; y += 8) {
      ctxM.fillStyle = "rgba(84,72,54,0.32)";
      ctxM.fillRect(outer + 4, y, glassW - 8, 2);
      ctxM.fillStyle = "rgba(255,248,228,0.22)";
      ctxM.fillRect(outer + 4, y + 2, glassW - 8, 1);
    }
    ctxR.fillStyle = "rgb(178,178,178)";
    ctxR.fillRect(outer + 4, outer + 4, glassW - 8, glassH - 8);
    ctxE.fillStyle = "rgba(255,206,130,0.22)";
    ctxE.fillRect(outer + 4, outer + 4, glassW - 8, glassH - 8);
  } else if (variant === 2) {
    // Warm curtains + lamp glow
    const warm = ctxM.createLinearGradient(0, outer, 0, size - outer);
    warm.addColorStop(0, "#4b3a32");
    warm.addColorStop(0.5, "#8a5e3e");
    warm.addColorStop(1, "#b07a46");
    ctxM.fillStyle = warm;
    ctxM.fillRect(outer + 4, outer + 4, glassW - 8, glassH - 8);
    for (let x = outer + 8; x < size - outer - 6; x += 14) {
      ctxM.fillStyle = "rgba(58,36,28,0.35)";
      ctxM.fillRect(x, outer + 4, 4, glassH - 8);
    }
    const glow = ctxE.createRadialGradient(size * 0.5, size * 0.62, 4, size * 0.5, size * 0.62, size * 0.4);
    glow.addColorStop(0, "rgba(255,190,96,0.95)");
    glow.addColorStop(0.6, "rgba(255,158,62,0.35)");
    glow.addColorStop(1, "rgba(255,140,40,0)");
    ctxE.fillStyle = glow;
    ctxE.fillRect(outer, outer, glassW, glassH);
    ctxR.fillStyle = "rgb(120,120,120)";
    ctxR.fillRect(outer + 4, outer + 4, glassW - 8, glassH - 8);
  } else {
    // Dark room with a faint interior lamp
    ctxM.fillStyle = "rgba(28,26,22,0.72)";
    ctxM.fillRect(outer + 4, outer + 4, glassW - 8, glassH - 8);
    const faint = ctxE.createRadialGradient(size * 0.58, size * 0.64, 2, size * 0.58, size * 0.64, size * 0.3);
    faint.addColorStop(0, "rgba(255,196,110,0.5)");
    faint.addColorStop(1, "rgba(255,180,80,0)");
    ctxE.fillStyle = faint;
    ctxE.fillRect(outer, outer, glassW, glassH);
  }

  // Diagonal reflection streak across the glass.
  ctxM.save();
  ctxM.beginPath();
  ctxM.rect(outer, outer, glassW, glassH);
  ctxM.clip();
  const streak = ctxM.createLinearGradient(0, size, size, 0);
  streak.addColorStop(0, "rgba(220,236,246,0)");
  streak.addColorStop(0.46, "rgba(220,236,246,0.16)");
  streak.addColorStop(0.54, "rgba(220,236,246,0.05)");
  streak.addColorStop(1, "rgba(220,236,246,0)");
  ctxM.fillStyle = streak;
  ctxM.fillRect(0, 0, size, size);
  ctxM.restore();

  // Sash + mullions (kept dark and matte).
  const sash = Math.max(4, Math.round(size * 0.032));
  const mullion = Math.max(3, Math.round(size * 0.022));
  ctxM.fillStyle = "#201d19";
  ctxM.fillRect(outer, outer, sash, glassH);
  ctxM.fillRect(size - outer - sash, outer, sash, glassH);
  ctxM.fillRect(outer, outer, glassW, sash);
  ctxM.fillRect(outer, size - outer - sash, glassW, sash);
  ctxM.fillRect(size * 0.5 - mullion * 0.5, outer, mullion, glassH);
  ctxM.fillRect(outer, size * 0.46 - mullion * 0.5, glassW, mullion);

  ctxE.fillStyle = "#000000";
  ctxE.fillRect(outer, outer, sash, glassH);
  ctxE.fillRect(size - outer - sash, outer, sash, glassH);
  ctxE.fillRect(outer, outer, glassW, sash);
  ctxE.fillRect(outer, size - outer - sash, glassW, sash);
  ctxE.fillRect(size * 0.5 - mullion * 0.5, outer, mullion, glassH);
  ctxE.fillRect(outer, size * 0.46 - mullion * 0.5, glassW, mullion);

  ctxR.fillStyle = "rgb(224,224,224)";
  ctxR.fillRect(outer, outer, sash, glassH);
  ctxR.fillRect(size - outer - sash, outer, sash, glassH);
  ctxR.fillRect(outer, outer, glassW, sash);
  ctxR.fillRect(outer, size - outer - sash, glassW, sash);
  ctxR.fillRect(size * 0.5 - mullion * 0.5, outer, mullion, glassH);
  ctxR.fillRect(outer, size * 0.46 - mullion * 0.5, glassW, mullion);

  // Sill shadow at the bottom of the glass.
  ctxM.fillStyle = "rgba(18,16,14,0.4)";
  ctxM.fillRect(outer, size - outer - 6, glassW, 6);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
    emissiveMap: registerTexture(THREE, cEmit, disposables, { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping })
  };
}

/**
 * Striped 1980s canvas awning albedo with weave grain, rib shadows, and a
 * darkened valance edge.
 */
export function createAwningStripeTexture(THREE, disposables, accentRgb = [151, 59, 43]) {
  if (!hasCanvasSupport()) return null;
  const width = 256;
  const height = 128;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const [r, g, b] = accentRgb;
  const stripeW = 32;
  for (let x = 0; x < width; x += stripeW) {
    const isAccent = Math.floor(x / stripeW) % 2 === 0;
    ctx.fillStyle = isAccent ? `rgb(${r},${g},${b})` : "#e3d7bd";
    ctx.fillRect(x, 0, stripeW, height);
    // Rib shadow at each stripe seam.
    ctx.fillStyle = "rgba(24,20,18,0.28)";
    ctx.fillRect(x, 0, 2, height);
    ctx.fillStyle = "rgba(255,250,238,0.14)";
    ctx.fillRect(x + 2, 0, 2, height);
  }
  // Weave grain.
  for (let i = 0; i < 700; i += 1) {
    const x = hash2D(2201, i, 3) * width;
    const y = hash2D(2213, i, 7) * height;
    ctx.fillStyle = hash2D(2229, i, 11) > 0.5 ? "rgba(255,248,230,0.06)" : "rgba(20,16,14,0.07)";
    ctx.fillRect(x, y, 2, 1);
  }
  // Valance band + stitch line.
  ctx.fillStyle = "rgba(20,16,14,0.32)";
  ctx.fillRect(0, height - 18, width, 18);
  ctx.fillStyle = "rgba(238,226,200,0.45)";
  for (let x = 4; x < width; x += 8) ctx.fillRect(x, height - 15, 4, 1);
  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [2, 1] });
}

/**
 * Warm wood plank PBR maps (doors, benches, vinyl crate, brownstone floors).
 */
export function createWoodPlankTextures(THREE, disposables) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const size = 256;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");

  ctxM.fillStyle = "#8a5c3c";
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = "rgb(185,185,185)";
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(198,198,198)";
  ctxR.fillRect(0, 0, size, size);

  const planks = 6;
  const plankH = size / planks;
  for (let p = 0; p < planks; p += 1) {
    const n = hash2D(911, p, 4);
    const y = p * plankH;
    const r = Math.round(lerp(104, 146, n));
    const g = Math.round(lerp(68, 98, n));
    const b = Math.round(lerp(42, 62, n));
    ctxM.fillStyle = `rgb(${r},${g},${b})`;
    ctxM.fillRect(0, y + 1, size, plankH - 2);

    // Grain streaks
    for (let s = 0; s < 14; s += 1) {
      const gy = y + 3 + hash2D(33 + s, p, 1) * (plankH - 6);
      ctxM.fillStyle = s % 2 === 0 ? "rgba(46,28,14,0.2)" : "rgba(214,170,124,0.13)";
      ctxM.fillRect(0, gy, size, 1.2);
    }

    // Knot
    if (hash2D(1201, p, 5) > 0.55) {
      const kx = hash2D(1213, p, 7) * size;
      const ky = y + plankH * 0.5;
      ctxM.fillStyle = "rgba(38,22,12,0.6)";
      ctxM.beginPath();
      ctxM.ellipse(kx, ky, 6, 3, 0.4, 0, Math.PI * 2);
      ctxM.fill();
      ctxM.strokeStyle = "rgba(210,160,110,0.3)";
      ctxM.lineWidth = 1;
      ctxM.beginPath();
      ctxM.ellipse(kx, ky, 9, 5, 0.4, 0, Math.PI * 2);
      ctxM.stroke();
    }

    // Nail heads
    for (const nx of [12, size - 12]) {
      ctxM.fillStyle = "rgba(30,30,32,0.7)";
      ctxM.beginPath();
      ctxM.arc(nx, y + plankH * 0.5, 2, 0, Math.PI * 2);
      ctxM.fill();
    }

    ctxB.fillStyle = "rgb(48,48,48)";
    ctxB.fillRect(0, y, size, 2);
    ctxR.fillStyle = "rgb(230,230,230)";
    ctxR.fillRect(0, y, size, 2);
  }

  grain(ctxM, size, size, 700, 3307, 0.06);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 2] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 2] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 2] })
  };
}

/**
 * Crisp canvas signboard texture with molded border, subtle panel gradient,
 * text shadow, and grain for storefronts, street blades, and portal headers.
 */
export function createSignboardTexture(
  THREE,
  disposables,
  { text = "MUL-YON", subtext = "", bgRgb = [47, 77, 74], trimRgb = [212, 184, 134], width = 512, height = 128 } = {}
) {
  if (!hasCanvasSupport()) return null;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const [br, bg, bb] = bgRgb;
  const [tr, tg, tb] = trimRgb;
  const scale = width / 512;

  // Panel gradient (slightly lighter top edge).
  const panel = ctx.createLinearGradient(0, 0, 0, height);
  panel.addColorStop(0, `rgb(${clamp(br + 18, 0, 255)},${clamp(bg + 18, 0, 255)},${clamp(bb + 18, 0, 255)})`);
  panel.addColorStop(0.5, `rgb(${br},${bg},${bb})`);
  panel.addColorStop(1, `rgb(${clamp(br - 16, 0, 255)},${clamp(bg - 16, 0, 255)},${clamp(bb - 16, 0, 255)})`);
  ctx.fillStyle = panel;
  ctx.fillRect(0, 0, width, height);

  // Molded frame: dark outer shadow, trim bevel, light inner highlight.
  const m = Math.max(6, Math.round(10 * scale));
  ctx.fillStyle = "rgba(20,18,16,0.55)";
  ctx.fillRect(0, 0, width, m);
  ctx.fillRect(0, height - m, width, m);
  ctx.fillRect(0, 0, m, height);
  ctx.fillRect(width - m, 0, m, height);
  ctx.strokeStyle = `rgb(${tr},${tg},${tb})`;
  ctx.lineWidth = Math.max(3, Math.round(5 * scale));
  ctx.strokeRect(m, m, width - m * 2, height - m * 2);
  ctx.strokeStyle = "rgba(255,250,236,0.28)";
  ctx.lineWidth = Math.max(1, Math.round(2 * scale));
  ctx.strokeRect(m * 1.6, m * 1.6, width - m * 3.2, height - m * 3.2);

  // Faint grain.
  grain(ctx, width, height, 500, 7111, 0.05);

  const cleanText = String(text || "").slice(0, 36);
  const fontSize = Math.round((cleanText.length > 22 ? 40 : cleanText.length > 15 ? 48 : 58) * scale);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
  const textY = subtext ? height * 0.42 : height * 0.52;

  ctx.fillStyle = "rgba(16,12,10,0.55)";
  ctx.fillText(cleanText, width * 0.5 + 2 * scale, textY + 2 * scale);
  ctx.fillStyle = "#f4ebd5";
  ctx.fillText(cleanText, width * 0.5, textY);

  if (subtext) {
    ctx.fillStyle = `rgb(${tr},${tg},${tb})`;
    ctx.font = `600 ${Math.round(20 * scale)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(String(subtext).slice(0, 42), width * 0.5, height * 0.76);
  }

  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

/**
 * Dappled autumn leaf texture with layered shadow/mid/sunlit tones for
 * instanced street-tree canopies.
 */
export function createFoliageClusterTexture(THREE, disposables) {
  if (!hasCanvasSupport()) return null;
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const base = ctx.createLinearGradient(0, 0, 0, size);
  base.addColorStop(0, "#5d7c49");
  base.addColorStop(0.55, "#4a6b3e");
  base.addColorStop(1, "#35502e");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i += 1) {
    const x = hash2D(313, i, 1) * size;
    const y = hash2D(617, i, 2) * size;
    const r = 3 + hash2D(977, i, 3) * 9;
    const pick = hash2D(1213, i, 4);
    const sunlight = 1 - y / size;
    let fill;
    if (pick > 0.82) {
      fill = `rgba(${Math.round(170 + sunlight * 45)},${Math.round(148 + sunlight * 26)},74,0.5)`;
    } else if (pick > 0.44) {
      fill = `rgba(${Math.round(92 + sunlight * 30)},${Math.round(132 + sunlight * 22)},68,0.55)`;
    } else {
      fill = `rgba(40,64,36,${0.4 + (1 - sunlight) * 0.16})`;
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.6 + hash2D(1301, i, 5) * 0.5), hash2D(1409, i, 7) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Deep shade pockets so clusters keep volume.
  for (let i = 0; i < 26; i += 1) {
    const x = hash2D(1511, i, 2) * size;
    const y = size * 0.45 + hash2D(1523, i, 6) * size * 0.55;
    const grad = ctx.createRadialGradient(x, y, 1, x, y, 18 + hash2D(1531, i, 3) * 20);
    grad.addColorStop(0, "rgba(20,34,18,0.4)");
    grad.addColorStop(1, "rgba(20,34,18,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(x - 40, y - 40, 80, 80);
  }

  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [2, 2] });
}

/**
 * Vertical bark ridges with a strong bump map for tapered street-tree trunks.
 */
export function createTreeBarkTextures(THREE, disposables) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const size = 256;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");

  ctxM.fillStyle = "#7a6450";
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = "rgb(120,120,120)";
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(232,232,232)";
  ctxR.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 1) {
    const ridge = Math.sin(x * 0.55) * 0.5 + Math.sin(x * 0.17 + 1.7) * 0.5;
    const shade = Math.round(ridge * 24);
    ctxM.fillStyle = `rgba(${96 + shade},${78 + shade},${60 + shade},0.5)`;
    ctxM.fillRect(x, 0, 1, size);
    const bump = Math.round(150 + ridge * 55);
    ctxB.fillStyle = `rgb(${bump},${bump},${bump})`;
    ctxB.fillRect(x, 0, 1, size);
  }

  // Deep furrows and moss.
  for (let f = 0; f < 26; f += 1) {
    const fx = hash2D(3101, f, 2) * size;
    const width = 1 + hash2D(3113, f, 5) * 5;
    ctxM.fillStyle = "rgba(38,28,20,0.55)";
    ctxM.fillRect(fx, 0, width, size);
    ctxB.fillStyle = "rgba(20,20,20,0.9)";
    ctxB.fillRect(fx, 0, width, size);
  }
  for (let m = 0; m < 18; m += 1) {
    const mx = hash2D(3201, m, 3) * size;
    const my = hash2D(3217, m, 7) * size;
    const grad = ctxM.createRadialGradient(mx, my, 1, mx, my, 8 + hash2D(3229, m, 11) * 12);
    grad.addColorStop(0, "rgba(78,92,54,0.4)");
    grad.addColorStop(1, "rgba(78,92,54,0)");
    ctxM.fillStyle = grad;
    ctxM.fillRect(mx - 24, my - 24, 48, 48);
  }
  grain(ctxM, size, size, 900, 3301, 0.08);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 3] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 3] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 3] })
  };
}

/**
 * Weathered cast-iron manhole cover: bolted collar, concentric rings, waffle
 * tread, and a central medallion.
 */
export function createManholeTextures(THREE, disposables) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const size = 256;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.48;

  for (const ctx of [ctxM, ctxB, ctxR]) {
    ctx.clearRect(0, 0, size, size);
  }

  ctxM.fillStyle = "#26292d";
  ctxM.beginPath();
  ctxM.arc(cx, cy, radius, 0, Math.PI * 2);
  ctxM.fill();
  ctxB.fillStyle = "rgb(110,110,110)";
  ctxB.beginPath();
  ctxB.arc(cx, cy, radius, 0, Math.PI * 2);
  ctxB.fill();
  ctxR.fillStyle = "rgb(168,168,168)";
  ctxR.beginPath();
  ctxR.arc(cx, cy, radius, 0, Math.PI * 2);
  ctxR.fill();

  // Outer collar.
  ctxM.strokeStyle = "#34383d";
  ctxM.lineWidth = 9;
  ctxM.beginPath();
  ctxM.arc(cx, cy, radius - 5, 0, Math.PI * 2);
  ctxM.stroke();
  ctxB.strokeStyle = "rgb(180,180,180)";
  ctxB.lineWidth = 9;
  ctxB.beginPath();
  ctxB.arc(cx, cy, radius - 5, 0, Math.PI * 2);
  ctxB.stroke();

  // Collar bolts.
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const bx = cx + Math.cos(a) * (radius - 10);
    const by = cy + Math.sin(a) * (radius - 10);
    ctxM.fillStyle = "#4a4f55";
    ctxM.beginPath();
    ctxM.arc(bx, by, 3, 0, Math.PI * 2);
    ctxM.fill();
    ctxB.fillStyle = "rgb(230,230,230)";
    ctxB.beginPath();
    ctxB.arc(bx, by, 3, 0, Math.PI * 2);
    ctxB.fill();
  }

  // Concentric rings.
  for (let r = 18; r < radius - 18; r += 18) {
    ctxM.strokeStyle = "rgba(12,13,15,0.65)";
    ctxM.lineWidth = 2.5;
    ctxM.beginPath();
    ctxM.arc(cx, cy, r, 0, Math.PI * 2);
    ctxM.stroke();
    ctxB.strokeStyle = "rgba(30,30,30,0.85)";
    ctxB.lineWidth = 2.5;
    ctxB.beginPath();
    ctxB.arc(cx, cy, r, 0, Math.PI * 2);
    ctxB.stroke();
  }

  // Waffle tread inside the main field.
  const field = radius - 34;
  const step = field / 4;
  for (let gy = -4; gy <= 4; gy += 1) {
    for (let gx = -4; gx <= 4; gx += 1) {
      const px = cx + gx * step;
      const py = cy + gy * step;
      if (Math.hypot(px - cx, py - cy) > field) continue;
      ctxM.fillStyle = "rgba(72,78,84,0.55)";
      ctxM.fillRect(px - step * 0.32, py - step * 0.32, step * 0.64, step * 0.64);
      ctxB.fillStyle = "rgba(228,228,228,0.85)";
      ctxB.fillRect(px - step * 0.32, py - step * 0.32, step * 0.64, step * 0.64);
      ctxB.strokeStyle = "rgba(20,20,20,0.8)";
      ctxB.lineWidth = 1.5;
      ctxB.strokeRect(px - step * 0.32, py - step * 0.32, step * 0.64, step * 0.64);
    }
  }

  // Central medallion.
  ctxM.fillStyle = "#3d4248";
  ctxM.beginPath();
  ctxM.arc(cx, cy, 14, 0, Math.PI * 2);
  ctxM.fill();
  ctxM.strokeStyle = "#1b1e21";
  ctxM.lineWidth = 2;
  ctxM.beginPath();
  ctxM.arc(cx, cy, 10, 0, Math.PI * 2);
  ctxM.stroke();

  // Rust + grime.
  for (let i = 0; i < 220; i += 1) {
    const a = hash2D(5101, i, 2) * Math.PI * 2;
    const rr = hash2D(5113, i, 5) * radius;
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    ctxM.fillStyle = hash2D(5129, i, 7) > 0.55 ? "rgba(92,58,38,0.18)" : "rgba(8,8,9,0.22)";
    ctxM.fillRect(px, py, 2, 2);
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
    bumpMap: registerTexture(THREE, cBump, disposables, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping })
  };
}

/**
 * Storm-drain cast-iron grate with a heavy frame, slotted bars, and corner bolts.
 */
export function createDrainGrateTextures(THREE, disposables) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const width = 256;
  const height = 192;
  const cMap = makeCanvas(width, height);
  const cBump = makeCanvas(width, height);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");

  ctxM.fillStyle = "#202327";
  ctxM.fillRect(0, 0, width, height);
  ctxB.fillStyle = "rgb(90,90,90)";
  ctxB.fillRect(0, 0, width, height);

  // Frame.
  ctxM.strokeStyle = "#3a3f44";
  ctxM.lineWidth = 14;
  ctxM.strokeRect(7, 7, width - 14, height - 14);
  ctxB.strokeStyle = "rgb(220,220,220)";
  ctxB.lineWidth = 14;
  ctxB.strokeRect(7, 7, width - 14, height - 14);

  // Slotted bars.
  const slots = 9;
  const slotH = (height - 40) / slots;
  for (let i = 0; i < slots; i += 1) {
    const y = 20 + i * slotH;
    ctxM.fillStyle = "#0a0b0c";
    ctxM.fillRect(18, y + slotH * 0.32, width - 36, slotH * 0.5);
    ctxB.fillStyle = "rgb(8,8,8)";
    ctxB.fillRect(18, y + slotH * 0.32, width - 36, slotH * 0.5);
    ctxM.fillStyle = "#41464c";
    ctxM.fillRect(18, y, width - 36, slotH * 0.26);
    ctxB.fillStyle = "rgb(235,235,235)";
    ctxB.fillRect(18, y, width - 36, slotH * 0.26);
  }

  // Corner bolts.
  for (const [bx, by] of [[16, 16], [width - 16, 16], [16, height - 16], [width - 16, height - 16]]) {
    ctxM.fillStyle = "#565b61";
    ctxM.beginPath();
    ctxM.arc(bx, by, 5, 0, Math.PI * 2);
    ctxM.fill();
    ctxB.fillStyle = "rgb(250,250,250)";
    ctxB.beginPath();
    ctxB.arc(bx, by, 5, 0, Math.PI * 2);
    ctxB.fill();
  }

  // Grime.
  for (let i = 0; i < 260; i += 1) {
    const px = hash2D(6101, i, 2) * width;
    const py = hash2D(6113, i, 5) * height;
    ctxM.fillStyle = hash2D(6121, i, 7) > 0.6 ? "rgba(84,54,34,0.2)" : "rgba(4,4,5,0.3)";
    ctxM.fillRect(px, py, 2, 2);
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
    bumpMap: registerTexture(THREE, cBump, disposables, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping })
  };
}

/**
 * Soft radial contact-shadow sprite (transparent black falloff).
 */
export function createContactShadowTexture(THREE, disposables) {
  if (!hasCanvasSupport()) return null;
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(0.55, "rgba(0,0,0,0.24)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

/**
 * Matte stylized NPC face overlay. The canvas is white so the head material's
 * skin color supplies the base tone; soft brows, dark eyes, nose hint, and a
 * muted mouth sit around u=0.75, which is the sphere's -Z (forward) direction.
 */
export function createPersonFaceTexture(THREE, disposables) {
  if (!hasCanvasSupport()) return null;
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.75;
  const cy = size * 0.55;

  // Soft temple / cheek warmth.
  const cheek = ctx.createRadialGradient(cx, cy + 10, 4, cx, cy + 10, 38);
  cheek.addColorStop(0, "rgba(122,72,52,0.10)");
  cheek.addColorStop(1, "rgba(122,72,52,0)");
  ctx.fillStyle = cheek;
  ctx.fillRect(cx - 44, cy - 20, 88, 80);

  // Soft brows.
  for (const side of [-1, 1]) {
    const bx = cx + side * 13;
    const brow = ctx.createLinearGradient(bx - 9, 0, bx + 9, 0);
    brow.addColorStop(0, "rgba(46,32,24,0)");
    brow.addColorStop(0.5, "rgba(46,32,24,0.62)");
    brow.addColorStop(1, "rgba(46,32,24,0)");
    ctx.fillStyle = brow;
    ctx.beginPath();
    ctx.ellipse(bx, cy - 12, 9, 2.2, side * -0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  // Matte almond eyes with a faint warm iris (no glossy catchlights).
  for (const side of [-1, 1]) {
    const ex = cx + side * 13;
    const ey = cy - 5;
    ctx.fillStyle = "rgba(34,26,22,0.82)";
    ctx.beginPath();
    ctx.ellipse(ex, ey, 5.2, 3.1, side * -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(112,74,44,0.5)";
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.4, 2.4, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(20,16,14,0.85)";
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.4, 1.1, 1.3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose bridge hint and soft nostril shadow.
  const nose = ctx.createLinearGradient(cx, cy - 2, cx, cy + 14);
  nose.addColorStop(0, "rgba(110,62,42,0.05)");
  nose.addColorStop(0.6, "rgba(110,62,42,0.2)");
  nose.addColorStop(1, "rgba(110,62,42,0)");
  ctx.fillStyle = nose;
  ctx.fillRect(cx - 3, cy - 2, 6, 16);
  ctx.fillStyle = "rgba(88,44,32,0.28)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12, 4.6, 1.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Muted mouth line with a subtle lower-lip highlight.
  ctx.fillStyle = "rgba(118,52,44,0.62)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 21, 8.5, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(70,30,26,0.5)";
  ctx.fillRect(cx - 7, cy + 20.4, 14, 1.1);
  ctx.fillStyle = "rgba(255,232,214,0.25)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 23.4, 5.6, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Chin shade.
  const chin = ctx.createRadialGradient(cx, cy + 30, 2, cx, cy + 30, 16);
  chin.addColorStop(0, "rgba(110,64,46,0.12)");
  chin.addColorStop(1, "rgba(110,64,46,0)");
  ctx.fillStyle = chin;
  ctx.fillRect(cx - 18, cy + 16, 36, 28);

  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

/**
 * One-directional soft shadow gradient (dark at u=0, transparent at u=1) used
 * for gutter darkening and the contact strip along building foundations.
 */
export function createEdgeShadowTexture(THREE, disposables) {
  if (!hasCanvasSupport()) return null;
  const width = 64;
  const height = 64;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, width, 0);
  grad.addColorStop(0, "rgba(0,0,0,0.5)");
  grad.addColorStop(0.35, "rgba(0,0,0,0.22)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Slight grain so the strip never reads as a flat airbrush.
  for (let i = 0; i < 90; i += 1) {
    const x = hash2D(9101, i, 2) * width * 0.6;
    const y = hash2D(9113, i, 5) * height;
    ctx.fillStyle = "rgba(0,0,0,0.06)";
    ctx.fillRect(x, y, 1, 1);
  }
  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

/**
 * Distant skyline facade maps: dark masonry with a faint window-grid rhythm and
 * a sparse warm-window emissive layer for dusk/night.
 */
export function createSkylineFacadeTextures(THREE, disposables) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const width = 512;
  const height = 256;
  const cMap = makeCanvas(width, height);
  const cEmit = makeCanvas(width, height);
  const ctxM = cMap.getContext("2d");
  const ctxE = cEmit.getContext("2d");

  ctxM.fillStyle = "#3c4148";
  ctxM.fillRect(0, 0, width, height);
  ctxE.fillStyle = "#000000";
  ctxE.fillRect(0, 0, width, height);

  // Masonry value variation.
  for (let i = 0; i < 500; i += 1) {
    const x = hash2D(2101, i, 2) * width;
    const y = hash2D(2113, i, 5) * height;
    ctxM.fillStyle = hash2D(2129, i, 7) > 0.5 ? "rgba(255,244,226,0.03)" : "rgba(10,12,16,0.05)";
    ctxM.fillRect(x, y, 6, 3);
  }

  // Cornice band.
  ctxM.fillStyle = "rgba(18,20,24,0.55)";
  ctxM.fillRect(0, 0, width, 12);
  ctxM.fillStyle = "rgba(210,200,180,0.12)";
  ctxM.fillRect(0, 12, width, 3);

  const cols = 6;
  const rows = 4;
  const cellW = width / cols;
  const cellH = (height - 26) / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = c * cellW + cellW * 0.2;
      const y = 24 + r * cellH + cellH * 0.2;
      const w = cellW * 0.6;
      const h = cellH * 0.55;
      ctxM.fillStyle = "rgba(10,13,17,0.9)";
      ctxM.fillRect(x, y, w, h);
      ctxM.fillStyle = "rgba(190,198,208,0.14)";
      ctxM.fillRect(x - 1, y - 2, w + 2, 2);
      ctxM.fillStyle = "rgba(8,10,13,0.35)";
      ctxM.fillRect(x + w, y, cellW * 0.08, h);
      if (hash2D(3121, c, r) > 0.35) {
        const warm = hash2D(3137, c, r);
        ctxE.fillStyle = warm > 0.45 ? "rgba(255,196,112,0.9)" : "rgba(196,214,236,0.65)";
        ctxE.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [1, 1] }),
    emissiveMap: registerTexture(THREE, cEmit, disposables, { srgb: true, repeat: [1, 1] })
  };
}
