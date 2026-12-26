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
} from "../../arcade-session.js";
import { applyArcadeTokenEvent, getArcadeCabinet, parseArcadeScoreStore, serializeArcadeScoreStore } from "../../arcade-cabinets.js";

const ARCADE_STORE_KEY = "mulyon.arcade.store.v1";

const ARCADE_DIRECTION_KEYS = Object.freeze({
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right"
});

// Grid Viper head-eye placement, matching the standalone host for parity.
const ARCADE_DIRECTION_VECTORS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 })
});

export function createArcadePanelController({
  dom,
  state,
  moduleRegistry,
  getModuleContext,
  getBrowserStorage,
  actions
}) {
  const {
    arcadePanel,
    arcadeCanvas,
    arcadeClose,
    arcadeStatus,
    arcadeScore,
    arcadeBalance,
    arcadeLeaderboard,
    arcadePause,
    arcadeRestart,
    newspaperPanel,
    storefrontPanel
  } = dom;
  const arcadeContext = arcadeCanvas.getContext("2d");

  let arcadeSession = null;
  let arcadeDirty = false;
  let arcadeReturnFocus = null;
  let arcadePrevSnake = null;
  let arcadePrevTick = -1;

  function arcadeReducedMotion() {
    try {
      return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }

  function resetArcadeRenderState() {
    arcadePrevSnake = null;
    arcadePrevTick = -1;
  }

  function syncArcadeRenderSnapshot(session) {
    const game = session?.game;
    arcadePrevSnake = game ? game.snake.map((segment) => ({ x: segment.x, y: segment.y })) : null;
    arcadePrevTick = game ? game.tick : -1;
  }

  function snapshotArcadeBeforeStep() {
    const game = arcadeSession?.game;
    if (!game) return null;
    return { snake: game.snake.map((segment) => ({ x: segment.x, y: segment.y })), tick: game.tick };
  }

  function captureArcadeStepTransition(before, result) {
    if (!before || !result?.ok || result.steps <= 0) return;
    if (result.steps !== 1) {
      syncArcadeRenderSnapshot(result.session);
      return;
    }
    const game = result.session?.game;
    if (!game || game.tick === before.tick) {
      syncArcadeRenderSnapshot(result.session);
      return;
    }
    arcadePrevSnake = before.snake;
    arcadePrevTick = before.tick;
  }

  function arcadeInterpolationAlpha() {
    if (arcadeReducedMotion()) return 1;
    const game = arcadeSession?.game;
    if (!arcadeSession || arcadeSession.status !== "playing" || !game || game.status !== "running") return 1;
    if (!arcadePrevSnake || arcadePrevTick !== game.tick - 1) return 1;
    const alpha = arcadeSession.tickAccumulatorMs / ARCADE_TICK_MS;
    if (!Number.isFinite(alpha)) return 1;
    return Math.max(0, Math.min(1, alpha));
  }

  function arcadeInterpolatedSnake(game, alpha) {
    const current = game.snake;
    const prev = arcadePrevSnake;
    if (!prev || alpha >= 1 || alpha <= 0) return current.map((segment) => ({ x: segment.x, y: segment.y }));
    const sameLength = prev.length === current.length;
    const grewByOne = prev.length + 1 === current.length;
    if (!sameLength && !grewByOne) return current.map((segment) => ({ x: segment.x, y: segment.y }));
    return current.map((segment, index) => {
      const prevSeg = prev[index] ?? prev[prev.length - 1] ?? segment;
      if (Math.abs(segment.x - prevSeg.x) > 1 || Math.abs(segment.y - prevSeg.y) > 1) {
        return { x: segment.x, y: segment.y };
      }
      return {
        x: prevSeg.x + (segment.x - prevSeg.x) * alpha,
        y: prevSeg.y + (segment.y - prevSeg.y) * alpha
      };
    });
  }

  function ensureArcadeTokens(session) {
    if (!session || session.store.tokenBalance >= 1) return session;
    const granted = applyArcadeTokenEvent(session.store, {
      kind: "earn",
      amount: 20,
      reason: "starter-grant",
      atMs: Date.now()
    });
    return granted.ok ? { ...session, store: granted.store } : session;
  }

  function loadArcadeStore() {
    try {
      return parseArcadeScoreStore(getBrowserStorage()?.getItem(ARCADE_STORE_KEY) ?? "");
    } catch {
      return parseArcadeScoreStore("");
    }
  }

  function saveArcadeStore(store) {
    const storage = getBrowserStorage();
    if (!storage) return;
    try {
      storage.setItem(ARCADE_STORE_KEY, serializeArcadeScoreStore(store));
    } catch {
      // Quota or blocked storage must never stop the cabinet from playing.
    }
  }

  function getNearbyArcadeCabinet() {
    if (!state.world?.activeHome?.interior) return null;
    for (const furnishing of state.world.activeHome.interior.furnishings || []) {
      if (furnishing.type !== "arcade-cabinet") continue;
      const distance = Math.hypot(
        state.camera.position[0] - furnishing.position[0],
        state.camera.position[2] - furnishing.position[2]
      );
      if (distance > 2.2) continue;
      const cabinet = getArcadeCabinet(getWorldArcadeRegistry(), furnishing.cabinetId || "grid-viper");
      if (cabinet) return cabinet;
    }
    return null;
  }

  function drawArcadeCanvas() {
    const width = arcadeCanvas.width;
    const height = arcadeCanvas.height;
    const ctx = arcadeContext;

    // Warm cabinet face: sunlit terracotta with a deep jade playfield.
    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, "#f2c78a");
    bg.addColorStop(0.55, "#d8a46a");
    bg.addColorStop(1, "#8a5a3a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.font = "700 16px 'DM Mono', Consolas, monospace";
    ctx.textAlign = "center";
    const game = arcadeSession?.game;
    if (!game) {
      ctx.fillStyle = "#5a3a1e";
      ctx.fillText("INSERT TOKEN", width / 2, height / 2);
      return;
    }

    const cell = Math.max(6, Math.floor(Math.min((width - 48) / game.grid.width, (height - 96) / game.grid.height)));
    const boardW = cell * game.grid.width;
    const boardH = cell * game.grid.height;
    const originX = Math.floor((width - boardW) / 2);
    const originY = 52;

    // Raised wooden bezel with a drop shadow and a lit top edge.
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(originX + 5, originY + 7, boardW, boardH);
    ctx.fillStyle = "#6a3f2a";
    ctx.fillRect(originX - 4, originY + boardH, boardW + 8, 9);
    ctx.fillStyle = "#8a5638";
    ctx.fillRect(originX - 4, originY - 4, boardW + 8, boardH + 8);

    const field = ctx.createLinearGradient(originX, originY, originX, originY + boardH);
    field.addColorStop(0, "#2f7a63");
    field.addColorStop(1, "#1f5a48");
    ctx.fillStyle = field;
    ctx.fillRect(originX, originY, boardW, boardH);

    // Tiled depth: alternating tile wash plus a one-pixel top highlight.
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

    // Amber fruit with a radial highlight, shadow, stem, and leaf.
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

    // Beveled snake segments: side face, gradient top, rim light, head eyes.
    // Interpolated visually between fixed-timestep ticks (snaps on reduced motion).
    const alpha = arcadeInterpolationAlpha();
    const renderSnake = arcadeInterpolatedSnake(game, alpha);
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
      const tx = sx + inset;
      const ty = sy + inset;
      const th = h - sideH;
      const rr = Math.min(radius, th / 2, w / 2);
      ctx.fillStyle = top;
      if (typeof ctx.beginPath === "function" && typeof ctx.arcTo === "function") {
        ctx.beginPath();
        ctx.moveTo(tx + rr, ty);
        ctx.arcTo(tx + w, ty, tx + w, ty + th, rr);
        ctx.arcTo(tx + w, ty + th, tx, ty + th, rr);
        ctx.arcTo(tx, ty + th, tx, ty, rr);
        ctx.arcTo(tx, ty, tx + w, ty, rr);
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
        const vec = ARCADE_DIRECTION_VECTORS[game.direction] || ARCADE_DIRECTION_VECTORS.right;
        const ex = sx + cell / 2 + vec.x * cell * 0.16;
        const ey = sy + cell / 2 + vec.y * cell * 0.16;
        const sideX = -vec.y;
        const sideY = vec.x;
        const r = Math.max(1.6, cell * 0.09);
        ctx.fillStyle = "#1a3a2f";
        ctx.beginPath(); ctx.arc(ex + sideX * cell * 0.14, ey + sideY * cell * 0.14, r, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ex - sideX * cell * 0.14, ey - sideY * cell * 0.14, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff7cf";
        ctx.beginPath(); ctx.arc(ex + sideX * cell * 0.14 - r * 0.25, ey + sideY * cell * 0.14 - r * 0.25, r * 0.35, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(ex - sideX * cell * 0.14 - r * 0.25, ey - sideY * cell * 0.14 - r * 0.25, r * 0.35, 0, Math.PI * 2); ctx.fill();
      }
    });

    // HUD on the cabinet face.
    ctx.textAlign = "left";
    ctx.fillStyle = "#4a2c12";
    ctx.fillText(`SCORE ${game.score}`, 16, 26);
    ctx.textAlign = "right";
    ctx.fillStyle = "#6a3f2a";
    ctx.fillText(game.status.toUpperCase(), width - 16, 26);

    if (game.status !== "running") {
      const bandY = originY + Math.floor(boardH / 2) - 26;
      ctx.fillStyle = "rgba(42, 24, 12, 0.72)";
      ctx.fillRect(originX, bandY, boardW, 52);
      ctx.fillStyle = "rgba(255, 243, 210, 0.12)";
      ctx.fillRect(originX, bandY, boardW, 2);
      ctx.strokeStyle = "#f3d39a";
      ctx.lineWidth = 2;
      ctx.strokeRect(originX + 1, bandY + 1, boardW - 2, 50);
      ctx.textAlign = "center";
      ctx.fillStyle = "#fff3cf";
      ctx.fillText(
        game.status === "paused" ? "PAUSED" : game.status === "won" ? "BOARD CLEARED" : "GAME OVER",
        width / 2,
        bandY + 32
      );
    }
  }

  function renderArcadePanel() {
    if (!arcadeSession) return;
    arcadeStatus.textContent = arcadeSession.message;
    arcadeBalance.textContent = `${arcadeSession.store.tokenBalance} token(s)`;
    arcadeScore.textContent = arcadeSession.game ? `SCORE ${arcadeSession.game.score}` : "";
    arcadePause.textContent = arcadeSession.status === "paused" ? "Resume" : "Pause";
    const board = getArcadeSessionLeaderboard(arcadeSession);
    arcadeLeaderboard.textContent = board.length
      ? `TOP SCORES · ${board.map((entry, index) => `${index + 1}. ${entry.initials} ${entry.score}`).join(" · ")}`
      : "TOP SCORES · none yet";
    drawArcadeCanvas();
  }

  function openArcadeCabinet(cabinetId) {
    if (state.world?.inspect?.active) actions.endPropInspect();
    if (actions.isMenuOpen()) actions.closeMenu({ restoreFocus: false, relock: false });
    if (actions.isCompanionOpen()) actions.closeCompanion(false);
    if (!newspaperPanel.hidden) actions.closeNewspaper(false);
    if (!storefrontPanel.hidden) actions.closeStorefrontCard(false);
    resetArcadeRenderState();
    const base = createArcadeSession({
      cabinetId,
      registry: getWorldArcadeRegistry(),
      store: loadArcadeStore()
    });
    const prepared = ensureArcadeTokens(base);
    let started = startArcadeSession(prepared, { atMs: Date.now() });
    if (!started.ok && started.code === "insufficient-tokens") {
      started = startArcadeSession(ensureArcadeTokens(prepared), { atMs: Date.now() });
    }
    if (started.ok) {
      arcadeSession = started.session;
      saveArcadeStore(arcadeSession.store);
    } else {
      arcadeSession = { ...prepared, message: started.error };
    }
    syncArcadeRenderSnapshot(arcadeSession);
    arcadePanel.hidden = false;
    moduleRegistry.notifyOverlayOpen("arcade", getModuleContext());
    state.keys.clear();
    state.dragging = false;
    // Claim the overlay and capture focus BEFORE releasing pointer lock: the
    // async pointerlockchange handler must see the open arcade dialog and keep
    // the street session (intro hidden) instead of pausing back to the titles.
    arcadeReturnFocus = document.activeElement;
    document.exitPointerLock?.();
    arcadeDirty = true;
    renderArcadePanel();
    arcadeCanvas.focus();
  }

  function closeArcadePanel() {
    if (arcadePanel.hidden) return;
    if (arcadeSession) {
      const exited = exitArcadeSession(arcadeSession);
      if (exited.ok) {
        arcadeSession = exited.session;
        saveArcadeStore(arcadeSession.store);
      }
    }
    arcadePanel.hidden = true;
    moduleRegistry.notifyOverlayClose("arcade", getModuleContext());
    const returnTarget = arcadeReturnFocus instanceof HTMLElement && arcadeReturnFocus.isConnected && arcadeReturnFocus !== document.body
      ? arcadeReturnFocus
      : null;
    arcadeReturnFocus = null;
    returnTarget?.focus();
  }

  function toggleArcadePause() {
    if (!arcadeSession) return;
    const result = arcadeSession.status === "paused"
      ? resumeArcadeSession(arcadeSession)
      : pauseArcadeSession(arcadeSession);
    if (!result.ok) return;
    arcadeSession = result.session;
    arcadeDirty = true;
    renderArcadePanel();
  }

  function restartArcade() {
    if (!arcadeSession) return;
    const replenished = ensureArcadeTokens(arcadeSession);
    let result = restartArcadeSession(replenished, { atMs: Date.now() });
    if (!result.ok && result.code === "insufficient-tokens") {
      result = restartArcadeSession(ensureArcadeTokens(replenished), { atMs: Date.now() });
    }
    if (!result.ok) {
      arcadeSession = result.session ?? { ...replenished, status: "idle", game: null, message: result.error };
      resetArcadeRenderState();
      syncArcadeRenderSnapshot(arcadeSession);
      arcadeDirty = true;
      renderArcadePanel();
      return;
    }
    arcadeSession = result.session;
    resetArcadeRenderState();
    syncArcadeRenderSnapshot(arcadeSession);
    saveArcadeStore(arcadeSession.store);
    arcadeDirty = true;
    renderArcadePanel();
    arcadeCanvas.focus();
  }

  function queueArcadeFromInput(direction) {
    if (!arcadeSession) return;
    const result = queueArcadeDirection(arcadeSession, direction);
    if (!result.ok) return;
    arcadeSession = result.session;
    arcadeDirty = true;
  }

  function handleArcadeKey(event) {
    if (event.code === "Escape") {
      event.preventDefault();
      closeArcadePanel();
      return;
    }
    if (event.code === "KeyP" || event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) toggleArcadePause();
      return;
    }
    if (event.code === "KeyR") {
      event.preventDefault();
      if (!event.repeat) restartArcade();
      return;
    }
    const direction = ARCADE_DIRECTION_KEYS[event.code];
    if (direction) {
      event.preventDefault();
      queueArcadeFromInput(direction);
    }
  }

  function updateArcade(delta) {
    if (arcadePanel.hidden || !arcadeSession) return;
    if (arcadeSession.status === "playing") {
      const before = snapshotArcadeBeforeStep();
      const result = stepArcadeSession(arcadeSession, delta * 1000);
      if (result.ok) {
        captureArcadeStepTransition(before, result);
        arcadeSession = result.session;
        if (result.code === "finished") saveArcadeStore(arcadeSession.store);
        arcadeDirty = true;
      }
    }
    if (arcadeDirty) {
      renderArcadePanel();
      arcadeDirty = false;
    }
  }

  function bindEvents() {
    arcadeClose.addEventListener("click", () => closeArcadePanel());
    arcadePause.addEventListener("click", () => toggleArcadePause());
    arcadeRestart.addEventListener("click", () => restartArcade());
    for (const button of document.querySelectorAll("[data-arcade-direction]")) {
      button.addEventListener("click", () => queueArcadeFromInput(button.dataset.arcadeDirection));
    }
  }

  return {
    getNearbyArcadeCabinet,
    openArcadeCabinet,
    closeArcadePanel,
    handleArcadeKey,
    updateArcade,
    bindEvents
  };
}
