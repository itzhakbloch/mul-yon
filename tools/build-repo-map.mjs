#!/usr/bin/env node
/**
 * Deterministic, zero-dependency repository map generator for Mul-Yon.
 * Bundled libraries under `public/vendor/` are summarized (name, file count,
 * version, license, LICENSE presence) instead of having their internals parsed.
 * Usage:
 *   node tools/build-repo-map.mjs          # writes docs/REPO_MAP.md
 *   node tools/build-repo-map.mjs --check  # verifies docs/REPO_MAP.md is up to date
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUTPUT_REL = "docs/REPO_MAP.md";
const CODE_EXTS = new Set([".js", ".mjs"]);
const ASSET_EXTS = new Set([".html", ".css", ".svg", ".json"]);
const SKIP_DIRS = new Set([".git", "node_modules", ".local-qa"]);
const VENDOR_DIR = "public/vendor";
const VERSION_META_FILE = "VERSION_META.json";
const MAX_SUMMARY_LEN = 110;
const MAX_EXPORTS_SHOWN = 16;

function lexCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toPosix(relPath) {
  return relPath.replace(/\\/g, "/");
}

function countLines(text) {
  if (text.length === 0) return 0;
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  return normalized.endsWith("\n") ? lines.length - 1 : lines.length;
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function walkDir(rootDir, relDir, exts, out) {
  const absDir = path.join(rootDir, relDir);
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  entries.sort((a, b) => lexCompare(a.name, b.name));
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const childRel = relDir ? `${relDir}/${entry.name}` : entry.name;
    if (isVendorPath(childRel)) continue;
    if (entry.isDirectory()) {
      walkDir(rootDir, childRel, exts, out);
    } else if (entry.isFile()) {
      if (entry.name === ".gitkeep") continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (exts.has(ext)) out.push(toPosix(childRel));
    }
  }
}

function isVendorPath(relPath) {
  return relPath === VENDOR_DIR || relPath.startsWith(`${VENDOR_DIR}/`);
}

function collectFiles(rootDir) {
  const codeFiles = [];
  const assetFiles = [];
  const docFiles = [];

  if (fs.existsSync(rootDir)) {
    const rootEntries = fs.readdirSync(rootDir, { withFileTypes: true });
    rootEntries.sort((a, b) => lexCompare(a.name, b.name));
    for (const entry of rootEntries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (CODE_EXTS.has(ext)) codeFiles.push(entry.name);
      else if (ext === ".md") docFiles.push(entry.name);
    }
  }

  walkDir(rootDir, "public", CODE_EXTS, codeFiles);
  walkDir(rootDir, "public", ASSET_EXTS, assetFiles);
  walkDir(rootDir, "public/src/pillars", new Set([".md"]), docFiles);
  walkDir(rootDir, "public/worlds/packages", new Set([".md"]), docFiles);
  walkDir(rootDir, "tools", new Set([".js", ".mjs"]), codeFiles);
  walkDir(rootDir, "tools", new Set([".html"]), assetFiles);
  walkDir(rootDir, "tests", CODE_EXTS, codeFiles);
  walkDir(rootDir, "docs", new Set([".md"]), docFiles);

  const filteredDocs = docFiles.filter((rel) => rel !== OUTPUT_REL);
  codeFiles.sort(lexCompare);
  assetFiles.sort(lexCompare);
  filteredDocs.sort(lexCompare);

  return {
    codeFiles: [...new Set(codeFiles)],
    assetFiles: [...new Set(assetFiles)],
    docFiles: [...new Set(filteredDocs)]
  };
}

function cleanSummaryLine(raw) {
  const cleaned = raw
    .replace(/^\/\*\*?/, "")
    .replace(/\*\/$/, "")
    .replace(/^\/\/+/, "")
    .replace(/^\s*\*\s?/, "")
    .replace(/^@[\w-]+.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (/^[-=*_#]{3,}$/.test(cleaned)) return "";
  if (/^usage:/i.test(cleaned)) return "";
  if (/^eslint|^jshint|^global |^@ts-/.test(cleaned)) return "";
  if (/^(?:copyright|license|spdx)/i.test(cleaned)) return "";
  const stripped = cleaned.replace(/[.;:\s]+$/, "").trim();
  if (stripped.length < 6) return "";
  if (stripped.length > MAX_SUMMARY_LEN) {
    return `${stripped.slice(0, MAX_SUMMARY_LEN - 1).trimEnd()}…`;
  }
  return stripped;
}

function extractSummary(text) {
  const normalized = stripBom(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  let idx = 0;
  if (lines[0]?.startsWith("#!")) idx = 1;
  while (idx < lines.length && lines[idx].trim() === "") idx += 1;
  if (idx >= lines.length) return "";

  const first = lines[idx].trim();
  if (first.startsWith("//")) {
    for (let i = idx; i < Math.min(lines.length, idx + 4); i += 1) {
      const t = lines[i].trim();
      if (!t.startsWith("//")) break;
      const summary = cleanSummaryLine(t);
      if (summary) return summary;
    }
  } else if (first.startsWith("/*")) {
    for (let i = idx; i < Math.min(lines.length, idx + 6); i += 1) {
      const t = lines[i].trim();
      const summary = cleanSummaryLine(t);
      if (summary) return summary;
      if (t.includes("*/")) break;
    }
  }
  return "";
}

function extractExports(text) {
  const clean = stripBom(text);
  const names = new Set();
  const declRe = /^[ \t]*export[ \t]+(?:async[ \t]+)?(?:function\*?|const|let|var|class)[ \t]+([A-Za-z_$][A-Za-z0-9_$]*)/gm;
  let m;
  while ((m = declRe.exec(clean)) !== null) {
    names.add(m[1]);
  }
  const blockRe = /^[ \t]*export[ \t]*\{([^}]+)\}/gm;
  while ((m = blockRe.exec(clean)) !== null) {
    const parts = m[1].split(",");
    for (const part of parts) {
      const cleaned = part.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/, "").trim();
      if (!cleaned) continue;
      const asMatch = cleaned.match(/\bas\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
      if (asMatch) names.add(asMatch[1]);
      else {
        const plain = cleaned.match(/^([A-Za-z_$][A-Za-z0-9_$]*)$/);
        if (plain) names.add(plain[1]);
      }
    }
  }
  if (/^[ \t]*export[ \t]+default\b/m.test(clean)) {
    names.add("default");
  }
  return [...names].sort(lexCompare);
}

function extractRelativeImports(text) {
  const clean = stripBom(text);
  const deps = new Set();
  const re = /(?:^|[\n;])[ \t]*(?:import|export)[ \t]+(?:[\s\S]*?[ \t]+from[ \t]+)?["'](\.[^"']+)["']/g;
  let m;
  while ((m = re.exec(clean)) !== null) {
    deps.add(m[1]);
  }
  return [...deps].sort(lexCompare);
}

function resolveRelativeDep(fromRel, spec) {
  const baseDir = path.posix.dirname(fromRel);
  return path.posix.normalize(path.posix.join(baseDir, spec));
}

function groupDir(relPath) {
  const dir = path.posix.dirname(relPath);
  return dir === "." ? "(root)" : dir;
}

function countVendorFiles(absDir) {
  let count = 0;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    if (entry.name === ".gitkeep") continue;
    if (entry.isDirectory()) count += countVendorFiles(path.join(absDir, entry.name));
    else if (entry.isFile()) count += 1;
  }
  return count;
}

function readVendorMeta(absDir) {
  const metaPath = path.join(absDir, VERSION_META_FILE);
  if (!fs.existsSync(metaPath)) return null;
  try {
    const parsed = JSON.parse(stripBom(fs.readFileSync(metaPath, "utf8")));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readMetaText(meta, key) {
  const value = meta ? meta[key] : null;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function collectVendorLibraries(rootDir) {
  const absVendor = path.join(rootDir, VENDOR_DIR);
  if (!fs.existsSync(absVendor)) return [];
  const entries = fs.readdirSync(absVendor, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !SKIP_DIRS.has(entry.name))
    .sort((a, b) => lexCompare(a.name, b.name));
  return entries.map((entry) => {
    const absLib = path.join(absVendor, entry.name);
    const meta = readVendorMeta(absLib);
    return {
      rel: `${VENDOR_DIR}/${entry.name}`,
      files: countVendorFiles(absLib),
      version: readMetaText(meta, "version"),
      license: readMetaText(meta, "license"),
      hasLicense: fs.existsSync(path.join(absLib, "LICENSE"))
    };
  });
}

function formatVendorSection(libraries) {
  if (libraries.length === 0) return [];
  const totalFiles = libraries.reduce((total, lib) => total + lib.files, 0);
  const out = [
    "## Vendored Third-Party Libraries",
    "",
    "> `public/vendor/` is summarized only: bundled library internals are excluded from the export/import index.",
    ""
  ];
  for (const lib of libraries) {
    const meta = [
      `${lib.files} ${lib.files === 1 ? "file" : "files"}`,
      `version \`${lib.version ?? "unknown"}\``,
      `license \`${lib.license ?? "unknown"}\``,
      lib.hasLicense ? "`LICENSE` present" : "`LICENSE` missing"
    ];
    out.push(`- \`${lib.rel}\` — ${meta.join(", ")}`);
  }
  out.push(
    "",
    `Total: ${totalFiles} vendored ${totalFiles === 1 ? "file" : "files"} across ${libraries.length} ${libraries.length === 1 ? "library" : "libraries"}.`,
    ""
  );
  return out;
}

function formatCodeSection(title, entries, usedByCounts) {
  if (entries.length === 0) return [];
  const sorted = [...entries].sort((a, b) => {
    const ga = groupDir(a.rel);
    const gb = groupDir(b.rel);
    if (ga !== gb) return lexCompare(ga, gb);
    return lexCompare(a.rel, b.rel);
  });
  const out = [`## ${title}`, ""];
  let currentGroup = null;
  for (const entry of sorted) {
    const group = groupDir(entry.rel);
    if (group !== currentGroup) {
      if (currentGroup !== null) out.push("");
      currentGroup = group;
      out.push(`### \`${group}\``, "");
    }
    const summaryPart = entry.summary ? ` — ${entry.summary}` : "";
    const usedBy = usedByCounts.get(entry.rel) || 0;
    const meta = [];
    if (entry.exports.length > 0) {
      const shown = entry.exports.slice(0, MAX_EXPORTS_SHOWN);
      const extra = entry.exports.length - shown.length;
      meta.push(`exports: ${shown.join(", ")}${extra > 0 ? ` (+${extra})` : ""}`);
    }
    if (entry.imports.length > 0) {
      meta.push(`imports: ${entry.imports.join(", ")}`);
    }
    if (usedBy > 0) {
      meta.push(`usedBy: ${usedBy}`);
    }
    out.push(`- \`${entry.rel}\` (${entry.lines} lines)${summaryPart}`);
    if (meta.length > 0) {
      out.push(`  - ${meta.join(" | ")}`);
    }
  }
  out.push("");
  return out;
}

function formatCompactList(title, entries) {
  if (entries.length === 0) return [];
  const out = [`## ${title}`, ""];
  for (const entry of entries) {
    out.push(`- \`${entry.rel}\` (${entry.lines} lines)`);
  }
  out.push("");
  return out;
}

export function buildRepoMap(rootDir = process.cwd()) {
  const absRoot = path.resolve(rootDir);
  const { codeFiles, assetFiles, docFiles } = collectFiles(absRoot);
  const vendorLibraries = collectVendorLibraries(absRoot);

  const codeEntries = codeFiles.map((rel) => {
    const text = stripBom(fs.readFileSync(path.join(absRoot, rel), "utf8"));
    return {
      rel,
      lines: countLines(text),
      summary: extractSummary(text),
      exports: extractExports(text),
      imports: extractRelativeImports(text)
    };
  });

  const codeSet = new Set(codeFiles);
  const usedByCounts = new Map();
  for (const entry of codeEntries) {
    const seen = new Set();
    for (const spec of entry.imports) {
      const target = resolveRelativeDep(entry.rel, spec);
      if (codeSet.has(target) && !seen.has(target)) {
        seen.add(target);
        usedByCounts.set(target, (usedByCounts.get(target) || 0) + 1);
      }
    }
  }

  const assetEntries = assetFiles.map((rel) => {
    const text = fs.readFileSync(path.join(absRoot, rel), "utf8");
    return { rel, lines: countLines(text) };
  });

  const docEntries = docFiles.map((rel) => {
    const text = fs.readFileSync(path.join(absRoot, rel), "utf8");
    return { rel, lines: countLines(text) };
  });

  const sourceCode = codeEntries.filter((e) => !e.rel.startsWith("tests/"));
  const testCode = codeEntries.filter((e) => e.rel.startsWith("tests/"));

  const lines = [
    "# Mul-Yon Repository Map",
    "",
    "> Auto-generated by `node tools/build-repo-map.mjs` — do not edit manually.",
    "> Verify freshness with `node tools/build-repo-map.mjs --check`.",
    "",
    `Summary: ${sourceCode.length} source/tool scripts, ${testCode.length} test files, ${assetEntries.length} web/data assets, ${docEntries.length} markdown docs.`,
    ""
  ];

  lines.push(...formatCodeSection("Source & Tools", sourceCode, usedByCounts));
  lines.push(...formatVendorSection(vendorLibraries));
  lines.push(...formatCompactList("Web & Data Assets (`public/`, `tools/`)", assetEntries));
  lines.push(...formatCompactList("Tests (`tests/`)", testCode));

  const isArchiveDoc = (rel) => rel === "docs/HISTORY.md" || rel.startsWith("docs/archive/");
  const activeDocs = docEntries.filter((doc) => !isArchiveDoc(doc.rel));
  const archiveDocs = docEntries.filter((doc) => isArchiveDoc(doc.rel));

  lines.push("## Documentation Index", "");
  for (const doc of activeDocs) {
    lines.push(`- \`${doc.rel}\` (${doc.lines} lines)`);
  }
  if (archiveDocs.length > 0) {
    lines.push("", "### Archive (skip at session start)", "");
    for (const doc of archiveDocs) {
      lines.push(`- \`${doc.rel}\` (${doc.lines} lines)`);
    }
  }
  lines.push("");

  return lines.join("\n");
}

function safeOutputPath(rootDir) {
  const absRoot = path.resolve(rootDir);
  const absOut = path.resolve(absRoot, OUTPUT_REL);
  if (!absOut.startsWith(absRoot + path.sep)) {
    throw new Error(`Refusing to write repo map outside repository root: ${absOut}`);
  }
  return absOut;
}

export function checkRepoMap(rootDir = process.cwd()) {
  const outPath = safeOutputPath(rootDir);
  const expected = buildRepoMap(rootDir);
  if (!fs.existsSync(outPath)) {
    return { ok: false, reason: `${OUTPUT_REL} is missing — run: node tools/build-repo-map.mjs`, outPath };
  }
  const actual = fs.readFileSync(outPath, "utf8").replace(/\r\n/g, "\n");
  if (actual !== expected) {
    return { ok: false, reason: `${OUTPUT_REL} is stale — run: node tools/build-repo-map.mjs`, outPath };
  }
  return { ok: true, reason: `${OUTPUT_REL} is up to date.`, outPath };
}

export function writeRepoMap(rootDir = process.cwd()) {
  const outPath = safeOutputPath(rootDir);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const content = buildRepoMap(rootDir);
  fs.writeFileSync(outPath, content, "utf8");
  return { ok: true, outPath, bytes: Buffer.byteLength(content, "utf8"), lines: countLines(content) };
}

function main(argv) {
  const args = argv.slice(2);
  if (args.includes("--check")) {
    const result = checkRepoMap(process.cwd());
    if (!result.ok) {
      console.error(result.reason);
      process.exit(1);
    }
    console.log(result.reason);
    return;
  }
  const result = writeRepoMap(process.cwd());
  console.log(`Wrote ${OUTPUT_REL} (${result.lines} lines, ${result.bytes} bytes).`);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) main(process.argv);
