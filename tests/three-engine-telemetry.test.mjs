import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const STUB_MODULES = new Map([
  ["three", `
    export const ACESFilmicToneMapping = 1;
    export const SRGBColorSpace = "srgb";
    export const PCFShadowMap = 2;
    export class WebGLRenderer {
      constructor(opts) {
        globalThis.__threeEngineTestRendererOptions = opts || {};
        this.toneMapping = 0;
        this.toneMappingExposure = 1;
        this.outputColorSpace = "";
        this.shadowMap = { enabled: false, type: 0, needsUpdate: false };
        this.info = globalThis.__threeEngineTestRendererInfo || {
          memory: { geometries: 0, textures: 0 },
          render: { calls: 0, triangles: 0, lines: 0, points: 0 },
          programs: []
        };
        this.renderLists = { dispose() {} };
      }
      setPixelRatio() {}
      setSize() {}
      clear() {}
      render() {
        const state = globalThis.__threeEngineTestAdapterState;
        if (state?.events) state.events.push("render");
      }
      getContext() {
        return {
          RENDERER: 0x1F01,
          getError: () => 0,
          getExtension: name => (name === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null),
          getParameter: pname => {
            if (pname === 0x9246) return globalThis.__threeEngineTestUnmaskedRenderer || "";
            if (pname === 0x1F01) return "WebGL Stub";
            return "";
          }
        };
      }
      dispose() {}
    }
  `],
  ["cannon-es", "export default {};"],
  ["three/addons/loaders/GLTFLoader.js", "export class GLTFLoader {}"],
  ["three/addons/loaders/HDRLoader.js", "export class HDRLoader {}"],
  ["three/addons/objects/Sky.js", "export class Sky {}"],
  ["three/addons/utils/SkeletonUtils.js", "export const clone = o => o;"],
  ["../worlds/world-package-loader.js", `
    export function buildWorldPackageIndex() {
      return { packages: [], byId: new Map(), byLegacyId: new Map(), byDataFile: new Map(), byEnvironment: new Map() };
    }
    export function resolvePackageForWorld(_idx, data) {
      if (data?.environment === "ocean") return { id: "ocean-reef", entryRelPath: "packages/ocean-reef/index.js" };
      if (data?.environment === "space") return { id: "space-orbit", entryRelPath: "packages/space-orbit/index.js" };
      if (data?.street && Array.isArray(data?.buildings)) return { id: "brooklyn-1984", entryRelPath: "packages/brooklyn-1984/index.js" };
      return null;
    }
    export async function loadWorldPackageModule(pkg) {
      if (pkg.id === "ocean-reef") {
        const m = await import("./ocean-scene-adapter.js");
        return { createWorldPackage: ctx => m.createOceanSceneAdapter(ctx) };
      }
      if (pkg.id === "space-orbit") {
        const m = await import("./space-scene-adapter.js");
        return { createWorldPackage: ctx => m.createSpaceSceneAdapter(ctx) };
      }
      if (pkg.id === "brooklyn-1984") {
        const m = await import("./brooklyn-scene-adapter.js");
        return { createWorldPackage: ctx => m.createBrooklynSceneAdapter(ctx) };
      }
      throw new Error("Unsupported Three.js environment: " + (pkg?.id || "unknown"));
    }
  `],
  ["./ocean-scene-adapter.js", `
    export function createOceanSceneAdapter({ data }) {
      const state = globalThis.__threeEngineTestAdapterState;
      const failOnId = state?.failOnWorldId;
      const failOnLabel = String(data?.id || "ocean");
      if (failOnId && failOnLabel === failOnId) {
        state.failBuildCalls = (state.failBuildCalls || 0) + 1;
        throw new Error(state.failBuildMessage || "simulated ocean adapter build failure");
      }
      return {
        scene: { kind: "ocean-scene" },
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update() {},
        handleKeyAction: () => false,
        getNearbyPrompt: () => null,
        getTelemetryText: () => "",
        triggerPortal: () => false,
        getDiagnostics: () => ({ id: data?.id || "ocean" }),
        getStreamStats: () => state?.schedulerStats || null,
        dispose() {
          state.oceanDisposeCalls = (state.oceanDisposeCalls || 0) + 1;
          state.disposedWorldIds = state.disposedWorldIds || [];
          state.disposedWorldIds.push(failOnLabel);
        }
      };
    }
  `],
  ["./space-scene-adapter.js", `
    export function createSpaceSceneAdapter({ data }) {
      const state = globalThis.__threeEngineTestAdapterState;
      const failOnId = state?.failOnWorldId;
      const failOnLabel = String(data?.id || "space");
      if (failOnId && failOnLabel === failOnId) {
        state.failBuildCalls = (state.failBuildCalls || 0) + 1;
        throw new Error(state.failBuildMessage || "simulated space adapter build failure");
      }
      return {
        scene: { kind: "space-scene" },
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update() {},
        handleKeyAction: () => false,
        getNearbyPrompt: () => null,
        getTelemetryText: () => "",
        triggerPortal: () => false,
        getDiagnostics: () => ({ id: data?.id || "space" }),
        dispose() {
          state.spaceDisposeCalls = (state.spaceDisposeCalls || 0) + 1;
          state.disposedWorldIds = state.disposedWorldIds || [];
          state.disposedWorldIds.push(failOnLabel);
        }
      };
    }
  `],
  ["./brooklyn-scene-adapter.js", `
    export function createBrooklynSceneAdapter({ data }) {
      const state = globalThis.__threeEngineTestAdapterState;
      const failOnId = state?.failOnWorldId;
      const failOnLabel = String(data?.id || "brooklyn");
      if (failOnId && failOnLabel === failOnId) {
        state.failBuildCalls = (state.failBuildCalls || 0) + 1;
        throw new Error(state.failBuildMessage || "simulated brooklyn adapter build failure");
      }
      return {
        scene: { kind: "brooklyn-scene" },
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update() {},
        handleKeyAction: () => false,
        getNearbyPrompt: () => null,
        getTelemetryText: () => "",
        triggerPortal: () => false,
        setQualityKnobs(knobs) {
          if (state?.events) state.events.push("setQualityKnobs:" + (knobs?.id || "unknown"));
        },
        getDiagnostics: () => ({ id: data?.id || "brooklyn" }),
        getStreamStats: () => state?.schedulerStats || null,
        dispose() {
          state.brooklynDisposeCalls = (state.brooklynDisposeCalls || 0) + 1;
          state.disposedWorldIds = state.disposedWorldIds || [];
          state.disposedWorldIds.push(failOnLabel);
        }
      };
    }
  `]
]);

let stubCounter = 0;
let hooksRegistered = false;
let loadedCreateThreeEngine = null;

async function loadThreeEngine() {
  if (!hooksRegistered) {
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (STUB_MODULES.has(specifier)) {
          return {
            url: `data:text/javascript;base64,${Buffer.from(STUB_MODULES.get(specifier)).toString("base64")}#${stubCounter++}`,
            shortCircuit: true
          };
        }
        return nextResolve(specifier, context);
      }
    });
    hooksRegistered = true;
  }
  if (!loadedCreateThreeEngine) {
    const mod = await import("../public/src/core/engine/three-engine.js");
    loadedCreateThreeEngine = mod.createThreeEngine;
  }
  return loadedCreateThreeEngine;
}

function makeEnv(search) {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLoc = globalThis.location;
  const prevInfo = globalThis.__threeEngineTestRendererInfo;
  const prevState = globalThis.__threeEngineTestAdapterState;

  const canvas = {
    id: "",
    tabIndex: 0,
    hidden: false,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    parentNode: null,
    setAttribute() {}
  };
  const shell = {
    clientWidth: 1280,
    clientHeight: 720,
    querySelector: () => null,
    appendChild(el) {
      el.parentNode = shell;
    },
    removeChild(el) {
      el.parentNode = null;
    }
  };
  const rendererInfo = {
    memory: { geometries: 12, textures: 8 },
    render: { calls: 15, triangles: 4200, lines: 0, points: 0 },
    programs: [{}, {}]
  };
  const adapterState = {
    schedulerStats: { registered: 6, loading: 0, queued: 0, loaded: 6, failed: 0 }
  };

  globalThis.window = {
    location: { search },
    devicePixelRatio: 1,
    innerWidth: 1280,
    innerHeight: 720,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  };
  globalThis.document = {
    createElement: () => canvas
  };
  globalThis.location = { search };
  globalThis.__threeEngineTestRendererInfo = rendererInfo;
  globalThis.__threeEngineTestAdapterState = adapterState;

  return {
    shell,
    rendererInfo,
    adapterState,
    restore() {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
      globalThis.location = prevLoc;
      globalThis.__threeEngineTestRendererInfo = prevInfo;
      globalThis.__threeEngineTestAdapterState = prevState;
    }
  };
}

test("three-engine keeps telemetry strictly off by default and under renderer query flags", async () => {
  const createThreeEngine = await loadThreeEngine();
  for (const search of ["", "?renderer=procedural", "?renderer=webgl1", "?perf=0"]) {
    const env = makeEnv(search);
    try {
      const engine = createThreeEngine({ shell: env.shell });
      assert.equal(globalThis.window.__mulYonPerfTelemetry, undefined, `must not attach global for "${search}"`);
      const report = engine.getPerfReport();
      assert.equal(report.enabled, false);
      assert.equal(report.frame, null);
      assert.deepEqual(report.leaks, []);
      engine.dispose();
    } finally {
      env.restore();
    }
  }
});

test("three-engine ?perf=1 records frames, tracks round-trip world leaks, exposes read-only handle, and cleans up", async () => {
  const createThreeEngine = await loadThreeEngine();
  const env = makeEnv("?perf=1");
  try {
    const engine = createThreeEngine({ shell: env.shell });
    const handle = globalThis.window.__mulYonPerfTelemetry;
    assert.ok(handle, "expected window.__mulYonPerfTelemetry handle when ?perf=1");
    assert.equal(Object.isFrozen(handle), true, "inspection handle must be frozen/read-only");
    assert.equal(handle.enabled, true);

    const atlantic = { id: "atlantic-ave", street: { width: 11 }, buildings: [] };
    const reef = { id: "harbor-reef-dive", environment: "ocean" };

    // Initial load marks baseline (12 geos, 8 tex).
    await engine.loadWorld(atlantic);
    engine.update(0.016, 16, {});
    engine.update(0.020, 36, {});

    // Switch to ocean world and back to atlantic-ave with +1 leaked texture.
    env.rendererInfo.memory.textures = 14;
    await engine.loadWorld(reef);
    env.rendererInfo.memory.textures = 9;
    await engine.loadWorld(atlantic);

    const report = handle.exportReport();
    assert.equal(report.enabled, true);
    assert.equal(report.frame.count, 2);
    assert.equal(Number.isFinite(report.frame.p50Ms), true);
    assert.equal(Number.isFinite(report.frame.p95Ms), true);
    assert.equal(Number.isFinite(report.frame.p99Ms), true);
    assert.equal(Number.isFinite(report.frame.maxMs), true);
    assert.ok(report.frame.p50Ms >= 0);
    assert.ok(report.frame.p50Ms <= report.frame.p95Ms);
    assert.ok(report.frame.p95Ms <= report.frame.p99Ms);
    assert.ok(report.frame.p99Ms <= report.frame.maxMs);
    assert.equal(report.renderer.geometries, 12);
    assert.equal(report.renderer.textures, 9);
    assert.deepEqual(report.renderer.scheduler, env.adapterState.schedulerStats);
    assert.equal(report.checkpoints.length, 2);
    assert.equal(report.leaks.length, 1);
    assert.equal(report.leaks[0].label, "atlantic-ave");
    assert.equal(report.leaks[0].texturesDelta, 1);
    assert.ok(report.leaks[0].warnings.some(w => /Texture leak suspect/i.test(w)));

    engine.dispose();
    assert.equal(globalThis.window.__mulYonPerfTelemetry, undefined, "dispose must remove global handle");
  } finally {
    env.restore();
  }
});

test("three-engine keeps the previous active adapter when loadWorld build fails (P5-1 swap safety)", async () => {
  const createThreeEngine = await loadThreeEngine();
  const env = makeEnv("");
  try {
    const engine = createThreeEngine({ shell: env.shell });
    const atlantic = { id: "atlantic-ave", street: { width: 11 }, buildings: [] };
    const reef = { id: "harbor-reef-dive", environment: "ocean" };

    const firstDiagnostics = await engine.loadWorld(atlantic);
    assert.equal(firstDiagnostics.id, "atlantic-ave");
    assert.equal(env.adapterState.brooklynDisposeCalls || 0, 0);

    env.adapterState.failOnWorldId = "harbor-reef-dive";
    env.adapterState.failBuildMessage = "simulated build failure";
    await assert.rejects(() => engine.loadWorld(reef), /simulated build failure/);

    // Previous adapter must remain active and undisposed.
    assert.equal(env.adapterState.failBuildCalls, 1);
    assert.equal(env.adapterState.brooklynDisposeCalls || 0, 0);
    assert.equal(env.adapterState.oceanDisposeCalls || 0, 0);
    assert.equal(engine.getNearbyPrompt(), null);
    engine.update(0.016, 16, {}); // should not throw; active adapter still attached

    // A subsequent successful load should dispose the original adapter exactly once.
    delete env.adapterState.failOnWorldId;
    const nextDiagnostics = await engine.loadWorld(reef);
    assert.equal(nextDiagnostics.id, "harbor-reef-dive");
    assert.equal(env.adapterState.brooklynDisposeCalls || 0, 1);
    assert.equal(env.adapterState.oceanDisposeCalls || 0, 0);

    engine.dispose();
  } finally {
    env.restore();
  }
});

test("three-engine rejects unsupported world without unloading the active adapter", async () => {
  const createThreeEngine = await loadThreeEngine();
  const env = makeEnv("");
  try {
    const engine = createThreeEngine({ shell: env.shell });
    const atlantic = { id: "atlantic-ave", street: { width: 11 }, buildings: [] };
    await engine.loadWorld(atlantic);

    await assert.rejects(
      () => engine.loadWorld({ id: "mystery", environment: "void" }),
      /Unsupported Three\.js environment: void/
    );

    assert.equal(env.adapterState.brooklynDisposeCalls || 0, 0);
    assert.equal(engine.getNearbyPrompt(), null);
    engine.update(0.016, 16, {});

    engine.dispose();
  } finally {
    env.restore();
  }
});

test("three-engine applies quality knobs before first render, uses unmasked GPU string, and sets default powerPreference on mobile", async () => {
  const createThreeEngine = await loadThreeEngine();
  const prevUnmasked = globalThis.__threeEngineTestUnmaskedRenderer;
  const prevOpts = globalThis.__threeEngineTestRendererOptions;
  const env = makeEnv("");
  try {
    globalThis.window.matchMedia = q => ({
      matches: String(q).includes("pointer: coarse"),
      addEventListener() {},
      removeEventListener() {}
    });
    globalThis.__threeEngineTestUnmaskedRenderer = "Apple A17 Pro GPU";
    env.adapterState.events = [];

    const engine = createThreeEngine({ shell: env.shell });
    assert.equal(globalThis.__threeEngineTestRendererOptions?.powerPreference, "default");
    assert.equal(engine.getQualityState().effectiveTier, "medium");

    const atlantic = { id: "atlantic-ave", street: { width: 11 }, buildings: [] };
    await engine.loadWorld(atlantic);
    const knobIdx = env.adapterState.events.indexOf("setQualityKnobs:medium");
    const renderIdx = env.adapterState.events.indexOf("render");
    assert.ok(knobIdx >= 0, "setQualityKnobs must run during loadWorld");
    assert.ok(renderIdx > knobIdx, "setQualityKnobs must run BEFORE initial renderer.render");

    // Re-running setQualityMode("auto") also reads the unmasked renderer string
    globalThis.__threeEngineTestUnmaskedRenderer = "Adreno (TM) 610";
    assert.equal(engine.setQualityMode("auto").effectiveTier, "low");

    engine.dispose();
  } finally {
    globalThis.__threeEngineTestUnmaskedRenderer = prevUnmasked;
    globalThis.__threeEngineTestRendererOptions = prevOpts;
    env.restore();
  }
});
