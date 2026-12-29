import { createGame } from "./game.js";
const canvas = document.getElementById("game-canvas");
const wrap = document.getElementById("game-wrap");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const ballsEl = document.getElementById("balls");
const comboEl = document.getElementById("combo");
const statusEl = document.getElementById("status-line");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const pauseBtn = document.getElementById("pause-btn");
const resetBtn = document.getElementById("reset-btn");
const muteBtn = document.getElementById("mute-btn");
const game = createGame();
const keyFlippers = { left: false, right: false };
const touchFlippers = { left: false, right: false };
const appliedFlippers = { left: false, right: false };

function setStatus(t) { statusEl.textContent = t; }
function showOverlay(t, x) { overlayTitle.textContent = t; overlayText.textContent = x; overlay.classList.remove("hidden"); }
function hideOverlay() { overlay.classList.add("hidden"); }
function syncHud(s) {
  scoreEl.textContent = String(s.score);
  bestEl.textContent = String(s.best);
  ballsEl.textContent = String(s.balls);
  comboEl.textContent = String(s.combo);
  pauseBtn.textContent = s.paused ? "Resume" : "Pause";
  muteBtn.textContent = game.isMuted() ? "Sound: Off" : "Sound: On";
  muteBtn.setAttribute("aria-pressed", game.isMuted() ? "true" : "false");
  if (s.gameOver) {
    showOverlay("GAME OVER", "No balls left. Press R or Reset to play again. Best score is saved locally.");
    setStatus("Game over.");
  } else if (s.paused) {
    showOverlay("PAUSED", "Press P or Pause to resume.");
    setStatus("Paused.");
  } else {
    hideOverlay();
    setStatus("Keep the ball in play and hit bumpers for combo points.");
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

function syncFlippers() {
  const left = keyFlippers.left || touchFlippers.left;
  const right = keyFlippers.right || touchFlippers.right;
  if (left !== appliedFlippers.left) {
    appliedFlippers.left = left;
    game.setFlipper("left", left);
  }
  if (right !== appliedFlippers.right) {
    appliedFlippers.right = right;
    game.setFlipper("right", right);
  }
}
function clearInputs() {
  keyFlippers.left = false;
  keyFlippers.right = false;
  touchFlippers.left = false;
  touchFlippers.right = false;
  for (const id of ["touch-left-btn", "touch-right-btn"]) {
    const btn = document.getElementById(id);
    if (btn) {
      btn.classList.remove("is-pressed");
      btn.setAttribute("aria-pressed", "false");
    }
  }
  syncFlippers();
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "z" || k === "arrowleft") { keyFlippers.left = true; syncFlippers(); e.preventDefault(); }
  else if (k === "/" || k === "arrowright") { keyFlippers.right = true; syncFlippers(); e.preventDefault(); }
  else if (k === " " || k === "spacebar") { game.launch(); e.preventDefault(); }
  else if (k === "p") { game.togglePause(); syncHud(game.getState()); e.preventDefault(); }
  else if (k === "r") { game.reset(); syncHud(game.getState()); setStatus("Game reset."); e.preventDefault(); }
  else if (k === "m") { toggleMute(); e.preventDefault(); }
});
window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  if (k === "z" || k === "arrowleft") { keyFlippers.left = false; syncFlippers(); }
  if (k === "/" || k === "arrowright") { keyFlippers.right = false; syncFlippers(); }
});

function bindTouchFlipper(id, side) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.setAttribute("aria-pressed", "false");
  const setHeld = (on) => {
    touchFlippers[side] = on;
    btn.classList.toggle("is-pressed", on);
    btn.setAttribute("aria-pressed", String(on));
    syncFlippers();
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
bindTouchFlipper("touch-left-btn", "left");
bindTouchFlipper("touch-right-btn", "right");
const launchBtn = document.getElementById("touch-launch-btn");
if (launchBtn) {
  launchBtn.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    wrap.classList.add("touch-ui");
    game.unlockAudio();
    launchBtn.classList.add("is-pressed");
    game.launch();
  });
  const clearLaunch = () => launchBtn.classList.remove("is-pressed");
  launchBtn.addEventListener("pointerup", clearLaunch);
  launchBtn.addEventListener("pointercancel", clearLaunch);
  launchBtn.addEventListener("lostpointercapture", clearLaunch);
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
