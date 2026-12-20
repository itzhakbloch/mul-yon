import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng } from '../public/src/experimental/physics/math3d.js';
import { createWorld3D, addBody3D, stepWorld3D, getBody3D, snapshotWorld3D, restoreWorld3D } from '../public/src/experimental/physics/rigidbody3d.js';

function stepN(world, n, dt = 1 / 60) {
  for (let i = 0; i < n; i++) stepWorld3D(world, dt);
}

function finite(v) { return Number.isFinite(v) && Math.abs(v) < 1e6; }

test('6-box vertical stack settles and sleeps with limited drift', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 20 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8, restitution: 0.0 });
  for (let i = 0; i < 6; i++) {
    addBody3D(world, {
      id: `box${i}`,
      type: 'dynamic',
      shape: { kind: 'box', halfX: 0.3, halfY: 0.25, halfZ: 0.3 },
      position: { x: 0, y: 0.25 + i * 0.5 + 0.01 * i, z: 0 },
      mass: 1,
      friction: 0.8,
      restitution: 0.0,
    });
  }
  stepN(world, 900);
  for (let i = 0; i < 6; i++) {
    const b = getBody3D(world, `box${i}`);
    assert.ok(finite(b.position.x) && finite(b.position.y) && finite(b.position.z), `non-finite ${i}`);
    assert.ok(Math.abs(b.position.x) < 0.25, `drift x box${i}: ${b.position.x}`);
    assert.ok(Math.abs(b.position.z) < 0.25, `drift z box${i}: ${b.position.z}`);
    assert.ok(b.position.y > -0.1, `fell through floor box${i}: ${b.position.y}`);
    assert.ok(b.position.y < 0.25 + i * 0.5 + 0.35, `too high box${i}: ${b.position.y}`);
  }
  const top = getBody3D(world, 'box5');
  assert.ok(Math.abs(top.velocity.y) < 0.2, `top vy=${top.velocity.y}`);
});

test('10-box vertical stack stays bounded (no explosion/NaN)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 24 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.9, restitution: 0.0 });
  for (let i = 0; i < 10; i++) {
    addBody3D(world, {
      id: `b${i}`,
      type: 'dynamic',
      shape: { kind: 'box', halfX: 0.3, halfY: 0.2, halfZ: 0.3 },
      position: { x: 0, y: 0.2 + i * 0.4 + 0.005 * i, z: 0 },
      mass: 1,
      friction: 0.9,
      restitution: 0.0,
    });
  }
  stepN(world, 1200);
  for (let i = 0; i < 10; i++) {
    const b = getBody3D(world, `b${i}`);
    assert.ok(finite(b.position.x) && finite(b.position.y) && finite(b.position.z), `NaN/inf box ${i}`);
    assert.ok(Math.abs(b.position.x) < 0.6, `x drift ${i}: ${b.position.x}`);
    assert.ok(Math.abs(b.position.z) < 0.6, `z drift ${i}: ${b.position.z}`);
    assert.ok(b.position.y > -0.2 && b.position.y < 5.0, `y out of range ${i}: ${b.position.y}`);
  }
});

test('30+ mixed bodies settle on plane with zero NaN/Infinity', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 12 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8, restitution: 0.05 });
  const rng = createRng(2026);
  for (let i = 0; i < 36; i++) {
    const isBox = i % 2 === 0;
    const x = (rng() - 0.5) * 2.0;
    const z = (rng() - 0.5) * 2.0;
    const y = 1 + i * 0.35;
    addBody3D(world, {
      id: `d${i}`,
      type: 'dynamic',
      shape: isBox ? { kind: 'box', halfX: 0.2 + rng() * 0.1, halfY: 0.2 + rng() * 0.1, halfZ: 0.2 + rng() * 0.1 } : { kind: 'sphere', radius: 0.2 + rng() * 0.1 },
      position: { x, y, z },
      velocity: { x: (rng() - 0.5) * 0.5, y: 0, z: (rng() - 0.5) * 0.5 },
      mass: 1,
      friction: 0.7,
      restitution: 0.1,
    });
  }
  stepN(world, 900);
  for (let i = 0; i < 36; i++) {
    const b = getBody3D(world, `d${i}`);
    assert.ok(finite(b.position.x) && finite(b.position.y) && finite(b.position.z), `non-finite pos ${i}`);
    assert.ok(finite(b.velocity.x) && finite(b.velocity.y) && finite(b.velocity.z), `non-finite vel ${i}`);
    assert.ok(Math.abs(b.position.y) < 20, `escaped ${i}: ${b.position.y}`);
  }
});

test('friction ramp: low friction slides, high friction holds', () => {
  function run(mu) {
    const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 16 });
    // tilted ramp approximated by a rotated static box
    // simpler: use a plane tilted? our plane is infinite and fixed; instead use gravity component test via a sliding block on a mild slope proxy.
    // Use a static box rotated slightly as ramp.
    const angle = 0.25; // ~14 degrees
    // Ramp: big static box rotated around Z
    const cos = Math.cos(angle), sin = Math.sin(angle);
    // quaternion for rotation around Z by angle
    const q = { x: 0, y: 0, z: Math.sin(angle / 2), w: Math.cos(angle / 2) };
    addBody3D(world, { id: 'ramp', type: 'static', shape: { kind: 'box', halfX: 5, halfY: 0.2, halfZ: 2 }, position: { x: 0, y: 0, z: 0 }, rotation: q, friction: mu, restitution: 0.0 });
    // block on ramp
    // place above ramp surface: compute a point on ramp top
    const up = { x: -sin, y: cos, z: 0 }; // local up rotated
    const pos = { x: up.x * (0.2 + 0.25 + 0.05), y: up.y * (0.2 + 0.25 + 0.05), z: 0 };
    addBody3D(world, { id: 'block', type: 'dynamic', shape: { kind: 'box', halfX: 0.25, halfY: 0.25, halfZ: 0.25 }, position: pos, mass: 1, friction: mu, restitution: 0.0 });
    stepN(world, 240);
    return getBody3D(world, 'block');
  }
  const low = run(0.05);
  const high = run(1.0);
  // low friction should slide down the ramp (move in -x and/or down)
  assert.ok(Math.abs(low.position.x) > 0.2 || low.position.y < -0.2, `low friction should slide: x=${low.position.x} y=${low.position.y}`);
  // high friction should hold (small movement)
  assert.ok(Math.abs(high.position.x) < 0.6, `high friction should hold: x=${high.position.x}`);
});

test('restitution bounce is bounded and settles (no jitter)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 12 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.5, restitution: 0.5 });
  addBody3D(world, { id: 'ball', type: 'dynamic', shape: { kind: 'sphere', radius: 0.25 }, position: { x: 0, y: 2, z: 0 }, mass: 1, friction: 0.5, restitution: 0.5 });
  let maxY = 0;
  for (let i = 0; i < 1200; i++) {
    stepWorld3D(world, 1 / 60);
    const b = getBody3D(world, 'ball');
    if (b.position.y > maxY) maxY = b.position.y;
  }
  assert.ok(maxY < 2.3, `energy created maxY=${maxY}`);
  const ball = getBody3D(world, 'ball');
  assert.ok(ball.position.y < 1.0, `did not settle y=${ball.position.y}`);
  assert.ok(Math.abs(ball.velocity.y) < 0.5, `jitter vy=${ball.velocity.y}`);
});

test('1000-tick seeded chaos/fuzz: no NaN/Infinity and no cache leak', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 8 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8, restitution: 0.1 });
  const rng = createRng(1337);
  let nextId = 1;
  for (let i = 0; i < 12; i++) {
    addBody3D(world, { id: `s${nextId++}`, type: 'dynamic', shape: { kind: 'sphere', radius: 0.2 + rng() * 0.2 }, position: { x: (rng() - 0.5) * 2, y: 1 + rng() * 3, z: (rng() - 0.5) * 2 }, mass: 1, friction: 0.5, restitution: 0.2 });
  }
  for (let tick = 0; tick < 1000; tick++) {
    const dt = (tick % 50 === 0) ? 0 : (tick % 33 === 0 ? 1 / 20 : 1 / 60); // includes zero dt
    // random impulses / teleports
    if (tick % 30 === 0) {
      for (const b of world.bodies.values()) {
        if (b.isStatic) continue;
        b.velocity.x += (rng() - 0.5) * 2;
        b.velocity.z += (rng() - 0.5) * 2;
        b.isSleeping = false;
      }
    }
    if (tick % 200 === 0 && nextId < 30) {
      addBody3D(world, { id: `s${nextId++}`, type: 'dynamic', shape: { kind: 'sphere', radius: 0.2 }, position: { x: (rng() - 0.5), y: 2 + rng(), z: (rng() - 0.5) }, mass: 1, friction: 0.5, restitution: 0.2 });
    }
    if (tick % 250 === 0) {
      // teleport one body
      for (const b of world.bodies.values()) { if (!b.isStatic) { b.position.y = 3; b.velocity.y = -5; b.isSleeping = false; break; } }
    }
    stepWorld3D(world, dt);
  }
  for (const b of world.bodies.values()) {
    assert.ok(finite(b.position.x) && finite(b.position.y) && finite(b.position.z), `bad pos ${b.id}`);
    assert.ok(finite(b.velocity.x) && finite(b.velocity.y) && finite(b.velocity.z), `bad vel ${b.id}`);
    assert.ok(finite(b.angularVelocity.x) && finite(b.angularVelocity.y) && finite(b.angularVelocity.z), `bad angVel ${b.id}`);
  }
  // cache should not grow without bound (only live pairs)
  assert.ok(world.contactCache.size < 500, `cache leak? size=${world.contactCache.size}`);
});

test('snapshot/restore continuation is bit-exact (Object.is on all state fields)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 10 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8, restitution: 0.1 });
  addBody3D(world, { id: 'a', type: 'dynamic', shape: { kind: 'sphere', radius: 0.4 }, position: { x: 0, y: 2, z: 0 }, mass: 1, restitution: 0.3, friction: 0.5 });
  addBody3D(world, { id: 'b', type: 'dynamic', shape: { kind: 'box', halfX: 0.3, halfY: 0.3, halfZ: 0.3 }, position: { x: 0.1, y: 3.0, z: 0.05 }, mass: 1, restitution: 0.1, friction: 0.7 });
  stepN(world, 120);
  const snap = JSON.parse(JSON.stringify(snapshotWorld3D(world)));
  const world2 = restoreWorld3D(snap);
  stepN(world, 180);
  stepN(world2, 180);
  const ids = ['ground', 'a', 'b'];
  for (const id of ids) {
    const b1 = getBody3D(world, id);
    const b2 = getBody3D(world2, id);
    for (const k of ['x','y','z']) {
      assert.ok(Object.is(b1.position[k], b2.position[k]), `pos ${id}.${k} ${b1.position[k]} !== ${b2.position[k]}`);
      assert.ok(Object.is(b1.velocity[k], b2.velocity[k]), `vel ${id}.${k}`);
      assert.ok(Object.is(b1.angularVelocity[k], b2.angularVelocity[k]), `angVel ${id}.${k}`);
    }
    for (const k of ['x','y','z','w']) {
      assert.ok(Object.is(b1.rotation[k], b2.rotation[k]), `rot ${id}.${k} ${b1.rotation[k]} !== ${b2.rotation[k]}`);
    }
    assert.equal(b1.isSleeping, b2.isSleeping);
    assert.ok(Object.is(b1.sleepTimer, b2.sleepTimer));
    assert.ok(Object.is(b1.sleepMotion ?? 0, b2.sleepMotion ?? 0), `sleepMotion ${id}`);
  }
});
