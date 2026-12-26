import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CANNON from "../../../../vendor/cannon-es/cannon-es.js";

import {
  BEDROOM_APARTMENT_BOUNDS,
  BEDROOM_LANDING_SLAB,
  BEDROOM_ROOM_SLAB,
  BEDROOM_STAIR_SPEC,
  BEDROOM_VESTIBULE_SLAB,
  computeBreathingOffset,
  createBrooklynBedroomApartment,
  isPointInBedroomApartment
} from "../src/scene/brooklyn-bedroom-apartment.js";
import { PIANO_APARTMENT_BOUNDS } from "../src/scene/brooklyn-piano-apartment.js";
import {
  BROOKLYN_DOOR_SPECS,
  DOOR_COLLIDER_OPEN_THRESHOLD,
  createDoorSystemState,
  findNearestInteractableDoor,
  getDoorColliderSpec,
  stepDoorSystem,
  toggleDoorState
} from "../src/scene/brooklyn-doors.js";
import { computeBedroomAcoustics } from "../src/audio/brooklyn-audio.js";
import { createBrooklynPhysicsWorld } from "../src/scene/physics-world.js";

const atlantic = JSON.parse(
  readFileSync(new URL("../../../../../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8")
);

test("bedroom_apartment sits in needle-groove with zero overlap against piano_apartment", () => {
  assert.equal(BEDROOM_APARTMENT_BOUNDS.buildingId, "needle-groove");
  assert.notEqual(BEDROOM_APARTMENT_BOUNDS.buildingId, PIANO_APARTMENT_BOUNDS.buildingId);
  assert.ok(BEDROOM_APARTMENT_BOUNDS.minX > PIANO_APARTMENT_BOUNDS.maxX, "east vs west separation");
  assert.ok(BEDROOM_APARTMENT_BOUNDS.maxZ <= -2.0, "clear of mid-block alley [-2, 0]");
  assert.equal(isPointInBedroomApartment(10.0, 3.55 + 1.65, -6.0), true);
  assert.equal(isPointInBedroomApartment(-10.0, 3.55 + 1.65, -6.0), false);
  assert.equal(isPointInBedroomApartment(10.0, 1.65, -6.0), false);
});

test("split bedroom floor slabs have zero Z-fighting overlap and continuous stair climb", () => {
  assert.ok(BEDROOM_LANDING_SLAB.maxZ < BEDROOM_ROOM_SLAB.minZ, "landing and bedroom slabs must not overlap");
  assert.notEqual(BEDROOM_LANDING_SLAB.y, BEDROOM_ROOM_SLAB.y, "distinct Y prevents coplanar Z-fighting");

  const phys = createBrooklynPhysicsWorld({
    CANNON,
    worldData: atlantic,
    parallelEnabled: true,
    seamlessWalkInIds: ["needle-groove"]
  });
  phys.addWalkableSurface(BEDROOM_VESTIBULE_SLAB);
  phys.addWalkableSurface(BEDROOM_STAIR_SPEC);
  phys.addWalkableSurface(BEDROOM_LANDING_SLAB);
  phys.addWalkableSurface(BEDROOM_ROOM_SLAB);

  // Climb eastward up the stairs from vestibule X=7.10 to upper landing X=11.20+
  phys.setPlayerPose([7.1, 1.65, -10.8], Math.PI * 0.5);
  let lastY = 0;
  for (let i = 0; i < 65; i += 1) {
    const res = phys.stepPlayer(0.03, { forward: 1, strafe: 0, yaw: Math.PI * 0.5 });
    assert.ok(res.surfaceY >= lastY - 0.05, `monotone climb at step ${i}: ${res.surfaceY} vs ${lastY}`);
    lastY = res.surfaceY;
  }
  assert.ok(lastY >= 3.45, `expected to reach 2nd-floor landing height, got ${lastY}`);
  phys.dispose();
});

test("bedroom stairwell and entry doors default closed, toggle colliders, and expose distinct prompts", () => {
  assert.equal(BROOKLYN_DOOR_SPECS.length, 8);
  const sys = createDoorSystemState();
  const stair = sys.doors.get("bedroom-stairwell-door");
  const entry = sys.doors.get("bedroom-entry-door");
  assert.ok(stair && entry);
  assert.equal(stair.isOpen, false);
  assert.equal(entry.isOpen, false);
  assert.ok(getDoorColliderSpec(stair));
  assert.ok(getDoorColliderSpec(entry));

  toggleDoorState(sys, "bedroom-entry-door", true);
  for (let i = 0; i < 40; i += 1) stepDoorSystem(sys, 0.05);
  assert.ok(entry.openAmount >= DOOR_COLLIDER_OPEN_THRESHOLD);
  assert.equal(getDoorColliderSpec(entry), null);

  const near = findNearestInteractableDoor(sys, [11.4, 3.55 + 1.65, -10.5]);
  assert.equal(near?.id, "bedroom-entry-door");
});

test("bedroom acoustics strictly isolate outdoors/ground and muffle street tightly when closed", () => {
  for (const pos of [[0, 1.65, 19], [6, 1.65, -7], [9.5, 1.65, -7], [26, 1.65, -40]]) {
    const out = computeBedroomAcoustics({ playerPos: pos, doorOpenAmount: 1 });
    assert.equal(out.roomToneGain, 0);
    assert.equal(out.clockTickGain, 0);
    assert.equal(out.isolatedOutside, true);
  }
  const insideClosed = computeBedroomAcoustics({ playerPos: [9.5, 3.55 + 1.65, -6.0], doorOpenAmount: 0 });
  assert.equal(insideClosed.insideRoom, true);
  assert.ok(insideClosed.roomToneGain > 0);
  assert.ok(insideClosed.clockTickGain > 0);
  assert.ok(insideClosed.streetMuffleFactor <= 0.10, "closed door must tightly muffle street");
  assert.ok(insideClosed.streetFilterHz <= 250);

  const insideOpen = computeBedroomAcoustics({ playerPos: [9.5, 3.55 + 1.65, -6.0], doorOpenAmount: 1 });
  assert.ok(insideOpen.streetMuffleFactor > insideClosed.streetMuffleFactor);
  assert.ok(insideOpen.streetFilterHz > insideClosed.streetFilterHz);
});

test("bedroom controller assigns distinct clips (laying_sleeping vs sleeping_idle), gentle breathing, and disposes cleanly", () => {
  const b0 = computeBreathingOffset(0, 0, false);
  const b1 = computeBreathingOffset(1.0, 0, false);
  assert.notEqual(b0.liftY, b1.liftY);
  assert.equal(computeBreathingOffset(1.0, 0, true).liftY, 0);

  const ctrl = createBrooklynBedroomApartment({ enabled: false });
  const sleepers = ctrl.getSleepersState();
  assert.equal(sleepers.man.clip, "laying_sleeping");
  assert.equal(sleepers.woman.clip, "sleeping_idle");
  assert.notEqual(sleepers.man.clip, sleepers.woman.clip);
  ctrl.dispose();
});
