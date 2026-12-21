// Playable arcade cabinet session for Mul-Yon.
//
// Bridges the existing pure cabinet registry/local score store
// (arcade-cabinets.js) with the deterministic Snake state machine
// (arcade-snake.js): token spend on play, fixed-tick game stepping, pause,
// restart, exit, high-score recording, and a small local reward loop. Original
// trademark-free cabinet only; tokens are local practice points, never money.
// No DOM, canvas, storage, timers, or network access.

import {
  applyArcadeTokenEvent,
  createArcadeScoreStore,
  getArcadeCabinet,
  getArcadeHighScores,
  recordArcadeHighScore,
  validateArcadeCabinetRegistry,
  validateArcadeScoreStore
} from "./arcade-cabinets.js";
import {
  createSnakeGame,
  exitSnakeGame,
  pauseSnakeGame,
  queueSnakeDirection,
  resumeSnakeGame,
  startSnakeGame,
  stepSnakeGame,
  validateSnakeGame
} from "./arcade-snake.js";

export const ARCADE_SESSION_VERSION = 1;
export const ARCADE_TICK_MS = 180;
export const ARCADE_MAX_STEPS_PER_CALL = 8;
export const ARCADE_MAX_DELTA_MS = 1000;
export const ARCADE_INITIALS = "YOU";
export const ARCADE_DEFAULT_CABINET_ID = "grid-viper";
export const ARCADE_SESSION_STATUSES = Object.freeze(["idle", "playing", "paused", "game-over", "exited"]);

const IN_WORLD_REGISTRY = Object.freeze({
  version: 1,
  cabinets: Object.freeze([
    Object.freeze({
      cabinetId: "grid-viper",
      gameId: "snake",
      name: "Grid Viper",
      marquee: "GRID VIPER",
      tokenCost: 1,
      rewardCapTokens: 5,
      maxScore: 5000,
      leaderboardSize: 5,
      controls: Object.freeze(["stick", "start"])
    })
  ])
});

const SESSION_KEYS = new Set([
  "version", "status", "cabinetId", "registry", "store", "initials", "game",
  "tickAccumulatorMs", "elapsedMs", "startedAtMs", "lastOutcome", "message"
]);
const OUTCOME_KEYS = new Set(["code", "score", "rank", "rewardTokens", "initials", "achievedAtMs", "error"]);
const INITIALS_PATTERN = /^[A-Z0-9]{3}$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function cloneStore(store) {
  return {
    version: store.version,
    tokenBalance: store.tokenBalance,
    scores: store.scores.map(score => ({ ...score })),
    tokenEvents: store.tokenEvents.map(event => ({ ...event }))
  };
}

/** Detached copy of the in-world cabinet registry (Grid Viper only). */
export function getWorldArcadeRegistry() {
  return structuredClone(IN_WORLD_REGISTRY);
}

function validateOutcome(outcome) {
  const errors = [];
  if (outcome === null) return errors;
  if (!isPlainObject(outcome)) return ["session.lastOutcome: expected null or a plain object"];
  for (const key of Object.keys(outcome)) {
    if (!OUTCOME_KEYS.has(key)) errors.push(`session.lastOutcome.${key}: unknown field`);
  }
  if (typeof outcome.code !== "string" || !outcome.code) errors.push("session.lastOutcome.code: expected a string");
  if (!Number.isInteger(outcome.score) || outcome.score < 0) errors.push("session.lastOutcome.score: expected a non-negative integer");
  if (outcome.rank !== null && (!Number.isInteger(outcome.rank) || outcome.rank < 1)) {
    errors.push("session.lastOutcome.rank: expected null or a positive integer");
  }
  if (!Number.isInteger(outcome.rewardTokens) || outcome.rewardTokens < 0) {
    errors.push("session.lastOutcome.rewardTokens: expected a non-negative integer");
  }
  if (typeof outcome.initials !== "string" || !INITIALS_PATTERN.test(outcome.initials)) {
    errors.push("session.lastOutcome.initials: expected three uppercase letters or digits");
  }
  if (!isTimestamp(outcome.achievedAtMs)) errors.push("session.lastOutcome.achievedAtMs: expected a timestamp");
  if (typeof outcome.error !== "string") errors.push("session.lastOutcome.error: expected a string");
  return errors;
}

/** Validate a full arcade session document (empty array when valid). */
export function validateArcadeSession(session) {
  const errors = [];
  if (!isPlainObject(session)) return ["session: expected a plain object"];
  for (const key of Object.keys(session)) {
    if (!SESSION_KEYS.has(key)) errors.push(`session.${key}: unknown field`);
  }
  for (const key of SESSION_KEYS) {
    if (!(key in session)) errors.push(`session.${key}: missing field`);
  }
  if (session.version !== ARCADE_SESSION_VERSION) errors.push(`session.version: expected ${ARCADE_SESSION_VERSION}`);
  if (!ARCADE_SESSION_STATUSES.includes(session.status)) {
    errors.push(`session.status: expected one of ${ARCADE_SESSION_STATUSES.join(", ")}`);
  }
  if (typeof session.cabinetId !== "string" || !session.cabinetId) errors.push("session.cabinetId: expected a cabinet id");
  errors.push(...validateArcadeCabinetRegistry(session.registry).map(error => `session.registry: ${error}`));
  errors.push(...validateArcadeScoreStore(session.store).map(error => `session.store: ${error}`));
  if (typeof session.initials !== "string" || !INITIALS_PATTERN.test(session.initials)) {
    errors.push("session.initials: expected three uppercase letters or digits");
  }
  if (session.game !== null) {
    errors.push(...validateSnakeGame(session.game).map(error => `session.game: ${error}`));
  }
  if (!isFiniteNumber(session.tickAccumulatorMs) || session.tickAccumulatorMs < 0 || session.tickAccumulatorMs >= ARCADE_TICK_MS) {
    errors.push(`session.tickAccumulatorMs: expected a number from 0 to ${ARCADE_TICK_MS}`);
  }
  if (!isFiniteNumber(session.elapsedMs) || session.elapsedMs < 0) errors.push("session.elapsedMs: expected a non-negative number");
  if (session.startedAtMs !== null && !isTimestamp(session.startedAtMs)) {
    errors.push("session.startedAtMs: expected null or a timestamp");
  }
  errors.push(...validateOutcome(session.lastOutcome));
  if (typeof session.message !== "string" || session.message.length > 160) {
    errors.push("session.message: expected at most 160 characters");
  }
  return errors;
}

function sessionFailure(code, error, session) {
  return { ok: false, code, error, steps: 0, session };
}

function sessionSuccess(code, session, steps = 0) {
  return { ok: true, code, error: "", steps, session };
}

/**
 * Create an idle session for one cabinet.
 * `options`: `{ cabinetId?, registry?, store?, initials? }`.
 */
export function createArcadeSession(options = {}) {
  if (!isPlainObject(options)) throw new Error("Invalid arcade session options: options: expected a plain object");
  const registry = options.registry ?? getWorldArcadeRegistry();
  const registryErrors = validateArcadeCabinetRegistry(registry);
  if (registryErrors.length) throw new Error(`Invalid arcade session options: ${registryErrors[0]}`);
  const cabinetId = options.cabinetId ?? ARCADE_DEFAULT_CABINET_ID;
  if (!getArcadeCabinet(registry, cabinetId)) {
    throw new Error(`Invalid arcade session options: unknown cabinet "${cabinetId}"`);
  }
  const store = options.store ?? createArcadeScoreStore();
  const storeErrors = validateArcadeScoreStore(store);
  if (storeErrors.length) throw new Error(`Invalid arcade session options: ${storeErrors[0]}`);
  const initials = options.initials ?? ARCADE_INITIALS;
  if (typeof initials !== "string" || !INITIALS_PATTERN.test(initials)) {
    throw new Error("Invalid arcade session options: options.initials: expected three uppercase letters or digits");
  }
  return {
    version: ARCADE_SESSION_VERSION,
    status: "idle",
    cabinetId,
    registry: structuredClone(registry),
    store: cloneStore(store),
    initials,
    game: null,
    tickAccumulatorMs: 0,
    elapsedMs: 0,
    startedAtMs: null,
    lastOutcome: null,
    message: "Insert a token to play Grid Viper."
  };
}

function cabinetFor(session) {
  return getArcadeCabinet(session.registry, session.cabinetId);
}

function finishSession(session, game, extra = {}) {
  const cabinet = cabinetFor(session);
  const achievedAtMs = (session.startedAtMs ?? 0) + Math.round(session.elapsedMs);
  const outcome = {
    code: game.status,
    score: game.score,
    rank: null,
    rewardTokens: 0,
    initials: session.initials,
    achievedAtMs,
    error: ""
  };
  let store = session.store;
  if (game.score > 0) {
    const recorded = recordArcadeHighScore(store, session.registry, {
      cabinetId: session.cabinetId,
      score: game.score,
      initials: session.initials,
      achievedAtMs
    });
    if (recorded.ok) {
      store = recorded.store;
      outcome.rank = recorded.rank;
      if (recorded.rank !== null) {
        const reward = Math.min(cabinet.rewardCapTokens, Math.max(1, Math.floor(game.score / 300)));
        const earned = applyArcadeTokenEvent(store, {
          kind: "earn",
          amount: reward,
          reason: "high-score-reward",
          atMs: achievedAtMs
        });
        if (earned.ok) {
          store = earned.store;
          outcome.rewardTokens = reward;
        }
      }
    } else {
      outcome.error = recorded.error;
    }
  }
  const place = outcome.rank !== null ? ` Rank ${outcome.rank} on the board.` : "";
  const reward = outcome.rewardTokens ? ` +${outcome.rewardTokens} token(s).` : "";
  return {
    ...session,
    status: "game-over",
    store,
    game,
    tickAccumulatorMs: 0,
    lastOutcome: outcome,
    message: `${game.status === "won" ? "Board cleared!" : "Game over"} Score ${game.score}.${place}${reward}`,
    ...extra
  };
}

/**
 * Spend a token and start a fresh Snake run.
 * `options`: `{ atMs, seed? }`.
 */
export function startArcadeSession(session, options = {}) {
  const errors = validateArcadeSession(session);
  if (errors.length) return sessionFailure("invalid-session", errors[0], session);
  if (session.status === "playing" || session.status === "paused") {
    return sessionFailure("already-playing", "Exit or finish the current run first.", session);
  }
  const atMs = options.atMs;
  if (!isTimestamp(atMs)) return sessionFailure("invalid-time", "options.atMs: expected a timestamp.", session);
  const cabinet = cabinetFor(session);
  const spent = applyArcadeTokenEvent(session.store, {
    kind: "spend",
    amount: cabinet.tokenCost,
    reason: "cabinet-play",
    atMs
  });
  if (!spent.ok) return sessionFailure(spent.code, spent.error, session);
  const seed = Number.isInteger(options.seed) ? options.seed >>> 0 : ((atMs >>> 0) ^ 0x9e3779b9) >>> 0;
  const ready = createSnakeGame({ seed });
  const started = startSnakeGame(ready);
  if (!started.ok) return sessionFailure(started.code, started.error, session);
  return sessionSuccess("started", {
    ...session,
    status: "playing",
    store: spent.store,
    game: started.state,
    tickAccumulatorMs: 0,
    elapsedMs: 0,
    startedAtMs: atMs,
    lastOutcome: null,
    message: `Grid Viper running - ${spent.balance} token(s) left.`
  });
}

/** Queue one direction for the running snake. */
export function queueArcadeDirection(session, direction) {
  const errors = validateArcadeSession(session);
  if (errors.length) return sessionFailure("invalid-session", errors[0], session);
  if (session.status !== "playing") return sessionFailure("not-playing", "The game is not running.", session);
  const queued = queueSnakeDirection(session.game, direction);
  if (!queued.ok) return sessionFailure(queued.code, queued.error, session);
  return sessionSuccess("queued", { ...session, game: queued.state });
}

/**
 * Advance the fixed-tick game by `deltaMs`.
 * `deltaMs` is capped so a stalled tab cannot skip a whole run.
 */
export function stepArcadeSession(session, deltaMs) {
  const errors = validateArcadeSession(session);
  if (errors.length) return sessionFailure("invalid-session", errors[0], session);
  if (session.status !== "playing") return sessionFailure("not-playing", "The game is not running.", session);
  if (!isFiniteNumber(deltaMs) || deltaMs < 0) {
    return sessionFailure("invalid-delta", "deltaMs: expected a non-negative number.", session);
  }
  const delta = Math.min(deltaMs, ARCADE_MAX_DELTA_MS);
  let game = session.game;
  let accumulator = session.tickAccumulatorMs + delta;
  let steps = 0;
  while (accumulator >= ARCADE_TICK_MS && steps < ARCADE_MAX_STEPS_PER_CALL && game.status === "running") {
    accumulator -= ARCADE_TICK_MS;
    const stepped = stepSnakeGame(game);
    if (!stepped.ok) break;
    game = stepped.state;
    steps += 1;
  }
  const elapsedMs = session.elapsedMs + delta;
  if (game.status !== "running") {
    return sessionSuccess("finished", finishSession({ ...session, elapsedMs }, game), steps);
  }
  return sessionSuccess("stepped", {
    ...session,
    game,
    tickAccumulatorMs: accumulator % ARCADE_TICK_MS,
    elapsedMs
  }, steps);
}

/** Pause a running game. */
export function pauseArcadeSession(session) {
  const errors = validateArcadeSession(session);
  if (errors.length) return sessionFailure("invalid-session", errors[0], session);
  if (session.status !== "playing") return sessionFailure("not-playing", "The game is not running.", session);
  const paused = pauseSnakeGame(session.game);
  if (!paused.ok) return sessionFailure(paused.code, paused.error, session);
  return sessionSuccess("paused", { ...session, status: "paused", game: paused.state, message: "Paused - press P to resume." });
}

/** Resume a paused game. */
export function resumeArcadeSession(session) {
  const errors = validateArcadeSession(session);
  if (errors.length) return sessionFailure("invalid-session", errors[0], session);
  if (session.status !== "paused") return sessionFailure("not-paused", "The game is not paused.", session);
  const resumed = resumeSnakeGame(session.game);
  if (!resumed.ok) return sessionFailure(resumed.code, resumed.error, session);
  return sessionSuccess("resumed", { ...session, status: "playing", game: resumed.state, message: "Grid Viper running." });
}

/** Abandon the current game and start a fresh paid run. */
export function restartArcadeSession(session, options = {}) {
  const errors = validateArcadeSession(session);
  if (errors.length) return sessionFailure("invalid-session", errors[0], session);
  let game = session.game;
  if (game && session.status !== "game-over" && session.status !== "exited") {
    const exited = exitSnakeGame(game);
    if (exited.ok) game = exited.state;
  }
  // Always rebuild from a clean idle base so paused/game-over/exited transitions
  // cannot leak stale accumulators, elapsed time, or a running game into the next run.
  const base = {
    ...session,
    status: "idle",
    game: null,
    tickAccumulatorMs: 0,
    elapsedMs: 0,
    startedAtMs: null,
    lastOutcome: null,
    message: "Insert a token to play Grid Viper."
  };
  return startArcadeSession(base, options);
}

/** Leave the cabinet and stop the game. */
export function exitArcadeSession(session) {
  const errors = validateArcadeSession(session);
  if (errors.length) return sessionFailure("invalid-session", errors[0], session);
  let game = session.game;
  if (game && game.status !== "exited") {
    const exited = exitSnakeGame(game);
    if (exited.ok) game = exited.state;
  }
  return sessionSuccess("exited", {
    ...session,
    status: "exited",
    game,
    tickAccumulatorMs: 0,
    message: "Left the cabinet."
  });
}

/** Ranked local high scores for the active cabinet. */
export function getArcadeSessionLeaderboard(session) {
  if (validateArcadeSession(session).length) return [];
  return getArcadeHighScores(session.store, session.cabinetId);
}

/** One-line status for the panel. */
export function describeArcadeSession(session) {
  const errors = validateArcadeSession(session);
  if (errors.length) return `Arcade session unavailable: ${errors[0]}`;
  const cabinet = cabinetFor(session);
  return `${cabinet ? cabinet.name : session.cabinetId} · ${session.status} · ${session.store.tokenBalance} token(s) · ${session.message}`;
}
