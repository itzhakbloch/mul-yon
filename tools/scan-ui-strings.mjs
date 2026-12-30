#!/usr/bin/env node
/**
 * Deterministic, zero-dependency UI string inventory for Mul-Yon.
 * Scans translatable UI chrome (HTML pages, app shell, Hub UI) and explicitly
 * excludes authentic diegetic world text (Brooklyn signs, street names,
 * plaques, license plates, baked textures, world data).
 * Usage:
 *   node tools/scan-ui-strings.mjs          # writes docs/I18N_MAP.md
 *   node tools/scan-ui-strings.mjs --check  # verifies docs/I18N_MAP.md is fresh
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const OUTPUT_REL = "docs/I18N_MAP.md";

const SKIP_DIRS = new Set([".git", "node_modules", ".local-qa"]);
const SCAN_EXTS = new Set([".html", ".js", ".mjs"]);
const MAX_SAMPLES = 6;
const MAX_SAMPLE_LEN = 72;
const MAX_KEY_LEN = 56;

/** UI chrome surfaces. Diegetic 3D/world modules are deliberately absent. */
export const SCAN_TARGETS = Object.freeze([
  "public/index.html",
  "public/brooklyn.html",
  "public/launcher.html",
  "public/texture-preview.html",
  "public/src/app.js",
  "public/src/core/app",
  "public/src/hub-ui"
]);

/** Path classes that carry authentic in-world text instead of UI chrome. */
export const DIEGETIC_EXCLUDES = Object.freeze([
  Object.freeze({
    pattern: "public/src/core/engine",
    kind: "diegetic-3d",
    reason: "shared 3D WebGL engine, loader, and disposal infrastructure"
  }),
  Object.freeze({
    pattern: "public/src/three",
    kind: "diegetic-3d",
    reason: "legacy 3D adapter exclusion"
  }),
  Object.freeze({
    pattern: "public/src/procedural-textures.js",
    kind: "diegetic-texture",
    reason: "baked sign, plate, and street textures"
  }),
  Object.freeze({
    pattern: "public/worlds",
    kind: "diegetic-world-data",
    reason: "world packages and world JSON: street names, storefront copy, 3D adapters, and place labels"
  }),
  Object.freeze({
    pattern: "public/assets",
    kind: "asset",
    reason: "binary and runtime assets"
  }),
  Object.freeze({
    pattern: "public/vendor",
    kind: "vendor",
    reason: "vendored third-party libraries"
  }),
  Object.freeze({ pattern: "tests", kind: "dev-only", reason: "test fixtures and assertions" }),
  Object.freeze({ pattern: "tools", kind: "dev-only", reason: "developer tooling" })
]);

function lexCompare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toPosix(relPath) {
  return relPath.replace(/\\/g, "/");
}

/** Return the matching exclusion rule for a repo-relative path, or null. */
export function isExcludedSource(relPath) {
  const rel = toPosix(relPath).replace(/^\.\//, "");
  for (const rule of DIEGETIC_EXCLUDES) {
    if (rel === rule.pattern || rel.startsWith(`${rule.pattern}/`)) return rule;
  }
  return null;
}

function walkDir(rootDir, relDir, out) {
  const absDir = path.join(rootDir, relDir);
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true })
    .sort((a, b) => lexCompare(a.name, b.name));
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const childRel = `${relDir}/${entry.name}`;
    if (isExcludedSource(childRel)) continue;
    if (entry.isDirectory()) walkDir(rootDir, childRel, out);
    else if (entry.isFile() && SCAN_EXTS.has(path.extname(entry.name).toLowerCase())) out.push(childRel);
  }
}

/** Deterministically collect scannable UI files, honoring exclusions. */
export function collectUiFiles(rootDir = process.cwd(), targets = SCAN_TARGETS) {
  const absRoot = path.resolve(rootDir);
  const files = [];
  for (const target of targets) {
    const rel = toPosix(target);
    const abs = path.join(absRoot, rel);
    if (!fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) walkDir(absRoot, rel, files);
    else if (stat.isFile() && SCAN_EXTS.has(path.extname(rel).toLowerCase()) && !isExcludedSource(rel)) files.push(rel);
  }
  files.sort(lexCompare);
  return [...new Set(files)];
}

const HTML_ATTR_SOURCE = "\\b(aria-label|aria-description|aria-valuetext|placeholder|title|alt)\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')";
const ENTITIES = Object.freeze({ amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " });

function decodeEntities(value) {
  return value.replace(/&([a-z#0-9]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

function extractHtmlStrings(text) {
  const found = [];
  const withoutComments = text.replace(/<!--[\s\S]*?-->/g, " ");
  const withoutCode = withoutComments.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ");
  const attrRe = new RegExp(HTML_ATTR_SOURCE, "gi");
  let match;
  while ((match = attrRe.exec(withoutCode)) !== null) {
    found.push({ value: match[2] ?? match[3], kind: "attr" });
  }
  const textOnly = withoutCode.replace(/<[^>]*>/g, "\n");
  for (const raw of textOnly.split(/\r?\n/)) {
    found.push({ value: decodeEntities(raw), kind: "text" });
  }
  return found;
}

const UI_SINK_BEFORE_RE = /(?:textContent|innerText|aria-label|ariaLabel|placeholder|title|alt|label|text|message|hint|caption|heading|announce)\s*(?:=|:|\()\s*$/i;
const UI_SINK_ATTR_RE = /setAttribute\(\s*["'](?:aria-label|aria-description|title|placeholder|alt)["']\s*,\s*$/i;

function uiContextBefore(text, index) {
  const before = text.slice(Math.max(0, index - 64), index);
  return UI_SINK_BEFORE_RE.test(before) || UI_SINK_ATTR_RE.test(before);
}

function readQuoted(text, start) {
  const quote = text[start];
  let value = "";
  let i = start + 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      const escaped = text[i + 1] ?? "";
      value += escaped === "n" || escaped === "t" ? " " : escaped;
      i += 2;
      continue;
    }
    if (ch === quote) return { value, end: i + 1, closed: true };
    if (quote !== "`" && ch === "\n") return { value, end: i, closed: false };
    value += ch;
    i += 1;
  }
  return { value, end: text.length, closed: false };
}

function looksLikeRegexStart(text, index) {
  let j = index - 1;
  while (j >= 0 && /\s/.test(text[j])) j -= 1;
  if (j < 0) return true;
  if ("=(:,[!&|?{};".includes(text[j])) return true;
  return /return$/.test(text.slice(Math.max(0, j - 5), j + 1));
}

function skipRegexLiteral(text, start) {
  let i = start + 1;
  let inClass = false;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) return i + 1;
    else if (ch === "\n") return start + 1;
    i += 1;
  }
  return text.length;
}

function extractJsStrings(text) {
  const found = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === "/" && next === "/") {
      const newline = text.indexOf("\n", i);
      i = newline === -1 ? text.length : newline + 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
      continue;
    }
    if (ch === "/" && looksLikeRegexStart(text, i)) {
      i = skipRegexLiteral(text, i);
      continue;
    }
    if (ch === "\"" || ch === "'" || ch === "`") {
      const context = uiContextBefore(text, i);
      const { value, end, closed } = readQuoted(text, i);
      if (closed) found.push({ value, kind: context ? "js-ui" : "js" });
      i = Math.max(end, i + 1);
      continue;
    }
    i += 1;
  }
  return found;
}

/** CSS selector fragments are code (attribute selectors, :not() pseudo selectors, multi-tag selector lists). */
function isCssSelectorFragment(text) {
  if (/^\[/.test(text)) return true;
  if (/:not\(/.test(text)) return true;
  if (/^[\w-]+\s*,\s*[\w-]+$/.test(text)) return true;
  return false;
}

/** Heuristic filter: keep human-facing copy, drop code tokens and paths. */
export function isCandidateCopy(value) {
  if (typeof value !== "string") return false;
  const text = value.replace(/\s+/g, " ").trim();
  if (isCssSelectorFragment(text)) return false;
  if (text.length < 2 || text.length > 160) return false;
  if (!/[A-Za-z]/.test(text)) return false;
  if (/^(?:https?:|data:|mailto:|tel:|javascript:)/i.test(text)) return false;
  if (/^[./#]/.test(text)) return false;
  if (/^mulyon\./i.test(text)) return false;
  if (text.includes("${")) return false;
  if (/[;`]|=>|===|!==/.test(text)) return false;
  if (/\b(?:function|document|window|import|export)\b/.test(text)) return false;
  if (/^[a-zA-Z-]+\([^)]*\)$/.test(text)) return false;
  if (/^\(/.test(text)) return false;
  if (/^[Mm]\s*-?\d/.test(text)) return false;
  if (/\b\d+(?:\.\d+)?(?:px|rem|em|vh|vw|ms)\b/.test(text)) return false;
  if (/(?:monospace|sans-serif|system-ui|serif)$/i.test(text)) return false;
  if (/^[a-z-]+\s*:\s*[a-z-]+$/.test(text)) return false;
  if (/^[A-Z][a-z]+(?:[A-Z]|\d)[A-Za-z0-9]*$/.test(text)) return false;
  if (/\.(?:html?|m?js|css|json|md|svg|png|jpe?g|webp|glb|gltf|hdr|wav|mp3|ogg)$/i.test(text)) return false;
  if (/^[a-z0-9-]+(?::[a-z0-9-]+)+$/.test(text)) return false;
  if (!/\s/.test(text) && /[#/]/.test(text)) return false;
  if (!/\s/.test(text) && /^[a-z0-9._-]+$/.test(text) && text.includes(".")) return false;
  if (/^[\w$-]+$/.test(text) && !/^[A-Z]/.test(text)) return false;
  if (/^[a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*)+$/.test(text) && text.includes("-")) return false;
  if (/^[\d\s%.,:+-]+$/.test(text)) return false;
  return true;
}

function toCamel(value) {
  const words = String(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return "text";
  return words[0] + words.slice(1).map((word) => word[0].toUpperCase() + word.slice(1)).join("");
}

function surfaceNamespace(rel) {
  const ext = path.posix.extname(rel);
  const stem = path.posix.basename(rel, ext);
  if (rel === "public/src/app.js") return "app.shell";
  if (rel.startsWith("public/src/app/")) return `app.${toCamel(stem)}`;
  if (rel.startsWith("public/src/hub-ui/")) return `hubUi.${toCamel(stem)}`;
  if (rel.startsWith("public/") && ext === ".html") return `page.${toCamel(stem)}`;
  return `ui.${toCamel(stem)}`;
}

function suggestKey(namespace, value, used) {
  const words = value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean).slice(0, 5);
  const base = `${namespace}.${toCamel(words.join(" "))}`.slice(0, MAX_KEY_LEN);
  let key = base;
  let suffix = 2;
  while (used.has(key)) {
    key = `${base.slice(0, MAX_KEY_LEN - 3)}${suffix}`;
    suffix += 1;
  }
  used.add(key);
  return key;
}

function clip(value) {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > MAX_SAMPLE_LEN ? `${text.slice(0, MAX_SAMPLE_LEN - 1).trimEnd()}...` : text;
}

function formatFileSection(entry) {
  const ext = path.posix.extname(entry.rel).replace(".", "") || "text";
  const lines = [`### \`${entry.rel}\` - ${entry.candidates.length} candidates (${ext})`];
  if (entry.candidates.length === 0) {
    lines.push("", "- No candidate UI strings.");
    return lines;
  }
  const usedKeys = new Set();
  const namespace = surfaceNamespace(entry.rel);
  for (const candidate of entry.candidates.slice(0, MAX_SAMPLES)) {
    const key = suggestKey(namespace, candidate.value, usedKeys);
    lines.push(`- \`${key}\` - "${clip(candidate.value)}" [${candidate.kind}]`);
  }
  const extra = entry.candidates.length - Math.min(entry.candidates.length, MAX_SAMPLES);
  if (extra > 0) lines.push(`- (+${extra} more)`);
  return lines;
}

/** Build the deterministic Markdown inventory (no filesystem writes). */
export function buildI18nMap(rootDir = process.cwd()) {
  const absRoot = path.resolve(rootDir);
  const files = collectUiFiles(absRoot);
  let total = 0;
  let explicit = 0;
  const entries = [];

  for (const rel of files) {
    const raw = fs.readFileSync(path.join(absRoot, rel), "utf8").replace(/^\uFEFF/, "");
    const extracted = rel.endsWith(".html") ? extractHtmlStrings(raw) : extractJsStrings(raw);
    const seen = new Set();
    const candidates = [];
    for (const item of extracted) {
      const value = item.value.replace(/\s+/g, " ").trim();
      if (!isCandidateCopy(value) || seen.has(value)) continue;
      seen.add(value);
      candidates.push({ value, kind: item.kind });
    }
    total += candidates.length;
    explicit += candidates.filter((c) => c.kind === "attr" || c.kind === "js-ui").length;
    entries.push({ rel, candidates });
  }

  const lines = [
    "# Mul-Yon UI String Inventory",
    "",
    "> Auto-generated by `node tools/scan-ui-strings.mjs` - do not edit manually.",
    "> Verify freshness with `node tools/scan-ui-strings.mjs --check`.",
    "",
    `Summary: ${files.length} UI files scanned, ${total} candidate strings (${explicit} in explicit UI contexts).`,
    "",
    "Legend: `attr`/`text` = HTML attribute or text node; `js-ui` = string in an explicit UI sink; `js` = heuristic string literal.",
    "",
    "## RTL contract",
    "",
    "- Apply `dir=\"rtl\"` only to UI overlay/menu containers (menus, dialogs, companion, settings, and Hub panels).",
    "- Keep the 3D WebGL canvas and its control layers strictly `dir=\"ltr\"`; never mirror world geometry or the canvas.",
    "- Use `applyDirToElement(el, dir)` from `public/src/i18n/i18n.js`; direction comes from `getDir()` of the active locale.",
    "",
    "## Excluded diegetic world text",
    "",
    "These sources are authentic in-world text, not translatable UI chrome:"
  ];
  for (const rule of DIEGETIC_EXCLUDES) {
    lines.push(`- \`${rule.pattern}\` (${rule.kind}) - ${rule.reason}`);
  }
  lines.push("", "## Scanned UI Surfaces", "");
  for (const entry of entries) {
    lines.push(...formatFileSection(entry), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function safeOutputPath(rootDir) {
  const absRoot = path.resolve(rootDir);
  const absOut = path.resolve(absRoot, OUTPUT_REL);
  if (!absOut.startsWith(absRoot + path.sep)) {
    throw new Error(`Refusing to write i18n map outside repository root: ${absOut}`);
  }
  return absOut;
}

export function checkI18nMap(rootDir = process.cwd()) {
  const outPath = safeOutputPath(rootDir);
  const expected = buildI18nMap(rootDir);
  if (!fs.existsSync(outPath)) {
    return { ok: false, reason: `${OUTPUT_REL} is missing - run: node tools/scan-ui-strings.mjs`, outPath };
  }
  const actual = fs.readFileSync(outPath, "utf8").replace(/\r\n/g, "\n");
  if (actual !== expected) {
    return { ok: false, reason: `${OUTPUT_REL} is stale - run: node tools/scan-ui-strings.mjs`, outPath };
  }
  return { ok: true, reason: `${OUTPUT_REL} is up to date.`, outPath };
}

export function writeI18nMap(rootDir = process.cwd()) {
  const outPath = safeOutputPath(rootDir);
  const content = buildI18nMap(rootDir);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, content, "utf8");
  const files = collectUiFiles(rootDir);
  return { ok: true, outPath, bytes: Buffer.byteLength(content, "utf8"), lines: content.split("\n").length - 1, files: files.length };
}

function main(argv) {
  const args = argv.slice(2);
  if (args.includes("--check")) {
    const result = checkI18nMap(process.cwd());
    if (!result.ok) {
      console.error(result.reason);
      process.exit(1);
    }
    console.log(result.reason);
    return;
  }
  const result = writeI18nMap(process.cwd());
  console.log(`Wrote ${OUTPUT_REL} (${result.lines} lines, ${result.bytes} bytes, ${result.files} UI files).`);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) main(process.argv);
