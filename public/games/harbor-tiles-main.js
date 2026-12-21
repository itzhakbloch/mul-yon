import {
  HARBOR_TICK_MS,
  createHarborSession,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard
} from "../src/arcade-blocks-session.js";
import { connectionsFor, hasPath } from "../src/arcade-blocks.js";

const STORAGE_KEY = "mul-yon.harbor-tiles.scores.v1";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlaySub = document.getElementById("overlay-sub");
const playBtn = document.getElementById("play-btn");
const muteToggle = document.getElementById("mute-toggle");
const statusLine = document.getElementById("status-line");
const hudScore = document.getElementById("hud-score");
const hudMoves = document.getElementById("hud-moves");
const hudPar = document.getElementById("hud-par");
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

let session = createHarborSession({ seed: 1, stage: 1, tokenSpend: 0 });
let lastFrameMs = null;
let muted = true;
let audioCtx = null;
let lastMode = "ready";
let scoreSavedForRun = false;
let leaderboard = loadScores();
let swapMode = false;
let swapAnchor = null;
let flashMs = 0;

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function isCoarsePointer() { try { return Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch { return false; } }
function setupTouchVisibility() { touchControls.style.display = isCoarsePointer() ? "grid" : ""; }

function loadScores() { try { const raw = window.localStorage.getItem(STORAGE_KEY); if (!raw) return []; const p = parseLeaderboard(raw); return p.ok ? p.leaderboard : []; } catch { return []; } }
function persistScores(entries) { try { window.localStorage.setItem(STORAGE_KEY, serializeLeaderboard(entries)); } catch {} }
function clearScores() { leaderboard = []; try { window.localStorage.removeItem(STORAGE_KEY); } catch {} renderScores(); }
function renderScores() {
  while (scoreList.firstChild) scoreList.removeChild(scoreList.firstChild);
  if (!leaderboard.length) { scoreEmpty.hidden = false; return; }
  scoreEmpty.hidden = true;
  for (const entry of leaderboard) {
    const li = document.createElement("li");
    const main = document.createElement("span"); main.textContent = `${entry.tag} — ${entry.score}`;
    const meta = document.createElement("span"); meta.className = "score-meta";
    meta.textContent = ` · ${entry.moves}m · st${entry.stage}${entry.won ? " · clear" : ""}`;
    li.appendChild(main); li.appendChild(meta); scoreList.appendChild(li);
  }
}

function setStatus(text) { statusLine.textContent = text; }
function modeLabel(mode) { switch (mode) { case "ready": return "Ready"; case "playing": return "Running"; case "paused": return "Paused"; case "gameover": return "Out of Moves"; case "won": return "Clear!"; default: return "Ready"; } }
function getAudioContext() {
  if (muted) return null; const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return null;
  try { if (!audioCtx) audioCtx = new Ctx(); if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => {}); return audioCtx; } catch { return null; }
}
function beep({ freq = 440, duration = 0.06, type = "sine", gain = 0.035, sweep = 0 }) {
  const ac = getAudioContext(); if (!ac) return;
  try { const osc = ac.createOscillator(); const g = ac.createGain(); osc.type = type; osc.frequency.setValueAtTime(freq, ac.currentTime); if (sweep !== 0) osc.frequency.linearRampToValueAtTime(Math.max(40, freq + sweep), ac.currentTime + duration); g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(gain, ac.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration); osc.connect(g); g.connect(ac.destination); osc.start(ac.currentTime); osc.stop(ac.currentTime + duration + 0.02); } catch {}
}
function playSfx(name) {
  if (muted) return;
  switch (name) {
    case "start": beep({ freq: 330, duration: 0.07, type: "triangle", gain: 0.03, sweep: 140 }); break;
    case "rotate": beep({ freq: 520, duration: 0.04, type: "sine", gain: 0.02, sweep: 80 }); break;
    case "swap": beep({ freq: 300, duration: 0.06, type: "triangle", gain: 0.02, sweep: 100 }); break;
    case "undo": beep({ freq: 260, duration: 0.05, type: "sine", gain: 0.018, sweep: -60 }); break;
    case "win": beep({ freq: 440, duration: 0.1, type: "triangle", gain: 0.03, sweep: 260 }); break;
    case "bad": beep({ freq: 160, duration: 0.08, type: "sawtooth", gain: 0.02, sweep: -40 }); break;
    case "pause": beep({ freq: 280, duration: 0.04, type: "sine", gain: 0.015, sweep: -40 }); break;
    default: break;
  }
}

function updateHud() {
  const st = session.getState(); const snap = st.snapshot;
  hudScore.textContent = String(snap ? snap.score : 0);
  hudMoves.textContent = String(snap ? `${snap.moves}/${snap.maxMoves}` : "0");
  hudPar.textContent = String(snap ? snap.par : 0);
  hudMode.textContent = modeLabel(st.mode);
}
function showOverlay(title, sub, buttonLabel) { overlayTitle.textContent = title; overlaySub.textContent = sub; playBtn.textContent = buttonLabel; overlay.classList.remove("is-hidden"); }
function hideOverlay() { overlay.classList.add("is-hidden"); }
function syncOverlay() {
  const st = session.getState();
  if (st.mode === "ready") showOverlay("HARBOR TILES", "Rotate and swap modular tiles to link the harbor beacons before moves run out.", "Start Puzzle");
  else if (st.mode === "paused") showOverlay("PAUSED", "Puzzle frozen. Resume when ready.", "Resume");
  else if (st.mode === "gameover") { const snap = st.snapshot; showOverlay("ROUTE BLOCKED", `Out of moves. Score ${snap ? snap.score : 0}.`, "Try Again"); }
  else if (st.mode === "won") { const snap = st.snapshot; showOverlay("ROUTE CONNECTED", `Harbor beacons linked. Score ${snap ? snap.score : 0}.`, "Run Again"); }
  else hideOverlay();
}

function ensurePlaying() {
  const st = session.getState();
  if (st.mode === "ready") { const res = session.start(); if (res.ok) { scoreSavedForRun = false; playSfx("start"); setStatus("Route the signal. Rotate or swap tiles to connect beacons."); } return res.ok; }
  if (st.mode === "paused") { const res = session.resume(); if (res.ok) { playSfx("start"); setStatus("Puzzle resumed."); } return res.ok; }
  if (st.mode === "gameover" || st.mode === "won") { doRestart(); return session.getState().mode === "playing"; }
  return st.mode === "playing";
}
function doStartOrResume() {
  const st = session.getState();
  if (st.mode === "playing") return;
  if (st.mode === "ready") ensurePlaying();
  else if (st.mode === "paused") { session.resume(); playSfx("start"); setStatus("Puzzle resumed."); }
  else if (st.mode === "gameover" || st.mode === "won") doRestart();
  syncOverlay(); updateHud();
}
function doRestart() {
  const nextSeed = ((session.getState().seed + 1) >>> 0) || 1;
  session.restart({ seed: nextSeed, stage: 1 }); session.start();
  scoreSavedForRun = false; swapMode = false; swapAnchor = null; flashMs = 0;
  playSfx("start"); setStatus("New puzzle. Connect the harbor beacons."); syncOverlay(); updateHud();
}
function doPauseToggle() {
  const st = session.getState();
  if (st.mode === "playing") { session.pause(); playSfx("pause"); setStatus("Paused."); }
  else if (st.mode === "paused") { session.resume(); playSfx("start"); setStatus("Puzzle resumed."); }
  else if (st.mode === "ready") ensurePlaying();
  syncOverlay(); updateHud();
}

function moveCursor(dx, dy) {
  const st = session.getState();
  if (st.mode !== "playing") return;
  session.moveCursor(dx, dy);
  updateHud();
}
function rotateAtCursor() {
  const st = session.getState();
  if (st.mode !== "playing") { doStartOrResume(); return; }
  const snap = st.snapshot; if (!snap) return;
  const { x, y } = snap.cursor;
  const res = session.rotate(x, y);
  if (res.ok) { playSfx("rotate"); handleAfterAction(res); }
  else { playSfx("bad"); setStatus(res.error || "Cannot rotate that tile."); }
}
function toggleSwapOrSwap() {
  const st = session.getState();
  if (st.mode !== "playing") return;
  const snap = st.snapshot; if (!snap) return;
  if (!swapMode) {
    swapMode = true; swapAnchor = { x: snap.cursor.x, y: snap.cursor.y };
    setStatus("Swap mode: move to an adjacent tile and press SWAP/Enter.");
    return;
  }
  // perform swap
  if (!swapAnchor) { swapMode = false; return; }
  if (swapAnchor.x === snap.cursor.x && swapAnchor.y === snap.cursor.y) { swapMode = false; swapAnchor = null; setStatus("Swap cancelled."); return; }
  const res = session.swap(swapAnchor.x, swapAnchor.y, snap.cursor.x, snap.cursor.y);
  if (res.ok) { playSfx("swap"); swapMode = false; swapAnchor = null; handleAfterAction(res); }
  else { playSfx("bad"); setStatus(res.error || "Cannot swap those tiles."); }
}
function doUndo() {
  const st = session.getState(); if (st.mode !== "playing") return;
  const res = session.undo();
  if (res.ok) { playSfx("undo"); setStatus("Move undone."); updateHud(); drawFrame(); }
  else { playSfx("bad"); setStatus(res.error || "Nothing to undo."); }
}

function handleAfterAction(res) {
  const st = res.state;
  if (st.mode === "won") { playSfx("win"); if (!reduceMotion) flashMs = 160; setStatus("Route connected! Save your score."); }
  else if (st.mode === "gameover") { playSfx("bad"); setStatus("Out of moves. Try again."); }
  else {
    const snap = st.snapshot;
    if (snap && snap.connected) setStatus("Route connected!");
    else setStatus(swapMode ? "Swap mode: select an adjacent tile." : "Keep routing the signal.");
  }
  onRunTransition(st);
  updateHud();
  drawFrame();
}

function onRunTransition(nextState) {
  const mode = nextState.mode; if (mode === lastMode) return;
  if (mode === "won") { playSfx("win"); if (!reduceMotion) flashMs = 160; }
  if (mode === "gameover") { playSfx("bad"); }
  lastMode = mode; syncOverlay();
}

function canvasCellFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = (event.clientX - rect.left) * scaleX;
  const y = (event.clientY - rect.top) * scaleY;
  const st = session.getState(); const snap = st.snapshot; if (!snap) return null;
  const size = snap.size;
  const pad = 40;
  const boardSize = canvas.width - pad * 2;
  const cell = boardSize / size;
  const gx = Math.floor((x - pad) / cell);
  const gy = Math.floor((y - pad) / cell);
  if (gx < 0 || gy < 0 || gx >= size || gy >= size) return null;
  return { x: gx, y: gy };
}

function onCanvasPointerDown(event) {
  const cell = canvasCellFromEvent(event);
  if (!cell) return;
  const st = session.getState();
  if (st.mode === "ready") ensurePlaying();
  if (session.getState().mode !== "playing") return;
  session.moveCursor(cell.x - session.getState().snapshot.cursor.x, cell.y - session.getState().snapshot.cursor.y);
  // If swap mode active and anchor is different, attempt swap; else rotate.
  if (swapMode && swapAnchor && (swapAnchor.x !== cell.x || swapAnchor.y !== cell.y)) {
    const res = session.swap(swapAnchor.x, swapAnchor.y, cell.x, cell.y);
    if (res.ok) { playSfx("swap"); swapMode = false; swapAnchor = null; handleAfterAction(res); return; }
    // if not adjacent, just move anchor
    swapMode = true; swapAnchor = { x: cell.x, y: cell.y }; setStatus("Swap mode: tap an adjacent tile."); updateHud(); drawFrame(); return;
  }
  // default click rotates
  const res = session.rotate(cell.x, cell.y);
  if (res.ok) { playSfx("rotate"); handleAfterAction(res); }
  else { updateHud(); drawFrame(); }
}

function onKeyDown(event) {
  if (event.defaultPrevented) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
  const st = session.getState();
  const key = event.key;
  if (key === "ArrowUp" || key === "w" || key === "W") { event.preventDefault(); if (st.mode === "ready") ensurePlaying(); moveCursor(0, -1); drawFrame(); return; }
  if (key === "ArrowDown" || key === "s" || key === "S") { event.preventDefault(); if (st.mode === "ready") ensurePlaying(); moveCursor(0, 1); drawFrame(); return; }
  if (key === "ArrowLeft" || key === "a" || key === "A") { event.preventDefault(); if (st.mode === "ready") ensurePlaying(); moveCursor(-1, 0); drawFrame(); return; }
  if (key === "ArrowRight" || key === "d" || key === "D") { event.preventDefault(); if (st.mode === "ready") ensurePlaying(); moveCursor(1, 0); drawFrame(); return; }
  if (key === "Enter" || key === " ") { event.preventDefault(); if (swapMode) toggleSwapOrSwap(); else rotateAtCursor(); return; }
  if (key === "x" || key === "X") { event.preventDefault(); if (st.mode === "ready") ensurePlaying(); toggleSwapOrSwap(); drawFrame(); return; }
  if (key === "u" || key === "U") { event.preventDefault(); doUndo(); return; }
  if (key === "p" || key === "P") { event.preventDefault(); doPauseToggle(); return; }
  if (key === "r" || key === "R") { event.preventDefault(); doRestart(); return; }
}

function setupTouchControls() {
  const buttons = touchControls.querySelectorAll("[data-action]");
  for (const btn of buttons) {
    const action = btn.getAttribute("data-action");
    const handler = (event) => {
      event.preventDefault();
      const st = session.getState(); if (st.mode === "ready") ensurePlaying();
      if (action === "up") { moveCursor(0, -1); drawFrame(); }
      else if (action === "down") { moveCursor(0, 1); drawFrame(); }
      else if (action === "left") { moveCursor(-1, 0); drawFrame(); }
      else if (action === "right") { moveCursor(1, 0); drawFrame(); }
      else if (action === "rotate") { if (swapMode) toggleSwapOrSwap(); else rotateAtCursor(); }
      else if (action === "swap") { toggleSwapOrSwap(); drawFrame(); }
      else if (action === "undo") { doUndo(); }
    };
    btn.addEventListener("pointerdown", handler);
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
  canvas.addEventListener("pointerdown", onCanvasPointerDown);
  setupTouchControls(); setupAudioUnlock();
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

// ----- Rendering -----
const COLORS = {
  waterTop: "#5fd3d8",
  waterBottom: "#0f6a7a",
  board: "#b89a72",
  boardDark: "#7a5a3a",
  tile: "#d8c39a",
  tileFixed: "#c7ad7f",
  tileEdge: "#7a5a3a",
  route: "#8f7a5a",
  flow: "#5fe7ff",
  flowWin: "#ffd36a",
  cursor: "#fff0a8",
  anchor: "#7ff0d6",
  start: "#ffd36a",
  end: "#7ff0d6"
};

function clear() { ctx.clearRect(0, 0, canvas.width, canvas.height); }

function boardMetrics(snap) {
  const size = snap.size; const pad = 40; const boardSize = canvas.width - pad * 2; const cell = boardSize / size;
  return { size, pad, boardSize, cell };
}

function drawBoard(snap) {
  const { size, pad, cell } = boardMetrics(snap);
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, COLORS.waterTop);
  bg.addColorStop(1, COLORS.waterBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // subtle water bands
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  for (let y = 18; y < canvas.height; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y + (y % 44 === 0 ? 2 : 0));
    ctx.quadraticCurveTo(canvas.width * 0.5, y - 4, canvas.width, y + 1);
    ctx.stroke();
  }

  // board slab
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.fillRect(pad - 2, pad + 6, cell * size + 16, cell * size + 14);
  const board = ctx.createLinearGradient(pad, pad, pad, pad + cell * size);
  board.addColorStop(0, "#d7b98a");
  board.addColorStop(1, "#a77f57");
  ctx.fillStyle = board;
  ctx.fillRect(pad - 8, pad - 8, cell * size + 16, cell * size + 16);
  ctx.strokeStyle = "#f2deb055";
  ctx.lineWidth = 2;
  ctx.strokeRect(pad - 7, pad - 7, cell * size + 14, cell * size + 14);

  const flowSet = computeFlowSet(snap);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const tile = snap.tiles[y * size + x];
      const px = pad + x * cell;
      const py = pad + y * cell;
      const isCursor = snap.cursor.x === x && snap.cursor.y === y;
      const isAnchor = swapAnchor && swapAnchor.x === x && swapAnchor.y === y;
      const inFlow = flowSet.has(`${x},${y}`);
      const isStart = snap.start.x === x && snap.start.y === y;
      const isEnd = snap.end.x === x && snap.end.y === y;
      const depth = 5;

      // tile shadow/side/top
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.fillRect(px + 4, py + 6, cell - 6, cell - 6);
      ctx.fillStyle = "#8a6848";
      ctx.fillRect(px + 2, py + cell - depth - 2, cell - 4, depth);
      const tg = ctx.createLinearGradient(px, py, px, py + cell);
      tg.addColorStop(0, tile.fixed ? "#ead7ae" : "#efdcb8");
      tg.addColorStop(1, tile.fixed ? COLORS.tileFixed : COLORS.tile);
      ctx.fillStyle = tg;
      ctx.fillRect(px + 2, py + 2, cell - 4, cell - 4 - depth);
      ctx.strokeStyle = isAnchor ? COLORS.anchor : (isCursor ? COLORS.cursor : "#8a6a4a88");
      ctx.lineWidth = (isCursor || isAnchor) ? 2.5 : 1;
      ctx.strokeRect(px + 2.5, py + 2.5, cell - 5, cell - 5 - depth);

      // pipe groove
      const conns = connectionsFor(tile.type, tile.rotation);
      const cx = px + cell / 2;
      const cy = py + (cell - depth) / 2 + 1;
      const arm = cell * 0.34;
      const thickness = Math.max(9, cell * 0.16);
      const connected = inFlow;
      const dirs = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
      // groove
      ctx.strokeStyle = "#7a6248";
      ctx.lineWidth = thickness + 4;
      ctx.lineCap = "round";
      for (const [dir, [dx, dy]] of Object.entries(dirs)) {
        if (!conns[dir]) continue;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + dx * arm, cy + dy * arm); ctx.stroke();
      }
      // water / pipe
      ctx.strokeStyle = connected ? (snap.connected ? COLORS.flowWin : COLORS.flow) : "#b9a07a";
      ctx.lineWidth = thickness;
      for (const [dir, [dx, dy]] of Object.entries(dirs)) {
        if (!conns[dir]) continue;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + dx * arm, cy + dy * arm); ctx.stroke();
      }
      // sheen
      if (connected) {
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = Math.max(2, thickness * 0.25);
        for (const [dir, [dx, dy]] of Object.entries(dirs)) {
          if (!conns[dir]) continue;
          ctx.beginPath(); ctx.moveTo(cx + dx * 2, cy + dy * 2 - 1); ctx.lineTo(cx + dx * (arm - 2), cy + dy * (arm - 2) - 1); ctx.stroke();
        }
      }
      // center node
      ctx.fillStyle = connected ? (snap.connected ? COLORS.flowWin : COLORS.flow) : "#cdb28a";
      ctx.beginPath(); ctx.arc(cx, cy, thickness * 0.58, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#7a6248";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (isStart || isEnd) {
        // Extruded marker with a grounded side ring.
        ctx.fillStyle = "rgba(0,0,0,0.24)";
        ctx.beginPath(); ctx.arc(cx + 1, cy + 3, thickness * 0.95, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = isStart ? "#7a4a12" : "#12545a";
        ctx.beginPath(); ctx.arc(cx, cy + 2, thickness * 0.95, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = isStart ? COLORS.start : COLORS.end;
        ctx.beginPath(); ctx.arc(cx, cy, thickness * 0.95, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#6a4a2a";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath(); ctx.arc(cx - thickness * 0.25, cy - thickness * 0.3, thickness * 0.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#5a3a10";
        ctx.font = `bold ${Math.floor(cell * 0.22)}px "DM Sans", sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(isStart ? "S" : "E", cx, cy + 0.5);
      }
    }
  }

  ctx.fillStyle = "#fff0bf";
  ctx.font = '700 11px "DM Mono", monospace';
  ctx.textAlign = "right"; ctx.textBaseline = "middle";
  ctx.fillText("IN", pad - 10, pad + snap.start.y * cell + cell / 2);
  ctx.textAlign = "left";
  ctx.fillStyle = "#bff8ff";
  ctx.fillText("OUT", pad + cell * size + 10, pad + snap.end.y * cell + cell / 2);

  if (swapMode) {
    ctx.fillStyle = "#fff0bf";
    ctx.font = '700 12px "DM Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText("SWAP MODE", canvas.width / 2, canvas.height - 12);
  }
}

function computeFlowSet(snap) {
  // BFS from start following connected tiles to mark flow.
  const size = snap.size;
  const visited = new Set();
  const queue = [{ x: snap.start.x, y: snap.start.y }];
  visited.add(`${snap.start.x},${snap.start.y}`);
  const dirs = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
  const opp = { N: "S", S: "N", E: "W", W: "E" };
  while (queue.length > 0) {
    const cur = queue.shift();
    const tile = snap.tiles[cur.y * size + cur.x];
    if (!tile) continue;
    const conns = connectionsFor(tile.type, tile.rotation);
    for (const [dir, [dx, dy]] of Object.entries(dirs)) {
      if (!conns[dir]) continue;
      const nx = cur.x + dx; const ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const nTile = snap.tiles[ny * size + nx];
      if (!nTile) continue;
      const nConns = connectionsFor(nTile.type, nTile.rotation);
      if (!nConns[opp[dir]]) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      visited.add(key); queue.push({ x: nx, y: ny });
    }
  }
  return visited;
}

function drawFrame() {
  const st = session.getState(); const snap = st.snapshot;
  clear();
  if (snap) drawBoard(snap);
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
  const st = session.getState();
  if (st.mode === "playing") session.step(dt);
  onRunTransition(session.getState());
  updateHud();
  drawFrame();
  window.requestAnimationFrame(tick);
}

function boot() {
  setupTouchVisibility(); bindUi(); renderScores(); syncOverlay(); updateHud(); drawFrame();
  window.requestAnimationFrame(tick);
  window.__harborTiles = { getState: () => session.getState(), restart: () => doRestart() };
}
boot();
