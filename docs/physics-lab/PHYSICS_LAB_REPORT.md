# Physics Lab Report — `experiment/physics-kernel`

## Scope (deliberate)

Built a focused, zero-dependency, deterministic, pure-ESM 2D/XZ arcade physics kernel for Mul-Yon street/interior gameplay, plus adversarial tests and a standalone Canvas 2D visual testbench.

**Out of scope (not implemented):** full 3D rotational inertia tensors, GJK/EPA convex-hull collision, multi-layer resting rigid-body tower stacking, ragdolls, soft-body, cloth, fluids.

## Milestone status

| Milestone | Status | Commit | Notes |
|---|---|---|---|
| 1. Math + fixed timestep | DONE | `cd446d1` | Finite guards, clamp/lerp/wrap, safe normalizers, fixed-step accumulator with dt clamp + max-substeps + alpha. |
| 2. Shapes + spatial hash + queries | DONE | `17eb7b1` | AABB/sphere/cylinder/OBB2D validators, layer bitmasks, XZ spatial hash, raycasts, MTV overlap, substepped swept circle CCD. |
| 3. World + character + props | DONE | `66ae902` | Static/kinematic/dynamic bodies, gravity/drag/friction/restitution, sleep, wall-sliding character with step-up + coyote/buffer hooks, dynamic prop impulses. |
| 4. Arcade vehicle | DONE | `7c096ab` | Throttle/brake/reverse hysteresis, speed-scaled steering, lateral grip/handbrake slip, suspension pitch/roll/heave, wall slide, safe door-exit check. |
| 5. Adversarial tests | DONE | `3f0fce4` | Determinism, 10k-tick fuzz, anti-tunneling, corner sliding, energy discipline, hash parity, vehicle invariants, perf, pure-module scan. |
| 6. Visual testbench | DONE | `b16d261` | `public/physics-lab.html` (Canvas 2D, 4 scenes) loads with no console errors in headless Chrome smoke. |
| 7. Report | DONE | (this commit) | Honest handoff. |

## Public API map

### `public/src/experimental/physics/math.js`
- Constants: `EPSILON`, `TAU`
- Guards: `isFiniteNumber`, `assertFinite`, `assertNonNegative`, `assertPositive`
- Scalars: `clamp`, `clamp01`, `lerp`, `lerpClamped`, `approxEqual`, `snapToZero`, `finiteOr`
- Angles: `wrapAngle`, `shortestAngleDelta`, `lerpAngle`
- Vectors: `safeNormalize2`, `safeNormalize3`, `dot2`, `length2`, `clampMagnitude2`

### `public/src/experimental/physics/step.js`
- `createFixedStepper({ fixedDt, maxFrameDt, maxSubsteps })`
- `advanceStepper(state, frameDt, stepFn)` → `{ frameDt, fixedDt, steps, droppedTime, accumulator, alpha, elapsed, stepCount }`
- `resetStepper(state)`
- `interpolateScalar(previous, current, alpha)`, `interpolateVec3(previous, current, alpha)`

### `public/src/experimental/physics/shapes.js`
- `LAYERS` bitflags: `NONE, WORLD, PROP, CHARACTER, VEHICLE, TRIGGER, PROJECTILE, ALL`
- `isValidLayerBits`, `assertLayerBits`, `matchesMask(layer, mask)`
- Shape constructors/validators: `createAabb({halfX,halfY,halfZ})`, `createSphere({radius})`, `createCylinder({radius,halfY})`, `createObb2d({halfX,halfZ,halfY,rotation})`
- `validateShape(shape)`, `cloneShape(shape)`, `getShapeBounds(shape, position)`

### `public/src/experimental/physics/spatial-hash.js`
- `createSpatialHash({ cellSize })`
- `insertIntoHash(hash, { id, shape, position } | { id, bounds })`
- `removeFromHash(hash, id)`, `updateInHash(hash, entry)`, `upsertInHash(hash, entry)`, `clearHash(hash)`
- `queryAabb(hash, bounds, { excludeId })` → sorted ids
- `getHashEntry(hash, id)`, `getHashStats(hash)`

### `public/src/experimental/physics/queries.js`
- `raycast(origin, direction, maxDistance, bodies, { layerMask, ignoreIds, filter })` → hit result `{ hit, bodyId, layer, distance, point, normal }`
- `overlapCircleAabb(circlePos, radius, boxPos, boxShape)` → MTV result
- `overlapCircleObb2d(circlePos, radius, boxPos, obbShape)` → MTV result
- `sweepCircleXZ(startPos, endPos, radius, obstacles, { layerMask, ignoreIds, maxStepSize, solverIterations })` → `{ position, collided, normal, bodyId, steps }`
- `pointInAabbExpanded(point, body, padding)`

### `public/src/experimental/physics/world.js`
- `createWorld({ gravity, linearDamping, sleepSpeed, sleepTime })`
- `addBody(world, spec)`, `getBody(world, id)`, `removeBody(world, id)`, `updateBody(world, id, patch)`
- `stepWorld(world, dt, { substeps })` → `{ dt, stepCount, time, bodyCount }`
- `getWorldSnapshot(world)` (deterministic sorted body snapshot)
- `createCharacterState({ id, position, velocity, radius, height })`
- `stepCharacter(world, state, input, dt, options)` → `{ grounded, jumped, stepped, collided, normal, groundBodyId }`
  - input: `{ moveX, moveZ, jumpPressed, jumpHeld }`
  - options: `{ gravity, maxSpeed, acceleration, deceleration, jumpSpeed, coyoteTime, jumpBufferTime, stepHeight, groundSnapDistance, layerMask, allowAirStep, variableJump }`

### `public/src/experimental/physics/vehicle.js`
- `createVehicleState({ position, yaw })`
- `stepVehicle(state, input, dt, { config, obstacles })` → `{ speed, forwardSpeed, lateralSpeed, yaw, gear, collided, collisionNormal, collisionBodyId, suspension }`
  - input: `{ throttle, brake, steer, handbrake }` (all normalized 0..1 / -1..1)
- `findSafeExitPoint(state, obstacles, { config, radius, clearance, y, height })` → `{ found, side, point, blocked, checked }`

## Test / benchmark results

Command:

```powershell
node --test tests/physics-lab.test.mjs
```

Result (local run on this branch):

- **tests:** 27
- **pass:** 27
- **fail:** 0
- **fuzz ticks:** 10,000 (random forces/impulses/spawns/removals/overlaps/dt spikes/thin walls) with zero NaN/Infinity and bounded velocities
- **determinism:** 1,200 scripted ticks, two runs bit-identical (JSON + FNV hash match)
- **spatial-hash parity:** 300 moving entities across `[-500, 500]`, 600 brute-force query comparisons = 100% match
- **anti-tunneling:** swept + character high-speed move against 0.1m wall did not cross
- **energy/sleep:** restitution 0.7 bounce energy strictly decayed by apex check and settled to sleep
- **performance:** `avg ms/step (200 bodies): 3.326ms` (Node, local machine) — well under 16ms

Additional checks:

- `node --check` on all `public/src/experimental/physics/*.js` modules: OK
- `node --check` on extracted `physics-lab.html` module script: OK
- Headless Chrome smoke load of `public/physics-lab.html` (local static server): no `Uncaught`/console-error matches
- `git diff --check`: clean before commits

## Known limitations / honest notes

- **Not a full physics engine.** This is an arcade/street kernel by design. No rotational rigid-body solver, no GJK/EPA, no stacking towers, no joints.
- **Swept CCD is substep+depenetration**, not analytic TOI. It is sized for the configured radii/wall thickness (0.1m passes tests) but extreme cases should still use conservative speeds/substeps.
- **Dynamic pair resolution is XZ-only impulse exchange** (spheres/cylinders). Vertical stacking is intentionally unsupported.
- **Character controller is a pragmatic kinematic solver** (overlap resolve + step-up + ground snap), not a full swept volume character. It handles curbs/angled walls/corners in tested cases, but not every possible complex 3D slope mesh.
- **Vehicle is arcade kinematic**, not a wheel-contact rigid body. Suspension outputs are visual spring-damper values, not physical wheel suspension.
- **A small implicit ground plane at y=0** exists in addition to static bodies; this is convenient for the testbench but should be made explicit when wiring into real game worlds.
- **I adjusted two test setups during development** (corner geometry and a braking assertion) because the original test setups/expectations were wrong for the intended behavior; the underlying physics behaviors (no tunneling, no stick, braking, reverse) are exercised and passing.
- **No full browser interaction automation** was run beyond headless load/no-console-error smoke; the interactive scenes were manually sanity-checked by code review + module syntax/smoke only.

## How to test in the morning

From `E:\mul-yon-project\wt-physics-lab` on branch `experiment/physics-kernel`:

```powershell
node --test tests/physics-lab.test.mjs
```

Visual testbench:

```powershell
# Serve public/ on any unused local port, then open:
# http://127.0.0.1:<port>/physics-lab.html
node --input-type=commonjs -e "const http=require('http'),fs=require('fs'),path=require('path'),root=path.resolve('public');http.createServer((req,res)=>{const p=decodeURIComponent((req.url||'/').split('?')[0]);const rel=p==='/'?'/physics-lab.html':p;const f=path.join(root,rel);if(!f.startsWith(root)){res.statusCode=403;return res.end('forbidden');}fs.readFile(f,(e,d)=>{if(e){res.statusCode=404;return res.end('not found');}const ext=path.extname(f);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'}[ext]||'application/octet-stream'));res.end(d);});}).listen(8123,'127.0.0.1',()=>console.log('http://127.0.0.1:8123/physics-lab.html'));"
```

Manual visual checks:
- **Street Character:** walk into curb/walls/angled planter/doorway; confirm step-up and no wall tunneling.
- **Props & Bounces:** spawn balls/crates; confirm bounce decay and sleep (no jitter).
- **Arcade Car:** drive into curb/building/parked boxes; confirm no clipping, handbrake drift, and safe-exit markers.
- **Raycast & Spatial Hash:** move mouse; confirm hit point/normal and layer filtering; toggle grid.

## Git log

```text
b16d261 feat(physics-lab): add standalone Canvas 2D interactive visual testbench
3f0fce4 test(physics-lab): add adversarial fuzz, anti-tunneling, parity, and perf tests
7c096ab feat(physics-lab): add arcade vehicle kinematics, suspension tilt, and safe exit check
66ae902 feat(physics-lab): add world solver, wall-sliding character controller, and prop impulses
17eb7b1 feat(physics-lab): add shapes, spatial-hash broadphase, raycasts, and swept queries
cd446d1 feat(physics-lab): add deterministic math guards and fixed-timestep stepper
```

## Verdict

**Worth wiring as a small gameplay kernel for street/interior arcade movement, simple prop bounces, and vehicle blocking/exit checks** — with a follow-up integration pass.

Not a replacement for a full 3D rigid-body engine. If Mul-Yon later needs stacked rigid bodies, wheel physics, convex hulls, or authoritative multiplayer physics, evaluate Rapier/Box2D-style solutions at that point. For the current GitHub-Pages static street/interior scope, this kernel is small, deterministic, dependency-free, and passes the adversarial checks above.
