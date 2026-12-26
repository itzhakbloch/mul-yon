// Layered procedural space textures: PBR Earth/Moon detail passes, banded gas
// giant, multi-band ring strips, multi-hue nebula glow, and a comet streak.
// Canvas-only, relative-path safe, and every texture is registered for disposal.

import { createRng, fbm2D, valueNoise2D } from "../../../../src/biomes/rng.js";
import {
  createEarthTextures,
  createMoonTextures,
  createSoftParticleTexture,
  createStationMetalTextures
} from "../../../../src/core/engine/procedural-pbr.js";
import { SPACE_LAYOUT, clamp } from "./space-config.js";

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
  if (options.repeat) tex.repeat.set(options.repeat[0], options.repeat[1]);
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = options.anisotropy ?? 4;
  tex.needsUpdate = true;
  disposables.push(tex);
  return tex;
}

/** Paints layered storm swirls, warm city clusters, and lunar ray craters onto existing maps. */
function layerPlanetDetail(earthTex, moonTex) {
  const cloudCanvas = earthTex?.cloudMap?.image;
  const cloudCtx = cloudCanvas?.getContext?.("2d");
  if (cloudCtx && typeof cloudCtx.beginPath === "function") {
    const rng = createRng(9127);
    const w = cloudCanvas.width || 1024;
    const h = cloudCanvas.height || 512;
    cloudCtx.save();
    for (let i = 0; i < 28; i += 1) {
      const cx = rng.range(0, w);
      const cy = rng.range(0, h);
      const radius = rng.range(10, 42);
      const start = rng.range(0, Math.PI * 2);
      cloudCtx.globalAlpha = rng.range(0.14, 0.36);
      cloudCtx.strokeStyle = i % 3 === 0 ? "#ffe9cf" : "#ffffff";
      cloudCtx.lineWidth = rng.range(1.6, 5.4);
      cloudCtx.beginPath();
      cloudCtx.arc(cx, cy, radius, start, start + rng.range(0.9, 2.2));
      cloudCtx.stroke();
    }
    cloudCtx.restore();
  }

  const nightCanvas = earthTex?.nightMap?.image;
  const nightCtx = nightCanvas?.getContext?.("2d");
  if (nightCtx && typeof nightCtx.beginPath === "function") {
    const rng = createRng(9341);
    const w = nightCanvas.width || 1024;
    const h = nightCanvas.height || 512;
    nightCtx.save();
    for (let i = 0; i < 46; i += 1) {
      const cx = rng.range(w * 0.08, w * 0.92);
      const cy = rng.range(h * 0.24, h * 0.72);
      nightCtx.globalAlpha = rng.range(0.35, 0.85);
      nightCtx.fillStyle = i % 4 === 0 ? "#cfe4ff" : "#ffd794";
      nightCtx.beginPath();
      nightCtx.arc(cx, cy, rng.range(1, 2.8), 0, Math.PI * 2);
      nightCtx.fill();
    }
    nightCtx.restore();
  }

  const moonCanvas = moonTex?.map?.image;
  const moonCtx = moonCanvas?.getContext?.("2d");
  const bumpCanvas = moonTex?.bumpMap?.image;
  const bumpCtx = bumpCanvas?.getContext?.("2d");
  if (moonCtx && bumpCtx && typeof moonCtx.beginPath === "function") {
    const rng = createRng(9457);
    const w = moonCanvas.width || 512;
    const h = moonCanvas.height || 256;
    moonCtx.save();
    bumpCtx.save();
    for (let i = 0; i < 18; i += 1) {
      const cx = rng.range(0, w);
      const cy = rng.range(0, h);
      const radius = rng.range(3, 9);
      moonCtx.globalAlpha = rng.range(0.22, 0.48);
      moonCtx.fillStyle = "#7d7b76";
      moonCtx.beginPath();
      moonCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      moonCtx.fill();
      moonCtx.strokeStyle = "#f0eee7";
      moonCtx.lineWidth = 1.4;
      moonCtx.beginPath();
      moonCtx.arc(cx, cy, radius * 1.08, 0, Math.PI * 2);
      moonCtx.stroke();
      const rayCount = 4;
      for (let r = 0; r < rayCount; r += 1) {
        const a = (r / rayCount) * Math.PI * 2 + rng.range(-0.3, 0.3);
        const len = radius * rng.range(2.2, 4.6);
        moonCtx.globalAlpha = rng.range(0.1, 0.22);
        moonCtx.strokeStyle = "#ffffff";
        moonCtx.beginPath();
        moonCtx.moveTo(cx, cy);
        moonCtx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        moonCtx.stroke();
      }
      bumpCtx.globalAlpha = 0.4;
      bumpCtx.fillStyle = "#3c3c3c";
      bumpCtx.beginPath();
      bumpCtx.arc(cx, cy, radius, 0, Math.PI * 2);
      bumpCtx.fill();
    }
    bumpCtx.restore();
    moonCtx.restore();
  }
  return { cloudSwirls: 28, cityClusters: 46, lunarRays: 18 };
}

function createGasGiantTextures(THREE, disposables) {
  const width = 512;
  const height = 256;
  const cMap = makeCanvas(width, height);
  const cBump = makeCanvas(width, height);
  const ctxM = cMap.getContext("2d");
  const ctxB = cBump.getContext("2d");
  const imgM = ctxM.createImageData(width, height);
  const imgB = ctxB.createImageData(width, height);

  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    const lat = (v - 0.5) * 2;
    for (let x = 0; x < width; x += 1) {
      const theta = (x / width) * Math.PI * 2;
      const wx = Math.cos(theta);
      const wz = Math.sin(theta);
      const warp = fbm2D(7133, wx * 1.8 + 4, wz * 1.8 + lat * 2.4, { octaves: 4 }) - 0.5;
      const fine = fbm2D(7411, wx * 3.6 + lat * 1.7, wz * 3.6 - lat * 1.1, { octaves: 3 }) - 0.5;
      const flow = lat * 15 + warp * 4.4 + Math.sin(theta * 2 + lat * 4.2) * 0.6;
      const bandMix = 0.5 + 0.5 * Math.sin(flow);
      const streak = valueNoise2D(7993, theta * 9 + warp * 2, lat * 42);
      const turbulence = clamp(0.5 + fine * 1.1, 0, 1);
      const stormDist = Math.hypot((x / width - 0.67) * 2.2, (lat + 0.3) * 1.9);
      const storm = clamp(1 - stormDist / 0.4, 0, 1);
      const stormCore = storm * storm * (3 - 2 * storm);
      const polar = clamp((Math.abs(lat) - 0.62) / 0.38, 0, 1);

      let r = lerp(240, 200, bandMix);
      let g = lerp(220, 141, bandMix);
      let b = lerp(184, 78, bandMix);
      r = lerp(r, 154, clamp(-fine * 1.8, 0, 1) * 0.35);
      g = lerp(g, 91, clamp(-fine * 1.8, 0, 1) * 0.35);
      b = lerp(b, 52, clamp(-fine * 1.8, 0, 1) * 0.35);
      r = lerp(r, 255, streak * 0.16 * turbulence);
      g = lerp(g, 244, streak * 0.16 * turbulence);
      b = lerp(b, 218, streak * 0.16 * turbulence);
      r = lerp(r, 216, stormCore * 0.82);
      g = lerp(g, 106, stormCore * 0.82);
      b = lerp(b, 74, stormCore * 0.82);
      r = lerp(r, 132, polar * 0.34);
      g = lerp(g, 148, polar * 0.34);
      b = lerp(b, 166, polar * 0.34);

      const idx = (y * width + x) * 4;
      imgM.data[idx] = Math.round(clamp(r, 0, 255));
      imgM.data[idx + 1] = Math.round(clamp(g, 0, 255));
      imgM.data[idx + 2] = Math.round(clamp(b, 0, 255));
      imgM.data[idx + 3] = 255;
      const bump = Math.round(clamp(110 + bandMix * 78 + fine * 42 + stormCore * 22, 30, 245));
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

function createRingBandTexture(THREE, disposables, band) {
  const width = 256;
  const height = 8;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(width, height);
  const palette = band.palette === "ice"
    ? [212, 232, 255]
    : band.palette === "amber"
      ? [244, 220, 174]
      : [184, 166, 144];

  for (let x = 0; x < width; x += 1) {
    const u = x / (width - 1);
    const edgeFade = Math.min(1, u / 0.05) * Math.min(1, (1 - u) / 0.05);
    const ringlets = fbm2D(band.seed, u * 17.5, 2.3, { octaves: 4 });
    const micro = 0.72 + 0.28 * Math.sin(u * 118 + band.seed * 0.01);
    const gapA = Math.abs(u - 0.33) < 0.032 ? 0.08 : 1;
    const gapB = Math.abs(u - 0.67) < 0.02 ? 0.12 : 1;
    const density = clamp((0.28 + ringlets * 0.96) * micro * edgeFade * gapA * gapB, 0, 1);
    const bright = clamp(0.72 + ringlets * 0.45, 0.55, 1.15);
    const r = Math.round(clamp(palette[0] * bright, 0, 255));
    const g = Math.round(clamp(palette[1] * bright, 0, 255));
    const b = Math.round(clamp(palette[2] * bright, 0, 255));
    const alpha = Math.round(clamp(density * 0.94, 0, 1) * 255);
    for (let y = 0; y < height; y += 1) {
      const idx = (y * width + x) * 4;
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

function createNebulaGlowTexture(THREE, disposables) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  ctx.globalCompositeOperation = "lighter";
  const blobs = [
    [128, 124, 112, 0.78],
    [86, 148, 82, 0.42],
    [178, 108, 74, 0.4],
    [140, 76, 68, 0.3]
  ];
  for (const [cx, cy, radius, alpha] of blobs) {
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    gradient.addColorStop(0.42, `rgba(230, 238, 255, ${alpha * 0.42})`);
    gradient.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

function createCometTailTexture(THREE, disposables) {
  const width = 128;
  const height = 32;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, width, 0);
  gradient.addColorStop(0, "rgba(255, 255, 255, 0.95)");
  gradient.addColorStop(0.16, "rgba(196, 240, 255, 0.78)");
  gradient.addColorStop(0.55, "rgba(120, 196, 255, 0.28)");
  gradient.addColorStop(1, "rgba(80, 150, 255, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  return registerTexture(THREE, canvas, disposables, {
    srgb: true,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping
  });
}

export function createSpaceTextures(THREE, disposables, options = {}) {
  const station = createStationMetalTextures(THREE, disposables);
  const earth = createEarthTextures(THREE, disposables);
  const moon = createMoonTextures(THREE, disposables);
  const corona = createSoftParticleTexture(THREE, disposables);
  const layered = layerPlanetDetail(earth, moon);
  const gasGiant = createGasGiantTextures(THREE, disposables);
  const ringBands = (options.ringBands ?? SPACE_LAYOUT.gasGiant.ringBands)
    .map(band => createRingBandTexture(THREE, disposables, band));
  const nebula = createNebulaGlowTexture(THREE, disposables);
  const cometTail = createCometTailTexture(THREE, disposables);
  return { station, earth, moon, corona, gasGiant, ringBands, nebula, cometTail, layered };
}
