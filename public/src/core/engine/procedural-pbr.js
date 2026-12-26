// Procedural high-resolution PBR Canvas texture factory for Stage 2A Three.js slices.
// Zero external URLs, zero CDNs, zero innerHTML. Every texture is pushed to `disposables`
// so realm transitions free 100% of GPU textures cleanly.

import { createRng, fbm2D, valueNoise2D } from "../../biomes/rng.js";

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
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

// Tileable 4-corner value noise using cosine/smoothstep periodic blending on [0, period).
function periodicNoise2D(seed, x, y, period) {
  const fx = ((x % period) + period) % period;
  const fy = ((y % period) + period) % period;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const x0 = ix;
  const x1 = (ix + 1) % period;
  const y0 = iy;
  const y1 = (iy + 1) % period;

  const hash = (a, b) => {
    let h = Math.imul(a ^ seed, 374761393) + Math.imul(b ^ (seed >>> 1), 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };

  const n00 = hash(x0, y0);
  const n10 = hash(x1, y0);
  const n01 = hash(x0, y1);
  const n11 = hash(x1, y1);
  return lerp(lerp(n00, n10, sx), lerp(n01, n11, sx), sy);
}

function periodicFbm2D(seed, u, v, basePeriod = 6, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i += 1) {
    sum += amp * periodicNoise2D(seed + i * 97, u * period, v * period, period);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

/**
 * Tileable rippled sand seafloor PBR maps (albedo, bump, roughness).
 */
export function createSeafloorPbrTextures(THREE, disposables) {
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

  const TAU = Math.PI * 2;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const n1 = periodicFbm2D(101, u, v, 8, 4);
      const n2 = periodicFbm2D(211, u, v, 16, 3);
      // Periodic wind/current sand ripples
      const warp = (n1 - 0.5) * 1.4;
      const ripple = 0.5 + 0.5 * Math.sin((u * 9 + v * 3 + warp * 0.45) * TAU);
      const micro = 0.5 + 0.5 * Math.sin((u * 21 - v * 7 + n2 * 0.7) * TAU);
      const grain = periodicNoise2D(307, u * 128, v * 128, 128);
      const pebbles = n2 > 0.73 ? (n2 - 0.73) * 3.0 : 0;

      const h = clamp(ripple * 0.52 + micro * 0.14 + n1 * 0.24 + grain * 0.1 + pebbles * 0.2, 0, 1);
      // Warm sunlit sand blended with olive-slate silt in troughs
      const r = Math.round(clamp(lerp(118, 212, h) - pebbles * 42, 0, 255));
      const g = Math.round(clamp(lerp(122, 198, h) - pebbles * 35, 0, 255));
      const b = Math.round(clamp(lerp(100, 158, h) - pebbles * 26, 0, 255));
      const bump = Math.round(h * 255);
      const rough = Math.round(clamp(lerp(235, 190, h) - pebbles * 35, 140, 250));

      const idx = (y * size + x) * 4;
      imgM.data[idx] = r;
      imgM.data[idx + 1] = g;
      imgM.data[idx + 2] = b;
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

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [14, 14] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [14, 14] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [14, 14] })
  };
}

/**
 * Tileable cellular Voronoi caustic web for animated underwater projection.
 */
export function createCausticsTexture(THREE, disposables) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const cells = 7;
  const rng = createRng(9041);
  const pts = [];
  for (let cy = 0; cy < cells; cy += 1) {
    for (let cx = 0; cx < cells; cx += 1) {
      pts.push([cx + rng.range(0.15, 0.85), cy + rng.range(0.15, 0.85)]);
    }
  }

  for (let y = 0; y < size; y += 1) {
    const py = (y / size) * cells;
    for (let x = 0; x < size; x += 1) {
      const px = (x / size) * cells;
      let d1 = 99;
      let d2 = 99;
      const baseCx = Math.floor(px);
      const baseCy = Math.floor(py);
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const wx = ((baseCx + ox) % cells + cells) % cells;
          const wy = ((baseCy + oy) % cells + cells) % cells;
          const p = pts[wy * cells + wx];
          const gx = p[0] + (baseCx + ox - wx);
          const gy = p[1] + (baseCy + oy - wy);
          const dist = Math.hypot(px - gx, py - gy);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }
      const edge = Math.max(0, 1 - (d2 - d1) * 5.2);
      const ridge = Math.pow(edge, 2.6);
      const glow = Math.pow(Math.max(0, 1 - (d2 - d1) * 1.8), 3.0) * 0.25;
      const val = clamp(ridge + glow, 0, 1);

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(val * 215);
      img.data[idx + 1] = Math.round(val * 252);
      img.data[idx + 2] = Math.round(val * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return registerTexture(THREE, canvas, disposables, { srgb: false });
}

/**
 * Weathered wooden plank hull PBR textures for sunken tugboat.
 */
export function createWeatheredWoodTextures(THREE, disposables) {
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

  const plankCount = 8;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const plank = Math.floor(v * plankCount);
    const localV = (v * plankCount) % 1;
    const seam = localV < 0.06 || localV > 0.94 ? 0 : 1;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const grain = periodicFbm2D(401 + plank * 13, u, v, 10, 4);
      const streak = Math.sin((v * 48 + grain * 4.5) * Math.PI * 2) * 0.5 + 0.5;
      const algae = clamp((periodicFbm2D(521, u, v, 6, 3) - 0.56) * 2.6, 0, 1);

      const tone = lerp(0.55, 1.0, grain * 0.65 + streak * 0.35) * lerp(0.32, 1, seam);
      const r = Math.round(clamp(lerp(94 * tone, 48, algae * 0.65), 0, 255));
      const g = Math.round(clamp(lerp(72 * tone, 78, algae * 0.65), 0, 255));
      const b = Math.round(clamp(lerp(52 * tone, 56, algae * 0.55), 0, 255));
      const bump = Math.round(clamp((grain * 0.55 + streak * 0.3) * seam, 0, 1) * 255);
      const rough = Math.round(clamp(lerp(185, 242, algae * 0.7 + (1 - seam) * 0.3), 150, 252));

      const idx = (y * size + x) * 4;
      imgM.data[idx] = r;
      imgM.data[idx + 1] = g;
      imgM.data[idx + 2] = b;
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

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 2] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 2] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 2] })
  };
}

/**
 * Riveted rusted steel hull plates for sunken freighter.
 */
export function createRustedSteelTextures(THREE, disposables) {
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

  const plates = 4;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    const py = (v * plates) % 1;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const px = (u * plates) % 1;
      const seam = px < 0.035 || px > 0.965 || py < 0.035 || py > 0.965 ? 0 : 1;
      const rivetDist = Math.min(
        Math.hypot(px - 0.08, py - 0.08),
        Math.hypot(px - 0.92, py - 0.08),
        Math.hypot(px - 0.08, py - 0.92),
        Math.hypot(px - 0.92, py - 0.92)
      );
      const rivet = rivetDist < 0.035 ? 1 : 0;
      const n = periodicFbm2D(613, u, v, 8, 4);
      const drip = periodicFbm2D(701, u * 1.5, v * 0.4, 8, 3);
      const rust = clamp((n * 0.65 + drip * 0.45 - 0.48) * 3.1, 0, 1);

      const baseR = lerp(82, 138, rust) * lerp(0.55, 1, seam) + rivet * 16;
      const baseG = lerp(96, 78, rust) * lerp(0.55, 1, seam) + rivet * 14;
      const baseB = lerp(104, 52, rust) * lerp(0.55, 1, seam) + rivet * 12;
      const bump = clamp((n * 0.4 + rust * 0.35 + rivet * 0.6) * seam, 0, 1);
      const rough = clamp(lerp(125, 240, rust) + (1 - seam) * 40, 90, 252);

      const idx = (y * size + x) * 4;
      imgM.data[idx] = Math.round(clamp(baseR, 0, 255));
      imgM.data[idx + 1] = Math.round(clamp(baseG, 0, 255));
      imgM.data[idx + 2] = Math.round(clamp(baseB, 0, 255));
      imgM.data[idx + 3] = 255;
      imgB.data[idx] = Math.round(bump * 255);
      imgB.data[idx + 1] = Math.round(bump * 255);
      imgB.data[idx + 2] = Math.round(bump * 255);
      imgB.data[idx + 3] = 255;
      imgR.data[idx] = Math.round(rough);
      imgR.data[idx + 1] = Math.round(rough);
      imgR.data[idx + 2] = Math.round(rough);
      imgR.data[idx + 3] = 255;
    }
  }
  ctxM.putImageData(imgM, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, repeat: [2, 2] }),
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 2] }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { repeat: [2, 2] })
  };
}

/**
 * Organic porous coral bump & albedo variation texture.
 */
export function createCoralTextures(THREE, disposables) {
  const size = 256;
  const cBump = makeCanvas(size, size);
  const ctxB = cBump.getContext("2d");
  const imgB = ctxB.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const n = periodicFbm2D(811, u, v, 10, 4);
      const ridge = Math.abs(Math.sin((u * 14 + n * 4.2) * Math.PI * 2));
      const bump = Math.round(clamp(ridge * 0.65 + n * 0.35, 0, 1) * 255);
      const idx = (y * size + x) * 4;
      imgB.data[idx] = bump;
      imgB.data[idx + 1] = bump;
      imgB.data[idx + 2] = bump;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxB.putImageData(imgB, 0, 0);
  return {
    bumpMap: registerTexture(THREE, cBump, disposables, { repeat: [2, 2] })
  };
}

/**
 * Painted yellow-white marine research submarine hull with panel seams & rivets.
 */
export function createSubmarineHullTextures(THREE, disposables) {
  const size = 256;
  const cMap = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");

  ctxM.fillStyle = "#e8b93a";
  ctxM.fillRect(0, 0, size, size);
  ctxB.fillStyle = "#a0a0a0";
  ctxB.fillRect(0, 0, size, size);

  // Subtle horizontal brushed streaks
  const rng = createRng(4411);
  for (let i = 0; i < 420; i += 1) {
    const y = rng.range(0, size);
    const alpha = rng.range(0.02, 0.08);
    ctxM.fillStyle = rng.range(0, 1) > 0.5 ? `rgba(255,244,200,${alpha})` : `rgba(80,60,18,${alpha})`;
    ctxM.fillRect(0, y, size, 1.5);
  }

  // Dark slate hull stripe
  ctxM.fillStyle = "#22343d";
  ctxM.fillRect(0, Math.round(size * 0.44), size, Math.round(size * 0.12));
  ctxM.fillStyle = "#f2f4f0";
  ctxM.fillRect(0, Math.round(size * 0.42), size, 4);
  ctxM.fillRect(0, Math.round(size * 0.56), size, 4);

  // Weld seams and rivets
  ctxM.strokeStyle = "rgba(40, 32, 16, 0.35)";
  ctxM.lineWidth = 2;
  ctxB.strokeStyle = "#484848";
  ctxB.lineWidth = 2;
  for (const frac of [0.25, 0.5, 0.75]) {
    const x = Math.round(size * frac);
    ctxM.beginPath();
    ctxM.moveTo(x, 0);
    ctxM.lineTo(x, size);
    ctxM.stroke();
    ctxB.beginPath();
    ctxB.moveTo(x, 0);
    ctxB.lineTo(x, size);
    ctxB.stroke();
    for (let y = 12; y < size; y += 22) {
      ctxB.fillStyle = "#ececec";
      ctxB.beginPath();
      ctxB.arc(x - 6, y, 2, 0, Math.PI * 2);
      ctxB.arc(x + 6, y, 2, 0, Math.PI * 2);
      ctxB.fill();
    }
  }

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true }),
    bumpMap: registerTexture(THREE, cBump, disposables)
  };
}

/**
 * Spherical 3D-sampled noise via trigonometric projection so equirectangular maps
 * have ZERO seam at longitude 0/360 and smooth poles.
 */
function sphereFbm(seed, theta, phi, scale = 2.6, octaves = 5) {
  const sx = Math.sin(phi) * Math.cos(theta);
  const sy = Math.cos(phi);
  const sz = Math.sin(phi) * Math.sin(theta);
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = scale;
  for (let i = 0; i < octaves; i += 1) {
    // Combine two orthogonal 2D fBM slices to approximate isotropic 3D spherical noise.
    const a = fbm2D(seed + i * 53, sx * freq + 17.3, sy * freq + sz * freq * 0.65, { octaves: 2 });
    const b = fbm2D(seed + 409 + i * 71, sz * freq - 9.1, sy * freq - sx * freq * 0.65, { octaves: 2 });
    sum += amp * (a * 0.5 + b * 0.5);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return sum / norm;
}

/**
 * Equirectangular procedural PBR Earth: albedo, bump, roughness (glossy oceans vs matte land),
 * swirling transparent cloud layer, and night-side city lights.
 */
export function createEarthTextures(THREE, disposables) {
  const width = 1024;
  const height = 512;
  const cMap = makeCanvas(width, height);
  const cBump = makeCanvas(width, height);
  const cRough = makeCanvas(width, height);
  const cCloud = makeCanvas(width, height);
  const cNight = makeCanvas(width, height);

  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxR = cRough.getContext("2d");
  const ctxC = cCloud.getContext("2d");
  const ctxN = cNight.getContext("2d");

  const imgM = ctxM.createImageData(width, height);
  const imgB = ctxB.createImageData(width, height);
  const imgR = ctxR.createImageData(width, height);
  const imgC = ctxC.createImageData(width, height);
  const imgN = ctxN.createImageData(width, height);

  const seaLevel = 0.505;
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const phi = v * Math.PI;
    const lat = Math.abs(v - 0.5) * 2; // 0 equator .. 1 pole
    for (let x = 0; x < width; x += 1) {
      const u = x / width;
      const theta = u * Math.PI * 2;
      const elev = sphereFbm(1984, theta, phi, 2.35, 5);
      const moisture = sphereFbm(2719, theta + 1.2, phi, 3.1, 4);
      const mountain = sphereFbm(3371, theta - 0.4, phi, 6.2, 3);
      const polarFactor = clamp((lat - 0.78 + (elev - 0.5) * 0.18) * 6.0, 0, 1);

      let r = 0;
      let g = 0;
      let b = 0;
      let bump = 0;
      let rough = 215;
      let nightR = 0;
      let nightG = 0;
      let nightB = 0;

      // Smooth coastal shelf transition so continents never show aliased stair-step rims
      const coastBlend = clamp((elev - (seaLevel - 0.014)) / 0.028, 0, 1);
      const coastSmooth = coastBlend * coastBlend * (3 - 2 * coastBlend);

      const depthT = clamp((seaLevel - elev) / 0.24, 0, 1);
      const oceanR = lerp(24, 6, depthT);
      const oceanG = lerp(112, 28, depthT);
      const oceanB = lerp(168, 92, depthT);
      const oceanBump = 92 + (1 - depthT) * 14;
      const oceanRough = lerp(52, 68, depthT);

      const landT = clamp((elev - seaLevel) / 0.30, 0, 1);
      const ridge = landT * 0.62 + mountain * 0.38;
      const arid = clamp((moisture - 0.44) * 2.3 * (1 - Math.abs(lat - 0.26) * 2.1), 0, 1);
      let lr = lerp(38, 172, arid);
      let lg = lerp(96, 146, arid);
      let lb = lerp(46, 98, arid);
      if (landT < 0.07) {
        const beach = landT / 0.07;
        lr = lerp(152, lr, beach);
        lg = lerp(148, lg, beach);
        lb = lerp(108, lb, beach);
      }
      if (ridge > 0.56) {
        const mt = clamp((ridge - 0.56) / 0.26, 0, 1);
        lr = lerp(lr, 128, mt);
        lg = lerp(lg, 118, mt);
        lb = lerp(lb, 108, mt);
      }
      if (ridge > 0.78) {
        const st = clamp((ridge - 0.78) / 0.14, 0, 1);
        lr = lerp(lr, 232, st);
        lg = lerp(lg, 238, st);
        lb = lerp(lb, 244, st);
      }
      const landBump = clamp(122 + ridge * 130, 122, 255);
      const landRough = lerp(208, 242, ridge);

      r = lerp(oceanR, lr, coastSmooth);
      g = lerp(oceanG, lg, coastSmooth);
      b = lerp(oceanB, lb, coastSmooth);
      bump = Math.round(lerp(oceanBump, landBump, coastSmooth));
      rough = Math.round(lerp(oceanRough, landRough, coastSmooth));

      // Coastal city lights on low/mid latitude lands
      if (coastSmooth > 0.65 && lat < 0.66 && landT < 0.28) {
        const cityNoise = valueNoise2D(9923, theta * 48, phi * 48);
        const cluster = sphereFbm(5503, theta, phi, 9.0, 2);
        if (cityNoise > 0.72 && cluster > 0.54) {
          const glow = Math.pow((cityNoise - 0.72) / 0.28, 1.4);
          nightR = Math.round(glow * 255);
          nightG = Math.round(glow * 195);
          nightB = Math.round(glow * 112);
        }
      }

      if (polarFactor > 0) {
        r = lerp(r, 232, polarFactor);
        g = lerp(g, 240, polarFactor);
        b = lerp(b, 248, polarFactor);
        rough = Math.round(lerp(rough, 218, polarFactor));
        nightR = Math.round(nightR * (1 - polarFactor));
        nightG = Math.round(nightG * (1 - polarFactor));
        nightB = Math.round(nightB * (1 - polarFactor));
      }

      // Richer swirling synoptic cloud bands & cyclones
      const swirl = (sphereFbm(4211, theta, phi, 2.1, 3) - 0.5) * 1.45;
      const bandBias = Math.sin(phi * 5.0) * 0.04;
      const cloudRaw = sphereFbm(4409, theta + swirl, phi + Math.sin(theta * 2.5) * 0.1 + bandBias, 3.3, 5);
      const cloudAlpha = clamp((cloudRaw - 0.43) * 2.85, 0, 1);

      const idx = (y * width + x) * 4;
      imgM.data[idx] = Math.round(clamp(r, 0, 255));
      imgM.data[idx + 1] = Math.round(clamp(g, 0, 255));
      imgM.data[idx + 2] = Math.round(clamp(b, 0, 255));
      imgM.data[idx + 3] = 255;

      imgB.data[idx] = bump;
      imgB.data[idx + 1] = bump;
      imgB.data[idx + 2] = bump;
      imgB.data[idx + 3] = 255;

      imgR.data[idx] = rough;
      imgR.data[idx + 1] = rough;
      imgR.data[idx + 2] = rough;
      imgR.data[idx + 3] = 255;

      imgC.data[idx] = 246;
      imgC.data[idx + 1] = 249;
      imgC.data[idx + 2] = 255;
      imgC.data[idx + 3] = Math.round(cloudAlpha * 218);

      imgN.data[idx] = nightR;
      imgN.data[idx + 1] = nightG;
      imgN.data[idx + 2] = nightB;
      imgN.data[idx + 3] = 255;
    }
  }

  ctxM.putImageData(imgM, 0, 0);
  ctxB.putImageData(imgB, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  ctxC.putImageData(imgC, 0, 0);
  ctxN.putImageData(imgN, 0, 0);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, wrapT: THREE.ClampToEdgeWrapping }),
    bumpMap: registerTexture(THREE, cBump, disposables, { wrapT: THREE.ClampToEdgeWrapping }),
    roughnessMap: registerTexture(THREE, cRough, disposables, { wrapT: THREE.ClampToEdgeWrapping }),
    cloudMap: registerTexture(THREE, cCloud, disposables, { srgb: true, wrapT: THREE.ClampToEdgeWrapping }),
    nightMap: registerTexture(THREE, cNight, disposables, { srgb: true, wrapT: THREE.ClampToEdgeWrapping })
  };
}

/**
 * Equirectangular procedural Moon: basaltic maria, pale highlands, multi-scale craters.
 */
export function createMoonTextures(THREE, disposables) {
  const width = 512;
  const height = 256;
  const cMap = makeCanvas(width, height);
  const cBump = makeCanvas(width, height);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const imgM = ctxM.createImageData(width, height);
  const imgB = ctxB.createImageData(width, height);

  // Pre-seed impact craters on unit sphere directions for seam-free craters.
  const rng = createRng(7717);
  const craters = [];
  for (let i = 0; i < 110; i += 1) {
    const z = rng.range(-1, 1);
    const a = rng.range(0, Math.PI * 2);
    const rPlanar = Math.sqrt(Math.max(0, 1 - z * z));
    craters.push({
      x: rPlanar * Math.cos(a),
      y: z,
      z: rPlanar * Math.sin(a),
      radius: i < 18 ? rng.range(0.14, 0.28) : rng.range(0.035, 0.11),
      depth: rng.range(0.25, 0.65)
    });
  }

  for (let y = 0; y < height; y += 1) {
    const phi = ((y + 0.5) / height) * Math.PI;
    const sinPhi = Math.sin(phi);
    const sy = Math.cos(phi);
    for (let x = 0; x < width; x += 1) {
      const theta = (x / width) * Math.PI * 2;
      const sx = sinPhi * Math.cos(theta);
      const sz = sinPhi * Math.sin(theta);

      const maria = sphereFbm(6007, theta, phi, 1.9, 4);
      const regolith = sphereFbm(6113, theta, phi, 8.5, 3);
      let h = maria * 0.58 + regolith * 0.42;
      let ejecta = 0;

      for (let i = 0; i < craters.length; i += 1) {
        const c = craters[i];
        const dot = sx * c.x + sy * c.y + sz * c.z;
        if (dot < 0.85) continue;
        const dist = Math.acos(clamp(dot, -1, 1));
        if (dist < c.radius * 1.45) {
          const t = dist / c.radius;
          if (t < 0.82) {
            // Smooth parabolic crater bowl
            h -= (1 - (t / 0.82) * (t / 0.82)) * c.depth * 0.36;
          } else if (t < 1.12) {
            // Raised impact rim
            const rim = Math.sin(((t - 0.82) / 0.3) * Math.PI);
            h += rim * c.depth * 0.18;
            ejecta += rim * 0.16;
          } else {
            const ray = (1 - (t - 1.12) / 0.33);
            ejecta += ray * 0.06;
          }
        }
      }

      const shade = clamp(lerp(82, 212, h) + ejecta * 48, 38, 240);
      const bump = Math.round(clamp(h * 255, 0, 255));
      const idx = (y * width + x) * 4;
      imgM.data[idx] = Math.round(shade);
      imgM.data[idx + 1] = Math.round(shade * 0.99);
      imgM.data[idx + 2] = Math.round(shade * 0.96);
      imgM.data[idx + 3] = 255;
      imgB.data[idx] = bump;
      imgB.data[idx + 1] = bump;
      imgB.data[idx + 2] = bump;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxM.putImageData(imgM, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  return {
    map: registerTexture(THREE, cMap, disposables, { srgb: true, wrapT: THREE.ClampToEdgeWrapping }),
    bumpMap: registerTexture(THREE, cBump, disposables, { wrapT: THREE.ClampToEdgeWrapping })
  };
}

/**
 * Metallic aerospace panel textures and photovoltaic solar array grid for orbital-station-alpha.
 */
export function createStationMetalTextures(THREE, disposables) {
  const size = 256;
  const cHull = makeCanvas(size, size);
  const cBump = makeCanvas(size, size);
  const cSolar = makeCanvas(size, size);
  const cSolarBump = makeCanvas(size, size);

  const ctxH = cHull.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const ctxS = cSolar.getContext("2d");
  const ctxSB = cSolarBump.getContext("2d");

  ctxH.fillStyle = "#cfd6de";
  ctxH.fillRect(0, 0, size, size);
  ctxB.fillStyle = "#989898";
  ctxB.fillRect(0, 0, size, size);

  const rng = createRng(8231);
  // Subtle aerospace panel variation
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const shade = Math.round(rng.range(188, 226));
      ctxH.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
      ctxH.fillRect(col * 64 + 2, row * 64 + 2, 60, 60);
      const bShade = Math.round(rng.range(135, 185));
      ctxB.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      ctxB.fillRect(col * 64 + 2, row * 64 + 2, 60, 60);
    }
  }
  ctxH.strokeStyle = "#5c6876";
  ctxH.lineWidth = 2;
  ctxB.strokeStyle = "#303030";
  ctxB.lineWidth = 2;
  for (let i = 0; i <= 4; i += 1) {
    const p = i * 64;
    ctxH.beginPath();
    ctxH.moveTo(p, 0); ctxH.lineTo(p, size);
    ctxH.moveTo(0, p); ctxH.lineTo(size, p);
    ctxH.stroke();
    ctxB.beginPath();
    ctxB.moveTo(p, 0); ctxB.lineTo(p, size);
    ctxB.moveTo(0, p); ctxB.lineTo(size, p);
    ctxB.stroke();
  }

  // Deep silicon photovoltaic solar array
  ctxS.fillStyle = "#0b1e48";
  ctxS.fillRect(0, 0, size, size);
  ctxSB.fillStyle = "#c8c8c8";
  ctxSB.fillRect(0, 0, size, size);
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const blue = Math.round(rng.range(86, 128));
      const grad = ctxS.createLinearGradient(col * 64, row * 32, col * 64 + 64, row * 32 + 32);
      grad.addColorStop(0, `rgb(18, 44, ${blue})`);
      grad.addColorStop(1, `rgb(10, 26, ${blue - 22})`);
      ctxS.fillStyle = grad;
      ctxS.fillRect(col * 64 + 2, row * 32 + 2, 60, 28);
      ctxSB.strokeStyle = "#404040";
      ctxSB.lineWidth = 2;
      ctxSB.strokeRect(col * 64 + 1, row * 32 + 1, 62, 30);
    }
  }
  ctxS.strokeStyle = "#9ab2d4";
  ctxS.lineWidth = 1;
  for (let y = 16; y < size; y += 32) {
    ctxS.beginPath();
    ctxS.moveTo(0, y);
    ctxS.lineTo(size, y);
    ctxS.stroke();
  }

  return {
    hullMap: registerTexture(THREE, cHull, disposables, { srgb: true, repeat: [2, 2] }),
    hullBump: registerTexture(THREE, cBump, disposables, { repeat: [2, 2] }),
    solarMap: registerTexture(THREE, cSolar, disposables, { srgb: true, repeat: [2, 1] }),
    solarBump: registerTexture(THREE, cSolarBump, disposables, { repeat: [2, 1] })
  };
}

/**
 * Soft circular radial glow sprite for bubbles, marine snow, and sun corona.
 */
export function createSoftParticleTexture(THREE, disposables) {
  const size = 64;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.28, "rgba(220, 244, 255, 0.72)");
  grad.addColorStop(0.65, "rgba(160, 214, 255, 0.18)");
  grad.addColorStop(1, "rgba(120, 180, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}
