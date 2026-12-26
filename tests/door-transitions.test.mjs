import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_DOOR_EXIT_OFFSET,
  DEFAULT_LATCH_CLEARANCE,
  DEFAULT_TRANSITION_COOLDOWN_MS,
  armTransitionGuard,
  createTransitionGuardState,
  getHomeExteriorExitPose,
  getHomeInteriorSpawnPose,
  isTransitionAllowed,
  stepTransitionGuard
} from "../public/src/core/worlds/door-transitions.js";

test("getHomeExteriorExitPose places player outside doorway facing away from west and east buildings", () => {
  const westHome = { id: "rosa", entryPlaneX: -6.5, entryDirection: -1, doorCenterZ: 1.9, doorwayWidth: 1.6 };
  const westExit = getHomeExteriorExitPose(westHome);
  assert.ok(westExit.position[0] >= -6.5 + DEFAULT_DOOR_EXIT_OFFSET - 0.001);
  assert.equal(westExit.position[2], 1.9);
  assert.equal(westExit.pitch, 0);
  // Facing east (+X) means sin(yaw) > 0, -cos(yaw) ~= 0
  assert.ok(Math.sin(westExit.yaw) > 0.99);
  assert.ok(Math.abs(Math.cos(westExit.yaw)) < 0.001);

  const eastHome = { id: "diner", entryPlaneX: 6.5, entryDirection: 1, doorCenterZ: 1.9, doorwayWidth: 1.45 };
  const eastExit = getHomeExteriorExitPose(eastHome);
  assert.ok(eastExit.position[0] <= 6.5 - DEFAULT_DOOR_EXIT_OFFSET + 0.001);
  assert.equal(eastExit.position[2], 1.9);
  // Facing west (-X) means sin(yaw) < 0, -cos(yaw) ~= 0
  assert.ok(Math.sin(eastExit.yaw) < -0.99);
  assert.ok(Math.abs(Math.cos(eastExit.yaw)) < 0.001);
});

test("getHomeExteriorExitPose keeps backward exit facing the building (consistent with exit direction)", () => {
  const westHome = { id: "rosa", entryPlaneX: -6.5, entryDirection: -1, doorCenterZ: 1.9, doorwayWidth: 1.6 };
  const westExit = getHomeExteriorExitPose(westHome, { facing: "inward" });
  assert.ok(westExit.position[0] >= -6.5 + DEFAULT_DOOR_EXIT_OFFSET - 0.001);
  assert.equal(westExit.position[2], 1.9);
  // Facing west (-X) toward the building means sin(yaw) < 0
  assert.ok(Math.sin(westExit.yaw) < -0.99);
  assert.ok(Math.abs(Math.cos(westExit.yaw)) < 0.001);

  const eastHome = { id: "diner", entryPlaneX: 6.5, entryDirection: 1, doorCenterZ: 1.9, doorwayWidth: 1.45 };
  const eastExit = getHomeExteriorExitPose(eastHome, { facing: "inward" });
  assert.ok(eastExit.position[0] <= 6.5 - DEFAULT_DOOR_EXIT_OFFSET + 0.001);
  // Facing east (+X) toward the building
  assert.ok(Math.sin(eastExit.yaw) > 0.99);
  assert.ok(Math.abs(Math.cos(eastExit.yaw)) < 0.001);
});

test("getHomeExteriorExitPose falls back cleanly when primary offset is blocked", () => {
  const westHome = { id: "rosa", entryPlaneX: -6.5, entryDirection: -1, doorCenterZ: 1.9 };
  const pose = getHomeExteriorExitPose(westHome, {
    isBlocked: x => x > -5.5
  });
  assert.equal(pose.position[0], -5.55);
  assert.ok(Math.sin(pose.yaw) > 0.99);
});

test("getHomeInteriorSpawnPose ensures clearance inside exitPlaneZ and faces room interior", () => {
  const closeSpawnHome = {
    id: "tight-room",
    interior: { spawn: [0, 1.65, 4.7], exitPlaneZ: 4.85 }
  };
  const pose = getHomeInteriorSpawnPose(closeSpawnHome);
  assert.ok(pose.position[2] <= 4.85 - 1.1 + 0.001);
  assert.equal(pose.yaw, 0);
  assert.equal(pose.pitch, 0);
});

test("transition guard enforces cooldown window after any door or portal transition", () => {
  let guard = createTransitionGuardState();
  guard = armTransitionGuard(
    guard,
    {
      mode: "exterior",
      triggerKind: "home-enter",
      triggerId: "rosa",
      planeAxis: "x",
      planeCoord: -6.5,
      crossCoord: 1.9,
      crossHalfWidth: 0.8,
      clearance: DEFAULT_LATCH_CLEARANCE
    },
    1000
  );
  assert.equal(
    isTransitionAllowed(guard, { mode: "exterior", triggerKind: "home-enter", triggerId: "rosa", position: [-5.2, 1.65, 1.9] }, 1400),
    false
  );
  assert.equal(
    isTransitionAllowed(guard, { mode: "exterior", triggerKind: "home-enter", triggerId: "other", position: [0, 1.65, 1.9] }, 1000 + DEFAULT_TRANSITION_COOLDOWN_MS - 1),
    false
  );
  assert.equal(
    isTransitionAllowed(guard, { mode: "exterior", triggerKind: "home-enter", triggerId: "rosa", position: [-5.2, 1.65, 1.9] }, 1000 + DEFAULT_TRANSITION_COOLDOWN_MS),
    true
  );
});

test("exit latch blocks immediate re-trigger inside doorway band even after cooldown until player steps clear", () => {
  let guard = armTransitionGuard(
    createTransitionGuardState(),
    {
      mode: "interior",
      triggerKind: "home-exit",
      triggerId: "rosa",
      planeAxis: "z",
      planeCoord: 4.85,
      crossCoord: 0,
      crossHalfWidth: 0.8,
      clearance: 0.85
    },
    1000
  );
  // Cooldown expired, but position is still inside the 0.85m door band
  const nearDoor = { mode: "interior", triggerKind: "home-exit", triggerId: "rosa", position: [0, 1.65, 4.4] };
  guard = stepTransitionGuard(guard, nearDoor);
  assert.notEqual(guard.latch, null);
  assert.equal(isTransitionAllowed(guard, nearDoor, 5000), false);

  // Stepping clearly inside away from exitPlaneZ releases the latch
  guard = stepTransitionGuard(guard, { mode: "interior", position: [0, 1.65, 3.75] });
  assert.equal(guard.latch, null);
  assert.equal(isTransitionAllowed(guard, nearDoor, 5000), true);
});
