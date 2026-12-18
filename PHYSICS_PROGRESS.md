# Physics Lab Progress

## Baseline (2026-12-18)
- Branch: `experiment/physics-kernel`
- Starting HEAD: `c4246eb docs(physics-lab): add honest milestone and benchmark report`
- Existing modules: `public/src/experimental/physics/{math,shapes,step,spatial-hash,queries,world,vehicle}.js`
- Existing tests: `tests/physics-lab.test.mjs` (27 pass, 0 fail)
- Benchmark baseline (from report/local run): ~2.28-3.33 ms/step for 200 active bodies (Node, local machine)
- Scope note: existing kernel is a deterministic 2D/XZ arcade kernel (no 3D rigid-body rotation solver). Roadmap work extends it with 3D math/primitives/solver modules while keeping existing 2D APIs green.

## Stage log

### Stage 1 — Baseline audit, math & determinism hardening (DONE)
- Commit: pending
- Added `public/src/experimental/physics/math3d.js` (pure, zero DOM): Vec3 ops, zero-length normalize guard, Quat normalize/axis-angle/rotate/multiply, Mat3 from-quat/multiply/transpose, diagonal+general inertia inverse, world inverse inertia (`R * I_local^-1 * R^T`), inertia builders (box/sphere/cylinderY/capsuleY approx), AABB3 helpers, deterministic seeded PRNG (`createRng` mulberry32).
- Added `tests/physics-lab-3d.test.mjs` (5 tests).
- Verification: `node --check` on new module; `node --test tests/physics-lab.test.mjs tests/physics-lab-3d.test.mjs` => 32 pass, 0 fail; `git diff --check` clean.
- Notes: existing 2D modules left intact (already had finite guards / zero-length normalizers / deterministic stepper). No Math.random/Date.now in core stepping.

### Stage 2 — Broadphase & spatial queries (NEXT)
- Planned: 3D spatial hash / deterministic pair generation, overlapSphere/overlapAABB/raycast APIs with layer masks, brute-force parity tests.
