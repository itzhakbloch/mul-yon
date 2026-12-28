import { createGame } from "./game.js";

const canvas = document.getElementById("game-canvas");
const wrap = document.getElementById("game-wrap");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const lengthEl = document.getElementById("length");
const speedEl = document.getElementById("speed");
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
  scoreEl.textContent = String(state.score); bestEl.textContent = String(state.best); lengthEl.textContent = String(state.length); speedEl.textContent = String(state.speed);
  pauseBtn.textContent = state.paused ? "Resume" : "Pause";
  muteBtn.textContent = game.isMuted() ? "Sound: Off" : "Sound: On";
  muteBtn.setAttribute("aria-pressed", game.isMuted() ? "true" : "false");
  if (state.gameOver) { showOverlay("GAME OVER", "You crashed. Press R or Reset to play again. Best score is saved locally."); setStatus("Game over."); }
  else if (state.paused) { showOverlay("PAUSED", "Press P or Pause to resume."); setStatus("Paused."); }
  else { hideOverlay(); setStatus("Steer the viper, eat fruit, and avoid walls."); }
}
const mountResult = game.mount(wrap, { canvas, onState: syncHud });
if (!mountResult.ok) { showOverlay("WEBGL UNAVAILABLE", "This 3D game needs WebGL. Try a modern browser with hardware acceleration enabled."); setStatus("WebGL unavailable."); } else { syncHud(game.getState()); }
function resize() { const rect = wrap.getBoundingClientRect(); game.resize(rect.width, rect.height); }
window.addEventListener("resize", resize); resize();
function toggleMute() { game.setMuted(!game.isMuted()); syncHud(game.getState()); setStatus(game.isMuted() ? "Sound muted." : "Sound on."); }
pauseBtn.addEventListener("click", () => { game.togglePause(); syncHud(game.getState()); });
resetBtn.addEventListener("click", () => { game.reset(); syncHud(game.getState()); setStatus("Game reset."); });
muteBtn.addEventListener("click", toggleMute);
window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "arrowup" || key === "w") { game.setDirection(0, -1); event.preventDefault(); }
  else if (key === "arrowdown" || key === "s") { game.setDirection(0, 1); event.preventDefault(); }
  else if (key === "arrowleft" || key === "a") { game.setDirection(-1, 0); event.preventDefault(); }
  else if (key === "arrowright" || key === "d") { game.setDirection(1, 0); event.preventDefault(); }
  else if (key === "p") { game.togglePause(); syncHud(game.getState()); event.preventDefault(); }
  else if (key === "r") { game.reset(); syncHud(game.getState()); setStatus("Game reset."); event.preventDefault(); }
  else if (key === "m") { toggleMute(); event.preventDefault(); }
});
window.addEventListener("beforeunload", () => { game.dispose(); });
