/**
 * Harbor Tiles session bridge (arcade-blocks.js).
 * Deterministic: no Math.random / Date.now / performance.now, no DOM, storage,
 * network, or timers. All time advances via injected dt / nowMs.
 */
import {
  createHarborGame,
  getHarborSnapshot,
  moveHarborCursor,
  parseHarborState,
  pauseHarborGame,
  restartHarborGame,
  resumeHarborGame,
  rotateHarborTile,
  serializeHarborState,
  startHarborGame,
  stepHarborGame,
  swapHarborTiles,
  undoHarborMove
} from "./arcade-blocks.js";

export const HARBOR_SESSION_VERSION = 1;
export const HARBOR_SESSION_MODES = Object.freeze(["ready", "playing", "paused", "gameover", "won"]);
export const HARBOR_TICK_MS = 16;
export const MAX_DT_MS = 250;
export const LEADERBOARD_MAX = 10;
const TAG_PATTERN = /^[A-Z0-9]{1,3}$/;
const LEADERBOARD_ENTRY_KEYS = new Set(["tag", "score", "elapsedMs", "seed", "stage", "won", "moves"]);

function isPlainObject(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }
function clampDt(dtMs) { if (!Number.isFinite(dtMs) || dtMs < 0) return 0; return dtMs > MAX_DT_MS ? MAX_DT_MS : dtMs; }
function clone(value) { return structuredClone(value); }
function toMode(status) { switch (status) { case "ready": return "ready"; case "running": return "playing"; case "paused": return "paused"; case "lost": return "gameover"; case "won": return "won"; default: return "ready"; } }

export function normalizeLeaderboardTag(input) {
  if (typeof input !== "string") return "AAA";
  const cleaned = input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
  if (!cleaned || !TAG_PATTERN.test(cleaned)) return "AAA";
  return cleaned;
}
export function createLeaderboardEntry(input = {}) {
  if (!isPlainObject(input)) return { ok: false, error: "entry: expected a plain object", entry: null };
  for (const key of Object.keys(input)) { if (!LEADERBOARD_ENTRY_KEYS.has(key)) return { ok: false, error: `entry.${key}: unknown field`, entry: null }; }
  const tag = normalizeLeaderboardTag(input.tag);
  const score = input.score; const elapsedMs = input.elapsedMs;
  const seed = input.seed === undefined ? 0 : input.seed;
  const stage = input.stage === undefined ? 1 : input.stage;
  const won = input.won === undefined ? false : input.won;
  const moves = input.moves === undefined ? 0 : input.moves;
  if (!Number.isInteger(score) || score < 0 || score > 999999) return { ok: false, error: "entry.score: expected an integer from 0 to 999999", entry: null };
  if (!Number.isInteger(elapsedMs) || elapsedMs < 0 || elapsedMs > 86400000) return { ok: false, error: "entry.elapsedMs: expected an integer from 0 to 86400000", entry: null };
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return { ok: false, error: "entry.seed: expected an unsigned 32-bit integer", entry: null };
  if (!Number.isInteger(stage) || stage < 1 || stage > 99) return { ok: false, error: "entry.stage: expected an integer from 1 to 99", entry: null };
  if (!Number.isInteger(moves) || moves < 0 || moves > 9999) return { ok: false, error: "entry.moves: expected an integer from 0 to 9999", entry: null };
  if (typeof won !== "boolean") return { ok: false, error: "entry.won: expected a boolean", entry: null };
  return { ok: true, error: "", entry: { tag, score, elapsedMs, seed: seed >>> 0, stage, won, moves } };
}
export function sortLeaderboard(entries) {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.moves !== b.moves) return a.moves - b.moves;
    if (a.elapsedMs !== b.elapsedMs) return a.elapsedMs - b.elapsedMs;
    if (b.stage !== a.stage) return b.stage - a.stage;
    if (a.tag !== b.tag) return a.tag < b.tag ? -1 : 1;
    if (a.seed !== b.seed) return a.seed - b.seed;
    return Number(a.won) - Number(b.won);
  });
}
export function addLeaderboardEntry(entries, input) {
  if (!Array.isArray(entries)) return { ok: false, error: "entries: expected an array", leaderboard: null };
  const normalized = [];
  for (let i = 0; i < entries.length; i += 1) { const res = createLeaderboardEntry(entries[i]); if (!res.ok) return { ok: false, error: `entries[${i}]: ${res.error}`, leaderboard: null }; normalized.push(res.entry); }
  const created = createLeaderboardEntry(input);
  if (!created.ok) return { ok: false, error: created.error, leaderboard: null };
  return { ok: true, error: "", leaderboard: sortLeaderboard([...normalized, created.entry]).slice(0, LEADERBOARD_MAX) };
}
export function serializeLeaderboard(entries) {
  if (!Array.isArray(entries)) throw new Error("Invalid leaderboard: expected an array");
  const normalized = [];
  for (let i = 0; i < entries.length; i += 1) { const res = createLeaderboardEntry(entries[i]); if (!res.ok) throw new Error(`Invalid leaderboard: ${res.error} at index ${i}`); normalized.push(res.entry); }
  return JSON.stringify(sortLeaderboard(normalized).slice(0, LEADERBOARD_MAX));
}
export function parseLeaderboard(raw) {
  if (typeof raw !== "string") return { ok: false, error: "leaderboard: expected JSON text", leaderboard: null };
  let data; try { data = JSON.parse(raw); } catch { return { ok: false, error: "leaderboard: invalid JSON", leaderboard: null }; }
  if (!Array.isArray(data)) return { ok: false, error: "leaderboard: expected an array", leaderboard: null };
  const normalized = [];
  for (let i = 0; i < data.length; i += 1) { const res = createLeaderboardEntry(data[i]); if (!res.ok) return { ok: false, error: `leaderboard[${i}]: ${res.error}`, leaderboard: null }; normalized.push(res.entry); }
  return { ok: true, error: "", leaderboard: sortLeaderboard(normalized).slice(0, LEADERBOARD_MAX) };
}

export function createHarborSession(options = {}) {
  if (!isPlainObject(options)) throw new Error("Invalid Harbor Tiles session options: expected a plain object");
  const allowed = new Set(["seed", "stage", "tokenSpend", "leaderboard"]);
  for (const key of Object.keys(options)) { if (!allowed.has(key)) throw new Error(`Invalid Harbor Tiles session options: unknown field "${key}"`); }
  const seed = options.seed === undefined ? 1 : options.seed;
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error("Invalid Harbor Tiles session options: seed must be an unsigned 32-bit integer");
  const stage = options.stage === undefined ? 1 : options.stage;
  if (!Number.isInteger(stage) || stage < 1 || stage > 99) throw new Error("Invalid Harbor Tiles session options: stage must be integer 1..99");
  const tokenSpend = options.tokenSpend === undefined ? 0 : options.tokenSpend;
  if (!Number.isInteger(tokenSpend) || tokenSpend < 0 || tokenSpend > 1000000) throw new Error("Invalid Harbor Tiles session options: tokenSpend must be an integer from 0 to 1000000");
  let leaderboard = [];
  if (options.leaderboard !== undefined) {
    const parsed = Array.isArray(options.leaderboard) ? parseLeaderboard(JSON.stringify(options.leaderboard)) : parseLeaderboard(options.leaderboard);
    if (!parsed.ok) throw new Error(`Invalid Harbor Tiles session options: ${parsed.error}`);
    leaderboard = parsed.leaderboard;
  }

  const state = { version: HARBOR_SESSION_VERSION, mode: "ready", tokenSpend, seed: seed >>> 0, stage, elapsedMs: 0, accumulatorMs: 0, stepCount: 0, scoreRecorded: false, leaderboard, game: createHarborGame({ seed: seed >>> 0, stage }) };
  function syncMode() { state.mode = toMode(state.game.status); }
  function snapshot() {
    const snap = getHarborSnapshot(state.game);
    return { version: state.version, mode: state.mode, tokenSpend: state.tokenSpend, seed: state.seed, stage: state.stage, elapsedMs: state.elapsedMs, accumulatorMs: state.accumulatorMs, stepCount: state.stepCount, scoreRecorded: state.scoreRecorded, leaderboard: clone(state.leaderboard), game: clone(state.game), snapshot: snap.ok ? snap.snapshot : null };
  }
  function wrap(result) { if (result.ok) { state.game = result.state; syncMode(); } return { ok: result.ok, code: result.code, error: result.error, state: snapshot() }; }

  return {
    start() { return wrap(startHarborGame(state.game)); },
    pause() { return wrap(pauseHarborGame(state.game)); },
    resume() { return wrap(resumeHarborGame(state.game)); },
    moveCursor(dx, dy) { return wrap(moveHarborCursor(state.game, dx, dy)); },
    rotate(x, y) { return wrap(rotateHarborTile(state.game, x, y)); },
    swap(ax, ay, bx, by) { return wrap(swapHarborTiles(state.game, ax, ay, bx, by)); },
    undo() { return wrap(undoHarborMove(state.game)); },
    restart(options2 = {}) {
      if (!isPlainObject(options2)) return { ok: false, code: "invalid-options", error: "options: expected a plain object", state: snapshot() };
      const allowed2 = new Set(["seed", "stage"]); for (const key of Object.keys(options2)) { if (!allowed2.has(key)) return { ok: false, code: "invalid-options", error: `options.${key}: unknown field`, state: snapshot() }; }
      const nextSeed = options2.seed === undefined ? state.seed : options2.seed;
      const nextStage = options2.stage === undefined ? 1 : options2.stage;
      if (!Number.isInteger(nextSeed) || nextSeed < 0 || nextSeed > 4294967295) return { ok: false, code: "invalid-options", error: "options.seed: expected an unsigned 32-bit integer", state: snapshot() };
      if (!Number.isInteger(nextStage) || nextStage < 1 || nextStage > 99) return { ok: false, code: "invalid-options", error: "options.stage: expected integer 1..99", state: snapshot() };
      const result = restartHarborGame(state.game, { seed: nextSeed >>> 0 });
      if (result.ok) {
        // restartHarborGame always resets to stage 1; if a different stage requested, recreate.
        if (nextStage !== 1) { state.game = createHarborGame({ seed: nextSeed >>> 0, stage: nextStage }); }
        else { state.game = result.state; }
        state.seed = nextSeed >>> 0; state.stage = nextStage; state.elapsedMs = 0; state.accumulatorMs = 0; state.stepCount = 0; state.scoreRecorded = false; syncMode();
      }
      return { ok: result.ok, code: result.code, error: result.error, state: snapshot() };
    },
    step(dtMs) {
      if (!Number.isFinite(dtMs)) return { ok: false, code: "invalid-dt", error: "dtMs: expected finite number", dtMs: 0, ticks: 0, state: snapshot() };
      const clamped = clampDt(dtMs);
      state.elapsedMs += clamped;
      if (state.mode !== "playing") return { ok: false, code: "not-playing", error: "step: game not playing", dtMs: clamped, ticks: 0, state: snapshot() };
      state.accumulatorMs += clamped;
      let ticks = 0; let lastResult = null;
      while (state.accumulatorMs >= HARBOR_TICK_MS) {
        state.accumulatorMs -= HARBOR_TICK_MS;
        lastResult = stepHarborGame(state.game, HARBOR_TICK_MS);
        if (!lastResult.ok) break;
        state.game = lastResult.state; state.stepCount += 1; ticks += 1; syncMode();
        if (state.mode !== "playing") break;
      }
      return { ok: true, code: "ok", error: "", dtMs: clamped, ticks, events: lastResult ? lastResult.events : [], state: snapshot() };
    },
    recordScore(input = {}) {
      const tag = normalizeLeaderboardTag(input.tag);
      if (state.scoreRecorded) return { ok: false, code: "already-recorded", error: "Score already recorded for this run.", state: snapshot() };
      if (state.mode !== "gameover" && state.mode !== "won") return { ok: false, code: "not-finished", error: "Score can only be recorded after gameover or win.", state: snapshot() };
      const entry = { tag, score: state.game.score, elapsedMs: state.elapsedMs, seed: state.seed, stage: state.game.stage, won: state.mode === "won", moves: state.game.moves };
      const added = addLeaderboardEntry(state.leaderboard, entry);
      if (!added.ok) return { ok: false, code: "invalid-entry", error: added.error, state: snapshot() };
      state.leaderboard = added.leaderboard; state.scoreRecorded = true;
      return { ok: true, code: "ok", error: "", state: snapshot() };
    },
    getState() { return snapshot(); },
    getSerializableState() {
      return { version: state.version, mode: state.mode, tokenSpend: state.tokenSpend, seed: state.seed, stage: state.stage, elapsedMs: state.elapsedMs, accumulatorMs: state.accumulatorMs, stepCount: state.stepCount, scoreRecorded: state.scoreRecorded, leaderboard: clone(state.leaderboard), game: JSON.parse(serializeHarborState(state.game)) };
    },
    loadSerializableState(raw) {
      if (!isPlainObject(raw)) return { ok: false, code: "invalid-state", error: "state: expected plain object", state: snapshot() };
      const parsedGame = parseHarborState(JSON.stringify(raw.game));
      if (!parsedGame.ok) return { ok: false, code: "invalid-state", error: parsedGame.error, state: snapshot() };
      if (!HARBOR_SESSION_MODES.includes(raw.mode)) return { ok: false, code: "invalid-state", error: "mode: invalid", state: snapshot() };
      const lb = Array.isArray(raw.leaderboard) ? parseLeaderboard(JSON.stringify(raw.leaderboard)) : { ok: true, leaderboard: [] };
      if (!lb.ok) return { ok: false, code: "invalid-state", error: lb.error, state: snapshot() };
      state.version = HARBOR_SESSION_VERSION; state.mode = raw.mode; state.tokenSpend = Number.isInteger(raw.tokenSpend) ? raw.tokenSpend : state.tokenSpend;
      state.seed = (raw.seed >>> 0); state.stage = Number.isInteger(raw.stage) ? raw.stage : state.stage; state.elapsedMs = raw.elapsedMs|0; state.accumulatorMs = raw.accumulatorMs|0; state.stepCount = raw.stepCount|0;
      state.scoreRecorded = Boolean(raw.scoreRecorded); state.leaderboard = lb.leaderboard; state.game = parsedGame.state; syncMode();
      return { ok: true, code: "ok", error: "", state: snapshot() };
    }
  };
}
