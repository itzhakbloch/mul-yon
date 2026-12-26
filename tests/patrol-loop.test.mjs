import assert from "node:assert/strict";
import test from "node:test";

import { createPatrolStates, stepPatrolStates, buildPatrolObstacles } from "../public/worlds/packages/brooklyn-1984/src/data/patrol.js";

function makeWorld() {
  return {
    street: { width: 11, length: 96, sidewalkWidth: 1, centerZ: 0 },
    movementBounds: { minX: -6.8, maxX: 6.8, minZ: -47, maxZ: 47 },
    streetFurniture: [],
    homes: [],
    buildings: [],
    people: [],
    animals: [],
    cars: []
  };
}

test("one-way loop patrol hides at far end, cools down, then respawns at start facing same direction", () => {
  const world = makeWorld();
  const patrolPeople = [{
    id: "patrol-walker-1",
    position: [-5.98, 0, 10.5],
    patrol: {
      startZ: 10.5,
      endZ: -8,
      speed: 1.0,
      loop: { cooldownSeconds: 60 }
    }
  }];
  const obstacles = buildPatrolObstacles(world);
  const [walker] = createPatrolStates(patrolPeople, world);

  assert.equal(walker.mode, "loop");
  assert.equal(walker.hidden, false);
  assert.equal(walker.direction, -1);
  assert.equal(walker.currentZ, 10.5);
  assert.equal(walker.loopSpawnZ, 10.5);
  assert.equal(walker.targetZ, -8);
  assert.ok(Math.abs(walker.yaw) < 1e-6, `yaw should face -Z, got ${walker.yaw}`);

  // Walk until reaching the far end.
  let hitHidden = false;
  for (let i = 0; i < 2000; i += 1) {
    stepPatrolStates([walker], obstacles, null, 0.05, 12);
    if (walker.hidden) { hitHidden = true; break; }
    // Should keep moving in the same direction (no turn-around).
    assert.equal(walker.direction, -1);
    assert.equal(walker.hidden, false);
  }
  assert.equal(hitHidden, true, "walker should reach far end and hide");
  assert.equal(walker.hidden, true);
  assert.equal(walker.currentZ, -8);
  assert.equal(walker.fade, 0);
  assert.equal(walker.loopCooldownRemaining, 60);

  // Cooldown ticks down while hidden.
  stepPatrolStates([walker], obstacles, null, 10, 12);
  assert.equal(walker.hidden, true);
  assert.equal(walker.loopCooldownRemaining, 50);

  stepPatrolStates([walker], obstacles, null, 49.5, 12);
  assert.equal(walker.hidden, true);
  assert.ok(walker.loopCooldownRemaining > 0 && walker.loopCooldownRemaining <= 0.5);

  // Cooldown expires -> respawn at start (invisible this frame), same direction.
  stepPatrolStates([walker], obstacles, null, 1.0, 12);
  assert.equal(walker.hidden, false);
  assert.equal(walker.currentZ, 10.5);
  assert.equal(walker.loopSpawnZ, 10.5);
  assert.equal(walker.direction, -1);
  assert.equal(walker.fade, 0);
  assert.ok(Math.abs(walker.yaw) < 1e-6, `yaw should face -Z after respawn, got ${walker.yaw}`);

  // Next frame: becomes visible and continues walking in same direction.
  const zBefore = walker.currentZ;
  stepPatrolStates([walker], obstacles, null, 0.5, 12);
  assert.equal(walker.hidden, false);
  assert.equal(walker.fade, 1);
  assert.ok(walker.currentZ < zBefore, `should keep moving toward -Z, got ${walker.currentZ}`);
  assert.equal(walker.direction, -1);
});
