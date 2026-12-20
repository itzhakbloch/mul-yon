# Repository Cleanup Audit (Report Only)

> **Policy:** No files were deleted during this audit. All items below are factual findings and recommendations for owner decision.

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

None of these files were deleted; exact sizes and active references as of this audit:

| File | Bytes | Remaining Active References | Recommendation |
| --- | ---: | --- | --- |
| `PROMPTS.md` | 64,608 | None in code or tests (was listed in old `README.md` tree only) | **Archive or move** to `docs/archive/PROMPTS.md` (or delete if no longer needed for session prompt templates). |
| `OVERNIGHT_REPORT.md` | 16,353 | None in code, tests, or streamlined root docs | **Move** to `docs/archive/OVERNIGHT_REPORT.md` (superseded by `docs/HISTORY.md`). |
| `DETOX_HANDOFF.md` | 8,671 | None in code, tests, or streamlined root docs | **Move** to `docs/archive/DETOX_HANDOFF.md` or delete (contains obsolete `wt-*` worktree instructions). |
| `AUDIT_660_669.md` | 6,897 | Referenced only in `QUEUE.md` (lines 3, 64) for historical Phases 660–669 | **Move** to `docs/archive/AUDIT_660_669.md` and update the 2 links in `QUEUE.md` once the next queue replaces 670–679. |
| `OVERNIGHT_670_679_REPORT.md` | 6,522 | Referenced in `QUEUE.md` (lines 26, 120) and `public/src/pillars/QUEUE.md` (line 11) | **Keep at root** until owner completes screenshot review & lifts pillar Governance hold, then archive to `docs/archive/`. |

---

## 3. Stray References: Removed `events` Pillar & Stale `wt-*` Paths

- **`public/src/pillars/events/`:** Confirmed **absent** on disk. Zero runtime imports or Hub routes exist.
  - Remaining intentional references (guard/documentation only):
    - `public/src/pillars/QUEUE.md:55` — documents status `REMOVED` (`not present on master`).
    - `tests/hub-pillars-integration.test.mjs:31` — regression assertion proving folder stays absent.
    - `tests/build-repo-map.test.mjs:97` — regression assertion proving repo map excludes it.
- **Stale `wt-*` worktree paths:** Zero references remain in code, tests, `README.md`, `ARCHITECTURE.md`, `QUEUE.md`, `AGENTS.md`, or `public/src/pillars/QUEUE.md`. Only the legacy `DETOX_HANDOFF.md` (historical snapshot) mentions old `wt-expansions`, `wt-physics-lab`, `wt-arcade-maze`, `wt-physics`, and `wt-moderation` paths.

---

## 4. Utility / Standalone Preview & Lab Files

| File | Bytes | References | Recommendation |
| --- | ---: | --- | --- |
| `public/texture-preview.html` | 6,688 | `README.md:42` | **Keep** — useful standalone visual QA page for `public/src/procedural-textures.js` with zero runtime overhead. |
| `tools/physics3d-viewer.html` | 26,628 | `ARCHITECTURE.md:116`, `AGENTS.md:125` (Lane 2 frozen lab) | **Keep** — part of the frozen physics lab tooling. |
| `bench/physics3d-bench.mjs` | 5,006 | `ARCHITECTURE.md:116`, `AGENTS.md:125` (Lane 2 frozen lab) | **Keep** — benchmark companion for the frozen physics kernel. |
| `tools/validate-game.mjs` | 11,290 | `README.md`, `docs/STANDALONE_GAMES_GUIDE.md`, `tests/validate-game.test.mjs`, `tests/arcade-games-pack-hygiene.test.mjs` | **Keep** — active CI/authoring validator. |

**Bottom line:** Repository code and tests are clean, acyclic, and free of stray `events` pillar runtime code. The only actionable housekeeping awaiting owner sign-off is archiving the 4 superseded root markdown reports (`PROMPTS.md`, `OVERNIGHT_REPORT.md`, `DETOX_HANDOFF.md`, `AUDIT_660_669.md`) and deciding whether to lift the `public/src/pillars/QUEUE.md` Governance hold after reviewing screenshots.
