# ARCHITECTURE.md — Mul-Yon Architecture & Live Contracts

> For the complete, auto-generated per-file map (line counts, summaries, exports, imports, reverse-dependent counts), read [`docs/REPO_MAP.md`](./docs/REPO_MAP.md) (`node tools/build-repo-map.mjs --check`).
> For completed milestone history (`Phases 1–679`), read [`docs/HISTORY.md`](./docs/HISTORY.md) only when investigating past work.

## 1. Repository Layer Overview

| Layer / Path | Role | Dependencies / Contract |
| --- | --- | --- |
| `server.js`, `server-content-types.js` | Local HTTP static server (`public/`), `/health`, and MCP endpoint (`PORT` or `3456`). | Node.js built-ins only; static MIME mapping. |
| `public/launcher.{html,css}`, `public/src/hub/*`, `public/src/hub-ui/*` | Strict English-only 3D floating-slab Launcher Hub (6 modules, zero Hebrew, zero WebGL). | Pure `hub/` logic; `hub-ui/` DOM/2D canvas adapters. |
| `public/games/*`, `tools/validate-game.mjs` | 5 standalone 2D games (`Grid Viper`, `Neon Alley`, `Court Rally`, `Signal Bastion`, `Harbor Tiles`), sandboxed `play.html` loader (`allow-scripts` only), and zero-dep validator. | Pure `arcade-*.js` engines; relative paths; no `innerHTML`/external URLs. |
| `public/src/app.js` + `public/src/app/*.js` | Thin browser orchestrator and 12 controllers (`arcade-panel`, `audio-bridge`, `avatar-panel`, `education-panel`, `home-editor-panel`, `input-controller`, `interaction-anchors`, `interaction-controller`, `moderation-panel`, `theater-panel`, `ui-panels`, `world-travel`). | Acyclic via late-bound `actions` bridge; zero sibling/parent imports inside `app/`. |
| `public/src/world-renderer.js` + `public/src/renderer/*.js` | Thin WebGL 1 facade delegating across 7 renderer modules (`shaders`, `gl-utils`, `geometry-builders`, `interior-builder`, `dynamic-actors`, `lighting-pass`, `world-scene-builder`). | Re-exports pure surface/anatomy/label contracts; imports `patrol.js` and pure layout helpers. |
| `public/src/*.js` (pure domain modules) | Zero-DOM/zero-WebGL simulation, validation, companion, media localization, identity, avatar, storefront, arcade, zone, input, and world-registry modules. | Pure ES modules tested via `node --test`. |
| `public/src/camera/`, `vehicles/`, `biomes/`, `expansion-meshes/`, `expansion-systems/`, `expansion-registry.js` | Pure simulation, CPU mesh builders, GLSL ES 1.00 shader strings, and feature-flagged descriptors for the 11-world ocean/space expansion atlas. | Zero DOM/WebGL; not yet wired into `world-renderer.js`. |
| `public/worlds/packages/brooklyn-1984/src/scene/`, `public/vendor/`, `public/assets/` *(Stage 2 target)* | Side-by-side realistic 3D engine: locally vendored `Three.js` (PBR/glTF/shaders), `cannon-es` (pure-JS physics), and `CC0` glTF 2.0 / PBR assets with `PROVENANCE.json`. | Zero external CDNs, zero bundler, subpath-safe relative paths; not populated until Stage 2. Frozen physics lab removed (recoverable at tag `backup/pre-threejs-cleanup`). |
| `public/src/pillars/{education,home-editor,moderation,spatial-audio}/` | Self-contained pillar plugins (`pillar.json`, isolated state, `init`/`update`/`dispose`, unit tests). `education`, `home-editor`, and `moderation` are **FROZEN (maintenance/bugfix-only)**; `events` pillar removed/excluded. | Never import sibling pillars; mounted read-only via `app/*` adapters. |
| `public/worlds/{era,real-world,fiction}/`, `public/companions/`, `public/media/` | Fractal world registry (`registry.json` + 3 realm manifests, 13 worlds), starter companion personas, rights-cleared media fixtures. | Relative paths only; strict `realmType` separation. |
| `tools/build-repo-map.mjs` | Deterministic zero-dep CLI generating `docs/REPO_MAP.md` (`--check` freshness gate). | Node built-ins only; LF-only, sorted POSIX paths. |
| `tests/*.test.mjs` | Node built-in test suite covering pure modules, hygiene, splits, physics lab, expansions, pillars, and tools. | Must clean up any `%TEMP%` dirs via `t.after`/`finally`. |

## 2. Core Runtime State & Subsystems

- **Core philosophy:** Presence over gaming and phygital over pure virtual — no pay-to-win, no speculative virtual land, no manipulative ad loops. Identity follows One-Human-One-Account (mock IrisHash today, ZK proof roadmap), avatars are unrestricted, and real-world orders flow through the Companion Proposals & Canonical Ledger confirmation rules.
- **World & Camera (`app.js` + `app/*.js` + `world-renderer.js` + `renderer/*.js`):**
  - `camera`: `{ position: [x, y, z], yaw, pitch, velocity: [vx, vy, vz] }`.
  - `world`: compiled WebGL programs, uniform/attrib locations, `data`, `exterior` scene, `homes` (each with compiled `scene`), `portals`, `activeScene`, `activeHome`, `mode` (`"exterior"` | `"interior"`), `patrolObstacles`, `patrolPeople`, `patrolBuffer`, `clockPhase`, `currentDaylight`, `nightAmount`, `transitioning`.
- **Portals & Walk-In Interiors:**
  - Crossing `home.entryPlaneX` within `home.doorwayWidth` triggers `enterHome(home)` (`mode = "interior"`). Exiting across `interior.exitPlaneZ` restores the exterior street via `door-transitions.js` (`getHomeExteriorExitPose`, `750ms` cooldown, exit latch).
  - Crossing `portal.position[1]` triggers `transitionThroughPortal(portal)` (same-origin fetch only, re-entry guard, cooldown/latch), builds the destination world, allocates a fresh `patrolBuffer`, disables vertex attribs, deletes previous WebGL buffers/textures, and resets `camera`.
  - Ocean/deep-sea/space worlds are currently gated in `ui-panels.js` and `world-travel.js` until the WebGL vertical-slice plan lands.
- **Day/Night Cycle & Patrol Simulation:**
  - `updateLighting(time)` computes `phase` and `daylight` for sun, fog, sky gradient, emissive windows/lamps, and night-only stars. `clockHourFromPhase(phase)` (`0` = 12:00 noon) is shared by `patrol.js` and `companion-context.js`.
  - `patrol.js` builds each patrolling NPC once into `patrolBuffer` and animates via shader uniforms (`u_entityOffset`, `u_entityYaw`, `u_walkAmount`) with scheduled bench rests and 2D doorway/prop/citizen/car/player avoidance.
- **Companion State (`companion-ui.js` + pure modules):**
  - `mulyon.companion.store.v1`: selected persona + per-persona memory (cap 40, cross-tab `StorageEvent` sync, in-memory fallback on quota/storage errors).
  - `mulyon.companion.accessibility.v1`: `{ version: 1, reducedMotion, textSize, captionSpeed }`.
  - `mulyon.companion.ledger.v1`: local practice ledger (`tokens`, `inventory`, `schedule`) mutated exclusively via `confirmCompanionProposal` + `canonicalLedger` check, with `role: "note"` audit entries.
- **Identity, Avatar, Storefront & Account Contracts:**
  - `iris-verifier.js`: derived 64-hex IrisHash registry (raw biometric fields rejected; duplicate guard; active/suspended/closed states).
  - `avatar-builder.js`: declarative body/face/trait/accessory schema with strict validation and unrestricted identity composition.
  - `spatial-descriptions.js`: bounded EN/HE LTR/RTL spatial descriptions with bidi isolation.
  - `account-store.js`: IrisHash-verified profiles + expiring sessions (`1m–24h`), immutable transitions.
  - `storefront.js` + `storefront-shipping.js`: phygital catalog + shipping quotes bridged into inert `purchase` proposals via `companion-proposals.js`.
- **Pillar Plugin Contract (`public/src/pillars/<domain>/`):**
  - Self-contained plugin folder with `pillar.json`, isolated state, unit tests, and `init` / `update` / `dispose`. Never imports a sibling pillar; shared primitives belong in `public/src/core/`.
  - All 4 merged pillars (`education`, `home-editor`, `moderation`, `spatial-audio`) have thin browser-shell adapters under `public/src/app/`. **`education`, `home-editor`, and `moderation` are FROZEN (maintenance/bugfix-only)**, and the hold on new pillars/speculative schemas stays active until live 3D visual upgrades pass human browser verification.

## 3. Historical Milestones

Completed milestones (`Phases 1–679`, modular splits, expansions atlas integration, standalone arcade pack, and overnight CDP QA) are archived in [`docs/HISTORY.md`](./docs/HISTORY.md) §3. Do not duplicate completed milestone logs here.

## 4. Immediate Next Tasks

1. **Baseline on `master`:** Phases `650–679` and the standalone arcade pack (`Court Rally`, `Signal Bastion`, `Harbor Tiles`, `play.html`, `tools/validate-game.mjs`) are merged and verified. Main-app queues live in [`QUEUE.md`](./QUEUE.md); pillar governance lives in [`public/src/pillars/QUEUE.md`](./public/src/pillars/QUEUE.md).
2. **Stage 2B Brooklyn Upgrade — live:** Brooklyn (`atlantic-ave`, `greenpoint`) runs the Three.js PBR renderer with `cannon-es` physics and dual provenance ledgers (root `public/assets/PROVENANCE.json` + package `public/worlds/packages/brooklyn-1984/assets/PROVENANCE.json`). The `harbor-reef-dive` / `solar-orbit` vertical slices remain unlocked; the other 9 expansion worlds stay gated. Next major phase: Milestone 2 (Frank cigarette grip in `brooklyn-cast-glb.js`).
3. **Cleanup Audit Decisions:** The 4 superseded root reports (`PROMPTS.md`, `OVERNIGHT_REPORT.md`, `DETOX_HANDOFF.md`, `AUDIT_660_669.md`) are archived under `docs/archive/`, and the unwired frozen physics lab (34 files) is removed (recoverable at Git tag `backup/pre-threejs-cleanup` pointing to `85cab62`). See [`docs/CLEANUP_AUDIT.md`](./docs/CLEANUP_AUDIT.md) for the deferred pure-validation helper deduplication note and pending `OVERNIGHT_670_679_REPORT.md` review.
4. **Deferred / Frozen Tracks:** Speculative schemas and the `education`, `home-editor`, and `moderation` pillars are **FROZEN (maintenance-only)**. Phase 649 (`public/src/local-vault.js`) remains deferred to future security work. Future arcade additions remain strictly non-gambling, rights-cleared originals.

## 5. Real-World Geography & Pluggable Map Providers (Future Boundary)

Pure contract and tangent-plane/XYZ tile math live in `public/src/map-provider.js`; network streaming, credentials, and 3D rendering are not implemented yet.
- Procedural Brooklyn worlds remain the zero-dependency offline default.
- External providers (Google Photorealistic 3D Tiles, OSM, Overture Maps, local cache) must stay behind the provider-neutral adapter with no API keys committed to client code.
- Anchoring a place to real coordinates requires explicit owner consent and Companion Proposals/Canonical Ledger confirmation rules.

## 6. Realm Typing, Governance & Infrastructure Boundaries

- **Strict realm typing:** `realmType` (`real-world`, `era`, `fiction`) gates real geography, addresses, and physical delivery strictly to `real-world` worlds. Cross-realm portals must be explicit and labeled.
- **Zone rules:** `zones` declare `combat` or `safe` bounds and consent text. Safe zones forbid PvP and hostile NPC targeting; combat requires opt-in and server authority in future multiplayer.
- **Identity & moderation:** Mock IrisHash uniqueness proof (`iris-verifier.js`); proportional timed suspensions with evidence, expiry, and appeal (`pillars/moderation/`). No raw biometrics, secrets, or PII in world state.
- **Distributed compute & energy:** Client renders and simulates nearby state; a compact hub owns authoritative identity/rights/economy. Future quorum micro-compute is a deferred, guarded design only ? see `docs/PLATFORM_DIRECTION.md` ?3.
- **Per-viewer cultural media:** Rights-first default deny; regional variants preserve protected story facts/names and expose rationale + attribution.
- **Education & living campuses:** Open, non-commercial Socratic learning inside Non-Combat Safe Zones with explicit realm labeling (`pillars/education/`).

## 7. Heavy / Architect Special Tasks

Reserved for Heavy/Architect-tier sessions; Fast/Free tiers must not start them.

### Wave 1 (Active Top 7)

| # | Task | Primary layers / files | Status / Depends on |
| --- | --- | --- | --- |
| 1 | Playable 1980s Arcade Room | World JSON, `world-renderer.js`, `app.js`, `patrol.js` | Arcade roadmap phases 100–149 (`Grid Viper`, `Neon Alley`, pack ready) |
| 2 | Continuous town squares & curved streets | `world-renderer.js`, `app.js`, `patrol.js` | Portal/world registry phases 21–50 |
| 3 | Physical object interaction | World JSON, `world-renderer.js`, `app.js` | Interior/furniture data (`vinyl-crate` live) |
| 4 | 3D facial mesh & expressive avatars | `avatar-builder.js`, `world-renderer.js`, `spatial-descriptions.js` | `[Logic ready — 3D/shell wiring remaining (Phase 632/635)]` |
| 5 | Live synchronized theater screen | `media-session.js`, `app.js`, screening venue | `[Logic ready — 3D/shell wiring remaining (Phase 630)]` |
| 6 | Phygital storefront checkout bridge | `storefront.js`, `storefront-shipping.js`, `companion-proposals.js`, `companion-ui.js` | `[Logic ready — 3D/shell wiring remaining (Phase 633/637)]` |
| 7 | WebXR ready shell | `app.js`, `world-renderer.js`, semantic input | Renderer & input foundations |

### Wave 2 (Queued Next)
- **Visual Merchant Storefront Editor**
- **Real-Time Store Opening Hours** (staffing & live lighting expansion)
- **Zero-Knowledge Browser Iris Pipeline** `[Logic ready — 3D/shell wiring remaining (Phase 631)]`
- **Real-Time Multiplayer Presence**
- **Proximity Voice & Text Chat**
- **Private Home Access Control**
- **Encrypted Local-First Vault *(Phase 649 — DEFERRED)***

### Track B Integration Notes & Seams (Active)

1. **Brooklyn canonical `worldId` reconciliation:** `atlantic-ave.json` still stores the legacy `"id": "brooklyn-1984"` (no embedded `realmType` field); `public/worlds/era/1980s/manifest.json` registers `"era:1980s:nyc:brooklyn:atlantic-ave"` (`"realmType": "era"`) and `sample-fixtures.js` already uses the canonical `era:1980s:nyc:brooklyn:*` worldIds. Stage 2B must resolve every lookup through the manifest's canonical `worldId` + `realmType` and block real-world tile providers/storefronts outside `real-world` realms.
2. **Coordinate-space & north-axis mismatch:** `map-provider.js` uses `+northMeters` while the WebGL street renderer faces north along `-Z`. Street mode uses street coords while `mode === "interior"` swaps to room-local coords (`interaction-anchors.js` keeps them separate).
3. **Portal schema mismatch:** Ocean/space expansion worlds use `targetWorldId` + 3D `[x, y, z]` coords + `realmGate: true`, whereas Brooklyn worlds use `targetWorld` (relative path) + 2D `[x, z]` coords (+ `targetRealmType` when cross-realm). Stage 2 must normalize both schemas before opening cross-realm portals.
4. **Relative media & rights-manifest paths:** Resolve media manifests and tracks relative to `document.baseURI` (never root-absolute `/media/...`).
5. **Duplicated pure-validation helpers:** Many standalone pure modules duplicate small guards (`isPlainObject`, `isBoundedText`, `checkKeys`, `ID_PATTERN`, `LOCALE_PATTERN`, `CONTROL_CHARS`). See [`docs/CLEANUP_AUDIT.md`](./docs/CLEANUP_AUDIT.md) for exact counts before consolidating into `public/src/core/` during a Heavy refactor.

## 8. Parallel Lane File-Ownership Contracts

To prevent merge collisions across simultaneous agents, every branch/worktree owns strictly its allowed paths and must NOT edit Integration Lead hotspots (`public/src/app.js`, `public/src/world-renderer.js`, `public/index.html`, `public/styles.css`, `QUEUE.md`, `STATUS.json`, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, `public/src/pillars/QUEUE.md`):

| Lane | Branch | Allowed Paths | Forbidden Paths |
| --- | --- | --- | --- |
| **Lane 1 — Expansions** | `feat/expansions-cam-sub-space` (merged) | Expansion camera/vehicle/ocean/space modules, `public/worlds/{fiction,real-world}/**`, expansion tests | Shared Integration Lead hotspots while parallel; `prop-inspector.js`, `inspect-rotation.js` |
| **Lane 2 — 3D Realism Engine** | Stage 2B branch (live) | `public/worlds/packages/brooklyn-1984/src/scene/**`, `public/vendor/**`, `public/assets/**` (Three.js Brooklyn renderer migrated) | Unreviewed edits to Brooklyn `world-renderer.js`, frozen pillars, arcade |
| **Lane 3 — Pillar Modules** | `pillar/<domain>` (`education`/`home-editor`/`moderation`/`spatial-audio` merged; `events` removed) | `public/src/pillars/<domain>/**`, `tests/pillar-<domain>.test.mjs` | Sibling pillars, `public/src/pillars/QUEUE.md`, `app.js`, `world-renderer.js`, root docs |
| **Lane 4 — Arcade Maze** | `feat/arcade-maze` (merged) | `public/src/arcade-maze.js`, `public/src/arcade-maze-session.js`, `public/games/neon-alley.*`, `tests/arcade-*.test.mjs` | `app.js`, `world-renderer.js`, `index.html`, `styles.css`, pillars, physics |
| **Integration Lead** | `master` | All shared hotspots above + final wiring into `module-registry.js` / `world-validator.js` / `app.js` / `world-renderer.js` | Unreviewed direct edits inside active sibling worktrees |
