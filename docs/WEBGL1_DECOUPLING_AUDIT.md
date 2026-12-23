# WebGL1 Decoupling & Cleanup Audit (Report Only)

> **Policy:** This is a read-only audit / blueprint. **Zero code deleted in this task.** Any removal is a future dedicated PR after human browser verification.
> **Branch:** `audit/webgl1-cleanup-and-sync` (2026-12-23)
> **Baseline:** `4315cb0` (`fix(perf): deduplicate sidewalk textures and separate shadowMap telemetry`) + local audit edits on this branch.

---

## 1. Verification Snapshot (Read-Only)

Commands run from repo root:

- `node --test --test-timeout=15000 tests/*.test.mjs`
- `Get-ChildItem -Path tests -Filter *.test.mjs | Measure-Object` (count)
- `node tools/build-repo-map.mjs --check`
- `git grep -n "renderer=webgl1|webgl1|WebGL 1|world-renderer|createWorldRenderer" public/src`

Verified totals (this clone, `ws` package installed):

- **127 test files** (`tests/*.test.mjs`)
- **864 tests discovered / 864 passing / 0 skipped / 0 failures** (after regenerating stale `docs/REPO_MAP.md`; the pre-regen full run exposed only the stale repo-map test failure)
- `node tools/build-repo-map.mjs --check` failed before regen (`docs/REPO_MAP.md is stale`) and `docs/REPO_MAP.md` was regenerated in this task.

Notes:
- `STATUS.json` / `QUEUE.md` previously recorded `863 tests discovered (857 passing, 6 skipped because ws package is not installed, 0 failures)`. The discovered-total drift (`863 -> 864`) is fixed in this task; the skip note was also corrected for this environment because `ws` is installed here.

---

## 2. Evidence Summary (Targeted Grep)

### Direct legacy renderer import / API surface
- `public/src/app.js` imports `createWorldRenderer` from `./world-renderer.js` and instantiates it once (`renderer = createWorldRenderer(...)`).
- `public/src/world-renderer.js` is the legacy WebGL 1 renderer (creates `canvas.getContext("webgl", ...)`) and re-exports geometry/label helpers used by tests.
- `public/src/renderer/*.js` are internal modules imported only by `public/src/world-renderer.js` (no direct `app/*` or `three/*` imports found).

### `webgl1` / fallback query coupling
- `public/src/app.js`: `state.activeEngine = "webgl1"`, `state.webgl1World = null`, `state.webgl1Hidden`.
- `public/src/app/world-travel.js`: engine normalization/selection (`webgl1`/`legacy`/`classic`/`gl1`), Three->WebGL1 fallback, renderer rebuild/dispose calls, and "Switched Brooklyn to WebGL 1 renderer" UI message.
- `public/src/app/ui-panels.js`: menu description string "Switch to the classic WebGL 1 fallback renderer."
- `public/src/hub-ui/main.js`: launcher link `./index.html?renderer=webgl1` with label "Classic WebGL 1".
- `public/src/app/input-controller.js`: resize path calls `renderer.isSupported()` / `renderer.resizeCanvas()` (WebGL1 renderer API).

### Non-coupling references (comments / no runtime import)
- `public/src/expansion-meshes/space-shaders.js` and `underwater-shaders.js`: comments only ("world-renderer.js compiles these once wired").
- `public/src/night-lighting.js` and `public/src/street-backdrop.js`: comments only.
- `public/src/three/*`: no imports from `world-renderer.js` or `renderer/*` found.
- `public/src/three/brooklyn-pbr-common.js`: comment mentions "renderer's real max" (anisotropy) but no WebGL1 module import.

---

## 3. Module-by-Module Coupling Classification

Classification key:
- **(a) Safe to remove in a future dedicated PR** — legacy-only path with a clear replacement; remove only after deprecation gate + tests/browser checks pass.
- **(b) Shared helper used by Three.js (keep/move)** — shared runtime contract used by Three.js and/or common app paths; keep, or move to neutral shared location before any WebGL1 removal.
- **(c) Intentional fallback guard (keep until deprecation approved)** — explicit fallback/compatibility guard that should remain until a deliberate deprecation decision.

| Module | Current role | WebGL1 coupling evidence | Class | Notes / action |
| --- | --- | --- | --- | --- |
| `public/src/world-renderer.js` | Legacy WebGL 1 renderer facade/factory (`createWorldRenderer`) + re-exported helpers | Owns WebGL1 context (`getContext("webgl")`), builds/render/disposes legacy world; imported by `app.js`; re-exports consumed by tests (`tests/night-lighting.test.mjs`, `tests/split-renderer.test.mjs`, `tests/world-placement.test.mjs`) | **(a)** (longer-term) | Not removable until Three.js is the only supported Brooklyn path *and* tests are migrated off its exports. Treat as the legacy cluster root. |
| `public/src/renderer/gl-utils.js` | WebGL1 GL/program/matrix helpers | Imported only by `world-renderer.js` | **(a)** | Remove only with `world-renderer.js` (or after folding into a legacy-only folder). |
| `public/src/renderer/shaders.js` | WebGL1 shader source | Imported by `gl-utils.js` / legacy renderer path | **(a)** | Legacy-only. |
| `public/src/renderer/geometry-builders.js` | Legacy world geometry builders/constants | Imported only by `world-renderer.js`; constants re-exported through `world-renderer.js` for tests | **(a)** | Keep until tests stop importing legacy constants from `world-renderer.js` (or move shared constants to a neutral module with test updates). |
| `public/src/renderer/world-scene-builder.js` | Legacy scene build/dispose/rebuild | Imported only by `world-renderer.js` | **(a)** | Legacy-only. |
| `public/src/renderer/dynamic-actors.js` | Legacy per-frame actors/labels/signs rendering | Imported only by `world-renderer.js` | **(a)** | Legacy-only. |
| `public/src/renderer/lighting-pass.js` | Legacy sky/facade/material/night-light pass | Imported only by `world-renderer.js` | **(a)** | Legacy-only. |
| `public/src/renderer/interior-builder.js` | Legacy interior geometry builder | Used by legacy renderer cluster | **(a)** | Legacy-only (verify import path when removing; currently inside `renderer/`). |
| `public/src/app.js` | App orchestrator (wires Three + WebGL1 fallback) | Directly imports/creates WebGL1 renderer; stores `activeEngine="webgl1"`, `webgl1World`; renders WebGL1 frame when Three inactive | **(c)** | **Do not remove now.** This is the current fallback wiring/orchestrator. Future work: extract a renderer interface/facade so app depends on `activeRenderer` contract, not concrete WebGL1 API names. |
| `public/src/app/world-travel.js` | Engine selection + world load/switch/fallback | Contains WebGL1 normalization (`webgl1/legacy/classic/gl1`), fallback messages, `renderer.*` calls, `webgl1World` cache, and Three<->WebGL1 switching | **(c)** | Primary decoupling seam. Future refactor target: split into (1) engine preference/URL parsing, (2) Three bootstrap path, (3) legacy WebGL1 bootstrap path behind a small adapter. Keep fallback until deprecation approved. |
| `public/src/app/input-controller.js` | Input + resize handling | Calls `renderer.isSupported()` / `renderer.resizeCanvas()` on window resize | **(c)** | Small but direct API coupling. Future: route resize through a neutral renderer/controller interface (e.g. `activeRenderer.resize()` / `requestResize()`). |
| `public/src/app/ui-panels.js` | Menu copy | String mentions "classic WebGL 1 fallback renderer" | **(c)** | Intentional user-facing fallback disclosure. Update/remove only when fallback is deprecated. |
| `public/src/hub-ui/main.js` | Hub launcher links | Provides `index.html?renderer=webgl1` fallback launch link labeled "Classic WebGL 1" | **(c)** | Intentional fallback entry point for recovery/testing. Keep until deprecation approved. |
| `public/src/three/three-engine.js` | Three.js engine runtime | No WebGL1 renderer imports; has its own WebGL2/init failure handling | **(b)** | Keep. This is the primary renderer path; not a WebGL1 coupling source. |
| `public/src/three/*-scene-adapter.js` and other `public/src/three/*` modules | Three.js scene/material/asset/physics modules | No `world-renderer` / `renderer/*` imports found | **(b)** | Keep. Cleanly separated from legacy renderer implementation. |
| `public/src/expansion-meshes/space-shaders.js` | Pure shader source (expansion mesh pack) | Comment references `world-renderer.js` only | **(b)** | No runtime coupling. Comment can be clarified in a future cleanup PR if desired. |
| `public/src/expansion-meshes/underwater-shaders.js` | Pure shader source (expansion mesh pack) | Comment references `world-renderer.js` only | **(b)** | No runtime coupling. |
| `public/src/night-lighting.js` | Pure lighting helper | Comment references `world-renderer.js` only; imported by `renderer/lighting-pass.js` (legacy) | **(b)** | Shared-style pure helper currently consumed by legacy renderer; keep. If legacy renderer is removed, either keep for reuse or remove only with confirmed no consumers. |
| `public/src/street-backdrop.js` | Pure backdrop layout helper | Comment references `world-renderer.js` only; imported by `renderer/world-scene-builder.js` (legacy) | **(b)** | Same as above: pure helper, currently legacy-consumed. |
| `public/src/procedural-textures.js` | Procedural texture registry | Imported by `world-renderer.js` only | **(a)** (candidate, verify first) | Legacy-only *today*. Before removal, confirm Three path does not need it and no tests import it directly. Prefer keep/move decision over blind delete. |

### Tests / docs coupling (visibility only; no edits in this task)
- Tests importing `public/src/world-renderer.js`: `tests/night-lighting.test.mjs`, `tests/split-renderer.test.mjs`, `tests/world-placement.test.mjs`.
- `docs/REPO_MAP.md` lists `world-renderer.js` and `renderer/*` modules (regenerated in this task).

---

## 4. CLEANUP_AUDIT.md Status Check (Completed vs Still Open)

Source: `docs/CLEANUP_AUDIT.md` (read-only; not modified).

| CLEANUP_AUDIT item | Status now | Evidence |
| --- | --- | --- |
| §1 Duplicated pure-validation helpers (49-file overlap) | **Still open (deferred)** | Audit still documents the overlap; no consolidation performed. |
| §2 `PROMPTS.md` archived | **Completed** | `docs/archive/PROMPTS.md` exists. |
| §2 `OVERNIGHT_REPORT.md` archived | **Completed** | `docs/archive/OVERNIGHT_REPORT.md` exists. |
| §2 `DETOX_HANDOFF.md` archived | **Completed** | `docs/archive/DETOX_HANDOFF.md` exists. |
| §2 `AUDIT_660_669.md` archived | **Completed** | `docs/archive/AUDIT_660_669.md` exists. |
| §2 `OVERNIGHT_670_679_REPORT.md` kept at root until governance hold lifts | **Still open (intentional hold)** | File still exists at repo root. |
| §3 `public/src/pillars/events/` removed / no runtime imports | **Completed (guarded)** | Folder absent; guard tests/notes referenced by CLEANUP_AUDIT remain the intended protection. |
| §3 stale `wt-*` worktree paths removed from active docs/code/tests | **Completed** | CLEANUP_AUDIT reports zero active refs; only historical archive mention remains. |
| §4 `public/texture-preview.html` keep | **Completed / no action** | Still present and documented as kept. |
| §4 frozen physics-lab files removed (`physics-lab.html`, `tools/physics3d-viewer.html`, `bench/physics3d-bench.mjs`, etc.) | **Completed** | CLEANUP_AUDIT records removal + recovery tag `backup/pre-threejs-cleanup`. |
| §4 `tools/validate-game.mjs` keep | **Completed / no action** | Still present and active. |

No CLEANUP_AUDIT item was found to be silently regressed by this audit pass.

---

## 5. Ordered, Minimal-Risk WebGL1 Removal Sequence (Future PRs)

**Precondition (hard):** human browser verification confirms Three.js Brooklyn path is acceptable as default with no required fallback for supported users; owner explicitly approves WebGL1 deprecation.

1. **Define deprecation gate (docs/decision only).**
   - Record supported browser/GPU minimum for Three.js path and the fallback policy (keep query flag vs remove).
   - Add a rollback note (tag/commit) before any runtime removal.

2. **Introduce a neutral renderer interface in app code (no behavior change).**
   - Add a small adapter contract (`init`, `resize`, `renderFrame`, `buildWorld`, `disposeWorld`, `rebuildLabels`, `isSupported/getDiagnostics` as needed).
   - Make `app.js` / `app/world-travel.js` / `app/input-controller.js` call the interface, not concrete `webgl1World`/`renderer.createWorldPrograms` naming.

3. **Isolate WebGL1 fallback behind a lazy boundary.**
   - Move direct `createWorldRenderer` wiring behind a lazy import/factory used only when `?renderer=webgl1` (or explicit fallback) is selected.
   - Keep Three.js default path unchanged.

4. **Reduce fallback surface area (soft deprecation).**
   - Keep `?renderer=webgl1` working but mark as legacy in docs and menu copy.
   - Remove fallback link prominence in `hub-ui/main.js` only after owner approval (or keep as hidden/debug-only).

5. **Migrate tests off legacy renderer exports (before deleting renderer code).**
   - Update `tests/night-lighting.test.mjs`, `tests/split-renderer.test.mjs`, `tests/world-placement.test.mjs` to import stable shared helpers from neutral modules (or keep a tiny compatibility shim with explicit tests).
   - Regenerate `docs/REPO_MAP.md` in the same PR.

6. **Delete legacy renderer cluster in one dedicated PR.**
   - Candidate delete set (after step 5): `public/src/world-renderer.js`, `public/src/renderer/gl-utils.js`, `public/src/renderer/shaders.js`, `public/src/renderer/geometry-builders.js`, `public/src/renderer/world-scene-builder.js`, `public/src/renderer/dynamic-actors.js`, `public/src/renderer/lighting-pass.js`, `public/src/renderer/interior-builder.js`.
   - Also evaluate `public/src/procedural-textures.js` (legacy-only today) for keep/move/delete with grep/test proof.

7. **Final cleanup and guardrails.**
   - Remove `webgl1` query handling/state names, fallback copy, and dead constants.
   - Add/adjust tests that assert no runtime import of `world-renderer.js` remains and that `?renderer=webgl1` is either unsupported or explicitly redirected per deprecation decision.
   - Run full verification: `node --test --test-timeout=15000 tests/*.test.mjs`, `node tools/build-repo-map.mjs --check`, `git diff --check`.

---

## 6. Risks / Guardrails

- **Do not delete `world-renderer.js` before test migration.** It is still a test-facing API surface.
- **Do not touch frozen/forbidden areas during decoupling PRs unless separately approved.** Especially `public/src/three/brooklyn-*.js` frozen procedural fallbacks per AGENTS.md.
- **Keep GitHub Pages subpath safety.** Any fallback/debug links must remain relative.
- **Preserve DOM IDs and accessibility behavior.** Menu labels can change only with explicit UX decision.
- **No bundler/CDN introduced.** Decoupling should be file-level ES module refactors only.
- **Avoid "big bang" edits.** The highest-risk file is `public/src/app/world-travel.js` (engine selection + fallback + world lifecycle). Split it before removal.

## 7. Recommended Next Safe Task (No Deletion)

Create a tiny "renderer selection" pure helper module for parsing/normalizing `?renderer=` values (`three`, `webgl1`, legacy aliases) with unit tests, then make `world-travel.js` consume it. This reduces coupling risk and makes a future deprecation switch mechanical. (No code moved in this audit.) 
