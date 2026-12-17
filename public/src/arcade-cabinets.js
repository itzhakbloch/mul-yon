// Arcade cabinet registry and local high-score/token store.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or timers.
// Cabinet metadata is declarative and uses only original, trademark-free names.

export const ARCADE_CABINETS_VERSION = 1;
export const ARCADE_STORE_VERSION = 1;
export const ARCADE_GAME_IDS = Object.freeze(["snake", "maze-chase", "paddle-ball", "star-drift"]);
export const ARCADE_CONTROL_IDS = Object.freeze(["stick", "button-a", "button-b", "start"]);
export const ARCADE_TOKEN_REASONS = Object.freeze([
  "starter-grant",
  "cabinet-play",
  "high-score-reward",
  "prize-redemption",
  "refund"
]);
export const MAX_ARCADE_CABINETS = 16;
export const DEFAULT_LEADERBOARD_SIZE = 5;
export const MAX_LEADERBOARD_SIZE = 10;
export const MAX_ARCADE_SCORE = 1000000;
export const MAX_TOTAL_SCORES = MAX_ARCADE_CABINETS * MAX_LEADERBOARD_SIZE;
export const MAX_TOKEN_EVENTS = 32;
export const MAX_TOKEN_BALANCE = 999999;
export const MAX_TOKEN_EVENT_AMOUNT = 100000;
export const DEFAULT_STARTER_TOKENS = 20;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INITIALS_PATTERN = /^[A-Z0-9]{3}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const EARN_REASONS = new Set(["starter-grant", "high-score-reward", "refund"]);
const SPEND_REASONS = new Set(["cabinet-play", "prize-redemption"]);

const REGISTRY_KEYS = new Set(["version", "cabinets"]);
const CABINET_KEYS = new Set([
  "cabinetId",
  "gameId",
  "name",
  "marquee",
  "tokenCost",
  "rewardCapTokens",
  "maxScore",
  "leaderboardSize",
  "controls"
]);
const STORE_KEYS = new Set(["version", "tokenBalance", "scores", "tokenEvents"]);
const SCORE_KEYS = new Set(["cabinetId", "score", "initials", "achievedAtMs"]);
const TOKEN_EVENT_KEYS = new Set(["kind", "amount", "reason", "atMs"]);
const CREATE_OPTION_KEYS = new Set(["tokenBalance"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function isId(value) {
  return typeof value === "string" && value.length <= 48 && ID_PATTERN.test(value);
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function checkKeys(value, allowed, label, errors, optional = null) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (optional?.has(key)) continue;
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function validateCabinet(cabinet, index, seenCabinetIds, errors) {
  const label = `registry.cabinets[${index}]`;
  if (!isPlainObject(cabinet)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(cabinet, CABINET_KEYS, label, errors);
  if (!isId(cabinet.cabinetId)) {
    errors.push(`${label}.cabinetId: expected a kebab-case identifier`);
  } else {
    if (seenCabinetIds.has(cabinet.cabinetId)) errors.push(`${label}.cabinetId: duplicate cabinet "${cabinet.cabinetId}"`);
    seenCabinetIds.add(cabinet.cabinetId);
  }
  if (!ARCADE_GAME_IDS.includes(cabinet.gameId)) errors.push(`${label}.gameId: expected one of ${ARCADE_GAME_IDS.join(", ")}`);
  if (!isBoundedText(cabinet.name, 2, 60)) errors.push(`${label}.name: expected 2-60 printable characters`);
  if (!isBoundedText(cabinet.marquee, 2, 24)) errors.push(`${label}.marquee: expected 2-24 printable characters`);
  if (!Number.isInteger(cabinet.tokenCost) || cabinet.tokenCost < 1 || cabinet.tokenCost > MAX_TOKEN_EVENT_AMOUNT) {
    errors.push(`${label}.tokenCost: expected an integer from 1 to ${MAX_TOKEN_EVENT_AMOUNT}`);
  }
  if (!Number.isInteger(cabinet.rewardCapTokens) || cabinet.rewardCapTokens < 0 || cabinet.rewardCapTokens > MAX_TOKEN_BALANCE) {
    errors.push(`${label}.rewardCapTokens: expected an integer from 0 to ${MAX_TOKEN_BALANCE}`);
  }
  if (!Number.isInteger(cabinet.maxScore) || cabinet.maxScore < 1 || cabinet.maxScore > MAX_ARCADE_SCORE) {
    errors.push(`${label}.maxScore: expected an integer from 1 to ${MAX_ARCADE_SCORE}`);
  }
  if (!Number.isInteger(cabinet.leaderboardSize) || cabinet.leaderboardSize < 1 || cabinet.leaderboardSize > MAX_LEADERBOARD_SIZE) {
    errors.push(`${label}.leaderboardSize: expected an integer from 1 to ${MAX_LEADERBOARD_SIZE}`);
  }
  if (!Array.isArray(cabinet.controls)) {
    errors.push(`${label}.controls: expected an array`);
  } else {
    if (cabinet.controls.length === 0) errors.push(`${label}.controls: expected at least one control`);
    if (cabinet.controls.length > ARCADE_CONTROL_IDS.length) {
      errors.push(`${label}.controls: at most ${ARCADE_CONTROL_IDS.length} controls are allowed`);
    }
    const seenControls = new Set();
    for (const control of cabinet.controls) {
      if (!ARCADE_CONTROL_IDS.includes(control)) {
        errors.push(`${label}.controls: expected one of ${ARCADE_CONTROL_IDS.join(", ")}`);
      } else if (seenControls.has(control)) {
        errors.push(`${label}.controls: duplicate control "${control}"`);
      }
      seenControls.add(control);
    }
  }
}

export function validateArcadeCabinetRegistry(registry) {
  const errors = [];
  if (!isPlainObject(registry)) return ["registry: expected a plain object"];
  checkKeys(registry, REGISTRY_KEYS, "registry", errors);
  if (registry.version !== ARCADE_CABINETS_VERSION) {
    errors.push(`registry.version: expected ${ARCADE_CABINETS_VERSION}`);
  }
  if (!Array.isArray(registry.cabinets)) {
    errors.push("registry.cabinets: expected an array");
    return errors;
  }
  if (registry.cabinets.length > MAX_ARCADE_CABINETS) {
    errors.push(`registry.cabinets: at most ${MAX_ARCADE_CABINETS} cabinets are allowed`);
  }
  const seenCabinetIds = new Set();
  for (let index = 0; index < registry.cabinets.length; index += 1) {
    validateCabinet(registry.cabinets[index], index, seenCabinetIds, errors);
  }
  return errors;
}

function validateScoreEntry(score, label, errors) {
  if (!isPlainObject(score)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(score, SCORE_KEYS, label, errors);
  if (!isId(score.cabinetId)) errors.push(`${label}.cabinetId: expected a kebab-case identifier`);
  if (!Number.isInteger(score.score) || score.score < 0 || score.score > MAX_ARCADE_SCORE) {
    errors.push(`${label}.score: expected an integer from 0 to ${MAX_ARCADE_SCORE}`);
  }
  if (typeof score.initials !== "string" || !INITIALS_PATTERN.test(score.initials)) {
    errors.push(`${label}.initials: expected exactly 3 uppercase letters or digits`);
  }
  if (!isTimestamp(score.achievedAtMs)) errors.push(`${label}.achievedAtMs: expected a non-negative integer timestamp`);
}

function validateTokenEvent(event, label, errors) {
  if (!isPlainObject(event)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(event, TOKEN_EVENT_KEYS, label, errors);
  const kindValid = event.kind === "earn" || event.kind === "spend";
  if (!kindValid) errors.push(`${label}.kind: expected earn or spend`);
  if (!Number.isInteger(event.amount) || event.amount < 1 || event.amount > MAX_TOKEN_EVENT_AMOUNT) {
    errors.push(`${label}.amount: expected an integer from 1 to ${MAX_TOKEN_EVENT_AMOUNT}`);
  }
  if (!ARCADE_TOKEN_REASONS.includes(event.reason)) {
    errors.push(`${label}.reason: expected one of ${ARCADE_TOKEN_REASONS.join(", ")}`);
  } else if (kindValid) {
    const allowed = event.kind === "earn" ? EARN_REASONS : SPEND_REASONS;
    if (!allowed.has(event.reason)) errors.push(`${label}.reason: "${event.reason}" is not valid for ${event.kind}`);
  }
  if (!isTimestamp(event.atMs)) errors.push(`${label}.atMs: expected a non-negative integer timestamp`);
}

function sameScore(first, second) {
  return (
    first.cabinetId === second.cabinetId &&
    first.score === second.score &&
    first.initials === second.initials &&
    first.achievedAtMs === second.achievedAtMs
  );
}

function compareScores(first, second) {
  if (first.score !== second.score) return second.score - first.score;
  if (first.achievedAtMs !== second.achievedAtMs) return first.achievedAtMs - second.achievedAtMs;
  return first.initials < second.initials ? -1 : first.initials > second.initials ? 1 : 0;
}

export function validateArcadeScoreStore(store) {
  const errors = [];
  if (!isPlainObject(store)) return ["store: expected a plain object"];
  checkKeys(store, STORE_KEYS, "store", errors);
  if (store.version !== ARCADE_STORE_VERSION) errors.push(`store.version: expected ${ARCADE_STORE_VERSION}`);
  if (!Number.isInteger(store.tokenBalance) || store.tokenBalance < 0 || store.tokenBalance > MAX_TOKEN_BALANCE) {
    errors.push(`store.tokenBalance: expected an integer from 0 to ${MAX_TOKEN_BALANCE}`);
  }
  if (!Array.isArray(store.scores)) {
    errors.push("store.scores: expected an array");
  } else {
    if (store.scores.length > MAX_TOTAL_SCORES) errors.push(`store.scores: at most ${MAX_TOTAL_SCORES} scores are allowed`);
    const seen = new Set();
    for (let index = 0; index < store.scores.length; index += 1) {
      const label = `store.scores[${index}]`;
      validateScoreEntry(store.scores[index], label, errors);
      const score = store.scores[index];
      if (!isPlainObject(score)) continue;
      const key = `${score.cabinetId}|${score.score}|${score.initials}|${score.achievedAtMs}`;
      if (seen.has(key)) errors.push(`${label}: duplicate score entry`);
      seen.add(key);
    }
  }
  if (!Array.isArray(store.tokenEvents)) {
    errors.push("store.tokenEvents: expected an array");
  } else {
    if (store.tokenEvents.length > MAX_TOKEN_EVENTS) errors.push(`store.tokenEvents: at most ${MAX_TOKEN_EVENTS} events are allowed`);
    for (let index = 0; index < store.tokenEvents.length; index += 1) {
      validateTokenEvent(store.tokenEvents[index], `store.tokenEvents[${index}]`, errors);
    }
  }
  return errors;
}

export function createArcadeScoreStore(options = {}) {
  const tokenBalance = isPlainObject(options) && "tokenBalance" in options ? options.tokenBalance : DEFAULT_STARTER_TOKENS;
  const errors = [];
  if (!isPlainObject(options)) {
    errors.push("options: expected a plain object");
  } else {
    checkKeys(options, CREATE_OPTION_KEYS, "options", errors, CREATE_OPTION_KEYS);
  }
  if (!Number.isInteger(tokenBalance) || tokenBalance < 0 || tokenBalance > MAX_TOKEN_BALANCE) {
    errors.push(`tokenBalance: expected an integer from 0 to ${MAX_TOKEN_BALANCE}`);
  }
  if (errors.length) throw new Error(`Invalid arcade store options: ${errors.join("; ")}`);
  return { version: ARCADE_STORE_VERSION, tokenBalance, scores: [], tokenEvents: [] };
}

export function parseArcadeCabinetRegistry(raw) {
  const empty = { version: ARCADE_CABINETS_VERSION, cabinets: [] };
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (validateArcadeCabinetRegistry(data).length) return empty;
  return structuredClone(data);
}

export function serializeArcadeCabinetRegistry(registry) {
  const errors = validateArcadeCabinetRegistry(registry);
  if (errors.length) throw new Error(`Invalid arcade cabinet registry: ${errors.join("; ")}`);
  return JSON.stringify(registry);
}

export function parseArcadeScoreStore(raw) {
  const fallback = createArcadeScoreStore();
  if (typeof raw !== "string" || raw.trim() === "") return fallback;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return fallback;
  }
  if (!isPlainObject(data) || data.version !== ARCADE_STORE_VERSION) return fallback;
  const tokenBalance =
    Number.isInteger(data.tokenBalance) && data.tokenBalance >= 0 && data.tokenBalance <= MAX_TOKEN_BALANCE
      ? data.tokenBalance
      : 0;
  const scores = [];
  const seenScores = new Set();
  if (Array.isArray(data.scores)) {
    for (const candidate of data.scores) {
      if (scores.length >= MAX_TOTAL_SCORES) break;
      if (validateScoreEntryErrors(candidate).length) continue;
      const key = `${candidate.cabinetId}|${candidate.score}|${candidate.initials}|${candidate.achievedAtMs}`;
      if (seenScores.has(key)) continue;
      seenScores.add(key);
      scores.push({
        cabinetId: candidate.cabinetId,
        score: candidate.score,
        initials: candidate.initials,
        achievedAtMs: candidate.achievedAtMs
      });
    }
  }
  const tokenEvents = [];
  if (Array.isArray(data.tokenEvents)) {
    for (const candidate of data.tokenEvents) {
      if (validateTokenEventErrors(candidate).length) continue;
      tokenEvents.push({ kind: candidate.kind, amount: candidate.amount, reason: candidate.reason, atMs: candidate.atMs });
    }
  }
  return {
    version: ARCADE_STORE_VERSION,
    tokenBalance,
    scores,
    tokenEvents: tokenEvents.slice(-MAX_TOKEN_EVENTS)
  };
}

function validateScoreEntryErrors(score) {
  const errors = [];
  validateScoreEntry(score, "score", errors);
  return errors;
}

function validateTokenEventErrors(event) {
  const errors = [];
  validateTokenEvent(event, "event", errors);
  return errors;
}

export function serializeArcadeScoreStore(store) {
  const errors = validateArcadeScoreStore(store);
  if (errors.length) throw new Error(`Invalid arcade score store: ${errors.join("; ")}`);
  return JSON.stringify(store);
}

export function getArcadeCabinet(registry, cabinetId) {
  if (!isPlainObject(registry) || !Array.isArray(registry.cabinets)) return null;
  const cabinet = registry.cabinets.find(entry => isPlainObject(entry) && entry.cabinetId === cabinetId);
  return cabinet ? structuredClone(cabinet) : null;
}

export function getArcadeHighScores(store, cabinetId) {
  if (!isPlainObject(store) || !Array.isArray(store.scores) || !isId(cabinetId)) return [];
  return store.scores
    .filter(score => isPlainObject(score) && score.cabinetId === cabinetId)
    .sort(compareScores)
    .map(score => structuredClone(score));
}

export function describeArcadeCabinetRegistry(registry) {
  const errors = validateArcadeCabinetRegistry(registry);
  if (errors.length) return `Arcade cabinet registry unavailable: ${errors[0]}`;
  const gameCount = new Set(registry.cabinets.map(cabinet => cabinet.gameId)).size;
  return `Arcade cabinet registry: ${registry.cabinets.length} cabinet(s) across ${gameCount} game(s).`;
}

export function describeArcadeScoreStore(store) {
  const errors = validateArcadeScoreStore(store);
  if (errors.length) return `Arcade score store unavailable: ${errors[0]}`;
  const cabinetCount = new Set(store.scores.map(score => score.cabinetId)).size;
  return `Arcade score store: ${store.tokenBalance} token(s), ${store.scores.length} score(s) across ${cabinetCount} cabinet(s), ${store.tokenEvents.length} token event(s).`;
}

function scoreFailure(code, error) {
  return { ok: false, code, error, rank: null, store: null };
}

export function recordArcadeHighScore(store, registry, entry) {
  const storeErrors = validateArcadeScoreStore(store);
  if (storeErrors.length) return scoreFailure("invalid-store", storeErrors[0]);
  const registryErrors = validateArcadeCabinetRegistry(registry);
  if (registryErrors.length) return scoreFailure("invalid-registry", registryErrors[0]);
  const entryErrors = [];
  validateScoreEntry(entry, "entry", entryErrors);
  if (entryErrors.length) return scoreFailure("invalid-entry", entryErrors[0]);
  const cabinet = registry.cabinets.find(candidate => candidate.cabinetId === entry.cabinetId);
  if (!cabinet) return scoreFailure("unknown-cabinet", `Cabinet "${entry.cabinetId}" was not found.`);
  if (entry.score > cabinet.maxScore) {
    return scoreFailure("score-limit", `Score exceeds the ${cabinet.maxScore} limit of ${cabinet.cabinetId}.`);
  }
  const candidate = {
    cabinetId: entry.cabinetId,
    score: entry.score,
    initials: entry.initials,
    achievedAtMs: entry.achievedAtMs
  };
  const existing = store.scores.filter(score => score.cabinetId === cabinet.cabinetId);
  if (existing.some(score => sameScore(score, candidate))) {
    return scoreFailure("duplicate-score", "That score entry already exists.");
  }
  const board = [...existing, candidate].sort(compareScores).slice(0, cabinet.leaderboardSize);
  const rank = board.findIndex(score => sameScore(score, candidate));
  const nextStore = {
    version: ARCADE_STORE_VERSION,
    tokenBalance: store.tokenBalance,
    scores: [...store.scores.filter(score => score.cabinetId !== cabinet.cabinetId), ...board],
    tokenEvents: store.tokenEvents.map(event => ({ ...event }))
  };
  if (rank === -1) return { ok: true, code: "not-ranked", error: "", rank: null, store: nextStore };
  return { ok: true, code: "ranked", error: "", rank: rank + 1, store: nextStore };
}

function tokenFailure(code, error) {
  return { ok: false, code, error, balance: null, store: null };
}

export function applyArcadeTokenEvent(store, event) {
  const storeErrors = validateArcadeScoreStore(store);
  if (storeErrors.length) return tokenFailure("invalid-store", storeErrors[0]);
  const eventErrors = [];
  validateTokenEvent(event, "event", eventErrors);
  if (eventErrors.length) return tokenFailure("invalid-event", eventErrors[0]);
  if (event.kind === "spend" && event.amount > store.tokenBalance) {
    return tokenFailure("insufficient-tokens", `Cannot spend ${event.amount} token(s) from a balance of ${store.tokenBalance}.`);
  }
  if (event.kind === "earn" && store.tokenBalance + event.amount > MAX_TOKEN_BALANCE) {
    return tokenFailure("token-limit", `Balance cannot exceed ${MAX_TOKEN_BALANCE} tokens.`);
  }
  const balance = event.kind === "earn" ? store.tokenBalance + event.amount : store.tokenBalance - event.amount;
  const nextStore = {
    version: ARCADE_STORE_VERSION,
    tokenBalance: balance,
    scores: store.scores.map(score => ({ ...score })),
    tokenEvents: [...store.tokenEvents.map(entry => ({ ...entry })), {
      kind: event.kind,
      amount: event.amount,
      reason: event.reason,
      atMs: event.atMs
    }].slice(-MAX_TOKEN_EVENTS)
  };
  return { ok: true, code: "applied", error: "", balance, store: nextStore };
}
