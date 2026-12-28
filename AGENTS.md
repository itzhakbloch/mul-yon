# AGENTS.md — Persistent Repository Instructions

This file defines mandatory engineering rules for every AI agent and contributor working in `Mul-Yon` (Multi-Universe).

## 1. Architecture Principles
- **Strict Pure-Logic / UI Separation:** Keep simulation, validation, state machines, and schema logic in pure, platform-neutral ES modules with **zero** DOM, `window`, `document`, `localStorage`, network, or WebGL dependencies:
  - `public/src/patrol.js` (patrol routing, 2D doorway/prop avoidance, bench resting, schedule windows, `clockHourFromPhase`)
  - `public/src/companion.js` (persona validation, offline adapter, versioned memory store, export/import, transcript windowing)
  - `public/src/companion-context.js` (plain world/clock snapshot → nearby/landmark/gateway context)
  - `public/src/companion-accessibility.js` (accessibility prefs normalization and progressive caption-reveal timing)
  - `public/src/companion-proposals.js` (permissioned proposal contracts, preview builder, `canonicalLedger` validation, audit helpers)
  - `public/src/media-rights.js`, `public/src/media-tracks.js`, `public/src/media-adaptation-policy.js`, `public/src/media-locale.js`, `public/src/media-timeline.js` (declarative media rights, cue-point tracks, per-cue adaptation policies, rights-gated locale resolution, deterministic cue-timeline player)
  - `public/src/media-captions.js`, `public/src/media-speech.js`, `public/src/media-session.js` (RTL/BiDi caption adapter, opt-in speech preview, playback/caption/speech session orchestrator)
  - `public/src/iris-verifier.js`, `public/src/avatar-builder.js` (mock one-human-one-account IrisHash registry, unrestricted expressive avatar schema)
- **Fractal World Registry:** World data is sharded by realm under `public/worlds/<realmType>/...` (for example `public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json`). `public/worlds/registry.json` is a lightweight root index of realm manifests plus backward-compatible aliases; realm manifests register world ids, relative paths, `realmType`, `parentId`, and venue slots. Never dump a new world JSON at the `public/worlds/` root. Real-world geography lives only under `real-world/<country>/<city>/<district>/<street>.json`; imagined places live under `fiction/<universe>/<region>/<zone>/<area>.json` or a typed `era` realm. Portal targets stay inside the worlds tree and must work under GitHub Pages subpaths.
- **Self-Contained Pillars Contract:** Every new functional pillar or future product vision (for example `pillars/arcade/`, `pillars/education/`, `pillars/multiplayer/`, `pillars/home-editor/`, `pillars/spatial-audio/`) MUST be built as a self-contained plugin folder under `public/src/pillars/<domain>/` with its own declarative `pillar.json` manifest, isolated state, unit tests, and a uniform lifecycle adapter (`init`, `update`, `dispose`). Never bloat `app.js` with pillar internals and never couple a pillar directly to a sibling pillar; `app.js` only mounts, updates, and disposes pillars through the lifecycle contract, and shared primitives belong in `public/src/core/`.
- **Rendering & Browser Shell Layer:** Browser rendering, DOM wiring, `localStorage` persistence, and `StorageEvent` sync are separated cleanly across `public/src/world-renderer.js` (WebGL 1 shaders, textures, geometry builders, lighting, labels), `public/worlds/packages/brooklyn-1984/src/scene/` and `public/src/core/engine/` (side-by-side Three.js scene adapters, `cannon-es` physics wrapper, asset loader, disposal registry), `public/src/companion-ui.js` (companion DOM, chat, memory, accessibility, proposals UI), `public/src/app.js` plus `public/src/app/*` controllers (lean orchestrator for startup, input/movement, portals/interiors, panels, and `requestAnimationFrame` wiring), `public/index.html`, and `public/styles.css`. Keep this DAG acyclic (`world-renderer.js` → `patrol.js`; `companion-ui.js` → pure companion modules; `app.js` wires both).
- **Static Hosting Boundary:** Zero external URLs, CDNs, remote fonts, or external runtime dependencies at runtime remains mandatory. This does not prohibit local static files or dev-only tools.
- **Local Asset Pipeline:** Keep raw/source downloads and working files (including 2K PBR maps, raw `.hdr`, and `.blend` files) outside Git in a local external asset-sources directory (never inside the repository). Optimized runtime assets belong under `public/assets/{textures,hdri,models}/<module>/` (for example, Brooklyn maps in `public/assets/textures/brooklyn/` and environments in `public/assets/hdri/brooklyn/`); local `.woff2` fonts belong in `public/assets/fonts/`. Brooklyn PBR textures are locked to a 512px mobile/web budget by default; optional higher tiers (for example 1K/2K desktop or PCVR) may be added later only with matching budget/ledger updates. Prefer `CC0`; `CC-BY` is permitted only when the creator (not a sponsor or donor), source URL, license name/version, and modification note are recorded in `THIRD_PARTY_LICENSES.md`. Non-commercial (`NC`) assets are prohibited.
- **Permissive Local-Vendoring Policy:** Commercial-safe, permissive open-source libraries (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`; plus `zlib`/`Unlicense` where applicable) may be vendored locally under `public/vendor/` (e.g., `Three.js`, `cannon-es`). Official matching-version Three.js addons (`GLTFLoader`, `DRACOLoader`/`MeshoptDecoder`, `RGBELoader`/`HDRLoader`, `SkeletonUtils`, `BufferGeometryUtils`) may also be copied there. Keep all runtime files local, use subpath-safe relative paths, and log each bundled third-party library in `THIRD_PARTY_LICENSES.md` with its real license notice. Three.js `0.187.0` and cannon-es `0.20.0` are vendored under `public/vendor/` (`MIT`, Stage 2A). No bundler is required. Pure simulation modules stay Node-runnable (`node --test`).
- **Dev-Only Asset Tools:** Use Playwright instead of ad-hoc raw CDP scripts for browser checks. Blender, Blockbench, `@gltf-transform/cli`, and optional Vite/esbuild tooling are also allowed only for development and must never become runtime dependencies or shipped tools.
- **Frozen Brooklyn Procedural Fallback:** The WebGL 1 renderer is a read-only legacy fallback. Treat `public/src/three/brooklyn-actors.js`, `brooklyn-cast-looks.js`, `brooklyn-cast-props.js`, `brooklyn-cast-vignettes.js`, and `brooklyn-pbr-*.js` as frozen, read-only procedural fallbacks; if retained, preserve them behind a procedural renderer option such as a future `?renderer=procedural` toggle. Do not spend further work hand-sculpting human anatomy, hair, clothing, or shoes from procedural JavaScript primitives.
- **Visual Direction:** Brooklyn targets a warm, realistic, cinematic 1980s atmosphere using local PBR textures, HDRI lighting, and `.glb` models. Other/cartoon modules may use cute, stylized low-poly assets; do not mix conflicting styles in one world.
- **Secrets Boundary:** Future private/proprietary server algorithms belong in a separate local `secrets` repository, never this public repository. Never commit API keys, tokens, or `.env` files.
- **Hard Freeze on Speculative Schemas & Pillars:** Do **not** add new multi-hundred-line pure schemas, new pillars, or overnight pure-logic sprints until live 3D visual experiences ship and pass human browser verification. The `education`, `home-editor`, and `moderation` pillars are **FROZEN (bugfix-only)**.
- **Contributor Attribution Rule:** Every accepted external world JSON, standalone game, original/`CC0` asset, and code PR receives visible public credit in `CONTRIBUTORS.md` (and optional `author`/`credits` metadata) using the contributor's chosen public name or GitHub handle.

## 2. Companion & Economy Safety Rules
- **Proposals Pipeline Required:** Any state-mutating companion action (`inventory`, `purchase`, `schedule` via `proposal:inventory`, `proposal:purchase`, `proposal:schedule`) MUST flow through `public/src/companion-proposals.js`:
  1. Build a `pending` proposal via `createCompanionProposalForPersona` (confirmation-required tools cannot be in `defaultTools`).
  2. Render an inert preview (`getCompanionProposalPreview`) showing exact token, inventory, or schedule consequences without mutating the ledger.
  3. Require explicit player confirmation (`{ confirmed: true, proposalId, kind }`) via `confirmCompanionProposal` and pass an independent validator whose returned ledger must match `canonicalLedger(nextLedger) === canonicalLedger(expected.nextLedger)`.
  4. Reject expired, cancelled, already-resolved (replay), malformed, unaffordable, or conflicting proposals with zero state mutation.
  5. Record confirmations, cancellations, rejections, and expirations as `role: "note"` audit entries in companion memory (no secrets or credentials).
- **Direct State Mutations Forbidden:** Never mutate `companionLedger`, tokens, inventory, or schedule slots outside `confirmCompanionProposal`. `mulyon.companion.ledger.v1` is explicitly a local practice ledger, separate from shared-world economy state.
- **Media Rights-First Default:** Media adaptation and playback default to deny (`evaluateMediaRights`, `evaluateMediaReferenceAdaptation`) unless a valid `approved` rights manifest with `optIn.enabled === true`, non-revoked status, matching locale/adaptation kind, and explicit `adaptationPolicy` rationale is present.

## 3. Workflow, Accessibility & Git Rules
- **Keep Changes Focused & Modular:** Implement one small, backward-compatible increment per commit. Preserve schema compatibility with explicit defaults for optional JSON fields.
- **Preserve DOM IDs & Accessibility:** Never break existing DOM IDs (`#world`, `#companion-panel`, `#companion-announcer`, `#newspaper-panel`, etc.) or ARIA attributes (`role`, `aria-live`, `aria-expanded`, `aria-controls`, `hidden`, roving `tabindex`, focus-return behavior).
- **Test After Every Significant Change (from repo root):**
  - `node --test tests/companion.test.mjs`
  - `node --test tests/media-localization.test.mjs`
  - `node --check <modified .js files>` and JSON parse checks for modified `.json` files
  - `git diff --check`
- **Temporary Artifacts & Test Cleanup:**
  - Keep all ephemeral QA/CDP scripts, Chrome profiles, and screenshots strictly in `%TEMP%` (never inside the repository, no `.local-qa/`). Always delete them in `finally` blocks when done.
  - Any unit test creating temporary directories (`fs.mkdtempSync` / `os.tmpdir()`) MUST remove them in `t.after(...)` or `try { ... } finally { fs.rmSync(dir, { recursive: true, force: true }); }`.
- **Documentation Sync:**
  - Regenerate the repo map whenever files or exports change: `node tools/build-repo-map.mjs` and verify `node tools/build-repo-map.mjs --check`.
  - Append completed phases/milestones and resolved historical issues to `docs/HISTORY.md` instead of bloating `README.md`, `ARCHITECTURE.md`, or `STATUS.json`.
  - Keep `STATUS.json` (`nextTask`, `metrics`), `README.md` (`## Immediate next task`), and `ARCHITECTURE.md` (contracts/seams only) concise and strictly forward-looking.
- **Atomic Git Commits:** Commit only the files belonging to the completed task; do not bundle unrelated untracked drafts into commits. Never commit secrets or credentials.

## 4. Task Continuity
At the start of every session, read in order before making edits:
1. `AGENTS.md` (this file)
2. `STATUS.json` (lean live state, `metrics`, active `decisions`, `nextTask`)
3. `docs/REPO_MAP.md` (auto-generated file, line-count, export, and import index)
4. `QUEUE.md` (active main-lane queue) and `README.md` (`## Immediate next task`)

**Do NOT read `docs/HISTORY.md` at session start** unless specifically investigating past phases or historical decisions.

## 5. Model-Tier Task Routing & Token-Efficiency Protocol

### Model-Tier Task Routing (Self-Selection)
| Model Tier | Scope & Responsibilities |
| --- | --- |
| **Heavy / Reasoning / Paid** (e.g., Gemini Pro/Ultra/Hydrogen, Claude Opus/Sonnet, DeepSeek R1/V3+) | Multi-file refactors, WebGL shaders & 3D geometry/matrices (`public/src/world-renderer.js`), complex state machines & security-critical logic (`public/src/companion-proposals.js`, `public/src/patrol.js`, `public/src/media-rights.js`), and cross-module debugging. |
| **Fast / Free / Lightweight** (e.g., Flash, Lite, Mini, or rate-limited free sessions) | **Single-file, well-scoped tasks ONLY:** focused unit tests (`tests/*.test.mjs`), world/neighborhood JSON data (`public/worlds/**/*.json`), isolated DOM/CSS tweaks (`public/src/companion-ui.js`, `public/styles.css`), localization strings/tracks (`public/src/media-locale.js`, `public/media/**`), and doc updates (`README.md`, `STATUS.json`, `ARCHITECTURE.md`). **Do NOT** attempt large multi-file architectural rewrites or complex WebGL shader math; finish one small task, test, and commit before context fills up. |

### Two-Track Backlog & Rolling Queue Rule
Work is split into two tracks. The tracks may overlap, but only Heavy/Architect tier models may execute Track B directly.

#### Track A — Pure-Logic Queue (`README.md` → `## Immediate next task`)
Reserved for **Fast / Free Tier** models (and open to Heavy models when Track B is clear). Execute strictly **one phase at a time in numeric order**:

- Write zero-DOM/zero-WebGL pure modules plus `node --test` unit tests.
- Never invent new phases; execute only phases already queued in `README.md`.
- Never edit `public/src/world-renderer.js` WebGL shaders or attempt Track B items directly.
- On completion, run the phase tests, commit, and advance `STATUS.json` (`nextTask`) and `README.md` (`## Immediate next task`) to the next queued phase.
- **Heavy / Architect Tier** (e.g., daily Antigravity runs) replenishes Track A back to **10 sequential, scoped phases** whenever fewer than 5 remain, aligned with the vision in `README.md` and `ARCHITECTURE.md`.

#### Track B — Heavy / Architect Special Tasks (`README.md` → `## Heavy / Architect Special Tasks`, Wave 1 & Wave 2)
Reserved **exclusively** for **Heavy / Architect Tier** models (such as evening Antigravity runs). When a Heavy model starts a session it must:

1. Audit recent Fast-tier commits for regressions, duplicate helpers, or drift (`node --test tests/*.test.mjs` and `git diff --check`), fixing any issues in an atomic commit.
2. Execute as many **Wave 1** tasks as context budget allows, verifying syntax and tests.
3. Mark finished Wave 1 tasks completed, promote top **Wave 2** items into Wave 1 so Wave 1 stays stocked up to 7 active tasks, and replenish Track A back to 10 phases whenever fewer than 5 remain.

#### Cross-Track Overlap Sync (Mandatory for all tiers)
Whenever completing a Track A pure-logic phase builds the underlying data/logic foundation for — or completely satisfies — an item listed in `Heavy / Architect Special Tasks` in `README.md` (for example `avatar-builder.js` feeding 3D Facial Mesh, `storefront.js` feeding Phygital Checkout, or `iris-verifier.js` feeding the ZK Iris Pipeline), the agent **must** update that Track B item's status tag in `README.md` in the same commit:

- Append `[Logic ready — 3D/shell wiring remaining (Phase XXX)]` if only WebGL/UI integration remains.
- Append `[Completed via Phase XXX]` if the pure-logic module fully satisfies the item.

#### Scope discipline
Every queued phase stays small, independently verifiable, and backward-compatible. If a phase proves too large, split it into sub-phases inside the queue rather than expanding it silently.

### Token & Context Efficiency Rules
- **Targeted Reads Only:** Never scan the whole repository blindly. Read `AGENTS.md`, `STATUS.json`, `docs/REPO_MAP.md`, and `QUEUE.md` (plus `README.md` `"Immediate next task"`) first, then open **only** the files needed for the active task. Do NOT load `docs/HISTORY.md` unless researching history.
- **Fast Iteration, Full Gate:** Run targeted test files (`node --test tests/<file>.test.mjs` or `node --check <file>`) during iteration, and always run `node --test tests/*.test.mjs` and `node tools/build-repo-map.mjs --check` before committing.
- **Surgical Edits & Atomic Handoffs:** Make minimal, surgical edits, append completed milestone summaries to `docs/HISTORY.md`, commit after every completed sub-task, and keep `STATUS.json` (`nextTask`) and `README.md` (`## Immediate next task`) crisp so the next session picks up seamlessly.

## 6. Routing Codes (`1` vs `2`)

Each session starts by choosing exactly one lane from the user's routing code. Never mix lanes in one session.

- **Code `1` (or `continue`) — Main Lane on `master`.** Execute the next queued phase from `STATUS.json` / `README.md` (`## Immediate next task`) under the normal Rolling Backlog rules in Section 5.
- **Code `2` (or `2 <pillar-name>`) — Pillar Lane in an isolated `git worktree` / branch named `pillar/<domain>`.**
  - Refuse to commit directly on `master`: a Code `2` session must work on a `pillar/<domain>` branch.
  - Determine the target pillar:
    1. If the current branch is already `pillar/<domain>`, work on `<domain>` and read `public/src/pillars/<domain>/PROGRESS.md` when it exists so any swapped model or agent resumes seamlessly. If `<pillar-name>` was also passed and conflicts with the branch name, stop and report the mismatch.
    2. Otherwise, if `<pillar-name>` was passed (for example `2 moderation`), stop and instruct the user to switch to a `pillar/<pillar-name>` worktree branch.
    3. Only if not yet on a pillar branch and no pillar name was passed, inspect `public/src/pillars/QUEUE.md`, `git branch -a`, and `git worktree list` to report the first `OPEN` pillar without an existing branch/worktree.
  - Work ONLY inside `public/src/pillars/<domain>/` and `tests/pillar-<domain>.test.mjs`. Do NOT modify `STATUS.json`, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, `public/src/pillars/QUEUE.md`, `public/src/app.js`, or any sibling pillar.
  - Maintain `public/src/pillars/<domain>/PROGRESS.md` after every milestone (completed milestones, exact next step, key decisions, test result) so any future agent swapped in can resume immediately.
  - Execute one clean milestone per turn, verify with `node --check` on modified JS files, `node --test tests/*.test.mjs`, and `git diff --check`, commit cleanly on the pillar branch (do NOT push or merge to `master`), and report the commit hash + next remaining milestone.

## 7. Backlog, Pillar, License & Mobile/UI Governance

- **Browser-visible backlog rule:** Every Rolling 10-Phase Backlog MUST include at least **2** prominent visual/playable upgrades AND MUST wire existing pure modules into the live browser app (`public/src/app.js`, `public/src/world-renderer.js`, `public/src/companion-ui.js`, `public/src/ui-menu.js`) rather than stacking disconnected pure contracts indefinitely.
- **Right-sized pillar rule:** Keep pillar schemas lean and runtime-driven (do not write multi-thousand-line speculative contracts ahead of live UI integration); write pillar tests as discrete `node:test` `test()` blocks rather than one monolithic assertion script.
- **Dependency & license gate:**
  - **License gate:** Third-party code must carry an explicitly verified permissive license (`MIT`, `Apache-2.0`, `zlib`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, or `Unlicense`). Prefer `CC0` for visual/audio/font assets; `CC-BY` is allowed only with creator (not sponsor/donor), source URL, license name/version, and modification note recorded in `THIRD_PARTY_LICENSES.md`. Prohibit all `NC` assets, unlicensed/"anonymous" work, `GPL`/`AGPL`/`LGPL`, editorial-only assets, and royalty or revenue-sharing engines without explicit owner approval.
  - **Mandatory `THIRD_PARTY_LICENSES.md` update:** Any agent that adds, updates, or copies ANY third-party library, engine, font, texture, model, audio, or snippet MUST update `THIRD_PARTY_LICENSES.md` in the same commit with verbatim license/copyright notices or Apache-2.0 `NOTICE` text where required, and explicitly flag visible-attribution assets (such as `CC-BY`).
  - **No secrets or PII:** Never commit API keys, credentials, secrets, `.env` files, or real user PII to the repository (`public/` is deployed publicly to GitHub Pages).
- **Mobile & UI invariant:** Preserve zero permanent floating HUD clutter, the modular Menu drawer (`public/src/ui-menu.js`, `#menu-panel`), mouse-first clicks, pointer-lock release/re-lock fallback (`#resume-look-button`), and contextual proximity prompts (`#interaction-prompt`). Mobile touch controls must appear only on touch / `pointer: coarse` devices so desktop stays visually clean.

### Parallel Lane File-Ownership Table
Simultaneous agents MUST stay inside their assigned lane paths. Only the Integration Lead on `master` edits `public/src/app.js`, `public/src/world-renderer.js`, `public/index.html`, `public/styles.css`, `QUEUE.md`, `STATUS.json`, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, or `public/src/pillars/QUEUE.md`:
- **Lane 1 (`feat/expansions-cam-sub-space`):** expansion camera/vehicle/ocean/space modules, `public/worlds/fiction/**`, expansion tests.
- **Lane 2 (3D Realism Engine — replaces retired physics lab):** `public/worlds/packages/brooklyn-1984/src/scene/**`, `public/vendor/**`, `public/assets/**` (Three.js Brooklyn renderer migrated in Stage 2B; old frozen physics lab removed and recoverable at Git tag `backup/pre-threejs-cleanup`).
- **Lane 3 (`pillar/<domain>`):** `public/src/pillars/<domain>/**` and `tests/pillar-<domain>.test.mjs` ONLY.
- **Lane 4 (`feat/arcade-maze`):** `public/src/arcade-maze.js` (+ new pure arcade modules) and `tests/arcade-*.test.mjs` ONLY.
- **Protected contracts (do not alter casually):** `public/src/prop-inspector.js` and `public/src/inspect-rotation.js` (`clampInspectRotation`).

## 8. Code Size Budgets & Split-Before-Grow

- **Line budget:** Target **~300-600 lines** per logic, UI, or adapter module. Treat **~800 lines** as a warning line: do not add major features to a file above it without a split plan. Files above ~1000 lines are hard-stop candidates for new features until split.
- **Split by responsibility, not by line count:** scene assembly vs. materials vs. physics vs. HUD wiring vs. pure state machine should be separate modules with focused tests. Keep pure logic out of adapter/UI files.
- **Current oversized files to break down first** (verified 2026-12-20, before adding features):
  - `public/src/three/brooklyn-scene-adapter.js` - 2726 lines (highest priority: split scene assembly, materials, and per-frame updates).
  - `public/src/companion-ui.js` - 1440 lines.
  - `public/src/three/ocean-scene-adapter.js` - 1347 lines.
  - `public/src/three/brooklyn-pbr.js` - 1273 lines.
  - `public/src/arcade-maze.js` - 1154 lines.
  - `public/src/pillars/education/schema.js` - 1123 lines (frozen pillar: bugfix-only).
  - `public/src/three/physics-world.js` - 996 lines.
  - `public/src/app/ui-panels.js` - 980 lines.
  - `public/src/procedural-textures.js` - 969 lines.
  - `public/src/companion.js` - 927 lines.
  - `public/src/pillars/home-editor/schema.js` - 887 lines (frozen pillar: bugfix-only).
  - `public/src/expansion-meshes/mesh-core.js` - 850 lines.
  - `public/src/companion-proposals.js` - 818 lines.
- **Split rule:** move code into a new module only when it can be tested independently and the move reduces the original file's responsibility. Update imports, tests, and `docs/REPO_MAP.md` in the same commit.

## 9. Delete Before Adding

- **Deletion-first:** First simplify, deduplicate, or delete dead code, unused uniforms/branches, stale comments, and superseded helpers. Only then add new code. Prefer removing a workaround over layering another one on top.
- **Net line delta is mandatory:** Every task summary reports `+insertions / -deletions` (from `git diff --stat` or `git show --stat`). A feature that adds 300 lines while deleting 400 is better than one that adds 100.
- **No commented-out code, no dead flags, no orphan files:** Git history is the archive. Remove unused exports and files, and let `node tools/build-repo-map.mjs --check` catch orphans.
- **Rule of three for abstractions:** Do not introduce a new helper, wrapper, or schema for one or two call sites unless it deletes more code than it adds.

## 10. Runtime Performance & Anti-Smear

- **Zero per-frame garbage:** No array cloning (`[...items]`), sorting, object/spread allocation, string building, regex compilation, or texture upload inside `requestAnimationFrame` loops. Precompute sorted lists, colors, and layout data once per world or per state change. Explicitly banned anti-pattern: `[...lamps].sort(...)` every frame.
- **Dirty-check and throttle:** Update sky, fog, lights, shader uniforms, HUD text, and DOM labels only when their inputs change. Throttle expensive UI/DOM writes (for example storefront status checks) instead of recomputing every frame.
- **Pause hidden work:** When an opaque/full overlay or modal dialog covers the canvas (`#menu-panel`, companion, theater, avatar, home editor, education, moderation), stop the 3D update/render step. Do not simulate or draw underneath a fully covered viewport.
- **No expensive CSS/Canvas effects:** Avoid `backdrop-filter: blur`, heavy CSS 3D rotation over large text panels, and Canvas 2D `shadowBlur`. Prefer flat colors, borders, gradients, and pre-rendered sprites.
- **Preserve quality caps:** Keep DPR caps (1.5 on coarse pointer, 2.0 desktop), shadow-map caps, fixed-timestep simulation with clamped `dt`, and graceful quality scaling. Reuse geometry/material/`InstancedMesh` instead of rebuilding per frame.
- **Deterministic disposal:** Dispose geometries, materials, textures, render targets, and physics bodies on world exit. Assert `geometries -> 0` and flat texture counts against baseline after round-trip travel.

## 11. Hygiene & Asset Governance

- **English-only UI/code:** Zero Hebrew characters in UI copy, comments, and new docs. The deliberate exceptions are the bilingual accessibility helper (`public/src/spatial-descriptions.js`), rights-cleared Hebrew media tracks, and the historical archive (`docs/HISTORY.md`).
- **Zero external runtime URLs/CDNs, zero root-absolute paths:** Everything resolves relatively for GitHub Pages subpaths.
- **Zero `innerHTML`:** Build DOM with `createElement`, `textContent`, and attributes.
- **Zero `transmission > 0`:** Do not use `MeshPhysicalMaterial` transmission (expensive refraction); fake glass with opacity/emissive/additive layers.
- **Asset ledger:** Every file under `public/assets/` must be listed in `public/assets/PROVENANCE.json` with `kind`, relative `path`, `source`, `license`, `verifiedDate`, and a lowercase-hex `sha256` that matches the file. `author` and credential-free `url` are required for non-CC0 licenses; for `CC0-1.0`, they may be omitted or empty, but any provided URL must use HTTPS. No unlisted binaries, no forbidden licenses.
- **Disposal invariants:** Scene exit must return geometry/texture counts to baseline; no leaked render targets, PMREM environments, physics bodies, event listeners, or timers.

## 12. Verification & Repo Sync Gates

Run from the repo root before committing:

1. `node --check <modified .js/.mjs files>` and JSON parse checks for modified `.json` files.
2. `node tools/build-repo-map.mjs --check` (regenerate with `node tools/build-repo-map.mjs` when files or exports change).
3. `node --test tests/*.test.mjs` - full suite must be 100% green. Verified baseline on `master` (`d20bbdb`, 2026-12-20): **91 test files, 623 passing tests, 0 failures.** Never regress the baseline; update it only with a verified run.
4. `git diff --check` - zero whitespace errors.

When closing a milestone, update `STATUS.json` (`nextTask`, `metrics`), `QUEUE.md`, and `README.md` (`## Immediate next task`) in the same commit, and append the milestone to `docs/HISTORY.md`. Never run `git push`, `git gc`, or `git worktree *` unless the user explicitly asks.

## 13. Asset Budget & Streaming Policy

- **Single source of truth:** All asset size, triangle, primitive, material, texture, HDRI, joint, and device-tier limits live in `config/asset-budget.json` and are mirrored in `public/src/core/engine/asset-budget.js` (verified equal by `tests/asset-budget.test.mjs`). See `docs/ASSET_BUDGET_AND_STREAMING.md` for formulas, rationale, and Blender optimization guidance.
- **Mandatory ratchet gate:** Whenever modifying or adding files under `public/assets/**`, run `node tools/check-asset-budget.mjs` (must exit `0`). New assets NOT listed in `legacyExceptions` must meet their class target strictly; legacy exceptions may only shrink and must be removed once flagged ready to graduate. Stale exceptions pointing to deleted files fail the gate.
- **Realistic characters:** Characters imported for Brooklyn must match the realistic 1980s atmosphere, pass strict budget checks (`character_static` / `character_rigged`), provide `LOD1` shells before crowd rollout, and be verified as a **single pilot** in the browser after Blender optimization (respecting `maxActiveSkinnedCharacters`: `5` mobile / `12` desktop).
- **Concurrency-capped streaming (no unthrottled bursts):** Do not trigger unthrottled parallel `Promise.all` bursts for streaming GLBs. Route repeatable props as `shared-persistent` and unique/heavy assets as `streamable` through `public/src/core/engine/asset-stream-scheduler.js` / `asset-stream-adapter.js` (concurrency capped at `1` mobile / `2` desktop, `maxActivationsPerStep: 1`, `frameCommitBudgetMs: 4`, hysteresis + `minHoldMs`, epoch/`AbortController` cancellation, shared-key `refCount`, and two-phase LRU eviction). Preserve `?renderer=procedural` bypass 100%.

## 14. Documentation History Hygiene

- **History append hygiene:** When updating `docs/HISTORY.md`, inspect only the relevant insertion boundary (about 80 lines), never the entire archive; do not add per-run changelogs to `README.md`.
