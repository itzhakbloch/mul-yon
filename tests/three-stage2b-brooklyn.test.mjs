import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import * as THREE from "../public/vendor/three/build/three.module.js";
import { createBrooklynSceneAdapter, BROOKLYN_FACADE_OFFSETS } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-adapter.js";
import {
  BROOKLYN_PHYSICS_VERSION,
  PLAYER_EYE_HEIGHT,
  createBrooklynPhysicsWorld
} from "../public/worlds/packages/brooklyn-1984/src/scene/physics-world.js";
import {
  ALLOWED_ASSET_LICENSES,
  FORBIDDEN_ASSET_LICENSES,
  createAssetLoader,
  resolveRelativeAssetUrl,
  validateProvenanceAssetPath,
  validateProvenanceEntryForLoader
} from "../public/src/core/engine/asset-loader.js";
import {
  computeCappedDpr,
  disposeObject3D,
  disposeSceneResources
} from "../public/src/core/engine/disposal.js";
import {
  getBrooklynAtmosphere,
  getDuskAmount,
  getLampGlow,
  getNightAmountForHour,
  getStarOpacity,
  getTimeOfDayShift,
  getWindowGlow,
  resolveMaxAnisotropy
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-look.js";
import {
  createAwningStripeTexture,
  createBrooklynAsphaltTextures,
  createBrooklynBrickTextures,
  createBrooklynSidewalkTextures,
  createContactShadowTexture,
  createCrosswalkTexture,
  createDrainGrateTextures,
  createEdgeShadowTexture,
  createFoliageClusterTexture,
  createLaneStripeTexture,
  createManholeTextures,
  computeSignboardCanvasSize,
  createPersonFaceTexture,
  createSignboardTexture,
  createSkylineFacadeTextures,
  createStorefrontWindowTextures,
  createTreeBarkTextures,
  createWoodPlankTextures
} from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-pbr.js";
import { createWorldTravelController, resolveInitialBrooklynEnginePreference } from "../public/src/core/app/world-travel.js";
import { createModuleRegistry } from "../public/src/module-registry.js";
import { assertSourceHygiene } from "./helpers/static-contracts.mjs";

const ROOT = process.cwd();

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function makeCanvasMock() {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    save() {},
    restore() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    fillText() {},
    translate() {},
    rotate() {},
    scale() {},
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createImageData(width, height) {
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData() {}
  };
  return {
    width: 0,
    height: 0,
    getContext(kind) {
      return kind === "2d" ? ctx : null;
    }
  };
}

const atlanticData = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const greenpointData = readJson("public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");

test("cannon-es physics: builds exterior colliders, stops at walls, leaves doorways open, and disposes cleanly", () => {
  const physics = createBrooklynPhysicsWorld({ CANNON, worldData: atlanticData });
  const initialStats = physics.getStats();
  assert.equal(initialStats.version, BROOKLYN_PHYSICS_VERSION);
  assert.equal(initialStats.mode, "exterior");
  assert.ok(initialStats.bodyCount > 25, `expected rich collider set, got ${initialStats.bodyCount}`);

  // Walking forward along open Atlantic Ave advances smoothly in -Z
  const startZ = physics.getPlayerPosition()[2];
  let res = null;
  for (let i = 0; i < 20; i += 1) {
    res = physics.stepPlayer(0.05, { forward: 1, strafe: 0, sprint: false, yaw: 0, nowMs: i * 50 });
  }
  assert.ok(res.position[2] < startZ - 2.0, `expected player to walk forward in -Z (${res.position[2]} vs ${startZ})`);
  assert.equal(res.position[1], PLAYER_EYE_HEIGHT);

  // Sprint moves faster and respects outer west movement bound
  physics.setPlayerPose([-12.4, PLAYER_EYE_HEIGHT, 0], -Math.PI / 2);
  for (let i = 0; i < 15; i += 1) {
    res = physics.stepPlayer(0.05, { forward: 1, strafe: 0, sprint: true, yaw: -Math.PI / 2, nowMs: 2000 + i * 50 });
  }
  assert.ok(res.position[0] >= atlanticData.movementBounds.minX, "player must not tunnel past minX bound");

  // Solid wall without home blocks player
  const solidBuilding = atlanticData.buildings.find(b => b.id === "rosa-grocer");
  assert.ok(solidBuilding);
  assert.equal(physics.isBlocked(-9.5, 5), true);

  // Brownstone home doorway gap allows crossing into isolated interior
  const home = atlanticData.homes.find(h => h.id === "brownstone-west-home");
  assert.ok(home);
  const entered = physics.enterHome(home, 5000);
  assert.equal(entered.home.id, home.id);
  assert.equal(physics.getMode(), "interior");
  const interiorBounds = physics.getActiveBounds();
  assert.ok(interiorBounds.maxX < 5, "interior bounds must be strictly isolated from street bounds");

  const exited = physics.exitHome(6000);
  assert.equal(exited.exitedHome.id, home.id);
  assert.equal(physics.getMode(), "exterior");

  const removed = physics.dispose();
  assert.ok(removed > 25);
  assert.equal(physics.getStats().bodyCount, 0);
});

test("cannon-es physics: greenpoint builds cleanly, hero sedan drives/steers/stops/exits, and prop inspection clamps rotation", () => {
  const physics = createBrooklynPhysicsWorld({ CANNON, worldData: greenpointData });
  const hero = physics.getHeroCar();
  assert.ok(hero);

  // Drive sedan forward and steer
  const entered = physics.enterCar();
  assert.equal(entered.active, true);
  assert.equal(physics.getDrivingState().active, true);
  const startCarZ = physics.getHeroCar().position[2];

  let step = null;
  for (let i = 0; i < 16; i += 1) {
    step = physics.stepDriving(0.05, { throttle: 1, steer: 0.25 });
  }
  assert.ok(step.z < startCarZ - 1.0, "hero sedan should accelerate forward");
  assert.ok(Math.abs(step.yaw) > 0.01, "hero sedan should steer");

  // Exit car restores static hero collider & places player safely beside car
  const exitRes = physics.exitCar();
  assert.equal(exitRes.ok, true);
  assert.equal(physics.getDrivingState().active, false);

  // Inspectable prop (vinyl-crate) obeys resolvePropInspection & clampInspectRotation limits
  const prop = physics.getInspectableProps()[0];
  assert.equal(prop.propId, "vinyl-crate");
  const tooFar = physics.beginInspectProp(prop.propId, { x: 0, y: 1.65, z: 20 });
  assert.equal(tooFar.ok, false);

  const okInspect = physics.beginInspectProp(prop.propId, {
    x: prop.home.position.x - 1.0,
    y: 1.65,
    z: prop.home.position.z
  });
  assert.equal(okInspect.ok, true);

  const rotated = physics.rotateInspectProp(90, -180);
  assert.equal(rotated.snappedPitchDeg, prop.inspect.rotation.maxPitch);
  assert.equal(rotated.snappedYawDeg, prop.inspect.rotation.minYaw);

  const returned = physics.endInspectProp();
  assert.equal(returned.propId, prop.propId);
  assert.equal(physics.getInspectState().active, false);

  physics.dispose();
});

test("cannon-es physics: neutral input release zeros player and car motion on blur, pointercancel, and visibilitychange", () => {
  const physics = createBrooklynPhysicsWorld({ CANNON, worldData: atlanticData });
  for (const eventName of ["blur", "pointercancel", "visibilitychange"]) {
    physics.stepPlayer(0.05, { forward: 1, strafe: 0.5, sprint: true, yaw: 0, nowMs: 100 });
    assert.ok(Math.hypot(...physics.getPlayerVelocity()) > 0.1);
    physics.releaseControls(eventName);
    const stats = physics.getStats();
    assert.equal(stats.lastReleaseEvent, eventName);
    assert.deepEqual(stats.playerVelocity, [0, 0, 0]);
  }

  physics.enterCar();
  for (let i = 0; i < 8; i += 1) physics.stepDriving(0.05, { throttle: 1, steer: 0.4 });
  assert.ok(physics.getDrivingState().speed > 0.5);
  const stopped = physics.stepDriving(0.05, { throttle: 1, steer: 1, event: "pointercancel" });
  assert.equal(stopped.speed, 0);
  assert.equal(stopped.steer, 0);
  assert.equal(physics.getStats().lastReleaseEvent, "pointercancel");

  physics.dispose();
});

test("asset-loader: enforces provenance license guard, relative subpath URLs, empty-manifest no-404 safety, and disposal", async () => {
  assert.equal(ALLOWED_ASSET_LICENSES.has("CC0-1.0"), true);
  assert.equal(FORBIDDEN_ASSET_LICENSES.has("CC-BY-NC"), true);

  for (const badPath of [
    "",
    "/models/lamp.glb",
    "models\\lamp.glb",
    "../secret.glb",
    "models/../../x.glb",
    "models/./x.glb",
    "https://example.com/lamp.glb",
    "C:/assets/lamp.glb",
    "models/lamp?v=1",
    "models/noext"
  ]) {
    assert.equal(validateProvenanceAssetPath(badPath).ok, false, `expected reject for ${badPath}`);
  }
  assert.equal(validateProvenanceAssetPath("models/street-lamp.glb").ok, true);
  assert.equal(
    resolveRelativeAssetUrl("models/street-lamp.glb", "https://example.github.io/mul-yon/index.html"),
    "https://example.github.io/mul-yon/assets/models/street-lamp.glb"
  );

  // License rejections
  for (const badLicense of ["GPL", "AGPL", "LGPL", "CC-BY-NC", "editorial-only", "unlicensed", "CC-BY-4.0"]) {
    const res = validateProvenanceEntryForLoader({ id: "lamp", path: "models/lamp.glb", license: badLicense });
    assert.equal(res.ok, false, `expected reject for license ${badLicense}`);
  }
  assert.equal(
    validateProvenanceEntryForLoader({ id: "lamp", path: "models/lamp.glb", license: "CC0-1.0" }).ok,
    true
  );

  // Empty live PROVENANCE.json returns null cleanly with zero extra fetches
  const fetched = [];
  const liveManifest = readJson("public/assets/PROVENANCE.json");
  const loader = createAssetLoader({
    baseURI: "http://127.0.0.1:3456/index.html",
    GLTFLoader: class FakeGltf {},
    HDRLoader: class FakeHdr {},
    fetchImpl: async url => {
      fetched.push(url);
      return { ok: true, async json() { return liveManifest; } };
    }
  });
  const prov = await loader.loadProvenance();
  assert.equal(prov.ok, true);
  assert.equal(await loader.loadOptionalGltf("hero-sedan"), null);
  assert.equal(await loader.loadOptionalHdrEnvironment("brooklyn-golden-hour"), null);
  assert.equal(fetched.length, 1, "must only fetch PROVENANCE.json when no asset is registered");
  loader.dispose();
});

test("asset-loader: cached HDR environment survives single-scene disposal and disposes once on loader teardown", async () => {
  const manifest = {
    schemaVersion: 1,
    allowedLicenses: ["CC0-1.0"],
    forbiddenLicenses: [],
    assets: [{ id: "brooklyn-golden-hour", path: "worlds/packages/brooklyn-1984/assets/hdri/test.hdr", license: "CC0-1.0" }]
  };
  let hdrLoadCalls = 0;
  let targetDisposeCalls = 0;
  let textureDisposeCalls = 0;
  const fakeTexture = {
    isTexture: true,
    dispose() { textureDisposeCalls += 1; }
  };
  const fakeRenderTarget = {
    texture: fakeTexture,
    dispose() { targetDisposeCalls += 1; }
  };
  class FakeHdrLoader {
    load(_url, onLoad) {
      hdrLoadCalls += 1;
      onLoad({ mapping: null, dispose() {} });
    }
  }
  const fakeThree = {
    EquirectangularReflectionMapping: 303,
    PMREMGenerator: class {
      compileEquirectangularShader() {}
      fromEquirectangular() { return fakeRenderTarget; }
      dispose() {}
    }
  };
  const loader = createAssetLoader({
    THREE: fakeThree,
    renderer: {},
    HDRLoader: FakeHdrLoader,
    baseURI: "http://127.0.0.1:3456/index.html",
    fetchImpl: async () => ({ ok: true, async json() { return manifest; } })
  });

  const [hdrA, hdrConcurrent] = await Promise.all([
    loader.loadOptionalHdrEnvironment("brooklyn-golden-hour"),
    loader.loadOptionalHdrEnvironment("brooklyn-golden-hour")
  ]);
  assert.equal(hdrLoadCalls, 1, "concurrent HDR requests must deduplicate");
  assert.equal(hdrA, hdrConcurrent);
  assert.equal(hdrA.envMap, fakeTexture);
  assert.equal(loader.getDisposableCount(), 1);

  // Single-scene disposal (both scene.environment and explicit extraDisposables) must NOT kill cached HDR.
  const sceneA = { environment: hdrA.envMap, children: [], clear() {} };
  disposeSceneResources(sceneA, [hdrA.renderTarget]);
  assert.equal(targetDisposeCalls, 0, "scene teardown must not dispose loader-owned HDR renderTarget");
  assert.equal(textureDisposeCalls, 0, "scene teardown must not dispose loader-owned HDR texture");

  // Second scene still gets the live cached HDR without reloading.
  const hdrB = await loader.loadOptionalHdrEnvironment("brooklyn-golden-hour");
  assert.equal(hdrB, hdrA);
  assert.equal(hdrLoadCalls, 1);

  // Only loader.dispose() kills the cached renderTarget, and repeat disposes stay idempotent.
  assert.equal(loader.dispose(), 1);
  assert.equal(targetDisposeCalls, 1);
  assert.equal(loader.dispose(), 0);
  assert.equal(targetDisposeCalls, 1);
  disposeSceneResources({ environment: hdrB.envMap, children: [], clear() {} }, [hdrB.renderTarget]);
  assert.equal(targetDisposeCalls, 1);
});

test("disposal: disposes InstancedMesh, light shadow map/mapPass/shadow, and clears scene background/environment", () => {
  const counts = { instanced: 0, shadowMap: 0, shadowPass: 0, shadowObj: 0, bg: 0, env: 0 };
  const instanced = { isInstancedMesh: true, dispose() { counts.instanced += 1; }, children: [] };
  const light = {
    shadow: {
      map: { dispose() { counts.shadowMap += 1; } },
      mapPass: { dispose() { counts.shadowPass += 1; } },
      dispose() { counts.shadowObj += 1; }
    },
    children: []
  };
  const scene = {
    background: { dispose() { counts.bg += 1; } },
    environment: { dispose() { counts.env += 1; } },
    children: [instanced, light],
    clear() { this.children = []; }
  };

  disposeSceneResources(scene);
  assert.deepEqual(counts, { instanced: 1, shadowMap: 1, shadowPass: 1, shadowObj: 1, bg: 1, env: 1 });
  assert.equal(scene.background, null);
  assert.equal(scene.environment, null);
  assert.equal(disposeObject3D(null), 0);

  // Mobile coarse DPR cap 1.5 / desktop cap 2.0
  assert.equal(computeCappedDpr({ devicePixelRatio: 3, coarsePointer: true }), 1.5);
  assert.equal(computeCappedDpr({ devicePixelRatio: 3, coarsePointer: false }), 2.0);
});

test("world-travel: switchBrooklynEngine gracefully falls back to WebGL 1 when Three.js is unavailable", async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  globalThis.window = { location: { origin: "http://127.0.0.1", search: "" } };
  globalThis.document = { baseURI: "http://127.0.0.1/index.html", pointerLockElement: null };

  try {
    const messages = [];
    const state = {
      activeEngine: "webgl1",
      preferredBrooklynEngine: "webgl1",
      currentWorldPath: "era/1980s/nyc/brooklyn/atlantic-ave.json",
      camera: { position: [0, 1.65, 19], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(),
      threeEngine: {
        isSupported: () => false,
        getInitError: () => "WebGL2 disabled in test",
        unloadScene() {}
      },
      world: {
        engine: "webgl1",
        mode: "exterior",
        data: atlanticData,
        name: atlanticData.name,
        exterior: { movementBounds: atlanticData.movementBounds, colliders: [], labels: [] }
      }
    };
    const travel = createWorldTravelController({
      dom: {
        canvas: { hidden: false, style: {} },
        shell: { classList: { remove() {} } },
        welcomeCard: { classList: { remove() {} } },
        connectionLabel: { textContent: "" },
        worldName: { textContent: "" },
        arcadePanel: { hidden: true },
        storefrontPanel: { hidden: true }
      },
      state,
      renderer: { resizeCanvas() {}, rebuildLabels() {} },
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        showInteractionMessage(msg) { messages.push(msg); },
        releaseVehicleControls() {}
      }
    });

    const res = await travel.switchBrooklynEngine("three");
    assert.equal(res.ok, false);
    assert.equal(state.activeEngine, "webgl1");
    assert.equal(state.preferredBrooklynEngine, "webgl1");
    assert.ok(messages.some(m => /WebGL 1/i.test(m)));

    const menuState = travel.getBrooklynEngineMenuState();
    assert.equal(menuState.isThree, false);
    assert.match(menuState.label, /WebGL 1/);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test("world-travel: default Brooklyn engine is Three.js and ?renderer=webgl1 selects the fallback", () => {
  assert.equal(resolveInitialBrooklynEnginePreference("", null), "three");
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=three", null), "three");
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=webgl1", null), "webgl1");
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=legacy", null), "webgl1");
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=classic", null), "webgl1");
  // Explicit URL wins over stale in-memory preference (prevents sticky webgl1 fallback).
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=webgl1", "three"), "webgl1");
  assert.equal(resolveInitialBrooklynEnginePreference("?renderer=three", "webgl1"), "three");
  assert.equal(resolveInitialBrooklynEnginePreference("", "webgl1"), "webgl1");
});

test("Stage 2B guardrails: zero Hebrew, zero external URLs, zero innerHTML, and zero vendor-internal imports under public/src/core/engine", () => {
  const threeDir = path.join(ROOT, "public/src/core/engine");
  const files = fs.readdirSync(threeDir).filter(f => f.endsWith(".js"));
  for (const expected of ["asset-loader.js", "disposal.js", "three-engine.js"]) {
    assert.ok(files.includes(expected), `missing ${expected}`);
  }
  for (const file of files) {
    const src = fs.readFileSync(path.join(threeDir, file), "utf8");
    assertSourceHygiene(src, file, { hebrew: true });
    assert.doesNotMatch(src, /\.\.\/\.\.\/vendor\//, `${file} must not hardcode relative vendor paths`);
    assert.doesNotMatch(src, /transmission\s*:/, `${file} must not configure transmission (no extra render targets)`);
  }
});

test("brooklyn-look: daylight sky/exposure/fog stay bounded and stars are strictly night-gated", () => {
  const day = getBrooklynAtmosphere(0);
  assert.ok(day.exposure >= 0.78 && day.exposure <= 0.92, `day exposure ${day.exposure} out of guardrail`);
  assert.ok(day.environmentIntensity >= 0.4 && day.environmentIntensity <= 0.65);
  assert.ok(day.sunIntensity > day.hemiIntensity);
  assert.ok(day.skyUniforms.rayleigh < 2);
  for (const channel of day.fogColor) assert.ok(channel < 240, "day fog must never be blinding white");
  assert.ok(
    Math.max(...day.fogColor) - Math.min(...day.fogColor) > 10,
    "day fog should stay tinted, not grey-white"
  );

  const dusk = getBrooklynAtmosphere(0.55);
  const night = getBrooklynAtmosphere(1);
  assert.equal(getDuskAmount(0.5), 1);
  assert.ok(dusk.fogColor[0] > night.fogColor[0], "dusk horizon stays warmer than night");
  assert.ok(night.fogColor[2] > night.fogColor[0], "night horizon reads slate-navy");

  assert.equal(getStarOpacity(0), 0);
  assert.equal(getStarOpacity(0.05), 0);
  assert.ok(getStarOpacity(0.5) < 0.1);
  assert.ok(getStarOpacity(0.9) > 0.5);
  let previous = -1;
  for (let n = 0; n <= 1; n += 0.05) {
    const value = getStarOpacity(n);
    assert.ok(value >= previous - 1e-9, "star opacity must be monotonic");
    previous = value;
  }

  assert.ok(getWindowGlow(1) > getWindowGlow(0));
  assert.ok(getLampGlow(1) > getLampGlow(0));
  assert.ok(day.skyUniforms.cloudCoverage >= 0 && day.skyUniforms.cloudCoverage <= 1);
  assert.equal(night.skyUniforms.sunDisc, 0);
  assert.ok(day.skyUniforms.sunDisc > 0);

  // The shared 24h clock drives the same DAY/DUSK/NIGHT timeline as the HUD:
  // ~70-80% bright day & golden dusk, ~20-30% shorter readable night.
  assert.equal(getNightAmountForHour(12), 0);
  assert.equal(getNightAmountForHour(0), 1);
  assert.equal(getNightAmountForHour(20), 0.5);
  assert.ok(getNightAmountForHour(18) < 0.25);
  assert.ok(getNightAmountForHour(21) > 0.75);
  let evening = -1;
  for (let hour = 16; hour <= 22; hour += 1) {
    const value = getNightAmountForHour(hour);
    assert.ok(value >= evening - 1e-9, "night amount must rise monotonically through the evening");
    evening = value;
  }

  let dayOrDuskSamples = 0;
  let nightSamples = 0;
  for (let i = 0; i < 240; i += 1) {
    const hour = (i / 240) * 24;
    if (getNightAmountForHour(hour) >= 0.75) nightSamples += 1;
    else dayOrDuskSamples += 1;
  }
  const nightShare = nightSamples / 240;
  const dayDuskShare = dayOrDuskSamples / 240;
  assert.ok(dayDuskShare >= 0.7 && dayDuskShare <= 0.8, `expected 70-80% day/dusk, got ${(dayDuskShare * 100).toFixed(1)}%`);
  assert.ok(nightShare >= 0.2 && nightShare <= 0.3, `expected 20-30% night, got ${(nightShare * 100).toFixed(1)}%`);
  assert.ok(night.hemiIntensity >= 0.45, `night hemi fill ${night.hemiIntensity} too dark`);
  assert.ok(night.sunIntensity >= 0.4, `night moon intensity ${night.sunIntensity} too dark`);
  assert.ok(night.environmentIntensity >= 0.25, `night env intensity ${night.environmentIntensity} too dark`);

  for (let n = 0; n <= 1; n += 0.1) {
    const atmo = getBrooklynAtmosphere(n);
    assert.ok(atmo.exposure > 0.5 && atmo.exposure <= 1.0);
    assert.ok(atmo.environmentIntensity >= 0 && atmo.environmentIntensity <= 1);
    assert.ok(atmo.fogColor.every(c => c >= 0 && c <= 255));
    assert.ok(atmo.fogColor.some(c => c < 232), "fog must never clamp to pure white");
  }
});

test("brooklyn-look: morning daylight is cooler than sunset at equal daylight elevation", () => {
  const morningShift = getTimeOfDayShift(8);
  const eveningShift = getTimeOfDayShift(18.5);
  assert.equal(morningShift.morning, 1);
  assert.equal(morningShift.evening, 0);
  assert.equal(eveningShift.morning, 0);
  assert.equal(eveningShift.evening, 1);
  assert.equal(getTimeOfDayShift(12).warmth, 0, "noon is neutral");
  assert.equal(getTimeOfDayShift(null).warmth, 0, "missing hour stays neutral");

  // Same nightAmount means the same sun-elevation scalar; only the signed
  // clock hour may separate the two palettes.
  for (const nightAmount of [0, 0.08, 0.2]) {
    const morning = getBrooklynAtmosphere(nightAmount, 8);
    const evening = getBrooklynAtmosphere(nightAmount, 18.5);
    assert.ok(
      morning.fogColor[2] > evening.fogColor[2] + 20,
      `morning fog must keep more blue (${morning.fogColor} vs ${evening.fogColor})`
    );
    assert.ok(
      (morning.fogColor[0] - morning.fogColor[2]) < (evening.fogColor[0] - evening.fogColor[2]) - 20,
      "morning fog must carry less orange bias than sunset"
    );
    assert.ok(
      (morning.sunColor[0] - morning.sunColor[2]) < (evening.sunColor[0] - evening.sunColor[2]),
      `morning sun must be less orange (${morning.sunColor} vs ${evening.sunColor})`
    );
    assert.ok(
      morning.hemiSkyColor[2] > evening.hemiSkyColor[2],
      "morning sky fill must keep more blue"
    );
    assert.ok(
      morning.environmentIntensity < evening.environmentIntensity,
      "golden-hour HDRI cast is attenuated in the morning"
    );
    assert.ok(
      morning.sunElevation > evening.sunElevation,
      "morning sun rides higher than the sunset sun"
    );
  }

  // Legacy single-argument calls stay on the neutral palette.
  const legacy = getBrooklynAtmosphere(0);
  assert.equal(legacy.timeOfDay.morning, 0);
  assert.equal(legacy.timeOfDay.evening, 0);
  assert.equal(legacy.fogColor[2], 198);
});

test("computeSignboardCanvasSize matches 3D sign mesh aspect ratios without horizontal stretch", () => {
  const cases = [
    ["storefront", 6.4, 0.5],
    ["portal", 3.7, 0.62],
    ["blade", 1.5, 0.3],
    ["newsstand", 1.0, 0.24]
  ];
  for (const [label, meshW, meshH] of cases) {
    const { width, height } = computeSignboardCanvasSize(meshW, meshH);
    const meshAspect = meshW / meshH;
    const canvasAspect = width / height;
    const err = Math.abs(canvasAspect - meshAspect) / meshAspect;
    assert.ok(err < 0.02, `${label} aspect error ${(err * 100).toFixed(2)}% exceeds 2% (${width}x${height} vs ${meshW}x${meshH})`);
  }
});

test("brooklyn-look: anisotropy resolves renderer max with headless fallbacks", () => {
  assert.equal(resolveMaxAnisotropy(null), 4);
  assert.equal(resolveMaxAnisotropy({}), 4);
  assert.equal(resolveMaxAnisotropy({ getMaxAnisotropy: () => 16 }), 8);
  assert.equal(resolveMaxAnisotropy({ getMaxAnisotropy: () => 2 }), 2);
  assert.equal(resolveMaxAnisotropy({ getMaxAnisotropy: () => 0 }), 4);
  assert.equal(resolveMaxAnisotropy({ getMaxAnisotropy: () => { throw new Error("no gl"); } }), 4);
  assert.equal(resolveMaxAnisotropy(6), 6);
});

test("brooklyn facade depth stack keeps parallel layers at least 2cm apart", () => {
  const offsets = BROOKLYN_FACADE_OFFSETS;
  const pairs = [
    ["windowGlass", "windowJamb"],
    ["windowJamb", "windowLintel"],
    ["windowGlass", "windowSill"],
    ["windowSill", "flowerBox"],
    ["storefrontGlass", "storefrontFrame"],
    ["shopDoorGlass", "shopDoorFrame"],
    ["plinth", "storefrontFrame"],
    ["plinth", "brownstoneDoor"],
    ["brownstoneDoor", "brownstoneFrame"]
  ];
  for (const [inner, outer] of pairs) {
    assert.ok(
      offsets[outer] - offsets[inner] >= 0.02 - 1e-9,
      `${outer} must sit at least 2cm proud of ${inner}`
    );
  }
  assert.ok(offsets.belt - offsets.beltShadow >= 0.005);
  assert.ok(offsets.shopDoorHandle > offsets.shopDoorGlass);
});

test("brooklyn-pbr: face texture registers in disposables and disposes exactly once", () => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: tag => (tag === "canvas" ? makeCanvasMock() : null) };
  try {
    const disposables = [];
    const texture = createPersonFaceTexture(THREE, disposables);
    assert.ok(texture);
    assert.equal(disposables.length, 1);
    let disposeEvents = 0;
    texture.addEventListener("dispose", () => { disposeEvents += 1; });
    for (const item of disposables) item.dispose();
    assert.equal(disposeEvents, 1);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("brooklyn-pbr: every texture factory is Node-safe and registers nothing without a DOM", () => {
  const fakeTHREE = {};
  const disposables = [];
  const triplets = [
    createBrooklynBrickTextures(fakeTHREE, disposables),
    createBrooklynAsphaltTextures(fakeTHREE, disposables),
    createBrooklynSidewalkTextures(fakeTHREE, disposables),
    createStorefrontWindowTextures(fakeTHREE, disposables),
    createWoodPlankTextures(fakeTHREE, disposables),
    createManholeTextures(fakeTHREE, disposables),
    createDrainGrateTextures(fakeTHREE, disposables),
    createTreeBarkTextures(fakeTHREE, disposables),
    createSkylineFacadeTextures(fakeTHREE, disposables)
  ];
  for (const triplet of triplets) {
    assert.deepEqual(triplet, { map: null, bumpMap: null, roughnessMap: null });
  }
  const singles = [
    createLaneStripeTexture(fakeTHREE, disposables),
    createCrosswalkTexture(fakeTHREE, disposables),
    createAwningStripeTexture(fakeTHREE, disposables),
    createSignboardTexture(fakeTHREE, disposables),
    createFoliageClusterTexture(fakeTHREE, disposables),
    createPersonFaceTexture(fakeTHREE, disposables),
    createContactShadowTexture(fakeTHREE, disposables),
    createEdgeShadowTexture(fakeTHREE, disposables)
  ];
  for (const texture of singles) assert.equal(texture, null);
  assert.equal(disposables.length, 0);
});

test("brooklyn-scene-adapter: creates one sidewalk texture set and reuses it for stone (no duplicate maps)", () => {
  const src = [
    "brooklyn-scene-adapter.js",
    "brooklyn-scene-world.js",
    "brooklyn-scene-cast.js",
    "brooklyn-scene-subsystems.js",
    "brooklyn-scene-qa.js"
  ].map(file => fs.readFileSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/src/scene", file), "utf8")).join("\n");
  const calls = src.match(/createBrooklynSidewalkTextures\s*\(/g) || [];
  assert.equal(calls.length, 1, "createBrooklynSidewalkTextures must be invoked exactly once");
  assert.match(
    src,
    /const\s+stoneTex\s*=\s*\{\s*map:\s*sidewalkTex\.map,\s*bumpMap:\s*sidewalkTex\.bumpMap,\s*roughnessMap:\s*sidewalkTex\.roughnessMap\s*\}/,
    "stoneTex must reuse the sidewalk texture maps (separate triplet wrapper for local-PBR swaps)"
  );
  assert.match(src, /concrete:\s*sidewalkTex/, "concrete local-PBR slot must still target sidewalkTex");
  assert.match(src, /stone:\s*stoneTex/, "stone local-PBR slot must still target stoneTex");
});

test("three adapter: atlantic-ave and greenpoint build, update, and dispose in a Node canvas mock", () => {
  const previousDocument = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    for (const worldData of [atlanticData, greenpointData]) {
      const adapter = createBrooklynSceneAdapter({
        THREE,
        CANNON,
        Sky: null,
        renderer: null,
        data: worldData,
        reducedMotion: false,
        coarsePointer: false
      });
      const diagnostics = adapter.getDiagnostics();
      assert.equal(diagnostics.counts.buildings, worldData.buildings.length);
      assert.ok(diagnostics.instancedPropCount > 0, "street furniture should be instanced");
      assert.equal(diagnostics.hasPmremEnv, false);
      assert.equal(diagnostics.anisotropy, 4);
      assert.equal(diagnostics.cameraMode, "third-person", "exterior spawn defaults to behind-the-player view");
      assert.ok(adapter.scene.children.length > 0);
      adapter.update(0.016, 16, { throttle: 1, steer: 0 });
      adapter.update(0.016, 32, {});
      assert.ok(adapter.camera.fov >= 50 && adapter.camera.fov <= 58, `third-person FOV ${adapter.camera.fov} stays comfortable`);
      assert.equal(adapter.handleKeyAction("KeyV"), true);
      adapter.update(0.016, 48, {});
      assert.equal(adapter.getDiagnostics().cameraMode, "overhead");
      assert.ok(adapter.camera.fov < 50, "overhead hover view uses a tighter lens");
      adapter.handleKeyAction("KeyV");
      adapter.update(0.016, 64, {});
      assert.equal(adapter.getDiagnostics().cameraMode, "first-person");
      adapter.dispose();
      assert.equal(adapter.scene.children.length, 0, "dispose must clear the scene graph");
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("three adapter: atmosphere updates are dirty-checked instead of rewritten every frame", () => {
  const previousDocument = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    const adapter = createBrooklynSceneAdapter({ THREE, CANNON, Sky: null, renderer: null, data: atlanticData });
    try {
      const background = adapter.scene.background;
      const originalCopy = background.copy.bind(background);
      let atmosphereCopies = 0;
      background.copy = color => {
        atmosphereCopies += 1;
        return originalCopy(color);
      };
      adapter.update(0.0005, 16, {});
      assert.equal(atmosphereCopies, 0, "a sub-epsilon clock step must not rewrite the atmosphere");
      adapter.setReducedMotion(true);
      adapter.update(0.0005, 32, {});
      assert.equal(atmosphereCopies, 1, "a reduced-motion change reapplies the atmosphere once");
      adapter.update(0.0005, 48, {});
      assert.equal(atmosphereCopies, 1, "the same state must not reapply again");
    } finally {
      adapter.dispose();
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test("render-loop gating: heavy overlays pause the 3D step, lamps avoid per-frame sort, and no backdrop blur remains", () => {
  const appSrc = fs.readFileSync(path.join(ROOT, "public/src/app.js"), "utf8");
  assert.match(appSrc, /const HEAVY_OVERLAY_KEYS = \[[^\]]*"arcadePanel"[^\]]*"moderationPanel"\]/);
  assert.match(appSrc, /if \(!document\.hidden && !isHeavyOverlayOpen\(\) && !splashShowcaseActive\) \{/);
  assert.match(appSrc, /arcade\.updateArcade\(delta\);/);

  const lightingSrc = fs.readFileSync(path.join(ROOT, "public/worlds/packages/brooklyn-1984/src/scene/brooklyn-sky-lighting.js"), "utf8");
  assert.doesNotMatch(lightingSrc, /\[\.\.\.lamps\]\.sort\(/);
  assert.match(lightingSrc, /LAMP_MOVE_EPSILON_SQ/);

  const styles = fs.readFileSync(path.join(ROOT, "public/styles.css"), "utf8");
  assert.doesNotMatch(styles, /backdrop-filter/);
});
