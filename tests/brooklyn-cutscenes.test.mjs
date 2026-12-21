import assert from "node:assert/strict";
import test from "node:test";

import * as THREE from "../public/vendor/three/build/three.module.js";
import {
  CUTSCENE_DURATIONS,
  RETURN_LATCH_SECONDS,
  armBoardingReturnLatch,
  createBoardingCutsceneState,
  createCutsceneFrameScratch,
  isBoardingLatched,
  skipBoardingCutscene,
  startBoardingCutscene,
  stepBoardingCutscene
} from "../public/src/three/brooklyn-cutscenes.js";
import {
  LAUNCHPAD_BOARDING,
  PIER_BOARDING,
  SPACESHIP_WORLD_ID,
  SUBMARINE_WORLD_ID,
  buildWorldEntries
} from "../public/src/three/brooklyn-entries.js";
import { createBrooklynInteractions } from "../public/src/three/brooklyn-interactions.js";
import { clampBrooklynCameraPosition } from "../public/src/three/brooklyn-runtime.js";
import { PARALLEL_STREET_OFFSET_X } from "../public/src/three/brooklyn-parallel-block.js";
import { disposeSceneResources } from "../public/src/three/disposal.js";

test("spaceship liftoff cutscene runs ~3.3s, reuses frame scratch, and fires transition once", () => {
  assert.ok(CUTSCENE_DURATIONS.spaceship >= 3.0 && CUTSCENE_DURATIONS.spaceship <= 3.5);
  assert.ok(CUTSCENE_DURATIONS.submarine >= 3.0 && CUTSCENE_DURATIONS.submarine <= 3.5);

  const state = createBoardingCutsceneState();
  const out = createCutsceneFrameScratch();
  const portal = { id: "board-spaceship", targetWorldId: SPACESHIP_WORLD_ID, position: [8.4, 0, 24.5], realmGate: true };

  const start = startBoardingCutscene(state, {
    kind: "spaceship",
    targetPortal: portal,
    vehicleOrigin: [8.4, 0, 24.5],
    reducedMotion: false
  });
  assert.equal(start.ok, true);
  assert.equal(start.immediate, false);

  // Ignition phase (~0.5s via clamped frames): grounded lift, glowing flame, expanding smoke.
  let ignite = null;
  for (let i = 0; i < 10; i += 1) {
    ignite = stepBoardingCutscene(state, 0.05, out);
  }
  assert.equal(ignite, out, "reuses caller frame object (zero alloc)");
  assert.equal(ignite.active, true);
  assert.equal(ignite.liftY, 0);
  assert.ok(ignite.flameScale > 1.5);
  assert.ok(ignite.smokeExpand > 0.1);
  assert.equal(ignite.fade, 0);
  assert.equal(ignite.fireTransition, false);

  // Accelerating climb past 2.5s.
  let fired = 0;
  let lastLift = 0;
  for (let i = 0; i < 60; i += 1) {
    const f = stepBoardingCutscene(state, 0.05, out);
    if (f.liftY > 0) {
      assert.ok(f.liftY >= lastLift, "liftoff accelerates monotonically upward");
      lastLift = f.liftY;
    }
    if (f.fireTransition) {
      fired += 1;
      assert.equal(f.targetPortal, portal);
    }
  }
  assert.equal(fired, 1, "transition callback fires exactly once");
  assert.ok(lastLift > 30, "shuttle lifts high into the sky");
  assert.equal(isBoardingLatched(state), true, "return latch armed after completion");
  assert.equal(state.active, false);

  // Extra step does not double-fire.
  const after = stepBoardingCutscene(state, 0.1, out);
  assert.equal(after.fireTransition, false);
});

test("submarine dive cutscene pitches bow down, submerges smoothly, and supports skip + return latch", () => {
  const state = createBoardingCutsceneState();
  const out = createCutsceneFrameScratch();
  const portal = { id: "board-submarine", targetWorldId: SUBMARINE_WORLD_ID, position: [1.6, 0, -47.9], realmGate: true };

  startBoardingCutscene(state, { kind: "submarine", targetPortal: portal, vehicleOrigin: [1.6, -0.15, -49.6] });
  let mid = null;
  for (let i = 0; i < 32; i += 1) {
    mid = stepBoardingCutscene(state, 0.05, out);
  }
  assert.equal(mid.active, true);
  assert.ok(mid.diveY < -1.0, "submarine submerges beneath the surface");
  assert.ok(mid.pitchRad < -0.1, "submarine bow pitches downward");
  assert.ok(mid.foamExpand > 0.5);
  assert.ok(mid.propSpeed > 6);

  // Skip finishes immediately and fires once.
  assert.equal(skipBoardingCutscene(state), true);
  const skipped = stepBoardingCutscene(state, 0.016, out);
  assert.equal(skipped.active, false);
  assert.equal(skipped.ended, true);
  assert.equal(skipped.fireTransition, true);
  assert.equal(skipped.targetPortal, portal);
  assert.equal(isBoardingLatched(state), true);

  // Latch decays cleanly after RETURN_LATCH_SECONDS.
  stepBoardingCutscene(state, 0.1, out);
  state.returnLatchSeconds = 0.05;
  stepBoardingCutscene(state, 0.1, out);
  assert.equal(isBoardingLatched(state), false);
});

test("reducedMotion bypasses cutscene and interactions handle skip + latch suppression", () => {
  const state = createBoardingCutsceneState();
  const out = createCutsceneFrameScratch();
  const portal = { id: "board-spaceship", targetWorldId: SPACESHIP_WORLD_ID, position: [8.4, 0, 24.5], realmGate: true };

  const res = startBoardingCutscene(state, { kind: "spaceship", targetPortal: portal, reducedMotion: true });
  assert.equal(res.ok, true);
  assert.equal(res.immediate, true);
  assert.equal(state.active, false);
  const frame = stepBoardingCutscene(state, 0.016, out);
  assert.equal(frame.fireTransition, true);
  assert.equal(frame.targetPortal, portal);

  // Return latch suppresses prompt when spawned right next to the anchor.
  armBoardingReturnLatch(state, RETURN_LATCH_SECONDS);
  const skippedCalls = [];
  const physics = {
    getInspectState: () => ({ active: false }),
    getDrivingState: () => ({ active: false }),
    getMode: () => "exterior",
    getPlayerPosition: () => [8.4, 1.65, 24.5],
    getHeroCar: () => null,
    getInspectableProps: () => []
  };
  const interactions = createBrooklynInteractions({
    physics,
    data: {},
    boardings: [PIER_BOARDING, LAUNCHPAD_BOARDING],
    cutsceneState: state,
    onStartBoardingCutscene: (_b, p) => startBoardingCutscene(state, { kind: _b.kind, targetPortal: p }),
    onSkipBoardingCutscene: () => { skippedCalls.push(true); return skipBoardingCutscene(state); },
    runtime: { yaw: 0, pitch: 0 },
    getClockPhase: () => 0.2
  });
  assert.equal(interactions.getNearbyPrompt(), null, "latched anchor suppresses boarding prompt");

  // Expire latch, trigger boarding, verify Space/Enter/Click/Escape skip.
  state.returnLatchSeconds = 0;
  const prompt = interactions.getNearbyPrompt();
  assert.equal(prompt?.id, "board-spaceship");
  prompt.onTrigger();
  assert.equal(state.active, true);
  assert.equal(interactions.getNearbyPrompt(), null, "active cutscene suppresses prompt");
  assert.equal(interactions.handleKeyAction("Space"), true);
  assert.equal(skippedCalls.length, 1);
  state.skipRequested = false;
  assert.equal(interactions.handleEscape(), true);
  assert.equal(skippedCalls.length, 2);
});

test("clampBrooklynCameraPosition permits parallel alley and sibling street traversal", () => {
  const bounds = { minX: -12.8, maxX: 12.8, minZ: -44, maxZ: 26 };
  const alleyCam = clampBrooklynCameraPosition(
    { x: 15.2, y: 1.7, z: -1.0 },
    { mode: "exterior", bounds, cameraMode: "third-person", parallelOffsetX: PARALLEL_STREET_OFFSET_X }
  );
  assert.equal(alleyCam.x, 15.2, "camera moves cleanly through the mid-block alley");

  const greenpointCam = clampBrooklynCameraPosition(
    { x: 26.4, y: 1.7, z: 6.0 },
    { mode: "exterior", bounds, cameraMode: "third-person", parallelOffsetX: PARALLEL_STREET_OFFSET_X }
  );
  assert.equal(greenpointCam.x, 26.4, "camera stays on parallel Greenpoint Ave instead of snapping back");

  const clampedEast = clampBrooklynCameraPosition(
    { x: 45, y: 1.7, z: 6.0 },
    { mode: "exterior", bounds, cameraMode: "third-person", parallelOffsetX: PARALLEL_STREET_OFFSET_X }
  );
  assert.ok(Math.abs(clampedEast.x - (PARALLEL_STREET_OFFSET_X + bounds.maxX - 0.45)) < 1e-6);
});

test("entries cutscene meshes animate flame/smoke/foam and dispose back to zero", () => {
  const parent = new THREE.Group();
  const disposables = [];
  const entries = buildWorldEntries({
    THREE,
    parent,
    street: { width: 11, length: 76, centerZ: -9 },
    unitBoxGeo: new THREE.BoxGeometry(1, 1, 1),
    disposables,
    reducedMotion: false
  });

  const flame = parent.getObjectByName("shuttle-thruster-flame");
  const puff0 = parent.getObjectByName("shuttle-exhaust-puff-0");
  const foam0 = parent.getObjectByName("submarine-foam-ring-0");
  assert.ok(flame && puff0 && foam0, "cutscene effect meshes exist");
  assert.equal(flame.visible, false);
  assert.equal(foam0.visible, false);

  entries.applyCutscene({ kind: "spaceship", t: 0.5, liftY: 5.5, rumble: 0.2, flameScale: 2.5, smokeExpand: 0.65 });
  assert.equal(flame.visible, true);
  assert.equal(puff0.visible, true);
  assert.equal(entries.launchpad.shuttleStack.position.y, 5.5);

  entries.applyCutscene({ kind: "submarine", t: 0.5, diveY: -1.8, pitchRad: -0.2, foamExpand: 0.7, propSpeed: 8 }, 0.016);
  assert.equal(foam0.visible, true);
  assert.equal(entries.submarine.group.rotation.order, "YXZ");
  assert.equal(entries.submarine.group.rotation.x, -0.2);

  entries.resetCutscene();
  assert.equal(flame.visible, false);
  assert.equal(foam0.visible, false);

  const geometries = new Set();
  const disposedGeometries = new Set();
  parent.traverse(obj => { if (obj.geometry) geometries.add(obj.geometry); });
  for (const g of geometries) {
    const orig = g.dispose.bind(g);
    g.dispose = () => { disposedGeometries.add(g); orig(); };
  }
  disposeSceneResources(parent, disposables);
  assert.equal(disposedGeometries.size, geometries.size, "all geometries disposed -> 0");
});
