// Shared static-source contract checks used by browser-shell and Three.js tests.
// Keep this helper dependency-free apart from node:assert so it never needs a DOM.
import assert from "node:assert/strict";

const HEBREW_TEXT = /[\u0590-\u05FF]/;
const EXTERNAL_URL = /https?:\/\//i;
const INNER_HTML = /\.innerHTML\b/;

export function assertSourceHygiene(source, label = "source", { hebrew = false, externalUrls = "any" } = {}) {
  if (hebrew) assert.doesNotMatch(source, HEBREW_TEXT, `${label} must contain zero Hebrew characters`);
  if (externalUrls === "imports") {
    assert.doesNotMatch(source, /(?:from\s+|fetch\(\s*)["']https?:\/\//, `${label} must not import or fetch external URLs`);
  } else {
    assert.doesNotMatch(source, EXTERNAL_URL, `${label} must contain zero external URLs`);
  }
  assert.doesNotMatch(source, INNER_HTML, `${label} must not use innerHTML`);
}

export function assertRelativeImportMap(html, { prefix = "./vendor/" } = {}) {
  const match = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(match, "importmap script must exist");
  const importMap = JSON.parse(match[1]);
  for (const target of Object.values(importMap.imports)) {
    assert.doesNotMatch(target, /^https?:\/\//i, "no external CDN URLs");
    assert.equal(target.startsWith("/"), false, "no root-absolute paths");
    assert.equal(target.startsWith(prefix), true, `must live under ${prefix}`);
  }
  return importMap;
}

export function assertNoExternalHtmlResources(html) {
  assert.doesNotMatch(html, /(?:src|href)="\//, "no root-absolute HTML resources");
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, "no external HTML resources");
}

export function assertNoExternalCssAssets(css) {
  assert.doesNotMatch(css, /url\(\s*["']?https?:\/\//i, "no external CSS assets");
  assert.doesNotMatch(css, /url\(\s*["']?\//, "no root-absolute CSS assets");
  assert.doesNotMatch(css, /@import/, "no CSS imports");
}
