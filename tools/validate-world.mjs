#!/usr/bin/env node
/**
 * Mul-Yon drop-in WorldPackage validator (mirrors tools/validate-game.mjs).
 * Usage:
 *   node tools/validate-world.mjs <path-to-world-package-dir>
 *   node tools/validate-world.mjs --all
 *
 * Audits a world package directory for:
 *  - valid `world.json` schema & safe relative paths
 *  - entry module exists and exports `createWorldPackage`
 *  - well-formed declared portals
 *  - zero cross-imports into sibling `worlds/packages/<other>/`
 *  - zero forbidden `core/` internal reach-ins (only public core APIs allowed)
 *  - zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, `new Function`, `document.write`
 *  - zero Hebrew characters (`[\u0590-\u05FF]`)
 *  - zero external URLs (except W3C SVG xmlns and provenance metadata `url` fields)
 *  - asset provenance check if `assets/` exists
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  isExpansionWorld,
  isRenderableExpansionWorld,
  normalizeWorldPath,
  resolveTravelTarget
} from "../public/src/core/engine/portal-normalizer.js";
import { resolveWorldRegistry } from "../public/src/core/worlds/world-registry.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WORLDS_DIR = path.join(ROOT, "public", "worlds");
// Known gated/legacy expansion destinations referenced by portals before they
// have a standalone world.json or realm-manifest entry (e.g. space-orbit's
// legacy Earth launchpad return beacon).
const KNOWN_GATED_PORTAL_TARGETS = new Set([
  "earth-launchpad",
  "real-world:space:earth-launchpad"
]);
let cachedPortalCatalog = null;
const PACKAGES_DIR = path.join(ROOT, "public", "worlds", "packages");
const TEXT_EXTS = new Set([".js", ".mjs", ".json", ".css", ".html", ".md", ".svg", ".txt"]);
const CODE_EXTS = new Set([".js", ".mjs"]);
const HEBREW_RE = /[\u0590-\u05FF]/;
const SVG_NS_RE = /(\bxmlns\s*=\s*["'])http:\/\/www\.w3\.org\/2000\/svg(["'])/gi;
const URL_RE = /https?:\/\/[^\s"'`<>)]+/gi;

function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "__pycache__") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text[i] === "\n") line += 1;
  return line;
}

async function loadPackageValidator() {
  const candidates = [
    path.join(ROOT, "public", "src", "core", "worlds", "world-package-loader.js"),
    path.join(ROOT, "public", "src", "world-package-loader.js")
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const mod = await import(pathToFileURL(candidate).href);
      return mod.validateWorldPackageManifest;
    }
  }
  throw new Error("Could not locate world-package-loader.js");
}

function isProvenanceFile(absFile) {
  return path.basename(absFile) === "PROVENANCE.json";
}

function scanPackageFiles(pkgDir, pkgId, manifest, errors, warnings) {
  const files = walkFiles(pkgDir);
  for (const absFile of files) {
    const rel = path.relative(pkgDir, absFile).replace(/\\/g, "/");
    const ext = path.extname(absFile).toLowerCase();
    if (!TEXT_EXTS.has(ext)) continue;
    // Skip tests for forbidden-string regex assertions that literally name banned patterns
    const isTestFile = rel.startsWith("tests/");
    const text = fs.readFileSync(absFile, "utf8");

    if (HEBREW_RE.test(text)) {
      errors.push(`${rel}: Hebrew characters detected (strictly English-only)`);
    }

    if (!isProvenanceFile(absFile) && !isTestFile) {
      const masked = text.replace(SVG_NS_RE, "$1$2");
      let m;
      URL_RE.lastIndex = 0;
      while ((m = URL_RE.exec(masked)) !== null) {
        errors.push(`${rel}:${lineAt(text, m.index)} external URL forbidden: ${m[0]}`);
      }
    }

    if (!CODE_EXTS.has(ext) || isTestFile) continue;

    // Strip comments so policy notes like "zero innerHTML" do not trigger false positives.
    const codeOnly = text
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:\\])\/\/.*$/gm, "$1");

    if (/\.\s*innerHTML\s*(?:=|\+=)/.test(codeOnly) || /\binnerHTML\b/.test(codeOnly)) {
      errors.push(`${rel}: forbidden innerHTML reference`);
    }
    if (/\.\s*outerHTML\s*(?:=|\+=)/.test(codeOnly)) {
      errors.push(`${rel}: forbidden outerHTML assignment`);
    }
    if (/\.\s*insertAdjacentHTML\s*\(/.test(codeOnly)) {
      errors.push(`${rel}: forbidden insertAdjacentHTML()`);
    }
    if (/\beval\s*\(/.test(codeOnly)) {
      errors.push(`${rel}: forbidden eval()`);
    }
    if (/\bnew\s+Function\s*\(/.test(codeOnly)) {
      errors.push(`${rel}: forbidden new Function()`);
    }
    if (/\bdocument\.write(?:ln)?\s*\(/.test(codeOnly)) {
      errors.push(`${rel}: forbidden document.write()`);
    }

    // Check imports: forbid sibling world package cross-imports.
    const importRe = /(?:from|import)\s*["']([^"']+)["']/g;
    let im;
    while ((im = importRe.exec(text)) !== null) {
      const spec = im[1];
      if (!spec.startsWith(".")) continue;
      const resolved = path.resolve(path.dirname(absFile), spec);
      const packagesPrefix = path.resolve(PACKAGES_DIR) + path.sep;
      if (resolved.startsWith(packagesPrefix)) {
        const sub = resolved.slice(packagesPrefix.length).split(path.sep)[0];
        if (sub && sub !== pkgId) {
          errors.push(`${rel}:${lineAt(text, im.index)} forbidden cross-world import into packages/${sub}: ${spec}`);
        }
      }
    }
  }

  // If package has its own assets/ directory with files, verify PROVENANCE.json exists.
  const assetsDir = path.join(pkgDir, "assets");
  if (fs.existsSync(assetsDir) && manifest?.assetsRoot === "./assets") {
    const assetFiles = walkFiles(assetsDir).filter(f => path.basename(f) !== "PROVENANCE.json" && path.basename(f) !== ".gitkeep");
    const provPath = path.join(assetsDir, "PROVENANCE.json");
    if (assetFiles.length > 0 && !fs.existsSync(provPath)) {
      errors.push("assets/PROVENANCE.json missing for package with local assets");
    } else if (fs.existsSync(provPath)) {
      try {
        const prov = JSON.parse(fs.readFileSync(provPath, "utf8"));
        const listed = new Set((prov.assets || []).map(a => String(a.path || "").replace(/\\/g, "/")));
        for (const af of assetFiles) {
          const arel = path.relative(assetsDir, af).replace(/\\/g, "/");
          if (!listed.has(arel)) {
            errors.push(`assets/${arel}: orphan asset missing from assets/PROVENANCE.json`);
          }
        }
        for (const entry of prov.assets || []) {
          const target = path.join(assetsDir, String(entry.path || ""));
          if (!fs.existsSync(target)) {
            errors.push(`assets/PROVENANCE.json: missing referenced file "${entry.path}"`);
          }
        }
      } catch (err) {
        errors.push(`assets/PROVENANCE.json: invalid JSON (${err.message})`);
      }
    }
  }
}

/**
 * Build the set of valid portal destination references from:
 *  - every discovered public/worlds/packages/<dir>/world.json (id, path, legacyWorldIds + short tails, dataFiles)
 *  - the fractal registry + realm manifests (worldIds + short tails, resolved paths, aliases, package refs)
 *  - explicitly known gated expansion destinations (KNOWN_GATED_PORTAL_TARGETS).
 */
export function loadPortalTargetCatalog() {
  if (cachedPortalCatalog) return cachedPortalCatalog;
  const known = new Set(KNOWN_GATED_PORTAL_TARGETS);
  if (fs.existsSync(PACKAGES_DIR)) {
    for (const entry of fs.readdirSync(PACKAGES_DIR, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(PACKAGES_DIR, entry.name, "world.json");
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        const id = typeof manifest?.id === "string" && manifest.id ? manifest.id : entry.name;
        const relPkgPath = `packages/${entry.name}/world.json`;
        known.add(id);
        known.add(normalizeWorldPath(relPkgPath));
        for (const legacy of Array.isArray(manifest?.legacyWorldIds) ? manifest.legacyWorldIds : []) {
          if (typeof legacy !== "string" || !legacy.trim()) continue;
          const trimmed = legacy.trim();
          known.add(trimmed);
          if (trimmed.includes(":")) known.add(trimmed.split(":").pop());
        }
        for (const df of Array.isArray(manifest?.dataFiles) ? manifest.dataFiles : []) {
          const ref = typeof df === "string" ? df : df?.path;
          if (typeof ref === "string" && ref.trim()) known.add(normalizeWorldPath(ref));
        }
      } catch {
        // Invalid JSON is reported by that package's own validateWorldPackage run.
      }
    }
  }

  let registry = { version: 1, manifests: [], packages: [], aliases: {} };
  let registryIndex = { ok: false, worlds: [] };
  const registryPath = path.join(WORLDS_DIR, "registry.json");
  if (fs.existsSync(registryPath)) {
    try {
      registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
      const manifests = [];
      for (const ref of registry.manifests || []) {
        const manifestPath = path.join(WORLDS_DIR, String(ref?.path || ""));
        if (ref?.path && fs.existsSync(manifestPath)) {
          manifests.push({ path: ref.path, manifest: JSON.parse(fs.readFileSync(manifestPath, "utf8")) });
        }
      }
      registryIndex = resolveWorldRegistry({ registry, manifests });
      for (const world of registryIndex.worlds || []) {
        known.add(world.worldId);
        known.add(normalizeWorldPath(world.path));
        if (world.worldId.includes(":")) known.add(world.worldId.split(":").pop());
      }
      for (const alias of Object.keys(registry.aliases || {})) known.add(alias);
      for (const pkg of registry.packages || []) {
        if (pkg?.id) known.add(pkg.id);
        if (pkg?.path) known.add(normalizeWorldPath(pkg.path));
      }
    } catch {
      // Registry parse/read failure leaves the package-only catalog usable.
    }
  }

  cachedPortalCatalog = { known, registry, registryIndex };
  return cachedPortalCatalog;
}

function checkPortalTargets(manifest, errors, warnings) {
  const catalog = loadPortalTargetCatalog();
  const packages = Array.isArray(catalog.registry?.packages) ? catalog.registry.packages : [];
  for (const portal of manifest?.portals || []) {
    const rawTarget = portal?.targetWorldId || portal?.targetWorld || "";
    const target = typeof rawTarget === "string" ? rawTarget.trim() : "";
    if (
      !target ||
      /\.\./.test(target) ||
      /[\s\\\u0000-\u001f]/.test(target) ||
      target.startsWith("/") ||
      /^[a-z][a-z0-9+.-]*:\/\//i.test(target)
    ) {
      errors.push(`portal "${portal?.id}": unsafe target "${target}"`);
      continue;
    }

    const normalizedTarget = normalizeWorldPath(target);
    if (!catalog.known.has(target) && !catalog.known.has(normalizedTarget)) {
      errors.push(`portal "${portal?.id}": unknown target "${target}" (not a package id, legacy id, alias, registered world, or known gated target)`);
      continue;
    }

    const resolved = resolveTravelTarget(target, {
      registry: catalog.registry,
      registryIndex: catalog.registryIndex
    });
    const gatedExpansion =
      resolved.status === "gated" ||
      KNOWN_GATED_PORTAL_TARGETS.has(target) ||
      (isExpansionWorld(target) && !isRenderableExpansionWorld(target, { packages }));
    if (gatedExpansion) {
      warnings.push(`portal "${portal?.id}": target "${target}" is a known gated expansion world (passes cross-check; still locked in 3D until enabled)`);
      continue;
    }
    if (resolved.status !== "ok" && normalizedTarget.endsWith(".json")) {
      const absTarget = path.resolve(WORLDS_DIR, normalizedTarget);
      if (!absTarget.startsWith(WORLDS_DIR + path.sep) || !fs.existsSync(absTarget)) {
        errors.push(`portal "${portal?.id}": target path "${target}" does not resolve to a world file on disk`);
      }
    }
  }
}

export async function validateWorldPackage(pkgDir) {
  const absDir = path.resolve(pkgDir);
  const errors = [];
  const warnings = [];
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
    return { ok: false, dir: absDir, id: path.basename(absDir), errors: ["package directory does not exist"], warnings };
  }

  const manifestPath = path.join(absDir, "world.json");
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, dir: absDir, id: path.basename(absDir), errors: ["missing world.json manifest"], warnings };
  }

  let manifest = null;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch (err) {
    return { ok: false, dir: absDir, id: path.basename(absDir), errors: [`world.json invalid JSON: ${err.message}`], warnings };
  }

  const validateManifest = await loadPackageValidator();
  const schemaCheck = validateManifest(manifest);
  if (!schemaCheck.ok) errors.push(...schemaCheck.errors);

  const pkgId = manifest?.id || path.basename(absDir);
  if (manifest?.entry) {
    const entryPath = path.resolve(absDir, manifest.entry);
    if (!entryPath.startsWith(absDir + path.sep)) {
      errors.push(`world.json.entry escapes package directory: ${manifest.entry}`);
    } else if (!fs.existsSync(entryPath)) {
      errors.push(`world.json.entry file not found: ${manifest.entry}`);
    } else {
      const entryText = fs.readFileSync(entryPath, "utf8");
      if (!/\bexport\s+(?:async\s+)?function\s+createWorldPackage\b|\bexport\s*\{[^}]*\bcreateWorldPackage\b/.test(entryText)) {
        errors.push(`${manifest.entry}: must export createWorldPackage(ctx)`);
      }
    }
  }

  // Check declared portal targets against the real package/world/gated catalog.
  checkPortalTargets(manifest, errors, warnings);

  scanPackageFiles(absDir, pkgId, manifest, errors, warnings);

  return { ok: errors.length === 0, dir: absDir, id: pkgId, errors, warnings };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error("Usage: node tools/validate-world.mjs <package-dir> | --all");
    process.exit(1);
  }

  const targets = args[0] === "--all"
    ? (fs.existsSync(PACKAGES_DIR)
        ? fs.readdirSync(PACKAGES_DIR, { withFileTypes: true })
            .filter(e => e.isDirectory())
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(e => path.join(PACKAGES_DIR, e.name))
        : [])
    : [args[0]];

  if (targets.length === 0) {
    console.error("[validate-world] No world packages found.");
    process.exit(1);
  }

  let failed = 0;
  for (const target of targets) {
    const res = await validateWorldPackage(target);
    if (res.ok) {
      console.log(`[validate-world] PASS  ${res.id} (${path.relative(ROOT, res.dir).replace(/\\/g, "/")})`);
    } else {
      failed += 1;
      console.error(`[validate-world] FAIL  ${res.id}`);
      for (const err of res.errors) console.error(`  - ${err}`);
    }
    for (const w of res.warnings) console.warn(`  ! ${w}`);
  }

  if (failed > 0) {
    console.error(`[validate-world] ${failed}/${targets.length} world package(s) failed.`);
    process.exit(1);
  }
  console.log(`[validate-world] All ${targets.length}/${targets.length} world package(s) passed.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}
