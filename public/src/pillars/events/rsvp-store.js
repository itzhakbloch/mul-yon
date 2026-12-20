import { MAX_CAPACITY, MAX_RSVPS } from "./schema.js";

function isPlainObject(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
function isId(v) { return typeof v === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 64; }
function isToken(v) { return typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v); }

const FORBIDDEN_PII = new Set(["email", "phone", "address", "fullName", "realName", "name", "birthDate", "dob", "contact"]);

function hasForbiddenPii(value) {
  if (!isPlainObject(value)) return false;
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_PII.has(k)) return true;
    if (isPlainObject(v) && hasForbiddenPii(v)) return true;
  }
  return false;
}

export function createRsvpStore() {
  return { version: 1, entries: [], bookmarks: [] };
}

function cloneStore(store) {
  const base = isPlainObject(store) ? store : createRsvpStore();
  return {
    version: 1,
    entries: Array.isArray(base.entries) ? base.entries.map((e) => ({ ...e })) : [],
    bookmarks: Array.isArray(base.bookmarks) ? base.bookmarks.map((b) => ({ ...b })) : []
  };
}

function countActive(entries, eventId) {
  return entries.filter((e) => e.eventId === eventId && e.status === "confirmed").length;
}

function queueForEvent(entries, eventId) {
  return entries
    .filter((e) => e.eventId === eventId && e.status === "waitlist")
    .slice()
    .sort((a, b) => a.createdAtMs - b.createdAtMs || (a.token < b.token ? -1 : a.token > b.token ? 1 : 0));
}

export function toggleRsvp(store, input) {
  if (!isPlainObject(input)) return { ok: false, error: "invalid-input", store: cloneStore(store) };
  if (hasForbiddenPii(input)) return { ok: false, error: "forbidden-pii", store: cloneStore(store) };
  const { eventId, token, maxCapacity, nowMs } = input;
  if (!isId(eventId)) return { ok: false, error: "invalid-event-id", store: cloneStore(store) };
  if (!isToken(token)) return { ok: false, error: "invalid-token", store: cloneStore(store) };
  if (!Number.isInteger(maxCapacity) || maxCapacity < 1 || maxCapacity > MAX_CAPACITY) return { ok: false, error: "invalid-capacity", store: cloneStore(store) };
  if (!Number.isInteger(nowMs) || nowMs < 0) return { ok: false, error: "invalid-time", store: cloneStore(store) };

  const next = cloneStore(store);
  const existingIndex = next.entries.findIndex((e) => e.eventId === eventId && e.token === token && (e.status === "confirmed" || e.status === "waitlist"));

  if (existingIndex >= 0) {
    // cancel
    const removed = next.entries[existingIndex];
    next.entries.splice(existingIndex, 1);
    // promote FIFO waitlist if a confirmed spot opened
    if (removed.status === "confirmed") {
      const queue = queueForEvent(next.entries, eventId);
      if (queue.length > 0) {
        const promote = next.entries.find((e) => e.eventId === eventId && e.token === queue[0].token && e.status === "waitlist");
        if (promote) promote.status = "confirmed";
      }
    }
    return { ok: true, error: null, action: "cancelled", status: "cancelled", store: next };
  }

  if (next.entries.length >= MAX_RSVPS) return { ok: false, error: "store-limit", store: next };
  const confirmedCount = countActive(next.entries, eventId);
  const status = confirmedCount < maxCapacity ? "confirmed" : "waitlist";
  next.entries.push({ eventId, token, status, createdAtMs: nowMs });
  return { ok: true, error: null, action: status === "confirmed" ? "confirmed" : "waitlisted", status, store: next };
}

export function getRsvpStatus(store, eventId, token) {
  const base = isPlainObject(store) && Array.isArray(store.entries) ? store.entries : [];
  const found = base.find((e) => e.eventId === eventId && e.token === token && (e.status === "confirmed" || e.status === "waitlist"));
  return found ? found.status : "none";
}

export function getEventRsvpCounts(store, eventId) {
  const base = isPlainObject(store) && Array.isArray(store.entries) ? store.entries : [];
  const confirmed = base.filter((e) => e.eventId === eventId && e.status === "confirmed").length;
  const waitlist = base.filter((e) => e.eventId === eventId && e.status === "waitlist").length;
  return { confirmed, waitlist };
}

export function toggleBookmark(store, eventId, token) {
  if (!isId(eventId)) return { ok: false, error: "invalid-event-id", store: cloneStore(store) };
  if (!isToken(token)) return { ok: false, error: "invalid-token", store: cloneStore(store) };
  const next = cloneStore(store);
  const idx = next.bookmarks.findIndex((b) => b.eventId === eventId && b.token === token);
  if (idx >= 0) {
    next.bookmarks.splice(idx, 1);
    return { ok: true, error: null, active: false, store: next };
  }
  next.bookmarks.push({ eventId, token });
  next.bookmarks.sort((a, b) => (a.eventId + a.token).localeCompare(b.eventId + b.token));
  return { ok: true, error: null, active: true, store: next };
}

export function serializeRsvpStore(store) {
  return JSON.stringify(cloneStore(store));
}

export function parseRsvpStore(raw) {
  if (typeof raw !== "string" || !raw.trim()) return createRsvpStore();
  try {
    const data = JSON.parse(raw);
    if (!isPlainObject(data)) return createRsvpStore();
    const next = createRsvpStore();
    if (Array.isArray(data.entries)) {
      for (const e of data.entries) {
        if (!isPlainObject(e)) continue;
        if (!isId(e.eventId) || !isToken(e.token)) continue;
        if (e.status !== "confirmed" && e.status !== "waitlist") continue;
        if (!Number.isInteger(e.createdAtMs) || e.createdAtMs < 0) continue;
        if (hasForbiddenPii(e)) continue;
        next.entries.push({ eventId: e.eventId, token: e.token, status: e.status, createdAtMs: e.createdAtMs });
        if (next.entries.length >= MAX_RSVPS) break;
      }
    }
    if (Array.isArray(data.bookmarks)) {
      const seen = new Set();
      for (const b of data.bookmarks) {
        if (!isPlainObject(b)) continue;
        if (!isId(b.eventId) || !isToken(b.token)) continue;
        const k = `${b.eventId}|${b.token}`;
        if (seen.has(k)) continue;
        seen.add(k);
        next.bookmarks.push({ eventId: b.eventId, token: b.token });
      }
      next.bookmarks.sort((a, b) => (a.eventId + a.token).localeCompare(b.eventId + b.token));
    }
    return next;
  } catch {
    return createRsvpStore();
  }
}
