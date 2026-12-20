# Physics Lab Freeze Checklist (wt-physics-lab)

## Scope / intent
- Standalone, clean-room, zero-dependency ESM physics lab on branch `experiment/physics-kernel`.
- No speculative features added in this hardening pass (no GJK/EPA, no convex hulls, no fluids, no soft bodies).
- Freeze standalone lab work now; wire into Mul-Yon only via a future opt-in adapter when Mul-Yon actually needs it.

## Verification (this session)
- `node --check` on all modified JS modules: PASS
- `node --test tests/physics-lab*.test.mjs`: 76 pass, 0 fail
- `node --test tests/*.test.mjs`: 172 pass, 0 fail
- `git diff --check`: clean before commits
- Real headless Chrome CDP smoke (ephemeral port, localhost only): `tools/physics3d-viewer.html` loaded over HTTP, 0 console/page errors, canvas rendered, all 4 presets exercised (stack/door/CCD/curb), play/step/reset/nudge/toggle-CCD exercised, screenshots captured to `%TEMP%\physics-viewer-shots\`.

## Benchmark snapshot (same machine/session, Node v24.18.0, bench/physics3d-bench.mjs)
Baseline (before M2/M3 pooling+fast-path, this session run 2):
- active chaos 50:  mean 3.045 / p50 2.853 / p95 4.866 / max 7.938 ms
- active chaos 150: mean 7.685 / p50 7.558 / p95 9.973 / max 16.226 ms
- active chaos 300: mean 19.265 / p50 15.334 / p95 36.423 / max 41.915 ms
- sleeping 50 (100% sleeping): mean 0.443 / total 0.435 ms (broad 0.088 narrow 0.189 solver 0.046 events 0.108)
- sleeping 150 (100% sleeping): mean 1.122 / total 1.118 ms (broad 0.291 narrow 0.522 solver 0.041 events 0.261)

After M2/M3 (pooling + sleeping-static fast path):
- active chaos 50:  mean 4.147 / p50 3.944 / p95 7.260 / max 9.325 ms (noisy env; not a claimed win)
- active chaos 150: mean 9.833 / p50 9.766 / p95 13.018 / max 15.920 ms (noisy env)
- active chaos 300: mean 28.318 / p50 29.195 / p95 42.813 / max 52.808 ms (noisy env)
- sleeping 50 (100% sleeping): mean 0.255 / total 0.247 ms (broad 0.122 narrow 0.061 solver 0.006 events 0.051)
- sleeping 150 (100% sleeping): mean 0.548 / total 0.542 ms (broad 0.368 narrow 0.107 solver 0.004 events 0.055)

Sleeping-prop-island improvement (the meaningful win): 150-body total 1.118ms -> 0.542ms (~51% faster), narrowphase 0.522ms -> 0.107ms, solver 0.041ms -> 0.004ms, events 0.261ms -> 0.055ms.

## Round 5 / M4 box-box manifold stability (5-box stack, 1/60, solverIterations 20)
Baseline (before M4 nearest-position fallback, warmStart=true, 100-600): cacheHit 0.9996 featureHit 0.9079 refFaceFlips 432 contactCountFlips 9 featureSetFlips 509 sleeping 0/5 maxDrift 0.02540 maxV 0.02461 maxAngVel 0.01495.
After M4 (warmStart=true, 100-600): cacheHit 0.9992 featureHit 0.9063 refFaceFlips 498 contactCountFlips 14 featureSetFlips 535 sleeping 1/5 maxDrift 0.02139 maxV 0.01881 maxAngVel 0.01510.
After M4 (warmStart=true, 100-1200): cacheHit 0.9979 featureHit 0.9006 refFaceFlips 1205 contactCountFlips 69 featureSetFlips 1291 sleeping 0/5 maxDrift 0.02069 maxV 0.02428 maxAngVel 0.04937.
Verdict: modest improvement (better drift/velocity at 600, occasional sleep), but full 5-box stable sleep remains unresolved. Root cause remains box-box face/feature churn (ref-face flips + clipped-manifold identity). No sleep-threshold hacks applied.

## API stability / contract
- Stable core: `math.js`, `math3d.js`, `shapes.js`, `step.js`, `spatial-hash.js`, `queries.js`, `world.js`, `vehicle.js`.
- 3D kernel: `broadphase3d.js`, `narrowphase.js`, `raycast3d.js`, `rigidbody3d.js` (`createWorld3D/addBody3D/removeBody3D/getBody3D/stepWorld3D/snapshotWorld3D/restoreWorld3D`, `stepWorld3D` options: `solverIterations`, `now` profiler hook, `beforeSolve`, `afterSolve`).
- Constraints: `constraints3d.js` (`createDistanceConstraint/createBallSocketConstraint/createHingeConstraint/createSpringDamper`, `addConstraint3D/removeConstraint3D/getConstraint3D/clearConstraints3D`, `stepConstraints3D`, snapshot helpers). Velocity-impulse based; no warm-start/position projection.
- CCD: opt-in `body.ccd = true` for dynamic spheres vs static planes/boxes only; bounded multi-sweep (max 3) per step.
- Events: `world.lastEvents` / step result `events` with `onEnter/onStay/onExit` `{key,bodyA,bodyB,impactSpeed}`.
- Snapshot: schemaVersion 1, preserves bodies, constraints, contact cache (including warm-start impulses/positions), prev collision pairs, gravity/solver settings.

## Known out-of-scope limits
- No GJK/EPA, no convex hulls, no mesh/trimesh, no soft bodies, no fluids.
- No capsule-vs-capsule or capsule-vs-box CCD (sphere CCD only).
- No broadphase dynamic-vs-dynamic CCD beyond sphere sweeps.
- Constraints are velocity-level impulses (no position-level joint projection/warm-starting); hinge limits can show bounded overshoot under heavy impact.
- 5-box tall stack does not reliably reach full sleep (0-1/5 observed) due to box-box manifold/ref-face churn; single-layer resting props do sleep.
- Active-chaos performance is allocation-dominated and environment-noisy; not a <1.5ms@50 guarantee.

## Freeze recommendation
FREEZE standalone physics-lab work after this commit. Next work should happen only as an opt-in Mul-Yon adapter/integration task with real gameplay constraints.
