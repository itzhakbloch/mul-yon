// Facade PBR maps: storefront windows, awnings, signboards, skyline facades.
// Split out of brooklyn-pbr.js. Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew.

import {
  clamp, emptyTriplet, grain, hasCanvasSupport, hash2D, lerp, makeCanvas, registerTexture
} from "./brooklyn-pbr-common.js";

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

export function computeSignboardCanvasSize(
  meshWidth,
  meshHeight,
  { targetHeight = 128, maxWidth = 1536, minHeight = 64 } = {}
) {
  const w = Number.isFinite(meshWidth) && meshWidth > 0 ? meshWidth : 4;
  const h = Number.isFinite(meshHeight) && meshHeight > 0 ? meshHeight : 1;
  const aspect = w / h;
  let canvasHeight = Math.max(minHeight, Math.round(targetHeight));
  let canvasWidth = Math.max(64, Math.round(canvasHeight * aspect));
  if (canvasWidth > maxWidth) {
    canvasWidth = maxWidth;
    canvasHeight = Math.max(minHeight, Math.round(canvasWidth / aspect));
  }
  return { width: canvasWidth, height: canvasHeight };
}

export function createSignboardTexture(
  THREE,
  disposables,
  {
    text = "MUL-YON",
    subtext = "",
    bgRgb = [47, 77, 74],
    trimRgb = [212, 184, 134],
    width = 512,
    height = 128,
    meshWidth = null,
    meshHeight = null,
    targetHeight = 128,
    maxWidth = 1536,
    minHeight = 64
  } = {}
) {
  if (!hasCanvasSupport()) return null;
  const resolved = (
    Number.isFinite(meshWidth) && meshWidth > 0 &&
    Number.isFinite(meshHeight) && meshHeight > 0
  )
    ? computeSignboardCanvasSize(meshWidth, meshHeight, { targetHeight, maxWidth, minHeight })
    : { width, height };
  const canvasW = resolved.width;
  const canvasH = resolved.height;
  const canvas = makeCanvas(canvasW, canvasH);
  const ctx = canvas.getContext("2d");
  const [br, bg, bb] = bgRgb;
  const [tr, tg, tb] = trimRgb;
  const scale = canvasH / 128;

  // Panel gradient (slightly lighter top edge).
  const panel = ctx.createLinearGradient(0, 0, 0, canvasH);
  panel.addColorStop(0, `rgb(${clamp(br + 18, 0, 255)},${clamp(bg + 18, 0, 255)},${clamp(bb + 18, 0, 255)})`);
  panel.addColorStop(0.5, `rgb(${br},${bg},${bb})`);
  panel.addColorStop(1, `rgb(${clamp(br - 16, 0, 255)},${clamp(bg - 16, 0, 255)},${clamp(bb - 16, 0, 255)})`);
  ctx.fillStyle = panel;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Molded frame: dark outer shadow, trim bevel, light inner highlight.
  const m = Math.max(5, Math.round(9 * scale));
  ctx.fillStyle = "rgba(20,18,16,0.55)";
  ctx.fillRect(0, 0, canvasW, m);
  ctx.fillRect(0, canvasH - m, canvasW, m);
  ctx.fillRect(0, 0, m, canvasH);
  ctx.fillRect(canvasW - m, 0, m, canvasH);
  ctx.strokeStyle = `rgb(${tr},${tg},${tb})`;
  ctx.lineWidth = Math.max(3, Math.round(4.5 * scale));
  ctx.strokeRect(m, m, canvasW - m * 2, canvasH - m * 2);
  ctx.strokeStyle = "rgba(255,250,236,0.28)";
  ctx.lineWidth = Math.max(1, Math.round(2 * scale));
  ctx.strokeRect(m * 1.6, m * 1.6, canvasW - m * 3.2, canvasH - m * 3.2);

  // Faint grain scaled proportionally to panel area.
  const grainCount = Math.max(200, Math.round(500 * ((canvasW * canvasH) / (512 * 128))));
  grain(ctx, canvasW, canvasH, grainCount, 7111, 0.05);

  const cleanText = String(text || "").slice(0, 36);
  const maxW = canvasW - m * 4.4;
  let fontSize = Math.round((subtext ? 46 : 58) * scale);
  const minFontSize = Math.max(14, Math.round(24 * scale));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
  if (typeof ctx.measureText === "function") {
    while (fontSize > minFontSize) {
      const measured = ctx.measureText(cleanText)?.width;
      if (!Number.isFinite(measured) || measured <= maxW) break;
      fontSize -= 2;
      ctx.font = `700 ${fontSize}px Georgia, "Times New Roman", serif`;
    }
  }
  const textY = subtext ? canvasH * 0.41 : canvasH * 0.52;

  ctx.fillStyle = "rgba(16,12,10,0.55)";
  ctx.fillText(cleanText, canvasW * 0.5 + 2 * scale, textY + 2 * scale, maxW);
  ctx.fillStyle = "#f4ebd5";
  ctx.fillText(cleanText, canvasW * 0.5, textY, maxW);

  if (subtext) {
    const cleanSub = String(subtext).slice(0, 42);
    let subSize = Math.max(11, Math.round(20 * scale));
    const minSubSize = Math.max(9, Math.round(12 * scale));
    ctx.fillStyle = `rgb(${tr},${tg},${tb})`;
    ctx.font = `600 ${subSize}px "Segoe UI", system-ui, sans-serif`;
    if (typeof ctx.measureText === "function") {
      while (subSize > minSubSize) {
        const measured = ctx.measureText(cleanSub)?.width;
        if (!Number.isFinite(measured) || measured <= maxW) break;
        subSize -= 1;
        ctx.font = `600 ${subSize}px "Segoe UI", system-ui, sans-serif`;
      }
    }
    ctx.fillText(cleanSub, canvasW * 0.5, canvasH * 0.76, maxW);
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

export function createSkylineFacadeTextures(THREE, disposables, options = {}) {
  if (!hasCanvasSupport()) return emptyTriplet();
  const width = Number.isFinite(options.width) && options.width > 0 ? Math.round(options.width) : 512;
  const height = Number.isFinite(options.height) && options.height > 0 ? Math.round(options.height) : 256;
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

