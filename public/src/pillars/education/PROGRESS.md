# Education Pillar Progress

Pillar: `education` — Living Campuses & Socratic Curriculum Engine
Branch: `pillar/education`
Folder: `public/src/pillars/education/`
Tests: `tests/pillar-education.test.mjs`

## Scope

Walkable schools, universities, libraries, laboratories, workshops, and study halls with Socratic, age-appropriate companion tutoring and privacy-preserving progress. Every campus is a protected Non-Combat Safe Zone with mandatory captions and screen-reader access, visible educator attribution, rights-first media, and clearly labeled era / real-world / fiction field trips so reality and fiction never blur.

## Completed Milestones

### M1 — `pillar.json` + `PROGRESS.md` + core schemas/validators

- Added `pillar.json` declarative manifest (id, version, schema module, test path, lifecycle contract, isolated state metadata, milestone statuses M1 completed and M2–M4 pending).
- Added `schema.js` pure, DOM-free schemas and validators:
  - Versioned education policy with tutor hint-level bounds (1–5), progress-retention bounds (30–3650 days), and a per-learner enrollment cap.
  - Campus definitions restricted to `non-combat-safe-zone`, with mandatory `captions` + `screen-reader` accessibility features, caption languages, visible educator attribution, capacity bounds, and timestamps.
  - Courses with coarse age bands (never a birthdate), subject domains, locale, summary, and 1–50 lessons; lesson ids are scoped to their course (`lesson-<courseSerial>-NN`).
  - Lessons with bounded objectives, Socratic prompts, duration, and rights-first media references: media must have `approved` rights, and audio media must carry caption tracks.
  - Privacy-preserving learner progress: pseudonymous `learner-0001` ids, coarse age band, consent-gated private records (`privateRecordsConsent` requires a grant timestamp), bounded enrollments, unique completed lessons, and mastery levels.
  - Socratic tutor-turn records that reject `revealsAnswer: true` and hint levels above the policy ceiling.
  - Field-trip records enforcing the realm/label mapping: `era` → `reconstruction`, `real-world` → `documented`, `fiction` → `imagined`.
  - Raw PII / biometric / private-record field names are rejected anywhere in a record (`findRawPiiFields`).
  - Education state validation: bounded collections (100 campuses / 200 courses / 500 learners / 500 tutor turns), unique ids, serial-vs-next-number checks, global lesson-id uniqueness, enrollment→course and completed-lesson→course referential integrity, age-appropriate enrollment, and tutor turns only for enrolled learners.
  - Factories `createDefaultEducationPolicy()` and `createEducationState(policy)` return detached objects.
- Added `tests/pillar-education.test.mjs` covering manifest/progress, constant exports, policy bounds, campus safety/accessibility rules, course/lesson/media validation, consent and privacy rules, Socratic tutor constraints, field-trip reality labels, state referential integrity, detached factories, and record limits.

### M2 — Primary pure logic/state machines

- Added `shared.js` internal helpers (result objects, state guards, bounded request checks, record lookups) shared by `engine.js` and `socratic.js`. Nothing is shared across pillars.
- Added `engine.js` immutable campus/course/learner engines over the isolated education state:
  - **Campus registry:** `registerCampus` assigns sequential `campus-NNNN` ids, enforces record/id limits, and validates safe-zone/accessibility records; `findCampus` and `listCampusesByType` return detached queries.
  - **Course catalog:** `publishCourse` assigns `course-NNNN` and scoped `lesson-<course>-NN` ids, validates every lesson/media reference, and enforces limits; `findCourse`, `findLesson`, and `listCoursesForAgeBand` are detached queries.
  - **Learner engine:** `registerLearner` (consent default-deny), `enrollLearner` (duplicate, age-band, and policy-cap checks), `recordLessonCompletion` (lesson ownership, no duplicate completion, derived mastery), `setPrivateRecordsConsent` (timestamped grant, `null` on revoke), plus `getLearnerProfile` and `getEnrollment`.
  - `masteryLevelForProgress` derives mastery purely from completed/total lessons: exploring → developing (≥25%) → secure (≥75%) → mastered (100%).
  - Every mutation returns `{ ok, code, error, state, ... }`, never throws for domain errors, never mutates its input, and re-validates the resulting state before returning it.
- Added `socratic.js` session state machine:
  - `createSocraticSession` binds a session to an enrolled learner and a lesson, capturing the policy hint ceiling at start.
  - `validateSocraticSession` checks ids, enrollment, prompt index, hint bounds, status consistency, and unknown fields.
  - `getCurrentSocraticPrompt`, `askSocraticQuestion`, `offerSocraticHint`, and `advanceSocraticPrompt` walk the curated prompt list: a question must precede hints, hints are capped by policy, and advancing consumes one prompt at a time until the session completes.
  - Tutor turns are always `revealsAnswer: false`, validated by `schema.js`, and appended with sequential `turn-NNNN` ids.
- Extended `tests/pillar-education.test.mjs` with engine and session coverage: immutability, id assignment, limits, PII rejection, query detachment, age-band and consent rules, mastery progression, and the full Socratic flow.

### M3 — Edge cases, recovery, limits, localization hooks

- Added versioned persistence recovery to `schema.js`: `serializeEducationState` validates and refuses to write invalid state; `parseEducationState(raw, fallbackPolicy)` fails closed to a fresh, detached default state for corrupt, non-string, wrong-version, incomplete, or PII-bearing payloads and clones any custom fallback policy.
- Added strict id validators (`isValidCampusId`, `isValidCourseId`, `isValidLessonId`, `isValidTutorTurnId`, `isValidFieldTripId`) next to `isValidLearnerId`.
- Tightened `engine.js` and `socratic.js`:
  - An explicitly passed `now` must be a non-negative integer (0 is valid); `undefined` still defaults cleanly, while negative, null, or fractional values are rejected instead of silently falling back.
  - Query helpers (`findCampus`, `findCourse`, `findLesson`, `getLearnerProfile`, `getEnrollment`) now enforce the canonical schema id patterns.
  - Consent contract: a numeric `consentGrantedAtMs` without consent is rejected at registration; re-granting an existing consent preserves the original grant timestamp (activity still updates), while granting after a revoke records a new timestamp.
- Added `locale.js`: pure `en`/`he` presentation adapter with LTR/RTL direction hints and labels for campus types, mastery levels, age bands, and accessibility features. Canonical schema vocabulary is unchanged and adapters return detached label maps.
- Extended `tests/pillar-education.test.mjs` with M3 coverage: JSON round-trip and fail-closed recovery (including custom fallback policies), strict `now` rejection, strict query ids, consent edge cases, 0 timestamps, record/serial caps, enrollment caps, lesson limits, Socratic hint/turn boundaries, and en/he localization.

### M4 — Full `init`/`update`/`dispose` lifecycle adapter + comprehensive unit tests

- Added `index.js` lifecycle adapter with isolated in-memory pillar instances `{ id, version, status, locale, state }`:
  - `init({ policy?, state?, locale? })` returns a detached instance (default policy/state/`en`); rejects unknown options, invalid locales, invalid policy/state, PII-bearing state, and the ambiguous policy+state combination.
  - `update(pillar, event)` is immutable and engine-style (`{ ok, code, error, ...payload, pillar }`) with strict per-event key sets and strict `now` validation (`0` valid, `undefined` defaults, anything else rejected). Events: `register-campus`, `publish-course`, `register-learner`, `enroll-learner`, `complete-lesson`, `set-consent`, `start-socratic-session`, `ask-socratic-question`, `offer-socratic-hint`, `advance-socratic-prompt`, and `set-locale`.
  - Socratic events return the next `session` explicitly while leaving the caller's session untouched; session-only transitions preserve the pillar state.
  - Failures (invalid update, engine/session rejection, disposed pillar) return the untouched input pillar.
  - `dispose(pillar)` clears state, marks `disposed`, is idempotent, and never mutates its input; `getEducationPillarLocale(pillar)` returns the en/he presentation adapter with LTR/RTL hints.
- Extended `tests/pillar-education.test.mjs` with M4 coverage: manifest completion, init defaults/isolation/detachment/invalid options/PII rejection, every update event including a full Socratic progression, locale switching and adapter direction, immutable success and failure paths, strict `now`/unknown-key rejection, and dispose idempotency/post-dispose rejection.

## Key Decisions

- **Safe-zone campuses:** `zoneType` is restricted to `non-combat-safe-zone`; a PvP zone is rejected at the schema level.
- **Accessibility is not optional:** every campus must declare both `captions` and `screen-reader`, and must list at least one caption language.
- **Rights-first media:** a lesson media reference is only valid once its rights status is `approved`; audio media without caption tracks is rejected.
- **Privacy-preserving progress:** only pseudonymous learner ids and coarse age bands are stored. Consent is default-deny and must be timestamped when granted. Raw PII/biometric/private-record fields are rejected.
- **Socratic guardrails:** tutor turns can never set `revealsAnswer: true`, and hint depth is capped by policy.
- **Reality never blurs:** field-trip labels are derived strictly from the realm type.
- **Age-appropriate enrollment:** a learner may only enroll in a course that offers their age band.
- **Immutable result-object engines:** engines never throw for domain errors and never mutate the input state; each mutation returns a new state that is re-validated before it is returned.
- **Ids belong to the engine:** callers cannot supply campus/course/lesson/turn ids; serials come from the `next*Number` counters.
- **Mastery is derived, not claimed:** mastery follows the completed-lesson ratio instead of a caller-supplied label.
- **Explicit Socratic flow:** question → bounded hints → advance. Hints require an asked question, and a session captures its hint ceiling when it starts.
- **Fail-closed persistence:** `parseEducationState` never resurrects corrupt, wrong-version, incomplete, or PII-bearing payloads; it returns a fresh default state instead.
- **Explicit `now` contract:** an omitted `now` keeps the documented default; an explicit value must be a real timestamp, so `0` works and `-1`/`null`/`1.5` are rejected.
- **Consent timestamps are stable:** a repeated grant keeps the original `consentGrantedAtMs`; only a first grant or a grant after revocation records a new timestamp.
- **Localization is presentation-only:** `locale.js` maps canonical schema values to en/he display labels and directions; records and state never store localized strings.
- **Lifecycle mirrors moderation:** `init` throws on invalid options (factory-style), `update` never throws and returns engine-style results, and `dispose` is idempotent.
- **Explicit session contract:** Socratic updates return the next `session` without mutating the caller's object, and session-only transitions keep the existing pillar state.

## Test Result

- `node --check` on `schema.js`, `shared.js`, `engine.js`, `socratic.js`, `locale.js`, `index.js`, and `tests/pillar-education.test.mjs` — passing.
- `node --test tests/pillar-education.test.mjs` — passing (1/1).
- `node --test tests/*.test.mjs` — passing (16/16 test files).
- `git diff --check` (staged, for new files) — clean.

## Pillar Status

M1–M4 are complete: the education pillar has schemas/validators, engines, the Socratic session flow, persistence recovery, limits, en/he localization hooks, and the full `init`/`update`/`dispose` lifecycle adapter. Ready for pre-merge review.
