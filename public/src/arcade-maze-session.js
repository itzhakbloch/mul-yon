// Pure headless session bridge for Neon Alley (arcade-maze.js).
// Deterministic: no Math.random / Date.now / performance.now, no DOM, storage,
// network, or timers. All time advances via injected dt / nowMs.

import {
  NEON_ALLEY_BOT_SPAWNS,
  NEON_ALLEY_LAYOUT,
  NEON_ALLEY_PLAYER_SPAWN,
  createMazeGame,
  exitMazeGame,
  getMazeGameSnapshot,
  pauseMazeGame,
  restartMazeGame,
  resumeMazeGame,
  setMazeDirection,
  startMazeGame,
  stepMazeGame,
  validateMazeGame
} from "./arcade-maze.js";

export const MAZE_SESSION_VERSION = 1;
export const MAZE_SESSION_MODES = Object.freeze(["ready", "playing", "paused", "gameover", "won"]);
export const MAZE_TICK_MS = 200; // base: 5 ticks/sec, readable starting pace
export const MAZE_TICK_MS_MIN = 150; // gentle ramp floor as the board clears
export const MAX_DT_MS = 250; // clamp lag spikes (prevents tunneling/spiral)
export const MIN_DT_MS = 0;
export const DEFAULT_TOKEN_SPEND = 0;
export const LEADERBOARD_MAX = 10;
export const LEADERBOARD_TAG_MAX = 3;
export const LIFE_LOSS_PAUSE_MS = 1400; // brief hit-freeze / death beat before respawn resumes
export const READY_PAUSE_MS = 1200; // grace beat after restart/start-ready before chasing resumes
const TAG_PATTERN = /^[A-Z0-9]{1,3}$/;
const LEADERBOARD_ENTRY_KEYS = new Set(["tag", "score", "elapsedMs", "seed", "won"]);

export function getMazeTickMs(gameOrSnapshot) {
  const total = Number.isInteger(gameOrSnapshot?.totalDots) && gameOrSnapshot.totalDots > 0 ? gameOrSnapshot.totalDots : 0;
  const eaten = Number.isInteger(gameOrSnapshot?.dotsEaten) ? gameOrSnapshot.dotsEaten : 0;
  if (total <= 0) return MAZE_TICK_MS;
  const progress = Math.max(0, Math.min(1, eaten / total));
  return Math.round(MAZE_TICK_MS - (MAZE_TICK_MS - MAZE_TICK_MS_MIN) * progress);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function clampDt(dtMs) {
  if (!Number.isFinite(dtMs) || dtMs < MIN_DT_MS) return 0;
  if (dtMs > MAX_DT_MS) return MAX_DT_MS;
  return dtMs;
}

function toMode(status) {
  switch (status) {
    case "ready": return "ready";
    case "running": return "playing";
    case "paused": return "paused";
    case "lost": return "gameover";
    case "won": return "won";
    case "exited": return "gameover";
    default: return "ready";
  }
}

function clone(value) {
  return structuredClone(value);
}

function normalizeSeed(seed) {
  if (seed === undefined) return 1;
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return null;
  return seed >>> 0;
}

export function normalizeLeaderboardTag(input) {
  if (typeof input !== "string") return "AAA";
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LEADERBOARD_TAG_MAX);
  if (!cleaned) return "AAA";
  if (!TAG_PATTERN.test(cleaned)) return "AAA";
  return cleaned;
}

export function createLeaderboardEntry(input = {}) {
  if (!isPlainObject(input)) return { ok: false, error: "entry: expected a plain object", entry: null };
  for (const key of Object.keys(input)) {
    if (!LEADERBOARD_ENTRY_KEYS.has(key)) return { ok: false, error: `entry.${key}: unknown field`, entry: null };
  }
  const tag = normalizeLeaderboardTag(input.tag);
  const score = input.score;
  const elapsedMs = input.elapsedMs;
  const seed = input.seed === undefined ? 0 : input.seed;
  const won = input.won === undefined ? false : input.won;
  if (!Number.isInteger(score) || score < 0 || score > 1000000) {
    return { ok: false, error: "entry.score: expected an integer from 0 to 1000000", entry: null };
  }
  if (!Number.isInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > 86400000) {
    return { ok: false, error: "entry.elapsedMs: expected an integer from 0 to 86400000", entry: null };
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
    return { ok: false, error: "entry.seed: expected an unsigned 32-bit integer", entry: null };
  }
  if (typeof won !== "boolean") {
    return { ok: false, error: "entry.won: expected a boolean", entry: null };
  }
  return { ok: true, error: "", entry: { tag, score, elapsedMs, seed: seed >>> 0, won } };
}

export function sortLeaderboard(entries) {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.elapsedMs !== b.elapsedMs) return a.elapsedMs - b.elapsedMs;
    if (a.tag !== b.tag) return a.tag < b.tag ? -1 : 1;
    if (a.seed !== b.seed) return a.seed - b.seed;
    return Number(a.won) - Number(b.won);
  });
}

export function addLeaderboardEntry(entries, input) {
  if (!Array.isArray(entries)) return { ok: false, error: "entries: expected an array", leaderboard: null };
  const normalized = [];
  for (let i = 0; i < entries.length; i += 1) {
    const res = createLeaderboardEntry(entries[i]);
    if (!res.ok) return { ok: false, error: `entries[${i}]: ${res.error}`, leaderboard: null };
    normalized.push(res.entry);
  }
  const created = createLeaderboardEntry(input);
  if (!created.ok) return { ok: false, error: created.error, leaderboard: null };
  const next = sortLeaderboard([...normalized, created.entry]).slice(0, LEADERBOARD_MAX);
  return { ok: true, error: "", leaderboard: next };
}

export function serializeLeaderboard(entries) {
  if (!Array.isArray(entries)) throw new Error("Invalid leaderboard: expected an array");
  const normalized = [];
  for (let i = 0; i < entries.length; i += 1) {
    const res = createLeaderboardEntry(entries[i]);
    if (!res.ok) throw new Error(`Invalid leaderboard: ${res.error} at index ${i}`);
    normalized.push(res.entry);
  }
  return JSON.stringify(sortLeaderboard(normalized).slice(0, LEADERBOARD_MAX));
}

export function parseLeaderboard(raw) {
  if (typeof raw !== "string") return { ok: false, error: "leaderboard: expected JSON text", leaderboard: null };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "leaderboard: invalid JSON", leaderboard: null };
  }
  if (!Array.isArray(data)) return { ok: false, error: "leaderboard: expected an array", leaderboard: null };
  const normalized = [];
  for (let i = 0; i < data.length; i += 1) {
    const res = createLeaderboardEntry(data[i]);
    if (!res.ok) return { ok: false, error: `leaderboard[${i}]: ${res.error}`, leaderboard: null };
    normalized.push(res.entry);
  }
  return { ok: true, error: "", leaderboard: sortLeaderboard(normalized).slice(0, LEADERBOARD_MAX) };
}

function resolveGameOptions(options) {
  const config = isPlainObject(options) ? options : {};
  const seed = normalizeSeed(config.seed);
  if (seed === null) throw new Error("Invalid Neon Alley session options: seed must be an unsigned 32-bit integer");
  const layout = config.layout === undefined ? NEON_ALLEY_LAYOUT : config.layout;
  const playerSpawn = config.playerSpawn === undefined ? NEON_ALLEY_PLAYER_SPAWN : config.playerSpawn;
  const botSpawns = config.botSpawns === undefined ? NEON_ALLEY_BOT_SPAWNS : config.botSpawns;
  const wrapX = config.wrapX === undefined ? false : config.wrapX;
  const wrapY = config.wrapY === undefined ? false : config.wrapY;
  const tokenSpend = config.tokenSpend === undefined ? DEFAULT_TOKEN_SPEND : config.tokenSpend;
  if (!Number.isInteger(tokenSpend) || tokenSpend < 0 || tokenSpend > 1000000) {
    throw new Error("Invalid Neon Alley session options: tokenSpend must be an integer from 0 to 1000000");
  }
  return { seed, layout, playerSpawn, botSpawns, wrapX, wrapY, tokenSpend };
}

export function createMazeSession(options = {}) {
  if (!isPlainObject(options)) throw new Error("Invalid Neon Alley session options: expected a plain object");
  const allowed = new Set(["seed", "layout", "playerSpawn", "botSpawns", "wrapX", "wrapY", "tokenSpend", "leaderboard"]);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) throw new Error(`Invalid Neon Alley session options: unknown field "${key}"`);
  }
  const resolved = resolveGameOptions(options);
  let leaderboard = [];
  if (options.leaderboard !== undefined) {
    const parsed = Array.isArray(options.leaderboard)
      ? parseLeaderboard(JSON.stringify(options.leaderboard))
      : parseLeaderboard(options.leaderboard);
    if (!parsed.ok) throw new Error(`Invalid Neon Alley session options: ${parsed.error}`);
    leaderboard = parsed.leaderboard;
  }

  const state = {
    version: MAZE_SESSION_VERSION,
    mode: "ready",
    tokenSpend: resolved.tokenSpend,
    seed: resolved.seed,
    elapsedMs: 0,
    accumulatorMs: 0,
    stepCount: 0,
    scoreRecorded: false,
    leaderboard,
    // Non-negative ms remaining in an automatic respawn/ready pause.
    // Manual pause uses mode "paused" with respawnPauseMs === 0.
    respawnPauseMs: 0,
    // When true, the run is active but actors stay parked until the player
    // presses a first direction (start and post-loss respawn). No timer.
    awaitingDirection: false,
    game: createMazeGame({
      layout: resolved.layout,
      seed: resolved.seed,
      playerSpawn: resolved.playerSpawn,
      botSpawns: resolved.botSpawns,
      wrapX: resolved.wrapX,
      wrapY: resolved.wrapY
    })
  };

  function syncMode() {
    state.mode = toMode(state.game.status);
  }

  function snapshot() {
    const snap = getMazeGameSnapshot(state.game);
    return {
      version: state.version,
      mode: state.mode,
      tokenSpend: state.tokenSpend,
      seed: state.seed,
      elapsedMs: state.elapsedMs,
      accumulatorMs: state.accumulatorMs,
      stepCount: state.stepCount,
      scoreRecorded: state.scoreRecorded,
      respawnPauseMs: state.respawnPauseMs,
      awaitingDirection: state.awaitingDirection,
      leaderboard: clone(state.leaderboard),
      game: clone(state.game),
      snapshot: snap.ok ? snap.snapshot : null
    };
  }

  function start() {
    const result = startMazeGame(state.game);
    if (result.ok) {
      state.game = result.state;
      state.respawnPauseMs = 0;
      state.awaitingDirection = true;
      state.accumulatorMs = 0;
      syncMode();
    }
    return { ok: result.ok, code: result.code, error: result.error, state: snapshot() };
  }

  function setDirection(direction) {
    const result = setMazeDirection(state.game, direction);
    if (result.ok) {
      state.game = result.state;
      if (state.awaitingDirection) state.awaitingDirection = false;
      syncMode();
    }
    return { ok: result.ok, code: result.code, error: result.error, state: snapshot() };
  }

  function pause() {
    const result = pauseMazeGame(state.game);
    if (result.ok) {
      state.game = result.state;
      state.respawnPauseMs = 0; // manual pause cancels any auto-respawn beat
      syncMode();
    }
    return { ok: result.ok, code: result.code, error: result.error, state: snapshot() };
  }

  function resume() {
    const result = resumeMazeGame(state.game);
    if (result.ok) {
      state.game = result.state;
      state.respawnPauseMs = 0;
      syncMode();
    }
    return { ok: result.ok, code: result.code, error: result.error, state: snapshot() };
  }

  function exit() {
    const result = exitMazeGame(state.game);
    if (result.ok) {
      state.game = result.state;
      syncMode();
    }
    return { ok: result.ok, code: result.code, error: result.error, state: snapshot() };
  }

  function restart(options2 = {}) {
    if (!isPlainObject(options2)) {
      return { ok: false, code: "invalid-options", error: "options: expected a plain object", state: snapshot() };
    }
    const allowed2 = new Set(["seed"]);
    for (const key of Object.keys(options2)) {
      if (!allowed2.has(key)) {
        return { ok: false, code: "invalid-options", error: `options.${key}: unknown field`, state: snapshot() };
      }
    }
    const nextSeed = options2.seed === undefined ? state.seed : options2.seed;
    if (!Number.isInteger(nextSeed) || nextSeed < 0 || nextSeed > 4294967295) {
      return { ok: false, code: "invalid-options", error: "options.seed: expected an unsigned 32-bit integer", state: snapshot() };
    }
    const result = restartMazeGame(state.game, { seed: nextSeed >>> 0 });
    if (result.ok) {
      state.game = result.state;
      state.seed = nextSeed >>> 0;
      state.elapsedMs = 0;
      state.accumulatorMs = 0;
      state.stepCount = 0;
      state.scoreRecorded = false;
      state.respawnPauseMs = 0;
      state.awaitingDirection = false;
      syncMode();
    }
    return { ok: result.ok, code: result.code, error: result.error, state: snapshot() };
  }

  function recordScore(input = {}) {
    const tag = normalizeLeaderboardTag(input.tag);
    if (state.scoreRecorded) {
      return { ok: false, code: "already-recorded", error: "Score already recorded for this run.", state: snapshot() };
    }
    if (state.mode !== "gameover" && state.mode !== "won") {
      return { ok: false, code: "not-finished", error: "Score can only be recorded after gameover or win.", state: snapshot() };
    }
    const entry = {
      tag,
      score: state.game.score,
      elapsedMs: state.elapsedMs,
      seed: state.seed,
      won: state.mode === "won"
    };
    const added = addLeaderboardEntry(state.leaderboard, entry);
    if (!added.ok) return { ok: false, code: "invalid-entry", error: added.error, state: snapshot() };
    state.leaderboard = added.leaderboard;
    state.scoreRecorded = true;
    return { ok: true, code: "recorded", error: "", state: snapshot() };
  }

  function step(dtMs) {
    if (!Number.isFinite(dtMs)) {
      return { ok: false, code: "invalid-dt", error: "dt must be a finite number of milliseconds.", state: snapshot() };
    }
    // Automatic respawn beat: paused with a pending timer, not a manual pause.
    if (state.mode === "paused" && state.respawnPauseMs > 0) {
      const clamped = clampDt(dtMs);
      state.elapsedMs += clamped;
      // Count the full (safely capped) frame toward the beat; simulation stays clamped above.
      const pauseDt = Math.max(0, Math.min(Number(dtMs) || 0, 1000));
      state.respawnPauseMs = Math.max(0, state.respawnPauseMs - pauseDt);
      if (state.respawnPauseMs === 0) {
        const resumed = resumeMazeGame(state.game);
        if (resumed.ok) {
          state.game = resumed.state;
          state.respawnPauseMs = 0;
          state.awaitingDirection = true;
          state.accumulatorMs = 0;
          syncMode();
          return { ok: true, code: "respawn-resume", error: "", ticks: 0, dtMs: clamped, tickMs: getMazeTickMs(state.game), state: snapshot() };
        }
      }
      return { ok: true, code: "respawn-pause", error: "", ticks: 0, dtMs: clamped, tickMs: getMazeTickMs(state.game), state: snapshot() };
    }
    if (state.mode !== "playing") {
      return { ok: false, code: "not-playing", error: "Session can only step while playing.", state: snapshot() };
    }
    const clamped = clampDt(dtMs);
    if (state.awaitingDirection) {
      // Parked at start/respawn until the player gives a first direction.
      state.accumulatorMs = 0;
      return { ok: true, code: "awaiting-direction", error: "", ticks: 0, dtMs: clamped, tickMs: getMazeTickMs(state.game), state: snapshot() };
    }
    state.elapsedMs += clamped;
    state.accumulatorMs += clamped;
    let ticks = 0;
    let lastResult = null;
    let tickMs = getMazeTickMs(state.game);
    while (state.accumulatorMs >= tickMs && state.game.status === "running") {
      state.accumulatorMs -= tickMs;
      const result = stepMazeGame(state.game);
      if (!result.ok) {
        // Should not happen for a valid running game; stop safely.
        state.accumulatorMs = 0;
        syncMode();
        return { ok: false, code: result.code, error: result.error, state: snapshot(), ticks };
      }
      state.game = result.state;
      state.stepCount += 1;
      ticks += 1;
      lastResult = result;
      if (result.code === "life-lost") {
        // Brief, forgivable hit-freeze/ready beat: pause the engine and auto-resume.
        const paused = pauseMazeGame(state.game);
        if (paused.ok) {
          state.game = paused.state;
          state.respawnPauseMs = LIFE_LOSS_PAUSE_MS;
          state.accumulatorMs = 0;
          state.awaitingDirection = false;
        }
        syncMode();
        return {
          ok: true,
          code: "life-lost",
          error: "",
          ticks,
          dtMs: clamped,
          tickMs: getMazeTickMs(state.game),
          state: snapshot()
        };
      }
      if (state.game.status !== "running") break;
      tickMs = getMazeTickMs(state.game);
    }
    syncMode();
    return {
      ok: true,
      code: lastResult ? lastResult.code : "idle",
      error: "",
      ticks,
      dtMs: clamped,
      tickMs,
      state: snapshot()
    };
  }

  function getState() {
    return snapshot();
  }

  syncMode();
  return Object.freeze({
    start,
    setDirection,
    step,
    pause,
    resume,
    restart,
    exit,
    recordScore,
    getState
  });
}

export function getMazeSessionSnapshot(session) {
  if (!session || typeof session.getState !== "function") {
    return { ok: false, error: "session: expected a session manager with getState()", state: null };
  }
  return { ok: true, error: "", state: session.getState() };
}
