import test from "node:test";
import assert from "node:assert/strict";

import {
  RALLY_SESSION_MODES,
  RALLY_SESSION_VERSION,
  RALLY_TICK_MS,
  MAX_DT_MS,
  addLeaderboardEntry,
  createLeaderboardEntry,
  createRallySession,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard,
  sortLeaderboard
} from "../public/src/arcade-rally-session.js";

function playScript(seed, inputs) {
  const session = createRallySession({ seed });
  session.start();
  for (const input of inputs) {
    if (typeof input.dir === "number") session.setDirection(input.dir);
    if (input.launch) session.launch();
    if (input.pause) session.pause();
    if (input.resume) session.resume();
    if (typeof input.dt === "number") session.step(input.dt);
  }
  return session.getState();
}

test("rally session constants and default state", () => {
  assert.equal(RALLY_SESSION_VERSION, 1);
  assert.deepEqual([...RALLY_SESSION_MODES], ["ready", "playing", "paused", "gameover", "won"]);
  assert.equal(RALLY_TICK_MS, 16);
  assert.equal(MAX_DT_MS, 250);
  const session = createRallySession({ seed: 42, tokenSpend: 0 });
  const st = session.getState();
  assert.equal(st.mode, "ready");
  assert.equal(st.seed, 42);
  assert.equal(st.tokenSpend, 0);
  assert.equal(st.elapsedMs, 0);
  assert.equal(st.stepCount, 0);
  assert.equal(st.scoreRecorded, false);
  assert.deepEqual(st.leaderboard, []);
  assert.equal(st.game.status, "ready");
  assert.equal(st.snapshot.status, "ready");
});

test("rally session determinism: same seed + inputs = identical state", () => {
  const inputs = [
    { launch: true, dt: 16 },
    { dir: 1, dt: 16 },
    { dir: 1, dt: 16 },
    { dir: 0, dt: 32 },
    { dir: -1, dt: 16 },
    { dt: 100 },
    { dir: 1, dt: 250 }
  ];
  const a = playScript(7, inputs);
  const b = playScript(7, inputs);
  assert.deepEqual(a, b);
  assert.equal(a.mode, "playing");
  assert.ok(a.stepCount > 0);

  // Chunking equivalence.
  const whole = playScript(99, [{ launch: true, dt: 16 }, { dt: 16 }, { dt: 16 }, { dt: 16 }]);
  const split = playScript(99, [{ launch: true, dt: 16 }, { dt: 8 }, { dt: 8 }, { dt: 4 }, { dt: 4 }, { dt: 8 }, { dt: 16 }]);
  assert.equal(whole.stepCount, split.stepCount);
  assert.deepEqual(whole.game.puck, split.game.puck);
  assert.equal(whole.game.score, split.game.score);
});

test("rally session clamps extreme dt and rejects NaN", () => {
  const session = createRallySession({ seed: 1 });
  session.start();
  session.launch();
  const result = session.step(5000);
  assert.equal(result.ok, true);
  assert.equal(result.dtMs, MAX_DT_MS);
  assert.ok(result.ticks <= 16); // 250/16
  const st = session.getState();
  assert.equal(st.elapsedMs, MAX_DT_MS);
  assert.ok(st.stepCount <= 16);
  const snap = st.snapshot;
  assert.ok(snap.puck.x >= 0);
  assert.ok(snap.puck.x <= snap.arena.w);
  assert.equal(Number.isFinite(snap.puck.y), true);

  const bad = session.step(Number.NaN);
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "invalid-dt");
});

test("rally session pause/resume/restart flow", () => {
  const session = createRallySession({ seed: 5 });
  assert.equal(session.start().ok, true);
  session.launch();
  session.step(16);
  session.step(16);
  const paused = session.pause();
  assert.equal(paused.ok, true);
  assert.equal(paused.state.mode, "paused");
  const pausedState = session.getState();
  const pausedStep = session.step(16);
  assert.equal(pausedStep.ok, false);
  assert.equal(pausedStep.code, "not-playing");
  assert.deepEqual(session.getState().game, pausedState.game);
  const resumed = session.resume();
  assert.equal(resumed.ok, true);
  assert.equal(resumed.state.mode, "playing");

  const restarted = session.restart({ seed: 9 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.mode, "ready");
  assert.equal(restarted.state.seed, 9);
  assert.equal(restarted.state.elapsedMs, 0);
  assert.equal(restarted.state.stepCount, 0);
  assert.equal(restarted.state.scoreRecorded, false);
});

test("rally session leaderboard normalization, sort, cap, and round-trip", () => {
  assert.equal(normalizeLeaderboardTag("ab"), "AB");
  assert.equal(normalizeLeaderboardTag("ab!cd"), "ABC");
  assert.equal(normalizeLeaderboardTag(""), "AAA");
  assert.equal(normalizeLeaderboardTag(null), "AAA");

  const a = createLeaderboardEntry({ tag: "AAA", score: 100, elapsedMs: 5000, seed: 1, stage: 2, won: false });
  const b = createLeaderboardEntry({ tag: "BBB", score: 100, elapsedMs: 4000, seed: 1, stage: 2, won: false });
  const c = createLeaderboardEntry({ tag: "CCC", score: 200, elapsedMs: 9000, seed: 1, stage: 3, won: true });
  assert.equal(a.ok, true); assert.equal(b.ok, true); assert.equal(c.ok, true);
  const sorted = sortLeaderboard([a.entry, b.entry, c.entry]);
  assert.deepEqual(sorted.map((e) => e.tag), ["CCC", "BBB", "AAA"]);

  let board = [];
  for (let i = 0; i < 12; i += 1) {
    const added = addLeaderboardEntry(board, { tag: `P${i % 10}`, score: i * 10, elapsedMs: 1000 + i, seed: 1, stage: 1, won: false });
    assert.equal(added.ok, true);
    board = added.leaderboard;
  }
  assert.equal(board.length, 10);
  assert.equal(board[0].score, 110);

  const json = serializeLeaderboard(board);
  const parsed = parseLeaderboard(json);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.leaderboard, board);
  assert.equal(parseLeaderboard("{bad").ok, false);
});

test("rally session score recording only at end and only once", () => {
  const session = createRallySession({ seed: 2 });
  session.start();
  session.launch();
  const early = session.recordScore({ tag: "AAA" });
  assert.equal(early.ok, false);
  assert.equal(early.code, "not-finished");

  // Force a deterministic loss by loading a near-loss state through public API.
  const saved = session.getSerializableState();
  saved.mode = "gameover";
  saved.game.status = "lost";
  saved.game.lives = 0;
  saved.game.score = 1234;
  saved.game.puck.attached = true;
  saved.game.puck.vx = 0;
  saved.game.puck.vy = 0;
  saved.scoreRecorded = false;
  const loaded = session.loadSerializableState(saved);
  assert.equal(loaded.ok, true);
  const end = session.getState();
  assert.equal(end.mode, "gameover");

  const rec = session.recordScore({ tag: "me!" });
  assert.equal(rec.ok, true);
  assert.equal(rec.state.scoreRecorded, true);
  assert.equal(rec.state.leaderboard.length, 1);
  assert.equal(rec.state.leaderboard[0].tag, "ME");

  const dup = session.recordScore({ tag: "TWO" });
  assert.equal(dup.ok, false);
  assert.equal(dup.code, "already-recorded");
});

test("rally session serializable state round-trip", () => {
  const session = createRallySession({ seed: 11 });
  session.start();
  session.launch();
  session.step(16);
  session.step(16);
  const saved = session.getSerializableState();
  const json = JSON.stringify(saved);
  const loaded = JSON.parse(json);

  const session2 = createRallySession({ seed: 1 });
  const res = session2.loadSerializableState(loaded);
  assert.equal(res.ok, true);
  assert.deepEqual(session2.getSerializableState(), saved);

  const bad = session2.loadSerializableState({ nope: true });
  assert.equal(bad.ok, false);
});
