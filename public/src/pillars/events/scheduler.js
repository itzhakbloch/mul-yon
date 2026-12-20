import { MAX_RECURRENCE_COUNT, MAX_RECURRENCE_HORIZON_DAYS, validateEventRecord } from "./schema.js";

function isFiniteNum(v) { return typeof v === "number" && Number.isFinite(v); }
function isPlainObject(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function classifyEvent(event, nowMs) {
  if (!isPlainObject(event) || !Number.isInteger(nowMs)) return "upcoming";
  if (nowMs < event.startMs) return "upcoming";
  if (nowMs >= event.startMs && nowMs < event.endMs) return "active";
  return "past";
}

export function getActiveEvents(events, nowMs) {
  if (!Array.isArray(events) || !Number.isInteger(nowMs)) return [];
  return events.filter((e) => classifyEvent(e, nowMs) === "active").map((e) => ({ ...e }));
}

export function getUpcomingEvents(events, nowMs) {
  if (!Array.isArray(events) || !Number.isInteger(nowMs)) return [];
  return events
    .filter((e) => classifyEvent(e, nowMs) === "upcoming")
    .slice()
    .sort((a, b) => a.startMs - b.startMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((e) => ({ ...e }));
}

export function getPastEvents(events, nowMs) {
  if (!Array.isArray(events) || !Number.isInteger(nowMs)) return [];
  return events.filter((e) => classifyEvent(e, nowMs) === "past").map((e) => ({ ...e }));
}

export function eventsOverlap(a, b) {
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  if (a.worldId !== b.worldId) return false;
  if (a.zone !== b.zone) return false;
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

export function detectConflicts(events) {
  const list = Array.isArray(events) ? events : [];
  const conflicts = [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i];
      const b = list[j];
      if (eventsOverlap(a, b)) {
        conflicts.push({ aId: a.id, bId: b.id, worldId: a.worldId, zone: a.zone, overlapStartMs: Math.max(a.startMs, b.startMs), overlapEndMs: Math.min(a.endMs, b.endMs) });
      }
    }
  }
  return conflicts;
}

export function expandRecurringEvent(event, options = {}) {
  if (!isPlainObject(event)) return { ok: false, error: "invalid-event", occurrences: [] };
  const baseErrors = validateEventRecord({ ...event, recurrence: event.recurrence ?? null });
  if (baseErrors.length) return { ok: false, error: baseErrors[0], occurrences: [] };

  const horizonDays = Number.isInteger(options.horizonDays) ? Math.min(Math.max(options.horizonDays, 1), MAX_RECURRENCE_HORIZON_DAYS) : MAX_RECURRENCE_HORIZON_DAYS;
  const fromMs = Number.isInteger(options.fromMs) ? options.fromMs : event.startMs;
  const untilMs = Number.isInteger(options.untilMs) ? options.untilMs : fromMs + horizonDays * MS_PER_DAY;
  const rec = event.recurrence;
  if (!rec) {
    return { ok: true, error: null, occurrences: [{ ...event, occurrenceIndex: 0, sourceEventId: event.id }] };
  }

  const intervalDays = rec.freq === "daily" ? rec.interval : rec.interval * 7;
  const count = Math.min(rec.count, MAX_RECURRENCE_COUNT);
  const duration = event.endMs - event.startMs;
  const occurrences = [];
  for (let i = 0; i < count; i += 1) {
    const startMs = event.startMs + i * intervalDays * MS_PER_DAY;
    const endMs = startMs + duration;
    if (startMs > untilMs) break;
    if (endMs < fromMs) continue;
    occurrences.push({
      ...event,
      id: i === 0 ? event.id : `${event.id}__r${i + 1}`,
      startMs,
      endMs,
      recurrence: { ...rec },
      occurrenceIndex: i,
      sourceEventId: event.id
    });
  }
  return { ok: true, error: null, occurrences };
}

function pad2(n) { return String(n).padStart(2, "0"); }

export function formatUtcTimestamp(ms) {
  if (!Number.isInteger(ms) || ms < 0) return null;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} UTC`;
}

export function formatUtcIcs(ms) {
  if (!Number.isInteger(ms) || ms < 0) return null;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`;
}

export function escapeIcsText(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldIcsLine(line) {
  // RFC 5545 recommends 75 octets; keep simple by folding on 75 chars (safe for ASCII output we generate).
  const max = 75;
  if (line.length <= max) return [line];
  const parts = [];
  let i = 0;
  while (i < line.length) {
    const chunkSize = i === 0 ? max : max - 1;
    const chunk = line.slice(i, i + chunkSize);
    parts.push(i === 0 ? chunk : ` ${chunk}`);
    i += chunkSize;
  }
  return parts;
}

export function exportEventIcs(event, options = {}) {
  const errors = validateEventRecord(event);
  if (errors.length) return { ok: false, error: errors[0], ics: null };
  const dtStamp = Number.isInteger(options.dtStampMs) ? options.dtStampMs : event.startMs;
  const uid = `${escapeIcsText(event.id)}@mulyon.local`;
  const summary = escapeIcsText(options.locale === "he" ? event.titleHe : event.titleEn);
  const location = escapeIcsText(`${event.worldId}/${event.zone}`);
  const description = escapeIcsText(`Mul-Yon community event (${event.category})`);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mul-Yon//Events//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatUtcIcs(dtStamp)}`,
    `DTSTART:${formatUtcIcs(event.startMs)}`,
    `DTEND:${formatUtcIcs(event.endMs)}`,
    `SUMMARY:${summary}`,
    `LOCATION:${location}`,
    `DESCRIPTION:${description}`,
    `CATEGORIES:${escapeIcsText(event.category)}`,
    "END:VEVENT",
    "END:VCALENDAR"
  ];
  const folded = lines.flatMap(foldIcsLine);
  return { ok: true, error: null, ics: `${folded.join("\r\n")}\r\n` };
}
