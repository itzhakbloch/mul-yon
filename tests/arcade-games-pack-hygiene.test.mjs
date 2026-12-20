import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { createRallySession } from "../public/src/arcade-rally-session.js";
import { createBastionSession } from "../public/src/arcade-bastion-session.js";
import { createHarborSession } from "../public/src/arcade-blocks-session.js";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const NEW_GAME_FILES = [
  "public/src/arcade-rally.js",
  "public/src/arcade-rally-session.js",
  "public/games/court-rally.html",
  "public/games/court-rally.css",
  "public/games/court-rally-main.js",
  "public/src/arcade-bastion.js",
  "public/src/arcade-bastion-session.js",
  "public/games/signal-bastion.html",
  "public/games/signal-bastion.css",
  "public/games/signal-bastion-main.js",
  "public/src/arcade-blocks.js",
  "public/src/arcade-blocks-session.js",
  "public/games/harbor-tiles.html",
  "public/games/harbor-tiles.css",
  "public/games/harbor-tiles-main.js",
  "public/games/play.html",
  "public/games/play.css",
  "public/games/play-host.js",
  "tools/validate-game.mjs"
];

const PURE_LOGIC_FILES = [
  "public/src/arcade-rally.js",
  "public/src/arcade-rally-session.js",
  "public/src/arcade-bastion.js",
  "public/src/arcade-bastion-session.js",
  "public/src/arcade-blocks.js",
  "public/src/arcade-blocks-session.js"
];

function stripAllowedNamespaces(text) {
  return text
    .replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, "")
    .replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "SVG_NS");
}

test("hygiene: validator passes on all 3 new standalone games", () => {
  for (const name of ["court-rally.html", "signal-bastion.html", "harbor-tiles.html"]) {
    const target = path.join(root, "public", "games", name);
    const res = spawnSync(process.execPath, ["tools/validate-game.mjs", target], {
      cwd: root,
      encoding: "utf8"
    });
    assert.equal(res.status, 0, `validator failed for ${name}\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, true, `validator reported errors for ${name}: ${JSON.stringify(parsed.errors)}`);
  }
});

test("hygiene: no Hebrew, no external URLs, no innerHTML, no WebGL, no trademarked names in new files", () => {
  const forbiddenNames = [
    "pac-man", "pacman", "tetris", "pong", "galaga", "space invaders",
    "breakout", "candy crush", "asteroids", "donkey kong", "frogger"
  ];
  for (const rel of NEW_GAME_FILES) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing expected file: ${rel}`);
    const content = read(rel);
    assert.doesNotMatch(content, /[\u0590-\u05FF]/, `Hebrew found in ${rel}`);
    assert.doesNotMatch(content, /\bWebGL(?:2)?RenderingContext\b|\bgetContext\(\s*["']webgl/i, `WebGL found in ${rel}`);

    // The validator tool legitimately contains detection-pattern strings (URL regex, innerHTML, trademark names).
    if (rel === "tools/validate-game.mjs") continue;

    assert.doesNotMatch(stripAllowedNamespaces(content), /https?:\/\//i, `external URL found in ${rel}`);
    assert.doesNotMatch(content, /\binnerHTML\b/, `innerHTML found in ${rel}`);
    const lower = content.toLowerCase();
    for (const name of forbiddenNames) {
      assert.equal(lower.includes(name), false, `Trademarked name "${name}" found in ${rel}`);
    }
  }
});

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

test("hygiene: no Math.random / Date.now / performance.now in pure arcade logic modules", () => {
  for (const rel of PURE_LOGIC_FILES) {
    const content = stripComments(read(rel));
    assert.doesNotMatch(content, /\bMath\.random\s*\(/, `Math.random found in ${rel}`);
    assert.doesNotMatch(content, /\bDate\.now\s*\(/, `Date.now found in ${rel}`);
    assert.doesNotMatch(content, /\bperformance\.now\s*\(/, `performance.now found in ${rel}`);
  }
});

test("stress: Court Rally deterministic under dt spikes and long run (no NaN, no tunneling)", () => {
  function run(seed) {
    const s = createRallySession({ seed });
    s.start(); s.launch();
    for (let i = 0; i < 600; i += 1) {
      const dt = i % 37 === 0 ? 5000 : (i % 5 === 0 ? 33 : 16);
      const dir = (i % 3 === 0) ? -1 : (i % 3 === 1 ? 1 : 0);
      s.setDirection(dir);
      const r = s.step(dt);
      if (r.state.mode === "gameover" || r.state.mode === "won") break;
      // relaunch if attached after miss
      const snap = r.state.snapshot;
      if (snap && snap.puck && snap.puck.attached && r.state.mode === "playing") s.launch();
    }
    return s.getState();
  }
  const a = run(1);
  const b = run(1);
  assert.deepEqual(a, b);
  const snap = a.snapshot;
  assert.ok(snap);
  assert.equal(Number.isFinite(snap.puck.x), true);
  assert.equal(Number.isFinite(snap.puck.y), true);
  assert.equal(Number.isFinite(snap.puck.vx), true);
  assert.equal(Number.isFinite(snap.puck.vy), true);
  assert.ok(snap.puck.x >= -1 && snap.puck.x <= snap.arena.w + 1);
  assert.ok(snap.puck.y >= -100 && snap.puck.y <= snap.arena.h + 200); // may be below on miss frame
  assert.ok(snap.score >= 0 && snap.score <= 999999);
}

);

test("stress: Signal Bastion deterministic under dt spikes and long run (no NaN, no crash)", () => {
  function run(seed) {
    const s = createBastionSession({ seed });
    s.start();
    for (let i = 0; i < 800; i += 1) {
      const dt = i % 41 === 0 ? 5000 : (i % 4 === 0 ? 40 : 16);
      const dir = (i % 30 < 15) ? 1 : -1;
      s.setDirection(dir);
      if (i % 7 === 0) s.fire();
      if (i % 120 === 0) s.pulse();
      const r = s.step(dt);
      if (r.state.mode === "gameover" || r.state.mode === "won") break;
    }
    return s.getState();
  }
  const a = run(2);
  const b = run(2);
  assert.deepEqual(a, b);
  const snap = a.snapshot;
  assert.ok(snap);
  assert.equal(Number.isFinite(snap.turret.x), true);
  for (const shard of snap.shards) {
    assert.equal(Number.isFinite(shard.x), true);
    assert.equal(Number.isFinite(shard.y), true);
  }
  assert.ok(snap.score >= 0 && snap.score <= 999999);
});

test("stress: Harbor Tiles deterministic under dt spikes and many moves (no NaN, no crash)", () => {
  function run(seed) {
    const s = createHarborSession({ seed, stage: 1 });
    s.start();
    const snap0 = s.getState().snapshot;
    // Deterministic sequence of rotates/swaps/undos
    for (let i = 0; i < 300; i += 1) {
      const dt = i % 29 === 0 ? 5000 : 16;
      const x = i % snap0.size;
      const y = Math.floor(i / snap0.size) % snap0.size;
      if (i % 17 === 0) s.undo();
      else if (i % 9 === 0 && x + 1 < snap0.size) s.swap(x, y, x + 1, y);
      else s.rotate(x, y);
      const r = s.step(dt);
      if (r.state.mode === "gameover" || r.state.mode === "won") break;
    }
    return s.getState();
  }
  const a = run(3);
  const b = run(3);
  assert.deepEqual(a, b);
  const snap = a.snapshot;
  assert.ok(snap);
  assert.equal(Number.isFinite(snap.score), true);
  assert.ok(snap.score >= 0 && snap.score <= 999999);
  assert.ok(snap.moves >= 0);
});
