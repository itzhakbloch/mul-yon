/** Night Run 3D — DOM/HUD/input controller. */
import { createGame } from "./game.js";

const $ = (id) => document.getElementById(id);
const el = {
  wrap: $("game-wrap"), canvas: $("game-canvas"), pos: $("pos"), lap: $("lap"),
  time: $("time"), turboFill: $("turbo-fill"), score: $("score"), best: $("best"),
  overlay: $("overlay"), wrongWay: $("wrong-way"), status: $("status-line"),
  mute: $("mute-btn"), pause: $("pause-btn"), reset: $("reset-btn"),
  touch: $("touch-controls"),
};
const badges = [$("callout-0"), $("callout-1"), $("callout-2")].filter(Boolean);
const game = createGame();
const keys = new Set();
const touchState = { left: false, right: false, gas: false, brake: false, drift: false, boost: false };
const touchPointers = { left: new Set(), right: new Set(), gas: new Set(), brake: new Set(), drift: new Set(), boost: new Set() };
const touchButtons = {};
let disposed = false;

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenths = Math.floor((sec * 10) % 10);
  return `${m}:${String(s).padStart(2, "0")}.${tenths}`;
}
function placeLabel(place) { return ["1ST", "2ND", "3RD", "4TH"][Math.max(0, Math.min(3, place - 1))]; }

let lastHeadline = "", lastSub = "";
function syncHud(st) {
  el.pos.textContent = placeLabel(st.place);
  el.lap.textContent = `${Math.min(3, st.lap)}/3`;
  el.time.textContent = formatTime(st.time || 0);
  el.turboFill.style.width = `${Math.round((st.turboMeter || 0) * 100)}%`;
  el.score.textContent = String(st.score || 0);
  el.best.textContent = String(st.best || 0);
  el.wrongWay.hidden = !st.wrongWay;
  let headline = "";
  let sub = "";
  if (st.phase === "LOADING") { headline = "Loading"; sub = "Preparing Brooklyn Midnight Loop"; }
  else if (st.phase === "COUNTDOWN") {
    const n = Math.ceil(st.countdown || 0);
    headline = n > 0 ? String(n) : "GO!";
    sub = "Hold accelerate on GO! for a launch boost";
  } else if (st.phase === "FINISHED") {
    headline = placeLabel(st.place);
    sub = `Time ${formatTime(st.finishTime)} | Best Lap ${formatTime(st.bestLap)} | Score ${st.score}${st.newBest ? " | NEW BEST!" : ""} | Press R to race again`;
  } else if (st.paused) { headline = "Paused"; sub = "Press P or Resume to continue"; }
  el.overlay.hidden = !(headline || sub);
  if (headline !== lastHeadline || sub !== lastSub) {
    lastHeadline = headline; lastSub = sub;
    el.overlay.textContent = "";
    if (headline) {
      const primary = document.createElement("div");
      primary.textContent = headline;
      el.overlay.appendChild(primary);
    }
    if (sub) {
      const secondary = document.createElement("div");
      secondary.className = "overlay-sub";
      secondary.textContent = sub;
      el.overlay.appendChild(secondary);
    }
  }
  el.pause.textContent = st.paused ? "Resume" : "Pause";
}

function buildInput() {
  const left = keys.has("ArrowLeft") || keys.has("KeyA") || touchState.left;
  const right = keys.has("ArrowRight") || keys.has("KeyD") || touchState.right;
  const gas = keys.has("ArrowUp") || keys.has("KeyW") || touchState.gas;
  const brake = keys.has("ArrowDown") || keys.has("KeyS") || touchState.brake;
  const drift = keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight") || touchState.drift;
  const boost = keys.has("KeyE") || keys.has("KeyB") || touchState.boost;
  game.setInput({ throttle: gas ? 1 : 0, brake: brake ? 1 : 0, steer: (left ? 1 : 0) - (right ? 1 : 0), drift, boost });
}

function togglePause() { game.togglePause(); syncHud(game.getState()); }
function doReset() { game.reset(); syncHud(game.getState()); }
function toggleMute() { game.setMuted(!game.isMuted()); el.mute.textContent = `Sound: ${game.isMuted() ? "Off" : "On"}`; }

window.addEventListener("keydown", (ev) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(ev.code)) ev.preventDefault();
  game.unlockAudio();
  if (ev.repeat) { keys.add(ev.code); return; }
  keys.add(ev.code);
  if (ev.code === "KeyP") togglePause();
  else if (ev.code === "KeyR") doReset();
  else if (ev.code === "KeyM") toggleMute(); else if (ev.code === "KeyC" || ev.code === "ControlLeft" || ev.code === "ControlRight") game.toggleCameraMode();
  buildInput();
});
window.addEventListener("keyup", (ev) => { keys.delete(ev.code); buildInput(); });
window.addEventListener("blur", () => { keys.clear(); clearAllTouchPointers(); buildInput(); });
document.addEventListener("visibilitychange", () => {
  const st = game.getState();
  if (document.hidden) {
    keys.clear();
    clearAllTouchPointers();
    buildInput();
    if (!st.paused) game.setPaused(true);
  }
  syncHud(game.getState());
});
window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  const data = event.data;
  if (!data || data.type !== "mul-yon:visibility" || !data.hidden) return;
  const st = game.getState();
  keys.clear();
  clearAllTouchPointers();
  buildInput();
  if (!st.paused) game.setPaused(true);
  syncHud(game.getState());
});
function unlockAudioOnGesture() {
  if (game.unlockAudio()) {
    window.removeEventListener("pointerdown", unlockAudioOnGesture, true);
    window.removeEventListener("touchstart", unlockAudioOnGesture, true);
  }
}
window.addEventListener("pointerdown", unlockAudioOnGesture, { capture: true, passive: true });
window.addEventListener("touchstart", unlockAudioOnGesture, { capture: true, passive: true });

el.mute.addEventListener("click", () => { game.unlockAudio(); toggleMute(); });
el.pause.addEventListener("click", () => { game.unlockAudio(); togglePause(); });
el.reset.addEventListener("click", () => { game.unlockAudio(); doReset(); });
el.wrap.addEventListener("contextmenu", (ev) => ev.preventDefault());

function detectTouchDevice() {
  return Boolean(
    (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) ||
    (navigator.maxTouchPoints || 0) > 0
  );
}

function enableTouchUi() {
  el.wrap.classList.add("touch-ui");
  if (el.touch) el.touch.setAttribute("aria-hidden", "false");
}

function syncTouchField(field) {
  const active = touchPointers[field].size > 0;
  touchState[field] = active;
  const btn = touchButtons[field];
  if (btn) {
    btn.classList.toggle("is-pressed", active);
    btn.setAttribute("aria-pressed", String(active));
  }
  buildInput();
}

function releasePointerEverywhere(pointerId) {
  if (pointerId === undefined || pointerId === null) return;
  let changed = false;
  for (const field of Object.keys(touchPointers)) {
    if (touchPointers[field].delete(pointerId)) {
      const active = touchPointers[field].size > 0;
      touchState[field] = active;
      const btn = touchButtons[field];
      if (btn) {
        btn.classList.toggle("is-pressed", active);
        btn.setAttribute("aria-pressed", String(active));
      }
      changed = true;
    }
  }
  if (changed) buildInput();
}

function clearAllTouchPointers() {
  for (const field of Object.keys(touchPointers)) {
    touchPointers[field].clear();
    touchState[field] = false;
    const btn = touchButtons[field];
    if (btn) {
      btn.classList.remove("is-pressed");
      btn.setAttribute("aria-pressed", "false");
    }
  }
}

function bindTouch(id, field) {
  const btn = $(id);
  if (!btn) return;
  touchButtons[field] = btn;
  const onDown = (ev) => {
    ev.preventDefault();
    game.unlockAudio();
    if (ev.pointerType === "touch") enableTouchUi();
    try { btn.setPointerCapture?.(ev.pointerId); } catch {}
    touchPointers[field].add(ev.pointerId);
    syncTouchField(field);
  };
  const onEnd = (ev) => {
    if (!touchPointers[field].delete(ev.pointerId)) return;
    ev.preventDefault();
    try {
      if (btn.hasPointerCapture?.(ev.pointerId)) btn.releasePointerCapture(ev.pointerId);
    } catch {}
    syncTouchField(field);
  };
  const onLeave = (ev) => {
    try {
      if (btn.hasPointerCapture?.(ev.pointerId)) return;
    } catch {}
    if (touchPointers[field].delete(ev.pointerId)) syncTouchField(field);
  };
  btn.addEventListener("pointerdown", onDown);
  btn.addEventListener("pointerup", onEnd);
  btn.addEventListener("pointercancel", onEnd);
  btn.addEventListener("lostpointercapture", onEnd);
  btn.addEventListener("pointerleave", onLeave);
}
window.addEventListener("pointerup", (ev) => releasePointerEverywhere(ev.pointerId));
window.addEventListener("pointercancel", (ev) => releasePointerEverywhere(ev.pointerId));
bindTouch("touch-left-btn", "left");
bindTouch("touch-right-btn", "right");
bindTouch("touch-gas-btn", "gas");
bindTouch("touch-brake-btn", "brake");
bindTouch("touch-drift-btn", "drift");
bindTouch("touch-boost-btn", "boost");

function onResize() { game.resize(el.wrap.clientWidth || window.innerWidth, el.wrap.clientHeight || window.innerHeight); }
window.addEventListener("resize", onResize);
let hudRaf = 0;
let lifecycleSuspended = false;
function stopHudLoop() {
  if (hudRaf) { window.cancelAnimationFrame(hudRaf); hudRaf = 0; }
}
function startHudLoop() {
  if (disposed || lifecycleSuspended || hudRaf) return;
  lastTs = performance.now();
  hudRaf = window.requestAnimationFrame(tick);
}
window.addEventListener("pagehide", (event) => {
  if (event && event.persisted) {
    lifecycleSuspended = true;
    stopHudLoop();
    if (game && typeof game.suspendForLifecycle === "function") game.suspendForLifecycle();
    return;
  }
  disposed = true;
  lifecycleSuspended = false;
  stopHudLoop();
  game.dispose();
});
window.addEventListener("pageshow", (event) => {
  if (event && event.persisted && !disposed) {
    lifecycleSuspended = false;
    if (game && typeof game.resumeFromLifecycle === "function") game.resumeFromLifecycle();
    startHudLoop();
  }
});
window.addEventListener("beforeunload", () => { if (!disposed) { disposed = true; stopHudLoop(); game.dispose(); } });

const coarseQuery = window.matchMedia ? window.matchMedia("(pointer: coarse)") : null;
if (detectTouchDevice()) enableTouchUi();
else if (el.touch) el.touch.setAttribute("aria-hidden", "true");
if (coarseQuery && coarseQuery.addEventListener) {
  coarseQuery.addEventListener("change", (ev) => {
    if (ev.matches) enableTouchUi();
  });
}
const reducedMotion = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
if (el.status) el.status.textContent = reducedMotion
  ? "Reduced motion active | Arrows / WASD drive | Space drift | E / B boost | P pause | R reset | M mute"
  : "Drive: Arrows / WASD | Drift: Space / Shift | Boost: E / B | Pause: P | Reset: R | Mute: M";

let hudTimer = 0;
let lastTs = performance.now();
function tick(ts) {
  if (disposed || lifecycleSuspended) { hudRaf = 0; return; }
  const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1000));
  lastTs = ts;
  hudTimer += dt;
  if (hudTimer >= 0.05) { hudTimer = 0; syncHud(game.getState()); }
  hudRaf = window.requestAnimationFrame(tick);
}

syncHud(game.getState());
hudRaf = window.requestAnimationFrame(tick);
game.mount(el.wrap, { canvas: el.canvas, badgeElements: badges, reducedMotion }).then((res) => {
  if (!res || !res.ok) {
    el.overlay.hidden = false;
    el.overlay.textContent = "WebGL unavailable";
  } else {
    syncHud(game.getState());
  }
});
