import { createGame } from "./game.js";
const canvas = document.getElementById("game-canvas");
const wrap = document.getElementById("game-wrap");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const livesEl = document.getElementById("lives");
const levelEl = document.getElementById("level");
const statusEl = document.getElementById("status-line");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const pauseBtn = document.getElementById("pause-btn");
const resetBtn = document.getElementById("reset-btn");
const muteBtn = document.getElementById("mute-btn");
const game = createGame();

function setStatus(text) { statusEl.textContent = text; }
function showOverlay(title, text) { overlayTitle.textContent = title; overlayText.textContent = text; overlay.classList.remove("hidden"); }
function hideOverlay() { overlay.classList.add("hidden"); }
function syncHud(state) {
  scoreEl.textContent = String(state.score);
  bestEl.textContent = String(state.best);
  livesEl.textContent = String(state.lives);
  levelEl.textContent = String(state.level);
  pauseBtn.textContent = state.paused ? "Resume" : "Pause";
  muteBtn.textContent = game.isMuted() ? "Sound: Off" : "Sound: On";
  muteBtn.setAttribute("aria-pressed", game.isMuted() ? "true" : "false");
  if (state.gameOver) {
    showOverlay("GAME OVER", "You ran out of lives. Press R or Reset to try again. Best score is saved locally.");
    setStatus("Game over.");
  } else if (state.paused) {
    showOverlay("PAUSED", "Press P or Pause to resume.");
    setStatus("Paused.");
  } else {
    hideOverlay();
    setStatus("Hop forward across traffic and river logs.");
  }
}

const mountResult = game.mount(wrap, { canvas, onState: syncHud });
if (!mountResult.ok) {
  showOverlay("WEBGL UNAVAILABLE", "This 3D game needs WebGL. Try a modern browser with hardware acceleration enabled.");
  setStatus("WebGL unavailable.");
} else {
  syncHud(game.getState());
}
function resize() { const rect = wrap.getBoundingClientRect(); game.resize(rect.width, rect.height); }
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

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "arrowup" || key === "w") { game.move(0, -1); event.preventDefault(); }
  else if (key === "arrowdown" || key === "s") { game.move(0, 1); event.preventDefault(); }
  else if (key === "arrowleft" || key === "a") { game.move(-1, 0); event.preventDefault(); }
  else if (key === "arrowright" || key === "d") { game.move(1, 0); event.preventDefault(); }
  else if (key === "p") { game.togglePause(); syncHud(game.getState()); event.preventDefault(); }
  else if (key === "r") { game.reset(); syncHud(game.getState()); setStatus("Game reset."); event.preventDefault(); }
  else if (key === "m") { toggleMute(); event.preventDefault(); }
});

function bindTouchMove(id, dx, dy) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    wrap.classList.add("touch-ui");
    game.unlockAudio();
    btn.classList.add("is-pressed");
    game.move(dx, dy);
  });
  const clearPressed = () => btn.classList.remove("is-pressed");
  btn.addEventListener("pointerup", clearPressed);
  btn.addEventListener("pointercancel", clearPressed);
  btn.addEventListener("pointerleave", clearPressed);
  btn.addEventListener("lostpointercapture", clearPressed);
}
bindTouchMove("touch-up-btn", 0, -1);
bindTouchMove("touch-down-btn", 0, 1);
bindTouchMove("touch-left-btn", -1, 0);
bindTouchMove("touch-right-btn", 1, 0);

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
  const st = game.getState();
  if (st.running && !st.paused && !st.gameOver) {
    game.setPaused(true);
    syncHud(game.getState());
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) pauseForLifecycle(); });
window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  const data = event.data;
  if (!data || data.type !== "mul-yon:visibility" || !data.hidden) return;
  pauseForLifecycle();
});
window.addEventListener("beforeunload", () => { game.dispose(); });
