import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_SPACESHIP_PHYSICS,
  FLIGHT_REGIMES,
  LANDING_PHASES,
  SPACESHIP_CONTROLLER_VERSION,
  SPACESHIP_MODES,
  createSpaceshipState,
  describeSpaceshipState,
  evaluateLandingEnvelope,
  getRegimeSpeedCap,
  getSpaceshipCameraHints,
  getThrusterPlumes,
  normalizeSpaceshipState,
  quatForward,
  quatFromAxisAngle,
  quatIdentity,
  quatMultiply,
  quatNormalize,
  quatRotate,
  quatTiltAngle,
  quatUp,
  restoreSpaceshipState,
  snapshotSpaceshipState,
  stepSpaceship
} from "../public/src/vehicles/spaceship-controller.js";

const frozen = value => JSON.stringify(value);
const speedOf = state => Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z);
const approx = (a, b, epsilon = 1e-9) => Math.abs(a - b) <= epsilon;
const pad = { id: "pad-a", kind: "pad", position: { x: 0, y: 0, z: 0 }, radius: 6 };

test("quaternion helpers stay unit-length and rotate the canonical axes", () => {
  const identity = quatIdentity();
  assert.deepEqual(quatRotate(identity, { x: 1, y: 2, z: 3 }), { x: 1, y: 2, z: 3 });
  assert.ok(approx(quatTiltAngle(identity), 0));
  const quarterTurn = quatFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI / 2);
  const forward = quatForward(quarterTurn);
  assert.ok(approx(forward.x, -1, 1e-12) && approx(forward.y, 0, 1e-12) && approx(forward.z, 0, 1e-12));
  const conjugate = { x: -quarterTurn.x, y: -quarterTurn.y, z: -quarterTurn.z, w: quarterTurn.w };
  const product = quatMultiply(quarterTurn, conjugate);
  assert.ok(approx(product.w, 1) && approx(product.x, 0) && approx(product.y, 0) && approx(product.z, 0));
  assert.deepEqual(quatNormalize({ x: 0, y: 0, z: 0, w: 0 }), identity);
  assert.deepEqual(quatNormalize(null), identity);
  const rolled = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, Math.PI / 4);
  assert.ok(approx(quatTiltAngle(rolled), Math.PI / 4, 1e-12));
  assert.ok(approx(quatUp(rolled).y, Math.cos(Math.PI / 4), 1e-12));
  const normalized = quatNormalize({ x: 3, y: 0, z: 4, w: 0 });
  assert.ok(approx(Math.hypot(normalized.x, normalized.y, normalized.z, normalized.w), 1));
  assert.deepEqual(quatFromAxisAngle({ x: 0, y: 0, z: 0 }, 1), identity);
});

test("spaceship states are versioned and hostile input is normalized", () => {
  const state = createSpaceshipState({ position: [1, 2, 3], velocity: { x: 4 }, regime: "orbit" });
  assert.equal(state.version, SPACESHIP_CONTROLLER_VERSION);
  assert.equal(state.regime, "orbit");
  assert.deepEqual(state.position, { x: 1, y: 2, z: 3 });
  assert.deepEqual(state.velocity, { x: 4, y: 0, z: 0 });
  assert.deepEqual(state.orientation, quatIdentity());
  assert.equal(state.landing.phase, "cruise");
  const normalized = normalizeSpaceshipState({
    version: 1,
    position: { x: NaN, y: 1, z: Infinity },
    velocity: [1, Infinity, 2],
    orientation: { x: 0, y: 0, z: 0, w: 0 },
    mode: "warp",
    regime: "hyperspace",
    boostEnergy: 9,
    heat: -2,
    landing: { phase: "crash" }
  });
  assert.deepEqual(normalized.position, { x: 0, y: 1, z: 0 });
  assert.deepEqual(normalized.velocity, { x: 1, y: 0, z: 2 });
  assert.deepEqual(normalized.orientation, quatIdentity());
  assert.equal(normalized.mode, "assisted");
  assert.equal(normalized.regime, "atmosphere");
  assert.equal(normalized.boostEnergy, 1);
  assert.equal(normalized.heat, 0);
  assert.equal(normalized.landing.phase, "cruise");
  assert.deepEqual(normalizeSpaceshipState(null), createSpaceshipState());
  assert.deepEqual([...SPACESHIP_MODES], ["assisted", "inertial"]);
  assert.deepEqual([...FLIGHT_REGIMES], ["surface", "atmosphere", "orbit", "cruise"]);
  assert.deepEqual([...LANDING_PHASES], ["cruise", "approach", "flare", "landed", "docked"]);
});

test("no gimbal lock at ±90° pitch: yaw still steers and the basis stays finite", () => {
  let state = createSpaceshipState({ mode: "inertial", regime: "cruise" });
  let guard = 0;
  while (quatForward(state.orientation).y < 0.99 && guard < 100) {
    state = stepSpaceship(state, { pitch: 1 }, { regime: "cruise" }, 0.1);
    guard += 1;
  }
  assert.ok(quatForward(state.orientation).y > 0.99, "nose reaches straight up");
  const beforeYaw = quatForward(state.orientation);
  for (let i = 0; i < 5; i += 1) state = stepSpaceship(state, { yaw: 1 }, { regime: "cruise" }, 0.1);
  const afterYaw = quatForward(state.orientation);
  assert.ok(Math.hypot(afterYaw.x, afterYaw.z) > Math.hypot(beforeYaw.x, beforeYaw.z) + 1e-3, "yaw changes heading at the pole");
  const q = state.orientation;
  assert.ok(approx(Math.hypot(q.x, q.y, q.z, q.w), 1));
  for (const value of [afterYaw.x, afterYaw.y, afterYaw.z, quatUp(state.orientation).x]) assert.ok(Number.isFinite(value));

  let inverted = createSpaceshipState({ mode: "inertial", regime: "cruise" });
  guard = 0;
  while (quatForward(inverted.orientation).y > -0.99 && guard < 160) {
    inverted = stepSpaceship(inverted, { pitch: -1 }, { regime: "cruise" }, 0.1);
    guard += 1;
  }
  inverted = stepSpaceship(inverted, { roll: 1, yaw: 1 }, { regime: "cruise" }, 0.1);
  const iq = inverted.orientation;
  assert.ok(approx(Math.hypot(iq.x, iq.y, iq.z, iq.w), 1));
  assert.ok(Number.isFinite(quatForward(iq).y));
});

test("assisted flight damps while inertial flight conserves momentum", () => {
  const assisted = createSpaceshipState({ mode: "assisted", regime: "cruise", velocity: { x: 5, y: 0, z: 0 } });
  let damped = assisted;
  for (let i = 0; i < 20; i += 1) damped = stepSpaceship(damped, {}, { regime: "cruise" }, 0.05);
  assert.ok(speedOf(damped) < 2, `assisted velocity decays (${speedOf(damped)})`);

  const inertial = createSpaceshipState({ mode: "inertial", regime: "cruise", velocity: { x: 5, y: 0, z: 0 } });
  let coasting = inertial;
  for (let i = 0; i < 20; i += 1) coasting = stepSpaceship(coasting, {}, { regime: "cruise" }, 0.05);
  assert.deepEqual(coasting.velocity, { x: 5, y: 0, z: 0 }, "no drag in inertial mode");

  let falling = inertial;
  for (let i = 0; i < 10; i += 1) falling = stepSpaceship(falling, {}, { regime: "cruise", gravity: { x: 0, y: -9.8, z: 0 } }, 0.1);
  assert.ok(falling.velocity.y < -9);
  assert.equal(falling.boostEnergy, 1, "no boost requested, energy stays capped");
});

test("assisted auto-level recovers from a roll but inertial keeps attitude", () => {
  const rolled = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, Math.PI / 4);
  let assisted = createSpaceshipState({ mode: "assisted", orientation: rolled });
  const initialTilt = quatTiltAngle(assisted.orientation);
  for (let i = 0; i < 20; i += 1) assisted = stepSpaceship(assisted, {}, {}, 0.1);
  assert.ok(quatTiltAngle(assisted.orientation) < initialTilt * 0.5);

  let inertial = createSpaceshipState({ mode: "inertial", orientation: rolled });
  for (let i = 0; i < 20; i += 1) inertial = stepSpaceship(inertial, {}, {}, 0.1);
  assert.ok(approx(quatTiltAngle(inertial.orientation), initialTilt, 1e-6));
});

test("boost drains, recharges, and never goes negative", () => {
  let state = createSpaceshipState({ mode: "assisted", regime: "orbit" });
  for (let i = 0; i < 10; i += 1) state = stepSpaceship(state, { throttle: 1, boost: 1 }, { regime: "orbit" }, 0.1);
  assert.equal(state.boosting, true);
  assert.ok(approx(state.boostEnergy, 0.65, 1e-9));
  for (let i = 0; i < 10; i += 1) state = stepSpaceship(state, {}, { regime: "orbit" }, 0.1);
  assert.equal(state.boosting, false);
  assert.ok(approx(state.boostEnergy, 0.77, 1e-9));
  let empty = createSpaceshipState({ boostEnergy: 0 });
  for (let i = 0; i < 10; i += 1) empty = stepSpaceship(empty, { boost: 1 }, {}, 0.1);
  assert.equal(empty.boosting, false);
  assert.equal(empty.boostEnergy, 0, "holding boost on empty tanks cannot recharge");
  let full = createSpaceshipState({ boostEnergy: 0.99 });
  full = stepSpaceship(full, {}, {}, 0.1);
  assert.equal(full.boostEnergy, 1);
});

test("regime speed caps bound each flight envelope", () => {
  assert.equal(getRegimeSpeedCap("surface"), 30);
  assert.equal(getRegimeSpeedCap("cruise"), 200);
  assert.equal(getRegimeSpeedCap("hyperspace"), DEFAULT_SPACESHIP_PHYSICS.regimeSpeedCaps.cruise);

  let surface = createSpaceshipState({ mode: "assisted", regime: "surface" });
  for (let i = 0; i < 300; i += 1) surface = stepSpaceship(surface, { throttle: 1 }, { regime: "surface" }, 0.1);
  assert.ok(speedOf(surface) <= 30 + 1e-9);
  assert.ok(speedOf(surface) > 25);

  let orbit = createSpaceshipState({ mode: "inertial", regime: "orbit" });
  for (let i = 0; i < 300; i += 1) orbit = stepSpaceship(orbit, { throttle: 1 }, { regime: "orbit" }, 0.1);
  assert.ok(speedOf(orbit) <= 120 + 1e-9);
  assert.ok(speedOf(orbit) > 30);
});

test("landing envelope accepts a soft centered touchdown and rejects bad ones", () => {
  const good = evaluateLandingEnvelope(
    createSpaceshipState({ position: { x: 0, y: 0.4, z: 0 }, velocity: { x: 0.2, y: -1, z: 0 } }),
    pad
  );
  assert.equal(good.ok, true, good.reasons.join(","));
  assert.ok(good.altitude <= 0.6);
  assert.ok(good.tilt < 0.01);

  const fast = evaluateLandingEnvelope(createSpaceshipState({ position: { x: 0, y: 0.4, z: 0 }, velocity: { y: -30 } }), pad);
  assert.equal(fast.ok, false);
  assert.ok(fast.reasons.includes("too-fast"));

  const tilted = evaluateLandingEnvelope(
    createSpaceshipState({ position: { x: 0, y: 0.4, z: 0 }, orientation: quatFromAxisAngle({ x: 1, y: 0, z: 0 }, 1) }),
    pad
  );
  assert.ok(tilted.reasons.includes("too-much-tilt"));

  const drifting = evaluateLandingEnvelope(createSpaceshipState({ position: { x: 0, y: 0.4, z: 0 }, velocity: { x: 10 } }), pad);
  assert.ok(drifting.reasons.includes("too-much-drift"));

  const offPad = evaluateLandingEnvelope(createSpaceshipState({ position: { x: 20, y: 0.4, z: 0 } }), pad);
  assert.ok(offPad.reasons.includes("off-pad"));

  assert.equal(evaluateLandingEnvelope(createSpaceshipState(), null).reasons[0], "no-pad");
});

test("landing assist walks cruise → approach → flare → landed/docked", () => {
  let state = createSpaceshipState({ position: { x: 0, y: 20, z: 50 } });
  state = stepSpaceship(state, {}, { pad }, 0.1);
  assert.equal(state.landing.phase, "approach");
  state = { ...state, position: { x: 0, y: 8, z: 10 } };
  state = stepSpaceship(state, {}, { pad }, 0.1);
  assert.equal(state.landing.phase, "flare");
  state = { ...state, position: { x: 0, y: 0.5, z: 0 }, velocity: { x: 0, y: -1, z: 0 } };
  state = stepSpaceship(state, { landingRequest: true }, { pad }, 0.1);
  assert.equal(state.landing.phase, "landed");
  assert.equal(state.landing.reason, null);
  state = stepSpaceship(state, {}, { pad }, 0.1);
  assert.equal(state.position.y, 0.05);
  assert.deepEqual(state.velocity, { x: 0, y: 0, z: 0 });

  const dock = { ...pad, id: "dock-a", kind: "dock" };
  let docking = createSpaceshipState({ position: { x: 0, y: 0.5, z: 0 }, velocity: { y: -1 }, landing: { phase: "flare" } });
  docking = stepSpaceship(docking, { landingRequest: true }, { pad: dock }, 0.1);
  assert.equal(docking.landing.phase, "docked");
  assert.equal(docking.landing.padId, "dock-a");

  let rejected = createSpaceshipState({ position: { x: 0, y: 0.5, z: 0 }, velocity: { y: -40 }, landing: { phase: "flare" } });
  rejected = stepSpaceship(rejected, { landingRequest: true }, { pad }, 0.1);
  assert.equal(rejected.landing.phase, "flare");
  assert.ok(rejected.landing.reason.includes("too-fast"));
  assert.ok(rejected.position.y >= 0.6 - 1e-9, "rejected touchdown never sinks through the pad");
});

test("atmosphere entry heats the hull and vacuum cools it", () => {
  let hot = createSpaceshipState({ mode: "inertial", regime: "surface", velocity: { x: 30, y: 0, z: 0 } });
  for (let i = 0; i < 10; i += 1) hot = stepSpaceship(hot, {}, { regime: "surface", atmosphereDensity: 1 }, 0.1);
  assert.ok(hot.heat > 0.5, `heat ${hot.heat}`);
  const peak = hot.heat;
  for (let i = 0; i < 20; i += 1) hot = stepSpaceship(hot, {}, { regime: "orbit", atmosphereDensity: 0 }, 0.1);
  assert.ok(hot.heat < peak);
  assert.ok(hot.heat >= 0);
});

test("thruster plumes and camera hints describe the active flight state", () => {
  const flying = { ...createSpaceshipState(), throttle: 1, boosting: true };
  const plumes = getThrusterPlumes(flying);
  assert.equal(plumes.length, 3);
  assert.ok(plumes[0].intensity > 0);
  assert.equal(plumes[0].boosting, true);
  const flaring = createSpaceshipState({ landing: { phase: "flare" } });
  assert.equal(getThrusterPlumes(flaring).find(plume => plume.id === "landing-thrusters").intensity, 0.9);
  const hints = getSpaceshipCameraHints(flying);
  assert.equal(hints.recommended, "third-person");
  for (const mode of ["first-person", "third-person", "overhead"]) {
    assert.ok(hints[mode].anchor);
    assert.ok(Number.isFinite(hints[mode].anchor.x));
  }
  assert.ok(hints.overhead.distance > hints["third-person"].distance);
});

test("mode switching, dt clamping, snapshots, and determinism", () => {
  const state = createSpaceshipState({ mode: "assisted", regime: "atmosphere" });
  const switched = stepSpaceship(state, { mode: "inertial" }, {}, 0.1);
  assert.equal(switched.mode, "inertial");
  const input = { pitch: 0.4, yaw: -0.5, roll: 0.7, throttle: 1, boost: 1, brake: 0.3 };
  const before = frozen([state, input]);
  const a = stepSpaceship(state, input, { atmosphereDensity: 0.4, gravity: { y: -9.8 } }, 0.1);
  const b = stepSpaceship(state, input, { atmosphereDensity: 0.4, gravity: { y: -9.8 } }, 0.1);
  assert.deepEqual(a, b);
  assert.equal(frozen([state, input]), before);
  assert.deepEqual(stepSpaceship(state, input, {}, 5), stepSpaceship(state, input, {}, 0.1));
  assert.deepEqual(stepSpaceship(state, input, {}, 0), normalizeSpaceshipState(state));

  const snapshot = snapshotSpaceshipState(a);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot);
  assert.deepEqual(restoreSpaceshipState(snapshot), normalizeSpaceshipState(a));
  assert.deepEqual(restoreSpaceshipState(null), createSpaceshipState());
  assert.ok(describeSpaceshipState(a).includes("spaceship"));
});
