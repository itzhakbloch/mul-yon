import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { buildWorldLaunchHref, preserveRuntimeQueryParams } from "../public/src/hub/hub-router.js";
import { getArcadeHubHref, getLauncherHubHref } from "../public/src/core/app/ui-panels.js";
import { inspectSceneBreakdown } from "../public/src/core/diag/perf-telemetry.js";
import { createBrooklynLocalModelPlacer } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-local-models.js";
import { applyBrooklynLocalPbrBatch, tagBrooklynLocalPbrMaterial } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-local-pbr.js";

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
        this.info = globalThis.__perfNavTestRendererInfo || {
          memory: { geometries: 4, textures: 3 },
          render: { calls: 2, triangles: 120, lines: 0, points: 0 },
          programs: [{}]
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
  ["three/addons/utils/SkeletonUtils.js", "export const clone = o => o;"],
  ["../worlds/world-package-loader.js", `
    export function buildWorldPackageIndex() { return { packages: [], byId: new Map(), byLegacyId: new Map(), byDataFile: new Map(), byEnvironment: new Map() }; }
    export function resolvePackageForWorld(_idx, data) {
      if (data?.environment === "ocean") return { id: "ocean-reef", entryRelPath: "packages/ocean-reef/index.js" };
      if (data?.street && Array.isArray(data?.buildings)) return { id: "brooklyn-1984", entryRelPath: "packages/brooklyn-1984/index.js" };
      return null;
    }
    export async function loadWorldPackageModule(pkg) {
      const state = globalThis.__perfNavTestState;
      return { createWorldPackage: ({ data }) => ({
        scene: state?.scene || {},
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update(delta) { state?.deltas?.push(delta); },
        handleKeyAction: () => false,
        getNearbyPrompt: () => null,
        getTelemetryText: () => "",
        triggerPortal: () => false,
        getDiagnostics: () => ({ id: data?.id || pkg.id }),
        getStreamStats: () => state?.schedulerStats || null,
        dispose() {}
      })};
    }
  `],
  ["./ocean-scene-adapter.js", `
    export function createOceanSceneAdapter({ data }) {
      const state = globalThis.__perfNavTestState;
      return {
        scene: state?.scene || {},
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update(delta) { state?.deltas?.push(delta); },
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
      const state = globalThis.__perfNavTestState;
      return {
        scene: state?.scene || {},
        camera: { aspect: 1, updateProjectionMatrix() {} },
        update(delta) { state?.deltas?.push(delta); },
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
    const mod = await import("../public/src/core/engine/three-engine.js");
    loadedCreateThreeEngine = mod.createThreeEngine;
  }
  return loadedCreateThreeEngine;
}

function makeEngineEnv(search, state) {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLoc = globalThis.location;
  const prevState = globalThis.__perfNavTestState;
  const prevInfo = globalThis.__perfNavTestRendererInfo;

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
    appendChild(el) { el.parentNode = shell; },
    removeChild(el) { el.parentNode = null; }
  };

  globalThis.window = {
    location: { search },
    devicePixelRatio: 1,
    innerWidth: 1280,
    innerHeight: 720,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  };
  globalThis.document = { createElement: () => canvas };
  globalThis.location = { search };
  globalThis.__perfNavTestState = state;
  globalThis.__perfNavTestRendererInfo = {
    memory: { geometries: 4, textures: 3 },
    render: { calls: 2, triangles: 120, lines: 0, points: 0 },
    programs: [{}]
  };

  return {
    shell,
    restore() {
      globalThis.window = prevWin;
      globalThis.document = prevDoc;
      globalThis.location = prevLoc;
      globalThis.__perfNavTestState = prevState;
      globalThis.__perfNavTestRendererInfo = prevInfo;
    }
  };
}

test("preserveRuntimeQueryParams forwards allowlisted perf/renderer params without clobbering explicit values", () => {
  assert.equal(
    preserveRuntimeQueryParams("./index.html", "?world=atlantic-ave&perf=1"),
    "./index.html?perf=1"
  );
  assert.equal(
    preserveRuntimeQueryParams("./index.html?renderer=webgl1", "?perf=1&renderer=procedural"),
    "./index.html?perf=1&renderer=webgl1"
  );
  assert.equal(
    preserveRuntimeQueryParams("./index.html", "?perf=1&evil=javascript:alert(1)"),
    "./index.html?perf=1"
  );
  assert.equal(
    preserveRuntimeQueryParams("./index.html", ""),
    "./index.html"
  );
  assert.equal(
    buildWorldLaunchHref("atlantic-ave", { search: "?perf=1&renderer=procedural" }).href,
    "./brooklyn.html?perf=1&renderer=procedural&world=atlantic-ave"
  );
  assert.equal(
    getLauncherHubHref("http://127.0.0.1:3456/brooklyn.html?world=atlantic-ave&perf=1"),
    "http://127.0.0.1:3456/index.html?perf=1"
  );
  assert.equal(
    getArcadeHubHref("http://127.0.0.1:3456/brooklyn.html?world=atlantic-ave&perf=1"),
    "http://127.0.0.1:3456/index.html?perf=1#games"
  );
  assert.equal(
    getLauncherHubHref("https://example.github.io/mul-yon/public/", "?perf=1&renderer=procedural"),
    "https://example.github.io/mul-yon/public/index.html?perf=1&renderer=procedural"
  );
});

test("three-engine records un-clamped wall-clock frame delta > 50ms while keeping adapter delta clamped", async () => {
  const createThreeEngine = await loadThreeEngine();
  const state = { deltas: [], scene: {}, schedulerStats: null };
  const env = makeEngineEnv("?perf=1", state);
  let clockMs = 1000;
  try {
    const engine = createThreeEngine({ shell: env.shell, now: () => clockMs });
    await engine.loadWorld({ id: "atlantic-ave", street: { width: 11 }, buildings: [] });

    // Initial live frame after load (page uptime > 50ms) is skipped for frame stats.
    engine.update(0.05, 1000, {});
    clockMs += 85;
    engine.update(0.05, 1085, {});
    clockMs += 120;
    engine.update(0.05, 1205, {});

    assert.deepEqual(state.deltas, [0.05, 0.05, 0.05], "adapter/physics delta must stay clamped at 50ms");

    const report = globalThis.window.__mulYonPerfTelemetry.exportReport();
    assert.equal(report.frame.count, 2);
    assert.equal(report.frame.maxMs, 120);
    assert.equal(report.frame.jankOver50ms, 2);
    assert.equal(report.frame.jankOver100ms, 1);

    // Tab blur resets frame clock so the next frame after returning doesn't record a pause spike.
    engine.releaseControls("blur");
    clockMs += 9000;
    engine.update(0.05, 10205, {});
    assert.equal(globalThis.window.__mulYonPerfTelemetry.exportReport().frame.count, 2);

    engine.dispose();
  } finally {
    env.restore();
  }
});

test("brooklyn-local-models reports real non-zero managedBytes without premature mobile eviction", async () => {
  const placer = createBrooklynLocalModelPlacer({
    THREE,
    enabled: true,
    deviceTier: "mobile",
    assetLoader: {
      async loadOptionalGltf() {
        const g = new THREE.Group();
        const tex = new THREE.Texture();
        tex.image = { width: 512, height: 512 };
        g.add(new THREE.Mesh(
          new THREE.BoxGeometry(1, 1, 1),
          new THREE.MeshStandardMaterial({ map: tex })
        ));
        return g;
      }
    }
  });

  const before = placer.getStreamStats();
  assert.equal(before.managedBytes, 0);
  assert.equal(before.persistentBytes, 0);
  assert.equal(before.streamableBytes, 0);

  const parent = new THREE.Group();
  await Promise.all([
    placer.place({
      parent,
      streetProps: {
        furniture: {
          lamp: [{ position: [-6, 0, 0] }, { position: [6, 0, 4] }],
          bench: [{ position: [-6, 0, 8] }],
          trash: [{ position: [6, 0, -4] }]
        },
        proceduralMeshes: {
          lamp: [{ visible: true }],
          bench: [{ visible: true }],
          trash: [{ visible: true }]
        }
      },
      airconMounts: [{ x: 10, y: 2.1, wallZ: -2, facing: 1 }]
    }),
    placer.placeRenault5({ parent, slots: [{ position: [2, 0, 0] }] })
  ]);

  const after = placer.getStreamStats();
  assert.equal(after.loaded, 6);
  assert.ok(after.managedBytes > 0, `expected non-zero managedBytes, got ${after.managedBytes}`);
  assert.equal(after.managedBytes, after.persistentBytes);
  assert.equal(after.streamableBytes, 0);
  assert.equal(after.evictions, 0);
  assert.ok(parent.children.some(child => child.name === "brooklyn-street-lamp-01"));
  assert.ok(parent.children.some(child => child.name === "brooklyn-renault-5"));

  placer.dispose();
  assert.equal(placer.getStreamStats().managedBytes, 0);
});

test("applyBrooklynLocalPbrBatch disposes replaced procedural textures while sparing still-bound shared maps", () => {
  const mkTex = name => ({
    name,
    disposed: 0,
    dispose() { this.disposed += 1; }
  });

  const procMap = mkTex("asphalt-proc-map");
  const procBump = mkTex("asphalt-proc-bump");
  const procRough = mkTex("asphalt-proc-rough");
  const localDiff = mkTex("asphalt-local-diff");
  const localNorm = mkTex("asphalt-local-norm");
  const localRough = mkTex("asphalt-local-rough");

  const roadMat = tagBrooklynLocalPbrMaterial(
    new THREE.MeshStandardMaterial({ map: null }),
    "asphalt"
  );
  roadMat.map = procMap;
  roadMat.bumpMap = procBump;
  roadMat.roughnessMap = procRough;

  // Untagged material sharing asphaltTex.bumpMap keeps it alive (generic
  // still-bound case; mulchMat is now asphalt-tagged in brooklyn-street-props.js).
  const mulchMat = new THREE.MeshStandardMaterial();
  mulchMat.bumpMap = procBump;

  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), roadMat));
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mulchMat));

  const disposables = [procMap, procBump, procRough];
  const result = applyBrooklynLocalPbrBatch({
    scene,
    loadedBySurface: {
      asphalt: { diffuse: localDiff, normal: localNorm, roughness: localRough }
    },
    proceduralTriplets: {
      asphalt: { map: procMap, bumpMap: procBump, roughnessMap: procRough }
    },
    disposables,
    disposedTextures: new Set()
  });

  assert.equal(result.updatedMaterials, 1);
  assert.equal(result.disposedCount, 2);
  assert.equal(procMap.disposed, 1);
  assert.equal(procRough.disposed, 1);
  assert.equal(procBump.disposed, 0, "still-bound shared bump map must NOT be disposed");
  assert.equal(disposables.includes(procBump), true);
  assert.equal(disposables.includes(procMap), false);
});

test("inspectSceneBreakdown summarizes meshes, topRepeated, textures byKind/largest, and lights", () => {
  const scene = new THREE.Scene();
  const envTex = new THREE.Texture();
  envTex.name = "pmrem-env";
  envTex.image = { width: 256, height: 256 };
  scene.environment = envTex;

  const canvasTex = new THREE.Texture();
  canvasTex.isCanvasTexture = true;
  canvasTex.name = "proc-brick";
  canvasTex.image = { width: 512, height: 512, getContext: () => ({}) };

  const glbTex = new THREE.Texture();
  glbTex.name = "lamp-diff";
  glbTex.image = { width: 1024, height: 1024, naturalWidth: 1024 };

  const sharedBox = new THREE.BoxGeometry(1, 1, 1);
  const lampMat = new THREE.MeshStandardMaterial({ map: glbTex });
  for (let i = 0; i < 4; i += 1) {
    const wrapper = new THREE.Group();
    wrapper.name = "brooklyn-street-lamp-01";
    const m = new THREE.Mesh(sharedBox, lampMat);
    m.castShadow = true;
    wrapper.add(m);
    scene.add(wrapper);
  }

  const instanced = new THREE.InstancedMesh(sharedBox, new THREE.MeshStandardMaterial({ map: canvasTex }), 10);
  instanced.name = "alley-clutter";
  scene.add(instanced);

  const hidden = new THREE.Mesh(sharedBox, lampMat);
  hidden.visible = false;
  scene.add(hidden);

  const shadowMapTex = new THREE.Texture();
  shadowMapTex.name = "sun-shadow-map";
  shadowMapTex.image = { width: 2048, height: 2048 };
  const dirLight = new THREE.DirectionalLight(0xffffff, 1);
  dirLight.castShadow = true;
  dirLight.shadow = { map: { texture: shadowMapTex } };
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x222222, 0.5);
  scene.add(dirLight, hemiLight);

  const breakdown = inspectSceneBreakdown(scene, { world: "atlantic-ave" });
  assert.equal(breakdown.world, "atlantic-ave");
  assert.equal(breakdown.meshes.visible, 5);
  assert.equal(breakdown.meshes.hidden, 1);
  assert.equal(breakdown.meshes.instanced, 1);
  assert.equal(breakdown.meshes.totalInstances, 10);
  assert.equal(breakdown.meshes.shadowCasting, 4);
  assert.equal(breakdown.meshes.triangles, 12 * 4 + 12 * 10);

  assert.equal(breakdown.topRepeated[0].name, "brooklyn-street-lamp-01");
  assert.equal(breakdown.topRepeated[0].count, 4);
  assert.equal(breakdown.topRepeated[0].drawCalls, 4);
  assert.equal(breakdown.topRepeated[0].triangles, 48);

  assert.equal(breakdown.textures.total, 4);
  assert.equal(breakdown.textures.byKind.hdrPmremRenderTarget, 1);
  assert.equal(breakdown.textures.byKind.shadowMap, 1);
  assert.equal(breakdown.textures.byKind.proceduralCanvas, 1);
  assert.equal(breakdown.textures.byKind.loadedImageOrGlb, 1);
  assert.equal(breakdown.textures.largest[0].name, "sun-shadow-map");
  assert.equal(breakdown.textures.largest[0].width, 2048);
  assert.equal(breakdown.textures.largest[0].kind, "shadowMap");

  assert.equal(breakdown.lights.total, 2);
  assert.equal(breakdown.lights.shadowCasting, 1);
  assert.equal(breakdown.lights.byType.DirectionalLight, 1);
  assert.equal(breakdown.lights.byType.HemisphereLight, 1);
});

test("three-engine exposes getSceneBreakdown only when ?perf=1 is enabled", async () => {
  const createThreeEngine = await loadThreeEngine();
  const offEnv = makeEngineEnv("?perf=0", { deltas: [], scene: new THREE.Scene(), schedulerStats: null });
  try {
    const offEngine = createThreeEngine({ shell: offEnv.shell });
    assert.equal(globalThis.window.__mulYonPerfTelemetry, undefined);
    offEngine.dispose();
  } finally {
    offEnv.restore();
  }

  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
  const onEnv = makeEngineEnv("?perf=1", { deltas: [], scene, schedulerStats: null });
  try {
    const onEngine = createThreeEngine({ shell: onEnv.shell });
    const handle = globalThis.window.__mulYonPerfTelemetry;
    assert.equal(typeof handle.getSceneBreakdown, "function");
    await onEngine.loadWorld({ id: "atlantic-ave", street: { width: 11 }, buildings: [] });
    const json = handle.getSceneBreakdown();
    assert.equal(json.world, "atlantic-ave");
    assert.equal(json.meshes.visible, 1);
    assert.equal(json.meshes.triangles, 12);
    onEngine.dispose();
  } finally {
    onEnv.restore();
  }
});
