import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const PLAY_HTML = path.resolve("public/games/play.html");

function readPlayHtml() {
  return fs.readFileSync(PLAY_HTML, "utf8");
}

test("play.html: iframe sandbox keeps scripts but not same-origin", () => {
  const html = readPlayHtml();
  const iframe = html.match(/<iframe\b[^>]*>/i);
  assert.ok(iframe, "play.html must contain an iframe");
  const sandbox = iframe[0].match(/sandbox\s*=\s*"([^"]*)"/i);
  assert.ok(sandbox, "iframe must declare a sandbox attribute");
  const tokens = sandbox[1].split(/\s+/).filter(Boolean);
  assert.ok(tokens.includes("allow-scripts"), "sandbox must allow scripts");
  assert.ok(!tokens.includes("allow-same-origin"), "sandbox must not allow same-origin");
});

test("play.html: declares a restrictive CSP that is valid in a meta tag", () => {
  const html = readPlayHtml();
  const meta = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i);
  assert.ok(meta, "play.html must declare a meta Content-Security-Policy");
  const csp = meta[1];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /style-src 'self'/);
  assert.match(csp, /connect-src 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /base-uri 'none'/);
  assert.match(csp, /frame-src 'self'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  // frame-ancestors is ignored in meta CSP; it is enforced by the server header.
  assert.doesNotMatch(csp, /frame-ancestors/);
  // The policy must precede the resources it governs.
  const metaIndex = html.indexOf("http-equiv=\"Content-Security-Policy\"");
  assert.ok(metaIndex < html.indexOf("<link rel=\"stylesheet\""), "meta CSP must precede the stylesheet");
  assert.ok(metaIndex < html.indexOf("<script"), "meta CSP must precede the script");
});

test("play.html: keeps the expected frame DOM contract", () => {
  const html = readPlayHtml();
  for (const id of ["game-frame", "frame-wrap", "host-status", "game-title", "restart-btn", "fullscreen-btn"]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  assert.match(html, /src="\.\/play-host\.js"/);
});
