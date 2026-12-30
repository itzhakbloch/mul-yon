# AGENTS.md — Repository Guide for AI Agents

Keep edits focused, local-only, tested, and honest. Read in this order before editing:
1. `AGENTS.md` (this file)
2. `STATUS.json` (live state, active gates, `knownIssues`, `nextTask`)
3. `QUEUE.md` (active prioritized work)
4. `docs/REPO_MAP.md` (auto-generated file list, line counts, exports, imports)

Do **not** read `docs/HISTORY.md` at session start unless investigating past decisions.

---

## 1. Do Not Touch (Hard Boundaries)

- **Owner-only docs:** Never edit `README.md`, `LICENSE`, `COMMERCIAL.md`, or `CLA.md` unless the user explicitly asks for that specific file in the current prompt.
- **CommonJS server:** `server.js` uses `require` / `module.exports`. Do **not** add `"type": "module"` to `package.json`.
- **Vendored libraries:** Do not edit `public/vendor/` internals; library upgrades must update `VERSION_META.json` and verbatim notices in `THIRD_PARTY_LICENSES.md` together.
- **Binary `.glb` assets:** Do not modify or replace `.glb` files unless explicitly requested in the prompt.
- **Frozen areas (bugfix-only):** `public/src/pillars/{education,home-editor,moderation}/`, plus the read-only WebGL 1 / procedural fallback (`public/src/world-renderer.js`, `brooklyn-actors.js`, `brooklyn-cast-looks.js`, `brooklyn-cast-props.js`, `brooklyn-cast-vignettes.js`, `brooklyn-pbr-*.js`).
- **Protected contracts:** Do not alter `public/src/prop-inspector.js` or `public/src/inspect-rotation.js` casually.
- **Secrets & clutter:** Never add API keys, `.env` files, PII, `.bak` / `_bak_*` backups, raw source downloads (`.blend`, `.fbx`, 2K maps), or scratch `.txt` notes inside the repo.
- **Test integrity:** Never weaken assertions or silently break structural contracts (rig joint counts, canonical clip lists, mobile shadow caps) unless migrating assets and tests together as an approved task.
- **Git safety:** Stage explicitly (`git add -- <files>`, never `git add -A`). Do not run `git push`, `git commit --amend`, force-push, `git gc`, or `git worktree` unless explicitly asked.

---

## 2. What Are You Building? (Routing Table)

| Task | Where It Lives | Guide | Required Checks |
| --- | --- | --- | --- |
| Standalone 2D arcade game | `public/games/<id>/` + register in `public/src/hub/games-index.js` | `docs/BUILD_A_MODULE.md`, `docs/STANDALONE_GAMES_GUIDE.md` | `validate-game.mjs`, `run-tests.mjs`, `scan-ui-strings.mjs --check`, `build-repo-map.mjs --check` |
| Standalone 3D game | `public/games/<id>/` + register in `public/src/hub/games-classic-3d-index.js` (+ route CSP in `server.js` if using local GLBs/importmap) | `docs/BUILD_A_MODULE.md` | `validate-game.mjs`, `smoke-games-classic-3d.mjs`, `run-tests.mjs`, `build-repo-map.mjs --check` |
| World package | `public/worlds/packages/<id>/` (`world.json`, `index.js`, `src/`, `assets/`, `tests/`) | `docs/WORLD_AUTHORING.md` | `sync-worlds-registry.mjs`, `validate-world.mjs --all`, `check-glb-quality.mjs`, `check-asset-budget.mjs --strict`, `run-tests.mjs` |
| In-world module | `public/src/<area>/` registered via `public/src/module-registry.js` | `docs/BUILD_A_MODULE.md` | Targeted tests, `run-tests.mjs`, `build-repo-map.mjs --check` |
| Pillar work (`pillar/<domain>` branch only) | `public/src/pillars/<domain>/` + `tests/pillar-<domain>.test.mjs` + `PROGRESS.md` | `public/src/pillars/QUEUE.md` | `run-tests.mjs`, `build-repo-map.mjs --check` (refuse to commit on `master`) |
| Core engine / Brooklyn 3D / shell / bugfix | `public/src/core/`, `public/worlds/packages/brooklyn-1984/src/`, `public/src/app.js` | `ARCHITECTURE.md` | Relevant gates from Section 6 |
| External contributor PR | Track A (independent game/world) or Track B (core PR + `CLA.md`) | `CONTRIBUTING.md` | Relevant gates from Section 6 + PR template checks |

New pillars and speculative multi-hundred-line pure schemas are **frozen** until live 3D visual milestones pass human browser verification.

---

## 3. Architecture, Security & UI Invariants

- **Pure-logic / UI separation:** Simulation, validation, routing, state machines, and schemas stay in Node-runnable ES modules with zero DOM, `window`, `document`, `localStorage`, network, or WebGL imports (e.g., `patrol.js`, `companion.js`, `companion-proposals.js`, `media-*.js`, `iris-verifier.js`, `avatar-builder.js`).
- **Deterministic simulation:** Keep world/rule steps free of `Date.now()`, `Math.random()`, variable `dt`, and renderer state (see `docs/PLATFORM_DIRECTION.md`).
- **Real server-side auth (no obscurity):** Never hide dev/admin controls behind secret URLs, obscured JSON files, or "ignore this file" rules (see `docs/PLATFORM_DIRECTION.md`).
- **Fractal world registry & relative paths:** Shard world JSONs under `public/worlds/<realmType>/...` (never at `public/worlds/` root). Use relative paths only (GitHub Pages subpath-safe); zero external URLs, CDNs, or remote fonts at runtime.
- **No unsafe/expensive web patterns:** Zero `innerHTML` (use `createElement`/`textContent`), zero `transmission > 0`, zero `backdrop-filter: blur`, zero Canvas 2D `shadowBlur`, and avoid unnecessary `will-change` on large element sets.
- **English-only repo:** UI copy, comments, code, and new docs must stay English. Exceptions: `public/src/spatial-descriptions.js`, rights-cleared localized media tracks, and `docs/HISTORY.md`.
- **Companion & media gates:** Mutating companion actions (`inventory`, `purchase`, `schedule`) must flow through `public/src/companion-proposals.js` with preview, explicit confirmation, `canonicalLedger` match, and `role: "note"` audit entry. Media adaptation defaults to deny unless rights are approved in `public/src/media-rights.js`.
- **Mobile & UI invariants:** Keep zero permanent floating HUD clutter, `#menu-panel` drawer, existing DOM IDs/ARIA attributes, `safe-area-inset-*` (`@media (pointer: coarse)` must remain effective over `@media (max-width: 620px)`), and touch controls restricted to `pointer: coarse` (hidden in `.photo-mode` alongside `#photo-mode-exit`). Use `fetchWithTimeout` (`public/src/core/fetch-with-timeout.js`) for client fetches.

---

## 4. Performance, Code Size & Resilience

- **Delete before adding:** Simplify or remove dead code first. Report `+insertions / -deletions` (`git diff --stat`) in every summary.
- **Module size:** Target **~300–600 lines**. Around ~800 lines, plan a split before adding major features; check `docs/REPO_MAP.md` for current line counts.
- **Hot-loop discipline:** No allocations, array clones/sorts, DOM queries, regex compiles, texture uploads, or `gl.getError()` / `getDiagnostics()` calls inside `requestAnimationFrame`. Dirty-check HUD/lights/uniforms; throttle periodic checks; pause 3D updates when `document.hidden` or full-cover overlays/splash showcase are active.
- **Resilience & disposal:** Keep `try/catch/finally` around `requestAnimationFrame`, `bfcache` handling (`pagehide`/`pageshow`), `webglcontextlost`/`webglcontextrestored`, `loadWorld()` generation guards, and isolated disposal so one throwing cleanup never blocks the rest. Keep `frustumCulled = true` with padded local `boundingSphere` on skinned character meshes, and preserve DPR/shadow/quality caps and `qualityAutoScaler`.
- **Streaming & GLB metadata:** Avoid unthrottled parallel `Promise.all` bursts for streaming GLBs; route through `asset-stream-scheduler.js` and rely on `gltfPromises` deduplication in `asset-loader.js`. Prefer storing anchors, sockets, rig data, and grounding metrics in GLB `extras`/`userData` rather than hardcoding in JS or running heavy CPU skinning on load.

---

## 5. Licensing & Asset Provenance

- **First-party assets:** Owned by Itzhak Bloch under `LICENSE` (`PolyForm Noncommercial License 1.0.0`; no third-party commercial use without written permission). Tag first-party/locally generated assets as `User-Owned-Original` with `"author": "Itzhak Bloch (Project Owner)"` — never `CC0-1.0`. Embedded upstream base components (e.g., MakeHuman/MPFB2, local Poly Haven inputs) retain upstream `CC0-1.0` terms.
- **Third-party code & assets:** Code must use verified permissive licenses (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `zlib`, `Unlicense`). Assets should prefer `CC0-1.0` (`CC-BY` only with full creator, source URL, license, and modification notes). No third-party `NC`, copyleft (`GPL`/`AGPL`/`LGPL`), editorial-only, or unlicensed assets. Log every third-party addition in `THIRD_PARTY_LICENSES.md` in the same commit.
- **Provenance ledgers:** Track managed assets in `public/assets/PROVENANCE.json` or `public/worlds/packages/<id>/assets/PROVENANCE.json` with lowercase `sha256`, relative `path`, `license`, `verifiedDate`, `author` (required for `User-Owned-Original` and non-CC0), and `description` (1–400 printable chars). Respect `config/asset-budget.json` / `docs/ASSET_BUDGET_AND_STREAMING.md`.

---

## 6. Execution Lanes, Verification & Closeout

- **Routing codes:** Code `1` / `continue` = main lane on `master` (internal maintainer workflows only; external contributors open Pull Requests). Code `2 [pillar]` = isolated `pillar/<domain>` branch/worktree ONLY.
- **AI tier discipline:** Full-scope/reasoning models handle multi-file refactors, 3D/rigging, shaders, security, and cross-module bugs. Fast/scoped models take single-file or narrowly bounded headless tasks (tests, JSON data, isolated CSS, doc sync — never `README.md`). Split mixed tasks into a headless pass and a browser-QA pass.
- **Optional tools:** Do not assume unlisted tools (e.g., `Playwright`, `toktx`, `@gltf-transform/cli`, `ffmpeg`) are installed; ask before installing. Put ephemeral browser QA scripts, profiles, and screenshots strictly in the OS temp directory (`%TEMP%` / `/tmp`) and delete them in `finally`.
- **Verification gates (run from repo root before commit):**
  - `node --check <modified .js/.mjs>` and JSON parse checks for modified `.json`
  - `node tools/run-tests.mjs` (unified suite across `tests/` and `public/worlds/packages/*/tests/`; never regress the baseline in `STATUS.json`)
  - `node tools/build-repo-map.mjs --check` (run without `--check` when files/exports/imports change)
  - `node tools/scan-ui-strings.mjs --check` (when UI strings change)
  - `node tools/check-glb-quality.mjs` and `node tools/check-asset-budget.mjs --strict` (when assets/budgets/loaders change)
  - `node tools/validate-world.mjs --all`, `node tools/check-world-collisions.mjs`, `node tools/sync-worlds-registry.mjs --check` (when world data/packages/placement change)
  - `git diff --check`
- **Milestone closeout:** Update `STATUS.json` (`updatedAt`, `nextTask`, `metrics`, `gates`, honest `knownIssues`) and `QUEUE.md`, and append a concise dated entry to `docs/HISTORY.md` (inspect only ~80 boundary lines — never the full file). Leave `README.md` untouched.
