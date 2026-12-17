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

## Key Decisions

- **Safe-zone campuses:** `zoneType` is restricted to `non-combat-safe-zone`; a PvP zone is rejected at the schema level.
- **Accessibility is not optional:** every campus must declare both `captions` and `screen-reader`, and must list at least one caption language.
- **Rights-first media:** a lesson media reference is only valid once its rights status is `approved`; audio media without caption tracks is rejected.
- **Privacy-preserving progress:** only pseudonymous learner ids and coarse age bands are stored. Consent is default-deny and must be timestamped when granted. Raw PII/biometric/private-record fields are rejected.
- **Socratic guardrails:** tutor turns can never set `revealsAnswer: true`, and hint depth is capped by policy.
- **Reality never blurs:** field-trip labels are derived strictly from the realm type.
- **Age-appropriate enrollment:** a learner may only enroll in a course that offers their age band.

## Test Result

- `node --check public/src/pillars/education/schema.js` — passing.
- `node --test tests/pillar-education.test.mjs` — passing (1/1).
- `node --test tests/*.test.mjs` — passing (16/16 test files).
- `git diff --check` — clean.

## Pillar Status

M1 is complete. Next milestone: **M2 — Primary pure logic/state machines** (campus/course/learner engines and Socratic session flow on top of `schema.js`). M3 (edge cases, recovery, limits, localization hooks) and M4 (`init`/`update`/`dispose` lifecycle adapter) remain queued.
