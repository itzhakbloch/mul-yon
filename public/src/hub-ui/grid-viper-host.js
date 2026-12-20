import {
  createArcadeSession,
  exitArcadeSession,
  getArcadeSessionLeaderboard,
  getWorldArcadeRegistry,
  pauseArcadeSession,
  queueArcadeDirection,
  restartArcadeSession,
  resumeArcadeSession,
  startArcadeSession,
  stepArcadeSession
} from "../arcade-session.js";
import {
  applyArcadeTokenEvent,
  parseArcadeScoreStore,
  serializeArcadeScoreStore
} from "../arcade-cabinets.js";
import {
  getHighScores,
  parseScoreBoard,
  recordHighScore
} from "../hub/games-index.js";
import {
  HUB_DEFAULT_LOCALE,
  getHubLocaleDirection,
  normalizeHubLocale,
  t
} from "../hub/hub-i18n.js";
import { getBrowserStorage, loadJson, saveJson } from "./storage-safe.js";
import { mountDualStarfield } from "./starfield-3d.js";

const STORAGE = getBrowserStorage("local");
const LOCALE_KEY = "mulyon.hub.locale.v1";
const ARCADE_STORE_KEY = "mulyon.arcade.store.v1";
const HUB_SCORES_KEY = "mulyon.hub.scores.v1";

const DIRECTION_KEYS = Object.freeze({
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right"
});

const DIRECTION_VECTORS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 })
});

const state = {
  locale: normalizeHubLocale(loadJson(STORAGE, LOCALE_KEY, HUB_DEFAULT_LOCALE)),
  session: null,
  hubScores: parseScoreBoard(""),
  rafId: null,
  lastFrameMs: 0,
  dirty: true
};

function byId(id) {
  return document.getElementById(id);
}

function tr(key) {
  return t(state.locale, key);
}

function loadArcadeStore() {
  try {
    const raw = STORAGE ? STORAGE.getItem(ARCADE_STORE_KEY) : "";
    const parsed = parseArcadeScoreStore(typeof raw === "string" ? raw : "");
    if (parsed.tokenBalance < 1) {
      const refill = applyArcadeTokenEvent(parsed, {
        kind: "earn",
        amount: 20,
        reason: "starter-grant",
        atMs: Date.now()
      });
      if (refill.ok) return refill.store;
    }
    return parsed;
  } catch {
    return parseArcadeScoreStore("");
  }
}

function saveArcadeStore(store) {
  try {
    if (STORAGE) STORAGE.setItem(ARCADE_STORE_KEY, serializeArcadeScoreStore(store));
  } catch {
    // Ignore storage quota or private mode failures.
  }
}

function loadHubScores() {
  try {
    const raw = STORAGE ? STORAGE.getItem(HUB_SCORES_KEY) : "";
    return parseScoreBoard(typeof raw === "string" ? raw : "");
  } catch {
    return parseScoreBoard("");
  }
}

function saveHubScore(score, achievedAtMs) {
  if (!Number.isInteger(score) || score <= 0) return;
  const result = recordHighScore(
    state.hubScores,
    { gameId: "grid-viper", score, nickname: "YOU", achievedAtMs },
    { cap: 10 }
  );
  if (result.ok) {
    state.hubScores = result.board;
    saveJson(STORAGE, HUB_SCORES_KEY, state.hubScores);
  }
}

function applyLocale() {
  document.documentElement.lang = state.locale;
  document.documentElement.dir = getHubLocaleDirection(state.locale);
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (key) node.textContent = tr(key);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
    const key = node.getAttribute("data-i18n-aria");
    if (key) node.setAttribute("aria-label", tr(key));
  });
  const langBtn = byId("lang-toggle");
  if (langBtn) langBtn.textContent = tr("nav.languageToggle");
  renderUI();
}

function ensureTokens(session) {
  if (!session || session.store.tokenBalance >= 1) return session;
  const granted = applyArcadeTokenEvent(session.store, {
    kind: "earn",
    amount: 20,
    reason: "starter-grant",
    atMs: Date.now()
  });
  if (!granted.ok) return session;
  return { ...session, store: granted.store };
}

function startRun() {
  const base = createArcadeSession({
    cabinetId: "grid-viper",
    registry: getWorldArcadeRegistry(),
    store: loadArcadeStore()
  });
  const started = startArcadeSession(base, { atMs: Date.now() });
  if (started.ok) {
    state.session = started.session;
    saveArcadeStore(state.session.store);
  } else {
    state.session = base;
  }
  state.dirty = true;
  renderUI();
  byId("grid-viper-canvas")?.focus();
}

function restartRun() {
  if (!state.session) {
    startRun();
    return;
  }
  const replenished = ensureTokens(state.session);
  const result = restartArcadeSession(replenished, { atMs: Date.now() });
  if (!result.ok) {
    const statusLine = byId("gv-status-line");
    if (statusLine) statusLine.textContent = result.error;
    return;
  }
  state.session = result.session;
  saveArcadeStore(state.session.store);
  state.dirty = true;
  renderUI();
  byId("grid-viper-canvas")?.focus();
}

function togglePause() {
  if (!state.session) return;
  const result = state.session.status === "paused"
    ? resumeArcadeSession(state.session)
    : pauseArcadeSession(state.session);
  if (!result.ok) return;
  state.session = result.session;
  state.dirty = true;
  renderUI();
}

function queueDirection(direction) {
  if (!state.session) return;
  if (state.session.status === "paused") {
    const resumed = resumeArcadeSession(state.session);
    if (resumed.ok) state.session = resumed.session;
  }
  const result = queueArcadeDirection(state.session, direction);
  if (!result.ok) return;
  state.session = result.session;
  state.dirty = true;
  syncCanvasDataset();
}

function bestScore() {
  const sessionBoard = state.session ? getArcadeSessionLeaderboard(state.session) : [];
  const hubBoard = getHighScores(state.hubScores, "grid-viper", 1);
  const current = state.session?.game ? state.session.game.score : 0;
  return Math.max(
    current,
    sessionBoard.length ? sessionBoard[0].score : 0,
    hubBoard.length ? hubBoard[0].score : 0
  );
}

function syncCanvasDataset() {
  const canvas = byId("grid-viper-canvas");
  if (!canvas || !state.session) return;
  const game = state.session.game;
  canvas.dataset.status = game ? game.status : state.session.status;
  canvas.dataset.tick = game ? String(game.tick) : "0";
  canvas.dataset.direction = game ? game.pendingDirection : "right";
  canvas.dataset.score = game ? String(game.score) : "0";
}

function drawCanvas() {
  const canvas = byId("grid-viper-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  ctx.fillStyle = "#0c1012";
  ctx.fillRect(0, 0, width, height);

  const game = state.session?.game;
  if (!game) {
    ctx.font = "15px 'DM Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#5e7a6d";
    ctx.fillText("GRID VIPER", width / 2, height / 2);
    return;
  }

  const cell = Math.max(6, Math.floor(Math.min((width - 40) / game.grid.width, (height - 52) / game.grid.height)));
  const boardW = cell * game.grid.width;
  const boardH = cell * game.grid.height;
  const originX = Math.floor((width - boardW) / 2);
  const originY = Math.floor((height - boardH) / 2);

  // Playfield base
  ctx.fillStyle = "#10181a";
  ctx.fillRect(originX, originY, boardW, boardH);

  // Crisp subtle grid lines
  ctx.strokeStyle = "#162326";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 1; gx < game.grid.width; gx += 1) {
    const px = originX + gx * cell + 0.5;
    ctx.moveTo(px, originY);
    ctx.lineTo(px, originY + boardH);
  }
  for (let gy = 1; gy < game.grid.height; gy += 1) {
    const py = originY + gy * cell + 0.5;
    ctx.moveTo(originX, py);
    ctx.lineTo(originX + boardW, py);
  }
  ctx.stroke();

  // Outer frame
  ctx.strokeStyle = "#2c4a3c";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(originX - 0.5, originY - 0.5, boardW + 1, boardH + 1);

  // Food
  if (game.food) {
    const fx = originX + game.food.x * cell;
    const fy = originY + game.food.y * cell;
    ctx.fillStyle = "#e9b96e";
    ctx.fillRect(fx + 2, fy + 2, cell - 4, cell - 4);
    ctx.fillStyle = "#fff1cc";
    ctx.fillRect(fx + 4, fy + 4, Math.max(2, Math.floor((cell - 8) * 0.45)), Math.max(2, Math.floor((cell - 8) * 0.45)));
  }

  // Snake segments
  game.snake.forEach((segment, index) => {
    const sx = originX + segment.x * cell;
    const sy = originY + segment.y * cell;
    ctx.fillStyle = index === 0 ? "#b8f0d8" : index % 2 ? "#5fa77f" : "#7bc79a";
    ctx.fillRect(sx + 1, sy + 1, cell - 2, cell - 2);
    if (index === 0) {
      const vec = DIRECTION_VECTORS[game.direction] || DIRECTION_VECTORS.right;
      ctx.fillStyle = "#0c201e";
      const eyeSize = Math.max(2, Math.floor(cell * 0.16));
      const cx = sx + cell / 2 + vec.x * (cell * 0.2);
      const cy = sy + cell / 2 + vec.y * (cell * 0.2);
      ctx.fillRect(Math.round(cx - eyeSize / 2), Math.round(cy - eyeSize / 2), eyeSize, eyeSize);
    }
  });

  // Pause / end overlay
  if (game.status !== "running") {
    const bandY = originY + Math.floor(boardH / 2) - 28;
    ctx.fillStyle = "rgba(12, 16, 18, 0.84)";
    ctx.fillRect(originX, bandY, boardW, 56);
    ctx.strokeStyle = "#2c4a3c";
    ctx.strokeRect(originX, bandY, boardW, 56);
    ctx.font = "600 17px 'DM Mono', Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#e9d9a8";
    const label = game.status === "paused"
      ? tr("games.status.paused")
      : game.status === "won"
        ? tr("games.status.won")
        : tr("games.status.gameOver");
    ctx.fillText(label, width / 2, bandY + 34);
  }
}

function renderUI() {
  if (!state.session) return;
  const game = state.session.game;
  const scoreEl = byId("gv-score");
  const bestEl = byId("gv-best");
  const pillEl = byId("gv-status-pill");
  const statusLine = byId("gv-status-line");
  const pauseBtn = byId("gv-pause");
  const boardEl = byId("gv-leaderboard");

  if (scoreEl) scoreEl.textContent = String(game ? game.score : 0);
  if (bestEl) bestEl.textContent = String(bestScore());

  if (pillEl) {
    const st = game ? game.status : state.session.status;
    pillEl.dataset.state = st;
    if (st === "running") pillEl.textContent = tr("games.status.playing");
    else if (st === "paused") pillEl.textContent = tr("games.status.paused");
    else if (st === "won") pillEl.textContent = tr("games.status.won");
    else pillEl.textContent = tr("games.status.gameOver");
  }

  if (pauseBtn) {
    pauseBtn.textContent = state.session.status === "paused" ? tr("games.resume") : tr("games.pause");
    pauseBtn.disabled = state.session.status !== "playing" && state.session.status !== "paused";
  }

  if (statusLine) {
    statusLine.textContent = state.session.status === "playing" ? "" : state.session.message;
  }

  if (boardEl) {
    const board = getArcadeSessionLeaderboard(state.session);
    boardEl.textContent = board.length
      ? `${tr("games.highScores")}: ${board.map((entry, idx) => `${idx + 1}. ${entry.initials} ${entry.score}`).join(" · ")}`
      : `${tr("games.highScores")}: ${tr("games.noScores")}`;
  }

  syncCanvasDataset();
  drawCanvas();
}

function handleKeyDown(event) {
  if (event.code === "Escape") {
    event.preventDefault();
    if (state.session) {
      const exited = exitArcadeSession(state.session);
      if (exited.ok) saveArcadeStore(exited.session.store);
    }
    window.location.href = "../launcher.html#games";
    return;
  }
  if (event.code === "KeyP" || event.code === "Space") {
    event.preventDefault();
    if (!event.repeat) togglePause();
    return;
  }
  if (event.code === "KeyR") {
    event.preventDefault();
    if (!event.repeat) restartRun();
    return;
  }
  const direction = DIRECTION_KEYS[event.code];
  if (direction) {
    event.preventDefault();
    queueDirection(direction);
  }
}

function loop(nowMs) {
  if (!state.lastFrameMs) state.lastFrameMs = nowMs;
  const deltaMs = Math.min(250, Math.max(0, nowMs - state.lastFrameMs));
  state.lastFrameMs = nowMs;

  if (state.session && state.session.status === "playing") {
    const result = stepArcadeSession(state.session, deltaMs);
    if (result.ok) {
      state.session = result.session;
      if (result.steps > 0) state.dirty = true;
      if (result.code === "finished") {
        saveArcadeStore(state.session.store);
        if (state.session.game && state.session.game.score > 0) {
          saveHubScore(state.session.game.score, Date.now());
        }
        state.dirty = true;
      }
    }
  }

  if (state.dirty) {
    renderUI();
    state.dirty = false;
  }

  state.rafId = window.requestAnimationFrame(loop);
}

function init() {
  state.hubScores = loadHubScores();
  applyLocale();

  const farCanvas = byId("starfield-far");
  const midCanvas = byId("starfield-mid");
  const stars = mountDualStarfield({ farCanvas, midCanvas });

  byId("lang-toggle")?.addEventListener("click", () => {
    state.locale = state.locale === "en" ? "he" : "en";
    saveJson(STORAGE, LOCALE_KEY, state.locale);
    applyLocale();
  });
  byId("gv-pause")?.addEventListener("click", togglePause);
  byId("gv-restart")?.addEventListener("click", restartRun);
  byId("gv-back")?.addEventListener("click", () => {
    if (state.session) {
      const exited = exitArcadeSession(state.session);
      if (exited.ok) saveArcadeStore(exited.session.store);
    }
  });

  document.querySelectorAll("[data-direction]").forEach((btn) => {
    const dir = btn.getAttribute("data-direction");
    if (!dir) return;
    btn.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      queueDirection(dir);
    });
    btn.addEventListener("click", () => queueDirection(dir));
  });

  document.addEventListener("keydown", handleKeyDown);
  window.addEventListener("pagehide", () => {
    if (state.rafId !== null) window.cancelAnimationFrame(state.rafId);
    stars.dispose();
  });

  startRun();
  state.rafId = window.requestAnimationFrame(loop);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
