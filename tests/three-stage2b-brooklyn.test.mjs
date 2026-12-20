import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import {
  BROOKLYN_PHYSICS_VERSION,
  PLAYER_EYE_HEIGHT,
  createBrooklynPhysicsWorld
} from "../public/src/three/physics-world.js";
import {
  ALLOWED_ASSET_LICENSES,
  FORBIDDEN_ASSET_LICENSES,
  createAssetLoader,
  resolveRelativeAssetUrl,
  validateProvenanceAssetPath,
  validateProvenanceEntryForLoader
} from "../public/src/three/asset-loader.js";
import {
  computeCappedDpr,
  disposeObject3D,
  disposeSceneResources
} from "../public/src/three/disposal.js";
import { createWorldTravelController } from "../public/src/app/world-travel.js";
import { createModuleRegistry } from "../public/src/module-registry.js";

const ROOT = process.cwd();

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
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

test("Stage 2B guardrails: zero Hebrew, zero external URLs, zero innerHTML, and zero vendor-internal imports under public/src/three", () => {
  const threeDir = path.join(ROOT, "public/src/three");
  const files = fs.readdirSync(threeDir).filter(f => f.endsWith(".js"));
  for (const expected of ["asset-loader.js", "physics-world.js", "brooklyn-pbr.js", "brooklyn-scene-adapter.js", "disposal.js", "three-engine.js"]) {
    assert.ok(files.includes(expected), `missing ${expected}`);
  }
  for (const file of files) {
    const src = fs.readFileSync(path.join(threeDir, file), "utf8");
    assert.doesNotMatch(src, /[\u0590-\u05FF]/, `${file} must contain zero Hebrew`);
    assert.doesNotMatch(src, /https?:\/\//i, `${file} must contain zero external URLs`);
    assert.doesNotMatch(src, /\.innerHTML\b/, `${file} must not use innerHTML`);
    assert.doesNotMatch(src, /\.\.\/\.\.\/vendor\//, `${file} must not hardcode relative vendor paths`);
  }
});
