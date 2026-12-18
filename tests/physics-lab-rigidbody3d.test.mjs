import test from 'node:test';
import assert from 'node:assert/strict';

import { createWorld3D, addBody3D, stepWorld3D, getBody3D, snapshotWorld3D, restoreWorld3D } from '../public/src/experimental/physics/rigidbody3d.js';

function stepN(world, n, dt = 1 / 60) {
  for (let i = 0; i < n; i++) stepWorld3D(world, dt);
}

test('dynamic sphere falls onto plane, settles, and sleeps without NaN', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 } });
  addBody3D(world, { id: 'ball', type: 'dynamic', shape: { kind: 'sphere', radius: 0.5 }, position: { x: 0, y: 3, z: 0 }, mass: 1, restitution: 0.2, friction: 0.5 });
  stepN(world, 400);
  const ball = getBody3D(world, 'ball');
  assert.ok(Number.isFinite(ball.position.y));
  assert.ok(ball.position.y >= 0.45 && ball.position.y <= 0.65, `y=${ball.position.y}`);
  assert.ok(Math.abs(ball.velocity.y) < 0.05, `vy=${ball.velocity.y}`);
  assert.equal(ball.isSleeping, true);
});

test('box rests on plane without exploding', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 } });
  addBody3D(world, { id: 'box', type: 'dynamic', shape: { kind: 'box', halfX: 0.5, halfY: 0.5, halfZ: 0.5 }, position: { x: 0, y: 2, z: 0 }, mass: 1, restitution: 0.0, friction: 0.8 });
  stepN(world, 600);
  const box = getBody3D(world, 'box');
  assert.ok(Number.isFinite(box.position.y));
  assert.ok(box.position.y > 0.3 && box.position.y < 0.8, `y=${box.position.y}`);
  assert.ok(Math.abs(box.velocity.y) < 0.1);
});

test('restitution bounce does not create energy (bounce height limited)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, restitution: 0.6, friction: 0.2 });
  addBody3D(world, { id: 'ball', type: 'dynamic', shape: { kind: 'sphere', radius: 0.25 }, position: { x: 0, y: 2, z: 0 }, mass: 1, restitution: 0.6, friction: 0.2 });
  let maxY = 0;
  for (let i = 0; i < 600; i++) {
    stepWorld3D(world, 1 / 60);
    const b = getBody3D(world, 'ball');
    if (b.position.y > maxY) maxY = b.position.y;
  }
  // started at 2, should never exceed ~2.1
  assert.ok(maxY < 2.2, `maxY=${maxY}`);
  const ball = getBody3D(world, 'ball');
  assert.ok(ball.position.y < 1.0); // should have settled down significantly
});

test('determinism: identical 3d worlds produce identical state', () => {
  function run() {
    const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
    addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 } });
    addBody3D(world, { id: 'a', type: 'dynamic', shape: { kind: 'sphere', radius: 0.4 }, position: { x: 0, y: 2, z: 0 }, mass: 1, restitution: 0.3, friction: 0.5 });
    addBody3D(world, { id: 'b', type: 'dynamic', shape: { kind: 'box', halfX: 0.3, halfY: 0.3, halfZ: 0.3 }, position: { x: 0.2, y: 3.2, z: 0.05 }, mass: 1, restitution: 0.1, friction: 0.7 });
    stepN(world, 300);
    return Array.from(world.bodies.values()).map((b) => ({ id: b.id, p: b.position, v: b.velocity, q: b.rotation, av: b.angularVelocity, sleeping: b.isSleeping }));
  }
  assert.deepEqual(run(), run());
});

test('friction slows sliding box on plane', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 1.0 });
  addBody3D(world, { id: 'box', type: 'dynamic', shape: { kind: 'box', halfX: 0.5, halfY: 0.5, halfZ: 0.5 }, position: { x: 0, y: 0.5, z: 0 }, velocity: { x: 5, y: 0, z: 0 }, mass: 1, friction: 1.0, restitution: 0.0 });
  stepN(world, 300);
  const box = getBody3D(world, 'box');
  assert.ok(Math.abs(box.velocity.x) < 1.0, `vx=${box.velocity.x}`);
});


test('snapshot/restore round-trip preserves deterministic future steps', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 } });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 } });
  addBody3D(world, { id: 'a', type: 'dynamic', shape: { kind: 'sphere', radius: 0.4 }, position: { x: 0, y: 2, z: 0 }, mass: 1, restitution: 0.3, friction: 0.5 });
  addBody3D(world, { id: 'b', type: 'dynamic', shape: { kind: 'box', halfX: 0.3, halfY: 0.3, halfZ: 0.3 }, position: { x: 0.1, y: 3.0, z: 0.05 }, mass: 1, restitution: 0.1, friction: 0.7 });
  stepN(world, 120);
  const snap = snapshotWorld3D(world);
  const json = JSON.stringify(snap);
  const snap2 = JSON.parse(json);
  const world2 = restoreWorld3D(snap2);
  // step both
  stepN(world, 180);
  stepN(world2, 180);
  const approxVec = (u,v,eps=1e-12) => {
    assert.ok(Math.abs(u.x-v.x)<=eps && Math.abs(u.y-v.y)<=eps && Math.abs(u.z-v.z)<=eps, JSON.stringify({u,v}));
  };
  const a1 = getBody3D(world, 'a');
  const a2 = getBody3D(world2, 'a');
  approxVec(a1.position, a2.position);
  approxVec(a1.velocity, a2.velocity);
  approxVec(a1.angularVelocity, a2.angularVelocity);
  assert.ok(Math.abs(a1.rotation.x-a2.rotation.x)<=1e-12);
  assert.ok(Math.abs(a1.rotation.y-a2.rotation.y)<=1e-12);
  assert.ok(Math.abs(a1.rotation.z-a2.rotation.z)<=1e-12);
  assert.ok(Math.abs(a1.rotation.w-a2.rotation.w)<=1e-12);
  assert.equal(a1.isSleeping, a2.isSleeping);
});
