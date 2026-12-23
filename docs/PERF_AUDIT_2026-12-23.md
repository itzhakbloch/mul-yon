# Performance Audit — 2026-12-23

**Scope:** Brooklyn street worlds (Atlantic Ave / Greenpoint), Ocean Harbor Reef round-trip, live telemetry, static asset budget, and a savings roadmap to get under the **32.00 MB mobile** VRAM budget.
**Branch:** `audit/perf-live-harbor-reef` (audited base `4c81521`; includes fix commit `4315cb0`).
**Mode:** Read-only audit. No production, test, tool, config, or asset files were changed.
**Run status:** **LIVE BROWSER RUN COMPLETED** plus static audit. All temporary automation, profiles, and raw dumps were created outside the repository and deleted after the run.

All MB values below are binary megabytes (`1 MB = 1,048,576 bytes`), matching `tools/check-asset-budget.mjs` and `public/src/diag/perf-telemetry.js`.

---

## 1. Executive Summary

| Measurement | Mobile | Desktop |
| --- | ---: | ---: |
| Static strict asset budget (`check-asset-budget --strict`) | 49.69 MB / 32.00 MB (**+17.69 MB over**) | 49.69 MB / 64.00 MB (14.31 MB headroom) |
| Live Atlantic Ave telemetry snapshot (settled PBR, GLBs still in flight) | **50.34 MB** (+18.34 MB over) | **62.34 MB** (1.66 MB headroom) |
| Live Harbor Reef telemetry snapshot | 11.33 MB | 11.33 MB |

**Key conclusions**

1. **Both budget views undercount the real scene, from opposite directions.**
   - The static checker counts the 6 shared-persistent GLBs, 15 standalone PBR JPGs, and the HDRI **source** (`25.69 + 20.00 + 4.00 = 49.69 MB`), but does not count procedural canvas textures, the sun shadow map, or the runtime PMREM environment target.
   - The live scene breakdown counts the settled procedural canvases (`26.34 MB`), local PBR maps (`20.00 MB`), and sun shadow map (`4.00 MB` mobile / `16.00 MB` desktop), but the headless SwiftShader run sampled while the 6 GLBs were still in flight (`localModelCount: 0`, scheduler `loading: 2` desktop / `loading: 1, queued: 1` mobile). Those pending GLBs add **25.69 MB static-estimated** once placed.
   - The live PMREM entry is counted as 1 `hdrPmremRenderTarget` but reports `0 B` because its render-target image has no readable width/height; its real GPU allocation is a live telemetry blind spot.
   - Combining the static pending GLB payload with the measured mobile runtime snapshot puts all-in mobile residency around **76+ MB** before even correcting the PMREM blind spot. This is far worse than the static +17.69 MB warning suggests.

2. **The gap is closable, but the static ledger alone is not the whole target.**
   - Downsampling embedded 512px maps in the 5 shared-persistent street-prop GLBs 512 -> 256 saves **18.00 MB static-estimated** and brings the strict static checker to **31.69 MB** (0.31 MB under 32.00). This closes the checker warning, not the full runtime budget, because procedural canvases, shadow maps, and PMREM sit outside that ledger.
   - Downsampling the 15 local PBR maps 512 -> 256 on the mobile tier saves **15.00 MB live-measured basis** (the static texture bucket would also drop 20.00 -> 5.00 MB if files are replaced globally).
   - Capping the 14 per-building signboards (currently 1536x120) saves **10.79 MB live-measured basis**.
   - Applying opportunities 1-5 together reduces the measured mobile snapshot from 50.34 MB to **~15.72 MB**, plus **~7.69 MB static-estimated** for the reduced pending GLB payload: **~23.4 MB + the unreported PMREM target**, leaving roughly **8.6 MB** of headroom under 32.00 MB before PMREM.

3. **Commit `4315cb0` fixes are verified live.**
   - `shadowMap` is now its own telemetry bucket: 1 texture in both street and ocean scenes, correctly sized (`2048x2048 = 16.00 MB` desktop, `1024x1024 = 4.00 MB` mobile, `1024x1024 = 4.00 MB` in Harbor Reef).
   - Sidewalk/stone procedural texture deduplication is present in source and in the live inventory (one sidewalk set shared by `stoneTex`; targeted tests pass 25/25).
   - One related dedup/disposal miss remains: an untagged `mulchMat` in `brooklyn-street-props.js` still binds the old procedural asphalt `bumpMap`, keeping a **1.33 MB** `512x512` canvas alive after the local PBR swap.

4. **Round-trip leak check: no geometry or texture leaks found in Harbor Reef, Greenpoint, or Atlantic.**
   - Harbor Reef revisit: geometry delta `0`, texture delta `0`, program count `+3` (desktop and mobile identically).
   - Greenpoint revisit: geometry `0`, textures `0`, programs `0`.
   - Atlantic revisit: geometry `0`, textures `0`, programs `+8` (desktop and mobile identically).
   - The program-only warnings are shader-program-cache counter deltas. They are likely amplified by the baseline snapshot being taken immediately after the first synchronous render, before async HDR/PBR/model loading and later shader variant compilation settle. Recommend moving the baseline capture after settle frames (or comparing only after first world has completed streaming) to remove false-positive program warnings.

---

## 2. Live Browser Run

### Environment

| Item | Value |
| --- | --- |
| Browser | Google Chrome `159.0.8154.108`, headless |
| Graphics | ANGLE SwiftShader (`--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`) |
| Node | `v24.18.0` |
| Server | local `node server.js` |
| Desktop profile | `1280x800`, DPR `1`, `(pointer: coarse)` false |
| Mobile profile | `390x844`, emulated `devicePixelRatio` 2 capped by the renderer to effective DPR `1.5` (canvas `585x1266`), touch emulation, `(pointer: coarse)` true |
| Renderer | Three.js PBR (`engine: "three"`), `glError: 0` in every capture |
| Console | Zero console errors/exceptions/network failures in both profiles |

**Caveat:** SwiftShader is a CPU rasterizer, so frame-rate numbers here are not representative of real GPUs and are not used for performance conclusions. Draw calls, triangles, lights, memory counts, texture inventory, and leak deltas are valid structural measurements.

### Navigation sequence (both profiles)

`Atlantic initial -> Harbor Reef 1 -> Greenpoint 1 -> Harbor Reef 2 -> Greenpoint 2 -> Atlantic 2`

Travel used the live stage hook `__MULYON_STAGE2B__.travelTo(...)`; Harbor Reef returned through the `greenpoint-1984` target in the same sequence used by the portal flow. All captures reported the expected world path and environment (`street` / `ocean`).

### Scene telemetry

| World / capture | Profile | Geometries | Textures (`renderer.info`) | Programs | Calls | Triangles | Breakdown textures | Breakdown est. VRAM | Breakdown by kind |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Atlantic initial | desktop | 282 | 66 | 40 | 594 | 224,752 | 68 | 62.34 MB | 51 canvas, 15 loaded, 1 PMREM, 1 shadow |
| Atlantic second | desktop | 282 | 66 | 44 | 593 | 224,740 | 68 | 62.34 MB | same |
| Atlantic initial | mobile | 199 | 58 | 37 | 402 | 179,878 | 68 | 50.34 MB | same |
| Atlantic second | mobile | 200 | 58 | 41 | 408 | 180,206 | 68 | 50.34 MB | same |
| Greenpoint first | desktop | 270 | 65 | 44 | 540 | 201,430 | 68 | 62.34 MB | same |
| Greenpoint first | mobile | 184 | 59 | 43 | 333 | 146,616 | 68 | 50.34 MB | same |
| Harbor Reef first | desktop | 189 | 14 | 33 | 294 | 143,868 | 14 | 11.33 MB | 13 canvas, 1 shadow |
| Harbor Reef first | mobile | 134 | 11 | 32 | 176 | 135,520 | 14 | 11.33 MB | 13 canvas, 1 shadow |

Atlantic structural scene (both profiles, breakdown): 574 visible meshes, 102 hidden, 123 instanced meshes (2,365 instances), 574 draw-equivalent, 123 shadow casters, 167,038 triangles; 7 lights (1 shadow-casting directional, 1 hemisphere, 1 spot, 4 pooled point lights). Largest repeated draw groups: `parallel-street-greenpoint-1984` (71 calls), `person-patrol` (59), `person-head` (43), `BoxGeometry` (35), `CylinderGeometry` (25).

Harbor Reef: 236 visible meshes desktop / 237 mobile, 17 instanced (778 instances), 56 shadow casters, ~98k breakdown triangles; 5 lights (2 directional, 1 hemisphere, 1 spot, 1 point). Scene content reported by diagnostics: 2 wrecks, 103 kelp, 145 corals, 220 seagrass, 108 fish, 32 tropical fish, 70 baitfish, 12 creatures, 1 vent, 140 bio-specks, 1 portal.

### Frame stats (SwiftShader only — not GPU-representative)

| Profile | Frames | Window | Avg FPS | p50 | p95 | p99 | Frames > 33 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desktop | 74 | 120.9 s | 0.61 | 543.7 ms | 6,844.1 ms | 9,777 ms | 73 / 74 |
| Mobile | 79 | 98.1 s | 0.81 | 343.9 ms | 8,839.7 ms | 10,613 ms | 75 / 79 |

These numbers reflect CPU rasterization of a 1280x800 / 390x844 client viewport (render buffers 1280x800 and 585x1266 at effective DPR 1 / 1.5); they should not be used to compare world complexity on real hardware.

### Why the live sample is missing GLB VRAM

At every street capture, `__MULYON_STAGE2B__.getSceneStats()` reported `localModelCount: 0`, and the telemetry checkpoint snapshot reported:

- Desktop: `registered: 6, loading: 2, queued: 0, loaded: 0, managedBytes: 0`
- Mobile: `registered: 6, loading: 1, queued: 1, loaded: 0, managedBytes: 0`

The 15 local PBR JPGs did finish loading (`loadedImageOrGlb: 15`, all `512x512` with mipmaps). At capture time the 6 shared-persistent GLBs had not been committed, so their texture/geometry VRAM is not included in the live breakdown totals above. The headless SwiftShader loop rendered at under 1 fps, which likely kept scheduler updates from advancing before sampling; on real hardware these persistent props should commit. The static budget accounts for them; treat the live breakdown as a **settled local-PBR + procedural + shadow snapshot excluding pending GLB payload**.

---

## 3. Verification of Commit `4315cb0`

Commit `4315cb0` (`fix(perf): deduplicate sidewalk textures and separate shadowMap telemetry`, merged via `171d98b`) was verified against source, unit tests, and live telemetry.

### 3.1 Separate `shadowMap` telemetry bucket — verified

`public/src/diag/perf-telemetry.js` classifies light shadow textures with a `shadowMap` hint and preserves the hint if the same texture object is seen again through material traversal. Live output:

| Scene | Profile | `shadowMap` count | Dimensions | Size |
| --- | --- | ---: | --- | ---: |
| Atlantic Ave | desktop | 1 | 2048x2048 | 16.00 MB |
| Atlantic Ave | mobile | 1 | 1024x1024 | 4.00 MB |
| Harbor Reef | desktop | 1 | 1024x1024 | 4.00 MB |
| Harbor Reef | mobile | 1 | 1024x1024 | 4.00 MB |

`byKind.shadowMap = 1` and `byKind.other = 0` in all captures; shadow maps no longer inflate `hdrPmremRenderTarget` or `other`.

### 3.2 Sidewalk procedural texture dedup — verified

`public/src/three/brooklyn-scene-adapter.js` creates one `createBrooklynSidewalkTextures(...)` set and reuses its maps for the `stoneTex` wrapper (`stoneTex = { map: sidewalkTex.map, bumpMap: sidewalkTex.bumpMap, roughnessMap: sidewalkTex.roughnessMap }`). The live scene dump found 51 procedural canvases and no duplicate sidewalk triplet; the only residual `512x512` procedural texture is the untagged `mulchMat` asphalt bump described in Section 6.

### 3.3 Targeted tests — pass

```
node --test tests/perf-breakdown-and-nav.test.mjs tests/three-stage2b-brooklyn.test.mjs
25 pass, 0 fail
```

Relevant passing checks include `brooklyn-scene-adapter: creates one sidewalk texture set and reuses it for stone (no duplicate maps)` and the three-stage adapter tests. (The Node canvas-mock run prints expected `document.createElementNS is not a function` texture-fallback warnings; all 25 tests pass.)

---

## 4. Static Asset Budget (Strict)

Command: `node tools/check-asset-budget.mjs --strict` — **22 files**, all per-file checks pass, grand total warning remains. The command exits `1` because strict mode treats the grand-total warning as failure.

| Bucket | Est. VRAM | Notes |
| --- | ---: | --- |
| Shared-persistent GLBs (6 files) | 25.69 MB | 5 street props + `renault-5.glb` |
| Standalone textures (15 JPGs) | 20.00 MB | 5 PBR surfaces x 3 channels, all 512x512 |
| HDRI (1 file) | 4.00 MB | `1024x512` RGBA16F budget estimate |
| Streamable | 0 B | Budget not currently exercised by these assets |
| **Grand total** | **49.69 MB** | Mobile budget 32.00 MB (**+17.69 MB**); desktop budget 64.00 MB |

### Shared-persistent GLB breakdown (from `parseGlbMetrics`)

| File | File size | Triangles | Prims | Mats | Embedded images | Texture VRAM | Geometry VRAM | Total EstVRAM |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| `modular_street_seating.glb` | 373.7 KB | 2,630 | 2 | 2 | 6 x 512 JPEG | 8.00 MB | 0.11 MB | **8.11 MB** |
| `exterior_aircon_unit.glb` | 276.9 KB | 1,419 | 2 | 2 | 3 x 512 + 3 x 256 JPEG | 5.00 MB | 0.06 MB | **5.06 MB** |
| `street_lamp_01.glb` | 158.9 KB | 1,433 | 2 | 2 | 3 x 512 JPEG | 4.00 MB | 0.05 MB | **4.05 MB** |
| `street_lamp_02.glb` | 172.9 KB | 1,439 | 2 | 2 | 3 x 512 JPEG | 4.00 MB | 0.06 MB | **4.06 MB** |
| `metal_trash_can.glb` | 254.9 KB | 1,399 | 1 | 1 | 3 x 512 JPEG | 4.00 MB | 0.04 MB | **4.04 MB** |
| `renault-5.glb` | 175.5 KB | 5,800 | 5 | 5 | 1 x 256x160 PNG | 0.21 MB | 0.16 MB | **0.38 MB** |

The VRAM problem in the GLB bucket is embedded texture resolution, not file size or geometry: the five street props carry **18 textures at 512x512**, each costing 1.33 MB decoded with mipmaps, for 24.00 MB of the 25.69 MB total.

---

## 5. Live Texture Inventory (Atlantic Ave / Greenpoint)

Extracted from the live Three.js scene on Atlantic Ave after the 15 local PBR maps finished loading. Total **68 textures** = **65,368,095 B (62.34 MB)** desktop / **52,785,183 B (50.34 MB)** mobile (only the shadow map changes on mobile).

### 5.1 Live scene texture breakdown

| Kind | Count | Desktop bytes | Desktop MB | Mobile bytes | Mobile MB |
| --- | ---: | ---: | ---: | ---: | ---: |
| `proceduralCanvas` | 51 | 27,619,349 | 26.34 | 27,619,349 | 26.34 |
| `loadedImageOrGlb` | 15 | 20,971,530 | 20.00 | 20,971,530 | 20.00 |
| `shadowMap` | 1 | 16,777,216 | 16.00 | 4,194,304 | 4.00 |
| `hdrPmremRenderTarget` | 1 | 0 (reported) | 0.00 | 0 (reported) | 0.00 |
| **Total** | **68** | **65,368,095** | **62.34** | **52,785,183** | **50.34** |

**Telemetry blind spot:** the PMREM entry is counted (`scene.environment`) but reports width/height `0x0` and therefore `0 B` under `estimateSceneTextureBytes`. Its actual GPU footprint is not represented in the live estimate, nor is the HDRI source texture in `scene.environment` after PMREM conversion. The live totals above are therefore lower bounds for environment lighting.

### 5.2 Procedural canvas inventory (51 textures, 27,619,349 B = 26.34 MB)

| Group | Count | Dimensions | Bytes | MB | Notes |
| --- | ---: | --- | ---: | ---: | --- |
| Building signboards | 14 | 1536x120 | 13,762,560 | 13.13 | Non-brownstone storefronts minus the one replaced by the Bauhaus facade (15 candidates -> 14); capped at `maxWidth: 1536` by `computeSignboardCanvasSize` |
| Storefront window sets | 9 | 256x256 | 3,145,734 | 3.00 | 3 variants x map/emissive/roughness |
| Storefront awnings | 2 | 256x128 | 349,526 | 0.33 | Primary + parallel block |
| Skyline facade | 2 | 512x256 | 1,398,102 | 1.33 | Map + emissive |
| Person faces | 5 | 256x256 | 1,747,630 | 1.67 | 5 iris palettes |
| Tree bark | 3 | 256x256 | 1,048,578 | 1.00 | Map + bump + roughness |
| Manhole covers | 3 | 256x256 | 1,048,578 | 1.00 | Map + bump + roughness |
| Foliage cluster | 1 | 256x256 | 349,526 | 0.33 | Tree canopies |
| Street name blades | 2 | 640x128 | 873,814 | 0.83 | Primary + parallel block |
| Newsstand signs | 2 | 533x128 | 727,724 | 0.69 | Primary + parallel block |
| Drain grates | 2 | 256x192 | 524,288 | 0.50 | Map + bump |
| Lane stripe | 1 | 128x512 | 349,526 | 0.33 | Road markings |
| Crosswalk | 1 | 512x128 | 349,526 | 0.33 | Road markings |
| Newspaper texture | 1 | 256x320 | 436,907 | 0.42 | Reader/newsprint sheet |
| Residual procedural asphalt bump | 1 | 512x512 | 1,398,102 | 1.33 | Still bound by untagged `mulchMat` after local PBR swap |
| Contact shadow | 1 | 128x128 | 87,382 | 0.08 | Shared ground AO |
| Soft particle | 1 | 64x64 | 21,846 | 0.02 | Bubbles / dust |
| **Total** | **51** | | **27,619,349** | **26.34** | |

Group names map each live canvas dimension to its source factory (for example crosswalk 512x128, lane stripe 128x512, storefront signboards 1536x120); counts and byte sums come from the live scene dump. The 15 `loadedImageOrGlb` textures are the 5 local PBR surfaces x 3 maps (diffuse, normal, roughness) at 512x512 from `public/assets/textures/brooklyn/`, **1.33 MB each = 20.00 MB**.

### 5.3 Harbor Reef inventory (14 textures, 11,883,870 B = 11.33 MB)

13 procedural canvases totaling 7.33 MB (3 x `512x512` = 4.00 MB and 10 x `256x256` = 3.33 MB; the telemetry top-10 `largest` list shows only 6 of the 10 256px maps) plus one `1024x1024` shadow map = 4.00 MB. No loaded images/GLBs and no PMREM counted in Harbor. Mobile and desktop both use the 1024 shadow map for the ocean scene.

---

## 6. Top 5 Concrete Savings Opportunities

Estimates are ordered by mobile saving and are standalone vs the current baseline; they are additive because they target disjoint GPU resources. "Live-measured basis" means the current MB is measured from the live scene dump and the target MB is recalculated with the exact same telemetry formula (decoded RGBA8 + 4/3 mip chain unless otherwise noted). "Static-estimated" means the current MB comes from the static budget checker / GLB parser.

| # | Opportunity | Current | Target | Est. saving | Basis |
| --- | --- | ---: | ---: | ---: | --- |
| 1 | Downsample embedded 512px maps to 256px in the 5 shared-persistent street-prop GLBs (18 maps) | 25.69 MB GLB bucket | 7.69 MB | **-18.00 MB** | Static-estimated (exact `parseGlbMetrics` counts: 18 x 1.00 MB) |
| 2 | Downsample the 15 local Brooklyn PBR JPG maps 512x512 -> 256x256 on mobile (keep 512 on desktop if desired) | 20.00 MB live | 5.00 MB | **-15.00 MB** | Live-measured basis |
| 3 | Cap per-building signboard canvas width 1536 -> 512 (14 signs: 1536x120 -> 512x64 at `minHeight: 64`) | 13.13 MB live | 2.33 MB | **-10.79 MB** | Live-measured basis |
| 4 | Procedural trim: fix stale asphalt bump on `mulchMat`; windows 256->128; faces 256->128; skyline 512x256->256x128 | 26.34 MB procedural | 20.51 MB procedural | **-5.83 MB** | Live-measured basis |
| 5 | Mobile sun shadow map 1024 -> 512 (optional desktop 2048 -> 1024) | 4.00 MB mobile / 16.00 MB desktop | 1.00 MB / 4.00 MB | **-3.00 MB mobile / -12.00 MB desktop** | Live-measured basis |

### Cumulative effect

- **Measured mobile snapshot:** `50.34 - 15.00 - 10.79 - 5.83 - 3.00 = ~15.72 MB` (the 50.34 MB baseline already includes the 15 PBR JPGs, procedural canvases, and dynamic shadow map).
- **Pending GLB payload (static-estimated):** `25.69 - 18.00 = ~7.69 MB`.
- **All-in mobile estimate:** **~23.41 MB + the unreported PMREM target**, leaving roughly **8.6 MB headroom** under 32.00 MB before PMREM is measured.
- **Static ledger:** rows 1 + 2 reduce static EstVRAM from 49.69 MB to **16.69 MB** (**13.69 MB** with the optional 3.00 MB HDRI cut). Rows 3-5 are runtime-only reductions outside that ledger, which is why the static number alone must not be used as the mobile sign-off gate.

### Opportunity notes

1. **GLB embedded textures (static-estimated, -18.00 MB).** The 5 heavy GLBs contain 18 maps at 512x512 (`modular_street_seating` 6, `exterior_aircon_unit` 3, `street_lamp_01` 3, `street_lamp_02` 3, `metal_trash_can` 3), plus 3 already at 256x256 in the aircon. Re-exporting those 18 maps at 256x256 cuts each from 1.33 MB to 0.33 MB and drops the strict static grand total from 49.69 MB to **31.69 MB** — under the 32.00 MB static budget by 0.31 MB without touching anything else. This alone does not bring the actual mobile runtime under 32.00 MB because procedural canvases, shadow maps, and PMREM sit outside the static ledger; combine it with opportunities 2-5. Geometry/file-size budgets remain satisfied. Best done through the local asset pipeline (e.g., Blender/`@gltf-transform`) with provenance hash updates; visual check on the props is still required because they are hero street furniture.
2. **Local PBR maps on mobile (live-measured basis, -15.00 MB).** 15 maps x 512 -> 256 saves 1.00 MB per map. Total loaded PBR VRAM drops from 20.00 MB to 5.00 MB. This is the cleanest tiered win: keep 512 files for desktop and load 256 variants when `detectDeviceTier() === "mobile"`, or globally re-encode to 256 if desktop visual QA accepts it. If replacing files globally, the static texture bucket also drops 20.00 -> 5.00 MB.
3. **Signboards (live-measured basis, -10.79 MB).** `createSignboardTexture` uses `computeSignboardCanvasSize(meshWidth, meshHeight)` with `targetHeight: 128, maxWidth: 1536`; for 10m-deep storefronts the aspect ratio forces every sign to the 1536px cap. Each 1536x120 canvas costs 0.94 MB (983,040 B); 14 signs cost 13.13 MB and are the single largest procedural consumer. Reducing the building-sign `maxWidth` cap to 512 (with `minHeight: 64`) yields 512x64 canvases at 174,763 B each (2.33 MB total) — a 10.79 MB saving with the existing sign renderer. Lowering the shared default also slightly caps the 2 street-name blades and 2 newsstand signs, which only adds savings (not counted here). A second option is one shared atlas, but that requires UV changes per sign mesh; the maxWidth cap is a one-constant change.
4. **Procedural trims (live-measured basis, -5.83 MB total).**
   - Fix the stale asphalt bump: `mulchMat` in `public/src/three/brooklyn-street-props.js` binds `asphaltTex.bumpMap` without `tagBrooklynLocalPbrMaterial(..., "asphalt")`. Because it remains bound after the local PBR swap, `applyBrooklynLocalPbrBatch` cannot dispose the procedural asphalt bump map. Tagging it with `"asphalt"` (or setting `bumpMap = null` on swap for non-PBR mulch) releases the **1.33 MB** `512x512` canvas.
   - Window maps 256 -> 128 (9 maps): 3.00 -> 0.75 MB, **-2.25 MB**.
   - Person face maps 256 -> 128 (5 maps): 1.67 -> 0.42 MB, **-1.25 MB**.
   - Skyline map/emissive 512x256 -> 256x128 (2 maps): 1.33 -> 0.33 MB, **-1.00 MB**.
   - These changes keep the procedural canvas layer visually coherent at typical street camera distances; the signboard and face textures are low-detail painted overlays.
5. **Shadow map tier (live-measured basis, -3.00 MB mobile).** Mobile already halves the desktop shadow map to 1024x1024 (4.00 MB). Dropping mobile to 512x512 saves 3.00 MB (target 1.00 MB) and keeps the sun shadow; if mobile quality targets allow removing real-time shadows entirely in favor of the existing contact-shadow planes, the full 4.00 MB can be reclaimed. Desktop 2048 -> 1024 similarly frees 12.00 MB, giving desktop substantial headroom once GLB/PBR/signboard cuts are applied.

**Additional static-estimated win:** downscaling the HDRI source from `1024x512` (4.00 MB RGBA16F estimate) to 1K-equivalent `512x256` saves **3.00 MB** on the static budget. Caveat: the live runtime cost is the PMREM render target, which is currently reported as 0 B; lowering the HDR source alone may not shrink the PMREM target unless the PMREM cube size is also reduced or the procedural environment is retained instead. Measure the real PMREM allocation before counting this saving.

---

## 7. Leak Findings (Harbor Reef Round Trip)

Round-trip baselines are tracked per resolved world label (`brooklyn-1984`, `greenpoint-1984`, `harbor-reef-dive`) by `public/src/three/three-engine.js` / `renderer-probe.js`. The leak check compares the initial-load checkpoint snapshot with the revisit snapshot; those checkpoint snapshots are taken right after the first synchronous render, so they can be smaller than the settled `renderer.info` counts in Section 2 (async local assets and shader programs load afterward).

| World revisit | Profile | Geometries | Textures | Programs | Warnings |
| --- | --- | ---: | ---: | ---: | --- |
| Harbor Reef (`harbor-reef-dive`) | desktop | 189 -> 189 (`0`) | 14 -> 14 (`0`) | 30 -> 33 (`+3`) | `Program leak suspect: +3 programs (threshold 0).` |
| Harbor Reef (`harbor-reef-dive`) | mobile | 134 -> 134 (`0`) | 11 -> 11 (`0`) | 29 -> 32 (`+3`) | `Program leak suspect: +3 programs (threshold 0).` |
| Greenpoint (`greenpoint-1984`) | desktop | 157 -> 157 (`0`) | 51 -> 51 (`0`) | 39 -> 39 (`0`) | none |
| Greenpoint (`greenpoint-1984`) | mobile | 135 -> 135 (`0`) | 45 -> 45 (`0`) | 39 -> 39 (`0`) | none |
| Atlantic (`brooklyn-1984`) | desktop | 186 -> 186 (`0`) | 50 -> 50 (`0`) | 29 -> 37 (`+8`) | `Program leak suspect: +8 programs (threshold 0).` |
| Atlantic (`brooklyn-1984`) | mobile | 147 -> 147 (`0`) | 47 -> 47 (`0`) | 29 -> 37 (`+8`) | `Program leak suspect: +8 programs (threshold 0).` |

### Interpretation

- **No VRAM leak found in the tracked geometry/texture counters.** Harbor Reef, Greenpoint, and Atlantic all return to identical geometry and texture counts after full round trips on desktop and mobile. Harbor Reef leaves no extra procedural canvas, shadow map, or mesh behind.
- **Program counter warnings are not accompanied by geometry/texture growth, and are identical across desktop/mobile.** `three-engine.js` captures the first-load baseline immediately after the first synchronous `renderer.render` in `loadWorld`, while async HDR environment, local PBR texture swaps (`material.needsUpdate = true`), local GLB streaming, and later animation-frame shader variants can compile additional programs after that snapshot. The baseline is therefore a "first synchronous frame" snapshot, not a "settled world" snapshot. Greenpoint's program delta is 0, yet its settled `renderer.info.programs` at capture was 44 desktop / 43 mobile vs 39 in the checkpoint snapshot — direct evidence that checkpoint counters are captured before all shader programs finish compiling. The `+3` (Harbor Reef) and `+8` (Atlantic) program deltas are therefore consistent with baseline timing and shader-cache growth rather than leaked resources. Recommend capturing the baseline after a small settle window (or after the first N rendered frames / after local PBR `onBatchReady` and initial model placement) so program warnings measure true leaks instead of compile timing.
- **Heap numbers** are noisy under headless GC (including negative deltas), do not trigger warnings at the configured threshold, and are not treated as leaks.
- **Console/WebGL health:** zero console errors or exceptions, and `glError: 0` in every capture for both profiles.

---

## 8. Recommended Action Plan

1. **Immediate static-budget unblock (asset pipeline, static-estimated -18.00 MB):** re-export the five heavy street-prop GLBs with 512px embedded maps reduced to 256px; run the mandatory `node tools/check-asset-budget.mjs` ratchet gate and `node tools/check-asset-budget.mjs --strict`. Expected strict total: ~31.69 MB (passes the static mobile 32.00 MB check with 0.31 MB headroom). This alone does not satisfy actual mobile runtime — proceed with steps 2-4 and then verify with live telemetry. Update `PROVENANCE.json` hashes and `THIRD_PARTY_LICENSES.md` only if license/attribution metadata changes.
2. **Mobile tiered PBR (live-measured basis -15.00 MB):** serve 256px Brooklyn PBR JPG variants on mobile via `detectDeviceTier()`, keeping 512px on desktop if visual QA requires it. Ensure both variants are registered in `PROVENANCE.json` if new files are added.
3. **Signboard cap (live-measured basis -10.79 MB):** lower `computeSignboardCanvasSize` defaults / call-site cap from 1536 to 512 width for Brooklyn building signs, with a visual check that names remain legible at the 3.18m mounting height. This is outside the static asset budget, so fold procedural/procedural-shadow accounting into the budget model to prevent regressions.
4. **Procedural cleanup and mobile shadow (live-measured basis -5.83 MB and -3.00 MB):** tag `mulchMat` as `"asphalt"` so the stale procedural bump disposes; downscale window/face/skyline canvases; reduce mobile shadow to 512 once visual QA signs off. Also close the telemetry gaps: report the PMREM render target dimensions/bytes in `perf-telemetry.js` and include procedural canvases, shadow maps, and PMREM in the single budget view so static and live numbers cannot diverge again.
5. **Leak harness hygiene:** move the world baseline capture to a settled frame (after async PBR/model setup) before using program deltas as regression gates; keep geometry/texture zero-delta assertions as the hard gate.

---

## 9. Reproduction / Verification Notes

- Static budget: `node tools/check-asset-budget.mjs --strict` (22 assets, 49.69 MB grand total, +17.69 MB vs mobile 32.00 MB).
- Targeted tests: `node --test tests/perf-breakdown-and-nav.test.mjs tests/three-stage2b-brooklyn.test.mjs` (25 pass, 0 fail).
- Live harness: temporary CDP Node harness driving headless Chrome with SwiftShader against a local `server.js`; captured desktop/mobile round trips and a read-only scene texture inventory injection (via a temp-served, unmodified-repo interceptor) and cleaned up in `finally` (no repo artifacts, no production code edits).
- Repo hygiene: `node tools/build-repo-map.mjs --check` and `git diff --check` verified after report creation/regeneration; only `docs/PERF_AUDIT_2026-12-23.md` and the stale `docs/REPO_MAP.md` are committed on `audit/perf-live-harbor-reef`.
