import { buildWorldLaunchHref, isKnownWorldId, normalizeWorldId } from "./hub-router.js";

export const MAPS_INDEX_VERSION = 2;

// Maps are reserved strictly for present-day real-world maps.
export const REALM_TYPES = Object.freeze(["real-world"]);
export const MAP_STATUSES = Object.freeze(["ready", "preview"]);
export const MIN_PRESENT_DAY_YEAR = 2020;
export const MAX_PRESENT_DAY_YEAR = 2100;

const MAPS = Object.freeze([]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function cloneEntry(entry) {
  return { ...entry, tags: Array.isArray(entry.tags) ? [...entry.tags] : [] };
}

export function listWorldAtlasEntries(entries = MAPS) {
  return (Array.isArray(entries) ? entries : MAPS).map(cloneEntry);
}

export function getWorldAtlasEntry(key, entries = MAPS) {
  if (typeof key !== "string") return null;
  const list = Array.isArray(entries) ? entries : MAPS;
  const found = list.find((w) => w && (w.key === key || w.launchWorldId === key || w.worldId === key));
  return found ? cloneEntry(found) : null;
}

export function validateAtlasEntry(entry) {
  const errors = [];
  if (!isPlainObject(entry)) return ["entry: expected plain object"];
  if (typeof entry.key !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.key)) errors.push("entry.key: invalid");
  if (typeof entry.worldId !== "string" || !entry.worldId) errors.push("entry.worldId: required");
  if (entry.realmType !== "real-world") errors.push("entry.realmType: only real-world present-day maps are allowed");
  if (entry.period !== "present-day") errors.push("entry.period: must be present-day");
  if (entry.era !== undefined && entry.era !== "present-day") errors.push("entry.era: historical eras are not allowed in Maps");
  if (entry.year !== undefined) {
    if (!Number.isInteger(entry.year) || entry.year < MIN_PRESENT_DAY_YEAR || entry.year > MAX_PRESENT_DAY_YEAR) {
      errors.push(`entry.year: must be an integer between ${MIN_PRESENT_DAY_YEAR} and ${MAX_PRESENT_DAY_YEAR}`);
    }
  }
  if (!MAP_STATUSES.includes(entry.status)) errors.push("entry.status: invalid");
  if (typeof entry.environment !== "string" || !entry.environment) errors.push("entry.environment: required");
  if (typeof entry.safeZone !== "boolean") errors.push("entry.safeZone: boolean required");
  if (typeof entry.sourcePath !== "string" || !entry.sourcePath.startsWith("public/worlds/real-world/")) {
    errors.push("entry.sourcePath: must be under public/worlds/real-world/");
  }
  return errors;
}

export function validateMapsIndex(entries = MAPS) {
  const errors = [];
  if (!Array.isArray(entries)) return ["atlas: expected array"];
  const seenKeys = new Set();
  const seenWorldIds = new Set();
  for (let i = 0; i < entries.length; i += 1) {
    for (const err of validateAtlasEntry(entries[i])) errors.push(`atlas[${i}]: ${err}`);
    const e = entries[i];
    if (isPlainObject(e)) {
      if (seenKeys.has(e.key)) errors.push(`atlas[${i}].key: duplicate ${e.key}`);
      seenKeys.add(e.key);
      if (seenWorldIds.has(e.worldId)) errors.push(`atlas[${i}].worldId: duplicate ${e.worldId}`);
      seenWorldIds.add(e.worldId);
    }
  }
  return errors;
}

export function filterWorldAtlas(entries = MAPS, query = {}) {
  const list = Array.isArray(entries) ? entries : listWorldAtlasEntries();
  const realm = typeof query.realm === "string" ? query.realm : "all";
  const environment = typeof query.environment === "string" ? query.environment : "all";
  const status = typeof query.status === "string" ? query.status : "all";
  const safeZoneOnly = query.safeZoneOnly === true;
  const text = normalizeText(query.text);
  return list.filter((e) => {
    if (!isPlainObject(e)) return false;
    if (e.realmType !== "real-world") return false;
    if (realm !== "all" && e.realmType !== realm) return false;
    if (environment !== "all" && e.environment !== environment) return false;
    if (status !== "all" && e.status !== status) return false;
    if (safeZoneOnly && e.safeZone !== true) return false;
    if (text) {
      const hay = [e.key, e.worldId, e.nameHe, e.nameEn, e.name, e.city, e.district, e.street, e.realmType, e.environment, ...(Array.isArray(e.tags) ? e.tags : [])]
        .map(normalizeText).join(" ");
      if (!hay.includes(text)) return false;
    }
    return true;
  }).map(cloneEntry);
}

export function buildAtlasLaunchHref(entryKeyOrWorldId, base = "./index.html", entries = MAPS) {
  const entry = getWorldAtlasEntry(entryKeyOrWorldId, entries);
  if (entry && entry.launchWorldId) return buildWorldLaunchHref(entry.launchWorldId, { base });
  const normalized = normalizeWorldId(entryKeyOrWorldId);
  if (normalized && isKnownWorldId(normalized)) return buildWorldLaunchHref(normalized, { base });
  return { ok: false, error: "unknown-world", href: "./index.html" };
}

export function groupAtlasByRealm(entries = MAPS) {
  const out = { "real-world": [] };
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (isPlainObject(entry) && entry.realmType === "real-world") {
      out["real-world"].push(cloneEntry(entry));
    }
  }
  return out;
}

// ---- Recent / bookmark reducer (pure, localStorage-ready JSON round-trip) ----

export const MAX_RECENT_WORLDS = 8;
export const MAX_BOOKMARKED_WORLDS = 20;

export function createEmptyWorldLists() {
  return Object.freeze({ version: 1, recent: Object.freeze([]), bookmarks: Object.freeze([]) });
}

function cloneLists(state) {
  const base = isPlainObject(state) ? state : {};
  return {
    version: 1,
    recent: Array.isArray(base.recent) ? base.recent.filter((x) => typeof x === "string") : [],
    bookmarks: Array.isArray(base.bookmarks) ? base.bookmarks.filter((x) => typeof x === "string") : []
  };
}

export function recordRecentWorld(state, worldKey, entries = MAPS) {
  const next = cloneLists(state);
  const found = getWorldAtlasEntry(worldKey, entries);
  if (!found) return { ok: false, error: "unknown-world", state: next };
  next.recent = [found.key, ...next.recent.filter((x) => x !== found.key)].slice(0, MAX_RECENT_WORLDS);
  return { ok: true, error: null, state: next };
}

export function toggleWorldBookmark(state, worldKey, entries = MAPS) {
  const next = cloneLists(state);
  const found = getWorldAtlasEntry(worldKey, entries);
  if (!found) return { ok: false, error: "unknown-world", state: next };
  const idx = next.bookmarks.indexOf(found.key);
  let active;
  if (idx >= 0) {
    next.bookmarks.splice(idx, 1);
    active = false;
  } else {
    if (next.bookmarks.length >= MAX_BOOKMARKED_WORLDS) return { ok: false, error: "bookmark-limit", state: next };
    next.bookmarks.push(found.key);
    next.bookmarks.sort();
    active = true;
  }
  return { ok: true, error: null, active, state: next };
}

export function serializeWorldLists(state) {
  return JSON.stringify(cloneLists(state));
}

export function parseWorldLists(raw, entries = MAPS) {
  if (typeof raw !== "string" || !raw.trim()) return cloneLists(createEmptyWorldLists());
  try {
    const data = JSON.parse(raw);
    const next = cloneLists(data);
    next.recent = next.recent.map((k) => getWorldAtlasEntry(k, entries)).filter(Boolean).map((e) => e.key);
    next.recent = [...new Set(next.recent)].slice(0, MAX_RECENT_WORLDS);
    next.bookmarks = next.bookmarks.map((k) => getWorldAtlasEntry(k, entries)).filter(Boolean).map((e) => e.key);
    next.bookmarks = [...new Set(next.bookmarks)].slice(0, MAX_BOOKMARKED_WORLDS).sort();
    return next;
  } catch {
    return cloneLists(createEmptyWorldLists());
  }
}
