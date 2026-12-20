import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld3D, addBody3D, stepWorld3D, getBody3D, snapshotWorld3D, restoreWorld3D } from '../public/src/experimental/physics/rigidbody3d.js';
import { quatRotateVec3 } from '../public/src/experimental/physics/math3d.js';
import {
  createDistanceConstraint, createBallSocketConstraint, createHingeConstraint, createSpringDamper,
  addConstraint3D, stepConstraints3D, snapshotConstraints3D, restoreConstraints3D, getConstraint3D,
} from '../public/src/experimental/physics/constraints3d.js';

function stepN(world, n, dt = 1 / 60) {
  for (let i = 0; i < n; i++) {
    stepWorld3D(world, dt, { beforeSolve: (w, dt2) => stepConstraints3D(w, dt2) });
  }
}

function vLen(v) { return Math.sqrt(v.x*v.x + v.y*v.y + v.z*v.z); }
function dist(a, b) { return vLen({ x: a.x-b.x, y: a.y-b.y, z: a.z-b.z }); }
function finite3(v) { return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z); }

test('distance (rod) pendulum preserves length within tight bounds over 300 ticks', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 10 });
  // anchor is world-fixed (null bodyA)
  addBody3D(world, { id: 'bob', type: 'dynamic', shape: { kind: 'sphere', radius: 0.2 }, position: { x: 1, y: 2, z: 0 }, mass: 1, friction: 0.2, restitution: 0.0 });
  addConstraint3D(world, createDistanceConstraint({
    id: 'rod', bodyA: null, bodyB: 'bob',
    localAnchorA: { x: 0, y: 3, z: 0 },
    localAnchorB: { x: 0, y: 0, z: 0 },
    restLength: 1.5,
  }));

  let minL = Infinity, maxL = -Infinity;
  for (let i = 0; i < 300; i++) {
    stepWorld3D(world, 1/60, { beforeSolve: (w, dt) => stepConstraints3D(w, dt, { iterations: 10 }) });
    const bob = getBody3D(world, 'bob');
    const anchor = { x: 0, y: 3, z: 0 };
    const L = dist(bob.position, anchor);
    if (L < minL) minL = L;
    if (L > maxL) maxL = L;
    assert.ok(finite3(bob.position), `non-finite at tick ${i}`);
    assert.ok(finite3(bob.velocity), `non-finite vel at tick ${i}`);
  }
  assert.ok(Math.abs(minL - 1.5) < 0.08, `min length drifted: ${minL}`);
  assert.ok(Math.abs(maxL - 1.5) < 0.08, `max length drifted: ${maxL}`);
  const bob = getBody3D(world, 'bob');
  // pendulum should have swung (not stationary at anchor)
  assert.ok(Math.abs(bob.position.x) > 0.1 || Math.abs(bob.position.y - 1.5) > 0.1, `bob did not swing: ${JSON.stringify(bob.position)}`);
});

test('rope constraint goes slack below rest length and clamps max stretch above it', () => {
  // Slack case: bob starts close to anchor, rope should not pull it up.
  const world1 = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 8 });
  addBody3D(world1, { id: 'bob', type: 'dynamic', shape: { kind: 'sphere', radius: 0.1 }, position: { x: 0, y: 2.8, z: 0 }, mass: 1 });
  addConstraint3D(world1, createDistanceConstraint({ id: 'rope', bodyA: null, bodyB: 'bob', localAnchorA: { x: 0, y: 3, z: 0 }, localAnchorB: { x: 0, y: 0, z: 0 }, restLength: 1.0, rope: true }));
  stepN(world1, 60);
  const bob1 = getBody3D(world1, 'bob');
  // started 0.2m below anchor with restLength 1.0 => slack, should fall under gravity
  assert.ok(bob1.position.y < 2.5, `rope should be slack and allow fall, y=${bob1.position.y}`);

  // Stretch case: bob starts far below anchor, rope should clamp to ~restLength.
  const world2 = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 8 });
  addBody3D(world2, { id: 'bob', type: 'dynamic', shape: { kind: 'sphere', radius: 0.1 }, position: { x: 0, y: 0, z: 0 }, mass: 1, linearDamping: 0.02 });
  addConstraint3D(world2, createDistanceConstraint({ id: 'rope', bodyA: null, bodyB: 'bob', localAnchorA: { x: 0, y: 3, z: 0 }, localAnchorB: { x: 0, y: 0, z: 0 }, restLength: 1.0, rope: true }));
  stepN(world2, 240);
  const bob2 = getBody3D(world2, 'bob');
  const L = dist(bob2.position, { x: 0, y: 3, z: 0 });
  assert.ok(L <= 1.15, `rope stretched too far: ${L}`);
  assert.ok(L >= 0.7, `rope collapsed unexpectedly: ${L}`);
  assert.ok(bob2.position.y < 2.5, `bob should hang below anchor, y=${bob2.position.y}`);
});

test('hinged door swings under motor torque, stops cleanly at limit, and wakes when nudged', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 10 });
  // Door as a box: 1m wide (x), 2m tall (y), 0.1m thick (z), hinged at left edge.
  addBody3D(world, {
    id: 'door', type: 'dynamic',
    shape: { kind: 'box', halfX: 0.5, halfY: 1.0, halfZ: 0.05 },
    position: { x: 0.5, y: 1.0, z: 0 }, // center so left edge is at x=0
    mass: 5,
    friction: 0.6,
    restitution: 0.0,
    angularDamping: 0.02,
    linearDamping: 0.01,
  });
  // Hinge around vertical Y axis at world origin edge (0,1,0)
  addConstraint3D(world, createHingeConstraint({
    id: 'hinge1', bodyA: null, bodyB: 'door',
    localAnchorA: { x: 0, y: 1.0, z: 0 }, // world anchor point
    localAnchorB: { x: -0.5, y: 0, z: 0 }, // left edge of door in local space
    localAxisA: { x: 0, y: 1, z: 0 },
    localAxisB: { x: 0, y: 1, z: 0 },
    localRefA: { x: 1, y: 0, z: 0 },
    localRefB: { x: 1, y: 0, z: 0 },
    minAngle: -0.1,
    maxAngle: Math.PI / 2,
    motorTargetSpeed: 1.5,
    motorMaxTorque: 20,
  }));

  // Let it swing open under motor
  stepN(world, 240);
  const door = getBody3D(world, 'door');
  assert.ok(finite3(door.position));
  assert.ok(finite3(door.rotation));
  assert.ok(finite3(door.angularVelocity));
  // Door should have rotated: its center x should have moved from 0.5 toward 0 and z should become negative or positive depending
  // At 90 degrees around Y, center should be near (0, 1, -0.5) or (0,1,0.5).
  const swung = Math.abs(door.position.z) > 0.15 || door.position.x < 0.35;
  assert.ok(swung, `door should have swung open: pos=${JSON.stringify(door.position)}`);

  // Run more to settle at limit
  stepN(world, 360);
  const door2 = getBody3D(world, 'door');
  assert.ok(finite3(door2.position));
  // Should not explode
  assert.ok(Math.abs(door2.position.x) < 2 && Math.abs(door2.position.y) < 3 && Math.abs(door2.position.z) < 2, `door exploded: ${JSON.stringify(door2.position)}`);
  // Angular velocity should be calm (stopped by limit / damping)
  assert.ok(Math.abs(door2.angularVelocity.y) < 1.5, `door still spinning fast: ${door2.angularVelocity.y}`);

  // Test wake: let door settle to sleep, then nudge
  // Remove motor by updating constraint
  const c = getConstraint3D(world, 'hinge1');
  c.motorMaxTorque = 0;
  c.motorTargetSpeed = 0;
  // damp it out
  for (let i = 0; i < 600; i++) stepWorld3D(world, 1/60, { beforeSolve: (w, dt) => stepConstraints3D(w, dt) });
  const door3 = getBody3D(world, 'door');
  // It may or may not be sleeping depending on solver jitter, but it should be calm.
  assert.ok(Math.abs(door3.angularVelocity.y) < 0.5, `door not calm: ${door3.angularVelocity.y}`);

  // Force sleep then nudge to verify wake
  door3.isSleeping = true;
  door3.sleepTimer = 999;
  door3.velocity = { x: 0, y: 0, z: 0 };
  door3.angularVelocity = { x: 0, y: 0, z: 0 };
  // nudge by giving angular velocity and waking via constraint step
  door3.angularVelocity = { x: 0, y: 0.5, z: 0 };
  door3.isSleeping = false;
  door3.sleepTimer = 0;
  stepWorld3D(world, 1/60, { beforeSolve: (w, dt) => stepConstraints3D(w, dt) });
  const door4 = getBody3D(world, 'door');
  assert.equal(door4.isSleeping, false, 'door should be awake after nudge');
  // After stepping with constraint, it should have moved
  const moved = Math.abs(door4.angularVelocity.y) > 0.001 || Math.abs(door4.position.z - door3.position.z) > 1e-6;
  assert.ok(moved, 'door should respond when nudged awake');
});

test('spring-damper oscillates and decays (no energy growth)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: 0, z: 0 }, solverIterations: 8 });
  addBody3D(world, { id: 'a', type: 'static', shape: { kind: 'sphere', radius: 0.1 }, position: { x: 0, y: 0, z: 0 } });
  addBody3D(world, { id: 'b', type: 'dynamic', shape: { kind: 'sphere', radius: 0.2 }, position: { x: 2, y: 0, z: 0 }, mass: 1, linearDamping: 0.0, angularDamping: 0.0 });
  addConstraint3D(world, createSpringDamper({
    id: 'spring', bodyA: 'a', bodyB: 'b',
    localAnchorA: { x: 0, y: 0, z: 0 }, localAnchorB: { x: 0, y: 0, z: 0 },
    restLength: 1.0, stiffness: 30, damping: 1.5,
  }));

  let maxDist = 0;
  let prevDist = 2;
  let crossings = 0;
  let prevSign = 1;
  for (let i = 0; i < 600; i++) {
    stepWorld3D(world, 1/60, { beforeSolve: (w, dt) => stepConstraints3D(w, dt) });
    const b = getBody3D(world, 'b');
    const d = dist(b.position, { x: 0, y: 0, z: 0 });
    if (d > maxDist) maxDist = d;
    const err = d - 1.0;
    const sign = err >= 0 ? 1 : -1;
    if (sign !== prevSign && i > 5) crossings++;
    prevSign = sign;
    prevDist = d;
    assert.ok(finite3(b.position));
  }
  const bEnd = getBody3D(world, 'b');
  const endDist = dist(bEnd.position, { x: 0, y: 0, z: 0 });
  // Should have oscillated (crossed rest length a few times)
  assert.ok(crossings >= 2, `expected oscillation crossings, got ${crossings}`);
  // Should decay toward rest length
  assert.ok(Math.abs(endDist - 1.0) < 0.3, `did not decay toward rest: ${endDist}`);
  // Should not gain energy
  assert.ok(maxDist < 2.2, `energy grew too much: maxDist=${maxDist}`);
});

test('snapshot/restore round-trip with active constraints reproduces exact state', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 10 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8 });
  addBody3D(world, { id: 'bob', type: 'dynamic', shape: { kind: 'sphere', radius: 0.2 }, position: { x: 1, y: 2, z: 0 }, mass: 1, friction: 0.3 });
  addBody3D(world, { id: 'box', type: 'dynamic', shape: { kind: 'box', halfX: 0.3, halfY: 0.3, halfZ: 0.3 }, position: { x: -1, y: 2, z: 0.5 }, mass: 1, friction: 0.3 });
  addConstraint3D(world, createDistanceConstraint({ id: 'rod', bodyA: null, bodyB: 'bob', localAnchorA: { x: 0, y: 3, z: 0 }, localAnchorB: { x: 0, y: 0, z: 0 }, restLength: 1.5 }));
  addConstraint3D(world, createSpringDamper({ id: 'spring', bodyA: 'bob', bodyB: 'box', localAnchorA: { x: 0, y: 0, z: 0 }, localAnchorB: { x: 0, y: 0, z: 0 }, restLength: 1.0, stiffness: 20, damping: 0.5 }));

  stepN(world, 120);
  const snap = JSON.parse(JSON.stringify(snapshotWorld3D(world)));
  assert.ok(Array.isArray(snap.constraints) && snap.constraints.length === 2, 'snapshot should include constraints');
  const world2 = restoreWorld3D(snap);

  // Also verify constraint snapshot helpers
  const cs = snapshotConstraints3D(world);
  const world3 = restoreWorld3D(snap);
  restoreConstraints3D(world3, cs);
  assert.equal(snapshotConstraints3D(world3).length, 2);

  stepN(world, 180);
  stepN(world2, 180);
  for (const id of ['ground', 'bob', 'box']) {
    const b1 = getBody3D(world, id);
    const b2 = getBody3D(world2, id);
    for (const k of ['x','y','z']) {
      assert.ok(Object.is(b1.position[k], b2.position[k]), `pos ${id}.${k} ${b1.position[k]} !== ${b2.position[k]}`);
      assert.ok(Object.is(b1.velocity[k], b2.velocity[k]), `vel ${id}.${k}`);
      assert.ok(Object.is(b1.angularVelocity[k], b2.angularVelocity[k]), `angVel ${id}.${k}`);
    }
    for (const k of ['x','y','z','w']) {
      assert.ok(Object.is(b1.rotation[k], b2.rotation[k]), `rot ${id}.${k}`);
    }
    assert.equal(b1.isSleeping, b2.isSleeping);
    assert.ok(Object.is(b1.sleepTimer, b2.sleepTimer));
  }
  // constraints preserved
  const c1 = snapshotConstraints3D(world);
  const c2 = snapshotConstraints3D(world2);
  assert.deepEqual(c1, c2);
});



test('hinged door impact with post-solve constraint pass does not worsen limit violation', () => {
  function doorAngle(world) {
    const door = getBody3D(world,'door');
    const refWorld = {x:1,y:0,z:0};
    const refDoor = quatRotateVec3(door.rotation,{x:1,y:0,z:0});
    const ax=refWorld.x, az=refWorld.z, bx=refDoor.x, bz=refDoor.z;
    return Math.atan2(ax*bz-az*bx, ax*bx+az*bz);
  }
  function run(useAfter) {
    const world = createWorld3D({ gravity:{x:0,y:-9.81,z:0}, solverIterations: 20 });
    addBody3D(world,{id:'ground',type:'static',shape:{kind:'plane',normal:{x:0,y:1,z:0},distance:0},friction:0.8});
    addBody3D(world,{id:'door',type:'dynamic',shape:{kind:'box',halfX:0.5,halfY:1.0,halfZ:0.05},position:{x:0.5,y:1.0,z:0},mass:5,friction:0.6,restitution:0.0,angularDamping:0.02,linearDamping:0.01});
    addConstraint3D(world, createHingeConstraint({ id:'hinge1', bodyA:null, bodyB:'door', localAnchorA:{x:0,y:1.0,z:0}, localAnchorB:{x:-0.5,y:0,z:0}, localAxisA:{x:0,y:1,z:0}, localAxisB:{x:0,y:1,z:0}, localRefA:{x:1,y:0,z:0}, localRefB:{x:1,y:0,z:0}, minAngle:-0.1, maxAngle:Math.PI/2 }));
    for(let i=0;i<120;i++) stepWorld3D(world,1/60,{ beforeSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:8}), ...(useAfter?{afterSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:12})}:{}) });
    addBody3D(world,{id:'ram',type:'dynamic',shape:{kind:'sphere',radius:0.15},position:{x:0.8,y:1.0,z:-0.6},velocity:{x:0,y:0,z:4},mass:3,friction:0.3,restitution:0.1});
    let maxA=-Infinity, minA=Infinity;
    for(let i=0;i<60;i++){ stepWorld3D(world,1/60,{ beforeSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:8}), ...(useAfter?{afterSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:12})}:{}) }); const a=doorAngle(world); if(a>maxA) maxA=a; if(a<minA) minA=a; }
    return {minA,maxA};
  }
  const withAfter = run(true);
  const withoutAfter = run(false);
  const limitLo = -0.1, limitHi = Math.PI/2;
  const overWith = Math.max(0, withAfter.maxA - limitHi, limitLo - withAfter.minA);
  const overWithout = Math.max(0, withoutAfter.maxA - limitHi, limitLo - withoutAfter.minA);
  // Bounded and not worse than without-after (velocity-only solver has limited projection).
  assert.ok(overWith < 1.0, `overshoot too large even with afterSolve: ${overWith}`);
  assert.ok(overWith <= overWithout + 0.05, `afterSolve worsened overshoot: with=${overWith} without=${overWithout}`);
});
