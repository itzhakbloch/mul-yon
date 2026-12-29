import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getEventListeners } from "node:events";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import { fetchWithTimeout, DEFAULT_FETCH_TIMEOUT_MS } from "../public/src/core/fetch-with-timeout.js";
import { validateWorldPackage } from "../tools/validate-world.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES_DIR = path.join(ROOT, "public", "worlds", "packages");

// ---------------------------------------------------------------------------
// fetchWithTimeout
// ---------------------------------------------------------------------------

test("fetchWithTimeout resolves normal responses and removes external abort listeners", async () => {
  const prevFetch = globalThis.fetch;
  const external = new AbortController();
  try {
    globalThis.fetch = async (_url, init) => ({ ok: true, signalAborted: init?.signal?.aborted });
    const res = await fetchWithTimeout("https://example.invalid/a.json", { signal: external.signal }, 2000);
    assert.equal(res.ok, true);
    assert.equal(res.signalAborted, false);
    assert.equal(getEventListeners(external.signal, "abort").length, 0, "external abort listener must be cleaned up");
    assert.equal(DEFAULT_FETCH_TIMEOUT_MS, 15000);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("fetchWithTimeout aborts hung fetches on timeout and on external signal", async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (_url, init) => new Promise((resolve, reject) => {
    const sig = init?.signal;
    if (sig?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    sig?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });
  try {
    await assert.rejects(
      () => fetchWithTimeout("https://example.invalid/slow.json", {}, 30),
      err => err?.name === "AbortError"
    );

    const external = new AbortController();
    const pending = fetchWithTimeout("https://example.invalid/slow2.json", { signal: external.signal }, 60000);
    external.abort();
    await assert.rejects(() => pending, err => err?.name === "AbortError");
    assert.equal(getEventListeners(external.signal, "abort").length, 0, "external abort listener cleaned after abort");
  } finally {
    globalThis.fetch = prevFetch;
  }
});

// ---------------------------------------------------------------------------
// validate-world portal target cross-check
// ---------------------------------------------------------------------------

function makeTempPackage(t, manifestOverrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mulyon-validate-world-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = JSON.parse(fs.readFileSync(path.join(PACKAGES_DIR, "fantasy-454", "world.json"), "utf8"));
  const manifest = {
    ...base,
    id: "temp-portal-fixture",
    entry: "./index.js",
    ...manifestOverrides
  };
  fs.writeFileSync(path.join(dir, "world.json"), JSON.stringify(manifest, null, 2), "utf8");
  fs.writeFileSync(path.join(dir, "index.js"), "export function createWorldPackage() { return {}; }\n", "utf8");
  return dir;
}

function portalWithTarget(target) {
  return {
    id: "test-portal",
    label: "Test portal destination",
    targetWorldId: target,
    targetRealm: "real-world",
    position: [0, 0, -5]
  };
}

test("validate-world cross-checks all repo packages and treats known gated targets as passing notices", async () => {
  for (const pkg of ["brooklyn-1984", "fantasy-454", "ocean-reef", "space-orbit"]) {
    const res = await validateWorldPackage(path.join(PACKAGES_DIR, pkg));
    assert.equal(res.ok, true, `${pkg} should pass: ${res.errors.join("; ")}`);
    assert.deepEqual(res.errors, []);
  }
  const space = await validateWorldPackage(path.join(PACKAGES_DIR, "space-orbit"));
  assert.equal(space.ok, true);
  assert.ok(space.warnings.some(w => w.includes("earth-launchpad") && w.includes("gated")), "earth-launchpad notice expected");
  assert.ok(space.warnings.some(w => w.includes("lunar-base") && w.includes("gated")), "lunar-base notice expected");
});

test("validate-world rejects unknown/unsafe portal targets while accepting aliases and legacy ids", async t => {
  const validDir = makeTempPackage(t, { portals: [portalWithTarget("greenpoint-1984"), portalWithTarget("atlantic-ave")] });
  const validRes = await validateWorldPackage(validDir);
  assert.equal(validRes.ok, true, `alias/legacy targets should pass: ${validRes.errors.join("; ")}`);

  const gatedDir = makeTempPackage(t, { portals: [portalWithTarget("earth-launchpad")] });
  const gatedRes = await validateWorldPackage(gatedDir);
  assert.equal(gatedRes.ok, true);
  assert.ok(gatedRes.warnings.some(w => w.includes("earth-launchpad")));

  const unknownDir = makeTempPackage(t, { portals: [portalWithTarget("greenpont-1984-typo")] });
  const unknownRes = await validateWorldPackage(unknownDir);
  assert.equal(unknownRes.ok, false);
  assert.ok(unknownRes.errors.some(e => e.includes('unknown target "greenpont-1984-typo"')), unknownRes.errors.join("; "));

  for (const bad of ["../atlantic-ave.json", "https://example.com/world.json", "/abs/path.json", ""]) {
    const badDir = makeTempPackage(t, { portals: [portalWithTarget(bad)] });
    const badRes = await validateWorldPackage(badDir);
    assert.equal(badRes.ok, false, `unsafe target "${bad}" must fail`);
    assert.ok(badRes.errors.some(e => e.includes("unsafe target")), badRes.errors.join("; "));
  }
});

// ---------------------------------------------------------------------------
// three-engine loadWorld generation guard & partial build cleanup
// ---------------------------------------------------------------------------

const THREE_ENGINE_STUBS = new Map([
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
        this.info = { memory: { geometries: 0, textures: 0 }, render: { calls: 0, triangles: 0, lines: 0, points: 0 }, programs: [] };
        this.renderLists = { dispose() {} };
      }
      setPixelRatio() {}
      setSize() {}
      clear() {}
      render(scene) {
        if (globalThis.__stage25ThreeState) globalThis.__stage25ThreeState.lastRenderedId = scene?.id || null;
      }
      getContext() {
        return {
          getError: () => 0,
          getExtension: () => null,
          getParameter: () => "WebGL Stub"
        };
      }
      dispose() {}
    }
  `],
  ["cannon-es", "export default {};"],
  ["three/addons/loaders/GLTFLoader.js", "export class GLTFLoader {}"],
  ["three/addons/loaders/HDRLoader.js", "export class HDRLoader {}"],
  ["three/addons/objects/Sky.js", "export class Sky {}"],
  ["three/addons/utils/SkeletonUtils.js", "export const clone = o => o;"]
]);

let threeEngineModulePromise = null;
function loadThreeEngineWithStubs() {
  if (!threeEngineModulePromise) {
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (THREE_ENGINE_STUBS.has(specifier)) {
          return {
            url: `data:text/javascript;base64,${Buffer.from(THREE_ENGINE_STUBS.get(specifier)).toString("base64")}`,
            shortCircuit: true
          };
        }
        return nextResolve(specifier, context);
      }
    });
    threeEngineModulePromise = import("../public/src/core/engine/three-engine.js");
  }
  return threeEngineModulePromise;
}

function withThreeEngineEnv(t) {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLoc = globalThis.location;
  const canvas = {
    hidden: false,
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    parentNode: null,
    addEventListener() {},
    removeEventListener() {},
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
    location: { search: "" },
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  };
  globalThis.document = { createElement: () => canvas };
  globalThis.location = { search: "" };
  globalThis.__stage25ThreeState = { lastRenderedId: null };
  t.after(() => {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.location = prevLoc;
    delete globalThis.__stage25ThreeState;
  });
  return { shell };
}

function makeTestAdapter(data, tracker) {
  return {
    scene: { id: data.id },
    camera: { aspect: 16 / 9, updateProjectionMatrix() {} },
    update() {},
    getDiagnostics: () => ({ id: data.id }),
    dispose() {
      tracker.disposed.push(data.id);
    }
  };
}

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

test("three-engine loadWorld aborts superseded/stale loads, disposes stale adapter, and keeps newest active", async (t) => {
  const { createThreeEngine } = await loadThreeEngineWithStubs();
  const { shell } = withThreeEngineEnv(t);
  const engine = createThreeEngine({ shell });
  const tracker = { disposed: [] };
  try {
    const gateA = deferred();
    const adapterA = makeTestAdapter({ id: "slow-a" }, tracker);
    const pA = engine.loadWorld({ id: "slow-a", environment: "ocean" }, {
      importPackageImpl: async () => {
        await gateA.promise;
        return { createWorldPackage: () => adapterA };
      }
    });

    // Give pA a tick to reach its deferred import await, then start and finish load B.
    await new Promise(r => setImmediate(r));
    const resB = await engine.loadWorld({ id: "fast-b", environment: "ocean" }, {
      importPackageImpl: async () => ({ createWorldPackage: () => makeTestAdapter({ id: "fast-b" }, tracker) })
    });
    assert.equal(resB.id, "fast-b");

    gateA.resolve();
    const resA = await pA;
    assert.deepEqual(resA, { aborted: true });
    assert.deepEqual(tracker.disposed, ["slow-a"], "stale adapter disposed exactly once; active B untouched");
    engine.update(0.016, 16, {});
    assert.equal(globalThis.__stage25ThreeState.lastRenderedId, "fast-b", "newest world remains active and rendering");
  } finally {
    engine.dispose();
  }
});

test("three-engine loadWorld aborts cleanly when unloadScene or engine.dispose runs mid-build", async (t) => {
  const { createThreeEngine } = await loadThreeEngineWithStubs();

  // Case 1: unloadScene invalidates in-flight load.
  {
    const { shell } = withThreeEngineEnv(t);
    const engine = createThreeEngine({ shell });
    const tracker = { disposed: [] };
    const gate = deferred();
    try {
      const pending = engine.loadWorld({ id: "unloaded-mid-build", environment: "ocean" }, {
        importPackageImpl: async () => {
          await gate.promise;
          return { createWorldPackage: () => makeTestAdapter({ id: "unloaded-mid-build" }, tracker) };
        }
      });
      await new Promise(r => setImmediate(r));
      engine.unloadScene();
      gate.resolve();
      assert.deepEqual(await pending, { aborted: true });
      assert.deepEqual(tracker.disposed, ["unloaded-mid-build"]);
    } finally {
      engine.dispose();
    }
  }

  // Case 2: engine.dispose() mid-build must not touch null renderer or leave an orphan adapter.
  {
    const { shell } = withThreeEngineEnv(t);
    const engine = createThreeEngine({ shell });
    const tracker = { disposed: [] };
    const gate = deferred();
    const pending = engine.loadWorld({ id: "disposed-mid-build", environment: "ocean" }, {
      importPackageImpl: async () => {
        await gate.promise;
        return { createWorldPackage: () => makeTestAdapter({ id: "disposed-mid-build" }, tracker) };
      }
    });
    await new Promise(r => setImmediate(r));
    engine.dispose();
    gate.resolve();
    assert.deepEqual(await pending, { aborted: true });
    assert.deepEqual(tracker.disposed, ["disposed-mid-build"]);
  }
});

test("three-engine partial mount failure disposes partial adapter and keeps previous world active", async (t) => {
  const { createThreeEngine } = await loadThreeEngineWithStubs();
  const { shell } = withThreeEngineEnv(t);
  const engine = createThreeEngine({ shell });
  const tracker = { disposed: [] };
  let partialDisposed = 0;
  try {
    await engine.loadWorld({ id: "initial-world", environment: "ocean" }, {
      importPackageImpl: async () => ({ createWorldPackage: () => makeTestAdapter({ id: "initial-world" }, tracker) })
    });

    await assert.rejects(
      () => engine.loadWorld({ id: "broken-world", environment: "ocean" }, {
        importPackageImpl: async () => ({
          createWorldPackage: () => ({
            mount() { throw new Error("simulated mount failure"); },
            dispose() { partialDisposed += 1; }
          })
        })
      }),
      /simulated mount failure/
    );

    assert.equal(partialDisposed, 1, "partially mounted adapter must be disposed once");
    assert.deepEqual(tracker.disposed, [], "previous adapter must not be disposed on failed build");
    engine.update(0.016, 16, {});
    assert.equal(globalThis.__stage25ThreeState.lastRenderedId, "initial-world");
  } finally {
    engine.dispose();
  }
});

// ---------------------------------------------------------------------------
// Static shell / adapter safety invariants
// ---------------------------------------------------------------------------

test("Stage 2.5 shell and adapter hardening invariants are wired", () => {
  const read = rel => fs.readFileSync(path.join(ROOT, rel), "utf8");

  const appSrc = read("public/src/app.js");
  assert.match(appSrc, /function render\(time\)\s*\{\s*if \(loopStopped\) return;\s*try \{\s*renderFrameBody\(time\);\s*\} catch \(err\) \{[\s\S]*?\} finally \{\s*if \(!loopStopped\) scheduleNextFrame\(render\);\s*\}/);
  const pagehideIdx = appSrc.indexOf('window.addEventListener("pagehide"');
  const pagehideBody = appSrc.slice(pagehideIdx, appSrc.indexOf('window.addEventListener("pageshow"', pagehideIdx));
  assert.ok(pagehideBody.indexOf("if (event?.persisted)") < pagehideBody.indexOf("renderer.dispose()"), "persisted pagehide branch must run before full renderer.dispose()");
  assert.match(appSrc, /window\.addEventListener\("pageshow",[\s\S]*?if \(!event\?\.persisted\) return;[\s\S]*?renderer\.isDisposed\?\.\(\)/);

  const travelSrc = [
    "public/src/core/app/world-travel.js",
    "public/src/core/app/world-travel-targets.js",
    "public/src/core/app/world-travel-engines.js"
  ].map(read).join("\n");
  assert.ok(!/\bawait fetch\(/.test(travelSrc), "world-travel.js must route fetches through fetchWithTimeout");
  const portalLegacyIdx = travelSrc.indexOf("renderer.buildWorldGeometry(nextWorld, data);");
  const portalUnloadIdx = travelSrc.indexOf("unloadThree();", portalLegacyIdx);
  assert.ok(portalLegacyIdx !== -1 && portalUnloadIdx > portalLegacyIdx, "portal WebGL1 fallback must build geometry before unloadThree()");
  const switchSrcIdx = travelSrc.indexOf('const loadResult = await threeEngine.loadWorld(data, { initialPose: pose');
  assert.ok(travelSrc.indexOf("loadResult?.aborted", switchSrcIdx) !== -1, "engine switch must handle aborted loadWorld results");

  const companionSrc = read("public/src/companion-ui.js");
  assert.ok(!/\bawait fetch\(/.test(companionSrc), "companion-ui.js must use fetchWithTimeout for personas.json");

  const brooklynSrc = read("public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-adapter.js");
  const disposeIdx = brooklynSrc.lastIndexOf("    dispose() {");
  const disposeBody = brooklynSrc.slice(disposeIdx);
  assert.match(disposeBody, /if \(disposed\) return;\s*disposed = true;\s*const safeDispose = /);
  assert.match(disposeBody, /safeDispose\(\(\) => physics\?\.dispose\?\.\(\)\)/);
  assert.match(disposeBody, /safeDispose\(\(\) => assetLoader\?\.dispose\?\.\(\)\)/);
});
