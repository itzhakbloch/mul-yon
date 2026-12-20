import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  HOME_EDITOR_DRAFT_KEY,
  HOME_EDITOR_DEFAULT_INTERIOR,
  createHomeEditorDraft,
  createHomeEditorPanel,
  describeDraftLocale,
  describeEditorMode,
  exportDraftJson,
  findFreeSpot,
  getFurnitureItem,
  getPlacementFootprint,
  loadDraft,
  moveFurniture,
  placeFurniture,
  projectRoomPoint,
  redoDraft,
  removeFurniture,
  rotateFurniture,
  saveDraft,
  summarizeHomeEditorSpace,
  undoDraft
} from "../public/src/app/home-editor-panel.js";

function makeStorage() {
  const map = new Map();
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value)
  };
}

function makeElement(id) {
  const listeners = new Map();
  return {
    id,
    hidden: false,
    textContent: "",
    value: "",
    focused: false,
    children: [],
    isConnected: true,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      listeners.get(type)?.(event);
    },
    setAttribute(name, value) {
      this[name] = value;
    },
    focus() {
      this.focused = true;
    }
  };
}

test("a fresh draft creates one editable pillar space with the default interior", () => {
  const draft = createHomeEditorDraft();
  assert.equal(draft.ok, true, draft.error);
  assert.equal(draft.pillar.id, "home-editor");
  assert.equal(draft.pillar.status, "ready");
  assert.match(draft.spaceId, /^space-\d{4}$/);
  const summary = summarizeHomeEditorSpace(draft.pillar, draft.spaceId);
  assert.equal(summary.ok, true);
  assert.deepEqual(summary.interior, { ...HOME_EDITOR_DEFAULT_INTERIOR });
  assert.deepEqual(summary.placements, []);
  assert.equal(summary.canUndo, false);
  assert.equal(summary.canRedo, false);
  assert.equal(summarizeHomeEditorSpace(draft.pillar, "space-9999").ok, false);
  assert.deepEqual(describeDraftLocale(draft.pillar), { locale: "en", direction: "ltr" });
});

test("placing, moving, rotating, removing, undo, and redo run through the pillar engine", () => {
  const draft = createHomeEditorDraft();
  let pillar = draft.pillar;
  const spaceId = draft.spaceId;

  const placed = placeFurniture(pillar, spaceId, "armchair", 1);
  assert.equal(placed.ok, true, placed.error);
  pillar = placed.pillar;
  let summary = summarizeHomeEditorSpace(pillar, spaceId);
  assert.equal(summary.placements.length, 1);
  const placementId = summary.placements[0].placementId;
  assert.equal(summary.placements[0].propId, "armchair");
  assert.equal(summary.canUndo, true);

  const second = placeFurniture(pillar, spaceId, "armchair", 2);
  assert.equal(second.ok, true, second.error);
  pillar = second.pillar;
  summary = summarizeHomeEditorSpace(pillar, spaceId);
  assert.equal(summary.placements.length, 2);
  const other = summary.placements.find(entry => entry.placementId !== placementId);
  const blocked = moveFurniture(pillar, spaceId, placementId, {
    x: other.position.x - summary.placements[0].position.x,
    z: other.position.z - summary.placements[0].position.z
  }, 3);
  assert.equal(blocked.ok, false, "moving into another item must be rejected");
  assert.ok(blocked.error.length > 0);

  const moved = moveFurniture(pillar, spaceId, placementId, { x: 0.5 }, 4);
  assert.equal(moved.ok, true, moved.error);
  pillar = moved.pillar;
  const rotated = rotateFurniture(pillar, spaceId, placementId, 45, 5);
  assert.equal(rotated.ok, true, rotated.error);
  pillar = rotated.pillar;
  const rotatedSummary = summarizeHomeEditorSpace(pillar, spaceId);
  assert.equal(rotatedSummary.placements.find(entry => entry.placementId === placementId).rotationY, 45);

  const undone = undoDraft(pillar, spaceId, 6);
  assert.equal(undone.ok, true, undone.error);
  pillar = undone.pillar;
  assert.equal(summarizeHomeEditorSpace(pillar, spaceId).canRedo, true);
  const redone = redoDraft(pillar, spaceId, 7);
  assert.equal(redone.ok, true, redone.error);
  pillar = redone.pillar;

  const removed = removeFurniture(pillar, spaceId, placementId, 8);
  assert.equal(removed.ok, true, removed.error);
  pillar = removed.pillar;
  assert.equal(summarizeHomeEditorSpace(pillar, spaceId).placements.some(entry => entry.placementId === placementId), false);

  assert.equal(placeFurniture(pillar, spaceId, "unknown-prop", 9).ok, false);
  assert.equal(moveFurniture(pillar, spaceId, "missing-item", { x: 1 }, 9).ok, false);
});

test("free-spot search and footprints are deterministic and stay inside the room", () => {
  const draft = createHomeEditorDraft();
  const space = draft.pillar.state.spaces[0];
  const spot = findFreeSpot(space, { width: 1.1, height: 1, depth: 1.1 });
  assert.deepEqual(spot, { x: 0, y: 0, z: 0 });
  const footprint = getPlacementFootprint({ position: spot, rotationY: 90, bounds: { width: 2, height: 1, depth: 1 } });
  assert.deepEqual(footprint, { minX: -0.5, maxX: 0.5, minZ: -1, maxZ: 1 });
  assert.equal(getFurnitureItem("bookshelf").label, "Bookshelf");
  assert.equal(getFurnitureItem("nope"), null);
});

test("draft export and storage round-trip through the pillar validator", () => {
  const draft = createHomeEditorDraft();
  const placed = placeFurniture(draft.pillar, draft.spaceId, "rug", 1);
  const exported = exportDraftJson(placed.pillar, draft.spaceId);
  assert.equal(exported.ok, true, exported.error);
  const parsed = JSON.parse(exported.json);
  assert.equal(parsed.version, 1);
  assert.equal(parsed.spaceId, draft.spaceId);
  assert.equal(parsed.state.spaces[0].placements.length, 1);

  const storage = makeStorage();
  assert.equal(saveDraft(storage, exported.json).ok, true);
  assert.equal(storage.map.has(HOME_EDITOR_DRAFT_KEY), true);
  const loaded = loadDraft(storage);
  assert.equal(loaded.ok, true, loaded.error);
  assert.equal(loaded.spaceId, draft.spaceId);
  assert.equal(summarizeHomeEditorSpace(loaded.pillar, loaded.spaceId).placements.length, 1);

  storage.setItem(HOME_EDITOR_DRAFT_KEY, "{broken");
  assert.equal(loadDraft(storage).ok, false);
  assert.equal(loadDraft(null).ok, false);
  assert.equal(saveDraft(null, "{}").ok, false);
  assert.equal(exportDraftJson(draft.pillar, "space-9999").ok, false);
});

test("room projection centers the plan and the mode line names a home only inside one", () => {
  const interior = { width: 8, height: 3, depth: 10 };
  const center = projectRoomPoint(interior, { x: 0, z: 0 });
  assert.equal(center.x, 160);
  assert.equal(center.y, 110);
  const corner = projectRoomPoint(interior, { x: -4, z: -5 });
  assert.ok(corner.x < center.x && corner.y < center.y);
  assert.ok(corner.x >= 20 && corner.y >= 20);
  assert.equal(describeEditorMode(null), "LOCAL-ONLY ROOM DRAFT · NO SHARED WORLD DATA");
  assert.match(describeEditorMode({ name: "Atlantic Avenue Brownstones" }), /ATLANTIC AVENUE BROWNSTONES|"Atlantic Avenue Brownstones"/);
});

test("index.html ships one accessible English-chrome home editor dialog", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const panel = html.match(/<section class="home-editor-panel"[\s\S]*?<\/section>/);
  assert.ok(panel, "home editor section must exist");
  const markup = panel[0];
  assert.match(markup, /id="home-editor-panel"/);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, /aria-labelledby="home-editor-title"/);
  assert.match(markup, /\bhidden\b/);
  for (const id of ["home-editor-close", "home-editor-mode", "home-editor-canvas", "home-editor-catalog", "home-editor-toolbar", "home-editor-placement", "home-editor-status", "home-editor-export"]) {
    assert.equal(html.split(`id="${id}"`).length, 2, `${id} must be unique`);
  }
  assert.match(markup, /Add item/);
  assert.match(markup, /Export JSON/);
  assert.doesNotMatch(html, /\/media\//);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  const source = readFileSync(new URL("../public/src/app/home-editor-panel.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML/);
});

test("the home editor controller opens a saved draft and closes with focus return", () => {
  const dom = {
    homeEditorPanel: makeElement("home-editor-panel"),
    homeEditorClose: makeElement("home-editor-close"),
    homeEditorMode: makeElement("home-editor-mode"),
    homeEditorCanvas: makeElement("home-editor-canvas"),
    homeEditorCatalog: makeElement("home-editor-catalog"),
    homeEditorToolbar: makeElement("home-editor-toolbar"),
    homeEditorPlacement: makeElement("home-editor-placement"),
    homeEditorStatus: makeElement("home-editor-status"),
    homeEditorExport: makeElement("home-editor-export")
  };
  dom.homeEditorPanel.hidden = true;
  const storage = makeStorage();
  const panel = createHomeEditorPanel({
    dom,
    state: { world: { mode: "exterior", activeHome: null } },
    actions: {},
    getBrowserStorage: () => storage
  });
  assert.equal(panel.isOpen(), false);
  const opened = panel.open();
  assert.equal(opened.ok, true);
  assert.equal(panel.isOpen(), true);
  assert.equal(dom.homeEditorClose.focused, true);
  assert.equal(storage.map.has(HOME_EDITOR_DRAFT_KEY), true);
  assert.match(dom.homeEditorStatus.textContent, /0 item\(s\)/);
  panel.close();
  assert.equal(panel.isOpen(), false);
  assert.equal(panel.dispose().ok, true);
});
