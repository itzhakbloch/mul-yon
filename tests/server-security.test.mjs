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
const { startServer } = serverMod;

async function withServer(options, fn) {
  const prevWrite = process.env.ENABLE_MCP_WRITE;
  if (options && Object.prototype.hasOwnProperty.call(options, "envWrite")) {
    if (options.envWrite === undefined) delete process.env.ENABLE_MCP_WRITE;
    else process.env.ENABLE_MCP_WRITE = options.envWrite;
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

async function rawHttpRequest(port, requestText) {
  return await new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port }, () => {
      socket.write(requestText);
    });
    let data = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => { data += chunk; });
    socket.on("end", () => resolve(data));
    socket.on("error", reject);
    socket.setTimeout(3000, () => {
      socket.destroy();
      resolve(data);
    });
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
  fs.writeFileSync(path.join(tempPublic, "launcher.html"), "<!doctype html><h1>launcher</h1>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "index.html"), "<!doctype html><h1>ok</h1>", "utf8");
  fs.writeFileSync(path.join(tempPublic, "app.js"), "console.log('ok');", "utf8");
  t.after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, envWrite: undefined }, async ({ port, base }) => {
    // Normal static serving still works.
    const launcher = await fetch(`${base}/`);
    assert.equal(launcher.status, 200);
    const launcherText = await launcher.text();
    assert.match(launcherText, /launcher/);

    const home = await fetch(`${base}/?renderer=three`);
    assert.equal(home.status, 200);
    const homeText = await home.text();
    assert.match(homeText, /ok/);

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
  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, enableMcpWrite: true, envWrite: undefined }, async ({ base }) => {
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
      const res = await postJson(`${base}/`, rpcWriteFile(name, "nope", 100));
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.error.code, -32002, `expected write denied for ${name}`);
    }
    assert.equal(fs.existsSync(path.join(tempRoot, ".env")), false);
    assert.equal(fs.existsSync(path.join(tempRoot, "escape")), false);

    // Allowed safe target inside temp root only.
    const allowed = await postJson(`${base}/`, rpcWriteFile("notes.txt", "hello-safe", 200));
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

  await withServer({ rootDir: tempRoot, publicRoot: tempPublic, enableMcpWrite: true, envWrite: undefined }, async ({ base }) => {
    const blocked = [
      "server.js.",
      "server.js:$DATA",
      "notes.txt:ads",
      "SERVER~1.JS",
      "CON",
      "nul.txt",
    ];
    for (const name of blocked) {
      const res = await postJson(`${base}/`, rpcWriteFile(name, "nope", 500));
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.error?.code, -32002, `expected write denied for ${name}`);
    }
    // Ensure no blocked file was created in temp root.
    const entries = fs.readdirSync(tempRoot);
    assert.deepEqual(entries, ["public"]);
  });
});