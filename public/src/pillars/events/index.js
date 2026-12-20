import { EVENTS_SCHEMA_VERSION, createDemoEvents, validateEventRecord, validateEventsList } from "./schema.js";
import { classifyEvent, getActiveEvents as activeEvents, getUpcomingEvents as upcomingEvents, getPastEvents as pastEvents, exportEventIcs as exportIcs, expandRecurringEvent, detectConflicts } from "./scheduler.js";
import { createRsvpStore, toggleRsvp as toggleRsvpStore, getRsvpStatus, getEventRsvpCounts, toggleBookmark, serializeRsvpStore, parseRsvpStore } from "./rsvp-store.js";

export const EVENTS_PILLAR_ID = "events";
export const EVENTS_PILLAR_VERSION = 1;

function isPlainObject(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
function isFiniteNum(v) { return typeof v === "number" && Number.isFinite(v); }
function clone(v) { return structuredClone(v); }
function failure(code, error, pillar) { return { ok: false, code, error, pillar }; }

export function listDemoEvents() {
  return createDemoEvents().map((e) => ({ ...e, recurrence: e.recurrence ? { ...e.recurrence } : null }));
}

function makeState(events) {
  return {
    version: EVENTS_SCHEMA_VERSION,
    events: clone(events),
    rsvps: createRsvpStore()
  };
}

export function init(options = {}) {
  if (!isPlainObject(options)) throw new TypeError("options: expected a plain object");
  const events = options.events === undefined ? createDemoEvents() : options.events;
  const errors = validateEventsList(events);
  if (errors.length) throw new Error(`Invalid events: ${errors[0]}`);
  return { id: EVENTS_PILLAR_ID, version: EVENTS_PILLAR_VERSION, status: "ready", state: makeState(events) };
}

function guard(pillar) {
  if (!isPlainObject(pillar)) return { ok: false, code: "invalid-pillar", error: "pillar: expected plain object" };
  if (pillar.id !== EVENTS_PILLAR_ID || pillar.version !== EVENTS_PILLAR_VERSION) return { ok: false, code: "invalid-pillar", error: "pillar: wrong id/version" };
  if (pillar.status === "disposed") return { ok: false, code: "pillar-disposed", error: "pillar has been disposed" };
  if (pillar.status !== "ready") return { ok: false, code: "invalid-pillar", error: "pillar.status: invalid" };
  if (!isPlainObject(pillar.state) || !Array.isArray(pillar.state.events)) return { ok: false, code: "invalid-pillar", error: "pillar.state: invalid" };
  return { ok: true };
}

function withState(pillar, nextState, payload = {}) {
  return { ok: true, code: payload.code || "ok", error: "", ...payload, pillar: { ...pillar, state: nextState } };
}

export function getActiveEvents(pillar, nowMs) {
  const g = guard(pillar); if (!g.ok) return [];
  if (!Number.isInteger(nowMs)) return [];
  return activeEvents(expandAll(pillar.state.events, nowMs), nowMs);
}

export function getUpcomingEvents(pillar, nowMs) {
  const g = guard(pillar); if (!g.ok) return [];
  if (!Number.isInteger(nowMs)) return [];
  return upcomingEvents(expandAll(pillar.state.events, nowMs), nowMs);
}

export function getPastEventsList(pillar, nowMs) {
  const g = guard(pillar); if (!g.ok) return [];
  if (!Number.isInteger(nowMs)) return [];
  return pastEvents(expandAll(pillar.state.events, nowMs), nowMs);
}

function expandAll(events, nowMs) {
  const out = [];
  for (const event of Array.isArray(events) ? events : []) {
    const expanded = expandRecurringEvent(event, { fromMs: Math.max(0, nowMs - 366 * 24 * 60 * 60 * 1000), untilMs: nowMs + 366 * 24 * 60 * 60 * 1000 });
    if (expanded.ok) out.push(...expanded.occurrences);
    else out.push({ ...event });
  }
  return out;
}

export function listEvents(pillar, options = {}) {
  const g = guard(pillar); if (!g.ok) return [];
  const nowMs = Number.isInteger(options.nowMs) ? options.nowMs : 0;
  const filter = typeof options.filter === "string" ? options.filter : "all";
  const all = expandAll(pillar.state.events, nowMs).map((e) => ({ ...e, status: classifyEvent(e, nowMs) }));
  if (filter === "all") return all.sort((a,b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
  return all.filter((e) => e.status === filter).sort((a,b) => a.startMs - b.startMs || a.id.localeCompare(b.id));
}

export function toggleRsvp(pillar, input) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  if (!isPlainObject(input)) return failure("invalid-input", "input: expected object", pillar);
  const event = pillar.state.events.find((e) => e.id === input.eventId);
  if (!event) return failure("unknown-event", "event not found", pillar);
  const result = toggleRsvpStore(pillar.state.rsvps, { ...input, maxCapacity: event.maxCapacity });
  if (!result.ok) return failure(result.error, result.error, pillar);
  const next = clone(pillar.state);
  next.rsvps = result.store;
  return withState(pillar, next, { code: "rsvp-updated", action: result.action, status: result.status, counts: getEventRsvpCounts(next.rsvps, input.eventId) });
}

export function exportEventIcs(pillar, eventId, options = {}) {
  const g = guard(pillar); if (!g.ok) return { ok: false, error: g.error, ics: null };
  const event = pillar.state.events.find((e) => e.id === eventId);
  if (!event) return { ok: false, error: "unknown-event", ics: null };
  return exportIcs(event, options);
}

export function getConflicts(pillar) {
  const g = guard(pillar); if (!g.ok) return [];
  return detectConflicts(pillar.state.events);
}

export function getRsvp(pillar, eventId, token) {
  const g = guard(pillar); if (!g.ok) return { status: "none", counts: { confirmed: 0, waitlist: 0 } };
  return { status: getRsvpStatus(pillar.state.rsvps, eventId, token), counts: getEventRsvpCounts(pillar.state.rsvps, eventId) };
}

export function update(pillar, dtMs = 0) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  if (!isFiniteNum(dtMs) || dtMs < 0 || dtMs > 60000) return failure("invalid-dt", "dtMs: 0..60000", pillar);
  // No internal timers; state is deterministic. update is a no-op tick that validates liveness.
  return withState(pillar, clone(pillar.state), { code: "updated", dtMs });
}

export function dispose(pillar) {
  if (!isPlainObject(pillar)) return failure("invalid-pillar", "pillar: expected plain object", null);
  if (pillar.id !== EVENTS_PILLAR_ID || pillar.version !== EVENTS_PILLAR_VERSION) return failure("invalid-pillar", "pillar: wrong id/version", pillar);
  if (pillar.status === "disposed") return { ok: true, code: "already-disposed", error: "", pillar };
  if (pillar.status !== "ready") return failure("invalid-pillar", "pillar.status: invalid", pillar);
  return { ok: true, code: "disposed", error: "", pillar: { ...pillar, status: "disposed", state: null } };
}

export function createEventsPillar(options = {}) {
  return init(options);
}
