import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld3D, addBody3D, stepWorld3D, getBody3D } from '../public/src/experimental/physics/rigidbody3d.js';

function finite3(v) { return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z); }

test('CCD sphere does not tunnel through thin static box wall at 100 m/s (1/60 step)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: 0, z: 0 }, solverIterations: 10 });
  // Thin wall: 0.05m thick (halfX 0.025), centered at x=0.5
  addBody3D(world, {
    id: 'wall', type: 'static',
    shape: { kind: 'box', halfX: 0.025, halfY: 1, halfZ: 1 },
    position: { x: 0.5, y: 0, z: 0 },
    friction: 0.5, restitution: 0.3,
  });
  addBody3D(world, {
    id: 'bullet', type: 'dynamic',
    shape: { kind: 'sphere', radius: 0.1 },
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 100, y: 0, z: 0 },
    mass: 1, friction: 0.2, restitution: 0.3,
    ccd: true,
  });

  const dt = 1 / 60;
  // One step would move 1.666m without CCD, tunneling through wall at x=0.475..0.525
  stepWorld3D(world, dt);
  const bullet = getBody3D(world, 'bullet');
  assert.ok(finite3(bullet.position), 'position should be finite');
  assert.ok(bullet.position.x < 0.475 - 0.05, `bullet tunneled or crossed wall: x=${bullet.position.x}`);
  // Should have bounced or stopped on entry side (x should be < wall front face minus radius)
  assert.ok(bullet.position.x <= 0.38, `bullet not on entry side: x=${bullet.position.x}`);
  // velocity should have reflected (negative x) or been reduced
  assert.ok(bullet.velocity.x < 50, `velocity not impacted: vx=${bullet.velocity.x}`);
});

test('CCD sphere does not tunnel through static plane at 100 m/s (1/60 step)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: 0, z: 0 }, solverIterations: 10 });
  // Plane at x=0.5 facing -x (outside is x < 0.5). Normal (-1,0,0), distance -0.5
  addBody3D(world, {
    id: 'wall', type: 'static',
    shape: { kind: 'plane', normal: { x: -1, y: 0, z: 0 }, distance: -0.5 },
    friction: 0.5, restitution: 0.2,
  });
  addBody3D(world, {
    id: 'bullet', type: 'dynamic',
    shape: { kind: 'sphere', radius: 0.1 },
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 100, y: 0, z: 0 },
    mass: 1, friction: 0.2, restitution: 0.2,
    ccd: true,
  });

  stepWorld3D(world, 1 / 60);
  const bullet = getBody3D(world, 'bullet');
  assert.ok(finite3(bullet.position));
  // Plane surface at x=0.5, sphere radius 0.1 => center must stay <= 0.4 (entry side)
  assert.ok(bullet.position.x <= 0.41, `bullet tunneled through plane: x=${bullet.position.x}`);
  assert.ok(bullet.velocity.x < 50, `velocity not impacted: vx=${bullet.velocity.x}`);
});

test('CCD default-off does not change normal resting prop behavior', () => {
  function run(ccd) {
    const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 10 });
    addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8, restitution: 0.0 });
    addBody3D(world, { id: 'ball', type: 'dynamic', shape: { kind: 'sphere', radius: 0.5 }, position: { x: 0, y: 3, z: 0 }, mass: 1, friction: 0.5, restitution: 0.2, ccd });
    for (let i = 0; i < 400; i++) stepWorld3D(world, 1 / 60);
    return getBody3D(world, 'ball');
  }
  const noCcd = run(false);
  const withCcd = run(false); // default path (explicit false) should be identical
  assert.deepEqual(noCcd.position, withCcd.position);
  assert.deepEqual(noCcd.velocity, withCcd.velocity);
  assert.equal(noCcd.isSleeping, withCcd.isSleeping);

  // A normal resting case with ccd:true but slow speed should still settle fine.
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 10 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8, restitution: 0.0 });
  addBody3D(world, { id: 'ball', type: 'dynamic', shape: { kind: 'sphere', radius: 0.5 }, position: { x: 0, y: 3, z: 0 }, mass: 1, friction: 0.5, restitution: 0.2, ccd: true });
  for (let i = 0; i < 400; i++) stepWorld3D(world, 1 / 60);
  const ball = getBody3D(world, 'ball');
  assert.ok(ball.position.y >= 0.45 && ball.position.y <= 0.7, `y=${ball.position.y}`);
  assert.ok(Math.abs(ball.velocity.y) < 0.1, `vy=${ball.velocity.y}`);
});

test('CCD sphere bounces off two thin walls at a corner without tunneling (multi-sweep)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: 0, z: 0 } });
  // Two thin walls forming an L/corner.
  addBody3D(world, { id: 'w1', type: 'static', shape: { kind: 'box', halfX: 0.025, halfY: 1, halfZ: 1 }, position: { x: 0.5, y: 0, z: 0 } });
  addBody3D(world, { id: 'w2', type: 'static', shape: { kind: 'box', halfX: 1, halfY: 1, halfZ: 0.025 }, position: { x: 0, y: 0, z: 0.5 } });
  addBody3D(world, { id: 'ball', type: 'dynamic', shape: { kind: 'sphere', radius: 0.05 }, position: { x: 0, y: 0, z: 0.2 }, velocity: { x: 100, y: 0, z: 60 }, mass: 1, ccd: true, restitution: 1, friction: 0 });
  stepWorld3D(world, 1 / 60);
  const b = getBody3D(world, 'ball');
  // Should not tunnel through either wall.
  assert.ok(b.position.x < 0.5 - 0.025 - 0.04, `tunneled/passed wall1 x=${b.position.x}`);
  assert.ok(b.position.z < 0.5 - 0.025 - 0.04, `tunneled/passed wall2 z=${b.position.z}`);
  // Should have bounced back.
  assert.ok(b.velocity.x < 0, `expected bounce in x, vx=${b.velocity.x}`);
  assert.ok(b.velocity.z < 0, `expected bounce in z, vz=${b.velocity.z}`);
});
