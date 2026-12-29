import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

function rawRequest({ port, method = "GET", path = "/", headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      method,
      path,
      headers
    }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8")
        });
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

test("LAN opt-in serves static GET/HEAD for non-loopback Host but keeps MCP/health loopback-only", async () => {
  const { startServer } = await import("../server.js");
  const server = await startServer({ port: 0, host: "127.0.0.1", lan: true });
  const { port } = server.address();
  try {
    const lanHost = `192.168.1.55:${port}`;

    const page = await rawRequest({ port, path: "/index.html", headers: { Host: lanHost } });
    assert.equal(page.status, 200);
    assert.match(page.body, /Mul-Yon/i);

    const head = await rawRequest({ port, method: "HEAD", path: "/index.html", headers: { Host: lanHost } });
    assert.equal(head.status, 200);

    const health = await rawRequest({ port, path: "/health", headers: { Host: lanHost } });
    assert.equal(health.status, 403);

    const mcp = await rawRequest({
      port,
      method: "POST",
      path: "/",
      headers: { Host: lanHost, "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })
    });
    assert.equal(mcp.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("default loopback mode still rejects non-loopback Host for static reads", async () => {
  const { startServer } = await import("../server.js");
  const server = await startServer({ port: 0, host: "127.0.0.1", lan: false });
  const { port } = server.address();
  try {
    const res = await rawRequest({ port, path: "/index.html", headers: { Host: `192.168.1.55:${port}` } });
    assert.equal(res.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
