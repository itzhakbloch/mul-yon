# Physics Lab Integration Notes

## Scope
This branch (`experiment/physics-kernel`) contains two clean-room, zero-dependency ES module kernels:

1. **2D/XZ arcade kernel** (existing, battle-tested): `math.js`, `shapes.js`, `step.js`, `spatial-hash.js`, `queries.js`, `world.js`, `vehicle.js`.
2. **3D rigid-body kernel** (new, hardened vertical slice): `math3d.js`, `broadphase3d.js`, `narrowphase.js`, `raycast3d.js`, `rigidbody3d.js`.

Both are pure (no DOM/WebGL/Node APIs) and deterministic given identical inputs.

## Coordinate / unit conventions
- Right-handed world, **Y-up**.
- Units: meters, seconds, radians, kilograms.
- Vec3: `{ x, y, z }`. Quaternion: `{ x, y, z, w }` (scalar last), normalized (w>=0 canonical).
- Inertia tensors: 3x3 row-major objects (`m00..m22`), local-space diagonal for primitives.
- Shape AABBs/boxes use half-extents (`halfX/halfY/halfZ`).
- Contact normal convention: points from **bodyA -> bodyB**. Applying +J*n moves B, -J*n moves A.

## 2D/XZ kernel API (stable)
- `createFixedStepper`, `advanceStepper` (`step.js`) — fixed timestep accumulator with dt clamp, max substeps, interpolation alpha.
- `createWorld`, `addBody`, `stepWorld`, `createCharacterState`, `stepCharacter` (`world.js`) — XZ movement, wall sliding, curb step-up, ground snap, jump coyote/buffer.
- `raycast`, `sweepCircleXZ`, overlap helpers (`queries.js`); `createSpatialHash` (`spatial-hash.js`).
- `createVehicleState`, `stepVehicle`, `findSafeExitPoint` (`vehicle.js`) — arcade vehicle kinematics/suspension/exit safety.

## 3D kernel API (new)
- `math3d.js`: vec3/quat/mat3 ops, inertia builders (`inertiaBox/Sphere/CylinderY/CapsuleY`), `invertInertiaMat3`, `worldInverseInertia`, AABB3 helpers, seeded `createRng`.
- `broadphase3d.js`: `createBroadphase3D`, `upsertBroadphaseEntry`, `removeBroadphaseEntry`, `queryAabb3`/`overlapAABB`, `querySphere`/`overlapSphere`, `generatePairs3D` (sorted, skips static-static and sleeping-sleeping by default), `bruteForcePairs3D`.
- `narrowphase.js`: `collideSphereSphere`, `collideSpherePlane`, `collideBoxPlane`, `collideSphereBox`, `collideCapsulePlane`, `collideCapsuleSphere`, `collideCapsuleBox` (analytic candidate-based segment-vs-AABB closest-point + degenerate fallback), `collideCapsuleCapsule`, `collideBoxBox`. Returns manifold `{ bodyA, bodyB, normal, points:[{position,penetration,featureId}], touching }`.
- `raycast3D.js`: `raycast3D(worldOrList, origin, dir, maxDist, filter?)` supports plane/sphere/box/capsule with layer masks; returns `{ hit, bodyId, point, normal, distance, fraction }`.
- `rigidbody3d.js`: `createWorld3D`, `addBody3D`, `removeBody3D`, `getBody3D`, `stepWorld3D`, `snapshotWorld3D`, `restoreWorld3D`. Shapes: sphere/box/capsule/plane. `stepWorld3D` returns `{ dt, time, bodies, contacts, events, profile? }`; pass `{ now: () => performance.now() }` (bench only) for per-phase breakdown, and `{ beforeSolve(world, dt) {} }` for composable constraint hooks. `world.lastEvents` / `events` contain `onEnter/onStay/onExit` with `{ key, bodyA, bodyB, impactSpeed }`. Bodies support opt-in `ccd: true` (dynamic spheres only).
- `constraints3d.js`: `createDistanceConstraint` (rod; `rope: true` for slack-only), `createBallSocketConstraint`, `createHingeConstraint` (optional `minAngle`/`maxAngle`, motor `targetSpeed`/`maxTorque`, local ref axes for angle measurement), `createSpringDamper`. Registry helpers: `addConstraint3D`, `removeConstraint3D`, `getConstraint3D`, `clearConstraints3D`. Solver: `stepConstraints3D(world, dt, { iterations?, biasFactor? })` (explicit; wakes connected sleeping bodies). Snapshots: `snapshotConstraints3D`/`restoreConstraints3D`, and `snapshotWorld3D`/`restoreWorld3D` preserve `world.constraints` when present.

## Benchmarks (local Node, 200-tick warmup excluded where noted)

### Active chaos (mixed sphere/box, gravity, plane)
| Bodies | Before mean/p50/p95/max (ms) | After mean/p50/p95/max (ms) |
|---:|---:|---:|
| 50 | 3.779 / 3.412 / 6.500 / 12.903 | 4.116 / 3.938 / 5.827 / 7.474 |
| 150 | 9.681 / 9.162 / 16.038 / 23.531 | 9.994 / 9.993 / 12.987 / 16.265 |
| 300 | 19.163 / 18.833 / 27.700 / 55.976 | 19.999 / 20.159 / 25.915 / 43.166 |

### Sleeping/resting stack
| Bodies | Before mean/p50/p95/max (ms) | After mean/p50/p95/max (ms) |
|---:|---:|---:|
| 50 | 2.271 / 1.867 / 4.634 / 5.529 | 1.440 / 1.436 / 2.293 / 2.924 |
| 150 | 6.537 / 6.087 / 10.239 / 14.478 | 6.529 / 6.552 / 7.796 / 9.177 |

### Broadphase vs brute-force pair checks (200 iterations)
| N | Pairs | Broadphase ms | Brute ms | Speedup |
|---:|---:|---:|---:|---:|
| 50 | 0 | 0.0164 | 0.0916 | 5.57x |
| 150 | 5 | 0.0388 | 0.2370 | 6.11x |
| 300 | 21 | 0.0627 | 0.7363 | 11.74x |

*Note:* active-chaos mean remains allocation-dominated; the <1.5ms/tick @50 active target was **not** met. Sleeping-stack diagnosis (Round 3): original 150-high single-column tower was pathological (only 62% slept, solver jitter). Realistic single-layer resting props sleep 100%: 50 bodies mean 0.306ms (broadphase 0.051 / narrowphase 0.142 / solver 0.028 / events 0.076), 150 bodies mean 0.826ms (0.160 / 0.445 / 0.038 / 0.177).

## Suggested Mul-Yon adoption paths (do NOT wire into main repo here)
1. **Static colliders / door triggers**: use `broadphase3d.js` or existing 2D `spatial-hash.js` for proximity queries; consume `events` for trigger enter/exit.
2. **Sidewalk/curb character movement**: keep using 2D `stepCharacter` (already handles 0.168m curb step) for street-level gameplay; 3D capsule shape/narrowphase can validate future 3D stairs/curbs.
3. **Prop drop/inspect settling**: use `rigidbody3d.js` for small prop islands (sphere/box/capsule) in bounded interior cells; sleep bodies aggressively. For fast thrown props, set `ccd: true` on dynamic spheres.
4. **Door hinges / signs**: use `constraints3d.js` hinge constraints (`minAngle`/`maxAngle` + motor) stepped via `beforeSolve`; keep doors as simple box bodies with anchors at hinge edge.
5. **Car suspension/arcade driving**: keep existing 2D `vehicle.js` for current arcade car.

## Known limitations (honest)
- Constraints module exists (`constraints3d.js`: distance/rope, ball-socket, hinge+limits+motor, spring-damper) but is a minimal sequential-impulse solver; no warm-starting for constraints, no compound joint friction model, and hinge limit/motor are simple (good for doors/props, not vehicle suspensions).
- 3D CCD is opt-in and lightweight: dynamic spheres only, swept against static planes and static boxes. No capsule CCD, no dynamic-vs-dynamic CCD, no rotational CCD.
- Solver is allocation-heavy (per-step/per-contact objects); 50 active bodies ~4ms mean on this machine, not <1.5ms.
- Capsule-box is analytic candidate-based (slab/axis minima + deterministic refinement), not a closed-form Voronoi region enumeration; good for gameplay contacts, but not a certified GJK/EPA replacement.
- Box-box SAT handles common face/edge cases but edge-edge manifold is simplified.
- 3D stress tests prove 6/10-box stacks stay bounded and 30+ bodies settle without NaN; they do not prove a perfectly motionless 10-box tower under all parameter sets. A 5-box stack currently remains bounded but does not reliably reach full sleep within 600-1200 ticks due small angular jitter (0/5 sleeping observed in Round 4 diagnosis).
- Snapshot/restore is bit-exact for continuation (Object.is verified) when restoring from captured state; contact cache + prevCollisionPairs are preserved. Constraint state is also preserved when present.

## Verification
- `node --check` on all physics modules.
- `node --test tests/*.test.mjs` (full repo suite) — green at milestone commits.
- `node bench/physics3d-bench.mjs` for 3D timing.
- `git diff --check` clean.
## Round 6 hardening notes (freeze)
- `stepWorld3D(world, dt, options)` now supports `afterSolve(world, dt)` (optional, composable) in addition to `beforeSolve`. Use for post-contact constraint projection/limit passes.
- CCD (`body.ccd=true`) remains opt-in, dynamic spheres only, against static planes/boxes; now uses bounded multi-sweep (max 3) to prevent post-bounce remaining-dt tunneling through a second thin wall. Capsule CCD remains out of scope.
- Contact warm-start cache now stores point positions and uses nearest-position fallback (4cm) when featureId matching fails (improves box-box warm-start stability modestly; does not fully solve tall-stack sleep).
- Sleeping-static fast path skips narrowphase for stable sleeping-dynamic vs static non-kinematic contacts (gravity-change wakes; wake-by-contact excluded) while preserving onStay/cache continuity.
- Verified by `tests/physics-lab-3d-scenarios.test.mjs` (interior room props+raycast, curb traversal, door hinge impact clamp, CCD storefront glass bounce/impact event).
- Recommendation: FREEZE standalone lab. Next step is a Mul-Yon opt-in adapter when gameplay wiring begins.
