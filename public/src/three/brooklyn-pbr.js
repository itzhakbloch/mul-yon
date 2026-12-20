// Procedural PBR Canvas texture factory for Brooklyn (atlantic-ave & greenpoint).
// Every texture is pushed into `disposables` so realm transitions release 100% of GPU memory.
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

/**
 * Tileable running-bond brick maps (neutral warm grayscale albedo so building.brick tints cleanly).
 */
export function createBrooklynBrickTextures(THREE, disposables) {
  const size = 256;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");

  // Mortar base
  ctxM.fillStyle = "rgb(142,135,126)";
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = "rgb(52,52,52)";
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(240,240,240)";
  ctxR.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const mortar = 3;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const n = hash2D(1984, (c + cols) % cols, r);
      const n2 = hash2D(4219, (c + cols) % cols, r * 3 + 1);
      const tone = Math.round(lerp(182, 242, n));
      const warm = Math.round(lerp(-10, 12, n2));
      const cr = clamp(tone + warm, 140, 255);
      const cg = clamp(tone - 4, 132, 248);
      const cb = clamp(tone - 14 - Math.max(0, warm * 0.5), 118, 240);

      const x = c * colW + offset + mortar * 0.5;
      const y = r * rowH + mortar * 0.5;
      const w = colW - mortar;
      const h = rowH - mortar;

      ctxM.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctxM.fillRect(x, y, w, h);

      const bump = Math.round(lerp(185, 245, n));
      ctxB.fillStyle = `rgb(${bump},${bump},${bump})`;
      ctxB.fillRect(x, y, w, h);

      const rough = Math.round(lerp(195, 232, n2));
      ctxR.fillStyle = `rgb(${rough},${rough},${rough})`;
      ctxR.fillRect(x, y, w, h);

      // Subtle weathering flecks
      for (let f = 0; f < 5; f += 1) {
        const fx = x + hash2D(101 + f, c + 10, r) * w;
        const fy = y + hash2D(307 + f, c + 10, r) * h;
        const dark = hash2D(709 + f, c + 10, r) > 0.5;
        ctxM.fillStyle = dark ? "rgba(65,55,48,0.16)" : "rgba(255,245,230,0.1)";
        ctxM.fillRect(fx, fy, 4 + f, 2);
      }
    }
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 2] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 2] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 2] })
  };
}

/**
 * Tileable dark NYC asphalt aggregate PBR maps.
 */
export function createBrooklynAsphaltTextures(THREE, disposables) {
  const size = 256;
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
      const patch = hash2D(8191, x >> 4, y >> 4);
      const grit = fine * 0.5 + med * 0.35 + patch * 0.15;

      const base = Math.round(lerp(32, 68, grit));
      const bump = Math.round(lerp(75, 225, grit));
      const rough = Math.round(lerp(182, 244, grit));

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

  // Subtle tire wear polish bands
  const g = ctxM.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0, "rgba(0,0,0,0.08)");
  g.addColorStop(0.28, "rgba(255,255,255,0.04)");
  g.addColorStop(0.5, "rgba(0,0,0,0.06)");
  g.addColorStop(0.72, "rgba(255,255,255,0.04)");
  g.addColorStop(1, "rgba(0,0,0,0.08)");
  ctxM.fillStyle = g;
  ctxM.fillRect(0, 0, size, size);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 18] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 18] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 18] })
  };
}

/**
 * Concrete sidewalk slabs with expansion joints and subtle scuff variation.
 */
export function createBrooklynSidewalkTextures(THREE, disposables) {
  const size = 256;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");

  ctxM.fillStyle = "rgb(148,142,132)";
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = "rgb(200,200,200)";
  ctxB.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(218,218,218)";
  ctxR.fillRect(0, 0, size, size);

  // Per-slab tint variation
  const slabs = 2;
  const slabSize = size / slabs;
  for (let sy = 0; sy < slabs; sy += 1) {
    for (let sx = 0; sx < slabs; sx += 1) {
      const n = hash2D(5501, sx, sy);
      const tone = Math.round(lerp(138, 166, n));
      ctxM.fillStyle = `rgb(${tone},${tone - 5},${tone - 14})`;
      ctxM.fillRect(sx * slabSize + 2, sy * slabSize + 2, slabSize - 4, slabSize - 4);
    }
  }

  // Concrete aggregate speckle
  for (let i = 0; i < 900; i += 1) {
    const px = hash2D(17, i, 3) * size;
    const py = hash2D(29, i, 7) * size;
    const light = hash2D(53, i, 11) > 0.5;
    ctxM.fillStyle = light ? "rgba(255,248,236,0.12)" : "rgba(62,58,52,0.14)";
    ctxM.fillRect(px, py, 2, 2);
  }

  // Expansion joints
  ctxM.strokeStyle = "rgba(58,54,48,0.85)";
  ctxM.lineWidth = 4;
  ctxB.strokeStyle = "rgb(40,40,40)";
  ctxB.lineWidth = 4;
  for (let k = 0; k <= slabs; k += 1) {
    const pos = k * slabSize;
    ctxM.beginPath();
    ctxM.moveTo(pos, 0);
    ctxM.lineTo(pos, size);
    ctxM.moveTo(0, pos);
    ctxM.lineTo(size, pos);
    ctxM.stroke();

    ctxB.beginPath();
    ctxB.moveTo(pos, 0);
    ctxB.lineTo(pos, size);
    ctxB.moveTo(0, pos);
    ctxB.lineTo(size, pos);
    ctxB.stroke();
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [1, 22] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [1, 22] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [1, 22] })
  };
}

/**
 * Double yellow lane stripe texture.
 */
export function createLaneStripeTexture(THREE, disposables) {
  const canvas = makeCanvas(64, 256);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 64, 256);
  ctx.fillStyle = "#cfa94c";
  ctx.fillRect(14, 0, 10, 256);
  ctx.fillRect(40, 0, 10, 256);
  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [1, 10] });
}

/**
 * Zebra crosswalk stripe texture.
 */
export function createCrosswalkTexture(THREE, disposables) {
  const canvas = makeCanvas(256, 64);
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = "#d9d2bf";
  for (let i = 0; i < 8; i += 1) {
    ctx.fillRect(i * 32 + 6, 4, 18, 56);
  }
  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [1, 1] });
}

/**
 * Reflective/emissive storefront & apartment window maps.
 */
export function createStorefrontWindowTextures(THREE, disposables) {
  const size = 128;
  const cMap = makeCanvas(size, size);
  const cEmit = makeCanvas(size, size);
  const cRough = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxE = cEmit.getContext("2d");
  const ctxR = cRough.getContext("2d");

  // Dark slate frame / mullion
  ctxM.fillStyle = "#2b2824";
  ctxM.fillRect(0, 0, size, size);
  ctxE.fillStyle = "#000000";
  ctxE.fillRect(0, 0, size, size);
  ctxR.fillStyle = "rgb(205,205,205)";
  ctxR.fillRect(0, 0, size, size);

  // Warm interior panes
  const pad = 10;
  const gradM = ctxM.createLinearGradient(0, pad, 0, size - pad);
  gradM.addColorStop(0, "#7f8f96");
  gradM.addColorStop(0.55, "#b7996e");
  gradM.addColorStop(1, "#5c4a38");
  ctxM.fillStyle = gradM;
  ctxM.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  const gradE = ctxE.createLinearGradient(0, pad, 0, size - pad);
  gradE.addColorStop(0, "#6f532c");
  gradE.addColorStop(0.5, "#f0b960");
  gradE.addColorStop(1, "#8d6230");
  ctxE.fillStyle = gradE;
  ctxE.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Glossy glass roughness
  ctxR.fillStyle = "rgb(28,28,28)";
  ctxR.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Mullions
  ctxM.fillStyle = "#26231f";
  ctxE.fillStyle = "#000000";
  ctxR.fillStyle = "rgb(210,210,210)";
  ctxM.fillRect(size * 0.5 - 3, 0, 6, size);
  ctxM.fillRect(0, size * 0.45 - 3, size, 6);
  ctxE.fillRect(size * 0.5 - 3, 0, 6, size);
  ctxE.fillRect(0, size * 0.45 - 3, size, 6);
  ctxR.fillRect(size * 0.5 - 3, 0, 6, size);
  ctxR.fillRect(0, size * 0.45 - 3, size, 6);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
    emissiveMap: registerTexture(THREE, cEmit, disposables, { srgb: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping })
  };
}

/**
 * Striped 1980s canvas awning albedo texture.
 */
export function createAwningStripeTexture(THREE, disposables, accentRgb = [151, 59, 43]) {
  const canvas = makeCanvas(128, 64);
  const ctx = canvas.getContext("2d");
  const [r, g, b] = accentRgb;
  const stripeW = 16;
  for (let x = 0; x < 128; x += stripeW) {
    const isAccent = Math.floor(x / stripeW) % 2 === 0;
    ctx.fillStyle = isAccent ? `rgb(${r},${g},${b})` : "#e7dcc4";
    ctx.fillRect(x, 0, stripeW, 64);
  }
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.fillRect(0, 52, 128, 12);
  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [2, 1] });
}

/**
 * Warm wood plank PBR maps (doors, benches, vinyl crate, brownstone floors).
 */
export function createWoodPlankTextures(THREE, disposables) {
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
    const r = Math.round(lerp(116, 154, n));
    const g = Math.round(lerp(76, 104, n));
    const b = Math.round(lerp(48, 68, n));
    ctxM.fillStyle = `rgb(${r},${g},${b})`;
    ctxM.fillRect(0, y + 1, size, plankH - 2);

    // Grain streaks
    for (let s = 0; s < 10; s += 1) {
      const gy = y + 3 + hash2D(33 + s, p, 1) * (plankH - 6);
      ctxM.fillStyle = s % 2 === 0 ? "rgba(56,34,18,0.18)" : "rgba(210,165,120,0.12)";
      ctxM.fillRect(0, gy, size, 1.5);
    }

    ctxB.fillStyle = "rgb(55,55,55)";
    ctxB.fillRect(0, y, size, 2);
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 2] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 2] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 2] })
  };
}

/**
 * Crisp canvas signboard texture for storefronts, street blades, and portal headers.
 */
export function createSignboardTexture(
  THREE,
  disposables,
  { text = "MUL-YON", subtext = "", bgRgb = [47, 77, 74], trimRgb = [212, 184, 134], width = 512, height = 128 } = {}
) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const [br, bg, bb] = bgRgb;
  const [tr, tg, tb] = trimRgb;

  ctx.fillStyle = `rgb(${br},${bg},${bb})`;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = `rgb(${tr},${tg},${tb})`;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, width - 16, height - 16);

  ctx.fillStyle = "#f4ebd5";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const cleanText = String(text || "").slice(0, 36);
  const fontSize = cleanText.length > 22 ? 32 : cleanText.length > 15 ? 40 : 48;
  ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
  ctx.fillText(cleanText, width * 0.5, subtext ? height * 0.42 : height * 0.52);

  if (subtext) {
    ctx.fillStyle = `rgb(${tr},${tg},${tb})`;
    ctx.font = `600 20px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(String(subtext).slice(0, 42), width * 0.5, height * 0.74);
  }

  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

/**
 * Dappled October leaf texture for instanced street tree canopies.
 */
export function createFoliageClusterTexture(THREE, disposables) {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#48683d";
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 160; i += 1) {
    const x = hash2D(313, i, 1) * size;
    const y = hash2D(617, i, 2) * size;
    const r = 4 + hash2D(977, i, 3) * 8;
    const pick = hash2D(1213, i, 4);
    ctx.fillStyle = pick > 0.78
      ? "rgba(176,142,68,0.45)"
      : pick > 0.4
        ? "rgba(92,132,68,0.55)"
        : "rgba(42,66,36,0.52)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return registerTexture(THREE, canvas, disposables, { srgb: true, repeat: [2, 2] });
}
