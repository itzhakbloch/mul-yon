# Home Editor Pillar Progress

Pillar: `home-editor` — Personal Spaces, Placement Collision & Undo/Redo Engine
Branch: `pillar/home-editor`
Folder: `public/src/pillars/home-editor/`
Tests: `tests/pillar-home-editor.test.mjs`

## Scope

Modular personal-space editing from safe validated definitions: declarative personal-space layouts, surface prop placement with collision checks, and an undo/redo history. The pillar stays isolated from sibling pillars and from the world renderer; it owns only pure, platform-neutral logic.

## Completed Milestones

### M1 — `pillar.json` + `PROGRESS.md` + core schemas/validators

- Added `pillar.json` declarative manifest (id, version, schema module, test path, lifecycle contract, isolated state metadata, milestone statuses M1 completed and M2–M4 pending).
- Added `schema.js` pure, DOM-free schemas, validators, and factories:
  - Versioned home-editor policy with bounded space, placement, and history caps plus a collision-clearance setting.
  - Personal-space layouts (`space-0001` ids) with an opaque kebab-case owner id, safe world id, bounded label, space type, interior dimensions, placements, undo/redo history, and timestamp.
  - Prop placements compatible with `public/src/prop-inspector.js`: the same `shelf`/`floor`/`counter`/`wall` surfaces, kebab-case ids, bounded x/y/z positions, bounded width/height/depth, and `rotationY` in `[0, 360)`.
  - Bottom-center anchoring is the only v1 anchor: `position` is the bottom-center of the prop, the interior is centered on x/z with the floor at `y = 0`, and `getPlacementAabb` returns the axis-aligned box of the rotated footprint.
  - Collision invariants via `findPlacementCollisions`: deterministically ordered pairs, exactly touching faces allowed, optional clearance padding, and no collision between props in separate vertical bands.
  - Undo/redo history records: `place`/`move`/`rotate`/`remove` entries with `before`/`after` snapshots, cursor bounds, monotonically increasing ids and timestamps, and a per-placement snapshot chain so entries replay in order on both sides of the cursor.
  - Editor state validation: bounded spaces (policy cap), unique `space-NNNN` ids, serial-vs-`nextSpaceNumber` checks, and full nested layout validation with labeled errors.
  - Factories `createDefaultHomeEditorPolicy()`, `createHomeEditorState(policy)`, `createPlacement(...)`, `createHistoryEntry(...)`, `createUndoRedoHistory(entries)`, and `createSpaceLayout(...)` return detached objects.
- Added `tests/pillar-home-editor.test.mjs` covering manifest/progress, prop-inspector surface/bounds compatibility, policy bounds, placement validation, bottom-center AABB math and quarter turns, interior containment at exact boundaries, collision and clearance invariants, layout validation, snapshot/history records and chains, cursor semantics, detached factories, and state referential integrity.

## Next Milestone

**M2** — Primary pure logic/state machines: the placement engine (place/move/rotate/remove with collision and interior checks), undo/redo replay against the history cursor, and space registry operations over the isolated state.

## Key Decisions

- **Bottom-center is the v1 anchor contract:** y is the bottom face of the prop, x/z is the footprint center, and rotation happens around that anchor. The AABB helper is the single source of truth for containment and collision.
- **Interior coordinates are local and centered:** x/z span `[-size/2, size/2]` and y spans `[0, height]`, matching a floor at y = 0.
- **Touching is not colliding:** strict overlap is required, with an optional clearance padding for respawn/aisle comfort. Vertical separation (floor prop under wall art) is naturally allowed.
- **Prop-inspector compatibility is test-enforced:** surfaces and bound limits are asserted against `public/src/prop-inspector.js` without importing it from the pillar or modifying it.
- **History is replayable, not just a list:** each entry's `before` must continue the previous `after` for the same placement id, entry ids and timestamps must not go backwards, and the cursor may sit anywhere in `[0, entries.length]` for undo/redo.
- **Actions are single-purpose:** `move` may change position or surface only, `rotate` may change rotation only, and neither may change bounds. `place` starts from `null`; `remove` ends at `null`.
- **Layouts are bounded and labeled:** every validator reports the full path (for example `space.placements[0].bounds.width`) so editor UI can point at the exact field.

## Test Result

- `node --check public/src/pillars/home-editor/schema.js` — passing.
- `node --check tests/pillar-home-editor.test.mjs` — passing.
- `node --test tests/pillar-home-editor.test.mjs` — passing (1/1 assertion suite).
- `node --test tests/*.test.mjs` — passing (22/22 test files).
- `git diff --cached --check` — clean.

## Pillar Status

M1 is complete on `pillar/home-editor`; M2–M4 remain. No Track B files (`README.md`, `STATUS.json`, `ARCHITECTURE.md`, `AGENTS.md`, `app.js`, `QUEUE.md`) are touched from this lane.
