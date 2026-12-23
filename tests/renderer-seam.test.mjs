import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  RENDERER_ENGINE_LEGACY,
  RENDERER_ENGINE_THREE,
  isBrooklynStreetData,
  normalizeEngineName,
  parseRendererPreferenceFromSearch,
  resolveInitialBrooklynEnginePreference
} from "../public/src/renderer-preference.js";
import {
  RENDERER_HOOK_NAMES,
  createRendererSeam
} from "../public/src/app/renderer-seam.js";
import { createWorldTravelController } from "../public/src/app/world-travel.js";
import { createModuleRegistry } from "../public/src/module-registry.js";
import * as streetGeometry from "../public/src/street-geometry.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const atlanticData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8")
);

function makeFakeDom() {
  return {
    canvas: { hidden: false, style: { display: "block" }, getContext: () => ({ getError: () => 0 }) },
    shell: { classList: { remove() {}, add() {}, contains: () => false } },
    welcomeCard: { classList: { remove() {}, add() {} } },
    worldLabels: { hidden: false },
    timeOfDayLabel: { textContent: "" },
    connectionLabel: { textContent: "" },
    worldName: { textContent: "" },
    arcadePanel: { hidden: true },
    storefrontPanel: { hidden: true }
  };
}

function makeFakeLegacyFactory({ supported = true, log = [] } = {}) {
  let createCalls = 0;
  return {
    getCreateCalls: () => createCalls,
    async load() {
      log.push("load-legacy");
      return {
        createWorldRenderer() {
          createCalls += 1;
          return {
            isSupported: () => supported,
            resizeCanvas: () => log.push("legacy-resize"),
            createWorldPrograms: name => {
              log.push(`legacy-programs:${name}`);
              return { name, data: null, exterior: null, portals: [], labels: [], colliders: [], movementBounds: { minX: -20, maxX: 20, minZ: -50, maxZ: 50 } };
            },
            buildWorldGeometry: (world, data) => {
              log.push(`legacy-build:${data.id}`);
              world.data = data;
              world.name = data.name;
              world.exterior = { movementBounds: data.movementBounds, colliders: [], labels: [] };
              world.portals = data.portals || [];
            },
            rebuildLabels: () => log.push("legacy-labels"),
            disposeWorldResources: () => log.push("legacy-dispose-world"),
            renderFrame: () => log.push("legacy-render")
          };
        }
      };
    }
  };
}

function makeFakeThreeFactory({ supported = true, initError = null, log = [], throwOnLoad = false } = {}) {
  let createCalls = 0;
  const threeCanvas = { hidden: true, style: {} };
  return {
    threeCanvas,
    getCreateCalls: () => createCalls,
    async load() {
      log.push("load-three");
      return {
        createThreeEngine() {
          createCalls += 1;
          return {
            getCanvas: () => threeCanvas,
            isSupported: () => supported,
            getInitError: () => initError,
            resize: () => log.push("three-resize"),
            loadWorld: data => {
              log.push(`three-load:${data.id}`);
              if (throwOnLoad) throw new Error("boom");
              threeCanvas.hidden = false;
            },
            unloadScene: () => {
              log.push("three-unload");
              threeCanvas.hidden = true;
            },
            getMemoryInfo: () => ({ geometries: 3, textures: 2, programs: 1, calls: 4, triangles: 50, dpr: 1 }),
            getGlError: () => 0,
            getDiagnostics: () => ({ environment: "street", worldId: atlanticData.id }),
            dispose: () => log.push("three-dispose")
          };
        }
      };
    }
  };
}

function withWorldGlobals(search, fn) {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevFetch = globalThis.fetch;
  globalThis.window = { location: { origin: "http://127.0.0.1", search }, devicePixelRatio: 1 };
  globalThis.document = { baseURI: "http://127.0.0.1/index.html", pointerLockElement: null };
  globalThis.fetch = async url => {
    const href = String(url);
    const rel = new URL(href).pathname.replace(/^\/worlds\//, "");
    const fullPath = path.join(ROOT, "public/worlds", rel);
    return {
      ok: true,
      status: 200,
      async json() {
        return JSON.parse(fs.readFileSync(fullPath, "utf8"));
      }
    };
  };
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
      globalThis.fetch = prevFetch;
    });
}

test("renderer-preference normalizes engine aliases, query params, overrides, and Brooklyn detection", () => {
  assert.equal(normalizeEngineName("three"), RENDERER_ENGINE_THREE);
  assert.equal(normalizeEngineName("THREEJS"), RENDERER_ENGINE_THREE);
  assert.equal(normalizeEngineName(" pbr "), RENDERER_ENGINE_THREE);
  assert.equal(normalizeEngineName("webgl1"), RENDERER_ENGINE_LEGACY);
  assert.equal(normalizeEngineName("legacy"), RENDERER_ENGINE_LEGACY);
  assert.equal(normalizeEngineName("classic"), RENDERER_ENGINE_LEGACY);
  assert.equal(normalizeEngineName("gl1"), RENDERER_ENGINE_LEGACY);
  assert.equal(normalizeEngineName("unknown", "fallback"), "fallback");
  assert.equal(normalizeEngineName(null, "fallback"), "fallback");

  assert.equal(parseRendererPreferenceFromSearch(""), null);
  assert.equal(parseRendererPreferenceFromSearch("?renderer=webgl1"), RENDERER_ENGINE_LEGACY);
  assert.equal(parseRendererPreferenceFromSearch("?engine=classic"), RENDERER_ENGINE_LEGACY);
  assert.equal(parseRendererPreferenceFromSearch("?brooklyn=gl1"), RENDERER_ENGINE_LEGACY);
  assert.equal(parseRendererPreferenceFromSearch("?renderer=pbr"), RENDERER_ENGINE_THREE);
  assert.equal(parseRendererPreferenceFromSearch("?renderer=nonsense"), null);

  assert.equal(resolveInitialBrooklynEnginePreference("", null), RENDERER_ENGINE_THREE);
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=webgl1", null), RENDERER_ENGINE_LEGACY);
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=webgl1", "three"), RENDERER_ENGINE_THREE);
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=three", "webgl1"), RENDERER_ENGINE_LEGACY);

  assert.equal(isBrooklynStreetData(atlanticData), true);
  assert.equal(isBrooklynStreetData({ environment: "ocean" }), false);
  assert.equal(isBrooklynStreetData(null), false);
});

test("seam lazy-loads Three.js by default without loading legacy WebGL1 and caches loaders", async () => {
  await withWorldGlobals("", async () => {
    const log = [];
    const dom = makeFakeDom();
    const state = {
      activeEngine: "webgl1",
      preferredBrooklynEngine: null,
      webgl1World: null,
      threeEngine: null,
      threeCanvas: null,
      world: null,
      currentWorldPath: "",
      camera: { position: [0, 1.65, 19], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set()
    };
    const legacy = makeFakeLegacyFactory({ supported: true, log });
    const three = makeFakeThreeFactory({ supported: true, log });
    const seam = createRendererSeam({
      dom,
      state,
      loadThreeEngineModule: three.load,
      loadLegacyRendererModule: legacy.load
    });
    const travel = createWorldTravelController({
      dom,
      state,
      renderer: seam,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        registerTravelMenu() {},
        recordJournalEntry() {},
        showInteractionMessage() {},
        releaseVehicleControls() {},
        resetTouchState() {}
      }
    });

    let readyCalls = 0;
    await travel.loadInitialWorld(() => { readyCalls += 1; });

    assert.equal(readyCalls, 1);
    assert.equal(state.activeEngine, "three");
    assert.equal(seam.hasLegacyRenderer(), false);
    assert.equal(legacy.getCreateCalls(), 0, "default Three.js boot must not load legacy WebGL1");
    assert.equal(three.getCreateCalls(), 1);
    assert.equal(dom.canvas.hidden, true);
    assert.equal(dom.worldLabels.hidden, true);
    assert.equal(seam.getActiveCanvas(), three.threeCanvas);

    // Calling getGlError while only Three.js is active must not probe legacy WebGL1 context.
    let legacyContextProbes = 0;
    dom.canvas.getContext = () => { legacyContextProbes += 1; return { getError: () => 0 }; };
    assert.equal(seam.getGlError(), 0);
    assert.equal(legacyContextProbes, 0);

    // Switching to legacy lazily loads and caches it exactly once.
    const sw1 = await travel.switchBrooklynEngine("webgl1", { announce: false });
    assert.equal(sw1.ok, true);
    assert.equal(state.activeEngine, "webgl1");
    assert.equal(seam.hasLegacyRenderer(), true);
    assert.equal(legacy.getCreateCalls(), 1);
    assert.equal(dom.canvas.hidden, false);
    assert.equal(dom.worldLabels.hidden, false);

    await seam.ensureLegacyRenderer();
    assert.equal(legacy.getCreateCalls(), 1, "legacy renderer must be cached");
  });
});

test("?renderer=webgl1 selects legacy fallback path and skips loading Three.js", async () => {
  await withWorldGlobals("?renderer=webgl1", async () => {
    const log = [];
    const dom = makeFakeDom();
    const state = {
      activeEngine: "webgl1",
      preferredBrooklynEngine: null,
      webgl1World: null,
      threeEngine: null,
      threeCanvas: null,
      world: null,
      currentWorldPath: "",
      camera: { position: [0, 1.65, 19], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set()
    };
    const legacy = makeFakeLegacyFactory({ supported: true, log });
    const three = makeFakeThreeFactory({ supported: true, log });
    const seam = createRendererSeam({
      dom,
      state,
      loadThreeEngineModule: three.load,
      loadLegacyRendererModule: legacy.load
    });
    const travel = createWorldTravelController({
      dom,
      state,
      renderer: seam,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        registerTravelMenu() {},
        recordJournalEntry() {},
        showInteractionMessage() {},
        releaseVehicleControls() {},
        resetTouchState() {}
      }
    });

    let ready = false;
    await travel.loadInitialWorld(() => { ready = true; });
    assert.equal(ready, true);
    assert.equal(state.activeEngine, "webgl1");
    assert.equal(three.getCreateCalls(), 0);
    assert.equal(legacy.getCreateCalls(), 1);
    assert.equal(dom.canvas.hidden, false);
  });
});

test("unsupported Three.js falls back to legacy WebGL1; unsupported WebGL1 reports error", async () => {
  await withWorldGlobals("", async () => {
    const dom = makeFakeDom();
    const state = {
      activeEngine: "webgl1",
      preferredBrooklynEngine: null,
      webgl1World: null,
      threeEngine: null,
      threeCanvas: null,
      world: null,
      currentWorldPath: "",
      camera: { position: [0, 1.65, 19], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set()
    };
    const errors = [];
    const legacyOk = makeFakeLegacyFactory({ supported: true });
    const threeUnsupported = makeFakeThreeFactory({ supported: false, initError: "No WebGL2" });
    const seam = createRendererSeam({
      dom,
      state,
      loadThreeEngineModule: threeUnsupported.load,
      loadLegacyRendererModule: legacyOk.load
    });
    const travel = createWorldTravelController({
      dom,
      state,
      renderer: seam,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        registerTravelMenu() {},
        recordJournalEntry() {},
        showError: msg => errors.push(msg),
        showInteractionMessage() {},
        releaseVehicleControls() {},
        resetTouchState() {}
      }
    });

    let ready = false;
    await travel.loadInitialWorld(() => { ready = true; });
    assert.equal(ready, true);
    assert.equal(state.activeEngine, "webgl1");
    assert.equal(errors.length, 0);
  });

  await withWorldGlobals("?renderer=webgl1", async () => {
    const dom = makeFakeDom();
    const state = {
      activeEngine: "webgl1",
      preferredBrooklynEngine: null,
      webgl1World: null,
      threeEngine: null,
      threeCanvas: null,
      world: null,
      currentWorldPath: "",
      camera: { position: [0, 1.65, 19], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set()
    };
    const errors = [];
    const dismissed = [];
    const seam = createRendererSeam({
      dom,
      state,
      loadThreeEngineModule: makeFakeThreeFactory({ supported: false }).load,
      loadLegacyRendererModule: makeFakeLegacyFactory({ supported: false }).load
    });
    const travel = createWorldTravelController({
      dom,
      state,
      renderer: seam,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        registerTravelMenu() {},
        recordJournalEntry() {},
        dismissSplash: reason => dismissed.push(reason),
        showError: msg => errors.push(msg),
        showInteractionMessage() {}
      }
    });

    let ready = false;
    await travel.loadInitialWorld(() => { ready = true; });
    assert.equal(ready, false);
    assert.deepEqual(dismissed, ["error"]);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /does not support WebGL/i);
  });
});

test("seam delegates resize, build, labels, render, and dispose cleanly across engines", async () => {
  const log = [];
  const dom = makeFakeDom();
  const state = { activeEngine: "webgl1", world: null, threeEngine: null, threeCanvas: null };
  const legacy = makeFakeLegacyFactory({ supported: true, log });
  const three = makeFakeThreeFactory({ supported: true, log });
  const seam = createRendererSeam({
    dom,
    state,
    loadThreeEngineModule: three.load,
    loadLegacyRendererModule: legacy.load
  });

  // Safe no-op before any engine loads.
  seam.resize();
  seam.resizeCanvas();
  assert.throws(() => seam.createWorldPrograms("test"), /not loaded/);

  await seam.ensureLegacyRenderer();
  const world = seam.createWorldPrograms("Brooklyn");
  seam.buildWorldGeometry(world, atlanticData);
  seam.rebuildLabels(world);
  seam.resize();
  seam.renderFrame(world, { position: [0, 1.65, 19], yaw: 0, pitch: 0 }, 16);
  seam.disposeWorldResources(world, world);

  await seam.ensureThreeEngine();
  seam.activateEngine("three");
  state.world = { id: "atlantic-1984", data: atlanticData };
  seam.resize();
  seam.unloadThreeScene();
  assert.deepEqual(seam.getMemoryInfo(), { geometries: 3, textures: 2, programs: 1, calls: 4, triangles: 50, dpr: 1 });
  seam.dispose();

  assert.ok(log.includes("legacy-resize"));
  assert.ok(log.includes(`legacy-build:${atlanticData.id}`));
  assert.ok(log.includes("legacy-labels"));
  assert.ok(log.includes("legacy-render"));
  assert.ok(log.includes("legacy-dispose-world"));
  assert.ok(log.includes("three-resize"));
  assert.ok(log.includes("three-unload"));
  assert.ok(log.includes("three-dispose"));
});

test("seam optional hooks fire on Three.js, safely no-op on legacy WebGL1, isolate errors, and honor unsubscribe/dispose", () => {
  const dom = makeFakeDom();
  const state = { activeEngine: "webgl1", world: { data: { id: "atlantic-1984" } }, threeEngine: null };
  const hookErrors = [];
  const seen = [];
  const seam = createRendererSeam({
    dom,
    state,
    onHookError: info => hookErrors.push(info)
  });

  assert.ok(RENDERER_HOOK_NAMES.includes("onSurfaceUpdate"));
  assert.throws(() => seam.registerHook("notAHook", () => {}), TypeError);
  assert.throws(() => seam.registerHook("onSurfaceUpdate", "nope"), TypeError);

  const unsubSurface = seam.registerHook("onSurfaceUpdate", ctx => seen.push(["surface", ctx.engine, ctx.surfaceId, ctx.state]));
  seam.registerHook("onSurfaceUpdate", () => { throw new Error("hook-failure"); });
  seam.registerHook("onFrame", ctx => seen.push(["frame", ctx.engine]), { engines: ["three", "webgl1"] });

  // Default Three-only surface hook safely no-ops when legacy WebGL1 is active.
  const skipped = seam.notifySurface("theater-screen", { approved: true });
  assert.equal(skipped.ok, true);
  assert.equal(skipped.invoked, 0);
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.engine, "webgl1");
  assert.equal(seen.length, 0);

  // Explicit dual-engine hook still runs on WebGL1.
  const frameWebgl1 = seam.invokeHook("onFrame", { delta: 0.016, time: 16 });
  assert.equal(frameWebgl1.invoked, 1);
  assert.deepEqual(seen, [["frame", "webgl1"]]);

  // On Three.js, surface hook runs and thrown error is isolated.
  state.activeEngine = "three";
  const delivered = seam.notifySurface("theater-screen", { approved: true, title: "Demo" });
  assert.equal(delivered.ok, false);
  assert.equal(delivered.invoked, 2);
  assert.equal(hookErrors.length, 1);
  assert.equal(hookErrors[0].hookName, "onSurfaceUpdate");
  assert.deepEqual(seen[1], ["surface", "three", "theater-screen", { approved: true, title: "Demo" }]);

  // Unsubscribe is idempotent.
  unsubSurface();
  unsubSurface();
  seen.length = 0;
  seam.notifySurface("theater-screen", { approved: false });
  assert.equal(seen.length, 0);

  // Dispose clears all registered hooks.
  seam.dispose();
  assert.equal(seam.invokeHook("onFrame", {}).invoked, 0);
});

test("deprecated world-renderer.js re-exports remain intact and match street-geometry.js", async () => {
  const legacyMod = await import("../public/src/world-renderer.js");
  assert.equal(typeof legacyMod.createWorldRenderer, "function");
  for (const key of [
    "SIDEWALK_TOP",
    "ASPHALT_TOP",
    "MANHOLE_TOP",
    "DRAIN_GRATE_TOP",
    "getStaticGroundY",
    "getStreetSurfaceHeight",
    "getPersonAnatomy",
    "getPersonCigarettePose",
    "getPersonCigaretteTip",
    "getStorefrontDoorZ",
    "getStorefrontDisplayPanels",
    "clampLabelScreenX"
  ]) {
    assert.equal(legacyMod[key], streetGeometry[key], `deprecated re-export ${key} drifted from street-geometry.js`);
  }
});

test("app controllers and decoupled tests contain zero static imports of world-renderer.js", () => {
  const staticImportRe = /^\s*import\s+[\s\S]*?from\s+["'][^"']*world-renderer\.js["']/m;
  for (const rel of [
    "public/src/app.js",
    "public/src/app/world-travel.js",
    "public/src/app/input-controller.js",
    "public/src/app/renderer-seam.js",
    "tests/night-lighting.test.mjs",
    "tests/split-renderer.test.mjs",
    "tests/world-placement.test.mjs"
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.doesNotMatch(src, staticImportRe, `${rel} must not statically import world-renderer.js`);
  }
});
