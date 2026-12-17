# Mul-Yon Pillar Queue

Standalone long-term pillars tracked as issues. Each pillar ships as a self-contained plugin under `public/src/pillars/<domain>/` with its own `pillar.json`, isolated state, `PROGRESS.md`, unit tests (`tests/pillar-<domain>.test.mjs`), and a uniform `init` / `update` / `dispose` lifecycle adapter. Pillars never import sibling pillars; shared primitives belong in `public/src/core/`.

> **Read-only for Code `2` agents.** This file is updated only on `master` after a pillar merges. Pillar-lane sessions must never edit it; each pillar tracks its own progress in `public/src/pillars/<domain>/PROGRESS.md`.

Status key: `OPEN` · `IN PROGRESS` · `MERGED`

Pillars are independent: the listing order carries no dependency and any one may be worked in its own `pillar/<domain>` worktree branch.

## 1. `moderation` — Proportional Timed Moderation & Appeal Engine

- Folder: `public/src/pillars/moderation/`
- Tests: `tests/pillar-moderation.test.mjs`
- Branch: `pillar/moderation`
- Status: `OPEN`
- Scope: proportional timed suspensions with stated reasons, evidence summaries, appeal paths, and automatic expiry instead of opaque shadowbans.
- [ ] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [ ] **M2** — Primary pure logic/state machines
- [ ] **M3** — Edge cases, recovery, limits, localization hooks
- [ ] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## 2. `education` — Living Campuses & Socratic Curriculum Engine

- Folder: `public/src/pillars/education/`
- Tests: `tests/pillar-education.test.mjs`
- Branch: `pillar/education`
- Status: `OPEN`
- Scope: walkable schools, universities, libraries, labs, and workshops with Socratic, age-appropriate companion tutoring and privacy-preserving progress.
- [ ] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [ ] **M2** — Primary pure logic/state machines
- [ ] **M3** — Edge cases, recovery, limits, localization hooks
- [ ] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## 3. `home-editor` — Personal Spaces, Placement Collision & Undo/Redo Engine

- Folder: `public/src/pillars/home-editor/`
- Tests: `tests/pillar-home-editor.test.mjs`
- Branch: `pillar/home-editor`
- Status: `OPEN`
- Scope: modular personal-space editing from safe validated definitions, with placement collision checks and undo/redo history.
- [ ] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [ ] **M2** — Primary pure logic/state machines
- [ ] **M3** — Edge cases, recovery, limits, localization hooks
- [ ] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## 4. `events` — Live Events, Venue Scheduling & Screening Rights Engine

- Folder: `public/src/pillars/events/`
- Tests: `tests/pillar-events.test.mjs`
- Branch: `pillar/events`
- Status: `OPEN`
- Scope: live music, theater, and cinema events with venue scheduling, rights-gated screenings, and per-viewer media variants.
- [ ] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [ ] **M2** — Primary pure logic/state machines
- [ ] **M3** — Edge cases, recovery, limits, localization hooks
- [ ] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

## 5. `spatial-audio` — Spatial Soundscapes, Attenuation & Quiet-Zone Mixing Engine

- Folder: `public/src/pillars/spatial-audio/`
- Tests: `tests/pillar-spatial-audio.test.mjs`
- Branch: `pillar/spatial-audio`
- Status: `OPEN`
- Scope: spatial soundscapes with distance attenuation, occluders, and quiet-zone mixing for comfort and accessibility.
- [ ] **M1** — `pillar.json` + `PROGRESS.md` + core schemas/validators
- [ ] **M2** — Primary pure logic/state machines
- [ ] **M3** — Edge cases, recovery, limits, localization hooks
- [ ] **M4** — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests
