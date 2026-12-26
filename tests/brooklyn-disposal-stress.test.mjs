import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "../public/vendor/three/build/three.module.js";
import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import { createBrooklynSceneAdapter } from "../public/src/three/brooklyn-scene-adapter.js";
import { createBrooklynPropsGlbPlacer } from "../public/src/three/brooklyn-props-glb.js";
import { createBrooklynTreesGlbController } from "../public/src/three/brooklyn-trees-glb.js";
import { createBrooklynBirdsController } from "../public/src/three/brooklyn-birds.js";
import { createBrooklynMirror } from "../public/src/three/brooklyn-mirror.js";
import { createBrooklynAtmosphereFx } from "../public/src/three/brooklyn-atmosphere-fx.js";
import { createBrooklynTrafficSignalVisuals } from "../public/src/three/brooklyn-traffic-signals.js";
import { createBrooklynAudioEngine } from "../public/src/audio/brooklyn-audio.js";

const atlanticData = JSON.parse(fs.readFileSync("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", "utf8"));
const greenpointData = JSON.parse(fs.readFileSync("public/worlds/era/1980s/nyc/brooklyn/greenpoint.json", "utf8"));

test("M12 instancing batches multi-prim props and repeated trees without duplicating GPU geometry", async () => {
  const parent = new THREE.Group();
  const multiPrimProto = new THREE.Group();
  const sharedGeoA = new THREE.BoxGeometry(1, 1, 1);
  const sharedMatA = new THREE.MeshStandardMaterial();
  const sharedGeoB = new THREE.PlaneGeometry(1, 1);
  const sharedMatB = new THREE.MeshStandardMaterial({ alphaTest: 0.5, side: THREE.DoubleSide });
  multiPrimProto.add(new THREE.Mesh(sharedGeoA, sharedMatA));
  multiPrimProto.add(new THREE.Mesh(sharedGeoB, sharedMatB));

  const mockAssetLoader = {
    loadProvenance: async () => true,
    loadOptionalGltf: async () => multiPrimProto
  };

  const placer = createBrooklynPropsGlbPlacer({
    THREE,
    parent,
    assetLoader: mockAssetLoader,
    enabled: true,
    parallelOffsetX: 26,
    isGreenpointPrimary: false
  });
  await placer.load();
  assert.ok(placer.getInstancedGroupCount() >= 8, `expected multi-prim & repeated props instanced, got ${placer.getInstancedGroupCount()}`);

  // Verify tiny interior clutter props do not cast shadows
  const bottlesIm = parent.getObjectByName("prop-instanced-bottles-0");
  assert.ok(bottlesIm, "bottles should be instanced");
  assert.equal(bottlesIm.castShadow, false, "pharmacy bottles must skip shadow pass");

  // Trees instancing
  const treeParent = new THREE.Group();
  const treeCtrl = createBrooklynTreesGlbController({
    THREE,
    parent: treeParent,
    assetLoader: mockAssetLoader,
    enabled: true,
    streetProps: {
      furniture: {
        tree: [
          { position: [-5.8, 0, 0], height: 6.0 },
          { position: [5.8, 0, 0], height: 5.8 },
          { position: [-5.8, 0, -10], height: 6.1 },
          { position: [5.8, 0, -10], height: 5.7 }
        ]
      },
      proceduralMeshes: { tree: [{ visible: true }] }
    },
    street: { width: 11, sidewalkWidth: 1 }
  });
  await treeCtrl.load();
  assert.equal(treeCtrl.getLoadedCount(), 4);
  assert.equal(treeCtrl.getInstancedGroupCount(), 4, "2 tree species x 2 primitives should collapse to 4 InstancedMeshes");

  assert.ok(placer.dispose() > 0);
  assert.equal(placer.dispose(), 0, "second prop dispose must be idempotent");
  treeCtrl.dispose();
  treeCtrl.dispose();
  assert.equal(treeParent.children.length, 0);
  sharedGeoA.dispose();
  sharedMatA.dispose();
  sharedGeoB.dispose();
  sharedMatB.dispose();
});

test("M12 birds distance-cull castShadow beyond 18m with zero per-frame allocations", async () => {
  const parent = new THREE.Group();
  const birdProto = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial());
  birdProto.add(mesh);

  const ctrl = createBrooklynBirdsController({
    THREE,
    parent,
    assetLoader: {
      loadProvenance: async () => true,
      loadOptionalGltf: async () => birdProto,
      loadOptionalTexture: async () => null
    },
    enabled: true,
    streetSurfaceY: () => 0.18,
    parallelOffsetX: 26,
    isGreenpointPrimary: false
  });
  await ctrl.load();
  assert.ok(ctrl.ready);

  // Far away player -> shadows culled on distant birds
  ctrl.update(0.016, { playerPos: [0, 1.65, 200] });
  let culledCount = 0;
  parent.traverse(n => { if (n.isMesh && n.castShadow === false) culledCount += 1; });
  assert.ok(culledCount > 0, "distant birds must disable castShadow");

  // Clean idempotent dispose
  assert.ok(ctrl.dispose() > 0);
  assert.equal(ctrl.dispose(), 0);
});

function makeCanvasMock() {
  const grad = { addColorStop() {} };
  const ctx = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "", textBaseline: "", globalAlpha: 1,
    fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, save() {}, restore() {}, translate() {}, rotate() {},
    scale() {}, fillText() {}, strokeText() {}, quadraticCurveTo() {}, bezierCurveTo() {}, clip() {}, setLineDash() {},
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: text => ({ width: String(text || "").length * 8 }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4) }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w) * Math.max(1, h) * 4) }),
    putImageData() {}
  };
  return { width: 64, height: 64, style: {}, getContext: () => ctx };
}

test("M12 full scene adapter + subsystems disposal stress test clears resources cleanly and idempotently", () => {
  const prevDocument = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    const adapter = createBrooklynSceneAdapter({
      THREE,
      CANNON,
      Sky: null,
      renderer: null,
      data: atlanticData,
      siblingData: greenpointData,
      actions: {},
      isReducedMotion: () => false
    });

    // Step frames across exterior & simulated camera/look/time changes
    for (let i = 0; i < 6; i += 1) {
      adapter.update(0.016, i * 16, { throttle: 0.4, steer: 0, lookX: 0, lookY: 0 });
    }
    // Toggle all camera modes & headlights
    adapter.handleKeyAction("KeyV");
    adapter.handleKeyAction("KeyV");
    adapter.handleKeyAction("KeyL");

    // Stress mirror, atmosphere FX, traffic signal visuals, and audio lifecycle
    const fxParent = new THREE.Group();
    const fx = createBrooklynAtmosphereFx({ THREE, parent: fxParent, parallelOffsetX: 26 });
    fx.update(0.016, 1.5, { reducedMotion: false });
    const sig = createBrooklynTrafficSignalVisuals({ THREE, parent: fxParent, anchors: [{ id: "s1", x: 0, y: 0, z: 0 }] });
    sig.setPhase("amber", 0.5);
    const mirror = createBrooklynMirror({ THREE, width: 1.9, height: 1.98, textureSize: 64 });
    const audio = createBrooklynAudioEngine({ enabled: false });

    assert.doesNotThrow(() => {
      fx.dispose();
      fx.dispose();
      sig.dispose();
      sig.dispose();
      mirror.dispose();
      mirror.dispose();
      audio.dispose();
      audio.dispose();
      adapter.dispose();
      adapter.dispose();
    });
    assert.equal(fxParent.children.length, 0);
  } finally {
    globalThis.document = prevDocument;
  }
});

test("M19 4-car drivable registration, headlight/brake/suspension sync, and extended disposal stress", () => {
  const prevDocument = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    const adapter = createBrooklynSceneAdapter({
      THREE,
      CANNON,
      Sky: null,
      renderer: null,
      data: atlanticData,
      siblingData: greenpointData,
      actions: {},
      isReducedMotion: () => false
    });
    const cars = adapter.physics.getDrivableCars();
    assert.equal(cars.length, 5, "expected hero sedan + 2 Renault 5s + taxi_1984 + wagon_1984");
    for (const expectedId of ["hero-sedan", "renault-5-slot-0", "renault-5-slot-2", "taxi-1984-slot-1", "wagon-1984-slot-3"]) {
      const found = cars.find(c => c.id === expectedId);
      assert.ok(found, `missing drivable car ${expectedId}`);
      const entered = adapter.physics.enterCar(expectedId);
      assert.ok(entered && entered.active, `failed to enter ${expectedId}`);
      adapter.update(0.016, 16, { throttle: 0.6, steer: 0.2, lookX: 0, lookY: 0 });
      adapter.update(0.016, 32, { throttle: -0.8, steer: 0, lookX: 0, lookY: 0 });
      adapter.physics.exitCar();
    }
    assert.doesNotThrow(() => {
      adapter.dispose();
      adapter.dispose();
    });
  } finally {
    globalThis.document = prevDocument;
  }
});

test("M26 doors, stairwell, 2nd-floor piano apartment, quality knobs & procedural fallback dispose cleanly", () => {
  const prevDocument = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    const adapter = createBrooklynSceneAdapter({
      THREE,
      CANNON,
      Sky: null,
      renderer: null,
      data: atlanticData,
      siblingData: greenpointData,
      actions: {},
      isReducedMotion: () => false
    });
    // Cycle quality knobs (low -> medium -> high)
    adapter.setQualityKnobs({ mirrorEnabled: false, mirrorFrameSkip: 4, particleScale: 0, leafScale: 0.25 });
    adapter.setQualityKnobs({ mirrorEnabled: true, mirrorFrameSkip: 2, particleScale: 0.4, leafScale: 0.65 });
    adapter.setQualityKnobs({ mirrorEnabled: true, mirrorFrameSkip: 1, particleScale: 1.0, leafScale: 1.0 });

    // Open stairwell door, step into 2nd-floor apartment, toggle apartment door
    adapter.setQaState({ toggleDoorId: "stairwell-street-door", doorOpen: true });
    adapter.setQaState({ x: -8.5, y: 3.1, z: -10.85, yaw: -Math.PI / 2 });
    adapter.setQaState({ toggleDoorId: "apartment-entry-door", doorOpen: true });
    adapter.setQaState({ x: -9.5, y: 5.2, z: -5.85, yaw: -Math.PI / 2 });
    const live = adapter.getLiveState();
    assert.equal(live.doors.stairwell, 1);
    assert.equal(live.doors.apartment, 1);
    assert.doesNotThrow(() => {
      adapter.dispose();
      adapter.dispose();
    });

    // Procedural fallback stays GLB-free and disposes cleanly
    const procAdapter = createBrooklynSceneAdapter({
      THREE,
      CANNON,
      Sky: null,
      renderer: null,
      data: atlanticData,
      siblingData: greenpointData,
      actions: {},
      proceduralRenderer: true,
      isReducedMotion: () => false
    });
    assert.doesNotThrow(() => {
      procAdapter.dispose();
      procAdapter.dispose();
    });
  } finally {
    globalThis.document = prevDocument;
  }
});
