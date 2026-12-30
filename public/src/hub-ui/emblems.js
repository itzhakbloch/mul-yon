// Data-driven v2 Blender M-emblem manifest loader and lightweight sprite-sheet
// hover/focus + mobile scroll autoplay animator for the Mul-Yon Hub.
// Pure at import time: zero DOM access until invoked. Zero external URLs,
// zero data URIs, zero Canvas 2D overhead.

import { fetchWithTimeout } from "../core/fetch-with-timeout.js";

export const EMBLEMS_MANIFEST_URL = "./hub-assets/emblems/manifest.json";
export const MOBILE_ACTIVE_SHEET_LIMIT = 2;
export const MOBILE_EMBLEM_VISIBILITY_THRESHOLD = 0.2;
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
    const cols = toPositiveInt(spec.cols, 4, 32);
    const rows = toPositiveInt(spec.rows, 4, 32);
    const maxFrames = cols * rows;
    const frames = toPositiveInt(spec.frames, maxFrames, maxFrames);
    result[id] = {
      poster: spec.poster,
      sheet: isSafeEmblemPath(spec.sheet) ? spec.sheet : null,
      frameWidth: toPositiveInt(spec.frameWidth, 512, 2048),
      frameHeight: toPositiveInt(spec.frameHeight, 384, 2048),
      cols,
      rows,
      frames,
      fps: toClampedFps(spec.fps, 12)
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

function matchesMedia(query) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return Boolean(window.matchMedia(query).matches);
  } catch {
    return false;
  }
}

function isReducedMotion() {
  return matchesMedia("(prefers-reduced-motion: reduce)");
}

function isCoarsePointer() {
  return matchesMedia("(pointer: coarse)") || matchesMedia("(hover: none)");
}

function isDocumentHidden() {
  return typeof document !== "undefined" && document.hidden === true;
}

function isSlabDisabled(slab) {
  if (!slab) return true;
  if (slab.classList && slab.classList.contains("is-disabled")) return true;
  if (typeof slab.getAttribute === "function" && slab.getAttribute("aria-disabled") === "true") return true;
  return false;
}

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

export function createEmblemController() {
  const sheetCache = new Map();
  const sessions = new Map();
  const pending = new Map();
  const visibleSlabs = new Map();
  const boundSlabs = new Map();
  let observer = null;
  let rafId = null;
  let disposed = false;
  let paused = false;
  let listenersBound = false;
  let reducedQuery = null;

  function cancelRaf() {
    if (rafId !== null && typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function releaseSession(session) {
    if (session.box && session.box.classList) session.box.classList.remove("is-animating");
    if (session.sprite && session.sprite.style) {
      session.sprite.style.backgroundImage = "";
      session.sprite.style.backgroundPosition = "";
      session.sprite.style.backgroundSize = "";
    }
  }

  function pruneMobileSheetCache() {
    if (!isCoarsePointer()) return;
    const inUse = new Set();
    for (const session of sessions.values()) inUse.add(session.entry.sheet);
    for (const token of pending.values()) inUse.add(token.entry.sheet);
    for (const [sheet, record] of sheetCache) {
      if (record && record.status === "loaded" && !inUse.has(sheet)) {
        sheetCache.delete(sheet);
      }
    }
  }

  function stopSession(slab, { prune = true } = {}) {
    const session = sessions.get(slab);
    if (!session) return;
    releaseSession(session);
    sessions.delete(slab);
    if (sessions.size === 0) cancelRaf();
    if (prune) pruneMobileSheetCache();
  }

  function stopPending(slab, { prune = true } = {}) {
    if (!pending.has(slab)) return;
    pending.delete(slab);
    if (prune) pruneMobileSheetCache();
  }

  function stopSlab(slab) {
    stopPending(slab);
    stopSession(slab);
  }

  // Stops every active/pending sheet while preserving the current mobile
  // visibility set so returning from a hidden tab can resume visible emblems.
  function cancelAllSessions() {
    pending.clear();
    for (const session of sessions.values()) releaseSession(session);
    sessions.clear();
    cancelRaf();
  }

  function stop() {
    cancelAllSessions();
    visibleSlabs.clear();
    pruneMobileSheetCache();
  }

  function applyFrame(session, frameIndex) {
    if (frameIndex === session.lastFrame) return;
    session.lastFrame = frameIndex;
    const pos = computeSpritePosition(frameIndex, session.entry.cols, session.entry.rows);
    session.sprite.style.backgroundPosition = `${pos.x} ${pos.y}`;
  }

  function ensureRaf() {
    if (rafId !== null) return;
    if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") return;
    const step = (now) => {
      rafId = null;
      if (disposed || paused || isReducedMotion() || isDocumentHidden()) {
        cancelAllSessions();
        return;
      }
      for (const [slab, session] of sessions) {
        if (session.slab.isConnected === false) {
          stopSession(slab);
          continue;
        }
        const elapsed = Math.max(0, now - session.startMs);
        const frame = Math.floor((elapsed * session.entry.fps) / 1000) % session.entry.frames;
        applyFrame(session, frame);
      }
      if (sessions.size > 0) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
  }

  function startSession(slab, box, sprite, entry, { mobile = false } = {}) {
    if (disposed || paused || isReducedMotion() || isSlabDisabled(slab)) return;
    if (!box || !sprite || !entry || !entry.sheet) return;
    if (sessions.has(slab)) return;

    if (mobile) {
      while (sessions.size >= MOBILE_ACTIVE_SHEET_LIMIT) {
        const oldestSlab = sessions.keys().next().value;
        stopSession(oldestSlab, { prune: false });
      }
    } else {
      cancelAllSessions();
    }

    const pos = computeSpritePosition(0, entry.cols, entry.rows);
    sprite.style.backgroundImage = `url("${entry.sheet}")`;
    sprite.style.backgroundSize = pos.backgroundSize;
    sprite.style.backgroundPosition = `${pos.x} ${pos.y}`;
    if (box.classList) box.classList.add("is-animating");

    sessions.set(slab, { slab, box, sprite, entry, startMs: nowMs(), lastFrame: 0 });
    pruneMobileSheetCache();
    ensureRaf();
  }

  function trimPendingForMobile() {
    if (!isCoarsePointer()) return;
    while (pending.size > MOBILE_ACTIVE_SHEET_LIMIT) {
      const oldestSlab = pending.keys().next().value;
      pending.delete(oldestSlab);
    }
    pruneMobileSheetCache();
  }

  function activate(slab, box, sprite, entry, options = {}) {
    if (disposed || paused || isReducedMotion() || isSlabDisabled(slab)) return;
    if (!entry || !entry.sheet) return;
    const mobile = options.mode === "mobile";
    if (mobile && (sessions.has(slab) || pending.has(slab))) return;
    ensureGlobalListeners();

    const cached = sheetCache.get(entry.sheet);
    if (cached && cached.status === "loaded") {
      startSession(slab, box, sprite, entry, { mobile });
      return;
    }
    if (cached && cached.status === "error") {
      return;
    }

    if (!mobile) stop();
    const token = { slab, box, sprite, entry, mobile };
    pending.set(slab, token);
    if (mobile) trimPendingForMobile();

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
      if (disposed || isReducedMotion()) return;
      let started = 0;
      for (const [key, target] of pending) {
        if (target.entry.sheet !== entry.sheet) continue;
        pending.delete(key);
        if (target.mobile && !visibleSlabs.has(key)) continue;
        if (isDocumentHidden() || isSlabDisabled(key)) continue;
        startSession(key, target.box, target.sprite, target.entry, { mobile: target.mobile });
        started += 1;
      }
      if (started === 0) pruneMobileSheetCache();
    };
    img.onerror = () => {
      record.status = "error";
      for (const [key, target] of pending) {
        if (target.entry.sheet === entry.sheet) pending.delete(key);
      }
    };
    img.src = entry.sheet;
  }

  function activateMobileSlab(slab) {
    const meta = boundSlabs.get(slab);
    if (!meta) return;
    if (isDocumentHidden() || isReducedMotion() || isSlabDisabled(slab)) return;
    if (slab.isConnected === false) return;
    activate(slab, meta.box, meta.sprite, meta.entry, { mode: "mobile" });
  }

  function resumeVisibleMobile() {
    if (disposed || paused || isDocumentHidden() || isReducedMotion()) return;
    for (const slab of visibleSlabs.keys()) {
      activateMobileSlab(slab);
    }
  }

  function ensureObserver() {
    if (observer || disposed) return observer;
    const ObserverCtor = typeof IntersectionObserver === "function"
      ? IntersectionObserver
      : (typeof window !== "undefined" && typeof window.IntersectionObserver === "function"
        ? window.IntersectionObserver
        : null);
    if (!ObserverCtor) return null;
    try {
      observer = new ObserverCtor((entries) => {
        if (disposed) return;
        for (const entry of entries || []) {
          const target = entry ? entry.target : null;
          if (!target || !boundSlabs.has(target)) continue;
          const ratio = typeof entry.intersectionRatio === "number" ? entry.intersectionRatio : 0;
          const intersecting = entry.isIntersecting === undefined ? ratio > 0 : Boolean(entry.isIntersecting);
          const visible = intersecting && ratio >= MOBILE_EMBLEM_VISIBILITY_THRESHOLD;
          if (!visible) {
            visibleSlabs.delete(target);
            stopPending(target);
            stopSession(target);
            continue;
          }
          visibleSlabs.set(target, true);
          if (!isDocumentHidden()) activateMobileSlab(target);
        }
      }, { threshold: [0, MOBILE_EMBLEM_VISIBILITY_THRESHOLD] });
    } catch {
      observer = null;
    }
    return observer;
  }

  function onBlur() {
    stop();
  }

  function onVisibilityChange() {
    if (isDocumentHidden()) {
      cancelAllSessions();
      return;
    }
    if (isCoarsePointer()) resumeVisibleMobile();
  }

  function onMotionChange(event) {
    if (event && event.matches) {
      cancelAllSessions();
      return;
    }
    if (isCoarsePointer()) resumeVisibleMobile();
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

  function bindSlab(slab, box, sprite, entry) {
    if (!slab || !box || !sprite || !entry || !entry.sheet) return;
    if (isSlabDisabled(slab) || typeof slab.addEventListener !== "function") return;
    ensureGlobalListeners();

    if (isCoarsePointer()) {
      boundSlabs.set(slab, { box, sprite, entry });
      const io = ensureObserver();
      if (io) {
        try {
          io.observe(slab);
        } catch {
          // Ignore observer errors and keep poster-only emblems.
        }
      }
      return;
    }

    const onEnter = () => activate(slab, box, sprite, entry);
    const onLeave = () => {
      if (sessions.has(slab) || pending.has(slab)) stopSlab(slab);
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

  function reset() {
    stop();
    boundSlabs.clear();
    if (observer) {
      try {
        observer.disconnect();
      } catch {
        // Ignore disconnect errors during teardown.
      }
    }
    observer = null;
  }

  function dispose() {
    disposed = true;
    reset();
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

  function pause() {
    if (disposed || paused) return;
    paused = true;
    cancelAllSessions();
  }

  function resume() {
    if (disposed || !paused) return;
    paused = false;
    if (isCoarsePointer()) resumeVisibleMobile();
  }

  return { activate, bindSlab, stop, reset, pause, resume, dispose };
}
