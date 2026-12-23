import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildInteriorGroup, resolveTheaterScreenDepthStack } from "../public/src/three/brooklyn-architecture.js";
import { QUALITY_PRESETS, resolveQualityProfile } from "../public/src/three/quality-profile.js";
import {
  THEATER_PROGRESS_QUANT_STEPS,
  THEATER_SCREEN_ASPECT,
  THEATER_SCREEN_DEFAULT_WORLD_SIZE,
  THEATER_SURFACE_ID,
  computeTheaterSurfaceDrawKey,
  createTheaterScreenSurface,
  resolveTheaterCanvasSize
} from "../public/src/three/theater-screen-surface.js";
import {
  buildTheaterScreenRenderState,
  drawTheaterScreen
} from "../public/src/theater-screen.js";
import {
  THEATER_DIRECTION_MODES,
  createTheaterPanel,
  normalizeTheaterDirectionMode,
  resolveTheaterDirection
} from "../public/src/app/theater-panel.js";
import { createInputController } from "../public/src/app/input-controller.js";
import { createRendererSeam } from "../public/src/app/renderer-seam.js";

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const atlantic = readJson("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const bijouHome = atlantic.homes.find(home => home.id === "corner-theater-interior");
const rightsManifest = readJson("../public/media/rights/theater-corner-rights.json");
const originalTrack = readJson("../public/media/tracks/theater-original-en-us.json");
const regionalTrack = readJson("../public/media/tracks/theater-regional-he-il.json");
const baseHref = "https://example.github.io/mul-yon/public/";

function createMockCanvasFactory() {
  const canvases = [];
  function createCanvas(width, height) {
    const calls = [];
    const ctx = {
      fillStyle: "",
      font: "",
      direction: "ltr",
      textAlign: "left",
      fillRect(x, y, w, h) {
        calls.push({ op: "fillRect", x, y, w, h, fillStyle: this.fillStyle });
      },
      fillText(text, x, y) {
        calls.push({ op: "fillText", text, x, y, fillStyle: this.fillStyle, font: this.font, direction: this.direction, textAlign: this.textAlign });
      }
    };
    const canvas = {
      width,
      height,
      calls,
      ctx,
      getContext(type) {
        return type === "2d" ? ctx : null;
      }
    };
    canvases.push(canvas);
    return canvas;
  }
  return { canvases, createCanvas };
}

function makeFakeElement(id, tagName = "DIV") {
  const listeners = new Map();
  return {
    id,
    tagName,
    hidden: false,
    textContent: "",
    dir: "",
    lang: "",
    value: "",
    max: "0",
    checked: false,
    disabled: false,
    focused: false,
    isConnected: true,
    offsetParent: {},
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

function makeTheaterDom() {
  const dom = {
    theaterPanel: makeFakeElement("theater-panel", "SECTION"),
    theaterClose: makeFakeElement("theater-close", "BUTTON"),
    theaterKicker: makeFakeElement("theater-kicker", "SPAN"),
    theaterTitle: makeFakeElement("theater-title", "H2"),
    theaterCaption: makeFakeElement("theater-caption", "P"),
    theaterStatus: makeFakeElement("theater-status", "P"),
    theaterPlay: makeFakeElement("theater-play", "BUTTON"),
    theaterSeek: makeFakeElement("theater-seek", "INPUT"),
    theaterTime: makeFakeElement("theater-time", "SPAN"),
    theaterVariant: makeFakeElement("theater-variant", "SELECT"),
    theaterDirection: makeFakeElement("theater-direction", "SELECT"),
    theaterSpeech: makeFakeElement("theater-speech", "INPUT"),
    theaterDisclosure: makeFakeElement("theater-disclosure", "P"),
    menuButton: makeFakeElement("menu-button", "BUTTON")
  };
  dom.theaterPanel.hidden = true;
  return dom;
}

function makeFetch(overrides = {}) {
  const byUrl = {
    [`${baseHref}media/rights/theater-corner-rights.json`]: overrides.rightsManifest ?? rightsManifest,
    [`${baseHref}media/tracks/theater-original-en-us.json`]: overrides.originalTrack ?? originalTrack,
    [`${baseHref}media/tracks/theater-regional-he-il.json`]: overrides.regionalTrack ?? regionalTrack
  };
  return async url => {
    if (!(url in byUrl)) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => structuredClone(byUrl[url]) };
  };
}

test("quality profile caps theater canvas on mobile (<= 512) and keeps crisp 16:9 desktop", () => {
  const desktop = resolveQualityProfile({ tier: "desktop" });
  const mobile = resolveQualityProfile({ tier: "mobile" });
  const dSize = resolveTheaterCanvasSize(desktop);
  const mSize = resolveTheaterCanvasSize(mobile);

  assert.deepEqual(dSize, { width: 1024, height: 576 });
  assert.deepEqual(mSize, { width: 512, height: 288 });
  assert.equal(QUALITY_PRESETS.desktop.theaterScreenTextureSize.width, 1024);
  assert.ok(mSize.width <= 512, "mobile canvas width must stay <= 512");
  assert.ok(Math.abs(dSize.width / dSize.height - THEATER_SCREEN_ASPECT) < 1e-6);
  assert.ok(Math.abs(mSize.width / mSize.height - THEATER_SCREEN_ASPECT) < 1e-6);

  // Even a custom oversized mobile preset is clamped to 512 while preserving 16:9.
  const clamped = resolveTheaterCanvasSize({ tier: "mobile", theaterScreenTextureSize: { width: 1280, height: 720 } });
  assert.deepEqual(clamped, { width: 512, height: 288 });
});

test("surface controller mounts on Bijou interior anchor, throttles uploads, and disposes once", () => {
  const woodTex = { map: null, bumpMap: null, roughnessMap: null };
  const interior = buildInteriorGroup({ THREE, home: bijouHome, woodTex, disposables: [] });
  const anchor = interior.userData.theaterScreenAnchor;
  assert.ok(anchor, "Bijou interior must expose a theaterScreenAnchor");
  assert.equal(anchor.name, "theater-screen-mount");
  assert.equal(anchor.userData.homeId, "corner-theater-interior");
  assert.ok(Math.abs(anchor.userData.width / anchor.userData.height - THEATER_SCREEN_ASPECT) < 1e-6);

  const factory = createMockCanvasFactory();
  const surface = createTheaterScreenSurface({
    THREE,
    qualityProfile: QUALITY_PRESETS.desktop,
    createCanvas: factory.createCanvas
  });

  assert.equal(surface.mount(anchor, { homeId: bijouHome.id }), true);
  assert.equal(factory.canvases.length, 1);
  assert.equal(factory.canvases[0].width, 1024);
  assert.equal(factory.canvases[0].height, 576);
  assert.equal(anchor.children.length, 1);

  const mesh = anchor.children[0];
  assert.equal(mesh.name, "theater-screen-surface");
  assert.equal(mesh.geometry.parameters.width, THEATER_SCREEN_DEFAULT_WORLD_SIZE.width);
  assert.equal(mesh.geometry.parameters.height, THEATER_SCREEN_DEFAULT_WORLD_SIZE.height);

  // Track exact single-owner disposal counts.
  let geoDisposes = 0;
  let matDisposes = 0;
  let texDisposes = 0;
  const origGeoDispose = mesh.geometry.dispose.bind(mesh.geometry);
  const origMatDispose = mesh.material.dispose.bind(mesh.material);
  const origTexDispose = mesh.material.map.dispose.bind(mesh.material.map);
  mesh.geometry.dispose = () => { geoDisposes += 1; origGeoDispose(); };
  mesh.material.dispose = () => { matDisposes += 1; origMatDispose(); };
  mesh.material.map.dispose = () => { texDisposes += 1; origTexDispose(); };

  // Initial mount draws the default-deny fallback slate once.
  assert.equal(surface.getDiagnostics().drawCount, 1);
  assert.equal(surface.getDiagnostics().uploadCount, 1);
  assert.equal(surface.getDiagnostics().fallback, true);

  // First approved playing state redraws and uploads.
  const baseState = {
    rightsApproved: true,
    status: "playing",
    trackId: "theater-corner-original-en-us",
    title: "Curtain Rise",
    locale: "en-US",
    cueId: "t1",
    positionMs: 100,
    durationMs: 6000,
    direction: "ltr",
    caption: { text: "House lights dim.", direction: "ltr" }
  };
  assert.equal(surface.updateState(baseState).updated, true);
  assert.equal(surface.getDiagnostics().drawCount, 2);
  assert.equal(surface.getDiagnostics().uploadCount, 2);

  // Identical state is throttled (no redraw, no GPU upload).
  const dup = surface.updateState(baseState);
  assert.equal(dup.updated, false);
  assert.equal(dup.reason, "throttled");
  assert.equal(surface.getDiagnostics().drawCount, 2);
  assert.equal(surface.getDiagnostics().uploadCount, 2);

  // Sub-quantized position tick (same whole second & quantized bucket) is throttled.
  const tinyTick = surface.updateState({ ...baseState, positionMs: 130 });
  assert.equal(tinyTick.updated, false);
  assert.equal(tinyTick.reason, "throttled");

  // Quantized progress tick advances draw/upload.
  const bigTick = surface.updateState({ ...baseState, positionMs: 1000 });
  assert.equal(bigTick.updated, true);
  assert.equal(surface.getDiagnostics().drawCount, 3);
  assert.equal(surface.getDiagnostics().uploadCount, 3);

  // Caption cue or direction change triggers immediate redraw/upload.
  const cueChange = surface.updateState({
    ...baseState,
    positionMs: 1000,
    cueId: "t2",
    direction: "rtl",
    caption: { text: "באולם הקולנוע", direction: "rtl" }
  });
  assert.equal(cueChange.updated, true);
  assert.equal(surface.getDiagnostics().drawCount, 4);
  assert.equal(surface.getDiagnostics().lastDirection, "rtl");

  // Hidden surface defers redraw until visibility is restored.
  surface.setVisible(false);
  const deferred = surface.updateState({ ...baseState, positionMs: 3000, cueId: "t3" });
  assert.equal(deferred.updated, false);
  assert.equal(deferred.reason, "hidden");
  assert.equal(surface.getDiagnostics().drawCount, 4);
  surface.setVisible(true);
  assert.equal(surface.getDiagnostics().drawCount, 5);
  assert.equal(surface.getDiagnostics().uploadCount, 5);

  // Dispose is idempotent and disposes geometry, material, and texture once each.
  surface.dispose();
  surface.dispose();
  assert.equal(geoDisposes, 1);
  assert.equal(matDisposes, 1);
  assert.equal(texDisposes, 1);
  assert.equal(anchor.children.length, 0);
  assert.equal(surface.updateState(baseState).reason, "disposed");
  assert.equal(surface.mount(anchor), false);
});

test("theater surface mounts clearly in front of the backing box with a facing slate", () => {
  const stack = resolveTheaterScreenDepthStack();
  assert.ok(stack.canvas - stack.rail >= 0.02 - 1e-9, "canvas clears the rail layer");
  assert.ok(stack.curtain - stack.canvas >= 0.02 - 1e-9, "curtain clears the canvas layer");

  const woodTex = { map: null, bumpMap: null, roughnessMap: null };
  const interior = buildInteriorGroup({ THREE, home: bijouHome, woodTex, disposables: [] });
  interior.updateMatrixWorld(true);
  const anchor = interior.userData.theaterScreenAnchor;
  const backing = interior.getObjectByName("theater-screen-backing");
  assert.ok(backing, "backing box is named for clearance checks");
  const backingFront = new THREE.Box3().setFromObject(backing).max.z;
  const anchorZ = anchor.getWorldPosition(new THREE.Vector3()).z;
  assert.ok(anchorZ - backingFront >= 0.05, `surface ${(anchorZ - backingFront).toFixed(3)}m in front of backing`);

  // Doorway trim never shares the front-wall plane.
  const wallFront = bijouHome.interior.size[2] / 2 + 0.1;
  for (const name of ["doorway-jamb", "doorway-header"]) {
    const trim = interior.getObjectByName(name);
    assert.ok(trim, `${name} exists`);
    const trimFront = trim.position.z + trim.geometry.parameters.depth / 2;
    assert.ok(wallFront - trimFront >= 0.005, `${name} front clears the wall face`);
  }

  const factory = createMockCanvasFactory();
  const surface = createTheaterScreenSurface({
    THREE,
    qualityProfile: QUALITY_PRESETS.desktop,
    createCanvas: factory.createCanvas
  });
  assert.equal(surface.mount(anchor, { homeId: bijouHome.id }), true);
  const mesh = anchor.children[0];
  mesh.updateMatrixWorld(true);
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(normal.z > 0.999, "surface faces the room (+Z)");
  assert.ok(
    factory.canvases[0].calls.some(c => c.op === "fillText" && c.text === "Playback unavailable"),
    "initial fallback slate text is drawn"
  );

  const approved = surface.updateState({
    rightsApproved: true,
    status: "playing",
    trackId: "theater-corner-original-en-us",
    caption: { text: "House lights dim." }
  });
  assert.equal(approved.updated, true);
  assert.equal(surface.getDiagnostics().approved, true);
  assert.equal(surface.getDiagnostics().fallback, false);
  surface.dispose();
});

test("computeTheaterSurfaceDrawKey quantizes progress deterministically", () => {
  const s1 = buildTheaterScreenRenderState({ rightsApproved: true, status: "playing", trackId: "t1", positionMs: 100, durationMs: 10000 });
  const s2 = buildTheaterScreenRenderState({ rightsApproved: true, status: "playing", trackId: "t1", positionMs: 120, durationMs: 10000 });
  const s3 = buildTheaterScreenRenderState({ rightsApproved: true, status: "playing", trackId: "t1", positionMs: 2500, durationMs: 10000 });
  assert.equal(
    computeTheaterSurfaceDrawKey(s1, { progressQuantSteps: THEATER_PROGRESS_QUANT_STEPS }),
    computeTheaterSurfaceDrawKey(s2, { progressQuantSteps: THEATER_PROGRESS_QUANT_STEPS })
  );
  assert.notEqual(
    computeTheaterSurfaceDrawKey(s1, { progressQuantSteps: THEATER_PROGRESS_QUANT_STEPS }),
    computeTheaterSurfaceDrawKey(s3, { progressQuantSteps: THEATER_PROGRESS_QUANT_STEPS })
  );
});

test("default-deny rights gating enforces fallback slate on denied or spoofed payloads", () => {
  const factory = createMockCanvasFactory();
  const anchor = new THREE.Group();
  const surface = createTheaterScreenSurface({
    THREE,
    qualityProfile: QUALITY_PRESETS.mobile,
    createCanvas: factory.createCanvas
  });
  surface.mount(anchor);

  // Spoofed { approved: true } without a trackId must still render fallback.
  const spoofed = surface.updateState({ approved: true, status: "playing", disclosure: "Rights missing." });
  assert.equal(spoofed.renderState.approved, false);
  assert.equal(spoofed.renderState.fallback, true);
  assert.equal(surface.getDiagnostics().approved, false);
  assert.equal(surface.getDiagnostics().fallback, true);

  const canvas = factory.canvases[0];
  assert.equal(canvas.width, 512);
  assert.equal(canvas.height, 288);
  assert.ok(canvas.calls.some(c => c.op === "fillText" && c.text === "Playback unavailable"));
  assert.ok(canvas.calls.some(c => c.op === "fillText" && c.text === "Rights missing."));

  surface.dispose();
});

test("drawTheaterScreen renders RTL captions right-aligned and LTR captions left-aligned", () => {
  const factory = createMockCanvasFactory();
  const canvas = factory.createCanvas(1024, 576);
  const rtlState = buildTheaterScreenRenderState(
    {
      rightsApproved: true,
      status: "playing",
      trackId: "theater-corner-regional-he-il",
      title: "Bijou",
      durationMs: 6000,
      positionMs: 1500,
      caption: { text: "באולם הקולנוע השכונתי", direction: "rtl" }
    },
    { width: 1024, height: 576 }
  );
  assert.equal(drawTheaterScreen(canvas.ctx, rtlState), true);
  const rtlCaptionCall = canvas.calls.find(c => c.op === "fillText" && c.text.includes("באולם"));
  assert.ok(rtlCaptionCall);
  assert.equal(rtlCaptionCall.direction, "rtl");
  assert.equal(rtlCaptionCall.textAlign, "right");
  assert.ok(rtlCaptionCall.x > 512, "RTL caption must anchor near the right edge");

  const ltrCanvas = factory.createCanvas(1024, 576);
  const ltrState = buildTheaterScreenRenderState(rtlState, { width: 1024, height: 576, directionOverride: "ltr" });
  assert.equal(drawTheaterScreen(ltrCanvas.ctx, ltrState), true);
  const ltrCaptionCall = ltrCanvas.calls.find(c => c.op === "fillText" && c.text.includes("באולם"));
  assert.ok(ltrCaptionCall);
  assert.equal(ltrCaptionCall.direction, "ltr");
  assert.equal(ltrCaptionCall.textAlign, "left");
  assert.ok(ltrCaptionCall.x < 100, "LTR caption must anchor near the left edge");
});

test("panel RTL/LTR controls, XSS safety, and keyboard shortcuts work without bleeding", async () => {
  assert.deepEqual([...THEATER_DIRECTION_MODES], ["auto", "ltr", "rtl"]);
  assert.equal(normalizeTheaterDirectionMode("RTL"), "rtl");
  assert.equal(normalizeTheaterDirectionMode("bogus"), "auto");
  assert.equal(resolveTheaterDirection("rtl", "auto"), "rtl");
  assert.equal(resolveTheaterDirection("rtl", "ltr"), "ltr");
  assert.equal(resolveTheaterDirection("ltr", "rtl"), "rtl");

  const xssPayload = "<img src=x onerror=alert(1)>";
  const xssTrack = {
    ...originalTrack,
    cues: originalTrack.cues.map((cue, index) => index === 0 ? { ...cue, subtitle: xssPayload } : cue)
  };
  const dom = makeTheaterDom();
  const state = {
    activeEngine: "three",
    world: { data: atlantic, mode: "interior", activeHome: bijouHome },
    keys: new Set(["KeyW"]),
    dragging: true
  };
  const published = [];
  const panel = createTheaterPanel({
    dom,
    state,
    actions: {
      notifyRendererSurface: (surfaceId, renderState) => published.push({ surfaceId, renderState }),
      getActiveRendererEngine: () => state.activeEngine
    },
    fetchImpl: makeFetch({ originalTrack: xssTrack }),
    baseHref: () => baseHref
  });
  panel.bindEvents();

  await panel.open();
  assert.ok(dom.theaterCaption.textContent.includes(xssPayload), "XSS payload stays plain textContent");
  assert.equal(dom.theaterCaption.dir, "ltr");

  // Viewer-local RTL override updates both panel and published surface state.
  panel.setDirectionMode("rtl");
  assert.equal(dom.theaterCaption.dir, "rtl");
  assert.equal(dom.theaterDirection.value, "rtl");
  assert.equal(published[published.length - 1].renderState.direction, "rtl");

  // Keyboard shortcuts handle playback, seek, and direction cycle, yielding to inputs/buttons.
  let prevented = 0;
  const preventDefault = () => { prevented += 1; };
  assert.equal(panel.handleKey({ code: "Space", target: dom.theaterPanel, preventDefault }), true);
  assert.equal(dom.theaterPlay.textContent, "Pause");
  assert.equal(panel.handleKey({ code: "ArrowRight", target: dom.theaterPanel, preventDefault }), true);
  assert.equal(dom.theaterSeek.value, "1000");
  assert.equal(panel.handleKey({ code: "KeyR", target: dom.theaterPanel, preventDefault }), true);
  assert.equal(panel.getDirectionMode(), "auto");
  assert.equal(prevented, 3);
  assert.equal(panel.handleKey({ code: "Space", target: dom.theaterSeek, preventDefault }), false);
  assert.equal(panel.handleKey({ code: "Space", target: dom.theaterPlay, preventDefault }), false);

  panel.dispose();

  // Verify zero innerHTML usage in theater-screen-surface.js and theater-panel.js.
  for (const rel of ["../public/src/three/theater-screen-surface.js", "../public/src/app/theater-panel.js"]) {
    const src = readFileSync(new URL(rel, import.meta.url), "utf8");
    assert.doesNotMatch(src, /innerHTML|outerHTML|document\.write/);
  }
});

test("legacy ?renderer=webgl1 safely no-ops Three.js hooks while #theater-panel stays usable", async () => {
  const dom = makeTheaterDom();
  const state = {
    activeEngine: "webgl1",
    world: { data: atlantic, mode: "interior", activeHome: bijouHome },
    keys: new Set(),
    dragging: false
  };
  const seam = createRendererSeam({ dom, state });
  const factory = createMockCanvasFactory();
  const surface = createTheaterScreenSurface({
    THREE,
    qualityProfile: QUALITY_PRESETS.mobile,
    registerHook: seam.registerHook,
    createCanvas: factory.createCanvas
  });
  const panel = createTheaterPanel({
    dom,
    state,
    actions: {
      registerRendererHook: seam.registerHook,
      notifyRendererSurface: seam.notifySurface,
      getActiveRendererEngine: seam.getActiveEngine
    },
    fetchImpl: makeFetch(),
    baseHref: () => baseHref
  });
  panel.bindEvents();

  const opened = await panel.open();
  assert.equal(opened.ok, true);
  assert.match(dom.theaterStatus.textContent, /requires Three\.js/i);
  assert.equal(surface.getDiagnostics().drawCount, 0, "WebGL1 must skip Three-only surface hook");
  const skipResult = seam.notifySurface(THEATER_SURFACE_ID, { rightsApproved: true, status: "playing", trackId: "t1" });
  assert.equal(skipResult.skipped, true);
  assert.equal(skipResult.invoked, 0);

  // Panel controls stay fully interactive under WebGL1.
  panel.togglePlay();
  assert.equal(dom.theaterPlay.textContent, "Pause");
  panel.selectVariant("he-IL");
  assert.equal(dom.theaterCaption.dir, "rtl");

  panel.dispose();
  surface.dispose();
  seam.dispose();
});

test("end-to-end seam flow synchronizes panel, in-world 3D screen, room exit auto-pause, and dispose", async () => {
  const dom = makeTheaterDom();
  const state = {
    activeEngine: "three",
    world: { data: atlantic, mode: "interior", activeHome: bijouHome },
    keys: new Set(),
    dragging: false
  };
  const seam = createRendererSeam({ dom, state });
  const woodTex = { map: null, bumpMap: null, roughnessMap: null };
  const interior = buildInteriorGroup({ THREE, home: bijouHome, woodTex, disposables: [] });
  const anchor = interior.userData.theaterScreenAnchor;
  const factory = createMockCanvasFactory();
  const surface = createTheaterScreenSurface({
    THREE,
    qualityProfile: QUALITY_PRESETS.desktop,
    registerHook: seam.registerHook,
    createCanvas: factory.createCanvas
  });
  surface.mount(anchor, { homeId: bijouHome.id });

  const panel = createTheaterPanel({
    dom,
    state,
    actions: {
      registerRendererHook: seam.registerHook,
      notifyRendererSurface: seam.notifySurface,
      getActiveRendererEngine: seam.getActiveEngine
    },
    fetchImpl: makeFetch(),
    baseHref: () => baseHref
  });
  panel.bindEvents();

  await panel.open();
  panel.togglePlay();
  panel.selectVariant("he-IL");
  assert.equal(surface.getDiagnostics().approved, true);
  assert.equal(surface.getDiagnostics().lastDirection, "rtl");

  // Closing the panel while inside the theater room keeps playback live on the 3D screen.
  panel.close({ restoreFocus: false });
  assert.equal(panel.isOpen(), false);
  assert.equal(panel.getSession().status, "playing");

  // Advancing via seam onFrame progresses playback to cue t2 on the 3D surface.
  for (let i = 0; i < 14; i += 1) {
    seam.invokeHook("onFrame", { delta: 0.25, time: i * 250, world: state.world });
  }
  assert.ok(panel.getSession().timeline.positionMs >= 3000);
  assert.equal(surface.getDiagnostics().fallback, false);

  // Walking out of the theater room auto-pauses in-world playback.
  state.world = { ...state.world, mode: "exterior", activeHome: null };
  seam.invokeHook("onFrame", { delta: 0.016, time: 4000, world: state.world });
  assert.equal(panel.getSession().status, "paused");
  assert.equal(surface.getDiagnostics().fallback, true);

  // Seam dispose cleans up the mounted surface and clears all hooks.
  seam.dispose();
  assert.equal(surface.getDiagnostics().disposed, true);
  assert.equal(anchor.children.length, 0);
  panel.dispose();
});

test("non-terminal onWorldDispose unmounts reversibly, clears stale frame, and allows remount", async () => {
  const dom = makeTheaterDom();
  const state = {
    activeEngine: "three",
    world: { data: atlantic, mode: "interior", activeHome: bijouHome },
    keys: new Set(),
    dragging: false
  };
  const seam = createRendererSeam({ dom, state });
  const factory = createMockCanvasFactory();
  const surface = createTheaterScreenSurface({
    THREE,
    qualityProfile: QUALITY_PRESETS.desktop,
    registerHook: seam.registerHook,
    createCanvas: factory.createCanvas
  });
  const published = [];
  const panel = createTheaterPanel({
    dom,
    state,
    actions: {
      registerRendererHook: seam.registerHook,
      notifyRendererSurface: (surfaceId, renderState, extra) => {
        published.push({ surfaceId, renderState, extra });
        return seam.notifySurface(surfaceId, renderState, extra);
      },
      getActiveRendererEngine: seam.getActiveEngine
    },
    fetchImpl: makeFetch(),
    baseHref: () => baseHref
  });
  panel.bindEvents();

  const anchor1 = new THREE.Group();
  assert.equal(surface.mount(anchor1, { homeId: bijouHome.id }), true);
  const mesh1 = anchor1.children[0];
  let geo1 = 0, mat1 = 0, tex1 = 0;
  const origGeo1 = mesh1.geometry.dispose.bind(mesh1.geometry);
  const origMat1 = mesh1.material.dispose.bind(mesh1.material);
  const origTex1 = mesh1.material.map.dispose.bind(mesh1.material.map);
  mesh1.geometry.dispose = () => { geo1 += 1; origGeo1(); };
  mesh1.material.dispose = () => { mat1 += 1; origMat1(); };
  mesh1.material.map.dispose = () => { tex1 += 1; origTex1(); };

  await panel.open();
  panel.togglePlay();
  assert.equal(surface.getDiagnostics().approved, true);
  assert.equal(surface.getDiagnostics().fallback, false);

  // Non-terminal world unload clears the frame to fallback slate and unmounts reversibly.
  seam.invokeHook("onWorldDispose", { world: state.world });
  assert.equal(surface.getDiagnostics().disposed, false);
  assert.equal(surface.getDiagnostics().mounted, false);
  assert.equal(surface.getDiagnostics().approved, false);
  assert.equal(surface.getDiagnostics().fallback, true);
  assert.equal(anchor1.children.length, 0);
  assert.equal(mesh1.material.map, null, "material.map must be detached before dispose");
  assert.equal(geo1, 1);
  assert.equal(mat1, 1);
  assert.equal(tex1, 1);
  const lastPublished = published[published.length - 1];
  assert.equal(lastPublished.renderState.approved, false);
  assert.equal(lastPublished.renderState.fallback, true);
  const firstCanvasLastTitle = [...factory.canvases[0].calls]
    .reverse()
    .find(c => c.op === "fillText" && c.y === Math.round(28 * (576 / 360)));
  assert.equal(firstCanvasLastTitle?.text, "Playback unavailable", "stale approved frame must be cleared to fallback slate");

  // Re-entering theater remounts cleanly on the same surface instance.
  const anchor2 = new THREE.Group();
  assert.equal(surface.mount(anchor2, { homeId: bijouHome.id }), true);
  assert.equal(surface.getDiagnostics().mounted, true);
  assert.equal(surface.getDiagnostics().fallback, true);
  assert.equal(anchor2.children.length, 1);

  const mesh2 = anchor2.children[0];
  let geo2 = 0, mat2 = 0, tex2 = 0;
  const origGeo2 = mesh2.geometry.dispose.bind(mesh2.geometry);
  const origMat2 = mesh2.material.dispose.bind(mesh2.material);
  const origTex2 = mesh2.material.map.dispose.bind(mesh2.material.map);
  mesh2.geometry.dispose = () => { geo2 += 1; origGeo2(); };
  mesh2.material.dispose = () => { mat2 += 1; origMat2(); };
  mesh2.material.map.dispose = () => { tex2 += 1; origTex2(); };

  await panel.open();
  panel.togglePlay();
  assert.equal(surface.getDiagnostics().approved, true);
  assert.equal(surface.getDiagnostics().fallback, false);

  // Terminal seam.dispose() tears down hooks and disposes second GPU resource set once.
  seam.dispose();
  assert.equal(surface.getDiagnostics().disposed, true);
  assert.equal(anchor2.children.length, 0);
  assert.equal(geo2, 1);
  assert.equal(mat2, 1);
  assert.equal(tex2, 1);
  assert.equal(surface.mount(anchor2), false);
  panel.dispose();
});

test("surface rejects arbitrary trackId without explicit rightsApproved flag", () => {
  const factory = createMockCanvasFactory();
  const anchor = new THREE.Group();
  const surface = createTheaterScreenSurface({
    THREE,
    qualityProfile: QUALITY_PRESETS.mobile,
    createCanvas: factory.createCanvas
  });
  surface.mount(anchor);

  const result = surface.updateState({
    status: "playing",
    trackId: "spoofed-x",
    caption: { text: "unauthorized" }
  });
  assert.equal(result.renderState.approved, false);
  assert.equal(result.renderState.fallback, true);
  assert.equal(surface.getDiagnostics().approved, false);
  assert.equal(surface.getDiagnostics().fallback, true);
  assert.ok(factory.canvases[0].calls.some(c => c.op === "fillText" && c.text === "Playback unavailable"));
  surface.dispose();
});

test("panel onFrame dirty-gates notifyRendererSurface during 60fps playback", async () => {
  const dom = makeTheaterDom();
  const state = {
    activeEngine: "three",
    world: { data: atlantic, mode: "interior", activeHome: bijouHome },
    keys: new Set(),
    dragging: false
  };
  const seam = createRendererSeam({ dom, state });
  let notifyCount = 0;
  const panel = createTheaterPanel({
    dom,
    state,
    actions: {
      registerRendererHook: seam.registerHook,
      notifyRendererSurface: (surfaceId, renderState, extra) => {
        notifyCount += 1;
        return seam.notifySurface(surfaceId, renderState, extra);
      },
      getActiveRendererEngine: seam.getActiveEngine
    },
    fetchImpl: makeFetch(),
    baseHref: () => baseHref
  });
  panel.bindEvents();

  await panel.open();
  panel.togglePlay();
  panel.close({ restoreFocus: false });

  notifyCount = 0;
  for (let i = 0; i < 60; i += 1) {
    seam.invokeHook("onFrame", { delta: 1 / 60, time: i * 16.67, world: state.world });
  }
  assert.ok(notifyCount > 0 && notifyCount <= 12, `expected throttled panel notifications over 60 frames, got ${notifyCount}`);

  // Immediate direction change bypasses frame wait and notifies right away.
  const beforeDir = notifyCount;
  panel.setDirectionMode("rtl");
  assert.equal(notifyCount, beforeDir + 1);

  panel.dispose();
  seam.dispose();
});

test("onWorldLoad resets session on round-trip world travel even when mediaId matches", async () => {
  const dom = makeTheaterDom();
  const state = {
    activeEngine: "three",
    world: { data: atlantic, mode: "interior", activeHome: bijouHome },
    keys: new Set(),
    dragging: false
  };
  const seam = createRendererSeam({ dom, state });
  let fetchCount = 0;
  const baseFetch = makeFetch();
  const panel = createTheaterPanel({
    dom,
    state,
    actions: {
      registerRendererHook: seam.registerHook,
      notifyRendererSurface: seam.notifySurface,
      getActiveRendererEngine: seam.getActiveEngine
    },
    fetchImpl: async url => {
      fetchCount += 1;
      return baseFetch(url);
    },
    baseHref: () => baseHref
  });
  panel.bindEvents();

  await panel.open();
  assert.equal(fetchCount, 3);
  assert.ok(panel.getSession());

  // Uninterrupted same-world refresh preserves session.
  seam.invokeHook("onWorldLoad", { world: state.world, data: atlantic });
  assert.ok(panel.getSession());

  // Round-trip: Brooklyn -> Space -> Brooklyn (same mediaId, new object) resets session.
  const spaceData = { id: "solar-orbit", name: "Solar Orbit", environment: "space", homes: [] };
  seam.invokeHook("onWorldLoad", { world: { data: spaceData }, data: spaceData });
  assert.equal(panel.getSession(), null);

  const brooklynReloaded = structuredClone(atlantic);
  state.world = { data: brooklynReloaded, mode: "interior", activeHome: bijouHome };
  seam.invokeHook("onWorldLoad", { world: state.world, data: brooklynReloaded });
  assert.equal(panel.getSession(), null);

  // Re-opening must re-fetch rights & tracks.
  await panel.open();
  assert.equal(fetchCount, 6);

  // Direct switch to another world sharing the same mediaId also resets session.
  const twinWorld = { ...structuredClone(atlantic), id: "brooklyn-twin", zones: { worldId: "brooklyn-twin" } };
  state.world = { data: twinWorld, mode: "interior", activeHome: twinWorld.homes.find(h => h.id === "corner-theater-interior") };
  seam.invokeHook("onWorldLoad", { world: state.world, data: twinWorld });
  assert.equal(panel.getSession(), null);

  panel.dispose();
  seam.dispose();
});

test("input-controller routes theater keys and Escape before actions.handleEscape", async () => {
  const prevWindow = globalThis.window;
  const prevDoc = globalThis.document;
  const winListeners = new Map();
  const docListeners = new Map();
  const fakeBody = { focus() {}, isConnected: true, hidden: false, offsetParent: {} };

  globalThis.window = {
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    }
  };
  globalThis.document = {
    body: fakeBody,
    activeElement: fakeBody,
    pointerLockElement: null,
    hidden: false,
    exitPointerLock() {},
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    }
  };

  try {
    const theaterDom = makeTheaterDom();
    const dom = {
      ...theaterDom,
      canvas: makeFakeElement("world", "CANVAS"),
      shell: makeFakeElement("shell", "DIV"),
      welcomeCard: makeFakeElement("welcome-card", "DIV"),
      enterButton: makeFakeElement("enter-button", "BUTTON"),
      newspaperPanel: makeFakeElement("newspaper-panel", "SECTION"),
      storefrontPanel: makeFakeElement("storefront-panel", "SECTION"),
      arcadePanel: makeFakeElement("arcade-panel", "SECTION"),
      resumeLookButton: makeFakeElement("resume-look-button", "BUTTON"),
      touchControls: makeFakeElement("touch-controls", "DIV"),
      touchStick: makeFakeElement("touch-stick", "DIV"),
      touchStickThumb: makeFakeElement("touch-stick-thumb", "DIV"),
      touchLookStick: makeFakeElement("touch-look-stick", "DIV"),
      touchLookThumb: makeFakeElement("touch-look-thumb", "DIV")
    };
    dom.newspaperPanel.hidden = true;
    dom.storefrontPanel.hidden = true;
    dom.arcadePanel.hidden = true;
    dom.theaterPanel.hidden = true;

    const state = {
      activeEngine: "three",
      world: { data: atlantic, mode: "interior", activeHome: bijouHome },
      keys: new Set(),
      dragging: false
    };
    let escapeCalls = 0;
    let threeKeyCalls = 0;

    const panel = createTheaterPanel({
      dom: theaterDom,
      state,
      actions: {
        getActiveRendererEngine: () => state.activeEngine
      },
      fetchImpl: makeFetch(),
      baseHref: () => baseHref
    });
    const controller = createInputController({
      dom,
      state,
      renderer: { getActiveCanvas: () => dom.canvas },
      actions: {
        handleTheaterKey: panel.handleKey,
        handleEscape: () => { escapeCalls += 1; },
        handleThreeKeyAction: () => { threeKeyCalls += 1; return true; },
        isAnyOverlayOpen: () => !dom.theaterPanel.hidden,
        isCompanionOpen: () => false,
        isMenuOpen: () => false,
        showInteractionMessage() {},
        releaseVehicleControls() {}
      }
    });
    controller.bindEvents();

    const dispatchKey = (code, target = dom.theaterPanel) => {
      let prevented = false;
      const event = {
        code,
        target,
        timeStamp: 100,
        preventDefault() { prevented = true; }
      };
      for (const fn of winListeners.get("keydown") || []) fn(event);
      return prevented;
    };

    const opener = makeFakeElement("custom-opener", "BUTTON");
    await panel.open({ returnFocus: opener });
    assert.equal(panel.isOpen(), true);

    // Space / ArrowRight / KeyW do not leak to world input while theater panel is open.
    assert.equal(dispatchKey("Space"), true);
    assert.equal(dispatchKey("ArrowRight"), true);
    assert.equal(dispatchKey("KeyW"), false);
    assert.equal(state.keys.size, 0);
    assert.equal(threeKeyCalls, 0);

    // Escape closes via handleTheaterKey (even from #theater-seek) without calling actions.handleEscape.
    assert.equal(dispatchKey("Escape", dom.theaterSeek), true);
    assert.equal(panel.isOpen(), false);
    assert.equal(escapeCalls, 0);
    assert.equal(opener.focused, true);

    // Once closed, Escape routes to actions.handleEscape normally.
    dispatchKey("Escape", dom.canvas);
    assert.equal(escapeCalls, 1);

    panel.dispose();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDoc;
  }
});
