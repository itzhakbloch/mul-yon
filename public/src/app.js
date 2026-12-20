import { stepPatrolStates } from "./patrol.js";
import { adaptCompanionContext } from "./companion-context.js";
import { createWorldRenderer } from "./world-renderer.js";
import { createCompanionUI } from "./companion-ui.js";
import { createMenuRegistry } from "./ui-menu.js";
import { createCarState, stepCarState } from "./car-controller.js";
import { describeZoneResolution, resolveWorldZone } from "./zone-rules.js";
import { resolveWorldRegistry, validateWorldPortals } from "./world-registry.js";
import { validateWorldDocument } from "./world-validator.js";
import { createModuleRegistry } from "./module-registry.js";
import { resolvePropInspection } from "./prop-inspector.js";
import { stepInspectRotation } from "./inspect-rotation.js";
import { clampStick } from "./semantic-input.js";
import {
  createFieldJournalStorage,
  exportFieldJournalJson,
  getFieldJournalSummary,
  recordFieldJournalEntry,
  resetFieldJournal
} from "./field-journal.js";
import {
  acceptSparringConsent,
  consumeSparringRespawn,
  createSparringRingState,
  declineSparringConsent,
  describeSparringRing,
  forfeitSparringRing,
  getSparringRingPrompt,
  stepSparringRing
} from "./sparring-ring.js";
import {
  MEDIA_CAPTION_MODES,
  MEDIA_DISCLOSURE_LEVELS,
  MEDIA_DUBBING_MODES,
  createDefaultMediaPreferences,
  describeMediaPreferences,
  resetMediaPreferences,
  updateMediaPreferences
} from "./media-preferences.js";
import {
  beginLookPointer,
  beginMovePointer,
  endTouchPointer,
  getJoystickThumbOffset,
  getJoystickVector,
  getLookJoystickRates,
  getLookJoystickThumbOffset,
  moveTouchPointer,
  resetTouchControls,
  stepLookAngles
} from "./mobile-controls.js";
import { buildStorefrontCard } from "./storefront-catalog.js";
import { findNearbyTalkTarget, getNpcGreeting } from "./npc-greetings.js";
import {
  createArcadeSession,
  exitArcadeSession,
  getArcadeSessionLeaderboard,
  getWorldArcadeRegistry,
  pauseArcadeSession,
  queueArcadeDirection,
  restartArcadeSession,
  resumeArcadeSession,
  startArcadeSession,
  stepArcadeSession
} from "./arcade-session.js";
import { getArcadeCabinet, parseArcadeScoreStore, serializeArcadeScoreStore } from "./arcade-cabinets.js";
import {
  DEFAULT_PORTAL_LATCH_CLEARANCE,
  armTransitionGuard,
  createTransitionGuardState,
  getHomeExteriorExitPose,
  getHomeInteriorSpawnPose,
  isTransitionAllowed,
  stepTransitionGuard
} from "./door-transitions.js";

const canvas = document.querySelector("#world");
const shell = document.querySelector(".world-shell");
const welcomeCard = document.querySelector("#welcome-card");
const enterButton = document.querySelector("#enter-button");
const interactionPrompt = document.querySelector("#interaction-prompt");
const newspaperPanel = document.querySelector("#newspaper-panel");
const newspaperClose = document.querySelector("#newspaper-close");
const storefrontPanel = document.querySelector("#storefront-panel");
const storefrontClose = document.querySelector("#storefront-close");
const arcadePanel = document.querySelector("#arcade-panel");
const arcadeCanvas = document.querySelector("#arcade-canvas");
const arcadeClose = document.querySelector("#arcade-exit");
const arcadeStatus = document.querySelector("#arcade-status");
const arcadeScore = document.querySelector("#arcade-score");
const arcadeBalance = document.querySelector("#arcade-balance");
const arcadeLeaderboard = document.querySelector("#arcade-leaderboard");
const arcadePause = document.querySelector("#arcade-pause");
const arcadeRestart = document.querySelector("#arcade-restart");
const arcadeContext = arcadeCanvas.getContext("2d");
const interactionMessage = document.querySelector("#interaction-message");
const menuButton = document.querySelector("#menu-button");
const resumeLookButton = document.querySelector("#resume-look-button");
const menuPanel = document.querySelector("#menu-panel");
const menuClose = document.querySelector("#menu-close");
const menuSections = document.querySelector("#menu-sections");
const worldLabels = document.querySelector("#world-labels");
const connection = document.querySelector(".connection");
const connectionLabel = document.querySelector("#connection-label");
const timeOfDayLabel = document.querySelector("#time-of-day");
const errorMessage = document.querySelector("#error-message");
const worldName = document.querySelector("#world-name");
const coordinates = document.querySelector("#world-coordinates");
const touchControls = document.querySelector("#touch-controls");
const touchStick = document.querySelector("#touch-stick");
const touchStickThumb = document.querySelector("#touch-stick-thumb");
const touchLookStick = document.querySelector("#touch-look-stick");
const touchLookThumb = document.querySelector("#touch-look-thumb");

const renderer = createWorldRenderer({ canvas, shell, worldLabels, timeOfDayLabel });

const camera = {
  position: [0, 1.65, 8],
  yaw: 0,
  pitch: 0,
  velocity: [0, 0, 0]
};
const keys = new Set();
let world;
const WORLD_ROOT = "worlds/";
let worldRegistry = null;
let worldRegistryIndex = null;
let worldRegistryManifests = [];
let currentWorldPath = "";
const registeredTravelIds = new Set();
const travelDestinations = new Map();
let mediaPreferences = createDefaultMediaPreferences();
function getBrowserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const journalStorage = createFieldJournalStorage(getBrowserStorage());
let fieldJournal = journalStorage.load().journal;
let pendingJournalResetAt = 0;
let fieldJournalMenuLabel = "";
let sparringRing = createSparringRingState();
const moduleRegistry = createModuleRegistry({
  onError: ({ moduleId, hook, error }) => console.warn(`Module ${moduleId} (${hook}) failed:`, error)
});
moduleRegistry.registerCameraRig({ id: "builtin-first-person", mode: "first-person", label: "First-person camera" });
moduleRegistry.setActiveCameraRig("builtin-first-person", {});
moduleRegistry.registerVehicleController({ id: "builtin-walk", mode: "walk", label: "Walk on foot" });
moduleRegistry.registerVehicleController({ id: "builtin-car", mode: "car", label: "Drivable sedan" });
moduleRegistry.setActiveVehicleController("builtin-walk", {});
function getModuleContext() {
  return {
    world,
    camera,
    mode: world?.mode ?? "exterior",
    currentWorldPath,
    activeOverlays: moduleRegistry.getActiveOverlays()
  };
}
const ARCADE_STORE_KEY = "mulyon.arcade.store.v1";
let arcadeSession = null;
let arcadeDirty = false;
let arcadeReturnFocus = null;
let previousFrame = 0;
let dragging = false;
let hadPointerLock = false;
let previousPointer = [0, 0];
let interactionTimeout;
let returnFocus;
let storefrontReturnFocus = null;
let menuReturnFocus = null;
let shouldRelockOnClose = false;
let resumeLookVisible = false;
let touchState = resetTouchControls();
let touchMode = false;
let touchControlsVisible = false;
let transitionGuard = createTransitionGuardState();
const coarsePointerQuery = typeof window.matchMedia === "function" ? window.matchMedia("(pointer: coarse)") : null;

function showError(message) {
  errorMessage.textContent = message;
  errorMessage.hidden = false;
  connection.classList.add("is-error");
  connectionLabel.textContent = "OFFLINE";
  console.error(message);
}

function worldRootUrl() {
  // Relative to the document so GitHub Pages subpath deployments keep working.
  return new URL(WORLD_ROOT, document.baseURI);
}

function worldUrl(relativePath) {
  const normalized = String(relativePath).replace(/^\/+/, "").replace(/^worlds\//, "");
  return new URL(normalized, worldRootUrl());
}

async function loadWorldRegistry() {
  if (worldRegistry && worldRegistryIndex) return worldRegistry;
  const response = await fetch(worldUrl("registry.json"));
  if (!response.ok) throw new Error(`Could not load world registry (${response.status}).`);
  const data = await response.json();
  if (!data || data.version !== 1 || typeof data.aliases !== "object" || data.aliases === null) {
    throw new Error("World registry is invalid.");
  }
  worldRegistry = data;
  try {
    const manifests = [];
    for (const reference of data.manifests ?? []) {
      const manifestResponse = await fetch(worldUrl(reference.path));
      if (!manifestResponse.ok) {
        throw new Error(`Could not load realm manifest ${reference.path} (${manifestResponse.status}).`);
      }
      manifests.push({ path: reference.path, manifest: await manifestResponse.json() });
    }
    worldRegistryManifests = manifests;
    worldRegistryIndex = resolveWorldRegistry({ registry: data, manifests });
    if (!worldRegistryIndex.ok) console.warn("World registry index:", worldRegistryIndex.errors[0]);
    registerTravelMenu();
  } catch (error) {
    console.warn("World registry index unavailable.", error);
  }
  return data;
}

function formatWorldDestination(worldId, realmType) {
  const tail = String(worldId)
    .split(":")
    .slice(-3)
    .map(part => part.replace(/-/g, " "))
    .join(" · ");
  return `${realmType} · ${tail}`;
}

function registerTravelMenu() {
  if (!worldRegistryIndex?.ok) return;
  let order = 60;
  for (const world of worldRegistryIndex.worlds) {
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
}

function travelThroughMenu(path) {
  if (world?.driving?.active) {
    showInteractionMessage("Step out of the car before traveling.");
    return;
  }
  if (world?.inspect?.active) endPropInspect();
  closeMenu({ restoreFocus: false, relock: false });
  transitionThroughPortal({ id: "menu-travel", label: "your destination", targetWorld: path });
}

function validateLoadedPortals(data) {
  if (!worldRegistryIndex?.ok) return;
  const targetRealmTypes = {};
  for (const entry of worldRegistryIndex.worlds) targetRealmTypes[entry.path] = entry.realmType;
  const current = worldRegistryIndex.worlds.find(entry => entry.path === currentWorldPath);
  const errors = validateWorldPortals(data.portals ?? [], {
    realmType: current?.realmType ?? "",
    targetRealmTypes
  });
  if (errors.length) {
    console.warn("Portal validation:", errors);
    showInteractionMessage(`Portal warning: ${errors[0]}`);
  }
}

function resolveWorldReference(reference) {
  if (!worldRegistry) throw new Error("World registry is not loaded.");
  if (typeof reference !== "string" || reference.trim() === "") throw new Error("World reference is missing.");
  const ref = reference.trim();
  const alias = Object.prototype.hasOwnProperty.call(worldRegistry.aliases, ref) ? worldRegistry.aliases[ref] : null;
  const relativePath = typeof alias === "string" ? alias : ref;
  const normalized = relativePath.replace(/^\/+/, "").replace(/^worlds\//, "");
  if (!normalized.endsWith(".json")) {
    throw new Error(`World reference "${ref}" must resolve to a JSON world file.`);
  }
  return normalized;
}

function resolveWorldUrl(reference) {
  const target = worldUrl(resolveWorldReference(reference));
  if (!target.href.startsWith(worldRootUrl().href)) {
    throw new Error("World references must stay inside the worlds directory.");
  }
  return target;
}

function isTypingTarget(target) {
  const tag = target?.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target?.isContentEditable);
}

// ---- Menu registry and drawer ----
// Only real, working entries are registered today. Future modules can register
// their own items (see public/src/ui-menu.js) and map their actionId here.
let menuRegistry = createMenuRegistry([
  { id: "help-move", group: "help", label: "Move", hint: "WASD / Arrows", order: 10 },
  { id: "help-look", group: "help", label: "Look around", hint: "Mouse", order: 20 },
  { id: "help-sprint", group: "help", label: "Move faster", hint: "Shift", order: 30 },
  { id: "help-interact", group: "help", label: "Interact with something nearby", hint: "E", order: 40 },
  { id: "help-doorways", group: "help", label: "Enter or leave a building", hint: "Walk through the doorway", order: 50 },
  { id: "help-companion", group: "help", label: "Open your companion", hint: "C", order: 60 },
  { id: "help-menu", group: "help", label: "Open or close this menu", hint: "M", order: 70 },
  { id: "help-escape", group: "help", label: "Close a panel or return to the intro", hint: "Esc", order: 80 },
  {
    id: "companion-toggle",
    group: "world",
    label: "Companion",
    description: "Chat, memory, accessibility, and the practice ledger.",
    hint: "C",
    actionId: "toggle-companion",
    order: 10
  },
  {
    id: "pointer-lock",
    group: "world",
    label: "Lock mouse (Resume look)",
    description: "Close the menu and restore mouse look right away.",
    actionId: "lock-mouse",
    order: 20,
    when: context => context.pointerLockAvailable
  },
  {
    id: "pointer-free",
    group: "world",
    label: "Keep cursor free",
    description: "Close the menu without locking the mouse.",
    actionId: "keep-cursor-free",
    order: 30,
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
  { id: "media-reset", group: "world", label: "Reset media preferences", description: "Restore media preference defaults.", actionId: "media-reset", order: 74 }
]);

function isMenuOpen() {
  return !menuPanel.hidden;
}

function getMenuContext() {
  return {
    worldId: world?.data?.id ?? null,
    worldPath: currentWorldPath,
    mode: world?.mode ?? "exterior",
    isPlaying: shell.classList.contains("is-playing"),
    companionOpen: companionUI?.isOpen?.() ?? false,
    menuOpen: isMenuOpen(),
    pointerLocked: document.pointerLockElement === canvas,
    pointerLockAvailable: !touchMode && Boolean(canvas.requestPointerLock)
  };
}

function openCompanionFromMenu() {
  if (isMenuOpen()) closeMenu({ restoreFocus: false, relock: false });
  menuButton.focus();
  companionUI.toggle();
}

function cycleValue(values, current) {
  const index = values.indexOf(current);
  return values[(index + 1) % values.length];
}

// ---- Field journal (local-only) ----
function recordJournalEntry(kind, targetId, label, detail = "") {
  if (!world?.data?.id) return;
  const result = recordFieldJournalEntry(fieldJournal, {
    kind,
    worldId: world.data.id,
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
    ? `${summary.worlds} worlds · ${summary.homes} homes · ${summary.newspapers} newspapers · ${summary.props} props`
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

function handleMenuItem(item) {
  if (item.actionId === "toggle-companion") openCompanionFromMenu();
  else if (item.actionId === "lock-mouse") lockMouseFromMenu();
  else if (item.actionId === "keep-cursor-free") {
    shouldRelockOnClose = false;
    closeMenu();
  } else if (item.actionId === "show-zone-rules") {
    closeMenu({ restoreFocus: false, relock: false });
    showInteractionMessage(
      world?.currentZone ? describeZoneResolution(world.currentZone) : "No zone rules are active here."
    );
  } else if (travelDestinations.has(item.actionId)) {
    travelThroughMenu(travelDestinations.get(item.actionId));
  } else if (item.actionId === "field-journal-view") {
    const summary = getFieldJournalSummary(fieldJournal);
    showInteractionMessage(summary.total
      ? `${summary.worlds} worlds · ${summary.homes} homes · ${summary.newspapers} newspapers · ${summary.props} props · ${summary.entries} logged visits`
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
  }
}

// Re-lock helper. Must be called synchronously from a user gesture (click/keydown).
function lockPointer() {
  if (touchMode || !canvas.requestPointerLock) return false;
  if (isMenuOpen() || companionUI.isOpen() || !newspaperPanel.hidden || !storefrontPanel.hidden || !arcadePanel.hidden) return false;
  if (!shell.classList.contains("is-playing")) {
    shell.classList.add("is-playing");
    welcomeCard.classList.add("is-hidden");
  }
  canvas.focus();
  if (document.pointerLockElement === canvas) return true;
  try {
    const result = canvas.requestPointerLock();
    if (result && typeof result.catch === "function") {
      result.catch(handlePointerLockBlocked);
    }
  } catch {
    handlePointerLockBlocked();
    return false;
  }
  return true;
}

function handlePointerLockBlocked() {
  showInteractionMessage("Mouse lock was blocked. Use Resume look to try again.");
  updateResumeLook();
  if (!resumeLookButton.hidden) resumeLookButton.focus();
}

function updateResumeLook() {
  const visible = Boolean(
    !touchMode &&
    !world?.inspect?.active &&
    canvas.requestPointerLock &&
    shell.classList.contains("is-playing") &&
    document.pointerLockElement !== canvas &&
    !isMenuOpen() &&
    !companionUI.isOpen() &&
    newspaperPanel.hidden &&
    storefrontPanel.hidden &&
    arcadePanel.hidden
  );
  if (visible === resumeLookVisible) return;
  resumeLookVisible = visible;
  resumeLookButton.hidden = !visible;
}

function lockMouseFromMenu() {
  shouldRelockOnClose = false;
  closeMenu({ restoreFocus: false, relock: false });
  lockPointer();
}

document.addEventListener("pointerlockerror", handlePointerLockBlocked);

resumeLookButton.addEventListener("click", () => {
  if (!lockPointer()) updateResumeLook();
});

function renderMenu() {
  syncFieldJournalMenu();
  const sections = menuRegistry.getMenuSections(getMenuContext());
  menuSections.replaceChildren();
  for (const section of sections) {
    const group = document.createElement("section");
    group.className = "menu-section";
    const heading = document.createElement("h3");
    heading.textContent = section.label;
    group.append(heading);
    const list = document.createElement("div");
    list.className = "menu-items";
    for (const item of section.items) {
      if (item.actionId) {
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
        list.append(button);
      } else {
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
        list.append(row);
      }
    }
    group.append(list);
    menuSections.append(group);
  }
}

function openMenu() {
  if (isMenuOpen()) return;
  if (!newspaperPanel.hidden) closeNewspaper(false);
  if (!storefrontPanel.hidden) closeStorefrontCard(false);
  if (!arcadePanel.hidden) closeArcadePanel();
  if (companionUI.isOpen()) companionUI.close(false);
  shouldRelockOnClose = document.pointerLockElement === canvas;
  menuReturnFocus = document.activeElement;
  renderMenu();
  menuPanel.hidden = false;
  menuButton.setAttribute("aria-expanded", "true");
  moduleRegistry.notifyOverlayOpen("menu", getModuleContext());
  keys.clear();
  dragging = false;
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  const firstItem = menuSections.querySelector("button");
  (firstItem || menuClose).focus();
  updateResumeLook();
}

function closeMenu({ restoreFocus = true, relock = true } = {}) {
  if (!isMenuOpen()) return;
  const relockNow = relock && shouldRelockOnClose && newspaperPanel.hidden && storefrontPanel.hidden && arcadePanel.hidden && !companionUI.isOpen();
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
  if (relockNow && lockPointer()) return;
  updateResumeLook();
}

function toggleMenu() {
  if (isMenuOpen()) closeMenu();
  else openMenu();
}

menuButton.addEventListener("click", toggleMenu);
menuClose.addEventListener("click", () => closeMenu());

// ---- Single contextual interaction prompt ----
// Any system can offer the slot with { id, label, keyHint, onTrigger }; the
// nearest eligible source wins. world-interactions.js/prop-inspector.js can
// plug in later by mapping their resolved anchor to this shape.
let currentInteraction = null;
let currentInteractionKey = "";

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

function applyInspectRotation(pitchDeltaDegrees, yawDeltaDegrees) {
  if (!world?.inspect?.active || !world.inspect.limits) return;
  // Accumulate continuous drag degrees before snapping. Snapping the stored
  // display angle on every pointermove made small deltas round back to 0.
  const next = stepInspectRotation(
    { pitch: world.inspect.rawPitch ?? 0, yaw: world.inspect.rawYaw ?? 0 },
    world.inspect.limits,
    pitchDeltaDegrees,
    yawDeltaDegrees
  );
  world.inspect.rawPitch = next.rawPitch;
  world.inspect.rawYaw = next.rawYaw;
  world.inspect.pitch = (next.pitch * Math.PI) / 180;
  world.inspect.yaw = (next.yaw * Math.PI) / 180;
}

function beginPropInspect(prop) {
  const inspection = resolvePropInspection(prop, {
    x: camera.position[0],
    y: camera.position[1],
    z: camera.position[2]
  });
  if (!inspection.ok || !inspection.inRange) return;
  world.inspect = { active: true, propId: inspection.propId, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: inspection.rotationLimits };
  keys.clear();
  dragging = false;
  document.exitPointerLock?.();
  recordJournalEntry("prop", inspection.propId, inspection.accessibility.label, inspection.accessibility.description);
  showInteractionMessage(`${inspection.accessibility.label}: ${inspection.accessibility.description}`);
}

function endPropInspect() {
  if (!world?.inspect?.active) return;
  const entry = world.inspectProps?.find(candidate => candidate.prop.propId === world.inspect.propId);
  world.inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
  showInteractionMessage(entry ? `${entry.prop.label} returned to its home anchor.` : "Prop returned.");
}

function getNearbyInspectableProp() {
  if (!world?.inspectProps?.length) return null;
  let nearest = null;
  for (const entry of world.inspectProps) {
    const inspection = resolvePropInspection(entry.prop, {
      x: camera.position[0],
      y: camera.position[1],
      z: camera.position[2]
    });
    if (!inspection.ok || !inspection.inRange) continue;
    if (!nearest || inspection.distanceMeters < nearest.inspection.distanceMeters) {
      nearest = { prop: entry.prop, inspection };
    }
  }
  return nearest;
}

function getNearbyStorefront() {
  if (!world?.storefrontSigns?.length) return null;
  let nearest = null;
  for (const sign of world.storefrontSigns) {
    const distance = Math.hypot(camera.position[0] - sign.position[0], camera.position[2] - sign.position[2]);
    if (distance > 2.4) continue;
    if (!nearest || distance < nearest.distance) nearest = { ...sign, distance };
  }
  return nearest;
}

function getNearbyInteraction() {
  if (!world || !shell.classList.contains("is-playing") || !newspaperPanel.hidden || !storefrontPanel.hidden || !arcadePanel.hidden || isMenuOpen() || companionUI.isOpen()) {
    return null;
  }
  if (world.inspect?.active) {
    const entry = world.inspectProps?.find(candidate => candidate.prop.propId === world.inspect.propId);
    return {
      id: "return-prop",
      label: `PUT BACK ${(entry?.prop.label ?? "PROP").toUpperCase()}`,
      keyHint: "E",
      onTrigger: endPropInspect
    };
  }
  if (world.driving?.active) {
    return { id: "exit-car", label: "STEP OUT OF THE CAR", keyHint: "E", onTrigger: exitCar };
  }
  if (world.mode !== "exterior") {
    const cabinet = getNearbyArcadeCabinet();
    if (!cabinet) return null;
    return {
      id: `arcade-${cabinet.cabinetId}`,
      label: `PLAY ${cabinet.name.toUpperCase()} · ${cabinet.tokenCost} TOKEN`,
      keyHint: "E",
      onTrigger: () => openArcadeCabinet(cabinet.cabinetId)
    };
  }
  if (world.heroCar) {
    const [carX, , carZ] = world.heroCar.position;
    if (Math.hypot(camera.position[0] - carX, camera.position[2] - carZ) <= 3.4) {
      return { id: "enter-car", label: "SIT IN THE CAR", keyHint: "E", onTrigger: enterCar };
    }
  }
  const inspectable = getNearbyInspectableProp();
  if (inspectable) {
    return {
      id: `inspect-${inspectable.prop.propId}`,
      label: `INSPECT ${inspectable.prop.label.toUpperCase()}`,
      keyHint: "E",
      onTrigger: () => beginPropInspect(inspectable.prop)
    };
  }
  if (world.newspaper) {
    const [standX, , standZ] = world.newspaper.position;
    if (Math.hypot(camera.position[0] - standX, camera.position[2] - standZ) <= 3.2) {
      return {
        id: "newsstand-read",
        label: "READ THE DAILY BULLETIN",
        keyHint: "E",
        onTrigger: openNewspaper
      };
    }
  }
  const storefront = getNearbyStorefront();
  if (storefront) {
    const status = world.storefrontStates?.[storefront.storefrontId];
    const state = status?.state ?? "closed";
    return {
      id: `storefront-hours-${storefront.storefrontId}`,
      label: `${storefront.name} · ${state.toUpperCase()}`,
      keyHint: "E",
      onTrigger: () => openStorefrontCard(storefront)
    };
  }
  const sparring = getSparringRingPrompt(sparringRing);
  if (sparring) {
    return {
      id: sparring.id,
      label: sparring.label,
      keyHint: sparring.keyHint,
      onTrigger: () => handleSparringAction(sparring.action)
    };
  }
  const talkTarget = getNearbyTalkTarget();
  if (talkTarget) {
    return {
      id: `talk-${talkTarget.npcId}`,
      label: "TALK TO A NEIGHBOR",
      keyHint: "E",
      onTrigger: () => talkToNearbyNpc(talkTarget)
    };
  }
  return moduleRegistry.resolveInteraction(getModuleContext());
}

// ---- Ambient NPC greetings (lowest prompt priority) ----
function getNearbyTalkTarget() {
  if (!world || world.mode !== "exterior") return null;
  const candidates = [];
  for (const person of world.patrolPeople || []) {
    candidates.push({
      npcId: person.id,
      kind: "patrol",
      resting: Boolean(person.resting),
      position: [person.currentX, person.currentZ]
    });
  }
  (world.data?.people || []).forEach((person, index) => {
    if (person.patrol) return;
    candidates.push({
      npcId: `resident-${index}`,
      kind: "resident",
      resting: false,
      position: [person.position[0], person.position[2]]
    });
  });
  const result = findNearbyTalkTarget(candidates, { x: camera.position[0], z: camera.position[2] });
  return result.ok ? result.target : null;
}

function talkToNearbyNpc(target) {
  let nearestSign = null;
  let nearestDistance = Infinity;
  for (const sign of world.storefrontSigns || []) {
    const distance = Math.hypot(sign.position[0] - target.position[0], sign.position[2] - target.position[1]);
    if (distance < nearestDistance && distance <= 12) {
      nearestSign = sign;
      nearestDistance = distance;
    }
  }
  const status = nearestSign ? world.storefrontStates?.[nearestSign.storefrontId] : null;
  const result = getNpcGreeting({
    npcId: target.npcId,
    kind: target.kind,
    resting: target.resting,
    clockPhase: world.clockPhase ?? 0,
    storefront: nearestSign
      ? { id: nearestSign.storefrontId, name: nearestSign.name, state: status?.state ?? "closed" }
      : null
  });
  if (!result.ok) {
    showInteractionMessage(result.errors[0]);
    return;
  }
  showInteractionMessage(result.greeting.text);
}

// ---- Arcade cabinet session (Grid Viper) ----
const ARCADE_DIRECTION_KEYS = Object.freeze({
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right"
});

function loadArcadeStore() {
  try {
    return parseArcadeScoreStore(getBrowserStorage()?.getItem(ARCADE_STORE_KEY) ?? "");
  } catch {
    return parseArcadeScoreStore("");
  }
}

function saveArcadeStore(store) {
  const storage = getBrowserStorage();
  if (!storage) return;
  try {
    storage.setItem(ARCADE_STORE_KEY, serializeArcadeScoreStore(store));
  } catch {
    // Quota or blocked storage must never stop the cabinet from playing.
  }
}

function getNearbyArcadeCabinet() {
  if (!world?.activeHome?.interior) return null;
  for (const furnishing of world.activeHome.interior.furnishings || []) {
    if (furnishing.type !== "arcade-cabinet") continue;
    const distance = Math.hypot(camera.position[0] - furnishing.position[0], camera.position[2] - furnishing.position[2]);
    if (distance > 2.2) continue;
    const cabinet = getArcadeCabinet(getWorldArcadeRegistry(), furnishing.cabinetId || "grid-viper");
    if (cabinet) return cabinet;
  }
  return null;
}

function openArcadeCabinet(cabinetId) {
  if (world?.inspect?.active) endPropInspect();
  if (isMenuOpen()) closeMenu({ restoreFocus: false, relock: false });
  if (companionUI.isOpen()) companionUI.close(false);
  if (!newspaperPanel.hidden) closeNewspaper(false);
  if (!storefrontPanel.hidden) closeStorefrontCard(false);
  arcadeSession = createArcadeSession({
    cabinetId,
    registry: getWorldArcadeRegistry(),
    store: loadArcadeStore()
  });
  const started = startArcadeSession(arcadeSession, { atMs: Date.now() });
  if (started.ok) {
    arcadeSession = started.session;
    saveArcadeStore(arcadeSession.store);
  } else {
    arcadeSession = { ...arcadeSession, message: started.error };
  }
  arcadePanel.hidden = false;
  moduleRegistry.notifyOverlayOpen("arcade", getModuleContext());
  keys.clear();
  dragging = false;
  document.exitPointerLock?.();
  arcadeReturnFocus = document.activeElement;
  arcadeDirty = true;
  renderArcadePanel();
  arcadeCanvas.focus();
}

function closeArcadePanel() {
  if (arcadePanel.hidden) return;
  if (arcadeSession) {
    const exited = exitArcadeSession(arcadeSession);
    if (exited.ok) {
      arcadeSession = exited.session;
      saveArcadeStore(arcadeSession.store);
    }
  }
  arcadePanel.hidden = true;
  moduleRegistry.notifyOverlayClose("arcade", getModuleContext());
  const returnTarget = arcadeReturnFocus instanceof HTMLElement && arcadeReturnFocus.isConnected && arcadeReturnFocus !== document.body
    ? arcadeReturnFocus
    : null;
  arcadeReturnFocus = null;
  returnTarget?.focus();
}

function toggleArcadePause() {
  if (!arcadeSession) return;
  const result = arcadeSession.status === "paused"
    ? resumeArcadeSession(arcadeSession)
    : pauseArcadeSession(arcadeSession);
  if (!result.ok) return;
  arcadeSession = result.session;
  renderArcadePanel();
}

function restartArcade() {
  if (!arcadeSession) return;
  const result = restartArcadeSession(arcadeSession, { atMs: Date.now() });
  if (!result.ok) {
    arcadeStatus.textContent = result.error;
    return;
  }
  arcadeSession = result.session;
  saveArcadeStore(arcadeSession.store);
  renderArcadePanel();
  arcadeCanvas.focus();
}

function queueArcadeFromInput(direction) {
  if (!arcadeSession) return;
  const result = queueArcadeDirection(arcadeSession, direction);
  if (!result.ok) return;
  arcadeSession = result.session;
  arcadeDirty = true;
}

function handleArcadeKey(event) {
  if (event.code === "Escape") {
    event.preventDefault();
    closeArcadePanel();
    return;
  }
  if (event.code === "KeyP" || event.code === "Space") {
    event.preventDefault();
    if (!event.repeat) toggleArcadePause();
    return;
  }
  if (event.code === "KeyR") {
    event.preventDefault();
    if (!event.repeat) restartArcade();
    return;
  }
  const direction = ARCADE_DIRECTION_KEYS[event.code];
  if (direction) {
    event.preventDefault();
    queueArcadeFromInput(direction);
  }
}

function updateArcade(delta) {
  if (arcadePanel.hidden || !arcadeSession || arcadeSession.status !== "playing") return;
  const result = stepArcadeSession(arcadeSession, delta * 1000);
  if (!result.ok) return;
  arcadeSession = result.session;
  if (result.steps > 0) arcadeDirty = true;
  if (result.code === "finished") saveArcadeStore(arcadeSession.store);
  if (arcadeDirty) {
    renderArcadePanel();
    arcadeDirty = false;
  }
}

function drawArcadeCanvas() {
  const width = arcadeCanvas.width;
  const height = arcadeCanvas.height;
  arcadeContext.fillStyle = "#0c1012";
  arcadeContext.fillRect(0, 0, width, height);
  arcadeContext.font = "16px 'DM Mono', Consolas, monospace";
  arcadeContext.textAlign = "center";
  const game = arcadeSession?.game;
  if (!game) {
    arcadeContext.fillStyle = "#5e7a6d";
    arcadeContext.fillText("INSERT TOKEN", width / 2, height / 2);
    return;
  }
  const cell = Math.max(6, Math.floor(Math.min((width - 48) / game.grid.width, (height - 96) / game.grid.height)));
  const originX = Math.floor((width - cell * game.grid.width) / 2);
  const originY = 52;
  arcadeContext.fillStyle = "#10181a";
  arcadeContext.fillRect(originX, originY, cell * game.grid.width, cell * game.grid.height);
  arcadeContext.strokeStyle = "#1d2a26";
  arcadeContext.lineWidth = 1;
  arcadeContext.strokeRect(originX - .5, originY - .5, cell * game.grid.width + 1, cell * game.grid.height + 1);
  if (game.food) {
    arcadeContext.fillStyle = "#e9b96e";
    arcadeContext.fillRect(originX + game.food.x * cell + 2, originY + game.food.y * cell + 2, cell - 4, cell - 4);
  }
  game.snake.forEach((segment, index) => {
    arcadeContext.fillStyle = index === 0 ? "#b8f0d8" : index % 2 ? "#5fa77f" : "#7bc79a";
    arcadeContext.fillRect(originX + segment.x * cell + 1, originY + segment.y * cell + 1, cell - 2, cell - 2);
  });
  arcadeContext.textAlign = "left";
  arcadeContext.fillStyle = "#9de3d0";
  arcadeContext.fillText(`SCORE ${game.score}`, 16, 24);
  arcadeContext.textAlign = "right";
  arcadeContext.fillStyle = "#8fb3a1";
  arcadeContext.fillText(game.status.toUpperCase(), width - 16, 24);
  if (game.status !== "running") {
    arcadeContext.fillStyle = "#0c1012cc";
    arcadeContext.fillRect(0, originY + cell * game.grid.height / 2 - 26, width, 52);
    arcadeContext.textAlign = "center";
    arcadeContext.fillStyle = "#e9d9a8";
    arcadeContext.fillText(game.status === "paused" ? "PAUSED" : game.status === "won" ? "BOARD CLEARED" : "GAME OVER", width / 2, originY + cell * game.grid.height / 2 + 6);
  }
}

function renderArcadePanel() {
  if (!arcadeSession) return;
  arcadeStatus.textContent = arcadeSession.message;
  arcadeBalance.textContent = `${arcadeSession.store.tokenBalance} token(s)`;
  arcadeScore.textContent = arcadeSession.game ? `SCORE ${arcadeSession.game.score}` : "";
  arcadePause.textContent = arcadeSession.status === "paused" ? "Resume" : "Pause";
  const board = getArcadeSessionLeaderboard(arcadeSession);
  arcadeLeaderboard.textContent = board.length
    ? `TOP SCORES · ${board.map((entry, index) => `${index + 1}. ${entry.initials} ${entry.score}`).join(" · ")}`
    : "TOP SCORES · none yet";
  drawArcadeCanvas();
}

function updateZoneFeedback() {
  if (!world?.data?.zones) return;
  const resolution = resolveWorldZone(world.data.zones, { x: camera.position[0], z: camera.position[2] });
  if (!resolution.ok) return;
  const previous = world.currentZone;
  world.currentZone = resolution;
  if (!previous) return;
  if (previous.zoneId !== resolution.zoneId || previous.zoneType !== resolution.zoneType) {
    showInteractionMessage(describeZoneResolution(resolution));
  }
}

// ---- Friendly sparring ring (consent first) ----
function handleSparringAction(action) {
  if (!world?.data?.zones) return;
  const context = { zoneDocument: world.data.zones, position: { x: camera.position[0], z: camera.position[2] } };
  if (action === "consent") {
    const result = acceptSparringConsent(sparringRing, context);
    if (!result.ok) {
      showInteractionMessage(result.errors[0]);
      return;
    }
    sparringRing = result.state;
    showInteractionMessage(`Friendly sparring started at ${sparringRing.zoneLabel}: round 1 of ${sparringRing.maxRounds}. Press E to forfeit.`);
  } else if (action === "forfeit") {
    const result = forfeitSparringRing(sparringRing);
    if (result.ok) sparringRing = result.state;
  }
}

function findSafeRespawn(respawn) {
  for (const [offsetX, offsetZ] of [[0, 0], [.8, 0], [-.8, 0], [0, .8], [0, -.8], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) {
    const x = respawn.x + offsetX;
    const z = respawn.z + offsetZ;
    if (!isBlocked(x, z)) return { x, z };
  }
  return null;
}

function updateSparringRing(delta) {
  if (!world?.data?.zones || !shell.classList.contains("is-playing")) return;
  const result = stepSparringRing(sparringRing, {
    zoneDocument: world.data.zones,
    position: { x: camera.position[0], z: camera.position[2] },
    deltaSeconds: delta
  });
  if (!result.ok) return;
  const previousEvent = sparringRing.lastEvent;
  sparringRing = result.state;
  if (sparringRing.lastEvent !== previousEvent && ["prompt", "round-advanced", "completed", "cancelled"].includes(sparringRing.lastEvent)) {
    showInteractionMessage(describeSparringRing(sparringRing));
  }
  if (!sparringRing.respawnPending) return;
  const consumed = consumeSparringRespawn(sparringRing);
  if (!consumed.ok) return;
  const target = findSafeRespawn(consumed.respawn);
  if (!target) return;
  sparringRing = consumed.state;
  camera.position = [target.x, camera.position[1], target.z];
  camera.velocity = [0, 0, 0];
  showInteractionMessage(`Returned to the promenade at X ${target.x.toFixed(1)} · Z ${target.z.toFixed(1)}.`);
}

function getDriverSeat(hero) {
  const yaw = hero.yaw;
  const rightX = Math.cos(yaw), rightZ = Math.sin(yaw);
  const forwardX = Math.sin(yaw), forwardZ = -Math.cos(yaw);
  return [hero.position[0] - rightX * .35 - forwardX * .12, 1.16, hero.position[2] - rightZ * .35 - forwardZ * .12];
}

function isCarBlocked(x, z, yaw) {
  const halfWidth = 1.0;
  const halfLength = 2.05;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  for (const [localX, localZ] of [
    [-halfWidth, -halfLength],
    [halfWidth, -halfLength],
    [-halfWidth, halfLength],
    [halfWidth, halfLength],
    [0, 0]
  ]) {
    if (isBlocked(x + localX * cos + localZ * sin, z - localX * sin + localZ * cos)) return true;
  }
  return false;
}

function updateDriving(delta, intent) {
  const hero = world.heroCar;
  if (!hero) return;
  const previousYaw = world.driving.carState.yaw;
  const stepped = stepCarState(
    world.driving.carState,
    { throttle: intent.forward, steer: intent.strafe },
    delta
  );
  if (stepped.speed !== 0 && isCarBlocked(stepped.x, stepped.z, stepped.yaw)) {
    world.driving.carState = { ...world.driving.carState, speed: 0 };
    world.driving.blocked = true;
  } else {
    world.driving.carState = stepped;
    world.driving.blocked = false;
  }
  const carState = world.driving.carState;
  hero.position = [carState.x, hero.position[1], carState.z];
  hero.yaw = carState.yaw;
  camera.yaw += carState.yaw - previousYaw;
  camera.position = getDriverSeat(hero);
  camera.velocity = [0, 0, 0];
  world.driving.speed = carState.speed;
  world.driving.steerAngle = carState.steer * 1.1;
}

function enterCar() {
  const hero = world?.heroCar;
  if (!hero || world.driving?.active) return;
  world.walkingPose = { position: [...camera.position], yaw: camera.yaw, pitch: camera.pitch };
  world.driving = {
    active: true,
    carState: createCarState({ x: hero.position[0], z: hero.position[2], yaw: hero.yaw }),
    speed: 0,
    steerAngle: 0,
    blocked: false,
    savedColliders: world.activeScene.colliders
  };
  moduleRegistry.setActiveVehicleController("builtin-car", getModuleContext());
  // The parked hero's own collider must not block the car once it is driven.
  world.activeScene.colliders = world.activeScene.colliders.filter(collider => collider !== hero.collider);
  keys.clear();
  dragging = false;
  camera.position = getDriverSeat(hero);
  camera.yaw = hero.yaw;
  camera.pitch = 0;
  camera.velocity = [0, 0, 0];
  showInteractionMessage("You slide into the driver's seat. W/Up accelerates, S/Down brakes, A/D steers, E steps out.");
}

function exitCar() {
  const hero = world?.heroCar;
  if (!hero || !world.driving?.active) return;
  const candidates = [
    [1.6, 0],
    [-1.6, 0],
    [0, 2.6],
    [0, -2.6]
  ].map(([localX, localZ]) => [
    hero.position[0] + localX * Math.cos(hero.yaw) - localZ * Math.sin(hero.yaw),
    hero.position[2] + localX * Math.sin(hero.yaw) + localZ * Math.cos(hero.yaw)
  ]);
  const clear = candidates.find(([x, z]) => !isBlocked(x, z));
  if (!clear) {
    showInteractionMessage("No clear space to step out of the car.");
    return;
  }
  hero.collider.minX = hero.position[0] - 1.15;
  hero.collider.maxX = hero.position[0] + 1.15;
  hero.collider.minZ = hero.position[2] - 2.2;
  hero.collider.maxZ = hero.position[2] + 2.2;
  if (world.driving.savedColliders) world.activeScene.colliders = world.driving.savedColliders;
  world.driving = { active: false };
  world.walkingPose = null;
  moduleRegistry.setActiveVehicleController("builtin-walk", getModuleContext());
  camera.position = [clear[0], 1.65, clear[1]];
  camera.velocity = [0, 0, 0];
  showInteractionMessage("You step back onto the street.");
}

function updateInteractionPrompt() {
  setInteractionPrompt(getNearbyInteraction());
}

interactionPrompt.addEventListener("click", () => currentInteraction?.onTrigger());

function buildCompanionWorldContext() {
  if (!world || !world.data) return adaptCompanionContext({});
  return adaptCompanionContext({
    world: { id: world.data.id, name: world.data.name },
    buildings: world.data.buildings || [],
    homes: world.data.homes || [],
    portals: world.data.portals || [],
    activeHome: world.mode === "interior" ? world.activeHome : null,
    mode: world.mode,
    position: { x: camera.position[0], z: camera.position[2] },
    clockHour: world.clockHour,
    phase: world.clockPhase,
    daylight: world.currentDaylight
  });
}

function showInteractionMessage(message) {
  interactionMessage.textContent = message;
  interactionMessage.classList.add("is-visible");
  clearTimeout(interactionTimeout);
  interactionTimeout = setTimeout(() => interactionMessage.classList.remove("is-visible"), 2400);
}

function setActiveScene(scene, mode) {
  if (mode === "interior" && world.exterior) {
    for (const label of world.exterior.labels) label.element.hidden = true;
  }
  world.activeScene = scene;
  world.mode = mode;
  world.colliders = scene.colliders;
  world.labels = scene.labels;
  world.movementBounds = scene.movementBounds;
}

function isBlocked(x, z) {
  const bounds = world.activeScene.movementBounds;
  if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return true;
  const radius = .34;
  if (world.activeScene.colliders.some(collider =>
    x > collider.minX - radius && x < collider.maxX + radius &&
    z > collider.minZ - radius && z < collider.maxZ + radius
  )) {
    return true;
  }
  if (world.mode === "exterior" && world.patrolPeople) {
    for (const person of world.patrolPeople) {
      const nextDist = Math.hypot(x - person.currentX, z - person.currentZ);
      const currDist = Math.hypot(camera.position[0] - person.currentX, camera.position[2] - person.currentZ);
      if (nextDist < 0.46 && nextDist < currDist) return true;
    }
  }
  return false;
}

function crossedHomeDoor(fromX, fromZ, toX, toZ) {
  const deltaX = toX - fromX;
  if (!deltaX) return null;
  for (const home of world.homes) {
    const movingInside = home.entryDirection < 0 ? deltaX < 0 : deltaX > 0;
    if (!movingInside) continue;
    const progress = (home.entryPlaneX - fromX) / deltaX;
    if (progress < 0 || progress > 1) continue;
    const zAtDoor = fromZ + (toZ - fromZ) * progress;
    if (Math.abs(zAtDoor - home.doorCenterZ) <= home.doorwayWidth / 2 - .34) return home;
  }
  return null;
}

function crossedHomeExit(fromX, fromZ, toX, toZ) {
  const home = world.activeHome;
  if (!home || toZ <= fromZ) return false;
  const plane = home.interior.exitPlaneZ;
  if (fromZ >= plane || toZ < plane) return false;
  const progress = (plane - fromZ) / (toZ - fromZ);
  const xAtDoor = fromX + (toX - fromX) * progress;
  return Math.abs(xAtDoor) <= home.doorwayWidth / 2 - .34;
}

function crossedWorldPortal(fromX, fromZ, toX, toZ) {
  const deltaZ = toZ - fromZ;
  if (!deltaZ) return null;
  for (const portal of world.portals) {
    const movingThrough = portal.direction < 0 ? deltaZ < 0 : deltaZ > 0;
    if (!movingThrough) continue;
    const progress = (portal.position[1] - fromZ) / deltaZ;
    if (progress < 0 || progress > 1) continue;
    const xAtPortal = fromX + (toX - fromX) * progress;
    if (Math.abs(xAtPortal - portal.position[0]) <= portal.width / 2 - .34) return portal;
  }
  return null;
}

function enterHome(home) {
  const exitPose = getHomeExteriorExitPose(home, { height: camera.position[1], isBlocked });
  world.exteriorPosition = exitPose;
  keys.clear();
  world.activeHome = home;
  setActiveScene(home.scene, "interior");
  const interiorPose = getHomeInteriorSpawnPose(home);
  camera.position = [...interiorPose.position];
  camera.yaw = interiorPose.yaw;
  camera.pitch = interiorPose.pitch;
  camera.velocity = [0, 0, 0];
  transitionGuard = armTransitionGuard(
    transitionGuard,
    {
      mode: "interior",
      triggerKind: "home-exit",
      triggerId: home.id,
      planeAxis: "z",
      planeCoord: home.interior.exitPlaneZ,
      crossCoord: 0,
      crossHalfWidth: (home.doorwayWidth || 1.45) / 2
    },
    performance.now()
  );
  worldName.textContent = home.name;
  recordJournalEntry("home", home.id, home.name);
  showInteractionMessage(`Welcome inside ${home.name}. Walk back through the front door to return to the street.`);
}

function exitHome(showMessage = true) {
  const exitedHome = world.activeHome;
  const savedPosition = world.exteriorPosition;
  if (!savedPosition) return;
  keys.clear();
  world.activeHome = null;
  world.exteriorPosition = null;
  setActiveScene(world.exterior, "exterior");
  const exitPose = exitedHome
    ? getHomeExteriorExitPose(exitedHome, { height: savedPosition.position[1], isBlocked })
    : savedPosition;
  camera.position = [...exitPose.position];
  camera.yaw = exitPose.yaw;
  camera.pitch = exitPose.pitch ?? 0;
  camera.velocity = [0, 0, 0];
  if (exitedHome) {
    transitionGuard = armTransitionGuard(
      transitionGuard,
      {
        mode: "exterior",
        triggerKind: "home-enter",
        triggerId: exitedHome.id,
        planeAxis: "x",
        planeCoord: exitedHome.entryPlaneX,
        crossCoord: exitedHome.doorCenterZ,
        crossHalfWidth: (exitedHome.doorwayWidth || 1.45) / 2
      },
      performance.now()
    );
  }
  worldName.textContent = world.name;
  if (showMessage) showInteractionMessage("You are back on the street.");
}

async function transitionThroughPortal(portal) {
  if (world.transitioning) return;
  world.transitioning = true;
  keys.clear();
  camera.velocity = [0, 0, 0];
  showInteractionMessage(`Walking to ${portal.label}...`);
  const previousWorld = world;
  const previousWorldPath = currentWorldPath;
  try {
    await loadWorldRegistry();
    currentWorldPath = resolveWorldReference(portal.targetWorld);
    const target = resolveWorldUrl(portal.targetWorld);
    if (target.origin !== window.location.origin) throw new Error("World portals must load from this server.");
    const response = await fetch(target.href);
    if (!response.ok) throw new Error(`Could not load ${portal.label} (${response.status}).`);
    const data = await response.json();
    world = { ...previousWorld, transitioning: true };
    renderer.buildWorldGeometry(world, data);
    setActiveScene(world.exterior, "exterior");
    renderer.disposeWorldResources(previousWorld, world);
    const spawn = portal.targetSpawn || data.spawn.position;
    camera.position = [...spawn];
    camera.yaw = portal.targetYaw === undefined ? data.spawn.yaw : portal.targetYaw;
    camera.pitch = 0;
    camera.velocity = [0, 0, 0];
    const nearbyReturnPortal = (world.portals || []).find(candidate =>
      Math.abs(candidate.position[1] - camera.position[2]) < 6 &&
      Math.abs(candidate.position[0] - camera.position[0]) <= candidate.width
    );
    transitionGuard = armTransitionGuard(
      transitionGuard,
      nearbyReturnPortal
        ? {
            mode: "exterior",
            triggerKind: "portal",
            triggerId: nearbyReturnPortal.id,
            planeAxis: "z",
            planeCoord: nearbyReturnPortal.position[1],
            crossCoord: nearbyReturnPortal.position[0],
            crossHalfWidth: nearbyReturnPortal.width / 2,
            clearance: DEFAULT_PORTAL_LATCH_CLEARANCE
          }
        : {
            mode: "exterior",
            triggerKind: "portal",
            triggerId: portal.id,
            planeAxis: "z",
            planeCoord: camera.position[2],
            crossCoord: camera.position[0],
            crossHalfWidth: 1,
            clearance: DEFAULT_PORTAL_LATCH_CLEARANCE
          },
      performance.now()
    );
    world.name = data.name;
    world.lastSkyUpdate = -Infinity;
    worldName.textContent = data.name;
    sparringRing = createSparringRingState();
    recordJournalEntry("world", data.id, data.name);
    showInteractionMessage(`Welcome to ${data.name}.`);
    validateLoadedPortals(data);
    const validation = validateWorldDocument(data);
    if (!validation.ok) console.warn("World validation:", validation.errors[0]);
    moduleRegistry.notifyWorldLoad(getModuleContext());
  } catch (error) {
    world = previousWorld;
    currentWorldPath = previousWorldPath;
    setActiveScene(world.activeScene, world.mode);
    renderer.rebuildLabels(world);
    camera.velocity = [0, 0, 0];
    console.error("World portal transition failed.", error);
    showInteractionMessage(`Could not enter ${portal.label}: ${error.message}`);
  } finally {
    world.transitioning = false;
  }
}

function readMovementIntent() {
  const keyboardForward = Number(keys.has("KeyW") || keys.has("ArrowUp")) - Number(keys.has("KeyS") || keys.has("ArrowDown"));
  const keyboardStrafe = Number(keys.has("KeyD") || keys.has("ArrowRight")) - Number(keys.has("KeyA") || keys.has("ArrowLeft"));
  const touch = touchControlsVisible ? getJoystickVector(touchState) : { x: 0, y: 0, magnitude: 0 };
  // semantic-input.js clampStick keeps combined keyboard + touch intent inside
  // the unit circle so diagonals never move faster than straight lines.
  const intent = clampStick(keyboardStrafe + touch.x, keyboardForward + touch.y, 0);
  return {
    forward: intent.y,
    strafe: intent.x,
    sprint: keys.has("ShiftLeft") || keys.has("ShiftRight") || touch.magnitude >= .92
  };
}

function updateMovement(delta) {
  if (world.transitioning) return;
  if (world.inspect?.active) {
    const rates = getLookJoystickRates(touchState);
    if (rates.yawRate || rates.pitchRate) {
      applyInspectRotation(rates.pitchRate * delta * 57.2958, -rates.yawRate * delta * 57.2958);
    }
  } else if (touchControlsVisible) {
    const nextAngles = stepLookAngles(camera, touchState, delta);
    camera.yaw = nextAngles.yaw;
    camera.pitch = nextAngles.pitch;
  }
  if (world.inspect?.active) return;
  const intent = readMovementIntent();
  if (world.driving?.active) {
    updateDriving(delta, intent);
    return;
  }
  const nowMs = performance.now();
  transitionGuard = stepTransitionGuard(transitionGuard, { mode: world.mode, position: camera.position });
  const forward = intent.forward;
  const strafe = intent.strafe;
  const speed = intent.sprint ? 8 : 4;
  const targetX = (Math.sin(camera.yaw) * forward + Math.cos(camera.yaw) * strafe) * speed;
  const targetZ = (-Math.cos(camera.yaw) * forward + Math.sin(camera.yaw) * strafe) * speed;
  const smoothing = 1 - Math.exp(-12 * delta);
  camera.velocity[0] += (targetX - camera.velocity[0]) * smoothing;
  camera.velocity[2] += (targetZ - camera.velocity[2]) * smoothing;
  const nextX = camera.position[0] + camera.velocity[0] * delta;
  const nextZ = camera.position[2] + camera.velocity[2] * delta;
  if (world.mode === "exterior") {
    const home = crossedHomeDoor(camera.position[0], camera.position[2], nextX, nextZ);
    if (home && isTransitionAllowed(transitionGuard, { mode: "exterior", triggerKind: "home-enter", triggerId: home.id, position: camera.position }, nowMs)) {
      const progress = (home.entryPlaneX - camera.position[0]) / (nextX - camera.position[0]);
      camera.position[0] = home.entryPlaneX;
      camera.position[2] += (nextZ - camera.position[2]) * progress;
      enterHome(home);
      return;
    }
    const portal = crossedWorldPortal(camera.position[0], camera.position[2], nextX, nextZ);
    if (portal && isTransitionAllowed(transitionGuard, { mode: "exterior", triggerKind: "portal", triggerId: portal.id, position: camera.position }, nowMs)) {
      const progress = (portal.position[1] - camera.position[2]) / (nextZ - camera.position[2]);
      camera.position[2] = portal.position[1];
      camera.position[0] += (nextX - camera.position[0]) * progress;
      transitionThroughPortal(portal);
      return;
    }
  } else if (crossedHomeExit(camera.position[0], camera.position[2], nextX, nextZ)) {
    if (isTransitionAllowed(transitionGuard, { mode: "interior", triggerKind: "home-exit", triggerId: world.activeHome.id, position: camera.position }, nowMs)) {
      const plane = world.activeHome.interior.exitPlaneZ;
      const progress = (plane - camera.position[2]) / (nextZ - camera.position[2]);
      camera.position[2] = plane;
      camera.position[0] += (nextX - camera.position[0]) * progress;
      exitHome();
      return;
    }
  }
  if (!isBlocked(nextX, camera.position[2])) camera.position[0] = nextX;
  else camera.velocity[0] = 0;
  if (!isBlocked(camera.position[0], nextZ)) camera.position[2] = nextZ;
  else camera.velocity[2] = 0;
}

function updatePatrol(delta) {
  stepPatrolStates(
    world.patrolPeople,
    world.patrolObstacles,
    world.mode === "exterior" ? camera.position : null,
    delta,
    world.clockHour ?? 12
  );
}

function render(time) {
  if (!world) return;
  const delta = Math.min((time - previousFrame) / 1000 || 0, .05);
  previousFrame = time;
  updateMovement(delta);
  updatePatrol(delta);
  renderer.renderFrame(world, camera, time);
  updateInteractionPrompt();
  updateZoneFeedback();
  updateSparringRing(delta);
  updateArcade(delta);
  moduleRegistry.tick(delta, getModuleContext());
  updateResumeLook();
  syncTouchControls();
  coordinates.textContent = `X ${camera.position[0].toFixed(1)} · Z ${camera.position[2].toFixed(1)}`;
  requestAnimationFrame(render);
}

function closeNewspaper(restoreFocus = true) {
  newspaperPanel.hidden = true;
  moduleRegistry.notifyOverlayClose("newspaper", getModuleContext());
  if (restoreFocus !== false && returnFocus instanceof HTMLElement) returnFocus.focus();
}

// ---- Read-only storefront window card ----
function openStorefrontCard(sign) {
  if (companionUI.isOpen()) companionUI.close();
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
  keys.clear();
  dragging = false;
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

const companionUI = createCompanionUI({
  shell,
  canvas,
  fallbackFocus: menuButton,
  getWorldContext: buildCompanionWorldContext,
  onBeforeOpen() {
    if (!newspaperPanel.hidden) closeNewspaper(false);
    if (!storefrontPanel.hidden) closeStorefrontCard(false);
    if (isMenuOpen()) closeMenu({ restoreFocus: false, relock: false });
    keys.clear();
    dragging = false;
  }
});

function openNewspaper() {
  if (companionUI.isOpen()) companionUI.close();
  keys.clear();
  dragging = false;
  const paper = world.newspaper;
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

function leaveWorld() {
  if (isMenuOpen()) closeMenu({ restoreFocus: false, relock: false });
  if (companionUI.isOpen()) companionUI.close(false);
  if (!storefrontPanel.hidden) closeStorefrontCard(false);
  if (!arcadePanel.hidden) closeArcadePanel();
  sparringRing = createSparringRingState();
  if (world?.driving?.active) {
    if (world.driving.savedColliders) world.activeScene.colliders = world.driving.savedColliders;
    world.driving = { active: false };
    world.walkingPose = null;
  }
  if (world?.inspect?.active) {
    world.inspect = { active: false, propId: null, pitch: 0, yaw: 0, rawPitch: 0, rawYaw: 0, limits: null };
  }
  if (world && world.activeHome) exitHome(false);
  keys.clear();
  dragging = false;
  shell.classList.remove("is-playing");
  welcomeCard.classList.remove("is-hidden");
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  resetTouchState();
  syncTouchControls();
  updateResumeLook();
}

function changeLook(deltaX, deltaY) {
  camera.yaw -= deltaX * .0025;
  camera.pitch = Math.max(-1.35, Math.min(1.35, camera.pitch - deltaY * .0025));
}

// ---- Mobile touch controls (coarse pointers only) ----
function detectTouchMode() {
  touchMode = coarsePointerQuery ? coarsePointerQuery.matches : navigator.maxTouchPoints > 0;
}

function updateTouchStickVisual() {
  const moveOffset = getJoystickThumbOffset(touchState);
  touchStickThumb.style.transform = `translate(-50%, -50%) translate(${moveOffset.x}px, ${moveOffset.y}px)`;
  const lookOffset = getLookJoystickThumbOffset(touchState);
  touchLookThumb.style.transform = `translate(-50%, -50%) translate(${lookOffset.x}px, ${lookOffset.y}px)`;
}

function resetTouchState() {
  touchState = resetTouchControls();
  updateTouchStickVisual();
}

function syncTouchControls() {
  const shouldShow = Boolean(
    touchMode &&
    shell.classList.contains("is-playing") &&
    document.pointerLockElement !== canvas &&
    !isMenuOpen() &&
    !companionUI.isOpen() &&
    newspaperPanel.hidden &&
    storefrontPanel.hidden &&
    arcadePanel.hidden
  );
  if (shouldShow === touchControlsVisible) return;
  touchControlsVisible = shouldShow;
  touchControls.hidden = !shouldShow;
  if (!shouldShow) resetTouchState();
}

touchStick.addEventListener("pointerdown", event => {
  if (touchControls.hidden) return;
  event.preventDefault();
  const rect = touchStick.getBoundingClientRect();
  touchState = beginMovePointer(touchState, {
    pointerId: event.pointerId,
    originX: rect.left + rect.width / 2,
    originY: rect.top + rect.height / 2,
    x: event.clientX,
    y: event.clientY
  });
  touchStick.setPointerCapture?.(event.pointerId);
  updateTouchStickVisual();
});

touchStick.addEventListener("pointermove", event => {
  const result = moveTouchPointer(touchState, { pointerId: event.pointerId, x: event.clientX, y: event.clientY });
  touchState = result.state;
  updateTouchStickVisual();
});

touchLookStick.addEventListener("pointerdown", event => {
  if (touchControls.hidden) return;
  event.preventDefault();
  const rect = touchLookStick.getBoundingClientRect();
  touchState = beginLookPointer(touchState, {
    pointerId: event.pointerId,
    originX: rect.left + rect.width / 2,
    originY: rect.top + rect.height / 2,
    x: event.clientX,
    y: event.clientY
  });
  touchLookStick.setPointerCapture?.(event.pointerId);
  updateTouchStickVisual();
});

touchLookStick.addEventListener("pointermove", event => {
  const result = moveTouchPointer(touchState, { pointerId: event.pointerId, x: event.clientX, y: event.clientY });
  touchState = result.state;
  updateTouchStickVisual();
});

for (const element of [touchStick, touchLookStick]) {
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    element.addEventListener(type, event => {
      touchState = endTouchPointer(touchState, event.pointerId);
      updateTouchStickVisual();
    });
  }
  element.addEventListener("contextmenu", event => event.preventDefault());
}

canvas.addEventListener("pointerdown", event => {
  if (event.pointerType === "touch") return;
  if (companionUI.isOpen() || isMenuOpen() || !newspaperPanel.hidden || !storefrontPanel.hidden || !arcadePanel.hidden) return;
  dragging = true;
  previousPointer = [event.clientX, event.clientY];
});
window.addEventListener("pointermove", event => {
  if (!dragging || document.pointerLockElement === canvas) return;
  const deltaX = event.clientX - previousPointer[0];
  const deltaY = event.clientY - previousPointer[1];
  if (world?.inspect?.active) applyInspectRotation(-deltaY * .35, -deltaX * .35);
  else changeLook(deltaX, deltaY);
  previousPointer = [event.clientX, event.clientY];
});
window.addEventListener("pointerup", () => { dragging = false; });
window.addEventListener("pointercancel", () => { dragging = false; });
document.addEventListener("pointerlockchange", () => {
  dragging = false;
  if (document.pointerLockElement === canvas) {
    hadPointerLock = true;
  } else if (hadPointerLock) {
    hadPointerLock = false;
    if (shell.classList.contains("is-playing") && !companionUI.isOpen() && !isMenuOpen() && !world?.inspect?.active) leaveWorld();
    else if (companionUI.isOpen() && (document.activeElement === canvas || document.activeElement === document.body)) {
      companionUI.focusRoster();
    }
  }
  updateResumeLook();
});
document.addEventListener("mousemove", event => {
  if (document.pointerLockElement === canvas) changeLook(event.movementX, event.movementY);
});

window.addEventListener("keydown", event => {
  if (!arcadePanel.hidden) {
    handleArcadeKey(event);
    return;
  }
  if (event.code === "Escape") {
    if (world?.inspect?.active) endPropInspect();
    else if (!newspaperPanel.hidden) closeNewspaper();
    else if (!storefrontPanel.hidden) closeStorefrontCard();
    else if (companionUI.isOpen()) companionUI.close();
    else if (isMenuOpen()) closeMenu({ relock: false });
    else if (moduleRegistry.handleEscape(getModuleContext()).handled) { /* handled by module */ }
    else if (sparringRing.status === "prompt") {
      const declined = declineSparringConsent(sparringRing);
      if (declined.ok) {
        sparringRing = declined.state;
        showInteractionMessage(describeSparringRing(sparringRing));
      }
    } else if (sparringRing.status === "active") {
      const forfeited = forfeitSparringRing(sparringRing);
      if (forfeited.ok) sparringRing = forfeited.state;
    } else if (shell.classList.contains("is-playing")) leaveWorld();
    return;
  }
  if (isTypingTarget(event.target)) return;
  if (!newspaperPanel.hidden || !storefrontPanel.hidden) return;
  if (event.code === "KeyM") {
    if (!event.repeat) {
      event.preventDefault();
      toggleMenu();
    }
    return;
  }
  if (event.code === "KeyC") {
    if (!event.repeat) {
      event.preventDefault();
      if (isMenuOpen()) openCompanionFromMenu();
      else companionUI.toggle();
    }
    return;
  }
  if (event.code === "KeyH") {
    if (!event.repeat) {
      event.preventDefault();
      shell.classList.toggle("hud-visible");
    }
    return;
  }
  if (companionUI.isOpen() || isMenuOpen()) return;
  if (event.code === "KeyE" && !event.repeat) {
    if (!currentInteraction) return;
    event.preventDefault();
    currentInteraction.onTrigger();
    return;
  }
  if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"].includes(event.code)) {
    event.preventDefault();
    keys.add(event.code);
  }
});
window.addEventListener("keyup", event => keys.delete(event.code));
window.addEventListener("blur", () => {
  keys.clear();
  resetTouchState();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  keys.clear();
  resetTouchState();
});
window.addEventListener("pagehide", () => moduleRegistry.disposeAll(getModuleContext()));
window.addEventListener("resize", () => { if (renderer.isSupported()) renderer.resizeCanvas(); });
newspaperClose.addEventListener("click", () => closeNewspaper());
storefrontClose.addEventListener("click", () => closeStorefrontCard());
arcadeClose.addEventListener("click", () => closeArcadePanel());
arcadePause.addEventListener("click", () => toggleArcadePause());
arcadeRestart.addEventListener("click", () => restartArcade());
for (const button of document.querySelectorAll("[data-arcade-direction]")) {
  button.addEventListener("click", () => queueArcadeFromInput(button.dataset.arcadeDirection));
}

enterButton.addEventListener("click", async () => {
  if (isMenuOpen()) closeMenu({ restoreFocus: false, relock: false });
  if (companionUI.isOpen()) companionUI.close(false);
  shell.classList.add("is-playing");
  welcomeCard.classList.add("is-hidden");
  canvas.focus();
  if (touchMode) {
    syncTouchControls();
    return;
  }
  if (!document.pointerLockElement && canvas.requestPointerLock) {
    try {
      await canvas.requestPointerLock();
    } catch (error) {
      showInteractionMessage("Pointer lock is unavailable - drag the canvas to look around.");
      console.warn("Pointer lock is unavailable; drag the canvas to look around.", error);
    }
  } else if (!canvas.requestPointerLock) {
    showInteractionMessage("Pointer lock is unavailable - drag the canvas to look around.");
  }
});

async function start() {
  if (!renderer.isSupported()) {
    showError("This browser does not support WebGL. Try a current version of Chrome, Edge, or Firefox.");
    return;
  }

  try {
    await loadWorldRegistry();
    currentWorldPath = resolveWorldReference("mulyon");
    const response = await fetch(resolveWorldUrl("mulyon"));
    if (!response.ok) throw new Error(`Could not load world configuration (${response.status}).`);
    const data = await response.json();
    world = renderer.createWorldPrograms(data.name);
    renderer.buildWorldGeometry(world, data);
    setActiveScene(world.exterior, "exterior");
    camera.position = [...data.spawn.position];
    camera.yaw = data.spawn.yaw;
    worldName.textContent = data.name;
    connectionLabel.textContent = "WORLD ONLINE";
    recordJournalEntry("world", data.id, data.name);
    validateLoadedPortals(data);
    const validation = validateWorldDocument(data);
    if (!validation.ok) console.warn("World validation:", validation.errors[0]);
    moduleRegistry.notifyWorldLoad(getModuleContext());
    requestAnimationFrame(render);
  } catch (error) {
    showError(`Unable to start the world: ${error.message}`);
  }
}

companionUI.initialize();
detectTouchMode();
coarsePointerQuery?.addEventListener?.("change", () => {
  detectTouchMode();
  updateResumeLook();
  syncTouchControls();
});
start();
