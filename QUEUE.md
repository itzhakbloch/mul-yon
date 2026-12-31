# Mul-Yon Main Queue - Post-Playtest Follow-ups

> **Active Next Action:** Local `master` baseline is `b5f4bfa` (`origin/master`). Branch `feat/man-worker-v2-and-soft-pharmacy-light` (off `b5f4bfa`, local code+docs committed, merged on master) upgrades `man_worker` to Character v2 LOD0 (`1363992 B`, 137 bones, 22 ARKit morphs, 2 embedded clips `walk_neutral`+`standing_idle`, lossless PNG MR maps, 512x512 max; LOD1 held in staging due sleeve/chest/collar defects) and softens corner-pharmacy indoor light fade (sky-lighting `sunScale 0.60`, `hemiScale 0.65`, `envScale 0.45` with `dt` lerp + snap when `dt` omitted/`reducedMotion`; `pharmacy-interior-fill 0.95`). Verified: `1226` tests / `1226` pass / `0` fail / `0` skipped / `duration_ms 126663.2235`, `68/68` GLBs pass, EstVRAM `173.55 MB` grand total (streamable `92.26 MB` / `32.00 MB` mobile budget, `256.00 MB` desktop cap, ~`1.37 MB` saved vs prior `174.92 MB`), `check-animations-glb --strict` `ok=true, failures=0, warnings=8`, `git diff --check` clean. **Next Priorities:** merge/push `feat/man-worker-v2-and-soft-pharmacy-light` after gates, human Chrome smoke pass for `man_worker` v2 LOD0 and pharmacy light fade, then next Character v2 follow-up (`man_worker` LOD1 after sleeve/chest/collar fix) and remaining clerk `v2.5` polish.
>
> **Frozen Per v11 Character Until Replaced by Character v2:** v11-specific cast polish / IK fixes on characters not yet replaced (including Stage 5 Blender tweaks on current `man_smoker`/`man_suit` GLBs) and procedural `atlantic-ave.json` cleanup. Shared streaming/lifecycle/bfcache bugfixes and v2 character iterations still proceed.
>
> **Deferred Until After Character v2:** `asset-loader.js` refcount eviction, `night-run-3d` provenance/budget wiring, monolith splits (`brooklyn-cast-glb.js`, `brooklyn-scene-adapter.js`, `world-travel.js`), and 52-file UTF-8 BOM cleanup.
> **Platform direction (deferred):** See `docs/PLATFORM_DIRECTION.md` for deferred adaptive-quality governor tuning, deterministic-core audit, and server-side admin control panel (no change to #1?#9 statuses/schedule).
>
> **Workflow rule:** Sync `STATUS.json`/`QUEUE.md` *post-merge* on `master` (never pre-merge inside a feature branch) so docs record the real merged SHA/state.
>
> **Hard Freeze:** Zero new speculative pure-logic phases, zero new schemas, and zero new pillars until live 3D visual upgrades pass human browser verification. The `education`, `home-editor`, and `moderation` pillars are **FROZEN (bugfix-only)**. The unwired frozen physics lab was removed in Stage 1 (recoverable at Git tag `backup/pre-threejs-cleanup` → `85cab62`).
>
> **Completed Historical Queue (`670–679`):** Merged and verified on `master` (see [`docs/HISTORY.md`](./docs/HISTORY.md), [`docs/archive/AUDIT_660_669.md`](./docs/archive/AUDIT_660_669.md), and [`OVERNIGHT_670_679_REPORT.md`](./OVERNIGHT_670_679_REPORT.md)).

---

## Active Queue (Asset Budget & Brooklyn Follow-ups)

| # | Status | Task | Primary Target Files | Done When |
| --- | --- | --- | --- | --- |
| **1** | `DONE (merged at 9e7a2d2)` | **Character v2 clean Blender pipeline** — pilot **`clerk_pharmacy`** v2.4 merged on master (`fcff98f`, `831446d`, `f5cc9d7`, `4d2373c`, `6532dcd`, merges through `9e7a2d2`; scripts under `E:\mul-yon-project\studio\generators\characters_v2\`) | `E:\mul-yon-project\studio\generators\characters_v2\`, `public/worlds/packages/brooklyn-1984/assets/models/characters/clerk_pharmacy.glb`, `PROVENANCE.json` | Merged on local `master` and passes headless quality/budget/animation gates; live Chrome visual confirmation tracked in #12 |
| **2** | `FROZEN` | v11 cast polish / IK fixes on remaining v11 GLBs (frozen per v11 character until its Character v2 replacement) | `brooklyn-cast-ik.js`, `brooklyn-cast-glb.js`, v11 character GLBs | Per character: unfreezes only for blockers or lands via that character's v2 replacement |
| **3** | `FROZEN` | Procedural `atlantic-ave.json` cleanup (frozen per remaining v11 character until its v2 replacement) | `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json` | Frozen per remaining v11 cast until Character v2 replaces v11 |
| **4** | `DEFERRED` | `asset-loader.js` refcount eviction | `public/src/core/engine/asset-loader.js` | Post-Character v2 |
| **5** | `DEFERRED` | `night-run-3d` provenance & budget wiring | `public/games/night-run-3d/`, `public/assets/PROVENANCE.json`, `config/asset-budget.json` | Post-Character v2 |
| **6** | `DEFERRED` | Monolith splits (`brooklyn-cast-glb.js`, `brooklyn-scene-adapter.js`, `world-travel.js`) | `public/worlds/packages/brooklyn-1984/src/scene/`, `public/src/core/app/` | Post-Character v2 |
| **7** | `DEFERRED` | 52-file UTF-8 BOM cleanup | 52 existing BOM-prefixed files | Post-Character v2 |
| **8** | `OPEN` | Live `?perf=1` Harbor Reef round-trip leak check (desktop + mobile) + pianist bench/seat Y visual check after `03e37b1` | `public/worlds/packages/brooklyn-1984/src/scene/`, `public/src/core/engine/`, browser QA | Manual perf pass records no leak across Harbor Reef round-trip; pianist seat height confirmed in Chrome |
| **9** | `OPEN` | Sidewalk dedup + `shadowMap` telemetry label cleanup | `public/worlds/packages/brooklyn-1984/src/scene/`, `public/src/core/engine/asset-stream-*`, perf HUD/telemetry | Duplicate sidewalk path removed and telemetry label names `shadowMap` accurately |
| **10** | `DONE on master (LOD0; LOD1 staging)` | **Character v2 `man_worker` LOD0** via clean Blender pipeline (`feat/man-worker-v2-and-soft-pharmacy-light` merged on master at `f905eb7`; LOD1 held in staging) | `E:\mul-yon-project\studio\generators\characters_v2\`, `public/worlds/packages/brooklyn-1984/assets/models/characters/man_worker.glb`, `PROVENANCE.json` | LOD0 passes `check-glb-quality`, `check-asset-budget --strict`, `check-animations-glb --strict`, provenance hash; LOD1 held in staging (sleeve/chest/collar defects); browser smoke pending |
| **11** | `OPEN (partial on branch)` | **Clerk `v2.5` minor polish** — corridor centering landed (`11.64`); branch `feat/man-worker-v2-and-soft-pharmacy-light` softens pharmacy light fade (`0.60/0.65/0.45` lerp, fill `0.95`); remaining: left-side hem slit + any remaining washout after browser check | `public/worlds/packages/brooklyn-1984/assets/models/characters/clerk_pharmacy.glb`, `public/worlds/packages/brooklyn-1984/src/scene/brooklyn-scene-world.js`, `public/worlds/packages/brooklyn-1984/src/scene/brooklyn-sky-lighting.js` | Hem slit resolved and indoor washout balance verified in Chrome; gates stay green |
| **12** | `OPEN` | **Human Chrome smoke / visual verification pass** — verify pharmacy indoor light attenuation + clerk `11.64` centering (this branch), night-run bfcache suspend/resume, cast retry/clip recovery, and pianist seat Y (with #8) | Chrome browser QA, `public/games/night-run-3d/`, `public/worlds/packages/brooklyn-1984/` | Human browser checklist signed off with 0 console/page errors |
| **13** | `OPEN` | Copyable 2D standalone starter template + labeled first issues for contributors | `docs/BUILD_A_MODULE.md`, `docs/STANDALONE_GAMES_GUIDE.md`, `public/src/hub/games-index.js` | Copyable starter passes `validate-game.mjs` and `validateGameEntry`; first-issue labels/links published |
| **14** | `OPEN` | Weak-phone mobile performance & EstVRAM measurement (`173.55 MB` EstVRAM exceeds `32.00 MB` mobile budget by `141.55 MB`) | `config/asset-budget.json`, `public/src/core/engine/asset-stream-*`, mobile device QA | Measured mobile FPS/memory recorded on a weak phone and budget mitigation plan updated |

---

## Reference Queue (Stage 2 - Realistic 3D Migration)

| Stage | Status | Scope | Reference |
| --- | --- | --- | --- |
| **Stage 1** | `DONE` | Vision/credit (`CONTRIBUTORS.md`), legal drafts (`CLA.md`, `COMMERCIAL.md`, `CONTRIBUTING.md`, PR template, `THIRD_PARTY_LICENSES.md`), permissive-vendoring policy, remove frozen physics lab (`backup/pre-threejs-cleanup`), write migration plan | [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md) |
| **Stage 2A** | `DONE (merged)` | Vendored `Three.js 0.187.0` + `cannon-es 0.20.0` locally (`MIT`, verbatim notices), added `public/assets/PROVENANCE.json`, added `public/worlds/packages/brooklyn-1984/src/scene/` and `public/src/core/engine/` adapters (`three-engine`, `ocean-scene-adapter`, `space-scene-adapter`, `procedural-pbr`, `portal-normalizer`, `disposal`), and shipped realistic `harbor-reef-dive` & `solar-orbit` vertical slices; merged on `master` at `34e3324` / `8e87948`, selective gate unlocks only those 2 worlds (9 expansion worlds stay gated) | [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md) §2–§4 |
| **Stage 2B** | `DONE (merged + playtest fixes)` | Upgraded Brooklyn (`atlantic-ave`, `greenpoint`) with Three.js PBR materials, HDR/PMREM lighting, `CC0` glTF/HDRI asset loading, `cannon-es` physics, and provenance validation; merged on `master` at `1d4087c`, followed by look-dev `f71e260` and playtest fixes `d20bbdb`. Three.js is now the default renderer; WebGL 1 remains an opt-in fallback | [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md) §5 |
| **Stage 3 / M2** | `DONE (merged on master)` | Pure ARKit facial rig (`brooklyn-facial-rig.js`, `d3be318`), drift guard, roll-invariant eye axes, catchlights, Stage 3C/3D Frank mouth-anchored `oris02`/`oris06` IK + downward raw-elbow pole (1.09cm filter tip, elbow -14.5cm below shoulder), `?tune=smoker` UI, lush non-squashed trees, distinct `woman_casual` clones (red/navy/teal), unnamed NPC suppression, Node 22 CI tier fix + piano provenance sync (`cda893e`), and live Chrome CDP QA (0 console/page errors). Blender-only items deferred to Stage 5 | `STATUS.json`, `docs/HISTORY.md` |
| **Stage 4** | `OPEN` | VRAM texture diet on `man_smoker.glb`, `corner_cafe_1984.glb` shared maps + instancing, `piano_apartment` `disposeFurnishings`, unified `AssetStreamScheduler`, lazy retargeting, and `splash_logo.glb` diet | `STATUS.json` |
| **Pre-v2 Wave** | `DONE (merged --ff-only on master)` | `893eaa2` → `3fcf605` (13 commits, unpushed): GLB cast streaming + hysteresis/disposables (`11m`/`15m` indoor `clerk_pharmacy` radius), Frank inhale IK calibration (`8842955`), `woman_casual` Blender 5.3 cup/grip/sweater/drinking rebuild (`680cf3f`), headless `check-animations-glb` gate (`331e089`), Wave 2 hygiene (`c381260`), pianist retargeting via instance-scoped unposed `brooklyn-man-suit` prototype + `getClipForTarget` (`03e37b1`), lighting/exposure/hemi/IBL/exterior-only fog balance (`7a9f39c`), Hub `launcher.css` scroll fix (`48d153e`), `REPO_MAP.md` sync (`3fcf605`), plus baseline pianist audit/doc sync | `STATUS.json`, `tools/check-animations-glb.mjs` |
| **Character v2** | `ACTIVE (pilot + man_worker LOD0 merged on master; LOD1 staging)` | Clean Blender character pipeline permanently stored under `E:\mul-yon-project\studio\generators\characters_v2\`. Pilot `clerk_pharmacy` v2.4 merged on master at `9e7a2d2`; `man_worker` v2 LOD0 merged at `f905eb7` (LOD1 staging-only, sleeve/chest/collar defects). Review fixes merged (`fix/review-bfcache-cast-sync`, `fix/review-afternoon-cast-cap-and-backoff` at `8a4146d`). Next: `man_worker` LOD1 after defect fix, then next character + clerk v2.5 minor polish. | `STATUS.json`, `QUEUE.md` |

---

## Historical Reference — Completed Queue (`670`–`679`, Archived)

*(Retained concisely for traceability — zero active speculative pure-logic phases remain.)*

| Phase | Track | Title | Primary Target Files | Depends On |
| --- | --- | --- | --- | --- |
| **670** | Browser | Replenish Queue + Server MIME Hygiene + Launcher Hub Menu Link | `QUEUE.md`, `README.md`, `STATUS.json`, `server-content-types.js`, `server.js`, `public/src/app/ui-panels.js`, `tests/server-content-types.test.mjs`, `tests/app-menu-hub-link.test.mjs` | `ecfa573` |
| **671** | Data | Complete Storefront Hours & Window Cards Across Brooklyn | `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`, `public/src/storefront-catalog.js`, `tests/storefront-hours.test.mjs`, `tests/storefront-catalog.test.mjs`, `tests/world-placement.test.mjs`, `tests/companion.test.mjs` | `670` |
| **672** | Browser | Live Theater Screening Room Panel | `public/src/app/theater-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app/interaction-controller.js`, `public/src/app.js`, `tests/app-theater-panel.test.mjs` | `670` |
| **673** | Browser | Live Spatial-Audio WebAudio Bridge (muted by default) | `public/src/app/audio-bridge.js` (new), `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-audio-bridge.test.mjs` | `670` |
| **674** | Browser | Live Expressive Avatar Studio Panel | `public/src/app/avatar-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-avatar-panel.test.mjs` | `670` |
| **675** | Browser | Live `home-editor` Blueprint Room Editor Panel | `public/src/app/home-editor-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-home-editor-panel.test.mjs` | `670` |
| **676** | Browser | Live `education` Living Campus Study Panel | `public/src/app/education-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-education-panel.test.mjs` | `670` |
| **677** | Browser | Live `moderation` Transparency & Appeals Panel | `public/src/app/moderation-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-moderation-panel.test.mjs` | `670` |
| **678** | Browser | Interaction Anchors + Accessibility/Mobile Hygiene Audit | `public/src/app/interaction-anchors.js` (new), `public/src/app/interaction-controller.js`, `public/index.html`, `public/styles.css`, `tests/app-panels-hygiene.test.mjs` | `672`–`677` |
| **679** | Docs | Full Documentation Sync, Governance Review Note & Morning Report | `README.md`, `ARCHITECTURE.md`, `QUEUE.md`, `STATUS.json`, `public/src/pillars/QUEUE.md`, `OVERNIGHT_670_679_REPORT.md` | `670`–`678` |

---

## Execution log (`overnight/670-679`)

| Phase | Status | Commit | Summary |
| --- | --- | --- | --- |
| 670 | `DONE` | `96d49d0` | Replenished this queue, added server MIME types, Launcher Hub menu link |
| 671 | `DONE` | `3432e82` | Posted hours + window cards for the last 7 Brooklyn shops |
| 672 | `DONE` | `3cf2b10` | Live theater screening room panel (`media-session` + `media-preferences`) |
| 673 | `DONE` | `324b043` | Muted-by-default spatial-audio WebAudio bridge + menu toggle |
| 674 | `DONE` | `c5ff288` | Expressive avatar studio (layered SVG + spatial text + storage) |
| 675 | `DONE` | `1a434bb` | Home-editor blueprint room editor panel |
| 676 | `DONE` | `43321d7` | Education Socratic study desk with realm labels |
| 677 | `DONE` | `15a3d73` | Moderation transparency & appeals preview |
| 678 | `DONE` | `4ca6bad` | Street/interior anchor resolver + panel hygiene audit |
| 679 | `DONE` | final docs commit | Documentation sync, governance note, and morning report |

Final verification on the branch: **89 test files, 601/601 tests passing**, 99-module import graph with **zero cycles**, `git diff --check` clean. `master` stays untouched at `ecfa573` until the owner merges `overnight/670-679`.

---

## Detailed Phase Specs

### Phase 670 — Browser: Replenish Queue + Server MIME Hygiene + Launcher Hub Menu Link
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `QUEUE.md`, `README.md`, `STATUS.json`, `server-content-types.js` (new), `server.js`, `public/src/app/ui-panels.js`, `tests/server-content-types.test.mjs`, `tests/app-menu-hub-link.test.mjs`
- **Scope & Hygiene:** Define `670–679` in the queue docs (keeping `events` excluded and honoring the pillar governance hold). Add missing static MIME entries (`.svg`, `.ico`, `.png`, `.webp`, `.woff2`, `.wasm`) with Node built-ins only. Add one `"Launcher Hub"` item to the `#menu-panel` drawer that navigates to `./launcher.html` relatively; no permanent HUD button.
- **Acceptance Criteria:**
  1. `QUEUE.md`, `README.md` (`## Immediate next task`), and `STATUS.json` (`nextTask`) describe the same `670–679` window.
  2. `server-content-types.js` serves the six new asset types and falls back to `application/octet-stream`.
  3. The menu exposes exactly one Launcher Hub entry and resolves `launcher.html` relative to `document.baseURI`.
- **Verification:** `node --check server-content-types.js server.js public/src/app/ui-panels.js; node --test tests/server-content-types.test.mjs tests/app-menu-hub-link.test.mjs tests/*.test.mjs; git diff --check`

### Phase 671 — Data: Complete Storefront Hours & Window Cards Across Brooklyn/Greenpoint
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`, `public/worlds/era/1980s/nyc/brooklyn/greenpoint.json`, `public/src/storefront-catalog.js`, `tests/storefront-hours.test.mjs`, `tests/storefront-catalog.test.mjs`, `tests/world-placement.test.mjs`, `tests/companion.test.mjs`
- **Scope & Hygiene:** Post period-appropriate `storefrontHours` for the shops still missing schedules (per `docs/archive/AUDIT_660_669.md`: 7 shops) and add read-only window cards for the remaining unposted shops in both Brooklyn worlds. Keep `homes` counts, `movementBounds`, doorways, patrol paths, and every existing storefront/catalog entry untouched.
- **Acceptance Criteria:**
  1. Every storefront in both Brooklyn worlds resolves an availability state (no `unposted` fallbacks left).
  2. Catalogs remain read-only printed-price strings: zero commerce, crypto, payment, or PII.
  3. `tests/world-placement.test.mjs` and `tests/companion.test.mjs` stay green with unchanged entity counts.

### Phase 672 — Browser: Live Theater Screening Room Panel
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/src/app/theater-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app/interaction-controller.js`, `public/src/app.js`, `tests/app-theater-panel.test.mjs`
- **Scope & Hygiene:** An accessible `#theater-panel` dialog (English chrome) driven by `media-session.js` + `media-preferences.js` over `corner-theater-interior`'s `mediaFixture`: play/pause/seek, live RTL/LTR caption box, `en-US` original vs approved `he-IL` variant switcher, opt-in speech preview (off by default, explicit click), and an adaptation disclosure (rationale, protected facts/names, attribution). Reachable with `E` inside the Bijou AND from a clearly labeled `#menu-panel` demo entry. All media paths resolve relative to `document.baseURI` (never `/media/...`).
- **Acceptance Criteria:**
  1. Default-deny rights gating: no adaptation plays without an approved manifest and explicit opt-in.
  2. Captions set `dir` from the cue locale while every button/label stays English.
  3. `Escape` closes the panel, restores focus, and never traps the player.

### Phase 673 — Browser: Live Spatial-Audio WebAudio Bridge (Muted/Off by Default)
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/src/app/audio-bridge.js` (new), `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-audio-bridge.test.mjs`
- **Scope & Hygiene:** Consume `pillars/spatial-audio/index.js` read-only. Pure cue/mixer snapshot adapter plus a guarded WebAudio synthesizer (ambient street/interior beds, footstep pulse, diner muffling, quiet-zone dip; zero external audio files). No-ops cleanly without `AudioContext` or when blocked. Strictly OFF/muted by default with one accessible `"Spatial audio"` toggle in `#menu-panel` reporting `Off`, `Active`, or `Unavailable`, disposing on `leaveWorld()` and `pagehide`.
- **Acceptance Criteria:**
  1. Creating the bridge never starts an `AudioContext`; only an explicit toggle click may.
  2. Toggling twice is idempotent and disposal leaves no timers or nodes.
  3. Interior scenes muffle and quiet zones dip the plan deterministically.

### Phase 674 — Browser: Live Expressive Avatar Studio Panel
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/src/app/avatar-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-avatar-panel.test.mjs`
- **Scope & Hygiene:** An accessible `#avatar-panel` dialog (`role="dialog"`, focus return, `Escape`) reached from `#menu-panel` (`"Avatar studio"`). Uses the real `avatar-builder.js` presets, body/face fields, unrestricted traits (horns, tail, fangs, ears, wings, …) and accessories, a layered original 2D SVG preview (no WebGL, no external assets), live `spatial-descriptions.js` announcements, and safe `localStorage` persistence (`mulyon.avatar.v1`, try/catch, zero PII).
- **Acceptance criteria:** every trait/accessory renders as an SVG layer; invalid stored JSON falls back to a preset; the description updates live.

### Phase 675 — Browser: Live `home-editor` Blueprint Room Editor Panel
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/src/app/home-editor-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-home-editor-panel.test.mjs`
- **Scope & Hygiene:** Consume `pillars/home-editor/index.js` read-only. A `#home-editor-panel` dialog reachable from `#menu-panel` (`"Home editor"`) inside a home (or a clearly marked local-only preview): 2D top-down SVG room layout, add/move/rotate furniture with real collision/bounds feedback, undo/redo, JSON export/reset, and isolated draft persistence (`mulyon.home-editor.draft.v1`).
- **Acceptance criteria:** overlapping placements are rejected by the pillar engine, undo/redo is deterministic, and drafts never touch shared world data.

### Phase 676 — Browser: Live `education` Living Campus Study Panel
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/src/app/education-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-education-panel.test.mjs`
- **Scope & Hygiene:** Consume `pillars/education/index.js` read-only. A `#education-panel` dialog (`"Study desk"` in `#menu-panel`) browses the pillar's actual curriculum/lessons and Socratic prompts, steps through exercises with realm labeling (`era` reconstruction / `real-world` / `fiction`), and stores local privacy-preserving progress with try/catch and zero PII.
- **Acceptance criteria:** no invented external content, realm labels come from the pillar locale helper, and progress survives reload while never containing identity data.

### Phase 677 — Browser: Live `moderation` Transparency & Appeals Panel
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/src/app/moderation-panel.js` (new), `public/index.html`, `public/styles.css`, `public/src/app/ui-panels.js`, `public/src/app.js`, `tests/app-moderation-panel.test.mjs`
- **Scope & Hygiene:** Consume `pillars/moderation/index.js` read-only. A `#moderation-panel` dialog (`"Safety & appeals"` in `#menu-panel`) runs the real timed-suspension and appeal state machine on an isolated local sample fixture, explicitly labeled `"Local transparency preview — no server or account data"`, showing expiry, reason, evidence summary, and a simulated appeal with zero PII or raw biometrics.
- **Acceptance criteria:** expiry and appeal transitions match the pillar engine; nothing is stored or transmitted; the preview label is always visible.

### Phase 678 — Browser: Interaction Anchors + Accessibility/Mobile Hygiene Audit
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `public/src/app/interaction-anchors.js` (new), `public/src/app/interaction-controller.js`, `public/index.html`, `public/styles.css`, `tests/app-panels-hygiene.test.mjs`
- **Scope & Hygiene:** Reconcile `world-interactions.js` with `interaction-controller.js`: a pure anchor resolver that keeps street (`exterior`) and interior coordinate spaces strictly separate and resolves canonical `worldId` + `realmType`. Static audit of every panel: unique DOM IDs, ARIA roles/`aria-live`/`aria-expanded`/`hidden`, `Escape` focus return, `prefers-reduced-motion`, `390x844` overflow safety, zero `innerHTML` with dynamic data, zero external URLs, zero root-absolute paths.
- **Acceptance criteria:** no interior anchor ever matches street coordinates; the hygiene test enumerates every new dialog and fails on duplicates, missing labels, or forbidden patterns.

### Phase 679 — Docs: Full Documentation Sync, Governance Review Note & Morning Report
- **Status:** `DONE` (see the execution log above)
- **Target Files:** `README.md`, `ARCHITECTURE.md`, `QUEUE.md`, `STATUS.json`, `public/src/pillars/QUEUE.md`, `OVERNIGHT_670_679_REPORT.md`
- **Scope & Hygiene:** Sync root docs, record in `public/src/pillars/QUEUE.md` that all four merged pillars now have thin browser-shell adapters awaiting human Chrome verification before the governance hold lifts, and write `OVERNIGHT_670_679_REPORT.md` (milestone table, exact test totals, circular-import check, `git diff --check`, `git status`, a 5-minute morning browser checklist, and the exact `git merge --no-ff overnight/670-679` command).
- **Acceptance criteria:** `STATUS.json` parses; report contains every required section; no claim is made that a human visual pass happened.
