import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_SUBMARINE_PHYSICS,
  SUBMARINE_CONTROLLER_VERSION,
  createSonarState,
  createSubmarineState,
  describeSubmarineState,
  getFloodlightDescriptor,
  getSubmarineCameraHints,
  getSubmarinePressure,
  normalizeSubmarineState,
  restoreSubmarineState,
  snapshotSubmarineState,
  startSonarPing,
  stepSonar,
  stepSubmarine
} from "../public/src/vehicles/submarine-controller.js";

const frozen = value => JSON.stringify(value);
const terminalForwardSpeed = physics =>
  (-physics.linearDrag + Math.sqrt(physics.linearDrag ** 2 + 4 * physics.quadraticDrag * physics.thrust)) /
  (2 * physics.quadraticDrag);

test("submarine states are versioned, normalized, and hostile-input safe", () => {
  const state = createSubmarineState({ x: 3, y: -12, z: -4, yaw: 0.5 });
  assert.equal(state.version, SUBMARINE_CONTROLLER_VERSION);
  assert.equal(state.hullIntegrity, 1);
  assert.deepEqual(state.sonar, createSonarState());
  const normalized = normalizeSubmarineState({
    version: 1,
    x: NaN,
    y: Infinity,
    pitch: 99,
    roll: -99,
    forwardSpeed: 1e9,
    verticalSpeed: -1e9,
    pressure: 4,
    hullIntegrity: -2,
    sonar: { active: true, pingRadius: 1e9, echoes: [{ id: "a", distance: 3 }, { bad: true }] }
  });
  assert.equal(normalized.x, 0);
  assert.equal(normalized.y, -6);
  assert.equal(normalized.pitch, 1.2);
  assert.equal(normalized.roll, -1.2);
  assert.equal(normalized.forwardSpeed, DEFAULT_SUBMARINE_PHYSICS.maxForwardSpeed);
  assert.equal(normalized.verticalSpeed, -DEFAULT_SUBMARINE_PHYSICS.maxVerticalSpeed);
  assert.equal(normalized.pressure, 1);
  assert.equal(normalized.hullIntegrity, 0);
  assert.equal(normalized.sonar.echoes.length, 1);
  assert.deepEqual(normalizeSubmarineState(null), createSubmarineState());
});

test("neutral ballast holds depth and vertical motion damps to a hover", () => {
  const hovering = stepSubmarine(createSubmarineState({ y: -20 }), { dive: 0 }, {}, 0.1);
  assert.equal(hovering.verticalSpeed, 0);
  assert.equal(hovering.y, -20);
  const damped = stepSubmarine({ ...createSubmarineState({ y: -20 }), verticalSpeed: 1.5 }, { dive: 0 }, {}, 0.1);
  assert.ok(damped.verticalSpeed < 1.5 && damped.verticalSpeed > 0);
  let hover = damped;
  for (let i = 0; i < 200; i += 1) hover = stepSubmarine(hover, { dive: 0 }, {}, 0.1);
  assert.ok(Math.abs(hover.verticalSpeed) < 1e-6);
  assert.ok(Math.abs(hover.ballast) < 1e-6);
});

test("ballast rises and dives with bounded vertical speed", () => {
  let ascending = createSubmarineState({ y: -30 });
  for (let i = 0; i < 100; i += 1) ascending = stepSubmarine(ascending, { dive: 1 }, {}, 0.1);
  assert.ok(ascending.y > -30);
  assert.ok(ascending.verticalSpeed <= DEFAULT_SUBMARINE_PHYSICS.maxVerticalSpeed);
  assert.ok(ascending.pitch > 0, "ascending trims the nose up");

  let descending = createSubmarineState({ y: -30 });
  for (let i = 0; i < 100; i += 1) descending = stepSubmarine(descending, { dive: -1 }, {}, 0.1);
  assert.ok(descending.y < -30);
  assert.ok(descending.pitch < 0);
});

test("forward drag converges to the analytic terminal velocity", () => {
  let state = createSubmarineState();
  const terminal = terminalForwardSpeed(DEFAULT_SUBMARINE_PHYSICS);
  for (let i = 0; i < 600; i += 1) state = stepSubmarine(state, { throttle: 1 }, {}, 0.1);
  assert.ok(Math.abs(state.forwardSpeed - terminal) < 1e-6, `${state.forwardSpeed} vs ${terminal}`);
  const before = state.forwardSpeed;
  state = stepSubmarine(state, { throttle: 1 }, {}, 0.1);
  assert.ok(Math.abs(state.forwardSpeed - before) < 1e-9, "speed no longer grows at terminal velocity");
});

test("surface and seafloor bounds clamp the hull", () => {
  let state = createSubmarineState({ y: -40 });
  for (let i = 0; i < 400; i += 1) state = stepSubmarine(state, { dive: 1 }, { maxY: 0 }, 0.1);
  assert.equal(state.y, 0);
  assert.equal(state.verticalSpeed, 0);
  for (let i = 0; i < 400; i += 1) state = stepSubmarine(state, { dive: -1 }, { minY: -55, maxY: 0 }, 0.1);
  assert.equal(state.y, -55);
  assert.equal(state.verticalSpeed, 0);
  assert.ok(state.warnings.includes("near-seafloor"));
});

test("ambient current drifts the hull without touching throttle", () => {
  let state = createSubmarineState({ y: -10 });
  for (let i = 0; i < 10; i += 1) state = stepSubmarine(state, {}, { current: { x: 1.5, y: 0.2, z: -0.5 } }, 0.1);
  assert.ok(Math.abs(state.x - 1.5) < 1e-9);
  assert.ok(Math.abs(state.y - -9.8) < 1e-9);
  assert.ok(Math.abs(state.z - -0.5) < 1e-9);
  assert.equal(state.forwardSpeed, 0);
});

test("steering banks the hull and yaws only within limits", () => {
  let state = createSubmarineState({ y: -10 });
  for (let i = 0; i < 30; i += 1) state = stepSubmarine(state, { throttle: 1, steer: 1 }, {}, 0.1);
  assert.ok(state.yaw > 0);
  assert.ok(state.roll < 0, "starboard turn banks to port (negative roll)");
  for (let i = 0; i < 60; i += 1) state = stepSubmarine(state, { steer: -1 }, {}, 0.1);
  assert.ok(state.roll > 0);
});

test("crush depth is a soft monotonic gauge, never instant death", () => {
  assert.equal(getSubmarinePressure(0), 0);
  assert.equal(getSubmarinePressure(DEFAULT_SUBMARINE_PHYSICS.safeDepth), 0);
  assert.ok(Math.abs(getSubmarinePressure(80) - 0.5) < 1e-9);
  assert.equal(getSubmarinePressure(DEFAULT_SUBMARINE_PHYSICS.crushDepth), 1);
  assert.equal(getSubmarinePressure(10000), 1);
  let previous = -1;
  for (let depth = 0; depth <= 200; depth += 5) {
    const pressure = getSubmarinePressure(depth);
    assert.ok(pressure >= previous, "pressure never decreases with depth");
    previous = pressure;
  }

  let deep = createSubmarineState({ y: -200 });
  for (let i = 0; i < 20; i += 1) deep = stepSubmarine(deep, {}, { maxY: 0, safeZone: false }, 0.1);
  assert.ok(deep.pressure === 1);
  assert.ok(deep.hullIntegrity > 0.9 && deep.hullIntegrity < 1, "hull degrades slowly, not instantly");
  assert.ok(deep.warnings.includes("hull-stress"));

  let safe = createSubmarineState({ y: -200 });
  for (let i = 0; i < 20; i += 1) safe = stepSubmarine(safe, {}, { maxY: 0, safeZone: true }, 0.1);
  assert.equal(safe.hullIntegrity, 1, "Safe Zone never damages the hull");
});

test("sonar pings expand, sort echoes, and cool down", () => {
  const contacts = [
    { id: "far-wreck", kind: "wreck", position: { x: 0, y: 0, z: -30 } },
    { id: "near-rock", kind: "landmark", position: { x: 10, y: 0, z: 0 } },
    { id: "mid-wreck", kind: "wreck", position: { x: 20, y: 0, z: 0 } },
    { id: "out-of-range", kind: "wreck", position: { x: 0, y: 0, z: -50 } }
  ];
  let sonar = startSonarPing(createSonarState());
  assert.equal(sonar.active, true);
  sonar = stepSonar(sonar, 0.1, contacts, { origin: { x: 0, y: 0, z: 0 } });
  assert.equal(sonar.echoes.length, 0);
  let guard = 0;
  while (sonar.active && guard < 100) {
    sonar = stepSonar(sonar, 0.1, contacts, { origin: { x: 0, y: 0, z: 0 } });
    guard += 1;
  }
  assert.equal(sonar.active, false);
  assert.deepEqual(sonar.echoes.map(echo => echo.id), ["near-rock", "mid-wreck", "far-wreck"]);
  assert.equal(sonar.echoes[0].distance, 10);
  assert.ok(Math.abs(sonar.echoes[0].bearing - Math.PI / 2) < 1e-9);
  assert.equal(sonar.cooldownRemaining, DEFAULT_SUBMARINE_PHYSICS.sonarCooldown);
  assert.equal(startSonarPing(sonar).active, false, "cooldown rejects a new ping");
  for (let i = 0; i < 40; i += 1) sonar = stepSonar(sonar, 0.1, contacts, {});
  assert.equal(sonar.cooldownRemaining, 0);
  assert.equal(startSonarPing(sonar).active, true);
});

test("floodlight and camera hints describe every view mode", () => {
  const state = { ...createSubmarineState({ y: -12 }), yaw: Math.PI / 2, pitch: 0.2 };
  const light = getFloodlightDescriptor(state);
  assert.ok(light.range > 0 && light.coneAngle > 0);
  assert.ok(light.direction.x > 0.9);
  const hints = getSubmarineCameraHints(state);
  assert.equal(hints.recommended, "first-person");
  for (const mode of ["first-person", "third-person", "overhead"]) {
    assert.ok(hints[mode].anchor);
    assert.ok(Number.isFinite(hints[mode].yaw));
    assert.ok(Number.isFinite(hints[mode].pitch));
  }
  assert.ok(hints.overhead.distance > hints["third-person"].distance);
});

test("snapshots round-trip and step determinism holds", () => {
  let state = createSubmarineState({ x: 2, y: -18, z: 3, yaw: 0.3 });
  state = stepSubmarine(state, { throttle: 0.8, steer: -0.4, dive: 0.5 }, { current: { x: 0.2, z: 0.1 }, maxY: 0 }, 0.05);
  state = { ...state, sonar: stepSonar(startSonarPing(state.sonar), 0.4, [{ id: "wreck", position: { x: 5, y: -18, z: 3 } }], { origin: { x: 2, y: -18, z: 3 } }) };
  const snapshot = snapshotSubmarineState(state);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot);
  assert.deepEqual(restoreSubmarineState(snapshot), normalizeSubmarineState(state));
  assert.deepEqual(restoreSubmarineState(null), createSubmarineState());

  const before = frozen(state);
  const a = stepSubmarine(state, { throttle: 1, steer: 1, dive: -1 }, { maxY: 0 }, 0.1);
  const b = stepSubmarine(state, { throttle: 1, steer: 1, dive: -1 }, { maxY: 0 }, 0.1);
  assert.deepEqual(a, b);
  assert.equal(frozen(state), before);
  assert.ok(describeSubmarineState(state).includes("pressure"));
});

test("large dt is clamped to the fixed simulation ceiling", () => {
  const state = createSubmarineState({ y: -10 });
  assert.deepEqual(
    stepSubmarine(state, { throttle: 1 }, {}, 5),
    stepSubmarine(state, { throttle: 1 }, {}, DEFAULT_SUBMARINE_PHYSICS.maxStepSeconds)
  );
  assert.deepEqual(stepSubmarine(state, { throttle: 1 }, {}, 0), normalizeSubmarineState(state));
  assert.deepEqual(stepSubmarine(state, { throttle: 1 }, {}, NaN), normalizeSubmarineState(state));
});
