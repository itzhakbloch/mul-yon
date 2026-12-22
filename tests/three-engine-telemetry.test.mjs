import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const STUB_MODULES = new Map([
  ["three", `
    export const ACESFilmicToneMapping = 1;
    export const SRGBColorSpace = "srgb";
    export const PCFShadowMap = 2;
    export class WebGLRenderer {
      constructor() {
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
      render() {}
      getContext() { return { getError: () => 0 }; }
      dispose() {}
    }
  `],
  ["cannon-es", "export default {};"],
  ["three/addons/loaders/GLTFLoader.js", "export class GLTFLoader {}"],
  ["three/addons/loaders/HDRLoader.js", "export class HDRLoader {}"],
  ["three/addons/objects/Sky.js", "export class Sky {}"],
  ["./ocean-scene-adapter.js", `
    export function createOceanSceneAdapter({ data }) {
      const state = globalThis.__threeEngineTestAdapterState;
      return {
        scene: {},
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update() {},
        handleKeyAction: () => false,
        getNearbyPrompt: () => null,
        getTelemetryText: () => "",
        triggerPortal: () => false,
        getDiagnostics: () => ({ id: data?.id || "ocean" }),
        getStreamStats: () => state?.schedulerStats || null,
        dispose() {}
      };
    }
  `],
  ["./space-scene-adapter.js", `
    export function createSpaceSceneAdapter({ data }) {
      return {
        scene: {},
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update() {},
        handleKeyAction: () => false,
        getNearbyPrompt: () => null,
        getTelemetryText: () => "",
        triggerPortal: () => false,
        getDiagnostics: () => ({ id: data?.id || "space" }),
        dispose() {}
      };
    }
  `],
  ["./brooklyn-scene-adapter.js", `
    export function createBrooklynSceneAdapter({ data }) {
      const state = globalThis.__threeEngineTestAdapterState;
      return {
        scene: {},
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update() {},
        handleKeyAction: () => false,
        getNearbyPrompt: () => null,
        getTelemetryText: () => "",
        triggerPortal: () => false,
        getDiagnostics: () => ({ id: data?.id || "brooklyn" }),
        getStreamStats: () => state?.schedulerStats || null,
        dispose() {}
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
    const mod = await import("../public/src/three/three-engine.js");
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
    engine.loadWorld(atlantic);
    engine.update(0.016, 16, {});
    engine.update(0.020, 36, {});

    // Switch to ocean world and back to atlantic-ave with +1 leaked texture.
    env.rendererInfo.memory.textures = 14;
    engine.loadWorld(reef);
    env.rendererInfo.memory.textures = 9;
    engine.loadWorld(atlantic);

    const report = handle.exportReport();
    assert.equal(report.enabled, true);
    assert.equal(report.frame.count, 2);
    assert.ok(report.frame.p50Ms >= 16 && report.frame.maxMs >= 20);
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
