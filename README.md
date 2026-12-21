# Mul-Yon — Multi-Universe

Mul-Yon (Multi-Universe) aims to be a fun, free-to-explore 3D multiverse rich with worlds, games, and rights-cleared media — keeping server compute lean through smart local client-side simulation and rendering (while honestly noting that media storage, bandwidth, hosting, and content licensing are separate ongoing costs). Today’s live baseline runs on **vanilla ES modules, semantic HTML/CSS, a custom WebGL 1 renderer, a side-by-side Three.js renderer, and Node.js built-ins**, with Three.js and cannon-es vendored locally under `public/vendor/` (`MIT`) since Stage 2A. Our pragmatic 3D engine direction transitions to locally vendored, permissive commercial-safe open-source libraries (**Three.js** for realistic PBR/glTF 3D rendering, **cannon-es** for lightweight pure-JS physics, and **`CC0` glTF 2.0** assets) under `public/vendor/` and `public/assets/` — still zero external CDNs, zero bundler required, subpath-safe relative paths, and zero copyleft (vendoring began in Stage 2A). Desktop browsers are the primary live target; WebXR/VR, Android, iOS, multiplayer, real accounts, and server-authoritative economy remain roadmap goals, not existing capabilities.

> **Token-efficiency pointers:**
> - Live code map (files, line counts, exports, imports): [`docs/REPO_MAP.md`](./docs/REPO_MAP.md) (`node tools/build-repo-map.mjs --check`).
> - Historical phases `1–679`, old status snapshots, and milestone logs: [`docs/HISTORY.md`](./docs/HISTORY.md) *(archive only — do not read at session start unless investigating past history)*.
> - Machine-readable live state: [`STATUS.json`](./STATUS.json).

## Current status

- **Playable 3D world (`public/index.html`):** Fictional Brooklyn / Atlantic Avenue and Greenpoint (October 1984) with day/dusk/night cycle, procedural textures, golden-hour sky, street density, patrolling sidewalk residents with scheduled bench rests, neighborhood dogs, walk-in brownstones and 6 storefronts (complete hours & read-only window cards), drivable hero sedan & cockpit, inspectable prop (`vinyl-crate`), consent-first sparring ring, local Field Journal, and live `#menu-panel` dialogs: Companion (`C`), Screening Room (`#theater-panel`), opt-in Spatial Audio (`Off` by default), Avatar Studio (`#avatar-panel`), Home Editor (`#home-editor-panel`), Study Desk (`#education-panel`), and Safety & Appeals preview (`#moderation-panel`).
- **Launcher Hub & standalone games (`public/launcher.html`):** Strict English-only (`lang="en"`, `dir="ltr"`, `translate="no"`, zero Hebrew, zero WebGL) 3D floating-slab Hub with 6 modules (`multiverse`, `shops`, `games`, `maps`, `learning-zone`, `media`) and 5 standalone Canvas 2.5D games with distinct vibrant themes: `Grid Viper`, `Neon Alley`, `Court Rally`, `Signal Bastion`, and `Harbor Tiles`, plus the sandboxed drop-in host `public/games/play.html` and validator `tools/validate-game.mjs`.
- **Modular architecture:** Thin `public/src/app.js` orchestrator delegating across `public/src/app/*`; thin `public/src/world-renderer.js` facade over `public/src/renderer/*`; merged self-contained pillars under `public/src/pillars/` (`education`, `home-editor`, and `moderation` **frozen, bugfix-only**; `spatial-audio` active with thin audio bridge). The `events` pillar is removed/excluded per owner directive, and the unwired frozen physics lab was removed (recoverable at Git tag `backup/pre-threejs-cleanup`).
- **Ocean/space expansion atlas (11 worlds):** Registered in `public/worlds/{real-world,fiction}/manifest.json` alongside the 2 Brooklyn `era` worlds (13 total), backed by pure modules under `public/src/{camera,vehicles,biomes,expansion-meshes,expansion-systems}/` and `public/src/expansion-registry.js`. Stage 2A renders `real-world:ocean:harbor-reef-dive` and `real-world:space:solar-orbit` through the Three.js adapters; `ui-panels.js` and `world-travel.js` keep the remaining 9 worlds gated until verified (see [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md)).
- **Verified baseline:** 98 test files (660 passing tests, including `tests/build-repo-map.test.mjs`), 0 import cycles, `glError === 0`, zero Hebrew in English-only Hub/game files. Three.js is the default Brooklyn renderer (`?renderer=webgl1` selects the legacy WebGL 1 fallback).
- **Merged since `1d4087c`:** Brooklyn Three.js look-dev realism plus stylized NPC faces, window-sill z-fighting and Greenpoint glow fixes (`76ffd84`, `014095f`; merge `f71e260`); Town-to-Orbit M 3D logo, launcher-first entry, and greyed-out unfinished Hub modules (`9f3f458`; merge `237110d`); static 3D-framed menu with `Controls`/`Advanced` submenus and diner `E` fix (`d0e3816`; merge `db968b7`); playtest core-bug fixes for the arcade loop, car/sub steering and yaw, cockpit visibility, patrol teleport, disabled card footers, and raised 3D bezels (`f2743eb`; merge `d20bbdb`); Brooklyn scene-adapter split with per-frame allocation and backdrop-blur removal (`c8771a8`; merge `bfe812e`); vibrant Canvas 2.5D arcade themes, slower `Neon Alley`, and consistent Hub 3D framing (`bf0206a`; merge `3236cf0`).

## Visual Direction & Local Asset Pipeline

Brooklyn is transitioning from its frozen procedural prototype to local PBR textures, HDRI lighting, and `.glb` assets for a warm, realistic 1980s atmosphere. Other modules may remain cute or stylized. Runtime uses no external URLs or CDNs. The intended runtime layout is `public/assets/{textures,hdri,models}/<module>/`; raw downloads and working files, including 2K sources, stay outside Git in `E:\mul-yon-project\asset-sources\`. The Brooklyn asset folders are a planned structure; the `.glb` and HDRI assets are not yet committed or integrated. See [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md) for attribution and license requirements.

## For Builders & Creators

Mul-Yon is built as a plug-in socket for small, self-contained modules. The recommended path is **Track A**: you keep copyright in your own module, Mul-Yon hosts it under a non-exclusive license with visible credit, and a proposed module-level revenue share is on the table for the future.

- **Build guide:** [`docs/BUILD_A_MODULE.md`](./docs/BUILD_A_MODULE.md) - folder layout, runtime/safety bar, registration, and one-step validation.
- **Draft principles (non-binding):** [`CONTRIBUTORS.md`](./CONTRIBUTORS.md) and [`COMMERCIAL.md`](./COMMERCIAL.md) §3. A target 50% of module-attributable net revenue to the creator, a planned minimum payout threshold, and owner curation/takedown rights for hosting are **proposed draft terms subject to formal legal review and a signed agreement** before monetization or external acceptance.
- **Core fixes (Track B):** follow [`CONTRIBUTING.md`](./CONTRIBUTING.md) and [`CLA.md`](./CLA.md), which currently scopes to core engine/shared-shell contributions.

## Core Philosophy & Invariants

- **Free-first multiverse & lean compute:** Mul-Yon prioritizes a fun, free-to-explore public multiverse, keeping server compute affordable by running simulation and rendering locally on the client (acknowledging that media storage, bandwidth, hosting, and licensing carry real costs). Community creators are warmly welcome to contribute original fantasy worlds and standalone games with clear attribution in [`CONTRIBUTORS.md`](./CONTRIBUTORS.md) and inside world/game metadata.
- **Presence over gaming, phygital over pure virtual:** No pay-to-win, no speculative virtual land, no manipulative ad loops, no gambling/wager loops. The Licensor reserves the right to sustain hosting and livelihood via merchant/service commissions, commercial licensing, clearly labeled non-manipulative ads in designated placements, and rights-cleared commercial media/classic-game collaborations — see [`COMMERCIAL.md`](./COMMERCIAL.md).
- **Strict realm separation:** Every world is typed as `real-world` (contemporary Earth geography/anchors/physical delivery), `era` (labeled historical reconstructions such as 1980s Brooklyn), or `fiction` (imagined settings). Cross-realm travel is always explicit and gated.
- **One-Human-One-Account identity (roadmap):** Staged around privacy-preserving IrisHash / ZK uniqueness proofs with zero raw biometric storage (`public/src/iris-verifier.js` mock verifier today).
- **Unrestricted expressive avatars:** Realistic presets or fantastical custom traits (`horns`, `tail`, `fangs`, `wings`, etc.) validated cleanly via `public/src/avatar-builder.js`.
- **Proposals & canonical ledger safety:** State-mutating companion actions and future phygital orders flow exclusively through `public/src/companion-proposals.js` with inert previews, explicit confirmation, independent validation, and `role: "note"` memory audit entries.
- **Rights-first cultural media localization:** Default deny unless a valid `approved` rights manifest with `optIn.enabled === true` covers the requested locale and adaptation kind; protected facts/names stay intact and every changed reference carries a rationale.
- **Safe vs. Combat zones & proportional moderation:** Public/civic spaces are Non-Combat Safe Zones; combat requires opt-in signage and server authority in future multiplayer. Moderation uses transparent timed suspensions with evidence and appeals, never opaque shadowbans.
- **Subpath-safe static delivery:** Relative paths only (`./` or `../`), zero external CDNs/fonts, locally vendored permissive libraries only (`MIT`/`Apache-2.0`/`BSD-2-Clause`/`BSD-3-Clause`/`ISC`/`CC0-1.0`, zero copyleft; vendoring began in Stage 2A), zero `innerHTML` with dynamic data, zero secrets or PII in `public/`.

## Entry Points & Local Run

Prerequisite: Node.js (no `npm install` or build step required).

```powershell
node server.js
```

Default URL: `http://127.0.0.1:3456` (override via `$env:PORT = 3457`). Readiness check: `/health`.

- **Launcher Hub (English-only):** `http://127.0.0.1:3456/launcher.html`
- **3D Multiverse (Brooklyn, 1984):** `http://127.0.0.1:3456/index.html`
- **Standalone 2D games:** `/games/grid-viper.html`, `/games/neon-alley.html`, `/games/court-rally.html`, `/games/signal-bastion.html`, `/games/harbor-tiles.html`, sandboxed host `/games/play.html`
- **Procedural texture preview:** `http://127.0.0.1:3456/texture-preview.html`
- **Drop-in game validator:** `node tools/validate-game.mjs public/games/<name>.html` (guide: [`docs/STANDALONE_GAMES_GUIDE.md`](./docs/STANDALONE_GAMES_GUIDE.md))

**Controls (`index.html`):** `WASD`/Arrows move, `Shift` sprint, mouse look (pointer lock or click-drag fallback + `#resume-look-button`), `E` contextual interaction, `C` companion panel, `M` menu drawer, `H` toggle HUD, `Escape` close active panel or leave world. Touch/coarse-pointer devices show twin-stick mobile controls only.

## Validation Commands

```powershell
node --test tests/*.test.mjs
node tools/build-repo-map.mjs --check
node tools/validate-game.mjs public/games/court-rally.html
node tools/validate-game.mjs public/games/signal-bastion.html
node tools/validate-game.mjs public/games/harbor-tiles.html
git diff --check
```

Use `node --check <file>` on modified `.js`/`.mjs` files and `JSON.parse` on modified `.json` files. Keep temporary QA/CDP artifacts strictly in `%TEMP%` (never inside the repo) and clean up in `finally` / `t.after`.

## Heavy / Architect Special Tasks

Reserved for Heavy/Architect-tier sessions (see [`ARCHITECTURE.md`](./ARCHITECTURE.md) §7 for seam notes and details).

### Wave 1 (Active Top 7)
1. **Playable 1980s Arcade Room** — Wire original cabinets inside an arcade venue with input handoff and local high scores (`Grid Viper`, `Neon Alley`, and standalone pack foundations ready).
2. **Continuous Town Squares & Curved Streets** — Replace local street portals with continuous plazas/curves while keeping portals for distant districts.
3. **Physical Object Interaction** — Expand shelf/floor/counter pickup, rotate, inspect, and return flows across interiors (`prop-inspector.js` + `vinyl-crate` live).
4. **3D Facial Mesh & Expressive Avatars** — Render avatar traits in `world-renderer.js` driven by `avatar-builder.js` and `spatial-descriptions.js`. `[Logic ready — 3D/shell wiring remaining (Phase 632/635)]`
5. **Live Synchronized Theater Screen** — Bring `media-session.js` onto an in-world screening surface with viewer-local RTL/LTR captions (`#theater-panel` live). `[Logic ready — 3D/shell wiring remaining (Phase 630)]`
6. **Phygital Storefront Checkout Bridge** — Connect shelves to physical order proposals via `storefront.js`, `storefront-shipping.js`, and `companion-proposals.js`. `[Logic ready — 3D/shell wiring remaining (Phase 633/637)]`
7. **WebXR Ready Shell** — Optional stereo WebXR adapter over semantic input with full non-XR fallback.

### Wave 2 (Queued Next)
- Visual Merchant Storefront Editor
- Real-Time Store Opening Hours (staffing & live lighting expansion)
- Zero-Knowledge Browser Iris Pipeline `[Logic ready — 3D/shell wiring remaining (Phase 631)]`
- Real-Time Multiplayer Presence
- Proximity Voice & Text Chat
- Private Home Access Control
- Encrypted Local-First Vault *(Phase 649 — DEFERRED)*

## Immediate next task

Phases `670–679` and the standalone arcade pack are integrated and verified on `master` (see [`QUEUE.md`](./QUEUE.md) and [`docs/HISTORY.md`](./docs/HISTORY.md)). Speculative schemas and pillars (`education`, `home-editor`, `moderation`) are **frozen (bugfix-only)** until live 3D visual upgrades pass human browser verification.

**Post-playtest queue #1 and #2 are merged:** Brooklyn adapter split, per-frame budget, and backdrop-blur removal (`c8771a8`; merge `bfe812e`), plus vibrant Canvas 2.5D arcade themes, slower `Neon Alley`, and consistent Hub 3D framing (`bf0206a`; merge `3236cf0`). Stage 2B remains merged: Brooklyn renders through the Three.js path (`?renderer=three`) with PBR materials, HDR/PMREM lighting, and `cannon-es` physics. The local PBR/HDRI/`.glb` asset pipeline is planned; those assets are not yet committed or integrated. The WebGL 1 renderer remains the legacy fallback.

**Overnight living-world branch (`feat/overnight-living-world`, checkpointed through `00b905e`):** in-world Town-to-Orbit M brand mark, mode-aware unified `M` menu with submarine/vehicle controls, diegetic submarine-at-the-pier and shuttle-at-the-street-end boarding (Ocean and Space removed from the Travel menu), a living Brooklyn cast and ambient passing traffic, see-through interior windows, one Bauhaus facade, a sweeping curved avenue bend, diner `Grid Viper` 2.5D parity, and the ocean/`brooklyn-pbr` module splits. Verified on the branch: **95 test files, 647 passing tests**.

**Sunset palette, parallel Brooklyn, cast, cars, and cutscene pass (`fix/living-brooklyn-parallel-and-sunset`, commits `458211e`..`29ad442`):** Three.js is now the default renderer (WebGL 1 fallback via `?renderer=webgl1` and `Settings -> Advanced`), the Launcher Hub keeps its black starfield with a warm sunset red-orange palette and reliable Games drag-click navigation (`hitOk: true`, `#games` opens cleanly with all 5 games HTTP 200), the in-world `Town-to-Orbit M` logo sits in a 3D-beveled warm sunset plaque, `V` cycles `Third-person / Overhead / First-person`, cast/clipping defects are fixed (readable faces, slim satchel, cross-legged broadsheet reader with animated page turn, aligned cigarette/smoke, modest 1984 stroller family trio, awning/sign/alley fixes), cars use contoured beveled `ExtrudeGeometry` (~5.5s first pass), the curved avenue continuation is walkable, `Atlantic Ave` and `Greenpoint Ave` connect directly as parallel streets via a lit walkable mid-block alley (zero street-to-street teleport), and spaceship liftoff / submarine dive boarding triggers skippable ~3.2–3.3s cutscenes. Verified: **98 test files, 660 passing tests**, plus live Chrome CDP screenshots (disposal flat at 683 geometries / 59 textures across 2 round-trips).

Work the following in order:

1. **Human review & merge:** inspect `fix/living-brooklyn-parallel-and-sunset` in desktop/mobile Chrome and merge when satisfied.
2. **Polish & split follow-ups:** dress the plain grey building side visible behind the launchpad shuttle with brick/windows, and finish splitting `ocean-scene-adapter.js` (751 lines → 300–450 target).
3. **Classic module and assets:** plan the Classic WebGL 1 "How It Started" module and an optional `CC0` glTF asset pass.

## Key Docs

- [`AGENTS.md`](./AGENTS.md) — Mandatory agent/contributor rules & session continuity
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Layer overview, live subsystem contracts, integration seams, parallel lane rules
- [`docs/REPO_MAP.md`](./docs/REPO_MAP.md) — Auto-generated concise file/export/import index
- [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md) — Realistic 3D migration blueprint (`Three.js` + `cannon-es` + `CC0` glTF 2.0)
- [`CONTRIBUTORS.md`](./CONTRIBUTORS.md) — Public contributor credit policy, Track A creator principles, and attribution register
- [`docs/BUILD_A_MODULE.md`](./docs/BUILD_A_MODULE.md) — Plug-in socket guide: build, register, and validate a standalone game or in-world module
- [`docs/CLEANUP_AUDIT.md`](./docs/CLEANUP_AUDIT.md) — Duplicated helpers, legacy docs, and cleanup audit
- [`docs/WORLD_AUTHORING.md`](./docs/WORLD_AUTHORING.md) · [`docs/STANDALONE_GAMES_GUIDE.md`](./docs/STANDALONE_GAMES_GUIDE.md) · [`docs/EXPANSIONS_DESIGN.md`](./docs/EXPANSIONS_DESIGN.md) · [`docs/HUB_AND_PILLARS_DESIGN.md`](./docs/HUB_AND_PILLARS_DESIGN.md)
- [`docs/HISTORY.md`](./docs/HISTORY.md) & `docs/archive/` — Archived roadmap, completed milestones, and 4 superseded root reports *(archive only — skip at session start)*

## License

Mul-Yon is licensed under the **PolyForm Noncommercial License 1.0.0** (`LICENSE` / https://polyformproject.org/licenses/noncommercial/1.0.0).

`Required Notice: Copyright Itzhak Bloch (2026)`

Use is permitted for noncommercial, personal, educational, and public research purposes in accordance with the license terms. Commercial use requires a separate written license from the Licensor (**Itzhak Bloch**).

For commercial use notice, contributor workflow, public credit, legal terms, and third-party dependency tracking, see [`COMMERCIAL.md`](./COMMERCIAL.md), [`CONTRIBUTORS.md`](./CONTRIBUTORS.md), [`CONTRIBUTING.md`](./CONTRIBUTING.md), [`CLA.md`](./CLA.md) *(draft template)*, and [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
