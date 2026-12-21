import {
  RALLY_TICK_MS,
  createRallySession,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard
} from "../src/arcade-rally-session.js";

const STORAGE_KEY = "mul-yon.court-rally.scores.v1";
const MAX_SCORES = 10;

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySub = document.getElementById("overlay-sub");
const playBtn = document.getElementById("play-btn");
const muteToggle = document.getElementById("mute-toggle");
const statusLine = document.getElementById("status-line");
const hudScore = document.getElementById("hud-score");
const hudLives = document.getElementById("hud-lives");
const hudStage = document.getElementById("hud-stage");
const hudMode = document.getElementById("hud-mode");
const scoreForm = document.getElementById("score-form");
const scoreTagInput = document.getElementById("score-tag");
const scoreList = document.getElementById("score-list");
const scoreEmpty = document.getElementById("score-empty");
const clearScoresBtn = document.getElementById("clear-scores");
const touchControls = document.getElementById("touch-controls");

const reduceMotionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
let reduceMotion = Boolean(reduceMotionQuery.matches);
if (reduceMotionQuery && typeof reduceMotionQuery.addEventListener === "function") {
  reduceMotionQuery.addEventListener("change", (event) => { reduceMotion = Boolean(event.matches); });
}

let session = createRallySession({ seed: 1, tokenSpend: 0 });
let lastFrameMs = null;
let rafId = 0;
let muted = true;
let audioCtx = null;
let lastMode = "ready";
let lastScore = 0;
let lastLives = 3;
let flashMs = 0;
let shakeMs = 0;
let scoreSavedForRun = false;
let leaderboard = loadScores();
let heldLeft = false;
let heldRight = false;
let pointerActive = false;
let pointerX = null;

function isCoarsePointer() {
  try { return Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch { return false; }
}
function setupTouchVisibility() { touchControls.style.display = isCoarsePointer() ? "grid" : ""; }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function loadScores() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = parseLeaderboard(raw);
    return parsed.ok ? parsed.leaderboard : [];
  } catch { return []; }
}
function persistScores(entries) {
  try { window.localStorage.setItem(STORAGE_KEY, serializeLeaderboard(entries)); } catch { /* ignore */ }
}
function clearScores() {
  leaderboard = [];
  try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  renderScores();
}
function renderScores() {
  while (scoreList.firstChild) scoreList.removeChild(scoreList.firstChild);
  if (!leaderboard.length) { scoreEmpty.hidden = false; return; }
  scoreEmpty.hidden = true;
  for (const entry of leaderboard) {
    const li = document.createElement("li");
    const main = document.createElement("span");
    main.textContent = `${entry.tag} — ${entry.score}`;
    const meta = document.createElement("span");
    meta.className = "score-meta";
    const seconds = Math.floor(entry.elapsedMs / 1000);
    meta.textContent = ` · st${entry.stage} · ${seconds}s${entry.won ? " · clear" : ""}`;
    li.appendChild(main);
    li.appendChild(meta);
    scoreList.appendChild(li);
  }
}

function setStatus(text) { statusLine.textContent = text; }
function modeLabel(mode) {
  switch (mode) {
    case "ready": return "Ready";
    case "playing": return "Running";
    case "paused": return "Paused";
    case "gameover": return "Game Over";
    case "won": return "Clear!";
    default: return "Ready";
  }
}

function getAudioContext() {
  if (muted) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => {});
    return audioCtx;
  } catch { return null; }
}
function beep({ freq = 440, duration = 0.06, type = "sine", gain = 0.035, sweep = 0 }) {
  const ac = getAudioContext();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (sweep !== 0) osc.frequency.linearRampToValueAtTime(Math.max(40, freq + sweep), ac.currentTime + duration);
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(gain, ac.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.connect(g); g.connect(ac.destination);
    osc.start(ac.currentTime);
    osc.stop(ac.currentTime + duration + 0.02);
  } catch { /* ignore */ }
}
function playSfx(name) {
  if (muted) return;
  switch (name) {
    case "start": beep({ freq: 330, duration: 0.07, type: "triangle", gain: 0.03, sweep: 140 }); break;
    case "launch": beep({ freq: 440, duration: 0.06, type: "sine", gain: 0.025, sweep: 120 }); break;
    case "paddle": beep({ freq: 220, duration: 0.04, type: "triangle", gain: 0.02, sweep: 60 }); break;
    case "prism": beep({ freq: 740, duration: 0.05, type: "sine", gain: 0.024, sweep: 120 }); break;
    case "bumper": beep({ freq: 280, duration: 0.06, type: "square", gain: 0.012, sweep: 80 }); break;
    case "stage": beep({ freq: 520, duration: 0.12, type: "triangle", gain: 0.03, sweep: 260 }); break;
    case "miss": beep({ freq: 140, duration: 0.16, type: "sawtooth", gain: 0.025, sweep: -60 }); break;
    case "win": beep({ freq: 440, duration: 0.09, type: "triangle", gain: 0.03, sweep: 220 }); break;
    case "pause": beep({ freq: 280, duration: 0.04, type: "sine", gain: 0.015, sweep: -40 }); break;
    default: break;
  }
}

function updateHud() {
  const st = session.getState();
  const snap = st.snapshot;
  hudScore.textContent = String(snap ? snap.score : 0);
  hudLives.textContent = String(snap ? snap.lives : 0);
  hudStage.textContent = String(snap ? snap.stage : 1);
  hudMode.textContent = modeLabel(st.mode);
}
function showOverlay(title, sub, buttonLabel) {
  overlayTitle.textContent = title;
  overlaySub.textContent = sub;
  playBtn.textContent = buttonLabel;
  overlay.classList.remove("is-hidden");
}
function hideOverlay() { overlay.classList.add("is-hidden"); }
function syncOverlay() {
  const st = session.getState();
  if (st.mode === "ready") showOverlay("COURT RALLY", "Deflect the energy puck. Clear every resonant prism. Keep the court alive.", "Start Rally");
  else if (st.mode === "paused") showOverlay("PAUSED", "Rally frozen. Resume when ready.", "Resume");
  else if (st.mode === "gameover") { const snap = st.snapshot; showOverlay("COURT LOST", `The puck slipped past. Score ${snap ? snap.score : 0}.`, "Run Again"); }
  else if (st.mode === "won") { const snap = st.snapshot; showOverlay("COURT CLEAR", `Every prism resonated. Score ${snap ? snap.score : 0}.`, "Run Again"); }
  else hideOverlay();
}

function ensurePlaying() {
  const st = session.getState();
  if (st.mode === "ready") {
    const res = session.start();
    if (res.ok) { scoreSavedForRun = false; playSfx("start"); setStatus("Rally live. Launch the puck and clear the prisms."); }
    return res.ok;
  }
  if (st.mode === "paused") {
    const res = session.resume();
    if (res.ok) { playSfx("start"); setStatus("Rally resumed."); }
    return res.ok;
  }
  if (st.mode === "gameover" || st.mode === "won") { doRestart(); return session.getState().mode === "playing"; }
  return st.mode === "playing";
}

function doStartOrResume() {
  const st = session.getState();
  if (st.mode === "playing") {
    // launch if attached
    const snap = st.snapshot;
    if (snap && snap.puck && snap.puck.attached) { session.launch(); playSfx("launch"); setStatus("Puck launched."); }
    return;
  }
  if (st.mode === "ready") { ensurePlaying(); const s2 = session.getState(); if (s2.snapshot && s2.snapshot.puck && s2.snapshot.puck.attached) { session.launch(); playSfx("launch"); } }
  else if (st.mode === "paused") { session.resume(); playSfx("start"); setStatus("Rally resumed."); }
  else if (st.mode === "gameover" || st.mode === "won") { doRestart(); }
  syncOverlay(); updateHud();
}

function doRestart() {
  const nextSeed = ((session.getState().seed + 1) >>> 0) || 1;
  session.restart({ seed: nextSeed });
  session.start();
  session.launch();
  scoreSavedForRun = false;
  flashMs = 0; shakeMs = 0;
  playSfx("start");
  setStatus("New rally. Clear every prism.");
  syncOverlay(); updateHud();
}

function doPauseToggle() {
  const st = session.getState();
  if (st.mode === "playing") { session.pause(); playSfx("pause"); setStatus("Paused."); }
  else if (st.mode === "paused") { session.resume(); playSfx("start"); setStatus("Rally resumed."); }
  else if (st.mode === "ready") { doStartOrResume(); }
  syncOverlay(); updateHud();
}

function applyInputDirection() {
  const dir = (heldRight ? 1 : 0) - (heldLeft ? 1 : 0);
  const st = session.getState();
  if (st.mode === "playing") session.setDirection(dir);
}

function onKeyDown(event) {
  if (event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") { event.preventDefault(); heldLeft = true; if (session.getState().mode === "ready") ensurePlaying(); applyInputDirection(); return; }
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") { event.preventDefault(); heldRight = true; if (session.getState().mode === "ready") ensurePlaying(); applyInputDirection(); return; }
  if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    const st = session.getState();
    if (st.mode === "playing") {
      const snap = st.snapshot;
      if (snap && snap.puck && snap.puck.attached) { session.launch(); playSfx("launch"); setStatus("Puck launched."); }
      else doPauseToggle();
    } else { doStartOrResume(); }
    return;
  }
  if (event.key === "p" || event.key === "P") { event.preventDefault(); doPauseToggle(); return; }
  if (event.key === "r" || event.key === "R") { event.preventDefault(); doRestart(); return; }
}
function onKeyUp(event) {
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") { heldLeft = false; applyInputDirection(); }
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") { heldRight = false; applyInputDirection(); }
}

function setupTouchControls() {
  const buttons = touchControls.querySelectorAll("[data-action]");
  for (const btn of buttons) {
    const action = btn.getAttribute("data-action");
    const press = (event) => {
      event.preventDefault();
      if (action === "left") { heldLeft = true; if (session.getState().mode === "ready") ensurePlaying(); applyInputDirection(); }
      if (action === "right") { heldRight = true; if (session.getState().mode === "ready") ensurePlaying(); applyInputDirection(); }
      if (action === "launch") { handleActionButton(); }
    };
    const release = (event) => {
      event.preventDefault();
      if (action === "left") { heldLeft = false; applyInputDirection(); }
      if (action === "right") { heldRight = false; applyInputDirection(); }
    };
    btn.addEventListener("pointerdown", press);
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("pointerleave", release);
    btn.addEventListener("click", (event) => event.preventDefault());
  }
}

function handleActionButton() {
  const st = session.getState();
  if (st.mode === "playing") {
    const snap = st.snapshot;
    if (snap && snap.puck && snap.puck.attached) { session.launch(); playSfx("launch"); setStatus("Puck launched."); }
    else doPauseToggle();
  } else {
    doStartOrResume();
  }
}

function setupPointerPaddle() {
  canvas.addEventListener("pointerdown", (event) => {
    const st = session.getState();
    if (st.mode === "ready") { ensurePlaying(); const s2 = session.getState(); if (s2.snapshot && s2.snapshot.puck && s2.snapshot.puck.attached) { session.launch(); playSfx("launch"); } }
    if (session.getState().mode !== "playing") return;
    pointerActive = true;
    pointerX = eventToCanvasX(event);
    movePaddleToPointer();
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!pointerActive) return;
    pointerX = eventToCanvasX(event);
    movePaddleToPointer();
  });
  const end = () => { pointerActive = false; pointerX = null; };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("pointerleave", end);
}

function eventToCanvasX(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  return (event.clientX - rect.left) * scaleX;
}
function movePaddleToPointer() {
  const st = session.getState();
  if (st.mode !== "playing" || pointerX === null) return;
  const snap = st.snapshot;
  if (!snap) return;
  const target = pointerX - snap.paddle.w / 2;
  const current = snap.paddle.x;
  const dead = 6;
  if (Math.abs(target - current) <= dead) session.setDirection(0);
  else session.setDirection(target < current ? -1 : 1);
}

function setupAudioUnlock() {
  const unlock = () => {
    if (!audioCtx && !muted) getAudioContext();
    else if (audioCtx && audioCtx.state === "suspended") void audioCtx.resume().catch(() => {});
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

function bindUi() {
  playBtn.addEventListener("click", () => { doStartOrResume(); });
  muteToggle.addEventListener("click", () => {
    muted = !muted;
    muteToggle.setAttribute("aria-pressed", muted ? "true" : "false");
    muteToggle.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
    muteToggle.textContent = muted ? "Sound: Off" : "Sound: On";
    if (!muted) getAudioContext();
  });
  scoreForm.addEventListener("submit", (event) => { event.preventDefault(); saveCurrentScore(); });
  clearScoresBtn.addEventListener("click", () => { clearScores(); setStatus("Local scores cleared."); });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  setupTouchControls();
  setupPointerPaddle();
  setupAudioUnlock();
}

function saveCurrentScore() {
  const st = session.getState();
  if (st.mode !== "gameover" && st.mode !== "won") { setStatus("Finish a run before saving a score."); return; }
  if (scoreSavedForRun) { setStatus("Score already saved for this run."); return; }
  const tag = normalizeLeaderboardTag(scoreTagInput.value || "AAA");
  scoreTagInput.value = tag;
  const result = session.recordScore({ tag });
  if (!result.ok) { setStatus(result.error || "Could not save score."); return; }
  scoreSavedForRun = true;
  leaderboard = result.state.leaderboard;
  persistScores(leaderboard);
  renderScores();
  setStatus(`Saved local score for ${tag}.`);
}

function onRunTransition(nextState) {
  const mode = nextState.mode;
  if (mode === lastMode) return;
  if (mode === "gameover") { playSfx("miss"); setStatus("Court lost. Save a local tag or run again."); if (!reduceMotion) { shakeMs = 180; flashMs = 120; } }
  else if (mode === "won") { playSfx("win"); setStatus("Court clear. Save a local tag or run again."); if (!reduceMotion) { flashMs = 160; } }
  else if (mode === "paused") { setStatus("Paused."); }
  lastMode = mode;
  syncOverlay();
}

function onScoreSignals(nextState, events) {
  const snap = nextState.snapshot;
  if (!snap) return;
  if (snap.score > lastScore) playSfx("prism");
  if (snap.lives < lastLives && nextState.mode === "playing") { playSfx("miss"); if (!reduceMotion) { shakeMs = 140; flashMs = 90; } }
  for (const ev of events || []) {
    if (ev.type === "paddle") playSfx("paddle");
    if (ev.type === "bumper") playSfx("bumper");
    if (ev.type === "stage-clear") playSfx("stage");
  }
  lastScore = snap.score;
  lastLives = snap.lives;
}

// ----- Rendering -----

const COLORS = {
  bgTop: "#1a4f8a",
  bgMid: "#3a7ab8",
  bgBottom: "#f2b07a",
  wall: "#d8c7a0",
  paddle: "#ff9a3d",
  paddleDark: "#c85a18",
  paddleCore: "#ffe0a8",
  puck: "#ffd36a",
  puckEdge: "#fff3bf",
  bumper: "#7a6a5a",
  bumperEdge: "#ffe0a8"
};
const PRISM_COLORS = { teal: "#45d6c2", amber: "#ffbf5f", slate: "#8fb3d8", gold: "#ffd36a" };

function clear() { ctx.clearRect(0, 0, canvas.width, canvas.height); }

function drawBackground() {
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, COLORS.bgTop);
  g.addColorStop(0.55, COLORS.bgMid);
  g.addColorStop(1, COLORS.bgBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // sun glow
  const glow = ctx.createRadialGradient(canvas.width * 0.75, canvas.height * 0.72, 10, canvas.width * 0.75, canvas.height * 0.72, 180);
  glow.addColorStop(0, "rgba(255, 232, 160, 0.45)");
  glow.addColorStop(1, "rgba(255, 160, 90, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // court lines
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, canvas.width - 36, canvas.height - 36);
  ctx.beginPath();
  ctx.moveTo(18, canvas.height * 0.58);
  ctx.lineTo(canvas.width - 18, canvas.height * 0.58);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.height * 0.58, 54, 0, Math.PI * 2);
  ctx.stroke();

  // border frame
  ctx.strokeStyle = "#ffe6b055";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
}

function drawBumpers(bumpers) {
  for (const b of bumpers) {
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(b.x + 3, b.y + 5, b.w, b.h);
    ctx.fillStyle = "#5a4a3e";
    ctx.fillRect(b.x, b.y + b.h - 4, b.w, 4);
    const top = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    top.addColorStop(0, "#b8a898");
    top.addColorStop(1, COLORS.bumper);
    ctx.fillStyle = top;
    ctx.fillRect(b.x, b.y, b.w, b.h - 4);
    ctx.strokeStyle = COLORS.bumperEdge;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  }
}

function drawPrisms(prisms) {
  for (const p of prisms) {
    if (!p.active) continue;
    const color = PRISM_COLORS[p.kind] || PRISM_COLORS.teal;
    const depth = 4;
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(p.x + 2, p.y + depth + 2, p.w, p.h - 2);
    ctx.fillStyle = "#00000033";
    ctx.fillRect(p.x, p.y + p.h - depth, p.w, depth);
    const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
    g.addColorStop(0, "#ffffffaa");
    g.addColorStop(0.18, color);
    g.addColorStop(1, "#00000033");
    ctx.fillStyle = g;
    ctx.globalAlpha = p.hp > 1 ? 1 : 0.9;
    ctx.fillRect(p.x, p.y, p.w, p.h - depth);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#ffffff66";
    ctx.lineWidth = 1;
    ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - depth - 1);
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(p.x + 3, p.y + 2, p.w - 6, 2);
    if (p.hp > 1) {
      ctx.fillStyle = "#2a1f18aa";
      ctx.fillRect(p.x + p.w * 0.35, p.y + p.h * 0.28, p.w * 0.3, p.h * 0.34);
      ctx.strokeStyle = "#fff0bf";
      ctx.strokeRect(p.x + p.w * 0.35 + 0.5, p.y + p.h * 0.28 + 0.5, p.w * 0.3 - 1, p.h * 0.34 - 1);
    }
  }
}

function drawPaddle(paddle) {
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(paddle.x + paddle.w / 2, paddle.y + paddle.h + 9, paddle.w * 0.52, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Extruded underside gives the paddle real thickness.
  ctx.fillStyle = "#7a3608";
  drawRoundedRect(paddle.x, paddle.y + 4, paddle.w, paddle.h, 7);
  ctx.fill();
  const g = ctx.createLinearGradient(paddle.x, paddle.y, paddle.x, paddle.y + paddle.h);
  g.addColorStop(0, "#ffd08a");
  g.addColorStop(1, COLORS.paddleDark);
  ctx.fillStyle = g;
  drawRoundedRect(paddle.x, paddle.y, paddle.w, paddle.h, 7);
  ctx.fill();
  ctx.fillStyle = COLORS.paddleCore;
  ctx.fillRect(paddle.x + 12, paddle.y + 3, paddle.w - 24, 3);
  ctx.strokeStyle = "#fff2cfaa";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawRoundedRect(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawPuck(puck) {
  if (!reduceMotion) {
    ctx.strokeStyle = "rgba(255, 220, 120, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, puck.r + 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath();
  ctx.arc(puck.x + 2, puck.y + 3, puck.r + 1, 0, Math.PI * 2);
  ctx.fill();
  // Extruded brass side wall under the puck's top face.
  ctx.fillStyle = "#9a5a14";
  ctx.beginPath();
  ctx.arc(puck.x, puck.y + 3, puck.r, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(puck.x - puck.r * 0.35, puck.y - puck.r * 0.35, puck.r * 0.2, puck.x, puck.y, puck.r);
  g.addColorStop(0, "#fff8d0");
  g.addColorStop(0.6, COLORS.puck);
  g.addColorStop(1, "#d98a24");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(puck.x, puck.y, puck.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLORS.puckEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = "#ffffffcc";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(puck.x, puck.y, puck.r - 1, Math.PI * 1.05, Math.PI * 1.75);
  ctx.stroke();
}

function drawFrame() {
  const st = session.getState();
  const snap = st.snapshot;
  clear();
  const shake = (!reduceMotion && shakeMs > 0) ? Math.sin(shakeMs * 0.8) * 2 : 0;
  ctx.save();
  ctx.translate(shake, 0);
  drawBackground();
  if (snap) {
    drawBumpers(snap.bumpers);
    drawPrisms(snap.prisms);
    drawPaddle(snap.paddle);
    drawPuck(snap.puck);
  }
  ctx.restore();
  if (!reduceMotion && flashMs > 0) {
    ctx.fillStyle = `rgba(255, 211, 106, ${clamp(flashMs / 180, 0, 0.18)})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

function tick(nowMs) {
  if (lastFrameMs === null) lastFrameMs = nowMs;
  const dt = clamp(nowMs - lastFrameMs, 0, 50);
  lastFrameMs = nowMs;
  if (flashMs > 0) flashMs = Math.max(0, flashMs - dt);
  if (shakeMs > 0) shakeMs = Math.max(0, shakeMs - dt);

  const stBefore = session.getState();
  if (stBefore.mode === "playing") {
    // Keep pointer-follow direction fresh.
    if (pointerActive) movePaddleToPointer();
    else applyInputDirection();
    const result = session.step(dt);
    onScoreSignals(result.state, result.events || []);
    onRunTransition(result.state);
  } else {
    // allow overlay/state changes to reflect
    onRunTransition(session.getState());
  }
  updateHud();
  drawFrame();
  rafId = window.requestAnimationFrame(tick);
}

function boot() {
  setupTouchVisibility();
  bindUi();
  renderScores();
  syncOverlay();
  updateHud();
  drawFrame();
  rafId = window.requestAnimationFrame(tick);
  // Expose for debug/testing in console (no global mutation of game logic).
  window.__courtRally = { getState: () => session.getState(), restart: () => doRestart() };
}

boot();
