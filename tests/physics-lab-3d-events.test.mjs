import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld3D, addBody3D, stepWorld3D } from '../public/src/experimental/physics/rigidbody3d.js';

test('collision events emit onEnter/onStay/onExit with impactSpeed', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.5, restitution: 0.0 });
  addBody3D(world, { id: 'ball', type: 'dynamic', shape: { kind: 'sphere', radius: 0.25 }, position: { x: 0, y: 2, z: 0 }, mass: 1, friction: 0.5, restitution: 0.0 });

  let sawEnter = null;
  let sawStay = false;
  let sawExit = false;
  for (let i = 0; i < 240; i++) {
    const r = stepWorld3D(world, 1 / 60);
    if (!sawEnter && r.events.onEnter.length) sawEnter = r.events.onEnter.find(e => e.bodyA === 'ball' || e.bodyB === 'ball' || e.bodyA === 'ground' || e.bodyB === 'ground');
    if (r.events.onStay.some(e => e.key.includes('ball'))) sawStay = true;
  }
  assert.ok(sawEnter, 'expected onEnter');
  assert.ok(sawEnter.impactSpeed >= 0);
  assert.ok(sawStay, 'expected onStay');

  // remove ground contact by teleporting ball up
  const ball = world.bodies.get('ball');
  ball.position.y = 10; ball.velocity.y = 0; ball.isSleeping = false;
  for (let i = 0; i < 5; i++) {
    const r = stepWorld3D(world, 1 / 60);
    if (r.events.onExit.some(e => e.key.includes('ball'))) sawExit = true;
  }
  assert.ok(sawExit, 'expected onExit');
});
