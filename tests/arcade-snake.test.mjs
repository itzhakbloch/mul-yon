import assert from "node:assert/strict";
import {
  ARCADE_SNAKE_VERSION,
  DEFAULT_SNAKE_HEIGHT,
  DEFAULT_SNAKE_POINTS_PER_FOOD,
  DEFAULT_SNAKE_SEED,
  DEFAULT_SNAKE_WIDTH,
  MAX_SNAKE_GRID_SIZE,
  MAX_SNAKE_POINTS_PER_FOOD,
  MIN_SNAKE_GRID_SIZE,
  SNAKE_DIRECTIONS,
  SNAKE_OPPOSITES,
  SNAKE_START_LENGTH,
  SNAKE_STATUSES,
  createSnakeGame,
  describeSnakeGame,
  exitSnakeGame,
  parseSnakeGame,
  pauseSnakeGame,
  queueSnakeDirection,
  restartSnakeGame,
  resumeSnakeGame,
  serializeSnakeGame,
  startSnakeGame,
  stepSnakeGame,
  validateSnakeGame
} from "../public/src/arcade-snake.js";

const clone = value => structuredClone(value);
const cellKey = cell => `${cell.x},${cell.y}`;

assert.equal(ARCADE_SNAKE_VERSION, 1);
assert.equal(DEFAULT_SNAKE_WIDTH, 20);
assert.equal(DEFAULT_SNAKE_HEIGHT, 15);
assert.equal(DEFAULT_SNAKE_SEED, 1);
assert.equal(DEFAULT_SNAKE_POINTS_PER_FOOD, 10);
assert.equal(SNAKE_START_LENGTH, 3);
assert.deepEqual([...SNAKE_DIRECTIONS], ["up", "down", "left", "right"]);
assert.deepEqual([...SNAKE_STATUSES], ["ready", "running", "paused", "game-over", "won", "exited"]);
assert.equal(SNAKE_OPPOSITES.up, "down");
assert.equal(SNAKE_OPPOSITES.left, "right");

// ---- Creation and determinism ----
const game = createSnakeGame();
assert.deepEqual(validateSnakeGame(game), []);
assert.equal(game.status, "ready");
assert.deepEqual(game.grid, { width: 20, height: 15 });
assert.deepEqual(game.snake, [{ x: 10, y: 7 }, { x: 9, y: 7 }, { x: 8, y: 7 }]);
assert.equal(game.direction, "right");
assert.equal(game.pendingDirection, "right");
assert.equal(game.score, 0);
assert.equal(game.foodEaten, 0);
assert.equal(game.tick, 0);
assert.ok(game.food);
assert.ok(!game.snake.some(cell => cellKey(cell) === cellKey(game.food)));

assert.deepEqual(createSnakeGame({ seed: 7 }), createSnakeGame({ seed: 7 }), "same seed must produce the same game");
assert.notEqual(createSnakeGame({ seed: 7 }).rngState, createSnakeGame({ seed: 8 }).rngState);

const custom = createSnakeGame({ width: 8, height: 8, seed: 3, pointsPerFood: 25 });
assert.deepEqual(custom.grid, { width: 8, height: 8 });
assert.equal(custom.pointsPerFood, 25);
assert.deepEqual(validateSnakeGame(custom), []);

for (const badOptions of [
  { width: MIN_SNAKE_GRID_SIZE - 1 },
  { width: MAX_SNAKE_GRID_SIZE + 1 },
  { height: MIN_SNAKE_GRID_SIZE - 1 },
  { seed: -1 },
  { seed: 1.5 },
  { seed: 4294967296 },
  { pointsPerFood: 0 },
  { pointsPerFood: MAX_SNAKE_POINTS_PER_FOOD + 1 },
  { extra: true },
  null
]) {
  assert.throws(() => createSnakeGame(badOptions), /Invalid Snake game options/);
}

// ---- Validation ----
for (const mutate of [
  state => { state.version = 2; },
  state => { state.status = "idle"; },
  state => { state.grid.width = 7; },
  state => { state.grid = "none"; },
  state => { state.snake = "none"; },
  state => { state.snake[0] = { x: 20, y: 0 }; },
  state => { state.snake[1] = clone(state.snake[0]); },
  state => { state.snake[2] = { x: 0, y: 0 }; },
  state => { state.snake = [state.snake[1], state.snake[0], state.snake[2]]; },
  state => { state.direction = "sideways"; },
  state => { state.pendingDirection = "left"; },
  state => { state.direction = "up"; },
  state => { state.food = clone(state.snake[0]); },
  state => { state.food = null; },
  state => { state.score = 5; },
  state => { state.foodEaten = 1; },
  state => { state.pointsPerFood = 0; },
  state => { state.rngState = -1; },
  state => { state.tick = -1; },
  state => { state.tick = 1; },
  state => { state.seed = 1.5; },
  state => { state.extra = true; }
]) {
  const bad = clone(game);
  mutate(bad);
  assert.ok(validateSnakeGame(bad).length > 0);
}
assert.ok(validateSnakeGame(null).length > 0);

// ---- Serialization ----
const serialized = serializeSnakeGame(game);
const parsed = parseSnakeGame(serialized);
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.state, game);
assert.notEqual(parsed.state, game, "parsed game must be detached");
parsed.state.grid.width = 8;
assert.equal(parseSnakeGame(serialized).state.grid.width, 20);
assert.equal(parseSnakeGame("not json").ok, false);
assert.equal(parseSnakeGame(JSON.stringify({ ...game, version: 9 })).ok, false);
assert.equal(parseSnakeGame(42).ok, false);
assert.throws(() => serializeSnakeGame({ ...game, version: 9 }), /Invalid Snake game state/);

assert.ok(describeSnakeGame(game).includes("ready"));
assert.ok(describeSnakeGame(game).includes("20×15"));
assert.ok(describeSnakeGame(game).includes("length 3"));
assert.ok(describeSnakeGame({}).includes("unavailable"));

// ---- Start and direction queue ----
const started = startSnakeGame(game);
assert.equal(started.ok, true);
assert.equal(started.code, "started");
assert.equal(started.state.status, "running");
assert.equal(game.status, "ready", "controls must not mutate the source state");
assert.equal(startSnakeGame(started.state).code, "not-ready");

const turned = queueSnakeDirection(started.state, "up");
assert.equal(turned.ok, true);
assert.equal(turned.code, "queued");
assert.equal(turned.state.pendingDirection, "up");
assert.equal(turned.state.direction, "right");
assert.equal(queueSnakeDirection(started.state, "left").code, "reversed");
assert.equal(queueSnakeDirection(started.state, "sideways").code, "invalid-direction");
assert.equal(queueSnakeDirection(game, "up").code, "not-running");

// ---- Stepping, movement, and eating ----
const clearField = clone(started.state);
clearField.food = { x: 0, y: 0 };
assert.deepEqual(validateSnakeGame(clearField), []);
const clearSnapshot = clone(clearField);
const moved = stepSnakeGame(clearField);
assert.equal(moved.ok, true);
assert.equal(moved.code, "stepped");
assert.deepEqual(moved.state.snake[0], { x: 11, y: 7 });
assert.equal(moved.state.snake.length, 3);
assert.equal(moved.state.tick, 1);
assert.deepEqual(clearField, clearSnapshot, "stepping must not mutate the source state");

const turnedStep = stepSnakeGame(queueSnakeDirection(clearField, "up").state);
assert.deepEqual(turnedStep.state.snake[0], { x: 10, y: 6 });
assert.equal(turnedStep.state.direction, "up");
assert.equal(turnedStep.state.pendingDirection, "up");

const hungry = clone(clearField);
hungry.food = { x: 11, y: 7 };
const rngBefore = hungry.rngState;
const ate = stepSnakeGame(hungry);
assert.equal(ate.code, "ate-food");
assert.equal(ate.state.snake.length, 4);
assert.equal(ate.state.foodEaten, 1);
assert.equal(ate.state.score, 10);
assert.notEqual(ate.state.rngState, rngBefore, "eating must advance the seeded PRNG");
assert.ok(!ate.state.snake.some(cell => cellKey(cell) === cellKey(ate.state.food)), "new food must not spawn on the snake");
assert.deepEqual(validateSnakeGame(ate.state), []);

assert.equal(stepSnakeGame(game).code, "not-running");
assert.equal(stepSnakeGame(pauseSnakeGame(started.state).state).code, "not-running");

// Full-board win: a serpentine path leaves one cell ahead of the head.
const width = 8;
const height = 8;
const path = [];
for (let y = 0; y < height; y += 1) {
  if (y % 2 === 0) for (let x = 0; x < width; x += 1) path.push({ x, y });
  else for (let x = width - 1; x >= 0; x -= 1) path.push({ x, y });
}
const directionFor = (from, to) => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 1) return "right";
  if (dx === -1) return "left";
  if (dy === 1) return "down";
  if (dy === -1) return "up";
  return null;
};
const head = path[62];
const direction = directionFor(path[61], head);
assert.equal(directionFor(head, path[63]), direction, "the final cell must lie straight ahead");
const wonCandidate = {
  version: 1,
  status: "running",
  grid: { width, height },
  snake: path.slice(0, 63).reverse(),
  direction,
  pendingDirection: direction,
  food: { ...path[63] },
  score: 600,
  foodEaten: 60,
  pointsPerFood: 10,
  seed: 1,
  rngState: 1,
  tick: 60
};
assert.deepEqual(validateSnakeGame(wonCandidate), []);
const won = stepSnakeGame(wonCandidate);
assert.equal(won.ok, true);
assert.equal(won.code, "won");
assert.equal(won.state.status, "won");
assert.equal(won.state.food, null);
assert.equal(won.state.snake.length, 64);
assert.equal(won.state.score, 610);
assert.deepEqual(validateSnakeGame(won.state), []);
assert.equal(parseSnakeGame(serializeSnakeGame(won.state)).ok, true);
const exitedWon = exitSnakeGame(won.state);
assert.equal(exitedWon.ok, true);
assert.deepEqual(validateSnakeGame(exitedWon.state), []);

// ---- Wall and self collisions ----
const atWall = clone(started.state);
atWall.snake = [{ x: 19, y: 7 }, { x: 18, y: 7 }, { x: 17, y: 7 }];
atWall.direction = "right";
atWall.pendingDirection = "right";
atWall.food = { x: 0, y: 0 };
assert.deepEqual(validateSnakeGame(atWall), []);
const wallHit = stepSnakeGame(atWall);
assert.equal(wallHit.code, "game-over");
assert.equal(wallHit.state.status, "game-over");
assert.equal(wallHit.state.snake.length, 3);

const coiled = clone(started.state);
coiled.snake = [{ x: 5, y: 5 }, { x: 4, y: 5 }, { x: 4, y: 6 }, { x: 5, y: 6 }, { x: 6, y: 6 }];
coiled.direction = "right";
coiled.pendingDirection = "down";
coiled.food = { x: 10, y: 10 };
coiled.foodEaten = 2;
coiled.score = 20;
coiled.tick = 2;
assert.deepEqual(validateSnakeGame(coiled), []);
const selfHit = stepSnakeGame(coiled);
assert.equal(selfHit.code, "game-over");
assert.equal(selfHit.state.status, "game-over");

// Moving into the tail cell is legal when the tail moves away.
const tailAhead = clone(started.state);
tailAhead.snake = [
  { x: 5, y: 5 }, { x: 4, y: 5 }, { x: 4, y: 4 }, { x: 5, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 5 }
];
tailAhead.direction = "right";
tailAhead.pendingDirection = "right";
tailAhead.food = { x: 0, y: 0 };
tailAhead.foodEaten = 3;
tailAhead.score = 30;
tailAhead.tick = 3;
assert.deepEqual(validateSnakeGame(tailAhead), []);
const tailMove = stepSnakeGame(tailAhead);
assert.equal(tailMove.code, "stepped");
assert.equal(tailMove.state.status, "running");
assert.equal(tailMove.state.snake.length, 6);
assert.deepEqual(tailMove.state.snake[0], { x: 6, y: 5 });

// ---- Pause, resume, exit, restart ----
const paused = pauseSnakeGame(started.state);
assert.equal(paused.code, "paused");
assert.equal(paused.state.status, "paused");
assert.equal(pauseSnakeGame(game).code, "not-running");
assert.equal(queueSnakeDirection(paused.state, "up").code, "not-running");

const resumed = resumeSnakeGame(paused.state);
assert.equal(resumed.code, "resumed");
assert.equal(resumed.state.status, "running");
assert.equal(resumeSnakeGame(started.state).code, "not-paused");

const exited = exitSnakeGame(paused.state);
assert.equal(exited.code, "exited");
assert.equal(exited.state.status, "exited");
assert.equal(exitSnakeGame(exited.state).code, "already-exited");
assert.equal(startSnakeGame(exited.state).code, "not-ready");

const restarted = restartSnakeGame(wallHit.state);
assert.equal(restarted.ok, true);
assert.equal(restarted.code, "restarted");
assert.equal(restarted.state.status, "ready");
assert.equal(restarted.state.seed, wallHit.state.seed);
assert.equal(restarted.state.grid.width, 20);
assert.equal(restarted.state.snake.length, 3);
assert.equal(restarted.state.score, 0);
const reseeded = restartSnakeGame(wallHit.state, { seed: 99 });
assert.equal(reseeded.state.seed, 99);
assert.equal(restartSnakeGame(wallHit.state, { seed: -1 }).code, "invalid-options");
assert.equal(restartSnakeGame(wallHit.state, { extra: true }).code, "invalid-options");

// ---- Determinism across a played sequence ----
const play = seed => {
  let state = startSnakeGame(createSnakeGame({ seed })).state;
  for (let index = 0; index < 5; index += 1) state = stepSnakeGame(state).state;
  return state;
};
assert.deepEqual(play(11), play(11));
assert.equal(play(11).tick, 5);

console.log(
  "Snake tests OK: seeded determinism, grid/wall/self collision, tail movement, growth and scoring, pause/exit/restart, full-board win, serialization, and validation."
);
