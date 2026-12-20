// Pure read-only storefront catalog and window-card builder for Mul-Yon.
//
// 1984-era shop window cards are declarative data: a title, a short board
// heading, at most eight labeled items with a printed price string, and a
// footer. Nothing here can buy, sell, charge, or transfer anything, and there
// is no crypto, payment, or personal data anywhere in the schema. Opening
// hours come from storefront-hours.js; shops without a posted schedule still
// render a clear read-only card. No DOM, renderer, storage, or network.

import { resolveStorefrontAvailability } from "./storefront-hours.js";

export const STOREFRONT_CATALOG_VERSION = 1;
export const MAX_CATALOG_ITEMS = 8;
export const MAX_CATALOG_LABEL = 60;
export const MAX_CATALOG_PRICE = 16;
export const MAX_CATALOG_NOTE = 80;
export const MAX_CATALOG_FOOTER = 120;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const CATALOG_KEYS = new Set(["version", "storefrontId", "windowTitle", "boardTitle", "items", "footer"]);
const ITEM_KEYS = new Set(["label", "price", "note"]);
const WEEKDAY_NAMES = Object.freeze({
  sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday",
  thu: "Thursday", fri: "Friday", sat: "Saturday"
});
const CARD_KEYS = new Set([
  "version", "storefrontId", "title", "boardTitle", "badge", "state", "statusLine",
  "nextChangeLine", "timeZone", "localTime", "items", "footer", "readOnly"
]);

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

function checkKeys(value, allowed, label, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function catalog(storefrontId, windowTitle, boardTitle, items, footer) {
  return Object.freeze({
    version: STOREFRONT_CATALOG_VERSION,
    storefrontId,
    windowTitle,
    boardTitle,
    items: Object.freeze(items.map(item => Object.freeze({ label: item[0], price: item[1], note: item[2] ?? "" }))),
    footer: footer ?? "Read-only 1984 window card · no purchases"
  });
}

// Fictional period shop cards. Prices are printed display strings only.
export const STOREFRONT_CATALOGS = Object.freeze({
  "marina-diner": catalog("marina-diner", "Marina Diner", "TODAY AT THE COUNTER", [
    ["Coffee, bottomless", "$0.40", "Counter refill"],
    ["Two eggs, any style", "$1.75", "With toast"],
    ["Blue plate special", "$2.95", "Meatloaf & mash"],
    ["Soup of the day", "$0.95", "Ask the counter"],
    ["Pie slice", "$0.75", "Apple or cherry"],
    ["Egg cream", "$0.60", "Fox's u-bet"]
  ]),
  "rosa-grocer": catalog("rosa-grocer", "Rosa's Family Grocer", "TODAY'S MARKET LIST", [
    ["Milk, quart", "$0.68", ""],
    ["Rye bread, loaf", "$0.55", "Baked this morning"],
    ["Eggs, dozen", "$0.89", ""],
    ["Cold cuts, 1/4 lb", "$0.95", "Ask for Rosa"],
    ["Apples, 3 lb bag", "$1.10", "Upstate"],
    ["Coffee, 1 lb", "$2.39", "Ground to order"]
  ]),
  "needle-groove": catalog("needle-groove", "Needle & Groove Records", "NEW ARRIVALS THIS WEEK", [
    ["New LP", "$8.98", "Rock & soul"],
    ["Cassette tape", "$6.49", ""],
    ["45 single", "$1.99", ""],
    ["Used LP", "$3.49", "While they last"],
    ["Blank cassette", "$2.25", ""]
  ]),
  "corner-pharmacy": catalog("corner-pharmacy", "Corner Pharmacy", "COUNTER SERVICES", [
    ["Aspirin, 50 count", "$1.29", ""],
    ["Cough syrup", "$1.79", ""],
    ["Band-Aids", "$0.69", ""],
    ["Toothpaste", "$1.09", ""],
    ["Film, 24 exposures", "$3.25", "Developing in back"]
  ]),
  "greenpoint-five-and-dime": catalog("greenpoint-five-and-dime", "Mason's Five & Dime", "AISLE SPECIALS", [
    ["Notebook", "$0.49", ""],
    ["Kitchen towel", "$0.79", ""],
    ["Model paint", "$0.35", ""],
    ["Sewing thread", "$0.25", ""],
    ["Playing cards", "$0.99", ""],
    ["Candy, 1/4 lb", "$0.45", "Pick a scoop"]
  ]),
  "greenpoint-starline-diner": catalog("greenpoint-starline-diner", "Starline Lunch Counter", "COUNTER MENU", [
    ["Egg sandwich", "$1.10", "On a roll"],
    ["Coffee", "$0.40", "Refills free"],
    ["Rice pudding", "$0.55", ""],
    ["Grilled cheese", "$1.25", ""],
    ["Slice of pie", "$0.70", ""]
  ]),
  "greenpoint-records": catalog("greenpoint-records", "Needle Drop Records", "WALL OF SOUND", [
    ["New LP", "$8.98", ""],
    ["Used LP", "$3.49", "Two for five"],
    ["45 single", "$1.79", ""],
    ["Blank cassette", "$2.25", ""],
    ["Poster", "$1.50", "While they last"]
  ]),
  "empire-barber": catalog("empire-barber", "Empire Barber Shop", "PRICE LIST", [
    ["Haircut", "$3.50", ""],
    ["Shave", "$2.00", "Hot towel"],
    ["Trim", "$1.50", ""],
    ["Shampoo", "$1.00", ""],
    ["Kids' cut", "$2.50", "Under 12"],
    ["Tonic", "$0.75", "Bottle"]
  ], "Walk-ins welcome · cash only"),
  "bright-day-laundry": catalog("bright-day-laundry", "Bright Day Laundromat", "WASH & DRY", [
    ["Wash, 1 load", "$0.50", "Quarters"],
    ["Dry, 15 min", "$0.25", ""],
    ["Soap box", "$0.35", ""],
    ["Bleach cup", "$0.10", ""],
    ["Fold service", "$1.00", "Per basket"],
    ["Drop-off, lb", "$0.45", "Ready tomorrow"]
  ], "Machines take quarters · attendant on duty"),
  "greenpoint-bakery": catalog("greenpoint-bakery", "Kowalski Bakery", "OVEN FRESH TODAY", [
    ["Rye loaf", "$0.55", ""],
    ["Hard rolls, 6", "$0.45", ""],
    ["Babka slice", "$0.40", ""],
    ["Paczki", "$0.25", "While they last"],
    ["Black bread", "$0.60", ""],
    ["Coffee cake", "$0.85", "Warm"]
  ], "Baked before dawn · cash only"),
  "greenpoint-diner": catalog("greenpoint-diner", "Harbor Lunch Counter", "AT THE COUNTER", [
    ["Coffee", "$0.35", "Refills free"],
    ["Ham & eggs", "$1.95", ""],
    ["Tuna melt", "$1.60", ""],
    ["Soup", "$0.85", "Ask the counter"],
    ["Rice pudding", "$0.50", ""],
    ["Egg cream", "$0.55", "Fox's u-bet"]
  ], "Short-order grill open late"),
  "greenpoint-hardware": catalog("greenpoint-hardware", "Northside Hardware", "COUNTER & SHELF", [
    ["Nails, 1/4 lb", "$0.35", ""],
    ["Paint brush", "$1.25", ""],
    ["Hinge pair", "$0.89", ""],
    ["Light bulb", "$0.45", ""],
    ["Key copy", "$0.75", ""],
    ["Duct tape", "$1.10", ""]
  ], "Ask Sal for the back stock"),
  "greenpoint-florist": catalog("greenpoint-florist", "June's Flower Shop", "TODAY'S BLOOMS", [
    ["Rose, stem", "$0.75", ""],
    ["Carnations, 6", "$1.50", ""],
    ["Potted fern", "$2.25", ""],
    ["Wrapped bouquet", "$3.50", ""],
    ["Baby's breath", "$0.50", ""]
  ], "Cut fresh this morning"),
  "greenpoint-pharmacy": catalog("greenpoint-pharmacy", "McGuire Pharmacy", "COUNTER SERVICES", [
    ["Aspirin, 50 ct", "$1.29", ""],
    ["Bandages", "$0.69", ""],
    ["Cough syrup", "$1.79", ""],
    ["Toothpaste", "$1.09", ""],
    ["Vitamin C", "$1.49", ""],
    ["Film, 24 exp", "$3.25", "Developing in back"]
  ], "Prescriptions filled in back")
});

/** Validate one window-card catalog document (empty array when valid). */
export function validateStorefrontCatalog(candidate) {
  const errors = [];
  if (!isPlainObject(candidate)) return ["catalog: expected a plain object"];
  checkKeys(candidate, CATALOG_KEYS, "catalog", errors);
  if (candidate.version !== STOREFRONT_CATALOG_VERSION) {
    errors.push(`catalog.version: expected ${STOREFRONT_CATALOG_VERSION}`);
  }
  if (!isId(candidate.storefrontId)) errors.push("catalog.storefrontId: expected a kebab-case identifier");
  if (!isBoundedText(candidate.windowTitle, 1, MAX_CATALOG_LABEL)) {
    errors.push(`catalog.windowTitle: expected 1-${MAX_CATALOG_LABEL} printable characters`);
  }
  if (!isBoundedText(candidate.boardTitle, 1, MAX_CATALOG_LABEL)) {
    errors.push(`catalog.boardTitle: expected 1-${MAX_CATALOG_LABEL} printable characters`);
  }
  if (!Array.isArray(candidate.items) || candidate.items.length < 1 || candidate.items.length > MAX_CATALOG_ITEMS) {
    errors.push(`catalog.items: expected an array of 1-${MAX_CATALOG_ITEMS} items`);
  } else {
    const seen = new Set();
    candidate.items.forEach((item, index) => {
      const label = `catalog.items[${index}]`;
      if (!isPlainObject(item)) {
        errors.push(`${label}: expected a plain object`);
        return;
      }
      checkKeys(item, ITEM_KEYS, label, errors);
      if (!isBoundedText(item.label, 1, MAX_CATALOG_LABEL)) {
        errors.push(`${label}.label: expected 1-${MAX_CATALOG_LABEL} printable characters`);
      } else {
        if (seen.has(item.label)) errors.push(`${label}.label: duplicate item "${item.label}"`);
        seen.add(item.label);
      }
      if (!isBoundedText(item.price, 1, MAX_CATALOG_PRICE)) {
        errors.push(`${label}.price: expected 1-${MAX_CATALOG_PRICE} printable characters`);
      }
      if (!isBoundedText(item.note, 0, MAX_CATALOG_NOTE)) {
        errors.push(`${label}.note: expected at most ${MAX_CATALOG_NOTE} printable characters`);
      }
    });
  }
  if (!isBoundedText(candidate.footer, 0, MAX_CATALOG_FOOTER)) {
    errors.push(`catalog.footer: expected at most ${MAX_CATALOG_FOOTER} printable characters`);
  }
  return errors;
}

/** Detached catalog copy for a storefront, or null when none is authored. */
export function getStorefrontCatalog(storefrontId) {
  if (!isId(storefrontId)) return null;
  const source = STOREFRONT_CATALOGS[storefrontId];
  if (!source) return null;
  return {
    version: source.version,
    storefrontId: source.storefrontId,
    windowTitle: source.windowTitle,
    boardTitle: source.boardTitle,
    items: source.items.map(item => ({ label: item.label, price: item.price, note: item.note })),
    footer: source.footer
  };
}

/** "Opens Monday at 08:00" / "Closes Tuesday at 21:00" from a nextChange. */
export function formatStorefrontNextChange(nextChange) {
  if (!isPlainObject(nextChange)) return "";
  const weekday = WEEKDAY_NAMES[nextChange.localWeekday] ?? "";
  const time = typeof nextChange.localTime === "string" ? nextChange.localTime : "";
  if (!weekday || !time) return "";
  const verb = nextChange.kind === "open" ? "Opens" : nextChange.kind === "close" ? "Closes" : "Changes";
  const minutes = Number.isInteger(nextChange.wallClockMinutesUntil) && nextChange.wallClockMinutesUntil >= 0
    ? ` (in ${nextChange.wallClockMinutesUntil} min)`
    : "";
  return `${verb} ${weekday} at ${time}${minutes}`;
}

const BADGES = Object.freeze({
  open: "OPEN",
  "closing-soon": "CLOSING SOON",
  closed: "CLOSED",
  unposted: "HOURS NOT POSTED"
});

/**
 * Build one read-only window card.
 *
 * `input`: `{ storefrontId, name, schedule?, nowMs? }`. A missing schedule
 * renders an explicit "hours not posted" card instead of failing.
 * Returns `{ ok, errors, card }`.
 */
export function buildStorefrontCard(input) {
  const errors = [];
  if (!isPlainObject(input)) return { ok: false, errors: ["input: expected a plain object"], card: null };
  if (!isId(input.storefrontId)) errors.push("input.storefrontId: expected a kebab-case identifier");
  if (!isBoundedText(input.name, 1, MAX_CATALOG_LABEL)) {
    errors.push(`input.name: expected 1-${MAX_CATALOG_LABEL} printable characters`);
  }
  const hasSchedule = input.schedule !== undefined && input.schedule !== null;
  if (hasSchedule && !isFiniteNumber(input.nowMs)) errors.push("input.nowMs: required when a schedule is supplied");
  if (errors.length) return { ok: false, errors, card: null };

  const source = getStorefrontCatalog(input.storefrontId);
  let availability = null;
  let state = "unposted";
  let statusLine = "No hours are posted at this window.";
  let nextChangeLine = "";
  let timeZone = "";
  let localTime = "";
  if (hasSchedule) {
    availability = resolveStorefrontAvailability(input.schedule, input.nowMs);
    if (availability.ok) {
      state = availability.state;
      statusLine = availability.reason;
      nextChangeLine = formatStorefrontNextChange(availability.nextChange);
      timeZone = availability.timeZone;
      localTime = availability.localTime;
    } else {
      statusLine = `Hours are unavailable at this window: ${availability.error}`;
    }
  }

  const card = {
    version: STOREFRONT_CATALOG_VERSION,
    storefrontId: input.storefrontId,
    title: source?.windowTitle ?? input.name,
    boardTitle: source?.boardTitle ?? "TODAY AT THE COUNTER",
    badge: BADGES[state] ?? BADGES.unposted,
    state,
    statusLine,
    nextChangeLine,
    timeZone,
    localTime,
    items: source ? source.items.map(item => ({ ...item })) : [],
    footer: source?.footer ?? "Read-only window card · no purchases",
    readOnly: true
  };
  return { ok: true, errors: [], card };
}

/** One-line status for the interaction prompt/HUD. */
export function describeStorefrontCard(card) {
  if (!isPlainObject(card) || Object.keys(card).some(key => !CARD_KEYS.has(key)) || card.readOnly !== true) {
    return "Storefront window card unavailable.";
  }
  const next = card.nextChangeLine ? ` ${card.nextChangeLine}.` : "";
  return `${card.title}: ${card.badge}. ${card.statusLine}${next}`;
}
