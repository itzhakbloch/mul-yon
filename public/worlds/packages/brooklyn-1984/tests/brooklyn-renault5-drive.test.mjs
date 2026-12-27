import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "../../../../vendor/three/build/three.module.js";
import * as CANNON from "../../../../vendor/cannon-es/cannon-es.js";

import { BROOKLYN_RENAULT5_DIMENSIONS } from "../src/scene/brooklyn-local-models.js";
import { createBrooklynPhysicsWorld } from "../src/scene/physics-world.js";
import { createBrooklynInteractions, isCarInteractableFromPose } from "../src/scene/brooklyn-interactions.js";

const ATLANTIC = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json"), "utf8")
);

function buildRenaultExtraCars() {
  const hero = ATLANTIC.cars.find(c => c.drivable === true);
  const parked = ATLANTIC.cars.filter(c => c !== hero);
  return [0, 2].map(slotIndex => ({
    id: `renault-5-slot-${slotIndex}`,
    label: "Renault 5",
    position: parked[slotIndex].position,
    yaw: parked[slotIndex].yaw || 0,
    ...BROOKLYN_RENAULT5_DIMENSIONS
  }));
}

test("yellow Renault 5 can be entered, driven with scaled AABB, and exited while keeping hero-sedan drivable", () => {
  const extraCars = buildRenaultExtraCars();
  const physics = createBrooklynPhysicsWorld({
    CANNON,
    worldData: ATLANTIC,
    extraDrivableCars: extraCars
  });
  const runtime = { yaw: 0, pitch: 0, cameraMode: "third-person", headlightsOn: true };
  const interactions = createBrooklynInteractions({
    physics,
    data: ATLANTIC,
    actions: {},
    runtime,
    getClockPhase: () => 0.5
  });

  try {
    const cars = physics.getDrivableCars();
    assert.equal(cars.length, 3, "hero-sedan + 2 yellow Renault 5 slots must be drivable");
    const r5 = cars.find(c => c.id === "renault-5-slot-0");
    assert.ok(r5);
    assert.equal(r5.label, "Renault 5");
    assert.equal(r5.halfWidth, BROOKLYN_RENAULT5_DIMENSIONS.halfWidth);
    assert.equal(r5.halfLength, BROOKLYN_RENAULT5_DIMENSIONS.halfLength);

    // Move player beside Renault 5 slot 0 at [4.25, 0, -12] and verify E prompt.
    physics.setPlayerPose([r5.position[0] - 1.5, 1.65, r5.position[2]], 0);
    const enterPrompt = interactions.getNearbyPrompt();
    assert.equal(enterPrompt?.id, "enter-car");
    assert.equal(enterPrompt?.label, "SIT IN THE RENAULT 5");
    enterPrompt.onTrigger();

    const drivingStart = physics.getDrivingState();
    assert.equal(drivingStart.active, true);
    assert.equal(drivingStart.vehicleId, "renault-5-slot-0");

    // Drive forward & steer slightly left into the open lane.
    let lastStep = null;
    for (let i = 0; i < 18; i += 1) {
      lastStep = physics.stepDriving(0.05, { throttle: 1, steer: -0.6 });
    }
    assert.ok(lastStep);
    assert.equal(lastStep.vehicleId, "renault-5-slot-0");
    assert.ok(lastStep.z < r5.position[2] - 0.5, `Renault 5 should drive forward: ${lastStep.z} vs ${r5.position[2]}`);
    assert.ok(Math.abs(lastStep.yaw) > 0.05, `Renault 5 should steer: yaw=${lastStep.yaw}`);
    assert.equal(physics.getStats().activeVehicleId, "renault-5-slot-0");

    // Exit Renault 5 via E prompt.
    const exitPrompt = interactions.getNearbyPrompt();
    assert.equal(exitPrompt?.id, "exit-car");
    exitPrompt.onTrigger();
    assert.equal(physics.getDrivingState().active, false);
    assert.equal(physics.getDrivingState().vehicleId, null);

    // Verify parked Renault 5 collider moved with the car.
    const movedR5 = physics.getDrivableCars().find(c => c.id === "renault-5-slot-0");
    assert.ok(Math.hypot(movedR5.position[0] - lastStep.x, movedR5.position[2] - lastStep.z) < 0.01);

    // Verify hero-sedan remains independently enterable.
    const hero = physics.getHeroCar();
    physics.setPlayerPose([hero.position[0] + 1.5, 1.65, hero.position[2]], 0);
    const heroPrompt = interactions.getNearbyPrompt();
    assert.equal(heroPrompt?.id, "enter-car");
    assert.equal(heroPrompt?.label, "SIT IN THE CAR");
    heroPrompt.onTrigger();
    assert.equal(physics.getDrivingState().vehicleId, hero.id);
    physics.exitCar();
  } finally {
    physics.dispose();
  }
});

test("Renault 5 scaled collision AABB is narrower and shorter than hero-sedan", () => {
  assert.ok(BROOKLYN_RENAULT5_DIMENSIONS.halfWidth < 1.0);
  assert.ok(BROOKLYN_RENAULT5_DIMENSIONS.halfLength < 2.05);
  assert.ok(Math.abs(BROOKLYN_RENAULT5_DIMENSIONS.length - 3.55) < 1e-6);
  const dummy = new THREE.Group();
  dummy.name = "brooklyn-renault-5";
  assert.equal(dummy.name, "brooklyn-renault-5");
});

test("Renault 5 doorway guard prevents prompt hijacking outside apartment and shop doors", () => {
  const r5 = { id: "renault-5-slot-0", label: "Renault 5", position: [4.25, 0, -11.4] };
  // Standing on east sidewalk outside Needle & Groove / bedroom stairwell facing the door (+X => yaw = PI/2)
  assert.equal(isCarInteractableFromPose(r5, [6.0, 1.65, -10.8], Math.PI / 2), false);
  // Facing diagonally into the storefront door (+X) even when within 2.4m
  assert.equal(isCarInteractableFromPose(r5, [5.85, 1.65, -11.4], Math.PI * 0.4), false);
  // Outside west apartment doorway facing -X (-PI/2)
  const westR5 = { id: "renault-5-slot-2", label: "Renault 5", position: [-4.25, 0, -10.8] };
  assert.equal(isCarInteractableFromPose(westR5, [-5.9, 1.65, -10.8], -Math.PI / 2), false);
  // Elevated on 2nd floor -> never prompt street car
  assert.equal(isCarInteractableFromPose(r5, [4.25, 5.2, -11.4], 0), false);
  // Standing beside the car facing it -> allowed
  assert.equal(isCarInteractableFromPose(r5, [2.1, 1.65, -11.4], Math.PI / 2), true);
  // Farther than 2.45m even while facing -> rejected
  assert.equal(isCarInteractableFromPose(r5, [1.5, 1.65, -11.4], Math.PI / 2), false);
  // Standing right at the door parallel to car (dist=1.5, dot=0) -> allowed
  assert.equal(isCarInteractableFromPose(r5, [r5.position[0] - 1.5, 1.65, r5.position[2]], 0), true);
  // Standing on sidewalk turning BACK toward the road car (-X => yaw=-PI/2) within 2.4m -> allowed
  assert.equal(isCarInteractableFromPose(r5, [5.85, 1.65, -11.4], -Math.PI / 2), true);
});
