# AGENTS.md — Persistent Repository Instructions

This file defines mandatory engineering rules for every AI agent and contributor working in `Mul-Yon` (`מול-יון`).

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
- **Rendering & Browser Shell Layer:** Browser rendering, DOM wiring, `localStorage` persistence, and `StorageEvent` sync are separated cleanly across `public/src/world-renderer.js` (WebGL 1 shaders, textures, geometry builders, lighting, labels), `public/src/companion-ui.js` (companion DOM, chat, memory, accessibility, proposals UI), `public/src/app.js` (lean orchestrator for startup, input/movement, portals/interiors, and `requestAnimationFrame` wiring), `public/index.html`, and `public/styles.css`. Keep this DAG acyclic (`world-renderer.js` → `patrol.js`; `companion-ui.js` → pure companion modules; `app.js` wires both).
- **Permissive Local-Vendoring Policy:** Commercial-safe, permissive open-source libraries and assets (`MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `CC0-1.0`; plus `zlib`/`Unlicense` where applicable) may be vendored locally under `public/vendor/` (e.g., `Three.js`, `cannon-es`) and `public/assets/` (with `public/assets/PROVENANCE.json` enforcing `path`, `source`, `author`, `license`, `url`, `verifiedDate`). Still **zero** external runtime CDNs, **zero** bundler required, subpath-safe relative paths only, **zero** `GPL`/`AGPL`/`LGPL`/`CC-BY-NC`/editorial-only/unlicensed material, and every bundled file verified against its real `LICENSE` file and logged in `THIRD_PARTY_LICENSES.md` (vendoring begins in Stage 2; none bundled yet). Pure simulation modules stay Node-runnable (`node --test`).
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
  - **Allowed licenses only:** Every external library, engine, font, texture, model, audio asset, or copied snippet MUST carry an explicit permissive or public-domain license (`MIT`, `Apache-2.0`, `zlib`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `CC0-1.0`, or `Unlicense`). Block unlicensed/"anonymous" code, `GPL`/`AGPL`/`LGPL` copyleft code, `CC-BY-NC` / editorial-only assets, and royalty or revenue-sharing engines without explicit owner approval.
  - **Mandatory `THIRD_PARTY_LICENSES.md` update:** Any agent that adds, updates, or copies ANY third-party library, engine, font, texture, model, audio, or snippet MUST update `THIRD_PARTY_LICENSES.md` in the same commit with verbatim license/copyright notices or Apache-2.0 `NOTICE` text where required, and explicitly flag visible-attribution assets (such as `CC-BY`).
  - **No secrets or PII:** Never commit API keys, credentials, secrets, `.env` files, or real user PII to the repository (`public/` is deployed publicly to GitHub Pages).
- **Mobile & UI invariant:** Preserve zero permanent floating HUD clutter, the modular Menu drawer (`public/src/ui-menu.js`, `#menu-panel`), mouse-first clicks, pointer-lock release/re-lock fallback (`#resume-look-button`), and contextual proximity prompts (`#interaction-prompt`). Mobile touch controls must appear only on touch / `pointer: coarse` devices so desktop stays visually clean.

### Parallel Lane File-Ownership Table
Simultaneous agents MUST stay inside their assigned lane paths. Only the Integration Lead on `master` edits `public/src/app.js`, `public/src/world-renderer.js`, `public/index.html`, `public/styles.css`, `QUEUE.md`, `STATUS.json`, `README.md`, `ARCHITECTURE.md`, `AGENTS.md`, or `public/src/pillars/QUEUE.md`:
- **Lane 1 (`feat/expansions-cam-sub-space`):** expansion camera/vehicle/ocean/space modules, `public/worlds/fiction/**`, expansion tests.
- **Lane 2 (3D Realism Engine — replaces retired physics lab):** `public/src/three/**`, `public/vendor/**`, `public/assets/**` (side-by-side with the existing WebGL 1 Brooklyn renderer until Brooklyn migrates in Stage 2B; old frozen physics lab removed and recoverable at Git tag `backup/pre-threejs-cleanup`).
- **Lane 3 (`pillar/<domain>`):** `public/src/pillars/<domain>/**` and `tests/pillar-<domain>.test.mjs` ONLY.
- **Lane 4 (`feat/arcade-maze`):** `public/src/arcade-maze.js` (+ new pure arcade modules) and `tests/arcade-*.test.mjs` ONLY.
- **Protected contracts (do not alter casually):** `public/src/prop-inspector.js` and `public/src/inspect-rotation.js` (`clampInspectRotation`).
