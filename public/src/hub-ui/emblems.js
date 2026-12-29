// Data-driven v2 Blender M-emblem manifest loader and lightweight sprite-sheet
// hover/focus animator for the Mul-Yon Launcher Hub.
// Pure at import time: zero DOM access until invoked. Zero external URLs,
// zero data URIs, zero Canvas 2D overhead.

import { fetchWithTimeout } from "../core/fetch-with-timeout.js";

export const EMBLEMS_MANIFEST_URL = "./hub-assets/emblems/manifest.json";
const MANIFEST_TIMEOUT_MS = 8000;
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;
const WHITESPACE_RE = /\s/;
const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toPositiveInt(value, fallback, max) {
  if (!Number.isInteger(value) || value < 1) return fallback;
  return max ? Math.min(value, max) : value;
}

function toClampedFps(value, fallback) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return fallback;
  return Math.max(1, Math.min(60, value));
}

export function isSafeEmblemPath(value) {
  if (typeof value !== "string" || !value.startsWith("./")) return false;
  if (CONTROL_CHARS_RE.test(value) || WHITESPACE_RE.test(value)) return false;
  if (value.includes("\\") || value.includes(":")) return false;
  if (value.includes("?") || value.includes("#")) return false;
  const segments = value.slice(2).split("/");
  if (segments.length === 0) return false;
  for (const seg of segments) {
    if (!seg || seg === "." || seg === "..") return false;
  }
  return true;
}

export function parseEmblemManifest(raw) {
  const result = {};
  if (!isPlainObject(raw) || !isPlainObject(raw.emblems)) return result;
  for (const [id, spec] of Object.entries(raw.emblems)) {
    if (!ID_RE.test(id) || !isPlainObject(spec)) continue;
    if (!isSafeEmblemPath(spec.poster)) continue;
    const cols = toPositiveInt(spec.cols, 6, 32);
    const rows = toPositiveInt(spec.rows, 4, 32);
    const maxFrames = cols * rows;
    const frames = toPositiveInt(spec.frames, maxFrames, maxFrames);
    result[id] = {
      poster: spec.poster,
      sheet: isSafeEmblemPath(spec.sheet) ? spec.sheet : null,
      frameWidth: toPositiveInt(spec.frameWidth, 256, 2048),
      frameHeight: toPositiveInt(spec.frameHeight, 192, 2048),
      cols,
      rows,
      frames,
      fps: toClampedFps(spec.fps, 15)
    };
  }
  return result;
}

export async function loadEmblemManifest(url = EMBLEMS_MANIFEST_URL, fetchImpl = fetchWithTimeout) {
  if (!isSafeEmblemPath(url) || typeof fetchImpl !== "function") return {};
  try {
    const response = await fetchImpl(url, { cache: "no-cache" }, MANIFEST_TIMEOUT_MS);
    if (!response || !response.ok) return {};
    const data = await response.json();
    return parseEmblemManifest(data);
  } catch {
    return {};
  }
}

export function computeSpritePosition(frameIndex, cols, rows) {
  const safeCols = Math.max(1, Number.isFinite(cols) ? Math.floor(cols) : 1);
  const safeRows = Math.max(1, Number.isFinite(rows) ? Math.floor(rows) : 1);
  const total = safeCols * safeRows;
  const rawIndex = Number.isFinite(frameIndex) ? Math.floor(frameIndex) : 0;
  const wrapped = ((rawIndex % total) + total) % total;
  const col = wrapped % safeCols;
  const row = Math.floor(wrapped / safeCols);
  const xPct = safeCols > 1 ? (col / (safeCols - 1)) * 100 : 0;
  const yPct = safeRows > 1 ? (row / (safeRows - 1)) * 100 : 0;
  return {
    col,
    row,
    x: `${xPct.toFixed(4)}%`,
    y: `${yPct.toFixed(4)}%`,
    backgroundSize: `${safeCols * 100}% ${safeRows * 100}%`
  };
}

function isReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}

function isSlabDisabled(slab) {
  if (!slab) return true;
  if (slab.classList && slab.classList.contains("is-disabled")) return true;
  if (typeof slab.getAttribute === "function" && slab.getAttribute("aria-disabled") === "true") return true;
  return false;
}

export function createEmblemController() {
  const sheetCache = new Map();
  let active = null;
  let pending = null;
  let rafId = null;
  let disposed = false;
  let listenersBound = false;
  let reducedQuery = null;

  function stop() {
    pending = null;
    if (rafId !== null && typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(rafId);
    }
    rafId = null;
    if (active) {
      if (active.box && active.box.classList) active.box.classList.remove("is-animating");
      active = null;
    }
  }

  function applyFrame(session, frameIndex) {
    if (frameIndex === session.lastFrame) return;
    session.lastFrame = frameIndex;
    const pos = computeSpritePosition(frameIndex, session.entry.cols, session.entry.rows);
    session.sprite.style.backgroundPosition = `${pos.x} ${pos.y}`;
  }

  function startSession(slab, box, sprite, entry) {
    if (disposed || isReducedMotion() || isSlabDisabled(slab)) return;
    if (!box || !sprite || !entry || !entry.sheet) return;
    stop();
    const pos = computeSpritePosition(0, entry.cols, entry.rows);
    sprite.style.backgroundImage = `url("${entry.sheet}")`;
    sprite.style.backgroundSize = pos.backgroundSize;
    sprite.style.backgroundPosition = `${pos.x} ${pos.y}`;
    if (box.classList) box.classList.add("is-animating");

    const nowMs = typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
    active = { slab, box, sprite, entry, startMs: nowMs, lastFrame: 0 };

    if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") return;
    const step = (now) => {
      if (disposed || !active || isReducedMotion()) {
        stop();
        return;
      }
      if (!active.slab.isConnected) {
        stop();
        return;
      }
      const elapsed = Math.max(0, now - active.startMs);
      const frame = Math.floor((elapsed * active.entry.fps) / 1000) % active.entry.frames;
      applyFrame(active, frame);
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
  }

  function onBlur() {
    stop();
  }

  function onVisibilityChange() {
    if (typeof document !== "undefined" && document.hidden) stop();
  }

  function onMotionChange(event) {
    if (event && event.matches) stop();
  }

  function ensureGlobalListeners() {
    if (listenersBound || disposed || typeof window === "undefined") return;
    listenersBound = true;
    window.addEventListener("blur", onBlur);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibilityChange);
    }
    if (typeof window.matchMedia === "function") {
      try {
        reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (reducedQuery && typeof reducedQuery.addEventListener === "function") {
          reducedQuery.addEventListener("change", onMotionChange);
        }
      } catch {
        reducedQuery = null;
      }
    }
  }

  function activate(slab, box, sprite, entry) {
    if (disposed || isReducedMotion() || isSlabDisabled(slab)) return;
    if (!entry || !entry.sheet) return;
    ensureGlobalListeners();

    const cached = sheetCache.get(entry.sheet);
    if (cached && cached.status === "loaded") {
      startSession(slab, box, sprite, entry);
      return;
    }
    if (cached && cached.status === "error") {
      return;
    }

    const token = { slab, box, sprite, entry };
    stop();
    pending = token;

    if (cached && cached.status === "loading") {
      return;
    }

    if (typeof Image !== "function") return;
    const img = new Image();
    img.decoding = "async";
    const record = { status: "loading", img };
    sheetCache.set(entry.sheet, record);
    img.onload = () => {
      record.status = "loaded";
      if (!disposed && pending && pending.entry.sheet === entry.sheet && !isReducedMotion()) {
        const target = pending;
        pending = null;
        startSession(target.slab, target.box, target.sprite, target.entry);
      }
    };
    img.onerror = () => {
      record.status = "error";
      if (pending && pending.entry.sheet === entry.sheet) pending = null;
    };
    img.src = entry.sheet;
  }

  function bindSlab(slab, box, sprite, entry) {
    if (!slab || !box || !sprite || !entry || !entry.sheet) return;
    if (isSlabDisabled(slab) || typeof slab.addEventListener !== "function") return;
    ensureGlobalListeners();

    const onEnter = () => activate(slab, box, sprite, entry);
    const onLeave = () => {
      if ((active && active.slab === slab) || (pending && pending.slab === slab)) stop();
    };
    const onFocusOut = (event) => {
      const next = event ? event.relatedTarget : null;
      if (next && typeof slab.contains === "function" && slab.contains(next)) return;
      onLeave();
    };

    slab.addEventListener("mouseenter", onEnter);
    slab.addEventListener("focusin", onEnter);
    slab.addEventListener("mouseleave", onLeave);
    slab.addEventListener("focusout", onFocusOut);
  }

  function dispose() {
    disposed = true;
    stop();
    if (listenersBound && typeof window !== "undefined") {
      window.removeEventListener("blur", onBlur);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (reducedQuery && typeof reducedQuery.removeEventListener === "function") {
        reducedQuery.removeEventListener("change", onMotionChange);
      }
    }
    listenersBound = false;
    reducedQuery = null;
    sheetCache.clear();
  }

  return { activate, bindSlab, stop, dispose };
}
