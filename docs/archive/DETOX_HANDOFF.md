# Mul-Yon Detox & Modular Launchpad Handoff (`2026-12-20`)

Consolidation pass on `E:\mul-yon-project\mul-yon` uniting `overnight/652-659` (`7c8d0a9`), frozen inert `experiment/physics-kernel` (`c88707a`), doc/queue hygiene, and minimal modular seams (`world-validator.js`, `module-registry.js`, camera/vehicle contracts, and parallel lane ownership rules). **Phase 670 was NOT started.**

## 1. Branch & Worktree Table (Before & After)

| Worktree / Ref | Branch | Before | After | State & Notes |
| --- | --- | --- | --- | --- |
| `E:\mul-yon-project\mul-yon` | `overnight/652-659` → `master` | `7c8d0a9` (`overnight/652-659`); `master` at `44c2f98` | `master` at `2f159af` (+ this doc commit) | Clean, ahead of `origin/master`; **not pushed**. |
| `E:\mul-yon-project\wt-expansions` | `feat/expansions-cam-sub-space` | `7c8d0a9` | Active Agent A lane (untouched) | **NEVER touched** during this pass (observed new commit in `git worktree list` only). |
| `E:\mul-yon-project\wt-physics-lab` | `experiment/physics-kernel` | `c88707a` | `c88707a` (untouched backup) | Clean, frozen backup. Isolated inert paths imported into `master` at `52d0357`. |
| `E:\mul-yon-project\wt-arcade-maze` | `feat/arcade-maze` | `8ec4047` | `8ec4047` (untouched) | Clean, `1` behind / `1` ahead of old `master`; 2 isolated files (`arcade-maze.js` + test), 1/1 passing. Not merged tonight. |
| `wt-physics` | — | Absent | Absent | Already removed by user; **zero** stale worktree metadata found. |
| `wt-moderation` / `pillar/moderation` | — | Absent | Absent | Already merged to `master` at `48717a5` (tag `v0.3-moderation-merged`). |
| `fix/issue-5` | — | Absent | Absent | Helpers already ported to `master` at `50fcdf7`. |

> **Malformed `git worktree list` paths (report only — NOT pruned):**
> `git worktree list` shows 3 `prunable` entries missing a slash after `..`:
> - `E:/mul-yon-project/mul-yon/..wt-arcade-maze`
> - `E:/mul-yon-project/mul-yon/..wt-expansions`
> - `E:/mul-yon-project/mul-yon/..wt-physics-lab`
>
> Per safety rules, **no `git worktree prune` or `git gc` was executed** while Agent A is active.

## 2. File Sizes, Hygiene & Deferred Items

- **Line counts:**
  - `public/src/world-renderer.js`: **`2932`** lines (untouched in this pass — avoids conflicts with `feat/expansions-cam-sub-space`).
  - `public/src/app.js`: **`2026`** lines before Step 5 → **`2064`** lines after Step 5 (`+38` additive pass-through lines).
- **Static hygiene scan (`public/` + `STATUS.json`):**
  - 16 JSON files parsed cleanly, **0 duplicate IDs**, **0 external HTTP URLs** (SVG XML namespace only), **0 root-absolute `/` asset paths**, **0 stray temp files**.
- **Doc/queue drift cleaned (`3a52dea`):**
  - Root `QUEUE.md` = main-app sequential phases (`660–669` merged; `670–679` NOT started).
  - `public/src/pillars/QUEUE.md` = isolated pillars only (`moderation`, `education`, and now accurately `home-editor` marked `MERGED` at `3164eda`, stale `wt-home-editor` path removed).
  - Synced `ARCHITECTURE.md` §4, `README.md` § `Immediate next task`, and `STATUS.json` (`updatedAt: "2026-12-20"`).
- **Protected contracts preserved:** `public/src/prop-inspector.js` and `public/src/inspect-rotation.js` (`clampInspectRotation`) untouched.
- **Deferred items:**
  - Car cockpit / steering-wheel rework (explicitly deferred).
  - Physics active-chaos pooling (`f005069`, noisy env; kept because safe, vs `564dd83` ~51% sleeping-island speedup `1.118ms -> 0.542ms` for 150 sleeping bodies).
  - Physics sphere-only CCD (max 3 sweeps) and unresolved 5-box tall-stack full sleep (box-box ref-face/feature churn).
  - Phase 649 (`public/src/local-vault.js`) and Phase `670` (not started).

## 3. Commits Consolidated & Added

### New `master` commits (this pass)
- `dfe3d96` `merge(overnight): consolidate phases 652-669 and visual fixes into master`
- `3a52dea` `chore(hygiene): sync docs and queue boundaries after merge`
- `52d0357` `chore(physics): import frozen inert physics-lab kernel for future bridge` (31 isolated files + 4 docs in `docs/physics-lab/`; 1 trailing space trimmed in `narrowphase.js:133`)
- `2f159af` `feat(arch): add world-validator, module-registry seam, camera/vehicle contracts, and lane rules`
- Plus this commit: `docs(detox): add consolidation handoff and parallel integration plan`

### Consolidated `overnight/652-659` commits (35 total, `44c2f98..7c8d0a9`)
`7c8d0a9`, `c5c09d9`, `0fd0eb0`, `392c8d9`, `aae8854`, `f18820b`, `0c80753`, `60dabcc`, `6e49031`, `4187847`, `07291be`, `a97330f`, `5774ae8`, `59b28fc`, `26234df`, `a5bb152`, `9fbbaac`, `2349bd7`, `734fff1`, `58e2569`, `7923171`, `de04841`, `a4b3b87`, `35f83fd`, `9a4e5a3`, `efced40`, `0c53df6`, `2aac3df`, `2c2e311`, `bc543ad`, `b8b13e7`, `a57d375`, `fb9f39e`, `1d97d68`, `32c0809`.

## 4. Verification Summary

- **Step 1 Baseline (`overnight/652-659`):** `node --test tests/*.test.mjs` → **218 pass, 0 fail**; `wt-physics-lab` `tests/physics-lab*.test.mjs` → **79 pass, 0 fail**; `wt-arcade-maze` `tests/arcade-maze.test.mjs` → **1 pass, 0 fail**.
- **Step 2 Headless Chrome CDP (`7c8d0a9`, `1280×720`, port `0`):**
  - Atlantic Ave & Greenpoint both reached `WORLD ONLINE`, `glError: 0`, `ERRORS: 0`.
  - Walk mode with HUD hidden: `crosshairOpacity === "0"`.
  - Screenshots saved outside repo at `%TEMP%\mulyon-detox-shots\` (`01-atlantic-night-car-lamp.png`, `02-greenpoint-night-pier.png`, `03-walk-mode-crosshair-off.png`).
  - Only warning: expected headless pointer-lock `NotAllowedError`.
- **Step 3 Post-Merge:** `218 pass, 0 fail`; 16/16 JSON files valid; `git diff --check` clean.
- **Step 4 Inert Physics Import:** `node --check` OK on all 13 physics modules + bench; `tests/physics-lab*.test.mjs` → **79 pass, 0 fail**; full suite → **297 pass, 0 fail**; `git diff --cached --check` clean.
- **Step 5 Modular Seams & Smoke Check:**
  - `node --check` OK on `world-validator.js`, `module-registry.js`, `app.js`.
  - New tests (`module-registry.test.mjs` + `world-validator.test.mjs`) → **18 pass, 0 fail**.
  - Full suite `node --test tests/*.test.mjs` → **315 pass, 0 fail**.
  - `git diff --check` clean.
  - Headless Chrome CDP `--smoke`: both Brooklyn worlds reached `WORLD ONLINE`, `glError: 0`, `ERRORS: 0`.

## 5. Recommended Manual Cleanup (None Deleted Tonight)

No branches, worktrees, or remote refs were deleted or pushed. After Agent A finishes and you approve:
1. Delete merged branch `overnight/652-659` (`git branch -d overnight/652-659`) once pushed or no longer needed.
2. Repair/re-attach or recreate the 3 malformed `..wt-*` worktree metadata entries (`git worktree repair ../wt-arcade-maze ../wt-expansions ../wt-physics-lab` or prune after verifying Agent A is idle).
3. Decide whether to archive `..\wt-physics-lab` once `52d0357` is pushed to `origin/master`.
4. Note `fix/issue-5` and `wt-moderation` are already gone (ported/merged).

## 6. Locked 4-Lane Parallel Launch Matrix (Zero File Overlap)

Only the **Integration Lead on `master`** modifies `public/src/app.js`, `public/src/world-renderer.js`, `public/index.html`, `public/styles.css`, `QUEUE.md`, `STATUS.json`, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, or `public/src/pillars/QUEUE.md`.

| Lane | Branch / Worktree | Owned Files (Allowed) | Integration Seam |
| --- | --- | --- | --- |
| **Lane 1 — Expansions (Agent A, running)** | `feat/expansions-cam-sub-space` (`..\wt-expansions`) | Expansion camera/vehicle/ocean/space modules, `public/worlds/fiction/**`, expansion tests | Wire via `module-registry.js` (`registerCameraRig` / `registerVehicleController`) & validate worlds with `world-validator.js` after Agent A finishes. |
| **Lane 2 — Physics Bridge** | `feat/physics-bridge` (new worktree from `master`) | `public/src/experimental/physics/**`, `public/src/core/physics-adapter.js` (or `public/src/physics-bridge.js`), `tests/physics-*.test.mjs`, `bench/**`, `tools/physics3d-viewer.html`, `docs/physics-lab/**` | Export pure opt-in adapter behind a feature flag in `module-registry.js`; zero edits to `app.js`/`world-renderer.js`. |
| **Lane 3 — Pillar Modules** | `pillar/<domain>` (e.g., `events`, `spatial-audio`, or pure adapters for `home-editor`/`education`/`moderation`) | `public/src/pillars/<domain>/**`, `tests/pillar-<domain>.test.mjs` | Self-contained `init`/`update`/`dispose` lifecycle adapter; mount later via `module-registry.js`. |
| **Lane 4 — Arcade Maze** | `feat/arcade-maze` (`..\wt-arcade-maze`) | `public/src/arcade-maze.js` (plus new pure arcade modules), `tests/arcade-*.test.mjs` | Rebase onto `master`, add session bridge mirroring `arcade-session.js`, hand off to Integration Lead for cabinet wiring. |
