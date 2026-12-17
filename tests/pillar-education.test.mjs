import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ACCESSIBILITY_FEATURES,
  AGE_BANDS,
  CAMPUS_TYPES,
  CAMPUS_ZONE_TYPES,
  DEFAULT_MAX_ENROLLMENTS_PER_LEARNER,
  DEFAULT_PROGRESS_RETENTION_DAYS,
  DEFAULT_TUTOR_MAX_HINT_LEVEL,
  EDUCATION_SCHEMA_VERSION,
  MASTERY_LEVELS,
  MAX_CAMPUS_CAPACITY,
  MAX_CAMPUS_ID_SERIAL,
  MAX_CAMPUS_RECORDS,
  MAX_COURSE_ID_SERIAL,
  MAX_COURSE_RECORDS,
  MAX_HINT_LEVEL,
  MAX_LESSON_MINUTES,
  MAX_LESSONS_PER_COURSE,
  MAX_MEDIA_REFERENCES_PER_LESSON,
  MAX_LEARNER_ID_SERIAL,
  MAX_LEARNER_RECORDS,
  MAX_PROGRESS_RETENTION_DAYS,
  MAX_TUTOR_TURN_ID_SERIAL,
  MAX_TUTOR_TURN_RECORDS,
  MEDIA_RIGHTS_STATUSES,
  MIN_CAMPUS_CAPACITY,
  MIN_HINT_LEVEL,
  MIN_LESSON_MINUTES,
  MIN_PROGRESS_RETENTION_DAYS,
  MS_PER_DAY,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  REALITY_LABEL_BY_REALM,
  REALITY_LABELS,
  REALM_TYPES,
  REQUIRED_CAMPUS_ACCESSIBILITY,
  SUBJECT_DOMAINS,
  createDefaultEducationPolicy,
  createEducationState,
  findRawPiiFields,
  isValidCampusId,
  isValidCourseId,
  isValidLearnerId,
  isValidLessonId,
  isValidTutorTurnId,
  isValidFieldTripId,
  parseEducationState,
  serializeEducationState,
  validateCampus,
  validateCourse,
  validateEducationPolicy,
  validateEducationState,
  validateFieldTrip,
  validateLearnerProgress,
  validateLesson,
  validateMediaReference,
  validateTutorTurn
} from "../public/src/pillars/education/schema.js";
import {
  enrollLearner,
  findCampus,
  findCourse,
  findLesson,
  getEnrollment,
  getLearnerProfile,
  listCampusesByType,
  listCoursesForAgeBand,
  masteryLevelForProgress,
  publishCourse,
  recordLessonCompletion,
  registerCampus,
  registerLearner,
  setPrivateRecordsConsent
} from "../public/src/pillars/education/engine.js";
import {
  SOCRATIC_SESSION_STATUSES,
  advanceSocraticPrompt,
  askSocraticQuestion,
  createSocraticSession,
  getCurrentSocraticPrompt,
  offerSocraticHint,
  validateSocraticSession
} from "../public/src/pillars/education/socratic.js";
import {
  EDUCATION_LOCALES,
  createEducationLocaleAdapter,
  resolveEducationAccessibilityFeature,
  resolveEducationAgeBand,
  resolveEducationCampusType,
  resolveEducationDirection,
  resolveEducationMasteryLevel
} from "../public/src/pillars/education/locale.js";
import {
  EDUCATION_PILLAR_ID,
  EDUCATION_PILLAR_STATUSES,
  EDUCATION_PILLAR_VERSION,
  dispose,
  getEducationPillarLocale,
  init,
  update
} from "../public/src/pillars/education/index.js";

const clone = value => structuredClone(value);

function assertError(errors, fragment, label = "validation") {
  assert.ok(Array.isArray(errors), `${label}: expected an error array`);
  assert.ok(
    errors.some(error => error.includes(fragment)),
    `${label}: expected an error containing "${fragment}", got: ${errors.join(" | ") || "(none)"}`
  );
}

function assertValid(errors, label = "validation") {
  assert.deepEqual(errors, [], `${label}: expected no errors, got: ${errors.join(" | ")}`);
}

// ---- Manifest & progress docs ----
const manifest = JSON.parse(
  readFileSync(new URL("../public/src/pillars/education/pillar.json", import.meta.url), "utf8")
);
assert.equal(manifest.id, "education");
assert.equal(manifest.version, 1);
assert.equal(manifest.folder, "public/src/pillars/education");
assert.equal(manifest.entry, "index.js");
assert.equal(manifest.schemaModule, "schema.js");
assert.equal(manifest.sharedModule, "shared.js");
assert.equal(manifest.engineModule, "engine.js");
assert.equal(manifest.socraticModule, "socratic.js");
assert.equal(manifest.localeModule, "locale.js");
assert.equal(manifest.tests, "tests/pillar-education.test.mjs");
assert.deepEqual(manifest.lifecycle.exports, ["init", "update", "dispose"]);
assert.equal(manifest.state.isolated, true);
assert.equal(manifest.state.schemaVersion, EDUCATION_SCHEMA_VERSION);
assert.equal(manifest.status, "complete");
assert.deepEqual(manifest.milestones.map(milestone => milestone.id), ["M1", "M2", "M3", "M4"]);
for (const milestoneId of ["M1", "M2", "M3", "M4"]) {
  assert.equal(manifest.milestones.find(milestone => milestone.id === milestoneId).status, "completed");
}

const progress = readFileSync(
  new URL("../public/src/pillars/education/PROGRESS.md", import.meta.url),
  "utf8"
);
assert.ok(progress.includes("pillar/education"));
for (const milestoneId of ["M1", "M2", "M3", "M4"]) {
  assert.ok(progress.includes(milestoneId), `PROGRESS.md should mention ${milestoneId}`);
}

// ---- Constants ----
assert.equal(EDUCATION_SCHEMA_VERSION, 1);
assert.equal(MS_PER_HOUR, 60 * MS_PER_MINUTE);
assert.equal(MS_PER_DAY, 24 * MS_PER_HOUR);
assert.deepEqual([...CAMPUS_ZONE_TYPES], ["non-combat-safe-zone"]);
assert.deepEqual(
  [...CAMPUS_TYPES],
  ["school", "university", "library", "laboratory", "workshop", "study-hall"]
);
assert.ok(ACCESSIBILITY_FEATURES.includes("captions"));
assert.ok(ACCESSIBILITY_FEATURES.includes("screen-reader"));
assert.deepEqual([...REQUIRED_CAMPUS_ACCESSIBILITY], ["captions", "screen-reader"]);
assert.deepEqual([...AGE_BANDS], ["early-childhood", "primary", "middle", "teen", "adult"]);
assert.ok(SUBJECT_DOMAINS.includes("mathematics"));
assert.ok(SUBJECT_DOMAINS.includes("civics"));
assert.deepEqual([...MASTERY_LEVELS], ["exploring", "developing", "secure", "mastered"]);
assert.deepEqual([...REALM_TYPES], ["era", "real-world", "fiction"]);
assert.deepEqual([...REALITY_LABELS], ["reconstruction", "documented", "imagined"]);
assert.deepEqual(
  { ...REALITY_LABEL_BY_REALM },
  { era: "reconstruction", "real-world": "documented", fiction: "imagined" }
);
assert.ok(MEDIA_RIGHTS_STATUSES.includes("approved"));
assert.ok(MIN_CAMPUS_CAPACITY < MAX_CAMPUS_CAPACITY);
assert.ok(MIN_LESSON_MINUTES < MAX_LESSON_MINUTES);
assert.ok(MIN_HINT_LEVEL < DEFAULT_TUTOR_MAX_HINT_LEVEL);
assert.ok(DEFAULT_TUTOR_MAX_HINT_LEVEL <= MAX_HINT_LEVEL);
assert.ok(MIN_PROGRESS_RETENTION_DAYS < DEFAULT_PROGRESS_RETENTION_DAYS);
assert.ok(DEFAULT_PROGRESS_RETENTION_DAYS < MAX_PROGRESS_RETENTION_DAYS);
assert.ok(DEFAULT_MAX_ENROLLMENTS_PER_LEARNER >= 1);

// ---- Shared fixtures ----
const validPolicy = createDefaultEducationPolicy();

const validCampus = {
  version: EDUCATION_SCHEMA_VERSION,
  campusId: "campus-0001",
  name: "Riverside Community School",
  campusType: "school",
  zoneType: "non-combat-safe-zone",
  educatorId: "educator-rivera",
  educatorDisplayName: "Ms. Rivera",
  accessibilityFeatures: ["captions", "screen-reader"],
  captionLanguages: ["en", "he"],
  capacity: 120,
  createdAtMs: 1_700_000_000_000
};

const validMediaReference = {
  mediaId: "media-water-cycle",
  rightsId: "rights-water-cycle",
  rightsStatus: "approved",
  locale: "en",
  hasAudio: true,
  captionTrackIds: ["captions-water-cycle-en"]
};

const validLesson = {
  version: EDUCATION_SCHEMA_VERSION,
  lessonId: "lesson-0001-01",
  title: "The Water Cycle",
  objectives: ["Explain evaporation and condensation"],
  socraticPrompts: ["Where does the water go when a puddle dries?"],
  estimatedMinutes: 30,
  mediaReferences: [validMediaReference]
};

const validCourse = {
  version: EDUCATION_SCHEMA_VERSION,
  courseId: "course-0001",
  title: "Water in Our World",
  subject: "science",
  language: "en",
  ageBands: ["primary", "middle"],
  summary: "A guided exploration of the water cycle.",
  lessons: [validLesson]
};

const validLearner = {
  version: EDUCATION_SCHEMA_VERSION,
  learnerId: "learner-0001",
  ageBand: "primary",
  privateRecordsConsent: true,
  consentGrantedAtMs: 1_700_000_000_000,
  enrollments: [
    {
      courseId: "course-0001",
      enrolledAtMs: 1_700_000_100_000,
      completedLessonIds: ["lesson-0001-01"],
      masteryLevel: "developing"
    }
  ],
  lastActiveAtMs: 1_700_000_200_000
};

const validTutorTurn = {
  version: EDUCATION_SCHEMA_VERSION,
  turnId: "turn-0001",
  learnerId: "learner-0001",
  lessonId: "lesson-0001-01",
  hintLevel: 2,
  prompt: "What do you notice about the puddle after the sun comes out?",
  revealsAnswer: false,
  createdAtMs: 1_700_000_300_000
};

const validFieldTrip = {
  version: EDUCATION_SCHEMA_VERSION,
  fieldTripId: "trip-0001",
  title: "Brooklyn Bridge Walk",
  realmType: "real-world",
  realityLabel: "documented",
  destinationWorldId: "brooklyn-atlantic-ave",
  ageBands: ["middle", "teen"],
  educationalGoal: "Observe how suspension bridges carry loads."
};

const validState = {
  version: EDUCATION_SCHEMA_VERSION,
  policy: validPolicy,
  nextCampusNumber: 2,
  nextCourseNumber: 2,
  nextLearnerNumber: 2,
  nextTutorTurnNumber: 2,
  campuses: [validCampus],
  courses: [validCourse],
  learners: [validLearner],
  tutorTurns: [validTutorTurn]
};

// ---- Policy ----
assertValid(validateEducationPolicy(validPolicy), "default policy");
assertValid(
  validateEducationPolicy({ ...validPolicy, tutorMaxHintLevel: 1 }),
  "minimum hint level"
);
assertValid(
  validateEducationPolicy({ ...validPolicy, tutorMaxHintLevel: MAX_HINT_LEVEL }),
  "maximum hint level"
);
assertError(
  validateEducationPolicy({ ...validPolicy, tutorMaxHintLevel: 0 }),
  "policy.tutorMaxHintLevel",
  "hint level below range"
);
assertError(
  validateEducationPolicy({ ...validPolicy, tutorMaxHintLevel: MAX_HINT_LEVEL + 1 }),
  "policy.tutorMaxHintLevel",
  "hint level above range"
);
assertValid(
  validateEducationPolicy({ ...validPolicy, progressRetentionDays: MIN_PROGRESS_RETENTION_DAYS }),
  "minimum retention"
);
assertValid(
  validateEducationPolicy({ ...validPolicy, progressRetentionDays: MAX_PROGRESS_RETENTION_DAYS }),
  "maximum retention"
);
assertError(
  validateEducationPolicy({ ...validPolicy, progressRetentionDays: MIN_PROGRESS_RETENTION_DAYS - 1 }),
  "policy.progressRetentionDays",
  "retention below range"
);
assertError(
  validateEducationPolicy({ ...validPolicy, progressRetentionDays: MAX_PROGRESS_RETENTION_DAYS + 1 }),
  "policy.progressRetentionDays",
  "retention above range"
);
assertError(
  validateEducationPolicy({ ...validPolicy, maxEnrollmentsPerLearner: 0 }),
  "policy.maxEnrollmentsPerLearner",
  "enrollment cap below range"
);
assertError(
  validateEducationPolicy({ ...validPolicy, maxEnrollmentsPerLearner: 21 }),
  "policy.maxEnrollmentsPerLearner",
  "enrollment cap above range"
);
assertError(
  validateEducationPolicy({ ...validPolicy, version: 2 }),
  "policy.version",
  "policy version"
);
assertError(
  validateEducationPolicy({ ...validPolicy, extra: true }),
  "policy.extra: unknown field",
  "policy unknown field"
);
assert.deepEqual(validateEducationPolicy(null), ["policy: expected a plain object"]);

// ---- Campus ----
assertValid(validateCampus(validCampus), "valid campus");
for (const campusType of CAMPUS_TYPES) {
  assertValid(validateCampus({ ...validCampus, campusType }), `campus type ${campusType}`);
}
assertError(
  validateCampus({ ...validCampus, zoneType: "pvp-arena" }),
  "campuses are protected Non-Combat Safe Zones",
  "campus zone"
);
assertError(
  validateCampus({ ...validCampus, accessibilityFeatures: ["captions"] }),
  '"screen-reader" is required',
  "campus missing screen-reader"
);
assertError(
  validateCampus({ ...validCampus, accessibilityFeatures: ["screen-reader"] }),
  '"captions" is required',
  "campus missing captions"
);
assertError(
  validateCampus({ ...validCampus, accessibilityFeatures: ["captions", "screen-reader", "teleport"] }),
  "accessibilityFeatures[2]",
  "campus unknown accessibility feature"
);
assertError(
  validateCampus({ ...validCampus, captionLanguages: [] }),
  "campus.captionLanguages: expected 1-8 entries",
  "campus empty caption languages"
);
assertError(
  validateCampus({ ...validCampus, captionLanguages: ["en", "en"] }),
  'duplicate locale "en"',
  "campus duplicate caption locale"
);
assertError(
  validateCampus({ ...validCampus, captionLanguages: ["english"] }),
  "campus.captionLanguages[0]",
  "campus invalid locale"
);
assertError(
  validateCampus({ ...validCampus, capacity: MIN_CAMPUS_CAPACITY - 1 }),
  "campus.capacity",
  "campus capacity below range"
);
assertError(
  validateCampus({ ...validCampus, capacity: MAX_CAMPUS_CAPACITY + 1 }),
  "campus.capacity",
  "campus capacity above range"
);
assertError(
  validateCampus({ ...validCampus, campusId: "campus-1" }),
  "campus.campusId",
  "campus id format"
);
assertError(
  validateCampus({ ...validCampus, createdAtMs: -1 }),
  "campus.createdAtMs",
  "campus timestamp"
);
assertError(
  validateCampus({ ...validCampus, educatorDisplayName: "X" }),
  "campus.educatorDisplayName",
  "campus educator name"
);
assertError(
  validateCampus({ ...validCampus, extra: true }),
  "campus.extra: unknown field",
  "campus unknown field"
);
assertError(
  validateCampus({ ...validCampus, email: "teacher@example.com" }),
  "campus.email: raw PII/private records are not allowed",
  "campus raw PII"
);

// ---- Lesson media references ----
assertValid(validateMediaReference(validMediaReference), "valid media reference");
assertValid(
  validateMediaReference({ ...validMediaReference, hasAudio: false, captionTrackIds: [] }),
  "silent media without captions"
);
assertError(
  validateMediaReference({ ...validMediaReference, rightsStatus: "pending" }),
  "media must have approved rights",
  "pending media rights"
);
assertError(
  validateMediaReference({ ...validMediaReference, rightsStatus: "revoked" }),
  "media must have approved rights",
  "revoked media rights"
);
assertError(
  validateMediaReference({ ...validMediaReference, captionTrackIds: [] }),
  "captioned tracks are required when media has audio",
  "audio media without captions"
);
assertError(
  validateMediaReference({
    ...validMediaReference,
    captionTrackIds: ["captions-water-cycle-en", "captions-water-cycle-en"]
  }),
  "duplicate track",
  "duplicate caption track"
);
assertError(
  validateMediaReference({ ...validMediaReference, locale: "english" }),
  "mediaReference.locale",
  "media locale"
);
assertError(
  validateMediaReference({
    ...validMediaReference,
    captionTrackIds: Array.from({ length: 9 }, (_, index) => `captions-water-cycle-${index + 1}`)
  }),
  "at most 8 tracks",
  "too many caption tracks"
);

// ---- Lesson ----
assertValid(validateLesson(validLesson), "valid lesson");
assertError(
  validateLesson({ ...validLesson, objectives: [] }),
  "lesson.objectives: expected 1-8 entries",
  "lesson without objectives"
);
assertError(
  validateLesson({ ...validLesson, socraticPrompts: ["short"] }),
  "lesson.socraticPrompts[0]",
  "lesson short Socratic prompt"
);
assertError(
  validateLesson({ ...validLesson, estimatedMinutes: MIN_LESSON_MINUTES - 1 }),
  "lesson.estimatedMinutes",
  "lesson duration below range"
);
assertError(
  validateLesson({ ...validLesson, estimatedMinutes: MAX_LESSON_MINUTES + 1 }),
  "lesson.estimatedMinutes",
  "lesson duration above range"
);
assertError(
  validateLesson({
    ...validLesson,
    mediaReferences: Array.from({ length: MAX_MEDIA_REFERENCES_PER_LESSON + 1 }, (_, index) => ({
      ...validMediaReference,
      mediaId: `media-water-cycle-${index + 1}`
    }))
  }),
  `at most ${MAX_MEDIA_REFERENCES_PER_LESSON} references`,
  "too many media references"
);
assertError(
  validateLesson({
    ...validLesson,
    mediaReferences: [validMediaReference, { ...validMediaReference }]
  }),
  'duplicate media "media-water-cycle"',
  "duplicate media reference"
);
assertError(
  validateLesson({
    ...validLesson,
    mediaReferences: [{ ...validMediaReference, rightsStatus: "denied" }]
  }),
  "media must have approved rights",
  "lesson media rights propagation"
);

// ---- Course ----
assertValid(validateCourse(validCourse), "valid course");
assertError(
  validateCourse({
    ...validCourse,
    lessons: [{ ...validLesson, lessonId: "lesson-0002-01" }]
  }),
  "must be scoped to its course as lesson-0001-NN",
  "lesson scoped to wrong course"
);
assertError(
  validateCourse({ ...validCourse, lessons: [validLesson, { ...validLesson }] }),
  "duplicate lesson",
  "duplicate lesson in course"
);
assertError(
  validateCourse({ ...validCourse, lessons: [] }),
  `expected 1-${MAX_LESSONS_PER_COURSE} lessons`,
  "course without lessons"
);
assertError(
  validateCourse({ ...validCourse, ageBands: ["toddler"] }),
  "course.ageBands[0]",
  "course invalid age band"
);
assertError(
  validateCourse({ ...validCourse, summary: "too short" }),
  "course.summary",
  "course summary too short"
);
assertError(
  validateCourse({ ...validCourse, language: "english" }),
  "course.language",
  "course invalid language"
);
assertError(
  validateCourse({ ...validCourse, subject: "alchemy" }),
  "course.subject",
  "course invalid subject"
);

// ---- Learner progress & privacy ----
assertValid(validateLearnerProgress(validLearner, validPolicy), "valid learner");
assertValid(
  validateLearnerProgress(
    { ...validLearner, privateRecordsConsent: false, consentGrantedAtMs: null },
    validPolicy
  ),
  "learner without consent"
);
assertError(
  validateLearnerProgress({ ...validLearner, consentGrantedAtMs: null }, validPolicy),
  "consent requires a grant timestamp",
  "consent without timestamp"
);
assertError(
  validateLearnerProgress(
    { ...validLearner, privateRecordsConsent: false, consentGrantedAtMs: 123 },
    validPolicy
  ),
  "must be null without consent",
  "timestamp without consent"
);
assertError(
  validateLearnerProgress(
    {
      ...validLearner,
      enrollments: [validLearner.enrollments[0], { ...validLearner.enrollments[0] }]
    },
    validPolicy
  ),
  "duplicate enrollment",
  "duplicate enrollment course"
);
assertError(
  validateLearnerProgress(
    {
      ...validLearner,
      enrollments: [{ ...validLearner.enrollments[0], enrolledAtMs: 1_700_000_300_000 }]
    },
    validPolicy
  ),
  "must not be after lastActiveAtMs",
  "enrollment after last active"
);
assertError(
  validateLearnerProgress(
    {
      ...validLearner,
      enrollments: [
        validLearner.enrollments[0],
        { ...validLearner.enrollments[0], courseId: "course-0002" }
      ]
    },
    { ...validPolicy, maxEnrollmentsPerLearner: 1 }
  ),
  "at most 1 enrollments",
  "enrollment cap from policy"
);
assertError(
  validateLearnerProgress(
    {
      ...validLearner,
      enrollments: [
        {
          ...validLearner.enrollments[0],
          completedLessonIds: ["lesson-0001-01", "lesson-0001-01"]
        }
      ]
    },
    validPolicy
  ),
  "duplicate lesson",
  "duplicate completed lesson"
);
assertError(
  validateLearnerProgress(
    {
      ...validLearner,
      enrollments: [{ ...validLearner.enrollments[0], masteryLevel: "expert" }]
    },
    validPolicy
  ),
  "masteryLevel",
  "invalid mastery level"
);
assertError(
  validateLearnerProgress({ ...validLearner, guardianName: "Alex" }, validPolicy),
  "learner.guardianName: raw PII/private records are not allowed",
  "learner raw PII"
);
assertError(
  validateLearnerProgress({ ...validLearner, ageBand: "toddler" }, validPolicy),
  "learner.ageBand",
  "learner invalid age band"
);
assertError(
  validateLearnerProgress({ ...validLearner, learnerId: "learner-1" }, validPolicy),
  "learner.learnerId",
  "learner id format"
);
assertError(
  validateLearnerProgress({ ...validLearner, enrollments: "none" }, validPolicy),
  "learner.enrollments: expected an array",
  "learner enrollments type"
);

// ---- Socratic tutor turns ----
assertValid(validateTutorTurn(validTutorTurn, validPolicy), "valid tutor turn");
assertValid(
  validateTutorTurn({ ...validTutorTurn, hintLevel: MAX_HINT_LEVEL }, { ...validPolicy, tutorMaxHintLevel: MAX_HINT_LEVEL }),
  "tutor turn at policy ceiling"
);
assertError(
  validateTutorTurn({ ...validTutorTurn, revealsAnswer: true }, validPolicy),
  "must never reveal the final answer",
  "tutor reveals answer"
);
assertError(
  validateTutorTurn({ ...validTutorTurn, hintLevel: validPolicy.tutorMaxHintLevel + 1 }, validPolicy),
  `expected an integer from ${MIN_HINT_LEVEL} to ${validPolicy.tutorMaxHintLevel}`,
  "tutor hint above policy ceiling"
);
assertError(
  validateTutorTurn({ ...validTutorTurn, hintLevel: -1 }, validPolicy),
  "tutorTurn.hintLevel",
  "tutor hint below range"
);
assertError(
  validateTutorTurn({ ...validTutorTurn, prompt: "too short" }, validPolicy),
  "tutorTurn.prompt",
  "tutor prompt too short"
);
assertError(
  validateTutorTurn({ ...validTutorTurn, turnId: "turn-1" }, validPolicy),
  "tutorTurn.turnId",
  "tutor turn id format"
);
assertError(
  validateTutorTurn({ ...validTutorTurn, learnerId: "learner-1" }, validPolicy),
  "tutorTurn.learnerId",
  "tutor learner id format"
);

// ---- Field trips ----
assertValid(validateFieldTrip(validFieldTrip), "valid field trip");
assertValid(
  validateFieldTrip({ ...validFieldTrip, realmType: "era", realityLabel: "reconstruction" }),
  "era field trip"
);
assertValid(
  validateFieldTrip({ ...validFieldTrip, realmType: "fiction", realityLabel: "imagined" }),
  "fiction field trip"
);
assertError(
  validateFieldTrip({ ...validFieldTrip, realmType: "era", realityLabel: "documented" }),
  'era trips must be labeled "reconstruction"',
  "era trip mislabeled"
);
assertError(
  validateFieldTrip({ ...validFieldTrip, realmType: "fiction", realityLabel: "documented" }),
  'fiction trips must be labeled "imagined"',
  "fiction trip mislabeled"
);
assertError(
  validateFieldTrip({ ...validFieldTrip, realmType: "real-world", realityLabel: "imagined" }),
  'real-world trips must be labeled "documented"',
  "real-world trip mislabeled"
);
assertError(
  validateFieldTrip({ ...validFieldTrip, realmType: "dream" }),
  "fieldTrip.realmType",
  "field trip invalid realm"
);
assertError(
  validateFieldTrip({ ...validFieldTrip, ageBands: [] }),
  "fieldTrip.ageBands: expected 1-5 entries",
  "field trip without age bands"
);
assertError(
  validateFieldTrip({ ...validFieldTrip, educationalGoal: "short" }),
  "fieldTrip.educationalGoal",
  "field trip goal too short"
);
assertError(
  validateFieldTrip({ ...validFieldTrip, destinationWorldId: "Not Kebab" }),
  "fieldTrip.destinationWorldId",
  "field trip destination id"
);

// ---- State ----
assertValid(validateEducationState(createEducationState()), "empty state");
assertValid(validateEducationState(validState), "valid state");
assertError(
  validateEducationState({ ...validState, version: 2 }),
  "state.version",
  "state version"
);
assertError(
  validateEducationState({ ...validState, nextCampusNumber: 0 }),
  "state.nextCampusNumber",
  "state next campus number"
);
assertError(
  validateEducationState({
    ...validState,
    campuses: [validCampus, { ...validCampus }],
    nextCampusNumber: 3
  }),
  'duplicate campus "campus-0001"',
  "state duplicate campus"
);
assertError(
  validateEducationState({
    ...validState,
    campuses: [{ ...validCampus, campusId: "campus-0002" }],
    nextCampusNumber: 2
  }),
  "serial must be below nextCampusNumber",
  "state campus serial"
);
assertError(
  validateEducationState({
    ...validState,
    learners: [
      {
        ...validLearner,
        enrollments: [{ ...validLearner.enrollments[0], courseId: "course-0009" }]
      }
    ]
  }),
  "no matching course",
  "state enrollment unknown course"
);
assertError(
  validateEducationState({
    ...validState,
    courses: [
      validCourse,
      {
        ...validCourse,
        courseId: "course-0002",
        lessons: [{ ...validLesson, lessonId: "lesson-0002-01" }]
      }
    ],
    nextCourseNumber: 3,
    learners: [
      {
        ...validLearner,
        enrollments: [{ ...validLearner.enrollments[0], completedLessonIds: ["lesson-0002-01"] }]
      }
    ]
  }),
  'lesson "lesson-0002-01" does not belong to course-0001',
  "state completed lesson from other course"
);
assertError(
  validateEducationState({
    ...validState,
    learners: [{ ...validLearner, ageBand: "adult" }]
  }),
  "not offered for the learner's age band",
  "state age band mismatch"
);
assertError(
  validateEducationState({
    ...validState,
    tutorTurns: [{ ...validTutorTurn, learnerId: "learner-0002" }]
  }),
  "no matching learner",
  "state tutor turn unknown learner"
);
assertError(
  validateEducationState({
    ...validState,
    tutorTurns: [{ ...validTutorTurn, lessonId: "lesson-0009-01" }]
  }),
  "no matching lesson",
  "state tutor turn unknown lesson"
);
assertError(
  validateEducationState({
    ...validState,
    learners: [
      {
        ...validLearner,
        enrollments: [{ ...validLearner.enrollments[0], courseId: "course-0002" }]
      }
    ],
    courses: [
      validCourse,
      {
        ...validCourse,
        courseId: "course-0002",
        lessons: [{ ...validLesson, lessonId: "lesson-0002-01" }]
      }
    ],
    nextCourseNumber: 3
  }),
  "learner must be enrolled in the course that owns the lesson",
  "state tutor turn not enrolled in lesson course"
);
assertError(
  validateEducationState({
    ...validState,
    learners: [validLearner, { ...validLearner }],
    nextLearnerNumber: 3
  }),
  'duplicate learner "learner-0001"',
  "state duplicate learner"
);
assertError(
  validateEducationState({
    ...validState,
    tutorTurns: [validTutorTurn, { ...validTutorTurn }],
    nextTutorTurnNumber: 3
  }),
  'duplicate tutor turn "turn-0001"',
  "state duplicate tutor turn"
);
assertError(
  validateEducationState({
    ...validState,
    courses: [
      validCourse,
      {
        ...validCourse,
        courseId: "course-0002",
        lessons: [{ ...validLesson }]
      }
    ],
    nextCourseNumber: 3
  }),
  'duplicate lesson "lesson-0001-01" across courses',
  "state duplicate lesson across courses"
);

const manyCampuses = Array.from({ length: MAX_CAMPUS_RECORDS + 1 }, (_, index) => ({
  ...validCampus,
  campusId: `campus-${String(index + 1).padStart(4, "0")}`
}));
assertError(
  validateEducationState({
    ...createEducationState(),
    nextCampusNumber: MAX_CAMPUS_RECORDS + 2,
    campuses: manyCampuses
  }),
  `at most ${MAX_CAMPUS_RECORDS} records`,
  "state campus record limit"
);

// ---- Factories & detached state ----
const policyA = createDefaultEducationPolicy();
const policyB = createDefaultEducationPolicy();
assert.notEqual(policyA, policyB);
assert.deepEqual(policyA, policyB);
policyA.tutorMaxHintLevel = 1;
assert.equal(policyB.tutorMaxHintLevel, DEFAULT_TUTOR_MAX_HINT_LEVEL);

const sharedPolicy = createDefaultEducationPolicy();
const stateA = createEducationState(sharedPolicy);
const stateB = createEducationState(sharedPolicy);
assert.notEqual(stateA, stateB);
assert.notEqual(stateA.policy, sharedPolicy);
assert.notEqual(stateA.policy, stateB.policy);
assert.notEqual(stateA.campuses, stateB.campuses);
stateA.policy.progressRetentionDays = MIN_PROGRESS_RETENTION_DAYS;
assert.equal(sharedPolicy.progressRetentionDays, DEFAULT_PROGRESS_RETENTION_DAYS);
assert.throws(
  () => createEducationState({ ...createDefaultEducationPolicy(), tutorMaxHintLevel: 0 }),
  /Invalid education policy/
);

// ---- Privacy helpers ----
assert.equal(isValidLearnerId("learner-0001"), true);
assert.equal(isValidLearnerId("learner-1"), false);
assert.equal(isValidLearnerId("student-0001"), false);
assert.equal(isValidLearnerId(42), false);
assert.deepEqual(findRawPiiFields({ email: "a@b.example" }), ["email"]);
assert.deepEqual(findRawPiiFields({ learners: [{ guardianName: "Alex" }] }), [
  "learners[0].guardianName"
]);
assert.deepEqual(findRawPiiFields({ nested: { list: [{ photo: "x" }] } }), ["nested.list[0].photo"]);
assert.deepEqual(findRawPiiFields({ displayName: "safe" }), []);

// ---- Mutation safety ----
const campusCopy = clone(validCampus);
assertValid(validateCampus(campusCopy), "cloned campus");
campusCopy.accessibilityFeatures.push("high-contrast");
assert.equal(validCampus.accessibilityFeatures.length, 2);

// ---- Engine helpers ----
function assertOk(result, label = "engine") {
  assert.equal(result.ok, true, `${label}: expected ok, got ${result.code} (${result.error})`);
  return result;
}

function assertFail(result, code, label = "engine") {
  assert.equal(result.ok, false, `${label}: expected a failure`);
  assert.equal(
    result.code,
    code,
    `${label}: expected code "${code}", got "${result.code}" (${result.error})`
  );
  return result;
}

// ---- Campus engine ----
const engineEmptyState = createEducationState();
const engineEmptySnapshot = clone(engineEmptyState);
const campusRequest = {
  name: "Riverside Community School",
  campusType: "school",
  zoneType: "non-combat-safe-zone",
  educatorId: "educator-rivera",
  educatorDisplayName: "Ms. Rivera",
  accessibilityFeatures: ["captions", "screen-reader"],
  captionLanguages: ["en", "he"],
  capacity: 120
};
const campusRegistered = assertOk(
  registerCampus(engineEmptyState, campusRequest, 1_700_000_000_000),
  "register campus"
);
assert.equal(campusRegistered.campus.campusId, "campus-0001");
assert.equal(campusRegistered.campus.createdAtMs, 1_700_000_000_000);
assert.equal(campusRegistered.state.nextCampusNumber, 2);
assert.equal(campusRegistered.state.campuses.length, 1);
assert.deepEqual(engineEmptyState, engineEmptySnapshot, "registerCampus must not mutate its input");
campusRegistered.campus.name = "Mutated";
assert.equal(campusRegistered.state.campuses[0].name, "Riverside Community School");
assertFail(
  registerCampus(engineEmptyState, { ...campusRequest, zoneType: "pvp-arena" }),
  "invalid-campus",
  "unsafe campus"
);
assertFail(
  registerCampus(engineEmptyState, { ...campusRequest, campusId: "campus-0002" }),
  "invalid-request",
  "engine owns campus ids"
);
assertFail(
  registerCampus(engineEmptyState, { ...campusRequest, email: "teacher@example.com" }),
  "raw-pii-rejected",
  "campus request PII"
);
assertFail(
  registerCampus(engineEmptyState, { ...campusRequest, capacity: 0 }),
  "invalid-campus",
  "campus capacity"
);
assertFail(
  registerCampus(
    { ...engineEmptyState, nextCampusNumber: MAX_CAMPUS_ID_SERIAL + 1 },
    campusRequest
  ),
  "campus-limit",
  "campus id space"
);
const fullCampusState = {
  ...createEducationState(),
  nextCampusNumber: MAX_CAMPUS_RECORDS + 1,
  campuses: Array.from({ length: MAX_CAMPUS_RECORDS }, (_, index) => ({
    ...validCampus,
    campusId: `campus-${String(index + 1).padStart(4, "0")}`
  }))
};
assertFail(registerCampus(fullCampusState, campusRequest), "campus-limit", "campus record limit");

const foundCampus = assertOk(findCampus(campusRegistered.state, "campus-0001"), "find campus");
assert.equal(foundCampus.campus.campusId, "campus-0001");
foundCampus.campus.name = "Changed";
assert.equal(campusRegistered.state.campuses[0].name, "Riverside Community School");
assertFail(findCampus(campusRegistered.state, "campus-9999"), "unknown-campus");
assertFail(findCampus(campusRegistered.state, ""), "invalid-query");
assert.equal(assertOk(listCampusesByType(campusRegistered.state, "school")).campuses.length, 1);
assertFail(listCampusesByType(campusRegistered.state, "arena"), "invalid-query");

// ---- Course engine ----
const courseRequest = {
  title: "Water in Our World",
  subject: "science",
  language: "en",
  ageBands: ["primary"],
  summary: "A guided exploration of the water cycle.",
  lessons: [
    {
      title: "The Water Cycle",
      objectives: ["Explain evaporation and condensation"],
      socraticPrompts: [
        "Where does the water go when a puddle dries?",
        "What happens when clouds get heavy?"
      ],
      estimatedMinutes: 30,
      mediaReferences: [validMediaReference]
    }
  ]
};
const coursePublished = assertOk(publishCourse(campusRegistered.state, courseRequest), "publish course");
assert.equal(coursePublished.course.courseId, "course-0001");
assert.deepEqual(
  coursePublished.course.lessons.map(lesson => lesson.lessonId),
  ["lesson-0001-01"]
);
assert.equal(coursePublished.course.lessons[0].version, EDUCATION_SCHEMA_VERSION);
assert.equal(coursePublished.course.lessons[0].mediaReferences[0].mediaId, "media-water-cycle");
assert.equal(campusRegistered.state.courses.length, 0);
assert.equal(courseRequest.lessons[0].lessonId, undefined);
assertFail(
  publishCourse(campusRegistered.state, { ...courseRequest, courseId: "course-0002" }),
  "invalid-request",
  "engine owns course ids"
);
assertFail(
  publishCourse(campusRegistered.state, { ...courseRequest, lessons: [] }),
  "invalid-request",
  "course needs lessons"
);
assertFail(
  publishCourse(campusRegistered.state, {
    ...courseRequest,
    lessons: [{ ...courseRequest.lessons[0], objectives: [] }]
  }),
  "invalid-course",
  "invalid course lesson"
);
assertFail(
  publishCourse(
    { ...campusRegistered.state, nextCourseNumber: MAX_COURSE_ID_SERIAL + 1 },
    courseRequest
  ),
  "course-limit",
  "course id space"
);

assert.equal(assertOk(findCourse(coursePublished.state, "course-0001")).course.courseId, "course-0001");
assertFail(findCourse(coursePublished.state, "course-9999"), "unknown-course");
const foundLesson = assertOk(findLesson(coursePublished.state, "lesson-0001-01"), "find lesson");
assert.equal(foundLesson.course.courseId, "course-0001");
assert.equal(foundLesson.lesson.lessonId, "lesson-0001-01");
assertFail(findLesson(coursePublished.state, "lesson-9999-01"), "unknown-lesson");
assert.equal(assertOk(listCoursesForAgeBand(coursePublished.state, "primary")).courses.length, 1);
assert.equal(assertOk(listCoursesForAgeBand(coursePublished.state, "adult")).courses.length, 0);
assertFail(listCoursesForAgeBand(coursePublished.state, "toddler"), "invalid-query");

// ---- Learner engine ----
const learnerRegistered = assertOk(
  registerLearner(coursePublished.state, { ageBand: "primary" }, 1_700_000_400_000),
  "register learner"
);
assert.equal(learnerRegistered.learner.learnerId, "learner-0001");
assert.equal(learnerRegistered.learner.privateRecordsConsent, false);
assert.equal(learnerRegistered.learner.consentGrantedAtMs, null);
assert.equal(learnerRegistered.learner.enrollments.length, 0);
assert.equal(learnerRegistered.learner.lastActiveAtMs, 1_700_000_400_000);
assert.equal(coursePublished.state.learners.length, 0);

const consentLearner = assertOk(
  registerLearner(
    coursePublished.state,
    { ageBand: "primary", privateRecordsConsent: true },
    1_700_000_400_000
  ),
  "register learner with consent"
);
assert.equal(consentLearner.learner.privateRecordsConsent, true);
assert.equal(consentLearner.learner.consentGrantedAtMs, 1_700_000_400_000);
assertFail(
  registerLearner(coursePublished.state, { ageBand: "toddler" }, 1000),
  "invalid-learner",
  "learner age band"
);
assertFail(
  registerLearner(coursePublished.state, { ageBand: "primary", guardianName: "Alex" }, 1000),
  "raw-pii-rejected",
  "learner request PII"
);
assertFail(
  registerLearner(coursePublished.state, { ageBand: "primary", privateRecordsConsent: "yes" }, 1000),
  "invalid-request",
  "learner consent type"
);
assertFail(
  registerLearner(coursePublished.state, { ageBand: "primary", consentGrantedAtMs: -1 }, 1000),
  "invalid-request",
  "learner consent timestamp"
);

const enrolled = assertOk(
  enrollLearner(
    learnerRegistered.state,
    { learnerId: "learner-0001", courseId: "course-0001" },
    1_700_000_500_000
  ),
  "enroll learner"
);
assert.equal(enrolled.enrollment.courseId, "course-0001");
assert.equal(enrolled.enrollment.masteryLevel, "exploring");
assert.deepEqual(enrolled.enrollment.completedLessonIds, []);
assert.equal(enrolled.state.learners[0].lastActiveAtMs, 1_700_000_500_000);
assertFail(
  enrollLearner(
    enrolled.state,
    { learnerId: "learner-0001", courseId: "course-0001" },
    1_700_000_600_000
  ),
  "already-enrolled"
);
assertFail(
  enrollLearner(enrolled.state, { learnerId: "learner-0009", courseId: "course-0001" }, 1),
  "unknown-learner"
);
assertFail(
  enrollLearner(enrolled.state, { learnerId: "learner-0001", courseId: "course-0009" }, 1),
  "unknown-course"
);
const adultLearner = assertOk(
  registerLearner(coursePublished.state, { ageBand: "adult" }, 1_700_000_400_000),
  "register adult learner"
);
assertFail(
  enrollLearner(
    adultLearner.state,
    { learnerId: "learner-0001", courseId: "course-0001" },
    1_700_000_500_000
  ),
  "age-band-not-offered"
);
const twoCourseState = assertOk(
  publishCourse(enrolled.state, { ...courseRequest, title: "Second Course" }),
  "publish second course"
).state;
const cappedState = {
  ...twoCourseState,
  policy: { ...twoCourseState.policy, maxEnrollmentsPerLearner: 1 }
};
assertFail(
  enrollLearner(cappedState, { learnerId: "learner-0001", courseId: "course-0002" }, 1_700_000_600_000),
  "enrollment-limit"
);

const completed = assertOk(
  recordLessonCompletion(
    enrolled.state,
    { learnerId: "learner-0001", courseId: "course-0001", lessonId: "lesson-0001-01" },
    1_700_000_600_000
  ),
  "complete lesson"
);
assert.deepEqual(completed.enrollment.completedLessonIds, ["lesson-0001-01"]);
assert.equal(completed.enrollment.masteryLevel, "mastered");
assertFail(
  recordLessonCompletion(
    completed.state,
    { learnerId: "learner-0001", courseId: "course-0001", lessonId: "lesson-0001-01" },
    1_700_000_700_000
  ),
  "lesson-already-completed"
);
assertFail(
  recordLessonCompletion(
    enrolled.state,
    { learnerId: "learner-0001", courseId: "course-0001", lessonId: "lesson-0009-01" },
    1_700_000_600_000
  ),
  "unknown-lesson"
);
assertFail(
  recordLessonCompletion(
    twoCourseState,
    { learnerId: "learner-0001", courseId: "course-0002", lessonId: "lesson-0002-01" },
    1_700_000_600_000
  ),
  "not-enrolled"
);
assertFail(
  recordLessonCompletion(
    twoCourseState,
    { learnerId: "learner-0001", courseId: "course-0001", lessonId: "lesson-0002-01" },
    1_700_000_600_000
  ),
  "lesson-not-in-course"
);

const fourLessonRequest = {
  ...courseRequest,
  lessons: Array.from({ length: 4 }, (_, index) => ({
    ...courseRequest.lessons[0],
    title: `Lesson ${index + 1}`,
    socraticPrompts: [`Prompt number ${index + 1} about the water cycle?`]
  }))
};
let masteryState = assertOk(
  publishCourse(createEducationState(), fourLessonRequest),
  "publish four-lesson course"
).state;
masteryState = assertOk(
  registerLearner(masteryState, { ageBand: "primary" }, 1000),
  "register mastery learner"
).state;
masteryState = assertOk(
  enrollLearner(masteryState, { learnerId: "learner-0001", courseId: "course-0001" }, 2000),
  "enroll mastery learner"
).state;
const masteryLevels = [];
for (let index = 1; index <= 4; index += 1) {
  const completion = assertOk(
    recordLessonCompletion(
      masteryState,
      {
        learnerId: "learner-0001",
        courseId: "course-0001",
        lessonId: `lesson-0001-0${index}`
      },
      3000 + index
    ),
    `complete lesson ${index}`
  );
  masteryLevels.push(completion.enrollment.masteryLevel);
  masteryState = completion.state;
}
assert.deepEqual(masteryLevels, ["developing", "developing", "secure", "mastered"]);
assert.equal(masteryLevelForProgress(0, 4), "exploring");
assert.equal(masteryLevelForProgress(1, 4), "developing");
assert.equal(masteryLevelForProgress(3, 4), "secure");
assert.equal(masteryLevelForProgress(4, 4), "mastered");
assert.equal(masteryLevelForProgress(5, 4), null);
assert.equal(masteryLevelForProgress(1, 0), null);

const consentGranted = assertOk(
  setPrivateRecordsConsent(
    learnerRegistered.state,
    { learnerId: "learner-0001", consent: true },
    1_700_000_700_000
  ),
  "grant consent"
);
assert.equal(consentGranted.learner.privateRecordsConsent, true);
assert.equal(consentGranted.learner.consentGrantedAtMs, 1_700_000_700_000);
assert.equal(consentGranted.learner.lastActiveAtMs, 1_700_000_700_000);
const consentRevoked = assertOk(
  setPrivateRecordsConsent(
    consentGranted.state,
    { learnerId: "learner-0001", consent: false },
    1_700_000_800_000
  ),
  "revoke consent"
);
assert.equal(consentRevoked.learner.privateRecordsConsent, false);
assert.equal(consentRevoked.learner.consentGrantedAtMs, null);
assertFail(
  setPrivateRecordsConsent(
    learnerRegistered.state,
    { learnerId: "learner-0009", consent: true },
    1000
  ),
  "unknown-learner"
);
assertFail(
  setPrivateRecordsConsent(
    learnerRegistered.state,
    { learnerId: "learner-0001", consent: "yes" },
    1000
  ),
  "invalid-request"
);
assertOk(getLearnerProfile(enrolled.state, "learner-0001"));
assertFail(getLearnerProfile(enrolled.state, "learner-0009"), "unknown-learner");
assertOk(getEnrollment(enrolled.state, "learner-0001", "course-0001"));
assertFail(getEnrollment(enrolled.state, "learner-0001", "course-0002"), "not-enrolled");

// ---- Socratic session flow ----
const sessionCreated = assertOk(
  createSocraticSession(enrolled.state, {
    learnerId: "learner-0001",
    lessonId: "lesson-0001-01"
  }),
  "create Socratic session"
);
const socraticSession = sessionCreated.session;
assert.equal(socraticSession.version, EDUCATION_SCHEMA_VERSION);
assert.equal(socraticSession.learnerId, "learner-0001");
assert.equal(socraticSession.lessonId, "lesson-0001-01");
assert.equal(socraticSession.courseId, "course-0001");
assert.equal(socraticSession.promptIndex, 0);
assert.equal(socraticSession.hintLevel, 0);
assert.equal(socraticSession.questionAsked, false);
assert.equal(socraticSession.turnCount, 0);
assert.equal(socraticSession.maxHintLevel, enrolled.state.policy.tutorMaxHintLevel);
assert.equal(socraticSession.status, "active");
assert.deepEqual(validateSocraticSession(enrolled.state, socraticSession), []);
assert.deepEqual([...SOCRATIC_SESSION_STATUSES], ["active", "completed"]);
assertFail(
  createSocraticSession(enrolled.state, { learnerId: "learner-0009", lessonId: "lesson-0001-01" }),
  "unknown-learner"
);
assertFail(
  createSocraticSession(enrolled.state, { learnerId: "learner-0001", lessonId: "lesson-0009-01" }),
  "unknown-lesson"
);
assertFail(
  createSocraticSession(twoCourseState, {
    learnerId: "learner-0001",
    lessonId: "lesson-0002-01"
  }),
  "not-enrolled"
);

assertError(
  validateSocraticSession(enrolled.state, { ...socraticSession, maxHintLevel: MAX_HINT_LEVEL + 1 }),
  "session.maxHintLevel"
);
assertError(
  validateSocraticSession(enrolled.state, { ...socraticSession, status: "paused" }),
  "session.status"
);
assertError(
  validateSocraticSession(enrolled.state, { ...socraticSession, hintLevel: 2 }),
  "session.hintLevel"
);
assertError(
  validateSocraticSession(enrolled.state, { ...socraticSession, extra: true }),
  "session.extra: unknown field"
);
assertError(validateSocraticSession({}, socraticSession), "state:");
assertError(
  validateSocraticSession(createEducationState(), socraticSession),
  "no matching learner"
);

const currentPrompt = assertOk(
  getCurrentSocraticPrompt(enrolled.state, socraticSession),
  "current prompt"
);
assert.equal(currentPrompt.prompt, "Where does the water go when a puddle dries?");

const questionAsked = assertOk(
  askSocraticQuestion(enrolled.state, socraticSession, 1_700_000_900_000),
  "ask Socratic question"
);
assert.equal(questionAsked.turn.turnId, "turn-0001");
assert.equal(questionAsked.turn.hintLevel, 0);
assert.equal(questionAsked.turn.revealsAnswer, false);
assert.equal(questionAsked.turn.prompt, "Where does the water go when a puddle dries?");
assert.equal(questionAsked.turn.learnerId, "learner-0001");
assert.equal(questionAsked.turn.lessonId, "lesson-0001-01");
assert.equal(questionAsked.state.tutorTurns.length, 1);
assert.equal(questionAsked.state.nextTutorTurnNumber, 2);
assert.equal(questionAsked.session.questionAsked, true);
assert.equal(questionAsked.session.turnCount, 1);
assert.equal(enrolled.state.tutorTurns.length, 0);
assertFail(
  askSocraticQuestion(questionAsked.state, questionAsked.session, 1_700_001_000_000),
  "invalid-transition"
);

const hintOffered = assertOk(
  offerSocraticHint(
    questionAsked.state,
    questionAsked.session,
    { hintPrompt: "Think about where the puddle water goes in the sun." },
    1_700_001_000_000
  ),
  "offer hint"
);
assert.equal(hintOffered.turn.turnId, "turn-0002");
assert.equal(hintOffered.turn.hintLevel, 1);
assert.equal(hintOffered.session.hintLevel, 1);
assert.equal(hintOffered.session.turnCount, 2);
assertFail(
  offerSocraticHint(
    questionAsked.state,
    questionAsked.session,
    { hintPrompt: "too short" },
    1_700_001_000_000
  ),
  "invalid-tutor-turn"
);
assertFail(
  offerSocraticHint(questionAsked.state, questionAsked.session, {}, 1_700_001_000_000),
  "invalid-request"
);
assertFail(
  offerSocraticHint(
    questionAsked.state,
    socraticSession,
    { hintPrompt: "Ask the question before hinting." },
    1_700_001_000_000
  ),
  "invalid-transition"
);

let hintState = hintOffered.state;
let hintSession = hintOffered.session;
for (let level = 2; level <= 3; level += 1) {
  const moreHints = assertOk(
    offerSocraticHint(
      hintState,
      hintSession,
      { hintPrompt: `Hint number ${level}: reread the question closely.` },
      1_700_001_100_000 + level
    ),
    `hint ${level}`
  );
  hintState = moreHints.state;
  hintSession = moreHints.session;
  assert.equal(hintSession.hintLevel, level);
}
assertFail(
  offerSocraticHint(
    hintState,
    hintSession,
    { hintPrompt: "One hint too many for this prompt." },
    1_700_001_200_000
  ),
  "hint-limit"
);

assertFail(advanceSocraticPrompt(enrolled.state, socraticSession), "invalid-transition");
const advanced = assertOk(advanceSocraticPrompt(hintState, hintSession), "advance prompt");
assert.equal(advanced.session.promptIndex, 1);
assert.equal(advanced.session.hintLevel, 0);
assert.equal(advanced.session.questionAsked, false);
assert.equal(advanced.session.status, "active");
const secondPrompt = assertOk(
  getCurrentSocraticPrompt(hintState, advanced.session),
  "second prompt"
);
assert.equal(secondPrompt.prompt, "What happens when clouds get heavy?");
const secondAsked = assertOk(
  askSocraticQuestion(hintState, advanced.session, 1_700_001_300_000),
  "ask second prompt"
);
const sessionCompleted = assertOk(
  advanceSocraticPrompt(secondAsked.state, secondAsked.session),
  "complete session"
);
assert.equal(sessionCompleted.session.status, "completed");
assert.equal(sessionCompleted.session.promptIndex, 2);
const completedPrompt = assertOk(
  getCurrentSocraticPrompt(secondAsked.state, sessionCompleted.session),
  "completed prompt"
);
assert.equal(completedPrompt.prompt, null);
assertFail(
  askSocraticQuestion(secondAsked.state, sessionCompleted.session, 1_700_001_400_000),
  "session-complete"
);
assertFail(advanceSocraticPrompt(secondAsked.state, sessionCompleted.session), "session-complete");
assertFail(
  offerSocraticHint(
    secondAsked.state,
    sessionCompleted.session,
    { hintPrompt: "No more hints are possible here." },
    1_700_001_400_000
  ),
  "session-complete"
);
assertError(
  validateSocraticSession(secondAsked.state, { ...sessionCompleted.session, status: "active" }),
  "active sessions need an unasked prompt"
);

const strictPolicyState = {
  ...enrolled.state,
  policy: { ...enrolled.state.policy, tutorMaxHintLevel: 1 }
};
const strictSession = assertOk(
  createSocraticSession(strictPolicyState, {
    learnerId: "learner-0001",
    lessonId: "lesson-0001-01"
  }),
  "strict session"
).session;
assert.equal(strictSession.maxHintLevel, 1);
const strictAsked = assertOk(
  askSocraticQuestion(strictPolicyState, strictSession, 1000),
  "strict ask"
);
const strictHint = assertOk(
  offerSocraticHint(
    strictAsked.state,
    strictAsked.session,
    { hintPrompt: "A single guiding hint is enough." },
    2000
  ),
  "strict hint"
);
assertFail(
  offerSocraticHint(
    strictHint.state,
    strictHint.session,
    { hintPrompt: "This second hint must be rejected." },
    3000
  ),
  "hint-limit"
);

assertFail(
  askSocraticQuestion(
    { ...enrolled.state, nextTutorTurnNumber: MAX_TUTOR_TURN_ID_SERIAL + 1 },
    socraticSession,
    1000
  ),
  "tutor-turn-limit"
);

// ---- M3: versioned persistence recovery ----
const persistedState = serializeEducationState(validState);
const recoveredState = parseEducationState(persistedState);
assert.deepEqual(recoveredState, validState);
assert.notEqual(recoveredState, validState);
assert.notEqual(recoveredState.policy, validState.policy);
assert.notEqual(recoveredState.campuses, validState.campuses);
recoveredState.campuses[0].name = "Mutated";
assert.equal(validState.campuses[0].name, "Riverside Community School");
assert.throws(() => serializeEducationState({ ...validState, version: 2 }), /Invalid education state/);
assert.throws(() => serializeEducationState(null), /Invalid education state/);

const freshEducationState = createEducationState();
assert.deepEqual(parseEducationState("not json"), freshEducationState);
assert.deepEqual(parseEducationState(""), freshEducationState);
assert.deepEqual(parseEducationState("   "), freshEducationState);
assert.deepEqual(parseEducationState(null), freshEducationState);
assert.deepEqual(parseEducationState(42), freshEducationState);
assert.deepEqual(
  parseEducationState(JSON.stringify({ ...validState, version: 2 })),
  freshEducationState
);
assert.deepEqual(
  parseEducationState(JSON.stringify({ version: EDUCATION_SCHEMA_VERSION })),
  freshEducationState
);
assert.deepEqual(
  parseEducationState(JSON.stringify({ ...validState, learners: "nope" })),
  freshEducationState
);
assert.deepEqual(
  parseEducationState(
    JSON.stringify({ ...validState, campuses: [{ ...validCampus, email: "x@y.z" }] })
  ),
  freshEducationState
);

const fallbackPolicy = {
  ...createDefaultEducationPolicy(),
  tutorMaxHintLevel: 1,
  progressRetentionDays: MIN_PROGRESS_RETENTION_DAYS
};
const customRecovery = parseEducationState("corrupt", fallbackPolicy);
assert.deepEqual(customRecovery.policy, fallbackPolicy);
assert.notEqual(customRecovery.policy, fallbackPolicy);
customRecovery.policy.tutorMaxHintLevel = MAX_HINT_LEVEL;
assert.equal(fallbackPolicy.tutorMaxHintLevel, 1);
assert.throws(
  () => parseEducationState("corrupt", { ...fallbackPolicy, tutorMaxHintLevel: 0 }),
  /Invalid education policy/
);

// ---- M3: strict now handling ----
assertFail(registerCampus(engineEmptyState, campusRequest, -1), "invalid-request", "negative campus now");
assertFail(registerCampus(engineEmptyState, campusRequest, null), "invalid-request", "null campus now");
assertFail(registerCampus(engineEmptyState, campusRequest, 1.5), "invalid-request", "fractional campus now");
assertOk(registerCampus(engineEmptyState, campusRequest, 0), "zero campus now");
assertOk(registerCampus(engineEmptyState, campusRequest), "undefined campus now");
assertFail(
  registerLearner(coursePublished.state, { ageBand: "primary" }, -1),
  "invalid-request",
  "negative learner now"
);
assertOk(registerLearner(coursePublished.state, { ageBand: "primary" }, 0), "zero learner now");
assertFail(
  enrollLearner(twoCourseState, { learnerId: "learner-0001", courseId: "course-0002" }, -1),
  "invalid-request",
  "negative enrollment now"
);
assertFail(
  recordLessonCompletion(
    enrolled.state,
    { learnerId: "learner-0001", courseId: "course-0001", lessonId: "lesson-0001-01" },
    -1
  ),
  "invalid-request",
  "negative completion now"
);
assertFail(
  setPrivateRecordsConsent(learnerRegistered.state, { learnerId: "learner-0001", consent: true }, -1),
  "invalid-request",
  "negative consent now"
);
assertFail(askSocraticQuestion(enrolled.state, socraticSession, -1), "invalid-request", "negative ask now");
assertFail(
  offerSocraticHint(
    questionAsked.state,
    questionAsked.session,
    { hintPrompt: "A hint with an invalid timestamp." },
    -1
  ),
  "invalid-request",
  "negative hint now"
);
assertOk(askSocraticQuestion(enrolled.state, socraticSession, 0), "zero ask now");

// ---- M3: strict query ids ----
assertFail(findCampus(campusRegistered.state, "campus-1"), "invalid-query");
assertFail(findCourse(coursePublished.state, "course-1"), "invalid-query");
assertFail(findLesson(coursePublished.state, "lesson-1-01"), "invalid-query");
assertFail(getLearnerProfile(enrolled.state, "learner-1"), "invalid-query");
assertFail(getEnrollment(enrolled.state, "learner-1", "course-0001"), "invalid-query");
assertFail(getEnrollment(enrolled.state, "learner-0001", "course-1"), "invalid-query");
assert.equal(isValidCampusId("campus-0001"), true);
assert.equal(isValidCampusId("campus-1"), false);
assert.equal(isValidCourseId("course-0001"), true);
assert.equal(isValidCourseId("course-1"), false);
assert.equal(isValidLessonId("lesson-0001-01"), true);
assert.equal(isValidLessonId("lesson-0001-1"), false);
assert.equal(isValidTutorTurnId("turn-0001"), true);
assert.equal(isValidTutorTurnId("turn-1"), false);
assert.equal(isValidFieldTripId("trip-0001"), true);
assert.equal(isValidFieldTripId("trip-1"), false);

// ---- M3: consent contract ----
assertFail(
  registerLearner(
    coursePublished.state,
    { ageBand: "primary", privateRecordsConsent: false, consentGrantedAtMs: 1_700_000_000_000 },
    1000
  ),
  "invalid-request",
  "contradictory consent timestamp"
);
assertFail(
  registerLearner(
    coursePublished.state,
    { ageBand: "primary", consentGrantedAtMs: 1_700_000_000_000 },
    1000
  ),
  "invalid-request",
  "consent timestamp without consent"
);
const explicitConsent = assertOk(
  registerLearner(
    coursePublished.state,
    { ageBand: "primary", privateRecordsConsent: true, consentGrantedAtMs: 1_600_000_000_000 },
    1_700_000_400_000
  ),
  "explicit consent timestamp"
);
assert.equal(explicitConsent.learner.consentGrantedAtMs, 1_600_000_000_000);
const reGranted = assertOk(
  setPrivateRecordsConsent(
    consentGranted.state,
    { learnerId: "learner-0001", consent: true },
    1_700_000_900_000
  ),
  "re-grant consent"
);
assert.equal(reGranted.learner.privateRecordsConsent, true);
assert.equal(reGranted.learner.consentGrantedAtMs, 1_700_000_700_000);
assert.equal(reGranted.learner.lastActiveAtMs, 1_700_000_900_000);
const reGrantedAfterRevoke = assertOk(
  setPrivateRecordsConsent(
    consentRevoked.state,
    { learnerId: "learner-0001", consent: true },
    1_700_001_000_000
  ),
  "grant after revoke"
);
assert.equal(reGrantedAfterRevoke.learner.consentGrantedAtMs, 1_700_001_000_000);

// ---- M3: boundary limits ----
const maxLessonsRequest = {
  ...courseRequest,
  lessons: Array.from({ length: MAX_LESSONS_PER_COURSE }, (_, index) => ({
    ...courseRequest.lessons[0],
    title: `Lesson ${index + 1}`
  }))
};
const maxLessonsCourse = assertOk(
  publishCourse(createEducationState(), maxLessonsRequest),
  "publish max lessons"
);
assert.equal(maxLessonsCourse.course.lessons.length, MAX_LESSONS_PER_COURSE);
assertFail(
  publishCourse(createEducationState(), {
    ...maxLessonsRequest,
    lessons: [...maxLessonsRequest.lessons, courseRequest.lessons[0]]
  }),
  "invalid-request",
  "too many lessons"
);

const fullCourseState = {
  ...createEducationState(),
  nextCourseNumber: MAX_COURSE_RECORDS + 1,
  courses: Array.from({ length: MAX_COURSE_RECORDS }, (_, index) => {
    const serial = String(index + 1).padStart(4, "0");
    return {
      ...validCourse,
      courseId: `course-${serial}`,
      lessons: [{ ...validLesson, lessonId: `lesson-${serial}-01` }]
    };
  })
};
assertFail(publishCourse(fullCourseState, courseRequest), "course-limit", "course record limit");

const fullLearnerState = {
  ...createEducationState(),
  nextLearnerNumber: MAX_LEARNER_RECORDS + 1,
  courses: [validCourse],
  nextCourseNumber: 2,
  learners: Array.from({ length: MAX_LEARNER_RECORDS }, (_, index) => ({
    ...validLearner,
    learnerId: `learner-${String(index + 1).padStart(4, "0")}`
  }))
};
assertFail(
  registerLearner(fullLearnerState, { ageBand: "primary" }, 1000),
  "learner-limit",
  "learner record limit"
);
assertFail(
  registerLearner(
    { ...coursePublished.state, nextLearnerNumber: MAX_LEARNER_ID_SERIAL + 1 },
    { ageBand: "primary" },
    1000
  ),
  "learner-limit",
  "learner id space"
);

const fullTurnState = {
  ...enrolled.state,
  nextTutorTurnNumber: MAX_TUTOR_TURN_RECORDS + 1,
  tutorTurns: Array.from({ length: MAX_TUTOR_TURN_RECORDS }, (_, index) => ({
    ...validTutorTurn,
    turnId: `turn-${String(index + 1).padStart(4, "0")}`
  }))
};
assertFail(
  askSocraticQuestion(fullTurnState, socraticSession, 1000),
  "tutor-turn-limit",
  "tutor turn record limit"
);

let capState = createEducationState();
for (let index = 1; index <= 3; index += 1) {
  capState = assertOk(
    publishCourse(capState, { ...courseRequest, title: `Course ${index}` }),
    `publish cap course ${index}`
  ).state;
}
capState = assertOk(registerLearner(capState, { ageBand: "primary" }, 1000), "register cap learner").state;
capState = { ...capState, policy: { ...capState.policy, maxEnrollmentsPerLearner: 2 } };
capState = assertOk(
  enrollLearner(capState, { learnerId: "learner-0001", courseId: "course-0001" }, 2000),
  "cap enroll 1"
).state;
capState = assertOk(
  enrollLearner(capState, { learnerId: "learner-0001", courseId: "course-0002" }, 3000),
  "cap enroll 2"
).state;
assertFail(
  enrollLearner(capState, { learnerId: "learner-0001", courseId: "course-0003" }, 4000),
  "enrollment-limit",
  "enrollment cap boundary"
);

const zeroLearner = assertOk(
  registerLearner(coursePublished.state, { ageBand: "primary" }, 0),
  "zero timestamp learner"
).state;
const zeroEnrolled = assertOk(
  enrollLearner(zeroLearner, { learnerId: "learner-0001", courseId: "course-0001" }, 0),
  "zero timestamp enrollment"
);
assert.equal(zeroEnrolled.enrollment.enrolledAtMs, 0);
assert.equal(zeroEnrolled.state.learners[0].lastActiveAtMs, 0);
assert.equal(hintSession.turnCount, 4);
assert.equal(hintSession.hintLevel, hintSession.maxHintLevel);

// ---- M3: localization hooks ----
assert.deepEqual([...EDUCATION_LOCALES], ["en", "he"]);
const englishEducation = createEducationLocaleAdapter("en");
const hebrewEducation = createEducationLocaleAdapter("he");
assert.ok(englishEducation);
assert.ok(hebrewEducation);
assert.equal(englishEducation.direction, "ltr");
assert.equal(hebrewEducation.direction, "rtl");
assert.equal(englishEducation.resolveCampusType("library"), "Library");
assert.equal(hebrewEducation.resolveCampusType("library"), "ספרייה");
assert.notEqual(
  hebrewEducation.resolveCampusType("library"),
  englishEducation.resolveCampusType("library")
);
for (const campusType of CAMPUS_TYPES) {
  assert.ok(englishEducation.resolveCampusType(campusType), `en campus type ${campusType}`);
  assert.ok(hebrewEducation.resolveCampusType(campusType), `he campus type ${campusType}`);
}
for (const masteryLevel of MASTERY_LEVELS) {
  assert.ok(englishEducation.resolveMasteryLevel(masteryLevel), `en mastery ${masteryLevel}`);
  assert.ok(hebrewEducation.resolveMasteryLevel(masteryLevel), `he mastery ${masteryLevel}`);
}
for (const ageBand of AGE_BANDS) {
  assert.ok(englishEducation.resolveAgeBand(ageBand), `en age band ${ageBand}`);
  assert.ok(hebrewEducation.resolveAgeBand(ageBand), `he age band ${ageBand}`);
}
for (const feature of ACCESSIBILITY_FEATURES) {
  assert.ok(
    englishEducation.resolveAccessibilityFeature(feature),
    `en accessibility feature ${feature}`
  );
  assert.ok(
    hebrewEducation.resolveAccessibilityFeature(feature),
    `he accessibility feature ${feature}`
  );
}
assert.equal(englishEducation.resolveCampusType("arena"), null);
assert.equal(englishEducation.resolveCampusType(42), null);
assert.equal(createEducationLocaleAdapter("fr"), null);
assert.equal(resolveEducationDirection("he"), "rtl");
assert.equal(resolveEducationDirection("en"), "ltr");
assert.equal(resolveEducationDirection("fr"), null);
assert.equal(resolveEducationCampusType("school"), "School");
assert.equal(resolveEducationCampusType("school", "he"), "בית ספר");
assert.equal(resolveEducationMasteryLevel("mastered", "he"), "שולט");
assert.equal(resolveEducationAgeBand("primary", "he"), "יסודי");
assert.equal(resolveEducationAccessibilityFeature("captions", "he"), "כתוביות");
englishEducation.campusTypeLabels.school = "Mutated";
assert.equal(createEducationLocaleAdapter("en").campusTypeLabels.school, "School");
assert.ok(CAMPUS_TYPES.includes("school"));
assert.ok(AGE_BANDS.includes("primary"));
assert.ok(MASTERY_LEVELS.includes("mastered"));
assert.ok(ACCESSIBILITY_FEATURES.includes("captions"));

// ---- M4: lifecycle adapter ----
assert.equal(EDUCATION_PILLAR_ID, "education");
assert.equal(EDUCATION_PILLAR_VERSION, 1);
assert.deepEqual([...EDUCATION_PILLAR_STATUSES], ["ready", "disposed"]);

const lifecyclePillarA = init();
assert.equal(lifecyclePillarA.id, "education");
assert.equal(lifecyclePillarA.version, 1);
assert.equal(lifecyclePillarA.status, "ready");
assert.equal(lifecyclePillarA.locale, "en");
assert.deepEqual(lifecyclePillarA.state, createEducationState());
const lifecyclePillarB = init();
assert.notEqual(lifecyclePillarA, lifecyclePillarB);
assert.notEqual(lifecyclePillarA.state, lifecyclePillarB.state);
assert.notEqual(lifecyclePillarA.state.policy, lifecyclePillarB.state.policy);
lifecyclePillarA.state.policy.tutorMaxHintLevel = 1;
assert.equal(lifecyclePillarB.state.policy.tutorMaxHintLevel, DEFAULT_TUTOR_MAX_HINT_LEVEL);
assert.equal(init({ locale: "he" }).locale, "he");

const lifecycleCustomPolicy = { ...createDefaultEducationPolicy(), tutorMaxHintLevel: 1 };
const lifecyclePolicyPillar = init({ policy: lifecycleCustomPolicy });
assert.deepEqual(lifecyclePolicyPillar.state.policy, lifecycleCustomPolicy);
assert.notEqual(lifecyclePolicyPillar.state.policy, lifecycleCustomPolicy);
lifecycleCustomPolicy.tutorMaxHintLevel = MAX_HINT_LEVEL;
assert.equal(lifecyclePolicyPillar.state.policy.tutorMaxHintLevel, 1);

const lifecycleSeededPillar = init({ state: validState, locale: "he" });
assert.deepEqual(lifecycleSeededPillar.state, validState);
assert.notEqual(lifecycleSeededPillar.state, validState);
assert.equal(lifecycleSeededPillar.locale, "he");
lifecycleSeededPillar.state.campuses[0].name = "Mutated";
assert.equal(validState.campuses[0].name, "Riverside Community School");

assert.throws(() => init(null), /options: expected a plain object/);
assert.throws(() => init({ extra: true }), /options.extra: unknown field/);
assert.throws(() => init({ locale: "fr" }), /options.locale/);
assert.throws(
  () => init({ policy: createDefaultEducationPolicy(), state: validState }),
  /either policy or state/
);
assert.throws(() => init({ state: { version: 1 } }), /Invalid education state/);
assert.throws(
  () => init({ policy: { ...createDefaultEducationPolicy(), tutorMaxHintLevel: 0 } }),
  /Invalid education policy/
);
assert.throws(
  () => init({ state: { ...validState, campuses: [{ ...validCampus, email: "x@y.z" }] } }),
  /raw PII/
);

// ---- M4: update events ----
let lifecyclePillar = init();
const lifecycleSnapshot = clone(lifecyclePillar);
const campusEvent = update(lifecyclePillar, {
  type: "register-campus",
  request: campusRequest,
  now: 1000
});
assert.equal(campusEvent.ok, true);
assert.equal(campusEvent.code, "campus-registered");
assert.equal(campusEvent.pillar.state.campuses.length, 1);
assert.equal(campusEvent.pillar.state.campuses[0].campusId, "campus-0001");
assert.notEqual(campusEvent.pillar, lifecyclePillar);
assert.notEqual(campusEvent.pillar.state, lifecyclePillar.state);
assert.deepEqual(lifecyclePillar, lifecycleSnapshot, "update must not mutate its input pillar");
lifecyclePillar = campusEvent.pillar;

const courseEvent = update(lifecyclePillar, { type: "publish-course", request: courseRequest });
assert.equal(courseEvent.ok, true);
assert.equal(courseEvent.code, "course-published");
assert.equal(courseEvent.pillar.state.courses[0].courseId, "course-0001");
lifecyclePillar = courseEvent.pillar;

const learnerEvent = update(lifecyclePillar, {
  type: "register-learner",
  request: { ageBand: "primary" },
  now: 2000
});
assert.equal(learnerEvent.ok, true);
assert.equal(learnerEvent.code, "learner-registered");
lifecyclePillar = learnerEvent.pillar;

const enrollEvent = update(lifecyclePillar, {
  type: "enroll-learner",
  request: { learnerId: "learner-0001", courseId: "course-0001" },
  now: 3000
});
assert.equal(enrollEvent.ok, true);
assert.equal(enrollEvent.code, "learner-enrolled");
lifecyclePillar = enrollEvent.pillar;

const completeEvent = update(lifecyclePillar, {
  type: "complete-lesson",
  request: {
    learnerId: "learner-0001",
    courseId: "course-0001",
    lessonId: "lesson-0001-01"
  },
  now: 4000
});
assert.equal(completeEvent.ok, true);
assert.equal(completeEvent.code, "lesson-completed");
assert.equal(completeEvent.enrollment.masteryLevel, "mastered");
lifecyclePillar = completeEvent.pillar;

const consentEvent = update(lifecyclePillar, {
  type: "set-consent",
  request: { learnerId: "learner-0001", consent: true },
  now: 5000
});
assert.equal(consentEvent.ok, true);
assert.equal(consentEvent.code, "consent-updated");
assert.equal(consentEvent.pillar.state.learners[0].privateRecordsConsent, true);
lifecyclePillar = consentEvent.pillar;

const startEvent = update(lifecyclePillar, {
  type: "start-socratic-session",
  request: { learnerId: "learner-0001", lessonId: "lesson-0001-01" }
});
assert.equal(startEvent.ok, true);
assert.equal(startEvent.code, "session-created");
assert.equal(startEvent.session.status, "active");
let lifecycleSession = startEvent.session;
assert.equal(lifecyclePillar.state.tutorTurns.length, 0);

const askSnapshot = clone(lifecycleSession);
const askEvent = update(lifecyclePillar, {
  type: "ask-socratic-question",
  session: lifecycleSession,
  now: 6000
});
assert.equal(askEvent.ok, true);
assert.equal(askEvent.code, "question-asked");
assert.equal(askEvent.turn.turnId, "turn-0001");
assert.equal(askEvent.turn.revealsAnswer, false);
assert.deepEqual(lifecycleSession, askSnapshot, "update must not mutate the caller session");
assert.equal(lifecyclePillar.state.tutorTurns.length, 0);
assert.equal(askEvent.pillar.state.tutorTurns.length, 1);
lifecyclePillar = askEvent.pillar;
lifecycleSession = askEvent.session;

const hintEvent = update(lifecyclePillar, {
  type: "offer-socratic-hint",
  session: lifecycleSession,
  request: { hintPrompt: "Think about the sun and the puddle." },
  now: 7000
});
assert.equal(hintEvent.ok, true);
assert.equal(hintEvent.code, "hint-offered");
assert.equal(hintEvent.session.hintLevel, 1);
lifecyclePillar = hintEvent.pillar;
lifecycleSession = hintEvent.session;

const advanceEvent = update(lifecyclePillar, {
  type: "advance-socratic-prompt",
  session: lifecycleSession
});
assert.equal(advanceEvent.ok, true);
assert.equal(advanceEvent.code, "prompt-advanced");
assert.equal(advanceEvent.session.promptIndex, 1);
assert.equal(advanceEvent.session.questionAsked, false);
lifecyclePillar = advanceEvent.pillar;
lifecycleSession = advanceEvent.session;

const secondAskEvent = update(lifecyclePillar, {
  type: "ask-socratic-question",
  session: lifecycleSession,
  now: 8000
});
assert.equal(secondAskEvent.ok, true);
const finalAdvanceEvent = update(secondAskEvent.pillar, {
  type: "advance-socratic-prompt",
  session: secondAskEvent.session
});
assert.equal(finalAdvanceEvent.ok, true);
assert.equal(finalAdvanceEvent.session.status, "completed");
lifecyclePillar = finalAdvanceEvent.pillar;

const localeEvent = update(lifecyclePillar, { type: "set-locale", locale: "he" });
assert.equal(localeEvent.ok, true);
assert.equal(localeEvent.code, "locale-updated");
assert.equal(localeEvent.pillar.locale, "he");
assert.equal(lifecyclePillar.locale, "en");
lifecyclePillar = localeEvent.pillar;
const hebrewPillarLocale = getEducationPillarLocale(lifecyclePillar);
assert.ok(hebrewPillarLocale);
assert.equal(hebrewPillarLocale.locale, "he");
assert.equal(hebrewPillarLocale.direction, "rtl");
assert.equal(hebrewPillarLocale.resolveCampusType("school"), "בית ספר");
const englishPillarLocale = getEducationPillarLocale(init());
assert.equal(englishPillarLocale.locale, "en");
assert.equal(englishPillarLocale.direction, "ltr");
assert.equal(getEducationPillarLocale({ locale: "fr" }), null);

// ---- M4: update failures and immutability ----
const failureSnapshot = clone(lifecyclePillar);
const unknownEvent = update(lifecyclePillar, { type: "teleport" });
assert.equal(unknownEvent.ok, false);
assert.equal(unknownEvent.code, "invalid-update");
assert.deepEqual(unknownEvent.pillar, lifecyclePillar);
const unknownKeyEvent = update(lifecyclePillar, {
  type: "register-campus",
  request: campusRequest,
  extra: true
});
assert.equal(unknownKeyEvent.code, "invalid-update");
assert.deepEqual(lifecyclePillar, failureSnapshot);
const badNowEvent = update(lifecyclePillar, {
  type: "register-campus",
  request: campusRequest,
  now: -1
});
assert.equal(badNowEvent.code, "invalid-update");
assert.deepEqual(lifecyclePillar, failureSnapshot);
const nullNowEvent = update(lifecyclePillar, {
  type: "register-campus",
  request: campusRequest,
  now: null
});
assert.equal(nullNowEvent.code, "invalid-update");
const zeroNowEvent = update(lifecyclePillar, {
  type: "register-campus",
  request: campusRequest,
  now: 0
});
assert.equal(zeroNowEvent.ok, true);
assert.equal(zeroNowEvent.pillar.state.campuses[1].createdAtMs, 0);
const engineFailure = update(lifecyclePillar, {
  type: "enroll-learner",
  request: { learnerId: "learner-0009", courseId: "course-0001" },
  now: 10_000
});
assert.equal(engineFailure.ok, false);
assert.equal(engineFailure.code, "unknown-learner");
assert.deepEqual(engineFailure.pillar, lifecyclePillar);
const badLocaleEvent = update(lifecyclePillar, { type: "set-locale", locale: "fr" });
assert.equal(badLocaleEvent.ok, false);
assert.equal(badLocaleEvent.code, "invalid-update");
assert.equal(update(lifecyclePillar, null).code, "invalid-update");
assert.equal(
  update({ ...lifecyclePillar, id: "moderation" }, { type: "set-locale", locale: "en" }).code,
  "invalid-pillar"
);
assert.equal(
  update({ ...lifecyclePillar, status: "paused" }, { type: "set-locale", locale: "en" }).code,
  "invalid-pillar"
);
assert.equal(
  update({ ...lifecyclePillar, state: null }, { type: "set-locale", locale: "en" }).code,
  "invalid-pillar"
);

// ---- M4: dispose ----
const pillarToDispose = zeroNowEvent.pillar;
const disposeSnapshot = clone(pillarToDispose);
const disposed = dispose(pillarToDispose);
assert.equal(disposed.ok, true);
assert.equal(disposed.code, "disposed");
assert.equal(disposed.pillar.status, "disposed");
assert.equal(disposed.pillar.state, null);
assert.deepEqual(pillarToDispose, disposeSnapshot, "dispose must not mutate its input");
const alreadyDisposed = dispose(disposed.pillar);
assert.equal(alreadyDisposed.ok, true);
assert.equal(alreadyDisposed.code, "already-disposed");
assert.equal(alreadyDisposed.pillar.status, "disposed");
const postDisposeUpdate = update(disposed.pillar, {
  type: "register-campus",
  request: campusRequest,
  now: 1000
});
assert.equal(postDisposeUpdate.ok, false);
assert.equal(postDisposeUpdate.code, "pillar-disposed");
assert.equal(postDisposeUpdate.pillar.status, "disposed");
assert.equal(dispose(null).ok, false);
assert.equal(dispose({ ...pillarToDispose, id: "moderation" }).code, "invalid-pillar");
