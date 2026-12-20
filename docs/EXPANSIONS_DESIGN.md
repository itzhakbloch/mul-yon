# Expansions Design Blueprint

Pure-logic foundations for three expansions:

1. Swappable third-person / overhead floating camera rig + player avatar spec.
2. Submarine diving biome with schooling fish, swaying flora, shipwrecks, and depth lighting.
3. Spaceship flight with multi-planet / orbital worlds, origin rebasing, and a realm-aware transit graph.

Everything here is vanilla ESM with zero third-party dependencies, zero DOM/WebGL/network/storage access in
`public/src/**`, and no `Math.random()`, `Date.now()`, or `performance.now()`. Simulations accept explicit
`seed`, `dt`, and `t` values and replay exactly. The browser shell remains responsible for rendering,
input events, persistence, and audio.

> **Integration status on `master`:** All 11 ocean/space worlds, realm manifests (`public/worlds/real-world/manifest.json`, `public/worlds/fiction/manifest.json`), `public/src/world-validator.js`, and `public/src/expansion-registry.js` are merged on `master`. WebGL rendering passes for ocean/space worlds remain pending, and `#menu-panel` / `public/src/app/world-travel.js` gate ocean, deep-sea, and space entries until those passes land.

---

## 1. Module map and exported APIs

All paths are relative to the repository root. Every module carries a `*_VERSION` constant so the shell can
gate features when schemas evolve.

### `public/src/camera/`

| Module | Purpose | Exports |
| --- | --- | --- |
| `camera-rig.js` | Swappable first-person / third-person / overhead rig with smoothing, mode blending, pitch/zoom clamps, and AABB boom collision. | `CAMERA_RIG_VERSION`, `CAMERA_MODES`, `DEFAULT_CAMERA_RIG`, `directionFromAngles(yaw, pitch)`, `isCameraMode(value)`, `getCameraModeProfile(mode)`, `createCameraRigState(options)`, `normalizeCameraRigState(state, fallbackAnchor?)`, `setCameraMode(state, mode, config?)`, `resolveCameraObstacleClamp(anchor, desired, obstacles, margin)`, `stepCameraRig(state, input, context, dt, config?)`, `getCameraPose(state, context?, config?)`, `snapshotCameraState(state)`, `restoreCameraState(snapshot)`, `describeCameraState(state)` |
| `player-avatar-spec.js` | Declarative articulated avatar, forward kinematics, walk/idle/swim/pilot poses, and camera-mode visibility. | `AVATAR_SPEC_VERSION`, `AVATAR_MOTION_STATES`, `DEFAULT_AVATAR_SPEC`, `computeAvatarJointTransforms(joints, rotations?, rootOffset?)`, `stepAvatarMotion(motion, intent, dt)`, `evaluateAvatarPose(spec?, motion?)`, `getAvatarVisibility(cameraMode)`, `validateAvatarSpec(spec)`, `describeAvatarPose(pose)` |

Key contracts:

- `stepCameraRig` input: `{ look: {x,y}, zoom, mode? }`; context: `{ anchor, lookTarget?, obstacles? }`.
  `obstacles` are `{ id?, min: [x,y,z], max: [x,y,z] }` AABBs. `dt` is clamped to
  `DEFAULT_CAMERA_RIG.maxStepSeconds` (0.1 s).
- `resolveCameraObstacleClamp` returns `{ position, hit, obstacleId, t }` and never moves the camera past
  the nearest expanded box.
- Snapshot functions return JSON-safe copies; restore functions normalize hostile input.

### `public/src/vehicles/`

| Module | Purpose | Exports |
| --- | --- | --- |
| `vehicle-contract.js` | Shared walk/car/submarine/spaceship lifecycle, mount/dismount/transfer validation, and control sanitizing. | `VEHICLE_CONTRACT_VERSION`, `VEHICLE_KINDS`, `VEHICLE_TRANSITIONS`, `DEFAULT_VEHICLE_CONTRACT`, `CONTROL_CHANNELS`, `isVehicleKind(value)`, `getVehicleProfile(kind)`, `canTransitionVehicle(fromKind, toKind)`, `createVehicleRigState(options)`, `normalizeVehicleRigState(state)`, `isControlLocked(state)`, `planVehicleTransition(state, request, context, config?)`, `applyVehiclePlan(state, plan)`, `normalizeControlInput(raw, options?)`, `getCameraModeHint(state, preferredMode)`, `describeVehicleState(state)` |
| `submarine-controller.js` | Ballast buoyancy, quadratic drag, current drift, floor/surface clamps, crush gauge, floodlight, sonar ping/echoes. | `SUBMARINE_CONTROLLER_VERSION`, `DEFAULT_SUBMARINE_PHYSICS`, `createSonarState()`, `createSubmarineState(options)`, `normalizeSubmarineState(state)`, `getSubmarinePressure(depth, physics?)`, `stepSubmarine(state, input, environment, dt, physics?)`, `startSonarPing(sonar, physics?)`, `stepSonar(sonar, dt, contacts, options?, physics?)`, `getFloodlightDescriptor(state, physics?)`, `getSubmarineCameraHints(state)`, `snapshotSubmarineState(state)`, `restoreSubmarineState(snapshot)`, `describeSubmarineState(state)` |
| `spaceship-controller.js` | Quaternion-safe flight, assisted/inertial modes, regime caps, boost energy, heat glow, landing assist. | `SPACESHIP_CONTROLLER_VERSION`, `SPACESHIP_MODES`, `FLIGHT_REGIMES`, `LANDING_PHASES`, `DEFAULT_SPACESHIP_PHYSICS`, `quatIdentity()`, `quatMultiply(a,b)`, `quatNormalize(q)`, `quatFromAxisAngle(axis, angle)`, `quatRotate(q, v)`, `quatForward(q)`, `quatUp(q)`, `quatTiltAngle(q)`, `getRegimeSpeedCap(regime, physics?)`, `createSpaceshipState(options)`, `normalizeSpaceshipState(state)`, `evaluateLandingEnvelope(state, pad, config?)`, `stepSpaceship(state, input, environment, dt, physics?)`, `getThrusterPlumes(state)`, `getSpaceshipCameraHints(state)`, `snapshotSpaceshipState(state)`, `restoreSpaceshipState(snapshot)`, `describeSpaceshipState(state)` |

Key contracts:

- `planVehicleTransition` returns
  `{ ok, reason, action, nextState, cameraMode, exitPosition }`. Reasons include `controls-locked`,
  `invalid-request`, `unknown-vehicle`, `invalid-transition`, `not-near-vehicle`, `blocked-exit`,
  `unsafe-ground`, `underwater-dismount`, `not-landed`, and `transfer-requires-dock`.
- `normalizeControlInput` returns a versioned neutral object on `blur`, `pointercancel`, or
  `visibilitychange`, so a lost window can never leave a stuck throttle.
- Submarine `input`: `{ throttle, steer, dive }`; `environment`: `{ current, minY, maxY, safeZone }`.
- Spaceship `input`: `{ pitch, yaw, roll, throttle, brake, boost, landingRequest, mode }`;
  `environment`: `{ regime, gravity, atmosphereDensity, pad }`. Orientations are unit quaternions
  `{x,y,z,w}` integrated with body-local axis-angle deltas (no Euler gimbal lock).

### `public/src/biomes/`

| Module | Purpose | Exports |
| --- | --- | --- |
| `rng.js` | Seeded PRNG plus value noise and fBm. | `BIOME_RNG_VERSION`, `normalizeSeed(seed)`, `createRng(seed)`, `valueNoise2D(seed,x,y)`, `valueNoise3D(seed,x,y,z)`, `fbm2D(seed,x,y,options?)`, `fbm3D(seed,x,y,z,options?)` |
| `fish-schooling.js` | Deterministic boids schooling with species palettes. | `FISH_SCHOOLING_VERSION`, `MAX_FISH_PER_SCHOOL`, `SPECIES_PALETTES`, `DEFAULT_SCHOOL_PARAMS`, `isSpeciesId(value)`, `getSpeciesPalette(speciesId)`, `createFishSchool(spec)`, `stepFishSchool(school, environment, dt, params?)`, `getSchoolCentroid(school)`, `describeFishSchool(school)` |
| `shipwreck-generator.js` | Grounded procedural wrecks with parts, AABBs, deck openings, salvage anchors. | `SHIPWRECK_GENERATOR_VERSION`, `SHIPWRECK_STYLES`, `generateShipwreck(spec)`, `validateShipwreck(wreck, terrainHeight?)` |
| `underwater-scene.js` | Seafloor heightfield, flora, bubble plumes, depth lighting, ocean world validation/hydration. | `UNDERWATER_SCENE_VERSION`, `UNDERWATER_ZONES`, `FLORA_KINDS`, `UNDERWATER_LIGHTING_STOPS`, `getDepthLighting(depth)`, `createSeafloorHeightfield(spec)`, `createFloraField(spec, heightAt)`, `createBubblePlumes(spec, heightAt)`, `validateUnderwaterWorld(world)`, `buildUnderwaterZone(world)`, `snapshotUnderwaterZone(zone)` |
| `orbital-mechanics.js` | Analytic Kepler orbits, origin rebasing, gravity wells. | `ORBITAL_MECHANICS_VERSION`, `createOrbit(spec)`, `solveKepler(meanAnomaly, eccentricity, iterations?)`, `getOrbitalPhase(orbit, t)`, `getOrbitalPosition(orbit, t)`, `rebaseToOrigin(origin, points)`, `isFloat32Safe(value, limit?)`, `float32Error(value)`, `getGravityInfluence(distance, soiRadius, transition?)`, `getGravityAcceleration(position, bodies)`, `describeOrbit(orbit)` |
| `planet-surface-generator.js` | Seeded planet heightfields, flat pads, slope classes, grounded scatter, atmosphere ramp. | `PLANET_SURFACE_VERSION`, `PLANET_STYLES`, `FICTION_ONLY_STYLES`, `FICTION_ONLY_SCATTER`, `SLOPE_THRESHOLDS`, `isPlanetStyle(value)`, `getPlanetAtmosphere(style)`, `classifySlope(slope)`, `generatePlanetSurface(spec)`, `validatePlanetSurface(surface)`, `snapshotPlanetSurface(surface)`, `describePlanetSurface(surface)` |
| `space-scene.js` | Starfield, stations, warp corridors, space world validation/hydration. | `SPACE_SCENE_VERSION`, `SPACE_WORLD_VERSION`, `SPECTRAL_CLASSES`, `generateStarfield(spec)`, `generateOrbitalStations(spec)`, `getStationPosition(station, t)`, `createWarpCorridor(spec)`, `validateSpaceWorld(world)`, `buildSpaceZone(world)`, `snapshotSpaceZone(zone)`, `describeSpaceZone(zone)` |
| `transit-graph.js` | Realm-aware portal graph validation and deterministic BFS routing. | `TRANSIT_GRAPH_VERSION`, `TRANSIT_REALMS`, `createTransitGraph(spec)`, `validateTransitGraph(graph)`, `canTraverse(graph, fromId, toId, options?)`, `resolveTransitRoute(graph, fromId, toId, options?)`, `describeTransitGraph(graph)` |

`buildUnderwaterZone` / `buildSpaceZone` return `{ ok, errors, zone }` and never throw on invalid world
JSON. `generatePlanetSurface` and `generateShipwreck` throw only for developer errors (for example a
fiction-only style requested for a `real-world` surface).

---

## 2. Coordinate conventions, units, and determinism

- **Handedness:** right-handed, **+Y up**. At yaw `0` the forward direction is **−Z**:
  `forward = (sin yaw, 0, −cos yaw)`, `right = (cos yaw, 0, sin yaw)`.
- **Pitch:** positive looks up. Camera orbit pitch is clamped per mode
  (first-person ±1.35 rad, third-person −1.15…0.55, overhead −1.5…−0.95).
- **Units:** meters, seconds, radians. Colors are `[r,g,b]` integers `0..255`.
- **Quaternions:** `{x,y,z,w}`, Hamilton product, always normalized before use. Spaceship rotations
  compose body-local yaw/pitch/roll axis-angle deltas, so ±90° pitch has no singularity.
- **Avatar:** the player root is at `y = 0`; feet rest exactly on `y = 0` for grounded poses. The body is
  translated below the root pivot to achieve this, so the root never sinks.
- **Determinism:** every generator takes a seed and runs a local Mulberry32 PRNG. Simulations take `dt`
  (clamped to 0.1 s) and, for orbits, analytic time `t`. Identical inputs replay bit-identically; no
  module reads the wall clock or global random source.
- **Snapshot contract:** `snapshot*` returns plain JSON-safe data; `restore*` normalizes unknown,
  corrupted, or future-versioned input back to safe defaults.

### Origin-rebasing contract

World-space coordinates may legitimately reach millions of units (interplanetary orbits). WebGL
uploads must use **local** coordinates:

1. Keep authoritative positions in float64 world space.
2. Each frame pick the active observer (ship, submarine, or player) as `origin`.
3. Call `rebaseToOrigin(origin, [{ id, position }])` and upload only `point.local`.
4. Keep `point.world` for physics, transit, and persistence; never persist rebased coordinates.
5. `isFloat32Safe(value)` is true for `|value| ≤ 4096`; `float32Error(value)` measures the round-trip
   error so tests can prove precision at 100,000+ units.

Warp corridors are deliberately short local visual tunnels (`visualLength: 80`, `originRebase: true`)
rather than thousands of kilometers of real geometry.

### Realm tags

| Realm | Meaning |
| --- | --- |
| `real-world` | Grounded Earth places, coastal reefs, the Solar System, the Moon. |
| `era` | Period Earth worlds (the existing 1980s Brooklyn manifests). |
| `fiction` | Imagined places: bioluminescent trenches, alien Kepler outposts, fiction gates. |

Rules enforced by validators and the transit graph:

- `world.worldId` must start with `<realm>:`.
- Fiction-only planet styles (`bioluminescent-alien`) and scatter (`crystal-flora`) are rejected in
  `real-world` worlds.
- Species palettes and stations carry a realm tag that must match their world.
- Crossing realms requires an explicit portal: `realmGate: true` in world JSON, and an edge with
  `requiresPortalHop: true` plus `explicitPortalHop: true` at traversal time.

---

## 3. World data specs

### Ocean worlds (`validateUnderwaterWorld`, `buildUnderwaterZone`)

Required fields: `version: 1`, `id`, `worldId`, `name`, `realm` (`real-world` | `fiction`),
`environment: "ocean"`, `safeZone` (boolean), `dimensions { width, depth, maxDepth }`,
`spawn { position, yaw }`, `seafloor { seed, baseDepth, amplitude, resolution }`,
`submarineDock { id, position, radius?, surfacePortal { targetWorldId } }`, `portals[]`,
`wrecks[]`, `flora { seed, count, kinds, minSpacing }`, `fishSchools[]`, `vents[]`,
`structures[]`, `pressureZones[]`, and optional `safePockets[]` that must reference known entity ids.

Shipped data:

- `public/worlds/real-world/ocean/harbor-reef-dive.json` — sunlit harbor reef, Safe Zone, 2 grounded
  wrecks, kelp/coral beds, reef schools, submarine dock, surface-return portal to Greenpoint.
- `public/worlds/fiction/deep-sea/abyssal-trench.json` — bioluminescent hadal trench, hydrothermal vents,
  sunken research dome, deep schools, pressure warning zones, gate to the fiction hub.

### Space worlds (`validateSpaceWorld`, `buildSpaceZone`)

Required fields: `version: 1`, `id`, `worldId`, `name`, `realm`, `environment: "space"`,
`safeZone`, `dimensions { radius, verticalRange }`, `spawn`, `starfield { seed, count, radius }`,
`orbitalBodies[]` (each with `mu`, `radius`, and an `orbit`), `stations[]`, `warpCorridors[]`,
`portals[]`, optional `gravity { surfaceAcceleration }`, and optional `surface`
(`style`, `seed`, `size`, `amplitude`, `landingPads[]`, `scatter`).

Shipped data:

- `public/worlds/real-world/space/solar-orbit.json` — Earth–Moon orbital hub, station, 2 warp corridors.
- `public/worlds/real-world/space/lunar-base.json` — cratered Moon surface, 1.62 m/s² gravity, flat pads,
  observation dome, Safe Zone.
- `public/worlds/fiction/space/kepler-outpost.json` — alien nebula palette, crystal formations,
  fictional gravity, landing pad, fiction gate.

All paths in shipped JSON are world-id references; no leading `/`, no backslashes, no external URLs,
no PII or crypto material.

---

## 4. Morning integration guide

> Note for this worktree: `public/src/module-registry.js` and `public/src/world-validator.js` do not exist
> in this snapshot. The equivalent seams are `public/src/app.js` (module mounting), the world schema
> checks described below, `public/worlds/registry.json` + realm manifests, and
> `public/src/world-registry.js` (already implemented). If `master` adds `module-registry.js` or
> `world-validator.js`, mount into those files instead; the payloads below are unchanged.

### 4.1 Module registration (`module-registry.js` or `app.js`)

Each new file is a stateless pure module. There is no `dispose` work: they own no GPU buffers, timers, or
DOM nodes. Add one registration per module with its version constant and namespace:

```js
import * as cameraRig from "./camera/camera-rig.js";
import * as avatarSpec from "./camera/player-avatar-spec.js";
import * as vehicleContract from "./vehicles/vehicle-contract.js";
import * as submarineController from "./vehicles/submarine-controller.js";
import * as spaceshipController from "./vehicles/spaceship-controller.js";
import * as underwaterScene from "./biomes/underwater-scene.js";
import * as spaceScene from "./biomes/space-scene.js";
import * as transitGraph from "./biomes/transit-graph.js";
```

Minimal registry entries (shape adapted to whatever `module-registry.js` expects):

```js
{ id: "camera.rig", version: cameraRig.CAMERA_RIG_VERSION, factory: () => cameraRig }
{ id: "camera.avatar", version: avatarSpec.AVATAR_SPEC_VERSION, factory: () => avatarSpec }
{ id: "vehicles.contract", version: vehicleContract.VEHICLE_CONTRACT_VERSION, factory: () => vehicleContract }
{ id: "vehicles.submarine", version: submarineController.SUBMARINE_CONTROLLER_VERSION, factory: () => submarineController }
{ id: "vehicles.spaceship", version: spaceshipController.SPACESHIP_CONTROLLER_VERSION, factory: () => spaceshipController }
{ id: "biomes.underwater", version: underwaterScene.UNDERWATER_SCENE_VERSION, factory: () => underwaterScene }
{ id: "biomes.space", version: spaceScene.SPACE_SCENE_VERSION, factory: () => spaceScene }
{ id: "biomes.transit", version: transitGraph.TRANSIT_GRAPH_VERSION, factory: () => transitGraph }
```

### 4.2 World validation (`world-validator.js` or the loader)

Branch on the world's environment and reuse the pure validators. Both return `{ ok, errors }` and never
throw:

```js
function validateWorldDocument(world) {
  if (world?.environment === "ocean") return validateUnderwaterWorld(world);
  if (world?.environment === "space") return validateSpaceWorld(world);
  return validateStreetWorld(world); // existing validator
}
```

On failure, log `errors.join("\n")` and fall back to the last good world; do not mount a half-valid world.
Hydration follows the same branch:

```js
const zone = world.environment === "ocean"
  ? buildUnderwaterZone(world)
  : world.environment === "space"
    ? buildSpaceZone(world)
    : null;
if (zone && !zone.ok) { console.warn(zone.errors); }
```

### 4.3 World registry (`world-registry.js` + data)

`world-registry.js` needs **no code change**: it already validates root registries, realm manifests,
manifest-relative paths, aliases, and typed portal targets. Only data changes are required:

```json
// public/worlds/registry.json
"manifests": [
  { "realmType": "era", "path": "era/1980s/manifest.json" },
  { "realmType": "real-world", "path": "real-world/manifest.json" },
  { "realmType": "fiction", "path": "fiction/manifest.json" }
]
```

```json
// public/worlds/real-world/manifest.json (new)
{
  "version": 1,
  "realmType": "real-world",
  "realmId": "real-world:earth",
  "label": "Earth",
  "worlds": [
    { "worldId": "real-world:ocean:harbor-reef-dive", "parentId": "real-world:ocean", "realmType": "real-world", "path": "ocean/harbor-reef-dive.json", "venues": [] },
    { "worldId": "real-world:space:solar-orbit", "parentId": "real-world:space", "realmType": "real-world", "path": "space/solar-orbit.json", "venues": [] },
    { "worldId": "real-world:space:lunar-base", "parentId": "real-world:space", "realmType": "real-world", "path": "space/lunar-base.json", "venues": [] }
  ]
}
```

```json
// public/worlds/fiction/manifest.json (new)
{
  "version": 1,
  "realmType": "fiction",
  "realmId": "fiction:imagined",
  "label": "Fiction",
  "worlds": [
    { "worldId": "fiction:deep-sea:abyssal-trench", "parentId": "fiction:deep-sea", "realmType": "fiction", "path": "deep-sea/abyssal-trench.json", "venues": [] },
    { "worldId": "fiction:space:kepler-outpost", "parentId": "fiction:space", "realmType": "fiction", "path": "space/kepler-outpost.json", "venues": [] }
  ]
}
```

When a portal crosses realms, add `targetRealmType` to the portal and `realmGate: true` in the world JSON.
The transit graph is the routing layer for menu travel:

```js
const graph = createTransitGraph({ nodes, edges }); // edges built from each world's portals
const check = validateTransitGraph(graph);
const route = resolveTransitRoute(graph, fromWorldId, toWorldId, { explicitPortalHop: true });
```

### 4.4 Renderer wiring (`world-renderer.js`)

Keep `createWorldRenderer` as the single entry and branch on world kind after loading. Suggested minimal
diff:

1. Add a `worldKind` (`"street" | "ocean" | "space"`) and one builder per kind:
   `addUnderwaterScene(zone)` and `addSpaceScene(zone)`.
2. **Camera:** replace the fixed eye/target with `stepCameraRig` + `getCameraPose`. Feed
   `context.anchor` from the player or vehicle, `context.lookTarget` from
   `getSubmarineCameraHints` / `getSpaceshipCameraHints`, and existing building AABBs as
   `context.obstacles`. Render the avatar only when `getAvatarVisibility(mode).visible`.
3. **Underwater:** tessellate `zone.heightfield.heightAt` into a grid; draw wreck parts from
   `zone.wrecks[*].parts` with palette colors; sway kelp/coral in the vertex shader using
   `u_floraSway` with `shader.phase`, `shader.amplitude`, `shader.speed`; billboard bubbles from
   `zone.bubbles.plumes`; apply `zone.lighting.ramp`/`getDepthLighting(depth)` to fog color and caustics.
4. **Fish:** update `stepFishSchool` on a fixed tick and instance one quad per `fish` using
   `palette.bodyColor`/`accentColor`; deep-sea species add emissive glow.
5. **Submarine:** draw the hull from `submarine-controller` state, the floodlight cone from
   `getFloodlightDescriptor`, sonar rings from `sonar.pingRadius`, and echo blips from `sonar.echoes`.
6. **Space:** point-render `starfield.stars` (direction × radius, spectral color, magnitude size);
   draw stations from `getStationPosition(station, t)`, planet surfaces from `surface.heightAt`,
   pad decals from `surface.landingPads`, and warp ribbons from `corridor.segments` inside a
   rebased local frame.
7. **Spaceship:** orient the mesh with `quatRotate(state.orientation, modelVector)`, draw plumes from
   `getThrusterPlumes`, heat tint from `state.heat`, and the landing-assist ring from
   `state.landing.phase`.
8. **HUD / controls overlay:** gate on `isControlLocked(rigState)` and `planVehicleTransition`;
   show `cameraMode` hints and mount/dismount prompts. Keep zero permanent HUD clutter and preserve
   existing DOM IDs/ARIA behavior.

### 4.5 Simulation loop

```js
const dt = Math.min((now - last) / 1000, 0.1); // ms clock lives in the shell, not in the modules
const controls = normalizeControlInput(rawInput, { source, deadzone: 0.12 });
const sub = stepSubmarine(subState, controls, { current, minY, maxY, safeZone }, dt);
const ship = stepSpaceship(shipState, controls, { regime, gravity, atmosphereDensity, pad }, dt);
school = stepFishSchool(school, { predator, submarine: subPosition, current }, dt);
const plan = planVehicleTransition(rig, { type: "dismount" }, { position, groundY, obstacles, waterSurfaceY, docked });
if (plan.ok) rig = applyVehiclePlan(rig, plan);
```

Attach `blur`, `pointercancel`, and `visibilitychange` listeners that call
`normalizeControlInput(raw, { event })` before the next step.

### 4.6 Persistence

Persist `snapshotCameraState`, `snapshotSubmarineState`, and `snapshotSpaceshipState` under **new**
versioned keys (for example `mulyon.camera.rig.v1`, `mulyon.submarine.state.v1`,
`mulyon.spaceship.state.v1`). Restore through the `restore*` functions so corrupted or older payloads fall
back to safe defaults. Do not reuse companion or ledger storage keys.

---

## 5. What still needs WebGL work after integration

These modules are pure logic and descriptors. They deliberately contain **no** rendering. Remaining work:

- **Meshes and shaders:** hull/rib geometry, kelp and coral sway shaders, fish instancing, bubble
  particles, caustics projection, star points, planet terrain tessellation, pad decals, warp ribbons,
  thruster/heat effects, and sonar rings.
- **AABB extraction:** the camera collision resolver needs the browser shell to supply wall/ceiling boxes.
  Existing street/interior geometry is not yet exposed as AABBs.
- **Avatar skinning:** the spec provides joint transforms and poses; the renderer still needs skinned or
  segmented meshes, materials, and animation blending.
- **Landing/docking UI:** pad selection, envelope feedback, and dock prompts are state only.
- **Water volume interaction:** swim pose, buoyancy for the walking avatar, and water-entry transitions.
- **Travel drawer:** the transit graph is ready, but the menu UI for realm-gated routes is not wired.
- **Registry data:** `registry.json` and realm manifests were intentionally not modified in this
  isolated worktree; apply the snippets in §4.3.
- **Audio and haptics:** none.
- **Live browser verification:** no screenshots or headless Chrome runs were performed in this build by
  design; verification is `node --check`, JSON parse checks, and the Node test suites below.

---

## 6. Verification log

- `node --check` on every new `.js` module.
- `JSON.parse` on every new `.json` world.
- `node --test tests/expansions-*.test.mjs` → 91 passing tests.
- `node --test tests/*.test.mjs` → 309 passing, 0 failing (218 pre-existing tests stay green).
- `git diff --check` → clean.
- Determinism scan: no `Math.random`, `Date.now`, or `performance.now` in any new module.

---

# Phase 2 (E10–E18)

Phase 2 turns the pure simulation layer into WebGL-ready data: CPU-side geometry buffers, shader source
strings, deeper vehicle systems, missions/cartography, audio-cue descriptors, six more worlds, and a
deterministic stress suite. Still zero third-party deps, zero DOM/WebGL calls in modules, and no wall clock.

## 7. Phase 2 module map

### `public/src/expansion-meshes/`

| Module | Purpose | Exports |
| --- | --- | --- |
| `mesh-core.js` | Indexed mesh builder, primitives, transforms, merging, shading, and independent validation. | `MESH_CORE_VERSION`, `colorFromBytes`, `createMeshBuilder`, `appendOrientedTriangle`, `appendOrientedQuad`, `createBoxMesh`, `createCylinderMesh`, `createConeMesh`, `createLatheMesh`, `createCapsuleMesh`, `createTubeMesh`, `createRingMesh`, `createIcosphereMesh`, `createPlaneMesh`, `createTransform`, `transformPoint`, `getTransformDeterminant`, `transformMesh`, `mergeMeshes`, `shadeMesh`, `computeBounds`, `computeBoundingSphere`, `validateMeshBuffer` |
| `vehicle-meshes.js` | Avatar parts, submarine exterior + cockpit, spaceship exterior + cockpit. | `VEHICLE_MESH_VERSION`, `AVATAR_PART_IDS`, `buildAvatarMeshes`, `buildSubmarineMeshes`, `buildSpaceshipMeshes` |
| `underwater-meshes.js` | Terrain, wrecks, flora, vents, fish bodies, and instance packing. | `UNDERWATER_MESH_VERSION`, `buildTerrainMesh`, `buildShipwreckMesh`, `buildKelpFrondMesh`, `buildCoralClusterMesh`, `buildVentChimneyMesh`, `buildFishBodyMesh`, `packInstanceMatrices`, `packInstanceColors`, `packFloraInstances`, `packVentInstances`, `packFishInstances`, `describeUnderwaterMeshes` |
| `underwater-shaders.js` | GLSL ES 1.00 strings for fog, sway, caustics, sonar. | `UNDERWATER_SHADER_VERSION`, `UNDERWATER_FOG_VERTEX`, `UNDERWATER_FOG_FRAGMENT`, `FLORA_SWAY_VERTEX`, `FLORA_SWAY_FRAGMENT`, `CAUSTIC_OVERLAY_VERTEX`, `CAUSTIC_OVERLAY_FRAGMENT`, `SONAR_SWEEP_VERTEX`, `SONAR_SWEEP_FRAGMENT`, `UNDERWATER_SHADER_SOURCES`, `validateShaderSource`, `describeShader` |
| `space-meshes.js` | Planet LOD patches, spheres, rings, stations, outposts, starfield, warp ribbons, pad markers. | `SPACE_MESH_VERSION`, `buildPlanetPatchMesh`, `buildPlanetLodTiles`, `buildOrbitalSphereMesh`, `buildPlanetaryRingMesh`, `buildOrbitalStationMesh`, `buildBeaconTowerMesh`, `buildLunarOutpostMesh`, `packStarfieldVertices`, `buildWarpTunnelMesh`, `buildLandingPadMarkerMesh`, `describeSpaceMeshes` |
| `space-shaders.js` | GLSL strings for limb glow, stars, warp streaks, pad chevrons. | `SPACE_SHADER_VERSION`, `ATMOSPHERE_LIMB_VERTEX`, `ATMOSPHERE_LIMB_FRAGMENT`, `STAR_TWINKLE_VERTEX`, `STAR_TWINKLE_FRAGMENT`, `WARP_STREAK_VERTEX`, `WARP_STREAK_FRAGMENT`, `LANDING_CHEVRON_VERTEX`, `LANDING_CHEVRON_FRAGMENT`, `SPACE_SHADER_SOURCES`, `validateSpaceShaderSource`, `describeSpaceShader` |

### `public/src/expansion-systems/`

| Module | Purpose | Exports |
| --- | --- | --- |
| `vehicle-systems.js` | Energy, oxygen, hull, thermal, docking, autopilot, maintenance. | `VEHICLE_SYSTEMS_VERSION`, `DEFAULT_SUB_SYSTEMS`, `DEFAULT_SHIP_SYSTEMS`, `createSubmarineSystems`, `normalizeSubmarineSystems`, `stepSubmarineSystems`, `createSpaceshipSystems`, `normalizeSpaceshipSystems`, `stepSpaceshipSystems`, `evaluateDockingAlignment`, `requestDocking`, `computeAutopilotSteering`, `createMaintenanceLedger`, `normalizeMaintenanceLedger`, `recordMaintenance`, `applyDockMaintenance`, `getMaintenanceSummary`, `snapshotVehicleSystems`, `restoreVehicleSystems`, `describeVehicleSystems` |
| `discovery-missions.js` | Mission state machine, fog-of-war cartography, science catalog. | `DISCOVERY_MISSIONS_VERSION`, `MISSION_KINDS`, `MISSION_STATUSES`, `MISSION_CATALOG`, `DISCOVERY_CARDS`, `getMissionById`, `getDiscoveryCard`, `listDiscoveryCards`, `createDiscoveryState`, `normalizeDiscoveryState`, `acceptMission`, `abandonMission`, `recordMissionEvent`, `getMissionProgress`, `getCatalogEntries`, `createCartographyMap`, `worldToCartographyCell`, `getVisitedGrid`, `markCartographyVisited`, `getCartographyCoverage`, `getDiscoveredLandmarks`, `encodeCartographyRle`, `decodeCartographyRle`, `serializeCartography`, `deserializeCartography`, `snapshotDiscoveryState`, `restoreDiscoveryState`, `describeDiscoveryState` |
| `audio-cues.js` | Procedural sound-layer descriptors for ocean, space, and camera. | `AUDIO_CUES_VERSION`, `SOUND_SPEED_SEAWATER`, `SOUND_SPEED_AIR`, `OCEAN_LAYER_IDS`, `SPACE_LAYER_IDS`, `CAMERA_LAYER_IDS`, `generateAudioCues`, `createAudioCueState`, `normalizeAudioCueState`, `stepAudioCues`, `getActiveAudioLayers`, `describeAudioCues` |

### Extended Phase 1 modules

- `camera/camera-modes-extra.js`: drone camera, photo orbit, motion feel, transition spline (see §1 for the full export list).
- `biomes/transit-graph.js`: edges now carry `fuelCost` and `travelSeconds`; adds `findTransitPath(graph, fromId, toId, options)` and `estimateTransitFuel(graph, fromId, toId, options)`.

## 8. Mesh vertex layouts and WebGL upload contract

Every builder returns one indexed mesh object:

```js
{
  version, name,
  positions: Float32Array, // 3 floats / vertex
  normals:   Float32Array, // 3 floats / vertex (unit length)
  uvs:       Float32Array, // 2 floats / vertex
  colors:    Float32Array, // 3 floats / vertex, 0..1
  indices: Uint16Array | Uint32Array,
  indexType: "uint16" | "uint32",
  vertexCount, triangleCount,
  bounds: { min, max, size, center },
  boundingSphere: { center, radius }
}
```

| Attribute | GLSL name | Type | Components | Stride | Offset | Source |
| --- | --- | --- | --- | ---: | ---: | --- |
| position | `aPosition` | FLOAT | 3 | 12 | 0 | `mesh.positions` |
| normal | `aNormal` | FLOAT | 3 | 12 | 0 | `mesh.normals` |
| uv | `aUv` | FLOAT | 2 | 8 | 0 | `mesh.uvs` |
| color | `aColor` | FLOAT | 3 | 12 | 0 | `mesh.colors` |
| sway weight | `aSwayWeight` | FLOAT | 1 | 4 | 0 | `kelp.swayWeights` |
| bone weight | `aBoneWeight` | FLOAT | 1 | 4 | 0 | `fish.boneWeights` |
| instance matrix | `aInstanceMatrix` | FLOAT | 16 (4 × vec4) | 64 | 0 | `pack*Instances().matrices` |
| instance color | `aInstanceColor` | FLOAT | 3 | 12 | 0 | `pack*Instances().colors` |
| tail phase | `aTailPhase` | FLOAT | 1 | 4 | 0 | `packFishInstances().phases` |
| star size | `aSize` | FLOAT | 1 | 4 | 0 | `packStarfieldVertices().sizes` |
| star phase | `aPhase` | FLOAT | 1 | 4 | 0 | `packStarfieldVertices().phases` |

Rules:

- Arrays are **separate buffers**, not interleaved, so each mesh attribute is a single `gl.bufferData`
  call with stride 0 (tightly packed).
- Index type follows `mesh.indexType`. `UNSIGNED_INT` needs WebGL2 or `OES_element_index_uint`;
  every shipped mesh stays `uint16` except deliberately huge merged buffers.
- Instance attributes need `vertexAttribDivisor` (WebGL2) or
  `ANGLE_instanced_arrays.vertexAttribDivisorANGLE` (WebGL1) set to `1`.
- Matrices are column-major (`createTransform` matches GLSL `mat4`).
- Every mesh passes `validateMeshBuffer`: no NaN/Infinity, unit normals, in-range indices, no
  degenerate triangles, and consistent winding against vertex normals.

Upload sketch:

```js
function uploadMesh(gl, mesh, attribLocations) {
  const make = (target, data, usage = gl.STATIC_DRAW) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, usage);
    return buffer;
  };
  const buffers = {
    positions: make(gl.ARRAY_BUFFER, mesh.positions),
    normals: make(gl.ARRAY_BUFFER, mesh.normals),
    uvs: make(gl.ARRAY_BUFFER, mesh.uvs),
    colors: make(gl.ARRAY_BUFFER, mesh.colors),
    indices: make(gl.ELEMENT_ARRAY_BUFFER, mesh.indices)
  };
  const bind = (buffer, location, components) => {
    if (location === undefined || location < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, components, gl.FLOAT, false, 0, 0);
  };
  bind(buffers.positions, attribLocations.aPosition, 3);
  bind(buffers.normals, attribLocations.aNormal, 3);
  bind(buffers.uvs, attribLocations.aUv, 2);
  bind(buffers.colors, attribLocations.aColor, 3);
  return { ...buffers, indexType: mesh.indexType === "uint16" ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, count: mesh.indices.length };
}
```

Measured mobile budgets (16-segment ocean terrain, 10-segment planet patch, instanced flora/fish
estimated per instance):

| World | Realm | Vertices | Triangles | Star points |
| --- | --- | ---: | ---: | ---: |
| harbor-reef-dive | real-world | 4128 | 11708 | 0 |
| abyssal-trench | fiction | 3216 | 10844 | 0 |
| coral-atoll-lagoon | real-world | 4128 | 8768 | 0 |
| sunken-arch-sanctuary | fiction | 2832 | 9568 | 0 |
| solar-orbit | real-world | 1212 | 404 | 700 |
| lunar-base | real-world | 2556 | 852 | 500 |
| mars-jezero-outpost | real-world | 3348 | 1116 | 420 |
| saturn-ring-station | real-world | 1164 | 388 | 650 |
| kepler-outpost | fiction | 2556 | 852 | 800 |
| europa-ice-citadel | fiction | 2556 | 852 | 600 |
| amber-nebula-relay | fiction | 1164 | 388 | 850 |

Assertion ceilings in the stress suite: `< 150,000` triangles and `< 250,000` vertices per world.

## 9. Shader uniform contracts

| Shader | Attributes | Uniforms |
| --- | --- | --- |
| Underwater fog | `aPosition`, `aNormal`, `aUv` | `uProjection`, `uView`, `uModel`, `uWaterColor`, `uSunColor`, `uFogDensity`, `uLightLevel`, `uCausticIntensity` |
| Flora sway | `aPosition`, `aNormal`, `aUv`, `aSwayWeight` | `uProjection`, `uView`, `uModel`, `uTime`, `uSwayPhase`, `uSwayAmplitude`, `uSwaySpeed`, `uFloraColor`, `uGlow` |
| Caustic overlay | `aPosition`, `aUv` | `uProjection`, `uView`, `uModel`, `uTime`, `uCausticColor`, `uCausticIntensity` |
| Sonar sweep | `aPosition`, `aUv` | `uProjection`, `uView`, `uModel`, `uSweepRadius`, `uMaxRadius`, `uOrigin` (vec2), `uSonarColor` |
| Atmosphere limb | `aPosition`, `aNormal` | `uProjection`, `uView`, `uModel`, `uAtmosphereColor`, `uSunDirection`, `uIntensity` |
| Star twinkle | `aPosition`, `aColor`, `aSize`, `aPhase` | `uProjection`, `uView`, `uTime`, `uPixelRatio` |
| Warp streak | `aPosition`, `aUv`, `aSpeed` | `uProjection`, `uView`, `uModel`, `uTime`, `uWarpColor`, `uIntensity` |
| Landing chevron | `aPosition`, `aUv` | `uProjection`, `uView`, `uModel`, `uChevronColor`, `uTime`, `uPulse` |

Shader strings are validated textually (balanced braces/parens, `void main`, no template
interpolation, no HTML, no `#include`) but are **not compiled** in Node; compilation must be verified in
the browser shell once wired.

## 10. Audio-cue handoff

`generateAudioCues(snapshot)` returns target layers; `stepAudioCues(state, snapshot, dt)` exponentially
ramps every numeric parameter (default rate 8/s) so mode changes never click. All gains are `0..1`.

Snapshot fields: `environment`, `depth`, `pressure`, `speed`, `throttle`, `boost`, `heat`,
`hullIntegrity`, `currentSpeed`, `bubbleRate`, `sonar { active, pingRadius, maxRadius, echoes[] }`,
`insideHull`, `atmosphereDensity`, `dockingLatched`, `beacon`, `cameraMode`, `muted`,
`reducedAudio`, `timeSeconds`.

| Layer | Suggested WebAudio mapping |
| --- | --- |
| `oceanAmbient` | looping noise → biquad lowpass (`lowpassHz`) → gain |
| `hullCreak` | Poisson scheduler (`probabilityPerSecond`) → bandpass (`centerHz`) |
| `sonarPing` | ping oscillator (`frequencyHz`) + delayed echo (`echoDelaySeconds`) |
| `bubbleBursts` | grain scheduler (`ratePerSecond`) |
| `propulsionHum` | saw oscillator (`pitchHz`) → lowpass |
| `lifeSupport` | two sine oscillators (`humHz`, `fanHz`) |
| `thrusterRumble` | filtered noise, playback rate from `pitchHz` |
| `reentryCrackle` | noise burst density from `brightness` |
| `dockingChime` | one-shot sine (`frequencyHz`) |
| `beaconPulse` | periodic ping (`frequencyHz`, `pulse`) |
| `footsteps` | short noise ticks at `strideHz` |
| `interiorTransition` | crossfade between exterior/interior buses |

Sonar echo delay is round-trip at 1500 m/s: `echoDelaySeconds = 2 × nearestEchoDistance / 1500`.
In hard vacuum outside the hull, `vacuumAttenuation` is `0` and exterior layers are silenced.

## 11. The 11-world expansion atlas

| World | Realm | Portal targets |
| --- | --- | --- |
| harbor-reef-dive | real-world (ocean) | greenpoint-1984 |
| coral-atoll-lagoon | real-world (ocean) | harbor-reef-dive |
| abyssal-trench | fiction (ocean) | fiction-gate |
| sunken-arch-sanctuary | fiction (ocean) | abyssal-trench |
| solar-orbit | real-world (space) | lunar-base, earth-launchpad |
| lunar-base | real-world (space) | solar-orbit |
| mars-jezero-outpost | real-world (space) | solar-orbit |
| saturn-ring-station | real-world (space) | solar-orbit |
| kepler-outpost | fiction (space) | fiction-gate |
| europa-ice-citadel | fiction (space) | kepler-outpost |
| amber-nebula-relay | fiction (space) | kepler-outpost |

External hubs used by routes: `greenpoint-1984` (era), `earth-launchpad` (real-world), `fiction-gate`
(fiction).

Routing rules:

- Same-realm hops resolve normally.
- Cross-realm hops need an edge with `requiresPortalHop: true` **and**
  `{ explicitPortalHop: true }` at call time.
- `findTransitPath` returns `{ ok, path, hops, realms, crossesRealm, fuelCost, travelSeconds }`.
- `estimateTransitFuel` returns `{ ok, hops, fuelCost, travelSeconds, reason }`.
- Example shortest path with the hop flag:
  `coral-atoll-lagoon → harbor-reef-dive → greenpoint-1984 → earth-launchpad → solar-orbit → lunar-base`.

## 12. Morning integration guide (Phase 2)

1. **Register the new modules** next to the Phase 1 entries in `module-registry.js` (or `app.js`):
   `expansion-meshes.meshCore`, `expansion-meshes.vehicles`, `expansion-meshes.underwater`,
   `expansion-meshes.space`, `expansion-systems.vehicleSystems`, `expansion-systems.discovery`,
   `expansion-systems.audioCues`, `camera.modesExtra`. They are stateless factories with no `dispose`.
2. **Upload geometry** in `world-renderer.js` using §8. Keep one `{ buffers, indexType, count }` record
   per mesh, delete every buffer in `disposeWorldResources`.
3. **Compile shaders** from §9 once per program; cache uniform locations in a map. Validate
   `getShaderParameter(COMPILE_STATUS)` and log the info log on failure.
4. **Drive the simulation** each frame:
   ```js
   const controls = normalizeControlInput(rawInput, { source, deadzone: 0.12 });
   let sub = stepSubmarine(subState, controls, { current, minY, maxY, safeZone }, dt);
   const subSystems = stepSubmarineSystems(subSystemsState, { thrust: Math.abs(controls.throttle), sonar: sonarActive, docked }, { depth: -sub.y, maxDepth, safeZone }, dt);
   let ship = stepSpaceship(shipState, controls, { regime, gravity, atmosphereDensity, pad }, dt);
   const shipSystems = stepSpaceshipSystems(shipSystemsState, { throttle: controls.throttle, boost: controls.boost > 0.5, dockRequest }, { docked, solarFlux, atmosphereDensity, speed: length(ship.velocity), vehicle: ship, station }, dt);
   ```
5. **Missions and cartography:** call `acceptMission` on menu selection, `recordMissionEvent` from
   gameplay events (`scan`, `photograph`, `reach`, `dock`, `map`, `catalog`), and
   `markCartographyVisited(map, [x, z], 2)` as the player moves. Persist
   `snapshotDiscoveryState(state)` and `serializeCartography(map)` under new versioned keys such as
   `mulyon.discovery.state.v1` and `mulyon.cartography.harbor.v1`.
6. **Audio:** map layers per §10; feed `stepAudioCues` output into gain/filter nodes with
   `setTargetAtTime` for the remaining smoothing. Respect mute and reduced-audio settings.
7. **Travel drawer:** build the graph from world portals (see §11), call
   `findTransitPath(graph, fromId, toId, { explicitPortalHop: true })` after the player confirms a
   portal, and show `estimateTransitFuel` in the route card.
8. **Camera modes:** bind the drone/photo/free modes from `camera-modes-extra.js`; feed
   `stepMotionFeel` offsets into the final camera transform and zero them when `reducedMotion` is set.
9. **Registry data:** add the 6 new worlds to the realm manifests and `registry.json` exactly as in
   §4.3 (this worktree intentionally does not touch those files).

## 13. Honest remaining WebGL work (Phase 2)

- All buffers, shaders, and descriptors are CPU-side only; no WebGL context was created or compiled in
  this build.
- Mesh pieces still need real materials, textures, shadows, and draw-call batching.
- Instancing needs the WebGL1 extension (or a WebGL2 context) plus per-instance divisor setup.
- Skinned tail/bone animation needs the vertex shader to consume `aBoneWeight` + `aTailPhase` (the data
  is ready; the shader is not written into the main renderer yet).
- Frustum culling can use `boundingSphere`, but is not wired.
- Cartography, missions, audio, and vehicle systems are pure state machines; their UI panels and
  WebAudio nodes are not built.
- No browser screenshots or live rendering checks were performed by design.

## 14. Verification log (Phase 2)

- `node --check` on every `.js` file under `public/src/camera/`, `public/src/vehicles/`,
  `public/src/biomes/`, `public/src/expansion-meshes/`, `public/src/expansion-systems/`.
- `JSON.parse` on all 11 expansion world JSONs.
- `node --test tests/expansions-*.test.mjs` → 157 passing, 0 failing.
- `node --test tests/*.test.mjs` → 375 passing, 0 failing (218 pre-existing tests stay green).
- Determinism scan: no `Math.random`, `Date.now`, or `performance.now` in the five module directories.
- `git diff --check` → clean.
