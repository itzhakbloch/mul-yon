# Physics Lab Integration Notes

## Scope
This branch (`experiment/physics-kernel`) contains two clean-room, zero-dependency ES module kernels:

1. **2D/XZ arcade kernel** (existing, battle-tested): `math.js`, `shapes.js`, `step.js`, `spatial-hash.js`, `queries.js`, `world.js`, `vehicle.js`.
2. **3D rigid-body kernel** (new, minimal): `math3d.js`, `broadphase3d.js`, `narrowphase.js`, `rigidbody3d.js`.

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
- `narrowphase.js`: `collideSphereSphere`, `collideSpherePlane`, `collideBoxPlane`, `collideSphereBox`, `collideCapsulePlane`, `collideCapsuleSphere`, `collideCapsuleBox`, `collideBoxBox`. Returns manifold `{ bodyA, bodyB, normal, points:[{position,penetration,featureId}], touching }`.
- `rigidbody3d.js`: `createWorld3D`, `addBody3D`, `removeBody3D`, `getBody3D`, `stepWorld3D`, `snapshotWorld3D`, `restoreWorld3D`.

## Suggested Mul-Yon adoption paths (do NOT wire into main repo here)
1. **Static colliders / door triggers**: use `broadphase3d.js` or existing 2D `spatial-hash.js` for proximity queries; keep gameplay zones as data.
2. **Sidewalk/curb character movement**: keep using 2D `stepCharacter` (already handles 0.168m curb step) for street-level gameplay; 3D capsule narrowphase can validate future 3D stairs.
3. **Prop drop/inspect settling**: use `rigidbody3d.js` for small prop piles (sphere/box) in a bounded interior cell; sleep bodies aggressively.
4. **Door hinges**: add a hinge constraint module (Stage 5 follow-up) before wiring.
5. **Car suspension/arcade driving**: keep existing 2D `vehicle.js` for current arcade car; 3D suspension can be layered later.

## Known limitations
- 3D solver supports **sphere/box/plane** pairs only (no capsule dynamic body dispatch yet; capsule narrowphase exists).
- No joints/constraints yet (distance/hinge/ball-socket/motor planned).
- No CCD/swept volume for 3D dynamic bodies (2D kernel has swept circle substeps).
- 3D solver is JS-object heavy; benchmark (local Node): 50 bodies ~4.1ms mean, 150 ~10.1ms, 300 ~19.3ms per tick (200 ticks, warmup excluded). Good for small prop islands, not for 1000-body piles.
- Box-box SAT is solid for common cases but edge-edge contact generation is simplified (fallback point).
- Snapshot restores state deterministically; contact warm-start cache is captured for continuation (JSON round-trip preserves values).
- `collideCapsuleBox` uses sampled closest-point approximation (stable, not exact GJK/EPA).

## Verification
- `node --check` on all physics modules.
- `node --test tests/physics-lab.test.mjs tests/physics-lab-3d.test.mjs tests/physics-lab-broadphase3d.test.mjs tests/physics-lab-narrowphase.test.mjs tests/physics-lab-rigidbody3d.test.mjs` (52 pass, 0 fail at time of writing).
- `node bench/physics3d-bench.mjs` for 3D timing.
- `git diff --check` clean.
