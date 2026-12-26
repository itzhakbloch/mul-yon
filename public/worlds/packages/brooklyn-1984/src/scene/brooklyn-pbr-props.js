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

// Vivid iris tones for a varied cast: warm brown, hazel, green, blue, dark amber.
export const FACE_IRIS_PALETTES = Object.freeze([
  Object.freeze([126, 78, 40]),
  Object.freeze([142, 110, 48]),
  Object.freeze([64, 112, 70]),
  Object.freeze([66, 104, 152]),
  Object.freeze([104, 62, 28])
]);

/**
 * Matte stylized NPC face overlay. The canvas is white so the head material's
 * skin color supplies the base tone; soft brows, dark eyes, nose hint, and a
 * muted mouth sit around u=0.75, which is the sphere's -Z (forward) direction.
 * `options.iris` picks one of FACE_IRIS_PALETTES and `options.expression`
 * (-1..1) varies the brow tilt and mouth curve.
 */
export function createPersonFaceTexture(THREE, disposables, options = {}) {
  if (!hasCanvasSupport()) return null;
  const size = options.size || 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d");
  // Draw in fixed 512-unit logical space so every detail scales with the canvas.
  ctx.scale(size / 512, size / 512);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 512, 512);

  const irisRgb = Array.isArray(options.iris) && options.iris.length >= 3
    ? options.iris
    : FACE_IRIS_PALETTES[0];
  const expression = clamp(Number.isFinite(options.expression) ? options.expression : 0.35, -1, 1);
  const cx = 512 * 0.75;
  const cy = 512 * 0.52;

  // Soft warm cheek blush.
  for (const side of [-1, 1]) {
    const chx = cx + side * 34;
    const cheek = ctx.createRadialGradient(chx, cy + 20, 4, chx, cy + 20, 34);
    cheek.addColorStop(0, "rgba(196,102,78,0.22)");
    cheek.addColorStop(1, "rgba(196,102,78,0)");
    ctx.fillStyle = cheek;
    ctx.fillRect(chx - 36, cy - 16, 72, 72);
  }

  // Expressive arched eyebrows; expression tilts the inner ends.
  for (const side of [-1, 1]) {
    const bx = cx + side * 26;
    ctx.fillStyle = "rgba(44,28,20,0.88)";
    ctx.beginPath();
    ctx.ellipse(bx, cy - 26, 19, 4.8, side * (-0.14 - expression * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }

  // Expressive almond eyes: off-white sclera, vivid colored iris, pupil, catchlight.
  const [ir, ig, ib] = irisRgb;
  const irisRim = `rgb(${Math.round(ir * 0.62)},${Math.round(ig * 0.62)},${Math.round(ib * 0.62)})`;
  const irisMain = `rgb(${ir},${ig},${ib})`;
  const irisGlow = `rgb(${Math.round(ir + (255 - ir) * 0.42)},${Math.round(ig + (255 - ig) * 0.38)},${Math.round(ib + (255 - ib) * 0.3)})`;
  for (const side of [-1, 1]) {
    const ex = cx + side * 26;
    const ey = cy - 8;
    // Upper lash rim
    ctx.fillStyle = "rgba(28,18,14,0.9)";
    ctx.beginPath();
    ctx.ellipse(ex, ey - 1.5, 13.5, 8.2, side * -0.06, 0, Math.PI * 2);
    ctx.fill();
    // Sclera
    ctx.fillStyle = "#f4efe8";
    ctx.beginPath();
    ctx.ellipse(ex, ey, 11.8, 6.8, side * -0.05, 0, Math.PI * 2);
    ctx.fill();
    // Iris: dark limbal rim, saturated body, lower-inner light reflection.
    ctx.fillStyle = irisRim;
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.6, 6.2, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = irisMain;
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.6, 5.3, 5.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = irisGlow;
    ctx.beginPath();
    ctx.ellipse(ex - side * 0.8, ey + 2.6, 3.1, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Pupil
    ctx.fillStyle = "#16110e";
    ctx.beginPath();
    ctx.ellipse(ex, ey + 0.8, 2.9, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
    // Crisp catchlight dot
    ctx.fillStyle = "rgba(255,252,244,0.95)";
    ctx.beginPath();
    ctx.ellipse(ex + 2.2, ey - 2.0, 1.8, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle sculpted nose bridge & tip shadow.
  const nose = ctx.createLinearGradient(cx, cy - 6, cx, cy + 28);
  nose.addColorStop(0, "rgba(118,68,46,0.08)");
  nose.addColorStop(0.68, "rgba(118,68,46,0.28)");
  nose.addColorStop(1, "rgba(118,68,46,0)");
  ctx.fillStyle = nose;
  ctx.fillRect(cx - 6, cy - 4, 12, 30);
  ctx.fillStyle = "rgba(96,48,34,0.42)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 24, 10, 3.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm readable mouth: expression curves the lip line from frown to smile.
  ctx.fillStyle = "rgba(150,68,58,0.86)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 44, 19, 5.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(74,30,26,0.78)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  // Bottom half of an ellipse smiles; the top half frowns.
  ctx.ellipse(
    cx,
    cy + 42.5,
    16,
    2.4 + Math.abs(expression) * 2.6,
    0,
    expression >= 0 ? 0 : Math.PI,
    expression >= 0 ? Math.PI : Math.PI * 2
  );
  ctx.stroke();
  ctx.fillStyle = "rgba(255,232,216,0.42)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 48.2, 12, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Chin shading.
  const chin = ctx.createRadialGradient(cx, cy + 62, 4, cx, cy + 62, 32);
  chin.addColorStop(0, "rgba(116,66,46,0.16)");
  chin.addColorStop(1, "rgba(116,66,46,0)");
  ctx.fillStyle = chin;
  ctx.fillRect(cx - 34, cy + 32, 68, 56);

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
