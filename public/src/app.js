import { stepPatrolStates } from "../worlds/packages/brooklyn-1984/src/data/patrol.js";
import { adaptCompanionContext } from "./companion-context.js";
import { createCompanionUI } from "./companion-ui.js";
import { createModuleRegistry } from "./module-registry.js";
import { registerExpansionModules } from "./expansion-registry.js";
import { createSparringRingState } from "./sparring-ring.js";
import { resetTouchControls } from "./core/input/mobile-controls.js";
import { createTransitionGuardState } from "./core/worlds/door-transitions.js";
import { createArcadePanelController } from "./core/app/arcade-panel.js";
import { createUIPanels } from "./core/app/ui-panels.js";
import { createWorldTravelController } from "./core/app/world-travel.js";
import { createInteractionController } from "./core/app/interaction-controller.js";
import { createInputController } from "./core/app/input-controller.js";
import { createRendererSeam } from "./core/app/renderer-seam.js";
import { createTheaterPanel, getTheaterDomElements } from "./core/app/theater-panel.js";
import { createAudioBridge } from "./core/app/audio-bridge.js";
import { createWorldExtensionRegistry } from "./core/app/world-extensions.js";
import { createAvatarPanel, getAvatarDomElements } from "./core/app/avatar-panel.js";
import { createHomeEditorPanel, getHomeEditorDomElements } from "./core/app/home-editor-panel.js";
import { createEducationPanel, getEducationDomElements } from "./core/app/education-panel.js";
import { createModerationPanel, getModerationDomElements } from "./core/app/moderation-panel.js";
import { mountSplashScreen } from "./core/app/splash-screen.js";

const dom = {
  canvas: document.querySelector("#world"),
  shell: document.querySelector(".world-shell"),
  welcomeCard: document.querySelector("#welcome-card"),
  enterButton: document.querySelector("#enter-button"),
  interactionPrompt: document.querySelector("#interaction-prompt"),
  newspaperPanel: document.querySelector("#newspaper-panel"),
  newspaperClose: document.querySelector("#newspaper-close"),
  storefrontPanel: document.querySelector("#storefront-panel"),
  storefrontClose: document.querySelector("#storefront-close"),
  arcadePanel: document.querySelector("#arcade-panel"),
  arcadeCanvas: document.querySelector("#arcade-canvas"),
  arcadeClose: document.querySelector("#arcade-exit"),
  arcadeStatus: document.querySelector("#arcade-status"),
  arcadeScore: document.querySelector("#arcade-score"),
  arcadeBalance: document.querySelector("#arcade-balance"),
  arcadeLeaderboard: document.querySelector("#arcade-leaderboard"),
  arcadePause: document.querySelector("#arcade-pause"),
  arcadeRestart: document.querySelector("#arcade-restart"),
  interactionMessage: document.querySelector("#interaction-message"),
  menuButton: document.querySelector("#menu-button"),
  resumeLookButton: document.querySelector("#resume-look-button"),
  photoModeExitButton: document.querySelector("#photo-mode-exit"),
  menuPanel: document.querySelector("#menu-panel"),
  menuClose: document.querySelector("#menu-close"),
  menuSections: document.querySelector("#menu-sections"),
  worldLabels: document.querySelector("#world-labels"),
  connection: document.querySelector(".connection"),
  connectionLabel: document.querySelector("#connection-label"),
  timeOfDayLabel: document.querySelector("#time-of-day"),
  splashScreen: document.querySelector("#splash-screen"),
  errorMessage: document.querySelector("#error-message"),
  worldName: document.querySelector("#world-name"),
  coordinates: document.querySelector("#world-coordinates"),
  realmGateNotice: document.querySelector("#realm-gate-notice"),
  touchControls: document.querySelector("#touch-controls"),
  touchStick: document.querySelector("#touch-stick"),
  touchStickThumb: document.querySelector("#touch-stick-thumb"),
  touchLookStick: document.querySelector("#touch-look-stick"),
  touchLookThumb: document.querySelector("#touch-look-thumb"),
  ...getTheaterDomElements(document),
  ...getAvatarDomElements(document),
  ...getHomeEditorDomElements(document),
  ...getEducationDomElements(document),
  ...getModerationDomElements(document)
};

const splash = mountSplashScreen({ documentRef: document, locationRef: window.location });

const state = {
  camera: {
    position: [0, 1.65, 8],
    yaw: 0,
    pitch: 0,
    velocity: [0, 0, 0]
  },
  keys: new Set(),
  world: undefined,
  activeEngine: "webgl1",
  preferredBrooklynEngine: null,
  webgl1World: null,
  threeEngine: null,
  threeCanvas: null,
  pendingLookDelta: [0, 0],
  currentWorldPath: "",
  sparringRing: createSparringRingState(),
  dragging: false,
  hadPointerLock: false,
  previousPointer: [0, 0],
  touchState: resetTouchControls(),
  touchMode: false,
  touchControlsVisible: false,
  transitionGuard: createTransitionGuardState(),
  previousFrame: 0
};

function getBrowserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const moduleRegistry = createModuleRegistry({
  onError: ({ moduleId, hook, error }) => console.warn(`Module ${moduleId} (${hook}) failed:`, error)
});
moduleRegistry.registerCameraRig({ id: "builtin-first-person", mode: "first-person", label: "First-person camera" });
moduleRegistry.setActiveCameraRig("builtin-first-person", {});
moduleRegistry.registerVehicleController({ id: "builtin-walk", mode: "walk", label: "Walk on foot" });
moduleRegistry.registerVehicleController({ id: "builtin-car", mode: "car", label: "Drivable sedan" });
moduleRegistry.setActiveVehicleController("builtin-walk", {});
registerExpansionModules(moduleRegistry);
const audioBridge = createAudioBridge({ state });

function getActiveWorldPackage() {
  return state.threeEngine?.getActiveWorldPackage?.() ?? null;
}

function getActiveAudioControls() {
  return state.threeEngine?.getActiveAudioControls?.() ?? null;
}

function syncBrooklynAudioButton() {
  uiPanels?.syncBrooklynAudioMenu?.();
}

const AUDIO_UNLOCK_EVENTS = Object.freeze(["pointerdown", "touchend", "click", "keydown"]);
let audioUnlockBound = false;

function removeAudioUnlockListeners() {
  if (!audioUnlockBound) return;
  audioUnlockBound = false;
  for (const eventName of AUDIO_UNLOCK_EVENTS) {
    window.removeEventListener(eventName, unlockWorldAudioOnce);
  }
}

function unlockWorldAudioOnce() {
  const controls = getActiveAudioControls();
  if (!controls?.unlock) return;
  const confirmed = () => {
    syncBrooklynAudioButton();
    removeAudioUnlockListeners();
  };
  controls.unlock(confirmed);
  syncBrooklynAudioButton();
  if (controls.isRunning?.() || controls.getContextState?.() === "running") {
    removeAudioUnlockListeners();
  }
}
audioUnlockBound = true;
for (const eventName of AUDIO_UNLOCK_EVENTS) {
  window.addEventListener(eventName, unlockWorldAudioOnce, { passive: true });
}

const moduleContextScratch = {
  world: undefined,
  camera: state.camera,
  mode: "exterior",
  currentWorldPath: "",
  activeOverlays: Object.freeze([])
};
const onFramePayloadScratch = { delta: 0, time: 0, world: undefined, camera: state.camera };

function getModuleContext() {
  moduleContextScratch.world = state.world;
  moduleContextScratch.camera = state.camera;
  moduleContextScratch.mode = state.world?.mode ?? "exterior";
  moduleContextScratch.currentWorldPath = state.currentWorldPath;
  moduleContextScratch.activeOverlays = moduleRegistry.getActiveOverlays();
  return moduleContextScratch;
}

function buildCompanionWorldContext() {
  if (!state.world || !state.world.data) return adaptCompanionContext({});
  return adaptCompanionContext({
    world: { id: state.world.data.id, name: state.world.data.name },
    buildings: state.world.data.buildings || [],
    homes: state.world.data.homes || [],
    portals: state.world.data.portals || [],
    activeHome: state.world.mode === "interior" ? state.world.activeHome : null,
    mode: state.world.mode,
    position: { x: state.camera.position[0], z: state.camera.position[2] },
    clockHour: state.world.clockHour,
    phase: state.world.clockPhase,
    daylight: state.world.currentDaylight
  });
}

// Late-bound controller action bridge keeps every module under public/src/app/
// free of sibling or parent imports (zero circular dependencies by construction).
const actions = {};

const renderer = createRendererSeam({ dom, state, actions });

const uiPanels = createUIPanels({ dom, state, moduleRegistry, getModuleContext, getBrowserStorage, actions });
const arcade = createArcadePanelController({ dom, state, moduleRegistry, getModuleContext, getBrowserStorage, actions });
const theater = createTheaterPanel({ dom, state, actions });
const avatarStudio = createAvatarPanel({ dom, actions, getBrowserStorage });
const homeEditor = createHomeEditorPanel({ dom, state, actions, getBrowserStorage });
const studyDesk = createEducationPanel({ dom, actions, getBrowserStorage });
const moderation = createModerationPanel({ dom, actions });
const worldTravel = createWorldTravelController({ dom, state, renderer, moduleRegistry, getModuleContext, actions });
const interactions = createInteractionController({ dom, state, moduleRegistry, getModuleContext, actions });
const input = createInputController({ dom, state, renderer, actions });

const companionUI = createCompanionUI({
  shell: dom.shell,
  canvas: dom.canvas,
  fallbackFocus: dom.menuButton,
  getWorldContext: buildCompanionWorldContext,
  onBeforeOpen() {
    if (!dom.newspaperPanel.hidden) uiPanels.closeNewspaper(false);
    if (!dom.storefrontPanel.hidden) uiPanels.closeStorefrontCard(false);
    if (uiPanels.isMenuOpen()) uiPanels.closeMenu({ restoreFocus: false, relock: false });
    state.keys.clear();
    state.dragging = false;
  }
});

// Optional gamey overlays (errands checklist, playable arcade modal) are
// intentionally detached in the pure 1984 Brooklyn presence edition.
// Downstream editions mount them cleanly onto `worldExtensions` via
// `public/src/app/world-extensions.js` (see docs/EDITION_SYNC.md).
const worldExtensions = createWorldExtensionRegistry({
  onError: ({ extensionId, hook, error }) => console.warn(`Extension ${extensionId} (${hook}) failed:`, error)
});
worldExtensions.initAll({ state, actions });

Object.assign(actions, {
  reportSplashStage: stage => splash.setStage(stage),
  dismissSplash: reason => splash.dismiss(reason),
  isCompanionOpen: () => companionUI.isOpen(),
  closeCompanion: restoreFocus => companionUI.close(restoreFocus),
  toggleCompanion: () => companionUI.toggle(),
  focusCompanionRoster: () => companionUI.focusRoster(),
  showError: uiPanels.showError,
  showInteractionMessage: uiPanels.showInteractionMessage,
  showBoardingCue: uiPanels.showBoardingCue,
  isMenuOpen: uiPanels.isMenuOpen,
  isAnyOverlayOpen: () => uiPanels.isAnyOverlayOpen() || Boolean(state.threeEngine?.isWorldOverlayOpen?.()),
  isSliceOfLifeOverlayOpen: () => Boolean(state.threeEngine?.isWorldOverlayOpen?.()),
  handleSliceOfLifeKeyDown: event => Boolean(state.threeEngine?.handleWorldKeyDown?.(event)),
  openBrooklynLedger: page => Boolean(getActiveWorldPackage()?.openLedger?.(page || 1)),
  closeBrooklynLedger: () => Boolean(getActiveWorldPackage()?.closeLedger?.(true)),
  openVinylBrowser: idx => Boolean(getActiveWorldPackage()?.openVinylBrowser?.(idx)),
  closeVinylBrowser: () => Boolean(getActiveWorldPackage()?.closeVinylBrowser?.(true)),
  toggleHudVisibility: uiPanels.toggleHudVisibility,
  isPhotoMode: () => Boolean(state.photoMode),
  setPhotoMode: flag => {
    const next = Boolean(flag);
    state.photoMode = next;
    dom.shell.classList.toggle("photo-mode", next);
    if (next) dom.shell.classList.remove("hud-visible");
    else dom.shell.classList.add("hud-visible");
    if (dom.interactionPrompt && next) dom.interactionPrompt.hidden = true;
    if (dom.photoModeExitButton) dom.photoModeExitButton.hidden = !(next && state.touchMode);
    input.syncTouchControls();
    worldExtensions.setPhotoMode(next);
    return next;
  },
  togglePhotoMode: () => {
    const next = actions.setPhotoMode(!state.photoMode);
    uiPanels.showInteractionMessage(next ? "Photo mode ON (P or Esc to exit)." : "Photo mode OFF.");
    return next;
  },
  registerTravelMenu: uiPanels.registerTravelMenu,
  recordJournalEntry: uiPanels.recordJournalEntry,
  openCompanionFromMenu: uiPanels.openCompanionFromMenu,
  closeMenu: uiPanels.closeMenu,
  toggleMenu: uiPanels.toggleMenu,
  setInteractionPrompt: uiPanels.setInteractionPrompt,
  getCurrentInteraction: uiPanels.getCurrentInteraction,
  openStorefrontCard: uiPanels.openStorefrontCard,
  closeStorefrontCard: uiPanels.closeStorefrontCard,
  openNewspaper: uiPanels.openNewspaper,
  closeNewspaper: uiPanels.closeNewspaper,
  openTheaterPanel: theater.open,
  closeTheaterPanel: theater.close,
  handleTheaterKey: theater.handleKey,
  getActiveRendererEngine: () => renderer.getActiveEngine(),
  openAvatarPanel: avatarStudio.open,
  closeAvatarPanel: avatarStudio.close,
  openHomeEditorPanel: homeEditor.open,
  closeHomeEditorPanel: homeEditor.close,
  openEducationPanel: studyDesk.open,
  closeEducationPanel: studyDesk.close,
  openModerationPanel: moderation.open,
  closeModerationPanel: moderation.close,
  getNearbyArcadeCabinet: arcade.getNearbyArcadeCabinet,
  openArcadeCabinet: arcade.openArcadeCabinet,
  closeArcadePanel: arcade.closeArcadePanel,
  handleArcadeKey: arcade.handleArcadeKey,
  openGridViper: () => worldExtensions.onInteract({ kind: "arcade-cabinet" }),
  closeGridViper: () => false,
  isGridViperOpen: () => worldExtensions.isAnyOverlayOpen(),
  handleGridViperKey: event => worldExtensions.onKeyDown(event),
  isExtensionOverlayOpen: () => worldExtensions.isAnyOverlayOpen(),
  notifyExtensionInteract: event => worldExtensions.onInteract(event),
  handleExtensionKeyDown: event => worldExtensions.onKeyDown(event),
  tickExtensions: (dt, ctx) => worldExtensions.onTick(dt, ctx),
  getExtraExtensionPrompts: ctx => worldExtensions.getExtraPrompts(ctx),
  toggleErrands: () => false,
  completeErrand: id => worldExtensions.onInteract({ errandId: id }),
  setErrandsPhotoMode: flag => worldExtensions.setPhotoMode(flag),
  cycleCarRadio: () => getActiveAudioControls()?.cycleRadio?.() ?? null,
  isBlocked: worldTravel.isBlocked,
  crossedHomeDoor: worldTravel.crossedHomeDoor,
  crossedHomeExit: worldTravel.crossedHomeExit,
  crossedWorldPortal: worldTravel.crossedWorldPortal,
  enterHome: worldTravel.enterHome,
  exitHome: worldTravel.exitHome,
  transitionThroughPortal: worldTravel.transitionThroughPortal,
  travelThroughMenu: worldTravel.travelThroughMenu,
  switchBrooklynEngine: worldTravel.switchBrooklynEngine,
  toggleBrooklynEngine: worldTravel.toggleBrooklynEngine,
  getBrooklynEngineMenuState: worldTravel.getBrooklynEngineMenuState,
  leaveWorld: () => {
    theater.close({ restoreFocus: false });
    theater.pauseInWorld();
    audioBridge.dispose();
    state.threeEngine?.closeWorldOverlays?.(false);
    worldTravel.leaveWorld();
  },
  toggleSpatialAudio: audioBridge.toggle,
  getSpatialAudioMenuState: audioBridge.getMenuState,
  getBrooklynAudio: () => getActiveAudioControls()?.engine ?? null,
  toggleBrooklynAudio: () => {
    const audio = getActiveAudioControls();
    if (!audio?.toggleMute) return false;
    const muted = Boolean(audio.toggleMute());
    syncBrooklynAudioButton();
    return muted;
  },
  playCarHorn: () => Boolean(getActiveAudioControls()?.playCarHorn?.()),
  toggleMusicProp: (anchor, buildingId) => {
    const audio = getActiveAudioControls();
    if (!audio?.toggleMusicProp) return "";
    return audio.toggleMusicProp(anchor, buildingId);
  },
  applyInspectRotation: interactions.applyInspectRotation,
  endPropInspect: interactions.endPropInspect,
  updateDriving: interactions.updateDriving,
  handleEscape: interactions.handleEscape,
  lockPointer: input.lockPointer,
  updateResumeLook: input.updateResumeLook,
  resetTouchState: input.resetTouchState,
  syncTouchControls: input.syncTouchControls,
  releaseVehicleControls: eventName => state.threeEngine?.releaseControls(eventName),
  handleThreeKeyAction: code => {
    const handled = state.threeEngine?.handleKeyAction(code);
    if (handled && code === "KeyV") actions.syncCameraButton?.();
    return handled;
  },
  handleThreeEscape: () => Boolean(state.threeEngine?.handleEscape?.()),
  cycleCameraMode: () => Boolean(state.threeEngine?.handleKeyAction?.("KeyV")),
  getCameraMode: () => state.threeEngine?.getDiagnostics?.().cameraMode || "third-person",
  syncCameraButton: () => uiPanels.syncCameraToggle?.(),
  cycleQualityMode: () => {
    const res = state.threeEngine?.cycleQualityMode?.();
    uiPanels.syncQualityMenu?.();
    if (res) uiPanels.showInteractionMessage?.(`Quality: ${res.mode.toUpperCase()} (${res.effectiveTier})`);
    return res;
  },
  getQualityState: () => state.threeEngine?.getQualityState?.() || { mode: "auto", effectiveTier: "medium" },
  registerRendererHook: (hookName, handler, options) => renderer.registerHook(hookName, handler, options),
  notifyRendererSurface: (surfaceId, surfaceState, extra) => renderer.notifySurface(surfaceId, surfaceState, extra)
});

function updatePatrol(delta) {
  stepPatrolStates(
    state.world.patrolPeople,
    state.world.patrolObstacles,
    state.world.mode === "exterior" ? state.camera.position : null,
    delta,
    state.world.clockHour ?? 12
  );
}

// Dialogs that fully cover the street: freeze the 3D step after the last frame
// while they are open, then resume immediately on close. Side drawers (menu,
// companion) stay live so the world remains continuous behind them.
const HEAVY_OVERLAY_KEYS = ["arcadePanel", "newspaperPanel", "storefrontPanel", "theaterPanel", "avatarPanel", "homeEditorPanel", "educationPanel", "moderationPanel"];

function isHeavyOverlayOpen() {
  if (worldExtensions.isAnyOverlayOpen()) return true;
  for (const key of HEAVY_OVERLAY_KEYS) {
    if (dom[key]?.hidden === false) return true;
  }
  return false;
}

let loopStopped = false;
let rafId = 0;
let lastRenderErrorAt = -Infinity;
let resumeAudioAfterBfcache = false;
let pausedByVisibility = false;

function scheduleNextFrame(callback = render) {
  if (loopStopped || (pausedByVisibility && callback === render)) return 0;
  rafId = requestAnimationFrame(callback);
  return rafId;
}

function render(time) {
  if (loopStopped) return;
  try {
    renderFrameBody(time);
  } catch (err) {
    const now = Date.now();
    if (now - lastRenderErrorAt >= 5000) {
      lastRenderErrorAt = now;
      console.error("Render loop error (throttled to once per 5s):", err);
    }
  } finally {
    if (!loopStopped) scheduleNextFrame(render);
  }
}

function renderFrameBody(time) {
  if (!state.world) return;
  const delta = Math.min((time - state.previousFrame) / 1000 || 0, .05);
  state.previousFrame = time;
  if (state.activeEngine === "three" && state.threeEngine) {
    const overlayOpen = uiPanels.isAnyOverlayOpen();
    const intent = overlayOpen
      ? { throttle: 0, steer: 0, dive: 0, roll: 0, brake: 0, boost: 0, sprint: false, lookX: 0, lookY: 0, overlayOpen: true }
      : input.readThreeControlIntent(delta);
    // A hidden tab or a full-cover dialog skips only the heavy 3D step: the
    // last rendered frame stays on the canvas and the loop keeps servicing the
    // arcade, audio, and UI until the overlay closes or the tab returns.
    const splashEl = dom.splashScreen;
    const splashShowcaseActive = Boolean(splashEl && !splashEl.hidden && splashEl.classList.contains("is-loaded-showcase") && !splashEl.classList.contains("is-leaving"));
    if (!document.hidden && !isHeavyOverlayOpen() && !splashShowcaseActive) {
      state.threeEngine.update(delta, time, intent);
      if (!Array.isArray(state.camera.position) || state.camera.position.length !== 3) {
        state.camera.position = [0, 1.65, 8];
      }
      const copiedCamera = typeof state.threeEngine.copyCameraState === "function"
        && state.threeEngine.copyCameraState(state.camera.position, state.camera);
      if (!copiedCamera) {
        const diag = state.threeEngine.getDiagnostics();
        if (Array.isArray(diag.position)) {
          if (state.camera.position.length === 3 && diag.position.length >= 3) {
            state.camera.position[0] = diag.position[0];
            state.camera.position[1] = diag.position[1];
            state.camera.position[2] = diag.position[2];
          } else {
            state.camera.position = [...diag.position];
          }
        }
        if (typeof diag.yaw === "number") state.camera.yaw = diag.yaw;
        if (typeof diag.pitch === "number") state.camera.pitch = diag.pitch;
      }
      onFramePayloadScratch.delta = delta;
      onFramePayloadScratch.time = time;
      onFramePayloadScratch.world = state.world;
      onFramePayloadScratch.camera = state.camera;
      renderer.invokeHook("onFrame", onFramePayloadScratch);
    }
    const prompt = dom.shell.classList.contains("is-playing") && !overlayOpen && !state.photoMode
      ? state.threeEngine.getNearbyPrompt()
      : null;
    uiPanels.setInteractionPrompt(prompt);
    arcade.updateArcade(delta);
    audioBridge.update(delta);
    const moduleCtx = getModuleContext();
    worldExtensions.onTick(delta, moduleCtx);
    moduleRegistry.tick(delta, moduleCtx);
    input.updateResumeLook();
    input.syncTouchControls();
    uiPanels.updateCoordinates();
    return;
  }
  input.updateMovement(delta);
  updatePatrol(delta);
  renderer.renderFrame(state.world, state.camera, time);
  interactions.updateInteractionPrompt();
  interactions.updateZoneFeedback();
  interactions.updateSparringRing(delta);
  arcade.updateArcade(delta);
  audioBridge.update(delta);
  moduleRegistry.tick(delta, getModuleContext());
  input.updateResumeLook();
  input.syncTouchControls();
  uiPanels.updateCoordinates();
}

window.__MULYON_STAGE2A__ = Object.freeze({
  getActiveEngine: () => renderer.getActiveEngine(),
  getCurrentWorldPath: () => state.currentWorldPath,
  getMemoryInfo: () => renderer.getMemoryInfo(),
  getGlError: () => renderer.getGlError(),
  getSceneStats: () => renderer.getSceneStats(),
  triggerPortal: portalId => (state.threeEngine ? state.threeEngine.triggerPortal(portalId) : false),
  getKeysSize: () => state.keys.size,
  getWorldVisible: () => renderer.getWorldVisible()
});

window.__MULYON_STAGE2B__ = Object.freeze({
  getActiveEngine: () => state.activeEngine,
  getPreferredBrooklynEngine: () => state.preferredBrooklynEngine,
  switchBrooklynEngine: (engine, options) => worldTravel.switchBrooklynEngine(engine, options),
  getCurrentWorldPath: () => state.currentWorldPath,
  getMemoryInfo: () => window.__MULYON_STAGE2A__.getMemoryInfo(),
  getGlError: () => window.__MULYON_STAGE2A__.getGlError(),
  getSceneStats: () => window.__MULYON_STAGE2A__.getSceneStats(),
  triggerPortal: portalId => window.__MULYON_STAGE2A__.triggerPortal(portalId),
  triggerBoardingCutscene: kind => (state.threeEngine ? state.threeEngine.triggerBoardingCutscene(kind) : { ok: false }),
  skipBoardingCutscene: () => (state.threeEngine ? state.threeEngine.skipBoardingCutscene() : false),
  triggerPrompt: () => {
    const p = state.threeEngine?.getNearbyPrompt?.();
    if (!p) return null;
    p.onTrigger?.();
    return p.id;
  },
  setReducedMotion: flag => state.threeEngine?.setReducedMotion?.(flag) ?? Boolean(flag),
  travelTo: path => worldTravel.transitionThroughPortal({ id: "menu-travel", label: path, targetWorld: path }),
  getKeysSize: () => state.keys.size,
  getWorldVisible: () => window.__MULYON_STAGE2A__.getWorldVisible(),
  getLiveState: () => state.threeEngine?.getLiveState?.() ?? null,
  setQaState: opts => state.threeEngine?.setQaState?.(opts) ?? null,
  openGridViper: () => worldExtensions.onInteract({ kind: "arcade-cabinet" }),
  closeGridViper: () => false,
  setPhotoMode: flag => actions.setPhotoMode(flag),
  isPhotoMode: () => Boolean(state.photoMode)
});

uiPanels.bindEvents();
arcade.bindEvents();
theater.bindEvents();
avatarStudio.initialize();
avatarStudio.bindEvents();
homeEditor.initialize();
homeEditor.bindEvents();
studyDesk.bindEvents();
moderation.bindEvents();
input.bindEvents();
dom.photoModeExitButton?.addEventListener("click", () => {
  actions.setPhotoMode(false);
  uiPanels.showInteractionMessage("Photo mode OFF.");
});
window.addEventListener("pagehide", event => {
  if (event?.persisted) {
    // Mobile bfcache: freeze RAF and audio without tearing down WebGL or DOM.
    loopStopped = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    resumeAudioAfterBfcache = audioBridge.isEnabled();
    audioBridge.dispose();
    return;
  }
  loopStopped = true;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  removeAudioUnlockListeners();
  theater.dispose();
  splash.dispose();
  worldExtensions.disposeAll();
  renderer.dispose();
  audioBridge.dispose();
  moduleRegistry.disposeAll(getModuleContext());
});

window.addEventListener("pageshow", event => {
  if (!event?.persisted) return;
  if (renderer.isDisposed?.()) {
    window.location.reload();
    return;
  }
  pausedByVisibility = false;
  audioBridge.setPaused(false);
  if (loopStopped) {
    loopStopped = false;
    state.previousFrame = 0;
    scheduleNextFrame(render);
  }
  if (resumeAudioAfterBfcache) {
    resumeAudioAfterBfcache = false;
    if (!audioBridge.isEnabled()) audioBridge.toggle();
  }
});

// Background tabs on phones: suspend audio and stop scheduling frames instead
// of letting the browser clamp a still-running RAF loop. Only pause after the
// world exists so the boot/splash chain can finish if the tab is hidden early.
document.addEventListener("visibilitychange", () => {
  const hidden = Boolean(document.hidden);
  audioBridge.setPaused(hidden);
  state.previousFrame = 0;
  if (hidden) {
    if (!state.world) return;
    pausedByVisibility = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    input.resetTouchState?.();
    return;
  }
  if (!pausedByVisibility) return;
  pausedByVisibility = false;
  if (!loopStopped && state.world && !rafId) scheduleNextFrame(render);
});

companionUI.initialize();
input.detectTouchMode();
// Brief frame yield lets the lightweight 3D splash hero paint smoothly before
// heavy main-world GLB/shader compilation starts on integrated GPUs.
scheduleNextFrame(() => {
  setTimeout(() => {
    if (loopStopped) return;
    worldTravel.loadInitialWorld(() => {
      scheduleNextFrame(time => {
        render(time);
        // Let async GLBs/textures upload and compile shaders behind the calm golden M
        // before handing 100% of CPU/GPU to the Stage-2 360-degree splash showcase.
        setTimeout(() => {
          if (!loopStopped) scheduleNextFrame(() => splash.ready());
        }, 1400);
      });
    });
  }, 120);
});
