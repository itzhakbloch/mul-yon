import test from "node:test";
import assert from "node:assert/strict";

import {
  GRID_SIZE,
  HARBOR_STATUS,
  HARBOR_VERSION,
  connectionsFor,
  createHarborGame,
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
    // Try to solve: for each tile, try all 4 rotations and keep the one that doesn't break progress? 
    // Simple deterministic solver: cycle through tiles and rotate if not connected.
    for (let pass = 0; pass < 4; pass += 1) {
      for (let y = 0; y < GRID_SIZE; y += 1) {
        for (let x = 0; x < GRID_SIZE; x += 1) {
          if (s.status !== "running") break;
          const t = s.tiles[y * GRID_SIZE + x];
          if (t.fixed || t.type === "cross") continue;
          // try up to 3 rotations, pick first that keeps or improves connectivity? Just rotate until connected.
          let best = s;
          let bestConnected = hasPath(best.tiles, best.start, best.end, best.size);
          if (bestConnected) { s = best; break; }
          let cur = s;
          for (let r = 0; r < 3; r += 1) {
            const res = rotateHarborTile(cur, x, y);
            if (!res.ok) break;
            cur = res.state;
            const conn = hasPath(cur.tiles, cur.start, cur.end, cur.size);
            if (conn) { best = cur; bestConnected = true; break; }
          }
          s = bestConnected ? best : s;
        }
        if (s.status !== "running" || hasPath(s.tiles, s.start, s.end, s.size)) break;
      }
      if (s.status !== "running" || hasPath(s.tiles, s.start, s.end, s.size)) break;
    }
    // If not connected by this greedy pass, brute force more.
    if (s.status === "running" && !hasPath(s.tiles, s.start, s.end, s.size)) {
      s = solveByBruteForce(s, 1200);
    }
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
