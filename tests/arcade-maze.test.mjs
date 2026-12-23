import assert from "node:assert/strict";
import {
  ARCADE_MAZE_VERSION,
  DEFAULT_MAZE_BOT_SPAWNS,
  DEFAULT_MAZE_LAYOUT,
  DEFAULT_MAZE_LIVES,
  DEFAULT_MAZE_PLAYER_SPAWN,
  DEFAULT_MAZE_SEED,
  DEFAULT_MAZE_WRAP_X,
  DEFAULT_POINTS_PER_BOT,
  DEFAULT_POINTS_PER_DOT,
  DEFAULT_POINTS_PER_POWER,
  DEFAULT_POWER_DURATION_TICKS,
  DEFAULT_RESPAWN_INVULNERABLE_TICKS,
  MAZE_DIRECTIONS,
  MAZE_OPPOSITES,
  MAZE_STATUSES,
  MAX_MAZE_LIVES,
  MAX_MAZE_SCORE,
  createMazeGame,
  describeMazeGame,
  exitMazeGame,
  getMazeGameSnapshot,
  parseMazeGame,
  pauseMazeGame,
  restartMazeGame,
  resumeMazeGame,
  serializeMazeGame,
  setMazeDirection,
  startMazeGame,
  stepMazeGame,
  togglePauseMazeGame,
  validateMazeGame
} from "../public/src/arcade-maze.js";
import { assertIncludesAll } from "./helpers/prose-assertions.mjs";

const clone = value => structuredClone(value);
const cellKey = cell => `${cell.x},${cell.y}`;

assert.equal(ARCADE_MAZE_VERSION, 1);
assert.deepEqual([...MAZE_STATUSES], ["ready", "running", "paused", "won", "lost", "exited"]);
assert.deepEqual([...MAZE_DIRECTIONS], ["up", "down", "left", "right"]);
assert.equal(MAZE_OPPOSITES.up, "down");
assert.equal(MAZE_OPPOSITES.left, "right");
assert.equal(DEFAULT_MAZE_SEED, 1);
assert.equal(DEFAULT_MAZE_LIVES, 3);
assert.equal(DEFAULT_MAZE_WRAP_X, true);
assert.equal(DEFAULT_POINTS_PER_DOT, 10);
assert.equal(DEFAULT_POINTS_PER_POWER, 50);
assert.equal(DEFAULT_POINTS_PER_BOT, 200);
assert.equal(DEFAULT_POWER_DURATION_TICKS, 20);
assert.equal(DEFAULT_RESPAWN_INVULNERABLE_TICKS, 3);

// ---- Creation and determinism ----
const game = createMazeGame();
assert.deepEqual(validateMazeGame(game), []);
assert.equal(game.status, "ready");
assert.equal(game.theme, "neon-alley");
assert.deepEqual(game.grid, { width: 15, height: 11 });
assert.deepEqual(game.player, { x: 7, y: 7, direction: "left", pendingDirection: "left" });
assert.deepEqual(game.playerSpawn, { x: 7, y: 7, direction: "left" });
assert.equal(game.bots.length, 3);
assert.deepEqual(game.botSpawns.map(b => b.id), ["amber", "cobalt", "rose"]);
assert.equal(game.score, 0);
assert.equal(game.lives, 3);
assert.equal(game.maxLives, 3);
assert.equal(game.tick, 0);
assert.equal(game.dotsEaten, 0);
assert.equal(game.botsCaught, 0);
assert.equal(game.powerTicksRemaining, 0);
assert.equal(game.invulnerableTicksRemaining, 0);
assert.ok(game.totalDots > 0);
assert.equal(game.dots.length + game.powers.length, game.totalDots);
assert.equal(game.powers.length, 4);
assert.ok(!game.dots.some(d => d.x === 7 && d.y === 7), "player spawn must not sit on a dot");
assert.ok(game.layout.length === 11);

assert.deepEqual(createMazeGame({ seed: 7 }), createMazeGame({ seed: 7 }), "same seed must produce same game");
assert.notDeepEqual(createMazeGame({ seed: 7 }).rngState, createMazeGame({ seed: 8 }).rngState);

// custom options
const custom = createMazeGame({
  seed: 42, lives: 5, pointsPerDot: 1, pointsPerPower: 2, pointsPerBot: 3,
  powerDurationTicks: 5, respawnInvulnerableTicks: 2, wrapX: false, wrapY: false, maxScore: 5000
});
assert.equal(custom.seed, 42);
assert.equal(custom.lives, 5);
assert.equal(custom.maxLives, 5);
assert.deepEqual(custom.wrap, { x: false, y: false });
assert.equal(custom.maxScore, 5000);
assert.deepEqual(validateMazeGame(custom), []);

for (const bad of [
  null,
  { seed: -1 }, { seed: 1.5 }, { seed: 4294967296 },
  { lives: 0 }, { lives: MAX_MAZE_LIVES + 1 },
  { pointsPerDot: 0 }, { pointsPerPower: 0 }, { pointsPerBot: 0 }, { pointsPerDot: 10001 },
  { powerDurationTicks: 0 }, { powerDurationTicks: 201 },
  { respawnInvulnerableTicks: -1 }, { respawnInvulnerableTicks: 31 },
  { wrapX: "yes" }, { wrapY: 1 },
  { maxScore: 0 }, { maxScore: MAX_MAZE_SCORE + 1 },
  { layout: ["###"] },
  { extra: true },
  { playerSpawn: { x: 0, y: 0, direction: "left" } },
  { botSpawns: [] },
  { botSpawns: [{ id: "amber", x: 0, y: 0, direction: "left" }] }
]) {
  assert.throws(() => createMazeGame(bad), /Invalid Neon Alley options/);
}

// ---- Validation ----
for (const mutate of [
  s => { s.version = 2; },
  s => { s.status = "bogus"; },
  s => { s.theme = "pacman"; },
  s => { s.grid.width = 2; },
  s => { s.grid = null; },
  s => { s.wrap.x = "no"; },
  s => { s.player.x = -1; },
  s => { s.player.direction = "sideways"; },
  s => { s.player.pendingDirection = "sideways"; },
  s => { s.playerSpawn.x = -1; },
  s => { s.bots = []; },
  s => { s.bots[0].id = "Bad"; },
  s => { s.bots[0].mode = "sleep"; },
  s => { s.bots[0].x = 0; s.bots[0].y = 0; },
  s => { s.botSpawns[0].id = "nope"; },
  s => { s.score = -1; },
  s => { s.score = s.maxScore + 1; },
  s => { s.lives = -1; },
  s => { s.lives = s.maxLives + 1; },
  s => { s.maxLives = 0; },
  s => { s.pointsPerDot = 0; },
  s => { s.powerDurationTicks = 0; },
  s => { s.powerTicksRemaining = -1; },
  s => { s.invulnerableTicksRemaining = -1; },
  s => { s.respawnInvulnerableTicks = -1; },
  s => { s.dotsEaten = -1; },
  s => { s.totalDots = 0; },
  s => { s.botsCaught = -1; },
  s => { s.tick = -1; },
  s => { s.seed = 1.5; },
  s => { s.rngState = -1; },
  s => { s.layout = null; },
  s => { s.layout[0] = "??"; },
  s => { s.dots.push({ x: 1, y: 1 }); },
  s => { s.powers.push({ x: 1, y: 1 }); },
  s => { s.powers.push({ ...s.dots[0] }); },
  s => { s.totalDots = 999; },
  s => { s.status = "won"; s.dots = [{ x: 2, y: 1 }]; },
  s => { s.status = "lost"; s.lives = 1; },
  s => { s.status = "ready"; s.tick = 1; },
  s => { s.status = "ready"; s.score = 1; },
  s => { s.extra = true; }
]) {
  const bad = clone(game);
  mutate(bad);
  assert.ok(validateMazeGame(bad).length > 0, `expected validation error for mutation: ${mutate.toString()}`);
}
assert.ok(validateMazeGame(null).length > 0);

// ---- Serialization / parse / describe / snapshot ----
const raw = serializeMazeGame(game);
const parsed = parseMazeGame(raw);
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.state, game);
assert.notEqual(parsed.state, game);
parsed.state.score = 999;
assert.equal(game.score, 0);
assert.equal(parseMazeGame("not json").ok, false);
assert.equal(parseMazeGame(JSON.stringify({ ...game, version: 9 })).ok, false);
assert.equal(parseMazeGame(42).ok, false);
assert.throws(() => serializeMazeGame({ ...game, version: 9 }), /Invalid Neon Alley state/);

const desc = describeMazeGame(game);
assertIncludesAll(desc, ["Neon Alley", "ready", "15×11", "score 0"], "maze game description");
assert.ok(describeMazeGame({}).includes("unavailable"));

const snap = getMazeGameSnapshot(game);
assert.equal(snap.ok, true);
assert.equal(snap.snapshot.status, "ready");
assert.equal(snap.snapshot.theme, "neon-alley");
assert.equal(snap.snapshot.won, false);
assert.equal(snap.snapshot.lost, false);
assert.equal(snap.snapshot.dotsRemaining, game.totalDots);
assert.deepEqual(snap.snapshot.player, { x: 7, y: 7, direction: "left" });
assert.equal(snap.snapshot.bots.length, 3);
assert.equal(getMazeGameSnapshot({}).ok, false);


// ---- Start and direction queue ----
const started = startMazeGame(game);
assert.equal(started.ok, true);
assert.equal(started.code, "started");
assert.equal(started.state.status, "running");
assert.equal(game.status, "ready", "start must not mutate source");
assert.equal(startMazeGame(started.state).code, "not-ready");

const queued = setMazeDirection(started.state, "up");
assert.equal(queued.ok, true);
assert.equal(queued.code, "queued");
assert.equal(queued.state.player.pendingDirection, "up");
assert.equal(queued.state.player.direction, "left", "direction applies on step, not immediately");
assert.equal(started.state.player.pendingDirection, "left", "queue must not mutate source");
assert.equal(setMazeDirection(game, "up").code, "not-running");
assert.equal(setMazeDirection(started.state, "sideways").code, "invalid-direction");

// ---- Stepping, movement, wall blocking, queued turn ----
const stepped = stepMazeGame(started.state);
assert.equal(stepped.ok, true);
assert.equal(stepped.code, "stepped");
assert.equal(stepped.state.tick, 1);
assert.deepEqual({ x: stepped.state.player.x, y: stepped.state.player.y }, { x: 6, y: 7 }, "player moves left");
assert.equal(started.state.tick, 0, "step must not mutate source");

const turnUp = startMazeGame(createMazeGame());
const turnState = clone(turnUp.state);
turnState.player = { x: 7, y: 3, direction: "left", pendingDirection: "left" };
turnState.dots = turnState.dots.filter(d => !(d.x === 7 && d.y === 3) && !(d.x === 7 && d.y === 2));
turnState.powers = turnState.powers.filter(d => !(d.x === 7 && d.y === 3));
turnState.totalDots = turnState.dots.length + turnState.powers.length;
assert.deepEqual(validateMazeGame(turnState), []);
const turnQueued = setMazeDirection(turnState, "up").state;
const turnStepped = stepMazeGame(turnQueued);
assert.equal(turnStepped.ok, true);
assert.deepEqual({ x: turnStepped.state.player.x, y: turnStepped.state.player.y }, { x: 7, y: 2 });
assert.equal(turnStepped.state.player.direction, "up");

const blocked = clone(startMazeGame(createMazeGame()).state);
blocked.player = { x: 1, y: 1, direction: "up", pendingDirection: "up" };
blocked.dots = blocked.dots.filter(d => !(d.x === 1 && d.y === 1));
blocked.powers = blocked.powers.filter(d => !(d.x === 1 && d.y === 1));
blocked.totalDots = blocked.dots.length + blocked.powers.length;
assert.deepEqual(validateMazeGame(blocked), []);
const blockedStep = stepMazeGame(blocked);
assert.equal(blockedStep.ok, true);
assert.deepEqual({ x: blockedStep.state.player.x, y: blockedStep.state.player.y }, { x: 1, y: 1 }, "wall blocks movement");
assert.equal(blockedStep.state.player.direction, "up");

const corner = clone(startMazeGame(createMazeGame()).state);
corner.player = { x: 1, y: 1, direction: "right", pendingDirection: "up" };
corner.dots = corner.dots.filter(d => !(d.x === 1 && d.y === 1) && !(d.x === 2 && d.y === 1));
corner.powers = corner.powers.filter(d => !(d.x === 1 && d.y === 1));
corner.totalDots = corner.dots.length + corner.powers.length;
assert.deepEqual(validateMazeGame(corner), []);
const cornerStep = stepMazeGame(corner);
assert.deepEqual({ x: cornerStep.state.player.x, y: cornerStep.state.player.y }, { x: 2, y: 1 });
assert.equal(cornerStep.state.player.direction, "right");

// ---- Wrap tunnel ----
const wrapGame = clone(startMazeGame(createMazeGame()).state);
wrapGame.player = { x: 0, y: 5, direction: "left", pendingDirection: "left" };
wrapGame.dots = wrapGame.dots.filter(d => !(d.x === 0 && d.y === 5) && !(d.x === 14 && d.y === 5));
wrapGame.powers = [];
wrapGame.totalDots = wrapGame.dots.length;
assert.deepEqual(validateMazeGame(wrapGame), []);
const wrapped = stepMazeGame(wrapGame);
assert.equal(wrapped.ok, true);
assert.deepEqual({ x: wrapped.state.player.x, y: wrapped.state.player.y }, { x: 14, y: 5 }, "wrap tunnel moves to opposite edge");

const noWrap = clone(wrapGame);
noWrap.wrap = { x: false, y: false };
assert.deepEqual(validateMazeGame(noWrap), []);
const noWrapped = stepMazeGame(noWrap);
assert.deepEqual({ x: noWrapped.state.player.x, y: noWrapped.state.player.y }, { x: 0, y: 5 }, "disabled wrap blocks at edge");

// ---- Dot / power collection and scoring ----
const scoreGame = clone(startMazeGame(createMazeGame()).state);
scoreGame.player = { x: 2, y: 1, direction: "right", pendingDirection: "right" };
scoreGame.bots = scoreGame.bots.map(b => ({ ...b, x: 13, y: 9, homeX: 13, homeY: 9 }));
scoreGame.botSpawns = scoreGame.bots.map(b => ({ id: b.id, x: b.x, y: b.y, direction: b.direction, homeX: b.homeX, homeY: b.homeY }));
if (!scoreGame.dots.some(d => d.x === 3 && d.y === 1)) scoreGame.dots.push({ x: 3, y: 1 });
scoreGame.powers = scoreGame.powers.filter(p => !(p.x === 3 && p.y === 1));
scoreGame.dots = scoreGame.dots.filter(d => !(d.x === 2 && d.y === 1));
scoreGame.totalDots = scoreGame.dots.length + scoreGame.powers.length;
assert.deepEqual(validateMazeGame(scoreGame), []);
const beforeDots = scoreGame.dots.length;
const ateDot = stepMazeGame(scoreGame);
assert.equal(ateDot.state.score, 10);
assert.equal(ateDot.state.dotsEaten, 1);
assert.equal(ateDot.state.dots.length, beforeDots - 1);

const powerGame = clone(startMazeGame(createMazeGame({ powerDurationTicks: 5 })).state);
powerGame.player = { x: 2, y: 1, direction: "left", pendingDirection: "left" };
powerGame.bots = powerGame.bots.map(b => ({ ...b, x: 13, y: 9, homeX: 13, homeY: 9, mode: "chase" }));
powerGame.botSpawns = powerGame.bots.map(b => ({ id: b.id, x: b.x, y: b.y, direction: b.direction, homeX: b.homeX, homeY: b.homeY }));
powerGame.dots = powerGame.dots.filter(d => !(d.x === 2 && d.y === 1) && !(d.x === 1 && d.y === 1));
powerGame.powers = [{ x: 1, y: 1 }];
powerGame.totalDots = powerGame.dots.length + powerGame.powers.length;
assert.deepEqual(validateMazeGame(powerGame), []);
const atePower = stepMazeGame(powerGame);
assert.equal(atePower.state.score, 50);
assert.equal(atePower.state.powerTicksRemaining, 5);
assert.equal(atePower.state.powers.length, 0);

// ---- Power window timing ----
let timerState = atePower.state;
for (let i = 0; i < 5; i += 1) {
  timerState = clone(timerState);
  timerState.bots = timerState.bots.map(b => ({ ...b, x: 13, y: 9, homeX: 13, homeY: 9 }));
  timerState.player = { x: 1, y: 1, direction: "up", pendingDirection: "up" };
  assert.deepEqual(validateMazeGame(timerState), []);
  timerState = stepMazeGame(timerState).state;
}
assert.equal(timerState.powerTicksRemaining, 0, "power window expires after duration ticks");

// ---- Collision, life loss, respawn, invulnerability ----
const collide = clone(startMazeGame(createMazeGame({ lives: 2, respawnInvulnerableTicks: 2 })).state);
collide.player = { x: 7, y: 5, direction: "left", pendingDirection: "left" };
collide.bots = [{ id: "amber", x: 6, y: 5, direction: "right", pendingDirection: "right", mode: "chase", homeX: 6, homeY: 5 }];
collide.botSpawns = [{ id: "amber", x: 6, y: 5, direction: "left", homeX: 6, homeY: 5 }];
collide.dots = collide.dots.filter(d => !(d.x === 7 && d.y === 5) && !(d.x === 6 && d.y === 5));
collide.powers = [];
collide.totalDots = collide.dots.length;
collide.powerTicksRemaining = 0;
assert.deepEqual(validateMazeGame(collide), []);
const hit = stepMazeGame(collide);
assert.equal(hit.ok, true);
assert.equal(hit.code, "life-lost");
assert.equal(hit.state.lives, 1);
assert.equal(hit.state.status, "running");
assert.equal(hit.state.invulnerableTicksRemaining, 2);
assert.deepEqual({ x: hit.state.player.x, y: hit.state.player.y }, { x: hit.state.playerSpawn.x, y: hit.state.playerSpawn.y }, "player respawns");
assert.deepEqual({ x: hit.state.bots[0].x, y: hit.state.bots[0].y }, { x: 6, y: 5 }, "bot respawns");

const shielded = clone(hit.state);
shielded.player = { x: 7, y: 5, direction: "left", pendingDirection: "left" };
shielded.bots = [{ id: "amber", x: 6, y: 5, direction: "right", pendingDirection: "right", mode: "chase", homeX: 6, homeY: 5 }];
shielded.dots = shielded.dots.filter(d => !(d.x === 7 && d.y === 5) && !(d.x === 6 && d.y === 5));
shielded.totalDots = shielded.dots.length;
assert.deepEqual(validateMazeGame(shielded), []);
const shieldStep = stepMazeGame(shielded);
assert.notEqual(shieldStep.code, "lost");
assert.notEqual(shieldStep.code, "life-lost");
assert.equal(shieldStep.state.lives, 1, "invulnerable player keeps life");

const catchGame = clone(startMazeGame(createMazeGame({ pointsPerBot: 200 })).state);
catchGame.player = { x: 7, y: 5, direction: "right", pendingDirection: "right" };
catchGame.bots = [{ id: "amber", x: 8, y: 5, direction: "left", pendingDirection: "left", mode: "flee", homeX: 6, homeY: 5 }];
catchGame.botSpawns = [{ id: "amber", x: 6, y: 5, direction: "left", homeX: 6, homeY: 5 }];
catchGame.powerTicksRemaining = 5;
catchGame.dots = catchGame.dots.filter(d => !(d.x === 7 && d.y === 5) && !(d.x === 8 && d.y === 5));
catchGame.powers = [];
catchGame.totalDots = catchGame.dots.length;
assert.deepEqual(validateMazeGame(catchGame), []);
const caught = stepMazeGame(catchGame);
assert.equal(caught.state.botsCaught, 1);
assert.equal(caught.state.score, 200);
assert.deepEqual({ x: caught.state.bots[0].x, y: caught.state.bots[0].y }, { x: 6, y: 5 }, "caught bot returns home");
assert.equal(caught.state.lives, 3);

// ---- Pause / resume / exit / input gating ----
const paused = pauseMazeGame(started.state);
assert.equal(paused.code, "paused");
assert.equal(paused.state.status, "paused");
assert.equal(pauseMazeGame(game).code, "not-running");
assert.equal(setMazeDirection(paused.state, "up").code, "not-running");
assert.equal(stepMazeGame(paused.state).code, "not-running");

const resumed = resumeMazeGame(paused.state);
assert.equal(resumed.code, "resumed");
assert.equal(resumed.state.status, "running");
assert.equal(resumeMazeGame(started.state).code, "not-paused");

const toggled = togglePauseMazeGame(started.state);
assert.equal(toggled.code, "paused");
const toggledBack = togglePauseMazeGame(toggled.state);
assert.equal(toggledBack.code, "resumed");
assert.equal(togglePauseMazeGame(game).code, "not-pausable");

const exited = exitMazeGame(paused.state);
assert.equal(exited.code, "exited");
assert.equal(exited.state.status, "exited");
assert.equal(exitMazeGame(exited.state).code, "already-exited");
assert.equal(startMazeGame(exited.state).code, "not-ready");

// ---- Win ----
const winGame = clone(startMazeGame(createMazeGame()).state);
winGame.player = { x: 2, y: 1, direction: "right", pendingDirection: "right" };
winGame.bots = winGame.bots.map(b => ({ ...b, x: 13, y: 9, homeX: 13, homeY: 9 }));
winGame.botSpawns = winGame.bots.map(b => ({ id: b.id, x: b.x, y: b.y, direction: b.direction, homeX: b.homeX, homeY: b.homeY }));
winGame.dots = [{ x: 3, y: 1 }];
winGame.powers = [];
winGame.totalDots = 5;
winGame.dotsEaten = 4;
winGame.score = 40;
assert.deepEqual(validateMazeGame(winGame), []);
const won = stepMazeGame(winGame);
assert.equal(won.ok, true);
assert.equal(won.code, "won");
assert.equal(won.state.status, "won");
assert.equal(won.state.dots.length, 0);
assert.equal(won.state.powers.length, 0);
assert.equal(won.state.score, 50);
const snapWon = getMazeGameSnapshot(won.state);
assert.equal(snapWon.ok, true);
assert.equal(snapWon.snapshot.won, true);

// ---- Loss ----
const loseGame = clone(startMazeGame(createMazeGame({ lives: 1, respawnInvulnerableTicks: 0 })).state);
loseGame.player = { x: 7, y: 5, direction: "left", pendingDirection: "left" };
loseGame.bots = [{ id: "amber", x: 6, y: 5, direction: "right", pendingDirection: "right", mode: "chase", homeX: 6, homeY: 5 }];
loseGame.botSpawns = [{ id: "amber", x: 6, y: 5, direction: "left", homeX: 6, homeY: 5 }];
loseGame.dots = loseGame.dots.filter(d => !(d.x === 7 && d.y === 5) && !(d.x === 6 && d.y === 5));
loseGame.powers = [];
loseGame.totalDots = loseGame.dots.length;
loseGame.powerTicksRemaining = 0;
assert.deepEqual(validateMazeGame(loseGame), []);
const lost = stepMazeGame(loseGame);
assert.equal(lost.ok, true);
assert.equal(lost.code, "lost");
assert.equal(lost.state.status, "lost");
assert.equal(lost.state.lives, 0);
const snapLost = getMazeGameSnapshot(lost.state);
assert.equal(snapLost.snapshot.lost, true);

// ---- Restart ----
const restarted = restartMazeGame(lost.state);
assert.equal(restarted.ok, true);
assert.equal(restarted.code, "restarted");
assert.equal(restarted.state.status, "ready");
assert.equal(restarted.state.score, 0);
assert.equal(restarted.state.lives, lost.state.maxLives);
assert.equal(restarted.state.seed, lost.state.seed);
assert.equal(restarted.state.tick, 0);
const reseeded = restartMazeGame(lost.state, { seed: 99 });
assert.equal(reseeded.state.seed, 99);
assert.equal(restartMazeGame(lost.state, { seed: -1 }).code, "invalid-options");
assert.equal(restartMazeGame(lost.state, { extra: true }).code, "invalid-options");

// ---- Determinism across played sequence ----
const play = seed => {
  let state = startMazeGame(createMazeGame({ seed })).state;
  for (let i = 0; i < 8; i += 1) {
    if (i === 2) state = setMazeDirection(state, "up").state;
    if (i === 5) state = setMazeDirection(state, "right").state;
    const res = stepMazeGame(state);
    state = res.state;
    if (state.status !== "running") break;
  }
  return state;
};
const runA = play(11);
const runB = play(11);
assert.deepEqual(runA, runB, "same seed + same inputs must produce same result");
const runC = play(12);
const runD = play(12);
assert.deepEqual(runC, runD, "same seed + same inputs must produce same result (alt seed)");
// Different seeds should at least produce valid states; paths may diverge depending on layout.
assert.deepEqual(validateMazeGame(runC), []);

// ---- Immutability ----
const imm = startMazeGame(createMazeGame()).state;
const immCopy = clone(imm);
stepMazeGame(imm);
setMazeDirection(imm, "up");
pauseMazeGame(imm);
assert.deepEqual(imm, immCopy, "functions must not mutate input state");

console.log("Neon Alley tests OK: determinism, validation, walls, wrap, queued turns, scoring, power window, collisions, invulnerability, pause/resume/exit, win/loss, restart, serialization, immutability.");

// ---- Buffered turn (pre-turn before intersection) + 180 reversal ----
{
  const layout = [
    "#######",
    "#######",
    "#.....#",
    "###.###",
    "#.....#",
    "#######",
    "#######"
  ];
  // Player starts moving right along row 2. Down is blocked at (1,2),(2,2) but open at (3,2).
  let state = startMazeGame(createMazeGame({
    seed: 1,
    layout,
    playerSpawn: { x: 1, y: 2, direction: "right" },
    botSpawns: [{ id: "amber", x: 5, y: 4, direction: "left", homeX: 5, homeY: 4 }],
    wrapX: false,
    wrapY: false
  })).state;
  // Clear dots around path to make movement deterministic/easy to assert.
  state = clone(state);
  state.dots = state.dots.filter(d => !((d.y === 2 && d.x >= 1 && d.x <= 4) || (d.x === 3 && d.y >= 2 && d.y <= 4)));
  state.powers = [];
  state.totalDots = state.dots.length;
  state.invulnerableTicksRemaining = 30;
  assert.deepEqual(validateMazeGame(state), []);

  // Press DOWN well before the intersection (while at x=1, down is blocked).
  state = setMazeDirection(state, "down").state;
  assert.equal(state.player.pendingDirection, "down");
  assert.equal(state.player.direction, "right");

  // Step 1: moves right to (2,2); down still blocked at (2,2) so buffer must persist.
  let res = stepMazeGame(state);
  assert.equal(res.ok, true);
  assert.deepEqual({ x: res.state.player.x, y: res.state.player.y }, { x: 2, y: 2 });
  assert.equal(res.state.player.direction, "right", "still moving right before intersection");
  assert.equal(res.state.player.pendingDirection, "down", "queued turn must persist across blocked ticks");

  // Step 2: moves right to (3,2); down still blocked at (2,2) was why we fell back, but now at (3,2) down is open.
  res = stepMazeGame(res.state);
  assert.equal(res.ok, true);
  assert.deepEqual({ x: res.state.player.x, y: res.state.player.y }, { x: 3, y: 2 });
  assert.equal(res.state.player.direction, "right");
  assert.equal(res.state.player.pendingDirection, "down", "queued turn must persist until intersection is reached");

  // Step 3: at intersection (3,2) buffered DOWN executes immediately (no wall-stop needed).
  res = stepMazeGame(res.state);
  assert.equal(res.ok, true);
  assert.deepEqual({ x: res.state.player.x, y: res.state.player.y }, { x: 3, y: 3 }, "must turn down at intersection");
  assert.equal(res.state.player.direction, "down");

  // 180° reversal mid-corridor: moving down at (3,3), press UP and it should reverse immediately.
  const rev = setMazeDirection(res.state, "up").state;
  const revStep = stepMazeGame(rev);
  assert.equal(revStep.ok, true);
  assert.deepEqual({ x: revStep.state.player.x, y: revStep.state.player.y }, { x: 3, y: 2 }, "180 reversal must be immediate");
  assert.equal(revStep.state.player.direction, "up");
}

// ---- Buffered turn can be overwritten by a second tap before arrival ----
{
  const layout = [
    "#######",
    "#######",
    "#.....#",
    "###.###",
    "#.....#",
    "#######",
    "#######"
  ];
  let state = startMazeGame(createMazeGame({
    seed: 2,
    layout,
    playerSpawn: { x: 1, y: 2, direction: "right" },
    botSpawns: [{ id: "amber", x: 5, y: 4, direction: "left", homeX: 5, homeY: 4 }],
    wrapX: false,
    wrapY: false
  })).state;
  state = clone(state);
  state.dots = state.dots.filter(d => !((d.y === 2 && d.x >= 1 && d.x <= 5) || (d.x === 3 && (d.y === 3 || d.y === 4))));
  state.powers = [];
  state.totalDots = state.dots.length;
  state.invulnerableTicksRemaining = 30;
  assert.deepEqual(validateMazeGame(state), []);

  // Queue down early, then overwrite with up before intersection is reached.
  state = setMazeDirection(state, "down").state;
  state = stepMazeGame(state).state; // moved to (2,2), still buffered down
  assert.equal(state.player.pendingDirection, "down");
  // Overwrite with up (also blocked here, but it's the latest intent).
  state = setMazeDirection(state, "up").state;
  assert.equal(state.player.pendingDirection, "up");
  const stepped = stepMazeGame(state).state; // reaches (3,2), up is blocked there but right is open; pending should remain up
  assert.deepEqual({ x: stepped.player.x, y: stepped.player.y }, { x: 3, y: 2 });
  assert.equal(stepped.player.pendingDirection, "up", "latest tap overwrites previous queued direction");
}
