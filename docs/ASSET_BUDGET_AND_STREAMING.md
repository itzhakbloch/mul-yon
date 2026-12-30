# Asset Budget & Progressive Streaming Policy

This document describes Mul-Yon's enforceable runtime asset budget (`config/asset-budget.json`), pure-Node binary checker (`tools/check-asset-budget.mjs`), and progressive proximity streaming engine (`public/src/three/asset-stream-scheduler.js` + `public/src/three/asset-stream-adapter.js`).

## 1. Asset Class Targets

All **new** assets placed under `public/assets/` must strictly satisfy their class target:

| Class | Max File Bytes | Max Tris (LOD0) | LOD1 Max Tris | Max Prims | Max Mats | Max Texture Dim / Width | Max Joints | Style |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `prop` | 307,200 (300 KB) | 1,500 | - | 2 | 2 | 512 | - | realistic / world-matched |
| `tree` | 409,600 (400 KB) | 2,500 | - | 2 | 2 | 1,024 | - | realistic / world-matched |
| `vehicle` | 614,400 (600 KB) | 6,000 | 1,500 | 6 | 5 | 1,024 | - | realistic / world-matched |
| `character_static` | 409,600 (400 KB) | 3,500 | 1,000 | 3 | 2 | 512 | - | realistic |
| `character_rigged` | 512,000 (500 KB) | 5,000 | 1,200 | 3 | 2 | 512 | 52 | realistic |
| `hdri` | 921,600 (900 KB) | - | - | - | - | 1,024 (width) | - | equirectangular |
| `texture` | 512,000 (500 KB) | - | - | - | - | 1,024 | - | standalone PBR map |

## 2. Runtime Device-Tier Soft Caps

`vramByteBudget` values are **tunable soft caps** for `streamable` managed assets only. `shared-persistent` assets stay resident until world exit.

| Budget | Mobile / Android | Desktop |
| --- | ---: | ---: |
| `vramByteBudget` | 33,554,432 (32 MB) | 67,108,864 (64 MB) |
| `maxConcurrentLoads` | 1 | 2 |
| `maxActivationsPerStep` | 1 | 1 |
| `frameCommitBudgetMs` | 4 ms | 4 ms |
| `maxActiveSkinnedCharacters` | 5 | 12 |
| `worldAssetPayloadTargetBytes` | 4,194,304 (4 MB) | 6,291,456 (6 MB) |

> **Source-of-truth note:** `config/asset-budget.json` is the live ratchet limit source. The ?1??2 figures above are historical draft targets and need a separate reconciliation pass. See `docs/PLATFORM_DIRECTION.md` ?2 for the 3-signal adaptive quality direction.

## 3. Why Disk Bytes Mislead (VRAM Estimation Formula)

Compressed JPEG/PNG/WebP bytes hide the real GPU memory footprint. Every uncompressed texture uploaded to WebGL expands to RGBA8 plus mipmaps:

```text
estimatedTextureVramBytes = width * height * 4 * (4 / 3)
```

For example, a single `1024x1024` JPEG may weigh ~150–250 KB on disk, yet expands to **5.33 MB** (binary MiB) of GPU VRAM. `exterior_aircon_unit.glb` is 2.77 MB on disk, but embeds **12 × 1024×1024** textures (**64.47 MB** decoded VRAM including geometry) — exceeding the entire 32 MB mobile budget by itself.

> Note: compressed GPU formats (such as KTX2 / BasisU or runtime-transcoded textures) lower actual VRAM. `tools/check-asset-budget.mjs` marks assets using WebP/KTX2 with `*` to flag that caveat.

## 4. Realistic-Character Policy

- **Style consistency:** Brooklyn characters (`character_static`, `character_rigged`) must use a **realistic** visual style matching the 1980s street atmosphere. Do not mix cartoon or low-poly stylized characters into Brooklyn.
- **Licensing & sourcing caution:** Prefer `CC0-1.0`. `CC-BY` is permitted only with creator name (not sponsor/donor), source URL, license name/version, and modification note recorded in `THIRD_PARTY_LICENSES.md`. Non-commercial (`NC`), unlicensed, and editorial-only assets are strictly prohibited.
- **Pilot before rollout:** Import and browser-verify **one** pilot character (materials, rig, lighting, performance, and `check-asset-budget.mjs --strict`) before adding a crowd.
- **LOD & skinning caps:** Pair realistic walkers with `LOD1` shells (`<= 1,200` tris) and respect `maxActiveSkinnedCharacters` (`5` mobile / `12` desktop) via `scheduler.selectActiveAnimatedIds(observer, outIds)`.

## 5. Streaming & Residency Architecture

- **Do not split small props into dozens of GLBs:** Splitting simple street furniture into many tiny files multiplies HTTP round-trips and draw calls with no VRAM savings.
- **Do not churn instanced props:** Repeatable props (`lamp`, `bench`, `trash`, `aircon`) use `residency: "shared-persistent"`. They load once through the concurrency-capped priority queue and stay resident for the whole session until `disposeAll()`.
- **Stream heavy/unique assets (`streamable`):** Unique vehicles, heavy hero props, and realistic characters step through `proxy` (stage 0, instant procedural, 0 bytes) -> optional `lod1` (stage 1) -> `lod0` (stage 2) using:
  - 3-signal priority (velocity-lookahead distance, forward-cone dot bias, screen-space relevance × class `priorityWeight`).
  - Hysteresis (`enterRadius` / `exitRadius`, default `1.3×`) and `minHoldMs` dwell cooldown (`3500` ms) to eliminate pop-in/out thrashing.
  - Bounded exponential retry backoff (`2s -> 6s -> 18s`, max 3 retries) keeping the prior stage or proxy visible.
  - Per-`(assetId, stage)` monotonic epoch tokens + `AbortController` cancellation so stale completions never attach or leak.
  - Shared-key `refCount` deduplication so backing resources dispose via `disposeObject3D` only when `refCount === 0`.
  - Two-phase LRU byte-budget eviction: downgrade/reap `lod0 -> lod1` first (Phase 1), and only evict `lod1 -> proxy` if still over budget (Phase 2).
- **No blank flicker:** `asset-stream-adapter.js` attaches the newly committed stage before removing the previous stage or hiding the proxy.
- **Zero-allocation hot paths:** `update()` and `selectActiveAnimatedIds()` reuse preallocated scratch buffers and caller-owned `outIds`.

## 6. Ratchet Workflow & Blender Optimization Checklist

Existing oversized assets are locked at their current measured ceilings in `config/asset-budget.json` under `legacyExceptions`:

```bash
node tools/check-asset-budget.mjs           # Ratchet gate (must exit 0)
node tools/check-asset-budget.mjs --strict  # Full overage table vs targets
node tools/check-asset-budget.mjs --json    # Machine-readable output
```

When running the upcoming Blender CLI optimization pass:

1. Decimate geometry to meet class `maxTriangles` (and emit `LOD1` for vehicles and characters).
2. Merge primitives and bake/combine materials to meet `maxPrimitives` and `maxMaterials`.
3. Downscale embedded prop and character textures to `512px` (`1024px` max for vehicles, trees, and standalone tiling PBR maps).
4. Strip badges, brand logos, and license plates directly inside `renault-5.glb`.
5. Remove `KHR_materials_transmission` glass materials (use alpha/opacity glass instead).
6. Downsample `qwantani_dusk_2_puresky_2k.hdr` to `1024px` width (`<= 900 KB`).
7. Re-run `node tools/check-asset-budget.mjs`, remove entries flagged `ready to graduate from legacyExceptions`, and update `public/assets/PROVENANCE.json` sha256 hashes.

## 7. Future `spatial-aoi.js` Integration Seam

`asset-stream-scheduler.js` accepts plain `(x, z)` coordinates and an optional `candidateIds` filter in both `update(observer, nowMs, { candidateIds })` and `selectActiveAnimatedIds(observer, outIds, { candidateIds })`. When `spatial-aoi.js` (`feat/net-foundation`) feeds visible entity IDs, the scheduler will restrict streaming and animation budgets to the active Area of Interest without changing scheduler internals.
