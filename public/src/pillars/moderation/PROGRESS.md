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

### M2 — `engine.js` pure state machine (issuance, expiry, appeals, revocation, queries)

- Added `public/src/pillars/moderation/engine.js` (pure, DOM-free), building on `schema.js`:
  - Issuance of enforcement records (`warning`, `temporary-hold`, `suspension`) with sequential `enf-NNNN` ids, policy tier proportionality checks, timestamps, and immutable (detached) state updates; `issueIncident` is exported as a domain alias of `issueEnforcement`.
  - Deterministic auto-expiry: `expireDue(state, now)` transitions active timed records to `expired` with `resolvedAtMs === expiresAtMs`; warnings never expire.
  - Appeal flow: `fileAppeal` (sequential `app-NNNN` ids, window/duplicate/target checks) and `decideAppeal` (`upheld`, `reduced` updating duration/expiry on the enforcement, `overturned` setting enforcement status/resolution); duplicate, out-of-window, and replay decisions are rejected without mutation.
  - Revocation via `revokeEnforcement`, and query helpers (`getEnforcementsForAccount`, `getActiveEnforcements`, `getPendingAppeals`, `getAppealById`, `getAccountStatus`).
  - Results follow the repository `{ ok, code, error, ... }` convention; all engine entry points leave the input state untouched.
- Schema extensions (backward compatible, optional fields with defaults):
  - Optional `contextTags` on enforcement and appeal records, validated against `CONTEXT_ZONE_TYPES` (`non-combat-safe-zone`, `pvp-zone`) with duplicate rejection.
  - Explicit rejection of raw PII/biometric fields: `findRawPiiFields` plus explicit validator errors for records, appeals, evidence summaries, and decisions.
- Added `tests/pillar-moderation.test.mjs` coverage for zone context tags, raw PII rejection, issuance (sequential ids, proportionality, action rules, unknown/missing request fields, context tags), appeal filing (duplicate/out-of-window/too-early/unknown target), decisions (upheld/reduced/overturned, replay, invalid outcome, reduced-on-warning, reduced with out-of-tier duration, upheld after expiry, reduced/overturned on expired enforcement), expiry (deterministic transition, idempotency, warnings never expire), revocation (unknown/already-revoked), and query helpers.

## Key Decisions

- **No opaque shadowbans:** every enforcement requires a `publicReason` (minimum 10 printable characters), a structured evidence summary, and a machine-readable `reasonCode` that later localization hooks can map.
- **Proportionality is policy-driven:** suspension duration is validated against the severity tier in the state's policy object, so later state machines can evolve or localize policy without changing record shape.
- **Short urgent holds are explicit:** `temporary-hold` is a separate action bounded by `policy.temporaryHoldMaxDurationMs` rather than an unbounded shadowban.
- **Single appeal path:** each enforcement may have at most one appeal record; reduced appeals must carry `adjustedDurationMs` and the enforcement record must reflect the reduced duration/expiry; overturned appeals must set the enforcement status to `overturned` and resolve at the decision timestamp.
- **Raw PII/biometric fields are rejected:** any request, record, appeal, evidence summary, or decision containing a raw PII/biometric field name (e.g. `biometricData`, `email`, `template`) is rejected before any state mutation.
- **Zone context tags are declarative:** Non-Combat Safe Zone vs PvP zone tags are validated against the allowed zone type set and stored (optional, default `[]`) on incidents (enforcement records) and appeals.
- **Active-only transitions for duration changes:** `reduced` and `overturned` decisions require the target enforcement to still be active; `upheld` may be decided after the enforcement already expired.

## Test Result

- `node --test tests/pillar-moderation.test.mjs` — passing (1/1).
- `node --check public/src/pillars/moderation/schema.js` — passing.
- `node --check public/src/pillars/moderation/engine.js` — passing.
- `node --test tests/*.test.mjs` — passing (10/10 test files).
- `git diff --check` — clean.

## Exact Next Step (M3 — Edge cases, recovery, limits, localization hooks)

1. Recovery paths: versioned parse/serialize of a moderation state with fallback to defaults, mirroring the account-store pattern.
2. Additional edge cases: empty/zero timestamps, maximum id serials, engine-level enforcement limits, appeals targeting revoked/overturned enforcements, and query helper bounds.
3. Localization hooks: reason codes and zone tags resolved through a locale-aware adapter without changing the pure schema contracts.
