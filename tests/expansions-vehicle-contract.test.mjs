import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CONTROL_CHANNELS,
  VEHICLE_CONTRACT_VERSION,
  VEHICLE_KINDS,
  VEHICLE_TRANSITIONS,
  applyVehiclePlan,
  canTransitionVehicle,
  createVehicleRigState,
  describeVehicleState,
  getCameraModeHint,
  getVehicleProfile,
  isControlLocked,
  normalizeControlInput,
  normalizeVehicleRigState,
  planVehicleTransition
} from "../public/src/vehicles/vehicle-contract.js";

const walkState = () => createVehicleRigState({ activeKind: "walk" });
const carState = () => createVehicleRigState({ activeKind: "car", vehicleId: "hero-sedan" });
const subState = () => createVehicleRigState({ activeKind: "submarine", vehicleId: "dive-skiff" });
const shipState = () => createVehicleRigState({ activeKind: "spaceship", vehicleId: "kite" });
const frozen = value => JSON.stringify(value);

test("vehicle kinds, transitions, and profiles are declared", () => {
  assert.deepEqual([...VEHICLE_KINDS], ["walk", "car", "submarine", "spaceship"]);
  for (const kind of VEHICLE_KINDS) {
    const profile = getVehicleProfile(kind);
    assert.equal(profile.kind, kind);
    assert.ok(profile.cameraModes.includes(profile.defaultCameraMode));
    assert.equal(typeof profile.label, "string");
  }
  assert.equal(getVehicleProfile("hoverboard").kind, "walk");
  assert.equal(canTransitionVehicle("walk", "car"), true);
  assert.equal(canTransitionVehicle("car", "walk"), true);
  assert.equal(canTransitionVehicle("car", "submarine"), false);
  assert.equal(canTransitionVehicle("walk", "walk"), false);
  assert.equal(canTransitionVehicle("car", "hoverboard"), false);
  assert.deepEqual([...VEHICLE_TRANSITIONS.walk], ["car", "submarine", "spaceship"]);
});

test("rig states are versioned and normalized", () => {
  const state = createVehicleRigState({ activeKind: "submarine", cameraMode: "overhead" });
  assert.equal(state.version, VEHICLE_CONTRACT_VERSION);
  assert.equal(state.activeKind, "submarine");
  assert.equal(state.cameraMode, "overhead");
  assert.equal(state.locked, false);
  assert.equal(createVehicleRigState({ activeKind: "rocket", cameraMode: "warp" }).activeKind, "walk");
  assert.deepEqual(normalizeVehicleRigState(null), createVehicleRigState());
  assert.equal(normalizeVehicleRigState({ version: 99, activeKind: "car" }).activeKind, "walk");
  assert.equal(isControlLocked(createVehicleRigState({ paused: true })), true);
  assert.equal(isControlLocked(createVehicleRigState({ menuOpen: true })), true);
  assert.equal(isControlLocked(walkState()), false);
});

test("mounting succeeds only near a vehicle and from the walk state", () => {
  const plan = planVehicleTransition(walkState(), { type: "mount", targetKind: "car" }, {
    position: { x: 0, y: 0, z: 0 },
    vehiclePosition: { x: 2, y: 0, z: 0 },
    vehicleId: "hero-sedan"
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.action, "mount");
  assert.equal(plan.nextState.activeKind, "car");
  assert.equal(plan.nextState.vehicleId, "hero-sedan");
  assert.equal(plan.cameraMode, "third-person");
  assert.deepEqual(applyVehiclePlan(walkState(), plan), plan.nextState);

  const far = planVehicleTransition(walkState(), { type: "mount", targetKind: "car" }, {
    position: { x: 0, y: 0, z: 0 },
    vehiclePosition: { x: 99, y: 0, z: 0 }
  });
  assert.equal(far.ok, false);
  assert.equal(far.reason, "not-near-vehicle");
  assert.deepEqual(far.nextState, walkState());

  assert.equal(planVehicleTransition(carState(), { type: "mount", targetKind: "submarine" }, {}).reason, "invalid-transition");
  assert.equal(planVehicleTransition(walkState(), { type: "mount", targetKind: "hoverboard" }, {}).reason, "unknown-vehicle");
  assert.equal(planVehicleTransition(walkState(), { type: "warp", targetKind: "car" }, {}).reason, "invalid-request");
  assert.equal(planVehicleTransition(walkState(), { type: "mount", targetKind: "submarine", vehiclePosition: [0, 0, 1] }, {}).ok, true);
});

test("paused or menu-open rigs lock controls and reject every transition", () => {
  for (const context of [{ paused: true }, { menuOpen: true }]) {
    const plan = planVehicleTransition(carState(), { type: "dismount" }, {
      position: { x: 0, y: 0, z: 0 },
      ...context
    });
    assert.equal(plan.ok, false);
    assert.equal(plan.reason, "controls-locked");
    assert.equal(plan.nextState.locked, true);
    assert.deepEqual(applyVehiclePlan(carState(), plan), carState());
  }
});

test("car dismount rejects a blocked exit and snaps to the ground otherwise", () => {
  const wall = { id: "wall", min: [-1, -1, 0.4], max: [1, 2, 1.6] };
  const blockedPlan = planVehicleTransition(carState(), { type: "dismount" }, {
    position: { x: 0, y: 0, z: 0 },
    groundY: 0,
    obstacles: [wall]
  });
  assert.equal(blockedPlan.ok, false);
  assert.equal(blockedPlan.reason, "blocked-exit");
  assert.ok(blockedPlan.exitPosition);

  const plan = planVehicleTransition(carState(), { type: "dismount" }, {
    position: { x: 0, y: 0.2, z: 0 },
    groundY: 0
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.action, "dismount");
  assert.deepEqual(plan.exitPosition, { x: 0, y: 0, z: 0.9 });
  assert.equal(plan.nextState.activeKind, "walk");
  assert.equal(plan.cameraMode, "third-person");

  const slope = planVehicleTransition(carState(), { type: "dismount" }, {
    position: { x: 0, y: 0, z: 0 },
    groundY: 0,
    slope: 2
  });
  assert.equal(slope.reason, "unsafe-ground");

  const cliff = planVehicleTransition(carState(), { type: "dismount" }, {
    position: { x: 0, y: 5, z: 0 },
    groundY: 0
  });
  assert.equal(cliff.reason, "unsafe-ground");
});

test("submarine dismount is blocked mid-abyss unless docked or near the surface", () => {
  const abyss = planVehicleTransition(subState(), { type: "dismount" }, {
    position: { x: 0, y: -24, z: 0 },
    waterSurfaceY: 0
  });
  assert.equal(abyss.ok, false);
  assert.equal(abyss.reason, "underwater-dismount");

  const nearSurface = planVehicleTransition(subState(), { type: "dismount" }, {
    position: { x: 0, y: -1, z: 0 },
    waterSurfaceY: 0
  });
  assert.equal(nearSurface.ok, true);

  const dockedDeep = planVehicleTransition(subState(), { type: "dismount" }, {
    position: { x: 0, y: -30, z: 0 },
    waterSurfaceY: 0,
    docked: true
  });
  assert.equal(dockedDeep.ok, true);
});

test("spaceship dismount requires a landed or docked hull", () => {
  const drifting = planVehicleTransition(shipState(), { type: "dismount" }, {
    position: { x: 0, y: 40, z: 0 }
  });
  assert.equal(drifting.ok, false);
  assert.equal(drifting.reason, "not-landed");

  const landed = planVehicleTransition(shipState(), { type: "dismount" }, {
    position: { x: 0, y: 0, z: 0 },
    groundY: 0,
    landed: true
  });
  assert.equal(landed.ok, true);

  const docked = planVehicleTransition(shipState(), { type: "dismount" }, {
    position: { x: 0, y: 0, z: 0 },
    groundY: 0,
    docked: true
  });
  assert.equal(docked.ok, true);
});

test("vehicle transfers require a dock and a clear exit", () => {
  const base = {
    position: { x: 0, y: 0, z: 0 },
    groundY: 0,
    vehiclePosition: { x: 1, y: 0, z: 1 },
    vehicleId: "dive-skiff"
  };
  const atDock = planVehicleTransition(carState(), { type: "transfer", targetKind: "submarine" }, { ...base, docked: true });
  assert.equal(atDock.ok, true);
  assert.equal(atDock.action, "transfer");
  assert.equal(atDock.nextState.activeKind, "submarine");
  assert.equal(atDock.nextState.vehicleId, "dive-skiff");

  const noDock = planVehicleTransition(carState(), { type: "transfer", targetKind: "submarine" }, base);
  assert.equal(noDock.ok, false);
  assert.equal(noDock.reason, "transfer-requires-dock");

  const toWalk = planVehicleTransition(carState(), { type: "transfer", targetKind: "walk" }, { ...base, docked: true });
  assert.equal(toWalk.reason, "invalid-transition");

  const sameKind = planVehicleTransition(carState(), { type: "transfer", targetKind: "car" }, { ...base, docked: true });
  assert.equal(sameKind.reason, "invalid-transition");
});

test("control input is deadzoned, clamped, and neutrally released", () => {
  const raw = { throttle: 0.5, steer: -4, pitch: NaN, yaw: Infinity, roll: 0.05, brake: true, boost: true, dive: -0.5 };
  const before = frozen(raw);
  const input = normalizeControlInput(raw, { deadzone: 0.12, source: "gamepad" });
  assert.equal(input.source, "gamepad");
  assert.equal(input.released, false);
  assert.ok(Math.abs(input.throttle - (0.5 - 0.12) / 0.88) < 1e-12);
  assert.equal(input.steer, -1);
  assert.equal(input.pitch, 0);
  assert.equal(input.yaw, 0);
  assert.equal(input.roll, 0);
  assert.equal(input.brake, 1);
  assert.equal(input.boost, 1);
  assert.equal(input.dive, -0.4318181818181818);
  assert.equal(frozen(raw), before, "input is not mutated");
  assert.deepEqual(CONTROL_CHANNELS.includes("throttle"), true);
});

test("blur and pointercancel force a neutral release", () => {
  for (const event of ["blur", "pointercancel", "visibilitychange"]) {
    const released = normalizeControlInput({ throttle: 1, steer: 1, brake: true }, { event });
    assert.equal(released.released, true);
    for (const channel of CONTROL_CHANNELS) assert.equal(released[channel], 0, `${event} left ${channel} stuck`);
  }
  assert.equal(normalizeControlInput({ throttle: 1 }, { event: "keydown" }).throttle, 1);
});

test("radial deadzone zeroes tiny sticks and clamps long sticks", () => {
  const tiny = normalizeControlInput({ throttle: 0.05, steer: 0.05 }, { deadzone: 0.12, radial: true });
  assert.equal(tiny.throttle, 0);
  assert.equal(tiny.steer, 0);
  const long = normalizeControlInput({ throttle: 1, steer: 1 }, { deadzone: 0, radial: true });
  assert.ok(Math.abs(Math.hypot(long.throttle, long.steer) - 1) < 1e-12);
});

test("camera hints and descriptions follow the active vehicle", () => {
  assert.equal(getCameraModeHint(walkState(), "overhead"), "overhead");
  assert.equal(getCameraModeHint(walkState(), "warp"), "third-person");
  assert.equal(getCameraModeHint(subState(), undefined), "first-person");
  assert.ok(describeVehicleState(carState()).includes("hero-sedan"));
  assert.ok(describeVehicleState(createVehicleRigState({ paused: true })).includes("locked"));
});

test("transition planning is deterministic and never mutates its inputs", () => {
  const state = carState();
  const request = { type: "dismount" };
  const context = { position: { x: 1, y: 0, z: 2 }, groundY: 0, obstacles: [] };
  const before = frozen([state, request, context]);
  const a = planVehicleTransition(state, request, context);
  const b = planVehicleTransition(state, request, context);
  assert.deepEqual(a, b);
  assert.equal(frozen([state, request, context]), before);
  assert.deepEqual(applyVehiclePlan(state, { ok: false, nextState: null }), state);
  assert.deepEqual(applyVehiclePlan(state, null), state);
});
