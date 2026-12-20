import test from "node:test";
import assert from "node:assert/strict";

import {
  BASTION_SESSION_VERSION,
  BASTION_SESSION_MODES,
  BASTION_TICK_MS,
  MAX_DT_MS,
  createBastionSession,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard
} from "../public/src/arcade-bastion-session.js";

test("bastion session defaults and determinism", () => {
  assert.equal(BASTION_SESSION_VERSION, 1);
  assert.deepEqual([...BASTION_SESSION_MODES], ["ready", "playing", "paused", "gameover", "won"]);
  const s = createBastionSession({ seed: 5 });
  assert.equal(s.getState().mode, "ready");
  const run = (seed) => {
    const sess = createBastionSession({ seed });
    sess.start();
    for (let i = 0; i < 120; i += 1) {
      sess.setDirection(i % 20 < 10 ? 1 : -1);
      if (i % 10 === 0) sess.fire();
      if (i === 30) sess.pulse();
      sess.step(16);
    }
    return sess.getState();
  };
  assert.deepEqual(run(7), run(7));
  assert.notDeepEqual(run(7), run(8));
});

test("bastion session dt clamp and pause/resume/restart", () => {
  const s = createBastionSession({ seed: 1 });
  s.start();
  const r = s.step(5000);
  assert.equal(r.ok, true);
  assert.equal(r.dtMs, MAX_DT_MS);
  assert.ok(r.ticks <= 16);
  s.pause();
  const paused = s.getState();
  const stepPaused = s.step(16);
  assert.equal(stepPaused.ok, false);
  assert.deepEqual(s.getState().game, paused.game);
  s.resume();
  assert.equal(s.getState().mode, "playing");
  const restarted = s.restart({ seed: 9 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.seed, 9);
  assert.equal(restarted.state.stepCount, 0);
});

test("bastion session leaderboard and score recording", () => {
  assert.equal(normalizeLeaderboardTag("z!"), "Z");
  const s = createBastionSession({ seed: 2 });
  s.start();
  assert.equal(s.recordScore({ tag: "AAA" }).ok, false);
  // force end
  const saved = s.getSerializableState();
  saved.mode = "gameover"; saved.game.status = "lost"; saved.game.lives = 0; saved.game.score = 555; saved.scoreRecorded = false;
  assert.equal(s.loadSerializableState(saved).ok, true);
  const rec = s.recordScore({ tag: "bb" });
  assert.equal(rec.ok, true);
  assert.equal(rec.state.leaderboard[0].tag, "BB");
  assert.equal(s.recordScore({ tag: "CC" }).ok, false);
  const json = serializeLeaderboard(rec.state.leaderboard);
  const parsed = parseLeaderboard(json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.leaderboard.length, 1);
});

test("bastion session serializable round-trip", () => {
  const s = createBastionSession({ seed: 11 });
  s.start(); s.fire(); s.step(16); s.step(16);
  const saved = s.getSerializableState();
  const s2 = createBastionSession({ seed: 1 });
  assert.equal(s2.loadSerializableState(JSON.parse(JSON.stringify(saved))).ok, true);
  assert.deepEqual(s2.getSerializableState(), saved);
});
