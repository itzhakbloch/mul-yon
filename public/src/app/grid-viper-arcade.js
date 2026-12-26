// Playable 1984 Canvas-2D vector arcade: Grid Viper (Marina Diner cabinet).
// Pure Node-testable state machine + zero-innerHTML DOM overlay controller.
// Zero external URLs, zero CDNs, zero innerHTML, zero Hebrew, zero trademarks.

export const GRID_VIPER_STORAGE_KEY = "mulyon.grid-viper.highscore.v1";

export const GRID_VIPER_CONFIG = Object.freeze({
  cols: 20,
  rows: 16,
  stepSeconds: 0.135,
  minStepSeconds: 0.068,
  speedupPerFood: 0.0035,
  pointsPerFood: 10
});

const DIR_VECTORS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 })
});

const OPPOSITE_DIR = Object.freeze({
  up: "down",
  down: "up",
  left: "right",
  right: "left"
});

function nextSeededInt(seed, max) {
  const s = (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
  return { seed: s, value: max > 0 ? s % max : 0 };
}

export function loadGridViperHighScore(storage = null) {
  try {
    const store = storage ?? (typeof globalThis !== "undefined" ? globalThis.localStorage : null);
    if (!store || typeof store.getItem !== "function") return 0;
    const raw = store.getItem(GRID_VIPER_STORAGE_KEY);
    const parsed = Number.parseInt(String(raw ?? "0"), 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(999999, parsed) : 0;
  } catch {
    return 0;
  }
}

export function saveGridViperHighScore(score, storage = null) {
  const safe = Number.isFinite(score) && score > 0 ? Math.min(999999, Math.floor(score)) : 0;
  try {
    const store = storage ?? (typeof globalThis !== "undefined" ? globalThis.localStorage : null);
    if (!store || typeof store.setItem !== "function") return safe;
    const prev = loadGridViperHighScore(store);
    const best = Math.max(prev, safe);
    store.setItem(GRID_VIPER_STORAGE_KEY, String(best));
    return best;
  } catch {
    return safe;
  }
}

function spawnFood(snake, cols, rows, seed) {
  const occupied = new Set(snake.map(seg => `${seg.x},${seg.y}`));
  const total = cols * rows;
  if (occupied.size >= total) return { food: null, seed };
  let curSeed = seed >>> 0;
  for (let tries = 0; tries < 64; tries += 1) {
    const rx = nextSeededInt(curSeed, cols);
    curSeed = rx.seed;
    const ry = nextSeededInt(curSeed, rows);
    curSeed = ry.seed;
    if (!occupied.has(`${rx.value},${ry.value}`)) {
      return { food: { x: rx.value, y: ry.value }, seed: curSeed };
    }
  }
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      if (!occupied.has(`${x},${y}`)) return { food: { x, y }, seed: curSeed };
    }
  }
  return { food: null, seed: curSeed };
}

export function createGridViperState({
  cols = GRID_VIPER_CONFIG.cols,
  rows = GRID_VIPER_CONFIG.rows,
  seed = 1984,
  highScore = 0
} = {}) {
  const midX = Math.floor(cols / 2);
  const midY = Math.floor(rows / 2);
  const snake = [
    { x: midX, y: midY },
    { x: midX - 1, y: midY },
    { x: midX - 2, y: midY }
  ];
  const spawned = spawnFood(snake, cols, rows, seed);
  return {
    cols,
    rows,
    snake,
    dir: "right",
    queuedDir: "right",
    food: spawned.food,
    seed: spawned.seed,
    score: 0,
    highScore: Number.isFinite(highScore) && highScore > 0 ? Math.floor(highScore) : 0,
    stepSeconds: GRID_VIPER_CONFIG.stepSeconds,
    accum: 0,
    status: "playing" // "playing" | "gameover" | "won"
  };
}

export function setGridViperDirection(state, dir) {
  if (!state || !DIR_VECTORS[dir]) return false;
  if (state.status !== "playing") return false;
  if (OPPOSITE_DIR[state.dir] === dir) return false;
  state.queuedDir = dir;
  return true;
}

export function stepGridViper(state, dtSeconds = GRID_VIPER_CONFIG.stepSeconds) {
  if (!state || state.status !== "playing") return { moved: false, ate: false, crashed: false, won: false };
  const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? Math.min(dtSeconds, 0.25) : 0;
  state.accum += dt;
  if (state.accum < state.stepSeconds) return { moved: false, ate: false, crashed: false, won: false };
  state.accum -= state.stepSeconds;

  if (DIR_VECTORS[state.queuedDir] && OPPOSITE_DIR[state.dir] !== state.queuedDir) {
    state.dir = state.queuedDir;
  }
  const vec = DIR_VECTORS[state.dir];
  const head = state.snake[0];
  const nextX = head.x + vec.x;
  const nextY = head.y + vec.y;

  if (nextX < 0 || nextX >= state.cols || nextY < 0 || nextY >= state.rows) {
    state.status = "gameover";
    if (state.score > state.highScore) state.highScore = state.score;
    return { moved: false, ate: false, crashed: true, won: false };
  }

  const willEat = Boolean(state.food && state.food.x === nextX && state.food.y === nextY);
  const checkLen = willEat ? state.snake.length : state.snake.length - 1;
  for (let i = 0; i < checkLen; i += 1) {
    if (state.snake[i].x === nextX && state.snake[i].y === nextY) {
      state.status = "gameover";
      if (state.score > state.highScore) state.highScore = state.score;
      return { moved: false, ate: false, crashed: true, won: false };
    }
  }

  state.snake.unshift({ x: nextX, y: nextY });
  if (willEat) {
    state.score += GRID_VIPER_CONFIG.pointsPerFood;
    if (state.score > state.highScore) state.highScore = state.score;
    state.stepSeconds = Math.max(
      GRID_VIPER_CONFIG.minStepSeconds,
      state.stepSeconds - GRID_VIPER_CONFIG.speedupPerFood
    );
    const spawned = spawnFood(state.snake, state.cols, state.rows, state.seed);
    state.food = spawned.food;
    state.seed = spawned.seed;
    if (!state.food) {
      state.status = "won";
      return { moved: true, ate: true, crashed: false, won: true };
    }
    return { moved: true, ate: true, crashed: false, won: false };
  }

  state.snake.pop();
  return { moved: true, ate: false, crashed: false, won: false };
}

function makeEl(doc, tag, styles = {}, text = "") {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(styles)) el.style[k] = v;
  if (text) el.textContent = text;
  return el;
}

export function createGridViperOverlay({
  doc = typeof document !== "undefined" ? document : null,
  shell = null,
  getAudio = () => null,
  getStorage = () => null,
  onOpen = () => {},
  onClose = () => {}
} = {}) {
  let open = false;
  let rafId = 0;
  let lastTs = 0;
  let gameState = createGridViperState({ highScore: loadGridViperHighScore(getStorage()) });
  let prevFocus = null;
  let disposed = false;

  if (!doc || !doc.body) {
    return {
      isOpen: () => open,
      open: () => { open = true; onOpen(); return true; },
      close: () => { const was = open; open = false; if (was) onClose(); return was; },
      handleKey: () => false,
      getState: () => gameState,
      dispose: () => { open = false; disposed = true; }
    };
  }

  const backdrop = makeEl(doc, "div", {
    position: "fixed",
    inset: "0",
    display: "none",
    alignItems: "center",
    justifyContent: "center",
    background: "rgba(9, 10, 14, 0.84)",
    zIndex: "900",
    fontFamily: "ui-monospace, Consolas, monospace"
  });
  backdrop.id = "grid-viper-overlay";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "Grid Viper 1984 Arcade Cabinet");
  backdrop.hidden = true;

  const cabinet = makeEl(doc, "div", {
    width: "min(92vw, 520px)",
    background: "#13161c",
    border: "2px solid #d4943a",
    borderRadius: "10px",
    padding: "16px",
    boxShadow: "0 18px 48px rgba(0,0,0,0.65)",
    color: "#f2e5cb"
  });

  const header = makeEl(doc, "div", {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "10px"
  });
  const title = makeEl(doc, "div", {
    fontSize: "18px",
    fontWeight: "700",
    letterSpacing: "0.08em",
    color: "#f6be58"
  }, "GRID VIPER · 1984");
  const closeBtn = makeEl(doc, "button", {
    background: "#2a2016",
    color: "#f2e5cb",
    border: "1px solid #d4943a",
    borderRadius: "6px",
    padding: "4px 10px",
    cursor: "pointer",
    fontFamily: "inherit",
    fontSize: "12px"
  }, "ESC EXIT");
  closeBtn.type = "button";
  header.appendChild(title);
  header.appendChild(closeBtn);

  const hud = makeEl(doc, "div", {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "13px",
    marginBottom: "8px",
    color: "#9ef0a8"
  });
  const scoreEl = makeEl(doc, "span", {}, "SCORE 0");
  const highEl = makeEl(doc, "span", {}, `BEST ${gameState.highScore}`);
  const statusEl = makeEl(doc, "span", { color: "#f6be58" }, "PLAYING");
  hud.appendChild(scoreEl);
  hud.appendChild(statusEl);
  hud.appendChild(highEl);

  const canvas = doc.createElement("canvas");
  canvas.width = 480;
  canvas.height = 384;
  canvas.style.width = "100%";
  canvas.style.height = "auto";
  canvas.style.display = "block";
  canvas.style.background = "#09100c";
  canvas.style.border = "1px solid #2e6d3e";
  canvas.style.borderRadius = "4px";
  const ctx = canvas.getContext("2d");

  const hint = makeEl(doc, "div", {
    marginTop: "10px",
    fontSize: "12px",
    color: "#b7ab94",
    textAlign: "center"
  }, "WASD / Arrows: Steer  ·  Space / Enter: Restart  ·  Esc: Exit");

  cabinet.appendChild(header);
  cabinet.appendChild(hud);
  cabinet.appendChild(canvas);
  cabinet.appendChild(hint);
  backdrop.appendChild(cabinet);
  (shell || doc.body).appendChild(backdrop);

  function drawFrame() {
    if (!ctx) return;
    const cw = canvas.width / gameState.cols;
    const ch = canvas.height / gameState.rows;
    ctx.fillStyle = "#08110c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle 1984 vector grid
    ctx.strokeStyle = "rgba(74, 210, 118, 0.14)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= gameState.cols; x += 1) {
      ctx.beginPath();
      ctx.moveTo(x * cw, 0);
      ctx.lineTo(x * cw, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= gameState.rows; y += 1) {
      ctx.beginPath();
      ctx.moveTo(0, y * ch);
      ctx.lineTo(canvas.width, y * ch);
      ctx.stroke();
    }

    // Glowing food diamond
    if (gameState.food) {
      const fx = (gameState.food.x + 0.5) * cw;
      const fy = (gameState.food.y + 0.5) * ch;
      ctx.fillStyle = "#ff6842";
      ctx.beginPath();
      ctx.moveTo(fx, fy - ch * 0.34);
      ctx.lineTo(fx + cw * 0.34, fy);
      ctx.lineTo(fx, fy + ch * 0.34);
      ctx.lineTo(fx - cw * 0.34, fy);
      ctx.closePath();
      ctx.fill();
    }

    // Phosphor viper segments
    for (let i = gameState.snake.length - 1; i >= 0; i -= 1) {
      const seg = gameState.snake[i];
      ctx.fillStyle = i === 0 ? "#b8ff9e" : "#44d86e";
      ctx.fillRect(seg.x * cw + 2, seg.y * ch + 2, cw - 4, ch - 4);
    }

    if (gameState.status !== "playing") {
      ctx.fillStyle = "rgba(8, 12, 10, 0.72)";
      ctx.fillRect(0, canvas.height * 0.34, canvas.width, canvas.height * 0.32);
      ctx.fillStyle = gameState.status === "won" ? "#b8ff9e" : "#ff8955";
      ctx.font = "bold 28px ui-monospace, Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(gameState.status === "won" ? "HIGH SCORE CLEAR" : "GAME OVER", canvas.width * 0.5, canvas.height * 0.48);
      ctx.fillStyle = "#f2e5cb";
      ctx.font = "14px ui-monospace, Consolas, monospace";
      ctx.fillText("PRESS ENTER OR SPACE TO PLAY AGAIN", canvas.width * 0.5, canvas.height * 0.57);
    }

    scoreEl.textContent = `SCORE ${gameState.score}`;
    highEl.textContent = `BEST ${gameState.highScore}`;
    statusEl.textContent = gameState.status === "playing" ? "PLAYING" : gameState.status === "won" ? "CLEAR!" : "OVER";
  }

  function loop(ts) {
    if (!open || disposed) return;
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    const res = stepGridViper(gameState, dt);
    if (res.ate) {
      saveGridViperHighScore(gameState.highScore, getStorage());
      getAudio()?.playArcadeBeep?.("eat");
    }
    if (res.crashed) {
      saveGridViperHighScore(gameState.highScore, getStorage());
      getAudio()?.playArcadeBeep?.("crash");
    }
    if (res.won) {
      saveGridViperHighScore(gameState.highScore, getStorage());
      getAudio()?.playArcadeBeep?.("start");
    }
    drawFrame();
    rafId = requestAnimationFrame(loop);
  }

  function restart() {
    const best = Math.max(gameState.highScore, loadGridViperHighScore(getStorage()));
    gameState = createGridViperState({ seed: Math.floor(Date.now() & 0xffff) || 1984, highScore: best });
    lastTs = 0;
    getAudio()?.unlock?.();
    getAudio()?.playArcadeBeep?.("start");
    drawFrame();
  }

  function closeOverlay() {
    if (!open) return false;
    open = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    saveGridViperHighScore(gameState.highScore, getStorage());
    backdrop.hidden = true;
    backdrop.style.display = "none";
    if (prevFocus && typeof prevFocus.focus === "function") {
      try { prevFocus.focus(); } catch {}
    }
    prevFocus = null;
    onClose();
    return true;
  }

  function openOverlay() {
    if (disposed || open) return false;
    prevFocus = doc.activeElement || null;
    open = true;
    backdrop.hidden = false;
    backdrop.style.display = "flex";
    restart();
    closeBtn.focus?.();
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(loop);
    }
    onOpen();
    return true;
  }

  function handleKey(event) {
    if (!open || !event) return false;
    const code = event.code;
    if (code === "Escape") {
      event.preventDefault?.();
      closeOverlay();
      return true;
    }
    if (code === "ArrowUp" || code === "KeyW") { event.preventDefault?.(); setGridViperDirection(gameState, "up"); return true; }
    if (code === "ArrowDown" || code === "KeyS") { event.preventDefault?.(); setGridViperDirection(gameState, "down"); return true; }
    if (code === "ArrowLeft" || code === "KeyA") { event.preventDefault?.(); setGridViperDirection(gameState, "left"); return true; }
    if (code === "ArrowRight" || code === "KeyD") { event.preventDefault?.(); setGridViperDirection(gameState, "right"); return true; }
    if ((code === "Enter" || code === "Space") && gameState.status !== "playing") {
      event.preventDefault?.();
      restart();
      return true;
    }
    return true;
  }

  const onBlur = () => { if (open) closeOverlay(); };
  closeBtn.addEventListener("click", closeOverlay);
  backdrop.addEventListener("click", e => { if (e.target === backdrop) closeOverlay(); });
  if (typeof window !== "undefined") window.addEventListener("blur", onBlur);

  function dispose() {
    if (disposed) return false;
    disposed = true;
    closeOverlay();
    closeBtn.removeEventListener("click", closeOverlay);
    if (typeof window !== "undefined") window.removeEventListener("blur", onBlur);
    backdrop.remove();
    return true;
  }

  return {
    isOpen: () => open,
    open: openOverlay,
    close: closeOverlay,
    restart,
    handleKey,
    getState: () => gameState,
    dispose
  };
}
