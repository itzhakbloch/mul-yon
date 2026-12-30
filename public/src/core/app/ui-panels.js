import { createMenuRegistry } from "../../ui-menu.js";
import { describeZoneResolution } from "../worlds/zone-rules.js";
import {
  createFieldJournalStorage,
  exportFieldJournalJson,
  getFieldJournalSummary,
  recordFieldJournalEntry,
  resetFieldJournal
} from "../../field-journal.js";
import {
  MEDIA_CAPTION_MODES,
  MEDIA_DISCLOSURE_LEVELS,
  MEDIA_DUBBING_MODES,
  createDefaultMediaPreferences,
  describeMediaPreferences,
  resetMediaPreferences,
  updateMediaPreferences
} from "../../media-preferences.js";
import { buildStorefrontCard } from "../../storefront-catalog.js";
import { preserveRuntimeQueryParams } from "../../hub/hub-router.js";
import { isExpansionWorld, isRenderableExpansionWorld } from "../engine/portal-normalizer.js";
import { trapDialogTabFocus } from "./dialog-a11y.js";

function formatWorldDestination(worldId, realmType) {
  const tail = String(worldId)
    .split(":")
    .slice(-3)
    .map(part => part.replace(/-/g, " "))
    .join(" · ");
  return `${realmType} · ${tail}`;
}

// Relative to the document (never root-absolute) so GitHub Pages subpaths and
// local static serving both resolve the standalone launcher hub correctly.
function resolveHubSearch(baseHref, searchString) {
  if (typeof searchString === "string" && searchString.trim()) return searchString;
  try {
    return new URL(baseHref).search;
  } catch {
    return "";
  }
}

const HUB_NAV_RUNTIME_QUERY_KEYS = Object.freeze(["perf"]);

export function getLauncherHubHref(baseHref = "http://localhost/", searchString = "") {
  const url = new URL("index.html", baseHref);
  return preserveRuntimeQueryParams(url.href, resolveHubSearch(baseHref, searchString), HUB_NAV_RUNTIME_QUERY_KEYS);
}

// Deep link straight into the Hub's Games subview.
export function getArcadeHubHref(baseHref = "http://localhost/", searchString = "") {
  const url = new URL("index.html#games", baseHref);
  return preserveRuntimeQueryParams(url.href, resolveHubSearch(baseHref, searchString), HUB_NAV_RUNTIME_QUERY_KEYS);
}

// Ocean and space are boarded physically in the street (submarine at the
// Greenpoint pier, shuttle at the far end), so they never appear in the Travel
// menu. Brooklyn street worlds keep their normal travel entries.
export const DIGETIC_ONLY_WORLD_IDS = Object.freeze(new Set([
  "real-world:ocean:harbor-reef-dive",
  "real-world:space:solar-orbit"
]));

function isUnrenderedExpansionWorld(world) {
  return isExpansionWorld(world) && !isRenderableExpansionWorld(world);
}

function cycleValue(values, current) {
  const index = values.indexOf(current);
  return values[(index + 1) % values.length];
}

export function createInitialMenuRegistry() {
  // Only real, working entries are registered today. Future modules can register
  // their own items (see public/src/ui-menu.js) and map their actionId here.
  return createMenuRegistry([
    {
      id: "companion-toggle",
      group: "world",
      label: "Companion",
      description: "Chat with your local guide and preferences.",
      hint: "C",
      actionId: "toggle-companion",
      order: 10
    },
    {
      id: "pointer-lock",
      group: "world",
      label: "Resume",
      description: "Close the menu and restore mouse look right away.",
      actionId: "lock-mouse",
      order: 20,
      when: context => context.pointerLockAvailable
    },
    {
      id: "zone-rules",
      group: "world",
      label: "Zone rules",
      description: "Show the active zone and its rules.",
      actionId: "show-zone-rules",
      order: 40
    },
    {
      id: "field-journal-view",
      group: "world",
      label: "Field Journal",
      description: "Show what you have discovered so far.",
      actionId: "field-journal-view",
      order: 50
    },
    {
      id: "field-journal-export",
      group: "world",
      label: "Export field journal",
      description: "Download your local journal as JSON.",
      actionId: "field-journal-export",
      order: 51
    },
    {
      id: "field-journal-reset",
      group: "world",
      label: "Reset field journal",
      description: "Clear every logged discovery.",
      actionId: "field-journal-reset",
      order: 52
    },
    { id: "media-captions", group: "world", label: "Media captions", description: "Cycle auto, on, or off.", actionId: "media-captions", order: 70 },
    { id: "media-dubbing", group: "world", label: "Media dubbing", description: "Cycle auto, on, or off.", actionId: "media-dubbing", order: 71 },
    { id: "media-speech-consent", group: "world", label: "Speech preview consent", description: "Toggle opt-in local speech.", actionId: "media-speech-consent", order: 72 },
    { id: "media-disclosure", group: "world", label: "Adaptation disclosure", description: "Cycle summary or detailed.", actionId: "media-disclosure", order: 73 },
    { id: "media-reset", group: "world", label: "Reset media preferences", description: "Restore media preference defaults.", actionId: "media-reset", order: 74 },
    {
      id: "brooklyn-audio-toggle",
      group: "world",
      label: "Sound · On",
      description: "Toggle the Brooklyn soundscape.",
      hint: "U",
      actionId: "toggle-brooklyn-audio",
      order: 74
    },
    {
      id: "brooklyn-camera-toggle",
      group: "world",
      label: "Camera · 3rd",
      description: "Cycle third-person, overhead, and first-person views.",
      hint: "V",
      actionId: "cycle-camera-mode",
      order: 75
    },
    {
      id: "brooklyn-quality-toggle",
      group: "world",
      label: "Quality · Auto",
      description: "Cycle Auto, Low, Medium, or High rendering quality.",
      actionId: "cycle-quality-tier",
      order: 76
    },
    {
      id: "spatial-audio-toggle",
      group: "world",
      label: "Spatial audio · Off",
      description: "Enable the opt-in procedural soundscape.",
      actionId: "toggle-spatial-audio",
      order: 77
    },
    {
      id: "brooklyn-engine-toggle",
      group: "world",
      label: "Brooklyn 3D · Three.js (Default)",
      description: "Switch to the classic WebGL 1 fallback renderer.",
      actionId: "toggle-brooklyn-engine",
      order: 78,
      when: context => Boolean(context.isBrooklynStreet)
    },
    {
      id: "avatar-studio",
      group: "world",
      label: "Avatar studio",
      description: "Build an expressive avatar with a live SVG preview.",
      actionId: "open-avatar-panel",
      order: 81
    },
    {
      id: "home-editor",
      group: "world",
      label: "Home editor",
      description: "Arrange a private room draft with collision checks.",
      actionId: "open-home-editor-panel",
      order: 82
    },
    {
      id: "education-study",
      group: "world",
      label: "Study desk",
      description: "Walk a Socratic lesson with the living campus.",
      actionId: "open-education-panel",
      order: 83
    },
    {
      id: "moderation-safety",
      group: "world",
      label: "Safety & appeals",
      description: "Inspect a local transparency preview of timed moderation.",
      actionId: "open-moderation-panel",
      order: 84
    },
    {
      id: "theater-screening",
      group: "world",
      label: "Screening room",
      description: "Watch the rights-cleared Bijou demo clip.",
      actionId: "open-theater-panel",
      order: 80
    },
    {
      id: "launcher-hub",
      group: "world",
      label: "Launcher Hub",
      description: "Return to the standalone Mul-Yon launcher.",
      actionId: "open-launcher-hub",
      order: 95
    },
    {
      id: "arcade-hub",
      group: "world",
      label: "Arcade Hub",
      description: "Jump straight to the standalone games.",
      actionId: "open-arcade-hub",
      order: 96
    }
  ]);
}

// Menu views are presentation-only: every entry stays in the registry above so
// existing action ids and handlers keep working when an item moves between the
// everyday Menu, the Controls cheat sheet, and the Advanced submenu.
const MAIN_MENU_ITEM_IDS = Object.freeze([
  "launcher-hub",
  "arcade-hub",
  "pointer-lock",
  "brooklyn-audio-toggle",
  "brooklyn-camera-toggle",
  "brooklyn-quality-toggle",
  "companion-toggle",
  "avatar-studio",
  "spatial-audio-toggle",
  "field-journal-view",
  "zone-rules"
]);

const CONTROL_HELP_ITEM_IDS = Object.freeze([
  "help-move",
  "help-look",
  "help-sprint",
  "help-interact",
  "help-doorways",
  "help-companion",
  "help-menu",
  "help-escape"
]);

// The collapsible Controls cheat sheet follows the active play mode. Rows are
// plain data so the sheet stays a pure render of [label, keys] pairs.
export const PLAY_MODES = Object.freeze(["walking", "driving", "submarine", "spaceship"]);

export const MODE_CONTROLS = Object.freeze({
  walking: Object.freeze([
    Object.freeze({ label: "Move", keys: "WASD / Arrows" }),
    Object.freeze({ label: "Look around", keys: "Mouse" }),
    Object.freeze({ label: "Move faster", keys: "Shift" }),
    Object.freeze({ label: "Camera", keys: "V (3rd / High / 1st)" }),
    Object.freeze({ label: "Interact", keys: "E" }),
    Object.freeze({ label: "Enter/leave building", keys: "Doorway" }),
    Object.freeze({ label: "Companion", keys: "C" }),
    Object.freeze({ label: "Menu", keys: "M" }),
    Object.freeze({ label: "Close/Intro", keys: "Esc" })
  ]),
  driving: Object.freeze([
    Object.freeze({ label: "Accelerate", keys: "W / Up" }),
    Object.freeze({ label: "Brake / reverse", keys: "S / Down" }),
    Object.freeze({ label: "Steer", keys: "A / D" }),
    Object.freeze({ label: "Camera", keys: "V (3rd / High / 1st)" }),
    Object.freeze({ label: "Step out", keys: "E" }),
    Object.freeze({ label: "Companion", keys: "C" }),
    Object.freeze({ label: "Menu", keys: "M" }),
    Object.freeze({ label: "Close/Intro", keys: "Esc" })
  ]),
  submarine: Object.freeze([
    Object.freeze({ label: "Ascend", keys: "Space / R" }),
    Object.freeze({ label: "Dive", keys: "Shift / Q / Ctrl" }),
    Object.freeze({ label: "Steer", keys: "A / D" }),
    Object.freeze({ label: "Throttle", keys: "W / S" }),
    Object.freeze({ label: "Sonar", keys: "G / P" }),
    Object.freeze({ label: "Light", keys: "L" }),
    Object.freeze({ label: "Camera", keys: "V" }),
    Object.freeze({ label: "Surface/Dock", keys: "E" })
  ]),
  spaceship: Object.freeze([
    Object.freeze({ label: "Throttle", keys: "W / S" }),
    Object.freeze({ label: "Steer", keys: "A / D" }),
    Object.freeze({ label: "Roll", keys: "F / Q" }),
    Object.freeze({ label: "Brake", keys: "Shift / X" }),
    Object.freeze({ label: "Boost", keys: "Space" }),
    Object.freeze({ label: "Camera", keys: "V" }),
    Object.freeze({ label: "Flight mode", keys: "I" }),
    Object.freeze({ label: "Transit", keys: "E" })
  ])
});

export const MODE_LABELS = Object.freeze({
  walking: "Walking",
  driving: "Driving Car",
  submarine: "Piloting Submarine",
  spaceship: "Flying Spaceship"
});

export const MODE_BOARDING_CUES = Object.freeze({
  submarine: "Submarine boarded. Space/R ascend, Shift/Q dive, W/S throttle, A/D steer, G sonar, L light, V camera, E dock.",
  spaceship: "Spaceship boarded. W/S throttle, A/D steer, F/Q roll, Space boost, Shift brake, V camera, I flight mode, E transit."
});

export function getModeControls(mode) {
  return MODE_CONTROLS[mode] || MODE_CONTROLS.walking;
}

const ADVANCED_MENU_SECTIONS = Object.freeze([
  Object.freeze({
    id: "developer-data",
    label: "Developer & Local Data",
    itemIds: Object.freeze(["brooklyn-engine-toggle", "field-journal-export", "field-journal-reset"])
  }),
  Object.freeze({
    id: "media-accessibility",
    label: "Media & Accessibility",
    itemIds: Object.freeze(["media-captions", "media-dubbing", "media-speech-consent", "media-disclosure", "media-reset"])
  }),
  Object.freeze({
    id: "previews-demos",
    label: "Frozen Previews & Demos",
    itemIds: Object.freeze(["home-editor", "education-study", "moderation-safety", "theater-screening"])
  })
]);

function formatCount(count, singular) {
  const value = Number.isFinite(count) ? Math.max(0, Math.trunc(count)) : 0;
  return `${value} ${singular}${value === 1 ? "" : "s"}`;
}

export function createUIPanels({
  dom,
  state,
  moduleRegistry,
  getModuleContext,
  getBrowserStorage,
  actions
}) {
  const {
    canvas,
    shell,
    interactionPrompt,
    newspaperPanel,
    newspaperClose,
    storefrontPanel,
    storefrontClose,
    arcadePanel,
    interactionMessage,
    menuButton,
    cameraButton,
    cameraToggleLabel,
    menuPanel,
    menuClose,
    menuSections,
    connection,
    connectionLabel,
    errorMessage,
    coordinates
  } = dom;

  let mediaPreferences = createDefaultMediaPreferences();
  const journalStorage = createFieldJournalStorage(getBrowserStorage());
  let fieldJournal = journalStorage.load().journal;
  let pendingJournalResetAt = 0;
  let fieldJournalMenuLabel = "";
  let spatialAudioMenuLabel = "";
  let brooklynAudioMenuLabel = "";
  let brooklynCameraMenuLabel = "";
  let brooklynQualityMenuLabel = "";
  let brooklynEngineMenuLabel = "";
  let menuRegistry = createInitialMenuRegistry();
  let menuView = "menu";
  let controlsExpanded = false;
  const registeredTravelIds = new Set();
  const travelDestinations = new Map();

  let interactionTimeout;
  let returnFocus;
  let storefrontReturnFocus = null;
  let menuReturnFocus = null;
  let shouldRelockOnClose = false;
  let currentInteraction = null;
  let currentInteractionKey = "";

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
    connection.classList.add("is-error");
    connectionLabel.textContent = "OFFLINE";
    console.error(message);
  }

  function showInteractionMessage(message) {
    interactionMessage.textContent = message;
    interactionMessage.classList.add("is-visible");
    clearTimeout(interactionTimeout);
    interactionTimeout = setTimeout(() => interactionMessage.classList.remove("is-visible"), 2400);
  }

  // Brief, unobtrusive control cue shown when a vehicle is boarded.
  function showBoardingCue(mode) {
    const cue = MODE_BOARDING_CUES[mode];
    if (cue) showInteractionMessage(cue);
  }

  function isMenuOpen() {
    return !menuPanel.hidden;
  }

  function isAnyOverlayOpen() {
    return (
      isMenuOpen() ||
      actions.isCompanionOpen() ||
      Boolean(actions.isExtensionOverlayOpen?.()) ||
      Boolean(actions.isGridViperOpen?.()) ||
      !newspaperPanel.hidden ||
      !storefrontPanel.hidden ||
      !arcadePanel.hidden ||
      dom.theaterPanel?.hidden === false ||
      dom.avatarPanel?.hidden === false ||
      dom.homeEditorPanel?.hidden === false ||
      dom.educationPanel?.hidden === false ||
      dom.moderationPanel?.hidden === false
    );
  }

  function toggleHudVisibility() {
    shell.classList.toggle("hud-visible");
  }

  // HUD camera toggle: the button mirrors the live Three camera mode. It is
  // written only when the mode actually changes, so the render loop stays free
  // of per-frame DOM churn.
  const CAMERA_MODE_LABELS = { "third-person": "Third-person", overhead: "Overhead", "first-person": "First-person" };
  const CAMERA_MODE_SHORT = { "third-person": "3rd", overhead: "High", "first-person": "1st" };
  let cameraLabelCache = "";
  function syncCameraToggle() {
    const mode = actions.getCameraMode?.() || "third-person";
    const label = CAMERA_MODE_LABELS[mode] || mode;
    const menuLabel = `Camera · ${CAMERA_MODE_SHORT[mode] || label}`;
    if (menuLabel !== brooklynCameraMenuLabel) {
      brooklynCameraMenuLabel = menuLabel;
      try {
        menuRegistry = menuRegistry.replace({
          ...menuRegistry.getItem("brooklyn-camera-toggle"),
          label: menuLabel,
          description: `Current view: ${label}. Press V or tap Ctrl.`
        });
      } catch {}
    }
    if (!cameraButton) return;
    if (label === cameraLabelCache) return;
    cameraLabelCache = label;
    cameraButton.setAttribute?.("aria-label", `Camera: ${label}`);
    if (cameraButton.title !== undefined) cameraButton.title = `Camera: ${label} (V or tap Ctrl)`;
    if (cameraToggleLabel) cameraToggleLabel.textContent = CAMERA_MODE_SHORT[mode] || label;
  }

  function syncBrooklynAudioMenu() {
    const audio = actions.getBrooklynAudio?.();
    const avail = audio ? audio.isAvailable() : false;
    const muted = audio ? audio.isMuted() : true;
    const label = !avail ? "Sound · N/A" : muted ? "Sound · Off" : "Sound · On";
    if (label === brooklynAudioMenuLabel) return;
    brooklynAudioMenuLabel = label;
    try {
      menuRegistry = menuRegistry.replace({
        ...menuRegistry.getItem("brooklyn-audio-toggle"),
        label,
        description: !avail ? "Web Audio unavailable in this browser." : muted ? "Soundscape muted. Press U to unmute." : "Soundscape active. Press U to mute."
      });
    } catch {}
  }

  function syncQualityMenu() {
    const q = actions.getQualityState?.() || { mode: "auto", effectiveTier: "medium" };
    const titleMode = q.mode.charAt(0).toUpperCase() + q.mode.slice(1);
    const label = q.mode === "auto" ? `Quality · Auto (${q.effectiveTier})` : `Quality · ${titleMode}`;
    if (label === brooklynQualityMenuLabel) return;
    brooklynQualityMenuLabel = label;
    try {
      menuRegistry = menuRegistry.replace({
        ...menuRegistry.getItem("brooklyn-quality-toggle"),
        label,
        description: `Active tier: ${q.effectiveTier}. Click to cycle Auto / Low / Medium / High.`
      });
    } catch {}
  }

  function getActiveCanvas() {
    return state.activeEngine === "three" && state.threeCanvas ? state.threeCanvas : canvas;
  }

  function updateCoordinates() {
    if (state.activeEngine === "three" && state.threeEngine) {
      coordinates.textContent = state.threeEngine.getTelemetryText();
      return;
    }
    coordinates.textContent = `X ${state.camera.position[0].toFixed(1)} · Z ${state.camera.position[2].toFixed(1)}`;
  }

  function getPlayMode() {
    if (state.world?.driving?.active) return "driving";
    const environment = state.world?.data?.environment ?? state.world?.environment;
    if (environment === "ocean") return "submarine";
    if (environment === "space") return "spaceship";
    return "walking";
  }

  function getMenuContext() {
    const activeCanvas = getActiveCanvas();
    return {
      worldId: state.world?.data?.id ?? null,
      worldPath: state.currentWorldPath,
      mode: state.world?.mode ?? "exterior",
      playMode: getPlayMode(),
      isPlaying: shell.classList.contains("is-playing"),
      isBrooklynStreet: Boolean(state.world?.data?.street && Array.isArray(state.world?.data?.buildings)),
      companionOpen: actions.isCompanionOpen(),
      menuOpen: isMenuOpen(),
      pointerLocked: document.pointerLockElement === activeCanvas,
      pointerLockAvailable: !state.touchMode && Boolean(activeCanvas.requestPointerLock)
    };
  }

  function registerTravelMenu(worldRegistryIndex) {
    if (!worldRegistryIndex?.ok) return;
    let order = 60;
    for (const world of worldRegistryIndex.worlds) {
      if (isUnrenderedExpansionWorld(world)) continue;
      if (DIGETIC_ONLY_WORLD_IDS.has(world.worldId)) continue;
      const itemId = `travel-${world.worldId
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase()}`;
      if (registeredTravelIds.has(itemId)) continue;
      const item = {
        id: itemId,
        group: "world",
        label: formatWorldDestination(world.worldId, world.realmType).slice(0, 60),
        description: `Travel to ${world.worldId}`.slice(0, 160),
        actionId: itemId,
        order,
        when: context => context.isPlaying && context.worldPath !== world.path
      };
      order += 1;
      try {
        menuRegistry = menuRegistry.register(item);
        registeredTravelIds.add(itemId);
        travelDestinations.set(itemId, world.path);
      } catch (error) {
        console.warn(`Travel menu item ${itemId} was not registered.`, error);
      }
    }
    for (const pkg of worldRegistryIndex.packages || []) {
      if (!pkg?.id || pkg.id === "brooklyn-1984") continue;
      if (DIGETIC_ONLY_WORLD_IDS.has(pkg.id)) continue;
      if (Array.isArray(pkg.legacyWorldIds) && pkg.legacyWorldIds.some(id => DIGETIC_ONLY_WORLD_IDS.has(id))) continue;
      const pkgPath = pkg.packagePath || `packages/${pkg.id}/world.json`;
      const itemId = `travel-pkg-${pkg.id.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`;
      if (registeredTravelIds.has(itemId)) continue;
      const item = {
        id: itemId,
        group: "world",
        label: String(pkg.title || pkg.id).slice(0, 60),
        description: `Travel to ${pkg.title || pkg.id}`.slice(0, 160),
        actionId: itemId,
        order,
        when: context => context.isPlaying && context.worldPath !== pkgPath
      };
      order += 1;
      try {
        menuRegistry = menuRegistry.register(item);
        registeredTravelIds.add(itemId);
        travelDestinations.set(itemId, pkgPath);
      } catch (error) {
        console.warn(`Travel menu item ${itemId} was not registered.`, error);
      }
    }
  }

  // ---- Field journal (local-only) ----
  function recordJournalEntry(kind, targetId, label, detail = "") {
    if (!state.world?.data?.id) return;
    const result = recordFieldJournalEntry(fieldJournal, {
      kind,
      worldId: state.world.data.id,
      targetId,
      label,
      detail,
      atMs: Date.now()
    });
    if (!result.ok || !result.recorded) return;
    fieldJournal = result.journal;
    journalStorage.save(fieldJournal);
  }

  function syncFieldJournalMenu() {
    const summary = getFieldJournalSummary(fieldJournal);
    const label = summary.entries ? `Field Journal · ${summary.entries} logged` : "Field Journal · empty";
    if (label === fieldJournalMenuLabel) return;
    fieldJournalMenuLabel = label;
    const description = summary.total
      ? `${formatCount(summary.worlds, "world")} · ${formatCount(summary.homes, "home")} · ${formatCount(summary.newspapers, "newspaper")} · ${formatCount(summary.props, "prop")}`
      : "Explore, walk in, read, and inspect to fill it.";
    try {
      menuRegistry = menuRegistry.replace({
        ...menuRegistry.getItem("field-journal-view"),
        label: label.slice(0, 60),
        description: description.slice(0, 160)
      });
    } catch {
      // A missing journal entry must never break the menu or the world.
    }
  }

  function syncSpatialAudioMenu() {
    const menuState = actions.getSpatialAudioMenuState?.();
    if (!menuState || typeof menuState.label !== "string") return;
    if (menuState.label === spatialAudioMenuLabel) return;
    spatialAudioMenuLabel = menuState.label;
    try {
      menuRegistry = menuRegistry.replace({
        ...menuRegistry.getItem("spatial-audio-toggle"),
        label: menuState.label.slice(0, 60),
        description: String(menuState.description ?? "").slice(0, 160)
      });
    } catch {
      // A missing audio entry must never break the menu or the world.
    }
  }

  function syncBrooklynEngineMenu() {
    const menuState = actions.getBrooklynEngineMenuState?.();
    if (!menuState || typeof menuState.label !== "string") return;
    if (menuState.label === brooklynEngineMenuLabel) return;
    brooklynEngineMenuLabel = menuState.label;
    try {
      menuRegistry = menuRegistry.replace({
        ...menuRegistry.getItem("brooklyn-engine-toggle"),
        label: menuState.label.slice(0, 60),
        description: String(menuState.description ?? "").slice(0, 160)
      });
    } catch {
      // A missing engine toggle entry must never break the menu or the world.
    }
  }

  function exportFieldJournalDownload() {
    const exported = exportFieldJournalJson(fieldJournal);
    if (!exported.ok) {
      showInteractionMessage("Could not export the field journal.");
      return;
    }
    try {
      const blob = new Blob([exported.json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "mulyon-field-journal.json";
      anchor.style.display = "none";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showInteractionMessage("Field journal exported as mulyon-field-journal.json.");
    } catch (error) {
      showInteractionMessage(`Could not export the field journal: ${error.message}`);
    }
  }

  function requestFieldJournalReset() {
    const summary = getFieldJournalSummary(fieldJournal);
    if (!summary.total) {
      showInteractionMessage("Your field journal is already empty.");
      return;
    }
    const now = Date.now();
    if (now - pendingJournalResetAt <= 8000) {
      pendingJournalResetAt = 0;
      fieldJournal = resetFieldJournal();
      const cleared = journalStorage.reset();
      showInteractionMessage(
        cleared.ok
          ? `Field journal cleared (${summary.entries} entries).`
          : `Field journal cleared for this tab; storage could not be updated: ${cleared.errors[0]}`
      );
    } else {
      pendingJournalResetAt = now;
      showInteractionMessage(`Choose Reset field journal again within 8 seconds to clear ${summary.entries} entries.`);
    }
  }

  function openCompanionFromMenu() {
    if (isMenuOpen()) closeMenu({ restoreFocus: false, relock: false });
    menuButton.focus();
    actions.toggleCompanion();
  }

  function openDialogFromMenu(openAction) {
    if (isMenuOpen()) closeMenu({ restoreFocus: false, relock: false });
    if (typeof menuButton?.focus === "function") menuButton.focus();
    openAction?.({ returnFocus: menuButton });
  }

  function lockMouseFromMenu() {
    shouldRelockOnClose = false;
    closeMenu({ restoreFocus: false, relock: false });
    actions.lockPointer();
  }

  function handleMenuItem(item) {
    if (item.actionId === "toggle-companion") openCompanionFromMenu();
    else if (item.actionId === "lock-mouse") lockMouseFromMenu();
    else if (item.actionId === "show-zone-rules") {
      closeMenu({ restoreFocus: false, relock: false });
      showInteractionMessage(
        state.world?.currentZone ? describeZoneResolution(state.world.currentZone) : "No zone rules are active here."
      );
    } else if (travelDestinations.has(item.actionId)) {
      actions.travelThroughMenu(travelDestinations.get(item.actionId));
    } else if (item.actionId === "field-journal-view") {
      const summary = getFieldJournalSummary(fieldJournal);
      showInteractionMessage(summary.total
        ? `${formatCount(summary.worlds, "world")} · ${formatCount(summary.homes, "home")} · ${formatCount(summary.newspapers, "newspaper")} · ${formatCount(summary.props, "prop")} · ${summary.entries} logged visits`
        : "Field Journal is empty. Explore a world, walk into a home, read a newspaper, or inspect a prop to begin.");
    } else if (item.actionId === "field-journal-export") {
      exportFieldJournalDownload();
    } else if (item.actionId === "field-journal-reset") {
      requestFieldJournalReset();
    } else if (item.actionId === "media-captions") {
      mediaPreferences = updateMediaPreferences(mediaPreferences, {
        captions: cycleValue(MEDIA_CAPTION_MODES, mediaPreferences.captions)
      });
      showInteractionMessage(describeMediaPreferences(mediaPreferences));
    } else if (item.actionId === "media-dubbing") {
      mediaPreferences = updateMediaPreferences(mediaPreferences, {
        dubbing: cycleValue(MEDIA_DUBBING_MODES, mediaPreferences.dubbing)
      });
      showInteractionMessage(describeMediaPreferences(mediaPreferences));
    } else if (item.actionId === "media-speech-consent") {
      mediaPreferences = updateMediaPreferences(mediaPreferences, {
        speechSynthesisConsent: !mediaPreferences.speechSynthesisConsent
      });
      showInteractionMessage(describeMediaPreferences(mediaPreferences));
    } else if (item.actionId === "media-disclosure") {
      mediaPreferences = updateMediaPreferences(mediaPreferences, {
        disclosureLevel: cycleValue(MEDIA_DISCLOSURE_LEVELS, mediaPreferences.disclosureLevel)
      });
      showInteractionMessage(describeMediaPreferences(mediaPreferences));
    } else if (item.actionId === "media-reset") {
      mediaPreferences = resetMediaPreferences();
      showInteractionMessage(describeMediaPreferences(mediaPreferences));
    } else if (item.actionId === "toggle-brooklyn-audio") {
      actions.toggleBrooklynAudio?.();
      syncBrooklynAudioMenu();
      if (isMenuOpen()) {
        renderMenu();
        focusMenuElement(`[data-menu-item-id="${item.id}"]`);
      }
    } else if (item.actionId === "cycle-camera-mode") {
      actions.cycleCameraMode?.();
      syncCameraToggle();
      if (isMenuOpen()) {
        renderMenu();
        focusMenuElement(`[data-menu-item-id="${item.id}"]`);
      }
    } else if (item.actionId === "cycle-quality-tier") {
      actions.cycleQualityMode?.();
      syncQualityMenu();
      if (isMenuOpen()) {
        renderMenu();
        focusMenuElement(`[data-menu-item-id="${item.id}"]`);
      }
    } else if (item.actionId === "toggle-spatial-audio") {
      const message = actions.toggleSpatialAudio?.();
      if (typeof message === "string") showInteractionMessage(message);
      syncSpatialAudioMenu();
      if (isMenuOpen()) {
        renderMenu();
        focusMenuElement(`[data-menu-item-id="${item.id}"]`);
      }
    } else if (item.actionId === "toggle-brooklyn-engine") {
      closeMenu({ restoreFocus: false, relock: false });
      Promise.resolve(actions.toggleBrooklynEngine?.()).then(() => {
        syncBrooklynEngineMenu();
      });
    } else if (item.actionId === "open-avatar-panel") {
      openDialogFromMenu(actions.openAvatarPanel);
    } else if (item.actionId === "open-home-editor-panel") {
      openDialogFromMenu(actions.openHomeEditorPanel);
    } else if (item.actionId === "open-education-panel") {
      openDialogFromMenu(actions.openEducationPanel);
    } else if (item.actionId === "open-moderation-panel") {
      openDialogFromMenu(actions.openModerationPanel);
    } else if (item.actionId === "open-theater-panel") {
      openDialogFromMenu(actions.openTheaterPanel);
    } else if (item.actionId === "open-launcher-hub") {
      closeMenu({ restoreFocus: false, relock: false });
      window.location.assign(getLauncherHubHref(document.baseURI, window.location?.search || ""));
    } else if (item.actionId === "open-arcade-hub") {
      closeMenu({ restoreFocus: false, relock: false });
      window.location.assign(getArcadeHubHref(document.baseURI, window.location?.search || ""));
    }
  }

  function getVisibleMenuItems() {
    const visible = new Map();
    for (const section of menuRegistry.getMenuSections(getMenuContext())) {
      for (const item of section.items) visible.set(item.id, item);
    }
    return visible;
  }

  function createMenuEntry(item) {
    if (!item.actionId) {
      const row = document.createElement("div");
      row.className = "menu-row";
      const label = document.createElement("span");
      label.textContent = item.label;
      row.append(label);
      if (item.hint) {
        const hint = document.createElement("kbd");
        hint.textContent = item.hint;
        row.append(hint);
      }
      return row;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "menu-item";
    button.dataset.menuItemId = item.id;
    const copy = document.createElement("span");
    copy.className = "menu-item-copy";
    const label = document.createElement("span");
    label.textContent = item.label;
    copy.append(label);
    if (item.description) {
      const description = document.createElement("span");
      description.className = "menu-item-description";
      description.textContent = item.description;
      copy.append(description);
    }
    button.append(copy);
    if (item.hint) {
      const hint = document.createElement("kbd");
      hint.textContent = item.hint;
      button.append(hint);
    }
    button.addEventListener("click", () => handleMenuItem(item));
    return button;
  }

  function appendMenuSection(label, items) {
    if (!items.length) return null;
    const group = document.createElement("section");
    group.className = "menu-section";
    if (label) {
      const heading = document.createElement("h3");
      heading.textContent = label;
      group.append(heading);
    }
    const list = document.createElement("div");
    list.className = "menu-items";
    for (const item of items) list.append(createMenuEntry(item));
    group.append(list);
    menuSections.append(group);
    return group;
  }

  function appendUtilityButton(list, { id, label, description, indicator, onActivate }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "menu-item";
    button.id = id;
    const copy = document.createElement("span");
    copy.className = "menu-item-copy";
    const labelElement = document.createElement("span");
    labelElement.textContent = label;
    copy.append(labelElement);
    if (description) {
      const descriptionElement = document.createElement("span");
      descriptionElement.className = "menu-item-description";
      descriptionElement.textContent = description;
      copy.append(descriptionElement);
    }
    const indicatorElement = document.createElement("span");
    indicatorElement.className = "menu-item-indicator";
    indicatorElement.setAttribute("aria-hidden", "true");
    indicatorElement.textContent = indicator;
    button.append(copy, indicatorElement);
    button.addEventListener("click", () => onActivate({ button, indicator: indicatorElement }));
    list.append(button);
    return button;
  }

  function focusMenuElement(selector) {
    const target = menuSections.querySelector?.(selector);
    if (target && typeof target.focus === "function") target.focus();
  }

  function renderMainMenuView(visible) {
    appendMenuSection("", MAIN_MENU_ITEM_IDS.map(id => visible.get(id)).filter(Boolean));
    appendMenuSection(
      "Travel",
      [...visible.values()].filter(item => item.id.startsWith("travel-"))
    );

    const utility = document.createElement("section");
    utility.className = "menu-section menu-section--utility";
    const list = document.createElement("div");
    list.className = "menu-items";

    const controlsPanel = document.createElement("div");
    controlsPanel.className = "menu-controls";
    controlsPanel.id = "menu-controls";
    controlsPanel.hidden = !controlsExpanded;
    const playMode = getPlayMode();
    for (const control of getModeControls(playMode)) {
      const row = document.createElement("div");
      row.className = "menu-control";
      const label = document.createElement("span");
      label.textContent = control.label;
      row.append(label);
      if (control.keys) {
        const hint = document.createElement("kbd");
        hint.textContent = control.keys;
        row.append(hint);
      }
      controlsPanel.append(row);
    }

    const controlsButton = appendUtilityButton(list, {
      id: "menu-controls-toggle",
      label: "Controls",
      description: `Keybind cheat sheet · ${MODE_LABELS[playMode]}.`,
      indicator: controlsExpanded ? "▾" : "▸",
      onActivate: ({ button, indicator }) => {
        controlsExpanded = !controlsExpanded;
        button.setAttribute("aria-expanded", String(controlsExpanded));
        indicator.textContent = controlsExpanded ? "▾" : "▸";
        controlsPanel.hidden = !controlsExpanded;
      }
    });
    controlsButton.setAttribute("aria-expanded", String(controlsExpanded));
    controlsButton.setAttribute("aria-controls", "menu-controls");
    list.append(controlsPanel);

    appendUtilityButton(list, {
      id: "menu-advanced-open",
      label: "Advanced",
      description: "Developer, media, and preview tools.",
      indicator: "›",
      onActivate: () => {
        menuView = "advanced";
        renderMenu();
        focusMenuElement("#menu-advanced-back");
      }
    });

    utility.append(list);
    menuSections.append(utility);
  }

  function renderAdvancedMenuView(visible) {
    const header = document.createElement("div");
    header.className = "menu-view-header";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "menu-back";
    back.id = "menu-advanced-back";
    back.textContent = "← Back";
    back.addEventListener("click", () => {
      menuView = "menu";
      renderMenu();
      focusMenuElement("#menu-advanced-open");
    });
    const title = document.createElement("h3");
    title.textContent = "Advanced";
    header.append(back, title);
    menuSections.append(header);

    for (const section of ADVANCED_MENU_SECTIONS) {
      appendMenuSection(
        section.label,
        section.itemIds.map(id => visible.get(id)).filter(Boolean)
      );
    }
  }

  function renderMenu() {
    syncFieldJournalMenu();
    syncBrooklynAudioMenu();
    syncCameraToggle();
    syncQualityMenu();
    syncSpatialAudioMenu();
    syncBrooklynEngineMenu();
    const visible = getVisibleMenuItems();
    menuSections.replaceChildren();
    if (menuView === "advanced") renderAdvancedMenuView(visible);
    else renderMainMenuView(visible);
  }

  function openMenu() {
    if (isMenuOpen()) return;
    if (!newspaperPanel.hidden) closeNewspaper(false);
    if (!storefrontPanel.hidden) closeStorefrontCard(false);
    if (!arcadePanel.hidden) actions.closeArcadePanel();
    if (actions.isCompanionOpen()) actions.closeCompanion(false);
    const activeCanvas = getActiveCanvas();
    shouldRelockOnClose = document.pointerLockElement === activeCanvas;
    menuReturnFocus = document.activeElement;
    menuView = "menu";
    controlsExpanded = false;
    renderMenu();
    menuPanel.hidden = false;
    menuButton.setAttribute("aria-expanded", "true");
    moduleRegistry.notifyOverlayOpen("menu", getModuleContext());
    state.keys.clear();
    state.dragging = false;
    if (document.pointerLockElement === activeCanvas) document.exitPointerLock();
    const firstItem = menuSections.querySelector("button");
    (firstItem || menuClose).focus();
    actions.updateResumeLook();
  }

  function closeMenu({ restoreFocus = true, relock = true } = {}) {
    if (!isMenuOpen()) return;
    const relockNow =
      relock &&
      shouldRelockOnClose &&
      newspaperPanel.hidden &&
      storefrontPanel.hidden &&
      arcadePanel.hidden &&
      !actions.isCompanionOpen();
    menuPanel.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
    moduleRegistry.notifyOverlayClose("menu", getModuleContext());
    if (restoreFocus) {
      const target =
        menuReturnFocus instanceof HTMLElement && menuReturnFocus.isConnected && menuReturnFocus.offsetParent !== null
          ? menuReturnFocus
          : menuButton;
      target.focus();
    }
    menuReturnFocus = null;
    shouldRelockOnClose = false;
    if (relockNow && actions.lockPointer()) return;
    actions.updateResumeLook();
  }

  function toggleMenu() {
    if (isMenuOpen()) closeMenu();
    else openMenu();
  }

  // ---- Single contextual interaction prompt ----
  // Any system can offer the slot with { id, label, keyHint, onTrigger }; the
  // nearest eligible source wins. world-interactions.js/prop-inspector.js can
  // plug in later by mapping their resolved anchor to this shape.
  function setInteractionPrompt(action) {
    const key = action ? `${action.id}|${action.label}|${action.keyHint}` : "";
    if (key === currentInteractionKey) return;
    currentInteraction = action;
    currentInteractionKey = key;
    interactionPrompt.replaceChildren();
    if (!action) {
      interactionPrompt.hidden = true;
      return;
    }
    const label = document.createElement("span");
    label.textContent = action.label;
    interactionPrompt.append(label);
    if (action.keyHint) {
      const hint = document.createElement("kbd");
      hint.textContent = action.keyHint;
      interactionPrompt.append(hint);
    }
    interactionPrompt.hidden = false;
  }

  function getCurrentInteraction() {
    return currentInteraction;
  }

  // ---- Read-only storefront window card ----
  function openStorefrontCard(sign) {
    if (actions.isCompanionOpen()) actions.closeCompanion();
    const result = buildStorefrontCard({
      storefrontId: sign.storefrontId,
      name: sign.name,
      schedule: sign.schedule ?? null,
      nowMs: Date.now()
    });
    if (!result.ok) {
      showInteractionMessage(result.errors[0]);
      return;
    }
    const card = result.card;
    document.querySelector("#storefront-title").textContent = card.title;
    const badge = document.querySelector("#storefront-badge");
    badge.textContent = card.badge;
    badge.dataset.state = card.state;
    document.querySelector("#storefront-status").textContent = card.statusLine;
    document.querySelector("#storefront-next").textContent = card.nextChangeLine;
    document.querySelector("#storefront-board").textContent = card.boardTitle;
    const list = document.querySelector("#storefront-items");
    list.replaceChildren();
    for (const item of card.items) {
      const row = document.createElement("li");
      row.className = "storefront-item";
      const label = document.createElement("span");
      label.className = "storefront-item-label";
      label.textContent = item.label;
      if (item.note) {
        const note = document.createElement("span");
        note.className = "storefront-item-note";
        note.textContent = item.note;
        label.append(" ", note);
      }
      const price = document.createElement("span");
      price.className = "storefront-item-price";
      price.textContent = item.price;
      row.append(label, price);
      list.append(row);
    }
    if (!card.items.length) {
      const empty = document.createElement("li");
      empty.className = "storefront-empty";
      empty.textContent = "The window is bare today; ask at the counter.";
      list.append(empty);
    }
    document.querySelector("#storefront-footer").textContent = card.footer;
    state.keys.clear();
    state.dragging = false;
    storefrontReturnFocus = document.activeElement;
    storefrontPanel.hidden = false;
    moduleRegistry.notifyOverlayOpen("storefront", getModuleContext());
    storefrontClose.focus();
  }

  function closeStorefrontCard(restoreFocus = true) {
    if (storefrontPanel.hidden) return;
    storefrontPanel.hidden = true;
    moduleRegistry.notifyOverlayClose("storefront", getModuleContext());
    if (restoreFocus !== false && storefrontReturnFocus instanceof HTMLElement) storefrontReturnFocus.focus();
    storefrontReturnFocus = null;
  }

  // ---- Newsstand card ----
  function openNewspaper() {
    if (actions.isCompanionOpen()) actions.closeCompanion();
    state.keys.clear();
    state.dragging = false;
    const paper = state.world.newspaper;
    recordJournalEntry("newspaper", "newspaper", paper.masthead, paper.headline);
    document.querySelector("#paper-date").textContent = paper.date;
    document.querySelector("#paper-masthead").textContent = paper.masthead;
    document.querySelector("#paper-kicker").textContent = paper.kicker;
    document.querySelector("#paper-headline").textContent = paper.headline;
    document.querySelector("#paper-deck").textContent = paper.deck;
    document.querySelector("#paper-fiction-note").textContent = paper.fictionNote;
    const columns = document.querySelector("#paper-columns");
    columns.replaceChildren();
    for (const story of paper.stories) {
      const article = document.createElement("article");
      article.className = "paper-story";
      const headline = document.createElement("strong");
      headline.textContent = story.title;
      const copy = document.createElement("span");
      copy.textContent = story.text;
      article.append(headline, copy);
      columns.append(article);
    }
    returnFocus = document.activeElement;
    newspaperPanel.hidden = false;
    moduleRegistry.notifyOverlayOpen("newspaper", getModuleContext());
    newspaperClose.focus();
  }

  function closeNewspaper(restoreFocus = true) {
    newspaperPanel.hidden = true;
    moduleRegistry.notifyOverlayClose("newspaper", getModuleContext());
    if (restoreFocus !== false && returnFocus instanceof HTMLElement) returnFocus.focus();
  }

  function bindEvents() {
    if (typeof document !== "undefined" && typeof window !== "undefined" && window.location?.search) {
      const brandLink = document.querySelector?.(".topbar .brand[href]");
      const currentHref = brandLink?.getAttribute?.("href");
      if (currentHref) {
        brandLink.setAttribute("href", preserveRuntimeQueryParams(currentHref, window.location.search, HUB_NAV_RUNTIME_QUERY_KEYS));
      }
    }
    menuButton.addEventListener("click", toggleMenu);
    cameraButton?.addEventListener("click", () => {
      if (isAnyOverlayOpen()) return;
      actions.cycleCameraMode?.();
      syncCameraToggle();
    });
    menuClose.addEventListener("click", () => closeMenu());
    interactionPrompt.addEventListener("click", () => currentInteraction?.onTrigger());
    newspaperClose.addEventListener("click", () => closeNewspaper());
    storefrontClose.addEventListener("click", () => closeStorefrontCard());
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const dialogs = typeof document.querySelectorAll === "function"
        ? document.querySelectorAll('[role="dialog"][aria-modal="true"]')
        : [];
      for (const dialog of dialogs) {
        if (dialog && !dialog.hidden) {
          trapDialogTabFocus(event, dialog);
          return;
        }
      }
    });
  }

  return {
    showError,
    showInteractionMessage,
    showBoardingCue,
    getPlayMode,
    isMenuOpen,
    isAnyOverlayOpen,
    toggleHudVisibility,
    syncCameraToggle,
    syncQualityMenu,
    updateCoordinates,
    registerTravelMenu,
    recordJournalEntry,
    openCompanionFromMenu,
    openMenu,
    closeMenu,
    toggleMenu,
    setInteractionPrompt,
    getCurrentInteraction,
    openStorefrontCard,
    closeStorefrontCard,
    openNewspaper,
    closeNewspaper,
    bindEvents
  };
}
