# Home Editor Pillar Progress

Pillar: `home-editor` — Personal Spaces, Placement Collision & Undo/Redo Engine
Branch: `pillar/home-editor`
Folder: `public/src/pillars/home-editor/`
Tests: `tests/pillar-home-editor.test.mjs`

## Scope

Modular personal-space editing from safe validated definitions: declarative personal-space layouts, surface prop placement with collision checks, and an undo/redo history. The pillar stays isolated from sibling pillars and from the world renderer; it owns only pure, platform-neutral logic.

## Completed Milestones

### M1 — `pillar.json` + `PROGRESS.md` + core schemas/validators

- Added `pillar.json` declarative manifest (id, version, schema module, test path, lifecycle contract, isolated state metadata, milestone statuses).
- Added `schema.js` pure, DOM-free schemas, validators, and factories:
  - Versioned home-editor policy with bounded space, placement, and history caps plus a collision-clearance setting.
  - Personal-space layouts (`space-0001` ids) with an opaque kebab-case owner id, safe world id, bounded label, space type, interior dimensions, placements, undo/redo history, and timestamp.
  - Prop placements compatible with `public/src/prop-inspector.js`: the same `shelf`/`floor`/`counter`/`wall` surfaces, kebab-case ids, bounded x/y/z positions, bounded width/height/depth, and `rotationY` in `[0, 360)`.
  - Bottom-center anchoring is the only v1 anchor: `position` is the bottom-center of the prop, the interior is centered on x/z with the floor at `y = 0`, and `getPlacementAabb` returns the axis-aligned box of the rotated footprint.
  - Collision invariants via `findPlacementCollisions`: deterministically ordered pairs, exactly touching faces allowed, optional clearance padding, and no collision between props in separate vertical bands.
  - Undo/redo history records with cursor bounds, monotonically increasing ids and timestamps, and a per-placement snapshot chain so entries replay in order on both sides of the cursor.
  - Editor state validation: bounded spaces (policy cap), unique `space-NNNN` ids, serial-vs-`nextSpaceNumber` checks, and full nested layout validation with labeled errors.
  - Factories `createDefaultHomeEditorPolicy()`, `createHomeEditorState(policy)`, `createPlacement(...)`, `createHistoryEntry(...)`, `createUndoRedoHistory(entries)`, and `createSpaceLayout(...)` return detached objects.
- Added the initial pillar test suite covering manifest/progress, prop-inspector surface/bounds compatibility, policy bounds, placement validation, bottom-center AABB math and quarter turns, interior containment at exact boundaries, collision and clearance invariants, layout validation, snapshot/history records and chains, cursor semantics, detached factories, and state referential integrity.

### M2 — Primary pure logic/state machines

- Added `engine.js` (pure, platform-neutral, no sibling-pillar imports) on top of `schema.js`:
  - **Space registry:** `createSpace` assigns sequential `space-NNNN` ids, enforces the policy space cap and the id ceiling, rejects unknown request keys, and validates the new layout before committing. `getSpace` / `listSpaces` are detached queries.
  - **Placement engine:** `placeProp`, `moveProp`, `rotateProp`, and `removeProp` enforce bottom-center anchoring, interior bounds, duplicate placement ids, collision rejection with policy clearance, and single-purpose edits (`move` changes position/surface only, `rotate` changes rotation only, neither changes bounds). Every mutation returns a new state, revalidates the resulting layout, and leaves the input untouched.
  - **Undo/redo replay:** `undo` / `redo` walk the history cursor using full placement snapshots, so `place`, `move`, `rotate`, and `remove` all replay losslessly. A fresh edit truncates the redo branch before appending. Out-of-range operations return `nothing-to-undo` / `nothing-to-redo`, and stale snapshot mismatches return `history-mismatch` without mutation.
  - **Strict time:** an explicit `now` must be a non-negative integer (`0` is valid); backwards time is rejected as `stale-now`; omitted `now` continues from the latest space timestamp. Mutations reject invalid `now` before committing.
  - **Strict ids:** query helpers (`getSpace`, `getPlacement`, `listPlacements`, `getHistory`) validate `space-NNNN` and kebab-case placement ids and return `null` / `[]` instead of guessing.
- Schema refinement in `schema.js`: history snapshots are now full placement records (placement id, prop id, label, surface, anchor, position, rotation, bounds), so undoing a `remove` restores the prop losslessly. History validation cross-checks snapshot identity against the entry placement id and keeps the per-placement `before` → `after` chain.
- Rewrote `tests/pillar-home-editor.test.mjs` as discrete `node:test` `test()` blocks covering the M1 schema regressions plus M2 registry, placement, collision, undo/redo, redo-branch truncation, strict `now`/id validation, and immutability.

### M3 — Edge cases, recovery, limits, localization hooks

- Added versioned persistence to `schema.js`:
  - `serializeHomeEditorState(state)` validates first and throws `Invalid home editor state: ...` rather than writing corrupt data.
  - `parseHomeEditorState(raw, fallbackPolicy)` returns a fresh, detached default state for non-string/empty input, malformed JSON, wrong versions, incomplete or unknown-field payloads, and PII-bearing payloads. Valid payloads come back as detached clones; a custom fallback policy is cloned, never aliased.
  - `RAW_PII_FIELD_NAMES` + `findRawPiiFields` reject raw PII/biometric field names anywhere in persisted state.
- Tightened real limits and edge cases:
  - `placeProp` now rejects with `placement-limit` once the policy placement cap is reached (exact boundary tested).
  - The history cap is enforced at the exact boundary; undo frees the redo branch so a new edit fits again; history id exhaustion returns `history-limit`.
  - `stale-now` guards existing spaces (including `0` and any backwards clock), while `now: 0` stays valid for fresh space creation and a `now` equal to the latest stamp is accepted.
  - Failed edits, undo, and redo return the unchanged input state and never mutate caller request/position objects; successful placements stay detached from request objects.
- Added `locale.js`: a pure `en`/`he` presentation adapter (`HOME_EDITOR_LOCALES`, `EDIT_ACTIONS`) with LTR/RTL direction hints and labels for space types, edit actions (`place`/`move`/`rotate`/`remove`/`undo`/`redo`), and placement surfaces. Canonical schema vocabulary is unchanged.
- Kept every test as a discrete `node:test` block, adding persistence recovery, exact caps, stale/zero time, caller-object immutability, and en/he localization coverage.

### M4 — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

- Added `index.js` (pure, DOM-free, no sibling-pillar imports):
  - Instance shape `{ id: "home-editor", version: 1, status: "ready" | "disposed", locale: "en" | "he", state }` with `HOME_EDITOR_PILLAR_ID`, `HOME_EDITOR_PILLAR_VERSION`, and `HOME_EDITOR_PILLAR_STATUSES` exports.
  - `init({ policy?, state?, locale? })` returns a detached, isolated instance (default policy/state/`en`), rejects unknown options, the ambiguous `policy + state` combination, invalid locale/policy/state, and PII-bearing state.
  - `update(pillar, event)` returns immutable `{ ok, code, error, pillar }` results with strict per-event keys and strict `now` (`0` valid, invalid explicit values rejected). Events: `create-space`, `place-prop`, `move-prop`, `rotate-prop`, `remove-prop`, `undo`, `redo`, and `set-locale`.
  - `dispose(pillar)` clears the isolated state, marks the instance disposed, is idempotent (`already-disposed`), and never mutates its input; any post-dispose update returns `pillar-disposed`.
  - `getHomeEditorPillarLocale(pillar)` exposes the presentation-only `en`/`he` adapter with LTR/RTL direction hints.
- Extended `tests/pillar-home-editor.test.mjs` with discrete blocks for manifest completeness, init defaults/isolation/rejection, all eight update events (including an undo/redo round-trip), `set-locale`, failure immutability, dispose idempotency, and post-dispose rejection.

## Pre-Merge Readiness

- All four milestones are complete on `pillar/home-editor`: schemas/validators, pure engine, recovery/limits/localization, and the isolated lifecycle adapter. The pillar is ready for pre-merge review; no further milestone is queued.
- **History-cap UX note for future live wiring:** the engine rejects at the cap (`history-limit`) instead of dropping old entries, because trimming the prefix would break the replay chain (the first remaining entry could be a move/rotate/remove with no matching before state). A live editor should surface "undo history is full" and offer an explicit "start fresh history" action (or checkpoint the current layout as a new baseline) rather than silently losing undo depth.

## Key Decisions

- **Bottom-center is the v1 anchor contract:** y is the bottom face of the prop, x/z is the footprint center, and rotation happens around that anchor. The AABB helper is the single source of truth for containment and collision.
- **Interior coordinates are local and centered:** x/z span `[-size/2, size/2]` and y spans `[0, height]`, matching a floor at y = 0.
- **Touching is not colliding:** strict overlap is required, with an optional clearance padding for respawn/aisle comfort. Vertical separation (floor prop under wall art) is naturally allowed.
- **Prop-inspector compatibility is test-enforced:** surfaces and bound limits are asserted against `public/src/prop-inspector.js` without importing it from the pillar or modifying it.
- **History is replayable, not just a list:** each entry's `before` must continue the previous `after` for the same placement id, entry ids and timestamps must not go backwards, and the cursor may sit anywhere in `[0, entries.length]` for undo/redo.
- **Snapshots are full placements:** storing the complete placement record in each history entry makes undo/redo self-describing and lets a removed prop come back with its prop id, label, and anchor intact.
- **Actions are single-purpose:** `move` may change position or surface only, `rotate` may change rotation only, and neither may change bounds. `place` starts from `null`; `remove` ends at `null`.
- **Mutations are immutable and validated:** every engine call returns a new state on success, the unchanged input on failure, and re-runs layout validation before returning.
- **Time is strict but optional:** `0` is a valid timestamp, invalid explicit values are rejected, and omitted values continue from the latest stamp so history stays monotonic.
- **Layouts are bounded and labeled:** every validator reports the full path (for example `space.placements[0].bounds.width`) so editor UI can point at the exact field.
- **Redo is a branch, not a queue:** any new edit after undo discards the redo entries and appends at the cursor.
- **Recovery is fail-closed:** `parseHomeEditorState` returns a fresh, detached default state instead of partially trusting corrupt, wrong-version, incomplete, or PII-bearing payloads; `serializeHomeEditorState` refuses to write invalid state.
- **PII is rejected by field name:** raw PII/biometric keys are refused anywhere in persisted state before recovery, matching the other pillars.
- **Caps reject instead of silently dropping history:** edits fail with `history-limit` / `placement-limit` at the boundary rather than trimming records the undo chain still depends on.
- **Localization is presentation-only:** space types, edit actions, and surfaces keep canonical schema codes; `locale.js` maps them to display labels with an RTL/LTR hint.
- **The lifecycle adapter is isolated and immutable:** `index.js` owns only in-memory pillar state, clones everything crossing its boundary, and every `update` returns a new pillar or the unchanged input on failure.
- **Disposal is explicit teardown:** `dispose` clears the editor state, keeps the instance identity for diagnostics, and is idempotent so repeated harness teardown is safe.
- **The adapter stays thin:** it validates the envelope (pillar, event keys, `now`, locale) and delegates all editing semantics to `engine.js`; it never renders or touches storage.

## Test Result

- `node --check public/src/pillars/home-editor/schema.js` — passing.
- `node --check public/src/pillars/home-editor/engine.js` — passing.
- `node --check public/src/pillars/home-editor/locale.js` — passing.
- `node --check public/src/pillars/home-editor/index.js` — passing.
- `node --check tests/pillar-home-editor.test.mjs` — passing.
- `node --test tests/pillar-home-editor.test.mjs` — passing (40/40 tests).
- `node --test tests/*.test.mjs` — passing (61/61 tests across 22 test files).
- `git diff --cached --check` — clean.

## Pillar Status

All four milestones (M1–M4) are complete on `pillar/home-editor`. The pillar is ready for pre-merge review; no further milestone is queued. No Track B files (`README.md`, `STATUS.json`, `ARCHITECTURE.md`, `AGENTS.md`, `app.js`, `QUEUE.md`) are touched from this lane.
