# World Authoring Guide

## 0. Add a Drop-In World Package (`my-world-999`) in 5 Minutes (Zero Edits to `core/`)

Self-contained 3D worlds live under `public/worlds/packages/<id>/`:

```text
public/worlds/packages/my-world-999/
  world.json            # declarative manifest (version, id, title, realm, entry, assetsRoot, legacyWorldIds, dataFiles, portals, budgetMb, supportsProceduralFallback)
  index.js              # exports createWorldPackage(ctx) -> { mount, update, handleInteract, onKeyDown, getHudState, getAudioControls, isOverlayOpen, closeOverlays, unmount, dispose, scene, camera }
  src/                  # world-specific scene, audio, UI, and data modules
  assets/               # optional local GLB/texture/HDRI/audio + assets/PROVENANCE.json (0 orphans)
  tests/                # *.test.mjs (auto-discovered by node tools/run-tests.mjs)
```

Steps:
1. Create `public/worlds/packages/my-world-999/` with `world.json`, `index.js`, `src/`, and `tests/`. See `public/worlds/packages/fantasy-454/` as a clean zero-GLB reference.
2. Validate your package (zero external URLs, zero `innerHTML`, zero Hebrew, zero sibling world cross-imports, exact provenance):
   ```sh
   node tools/validate-world.mjs public/worlds/packages/my-world-999
   ```
3. Register it automatically in `public/worlds/registry.json`:
   ```sh
   node tools/sync-worlds-registry.mjs
   ```
4. Run `node tools/run-tests.mjs` (auto-discovers `public/worlds/packages/*/tests/*.test.mjs`). No edits to `public/src/core/`, `public/src/app.js`, or `three-engine.js` are required!

---

Mul-Yon worlds are declarative JSON documents organized under `public/worlds/<realmType>/...` so static GitHub Pages deployments work with relative paths only and zero external dependencies.

## 1. Fractal Realm Layout

Never place new world JSON files directly at `public/worlds/`. Choose the matching realm directory:

- `public/worlds/real-world/<country>/<city>/<district>/<street>.json` — real geography (only realm allowed to carry real addresses or map tile providers), plus real-world expansion scenes under `public/worlds/real-world/ocean/*.json` and `public/worlds/real-world/space/*.json` (for example `harbor-reef-dive.json` and `solar-orbit.json`).
- `public/worlds/era/<era>/<region>/<city>/<area>.json` — historical/period reconstructions (for example `era/1980s/nyc/brooklyn/atlantic-ave.json`).
- `public/worlds/fiction/<universe>/<region>/<zone>/<area>.json` — original imagined places, including fictional `deep-sea/` and `space/` expansion scenes.

## 2. Declarative Registration

1. Create your world JSON inside the appropriate realm folder.
2. Add an entry to that realm's `manifest.json` (`worlds[]`):
   ```json
   {
     "worldId": "fiction:pelagos:reef:kelp-bay",
     "parentId": "fiction:pelagos:reef",
     "realmType": "fiction",
     "path": "pelagos/reef/kelp-bay.json",
     "venues": []
   }
   ```
3. If creating a new realm manifest, register it in `public/worlds/registry.json` (`manifests[]`). Cross-realm portals must declare `targetRealmType`.

## 3. Validator Branches & Minimal Templates

`validateWorldDocument(doc, options)` in `public/src/world-validator.js` has **two distinct schema branches**:

1. **Standard worlds (`street`, `interior-hub`, `open`)** — documents without `environment: "ocean" | "space"`. Use **`realmType`** (`"era" | "real-world" | "fiction"`) and **`sceneKind`** (`"street" | "interior-hub" | "open"`; `"ocean"` and `"space"` are also accepted as `sceneKind` values for simple non-expansion documents).
2. **Ocean & Space expansion worlds (`environment: "ocean"` or `"space"`)** — `validateWorldDocument` dispatches directly to `validateUnderwaterWorld` (`public/src/biomes/underwater-scene.js`) or `validateSpaceWorld` (`public/src/biomes/space-scene.js`). These documents use **`realm`** (`"real-world"` or `"fiction"`, matching the `worldId` prefix) and **`environment`** (`"ocean"` or `"space"`) instead of `realmType` / `sceneKind` (an optional `realmType` is also validated when present), plus `version: 1`, `id`, `worldId`, `safeZone` (boolean), `name`, `dimensions`, `spawn`, and 3D `portals` (`targetWorldId`, `[x, y, z]`).

### Street World (`realmType` + `sceneKind: "street"`)
Required: `id`, `name`, `description`, `spawn`, `movementBounds`, `floor`, `street`. Optional: `buildings`, `homes`, `portals`, `cars`, `streetFurniture`, `people`, `animals`, `zones`, `storefrontHours`, `inspectableProps`, `backdrop`.

```json
{
  "id": "sample-street",
  "realmType": "era",
  "sceneKind": "street",
  "name": "Sample Street",
  "description": "A concise fictional street description.",
  "spawn": { "position": [0, 1.65, 10], "yaw": 0 },
  "movementBounds": { "minX": -12, "maxX": 12, "minZ": -30, "maxZ": 20 },
  "floor": { "size": 60, "height": 0, "color": [18, 22, 26] },
  "street": { "width": 10, "length": 60, "centerZ": 0, "sidewalkWidth": 1 }
}
```

### Ocean Expansion World (`realm` + `environment: "ocean"`)
Validated via `validateUnderwaterWorld` (see `public/worlds/real-world/ocean/harbor-reef-dive.json`). Requires `version: 1`, `id`, `worldId` (`<realm>:...`), `realm` (`"real-world"` or `"fiction"`), `environment: "ocean"`, `safeZone`, `name`, `dimensions` (`width`, `depth`, `maxDepth`), `seafloor` (`seed`, `baseDepth`, `amplitude`), `spawn`, `submarineDock` (with `surfacePortal.targetWorldId`), `flora` (`seed`, `count`), and at least one entry in `portals` (`targetWorldId`, 3D `[x, y, z]`):

```json
{
  "version": 1,
  "id": "kelp-bay",
  "worldId": "fiction:deep-sea:kelp-bay",
  "realm": "fiction",
  "environment": "ocean",
  "safeZone": true,
  "name": "Kelp Bay Basin",
  "description": "An original fictional underwater basin for submarine exploration.",
  "dimensions": { "width": 200, "depth": 200, "maxDepth": 60 },
  "seafloor": { "seed": 4201, "baseDepth": 40, "amplitude": 6, "resolution": 48 },
  "spawn": { "position": [0, -8, 0], "yaw": 0 },
  "submarineDock": {
    "id": "kelp-dock",
    "position": [0, -2, 30],
    "radius": 5,
    "surfacePortal": { "targetWorldId": "greenpoint-1984" }
  },
  "flora": { "seed": 4202, "count": 40, "kinds": ["kelp", "coral-fan"], "minSpacing": 3 },
  "portals": [
    {
      "id": "kelp-surface-return",
      "label": "Surface return ladder",
      "position": [0, -3, 70],
      "targetWorldId": "greenpoint-1984",
      "realmGate": true
    }
  ]
}
```

### Space Expansion World (`realm` + `environment: "space"`)
Validated via `validateSpaceWorld` (see `public/worlds/real-world/space/solar-orbit.json`). Requires `version: 1`, `id`, `worldId` (`<realm>:...`), `realm` (`"real-world"` or `"fiction"`), `environment: "space"`, `safeZone`, `name`, `dimensions` (`radius`, `verticalRange`), `spawn`, `starfield` (`seed`, `count`, `radius`), `orbitalBodies`, `warpCorridors`, and at least one entry in `portals` (`targetWorldId`, 3D `[x, y, z]`):

```json
{
  "version": 1,
  "id": "relay-orbit",
  "worldId": "fiction:space:relay-orbit",
  "realm": "fiction",
  "environment": "space",
  "safeZone": true,
  "name": "Relay Orbit",
  "description": "A minimal fictional orbital relay station for spacecraft transit.",
  "dimensions": { "radius": 50000, "verticalRange": 20000 },
  "spawn": { "position": [0, 0, 0], "yaw": 0 },
  "starfield": { "seed": 1001, "count": 500, "radius": 4000 },
  "orbitalBodies": [
    {
      "id": "primary-body",
      "kind": "planet",
      "mu": 398600.4418,
      "radius": 6371,
      "orbit": { "semiMajorAxis": 0, "eccentricity": 0, "periodSeconds": 31557600, "phaseAtEpoch": 0, "inclination": 0 }
    }
  ],
  "warpCorridors": [
    { "id": "warp-to-solar-orbit", "fromWorldId": "relay-orbit", "toWorldId": "solar-orbit", "seed": 77, "durationSeconds": 6 }
  ],
  "portals": [
    { "id": "relay-to-solar-orbit", "label": "Solar orbit transfer", "position": [0, 0, 1800], "targetWorldId": "solar-orbit", "realmGate": true }
  ]
}
```

## 4. Validation

Run the pure validators in Node before committing:

```js
import { validateWorldDocument } from "./public/src/world-validator.js";
import { validateWorldRegistry } from "./public/src/world-registry.js";

const result = validateWorldDocument(worldDoc, { expectedRealmType: "fiction" });
if (!result.ok) console.error(result.errors);
```

`validateWorldDocument` enforces:
- relative paths only (no `http://`, `https://`, `//`, leading `/`, `\`, or `..`)
- strict realm separation (no real-world tile providers or real addresses in `era` / `fiction`)
- unique IDs across `buildings`, `homes`, `portals`, `cars`, and `storefrontHours.storefronts`
- non-overlapping home doorways and non-overlapping zones inside `movementBounds` (touching boundaries allowed)
- grounding invariants (`y >= floor.height`)

## 5. Renderer & Expansion Seam

Core Brooklyn street worlds render through `public/src/world-renderer.js`. Future third-person/overhead camera rigs and submarine/spaceship controllers plug in via `public/src/module-registry.js` (`registerCameraRig`, `registerVehicleController`) behind feature flags without rewriting core street rendering or input handling.
