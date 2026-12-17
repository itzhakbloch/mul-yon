import assert from "node:assert/strict";
import {
  ARCADE_CABINETS_VERSION,
  ARCADE_CONTROL_IDS,
  ARCADE_GAME_IDS,
  ARCADE_STORE_VERSION,
  ARCADE_TOKEN_REASONS,
  DEFAULT_LEADERBOARD_SIZE,
  DEFAULT_STARTER_TOKENS,
  MAX_ARCADE_CABINETS,
  MAX_ARCADE_SCORE,
  MAX_LEADERBOARD_SIZE,
  MAX_TOKEN_BALANCE,
  MAX_TOKEN_EVENTS,
  MAX_TOTAL_SCORES,
  applyArcadeTokenEvent,
  createArcadeScoreStore,
  describeArcadeCabinetRegistry,
  describeArcadeScoreStore,
  getArcadeCabinet,
  getArcadeHighScores,
  parseArcadeCabinetRegistry,
  parseArcadeScoreStore,
  recordArcadeHighScore,
  serializeArcadeCabinetRegistry,
  serializeArcadeScoreStore,
  validateArcadeCabinetRegistry,
  validateArcadeScoreStore
} from "../public/src/arcade-cabinets.js";

const clone = value => structuredClone(value);

const registry = {
  version: 1,
  cabinets: [
    {
      cabinetId: "sidewinder-cabinet",
      gameId: "snake",
      name: "Sidewinder",
      marquee: "SIDEWINDER",
      tokenCost: 1,
      rewardCapTokens: 5,
      maxScore: 5000,
      leaderboardSize: 3,
      controls: ["stick", "button-a"]
    },
    {
      cabinetId: "maze-runner-cabinet",
      gameId: "maze-chase",
      name: "Maze Runner",
      marquee: "MAZE RUNNER",
      tokenCost: 2,
      rewardCapTokens: 8,
      maxScore: 8000,
      leaderboardSize: 5,
      controls: ["stick"]
    },
    {
      cabinetId: "paddle-cabinet",
      gameId: "paddle-ball",
      name: "Paddle Club",
      marquee: "PADDLE CLUB",
      tokenCost: 1,
      rewardCapTokens: 4,
      maxScore: 3000,
      leaderboardSize: 10,
      controls: ["stick", "button-a", "start"]
    }
  ]
};

assert.equal(ARCADE_CABINETS_VERSION, 1);
assert.equal(ARCADE_STORE_VERSION, 1);
assert.equal(DEFAULT_LEADERBOARD_SIZE, 5);
assert.equal(DEFAULT_STARTER_TOKENS, 20);
assert.deepEqual([...ARCADE_GAME_IDS], ["snake", "maze-chase", "paddle-ball", "star-drift"]);
assert.deepEqual([...ARCADE_CONTROL_IDS], ["stick", "button-a", "button-b", "start"]);

// ---- Cabinet registry validation ----
assert.deepEqual(validateArcadeCabinetRegistry(registry), []);

const unknownRegistryField = clone(registry);
unknownRegistryField.currency = "tokens";
assert.ok(validateArcadeCabinetRegistry(unknownRegistryField).some(error => /unknown field/.test(error)));

const badRegistryVersion = clone(registry);
badRegistryVersion.version = 2;
assert.ok(validateArcadeCabinetRegistry(badRegistryVersion).some(error => /version/.test(error)));

assert.ok(validateArcadeCabinetRegistry({ ...clone(registry), cabinets: "none" }).some(error => /expected an array/.test(error)));
assert.ok(validateArcadeCabinetRegistry(null).length > 0);

const duplicateCabinet = clone(registry);
duplicateCabinet.cabinets.push(clone(duplicateCabinet.cabinets[0]));
assert.ok(validateArcadeCabinetRegistry(duplicateCabinet).some(error => /duplicate cabinet/.test(error)));

for (const mutate of [
  cabinet => { cabinet.extra = true; },
  cabinet => { cabinet.gameId = "not-a-game"; },
  cabinet => { cabinet.name = "x"; },
  cabinet => { cabinet.marquee = "x"; },
  cabinet => { cabinet.tokenCost = 0; },
  cabinet => { cabinet.rewardCapTokens = -1; },
  cabinet => { cabinet.maxScore = 0; },
  cabinet => { cabinet.leaderboardSize = 0; },
  cabinet => { cabinet.leaderboardSize = MAX_LEADERBOARD_SIZE + 1; },
  cabinet => { cabinet.controls = []; },
  cabinet => { cabinet.controls = ["joystick"]; },
  cabinet => { cabinet.controls = ["stick", "stick"]; }
]) {
  const bad = clone(registry);
  mutate(bad.cabinets[0]);
  assert.ok(validateArcadeCabinetRegistry(bad).length > 0);
}

const tooManyCabinets = {
  version: 1,
  cabinets: Array.from({ length: MAX_ARCADE_CABINETS + 1 }, (_, index) => ({
    cabinetId: `cabinet-${index}`,
    gameId: "snake",
    name: `Cabinet ${index}`,
    marquee: `CABINET ${index}`,
    tokenCost: 1,
    rewardCapTokens: 1,
    maxScore: 100,
    leaderboardSize: 1,
    controls: ["start"]
  }))
};
assert.ok(validateArcadeCabinetRegistry(tooManyCabinets).some(error => /at most 16 cabinets/.test(error)));

// ---- Registry parse / serialize / lookup / describe ----
const serializedRegistry = serializeArcadeCabinetRegistry(registry);
const parsedRegistry = parseArcadeCabinetRegistry(serializedRegistry);
assert.deepEqual(parsedRegistry, registry);
assert.notEqual(parsedRegistry, registry, "parsed registry must be detached");
parsedRegistry.cabinets[0].name = "Mutated";
assert.equal(parseArcadeCabinetRegistry(serializedRegistry).cabinets[0].name, "Sidewinder");
assert.deepEqual(parseArcadeCabinetRegistry("not json"), { version: 1, cabinets: [] });
assert.deepEqual(parseArcadeCabinetRegistry(JSON.stringify({ version: 9, cabinets: [] })), { version: 1, cabinets: [] });
assert.throws(() => serializeArcadeCabinetRegistry(unknownRegistryField), /Invalid arcade cabinet registry/);

const cabinet = getArcadeCabinet(registry, "maze-runner-cabinet");
assert.equal(cabinet.name, "Maze Runner");
cabinet.name = "Mutated";
assert.equal(getArcadeCabinet(registry, "maze-runner-cabinet").name, "Maze Runner");
assert.equal(getArcadeCabinet(registry, "missing-cabinet"), null);

assert.ok(describeArcadeCabinetRegistry(registry).includes("3 cabinet(s)"));
assert.ok(describeArcadeCabinetRegistry(registry).includes("3 game(s)"));
assert.ok(describeArcadeCabinetRegistry({}).includes("unavailable"));

// ---- Score store creation and validation ----
const store = createArcadeScoreStore({ tokenBalance: 20 });
assert.deepEqual(validateArcadeScoreStore(store), []);
assert.equal(store.tokenBalance, 20);
assert.equal(store.version, 1);
assert.deepEqual(store.scores, []);
assert.deepEqual(store.tokenEvents, []);
assert.equal(createArcadeScoreStore().tokenBalance, DEFAULT_STARTER_TOKENS);
assert.equal(createArcadeScoreStore({ tokenBalance: 0 }).tokenBalance, 0);
assert.throws(() => createArcadeScoreStore({ tokenBalance: -1 }), /Invalid arcade store options/);
assert.throws(() => createArcadeScoreStore({ tokenBalance: 1.5 }), /Invalid arcade store options/);
assert.throws(() => createArcadeScoreStore({ extra: true }), /Invalid arcade store options/);

const validScore = { cabinetId: "sidewinder-cabinet", score: 120, initials: "MIR", achievedAtMs: 1000 };
const validEvent = { kind: "earn", amount: 5, reason: "high-score-reward", atMs: 1000 };

const populatedStore = {
  version: 1,
  tokenBalance: 7,
  scores: [validScore],
  tokenEvents: [validEvent]
};
assert.deepEqual(validateArcadeScoreStore(populatedStore), []);

const unknownStoreField = clone(populatedStore);
unknownStoreField.extra = true;
assert.ok(validateArcadeScoreStore(unknownStoreField).some(error => /unknown field/.test(error)));

const badStoreVersion = clone(populatedStore);
badStoreVersion.version = 2;
assert.ok(validateArcadeScoreStore(badStoreVersion).some(error => /version/.test(error)));

for (const mutate of [
  candidate => { candidate.tokenBalance = -1; },
  candidate => { candidate.tokenBalance = MAX_TOKEN_BALANCE + 1; },
  candidate => { candidate.scores = "none"; },
  candidate => { candidate.scores[0].cabinetId = "Bad_Id"; },
  candidate => { candidate.scores[0].score = -1; },
  candidate => { candidate.scores[0].score = MAX_ARCADE_SCORE + 1; },
  candidate => { candidate.scores[0].initials = "mir"; },
  candidate => { candidate.scores[0].initials = "MIRI"; },
  candidate => { candidate.scores[0].achievedAtMs = -1; },
  candidate => { candidate.scores.push(clone(candidate.scores[0])); },
  candidate => { candidate.tokenEvents = "none"; },
  candidate => { candidate.tokenEvents[0].kind = "gift"; },
  candidate => { candidate.tokenEvents[0].amount = 0; },
  candidate => { candidate.tokenEvents[0].reason = "prize-draw"; },
  candidate => { candidate.tokenEvents[0].reason = "cabinet-play"; },
  candidate => { candidate.tokenEvents[0].atMs = -1; }
]) {
  const bad = clone(populatedStore);
  mutate(bad);
  assert.ok(validateArcadeScoreStore(bad).length > 0);
}

const tooManyScores = {
  version: 1,
  tokenBalance: 0,
  scores: Array.from({ length: MAX_TOTAL_SCORES + 1 }, (_, index) => ({
    cabinetId: `cabinet-${index}`,
    score: index,
    initials: "AAA",
    achievedAtMs: index
  })),
  tokenEvents: []
};
assert.ok(validateArcadeScoreStore(tooManyScores).some(error => /at most.*scores/.test(error)));

const tooManyEvents = {
  version: 1,
  tokenBalance: 0,
  scores: [],
  tokenEvents: Array.from({ length: MAX_TOKEN_EVENTS + 1 }, (_, index) => ({
    kind: "earn",
    amount: 1,
    reason: "refund",
    atMs: index
  }))
};
assert.ok(validateArcadeScoreStore(tooManyEvents).some(error => /at most.*events/.test(error)));

// ---- Store parse / serialize / describe ----
const serializedStore = serializeArcadeScoreStore(populatedStore);
assert.deepEqual(parseArcadeScoreStore(serializedStore), populatedStore);
assert.deepEqual(parseArcadeScoreStore("not json"), createArcadeScoreStore());
assert.deepEqual(parseArcadeScoreStore(JSON.stringify({ version: 9 })), createArcadeScoreStore());
assert.deepEqual(parseArcadeScoreStore(""), createArcadeScoreStore());

const partial = parseArcadeScoreStore(JSON.stringify({
  version: 1,
  tokenBalance: "lots",
  scores: [
    validScore,
    { cabinetId: "sidewinder-cabinet", score: -5, initials: "MIR", achievedAtMs: 1 },
    clone(validScore)
  ],
  tokenEvents: [validEvent, { kind: "earn", amount: 0, reason: "refund", atMs: 1 }]
}));
assert.equal(partial.tokenBalance, 0);
assert.equal(partial.scores.length, 1);
assert.equal(partial.tokenEvents.length, 1);

const capped = parseArcadeScoreStore(JSON.stringify({
  version: 1,
  tokenBalance: 5,
  scores: Array.from({ length: MAX_TOTAL_SCORES + 10 }, (_, index) => ({
    cabinetId: `cabinet-${index}`,
    score: index,
    initials: "AAA",
    achievedAtMs: index
  })),
  tokenEvents: Array.from({ length: MAX_TOKEN_EVENTS + 10 }, (_, index) => ({
    kind: "earn",
    amount: 1,
    reason: "refund",
    atMs: index
  }))
}));
assert.equal(capped.scores.length, MAX_TOTAL_SCORES);
assert.equal(capped.tokenEvents.length, MAX_TOKEN_EVENTS);
assert.equal(capped.tokenEvents[0].atMs, 10, "oldest token events are dropped first");

assert.throws(() => serializeArcadeScoreStore(unknownStoreField), /Invalid arcade score store/);
assert.ok(describeArcadeScoreStore(populatedStore).includes("7 token(s)"));
assert.ok(describeArcadeScoreStore(populatedStore).includes("1 score(s)"));
assert.ok(describeArcadeScoreStore({}).includes("unavailable"));

// ---- High-score recording ----
const registrySnapshot = clone(registry);
let arcadeStore = createArcadeScoreStore({ tokenBalance: 20 });
const storeSnapshot = clone(arcadeStore);

const first = recordArcadeHighScore(arcadeStore, registry, { cabinetId: "sidewinder-cabinet", score: 100, initials: "MIR", achievedAtMs: 1000 });
assert.equal(first.ok, true);
assert.equal(first.code, "ranked");
assert.equal(first.rank, 1);
assert.deepEqual(arcadeStore, storeSnapshot, "recording must not mutate the source store");

const second = recordArcadeHighScore(first.store, registry, { cabinetId: "sidewinder-cabinet", score: 300, initials: "TOB", achievedAtMs: 2000 });
assert.equal(second.rank, 1);

const third = recordArcadeHighScore(second.store, registry, { cabinetId: "sidewinder-cabinet", score: 200, initials: "ODE", achievedAtMs: 1500 });
assert.equal(third.rank, 2);

let board = getArcadeHighScores(third.store, "sidewinder-cabinet");
assert.deepEqual(board.map(score => score.score), [300, 200, 100]);
assert.deepEqual(board.map(score => score.initials), ["TOB", "ODE", "MIR"]);

// Ties rank the earlier achieved score first.
const tied = recordArcadeHighScore(third.store, registry, { cabinetId: "sidewinder-cabinet", score: 200, initials: "BBB", achievedAtMs: 1200 });
assert.equal(tied.rank, 2);
board = getArcadeHighScores(tied.store, "sidewinder-cabinet");
assert.deepEqual(board.map(score => score.initials), ["TOB", "BBB", "ODE"]);

// A full leaderboard drops weaker entries.
const dropped = recordArcadeHighScore(tied.store, registry, { cabinetId: "sidewinder-cabinet", score: 50, initials: "AAA", achievedAtMs: 3000 });
assert.equal(dropped.ok, true);
assert.equal(dropped.code, "not-ranked");
assert.equal(dropped.rank, null);
assert.equal(getArcadeHighScores(dropped.store, "sidewinder-cabinet").length, 3);

const duplicateScore = recordArcadeHighScore(third.store, registry, { cabinetId: "sidewinder-cabinet", score: 300, initials: "TOB", achievedAtMs: 2000 });
assert.equal(duplicateScore.code, "duplicate-score");

assert.equal(
  recordArcadeHighScore(arcadeStore, registry, { cabinetId: "sidewinder-cabinet", score: 6000, initials: "MIR", achievedAtMs: 1 }).code,
  "score-limit"
);
assert.equal(
  recordArcadeHighScore(arcadeStore, registry, { cabinetId: "missing-cabinet", score: 10, initials: "MIR", achievedAtMs: 1 }).code,
  "unknown-cabinet"
);
assert.equal(
  recordArcadeHighScore(arcadeStore, registry, { cabinetId: "sidewinder-cabinet", score: 10, initials: "mir", achievedAtMs: 1 }).code,
  "invalid-entry"
);
assert.equal(recordArcadeHighScore({}, registry, validScore).code, "invalid-store");
assert.equal(recordArcadeHighScore(arcadeStore, {}, validScore).code, "invalid-registry");

assert.deepEqual(registry, registrySnapshot, "registry must not be mutated");
assert.deepEqual(getArcadeHighScores(arcadeStore, "sidewinder-cabinet"), []);

// ---- Token events ----
let tokenStore = createArcadeScoreStore({ tokenBalance: 20 });
const tokenSnapshot = clone(tokenStore);

const spend = applyArcadeTokenEvent(tokenStore, { kind: "spend", amount: 2, reason: "cabinet-play", atMs: 1000 });
assert.equal(spend.ok, true);
assert.equal(spend.balance, 18);
assert.deepEqual(tokenStore, tokenSnapshot, "token events must not mutate the source store");

const reward = applyArcadeTokenEvent(spend.store, { kind: "earn", amount: 5, reason: "high-score-reward", atMs: 2000 });
assert.equal(reward.balance, 23);
const refund = applyArcadeTokenEvent(reward.store, { kind: "earn", amount: 10, reason: "refund", atMs: 3000 });
assert.equal(refund.balance, 33);

assert.equal(
  applyArcadeTokenEvent(refund.store, { kind: "spend", amount: 40, reason: "prize-redemption", atMs: 4000 }).code,
  "insufficient-tokens"
);
const nearLimit = createArcadeScoreStore({ tokenBalance: MAX_TOKEN_BALANCE - 10 });
assert.equal(
  applyArcadeTokenEvent(nearLimit, { kind: "earn", amount: 100, reason: "refund", atMs: 0 }).code,
  "token-limit"
);
assert.equal(
  applyArcadeTokenEvent(tokenStore, { kind: "earn", amount: 1, reason: "cabinet-play", atMs: 0 }).code,
  "invalid-event"
);
assert.equal(
  applyArcadeTokenEvent(tokenStore, { kind: "spend", amount: 1, reason: "starter-grant", atMs: 0 }).code,
  "invalid-event"
);

// Token history is bounded to the newest events.
let cappedStore = createArcadeScoreStore({ tokenBalance: 0 });
for (let index = 0; index < MAX_TOKEN_EVENTS + 5; index += 1) {
  const applied = applyArcadeTokenEvent(cappedStore, { kind: "earn", amount: 1, reason: "refund", atMs: index });
  assert.equal(applied.ok, true);
  cappedStore = applied.store;
}
assert.equal(cappedStore.tokenEvents.length, MAX_TOKEN_EVENTS);
assert.equal(cappedStore.tokenEvents[0].atMs, 5);
assert.equal(cappedStore.tokenBalance, MAX_TOKEN_EVENTS + 5);

console.log(
  "Arcade cabinet tests OK: registry schema, cabinet lookup, score-store recovery, leaderboard ranking and trimming, token events, and bounded history."
);
