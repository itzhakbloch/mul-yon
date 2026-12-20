import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { listHubModules, validateHubRegistry } from "../public/src/hub/hub-registry.js";
import { listGames, validateGamesIndex } from "../public/src/hub/games-index.js";
import { init as initSpatialAudio, update as updateSpatialAudio, dispose as disposeSpatialAudio } from "../public/src/pillars/spatial-audio/index.js";

const root = process.cwd();

function read(rel) { return fs.readFileSync(path.join(root, rel), "utf8"); }
function exists(rel) { return fs.existsSync(path.join(root, rel)); }
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

test("integration: hub registry covers exact 6 modules and rejected modules are removed", () => {
  const modules = listHubModules();
  assert.deepEqual(validateHubRegistry(modules), []);
  assert.deepEqual(
    modules.map((m) => m.id),
    ["multiverse", "shops", "games", "maps", "learning-zone", "media"]
  );
  assert.equal(exists("public/src/pillars/events"), false);
  assert.equal(exists("tests/pillar-events.test.mjs"), false);
  assert.equal(exists("public/src/hub/education-tours.js"), false);
  assert.equal(exists("tests/hub-education.test.mjs"), false);
  // Pre-existing merged pillars remain intact.
  assert.ok(exists("public/src/pillars/spatial-audio/index.js"));
  assert.ok(exists("public/src/pillars/education/index.js"));
});

test("integration: games index target exists on disk and points to standalone page", () => {
  const games = listGames();
  assert.deepEqual(validateGamesIndex(games), []);
  for (const game of games) {
    const rel = game.entryTarget.replace(/^\.\//, "public/");
    assert.ok(exists(rel), `missing standalone game target: ${rel}`);
  }
});

test("integration: spatial-audio pillar lifecycle and pillar.json remain valid", () => {
  const p = initSpatialAudio();
  const upd = updateSpatialAudio(p, 16);
  assert.equal(upd.ok, true);
  const d = disposeSpatialAudio(upd.pillar);
  assert.equal(d.ok, true);

  const meta = JSON.parse(read("public/src/pillars/spatial-audio/pillar.json"));
  assert.equal(meta.id, "spatial-audio");
  assert.equal(meta.lifecycle.adapter, "index.js");
  assert.deepEqual(meta.lifecycle.exports, ["init", "update", "dispose"]);
  assert.equal(meta.state.isolated, true);
});

test("integration: no circular static imports across hub/, hub-ui/, and spatial-audio", () => {
  const dirs = [
    path.join(root, "public/src/hub"),
    path.join(root, "public/src/hub-ui"),
    path.join(root, "public/src/pillars/spatial-audio")
  ];
  const files = dirs.flatMap((d) => walk(d).filter((f) => f.endsWith(".js")));
  const graph = new Map();
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const deps = [];
    const re = /from\s+["']([^"']+)["']/g;
    let m;
    while ((m = re.exec(src))) {
      const spec = m[1];
      if (!spec.startsWith(".")) continue;
      deps.push(path.normalize(path.resolve(path.dirname(file), spec)));
    }
    graph.set(path.normalize(file), deps);
  }
  const visiting = new Set();
  const visited = new Set();
  const stack = [];
  function dfs(node) {
    if (visited.has(node)) return;
    if (visiting.has(node)) {
      const cycleStart = stack.indexOf(node);
      const cycle = [...stack.slice(cycleStart), node].map((p) => path.relative(root, p));
      throw new Error(`circular import: ${cycle.join(" -> ")}`);
    }
    visiting.add(node);
    stack.push(node);
    for (const dep of graph.get(node) || []) {
      if (graph.has(dep)) dfs(dep);
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  }
  for (const node of graph.keys()) dfs(node);
  assert.ok(graph.size >= 10);
});
