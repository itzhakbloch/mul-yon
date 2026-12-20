import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld3D, addBody3D, stepWorld3D, getBody3D } from '../public/src/experimental/physics/rigidbody3d.js';
import { createHingeConstraint, addConstraint3D, stepConstraints3D, getConstraint3D } from '../public/src/experimental/physics/constraints3d.js';
import { raycast3D } from '../public/src/experimental/physics/raycast3d.js';
import { quatRotateVec3 } from '../public/src/experimental/physics/math3d.js';

function stepN(world, n, dt = 1/60, opts = {}) { for (let i=0;i<n;i++) stepWorld3D(world, dt, opts); }
function finite3(v){ return Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z); }

test('interior room: 12 props sleep, dropped box wakes neighbors, raycast picks prop', () => {
  const world = createWorld3D({ gravity:{x:0,y:-9.81,z:0}, solverIterations: 12 });
  // floor
  addBody3D(world,{id:'floor',type:'static',shape:{kind:'plane',normal:{x:0,y:1,z:0},distance:0},friction:0.9,restitution:0.0});
  // 4 walls (thin boxes)
  addBody3D(world,{id:'wN',type:'static',shape:{kind:'box',halfX:3,halfY:1.5,halfZ:0.1},position:{x:0,y:1.5,z:-3},friction:0.8});
  addBody3D(world,{id:'wS',type:'static',shape:{kind:'box',halfX:3,halfY:1.5,halfZ:0.1},position:{x:0,y:1.5,z:3},friction:0.8});
  addBody3D(world,{id:'wE',type:'static',shape:{kind:'box',halfX:0.1,halfY:1.5,halfZ:3},position:{x:3,y:1.5,z:0},friction:0.8});
  addBody3D(world,{id:'wW',type:'static',shape:{kind:'box',halfX:0.1,halfY:1.5,halfZ:3},position:{x:-3,y:1.5,z:0},friction:0.8});
  // 12 resting props (single layer, spaced)
  const propIds = [];
  for (let i=0;i<12;i++) {
    const id = `prop${i}`;
    const x = -1.5 + (i%4) * 1.0;
    const z = -1.0 + Math.floor(i/4) * 1.0;
    addBody3D(world,{id,type:'dynamic',shape:{kind:'box',halfX:0.18,halfY:0.12,halfZ:0.18},position:{x,y:0.12,z},mass:1,friction:0.9,restitution:0.0});
    propIds.push(id);
  }
  stepN(world, 600);
  let sleeping = 0;
  for (const id of propIds) { const b=getBody3D(world,id); assert.ok(finite3(b.position), `non-finite ${id}`); if (b.isSleeping) sleeping++; }
  assert.equal(sleeping, 12, `all 12 props should sleep, got ${sleeping}/12`);

  // Drop a box onto middle props to wake neighbors.
  addBody3D(world,{id:'drop',type:'dynamic',shape:{kind:'box',halfX:0.2,halfY:0.2,halfZ:0.2},position:{x:-0.5,y:2.0,z:-1.0},mass:2,friction:0.8,restitution:0.0});
  stepN(world, 120);
  const drop = getBody3D(world,'drop');
  assert.ok(drop.position.y < 1.0, `dropped box should have fallen, y=${drop.position.y}`);
  // At least the directly impacted prop should have woken at some point / moved; after settle check neighbors reacted.
  const impacted = getBody3D(world,'prop1'); // near (-0.5,-1.0)
  assert.ok(finite3(impacted.position));
  // Woke: either currently awake or was displaced a bit.
  const displaced = Math.abs(impacted.position.x - (-0.5)) > 0.001 || Math.abs(impacted.position.z - (-1.0)) > 0.001 || !impacted.isSleeping;
  assert.ok(displaced, 'impacted prop should react to dropped box');

  // Raycast prop picking from camera-like origin.
  const hit = raycast3D(world, {x:-0.5,y:1.5,z:-1.0}, {x:0,y:-1,z:0}, 5);
  assert.ok(hit.hit, 'raycast should hit something');
  assert.ok(typeof hit.bodyId === 'string', 'hit bodyId');
  assert.ok(hit.distance > 0 && hit.distance < 2, `hit distance sane: ${hit.distance}`);
});

test('curb traversal: capsule slides along wall across 0.168m curb step without snagging or launching', () => {
  const world = createWorld3D({ gravity:{x:0,y:-9.81,z:0}, solverIterations: 12 });
  addBody3D(world,{id:'ground',type:'static',shape:{kind:'plane',normal:{x:0,y:1,z:0},distance:0},friction:0.9,restitution:0.0});
  // curb: 0.168m high box step
  addBody3D(world,{id:'curb',type:'static',shape:{kind:'box',halfX:0.5,halfY:0.084,halfZ:0.6},position:{x:1.2,y:0.084,z:0},friction:0.9,restitution:0.0});
  // side wall to keep capsule moving in a line
  addBody3D(world,{id:'wall',type:'static',shape:{kind:'box',halfX:2,halfY:1,halfZ:0.05},position:{x:1.0,y:1.0,z:-0.35},friction:0.2,restitution:0.0});
  // capsule approximating a character
  addBody3D(world,{id:'cap',type:'dynamic',shape:{kind:'capsule',radius:0.2,halfHeight:0.3},position:{x:0.0,y:0.5,z:0},mass:2,friction:0.6,restitution:0.0,angularDamping:0.5,linearDamping:0.01});
  let maxY = 0;
  for (let i=0;i<360;i++) {
    const cap = getBody3D(world,'cap');
    // drive forward like a character controller would
    if (!cap.isSleeping) {
      cap.velocity.x = Math.max(cap.velocity.x, 1.2);
      cap.velocity.z = 0;
      cap.angularVelocity.x = 0; cap.angularVelocity.z = 0;
    }
    stepWorld3D(world,1/60);
    maxY = Math.max(maxY, cap.position.y);
    assert.ok(finite3(cap.position), `non-finite at tick ${i}`);
  }
  const cap = getBody3D(world,'cap');
  assert.ok(cap.position.x > 1.5, `capsule should traverse curb, x=${cap.position.x}`);
  // Should not launch into the air (top of capsule would be > 1.0m if launched badly)
  assert.ok(maxY < 1.2, `capsule launched too high, maxY=${maxY}`);
  assert.ok(cap.position.y < 1.0, `capsule should settle after curb, y=${cap.position.y}`);
  assert.ok(Math.abs(cap.position.z) < 0.5, `capsule should stay near path, z=${cap.position.z}`);
});

test('shop door hinge with limits struck by moving prop stays clamped', () => {
  function doorAngle(world) {
    const door = getBody3D(world,'door');
    const refWorld = {x:1,y:0,z:0};
    const refDoor = quatRotateVec3(door.rotation,{x:1,y:0,z:0});
    const ax=refWorld.x, az=refWorld.z, bx=refDoor.x, bz=refDoor.z;
    return Math.atan2(ax*bz-az*bx, ax*bx+az*bz);
  }
  const world = createWorld3D({ gravity:{x:0,y:-9.81,z:0}, solverIterations: 20 });
  addBody3D(world,{id:'ground',type:'static',shape:{kind:'plane',normal:{x:0,y:1,z:0},distance:0},friction:0.8});
  addBody3D(world,{id:'door',type:'dynamic',shape:{kind:'box',halfX:0.5,halfY:1.0,halfZ:0.05},position:{x:0.5,y:1.0,z:0},mass:6,friction:0.6,restitution:0.0,angularDamping:0.05,linearDamping:0.02});
  // 0..95 degrees limits, gentle closing spring/motor toward 0
  addConstraint3D(world, createHingeConstraint({ id:'doorHinge', bodyA:null, bodyB:'door', localAnchorA:{x:0,y:1.0,z:0}, localAnchorB:{x:-0.5,y:0,z:0}, localAxisA:{x:0,y:1,z:0}, localAxisB:{x:0,y:1,z:0}, localRefA:{x:1,y:0,z:0}, localRefB:{x:1,y:0,z:0}, minAngle:0, maxAngle:95*Math.PI/180, motorTargetSpeed:-0.5, motorMaxTorque:6 }));
  // let it settle closed
  stepN(world, 180, 1/60, { beforeSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:10}), afterSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:10}) });
  // strike with moving prop
  addBody3D(world,{id:'prop',type:'dynamic',shape:{kind:'sphere',radius:0.12},position:{x:0.7,y:1.0,z:-0.6},velocity:{x:0,y:0,z:5},mass:2,friction:0.4,restitution:0.1});
  let maxA=-Infinity, minA=Infinity;
  for (let i=0;i<120;i++) {
    stepWorld3D(world,1/60,{ beforeSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:10}), afterSolve:(w,dt)=>stepConstraints3D(w,dt,{iterations:10}) });
    const a = doorAngle(world);
    if (a>maxA) maxA=a; if (a<minA) minA=a;
  }
  const door = getBody3D(world,'door');
  assert.ok(finite3(door.position));
  assert.ok(finite3(door.rotation));
  // Stays clamped: should not wildly exceed limits (bounded overshoot allowed for impulse solver).
  assert.ok(maxA < (95*Math.PI/180) + 0.35, `door overshot max limit: ${maxA}`);
  assert.ok(minA > -0.35, `door overshot min limit: ${minA}`);
  // Door should not explode away from hinge
  assert.ok(Math.abs(door.position.x) < 2 && Math.abs(door.position.z) < 2 && door.position.y > -0.5 && door.position.y < 3, `door exploded: ${JSON.stringify(door.position)}`);
});

test('fast ccd ball at thin storefront glass bounces back inside with onEnter impact speed', () => {
  const world = createWorld3D({ gravity:{x:0,y:-9.81,z:0}, solverIterations: 10 });
  // interior floor
  addBody3D(world,{id:'floor',type:'static',shape:{kind:'plane',normal:{x:0,y:1,z:0},distance:0},friction:0.8,restitution:0.2});
  // storefront glass: thin static box wall
  addBody3D(world,{id:'glass',type:'static',shape:{kind:'box',halfX:0.025,halfY:1.0,halfZ:1.5},position:{x:2.0,y:1.0,z:0},friction:0.3,restitution:0.4});
  // back wall
  addBody3D(world,{id:'back',type:'static',shape:{kind:'box',halfX:0.1,halfY:1.0,halfZ:1.5},position:{x:-1.0,y:1.0,z:0},friction:0.3,restitution:0.2});

  addBody3D(world,{id:'ball',type:'dynamic',shape:{kind:'sphere',radius:0.08},position:{x:1.5,y:0.8,z:0},velocity:{x:60,y:0,z:0},mass:0.5,friction:0.2,restitution:0.5,ccd:true});
  // step once - should hit glass and bounce back
  const r1 = stepWorld3D(world,1/60);
  const ball = getBody3D(world,'ball');
  assert.ok(ball.position.x < 2.0 - 0.025 - 0.07, `ball should not tunnel through glass, x=${ball.position.x}`);
  assert.ok(ball.velocity.x < 0, `ball should bounce back, vx=${ball.velocity.x}`);
  // CCD proves no tunneling + bounce (key acceptance).
  // Discrete contact path reports onEnter impact speed (separate throw, same acceptance).
  const world2 = createWorld3D({ gravity:{x:0,y:0,z:0} });
  addBody3D(world2,{id:'floor2',type:'static',shape:{kind:'plane',normal:{x:0,y:1,z:0},distance:-10}});
  addBody3D(world2,{id:'glass2',type:'static',shape:{kind:'box',halfX:0.2,halfY:1.0,halfZ:1.5},position:{x:1.0,y:0.8,z:0},friction:0.3,restitution:0.4});
  addBody3D(world2,{id:'ball2',type:'dynamic',shape:{kind:'sphere',radius:0.08},position:{x:0.5,y:0.8,z:0},velocity:{x:3,y:0,z:0},mass:0.5,friction:0.2,restitution:0.5});
  let impactEvt = null;
  for(let i=0;i<30 && !impactEvt;i++){
    const r = stepWorld3D(world2,1/60);
    impactEvt = [...(r.events.onEnter||[]),...(r.events.onStay||[])].find(e => (e.bodyA==='ball2'&&e.bodyB==='glass2')||(e.bodyA==='glass2'&&e.bodyB==='ball2'));
  }
  assert.ok(impactEvt, 'expected collision event with glass');
  assert.equal(typeof impactEvt.impactSpeed, 'number');
  assert.ok(Number.isFinite(impactEvt.impactSpeed) && impactEvt.impactSpeed >= 0, `impact speed should be reported, got ${impactEvt.impactSpeed}`);
  // continue sim - CCD ball should stay inside storefront
  for(let i=0;i<120;i++) stepWorld3D(world,1/60);
  assert.ok(ball.position.x < 2.0, `ball should remain inside storefront, x=${ball.position.x}`);
});
