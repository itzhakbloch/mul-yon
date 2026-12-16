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
- **Rendering & Browser Shell Layer:** Browser rendering, DOM wiring, `localStorage` persistence, and `StorageEvent` sync are separated cleanly across `public/src/world-renderer.js` (WebGL 1 shaders, textures, geometry builders, lighting, labels), `public/src/companion-ui.js` (companion DOM, chat, memory, accessibility, proposals UI), `public/src/app.js` (lean orchestrator for startup, input/movement, portals/interiors, and `requestAnimationFrame` wiring), `public/index.html`, and `public/styles.css`. Keep this DAG acyclic (`world-renderer.js` → `patrol.js`; `companion-ui.js` → pure companion modules; `app.js` wires both).
- **No Unapproved Frameworks or Build Chains:** Use vanilla ES modules, semantic HTML/CSS, and Node.js built-ins unless an explicit milestone calls for a dependency.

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
- **Documentation Sync:**
  - Update `ARCHITECTURE.md` whenever files are added, renamed, or split.
  - Update `STATUS.json` and `README.md` on feature milestones with only verified completions, decisions, resolved issues, and the next task.
- **Atomic Git Commits:** Commit only the files belonging to the completed task; do not bundle unrelated untracked drafts into commits. Never commit secrets or credentials.

## 4. Task Continuity
At the start of every session, read in order before making edits:
1. `AGENTS.md` (this file)
2. `ARCHITECTURE.md` (repo map, state shape, recent milestones, immediate next tasks)
3. `README.md` (`## Current status` and `## Immediate next task`) and `STATUS.json` (`nextTask`)

## 5. Model-Tier Task Routing & Token-Efficiency Protocol

### Model-Tier Task Routing (Self-Selection)
| Model Tier | Scope & Responsibilities |
| --- | --- |
| **Heavy / Reasoning / Paid** (e.g., Gemini Pro/Ultra/Hydrogen, Claude Opus/Sonnet, DeepSeek R1/V3+) | Multi-file refactors, WebGL shaders & 3D geometry/matrices (`public/src/world-renderer.js`), complex state machines & security-critical logic (`public/src/companion-proposals.js`, `public/src/patrol.js`, `public/src/media-rights.js`), and cross-module debugging. |
| **Fast / Free / Lightweight** (e.g., Flash, Lite, Mini, or rate-limited free sessions) | **Single-file, well-scoped tasks ONLY:** focused unit tests (`tests/*.test.mjs`), world/neighborhood JSON data (`public/worlds/*.json`), isolated DOM/CSS tweaks (`public/src/companion-ui.js`, `public/styles.css`), localization strings/tracks (`public/src/media-locale.js`, `public/media/**`), and doc updates (`README.md`, `STATUS.json`, `ARCHITECTURE.md`). **Do NOT** attempt large multi-file architectural rewrites or complex WebGL shader math; finish one small task, test, and commit before context fills up. |

### Rolling 10-Phase Backlog (Queue Rule)
The execution queue is the ordered phase list under `README.md` → `## Immediate next task` (the Rolling 10-Phase Backlog). It is the only source of planned work for tier-limited sessions.

- **Fast / Free Tier:** Execute **only** the existing queued phases, one at a time, in queue order. Never invent, reorder, or add future phases on your own. Finish the head phase, run its tests, commit, and update `STATUS.json` (`nextTask`) and `README.md` (`## Immediate next task`) to the next queued phase.
- **Heavy / Architect Tier** (e.g., daily Antigravity runs): Whenever the queue drops **below 5 remaining phases**, replenish it back up to **10 sequential, scoped phases** aligned with the Mul-Yon vision in `README.md` and `ARCHITECTURE.md`, using the next unused phase numbers at the end of the roadmap. Then sync `STATUS.json` (`nextTask`) to the head of the queue.
- **Scope discipline:** Every queued phase stays small, independently verifiable, and backward-compatible. If a phase proves too large, split it into sub-phases inside the queue rather than expanding it silently.

### Token & Context Efficiency Rules
- **Targeted Reads Only:** Never scan the whole repository blindly. Read `AGENTS.md`, `ARCHITECTURE.md`, and `STATUS.json` (plus `README.md` `"Immediate next task"`) first, then open **only** the files needed for the active task.
- **Fast Iteration, Full Gate:** Run targeted test files (`node --test tests/<file>.test.mjs` or `node --check <file>`) during iteration, and always run `node --test tests/*.test.mjs` before committing.
- **Surgical Edits & Atomic Handoffs:** Make minimal, surgical edits, commit after every completed sub-task, and update `STATUS.json` (`nextTask`) and `README.md` (`## Immediate next task`) so the next session picks up seamlessly.
