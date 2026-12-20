const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { getContentType } = require("./server-content-types.js");

const ROOT = __dirname;
const PUBLIC_ROOT = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 3456);

const TOOLS = [
  {
    name: "write_file",
    description: `Create or overwrite a text or code file inside ${ROOT}`,
    inputSchema: {
      type: "object",
      properties: {
        filename: { type: "string", description: "File name, e.g. index.html or notes.txt" },
        content: { type: "string", description: "Text or code to write into the file" }
      },
      required: ["filename", "content"]
    }
  }
];

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Accept, Mcp-Session-Id, Last-Event-ID, Authorization"
  );
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
  if (req.headers["access-control-request-private-network"] === "true") {
    res.setHeader("Access-Control-Allow-Private-Network", "true");
  }
}

function handleRpc(msg, sessionId) {
  if (!msg || typeof msg !== "object" || !msg.method) {
    return null;
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const id = hasId ? msg.id : null;
  const method = msg.method;

  if (method === "notifications/initialized" || method.startsWith("notifications/")) {
    return null;
  }

  if (method === "initialize") {
    if (!hasId) return null;
    const requestedVersion = (msg.params && msg.params.protocolVersion) || "2024-11-05";
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: requestedVersion,
        capabilities: {
          tools: { listChanged: false }
        },
        serverInfo: {
          name: "local-mulyon-files",
          version: "1.0.0"
        }
      }
    };
  }

  if (method === "tools/list") {
    if (!hasId) return null;
    return {
      jsonrpc: "2.0",
      id,
      result: { tools: TOOLS }
    };
  }

  if (method === "tools/call") {
    if (!hasId) return null;
    const params = msg.params || {};
    const args = params.arguments || {};
    if (params.name === "write_file") {
      try {
        const safeName = path.basename(String(args.filename || "output.txt"));
        const target = path.join(ROOT, safeName);
        fs.writeFileSync(target, String(args.content ?? ""), "utf8");
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Saved file to ${target}` }],
            isError: false
          }
        };
      } catch (err) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Error: ${err.message}` }],
            isError: true
          }
        };
      }
    }
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unknown tool: ${params.name}` }
    };
  }

  if (!hasId) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` }
  };
}

function serveStatic(req, res) {
  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch (err) {
    res.writeHead(400);
    return res.end("Bad request");
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch (err) {
    res.writeHead(400);
    return res.end("Bad request");
  }

  let relativePath;
  if (pathname === "/") {
    const hasWorldDeepLink = url.searchParams.has("renderer")
      || url.searchParams.has("engine")
      || url.searchParams.has("brooklyn")
      || url.searchParams.has("world");
    relativePath = hasWorldDeepLink ? "index.html" : "launcher.html";
  } else {
    relativePath = pathname.replace(/^\/+/, "");
  }
  const filePath = path.resolve(PUBLIC_ROOT, relativePath);
  if (filePath !== PUBLIC_ROOT && !filePath.startsWith(PUBLIC_ROOT + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (err, contents) => {
    if (err) {
      if (err.code === "ENOENT" || err.code === "EISDIR") {
        res.writeHead(404);
        return res.end("Not found");
      }
      console.error(`Unable to serve ${filePath}:`, err);
      res.writeHead(500);
      return res.end("Internal server error");
    }

    res.writeHead(200, {
      "Content-Type": getContentType(filePath),
      "Cache-Control": "no-cache"
    });
    if (req.method === "HEAD") return res.end();
    res.end(contents);
  });
}

const server = http.createServer((req, res) => {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === "DELETE") {
    res.writeHead(200);
    return res.end();
  }

  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ status: "mcp-ready", project: "Mul-Yon" }));
  }

  if (req.method === "GET" || req.method === "HEAD") {
    return serveStatic(req, res);
  }

  if (req.method === "POST") {
    let body = "";
    req.on("data", chunk => (body += chunk));
    req.on("end", () => {
      let sessionId = req.headers["mcp-session-id"];
      try {
        const parsed = JSON.parse(body);
        const isInit =
          (!Array.isArray(parsed) && parsed && parsed.method === "initialize") ||
          (Array.isArray(parsed) && parsed.some(m => m && m.method === "initialize"));

        if (isInit && !sessionId) {
          sessionId = crypto.randomUUID();
        }
        if (sessionId) {
          res.setHeader("Mcp-Session-Id", sessionId);
        }

        if (Array.isArray(parsed)) {
          const responses = [];
          for (const item of parsed) {
            const r = handleRpc(item, sessionId);
            if (r) responses.push(r);
          }
          if (responses.length === 0) {
            res.writeHead(202);
            return res.end();
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify(responses));
        }

        const single = handleRpc(parsed, sessionId);
        if (!single) {
          res.writeHead(202);
          return res.end();
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(single));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: "Parse error" }
          })
        );
      }
    });
    return;
  }

  res.writeHead(405);
  res.end();
});

server.listen(PORT, "127.0.0.1", () => {
  const { port } = server.address();
  console.log(`MCP streamable_http server listening on http://127.0.0.1:${port}`);
});
