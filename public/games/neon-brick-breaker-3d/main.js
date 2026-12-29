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
let pointerDown = false;

function setStatus(text) { statusEl.textContent = text; }

function showOverlay(title, text) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  overlay.classList.remove("hidden");
}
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
    showOverlay("GAME OVER", "Press R or Reset to try again. Your best score is saved locally.");
    setStatus("Game over. Best score saved locally.");
  } else if (state.paused) {
    showOverlay("PAUSED", "Press P or Pause to resume.");
    setStatus("Paused.");
  } else if (!state.launched) {
    showOverlay("READY", "Move with Arrow Keys / A D / pointer. Press Space or Click to launch.");
    setStatus("Ready to launch.");
  } else {
    hideOverlay();
    setStatus("Keep the ball in play and clear every neon brick.");
  }
}

const mountResult = game.mount(wrap, {
  canvas,
  onState: syncHud
});

if (!mountResult.ok) {
  showOverlay("WEBGL UNAVAILABLE", "This 3D game needs WebGL. Try a modern browser with hardware acceleration enabled.");
  setStatus("WebGL unavailable. 2D fallback is not required for this 3D title.");
} else {
  syncHud(game.getState());
}

function resize() {
  const rect = wrap.getBoundingClientRect();
  game.resize(rect.width, rect.height);
}
window.addEventListener("resize", resize);
resize();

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
  pointerDown = false;
  game.setDirection(0);
  const st = game.getState();
  if (st.running && !st.paused && !st.gameOver) {
    game.setPaused(true);
    syncHud(game.getState());
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pauseForLifecycle();
});
window.addEventListener("blur", () => {
  pointerDown = false;
  game.setDirection(0);
});
window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  const data = event.data;
  if (!data || data.type !== "mul-yon:visibility" || !data.hidden) return;
  pauseForLifecycle();
});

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
  if (key === "arrowleft" || key === "a") { game.setDirection(-1); event.preventDefault(); }
  else if (key === "arrowright" || key === "d") { game.setDirection(1); event.preventDefault(); }
  else if (key === " " || key === "spacebar") { game.launch(); event.preventDefault(); }
  else if (key === "p") { game.togglePause(); syncHud(game.getState()); event.preventDefault(); }
  else if (key === "r") { game.reset(); syncHud(game.getState()); setStatus("Game reset."); event.preventDefault(); }
  else if (key === "m") { toggleMute(); event.preventDefault(); }
});

window.addEventListener("keyup", (event) => {
  const key = event.key.toLowerCase();
  if ((key === "arrowleft" || key === "a") && game) { /* keep simple */ game.setDirection(0); }
  if ((key === "arrowright" || key === "d") && game) { game.setDirection(0); }
});

wrap.addEventListener("pointerdown", (event) => {
  pointerDown = true;
  game.onPointer(event.clientX);
  game.launch();
});
wrap.addEventListener("pointermove", (event) => {
  if (!pointerDown) return;
  game.onPointer(event.clientX);
});
window.addEventListener("pointerup", () => { pointerDown = false; });
window.addEventListener("pointercancel", () => { pointerDown = false; });

window.addEventListener("beforeunload", () => { game.dispose(); });
