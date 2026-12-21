import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createArcadePanelController } from '../public/src/app/arcade-panel.js';
import { createInteractionController } from '../public/src/app/interaction-controller.js';
import { createUIPanels, MODE_CONTROLS } from '../public/src/app/ui-panels.js';
import { createWorldTravelController } from '../public/src/app/world-travel.js';
import { createInputController } from '../public/src/app/input-controller.js';
import { createModuleRegistry } from '../public/src/module-registry.js';
import { createSparringRingState } from '../public/src/sparring-ring.js';
import { resetTouchControls } from '../public/src/mobile-controls.js';
import { createTransitionGuardState } from '../public/src/door-transitions.js';
import { resolveWorldRegistry } from '../public/src/world-registry.js';
import {
  FIELD_JOURNAL_KEY,
  createEmptyFieldJournal,
  recordFieldJournalEntry,
  serializeFieldJournal
} from '../public/src/field-journal.js';

const ROOT = process.cwd();

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cls) => cls.forEach(c => set.add(c)),
    remove: (...cls) => cls.forEach(c => set.delete(c)),
    toggle: c => { if (set.has(c)) { set.delete(c); return false; } set.add(c); return true; },
    contains: c => set.has(c)
  };
}

function makeFakeElement(id = '', tagName = 'DIV') {
  const listeners = new Map();
  const children = [];
  const el = {
    id,
    tagName,
    hidden: true,
    textContent: '',
    dataset: {},
    style: {},
    attributes: {},
    classList: makeClassList(),
    isConnected: true,
    offsetParent: {},
    focused: false,
    width: 480,
    height: 360,
    focus() { el.focused = true; },
    setAttribute(k, v) { el.attributes[k] = String(v); },
    getAttribute(k) { return el.attributes[k]; },
    addEventListener(type, fn) { listeners.set(type, fn); },
    replaceChildren(...nodes) { children.length = 0; children.push(...nodes); },
    append(...nodes) { children.push(...nodes); },
    querySelector() { return null; },
    getContext(kind) {
      if (kind !== '2d') return null;
      return {
        fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left',
        fillRect() {}, strokeRect() {}, fillText() {},
        beginPath() {}, closePath() {}, arc() {}, ellipse() {}, fill() {}, stroke() {},
        save() {}, restore() {}, translate() {}, rotate() {},
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; }
      };
    },
    _children: children,
    _listeners: listeners
  };
  return el;
}

function withDomGlobals(fn) {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevHtmlEl = globalThis.HTMLElement;
  const prevPerf = globalThis.performance;
  class FakeHTMLElement {}
  const body = new FakeHTMLElement();
  const docListeners = new Map();
  const doc = {
    activeElement: body,
    body,
    hidden: false,
    pointerLockElement: null,
    baseURI: 'http://127.0.0.1/index.html',
    exitPointerLock() { doc.pointerLockElement = null; },
    createElement(tag) { return makeFakeElement('', tag.toUpperCase()); },
    querySelector() { return makeFakeElement(); },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { docListeners.set(type, fn); }
  };
  doc._listeners = docListeners;
  const win = {
    matchMedia: null,
    location: { origin: 'http://127.0.0.1' },
    addEventListener() {}
  };
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.HTMLElement = FakeHTMLElement;
  globalThis.performance = { now: () => 1000 };
  try {
    return fn({ doc, win, FakeHTMLElement });
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.HTMLElement = prevHtmlEl;
    globalThis.performance = prevPerf;
  }
}

test('arcade-panel.js locates nearby cabinet, opens/spends token, handles Escape, and steps', () => {
  withDomGlobals(({ doc }) => {
    const store = new Map();
    const arcadePanel = makeFakeElement('arcade-panel');
    const arcadeCanvas = makeFakeElement('arcade-canvas', 'CANVAS');
    const dom = {
      arcadePanel,
      arcadeCanvas,
      arcadeClose: makeFakeElement('arcade-exit', 'BUTTON'),
      arcadeStatus: makeFakeElement('arcade-status'),
      arcadeScore: makeFakeElement('arcade-score'),
      arcadeBalance: makeFakeElement('arcade-balance'),
      arcadeLeaderboard: makeFakeElement('arcade-leaderboard'),
      arcadePause: makeFakeElement('arcade-pause', 'BUTTON'),
      arcadeRestart: makeFakeElement('arcade-restart', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      storefrontPanel: makeFakeElement('storefront-panel')
    };
    const state = {
      camera: { position: [-2.2, 1.65, -1.6] },
      keys: new Set(['KeyW']),
      dragging: true,
      world: {
        activeHome: {
          interior: {
            furnishings: [{ type: 'arcade-cabinet', cabinetId: 'grid-viper', position: [-3.1, 0, -2.2] }]
          }
        }
      }
    };
    const moduleRegistry = createModuleRegistry();
    const controller = createArcadePanelController({
      dom,
      state,
      moduleRegistry,
      getModuleContext: () => ({}),
      getBrowserStorage: () => ({ getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }),
      actions: {
        endPropInspect() {},
        isMenuOpen: () => false,
        closeMenu() {},
        isCompanionOpen: () => false,
        closeCompanion() {},
        closeNewspaper() {},
        closeStorefrontCard() {}
      }
    });

    const nearby = controller.getNearbyArcadeCabinet();
    assert.ok(nearby && nearby.cabinetId === 'grid-viper');
    state.camera.position = [10, 1.65, 10];
    assert.equal(controller.getNearbyArcadeCabinet(), null);

    // The dialog must already be open when pointer lock is released, so the
    // async pointerlockchange handler never mistakes it for leaving the street.
    let panelOpenAtUnlock = null;
    doc.exitPointerLock = () => {
      panelOpenAtUnlock = arcadePanel.hidden === false;
      doc.pointerLockElement = null;
    };
    controller.openArcadeCabinet('grid-viper');
    assert.equal(panelOpenAtUnlock, true);
    assert.equal(arcadePanel.hidden, false);
    assert.equal(arcadeCanvas.focused, true);
    assert.ok(moduleRegistry.getActiveOverlays().includes('arcade'));
    assert.equal(state.keys.size, 0);
    assert.equal(state.dragging, false);

    let prevented = false;
    controller.handleArcadeKey({ code: 'KeyP', repeat: false, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(dom.arcadePause.textContent, 'Resume');

    controller.updateArcade(0.2);

    controller.handleArcadeKey({ code: 'Escape', preventDefault() {} });
    assert.equal(arcadePanel.hidden, true);
    assert.equal(moduleRegistry.getActiveOverlays().includes('arcade'), false);
  });
});

test('ui-panels.js manages overlays, HUD toggle, coordinates, and deduplicated prompts', () => {
  withDomGlobals(() => {
    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      interactionPrompt: makeFakeElement('interaction-prompt', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      newspaperClose: makeFakeElement('newspaper-close', 'BUTTON'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      storefrontClose: makeFakeElement('storefront-close', 'BUTTON'),
      arcadePanel: makeFakeElement('arcade-panel'),
      interactionMessage: makeFakeElement('interaction-message'),
      menuButton: makeFakeElement('menu-button', 'BUTTON'),
      menuPanel: makeFakeElement('menu-panel'),
      menuClose: makeFakeElement('menu-close', 'BUTTON'),
      menuSections: makeFakeElement('menu-sections'),
      connection: makeFakeElement('connection'),
      connectionLabel: makeFakeElement('connection-label'),
      errorMessage: makeFakeElement('error-message'),
      coordinates: makeFakeElement('world-coordinates')
    };
    const state = {
      camera: { position: [1.23, 1.65, -4.56] },
      keys: new Set(),
      dragging: false,
      touchMode: false,
      world: { data: { id: 'brooklyn-1984' }, mode: 'exterior' }
    };
    const ui = createUIPanels({
      dom,
      state,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      getBrowserStorage: () => null,
      actions: { isCompanionOpen: () => false, updateResumeLook() {}, lockPointer: () => false }
    });

    assert.equal(ui.isMenuOpen(), false);
    assert.equal(ui.isAnyOverlayOpen(), false);
    dom.arcadePanel.hidden = false;
    assert.equal(ui.isAnyOverlayOpen(), true);
    dom.arcadePanel.hidden = true;

    ui.toggleHudVisibility();
    assert.equal(dom.shell.classList.contains('hud-visible'), true);
    ui.updateCoordinates();
    assert.equal(dom.coordinates.textContent, 'X 1.2 · Z -4.6');

    ui.setInteractionPrompt({ id: 'test', label: 'READ', keyHint: 'E', onTrigger() {} });
    assert.equal(dom.interactionPrompt.hidden, false);
    assert.equal(ui.getCurrentInteraction().id, 'test');
    const firstChildrenCount = dom.interactionPrompt._children.length;
    ui.setInteractionPrompt({ id: 'test', label: 'READ', keyHint: 'E', onTrigger() {} });
    assert.equal(dom.interactionPrompt._children.length, firstChildrenCount);
    ui.setInteractionPrompt(null);
    assert.equal(dom.interactionPrompt.hidden, true);
    assert.equal(ui.getCurrentInteraction(), null);

    const prevErr = console.error;
    console.error = () => {};
    try {
      ui.showError('WebGL unavailable');
    } finally {
      console.error = prevErr;
    }
    assert.equal(dom.errorMessage.hidden, false);
    assert.equal(dom.connectionLabel.textContent, 'OFFLINE');
  });
});

test('interaction-controller.js applies inspect rotation limits and prioritizes Escape/prompts', () => {
  withDomGlobals(() => {
    const dom = {
      shell: makeFakeElement('shell'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      arcadePanel: makeFakeElement('arcade-panel')
    };
    dom.shell.classList.add('is-playing');
    const state = {
      camera: { position: [-4.25, 1.65, 8], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(),
      dragging: false,
      sparringRing: createSparringRingState(),
      world: {
        mode: 'exterior',
        heroCar: { position: [-4.25, 0, 8], yaw: 0, collider: {} },
        activeScene: { colliders: [] },
        inspect: {
          active: true,
          propId: 'vinyl-crate',
          pitch: 0,
          yaw: 0,
          rawPitch: 0,
          rawYaw: 0,
          limits: { minPitch: -20, maxPitch: 20, minYaw: -50, maxYaw: 50, snapDegrees: 10 }
        },
        inspectProps: [{ prop: { propId: 'vinyl-crate', label: 'Vinyl Crate' } }]
      }
    };
    let lastPrompt = null;
    let leftWorld = false;
    const controller = createInteractionController({
      dom,
      state,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        isMenuOpen: () => false,
        isCompanionOpen: () => false,
        setInteractionPrompt: p => { lastPrompt = p; },
        showInteractionMessage() {},
        recordJournalEntry() {},
        leaveWorld: () => { leftWorld = true; },
        isBlocked: () => false
      }
    });

    controller.applyInspectRotation(12, 60);
    assert.ok(state.world.inspect.yaw <= (50 * Math.PI) / 180 + 1e-9);
    controller.updateInteractionPrompt();
    assert.equal(lastPrompt.id, 'return-prop');

    controller.handleEscape();
    assert.equal(state.world.inspect.active, false);
    assert.equal(leftWorld, false);

    controller.updateInteractionPrompt();
    assert.equal(lastPrompt.id, 'enter-car');

    controller.handleEscape();
    assert.equal(leftWorld, true);
  });
});

test('world-travel.js checks bounds, colliders, doorways, and world portals', () => {
  withDomGlobals(() => {
    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      welcomeCard: makeFakeElement('welcome-card'),
      connectionLabel: makeFakeElement('connection-label'),
      worldName: makeFakeElement('world-name'),
      arcadePanel: makeFakeElement('arcade-panel'),
      storefrontPanel: makeFakeElement('storefront-panel')
    };
    const state = {
      camera: { position: [0, 1.65, 0], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(),
      world: {
        mode: 'exterior',
        activeScene: {
          movementBounds: { minX: -12, maxX: 12, minZ: -44, maxZ: 26 },
          colliders: [{ minX: 6.5, maxX: 12.5, minZ: 0, maxZ: 10 }]
        },
        homes: [{ id: 'marina', entryPlaneX: 6.5, entryDirection: 1, doorCenterZ: 1.9, doorwayWidth: 1.45, interior: { exitPlaneZ: 4.85 } }],
        activeHome: { id: 'marina', doorwayWidth: 1.45, interior: { exitPlaneZ: 4.85 } },
        portals: [{ id: 'to-gp', position: [0, -42.5], direction: -1, width: 2.8 }],
        patrolPeople: [{ currentX: 2, currentZ: 2 }]
      }
    };
    const travel = createWorldTravelController({
      dom,
      state,
      renderer: {},
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {}
    });

    assert.equal(travel.isBlocked(-15, 0), true);
    assert.equal(travel.isBlocked(7.0, 5.0), true);
    assert.equal(travel.isBlocked(0, 0), false);
    assert.equal(travel.crossedHomeDoor(6.0, 1.9, 7.0, 1.9)?.id, 'marina');
    assert.equal(travel.crossedHomeDoor(7.0, 1.9, 6.0, 1.9), null);
    assert.equal(travel.crossedHomeExit(0, 4.5, 0, 5.2), true);
    assert.equal(travel.crossedHomeExit(0, 5.2, 0, 4.5), false);
    assert.equal(travel.crossedWorldPortal(0, -42.0, 0, -43.0)?.id, 'to-gp');
    assert.equal(travel.crossedWorldPortal(0, -43.0, 0, -42.0), null);
  });
});

test('input-controller.js updates touch mode, resume look, and clamps movement against walls', () => {
  withDomGlobals(({ win }) => {
    win.matchMedia = () => ({ matches: false, addEventListener() {} });
    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      welcomeCard: makeFakeElement('welcome-card'),
      enterButton: makeFakeElement('enter-button', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      arcadePanel: makeFakeElement('arcade-panel'),
      resumeLookButton: makeFakeElement('resume-look-button', 'BUTTON'),
      touchControls: makeFakeElement('touch-controls'),
      touchStick: makeFakeElement('touch-stick'),
      touchStickThumb: makeFakeElement('touch-stick-thumb'),
      touchLookStick: makeFakeElement('touch-look-stick'),
      touchLookThumb: makeFakeElement('touch-look-thumb')
    };
    dom.canvas.requestPointerLock = () => Promise.resolve();
    dom.shell.classList.add('is-playing');
    const state = {
      camera: { position: [0, 1.65, 0], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(['KeyW']),
      touchState: resetTouchControls(),
      touchMode: false,
      touchControlsVisible: false,
      transitionGuard: createTransitionGuardState(),
      world: { mode: 'exterior', transitioning: false }
    };
    const input = createInputController({
      dom,
      state,
      renderer: { isSupported: () => true, resizeCanvas() {} },
      actions: {
        isAnyOverlayOpen: () => false,
        crossedHomeDoor: () => null,
        crossedWorldPortal: () => null,
        crossedHomeExit: () => false,
        isBlocked: (x, z) => z < -0.05
      }
    });

    input.detectTouchMode();
    assert.equal(state.touchMode, false);
    input.updateResumeLook();
    assert.equal(dom.resumeLookButton.hidden, false);
    input.syncTouchControls();
    assert.equal(state.touchControlsVisible, false);

    // Wall blocks -Z movement and zeros Z velocity
    input.updateMovement(0.05);
    assert.ok(state.camera.position[2] >= -0.05);
    assert.equal(state.camera.velocity[2], 0);
  });
});

test('diner arcade E: releasing pointer lock with the cabinet open keeps the intro hidden', () => {
  withDomGlobals(({ doc }) => {
    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      welcomeCard: makeFakeElement('welcome-card'),
      enterButton: makeFakeElement('enter-button', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      arcadePanel: makeFakeElement('arcade-panel'),
      resumeLookButton: makeFakeElement('resume-look-button', 'BUTTON'),
      touchControls: makeFakeElement('touch-controls'),
      touchStick: makeFakeElement('touch-stick'),
      touchStickThumb: makeFakeElement('touch-stick-thumb'),
      touchLookStick: makeFakeElement('touch-look-stick'),
      touchLookThumb: makeFakeElement('touch-look-thumb')
    };
    dom.canvas.requestPointerLock = () => Promise.resolve();
    dom.shell.classList.add('is-playing');
    doc.pointerLockElement = dom.canvas;
    const state = {
      activeEngine: 'webgl1',
      camera: { position: [0, 1.65, 0], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(),
      dragging: false,
      hadPointerLock: true,
      touchState: resetTouchControls(),
      touchMode: false,
      touchControlsVisible: false,
      transitionGuard: createTransitionGuardState(),
      world: { mode: 'interior', transitioning: false, inspect: { active: false } }
    };
    let leftWorld = 0;
    const input = createInputController({
      dom,
      state,
      renderer: { isSupported: () => true, resizeCanvas() {} },
      actions: {
        isAnyOverlayOpen: () => !dom.arcadePanel.hidden,
        isCompanionOpen: () => false,
        isMenuOpen: () => false,
        leaveWorld: () => { leftWorld += 1; },
        focusCompanionRoster() {},
        showInteractionMessage() {}
      }
    });
    input.bindEvents();
    const releasePointerLock = () => {
      doc.pointerLockElement = null;
      doc._listeners.get('pointerlockchange')();
    };

    // Pressing E at the cabinet claims the arcade overlay before unlocking.
    dom.arcadePanel.hidden = false;
    releasePointerLock();
    assert.equal(leftWorld, 0, 'the arcade cabinet must not pause back to the intro titles');
    assert.equal(dom.shell.classList.contains('is-playing'), true);

    // A plain unlock with no overlay still returns to the intro as before.
    dom.arcadePanel.hidden = true;
    state.hadPointerLock = true;
    doc.pointerLockElement = dom.canvas;
    releasePointerLock();
    assert.equal(leftWorld, 1);
  });
});

test('ui-panels.js declutters the menu into a main view, Controls cheat sheet, and Advanced submenu', () => {
  withDomGlobals(() => {
    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      interactionPrompt: makeFakeElement('interaction-prompt', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      newspaperClose: makeFakeElement('newspaper-close', 'BUTTON'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      storefrontClose: makeFakeElement('storefront-close', 'BUTTON'),
      arcadePanel: makeFakeElement('arcade-panel'),
      interactionMessage: makeFakeElement('interaction-message'),
      menuButton: makeFakeElement('menu-button', 'BUTTON'),
      menuPanel: makeFakeElement('menu-panel'),
      menuClose: makeFakeElement('menu-close', 'BUTTON'),
      menuSections: makeFakeElement('menu-sections'),
      connection: makeFakeElement('connection'),
      connectionLabel: makeFakeElement('connection-label'),
      errorMessage: makeFakeElement('error-message'),
      coordinates: makeFakeElement('world-coordinates')
    };
    dom.canvas.requestPointerLock = () => Promise.resolve();
    const state = {
      camera: { position: [0, 1.65, 0] },
      keys: new Set(),
      dragging: false,
      touchMode: false,
      world: { data: { id: 'brooklyn-1984', street: {}, buildings: [] }, mode: 'exterior' }
    };
    const ui = createUIPanels({
      dom,
      state,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      getBrowserStorage: () => null,
      actions: { isCompanionOpen: () => false, updateResumeLook() {}, lockPointer: () => false }
    });
    ui.openMenu();

    const findById = (node, id) => {
      if (node?.id === id) return node;
      for (const child of node?._children || []) {
        const found = findById(child, id);
        if (found) return found;
      }
      return null;
    };
    const collectIds = node => {
      const ids = [];
      (function walk(current) {
        if (current?.dataset?.menuItemId) ids.push(current.dataset.menuItemId);
        for (const child of current?._children || []) walk(child);
      })(node);
      return ids;
    };

    const mainIds = collectIds(dom.menuSections);
    for (const id of ['launcher-hub', 'pointer-lock', 'companion-toggle', 'avatar-studio', 'spatial-audio-toggle', 'field-journal-view', 'zone-rules']) {
      assert.ok(mainIds.includes(id), `main menu must include ${id}`);
    }
    assert.equal(mainIds.includes('pointer-free'), false, 'Keep cursor free is removed');
    assert.equal(mainIds.includes('home-editor'), false, 'preview demos live in Advanced');
    const findEntry = (node, id) => {
      if (node?.dataset?.menuItemId === id) return node;
      for (const child of node?._children || []) {
        const found = findEntry(child, id);
        if (found) return found;
      }
      return null;
    };
    const companionEntry = findEntry(dom.menuSections, 'companion-toggle');
    assert.ok(companionEntry);
    const companionCopy = companionEntry._children.find(child => child.className === 'menu-item-copy');
    assert.equal(companionCopy._children[0].textContent, 'Companion');
    assert.equal(companionCopy._children[1].textContent, 'Chat with your local guide and preferences.');

    const controlsToggle = findById(dom.menuSections, 'menu-controls-toggle');
    assert.ok(controlsToggle);
    assert.equal(controlsToggle.getAttribute('aria-expanded'), 'false');
    controlsToggle._listeners.get('click')();
    assert.equal(controlsToggle.getAttribute('aria-expanded'), 'true');
    const controlsPanel = findById(dom.menuSections, 'menu-controls');
    assert.equal(controlsPanel.hidden, false);
    assert.equal(controlsPanel._children.length, 9);

    findById(dom.menuSections, 'menu-advanced-open')._listeners.get('click')();
    const advancedIds = collectIds(dom.menuSections);
    for (const id of [
      'brooklyn-engine-toggle', 'field-journal-export', 'field-journal-reset',
      'media-captions', 'media-dubbing', 'media-speech-consent', 'media-disclosure', 'media-reset',
      'home-editor', 'education-study', 'moderation-safety', 'theater-screening'
    ]) {
      assert.ok(advancedIds.includes(id), `advanced view must include ${id}`);
    }
    assert.equal(advancedIds.includes('launcher-hub'), false);
    assert.ok(findById(dom.menuSections, 'menu-advanced-back'));

    findById(dom.menuSections, 'menu-advanced-back')._listeners.get('click')();
    assert.ok(collectIds(dom.menuSections).includes('launcher-hub'));
  });
});

test('ui-panels.js keeps one menu structure across street, ocean, and space and swaps Controls by mode', () => {
  withDomGlobals(() => {
    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      interactionPrompt: makeFakeElement('interaction-prompt', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      newspaperClose: makeFakeElement('newspaper-close', 'BUTTON'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      storefrontClose: makeFakeElement('storefront-close', 'BUTTON'),
      arcadePanel: makeFakeElement('arcade-panel'),
      interactionMessage: makeFakeElement('interaction-message'),
      menuButton: makeFakeElement('menu-button', 'BUTTON'),
      menuPanel: makeFakeElement('menu-panel'),
      menuClose: makeFakeElement('menu-close', 'BUTTON'),
      menuSections: makeFakeElement('menu-sections'),
      connection: makeFakeElement('connection'),
      connectionLabel: makeFakeElement('connection-label'),
      errorMessage: makeFakeElement('error-message'),
      coordinates: makeFakeElement('world-coordinates')
    };
    dom.canvas.requestPointerLock = () => Promise.resolve();
    const state = {
      camera: { position: [0, 1.65, 0] },
      keys: new Set(),
      dragging: false,
      touchMode: false,
      world: { data: { id: 'brooklyn-1984', street: {}, buildings: [] }, mode: 'exterior' }
    };
    const ui = createUIPanels({
      dom,
      state,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      getBrowserStorage: () => null,
      actions: { isCompanionOpen: () => false, updateResumeLook() {}, lockPointer: () => false }
    });

    const findById = (node, id) => {
      if (node?.id === id) return node;
      for (const child of node?._children || []) {
        const found = findById(child, id);
        if (found) return found;
      }
      return null;
    };
    const readMenu = () => {
      ui.openMenu();
      const ids = [];
      (function walk(node) {
        if (node?.dataset?.menuItemId) ids.push(node.dataset.menuItemId);
        for (const child of node?._children || []) walk(child);
      })(dom.menuSections);
      const headingCount = dom.menuSections._children.filter(child => child.className === 'menu-section').length;
      const controlsToggle = findById(dom.menuSections, 'menu-controls-toggle');
      controlsToggle._listeners.get('click')();
      const rows = findById(dom.menuSections, 'menu-controls')._children
        .map(row => [row._children[0].textContent, row._children[1]?.textContent]);
      const hasAdvanced = Boolean(findById(dom.menuSections, 'menu-advanced-open'));
      ui.closeMenu({ restoreFocus: false, relock: false });
      return { ids, headingCount, rows, hasAdvanced };
    };
    const asRows = list => list.map(entry => [entry.label, entry.keys]);

    const street = readMenu();
    state.world = { data: { id: 'real-world:ocean:harbor-reef-dive', environment: 'ocean' }, mode: 'exterior' };
    const ocean = readMenu();
    state.world = { data: { id: 'real-world:space:solar-orbit', environment: 'space' }, mode: 'exterior' };
    const space = readMenu();
    state.world = { data: { id: 'brooklyn-1984', street: {}, buildings: [] }, mode: 'exterior', driving: { active: true } };
    const driving = readMenu();

    assert.deepEqual(ocean.ids, street.ids, 'ocean menu keeps the same entries');
    assert.deepEqual(space.ids, street.ids, 'space menu keeps the same entries');
    assert.deepEqual(driving.ids, street.ids, 'driving keeps the same entries');
    assert.equal(new Set([street.headingCount, ocean.headingCount, space.headingCount, driving.headingCount]).size, 1, 'same section structure');
    assert.ok(street.hasAdvanced && ocean.hasAdvanced && space.hasAdvanced && driving.hasAdvanced);

    assert.deepEqual(street.rows, asRows(MODE_CONTROLS.walking));
    assert.deepEqual(ocean.rows, asRows(MODE_CONTROLS.submarine));
    assert.deepEqual(space.rows, asRows(MODE_CONTROLS.spaceship));
    assert.deepEqual(driving.rows, asRows(MODE_CONTROLS.driving));
    assert.deepEqual(
      ocean.rows.map(row => row[0]),
      ['Ascend', 'Dive', 'Steer', 'Throttle', 'Sonar', 'Light', 'Camera', 'Surface/Dock']
    );
    assert.deepEqual(ocean.rows[0], ['Ascend', 'Space / R']);
    assert.deepEqual(ocean.rows[1], ['Dive', 'Shift / Q / Ctrl']);

    ui.showBoardingCue('submarine');
    assert.match(dom.interactionMessage.textContent, /Space\/R ascend/);
    assert.equal(dom.interactionMessage.classList.contains('is-visible'), true);
    ui.showBoardingCue('spaceship');
    assert.match(dom.interactionMessage.textContent, /W\/S throttle/);
  });
});

test('ui-panels.js field journal copy pluralizes single discoveries', () => {
  withDomGlobals(() => {
    let journal = createEmptyFieldJournal();
    for (const [kind, targetId] of [['world', 'brooklyn-1984'], ['home', 'marina-diner'], ['newspaper', 'bulletin'], ['prop', 'vinyl-crate']]) {
      const recorded = recordFieldJournalEntry(journal, {
        kind,
        worldId: 'brooklyn-1984',
        targetId,
        label: targetId,
        detail: '',
        atMs: 1
      });
      assert.equal(recorded.ok, true);
      journal = recorded.journal;
    }
    const raw = serializeFieldJournal(journal).json;
    const storage = {
      getItem: key => (key === FIELD_JOURNAL_KEY ? raw : null),
      setItem() {},
      removeItem() {}
    };
    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      interactionPrompt: makeFakeElement('interaction-prompt', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      newspaperClose: makeFakeElement('newspaper-close', 'BUTTON'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      storefrontClose: makeFakeElement('storefront-close', 'BUTTON'),
      arcadePanel: makeFakeElement('arcade-panel'),
      interactionMessage: makeFakeElement('interaction-message'),
      menuButton: makeFakeElement('menu-button', 'BUTTON'),
      menuPanel: makeFakeElement('menu-panel'),
      menuClose: makeFakeElement('menu-close', 'BUTTON'),
      menuSections: makeFakeElement('menu-sections'),
      connection: makeFakeElement('connection'),
      connectionLabel: makeFakeElement('connection-label'),
      errorMessage: makeFakeElement('error-message'),
      coordinates: makeFakeElement('world-coordinates')
    };
    const state = {
      camera: { position: [0, 1.65, 0] },
      keys: new Set(),
      dragging: false,
      touchMode: false,
      world: { data: { id: 'brooklyn-1984' }, mode: 'exterior' }
    };
    const ui = createUIPanels({
      dom,
      state,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      getBrowserStorage: () => storage,
      actions: { isCompanionOpen: () => false, updateResumeLook() {}, lockPointer: () => false }
    });
    ui.openMenu();

    const findEntry = (node, id) => {
      if (node?.dataset?.menuItemId === id) return node;
      for (const child of node?._children || []) {
        const found = findEntry(child, id);
        if (found) return found;
      }
      return null;
    };
    const journalEntry = findEntry(dom.menuSections, 'field-journal-view');
    assert.ok(journalEntry);
    const copy = journalEntry._children.find(child => child.className === 'menu-item-copy');
    assert.equal(copy._children[0].textContent, 'Field Journal · 4 logged');
    assert.equal(copy._children[1].textContent, '1 world · 1 home · 1 newspaper · 1 prop');
  });
});

test('app.js entry module is statically structured cleanly without executing DOM globals', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/src/app.js'), 'utf8');
  for (const mod of [
    './app/arcade-panel.js',
    './app/ui-panels.js',
    './app/world-travel.js',
    './app/interaction-controller.js',
    './app/input-controller.js'
  ]) {
    assert.ok(src.includes(mod), `app.js must import ${mod}`);
  }
});

test('scripted acyclic import check: zero circular imports in renderer/ and app/, zero sibling/parent imports in app/', () => {
  const targets = [
    path.join(ROOT, 'public/src/world-renderer.js'),
    path.join(ROOT, 'public/src/app.js')
  ];
  for (const sub of ['public/src/renderer', 'public/src/app']) {
    const dir = path.join(ROOT, sub);
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
      targets.push(path.join(dir, file));
    }
  }

  const importRe = /import\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]/g;
  const graph = new Map();
  for (const filePath of targets) {
    const norm = path.resolve(filePath);
    const src = fs.readFileSync(norm, 'utf8');
    const deps = [];
    for (const match of src.matchAll(importRe)) {
      const resolved = path.resolve(path.dirname(norm), match[1]);
      deps.push(resolved);
      if (norm.includes(`${path.sep}public${path.sep}src${path.sep}app${path.sep}`)) {
        const relFromApp = path.relative(path.join(ROOT, 'public/src/app'), resolved);
        const isSiblingInApp = !relFromApp.startsWith('..') && relFromApp.endsWith('.js');
        assert.equal(isSiblingInApp, false, `app module ${path.basename(norm)} must not import sibling ${match[1]}`);
        assert.notEqual(resolved, path.resolve(ROOT, 'public/src/app.js'), `app module ${path.basename(norm)} must not import parent app.js`);
      }
    }
    graph.set(norm, deps);
  }

  // DFS cycle detection
  const visiting = new Set();
  const visited = new Set();
  function dfs(node, stack) {
    if (visited.has(node)) return;
    if (visiting.has(node)) {
      assert.fail(`Circular import detected: ${[...stack, node].map(p => path.relative(ROOT, p)).join(' -> ')}`);
    }
    visiting.add(node);
    for (const dep of graph.get(node) || []) {
      if (graph.has(dep)) dfs(dep, [...stack, node]);
    }
    visiting.delete(node);
    visited.add(node);
  }
  for (const node of graph.keys()) dfs(node, []);
  assert.ok(visited.size >= 14, `expected to check >= 14 modules, checked ${visited.size}`);
});

test('travel menu gates unrendered ocean, deep-sea, and space worlds while keeping Brooklyn worlds', () => {
  withDomGlobals(() => {
    const readJson = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    const registry = readJson('public/worlds/registry.json');
    const manifests = registry.manifests.map(entry => ({
      path: entry.path,
      manifest: readJson(`public/worlds/${entry.path}`)
    }));
    const resolution = resolveWorldRegistry({ registry, manifests });
    assert.equal(resolution.ok, true);
    assert.equal(resolution.worlds.length, 13);

    const dom = {
      canvas: makeFakeElement('world', 'CANVAS'),
      shell: makeFakeElement('shell'),
      interactionPrompt: makeFakeElement('interaction-prompt', 'BUTTON'),
      newspaperPanel: makeFakeElement('newspaper-panel'),
      newspaperClose: makeFakeElement('newspaper-close', 'BUTTON'),
      storefrontPanel: makeFakeElement('storefront-panel'),
      storefrontClose: makeFakeElement('storefront-close', 'BUTTON'),
      arcadePanel: makeFakeElement('arcade-panel'),
      interactionMessage: makeFakeElement('interaction-message'),
      menuButton: makeFakeElement('menu-button', 'BUTTON'),
      menuPanel: makeFakeElement('menu-panel'),
      menuClose: makeFakeElement('menu-close', 'BUTTON'),
      menuSections: makeFakeElement('menu-sections'),
      connection: makeFakeElement('connection'),
      connectionLabel: makeFakeElement('connection-label'),
      errorMessage: makeFakeElement('error-message'),
      coordinates: makeFakeElement('world-coordinates')
    };
    dom.shell.classList.add('is-playing');
    const state = {
      currentWorldPath: 'era/1980s/nyc/brooklyn/atlantic-ave.json',
      camera: { position: [0, 1.65, 0] },
      keys: new Set(),
      dragging: false,
      touchMode: false,
      world: { data: { id: 'brooklyn-1984' }, mode: 'exterior' }
    };
    const ui = createUIPanels({
      dom,
      state,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      getBrowserStorage: () => null,
      actions: { isCompanionOpen: () => false, updateResumeLook() {}, lockPointer: () => false }
    });

    ui.registerTravelMenu(resolution);
    ui.openMenu();

    const menuIds = [];
    function collect(node) {
      if (node?.dataset?.menuItemId) menuIds.push(node.dataset.menuItemId);
      for (const child of node?._children || []) collect(child);
    }
    collect(dom.menuSections);

    assert.ok(menuIds.includes('travel-era-1980s-nyc-brooklyn-greenpoint'));
    // Ocean and space are boarded physically in the street, never menu-teleported.
    assert.equal(menuIds.includes('travel-real-world-ocean-harbor-reef-dive'), false);
    assert.equal(menuIds.includes('travel-real-world-space-solar-orbit'), false);
    for (const id of menuIds) {
      assert.doesNotMatch(id, /^travel-.*(?:ocean|deep-sea|space)/i, `unexpected travel entry: ${id}`);
    }
  });
});

test('world-travel.js refuses menu travel to unrendered ocean and space paths before closing menu or building geometry', () => {
  withDomGlobals(() => {
    const messages = [];
    let closed = 0;
    let built = 0;
    const travel = createWorldTravelController({
      dom: {
        canvas: makeFakeElement('world', 'CANVAS'),
        shell: makeFakeElement('shell'),
        welcomeCard: makeFakeElement('welcome-card'),
        connectionLabel: makeFakeElement('connection-label'),
        worldName: makeFakeElement('world-name'),
        arcadePanel: makeFakeElement('arcade-panel'),
        storefrontPanel: makeFakeElement('storefront-panel')
      },
      state: { world: { driving: { active: false }, inspect: { active: false } } },
      renderer: { buildWorldGeometry() { built += 1; } },
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        showInteractionMessage(msg) { messages.push(msg); },
        closeMenu() { closed += 1; },
        endPropInspect() {}
      }
    });

    travel.travelThroughMenu('real-world/ocean/coral-atoll-lagoon.json');
    travel.travelThroughMenu('real-world/space/lunar-base.json');
    travel.travelThroughMenu('fiction/space/kepler-outpost.json');
    travel.travelThroughMenu('fiction/deep-sea/abyssal-trench.json');

    assert.equal(messages.length, 4);
    assert.equal(closed, 0);
    assert.equal(built, 0);
    for (const msg of messages) assert.match(msg, /coming soon/i);
  });
});
