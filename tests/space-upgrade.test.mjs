import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as THREE from "../public/vendor/three/build/three.module.js";
import { createSpaceSceneAdapter } from "../public/src/three/space-scene-adapter.js";
import {
  SPACE_ASTEROID_COUNT,
  SPACE_CAMERA_MODES,
  SPACE_LAYOUT,
  writeAsteroidPose,
  writeCometPose,
  writeQuatForward,
  writeQuatUp,
  writeThrusterStateVisual
} from "../public/src/three/space-config.js";
import {
  quatForward,
  quatNormalize,
  quatUp
} from "../public/src/vehicles/spaceship-controller.js";

const ROOT = process.cwd();
const solarData = JSON.parse(
  fs.readFileSync(path.join(ROOT, "public/worlds/real-world/space/solar-orbit.json"), "utf8")
);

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

function withCanvasDocument(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    return fn();
  } finally {
    globalThis.document = previous;
  }
}

function collectDisposableEvents(scene) {
  const resources = new Set();
  const addMaterial = material => {
    if (!material || typeof material !== "object") return;
    if (typeof material.dispose === "function") resources.add(material);
    const texKeys = [
      "map", "alphaMap", "aoMap", "bumpMap", "displacementMap", "emissiveMap",
      "envMap", "lightMap", "metalnessMap", "normalMap", "roughnessMap", "clearcoatMap",
      "specularMap", "gradientMap", "matcap"
    ];
    for (const key of texKeys) {
      if (material[key] && typeof material[key].dispose === "function") resources.add(material[key]);
    }
    if (material.uniforms) {
      for (const uniform of Object.values(material.uniforms)) {
        const value = uniform && uniform.value;
        if (value && typeof value.dispose === "function") resources.add(value);
      }
    }
  };
  scene.traverse(node => {
    if (node.geometry && typeof node.geometry.dispose === "function") resources.add(node.geometry);
    if (Array.isArray(node.material)) for (const mat of node.material) addMaterial(mat);
    else if (node.material) addMaterial(node.material);
    if (node.isInstancedMesh && typeof node.dispose === "function") resources.add(node);
  });
  const disposed = new Set();
  for (const resource of resources) {
    resource.addEventListener("dispose", () => disposed.add(resource));
  }
  return { resources, disposed };
}

test("space-config: layout, asteroid/comet poses, plume scaling, and quaternion helpers are deterministic", () => {
  assert.equal(SPACE_CAMERA_MODES.length, 3);
  assert.equal(SPACE_ASTEROID_COUNT, 180);
  assert.equal(SPACE_LAYOUT.gasGiant.ringBands.length, 3);
  assert.ok(SPACE_LAYOUT.gasGiant.ringBands[0].outer < SPACE_LAYOUT.gasGiant.ringBands[1].inner);
  assert.ok(SPACE_LAYOUT.gasGiant.ringBands[1].outer < SPACE_LAYOUT.gasGiant.ringBands[2].inner);
  assert.ok(SPACE_LAYOUT.asteroidBelt.innerRadius > 150, "asteroid belt must stay at a safe sightline distance");

  const desc = {
    angle: 0.4,
    radius: 280,
    radialWobble: 12,
    height: 8,
    verticalWobble: 6,
    phase: 1.1,
    angularSpeed: 0.03,
    tiltX: 0.1,
    tiltY: 0.2,
    tiltZ: 0.3,
    spinX: 0.4,
    spinY: -0.25,
    spinZ: 0.15
  };
  const poseA = writeAsteroidPose({}, desc, 0, false);
  const poseB = writeAsteroidPose({}, desc, 2.5, false);
  assert.notDeepEqual(poseA, poseB);
  const frozenA = writeAsteroidPose({}, desc, 0, true);
  const frozenB = writeAsteroidPose({}, desc, 9, true);
  assert.deepEqual(frozenA, frozenB, "reducedMotion freezes asteroid orbit and tumble");
  const poseOut = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
  assert.equal(writeAsteroidPose(poseOut, desc, 0, false), poseOut, "pose writes reuse the provided object");

  const cometA = writeCometPose({}, 0, false);
  const cometB = writeCometPose({}, 40, false);
  const cometReducedA = writeCometPose({}, 0, true);
  const cometReducedB = writeCometPose({}, 40, true);
  const normalTravel = Math.hypot(cometB.x - cometA.x, cometB.y - cometA.y, cometB.z - cometA.z);
  const reducedTravel = Math.hypot(
    cometReducedB.x - cometReducedA.x,
    cometReducedB.y - cometReducedA.y,
    cometReducedB.z - cometReducedA.z
  );
  assert.ok(normalTravel > 1, "comet drifts over time");
  assert.ok(reducedTravel < normalTravel * 0.35, "reducedMotion slows comet drift");
  assert.deepEqual(writeCometPose({}, 40, false), cometB);

  const plumeOut = {};
  writeThrusterStateVisual(plumeOut, { throttle: 0.15, boosting: false }, 1, false);
  const lowScale = plumeOut.scale;
  const lowOpacity = plumeOut.opacity;
  const lowB = plumeOut.b;
  writeThrusterStateVisual(plumeOut, { throttle: 1, boosting: false }, 1, false);
  assert.ok(plumeOut.scale > lowScale && plumeOut.coreScale > lowScale * 0.4);
  assert.ok(plumeOut.opacity > lowOpacity);
  writeThrusterStateVisual(plumeOut, { throttle: 1, boosting: true }, 1, false);
  assert.ok(plumeOut.intensity > 1.2 && plumeOut.b > lowB + 0.5, "boost shifts plume hue to blue-white");
  writeThrusterStateVisual(plumeOut, { throttle: 1, boosting: false }, 1, true);
  const reducedScaleA = plumeOut.scale;
  writeThrusterStateVisual(plumeOut, { throttle: 1, boosting: false }, 2.7, true);
  assert.equal(plumeOut.scale, reducedScaleA, "reducedMotion removes plume flicker");

  const q = quatNormalize({ x: 0.22, y: 0.36, z: -0.14, w: 0.79 });
  const fwd = writeQuatForward({ x: 0, y: 0, z: 0 }, q);
  const up = writeQuatUp({ x: 0, y: 0, z: 0 }, q);
  const expectedFwd = quatForward(q);
  const expectedUp = quatUp(q);
  assert.ok(Math.abs(fwd.x - expectedFwd.x) < 1e-9 && Math.abs(fwd.y - expectedFwd.y) < 1e-9 && Math.abs(fwd.z - expectedFwd.z) < 1e-9);
  assert.ok(Math.abs(up.x - expectedUp.x) < 1e-9 && Math.abs(up.y - expectedUp.y) < 1e-9 && Math.abs(up.z - expectedUp.z) < 1e-9);
});

test("space adapter: builds ringed giant, layered planet/moon textures, lit station, instanced asteroids and flies cleanly", () => {
  const messages = [];
  const transitions = [];
  let adapter = null;
  try {
    adapter = withCanvasDocument(() => createSpaceSceneAdapter({
      THREE,
      data: solarData,
      actions: {
        showInteractionMessage(message) { messages.push(message); },
        transitionThroughPortal(portal) { transitions.push(portal); }
      }
    }));
    const { scene, camera } = adapter;
    assert.ok(scene.background?.isColor);
    assert.ok(camera.isPerspectiveCamera);

    const earthGroup = scene.getObjectByName("planet-earth");
    assert.ok(earthGroup, "planet-earth group exists");
    assert.ok(earthGroup.children.length >= 4, "earth has globe, dual cloud layers, and atmosphere shell");
    const atmosphereLayer = earthGroup.children.find(child => child.material?.isShaderMaterial);
    assert.ok(atmosphereLayer, "earth uses a custom Fresnel ShaderMaterial");
    assert.equal(atmosphereLayer.material.transmission, undefined);
    assert.equal(atmosphereLayer.material.side, THREE.BackSide);
    assert.match(atmosphereLayer.material.fragmentShader, /uRayleigh/);
    assert.match(atmosphereLayer.material.fragmentShader, /uSunset/);
    assert.match(atmosphereLayer.material.fragmentShader, /rim/);
    assert.equal(earthGroup.children[1].geometry, earthGroup.children[2].geometry, "cloud layers share geometry");
    assert.ok(scene.getObjectByName("planet-moon")?.isMesh);

    const gasGiantGroup = scene.getObjectByName("ringed-gas-giant");
    assert.ok(gasGiantGroup, "ringed gas giant exists");
    const ringGroup = scene.getObjectByName("gas-giant-ring-bands");
    assert.ok(ringGroup, "ring band group exists");
    assert.equal(ringGroup.children.length, 3, "three tilted multi-band ring meshes");
    assert.match(ringGroup.children[0].name, /ice/);
    assert.match(ringGroup.children[1].name, /amber/);
    assert.match(ringGroup.children[2].name, /dust/);
    for (const ring of ringGroup.children) {
      assert.ok(ring.geometry.attributes.uv, "ring UVs are remapped radially");
      assert.equal(ring.material.side, THREE.DoubleSide);
      assert.equal(ring.material.transmission, undefined);
    }
    assert.ok(Math.abs(gasGiantGroup.getObjectByName("gas-giant-core").position.x) < 1e-9);

    const asteroidBelt = scene.getObjectByName("asteroid-belt");
    assert.ok(asteroidBelt?.isInstancedMesh, "asteroid belt is an InstancedMesh");
    assert.equal(asteroidBelt.count, SPACE_ASTEROID_COUNT);
    assert.ok(asteroidBelt.instanceColor, "asteroids carry per-instance palette colors");
    const normalAsteroidBefore = Array.from(asteroidBelt.instanceMatrix.array.slice(0, 16));
    adapter.update(0.05, 50, {});
    const normalAsteroidAfter = Array.from(asteroidBelt.instanceMatrix.array.slice(0, 16));
    assert.notDeepEqual(normalAsteroidBefore, normalAsteroidAfter, "asteroids tumble when motion is allowed");

    const station = scene.getObjectByName("orbital-station-alpha");
    assert.ok(station, "orbital station exists");
    assert.ok(scene.getObjectByName("station-centrifuge"));
    assert.ok(scene.getObjectByName("station-docking-ring"));
    const windowMesh = scene.getObjectByName("station-window-lights");
    assert.ok(windowMesh?.isInstancedMesh && windowMesh.count >= 50, "lit station windows are instanced");
    const habWindowMesh = scene.getObjectByName("station-centrifuge").children.find(child => child.isInstancedMesh);
    assert.ok(habWindowMesh && habWindowMesh.count === 18, "centrifuge has rotating lit windows");

    const comet = scene.getObjectByName("drifting-probe-comet");
    assert.ok(comet, "drifting probe/comet exists");
    assert.equal(comet.children.filter(child => child.isSprite).length, 3, "comet has glow + two tail streaks");
    const ship = scene.getObjectByName("player-spaceship");
    assert.ok(ship, "player spaceship exists");

    let physicalCount = 0;
    let transmissionCount = 0;
    scene.traverse(node => {
      const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
      for (const mat of materials) {
        if (mat.isMeshPhysicalMaterial) physicalCount += 1;
        if (mat.transmission > 0) transmissionCount += 1;
      }
    });
    assert.equal(physicalCount, 0, "no expensive MeshPhysicalMaterial transmission path");
    assert.equal(transmissionCount, 0, "zero transmission > 0 materials");

    const diagnostics = adapter.getDiagnostics();
    assert.equal(diagnostics.environment, "space");
    assert.equal(diagnostics.worldId, solarData.worldId);
    assert.equal(diagnostics.cameraMode, "third-person");
    assert.equal(diagnostics.flightMode, "assisted");
    assert.equal(diagnostics.float32Safe, true);
    assert.ok(Math.abs(diagnostics.quatLength - 1) < 1e-6);
    assert.equal(diagnostics.counts.stars, solarData.starfield.count + 1400);
    assert.equal(diagnostics.counts.bodies, 2);
    assert.equal(diagnostics.counts.stations, 1);
    assert.equal(diagnostics.counts.portals, 2);
    assert.equal(diagnostics.counts.asteroids, SPACE_ASTEROID_COUNT);
    assert.equal(diagnostics.counts.gasGiants, 1);
    assert.equal(diagnostics.counts.ringBands, 3);
    assert.equal(diagnostics.counts.nebulaSprites, SPACE_LAYOUT.nebulaSprites.length);
    assert.equal(diagnostics.counts.probeComets, 1);
    assert.equal(diagnostics.layerDetails.cloudSwirls, 28);
    assert.equal(diagnostics.layerDetails.cityClusters, 46);
    assert.equal(diagnostics.layerDetails.lunarRays, 18);
    assert.equal(diagnostics.portals.length, 2);
    assert.match(adapter.getTelemetryText(), /^ORBIT · .* m\/s · ASSISTED · X /);

    // Flight controls: throttle moves forward in -Z, steering yaws orientation
    for (let i = 0; i < 30; i += 1) adapter.update(0.05, 100 + i * 50, { throttle: 1, steer: 0 });
    const afterThrottle = adapter.getDiagnostics();
    assert.ok(afterThrottle.position[2] < -0.5, `expected forward -Z travel, got ${afterThrottle.position[2]}`);
    assert.ok(Math.abs(afterThrottle.quatLength - 1) < 1e-6);
    for (let i = 0; i < 16; i += 1) adapter.update(0.05, 3000 + i * 50, { throttle: 0.4, steer: 1, lookX: 0.2 });
    const afterSteer = adapter.getDiagnostics();
    const quatDelta = Math.hypot(
      afterSteer.orientation.x - afterThrottle.orientation.x,
      afterSteer.orientation.y - afterThrottle.orientation.y,
      afterSteer.orientation.z - afterThrottle.orientation.z,
      afterSteer.orientation.w - afterThrottle.orientation.w
    );
    assert.ok(quatDelta > 0.02, `steering + yaw/look input changes orientation (delta ${quatDelta})`);

    // Camera mode and flight mode key actions preserve their contracts
    assert.equal(adapter.handleKeyAction("KeyV"), true);
    assert.equal(adapter.getDiagnostics().cameraMode, "first-person");
    assert.equal(messages.at(-1), "Camera: first-person");
    adapter.update(0.016, 4000, {});
    assert.equal(scene.getObjectByName("player-spaceship").visible, false);
    assert.equal(adapter.handleKeyAction("KeyV"), true);
    adapter.update(0.016, 4050, {});
    assert.equal(adapter.getDiagnostics().cameraMode, "overhead");
    assert.equal(scene.getObjectByName("player-spaceship").visible, true);
    assert.equal(adapter.handleKeyAction("KeyV"), true);
    assert.equal(adapter.getDiagnostics().cameraMode, "third-person");
    assert.equal(adapter.handleKeyAction("KeyI"), true);
    assert.equal(adapter.getDiagnostics().flightMode, "inertial");
    assert.equal(messages.at(-1), "Flight mode: inertial");
    assert.equal(adapter.handleKeyAction("KeyI"), true);
    assert.equal(adapter.getDiagnostics().flightMode, "assisted");
    assert.equal(adapter.handleKeyAction("KeyQ"), false);

    // Portal trigger and graceful prompt behavior
    assert.equal(adapter.getNearbyPrompt(), null);
    assert.equal(adapter.triggerPortal("solar-to-lunar"), true);
    assert.equal(transitions.length, 1);
    assert.equal(transitions[0].id, "solar-to-lunar");
    assert.equal(adapter.triggerPortal("missing-portal"), false);
  } finally {
    adapter?.dispose();
  }
});

test("space adapter: reducedMotion freezes ambient motion, portal prompt works, and dispose releases every resource", () => {
  const transitions = [];
  const spawnData = JSON.parse(JSON.stringify(solarData));
  spawnData.spawn.position = [110, 24, -170];
  let adapter = null;
  try {
    adapter = withCanvasDocument(() => createSpaceSceneAdapter({
      THREE,
      data: spawnData,
      reducedMotion: true,
      actions: {
        showInteractionMessage() {},
        transitionThroughPortal(portal) { transitions.push(portal); }
      }
    }));
    const { scene } = adapter;
    const starfield = scene.children.find(child => child.isPoints);
    assert.ok(starfield, "starfield Points exists");
    assert.equal(starfield.material.uniforms.uTwinkle.value, 0, "reducedMotion disables star twinkle");

    const asteroidBelt = scene.getObjectByName("asteroid-belt");
    const frozenBefore = Array.from(asteroidBelt.instanceMatrix.array.slice(0, 16));
    adapter.update(0.05, 50, {});
    adapter.update(0.05, 100, {});
    const frozenAfter = Array.from(asteroidBelt.instanceMatrix.array.slice(0, 16));
    assert.deepEqual(frozenBefore, frozenAfter, "reducedMotion keeps asteroid poses static");

    const prompt = adapter.getNearbyPrompt();
    assert.ok(prompt, "portal prompt appears within range of a beacon");
    assert.equal(prompt.id, "portal-solar-to-lunar");
    assert.equal(prompt.label, "LUNAR TRANSFER · TRANSIT");
    assert.equal(prompt.keyHint, "E");
    prompt.onTrigger();
    assert.equal(transitions.length, 1);
    assert.equal(transitions[0].id, "solar-to-lunar");

    const { resources, disposed } = collectDisposableEvents(scene);
    assert.ok(resources.size >= 30, `expected tracked resources, got ${resources.size}`);
    adapter.dispose();
    assert.equal(scene.children.length, 0, "scene children are cleared on dispose");
    assert.equal(scene.background, null);
    assert.equal(disposed.size, resources.size, `all resources should dispose (${disposed.size}/${resources.size})`);
    adapter = null;
  } finally {
    adapter?.dispose();
  }
});
