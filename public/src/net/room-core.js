// public/src/net/room-core.js
// Transport-agnostic room/relay core. No sockets, no auth, no ownership logic.

import { NET_CONFIG } from "./net-config.js";
import {
  ERR,
  MSG,
  PROTOCOL_VERSION,
  createTokenBucket,
  decodeEnvelope,
  encodeEnvelope,
  isPlainObject,
  makeErrorPayload,
} from "./protocol.js";
import { createSpatialAoi } from "./spatial-aoi.js";

function nowMs() { return Date.now(); }
function finite(n) { return typeof n === "number" && Number.isFinite(n); }

/**
 * @param {{
 *   now?: () => number,
 *   roomMaxClients?: number,
 *   maxPayloadBytes?: number,
 *   maxDepth?: number,
 *   maxStringLength?: number,
 *   maxRoomIdLength?: number,
 *   rateLimitCapacity?: number,
 *   rateLimitRefillPerSec?: number,
 *   staleMs?: number,
 *   aoiCellSize?: number,
 *   aoiRadius?: number,
 *   aoiHysteresis?: number,
 *   maxEntitiesPerTick?: number,
 *   onSend?: (clientId:string, text:string) => void,
 * }} [options]
 */
export function createRoomCore(options = {}) {
  const now = options.now ?? nowMs;
  const cfg = {
    roomMaxClients: options.roomMaxClients ?? NET_CONFIG.roomMaxClients,
    maxPayloadBytes: options.maxPayloadBytes ?? NET_CONFIG.maxPayloadBytes,
    maxDepth: options.maxDepth ?? NET_CONFIG.maxDepth,
    maxStringLength: options.maxStringLength ?? NET_CONFIG.maxStringLength,
    maxRoomIdLength: options.maxRoomIdLength ?? NET_CONFIG.maxRoomIdLength,
    rateLimitCapacity: options.rateLimitCapacity ?? NET_CONFIG.rateLimitCapacity,
    rateLimitRefillPerSec: options.rateLimitRefillPerSec ?? NET_CONFIG.rateLimitRefillPerSec,
    staleMs: options.staleMs ?? NET_CONFIG.staleMs,
    aoiCellSize: options.aoiCellSize ?? NET_CONFIG.aoiCellSize,
    aoiRadius: options.aoiRadius ?? NET_CONFIG.aoiRadius,
    aoiHysteresis: options.aoiHysteresis ?? NET_CONFIG.aoiHysteresis,
    maxEntitiesPerTick: options.maxEntitiesPerTick ?? NET_CONFIG.maxEntitiesPerTick,
  };
  const onSend = typeof options.onSend === "function" ? options.onSend : null;

  /** @type {Map<string, {id:string, room:string|null, lastSeen:number, lastSeq:number, bucket:any, meta:object}>} */
  const clients = new Map();
  /** @type {Map<string, {id:string, members:Set<string>, aoi:any}>} */
  const rooms = new Map();

  function getOrCreateRoom(roomId) {
    let room = rooms.get(roomId);
    if (!room) {
      room = { id: roomId, members: new Set(), aoi: createSpatialAoi({ cellSize: cfg.aoiCellSize, defaultRadius: cfg.aoiRadius, hysteresis: cfg.aoiHysteresis }) };
      rooms.set(roomId, room);
    }
    return room;
  }

  function removeRoomIfEmpty(roomId) {
    const room = rooms.get(roomId);
    if (room && room.members.size === 0) { rooms.delete(roomId); return true; }
    return false;
  }

  function send(clientId, envelope) {
    let text;
    try { text = encodeEnvelope(envelope, cfg); } catch { return { ok: false }; }
    if (onSend) onSend(clientId, text);
    return { ok: true, text };
  }

  function sendError(clientId, code, message, seq = 0) {
    return send(clientId, { v: PROTOCOL_VERSION, type: MSG.ERROR, seq, ts: now(), payload: makeErrorPayload(code, message) });
  }

  function addClient(clientId, meta = {}) {
    if (typeof clientId !== "string" || !clientId) return { ok: false, reason: "invalid-id" };
    if (clients.has(clientId)) return { ok: false, reason: "exists" };
    clients.set(clientId, {
      id: clientId,
      room: null,
      lastSeen: now(),
      lastSeq: -1,
      bucket: createTokenBucket({ capacity: cfg.rateLimitCapacity, refillPerSec: cfg.rateLimitRefillPerSec, now }),
      meta: isPlainObject(meta) ? { ...meta } : {},
    });
    return { ok: true };
  }

  function leaveRoom(clientId) {
    const c = clients.get(clientId);
    if (!c || !c.room) return { ok: false, reason: "not-in-room" };
    const room = rooms.get(c.room);
    const roomId = c.room;
    if (room) {
      room.members.delete(clientId);
      room.aoi.remove(clientId);
      room.aoi.removeObserver(clientId);
      removeRoomIfEmpty(roomId);
    }
    c.room = null;
    return { ok: true, roomId };
  }

  function removeClient(clientId) {
    const c = clients.get(clientId);
    if (!c) return false;
    leaveRoom(clientId);
    clients.delete(clientId);
    return true;
  }

  function joinRoom(clientId, roomId) {
    const c = clients.get(clientId);
    if (!c) return { ok: false, code: ERR.INVALID_ENVELOPE, message: "unknown client" };
    if (typeof roomId !== "string" || !roomId) return { ok: false, code: ERR.INVALID_ROOM, message: "invalid room" };
    if (c.room === roomId) return { ok: true, roomId, already: true };
    const room = getOrCreateRoom(roomId);
    if (room.members.size >= cfg.roomMaxClients && !room.members.has(clientId)) {
      removeRoomIfEmpty(roomId);
      return { ok: false, code: ERR.ROOM_FULL, message: "room is full" };
    }
    if (c.room) leaveRoom(clientId);
    room.members.add(clientId);
    c.room = roomId;
    room.aoi.upsert(clientId, 0, 0, { id: clientId });
    return { ok: true, roomId };
  }

  function handleMessage(clientId, rawText) {
    const c = clients.get(clientId);
    if (!c) return { ok: false, code: ERR.INVALID_ENVELOPE, message: "unknown client" };
    c.lastSeen = now();

    // Rate limit before parsing expensive payloads? We still need to guard bytes.
    if (typeof rawText === "string") {
      // quick byte cap precheck using UTF-16 length as cheap upper-ish guard fallback
      // real byte check happens in decodeEnvelope; this prevents huge strings early.
      if (rawText.length > cfg.maxPayloadBytes * 4) {
        sendError(clientId, ERR.PAYLOAD_TOO_LARGE, "message too large");
        return { ok: false, code: ERR.PAYLOAD_TOO_LARGE };
      }
    }

    const take = c.bucket.take(1);
    if (!take.ok) {
      sendError(clientId, ERR.RATE_LIMITED, "rate limit exceeded");
      return { ok: false, code: ERR.RATE_LIMITED };
    }

    const decoded = decodeEnvelope(rawText, cfg);
    if (!decoded.ok) {
      sendError(clientId, decoded.error.code, decoded.error.message);
      return { ok: false, code: decoded.error.code };
    }
    const msg = decoded.value;

    // Sequence monotonicity per sender.
    if (msg.seq <= c.lastSeq) {
      sendError(clientId, ERR.INVALID_ENVELOPE, "sequence must increase");
      return { ok: false, code: ERR.INVALID_ENVELOPE };
    }
    c.lastSeq = msg.seq;

    if (msg.type === MSG.PING) {
      send(clientId, { v: PROTOCOL_VERSION, type: MSG.PONG, seq: msg.seq, ts: now(), ...(msg.room ? { room: msg.room } : {}), payload: { t: msg.ts } });
      return { ok: true, type: msg.type };
    }
    if (msg.type === MSG.PONG) return { ok: true, type: msg.type };

    if (msg.type === MSG.HELLO) {
      send(clientId, { v: PROTOCOL_VERSION, type: MSG.WELCOME, seq: msg.seq, ts: now(), payload: { clientId, protocolVersion: PROTOCOL_VERSION } });
      return { ok: true, type: msg.type };
    }

    if (msg.type === MSG.JOIN) {
      const roomId = typeof msg.room === "string" ? msg.room : (typeof msg.payload?.room === "string" ? msg.payload.room : "");
      const joined = joinRoom(clientId, roomId);
      if (!joined.ok) {
        sendError(clientId, joined.code, joined.message, msg.seq);
        return { ok: false, code: joined.code };
      }
      send(clientId, { v: PROTOCOL_VERSION, type: MSG.WELCOME, seq: msg.seq, ts: now(), room: roomId, payload: { room: roomId, clientId } });
      return { ok: true, type: msg.type, room: roomId };
    }

    if (msg.type === MSG.LEAVE) {
      const left = leaveRoom(clientId);
      return { ok: true, type: msg.type, room: left.roomId ?? null };
    }

    if (msg.type === MSG.STATE || msg.type === MSG.SNAPSHOT) {
      if (!c.room) {
        sendError(clientId, ERR.INVALID_ENVELOPE, "join a room before sending state");
        return { ok: false, code: ERR.INVALID_ENVELOPE };
      }
      const room = rooms.get(c.room);
      if (!room) return { ok: false, code: ERR.INVALID_ENVELOPE };

      // If position is provided, use it only for AOI filtering (not authority).
      const p = msg.payload;
      const hasPos = finite(p.x) && finite(p.z);
      if (hasPos) {
        room.aoi.upsert(clientId, p.x, p.z, { id: clientId });
      }

      // Fan out to AOI-relevant members.
      const delivered = [];
      if (hasPos) {
        const obs = room.aoi.updateObserver(clientId, p.x, p.z, { near: cfg.aoiRadius, mid: cfg.aoiRadius, far: cfg.aoiRadius, maxNear: cfg.maxEntitiesPerTick });
        const targets = [];
        if (obs.ok) {
          for (const it of obs.entered) targets.push(it.id);
          for (const it of obs.updated) targets.push(it.id);
          // Also include existing known near/mid/far by checking members in range.
          // Use queryRadius for stable fanout to all in AOI.
        }
        const inRange = room.aoi.queryRadius(p.x, p.z, cfg.aoiRadius);
        for (let i = 0; i < inRange.length; i += 1) {
          const targetId = inRange[i];
          if (targetId === clientId || !room.members.has(targetId)) continue;
          send(targetId, { v: PROTOCOL_VERSION, type: msg.type, seq: msg.seq, ts: now(), room: c.room, payload: { ...p, from: clientId } });
          delivered.push(targetId);
        }
      } else {
        // No position: broadcast to room (except sender) as generic validated relay.
        for (const targetId of room.members) {
          if (targetId === clientId) continue;
          send(targetId, { v: PROTOCOL_VERSION, type: msg.type, seq: msg.seq, ts: now(), room: c.room, payload: { ...p, from: clientId } });
          delivered.push(targetId);
        }
      }
      return { ok: true, type: msg.type, room: c.room, delivered };
    }

    if (msg.type === MSG.ERROR) return { ok: true, type: msg.type };
    // welcome is server->client; ignore if received.
    sendError(clientId, ERR.UNKNOWN_TYPE, "unsupported message direction/type");
    return { ok: false, code: ERR.UNKNOWN_TYPE };
  }

  function cleanupIdle() {
    const t = now();
    const removed = [];
    for (const [id, c] of clients) {
      if (t - c.lastSeen > cfg.staleMs) {
        removeClient(id);
        removed.push(id);
      }
    }
    return removed;
  }

  function getClient(clientId) {
    const c = clients.get(clientId);
    if (!c) return null;
    return { id: c.id, room: c.room, lastSeen: c.lastSeen, lastSeq: c.lastSeq };
  }

  function getRoom(roomId) {
    const r = rooms.get(roomId);
    if (!r) return null;
    return { id: r.id, members: Array.from(r.members) };
  }

  function getStats() {
    let memberCount = 0;
    for (const r of rooms.values()) memberCount += r.members.size;
    return { clients: clients.size, rooms: rooms.size, memberships: memberCount };
  }

  return {
    addClient,
    removeClient,
    joinRoom,
    leaveRoom,
    handleMessage,
    cleanupIdle,
    getClient,
    getRoom,
    getStats,
    removeRoomIfEmpty,
  };
}
