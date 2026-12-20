# Three.js & Realistic 3D Migration Plan

> **Status:** Stage 2A and Stage 2B are merged on `master` (`34e3324`/`8e87948`, `1d4087c`) with `Three.js 0.187.0` and `cannon-es 0.20.0` vendored under `public/vendor/`; this document remains the blueprint for the remaining migration work.
> **Supersedes:** [`docs/NEXT_PHASE_OCEAN_SPACE_PLAN.md`](./NEXT_PHASE_OCEAN_SPACE_PLAN.md) (do **not** wire raw WebGL 1 ocean/space shaders).
> **Recovery Baseline:** Pre-cleanup repository snapshot tagged at `backup/pre-threejs-cleanup` (`85cab62`).

---

## 1. Stack Decision & Rationale

| Component | Target Role | Why Chosen | License Gate |
| --- | --- | --- | --- |
| **Three.js** | Realistic PBR rendering (`MeshStandardMaterial`, `MeshPhysicalMaterial`), HDR/PMREM IBL, real PCF shadow maps, glTF 2.0 (`GLTFLoader`), custom water/atmosphere `ShaderMaterial`, ACES filmic tone mapping | Mature pure-ESM runtime with zero bundler required, deep ecosystem, and strong maintainability for both human and AI-assisted development | `MIT` — verified `0.187.0` vendored under `public/vendor/three/` with its verbatim `LICENSE` |
| **cannon-es** | Lightweight 3D rigid-body physics (player capsule, vehicles, inspectable props, collision rays) | Pure-JS ESM — zero WASM MIME/subpath issues on GitHub Pages; kept behind a thin adapter (`public/src/three/physics-world.js`) so `Rapier` remains swappable later if profiling warrants it | `MIT` — verified `0.20.0` vendored under `public/vendor/cannon-es/` with its verbatim `LICENSE` |
| **`CC0` glTF 2.0 & PBR Textures** | Props, street furniture, vehicles, trees, shipwrecks, seafloor/planet PBR maps, golden-hour HDRI | Commercial-safe public-domain assets with zero attribution traps or editorial-only restrictions | **`CC0-1.0` strictly** — every asset logged in `public/assets/PROVENANCE.json` |

**Hard rules preserved:** zero external runtime CDNs, zero bundler/build chain required, subpath-safe relative paths (`./` / `../`) compatible with GitHub Pages, zero `GPL`/`AGPL`/`LGPL`/`CC-BY-NC`/editorial-only/unlicensed code or assets, and zero `innerHTML` with dynamic data. Every vendored package's exact version and verbatim `LICENSE` text must be recorded in [`../THIRD_PARTY_LICENSES.md`](../THIRD_PARTY_LICENSES.md) in the Stage 2 commit that downloads it.

---

## 2. Subpath-Safe Local Vendoring Layout (`public/vendor/` & `public/assets/`)

These directories are populated since Stage 2A (vendored `Three.js` and `cannon-es` plus tracked asset folders); keep this layout:

```text
public/
  vendor/
    three/
      three.module.js
      addons/
        loaders/
          GLTFLoader.js
          RGBELoader.js
        utils/
          BufferGeometryUtils.js
      LICENSE
      VERSION.txt
    cannon-es/
      cannon-es.js
      LICENSE
      VERSION.txt
  assets/
    models/        # CC0 glTF 2.0 (.glb) props, wrecks, vehicles, lamps, trees
    textures/      # CC0 PBR sets (albedo, normal, roughness, AO)
    hdri/          # CC0 environment maps (.hdr / .exr converted cleanly)
    PROVENANCE.json
```

### `public/assets/PROVENANCE.json` Schema (Mandatory)

Every file placed under `public/assets/` must have an entry validating:

```json
{
  "schemaVersion": 1,
  "allowedLicenses": ["CC0-1.0", "MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC"],
  "forbiddenLicenses": ["GPL", "AGPL", "LGPL", "CC-BY-NC", "editorial-only", "unlicensed"],
  "assets": [
    {
      "id": "<kebab-case-id>",
      "kind": "model",
      "path": "models/<name>.glb",
      "source": "<repository or creator site name>",
      "author": "<public creator name>",
      "license": "CC0-1.0",
      "url": "https://<verified-source-page>",
      "verifiedDate": "YYYY-MM-DD",
      "sha256": "<64 lowercase hex characters>"
    }
  ]
}
```

`kind` selects the directory and extension: `model` → `models/` (`.glb`, `.gltf`), `texture` → `textures/` (`.png`, `.jpg`, `.jpeg`, `.webp`, `.ktx2`), and `hdri` → `hdri/` (`.hdr`, `.exr`). Copyleft and non-commercial license families (`GPL`, `AGPL`, `LGPL`, `CC-BY-NC`) are rejected even when written as a more specific SPDX identifier.

### Subpath-Safe Module Loading

- Use relative ESM imports (`../../vendor/three/three.module.js`) **or** a static relative `<script type="importmap">` pointing strictly to `./vendor/three/three.module.js` and `./vendor/cannon-es/cannon-es.js` (never root-absolute `/vendor/...` and never `https://unpkg.com/...` or CDN URLs).
- Resolve all glTF/texture/HDRI URLs relative to `document.baseURI` so deployments under `https://<user>.github.io/<repo>/` work identically to `http://127.0.0.1:3456/`.

---

## 3. Side-by-Side Adapter Architecture (`public/src/three/`)

Keep the existing Brooklyn WebGL 1 renderer (`public/src/world-renderer.js` + `public/src/renderer/*`) working **untouched** during Stage 2A until the Three.js path demonstrably surpasses it visually in Chrome.

Proposed module layout:

- `public/src/three/three-engine.js` — Owns `THREE.WebGLRenderer`, ACES filmic tone mapping, DPR clamping, resize handler, `requestAnimationFrame` hook, `renderer.info` stats helper, and graceful WebGL-unavailable fallback UI.
- `public/src/three/asset-loader.js` — Wraps `GLTFLoader` + `RGBELoader` + `PMREMGenerator` with relative base-URI resolution, caching, and explicit disposal registry.
- `public/src/three/physics-world.js` — Thin wrapper around `cannon-es` exposing Mul-Yon-friendly body/collider/raycast calls so `Rapier` can replace it later without rewriting scene adapters.
- `public/src/three/ocean-scene-adapter.js` — Renders `environment === "ocean"` worlds (Stage 2A).
- `public/src/three/space-scene-adapter.js` — Renders `environment === "space"` worlds (Stage 2A).
- `public/src/three/brooklyn-scene-adapter.js` — Upgrades `atlantic-ave` & `greenpoint` with PBR materials, shadows, HDR IBL, `CC0` props, and `cannon-es` physics (Stage 2B).

### Pure Simulation Modules Reused Directly (Zero Duplication)

- `public/src/biomes/underwater-scene.js` (depth bands, flora scatter, wreck/dock anchors)
- `public/src/biomes/fish-schooling.js` (boids/schooling motion driving `THREE.InstancedMesh` matrices)
- `public/src/biomes/space-scene.js` (starfield, bodies, stations, warp tunnel parameters)
- `public/src/biomes/orbital-mechanics.js` (`rebaseToOrigin`, orbital positions, float32 safety)
- `public/src/vehicles/submarine-controller.js` (`stepSubmarine`, ballast buoyancy, floodlight, sonar)
- `public/src/vehicles/spaceship-controller.js` (`stepSpaceship`, quaternion orientation, regime caps, landing envelope)
- `public/src/camera/camera-rig.js` (third-person chase, first-person cockpit, obstacle clamping)
- `public/src/expansion-meshes/underwater-meshes.js` (`swayWeights` and procedural fallback geometry where helpful)

All pure simulation modules remain Node-runnable under `node --test` with zero DOM/Three.js imports.

---

## 4. Stage 2A — Realistic Vertical Slices (`harbor-reef-dive` & `solar-orbit`)

Unlock **only** these 2 worlds in `ui-panels.js` and `world-travel.js`:

```js
const RENDERABLE_EXPANSION_WORLD_IDS = new Set([
  "real-world:ocean:harbor-reef-dive",
  "real-world:space:solar-orbit"
]);
```

All other 9 expansion worlds stay gated until Stage 2A passes human visual review in Chrome.

### 4.1 `real-world:ocean:harbor-reef-dive` (`ocean`)

- **Terrain & Lighting:** PBR seafloor (`MeshStandardMaterial` with albedo, normal, and roughness maps), directional sunlit shafts (volumetric-style additive cone planes), exponential depth fog (`THREE.FogExp2`) with depth-responsive absorption color curve, ACES filmic tone mapping, and soft PCF shadows.
- **Water Optics:** Animated projected caustic overlay across seafloor and wrecks, subtle surface underside reflection tint looking upward.
- **Life & Landmarks:** Swaying kelp ribbons using per-vertex `swayWeights` displacement (dampened under `prefers-reduced-motion`), schooling fish rendered via `THREE.InstancedMesh` driven by `fish-schooling.js`, grounded shipwrecks (`harbor-tugboat`, `harbor-freighter` — procedural base upgradeable to `CC0` glTF), and harbor dive dock/shack.
- **Vehicle & Camera:** Submarine rig with chase/cockpit cameras (`camera-rig.js` + `submarine-controller.js`), pressure gauge (`20–42m`), floodlight (`THREE.SpotLight`), and optional expanding sonar ring.
- **Realm Gate:** Surface-return portal (`harbor-surface-return` → `greenpoint-1984`) carries `realmGate: true` and displays an explicit labeled transition notice.

### 4.2 `real-world:space:solar-orbit` (`space`)

- **Planetary Bodies:** High-detail PBR Earth & Moon spheres (albedo, normal/bump, roughness, night-side/cloud layer on Earth) wrapped in a custom Fresnel atmosphere `ShaderMaterial` limb glow.
- **Space Environment:** Crisp deep-space starfield (`THREE.Points` with subtle twinkle and color temperature variation), strong directional solar lighting with subtle ambient fill, and metallic PBR orbital station (`orbital-station-alpha`) with pulsing docking chevrons.
- **Flight & Precision:** Smooth quaternion spaceship flight (`spaceship-controller.js` — no gimbal lock), floating-origin rebasing each frame via `rebaseToOrigin` (`orbital-mechanics.js`). Benchmark/verify `logarithmicDepthBuffer: true` on target desktop & mobile WebGL hardware against calibrated near/far scaling before committing to it.
- **Graceful Portal Refusals:** Portals inside `solar-orbit.json` targeting `lunar-base` (still-gated expansion world) or `earth-launchpad` (external hub not in the 11 shipped expansion worlds) must stay gracefully refused with a clear toast message (zero 404s, zero crashes).

---

## 5. Stage 2B — Realistic Brooklyn Upgrade (`atlantic-ave` & `greenpoint`)

Status: merged at `1d4087c` (look-dev `f71e260`, playtest fixes `d20bbdb`). The WebGL 1 renderer remains the default fallback until human visual review of `?renderer=three` passes:

- **Materials & Lighting:** PBR brick, asphalt, sidewalk, painted trim, and reflective/emissive window materials; directional golden-hour sun with real shadow maps; HDR sky + `PMREMGenerator` environment lighting.
- **`CC0` glTF 2.0 Props:** Replace blocky street lamps, benches, trees, hydrants, and vehicles incrementally with provenance-verified `CC0` glTF assets.
- **`cannon-es` Physics:** Player capsule controller, drivable sedan chassis, and physical inspectable props (preserving `public/src/prop-inspector.js` and `clampInspectRotation` contracts untouched).
- **Mandatory Seam Fixes (from `ARCHITECTURE.md` §7):**
  1. **Brooklyn canonical `worldId` reconciliation:** Resolve lookups through `era:1980s:nyc:brooklyn:atlantic-ave` (`era/1980s/manifest.json`, already used by `sample-fixtures.js`) instead of the legacy `"id": "brooklyn-1984"` in `atlantic-ave.json`; gate real-world storefronts/tiles strictly to `real-world` realms.
  2. **North-axis mismatch:** Align `map-provider.js` `+northMeters` explicitly with the renderer's `-Z` north axis (keeping street vs interior coordinate spaces strictly isolated).
  3. **Portal schema normalization:** Add a pure normalizer mapping expansion portals (`targetWorldId`, 3D `[x, y, z]`, `realmGate: true`) and Brooklyn portals (`targetWorld`, 2D `[x, z]`, `targetRealmType`) into one validated contract before unlocking cross-realm portals.

---

## 6. Disposal, Mobile DPR, Accessibility & CDP Verification Checklist

- **Deterministic Disposal & Memory Check:** On every realm transition (`Brooklyn → harbor-reef-dive → solar-orbit → Brooklyn`), recursively dispose every `BufferGeometry`, `Material`, `Texture`, `PMREMGenerator`, `WebGLRenderTarget`, and `cannon-es` body/world; assert `renderer.info.memory.geometries` and `.textures` return to baseline with zero unbounded growth after round-trip travel.
- **Mobile DPR & Quality Scaling:** Cap DPR at `1.5` on `(pointer: coarse)` devices and `2.0` on desktop; keep graceful fallback quality scaling for low-end GPUs.
- **Accessibility & Reduced Motion:** Respect `prefers-reduced-motion` (reduce kelp sway, camera bob, and warp motion); preserve all existing DOM IDs, ARIA semantics, `#menu-panel` drawer structure, and twin-stick touch controls strictly on coarse-pointer devices.
- **WebGL-Unavailable Fallback:** Catch context-creation failures cleanly and show a readable non-crashing status notice.
- **Headless Chrome CDP Gate (Stage 2):** Run at `1280x720` desktop and `390x844` mobile using an ephemeral profile strictly in `%TEMP%` (deleted in `finally`):
  - [ ] `glError === 0`, zero console/page errors, zero HTTP 404s across all assets and modules.
  - [ ] `harbor-reef-dive` renders PBR seafloor, caustics, kelp, schooling fish, wrecks, and submarine chase/cockpit cameras; surface return to Brooklyn works cleanly.
  - [ ] `solar-orbit` renders PBR Earth/Moon with Fresnel atmosphere, starfield, orbital station, and quaternion spaceship flight; `lunar-base` and `earth-launchpad` refuse gracefully.
  - [ ] Round-trip return to Brooklyn restores lighting, labels, patrols, and car intact with zero leaked `renderer.info` resources and zero stuck inputs.
  - [ ] Automated suite green: `node --test tests/*.test.mjs`, `node tools/build-repo-map.mjs --check`, `git diff --check`, zero import cycles, zero unlogged vendor files.

---

## 7. Deferred Scope (Hard Gate)

Do **not** start any item below until Stage 2A looks genuinely impressive in human Chrome verification:

- Remaining 9 gated expansion worlds (`coral-atoll-lagoon`, `abyssal-trench`, `sunken-arch-sanctuary`, `lunar-base`, `mars-jezero-outpost`, `kepler-outpost`, `saturn-ring-station`, `europa-ice-citadel`, `amber-nebula-relay`)
- The 3 frozen pillars (`education`, `home-editor`, `moderation` — bugfix-only)
- Real multiplayer, user accounts/auth, live payments, or merchant storefronts
- Formal `Terms of Service` and `Privacy Policy` publication (required prior to commercial launch)
