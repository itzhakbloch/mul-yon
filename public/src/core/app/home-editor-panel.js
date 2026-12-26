// Browser-shell adapter for the merged `home-editor` pillar (consumed read-only
// through its public index.js lifecycle contract). Renders a 2D top-down SVG
// room draft with real collision/bounds feedback, undo/redo, JSON export, and
// isolated localStorage persistence. Pure helpers stay DOM-free.

import {
  dispose as disposePillar,
  getHomeEditorPillarLocale,
  init as initPillar,
  update as updatePillar
} from "../../pillars/home-editor/index.js";

export const HOME_EDITOR_PANEL_VERSION = 1;
export const HOME_EDITOR_DRAFT_KEY = "mulyon.home-editor.draft.v1";
export const HOME_EDITOR_DEFAULT_INTERIOR = Object.freeze({ width: 8, height: 3, depth: 10 });
export const HOME_EDITOR_VIEWBOX = Object.freeze({ width: 320, height: 220, padding: 20 });
export const HOME_EDITOR_WORLD_ID = "era:1980s:nyc:brooklyn:atlantic-ave";

export const FURNITURE_CATALOG = Object.freeze([
  Object.freeze({ propId: "armchair", label: "Armchair", bounds: Object.freeze({ width: 1.1, height: 1.0, depth: 1.1 }) }),
  Object.freeze({ propId: "coffee-table", label: "Coffee table", bounds: Object.freeze({ width: 1.4, height: 0.5, depth: 0.9 }) }),
  Object.freeze({ propId: "bookshelf", label: "Bookshelf", bounds: Object.freeze({ width: 1.6, height: 2.0, depth: 0.45 }) }),
  Object.freeze({ propId: "floor-lamp", label: "Floor lamp", bounds: Object.freeze({ width: 0.5, height: 1.7, depth: 0.5 }) }),
  Object.freeze({ propId: "rug", label: "Rug", bounds: Object.freeze({ width: 2.4, height: 0.05, depth: 1.6 }) })
]);

const round = value => Math.round(value * 100) / 100;

export function getFurnitureItem(propId) {
  return FURNITURE_CATALOG.find(item => item.propId === propId) ?? null;
}

/** Start a fresh pillar-backed room draft with one editable space. */
export function createHomeEditorDraft({ now = 0 } = {}) {
  const pillar = initPillar({ locale: "en" });
  const created = updatePillar(pillar, {
    type: "create-space",
    request: {
      ownerId: "local-draft",
      worldId: HOME_EDITOR_WORLD_ID,
      label: "Draft room",
      spaceType: "apartment",
      interior: { ...HOME_EDITOR_DEFAULT_INTERIOR }
    },
    now
  });
  if (!created.ok) return { ok: false, error: created.error, pillar, spaceId: null };
  return { ok: true, error: "", pillar: created.pillar, spaceId: created.pillar.state.spaces[0].spaceId };
}

export function getEditorSpace(pillar, spaceId) {
  return pillar?.state?.spaces?.find(space => space.spaceId === spaceId) ?? null;
}

/** Plain layout summary used by the SVG renderer and the panel list. */
export function summarizeHomeEditorSpace(pillar, spaceId) {
  const space = getEditorSpace(pillar, spaceId);
  if (!space) return { ok: false, error: `space "${spaceId}" not found`, placements: [] };
  return {
    ok: true,
    error: "",
    spaceId: space.spaceId,
    label: space.label,
    spaceType: space.spaceType,
    interior: { ...space.interior },
    placements: space.placements.map(placement => ({
      placementId: placement.placementId,
      propId: placement.propId,
      label: placement.label,
      surface: placement.surface,
      position: { ...placement.position },
      rotationY: placement.rotationY,
      bounds: { ...placement.bounds }
    })),
    historyCursor: space.history.cursor,
    historyCount: space.history.entries.length,
    canUndo: space.history.cursor > 0,
    canRedo: space.history.cursor < space.history.entries.length,
    updatedAtMs: space.updatedAtMs
  };
}

/** Axis-aligned footprint of one placement (rotation-aware, matches the pillar AABB). */
export function getPlacementFootprint(placement) {
  const radians = ((placement.rotationY ?? 0) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const halfWidth = (placement.bounds.width * cos + placement.bounds.depth * sin) / 2;
  const halfDepth = (placement.bounds.width * sin + placement.bounds.depth * cos) / 2;
  return {
    minX: round(placement.position.x - halfWidth),
    maxX: round(placement.position.x + halfWidth),
    minZ: round(placement.position.z - halfDepth),
    maxZ: round(placement.position.z + halfDepth)
  };
}

function footprintsOverlap(a, b) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

/** Deterministic center-out search for a free 0.25m-grid spot. */
export function findFreeSpot(space, bounds) {
  const interior = space.interior;
  if (!interior) return null;
  const offsets = [];
  for (let ring = 0; ring <= 8; ring += 1) {
    for (let x = -ring; x <= ring; x += 1) {
      for (let z = -ring; z <= ring; z += 1) {
        if (Math.max(Math.abs(x), Math.abs(z)) === ring) offsets.push([x * 0.75, z * 0.75]);
      }
    }
  }
  for (const [x, z] of offsets) {
    const footprint = getPlacementFootprint({
      position: { x, y: 0, z },
      rotationY: 0,
      bounds
    });
    if (
      footprint.minX < -interior.width / 2 ||
      footprint.maxX > interior.width / 2 ||
      footprint.minZ < -interior.depth / 2 ||
      footprint.maxZ > interior.depth / 2
    ) {
      continue;
    }
    if (!space.placements.some(placement => footprintsOverlap(footprint, getPlacementFootprint(placement)))) {
      const normalize = value => (value === 0 ? 0 : round(value));
      return { x: normalize(x), y: 0, z: normalize(z) };
    }
  }
  return null;
}

function applyUpdate(pillar, event) {
  const result = updatePillar(pillar, event);
  return result.ok
    ? { ok: true, error: "", pillar: result.pillar, code: result.code }
    : { ok: false, error: result.error, pillar, code: result.code };
}

export function placeFurniture(pillar, spaceId, propId, now = 0) {
  const space = getEditorSpace(pillar, spaceId);
  const item = getFurnitureItem(propId);
  if (!space) return { ok: false, error: `space "${spaceId}" not found`, pillar };
  if (!item) return { ok: false, error: `furniture "${propId}" not found`, pillar };
  const position = findFreeSpot(space, item.bounds);
  if (!position) return { ok: false, error: "The room is full; remove an item first.", pillar };
  const placementId = `${item.propId}-${space.placements.length + 1}`;
  return applyUpdate(pillar, {
    type: "place-prop",
    spaceId,
    request: {
      placementId,
      propId: item.propId,
      label: item.label,
      surface: "floor",
      position,
      rotationY: 0,
      bounds: { ...item.bounds }
    },
    now
  });
}

export function moveFurniture(pillar, spaceId, placementId, { x = 0, z = 0 } = {}, now = 0) {
  const space = getEditorSpace(pillar, spaceId);
  const placement = space?.placements.find(entry => entry.placementId === placementId);
  if (!placement) return { ok: false, error: `placement "${placementId}" not found`, pillar };
  return applyUpdate(pillar, {
    type: "move-prop",
    spaceId,
    placementId,
    position: { x: round(placement.position.x + x), y: placement.position.y, z: round(placement.position.z + z) },
    now
  });
}

export function rotateFurniture(pillar, spaceId, placementId, degrees = 45, now = 0) {
  const space = getEditorSpace(pillar, spaceId);
  const placement = space?.placements.find(entry => entry.placementId === placementId);
  if (!placement) return { ok: false, error: `placement "${placementId}" not found`, pillar };
  const rotationY = (placement.rotationY + degrees) % 360;
  return applyUpdate(pillar, { type: "rotate-prop", spaceId, placementId, rotationY, now });
}

export function removeFurniture(pillar, spaceId, placementId, now = 0) {
  return applyUpdate(pillar, { type: "remove-prop", spaceId, placementId, now });
}

export function undoDraft(pillar, spaceId, now = 0) {
  return applyUpdate(pillar, { type: "undo", spaceId, now });
}

export function redoDraft(pillar, spaceId, now = 0) {
  return applyUpdate(pillar, { type: "redo", spaceId, now });
}

export function exportDraftJson(pillar, spaceId) {
  if (!getEditorSpace(pillar, spaceId)) return { ok: false, error: `space "${spaceId}" not found`, json: "" };
  return { ok: true, error: "", json: JSON.stringify({ version: 1, spaceId, state: pillar.state }, null, 2) };
}

export function saveDraft(storage, json) {
  if (!storage || typeof storage.setItem !== "function") return { ok: false, error: "storage unavailable" };
  try {
    storage.setItem(HOME_EDITOR_DRAFT_KEY, String(json));
    return { ok: true, error: "" };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

export function loadDraft(storage) {
  if (!storage || typeof storage.getItem !== "function") return { ok: false, error: "storage unavailable", pillar: null, spaceId: null };
  try {
    const raw = storage.getItem(HOME_EDITOR_DRAFT_KEY);
    if (typeof raw !== "string" || raw === "") return { ok: false, error: "no saved draft", pillar: null, spaceId: null };
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1 || !parsed.state) return { ok: false, error: "saved draft is invalid", pillar: null, spaceId: null };
    const pillar = initPillar({ locale: "en", state: parsed.state });
    const spaceId = getEditorSpace(pillar, parsed.spaceId) ? parsed.spaceId : pillar.state.spaces[0]?.spaceId ?? null;
    if (!spaceId) return { ok: false, error: "saved draft has no room", pillar: null, spaceId: null };
    return { ok: true, error: "", pillar, spaceId };
  } catch (error) {
    return { ok: false, error: error.message, pillar: null, spaceId: null };
  }
}

/** English mode line: inside a home names it, otherwise marks the local preview. */
export function describeEditorMode(activeHome) {
  const name = typeof activeHome?.name === "string" && activeHome.name.trim() ? activeHome.name.trim() : "";
  return name ? `LOCAL DRAFT BESIDE "${name}" · SHARED WORLD UNTOUCHED` : "LOCAL-ONLY ROOM DRAFT · NO SHARED WORLD DATA";
}

/** Map a room-space point (meters, centered) to SVG pixels for the top-down plan. */
export function projectRoomPoint(interior, point, viewport = HOME_EDITOR_VIEWBOX) {
  const scale = Math.min(
    (viewport.width - viewport.padding * 2) / interior.width,
    (viewport.height - viewport.padding * 2) / interior.depth
  );
  const originX = (viewport.width - interior.width * scale) / 2;
  const originY = (viewport.height - interior.depth * scale) / 2;
  return {
    x: round(originX + (point.x + interior.width / 2) * scale),
    y: round(originY + (point.z + interior.depth / 2) * scale),
    scale: round(scale)
  };
}

/** English labels from the pillar locale adapter (presentation only). */
export function describeDraftLocale(pillar) {
  const adapter = getHomeEditorPillarLocale(pillar);
  return adapter ? { locale: adapter.locale, direction: adapter.direction } : null;
}

export function getHomeEditorDomElements(root) {
  const byId = id => root.querySelector(`#${id}`);
  return {
    homeEditorPanel: byId("home-editor-panel"),
    homeEditorClose: byId("home-editor-close"),
    homeEditorMode: byId("home-editor-mode"),
    homeEditorCanvas: byId("home-editor-canvas"),
    homeEditorCatalog: byId("home-editor-catalog"),
    homeEditorToolbar: byId("home-editor-toolbar"),
    homeEditorPlacement: byId("home-editor-placement"),
    homeEditorStatus: byId("home-editor-status"),
    homeEditorExport: byId("home-editor-export")
  };
}

export function createHomeEditorPanel({ dom, state, actions, getBrowserStorage, now = () => 0 }) {
  const elements = dom ?? {};
  const SVG_NS = "http://www.w3.org/2000/svg";
  let pillar = null;
  let spaceId = null;
  let selectedPlacementId = null;
  let returnFocus = null;
  let stamp = 0;
  const nextNow = () => {
    stamp = Math.max(stamp + 1, Math.trunc(now()));
    return stamp;
  };
  const isOpen = () => Boolean(elements.homeEditorPanel) && elements.homeEditorPanel.hidden === false;

  function setStatus(message) {
    if (elements.homeEditorStatus) elements.homeEditorStatus.textContent = message;
  }

  function persist() {
    const exported = exportDraftJson(pillar, spaceId);
    if (!exported.ok) return;
    const saved = saveDraft(getBrowserStorage?.(), exported.json);
    if (!saved.ok) setStatus(`Draft kept in memory only: ${saved.error}`);
  }

  function renderCanvas() {
    if (!elements.homeEditorCanvas || typeof document === "undefined" || !pillar) return;
    const summary = summarizeHomeEditorSpace(pillar, spaceId);
    elements.homeEditorCanvas.replaceChildren();
    if (!summary.ok) return;
    const corner = projectRoomPoint(summary.interior, { x: -summary.interior.width / 2, z: -summary.interior.depth / 2 });
    const far = projectRoomPoint(summary.interior, { x: summary.interior.width / 2, z: summary.interior.depth / 2 });
    const room = document.createElementNS(SVG_NS, "rect");
    for (const [name, value] of Object.entries({
      x: corner.x,
      y: corner.y,
      width: far.x - corner.x,
      height: far.y - corner.y,
      rx: 6,
      fill: "#101d1a",
      stroke: "#2c5a4c",
      "stroke-width": 2
    })) {
      room.setAttribute(name, String(value));
    }
    elements.homeEditorCanvas.append(room);
    for (const placement of summary.placements) {
      const footprint = getPlacementFootprint(placement);
      const topLeft = projectRoomPoint(summary.interior, { x: footprint.minX, z: footprint.minZ });
      const bottomRight = projectRoomPoint(summary.interior, { x: footprint.maxX, z: footprint.maxZ });
      const item = document.createElementNS(SVG_NS, "rect");
      for (const [name, value] of Object.entries({
        x: topLeft.x,
        y: topLeft.y,
        width: Math.max(bottomRight.x - topLeft.x, 2),
        height: Math.max(bottomRight.y - topLeft.y, 2),
        rx: 3,
        fill: placement.placementId === selectedPlacementId ? "#7ee0c6" : "#2f6b57",
        opacity: placement.placementId === selectedPlacementId ? 0.9 : 0.7,
        "data-placement-id": placement.placementId
      })) {
        item.setAttribute(name, String(value));
      }
      elements.homeEditorCanvas.append(item);
    }
  }

  function renderControls() {
    const summary = summarizeHomeEditorSpace(pillar, spaceId);
    if (elements.homeEditorPlacement && typeof document !== "undefined") {
      const select = elements.homeEditorPlacement;
      const previous = selectedPlacementId;
      select.replaceChildren();
      for (const placement of summary.placements ?? []) {
        const option = document.createElement("option");
        option.value = placement.placementId;
        option.textContent = `${placement.label} · ${placement.surface}`;
        select.append(option);
      }
      if (previous && (summary.placements ?? []).some(placement => placement.placementId === previous)) {
        select.value = previous;
      } else {
        selectedPlacementId = select.value || null;
      }
      if (selectedPlacementId) select.value = selectedPlacementId;
    }
    if (elements.homeEditorMode) {
      elements.homeEditorMode.textContent = describeEditorMode(state.world?.mode === "interior" ? state.world.activeHome : null);
    }
  }

  function render() {
    renderCanvas();
    renderControls();
    const summary = summarizeHomeEditorSpace(pillar, spaceId);
    setStatus(
      summary.ok
        ? `${summary.placements.length} item(s) · undo ${summary.historyCursor}/${summary.historyCount}`
        : summary.error
    );
  }

  function applyResult(result) {
    if (!result.ok) {
      setStatus(result.error);
      return false;
    }
    pillar = result.pillar;
    persist();
    render();
    return true;
  }

  function isFocusableReturnTarget(el) {
    return Boolean(
      el &&
      typeof el.focus === "function" &&
      el.isConnected !== false &&
      el.hidden !== true &&
      el.offsetParent !== null &&
      (typeof el.closest !== "function" || !el.closest("[hidden]")) &&
      (typeof document === "undefined" || el !== document.body)
    );
  }

  function open({ returnFocus: explicitReturnFocus } = {}) {
    const capturedFocus = explicitReturnFocus ?? (typeof document !== "undefined" ? document.activeElement : null);
    const loaded = loadDraft(getBrowserStorage?.());
    if (loaded.ok) {
      pillar = loaded.pillar;
      spaceId = loaded.spaceId;
    } else {
      const created = createHomeEditorDraft({ now: nextNow() });
      pillar = created.pillar;
      spaceId = created.spaceId;
    }
    selectedPlacementId = getEditorSpace(pillar, spaceId)?.placements[0]?.placementId ?? null;
    returnFocus = capturedFocus;
    render();
    persist();
    if (elements.homeEditorPanel) elements.homeEditorPanel.hidden = false;
    elements.homeEditorClose?.focus();
    return { ok: true, restored: loaded.ok };
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    elements.homeEditorPanel.hidden = true;
    if (restoreFocus) {
      const target = isFocusableReturnTarget(returnFocus)
        ? returnFocus
        : isFocusableReturnTarget(elements.menuButton)
          ? elements.menuButton
          : null;
      target?.focus();
    }
    returnFocus = null;
  }

  function runAction(action) {
    const catalogItem = getFurnitureItem(elements.homeEditorCatalog?.value ?? "");
    if (action === "add" && catalogItem) applyResult(placeFurniture(pillar, spaceId, catalogItem.propId, nextNow()));
    else if (action === "left" && selectedPlacementId) applyResult(moveFurniture(pillar, spaceId, selectedPlacementId, { x: -0.5 }, nextNow()));
    else if (action === "right" && selectedPlacementId) applyResult(moveFurniture(pillar, spaceId, selectedPlacementId, { x: 0.5 }, nextNow()));
    else if (action === "forward" && selectedPlacementId) applyResult(moveFurniture(pillar, spaceId, selectedPlacementId, { z: -0.5 }, nextNow()));
    else if (action === "back" && selectedPlacementId) applyResult(moveFurniture(pillar, spaceId, selectedPlacementId, { z: 0.5 }, nextNow()));
    else if (action === "rotate" && selectedPlacementId) applyResult(rotateFurniture(pillar, spaceId, selectedPlacementId, 45, nextNow()));
    else if (action === "remove" && selectedPlacementId) {
      if (applyResult(removeFurniture(pillar, spaceId, selectedPlacementId, nextNow()))) {
        selectedPlacementId = getEditorSpace(pillar, spaceId)?.placements[0]?.placementId ?? null;
        render();
      }
    } else if (action === "undo") applyResult(undoDraft(pillar, spaceId, nextNow()));
    else if (action === "redo") applyResult(redoDraft(pillar, spaceId, nextNow()));
    else if (action === "export") {
      const exported = exportDraftJson(pillar, spaceId);
      if (elements.homeEditorExport && exported.ok) {
        elements.homeEditorExport.hidden = false;
        elements.homeEditorExport.textContent = exported.json;
      }
      setStatus(exported.ok ? "Draft JSON exported below." : exported.error);
    } else if (action === "reset") {
      const created = createHomeEditorDraft({ now: nextNow() });
      pillar = created.pillar;
      spaceId = created.spaceId;
      selectedPlacementId = null;
      if (elements.homeEditorExport) elements.homeEditorExport.hidden = true;
      persist();
      render();
    }
  }

  function bindEvents() {
    elements.homeEditorClose?.addEventListener("click", () => close());
    elements.homeEditorToolbar?.addEventListener("click", event => {
      const button = event.target.closest?.("button[data-action]");
      if (button) runAction(button.dataset.action);
    });
    elements.homeEditorPlacement?.addEventListener("change", event => {
      selectedPlacementId = event.target.value || null;
      render();
    });
  }

  function initialize() {
    if (typeof document === "undefined") return;
    if (elements.homeEditorCatalog) {
      elements.homeEditorCatalog.replaceChildren();
      for (const item of FURNITURE_CATALOG) {
        const option = document.createElement("option");
        option.value = item.propId;
        option.textContent = item.label;
        elements.homeEditorCatalog.append(option);
      }
    }
    if (!pillar) {
      const created = createHomeEditorDraft({ now: 0 });
      pillar = created.pillar;
      spaceId = created.spaceId;
    }
  }

  function dispose() {
    if (pillar) {
      const disposed = disposePillar(pillar);
      if (disposed.ok) pillar = disposed.pillar;
    }
    return { ok: true };
  }

  return {
    version: HOME_EDITOR_PANEL_VERSION,
    initialize,
    open,
    close,
    render,
    bindEvents,
    dispose,
    isOpen,
    getPillar: () => pillar,
    getSpaceId: () => spaceId
  };
}
