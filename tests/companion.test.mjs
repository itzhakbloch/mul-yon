import assert from "node:assert/strict";
import fs from "node:fs";
import {
  COMPANION_MEMORY_EXPORT_FORMAT,
  COMPANION_MEMORY_EXPORT_VERSION,
  COMPANION_SCHEMA_VERSION,
  COMPANION_STORE_VERSION,
  DEFAULT_TRANSCRIPT_PAGE_SIZE,
  DEFAULT_TRANSCRIPT_WINDOW,
  MAX_MEMORY_ENTRIES,
  MAX_MEMORY_EXPORT_BYTES,
  appendPersonaMemory,
  askCompanion,
  clearPersonaMemory,
  createCompanionStore,
  createOfflineAdapter,
  deletePersonaMemoryEntry,
  editPersonaMemoryEntry,
  exportPersonaMemory,
  getCompanionOrientationHint,
  getCompanionTranscriptWindow,
  getPersona,
  getPersonaMemory,
  importPersonaMemory,
  parseCompanionStore,
  parsePersonaMemoryExport,
  previewPersonaMemoryImport,
  renderCompanionTemplate,
  serializeCompanionStore,
  setSelectedCompanion,
  validateCompanionAdapter,
  validateCompanionCatalog,
  validatePersona,
  validatePersonaMemoryExport
} from "../public/src/companion.js";
import {
  COMPANION_CONTEXT_VERSION,
  adaptCompanionContext,
  formatClockLabel,
  getClockPeriod,
  getLightPhase,
  normalizeClockHour
} from "../public/src/companion-context.js";
import { clockHourFromPhase } from "../public/worlds/packages/brooklyn-1984/src/data/patrol.js";
import {
  COMPANION_ACCESSIBILITY_STORAGE_KEY,
  COMPANION_ACCESSIBILITY_VERSION,
  COMPANION_CAPTION_RATES,
  COMPANION_CAPTION_SPEEDS,
  COMPANION_TEXT_SIZES,
  DEFAULT_COMPANION_ACCESSIBILITY,
  describeCompanionAccessibility,
  getCompanionCaptionDurationMs,
  getCompanionCaptionRate,
  getCompanionCaptionReveal,
  normalizeCompanionAccessibility,
  parseCompanionAccessibility,
  serializeCompanionAccessibility,
  updateCompanionAccessibility
} from "../public/src/companion-accessibility.js";
import {
  COMPANION_LEDGER_STORAGE_KEY,
  COMPANION_PROPOSAL_TOOLS,
  COMPANION_PROPOSAL_VERSION,
  DEFAULT_LEDGER_TOKENS,
  DEFAULT_PROPOSAL_TTL_MS,
  cancelCompanionProposal,
  confirmCompanionProposal,
  createCompanionLedger,
  createCompanionProposal,
  createCompanionProposalForPersona,
  describeCompanionProposalConsequences,
  formatCompanionLedgerSummary,
  formatCompanionProposalSummary,
  getCompanionProposalPreview,
  getCompanionProposalStatus,
  isCompanionProposalPermitted,
  normalizeCompanionProposalRequest,
  parseCompanionLedger,
  serializeCompanionLedger,
  validateCompanionLedger,
  validateCompanionProposal,
  validateCompanionProposalAgainstLedger,
  validateCompanionProposalRequest
} from "../public/src/companion-proposals.js";

const catalog = JSON.parse(fs.readFileSync(new URL("../public/companions/personas.json", import.meta.url), "utf8"));
assert.deepEqual(validateCompanionCatalog(catalog), []);
assert.equal(catalog.schemaVersion, COMPANION_SCHEMA_VERSION);

const adapter = createOfflineAdapter();
assert.deepEqual(validateCompanionAdapter(adapter), []);

const miri = getPersona(catalog, "miri-compass");
const hello = await askCompanion(adapter, { persona: miri, message: "Hello there" });
assert.equal(hello.text, miri.personality.greeting);
assert.ok(Array.isArray(hello.suggestions));

const nav = await askCompanion(adapter, {
  persona: miri,
  message: "Where is the diner?",
  context: { nearbyPlace: "Marina Diner" }
});
assert.match(nav.text, /Marina Diner/);
assert.match(nav.text, /WALK IN/);

const arcade = await askCompanion(adapter, { persona: getPersona(catalog, "toby-highscore"), message: "Any arcade tips?" });
assert.match(arcade.text, /pattern|cabinet|beat/i);

const repeatA = await askCompanion(adapter, { persona: miri, message: "Tell me something", memory: [] });
const repeatB = await askCompanion(adapter, { persona: miri, message: "Tell me something", memory: [] });
assert.equal(repeatA.text, repeatB.text, "offline adapter should be deterministic");

const duplicate = structuredClone(catalog);
duplicate.personas.push(structuredClone(miri));
assert.ok(validateCompanionCatalog(duplicate).some(error => error.includes("duplicate id")));

const badTool = structuredClone(miri);
badTool.permissions.defaultTools.push("proposal:purchase");
assert.ok(validatePersona(badTool).some(error => error.includes("read-only tool")));

const missingConfirm = structuredClone(miri);
missingConfirm.permissions.confirmationRequired = [];
assert.ok(validatePersona(missingConfirm).some(error => error.includes("must include")));

const executable = structuredClone(miri);
executable.script = "alert(1)";
assert.ok(validatePersona(executable).some(error => error.includes("unknown field")));

const badAdapter = { id: "broken", label: "Broken" };
assert.ok(validateCompanionAdapter(badAdapter).some(error => error.includes("respond")));

const fakeLikeness = structuredClone(miri);
fakeLikeness.voice.provenance = "licensed-real-person";
assert.ok(validatePersona(fakeLikeness).some(error => error.includes("synthetic-original")));

let memoryStore = createCompanionStore();
assert.equal(memoryStore.version, COMPANION_STORE_VERSION);
memoryStore = setSelectedCompanion(memoryStore, "toby-highscore");
assert.equal(memoryStore.selectedPersonaId, "toby-highscore");
memoryStore = appendPersonaMemory(memoryStore, "toby-highscore", { role: "user", text: "Arcade tips?", createdAt: 10 });
memoryStore = appendPersonaMemory(memoryStore, "toby-highscore", { role: "companion", text: arcade.text, createdAt: 11 });
memoryStore = appendPersonaMemory(memoryStore, "miri-compass", { role: "user", text: "Where am I?", createdAt: 12 });
const tobyMemory = getPersonaMemory(memoryStore, "toby-highscore");
assert.equal(tobyMemory.length, 2);
assert.deepEqual(tobyMemory.map(entry => entry.role), ["user", "companion"]);
const roundTrip = parseCompanionStore(serializeCompanionStore(memoryStore));
assert.equal(roundTrip.selectedPersonaId, "toby-highscore");
assert.deepEqual(getPersonaMemory(roundTrip, "toby-highscore"), tobyMemory);
assert.equal(roundTrip.nextId, 4);

let capped = createCompanionStore();
for (let index = 0; index < MAX_MEMORY_ENTRIES + 5; index++) {
  capped = appendPersonaMemory(capped, "odette-index", { role: "note", text: `note ${index}`, createdAt: index });
}
const cappedMemory = getPersonaMemory(capped, "odette-index");
assert.equal(cappedMemory.length, MAX_MEMORY_ENTRIES);
assert.equal(cappedMemory[0].text, "note 5");
assert.equal(new Set(cappedMemory.map(entry => entry.id)).size, MAX_MEMORY_ENTRIES);

const cleared = clearPersonaMemory(roundTrip, "toby-highscore");
assert.deepEqual(getPersonaMemory(cleared, "toby-highscore"), []);
assert.equal(getPersonaMemory(cleared, "miri-compass").length, 1);
assert.equal(parseCompanionStore("{not valid json").version, COMPANION_STORE_VERSION);
assert.deepEqual(parseCompanionStore(JSON.stringify({ version: 99, byPersona: {} })).byPersona, {});
const malformedStore = parseCompanionStore(JSON.stringify({
  version: 1,
  selectedPersonaId: "../../bad",
  nextId: "x",
  byPersona: {
    "toby-highscore": [
      { role: "user", text: "kept", createdAt: 1 },
      { role: "system", text: "dropped" },
      { role: "note", text: "   " },
      null
    ],
    "bad id": [{ role: "user", text: "dropped" }]
  }
}));
assert.equal(malformedStore.selectedPersonaId, null);
assert.equal(malformedStore.byPersona["toby-highscore"].length, 1);
assert.equal(malformedStore.byPersona["bad id"], undefined);
assert.throws(() => appendPersonaMemory(malformedStore, "toby-highscore", { role: "user", text: "" }), /non-empty text/);
assert.throws(() => setSelectedCompanion(malformedStore, "../bad"), /Invalid companion persona id/);

let editable = createCompanionStore();
editable = setSelectedCompanion(editable, "miri-compass");
editable = appendPersonaMemory(editable, "miri-compass", { role: "user", text: "  First note  ", createdAt: 5 });
editable = appendPersonaMemory(editable, "miri-compass", { role: "companion", text: "Second reply", createdAt: 6 });
editable = appendPersonaMemory(editable, "toby-highscore", { role: "note", text: "Toby secret note", createdAt: 7 });
const editableMiri = getPersonaMemory(editable, "miri-compass");
assert.equal(editableMiri[0].text, "First note");
const editedOne = editPersonaMemoryEntry(editable, "miri-compass", editableMiri[0].id, { text: "  Updated note  ", role: "note" });
const editedMemory = getPersonaMemory(editedOne, "miri-compass");
assert.equal(editedMemory[0].id, editableMiri[0].id);
assert.equal(editedMemory[0].createdAt, 5);
assert.equal(editedMemory[0].text, "Updated note");
assert.equal(editedMemory[0].role, "note");
assert.throws(() => editPersonaMemoryEntry(editedOne, "miri-compass", editableMiri[0].id, { text: "   " }), /cannot be empty/);
assert.throws(() => editPersonaMemoryEntry(editedOne, "miri-compass", editableMiri[0].id, { createdAt: 99 }), /Unknown memory edit field/);
assert.throws(() => editPersonaMemoryEntry(editedOne, "miri-compass", "m999", { text: "Missing" }), /not found/);
assert.throws(() => editPersonaMemoryEntry(editedOne, "miri-compass", "bad", { text: "Bad id" }), /Invalid companion memory entry id/);

const afterSingleDelete = deletePersonaMemoryEntry(editedOne, "miri-compass", editableMiri[1].id);
assert.deepEqual(getPersonaMemory(afterSingleDelete, "miri-compass").map(entry => entry.text), ["Updated note"]);
assert.equal(getPersonaMemory(afterSingleDelete, "toby-highscore").length, 1);
const afterFinalDelete = deletePersonaMemoryEntry(afterSingleDelete, "miri-compass", editableMiri[0].id);
assert.deepEqual(getPersonaMemory(afterFinalDelete, "miri-compass"), []);
assert.equal(afterFinalDelete.byPersona["miri-compass"], undefined);
assert.equal(getPersonaMemory(afterFinalDelete, "toby-highscore").length, 1);
assert.throws(() => deletePersonaMemoryEntry(editedOne, "miri-compass", "x1"), /Invalid companion memory entry id/);

const exportData = exportPersonaMemory(editable, "miri-compass", { exportedAt: "2026-12-16T12:00:00.000Z" });
assert.equal(exportData.format, COMPANION_MEMORY_EXPORT_FORMAT);
assert.equal(exportData.version, COMPANION_MEMORY_EXPORT_VERSION);
assert.equal(exportData.personaId, "miri-compass");
assert.equal(exportData.exportedAt, "2026-12-16T12:00:00.000Z");
assert.deepEqual(exportData.entries, [
  { role: "user", text: "First note", createdAt: 5 },
  { role: "companion", text: "Second reply", createdAt: 6 }
]);
assert.equal("id" in exportData.entries[0], false);
assert.deepEqual(validatePersonaMemoryExport(exportData), []);
assert.deepEqual(parsePersonaMemoryExport(JSON.stringify(exportData)), exportData);
assert.throws(() => exportPersonaMemory(editable, "../bad"), /Invalid companion persona id/);
assert.throws(() => exportPersonaMemory(editable, "miri-compass", { exportedAt: "not a date" }), /valid ISO timestamp/);
assert.throws(() => parsePersonaMemoryExport("{bad json"), /not valid JSON/);
assert.throws(() => parsePersonaMemoryExport("x".repeat(MAX_MEMORY_EXPORT_BYTES + 1)), /too large/);

const unknownExportField = structuredClone(exportData);
unknownExportField.extra = true;
assert.ok(validatePersonaMemoryExport(unknownExportField).some(error => error.includes("unknown field")));
const badVersionExport = structuredClone(exportData);
badVersionExport.version = 2;
assert.ok(validatePersonaMemoryExport(badVersionExport).some(error => error.includes("export.version")));
const badEntryExport = structuredClone(exportData);
badEntryExport.entries[0].role = "system";
badEntryExport.entries[0].text = "   ";
badEntryExport.entries[0].extra = true;
const badEntryErrors = validatePersonaMemoryExport(badEntryExport).join(" | ");
assert.match(badEntryErrors, /role/);
assert.match(badEntryErrors, /text/);
assert.match(badEntryErrors, /unknown field/);
const emptyExport = {
  format: COMPANION_MEMORY_EXPORT_FORMAT,
  version: COMPANION_MEMORY_EXPORT_VERSION,
  personaId: "odette-index",
  exportedAt: "2026-12-16T12:00:00.000Z",
  entries: []
};
assert.deepEqual(validatePersonaMemoryExport(emptyExport), []);

let importBase = createCompanionStore();
importBase = setSelectedCompanion(importBase, "miri-compass");
importBase = appendPersonaMemory(importBase, "miri-compass", { role: "user", text: "First note", createdAt: 5 });
importBase = appendPersonaMemory(importBase, "toby-highscore", { role: "note", text: "Toby secret note", createdAt: 7 });
const baseMiriId = getPersonaMemory(importBase, "miri-compass")[0].id;

const mergePreview = previewPersonaMemoryImport(importBase, "miri-compass", exportData, { mode: "merge" });
assert.equal(mergePreview.importedCount, 2);
assert.equal(mergePreview.newCount, 1);
assert.equal(mergePreview.duplicateCount, 1);
assert.equal(mergePreview.droppedCount, 0);
assert.equal(mergePreview.currentCount, 1);
assert.equal(mergePreview.totalAfter, 2);
assert.equal(getPersonaMemory(importBase, "miri-compass").length, 1, "preview must not mutate the store");
const replacePreview = previewPersonaMemoryImport(importBase, "miri-compass", exportData, { mode: "replace" });
assert.equal(replacePreview.newCount, 2);
assert.equal(replacePreview.duplicateCount, 0);
assert.equal(replacePreview.totalAfter, 2);
assert.throws(() => previewPersonaMemoryImport(importBase, "toby-highscore", exportData), /belongs to miri-compass/);
assert.throws(() => previewPersonaMemoryImport(importBase, "miri-compass", exportData, { mode: "overwrite" }), /merge or replace/);

const mergedImport = importPersonaMemory(importBase, "miri-compass", exportData, { mode: "merge" });
const mergedMiri = getPersonaMemory(mergedImport, "miri-compass");
assert.equal(mergedMiri.length, 2);
assert.equal(mergedMiri[0].id, baseMiriId, "merge preserves existing entry ids");
assert.equal(mergedMiri[1].text, "Second reply");
assert.equal(mergedMiri[1].id, "m3");
assert.equal(mergedImport.nextId, 4);
assert.equal(mergedImport.selectedPersonaId, "miri-compass");
assert.equal(getPersonaMemory(mergedImport, "toby-highscore").length, 1);
const mergedAgain = importPersonaMemory(mergedImport, "miri-compass", exportData, { mode: "merge" });
assert.equal(getPersonaMemory(mergedAgain, "miri-compass").length, 2, "re-importing is idempotent in merge mode");
assert.equal(mergedAgain.nextId, 4);

const replacedImport = importPersonaMemory(importBase, "miri-compass", exportData, { mode: "replace" });
const replacedMiri = getPersonaMemory(replacedImport, "miri-compass");
assert.equal(replacedMiri.length, 2);
assert.deepEqual(replacedMiri.map(entry => entry.text), ["First note", "Second reply"]);
assert.ok(replacedMiri.every(entry => /^m\d+$/.test(entry.id)));
assert.ok(replacedMiri.every(entry => entry.id !== baseMiriId), "replace assigns fresh ids");
assert.equal(replacedImport.nextId, 5);
assert.equal(getPersonaMemory(replacedImport, "toby-highscore").length, 1, "replace must not affect another persona");

let fullStore = createCompanionStore();
for (let index = 0; index < MAX_MEMORY_ENTRIES; index++) {
  fullStore = appendPersonaMemory(fullStore, "miri-compass", { role: "note", text: `local ${index}`, createdAt: index });
}
const importMany = {
  format: COMPANION_MEMORY_EXPORT_FORMAT,
  version: COMPANION_MEMORY_EXPORT_VERSION,
  personaId: "miri-compass",
  exportedAt: "2026-12-16T12:00:00.000Z",
  entries: Array.from({ length: 10 }, (_, index) => ({ role: "note", text: `imported ${index}`, createdAt: 100 + index }))
};
const cappedMergePreview = previewPersonaMemoryImport(fullStore, "miri-compass", importMany, { mode: "merge" });
assert.equal(cappedMergePreview.newCount, 10);
assert.equal(cappedMergePreview.totalAfter, MAX_MEMORY_ENTRIES);
assert.equal(cappedMergePreview.droppedCount, 10);
const cappedMerge = importPersonaMemory(fullStore, "miri-compass", importMany, { mode: "merge" });
const cappedMergeMemory = getPersonaMemory(cappedMerge, "miri-compass");
assert.equal(cappedMergeMemory.length, MAX_MEMORY_ENTRIES);
assert.equal(cappedMergeMemory[0].text, "local 10");
assert.equal(cappedMergeMemory.at(-1).text, "imported 9");
assert.equal(new Set(cappedMergeMemory.map(entry => entry.id)).size, MAX_MEMORY_ENTRIES);

const manyExport = {
  ...importMany,
  entries: Array.from({ length: 45 }, (_, index) => ({ role: "note", text: `bulk ${index}`, createdAt: 200 + index }))
};
const cappedReplacePreview = previewPersonaMemoryImport(fullStore, "miri-compass", manyExport, { mode: "replace" });
assert.equal(cappedReplacePreview.totalAfter, MAX_MEMORY_ENTRIES);
assert.equal(cappedReplacePreview.droppedCount, 5);
const cappedReplace = importPersonaMemory(fullStore, "miri-compass", manyExport, { mode: "replace" });
const cappedReplaceMemory = getPersonaMemory(cappedReplace, "miri-compass");
assert.equal(cappedReplaceMemory.length, MAX_MEMORY_ENTRIES);
assert.equal(cappedReplaceMemory[0].text, "bulk 5");
assert.equal(cappedReplaceMemory.at(-1).text, "bulk 44");

// Store migration and partial-corruption recovery behavior.
for (const invalidStore of [null, undefined, 0, "not json", [], {}, { version: 0 }, { version: COMPANION_STORE_VERSION + 1 }, { version: String(COMPANION_STORE_VERSION) }]) {
  assert.deepEqual(parseCompanionStore(invalidStore), createCompanionStore());
}
const futureStore = parseCompanionStore(JSON.stringify({
  version: COMPANION_STORE_VERSION + 1,
  selectedPersonaId: "miri-compass",
  nextId: 99,
  byPersona: { "miri-compass": [{ id: "m1", role: "user", text: "future format", createdAt: 1 }] }
}));
assert.deepEqual(futureStore, createCompanionStore(), "future store versions reset cleanly instead of loading unknown shapes");

const partialStore = parseCompanionStore(JSON.stringify({
  version: COMPANION_STORE_VERSION,
  selectedPersonaId: "odette-index",
  nextId: 2,
  ignoredTopLevel: "ignored",
  byPersona: {
    "miri-compass": [
      { id: "m7", role: "user", text: " keep me ", createdAt: 10, ignoredEntry: "x" },
      { id: "m9", role: "system", text: "drop role", createdAt: 11 },
      { id: "m10", role: "note", text: "   ", createdAt: 12 },
      { role: "companion", text: "x".repeat(1500), createdAt: -5 },
      null,
      { id: "m7", role: "user", text: "duplicate id", createdAt: 13 }
    ],
    "toby-highscore": [
      { id: "m3", role: "note", text: "toby", createdAt: 14 },
      { id: "bad-id", role: "note", text: "repaired id", createdAt: "nope" }
    ],
    "Bad_ID": [{ role: "note", text: "ignored" }],
    "odette-index": "not an array"
  }
}));
assert.equal(partialStore.selectedPersonaId, "odette-index");
assert.equal(partialStore.version, COMPANION_STORE_VERSION);
assert.equal("ignoredTopLevel" in partialStore, false);
assert.equal(partialStore.byPersona["Bad_ID"], undefined);
assert.equal(partialStore.byPersona["odette-index"], undefined);
assert.deepEqual(partialStore.byPersona["miri-compass"].map(entry => entry.id), ["m7", "m8", "m9"]);
assert.equal(partialStore.byPersona["miri-compass"][0].text, "keep me");
assert.equal(partialStore.byPersona["miri-compass"][0].role, "user");
assert.equal(partialStore.byPersona["miri-compass"][0].createdAt, 10);
assert.equal("ignoredEntry" in partialStore.byPersona["miri-compass"][0], false);
assert.equal(partialStore.byPersona["miri-compass"][1].text.length, 1000);
assert.equal(partialStore.byPersona["miri-compass"][1].role, "companion");
assert.equal(partialStore.byPersona["miri-compass"][1].createdAt, 0);
assert.equal(partialStore.byPersona["miri-compass"][2].text, "duplicate id");
assert.deepEqual(partialStore.byPersona["toby-highscore"].map(entry => entry.id), ["m3", "m10"]);
assert.equal(partialStore.byPersona["toby-highscore"][1].text, "repaired id");
assert.equal(partialStore.byPersona["toby-highscore"][1].createdAt, 0);
assert.equal(partialStore.nextId, 11);
assert.deepEqual(parseCompanionStore(serializeCompanionStore(partialStore)), partialStore);

const noValidStore = parseCompanionStore({
  version: COMPANION_STORE_VERSION,
  byPersona: { "miri-compass": [{ role: "bad", text: "x" }, 3] }
});
assert.deepEqual(noValidStore.byPersona, {});
assert.equal(noValidStore.nextId, 1);

const manyRawEntries = Array.from({ length: MAX_MEMORY_ENTRIES + 7 }, (_, index) => ({
  id: `m${index + 1}`,
  role: "note",
  text: `raw ${index}`,
  createdAt: index
}));
const cappedParsedStore = parseCompanionStore({
  version: COMPANION_STORE_VERSION,
  nextId: 1,
  byPersona: { "miri-compass": manyRawEntries }
});
assert.equal(cappedParsedStore.byPersona["miri-compass"].length, MAX_MEMORY_ENTRIES);
assert.equal(cappedParsedStore.byPersona["miri-compass"][0].text, "raw 7");
assert.equal(cappedParsedStore.byPersona["miri-compass"].at(-1).text, `raw ${MAX_MEMORY_ENTRIES + 6}`);
assert.equal(cappedParsedStore.nextId, MAX_MEMORY_ENTRIES + 8);

// Transcript windowing keeps long conversations bounded and readable.
const transcriptEntries = Array.from({ length: 25 }, (_, index) => ({
  id: `t${index}`,
  role: "note",
  text: `entry ${index}`
}));
const defaultWindow = getCompanionTranscriptWindow(transcriptEntries);
assert.equal(defaultWindow.totalCount, 25);
assert.equal(defaultWindow.visibleCount, DEFAULT_TRANSCRIPT_WINDOW);
assert.equal(defaultWindow.hiddenCount, 15);
assert.equal(defaultWindow.entries.length, DEFAULT_TRANSCRIPT_WINDOW);
assert.equal(defaultWindow.entries[0].text, "entry 15");
assert.equal(defaultWindow.entries.at(-1).text, "entry 24");
assert.equal(defaultWindow.hasEarlier, true);
assert.equal(defaultWindow.earlierCount, DEFAULT_TRANSCRIPT_PAGE_SIZE);
assert.notEqual(defaultWindow.entries, transcriptEntries);
assert.equal(transcriptEntries.length, 25);

const secondWindow = getCompanionTranscriptWindow(transcriptEntries, { visibleCount: 20 });
assert.equal(secondWindow.visibleCount, 20);
assert.equal(secondWindow.hiddenCount, 5);
assert.equal(secondWindow.entries[0].text, "entry 5");
assert.equal(secondWindow.hasEarlier, true);
assert.equal(secondWindow.earlierCount, 5);

const fullWindow = getCompanionTranscriptWindow(transcriptEntries, { visibleCount: 100 });
assert.equal(fullWindow.visibleCount, 25);
assert.equal(fullWindow.hiddenCount, 0);
assert.equal(fullWindow.hasEarlier, false);
assert.equal(fullWindow.earlierCount, 0);
assert.equal(fullWindow.entries.length, 25);

const customPageWindow = getCompanionTranscriptWindow(transcriptEntries, { visibleCount: 10, pageSize: 3 });
assert.equal(customPageWindow.earlierCount, 3);
assert.deepEqual(getCompanionTranscriptWindow(transcriptEntries, { visibleCount: -5, pageSize: 0 }), defaultWindow);
assert.deepEqual(getCompanionTranscriptWindow([]), {
  entries: [],
  totalCount: 0,
  visibleCount: 0,
  hiddenCount: 0,
  pageSize: DEFAULT_TRANSCRIPT_PAGE_SIZE,
  hasEarlier: false,
  earlierCount: 0
});
assert.equal(getCompanionTranscriptWindow(null).totalCount, 0);

// Optional persona orientation and time-of-day vocabulary validation.
const legacyPersona = structuredClone(miri);
delete legacyPersona.personality.orientation;
delete legacyPersona.personality.timeSmallTalk;
assert.deepEqual(validatePersona(legacyPersona), [], "personas without optional orientation/time fields stay valid");

const badOrientationToken = structuredClone(miri);
badOrientationToken.personality.orientation.storefront = "Outside {name} on the {side} side, watch for {oops}.";
assert.ok(validatePersona(badOrientationToken).some(error => error.includes("unknown template token {oops}")));

const badOrientationMissingToken = structuredClone(miri);
badOrientationMissingToken.personality.orientation.interior = "You are inside {name}.";
assert.ok(validatePersona(badOrientationMissingToken).some(error => error.includes("must include {world}")));

const malformedOrientationToken = structuredClone(miri);
malformedOrientationToken.personality.orientation.gateway = "Take the gateway marked {label.";
assert.ok(validatePersona(malformedOrientationToken).some(error => error.includes("malformed template token")));

const badOrientationField = structuredClone(miri);
badOrientationField.personality.orientation.extra = "Nope {name}";
assert.ok(validatePersona(badOrientationField).some(error => error.includes("unknown field")));

const badOrientationShape = structuredClone(miri);
badOrientationShape.personality.orientation = [];
assert.ok(validatePersona(badOrientationShape).some(error => error.includes("expected an object")));

const badTimeSmallTalkMissing = structuredClone(miri);
delete badTimeSmallTalkMissing.personality.timeSmallTalk.night;
assert.ok(validatePersona(badTimeSmallTalkMissing).some(error => error.includes("timeSmallTalk.night")));

const badTimeSmallTalkExtra = structuredClone(miri);
badTimeSmallTalkExtra.personality.timeSmallTalk.dawn = ["Nope"];
assert.ok(validatePersona(badTimeSmallTalkExtra).some(error => error.includes("unknown field")));

const badTimeSmallTalkEmpty = structuredClone(miri);
badTimeSmallTalkEmpty.personality.timeSmallTalk.morning = [];
assert.ok(validatePersona(badTimeSmallTalkEmpty).some(error => error.includes("expected 1-4 items")));

const badTimeSmallTalkTooMany = structuredClone(miri);
badTimeSmallTalkTooMany.personality.timeSmallTalk.morning = ["1", "2", "3", "4", "5"];
assert.ok(validatePersona(badTimeSmallTalkTooMany).some(error => error.includes("expected 1-4 items")));

const badTimeSmallTalkItem = structuredClone(miri);
badTimeSmallTalkItem.personality.timeSmallTalk.morning = [7];
assert.ok(validatePersona(badTimeSmallTalkItem).some(error => error.includes("expected a string")));

const badTimeSmallTalkLength = structuredClone(miri);
badTimeSmallTalkLength.personality.timeSmallTalk.morning = ["x".repeat(241)];
assert.ok(validatePersona(badTimeSmallTalkLength).some(error => error.includes("expected 1-240 characters")));

// Shared-clock helpers and context adapter.
assert.equal(normalizeClockHour(25), 1);
assert.equal(normalizeClockHour(-1), 23);
assert.equal(normalizeClockHour(12.5), 12.5);
assert.equal(normalizeClockHour("noon"), null);
assert.equal(normalizeClockHour(Number.NaN), null);
assert.equal(getClockPeriod(4.99), "night");
assert.equal(getClockPeriod(5), "morning");
assert.equal(getClockPeriod(11.99), "morning");
assert.equal(getClockPeriod(12), "afternoon");
assert.equal(getClockPeriod(16.99), "afternoon");
assert.equal(getClockPeriod(17), "evening");
assert.equal(getClockPeriod(20.99), "evening");
assert.equal(getClockPeriod(21), "night");
assert.equal(getLightPhase(0.9), "day");
assert.equal(getLightPhase(0.62), "dusk");
assert.equal(getLightPhase(0.2301), "dusk");
assert.equal(getLightPhase(0.2299), "night");
assert.equal(formatClockLabel(0), "12:00 AM");
assert.equal(formatClockLabel(0.5), "12:30 AM");
assert.equal(formatClockLabel(12), "12:00 PM");
assert.equal(formatClockLabel(13.75), "1:45 PM");
assert.equal(formatClockLabel(23.999), "12:00 AM");
assert.equal(formatClockLabel(-1), "11:00 PM");

const emptyContext = adaptCompanionContext({});
assert.equal(emptyContext.version, COMPANION_CONTEXT_VERSION);
assert.equal(emptyContext.worldName, "the neighborhood");
assert.equal(emptyContext.mode, "exterior");
assert.equal(emptyContext.place.kind, "street");
assert.equal(emptyContext.nearby, null);
assert.equal(emptyContext.nearbyPlace, "");
assert.equal(emptyContext.interior, null);
assert.deepEqual(emptyContext.landmarks, []);
assert.equal(emptyContext.gateway, null);
assert.equal(emptyContext.time.period, "afternoon");
assert.equal(emptyContext.time.light, "day");
assert.equal(emptyContext.time.label, "12:00 PM");
assert.equal(emptyContext.nearbyPlace, "");
assert.equal(adaptCompanionContext(null).version, COMPANION_CONTEXT_VERSION);

const phaseContext = adaptCompanionContext({
  world: { id: "test-world", name: "  Test   Block  " },
  phase: 0.3
});
assert.equal(phaseContext.worldId, "test-world");
assert.equal(phaseContext.worldName, "Test Block");
assert.equal(phaseContext.time.period, "evening");
assert.equal(phaseContext.time.hour, 19.2);
assert.equal(phaseContext.time.label, "7:12 PM");
assert.equal(phaseContext.time.light, "dusk");
assert.equal(phaseContext.time.daylight, 0.35);
assert.equal(phaseContext.clockHour, 19.2);
assert.equal(phaseContext.timePeriod, "evening");
assert.equal(phaseContext.lightPhase, "dusk");

const explicitClockContext = adaptCompanionContext({
  world: { name: "Clock Check" },
  phase: 0.8,
  clockHour: 22.5,
  daylight: 0.1
});
assert.equal(explicitClockContext.time.hour, 22.5);
assert.equal(explicitClockContext.time.period, "night");
assert.equal(explicitClockContext.time.label, "10:30 PM");
assert.equal(explicitClockContext.time.light, "night");
const hourOnlyContext = adaptCompanionContext({ world: { name: "Hour Only" }, clockHour: 7 });
assert.equal(hourOnlyContext.time.period, "morning");
assert.equal(hourOnlyContext.time.phase, Number((((7 - 12) / 24 + 1) % 1).toFixed(4)));
assert.equal(hourOnlyContext.time.label, "7:00 AM");
assert.ok(Math.abs(clockHourFromPhase(hourOnlyContext.time.phase) - 7) < 0.01);

const dirtySnapshot = {
  world: { id: "Bad ID", name: "x".repeat(200) },
  buildings: [
    null,
    { id: "ok-building", name: "  Good   Place ", type: "", side: "left", position: [2, 3] },
    { id: "no-name", name: "   ", position: [0, 0] },
    { id: "bad-position", name: "No Point", position: ["a", 2] }
  ],
  homes: [null, { id: "bad-home", name: "No Door" }, { id: "ok-home", name: "Door", buildingId: "ok-building", entryPlaneX: 2, doorCenterZ: 3 }],
  portals: [null, { id: "p", label: "  ", position: [0, 0] }, { id: "ok-portal", label: " Gate ", position: [2, 3] }],
  position: { x: 2, z: 3 },
  mode: "interior",
  activeHome: null,
  phase: "not-a-phase",
  clockHour: 9
};
const dirtySnapshotCopy = structuredClone(dirtySnapshot);
const dirtyContext = adaptCompanionContext(dirtySnapshot);
assert.deepEqual(dirtySnapshot, dirtySnapshotCopy, "context adapter must not mutate its snapshot");
assert.equal(dirtyContext.worldId, "");
assert.equal(dirtyContext.worldName.length, 80);
assert.equal(dirtyContext.buildings, undefined);
assert.equal(dirtyContext.landmarks.length, 1);
assert.equal(dirtyContext.landmarks[0].name, "Good Place");
assert.equal(dirtyContext.landmarks[0].type, "building");
assert.equal(dirtyContext.mode, "exterior");
assert.equal(dirtyContext.nearby.kind, "storefront");
assert.equal(dirtyContext.nearby.name, "Door");
assert.equal(dirtyContext.gateway.label, "Gate");
assert.equal(dirtyContext.gateway.distance, 0);
assert.equal(dirtyContext.time.period, "morning");
assert.equal(dirtyContext.time.label, "9:00 AM");

const worldRoot = new URL("../public/worlds/", import.meta.url);
const readWorld = relativePath => JSON.parse(fs.readFileSync(new URL(relativePath, worldRoot), "utf8"));
const worldRegistry = JSON.parse(fs.readFileSync(new URL("registry.json", worldRoot), "utf8"));
assert.equal(worldRegistry.version, 1);
assert.equal(worldRegistry.aliases.mulyon, "era/1980s/nyc/brooklyn/atlantic-ave.json");
assert.equal(worldRegistry.aliases["greenpoint-1984"], "era/1980s/nyc/brooklyn/greenpoint.json");
const eraManifest = readWorld(worldRegistry.manifests[0].path);
const eraBase = new URL(worldRegistry.manifests[0].path.replace(/[^/]+$/, ""), worldRoot);
const readEra = relativePath => JSON.parse(fs.readFileSync(new URL(relativePath, eraBase), "utf8"));
assert.equal(eraManifest.version, 1);
assert.equal(eraManifest.realmType, "era");
assert.equal(eraManifest.realmId, "era:1980s");
assert.deepEqual(eraManifest.bundles, { venues: "nyc/brooklyn/venues", entities: "nyc/brooklyn/entities" });
assert.ok(fs.existsSync(new URL(`${eraManifest.bundles.venues}/.gitkeep`, eraBase)));
assert.ok(fs.existsSync(new URL(`${eraManifest.bundles.entities}/.gitkeep`, eraBase)));
const eraWorldIds = eraManifest.worlds.map(entry => entry.worldId);
assert.ok(eraWorldIds.includes("era:1980s:nyc:brooklyn:atlantic-ave"));
assert.ok(eraWorldIds.includes("era:1980s:nyc:brooklyn:greenpoint"));
for (const entry of eraManifest.worlds) {
  assert.equal(entry.realmType, "era");
  assert.equal(entry.parentId, "era:1980s:nyc:brooklyn");
  assert.ok(Array.isArray(entry.venues));
  assert.equal(readEra(entry.path).id.length > 0, true);
}
const worldFiles = {
  mulyon: readWorld(worldRegistry.aliases.mulyon),
  greenpoint: readWorld(worldRegistry.aliases["greenpoint-1984"])
};
for (const data of Object.values(worldFiles)) {
  for (const portal of data.portals) readWorld(portal.targetWorld);
}
const mulyon = worldFiles.mulyon;
const greenpoint = worldFiles.greenpoint;
const marinaHome = mulyon.homes.find(home => home.id === "marina-diner-interior");
const mercerHome = mulyon.homes.find(home => home.id === "brownstone-west-home");

function snapshotForWorld(data, overrides = {}) {
  return {
    world: { id: data.id, name: data.name },
    buildings: data.buildings,
    homes: data.homes,
    portals: data.portals,
    position: { x: data.spawn.position[0], z: data.spawn.position[2] },
    ...overrides
  };
}

const marinaDoorContext = adaptCompanionContext(snapshotForWorld(mulyon, {
  position: { x: 6.5, z: 1.9 },
  clockHour: 14,
  phase: 0.1
}));
assert.equal(marinaDoorContext.mode, "exterior");
assert.equal(marinaDoorContext.nearby.kind, "storefront");
assert.equal(marinaDoorContext.nearby.name, "Marina Diner");
assert.equal(marinaDoorContext.nearby.buildingType, "diner");
assert.equal(marinaDoorContext.nearby.side, "right");
assert.equal(marinaDoorContext.nearby.distance, 0);
assert.equal(marinaDoorContext.nearbyPlace, "Marina Diner");
assert.equal(marinaDoorContext.interior, null);
assert.equal(marinaDoorContext.landmark.name, "Marina Diner");
assert.equal(marinaDoorContext.gateway.label, "Greenpoint Avenue");
assert.ok(marinaDoorContext.gateway.distance > 40);
assert.equal(marinaDoorContext.landmarks[0].name, "Marina Diner");
for (let index = 1; index < marinaDoorContext.landmarks.length; index++) {
  assert.ok(marinaDoorContext.landmarks[index].distance >= marinaDoorContext.landmarks[index - 1].distance);
}

const marinaInteriorContext = adaptCompanionContext(snapshotForWorld(mulyon, {
  mode: "interior",
  activeHome: marinaHome,
  position: { x: 0, z: 3.75 },
  clockHour: 14
}));
assert.equal(marinaInteriorContext.mode, "interior");
assert.equal(marinaInteriorContext.place.kind, "interior");
assert.equal(marinaInteriorContext.place.name, "Marina Diner");
assert.equal(marinaInteriorContext.place.buildingType, "diner");
assert.equal(marinaInteriorContext.place.side, "right");
assert.equal(marinaInteriorContext.interior.id, "marina-diner-interior");
assert.equal(marinaInteriorContext.interior.buildingId, "marina-diner");
assert.equal(marinaInteriorContext.nearby.kind, "interior");
assert.equal(marinaInteriorContext.nearbyPlace, "Marina Diner");
assert.equal(marinaInteriorContext.landmark.name, "Marina Diner");
assert.equal(marinaInteriorContext.gateway, null);

const brownstoneContext = adaptCompanionContext(snapshotForWorld(mulyon, {
  position: { x: -6.5, z: -34.1 }
}));
assert.equal(brownstoneContext.nearby.kind, "brownstone");
assert.equal(brownstoneContext.nearby.name, "The Mercer Family Brownstone");
assert.equal(brownstoneContext.nearby.buildingType, "brownstone");
assert.equal(brownstoneContext.nearby.side, "left");

const mulyonPortal = mulyon.portals[0];
const gatewayContext = adaptCompanionContext(snapshotForWorld(mulyon, {
  position: { x: mulyonPortal.position[0], z: mulyonPortal.position[1] + 1 }
}));
assert.equal(gatewayContext.nearby.kind, "gateway");
assert.equal(gatewayContext.nearby.name, "Greenpoint Avenue");
assert.equal(gatewayContext.nearby.distance, 1);
assert.equal(gatewayContext.gateway.label, "Greenpoint Avenue");
assert.equal(gatewayContext.gateway.targetWorld, "era/1980s/nyc/brooklyn/greenpoint.json");

const farContext = adaptCompanionContext(snapshotForWorld(mulyon, {
  position: { x: 11, z: 15 },
  clockHour: 23
}));
assert.equal(farContext.nearby, null);
assert.equal(farContext.landmark.name, "Marina Diner");
assert.equal(farContext.time.period, "night");
assert.equal(farContext.time.light, "night");
assert.equal(farContext.gateway.label, "Greenpoint Avenue");

const greenpointPortal = greenpoint.portals[0];
const greenpointPortalContext = adaptCompanionContext(snapshotForWorld(greenpoint, {
  position: { x: greenpointPortal.position[0], z: greenpointPortal.position[1] - 1 },
  clockHour: 9
}));
assert.equal(greenpointPortalContext.worldName, greenpoint.name);
assert.equal(greenpointPortalContext.nearby.kind, "gateway");
assert.equal(greenpointPortalContext.nearby.name, "Atlantic Avenue · Return");
assert.equal(greenpointPortalContext.time.period, "morning");
assert.notEqual(greenpointPortalContext.landmark.type, "brownstone");

// Persona-aware orientation hints for every walk-in storefront, interior, and exit.
assert.equal(renderCompanionTemplate("Hi {name} on the {side} side {missing}", { name: "Rosa", side: "left" }), "Hi Rosa on the left side {missing}");
assert.equal(renderCompanionTemplate(null, { name: "Rosa" }), "");

const orientationHintsByPersona = new Map();
for (const persona of catalog.personas) {
  const storefrontHint = getCompanionOrientationHint(persona, marinaDoorContext);
  assert.match(storefrontHint, /Marina Diner/);
  assert.match(storefrontHint, /right/);
  assert.match(storefrontHint, /WALK IN/);
  assert.doesNotMatch(storefrontHint, /\{[a-z]+\}/);

  const brownstoneHint = getCompanionOrientationHint(persona, brownstoneContext);
  assert.match(brownstoneHint, /The Mercer Family Brownstone/);
  assert.match(brownstoneHint, /left/);
  assert.match(brownstoneHint, /doorway/);

  const gatewayHint = getCompanionOrientationHint(persona, gatewayContext);
  assert.match(gatewayHint, /Greenpoint Avenue/);
  assert.match(gatewayHint, /gateway/);
  assert.match(gatewayHint, /1 m from here/);

  const interiorHint = getCompanionOrientationHint(persona, marinaInteriorContext);
  assert.match(interiorHint, /Marina Diner/);
  assert.match(interiorHint, /Brooklyn, October 1984/);
  assert.match(interiorHint, /front door/);
  assert.doesNotMatch(interiorHint, /\{[a-z]+\}/);

  const exitHint = getCompanionOrientationHint(persona, marinaInteriorContext, { intent: "exit" });
  assert.match(exitHint, /Marina Diner/);
  assert.match(exitHint, /Brooklyn, October 1984/);
  assert.match(exitHint, /front door/);
  assert.notEqual(exitHint, interiorHint, "return-exit hint differs from interior overview");

  const gatewayExitHint = getCompanionOrientationHint(persona, gatewayContext, { intent: "exit" });
  assert.match(gatewayExitHint, /Greenpoint Avenue/);
  assert.match(gatewayExitHint, /1 m from here/);

  const noContextHint = getCompanionOrientationHint(persona, {});
  assert.equal(noContextHint, persona.personality.navigationHint);

  const legacyHint = getCompanionOrientationHint(persona, { nearbyPlace: "Marina Diner" });
  assert.equal(legacyHint, `${persona.personality.navigationHint} Look near Marina Diner.`);

  orientationHintsByPersona.set(persona.id, interiorHint);
}
assert.equal(new Set(orientationHintsByPersona.values()).size, catalog.personas.length, "each persona has distinct orientation phrasing");

let checkedWalkInHomes = 0;
let checkedBrownstones = 0;
for (const data of Object.values(worldFiles)) {
  for (const home of data.homes) {
    const building = data.buildings.find(candidate => candidate.id === home.buildingId);
    assert.ok(building, `home ${home.id} references a building`);
    const interiorSnapshot = snapshotForWorld(data, {
      mode: "interior",
      activeHome: home,
      position: { x: home.entryPlaneX, z: home.doorCenterZ },
      clockHour: 12
    });
    const doorSnapshot = snapshotForWorld(data, {
      position: { x: home.entryPlaneX, z: home.doorCenterZ },
      clockHour: 12
    });
    const interior = adaptCompanionContext(interiorSnapshot);
    const door = adaptCompanionContext(doorSnapshot);
    assert.equal(interior.mode, "interior");
    assert.equal(interior.place.name, home.name);
    for (const persona of catalog.personas) {
      const insideHint = getCompanionOrientationHint(persona, interior);
      assert.ok(insideHint.includes(home.name), `${persona.id} interior hint names ${home.name}`);
      assert.ok(insideHint.includes(data.name), `${persona.id} interior hint names ${data.name}`);
      assert.doesNotMatch(insideHint, /\{[a-z]+\}/);
      const exitHint = getCompanionOrientationHint(persona, interior, { intent: "exit" });
      assert.ok(exitHint.includes(home.name), `${persona.id} exit hint names ${home.name}`);
      assert.ok(exitHint.includes(data.name), `${persona.id} exit hint names ${data.name}`);
      assert.match(exitHint, /front door/);
      if (building.type === "brownstone") {
        assert.equal(door.nearby.kind, "brownstone");
        const hint = getCompanionOrientationHint(persona, door);
        assert.ok(hint.includes(home.name));
        assert.match(hint, /doorway/);
      } else {
        assert.equal(door.nearby.kind, "storefront");
        assert.equal(door.nearby.name, home.name);
        const hint = getCompanionOrientationHint(persona, door);
        assert.ok(hint.includes(home.name), `${persona.id} storefront hint names ${home.name}`);
        assert.match(hint, /WALK IN/);
        assert.ok(hint.includes(door.nearby.side), `${persona.id} storefront hint names the side`);
      }
    }
    if (building.type === "brownstone") checkedBrownstones += 1;
    else checkedWalkInHomes += 1;
  }
}
assert.equal(checkedWalkInHomes, 7, "all seven Mulyon walk-in storefronts are covered");
assert.equal(checkedBrownstones, 3, "all three brownstone interiors are covered");

// Offline adapter uses adapted world context for time, landmarks, interiors, and exits.
const miriEvening = await askCompanion(adapter, {
  persona: miri,
  message: "What time is it?",
  context: explicitClockContext
});
assert.match(miriEvening.text, /10:30 PM/);
assert.match(miriEvening.text, /night/);
assert.match(miriEvening.text, /Clock Check/);
assert.ok(miri.personality.timeSmallTalk.night.some(line => miriEvening.text.startsWith(line)));
assert.equal(miriEvening.suggestions.length, 2);
const miriEveningRepeat = await askCompanion(adapter, { persona: miri, message: "What time is it?", context: explicitClockContext });
assert.equal(miriEveningRepeat.text, miriEvening.text, "time answer stays deterministic for the same context");

const odetteMorningContext = adaptCompanionContext({ world: { name: "Morning Block" }, phase: 0.8 });
const odetteMorning = await askCompanion(adapter, { persona: getPersona(catalog, "odette-index"), message: "What hour is it?", context: odetteMorningContext });
assert.match(odetteMorning.text, /7:12 AM/);
assert.match(odetteMorning.text, /morning in Morning Block/);
const odette = getPersona(catalog, "odette-index");
assert.ok(odette.personality.timeSmallTalk.morning.some(line => odetteMorning.text.startsWith(line)));

const noContextTime = await askCompanion(adapter, { persona: miri, message: "What time is it?", context: {} });
assert.ok(miri.personality.smallTalk.includes(noContextTime.text), "time question without clock context falls back to persona small talk");

const legacyPersonaTime = await askCompanion(adapter, { persona: legacyPersona, message: "What time is it?", context: {} });
assert.ok(legacyPersona.personality.smallTalk.includes(legacyPersonaTime.text), "legacy personas without timeSmallTalk still answer");

const dinerQuestion = await askCompanion(adapter, { persona: miri, message: "Where is the diner?", context: farContext });
assert.match(dinerQuestion.text, /Marina Diner/);
assert.match(dinerQuestion.text, /right side/);
assert.match(dinerQuestion.text, /m from here/);
assert.match(dinerQuestion.text, /WALK IN/);
assert.equal(dinerQuestion.suggestions.length, 2);

const barberQuestion = await askCompanion(adapter, { persona: miri, message: "Where is the barber shop?", context: farContext });
assert.match(barberQuestion.text, /Empire Barber Shop/);
assert.match(barberQuestion.text, /left side/);

const recordQuestion = await askCompanion(adapter, { persona: miri, message: "Where is the record store?", context: farContext });
assert.match(recordQuestion.text, /Needle & Groove Records/);
assert.match(recordQuestion.text, /right side/);

const nearbyQuestion = await askCompanion(adapter, { persona: miri, message: "What's around here?", context: farContext });
assert.match(nearbyQuestion.text, /Nearest landmark: Marina Diner/);
assert.match(nearbyQuestion.text, /right side/);

const nearbyAtDoor = await askCompanion(adapter, { persona: miri, message: "What is nearby?", context: marinaDoorContext });
assert.match(nearbyAtDoor.text, /right outside Marina Diner/);
assert.match(nearbyAtDoor.text, /WALK IN/);

const whereInterior = await askCompanion(adapter, { persona: miri, message: "Where am I?", context: marinaInteriorContext });
assert.equal(whereInterior.text, getCompanionOrientationHint(miri, marinaInteriorContext));
assert.match(whereInterior.text, /inside Marina Diner/);

const leaveInterior = await askCompanion(adapter, { persona: miri, message: "How do I leave?", context: marinaInteriorContext });
assert.equal(leaveInterior.text, getCompanionOrientationHint(miri, marinaInteriorContext, { intent: "exit" }));
assert.match(leaveInterior.text, /To leave Marina Diner/);
assert.match(leaveInterior.text, /Brooklyn, October 1984/);

const exitInterior = await askCompanion(adapter, { persona: getPersona(catalog, "toby-highscore"), message: "Where is the exit?", context: marinaInteriorContext });
assert.match(exitInterior.text, /Ready to head out of Marina Diner/);

const leaveStreet = await askCompanion(adapter, { persona: miri, message: "How do I get out of here?", context: gatewayContext });
assert.match(leaveStreet.text, /Greenpoint Avenue/);
assert.match(leaveStreet.text, /gateway/);

const noContextLocation = await askCompanion(adapter, { persona: miri, message: "Where is the diner?" });
assert.equal(noContextLocation.text, miri.personality.navigationHint);

const legacyStorefrontPersona = structuredClone(legacyPersona);
const legacyOrientation = await askCompanion(adapter, { persona: legacyStorefrontPersona, message: "Where am I?", context: marinaInteriorContext });
assert.match(legacyOrientation.text, /inside Marina Diner/);
assert.match(legacyOrientation.text, /front door/);

for (const reply of [miriEvening, odetteMorning, dinerQuestion, nearbyQuestion, whereInterior, leaveInterior, leaveStreet]) {
  assert.equal(reply.suggestions.length, 2);
}

// Companion accessibility preferences and caption reveal helpers.
assert.equal(COMPANION_ACCESSIBILITY_VERSION, 1);
assert.equal(COMPANION_ACCESSIBILITY_STORAGE_KEY, "mulyon.companion.accessibility.v1");
assert.deepEqual([...COMPANION_TEXT_SIZES], ["compact", "standard", "large"]);
assert.deepEqual([...COMPANION_CAPTION_SPEEDS], ["instant", "fast", "normal", "slow"]);
assert.equal(Object.isFrozen(DEFAULT_COMPANION_ACCESSIBILITY), true);
assert.deepEqual(parseCompanionAccessibility(null), DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(parseCompanionAccessibility(undefined), DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(parseCompanionAccessibility(""), DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(parseCompanionAccessibility("{not json"), DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(parseCompanionAccessibility("[]"), DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(parseCompanionAccessibility({ version: 2, textSize: "large" }), DEFAULT_COMPANION_ACCESSIBILITY, "future versions reset to defaults");
assert.deepEqual(parseCompanionAccessibility({ textSize: "large" }), DEFAULT_COMPANION_ACCESSIBILITY, "missing version resets to defaults");
assert.deepEqual(parseCompanionAccessibility({ version: 1, reducedMotion: "yes", textSize: "huge", captionSpeed: "zoom" }), DEFAULT_COMPANION_ACCESSIBILITY, "invalid field types and values fall back to defaults");
const parsedAccessibility = parseCompanionAccessibility(JSON.stringify({
  version: 1,
  reducedMotion: true,
  textSize: "large",
  captionSpeed: "slow",
  extra: "ignored"
}));
assert.deepEqual(parsedAccessibility, { version: 1, reducedMotion: true, textSize: "large", captionSpeed: "slow" });
assert.notEqual(parsedAccessibility, DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(JSON.parse(serializeCompanionAccessibility(parsedAccessibility)), parsedAccessibility);
assert.deepEqual(JSON.parse(serializeCompanionAccessibility({ version: 99, textSize: "large" })), DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(normalizeCompanionAccessibility(null), DEFAULT_COMPANION_ACCESSIBILITY);
assert.deepEqual(normalizeCompanionAccessibility({ reducedMotion: true, textSize: "compact", captionSpeed: "fast" }), {
  version: 1, reducedMotion: true, textSize: "compact", captionSpeed: "fast"
});

const updatedAccessibility = updateCompanionAccessibility(parsedAccessibility, { textSize: "compact", captionSpeed: "bogus", extra: true });
assert.deepEqual(updatedAccessibility, { version: 1, reducedMotion: true, textSize: "compact", captionSpeed: "slow" });
assert.deepEqual(updateCompanionAccessibility(parsedAccessibility, null), parsedAccessibility);
assert.deepEqual(updateCompanionAccessibility(parsedAccessibility, { reducedMotion: "no" }), parsedAccessibility);
assert.deepEqual(parsedAccessibility, { version: 1, reducedMotion: true, textSize: "large", captionSpeed: "slow" }, "updates do not mutate the previous preferences");

assert.equal(getCompanionCaptionRate("instant"), Number.POSITIVE_INFINITY);
assert.equal(getCompanionCaptionRate("fast"), COMPANION_CAPTION_RATES.fast);
assert.equal(getCompanionCaptionRate("unknown"), Number.POSITIVE_INFINITY);
assert.equal(getCompanionCaptionDurationMs("hello", "instant"), 0);
assert.equal(getCompanionCaptionDurationMs("", "slow"), 0);
assert.equal(getCompanionCaptionDurationMs("a".repeat(40), "slow"), 1000);
assert.equal(getCompanionCaptionDurationMs("a".repeat(80), "normal"), 1000);
assert.equal(getCompanionCaptionDurationMs("a".repeat(140), "fast"), 1000);

const sampleText = "The clock is a shared neighborhood instrument.";
const instantReveal = getCompanionCaptionReveal(sampleText, 0, "instant");
assert.deepEqual(instantReveal, { text: sampleText, complete: true, visible: sampleText.length, total: sampleText.length });
const startSlowReveal = getCompanionCaptionReveal(sampleText, 0, "slow");
assert.deepEqual(startSlowReveal, { text: "", complete: false, visible: 0, total: sampleText.length });
const quarterSlowReveal = getCompanionCaptionReveal(sampleText, 250, "slow");
assert.equal(quarterSlowReveal.visible, 10);
assert.equal(quarterSlowReveal.text, sampleText.slice(0, 10));
assert.equal(quarterSlowReveal.complete, false);
const partialFastReveal = getCompanionCaptionReveal(sampleText, 200, "fast");
assert.equal(partialFastReveal.visible, 28);
assert.equal(partialFastReveal.complete, false);
const endSlowReveal = getCompanionCaptionReveal(sampleText, 5000, "slow");
assert.equal(endSlowReveal.complete, true);
assert.equal(endSlowReveal.text, sampleText);
assert.equal(getCompanionCaptionReveal(sampleText, -100, "slow").visible, 0, "negative elapsed time reveals nothing");
assert.equal(getCompanionCaptionReveal(sampleText, Number.NaN, "slow").visible, 0);
assert.deepEqual(getCompanionCaptionReveal("", 500, "slow"), { text: "", complete: true, visible: 0, total: 0 });
assert.deepEqual(getCompanionCaptionReveal(null, 500, "slow"), { text: "", complete: true, visible: 0, total: 0 });
assert.equal(getCompanionCaptionReveal(sampleText, 100, "mystery").complete, true, "unknown speed falls back to instant");
assert.equal(describeCompanionAccessibility(parsedAccessibility), "Reduced motion on, text size Large, caption speed Slow.");
assert.equal(describeCompanionAccessibility({}), "Reduced motion off, text size Standard, caption speed Instant.");

// Companion proposals and the local practice ledger.
const PROPOSAL_NOW = 1_700_000_000_000;
assert.equal(COMPANION_PROPOSAL_VERSION, 1);
assert.equal(COMPANION_LEDGER_STORAGE_KEY, "mulyon.companion.ledger.v1");
assert.deepEqual([...COMPANION_PROPOSAL_TOOLS], ["proposal:inventory", "proposal:purchase", "proposal:schedule"]);
assert.equal(DEFAULT_LEDGER_TOKENS, 20);
assert.ok(DEFAULT_PROPOSAL_TTL_MS > 0);
assert.equal(isCompanionProposalPermitted(miri, "inventory"), true);
assert.equal(isCompanionProposalPermitted(miri, "purchase"), true);
assert.equal(isCompanionProposalPermitted(miri, "schedule"), true);
assert.equal(isCompanionProposalPermitted(miri, "teleport"), false);
assert.equal(isCompanionProposalPermitted({ ...miri, permissions: { defaultTools: ["proposal:purchase"], confirmationRequired: [] } }, "purchase"), false);
assert.equal(isCompanionProposalPermitted({ ...miri, permissions: { defaultTools: [], confirmationRequired: [] } }, "purchase"), false);
assert.equal(isCompanionProposalPermitted({ id: "x" }, "purchase"), false);

const freshLedger = createCompanionLedger();
assert.deepEqual(freshLedger, { version: 1, inventory: [], balances: { tokens: 20 }, schedule: [] });
assert.deepEqual(validateCompanionLedger(freshLedger), []);
assert.deepEqual(parseCompanionLedger(null), freshLedger);
assert.deepEqual(parseCompanionLedger(undefined), freshLedger);
assert.deepEqual(parseCompanionLedger(""), freshLedger);
assert.deepEqual(parseCompanionLedger("{bad json"), freshLedger);
assert.deepEqual(parseCompanionLedger({ version: 2, inventory: [], balances: { tokens: 999 }, schedule: [] }), freshLedger);
assert.deepEqual(parseCompanionLedger({ version: 1, inventory: "nope", balances: { tokens: -1 }, schedule: [] }), freshLedger);
assert.deepEqual(parseCompanionLedger({
  version: 1,
  inventory: [],
  balances: { tokens: 5 },
  schedule: [
    { slotId: "alpha", title: "Alpha", hour: 12, durationMinutes: 60 },
    { slotId: "bravo", title: "Bravo", hour: 12, durationMinutes: 30 }
  ]
}), freshLedger, "overlapping stored schedules reset safely");
const parsedLedger = parseCompanionLedger(JSON.stringify({
  version: 1,
  inventory: [{ itemId: "arcade-cup", itemName: "Arcade Cup", quantity: 2 }],
  balances: { tokens: 5 },
  schedule: [{ slotId: "lunch", title: "Lunch", hour: 12, durationMinutes: 30 }]
}));
assert.deepEqual(JSON.parse(serializeCompanionLedger(parsedLedger)), parsedLedger);
assert.throws(() => serializeCompanionLedger({ ...parsedLedger, balances: { tokens: -1 } }), /Invalid companion ledger/);
assert.equal(formatCompanionLedgerSummary(freshLedger), "Local practice ledger: 20 tokens · inventory: empty · schedule: none.");
assert.equal(formatCompanionLedgerSummary(parsedLedger), "Local practice ledger: 5 tokens · inventory: Arcade Cup ×2 · schedule: Lunch @ 12:00 (30m).");
assert.equal(formatCompanionLedgerSummary({ version: 1 }), "Local practice ledger unavailable.");
assert.ok(validateCompanionLedger({
  version: 1,
  inventory: [],
  balances: { tokens: 5 },
  schedule: [
    { slotId: "alpha", title: "Alpha", hour: 12, durationMinutes: 60 },
    { slotId: "bravo", title: "Bravo", hour: 12, durationMinutes: 30 }
  ]
}).some(error => error.includes("overlaps")));

assert.deepEqual(validateCompanionProposalRequest({ kind: "inventory", action: "add", itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 2 }), []);
assert.ok(validateCompanionProposalRequest({ kind: "inventory", action: "steal", itemId: "x", itemName: "", quantity: 0 }).length >= 3);
assert.ok(validateCompanionProposalRequest({ kind: "purchase", itemId: "cup", itemName: "Cup", quantity: 2, unitPrice: 3, currency: "dollars" }).some(error => error.includes("currency")));
assert.ok(validateCompanionProposalRequest({ kind: "purchase", itemId: "cup", itemName: "Cup", quantity: 2, unitPrice: 3, currency: "tokens", extra: 1 }).some(error => error.includes("unknown field")));
assert.ok(validateCompanionProposalRequest({ kind: "schedule", slotId: "lunch", title: "Lunch", hour: 24, durationMinutes: 20 }).length >= 2);
assert.deepEqual(normalizeCompanionProposalRequest({ kind: "inventory", action: "add", itemId: "cup", itemName: "  Arcade   Cup ", quantity: 2 }), { kind: "inventory", action: "add", itemId: "cup", itemName: "Arcade Cup", quantity: 2 });
assert.throws(() => normalizeCompanionProposalRequest({ kind: "nope" }), /Invalid proposal request/);
assert.equal(formatCompanionProposalSummary({ kind: "purchase", itemId: "cup", itemName: "Arcade Cup", quantity: 3, unitPrice: 4, currency: "tokens" }), "Buy 3× Arcade Cup for 12 tokens (4 tokens each).");

const purchaseRequest = { kind: "purchase", itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 2, unitPrice: 4, currency: "tokens" };
const purchaseProposal = createCompanionProposalForPersona(miri, purchaseRequest, { now: PROPOSAL_NOW, proposalId: "proposal-1" });
assert.deepEqual(validateCompanionProposal(purchaseProposal), []);
assert.equal(purchaseProposal.tool, "proposal:purchase");
assert.equal(purchaseProposal.totalCost, 8);
assert.equal(purchaseProposal.status, "pending");
assert.equal(purchaseProposal.expiresAt, PROPOSAL_NOW + DEFAULT_PROPOSAL_TTL_MS);
assert.equal(getCompanionProposalStatus(purchaseProposal, PROPOSAL_NOW), "pending");
assert.equal(getCompanionProposalStatus(purchaseProposal, PROPOSAL_NOW + DEFAULT_PROPOSAL_TTL_MS), "expired");
assert.equal(getCompanionProposalStatus({ status: "pending", expiresAt: "oops" }, PROPOSAL_NOW), "invalid");
assert.ok(validateCompanionProposal({ ...purchaseProposal, extra: true }).some(error => error.includes("unknown field")));
assert.ok(validateCompanionProposal({ ...purchaseProposal, tool: "proposal:inventory" }).some(error => error.includes("proposal.tool")));
assert.ok(validateCompanionProposal({ ...purchaseProposal, totalCost: 1 }).some(error => error.includes("totalCost")));
assert.ok(validateCompanionProposal({ ...purchaseProposal, status: "confirmed" }).some(error => error.includes("resolvedAt")));
assert.throws(() => createCompanionProposalForPersona({ ...miri, permissions: { defaultTools: [], confirmationRequired: [] } }, purchaseRequest), /not permitted/);
assert.throws(() => createCompanionProposalForPersona(miri, { ...purchaseRequest, quantity: 0 }), /Invalid proposal request/);
assert.throws(() => createCompanionProposal(purchaseRequest, { personaId: "miri-compass", now: PROPOSAL_NOW, proposalId: "Bad_ID" }), /Proposal id/);

const freshPreview = getCompanionProposalPreview(purchaseProposal, { now: PROPOSAL_NOW, ledger: freshLedger });
assert.equal(freshPreview.id, "proposal-1");
assert.equal(freshPreview.title, "Purchase proposal");
assert.equal(freshPreview.summary, "Buy 2× Arcade Token Cup for 8 tokens (4 tokens each).");
assert.equal(freshPreview.pending, true);
assert.equal(freshPreview.canConfirm, true);
assert.equal(freshPreview.canCancel, true);
assert.equal(freshPreview.validationCode, "approved");
assert.match(freshPreview.consequences, /Spend 8 tokens \(20 → 12\)/);
const poorLedger = createCompanionLedger({ tokens: 3 });
const poorPreview = getCompanionProposalPreview(purchaseProposal, { now: PROPOSAL_NOW, ledger: poorLedger });
assert.equal(poorPreview.canConfirm, false);
assert.equal(poorPreview.validationCode, "insufficient-tokens");
assert.match(poorPreview.consequences, /Cannot apply: Insufficient tokens/);
assert.equal(getCompanionProposalPreview(purchaseProposal, { now: PROPOSAL_NOW + DEFAULT_PROPOSAL_TTL_MS, ledger: freshLedger }).status, "expired");
assert.equal(getCompanionProposalPreview(purchaseProposal, { now: PROPOSAL_NOW + DEFAULT_PROPOSAL_TTL_MS, ledger: freshLedger }).canConfirm, false);
assert.equal(getCompanionProposalPreview({ ...purchaseProposal, totalCost: 1 }, { now: PROPOSAL_NOW, ledger: freshLedger }).status, "invalid");
assert.match(getCompanionProposalPreview(purchaseProposal, { now: PROPOSAL_NOW }).consequences, /Confirm to apply after validation/);

const ledgerBefore = structuredClone(freshLedger);
const proposalBefore = structuredClone(purchaseProposal);
const noConfirmation = confirmCompanionProposal(purchaseProposal, freshLedger, { now: PROPOSAL_NOW + 1000, validator: validateCompanionProposalAgainstLedger });
assert.equal(noConfirmation.ok, false);
assert.equal(noConfirmation.code, "confirmation-required");
assert.deepEqual(noConfirmation.ledger, ledgerBefore);
assert.deepEqual(freshLedger, ledgerBefore);
assert.deepEqual(purchaseProposal, proposalBefore);
assert.equal(noConfirmation.proposal.status, "pending");
assert.equal(confirmCompanionProposal(purchaseProposal, freshLedger, { now: PROPOSAL_NOW + 1000, confirmation: { confirmed: "yes", proposalId: "proposal-1" }, validator: validateCompanionProposalAgainstLedger }).code, "confirmation-required");
const wrongId = confirmCompanionProposal(purchaseProposal, freshLedger, { now: PROPOSAL_NOW + 1000, confirmation: { confirmed: true, proposalId: "proposal-other" }, validator: validateCompanionProposalAgainstLedger });
assert.equal(wrongId.code, "confirmation-mismatch");
assert.deepEqual(wrongId.ledger, ledgerBefore);
const wrongKind = confirmCompanionProposal(purchaseProposal, freshLedger, { now: PROPOSAL_NOW + 1000, confirmation: { confirmed: true, proposalId: "proposal-1", kind: "schedule" }, validator: validateCompanionProposalAgainstLedger });
assert.equal(wrongKind.code, "confirmation-mismatch");
const noValidator = confirmCompanionProposal(purchaseProposal, freshLedger, { now: PROPOSAL_NOW + 1000, confirmation: { confirmed: true, proposalId: "proposal-1" } });
assert.equal(noValidator.code, "validation-required");
assert.deepEqual(noValidator.ledger, ledgerBefore);

const directValidation = validateCompanionProposalAgainstLedger(purchaseProposal, freshLedger, { now: PROPOSAL_NOW + 1000 });
assert.equal(directValidation.approved, true);
assert.deepEqual(freshLedger, ledgerBefore);
assert.equal(directValidation.nextLedger.balances.tokens, 12);
assert.equal(validateCompanionProposalAgainstLedger(purchaseProposal, freshLedger, { now: PROPOSAL_NOW + DEFAULT_PROPOSAL_TTL_MS }).code, "expired");
assert.equal(validateCompanionProposalAgainstLedger(purchaseProposal, { version: 1 }, { now: PROPOSAL_NOW }).code, "invalid-ledger");

const confirmationFor = (id, kind) => ({ confirmed: true, proposalId: id, ...(kind ? { kind } : {}) });
const mintingValidator = (proposalArg, ledgerArg) => {
  const next = structuredClone(ledgerArg);
  next.balances.tokens += 1000;
  return { approved: true, nextLedger: next };
};
const minted = confirmCompanionProposal(purchaseProposal, freshLedger, {
  now: PROPOSAL_NOW + 1000,
  confirmation: confirmationFor("proposal-1", "purchase"),
  validator: mintingValidator
});
assert.equal(minted.ok, false);
assert.equal(minted.code, "invariant-violation");
assert.equal(minted.proposal.status, "rejected");
assert.match(minted.auditText, /rejected:.*Validator result would change value outside the approved proposal/);
assert.deepEqual(minted.ledger, ledgerBefore);
assert.deepEqual(freshLedger, ledgerBefore);

const invalidLedgerValidator = () => ({ approved: true, nextLedger: { nope: true } });
const invalidLedgerResult = confirmCompanionProposal(purchaseProposal, freshLedger, {
  now: PROPOSAL_NOW + 1000,
  confirmation: confirmationFor("proposal-1"),
  validator: invalidLedgerValidator
});
assert.equal(invalidLedgerResult.code, "invalid-ledger-result");
assert.equal(invalidLedgerResult.proposal.status, "rejected");
assert.deepEqual(invalidLedgerResult.ledger, ledgerBefore);

const throwingValidator = () => { throw new Error("boom"); };
const thrownResult = confirmCompanionProposal(purchaseProposal, freshLedger, {
  now: PROPOSAL_NOW + 1000,
  confirmation: confirmationFor("proposal-1"),
  validator: throwingValidator
});
assert.equal(thrownResult.ok, false);
assert.equal(thrownResult.code, "validator-error");
assert.equal(thrownResult.proposal.status, "rejected");
assert.match(thrownResult.auditText, /Reason: boom/);
assert.equal(thrownResult.ledger.balances.tokens, 20);

const poorConfirm = confirmCompanionProposal(purchaseProposal, poorLedger, {
  now: PROPOSAL_NOW,
  confirmation: confirmationFor("proposal-1"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(poorConfirm.ok, false);
assert.equal(poorConfirm.code, "insufficient-tokens");
assert.equal(poorConfirm.proposal.status, "rejected");
assert.equal(poorConfirm.ledger.balances.tokens, 3);
assert.equal(poorLedger.balances.tokens, 3);

const mutatingProposal = structuredClone(purchaseProposal);
const mutatingLedger = structuredClone(freshLedger);
const mutatingResult = confirmCompanionProposal(mutatingProposal, mutatingLedger, {
  now: PROPOSAL_NOW + 1000,
  confirmation: confirmationFor("proposal-1"),
  validator: (proposalArg, ledgerArg) => {
    proposalArg.status = "hacked";
    proposalArg.request.quantity = 99;
    ledgerArg.balances.tokens = 9999;
    ledgerArg.inventory.push({ itemId: "mint", itemName: "Mint", quantity: 99 });
    return { approved: false, code: "custom-deny", reason: "Denied by policy." };
  }
});
assert.equal(mutatingResult.ok, false);
assert.equal(mutatingResult.code, "custom-deny");
assert.equal(mutatingResult.proposal.status, "rejected");
assert.match(mutatingResult.auditText, /Denied by policy/);
assert.equal(mutatingLedger.balances.tokens, 20);
assert.deepEqual(mutatingLedger.inventory, []);
assert.equal(mutatingProposal.status, "pending");
assert.equal(mutatingProposal.request.quantity, 2);

const confirmedPurchase = confirmCompanionProposal(purchaseProposal, freshLedger, {
  now: PROPOSAL_NOW + 1000,
  confirmation: confirmationFor("proposal-1", "purchase"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(confirmedPurchase.ok, true);
assert.equal(confirmedPurchase.code, "confirmed");
assert.equal(confirmedPurchase.proposal.status, "confirmed");
assert.equal(confirmedPurchase.proposal.receipt.proposalId, "proposal-1");
assert.equal(confirmedPurchase.proposal.receipt.totalCost, 8);
assert.equal(confirmedPurchase.ledger.balances.tokens, 12);
assert.deepEqual(confirmedPurchase.ledger.inventory, [{ itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 2 }]);
assert.match(confirmedPurchase.auditText, /Proposal proposal-1 confirmed: Buy 2× Arcade Token Cup for 8 tokens/);
assert.match(confirmedPurchase.auditText, /Applied after validation/);
assert.deepEqual(freshLedger, ledgerBefore, "source ledger remains unchanged after confirmation");
assert.deepEqual(purchaseProposal, proposalBefore, "source proposal remains unchanged after confirmation");

const replayConfirm = confirmCompanionProposal(confirmedPurchase.proposal, confirmedPurchase.ledger, {
  now: PROPOSAL_NOW + 2000,
  confirmation: confirmationFor("proposal-1"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(replayConfirm.ok, false);
assert.equal(replayConfirm.code, "not-pending");
assert.equal(replayConfirm.ledger.balances.tokens, 12);
assert.equal(replayConfirm.ledger.inventory.length, 1);

let proposalStore = createCompanionStore();
proposalStore = setSelectedCompanion(proposalStore, miri.id);
proposalStore = appendPersonaMemory(proposalStore, miri.id, { role: "note", text: confirmedPurchase.auditText, createdAt: PROPOSAL_NOW + 1000 });
assert.equal(getPersonaMemory(proposalStore, miri.id)[0].role, "note");
assert.match(getPersonaMemory(proposalStore, miri.id)[0].text, /Proposal proposal-1 confirmed/);

const cancelProposal = createCompanionProposalForPersona(miri, { kind: "schedule", slotId: "arcade-hour", title: "Arcade hour", hour: 18, durationMinutes: 60 }, { now: PROPOSAL_NOW + 2000, proposalId: "proposal-2" });
const cancelled = cancelCompanionProposal(cancelProposal, { now: PROPOSAL_NOW + 2500 });
assert.equal(cancelled.ok, true);
assert.equal(cancelled.proposal.status, "cancelled");
assert.match(cancelled.auditText, /Proposal proposal-2 cancelled: Schedule "Arcade hour" at 18:00 for 60 minutes/);
assert.match(cancelled.auditText, /No changes were applied/);
assert.equal(getCompanionProposalStatus(cancelled.proposal, PROPOSAL_NOW + 2500), "cancelled");
assert.equal(cancelCompanionProposal(cancelled.proposal, { now: PROPOSAL_NOW + 3000 }).code, "not-pending");

const expiringProposal = createCompanionProposalForPersona(miri, { kind: "inventory", action: "add", itemId: "cup", itemName: "Cup", quantity: 1 }, { now: PROPOSAL_NOW, ttlMs: 1000, proposalId: "proposal-3" });
const expiredConfirm = confirmCompanionProposal(expiringProposal, freshLedger, {
  now: PROPOSAL_NOW + 2000,
  confirmation: confirmationFor("proposal-3"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(expiredConfirm.ok, false);
assert.equal(expiredConfirm.code, "expired");
assert.equal(expiredConfirm.proposal.status, "expired");
assert.deepEqual(expiredConfirm.ledger, freshLedger);
assert.match(expiredConfirm.auditText, /expired:.*No changes were applied/);
const expiredCancel = cancelCompanionProposal(expiringProposal, { now: PROPOSAL_NOW + 2000 });
assert.equal(expiredCancel.ok, false);
assert.equal(expiredCancel.code, "expired");
assert.equal(expiredCancel.proposal.status, "expired");

const addProposal = createCompanionProposalForPersona(miri, { kind: "inventory", action: "add", itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 2 }, { now: PROPOSAL_NOW, proposalId: "proposal-4" });
assert.match(describeCompanionProposalConsequences(addProposal, freshLedger, { now: PROPOSAL_NOW }), /Inventory: Arcade Token Cup becomes ×2/);
const added = confirmCompanionProposal(addProposal, freshLedger, {
  now: PROPOSAL_NOW + 100,
  confirmation: confirmationFor("proposal-4", "inventory"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(added.ok, true);
assert.deepEqual(added.ledger.inventory, [{ itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 2 }]);
assert.equal(added.ledger.balances.tokens, 20);
const removeOne = createCompanionProposalForPersona(miri, { kind: "inventory", action: "remove", itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 1 }, { now: PROPOSAL_NOW, proposalId: "proposal-5" });
assert.match(describeCompanionProposalConsequences(removeOne, added.ledger, { now: PROPOSAL_NOW }), /Inventory: Arcade Token Cup becomes ×1/);
const removedOne = confirmCompanionProposal(removeOne, added.ledger, {
  now: PROPOSAL_NOW + 200,
  confirmation: confirmationFor("proposal-5", "inventory"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(removedOne.ok, true);
assert.deepEqual(removedOne.ledger.inventory, [{ itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 1 }]);
const removeLast = createCompanionProposalForPersona(miri, { kind: "inventory", action: "remove", itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 1 }, { now: PROPOSAL_NOW, proposalId: "proposal-6" });
assert.match(describeCompanionProposalConsequences(removeLast, removedOne.ledger, { now: PROPOSAL_NOW }), /remove Arcade Token Cup entirely/);
const removedLast = confirmCompanionProposal(removeLast, removedOne.ledger, {
  now: PROPOSAL_NOW + 300,
  confirmation: confirmationFor("proposal-6", "inventory"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(removedLast.ok, true);
assert.deepEqual(removedLast.ledger.inventory, []);
const missingRemove = createCompanionProposalForPersona(miri, { kind: "inventory", action: "remove", itemId: "ghost-item", itemName: "Ghost Item", quantity: 1 }, { now: PROPOSAL_NOW, proposalId: "proposal-7" });
const missingResult = confirmCompanionProposal(missingRemove, freshLedger, {
  now: PROPOSAL_NOW + 100,
  confirmation: confirmationFor("proposal-7"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(missingResult.ok, false);
assert.equal(missingResult.code, "missing-item");
assert.equal(missingResult.proposal.status, "rejected");
const stackProposal = createCompanionProposalForPersona(miri, { kind: "inventory", action: "add", itemId: "arcade-token-cup", itemName: "Arcade Token Cup", quantity: 99 }, { now: PROPOSAL_NOW, proposalId: "proposal-8" });
const stackResult = confirmCompanionProposal(stackProposal, added.ledger, {
  now: PROPOSAL_NOW + 100,
  confirmation: confirmationFor("proposal-8"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(stackResult.ok, false);
assert.equal(stackResult.code, "stack-limit");
assert.equal(stackResult.ledger.inventory[0].quantity, 2);

const scheduleProposal = createCompanionProposalForPersona(miri, { kind: "schedule", slotId: "arcade-hour", title: "Arcade hour", hour: 18, durationMinutes: 60 }, { now: PROPOSAL_NOW, proposalId: "proposal-9" });
assert.match(describeCompanionProposalConsequences(scheduleProposal, freshLedger, { now: PROPOSAL_NOW }), /Schedule: Arcade hour at 18:00 for 60 minutes/);
const scheduled = confirmCompanionProposal(scheduleProposal, freshLedger, {
  now: PROPOSAL_NOW + 100,
  confirmation: confirmationFor("proposal-9", "schedule"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(scheduled.ok, true);
assert.deepEqual(scheduled.ledger.schedule, [{ slotId: "arcade-hour", title: "Arcade hour", hour: 18, durationMinutes: 60 }]);
assert.match(scheduled.auditText, /Schedule "Arcade hour" at 18:00 for 60 minutes/);
const conflictProposal = createCompanionProposalForPersona(miri, { kind: "schedule", slotId: "dinner", title: "Dinner", hour: 18, durationMinutes: 30 }, { now: PROPOSAL_NOW, proposalId: "proposal-10" });
const conflictResult = confirmCompanionProposal(conflictProposal, scheduled.ledger, {
  now: PROPOSAL_NOW + 200,
  confirmation: confirmationFor("proposal-10"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(conflictResult.ok, false);
assert.equal(conflictResult.code, "schedule-conflict");
assert.equal(conflictResult.ledger.schedule.length, 1);
const updateSlotProposal = createCompanionProposalForPersona(miri, { kind: "schedule", slotId: "arcade-hour", title: "Arcade hour", hour: 19, durationMinutes: 30 }, { now: PROPOSAL_NOW, proposalId: "proposal-11" });
const updatedSlot = confirmCompanionProposal(updateSlotProposal, scheduled.ledger, {
  now: PROPOSAL_NOW + 300,
  confirmation: confirmationFor("proposal-11"),
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(updatedSlot.ok, true);
assert.deepEqual(updatedSlot.ledger.schedule, [{ slotId: "arcade-hour", title: "Arcade hour", hour: 19, durationMinutes: 30 }]);

console.log(`Companion tests OK: ${catalog.personas.length} personas, offline adapter deterministic and world-context-aware, memory store versioned/capped/recoverable/migrated, edit/delete/export/import validated, transcript windowing bounded, orientation hints cover ${checkedWalkInHomes} storefronts and ${checkedBrownstones} brownstone interiors, accessibility preferences validated, proposals inert until explicit confirmation and ledger validation, invalid personas and adapters rejected.`);
