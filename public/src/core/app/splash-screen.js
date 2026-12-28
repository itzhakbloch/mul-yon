// Boot splash progress: a DOM-free stage machine plus a thin DOM adapter.
// Stages are reported by the real boot path (app.js -> world-travel.js) and
// the overlay always leaves on its own via a failsafe timer.
import { mountSplash3D } from "./splash-3d.js";

export const SPLASH_FAILSAFE_MS = 9000;
export const SPLASH_FADE_MS = 900;
export const SPLASH_DARKEN_MS = 1050;
export const SPLASH_REVEAL_MS = 1150;
export const SPLASH_PREVIEW_HOLD_MS = 6000;

export const SPLASH_STAGES = Object.freeze([
  Object.freeze({ id: "boot", label: "Initializing engine...", progress: 6 }),
  Object.freeze({ id: "world", label: "Opening the multiverse...", progress: 18 }),
  Object.freeze({ id: "street", label: "Building Brooklyn street...", progress: 38 }),
  Object.freeze({ id: "dusk", label: "Lighting dusk sky...", progress: 62 }),
  Object.freeze({ id: "details", label: "Loading street details...", progress: 86 }),
  Object.freeze({ id: "ready", label: "Ready", progress: 100 })
]);

const SVG_NS = "http://www.w3.org/2000/svg";
export const SPLASH_STAR_COUNT = 270;
const SPLASH_TONES = Object.freeze(["ivory", "blue", "gold", "rose", "ivory", "blue", "gold", "ivory"]);

function clampProgress(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

function defaultSchedule(callback, delay) {
  if (typeof setTimeout !== "function") return null;
  const handle = setTimeout(callback, delay);
  // Node tests must not be kept alive by the failsafe timer.
  handle?.unref?.();
  return handle;
}

function defaultCancel(handle) {
  if (handle !== null && handle !== undefined && typeof clearTimeout === "function") {
    clearTimeout(handle);
  }
}

/**
 * Monotonic 0..100 stage progress with an idempotent dismiss and failsafe.
 * Pure: timers are injectable so the whole machine is testable in Node.
 */
export function createSplashProgress({
  stages = SPLASH_STAGES,
  failsafeMs = SPLASH_FAILSAFE_MS,
  onDismiss = null,
  schedule = defaultSchedule,
  cancel = defaultCancel
} = {}) {
  const normalizedStages = (Array.isArray(stages) && stages.length ? stages : SPLASH_STAGES).map((stage, index) => ({
    id: typeof stage?.id === "string" && stage.id ? stage.id : `stage-${index}`,
    label: typeof stage?.label === "string" ? stage.label : "",
    progress: clampProgress(stage?.progress)
  }));
  const byId = new Map(normalizedStages.map(stage => [stage.id, stage]));
  const firstStage = normalizedStages[0];
  const readyStage = byId.get("ready") ?? normalizedStages[normalizedStages.length - 1];

  let current = firstStage;
  let progress = firstStage.progress;
  let dismissed = false;
  let expired = false;
  let disposed = false;
  let timer = null;

  function getSnapshot() {
    return Object.freeze({
      stageId: current.id,
      label: current.label,
      progress,
      dismissed,
      expired
    });
  }

  function cancelFailsafe() {
    if (timer === null) return;
    cancel(timer);
    timer = null;
  }

  function armFailsafe(delayMs) {
    cancelFailsafe();
    const d = Number(delayMs);
    if (dismissed || disposed || !Number.isFinite(d) || d <= 0 || typeof schedule !== "function") return false;
    timer = schedule(() => {
      timer = null;
      expired = true;
      current = readyStage;
      progress = readyStage.progress;
      dismiss("failsafe");
    }, d);
    return true;
  }

  function dismiss(reason = "ready") {
    if (dismissed || disposed) return false;
    dismissed = true;
    cancelFailsafe();
    if (typeof onDismiss === "function") {
      onDismiss(Object.freeze({ ...getSnapshot(), reason }));
    }
    return true;
  }

  function setStage(id) {
    if (dismissed || disposed) return null;
    const stage = byId.get(id);
    if (!stage || stage.progress <= progress) return null;
    current = stage;
    progress = stage.progress;
    return getSnapshot();
  }

  function ready() {
    setStage("ready");
    return dismiss("ready");
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelFailsafe();
  }

  if (failsafeMs > 0) armFailsafe(failsafeMs);

  return { setStage, dismiss, ready, dispose, getSnapshot, cancelFailsafe, rearmFailsafe: armFailsafe };
}

function createSeedRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function buildSplashStars(documentRef, host, count = SPLASH_STAR_COUNT) {
  if (!host || typeof documentRef?.createElement !== "function") return;
  const random = createSeedRandom(19841013);
  for (let index = 0; index < count; index += 1) {
    const tone = SPLASH_TONES[index % SPLASH_TONES.length];
    const isGlint = index % 11 === 0;
    let element;
    if (isGlint) {
      element = documentRef.createElementNS(SVG_NS, "svg");
      element.setAttribute("viewBox", "0 0 12 12");
      const path = documentRef.createElementNS(SVG_NS, "path");
      path.setAttribute("d", "M6 0C6.6 3.4 8.6 5.4 12 6 8.6 6.6 6.6 8.6 6 12 5.4 8.6 3.4 6.6 0 6 3.4 5.4 5.4 3.4 6 0Z");
      element.appendChild(path);
    } else {
      element = documentRef.createElement("span");
    }
    element.setAttribute("class", `splash-star splash-star--${tone}${isGlint ? " splash-star--glint" : ""}`);
    element.setAttribute("aria-hidden", "true");
    const size = isGlint ? 4.8 + random() * 4.2 : 0.9 + random() * 2.1;
    // Keep the central subtitle/progress band clear of stray bright dots.
    let x = random() * 100;
    let y = random() * 100;
    for (let guard = 0; guard < 6 && x > 28 && x < 72 && y > 38 && y < 82; guard += 1) {
      x = random() * 100;
      y = random() * 100;
    }
    element.style.setProperty("--star-x", `${x.toFixed(2)}%`);
    element.style.setProperty("--star-y", `${y.toFixed(2)}%`);
    element.style.setProperty("--star-size", `${size.toFixed(2)}px`);
    element.style.setProperty("--star-delay", `${(random() * -9).toFixed(2)}s`);
    element.style.setProperty("--star-duration", `${(2.8 + random() * 5.2).toFixed(2)}s`);
    element.style.setProperty("--star-peak", `${(isGlint ? 0.62 + random() * 0.28 : 0.24 + random() * 0.62).toFixed(2)}`);
    host.appendChild(element);
  }
}

function readPreviewFlag(locationRef) {
  try {
    return new URLSearchParams(locationRef?.search || "").get("splashPreview") === "1";
  } catch {
    return false;
  }
}

function createInactiveSplash() {
  return Object.freeze({
    isSupported: false,
    setStage: () => null,
    dismiss: () => false,
    ready: () => false,
    dispose: () => {},
    cancelFailsafe: () => {},
    rearmFailsafe: () => false,
    getSnapshot: () => Object.freeze({
      stageId: SPLASH_STAGES[0].id,
      label: SPLASH_STAGES[0].label,
      progress: 0,
      dismissed: true,
      expired: false
    })
  });
}

/**
 * DOM adapter for the static #splash-screen markup. Returns an inert
 * controller when no document exists, so headless imports never crash.
 */
export function mountSplashScreen({
  documentRef = globalThis.document,
  locationRef = globalThis.location,
  failsafeMs = SPLASH_FAILSAFE_MS,
  schedule = defaultSchedule,
  cancel = defaultCancel
} = {}) {
  const root = documentRef?.getElementById?.("splash-screen");
  if (!root) return createInactiveSplash();

  const fill = documentRef.getElementById("splash-progress-fill");
  const bar = documentRef.getElementById("splash-progress");
  const status = documentRef.getElementById("splash-status");
  const percent = documentRef.getElementById("splash-percent");
  const starsHost = documentRef.getElementById("splash-stars");
  const preview = readPreviewFlag(locationRef);

  buildSplashStars(documentRef, starsHost);

  let leaveTimer = null;
  let darkenTimer = null;
  let orbitHoldTimer = null;
  let splash3d = null;
  let splash3dDisposed = false;
  const splash3dHost = documentRef.getElementById("splash-3d-host");
  const splashFallback = documentRef.getElementById("splash-mark-fallback");
  const reduceMotion = Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

  function disposeSplash3d() {
    if (splash3dDisposed) return;
    splash3dDisposed = true;
    try { splash3d?.dispose?.(); } catch {}
    splash3d = null;
  }

  if (splash3dHost && !reduceMotion) {
    // Hide fallback only after 3D mounts successfully. Cap DPR to 1.25 for smooth Intel/Win10 playback.
    import("three").then((THREE) => {
      if (splash3dDisposed) return;
      splash3d = mountSplash3D({ host: splash3dHost, THREE, reducedMotion: false, maxDpr: 1.25 });
      if (splash3d?.isActive?.()) {
        if (splashFallback) splashFallback.style.display = "none";
        splash3dHost.classList.add("is-active");
        try { splash3d.setProgress(progress.getSnapshot().progress); } catch {}
        if (typeof globalThis !== "undefined") {
          globalThis.__MULYON_SPLASH_STATS__ = () => splash3d?.getFrameStats?.() || null;
        }
      } else {
        splashFallback?.classList?.add("is-fallback");
        disposeSplash3d();
      }
    }).catch(() => {
      splashFallback?.classList?.add("is-fallback");
      disposeSplash3d();
    });
  } else if (splashFallback) {
    splashFallback.classList?.add?.("is-fallback");
  }

  // Instant click / Space / Enter skip on splash overlay
  let skipRequested = false;
  let readyPending = false;
  let onSkipClick = null;
  let onSkipKey = null;
  const triggerSkip = () => {
    skipRequested = true;
    try { splash3d?.skipToSettled?.(); } catch {}
    if (orbitHoldTimer !== null) { cancel(orbitHoldTimer); orbitHoldTimer = null; }
    if (readyPending || preview) {
      progress.dismiss("skip");
    }
  };
  if (typeof root.addEventListener === "function") {
    onSkipClick = () => triggerSkip();
    onSkipKey = ev => {
      if (ev?.code === "Space" || ev?.code === "Enter" || ev?.key === " " || ev?.key === "Enter") {
        triggerSkip();
      }
    };
    root.addEventListener("click", onSkipClick);
    globalThis.addEventListener?.("keydown", onSkipKey);
  }
  const removeSkipListeners = () => {
    if (onSkipClick && typeof root.removeEventListener === "function") {
      root.removeEventListener("click", onSkipClick);
      onSkipClick = null;
    }
    if (onSkipKey && typeof globalThis.removeEventListener === "function") {
      globalThis.removeEventListener("keydown", onSkipKey);
      onSkipKey = null;
    }
  };

  function applySnapshot(snapshot) {
    if (!snapshot) return;
    const value = clampProgress(snapshot.progress);
    if (fill) fill.style.transform = `scaleX(${value / 100})`;
    if (status) status.textContent = snapshot.label;
    if (percent) percent.textContent = `${value}%`;
    if (bar) bar.setAttribute("aria-valuenow", String(value));
    try { splash3d?.setProgress?.(value); } catch {}
  }

  const progress = createSplashProgress({
    failsafeMs,
    schedule,
    cancel,
    onDismiss: snapshot => {
      if (orbitHoldTimer !== null) {
        cancel(orbitHoldTimer);
        orbitHoldTimer = null;
      }
      applySnapshot({
        ...snapshot,
        progress: 100,
        label: snapshot.reason === "error" ? "Starting anyway..." : "Ready"
      });
      root.setAttribute("aria-hidden", "true");
      const beginReveal = () => {
        if (typeof globalThis !== "undefined" && splash3d?.getFrameStats) {
          try { globalThis.__MULYON_SPLASH_LAST_FRAME_STATS__ = splash3d.getFrameStats(); } catch {}
        }
        disposeSplash3d();
        root.classList.add("is-leaving");
        leaveTimer = schedule(() => {
          leaveTimer = null;
          root.hidden = true;
          root.parentNode?.removeChild?.(root);
        }, SPLASH_REVEAL_MS);
      };
      const beginFade = () => {
        removeSkipListeners();
        if (reduceMotion || snapshot.reason === "skip" || snapshot.reason === "error" || !splash3d) {
          beginReveal();
          return;
        }
        root.classList.add("is-darkening");
        darkenTimer = schedule(() => {
          darkenTimer = null;
          beginReveal();
        }, SPLASH_DARKEN_MS);
      };
      if (preview) {
        leaveTimer = schedule(() => {
          leaveTimer = null;
          beginFade();
        }, SPLASH_PREVIEW_HOLD_MS);
      } else {
        beginFade();
      }
    }
  });

  function setStage(id) {
    const snapshot = progress.setStage(id);
    applySnapshot(snapshot);
    return snapshot;
  }

  return {
    isSupported: true,
    setStage,
    dismiss: reason => progress.dismiss(reason),
    ready: () => {
      setStage("ready");
      readyPending = true;
      if (skipRequested || reduceMotion || preview || !splash3d || splash3d.isSettled?.()) {
        return progress.dismiss("ready");
      }
      root.classList.add("is-loaded-showcase");
      try { splash3d.notifyReady?.(); } catch {}
      const showcaseOrbitMs = Number(splash3d.getOrbitDurationMs?.()) || 6800;
      progress.rearmFailsafe?.(showcaseOrbitMs + 2500);
      const waitOrbit = () => {
        if (skipRequested || !splash3d || splash3d.isSettled?.()) {
          orbitHoldTimer = null;
          progress.dismiss("ready");
          return;
        }
        const rem = Number(splash3d.getRemainingMs?.());
        const stepMs = Number.isFinite(rem) ? Math.min(500, Math.max(80, rem)) : 250;
        orbitHoldTimer = schedule(waitOrbit, stepMs);
      };
      const initRem = Number(splash3d.getRemainingMs?.()) || 4400;
      if (initRem <= 60) return progress.dismiss("ready");
      if (orbitHoldTimer === null) {
        orbitHoldTimer = schedule(waitOrbit, Math.min(500, Math.max(80, initRem)));
      }
      return true;
    },
    dispose: () => {
      removeSkipListeners();
      progress.dispose();
      if (orbitHoldTimer !== null) {
        cancel(orbitHoldTimer);
        orbitHoldTimer = null;
      }
      if (darkenTimer !== null) {
        cancel(darkenTimer);
        darkenTimer = null;
      }
      if (leaveTimer !== null) {
        cancel(leaveTimer);
        leaveTimer = null;
      }
      disposeSplash3d();
    },
    getSnapshot: progress.getSnapshot
  };
}
