export const EVENTS_SCHEMA_VERSION = 1;

export const EVENT_CATEGORIES = Object.freeze([
  "architecture-tour",
  "science-talk",
  "cleanup-day",
  "arcade-tournament",
  "free-roam-meetup",
  "study-session"
]);

export const EVENT_REALMS = Object.freeze(["real-world", "era", "fiction"]);
export const EVENT_STATUSES = Object.freeze(["upcoming", "active", "past"]);
export const RECURRENCE_FREQS = Object.freeze(["daily", "weekly"]);

export const MAX_EVENTS = 200;
export const MAX_TITLE = 120;
export const MAX_CAPACITY = 500;
export const MAX_RECURRENCE_COUNT = 52;
export const MAX_RECURRENCE_HORIZON_DAYS = 366;
export const MAX_RSVPS = 5000;

function isPlainObject(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
function isFiniteNum(v) { return typeof v === "number" && Number.isFinite(v); }
function isId(v) { return typeof v === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 64; }
function isText(v, max = MAX_TITLE) { return typeof v === "string" && v.trim().length > 0 && v.length <= max; }
function isTs(v) { return Number.isInteger(v) && v >= 0; }

const FORBIDDEN_PII = new Set(["email", "phone", "address", "fullName", "realName", "name", "birthDate", "dob", "contact", "payment"]);

function findForbiddenPii(value, path = "value") {
  const found = [];
  if (!isPlainObject(value)) return found;
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_PII.has(k)) found.push(`${path}.${k}`);
    if (isPlainObject(v)) found.push(...findForbiddenPii(v, `${path}.${k}`));
  }
  return found;
}

export function validateRecurrence(recurrence) {
  const errors = [];
  if (recurrence === null || recurrence === undefined) return errors;
  if (!isPlainObject(recurrence)) return ["recurrence: expected object or null"];
  if (!RECURRENCE_FREQS.includes(recurrence.freq)) errors.push("recurrence.freq: daily|weekly");
  if (!Number.isInteger(recurrence.interval) || recurrence.interval < 1 || recurrence.interval > 30) errors.push("recurrence.interval: 1..30");
  if (!Number.isInteger(recurrence.count) || recurrence.count < 1 || recurrence.count > MAX_RECURRENCE_COUNT) errors.push(`recurrence.count: 1..${MAX_RECURRENCE_COUNT}`);
  return errors;
}

export function validateEventRecord(event) {
  const errors = [];
  if (!isPlainObject(event)) return ["event: expected plain object"];
  const pii = findForbiddenPii(event, "event");
  if (pii.length) errors.push(`event: forbidden PII fields: ${pii.join(",")}`);
  if (!isId(event.id)) errors.push("event.id: invalid");
  if (!isText(event.titleHe, MAX_TITLE)) errors.push("event.titleHe: required");
  if (!isText(event.titleEn, MAX_TITLE)) errors.push("event.titleEn: required");
  if (!EVENT_REALMS.includes(event.realm)) errors.push("event.realm: invalid");
  if (typeof event.worldId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(event.worldId)) errors.push("event.worldId: invalid");
  if (!isText(event.zone, 64)) errors.push("event.zone: required");
  if (event.safeZone !== true) errors.push("event.safeZone: events must be in safe zones (true)");
  if (!isTs(event.startMs)) errors.push("event.startMs: non-negative integer");
  if (!isTs(event.endMs)) errors.push("event.endMs: non-negative integer");
  if (isTs(event.startMs) && isTs(event.endMs) && event.endMs <= event.startMs) errors.push("event.endMs: must be after startMs");
  if (!EVENT_CATEGORIES.includes(event.category)) errors.push("event.category: invalid");
  if (!Number.isInteger(event.maxCapacity) || event.maxCapacity < 1 || event.maxCapacity > MAX_CAPACITY) errors.push("event.maxCapacity: 1..500");
  errors.push(...validateRecurrence(event.recurrence ?? null));
  return errors;
}

export function validateEventsList(events) {
  const errors = [];
  if (!Array.isArray(events)) return ["events: expected array"];
  if (events.length > MAX_EVENTS) errors.push(`events: max ${MAX_EVENTS}`);
  const seen = new Set();
  for (let i = 0; i < events.length; i += 1) {
    for (const err of validateEventRecord(events[i])) errors.push(`events[${i}]: ${err}`);
    if (isPlainObject(events[i]) && typeof events[i].id === "string") {
      if (seen.has(events[i].id)) errors.push(`events[${i}].id: duplicate ${events[i].id}`);
      seen.add(events[i].id);
    }
  }
  return errors;
}

export function createDemoEvents() {
  return [
    {
      id: "evt-atlantic-architecture-tour",
      titleHe: "סיור אדריכלות באטלנטיק אווניו",
      titleEn: "Atlantic Avenue Architecture Tour",
      realm: "era",
      worldId: "atlantic-ave",
      zone: "atlantic-market-hall",
      safeZone: true,
      startMs: 1710000000000,
      endMs: 1710003600000,
      category: "architecture-tour",
      maxCapacity: 20,
      recurrence: null
    },
    {
      id: "evt-greenpoint-science-talk",
      titleHe: "שיחת מדע ימי בגרינפוינט",
      titleEn: "Greenpoint Marine Science Talk",
      realm: "era",
      worldId: "greenpoint",
      zone: "greenpoint-waterfront-safe-zone",
      safeZone: true,
      startMs: 1710086400000,
      endMs: 1710090000000,
      category: "science-talk",
      maxCapacity: 15,
      recurrence: null
    },
    {
      id: "evt-atlantic-study-session",
      titleHe: "שעת לימוד שקטה",
      titleEn: "Quiet Study Session",
      realm: "era",
      worldId: "atlantic-ave",
      zone: "atlantic-library-safe-zone",
      safeZone: true,
      startMs: 1710172800000,
      endMs: 1710176400000,
      category: "study-session",
      maxCapacity: 12,
      recurrence: { freq: "weekly", interval: 1, count: 4 }
    }
  ];
}
