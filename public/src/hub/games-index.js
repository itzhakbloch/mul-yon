import { isSafeRelativeHref } from "./hub-router.js";

export const GAMES_INDEX_VERSION = 2;

export const GAME_LAUNCH_MODES = Object.freeze(["standalone", "in-world"]);
export const GAME_STATUSES = Object.freeze(["ready", "preview"]);

const GAMES = Object.freeze([
  Object.freeze({
    id: "grid-viper",
    titleEn: "Grid Viper",
    descriptionEn: "Classic deterministic grid snake — launches directly in 2D.",
    status: "ready",
    launchMode: "standalone",
    launchModes: Object.freeze(["standalone"]),
    route: "#games/grid-viper",
    entryTarget: "./games/grid-viper.html",
    worldEntryRoute: null,
    tags: Object.freeze(["arcade", "snake", "standalone"]),
    supportsLocalHighScores: true,
    highScoreCap: 10
  }),
  Object.freeze({
    id: "neon-alley",
    titleEn: "Neon Alley",
    descriptionEn: "Deterministic 2D maze-chase courier run — launches directly in 2D.",
    status: "ready",
    launchMode: "standalone",
    launchModes: Object.freeze(["standalone"]),
    route: "#games/neon-alley",
    entryTarget: "./games/neon-alley.html",
    worldEntryRoute: null,
    tags: Object.freeze(["arcade", "maze", "standalone"]),
    supportsLocalHighScores: true,
    highScoreCap: 10
  }),
  Object.freeze({
    id: "court-rally",
    titleEn: "Court Rally",
    descriptionEn: "Original deterministic paddle-and-ball harmonic bounce arena — launches directly in 2D.",
    status: "ready",
    launchMode: "standalone",
    launchModes: Object.freeze(["standalone"]),
    route: "#games/court-rally",
    entryTarget: "./games/court-rally.html",
    worldEntryRoute: null,
    tags: Object.freeze(["arcade", "rally", "standalone"]),
    supportsLocalHighScores: true,
    highScoreCap: 10
  }),
  Object.freeze({
    id: "signal-bastion",
    titleEn: "Signal Bastion",
    descriptionEn: "Original deterministic abstract space defense — launches directly in 2D.",
    status: "ready",
    launchMode: "standalone",
    launchModes: Object.freeze(["standalone"]),
    route: "#games/signal-bastion",
    entryTarget: "./games/signal-bastion.html",
    worldEntryRoute: null,
    tags: Object.freeze(["arcade", "defense", "standalone"]),
    supportsLocalHighScores: true,
    highScoreCap: 10
  }),
  Object.freeze({
    id: "harbor-tiles",
    titleEn: "Harbor Tiles",
    descriptionEn: "Original deterministic signal-route tile puzzle — launches directly in 2D.",
    status: "ready",
    launchMode: "standalone",
    launchModes: Object.freeze(["standalone"]),
    route: "#games/harbor-tiles",
    entryTarget: "./games/harbor-tiles.html",
    worldEntryRoute: null,
    tags: Object.freeze(["arcade", "puzzle", "standalone"]),
    supportsLocalHighScores: true,
    highScoreCap: 10
  })
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function cloneGame(game) {
  return {
    ...game,
    launchModes: Array.isArray(game.launchModes) ? [...game.launchModes] : [],
    tags: Array.isArray(game.tags) ? [...game.tags] : []
  };
}

export function listGames() {
  return GAMES.map(cloneGame);
}

export function getGameById(id) {
  if (typeof id !== "string") return null;
  const found = GAMES.find((g) => g.id === id);
  return found ? cloneGame(found) : null;
}

export function filterGames(games, query = {}) {
  const list = Array.isArray(games) ? games : listGames();
  const text = normalizeText(query.text);
  const status = typeof query.status === "string" ? query.status : "all";
  const mode = typeof query.mode === "string" ? query.mode : "all";
  return list.filter((g) => {
    if (!isPlainObject(g)) return false;
    if (status !== "all" && g.status !== status) return false;
    if (mode !== "all" && (!Array.isArray(g.launchModes) || !g.launchModes.includes(mode))) return false;
    if (text) {
      const hay = [g.id, g.titleEn, g.descriptionEn, ...(Array.isArray(g.tags) ? g.tags : [])]
        .map(normalizeText).join(" ");
      if (!hay.includes(text)) return false;
    }
    return true;
  }).map(cloneGame);
}

export function validateGameEntry(game) {
  const errors = [];
  if (!isPlainObject(game)) return ["game: expected plain object"];
  if (typeof game.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game.id)) errors.push("game.id: invalid");
  if (typeof game.titleEn !== "string" || !game.titleEn.trim()) errors.push("game.titleEn: required");
  if (!GAME_STATUSES.includes(game.status)) errors.push("game.status: invalid");
  if (!Array.isArray(game.launchModes) || game.launchModes.length === 0 || game.launchModes.some((m) => !GAME_LAUNCH_MODES.includes(m))) {
    errors.push("game.launchModes: invalid");
  }
  if (game.launchMode !== undefined && !GAME_LAUNCH_MODES.includes(game.launchMode)) {
    errors.push("game.launchMode: invalid");
  }
  if (game.launchMode === "standalone") {
    if (typeof game.entryTarget !== "string" || !isSafeRelativeHref(game.entryTarget) || game.entryTarget.startsWith("#")) {
      errors.push("game.entryTarget: standalone games require a safe relative page path");
    } else if (/index\.html(\?|$|#)/.test(game.entryTarget)) {
      errors.push("game.entryTarget: standalone games must not redirect to index.html");
    }
    if (game.worldEntryRoute !== null && game.worldEntryRoute !== undefined) {
      errors.push("game.worldEntryRoute: standalone games must not link to the 3D world");
    }
  }
  if (typeof game.supportsLocalHighScores !== "boolean") errors.push("game.supportsLocalHighScores: boolean required");
  if (!Number.isInteger(game.highScoreCap) || game.highScoreCap < 1 || game.highScoreCap > 100) errors.push("game.highScoreCap: invalid");
  return errors;
}

export function validateGamesIndex(games = GAMES) {
  const errors = [];
  if (!Array.isArray(games)) return ["games: expected array"];
  const seen = new Set();
  for (let i = 0; i < games.length; i += 1) {
    for (const err of validateGameEntry(games[i])) errors.push(`games[${i}]: ${err}`);
    if (isPlainObject(games[i])) {
      if (seen.has(games[i].id)) errors.push(`games[${i}].id: duplicate ${games[i].id}`);
      seen.add(games[i].id);
    }
  }
  return errors;
}

// ---- Local high-score leaderboard schema (non-PII nickname tag, deterministic sorting, bounded cap) ----

const NICKNAME_PATTERN = /^[A-Za-z0-9_\-]{1,16}$/;

export function normalizeNicknameTag(value) {
  if (typeof value !== "string") return "GUEST";
  const trimmed = value.trim();
  if (!trimmed) return "GUEST";
  if (!NICKNAME_PATTERN.test(trimmed)) return "GUEST";
  return trimmed.toUpperCase().slice(0, 16);
}

export function validateScoreEntry(entry) {
  const errors = [];
  if (!isPlainObject(entry)) return ["score: expected plain object"];
  if (typeof entry.gameId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.gameId)) errors.push("score.gameId: invalid");
  if (!Number.isInteger(entry.score) || entry.score < 0 || entry.score > 1000000) errors.push("score.score: invalid");
  if (typeof entry.nickname !== "string" || !NICKNAME_PATTERN.test(entry.nickname)) errors.push("score.nickname: invalid");
  if (!Number.isInteger(entry.achievedAtMs) || entry.achievedAtMs < 0) errors.push("score.achievedAtMs: invalid");
  for (const bad of ["email", "phone", "address", "fullName", "realName"]) {
    if (bad in entry) errors.push(`score.${bad}: forbidden field`);
  }
  return errors;
}

function compareScores(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (a.achievedAtMs !== b.achievedAtMs) return a.achievedAtMs - b.achievedAtMs;
  if (a.nickname < b.nickname) return -1;
  if (a.nickname > b.nickname) return 1;
  return 0;
}

export function createEmptyScoreBoard() {
  return Object.freeze({ version: 1, entries: Object.freeze([]) });
}

function cloneBoard(board) {
  const base = isPlainObject(board) && Array.isArray(board.entries) ? board.entries : [];
  return { version: 1, entries: base.map((e) => ({ ...e })) };
}

export function recordHighScore(board, entry, options = {}) {
  const cap = Number.isInteger(options.cap) && options.cap >= 1 && options.cap <= 100 ? options.cap : 10;
  if (isPlainObject(entry)) {
    for (const bad of ["email", "phone", "address", "fullName", "realName"]) {
      if (bad in entry) return { ok: false, error: `score.${bad}: forbidden field`, board: cloneBoard(board) };
    }
  }
  const gameId = isPlainObject(entry) ? entry.gameId : null;
  const normalized = {
    gameId: typeof gameId === "string" ? gameId : "",
    score: isPlainObject(entry) ? entry.score : NaN,
    nickname: normalizeNicknameTag(isPlainObject(entry) ? entry.nickname : ""),
    achievedAtMs: isPlainObject(entry) ? entry.achievedAtMs : NaN
  };
  const errors = validateScoreEntry(normalized);
  if (errors.length) return { ok: false, error: errors[0], board: cloneBoard(board) };

  const next = cloneBoard(board);
  next.entries.push(normalized);
  const byGame = new Map();
  for (const e of next.entries) {
    const list = byGame.get(e.gameId) || [];
    list.push(e);
    byGame.set(e.gameId, list);
  }
  const merged = [];
  for (const [, list] of byGame.entries()) {
    list.sort(compareScores);
    merged.push(...list.slice(0, cap));
  }
  merged.sort((a, b) => (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : compareScores(a, b)));
  next.entries = merged;
  const rank = merged.filter((e) => e.gameId === normalized.gameId).findIndex((e) =>
    e.score === normalized.score && e.achievedAtMs === normalized.achievedAtMs && e.nickname === normalized.nickname
  );
  return { ok: true, error: null, rank: rank >= 0 ? rank + 1 : null, board: next };
}

export function getHighScores(board, gameId, limit = 10) {
  const base = isPlainObject(board) && Array.isArray(board.entries) ? board.entries : [];
  const cap = Number.isInteger(limit) && limit >= 1 ? Math.min(limit, 100) : 10;
  return base
    .filter((e) => isPlainObject(e) && e.gameId === gameId)
    .slice()
    .sort(compareScores)
    .slice(0, cap)
    .map((e) => ({ ...e }));
}

export function serializeScoreBoard(board) {
  return JSON.stringify(cloneBoard(board));
}

export function parseScoreBoard(raw) {
  if (typeof raw !== "string" || !raw.trim()) return cloneBoard(createEmptyScoreBoard());
  try {
    const data = JSON.parse(raw);
    if (!isPlainObject(data) || !Array.isArray(data.entries)) return cloneBoard(createEmptyScoreBoard());
    const entries = [];
    for (const item of data.entries) {
      if (!isPlainObject(item)) continue;
      const normalized = {
        gameId: item.gameId,
        score: item.score,
        nickname: typeof item.nickname === "string" ? item.nickname : "GUEST",
        achievedAtMs: item.achievedAtMs
      };
      if (validateScoreEntry(normalized).length === 0) entries.push(normalized);
      if (entries.length >= 500) break;
    }
    return { version: 1, entries };
  } catch {
    return cloneBoard(createEmptyScoreBoard());
  }
}
