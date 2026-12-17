import assert from "node:assert/strict";
import {
  AVAILABILITY_STATES,
  DEFAULT_CLOSING_SOON_MINUTES,
  MAX_CLOSING_SOON_MINUTES,
  MAX_EXCEPTIONS,
  MAX_STOREFRONTS,
  STOREFRONT_HOURS_VERSION,
  WEEKDAYS,
  describeStorefrontAvailability,
  describeStorefrontHours,
  getStorefrontSchedule,
  parseStorefrontHours,
  resolveStorefrontAvailability,
  serializeStorefrontHours,
  validateStorefrontHours,
  validateStorefrontSchedule
} from "../public/src/storefront-hours.js";

const clone = value => structuredClone(value);

assert.equal(STOREFRONT_HOURS_VERSION, 1);
assert.deepEqual([...WEEKDAYS], ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]);
assert.deepEqual([...AVAILABILITY_STATES], ["open", "closing-soon", "closed"]);
assert.equal(DEFAULT_CLOSING_SOON_MINUTES, 30);

const emptyWeek = () => ({ sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] });

const marina = {
  storefrontId: "marina-diner",
  timeZone: "America/New_York",
  closingSoonMinutes: 30,
  weekly: {
    sun: [],
    mon: [{ open: "08:00", close: "20:00" }],
    tue: [{ open: "08:00", close: "20:00" }],
    wed: [{ open: "08:00", close: "20:00" }],
    thu: [
      { open: "08:00", close: "20:00" },
      { open: "22:00", close: "23:30" }
    ],
    fri: [{ open: "08:00", close: "20:00" }],
    sat: [{ open: "10:00", close: "16:00" }]
  },
  exceptions: [{ date: "2026-12-25", closed: true, reason: "Holiday" }]
};

const pharmacy = {
  storefrontId: "corner-pharmacy",
  timeZone: "UTC",
  weekly: emptyWeek()
};

const hoursDocument = { version: 1, storefronts: [marina, pharmacy] };

// ---- Schedule and document validation ----
assert.deepEqual(validateStorefrontSchedule(marina), []);
assert.deepEqual(validateStorefrontHours(hoursDocument), []);

for (const mutate of [
  document => { document.extra = true; },
  document => { document.version = 2; },
  document => { document.storefronts = "none"; },
  document => { document.storefronts.push(clone(document.storefronts[0])); },
  document => { document.storefronts[0].extra = true; },
  document => { delete document.storefronts[0].storefrontId; },
  document => { document.storefronts[0].storefrontId = "Not Kebab"; },
  document => { document.storefronts[0].timeZone = "Mars/Olympus_Mons"; },
  document => { document.storefronts[0].timeZone = "../zone"; },
  document => { document.storefronts[0].closingSoonMinutes = -1; },
  document => { document.storefronts[0].closingSoonMinutes = MAX_CLOSING_SOON_MINUTES + 1; },
  document => { document.storefronts[0].closingSoonMinutes = 1.5; },
  document => { document.storefronts[0].weekly = "always"; },
  document => { delete document.storefronts[0].weekly.thu; },
  document => { document.storefronts[0].weekly.funday = []; },
  document => { document.storefronts[0].weekly.mon = "all-day"; },
  document => { document.storefronts[0].weekly.mon[0].open = "8:00"; },
  document => { document.storefronts[0].weekly.mon[0].close = "24:00"; },
  document => { document.storefronts[0].weekly.mon[0].close = "08:00"; },
  document => { document.storefronts[0].weekly.mon[0].open = "21:00"; },
  document => { document.storefronts[0].weekly.mon[0].extra = true; },
  document => {
    document.storefronts[0].weekly.mon = [
      { open: "08:00", close: "12:00" },
      { open: "11:00", close: "13:00" }
    ];
  },
  document => {
    document.storefronts[0].weekly.mon = [
      { open: "10:00", close: "12:00" },
      { open: "09:00", close: "11:00" }
    ];
  },
  document => {
    document.storefronts[0].weekly.mon = Array.from({ length: 7 }, (_, index) => ({
      open: `${String(index + 8).padStart(2, "0")}:00`,
      close: `${String(index + 9).padStart(2, "0")}:00`
    }));
  },
  document => { document.storefronts[0].exceptions = "holidays"; },
  document => { document.storefronts[0].exceptions.push(clone(document.storefronts[0].exceptions[0])); },
  document => { document.storefronts[0].exceptions[0].date = "2026-02-30"; },
  document => { document.storefronts[0].exceptions[0].closed = false; },
  document => { document.storefronts[0].exceptions[0].windows = [{ open: "09:00", close: "10:00" }]; },
  document => { delete document.storefronts[0].exceptions[0].closed; },
  document => { document.storefronts[0].exceptions[0].reason = "x".repeat(121); },
  document => { document.storefronts[0].exceptions[0].extra = true; },
  document => { document.storefronts[0].exceptions[0].windows = [{ open: "10:00", close: "09:00" }]; },
  document => {
    document.storefronts[0].exceptions = Array.from({ length: MAX_EXCEPTIONS + 1 }, (_, index) => ({
      date: `2026-01-${String((index % 28) + 1).padStart(2, "0")}`,
      closed: true
    }));
  }
]) {
  const bad = clone(hoursDocument);
  mutate(bad);
  assert.ok(validateStorefrontHours(bad).length > 0);
}
assert.ok(validateStorefrontHours(null).length > 0);
assert.ok(validateStorefrontSchedule({}).length > 0);

const tooManyStorefronts = {
  version: 1,
  storefronts: Array.from({ length: MAX_STOREFRONTS + 1 }, (_, index) => ({
    storefrontId: `shop-${index}`,
    timeZone: "UTC",
    weekly: emptyWeek()
  }))
};
assert.ok(validateStorefrontHours(tooManyStorefronts).some(error => /at most 64 storefronts/.test(error)));

// ---- Parse / serialize / lookup / describe ----
const serialized = serializeStorefrontHours(hoursDocument);
const parsed = parseStorefrontHours(serialized);
assert.equal(parsed.ok, true);
assert.deepEqual(parsed.hoursDocument, hoursDocument);
assert.notEqual(parsed.hoursDocument, hoursDocument, "parsed document must be detached");
parsed.hoursDocument.storefronts[0].storefrontId = "mutated";
assert.equal(parseStorefrontHours(serialized).hoursDocument.storefronts[0].storefrontId, "marina-diner");
assert.equal(parseStorefrontHours("not json").ok, false);
assert.equal(parseStorefrontHours(42).ok, false);
assert.equal(parseStorefrontHours(JSON.stringify({ version: 9, storefronts: [] })).ok, false);
assert.throws(() => serializeStorefrontHours({ ...clone(hoursDocument), version: 9 }), /Invalid storefront hours/);

const schedule = getStorefrontSchedule(hoursDocument, "marina-diner");
assert.equal(schedule.timeZone, "America/New_York");
schedule.weekly.mon = [];
assert.equal(getStorefrontSchedule(hoursDocument, "marina-diner").weekly.mon.length, 1);
assert.equal(getStorefrontSchedule(hoursDocument, "missing-shop"), null);

assert.ok(describeStorefrontHours(hoursDocument).includes("2 storefront(s)"));
assert.ok(describeStorefrontHours(hoursDocument).includes("2 time zone(s)"));
assert.ok(describeStorefrontHours(hoursDocument).includes("7 weekly/exception window(s)"));
assert.ok(describeStorefrontHours({}).includes("unavailable"));

// ---- Availability: open / closing-soon / closed ----
// 2026-12-17T17:30Z = Thursday 12:30 in New York (EST).
const openResult = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 17, 17, 30));
assert.equal(openResult.ok, true);
assert.equal(openResult.code, "resolved");
assert.equal(openResult.storefrontId, "marina-diner");
assert.equal(openResult.timeZone, "America/New_York");
assert.equal(openResult.state, "open");
assert.equal(openResult.localDate, "2026-12-17");
assert.equal(openResult.localWeekday, "thu");
assert.equal(openResult.localMinutes, 750);
assert.equal(openResult.localTime, "12:30");
assert.equal(openResult.daySource, "weekly");
assert.deepEqual(openResult.window, { open: "08:00", close: "20:00" });
assert.equal(openResult.minutesUntilClose, 450);
assert.deepEqual(openResult.nextChange, {
  kind: "close",
  localDate: "2026-12-17",
  localWeekday: "thu",
  localMinutes: 1200,
  localTime: "20:00",
  wallClockMinutesUntil: 450
});

// Thursday 19:45 local = 15 minutes before close.
const closingSoon = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 18, 0, 45));
assert.equal(closingSoon.state, "closing-soon");
assert.equal(closingSoon.minutesUntilClose, 15);
assert.ok(closingSoon.reason.includes("Closing soon"));

// Thursday 20:30 local: between the two windows; the 22:00 window opens in 90 minutes.
const betweenWindows = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 18, 1, 30));
assert.equal(betweenWindows.state, "closed");
assert.equal(betweenWindows.nextChange.kind, "open");
assert.equal(betweenWindows.nextChange.localTime, "22:00");
assert.equal(betweenWindows.nextChange.wallClockMinutesUntil, 90);

// Thursday 23:45 local: the next opening is Friday 08:00.
const afterLastWindow = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 18, 4, 45));
assert.equal(afterLastWindow.state, "closed");
assert.equal(afterLastWindow.nextChange.localDate, "2026-12-18");
assert.equal(afterLastWindow.nextChange.localWeekday, "fri");
assert.equal(afterLastWindow.nextChange.wallClockMinutesUntil, 495);

// Half-open windows: the opening minute is open, the closing minute is closed.
const atOpen = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 17, 13, 0));
assert.equal(atOpen.state, "open");
const atClose = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 18, 1, 0));
assert.equal(atClose.state, "closed");
assert.equal(atClose.nextChange.localTime, "22:00");
assert.equal(atClose.nextChange.wallClockMinutesUntil, 120);

// A closingSoonMinutes of 0 disables the closing-soon state.
const noClosingSoon = resolveStorefrontAvailability(
  { ...clone(marina), closingSoonMinutes: 0 },
  Date.UTC(2026, 11, 18, 0, 45)
);
assert.equal(noClosingSoon.state, "open");

// ---- Exceptions override the weekly schedule ----
// 2026-12-25 is a Friday; the exception closes it.
const holiday = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 25, 17, 0));
assert.equal(holiday.state, "closed");
assert.equal(holiday.daySource, "exception");
assert.equal(holiday.dayReason, "Holiday");
assert.ok(holiday.reason.includes("Today: Holiday."));
assert.equal(holiday.nextChange.localWeekday, "sat");
assert.equal(holiday.nextChange.wallClockMinutesUntil, 1320);

const shortDay = clone(marina);
shortDay.exceptions = [{ date: "2026-12-17", windows: [{ open: "09:00", close: "10:00" }] }];
const shortDayOpen = resolveStorefrontAvailability(shortDay, Date.UTC(2026, 11, 17, 14, 30));
assert.equal(shortDayOpen.state, "closing-soon");
assert.equal(shortDayOpen.daySource, "exception");
assert.deepEqual(shortDayOpen.window, { open: "09:00", close: "10:00" });
const shortDayClosed = resolveStorefrontAvailability(shortDay, Date.UTC(2026, 11, 17, 17, 30));
assert.equal(shortDayClosed.state, "closed");
assert.equal(shortDayClosed.daySource, "exception");

// ---- Time zones and permanent closure ----
const utcOpenMap = {
  storefrontId: "utc-shop",
  timeZone: "UTC",
  weekly: { ...emptyWeek(), thu: [{ open: "08:00", close: "20:00" }] }
};
const utcResult = resolveStorefrontAvailability(utcOpenMap, Date.UTC(2026, 11, 17, 2, 0));
const nyResult = resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 17, 2, 0));
assert.equal(utcResult.localDate, "2026-12-17");
assert.equal(utcResult.localWeekday, "thu");
assert.equal(nyResult.localDate, "2026-12-16");
assert.equal(nyResult.localWeekday, "wed");

const alwaysClosed = resolveStorefrontAvailability(pharmacy, Date.UTC(2026, 11, 17, 12, 0));
assert.equal(alwaysClosed.state, "closed");
assert.equal(alwaysClosed.nextChange, null);
assert.ok(alwaysClosed.reason.includes("no upcoming opening hours"));

// ---- Invalid resolution inputs ----
assert.equal(resolveStorefrontAvailability(null, 0).code, "invalid-schedule");
assert.equal(resolveStorefrontAvailability({}, 0).code, "invalid-schedule");
for (const badInstant of [NaN, Infinity, -Infinity, "now", null, undefined, 1e16]) {
  assert.equal(resolveStorefrontAvailability(marina, badInstant).code, "invalid-instant");
}

// Resolution never mutates its inputs.
const scheduleBefore = clone(marina);
resolveStorefrontAvailability(marina, Date.UTC(2026, 11, 17, 17, 30));
assert.deepEqual(marina, scheduleBefore);

// ---- Result descriptions ----
assert.ok(describeStorefrontAvailability(openResult).includes("marina-diner"));
assert.ok(describeStorefrontAvailability(openResult).includes("open"));
assert.ok(describeStorefrontAvailability({}).includes("unavailable"));
assert.ok(describeStorefrontAvailability(resolveStorefrontAvailability(null, 0)).includes("unavailable"));

console.log(
  "Storefront hours tests OK: schedule schema, time-zone resolution, open/closing-soon/closed transitions, exceptions, and next-opening search."
);
