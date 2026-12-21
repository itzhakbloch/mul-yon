// Deterministic Neon Alley maze-chase state machine.
// Pure and platform-neutral: no DOM, canvas, timers, storage, network, or
// randomness beyond the seeded PRNG state carried inside the game state.
// Original, non-trademarked theme/name: "Neon Alley" (courier rover in neon alleys).
// Player = courier rover/chevron drone; pursuers = patrol bots; collectibles = relay
// nodes / overcharge beacons. No trademarked maze-chase trade dress.

export const ARCADE_MAZE_VERSION = 1;
export const MAZE_STATUSES = Object.freeze(["ready", "running", "paused", "won", "lost", "exited"]);
export const MAZE_DIRECTIONS = Object.freeze(["up", "down", "left", "right"]);
export const MAZE_OPPOSITES = Object.freeze({ up: "down", down: "up", left: "right", right: "left" });
export const MAZE_TILE_TYPES = Object.freeze(["wall", "floor"]);
export const MAZE_BOT_MODES = Object.freeze(["patrol", "chase", "flee"]);
export const MIN_MAZE_WIDTH = 7;
export const MAX_MAZE_WIDTH = 31;
export const MIN_MAZE_HEIGHT = 7;
export const MAX_MAZE_HEIGHT = 31;
export const DEFAULT_MAZE_SEED = 1;
export const DEFAULT_MAZE_LIVES = 3;
export const MAX_MAZE_LIVES = 9;
export const DEFAULT_POINTS_PER_DOT = 10;
export const DEFAULT_POINTS_PER_POWER = 50;
export const DEFAULT_POINTS_PER_BOT = 200;
export const MAX_POINTS_PER_ITEM = 10000;
export const DEFAULT_POWER_DURATION_TICKS = 20;
export const MAX_POWER_DURATION_TICKS = 200;
export const DEFAULT_RESPAWN_INVULNERABLE_TICKS = 3;
export const MAX_RESPAWN_INVULNERABLE_TICKS = 30;
export const MAX_MAZE_SCORE = 1000000;
export const MAX_MAZE_TICK = 1000000;
export const DEFAULT_MAZE_WRAP_X = true;
export const DEFAULT_MAZE_WRAP_Y = false;

const DIRECTION_VECTORS = Object.freeze({
  up: Object.freeze({ x: 0, y: -1 }),
  down: Object.freeze({ x: 0, y: 1 }),
  left: Object.freeze({ x: -1, y: 0 }),
  right: Object.freeze({ x: 1, y: 0 })
});

const DIRECTION_ORDER = Object.freeze(["up", "left", "down", "right"]); // stable tie-break order
const UINT32_MAX = 4294967295;

// Compact default layout (15x11). '#' wall, '.' dot, 'o' power cell, ' ' floor.
// Row 5 has open edges for an optional horizontal wrap tunnel.
export const DEFAULT_MAZE_LAYOUT = Object.freeze([
  "###############",
  "#o....#.#....o#",
  "#.##..#.#..##.#",
  "#.............#",
  "#.##.#####.##.#",
  " ....#...#.... ",
  "#.##.#####.##.#",
  "#.............#",
  "#.##..#.#..##.#",
  "#o....#.#....o#",
  "###############"
]);

export const DEFAULT_MAZE_PLAYER_SPAWN = Object.freeze({ x: 7, y: 7, direction: "left" });
export const DEFAULT_MAZE_BOT_SPAWNS = Object.freeze([
  Object.freeze({ id: "amber", x: 6, y: 5, direction: "left", homeX: 6, homeY: 5 }),
  Object.freeze({ id: "cobalt", x: 7, y: 5, direction: "up", homeX: 7, homeY: 5 }),
  Object.freeze({ id: "rose", x: 8, y: 5, direction: "right", homeX: 8, homeY: 5 })
]);

// Original standalone "Neon Alley" layout (19x13). Different proportions and
// corridor structure from the 1980 arcade board: no central ghost-house box,
// no side wrap tunnel, no double-line blue walls, asymmetrical-feeling patrol
// routes around open courtyard blocks.
export const NEON_ALLEY_LAYOUT = Object.freeze([
  "###################",
  "#o....#.....#....o#",
  "#.###.#.###.#.###.#",
  "#.#.............#.#",
  "#.#.##.##.##.##.#.#",
  "#......#...#......#",
  "#.####...#...####.#",
  "#......#...#......#",
  "#.#.##.##.##.##.#.#",
  "#.#.............#.#",
  "#.###.#.###.#.###.#",
  "#o....#.....#....o#",
  "###################"
]);

export const NEON_ALLEY_PLAYER_SPAWN = Object.freeze({ x: 9, y: 9, direction: "left" });
export const NEON_ALLEY_BOT_SPAWNS = Object.freeze([
  Object.freeze({ id: "amber", x: 2, y: 1, direction: "right", homeX: 2, homeY: 1 }),
  Object.freeze({ id: "cobalt", x: 16, y: 1, direction: "left", homeX: 16, homeY: 1 }),
  Object.freeze({ id: "rose", x: 9, y: 5, direction: "up", homeX: 9, homeY: 5 })
]);

const CREATE_OPTION_KEYS = new Set([
  "layout",
  "seed",
  "lives",
  "pointsPerDot",
  "pointsPerPower",
  "pointsPerBot",
  "powerDurationTicks",
  "respawnInvulnerableTicks",
  "wrapX",
  "wrapY",
  "playerSpawn",
  "botSpawns",
  "maxScore"
]);
const RESTART_OPTION_KEYS = new Set(["seed"]);
const STATE_KEYS = new Set([
  "version",
  "status",
  "theme",
  "grid",
  "layout",
  "walls",
  "dots",
  "powers",
  "wrap",
  "player",
  "playerSpawn",
  "bots",
  "botSpawns",
  "score",
  "maxScore",
  "lives",
  "maxLives",
  "pointsPerDot",
  "pointsPerPower",
  "pointsPerBot",
  "powerDurationTicks",
  "powerTicksRemaining",
  "respawnInvulnerableTicks",
  "invulnerableTicksRemaining",
  "dotsEaten",
  "totalDots",
  "botsCaught",
  "seed",
  "rngState",
  "tick"
]);
const GRID_KEYS = new Set(["width", "height"]);
const WRAP_KEYS = new Set(["x", "y"]);
const CELL_KEYS = new Set(["x", "y"]);
const PLAYER_KEYS = new Set(["x", "y", "direction", "pendingDirection"]);
const BOT_KEYS = new Set(["id", "x", "y", "direction", "pendingDirection", "mode", "homeX", "homeY"]);
const PLAYER_SPAWN_KEYS = new Set(["x", "y", "direction"]);
const BOT_SPAWN_KEYS = new Set(["id", "x", "y", "direction", "homeX", "homeY"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isUint32(value) {
  return Number.isInteger(value) && value >= 0 && value <= UINT32_MAX;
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

function cloneState(state) {
  return structuredClone(state);
}

// mulberry32: small deterministic PRNG whose whole state is one uint32.
function nextRandom(rngState) {
  const value = (rngState + 0x6d2b79f5) >>> 0;
  let mixed = value;
  mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return { value: ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296, rngState: value };
}

function isWalkableTile(ch) {
  return ch === "." || ch === "o" || ch === " ";
}

function normalizeLayout(layout) {
  if (!Array.isArray(layout) || layout.length < MIN_MAZE_HEIGHT || layout.length > MAX_MAZE_HEIGHT) {
    return { ok: false, error: `layout: expected ${MIN_MAZE_HEIGHT}-${MAX_MAZE_HEIGHT} rows` };
  }
  const height = layout.length;
  const width = typeof layout[0] === "string" ? layout[0].length : 0;
  if (!Number.isInteger(width) || width < MIN_MAZE_WIDTH || width > MAX_MAZE_WIDTH) {
    return { ok: false, error: `layout: expected row width ${MIN_MAZE_WIDTH}-${MAX_MAZE_WIDTH}` };
  }
  const walls = [];
  const dots = [];
  const powers = [];
  for (let y = 0; y < height; y += 1) {
    const row = layout[y];
    if (typeof row !== "string" || row.length !== width) {
      return { ok: false, error: `layout[${y}]: expected a string of length ${width}` };
    }
    for (let x = 0; x < width; x += 1) {
      const ch = row[x];
      if (ch === "#") walls.push({ x, y });
      else if (ch === ".") dots.push({ x, y });
      else if (ch === "o") powers.push({ x, y });
      else if (ch === " ") {
        // floor
      } else {
        return { ok: false, error: `layout[${y}][${x}]: unsupported tile "${ch}"` };
      }
    }
  }
  return { ok: true, width, height, walls, dots, powers, rows: layout.slice() };
}

function buildWallSet(walls) {
  const set = new Set();
  for (const wall of walls) set.add(cellKey(wall));
  return set;
}

function isInside(grid, cell) {
  return cell.x >= 0 && cell.x < grid.width && cell.y >= 0 && cell.y < grid.height;
}

function wrapCoord(value, size) {
  if (value < 0) return size - 1;
  if (value >= size) return 0;
  return value;
}

function resolveMove(cell, direction, grid, wrap, wallSet) {
  const vector = DIRECTION_VECTORS[direction];
  let x = cell.x + vector.x;
  let y = cell.y + vector.y;
  let wrapped = false;
  if (x < 0 || x >= grid.width) {
    if (!wrap.x) return { ok: false, cell: { x: cell.x, y: cell.y }, wrapped: false, outOfBounds: true };
    x = wrapCoord(x, grid.width);
    wrapped = true;
  }
  if (y < 0 || y >= grid.height) {
    if (!wrap.y) return { ok: false, cell: { x: cell.x, y: cell.y }, wrapped: false, outOfBounds: true };
    y = wrapCoord(y, grid.height);
    wrapped = true;
  }
  const next = { x, y };
  if (!isInside(grid, next)) return { ok: false, cell: { x: cell.x, y: cell.y }, wrapped, outOfBounds: true };
  if (wallSet.has(cellKey(next))) return { ok: false, cell: { x: cell.x, y: cell.y }, wrapped, blocked: true };
  return { ok: true, cell: next, wrapped, blocked: false, outOfBounds: false };
}

function validateCell(cell, label, grid, wallSet, errors, options = {}) {
  if (!isPlainObject(cell)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  if (options.checkKeys !== false) {
    checkKeys(cell, CELL_KEYS, label, errors);
  }
  let ok = true;
  for (const axis of ["x", "y"]) {
    if (!Number.isInteger(cell[axis]) || cell[axis] < 0) {
      errors.push(`${label}.${axis}: expected a non-negative integer`);
      ok = false;
    }
  }
  if (!ok) return false;
  if (!isInside(grid, cell)) {
    errors.push(`${label}: outside the grid`);
    return false;
  }
  if (options.allowWall !== true && wallSet.has(cellKey(cell))) {
    errors.push(`${label}: cannot occupy a wall`);
    return false;
  }
  return true;
}

function validateDirection(value, label, errors) {
  if (!MAZE_DIRECTIONS.includes(value)) {
    errors.push(`${label}: expected one of ${MAZE_DIRECTIONS.join(", ")}`);
    return false;
  }
  return true;
}

function sortedUniqueCells(cells) {
  return [...cells].sort((a, b) => (a.y - b.y) || (a.x - b.x));
}

function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function directionDistance(from, direction, target, grid, wrap, wallSet) {
  const move = resolveMove(from, direction, grid, wrap, wallSet);
  if (!move.ok) return Number.POSITIVE_INFINITY;
  return manhattan(move.cell, target);
}

function availableDirections(cell, grid, wrap, wallSet) {
  const dirs = [];
  for (const direction of MAZE_DIRECTIONS) {
    const move = resolveMove(cell, direction, grid, wrap, wallSet);
    if (move.ok) dirs.push(direction);
  }
  return dirs;
}

function pickDirection(bot, target, mode, grid, wrap, wallSet, rngState) {
  const options = availableDirections(bot, grid, wrap, wallSet);
  if (options.length === 0) return { direction: bot.direction, rngState };
  // Avoid reversing unless it's the only option.
  let candidates = options.filter(dir => dir !== MAZE_OPPOSITES[bot.direction]);
  if (candidates.length === 0) candidates = options;

  // Deterministic tie-break: rotate DIRECTION_ORDER by rng-derived offset so bots differ.
  const rand = nextRandom(rngState);
  const offset = Math.floor(rand.value * DIRECTION_ORDER.length);
  const order = DIRECTION_ORDER.slice(offset).concat(DIRECTION_ORDER.slice(0, offset));
  candidates.sort((a, b) => order.indexOf(a) - order.indexOf(b));

  let chosen = candidates[0];
  if (mode === "patrol") {
    // Keep current direction when possible, else first in rotated order.
    if (candidates.includes(bot.direction)) chosen = bot.direction;
    else chosen = candidates[0];
  } else {
    const wantMin = mode === "chase";
    let best = wantMin ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY;
    for (const dir of candidates) {
      const dist = directionDistance(bot, dir, target, grid, wrap, wallSet);
      const better = wantMin ? dist < best : dist > best;
      if (better) {
        best = dist;
        chosen = dir;
      }
    }
  }
  return { direction: chosen, rngState: rand.rngState };
}

function controlFailure(code, error, state) {
  return { ok: false, code, error, state };
}

function controlSuccess(code, state) {
  return { ok: true, code, error: "", state };
}

export function validateMazeGame(state) {
  const errors = [];
  if (!isPlainObject(state)) return ["state: expected a plain object"];
  checkKeys(state, STATE_KEYS, "state", errors);
  if (state.version !== ARCADE_MAZE_VERSION) errors.push(`state.version: expected ${ARCADE_MAZE_VERSION}`);
  if (state.theme !== "neon-alley") errors.push("state.theme: expected \"neon-alley\"");
  if (!MAZE_STATUSES.includes(state.status)) errors.push(`state.status: expected one of ${MAZE_STATUSES.join(", ")}`);

  let gridValid = false;
  if (!isPlainObject(state.grid)) {
    errors.push("state.grid: expected a plain object");
  } else {
    checkKeys(state.grid, GRID_KEYS, "state.grid", errors);
    const wOk = Number.isInteger(state.grid.width) && state.grid.width >= MIN_MAZE_WIDTH && state.grid.width <= MAX_MAZE_WIDTH;
    const hOk = Number.isInteger(state.grid.height) && state.grid.height >= MIN_MAZE_HEIGHT && state.grid.height <= MAX_MAZE_HEIGHT;
    if (!wOk) errors.push(`state.grid.width: expected an integer from ${MIN_MAZE_WIDTH} to ${MAX_MAZE_WIDTH}`);
    if (!hOk) errors.push(`state.grid.height: expected an integer from ${MIN_MAZE_HEIGHT} to ${MAX_MAZE_HEIGHT}`);
    gridValid = wOk && hOk;
  }

  if (!Array.isArray(state.layout)) {
    errors.push("state.layout: expected an array");
  } else if (gridValid) {
    if (state.layout.length !== state.grid.height) errors.push("state.layout: height must match grid");
    for (let y = 0; y < state.layout.length; y += 1) {
      const row = state.layout[y];
      if (typeof row !== "string" || row.length !== state.grid.width) {
        errors.push(`state.layout[${y}]: expected a string of width ${state.grid.width}`);
      } else if (/[^#\.o ]/.test(row)) {
        errors.push(`state.layout[${y}]: contains unsupported tiles`);
      }
    }
  }

  let wrapValid = false;
  if (!isPlainObject(state.wrap)) {
    errors.push("state.wrap: expected a plain object");
  } else {
    checkKeys(state.wrap, WRAP_KEYS, "state.wrap", errors);
    if (typeof state.wrap.x !== "boolean") errors.push("state.wrap.x: expected a boolean");
    if (typeof state.wrap.y !== "boolean") errors.push("state.wrap.y: expected a boolean");
    wrapValid = typeof state.wrap.x === "boolean" && typeof state.wrap.y === "boolean";
  }

  const grid = gridValid ? state.grid : { width: 0, height: 0 };
  const wallSet = new Set();
  const wallCells = [];
  if (!Array.isArray(state.walls)) {
    errors.push("state.walls: expected an array");
  } else if (gridValid) {
    for (let index = 0; index < state.walls.length; index += 1) {
      const wall = state.walls[index];
      const ok = validateCell(wall, `state.walls[${index}]`, grid, wallSet, errors, { allowWall: true });
      if (!ok) continue;
      const key = cellKey(wall);
      if (wallSet.has(key)) errors.push(`state.walls[${index}]: duplicate wall ${key}`);
      wallSet.add(key);
      wallCells.push(wall);
    }
  }

  function validateCollectibleList(name, value) {
    const seen = new Set();
    const cells = [];
    if (!Array.isArray(value)) {
      errors.push(`state.${name}: expected an array`);
      return cells;
    }
    if (!gridValid) return cells;
    for (let index = 0; index < value.length; index += 1) {
      const cell = value[index];
      const ok = validateCell(cell, `state.${name}[${index}]`, grid, wallSet, errors);
      if (!ok) continue;
      const key = cellKey(cell);
      if (seen.has(key)) errors.push(`state.${name}[${index}]: duplicate cell ${key}`);
      if (wallSet.has(key)) errors.push(`state.${name}[${index}]: cannot occupy a wall`);
      seen.add(key);
      cells.push(cell);
    }
    return cells;
  }

  const dotCells = validateCollectibleList("dots", state.dots);
  const powerCells = validateCollectibleList("powers", state.powers);
  const dotSet = new Set(dotCells.map(cellKey));
  for (const power of powerCells) {
    if (dotSet.has(cellKey(power))) errors.push(`state.powers: power cell ${cellKey(power)} overlaps a dot`);
  }

  // player
  let playerOk = false;
  if (!isPlainObject(state.player)) {
    errors.push("state.player: expected a plain object");
  } else {
    checkKeys(state.player, PLAYER_KEYS, "state.player", errors);
    const posOk = gridValid && validateCell(state.player, "state.player", grid, wallSet, errors, { checkKeys: false });
    const dirOk = validateDirection(state.player.direction, "state.player.direction", errors);
    const pendingOk = validateDirection(state.player.pendingDirection, "state.player.pendingDirection", errors);
    playerOk = posOk && dirOk && pendingOk;
    if (posOk && dotSet.has(cellKey(state.player))) errors.push("state.player: cannot occupy a dot cell");
    if (posOk && powerCells.some(cell => sameCell(cell, state.player))) errors.push("state.player: cannot occupy a power cell");
  }

  // player spawn
  if (!isPlainObject(state.playerSpawn)) {
    errors.push("state.playerSpawn: expected a plain object");
  } else {
    checkKeys(state.playerSpawn, PLAYER_SPAWN_KEYS, "state.playerSpawn", errors);
    if (gridValid) {
      const spawnPos = { x: state.playerSpawn.x, y: state.playerSpawn.y };
      if (!Number.isInteger(state.playerSpawn.x) || !Number.isInteger(state.playerSpawn.y) || !isInside(grid, spawnPos)) {
        errors.push("state.playerSpawn: outside the grid");
      } else if (wallSet.has(cellKey(spawnPos))) {
        errors.push("state.playerSpawn: cannot be a wall");
      }
    }
    validateDirection(state.playerSpawn.direction, "state.playerSpawn.direction", errors);
  }

  // bots
  const botIds = new Set();
  if (!Array.isArray(state.bots)) {
    errors.push("state.bots: expected an array");
  } else if (gridValid) {
    if (state.bots.length < 1) errors.push("state.bots: expected at least one bot");
    for (let index = 0; index < state.bots.length; index += 1) {
      const bot = state.bots[index];
      const label = `state.bots[${index}]`;
      if (!isPlainObject(bot)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      checkKeys(bot, BOT_KEYS, label, errors);
      if (typeof bot.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(bot.id) || bot.id.length > 24) {
        errors.push(`${label}.id: expected a kebab-case identifier`);
      } else if (botIds.has(bot.id)) {
        errors.push(`${label}.id: duplicate bot "${bot.id}"`);
      } else {
        botIds.add(bot.id);
      }
      validateCell(bot, label, grid, wallSet, errors, { checkKeys: false });
      validateDirection(bot.direction, `${label}.direction`, errors);
      validateDirection(bot.pendingDirection, `${label}.pendingDirection`, errors);
      if (!MAZE_BOT_MODES.includes(bot.mode)) errors.push(`${label}.mode: expected one of ${MAZE_BOT_MODES.join(", ")}`);
      if (!Number.isInteger(bot.homeX) || !Number.isInteger(bot.homeY)) {
        errors.push(`${label}.homeX/homeY: expected integers`);
      } else {
        const home = { x: bot.homeX, y: bot.homeY };
        if (!isInside(grid, home)) errors.push(`${label}.home: outside the grid`);
        else if (wallSet.has(cellKey(home))) errors.push(`${label}.home: cannot be a wall`);
      }
    }
  }

  // bot spawns
  const spawnIds = new Set();
  if (!Array.isArray(state.botSpawns)) {
    errors.push("state.botSpawns: expected an array");
  } else if (gridValid) {
    if (state.botSpawns.length < 1) errors.push("state.botSpawns: expected at least one bot spawn");
    for (let index = 0; index < state.botSpawns.length; index += 1) {
      const spawn = state.botSpawns[index];
      const label = `state.botSpawns[${index}]`;
      if (!isPlainObject(spawn)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      checkKeys(spawn, BOT_SPAWN_KEYS, label, errors);
      if (typeof spawn.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spawn.id) || spawn.id.length > 24) {
        errors.push(`${label}.id: expected a kebab-case identifier`);
      } else if (spawnIds.has(spawn.id)) {
        errors.push(`${label}.id: duplicate bot spawn "${spawn.id}"`);
      } else {
        spawnIds.add(spawn.id);
      }
      const pos = { x: spawn.x, y: spawn.y };
      if (!Number.isInteger(spawn.x) || !Number.isInteger(spawn.y) || !isInside(grid, pos)) {
        errors.push(`${label}: outside the grid`);
      } else if (wallSet.has(cellKey(pos))) {
        errors.push(`${label}: cannot be a wall`);
      }
      validateDirection(spawn.direction, `${label}.direction`, errors);
      if (!Number.isInteger(spawn.homeX) || !Number.isInteger(spawn.homeY) || !isInside(grid, { x: spawn.homeX, y: spawn.homeY })) {
        errors.push(`${label}.home: outside the grid`);
      } else if (wallSet.has(`${spawn.homeX},${spawn.homeY}`)) {
        errors.push(`${label}.home: cannot be a wall`);
      }
    }
    // bot spawn ids must match bots ids set
    if (Array.isArray(state.bots)) {
      const botIdList = state.bots.filter(b => b && typeof b.id === "string").map(b => b.id).sort();
      const spawnIdList = state.botSpawns.filter(b => b && typeof b.id === "string").map(b => b.id).sort();
      if (JSON.stringify(botIdList) !== JSON.stringify(spawnIdList)) {
        errors.push("state.botSpawns: ids must match state.bots ids");
      }
    }
  }

  // numeric fields
  if (!Number.isInteger(state.maxScore) || state.maxScore < 1 || state.maxScore > MAX_MAZE_SCORE) {
    errors.push(`state.maxScore: expected an integer from 1 to ${MAX_MAZE_SCORE}`);
  }
  if (!Number.isInteger(state.score) || state.score < 0 || (Number.isInteger(state.maxScore) && state.score > state.maxScore)) {
    errors.push("state.score: expected a non-negative integer within maxScore");
  }
  if (!Number.isInteger(state.maxLives) || state.maxLives < 1 || state.maxLives > MAX_MAZE_LIVES) {
    errors.push(`state.maxLives: expected an integer from 1 to ${MAX_MAZE_LIVES}`);
  }
  if (!Number.isInteger(state.lives) || state.lives < 0 || (Number.isInteger(state.maxLives) && state.lives > state.maxLives)) {
    errors.push("state.lives: expected an integer from 0 to maxLives");
  }
  for (const [name, value] of [["pointsPerDot", state.pointsPerDot], ["pointsPerPower", state.pointsPerPower], ["pointsPerBot", state.pointsPerBot]]) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_POINTS_PER_ITEM) {
      errors.push(`state.${name}: expected an integer from 1 to ${MAX_POINTS_PER_ITEM}`);
    }
  }
  if (!Number.isInteger(state.powerDurationTicks) || state.powerDurationTicks < 1 || state.powerDurationTicks > MAX_POWER_DURATION_TICKS) {
    errors.push(`state.powerDurationTicks: expected an integer from 1 to ${MAX_POWER_DURATION_TICKS}`);
  }
  if (!Number.isInteger(state.powerTicksRemaining) || state.powerTicksRemaining < 0 || state.powerTicksRemaining > MAX_POWER_DURATION_TICKS) {
    errors.push(`state.powerTicksRemaining: expected an integer from 0 to ${MAX_POWER_DURATION_TICKS}`);
  }
  if (!Number.isInteger(state.respawnInvulnerableTicks) || state.respawnInvulnerableTicks < 0 || state.respawnInvulnerableTicks > MAX_RESPAWN_INVULNERABLE_TICKS) {
    errors.push(`state.respawnInvulnerableTicks: expected an integer from 0 to ${MAX_RESPAWN_INVULNERABLE_TICKS}`);
  }
  if (!Number.isInteger(state.invulnerableTicksRemaining) || state.invulnerableTicksRemaining < 0 || state.invulnerableTicksRemaining > MAX_RESPAWN_INVULNERABLE_TICKS) {
    errors.push(`state.invulnerableTicksRemaining: expected an integer from 0 to ${MAX_RESPAWN_INVULNERABLE_TICKS}`);
  }
  if (!Number.isInteger(state.dotsEaten) || state.dotsEaten < 0) errors.push("state.dotsEaten: expected a non-negative integer");
  if (!Number.isInteger(state.totalDots) || state.totalDots < 1) errors.push("state.totalDots: expected a positive integer");
  if (!Number.isInteger(state.botsCaught) || state.botsCaught < 0) errors.push("state.botsCaught: expected a non-negative integer");
  if (Number.isInteger(state.tick) && Number.isInteger(state.dotsEaten) && state.tick < 0) {
    errors.push("state.tick: expected a non-negative integer");
  }
  if (!Number.isInteger(state.tick) || state.tick < 0 || state.tick > MAX_MAZE_TICK) {
    errors.push(`state.tick: expected an integer from 0 to ${MAX_MAZE_TICK}`);
  }
  if (!isUint32(state.seed)) errors.push("state.seed: expected an unsigned 32-bit integer");
  if (!isUint32(state.rngState)) errors.push("state.rngState: expected an unsigned 32-bit integer");

  // consistency checks
  if (Number.isInteger(state.totalDots) && Array.isArray(state.dots) && Array.isArray(state.powers) && Number.isInteger(state.dotsEaten)) {
    const remaining = (Array.isArray(state.dots) ? state.dots.length : 0) + (Array.isArray(state.powers) ? state.powers.length : 0);
    if (state.dotsEaten + remaining !== state.totalDots) {
      errors.push("state.totalDots: must equal dots eaten plus remaining dots and power cells");
    }
  }
  if (state.status === "ready") {
    if (state.tick !== 0) errors.push("state.tick: a ready game starts at tick 0");
    if (state.dotsEaten !== 0) errors.push("state.dotsEaten: a ready game has eaten nothing");
    if (state.botsCaught !== 0) errors.push("state.botsCaught: a ready game has caught no bots");
    if (state.score !== 0) errors.push("state.score: a ready game starts at score 0");
  }
  if (state.status === "won") {
    if (Array.isArray(state.dots) && state.dots.length !== 0) errors.push("state.dots: a won game has no remaining dots");
    if (Array.isArray(state.powers) && state.powers.length !== 0) errors.push("state.powers: a won game has no remaining power cells");
  }
  if (state.status === "lost" && Number.isInteger(state.lives) && state.lives !== 0) {
    errors.push("state.lives: a lost game has no lives remaining");
  }
  if (wrapValid && gridValid) {
    // Wrap tunnel sanity: if wrapX is true, at least ensure no out-of-bounds logic needed; no hard error.
    void wallCells;
  }
  return errors;
}
function validatePlayerSpawn(spawn, grid, wallSet, label, errors) {
  if (!isPlainObject(spawn)) {
    errors.push(`${label}: expected a plain object`);
    return null;
  }
  checkKeys(spawn, PLAYER_SPAWN_KEYS, label, errors);
  const pos = { x: spawn.x, y: spawn.y };
  const ok = Number.isInteger(spawn.x) && Number.isInteger(spawn.y);
  if (!ok) {
    errors.push(`${label}.x/y: expected integers`);
    return null;
  }
  if (!isInside(grid, pos)) {
    errors.push(`${label}: outside the grid`);
    return null;
  }
  if (wallSet.has(cellKey(pos))) {
    errors.push(`${label}: cannot be a wall`);
    return null;
  }
  if (!MAZE_DIRECTIONS.includes(spawn.direction)) {
    errors.push(`${label}.direction: expected one of ${MAZE_DIRECTIONS.join(", ")}`);
    return null;
  }
  return { x: spawn.x, y: spawn.y, direction: spawn.direction, pendingDirection: spawn.direction };
}

function validateBotSpawns(spawns, grid, wallSet, errors) {
  if (!Array.isArray(spawns) || spawns.length < 1) {
    errors.push("botSpawns: expected a non-empty array");
    return null;
  }
  const seenIds = new Set();
  const seenCells = new Set();
  const result = [];
  for (let index = 0; index < spawns.length; index += 1) {
    const spawn = spawns[index];
    const label = `botSpawns[${index}]`;
    if (!isPlainObject(spawn)) {
      errors.push(`${label}: expected a plain object`);
      continue;
    }
    checkKeys(spawn, BOT_SPAWN_KEYS, label, errors, new Set(["homeX", "homeY"]));
    if (typeof spawn.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spawn.id) || spawn.id.length > 24) {
      errors.push(`${label}.id: expected a kebab-case identifier`);
      continue;
    }
    if (seenIds.has(spawn.id)) {
      errors.push(`${label}.id: duplicate bot "${spawn.id}"`);
      continue;
    }
    const pos = { x: spawn.x, y: spawn.y };
    if (!Number.isInteger(spawn.x) || !Number.isInteger(spawn.y) || !isInside(grid, pos)) {
      errors.push(`${label}.x/y: expected in-bounds integers`);
      continue;
    }
    if (wallSet.has(cellKey(pos))) {
      errors.push(`${label}: cannot be a wall`);
      continue;
    }
    if (!MAZE_DIRECTIONS.includes(spawn.direction)) {
      errors.push(`${label}.direction: expected one of ${MAZE_DIRECTIONS.join(", ")}`);
      continue;
    }
    const homeX = spawn.homeX === undefined ? spawn.x : spawn.homeX;
    const homeY = spawn.homeY === undefined ? spawn.y : spawn.homeY;
    if (!Number.isInteger(homeX) || !Number.isInteger(homeY) || !isInside(grid, { x: homeX, y: homeY })) {
      errors.push(`${label}.homeX/homeY: expected in-bounds integers`);
      continue;
    }
    if (wallSet.has(`${homeX},${homeY}`)) {
      errors.push(`${label}.home: cannot be a wall`);
      continue;
    }
    const key = cellKey(pos);
    if (seenCells.has(key)) {
      errors.push(`${label}: duplicate bot spawn cell ${key}`);
      continue;
    }
    seenIds.add(spawn.id);
    seenCells.add(key);
    result.push({
      id: spawn.id,
      x: spawn.x,
      y: spawn.y,
      direction: spawn.direction,
      pendingDirection: spawn.direction,
      mode: "patrol",
      homeX,
      homeY
    });
  }
  if (result.length === 0) {
    errors.push("botSpawns: no valid bot spawns");
    return null;
  }
  return result;
}

export function createMazeGame(options = {}) {
  const errors = [];
  if (!isPlainObject(options)) {
    errors.push("options: expected a plain object");
  } else {
    checkKeys(options, CREATE_OPTION_KEYS, "options", errors, CREATE_OPTION_KEYS);
  }
  const config = isPlainObject(options) ? options : {};
  const layout = config.layout === undefined ? DEFAULT_MAZE_LAYOUT : config.layout;
  const seed = config.seed === undefined ? DEFAULT_MAZE_SEED : config.seed;
  const lives = config.lives === undefined ? DEFAULT_MAZE_LIVES : config.lives;
  const pointsPerDot = config.pointsPerDot === undefined ? DEFAULT_POINTS_PER_DOT : config.pointsPerDot;
  const pointsPerPower = config.pointsPerPower === undefined ? DEFAULT_POINTS_PER_POWER : config.pointsPerPower;
  const pointsPerBot = config.pointsPerBot === undefined ? DEFAULT_POINTS_PER_BOT : config.pointsPerBot;
  const powerDurationTicks = config.powerDurationTicks === undefined ? DEFAULT_POWER_DURATION_TICKS : config.powerDurationTicks;
  const respawnInvulnerableTicks = config.respawnInvulnerableTicks === undefined ? DEFAULT_RESPAWN_INVULNERABLE_TICKS : config.respawnInvulnerableTicks;
  const wrapX = config.wrapX === undefined ? DEFAULT_MAZE_WRAP_X : config.wrapX;
  const wrapY = config.wrapY === undefined ? DEFAULT_MAZE_WRAP_Y : config.wrapY;
  const maxScore = config.maxScore === undefined ? MAX_MAZE_SCORE : config.maxScore;

  if (!isUint32(seed)) errors.push("seed: expected an unsigned 32-bit integer");
  if (!Number.isInteger(lives) || lives < 1 || lives > MAX_MAZE_LIVES) errors.push(`lives: expected an integer from 1 to ${MAX_MAZE_LIVES}`);
  for (const [name, value] of [["pointsPerDot", pointsPerDot], ["pointsPerPower", pointsPerPower], ["pointsPerBot", pointsPerBot]]) {
    if (!Number.isInteger(value) || value < 1 || value > MAX_POINTS_PER_ITEM) errors.push(`${name}: expected an integer from 1 to ${MAX_POINTS_PER_ITEM}`);
  }
  if (!Number.isInteger(powerDurationTicks) || powerDurationTicks < 1 || powerDurationTicks > MAX_POWER_DURATION_TICKS) {
    errors.push(`powerDurationTicks: expected an integer from 1 to ${MAX_POWER_DURATION_TICKS}`);
  }
  if (!Number.isInteger(respawnInvulnerableTicks) || respawnInvulnerableTicks < 0 || respawnInvulnerableTicks > MAX_RESPAWN_INVULNERABLE_TICKS) {
    errors.push(`respawnInvulnerableTicks: expected an integer from 0 to ${MAX_RESPAWN_INVULNERABLE_TICKS}`);
  }
  if (typeof wrapX !== "boolean") errors.push("wrapX: expected a boolean");
  if (typeof wrapY !== "boolean") errors.push("wrapY: expected a boolean");
  if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > MAX_MAZE_SCORE) errors.push(`maxScore: expected an integer from 1 to ${MAX_MAZE_SCORE}`);

  const normalized = normalizeLayout(layout);
  if (!normalized.ok) {
    errors.push(normalized.error);
  }
  if (errors.length) throw new Error(`Invalid Neon Alley options: ${errors.join("; ")}`);

  const grid = { width: normalized.width, height: normalized.height };
  const wallSet = buildWallSet(normalized.walls);
  const playerSpawn = config.playerSpawn === undefined ? DEFAULT_MAZE_PLAYER_SPAWN : config.playerSpawn;
  const botSpawns = config.botSpawns === undefined ? DEFAULT_MAZE_BOT_SPAWNS : config.botSpawns;
  const player = validatePlayerSpawn(playerSpawn, grid, wallSet, "playerSpawn", errors);
  const bots = validateBotSpawns(botSpawns, grid, wallSet, errors);
  if (player && bots && bots.some(bot => sameCell(bot, player))) {
    errors.push("botSpawns: bot spawn cannot overlap player spawn");
  }
  if (errors.length) throw new Error(`Invalid Neon Alley options: ${errors.join("; ")}`);

  // Remove any collectible under player/bot spawns so start is safe/deterministic.
  const occupiedStart = new Set([cellKey(player), ...bots.map(cellKey)]);
  const dots = normalized.dots.filter(cell => !occupiedStart.has(cellKey(cell)));
  const powers = normalized.powers.filter(cell => !occupiedStart.has(cellKey(cell)));
  const totalDots = dots.length + powers.length;
  if (totalDots < 1) throw new Error("Invalid Neon Alley options: layout: expected at least one collectible");

  const state = {
    version: ARCADE_MAZE_VERSION,
    status: "ready",
    theme: "neon-alley",
    grid,
    layout: normalized.rows.slice(),
    walls: normalized.walls.map(cell => ({ x: cell.x, y: cell.y })),
    dots: dots.map(cell => ({ x: cell.x, y: cell.y })),
    powers: powers.map(cell => ({ x: cell.x, y: cell.y })),
    wrap: { x: wrapX, y: wrapY },
    player: { x: player.x, y: player.y, direction: player.direction, pendingDirection: player.pendingDirection },
    playerSpawn: { x: player.x, y: player.y, direction: player.direction },
    bots: bots.map(bot => ({ ...bot })),
    botSpawns: bots.map(bot => ({ id: bot.id, x: bot.x, y: bot.y, direction: bot.direction, homeX: bot.homeX, homeY: bot.homeY })),
    score: 0,
    maxScore,
    lives,
    maxLives: lives,
    pointsPerDot,
    pointsPerPower,
    pointsPerBot,
    powerDurationTicks,
    powerTicksRemaining: 0,
    respawnInvulnerableTicks,
    invulnerableTicksRemaining: 0,
    dotsEaten: 0,
    totalDots,
    botsCaught: 0,
    seed: seed >>> 0,
    rngState: seed >>> 0,
    tick: 0
  };

  const validationErrors = validateMazeGame(state);
  if (validationErrors.length) throw new Error(`Invalid Neon Alley options: ${validationErrors.join("; ")}`);
  return state;
}

function validateStateOrFail(state) {
  const errors = validateMazeGame(state);
  if (errors.length) return controlFailure("invalid-state", errors[0], null);
  return null;
}

export function startMazeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "ready") return controlFailure("not-ready", "Only a ready game can start.", cloneState(state));
  return controlSuccess("started", { ...cloneState(state), status: "running" });
}

export function setMazeDirection(state, direction) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (!MAZE_DIRECTIONS.includes(direction)) {
    return controlFailure("invalid-direction", `Direction must be one of ${MAZE_DIRECTIONS.join(", ")}.`, cloneState(state));
  }
  if (state.status !== "running") return controlFailure("not-running", "Direction can only be queued while running.", cloneState(state));
  const next = cloneState(state);
  // Queue direction for next tick; opposite is allowed as a buffered turn (player intent),
  // but actual movement resolves against walls. This keeps controls responsive.
  next.player.pendingDirection = direction;
  return controlSuccess("queued", next);
}

export function pauseMazeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "running") return controlFailure("not-running", "Only a running game can pause.", cloneState(state));
  const next = cloneState(state);
  next.status = "paused";
  return controlSuccess("paused", next);
}

export function resumeMazeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "paused") return controlFailure("not-paused", "Only a paused game can resume.", cloneState(state));
  const next = cloneState(state);
  next.status = "running";
  return controlSuccess("resumed", next);
}

export function togglePauseMazeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status === "running") return pauseMazeGame(state);
  if (state.status === "paused") return resumeMazeGame(state);
  return controlFailure("not-pausable", "Only a running or paused game can toggle pause.", cloneState(state));
}

export function exitMazeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status === "exited") return controlFailure("already-exited", "The game already exited.", cloneState(state));
  const next = cloneState(state);
  next.status = "exited";
  return controlSuccess("exited", next);
}

export function restartMazeGame(state, options = {}) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  const errors = [];
  if (!isPlainObject(options)) {
    errors.push("options: expected a plain object");
  } else {
    checkKeys(options, RESTART_OPTION_KEYS, "options", errors, RESTART_OPTION_KEYS);
    if ("seed" in options && !isUint32(options.seed)) errors.push("options.seed: expected an unsigned 32-bit integer");
  }
  if (errors.length) return controlFailure("invalid-options", errors[0], cloneState(state));
  const seed = isPlainObject(options) && "seed" in options ? options.seed : state.seed;
  return controlSuccess("restarted", createMazeGame({
    layout: state.layout,
    seed,
    lives: state.maxLives,
    pointsPerDot: state.pointsPerDot,
    pointsPerPower: state.pointsPerPower,
    pointsPerBot: state.pointsPerBot,
    powerDurationTicks: state.powerDurationTicks,
    respawnInvulnerableTicks: state.respawnInvulnerableTicks,
    wrapX: state.wrap.x,
    wrapY: state.wrap.y,
    maxScore: state.maxScore,
    playerSpawn: { ...state.playerSpawn },
    botSpawns: state.botSpawns.map(bot => ({ ...bot }))
  }));
}


function awardScore(state, amount) {
  state.score = Math.min(state.maxScore, state.score + amount);
}

function collectAtPosition(state) {
  const key = cellKey(state.player);
  const dotIndex = state.dots.findIndex(cell => cellKey(cell) === key);
  if (dotIndex !== -1) {
    state.dots.splice(dotIndex, 1);
    state.dotsEaten += 1;
    awardScore(state, state.pointsPerDot);
    return "dot";
  }
  const powerIndex = state.powers.findIndex(cell => cellKey(cell) === key);
  if (powerIndex !== -1) {
    state.powers.splice(powerIndex, 1);
    state.dotsEaten += 1;
    awardScore(state, state.pointsPerPower);
    state.powerTicksRemaining = state.powerDurationTicks;
    // When power activates, bots flee; reverse their direction for a clear visual/logic cue.
    for (const bot of state.bots) {
      bot.mode = "flee";
      const opposite = MAZE_OPPOSITES[bot.direction];
      // Only reverse if not blocked; otherwise keep direction.
      const reverseMove = resolveMove(bot, opposite, state.grid, state.wrap, buildWallSet(state.walls));
      if (reverseMove.ok) {
        bot.direction = opposite;
        bot.pendingDirection = opposite;
      }
    }
    return "power";
  }
  return null;
}

function resetActors(state) {
  // Put player and bots back to spawn positions.
  const spawn = state.playerSpawn;
  state.player.x = spawn.x;
  state.player.y = spawn.y;
  state.player.direction = spawn.direction;
  state.player.pendingDirection = spawn.direction;
  state.bots = state.botSpawns.map(bot => ({
    id: bot.id,
    x: bot.x,
    y: bot.y,
    direction: bot.direction,
    pendingDirection: bot.direction,
    mode: "patrol",
    homeX: bot.homeX,
    homeY: bot.homeY
  }));
  state.powerTicksRemaining = 0;
}

function handlePlayerBotCollision(state, botIndex) {
  const bot = state.bots[botIndex];
  if (!sameCell(state.player, bot)) return "none";
  if (state.powerTicksRemaining > 0) {
    // Catch bot: score and send it home.
    awardScore(state, state.pointsPerBot);
    state.botsCaught += 1;
    const spawn = state.botSpawns.find(entry => entry.id === bot.id) || { x: bot.homeX, y: bot.homeY, direction: "up", homeX: bot.homeX, homeY: bot.homeY };
    bot.x = spawn.x;
    bot.y = spawn.y;
    bot.direction = spawn.direction;
    bot.pendingDirection = spawn.direction;
    bot.mode = "flee";
    bot.homeX = spawn.homeX;
    bot.homeY = spawn.homeY;
    return "caught";
  }
  if (state.invulnerableTicksRemaining > 0) return "shielded";
  // Player hit.
  state.lives -= 1;
  if (state.lives <= 0) {
    state.lives = 0;
    state.status = "lost";
    return "lost";
  }
  // Respawn actors but keep board progress.
  resetActors(state);
  state.invulnerableTicksRemaining = state.respawnInvulnerableTicks;
  return "life-lost";
}

export function stepMazeGame(state) {
  const failure = validateStateOrFail(state);
  if (failure) return failure;
  if (state.status !== "running") return controlFailure("not-running", "Only a running game can step.", cloneState(state));

  const next = cloneState(state);
  next.tick += 1;
  if (next.invulnerableTicksRemaining > 0) next.invulnerableTicksRemaining -= 1;
  if (next.powerTicksRemaining > 0) next.powerTicksRemaining -= 1;

  const wallSet = buildWallSet(next.walls);
  const grid = next.grid;
  const wrap = next.wrap;

  // Move player: try pending direction first (queued corner turn), then current direction.
  const tryDirs = [];
  if (MAZE_DIRECTIONS.includes(next.player.pendingDirection)) tryDirs.push(next.player.pendingDirection);
  if (!tryDirs.includes(next.player.direction)) tryDirs.push(next.player.direction);
  let moved = false;
  const queuedDir = next.player.pendingDirection;
  for (const dir of tryDirs) {
    const move = resolveMove(next.player, dir, grid, wrap, wallSet);
    if (move.ok) {
      next.player.x = move.cell.x;
      next.player.y = move.cell.y;
      next.player.direction = dir;
      // Preserve a buffered turn when we had to fall back to current direction so
      // players can pre-turn before an intersection (no wall-stop required).
      next.player.pendingDirection = (dir === queuedDir) ? dir : queuedDir;
      moved = true;
      break;
    }
  }
  if (!moved) {
    // blocked; keep position and direction, but preserve pendingDirection for next chance.
  }

  // Collectible at player position.
  collectAtPosition(next);

  // Check win after collection.
  if (next.dots.length === 0 && next.powers.length === 0) {
    next.status = "won";
    return controlSuccess("won", next);
  }

  // Collision before bots move (player stepped into bot).
  const caughtThisTick = new Set();
  for (let index = 0; index < next.bots.length; index += 1) {
    const outcome = handlePlayerBotCollision(next, index);
    if (outcome === "lost") return controlSuccess("lost", next);
    if (outcome === "life-lost") return controlSuccess("life-lost", next);
    if (outcome === "caught") caughtThisTick.add(index);
  }

  // Move bots.
  for (let index = 0; index < next.bots.length; index += 1) {
    const bot = next.bots[index];
    if (caughtThisTick.has(index)) continue; // already sent home this tick
    const mode = next.powerTicksRemaining > 0 ? "flee" : "chase";
    bot.mode = mode;
    const target = mode === "flee"
      ? { x: (grid.width - 1) - next.player.x, y: (grid.height - 1) - next.player.y } // flee toward opposite side
      : { x: next.player.x, y: next.player.y };
    const pick = pickDirection(bot, target, mode, grid, wrap, wallSet, next.rngState);
    next.rngState = pick.rngState;
    bot.pendingDirection = pick.direction;
    const move = resolveMove(bot, pick.direction, grid, wrap, wallSet);
    if (move.ok) {
      bot.x = move.cell.x;
      bot.y = move.cell.y;
      bot.direction = pick.direction;
    } else {
      // try any available direction
      const alts = availableDirections(bot, grid, wrap, wallSet);
      if (alts.length > 0) {
        const altPick = nextRandom(next.rngState);
        next.rngState = altPick.rngState;
        const alt = alts[Math.floor(altPick.value * alts.length)];
        const altMove = resolveMove(bot, alt, grid, wrap, wallSet);
        if (altMove.ok) {
          bot.x = altMove.cell.x;
          bot.y = altMove.cell.y;
          bot.direction = alt;
          bot.pendingDirection = alt;
        }
      }
    }

    // Collision after bot move.
    const outcome = handlePlayerBotCollision(next, index);
    if (outcome === "lost") return controlSuccess("lost", next);
    if (outcome === "life-lost") return controlSuccess("life-lost", next);
  }

  // Win check (in case something changed)
  if (next.dots.length === 0 && next.powers.length === 0) {
    next.status = "won";
    return controlSuccess("won", next);
  }

  return controlSuccess("stepped", next);
}

export function parseMazeGame(raw) {
  if (typeof raw !== "string") return { ok: false, state: null, errors: ["state: expected JSON text"] };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, state: null, errors: ["state: invalid JSON"] };
  }
  const errors = validateMazeGame(data);
  if (errors.length) return { ok: false, state: null, errors };
  return { ok: true, state: cloneState(data), errors: [] };
}

export function serializeMazeGame(state) {
  const errors = validateMazeGame(state);
  if (errors.length) throw new Error(`Invalid Neon Alley state: ${errors.join("; ")}`);
  return JSON.stringify(state);
}

export function getMazeGameSnapshot(state) {
  const errors = validateMazeGame(state);
  if (errors.length) return { ok: false, code: "invalid-state", error: errors[0], snapshot: null };
  const snapshot = {
    status: state.status,
    theme: state.theme,
    score: state.score,
    maxScore: state.maxScore,
    lives: state.lives,
    maxLives: state.maxLives,
    dotsRemaining: state.dots.length + state.powers.length,
    dotsEaten: state.dotsEaten,
    totalDots: state.totalDots,
    botsCaught: state.botsCaught,
    powerTicksRemaining: state.powerTicksRemaining,
    tick: state.tick,
    seed: state.seed,
    grid: { width: state.grid.width, height: state.grid.height },
    player: { x: state.player.x, y: state.player.y, direction: state.player.direction },
    bots: state.bots.map(bot => ({ id: bot.id, x: bot.x, y: bot.y, mode: bot.mode })),
    won: state.status === "won",
    lost: state.status === "lost"
  };
  return { ok: true, code: "snapshot", error: "", snapshot };
}

export function describeMazeGame(state) {
  const errors = validateMazeGame(state);
  if (errors.length) return `Neon Alley unavailable: ${errors[0]}`;
  const grid = `${state.grid.width}×${state.grid.height}`;
  const remaining = state.dots.length + state.powers.length;
  const power = state.powerTicksRemaining > 0 ? `, power ${state.powerTicksRemaining}t` : "";
  return `Neon Alley: ${state.status} on ${grid}, score ${state.score}, lives ${state.lives}/${state.maxLives}, remaining ${remaining}/${state.totalDots}${power}.`;
}