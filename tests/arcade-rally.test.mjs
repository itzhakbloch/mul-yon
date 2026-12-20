import test from "node:test";
import assert from "node:assert/strict";

import {
  ARENA_H,
  ARENA_W,
  DEFAULT_LIVES,
  PADDLE_W,
  PUCK_R,
  PUCK_SPEED_BASE,
  PUCK_SPEED_MAX,
  RALLY_STATUS,
  RALLY_VERSION,
  buildPrismLayout,
  createRallyGame,
  getRallySnapshot,
  launchRallyPuck,
  parseRallyState,
  pauseRallyGame,
  restartRallyGame,
  resumeRallyGame,
  serializeRallyState,
  setRallyPaddleDirection,
  startRallyGame,
  stepRallyGame,
  validateRallyState
} from "../public/src/arcade-rally.js";

function started(seed = 1) {
  const g = createRallyGame({ seed });
  const s = startRallyGame(g);
  assert.equal(s.ok, true);
  return s.state;
}

function runSteps(state, count, dt = 16, dir = 0) {
  let s = state;
  for (let i = 0; i < count; i += 1) {
    if (dir !== null) {
      const d = setRallyPaddleDirection(s, dir);
      assert.equal(d.ok, true);
      s = d.state;
    }
    const r = stepRallyGame(s, dt);
    assert.equal(r.ok, true);
    s = r.state;
    if (s.status !== "running") break;
  }
  return s;
}

test("rally constants and initial state", () => {
  assert.equal(RALLY_VERSION, 1);
  assert.deepEqual([...RALLY_STATUS], ["ready", "running", "paused", "won", "lost"]);
  const g = createRallyGame({ seed: 42, lives: 3 });
  assert.equal(g.status, "ready");
  assert.equal(g.seed, 42);
  assert.equal(g.lives, 3);
  assert.equal(g.score, 0);
  assert.equal(g.tick, 0);
  assert.equal(g.stage, 1);
  assert.equal(g.puck.attached, true);
  assert.equal(g.arena.w, ARENA_W);
  assert.equal(g.arena.h, ARENA_H);
  assert.ok(g.prisms.length >= 8);
  assert.ok(g.bumpers.length >= 2);
  const v = validateRallyState(g);
  assert.equal(v.ok, true);
  const snap = getRallySnapshot(g);
  assert.equal(snap.ok, true);
  assert.equal(snap.snapshot.status, "ready");
  assert.equal(snap.snapshot.activePrisms, g.prisms.length);
});

test("rally layout is deterministic and seed/stage dependent", () => {
  const a = buildPrismLayout(1, 123);
  const b = buildPrismLayout(1, 123);
  const c = buildPrismLayout(1, 124);
  const d = buildPrismLayout(3, 123);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.prisms.map((p) => `${p.x},${p.y},${p.kind}`), c.prisms.map((p) => `${p.x},${p.y},${p.kind}`));
  assert.notEqual(a.prisms.length, d.prisms.length);
  assert.ok(a.bumpers.length >= 2);
  assert.ok(d.bumpers.length >= 3);
});

test("rally start/pause/resume/launch transitions", () => {
  const g = createRallyGame({ seed: 1 });
  assert.equal(pauseRallyGame(g).ok, false);
  const startedRes = startRallyGame(g);
  assert.equal(startedRes.ok, true);
  assert.equal(startedRes.state.status, "running");
  assert.equal(startRallyGame(startedRes.state).ok, false);

  const paused = pauseRallyGame(startedRes.state);
  assert.equal(paused.ok, true);
  assert.equal(paused.state.status, "paused");
  assert.equal(pauseRallyGame(paused.state).ok, false);

  const resumed = resumeRallyGame(paused.state);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.state.status, "running");

  const launched = launchRallyPuck(resumed.state);
  assert.equal(launched.ok, true);
  assert.equal(launched.state.puck.attached, false);
  assert.equal(launchRallyPuck(launched.state).ok, false); // already in play
});

test("rally determinism: same seed + same inputs = same state", () => {
  function play(seed) {
    let s = started(seed);
    // launch
    const l = launchRallyPuck(s);
    s = l.state;
    // fixed script
    const dirs = [0, 1, 1, 0, -1, -1, 0, 1, 0, -1];
    for (let i = 0; i < 200; i += 1) {
      const dir = dirs[i % dirs.length];
      const d = setRallyPaddleDirection(s, dir);
      s = d.state;
      const r = stepRallyGame(s, 16);
      assert.equal(r.ok, true);
      s = r.state;
      if (s.status !== "running") break;
    }
    return s;
  }
  const a = play(77);
  const b = play(77);
  const c = play(78);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test("rally dt clamping prevents tunneling on extreme spike", () => {
  let s = started(1);
  s = launchRallyPuck(s).state;
  // Place puck in middle moving fast to stress.
  s.puck.x = ARENA_W / 2;
  s.puck.y = ARENA_H / 2;
  s.puck.vx = PUCK_SPEED_MAX;
  s.puck.vy = -PUCK_SPEED_MAX;
  s.puck.speed = Math.sqrt(PUCK_SPEED_MAX * PUCK_SPEED_MAX * 2);

  const before = structuredClone(s);
  const r = stepRallyGame(s, 5000); // extreme lag spike
  assert.equal(r.ok, true);
  assert.equal(r.dtMs, 250);
  assert.ok(r.ticks <= 16); // 250ms / 16ms = 15.625 => 15 ticks max
  // Puck must remain inside arena bounds.
  assert.ok(r.state.puck.x >= PUCK_R - 0.01);
  assert.ok(r.state.puck.x <= ARENA_W - PUCK_R + 0.01);
  assert.ok(r.state.puck.y >= PUCK_R - 0.01);
  // Should not have teleported through top/bottom in an impossible way (y can be below if missed, but that's a valid miss)
  assert.equal(Number.isFinite(r.state.puck.x), true);
  assert.equal(Number.isFinite(r.state.puck.y), true);
  assert.equal(Number.isFinite(r.state.puck.vx), true);
  assert.equal(Number.isFinite(r.state.puck.vy), true);
  // Score/lives/tick are sane.
  assert.ok(r.state.tick >= before.tick);
  assert.ok(r.state.tick <= before.tick + 16);
  assert.ok(r.state.lives >= 0);
  assert.ok(r.state.lives <= DEFAULT_LIVES);

  // NaN dt rejected
  const bad = stepRallyGame(started(1), Number.NaN);
  assert.equal(bad.ok, false);
  assert.equal(bad.code, "invalid-dt");
});

test("rally paddle moves and clamps to arena", () => {
  let s = started(2);
  const left = setRallyPaddleDirection(s, -1).state;
  let moved = left;
  for (let i = 0; i < 200; i += 1) moved = stepRallyGame(moved, 16).state;
  assert.equal(moved.paddle.x, 0);

  let s2 = started(2);
  const right = setRallyPaddleDirection(s2, 1).state;
  let moved2 = right;
  for (let i = 0; i < 200; i += 1) moved2 = stepRallyGame(moved2, 16).state;
  assert.equal(moved2.paddle.x, ARENA_W - PADDLE_W);
});

test("rally prism clearing gives score and combo grows", () => {
  let s = started(3);
  s = launchRallyPuck(s).state;
  // Force puck directly above a known active prism and moving into it.
  const target = s.prisms.find((p) => p.active);
  assert.ok(target);
  s.puck.x = target.x + target.w / 2;
  s.puck.y = target.y + target.h + s.puck.r + 1;
  s.puck.vx = 0;
  s.puck.vy = -PUCK_SPEED_BASE;
  s.puck.speed = PUCK_SPEED_BASE;
  s.puck.attached = false;

  let hit = false;
  for (let i = 0; i < 60; i += 1) {
    const r = stepRallyGame(s, 16);
    assert.equal(r.ok, true);
    s = r.state;
    if (r.events.some((e) => e.type === "prism")) { hit = true; break; }
  }
  assert.equal(hit, true);
  assert.ok(s.score > 0);
  assert.ok(s.combo >= 1);
});

test("rally miss loses life and eventually gameover", () => {
  let s = started(4);
  s = launchRallyPuck(s).state;
  // Force puck to fall straight down below paddle.
  s.puck.x = ARENA_W / 2;
  s.puck.y = ARENA_H - 10;
  s.puck.vx = 0;
  s.puck.vy = PUCK_SPEED_BASE;
  s.puck.speed = PUCK_SPEED_BASE;
  s.puck.attached = false;
  s.lives = 1;

  let gameover = false;
  for (let i = 0; i < 120; i += 1) {
    const r = stepRallyGame(s, 16);
    assert.equal(r.ok, true);
    s = r.state;
    if (r.events.some((e) => e.type === "gameover")) gameover = true;
    if (s.status === "lost") break;
  }
  assert.equal(gameover, true);
  assert.equal(s.status, "lost");
  assert.equal(s.lives, 0);
});

test("rally restart resets cleanly", () => {
  let s = started(5);
  s = launchRallyPuck(s).state;
  s = runSteps(s, 30, 16, 1);
  const restarted = restartRallyGame(s, { seed: 99 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.status, "ready");
  assert.equal(restarted.state.seed, 99);
  assert.equal(restarted.state.score, 0);
  assert.equal(restarted.state.tick, 0);
  assert.equal(restarted.state.lives, s.maxLives);
  assert.equal(restarted.state.puck.attached, true);
});

test("rally JSON round-trip", () => {
  let s = started(6);
  s = launchRallyPuck(s).state;
  s = runSteps(s, 20, 16, 1);
  const json = serializeRallyState(s);
  const parsed = parseRallyState(json);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.state, s);
  assert.equal(parseRallyState("{bad").ok, false);
  assert.equal(parseRallyState(123).ok, false);
  const bad = { ...s, status: "nope" };
  assert.equal(parseRallyState(JSON.stringify(bad)).ok, false);
});

test("rally invalid options and invalid state rejected", () => {
  assert.throws(() => createRallyGame({ seed: -1 }));
  assert.throws(() => createRallyGame({ nope: true }));
  assert.throws(() => createRallyGame("x"));
  assert.equal(validateRallyState(null).ok, false);
  const badStep = stepRallyGame({ foo: "bar" }, 16);
  assert.equal(badStep.ok, false);
});

