# World Authoring Guide

Mul-Yon worlds are declarative JSON documents organized under `public/worlds/<realmType>/...` so static GitHub Pages deployments work with relative paths only and zero external dependencies.

## 1. Fractal Realm Layout

Never place new world JSON files directly at `public/worlds/`. Choose the matching realm directory:

- `public/worlds/real-world/<country>/<city>/<district>/<street>.json` — real geography (only realm allowed to carry real addresses or map tile providers).
- `public/worlds/era/<era>/<region>/<city>/<area>.json` — historical/period reconstructions (for example `era/1980s/nyc/brooklyn/atlantic-ave.json`).
- `public/worlds/fiction/<universe>/<region>/<zone>/<area>.json` — original imagined places, including `ocean` and `space` scenes.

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

## 3. Minimal Templates

### Street World (`sceneKind: "street"`)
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

### Non-Street World (`sceneKind: "ocean"` or `"space"`)
Non-street worlds omit `street`, `buildings`, `cars`, and `streetFurniture`, and may add `minY` / `maxY` on `movementBounds` for 3D motion:

```json
{
  "id": "kelp-bay",
  "realmType": "fiction",
  "sceneKind": "ocean",
  "name": "Kelp Bay Basin",
  "description": "An original fictional underwater basin for future submarine exploration.",
  "spawn": { "position": [0, -8, 0], "yaw": 0 },
  "movementBounds": { "minX": -80, "maxX": 80, "minY": -60, "maxY": -1, "minZ": -80, "maxZ": 80 },
  "floor": { "size": 160, "height": -60, "color": [10, 26, 38] }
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
