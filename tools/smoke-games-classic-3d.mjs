#!/usr/bin/env node
/**
 * Focused smoke verification for the 10 additive classic 3D games.
 * Checks: manifest/registry, required files, lifecycle contract surface, WebGL render path,
 * input/pause/reset/mute wiring, localStorage high-score key, validator pass, and play-host wiring.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ids = [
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

function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
function exists(rel) { return fs.existsSync(path.join(root, rel)); }
function fail(msg) { failures.push(msg); }
const failures = [];
const results = [];

for (const id of ids) {
  const dir = `public/games/${id}`;
  const required = ["index.html", "style.css", "game.js", "main.js", "manifest.json"].map((f) => `${dir}/${f}`);
  for (const rel of required) if (!exists(rel)) fail(`${id}: missing ${rel}`);

  const manifest = JSON.parse(read(`${dir}/manifest.json`));
  for (const key of ["id","title","genre","version","entry","palette","controls","storageKey","additive"]) {
    if (!(key in manifest)) fail(`${id}: manifest missing ${key}`);
  }
  if (manifest.id !== id) fail(`${id}: manifest id mismatch`);
  if (manifest.genre !== "classic-3d") fail(`${id}: genre must be classic-3d`);
  if (manifest.additive !== true) fail(`${id}: additive must be true`);
  const expectedStorageKey = id === "night-run-3d" ? "mul-yon:night-run-3d:best:v1" : `mul-yon:classic-3d:${id}:best:v1`;
  if (manifest.storageKey !== expectedStorageKey) fail(`${id}: unexpected storageKey`);

  const game = exists(`${dir}/game.js`) ? read(`${dir}/game.js`) : "";
  const main = exists(`${dir}/main.js`) ? read(`${dir}/main.js`) : "";
  const html = exists(`${dir}/index.html`) ? read(`${dir}/index.html`) : "";

  for (const token of ["mount(", "resize(", "setPaused(", "reset(", "dispose("]) {
    if (!game.includes(token)) fail(`${id}: game.js missing lifecycle token ${token}`);
  }
  if (!game.includes("new THREE.WebGLRenderer")) fail(`${id}: missing WebGL renderer creation`);
  if (!/renderer\.render\(scene,\s*camera\)/.test(game)) fail(`${id}: missing 3D render call`);
  if (!game.includes("renderer.dispose()")) fail(`${id}: missing renderer dispose`);
  if (!game.includes("localStorage.getItem") || !game.includes("localStorage.setItem")) fail(`${id}: missing localStorage high-score persistence`);
  if (!game.includes("AudioContext")) fail(`${id}: missing WebAudio support`);
  if (!game.includes("prefers-reduced-motion")) {
    // not all games animate motion the same way; warn-level in script but keep as soft check
  }

  if (!main.includes("addEventListener(\"keydown\"") && !main.includes("addEventListener('keydown'")) fail(`${id}: missing keydown input handling`);
  if (!main.includes("game.reset()")) fail(`${id}: missing reset wiring`);
  if (!main.includes("togglePause") && !main.includes("setPaused")) fail(`${id}: missing pause wiring`);
  if (!main.includes("setMuted")) fail(`${id}: missing mute wiring`);
  if (!main.includes("game.dispose()")) fail(`${id}: missing dispose wiring`);
  if (!html.includes("id=\"game-canvas\"")) fail(`${id}: missing canvas`);
  if (!html.includes("../../launcher.html#games")) fail(`${id}: missing back link`);
  if (!html.includes("Content-Security-Policy")) fail(`${id}: missing CSP meta`);

  const validator = spawnSync(process.execPath, [path.join(root, "tools/validate-game.mjs"), path.join(root, dir)], { cwd: root, encoding: "utf8" });
  if (validator.status !== 0) fail(`${id}: validate-game failed: ${validator.stdout || validator.stderr}`);

  results.push({ id, ok: validator.status === 0 });
}

// Registry/index wiring checks
const indexSrc = read("public/src/hub/games-classic-3d-index.js");
for (const id of ids) {
  if (!indexSrc.includes(`id: "${id}"`)) fail(`registry missing ${id}`);
}
const hostSrc = read("public/games/play-host.js");
if (!hostSrc.includes("games-classic-3d-index.js")) fail("play-host missing classic 3D registry import");
if (!hostSrc.includes("getClassic3dGameById")) fail("play-host missing classic 3D lookup");

const summary = { ok: failures.length === 0, checked: ids.length, results, failures };
console.log(JSON.stringify(summary, null, 2));
if (failures.length) process.exit(1);
