// Pure locale engine: message lookup, interpolation, fallback, direction, and
// browser-language negotiation. Importing this module touches no DOM globals;
// the direction helper is duck-typed so Node tests can pass a stub element.

import {
  DEFAULT_LOCALE,
  LOCALE_META,
  baseLocaleCode,
  getLocaleMeta,
  normalizeLocaleCode
} from "./locale-meta.js";

const PLACEHOLDER_RE = /\{([a-zA-Z0-9_]+)\}/g;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Flatten nested message objects into a `Map` of dot-separated keys. */
export function flattenMessages(messages, prefix = "", out = new Map()) {
  if (!isPlainObject(messages)) return out;
  for (const key of Object.keys(messages)) {
    const value = messages[key];
    const flatKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(flatKey, value);
    else if (isPlainObject(value)) flattenMessages(value, flatKey, out);
  }
  return out;
}

/**
 * Replace `{name}` placeholders with plain string values.
 * Missing/null params keep their placeholder; values are never parsed as HTML.
 */
export function interpolate(template, params = {}) {
  if (typeof template !== "string") return "";
  if (!isPlainObject(params)) return template;
  return template.replace(PLACEHOLDER_RE, (match, name) => {
    const value = params[name];
    if (value === undefined || value === null) return match;
    return String(value);
  });
}

/** Coerce any direction input to the two values the DOM contract allows. */
export function normalizeDirection(dir) {
  return typeof dir === "string" && dir.trim().toLowerCase() === "rtl" ? "rtl" : "ltr";
}

/**
 * Apply `dir` to a duck-typed element. Returns false when no element is given.
 * Callers must only pass UI overlay/menu nodes, never the 3D canvas.
 */
export function applyDirToElement(el, dir) {
  if (!el || typeof el.setAttribute !== "function") return false;
  el.setAttribute("dir", normalizeDirection(dir));
  return true;
}

/**
 * Pick the best supported locale for a navigator-style language list.
 * Exact tags win, then primary subtags (`en-US` -> `en`), then `fallback`
 * (or the first supported locale).
 */
export function detectPreferredLocale(navLanguages, supported, fallback = null) {
  const supportedList = Array.isArray(supported)
    ? supported.filter((code) => typeof code === "string" && code)
    : [];
  const byNormalized = new Map();
  for (const code of supportedList) byNormalized.set(normalizeLocaleCode(code), code);

  const languages = Array.isArray(navLanguages) ? navLanguages : [];
  for (const language of languages) {
    const normalized = normalizeLocaleCode(language);
    if (!normalized) continue;
    if (byNormalized.has(normalized)) return byNormalized.get(normalized);
    const base = baseLocaleCode(normalized);
    if (byNormalized.has(base)) return byNormalized.get(base);
  }
  if (typeof fallback === "string" && fallback) return fallback;
  return supportedList.length > 0 ? supportedList[0] : null;
}

/**
 * Create an isolated translator instance.
 * `locales` is `{ code: messages }` or `{ code: { meta, messages } }`.
 */
export function createI18n({ defaultLocale = DEFAULT_LOCALE, fallbackLocale = DEFAULT_LOCALE, locales = {} } = {}) {
  const defaultCode = normalizeLocaleCode(defaultLocale) || DEFAULT_LOCALE;
  const fallbackCode = normalizeLocaleCode(fallbackLocale) || defaultCode;
  const tables = new Map();
  const metas = new Map();
  const listeners = new Set();
  let activeCode = defaultCode;

  function install(code, meta, messages) {
    const normalized = normalizeLocaleCode(code);
    if (!normalized) return false;
    const known = getLocaleMeta(normalized, LOCALE_META);
    const source = isPlainObject(meta) ? meta : known;
    metas.set(normalized, Object.freeze({
      code: normalized,
      dir: normalizeDirection(source.dir ?? known.dir),
      label: typeof source.label === "string" && source.label ? source.label : normalized
    }));
    tables.set(normalized, flattenMessages(messages));
    return true;
  }

  function notify() {
    const detail = Object.freeze({ locale: activeCode, dir: getDir() });
    for (const listener of listeners) {
      try {
        listener(detail);
      } catch {
        // A broken subscriber must never block a locale switch.
      }
    }
  }

  function getDir() {
    const meta = metas.get(activeCode) ?? getLocaleMeta(activeCode, LOCALE_META);
    return normalizeDirection(meta.dir);
  }

  function setLocale(code) {
    const normalized = normalizeLocaleCode(code);
    const base = baseLocaleCode(normalized);
    const target = tables.has(normalized) ? normalized : tables.has(base) ? base : "";
    if (!target) return false;
    if (target === activeCode) return true;
    activeCode = target;
    notify();
    return true;
  }

  function t(key, params = {}) {
    const flatKey = typeof key === "string" ? key : String(key ?? "");
    if (!flatKey) return "";
    const active = tables.get(activeCode);
    let template = active ? active.get(flatKey) : undefined;
    if (typeof template !== "string" && activeCode !== fallbackCode) {
      const fallback = tables.get(fallbackCode);
      template = fallback ? fallback.get(flatKey) : undefined;
    }
    return typeof template === "string" ? interpolate(template, params) : flatKey;
  }

  function getMissingKeys(localeCode) {
    const normalized = normalizeLocaleCode(localeCode);
    if (!normalized || normalized === fallbackCode || normalized === defaultCode) return [];
    const reference = tables.get(fallbackCode) ?? tables.get(defaultCode);
    const target = tables.get(normalized);
    if (!reference || !target) return [];
    return [...reference.keys()].filter((key) => !target.has(key)).sort();
  }

  function registerLocale(meta, messages) {
    const code = isPlainObject(meta) ? meta.code : meta;
    const ok = install(code, meta, messages);
    if (ok && normalizeLocaleCode(code) === activeCode) notify();
    return ok;
  }

  /** Sorted flat keys of a locale, falling back to the active/fallback table. */
  function getKeys(code = activeCode) {
    const normalized = normalizeLocaleCode(code);
    const table = tables.get(normalized || activeCode) ?? tables.get(fallbackCode);
    return table ? [...table.keys()].sort() : [];
  }

  function subscribe(listener) {
    if (typeof listener !== "function") return () => false;
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  if (isPlainObject(locales)) {
    for (const code of Object.keys(locales)) {
      const pack = locales[code];
      if (isPlainObject(pack) && ("messages" in pack || "meta" in pack)) install(code, pack.meta, pack.messages);
      else install(code, null, pack);
    }
  }
  if (!tables.has(activeCode)) {
    activeCode = tables.has(fallbackCode) ? fallbackCode : tables.keys().next().value ?? activeCode;
  }

  return Object.freeze({
    t,
    setLocale,
    getLocale: () => activeCode,
    getDir,
    registerLocale,
    getMissingKeys,
    subscribe,
    getKeys,
    getAvailableLocales: () => [...tables.keys()].sort(),
    getLocaleMeta: (code) => metas.get(normalizeLocaleCode(code)) ?? null
  });
}
