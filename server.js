const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { getContentType } = require("./server-content-types.js");

const ROOT = __dirname;
const PUBLIC_ROOT = path.join(ROOT, "public");
const DEFAULT_PORT = Number(process.env.PORT || 3456);
const WORLD_AUDIO_ROUTES = Object.freeze({
  "/api/world-audio/brooklyn-1984/piano": path.join(
    PUBLIC_ROOT,
    "worlds",
    "packages",
    "brooklyn-1984",
    "assets",
    "audio",
    "Audio_006.mp3"
  ),
});
const MAX_RPC_BODY_BYTES = 256 * 1024;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_HEADERS_TIMEOUT_MS = 10_000;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const FORBIDDEN_WRITE_BASENAMES = new Set([
  "server.js",
  "server-content-types.js",
  "package.json",
  "package-lock.json",
]);

const WINDOWS_RESERVED_DEVICE_NAMES = new Set([
  "con", "prn", "aux", "nul",
  "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9",
  "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
]);

function isWindowsReservedBasename(name) {
  const core = String(name).replace(/[. ]+$/g, "");
  const first = core.split(".", 1)[0].toLowerCase();
  return WINDOWS_RESERVED_DEVICE_NAMES.has(first);
}

// App-shell CSP. `script-src`/`style-src` keep 'unsafe-inline' because
// public/brooklyn.html ships an inline import map and public/texture-preview.html
// ships an inline <style> plus an inline module script. The main goal here is
// blocking all off-origin loads and connections while those local pages keep
// working.
const APP_SHELL_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  // blob: is required for embedded GLB textures: GLTFLoader turns bufferView
  // image data into an object URL, and ImageBitmapLoader fetches it (connect-src),
  // not just <img> (img-src, which already allows blob:).
  "connect-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

// Standalone games (and the sandboxed play.html host) use only external local
// scripts/styles, so they get a stricter policy with no inline sources and no
// network access at all. frame-ancestors 'self' mirrors X-Frame-Options:
// SAMEORIGIN so play.html may embed a game.
const GAMES_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

// Standalone GLB-backed 3D game: HTTP CSP is scoped to this route so its inline
// importmap hash and local blob: GLB texture decodes are permitted while
// GAMES_CSP stays unchanged for play.html and every existing 2D/procedural game.
const NIGHT_RUN_CSP = [
  "default-src 'self'",
  "script-src 'self' 'sha256-HViJrJLPXxeBaqpr+pEKm9Zu4dWzv3/YB1oqU7wnYQk='",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

const SECURITY_HEADERS = Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": APP_SHELL_CSP,
});

const GAMES_SECURITY_HEADERS = Object.freeze({
  ...SECURITY_HEADERS,
  "X-Frame-Options": "SAMEORIGIN",
  "Content-Security-Policy": GAMES_CSP,
});

const NIGHT_RUN_SECURITY_HEADERS = Object.freeze({
  ...GAMES_SECURITY_HEADERS,
  "Content-Security-Policy": NIGHT_RUN_CSP,
});

function normalizeSecurityPathname(pathname) {
  const raw = typeof pathname === "string" ? pathname : "/";
  const decoded = decodePathname(raw);
  if (!decoded.ok) {
    // Malformed percent-encoding: fail closed to restrictive games policy.
    return "/games/__invalid__";
  }
  // Normalize backslashes, repeated slashes, and dot segments so encoded paths
  // like /%67ames/, //games//night-run-3d/, or /x/../games/ match what is served.
  const segments = [];
  for (const seg of decoded.value.replace(/\\+/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      segments.pop();
      continue;
    }
    segments.push(seg);
  }
  const joined = `/${segments.join("/")}`;
  return decoded.value.endsWith("/") && joined !== "/" ? `${joined}/` : joined;
}

function securityHeadersForPath(pathname) {
  const lower = normalizeSecurityPathname(pathname).toLowerCase();
  if (lower === "/games/night-run-3d" || lower.startsWith("/games/night-run-3d/")) {
    return NIGHT_RUN_SECURITY_HEADERS;
  }
  return lower === "/games" || lower.startsWith("/games/") ? GAMES_SECURITY_HEADERS : SECURITY_HEADERS;
}

function applySecurityHeaders(res, pathname) {
  for (const [name, value] of Object.entries(securityHeadersForPath(pathname))) {
    res.setHeader(name, value);
  }
}

function getRawPathname(url) {
  const raw = typeof url === "string" ? url : "/";
  const queryIndex = raw.indexOf("?");
  return queryIndex === -1 ? raw : raw.slice(0, queryIndex);
}

function parseHostHeader(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || raw.length > 256) return null;
  if (raw.includes("/") || raw.includes("\\") || raw.includes("@")) return null;
  if (raw.startsWith("[")) {
    const end = raw.indexOf("]");
    if (end === -1) return null;
    const host = raw.slice(0, end + 1).toLowerCase();
    const rest = raw.slice(end + 1);
    if (rest === "") return { host, port: "" };
    if (!/^:\d{1,5}$/.test(rest)) return null;
    return { host, port: rest.slice(1) };
  }
  const colon = raw.lastIndexOf(":");
  if (colon === -1) return { host: raw.toLowerCase(), port: "" };
  const host = raw.slice(0, colon).toLowerCase();
  const port = raw.slice(colon + 1);
  if (!/^\d{1,5}$/.test(port)) return null;
  if (host.includes(":")) return null;
  return { host, port };
}

function isLoopbackHostHeader(hostHeader, expectedPort) {
  const parsed = parseHostHeader(hostHeader);
  if (!parsed || !LOOPBACK_HOSTS.has(parsed.host)) return false;
  if (!parsed.port) return false;
  const portNum = Number(parsed.port);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return false;
  return portNum === Number(expectedPort);
}

function isLoopbackPeerAddress(remoteAddress) {
  if (typeof remoteAddress !== "string" || !remoteAddress) return false;
  const addr = remoteAddress.trim().toLowerCase();
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

function getLoopbackOrigin(originHeader, expectedPort) {
  if (typeof originHeader !== "string" || !originHeader) return null;
  let url;
  try {
    url = new URL(originHeader);
  } catch {
    return null;
  }
  if (url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;
  const hostname = url.hostname.toLowerCase();
  const isLoopback = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  if (!isLoopback) return null;
  const port = url.port ? Number(url.port) : 80;
  if (port !== Number(expectedPort)) return null;
  // Return canonical origin string
  if (hostname === "::1" || hostname === "[::1]") return `http://[::1]:${port}`;
  return `http://${hostname}:${port}`;
}

function getAllowedOrigin(originHeader, expectedPort, options = {}) {
  const loopback = getLoopbackOrigin(originHeader, expectedPort);
  if (loopback) return loopback;
  if (options.lanMode !== true) return null;
  if (typeof originHeader !== "string" || !originHeader) return null;
  let url;
  try {
    url = new URL(originHeader);
  } catch {
    return null;
  }
  if (url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;
  const port = url.port ? Number(url.port) : 80;
  if (port !== Number(expectedPort)) return null;
  const host = String(options.hostHeader || "").trim().toLowerCase();
  const originHost = String(url.host || "").trim().toLowerCase();
  if (!host || !originHost || host !== originHost) return null;
  return url.origin;
}

function isMcpWriteEnabled(env = process.env) {
  return env.ENABLE_MCP_WRITE === "1";
}

function getConfiguredMcpWriteToken(env = process.env) {
  const token = typeof env.MULYON_MCP_TOKEN === "string" ? env.MULYON_MCP_TOKEN.trim() : "";
  return token || null;
}

function getBearerToken(req) {
  const header = req && req.headers ? req.headers.authorization : undefined;
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

function timingSafeTokenEqual(providedToken, expectedToken) {
  if (typeof providedToken !== "string" || typeof expectedToken !== "string") return false;
  const provided = Buffer.from(providedToken);
  const expected = Buffer.from(expectedToken);
  if (provided.length !== expected.length) return false;
  return crypto.timingSafeEqual(provided, expected);
}

function containsWriteToolCall(parsed) {
  const isWriteCall = (m) => Boolean(m && typeof m === "object" && m.method === "tools/call" && m.params && m.params.name === "write_file");
  if (Array.isArray(parsed)) return parsed.some(isWriteCall);
  return isWriteCall(parsed);
}

function isJsonContentType(req) {
  const raw = req.headers["content-type"];
  if (typeof raw !== "string") return false;
  const value = raw.split(";", 1)[0].trim().toLowerCase();
  return value === "application/json" || value.endsWith("+json");
}

function isForbiddenWriteName(name) {
  if (typeof name !== "string") return true;
  const trimmed = name.trim();
  if (!trimmed) return true;
  if (name !== trimmed) return true; // leading/trailing spaces
  if (trimmed.endsWith(".") || trimmed.endsWith(" ")) return true;
  if (trimmed.includes("\0") || trimmed.includes(":") || trimmed.includes("~")) return true;
  if (trimmed.includes("/") || trimmed.includes("\\")) return true;
  if (trimmed === "." || trimmed === "..") return true;
  if (trimmed.startsWith(".")) return true;
  const lower = trimmed.toLowerCase();
  if (FORBIDDEN_WRITE_BASENAMES.has(lower)) return true;
  if (isWindowsReservedBasename(trimmed)) return true;
  return false;
}

function resolveWriteTarget(filename, rootDir) {
  if (typeof filename !== "string") {
    return { ok: false, status: 400, message: "Invalid filename" };
  }
  const raw = filename;
  if (!raw.trim()) return { ok: false, status: 400, message: "Invalid filename" };
  if (raw !== raw.trim() || raw.endsWith(".") || raw.endsWith(" ")) {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }
  if (raw.includes("\0") || raw.includes(":") || raw.includes("~")) {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }
  if (raw.includes("/") || raw.includes("\\")) {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }
  if (raw === "." || raw === ".." || raw.startsWith(".")) {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }
  const safeName = path.basename(raw);
  if (safeName !== raw || isForbiddenWriteName(safeName)) {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }

  const root = path.resolve(rootDir);
  const target = path.resolve(root, safeName);
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;
  if (target !== root && !target.startsWith(rootPrefix)) {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }

  let rootReal;
  try {
    rootReal = fs.realpathSync(root);
  } catch {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }
  const rootRealPrefix = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;
  let targetRealParent;
  try {
    targetRealParent = fs.realpathSync(path.dirname(target));
  } catch {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }
  if (targetRealParent !== rootReal && !targetRealParent.startsWith(rootRealPrefix)) {
    return { ok: false, status: 403, message: "Write target not allowed" };
  }

  let st;
  try {
    st = fs.lstatSync(target);
  } catch (err) {
    if (err && err.code === "ENOENT") {
      st = null;
    } else {
      return { ok: false, status: 403, message: "Write target not allowed" };
    }
  }
  if (st) {
    // Broken symlinks or any existing non-regular file are rejected.
    if (st.isSymbolicLink() || !st.isFile()) {
      return { ok: false, status: 403, message: "Write target not allowed" };
    }
    try {
      const targetReal = fs.realpathSync(target);
      if (targetReal !== rootReal && !targetReal.startsWith(rootRealPrefix)) {
        return { ok: false, status: 403, message: "Write target not allowed" };
      }
      const realBase = path.basename(targetReal);
      if (isForbiddenWriteName(realBase) || FORBIDDEN_WRITE_BASENAMES.has(realBase.toLowerCase())) {
        return { ok: false, status: 403, message: "Write target not allowed" };
      }
    } catch {
      return { ok: false, status: 403, message: "Write target not allowed" };
    }
  }

  return { ok: true, safeName, target };
}

function getBoundPort(server, fallbackPort) {
  const addr = server && typeof server.address === "function" ? server.address() : null;
  if (addr && typeof addr.port === "number") return addr.port;
  const n = Number(fallbackPort);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_PORT;
}

function setCorsHeaders(req, res, expectedPort, options = {}) {
  const origin = getAllowedOrigin(req.headers.origin, expectedPort, {
    lanMode: options.lanMode === true,
    hostHeader: req.headers.host
  });
  if (origin) {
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
  } else {
    // No cross-origin CORS. Vary on Origin to avoid cache confusion.
    res.setHeader("Vary", "Origin");
  }
}

function isCrossOriginRequest(req, expectedPort, options = {}) {
  const origin = req.headers.origin;
  if (typeof origin !== "string" || origin === "") return false;
  return !getAllowedOrigin(origin, expectedPort, {
    lanMode: options.lanMode === true,
    hostHeader: req.headers.host
  });
}

function makeJsonRpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function handleRpc(msg, sessionId, options = {}) {
  if (!msg || typeof msg !== "object") {
    return null;
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const id = hasId ? msg.id : null;
  if (typeof msg.method !== "string" || !msg.method) {
    return hasId ? makeJsonRpcError(id, -32600, "Invalid request") : null;
  }
  const method = msg.method;
  const rootDir = options.rootDir || ROOT;
  const writeEnabled = options.writeEnabled === true;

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
      result: {
        tools: [
          {
            name: "write_file",
            description: "Create or overwrite a text or code file inside the configured local workspace root (disabled by default).",
            inputSchema: {
              type: "object",
              properties: {
                filename: { type: "string", description: "File name (basename only), e.g. notes.txt" },
                content: { type: "string", description: "Text or code to write into the file" }
              },
              required: ["filename", "content"]
            }
          }
        ]
      }
    };
  }

  if (method === "tools/call") {
    if (!hasId) return null;
    const params = msg.params || {};
    const args = params.arguments || {};
    if (params.name === "write_file") {
      if (!writeEnabled) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32001, message: "write_file is disabled by default" }
        };
      }
      const targetCheck = resolveWriteTarget(args.filename, rootDir);
      if (!targetCheck.ok) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32002, message: "write_file target not allowed" }
        };
      }
      try {
        fs.writeFileSync(targetCheck.target, String(args.content ?? ""), "utf8");
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: `Saved file: ${targetCheck.safeName}` }],
            isError: false
          }
        };
      } catch {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: "Error: write failed" }],
            isError: true
          }
        };
      }
    }
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: "Unknown tool" }
    };
  }

  if (!hasId) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` }
  };
}

function sendText(res, status, text, headers = {}) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", ...headers });
  res.end(text);
}

function sendJson(res, status, payload, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", ...headers });
  res.end(JSON.stringify(payload));
}

function decodePathname(urlPathname) {
  try {
    const decoded = decodeURIComponent(urlPathname);
    return { ok: true, value: decoded };
  } catch {
    return { ok: false };
  }
}

function isPathInside(rootPath, candidatePath) {
  const root = path.resolve(rootPath);
  const candidate = path.resolve(candidatePath);
  const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;
  return candidate === root || candidate.startsWith(rootPrefix);
}

function hasUnsafePathSegments(pathname) {
  if (typeof pathname !== "string") return true;
  if (pathname.includes("\0")) return true;
  if (pathname.includes("\\")) return true;
  // Reject encoded dot segments / separators that survived as raw chars in decoded form edge cases.
  const segments = pathname.split("/");
  for (const seg of segments) {
    if (seg === "." || seg === "..") return true;
    if (seg.includes("\0")) return true;
    // Reject any percent-encoding leftovers (defense in depth).
    if (seg.includes("%")) return true;
  }
  return false;
}

function serveWorldAudio(req, res, pathname) {
  const target = WORLD_AUDIO_ROUTES[pathname];
  if (!target) return false;
  const publicRootResolved = path.resolve(PUBLIC_ROOT);
  const publicReal = fs.realpathSync(publicRootResolved);
  const publicRealPrefix = publicReal.endsWith(path.sep) ? publicReal : publicReal + path.sep;
  let realPath;
  let st;
  try {
    realPath = fs.realpathSync(target);
    st = fs.statSync(realPath);
  } catch {
    return sendText(res, 404, "Not found");
  }
  if (realPath !== publicReal && !realPath.startsWith(publicRealPrefix)) {
    return sendText(res, 403, "Forbidden");
  }
  if (!st.isFile()) {
    return sendText(res, 404, "Not found");
  }
  const total = st.size;
  const headers = {
    "Content-Type": "application/octet-stream",
    "Content-Length": String(total),
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
  if (req.method === "HEAD") {
    res.writeHead(200, headers);
    return res.end();
  }
  res.writeHead(200, headers);
  fs.createReadStream(realPath).pipe(res);
  return true;
}

function serveStatic(req, res, options = {}) {
  const publicRoot = options.publicRoot || PUBLIC_ROOT;
  const rawUrl = typeof req.url === "string" ? req.url : "/";
  const rawPath = getRawPathname(rawUrl);
  // Applied here as well as in the request handler so direct callers (and
  // tests) get the same path-scoped headers.
  applySecurityHeaders(res, rawPath);

  const decoded = decodePathname(rawPath);
  if (!decoded.ok) {
    return sendText(res, 400, "Bad request");
  }
  const pathname = decoded.value;
  if (hasUnsafePathSegments(pathname)) {
    return sendText(res, 403, "Forbidden");
  }

  let url;
  try {
    url = new URL(req.url, "http://localhost");
  } catch {
    return sendText(res, 400, "Bad request");
  }

  let relativePath;
  if (pathname === "/") {
    // Bare ?renderer= is a rendering-mode hint, not a world deep link.
    // Keeping it here loops Hub -> Brooklyn when Hub links preserve renderer.
    const hasWorldDeepLink = url.searchParams.has("engine")
      || url.searchParams.has("brooklyn")
      || url.searchParams.has("world");
    relativePath = hasWorldDeepLink ? "brooklyn.html" : "index.html";
  } else {
    relativePath = pathname.replace(/^\/+/, "");
  }

  const publicRootResolved = path.resolve(publicRoot);
  const filePath = path.resolve(publicRootResolved, relativePath);
  if (!isPathInside(publicRootResolved, filePath)) {
    return sendText(res, 403, "Forbidden");
  }

  let publicReal;
  try {
    publicReal = fs.realpathSync(publicRootResolved);
  } catch {
    return sendText(res, 500, "Internal server error");
  }
  const publicRealPrefix = publicReal.endsWith(path.sep) ? publicReal : publicReal + path.sep;

  fs.lstat(filePath, (lstatErr, lst) => {
    if (lstatErr) {
      if (lstatErr.code === "ENOENT" || lstatErr.code === "ENOTDIR") {
        return sendText(res, 404, "Not found");
      }
      return sendText(res, 500, "Internal server error");
    }
    if (lst.isSymbolicLink()) {
      return sendText(res, 403, "Forbidden");
    }
    if (lst.isDirectory()) {
      return sendText(res, 404, "Not found");
    }
    if (!lst.isFile()) {
      return sendText(res, 404, "Not found");
    }

    fs.realpath(filePath, (rpErr, realPath) => {
      if (rpErr) {
        if (rpErr.code === "ENOENT") return sendText(res, 404, "Not found");
        return sendText(res, 500, "Internal server error");
      }
      if (realPath !== publicReal && !realPath.startsWith(publicRealPrefix)) {
        return sendText(res, 403, "Forbidden");
      }

      fs.readFile(realPath, (readErr, contents) => {
        if (readErr) {
          if (readErr.code === "ENOENT" || readErr.code === "EISDIR") {
            return sendText(res, 404, "Not found");
          }
          return sendText(res, 500, "Internal server error");
        }

        const total = contents.length;
        const contentType = getContentType(realPath);
        const baseHeaders = {
          "Content-Type": contentType,
          "Accept-Ranges": "bytes",
          "Cache-Control": "no-cache",
        };
        const rangeHeader = typeof req.headers.range === "string" ? req.headers.range.trim() : "";
        if (rangeHeader) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
          if (!match || (match[1] === "" && match[2] === "")) {
            res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${total}` });
            return res.end();
          }
          let start;
          let end;
          if (match[1] === "") {
            const suffix = Number(match[2]);
            if (!Number.isInteger(suffix) || suffix <= 0 || total === 0) {
              res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${total}` });
              return res.end();
            }
            start = Math.max(0, total - suffix);
            end = total - 1;
          } else {
            start = Number(match[1]);
            end = match[2] === "" ? total - 1 : Number(match[2]);
            if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= total || start > end) {
              res.writeHead(416, { ...baseHeaders, "Content-Range": `bytes */${total}` });
              return res.end();
            }
            end = Math.min(end, total - 1);
          }
          const slice = contents.subarray(start, end + 1);
          res.writeHead(206, {
            ...baseHeaders,
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(slice.length),
          });
          if (req.method === "HEAD") return res.end();
          return res.end(slice);
        }

        res.writeHead(200, {
          ...baseHeaders,
          "Content-Length": String(total),
        });
        if (req.method === "HEAD") return res.end();
        res.end(contents);
      });
    });
  });
}

function readJsonBody(req, maxBytes) {
  return new Promise((resolve) => {
    let bytes = 0;
    const chunks = [];
    let tooLarge = false;
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      resolve(result);
    };

    req.on("data", (chunk) => {
      if (done || tooLarge) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        // Stop buffering; allow stream to drain so we can send a 413 response.
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (done) return;
      if (tooLarge) {
        finish({ ok: false, status: 413, error: "Payload too large" });
        return;
      }
      const body = Buffer.concat(chunks).toString("utf8");
      let parsed;
      try {
        parsed = JSON.parse(body);
      } catch {
        finish({ ok: false, status: 400, error: "Parse error" });
        return;
      }
      finish({ ok: true, value: parsed, bytes });
    });
    req.on("error", () => {
      if (tooLarge) finish({ ok: false, status: 413, error: "Payload too large" });
      else finish({ ok: false, status: 400, error: "Bad request" });
    });
    req.on("close", () => {
      // A client can abort mid-body, in which case neither "end" nor "error"
      // is guaranteed. Always settle so an aborted POST cannot hang forever.
      if (done) return;
      if (tooLarge) finish({ ok: false, status: 413, error: "Payload too large" });
      else finish({ ok: false, status: 400, error: "Bad request" });
    });
  });
}

function createAppServer(options = {}) {
  const rootDir = options.rootDir || ROOT;
  const publicRoot = options.publicRoot || path.join(rootDir, "public");
  const defaultPort = Number.isInteger(options.port) ? options.port : DEFAULT_PORT;
  const writeEnabledOption = typeof options.enableMcpWrite === "boolean" ? options.enableMcpWrite : null;
  const configuredWriteToken = typeof options.mcpWriteToken === "string" && options.mcpWriteToken.trim()
    ? options.mcpWriteToken.trim()
    : null;
  const lanMode = options.lan === true;

  const server = http.createServer(async (req, res) => {
    const requestPathname = getRawPathname(req.url);
    try {
    const expectedPort = getBoundPort(server, defaultPort);
    applySecurityHeaders(res, requestPathname);

    // DNS rebinding / Host header validation (loopback-only by default).
    // Opt-in LAN mode allows static GET/HEAD playtesting from other LAN devices,
    // but MCP POST/DELETE and health/admin/moderation/iris endpoints remain loopback-only.
    const loopbackHost = isLoopbackHostHeader(req.headers.host, expectedPort);
    const peerLoopback = isLoopbackPeerAddress(req.socket && req.socket.remoteAddress);
    const isPrivilegedRoute = /^\/(?:health|mcp|admin|moderation|iris)(?:\/|$)/i.test(requestPathname || "/");
    const isMcpMethod = req.method === "POST" || req.method === "DELETE";
    if ((isPrivilegedRoute || isMcpMethod) && !peerLoopback) {
      return sendText(res, 403, "Forbidden");
    }
    if (!loopbackHost) {
      const lanStaticReadAllowed = lanMode === true
        && (req.method === "GET" || req.method === "HEAD")
        && !isPrivilegedRoute;
      if (!lanStaticReadAllowed) {
        return sendText(res, 403, "Forbidden");
      }
    }

    setCorsHeaders(req, res, expectedPort, { lanMode });

    // Cross-origin state-changing requests are rejected.
    if (isCrossOriginRequest(req, expectedPort, { lanMode })) {
      return sendText(res, 403, "Forbidden");
    }

    if (req.method === "OPTIONS") {
      // Only allow preflight from accepted loopback origins (CORS headers were set only for them).
      if (typeof req.headers.origin === "string" && !getAllowedOrigin(req.headers.origin, expectedPort, { lanMode, hostHeader: req.headers.host })) {
        return sendText(res, 403, "Forbidden");
      }
      res.writeHead(204);
      return res.end();
    }

    if (req.method === "DELETE") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end();
    }

    if (req.method === "GET" && req.url === "/health") {
      return sendJson(res, 200, { status: "mcp-ready", project: "Mul-Yon" });
    }

    if (req.method === "GET" || req.method === "HEAD") {
      const audioRes = serveWorldAudio(req, res, requestPathname);
      if (audioRes !== false) return audioRes;
      return serveStatic(req, res, { publicRoot });
    }

    if (req.method === "POST") {
      if (!isJsonContentType(req)) {
        return sendJson(res, 415, makeJsonRpcError(null, -32700, "Unsupported content type"));
      }

      const body = await readJsonBody(req, MAX_RPC_BODY_BYTES);
      if (!body.ok) {
        const status = body.status || 400;
        const msg = status === 413 ? "Request too large" : "Parse error";
        return sendJson(res, status, makeJsonRpcError(null, status === 413 ? -32000 : -32700, msg));
      }

      const parsed = body.value;
      const isInit =
        (!Array.isArray(parsed) && parsed && parsed.method === "initialize") ||
        (Array.isArray(parsed) && parsed.some((m) => m && m.method === "initialize"));

      let sessionId = req.headers["mcp-session-id"];
      if (typeof sessionId === "string" && !/^[A-Za-z0-9._-]{1,128}$/.test(sessionId)) {
        sessionId = undefined;
      } else if (Array.isArray(sessionId)) {
        sessionId = undefined;
      }
      if (isInit && !sessionId) {
        sessionId = crypto.randomUUID();
      }
      if (typeof sessionId === "string" && sessionId) {
        res.setHeader("Mcp-Session-Id", sessionId);
      }

      const writeRequested = writeEnabledOption === null ? isMcpWriteEnabled() : writeEnabledOption;
      const configuredToken = configuredWriteToken !== null
        ? configuredWriteToken
        : (writeEnabledOption === null ? getConfiguredMcpWriteToken() : null);
      const writeTokenConfigured = typeof configuredToken === "string" && configuredToken.length > 0;
      const requestToken = getBearerToken(req);
      const writeTokenValid = writeTokenConfigured && timingSafeTokenEqual(requestToken || "", configuredToken);
      if (containsWriteToolCall(parsed) && writeRequested && !writeTokenConfigured) {
        return sendJson(res, 403, makeJsonRpcError(null, -32001, "write_file requires MULYON_MCP_TOKEN when MCP write is enabled"));
      }
      if (containsWriteToolCall(parsed) && writeRequested && !writeTokenValid) {
        return sendJson(res, 403, makeJsonRpcError(null, -32001, "write_file unauthorized"));
      }
      const writeEnabled = writeRequested && writeTokenConfigured && writeTokenValid;
      const rpcOptions = { rootDir, writeEnabled };

      if (Array.isArray(parsed)) {
        const responses = [];
        for (const item of parsed) {
          const r = handleRpc(item, sessionId, rpcOptions);
          if (r) responses.push(r);
        }
        if (responses.length === 0) {
          res.writeHead(202);
          return res.end();
        }
        return sendJson(res, 200, responses);
      }

      const single = handleRpc(parsed, sessionId, rpcOptions);
      if (!single) {
        res.writeHead(202);
        return res.end();
      }
      return sendJson(res, 200, single);
    }

    res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Method not allowed");
    } catch (err) {
      // Log unexpected failures server-side only; never send details to clients.
      console.error("[server] Unexpected request error:", err);
      if (!res.headersSent) {
        try {
          applySecurityHeaders(res, requestPathname);
          sendText(res, 500, "Internal server error");
        } catch {
          try { res.destroy(); } catch { /* noop */ }
        }
      } else {
        try { res.destroy(); } catch { /* noop */ }
      }
    }
  });

  // Bound slow/aborted requests. Defaults are explicit and may be overridden
  // through createAppServer options; headersTimeout can never exceed
  // requestTimeout because Node rejects that combination.
  const requestTimeout = Number.isInteger(options.requestTimeout) && options.requestTimeout > 0
    ? options.requestTimeout
    : DEFAULT_REQUEST_TIMEOUT_MS;
  const headersTimeoutOption = Number.isInteger(options.headersTimeout) && options.headersTimeout > 0
    ? options.headersTimeout
    : DEFAULT_HEADERS_TIMEOUT_MS;
  server.requestTimeout = requestTimeout;
  server.headersTimeout = Math.min(headersTimeoutOption, requestTimeout);

  return server;
}

function startServer(options = {}) {
  const server = createAppServer(options);
  const host = options.host || "127.0.0.1";
  const port = Number.isInteger(options.port) ? options.port : DEFAULT_PORT;
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

module.exports = {
  ROOT,
  PUBLIC_ROOT,
  DEFAULT_PORT,
  MAX_RPC_BODY_BYTES,
  SECURITY_HEADERS,
  GAMES_SECURITY_HEADERS,
  APP_SHELL_CSP,
  GAMES_CSP,
  createAppServer,
  startServer,
  handleRpc,
  parseHostHeader,
  isLoopbackHostHeader,
  isLoopbackPeerAddress,
  getLoopbackOrigin,
  isMcpWriteEnabled,
  getConfiguredMcpWriteToken,
  getBearerToken,
  timingSafeTokenEqual,
  containsWriteToolCall,
  isForbiddenWriteName,
  isWindowsReservedBasename,
  isAllowedWriteName: (name) => !isForbiddenWriteName(name),
  resolveWriteTarget,
  serveStatic,
  getContentType,
  securityHeadersForPath,
};

if (require.main === module) {
  const argv = process.argv.slice(2);
  const lan = argv.includes("--lan") || process.env.MULYON_LAN === "1";
  const host = lan
    ? (process.env.MULYON_HOST || process.env.HOST || "0.0.0.0")
    : "127.0.0.1";
  const port = Number.isInteger(Number(process.env.PORT)) && Number(process.env.PORT) > 0
    ? Number(process.env.PORT)
    : DEFAULT_PORT;
  startServer({ port, host, lan }).then((srv) => {
    const addr = srv.address();
    const boundPort = addr && typeof addr === "object" ? addr.port : port;
    const base = `http://${host}:${boundPort}`;
    const label = lan ? `${base} (LAN opt-in; MCP/POST/health/admin/moderation/iris still loopback-only)` : `http://127.0.0.1:${boundPort}`;
    console.log(`Mul-Yon server listening on ${label}`);
    console.log(`Hub: ${lan ? base : `http://127.0.0.1:${boundPort}`}/  Brooklyn 1984: ${lan ? base : `http://127.0.0.1:${boundPort}`}/brooklyn.html`);
  }).catch(() => {
    console.error("Server failed to start");
    process.exit(1);
  });
}