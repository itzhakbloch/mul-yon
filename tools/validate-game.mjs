#!/usr/bin/env node
/**
 * Mul Yon drop-in game validator.
 * Usage: node tools/validate-game.mjs <path-to-game-dir-or-html>
 *
 * Zero dependencies. Audits a standalone game folder/file for Mul Yon safety,
 * portability (GitHub Pages subpath-safe relative paths), and hygiene rules.
 *
 * Static validation is defense-in-depth, not the security boundary: the
 * sandboxed host (iframe sandbox="allow-scripts", no allow-same-origin) and the
 * Content-Security-Policy enforced by server.js provide runtime isolation.
 * This tool exists to catch mistakes before a game is dropped in.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TRADEMARK_NAMES = [
  "pac-man", "pacman", "tetris", "pong", "galaga", "space invaders",
  "breakout", "candy crush", "asteroids", "donkey kong", "frogger",
  "centipede", "defender", "dig dug", "q*bert", "street fighter",
  "super mario", "sonic the hedgehog"
];

const NETWORK_PATTERNS = [
  { re: /\bfetch\s*\(/g, label: "fetch()" },
  { re: /\bXMLHttpRequest\b/g, label: "XMLHttpRequest" },
  { re: /\bnavigator\.sendBeacon\s*\(/g, label: "navigator.sendBeacon()" },
  { re: /\bWebSocket\b/g, label: "WebSocket" },
  { re: /\bEventSource\b/g, label: "EventSource" }
];

function isHtml(file) { return /\.html?$/i.test(file); }
function isCss(file) { return /\.css$/i.test(file); }
function isJs(file) { return /\.(?:m?js)$/i.test(file); }
function isTextAsset(file) { return isHtml(file) || isCss(file) || isJs(file) || /\.(?:json|txt|md|svg)$/i.test(file); }

function walkFiles(dir) {
  const out = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function readText(file) {
  return fs.readFileSync(file, "utf8");
}

function lineForIndex(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text[i] === "\n") line += 1;
  return line;
}

function collectRefsFromHtml(html) {
  const refs = [];
  const patterns = [
    /\bsrc\s*=\s*["']([^"']+)["']/gi,
    /\bhref\s*=\s*["']([^"']+)["']/gi,
    /\bdata\s*=\s*["']([^"']+)["']/gi,
    /\bposter\s*=\s*["']([^"']+)["']/gi
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(html)) !== null) refs.push({ value: m[1], index: m.index });
  }
  // srcset (basic)
  const srcsetRe = /\bsrcset\s*=\s*["']([^"']+)["']/gi;
  let sm;
  while ((sm = srcsetRe.exec(html)) !== null) {
    const parts = sm[1].split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
    for (const p of parts) refs.push({ value: p, index: sm.index });
  }
  return refs;
}

function collectRefsFromCss(css) {
  const refs = [];
  const re = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;
  let m;
  while ((m = re.exec(css)) !== null) refs.push({ value: m[1], index: m.index });
  // @import "..."
  const imp = /@import\s+["']([^"']+)["']/gi;
  let im;
  while ((im = imp.exec(css)) !== null) refs.push({ value: im[1], index: im.index });
  return refs;
}

function isExternalUrl(value) {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return true; // scheme:
  if (value.startsWith("//")) return true;
  return false;
}

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

// The W3C SVG namespace is the only external-looking URL a standalone game may
// embed, and only as an xmlns attribute value (inline SVG or an SVG favicon).
// Mask it with same-length spaces so the URL scan skips it while line numbers
// for every other finding stay exact.
function maskAllowedSvgNamespace(text) {
  return text.replace(
    /(\bxmlns\s*=\s*["'])http:\/\/www\.w3\.org\/2000\/svg(["'])/gi,
    (_match, open, close) => open + " ".repeat(SVG_NAMESPACE.length) + close
  );
}

// A data: URL is tolerated only for an SVG favicon: data:image/svg+xml inside a
// <link rel="icon" href="..."> tag. Every other data: URL (data:text/html,
// data:image/png, an <img src="data:...">, ...) stays a hard error.
function isAllowedIconDataUri(text, index, value) {
  if (!/^data:image\/svg\+xml[;,]/i.test(value)) return false;
  const open = text.lastIndexOf("<", index);
  if (open === -1) return false;
  const close = text.indexOf(">", index);
  const tag = text.slice(open, close === -1 ? text.length : close);
  if (!/^<link\b/i.test(tag)) return false;
  if (!/\brel\s*=\s*["']icon["']/i.test(tag)) return false;
  return tag.includes(value);
}

function isIgnorableRef(value) {
  if (!value) return true;
  const v = value.trim();
  if (!v) return true;
  if (v.startsWith("#")) return true;
  if (v.startsWith("mailto:") || v.startsWith("tel:")) return true;
  if (v.startsWith("data:")) return true; // flagged separately
  if (v.startsWith("blob:")) return true;
  return false;
}

function normalizeRef(value) {
  return value.trim().split("#")[0].split("?")[0];
}

function checkRelativeRef(ref, sourceFile, text, errors, warnings) {
  const raw = ref.value.trim();
  if (raw.startsWith("data:")) {
    if (isAllowedIconDataUri(text, ref.index, raw)) return;
    errors.push(`${sourceFile}:${lineForIndex(text, ref.index)} data: URL found (embed assets locally instead)`);
    return;
  }
  if (isIgnorableRef(raw)) return;
  if (isExternalUrl(raw)) {
    errors.push(`${sourceFile}:${lineForIndex(text, ref.index)} external URL reference: ${raw}`);
    return;
  }
  if (raw.startsWith("/")) {
    errors.push(`${sourceFile}:${lineForIndex(text, ref.index)} absolute path breaks GitHub Pages subpaths: ${raw}`);
    return;
  }
  const clean = normalizeRef(raw);
  if (!clean) return;
  const baseDir = path.dirname(sourceFile);
  const resolved = path.resolve(baseDir, clean);
  if (clean.includes("..")) {
    if (!fs.existsSync(resolved)) {
      errors.push(`${sourceFile}:${lineForIndex(text, ref.index)} missing referenced file (parent traversal): ${raw}`);
    } else {
      warnings.push(`${sourceFile}:${lineForIndex(text, ref.index)} parent traversal reference (relative, but drop-in folders should be self-contained): ${raw}`);
    }
    return;
  }
  if (!fs.existsSync(resolved)) {
    errors.push(`${sourceFile}:${lineForIndex(text, ref.index)} missing referenced file: ${raw}`);
  }
}

function extractMetaCspContent(html) {
  const re = /<meta\b[^>]*http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>/gi;
  let m;
  let content = null;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    const contentMatch = tag.match(/\bcontent\s*=\s*(["'])([\s\S]*?)\1/i);
    if (contentMatch) content = contentMatch[2];
  }
  return content;
}

function hasLocalGlbAssets(rootDir) {
  const assetsDir = path.join(rootDir, "assets");
  if (!fs.existsSync(assetsDir) || !fs.statSync(assetsDir).isDirectory()) return false;
  return walkFiles(assetsDir).some((f) => f.toLowerCase().endsWith(".glb"));
}

function checkMetaCsp(relFile, html, errors, allowLocalGlb = false) {
  const csp = extractMetaCspContent(html);
  if (csp === null) {
    errors.push(`${relFile}: missing restrictive <meta http-equiv="Content-Security-Policy"> (required for static hosts like GitHub Pages where HTTP response CSP headers are not configurable; the iframe sandbox alone does not block network egress)`);
    return;
  }
  const lower = csp.toLowerCase();
  if (/\bunsafe-inline\b/.test(lower)) {
    errors.push(`${relFile}: CSP meta must not allow 'unsafe-inline' (weakens script/style isolation)`);
  }
  if (/\bunsafe-eval\b/.test(lower)) {
    errors.push(`${relFile}: CSP meta must not allow 'unsafe-eval' (weakens script isolation)`);
  }
  // connect-src must not allow network egress. Flag if missing or permissive.
  const connectMatch = lower.match(/\bconnect-src\s+([^;]*)/);
  if (!connectMatch) {
    errors.push(`${relFile}: CSP meta missing connect-src directive (standalone games must declare connect-src 'none' for static-host egress protection)`);
  } else {
    const value = connectMatch[1].trim();
    const localGlbConnect = value === "'self'" || value === "'self' blob:";
    if (value !== "'none'" && value !== '"none"' && !(allowLocalGlb && localGlbConnect)) {
      errors.push(`${relFile}: CSP meta connect-src must be 'none' (standalone games must be offline/local-only; required on static hosts like GitHub Pages)`);
    }
  }
  // Disallow external hosts in any directive value.
  const directiveValues = lower.split(";").map((s) => s.trim()).filter(Boolean);
  for (const directive of directiveValues) {
    const parts = directive.split(/\s+/).slice(1); // skip directive name
    for (const token of parts) {
      if (token === "'self'" || token === "'none'" || token === "data:" || token === "blob:") continue;
      if (token.startsWith("'nonce-") || token.startsWith("'sha256-") || token.startsWith("'sha384-") || token.startsWith("'sha512-")) continue;
      if (/^https?:\/\//.test(token) || /^wss?:\/\//.test(token) || token === "*" || token.startsWith("*.")) {
        errors.push(`${relFile}: CSP meta allows external/permissive source "${token}" (standalone games must stay local-only on static hosts like GitHub Pages)`);
      }
    }
  }
}

function scanTextForIssues(relFile, text, errors, warnings) {
  // External URLs in code/text (beyond refs we already parse). The W3C SVG
  // namespace inside xmlns attributes is masked first (see above).
  const urlText = maskAllowedSvgNamespace(text);
  const urlRe = /https?:\/\/[^\s"'`<>)]+/gi;
  let m;
  while ((m = urlRe.exec(urlText)) !== null) {
    errors.push(`${relFile}:${lineForIndex(text, m.index)} external URL: ${m[0]}`);
  }

  // eval / new Function / bare Function()
  const evalRe = /\beval\s*\(/g;
  while ((m = evalRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden eval()`);
  const fnRe = /\bnew\s+Function\s*\(/g;
  while ((m = fnRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden new Function()`);
  const bareFnRe = /\bFunction\s*\(/g;
  while ((m = bareFnRe.exec(text)) !== null) {
    const prefix = text.slice(Math.max(0, m.index - 8), m.index);
    if (/\bnew\s+$/.test(prefix)) continue; // already reported above
    errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden Function() constructor`);
  }

  // Dynamic import() can pull code that static checks never see.
  const dynImportRe = /\bimport\s*\(/g;
  while ((m = dynImportRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden dynamic import()`);

  // String-argument timers execute code.
  const timerStringRe = /\bset(?:Timeout|Interval)\s*\(\s*["'`]/g;
  while ((m = timerStringRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden string-argument timer (setTimeout/setInterval)`);

  // HTML injection sinks beyond innerHTML.
  const insertAdjacentRe = /\.\s*insertAdjacentHTML\s*\(/g;
  while ((m = insertAdjacentRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} unsafe insertAdjacentHTML()`);
  const outerHtmlRe = /\.\s*outerHTML\s*(?:=|\+=)/g;
  while ((m = outerHtmlRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} unsafe outerHTML assignment`);

  // Computed property access hides banned globals from the plain patterns.
  const bracketBypassRe = /\[\s*["'`]\s*(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|eval|Function|import|setTimeout|setInterval|innerHTML|outerHTML|insertAdjacentHTML)\s*["'`]\s*\]/gi;
  while ((m = bracketBypassRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden computed property access ${m[0].trim()}`);

  // Protocol-relative URLs inherit the page scheme and escape the local origin.
  const protocolRelativeRe = /(["'`])\s*\/\/(?:[a-z0-9-]+(?:\.[a-z0-9-]+)+|localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/gi;
  while ((m = protocolRelativeRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} protocol-relative URL found`);

  // WebSocket schemes are network egress even without the WebSocket global.
  const wsSchemeRe = /\bwss?:\/\//gi;
  while ((m = wsSchemeRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} WebSocket URL scheme found (ws:// or wss://)`);

  // <base> retargets every relative URL; meta refresh navigates away.
  const baseTagRe = /<base\b/gi;
  while ((m = baseTagRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden <base> tag`);
  const metaRefreshRe = /<meta\b[^>]*http-equiv\s*=\s*["']?refresh/gi;
  while ((m = metaRefreshRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden <meta http-equiv="refresh">`);

  // innerHTML assignment / usage
  const innerRe = /\.\s*innerHTML\s*(?:=|\+=)/g;
  while ((m = innerRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} unsafe innerHTML assignment`);
  const innerSet = /\binnerHTML\b/g;
  // also warn on any innerHTML mention (including reads) to be strict
  while ((m = innerSet.exec(text)) !== null) {
    // avoid double reporting assignments (already reported)
    // just warn once per line context by checking if already an error at same line
    const line = lineForIndex(text, m.index);
    const already = errors.some((e) => e.startsWith(`${relFile}:${line} unsafe innerHTML assignment`));
    if (!already) warnings.push(`${relFile}:${line} innerHTML usage detected (prefer textContent/createElement)`);
  }

  // document.write
  const dwRe = /\bdocument\.write(?:ln)?\s*\(/g;
  while ((m = dwRe.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} forbidden document.write()`);

  // network / tracker / PII-ish APIs (hard error: standalone games are offline)
  for (const { re, label } of NETWORK_PATTERNS) {
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) errors.push(`${relFile}:${lineForIndex(text, m.index)} network API ${label} detected (standalone games must be offline/local-only)`);
  }

  // cookie/localStorage fingerprinty? not forbidden but localStorage is used by our games; only warn on cookie.
  const cookieRe = /\bdocument\.cookie\b/g;
  while ((m = cookieRe.exec(text)) !== null) warnings.push(`${relFile}:${lineForIndex(text, m.index)} document.cookie usage detected (avoid PII/tracking)`);

  // trademark names
  const lower = text.toLowerCase();
  for (const name of TRADEMARK_NAMES) {
    const idx = lower.indexOf(name);
    if (idx !== -1) warnings.push(`${relFile}:${lineForIndex(text, idx)} potential trademarked name "${name}" detected (use an original name)`);
  }
}

export function validateGamePath(targetPath) {
  const errors = [];
  const warnings = [];
  const filesChecked = [];

  if (typeof targetPath !== "string" || !targetPath.trim()) {
    return { ok: false, errors: ["target: expected a non-empty path"], warnings: [], filesChecked: [] };
  }
  const abs = path.resolve(targetPath);
  if (!fs.existsSync(abs)) {
    return { ok: false, errors: [`target: path not found: ${abs}`], warnings: [], filesChecked: [] };
  }

  const stat = fs.statSync(abs);
  let rootDir;
  let htmlFiles = [];
  if (stat.isDirectory()) {
    rootDir = abs;
    const files = walkFiles(abs);
    htmlFiles = files.filter(isHtml);
    if (htmlFiles.length === 0) errors.push("target: no .html file found in directory");
  } else if (stat.isFile()) {
    if (!isHtml(abs)) {
      return { ok: false, errors: ["target: expected a .html file or a directory containing one"], warnings: [], filesChecked: [] };
    }
    rootDir = path.dirname(abs);
    htmlFiles = [abs];
  } else {
    return { ok: false, errors: ["target: unsupported path type"], warnings: [], filesChecked: [] };
  }

  // Pick entry html: index.html if present, else the single html, else first.
  let entryHtml = htmlFiles.find((f) => path.basename(f).toLowerCase() === "index.html") || htmlFiles[0];

  // Check all text files in scope.
  const scopeFiles = stat.isDirectory() ? walkFiles(rootDir) : htmlFiles;
  for (const file of scopeFiles) {
    const rel = path.relative(rootDir, file).replace(/\\/g, "/");
    filesChecked.push(rel);
    if (!isTextAsset(file)) continue;
    let text;
    try { text = readText(file); } catch { errors.push(`${rel}: could not read file`); continue; }

    scanTextForIssues(rel, text, errors, warnings);

    if (isHtml(file)) {
      if (!/lang\s*=\s*["']en["']/i.test(text)) errors.push(`${rel}: missing lang="en" on <html>`);
      if (!/name\s*=\s*["']viewport["']/i.test(text)) warnings.push(`${rel}: missing mobile viewport meta tag`);
      if (!/meta\s+name\s*=\s*["']google["']\s+content\s*=\s*["']notranslate["']/i.test(text)) warnings.push(`${rel}: missing google notranslate meta`);
      if (!/launcher\.html#games|href\s*=\s*["'][^"']*#games["']/i.test(text)) warnings.push(`${rel}: missing Back-to-Games launcher link (#games)`);
      checkMetaCsp(rel, text, errors, hasLocalGlbAssets(rootDir));
      // Check refs
      for (const ref of collectRefsFromHtml(text)) checkRelativeRef(ref, file, text, errors, warnings);
      // Inline script/style external refs already caught by URL scan; also check src/href absence of http covered.
    } else if (isCss(file)) {
      for (const ref of collectRefsFromCss(text)) checkRelativeRef(ref, file, text, errors, warnings);
    }
  }

  // If multiple html files, just warn (not error).
  if (htmlFiles.length > 1) warnings.push(`multiple HTML files found (${htmlFiles.length}); validated all, entry assumed: ${path.relative(rootDir, entryHtml).replace(/\\/g, "/")}`);

  // Deduplicate
  const uniq = (arr) => [...new Set(arr)];
  const outErrors = uniq(errors);
  const outWarnings = uniq(warnings);
  return { ok: outErrors.length === 0, errors: outErrors, warnings: outWarnings, filesChecked };
}

function main(argv) {
  const target = argv[2];
  if (!target) {
    console.error("Usage: node tools/validate-game.mjs <path-to-game-dir-or-html>");
    process.exit(2);
  }
  const result = validateGamePath(target);
  const summary = {
    ok: result.ok,
    target: path.resolve(target),
    filesChecked: result.filesChecked.length,
    note: "Static validation is defense-in-depth; the sandboxed host and server CSP enforce runtime isolation.",
    errors: result.errors,
    warnings: result.warnings
  };
  console.log(JSON.stringify(summary, null, 2));
  if (!result.ok) process.exit(1);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) main(process.argv);
