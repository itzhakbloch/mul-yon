import {
  MAZE_TICK_MS,
  addLeaderboardEntry,
  createMazeSession,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard
} from "../src/arcade-maze-session.js";

const STORAGE_KEY = "mul-yon.neon-alley.scores.v1";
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
const hudRelays = document.getElementById("hud-relays");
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
  reduceMotionQuery.addEventListener("change", (event) => {
    reduceMotion = Boolean(event.matches);
  });
}

let session = createMazeSession({ seed: 1, tokenSpend: 0 });
let lastFrameMs = null;
let rafId = 0;
let muted = false;
let audioCtx = null;
let lastMode = "ready";
let lastScore = 0;
let lastLives = 3;
let flashMs = 0;
let shakeMs = 0;
let pendingDirection = null;
let leaderboard = loadScores();
let scoreSavedForRun = false;

function isCoarsePointer() {
  try {
    return Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  } catch {
    return false;
  }
}

function setupTouchVisibility() {
  const coarse = isCoarsePointer();
  touchControls.style.display = coarse ? "grid" : "";
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function loadScores() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = parseLeaderboard(raw);
    return parsed.ok ? parsed.leaderboard : [];
  } catch {
    return [];
  }
}

function persistScores(entries) {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeLeaderboard(entries));
  } catch {
    // Storage may be blocked; keep in-memory only.
  }
}

function clearScores() {
  leaderboard = [];
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  renderScores();
}

function renderScores() {
  // Clear list safely without innerHTML.
  while (scoreList.firstChild) scoreList.removeChild(scoreList.firstChild);
  if (!leaderboard.length) {
    scoreEmpty.hidden = false;
    return;
  }
  scoreEmpty.hidden = true;
  for (const entry of leaderboard) {
    const li = document.createElement("li");
    const main = document.createElement("span");
    main.textContent = `${entry.tag} — ${entry.score}`;
    const meta = document.createElement("span");
    meta.className = "score-meta";
    const seconds = Math.floor(entry.elapsedMs / 1000);
    meta.textContent = ` · ${seconds}s${entry.won ? " · clear" : ""}`;
    li.appendChild(main);
    li.appendChild(meta);
    scoreList.appendChild(li);
  }
}

function setStatus(text) {
  statusLine.textContent = text;
}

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
    if (audioCtx.state === "suspended") {
      // Resume is async; trigger best-effort and continue.
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function beep({ freq = 440, duration = 0.06, type = "sine", gain = 0.035, sweep = 0 }) {
  const ac = getAudioContext();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (sweep !== 0) {
      osc.frequency.linearRampToValueAtTime(Math.max(40, freq + sweep), ac.currentTime + duration);
    }
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(gain, ac.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(ac.currentTime);
    osc.stop(ac.currentTime + duration + 0.02);
  } catch {
    // Audio blocked or unavailable; ignore.
  }
}

function playSfx(name) {
  if (muted) return;
  switch (name) {
    case "start":
      beep({ freq: 330, duration: 0.07, type: "triangle", gain: 0.03, sweep: 120 });
      break;
    case "node":
      beep({ freq: 660, duration: 0.045, type: "sine", gain: 0.022, sweep: 90 });
      break;
    case "beacon":
      beep({ freq: 220, duration: 0.12, type: "triangle", gain: 0.03, sweep: 260 });
      break;
    case "catch":
      beep({ freq: 520, duration: 0.08, type: "square", gain: 0.018, sweep: -180 });
      break;
    case "hit":
      beep({ freq: 140, duration: 0.16, type: "sawtooth", gain: 0.025, sweep: -60 });
      break;
    case "win":
      beep({ freq: 440, duration: 0.09, type: "triangle", gain: 0.03, sweep: 220 });
      break;
    case "pause":
      beep({ freq: 280, duration: 0.04, type: "sine", gain: 0.015, sweep: -40 });
      break;
    default:
      break;
  }
}

function updateHud() {
  const st = session.getState();
  const snap = st.snapshot;
  hudScore.textContent = String(snap ? snap.score : 0);
  hudLives.textContent = String(snap ? snap.lives : 0);
  const relays = snap ? snap.dotsRemaining : 0;
  hudRelays.textContent = String(relays);
  hudMode.textContent = modeLabel(st.mode);
}

function showOverlay(title, sub, buttonLabel) {
  overlayTitle.textContent = title;
  overlaySub.textContent = sub;
  playBtn.textContent = buttonLabel;
  overlay.classList.remove("is-hidden");
}

function hideOverlay() {
  overlay.classList.add("is-hidden");
}

function syncOverlay() {
  const st = session.getState();
  if (st.mode === "ready") {
    showOverlay("NEON ALLEY", "Guide the courier rover. Collect every relay node. Avoid patrol bots.", "Start Run");
  } else if (st.mode === "paused") {
    showOverlay("PAUSED", "Run is frozen. Resume when ready.", "Resume");
  } else if (st.mode === "gameover") {
    const snap = st.snapshot;
    const score = snap ? snap.score : 0;
    showOverlay("SIGNAL LOST", `Patrol bots cornered the rover. Score ${score}.`, "Run Again");
  } else if (st.mode === "won") {
    const snap = st.snapshot;
    const score = snap ? snap.score : 0;
    showOverlay("ROUTE CLEAR", `All relay nodes secured. Score ${score}.`, "Run Again");
  } else {
    hideOverlay();
  }
}

function ensurePlaying() {
  const st = session.getState();
  if (st.mode === "ready") {
    const res = session.start();
    if (res.ok) {
      scoreSavedForRun = false;
      playSfx("start");
      setStatus("Run active. Collect relay nodes and avoid patrol bots.");
    }
    return res.ok;
  }
  if (st.mode === "paused") {
    const res = session.resume();
    if (res.ok) {
      playSfx("start");
      setStatus("Run resumed.");
    }
    return res.ok;
  }
  if (st.mode === "gameover" || st.mode === "won") {
    doRestart();
    return session.getState().mode === "playing";
  }
  return st.mode === "playing";
}

function doStartOrResume() {
  const st = session.getState();
  if (st.mode === "playing") return;
  if (st.mode === "ready") {
    ensurePlaying();
  } else if (st.mode === "paused") {
    session.resume();
    playSfx("start");
    setStatus("Run resumed.");
  } else if (st.mode === "gameover" || st.mode === "won") {
    doRestart();
  }
  syncOverlay();
  updateHud();
}

function doRestart() {
  const nextSeed = ((session.getState().seed + 1) >>> 0) || 1;
  session.restart({ seed: nextSeed });
  session.start();
  scoreSavedForRun = false;
  pendingDirection = null;
  flashMs = 0;
  shakeMs = 0;
  playSfx("start");
  setStatus("New run. Collect every relay node.");
  syncOverlay();
  updateHud();
}

function doPauseToggle() {
  const st = session.getState();
  if (st.mode === "playing") {
    session.pause();
    playSfx("pause");
    setStatus("Paused.");
  } else if (st.mode === "paused") {
    session.resume();
    playSfx("start");
    setStatus("Run resumed.");
  } else if (st.mode === "ready") {
    ensurePlaying();
  }
  syncOverlay();
  updateHud();
}

function handleDirection(dir) {
  const st = session.getState();
  if (st.mode === "ready") {
    ensurePlaying();
  } else if (st.mode === "gameover" || st.mode === "won") {
    return;
  } else if (st.mode === "paused") {
    return;
  }
  if (session.getState().mode === "playing") {
    session.setDirection(dir);
    pendingDirection = dir;
  }
}

function handleActionButton() {
  const st = session.getState();
  if (st.mode === "playing") doPauseToggle();
  else doStartOrResume();
}

function directionFromKey(key) {
  switch (key) {
    case "ArrowUp":
    case "w":
    case "W":
      return "up";
    case "ArrowDown":
    case "s":
    case "S":
      return "down";
    case "ArrowLeft":
    case "a":
    case "A":
      return "left";
    case "ArrowRight":
    case "d":
    case "D":
      return "right";
    default:
      return null;
  }
}

function onKeyDown(event) {
  if (event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
    return;
  }
  const dir = directionFromKey(event.key);
  if (dir) {
    event.preventDefault();
    handleDirection(dir);
    return;
  }
  if (event.key === "p" || event.key === "P" || event.key === " ") {
    event.preventDefault();
    doPauseToggle();
    return;
  }
  if (event.key === "r" || event.key === "R") {
    event.preventDefault();
    doRestart();
    return;
  }
  if (event.key === "Enter") {
    const st = session.getState();
    if (st.mode !== "playing") {
      event.preventDefault();
      doStartOrResume();
    }
  }
}

function setupTouchControls() {
  const buttons = touchControls.querySelectorAll("[data-dir], [data-action]");
  for (const btn of buttons) {
    const dir = btn.getAttribute("data-dir");
    const action = btn.getAttribute("data-action");
    const handler = (event) => {
      event.preventDefault();
      if (dir) handleDirection(dir);
      if (action === "pause") handleActionButton();
    };
    btn.addEventListener("pointerdown", handler);
    btn.addEventListener("click", (event) => {
      // Prevent double-fire on some browsers; pointerdown already handled.
      event.preventDefault();
    });
  }
}

function setupAudioUnlock() {
  const unlock = () => {
    if (!audioCtx && !muted) {
      getAudioContext();
    } else if (audioCtx && audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock);
}

function bindUi() {
  playBtn.addEventListener("click", () => {
    doStartOrResume();
  });
  muteToggle.addEventListener("click", () => {
    muted = !muted;
    muteToggle.setAttribute("aria-pressed", muted ? "true" : "false");
    muteToggle.textContent = muted ? "Sound: Off" : "Sound: On";
    if (!muted) getAudioContext();
  });
  scoreForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveCurrentScore();
  });
  clearScoresBtn.addEventListener("click", () => {
    clearScores();
    setStatus("Local scores cleared.");
  });
  window.addEventListener("keydown", onKeyDown);
  setupTouchControls();
  setupAudioUnlock();
}

function saveCurrentScore() {
  const st = session.getState();
  if (st.mode !== "gameover" && st.mode !== "won") {
    setStatus("Finish a run before saving a score.");
    return;
  }
  if (scoreSavedForRun) {
    setStatus("Score already saved for this run.");
    return;
  }
  const tag = normalizeLeaderboardTag(scoreTagInput.value || "AAA");
  scoreTagInput.value = tag;
  const result = session.recordScore({ tag });
  if (!result.ok) {
    setStatus(result.error || "Could not save score.");
    return;
  }
  scoreSavedForRun = true;
  leaderboard = result.state.leaderboard;
  persistScores(leaderboard);
  renderScores();
  setStatus(`Saved local score for ${tag}.`);
}

function onRunTransition(nextState) {
  const mode = nextState.mode;
  if (mode === lastMode) return;
  if (mode === "gameover") {
    playSfx("hit");
    setStatus("Signal lost. Save a local tag or run again.");
    if (!reduceMotion) { shakeMs = 180; flashMs = 120; }
  } else if (mode === "won") {
    playSfx("win");
    setStatus("Route clear. Save a local tag or run again.");
    if (!reduceMotion) { flashMs = 160; }
  } else if (mode === "paused") {
    setStatus("Paused.");
  }
  lastMode = mode;
  syncOverlay();
}

function onScoreSignals(nextState) {
  const snap = nextState.snapshot;
  if (!snap) return;
  if (snap.score > lastScore) {
    // Distinguish beacon/catch by larger jumps heuristically.
    const delta = snap.score - lastScore;
    if (delta >= 200) playSfx("catch");
    else if (delta >= 50) playSfx("beacon");
    else playSfx("node");
  }
  if (snap.lives < lastLives && nextState.mode === "playing") {
    playSfx("hit");
    if (!reduceMotion) { shakeMs = 140; flashMs = 90; }
  }
  lastScore = snap.score;
  lastLives = snap.lives;
}

// ----- Rendering -----

const COLORS = {
  bg: "#0f1118",
  floorA: "#141722",
  floorB: "#121520",
  wall: "#2a2f3a",
  wallEdge: "#7a6a4a",
  wallEdgeSoft: "#c9a76b55",
  node: "#f0c77b",
  nodeGlow: "#f0c77b55",
  beacon: "#ffe39a",
  beaconGlow: "#ffd36a88",
  player: "#7ee0c6",
  playerCore: "#f0c77b",
  botAmber: "#d86b62",
  botCobalt: "#7a7fb0",
  botRose: "#c98a5a",
  botFlee: "#5aa7c9",
  botEye: "#101218",
  text: "#e8f0f3"
};

const BOT_COLORS = {
  amber: COLORS.botAmber,
  cobalt: COLORS.botCobalt,
  rose: COLORS.botRose
};

function cellToPx(cell, tileSize, offsetX, offsetY) {
  return {
    x: offsetX + cell.x * tileSize + tileSize / 2,
    y: offsetY + cell.y * tileSize + tileSize / 2
  };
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

function drawMaze(game, tileSize, offsetX, offsetY) {
  const { width, height } = game.grid;
  // Floor
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = offsetX + x * tileSize;
      const py = offsetY + y * tileSize;
      ctx.fillStyle = ((x + y) % 2 === 0) ? COLORS.floorA : COLORS.floorB;
      ctx.fillRect(px, py, tileSize, tileSize);
    }
  }
  // Walls
  for (const wall of game.walls) {
    const px = offsetX + wall.x * tileSize;
    const py = offsetY + wall.y * tileSize;
    ctx.fillStyle = COLORS.wall;
    ctx.fillRect(px, py, tileSize, tileSize);
    // Subtle warm-gold rim (architectural, not neon blue double line)
    ctx.strokeStyle = COLORS.wallEdgeSoft;
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - 1);
    // Inner corner accents (deterministic, based on position)
    ctx.strokeStyle = COLORS.wallEdge;
    ctx.lineWidth = 0.8;
    const inset = 4;
    ctx.beginPath();
    ctx.moveTo(px + inset, py + inset + 4);
    ctx.lineTo(px + inset, py + inset);
    ctx.lineTo(px + inset + 4, py + inset);
    ctx.stroke();
  }
}

function drawNodes(game, tileSize, offsetX, offsetY, tick) {
  // Relay nodes (small amber diamonds)
  for (const dot of game.dots) {
    const p = cellToPx(dot, tileSize, offsetX, offsetY);
    const r = Math.max(2, tileSize * 0.1);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = COLORS.node;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  // Overcharge beacons (larger glowing diamonds)
  const pulse = reduceMotion ? 0 : (Math.sin(tick * 0.18) * 0.18 + 0.18);
  for (const power of game.powers) {
    const p = cellToPx(power, tileSize, offsetX, offsetY);
    const r = Math.max(4, tileSize * 0.22 + pulse * tileSize * 0.08);
    if (!reduceMotion) {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = COLORS.beaconGlow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = COLORS.beacon;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.strokeStyle = "#fff3c9";
    ctx.lineWidth = 1;
    ctx.strokeRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
}

function directionAngle(dir) {
  switch (dir) {
    case "up": return -Math.PI / 2;
    case "down": return Math.PI / 2;
    case "left": return Math.PI;
    case "right": return 0;
    default: return 0;
  }
}

function drawPlayer(game, tileSize, offsetX, offsetY, tick) {
  const p = cellToPx(game.player, tileSize, offsetX, offsetY);
  const angle = directionAngle(game.player.direction);
  const size = tileSize * 0.38;
  const invuln = game.invulnerableTicksRemaining > 0;
  const blink = invuln && !reduceMotion && (Math.floor(tick / 2) % 2 === 0);
  if (blink) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  // Courier rover: chevron/diamond arrow (NOT a yellow chomping circle)
  ctx.beginPath();
  ctx.moveTo(size, 0); // nose
  ctx.lineTo(-size * 0.7, -size * 0.75);
  ctx.lineTo(-size * 0.25, 0); // rear notch
  ctx.lineTo(-size * 0.7, size * 0.75);
  ctx.closePath();
  ctx.fillStyle = COLORS.player;
  ctx.fill();
  ctx.strokeStyle = "#b9fff0";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // amber core
  ctx.fillStyle = COLORS.playerCore;
  ctx.fillRect(-size * 0.15, -size * 0.15, size * 0.3, size * 0.3);
  ctx.restore();
}

function drawBot(bot, game, tileSize, offsetX, offsetY, tick) {
  const p = cellToPx(bot, tileSize, offsetX, offsetY);
  const angle = directionAngle(bot.direction);
  const size = tileSize * 0.36;
  const fleeing = game.powerTicksRemaining > 0;
  const baseColor = BOT_COLORS[bot.id] || COLORS.botAmber;
  const color = fleeing ? COLORS.botFlee : baseColor;

  ctx.save();
  ctx.translate(p.x, p.y);
  // Patrol bot: angular radar triangle (NOT a domed ghost)
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0); // forward point
  ctx.lineTo(-size * 0.8, -size * 0.7);
  ctx.lineTo(-size * 0.4, 0);
  ctx.lineTo(-size * 0.8, size * 0.7);
  ctx.closePath();

  if (fleeing) {
    ctx.fillStyle = "#16323b";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff33";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // "sensor slit" eye (original, not googly ghost pupils)
  ctx.rotate(-angle); // eye faces screen for readability
  ctx.fillStyle = COLORS.botEye;
  ctx.fillRect(-size * 0.28, -size * 0.18, size * 0.56, size * 0.16);
  ctx.fillStyle = fleeing ? "#9de3d0" : "#f4efe2";
  ctx.fillRect(-size * 0.1 + (bot.direction === "left" ? -2 : bot.direction === "right" ? 2 : 0), -size * 0.16, size * 0.2, size * 0.1);

  // small id pip for distinct motif
  ctx.fillStyle = baseColor;
  ctx.globalAlpha = fleeing ? 0.35 : 0.8;
  ctx.fillRect(-2, size * 0.22, 4, 4);
  ctx.restore();

  // subtle scan arc when not fleeing and not reduced motion
  if (!fleeing && !reduceMotion) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(size * 0.2, 0, size * 0.9, -0.5, 0.5);
    ctx.stroke();
    ctx.restore();
  }
}

function resizeCanvas() {
  const game = session.getState().game;
  const grid = game.grid;
  const container = canvas.parentElement;
  const maxWidth = Math.max(280, Math.floor(container.clientWidth));
  const maxHeight = Math.max(200, Math.floor(window.innerHeight * 0.62));
  const tile = Math.max(16, Math.floor(Math.min(maxWidth / grid.width, maxHeight / grid.height)));
  const targetW = tile * grid.width;
  const targetH = tile * grid.height;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(targetW * dpr);
  canvas.height = Math.floor(targetH * dpr);
  canvas.style.width = `${targetW}px`;
  canvas.style.height = `${targetH}px`;
  canvas.dataset.logicalWidth = String(targetW);
  canvas.dataset.logicalHeight = String(targetH);
  renderCurrent();
}

function renderCurrent() {
  const logicalW = Number(canvas.dataset.logicalWidth || canvas.width);
  const logicalH = Number(canvas.dataset.logicalHeight || canvas.height);
  renderLogical(logicalW, logicalH);
}

function renderLogical(w, h) {
  const st = session.getState();
  const game = st.game;
  const grid = game.grid;
  const tileSize = Math.floor(Math.min(w / grid.width, h / grid.height));
  const offsetX = Math.floor((w - tileSize * grid.width) / 2);
  const offsetY = Math.floor((h - tileSize * grid.height) / 2);
  const tick = game.tick;
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);

  let shakeX = 0;
  let shakeY = 0;
  if (shakeMs > 0 && !reduceMotion) {
    const mag = Math.min(4, shakeMs / 40);
    shakeX = (tick % 2 === 0 ? 1 : -1) * mag;
    shakeY = (tick % 3 === 0 ? -1 : 1) * mag * 0.5;
  }
  ctx.translate(shakeX, shakeY);

  drawMaze(game, tileSize, offsetX, offsetY);
  drawNodes(game, tileSize, offsetX, offsetY, tick);
  for (const bot of game.bots) {
    drawBot(bot, game, tileSize, offsetX, offsetY, tick);
  }
  drawPlayer(game, tileSize, offsetX, offsetY, tick);

  if (flashMs > 0 && !reduceMotion) {
    ctx.globalAlpha = Math.min(0.22, flashMs / 600);
    ctx.fillStyle = st.mode === "won" ? "#7ee0c6" : "#ff8e86";
    ctx.fillRect(-shakeX, -shakeY, w, h);
  }

  ctx.restore();
}

function stepFrame(timestampMs) {
  if (lastFrameMs === null) {
    lastFrameMs = timestampMs;
  }
  const dt = clamp(timestampMs - lastFrameMs, 0, 100);
  lastFrameMs = timestampMs;

  if (flashMs > 0) flashMs = Math.max(0, flashMs - dt);
  if (shakeMs > 0) shakeMs = Math.max(0, shakeMs - dt);

  const before = session.getState();
  if (before.mode === "playing") {
    const result = session.step(dt);
    if (result.ok) {
      onScoreSignals(result.state);
      onRunTransition(result.state);
    }
  }

  updateHud();
  syncOverlay();
  renderCurrent();
  rafId = window.requestAnimationFrame(stepFrame);
}

function init() {
  setupTouchVisibility();
  bindUi();
  renderScores();
  updateHud();
  syncOverlay();
  resizeCanvas();
  window.addEventListener("resize", () => {
    setupTouchVisibility();
    resizeCanvas();
  });
  rafId = window.requestAnimationFrame(stepFrame);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
