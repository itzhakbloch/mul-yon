# Physics Bridge Notes (`public/src/core/physics-adapter.js`)

## Status
- Opt-in, feature-flag-gated (`physics-bridge`), default **`enabled: false`**.
- Pure ESM, zero DOM/WebGL/storage/network dependencies, zero `Math.random()` / `Date.now()` / `performance.now()`.
- **Not** auto-wired into `public/src/app.js` or `public/src/world-renderer.js`.

## Adapter API Map
| Export / Method | Responsibility |
| --- | --- |
| `PHYSICS_ADAPTER_VERSION` | Schema version (`1`). |
| `PHYSICS_FEATURE_FLAG` | `"physics-bridge"`. |
| `PHYSICS_MODULE_CONTRACT` | Frozen `module-registry.js` descriptor metadata (`defaultEnabled: false`). |
| `createPhysicsModuleDescriptor(options)` | Returns a `module-registry.js`-compatible lifecycle object (`onWorldLoad`, `onTick`, `onDispose`). |
| `extractWorldStaticColliders(worldDoc, options)` | Declaratively extracts ground plane, doorway-split building boxes, explicit walls, street curbs, and Greenpoint waterfront pier; rejects degenerate/NaN extents cleanly. |
| `createPhysicsAdapter(options)` | Creates the host bridge (defaults to `enabled: false` safe no-op passthrough). |
| `loadWorldColliders(worldDoc, loadOpts)` | Clears prior static world colliders and loads extracted static bodies. |
| `addDynamicBody(spec)` | Adds a dynamic sphere/box/capsule body (applies `ccdEnabled` default on spheres unless overridden). |
| `step(dt)` | Fixed-timestep accumulator (`step.js`) with clamped `dt` & spiral-of-death substep cap; invokes `stepConstraints3D` via `beforeSolve`/`afterSolve` when constraints exist. |
| `raycast(origin, dir, maxDist, filter)` | Safe wrapper around `raycast3D` guarding zero/non-finite directions. |
| `createCurbStepCapsule(spec)` / `setCapsuleDrive(id, vel)` | Upright dynamic capsule controller helper for `0.168m` curb traversal. |
| `createHingedDoor(spec)` | Dynamic box door + limited/motorized `hinge` constraint with `getAngle()`. |
| `setCcdEnabled(bool)` | Toggles swept-sphere CCD across dynamic spheres. |
| `getBodyPose(id)` | Returns detached `{ id, position, rotation, velocity, angularVelocity, isSleeping, isStatic, ccd }` or `null`. |
| `getSnapshot()` / `restoreSnapshot(snap)` | JSON-safe bit-exact deterministic continuation (`Object.is`). |
| `getMetrics()` / `dispose()` | Runtime counts and clean teardown. |

## Solver Hardening Results (Same Machine, Node v24.18.0, Uncontended `bench/physics3d-bench.mjs`)

### Active Chaos & Resting-Island Benchmarks
| Scenario | Bodies | Historical Doc Baseline (mean) | Session BEFORE (mean / p50 / p95 / max ms) | Session AFTER (mean / p50 / p95 / max ms) | Speedup (vs Session BEFORE) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `active-chaos` | 50 | 4.116 ms | 22.092 / 21.125 / 34.825 / 58.019 | **1.455 / 1.020 / 3.337 / 9.106** | **15.2x** (meets `<1.5ms` target) |
| `active-chaos` | 150 | 9.994 ms | 97.764 / 85.235 / 199.445 / 388.155 | **3.808 / 3.212 / 7.751 / 15.975** | **25.7x** |
| `active-chaos` | 300 | 19.999 ms | 36.957 / 34.464 / 56.154 / 129.133 | **7.761 / 6.708 / 16.489 / 24.641** | **4.8x** |
| `sleeping-stack` (100% sleep) | 50 | 0.255 ms | 0.276 / 0.259 / 0.483 / 0.993 | **0.134 / 0.118 / 0.223 / 0.391** | **2.1x** |
| `sleeping-stack` (100% sleep) | 150 | 0.548 ms | 0.331 / 0.301 / 0.524 / 0.595 | **0.376 / 0.238 / 0.582 / 8.836** | p50 **1.26x** (1 GC spike in max) |

### Broadphase vs Brute Force
| N | Pairs | Session BEFORE (bp / brute ms, speedup) | Session AFTER (bp / brute ms, speedup) |
| ---: | ---: | ---: | ---: |
| 50 | 0 | 0.0231 / 0.1246 (5.40x) | 0.0110 / 0.0567 (5.14x) |
| 150 | 5 | 0.0728 / 0.2539 (3.49x) | 0.0250 / 0.1295 (5.17x) |
| 300 | 21 | 0.0983 / 0.7703 (7.84x) | 0.0553 / 0.4162 (7.53x) |

### Root Causes Fixed
1. **`5-box full sleep` — RESOLVED (5/5 sleeping, `maxV = 0`, `maxAng = 0`)**:
   - **Root cause A (`narrowphase.js`)**: `collideBoxBox` initialized its incident-face quad vertices in bowtie/hourglass order (`i++`, `i-+`, `i--`, `i+-` with the last two positions swapped), corrupting Sutherland-Hodgman clipping. Fixing perimeter order and adding a tiny `1e-4` face-axis preference over edge-edge cross axes reduced `600`-tick `maxDrift` from `0.02266m` to `0.00849m`, `maxV` from `0.01881` to `0.00263 m/s`, and `maxAng` from `0.01510` to `0.00155 rad/s`.
   - **Root cause B (`rigidbody3d.js`)**: Individual per-body sleep checks let the first box reaching `sleepTimer >= 0.5s` go to sleep alone, only to be woken up unconditionally on the very next tick by a calmer touching neighbor (`v ~ 0.0018 m/s`, `timer = 0.133s`) — infinite round-robin wake-tag. Replacing individual flips with **contact-island sleep** (connected dynamic bodies sleep together once every member of the manifold component satisfies `sleepTimer >= sleepTime`) achieves **5/5 sleeping** with `maxDrift = 0.00713m`, `maxV = 0`, `maxAng = 0` at both 600 and 1200 ticks, with zero sleep-threshold hacks.
2. **`active-chaos` perf delta — RESOLVED**:
   - `rigidbody3d.js`: cached `worldInverseInertia` once per awake dynamic body per step (`world._invIScratch`), precomputed per-manifold (`invMassSum`, `invIA`, `invIB`, `e`, `mu`) and per-point (`rA`, `rB`, `kN`, `kT1`, `kT2`) invariants outside the solver iteration loop, and replaced per-iteration `vec3` and tangent-axis-array allocations with zero-allocation in-place scalar impulse math.
   - `broadphase3d.js`: added an in-place fast path in `upsertBroadphaseEntry` when an entry's integer grid cell range and `global` flag are unchanged.

## Opt-In Hookup Guide (Future Integration Only)
When Mul-Yon is ready to enable the physics bridge inside `app.js`:
```js
import { createPhysicsModuleDescriptor, PHYSICS_FEATURE_FLAG } from "./core/physics-adapter.js";

// Leave flag false by default; flip only when opting in:
moduleRegistry.setFlag(PHYSICS_FEATURE_FLAG, true);
moduleRegistry.register(createPhysicsModuleDescriptor({ enabled: true, ccdEnabled: true }));
```
