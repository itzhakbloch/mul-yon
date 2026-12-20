# Mul-Yon Pillar Queue

Standalone long-term pillars tracked as issues. Each pillar ships as a self-contained plugin under `public/src/pillars/<domain>/` with its own `pillar.json`, isolated state, `PROGRESS.md`, unit tests (`tests/pillar-<domain>.test.mjs`), and a uniform `init` / `update` / `dispose` lifecycle adapter. Pillars never import sibling pillars; shared primitives belong in `public/src/core/`.

> **Read-only for Code `2` agents.** This file is updated only on `master` after a pillar merges or governance updates. Pillar-lane sessions must never edit it; each pillar tracks its own progress in `public/src/pillars/<domain>/PROGRESS.md`.
>
> **Queue separation:** This file tracks **isolated pillar modules only** (`public/src/pillars/<domain>/`). Main-app sequential phases (`660–669` merged to `master`; next `670–679` NOT started) are tracked separately in root [`QUEUE.md`](../../../QUEUE.md).
>
> **Governance hold:** No new speculative pillar should start until live browser wiring validates existing pillars (`moderation`, `education`, and `home-editor`).
>
> **Governance update (overnight integration, Phases 670–679 + standalone arcade pack):** all four merged pillars (`spatial-audio`, `education`, `moderation`, `home-editor`) now have thin browser-shell adapters under `public/src/app/` with accessible menu entries and dialogs. No pillar internals were modified. Live Headless Chrome CDP smoke (`1280x720` + `390x844`) passed across the Launcher Hub (all 5 standalone games), `play.html` sandboxed loader, `index.html`, and all 6 dialogs (`glError === 0`, 0 page errors). The **Governance hold** stays in place until the owner reviews the screenshots; see `OVERNIGHT_670_679_REPORT.md` at the repo root.

Status key: `OPEN` · `IN PROGRESS` · `MERGED` · `REMOVED`

Pillars are independent: the listing order carries no dependency and any one may be worked in its own `pillar/<domain>` worktree branch.

## 1. `moderation` — Proportional Timed Moderation & Appeal Engine

- Folder: `public/src/pillars/moderation/`
- Tests: `tests/pillar-moderation.test.mjs`
- Branch: `pillar/moderation`
- Status: `MERGED` (commit `48717a5`)
- Scope: proportional timed suspensions with stated reasons, evidence summaries, appeal paths, and automatic expiry instead of opaque shadowbans.
- [x] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [x] **M2** — Primary pure logic/state machines
- [x] **M3** — Edge cases, recovery, limits, localization hooks
- [x] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## 2. `education` — Living Campuses & Socratic Curriculum Engine

- Folder: `public/src/pillars/education/`
- Tests: `tests/pillar-education.test.mjs`
- Branch: `pillar/education`
- Status: `MERGED` (commit `25bdcbf`)
- Scope: walkable schools, universities, libraries, labs, and workshops with Socratic, age-appropriate companion tutoring and privacy-preserving progress.
- [x] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [x] **M2** — Primary pure logic/state machines
- [x] **M3** — Edge cases, recovery, limits, localization hooks
- [x] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## 3. `home-editor` — Personal Spaces, Placement Collision & Undo/Redo Engine

- Folder: `public/src/pillars/home-editor/`
- Tests: `tests/pillar-home-editor.test.mjs`
- Branch: `pillar/home-editor`
- Status: `MERGED` (commit `3164eda`)
- Scope: modular personal-space editing from safe validated definitions, with placement collision checks and undo/redo history.
- [x] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [x] **M2** — Primary pure logic/state machines
- [x] **M3** — Edge cases, recovery, limits, localization hooks
- [x] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## 4. `events` — Live Events, Venue Scheduling & Screening Rights Engine

- Folder: `public/src/pillars/events/` *(not present on `master`)*
- Tests: `tests/pillar-events.test.mjs` *(not present on `master`)*
- Branch: `pillar/events`
- Status: `REMOVED` *(removed/excluded per owner directive; no pillar folder, test file, or Hub route exists)*
- Scope: deferred/excluded from the active Hub and pillar tree.
- [ ] **M1** — Cancelled / excluded
- [ ] **M2** — Cancelled / excluded
- [ ] **M3** — Cancelled / excluded
- [ ] **M4** — Cancelled / excluded

## 5. `spatial-audio` — Spatial Soundscapes, Attenuation & Quiet-Zone Mixing Engine

- Folder: `public/src/pillars/spatial-audio/`
- Tests: `tests/pillar-spatial-audio.test.mjs`
- Branch: `feat/hub-and-pillars`
- Status: `MERGED` (via `feat/hub-and-pillars` commit `be2ceb5`)
- Scope: spatial soundscapes with distance attenuation, occluders, and quiet-zone mixing for comfort and accessibility.
- [x] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [x] **M2** — Primary pure logic/state machines
- [x] **M3** — Edge cases, recovery, limits, localization hooks
- [x] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## Future Track: Pluggable Physics Adapter

- **Status:** Opt-in `public/src/core/physics-adapter.js` wrapping the frozen zero-dependency kernel under `public/src/experimental/physics/` is merged on `master` (not yet wired into live Brooklyn gameplay).
- **Scope:** Isolate future physics simulation behind Mul-Yon's own rigid-body, collider, raycast, and vehicle adapter interface (`public/src/core/physics-adapter.js`) — never tie world, vehicle, or gameplay logic directly to a single vendor kernel.
- **License gate:** Any external library or physics kernel must carry an explicit permissive or public-domain license (`MIT`, `Apache-2.0`, `zlib`, `CC0`, or `Unlicense` — never unlicensed "anonymous" code, and no revenue-sharing or royalty-bearing engines without explicit owner approval).
