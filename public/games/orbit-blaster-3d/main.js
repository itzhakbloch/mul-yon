import { createGame } from "./game.js";
const canvas = document.getElementById("game-canvas");
const wrap = document.getElementById("game-wrap");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const livesEl = document.getElementById("lives");
const waveEl = document.getElementById("wave");
const statusEl = document.getElementById("status-line");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const pauseBtn = document.getElementById("pause-btn");
const resetBtn = document.getElementById("reset-btn");
const muteBtn = document.getElementById("mute-btn");
const game = createGame();
const keys = new Set();
const touch = { left: false, right: false, thrust: false };
const touchButtons = {};

function setStatus(t) { statusEl.textContent = t; }
function showOverlay(t, x) { overlayTitle.textContent = t; overlayText.textContent = x; overlay.classList.remove("hidden"); }
function hideOverlay() { overlay.classList.add("hidden"); }
function syncHud(s) {
  scoreEl.textContent = String(s.score);
  bestEl.textContent = String(s.best);
  livesEl.textContent = String(s.lives);
  waveEl.textContent = String(s.wave);
  pauseBtn.textContent = s.paused ? "Resume" : "Pause";
  muteBtn.textContent = game.isMuted() ? "Sound: Off" : "Sound: On";
  muteBtn.setAttribute("aria-pressed", game.isMuted() ? "true" : "false");
  if (s.gameOver) {
    showOverlay("SHIP LOST", "Press R or Reset to fly again. Best score is saved locally.");
    setStatus("Game over.");
  } else if (s.paused) {
    showOverlay("PAUSED", "Press P or Pause to resume.");
    setStatus("Paused.");
  } else {
    hideOverlay();
    setStatus("Blast space rocks and survive the next wave.");
  }
}

const mountResult = game.mount(wrap, { canvas, onState: syncHud });
if (!mountResult.ok) {
  showOverlay("WEBGL UNAVAILABLE", "This 3D game needs WebGL. Try a modern browser with hardware acceleration enabled.");
  setStatus("WebGL unavailable.");
} else {
  syncHud(game.getState());
}
function resize() { const r = wrap.getBoundingClientRect(); game.resize(r.width, r.height); }
window.addEventListener("resize", resize);
resize();

function toggleMute() {
  game.setMuted(!game.isMuted());
  syncHud(game.getState());
  setStatus(game.isMuted() ? "Sound muted." : "Sound on.");
}
pauseBtn.addEventListener("click", () => { game.togglePause(); syncHud(game.getState()); });
resetBtn.addEventListener("click", () => { game.reset(); syncHud(game.getState()); setStatus("Game reset."); });
muteBtn.addEventListener("click", toggleMute);

function syncKeys() {
  const left = keys.has("arrowleft") || keys.has("a") || touch.left;
  const right = keys.has("arrowright") || keys.has("d") || touch.right;
  const up = keys.has("arrowup") || keys.has("w") || touch.thrust;
  game.setRot((right ? 1 : 0) - (left ? 1 : 0));
  game.setThrust(up);
}
function clearInputs() {
  keys.clear();
  for (const field of Object.keys(touch)) {
    touch[field] = false;
    const btn = touchButtons[field];
    if (btn) {
      btn.classList.remove("is-pressed");
      btn.setAttribute("aria-pressed", "false");
    }
  }
  syncKeys();
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === " " || k === "spacebar") { game.fire(); e.preventDefault(); }
  else if (k === "p") { game.togglePause(); syncHud(game.getState()); e.preventDefault(); }
  else if (k === "r") { game.reset(); syncHud(game.getState()); setStatus("Game reset."); e.preventDefault(); }
  else if (k === "m") { toggleMute(); e.preventDefault(); }
  syncKeys();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "w", "s"].includes(k)) e.preventDefault();
});
window.addEventListener("keyup", (e) => { keys.delete(e.key.toLowerCase()); syncKeys(); });

function bindTouchHold(id, field) {
  const btn = document.getElementById(id);
  if (!btn) return;
  touchButtons[field] = btn;
  const setHeld = (on) => {
    touch[field] = on;
    btn.classList.toggle("is-pressed", on);
    btn.setAttribute("aria-pressed", String(on));
    syncKeys();
  };
  const onDown = (ev) => {
    ev.preventDefault();
    wrap.classList.add("touch-ui");
    game.unlockAudio();
    try { btn.setPointerCapture?.(ev.pointerId); } catch {}
    setHeld(true);
  };
  const onEnd = (ev) => { ev.preventDefault(); setHeld(false); };
  btn.addEventListener("pointerdown", onDown);
  btn.addEventListener("pointerup", onEnd);
  btn.addEventListener("pointercancel", onEnd);
  btn.addEventListener("lostpointercapture", onEnd);
  btn.addEventListener("pointerleave", onEnd);
}
bindTouchHold("touch-left-btn", "left");
bindTouchHold("touch-right-btn", "right");
bindTouchHold("touch-thrust-btn", "thrust");
const fireBtn = document.getElementById("touch-fire-btn");
if (fireBtn) {
  fireBtn.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    wrap.classList.add("touch-ui");
    game.unlockAudio();
    fireBtn.classList.add("is-pressed");
    game.fire();
  });
  const clearFire = () => fireBtn.classList.remove("is-pressed");
  fireBtn.addEventListener("pointerup", clearFire);
  fireBtn.addEventListener("pointercancel", clearFire);
  fireBtn.addEventListener("lostpointercapture", clearFire);
}

function unlockAudioOnGesture() {
  if (game.unlockAudio && game.unlockAudio()) {
    window.removeEventListener("pointerdown", unlockAudioOnGesture, true);
    window.removeEventListener("touchstart", unlockAudioOnGesture, true);
    window.removeEventListener("keydown", unlockAudioOnGesture, true);
  }
}
window.addEventListener("pointerdown", unlockAudioOnGesture, { capture: true, passive: true });
window.addEventListener("touchstart", unlockAudioOnGesture, { capture: true, passive: true });
window.addEventListener("keydown", unlockAudioOnGesture, { capture: true, passive: true });

function pauseForLifecycle() {
  clearInputs();
  const st = game.getState();
  if (st.running && !st.paused && !st.gameOver) {
    game.setPaused(true);
    syncHud(game.getState());
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) pauseForLifecycle(); });
window.addEventListener("blur", clearInputs);
window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  const data = event.data;
  if (!data || data.type !== "mul-yon:visibility" || !data.hidden) return;
  pauseForLifecycle();
});
window.addEventListener("beforeunload", () => { game.dispose(); });
