import test from "node:test";
import assert from "node:assert/strict";

import {
  HARBOR_SESSION_MODES,
  HARBOR_SESSION_VERSION,
  MAX_DT_MS,
  createHarborSession,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard
} from "../public/src/arcade-blocks-session.js";
import { hasPath } from "../public/src/arcade-blocks.js";

test("harbor session defaults and determinism", () => {
  assert.equal(HARBOR_SESSION_VERSION, 1);
  assert.deepEqual([...HARBOR_SESSION_MODES], ["ready", "playing", "paused", "gameover", "won"]);
  const s = createHarborSession({ seed: 3, stage: 1 });
  assert.equal(s.getState().mode, "ready");
  const run = (seed) => {
    const sess = createHarborSession({ seed, stage: 1 });
    sess.start();
    const snap = sess.getState().snapshot;
    // rotate a few non-fixed tiles deterministically
    let count = 0;
    for (let y = 0; y < snap.size; y += 1) {
      for (let x = 0; x < snap.size; x += 1) {
        const t = snap.tiles[y * snap.size + x];
        if (t.fixed) continue;
        sess.rotate(x, y);
        count += 1;
        if (count >= 5) break;
      }
      if (count >= 5) break;
    }
    sess.step(16);
    return sess.getState();
  };
  assert.deepEqual(run(9), run(9));
  assert.notDeepEqual(run(9), run(10));
});

test("harbor session pause/resume/restart and dt clamp", () => {
  const s = createHarborSession({ seed: 1, stage: 1 });
  s.start();
  const r = s.step(5000);
  assert.equal(r.ok, true);
  assert.equal(r.dtMs, MAX_DT_MS);
  s.pause();
  const paused = s.getState();
  const bad = s.step(16);
  assert.equal(bad.ok, false);
  assert.deepEqual(s.getState().game, paused.game);
  s.resume();
  assert.equal(s.getState().mode, "playing");
  const restarted = s.restart({ seed: 2, stage: 1 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.seed, 2);
  assert.equal(restarted.state.scoreRecorded, false);
});

test("harbor session score recording and leaderboard", () => {
  assert.equal(normalizeLeaderboardTag("a?"), "A");
  const s = createHarborSession({ seed: 1, stage: 1 });
  s.start();
  assert.equal(s.recordScore({ tag: "AAA" }).ok, false);
  const saved = s.getSerializableState();
  saved.mode = "won"; saved.game.status = "won"; saved.game.score = 200; saved.game.moves = 8; saved.scoreRecorded = false;
  assert.equal(s.loadSerializableState(saved).ok, true);
  const rec = s.recordScore({ tag: "xy" });
  assert.equal(rec.ok, true);
  assert.equal(rec.state.leaderboard[0].tag, "XY");
  assert.equal(s.recordScore({ tag: "ZZ" }).ok, false);
  const parsed = parseLeaderboard(serializeLeaderboard(rec.state.leaderboard));
  assert.equal(parsed.ok, true);
});

test("harbor session serializable round-trip", () => {
  const s = createHarborSession({ seed: 11, stage: 1 });
  s.start(); s.step(16);
  const saved = s.getSerializableState();
  const s2 = createHarborSession({ seed: 1, stage: 1 });
  assert.equal(s2.loadSerializableState(JSON.parse(JSON.stringify(saved))).ok, true);
  assert.deepEqual(s2.getSerializableState(), saved);
});
