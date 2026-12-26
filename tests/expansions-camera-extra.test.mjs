import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CAMERA_EXTRA_VERSION,
  MOTION_FEEL_KINDS,
  createDroneCameraState,
  createMotionFeelState,
  createPhotoOrbitState,
  createTransitionPath,
  describeExtraCamera,
  dollyZoom,
  evaluateTransitionPath,
  getDroneCameraPose,
  getPhotoOrbitPose,
  normalizeDroneCameraState,
  normalizeMotionFeelState,
  normalizePhotoOrbitState,
  restoreDroneCamera,
  restoreMotionFeel,
  restorePhotoOrbit,
  snapshotDroneCamera,
  snapshotMotionFeel,
  snapshotPhotoOrbit,
  stepDroneCamera,
  stepMotionFeel,
  stepPhotoOrbitCamera
} from "../public/src/core/camera/camera-modes-extra.js";

const frozen = value => JSON.stringify(value);
const allFinite = values => values.every(Number.isFinite);

test("drone camera flies freely but respects its soft leash and terrain floor", () => {
  const bounds = { min: [-10, 0, -10], max: [10, 20, 10] };
  const context = { bounds, terrainHeightAt: () => 2, ceilingY: 30 };
  let drone = createDroneCameraState({ position: [0, 8, 0] });
  assert.equal(drone.version, CAMERA_EXTRA_VERSION);
  for (let step = 0; step < 200; step += 1) drone = stepDroneCamera(drone, { move: { forward: 1 } }, context, 0.1);
  assert.ok(drone.position[2] >= bounds.min[2] - 1 - 1e-9, `leash escaped: ${drone.position[2]}`);
  assert.ok(drone.position[2] <= bounds.min[2] + 1, "drone settles near the boundary");
  for (let step = 0; step < 200; step += 1) drone = stepDroneCamera(drone, { move: { up: -1 } }, context, 0.1);
  assert.ok(drone.position[1] >= 2 + 1.2 - 1e-9, "terrain floor keeps the drone above the ground");
  let high = createDroneCameraState({ position: [0, 18, 0] });
  for (let step = 0; step < 200; step += 1) high = stepDroneCamera(high, { move: { up: 1 } }, context, 0.1);
  assert.ok(high.position[1] <= 30 + 1e-9, "ceiling clamps altitude");
  const looked = stepDroneCamera(drone, { look: { x: 0, y: 1e6 } }, context, 0.1);
  assert.equal(looked.pitch, 1.5);
  const pose = getDroneCameraPose(looked);
  assert.ok(allFinite([...pose.position, ...pose.target, pose.fov]));
  assert.ok(describeExtraCamera("drone").includes("drone"));
});

test("drone camera is deterministic, immutable, NaN-proof, and serializable", () => {
  const state = createDroneCameraState({ position: [1, 5, 2], yaw: 0.4, pitch: -0.1 });
  const input = { move: { forward: 1, strafe: -0.5, up: 0.2 }, look: { x: 10, y: -4 }, boost: true };
  const context = { bounds: { min: [-100, -50, -100], max: [100, 50, 100] }, terrainHeightAt: (x, z) => Math.sin(x) + Math.cos(z) };
  const before = frozen([state, input]);
  const a = stepDroneCamera(state, input, context, 0.05);
  const b = stepDroneCamera(state, input, context, 0.05);
  assert.deepEqual(a, b);
  assert.equal(frozen([state, input]), before);
  assert.deepEqual(stepDroneCamera(state, input, context, 0), normalizeDroneCameraState(state));
  const extreme = stepDroneCamera(state, { move: { forward: 1e9 }, look: { x: NaN, y: Infinity } }, context, 1e9);
  assert.ok(allFinite(extreme.position));
  assert.ok(Number.isFinite(extreme.yaw) && Number.isFinite(extreme.pitch));
  assert.deepEqual(restoreDroneCamera(snapshotDroneCamera(a)), normalizeDroneCameraState(a));
  assert.deepEqual(restoreDroneCamera(null), createDroneCameraState());
  assert.equal(normalizeDroneCameraState({ nonsense: true }).version, CAMERA_EXTRA_VERSION);
});

test("photo orbit clamps focal length and performs a dolly zoom", () => {
  let photo = createPhotoOrbitState({ target: [0, 2, 0], distance: 6, fov: 50 });
  const closer = stepPhotoOrbitCamera(photo, { zoom: -10 }, 0.05);
  assert.ok(closer.distance < photo.distance);
  assert.ok(closer.fov > photo.fov, "moving closer widens the lens to keep subject size");
  for (let step = 0; step < 100; step += 1) photo = stepPhotoOrbitCamera(photo, { zoom: 100 }, 0.05);
  assert.equal(photo.distance, 20);
  assert.equal(photo.fov, 20);
  for (let step = 0; step < 100; step += 1) photo = stepPhotoOrbitCamera(photo, { zoom: -100 }, 0.05);
  assert.equal(photo.distance, 2);
  assert.equal(photo.fov, 90);
  const looked = stepPhotoOrbitCamera(photo, { look: { x: 0, y: 1e6 } }, 0.05);
  assert.equal(looked.pitch, 1.3);
  const pose = getPhotoOrbitPose(createPhotoOrbitState());
  assert.ok(Math.abs(pose.framingOffset[0] + 1 / 3) < 1e-9);
  assert.ok(allFinite([...pose.position, ...pose.target, pose.fov]));
  const custom = getPhotoOrbitPose(createPhotoOrbitState(), { ruleOfThirds: [0.25, 0.75] });
  assert.ok(Math.abs(custom.framingOffset[0] + 0.5) < 1e-9);
  assert.ok(Math.abs(custom.framingOffset[1] - 0.5) < 1e-9);
  assert.deepEqual(restorePhotoOrbit(snapshotPhotoOrbit(photo)), normalizePhotoOrbitState(photo));
  assert.deepEqual(restorePhotoOrbit(null), createPhotoOrbitState());
  assert.ok(describeExtraCamera("photo").includes("Photo"));
});

test("dolly zoom keeps the subject scale stable at the midpoint", () => {
  const start = createPhotoOrbitState({ distance: 5, fov: 40 });
  const zoomed = dollyZoom(start, 20);
  const expectedFov = 2 * Math.atan(Math.tan((40 * Math.PI) / 360) * (5 / zoomed.distance)) * (180 / Math.PI);
  assert.ok(Math.abs(zoomed.fov - expectedFov) < 1e-9);
  assert.ok(allFinite([zoomed.distance, zoomed.fov, zoomed.yaw, zoomed.pitch]));
});

test("motion feel is bounded and completely zeroed by reducedMotion", () => {
  const cases = [
    { kind: "walk", motion: { kind: "walk", speed: 5 } },
    { kind: "submarine", motion: { kind: "submarine", speed: 3, verticalSpeed: 2 } },
    { kind: "spaceship", motion: { kind: "spaceship", speed: 30, throttle: 1, heat: 1 } }
  ];
  for (const { kind, motion } of cases) {
    let state = createMotionFeelState();
    for (let step = 0; step < 20; step += 1) state = stepMotionFeel(state, motion, 0.1);
    assert.ok(state.intensity > 0, `${kind} should register intensity`);
    assert.ok([...state.offsets.position, ...state.offsets.rotation].some(value => Math.abs(value) > 1e-9), `${kind} should move`);
    for (const value of state.offsets.position) assert.ok(Math.abs(value) <= 0.12 + 1e-12);
    for (const value of state.offsets.rotation) assert.ok(Math.abs(value) <= 0.08 + 1e-12);
    const reduced = stepMotionFeel(state, { ...motion, reducedMotion: true }, 0.1);
    assert.equal(reduced.intensity, 0);
    assert.deepEqual(reduced.offsets, { position: [0, 0, 0], rotation: [0, 0, 0] });
    assert.deepEqual(restoreMotionFeel(snapshotMotionFeel(state)), normalizeMotionFeelState(state));
  }
  assert.deepEqual([...MOTION_FEEL_KINDS], ["walk", "submarine", "spaceship"]);
  assert.equal(stepMotionFeel(createMotionFeelState(), { kind: "unknown", speed: 2 }, 0.1).version, CAMERA_EXTRA_VERSION);
  assert.deepEqual(restoreMotionFeel(null), createMotionFeelState());
  assert.ok(describeExtraCamera("feel").includes("Motion"));
});

test("transition paths are continuous, endpoint-exact, and velocity-bounded", () => {
  const from = { position: [0, 2, 10], target: [0, 2, 0], fov: 40 };
  const to = { position: [200, 12, -90], target: [10, 4, -2], fov: 80 };
  const path = createTransitionPath(from, to, { durationSeconds: 0.5, maxVelocity: 50 });
  assert.ok(path.durationSeconds >= 6 - 1e-9, `velocity bound stretches duration (${path.durationSeconds})`);
  const start = evaluateTransitionPath(path, 0);
  assert.deepEqual(start.position, from.position);
  assert.deepEqual(start.target, from.target);
  assert.equal(start.fov, from.fov);
  const end = evaluateTransitionPath(path, path.durationSeconds);
  assert.deepEqual(end.position, to.position);
  assert.deepEqual(end.target, to.target);
  assert.equal(end.fov, to.fov);
  assert.deepEqual(evaluateTransitionPath(path, path.durationSeconds * 3), end);
  assert.deepEqual(evaluateTransitionPath(path, -5), start);

  const samples = 400;
  let previous = evaluateTransitionPath(path, 0);
  let maxSpeed = 0;
  const sampleDt = path.durationSeconds / samples;
  for (let sample = 1; sample <= samples; sample += 1) {
    const current = evaluateTransitionPath(path, sample * sampleDt);
    assert.ok(allFinite([...current.position, ...current.target, current.fov, ...current.velocity]));
    for (let axis = 0; axis < 3; axis += 1) {
      const min = Math.min(from.position[axis], to.position[axis]);
      const max = Math.max(from.position[axis], to.position[axis]);
      assert.ok(current.position[axis] >= min - 1e-9 && current.position[axis] <= max + 1e-9, "no overshoot");
    }
    maxSpeed = Math.max(maxSpeed, Math.hypot(
      current.position[0] - previous.position[0],
      current.position[1] - previous.position[1],
      current.position[2] - previous.position[2]
    ) / sampleDt);
    previous = current;
  }
  assert.ok(maxSpeed <= 50 + 1e-6, `sampled speed ${maxSpeed}`);
  const firstStep = evaluateTransitionPath(path, 0.01);
  assert.ok(Math.hypot(...firstStep.position.map((value, axis) => value - from.position[axis])) < 1, "no teleport snap");

  const shortPath = createTransitionPath({ position: [0, 0, 0] }, { position: [1, 0, 0] }, { durationSeconds: 1.4 });
  assert.equal(shortPath.durationSeconds, 1.4);
  const hostile = evaluateTransitionPath(null, NaN);
  assert.ok(allFinite([...hostile.position, ...hostile.target, hostile.fov]));
  assert.ok(describeExtraCamera("transition").includes("Hermite"));
});
