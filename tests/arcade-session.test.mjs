import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createArcadeScoreStore } from "../public/src/arcade-cabinets.js";
import {
  ARCADE_MAX_STEPS_PER_CALL,
  ARCADE_TICK_MS,
  createArcadeSession,
  describeArcadeSession,
  exitArcadeSession,
  getArcadeSessionLeaderboard,
  getWorldArcadeRegistry,
  pauseArcadeSession,
  queueArcadeDirection,
  restartArcadeSession,
  resumeArcadeSession,
  startArcadeSession,
  stepArcadeSession,
  validateArcadeSession
} from "../public/src/arcade-session.js";

const AT_MS = Date.UTC(1984, 9, 18, 20, 0);
const SEED = 7;

const atlantic = JSON.parse(readFileSync(new URL("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8"));

function newSession(balance = 5) {
  return createArcadeSession({ store: createArcadeScoreStore({ tokenBalance: balance }) });
}

function started(balance = 5, atMs = AT_MS) {
  const result = startArcadeSession(newSession(balance), { atMs, seed: SEED });
  assert.equal(result.ok, true, result.error);
  return result.session;
}

// Force a deterministic wall crash with a valid snake state (4 cells, 1 food).
function forceWallCrash(session) {
  const game = session.game;
  return {
    ...session,
    game: {
      ...game,
      snake: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }],
      direction: "left",
      pendingDirection: "left",
      food: { x: 5, y: 5 },
      foodEaten: 1,
      score: 10,
      tick: Math.max(game.tick, 1)
    }
  };
}

test("the in-world registry exposes the original Grid Viper cabinet", () => {
  const registry = getWorldArcadeRegistry();
  assert.equal(registry.version, 1);
  assert.equal(registry.cabinets.length, 1);
  const cabinet = registry.cabinets[0];
  assert.equal(cabinet.cabinetId, "grid-viper");
  assert.equal(cabinet.gameId, "snake");
  assert.equal(cabinet.name, "Grid Viper");
  assert.equal(cabinet.tokenCost, 1);
  assert.ok(cabinet.controls.includes("stick"));
});

test("a new session is idle, valid, and carries the starter store", () => {
  const session = newSession();
  assert.deepEqual(validateArcadeSession(session), []);
  assert.equal(session.status, "idle");
  assert.equal(session.game, null);
  assert.equal(session.store.tokenBalance, 5);
  assert.match(describeArcadeSession(session), /Grid Viper · idle/);
});

test("starting spends a token and runs the snake", () => {
  const session = started();
  assert.deepEqual(validateArcadeSession(session), []);
  assert.equal(session.status, "playing");
  assert.equal(session.store.tokenBalance, 4);
  assert.equal(session.game.status, "running");
  assert.equal(session.store.tokenEvents.at(-1).reason, "cabinet-play");
  assert.equal(session.startedAtMs, AT_MS);
  assert.match(session.message, /4 token/);
});

test("starting without tokens is refused without mutating the session", () => {
  const session = newSession(0);
  const result = startArcadeSession(session, { atMs: AT_MS });
  assert.equal(result.ok, false);
  assert.equal(result.code, "insufficient-tokens");
  assert.equal(result.session.store.tokenBalance, 0);
  assert.equal(result.session.status, "idle");
});

test("the fixed tick steps the snake and honors the per-call cap", () => {
  let session = started();
  const before = session.game.tick;
  let result = stepArcadeSession(session, ARCADE_TICK_MS - 1);
  assert.equal(result.steps, 0);
  assert.equal(result.session.game.tick, before);
  result = stepArcadeSession(result.session, 1);
  assert.equal(result.steps, 1);
  assert.equal(result.session.game.tick, before + 1);
  const capped = stepArcadeSession(result.session, 5000);
  assert.ok(capped.steps <= ARCADE_MAX_STEPS_PER_CALL);
  assert.ok(capped.session.elapsedMs <= 2 * ARCADE_TICK_MS + 1000);
});

test("directions queue only while running and reject reversals", () => {
  const session = started();
  const up = queueArcadeDirection(session, "up");
  assert.equal(up.ok, true);
  assert.equal(up.session.game.pendingDirection, "up");
  const reversed = queueArcadeDirection(up.session, "left");
  assert.equal(reversed.ok, false);
  assert.equal(reversed.code, "reversed");
  const invalidDirection = queueArcadeDirection(session, "sideways");
  assert.equal(invalidDirection.ok, false);
  const idle = queueArcadeDirection(newSession(), "up");
  assert.equal(idle.ok, false);
  assert.equal(idle.code, "not-playing");
});

test("pause blocks stepping until resumed", () => {
  const paused = pauseArcadeSession(started());
  assert.equal(paused.ok, true);
  assert.equal(paused.session.status, "paused");
  assert.equal(paused.session.game.status, "paused");
  const blocked = stepArcadeSession(paused.session, 1000);
  assert.equal(blocked.ok, false);
  const resumed = resumeArcadeSession(paused.session);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.session.status, "playing");
  assert.equal(resumed.session.game.status, "running");
});

test("a finished run records a high score, rewards tokens, and fills the leaderboard", () => {
  const crashed = forceWallCrash(started());
  assert.deepEqual(validateArcadeSession(crashed), []);
  const result = stepArcadeSession(crashed, ARCADE_TICK_MS);
  assert.equal(result.ok, true);
  assert.equal(result.code, "finished");
  const session = result.session;
  assert.equal(session.status, "game-over");
  assert.equal(session.game.status, "game-over");
  assert.equal(session.lastOutcome.score, 10);
  assert.equal(session.lastOutcome.rank, 1);
  assert.ok(session.lastOutcome.rewardTokens >= 1);
  // 5 - 1 to play + 1 reward.
  assert.equal(session.store.tokenBalance, 5);
  assert.equal(session.store.tokenEvents.at(-1).reason, "high-score-reward");
  const board = getArcadeSessionLeaderboard(session);
  assert.equal(board.length, 1);
  assert.equal(board[0].score, 10);
  assert.match(session.message, /Rank 1/);
});

test("restart spends another token and resets the run", () => {
  const finished = stepArcadeSession(forceWallCrash(started()), ARCADE_TICK_MS).session;
  const restarted = restartArcadeSession(finished, { atMs: AT_MS + 5000, seed: 3 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.session.status, "playing");
  assert.equal(restarted.session.game.score, 0);
  assert.equal(restarted.session.game.tick, 0);
  assert.equal(restarted.session.store.tokenBalance, finished.store.tokenBalance - 1);
});

test("exiting stops the game and clears the cabinet", () => {
  const exited = exitArcadeSession(started());
  assert.equal(exited.ok, true);
  assert.equal(exited.session.status, "exited");
  assert.equal(exited.session.game.status, "exited");
  assert.equal(stepArcadeSession(exited.session, 200).ok, false);
});

test("invalid sessions and options are rejected with exact errors", () => {
  assert.throws(() => createArcadeSession({ cabinetId: "missing-cabinet" }), /unknown cabinet/);
  assert.throws(() => createArcadeSession({ initials: "toolong" }), /options\.initials/);
  assert.throws(() => createArcadeSession("nope"), /options: expected a plain object/);
  const session = started();
  assert.ok(validateArcadeSession({ ...session, status: "cheating" }).some(error => error.includes("session.status")));
  assert.ok(validateArcadeSession({ ...session, extra: true }).some(error => error.includes("session.extra")));
  assert.ok(validateArcadeSession(null).length > 0);
  assert.equal(startArcadeSession(session, { atMs: AT_MS }).code, "already-playing");
  assert.equal(startArcadeSession({ ...session, status: "idle" }, {}).code, "invalid-time");
});

test("the diner cabinet faces the room clear of the doorway and matches the registry", () => {
  const home = atlantic.homes.find(entry => entry.id === "marina-diner-interior");
  assert.ok(home);
  const cabinet = home.interior.furnishings.find(entry => entry.type === "arcade-cabinet");
  assert.ok(cabinet, "the diner needs an arcade cabinet");
  const jukebox = home.interior.furnishings.find(entry => entry.type === "jukebox");
  assert.ok(cabinet.position[0] * jukebox.position[0] < 0, "the cabinet sits opposite the jukebox");
  assert.equal(cabinet.position[2], jukebox.position[2]);
  const registry = getWorldArcadeRegistry();
  assert.ok(registry.cabinets.some(entry => entry.cabinetId === cabinet.cabinetId));
  // Doorway opening is centered on x=0 at the front wall (z = depth / 2).
  const doorway = { x: 0, z: home.interior.size[2] / 2 };
  const distance = Math.hypot(cabinet.position[0] - doorway.x, cabinet.position[2] - doorway.z);
  assert.ok(distance > 3.5, `cabinet blocks the doorway (${distance.toFixed(2)}m)`);
});
