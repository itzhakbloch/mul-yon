# Repository Cleanup Audit (Report Only)

> **Policy:** Audit findings and owner-approved cleanup actions. The unwired frozen physics lab (34 files) was removed on branch `chore/stage1-realism-pivot-and-credit` and remains permanently recoverable at Git tag `backup/pre-threejs-cleanup` (`85cab62`).

---

## 1. Duplicated Pure-Validation Helpers (`public/src/*.js`)

Expanding on `ARCHITECTURE.md` §7 Seam #4, a read-only scan of all top-level `public/src/*.js` modules found **49 files** defining at least one of 6 common pure guards locally:

| Helper | Files defining locally |
| --- | ---: |
| `isPlainObject` | **49** |
| `checkKeys` | **23** |
| `isBoundedText` | **18** |
| `ID_PATTERN` | **14** |
| `CONTROL_CHARS` | **17** |
| `LOCALE_PATTERN` | **4** |

### Highest-overlap files (4–5 helpers duplicated)
- **5 helpers (11 files):** `account-store.js`, `arcade-cabinets.js`, `prop-inspector.js`, `spatial-descriptions.js`, `storefront.js`, `storefront-catalog.js`, `storefront-hours.js`, `storefront-shipping.js`, `ui-menu.js`, `world-interactions.js`, `zone-rules.js`.
- **4 helpers (5 files):** `field-journal.js`, `map-provider.js`, `media-rights.js`, `media-tracks.js`, `world-registry.js`.
- **3 helpers (4 files):** `arcade-snake.js`, `companion-proposals.js`, `street-backdrop.js`, `world-validator.js`.
- **2 helpers (9 files):** `arcade-maze.js`, `avatar-builder.js`, `iris-verifier.js`, `media-adaptation-policy.js`, `media-locale.js`, `media-preferences.js`, `npc-greetings.js`, `semantic-input.js`, `zone-visuals.js`.
- **1 helper (20 files):** `alley-dressing.js`, `arcade-bastion.js`, `arcade-bastion-session.js`, `arcade-blocks.js`, `arcade-blocks-session.js`, `arcade-maze-session.js`, `arcade-rally.js`, `arcade-rally-session.js`, `arcade-session.js`, `car-controller.js`, `companion.js`, `companion-accessibility.js`, `companion-context.js`, `media-captions.js`, `media-session.js`, `media-speech.js`, `mobile-controls.js`, `module-registry.js`, `night-lighting.js`, `sparring-ring.js`.

**Recommendation (deferred to a dedicated Heavy refactor):** Keep pure modules standalone during Fast/Free runs. Optionally introduce a tiny zero-dep `public/src/core/validation-utils.js` (leaving frozen `prop-inspector.js` untouched) and migrate only the 11 five-helper modules when already editing them. Do **not** do a blanket 49-file sweep without a concrete reason.

---

## 2. Legacy / Historical Root Markdown Files

The 4 superseded root reports were archived to `docs/archive/` (preserving Git rename history). `OVERNIGHT_670_679_REPORT.md` stays at root pending the Governance hold.

| File | Bytes | Status / Active References | Recommendation |
| --- | ---: | --- | --- |
| `PROMPTS.md` | 64,608 | **Completed — MOVED to `docs/archive/PROMPTS.md`** (none in code or tests) | Archived. |
| `OVERNIGHT_REPORT.md` | 16,353 | **Completed — MOVED to `docs/archive/OVERNIGHT_REPORT.md`** (superseded by `docs/HISTORY.md`) | Archived. |
| `DETOX_HANDOFF.md` | 8,671 | **Completed — MOVED to `docs/archive/DETOX_HANDOFF.md`** (obsolete `wt-*` worktree instructions) | Archived. |
| `AUDIT_660_669.md` | 6,897 | **Completed — MOVED to `docs/archive/AUDIT_660_669.md`** (`QUEUE.md` links updated) | Archived. |
| `OVERNIGHT_670_679_REPORT.md` | 6,522 | Referenced in `QUEUE.md` (lines 26, 120) and `public/src/pillars/QUEUE.md` (line 11) | **Kept at root** until owner completes screenshot review & lifts pillar Governance hold, then archive to `docs/archive/`. |

---

## 3. Stray References: Removed `events` Pillar & Stale `wt-*` Paths

- **`public/src/pillars/events/`:** Confirmed **absent** on disk. Zero runtime imports or Hub routes exist.
  - Remaining intentional references (guard/documentation only):
    - `public/src/pillars/QUEUE.md:55` — documents status `REMOVED` (`not present on master`).
    - `tests/hub-pillars-integration.test.mjs:31` — regression assertion proving folder stays absent.
    - `tests/build-repo-map.test.mjs:97` — regression assertion proving repo map excludes it.
- **Stale `wt-*` worktree paths:** Zero references remain in code, tests, `README.md`, `ARCHITECTURE.md`, `QUEUE.md`, `AGENTS.md`, or `public/src/pillars/QUEUE.md`. Only the archived `docs/archive/DETOX_HANDOFF.md` (historical snapshot) mentions old `wt-expansions`, `wt-physics-lab`, `wt-arcade-maze`, `wt-physics`, and `wt-moderation` paths.

---

## 4. Utility / Standalone Preview & Lab Files

| File | Bytes | References | Recommendation |
| --- | ---: | --- | --- |
| `public/texture-preview.html` | 6,688 | `README.md:42` | **Keep** — useful standalone visual QA page for `public/src/procedural-textures.js` with zero runtime overhead. |
| `public/physics-lab.html` | 35,322 | Formerly Lane 2 frozen lab | **Removed** — unwired frozen physics lab removed; recoverable at tag `backup/pre-threejs-cleanup` (`85cab62`). |
| `tools/physics3d-viewer.html` | 26,628 | Formerly Lane 2 frozen lab | **Removed** — unwired frozen physics lab removed; recoverable at tag `backup/pre-threejs-cleanup` (`85cab62`). |
| `bench/physics3d-bench.mjs` | 5,006 | Formerly Lane 2 frozen lab | **Removed** — unwired frozen physics lab removed; recoverable at tag `backup/pre-threejs-cleanup` (`85cab62`). |
| `tools/validate-game.mjs` | 11,290 | `README.md`, `docs/STANDALONE_GAMES_GUIDE.md`, `tests/validate-game.test.mjs`, `tests/arcade-games-pack-hygiene.test.mjs` | **Keep** — active CI/authoring validator. |

**Bottom line:** Repository code and tests are clean, acyclic, and free of stray `events` pillar runtime code. The 4 superseded root markdown reports (`PROMPTS.md`, `OVERNIGHT_REPORT.md`, `DETOX_HANDOFF.md`, `AUDIT_660_669.md`) are archived under `docs/archive/`, and the 34-file unwired frozen physics lab (`public/src/experimental/physics/`, `public/src/core/physics-adapter.js`, `public/physics-lab.html`, `tools/physics3d-viewer.html`, `bench/physics3d-bench.mjs`, `docs/physics-lab/`, `tests/physics-*.test.mjs`) is removed with recovery tag `backup/pre-threejs-cleanup` at `85cab62`. Only §1 (deferred 49-file duplicated validation guards — NOT swept) and `OVERNIGHT_670_679_REPORT.md` / the frozen pillar hold remain open for future owner review.
