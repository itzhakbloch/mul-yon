// Prop PBR maps: foliage, bark, contact shadow, person face, edge shadow.
// Split out of brooklyn-pbr.js. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import {
  clamp, emptyTriplet, grain, hasCanvasSupport, hash2D, lerp, makeCanvas, registerTexture
} from "./brooklyn-pbr-common.js";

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
