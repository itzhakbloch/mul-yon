import {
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

function modeLabel(mode, respawnPauseMs = 0) {
  switch (mode) {
    case "ready": return "Ready";
    case "playing": return "Running";
    case "paused": return respawnPauseMs > 0 ? "Ready" : "Paused";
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
  hudMode.textContent = modeLabel(st.mode, st.respawnPauseMs);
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
  } else if (st.mode === "paused" && st.respawnPauseMs > 0) {
    const snap = st.snapshot;
    const lives = snap ? snap.lives : 0;
    const seconds = Math.max(0, Math.ceil(st.respawnPauseMs / 1000));
    showOverlay("READY", `Life lost. ${lives} lives left. Back in ${seconds}...`, "Resume Now");
  } else if (st.mode === "paused") {
    showOverlay("PAUSED", "Run is frozen. Resume when ready.", "Resume");
  } else if (st.mode === "gameover") {
    const snap = st.snapshot;
    const score = snap ? snap.score : 0;
    showOverlay("SIGNAL LOST", `Patrol bots cornered the rover. Score ${score}. Press Run Again or Enter.`, "Run Again");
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
  if (event.key === "p" || event.key === "P") {
    event.preventDefault();
    doPauseToggle();
    return;
  }
  if (event.key === " ") {
    event.preventDefault();
    const st = session.getState();
    if (st.mode === "gameover" || st.mode === "won") doStartOrResume();
    else doPauseToggle();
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
  bg: "#090a1a",
  bgTop: "#1a1438",
  bgBottom: "#090a1a",
  floorA: "#1a1f3a",
  floorB: "#151a30",
  wallTop: "#c84f7a",
  wallTopHi: "#ff8fb0",
  wallSide: "#6d1f45",
  wallFront: "#4a1530",
  wallInner: "#ffb3c966",
  node: "#ffd36a",
  nodeCore: "#fff4c2",
  beacon: "#ffe39a",
  beaconRing: "#ffd36a",
  // Player (Courier): warm golden-yellow/amber, unmistakable chomp silhouette.
  player: "#ffcf5a",
  playerEdge: "#fff0a8",
  playerCore: "#ff9a2a",
  playerDark: "#8a4a10",
  // Ghosts (Patrol bots): distinct phantom silhouettes in contrasting colors.
  botAmber: "#ff6a6a",   // coral-red
  botCobalt: "#62d7ff",  // cyan-blue
  botRose: "#c89bff",    // soft violet
  botMint: "#7ff2c9",    // mint-teal (extra)
  botFleeBody: "#5a63d8",
  botFleeBodyAlt: "#e8ecff",
  botFleeFace: "#dfe6ff",
  botEyeWhite: "#f7fbff",
  botPupil: "#1a1f3d",
  text: "#eef4ff"
};

const BOT_COLORS = {
  amber: COLORS.botAmber,
  cobalt: COLORS.botCobalt,
  rose: COLORS.botRose,
  mint: COLORS.botMint
};

function cellToPx(cell, tileSize, offsetX, offsetY) {
  return { x: offsetX + cell.x * tileSize + tileSize / 2, y: offsetY + cell.y * tileSize + tileSize / 2 };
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
  const bg = ctx.createLinearGradient(0, offsetY, 0, offsetY + height * tileSize);
  bg.addColorStop(0, COLORS.bgTop);
  bg.addColorStop(1, COLORS.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(offsetX, offsetY, width * tileSize, height * tileSize);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = offsetX + x * tileSize;
      const py = offsetY + y * tileSize;
      ctx.fillStyle = ((x + y) % 2 === 0) ? COLORS.floorA : COLORS.floorB;
      ctx.fillRect(px, py, tileSize, tileSize);
      ctx.fillStyle = "#ffffff06";
      ctx.fillRect(px + 1, py + 1, tileSize - 2, 1);
    }
  }

  const depth = Math.max(3, Math.floor(tileSize * 0.22));
  // Wall front/side faces first (extrusion)
  for (const wall of game.walls) {
    const px = offsetX + wall.x * tileSize;
    const py = offsetY + wall.y * tileSize;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(px + 2, py + depth + 2, tileSize - 2, tileSize - 2);
    ctx.fillStyle = COLORS.wallFront;
    ctx.fillRect(px, py + tileSize - depth, tileSize, depth);
    ctx.fillStyle = COLORS.wallSide;
    ctx.fillRect(px + tileSize - depth, py + depth, depth, tileSize - depth);
  }
  // Wall top faces
  for (const wall of game.walls) {
    const px = offsetX + wall.x * tileSize;
    const py = offsetY + wall.y * tileSize;
    const g = ctx.createLinearGradient(px, py, px, py + tileSize - depth);
    g.addColorStop(0, COLORS.wallTopHi);
    g.addColorStop(1, COLORS.wallTop);
    ctx.fillStyle = g;
    ctx.fillRect(px, py, tileSize, tileSize - depth);
    ctx.strokeStyle = COLORS.wallInner;
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, tileSize - 1, tileSize - depth - 1);
    ctx.fillStyle = "#ffe3ee55";
    ctx.fillRect(px + 2, py + 2, tileSize - 4, Math.max(2, Math.floor(tileSize * 0.18)));
  }
}

function drawNodes(game, tileSize, offsetX, offsetY, tick) {
  for (const dot of game.dots) {
    const p = cellToPx(dot, tileSize, offsetX, offsetY);
    const r = Math.max(2.5, tileSize * 0.12);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.8, r * 1.1, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    // Extruded ruby base under the glossy bead.
    ctx.fillStyle = "#8a3a1a";
    ctx.beginPath();
    ctx.arc(p.x, p.y + 1.6, r, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, r * 0.2, p.x, p.y, r * 1.4);
    g.addColorStop(0, COLORS.nodeCore);
    g.addColorStop(1, COLORS.node);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.ellipse(p.x - r * 0.3, p.y - r * 0.35, r * 0.28, r * 0.18, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const pulse = reduceMotion ? 0 : (Math.sin(tick * 0.18) * 0.5 + 0.5);
  for (const power of game.powers) {
    const p = cellToPx(power, tileSize, offsetX, offsetY);
    const r = Math.max(5, tileSize * 0.24 + pulse * tileSize * 0.03);
    const glowR = r * (1.8 + pulse * 0.25);
    const glow = ctx.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, glowR);
    glow.addColorStop(0, "rgba(255, 232, 140, 0.55)");
    glow.addColorStop(1, "rgba(255, 211, 106, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.9, r * 1.1, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.2, p.x, p.y, r);
    g.addColorStop(0, "#fff8cf");
    g.addColorStop(1, COLORS.beacon);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.beaconRing;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 2, 0, Math.PI * 2);
    ctx.stroke();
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

function drawPlayer(game, tileSize, offsetX, offsetY, tick, animPhase = 0) {
  const p = cellToPx(game.player, tileSize, offsetX, offsetY);
  const angle = directionAngle(game.player.direction);
  const r = tileSize * 0.42;
  const invuln = game.invulnerableTicksRemaining > 0;
  const blink = invuln && !reduceMotion && (Math.floor(tick / 2) % 2 === 0);
  if (blink) return;

  // Directional ground shadow (no shadowBlur).
  ctx.fillStyle = "rgba(0,0,0,0.26)";
  ctx.beginPath();
  ctx.ellipse(p.x + r * 0.12, p.y + r * 0.72, r * 0.92, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();

  const mouthWave = reduceMotion ? 0.18 : (0.12 + (Math.sin((tick * 0.85) + animPhase) * 0.5 + 0.5) * 0.28);
  const mouth = mouthWave * Math.PI; // radians opening

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);

  // 2.5D bevel: darker lower rim.
  ctx.fillStyle = COLORS.playerDark;
  ctx.beginPath();
  ctx.arc(1.2, 2.2, r, mouth * 0.5, Math.PI * 2 - mouth * 0.5, false);
  ctx.lineTo(0.2, 2.2);
  ctx.closePath();
  ctx.fill();

  // Main golden body with raised highlight.
  const body = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.2, 0, 0, r);
  body.addColorStop(0, "#fff6b8");
  body.addColorStop(0.35, COLORS.playerEdge);
  body.addColorStop(1, COLORS.playerCore);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, r, mouth * 0.5, Math.PI * 2 - mouth * 0.5, false);
  ctx.lineTo(r * 0.15, 0);
  ctx.closePath();
  ctx.fill();

  // Rim highlight.
  ctx.strokeStyle = "rgba(255, 248, 210, 0.95)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Mouth interior (subtle depth).
  ctx.fillStyle = "#7a3a12";
  ctx.beginPath();
  ctx.moveTo(r * 0.15, 0);
  ctx.lineTo(r * Math.cos(mouth * 0.5) * 0.82, r * Math.sin(mouth * 0.5) * 0.82);
  ctx.lineTo(r * Math.cos(-mouth * 0.5) * 0.82, r * Math.sin(-mouth * 0.5) * 0.82);
  ctx.closePath();
  ctx.fill();

  // Crisp eye dot (positioned above mouth, facing direction).
  const eyeX = r * 0.12;
  const eyeY = -r * 0.42;
  ctx.fillStyle = "#3a2208";
  ctx.beginPath();
  ctx.arc(eyeX, eyeY, Math.max(1.8, r * 0.14), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff8df";
  ctx.beginPath();
  ctx.arc(eyeX - r * 0.04, eyeY - r * 0.05, Math.max(0.7, r * 0.05), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawBot(bot, game, tileSize, offsetX, offsetY, tick) {
  const p = cellToPx(bot, tileSize, offsetX, offsetY);
  const size = tileSize * 0.4;
  const fleeing = game.powerTicksRemaining > 0;
  const baseColor = BOT_COLORS[bot.id] || COLORS.botAmber;
  const flashFlee = fleeing && game.powerTicksRemaining <= 6 && (Math.floor(tick / 2) % 2 === 0);
  const bodyColor = fleeing ? (flashFlee ? COLORS.botFleeBodyAlt : COLORS.botFleeBody) : baseColor;
  const faceColor = fleeing ? (flashFlee ? "#6a73d8" : COLORS.botFleeFace) : "#ffffff";
  const bob = reduceMotion ? 0 : Math.sin(tick * 0.35 + (bot.id === "amber" ? 0 : bot.id === "cobalt" ? 1 : 2)) * 1.2;

  // Floating shadow (offset below).
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + size * 0.92, size * 0.78, size * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y + bob);

  // Dome head + scalloped skirt phantom body.
  const left = -size * 0.88;
  const right = size * 0.88;
  const top = -size * 0.95;
  const bottom = size * 0.72;
  const skirtY = size * 0.25;
  const scallops = 4;
  const scallopW = (right - left) / scallops;

  ctx.beginPath();
  ctx.moveTo(left, skirtY);
  ctx.lineTo(left, -size * 0.1);
  ctx.arc(0, -size * 0.1, size * 0.88, Math.PI, 0, false);
  ctx.lineTo(right, skirtY);
  // Wavy scalloped skirt.
  for (let i = 0; i < scallops; i += 1) {
    const sx = right - i * scallopW;
    const mid = sx - scallopW / 2;
    const ex = sx - scallopW;
    const wave = reduceMotion ? 0 : (i % 2 === 0 ? 1 : -1) * 2.2;
    ctx.quadraticCurveTo(mid, bottom + wave, ex, skirtY);
  }
  ctx.closePath();

  const body = ctx.createLinearGradient(0, top, 0, bottom);
  body.addColorStop(0, "#ffffff55");
  body.addColorStop(0.18, bodyColor);
  body.addColorStop(1, fleeing ? "#3a3f9a" : "rgba(0,0,0,0.18)");
  ctx.fillStyle = bodyColor;
  ctx.fill();
  // Soft top highlight overlay (no shadowBlur).
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.beginPath();
  ctx.ellipse(-size * 0.2, -size * 0.45, size * 0.55, size * 0.35, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = fleeing ? "rgba(235, 238, 255, 0.95)" : "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Eyes: big whites + pupils looking toward movement direction.
  const lookX = bot.direction === "left" ? -2.2 : bot.direction === "right" ? 2.2 : 0;
  const lookY = bot.direction === "up" ? -1.8 : bot.direction === "down" ? 1.8 : 0;
  const eyeY = -size * 0.15;
  const eyeSpacing = size * 0.28;

  if (fleeing) {
    // Frightened tiny eyes.
    ctx.fillStyle = faceColor;
    ctx.beginPath();
    ctx.arc(-eyeSpacing, eyeY, Math.max(1.6, size * 0.09), 0, Math.PI * 2);
    ctx.arc(eyeSpacing, eyeY, Math.max(1.6, size * 0.09), 0, Math.PI * 2);
    ctx.fill();
    // Frightened wavy mouth.
    ctx.strokeStyle = faceColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const mouthY = size * 0.22;
    const startX = -size * 0.35;
    const segments = 4;
    for (let i = 0; i <= segments; i += 1) {
      const x = startX + (i * (size * 0.7) / segments);
      const y = mouthY + (i % 2 === 0 ? -1.5 : 1.5);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else {
    for (const side of [-1, 1]) {
      const ex = side * eyeSpacing;
      // White eye.
      ctx.fillStyle = COLORS.botEyeWhite;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, size * 0.2, size * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();
      // Pupil.
      ctx.fillStyle = COLORS.botPupil;
      ctx.beginPath();
      ctx.arc(ex + lookX, eyeY + lookY, Math.max(2, size * 0.11), 0, Math.PI * 2);
      ctx.fill();
      // Tiny catchlight.
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex + lookX - 1, eyeY + lookY - 1, Math.max(0.7, size * 0.035), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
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
  const shouldStep = before.mode === "playing" || (before.mode === "paused" && before.respawnPauseMs > 0);
  if (shouldStep) {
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
