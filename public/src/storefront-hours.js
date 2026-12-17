// Storefront opening-hours and time-zone availability evaluator.
// Pure and platform-neutral: no DOM, storage, network, timers, or locale UI.
// It reads declarative weekly schedules and date exceptions, converts an epoch
// instant into local wall-clock time with the standard Intl time-zone data, and
// reports open / closing-soon / closed plus the next wall-clock transition.

export const STOREFRONT_HOURS_VERSION = 1;
export const WEEKDAYS = Object.freeze(["sun", "mon", "tue", "wed", "thu", "fri", "sat"]);
export const AVAILABILITY_STATES = Object.freeze(["open", "closing-soon", "closed"]);
export const DEFAULT_CLOSING_SOON_MINUTES = 30;
export const MAX_CLOSING_SOON_MINUTES = 240;
export const MAX_STOREFRONTS = 64;
export const MAX_WINDOWS_PER_DAY = 6;
export const MAX_EXCEPTIONS = 32;
export const MAX_DAY_REASON = 120;
export const MAX_NEXT_OPEN_SEARCH_DAYS = 366;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_ZONE_PATTERN = /^[A-Za-z0-9_+\-/:.]{1,64}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const MAX_INSTANT = 8640000000000000;

const DOCUMENT_KEYS = new Set(["version", "storefronts"]);
const STOREFRONT_KEYS = new Set(["storefrontId", "timeZone", "weekly"]);
const OPTIONAL_STOREFRONT_KEYS = new Set(["closingSoonMinutes", "exceptions"]);
const ALL_STOREFRONT_KEYS = new Set([...STOREFRONT_KEYS, ...OPTIONAL_STOREFRONT_KEYS]);
const WEEKLY_KEYS = new Set(WEEKDAYS);
const WINDOW_KEYS = new Set(["open", "close"]);
const EXCEPTION_KEYS = new Set(["date", "closed", "windows", "reason"]);
const OPTIONAL_EXCEPTION_KEYS = new Set(["closed", "windows", "reason"]);

const formatterCache = new Map();

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  return value.trim().length >= minLength && value.length <= maxLength;
}

function isId(value) {
  return typeof value === "string" && value.length <= 48 && ID_PATTERN.test(value);
}

function checkKeys(value, allowed, label, errors, optional = null) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (optional?.has(key)) continue;
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function isTimeZone(value) {
  if (typeof value !== "string" || !TIME_ZONE_PATTERN.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function parseClockTime(value) {
  if (typeof value !== "string") return null;
  const match = TIME_PATTERN.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatClockMinutes(minutes) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function isValidDateKey(value) {
  if (typeof value !== "string") return false;
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validateWindows(windows, label, errors) {
  if (!Array.isArray(windows)) {
    errors.push(`${label}: expected an array`);
    return;
  }
  if (windows.length > MAX_WINDOWS_PER_DAY) {
    errors.push(`${label}: at most ${MAX_WINDOWS_PER_DAY} windows are allowed`);
  }
  let previousClose = -1;
  windows.forEach((window, index) => {
    const windowLabel = `${label}[${index}]`;
    if (!isPlainObject(window)) {
      errors.push(`${windowLabel}: expected a plain object`);
      return;
    }
    checkKeys(window, WINDOW_KEYS, windowLabel, errors);
    const open = parseClockTime(window.open);
    const close = parseClockTime(window.close);
    if (open === null) errors.push(`${windowLabel}.open: expected a 24-hour time such as "09:30"`);
    if (close === null) errors.push(`${windowLabel}.close: expected a 24-hour time such as "17:00"`);
    if (open === null || close === null) return;
    if (open >= close) {
      errors.push(`${windowLabel}: open must be earlier than close on the same day`);
      return;
    }
    if (open < previousClose) errors.push(`${windowLabel}: windows must be sorted and non-overlapping`);
    previousClose = close;
  });
}

function validateWeekly(weekly, label, errors) {
  if (!isPlainObject(weekly)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(weekly, WEEKLY_KEYS, label, errors);
  for (const day of WEEKDAYS) {
    if (day in weekly) validateWindows(weekly[day], `${label}.${day}`, errors);
  }
}

function validateException(exception, label, seenDates, errors) {
  if (!isPlainObject(exception)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(exception, EXCEPTION_KEYS, label, errors, OPTIONAL_EXCEPTION_KEYS);
  if (!isValidDateKey(exception.date)) {
    errors.push(`${label}.date: expected a real calendar date such as "2026-12-25"`);
  } else {
    if (seenDates.has(exception.date)) errors.push(`${label}.date: duplicate exception for "${exception.date}"`);
    seenDates.add(exception.date);
  }
  const hasClosed = "closed" in exception;
  const hasWindows = "windows" in exception;
  if (hasClosed && hasWindows) errors.push(`${label}: use either closed or windows, not both`);
  if (!hasClosed && !hasWindows) errors.push(`${label}: expected closed or windows`);
  if (hasClosed && exception.closed !== true) errors.push(`${label}.closed: expected true`);
  if (hasWindows) validateWindows(exception.windows, `${label}.windows`, errors);
  if ("reason" in exception && !isBoundedText(exception.reason, 0, MAX_DAY_REASON)) {
    errors.push(`${label}.reason: expected at most ${MAX_DAY_REASON} printable characters`);
  }
}

function validateScheduleEntry(schedule, label, errors, seenStorefrontIds) {
  if (!isPlainObject(schedule)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(schedule, ALL_STOREFRONT_KEYS, label, errors, OPTIONAL_STOREFRONT_KEYS);
  if (!isId(schedule.storefrontId)) {
    errors.push(`${label}.storefrontId: expected a kebab-case identifier`);
  } else {
    if (seenStorefrontIds.has(schedule.storefrontId)) {
      errors.push(`${label}.storefrontId: duplicate storefront "${schedule.storefrontId}"`);
    }
    seenStorefrontIds.add(schedule.storefrontId);
  }
  if (!isTimeZone(schedule.timeZone)) {
    errors.push(`${label}.timeZone: expected a valid IANA time zone such as "America/New_York" or "UTC"`);
  }
  if ("closingSoonMinutes" in schedule) {
    if (
      !Number.isInteger(schedule.closingSoonMinutes) ||
      schedule.closingSoonMinutes < 0 ||
      schedule.closingSoonMinutes > MAX_CLOSING_SOON_MINUTES
    ) {
      errors.push(
        `${label}.closingSoonMinutes: expected an integer from 0 to ${MAX_CLOSING_SOON_MINUTES}`
      );
    }
  }
  validateWeekly(schedule.weekly, `${label}.weekly`, errors);
  if ("exceptions" in schedule) {
    if (!Array.isArray(schedule.exceptions)) {
      errors.push(`${label}.exceptions: expected an array`);
    } else {
      if (schedule.exceptions.length > MAX_EXCEPTIONS) {
        errors.push(`${label}.exceptions: at most ${MAX_EXCEPTIONS} exceptions are allowed`);
      }
      const seenDates = new Set();
      schedule.exceptions.forEach((exception, index) => {
        validateException(exception, `${label}.exceptions[${index}]`, seenDates, errors);
      });
    }
  }
}

export function validateStorefrontSchedule(schedule) {
  const errors = [];
  validateScheduleEntry(schedule, "storefront", errors, new Set());
  return errors;
}

export function validateStorefrontHours(hoursDocument) {
  const errors = [];
  if (!isPlainObject(hoursDocument)) return ["hoursDocument: expected a plain object"];
  checkKeys(hoursDocument, DOCUMENT_KEYS, "hoursDocument", errors);
  if (hoursDocument.version !== STOREFRONT_HOURS_VERSION) {
    errors.push(`hoursDocument.version: expected ${STOREFRONT_HOURS_VERSION}`);
  }
  if (!Array.isArray(hoursDocument.storefronts)) {
    errors.push("hoursDocument.storefronts: expected an array");
    return errors;
  }
  if (hoursDocument.storefronts.length > MAX_STOREFRONTS) {
    errors.push(`hoursDocument.storefronts: at most ${MAX_STOREFRONTS} storefronts are allowed`);
  }
  const seenStorefrontIds = new Set();
  hoursDocument.storefronts.forEach((schedule, index) => {
    validateScheduleEntry(schedule, `hoursDocument.storefronts[${index}]`, errors, seenStorefrontIds);
  });
  return errors;
}

export function parseStorefrontHours(raw) {
  if (typeof raw !== "string") {
    return { ok: false, hoursDocument: null, errors: ["hoursDocument: expected JSON text"] };
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, hoursDocument: null, errors: ["hoursDocument: invalid JSON"] };
  }
  const errors = validateStorefrontHours(data);
  if (errors.length) return { ok: false, hoursDocument: null, errors };
  return { ok: true, hoursDocument: structuredClone(data), errors: [] };
}

export function serializeStorefrontHours(hoursDocument) {
  const errors = validateStorefrontHours(hoursDocument);
  if (errors.length) throw new Error(`Invalid storefront hours: ${errors.join("; ")}`);
  return JSON.stringify(hoursDocument);
}

export function getStorefrontSchedule(hoursDocument, storefrontId) {
  if (!isPlainObject(hoursDocument) || !Array.isArray(hoursDocument.storefronts)) return null;
  const schedule = hoursDocument.storefronts.find(
    entry => isPlainObject(entry) && entry.storefrontId === storefrontId
  );
  return schedule ? structuredClone(schedule) : null;
}

export function describeStorefrontHours(hoursDocument) {
  const errors = validateStorefrontHours(hoursDocument);
  if (errors.length) return `Storefront hours unavailable: ${errors[0]}`;
  const zones = new Set(hoursDocument.storefronts.map(schedule => schedule.timeZone));
  let windowCount = 0;
  for (const schedule of hoursDocument.storefronts) {
    for (const day of WEEKDAYS) windowCount += schedule.weekly[day].length;
    for (const exception of schedule.exceptions ?? []) windowCount += exception.windows?.length ?? 0;
  }
  return `Storefront hours: ${hoursDocument.storefronts.length} storefront(s) across ${zones.size} time zone(s) with ${windowCount} weekly/exception window(s).`;
}

function getFormatter(timeZone) {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
}

function getLocalParts(instantMs, timeZone) {
  const values = {};
  for (const part of getFormatter(timeZone).formatToParts(new Date(instantMs))) {
    if (part.type !== "literal") values[part.type] = part.value;
  }
  const year = Number(values.year);
  const month = Number(values.month);
  const day = Number(values.day);
  return {
    year,
    month,
    day,
    hour: Number(values.hour),
    minute: Number(values.minute),
    weekdayIndex: new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  };
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function getDayPlan(schedule, parts, dayOffset) {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset));
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const dateKey = `${year}-${pad2(month)}-${pad2(day)}`;
  const weekdayIndex = date.getUTCDay();
  const exception = (schedule.exceptions ?? []).find(entry => entry.date === dateKey);
  if (exception) {
    return {
      dateKey,
      weekdayIndex,
      source: "exception",
      windows: exception.closed ? [] : exception.windows,
      reason: exception.reason ?? ""
    };
  }
  return {
    dateKey,
    weekdayIndex,
    source: "weekly",
    windows: schedule.weekly[WEEKDAYS[weekdayIndex]],
    reason: ""
  };
}

function availabilityFailure(code, error) {
  return {
    ok: false,
    code,
    error,
    storefrontId: null,
    timeZone: "",
    state: "closed",
    localDate: "",
    localWeekday: "",
    localMinutes: 0,
    localTime: "",
    daySource: "weekly",
    dayReason: "",
    window: null,
    minutesUntilClose: null,
    nextChange: null,
    reason: ""
  };
}

export function resolveStorefrontAvailability(schedule, instantMs) {
  const scheduleErrors = validateStorefrontSchedule(schedule);
  if (scheduleErrors.length) return availabilityFailure("invalid-schedule", scheduleErrors[0]);
  if (!isFiniteNumber(instantMs) || Math.abs(instantMs) > MAX_INSTANT) {
    return availabilityFailure("invalid-instant", "instantMs must be a finite epoch-millisecond number.");
  }
  let parts;
  try {
    parts = getLocalParts(instantMs, schedule.timeZone);
  } catch {
    return availabilityFailure("invalid-instant", "instantMs is outside the supported date range.");
  }
  const closingSoonMinutes =
    "closingSoonMinutes" in schedule ? schedule.closingSoonMinutes : DEFAULT_CLOSING_SOON_MINUTES;
  const nowMinutes = parts.hour * 60 + parts.minute;
  const today = getDayPlan(schedule, parts, 0);

  let activeWindow = null;
  for (const window of today.windows) {
    const open = parseClockTime(window.open);
    const close = parseClockTime(window.close);
    if (nowMinutes >= open && nowMinutes < close) {
      activeWindow = { open: window.open, close: window.close, openMinutes: open, closeMinutes: close };
      break;
    }
  }

  let state = "closed";
  let minutesUntilClose = null;
  let nextChange = null;
  if (activeWindow) {
    minutesUntilClose = activeWindow.closeMinutes - nowMinutes;
    state = minutesUntilClose <= closingSoonMinutes ? "closing-soon" : "open";
    nextChange = {
      kind: "close",
      localDate: today.dateKey,
      localWeekday: WEEKDAYS[today.weekdayIndex],
      localMinutes: activeWindow.closeMinutes,
      localTime: activeWindow.close,
      wallClockMinutesUntil: minutesUntilClose
    };
  } else {
    const hasAnyOpenings =
      WEEKDAYS.some(day => schedule.weekly[day].length > 0) ||
      (schedule.exceptions ?? []).some(exception => (exception.windows?.length ?? 0) > 0);
    if (hasAnyOpenings) {
      search: for (let dayOffset = 0; dayOffset <= MAX_NEXT_OPEN_SEARCH_DAYS; dayOffset += 1) {
        const plan = getDayPlan(schedule, parts, dayOffset);
        for (const window of plan.windows) {
          const open = parseClockTime(window.open);
          if (dayOffset === 0 && open <= nowMinutes) continue;
          nextChange = {
            kind: "open",
            localDate: plan.dateKey,
            localWeekday: WEEKDAYS[plan.weekdayIndex],
            localMinutes: open,
            localTime: window.open,
            wallClockMinutesUntil: dayOffset * 1440 + open - nowMinutes
          };
          break search;
        }
      }
    }
  }

  let reason;
  if (state === "open") {
    reason = `Open until ${activeWindow.close}.`;
  } else if (state === "closing-soon") {
    reason = `Closing soon: ${activeWindow.close} in ${minutesUntilClose} minute(s).`;
  } else if (nextChange) {
    reason = `Closed; opens ${nextChange.localWeekday} ${nextChange.localTime} (in ${nextChange.wallClockMinutesUntil} minute(s)).`;
  } else {
    reason = "Closed; no upcoming opening hours.";
  }
  if (today.source === "exception" && today.reason) reason = `${reason} Today: ${today.reason}.`;

  return {
    ok: true,
    code: "resolved",
    error: "",
    storefrontId: schedule.storefrontId,
    timeZone: schedule.timeZone,
    state,
    localDate: today.dateKey,
    localWeekday: WEEKDAYS[today.weekdayIndex],
    localMinutes: nowMinutes,
    localTime: formatClockMinutes(nowMinutes),
    daySource: today.source,
    dayReason: today.reason,
    window: activeWindow ? { open: activeWindow.open, close: activeWindow.close } : null,
    minutesUntilClose,
    nextChange,
    reason
  };
}

export function describeStorefrontAvailability(result) {
  if (!isPlainObject(result) || result.ok !== true) {
    const reason =
      isPlainObject(result) && typeof result.error === "string" && result.error ? result.error : "invalid result";
    return `Storefront availability unavailable: ${reason}`;
  }
  return `Storefront availability: ${result.storefrontId} is ${result.state} on ${result.localWeekday} at ${result.localTime} (${result.timeZone}). ${result.reason}`;
}
