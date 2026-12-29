export const HUB_ROUTE_VERSION = 1;

export const HUB_ROUTE_IDS = Object.freeze([
  "hub",
  "shops",
  "games",
  "maps",
  "learning-zone",
  "media",
  "launch-multiverse"
]);

export const KNOWN_WORLD_IDS = Object.freeze(["atlantic-ave", "greenpoint"]);

const dynamicKnownWorldIds = new Set();

export function registerKnownWorldIds(ids = []) {
  dynamicKnownWorldIds.clear();
  for (const id of Array.isArray(ids) ? ids : []) {
    const normalized = normalizeWorldId(id);
    if (normalized) dynamicKnownWorldIds.add(normalized);
  }
  return getKnownWorldIds();
}

export function getKnownWorldIds() {
  return [...new Set([...KNOWN_WORLD_IDS, ...dynamicKnownWorldIds])];
}

const ROUTE_ALLOWLIST = new Map([
  ["hub", { id: "hub", path: "hub", moduleId: null }],
  ["shops", { id: "shops", path: "shops", moduleId: "shops" }],
  ["games", { id: "games", path: "games", moduleId: "games" }],
  ["maps", { id: "maps", path: "maps", moduleId: "maps" }],
  ["learning-zone", { id: "learning-zone", path: "learning-zone", moduleId: "learning-zone" }],
  ["media", { id: "media", path: "media", moduleId: "media" }],
  ["launch/multiverse", { id: "launch-multiverse", path: "launch/multiverse", moduleId: "multiverse" }]
]);

const WORLD_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PRESERVED_RUNTIME_QUERY_KEYS = Object.freeze(["perf", "renderer"]);
const SAFE_RUNTIME_PARAM_VALUE_RE = /^[a-z0-9_-]{1,24}$/i;

export function preserveRuntimeQueryParams(href, sourceSearch = "", allowedKeys = PRESERVED_RUNTIME_QUERY_KEYS) {
  if (typeof href !== "string" || !href.trim()) return href;
  if (typeof sourceSearch !== "string" || !sourceSearch.trim()) return href;
  if (!Array.isArray(allowedKeys) || allowedKeys.length === 0) return href;

  let sourceParams;
  let merged;
  let pathPart;
  let hashPart;
  try {
    sourceParams = parseQuery(sourceSearch);
    const hashIndex = href.indexOf("#");
    hashPart = hashIndex >= 0 ? href.slice(hashIndex) : "";
    const withoutHash = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
    const queryIndex = withoutHash.indexOf("?");
    pathPart = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
    const queryPart = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : "";
    merged = parseQuery(queryPart);
  } catch {
    return href;
  }

  let added = false;
  for (const key of allowedKeys) {
    if (typeof key !== "string" || !key) continue;
    if (!Object.prototype.hasOwnProperty.call(sourceParams, key)) continue;
    if (Object.prototype.hasOwnProperty.call(merged, key)) continue;
    const value = sourceParams[key];
    if (typeof value !== "string" || !SAFE_RUNTIME_PARAM_VALUE_RE.test(value)) continue;
    merged[key] = value;
    added = true;
  }

  if (!added) return href;
  return `${pathPart}${encodeQuery(merged)}${hashPart}`;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasUnsafeScheme(value) {
  if (typeof value !== "string") return true;
  const trimmed = value.trim();
  if (trimmed === "") return true;
  // block protocol-relative and any scheme (javascript:, data:, http:, https:, etc.)
  if (trimmed.startsWith("//")) return true;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return true;
  // block backslashes (path confusion)
  if (trimmed.includes("\\")) return true;
  return false;
}

function sanitizeHash(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (trimmed === "") return "";
  // Reject absolute URLs / schemes outright (open-redirect defense)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith("//")) return "";
  if (trimmed.includes("\\")) return "";
  let value = trimmed;
  const hashIndex = value.indexOf("#");
  if (hashIndex > 0) {
    // Something before '#' that is not a scheme was already rejected above;
    // reject any remaining prefix form like '/foo#bar'
    return "";
  }
  if (hashIndex === 0) {
    value = value.slice(hashIndex);
  } else {
    // no '#': treat as hash name only if it's a plain token
    if (value.startsWith("/")) return "";
    value = `#${value}`;
  }
  if (!value.startsWith("#")) value = `#${value}`;
  return value;
}

function parseQuery(queryString) {
  const out = {};
  if (typeof queryString !== "string" || queryString === "") return out;
  const raw = queryString.startsWith("?") ? queryString.slice(1) : queryString;
  if (raw === "") return out;
  const parts = raw.split("&");
  for (const part of parts) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const key = decodeURIComponent(eq >= 0 ? part.slice(0, eq) : part);
    const val = decodeURIComponent(eq >= 0 ? part.slice(eq + 1) : "");
    if (!key) continue;
    out[key] = val;
  }
  return out;
}

function encodeQuery(params) {
  if (!isPlainObject(params)) return "";
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
  if (entries.length === 0) return "";
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `?${entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&")}`;
}

export function isSafeRelativeHref(href) {
  if (typeof href !== "string" || href.trim() === "") return false;
  if (hasUnsafeScheme(href)) return false;
  // allow hashes and relative paths only
  if (href.startsWith("#")) return !hasUnsafeScheme(href.slice(1));
  if (href.startsWith("./") || href.startsWith("../")) return true;
  // allow simple relative file path (no scheme)
  return /^[a-zA-Z0-9._/-]+(\?[a-zA-Z0-9._~=&%-]*)?(#[a-zA-Z0-9._~/?=&%-]*)?$/.test(href);
}

export function normalizeWorldId(worldId) {
  if (typeof worldId !== "string") return null;
  const value = worldId.trim().toLowerCase();
  if (!value || !WORLD_ID_PATTERN.test(value) || value.length > 64) return null;
  return value;
}

export function isKnownWorldId(worldId, knownIds = null) {
  const normalized = normalizeWorldId(worldId);
  if (normalized === null) return false;
  if (Array.isArray(knownIds)) return knownIds.includes(normalized);
  return KNOWN_WORLD_IDS.includes(normalized) || dynamicKnownWorldIds.has(normalized);
}

export function parseHubRoute(rawHash) {
  const hash = sanitizeHash(rawHash);
  if (!hash || hasUnsafeScheme(hash)) {
    return { ok: false, error: "invalid-route", routeId: "hub", params: {}, hash: "#hub" };
  }
  const body = hash.slice(1);
  const [pathPart, queryPart = ""] = body.split("?");
  const path = pathPart.replace(/^\/+|\/+$/g, "").toLowerCase();
  const def = ROUTE_ALLOWLIST.get(path);
  if (!def) {
    return { ok: false, error: "unknown-route", routeId: "hub", params: {}, hash: "#hub" };
  }
  const params = parseQuery(queryPart);
  // sanitize known params
  const cleanParams = {};
  if (Object.prototype.hasOwnProperty.call(params, "world")) {
    const world = normalizeWorldId(params.world);
    if (world && isKnownWorldId(world)) cleanParams.world = world;
  }
  if (Object.prototype.hasOwnProperty.call(params, "tab")) {
    const tab = String(params.tab).toLowerCase();
    if (/^[a-z0-9-]{1,24}$/.test(tab)) cleanParams.tab = tab;
  }
  return {
    ok: true,
    error: null,
    routeId: def.id,
    moduleId: def.moduleId,
    path: def.path,
    params: cleanParams,
    hash: buildHubHash(def.id, cleanParams)
  };
}

export function buildHubHash(routeId, params = {}) {
  const def = [...ROUTE_ALLOWLIST.values()].find((entry) => entry.id === routeId);
  const target = def || ROUTE_ALLOWLIST.get("hub");
  const query = encodeQuery(params);
  return `#${target.path}${query}`;
}

export function buildWorldLaunchHref(worldId, options = {}) {
  const world = normalizeWorldId(worldId);
  const base = typeof options.base === "string" && options.base ? options.base : "./brooklyn.html";
  if (!isSafeRelativeHref(base)) {
    return { ok: false, error: "unsafe-base", href: "./brooklyn.html" };
  }
  if (!world || !isKnownWorldId(world)) {
    return { ok: false, error: "unknown-world", href: base };
  }
  const query = encodeQuery({ world });
  const href = `${base}${query}`;
  if (typeof options.search === "string" && options.search.trim()) {
    return { ok: true, error: null, href: preserveRuntimeQueryParams(href, options.search), worldId: world };
  }
  return { ok: true, error: null, href, worldId: world };
}

export function createHubHistoryState(initialRoute = "#hub") {
  const initial = parseHubRoute(initialRoute);
  const current = initial.ok ? initial.hash : "#hub";
  return Object.freeze({
    version: HUB_ROUTE_VERSION,
    current,
    backStack: Object.freeze([]),
    forwardStack: Object.freeze([])
  });
}

function cloneState(state) {
  return {
    version: HUB_ROUTE_VERSION,
    current: state.current,
    backStack: [...state.backStack],
    forwardStack: [...state.forwardStack]
  };
}

export function navigateHubHistory(state, nextHash) {
  const base = isPlainObject(state) && typeof state.current === "string" ? state : createHubHistoryState();
  const next = parseHubRoute(nextHash);
  const targetHash = next.ok ? next.hash : "#hub";
  if (targetHash === base.current) {
    return Object.freeze({ ...cloneState(base), changed: false, route: parseHubRoute(base.current) });
  }
  const backStack = [...(base.backStack || []), base.current].slice(-50);
  return Object.freeze({
    version: HUB_ROUTE_VERSION,
    current: targetHash,
    backStack: Object.freeze(backStack),
    forwardStack: Object.freeze([]),
    changed: true,
    route: next.ok ? next : parseHubRoute("#hub")
  });
}

export function goBackHubHistory(state) {
  const base = isPlainObject(state) && typeof state.current === "string" ? state : createHubHistoryState();
  const backStack = [...(base.backStack || [])];
  if (backStack.length === 0) {
    return Object.freeze({ ...cloneState(base), changed: false, route: parseHubRoute(base.current) });
  }
  const previous = backStack.pop();
  const forwardStack = [base.current, ...(base.forwardStack || [])].slice(0, 50);
  return Object.freeze({
    version: HUB_ROUTE_VERSION,
    current: previous,
    backStack: Object.freeze(backStack),
    forwardStack: Object.freeze(forwardStack),
    changed: true,
    route: parseHubRoute(previous)
  });
}

export function goForwardHubHistory(state) {
  const base = isPlainObject(state) && typeof state.current === "string" ? state : createHubHistoryState();
  const forwardStack = [...(base.forwardStack || [])];
  if (forwardStack.length === 0) {
    return Object.freeze({ ...cloneState(base), changed: false, route: parseHubRoute(base.current) });
  }
  const next = forwardStack.shift();
  const backStack = [...(base.backStack || []), base.current].slice(-50);
  return Object.freeze({
    version: HUB_ROUTE_VERSION,
    current: next,
    backStack: Object.freeze(backStack),
    forwardStack: Object.freeze(forwardStack),
    changed: true,
    route: parseHubRoute(next)
  });
}
