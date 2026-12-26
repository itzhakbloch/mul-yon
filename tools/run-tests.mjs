#!/usr/bin/env node
/**
 * Unified Mul-Yon test runner.
 * Discovers and runs ALL `tests/**\/*.test.mjs` AND ALL
 * `public/worlds/packages/*\/tests/*.test.mjs` via `node --test`.
 * Zero dependencies; does not require modifying package.json.
 *
 * Usage:
 *   node tools/run-tests.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function walkTests(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTests(full, out);
    else if (entry.isFile() && entry.name.endsWith(".test.mjs")) out.push(full);
  }
  return out;
}

export function discoverAllTestFiles(rootDir = ROOT) {
  const files = [...walkTests(path.join(rootDir, "tests"))];
  const pkgRoot = path.join(rootDir, "public", "worlds", "packages");
  if (fs.existsSync(pkgRoot)) {
    const pkgs = fs.readdirSync(pkgRoot, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const pkg of pkgs) {
      files.push(...walkTests(path.join(pkgRoot, pkg.name, "tests")));
    }
  }
  return files.sort();
}

function main() {
  const files = discoverAllTestFiles();
  if (files.length === 0) {
    console.error("[run-tests] No test files discovered.");
    process.exit(1);
  }
  const relFiles = files.map(f => path.relative(ROOT, f).replace(/\\/g, "/"));
  console.log(`[run-tests] Discovered ${relFiles.length} test files across tests/ and public/worlds/packages/*/tests/.`);

  const res = spawnSync(process.execPath, ["--test", ...relFiles], {
    cwd: ROOT,
    stdio: "inherit"
  });
  process.exit(res.status ?? 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
