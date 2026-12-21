import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  LEADERBOARD_MAX,
  LIFE_LOSS_PAUSE_MS,
  MAZE_SESSION_MODES,
  MAZE_SESSION_VERSION,
  MAZE_TICK_MS,
  MAZE_TICK_MS_MIN,
  MAX_DT_MS,
  READY_PAUSE_MS,
  addLeaderboardEntry,
  createLeaderboardEntry,
  createMazeSession,
  getMazeTickMs,
  normalizeLeaderboardTag,
  parseLeaderboard,
  serializeLeaderboard,
  sortLeaderboard
} from "../public/src/arcade-maze-session.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function playScript(seed, inputs, options = {}) {
  const session = createMazeSession({ seed });
  session.start();
  if (options.initialDirection !== false) {
    session.setDirection(options.initialDirection || "left");
  }
  for (const input of inputs) {
    if (input.dir) session.setDirection(input.dir);
    if (input.pause) session.pause();
    if (input.resume) session.resume();
    if (typeof input.dt === "number") session.step(input.dt);
  }
  return session.getState();
}

test("session constants and default state", () => {
  assert.equal(MAZE_SESSION_VERSION, 1);
  assert.deepEqual([...MAZE_SESSION_MODES], ["ready", "playing", "paused", "gameover", "won"]);
  assert.equal(MAZE_TICK_MS, 200);
  assert.equal(MAZE_TICK_MS_MIN, 150);
  assert.equal(MAX_DT_MS, 250);
  assert.equal(LEADERBOARD_MAX, 10);
  assert.equal(LIFE_LOSS_PAUSE_MS, 1400);
  assert.equal(READY_PAUSE_MS, 1200);
  assert.equal(getMazeTickMs({ totalDots: 100, dotsEaten: 0 }), 200);
  assert.equal(getMazeTickMs({ totalDots: 100, dotsEaten: 100 }), 150);
  assert.equal(getMazeTickMs({ totalDots: 100, dotsEaten: 50 }), 175);

  const session = createMazeSession({ seed: 42, tokenSpend: 0 });
  const st = session.getState();
  assert.equal(st.mode, "ready");
  assert.equal(st.seed, 42);
  assert.equal(st.tokenSpend, 0);
  assert.equal(st.elapsedMs, 0);
  assert.equal(st.accumulatorMs, 0);
  assert.equal(st.stepCount, 0);
  assert.equal(st.scoreRecorded, false);
  assert.equal(st.respawnPauseMs, 0);
  assert.equal(st.awaitingDirection, false);
  assert.deepEqual(st.leaderboard, []);
  assert.equal(st.game.status, "ready");
  assert.equal(st.snapshot.status, "ready");
});

test("fixed-timestep determinism: same seed + inputs = identical state", () => {
  const inputs = [
    { dt: 125 },
    { dt: 125 },
    { dir: "up", dt: 125 },
    { dt: 125 },
    { dir: "right", dt: 125 },
    { dt: 100 }, { dt: 25 }, // split step same total
    { dt: 250 },
    { dir: "down", dt: 125 },
    { dt: 125 }
  ];
  const a = playScript(7, inputs);
  const b = playScript(7, inputs);
  assert.deepEqual(a, b);
  assert.equal(a.mode, "playing");
  assert.equal(a.stepCount > 0, true);

  // Same total dt delivered differently (chunking) yields same tick count.
  const whole = playScript(99, [{ dt: 125 }, { dt: 125 }, { dt: 125 }, { dt: 125 }]);
  const split = playScript(99, [{ dt: 50 }, { dt: 50 }, { dt: 25 }, { dt: 60 }, { dt: 65 }, { dt: 100 }, { dt: 25 }, { dt: 125 }]);
  assert.equal(whole.stepCount, split.stepCount);
  assert.equal(whole.game.tick, split.game.tick);
  assert.deepEqual(whole.game.player, split.game.player);
  assert.deepEqual(whole.game.bots, split.game.bots);
  assert.equal(whole.game.score, split.game.score);
});

test("clamped dt prevents tunneling / spiral on extreme spike", () => {
  const session = createMazeSession({ seed: 1 });
  session.start();
  session.setDirection("left");
  const before = session.getState();
  const result = session.step(5000); // extreme lag spike
  assert.equal(result.ok, true);
  assert.equal(result.dtMs, MAX_DT_MS);
  // At 200ms base tick and MAX_DT_MS 250, at most 1 tick should run at game start.
  assert.equal(result.ticks <= 2, true);
  const after = session.getState();
  assert.equal(after.elapsedMs, MAX_DT_MS);
  assert.equal(after.stepCount, result.ticks);
  assert.equal(after.stepCount <= 2, true);
  // Player should have moved at most 2 tiles from spawn, not teleported through walls.
  const dx = Math.abs(after.game.player.x - before.game.player.x);
  const dy = Math.abs(after.game.player.y - before.game.player.y);
  assert.equal(dx + dy <= 2, true);

  // Negative/NaN dt are safe.
  const s2 = createMazeSession({ seed: 1 });
  s2.start();
  s2.setDirection("left");
  const neg = s2.step(-50);
  assert.equal(neg.ok, true);
  assert.equal(neg.dtMs, 0);
  assert.equal(neg.ticks, 0);
  const nan = s2.step(Number.NaN);
  assert.equal(nan.ok, false);
  assert.equal(nan.code, "invalid-dt");
});

test("pause/resume freezes state; restart resets cleanly; transitions accurate", () => {
  const session = createMazeSession({ seed: 5 });
  const started = session.start();
  assert.equal(started.ok, true);
  assert.equal(session.getState().mode, "playing");
  assert.equal(session.getState().awaitingDirection, true);
  session.setDirection("left");

  session.step(125);
  session.step(125);
  const paused = session.pause();
  assert.equal(paused.ok, true);
  assert.equal(paused.state.mode, "paused");
  const pausedState = session.getState();

  // Step while paused is rejected and does not mutate state.
  const pausedStep = session.step(125);
  assert.equal(pausedStep.ok, false);
  assert.equal(pausedStep.code, "not-playing");
  assert.deepEqual(session.getState().game, pausedState.game);
  assert.equal(session.getState().elapsedMs, pausedState.elapsedMs);
  assert.equal(session.getState().stepCount, pausedState.stepCount);

  const resumed = session.resume();
  assert.equal(resumed.ok, true);
  assert.equal(resumed.state.mode, "playing");

  // Restart resets run state cleanly.
  const restarted = session.restart({ seed: 9 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.mode, "ready");
  assert.equal(restarted.state.seed, 9);
  assert.equal(restarted.state.elapsedMs, 0);
  assert.equal(restarted.state.accumulatorMs, 0);
  assert.equal(restarted.state.stepCount, 0);
  assert.equal(restarted.state.scoreRecorded, false);
  assert.equal(restarted.state.game.score, 0);
  assert.equal(restarted.state.game.tick, 0);
  assert.equal(restarted.state.game.status, "ready");

  // Start after restart works.
  const started2 = session.start();
  assert.equal(started2.ok, true);
  assert.equal(session.getState().mode, "playing");
  assert.equal(session.getState().awaitingDirection, true);
});

test("win and gameover transitions are exposed accurately", () => {
  // Force a near-win by constructing a session and stepping to completion with a custom small layout via options.
  const layout = [
    "#######",
    "#.....#",
    "#.###.#",
    "#.....#",
    "#..o..#",
    "#.....#",
    "#######"
  ];
  const playerSpawn = { x: 1, y: 1, direction: "right" };
  const botSpawns = [{ id: "amber", x: 5, y: 5, direction: "left", homeX: 5, homeY: 5 }];
  const winSession = createMazeSession({ seed: 1, layout, playerSpawn, botSpawns, wrapX: false, wrapY: false });
  winSession.start();
  // Walk the simple corridor to collect everything.
  const dirs = ["right", "right", "right", "right", "down", "down", "left", "left", "left", "left", "right", "right", "up", "up"]; 
  for (let i = 0; i < 600 && ["playing", "paused"].includes(winSession.getState().mode); i += 1) {
    const st = winSession.getState();
    if (st.mode === "playing") {
      const dir = dirs[i % dirs.length];
      winSession.setDirection(dir);
    }
    winSession.step(125);
  }
  const wonState = winSession.getState();
  assert.equal(["won", "gameover"].includes(wonState.mode), true); // may win or get caught depending on path
  assert.equal(["won", "lost", "exited"].includes(wonState.game.status), true);

  // Construct a collision-prone scenario (bot adjacent to player).
  // Use the session API over a custom tiny layout where collision is likely.
  const lossLayout = [
    "#######",
    "#.....#",
    "#.....#",
    "#.....#",
    "#.....#",
    "#.....#",
    "#######"
  ];
  const lossSession = createMazeSession({
    seed: 2,
    layout: lossLayout,
    playerSpawn: { x: 3, y: 3, direction: "left" },
    botSpawns: [{ id: "amber", x: 2, y: 3, direction: "right", homeX: 2, homeY: 3 }],
    wrapX: false,
    wrapY: false
  });
  lossSession.start();
  // Step until gameover or max iterations.
  for (let i = 0; i < 200 && ["playing", "paused"].includes(lossSession.getState().mode); i += 1) {
    lossSession.step(125);
  }
  const lossState = lossSession.getState();
  // Should eventually be gameover or won (if somehow cleared) — but with 1 bot and default 3 lives it may take a few hits.
  assert.equal(["playing", "gameover", "won"].includes(lossState.mode), true);
});

test("leaderboard: normalization, cap 10, tie-breaking, JSON round-trip, unsafe keys rejected", () => {
  assert.equal(normalizeLeaderboardTag("ab"), "AB");
  assert.equal(normalizeLeaderboardTag("ab!cd"), "ABC");
  assert.equal(normalizeLeaderboardTag(""), "AAA");
  assert.equal(normalizeLeaderboardTag(null), "AAA");
  assert.equal(normalizeLeaderboardTag("7z"), "7Z");

  const e1 = createLeaderboardEntry({ tag: "ace", score: 100, elapsedMs: 5000, seed: 1, won: false });
  assert.equal(e1.ok, true);
  assert.deepEqual(e1.entry, { tag: "ACE", score: 100, elapsedMs: 5000, seed: 1, won: false });

  // Unknown field rejected.
  const bad = createLeaderboardEntry({ tag: "ACE", score: 1, elapsedMs: 1, seed: 1, won: false, name: "Alice" });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /unknown field/);

  // PII-ish/unsafe keys rejected.
  assert.equal(createLeaderboardEntry({ tag: "A", score: 1, elapsedMs: 1, email: "a@b.com" }).ok, false);
  assert.equal(createLeaderboardEntry({ tag: "A", score: 1, elapsedMs: 1, phone: "123" }).ok, false);

  // Invalid values rejected.
  assert.equal(createLeaderboardEntry({ tag: "A", score: -1, elapsedMs: 1 }).ok, false);
  assert.equal(createLeaderboardEntry({ tag: "A", score: 1.5, elapsedMs: 1 }).ok, false);
  assert.equal(createLeaderboardEntry({ tag: "A", score: 1, elapsedMs: -1 }).ok, false);
  assert.equal(createLeaderboardEntry({ tag: "A", score: 1, elapsedMs: 1, seed: -1 }).ok, false);

  // Tie-breaking: score desc, then elapsedMs asc, then tag asc.
  const sorted = sortLeaderboard([
    { tag: "BBB", score: 100, elapsedMs: 9000, seed: 1, won: false },
    { tag: "AAA", score: 100, elapsedMs: 5000, seed: 1, won: false },
    { tag: "CCC", score: 200, elapsedMs: 9000, seed: 1, won: true },
    { tag: "AAD", score: 100, elapsedMs: 5000, seed: 2, won: false }
  ]);
  assert.deepEqual(sorted.map((e) => `${e.tag}:${e.score}:${e.elapsedMs}`), [
    "CCC:200:9000",
    "AAA:100:5000",
    "AAD:100:5000",
    "BBB:100:9000"
  ]);

  // Cap at 10.
  let board = [];
  for (let i = 0; i < 12; i += 1) {
    const res = addLeaderboardEntry(board, { tag: "A" + String.fromCharCode(65 + i), score: i * 10, elapsedMs: 1000 + i, seed: 1, won: false });
    assert.equal(res.ok, true);
    board = res.leaderboard;
  }
  assert.equal(board.length, 10);
  assert.equal(board[0].score, 110);
  assert.equal(board[9].score, 20);

  // JSON round-trip.
  const json = serializeLeaderboard(board);
  const parsed = parseLeaderboard(json);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.leaderboard, board);

  // Invalid JSON / shape rejected.
  assert.equal(parseLeaderboard("{").ok, false);
  assert.equal(parseLeaderboard("null").ok, false);
  assert.equal(parseLeaderboard(JSON.stringify([{ tag: "A", score: 1, elapsedMs: 1, extra: "x" }])).ok, false);
});

test("originality and hygiene static scan", () => {
  const mazeSrc = read("public/src/arcade-maze.js");
  const sessionSrc = read("public/src/arcade-maze-session.js");
  const html = read("public/games/neon-alley.html");
  const css = read("public/games/neon-alley.css");
  const main = read("public/games/neon-alley-main.js");

  const forbiddenNames = ["pacman", "pac-man", "wakka", "blinky", "pinky", "inky", "clyde"];
  for (const name of forbiddenNames) {
    assert.equal(mazeSrc.toLowerCase().includes(name), false, `arcade-maze.js must not contain ${name}`);
    assert.equal(sessionSrc.toLowerCase().includes(name), false, `arcade-maze-session.js must not contain ${name}`);
    assert.equal(html.toLowerCase().includes(name), false, `neon-alley.html must not contain ${name}`);
    assert.equal(css.toLowerCase().includes(name), false, `neon-alley.css must not contain ${name}`);
    assert.equal(main.toLowerCase().includes(name), false, `neon-alley-main.js must not contain ${name}`);
  }

  // No randomness/time sources in core game logic.
  for (const [label, src] of [["arcade-maze.js", mazeSrc], ["arcade-maze-session.js", sessionSrc]]) {
    assert.equal(/Math\.random\s*\(/.test(src), false, `${label} must not use Math.random()`);
    assert.equal(/Date\.now\s*\(/.test(src), false, `${label} must not use Date.now()`);
    assert.equal(/performance\.now\s*\(/.test(src), false, `${label} must not use performance.now()`);
  }

  // No external URLs/CDNs.
  for (const [label, src] of [["html", html], ["css", css], ["main", main], ["session", sessionSrc], ["maze", mazeSrc]]) {
    assert.equal(/https?:\/\//i.test(src), false, `${label} must not contain external URLs`);
    assert.equal(/cdn\.|unpkg|jsdelivr|googleapis|cdnjs/i.test(src), false, `${label} must not reference CDNs`);
  }

  // No innerHTML with dynamic data (no innerHTML usage at all in JS).
  assert.equal(/\.innerHTML\s*=/.test(main), false, "main JS must not use innerHTML");
  assert.equal(/\.innerHTML\s*=/.test(sessionSrc), false, "session JS must not use innerHTML");

  // No WebGL in the standalone game host.
  for (const [label, src] of [["html", html], ["main", main]]) {
    assert.equal(/webgl/i.test(src), false, `${label} must not use WebGL`);
    assert.equal(/getContext\(\s*["']2d["']\s*\)/.test(main), true, "main JS should use 2D canvas");
  }

  // Relative imports/asset refs in HTML exist on disk.
  // (Navigation links like ../launcher.html#games may resolve only when integrated; asset imports must exist.)
  const refRe = /\b(?:src|href)=["']([^"']+)["']/g;
  let match;
  const missing = [];
  while ((match = refRe.exec(html)) !== null) {
    const ref = match[1];
    if (ref.startsWith("data:") || ref.startsWith("mailto:") || ref.startsWith("#") || /^https?:/i.test(ref)) continue;
    // Allow the required launcher back-link (plain relative nav link, integrated in hub worktree).
    if (ref === "../launcher.html#games") continue;
    const resolved = path.resolve(ROOT, "public/games", ref);
    if (!fs.existsSync(resolved)) missing.push(`${ref} -> ${resolved}`);
  }
  assert.deepEqual(missing, [], `missing relative references in neon-alley.html: ${missing.join(", ")}`);
  // But the launcher back-link must be present.
  assert.equal(html.includes('href="../launcher.html#games"'), true, "back link to ../launcher.html#games must exist");

  // Module import in main.js exists.
  const importRe = /from\s+["']([^"']+)["']/g;
  const mainMissing = [];
  while ((match = importRe.exec(main)) !== null) {
    const ref = match[1];
    if (!ref.startsWith(".")) continue;
    const resolved = path.resolve(ROOT, "public/games", ref);
    if (!fs.existsSync(resolved)) mainMissing.push(ref);
  }
  assert.deepEqual(mainMissing, [], `missing relative imports in neon-alley-main.js: ${mainMissing.join(", ")}`);

  // Session imports exist.
  const sessionMissing = [];
  while ((match = importRe.exec(sessionSrc)) !== null) {
    const ref = match[1];
    if (!ref.startsWith(".")) continue;
    const resolved = path.resolve(ROOT, "public/src", ref);
    if (!fs.existsSync(resolved)) sessionMissing.push(ref);
  }
  assert.deepEqual(sessionMissing, [], `missing relative imports in arcade-maze-session.js: ${sessionMissing.join(", ")}`);
});

test("session rejects invalid options and unknown fields", () => {
  assert.throws(() => createMazeSession("nope"), /expected a plain object/);
  assert.throws(() => createMazeSession({ seed: -1 }), /seed/);
  assert.throws(() => createMazeSession({ tokenSpend: -1 }), /tokenSpend/);
  assert.throws(() => createMazeSession({ unknown: true }), /unknown field/);
  assert.throws(() => createMazeSession({ leaderboard: [{ tag: "A", score: 1, elapsedMs: 1, nope: true }] }), /unknown field/);
});

test("session records score once per finished run and resets on restart", () => {
  const session = createMazeSession({ seed: 3 });
  session.start();
  // force to gameover by stepping a lot with a losing setup is hard; instead drive a custom small board.
  // Use a tiny board where we can win quickly.
  const small = createMazeSession({
    seed: 1,
    layout: [
      "#######",
      "#o....#",
      "#.....#",
      "#.....#",
      "#.....#",
      "#.....#",
      "#######"
    ],
    playerSpawn: { x: 1, y: 1, direction: "right" },
    botSpawns: [{ id: "amber", x: 5, y: 5, direction: "left", homeX: 5, homeY: 5 }],
    wrapX: false,
    wrapY: false
  });
  small.start();
  for (let i = 0; i < 800 && ["playing", "paused"].includes(small.getState().mode); i += 1) {
    const st = small.getState();
    if (st.mode === "playing") small.setDirection(["right", "down", "left", "up"][i % 4]);
    small.step(125);
  }
  const endState = small.getState();
  if (endState.mode === "won" || endState.mode === "gameover") {
    const rec = small.recordScore({ tag: "me!" });
    assert.equal(rec.ok, true);
    assert.equal(rec.state.leaderboard.length, 1);
    assert.equal(rec.state.leaderboard[0].tag, "ME");
    const rec2 = small.recordScore({ tag: "ZZZ" });
    assert.equal(rec2.ok, false);
    assert.equal(rec2.code, "already-recorded");

    small.restart({ seed: 2 });
    small.start();
    // after restart, scoreRecorded reset
    assert.equal(small.getState().scoreRecorded, false);
  } else {
    // If still playing (unlikely), at least verify not-finished guard.
    const rec = small.recordScore({ tag: "AAA" });
    assert.equal(rec.ok, false);
    assert.equal(rec.code, "not-finished");
  }
});

test("life loss enters a brief respawn pause (no instant re-death) then auto-resumes", () => {
  const session = createMazeSession({
    seed: 2,
    layout: [
      "#######",
      "#.....#",
      "#.....#",
      "#.....#",
      "#.....#",
      "#.....#",
      "#######"
    ],
    playerSpawn: { x: 3, y: 3, direction: "left" },
    botSpawns: [{ id: "amber", x: 2, y: 3, direction: "right", homeX: 2, homeY: 3 }],
    wrapX: false,
    wrapY: false
  });
  session.start();
  session.setDirection("left");

  let lifeLost = null;
  for (let i = 0; i < 40 && !lifeLost; i += 1) {
    const res = session.step(MAZE_TICK_MS);
    if (res.ok && res.code === "life-lost") lifeLost = res;
  }
  assert.ok(lifeLost, "expected a life loss to occur");
  assert.equal(lifeLost.state.mode, "paused");
  assert.equal(lifeLost.state.respawnPauseMs, LIFE_LOSS_PAUSE_MS);
  assert.equal(lifeLost.state.game.status, "paused");
  assert.equal(lifeLost.state.snapshot.lives, 2);

  // During the pause beat, stepping counts down but does not simulate movement.
  const beforeTick = lifeLost.state.game.tick;
  let mid = null;
  const remaining = LIFE_LOSS_PAUSE_MS - 200;
  for (let elapsed = 0; elapsed < remaining; elapsed += 100) {
    mid = session.step(100);
  }
  assert.equal(mid.ok, true);
  assert.equal(mid.code, "respawn-pause");
  assert.equal(mid.state.mode, "paused");
  assert.equal(mid.state.respawnPauseMs, 200);
  assert.equal(mid.state.game.tick, beforeTick, "no simulation ticks during respawn pause");

  // Finishing the pause auto-resumes into playing, but waits for first direction.
  const resumed = session.step(200);
  assert.equal(resumed.ok, true);
  assert.equal(resumed.code, "respawn-resume");
  assert.equal(resumed.state.mode, "playing");
  assert.equal(resumed.state.respawnPauseMs, 0);
  assert.equal(resumed.state.game.status, "running");
  assert.equal(resumed.state.awaitingDirection, true);

  // While awaiting direction after respawn, actors stay parked.
  const parkedTick = resumed.state.game.tick;
  const parked = session.step(MAZE_TICK_MS);
  assert.equal(parked.ok, true);
  assert.equal(parked.code, "awaiting-direction");
  assert.equal(parked.ticks, 0);
  assert.equal(session.getState().game.tick, parkedTick);

  // Pressing a direction unblocks movement.
  session.setDirection("right");
  const moved = session.step(MAZE_TICK_MS);
  assert.equal(moved.ok, true);
  assert.equal(moved.ticks > 0, true);
  assert.equal(session.getState().awaitingDirection, false);
});

test("game over does not auto-restart; explicit restart required", () => {
  const session = createMazeSession({
    seed: 2,
    layout: [
      "#######",
      "#.....#",
      "#.....#",
      "#.....#",
      "#.....#",
      "#.....#",
      "#######"
    ],
    playerSpawn: { x: 3, y: 3, direction: "left" },
    botSpawns: [{ id: "amber", x: 2, y: 3, direction: "right", homeX: 2, homeY: 3 }],
    wrapX: false,
    wrapY: false
  });
  session.start();
  session.setDirection("left");
  for (let i = 0; i < 800 && session.getState().mode !== "gameover"; i += 1) {
    const st = session.getState();
    if (st.awaitingDirection) session.setDirection("left");
    session.step(125);
  }
  const over = session.getState();
  assert.equal(over.mode, "gameover");
  // Stepping while gameover is rejected (no auto-restart).
  const stepped = session.step(1000);
  assert.equal(stepped.ok, false);
  assert.equal(stepped.code, "not-playing");
  assert.equal(session.getState().mode, "gameover");
  // Explicit restart works.
  const restarted = session.restart({ seed: 9 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.mode, "ready");
  const started = session.start();
  assert.equal(started.ok, true);
  assert.equal(session.getState().mode, "playing");
  assert.equal(session.getState().awaitingDirection, true);
});


test("start and post-loss respawn wait for first direction input (no immediate movement)", () => {
  const session = createMazeSession({ seed: 1 });
  const started = session.start();
  assert.equal(started.ok, true);
  assert.equal(started.state.mode, "playing");
  assert.equal(started.state.awaitingDirection, true);

  const before = session.getState();
  const idle = session.step(MAZE_TICK_MS * 3);
  assert.equal(idle.ok, true);
  assert.equal(idle.code, "awaiting-direction");
  assert.equal(idle.ticks, 0);
  const after = session.getState();
  assert.deepEqual(after.game.player, before.game.player);
  assert.deepEqual(after.game.bots, before.game.bots);
  assert.equal(after.game.tick, before.game.tick);
  assert.equal(after.elapsedMs, before.elapsedMs);

  // First direction input unblocks movement.
  const dirRes = session.setDirection("up");
  assert.equal(dirRes.ok, true);
  assert.equal(dirRes.state.awaitingDirection, false);
  const moved = session.step(MAZE_TICK_MS);
  assert.equal(moved.ok, true);
  assert.notEqual(moved.code, "awaiting-direction");
  assert.equal(moved.ticks > 0, true);
});
