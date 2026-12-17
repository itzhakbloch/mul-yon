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

### M3 — Recovery, explicit limits, edge cases, localization hooks

- Added versioned persistence to `schema.js`:
  - `serializeModerationState(state)` validates first and throws `Invalid moderation state: ...` rather than writing corrupt data.
  - `parseModerationState(raw, fallbackPolicy)` returns a fresh, detached default state for empty/non-string input, malformed JSON, wrong state or policy version, incomplete/unknown-field payloads, invalid referential data, and any payload containing raw PII/biometric field names. Valid payloads come back as detached `structuredClone` copies; a custom fallback policy is cloned, never aliased.
- Added explicit limits:
  - `MAX_ENFORCEMENT_ID_SERIAL` / `MAX_APPEAL_ID_SERIAL` (999999999999, the 12-digit id ceiling) are enforced by state validation (`next*Number <= MAX + 1`) and by the engine (`enforcement-limit` / `appeal-limit` once the id space is exhausted).
  - Record-count caps (500 enforcements / 500 appeals) verified at the exact boundary; issuance refuses to exceed them.
- Edge cases:
  - `0` is accepted as a valid timestamp for issuance, evidence observation, appeal submission, decisions, expiry checks, serialization, and queries.
  - `fileAppeal` rejects targets that are `revoked` or `overturned` (`enforcement-not-appealable`); expired enforcements stay appealable while the appeal window is open.
  - Query helpers validate account ids (`isValidAccountId`) and optional `now` timestamps (`invalid-query`), treat exactly `expiresAtMs` as inactive, and return detached copies.
- Added `locale.js` localization hooks (pure, dependency-free):
  - `MODERATION_LOCALES` (`en`, `he`) and `createModerationLocaleAdapter(locale)` exposing `direction` (`ltr`/`rtl`), `reasonCodeLabels`, `zoneTagLabels`, `resolveReasonCode`, and `resolveZoneTag`.
  - Convenience resolvers `resolveModerationReasonCode` / `resolveZoneTag`; unsupported locales and unknown codes/tags return `null`.
  - Correct Hebrew labels for every reason code and both zone tags; canonical schema vocabulary is unchanged (labels are presentation-only).
- Kept M2 aliases (`issueIncident`, `processExpiry`) intact. **Canonical name recommendation for M4/pre-merge review:** keep `issueEnforcement` and `expireDue` as the canonical API and treat `issueIncident` / `processExpiry` as documented domain aliases to deprecate once callers migrate.
- Extended `tests/pillar-moderation.test.mjs` with M3 coverage: round-trip and detached parse/serialize, recovery from corrupt/wrong-version/incomplete/PII payloads, custom fallback policy, serialize rejection, zero timestamps, maximum id serials and exhaustion, exact record-count caps, revoked/overturned appeal targets, query bounds/detachment, alias stability, and en/he localization labels.

### M4 — `index.js` init/update/dispose lifecycle adapter + comprehensive tests

- Added `public/src/pillars/moderation/index.js` (pure, DOM-free, no sibling-pillar imports):
  - Instance shape `{ id: "moderation", version: 1, status: "ready" | "disposed", locale: "en" | "he", state }` with `MODERATION_PILLAR_ID`, `MODERATION_PILLAR_VERSION`, and `MODERATION_PILLAR_STATUSES` exports.
  - `init(options)` accepts `{ policy?, state?, locale? }` (unknown keys rejected), clones policy/state inputs, validates a supplied state, defaults to `createDefaultModerationPolicy()` + a fresh state, and throws on invalid options (same factory convention as `createModerationState`). `policy` and `state` are mutually exclusive because the state carries its own policy.
  - `update(pillar, event)` supports `issue`, `file-appeal`, `decide-appeal`, `revoke`, `expire`, and `set-locale` events with per-event allowed-key checks, `now` bounds, and engine-style results. It never mutates the input pillar: success returns a new pillar with the next state, failure returns the unchanged pillar.
  - `dispose(pillar)` clears the isolated state (`state: null`), marks the instance `disposed`, is idempotent (`already-disposed`), and never mutates the input pillar.
  - `getModerationPillarLocale(pillar)` exposes the presentation-only locale adapter (including RTL direction) for UI layers.
- Extended `tests/pillar-moderation.test.mjs` with M4 coverage: manifest entry/lifecycle/status, deterministic and isolated `init`, policy/state seeding and detachment, locale adapters, invalid `init` options, every `update` event, immutability and isolation, invalid/unknown events, engine-error propagation, raw-PII rejection through the adapter, disposal teardown/idempotency, and post-dispose updates.

## Key Decisions

- **No opaque shadowbans:** every enforcement requires a `publicReason` (minimum 10 printable characters), a structured evidence summary, and a machine-readable `reasonCode` that later localization hooks can map.
- **Proportionality is policy-driven:** suspension duration is validated against the severity tier in the state's policy object, so later state machines can evolve or localize policy without changing record shape.
- **Short urgent holds are explicit:** `temporary-hold` is a separate action bounded by `policy.temporaryHoldMaxDurationMs` rather than an unbounded shadowban.
- **Single appeal path:** each enforcement may have at most one appeal record; reduced appeals must carry `adjustedDurationMs` and the enforcement record must reflect the reduced duration/expiry; overturned appeals must set the enforcement status to `overturned` and resolve at the decision timestamp.
- **Raw PII/biometric fields are rejected:** any request, record, appeal, evidence summary, decision, or recovered payload containing a raw PII/biometric field name (e.g. `biometricData`, `email`, `template`) is rejected before any state mutation or recovery.
- **Zone context tags are declarative:** Non-Combat Safe Zone vs PvP zone tags are validated against the allowed zone type set and stored (optional, default `[]`) on incidents (enforcement records) and appeals.
- **Active-only transitions for duration changes:** `reduced` and `overturned` decisions require the target enforcement to still be active; `upheld` may be decided after the enforcement already expired.
- **Recovery is fail-closed:** `parseModerationState` returns a fresh, detached default state instead of partially trusting corrupt, wrong-version, incomplete, or PII-bearing payloads; `serializeModerationState` refuses to write invalid state.
- **Localization is presentation-only:** canonical reason codes and zone tags stay in records/state; `locale.js` maps them to display labels with an RTL/LTR direction hint and no external dependencies.
- **The id space is bounded:** `next*Number` may reach the maximum serial + 1 (exhausted) but never beyond; the engine refuses issuance once the 12-digit id space is exhausted.
- **Lifecycle state is isolated and immutable:** the adapter keeps only in-memory pillar state, clones everything crossing its boundary, and `update`/`dispose` return new instances instead of mutating their input.
- **Disposal is explicit teardown:** `dispose` clears the moderation state, keeps the locale for diagnostics, and is idempotent so repeated harness teardown is safe.
- **M2 aliases are retained after review:** canonical API stays `issueEnforcement` / `expireDue`; `issueIncident` / `processExpiry` are kept as documented domain synonyms because removing them would break the already-committed M2 surface without any functional benefit.

## Test Result

- `node --test tests/pillar-moderation.test.mjs` — passing (1/1).
- `node --check public/src/pillars/moderation/schema.js` — passing.
- `node --check public/src/pillars/moderation/engine.js` — passing.
- `node --check public/src/pillars/moderation/locale.js` — passing.
- `node --check public/src/pillars/moderation/index.js` — passing.
- `node --test tests/*.test.mjs` — passing (10/10 test files).
- `git diff --check` — clean.

## Pillar Status

All four milestones (M1–M4) are complete: schemas/validators, pure state machine, recovery/limits/localization, and the isolated lifecycle adapter. The pillar is ready for pre-merge review on `pillar/moderation`; no further milestone is queued. Track B items in `README.md` / `STATUS.json` are intentionally untouched from this lane.
