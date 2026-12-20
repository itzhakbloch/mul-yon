import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function exists(rel) {
  return fs.existsSync(path.join(root, rel));
}

function stripAllowedNamespaces(text) {
  return text
    .replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, "")
    .replace(/xmlns="http:\/\/www\.w3\.org\/1999\/xlink"/g, "")
    .replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "SVG_NS")
    .replace(/http:\/\/www\.w3\.org\/1999\/xlink/g, "XLINK_NS")
    .replace(/http:\/\/www\.w3\.org\//g, "W3_NS_")
    .replace(/"2000\/svg"/g, '"SVG_NS_TAIL"');
}

test("launcher.html exists and references local relative assets", () => {
  assert.ok(exists("public/launcher.html"));
  assert.ok(exists("public/launcher.css"));
  assert.ok(exists("public/src/hub-ui/main.js"));
  assert.ok(exists("public/src/hub-ui/storage-safe.js"));

  const html = read("public/launcher.html");
  assert.match(html, /<html[^>]*lang="he"[^>]*dir="rtl"/i);
  assert.match(html, /href="\.\/launcher\.css"/);
  assert.match(html, /src="\.\/src\/hub-ui\/main\.js"/);
  assert.match(html, /id="lang-toggle"/);
  assert.match(html, /id="hub-grid"/);
  assert.match(html, /id="subview-shops"/);
  assert.match(html, /id="subview-games"/);
  assert.match(html, /id="subview-maps"/);
  assert.match(html, /id="subview-education"/);
  assert.match(html, /id="subview-events"/);
});

test("launcher.html has no external URL/CDN references", () => {
  const html = stripAllowedNamespaces(read("public/launcher.html"));
  assert.doesNotMatch(html, /https?:\/\//i);
  assert.doesNotMatch(html, /src="\/\//);
  assert.doesNotMatch(html, /href="\/\//);
  assert.doesNotMatch(html, /fonts\.googleapis|cdn\.|unpkg|jsdelivr/i);
});

test("hub-ui JS has no innerHTML usage and no external URLs", () => {
  for (const rel of ["public/src/hub-ui/main.js", "public/src/hub-ui/storage-safe.js"]) {
    const src = stripAllowedNamespaces(read(rel));
    assert.doesNotMatch(src, /\binnerHTML\b/, `${rel} must not use innerHTML`);
    assert.doesNotMatch(src, /https?:\/\//i, `${rel} must not contain external URLs`);
  }
});

test("launcher.css has balanced braces, RTL/LTR support, mobile media query, and reduced-motion", () => {
  const css = read("public/launcher.css");
  let balance = 0;
  for (const ch of css) {
    if (ch === "{") balance += 1;
    if (ch === "}") balance -= 1;
    assert.ok(balance >= 0, "CSS brace balance went negative");
  }
  assert.equal(balance, 0, "CSS braces should be balanced");
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /@media\s*\(max-width:\s*700px\)/);
  assert.match(css, /@media\s*\(max-width:\s*420px\)/);
  assert.doesNotMatch(css, /https?:\/\//i);
  assert.doesNotMatch(css, /@import/i);
  // RTL/LTR readiness: uses logical properties or direction-agnostic layout
  assert.match(css, /margin-inline-start|inline|direction|text-align:\s*inherit/i);
});

test("launcher local refs resolve to existing files", () => {
  const html = read("public/launcher.html");
  const refs = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 2);
  for (const ref of refs) {
    const rel = ref.replace(/^\.\//, "public/");
    assert.ok(exists(rel), `missing referenced file: ${ref} -> ${rel}`);
  }
});
