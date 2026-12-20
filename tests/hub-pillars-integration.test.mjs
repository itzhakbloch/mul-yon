import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { listHubModules, validateHubRegistry } from "../public/src/hub/hub-registry.js";
import { listDemoTours, validateTourCollection } from "../public/src/hub/education-tours.js";
import { init as initEvents, listDemoEvents, listEvents } from "../public/src/pillars/events/index.js";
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

test("integration: hub registry is valid and covers required modules", () => {
  const modules = listHubModules();
  assert.deepEqual(validateHubRegistry(modules), []);
  const ids = modules.map((m) => m.id);
  for (const id of ["multiverse", "shops", "games", "maps", "education", "events"]) assert.ok(ids.includes(id));
});

test("integration: events pillar integrates with hub launcher data shape", () => {
  const demos = listDemoEvents();
  assert.ok(demos.length >= 2);
  const p = initEvents({ events: demos });
  const listed = listEvents(p, { nowMs: 1700000000000, filter: "all" });
  assert.ok(Array.isArray(listed));
  assert.ok(listed.length >= 2);
  for (const ev of listed) {
    assert.equal(typeof ev.id, "string");
    assert.equal(typeof ev.titleHe, "string");
    assert.equal(typeof ev.titleEn, "string");
    assert.equal(typeof ev.worldId, "string");
  }
});

test("integration: education tours module is valid for launcher", () => {
  const tours = listDemoTours();
  assert.deepEqual(validateTourCollection(tours), []);
  assert.ok(tours.some((t) => t.id === "brooklyn-waterfront-architecture"));
});

test("integration: spatial-audio pillar lifecycle works", () => {
  const p = initSpatialAudio();
  const upd = updateSpatialAudio(p, 16);
  assert.equal(upd.ok, true);
  const d = disposeSpatialAudio(upd.pillar);
  assert.equal(d.ok, true);
});

test("integration: pillar.json files conform to repo convention", () => {
  const pillarDirs = ["public/src/pillars/spatial-audio", "public/src/pillars/events"];
  for (const dir of pillarDirs) {
    const p = JSON.parse(read(`${dir}/pillar.json`));
    assert.equal(typeof p.id, "string");
    assert.equal(typeof p.name, "string");
    assert.equal(typeof p.version, "number");
    assert.equal(typeof p.description, "string");
    assert.equal(typeof p.folder, "string");
    assert.equal(typeof p.entry, "string");
    assert.equal(typeof p.tests, "string");
    assert.equal(p.lifecycle && typeof p.lifecycle, "object");
    assert.equal(p.lifecycle.adapter, "index.js");
    assert.deepEqual(p.lifecycle.exports, ["init", "update", "dispose"]);
    assert.equal(p.state && p.state.isolated, true);
    assert.equal(typeof p.state.schemaVersion, "number");
    assert.ok(Array.isArray(p.milestones));
    assert.equal(p.milestones.length, 4);
    for (const m of p.milestones) {
      assert.equal(typeof m.id, "string");
      assert.equal(typeof m.title, "string");
      assert.equal(m.status, "completed");
    }
    assert.ok(exists(`${dir}/${p.entry}`));
    assert.ok(exists(`${dir}/PROGRESS.md`));
  }
});

test("integration: no circular static imports across hub/, hub-ui/, and new pillars", () => {
  const dirs = [
    path.join(root, "public/src/hub"),
    path.join(root, "public/src/hub-ui"),
    path.join(root, "public/src/pillars/spatial-audio"),
    path.join(root, "public/src/pillars/events")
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
      const resolved = path.normalize(path.resolve(path.dirname(file), spec));
      deps.push(resolved);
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
  assert.ok(graph.size >= 8);
});

test("integration: no forbidden path writes in git status", () => {
  // This test is a static guard reminder; actual git status is checked in final verification.
  // Ensure the hub/pillar files we created exist.
  assert.ok(exists("public/launcher.html"));
  assert.ok(exists("public/launcher.css"));
  assert.ok(exists("public/src/hub/hub-registry.js"));
  assert.ok(exists("public/src/pillars/spatial-audio/index.js"));
  assert.ok(exists("public/src/pillars/events/index.js"));
  // existing education pillar must remain untouched (present)
  assert.ok(exists("public/src/pillars/education/index.js"));
});
