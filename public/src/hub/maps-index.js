import { buildWorldLaunchHref, isKnownWorldId, normalizeWorldId } from "./hub-router.js";

export const MAPS_INDEX_VERSION = 1;

export const REALM_TYPES = Object.freeze(["real-world", "era", "fiction"]);
export const MAP_STATUSES = Object.freeze(["ready", "preview", "planned"]);

const WORLDS = Object.freeze([
  Object.freeze({
    key: "atlantic-ave",
    worldId: "brooklyn-1984",
    manifestWorldId: "era:1980s:nyc:brooklyn:atlantic-ave",
    alias: "mulyon",
    nameHe: "שדרת אטלנטיק, ברוקלין · אוקטובר 1984",
    nameEn: "Atlantic Avenue, Brooklyn · October 1984",
    name: "Brooklyn, October 1984",
    realmType: "era",
    era: "1980s",
    city: "New York City",
    district: "Brooklyn",
    street: "Atlantic Avenue",
    environment: "urban-street",
    safeZone: true,
    status: "ready",
    launchWorldId: "atlantic-ave",
    sourcePath: "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json",
    tags: Object.freeze(["brooklyn", "atlantic-ave", "1980s", "street"])
  }),
  Object.freeze({
    key: "greenpoint",
    worldId: "greenpoint-1984",
    manifestWorldId: "era:1980s:nyc:brooklyn:greenpoint",
    alias: "greenpoint-1984",
    nameHe: "שדרת גרינפוינט, ברוקלין · אוקטובר 1984",
    nameEn: "Greenpoint Avenue, Brooklyn · October 1984",
    name: "Greenpoint Avenue, Brooklyn · October 1984",
    realmType: "era",
    era: "1980s",
    city: "New York City",
    district: "Brooklyn",
    street: "Greenpoint Avenue",
    environment: "waterfront-street",
    safeZone: true,
    status: "ready",
    launchWorldId: "greenpoint",
    sourcePath: "public/worlds/era/1980s/nyc/brooklyn/greenpoint.json",
    tags: Object.freeze(["brooklyn", "greenpoint", "1980s", "waterfront"])
  })
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function listWorldAtlasEntries() {
  return WORLDS.map((w) => ({ ...w, tags: [...w.tags] }));
}

export function getWorldAtlasEntry(key) {
  if (typeof key !== "string") return null;
  const found = WORLDS.find((w) => w.key === key || w.launchWorldId === key || w.worldId === key);
  return found ? { ...found, tags: [...found.tags] } : null;
}

export function validateAtlasEntry(entry) {
  const errors = [];
  if (!isPlainObject(entry)) return ["entry: expected plain object"];
  if (typeof entry.key !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.key)) errors.push("entry.key: invalid");
  if (typeof entry.worldId !== "string" || !entry.worldId) errors.push("entry.worldId: required");
  if (!REALM_TYPES.includes(entry.realmType)) errors.push("entry.realmType: invalid");
  if (!MAP_STATUSES.includes(entry.status)) errors.push("entry.status: invalid");
  if (typeof entry.environment !== "string" || !entry.environment) errors.push("entry.environment: required");
  if (typeof entry.safeZone !== "boolean") errors.push("entry.safeZone: boolean required");
  if (typeof entry.launchWorldId !== "string" || !isKnownWorldId(entry.launchWorldId)) {
    errors.push("entry.launchWorldId: must be a known safe world id");
  }
  if (typeof entry.sourcePath !== "string" || !entry.sourcePath.startsWith("public/worlds/")) {
    errors.push("entry.sourcePath: must be under public/worlds/");
  }
  return errors;
}

export function validateMapsIndex(entries = WORLDS) {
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

export function filterWorldAtlas(entries, query = {}) {
  const list = Array.isArray(entries) ? entries : listWorldAtlasEntries();
  const realm = typeof query.realm === "string" ? query.realm : "all";
  const environment = typeof query.environment === "string" ? query.environment : "all";
  const status = typeof query.status === "string" ? query.status : "all";
  const safeZoneOnly = query.safeZoneOnly === true;
  const text = normalizeText(query.text);
  return list.filter((e) => {
    if (!isPlainObject(e)) return false;
    if (realm !== "all" && e.realmType !== realm) return false;
    if (environment !== "all" && e.environment !== environment) return false;
    if (status !== "all" && e.status !== status) return false;
    if (safeZoneOnly && e.safeZone !== true) return false;
    if (text) {
      const hay = [e.key, e.worldId, e.nameHe, e.nameEn, e.name, e.city, e.district, e.street, e.era, e.realmType, e.environment, ...(Array.isArray(e.tags) ? e.tags : [])]
        .map(normalizeText).join(" ");
      if (!hay.includes(text)) return false;
    }
    return true;
  }).map((e) => ({ ...e, tags: Array.isArray(e.tags) ? [...e.tags] : [] }));
}

export function buildAtlasLaunchHref(entryKeyOrWorldId, base = "./index.html") {
  const entry = getWorldAtlasEntry(entryKeyOrWorldId);
  if (entry) return buildWorldLaunchHref(entry.launchWorldId, { base });
  // allow direct known id
  const normalized = normalizeWorldId(entryKeyOrWorldId);
  if (normalized && isKnownWorldId(normalized)) return buildWorldLaunchHref(normalized, { base });
  return { ok: false, error: "unknown-world", href: "./index.html" };
}

export function groupAtlasByRealm(entries = WORLDS) {
  const out = { "real-world": [], era: [], fiction: [] };
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (isPlainObject(entry) && REALM_TYPES.includes(entry.realmType)) {
      out[entry.realmType].push({ ...entry, tags: Array.isArray(entry.tags) ? [...entry.tags] : [] });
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

function isAllowedWorldKey(key) {
  return getWorldAtlasEntry(key) !== null;
}

export function recordRecentWorld(state, worldKey) {
  const next = cloneLists(state);
  if (!isAllowedWorldKey(worldKey)) return { ok: false, error: "unknown-world", state: next };
  const key = getWorldAtlasEntry(worldKey).key;
  next.recent = [key, ...next.recent.filter((x) => x !== key)].slice(0, MAX_RECENT_WORLDS);
  return { ok: true, error: null, state: next };
}

export function toggleWorldBookmark(state, worldKey) {
  const next = cloneLists(state);
  if (!isAllowedWorldKey(worldKey)) return { ok: false, error: "unknown-world", state: next };
  const key = getWorldAtlasEntry(worldKey).key;
  const idx = next.bookmarks.indexOf(key);
  let active;
  if (idx >= 0) {
    next.bookmarks.splice(idx, 1);
    active = false;
  } else {
    if (next.bookmarks.length >= MAX_BOOKMARKED_WORLDS) return { ok: false, error: "bookmark-limit", state: next };
    next.bookmarks.push(key);
    next.bookmarks.sort();
    active = true;
  }
  return { ok: true, error: null, active, state: next };
}

export function serializeWorldLists(state) {
  return JSON.stringify(cloneLists(state));
}

export function parseWorldLists(raw) {
  if (typeof raw !== "string" || !raw.trim()) return cloneLists(createEmptyWorldLists());
  try {
    const data = JSON.parse(raw);
    const next = cloneLists(data);
    next.recent = next.recent.filter((k) => isAllowedWorldKey(k)).map((k) => getWorldAtlasEntry(k).key);
    next.recent = [...new Set(next.recent)].slice(0, MAX_RECENT_WORLDS);
    next.bookmarks = next.bookmarks.filter((k) => isAllowedWorldKey(k)).map((k) => getWorldAtlasEntry(k).key);
    next.bookmarks = [...new Set(next.bookmarks)].slice(0, MAX_BOOKMARKED_WORLDS).sort();
    return next;
  } catch {
    return cloneLists(createEmptyWorldLists());
  }
}
