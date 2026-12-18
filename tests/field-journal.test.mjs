import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  FIELD_JOURNAL_KEY,
  FIELD_JOURNAL_LIMITS,
  FIELD_JOURNAL_VERSION,
  createEmptyFieldJournal,
  createFieldJournalStorage,
  describeFieldJournal,
  exportFieldJournalJson,
  getFieldJournalSummary,
  parseFieldJournal,
  recordFieldJournalEntry,
  resetFieldJournal,
  serializeFieldJournal,
  validateFieldJournal
} from "../public/src/field-journal.js";

const worlds = [
  "../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json",
  "../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json"
].map(path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")));

function record(journal, kind, worldId, targetId, atMs, label = targetId) {
  return recordFieldJournalEntry(journal, { kind, worldId, targetId, label, detail: "", atMs });
}

function filledJournal(count) {
  let journal = createEmptyFieldJournal();
  for (let index = 0; index < count; index += 1) {
    journal = record(journal, "world", `world-${index}`, `place-${index}`, 1000 + index).journal;
  }
  return journal;
}

function createFakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); },
    snapshot: () => Object.fromEntries(data)
  };
}

test("empty journal validates and summarizes to zero", () => {
  const journal = createEmptyFieldJournal();
  assert.deepEqual(journal, { version: FIELD_JOURNAL_VERSION, worlds: [], homes: [], newspapers: [], props: [] });
  const validation = validateFieldJournal(journal);
  assert.equal(validation.ok, true);
  assert.deepEqual(getFieldJournalSummary(journal), { worlds: 0, homes: 0, newspapers: 0, props: 0, total: 0, entries: 0 });
  assert.match(describeFieldJournal(journal), /Field Journal is empty/);
});

test("recording is idempotent for the same world, target, and timestamp", () => {
  const first = record(createEmptyFieldJournal(), "world", "brooklyn-1984", "brooklyn-1984", 5000, "Brooklyn, October 1984");
  assert.equal(first.ok, true);
  assert.equal(first.recorded, true);
  const replay = record(first.journal, "world", "brooklyn-1984", "brooklyn-1984", 5000, "Brooklyn, October 1984");
  assert.equal(replay.ok, true);
  assert.equal(replay.recorded, false);
  assert.deepEqual(replay.journal, first.journal);
  const older = record(replay.journal, "world", "brooklyn-1984", "brooklyn-1984", 4999, "Brooklyn, October 1984");
  assert.equal(older.recorded, false);
  assert.deepEqual(older.journal, first.journal);
});

test("newer timestamps bump the encounter count without duplicating entries", () => {
  let journal = record(createEmptyFieldJournal(), "home", "brooklyn-1984", "marina-diner-interior", 1000, "Marina Diner").journal;
  journal = record(journal, "home", "brooklyn-1984", "marina-diner-interior", 4000, "Marina Diner").journal;
  assert.equal(journal.homes.length, 1);
  assert.equal(journal.homes[0].count, 2);
  assert.equal(journal.homes[0].firstAtMs, 1000);
  assert.equal(journal.homes[0].lastAtMs, 4000);
  assert.equal(getFieldJournalSummary(journal).entries, 2);
});

test("every journal kind records into its own list", () => {
  let journal = createEmptyFieldJournal();
  journal = record(journal, "world", "greenpoint-1984", "greenpoint-1984", 1000).journal;
  journal = record(journal, "home", "greenpoint-1984", "greenpoint-west-home", 1001).journal;
  journal = record(journal, "newspaper", "greenpoint-1984", "newspaper", 1002).journal;
  journal = record(journal, "prop", "greenpoint-1984", "vinyl-crate", 1003).journal;
  const summary = getFieldJournalSummary(journal);
  assert.deepEqual(summary, { worlds: 1, homes: 1, newspapers: 1, props: 1, total: 4, entries: 4 });
  assert.equal(journal.newspapers[0].targetId, "newspaper");
});

test("recording never mutates the input journal", () => {
  const journal = createEmptyFieldJournal();
  const snapshot = JSON.parse(JSON.stringify(journal));
  const result = record(journal, "world", "brooklyn-1984", "brooklyn-1984", 1000);
  assert.equal(result.ok, true);
  assert.deepEqual(journal, snapshot);
  assert.notEqual(result.journal, journal);
});

test("real world identifiers are accepted", () => {
  let journal = createEmptyFieldJournal();
  for (const data of worlds) {
    const worldId = data.id;
    journal = record(journal, "world", worldId, worldId, 1000, data.name).journal;
    for (const home of data.homes) journal = record(journal, "home", worldId, home.id, 1001, home.name).journal;
    for (const prop of data.inspectableProps?.props || []) {
      journal = record(journal, "prop", worldId, prop.propId, 1002, prop.label).journal;
    }
  }
  const validation = validateFieldJournal(journal);
  assert.equal(validation.ok, true, validation.errors.join("; "));
  assert.equal(journal.worlds.length, 2);
  assert.equal(journal.homes.length, worlds.reduce((total, data) => total + data.homes.length, 0));
});

test("invalid entries are rejected with exact errors", () => {
  const journal = createEmptyFieldJournal();
  const cases = [
    [{ kind: "portal", worldId: "brooklyn-1984", targetId: "x", label: "X", atMs: 1 }, "entry.kind"],
    [{ kind: "world", worldId: "Brooklyn 1984", targetId: "x", label: "X", atMs: 1 }, "entry.worldId"],
    [{ kind: "world", worldId: "brooklyn-1984", targetId: "", label: "X", atMs: 1 }, "entry.targetId"],
    [{ kind: "world", worldId: "brooklyn-1984", targetId: "x", label: "", atMs: 1 }, "entry.label"],
    [{ kind: "world", worldId: "brooklyn-1984", targetId: "x", label: "X" }, "entry.atMs"],
    [{ kind: "world", worldId: "brooklyn-1984", targetId: "x", label: "X", atMs: -5 }, "entry.atMs"],
    [{ kind: "world", worldId: "brooklyn-1984", targetId: "x", label: "X", detail: "y".repeat(200), atMs: 1 }, "entry.detail"]
  ];
  for (const [entry, expected] of cases) {
    const result = recordFieldJournalEntry(journal, entry);
    assert.equal(result.ok, false, `expected rejection for ${expected}`);
    assert.ok(result.errors.some(error => error.startsWith(expected)), `missing ${expected}: ${result.errors.join("; ")}`);
    assert.equal(result.recorded, false);
  }
});

test("validation rejects malformed documents", () => {
  const valid = record(createEmptyFieldJournal(), "world", "brooklyn-1984", "brooklyn-1984", 1000).journal;
  const cases = [
    [null, "journal: expected a plain object"],
    [{ ...valid, version: 99 }, "journal.version"],
    [{ ...valid, worlds: "none" }, "journal.worlds"],
    [{ ...valid, mystery: [] }, "journal.mystery: unknown field"],
    [(() => { const copy = { ...valid }; delete copy.homes; return copy; })(), "journal.homes: missing field"],
    [{ ...valid, homes: undefined }, "journal.homes: expected an array"],
    [{ ...valid, worlds: [{ ...valid.worlds[0], extra: true }] }, "journal.worlds[0].extra: unknown field"],
    [{ ...valid, worlds: [{ ...valid.worlds[0], count: 0 }] }, "journal.worlds[0].count"],
    [{ ...valid, worlds: [{ ...valid.worlds[0], firstAtMs: 2000 }] }, "journal.worlds[0].lastAtMs"],
    [{ ...valid, worlds: [valid.worlds[0], { ...valid.worlds[0] }] }, "duplicate entry"]
  ];
  for (const [document, expected] of cases) {
    const result = validateFieldJournal(document);
    assert.equal(result.ok, false, `expected rejection for ${expected}`);
    assert.equal(result.journal, null);
    assert.ok(result.errors.some(error => error.includes(expected)), `missing ${expected}: ${result.errors.join("; ")}`);
  }
});

test("entry limits are enforced per kind", () => {
  const full = filledJournal(FIELD_JOURNAL_LIMITS.worlds);
  assert.equal(validateFieldJournal(full).ok, true);
  const overflow = record(full, "world", "one-more", "one-more", 9999);
  assert.equal(overflow.ok, false);
  assert.equal(overflow.recorded, false);
  assert.match(overflow.errors[0], /entry limit is reached/);
});

test("parse recovers from malformed JSON and future versions", () => {
  const malformed = parseFieldJournal("{not json");
  assert.equal(malformed.recovered, true);
  assert.deepEqual(malformed.journal, createEmptyFieldJournal());
  assert.match(malformed.errors[0], /malformed JSON/);

  const future = parseFieldJournal(JSON.stringify({ version: 99, worlds: [] }));
  assert.equal(future.recovered, true);
  assert.deepEqual(future.journal, createEmptyFieldJournal());
  assert.match(future.errors[0], /unsupported version/);

  const blank = parseFieldJournal("");
  assert.equal(blank.recovered, false);
  assert.deepEqual(blank.journal, createEmptyFieldJournal());

  const valid = record(createEmptyFieldJournal(), "world", "brooklyn-1984", "brooklyn-1984", 1000).journal;
  const clean = parseFieldJournal(JSON.stringify(valid));
  assert.equal(clean.recovered, false);
  assert.deepEqual(clean.journal, valid);
});

test("parse keeps valid records from partially corrupt documents", () => {
  const good = record(createEmptyFieldJournal(), "home", "brooklyn-1984", "marina-diner-interior", 1000, "Marina Diner").journal;
  const raw = JSON.stringify({
    version: FIELD_JOURNAL_VERSION,
    worlds: [
      good.homes[0],
      { ...good.homes[0], count: -3 },
      { ...good.homes[0] }
    ],
    homes: "broken",
    newspapers: [good.homes[0]],
    props: [{ ...good.homes[0], targetId: "vinyl-crate", label: "Vinyl Crate" }]
  });
  const parsed = parseFieldJournal(raw);
  assert.equal(parsed.recovered, true);
  assert.equal(parsed.journal.worlds.length, 1, "invalid and duplicate records must be dropped");
  assert.equal(parsed.journal.homes.length, 0);
  assert.equal(parsed.journal.newspapers.length, 1);
  assert.equal(parsed.journal.props.length, 1);
  assert.equal(validateFieldJournal(parsed.journal).ok, true);
});

test("serialize round-trips through parse and rejects invalid input", () => {
  let journal = record(createEmptyFieldJournal(), "world", "brooklyn-1984", "brooklyn-1984", 1000, "Brooklyn, October 1984").journal;
  journal = record(journal, "prop", "brooklyn-1984", "vinyl-crate", 2000, "Vinyl Crate", "Record crate").journal;
  const serialized = serializeFieldJournal(journal);
  assert.equal(serialized.ok, true);
  assert.deepEqual(parseFieldJournal(serialized.json).journal, journal);

  const invalid = serializeFieldJournal({ version: 1 });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.json, "");
});

test("export payload is deterministic and versioned", () => {
  const journal = record(createEmptyFieldJournal(), "newspaper", "greenpoint-1984", "newspaper", 1000, "The Greenpoint Gazette").journal;
  const first = exportFieldJournalJson(journal);
  const second = exportFieldJournalJson(journal);
  assert.equal(first.ok, true);
  assert.equal(first.json, second.json);
  const payload = JSON.parse(first.json);
  assert.equal(payload.format, "mulyon.field-journal-export");
  assert.equal(payload.version, FIELD_JOURNAL_VERSION);
  assert.deepEqual(payload.journal, journal);
  assert.equal(exportFieldJournalJson({ version: 1 }).ok, false);
});

test("reset returns a fresh empty journal", () => {
  const journal = record(createEmptyFieldJournal(), "world", "brooklyn-1984", "brooklyn-1984", 1000).journal;
  const cleared = resetFieldJournal();
  assert.deepEqual(cleared, createEmptyFieldJournal());
  assert.notEqual(cleared, journal);
  assert.deepEqual(getFieldJournalSummary(journal).total, 1);
});

test("storage adapter saves, loads, and resets a journal", () => {
  const storage = createFakeStorage();
  const adapter = createFieldJournalStorage(storage);
  assert.equal(adapter.isAvailable(), true);
  assert.equal(adapter.key, FIELD_JOURNAL_KEY);
  const journal = record(createEmptyFieldJournal(), "home", "brooklyn-1984", "marina-diner-interior", 1000, "Marina Diner").journal;
  assert.equal(adapter.save(journal).ok, true);
  assert.ok(storage.snapshot()[FIELD_JOURNAL_KEY].includes("marina-diner-interior"));
  assert.deepEqual(adapter.load().journal, journal);
  assert.equal(adapter.reset().ok, true);
  assert.deepEqual(adapter.load().journal, createEmptyFieldJournal());
});

test("storage adapter degrades safely when storage fails", () => {
  const unavailable = createFieldJournalStorage(null);
  assert.equal(unavailable.isAvailable(), false);
  const unavailableLoad = unavailable.load();
  assert.equal(unavailableLoad.ok, false);
  assert.deepEqual(unavailableLoad.journal, createEmptyFieldJournal());
  assert.equal(unavailable.save(createEmptyFieldJournal()).ok, false);

  const blocked = {
    getItem() { throw new Error("blocked by policy"); },
    setItem() { throw new Error("blocked by policy"); },
    removeItem() { throw new Error("blocked by policy"); }
  };
  const blockedAdapter = createFieldJournalStorage(blocked);
  const blockedLoad = blockedAdapter.load();
  assert.equal(blockedLoad.ok, false);
  assert.match(blockedLoad.errors[0], /blocked by policy/);
  assert.equal(blockedAdapter.isAvailable(), false);

  const quotaStorage = createFakeStorage();
  const quotaAdapter = createFieldJournalStorage(quotaStorage);
  quotaStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  const quotaSave = quotaAdapter.save(createEmptyFieldJournal());
  assert.equal(quotaSave.ok, false);
  assert.match(quotaSave.errors[0], /QuotaExceededError/);
});

test("corrupt stored JSON recovers to an empty journal", () => {
  const storage = createFakeStorage({ [FIELD_JOURNAL_KEY]: "{broken" });
  const adapter = createFieldJournalStorage(storage);
  const loaded = adapter.load();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.recovered, true);
  assert.deepEqual(loaded.journal, createEmptyFieldJournal());
  assert.equal(adapter.isAvailable(), true);
});
