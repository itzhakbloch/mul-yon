import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

import {
  listClassic3dGames,
  validateClassic3dGamesIndex,
  getClassic3dGameById
} from "../public/src/hub/games-classic-3d-index.js";

const root = process.cwd();
const IDS = [
  "neon-brick-breaker-3d",
  "viper-grid-3d",
  "sky-hopper-3d",
  "stack-spire-3d",
  "orbit-blaster-3d",
  "maze-runner-3d",
  "pinball-pop-3d",
  "tile-match-cube-3d",
  "kart-drift-trial-3d",
  "simon-totem-3d",
  "night-run-3d"
];
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("classic 3D games registry: 11 additive entries with required manifest fields", () => {
  const games = listClassic3dGames();
  assert.deepEqual(validateClassic3dGamesIndex(games), []);
  assert.deepEqual(games.map((g) => g.id), IDS);
  for (const id of IDS) {
    const g = getClassic3dGameById(id);
    assert.ok(g, `missing registry entry ${id}`);
    assert.equal(g.genre, "classic-3d");
    assert.equal(g.additive, true);
    assert.equal(g.launchMode, "standalone");
    assert.equal(g.status, "ready");
    const expectedStorageKey = id === "night-run-3d" ? "mul-yon:night-run-3d:best:v1" : `mul-yon:classic-3d:${id}:best:v1`;
    assert.equal(g.storageKey, expectedStorageKey);
    assert.ok(Array.isArray(g.palette) && g.palette.length >= 3);
  }
});

test("classic 3D games: isolated folders contain required files and per-game manifests", () => {
  for (const id of IDS) {
    const dir = path.join(root, "public/games", id);
    for (const file of ["index.html", "style.css", "game.js", "main.js", "manifest.json"]) {
      assert.ok(fs.existsSync(path.join(dir, file)), `${id} missing ${file}`);
    }
    const manifest = JSON.parse(read(`public/games/${id}/manifest.json`));
    assert.equal(manifest.id, id);
    assert.equal(manifest.genre, "classic-3d");
    assert.equal(manifest.version, "1.0.0");
    assert.equal(manifest.additive, true);
    const expectedStorageKey = id === "night-run-3d" ? "mul-yon:night-run-3d:best:v1" : `mul-yon:classic-3d:${id}:best:v1`;
    assert.equal(manifest.storageKey, expectedStorageKey);
    assert.match(manifest.entry, new RegExp(`^\\./games/${id}/index\\.html$`));
  }
});

test("classic 3D games: lifecycle contract, 3D render, input, pause/reset, local high score, dispose", () => {
  for (const id of IDS) {
    const game = read(`public/games/${id}/game.js`);
    const main = read(`public/games/${id}/main.js`);
    for (const token of ["mount(", "resize(", "setPaused(", "reset(", "dispose("]) {
      assert.ok(game.includes(token), `${id} missing ${token}`);
    }
    assert.match(game, /new THREE\.WebGLRenderer/);
    assert.match(game, /renderer\.render\(scene,\s*camera\)/);
    assert.match(game, /renderer\.dispose\(\)/);
    assert.match(game, /forceContextLoss\(\)/);
    assert.match(game, /localStorage\.getItem/);
    assert.match(game, /localStorage\.setItem/);
    assert.match(game, /AudioContext/);
    assert.match(main, /addEventListener\("keydown"|addEventListener\('keydown'/);
    assert.match(main, /game\.reset\(\)/);
    assert.match(main, /togglePause|setPaused/);
    assert.match(main, /setMuted/);
    assert.match(main, /game\.dispose\(\)/);
  }
});

test("classic 3D games: validator passes and play-host wiring is additive", () => {
  for (const id of IDS) {
    const res = spawnSync(process.execPath, ["tools/validate-game.mjs", path.join(root, "public/games", id)], { cwd: root, encoding: "utf8" });
    assert.equal(res.status, 0, `validator failed for ${id}\n${res.stdout}\n${res.stderr}`);
  }
  const host = read("public/games/play-host.js");
  assert.match(host, /games-classic-3d-index\.js/);
  assert.match(host, /getClassic3dGameById/);
  assert.match(host, /listClassic3dGames/);
});

// Real ESM syntax gate for every game script. Plain `node --check <file>.js`
// is NOT sufficient here: the root package.json has no "type", so typeless
// .js files sit in CommonJS scope; Node's detect-module fallback retries an
// ESM-looking file as a module and silently exits 0 when that retry parse
// also fails (`function spawnspace rocks(){}` passed `node --check` in-repo
// but failed once copied outside package scope). Piping the source via stdin
// with --input-type=module forces a true module parse that reports errors.
function checkModuleSyntax(source) {
  const res = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: source.replace(/^\uFEFF/, ""),
    encoding: "utf8"
  });
  return { status: res.status, stderr: res.stderr || "" };
}

function listGameScripts(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listGameScripts(full));
    else if (/\.(js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out.sort();
}

test("games syntax gate: module check rejects the spawnspace-rocks fixture and accepts valid ESM", () => {
  const bad = checkModuleSyntax("function spawnspace rocks(){}\n");
  assert.notEqual(bad.status, 0, "gate must reject `function spawnspace rocks(){}`");
  assert.match(bad.stderr, /SyntaxError/);
  const good = checkModuleSyntax('import x from "node:path";\nexport const ok = 1;\n');
  assert.equal(good.status, 0, `gate must accept valid ESM\n${good.stderr}`);
});

test("games syntax gate: every .js/.mjs under public/games/ parses as an ES module", () => {
  const files = listGameScripts(path.join(root, "public/games"));
  assert.ok(files.length >= 29, `expected at least 29 game scripts, found ${files.length}`);
  const failures = [];
  for (const file of files) {
    const rel = path.relative(root, file);
    const res = checkModuleSyntax(fs.readFileSync(file, "utf8"));
    if (res.status !== 0) failures.push(`${rel}: ${res.stderr.split("\n")[0] || "syntax check failed"}`);
  }
  assert.deepEqual(failures, []);
});
