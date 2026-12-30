import {
  ARCADE_TICK_MS,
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
  t
} from "../hub/hub-i18n.js";
import { getBrowserStorage } from "./storage-safe.js";
import { mountDualStarfield } from "./starfield-3d.js";

const STORAGE = getBrowserStorage("local");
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
  session: null,
  hubScores: parseScoreBoard(""),
  rafId: null,
  lastFrameMs: 0,
  dirty: true,
  lastScore: 0,
  popCell: null,
  popUntil: 0,
  popProgress: 0,
  reducedMotion: false,
  prevSnake: null,
  prevTick: -1,
  prevFood: null
};

function byId(id) {
  return document.getElementById(id);
}

function tr(key) {
  return t(HUB_DEFAULT_LOCALE, key);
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
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  document.documentElement.setAttribute("translate", "no");
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (key) node.textContent = tr(key);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
    const key = node.getAttribute("data-i18n-aria");
    if (key) node.setAttribute("aria-label", tr(key));
  });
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

function resetRenderState() {
  state.lastScore = 0;
  state.popCell = null;
  state.popUntil = 0;
  state.popProgress = 0;
  state.prevSnake = null;
  state.prevTick = -1;
  state.prevFood = null;
}

function syncRenderSnapshot(session) {
  const game = session?.game;
  if (!game) {
    state.prevSnake = null;
    state.prevTick = -1;
    state.prevFood = null;
    return;
  }
  state.prevSnake = game.snake.map((segment) => ({ x: segment.x, y: segment.y }));
  state.prevTick = game.tick;
  state.prevFood = game.food ? { x: game.food.x, y: game.food.y } : null;
}

function snapshotBeforeStep() {
  const game = state.session?.game;
  if (!game) return null;
  return {
    snake: game.snake.map((segment) => ({ x: segment.x, y: segment.y })),
    tick: game.tick,
    food: game.food ? { x: game.food.x, y: game.food.y } : null
  };
}

function captureStepTransition(before, result) {
  if (!before || !result?.ok || result.steps <= 0) return;
  const game = result.session?.game;
  if (!game) return;
  // Only interpolate clean single-step transitions; multi-step catch-up snaps.
  if (result.steps !== 1) {
    syncRenderSnapshot(result.session);
    return;
  }
  state.prevSnake = before.snake;
  state.prevTick = before.tick;
  state.prevFood = before.food;
  // If the snake didn't move (shouldn't happen on a step), keep snap in sync.
  if (game.tick === before.tick) {
    syncRenderSnapshot(result.session);
  }
}

function interpolationAlpha() {
  if (state.reducedMotion) return 1;
  const session = state.session;
  const game = session?.game;
  if (!session || session.status !== "playing" || !game || game.status !== "running") return 1;
  if (!state.prevSnake || state.prevTick !== game.tick - 1) return 1;
  const alpha = session.tickAccumulatorMs / ARCADE_TICK_MS;
  if (!Number.isFinite(alpha)) return 1;
  return Math.max(0, Math.min(1, alpha));
}

function interpolatedSnake(game, alpha) {
  const current = game.snake;
  const prev = state.prevSnake;
  if (!prev || alpha >= 1 || alpha <= 0) return current.map((segment) => ({ x: segment.x, y: segment.y, interp: false }));
  const sameLength = prev.length === current.length;
  const grewByOne = prev.length + 1 === current.length;
  if (!sameLength && !grewByOne) {
    return current.map((segment) => ({ x: segment.x, y: segment.y, interp: false }));
  }
  return current.map((segment, index) => {
    const prevSeg = prev[index] ?? prev[prev.length - 1] ?? segment;
    // Guard against grid wrap (not used in this game) or any discontinuity.
    if (Math.abs(segment.x - prevSeg.x) > 1 || Math.abs(segment.y - prevSeg.y) > 1) {
      return { x: segment.x, y: segment.y, interp: false };
    }
    return {
      x: prevSeg.x + (segment.x - prevSeg.x) * alpha,
      y: prevSeg.y + (segment.y - prevSeg.y) * alpha,
      interp: alpha > 0 && alpha < 1
    };
  });
}

function startRun() {
  resetRenderState();
  const base = createArcadeSession({
    cabinetId: "grid-viper",
    registry: getWorldArcadeRegistry(),
    store: loadArcadeStore()
  });
  const prepared = ensureTokens(base);
  const started = startArcadeSession(prepared, { atMs: Date.now() });
  if (started.ok) {
    state.session = started.session;
    saveArcadeStore(state.session.store);
  } else {
    // Keep a ready/idle session rather than a broken one; replenish+retry once.
    const retryBase = ensureTokens(base);
    const retry = startArcadeSession(retryBase, { atMs: Date.now() });
    state.session = retry.ok ? retry.session : { ...base, store: retryBase.store, message: started.error };
    if (retry.ok) saveArcadeStore(state.session.store);
  }
  syncRenderSnapshot(state.session);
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
  let result = restartArcadeSession(replenished, { atMs: Date.now() });
  if (!result.ok && result.code === "insufficient-tokens") {
    const retryStore = ensureTokens({ ...replenished, store: replenished.store }).store;
    result = restartArcadeSession({ ...replenished, store: retryStore }, { atMs: Date.now() });
  }
  if (!result.ok) {
    // Keep the session valid and idle; never leave a stale paused/running loop behind.
    state.session = result.session && result.session.version === 1
      ? { ...result.session, status: result.session.status === "playing" ? "idle" : result.session.status }
      : createArcadeSession({ cabinetId: "grid-viper", registry: getWorldArcadeRegistry(), store: replenished.store });
    state.session = { ...state.session, message: result.error || state.session.message };
    resetRenderState();
    syncRenderSnapshot(state.session);
    state.dirty = true;
    renderUI();
    return;
  }
  state.session = result.session;
  resetRenderState();
  syncRenderSnapshot(state.session);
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
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, "#f2c78a");
  bg.addColorStop(0.55, "#d8a46a");
  bg.addColorStop(1, "#8a5a3a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const game = state.session?.game;
  if (!game) {
    ctx.font = "700 18px 'DM Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#5a3a1e";
    ctx.fillText("GRID VIPER", width / 2, height / 2);
    return;
  }

  const cell = Math.max(6, Math.floor(Math.min((width - 40) / game.grid.width, (height - 52) / game.grid.height)));
  const boardW = cell * game.grid.width;
  const boardH = cell * game.grid.height;
  const originX = Math.floor((width - boardW) / 2);
  const originY = Math.floor((height - boardH) / 2);

  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(originX + 6, originY + 8, boardW, boardH);
  ctx.fillStyle = "#6a3f2a";
  ctx.fillRect(originX - 4, originY + boardH, boardW + 8, 10);
  ctx.fillStyle = "#8a5638";
  ctx.fillRect(originX - 4, originY - 4, boardW + 8, boardH + 8);

  const field = ctx.createLinearGradient(originX, originY, originX, originY + boardH);
  field.addColorStop(0, "#2f7a63");
  field.addColorStop(1, "#1f5a48");
  ctx.fillStyle = field;
  ctx.fillRect(originX, originY, boardW, boardH);

  for (let gy = 0; gy < game.grid.height; gy += 1) {
    for (let gx = 0; gx < game.grid.width; gx += 1) {
      const px = originX + gx * cell;
      const py = originY + gy * cell;
      ctx.fillStyle = ((gx + gy) % 2 === 0) ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
      ctx.fillRect(px, py, cell, cell);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.fillRect(px + 1, py + 1, cell - 2, 1);
    }
  }
  ctx.strokeStyle = "#f3d39a";
  ctx.lineWidth = 2;
  ctx.strokeRect(originX - 1, originY - 1, boardW + 2, boardH + 2);

  // Food (amber fruit)
  if (game.food) {
    const cx = originX + game.food.x * cell + cell / 2;
    const cy = originY + game.food.y * cell + cell / 2;
    const r = Math.max(4, cell * 0.34);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.55, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.2, cx, cy, r);
    g.addColorStop(0, "#fff6bf");
    g.addColorStop(0.45, "#ffcc5a");
    g.addColorStop(1, "#d9781f");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fff0a8";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#7a4a1a";
    ctx.fillRect(cx - 1, cy - r - 2, 2, 4);
    ctx.fillStyle = "#7fd06a";
    ctx.beginPath();
    ctx.ellipse(cx + 3, cy - r - 1, 3, 1.5, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Snake segments (beveled) — interpolated visually between fixed-timestep ticks.
  const alpha = interpolationAlpha();
  const renderSnake = interpolatedSnake(game, alpha);
  renderSnake.forEach((segment, index) => {
    const sx = originX + segment.x * cell;
    const sy = originY + segment.y * cell;
    const inset = 1.5;
    const w = cell - inset * 2;
    const h = cell - inset * 2;
    const sideH = Math.max(2, cell * 0.18);
    const radius = Math.max(2, Math.min(5, cell * 0.22));
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(sx + inset + 2, sy + inset + 3, w, h);
    ctx.fillStyle = index === 0 ? "#2f8f6f" : "#1f6a52";
    ctx.fillRect(sx + inset, sy + inset + h - sideH, w, sideH);
    const top = ctx.createLinearGradient(sx, sy, sx, sy + h);
    if (index === 0) { top.addColorStop(0, "#cffff0"); top.addColorStop(1, "#5fd6a8"); }
    else if (index % 2) { top.addColorStop(0, "#8fe8bf"); top.addColorStop(1, "#3fa87a"); }
    else { top.addColorStop(0, "#a8f0cf"); top.addColorStop(1, "#4fbe90"); }
    ctx.fillStyle = top;
    // Rounded top face for smoother motion.
    const tx = sx + inset;
    const ty = sy + inset;
    const th = h - sideH;
    const r = Math.min(radius, th / 2, w / 2);
    if (typeof ctx.beginPath === "function" && typeof ctx.arcTo === "function") {
      ctx.beginPath();
      ctx.moveTo(tx + r, ty);
      ctx.arcTo(tx + w, ty, tx + w, ty + th, r);
      ctx.arcTo(tx + w, ty + th, tx, ty + th, r);
      ctx.arcTo(tx, ty + th, tx, ty, r);
      ctx.arcTo(tx, ty, tx + w, ty, r);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillRect(tx, ty, w, th);
      ctx.strokeStyle = "rgba(255,255,255,0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 0.5, ty + 0.5, w - 1, th - 1);
    }
    if (index === 0) {
      const vec = DIRECTION_VECTORS[game.direction] || DIRECTION_VECTORS.right;
      const ex = sx + cell / 2 + vec.x * (cell * 0.18);
      const ey = sy + cell / 2 + vec.y * (cell * 0.18);
      const sideX = -vec.y;
      const sideY = vec.x;
      const er = Math.max(1.8, cell * 0.1);
      ctx.fillStyle = "#1a3a2f";
      ctx.beginPath(); ctx.arc(ex + sideX * cell * 0.16, ey + sideY * cell * 0.16, er, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex - sideX * cell * 0.16, ey - sideY * cell * 0.16, er, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff7cf";
      ctx.beginPath(); ctx.arc(ex + sideX * cell * 0.16 - er * 0.25, ey + sideY * cell * 0.16 - er * 0.25, er * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(ex - sideX * cell * 0.16 - er * 0.25, ey - sideY * cell * 0.16 - er * 0.25, er * 0.35, 0, Math.PI * 2); ctx.fill();
    }
  });

  // Tactile eat pop: an expanding ring where the head just scored.
  if (state.popCell && state.popProgress > 0 && state.popProgress < 1) {
    const px = originX + state.popCell.x * cell + cell / 2;
    const py = originY + state.popCell.y * cell + cell / 2;
    ctx.strokeStyle = `rgba(255, 243, 207, ${(1 - state.popProgress) * 0.75})`;
    ctx.lineWidth = Math.max(1, 3 * (1 - state.popProgress));
    ctx.beginPath();
    ctx.arc(px, py, cell * (0.35 + state.popProgress * 0.9), 0, Math.PI * 2);
    ctx.stroke();
  }

  // Pause / end overlay
  if (game.status !== "running") {
    const bandY = originY + Math.floor(boardH / 2) - 30;
    ctx.fillStyle = "rgba(42, 24, 12, 0.72)";
    ctx.fillRect(originX, bandY, boardW, 60);
    ctx.fillStyle = "rgba(255, 243, 210, 0.12)";
    ctx.fillRect(originX, bandY, boardW, 2);
    ctx.strokeStyle = "#f3d39a";
    ctx.lineWidth = 2;
    ctx.strokeRect(originX + 1, bandY + 1, boardW - 2, 58);
    ctx.font = "800 20px 'DM Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff3cf";
    const label = game.status === "paused" ? tr("games.status.paused") : game.status === "won" ? tr("games.status.won") : tr("games.status.gameOver");
    ctx.fillText(label, width / 2, bandY + 38);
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
    window.location.href = "../index.html#games";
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
    const before = snapshotBeforeStep();
    const result = stepArcadeSession(state.session, deltaMs);
    if (result.ok) {
      captureStepTransition(before, result);
      state.session = result.session;
      if (result.code === "finished") {
        saveArcadeStore(state.session.store);
        if (state.session.game && state.session.game.score > 0) {
          saveHubScore(state.session.game.score, Date.now());
        }
      }
      // Render every playing frame for smooth interpolation (alpha changes each frame).
      state.dirty = true;
    }
  }

  if (state.session?.game) {
    const score = state.session.game.score;
    if (score > state.lastScore && !state.reducedMotion) {
      const head = state.session.game.snake?.[0];
      state.popCell = head ? { x: head.x, y: head.y } : null;
      state.popUntil = nowMs + 240;
      state.popProgress = 0;
    }
    state.lastScore = score;
  }
  if (state.popUntil) {
    if (nowMs < state.popUntil) {
      state.popProgress = 1 - (state.popUntil - nowMs) / 240;
      state.dirty = true;
    } else {
      state.popUntil = 0;
      state.popCell = null;
      state.popProgress = 0;
      state.dirty = true;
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
  state.reducedMotion = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
  applyLocale();

  const farCanvas = byId("starfield-far");
  const midCanvas = byId("starfield-mid");
  const stars = mountDualStarfield({ farCanvas, midCanvas });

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
  let lifecycleDisposed = false;
  const stopLoop = () => {
    if (state.rafId !== null) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  };
  const startLoop = () => {
    if (lifecycleDisposed || state.rafId !== null) return;
    state.lastFrameMs = 0;
    state.rafId = window.requestAnimationFrame(loop);
  };
  const pauseHost = () => {
    stopLoop();
    if (stars && typeof stars.pause === "function") stars.pause();
  };
  const resumeHost = () => {
    if (lifecycleDisposed) return;
    if (stars && typeof stars.resume === "function") stars.resume();
    startLoop();
  };
  const disposeHost = () => {
    if (lifecycleDisposed) return;
    lifecycleDisposed = true;
    stopLoop();
    if (stars && typeof stars.dispose === "function") stars.dispose();
  };
  window.addEventListener("pagehide", (event) => {
    if (event && event.persisted) {
      pauseHost();
      return;
    }
    disposeHost();
  });
  window.addEventListener("pageshow", (event) => {
    if (event && event.persisted) {
      resumeHost();
    }
  });

  startRun();
  startLoop();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
