// Pure, local-only field journal for Mul-Yon.
//
// A versioned, privacy-free ledger of what the player has discovered: worlds,
// walk-in homes, newspapers, and inspected props. Records are keyed by
// world + target and carry only labels the world JSON already publishes, plus
// first/last timestamps and an encounter count. No PII, no backend, no DOM.
// Browser persistence is a thin adapter over a Storage-like object.

export const FIELD_JOURNAL_VERSION = 1;
export const FIELD_JOURNAL_KEY = "mulyon.field-journal.v1";
export const FIELD_JOURNAL_KINDS = Object.freeze(["world", "home", "newspaper", "prop"]);
export const FIELD_JOURNAL_LIMITS = Object.freeze({
  worlds: 64,
  homes: 128,
  newspapers: 64,
  props: 128
});
export const MAX_FIELD_JOURNAL_LABEL = 120;
export const MAX_FIELD_JOURNAL_DETAIL = 160;
export const MAX_FIELD_JOURNAL_COUNT = 1000000;

const DOCUMENT_KEYS = ["version", "worlds", "homes", "newspapers", "props"];
const RECORD_KEYS = new Set(["worldId", "targetId", "label", "detail", "firstAtMs", "lastAtMs", "count"]);
const DOCUMENT_KEY_SET = new Set(DOCUMENT_KEYS);
const ID_PATTERN = /^[a-z0-9]+(?:[-:.][a-z0-9]+)*$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const KIND_LISTS = Object.freeze({
  world: "worlds",
  home: "homes",
  newspaper: "newspapers",
  prop: "props"
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isSafeId(value, maxLength = 80) {
  return typeof value === "string" && value.length <= maxLength && ID_PATTERN.test(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim().length;
  return trimmed >= minLength && value.length <= maxLength;
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}

function recordKey(record) {
  return `${record.worldId}|${record.targetId}`;
}

function cloneRecord(record) {
  return {
    worldId: record.worldId,
    targetId: record.targetId,
    label: record.label,
    detail: record.detail,
    firstAtMs: record.firstAtMs,
    lastAtMs: record.lastAtMs,
    count: record.count
  };
}

function validateRecord(record, label, errors) {
  if (!isPlainObject(record)) {
    errors.push(`${label}: expected a plain object`);
    return false;
  }
  let ok = true;
  for (const key of Object.keys(record)) {
    if (!RECORD_KEYS.has(key)) {
      errors.push(`${label}.${key}: unknown field`);
      ok = false;
    }
  }
  for (const key of RECORD_KEYS) {
    if (!(key in record)) {
      errors.push(`${label}.${key}: missing field`);
      ok = false;
    }
  }
  if (!isSafeId(record.worldId)) {
    errors.push(`${label}.worldId: expected a kebab-case identifier`);
    ok = false;
  }
  if (!isSafeId(record.targetId)) {
    errors.push(`${label}.targetId: expected a kebab-case identifier`);
    ok = false;
  }
  if (!isBoundedText(record.label, 1, MAX_FIELD_JOURNAL_LABEL)) {
    errors.push(`${label}.label: expected 1-${MAX_FIELD_JOURNAL_LABEL} printable characters`);
    ok = false;
  }
  if (!isBoundedText(record.detail, 0, MAX_FIELD_JOURNAL_DETAIL)) {
    errors.push(`${label}.detail: expected at most ${MAX_FIELD_JOURNAL_DETAIL} printable characters`);
    ok = false;
  }
  if (!isTimestamp(record.firstAtMs) || !isTimestamp(record.lastAtMs)) {
    errors.push(`${label}.lastAtMs: expected millisecond timestamps`);
    ok = false;
  } else if (record.firstAtMs > record.lastAtMs) {
    errors.push(`${label}.lastAtMs: expected to be at or after firstAtMs`);
    ok = false;
  }
  if (!Number.isInteger(record.count) || record.count < 1 || record.count > MAX_FIELD_JOURNAL_COUNT) {
    errors.push(`${label}.count: expected an integer from 1 to ${MAX_FIELD_JOURNAL_COUNT}`);
    ok = false;
  }
  return ok;
}

/** Create an empty, versioned field journal. */
export function createEmptyFieldJournal() {
  return { version: FIELD_JOURNAL_VERSION, worlds: [], homes: [], newspapers: [], props: [] };
}

/**
 * Strictly validate a field journal document.
 * Returns `{ ok, errors, journal }` with a detached copy when valid.
 */
export function validateFieldJournal(document) {
  const errors = [];
  if (!isPlainObject(document)) {
    return { ok: false, errors: ["journal: expected a plain object"], journal: null };
  }
  for (const key of Object.keys(document)) {
    if (!DOCUMENT_KEY_SET.has(key)) errors.push(`journal.${key}: unknown field`);
  }
  for (const key of DOCUMENT_KEYS) {
    if (!(key in document)) errors.push(`journal.${key}: missing field`);
  }
  if (document.version !== FIELD_JOURNAL_VERSION) {
    errors.push(`journal.version: expected ${FIELD_JOURNAL_VERSION}`);
  }
  for (const listName of Object.values(KIND_LISTS)) {
    const list = document[listName];
    if (!Array.isArray(list)) {
      errors.push(`journal.${listName}: expected an array`);
      continue;
    }
    if (list.length > FIELD_JOURNAL_LIMITS[listName]) {
      errors.push(`journal.${listName}: expected at most ${FIELD_JOURNAL_LIMITS[listName]} entries`);
    }
    const seen = new Set();
    list.forEach((record, index) => {
      const label = `journal.${listName}[${index}]`;
      if (!validateRecord(record, label, errors)) return;
      const key = recordKey(record);
      if (seen.has(key)) errors.push(`${label}: duplicate entry for ${key}`);
      seen.add(key);
    });
  }
  if (errors.length) return { ok: false, errors, journal: null };
  return {
    ok: true,
    errors: [],
    journal: {
      version: FIELD_JOURNAL_VERSION,
      worlds: document.worlds.map(cloneRecord),
      homes: document.homes.map(cloneRecord),
      newspapers: document.newspapers.map(cloneRecord),
      props: document.props.map(cloneRecord)
    }
  };
}

/**
 * Forgiving parser for stored/exported journals.
 * Malformed JSON or a future version starts fresh; partially corrupt documents
 * keep every valid record and drop duplicates/invalid entries.
 */
export function parseFieldJournal(raw) {
  const empty = () => ({ journal: createEmptyFieldJournal(), recovered: false, errors: [] });
  if (typeof raw !== "string" || raw.trim() === "") return empty();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { journal: createEmptyFieldJournal(), recovered: true, errors: ["journal: malformed JSON; starting a fresh journal"] };
  }
  if (!isPlainObject(data) || data.version !== FIELD_JOURNAL_VERSION) {
    return { journal: createEmptyFieldJournal(), recovered: true, errors: ["journal: unsupported version; starting a fresh journal"] };
  }
  const journal = createEmptyFieldJournal();
  const errors = [];
  let recovered = false;
  for (const listName of Object.values(KIND_LISTS)) {
    const source = data[listName];
    if (!Array.isArray(source)) {
      if (source !== undefined) {
        errors.push(`journal.${listName}: expected an array; skipped`);
        recovered = true;
      }
      continue;
    }
    const seen = new Set();
    for (const candidate of source) {
      if (journal[listName].length >= FIELD_JOURNAL_LIMITS[listName]) {
        errors.push(`journal.${listName}: over the ${FIELD_JOURNAL_LIMITS[listName]} entry limit; trimmed`);
        recovered = true;
        break;
      }
      const recordErrors = [];
      if (!validateRecord(candidate, `journal.${listName}`, recordErrors)) {
        recovered = true;
        continue;
      }
      const key = recordKey(candidate);
      if (seen.has(key)) {
        recovered = true;
        continue;
      }
      seen.add(key);
      journal[listName].push(cloneRecord(candidate));
    }
  }
  return { journal, recovered, errors };
}

/** Serialize a validated journal. Returns `{ ok, errors, json }`. */
export function serializeFieldJournal(journal) {
  const validation = validateFieldJournal(journal);
  if (!validation.ok) return { ok: false, errors: validation.errors, json: "" };
  return { ok: true, errors: [], json: JSON.stringify(validation.journal) };
}

/**
 * Record one discovery idempotently.
 *
 * Entries are keyed by kind + worldId + targetId. Replaying the same event at
 * the same (or an older) timestamp is a no-op; a newer timestamp bumps the
 * encounter count. Inputs are never mutated.
 */
export function recordFieldJournalEntry(journal, entry) {
  const validation = validateFieldJournal(journal);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors, journal: null, recorded: false };
  }
  if (!isPlainObject(entry)) {
    return { ok: false, errors: ["entry: expected a plain object"], journal: validation.journal, recorded: false };
  }
  const errors = [];
  if (!FIELD_JOURNAL_KINDS.includes(entry.kind)) {
    errors.push(`entry.kind: expected one of ${FIELD_JOURNAL_KINDS.join(", ")}`);
  }
  if (!isSafeId(entry.worldId)) errors.push("entry.worldId: expected a kebab-case identifier");
  if (!isSafeId(entry.targetId)) errors.push("entry.targetId: expected a kebab-case identifier");
  if (!isBoundedText(entry.label, 1, MAX_FIELD_JOURNAL_LABEL)) {
    errors.push(`entry.label: expected 1-${MAX_FIELD_JOURNAL_LABEL} printable characters`);
  }
  if ("detail" in entry && !isBoundedText(entry.detail, 0, MAX_FIELD_JOURNAL_DETAIL)) {
    errors.push(`entry.detail: expected at most ${MAX_FIELD_JOURNAL_DETAIL} printable characters`);
  }
  if (!isTimestamp(entry.atMs)) errors.push("entry.atMs: expected a millisecond timestamp");
  if (errors.length) {
    return { ok: false, errors, journal: validation.journal, recorded: false };
  }

  const journalCopy = validation.journal;
  const listName = KIND_LISTS[entry.kind];
  const list = journalCopy[listName];
  const index = list.findIndex(record => record.worldId === entry.worldId && record.targetId === entry.targetId);
  if (index === -1) {
    if (list.length >= FIELD_JOURNAL_LIMITS[listName]) {
      return {
        ok: false,
        errors: [`journal.${listName}: the ${FIELD_JOURNAL_LIMITS[listName]} entry limit is reached`],
        journal: journalCopy,
        recorded: false
      };
    }
    list.push({
      worldId: entry.worldId,
      targetId: entry.targetId,
      label: entry.label,
      detail: entry.detail ?? "",
      firstAtMs: entry.atMs,
      lastAtMs: entry.atMs,
      count: 1
    });
    return { ok: true, errors: [], journal: journalCopy, recorded: true };
  }
  const existing = list[index];
  if (entry.atMs <= existing.lastAtMs) {
    return { ok: true, errors: [], journal: journalCopy, recorded: false };
  }
  list[index] = {
    ...existing,
    label: entry.label,
    detail: entry.detail ?? existing.detail,
    lastAtMs: entry.atMs,
    count: Math.min(MAX_FIELD_JOURNAL_COUNT, existing.count + 1)
  };
  return { ok: true, errors: [], journal: journalCopy, recorded: true };
}

/** Count unique entries per kind plus total encounters. */
export function getFieldJournalSummary(journal) {
  const validation = validateFieldJournal(journal);
  if (!validation.ok) return { worlds: 0, homes: 0, newspapers: 0, props: 0, total: 0, entries: 0 };
  const { worlds, homes, newspapers, props } = validation.journal;
  const entries = [...worlds, ...homes, ...newspapers, ...props].reduce((total, record) => total + record.count, 0);
  return {
    worlds: worlds.length,
    homes: homes.length,
    newspapers: newspapers.length,
    props: props.length,
    total: worlds.length + homes.length + newspapers.length + props.length,
    entries
  };
}

/** One-line, screen-reader-friendly journal status for the HUD/menu. */
export function describeFieldJournal(journal) {
  const summary = getFieldJournalSummary(journal);
  if (!summary.total) {
    return "Field Journal is empty. Explore a world, walk into a home, read a newspaper, or inspect a prop to begin.";
  }
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return `Field Journal: ${plural(summary.worlds, "world")} · ${plural(summary.homes, "home")} · ` +
    `${plural(summary.newspapers, "newspaper")} · ${plural(summary.props, "prop")} ` +
    `(${plural(summary.entries, "logged visit")})`;
}

/** Deterministic export payload as pretty JSON. */
export function exportFieldJournalJson(journal) {
  const validation = validateFieldJournal(journal);
  if (!validation.ok) return { ok: false, errors: validation.errors, json: "" };
  return {
    ok: true,
    errors: [],
    json: JSON.stringify({ format: "mulyon.field-journal-export", version: FIELD_JOURNAL_VERSION, journal: validation.journal }, null, 2)
  };
}

/** Fresh empty journal (used by the menu reset action and storage clear). */
export function resetFieldJournal() {
  return createEmptyFieldJournal();
}

/**
 * Safe persistence adapter over a Storage-like object (`localStorage` in the
 * browser, an in-memory fake in tests). Never throws: failures are reported as
 * `{ ok: false, errors }` so the world keeps running without storage.
 */
export function createFieldJournalStorage(storage, options = {}) {
  const key = options.key || FIELD_JOURNAL_KEY;
  let available = Boolean(storage) &&
    typeof storage.getItem === "function" &&
    typeof storage.setItem === "function" &&
    typeof storage.removeItem === "function";

  return Object.freeze({
    key,
    isAvailable() {
      return available;
    },
    load() {
      if (!available) {
        return { ok: false, errors: ["storage: unavailable"], journal: createEmptyFieldJournal(), recovered: false };
      }
      try {
        const parsed = parseFieldJournal(storage.getItem(key));
        return { ok: true, errors: parsed.errors, journal: parsed.journal, recovered: parsed.recovered };
      } catch (error) {
        available = false;
        return { ok: false, errors: [`storage: ${error.message}`], journal: createEmptyFieldJournal(), recovered: false };
      }
    },
    save(journal) {
      if (!available) return { ok: false, errors: ["storage: unavailable"] };
      const serialized = serializeFieldJournal(journal);
      if (!serialized.ok) return serialized;
      try {
        storage.setItem(key, serialized.json);
        return { ok: true, errors: [] };
      } catch (error) {
        return { ok: false, errors: [`storage: ${error.message}`] };
      }
    },
    reset() {
      if (!available) return { ok: false, errors: ["storage: unavailable"] };
      try {
        storage.removeItem(key);
        return { ok: true, errors: [] };
      } catch (error) {
        return { ok: false, errors: [`storage: ${error.message}`] };
      }
    }
  });
}
