export const GAMES_INDEX_VERSION = 1;

export const GAME_LAUNCH_MODES = Object.freeze(["standalone", "in-world"]);
export const GAME_STATUSES = Object.freeze(["ready", "preview", "planned"]);

const GAMES = Object.freeze([
  Object.freeze({
    id: "grid-viper",
    titleHe: "גריד וייפר",
    titleEn: "Grid Viper",
    descriptionHe: "משחק ארקייד מקורי בסגנון נחש — מהיר, נקי וממכר.",
    descriptionEn: "An original snake-style arcade game — fast, clean, and catchy.",
    status: "ready",
    launchModes: Object.freeze(["in-world"]),
    route: "#games/grid-viper",
    worldEntryRoute: "./index.html?world=atlantic-ave",
    tags: Object.freeze(["arcade", "reflex", "original"]),
    supportsLocalHighScores: true,
    highScoreCap: 10,
    isDemo: false
  }),
  Object.freeze({
    id: "harbor-runner",
    titleHe: "רץ הנמל",
    titleEn: "Harbor Runner",
    descriptionHe: "ריצת מסלול קצרה לאורך המזח (בקרוב).",
    descriptionEn: "A short lane-run along the harbor (coming soon).",
    status: "planned",
    launchModes: Object.freeze(["standalone"]),
    route: "#games/harbor-runner",
    worldEntryRoute: null,
    tags: Object.freeze(["runner", "casual"]),
    supportsLocalHighScores: true,
    highScoreCap: 10,
    isDemo: false
  }),
  Object.freeze({
    id: "skyline-puzzle",
    titleHe: "פאזל קו הרקיע",
    titleEn: "Skyline Puzzle",
    descriptionHe: "פאזל הרכבת שכונה רגוע (בקרוב).",
    descriptionEn: "A calm neighborhood-assembly puzzle (coming soon).",
    status: "planned",
    launchModes: Object.freeze(["standalone"]),
    route: "#games/skyline-puzzle",
    worldEntryRoute: null,
    tags: Object.freeze(["puzzle", "calm"]),
    supportsLocalHighScores: false,
    highScoreCap: 10,
    isDemo: false
  })
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function listGames() {
  return GAMES.map((g) => ({ ...g, launchModes: [...g.launchModes], tags: [...g.tags] }));
}

export function getGameById(id) {
  if (typeof id !== "string") return null;
  const found = GAMES.find((g) => g.id === id);
  return found ? { ...found, launchModes: [...found.launchModes], tags: [...found.tags] } : null;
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
      const hay = [g.id, g.titleHe, g.titleEn, g.descriptionHe, g.descriptionEn, ...(Array.isArray(g.tags) ? g.tags : [])]
        .map(normalizeText).join(" ");
      if (!hay.includes(text)) return false;
    }
    return true;
  }).map((g) => ({ ...g, launchModes: Array.isArray(g.launchModes) ? [...g.launchModes] : [], tags: Array.isArray(g.tags) ? [...g.tags] : [] }));
}

export function validateGameEntry(game) {
  const errors = [];
  if (!isPlainObject(game)) return ["game: expected plain object"];
  if (typeof game.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(game.id)) errors.push("game.id: invalid");
  if (typeof game.titleHe !== "string" || !game.titleHe.trim()) errors.push("game.titleHe: required");
  if (typeof game.titleEn !== "string" || !game.titleEn.trim()) errors.push("game.titleEn: required");
  if (!GAME_STATUSES.includes(game.status)) errors.push("game.status: invalid");
  if (!Array.isArray(game.launchModes) || game.launchModes.length === 0 || game.launchModes.some((m) => !GAME_LAUNCH_MODES.includes(m))) {
    errors.push("game.launchModes: invalid");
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

const NICKNAME_PATTERN = /^[A-Za-z0-9_\-\u0590-\u05FF]{1,16}$/;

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
  // PII guard
  for (const bad of ["email", "phone", "address", "fullName", "realName"]) {
    if (bad in entry) errors.push(`score.${bad}: forbidden field`);
  }
  return errors;
}

function compareScores(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  if (a.achievedAtMs !== b.achievedAtMs) return a.achievedAtMs - b.achievedAtMs; // earlier first on tie
  if (a.nickname < b.nickname) return -1;
  if (a.nickname > b.nickname) return 1;
  return 0;
}

export function createEmptyScoreBoard() {
  return Object.freeze({ version: 1, entries: Object.freeze([]) });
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
  // keep only this game's cap (plus other games untouched)
  const byGame = new Map();
  for (const e of next.entries) {
    const list = byGame.get(e.gameId) || [];
    list.push(e);
    byGame.set(e.gameId, list);
  }
  const merged = [];
  for (const [gid, list] of byGame.entries()) {
    list.sort(compareScores);
    const limit = gid === normalized.gameId ? cap : cap;
    merged.push(...list.slice(0, limit));
  }
  merged.sort((a, b) => (a.gameId < b.gameId ? -1 : a.gameId > b.gameId ? 1 : compareScores(a, b)));
  next.entries = merged;
  const rank = merged.filter((e) => e.gameId === normalized.gameId).findIndex((e) =>
    e.score === normalized.score && e.achievedAtMs === normalized.achievedAtMs && e.nickname === normalized.nickname
  );
  return { ok: true, error: null, rank: rank >= 0 ? rank + 1 : null, board: next };
}

function cloneBoard(board) {
  const base = isPlainObject(board) && Array.isArray(board.entries) ? board.entries : [];
  return { version: 1, entries: base.map((e) => ({ ...e })) };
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
