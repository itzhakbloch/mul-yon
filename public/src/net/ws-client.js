// public/src/net/ws-client.js
// Thin browser-safe WebSocket state machine adapter. No auto-connect on import.

import { NET_CONFIG } from "./net-config.js";
import { MSG, decodeEnvelope, encodeEnvelope } from "./protocol.js";

export const WS_STATE = Object.freeze({
  IDLE: "idle",
  CONNECTING: "connecting",
  OPEN: "open",
  RECONNECTING: "reconnecting",
  CLOSED: "closed",
});

/**
 * @typedef {object} WsClientOptions
 * @property {boolean} [enabled]
 * @property {string} [url]
 * @property {typeof WebSocket} [WebSocketImpl]
 * @property {() => number} [now]
 * @property {(fn:Function, ms:number) => any} [setTimer]
 * @property {(id:any) => void} [clearTimer]
 * @property {() => number} [random] returns [0,1)
 * @property {number} [heartbeatMs]
 * @property {number} [staleMs]
 * @property {number} [reconnectBaseMs]
 * @property {number} [reconnectMaxMs]
 * @property {number} [reconnectJitter]
 * @property {number} [maxQueueSize]
 * @property {"drop-oldest"|"reject"} [queueOverflow]
 * @property {number} [protocolVersion]
 * @property {(state:string, detail?:object) => void} [onStateChange]
 * @property {(msg:object) => void} [onMessage]
 * @property {(err:object) => void} [onError]
 */

export function createWsClient(options = {}) {
  const cfg = { ...NET_CONFIG, ...options };
  const WebSocketImpl = options.WebSocketImpl ?? (typeof WebSocket !== "undefined" ? WebSocket : null);
  const now = options.now ?? (() => Date.now());
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));
  const random = options.random ?? Math.random;

  let state = WS_STATE.IDLE;
  let socket = null;
  let seq = 0;
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let heartbeatTimer = null;
  let staleTimer = null;
  let lastPongAt = 0;
  let manualClose = false;
  let disposed = false;
  /** @type {object[]} */
  const outQueue = [];

  function emitState(detail) {
    options.onStateChange?.(state, detail);
  }
  function emitError(code, message, extra) {
    options.onError?.({ code, message, ...(extra ? { extra } : {}) });
  }
  function setState(next, detail) {
    if (state === next && !detail) return;
    state = next;
    emitState(detail);
  }
  function clearReconnectTimer() {
    if (reconnectTimer !== null) { clearTimer(reconnectTimer); reconnectTimer = null; }
  }
  function clearHeartbeatTimers() {
    if (heartbeatTimer !== null) { clearTimer(heartbeatTimer); heartbeatTimer = null; }
    if (staleTimer !== null) { clearTimer(staleTimer); staleTimer = null; }
  }
  function detachSocket(sock) {
    if (!sock) return;
    sock.onopen = null;
    sock.onmessage = null;
    sock.onerror = null;
    sock.onclose = null;
  }

  function scheduleStaleCheck() {
    if (staleTimer !== null) clearTimer(staleTimer);
    staleTimer = setTimer(() => {
      if (disposed || state !== WS_STATE.OPEN) return;
      const age = now() - lastPongAt;
      if (age >= cfg.staleMs) {
        emitError("ERR_STALE_CONNECTION", "connection stale; reconnecting");
        forceReconnect();
      } else {
        scheduleStaleCheck();
      }
    }, Math.max(1, cfg.staleMs));
  }

  function scheduleHeartbeat() {
    if (heartbeatTimer !== null) clearTimer(heartbeatTimer);
    heartbeatTimer = setTimer(() => {
      if (disposed || state !== WS_STATE.OPEN) return;
      sendEnvelope({ type: MSG.PING, payload: { t: now() } });
      scheduleHeartbeat();
    }, Math.max(1, cfg.heartbeatMs));
  }

  function nextSeq() {
    seq += 1;
    return seq;
  }

  function makeEnvelope({ type, room, payload }) {
    return {
      v: cfg.protocolVersion,
      type,
      seq: nextSeq(),
      ts: now(),
      ...(room ? { room } : {}),
      payload: payload && typeof payload === "object" ? payload : {},
    };
  }

  function flushQueue() {
    if (!socket || state !== WS_STATE.OPEN) return;
    while (outQueue.length > 0) {
      const env = outQueue[0];
      let text;
      try {
        text = encodeEnvelope(env, cfg);
      } catch (err) {
        outQueue.shift();
        emitError(err.code || "ERR_INVALID_ENVELOPE", err.message);
        continue;
      }
      try {
        socket.send(text);
        outQueue.shift();
      } catch (err) {
        emitError("ERR_SEND_FAILED", "send failed");
        return;
      }
    }
  }

  function sendEnvelope(fields) {
    if (disposed) return { ok: false, code: "ERR_DISPOSED" };
    const env = makeEnvelope(fields);
    if (state === WS_STATE.OPEN && socket) {
      let text;
      try { text = encodeEnvelope(env, cfg); } catch (err) {
        emitError(err.code || "ERR_INVALID_ENVELOPE", err.message);
        return { ok: false, code: err.code || "ERR_INVALID_ENVELOPE" };
      }
      try {
        socket.send(text);
        return { ok: true, seq: env.seq, queued: false };
      } catch {
        // fall through to queue
      }
    }
    if (outQueue.length >= cfg.maxQueueSize) {
      if (cfg.queueOverflow === "drop-oldest") outQueue.shift();
      else return { ok: false, code: "ERR_QUEUE_FULL" };
    }
    outQueue.push(env);
    return { ok: true, seq: env.seq, queued: true };
  }

  let ignoredNonStringFrames = 0;

  function handleMessage(data) {
    if (typeof data !== "string") {
      ignoredNonStringFrames += 1;
      emitError("ERR_INVALID_FRAME", "non-string frame ignored");
      return;
    }
    const decoded = decodeEnvelope(data, cfg);
    if (!decoded.ok) {
      emitError(decoded.error.code, decoded.error.message);
      return;
    }
    const msg = decoded.value;
    if (msg.type === MSG.PONG) {
      lastPongAt = now();
      return;
    }
    if (msg.type === MSG.PING) {
      // Reply with pong; do not surface as app message.
      sendEnvelope({ type: MSG.PONG, room: msg.room, payload: { t: msg.ts } });
      lastPongAt = now();
      return;
    }
    options.onMessage?.(msg);
  }

  function forceReconnect() {
    if (disposed) return;
    clearHeartbeatTimers();
    if (socket) {
      const sock = socket;
      socket = null;
      detachSocket(sock);
      try { sock.close(); } catch { /* noop */ }
    }
    scheduleReconnect();
  }

  function scheduleReconnect() {
    if (disposed || manualClose || !cfg.enabled || !cfg.url) {
      setState(WS_STATE.CLOSED);
      return;
    }
    reconnectAttempt += 1;
    const exp = Math.min(cfg.reconnectMaxMs, cfg.reconnectBaseMs * Math.pow(2, Math.max(0, reconnectAttempt - 1)));
    const jitter = exp * cfg.reconnectJitter * random();
    const delay = Math.min(cfg.reconnectMaxMs, Math.floor(exp + jitter));
    setState(WS_STATE.RECONNECTING, { attempt: reconnectAttempt, delayMs: delay });
    clearReconnectTimer();
    reconnectTimer = setTimer(() => {
      reconnectTimer = null;
      openSocket();
    }, delay);
  }

  function openSocket() {
    if (disposed) return { ok: false, code: "ERR_DISPOSED" };
    if (!cfg.enabled) {
      clearReconnectTimer();
      setState(WS_STATE.IDLE, { reason: "disabled" });
      return { ok: false, code: "ERR_DISABLED" };
    }
    if (!cfg.url) {
      clearReconnectTimer();
      setState(WS_STATE.IDLE, { reason: "no-url" });
      return { ok: false, code: "ERR_NO_URL" };
    }
    if (!WebSocketImpl) {
      clearReconnectTimer();
      setState(WS_STATE.CLOSED, { reason: "no-websocket" });
      emitError("ERR_NO_WEBSOCKET", "WebSocket implementation unavailable");
      return { ok: false, code: "ERR_NO_WEBSOCKET" };
    }
    if (state === WS_STATE.CONNECTING || state === WS_STATE.OPEN) return { ok: true, already: true };
    // Cancel any pending reconnect timer so a manual connect() cannot race a scheduled reconnect.
    clearReconnectTimer();

    manualClose = false;
    setState(reconnectAttempt > 0 ? WS_STATE.RECONNECTING : WS_STATE.CONNECTING);
    let sock;
    try {
      sock = new WebSocketImpl(cfg.url);
    } catch (err) {
      emitError("ERR_CONNECT_FAILED", "WebSocket constructor failed");
      scheduleReconnect();
      return { ok: false, code: "ERR_CONNECT_FAILED" };
    }
    socket = sock;
    sock.onopen = () => {
      if (disposed || socket !== sock) return;
      reconnectAttempt = 0;
      lastPongAt = now();
      setState(WS_STATE.OPEN);
      scheduleHeartbeat();
      scheduleStaleCheck();
      flushQueue();
    };
    sock.onmessage = (evt) => {
      if (disposed || socket !== sock) return;
      handleMessage(evt ? evt.data : "");
    };
    sock.onerror = () => {
      if (disposed || socket !== sock) return;
      emitError("ERR_SOCKET", "socket error");
    };
    sock.onclose = (evt) => {
      if (socket === sock) socket = null;
      detachSocket(sock);
      clearHeartbeatTimers();
      if (disposed) { setState(WS_STATE.CLOSED); return; }
      if (manualClose) { setState(WS_STATE.CLOSED, { code: evt?.code, reason: evt?.reason }); return; }
      scheduleReconnect();
    };
    return { ok: true };
  }

  return {
    connect() { return openSocket(); },
    close() {
      manualClose = true;
      clearReconnectTimer();
      clearHeartbeatTimers();
      if (socket) {
        const sock = socket;
        socket = null;
        detachSocket(sock);
        try { sock.close(); } catch { /* noop */ }
      }
      setState(WS_STATE.CLOSED, { manual: true });
      return { ok: true };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      manualClose = true;
      clearReconnectTimer();
      clearHeartbeatTimers();
      outQueue.length = 0;
      if (socket) {
        const sock = socket;
        socket = null;
        detachSocket(sock);
        try { sock.close(); } catch { /* noop */ }
      }
      setState(WS_STATE.CLOSED, { disposed: true });
    },
    send(type, payload = {}, room) {
      return sendEnvelope({ type, payload, room });
    },
    getState() { return state; },
    getQueueSize() { return outQueue.length; },
    getSeq() { return seq; },
    getIgnoredNonStringFrames() { return ignoredNonStringFrames; },
    isDisposed() { return disposed; },
  };
}
