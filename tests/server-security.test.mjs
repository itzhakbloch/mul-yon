import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { once } from "node:events";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const serverMod = require("../server.js");
const {
  startServer,
  parseHostHeader,
  isLoopbackHostHeader,
  isLoopbackPeerAddress,
  isForbiddenWriteName,
  isWindowsReservedBasename,
  resolveWriteTarget,
  APP_SHELL_CSP,
  GAMES_CSP,
  securityHeadersForPath,
} = serverMod;

async function withServer(options, fn) {
  const prevWrite = process.env.ENABLE_MCP_WRITE;
  const prevToken = process.env.MULYON_MCP_TOKEN;
  if (options && Object.prototype.hasOwnProperty.call(options, "envWrite")) {
    if (options.envWrite === undefined) delete process.env.ENABLE_MCP_WRITE;
    else process.env.ENABLE_MCP_WRITE = options.envWrite;
  }
  if (options && Object.prototype.hasOwnProperty.call(options, "envToken")) {
    if (options.envToken === undefined) delete process.env.MULYON_MCP_TOKEN;
    else process.env.MULYON_MCP_TOKEN = options.envToken;
  } else if (options && Object.prototype.hasOwnProperty.call(options, "envWrite")) {
    // Keep tests deterministic when toggling write mode.
    delete process.env.MULYON_MCP_TOKEN;
  }
  const srv = await startServer({ host: "127.0.0.1", port: 0, ...options });
  const { port } = srv.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    return await fn({ srv, port, base });
  } finally {
    await new Promise((resolve) => srv.close(resolve));
    if (prevWrite === undefined) delete process.env.ENABLE_MCP_WRITE;
    else process.env.ENABLE_MCP_WRITE = prevWrite;
    if (prevToken === undefined) delete process.env.MULYON_MCP_TOKEN;
    else process.env.MULYON_MCP_TOKEN = prevToken;
  }
}

async function postJson(url, body, headers = {}) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function rpcWriteFile(name, content, id = 1) {
  return { jsonrpc: "2.0", id, method: "tools/call", params: { name: "write_file", arguments: { filename: name, content } } };
}

async function rawHttpRequest(port, requestText, options = {}) {
  return await new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port }, () => {
      socket.write(requestText);
      if (options.endAfterWrite) socket.end();
    });
    let data = "";
    let settled = false;
    let timer = null;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      socket.destroy();
      settle(value);
    };
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => { data += chunk; });
    socket.on("end", () => finish(resolve, data));
    socket.on("error", (err) => {
      if (options.resolveOnError) finish(resolve, data);
      else finish(reject, err);
    });
    timer = setTimeout(() => finish(resolve, data), 3000);
  });
}

function statusFromRawHttp(raw) {
  const m = raw.match(/^HTTP\/1\.1\s+(\d+)/);
  return m ? Number(m[1]) : 0;
}

function headerFromRawHttp(raw, name) {
  const re = new RegExp(`^${name}:\\s*(.+)$`, "mi");
  const m = raw.match(re);
  return m ? m[1].trim() : null;
}

test("server-security: CORS, Host, MCP write protections, static traversal, and headers", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-sec-"));
  const tempPublic = path.join(tempRoot, "public");
  fs.mkdirSync(tempPublic, { recursive: true });
  fs.writeFileSync(path.join(tempPublic, "launcher.html"), "<!doctype html><a href=\"./index.html\">hub</a>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "index.html"), "<!doctype html><h1>hub</h1>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "brooklyn.html"), "<!doctype html><h1>brooklyn-world</h1>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "app.js"), "console.log('ok');", "utf8");
  t.after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, envWrite: undefined }, async ({ port, base }) => {
    // Root serves the Hub directly. Bare ?renderer= is a rendering hint (not a
    // world deep link) and must not redirect the Hub back to Brooklyn.
    const hub = await fetch(`${base}/`);
    assert.equal(hub.status, 200);
    const hubText = await hub.text();
    assert.match(hubText, /hub/);

    const bareRenderer = await fetch(`${base}/?renderer=webgl1`);
    assert.equal(bareRenderer.status, 200);
    const bareRendererText = await bareRenderer.text();
    assert.match(bareRendererText, /hub/);
    assert.doesNotMatch(bareRendererText, /brooklyn-world/);

    // Explicit legacy world deep links still load Brooklyn.
    const home = await fetch(`${base}/?world=atlantic-ave&renderer=webgl1`);
    assert.equal(home.status, 200);
    const homeText = await home.text();
    assert.match(homeText, /brooklyn-world/);

    const index = await fetch(`${base}/index.html`);
    assert.equal(index.status, 200);
    assert.equal(index.headers.get("x-content-type-options"), "nosniff");
    assert.equal(index.headers.get("referrer-policy"), "no-referrer");
    assert.equal(index.headers.get("x-frame-options"), "DENY");

    // Loopback origin is allowed (exact origin, no wildcard).
    const sameOrigin = await postJson(`${base}/`, { jsonrpc: "2.0", id: 99, method: "tools/list", params: {} }, {
      Origin: `http://127.0.0.1:${port}`,
    });
    assert.equal(sameOrigin.status, 200);
    assert.equal(sameOrigin.headers.get("access-control-allow-origin"), `http://127.0.0.1:${port}`);

    // Cross-origin POST is rejected and no wildcard ACAO header is returned.
    const crossOrigin = await postJson(`${base}/`, { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }, {
      Origin: "https://evil.example",
    });
    assert.equal(crossOrigin.status, 403);
    assert.equal(crossOrigin.headers.get("access-control-allow-origin"), null);
    const crossText = await crossOrigin.text();
    assert.doesNotMatch(crossText, /E:\\|\\mul-yon|stack/i);

    // Spoofed DNS-rebinding Host header is rejected.
    const rebinding = await rawHttpRequest(port, [
      "POST / HTTP/1.1",
      `Host: evil.example:${port}`,
      "Content-Type: application/json",
      "Content-Length: 58",
      "Connection: close",
      "",
      "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\",\"params\":{}}",
    ].join("\r\n"));
    assert.equal(statusFromRawHttp(rebinding), 403);
    assert.equal(headerFromRawHttp(rebinding, "Access-Control-Allow-Origin"), null);

    // write_file is disabled by default.
    const writeDisabled = await postJson(`${base}/`, rpcWriteFile("notes.txt", "hello"));
    assert.equal(writeDisabled.status, 200);
    const writeDisabledBody = await writeDisabled.json();
    assert.equal(writeDisabledBody.error.code, -32001);
    assert.match(writeDisabledBody.error.message, /disabled by default/i);
    assert.equal(fs.existsSync(path.join(tempRoot, "notes.txt")), false);

    // URL-encoded traversal / malformed path requests are rejected safely.
    const traversal1 = await rawHttpRequest(port, [
      "GET /%2e%2e/server.js HTTP/1.1",
      `Host: 127.0.0.1:${port}`,
      "Connection: close",
      "",
      "",
    ].join("\r\n"));
    assert.equal(statusFromRawHttp(traversal1), 403);

    const traversal2 = await rawHttpRequest(port, [
      "GET /%5c..%5cpackage.json HTTP/1.1",
      `Host: 127.0.0.1:${port}`,
      "Connection: close",
      "",
      "",
    ].join("\r\n"));
    assert.equal(statusFromRawHttp(traversal2), 403);

    const nullByte = await rawHttpRequest(port, [
      "GET /index.html%00.js HTTP/1.1",
      `Host: 127.0.0.1:${port}`,
      "Connection: close",
      "",
      "",
    ].join("\r\n"));
    assert.equal(statusFromRawHttp(nullByte), 403);

    const malformed = await rawHttpRequest(port, [
      "GET /%zz HTTP/1.1",
      `Host: 127.0.0.1:${port}`,
      "Connection: close",
      "",
      "",
    ].join("\r\n"));
    assert.equal(statusFromRawHttp(malformed), 400);
  });

  // Enabled mode: only permitted target is writable; dangerous targets and bad requests are rejected.
  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, enableMcpWrite: true, mcpWriteToken: "test-mcp-token", envWrite: undefined }, async ({ base }) => {
    const auth = { Authorization: "Bearer test-mcp-token" };
    const badContentType = await fetch(`${base}/`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(rpcWriteFile("notes.txt", "hello")),
    });
    assert.equal(badContentType.status, 415);

    const oversized = await fetch(`${base}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{" + "\"a\":\"" + "x".repeat(300000) + "\"}",
    });
    assert.equal(oversized.status, 413);

    const denyCases = ["server.js", "package.json", ".env", "../escape", "..\\escape", ".gitignore"];
    for (const name of denyCases) {
      const res = await postJson(`${base}/`, rpcWriteFile(name, "nope", 100), auth);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.error.code, -32002, `expected write denied for ${name}`);
    }
    assert.equal(fs.existsSync(path.join(tempRoot, ".env")), false);
    assert.equal(fs.existsSync(path.join(tempRoot, "escape")), false);

    // Allowed safe target inside temp root only.
    const allowed = await postJson(`${base}/`, rpcWriteFile("notes.txt", "hello-safe", 200), auth);
    assert.equal(allowed.status, 200);
    const allowedBody = await allowed.json();
    assert.equal(allowedBody.error, undefined);
    assert.equal(allowedBody.result.isError, false);
    assert.equal(fs.readFileSync(path.join(tempRoot, "notes.txt"), "utf8"), "hello-safe");
    assert.equal(fs.existsSync(path.resolve(process.cwd(), "notes.txt")), false);
  });
});

test("server-security follow-up: non-string method is rejected safely and Windows filename bypasses are blocked", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-sec-followup-"));
  const tempPublic = path.join(tempRoot, "public");
  fs.mkdirSync(tempPublic, { recursive: true });
  fs.writeFileSync(path.join(tempPublic, "launcher.html"), "<!doctype html><h1>launcher</h1>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "index.html"), "<!doctype html><h1>ok</h1>", "utf8");
  t.after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, envWrite: undefined }, async ({ base }) => {
    // Non-string method must not crash server; should return safe JSON-RPC error.
    const badMethod = await postJson(`${base}/`, { jsonrpc: "2.0", id: 1, method: 123 });
    assert.equal(badMethod.status, 200);
    const badMethodBody = await badMethod.json();
    assert.equal(badMethodBody.jsonrpc, "2.0");
    assert.equal(badMethodBody.id, 1);
    assert.equal(badMethodBody.error.code, -32600);
    assert.equal(typeof badMethodBody.error.message, "string");

    // Server remains alive after malformed method input.
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const healthBody = await health.json();
    assert.equal(healthBody.status, "mcp-ready");
  });

  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, enableMcpWrite: true, mcpWriteToken: "test-mcp-token", envWrite: undefined }, async ({ base }) => {
    const auth = { Authorization: "Bearer test-mcp-token" };
    const blocked = [
      "server.js.",
      "server.js:$DATA",
      "notes.txt:ads",
      "SERVER~1.JS",
      "CON",
      "nul.txt",
    ];
    for (const name of blocked) {
      const res = await postJson(`${base}/`, rpcWriteFile(name, "nope", 500), auth);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.error?.code, -32002, `expected write denied for ${name}`);
    }
    // Ensure no blocked file was created in temp root.
    const entries = fs.readdirSync(tempRoot);
    assert.deepEqual(entries, ["public"]);
  });
});

test("server-security: parseHostHeader and isLoopbackHostHeader unit behavior", () => {
  assert.deepEqual(parseHostHeader("127.0.0.1:3456"), { host: "127.0.0.1", port: "3456" });
  assert.deepEqual(parseHostHeader("LOCALHOST:3456"), { host: "localhost", port: "3456" });
  assert.deepEqual(parseHostHeader("[::1]:3456"), { host: "[::1]", port: "3456" });
  assert.deepEqual(parseHostHeader("[::1]"), { host: "[::1]", port: "" });
  assert.deepEqual(parseHostHeader("localhost"), { host: "localhost", port: "" });
  for (const bad of ["", "   ", "a/b", "a\\b", "user@host", "[::1", "127.0.0.1:abc", "x".repeat(257), null, 42]) {
    assert.equal(parseHostHeader(bad), null, `expected null for ${String(bad)}`);
  }

  assert.equal(isLoopbackHostHeader("127.0.0.1:3456", 3456), true);
  assert.equal(isLoopbackHostHeader("localhost:3456", 3456), true);
  assert.equal(isLoopbackHostHeader("[::1]:3456", 3456), true);
  assert.equal(isLoopbackHostHeader("127.0.0.1:3457", 3456), false);
  assert.equal(isLoopbackHostHeader("127.0.0.1", 3456), false);
  assert.equal(isLoopbackHostHeader("evil.example:3456", 3456), false);
  assert.equal(isLoopbackHostHeader("127.0.0.1:99999", 99999), false);
});

test("server-security: write-name guards and resolveWriteTarget", (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-write-"));
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

  for (const name of ["server.js", "package.json", ".env", ".gitignore", "a/b", "a\\b", "CON", "nul.txt", "name.", " name", "a:b", "a~1", "", "..", null]) {
    assert.equal(isForbiddenWriteName(name), true, `expected forbidden: ${String(name)}`);
  }
  for (const name of ["notes.txt", "my-file.md", "con-artist.txt", "console.log"]) {
    assert.equal(isForbiddenWriteName(name), false, `expected allowed: ${name}`);
  }

  assert.equal(isWindowsReservedBasename("CON"), true);
  assert.equal(isWindowsReservedBasename("nul.tar.gz"), true);
  assert.equal(isWindowsReservedBasename("COM1.txt"), true);
  assert.equal(isWindowsReservedBasename("com10"), false);
  assert.equal(isWindowsReservedBasename("console.log"), false);

  const ok = resolveWriteTarget("notes.txt", tempRoot);
  assert.equal(ok.ok, true);
  assert.equal(ok.safeName, "notes.txt");
  assert.equal(path.dirname(ok.target), path.resolve(tempRoot));

  for (const name of ["../escape", "..\\escape", "sub/notes.txt", ".env", "server.js", "CON", ".", ".."]) {
    const res = resolveWriteTarget(name, tempRoot);
    assert.equal(res.ok, false, `expected write target rejected: ${name}`);
    assert.equal(res.status, 403);
  }
});

test("server-security: serveStatic HEAD, 404, and path-scoped XFO/CSP headers", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-static-"));
  const tempPublic = path.join(tempRoot, "public");
  fs.mkdirSync(path.join(tempPublic, "games"), { recursive: true });
  fs.writeFileSync(path.join(tempPublic, "index.html"), "<!doctype html><h1>ok</h1>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "launcher.html"), "<!doctype html><h1>launcher</h1>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "games", "game.html"), "<!doctype html><h1>game</h1>", "utf8");
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, envWrite: undefined }, async ({ base }) => {
    const head = await fetch(`${base}/index.html`, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    assert.equal(head.headers.get("x-frame-options"), "DENY");
    assert.equal(head.headers.get("content-security-policy"), APP_SHELL_CSP);
    assert.match(head.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    // Embedded GLB textures load through ImageBitmapLoader's fetch() of a
    // blob: object URL, so the app shell must allow blob: in connect-src.
    assert.match(head.headers.get("content-security-policy"), /connect-src 'self' blob:/);
    assert.match(APP_SHELL_CSP, /connect-src 'self' blob:/);

    const missing = await fetch(`${base}/missing.html`);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("x-frame-options"), "DENY");
    assert.equal(missing.headers.get("content-security-policy"), APP_SHELL_CSP);

    const game = await fetch(`${base}/games/game.html`);
    assert.equal(game.status, 200);
    assert.equal(game.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(game.headers.get("content-security-policy"), GAMES_CSP);
    assert.match(game.headers.get("content-security-policy"), /frame-ancestors 'self'/);
    assert.match(game.headers.get("content-security-policy"), /connect-src 'none'/);
    // The app-shell blob: allowance must never leak into the games sandbox.
    assert.doesNotMatch(game.headers.get("content-security-policy"), /blob:/);
    assert.doesNotMatch(GAMES_CSP, /blob:/);
    assert.doesNotMatch(game.headers.get("content-security-policy"), /unsafe-inline/);

    const missingGame = await fetch(`${base}/games/missing.html`);
    assert.equal(missingGame.status, 404);
    assert.equal(missingGame.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(missingGame.headers.get("content-security-policy"), GAMES_CSP);

    fs.mkdirSync(path.join(tempPublic, "games", "night-run-3d"), { recursive: true });
    fs.writeFileSync(path.join(tempPublic, "games", "night-run-3d", "index.html"), "<!doctype html><title>nr</title>\n", "utf8");
    const nightRun = await fetch(`${base}/games/night-run-3d/index.html`);
    assert.equal(nightRun.status, 200);
    assert.equal(nightRun.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.match(nightRun.headers.get("content-security-policy"), /connect-src 'self' blob:/);
    assert.match(nightRun.headers.get("content-security-policy"), /'sha256-HViJrJLPXxeBaqpr\+pEKm9Zu4dWzv3\/YB1oqU7wnYQk='/);
    assert.doesNotMatch(GAMES_CSP, /blob:/);

    // Percent-encoded /games/ paths must never fall back to APP_SHELL_CSP.
    fs.writeFileSync(path.join(tempPublic, "games", "night-run-3d", "game.js"), "console.log('nr');", "utf8");
    const encodedGame = await fetch(`${base}/%67ames/game.html`);
    assert.equal(encodedGame.status, 200);
    assert.equal(encodedGame.headers.get("content-security-policy"), GAMES_CSP);

    const encodedNightRun = await fetch(`${base}/%67ames/night-run-3d/game.js`);
    assert.equal(encodedNightRun.status, 200);
    assert.match(encodedNightRun.headers.get("content-security-policy"), /'sha256-HViJrJLPXxeBaqpr\+pEKm9Zu4dWzv3\/YB1oqU7wnYQk='/);

    const encodedNightRunDir = await fetch(`${base}/%67ames/night-run-3d/`);
    const encodedDirCsp = encodedNightRunDir.headers.get("content-security-policy");
    assert.ok(encodedDirCsp, "expected CSP header on encoded night-run-3d directory URL");
    assert.match(encodedDirCsp, /'sha256-HViJrJLPXxeBaqpr\+pEKm9Zu4dWzv3\/YB1oqU7wnYQk='/);
    assert.notEqual(encodedDirCsp, APP_SHELL_CSP);
  });
});

test("server-security: securityHeadersForPath decodes/normalizes paths and fails closed on bad encoding", () => {
  assert.equal(securityHeadersForPath("/%67ames/game.html")["Content-Security-Policy"], GAMES_CSP);
  const nightRunCsp = securityHeadersForPath("/games/night-run-3d/index.html")["Content-Security-Policy"];
  assert.notEqual(nightRunCsp, APP_SHELL_CSP);
  assert.notEqual(nightRunCsp, GAMES_CSP);
  assert.equal(securityHeadersForPath("//games//night-run-3d/index.html")["Content-Security-Policy"], nightRunCsp);
  assert.equal(securityHeadersForPath("/%2fgames/night-run-3d/game.js")["Content-Security-Policy"], securityHeadersForPath("/games/night-run-3d/game.js")["Content-Security-Policy"]);
  assert.equal(securityHeadersForPath("/x/../games/game.html")["Content-Security-Policy"], GAMES_CSP);
  // Malformed percent-encoding fails closed to GAMES_CSP (stricter than APP_SHELL_CSP), never APP_SHELL_CSP.
  assert.equal(securityHeadersForPath("/%E0%A4%A")["Content-Security-Policy"], GAMES_CSP);
  assert.equal(securityHeadersForPath("/games/night-run-3d/bad%zz")["Content-Security-Policy"], GAMES_CSP);
  assert.equal(securityHeadersForPath("/index.html")["Content-Security-Policy"], APP_SHELL_CSP);
});

test("server-security: CSP inline-source audit matches entry pages", () => {
  // These pages are why the app-shell policy keeps 'unsafe-inline'.
  const brooklynHtml = fs.readFileSync(path.resolve("public/brooklyn.html"), "utf8");
  assert.match(brooklynHtml, /<script type="importmap">/);
  const texturePreview = fs.readFileSync(path.resolve("public/texture-preview.html"), "utf8");
  assert.match(texturePreview, /<style>/);
  assert.match(texturePreview, /<script type="module">/);

  // Games (and play.html) use external scripts/styles only, so the stricter
  // games policy can drop inline sources entirely.
  for (const name of ["play.html", "grid-viper.html", "neon-alley.html", "court-rally.html", "signal-bastion.html", "harbor-tiles.html"]) {
    const html = fs.readFileSync(path.resolve("public/games", name), "utf8");
    assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)[^>]*>/i, `${name} should not rely on inline scripts`);
    assert.doesNotMatch(html, /<style\b/i, `${name} should not rely on inline styles`);
  }
});

test("server-security: aborted POST settles with 400 instead of hanging", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-abort-"));
  const tempPublic = path.join(tempRoot, "public");
  fs.mkdirSync(tempPublic, { recursive: true });
  fs.writeFileSync(path.join(tempPublic, "index.html"), "<!doctype html><h1>ok</h1>", "utf8");
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, envWrite: undefined }, async ({ port, base }) => {
    const raw = await rawHttpRequest(port, [
      "POST / HTTP/1.1",
      `Host: 127.0.0.1:${port}`,
      "Content-Type: application/json",
      "Content-Length: 100",
      "Connection: close",
      "",
      "{\"jsonrpc\":\"2.0\",",
    ].join("\r\n"), { endAfterWrite: true, resolveOnError: true });
    assert.equal(statusFromRawHttp(raw), 400, `expected 400, got: ${JSON.stringify(raw)}`);

    // Server is still healthy after the aborted request.
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
  });
});
test("server-security: loopback peer gate blocks spoofed Host from non-loopback peer on privileged/MCP routes", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-peer-"));
  const tempPublic = path.join(tempRoot, "public");
  fs.mkdirSync(tempPublic, { recursive: true });
  fs.writeFileSync(path.join(tempPublic, "index.html"), "<!doctype html><h1>ok</h1>", "utf8");
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

  assert.equal(isLoopbackPeerAddress("127.0.0.1"), true);
  assert.equal(isLoopbackPeerAddress("::1"), true);
  assert.equal(isLoopbackPeerAddress("::ffff:127.0.0.1"), true);
  assert.equal(isLoopbackPeerAddress("192.168.1.55"), false);
  assert.equal(isLoopbackPeerAddress("10.0.0.5"), false);
  assert.equal(isLoopbackPeerAddress("::ffff:192.168.1.55"), false);
  assert.equal(isLoopbackPeerAddress(""), false);
  assert.equal(isLoopbackPeerAddress(null), false);

  const srv = serverMod.createAppServer({ rootDir: tempRoot, publicRoot: tempPublic, port: 3456, lan: true });
  const handler = srv.listeners("request")[0];

  function invoke({ method, url, headers, remoteAddress, body }) {
    return new Promise((resolve) => {
      const { PassThrough } = require("node:stream");
      const req = new PassThrough();
      req.method = method;
      req.url = url;
      req.headers = headers;
      req.socket = { remoteAddress };
      const resHeaders = {};
      let out = "";
      const res = {
        headersSent: false,
        setHeader(k, v) { resHeaders[String(k).toLowerCase()] = v; },
        writeHead(status, h = {}) { this.statusCode = status; this.headersSent = true; Object.entries(h).forEach(([k, v]) => { resHeaders[String(k).toLowerCase()] = v; }); },
        end(chunk = "") { out += String(chunk); resolve({ status: this.statusCode || 0, headers: resHeaders, body: out }); }
      };
      Promise.resolve(handler(req, res)).catch((err) => resolve({ status: 500, headers: {}, body: String(err) }));
      if (body !== undefined) req.end(body);
      else req.end();
    });
  }

  // Spoofed loopback Host from a non-loopback peer MUST be rejected for privileged/MCP routes.
  const spoofedHost = { host: "127.0.0.1:3456", origin: "http://127.0.0.1:3456" };
  const post = await invoke({ method: "POST", url: "/", headers: { ...spoofedHost, "content-type": "application/json", "content-length": "2" }, remoteAddress: "192.168.1.55", body: "{}" });
  assert.equal(post.status, 403);

  const health = await invoke({ method: "GET", url: "/health", headers: spoofedHost, remoteAddress: "192.168.1.55" });
  assert.equal(health.status, 403);

  const mcpPath = await invoke({ method: "GET", url: "/mcp", headers: spoofedHost, remoteAddress: "192.168.1.55" });
  assert.equal(mcpPath.status, 403);

  const del = await invoke({ method: "DELETE", url: "/", headers: spoofedHost, remoteAddress: "192.168.1.55" });
  assert.equal(del.status, 403);

  // Real loopback peer still works.
  const okHealth = await invoke({ method: "GET", url: "/health", headers: spoofedHost, remoteAddress: "127.0.0.1" });
  assert.equal(okHealth.status, 200);
});

test("server-security: MCP write requires configured token and valid bearer", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mul-yon-mcp-token-"));
  const tempPublic = path.join(tempRoot, "public");
  fs.mkdirSync(tempPublic, { recursive: true });
  fs.writeFileSync(path.join(tempPublic, "index.html"), "<!doctype html><h1>ok</h1>", "utf8");
  t.after(() => fs.rmSync(tempRoot, { recursive: true, force: true }));

  // ENABLE_MCP_WRITE=1 but missing token => fail closed on write call.
  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, envWrite: "1", envToken: undefined }, async ({ base }) => {
    const res = await postJson(base + "/", rpcWriteFile("notes.txt", "hello", 1));
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.match(body.error.message, /MULYON_MCP_TOKEN/);
    assert.equal(fs.existsSync(path.join(tempRoot, "notes.txt")), false);

    // Read-only MCP calls still work.
    const list = await postJson(base + "/", { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    assert.equal(list.status, 200);
  });

  // Enabled with token: wrong token rejected, correct token accepted.
  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, enableMcpWrite: true, mcpWriteToken: "secret-token", envWrite: undefined }, async ({ base }) => {
    const wrong = await postJson(base + "/", rpcWriteFile("notes.txt", "nope", 1), { Authorization: "Bearer wrong" });
    assert.equal(wrong.status, 403);
    const wrongBody = await wrong.json();
    assert.match(wrongBody.error.message, /unauthorized/i);
    assert.equal(fs.existsSync(path.join(tempRoot, "notes.txt")), false);

    const missing = await postJson(base + "/", rpcWriteFile("notes.txt", "nope", 2));
    assert.equal(missing.status, 403);

    const ok = await postJson(base + "/", rpcWriteFile("notes.txt", "hello-safe", 3), { Authorization: "Bearer secret-token" });
    assert.equal(ok.status, 200);
    const okBody = await ok.json();
    assert.equal(okBody.result.isError, false);
    assert.equal(fs.readFileSync(path.join(tempRoot, "notes.txt"), "utf8"), "hello-safe");
  });
});
