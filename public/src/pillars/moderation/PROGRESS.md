# Moderation Pillar Progress

Pillar: `moderation` — Proportional Timed Moderation & Appeal Engine
Branch: `pillar/moderation`
Folder: `public/src/pillars/moderation/`
Tests: `tests/pillar-moderation.test.mjs`

## Scope

Transparent, proportional timed moderation with stated reasons, evidence summaries, appeal paths, and automatic expiry instead of opaque shadowbans. Actions are auditable without exposing private account or biometric data.

## Completed Milestones

### M1 — `pillar.json` + `PROGRESS.md` + core schemas/validators

- Added `pillar.json` declarative manifest (id, version, schema module, test path, lifecycle contract, isolated state metadata, milestone statuses).
- Added `schema.js` pure, DOM-free schemas and validators:
  - Versioned moderation policy with three ordered, non-overlapping proportionality tiers (`minor`: 1–3 days, `moderate`: 3–14 days, `severe`: 14–90 days), short temporary-hold cap (15 min–24 h), and appeal window bounds (1 h–90 days; default 14 days).
  - Evidence summary validation (10–500 printable chars, observation time, source enum, up to 8 unique kebab-case reference ids; no raw links/personal payloads).
  - Enforcement record validation for `warning`, `temporary-hold`, and `suspension` actions: required `publicReason`, `reasonCode`, `evidence`, `issuedBy`, `durationMs`, `expiresAtMs`, `status`, and `resolvedAtMs` consistency (automatic expiry resolves at `expiresAtMs`; warnings cannot expire).
  - Appeal record validation: pending/upheld/reduced/overturned statuses, bounded statement, structured decision (`outcome`, `decidedBy`, `decidedAtMs`, `summary`, `adjustedDurationMs` only for reductions).
  - Moderation state validation: bounded collections (500 enforcements / 500 appeals), unique ids, serial-vs-next-number checks, one appeal per enforcement, appeal-window timing, referential target matching, and outcome consistency (overturned enforcement must match overturned appeal decision timestamp; reduced duration must be reflected on the enforcement).
  - Factories `createDefaultModerationPolicy()` and `createModerationState(policy)` return detached objects.
- Added `tests/pillar-moderation.test.mjs` covering manifest/progress, constant exports, policy bounds/ordering, evidence summaries, record actions/proportionality/status rules, appeal decisions, state referential integrity, detached factories, and array limits.

## Key Decisions

- **No opaque shadowbans:** every enforcement requires a `publicReason` (minimum 10 printable characters), a structured evidence summary, and a machine-readable `reasonCode` that later localization hooks can map.
- **Proportionality is policy-driven:** suspension duration is validated against the severity tier in the state's policy object, so later state machines can evolve or localize policy without changing record shape.
- **Short urgent holds are explicit:** `temporary-hold` is a separate action bounded by `policy.temporaryHoldMaxDurationMs` rather than an unbounded shadowban.
- **Single appeal path:** each enforcement may have at most one appeal record; reduced appeals must carry `adjustedDurationMs` and the enforcement record must reflect the reduced duration/expiry; overturned appeals must set the enforcement status to `overturned` and resolve at the decision timestamp.
- **Schema, not state machine (yet):** M1 exports validators and factories only; issuance, expiry scanning, appeal decisions, revocation, and state transitions belong to M2.

## Test Result

- `node --test tests/pillar-moderation.test.mjs` — passing (1/1).
- `node --check public/src/pillars/moderation/schema.js` — passing.
- `node --test tests/*.test.mjs` — passing (10/10 test files).
- `git diff --check` — clean.

## Exact Next Step (M2 — Primary pure logic/state machines)

Implement the pure moderation state machine in this folder (suggested `engine.js`), building on `schema.js`:

1. Issue enforcement records (`warning`, `temporary-hold`, `suspension`) with sequential `enf-NNNN` ids, policy tier proportionality checks, timestamps, and immutable state updates.
2. Automatic expiry: given `now`, transition active timed enforcements to `expired` with `resolvedAtMs === expiresAtMs`; report effective suspension/hold status for an account at `now`.
3. Appeal flow: file a pending `app-NNNN` appeal within `policy.appealWindowMs`; decide pending appeals (`upheld`, `reduced` updating duration/expiry, `overturned` updating status/resolution); reject duplicate/out-of-window/replay decisions without mutation.
4. Revocation path and query helpers (active enforcements for `targetAccountId`, pending appeals, etc.), returning `{ ok, code, error, ... }` results consistent with repository conventions.
5. Extend `tests/pillar-moderation.test.mjs` for every M2 transition and rejection path.
