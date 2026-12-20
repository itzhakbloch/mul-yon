import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { buildRepoMap, checkRepoMap, writeRepoMap } from "../tools/build-repo-map.mjs";

const ROOT = process.cwd();
const VENDOR_HEADING = "## Vendored Third-Party Libraries";

function makeTempFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-repomap-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, "utf8");
}

function extractMappedPaths(map) {
  const paths = new Set();
  for (const line of map.split("\n")) {
    const match = line.match(/^- `([^`]+)`/);
    if (match) paths.add(match[1]);
  }
  return paths;
}

function countFilesOnDisk(absDir) {
  let count = 0;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (entry.name === ".gitkeep") continue;
    if (entry.isDirectory()) count += countFilesOnDisk(path.join(absDir, entry.name));
    else if (entry.isFile()) count += 1;
  }
  return count;
}

test("build-repo-map uses only node:* built-in imports", () => {
  const src = fs.readFileSync(path.join(ROOT, "tools/build-repo-map.mjs"), "utf8");
  for (const match of src.matchAll(/from\s+["']([^"']+)["']/g)) {
    assert.equal(match[1].startsWith("node:"), true, `unexpected import: ${match[1]}`);
  }
});

test("build-repo-map output is deterministic, LF-only, and free of timestamps", () => {
  const first = buildRepoMap(ROOT);
  const second = buildRepoMap(ROOT);
  assert.equal(first, second, "repeated runs must be byte-identical");
  assert.equal(first.includes("\r"), false, "output must use LF line endings only");
  assert.doesNotMatch(first, /\b20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}/, "output must not embed ISO timestamps");
});

test("committed docs/REPO_MAP.md stays structurally current while its regeneration is deferred", () => {
  // This branch intentionally does not regenerate docs/REPO_MAP.md: the map is
  // regenerated once after the Stage 2 branches merge. The --check gate itself
  // is still proven by the temp-fixture tests (fresh passes, stale fails); here
  // we only require that the committed map never lists removed or renamed paths.
  const committed = fs.readFileSync(path.join(ROOT, "docs/REPO_MAP.md"), "utf8").replace(/\r\n/g, "\n");
  const generatedPaths = extractMappedPaths(buildRepoMap(ROOT));
  const stalePaths = [...extractMappedPaths(committed)].filter((rel) => !generatedPaths.has(rel));
  assert.deepEqual(stalePaths, [], "docs/REPO_MAP.md must not list paths that no longer exist");
  assert.ok(committed.includes("## Source & Tools"));
  assert.ok(committed.includes("## Tests (`tests/`)"));
});

test("build-repo-map --check fails on stale fixture and passes once regenerated", (t) => {
  const dir = makeTempFixture(t);
  writeFile(path.join(dir, "server.js"), "// Tiny server\nexport function start() {}\n");
  writeFile(path.join(dir, "public/src/helper.js"), "export const VALUE = 1;\n");
  writeFile(path.join(dir, "public/index.html"), "<!doctype html><html></html>\n");
  writeFile(path.join(dir, "tests/helper.test.mjs"), "import { VALUE } from '../public/src/helper.js';\n");

  const missing = checkRepoMap(dir);
  assert.equal(missing.ok, false);
  assert.match(missing.reason, /missing/);

  writeRepoMap(dir);
  assert.equal(checkRepoMap(dir).ok, true);

  const freshCli = spawnSync(process.execPath, [path.join(ROOT, "tools/build-repo-map.mjs"), "--check"], {
    cwd: dir,
    encoding: "utf8"
  });
  assert.equal(freshCli.status, 0, freshCli.stderr || freshCli.stdout);

  // Modify a file so the map becomes stale.
  writeFile(path.join(dir, "public/src/helper.js"), "export const VALUE = 1;\nexport const EXTRA = 2;\n");
  const stale = checkRepoMap(dir);
  assert.equal(stale.ok, false);
  assert.match(stale.reason, /stale/);

  const cli = spawnSync(process.execPath, [path.join(ROOT, "tools/build-repo-map.mjs"), "--check"], {
    cwd: dir,
    encoding: "utf8"
  });
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /stale/);
});

test("docs/REPO_MAP.md covers key source, expansion, game, and pillar directories", () => {
  const map = fs.readFileSync(path.join(ROOT, "docs/REPO_MAP.md"), "utf8");
  for (const needle of [
    "public/src/camera/",
    "public/src/vehicles/",
    "public/src/biomes/",
    "public/src/expansion-meshes/",
    "public/src/expansion-systems/",
    "public/games/",
    "public/src/pillars/education/",
    "public/src/pillars/home-editor/",
    "public/src/pillars/moderation/",
    "public/src/pillars/spatial-audio/",
    "server.js",
    "server-content-types.js",
    "tools/validate-game.mjs",
    "tools/build-repo-map.mjs"
  ]) {
    assert.ok(map.includes(needle), `expected docs/REPO_MAP.md to include ${needle}`);
  }
  assert.equal(map.includes("public/src/pillars/events/"), false, "events pillar must remain absent");
});

test("build-repo-map strips UTF-8 BOM before extracting imports and groups archive docs", (t) => {
  const dir = makeTempFixture(t);
  writeFile(path.join(dir, "public/src/lib.js"), "\uFEFFexport const ANSWER = 42;\n");
  writeFile(
    path.join(dir, "public/src/entry.js"),
    "\uFEFFimport {\n  ANSWER\n} from \"./lib.js\";\nexport function run() { return ANSWER; }\n"
  );
  writeFile(path.join(dir, "docs/GUIDE.md"), "# Guide\n");
  writeFile(path.join(dir, "docs/HISTORY.md"), "# History\n");
  writeFile(path.join(dir, "docs/archive/OLD.md"), "# Old\n");
  writeFile(path.join(dir, "public/src/pillars/QUEUE.md"), "# Pillar Queue\n");

  const map = buildRepoMap(dir);
  assert.match(map, /- `public\/src\/entry\.js`[\s\S]*?imports: \.\/lib\.js/);
  assert.match(map, /- `public\/src\/pillars\/QUEUE\.md`/);

  const archiveIdx = map.indexOf("### Archive (skip at session start)");
  assert.ok(archiveIdx > 0, "expected Archive subsection in Documentation Index");
  assert.ok(map.indexOf("docs/GUIDE.md") < archiveIdx, "active docs must appear before Archive subsection");
  assert.ok(map.indexOf("docs/HISTORY.md") > archiveIdx, "docs/HISTORY.md must be under Archive subsection");
  assert.ok(map.indexOf("docs/archive/OLD.md") > archiveIdx, "docs/archive/ docs must be under Archive subsection");
});

test("build-repo-map summarizes public/vendor/ compactly without parsing library internals", () => {
  const map = buildRepoMap(ROOT);
  const vendorStart = map.indexOf(VENDOR_HEADING);
  assert.ok(vendorStart > 0, "expected a Vendored Third-Party Libraries section");
  const vendorEnd = map.indexOf("\n## ", vendorStart + VENDOR_HEADING.length);
  const section = vendorEnd === -1 ? map.slice(vendorStart) : map.slice(vendorStart, vendorEnd);

  assert.ok(section.length < 1200, `vendor summary must stay compact, got ${section.length} chars`);
  assert.match(section, /- `public\/vendor\/three` — 12 files, version `0\.187\.0`, license `MIT`, `LICENSE` present/);
  assert.match(section, /- `public\/vendor\/cannon-es` — 3 files, version `0\.20\.0`, license `MIT`, `LICENSE` present/);
  assert.match(section, /Total: 15 vendored files across 2 libraries\./);

  // Reported file counts must match disk.
  assert.equal(countFilesOnDisk(path.join(ROOT, "public/vendor/three")), 12);
  assert.equal(countFilesOnDisk(path.join(ROOT, "public/vendor/cannon-es")), 3);

  // No library internals leak into the export/import index.
  for (const needle of [
    "public/vendor/three/build/three.module.js",
    "public/vendor/three/build/three.core.js",
    "public/vendor/three/examples/jsm/loaders/GLTFLoader.js",
    "public/vendor/cannon-es/cannon-es.js",
    "ACESFilmicToneMapping",
    "BODY_SLEEP_STATES",
    "public/vendor/three/VERSION_META.json"
  ]) {
    assert.equal(map.includes(needle), false, `repo map must not parse or list vendor internals: ${needle}`);
  }
});

test("build-repo-map excludes vendor internals in fixtures and reports missing metadata honestly", (t) => {
  const dir = makeTempFixture(t);
  writeFile(path.join(dir, "public/src/app.js"), "// Tiny app\nexport const APP = 1;\n");
  writeFile(path.join(dir, "public/vendor/three/VERSION_META.json"), JSON.stringify({ name: "three", version: "9.9.9", license: "MIT" }));
  writeFile(path.join(dir, "public/vendor/three/LICENSE"), "MIT\n");
  writeFile(path.join(dir, "public/vendor/three/build/three.module.js"), "export const HUGE_INTERNAL_EXPORT = 1;\n");
  writeFile(path.join(dir, "public/vendor/loose/loose.js"), "export const LOOSE_EXPORT = 1;\n");

  const map = buildRepoMap(dir);
  const vendorStart = map.indexOf(VENDOR_HEADING);
  assert.ok(vendorStart > 0, "expected a Vendored Third-Party Libraries section");
  const section = map.slice(vendorStart);
  assert.match(section, /- `public\/vendor\/loose` — 1 file, version `unknown`, license `unknown`, `LICENSE` missing/);
  assert.match(section, /- `public\/vendor\/three` — 3 files, version `9\.9\.9`, license `MIT`, `LICENSE` present/);
  assert.match(section, /Total: 4 vendored files across 2 libraries\./);
  assert.equal(map.includes("HUGE_INTERNAL_EXPORT"), false, "vendor .js exports must not be parsed");
  assert.equal(map.includes("LOOSE_EXPORT"), false, "vendor .js exports must not be parsed");
  assert.equal(map.includes("three.module.js"), false);
  assert.equal(map.includes("public/vendor/three/VERSION_META.json"), false, "vendor metadata must not be indexed as a web asset");
  assert.match(map, /- `public\/src\/app\.js`[\s\S]*?exports: APP/);
});

test("docs/REPO_MAP.md tracks neon-alley-main.js import, pillar queue, and archive grouping", () => {
  const map = fs.readFileSync(path.join(ROOT, "docs/REPO_MAP.md"), "utf8");
  assert.match(map, /- `public\/games\/neon-alley-main\.js`[\s\S]*?imports: \.\.\/src\/arcade-maze-session\.js/);
  assert.ok(map.includes("`public/src/pillars/QUEUE.md`"), "expected pillar queue in Documentation Index");

  const archiveIdx = map.indexOf("### Archive (skip at session start)");
  assert.ok(archiveIdx > 0, "expected Archive subsection in docs/REPO_MAP.md");
  assert.ok(map.indexOf("`docs/HISTORY.md`") > archiveIdx);
  assert.ok(map.indexOf("`docs/archive/AUDIT_660_669.md`") > archiveIdx);
  assert.ok(map.indexOf("`docs/archive/DETOX_HANDOFF.md`") > archiveIdx);
  assert.ok(map.indexOf("`docs/archive/OVERNIGHT_REPORT.md`") > archiveIdx);
  assert.ok(map.indexOf("`docs/archive/PROMPTS.md`") > archiveIdx);
});
