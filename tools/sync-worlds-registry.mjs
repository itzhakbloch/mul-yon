#!/usr/bin/env node
/**
 * Sync or verify `public/worlds/registry.json` `packages` list from
 * `public/worlds/packages/*\/world.json`.
 *
 * Usage:
 *   node tools/sync-worlds-registry.mjs          # updates public/worlds/registry.json
 *   node tools/sync-worlds-registry.mjs --check  # fails non-zero if out of sync
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES_DIR = path.join(ROOT, "public", "worlds", "packages");
const REGISTRY_PATH = path.join(ROOT, "public", "worlds", "registry.json");

function lexCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function discoverWorldPackages(packagesDir = PACKAGES_DIR) {
  if (!fs.existsSync(packagesDir)) return [];
  const entries = fs.readdirSync(packagesDir, { withFileTypes: true })
    .filter(e => e.isDirectory())
    .sort((a, b) => lexCompare(a.name, b.name));
  const out = [];
  for (const entry of entries) {
    const manifestPath = path.join(packagesDir, entry.name, "world.json");
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    const id = typeof manifest.id === "string" && manifest.id.trim() ? manifest.id.trim() : entry.name;
    out.push({ id, path: `packages/${entry.name}/world.json` });
  }
  out.sort((a, b) => lexCompare(a.id, b.id));
  return out;
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const discovered = discoverWorldPackages();
  const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));
  const current = Array.isArray(registry.packages) ? registry.packages : [];

  const curStr = JSON.stringify(current);
  const nextStr = JSON.stringify(discovered);
  if (curStr === nextStr) {
    console.log(`[sync-worlds-registry] OK — ${discovered.length} package(s) in sync.`);
    return;
  }

  if (checkOnly) {
    console.error("[sync-worlds-registry] OUT OF SYNC.");
    console.error(`  Current:    ${curStr}`);
    console.error(`  Discovered: ${nextStr}`);
    console.error("  Run: node tools/sync-worlds-registry.mjs");
    process.exit(1);
  }

  registry.packages = discovered;
  fs.writeFileSync(REGISTRY_PATH, `${JSON.stringify(registry, null, 2)}\n`, "utf8");
  console.log(`[sync-worlds-registry] Updated registry.json with ${discovered.length} package(s).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
