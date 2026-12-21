/**
 * Harbor Tiles — original deterministic short-session signal-route puzzle.
 * Pure ES module: no DOM, no WebGL, no Math.random(), no Date.now(), no performance.now().
 * All randomness flows through an injected/owned mulberry32 PRNG state (uint32).
 *
 * Original theme: rotate modular harbor signal tiles to link beacon nodes.
 * NOT legacy falling-block or match-three clones.
 */

export const HARBOR_VERSION = 1;
export const HARBOR_STATUS = Object.freeze(["ready", "running", "paused", "won", "lost"]);
export const TILE_TYPES = Object.freeze(["straight", "corner", "tee", "cross"]);
export const DIRS = Object.freeze(["N", "E", "S", "W"]);
export const DIR_VECTORS = Object.freeze({ N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } });
export const OPPOSITE = Object.freeze({ N: "S", S: "N", E: "W", W: "E" });
export const GRID_SIZE = 5;
export const MAX_STAGE = 99;
export const MAX_MOVES = 999;
const UINT32_MAX = 0xffffffff;

function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
function isPlainObject(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }
function toUint32(value) { if (!Number.isInteger(value) || value < 0 || value > UINT32_MAX) return null; return value >>> 0; }
function clone(value) { return structuredClone(value); }

export function nextRandom(rngState) {
  let t = (rngState + 0x6d2b79f5) >>> 0;
  let m = Math.imul(t ^ (t >>> 15), t | 1);
  m ^= m + Math.imul(m ^ (m >>> 7), m | 61);
  const value = ((m ^ (m >>> 14)) >>> 0) / 4294967296;
  return { value, rngState: t };
}
function rngInt(rngState, min, max) {
  const r = nextRandom(rngState);
  const span = max - min + 1;
  return { value: min + Math.floor(r.value * span), rngState: r.rngState };
}

function normalizeSeed(seed) { if (seed === undefined) return 1; return toUint32(seed); }

// Connection masks for rotation 0 (base orientation).
// straight: N-S, corner: N-E, tee: N-E-S (missing W), cross: all
const BASE_CONNECTIONS = {
  straight: { N: true, E: false, S: true, W: false },
  corner:   { N: true, E: true, S: false, W: false },
  tee:      { N: true, E: true, S: true, W: false },
  cross:    { N: true, E: true, S: true, W: true }
};

export function connectionsFor(type, rotation) {
  const base = BASE_CONNECTIONS[type];
  if (!base) throw new Error(`Unknown tile type: ${type}`);
  const rot = ((rotation % 4) + 4) % 4;
  const dirs = ["N", "E", "S", "W"];
  const out = {};
  for (let i = 0; i < 4; i += 1) {
    const from = dirs[i];
    const to = dirs[(i + rot) % 4];
    out[to] = base[from];
  }
  return out;
}

function makeTile(type, rotation) {
  return { type, rotation: ((rotation % 4) + 4) % 4, fixed: false };
}

function indexOf(x, y, size = GRID_SIZE) { return y * size + x; }
function inBounds(x, y, size = GRID_SIZE) { return x >= 0 && y >= 0 && x < size && y < size; }

export function findHarborPath(stateOrGrid, start, end, size = GRID_SIZE) {
  const grid = Array.isArray(stateOrGrid) ? stateOrGrid : stateOrGrid.tiles;
  const startKey = `${start.x},${start.y}`;
  const endKey = `${end.x},${end.y}`;
  const prev = new Map();
  const queue = [{ x: start.x, y: start.y }];
  prev.set(startKey, null);
  for (let qi = 0; qi < queue.length; qi += 1) {
    const cur = queue[qi];
    if (cur.x === end.x && cur.y === end.y) {
      const path = [];
      let k = endKey;
      while (k !== null) {
        const [x, y] = k.split(",").map(Number);
        path.push({ x, y });
        k = prev.get(k) ?? null;
      }
      path.reverse();
      return path;
    }
    const tile = grid[indexOf(cur.x, cur.y, size)];
    if (!tile) continue;
    const conns = connectionsFor(tile.type, tile.rotation);
    for (const dir of DIRS) {
      if (!conns[dir]) continue;
      const v = DIR_VECTORS[dir];
      const nx = cur.x + v.x;
      const ny = cur.y + v.y;
      if (!inBounds(nx, ny, size)) continue;
      const nTile = grid[indexOf(nx, ny, size)];
      if (!nTile) continue;
      const nConns = connectionsFor(nTile.type, nTile.rotation);
      if (!nConns[OPPOSITE[dir]]) continue;
      const key = `${nx},${ny}`;
      if (prev.has(key)) continue;
      prev.set(key, `${cur.x},${cur.y}`);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

export function hasPath(stateOrGrid, start, end, size = GRID_SIZE) {
  return findHarborPath(stateOrGrid, start, end, size) !== null;
}

// Build a solved base layout with a guaranteed path, then scramble.
function buildSolvedLayout(stage, seed) {
  const size = GRID_SIZE;
  let rng = (toUint32(seed) ^ Math.imul(stage, 2654435761)) >>> 0;
  // Start on left edge middle, end on right edge middle-ish.
  const start = { x: 0, y: 2 };
  const end = { x: size - 1, y: 2 };

  // Start with cross tiles as a flexible base, then carve a guaranteed path.
  const tiles = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // mix of types for variety
      const roll = nextRandom(rng); rng = roll.rngState;
      const types = ["straight", "corner", "tee", "straight", "corner", "tee", "cross"];
      tiles.push(makeTile(types[Math.floor(roll.value * types.length)], 0));
    }
  }

  // Carve a deterministic random-ish path from start to end.
  const path = [];
  let cx = start.x; let cy = start.y;
  const visited = new Set([`${cx},${cy}`]);
  path.push({ x: cx, y: cy });
  let guard = 0;
  while ((cx !== end.x || cy !== end.y) && guard < 200) {
    guard += 1;
    const candidates = [];
    for (const dir of DIRS) {
      const v = DIR_VECTORS[dir];
      const nx = cx + v.x; const ny = cy + v.y;
      if (!inBounds(nx, ny, size)) continue;
      if (visited.has(`${nx},${ny}`)) continue;
      // prefer moving toward end
      const distBefore = Math.abs(end.x - cx) + Math.abs(end.y - cy);
      const distAfter = Math.abs(end.x - nx) + Math.abs(end.y - ny);
      const weight = distAfter <= distBefore ? 3 : 1;
      for (let w = 0; w < weight; w += 1) candidates.push({ x: nx, y: ny });
    }
    if (candidates.length === 0) {
      // backtrack
      if (path.length <= 1) break;
      path.pop();
      const prev = path[path.length - 1];
      cx = prev.x; cy = prev.y;
      continue;
    }
    const pick = rngInt(rng, 0, candidates.length - 1);
    rng = pick.rngState;
    const next = candidates[pick.value];
    cx = next.x; cy = next.y;
    visited.add(`${cx},${cy}`);
    path.push({ x: cx, y: cy });
  }
  // If path didn't reach end, force a simple path.
  if (cx !== end.x || cy !== end.y) {
    // clear and make a straight horizontal path along row 2
    path.length = 0;
    for (let x = 0; x < size; x += 1) path.push({ x, y: 2 });
  }

  // Set tiles along path to have correct connections.
  for (let i = 0; i < path.length; i += 1) {
    const cur = path[i];
    const prev = path[i - 1] || null;
    const nxt = path[i + 1] || null;
    const needed = { N: false, E: false, S: false, W: false };
    if (prev) {
      if (prev.x === cur.x - 1) needed.W = true;
      if (prev.x === cur.x + 1) needed.E = true;
      if (prev.y === cur.y - 1) needed.N = true;
      if (prev.y === cur.y + 1) needed.S = true;
    }
    if (nxt) {
      if (nxt.x === cur.x - 1) needed.W = true;
      if (nxt.x === cur.x + 1) needed.E = true;
      if (nxt.y === cur.y - 1) needed.N = true;
      if (nxt.y === cur.y + 1) needed.S = true;
    }
    // For start/end on edges, add entry/exit direction.
    if (cur.x === start.x && cur.y === start.y) needed.W = true;
    if (cur.x === end.x && cur.y === end.y) needed.E = true;

    const tile = pickTileForConnections(needed, rng);
    rng = tile.rngState;
    tiles[indexOf(cur.x, cur.y, size)] = { type: tile.type, rotation: tile.rotation, fixed: false };
  }

  // Ensure start and end tiles are fixed anchors (visually special but still typed).
  tiles[indexOf(start.x, start.y, size)].fixed = true;
  tiles[indexOf(end.x, end.y, size)].fixed = true;

  return { tiles, start, end, rngState: rng >>> 0, path };
}

function pickTileForConnections(needed, rngState) {
  // Find a tile type+rotation that satisfies all needed connections (and may have extras).
  const candidates = [];
  for (const type of TILE_TYPES) {
    for (let rot = 0; rot < 4; rot += 1) {
      const conns = connectionsFor(type, rot);
      let ok = true;
      for (const dir of DIRS) { if (needed[dir] && !conns[dir]) { ok = false; break; } }
      if (ok) candidates.push({ type, rotation: rot });
    }
  }
  if (candidates.length === 0) {
    // fallback to cross
    return { type: "cross", rotation: 0, rngState };
  }
  const pick = rngInt(rngState, 0, candidates.length - 1);
  return { type: candidates[pick.value].type, rotation: candidates[pick.value].rotation, rngState: pick.rngState };
}

function scrambleTiles(tiles, start, end, rngState, stage) {
  let rng = rngState;
  const size = GRID_SIZE;
  const out = tiles.map((t) => ({ ...t }));
  // Rotate non-fixed tiles a deterministic number of times.
  const rotations = 1 + ((stage - 1) % 2); // 1..2 passes
  for (let pass = 0; pass < rotations; pass += 1) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if ((x === start.x && y === start.y) || (x === end.x && y === end.y)) continue;
        const idx = indexOf(x, y, size);
        if (out[idx].fixed) continue;
        const roll = rngInt(rng, 0, 3);
        rng = roll.rngState;
        // avoid leaving it in solved orientation too often: force at least 1 rotation sometimes
        const rot = roll.value === 0 ? 1 : roll.value;
        out[idx].rotation = ((out[idx].rotation + rot) % 4 + 4) % 4;
      }
    }
  }
  // Optional swaps for higher stages (reversible by player swaps).
  const swaps = Math.min(stage - 1, 4);
  for (let i = 0; i < swaps; i += 1) {
    const aRoll = rngInt(rng, 0, size * size - 1); rng = aRoll.rngState;
    const bRoll = rngInt(rng, 0, size * size - 1); rng = bRoll.rngState;
    const ax = aRoll.value % size; const ay = Math.floor(aRoll.value / size);
    const bx = bRoll.value % size; const by = Math.floor(bRoll.value / size);
    if ((ax === start.x && ay === start.y) || (ax === end.x && ay === end.y)) continue;
    if ((bx === start.x && by === start.y) || (bx === end.x && by === end.y)) continue;
    const ai = indexOf(ax, ay, size); const bi = indexOf(bx, by, size);
    if (out[ai].fixed || out[bi].fixed) continue;
    const tmp = out[ai]; out[ai] = out[bi]; out[bi] = tmp;
  }
  return { tiles: out, rngState: rng >>> 0 };
}

function isBreakableTile(tile) {
  if (!tile || tile.fixed) return false;
  // Cross is symmetric under all 90-degree rotations; rotating it never changes connections.
  if (tile.type === "cross") return false;
  return true;
}

function rotateTile(tile, steps = 1) {
  tile.rotation = ((tile.rotation + steps) % 4 + 4) % 4;
}

function ensureScrambleNotSolved(tiles, start, end, size, stage, rngState, solutionPath = []) {
  let rng = rngState >>> 0;
  const minMovesTarget = stage <= 1 ? 2 : 3;
  let safety = 0;

  const connectedPath = () => findHarborPath(tiles, start, end, size);

  // Break any currently connected path by rotating non-symmetric tiles along it.
  // Each rotation is reversible, so the puzzle remains solvable.
  let path = connectedPath();
  while (path && safety < 200) {
    safety += 1;
    let changed = false;
    // Prefer interior path tiles (not start/end) so we break the route, not anchors.
    for (let i = path.length - 2; i >= 1 && !changed; i -= 1) {
      const p = path[i];
      const tile = tiles[indexOf(p.x, p.y, size)];
      if (!isBreakableTile(tile)) continue;
      rotateTile(tile, 1);
      changed = true;
    }
    // Fallback: any breakable non-anchor tile on the board.
    if (!changed) {
      outer: for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          if ((x === start.x && y === start.y) || (x === end.x && y === end.y)) continue;
          const tile = tiles[indexOf(x, y, size)];
          if (!isBreakableTile(tile)) continue;
          rotateTile(tile, 1);
          changed = true;
          break outer;
        }
      }
    }
    if (!changed) break; // no breakable tiles at all (should not happen)
    path = connectedPath();
  }

  // Ensure at least 2-3 moves are needed where possible by disturbing extra
  // non-symmetric tiles along the known solution path (then any others).
  if (!connectedPath()) {
    const preferred = [];
    const seen = new Set();
    const push = (x, y) => {
      const k = x + "," + y;
      if (seen.has(k)) return;
      if ((x === start.x && y === start.y) || (x === end.x && y === end.y)) return;
      if (!inBounds(x, y, size)) return;
      seen.add(k);
      preferred.push({ x, y });
    };
    for (const p of solutionPath) push(p.x, p.y);
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) push(x, y);

    let disturbed = 0;
    for (const p of preferred) {
      if (disturbed >= minMovesTarget) break;
      const tile = tiles[indexOf(p.x, p.y, size)];
      if (!isBreakableTile(tile)) continue;
      const before = tile.rotation;
      const roll = rngInt(rng, 1, 3);
      rng = roll.rngState;
      rotateTile(tile, roll.value);
      if (connectedPath()) {
        // revert if we accidentally solved it again
        tile.rotation = before;
        continue;
      }
      disturbed += 1;
    }
    // Second pass: guarantee at least one extra move when possible.
    if (disturbed < minMovesTarget) {
      for (const p of preferred) {
        if (disturbed >= minMovesTarget) break;
        const tile = tiles[indexOf(p.x, p.y, size)];
        if (!isBreakableTile(tile)) continue;
        const before = tile.rotation;
        rotateTile(tile, 1);
        if (connectedPath()) { tile.rotation = before; continue; }
        disturbed += 1;
      }
    }
  }

  // Final guard: never return a solved board.
  let guard = 0;
  while (connectedPath() && guard < 400) {
    guard += 1;
    let changed = false;
    for (let y = 0; y < size && !changed; y += 1) {
      for (let x = 0; x < size && !changed; x += 1) {
        if ((x === start.x && y === start.y) || (x === end.x && y === end.y)) continue;
        const tile = tiles[indexOf(x, y, size)];
        if (!isBreakableTile(tile)) continue;
        rotateTile(tile, 1);
        changed = true;
      }
    }
    if (!changed) break;
  }

  return rng >>> 0;
}

function createInitialState(options = {}) {
  const seed = normalizeSeed(options.seed);
  if (seed === null) throw new Error("createHarborGame: seed must be an unsigned 32-bit integer");
  const stage = options.stage === undefined ? 1 : options.stage;
  if (!Number.isInteger(stage) || stage < 1 || stage > MAX_STAGE) throw new Error("createHarborGame: stage must be integer 1..99");

  let attempt = 0;
  let chosen = null;
  while (attempt < 8 && !chosen) {
    const attemptSeed = (seed + attempt * 1013) >>> 0;
    const built = buildSolvedLayout(stage, attemptSeed);
    // Verify solved layout has a path (BFS/DFS check).
    if (!hasPath(built.tiles, built.start, built.end, GRID_SIZE)) { attempt += 1; continue; }
    const scrambled = scrambleTiles(built.tiles, built.start, built.end, built.rngState, stage);
    // The scrambled board is solvable by construction (reverse rotations/swaps).
    // Ensure it is NOT already solved and needs a few moves where possible.
    const ensuredRng = ensureScrambleNotSolved(scrambled.tiles, built.start, built.end, GRID_SIZE, stage, scrambled.rngState, built.path);
    scrambled.rngState = ensuredRng;
    // Absolute safety: never emit an already-solved board.
    if (hasPath(scrambled.tiles, built.start, built.end, GRID_SIZE)) { attempt += 1; continue; }
    chosen = { tiles: scrambled.tiles, start: built.start, end: built.end, rngState: scrambled.rngState, solutionPath: built.path };
    attempt += 1;
  }
  if (!chosen) {
    // Deterministic fallback: build a simple line then break it.
    const tiles = [];
    for (let y = 0; y < GRID_SIZE; y += 1) for (let x = 0; x < GRID_SIZE; x += 1) tiles.push(makeTile("straight", 0));
    for (let x = 0; x < GRID_SIZE; x += 1) tiles[indexOf(x, 2)] = { type: "straight", rotation: 1, fixed: x === 0 || x === 4 };
    // break two interior tiles so it is not already solved
    rotateTile(tiles[indexOf(1, 2)], 1);
    rotateTile(tiles[indexOf(3, 2)], 1);
    chosen = { tiles, start: { x: 0, y: 2 }, end: { x: 4, y: 2 }, rngState: seed >>> 0, solutionPath: [] };
  }

  const par = 10 + stage * 4;
  return {
    version: HARBOR_VERSION,
    status: "ready",
    seed: seed >>> 0,
    rngState: chosen.rngState >>> 0,
    tick: 0,
    stage,
    score: 0,
    moves: 0,
    par,
    maxMoves: par + 15,
    size: GRID_SIZE,
    tiles: chosen.tiles,
    start: chosen.start,
    end: chosen.end,
    cursor: { x: 0, y: 0 },
    selected: null,
    undoStack: [],
    won: false,
    events: []
  };
}

export function createHarborGame(options = {}) {
  if (!isPlainObject(options)) throw new Error("createHarborGame: options must be a plain object");
  const allowed = new Set(["seed", "stage"]);
  for (const key of Object.keys(options)) { if (!allowed.has(key)) throw new Error(`createHarborGame: unknown option "${key}"`); }
  return createInitialState(options);
}

export function validateHarborState(state) {
  const errors = [];
  if (!isPlainObject(state)) return { ok: false, errors: ["state: expected plain object"] };
  if (state.version !== HARBOR_VERSION) errors.push("version: unsupported");
  if (!HARBOR_STATUS.includes(state.status)) errors.push("status: invalid");
  if (!Number.isInteger(state.seed) || state.seed < 0 || state.seed > UINT32_MAX) errors.push("seed: invalid");
  if (!Number.isInteger(state.stage) || state.stage < 1 || state.stage > MAX_STAGE) errors.push("stage: invalid");
  if (!Number.isInteger(state.moves) || state.moves < 0 || state.moves > MAX_MOVES) errors.push("moves: invalid");
  if (!Array.isArray(state.tiles) || state.tiles.length !== GRID_SIZE * GRID_SIZE) errors.push("tiles: invalid");
  if (!isPlainObject(state.start) || !isPlainObject(state.end)) errors.push("start/end: missing");
  return { ok: errors.length === 0, errors };
}

export function getHarborSnapshot(state) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, error: v.errors[0], code: "invalid-state", snapshot: null };
  const connected = hasPath(state.tiles, state.start, state.end, state.size);
  return {
    ok: true, error: "", code: "ok",
    snapshot: {
      version: state.version, status: state.status, seed: state.seed, tick: state.tick, stage: state.stage,
      score: state.score, moves: state.moves, par: state.par, maxMoves: state.maxMoves,
      size: state.size, tiles: state.tiles.map((t) => ({ ...t })), start: { ...state.start }, end: { ...state.end },
      cursor: { ...state.cursor }, selected: state.selected ? { ...state.selected } : null,
      connected, undoCount: state.undoStack.length
    }
  };
}

function cloneState(state) { return clone(state); }
function withEvents(state, events) { state.events = events; return state; }

export function startHarborGame(state) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "ready") return { ok: false, code: "invalid-transition", error: "start: only allowed from ready", state };
  const next = cloneState(state); next.status = "running";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "start" }]) };
}
export function pauseHarborGame(state) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "pause: only allowed from running", state };
  const next = cloneState(state); next.status = "paused";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "pause" }]) };
}
export function resumeHarborGame(state) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "paused") return { ok: false, code: "invalid-transition", error: "resume: only allowed from paused", state };
  const next = cloneState(state); next.status = "running";
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "resume" }]) };
}

export function moveHarborCursor(state, dx, dy) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (!Number.isInteger(dx) || !Number.isInteger(dy) || Math.abs(dx) > 1 || Math.abs(dy) > 1) {
    return { ok: false, code: "invalid-move", error: "move: dx/dy must be integer -1..1", state };
  }
  const next = cloneState(state);
  next.cursor.x = clamp(next.cursor.x + dx, 0, next.size - 1);
  next.cursor.y = clamp(next.cursor.y + dy, 0, next.size - 1);
  return { ok: true, code: "ok", error: "", state: withEvents(next, []) };
}

function checkWin(next, events) {
  if (hasPath(next.tiles, next.start, next.end, next.size)) {
    next.status = "won";
    next.won = true;
    const bonus = Math.max(0, (next.par - next.moves)) * 10;
    next.score = clamp(100 + bonus + Math.max(0, next.maxMoves - next.moves) * 2, 0, 999999);
    events.push({ type: "win", score: next.score });
    return true;
  }
  if (next.moves >= next.maxMoves) {
    next.status = "lost";
    events.push({ type: "gameover", reason: "moves" });
    return true;
  }
  return false;
}

export function rotateHarborTile(state, x, y) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "rotate: game not running", state };
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inBounds(x, y, state.size)) return { ok: false, code: "invalid-cell", error: "rotate: cell out of bounds", state };
  const idx = indexOf(x, y, state.size);
  const tile = state.tiles[idx];
  if (!tile) return { ok: false, code: "invalid-cell", error: "rotate: missing tile", state };
  if (tile.fixed) return { ok: false, code: "fixed-tile", error: "rotate: tile is fixed", state };
  const next = cloneState(state);
  next.undoStack.push({ kind: "rotate", x, y, prevRotation: next.tiles[idx].rotation });
  if (next.undoStack.length > 100) next.undoStack.shift();
  next.tiles[idx].rotation = (next.tiles[idx].rotation + 1) % 4;
  next.moves += 1;
  next.tick += 1;
  const events = [{ type: "rotate", x, y }];
  checkWin(next, events);
  return { ok: true, code: "ok", error: "", state: withEvents(next, events) };
}

export function swapHarborTiles(state, ax, ay, bx, by) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "swap: game not running", state };
  for (const [n, val] of [["ax", ax], ["ay", ay], ["bx", bx], ["by", by]]) {
    if (!Number.isInteger(val)) return { ok: false, code: "invalid-cell", error: `swap: ${n} must be integer`, state };
  }
  if (!inBounds(ax, ay, state.size) || !inBounds(bx, by, state.size)) return { ok: false, code: "invalid-cell", error: "swap: cell out of bounds", state };
  const manhattan = Math.abs(ax - bx) + Math.abs(ay - by);
  if (manhattan !== 1) return { ok: false, code: "not-adjacent", error: "swap: tiles must be adjacent", state };
  const ai = indexOf(ax, ay, state.size);
  const bi = indexOf(bx, by, state.size);
  if (state.tiles[ai].fixed || state.tiles[bi].fixed) return { ok: false, code: "fixed-tile", error: "swap: cannot swap fixed tile", state };
  const next = cloneState(state);
  next.undoStack.push({ kind: "swap", ax, ay, bx, by, a: { ...next.tiles[ai] }, b: { ...next.tiles[bi] } });
  if (next.undoStack.length > 100) next.undoStack.shift();
  const tmp = next.tiles[ai]; next.tiles[ai] = next.tiles[bi]; next.tiles[bi] = tmp;
  next.moves += 1;
  next.tick += 1;
  const events = [{ type: "swap", ax, ay, bx, by }];
  checkWin(next, events);
  return { ok: true, code: "ok", error: "", state: withEvents(next, events) };
}

export function undoHarborMove(state) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (state.status !== "running") return { ok: false, code: "invalid-transition", error: "undo: game not running", state };
  if (!state.undoStack.length) return { ok: false, code: "empty-undo", error: "undo: no moves to undo", state };
  const next = cloneState(state);
  const last = next.undoStack.pop();
  if (last.kind === "rotate") {
    next.tiles[indexOf(last.x, last.y, next.size)].rotation = last.prevRotation;
  } else if (last.kind === "swap") {
    next.tiles[indexOf(last.ax, last.ay, next.size)] = last.a;
    next.tiles[indexOf(last.bx, last.by, next.size)] = last.b;
  }
  next.moves = Math.max(0, next.moves - 1);
  next.tick += 1;
  const events = [{ type: "undo" }];
  // undo can't win, but keep state consistent
  return { ok: true, code: "ok", error: "", state: withEvents(next, events) };
}

export function restartHarborGame(state, options = {}) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state };
  if (!isPlainObject(options)) return { ok: false, code: "invalid-options", error: "options: expected plain object", state };
  const allowed = new Set(["seed"]);
  for (const key of Object.keys(options)) { if (!allowed.has(key)) return { ok: false, code: "invalid-options", error: `options.${key}: unknown field`, state }; }
  const seed = options.seed === undefined ? state.seed : options.seed;
  const normalized = normalizeSeed(seed);
  if (normalized === null) return { ok: false, code: "invalid-options", error: "options.seed: expected unsigned 32-bit integer", state };
  const next = createInitialState({ seed: normalized, stage: 1 });
  return { ok: true, code: "ok", error: "", state: withEvents(next, [{ type: "restart" }]) };
}

export function stepHarborGame(state, dtMs) {
  const v = validateHarborState(state);
  if (!v.ok) return { ok: false, code: "invalid-state", error: v.errors[0], state, dtMs: 0, ticks: 0, events: [] };
  if (!Number.isFinite(dtMs)) return { ok: false, code: "invalid-dt", error: "dtMs: expected finite number", state, dtMs: 0, ticks: 0, events: [] };
  if (state.status !== "running") return { ok: false, code: "not-running", error: "step: game not running", state, dtMs: 0, ticks: 0, events: [] };
  const clamped = clamp(dtMs, 0, 250);
  // Puzzle has no physics tick; we just acknowledge time passage deterministically.
  const next = cloneState(state);
  next.tick = Math.min(next.tick + (clamped > 0 ? 1 : 0), 1000000);
  return { ok: true, code: "ok", error: "", state: withEvents(next, []), dtMs: clamped, ticks: clamped > 0 ? 1 : 0, events: [] };
}

export function serializeHarborState(state) {
  const v = validateHarborState(state);
  if (!v.ok) throw new Error(`serializeHarborState: ${v.errors[0]}`);
  return JSON.stringify(state);
}
export function parseHarborState(raw) {
  if (typeof raw !== "string") return { ok: false, error: "parseHarborState: expected JSON string", state: null };
  let parsed; try { parsed = JSON.parse(raw); } catch { return { ok: false, error: "parseHarborState: invalid JSON", state: null }; }
  const v = validateHarborState(parsed);
  if (!v.ok) return { ok: false, error: `parseHarborState: ${v.errors[0]}`, state: null };
  return { ok: true, error: "", state: parsed };
}
