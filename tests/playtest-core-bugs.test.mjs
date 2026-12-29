import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";
import * as THREE from "../public/vendor/three/build/three.module.js";
import { createBrooklynPhysicsWorld } from "../public/worlds/packages/brooklyn-1984/src/scene/physics-world.js";
import { createBrooklynSceneAdapter } from "../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-adapter.js";
import { createOceanSceneAdapter } from "../public/worlds/packages/ocean-reef/src/ocean-scene-adapter.js";
import {
  buildPatrolObstacles,
  clockHourFromPhase,
  createPatrolStates,
  stepPatrolStates
} from "../public/worlds/packages/brooklyn-1984/src/data/patrol.js";
import { createInteractionController } from "../public/src/core/app/interaction-controller.js";
import { createModuleRegistry } from "../public/src/module-registry.js";
import { createSparringRingState } from "../public/src/sparring-ring.js";

const ROOT = process.cwd();

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function readText(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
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

function withCanvasDocument(fn) {
  const prevDoc = globalThis.document;
  globalThis.document = {
    baseURI: "",
    createElement: tag => (tag === "canvas" ? makeCanvasMock() : null)
  };
  try {
    return fn();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
}

const atlanticData = readJson("public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json");
const greenpointData = readJson("public/worlds/era/1980s/nyc/brooklyn/greenpoint.json");
const reefData = readJson("public/worlds/real-world/ocean/harbor-reef-dive.json");

test("car yaw, cannon-es quaternion, and isCarBlocked match exitCar right-turn convention", () => {
  const physics = createBrooklynPhysicsWorld({ CANNON, worldData: atlanticData });
  try {
    const heroStart = physics.getHeroCar();
    assert.ok(heroStart);
    const entered = physics.enterCar();
    assert.equal(entered.active, true);
    assert.equal(entered.position[1], 1.22, "driver eye should sit slightly raised above steering wheel rim");

    let step = null;
    for (let i = 0; i < 16; i += 1) {
      step = physics.stepDriving(0.05, { throttle: 1, steer: 1 });
    }
    assert.ok(step.yaw > 0.1, `steer right should increase yaw, got ${step.yaw}`);
    assert.ok(step.x > heroStart.position[0], `steer right should move car +X, got ${step.x} vs ${heroStart.position[0]}`);
    assert.ok(step.z < heroStart.position[2], "car should move forward in -Z");

    const heroBody = physics.world.bodies.find(b => b.type === CANNON.Body.KINEMATIC);
    assert.ok(heroBody, "kinematic hero car body should exist while driving");
    const fwd = heroBody.quaternion.vmult(new CANNON.Vec3(0, 0, -1));
    assert.ok(Math.abs(fwd.x - Math.sin(step.yaw)) < 1e-5, `quaternion fwd.x ${fwd.x} should match sin(yaw) ${Math.sin(step.yaw)}`);
    assert.ok(Math.abs(fwd.z - (-Math.cos(step.yaw))) < 1e-5, `quaternion fwd.z ${fwd.z} should match -cos(yaw) ${-Math.cos(step.yaw)}`);

    // Verify isCarBlocked uses wx = x + lx*cos - lz*sin, wz = z + lx*sin + lz*cos
    // With yaw = +PI/4 (nose pointing +X/-Z, RIGHT/CW):
    //   front-right (+1, -2.05) -> (+2.16, -0.74)
    //   back-left   (-1, +2.05) -> (-2.16, +0.74)
    // Placing car at (0, -2.05) -> front-right reaches (+2.16, -2.79), center clear.
    // On the open road near east curb/sidewalk (marina-diner wall x >= 6.5, z in [0..1.175]):
    // At (x=4.35, z=1.1, yaw=+PI/4), front-right (6.51, 0.36) hits marina-diner,
    // while with opposite yaw (-PI/4) front-left (-0.74, -2.16) stays in road and
    // back-right (+2.16, +0.74) -> (6.51, 1.84) passes into open doorway gap -> clear!
    assert.equal(physics.isCarBlocked(0, 0, Math.PI / 4), false, "open road center should not be blocked");
    assert.equal(physics.isCarBlocked(4.35, 1.1, Math.PI / 4), true, "nose rotated RIGHT (+PI/4) should hit marina-diner wall");
    assert.equal(physics.isCarBlocked(4.35, 1.1, -Math.PI / 4), false, "opposite yaw (-PI/4) should miss marina-diner wall");

    // Verify interaction-controller.js uses the exact same right-turn transform
    const probeX = [];
    const probeZ = [];
    const dom = {
      shell: { classList: { contains: () => true } },
      newspaperPanel: { hidden: true },
      storefrontPanel: { hidden: true },
      arcadePanel: { hidden: true }
    };
    const state = {
      camera: { position: [0, 1.22, 0], yaw: Math.PI / 2, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(),
      dragging: false,
      sparringRing: createSparringRingState(),
      world: {
        mode: "exterior",
        heroCar: { position: [0, 0, 0], yaw: Math.PI / 2, collider: {} },
        driving: { active: true, carState: { version: 1, x: 0, z: 0, yaw: Math.PI / 2, speed: 4, steer: 0 }, speed: 4, steerAngle: 0 }
      }
    };
    const controller = createInteractionController({
      dom,
      state,
      moduleRegistry: createModuleRegistry(),
      getModuleContext: () => ({}),
      actions: {
        isBlocked(x, z) {
          probeX.push(x);
          probeZ.push(z);
          return false;
        },
        isMenuOpen: () => false,
        isCompanionOpen: () => false,
        showInteractionMessage() {},
        setInteractionPrompt() {},
        recordJournalEntry() {}
      }
    });
    controller.updateDriving(0.05, { forward: 1, strafe: 0 });
    assert.ok(probeX.length >= 4);
    // Front-left corner (-1, -2.05) at yaw=+PI/2 rotates to (+2.05, -1) relative to car x,z
    const carPos = state.world.driving.carState;
    const expectedFrontX = carPos.x + 2.05;
    assert.ok(probeX.some(x => Math.abs(x - expectedFrontX) < 0.05), `expected probe near +${expectedFrontX.toFixed(2)}, got ${probeX.map(v => v.toFixed(2)).join(", ")}`);
    assert.ok(probeZ.some(z => Math.abs(z - (-1.0)) < 0.05));
  } finally {
    physics.dispose();
  }
});

test("brooklyn Three.js adapter: mouse look right increases yaw, car turns right, and cockpit hides opaque core glass", () => {
  withCanvasDocument(() => {
    const adapter = createBrooklynSceneAdapter({
      THREE,
      CANNON,
      Sky: null,
      renderer: null,
      data: atlanticData
    });
    try {
      const startYaw = adapter.getDiagnostics().yaw;
      adapter.update(0.016, 16, { lookX: 100, lookY: 0 });
      const lookedYaw = adapter.getDiagnostics().yaw;
      assert.ok(lookedYaw > startYaw, `moving mouse right (lookX > 0) must increase yaw (${lookedYaw} vs ${startYaw})`);

      // Move near hero car and enter it via prompt trigger
      const car = adapter.physics.getHeroCar();
      adapter.physics.setPlayerPose([car.position[0] + 1.5, 1.65, car.position[2]], 0);
      const enterPrompt = adapter.getNearbyPrompt();
      assert.equal(enterPrompt?.id, "enter-car");
      enterPrompt.onTrigger();

      // Update a driving frame turning right
      let diag = null;
      for (let i = 0; i < 12; i += 1) {
        adapter.update(0.05, 100 + i * 50, { throttle: 1, steer: 1 });
        diag = adapter.getDiagnostics();
      }
      assert.ok(diag.yaw > 0.05, `driving right should increase yaw, got ${diag.yaw}`);
      assert.ok(diag.physics.carPosition[0] > car.position[0], "car should steer +X (right)");

      // Exterior spawn is third-person now; V cycles overhead then cockpit.
      assert.equal(diag.cameraMode, "third-person");
      adapter.handleKeyAction("KeyV");
      adapter.handleKeyAction("KeyV");
      adapter.update(0.016, 800, {});
      diag = adapter.getDiagnostics();
      assert.equal(diag.cameraMode, "first-person");

      // Find hero sedan group by locating the steeringWheel child group with rotation.x === 0.25
      let heroGroup = null;
      let glassCoreMesh = null;
      let windshieldMesh = null;
      adapter.scene.traverse(obj => {
        if (obj.name === "hero-sedan-glass-core") {
          glassCoreMesh = obj;
          heroGroup = obj.parent;
        }
        if (obj.name === "hero-sedan-windshield") {
          windshieldMesh = obj;
        }
      });
      assert.ok(heroGroup, "hero sedan group should exist");
      assert.ok(glassCoreMesh, "greenhouse glass core should exist");
      assert.ok(windshieldMesh, "windshield pane should exist");
      assert.ok(Math.abs(heroGroup.rotation.y - (-diag.yaw)) < 1e-4, `heroRig rotation.y (${heroGroup.rotation.y}) must equal -yaw (${-diag.yaw})`);
      assert.equal(glassCoreMesh.visible, false, "opaque glass core must be hidden in first-person cockpit");
      assert.ok(windshieldMesh.material.opacity <= 0.25, `windshield opacity in cockpit must be clear, got ${windshieldMesh.material.opacity}`);

      // Exit car and verify exterior dark tinted glass is restored
      const exitPrompt = adapter.getNearbyPrompt();
      assert.equal(exitPrompt?.id, "exit-car");
      exitPrompt.onTrigger();
      adapter.update(0.016, 1000, {});
      assert.equal(glassCoreMesh.visible, true, "exterior glass core must be restored after exiting car");
      assert.ok(windshieldMesh.material.opacity >= 0.8, `exterior windshield must stay dark/tinted, got ${windshieldMesh.material.opacity}`);

      // Confirm person limbs taper top-wider (hip > ankle, shoulder > wrist).
      // Arms are two segments (upper arm + forearm around the elbow joint).
      let legGeo = null;
      let armGeo = null;
      let foreArmGeo = null;
      adapter.scene.traverse(obj => {
        if (obj.isMesh && obj.geometry?.type === "CylinderGeometry") {
          const p = obj.geometry.parameters;
          if (Math.abs(p.height - 0.78) < 0.01) legGeo = p;
          if (Math.abs(p.height - 0.3) < 0.01) armGeo = p;
          if (Math.abs(p.height - 0.28) < 0.01) foreArmGeo = p;
        }
      });
      assert.ok(legGeo && legGeo.radiusTop > legGeo.radiusBottom, `leg cylinder must taper narrower toward ankle: ${JSON.stringify(legGeo)}`);
      assert.ok(armGeo && armGeo.radiusTop > armGeo.radiusBottom, `upper arm must taper toward the elbow: ${JSON.stringify(armGeo)}`);
      assert.ok(foreArmGeo && foreArmGeo.radiusTop > foreArmGeo.radiusBottom, `forearm must taper narrower toward wrist: ${JSON.stringify(foreArmGeo)}`);
    } finally {
      adapter.dispose();
    }
  });
});

test("ocean Three.js adapter: steering right turns submarine nose, heading, and travel +X together", () => {
  withCanvasDocument(() => {
    const adapter = createOceanSceneAdapter({
      THREE,
      data: reefData
    });
    try {
      const start = adapter.getDiagnostics();
      for (let i = 0; i < 20; i += 1) {
        adapter.update(0.05, i * 50, { throttle: 1, steer: 1 });
      }
      const after = adapter.getDiagnostics();
      assert.ok(after.yaw > 0.1, `steer right should increase submarine yaw, got ${after.yaw}`);
      assert.ok(after.position[0] > start.position[0] + 0.1, `steer right should move submarine +X (${after.position[0]} vs ${start.position[0]})`);

      const subGroup = adapter.scene.getObjectByName("player-submarine");
      assert.ok(subGroup, "player-submarine group should exist");
      assert.ok(
        Math.abs(subGroup.rotation.y - (-after.yaw)) < 1e-5,
        `subRig rotation.y (${subGroup.rotation.y}) must match -subState.yaw (${-after.yaw})`
      );
      const noseWorld = new THREE.Vector3(0, 0, -1).applyEuler(subGroup.rotation);
      assert.ok(noseWorld.x > 0, `submarine -Z nose should rotate toward +X when turning right, got ${noseWorld.x}`);
    } finally {
      adapter.dispose();
    }
  });
});

test("patrol.js never teleports NPCs across reversed startZ/endZ routes over a full 24h cycle", () => {
  for (const worldData of [atlanticData, greenpointData]) {
    const obs = buildPatrolObstacles(worldData);
    const states = createPatrolStates(worldData.people.filter(p => p.patrol), worldData);
    let phase = worldData.dayNight.startPhase;
    const prev = states.map(s => ({ x: s.currentX, z: s.currentZ }));
    for (let step = 0; step < 3600; step += 1) {
      const dt = 0.05;
      phase = (phase + dt / worldData.dayNight.durationSeconds) % 1;
      stepPatrolStates(states, obs, null, dt, clockHourFromPhase(phase));
      for (let i = 0; i < states.length; i += 1) {
        const s = states[i];
        assert.ok(Number.isFinite(s.currentX) && Number.isFinite(s.currentZ) && Number.isFinite(s.yaw), `${s.id} produced NaN`);
        const jump = Math.hypot(s.currentX - prev[i].x, s.currentZ - prev[i].z);
        // Horizon/loop walkers legitimately recycle at the far boundary, but only
        // while fully faded out - a visible teleport would still fail.
        const invisibleRecycle = (s.mode === "horizon" || s.mode === "loop") && (s.fade ?? 1) <= 0.02;
        assert.ok(
          invisibleRecycle || jump < 0.25,
          `${s.id} teleported ${jump.toFixed(2)}m on step ${step} (from ${prev[i].z.toFixed(2)} to ${s.currentZ.toFixed(2)}, fade ${s.fade?.toFixed(2)})`
        );
        prev[i] = { x: s.currentX, z: s.currentZ };
      }
    }
  }
});

test("app.js Three.js branch ticks arcade, hub disables OPEN footer, CSS frames are visible and static, and title is English", () => {
  const appSrc = readText("public/src/app.js");
  const threeBranch = appSrc.match(/if\s*\(state\.activeEngine\s*===\s*"three"\s*&&\s*state\.threeEngine\)\s*\{([\s\S]*?)return;\s*\}/);
  assert.ok(threeBranch, "Three.js render branch must exist");
  assert.match(threeBranch[1], /arcade\.updateArcade\(delta\);/, "Three.js branch must step arcade cabinet");

  const hubMain = readText("public/src/hub-ui/main.js");
  assert.match(
    hubMain,
    /className:\s*"slab-3d is-disabled"[\s\S]*?"aria-disabled":\s*"true"[\s\S]*?"disabled":\s*""/,
    "disabled Hub cards must render as non-interactive buttons"
  );
  assert.doesNotMatch(
    hubMain,
    /slab-footer|slab-link/,
    "Hub slabs must be full-card clickable with no shallow ENTER/OPEN footer buttons"
  );
  assert.doesNotMatch(
    hubMain,
    /slab-badge/,
    "Hub slabs must not render COMING SOON/ACTIVE badge chips"
  );

  const styles = readText("public/styles.css");
  let balance = 0;
  for (const ch of styles) {
    if (ch === "{") balance += 1;
    if (ch === "}") balance -= 1;
    assert.ok(balance >= 0, "styles.css brace balance went negative");
  }
  assert.equal(balance, 0, "styles.css braces must be balanced");
  assert.match(styles, /#arcade-canvas\s*\{[^}]*max-height:\s*44vh/);
  assert.match(styles, /\.menu-panel\s*\{[^}]*border:\s*2px solid #b65341/);
  assert.match(styles, /\.menu-button\s*\{[^}]*border:\s*2px solid #b65341/);
  assert.match(styles, /\.resume-look-button\s*\{[^}]*border:\s*2px solid #b65341/);
  assert.match(styles, /\.interaction-prompt\s*\{[^}]*border:\s*2px solid #b89150/);

  const html = readText("public/brooklyn.html");
  assert.match(html, /<title>Mul-Yon — Brooklyn, 1984<\/title>/);
  assert.doesNotMatch(html, /<title>.*[\u0590-\u05FF]/);
});
