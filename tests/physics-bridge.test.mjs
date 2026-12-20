import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  PHYSICS_ADAPTER_VERSION,
  PHYSICS_FEATURE_FLAG,
  PHYSICS_MODULE_CONTRACT,
  CURB_HEIGHT_METERS,
  extractWorldStaticColliders,
  createPhysicsAdapter,
  createPhysicsModuleDescriptor
} from '../public/src/core/physics-adapter.js';
import { createModuleRegistry } from '../public/src/module-registry.js';
import { createWorld3D, addBody3D, stepWorld3D, getBody3D } from '../public/src/experimental/physics/rigidbody3d.js';

const ROOT = process.cwd();
const ATLANTIC_PATH = path.join(ROOT, 'public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json');
const GREENPOINT_PATH = path.join(ROOT, 'public/worlds/era/1980s/nyc/brooklyn/greenpoint.json');

function loadJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

test('disabled mode (default) is a safe no-op passthrough', () => {
  const adapter = createPhysicsAdapter();
  assert.equal(adapter.isEnabled(), false);
  assert.equal(adapter.version, PHYSICS_ADAPTER_VERSION);
  assert.equal(adapter.featureFlag, PHYSICS_FEATURE_FLAG);

  const loadRes = adapter.loadWorldColliders(loadJson(ATLANTIC_PATH));
  assert.equal(loadRes.enabled, false);
  assert.equal(loadRes.loaded, 0);

  const stepRes = adapter.step(1 / 60);
  assert.equal(stepRes.enabled, false);
  assert.equal(stepRes.steps, 0);

  const ray = adapter.raycast({ x: 0, y: 2, z: 0 }, { x: 0, y: -1, z: 0 }, 10);
  assert.equal(ray.hit, false);
  assert.equal(ray.bodyId, null);

  assert.equal(adapter.createCurbStepCapsule().ok, false);
  assert.equal(adapter.createHingedDoor().ok, false);
  assert.equal(adapter.getBodyPose('missing'), null);

  const metrics = adapter.getMetrics();
  assert.equal(metrics.enabled, false);
  assert.equal(metrics.bodyCount, 0);
  assert.equal(adapter.dispose().ok, true);
});

test('module-registry descriptor stays inert while feature flag is off', () => {
  assert.equal(PHYSICS_MODULE_CONTRACT.defaultEnabled, false);
  const registry = createModuleRegistry();
  let ticks = 0;
  const fakeAdapter = {
    loadWorldColliders() { ticks += 100; },
    step() { ticks += 1; },
    dispose() { ticks += 1000; }
  };
  const descriptor = createPhysicsModuleDescriptor({ adapter: fakeAdapter });
  const reg = registry.register(descriptor);
  assert.equal(reg.ok, true);
  assert.equal(registry.isEnabled(PHYSICS_FEATURE_FLAG), false);
  registry.notifyWorldLoad({ world: { data: {} } });
  registry.tick(1 / 60, {});
  assert.equal(ticks, 0);

  registry.setFlag(PHYSICS_FEATURE_FLAG, true);
  registry.tick(1 / 60, {});
  assert.equal(ticks, 1);
  registry.disposeAll({});
  assert.equal(ticks, 1001);
});

test('loads both Brooklyn world JSONs read-only into validated static colliders with zero NaNs', () => {
  const atlantic = loadJson(ATLANTIC_PATH);
  const greenpoint = loadJson(GREENPOINT_PATH);

  const aExt = extractWorldStaticColliders(atlantic);
  const gExt = extractWorldStaticColliders(greenpoint);
  assert.equal(aExt.rejected, 0);
  assert.equal(gExt.rejected, 0);
  assert.ok(aExt.colliders.some(c => c.kind === 'ground'));
  assert.ok(aExt.colliders.some(c => c.kind === 'curb'));
  assert.ok(aExt.colliders.some(c => c.kind === 'building'));
  // Marina Diner has a doorway split -> multiple seg colliders
  assert.ok(aExt.colliders.filter(c => c.id.startsWith('building:marina-diner:seg')).length >= 2);
  // Greenpoint waterfront-pier adds pier deck collider
  assert.ok(gExt.colliders.some(c => c.kind === 'pier'));

  for (const ext of [aExt, gExt]) {
    for (const c of ext.colliders) {
      if (c.position) {
        assert.ok(Number.isFinite(c.position.x) && Number.isFinite(c.position.y) && Number.isFinite(c.position.z));
      }
      if (c.shape.kind === 'box') {
        assert.ok(c.shape.halfX > 0 && c.shape.halfY > 0 && c.shape.halfZ > 0);
        assert.ok(c.position.y - c.shape.halfY >= -1e-6, `collider ${c.id} must rest on/above ground`);
      }
    }
  }

  const adapter = createPhysicsAdapter({ enabled: true });
  const loadedA = adapter.loadWorldColliders(atlantic);
  assert.equal(loadedA.ok, true);
  assert.equal(loadedA.loaded, aExt.colliders.length);
  assert.equal(adapter.getMetrics().staticCount, aExt.colliders.length);

  // Loading Greenpoint replaces Atlantic static colliders cleanly
  const loadedG = adapter.loadWorldColliders(greenpoint);
  assert.equal(loadedG.loaded, gExt.colliders.length);
  assert.equal(adapter.getMetrics().staticCount, gExt.colliders.length);
});

test('extractWorldStaticColliders rejects malformed and degenerate extents cleanly', () => {
  const res = extractWorldStaticColliders({
    floor: { height: Number.NaN },
    buildings: [
      null,
      { id: 'bad-pos', position: [Number.NaN, 0], size: [4, 4, 4] },
      { id: 'zero-size', position: [0, 0], size: [0, 4, 4] },
      { id: 'neg-size', position: [0, 0], size: [4, -2, 4] },
      { id: 'good', position: [10, 0], size: [4, 6, 8] }
    ],
    walls: [
      { id: 'bad-wall', position: { x: 0, y: 1, z: 0 }, size: { x: 0, y: 2, z: 1 } }
    ],
    street: { width: -1, length: 10, centerZ: 0, sidewalkWidth: 1 }
  });
  assert.ok(res.rejected >= 5);
  assert.ok(res.colliders.some(c => c.id === 'building:good'));
  assert.ok(!res.colliders.some(c => c.id.includes('bad-pos') || c.id.includes('zero-size') || c.id.includes('neg-size') || c.id.includes('bad-wall')));
});

test('fixed-timestep accumulator clamps extreme dt and prevents spiral-of-death', () => {
  const adapter = createPhysicsAdapter({ enabled: true, fixedDt: 1 / 60, maxFrameDt: 0.1, maxSubsteps: 4 });
  const rExtreme = adapter.step(5.0);
  assert.equal(rExtreme.frameDt, 0.1);
  assert.equal(rExtreme.steps, 4);
  assert.ok(rExtreme.droppedTime > 0);

  const rNeg = adapter.step(-2);
  assert.equal(rNeg.steps, 0);
  const rNaN = adapter.step(Number.NaN);
  assert.equal(rNaN.steps, 0);
  const rZero = adapter.step(0);
  assert.equal(rZero.steps, 0);
  assert.equal(adapter.getMetrics().totalSteps, 4);
});

test('raycast hits loaded Brooklyn buildings and ground, misses empty sky', () => {
  const adapter = createPhysicsAdapter({ enabled: true });
  adapter.loadWorldColliders(loadJson(ATLANTIC_PATH), { includeCurbs: false });

  // Shoot east (+X) from center road toward Marina Diner (center x=9.5, z=5, size [6,11,10] -> west face x=6.5)
  const hitWall = adapter.raycast({ x: 0, y: 2, z: 6 }, { x: 1, y: 0, z: 0 }, 20);
  assert.equal(hitWall.hit, true);
  assert.ok(String(hitWall.bodyId).startsWith('building:marina-diner'));
  assert.ok(Math.abs(hitWall.point.x - 6.5) < 0.01);

  // Shoot straight down to ground plane
  const hitGround = adapter.raycast({ x: 0, y: 3, z: 0 }, { x: 0, y: -1, z: 0 }, 10);
  assert.equal(hitGround.hit, true);
  assert.equal(hitGround.bodyId, 'world:ground');
  assert.ok(Math.abs(hitGround.distance - 3) < 1e-4);

  // Shoot straight up -> miss
  const miss = adapter.raycast({ x: 0, y: 2, z: 0 }, { x: 0, y: 1, z: 0 }, 50);
  assert.equal(miss.hit, false);
});

test('curb-step capsule traverses 0.168m curb cleanly without snagging or launching', () => {
  const adapter = createPhysicsAdapter({ enabled: true, solverIterations: 12 });
  adapter.loadWorldColliders({
    floor: { height: 0 },
    walls: [
      { id: 'curb', position: { x: 1.2, y: CURB_HEIGHT_METERS / 2, z: 0 }, size: { x: 1.0, y: CURB_HEIGHT_METERS, z: 1.2 }, friction: 0.9 },
      { id: 'guide', position: { x: 1.0, y: 1.0, z: -0.35 }, size: { x: 4.0, y: 2.0, z: 0.1 }, friction: 0.2 }
    ]
  });
  const cap = adapter.createCurbStepCapsule({
    id: 'player-cap',
    position: { x: 0, y: 0.5, z: 0 },
    radius: 0.2,
    halfHeight: 0.3,
    driveVelocity: { x: 1.2, z: 0 }
  });
  assert.equal(cap.ok, true);

  let maxY = 0;
  for (let i = 0; i < 360; i++) {
    adapter.step(1 / 60);
    const pose = adapter.getBodyPose('player-cap');
    assert.ok(Number.isFinite(pose.position.x) && Number.isFinite(pose.position.y) && Number.isFinite(pose.position.z));
    if (pose.position.y > maxY) maxY = pose.position.y;
  }
  const end = adapter.getBodyPose('player-cap');
  assert.ok(end.position.x > 1.5, `capsule should cross curb, x=${end.position.x}`);
  assert.ok(maxY < 1.2, `capsule launched too high, maxY=${maxY}`);
  assert.ok(Math.abs(end.position.z) < 0.5, `capsule drifted laterally, z=${end.position.z}`);
});

test('hinged door swings under motor and impact while staying clamped to limits', () => {
  const adapter = createPhysicsAdapter({ enabled: true, solverIterations: 20 });
  adapter.loadWorldColliders({ floor: { height: 0 } });
  const door = adapter.createHingedDoor({
    id: 'shop-door',
    anchor: { x: 0, y: 1.0, z: 0 },
    minAngle: 0,
    maxAngle: (95 * Math.PI) / 180,
    motorTargetSpeed: -0.5,
    motorMaxTorque: 6
  });
  assert.equal(door.ok, true);

  for (let i = 0; i < 180; i++) adapter.step(1 / 60);

  // Strike with a fast prop
  adapter.addDynamicBody({
    id: 'striker',
    shape: { kind: 'sphere', radius: 0.12 },
    position: { x: 0.7, y: 1.0, z: -0.6 },
    velocity: { x: 0, y: 0, z: 5 },
    mass: 2,
    friction: 0.4,
    restitution: 0.1
  });

  let minA = Infinity;
  let maxA = -Infinity;
  for (let i = 0; i < 120; i++) {
    adapter.step(1 / 60);
    const a = door.getAngle();
    if (a < minA) minA = a;
    if (a > maxA) maxA = a;
  }
  assert.ok(maxA < door.maxAngle + 0.35, `door overshot max: ${maxA}`);
  assert.ok(minA > door.minAngle - 0.35, `door overshot min: ${minA}`);
});

test('CCD toggle prevents high-speed thin-wall tunneling when on and tunnels when off', () => {
  function runWithCcd(on) {
    const adapter = createPhysicsAdapter({ enabled: true, ccdEnabled: on });
    adapter.loadWorldColliders({
      floor: { height: 0 },
      walls: [{ id: 'glass', position: { x: 2.0, y: 1.0, z: 0 }, size: { x: 0.05, y: 2.0, z: 3.0 }, friction: 0.2, restitution: 0.5 }]
    });
    adapter.addDynamicBody({
      id: 'ball',
      shape: { kind: 'sphere', radius: 0.08 },
      position: { x: 1.5, y: 0.8, z: 0 },
      velocity: { x: 60, y: 0, z: 0 },
      mass: 0.5,
      restitution: 0.5
    });
    adapter.setCcdEnabled(on);
    adapter.step(1 / 60);
    return adapter.getBodyPose('ball');
  }
  const withCcd = runWithCcd(true);
  const withoutCcd = runWithCcd(false);
  assert.ok(withCcd.position.x < 1.9, `CCD should prevent tunneling, x=${withCcd.position.x}`);
  assert.ok(withCcd.velocity.x < 0, `CCD should bounce ball back, vx=${withCcd.velocity.x}`);
  assert.ok(withoutCcd.position.x > 2.05, `Without CCD ball should tunnel past thin wall, x=${withoutCcd.position.x}`);
});

test('snapshot and restore preserve bit-exact deterministic continuation', () => {
  const a1 = createPhysicsAdapter({ enabled: true });
  a1.loadWorldColliders({ floor: { height: 0 } });
  a1.addDynamicBody({ id: 'box', shape: { kind: 'box', halfX: 0.3, halfY: 0.3, halfZ: 0.3 }, position: { x: 0.1, y: 3, z: 0.05 }, mass: 1, friction: 0.7, restitution: 0.1 });
  a1.addDynamicBody({ id: 'ball', shape: { kind: 'sphere', radius: 0.25 }, position: { x: 0, y: 1.8, z: 0 }, mass: 1, friction: 0.5, restitution: 0.3 });

  for (let i = 0; i < 60; i++) a1.step(1 / 60);
  const snap = JSON.parse(JSON.stringify(a1.getSnapshot()));

  const a2 = createPhysicsAdapter({ enabled: false });
  assert.equal(a2.restoreSnapshot(snap).ok, true);
  assert.equal(a2.isEnabled(), true);

  for (let i = 0; i < 120; i++) {
    a1.step(1 / 60);
    a2.step(1 / 60);
  }
  for (const id of ['box', 'ball']) {
    const p1 = a1.getBodyPose(id);
    const p2 = a2.getBodyPose(id);
    for (const k of ['x', 'y', 'z']) {
      assert.ok(Object.is(p1.position[k], p2.position[k]), `pos ${id}.${k}`);
      assert.ok(Object.is(p1.velocity[k], p2.velocity[k]), `vel ${id}.${k}`);
      assert.ok(Object.is(p1.angularVelocity[k], p2.angularVelocity[k]), `angVel ${id}.${k}`);
    }
    for (const k of ['x', 'y', 'z', 'w']) {
      assert.ok(Object.is(p1.rotation[k], p2.rotation[k]), `rot ${id}.${k}`);
    }
    assert.equal(p1.isSleeping, p2.isSleeping);
  }
});

test('regression: 5-box vertical stack reaches full 5/5 sleep cleanly', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 20 });
  addBody3D(world, { id: 'ground', type: 'static', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, friction: 0.8, restitution: 0.0 });
  for (let i = 0; i < 5; i++) {
    addBody3D(world, {
      id: `b${i}`,
      type: 'dynamic',
      shape: { kind: 'box', halfX: 0.3, halfY: 0.25, halfZ: 0.3 },
      position: { x: 0, y: 0.25 + i * 0.5 + 0.01 * i, z: 0 },
      mass: 1,
      friction: 0.8,
      restitution: 0.0
    });
  }
  for (let t = 0; t < 600; t++) stepWorld3D(world, 1 / 60);
  let sleeping = 0;
  let maxDrift = 0;
  for (let i = 0; i < 5; i++) {
    const b = getBody3D(world, `b${i}`);
    if (b.isSleeping) sleeping += 1;
    maxDrift = Math.max(maxDrift, Math.hypot(b.position.x, b.position.z));
  }
  assert.equal(sleeping, 5, `expected 5/5 sleeping, got ${sleeping}/5`);
  assert.ok(maxDrift < 0.02, `expected tight drift < 0.02m, got ${maxDrift}`);
});

test('determinism guard: zero Math.random/Date.now/performance.now in adapter and physics kernel', () => {
  const banned = /\b(?:Math\.random|Date\.now|performance\.now)\b/;
  const stripComments = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const adapterSrc = fs.readFileSync(path.join(ROOT, 'public/src/core/physics-adapter.js'), 'utf8');
  assert.equal(banned.test(stripComments(adapterSrc)), false, 'physics-adapter.js must be deterministic');
  const kernelDir = path.join(ROOT, 'public/src/experimental/physics');
  for (const file of fs.readdirSync(kernelDir).filter(f => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(kernelDir, file), 'utf8');
    assert.equal(banned.test(stripComments(src)), false, `${file} must be deterministic`);
  }
});
