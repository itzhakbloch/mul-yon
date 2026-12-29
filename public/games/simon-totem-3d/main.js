import { createGame } from "./game.js";
const canvas = document.getElementById("game-canvas");
const wrap = document.getElementById("game-wrap");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const roundEl = document.getElementById("round");
const streakEl = document.getElementById("streak");
const statusEl = document.getElementById("status-line");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayText = document.getElementById("overlay-text");
const pauseBtn = document.getElementById("pause-btn");
const resetBtn = document.getElementById("reset-btn");
const muteBtn = document.getElementById("mute-btn");
const game = createGame();

function setStatus(t) { statusEl.textContent = t; }
function showOverlay(t, x) { overlayTitle.textContent = t; overlayText.textContent = x; overlay.classList.remove("hidden"); }
function hideOverlay() { overlay.classList.add("hidden"); }
function syncHud(s) {
  scoreEl.textContent = String(s.score);
  bestEl.textContent = String(s.best);
  roundEl.textContent = String(s.round);
  streakEl.textContent = String(s.streak);
  pauseBtn.textContent = s.paused ? "Resume" : "Pause";
  muteBtn.textContent = game.isMuted() ? "Sound: Off" : "Sound: On";
  muteBtn.setAttribute("aria-pressed", game.isMuted() ? "true" : "false");
  if (s.gameOver) {
    showOverlay("SEQUENCE MISSED", "Press R or Reset to try again. Best score is saved locally.");
    setStatus("Game over.");
  } else if (s.paused) {
    showOverlay("PAUSED", "Press P or Pause to resume.");
    setStatus("Paused.");
  } else {
    hideOverlay();
    setStatus(s.inputEnabled ? "Your turn: repeat the sequence." : "Watch the sequence...");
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

canvas.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  wrap.classList.add("touch-ui");
  game.unlockAudio();
  game.handlePointer(e.clientX, e.clientY);
});
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k >= "1" && k <= "4") { game.pressPad(Number(k) - 1); e.preventDefault(); }
  else if (k === "p") { game.togglePause(); syncHud(game.getState()); e.preventDefault(); }
  else if (k === "r") { game.reset(); syncHud(game.getState()); setStatus("Game reset."); e.preventDefault(); }
  else if (k === "m") { toggleMute(); e.preventDefault(); }
});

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
