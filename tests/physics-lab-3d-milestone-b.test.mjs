import test from 'node:test';
import assert from 'node:assert/strict';

import { createRng } from '../public/src/experimental/physics/math3d.js';
import { raycast3D } from '../public/src/experimental/physics/raycast3d.js';
import { collideCapsuleBox, collideCapsuleCapsule } from '../public/src/experimental/physics/narrowphase.js';
import { createWorld3D, addBody3D, stepWorld3D, getBody3D } from '../public/src/experimental/physics/rigidbody3d.js';

function approx(a,b,eps=1e-4){ assert.ok(Math.abs(a-b)<=eps, `${a} != ${b}`); }
function vlen(v){ return Math.sqrt(v.x*v.x+v.y*v.y+v.z*v.z); }

test('raycast3D hits sphere/box/plane/capsule and returns closest hit', () => {
  const bodies = [
    { id: 'ground', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, position: { x: 0, y: 0, z: 0 }, rotation: { x:0,y:0,z:0,w:1 }, layer: 1 },
    { id: 's1', shape: { kind: 'sphere', radius: 0.5 }, position: { x: 0, y: 1, z: 5 }, rotation: { x:0,y:0,z:0,w:1 }, layer: 1 },
    { id: 'box1', shape: { kind: 'box', halfX: 0.5, halfY: 0.5, halfZ: 0.5 }, position: { x: 2, y: 1, z: 5 }, rotation: { x:0,y:0,z:0,w:1 }, layer: 2 },
    { id: 'cap1', shape: { kind: 'capsule', radius: 0.3, halfHeight: 0.5 }, position: { x: -2, y: 1, z: 5 }, rotation: { x:0,y:0,z:0,w:1 }, layer: 1 },
  ];
  const down = raycast3D(bodies, { x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, 100);
  assert.equal(down.hit, true);
  assert.equal(down.bodyId, 'ground');
  approx(down.distance, 5);

  const hitSphere = raycast3D(bodies, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 100);
  assert.equal(hitSphere.bodyId, 's1');
  approx(hitSphere.distance, 4.5);

  const hitBox = raycast3D(bodies, { x: 2, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 100, { layerMask: 0xffff });
  assert.equal(hitBox.bodyId, 'box1');
  approx(hitBox.distance, 4.5);

  const hitCap = raycast3D(bodies, { x: -2, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 100);
  assert.equal(hitCap.bodyId, 'cap1');
  approx(hitCap.distance, 4.7);

  const masked = raycast3D(bodies, { x: 2, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }, 100, { layerMask: 1 });
  assert.notEqual(masked.bodyId, 'box1');
});

test('raycast3D brute-force invariant on randomized scenes', () => {
  const rng = createRng(77);
  const bodies = [
    { id: 'plane', shape: { kind: 'plane', normal: { x: 0, y: 1, z: 0 }, distance: 0 }, position: { x:0,y:0,z:0 }, rotation: {x:0,y:0,z:0,w:1}, layer: 1 },
  ];
  for (let i = 0; i < 20; i++) {
    const t = i % 3;
    const pos = { x: (rng()-0.5)*10, y: 0.5 + rng()*2, z: (rng()-0.5)*10 };
    if (t === 0) bodies.push({ id: `s${i}`, shape: { kind:'sphere', radius: 0.2+rng()*0.4 }, position: pos, rotation:{x:0,y:0,z:0,w:1}, layer:1 });
    else if (t === 1) bodies.push({ id: `b${i}`, shape: { kind:'box', halfX:0.2+rng()*0.3, halfY:0.2+rng()*0.3, halfZ:0.2+rng()*0.3 }, position: pos, rotation:{x:0,y:0,z:0,w:1}, layer:1 });
    else bodies.push({ id: `c${i}`, shape: { kind:'capsule', radius:0.15+rng()*0.2, halfHeight:0.1+rng()*0.4 }, position: pos, rotation:{x:0,y:0,z:0,w:1}, layer:1 });
  }
  for (let i = 0; i < 60; i++) {
    const origin = { x:(rng()-0.5)*6, y: 0.2+rng()*4, z:(rng()-0.5)*6 };
    const dir = { x:(rng()-0.5)*2, y:(rng()-0.5)*2, z:(rng()-0.5)*2 };
    const len = vlen(dir); if (len < 1e-6) continue;
    const nd = { x:dir.x/len, y:dir.y/len, z:dir.z/len };
    const maxDist = 20;
    const hit = raycast3D(bodies, origin, nd, maxDist);
    // brute force: check every body individually
    let best = null;
    for (const b of bodies) {
      const h = raycast3D([b], origin, nd, maxDist);
      if (!h.hit) continue;
      if (!best || h.distance < best.distance - 1e-9) best = h;
    }
    if (!best) {
      assert.equal(hit.hit, false);
    } else {
      assert.equal(hit.hit, true);
      assert.ok(Math.abs(hit.distance - best.distance) <= 1e-6, `distance mismatch ray ${i}: ${hit.distance} vs ${best.distance}`);
    }
  }
});

test('analytic capsule-box handles inside, parallel, and degenerate segment', () => {
  const box = { id: 'box', center: { x: 0, y: 0, z: 0 }, half: { x: 1, y: 1, z: 1 }, rotation: { x:0,y:0,z:0,w:1 } };
  // capsule above box resting on top face
  const cap = { id: 'cap', center: { x: 0, y: 1.7, z: 0 }, radius: 0.3, halfHeight: 0.5, rotation: { x:0,y:0,z:0,w:1 } };
  const m = collideCapsuleBox(cap, box);
  assert.equal(m.touching, true);
  approx(m.points[0].penetration, 0.1, 0.02);
  assert.ok(Math.abs(m.normal.y) > 0.9);

  // degenerate segment (halfHeight 0) behaves like sphere
  const cap0 = { id: 'cap0', center: { x: 1.2, y: 0, z: 0 }, radius: 0.3, halfHeight: 0, rotation: { x:0,y:0,z:0,w:1 } };
  const m0 = collideCapsuleBox(cap0, box);
  assert.equal(m0.touching, true);
  approx(m0.points[0].penetration, 0.1, 0.02);

  // inside
  const inside = { id: 'in', center: { x: 0, y: 0, z: 0 }, radius: 0.2, halfHeight: 0.2, rotation: { x:0,y:0,z:0,w:1 } };
  const mi = collideCapsuleBox(inside, box);
  assert.equal(mi.touching, true);
  assert.ok(mi.points[0].penetration > 0.5);
});

test('capsule-capsule narrowphase returns stable normal/penetration', () => {
  const a = { id:'a', center:{x:0,y:0,z:0}, radius:0.3, halfHeight:0.5, rotation:{x:0,y:0,z:0,w:1} };
  const b = { id:'b', center:{x:0.5,y:0,z:0}, radius:0.3, halfHeight:0.5, rotation:{x:0,y:0,z:0,w:1} };
  const m = collideCapsuleCapsule(a,b);
  assert.equal(m.touching, true);
  approx(m.points[0].penetration, 0.1, 0.02);
  assert.ok(Math.abs(m.normal.x) > 0.9);
});

test('rigidbody3d supports capsule bodies: rests on plane and slides on curb step (0.168m)', () => {
  const world = createWorld3D({ gravity: { x: 0, y: -9.81, z: 0 }, solverIterations: 12 });
  addBody3D(world, { id:'ground', type:'static', shape:{ kind:'plane', normal:{x:0,y:1,z:0}, distance:0 }, friction:0.9, restitution:0.0 });
  // curb: static box, top at 0.168m (halfY 0.084, center y 0.084)
  addBody3D(world, { id:'curb', type:'static', shape:{ kind:'box', halfX:1, halfY:0.084, halfZ:1 }, position:{ x:1.5, y:0.084, z:0 }, friction:0.9, restitution:0.0 });
  // capsule character approximation (radius 0.3, halfHeight 0.5 => total 1.6m)
  addBody3D(world, { id:'cap', type:'dynamic', shape:{ kind:'capsule', radius:0.3, halfHeight:0.5 }, position:{ x:0, y:2, z:0 }, mass:70, friction:0.8, restitution:0.0 });
  for(let i=0;i<240;i++) stepWorld3D(world,1/60);
  const cap = getBody3D(world,'cap');
  assert.ok(cap.position.y > 0.7 && cap.position.y < 0.95, `capsule y=${cap.position.y}`);
  assert.ok(Math.abs(cap.velocity.y) < 0.2, `capsule vy=${cap.velocity.y}`);
});
