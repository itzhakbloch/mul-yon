// Deterministic Snake mini-game state machine.
// Pure and platform-neutral: no DOM, canvas, timers, storage, or randomness
// beyond the seeded PRNG state carried inside the game state itself.

export const ARCADE_SNAKE_VERSION = 1;
export const SNAKE_STATUSES = Object.freeze(["ready", "running", "paused", "game-over", "won", "exited"]);
export const SNAKE_DIRECTIONS = Object.freeze(["up", "down", "left", "right"]);
export const SNAKE_OPPOSITES = Object.freeze({ up: "down", down: "up", left: "right", right: "left" });
export const SNAKE_START_LENGTH = 3;
export const MIN_SNAKE_GRID_SIZE = 8;
export const MAX_SNAKE_GRID_SIZE = 48;
export const DEFAULT_SNAKE_WIDTH = 20;
export const DEFAULT_SNAKE_HEIGHT = 15;
export const DEFAULT_SNAKE_SEED = 1;
export const DEFAULT_SNAKE_POINTS_PER_FOOD = 10;
export const MAX_SNAKE_POINTS_PER_FOOD = 1000;

const DIRECTION_VECTORS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 })
});

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const STATE_KEYS = new Set([
  "version",
  "status",
  "grid",
  "snake",
  "direction",
  "pendingDirection",
  "food",
  "score",
  "foodEaten",
  "pointsPerFood",
  "seed",
  "rngState",
  "tick"
]);
const GRID_KEYS = new Set(["width", "height"]);
const CELL_KEYS = new Set(["x", "y"]);
const CREATE_OPTION_KEYS = new Set(["width", "height", "seed", "pointsPerFood"]);
const RESTART_OPTION_KEYS = new Set(["seed"]);
const UINT32_MAX = 4294967295;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isUint32(value) {
  return Number.isInteger(value) && value >= 0 && value <= UINT32_MAX;
}

function isGridSize(value) {
  return Number.isInteger(value) && value >= MIN_SNAKE_GRID_SIZE && value <= MAX_SNAKE_GRID_SIZE;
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

function cellKey(cell) {
  return `${cell.x},${cell.y}`;
}

function sameCell(first, second) {
  return first.x === second.x && first.y === second.y;
}

function isCellInBounds(cell, grid) {
  return cell.x >= 0 && cell.x < grid.width && cell.y >= 0 && cell.y < grid.height;
}

// mulberry32: a small deterministic PRNG whose whole state is one uint32.
function nextRandom(rngState) {
  const value = (rngState + 0x6d2b79f5) >>> 0;
  let mixed = value;
  mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return { value: ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296, rngState: value };
}

function spawnFood(snake, grid, rngState) {
  const occupied = new Set(snake.map(cellKey));
  const free = [];
  for (let y = 0; y < grid.height; y += 1) {
    for (let x = 0; x < grid.width; x += 1) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  if (free.length === 0) return { food: null, rngState };
  const random = nextRandom(rngState);
  return { food: free[Math.floor(random.value * free.length)], rngState: random.rngState };
}

function validateCell(cell, label, grid, errors) {
  if (!isPlainObject(cell)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(cell, CELL_KEYS, label, errors);
  for (const axis of ["x", "y"]) {
    if (!Number.isInteger(cell[axis]) || cell[axis] < 0) {
      errors.push(`${label}.${axis}: expected a non-negative integer`);
    }
  }
  if (Number.isInteger(cell.x) && Number.isInteger(cell.y) && isPlainObject(grid) && !isCellInBounds(cell, grid)) {
    errors.push(`${label}: outside the grid`);
  }
}

export function validateSnakeGame(state) {
  const errors = [];
  if (!isPlainObject(state)) return ["state: expected a plain object"];
  checkKeys(state, STATE_KEYS, "state", errors);
  if (state.version !== ARCADE_SNAKE_VERSION) errors.push(`state.version: expected ${ARCADE_SNAKE_VERSION}`);
  if (!SNAKE_STATUSES.includes(state.status)) errors.push(`state.status: expected one of ${SNAKE_STATUSES.join(", ")}`);

  let gridValid = false;
  if (!isPlainObject(state.grid)) {
    errors.push("state.grid: expected a plain object");
  } else {
    checkKeys(state.grid, GRID_KEYS, "state.grid", errors);
    const widthValid = isGridSize(state.grid.width);
    const heightValid = isGridSize(state.grid.height);
    if (!widthValid) errors.push(`state.grid.width: expected an integer from ${MIN_SNAKE_GRID_SIZE} to ${MAX_SNAKE_GRID_SIZE}`);
    if (!heightValid) errors.push(`state.grid.height: expected an integer from ${MIN_SNAKE_GRID_SIZE} to ${MAX_SNAKE_GRID_SIZE}`);
    gridValid = widthValid && heightValid;
  }

  if (!SNAKE_DIRECTIONS.includes(state.direction)) errors.push(`state.direction: expected one of ${SNAKE_DIRECTIONS.join(", ")}`);
  if (!SNAKE_DIRECTIONS.includes(state.pendingDirection)) {
    errors.push(`state.pendingDirection: expected one of ${SNAKE_DIRECTIONS.join(", ")}`);
  } else if (SNAKE_OPPOSITES[state.direction] === state.pendingDirection) {
    errors.push("state.pendingDirection: cannot reverse the current direction");
  }

  const cells = gridValid ? state.grid.width * state.grid.height : 0;
  const seen = new Set();
  if (!Array.isArray(state.snake)) {
    errors.push("state.snake: expected an array");
  } else {
    if (state.snake.length < SNAKE_START_LENGTH) errors.push(`state.snake: expected at least ${SNAKE_START_LENGTH} cells`);
    if (gridValid && state.snake.length > cells) errors.push("state.snake: cannot be longer than the grid");
    for (let index = 0; index < state.snake.length; index += 1) {
      const cell = state.snake[index];
      validateCell(cell, `state.snake[${index}]`, state.grid, errors);
      if (!isPlainObject(cell)) continue;
      const key = cellKey(cell);
      if (seen.has(key)) errors.push(`state.snake[${index}]: duplicate cell ${key}`);
      seen.add(key);
      if (index > 0 && isPlainObject(state.snake[index - 1])) {
        const previous = state.snake[index - 1];
        const distance = Math.abs(previous.x - cell.x) + Math.abs(previous.y - cell.y);
        if (Number.isInteger(distance) && distance !== 1) errors.push(`state.snake[${index}]: must be adjacent to the previous segment`);
      }
    }
    if (state.snake.length >= 2 && SNAKE_DIRECTIONS.includes(state.direction)) {
      const head = state.snake[0];
      const neck = state.snake[1];
      const vector = DIRECTION_VECTORS[state.direction];
      if (isPlainObject(head) && isPlainObject(neck) && (head.x - neck.x !== vector.x || head.y - neck.y !== vector.y)) {
        errors.push("state.direction: must point from the neck to the head");
      }
    }
  }

  if (state.food !== null) {
    validateCell(state.food, "state.food", state.grid, errors);
    if (isPlainObject(state.food) && seen.has(cellKey(state.food))) errors.push("state.food: cannot sit on the snake");
  } else if (!gridValid || !Array.isArray(state.snake) || state.snake.length !== cells) {
    errors.push("state.food: only a full board may have no food");
  }

  if (!Number.isInteger(state.pointsPerFood) || state.pointsPerFood < 1 || state.pointsPerFood > MAX_SNAKE_POINTS_PER_FOOD) {
    errors.push(`state.pointsPerFood: expected an integer from 1 to ${MAX_SNAKE_POINTS_PER_FOOD}`);
  }
  if (!Number.isInteger(state.foodEaten) || state.foodEaten < 0 || (gridValid && state.foodEaten > cells - SNAKE_START_LENGTH)) {
    errors.push("state.foodEaten: expected a non-negative integer within the grid capacity");
  }
  if (Array.isArray(state.snake) && Number.isInteger(state.foodEaten) && state.snake.length !== SNAKE_START_LENGTH + state.foodEaten) {
    errors.push("state.snake: length must equal the starting length plus food eaten");
  }
  if (
    !Number.isInteger(state.score) ||
    state.score < 0 ||
    (Number.isInteger(state.pointsPerFood) && Number.isInteger(state.foodEaten) && state.score !== state.foodEaten * state.pointsPerFood)
  ) {
    errors.push("state.score: must equal food eaten times points per food");
  }
  if (!Number.isInteger(state.tick) || state.tick < 0) {
    errors.push("state.tick: expected a non-negative integer");
  } else if (Number.isInteger(state.foodEaten) && state.tick < state.foodEaten) {
    errors.push("state.tick: cannot be smaller than food eaten");
  }
  if (!isUint32(state.seed)) errors.push("state.seed: expected an unsigned 32-bit integer");
  if (!isUint32(state.rngState)) errors.push("state.rngState: expected an unsigned 32-bit integer");

  if (state.status === "ready") {
    if (state.tick !== 0) errors.push("state.tick: a ready game starts at tick 0");
    if (state.foodEaten !== 0) errors.push("state.foodEaten: a ready game has eaten nothing");
  }
  if (state.status === "won" && gridValid && Array.isArray(state.snake) && state.snake.length !== cells) {
    errors.push("state.snake: a won game must fill the grid");
  }
  return errors;
}

export function createSnakeGame(options = {}) {
  const errors = [];
  if (!isPlainObject(options)) {
    errors.push("options: expected a plain object");
  } else {
    checkKeys(options, CREATE_OPTION_KEYS, "options", errors, CREATE_OPTION_KEYS);
  }
  const config = isPlainObject(options) ? options : {};
  const width = config.width === undefined ? DEFAULT_SNAKE_WIDTH : config.width;
  const height = config.height === undefined ? DEFAULT_SNAKE_HEIGHT : config.height;
  const seed = config.seed === undefined ? DEFAULT_SNAKE_SEED : config.seed;
  const pointsPerFood = config.pointsPerFood === undefined ? DEFAULT_SNAKE_POINTS_PER_FOOD : config.pointsPerFood;
  if (!isGridSize(width)) errors.push(`width: expected an integer from ${MIN_SNAKE_GRID_SIZE} to ${MAX_SNAKE_GRID_SIZE}`);
  if (!isGridSize(height)) errors.push(`height: expected an integer from ${MIN_SNAKE_GRID_SIZE} to ${MAX_SNAKE_GRID_SIZE}`);
  if (!isUint32(seed)) errors.push(`seed: expected an unsigned 32-bit integer`);
  if (!Number.isInteger(pointsPerFood) || pointsPerFood < 1 || pointsPerFood > MAX_SNAKE_POINTS_PER_FOOD) {
    errors.push(`pointsPerFood: expected an integer from 1 to ${MAX_SNAKE_POINTS_PER_FOOD}`);
  }
  if (errors.length) throw new Error(`Invalid Snake game options: ${errors.join("; ")}`);

  const grid = { width, height };
  const headX = Math.floor(width / 2);
  const headY = Math.floor(height / 2);
  const snake = [
    { x: headX, y: headY },
    { x: headX - 1, y: headY },
    { x: headX - 2, y: headY }
  ];
  const spawned = spawnFood(snake, grid, seed >>> 0);
  return {
    version: ARCADE_SNAKE_VERSION,
    status: "ready",
    grid,
    snake,
    direction: "right",
    pendingDirection: "right",
    food: spawned.food,
    score: 0,
    foodEaten: 0,
    pointsPerFood,
    seed: seed >>> 0,
    rngState: spawned.rngState,
    tick: 0
  };
}

function controlFailure(code, error, state) {
  return { ok: false, code, error, state };
}

function controlSuccess(code, state) {
  return { ok: true, code, error: "", state };
}

function validateStateOrFail(state) {
  const errors = validateSnakeGame(state);
  if (errors.length) return controlFailure("invalid-state", errors[0], null);
  return null;
}

export function startSnakeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "ready") return controlFailure("not-ready", "Only a ready game can start.", structuredClone(state));
  return controlSuccess("started", { ...structuredClone(state), status: "running" });
}

export function queueSnakeDirection(state, direction) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (!SNAKE_DIRECTIONS.includes(direction)) {
    return controlFailure("invalid-direction", `Direction must be one of ${SNAKE_DIRECTIONS.join(", ")}.`, structuredClone(state));
  }
  if (state.status !== "running") return controlFailure("not-running", "Directions can only be queued while running.", structuredClone(state));
  if (SNAKE_OPPOSITES[state.direction] === direction) {
    return controlFailure("reversed", "The snake cannot reverse into itself.", structuredClone(state));
  }
  const next = structuredClone(state);
  next.pendingDirection = direction;
  return controlSuccess("queued", next);
}

export function stepSnakeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "running") return controlFailure("not-running", "Only a running game can step.", structuredClone(state));

  const next = structuredClone(state);
  next.direction = next.pendingDirection;
  next.tick += 1;
  const vector = DIRECTION_VECTORS[next.direction];
  const head = { x: next.snake[0].x + vector.x, y: next.snake[0].y + vector.y };

  if (!isCellInBounds(head, next.grid)) {
    next.status = "game-over";
    return controlSuccess("game-over", next);
  }
  const willEat = next.food !== null && sameCell(head, next.food);
  const body = willEat ? next.snake : next.snake.slice(0, -1);
  if (body.some(cell => sameCell(cell, head))) {
    next.status = "game-over";
    return controlSuccess("game-over", next);
  }

  next.snake = [head, ...next.snake];
  if (!willEat) {
    next.snake.pop();
    return controlSuccess("stepped", next);
  }
  next.foodEaten += 1;
  next.score = next.foodEaten * next.pointsPerFood;
  const spawned = spawnFood(next.snake, next.grid, next.rngState);
  next.food = spawned.food;
  next.rngState = spawned.rngState;
  if (next.food === null) {
    next.status = "won";
    return controlSuccess("won", next);
  }
  return controlSuccess("ate-food", next);
}

export function pauseSnakeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "running") return controlFailure("not-running", "Only a running game can pause.", structuredClone(state));
  const next = structuredClone(state);
  next.status = "paused";
  return controlSuccess("paused", next);
}

export function resumeSnakeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "paused") return controlFailure("not-paused", "Only a paused game can resume.", structuredClone(state));
  const next = structuredClone(state);
  next.status = "running";
  return controlSuccess("resumed", next);
}

export function exitSnakeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status === "exited") return controlFailure("already-exited", "The game already exited.", structuredClone(state));
  const next = structuredClone(state);
  next.status = "exited";
  return controlSuccess("exited", next);
}

export function restartSnakeGame(state, options = {}) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  const errors = [];
  if (!isPlainObject(options)) {
    errors.push("options: expected a plain object");
  } else {
    checkKeys(options, RESTART_OPTION_KEYS, "options", errors, RESTART_OPTION_KEYS);
    if ("seed" in options && !isUint32(options.seed)) errors.push("options.seed: expected an unsigned 32-bit integer");
  }
  if (errors.length) return controlFailure("invalid-options", errors[0], structuredClone(state));
  const seed = isPlainObject(options) && "seed" in options ? options.seed : state.seed;
  return controlSuccess("restarted", createSnakeGame({
    width: state.grid.width,
    height: state.grid.height,
    seed,
    pointsPerFood: state.pointsPerFood
  }));
}

export function parseSnakeGame(raw) {
  if (typeof raw !== "string") return { ok: false, state: null, errors: ["state: expected JSON text"] };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, state: null, errors: ["state: invalid JSON"] };
  }
  const errors = validateSnakeGame(data);
  if (errors.length) return { ok: false, state: null, errors };
  return { ok: true, state: structuredClone(data), errors: [] };
}

export function serializeSnakeGame(state) {
  const errors = validateSnakeGame(state);
  if (errors.length) throw new Error(`Invalid Snake game state: ${errors.join("; ")}`);
  return JSON.stringify(state);
}

export function describeSnakeGame(state) {
  const errors = validateSnakeGame(state);
  if (errors.length) return `Snake game unavailable: ${errors[0]}`;
  const grid = `${state.grid.width}×${state.grid.height}`;
  const food = state.food ? `food at (${state.food.x}, ${state.food.y})` : "board cleared";
  return `Snake game: ${state.status} on ${grid}, length ${state.snake.length}, score ${state.score}, ${food}.`;
}
