/**
 * Court Rally — original deterministic paddle-and-ball harmonic bounce arena.
 * Pure ES module: no DOM, no WebGL, no Math.random(), no Date.now(), no performance.now().
 * All randomness flows through an injected/owned mulberry32 PRNG state (uint32).
 *
 * Original theme: a glowing energy puck rallies between a player deflector and reactive
 * shield bumpers, clearing resonant prism nodes in a geometric arena. NOT legacy paddle-or-brick clones.
 */

export const RALLY_VERSION = 1;
export const RALLY_STATUS = Object.freeze(["ready", "running", "paused", "won", "lost"]);
export const RALLY_MODES = Object.freeze(["ready", "playing", "paused", "gameover", "won"]);

export const ARENA_W = 480;
export const ARENA_H = 640;
export const PADDLE_W = 88;
export const PADDLE_H = 14;
export const PADDLE_Y = ARENA_H - 48;
export const PADDLE_SPEED = 420; // units per second
export const PUCK_R = 8;
export const PUCK_SPEED_BASE = 260;
export const PUCK_SPEED_MAX = 520;
export const PUCK_SPEED_STEP = 6; // per prism hit
export const MAX_LIVES = 5;
export const DEFAULT_LIVES = 3;
export const MAX_SCORE = 999999;
export const MAX_TICK = 1000000;
export const COMBO_WINDOW_TICKS = 180; // ticks (at 60hz logic) ~ 3s
export const COMBO_MAX = 8;
export const STAGE_MAX = 99;

const UINT32_MAX = 0xffffffff;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toUint32(value) {
  if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX) return null;
  return value >>> 0;
}

// mulberry32: small deterministic PRNG whose whole state is one uint32.
export function nextRandom(rngState) {
  let t = (rngState + 0x6d2b79f5) >>> 0;
  let m = Math.imul(t ^ (t >>> 15), t | 1);
  m ^= m + Math.imul(m ^ (m >>> 7), m | 61);
  const value = ((m ^ (m >>> 14)) >>> 0) / 4294967296;
  return { value, rngState: t };
}

function rngInt(rngState, min, max) {
  const r = nextRandom(rngState);
  const span = max - min + 1;
  return { value: min + Math.floor(r.value * span), rngState: r.rngState };
}

function clone(value) {
  return structuredClone(value);
}

function normalizeSeed(seed) {
  if (seed === undefined) return 1;
  return toUint32(seed);
}

function makePrism(x, y, w, h, hp, kind) {
  return { x, y, w, h, hp, maxHp: hp, kind, active: true };
}

// Deterministic layout generator. Layout depends only on stage + seed.
export function buildPrismLayout(stage, seed) {
  const s = toUint32(seed);
  if (s === null) throw new Error("buildPrismLayout: seed must be uint32");
  if (!Number.isInteger(stage) || stage < 1 || stage > STAGE_MAX) {
    throw new Error("buildPrismLayout: stage must be integer 1..99");
  }
  let rng = (s ^ Math.imul(stage, 2654435761)) >>> 0;
  const prisms = [];
  const cols = 8;
  const rows = 4 + ((stage - 1) % 3); // 4..6 rows
  const padX = 28;
  const padY = 70;
  const gapX = 6;
  const gapY = 6;
  const totalW = ARENA_W - padX * 2;
  const cellW = Math.floor((totalW - gapX * (cols - 1)) / cols);
  const cellH = 22;
  const kinds = ["amber", "teal", "slate", "gold"];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      // Deterministic gap pattern: skip some cells based on rng but always leave enough.
      const roll = nextRandom(rng);
      rng = roll.rngState;
      const skipChance = 0.08 + ((stage - 1) % 4) * 0.02;
      if (roll.value < skipChance) continue;
      // Symmetry for pleasing layout: mirror horizontally for even rows by decision.
      const x = padX + col * (cellW + gapX);
      const y = padY + row * (cellH + gapY);
      const hp = row === 0 && stage >= 2 ? 2 : 1;
      const kind = kinds[(row + col + (stage - 1)) % kinds.length];
      prisms.push(makePrism(x, y, cellW, cellH, hp, kind));
    }
  }
  // Guarantee minimum prism count so stage is playable.
  if (prisms.length < 8) {
    for (let i = 0; i < 8; i += 1) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = padX + col * (cellW + gapX);
      const y = padY + row * (cellH + gapY);
      if (!prisms.some((p) => p.x === x && p.y === y)) {
        prisms.push(makePrism(x, y, cellW, cellH, 1, kinds[i % kinds.length]));
      }
    }
  }
  // Place two reactive shield bumpers (static circular-ish deflectors represented as rects).
  const bumpers = [
    { x: ARENA_W * 0.25 - 26, y: 300, w: 52, h: 12, kind: "bumper" },
    { x: ARENA_W * 0.75 - 26, y: 300, w: 52, h: 12, kind: "bumper" }
  ];
  if (stage >= 3) {
    bumpers.push({ x: ARENA_W * 0.5 - 26, y: 240, w: 52, h: 12, kind: "bumper" });
  }
  return { prisms, bumpers };
}

function serveDirection(seed, stage, serveIndex) {
  let rng = (toUint32(seed) ^ Math.imul(stage + serveIndex * 97, 2246822519)) >>> 0;
  const r = nextRandom(rng);
  rng = r.rngState;
  // Angle from straight up: -0.6 .. 0.6 radians mapped to vx ratio
  const spread = (r.value * 2 - 1) * 0.55;
  const speed = PUCK_SPEED_BASE + Math.min((stage - 1) * 12, 120);
  const vx = speed * spread;
  const vy = -Math.sqrt(Math.max(speed * speed - vx * vx, 1));
  return { vx, vy, rngState: rng };
}

function createInitialState(options = {}) {
  const seed = normalizeSeed(options.seed);
  if (seed === null) throw new Error("createRallyGame: seed must be an unsigned 32-bit integer");
  const stage = options.stage === undefined ? 1 : options.stage;
  if (!Number.isInteger(stage) || stage < 1 || stage > STAGE_MAX) {
    throw new Error("createRallyGame: stage must be integer 1..99");
  }
  const lives = options.lives === undefined ? DEFAULT_LIVES : options.lives;
  if (!Number.isInteger(lives) || lives < 1 || lives > MAX_LIVES) {
    throw new Error("createRallyGame: lives must be integer 1..5");
  }
  const { prisms, bumpers } = buildPrismLayout(stage, seed);
  const serve = serveDirection(seed, stage, 0);
  return {
    version: RALLY_VERSION,
    status: "ready",
    seed: seed >>> 0,
    rngState: serve.rngState >>> 0,
    tick: 0,
    stage,
    score: 0,
    lives,
    maxLives: lives,
    combo: 0,
    comboTimer: 0,
    maxCombo: 0,
    arena: { w: ARENA_W, h: ARENA_H },
    paddle: {
      x: (ARENA_W - PADDLE_W) / 2,
      y: PADDLE_Y,
      w: PADDLE_W,
      h: PADDLE_H,
      speed: PADDLE_SPEED,
      dir: 0 // -1 left, 0 none, 1 right
    },
    puck: {
      x: ARENA_W / 2,
      y: PADDLE_Y - PUCK_R - 1,
      r: PUCK_R,
      vx: serve.vx,
      vy: serve.vy,
      speed: Math.sqrt(serve.vx * serve.vx + serve.vy * serve.vy),
      attached: true
    },
    prisms,
    bumpers,
    serveIndex: 0,
    events: []
  };
}

export function createRallyGame(options = {}) {
  if (!isPlainObject(options)) throw new Error("createRallyGame: options must be a plain object");
  const allowed = new Set(["seed", "stage", "lives"]);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) throw new Error(`createRallyGame: unknown option "${key}"`);
  }
  return createInitialState(options);
}

export function validateRallyState(state) {
  const errors = [];
  if (!isPlainObject(state)) return { ok: false, errors: ["state: expected plain object"] };
  if (state.version !== RALLY_VERSION) errors.push("version: unsupported");
  if (!RALLY_STATUS.includes(state.status)) errors.push("status: invalid");
  if (!Number.isInteger(state.seed) || state.seed < 0 || state.seed > UINT32_MAX) errors.push("seed: invalid");
  if (!Number.isInteger(state.tick) || state.tick < 0 || state.tick > MAX_TICK) errors.push("tick: invalid");
  if (!Number.isInteger(state.stage) || state.stage < 1 || state.stage > STAGE_MAX) errors.push("stage: invalid");
  if (!Number.isInteger(state.score) || state.score < 0 || state.score > MAX_SCORE) errors.push("score: invalid");
  if (!Number.isInteger(state.lives) || state.lives < 0 || state.lives > MAX_LIVES) errors.push("lives: invalid");
  if (!Number.isInteger(state.maxLives) || state.maxLives < 1 || state.maxLives > MAX_LIVES) errors.push("maxLives: invalid");
  if (!isPlainObject(state.paddle)) errors.push("paddle: missing");
  if (!isPlainObject(state.puck)) errors.push("puck: missing");
  if (!Array.isArray(state.prisms)) errors.push("prisms: missing");
  if (!Array.isArray(state.bumpers)) errors.push("bumpers: missing");
  if (isPlainObject(state.puck)) {
    const { x, y, r, vx, vy } = state.puck;
    for (const [n, v] of [["x", x], ["y", y], ["r", r], ["vx", vx], ["vy", vy]]) {
      if (!Number.isFinite(v)) errors.push(`puck.${n}: invalid`);
    }
  }
  if (isPlainObject(state.paddle)) {
    for (const [n, v] of [["x", state.paddle.x], ["y", state.paddle.y], ["w", state.paddle.w], ["h", state.paddle.h]]) {
      if (!Number.isFinite(v)) errors.push(`paddle.${n}: invalid`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function getRallySnapshot(state) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, error: v.errors[0], code: "invalid-state", snapshot: null };
  const activePrisms = state.prisms.filter((p) => p.active).length;
  return {
    ok: true,
    error: "",
    code: "ok",
    snapshot: {
      version: state.version,
      status: state.status,
      seed: state.seed,
      tick: state.tick,
      stage: state.stage,
      score: state.score,
      lives: state.lives,
      maxLives: state.maxLives,
      combo: state.combo,
      maxCombo: state.maxCombo,
      activePrisms,
      totalPrisms: state.prisms.length,
      puck: { x: state.puck.x, y: state.puck.y, r: state.puck.r, vx: state.puck.vx, vy: state.puck.vy, attached: state.puck.attached },
      paddle: { x: state.paddle.x, y: state.paddle.y, w: state.paddle.w, h: state.paddle.h, dir: state.paddle.dir },
      bumpers: state.bumpers.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, kind: b.kind })),
      prisms: state.prisms.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h, hp: p.hp, maxHp: p.maxHp, kind: p.kind, active: p.active })),
      arena: { w: state.arena.w, h: state.arena.h }
    }
  };
}

function cloneState(state) {
  return clone(state);
}

function withEvents(state, events) {
  state.events = events;
  return state;
}

export function startRallyGame(state) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "ready") return { ok: false, code: "invalid-transition", error: "start: only allowed from ready", state };
  const next = cloneState(state);
  next.status = "running";
  next.puck.attached = true;
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "start" }]) };
}

export function pauseRallyGame(state) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "pause: only allowed from running", state };
  const next = cloneState(state);
  next.status = "paused";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "pause" }]) };
}

export function resumeRallyGame(state) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "paused") return { ok: false, code: "invalid-transition", error: "resume: only allowed from paused", state };
  const next = cloneState(state);
  next.status = "running";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "resume" }]) };
}

export function setRallyPaddleDirection(state, dir) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (dir !== -1 && dir !== 0 && dir !== 1) {
    return { ok: false, code: "invalid-direction", error: "direction: expected -1, 0, or 1", state };
  }
  const next = cloneState(state);
  next.paddle.dir = dir;
  return { ok: true, code: "ok", error: "", state: withEvents(next, []) };
}

export function launchRallyPuck(state) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "launch: game not running", state };
  if (!state.puck.attached) return { ok: false, code: "not-attached", error: "launch: puck already in play", state };
  const next = cloneState(state);
  next.puck.attached = false;
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "launch" }]) };
}

export function restartRallyGame(state, options = {}) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (!isPlainObject(options)) return { ok: false, code: "invalid-options", error: "options: expected plain object", state };
  const allowed = new Set(["seed"]);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) return { ok: false, code: "invalid-options", error: `options.${key}: unknown field`, state };
  }
  const seed = options.seed === undefined ? state.seed : options.seed;
  const normalized = normalizeSeed(seed);
  if (normalized === null) return { ok: false, code: "invalid-options", error: "options.seed: expected unsigned 32-bit integer", state };
  const next = createInitialState({ seed: normalized, stage: 1, lives: state.maxLives });
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "restart" }]) };
}

function reflectRectCircle(puck, rect) {
  // AABB-vs-circle resolution. Returns { hit, nx, ny, px, py } or null.
  const nearestX = clamp(puck.x, rect.x, rect.x + rect.w);
  const nearestY = clamp(puck.y, rect.y, rect.y + rect.h);
  let dx = puck.x - nearestX;
  let dy = puck.y - nearestY;
  const distSq = dx * dx + dy * dy;
  const r = puck.r;
  if (distSq > r * r) return null;
  let dist = Math.sqrt(distSq);
  let nx;
  let ny;
  if (dist === 0) {
    // Puck center inside rect: push out along smallest axis.
    const left = puck.x - rect.x;
    const right = rect.x + rect.w - puck.x;
    const top = puck.y - rect.y;
    const bottom = rect.y + rect.h - puck.y;
    const minPen = Math.min(left, right, top, bottom);
    if (minPen === left) { nx = -1; ny = 0; dist = 0; }
    else if (minPen === right) { nx = 1; ny = 0; dist = 0; }
    else if (minPen === top) { nx = 0; ny = -1; dist = 0; }
    else { nx = 0; ny = 1; dist = 0; }
  } else {
    nx = dx / dist;
    ny = dy / dist;
  }
  const overlap = r - dist;
  return { hit: true, nx, ny, overlap, nearestX, nearestY };
}

function normalizeVelocity(vx, vy, speed) {
  const mag = Math.sqrt(vx * vx + vy * vy);
  if (mag === 0) return { vx: 0, vy: -speed };
  return { vx: (vx / mag) * speed, vy: (vy / mag) * speed };
}

function advanceOnePuck(state, dtSec, events) {
  const { puck, paddle, arena } = state;
  if (puck.attached) {
    // Keep puck attached to paddle center.
    puck.x = paddle.x + paddle.w / 2;
    puck.y = paddle.y - puck.r - 1;
    return;
  }

  puck.x += puck.vx * dtSec;
  puck.y += puck.vy * dtSec;

  // Wall collisions.
  if (puck.x - puck.r <= 0) {
    puck.x = puck.r;
    puck.vx = Math.abs(puck.vx);
    events.push({ type: "wall" });
  } else if (puck.x + puck.r >= arena.w) {
    puck.x = arena.w - puck.r;
    puck.vx = -Math.abs(puck.vx);
    events.push({ type: "wall" });
  }
  if (puck.y - puck.r <= 0) {
    puck.y = puck.r;
    puck.vy = Math.abs(puck.vy);
    events.push({ type: "wall" });
  }

  // Bottom out.
  if (puck.y - puck.r > arena.h) {
    events.push({ type: "miss" });
    return;
  }

  // Paddle collision (only when moving down).
  if (puck.vy > 0) {
    const hit = reflectRectCircle(puck, paddle);
    if (hit && hit.ny < -0.2) {
      puck.x += hit.nx * (hit.overlap + 0.5);
      puck.y += hit.ny * (hit.overlap + 0.5);
      // Bounce angle based on hit offset from paddle center.
      const center = paddle.x + paddle.w / 2;
      const offset = clamp((puck.x - center) / (paddle.w / 2), -1, 1);
      const maxBounce = 1.1; // radians from vertical
      const angle = offset * maxBounce;
      const speed = clamp(puck.speed, PUCK_SPEED_BASE, PUCK_SPEED_MAX);
      puck.vx = speed * Math.sin(angle);
      puck.vy = -Math.abs(speed * Math.cos(angle));
      // Nudge up to avoid sticking.
      if (puck.vy > -120) puck.vy = -120;
      state.combo = 0;
      state.comboTimer = 0;
      events.push({ type: "paddle" });
    }
  }

  // Bumper collisions.
  for (const bumper of state.bumpers) {
    const hit = reflectRectCircle(puck, bumper);
    if (!hit) continue;
    puck.x += hit.nx * (hit.overlap + 0.5);
    puck.y += hit.ny * (hit.overlap + 0.5);
    // Reflect velocity along normal.
    const dot = puck.vx * hit.nx + puck.vy * hit.ny;
    puck.vx = puck.vx - 2 * dot * hit.nx;
    puck.vy = puck.vy - 2 * dot * hit.ny;
    // Slight deterministic speed boost capped.
    puck.speed = clamp(puck.speed + 2, PUCK_SPEED_BASE, PUCK_SPEED_MAX);
    const nv = normalizeVelocity(puck.vx, puck.vy, puck.speed);
    puck.vx = nv.vx;
    puck.vy = nv.vy;
    events.push({ type: "bumper" });
    break; // one bumper hit per substep to avoid jitter
  }

  // Prism collisions.
  for (const prism of state.prisms) {
    if (!prism.active) continue;
    const hit = reflectRectCircle(puck, prism);
    if (!hit) continue;
    puck.x += hit.nx * (hit.overlap + 0.5);
    puck.y += hit.ny * (hit.overlap + 0.5);
    const dot = puck.vx * hit.nx + puck.vy * hit.ny;
    puck.vx = puck.vx - 2 * dot * hit.nx;
    puck.vy = puck.vy - 2 * dot * hit.ny;
    prism.hp -= 1;
    if (prism.hp <= 0) {
      prism.active = false;
    }
    // Combo/scoring.
    state.comboTimer = COMBO_WINDOW_TICKS;
    state.combo = clamp(state.combo + 1, 1, COMBO_MAX);
    if (state.combo > state.maxCombo) state.maxCombo = state.combo;
    const base = prism.kind === "gold" ? 80 : prism.kind === "amber" ? 60 : 50;
    const gained = base * state.combo;
    state.score = clamp(state.score + gained, 0, MAX_SCORE);
    puck.speed = clamp(puck.speed + PUCK_SPEED_STEP, PUCK_SPEED_BASE, PUCK_SPEED_MAX);
    const nv = normalizeVelocity(puck.vx, puck.vy, puck.speed);
    puck.vx = nv.vx;
    puck.vy = nv.vy;
    // Ensure vertical velocity is not too flat.
    const minVy = 80;
    if (Math.abs(puck.vy) < minVy) {
      puck.vy = puck.vy < 0 ? -minVy : minVy;
      const nv2 = normalizeVelocity(puck.vx, puck.vy, puck.speed);
      puck.vx = nv2.vx;
      puck.vy = nv2.vy;
    }
    events.push({ type: "prism", kind: prism.kind, remaining: state.prisms.filter((p) => p.active).length });
    break; // one prism per substep
  }
}

function respawnPuck(state) {
  state.serveIndex += 1;
  const serve = serveDirection(state.seed, state.stage, state.serveIndex);
  state.rngState = serve.rngState >>> 0;
  state.puck.x = state.paddle.x + state.paddle.w / 2;
  state.puck.y = state.paddle.y - state.puck.r - 1;
  state.puck.vx = serve.vx;
  state.puck.vy = serve.vy;
  state.puck.speed = Math.sqrt(serve.vx * serve.vx + serve.vy * serve.vy);
  state.puck.attached = true;
  state.combo = 0;
  state.comboTimer = 0;
}

function loadNextStage(state) {
  state.stage += 1;
  const { prisms, bumpers } = buildPrismLayout(state.stage, state.seed);
  state.prisms = prisms;
  state.bumpers = bumpers;
  state.serveIndex = 0;
  const serve = serveDirection(state.seed, state.stage, 0);
  state.rngState = serve.rngState >>> 0;
  state.puck.x = state.arena.w / 2;
  state.puck.y = state.paddle.y - state.puck.r - 1;
  state.puck.vx = serve.vx;
  state.puck.vy = serve.vy;
  state.puck.speed = Math.sqrt(serve.vx * serve.vx + serve.vy * serve.vy);
  state.puck.attached = true;
  state.paddle.x = (state.arena.w - state.paddle.w) / 2;
  state.combo = 0;
  state.comboTimer = 0;
}

export function stepRallyGame(state, dtMs) {
  const v = validateRallyState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state, dtMs: 0, ticks: 0, events: [] };
  if (!Number.isFinite(dtMs)) return { ok: false, code: "invalid-dt", error: "dtMs: expected finite number", state, dtMs: 0, ticks: 0, events: [] };
  if (state.status !== "running") return { ok: false, code: "not-running", error: "step: game not running", state, dtMs: 0, ticks: 0, events: [] };

  const clamped = clamp(dtMs, 0, 250);
  const fixedMs = 16; // ~62.5hz deterministic internal ticks
  let budget = clamped;
  let ticks = 0;
  const events = [];
  const next = cloneState(state);

  while (budget >= fixedMs && ticks < 100) {
    budget -= fixedMs;
    ticks += 1;
    next.tick = Math.min(next.tick + 1, MAX_TICK);

    // Move paddle.
    if (next.paddle.dir !== 0) {
      next.paddle.x += next.paddle.dir * next.paddle.speed * (fixedMs / 1000);
      next.paddle.x = clamp(next.paddle.x, 0, next.arena.w - next.paddle.w);
    }

    // Combo timer decay.
    if (next.comboTimer > 0) {
      next.comboTimer -= 1;
      if (next.comboTimer <= 0) {
        next.comboTimer = 0;
        next.combo = 0;
      }
    }

    // Advance puck (with substeps for safety at max speed).
    const speed = Math.sqrt(next.puck.vx * next.puck.vx + next.puck.vy * next.puck.vy);
    const maxMove = Math.max(1, next.puck.r * 0.8);
    const dist = speed * (fixedMs / 1000);
    const substeps = Math.max(1, Math.ceil(dist / maxMove));
    const subDt = (fixedMs / 1000) / substeps;
    let missed = false;
    for (let i = 0; i < substeps; i += 1) {
      const before = events.length;
      advanceOnePuck(next, subDt, events);
      // Check for miss event
      for (let j = before; j < events.length; j += 1) {
        if (events[j].type === "miss") { missed = true; break; }
      }
      if (missed) break;
      // stop if won mid-substep
      if (next.status === "won" || next.status === "lost") break;
    }

    if (missed) {
      next.lives -= 1;
      if (next.lives <= 0) {
        next.lives = 0;
        next.status = "lost";
        next.puck.attached = true;
        next.puck.x = next.paddle.x + next.paddle.w / 2;
        next.puck.y = next.paddle.y - next.puck.r - 1;
        next.puck.vx = 0;
        next.puck.vy = 0;
        events.push({ type: "gameover" });
        break;
      } else {
        respawnPuck(next);
        events.push({ type: "life-lost", lives: next.lives });
      }
    }

    // Win check.
    if (next.status === "running") {
      const remaining = next.prisms.filter((p) => p.active).length;
      if (remaining === 0) {
        // Advance stage (endless progression) but mark a "cleared" event;
        // game can also be treated as won at stage cap. We keep running and load next stage.
        if (next.stage >= STAGE_MAX) {
          next.status = "won";
          events.push({ type: "win" });
          break;
        } else {
          loadNextStage(next);
          events.push({ type: "stage-clear", stage: next.stage });
        }
      }
    }

    if (next.status !== "running") break;
  }

  // If no ticks consumed but dt was > 0 but < fixedMs, we don't advance; accumulator handled by session.
  return { ok: true, code: "ok", error: "", state: withEvents(next, events), dtMs: clamped, ticks, events };
}

export function serializeRallyState(state) {
  const v = validateRallyState(state);
  if (!v.ok) throw new Error(`serializeRallyState: ${v.errors[0]}`);
  return JSON.stringify(state);
}

export function parseRallyState(raw) {
  if (typeof raw !== "string") return { ok: false, error: "parseRallyState: expected JSON string", state: null };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "parseRallyState: invalid JSON", state: null };
  }
  const v = validateRallyState(parsed);
  if (!v.ok) return { ok: false, error: `parseRallyState: ${v.errors[0]}`, state: null };
  return { ok: true, error: "", state: parsed };
}
