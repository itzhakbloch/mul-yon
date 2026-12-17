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
  MAX_CAMPUS_RECORDS,
  MAX_HINT_LEVEL,
  MAX_LESSON_MINUTES,
  MAX_LESSONS_PER_COURSE,
  MAX_MEDIA_REFERENCES_PER_LESSON,
  MAX_PROGRESS_RETENTION_DAYS,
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
  isValidLearnerId,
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
assert.equal(manifest.tests, "tests/pillar-education.test.mjs");
assert.deepEqual(manifest.lifecycle.exports, ["init", "update", "dispose"]);
assert.equal(manifest.state.isolated, true);
assert.equal(manifest.state.schemaVersion, EDUCATION_SCHEMA_VERSION);
assert.equal(manifest.status, "in-progress");
assert.deepEqual(manifest.milestones.map(milestone => milestone.id), ["M1", "M2", "M3", "M4"]);
assert.equal(manifest.milestones.find(milestone => milestone.id === "M1").status, "completed");
for (const milestoneId of ["M2", "M3", "M4"]) {
  assert.equal(manifest.milestones.find(milestone => milestone.id === milestoneId).status, "pending");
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
