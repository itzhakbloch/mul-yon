// Procedural Canvas 2D preview renderer for hub game cards.
// Pure module: no DOM access at import time; canvas mounting is explicit.

import { listGames } from "../hub/games-index.js";
import { listClassic3dGames } from "../hub/games-classic-3d-index.js";

// ---- Static metadata ----

const GAME_HOOKS = Object.freeze({
  "grid-viper": "Slither fast, outgrow the grid.",
  "neon-alley": "Outrun bots through neon corridors.",
  "court-rally": "Fast-paced neon paddle duels.",
  "signal-bastion": "Defend the orbital relay core.",
  "harbor-tiles": "Route glowing harbor signal tiles.",
  "neon-brick-breaker-3d": "Smash glowing 3D brick walls.",
  "sky-hopper-3d": "Leap across floating sky platforms.",
  "stack-spire-3d": "Time each drop, tower higher.",
  "orbit-blaster-3d": "Pilot, aim, clear asteroid waves.",
  "pinball-pop-3d": "Flip, bounce, rack up combos.",
  "simon-totem-3d": "Match glowing rhythm pad sequences.",
  "night-run-3d": "Drift and boost at midnight."
});

const GAME_GENRE_CHIPS = Object.freeze({
  "grid-viper": "Action",
  "neon-alley": "Action",
  "court-rally": "Action",
  "signal-bastion": "Action",
  "harbor-tiles": "Puzzle",
  "neon-brick-breaker-3d": "Action",
  "sky-hopper-3d": "Action",
  "stack-spire-3d": "Puzzle",
  "orbit-blaster-3d": "Action",
  "pinball-pop-3d": "Action",
  "simon-totem-3d": "Puzzle",
  "night-run-3d": "Racing"
});

const GAME_GENRE_LABELS = Object.freeze({
  "grid-viper": "GRID SNAKE",
  "neon-alley": "MAZE RUN",
  "court-rally": "RALLY",
  "signal-bastion": "DEFENSE",
  "harbor-tiles": "PUZZLE",
  "neon-brick-breaker-3d": "BREAKOUT",
  "sky-hopper-3d": "PLATFORMER",
  "stack-spire-3d": "BUILDER",
  "orbit-blaster-3d": "COMBAT",
  "pinball-pop-3d": "PINBALL",
  "simon-totem-3d": "PATTERN",
  "night-run-3d": "RACER"
});

const TWO_D_PALETTES = Object.freeze({
  "grid-viper": ["#0b1020", "#67ff8f", "#ffe66d", "#ff6b6b", "#4dd3ff"],
  "neon-alley": ["#0a0f1e", "#7df9ff", "#ff5fa2", "#ffe066", "#8aff80"],
  "court-rally": ["#101a2e", "#f4bd86", "#7ae7ff", "#ff7ad9", "#9dffb0"],
  "signal-bastion": ["#0c0a1a", "#4de1ff", "#ff5d8a", "#ffe66d", "#7dff8a"],
  "harbor-tiles": ["#0b1220", "#5ee7ff", "#ffb86b", "#d58cff", "#95ff9f"]
});

const DEFAULT_PALETTE = ["#0b1020", "#38f2ff", "#ff4fd8", "#ffd166", "#7cff6b"];

function collectHubGameCards() {
  const cards = [];
  for (const game of listGames()) {
    cards.push({
      id: game.id,
      title: game.titleEn,
      hook: GAME_HOOKS[game.id] || game.descriptionEn,
      genreLabel: GAME_GENRE_LABELS[game.id] || "ARCADE",
      genreChip: GAME_GENRE_CHIPS[game.id] || null,
      mode: "2D",
      kind: "2d",
      href: game.entryTarget,
      tags: Array.isArray(game.tags) ? game.tags.slice() : [],
      palette: TWO_D_PALETTES[game.id] || DEFAULT_PALETTE,
      isHero: false
    });
  }
  for (const game of listClassic3dGames()) {
    cards.push({
      id: game.id,
      title: game.title,
      hook: GAME_HOOKS[game.id] || "",
      genreLabel: GAME_GENRE_LABELS[game.id] || "3D",
      genreChip: GAME_GENRE_CHIPS[game.id] || null,
      mode: "3D",
      kind: "3d",
      href: game.entry,
      tags: [],
      palette: Array.isArray(game.palette) ? game.palette.slice() : DEFAULT_PALETTE,
      isHero: game.id === "night-run-3d"
    });
  }
  return cards;
}

export function listHubGameCards() {
  return collectHubGameCards();
}

// ---- Filter chips (All, 3D, 2D Arcade, Action, Puzzle, Racing) ----

export const GAME_FILTER_CHIP_IDS = Object.freeze(["All", "3D", "2D Arcade", "Action", "Puzzle", "Racing"]);

export function gameMatchesChip(game, chipId) {
  if (!game || typeof game !== "object") return false;
  if (chipId === "All") return true;
  if (chipId === "3D") return game.kind === "3d";
  if (chipId === "2D Arcade") return game.kind === "2d";
  if (chipId === "Action" || chipId === "Puzzle" || chipId === "Racing") {
    const genre = game.genreChip || GAME_GENRE_CHIPS[game.id] || null;
    return genre === chipId;
  }
  return false;
}

export function filterGamesByChip(games, chipId) {
  if (!Array.isArray(games)) return [];
  return games.filter((g) => gameMatchesChip(g, chipId));
}

export function buildGameFilterChips(games) {
  if (!Array.isArray(games)) games = listHubGameCards();
  return GAME_FILTER_CHIP_IDS.map((id) => ({ id: id, count: filterGamesByChip(games, id).length }));
}

// ---- Procedural draw functions (Canvas 2D only, no per-frame allocation) ----

function frameBackground(ctx, w, h, palette) {
  ctx.fillStyle = palette[0];
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = palette[1];
  ctx.lineWidth = Math.max(1, Math.round(w / 600));
  ctx.beginPath();
  for (let i = 1; i < 4; i += 1) {
    const y = Math.round((h / 4) * i);
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

function drawGridViper(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  ctx.strokeStyle = palette[2];
  ctx.lineWidth = Math.max(2, Math.round(w / 100));
  ctx.beginPath();
  const step = Math.max(14, Math.round(w / 5));
  let x = 6;
  let y = Math.round(h / 2);
  ctx.moveTo(x, y);
  for (let i = 0; i < 4; i += 1) {
    x += step;
    y = (y + Math.round(h / 4)) % h;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = palette[3];
  const bw = Math.max(6, Math.round(w / 20));
  ctx.fillRect(w - bw - 4, y - Math.max(2, Math.round(h / 20)), bw, Math.max(4, Math.round(h / 10)));
}

function drawNeonAlley(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  ctx.strokeStyle = palette[1];
  ctx.lineWidth = Math.max(1, Math.round(w / 300));
  ctx.beginPath();
  for (let i = 1; i < 4; i += 1) {
    const yy = Math.round((h / 4) * i);
    ctx.moveTo(0, yy);
    ctx.lineTo(w, yy);
  }
  ctx.stroke();
  const speed = Math.max(8, Math.round(w / 150));
  const x = ((time * speed) % (w + speed)) - speed / 2;
  ctx.fillStyle = palette[2];
  ctx.fillRect(x, h / 2 - Math.max(2, Math.round(h / 16)), Math.max(8, Math.round(w / 40)), Math.max(4, Math.round(h / 8)));
}

function drawCourtRally(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  ctx.strokeStyle = palette[1];
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 2, h);
  ctx.stroke();
  const period = Math.max(1.2, h / 6);
  const y = ((time % period) / period) * h;
  ctx.fillStyle = palette[2];
  ctx.beginPath();
  ctx.arc(w / 2, y, Math.max(3, Math.round(h / 12)), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette[3];
  ctx.fillRect(w / 2 - Math.max(2, Math.round(w / 16)), y - Math.max(1, Math.round(h / 16)), Math.max(4, Math.round(w / 8)), Math.max(2, Math.round(h / 8)));
}

function drawSignalBastion(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  for (let i = 1; i <= 3; i += 1) {
    ctx.strokeStyle = palette[1];
    ctx.lineWidth = Math.max(1, Math.round(w / 500));
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.round((w * i) / 7), 0, Math.PI * 2);
    ctx.stroke();
  }
  const angle = time * 1.5;
  ctx.fillStyle = palette[2];
  ctx.beginPath();
  ctx.arc(w / 2 + Math.round(Math.cos(angle) * (w * 0.15)), h / 2 + Math.round(Math.sin(angle) * (h * 0.15)), Math.max(2, Math.round(w / 60)), 0, Math.PI * 2);
  ctx.fill();
}

function drawHarborTiles(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  const speed = Math.max(4, Math.round(w / 200));
  for (let i = 0; i < 3; i += 1) {
    const tw = Math.max(8, Math.round(w / 4));
    const th = Math.max(6, Math.round(h / 5));
    const tx = ((time * speed + i * 20) % (w + tw)) - tw / 2;
    ctx.fillStyle = palette[1 + (i % 3)];
    ctx.fillRect(tx, h - th, tw, th);
  }
}

function drawNeonBrickBreaker3d(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  for (let c = 0; c < 3; c += 1) {
    ctx.fillStyle = palette[1 + (c % 3)];
    for (let r = 0; r < 3; r += 1) {
      const bw = Math.max(8, Math.round(w / 6));
      const bh = Math.max(8, Math.round(h / 4));
      ctx.fillRect(c * Math.round(w / 3) + Math.round(w / 12), h - bh * (r + 1), bw, bh);
    }
  }
}

function drawSkyHopper(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  const speed = Math.max(6, Math.round(h / 40));
  const y = ((time * speed) % (h + speed)) - speed / 2;
  ctx.fillStyle = palette[1];
  ctx.fillRect(0, h - Math.max(8, Math.round(h / 8)), w, Math.max(8, Math.round(h / 8)));
  ctx.fillStyle = palette[2];
  ctx.fillRect(w / 2 - Math.max(4, Math.round(w / 10)), y, Math.max(8, Math.round(w / 5)), Math.max(6, Math.round(h / 8)));
}

function drawStackSpire(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  const n = 3;
  for (let i = 0; i < n; i += 1) {
    const bw = Math.max(10, Math.round((w * (n - i)) / (n + 1)));
    const bh = Math.max(10, Math.round((h * (0.4 + 0.2 * (n - i)))));
    ctx.fillStyle = palette[1 + (i % 3)];
    ctx.fillRect((w - bw) / 2, h - bh, bw, bh);
  }
}

function drawOrbitBlaster(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  for (let i = 1; i <= 3; i += 1) {
    ctx.strokeStyle = palette[1];
    ctx.lineWidth = Math.max(1, Math.round(w / 500));
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, Math.round((w * i) / 7), 0, Math.PI * 2);
    ctx.stroke();
  }
  const angle = time * 1.2;
  ctx.fillStyle = palette[2];
  ctx.beginPath();
  ctx.arc(w / 2 + Math.round(Math.cos(angle) * (w * 0.2)), h / 2 + Math.round(Math.sin(angle) * (h * 0.2)), Math.max(2, Math.round(w / 60)), 0, Math.PI * 2);
  ctx.fill();
}

function drawPinballPop(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  const flip = (time * 2) % 1;
  ctx.fillStyle = palette[1];
  ctx.fillRect(w / 2 - Math.max(2, Math.round(w / 40)), h * (1 - flip), Math.max(4, Math.round(w / 20)), Math.max(2, Math.round(h / 4)));
  ctx.fillStyle = palette[2];
  ctx.fillRect(w / 2 + Math.max(2, Math.round(w / 40)), h * (1 - flip), Math.max(4, Math.round(w / 20)), Math.max(2, Math.round(h / 4)));
}

function drawSimonTotem(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  for (let i = 0; i < 4; i += 1) {
    const px = Math.round((w * (i + 0.5)) / 4);
    const pw = Math.max(6, Math.round(w / 8));
    ctx.fillStyle = palette[1 + (i % 3)];
    ctx.fillRect(px - Math.floor(pw / 2), h - Math.max(8, Math.round(h / 6)), pw, Math.max(6, Math.round(h / 6)));
  }
}

function drawNightRun(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  ctx.fillStyle = palette[1];
  ctx.fillRect(0, h - Math.max(6, Math.round(h / 8)), w, Math.max(6, Math.round(h / 8)));
  const speed = Math.max(6, Math.round(w / 120));
  const x = ((time * speed) % (w + speed)) - speed / 2;
  ctx.fillStyle = palette[2];
  ctx.fillRect(x, h - Math.max(10, Math.round(h / 5)), Math.max(10, Math.round(w / 8)), Math.max(6, Math.round(h / 5)));
  ctx.fillStyle = palette[0];
  ctx.fillRect(x + Math.max(2, Math.round(w / 16)), h - Math.max(8, Math.round(h / 5)), Math.max(4, Math.round(w / 16)), Math.max(4, Math.round(h / 5)));
}

function drawFallback(ctx, w, h, palette, time) {
  frameBackground(ctx, w, h, palette);
  ctx.fillStyle = palette[1];
  ctx.fillRect(w / 2 - Math.max(4, Math.round(w / 8)), h / 2 - Math.max(2, Math.round(h / 8)), Math.max(8, Math.round(w / 4)), Math.max(4, Math.round(h / 4)));
}

const DRAWERS = Object.freeze({
  "grid-viper": drawGridViper,
  "neon-alley": drawNeonAlley,
  "court-rally": drawCourtRally,
  "signal-bastion": drawSignalBastion,
  "harbor-tiles": drawHarborTiles,
  "neon-brick-breaker-3d": drawNeonBrickBreaker3d,
  "sky-hopper-3d": drawSkyHopper,
  "stack-spire-3d": drawStackSpire,
  "orbit-blaster-3d": drawOrbitBlaster,
  "pinball-pop-3d": drawPinballPop,
  "simon-totem-3d": drawSimonTotem,
  "night-run-3d": drawNightRun
});

// ---- Specs ----

function specForCard(card) {
  return {
    id: card.id,
    title: card.title,
    hook: card.hook,
    genreLabel: card.genreLabel,
    mode: card.mode,
    href: card.href,
    palette: card.palette,
    isHero: card.isHero,
    draw: DRAWERS[card.id] || drawFallback
  };
}

export function getGamePreviewSpec(id) {
  if (typeof id !== "string") return null;
  const card = listHubGameCards().find((c) => c.id === id);
  return card ? specForCard(card) : null;
}

export function resolveGamePreviewSpec(id) {
  if (typeof id !== "string") return null;
  return getGamePreviewSpec(id) || {
    id: id,
    title: "Game",
    hook: "Preview placeholder.",
    genreLabel: "PREVIEW",
    mode: "2D",
    href: null,
    palette: DEFAULT_PALETTE,
    isHero: false,
    draw: drawFallback
  };
}

export function validateGamePreviewRegistry() {
  const cards = listHubGameCards();
  const ids = cards.map((c) => c.id);
  const expected = [
    "grid-viper", "neon-alley", "court-rally", "signal-bastion", "harbor-tiles",
    "neon-brick-breaker-3d", "sky-hopper-3d", "stack-spire-3d", "orbit-blaster-3d",
    "pinball-pop-3d", "simon-totem-3d", "night-run-3d"
  ];
  const missing = expected.filter((id) => ids.indexOf(id) === -1);
  const unknown = ids.filter((id) => expected.indexOf(id) === -1);
  return { ok: missing.length === 0 && unknown.length === 0, ids: ids, missing: missing, unknown: unknown };
}

// ---- Paint ----

export function paintGamePreview(ctx, spec, timeSeconds, size) {
  if (!ctx || !spec || typeof spec.draw !== "function") return;
  const w = size && Number.isFinite(size.width) && size.width > 0 ? size.width : 320;
  const h = size && Number.isFinite(size.height) && size.height > 0 ? size.height : 180;
  spec.draw(ctx, w, h, spec.palette, timeSeconds);
}

// ---- Device pixel ratio & reduced motion detection ----

function canUseWindow() {
  return typeof window !== "undefined";
}

export function isReducedMotionPreferred() {
  if (!canUseWindow() || typeof window.matchMedia !== "function") return false;
  try {
    return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

function prefersCoarsePointer() {
  if (!canUseWindow() || typeof window.matchMedia !== "function") return false;
  try {
    return Boolean(window.matchMedia("(pointer: coarse)").matches);
  } catch {
    return false;
  }
}

export function resolvePreviewDpr() {
  if (isReducedMotionPreferred()) return 1;
  if (prefersCoarsePointer()) return 1.5;
  let dpr = 1;
  if (canUseWindow() && typeof window.devicePixelRatio === "number") dpr = window.devicePixelRatio;
  return Math.min(dpr, 2);
}

// ---- Mount ----

function measureCanvas(canvas) {
  let cssWidth = 0;
  let cssHeight = 0;
  if (typeof canvas.clientWidth === "number") cssWidth = canvas.clientWidth;
  if (typeof canvas.clientHeight === "number") cssHeight = canvas.clientHeight;
  if ((!(cssWidth > 0) || !(cssHeight > 0)) && typeof canvas.getBoundingClientRect === "function") {
    const rect = canvas.getBoundingClientRect();
    if (rect) {
      if (!(cssWidth > 0) && rect.width > 0) cssWidth = rect.width;
      if (!(cssHeight > 0) && rect.height > 0) cssHeight = rect.height;
    }
  }
  if (!(cssWidth > 0)) cssWidth = 320;
  if (!(cssHeight > 0)) cssHeight = 180;
  return { width: cssWidth, height: cssHeight };
}

function getResizeObserverCtor() {
  if (typeof ResizeObserver === "function") return ResizeObserver;
  if (canUseWindow() && typeof window.ResizeObserver === "function") return window.ResizeObserver;
  return null;
}

export function createGamePreview(canvas, id) {
  if (!canvas || typeof canvas.getContext !== "function") return null;
  const spec = resolveGamePreviewSpec(id);
  if (!spec) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const initial = measureCanvas(canvas);
  const initialDpr = resolvePreviewDpr();
  const preview = {
    canvas: canvas,
    spec: spec,
    size: { width: initial.width, height: initial.height },
    dpr: initialDpr,
    dispose: function () {}
  };

  function applySize(nextW, nextH, force) {
    const dpr = resolvePreviewDpr();
    const w = Number.isFinite(nextW) && nextW > 0 ? nextW : 320;
    const h = Number.isFinite(nextH) && nextH > 0 ? nextH : 180;
    const pixelW = Math.max(1, Math.round(w * dpr));
    const pixelH = Math.max(1, Math.round(h * dpr));
    if (!force && canvas.width === pixelW && canvas.height === pixelH && preview.dpr === dpr) return;
    canvas.width = pixelW;
    canvas.height = pixelH;
    preview.size.width = w;
    preview.size.height = h;
    preview.dpr = dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintGamePreview(ctx, spec, 0, preview.size);
  }

  applySize(initial.width, initial.height, true);

  let observer = null;
  const ObserverCtor = getResizeObserverCtor();
  if (ObserverCtor) {
    try {
      observer = new ObserverCtor(function (entries) {
        let next = null;
        if (entries && entries.length > 0 && entries[0] && entries[0].contentRect) {
          const rect = entries[0].contentRect;
          if (rect.width > 0 && rect.height > 0) next = { width: rect.width, height: rect.height };
        }
        if (!next) next = measureCanvas(canvas);
        applySize(next.width, next.height, false);
      });
      if (typeof observer.observe === "function") observer.observe(canvas);
    } catch {
      observer = null;
    }
  }

  preview.dispose = function () {
    if (observer && typeof observer.disconnect === "function") {
      observer.disconnect();
    }
    observer = null;
    if (activePreview === preview) {
      stopPreviewRaf();
    }
  };

  return preview;
}

// ---- Hover-driven animation (single shared RAF) ----

let activePreview = null;
let rafId = null;

export function setPreviewActive(preview) {
  activePreview = preview || null;
  if (activePreview && rafId === null && !isReducedMotionPreferred()) {
    startPreviewRaf();
  } else if (!activePreview && rafId !== null) {
    stopPreviewRaf();
  }
}

export function isPreviewActive() {
  return activePreview !== null;
}

function startPreviewRaf() {
  if (rafId !== null) return;
  if (typeof window === "undefined") return;
  const step = function (now) {
    if (!activePreview || !activePreview.canvas) {
      stopPreviewRaf();
      return;
    }
    const ctx = activePreview.canvas.getContext("2d");
    if (ctx) {
      paintGamePreview(ctx, activePreview.spec, now / 1000, activePreview.size);
    }
    rafId = window.requestAnimationFrame(step);
  };
  rafId = window.requestAnimationFrame(step);
}

function stopPreviewRaf() {
  if (rafId !== null) {
    if (typeof window !== "undefined") window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  activePreview = null;
}

export function stopPreviewAnimation() {
  stopPreviewRaf();
}

let hoverMotionBound = false;

function ensureHoverMotionBound() {
  if (hoverMotionBound || !canUseWindow() || typeof document === "undefined") return;
  hoverMotionBound = true;
  window.addEventListener("blur", function () {
    setPreviewActive(null);
  });
  document.addEventListener("visibilitychange", function (event) {
    if (document.hidden || (event && event.hidden)) setPreviewActive(null);
  });
}

export function attachGamePreviewHover(card, preview) {
  if (!card || !preview || typeof card.addEventListener !== "function") return;
  ensureHoverMotionBound();
  const enter = function () { setPreviewActive(preview); };
  const leave = function () { setPreviewActive(null); };
  card.addEventListener("mouseenter", enter);
  card.addEventListener("mouseleave", leave);
  card.addEventListener("focusin", enter);
  card.addEventListener("focusout", leave);
}
