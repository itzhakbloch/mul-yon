#!/usr/bin/env node
// tools/net-dev/relay-server.mjs
// Local development/contract-test relay only. Not for production; auth/ownership/persistence live outside this repository.

import { createRoomCore } from "../../public/src/net/room-core.js";
import { NET_CONFIG } from "../../public/src/net/net-config.js";

const DEFAULT_HOST = "127.0.0.1";

/**
 * Dynamically load ws. Throws an actionable error when missing.
 */
async function loadWs() {
  try {
    const mod = await import("ws");
    return mod.WebSocketServer ?? mod.default?.WebSocketServer ?? mod.default;
  } catch (err) {
    const msg = "The 'ws' package is required for tools/net-dev/relay-server.mjs. Install it with: npm install --save-dev ws";
    const e = new Error(msg);
    e.cause = err;
    throw e;
  }
}

function normalizeOrigin(value) {
  if (typeof value !== "string") return "";
  try {
    const u = new URL(value);
    return `${u.protocol}//${u.host}`;
  } catch {
    return value.trim();
  }
}

/**
 * Start a local relay server.
 * @param {{
 *   host?: string,
 *   port?: number,
 *   maxPayloadBytes?: number,
 *   allowedOrigins?: string[]|null,
 *   roomMaxClients?: number,
 *   rateLimitCapacity?: number,
 *   rateLimitRefillPerSec?: number,
 *   staleMs?: number,
 *   aoiRadius?: number,
 *   path?: string,
 * }} [options]
 */
export async function startRelayServer(options = {}) {
  const WebSocketServer = await loadWs();
  const host = options.host ?? DEFAULT_HOST;
  const port = Number.isInteger(options.port) ? options.port : 0;
  const path = typeof options.path === "string" ? options.path : "/";
  const allowedOrigins = Array.isArray(options.allowedOrigins)
    ? new Set(options.allowedOrigins.map(normalizeOrigin).filter(Boolean))
    : null;
  const maxPayloadBytes = options.maxPayloadBytes ?? NET_CONFIG.maxPayloadBytes;
  const maxBufferedBytes = Number.isInteger(options.maxBufferedBytes) && options.maxBufferedBytes > 0
    ? options.maxBufferedBytes
    : Math.max(maxPayloadBytes * 16, 64 * 1024);

  /** @type {Map<any, string>} */
  const socketToClient = new Map();
  /** @type {Map<string, any>} */
  const clientToSocket = new Map();
  let nextClient = 1;
  let closing = false;

  const core = createRoomCore({
    roomMaxClients: options.roomMaxClients ?? NET_CONFIG.roomMaxClients,
    maxPayloadBytes,
    maxDepth: options.maxDepth ?? NET_CONFIG.maxDepth,
    maxStringLength: options.maxStringLength ?? NET_CONFIG.maxStringLength,
    maxRoomIdLength: options.maxRoomIdLength ?? NET_CONFIG.maxRoomIdLength,
    rateLimitCapacity: options.rateLimitCapacity ?? NET_CONFIG.rateLimitCapacity,
    rateLimitRefillPerSec: options.rateLimitRefillPerSec ?? NET_CONFIG.rateLimitRefillPerSec,
    staleMs: options.staleMs ?? NET_CONFIG.staleMs,
    aoiRadius: options.aoiRadius ?? NET_CONFIG.aoiRadius,
    aoiHysteresis: options.aoiHysteresis ?? NET_CONFIG.aoiHysteresis,
    aoiCellSize: options.aoiCellSize ?? NET_CONFIG.aoiCellSize,
    maxEntitiesPerTick: options.maxEntitiesPerTick ?? NET_CONFIG.maxEntitiesPerTick,
    onSend(clientId, text) {
      if (closing) return;
      const ws = clientToSocket.get(clientId);
      if (!ws || ws.readyState !== ws.OPEN) return;
      // Slow-consumer guard: drop/close when outbound backpressure grows too large.
      if (typeof ws.bufferedAmount === "number" && ws.bufferedAmount > maxBufferedBytes) {
        safeClose(ws, 1011, "backpressure");
        return;
      }
      try { ws.send(text); } catch { /* drop on send failure */ }
    },
  });

  const wss = new WebSocketServer({
    host,
    port,
    path,
    maxPayload: maxPayloadBytes,
    perMessageDeflate: false,
    handleProtocols: () => false,
  });

  function safeClose(ws, code = 1008, reason = "policy") {
    try { ws.close(code, reason); } catch { try { ws.terminate(); } catch { /* noop */ } }
  }

  wss.on("connection", (ws, req) => {
    const origin = normalizeOrigin(req?.headers?.origin);
    if (allowedOrigins && origin && !allowedOrigins.has(origin)) {
      safeClose(ws, 1008, "origin");
      return;
    }
    if (allowedOrigins && !origin) {
      // If an allowlist is configured, require an origin.
      safeClose(ws, 1008, "origin-required");
      return;
    }

    const clientId = `c${nextClient++}`;
    socketToClient.set(ws, clientId);
    clientToSocket.set(clientId, ws);
    core.addClient(clientId, {});

    ws.on("message", (data, isBinary) => {
      if (isBinary) { safeClose(ws, 1003, "binary-not-supported"); return; }
      const text = typeof data === "string" ? data : data.toString("utf8");
      core.handleMessage(clientId, text);
    });

    ws.on("close", () => {
      socketToClient.delete(ws);
      clientToSocket.delete(clientId);
      core.removeClient(clientId);
    });

    ws.on("error", () => {
      // close handler will clean up
    });
  });

  // Idle cleanup timer.
  const cleanupMs = Math.max(1000, Math.floor((options.staleMs ?? NET_CONFIG.staleMs) / 2));
  const cleanupTimer = setInterval(() => {
    const removed = core.cleanupIdle();
    for (const id of removed) {
      const ws = clientToSocket.get(id);
      if (ws) safeClose(ws, 1001, "stale");
      clientToSocket.delete(id);
    }
  }, cleanupMs);
  if (cleanupTimer.unref) cleanupTimer.unref();

  await new Promise((resolve, reject) => {
    wss.once("listening", resolve);
    wss.once("error", reject);
  });

  const address = wss.address();
  const actualPort = typeof address === "object" && address ? address.port : port;

  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    closing = true;
    clearInterval(cleanupTimer);
    for (const ws of clientToSocket.values()) safeClose(ws, 1001, "server-closing");
    for (const id of Array.from(clientToSocket.keys())) core.removeClient(id);
    clientToSocket.clear();
    socketToClient.clear();
    await new Promise((resolve) => {
      try {
        wss.close(() => resolve());
      } catch {
        resolve();
      }
    });
  }

  return {
    host,
    port: actualPort,
    path,
    url: `ws://${host}:${actualPort}${path}`,
    wss,
    core,
    close,
    getStats: () => core.getStats(),
  };
}

async function main() {
  const port = Number(process.env.NET_DEV_PORT ?? 8787);
  const server = await startRelayServer({ port, host: DEFAULT_HOST });
  console.log(`[net-dev] relay listening on ${server.url} (127.0.0.1 only, dev/test only)`);

  const shutdown = async (signal) => {
    console.log(`[net-dev] shutting down (${signal})`);
    await server.close();
    process.exit(0);
  };
  process.on("SIGINT", () => { void shutdown("SIGINT"); });
  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
}

const isDirect = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));
if (isDirect) {
  main().catch((err) => {
    console.error("[net-dev] failed to start:", err.message);
    process.exit(1);
  });
}
