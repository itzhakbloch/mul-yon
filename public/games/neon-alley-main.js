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
  } else if (st.mode === "playing" && st.awaitingDirection) {
    hideOverlay();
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
      setStatus("Press an arrow / WASD to move.");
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
  setStatus("Press an arrow / WASD to move.");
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
    const wasAwaiting = Boolean(session.getState().awaitingDirection);
    session.setDirection(dir);
    pendingDirection = dir;
    if (wasAwaiting) {
      setStatus("Run active. Collect relay nodes and avoid patrol bots.");
      syncOverlay();
    }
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
  // Data chips (collectibles): cool amber/cream glint.
  chip: "#f2d38a",
  chipCore: "#fff7d6",
  chipEdge: "#d7a84f",
  // Surge batteries (power): pulsing hex energy cells.
  battery: "#ffe39a",
  batteryCore: "#fff8d8",
  batteryRing: "#ffd36a",
  // Courier bot (player): warm amber/gold hover courier.
  player: "#f2c45a",
  playerEdge: "#ffe6a0",
  playerCore: "#ffb04a",
  playerDark: "#8a4a10",
  playerVisor: "#fff6d8",
  playerVisorGlow: "#fff1b8",
  // Patrol bots: distinct armored drone colors.
  botAmber: "#ff6a6a",   // coral-red
  botCobalt: "#4fd3d8",  // cyan-teal
  botRose: "#c89bff",    // soft violet
  botMint: "#7ff2c9",    // extra
  botFleeHull: "#3a3f4f",
  botFleeHullAlt: "#4a5266",
  botFleeVisor: "#ffcf6a",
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

function tracePolygon(points) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
}

function regularPolygon(cx, cy, radius, sides, rotation = -Math.PI / 2) {
  const points = [];
  for (let i = 0; i < sides; i += 1) {
    const a = rotation + (i * Math.PI * 2) / sides;
    points.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  return points;
}

function roundedHexPoints(cx, cy, rx, ry, corner = 0.22) {
  // Axis-aligned rounded hex (flat top/bottom feel) built from 6 points then chamfered by rounding via quadratic curves.
  const raw = [
    { x: cx - rx * (1 - corner), y: cy - ry },
    { x: cx + rx * (1 - corner), y: cy - ry },
    { x: cx + rx, y: cy },
    { x: cx + rx * (1 - corner), y: cy + ry },
    { x: cx - rx * (1 - corner), y: cy + ry },
    { x: cx - rx, y: cy }
  ];
  return raw;
}

function strokeRoundedHex(cx, cy, rx, ry) {
  const p = roundedHexPoints(cx, cy, rx, ry);
  tracePolygon(p);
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
  // Relay data chips: angled diamond/rhombus with cool amber/cream glint.
  for (const dot of game.dots) {
    const p = cellToPx(dot, tileSize, offsetX, offsetY);
    const r = Math.max(3, tileSize * 0.14);
    const h = r * 1.25;
    // Ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + h * 0.75, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lower facet (depth)
    ctx.fillStyle = COLORS.chipEdge;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h + 2);
    ctx.lineTo(p.x + r, p.y + 2);
    ctx.lineTo(p.x, p.y + h + 2);
    ctx.lineTo(p.x - r, p.y + 2);
    ctx.closePath();
    ctx.fill();

    // Top facet
    const g = ctx.createLinearGradient(p.x - r, p.y - h, p.x + r, p.y + h);
    g.addColorStop(0, COLORS.chipCore);
    g.addColorStop(0.45, COLORS.chip);
    g.addColorStop(1, "#d39a42");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x + r, p.y);
    ctx.lineTo(p.x, p.y + h);
    ctx.lineTo(p.x - r, p.y);
    ctx.closePath();
    ctx.fill();

    // Inner glint line
    ctx.strokeStyle = "rgba(255, 250, 225, 0.75)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - r * 0.25, p.y - h * 0.2);
    ctx.lineTo(p.x, p.y - h * 0.65);
    ctx.lineTo(p.x + r * 0.35, p.y - h * 0.05);
    ctx.stroke();
  }

  // Surge batteries: larger pulsing hexagonal energy cells.
  const pulse = reduceMotion ? 0 : (Math.sin(tick * 0.18) * 0.5 + 0.5);
  for (const power of game.powers) {
    const p = cellToPx(power, tileSize, offsetX, offsetY);
    const r = Math.max(6, tileSize * 0.28 + pulse * tileSize * 0.02);
    const glowR = r * (1.7 + pulse * 0.25);
    const glow = ctx.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, glowR);
    glow.addColorStop(0, "rgba(255, 232, 140, 0.45)");
    glow.addColorStop(1, "rgba(255, 211, 106, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Shadow
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + r * 0.95, r * 0.95, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lower hex depth
    tracePolygon(regularPolygon(p.x, p.y + 2.2, r, 6, -Math.PI / 2));
    ctx.fillStyle = "#b07a1e";
    ctx.fill();

    // Main hex body
    const body = ctx.createLinearGradient(p.x, p.y - r, p.x, p.y + r);
    body.addColorStop(0, COLORS.batteryCore);
    body.addColorStop(0.45, COLORS.battery);
    body.addColorStop(1, "#e0a83a");
    tracePolygon(regularPolygon(p.x, p.y, r, 6, -Math.PI / 2));
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = COLORS.batteryRing;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Inner core mark (energy bolt/bar)
    ctx.fillStyle = "#8a4a10";
    drawRoundedRect(p.x - r * 0.16, p.y - r * 0.45, r * 0.32, r * 0.9, r * 0.1);
    ctx.fill();
    ctx.fillStyle = "#fff4bf";
    drawRoundedRect(p.x - r * 0.08, p.y - r * 0.35, r * 0.16, r * 0.7, r * 0.05);
    ctx.fill();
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

function directionVector(dir) {
  switch (dir) {
    case "up": return { x: 0, y: -1 };
    case "down": return { x: 0, y: 1 };
    case "left": return { x: -1, y: 0 };
    case "right": return { x: 1, y: 0 };
    default: return { x: 1, y: 0 };
  }
}

function drawPlayer(game, tileSize, offsetX, offsetY, tick, animPhase = 0) {
  const p = cellToPx(game.player, tileSize, offsetX, offsetY);
  const dir = game.player.direction;
  const v = directionVector(dir);
  const r = tileSize * 0.42;
  const invuln = game.invulnerableTicksRemaining > 0;
  const blink = invuln && !reduceMotion && (Math.floor(tick / 2) % 2 === 0);
  if (blink) return;

  const hover = reduceMotion ? 0 : Math.sin(tick * 0.22 + animPhase) * 1.1;
  const awaiting = Boolean(game.awaitingDirection);

  // Directional ground shadow (no shadowBlur).
  ctx.fillStyle = "rgba(0,0,0,0.26)";
  ctx.beginPath();
  ctx.ellipse(p.x + r * 0.16, p.y + r * 0.78, r * 0.92, r * 0.36, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y + hover);

  // Directional visor/headlight cone (kept in front of body, body stays upright).
  const coneLen = r * (awaiting ? 0.85 : 1.15);
  const coneW = r * 0.62;
  const coneBaseX = v.x * r * 0.45;
  const coneBaseY = v.y * r * 0.45;
  const tipX = v.x * coneLen;
  const tipY = v.y * coneLen;
  const perpX = -v.y;
  const perpY = v.x;
  ctx.fillStyle = awaiting ? "rgba(255, 246, 216, 0.55)" : "rgba(255, 246, 216, 0.82)";
  ctx.beginPath();
  ctx.moveTo(coneBaseX + perpX * coneW * 0.45, coneBaseY + perpY * coneW * 0.45);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(coneBaseX - perpX * coneW * 0.45, coneBaseY - perpY * coneW * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 250, 225, 0.65)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Rear antenna/pack (always upright) slightly opposite facing direction.
  const packOffsetX = -v.x * r * 0.18;
  ctx.fillStyle = "#8a4a10";
  drawRoundedRect(packOffsetX - r * 0.18, -r * 1.08, r * 0.36, r * 0.34, r * 0.1);
  ctx.fill();
  ctx.strokeStyle = "#ffe6a0";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(packOffsetX, -r * 1.08);
  ctx.lineTo(packOffsetX, -r * 1.36);
  ctx.stroke();
  ctx.fillStyle = awaiting ? "#ffd86a" : "#fff3bf";
  ctx.beginPath();
  ctx.arc(packOffsetX, -r * 1.42, Math.max(1.6, r * 0.1), 0, Math.PI * 2);
  ctx.fill();

  // Lower bevel/depth plate.
  strokeRoundedHex(v.x * 0.8, r * 0.18 + 2.2, r * 0.92, r * 0.74);
  ctx.fillStyle = COLORS.playerDark;
  ctx.fill();

  // Main body (upright rounded hex).
  const body = ctx.createLinearGradient(-r, -r, r * 0.4, r);
  body.addColorStop(0, "#fff1b8");
  body.addColorStop(0.35, COLORS.playerEdge);
  body.addColorStop(1, COLORS.playerCore);
  strokeRoundedHex(0, 0, r * 0.94, r * 0.76);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 248, 210, 0.95)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Top bevel highlight strip.
  ctx.save();
  strokeRoundedHex(0, 0, r * 0.94, r * 0.76);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(-r, -r, r * 2, r * 0.72);
  ctx.restore();

  // Front visor panel (directional, but body stays upright).
  const visorCx = v.x * r * 0.28;
  const visorCy = v.y * r * 0.18;
  const visorW = r * 0.52;
  const visorH = r * 0.28;
  ctx.fillStyle = "rgba(58, 30, 10, 0.28)";
  drawRoundedRect(visorCx - visorW / 2, visorCy - visorH / 2, visorW, visorH, visorH * 0.45);
  ctx.fill();
  ctx.fillStyle = COLORS.playerVisor;
  drawRoundedRect(visorCx - visorW / 2 + 1, visorCy - visorH / 2 + 1, visorW - 2, visorH - 2, (visorH - 2) * 0.45);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillRect(visorCx - visorW * 0.2, visorCy - visorH * 0.2, visorW * 0.4, Math.max(1, visorH * 0.18));

  // Chest/core mark.
  ctx.strokeStyle = "rgba(138, 74, 16, 0.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-r * 0.32, r * 0.24);
  ctx.lineTo(r * 0.32, r * 0.24);
  ctx.stroke();
  ctx.fillStyle = "#d27a2a";
  ctx.beginPath();
  ctx.arc(-v.x * r * 0.1, r * 0.05, Math.max(1.4, r * 0.08), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawBot(bot, game, tileSize, offsetX, offsetY, tick) {
  const p = cellToPx(bot, tileSize, offsetX, offsetY);
  const size = tileSize * 0.4;
  const fleeing = game.powerTicksRemaining > 0;
  const baseColor = BOT_COLORS[bot.id] || COLORS.botAmber;
  const bob = reduceMotion ? 0 : Math.sin(tick * 0.35 + (bot.id === "amber" ? 0 : bot.id === "cobalt" ? 1 : 2)) * 1.2;
  const wobble = fleeing && !reduceMotion ? Math.sin(tick * 0.9 + (bot.id === "rose" ? 1 : 0)) * 0.06 : 0;
  const flashFlee = fleeing && game.powerTicksRemaining <= 6 && (Math.floor(tick / 2) % 2 === 0);
  const hullColor = fleeing ? (flashFlee ? COLORS.botFleeHullAlt : COLORS.botFleeHull) : baseColor;
  const visorColor = fleeing ? COLORS.botFleeVisor : baseColor;

  // Floating shadow (offset below).
  ctx.fillStyle = "rgba(0,0,0,0.24)";
  ctx.beginPath();
  ctx.ellipse(p.x + size * 0.12, p.y + size * 0.96, size * 0.82, size * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.rotate(wobble);

  // Side thruster/fin pods.
  for (const side of [-1, 1]) {
    ctx.fillStyle = fleeing ? "#2f3542" : "#2a1f35";
    drawRoundedRect(side * size * 0.92 - size * 0.18, -size * 0.22, size * 0.36, size * 0.5, size * 0.1);
    ctx.fill();
    ctx.strokeStyle = fleeing ? "rgba(255, 207, 106, 0.35)" : "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    ctx.stroke();
    // thruster glow
    ctx.fillStyle = fleeing ? "rgba(255, 207, 106, 0.35)" : (baseColor + "88");
    ctx.fillRect(side * size * 0.98 - size * 0.08, size * 0.02, size * 0.16, size * 0.16);
  }

  // Lower armored depth.
  tracePolygon(regularPolygon(1.2, 2.4, size * 0.92, 8, Math.PI / 8));
  ctx.fillStyle = fleeing ? "#1f2430" : "#3a1f3a";
  ctx.fill();

  // Main octagonal armored hull.
  const body = ctx.createLinearGradient(0, -size, 0, size);
  body.addColorStop(0, fleeing ? "#6a7283" : "#ffd7df");
  body.addColorStop(0.18, hullColor);
  body.addColorStop(1, fleeing ? "#2a2f3a" : "#5a2440");
  tracePolygon(regularPolygon(0, 0, size * 0.94, 8, Math.PI / 8));
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = fleeing ? "rgba(255, 207, 106, 0.45)" : "rgba(255,255,255,0.42)";
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Armor plate lines.
  ctx.strokeStyle = fleeing ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-size * 0.52, -size * 0.55);
  ctx.lineTo(size * 0.52, -size * 0.55);
  ctx.moveTo(-size * 0.68, size * 0.35);
  ctx.lineTo(size * 0.68, size * 0.35);
  ctx.stroke();

  // Horizontal scanner visor slit.
  const slitW = size * 0.92;
  const slitH = Math.max(4, size * 0.22);
  const slitY = -size * 0.08;
  ctx.fillStyle = "#1a1520";
  drawRoundedRect(-slitW / 2, slitY - slitH / 2, slitW, slitH, slitH / 2);
  ctx.fill();

  if (fleeing) {
    // Cracked/short-circuit visor with warning sparks.
    ctx.strokeStyle = visorColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-slitW * 0.35, slitY);
    ctx.lineTo(-slitW * 0.12, slitY - 2);
    ctx.lineTo(slitW * 0.05, slitY + 2);
    ctx.lineTo(slitW * 0.32, slitY - 1);
    ctx.stroke();
    if (!reduceMotion) {
      const spark = (Math.sin(tick * 0.8 + (bot.id === "amber" ? 0 : 1.7)) * 0.5 + 0.5);
      ctx.fillStyle = "rgba(255, 220, 120, " + (0.25 + spark * 0.65).toFixed(3) + ")";
      ctx.fillRect(-slitW * 0.08, slitY - 1, 2, 2);
      ctx.fillRect(slitW * 0.22, slitY - 2, 2, 2);
      if (spark > 0.6) {
        ctx.strokeStyle = "rgba(255, 236, 170, 0.9)";
        ctx.beginPath();
        ctx.moveTo(-slitW * 0.42, -size * 0.45);
        ctx.lineTo(-slitW * 0.3, -size * 0.62);
        ctx.lineTo(-slitW * 0.18, -size * 0.46);
        ctx.stroke();
      }
    }
  } else {
    // Glowing scanner slit.
    ctx.fillStyle = visorColor;
    drawRoundedRect(-slitW / 2 + 2, slitY - slitH / 2 + 2, slitW - 4, slitH - 4, (slitH - 4) / 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillRect(-slitW * 0.18, slitY - 1, slitW * 0.36, Math.max(1.5, slitH * 0.22));
    // Scan ticks
    ctx.strokeStyle = "rgba(15, 10, 20, 0.45)";
    ctx.lineWidth = 1;
    for (const sx of [-0.28, 0, 0.28]) {
      ctx.beginPath();
      ctx.moveTo(slitW * sx, slitY - slitH * 0.2);
      ctx.lineTo(slitW * sx, slitY + slitH * 0.2);
      ctx.stroke();
    }
  }

  // Small front sensor nub.
  ctx.fillStyle = fleeing ? "#8a7a55" : "#f6edf8";
  ctx.fillRect(-size * 0.1, size * 0.42, size * 0.2, size * 0.16);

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
  canvas.style.width = targetW + "px";
  canvas.style.height = targetH + "px";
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
  // Expose awaitingDirection to the renderer without mutating game logic.
  game.awaitingDirection = Boolean(st.awaitingDirection);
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
      if (result.code === "respawn-resume") {
        setStatus("Press an arrow / WASD to move.");
      } else if (result.code === "awaiting-direction") {
        // Keep the hint visible while parked.
        setStatus("Press an arrow / WASD to move.");
      }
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
  window.__neonAlley = { getState: () => session.getState() };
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
