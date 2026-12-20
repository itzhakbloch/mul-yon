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
- Commit: `494f544 physics(math): add 3d math primitives and deterministic rng`
- Added `public/src/experimental/physics/math3d.js` (pure, zero DOM): Vec3 ops, zero-length normalize guard, Quat normalize/axis-angle/rotate/multiply, Mat3 from-quat/multiply/transpose, diagonal+general inertia inverse, world inverse inertia (`R * I_local^-1 * R^T`), inertia builders (box/sphere/cylinderY/capsuleY approx), AABB3 helpers, deterministic seeded PRNG (`createRng` mulberry32).
- Added `tests/physics-lab-3d.test.mjs` (5 tests).
- Verification: `node --check` on new module; `node --test tests/physics-lab.test.mjs tests/physics-lab-3d.test.mjs` => 32 pass, 0 fail; `git diff --check` clean.
- Notes: existing 2D modules left intact (already had finite guards / zero-length normalizers / deterministic stepper). No Math.random/Date.now in core stepping.

### Stage 2 — Broadphase & spatial queries (DONE)
- Commit: `c0ad872 physics(broadphase): add deterministic 3d broadphase and spatial queries`
- Added `public/src/experimental/physics/broadphase3d.js`: deterministic 3D spatial-hash broadphase with `upsert/remove/clear`, `queryAabb3`/`overlapAABB`, `querySphere`/`overlapSphere` (sphere-vs-AABB distance narrowed), and `generatePairs3D` returning sorted unique pairs while ignoring static-static and sleeping-sleeping by default. Layer masks supported.
- Added `tests/physics-lab-broadphase3d.test.mjs` (5 tests) including brute-force parity on randomized and dense overlapping scenes (zero false negatives).
- Verification: `node --check` on new module; `node --test tests/physics-lab.test.mjs tests/physics-lab-3d.test.mjs tests/physics-lab-broadphase3d.test.mjs` => 37 pass, 0 fail; `git diff --check` clean.

### Stage 3 — Narrowphase primitives & contact manifolds (DONE)
- Commit: `e25935c physics(narrowphase): add 3d contact manifolds for core shapes`
- Added `public/src/experimental/physics/narrowphase.js`: deterministic 3D contact manifolds for sphere-sphere, sphere-plane, box-plane (deepest-corner contacts, capped to 4), sphere-box (OBB, inside/outside), capsule-plane, capsule-sphere, capsule-box (sampled closest-point approximation), box-box (SAT face+edge axes, Sutherland-Hodgman clipping, 4-point manifold).
- Added `tests/physics-lab-narrowphase.test.mjs` (9 tests).
- Verification: `node --check` on new module; full physics suite => 46 pass, 0 fail; `git diff --check` clean.
- Notes: capsule-box is a stable gameplay approximation (not exact GJK); box-box uses SAT fallback point for degenerate clip cases.

### Stage 4 — Impulse solver, friction, warm-starting & sleeping (DONE)
- Commit: `66661d4 physics(solver): add minimal 3d rigid-body impulse solver`
- Added `public/src/experimental/physics/rigidbody3d.js`: minimal 3D rigid-body world (sphere/box/plane) with broadphase integration, sequential impulse solver, restitution threshold, 2-axis Coulomb friction, warm-start contact cache, Baumgarte penetration correction with slop, sleep/wake.
- Added `tests/physics-lab-rigidbody3d.test.mjs` (5 tests): sphere rest+sleep, box rest, restitution energy cap, determinism, friction slide damping.
- Verification: full physics suite => 51 pass, 0 fail; `git diff --check` clean.
- Notes: solver currently supports sphere/box/plane pairs (capsule pair dispatch can be added next); plane bodies are excluded from spatial hash and handled as explicit pairs.

### Stage 5 — Constraints / joints & world-ready helpers (PARTIAL)
- Not implemented in this session: distance/ball-socket/hinge constraint solver, vehicle suspension helper. Existing 2D `vehicle.js` and `world.js` character controller already cover curb-step/arcade vehicle needs for the current XZ kernel.
- Recommended next: add `constraints3d.js` with distance + hinge joint (sequential impulse) and tests.

### Stage 6 — Stress tests, determinism & benchmarks (PARTIAL->IMPROVED)
- Added `tests/physics-lab-3d-stress.test.mjs` (7 tests): 6-box stack settle/sleep, 10-box stack bounded stability (no explosion/NaN), 30+ mixed-body pile settle, friction ramp (low-mu slides / high-mu holds), restitution bounded+settles, 1000-tick seeded chaos/fuzz (zero-dt/teleport/spawn/extreme velocity, cache bounded), bit-exact snapshot continuation (Object.is).
- Bug exposed/fixed: `restoreWorld3D` re-normalized rotation via `addBody3D`, causing 1-ULP drift and breaking bit-exact continuation. Fix: restore exact state fields after body creation (no re-normalization). Old tolerance test tightened to deepEqual/bit-exact.
- Added `bench/physics3d-bench.mjs` for repeatable 3D world timing (active chaos baseline measured).

### Stage 7 — Serialization, snapshot rollback & integration contract (DONE/PARTIAL)
- Commit: `96a5837 physics(lab): add snapshot restore, bench, and integration notes` (initial) + `94d2514 physics(stress): add 3d stress tests and fix snapshot determinism`
- Added `snapshotWorld3D` / `restoreWorld3D` (schemaVersion=1) to `rigidbody3d.js` with contact-cache capture for deterministic continuation.
- Added round-trip test (snapshot -> step -> restore -> step => state match within tight float tolerance).
- Added `INTEGRATION_NOTES.md` with API/conventions/limitations/adoption paths.


### Milestone B — raycast3D + analytic capsule-box + capsule dispatch (DONE)
- Commit: `239d855 physics(3d): add raycast3d and capsule rigid-body support`

### Milestone C — Hot-path optimization & benchmark comparison (PARTIAL)
- Commit: `b326719 physics(bench): add benchmark matrix and incremental broadphase sync`

### Milestone D — constraints3d (DEFERRED)
- Not implemented (time/risk budget). Recommended next: distance + hinge joint with sequential-impulse solver integration.

### Milestone E — CCD & collision events (PARTIAL)
- Commit: `c724c2d physics(events): add collision enter stay exit event diffing`
- Added per-step collision event diffing in `rigidbody3d.js`: `world.lastEvents` / step result `events` with `onEnter/onStay/onExit` carrying `{key, bodyA, bodyB, impactSpeed}`.
- Snapshot/restore now preserves `prevCollisionPairs` for deterministic continuation.
- Test: `tests/physics-lab-3d-events.test.mjs` (1 test).
- Deferred: swept-sphere/substep CCD option for fast bodies (not implemented).

- Extended `bench/physics3d-bench.mjs` with active-chaos, sleeping/resting stack, and broadphase-vs-brute-force comparison.
- Optimization applied: incremental broadphase sync in `rigidbody3d.js` (skip full clear+reinsert; sync static once, dynamic only when awake/moved). Reverted a Set-bucket experiment in broadphase3d (Array.from overhead hurt microbench; no net win).
- Before (active 50/150/300 mean ms): 3.779 / 9.681 / 19.163. Sleeping stack 50/150: 2.271 / 6.537. Broadphase speedup vs brute (50/150/300): 4.69x / 5.27x / 15.3x.
- After (same machine/session): active 4.116 / 9.994 / 19.999 (noise/same). Sleeping stack 1.440 / 6.529 (50-body mean -37%, 150-body p95/max improved 7.8/9.18 vs 10.24/14.48). Broadphase speedup 5.57x / 6.11x / 11.74x.
- Honest note: <1.5ms/tick @50 active bodies NOT achieved; solver remains allocation-heavy. Further gains need scratch-vector pooling / manifold reuse.
- Added `public/src/experimental/physics/raycast3d.js`: deterministic `raycast3D(worldOrList, origin, dir, maxDist, filter)` supporting plane/sphere/box/capsule with layer masks; returns closest hit {bodyId,point,normal,distance,fraction}.
- Replaced sampled capsule-box in `narrowphase.js` with analytic candidate-based segment-vs-AABB closest-point (slab crossings, axis minima, refinement) + degenerate-segment fallback; added `collideCapsuleCapsule`.
- Wired capsule shape/inertia/bounds/dispatch into `rigidbody3d.js` (capsule-plane/sphere/box/capsule).
- Tests: `tests/physics-lab-3d-milestone-b.test.mjs` (5 tests): raycast closest-hit + layer mask, brute-force-over-bodies ray invariant on random scenes, analytic capsule-box inside/degenerate, capsule-capsule, capsule rests on plane/curb-step scenario (0.168m curb).
- Verification: full `node --test tests/*.test.mjs` => 160 pass, 0 fail; `git diff --check` clean.

### Milestone F — Docs & verification (DONE)
- Commit: `8a9f87f physics(bench): diagnose sleeping stack and add step profiling`
- Updated `INTEGRATION_NOTES.md` and `PHYSICS_PROGRESS.md` with raycast3D/capsule/events APIs, before/after benchmark table, and honest limitations.
- Full suite green at each milestone commit. No standalone viewer added (budget used on core hardening).

### Milestone 1 (Round 3) — Diagnose & fix sleeping stack (DONE)
- Commit: pending
- Added optional profiler to `stepWorld3D(world, dt, { now })` (caller-injected timer; no performance.now() in core). Bench now reports per-phase breakdown and sleeping ratio.
- Root cause of 150-body "6.53ms sleeping stack": the old bench built a 150-high single-column tower (pathological). After 600 settle ticks only 93/150 (62%) were sleeping; 57 awake bodies had tiny jitter (mm/s) above threshold but never accumulated enough continuous sleep time due to solver jitter. Even 5-high stacks showed lateral drift preventing full sleep. Real prop-island case (single-layer resting props) sleeps 100%.
- Fixes: incremental broadphase sync (kept from C); realistic resting-layout bench; profiling breakdown. Sleeping-vs-static narrowphase skip was considered but deferred to avoid event/cache continuity regressions.
- Before (pathological tower, 50/150): mean 2.271/6.537ms, sleep ratio 0.72/0.62, solver phase 1.45/5.01ms.
- After (realistic resting single-layer, 50/150): mean 0.306/0.826ms, sleep ratio 1.00/1.00, solver phase 0.028/0.038ms, broadphase 0.051/0.160ms, narrowphase 0.142/0.445ms, events 0.076/0.177ms.

### Milestone 2 (Round 3) — Allocation pooling (DEFERRED)
- Not done. Per-phase breakdown shows sleeping-case solver cost drops to ~0.03ms when bodies actually sleep; remaining awake-case cost is allocation-dominated in solver/narrowphase. Needs scratch-vector/manifold pool refactor with strict aliasing audit (snapshot/events). Deferred to avoid risky refactor.

### Milestone 3 (Round 3) — constraints3d (DEFERRED)
- Not done. Hook experiment reverted (no broken code left). Next: add `constraints3d.js` (distance/ball-socket/hinge+limits+motor/spring-damper) as separate module with explicit `stepConstraints(world, dt)` call.

### Milestone 4 (Round 3) — CCD anti-tunneling (DEFERRED)
- Not done. Existing 2D kernel has swept-circle CCD; 3D needs swept-sphere vs plane/box substep clamp for `ccd:true` bodies.

### Milestone 5 (Round 3) — Docs (DONE)
- Commit: pending (this commit).

## Round 4 (2026-12-18, Codex GPT-5 / Iceman)

### Milestone 1 — constraints3d.js (DONE)
- Commit: `ba0ee38` `physics(constraints): add composable 3d constraint solver`
- Added `public/src/experimental/physics/constraints3d.js` (pure ESM): distance/rod constraint (optional `rope: true` slack-only mode), ball-and-socket point constraint, hinge/revolute with optional angular limits (`minAngle`, `maxAngle`) and simple motor (`targetSpeed`, `maxTorque`), spring-damper (Hooke + velocity damping).
- Composable integration: `stepConstraints3D(world, dt, options?)` called explicitly or via `stepWorld3D(..., { beforeSolve: stepConstraints3D })` hook (small hook added to `rigidbody3d.js`; no entanglement in contact solver loop).
- Wake-up support: solving wakes connected sleeping bodies when constraints are active.
- Snapshot support: `snapshotWorld3D`/`restoreWorld3D` preserve `world.constraints` (JSON-safe) when present; standalone `snapshotConstraints3D`/`restoreConstraints3D` helpers also provided.
- Tests: `tests/physics-lab-3d-constraints.test.mjs` (5 tests): pendulum rod length preserved within 0.08m over 300 ticks (no NaN/Infinity), rope slack/stretch behavior, hinged door swings under motor torque and stops cleanly at limits (no explosion) + wake on nudge, spring-damper oscillates/decays (no energy growth), snapshot/restore round-trip with active constraints reproduces exact state.

### Milestone 2 — Lightweight 3D CCD / swept anti-tunneling (DONE)
- Commit: `e860851` `physics(ccd): add opt-in swept sphere anti-tunneling`
- Added opt-in per-body `ccd: true` flag (serialized/restored) in `rigidbody3d.js`.
- CCD scope (documented): dynamic spheres only, swept against static planes and static boxes (rotated box supported via local-space slab sweep). No capsule CCD in this pass.
- Integration: swept TOI clamp during position integration; on hit, position is clamped to impact point (slop) and normal velocity is reflected by restitution; remaining step time is integrated with post-impact velocity.
- Tests: `tests/physics-lab-3d-ccd.test.mjs` (3 tests): 100 m/s sphere (r=0.1, ccd:true) fired at 0.05m thick static box wall does not tunnel in 1/60 step (stops/bounces on entry side); same against static plane; default-off path unchanged and normal resting prop settles.

### Milestone 3 — 5-box stack lateral drift / sleep (DIAGNOSED, NO CLEAN FIX)
- Attempted 3 focused fixes (all reverted, HEAD stayed green):
  1. Velocity-bias Baumgarte in solver + reduced post-correction: increased jitter/energy (worse). Reverted.
  2. Smoothed sleep-motion metric: did not stop jitter; stack still 0/5 sleeping. Reverted.
  3. Considered smaller correction constants; did not apply after observing root cause was angular jitter, not correction magnitude alone.
- Reproduction (diagnostic): 5-high box stack (0.3x0.25x0.3 half extents, friction 0.8, restitution 0, solverIterations 20) after 1200 ticks: `sleeping=0/5`, `maxDrift~0.039m`, `maxV~0.081 m/s` (intermittent). Per-body state at 600 ticks shows small but persistent lateral/angular jitter growing up stack (angVel x/z ~0.06-0.15 rad/s on upper boxes, sleep timers reset repeatedly).
- Root cause (likely): box-box face contacts produce small angular jitter under positional correction + velocity solve; post positional correction moves COM without rotational coupling, and no split-impulse/position-level damping exists. This keeps speed above sleep threshold intermittently.
- Impact: single-layer prop islands sleep normally (existing result). Tall stacks remain bounded (existing stress tests pass) but do not reliably reach full sleep within 600-1200 ticks.

### Verification (Round 4)
- `node --check` on all modified JS files: PASS
- `node --test tests/physics-lab*.test.mjs`: 73 pass, 0 fail
- Full suite: `node --test tests/*.test.mjs`: 171 pass, 0 fail
- `git diff --check`: clean (before each commit)

## Round 5 (2026-12-18, Codex GPT-5 / Iceman)

### Deliverable 1 — 5-box stack manifold-continuity diagnostic (DONE, no code fix)
- Repro: 5-high box stack (`0.3x0.25x0.3` half extents, friction 0.8, restitution 0, `solverIterations: 20`, 1/60 dt), measured ticks 100–600.
- Instrumentation (temporary, reverted): counted warm-start featureId hits/index fallbacks/misses and tracked per-pair normal sign, ref-face prefix, contact-count, and featureId-set flips.

| Case | cacheHitRate | featureHitRate | totalContacts | refFaceFlips | normalSignFlips | contactCountFlips | featureSetFlips | sleeping | maxDrift (m) | maxAngVel (rad/s) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| warmStart=true | 0.9996 | 0.9079 | 9990 | 27 | 0 | 9 | 600 | 0/5 | 0.02540 | 0.01495 |
| warmStart=false (cache cleared each step) | 0.0000 | 0.0000 | 9870 | 250 | 0 | 105 | 1554 | 0/5 | 0.17315 | 0.07894 |

- Diagnosis: warm-start cache matching works (99.96% hit, 90.79% exact featureId). No normal-sign flips. Main instability is **featureId-set churn** from Sutherland-Hodgman clipping intersection IDs (combined edge IDs like `bb:1+:i-+|i--|i--`) changing as boxes micro-rotate; ref-face prefix flips are low when warm-started (27) but non-zero. Disabling warm-start makes drift/jitter much worse (0.173m / 0.079 rad/s) confirming warm-start helps but cannot fully stabilize the clipped-manifold identity.
- Decision: no single-line safe bug fix proven; no sleep-threshold hack applied; no code changes committed for this deliverable. Future fix direction: stable box-face vertex IDs across clipping (canonical incident-vertex ownership) or contact-id reduction for face-face box manifolds.

## Round 6 (2026-12-19, Codex GPT-5 / Iceman) — Hardening & Freeze Pass

### M1 — Viewer CDP verification (DONE)
- Commit: `9a07f6f` `physics(viewer): verify and harden 3d diagnostic viewer`
- Served repo on ephemeral port and loaded `tools/physics3d-viewer.html` in headless Chrome CDP.
- Result: 0 page/console errors (only favicon 404), canvas rendered, all 4 presets exercised (5-box stack, hinged door+motor, CCD cannon, capsule curb+raycast), play/step/reset/nudge/toggle-CCD exercised, screenshots saved to `%TEMP%\physics-viewer-shots\`.
- Small polish: fixed raycast miss handling (`hit:false`) and added `window.__physicsViewer` debug hook.

### M2 — Hot-path allocation pooling (SAFE/PARTIAL)
- Commit: `f005069` `physics(perf): reuse broadphase and solver scratch buffers`
- Added `generatePairs3DInto` with reusable pair tuple pool + reusable seen Set.
- Reused world scratch pair arrays/maps (`_pairScratch/_pairSeen/_contactCacheNext/_prevCollisionPairsScratch`).
- Result: structural allocation reduction; benchmark in this noisy session showed no reliable active-chaos win (kept because safe). Active chaos remains allocation-dominated.

### M3 — Sleeping-static fast path (DONE)
- Commit: `564dd83` `physics(perf): fast-path stable sleeping static contacts`
- Skips narrowphase for stable sleeping-dynamic vs static (non-kinematic) contacts when no awake-dynamic wake will occur and gravity unchanged; preserves cached contact + onStay continuity.
- Wakes sleeping dynamics on gravity change.
- Bench (same session): sleeping 50 mean 0.443 -> 0.255 ms, total phase 0.435 -> 0.247 ms; sleeping 150 mean 1.122 -> 0.548 ms, total 1.118 -> 0.542 ms (narrowphase 0.522 -> 0.107, solver 0.041 -> 0.004, events 0.261 -> 0.055). 100% sleeping preserved.

### M4 — Box-box warm-start fallback (MODEST/KEPT)
- Commit: `ee59ad9` `physics(solver): add nearest-position warm-start fallback`
- Added nearest-position fallback (4cm) when featureId match fails; cache now stores contact point positions.
- 5-box stack (warmStart=true): 100-600 before (stash baseline) cacheHit 0.9996 featureHit 0.9079 refFaceFlips 432 contactCountFlips 9 featureSetFlips 509 sleeping 0/5 maxDrift 0.02540 maxV 0.02461 maxAngVel 0.01495. After 100-600: cacheHit 0.9992 featureHit 0.9063 refFaceFlips 498 contactCountFlips 14 featureSetFlips 535 sleeping 1/5 maxDrift 0.02139 maxV 0.01881 maxAngVel 0.01510. After 100-1200: featureSetFlips 1291 sleeping 0/5 maxDrift 0.02069 maxV 0.02428 maxAngVel 0.04937.
- Verdict: modest improvement, not a full fix. Full 5-box sleep still unresolved (feature/ref-face churn). No threshold hacks.

### M5 — CCD/constraint hardening (DONE)
- Commit: `ed303b8` `physics(hardening): add afterSolve hook and multi-sweep ccd`
- Added `stepWorld3D` optional `afterSolve(world, dt)` hook (composable post-contact pass).
- CCD: bounded multi-sweep (max 3) for dynamic spheres vs static planes/boxes; prevents post-bounce remaining-dt tunneling through a second thin wall.
- Tests added: CCD two-wall corner multi-sweep; hinge impact with afterSolve pass (bounded, not worse than without).
- Capsule CCD not added (kept sphere-only, documented).

### M6 — Scenarios + freeze (DONE)
- Added `tests/physics-lab-3d-scenarios.test.mjs` (4 Mul-Yon-shaped scenarios): interior room (12 props sleep + drop wakes + raycast pick), curb traversal (capsule across 0.168m curb), shop door hinge struck by prop (clamped/bounded), CCD ball vs thin storefront glass bounce + impact-speed event.
- Added `FREEZE_CHECKLIST.md`; updated `INTEGRATION_NOTES.md`.

## Final verification (Round 6)
- `node --check` on all modified JS files: PASS
- `node --test tests/physics-lab*.test.mjs`: 76 pass, 0 fail
- `node --test tests/*.test.mjs`: 172 pass, 0 fail
- `git diff --check`: clean
- Freeze recommendation: freeze standalone lab; next step is Mul-Yon opt-in adapter only.
