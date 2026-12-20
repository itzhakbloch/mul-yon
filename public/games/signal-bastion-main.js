import {
  BASTION_TICK_MS,
  createBastionSession,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard
} from "../src/arcade-bastion-session.js";

const STORAGE_KEY = "mul-yon.signal-bastion.scores.v1";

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

let session = createBastionSession({ seed: 1, tokenSpend: 0 });
let lastFrameMs = null;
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
let fireHeld = false;
let fireCooldownMs = 0;
const particles = [];

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function isCoarsePointer() { try { return Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch { return false; } }
function setupTouchVisibility() { touchControls.style.display = isCoarsePointer() ? "grid" : ""; }

function loadScores() {
  try { const raw = window.localStorage.getItem(STORAGE_KEY); if (!raw) return []; const p = parseLeaderboard(raw); return p.ok ? p.leaderboard : []; } catch { return []; }
}
function persistScores(entries) { try { window.localStorage.setItem(STORAGE_KEY, serializeLeaderboard(entries)); } catch { /* ignore */ } }
function clearScores() { leaderboard = []; try { window.localStorage.removeItem(STORAGE_KEY); } catch {} renderScores(); }
function renderScores() {
  while (scoreList.firstChild) scoreList.removeChild(scoreList.firstChild);
  if (!leaderboard.length) { scoreEmpty.hidden = false; return; }
  scoreEmpty.hidden = true;
  for (const entry of leaderboard) {
    const li = document.createElement("li");
    const main = document.createElement("span"); main.textContent = `${entry.tag} — ${entry.score}`;
    const meta = document.createElement("span"); meta.className = "score-meta";
    meta.textContent = ` · st${entry.stage} · ${Math.floor(entry.elapsedMs / 1000)}s${entry.won ? " · clear" : ""}`;
    li.appendChild(main); li.appendChild(meta); scoreList.appendChild(li);
  }
}

function setStatus(text) { statusLine.textContent = text; }
function modeLabel(mode) { switch (mode) { case "ready": return "Ready"; case "playing": return "Running"; case "paused": return "Paused"; case "gameover": return "Game Over"; case "won": return "Clear!"; default: return "Ready"; } }

function getAudioContext() {
  if (muted) return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try { if (!audioCtx) audioCtx = new Ctx(); if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => {}); return audioCtx; } catch { return null; }
}
function beep({ freq = 440, duration = 0.06, type = "sine", gain = 0.035, sweep = 0 }) {
  const ac = getAudioContext(); if (!ac) return;
  try {
    const osc = ac.createOscillator(); const g = ac.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (sweep !== 0) osc.frequency.linearRampToValueAtTime(Math.max(40, freq + sweep), ac.currentTime + duration);
    g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(gain, ac.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.connect(g); g.connect(ac.destination); osc.start(ac.currentTime); osc.stop(ac.currentTime + duration + 0.02);
  } catch { /* ignore */ }
}
function playSfx(name) {
  if (muted) return;
  switch (name) {
    case "start": beep({ freq: 300, duration: 0.07, type: "triangle", gain: 0.03, sweep: 140 }); break;
    case "fire": beep({ freq: 520, duration: 0.04, type: "square", gain: 0.015, sweep: -120 }); break;
    case "hit": beep({ freq: 420, duration: 0.05, type: "sawtooth", gain: 0.018, sweep: -80 }); break;
    case "boom": beep({ freq: 180, duration: 0.1, type: "sawtooth", gain: 0.025, sweep: -90 }); break;
    case "pulse": beep({ freq: 220, duration: 0.12, type: "triangle", gain: 0.03, sweep: 260 }); break;
    case "stage": beep({ freq: 520, duration: 0.12, type: "triangle", gain: 0.03, sweep: 260 }); break;
    case "damage": beep({ freq: 120, duration: 0.16, type: "sawtooth", gain: 0.03, sweep: -40 }); break;
    case "win": beep({ freq: 440, duration: 0.09, type: "triangle", gain: 0.03, sweep: 220 }); break;
    case "pause": beep({ freq: 280, duration: 0.04, type: "sine", gain: 0.015, sweep: -40 }); break;
    default: break;
  }
}

function updateHud() {
  const st = session.getState(); const snap = st.snapshot;
  hudScore.textContent = String(snap ? snap.score : 0);
  hudLives.textContent = String(snap ? snap.lives : 0);
  hudStage.textContent = String(snap ? snap.stage : 1);
  hudMode.textContent = modeLabel(st.mode);
}
function showOverlay(title, sub, buttonLabel) { overlayTitle.textContent = title; overlaySub.textContent = sub; playBtn.textContent = buttonLabel; overlay.classList.remove("is-hidden"); }
function hideOverlay() { overlay.classList.add("is-hidden"); }
function syncOverlay() {
  const st = session.getState();
  if (st.mode === "ready") showOverlay("SIGNAL BASTION", "Defend the relay towers. Intercept descending telemetry shards with your deflector turret.", "Start Defense");
  else if (st.mode === "paused") showOverlay("PAUSED", "Defense frozen. Resume when ready.", "Resume");
  else if (st.mode === "gameover") { const snap = st.snapshot; showOverlay("BASTION LOST", `The relay line fell. Score ${snap ? snap.score : 0}.`, "Run Again"); }
  else if (st.mode === "won") { const snap = st.snapshot; showOverlay("BASTION SECURE", `All waves cleared. Score ${snap ? snap.score : 0}.`, "Run Again"); }
  else hideOverlay();
}

function ensurePlaying() {
  const st = session.getState();
  if (st.mode === "ready") { const res = session.start(); if (res.ok) { scoreSavedForRun = false; playSfx("start"); setStatus("Defense active. Intercept the shards."); } return res.ok; }
  if (st.mode === "paused") { const res = session.resume(); if (res.ok) { playSfx("start"); setStatus("Defense resumed."); } return res.ok; }
  if (st.mode === "gameover" || st.mode === "won") { doRestart(); return session.getState().mode === "playing"; }
  return st.mode === "playing";
}
function doStartOrResume() {
  const st = session.getState();
  if (st.mode === "playing") return;
  if (st.mode === "ready") ensurePlaying();
  else if (st.mode === "paused") { session.resume(); playSfx("start"); setStatus("Defense resumed."); }
  else if (st.mode === "gameover" || st.mode === "won") doRestart();
  syncOverlay(); updateHud();
}
function doRestart() {
  const nextSeed = ((session.getState().seed + 1) >>> 0) || 1;
  session.restart({ seed: nextSeed }); session.start();
  scoreSavedForRun = false; flashMs = 0; shakeMs = 0; particles.length = 0;
  playSfx("start"); setStatus("New defense. Protect the relay towers."); syncOverlay(); updateHud();
}
function doPauseToggle() {
  const st = session.getState();
  if (st.mode === "playing") { session.pause(); playSfx("pause"); setStatus("Paused."); }
  else if (st.mode === "paused") { session.resume(); playSfx("start"); setStatus("Defense resumed."); }
  else if (st.mode === "ready") ensurePlaying();
  syncOverlay(); updateHud();
}

function applyDirection() {
  const dir = (heldRight ? 1 : 0) - (heldLeft ? 1 : 0);
  const st = session.getState();
  if (st.mode === "playing") session.setDirection(dir);
}
function tryFire() {
  const st = session.getState();
  if (st.mode !== "playing") return;
  const res = session.fire();
  if (res.ok) playSfx("fire");
}
function tryPulse() {
  const st = session.getState();
  if (st.mode !== "playing") return;
  const res = session.pulse();
  if (res.ok) { playSfx("pulse"); if (!reduceMotion) flashMs = 100; }
  else if (res.code === "cooldown") setStatus("Pulse recharging.");
}

function spawnParticles(x, y, color, count) {
  if (reduceMotion) return;
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count;
    particles.push({ x, y, vx: Math.cos(angle) * (40 + (i % 3) * 20), vy: Math.sin(angle) * (40 + (i % 3) * 20), life: 300, maxLife: 300, color });
  }
}

function onKeyDown(event) {
  if (event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") { event.preventDefault(); heldLeft = true; if (session.getState().mode === "ready") ensurePlaying(); applyDirection(); return; }
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") { event.preventDefault(); heldRight = true; if (session.getState().mode === "ready") ensurePlaying(); applyDirection(); return; }
  if (event.key === " " || event.key === "f" || event.key === "F") { event.preventDefault(); if (session.getState().mode === "ready") { ensurePlaying(); } fireHeld = true; tryFire(); return; }
  if (event.key === "e" || event.key === "E") { event.preventDefault(); if (session.getState().mode === "ready") ensurePlaying(); tryPulse(); return; }
  if (event.key === "p" || event.key === "P") { event.preventDefault(); doPauseToggle(); return; }
  if (event.key === "r" || event.key === "R") { event.preventDefault(); doRestart(); return; }
  if (event.key === "Enter") { event.preventDefault(); doStartOrResume(); return; }
}
function onKeyUp(event) {
  if (event.key === "ArrowLeft" || event.key === "a" || event.key === "A") { heldLeft = false; applyDirection(); }
  if (event.key === "ArrowRight" || event.key === "d" || event.key === "D") { heldRight = false; applyDirection(); }
  if (event.key === " " || event.key === "f" || event.key === "F") { fireHeld = false; }
}

function setupTouchControls() {
  const buttons = touchControls.querySelectorAll("[data-action]");
  for (const btn of buttons) {
    const action = btn.getAttribute("data-action");
    const press = (event) => {
      event.preventDefault();
      if (action === "left") { heldLeft = true; if (session.getState().mode === "ready") ensurePlaying(); applyDirection(); }
      else if (action === "right") { heldRight = true; if (session.getState().mode === "ready") ensurePlaying(); applyDirection(); }
      else if (action === "fire") { if (session.getState().mode === "ready") ensurePlaying(); fireHeld = true; tryFire(); }
      else if (action === "pulse") { if (session.getState().mode === "ready") ensurePlaying(); tryPulse(); }
      else if (action === "pause") { doPauseToggle(); }
    };
    const release = (event) => {
      event.preventDefault();
      if (action === "left") { heldLeft = false; applyDirection(); }
      if (action === "right") { heldRight = false; applyDirection(); }
      if (action === "fire") { fireHeld = false; }
    };
    btn.addEventListener("pointerdown", press);
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("pointerleave", release);
    btn.addEventListener("click", (e) => e.preventDefault());
  }
}

function setupAudioUnlock() {
  const unlock = () => { if (!audioCtx && !muted) getAudioContext(); else if (audioCtx && audioCtx.state === "suspended") void audioCtx.resume().catch(() => {}); };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}
function bindUi() {
  playBtn.addEventListener("click", () => { doStartOrResume(); });
  muteToggle.addEventListener("click", () => { muted = !muted; muteToggle.setAttribute("aria-pressed", muted ? "true" : "false"); muteToggle.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound"); muteToggle.textContent = muted ? "Sound: Off" : "Sound: On"; if (!muted) getAudioContext(); });
  scoreForm.addEventListener("submit", (event) => { event.preventDefault(); saveCurrentScore(); });
  clearScoresBtn.addEventListener("click", () => { clearScores(); setStatus("Local scores cleared."); });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  setupTouchControls();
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
  scoreSavedForRun = true; leaderboard = result.state.leaderboard; persistScores(leaderboard); renderScores(); setStatus(`Saved local score for ${tag}.`);
}

function onRunTransition(nextState) {
  const mode = nextState.mode; if (mode === lastMode) return;
  if (mode === "gameover") { playSfx("damage"); setStatus("Bastion lost. Save a local tag or run again."); if (!reduceMotion) { shakeMs = 180; flashMs = 120; } }
  else if (mode === "won") { playSfx("win"); setStatus("Bastion secure. Save a local tag or run again."); if (!reduceMotion) { flashMs = 160; } }
  else if (mode === "paused") { setStatus("Paused."); }
  lastMode = mode; syncOverlay();
}

function onScoreSignals(nextState, events) {
  const snap = nextState.snapshot; if (!snap) return;
  for (const ev of events || []) {
    if (ev.type === "shard-destroyed") { playSfx("boom"); spawnParticles((ev.x || 240), (ev.y || 200), "#f0c77b", 6); }
    if (ev.type === "shard-hit") playSfx("hit");
    if (ev.type === "tower-hit" || ev.type === "tower-destroyed" || ev.type === "breach") { playSfx("damage"); if (!reduceMotion) { shakeMs = 120; flashMs = 80; } }
    if (ev.type === "stage-clear") playSfx("stage");
  }
  if (snap.score > lastScore && (!events || !events.some((e) => e.type === "shard-destroyed"))) playSfx("hit");
  lastScore = snap.score; lastLives = snap.lives;
}

// ----- Rendering -----
const COLORS = { bg: "#0f1118", turret: "#7ee0c6", turretCore: "#f0c77b", shot: "#f0c77b", tower: "#5a6472", towerEdge: "#9de3d088", towerDead: "#2a2f3a", shardDrifter: "#9de3d0", shardZigzag: "#f0c77b", shardArmored: "#ff8e86", text: "#e8f0f3" };

function clear() { ctx.fillStyle = COLORS.bg; ctx.fillRect(0, 0, canvas.width, canvas.height); }
function drawBackground() {
  ctx.save(); ctx.strokeStyle = "#ffffff08"; ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += 40) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, canvas.height); ctx.stroke(); }
  for (let y = 0; y <= canvas.height; y += 40) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(canvas.width, y + 0.5); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = "#83d8c033"; ctx.lineWidth = 2; ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);
}
function drawTowers(towers) {
  for (const t of towers) {
    ctx.fillStyle = t.alive ? COLORS.tower : COLORS.towerDead;
    ctx.fillRect(t.x, t.y, t.w, t.h);
    ctx.strokeStyle = t.alive ? COLORS.towerEdge : "#ffffff11";
    ctx.lineWidth = 1.5; ctx.strokeRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1);
    if (t.alive) {
      // hp pips
      for (let i = 0; i < t.maxHp; i += 1) {
        ctx.fillStyle = i < t.hp ? "#7ee0c6" : "#2a2f3a";
        ctx.fillRect(t.x + 6 + i * 14, t.y + t.h - 8, 10, 4);
      }
    }
  }
}
function drawTurret(turret, shieldTicks) {
  ctx.fillStyle = COLORS.turret;
  ctx.fillRect(turret.x, turret.y, turret.w, turret.h);
  ctx.fillStyle = COLORS.turretCore;
  ctx.fillRect(turret.x + turret.w / 2 - 4, turret.y - 8, 8, 10);
  ctx.strokeStyle = "#ffffff44"; ctx.lineWidth = 1; ctx.strokeRect(turret.x + 0.5, turret.y + 0.5, turret.w - 1, turret.h - 1);
  if (shieldTicks > 0 && !reduceMotion) {
    ctx.save(); ctx.strokeStyle = "#f0c77baa"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(turret.x + turret.w / 2, turret.y + turret.h / 2, 48, Math.PI, 0); ctx.stroke(); ctx.restore();
  }
}
function drawShots(shots) {
  ctx.fillStyle = COLORS.shot;
  for (const s of shots) {
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
  }
}
function drawShards(shards) {
  for (const s of shards) {
    if (!s.alive) continue;
    const color = s.kind === "armored" ? COLORS.shardArmored : s.kind === "zigzag" ? COLORS.shardZigzag : COLORS.shardDrifter;
    ctx.save(); ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (s.kind === "drifter") { // diamond
      ctx.moveTo(0, -s.h / 2); ctx.lineTo(s.w / 2, 0); ctx.lineTo(0, s.h / 2); ctx.lineTo(-s.w / 2, 0); ctx.closePath();
    } else if (s.kind === "zigzag") { // chevron
      ctx.moveTo(-s.w / 2, -s.h / 4); ctx.lineTo(0, -s.h / 2); ctx.lineTo(s.w / 2, -s.h / 4); ctx.lineTo(s.w / 2, s.h / 4); ctx.lineTo(0, s.h / 2); ctx.lineTo(-s.w / 2, s.h / 4); ctx.closePath();
    } else { // hex
      const r = s.w / 2; for (let i = 0; i < 6; i += 1) { const a = -Math.PI / 2 + i * Math.PI / 3; const px = Math.cos(a) * r; const py = Math.sin(a) * r; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); } ctx.closePath();
    }
    ctx.fill();
    ctx.strokeStyle = "#ffffff33"; ctx.lineWidth = 1; ctx.stroke();
    if (s.hp > 1) { ctx.fillStyle = "#0f1118aa"; ctx.fillRect(-4, -4, 8, 8); }
    ctx.restore();
  }
}
function drawParticles() {
  if (reduceMotion) return;
  for (const p of particles) {
    const alpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color; ctx.globalAlpha = alpha * 0.8;
    ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
}

function drawFrame() {
  const st = session.getState(); const snap = st.snapshot;
  clear();
  const shake = (!reduceMotion && shakeMs > 0) ? Math.sin(shakeMs * 0.8) * 2 : 0;
  ctx.save(); ctx.translate(shake, 0);
  drawBackground();
  if (snap) { drawTowers(snap.towers); drawTurret(snap.turret, snap.shieldTicks); drawShots(snap.shots); drawShards(snap.shards); }
  drawParticles();
  ctx.restore();
  if (!reduceMotion && flashMs > 0) { ctx.fillStyle = `rgba(240, 199, 123, ${clamp(flashMs / 180, 0, 0.18)})`; ctx.fillRect(0, 0, canvas.width, canvas.height); }
}

function tick(nowMs) {
  if (lastFrameMs === null) lastFrameMs = nowMs;
  const dt = clamp(nowMs - lastFrameMs, 0, 50);
  lastFrameMs = nowMs;
  if (flashMs > 0) flashMs = Math.max(0, flashMs - dt);
  if (shakeMs > 0) shakeMs = Math.max(0, shakeMs - dt);
  if (!reduceMotion) {
    for (const p of particles) { p.x += p.vx * (dt / 1000); p.y += p.vy * (dt / 1000); p.life -= dt; }
    for (let i = particles.length - 1; i >= 0; i -= 1) { if (particles[i].life <= 0) particles.splice(i, 1); }
  } else { particles.length = 0; }

  const stBefore = session.getState();
  if (stBefore.mode === "playing") {
    applyDirection();
    if (fireHeld) { fireCooldownMs -= dt; if (fireCooldownMs <= 0) { tryFire(); fireCooldownMs = 90; } }
    const result = session.step(dt);
    onScoreSignals(result.state, result.events || []);
    onRunTransition(result.state);
  } else {
    onRunTransition(session.getState());
  }
  updateHud();
  drawFrame();
  window.requestAnimationFrame(tick);
}

function boot() {
  setupTouchVisibility(); bindUi(); renderScores(); syncOverlay(); updateHud(); drawFrame();
  window.requestAnimationFrame(tick);
  window.__signalBastion = { getState: () => session.getState(), restart: () => doRestart() };
}
boot();
