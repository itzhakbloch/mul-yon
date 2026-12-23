#!/usr/bin/env node
// tools/net-dev/smoke-load.mjs
// Local loopback smoke/load harness for net-dev relay. Not production infrastructure.

import { performance } from "node:perf_hooks";
import { startRelayServer } from "./relay-server.mjs";
import { MSG, PROTOCOL_VERSION, encodeEnvelope } from "../../public/src/net/protocol.js";

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function nowMs() { return Date.now(); }
function quantile(values, q) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)));
  return sorted[idx];
}

async function loadWs() {
  const mod = await import("ws");
  return mod.WebSocket ?? mod.default;
}

function parseArgs(argv) {
  const out = { clients: 12, durationMs: 2000, tickHz: 15, worldRadius: 120, aoiRadius: 50, rooms: 1, churn: 1 };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const v = argv[i + 1];
    if (a === "--clients" && v) out.clients = Number(v);
    if (a === "--duration-ms" && v) out.durationMs = Number(v);
    if (a === "--tick-hz" && v) out.tickHz = Number(v);
    if (a === "--world-radius" && v) out.worldRadius = Number(v);
    if (a === "--aoi-radius" && v) out.aoiRadius = Number(v);
    if (a === "--rooms" && v) out.rooms = Number(v);
    if (a === "--churn" && v) out.churn = Number(v);
  }
  out.clients = Math.max(2, Math.min(64, Math.floor(out.clients) || 12));
  out.durationMs = Math.max(100, Math.min(30000, Math.floor(out.durationMs) || 2000));
  out.tickHz = Math.max(1, Math.min(60, Math.floor(out.tickHz) || 15));
  out.worldRadius = Math.max(10, Number(out.worldRadius) || 120);
  out.aoiRadius = Math.max(1, Number(out.aoiRadius) || 50);
  out.rooms = Math.max(1, Math.min(8, Math.floor(out.rooms) || 1));
  out.churn = Math.max(1, Math.min(20, Math.floor(out.churn) || 1));
  return out;
}

function waitOpen(ws) {
  return new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
}

function waitClose(ws, timeoutMs = 5000) {
  return new Promise((resolve) => {
    if (ws.readyState === WebSocket.CLOSED) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      ws.off("close", onClose);
      resolve();
    }, timeoutMs);
    function onClose() {
      clearTimeout(timer);
      resolve();
    }
    ws.once("close", onClose);
  });
}

export async function runSmokeLoad(options = {}) {
  const clientsN = Math.max(2, Math.min(64, Math.floor(options.clients ?? 12)));
  const durationMs = Math.max(100, Math.min(30000, Math.floor(options.durationMs ?? 2000)));
  const tickHz = Math.max(1, Math.min(60, Math.floor(options.tickHz ?? 15)));
  const worldRadius = Math.max(10, Number(options.worldRadius ?? 120));
  const aoiRadius = Math.max(1, Number(options.aoiRadius ?? 50));
  const roomsCount = Math.max(1, Math.min(8, Math.floor(options.rooms ?? 1)));
  const churnRounds = Math.max(1, Math.min(20, Math.floor(options.churn ?? 1)));
  const WebSocket = await loadWs();

  const rssBefore = process.memoryUsage().rss;
  const server = await startRelayServer({
    host: "127.0.0.1",
    port: 0,
    aoiRadius,
    rateLimitCapacity: 400,
    rateLimitRefillPerSec: 400,
    staleMs: 5000,
  });

  const allLatencies = [];
  let sentStates = 0;
  let delivered = 0;
  let errors = 0;
  let rateLimited = 0;
  let totalClients = 0;
  let crossRoomLeaks = 0;
  let lingeringSockets = 0;

  for (let round = 0; round < churnRounds; round += 1) {
    /** @type {Array<{ws:any,id:string,seq:number,sent:number,received:number,errors:number,rateLimited:number,latencies:number[],x:number,z:number,room:string}>} */
    const clients = [];
    const openPromises = [];

    for (let i = 0; i < clientsN; i += 1) {
      const ws = new WebSocket(server.url);
      const room = `smoke-${(i % roomsCount) + 1}`;
      const c = { ws, id: "", seq: 0, sent: 0, received: 0, errors: 0, rateLimited: 0, latencies: [], x: 0, z: 0, room };
      clients.push(c);
      ws.on("message", (data) => {
        let msg;
        try { msg = JSON.parse(data.toString()); } catch { c.errors += 1; return; }
        if (msg.type === MSG.STATE || msg.type === MSG.SNAPSHOT) {
          c.received += 1;
          const sentAt = msg?.payload?.sentAt;
          if (typeof sentAt === "number") c.latencies.push(Math.max(0, nowMs() - sentAt));
          // Cross-room leakage check: only count when same-room relation is known.
          if (msg.room && msg.room !== c.room) crossRoomLeaks += 1;
        } else if (msg.type === MSG.ERROR) {
          c.errors += 1;
          if (msg?.payload?.code === "ERR_RATE_LIMITED") c.rateLimited += 1;
        } else if (msg.type === MSG.WELCOME && typeof msg?.payload?.clientId === "string") {
          c.id = msg.payload.clientId;
        } else if (msg.type === MSG.LEAVE) {
          // AOI/leave notifications are expected; ignore.
        }
      });
      openPromises.push(waitOpen(ws).catch((err) => { c.errors += 1; throw err; }));
    }

    await Promise.all(openPromises);

    // Join clients to their rooms.
    for (let i = 0; i < clients.length; i += 1) {
      const c = clients[i];
      c.seq += 1;
      c.ws.send(encodeEnvelope({ v: PROTOCOL_VERSION, type: MSG.JOIN, seq: c.seq, ts: nowMs(), room: c.room, payload: {} }));
    }
    await sleep(50);

    const tickMs = Math.floor(1000 / tickHz);
    const endAt = performance.now() + durationMs;
    let ticks = 0;
    while (performance.now() < endAt) {
      ticks += 1;
      for (let i = 0; i < clients.length; i += 1) {
        const c = clients[i];
        if (c.ws.readyState !== WebSocket.OPEN) continue;
        // Half the clients walk a small circle near origin (inside AOI cluster), half idle/spread far out.
        if (i < Math.ceil(clients.length / 2)) {
          const a = (ticks / 10) + (i * 0.7);
          c.x = Math.cos(a) * Math.min(10, worldRadius * 0.1);
          c.z = Math.sin(a) * Math.min(10, worldRadius * 0.1);
        } else {
          c.x = worldRadius + i * 2;
          c.z = worldRadius + i * 2;
        }
        c.seq += 1;
        const payload = { x: c.x, y: 0, z: c.z, yaw: 0, sentAt: nowMs() };
        try {
          c.ws.send(encodeEnvelope({ v: PROTOCOL_VERSION, type: MSG.STATE, seq: c.seq, ts: nowMs(), room: c.room, payload }));
          c.sent += 1;
        } catch {
          c.errors += 1;
        }
      }
      await sleep(tickMs);
    }

    // Give in-flight messages a moment to arrive.
    await sleep(100);

    for (const c of clients) {
      sentStates += c.sent;
      delivered += c.received;
      errors += c.errors;
      rateLimited += c.rateLimited;
      for (const v of c.latencies) allLatencies.push(v);
    }
    totalClients += clients.length;

    // Disconnect round clients and wait for close handshake to complete.
    for (const c of clients) {
      try { c.ws.close(); } catch { /* noop */ }
    }
    await Promise.all(clients.map((c) => waitClose(c.ws)));
    lingeringSockets += clients.filter((c) => c.ws.readyState !== WebSocket.CLOSED).length;
  }

  await sleep(50);
  await server.close();
  await sleep(20);

  const naiveBroadcast = sentStates * Math.max(0, clientsN - 1);
  const aoiReductionPct = naiveBroadcast > 0 ? (1 - delivered / naiveBroadcast) * 100 : 0;
  const p50 = quantile(allLatencies, 0.5);
  const p95 = quantile(allLatencies, 0.95);
  const rssAfter = process.memoryUsage().rss;
  const serverStats = server.getStats();

  return {
    ok: lingeringSockets === 0 && crossRoomLeaks === 0 && serverStats.clients === 0 && serverStats.rooms === 0 && serverStats.memberships === 0,
    clients: clientsN,
    totalClients,
    rooms: roomsCount,
    churnRounds,
    durationMs,
    tickHz,
    aoiRadius,
    sentStates,
    delivered,
    naiveBroadcast,
    aoiReductionPct: Number(aoiReductionPct.toFixed(2)),
    errors,
    rateLimited,
    crossRoomLeaks,
    p50Ms: Number(p50.toFixed(2)),
    p95Ms: Number(p95.toFixed(2)),
    rssDeltaBytes: rssAfter - rssBefore,
    lingeringSockets,
    serverStatsAfterClose: serverStats,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const result = await runSmokeLoad(args);
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
}

const isDirect = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));
if (isDirect) {
  main().catch((err) => {
    console.error("[smoke-load] failed:", err.message);
    process.exit(1);
  });
}
