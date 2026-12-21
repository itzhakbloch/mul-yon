# Mul-Yon Main Queue - Post-Playtest Follow-ups

> **Active Next Action:** Post-playtest queue items #1 (Brooklyn split/perf/blur) and #2 (Canvas 2.5D arcade themes, `Neon Alley` pacing, Hub framing) are **merged on `master`** at `bfe812e` (`c8771a8`) and `3236cf0` (`bf0206a`); the verified baseline is **91 test files, 625 passing tests**. Next up: human visual playtest, diner-cabinet 2.5D parity, then the Classic WebGL 1 "How It Started" module plan. **Stage 2B is merged on `master`** (`1d4087c`, look-dev `f71e260`, playtest fixes `d20bbdb`): Three.js Brooklyn PBR/PMREM adapter, `cannon-es` physics, glTF/HDRI asset loader, and `CC0` provenance validation in [`public/assets/PROVENANCE.json`](./public/assets/PROVENANCE.json); the WebGL 1 renderer remains the default fallback until the review passes. **Stage 2A remains merged** (`34e3324`; vendor/hygiene `8e87948`) with `Three.js 0.187.0` + `cannon-es 0.20.0` (`MIT`, verbatim notices in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md)) and the `harbor-reef-dive` / `solar-orbit` vertical slices.
>
> **Hard Freeze:** Zero new speculative pure-logic phases, zero new schemas, and zero new pillars until live 3D visual upgrades pass human browser verification. The `education`, `home-editor`, and `moderation` pillars are **FROZEN (bugfix-only)**. The unwired frozen physics lab was removed in Stage 1 (recoverable at Git tag `backup/pre-threejs-cleanup` → `85cab62`).
>
> **Completed Historical Queue (`670–679`):** Merged and verified on `master` (see [`docs/HISTORY.md`](./docs/HISTORY.md), [`docs/archive/AUDIT_660_669.md`](./docs/archive/AUDIT_660_669.md), and [`OVERNIGHT_670_679_REPORT.md`](./OVERNIGHT_670_679_REPORT.md)).

---

## Active Queue (Post-Playtest)

| # | Status | Task | Primary Target Files | Done When |
| --- | --- | --- | --- | --- |
| **1** | `DONE` | Split the Brooklyn adapter and cut per-frame work - **merged `bfe812e` (`c8771a8`)** | `public/src/three/brooklyn-*.js` (+ focused modules), `tests/three-stage2b-brooklyn.test.mjs` | The adapter is split by responsibility; no per-frame `[...lamps].sort(...)`; sky/fog/uniform updates are dirty-checked; 3D update/render pauses while a full overlay covers the canvas; suite stays green |
| **2** | `DONE` | Arcade 2.5D themes, Neon Alley speed, Hub framing - **merged `3236cf0` (`bf0206a`)** | `public/games/*`, `public/src/arcade-*.js`, `public/launcher.css`, `public/src/hub-ui/*` | The 5 standalone games have vibrant, distinct Canvas 2.5D themes (zero WebGL, no `shadowBlur`); Neon Alley starts slower; Hub subviews/cards share consistent extruded 3D framing |
| **3** | `OPEN` | Human visual playtest | Browser QA notes | Desktop/mobile pass over the merged 2.5D games, `Neon Alley` pacing, cockpit/steering, the overnight waterfront/launchpad/interior-window visuals, plus the `?renderer=three` default decision |
| **4** | `DONE` | Diner cabinet 2.5D parity | `public/src/app/arcade-panel.js` | The new `Grid Viper` 2.5D look is mirrored inside the diner cabinet (overnight branch `89bca91`) |
| **5** | `OPEN` | Classic module + asset plan | `docs/THREE_JS_MIGRATION_PLAN.md` | The Classic WebGL 1 "How It Started" module is scoped and an optional `CC0` glTF asset pass is planned (plan only, no code) |

> **Overnight living-world branch (`feat/overnight-living-world`, 2026-12-21):** checkpointed through `00b905e` with 8 commits - hub/brand fixes, unified mode-aware menu, diegetic submarine/shuttle boarding, living cast + ambient traffic, see-through interior windows/Bauhaus/curved bend, diner arcade parity, and the ocean/`brooklyn-pbr` splits.
>
> **Sunset palette, parallel Brooklyn, cast, cars & cutscene pass (`fix/living-brooklyn-parallel-and-sunset`, 2026-12-21):** 7 commits (`458211e`..`29ad442`) make **Three.js the default renderer** (WebGL 1 fallback via `?renderer=webgl1` / `Settings -> Advanced`), fix Chromium Windows Games click-with-drag (flattened `.hub-rig`/`.hub-grid` hit plane + `draggable="false"`), apply the warm sunset red-orange palette over the black starfield, frame the in-world `Town-to-Orbit M` logo in a 3D plaque, add `V` 3rd/High/1st camera cycling, upgrade faces/reader/smoker/clipping fixes + modest 1984 stroller family trio, add contoured beveled `ExtrudeGeometry` cars (~5.5s first pass), extend walkable curved avenue continuation, connect `Atlantic Ave` and `Greenpoint Ave` as parallel streets via a lit walkable mid-block alley (zero street-to-street teleport), and add skippable spaceship liftoff & submarine dive cutscenes (~3.2–3.3s). Verified: **98 test files, 660 passing tests**, plus live Chrome CDP screenshots (disposal flat across 2 round-trips: 683 geometries / 59 textures, `glError === 0`).

---

## Reference Queue (Stage 2 - Realistic 3D Migration)

| Stage | Status | Scope | Reference |
| --- | --- | --- | --- |
| **Stage 1** | `DONE` | Vision/credit (`CONTRIBUTORS.md`), legal drafts (`CLA.md`, `COMMERCIAL.md`, `CONTRIBUTING.md`, PR template, `THIRD_PARTY_LICENSES.md`), permissive-vendoring policy, remove frozen physics lab (`backup/pre-threejs-cleanup`), write migration plan | [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md) |
| **Stage 2A** | `DONE (merged)` | Vendored `Three.js 0.187.0` + `cannon-es 0.20.0` locally (`MIT`, verbatim notices), added `public/assets/PROVENANCE.json`, added `public/src/three/` adapters (`three-engine`, `ocean-scene-adapter`, `space-scene-adapter`, `procedural-pbr`, `portal-normalizer`, `disposal`), and shipped realistic `harbor-reef-dive` & `solar-orbit` vertical slices; merged on `master` at `34e3324` / `8e87948`, selective gate unlocks only those 2 worlds (9 expansion worlds stay gated) | [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md) §2–§4 |
| **Stage 2B** | `DONE (merged + playtest fixes)` | Upgraded Brooklyn (`atlantic-ave`, `greenpoint`) with Three.js PBR materials, HDR/PMREM lighting, `CC0` glTF/HDRI asset loading, `cannon-es` physics, and provenance validation; merged on `master` at `1d4087c`, followed by look-dev `f71e260` and playtest fixes `d20bbdb`. WebGL 1 fallback retained until human visual review of `?renderer=three` | [`docs/THREE_JS_MIGRATION_PLAN.md`](./docs/THREE_JS_MIGRATION_PLAN.md) §5 |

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
