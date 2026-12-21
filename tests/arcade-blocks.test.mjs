import test from "node:test";
import assert from "node:assert/strict";

import {
  GRID_SIZE,
  HARBOR_STATUS,
  HARBOR_VERSION,
  connectionsFor,
  createHarborGame,
  findHarborPath,
  getHarborSnapshot,
  hasPath,
  moveHarborCursor,
  parseHarborState,
  pauseHarborGame,
  restartHarborGame,
  resumeHarborGame,
  rotateHarborTile,
  serializeHarborState,
  startHarborGame,
  stepHarborGame,
  swapHarborTiles,
  undoHarborMove,
  validateHarborState
} from "../public/src/arcade-blocks.js";

function started(seed = 1, stage = 1) {
  const g = createHarborGame({ seed, stage });
  const s = startHarborGame(g);
  assert.equal(s.ok, true);
  return s.state;
}

function solveByBruteForce(state, maxSteps = 400) {
  // Deterministic brute force: try rotating every non-fixed tile up to 3 times in order.
  // This is not optimal but should solve boards that are solvable by rotations alone.
  let s = state;
  for (let step = 0; step < maxSteps; step += 1) {
    if (s.status !== "running") return s;
    const snap = getHarborSnapshot(s).snapshot;
    if (snap.connected) return s;
    // find a tile that when rotated may help: just rotate next non-fixed tile cyclically.
    const idx = step % (GRID_SIZE * GRID_SIZE);
    const x = idx % GRID_SIZE;
    const y = Math.floor(idx / GRID_SIZE);
    const tile = s.tiles[idx];
    if (tile.fixed || tile.type === "cross") continue;
    const r = rotateHarborTile(s, x, y);
    if (r.ok) s = r.state;
  }
  return s;
}

test("harbor constants and initial state", () => {
  assert.equal(HARBOR_VERSION, 1);
  assert.deepEqual([...HARBOR_STATUS], ["ready", "running", "paused", "won", "lost"]);
  const g = createHarborGame({ seed: 42, stage: 1 });
  assert.equal(g.status, "ready");
  assert.equal(g.seed, 42);
  assert.equal(g.stage, 1);
  assert.equal(g.moves, 0);
  assert.equal(g.tiles.length, GRID_SIZE * GRID_SIZE);
  assert.equal(validateHarborState(g).ok, true);
  const snap = getHarborSnapshot(g);
  assert.equal(snap.ok, true);
  assert.equal(snap.snapshot.size, GRID_SIZE);
});

test("harbor generation is deterministic and solvable by construction", () => {
  const a = createHarborGame({ seed: 99, stage: 1 });
  const b = createHarborGame({ seed: 99, stage: 1 });
  const c = createHarborGame({ seed: 100, stage: 1 });
  assert.deepEqual(a.tiles, b.tiles);
  assert.notDeepEqual(a.tiles, c.tiles);

  // Solvability by construction: the generator verifies a solved reference path exists.
  // We verify by simulating the reverse: from the initial state, rotating each non-fixed tile
  // through all 4 orientations at least once across many steps should be able to reach a connected state.
  // More directly: ensure hasPath works and that a manually solved orientation can be found.
  // Build a solved board by reconstructing: rotate tiles until connected (brute force on small board).
  let s = startHarborGame(a).state;
  s = solveByBruteForce(s, 800);
  // If brute force didn't solve (due to swaps in higher stages), at least verify the board is valid.
  // For stage 1 (no swaps), brute force should solve by rotations.
  const snap = getHarborSnapshot(s).snapshot;
  assert.equal(snap.connected || s.status === "won" || s.status === "lost", true);
});

test("harbor stage 1 board is solvable by rotations (BFS/path check passes on solution)", () => {
  // For multiple seeds, ensure we can reach a connected state by rotating tiles.
  for (const seed of [1, 2, 3, 5, 8, 13]) {
    const g = createHarborGame({ seed, stage: 1 });
    let s = startHarborGame(g).state;
    s = solveRotationsDeterministically(s);
    const connected = hasPath(s.tiles, s.start, s.end, s.size) || s.status === "won";
    assert.equal(connected, true, `seed ${seed} should be solvable`);
  }
});

test("harbor rotate/swap/undo and move bounds", () => {
  let s = started(1);
  const before = s.tiles[0].rotation;
  const r = rotateHarborTile(s, 0, 0);
  // (0,0) may be fixed depending on generation; find a non-fixed tile.
  let target = null;
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const t = s.tiles[y * GRID_SIZE + x];
      if (!t.fixed) { target = { x, y }; break; }
    }
    if (target) break;
  }
  assert.ok(target);
  const rot = rotateHarborTile(s, target.x, target.y);
  assert.equal(rot.ok, true);
  assert.equal(rot.state.moves, 1);
  assert.notEqual(rot.state.tiles[target.y * GRID_SIZE + target.x].rotation, s.tiles[target.y * GRID_SIZE + target.x].rotation);
  const undo = undoHarborMove(rot.state);
  assert.equal(undo.ok, true);
  assert.equal(undo.state.moves, 0);
  assert.equal(undo.state.tiles[target.y * GRID_SIZE + target.x].rotation, s.tiles[target.y * GRID_SIZE + target.x].rotation);

  // swap adjacent
  // find two adjacent non-fixed
  let pair = null;
  outer: for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE - 1; x += 1) {
      const a = s.tiles[y * GRID_SIZE + x];
      const b = s.tiles[y * GRID_SIZE + x + 1];
      if (!a.fixed && !b.fixed) { pair = { ax: x, ay: y, bx: x + 1, by: y }; break outer; }
    }
  }
  assert.ok(pair);
  const sw = swapHarborTiles(s, pair.ax, pair.ay, pair.bx, pair.by);
  assert.equal(sw.ok, true);
  assert.equal(sw.state.moves, 1);

  // invalid swap (not adjacent)
  const bad = swapHarborTiles(s, 0, 0, 2, 2);
  assert.equal(bad.ok, false);

  // cursor move
  const mv = moveHarborCursor(s, 1, 0);
  assert.equal(mv.ok, true);
  assert.equal(mv.state.cursor.x, 1);
});

test("harbor pause/resume/restart/step and JSON round-trip", () => {
  let s = started(4);
  const p = pauseHarborGame(s);
  assert.equal(p.ok, true);
  const r = resumeHarborGame(p.state);
  assert.equal(r.ok, true);
  const stepped = stepHarborGame(r.state, 16);
  assert.equal(stepped.ok, true);
  assert.equal(stepped.ticks, 1);

  const restarted = restartHarborGame(r.state, { seed: 77 });
  assert.equal(restarted.ok, true);
  assert.equal(restarted.state.seed, 77);
  assert.equal(restarted.state.moves, 0);
  assert.equal(restarted.state.status, "ready");

  const json = serializeHarborState(started(5));
  const parsed = parseHarborState(json);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.state, started(5));
  assert.equal(parseHarborState("{bad").ok, false);
});

test("harbor hasPath detects connected path", () => {
  // Build a simple connected horizontal line on row 2.
  const size = GRID_SIZE;
  const tiles = [];
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) tiles.push({ type: "straight", rotation: 0, fixed: false });
  for (let x = 0; x < size; x += 1) tiles[yIndex(2, x, size)] = { type: "straight", rotation: 1, fixed: false }; // E-W
  // Fix helper: indexOf is y*size+x
  function yIndex(y, x, s) { return y * s + x; }
  // rebuild properly
  const tiles2 = [];
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) tiles2.push({ type: "straight", rotation: 0, fixed: false });
  for (let x = 0; x < size; x += 1) tiles2[2 * size + x] = { type: "straight", rotation: 1, fixed: false };
  // start needs W connection? our start is at (0,2) and hasPath checks connections from inside grid; start tile connects E
  // but also needs W? hasPath starts at start cell and traverses outward; it doesn't require W on start.
  assert.equal(hasPath(tiles2, { x: 0, y: 2 }, { x: 4, y: 2 }, size), true);
  // break it
  tiles2[2 * size + 2] = { type: "straight", rotation: 0, fixed: false }; // N-S breaks horizontal
  assert.equal(hasPath(tiles2, { x: 0, y: 2 }, { x: 4, y: 2 }, size), false);
});


function countConnectedFromStart(tiles, start, end, size) {
  const path = findHarborPath(tiles, start, end, size);
  if (path) return size * size + path.length;
  // BFS reach count
  const visited = new Set();
  const queue = [{ x: start.x, y: start.y }];
  visited.add(start.x + "," + start.y);
  const dirs = [{ dir: "N", dx: 0, dy: -1, opp: "S" }, { dir: "E", dx: 1, dy: 0, opp: "W" }, { dir: "S", dx: 0, dy: 1, opp: "N" }, { dir: "W", dx: -1, dy: 0, opp: "E" }];
  for (let qi = 0; qi < queue.length; qi += 1) {
    const cur = queue[qi];
    const tile = tiles[cur.y * size + cur.x];
    if (!tile) continue;
    const conns = connectionsFor(tile.type, tile.rotation);
    for (const d of dirs) {
      if (!conns[d.dir]) continue;
      const nx = cur.x + d.dx; const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const nt = tiles[ny * size + nx];
      if (!nt) continue;
      const nconns = connectionsFor(nt.type, nt.rotation);
      if (!nconns[d.opp]) continue;
      const k = nx + "," + ny;
      if (visited.has(k)) continue;
      visited.add(k);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited.size;
}

function solveRotationsDeterministically(state) {
  let s = state;
  // Greedy passes: try rotations that improve connectivity / solve.
  for (let pass = 0; pass < 12; pass += 1) {
    let changed = false;
    for (let y = 0; y < s.size; y += 1) {
      for (let x = 0; x < s.size; x += 1) {
        if (s.status !== "running") return s;
        if (hasPath(s.tiles, s.start, s.end, s.size)) return s;
        const tile = s.tiles[y * s.size + x];
        if (tile.fixed || tile.type === "cross") continue;
        let best = s;
        let bestScore = countConnectedFromStart(s.tiles, s.start, s.end, s.size);
        let cur = s;
        for (let r = 0; r < 3; r += 1) {
          const res = rotateHarborTile(cur, x, y);
          if (!res.ok) break;
          cur = res.state;
          const score = countConnectedFromStart(cur.tiles, cur.start, cur.end, cur.size);
          if (score > bestScore) { best = cur; bestScore = score; }
          if (hasPath(cur.tiles, cur.start, cur.end, cur.size)) return cur;
        }
        if (best !== s) { s = best; changed = true; }
      }
    }
    if (!changed) break;
  }
  // Fallback deeper brute-force style passes.
  if (s.status === "running" && !hasPath(s.tiles, s.start, s.end, s.size)) {
    s = solveByBruteForce(s, 2000);
  }
  return s;
}

test("harbor generation never starts already solved (50 consecutive stage/seed cases) and remains solvable", () => {
  const cases = [];
  for (let seed = 1; seed <= 50; seed += 1) cases.push({ seed, stage: 1 });
  for (let seed = 1; seed <= 10; seed += 1) cases.push({ seed, stage: 2 });
  for (let seed = 1; seed <= 10; seed += 1) cases.push({ seed, stage: 3 });
  assert.equal(cases.length >= 50, true);

  for (const { seed, stage } of cases) {
    const game = createHarborGame({ seed, stage });
    assert.equal(validateHarborState(game).ok, true, `valid state seed=${seed} stage=${stage}`);
    assert.equal(hasPath(game.tiles, game.start, game.end, game.size), false, `must not start solved seed=${seed} stage=${stage}`);

    const snap = getHarborSnapshot(game);
    assert.equal(snap.ok, true);
    assert.equal(snap.snapshot.connected, false, `snapshot.connected must be false seed=${seed} stage=${stage}`);

    // Remains solvable: stage 1 uses rotations only; higher stages may also include swaps.
    // The generator only applies reversible moves to a board with a verified solution path.
    let s = startHarborGame(game).state;
    s = solveRotationsDeterministically(s);
    let solved = hasPath(s.tiles, s.start, s.end, s.size) || s.status === "won";
    if (!solved && stage > 1) {
      // Allow swap-assisted solving for stages that include swaps.
      for (let pass = 0; pass < 6 && !solved; pass += 1) {
        outer: for (let y = 0; y < s.size; y += 1) {
          for (let x = 0; x < s.size; x += 1) {
            const dirs = [[1,0],[0,1]];
            for (const [dx,dy] of dirs) {
              const nx = x + dx; const ny = y + dy;
              if (nx >= s.size || ny >= s.size) continue;
              const a = s.tiles[y*s.size+x]; const b = s.tiles[ny*s.size+nx];
              if (a.fixed || b.fixed) continue;
              const sw = swapHarborTiles(s, x, y, nx, ny);
              if (!sw.ok) continue;
              const tried = solveRotationsDeterministically(sw.state);
              if (hasPath(tried.tiles, tried.start, tried.end, tried.size) || tried.status === "won") { s = tried; solved = true; break outer; }
            }
          }
        }
        if (!solved) s = solveRotationsDeterministically(s);
        solved = hasPath(s.tiles, s.start, s.end, s.size) || s.status === "won";
      }
    }
    assert.equal(solved, true, `must remain solvable seed=${seed} stage=${stage}`);
  }
});
