import test from "node:test";
import assert from "node:assert/strict";

import {
  init,
  update,
  dispose,
  getActiveEvents,
  getUpcomingEvents,
  toggleRsvp,
  exportEventIcs,
  getConflicts,
  listDemoEvents
} from "../public/src/pillars/events/index.js";
import { validateEventRecord } from "../public/src/pillars/events/schema.js";
import { expandRecurringEvent, detectConflicts, exportEventIcs as exportIcsDirect } from "../public/src/pillars/events/scheduler.js";
import { createRsvpStore, toggleRsvp as toggleRsvpStore, serializeRsvpStore, parseRsvpStore, getRsvpStatus } from "../public/src/pillars/events/rsvp-store.js";

const baseEvent = {
  id: "evt-test",
  titleHe: "אירוע בדיקה",
  titleEn: "Test Event",
  realm: "era",
  worldId: "atlantic-ave",
  zone: "safe-hall",
  safeZone: true,
  startMs: 1000,
  endMs: 2000,
  category: "study-session",
  maxCapacity: 2,
  recurrence: null
};

test("events schema: rejects unsafe or PII-bearing events", () => {
  assert.deepEqual(validateEventRecord(baseEvent), []);
  const badZone = validateEventRecord({ ...baseEvent, safeZone: false });
  assert.ok(badZone.some((e) => e.includes("safe zones")));
  const pii = validateEventRecord({ ...baseEvent, email: "x@example.com" });
  assert.ok(pii.some((e) => e.includes("PII")));
});

test("events scheduler: detects overlaps and recurrence expansion is bounded", () => {
  const a = { ...baseEvent, id: "a", startMs: 1000, endMs: 2000 };
  const b = { ...baseEvent, id: "b", startMs: 1500, endMs: 2500 };
  const c = { ...baseEvent, id: "c", startMs: 2000, endMs: 3000 }; // touches a at boundary, overlaps b
  const conflicts = detectConflicts([a, b, c]);
  assert.equal(conflicts.length, 2);
  assert.ok(conflicts.some((x) => x.aId === "a" && x.bId === "b"));
  assert.ok(conflicts.some((x) => x.aId === "b" && x.bId === "c"));

  const recurring = { ...baseEvent, id: "rec", startMs: 0, endMs: 1000, recurrence: { freq: "daily", interval: 1, count: 5 } };
  const expanded = expandRecurringEvent(recurring, { fromMs: 0, untilMs: 10 * 24 * 60 * 60 * 1000 });
  assert.equal(expanded.ok, true);
  assert.equal(expanded.occurrences.length, 5);
  assert.equal(expanded.occurrences[0].id, "rec");
  assert.equal(expanded.occurrences[1].id, "rec__r2");

  // bounded by horizon
  const huge = expandRecurringEvent({ ...baseEvent, id: "huge", recurrence: { freq: "daily", interval: 1, count: 52 } }, { fromMs: 0, untilMs: 2 * 24 * 60 * 60 * 1000 });
  assert.ok(huge.occurrences.length <= 3);
});

test("events rsvp: anonymous capacity, FIFO waitlist, and snapshot round-trip", () => {
  let store = createRsvpStore();
  const e = { eventId: "evt-test", token: "tok_aaaa1111", maxCapacity: 1, nowMs: 1000 };
  const r1 = toggleRsvpStore(store, e);
  assert.equal(r1.ok, true);
  assert.equal(r1.status, "confirmed");
  store = r1.store;

  const r2 = toggleRsvpStore(store, { eventId: "evt-test", token: "tok_bbbb2222", maxCapacity: 1, nowMs: 1001 });
  assert.equal(r2.ok, true);
  assert.equal(r2.status, "waitlist");
  store = r2.store;

  // cancel confirmed -> waitlist promoted FIFO
  const r3 = toggleRsvpStore(store, e);
  assert.equal(r3.ok, true);
  assert.equal(r3.action, "cancelled");
  store = r3.store;
  assert.equal(getRsvpStatus(store, "evt-test", "tok_bbbb2222"), "confirmed");

  // PII rejected
  const bad = toggleRsvpStore(store, { eventId: "evt-test", token: "tok_cccc3333", maxCapacity: 1, nowMs: 1002, email: "x@y.com" });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, "forbidden-pii");

  const raw = serializeRsvpStore(store);
  const parsed = parseRsvpStore(raw);
  assert.deepEqual(parsed, store);
});

test("events ICS: strict escaping and CRLF output", () => {
  const ev = { ...baseEvent, titleEn: "Hello, world; test\\new\nline" };
  const res = exportIcsDirect(ev, { locale: "en", dtStampMs: 1000 });
  assert.equal(res.ok, true);
  assert.ok(res.ics.includes("BEGIN:VCALENDAR\r\n"));
  assert.ok(res.ics.includes("END:VCALENDAR\r\n"));
  assert.ok(res.ics.includes("SUMMARY:Hello\\, world\\; test\\\\new\\nline"));
  assert.ok(res.ics.includes("UID:evt-test@mulyon.local"));
  assert.ok(res.ics.endsWith("\r\n"));
  // all newlines are CRLF
  assert.equal(res.ics.replace(/\r\n/g, "").includes("\n"), false);
});

test("events pillar: init/list/toggle/export/dispose lifecycle", () => {
  let p = init();
  assert.equal(p.status, "ready");
  const demos = listDemoEvents();
  assert.ok(demos.length >= 2);
  assert.ok(demos.some((e) => e.worldId === "atlantic-ave"));
  assert.ok(demos.some((e) => e.worldId === "greenpoint"));

  const upcoming = getUpcomingEvents(p, 1700000000000);
  assert.ok(upcoming.length >= 1);

  const active = getActiveEvents(p, 1710000000100);
  assert.ok(active.some((e) => e.id === "evt-atlantic-architecture-tour"));

  const toggled = toggleRsvp(p, { eventId: "evt-atlantic-architecture-tour", token: "tok_localuser1", nowMs: 1700000000000 });
  assert.equal(toggled.ok, true);
  assert.equal(toggled.status, "confirmed");
  p = toggled.pillar;

  const ics = exportEventIcs(p, "evt-atlantic-architecture-tour", { locale: "en", dtStampMs: 1700000000000 });
  assert.equal(ics.ok, true);
  assert.ok(ics.ics.includes("Atlantic Avenue Architecture Tour"));

  const upd = update(p, 16);
  assert.equal(upd.ok, true);
  p = upd.pillar;

  const conflicts = getConflicts(p);
  assert.ok(Array.isArray(conflicts));

  const d = dispose(p);
  assert.equal(d.ok, true);
  assert.equal(d.pillar.status, "disposed");
  assert.equal(dispose(d.pillar).code, "already-disposed");
  assert.deepEqual(getUpcomingEvents(d.pillar, 1700000000000), []);
});
