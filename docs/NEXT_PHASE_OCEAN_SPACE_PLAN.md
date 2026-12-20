> **SUPERSEDED:** Superseded by [docs/THREE_JS_MIGRATION_PLAN.md](./THREE_JS_MIGRATION_PLAN.md) after the decision to adopt locally vendored Three.js + cannon-es + CC0 glTF 2.0 assets. Retained for historical reference only (do NOT wire raw WebGL 1 ocean/space shaders).

# Next Phase Plan — Ocean & Space WebGL Vertical Slices

> **Status:** Planning document only (no edits to `public/src/world-renderer.js`, `public/src/renderer/**`, `public/worlds/**`, or travel gates yet).
> **First vertical-slice targets:** `real-world:ocean:harbor-reef-dive` (`public/worlds/real-world/ocean/harbor-reef-dive.json`) and `real-world:space:solar-orbit` (`public/worlds/real-world/space/solar-orbit.json`).
> **Goal:** Render both environments cleanly in WebGL 1 (`glError === 0`, desktop `1280x720` + mobile `390x844`), support safe vehicle/camera handoff and round-trip transitions with Brooklyn, and keep the remaining 9 expansion worlds gated until these 2 slices pass.

---

## 1. Exact Target Files

### New Renderer Modules (under `public/src/renderer/`)
- `public/src/renderer/expansion-gl.js` — Shared WebGL 1 helper for CPU-built indexed meshes from `public/src/expansion-meshes/mesh-core.js` (`positions`, `normals`, `uvs`, `colors`, `indices`), `Uint16Array` index upload, `OES_element_index_uint` feature detection/fallback, safe shader compilation, and GL state save/restore.
- `public/src/renderer/underwater-pass.js` — Builds and renders `environment === "ocean"` scenes using `biomes/underwater-scene.js`, `expansion-meshes/underwater-meshes.js`, `expansion-meshes/underwater-shaders.js`, and `expansion-meshes/vehicle-meshes.js` (`buildSubmarineMeshes`).
- `public/src/renderer/space-pass.js` — Builds and renders `environment === "space"` scenes using `biomes/space-scene.js`, `biomes/orbital-mechanics.js`, `expansion-meshes/space-meshes.js`, `expansion-meshes/space-shaders.js`, and `expansion-meshes/vehicle-meshes.js` (`buildSpaceshipMeshes`).

### Existing Files to Modify Minimally (when executing the phase)
- `public/src/renderer/world-scene-builder.js` — Branch `buildWorldScene` on `data.environment === "ocean"` / `"space"` (delegating to `underwater-pass.js` / `space-pass.js`); extend `disposeWorldResources` to delete all ocean/space VBOs, IBOs, and disable attribute arrays before restoring GL state.
- `public/src/world-renderer.js` — Branch `renderFrame` on `world.environment` (`"ocean"` / `"space"` / street default); adjust projection `near`/`far` for space (`far` large enough for rebased orbital bodies without depth precision collapse).
- `public/src/app/world-travel.js` — Allowlist ONLY `real-world:ocean:harbor-reef-dive` and `real-world:space:solar-orbit` in `travelThroughMenu` and `transitionThroughPortal`; reconcile portal schema (`targetWorldId` + 3D `[x, y, z]` vs Brooklyn `targetWorld` + 2D `[x, z]`); validate `realmType` / `realmGate: true`.
- `public/src/app/ui-panels.js` — Update `isUnrenderedExpansionWorld` to allowlist ONLY `real-world:ocean:harbor-reef-dive` and `real-world:space:solar-orbit` in `#menu-panel` (other 9 remain hidden).
- `public/src/app/input-controller.js` — Route movement/look input to `submarine-controller.js` or `spaceship-controller.js` when `world.environment` is `"ocean"` or `"space"`, calling `normalizeControlInput` on `blur`, `pointercancel`, and `visibilitychange`.
- `public/src/app.js` — Wire optional camera-rig / vehicle stepping hooks into the existing `requestAnimationFrame` loop without coupling `app.js` to shader or mesh internals.

*(Do NOT touch `public/src/experimental/physics/**`, `public/src/core/physics-adapter.js`, `public/src/prop-inspector.js`, `public/src/inspect-rotation.js`, or `public/src/pillars/**` internals.)*

---

## 2. Shader, Buffer & Draw-Call Wiring Boundaries

### 2.1 Indexed Mesh Bridge vs Street Interleaved Pipeline
- Existing Brooklyn street geometry packs interleaved 48-byte vertices (`position[3]`, `normal[3]`, `color[4]`, `animation[2]`) and draws with `gl.drawArrays(gl.TRIANGLES, ...)`.
- `expansion-meshes/mesh-core.js` outputs separate typed arrays: `positions`, `normals`, `uvs`, `colors`, and `indices`.
- Keep the two buffer pipelines cleanly separated inside `expansion-gl.js` so street shaders and `world-renderer.js` vertex strides are never altered:
  - Enforce WebGL 1 `UNSIGNED_SHORT` index limit (**65,535 vertices per draw mesh**).
  - Query `gl.getExtension("OES_element_index_uint")` once at renderer startup; if absent and a mesh exceeds 65,535 vertices, split or reject cleanly with a warning instead of truncating indices.

### 2.2 Underwater Shaders (`expansion-meshes/underwater-shaders.js`)
Compile lazily when entering the first `"ocean"` world (zero startup cost for Brooklyn):
1. `UNDERWATER_FOG_VERTEX` / `UNDERWATER_FOG_FRAGMENT`:
   - Uniforms: `uProjection`, `uView`, `uModel`, `uWaterColor`, `uSunColor`, `uFogDensity`, `uLightLevel`, `uCausticIntensity`.
   - Drives seafloor (`buildTerrainMesh`), shipwrecks (`buildShipwreckMesh` — `harbor-tugboat`, `harbor-freighter`), dive dock/shack, and fish bodies (`buildFishBodyMesh`).
   - `FLORA_SWAY_VERTEX` / `FLORA_SWAY_FRAGMENT`:
     - Requires **`aSwayWeight`** float attribute alongside `aPosition`, `aNormal`, `aUv`.
     - Upload the per-vertex `mesh.swayWeights` `Float32Array` directly when present (`buildKelpFrondMesh` in `public/src/expansion-meshes/underwater-meshes.js` already computes `Math.pow(clamp(y / maxY, 0, 1), 1.4)`). Fall back to deriving `aSwayWeight` deterministically from `uv.y` (`0` at holdfast, `1` at tip) only when a mesh omits `swayWeights` (for example `buildCoralClusterMesh`).
3. `CAUSTIC_OVERLAY_VERTEX` / `CAUSTIC_OVERLAY_FRAGMENT`:
   - Blended overlay pass over seafloor/surface plane (`gl.enable(gl.BLEND)`, `SRC_ALPHA`/`ONE_MINUS_SRC_ALPHA`, `depthMask(false)`, then restore `depthMask(true)` and `gl.disable(gl.BLEND)`).
4. `SONAR_SWEEP_VERTEX` / `SONAR_SWEEP_FRAGMENT`:
   - Activated only when sonar ping state (`startSonarPing`/`stepSonar`) is active; renders expanding ring decal and restores blend state.

### 2.3 Space Shaders (`expansion-meshes/space-shaders.js`)
Compile lazily when entering the first `"space"` world:
1. `STAR_TWINKLE_VERTEX` / `STAR_TWINKLE_FRAGMENT`:
   - Fed directly by `packStarfieldVertices(starfield)` (`700` stars in `solar-orbit.json` with `aPosition`, `aColor`, `aSize`, `aPhase`).
   - Draw as `gl.POINTS` with additive blending (`SRC_ALPHA`, `ONE`) and `depthMask(false)`.
2. `ATMOSPHERE_LIMB_VERTEX` / `ATMOSPHERE_LIMB_FRAGMENT`:
   - Back-scaled Fresnel shell around Earth and Moon (`buildOrbitalSphereMesh`) after `rebaseToOrigin`.
3. `WARP_STREAK_VERTEX` / `WARP_STREAK_FRAGMENT`:
   - Optional local transit tunnel (`buildWarpTunnelMesh`, `visualLength: 80`, `originRebase: true`).
4. `LANDING_CHEVRON_VERTEX` / `LANDING_CHEVRON_FRAGMENT`:
   - Pulsing station docking markers (`buildLandingPadMarkerMesh`).

### 2.4 Instancing Fallback Strategy
- Query `gl.getExtension("ANGLE_instanced_arrays")` once.
- **If unavailable (or for low-overhead vertical slice):**
  - Static flora (`90` items in `harbor-reef-dive.json`): merge transformed CPU copies once via `mergeMeshes` (single static draw call).
  - Dynamic fish schools (`28 + 14 + 6 = 48` fish) and hydrothermal vents (`1` vent): unpack `packFishInstances` / `packVentInstances` transforms and loop `gl.uniformMatrix4fv(uModel, ...)` + `gl.drawElements(...)` (`<= 48` draws, easily within mobile WebGL 1 budget).
- **If available:** upgrade fish/flora to instanced attribute divisors in a follow-up perf pass (no requirement for vertical slice 1).

### 2.5 Origin Rebasing & Space Projection Precision
- `solar-orbit.json` defines `dimensions.radius: 50000`, `earth.radius: 6371`, and `moon` orbit `semiMajorAxis: 20000`.
- Street projection uses `near = 0.15, far = 180` — insufficient for space.
- Keep authoritative observer/body positions in float64 world space. Each frame call `rebaseToOrigin(observerPos, bodies)` (`public/src/biomes/orbital-mechanics.js`) so uploaded coordinates stay inside float32 safe bounds (`|coord| <= 4096`).
- Scale distant orbital spheres logarithmically or clamp visual proxy distance inside `[500, 3500]` with `near = 0.5, far = 6000` so depth buffer resolution remains crisp and `isFloat32Safe()` holds for every vertex uploaded to WebGL 1.

---

## 3. Camera Rig & Vehicle / Controls Handoff

- **Camera Rig (`public/src/camera/camera-rig.js`):**
  - Ocean (`harbor-reef-dive`): default `third-person` behind submarine/diver (`resolveCameraObstacleClamp` against wreck & dock AABBs); optional `first-person` cockpit view.
  - Space (`solar-orbit`): default `third-person` chase camera behind spaceship (or orbital station dock anchor); smooth pitch/yaw with quaternion orientation from `spaceship-controller.js` (`no gimbal lock`).
- **Vehicles (`public/src/vehicles/`):**
  - `harbor-reef-dive`: mount/dismount via `vehicle-contract.js` (`walk` ↔ `submarine` gated at `harbor-dive-dock` radius `5`); `stepSubmarine` drives ballast buoyancy, quadratic drag, seafloor/surface clamps (`maxDepth: 42`), pressure warning (`20–42m`), floodlight, and sonar.
  - `solar-orbit`: `stepSpaceship` drives assisted/inertial quaternion flight, speed regime caps, boost energy, and landing/docking envelope around `orbital-station-alpha`.
- **Stuck-Input Guard:** Route `blur`, `pointercancel`, and `visibilitychange` through `normalizeControlInput(null)` so throttles, dives, and rolls always reset to neutral.

---

## 4. Portal-Schema Reconciliation & `realmType` Separation

| Schema | Brooklyn (`era`) | Ocean / Space (`real-world` / `fiction`) |
| --- | --- | --- |
| World target key | `targetWorld` (relative path / alias) | `targetWorldId` (`greenpoint-1984`, `lunar-base`, `earth-launchpad`) |
| Portal position | 2D `[x, z]` | 3D `[x, y, z]` |
| Cross-realm guard | `targetRealmType` | `realmGate: true` |

- Add a pure `normalizePortalEntry(portal, worldRegistryIndex)` helper in `public/src/app/world-travel.js` (or `world-registry.js` in a dedicated commit) that maps `targetWorldId` → canonical registry `path` + `realmType`, supports both 2D and 3D proximity checks, and refuses un-gated cross-realm hops.
- Preserve strict `realmType` separation: `harbor-reef-dive` (`real-world:ocean`) ↔ `greenpoint-1984` (`era:1980s`) carries `realmGate: true` and must display an explicit labeled transition notice.
- Portals inside `solar-orbit.json` targeting `lunar-base` (still-gated expansion world) or `earth-launchpad` (external hub not in the 11 shipped expansion worlds) must stay gracefully refused during vertical slice 1 with a clean `"Coming soon — world not yet enabled in 3D renderer"` toast instead of breaking or triggering a 404.

---

## 5. WebGL Resource Disposal Contract

On every transition (`Brooklyn → ocean`, `ocean → Brooklyn`, `ocean → space`, `space → Brooklyn`):
1. Build the new scene buffers/programs first; on error, keep the previous world intact.
2. Disable every vertex attribute array enabled by either street or expansion shaders (track the active program's attribute locations in a `Set`).
3. Call `gl.deleteBuffer` for every ocean/space VBO and IBO (`seafloor`, `wrecks`, `flora`, `fish`, `vents`, `caustics`, `sonar`, `starfield`, `orbitalBodies`, `stations`, `warpTunnel`, `vehicle`).
4. Delete any lazily allocated textures and reset `blend`/`depthMask`/`cullFace` to street defaults (`gl.disable(gl.BLEND)`, `gl.depthMask(true)`, `gl.enable(gl.DEPTH_TEST)`).
5. Dispose/reset `vehicle` and `cameraRig` state so driving/diving velocity never leaks across realms.

---

## 6. Selective Travel-Gate Release

- Allowlist strictly:
  ```js
  const RENDERABLE_EXPANSION_WORLD_IDS = new Set([
    "real-world:ocean:harbor-reef-dive",
    "real-world:space:solar-orbit"
  ]);
  ```
- `ui-panels.js` exposes ONLY those 2 expansion entries in `#menu-panel` alongside Brooklyn worlds.
- `world-travel.js` rejects all other 9 expansion world IDs/paths before closing the menu or building geometry.
- Update `tests/split-app.test.mjs` travel-menu test ONLY when those 2 slices are wired (asserting the 2 allowed IDs appear and the other 9 stay blocked).

---

## 7. Mobile DPR & Performance Risks

- Preserve the existing DPR caps: `1.5` max on `(pointer: coarse)`, `2.0` max on desktop, scaled by `ctx.renderQuality.scale` (`0.6–1.0`).
- Ocean caustics & additive starfields increase fragment fill rate on mobile GPUs:
  - Keep seafloor resolution at `48x48` (`~4,608` triangles, well under `65,535` verts).
  - Honor `prefers-reduced-motion` (reduce flora sway amplitude, warp streak motion, and camera bob).
  - Target `<= 65` draw calls per frame in `harbor-reef-dive` and `<= 25` in `solar-orbit`.

---

## 8. CDP `glError === 0` Acceptance Checklist

Run in Headless Chrome (`1280x720` desktop + `390x844` mobile, profile strictly in `%TEMP%`):
- [ ] `index.html` boots to `WORLD ONLINE`, `glError === 0`, 0 console/page errors.
- [ ] Travel Brooklyn → `harbor-reef-dive`: realm gate notice visible, seafloor/wrecks/kelp/fish render, `glError === 0`, submarine mounts/moves/dives, surface-return portal visible.
- [ ] Travel `harbor-reef-dive` → `solar-orbit`: starfield/Earth/Moon/station render, no depth z-fighting or float32 jitter, spaceship turns cleanly with quaternions, gated portals (`lunar-base`, `earth-launchpad`) refuse gracefully, `glError === 0`.
- [ ] Travel `solar-orbit` → Brooklyn: street lighting/labels/patrols/car restore intact, `glError === 0`, zero leaked buffers or stuck keys.
- [ ] Repeat at `390x844` touch viewport: no horizontal overflow, twin-stick controls visible and responsive.
- [ ] Automated gates pass (`node --test tests/*.test.mjs`, `node tools/build-repo-map.mjs --check`, `git diff --check`, 0 import cycles).

---

## 9. Unlock Path for the Remaining 9 Expansion Worlds

Only after both vertical slices pass Section 8:
1. **Ocean batch (real-world → fiction):** `coral-atoll-lagoon`, then `abyssal-trench` and `sunken-arch-sanctuary` (add bioluminescent glow tint uniform + deeper fog curve).
2. **Planetary surface batch:** `lunar-base`, `mars-jezero-outpost`, `kepler-outpost` (wire `buildPlanetLodTiles` + `generatePlanetSurface` flat landing pads + scatter; enforce fiction-only scatter guard on `real-world` worlds).
3. **Orbital/ring/nebula batch:** `saturn-ring-station` (wire `buildPlanetaryRingMesh`), `europa-ice-citadel`, `amber-nebula-relay`.
4. Flip each world into `RENDERABLE_EXPANSION_WORLD_IDS` one validated batch at a time, adding a CDP check per batch.
