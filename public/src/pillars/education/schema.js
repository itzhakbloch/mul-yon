// Pure education pillar schemas and validators (M1).
// Platform-neutral: no DOM, storage, network, or WebGL dependencies.
// Models living campuses and a Socratic curriculum engine: safe-zone venues
// with mandatory accessibility, rights-first media references, coarse
// age-appropriate courses, privacy-preserving learner progress, tutor turns
// that never reveal final answers, and clearly labeled field trips so reality
// and fiction never blur.

export const EDUCATION_SCHEMA_VERSION = 1;

export const MS_PER_MINUTE = 60 * 1000;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

export const CAMPUS_TYPES = Object.freeze([
  "school",
  "university",
  "library",
  "laboratory",
  "workshop",
  "study-hall"
]);

// Every campus, classroom, library, lab, and workshop is a protected
// Non-Combat Safe Zone.
export const CAMPUS_ZONE_TYPES = Object.freeze(["non-combat-safe-zone"]);

export const ACCESSIBILITY_FEATURES = Object.freeze([
  "captions",
  "screen-reader",
  "high-contrast",
  "sign-language",
  "audio-description"
]);

// Captions and screen-reader access are mandatory on every campus.
export const REQUIRED_CAMPUS_ACCESSIBILITY = Object.freeze(["captions", "screen-reader"]);

// Coarse bands only: the pillar never stores a birthdate.
export const AGE_BANDS = Object.freeze(["early-childhood", "primary", "middle", "teen", "adult"]);

export const SUBJECT_DOMAINS = Object.freeze([
  "mathematics",
  "science",
  "language",
  "history",
  "arts",
  "civics",
  "technology",
  "health"
]);

export const MASTERY_LEVELS = Object.freeze(["exploring", "developing", "secure", "mastered"]);

export const REALM_TYPES = Object.freeze(["era", "real-world", "fiction"]);
export const REALITY_LABELS = Object.freeze(["reconstruction", "documented", "imagined"]);
// Era trips are labeled reconstructions, real-world excursions are documented,
// and imagined places stay clearly fictional.
export const REALITY_LABEL_BY_REALM = Object.freeze({
  era: "reconstruction",
  "real-world": "documented",
  fiction: "imagined"
});

export const MEDIA_RIGHTS_STATUSES = Object.freeze(["approved", "pending", "denied", "revoked"]);

export const MIN_CAMPUS_CAPACITY = 1;
export const MAX_CAMPUS_CAPACITY = 500;
export const MIN_LESSON_MINUTES = 5;
export const MAX_LESSON_MINUTES = 240;
export const MIN_HINT_LEVEL = 0;
export const MAX_HINT_LEVEL = 5;
export const MIN_PROGRESS_RETENTION_DAYS = 30;
export const MAX_PROGRESS_RETENTION_DAYS = 3650;
export const DEFAULT_TUTOR_MAX_HINT_LEVEL = 3;
export const DEFAULT_PROGRESS_RETENTION_DAYS = 365;
export const DEFAULT_MAX_ENROLLMENTS_PER_LEARNER = 10;

export const MAX_CAMPUS_RECORDS = 100;
export const MAX_COURSE_RECORDS = 200;
export const MAX_LEARNER_RECORDS = 500;
export const MAX_TUTOR_TURN_RECORDS = 500;
export const MAX_LESSONS_PER_COURSE = 50;
export const MAX_ENROLLMENTS_PER_LEARNER = 20;
export const MAX_OBJECTIVES_PER_LESSON = 8;
export const MAX_SOCRATIC_PROMPTS_PER_LESSON = 12;
export const MAX_MEDIA_REFERENCES_PER_LESSON = 8;
export const MAX_CAPTION_TRACKS_PER_MEDIA = 8;
export const MAX_LANGUAGES_PER_CAMPUS = 8;

// Largest id serial allowed by the id patterns (4-12 digits).
export const MAX_CAMPUS_ID_SERIAL = 999999999999;
export const MAX_COURSE_ID_SERIAL = 999999999999;
export const MAX_LEARNER_ID_SERIAL = 999999999999;
export const MAX_TUTOR_TURN_ID_SERIAL = 999999999999;

export const MIN_NAME_CHARS = 3;
export const MAX_NAME_CHARS = 80;
export const MIN_SUMMARY_CHARS = 10;
export const MAX_SUMMARY_CHARS = 500;
export const MIN_OBJECTIVE_CHARS = 5;
export const MAX_OBJECTIVE_CHARS = 200;
export const MIN_SOCRATIC_PROMPT_CHARS = 10;
export const MAX_SOCRATIC_PROMPT_CHARS = 300;
export const MIN_TUTOR_PROMPT_CHARS = 10;
export const MAX_TUTOR_PROMPT_CHARS = 500;
export const MIN_GOAL_CHARS = 10;
export const MAX_GOAL_CHARS = 300;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LOCALE_PATTERN = /^[a-z]{2}(?:-[A-Za-z0-9]{2,8})*$/;
const CAMPUS_ID_PATTERN = /^campus-[0-9]{4,12}$/;
const COURSE_ID_PATTERN = /^course-[0-9]{4,12}$/;
const LESSON_ID_PATTERN = /^lesson-[0-9]{4,12}-[0-9]{2}$/;
const LEARNER_ID_PATTERN = /^learner-[0-9]{4,12}$/;
const TUTOR_TURN_ID_PATTERN = /^turn-[0-9]{4,12}$/;
const FIELD_TRIP_ID_PATTERN = /^trip-[0-9]{4,12}$/;

const POLICY_KEYS = new Set(["version", "tutorMaxHintLevel", "progressRetentionDays", "maxEnrollmentsPerLearner"]);
const CAMPUS_KEYS = new Set([
  "version",
  "campusId",
  "name",
  "campusType",
  "zoneType",
  "educatorId",
  "educatorDisplayName",
  "accessibilityFeatures",
  "captionLanguages",
  "capacity",
  "createdAtMs"
]);
const COURSE_KEYS = new Set(["version", "courseId", "title", "subject", "language", "ageBands", "summary", "lessons"]);
const LESSON_KEYS = new Set([
  "version",
  "lessonId",
  "title",
  "objectives",
  "socraticPrompts",
  "estimatedMinutes",
  "mediaReferences"
]);
const MEDIA_REFERENCE_KEYS = new Set(["mediaId", "rightsId", "rightsStatus", "locale", "hasAudio", "captionTrackIds"]);
const LEARNER_KEYS = new Set([
  "version",
  "learnerId",
  "ageBand",
  "privateRecordsConsent",
  "consentGrantedAtMs",
  "enrollments",
  "lastActiveAtMs"
]);
const ENROLLMENT_KEYS = new Set(["courseId", "enrolledAtMs", "completedLessonIds", "masteryLevel"]);
const TUTOR_TURN_KEYS = new Set(["version", "turnId", "learnerId", "lessonId", "hintLevel", "prompt", "revealsAnswer", "createdAtMs"]);
const FIELD_TRIP_KEYS = new Set([
  "version",
  "fieldTripId",
  "title",
  "realmType",
  "realityLabel",
  "destinationWorldId",
  "ageBands",
  "educationalGoal"
]);
const STATE_KEYS = new Set([
  "version",
  "policy",
  "nextCampusNumber",
  "nextCourseNumber",
  "nextLearnerNumber",
  "nextTutorTurnNumber",
  "campuses",
  "courses",
  "learners",
  "tutorTurns"
]);

// Raw PII / biometric / private-record field names are never accepted on
// campuses, courses, learners, tutor turns, or field trips. Progress is
// privacy-preserving: pseudonymous ids and coarse age bands only.
export const RAW_PII_FIELD_NAMES = new Set([
  "biometricData",
  "biometric",
  "rawPii",
  "pii",
  "email",
  "phone",
  "address",
  "fullName",
  "realName",
  "firstName",
  "lastName",
  "dateOfBirth",
  "birthDate",
  "governmentId",
  "socialId",
  "irisImage",
  "rawIris",
  "irisCode",
  "biometricSample",
  "photo",
  "guardianName",
  "studentRecord",
  "medicalRecord",
  "transcript",
  "testScores"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPrintableText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function isKebabId(value, maxLength = 48) {
  return typeof value === "string" && value.length <= maxLength && ID_PATTERN.test(value);
}

function isLocale(value) {
  return typeof value === "string" && LOCALE_PATTERN.test(value);
}

function isMember(list, value) {
  return typeof value === "string" && list.includes(value);
}

// Ids are queried by engines and UI helpers too, so expose the checks
// instead of duplicating the patterns outside this module.
function matchesIdPattern(value, pattern) {
  return typeof value === "string" && pattern.test(value);
}

export function isValidLearnerId(value) {
  return matchesIdPattern(value, LEARNER_ID_PATTERN);
}

export function isValidCampusId(value) {
  return matchesIdPattern(value, CAMPUS_ID_PATTERN);
}

export function isValidCourseId(value) {
  return matchesIdPattern(value, COURSE_ID_PATTERN);
}

export function isValidLessonId(value) {
  return matchesIdPattern(value, LESSON_ID_PATTERN);
}

export function isValidTutorTurnId(value) {
  return matchesIdPattern(value, TUTOR_TURN_ID_PATTERN);
}

export function isValidFieldTripId(value) {
  return matchesIdPattern(value, FIELD_TRIP_ID_PATTERN);
}

function checkKeys(value, allowed, label, errors, optionalKeys = new Set()) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (!(key in value) && !optionalKeys.has(key)) errors.push(`${label}.${key}: missing field`);
  }
}

// Collects paths (e.g. "email", "learners[0].guardianName") of raw PII /
// biometric / private-record field names anywhere inside a value.
export function findRawPiiFields(value) {
  const found = [];
  const visit = (node, path) => {
    if (Array.isArray(node)) {
      for (let index = 0; index < node.length; index += 1) visit(node[index], `${path}[${index}]`);
      return;
    }
    if (!isPlainObject(node)) return;
    for (const key of Object.keys(node)) {
      if (RAW_PII_FIELD_NAMES.has(key)) {
        found.push(path ? `${path}.${key}` : key);
      } else {
        visit(node[key], path ? `${path}.${key}` : key);
      }
    }
  };
  visit(value, "");
  return found;
}

function appendRawPiiErrors(value, label, errors) {
  if (!isPlainObject(value)) return;
  for (const field of findRawPiiFields(value)) {
    errors.push(`${label}.${field}: raw PII/private records are not allowed`);
  }
}

function appendEnumListErrors(value, allowed, label, errors, { min = 1, max = allowed.length } = {}) {
  if (!Array.isArray(value)) {
    errors.push(`${label}: expected an array`);
    return;
  }
  if (value.length < min || value.length > max) {
    errors.push(`${label}: expected ${min}-${max} entries`);
  }
  const seen = new Set();
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (!isMember(allowed, entry)) {
      errors.push(`${label}[${index}]: expected one of ${allowed.join(", ")}`);
    } else if (seen.has(entry)) {
      errors.push(`${label}[${index}]: duplicate "${entry}"`);
    } else {
      seen.add(entry);
    }
  }
}

function appendLocaleListErrors(value, label, errors, { min = 1, max = MAX_LANGUAGES_PER_CAMPUS } = {}) {
  if (!Array.isArray(value)) {
    errors.push(`${label}: expected an array`);
    return;
  }
  if (value.length < min || value.length > max) {
    errors.push(`${label}: expected ${min}-${max} entries`);
  }
  const seen = new Set();
  for (let index = 0; index < value.length; index += 1) {
    const locale = value[index];
    if (!isLocale(locale)) {
      errors.push(`${label}[${index}]: expected a locale such as en or he`);
    } else if (seen.has(locale)) {
      errors.push(`${label}[${index}]: duplicate locale "${locale}"`);
    } else {
      seen.add(locale);
    }
  }
}

function appendTextListErrors(value, minChars, maxChars, maxEntries, label, errors) {
  if (!Array.isArray(value)) {
    errors.push(`${label}: expected an array`);
    return;
  }
  if (value.length < 1 || value.length > maxEntries) {
    errors.push(`${label}: expected 1-${maxEntries} entries`);
  }
  const seen = new Set();
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (!isPrintableText(entry, minChars, maxChars)) {
      errors.push(`${label}[${index}]: expected ${minChars}-${maxChars} printable characters`);
    } else if (seen.has(entry)) {
      errors.push(`${label}[${index}]: duplicate entry`);
    } else {
      seen.add(entry);
    }
  }
}

// ---- Policy ----

export function createDefaultEducationPolicy() {
  return {
    version: EDUCATION_SCHEMA_VERSION,
    tutorMaxHintLevel: DEFAULT_TUTOR_MAX_HINT_LEVEL,
    progressRetentionDays: DEFAULT_PROGRESS_RETENTION_DAYS,
    maxEnrollmentsPerLearner: DEFAULT_MAX_ENROLLMENTS_PER_LEARNER
  };
}

export function validateEducationPolicy(policy) {
  const errors = [];
  if (!isPlainObject(policy)) return ["policy: expected a plain object"];
  checkKeys(policy, POLICY_KEYS, "policy", errors);
  if (policy.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`policy.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  if (
    !Number.isInteger(policy.tutorMaxHintLevel) ||
    policy.tutorMaxHintLevel < 1 ||
    policy.tutorMaxHintLevel > MAX_HINT_LEVEL
  ) {
    errors.push(`policy.tutorMaxHintLevel: expected an integer from 1 to ${MAX_HINT_LEVEL}`);
  }
  if (
    !Number.isInteger(policy.progressRetentionDays) ||
    policy.progressRetentionDays < MIN_PROGRESS_RETENTION_DAYS ||
    policy.progressRetentionDays > MAX_PROGRESS_RETENTION_DAYS
  ) {
    errors.push(`policy.progressRetentionDays: expected an integer from ${MIN_PROGRESS_RETENTION_DAYS} to ${MAX_PROGRESS_RETENTION_DAYS}`);
  }
  if (
    !Number.isInteger(policy.maxEnrollmentsPerLearner) ||
    policy.maxEnrollmentsPerLearner < 1 ||
    policy.maxEnrollmentsPerLearner > MAX_ENROLLMENTS_PER_LEARNER
  ) {
    errors.push(`policy.maxEnrollmentsPerLearner: expected an integer from 1 to ${MAX_ENROLLMENTS_PER_LEARNER}`);
  }
  return errors;
}

// ---- Campus ----

function appendCampusErrors(campus, label, errors) {
  if (!isPlainObject(campus)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(campus, CAMPUS_KEYS, label, errors);
  appendRawPiiErrors(campus, label, errors);
  if (campus.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  if (typeof campus.campusId !== "string" || !CAMPUS_ID_PATTERN.test(campus.campusId)) {
    errors.push(`${label}.campusId: expected an id such as campus-0001`);
  }
  if (!isPrintableText(campus.name, MIN_NAME_CHARS, MAX_NAME_CHARS)) {
    errors.push(`${label}.name: expected ${MIN_NAME_CHARS}-${MAX_NAME_CHARS} printable characters`);
  }
  if (!isMember(CAMPUS_TYPES, campus.campusType)) {
    errors.push(`${label}.campusType: expected one of ${CAMPUS_TYPES.join(", ")}`);
  }
  if (!isMember(CAMPUS_ZONE_TYPES, campus.zoneType)) {
    errors.push(`${label}.zoneType: expected one of ${CAMPUS_ZONE_TYPES.join(", ")} (campuses are protected Non-Combat Safe Zones)`);
  }
  if (!isKebabId(campus.educatorId, 48)) {
    errors.push(`${label}.educatorId: expected a kebab-case identifier of at most 48 characters`);
  }
  if (!isPrintableText(campus.educatorDisplayName, 2, MAX_NAME_CHARS)) {
    errors.push(`${label}.educatorDisplayName: expected 2-${MAX_NAME_CHARS} printable characters`);
  }
  appendEnumListErrors(campus.accessibilityFeatures, ACCESSIBILITY_FEATURES, `${label}.accessibilityFeatures`, errors, {
    min: REQUIRED_CAMPUS_ACCESSIBILITY.length
  });
  if (Array.isArray(campus.accessibilityFeatures)) {
    for (const feature of REQUIRED_CAMPUS_ACCESSIBILITY) {
      if (!campus.accessibilityFeatures.includes(feature)) {
        errors.push(`${label}.accessibilityFeatures: "${feature}" is required for every campus`);
      }
    }
  }
  appendLocaleListErrors(campus.captionLanguages, `${label}.captionLanguages`, errors);
  if (
    !Number.isInteger(campus.capacity) ||
    campus.capacity < MIN_CAMPUS_CAPACITY ||
    campus.capacity > MAX_CAMPUS_CAPACITY
  ) {
    errors.push(`${label}.capacity: expected an integer from ${MIN_CAMPUS_CAPACITY} to ${MAX_CAMPUS_CAPACITY}`);
  }
  if (!isTimestamp(campus.createdAtMs)) {
    errors.push(`${label}.createdAtMs: expected a non-negative integer`);
  }
}

export function validateCampus(campus) {
  const errors = [];
  appendCampusErrors(campus, "campus", errors);
  return errors;
}

// ---- Lesson media references ----

function appendMediaReferenceErrors(reference, label, errors) {
  if (!isPlainObject(reference)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(reference, MEDIA_REFERENCE_KEYS, label, errors);
  appendRawPiiErrors(reference, label, errors);
  if (!isKebabId(reference.mediaId, 64)) {
    errors.push(`${label}.mediaId: expected a kebab-case identifier of at most 64 characters`);
  }
  if (!isKebabId(reference.rightsId, 64)) {
    errors.push(`${label}.rightsId: expected a kebab-case identifier of at most 64 characters`);
  }
  if (!isMember(MEDIA_RIGHTS_STATUSES, reference.rightsStatus)) {
    errors.push(`${label}.rightsStatus: expected one of ${MEDIA_RIGHTS_STATUSES.join(", ")}`);
  } else if (reference.rightsStatus !== "approved") {
    // Rights-first: media may only be attached once its rights are approved.
    errors.push(`${label}.rightsStatus: media must have approved rights before it can be used in a lesson`);
  }
  if (!isLocale(reference.locale)) {
    errors.push(`${label}.locale: expected a locale such as en or he`);
  }
  if (typeof reference.hasAudio !== "boolean") {
    errors.push(`${label}.hasAudio: expected a boolean`);
  }
  if (!Array.isArray(reference.captionTrackIds)) {
    errors.push(`${label}.captionTrackIds: expected an array`);
    return;
  }
  if (reference.captionTrackIds.length > MAX_CAPTION_TRACKS_PER_MEDIA) {
    errors.push(`${label}.captionTrackIds: at most ${MAX_CAPTION_TRACKS_PER_MEDIA} tracks are allowed`);
  }
  const seen = new Set();
  for (let index = 0; index < reference.captionTrackIds.length; index += 1) {
    const trackId = reference.captionTrackIds[index];
    if (!isKebabId(trackId, 64)) {
      errors.push(`${label}.captionTrackIds[${index}]: expected a kebab-case identifier of at most 64 characters`);
    } else if (seen.has(trackId)) {
      errors.push(`${label}.captionTrackIds[${index}]: duplicate track "${trackId}"`);
    } else {
      seen.add(trackId);
    }
  }
  if (reference.hasAudio === true && reference.captionTrackIds.length === 0) {
    errors.push(`${label}.captionTrackIds: captioned tracks are required when media has audio`);
  }
}

export function validateMediaReference(reference) {
  const errors = [];
  appendMediaReferenceErrors(reference, "mediaReference", errors);
  return errors;
}

// ---- Lesson ----

function appendLessonErrors(lesson, label, errors) {
  if (!isPlainObject(lesson)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(lesson, LESSON_KEYS, label, errors);
  appendRawPiiErrors(lesson, label, errors);
  if (lesson.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  if (typeof lesson.lessonId !== "string" || !LESSON_ID_PATTERN.test(lesson.lessonId)) {
    errors.push(`${label}.lessonId: expected an id such as lesson-0001-01`);
  }
  if (!isPrintableText(lesson.title, MIN_NAME_CHARS, 120)) {
    errors.push(`${label}.title: expected ${MIN_NAME_CHARS}-120 printable characters`);
  }
  appendTextListErrors(lesson.objectives, MIN_OBJECTIVE_CHARS, MAX_OBJECTIVE_CHARS, MAX_OBJECTIVES_PER_LESSON, `${label}.objectives`, errors);
  appendTextListErrors(
    lesson.socraticPrompts,
    MIN_SOCRATIC_PROMPT_CHARS,
    MAX_SOCRATIC_PROMPT_CHARS,
    MAX_SOCRATIC_PROMPTS_PER_LESSON,
    `${label}.socraticPrompts`,
    errors
  );
  if (
    !Number.isInteger(lesson.estimatedMinutes) ||
    lesson.estimatedMinutes < MIN_LESSON_MINUTES ||
    lesson.estimatedMinutes > MAX_LESSON_MINUTES
  ) {
    errors.push(`${label}.estimatedMinutes: expected an integer from ${MIN_LESSON_MINUTES} to ${MAX_LESSON_MINUTES}`);
  }
  if (!Array.isArray(lesson.mediaReferences)) {
    errors.push(`${label}.mediaReferences: expected an array`);
    return;
  }
  if (lesson.mediaReferences.length > MAX_MEDIA_REFERENCES_PER_LESSON) {
    errors.push(`${label}.mediaReferences: at most ${MAX_MEDIA_REFERENCES_PER_LESSON} references are allowed`);
  }
  const seenMedia = new Set();
  for (let index = 0; index < lesson.mediaReferences.length; index += 1) {
    const reference = lesson.mediaReferences[index];
    const referenceLabel = `${label}.mediaReferences[${index}]`;
    appendMediaReferenceErrors(reference, referenceLabel, errors);
    if (isPlainObject(reference) && typeof reference.mediaId === "string") {
      if (seenMedia.has(reference.mediaId)) {
        errors.push(`${referenceLabel}.mediaId: duplicate media "${reference.mediaId}"`);
      } else {
        seenMedia.add(reference.mediaId);
      }
    }
  }
}

export function validateLesson(lesson) {
  const errors = [];
  appendLessonErrors(lesson, "lesson", errors);
  return errors;
}

// ---- Course ----

function appendCourseErrors(course, label, errors) {
  if (!isPlainObject(course)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(course, COURSE_KEYS, label, errors);
  appendRawPiiErrors(course, label, errors);
  if (course.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  if (typeof course.courseId !== "string" || !COURSE_ID_PATTERN.test(course.courseId)) {
    errors.push(`${label}.courseId: expected an id such as course-0001`);
  }
  if (!isPrintableText(course.title, MIN_NAME_CHARS, 120)) {
    errors.push(`${label}.title: expected ${MIN_NAME_CHARS}-120 printable characters`);
  }
  if (!isMember(SUBJECT_DOMAINS, course.subject)) {
    errors.push(`${label}.subject: expected one of ${SUBJECT_DOMAINS.join(", ")}`);
  }
  if (!isLocale(course.language)) {
    errors.push(`${label}.language: expected a locale such as en or he`);
  }
  appendEnumListErrors(course.ageBands, AGE_BANDS, `${label}.ageBands`, errors);
  if (!isPrintableText(course.summary, MIN_SUMMARY_CHARS, MAX_SUMMARY_CHARS)) {
    errors.push(`${label}.summary: expected ${MIN_SUMMARY_CHARS}-${MAX_SUMMARY_CHARS} printable characters`);
  }
  if (!Array.isArray(course.lessons)) {
    errors.push(`${label}.lessons: expected an array`);
    return;
  }
  if (course.lessons.length < 1 || course.lessons.length > MAX_LESSONS_PER_COURSE) {
    errors.push(`${label}.lessons: expected 1-${MAX_LESSONS_PER_COURSE} lessons`);
  }
  const courseSerial =
    typeof course.courseId === "string" && COURSE_ID_PATTERN.test(course.courseId)
      ? course.courseId.slice("course-".length)
      : null;
  const seenLessonIds = new Set();
  for (let index = 0; index < course.lessons.length; index += 1) {
    const lesson = course.lessons[index];
    const lessonLabel = `${label}.lessons[${index}]`;
    appendLessonErrors(lesson, lessonLabel, errors);
    if (!isPlainObject(lesson) || typeof lesson.lessonId !== "string" || !LESSON_ID_PATTERN.test(lesson.lessonId)) {
      continue;
    }
    if (courseSerial !== null && !lesson.lessonId.startsWith(`lesson-${courseSerial}-`)) {
      errors.push(`${lessonLabel}.lessonId: must be scoped to its course as lesson-${courseSerial}-NN`);
    }
    if (seenLessonIds.has(lesson.lessonId)) {
      errors.push(`${lessonLabel}.lessonId: duplicate lesson "${lesson.lessonId}"`);
    } else {
      seenLessonIds.add(lesson.lessonId);
    }
  }
}

export function validateCourse(course) {
  const errors = [];
  appendCourseErrors(course, "course", errors);
  return errors;
}

// ---- Learner progress ----

function appendLearnerErrors(learner, policy, label, errors) {
  if (!isPlainObject(learner)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(learner, LEARNER_KEYS, label, errors);
  appendRawPiiErrors(learner, label, errors);
  if (learner.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  if (!isValidLearnerId(learner.learnerId)) {
    errors.push(`${label}.learnerId: expected an id such as learner-0001`);
  }
  if (!isMember(AGE_BANDS, learner.ageBand)) {
    errors.push(`${label}.ageBand: expected one of ${AGE_BANDS.join(", ")}`);
  }
  if (typeof learner.privateRecordsConsent !== "boolean") {
    errors.push(`${label}.privateRecordsConsent: expected a boolean`);
  }
  if (learner.privateRecordsConsent === true) {
    if (!isTimestamp(learner.consentGrantedAtMs)) {
      errors.push(`${label}.consentGrantedAtMs: consent requires a grant timestamp`);
    }
  } else if (learner.privateRecordsConsent === false && learner.consentGrantedAtMs !== null) {
    errors.push(`${label}.consentGrantedAtMs: must be null without consent`);
  }
  const lastActiveValid = isTimestamp(learner.lastActiveAtMs);
  if (!lastActiveValid) {
    errors.push(`${label}.lastActiveAtMs: expected a non-negative integer`);
  }
  if (!Array.isArray(learner.enrollments)) {
    errors.push(`${label}.enrollments: expected an array`);
    return;
  }
  const maxEnrollments =
    policy && Number.isInteger(policy.maxEnrollmentsPerLearner)
      ? policy.maxEnrollmentsPerLearner
      : MAX_ENROLLMENTS_PER_LEARNER;
  if (learner.enrollments.length > maxEnrollments) {
    errors.push(`${label}.enrollments: at most ${maxEnrollments} enrollments are allowed`);
  }
  const seenCourses = new Set();
  for (let index = 0; index < learner.enrollments.length; index += 1) {
    const enrollment = learner.enrollments[index];
    const enrollmentLabel = `${label}.enrollments[${index}]`;
    if (!isPlainObject(enrollment)) {
      errors.push(`${enrollmentLabel}: expected a plain object`);
      continue;
    }
    checkKeys(enrollment, ENROLLMENT_KEYS, enrollmentLabel, errors);
    if (typeof enrollment.courseId !== "string" || !COURSE_ID_PATTERN.test(enrollment.courseId)) {
      errors.push(`${enrollmentLabel}.courseId: expected an id such as course-0001`);
    } else if (seenCourses.has(enrollment.courseId)) {
      errors.push(`${enrollmentLabel}.courseId: duplicate enrollment "${enrollment.courseId}"`);
    } else {
      seenCourses.add(enrollment.courseId);
    }
    const enrolledValid = isTimestamp(enrollment.enrolledAtMs);
    if (!enrolledValid) {
      errors.push(`${enrollmentLabel}.enrolledAtMs: expected a non-negative integer`);
    } else if (lastActiveValid && enrollment.enrolledAtMs > learner.lastActiveAtMs) {
      errors.push(`${enrollmentLabel}.enrolledAtMs: must not be after lastActiveAtMs`);
    }
    if (!Array.isArray(enrollment.completedLessonIds)) {
      errors.push(`${enrollmentLabel}.completedLessonIds: expected an array`);
    } else {
      const seenLessons = new Set();
      for (let lessonIndex = 0; lessonIndex < enrollment.completedLessonIds.length; lessonIndex += 1) {
        const lessonId = enrollment.completedLessonIds[lessonIndex];
        if (typeof lessonId !== "string" || !LESSON_ID_PATTERN.test(lessonId)) {
          errors.push(`${enrollmentLabel}.completedLessonIds[${lessonIndex}]: expected an id such as lesson-0001-01`);
        } else if (seenLessons.has(lessonId)) {
          errors.push(`${enrollmentLabel}.completedLessonIds[${lessonIndex}]: duplicate lesson "${lessonId}"`);
        } else {
          seenLessons.add(lessonId);
        }
      }
    }
    if (!isMember(MASTERY_LEVELS, enrollment.masteryLevel)) {
      errors.push(`${enrollmentLabel}.masteryLevel: expected one of ${MASTERY_LEVELS.join(", ")}`);
    }
  }
}

export function validateLearnerProgress(learner, policy = createDefaultEducationPolicy()) {
  const policyErrors = validateEducationPolicy(policy);
  if (policyErrors.length) return policyErrors;
  const errors = [];
  appendLearnerErrors(learner, policy, "learner", errors);
  return errors;
}

// ---- Socratic tutor turns ----

function appendTutorTurnErrors(turn, policy, label, errors) {
  if (!isPlainObject(turn)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(turn, TUTOR_TURN_KEYS, label, errors);
  appendRawPiiErrors(turn, label, errors);
  if (turn.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  if (typeof turn.turnId !== "string" || !TUTOR_TURN_ID_PATTERN.test(turn.turnId)) {
    errors.push(`${label}.turnId: expected an id such as turn-0001`);
  }
  if (!isValidLearnerId(turn.learnerId)) {
    errors.push(`${label}.learnerId: expected an id such as learner-0001`);
  }
  if (typeof turn.lessonId !== "string" || !LESSON_ID_PATTERN.test(turn.lessonId)) {
    errors.push(`${label}.lessonId: expected an id such as lesson-0001-01`);
  }
  const maxHint =
    policy && Number.isInteger(policy.tutorMaxHintLevel) ? policy.tutorMaxHintLevel : MAX_HINT_LEVEL;
  if (!Number.isInteger(turn.hintLevel) || turn.hintLevel < MIN_HINT_LEVEL || turn.hintLevel > maxHint) {
    errors.push(`${label}.hintLevel: expected an integer from ${MIN_HINT_LEVEL} to ${maxHint}`);
  }
  if (!isPrintableText(turn.prompt, MIN_TUTOR_PROMPT_CHARS, MAX_TUTOR_PROMPT_CHARS)) {
    errors.push(`${label}.prompt: expected ${MIN_TUTOR_PROMPT_CHARS}-${MAX_TUTOR_PROMPT_CHARS} printable characters`);
  }
  // Socratic tutors guide with questions and hints; they never hand over the
  // final answer or do the learner's work.
  if (turn.revealsAnswer !== false) {
    errors.push(`${label}.revealsAnswer: Socratic tutors must never reveal the final answer (expected false)`);
  }
  if (!isTimestamp(turn.createdAtMs)) {
    errors.push(`${label}.createdAtMs: expected a non-negative integer`);
  }
}

export function validateTutorTurn(turn, policy = createDefaultEducationPolicy()) {
  const policyErrors = validateEducationPolicy(policy);
  if (policyErrors.length) return policyErrors;
  const errors = [];
  appendTutorTurnErrors(turn, policy, "tutorTurn", errors);
  return errors;
}

// ---- Field trips ----

function appendFieldTripErrors(trip, label, errors) {
  if (!isPlainObject(trip)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(trip, FIELD_TRIP_KEYS, label, errors);
  appendRawPiiErrors(trip, label, errors);
  if (trip.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  if (typeof trip.fieldTripId !== "string" || !FIELD_TRIP_ID_PATTERN.test(trip.fieldTripId)) {
    errors.push(`${label}.fieldTripId: expected an id such as trip-0001`);
  }
  if (!isPrintableText(trip.title, MIN_NAME_CHARS, 120)) {
    errors.push(`${label}.title: expected ${MIN_NAME_CHARS}-120 printable characters`);
  }
  const realmValid = isMember(REALM_TYPES, trip.realmType);
  if (!realmValid) {
    errors.push(`${label}.realmType: expected one of ${REALM_TYPES.join(", ")}`);
  }
  const labelValid = isMember(REALITY_LABELS, trip.realityLabel);
  if (!labelValid) {
    errors.push(`${label}.realityLabel: expected one of ${REALITY_LABELS.join(", ")}`);
  } else if (realmValid) {
    const expected = REALITY_LABEL_BY_REALM[trip.realmType];
    if (trip.realityLabel !== expected) {
      errors.push(`${label}.realityLabel: ${trip.realmType} trips must be labeled "${expected}" so reality and fiction never blur`);
    }
  }
  if (!isKebabId(trip.destinationWorldId, 64)) {
    errors.push(`${label}.destinationWorldId: expected a kebab-case identifier of at most 64 characters`);
  }
  appendEnumListErrors(trip.ageBands, AGE_BANDS, `${label}.ageBands`, errors);
  if (!isPrintableText(trip.educationalGoal, MIN_GOAL_CHARS, MAX_GOAL_CHARS)) {
    errors.push(`${label}.educationalGoal: expected ${MIN_GOAL_CHARS}-${MAX_GOAL_CHARS} printable characters`);
  }
}

export function validateFieldTrip(trip) {
  const errors = [];
  appendFieldTripErrors(trip, "fieldTrip", errors);
  return errors;
}

// ---- State ----

export function createEducationState(policy = createDefaultEducationPolicy()) {
  const policyErrors = validateEducationPolicy(policy);
  if (policyErrors.length) {
    throw new Error(`Invalid education policy: ${policyErrors.join("; ")}`);
  }
  return {
    version: EDUCATION_SCHEMA_VERSION,
    policy: structuredClone(policy),
    nextCampusNumber: 1,
    nextCourseNumber: 1,
    nextLearnerNumber: 1,
    nextTutorTurnNumber: 1,
    campuses: [],
    courses: [],
    learners: [],
    tutorTurns: []
  };
}

function appendSerialErrors(entries, field, prefix, nextNumber, nextValid, label, errors) {
  if (!nextValid) return;
  for (const { record, label: recordLabel } of entries) {
    if (typeof record[field] !== "string") continue;
    const serial = Number(record[field].slice(prefix.length));
    if (Number.isInteger(serial) && serial >= nextNumber) {
      errors.push(`${recordLabel}.${field}: serial must be below ${label}`);
    }
  }
}

export function validateEducationState(state) {
  const errors = [];
  if (!isPlainObject(state)) return ["state: expected a plain object"];
  checkKeys(state, STATE_KEYS, "state", errors);
  if (state.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`state.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  const policyErrors = validateEducationPolicy(state.policy);
  errors.push(...policyErrors);
  const policyValid = policyErrors.length === 0;
  const nextCampusValid =
    Number.isInteger(state.nextCampusNumber) &&
    state.nextCampusNumber >= 1 &&
    state.nextCampusNumber <= MAX_CAMPUS_ID_SERIAL + 1;
  if (!nextCampusValid) {
    errors.push(`state.nextCampusNumber: expected an integer from 1 to ${MAX_CAMPUS_ID_SERIAL + 1}`);
  }
  const nextCourseValid =
    Number.isInteger(state.nextCourseNumber) &&
    state.nextCourseNumber >= 1 &&
    state.nextCourseNumber <= MAX_COURSE_ID_SERIAL + 1;
  if (!nextCourseValid) {
    errors.push(`state.nextCourseNumber: expected an integer from 1 to ${MAX_COURSE_ID_SERIAL + 1}`);
  }
  const nextLearnerValid =
    Number.isInteger(state.nextLearnerNumber) &&
    state.nextLearnerNumber >= 1 &&
    state.nextLearnerNumber <= MAX_LEARNER_ID_SERIAL + 1;
  if (!nextLearnerValid) {
    errors.push(`state.nextLearnerNumber: expected an integer from 1 to ${MAX_LEARNER_ID_SERIAL + 1}`);
  }
  const nextTutorTurnValid =
    Number.isInteger(state.nextTutorTurnNumber) &&
    state.nextTutorTurnNumber >= 1 &&
    state.nextTutorTurnNumber <= MAX_TUTOR_TURN_ID_SERIAL + 1;
  if (!nextTutorTurnValid) {
    errors.push(`state.nextTutorTurnNumber: expected an integer from 1 to ${MAX_TUTOR_TURN_ID_SERIAL + 1}`);
  }

  const campusEntries = [];
  if (!Array.isArray(state.campuses)) {
    errors.push("state.campuses: expected an array");
  } else {
    if (state.campuses.length > MAX_CAMPUS_RECORDS) {
      errors.push(`state.campuses: at most ${MAX_CAMPUS_RECORDS} records are allowed`);
    }
    const seen = new Set();
    for (let index = 0; index < state.campuses.length; index += 1) {
      const campus = state.campuses[index];
      const label = `state.campuses[${index}]`;
      if (!isPlainObject(campus)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      appendCampusErrors(campus, label, errors);
      campusEntries.push({ record: campus, label });
      if (typeof campus.campusId === "string" && CAMPUS_ID_PATTERN.test(campus.campusId)) {
        if (seen.has(campus.campusId)) {
          errors.push(`${label}.campusId: duplicate campus "${campus.campusId}"`);
        } else {
          seen.add(campus.campusId);
        }
      }
    }
    appendSerialErrors(campusEntries, "campusId", "campus-", state.nextCampusNumber, nextCampusValid, "nextCampusNumber", errors);
  }

  const courseMap = new Map();
  const lessonMap = new Map();
  const courseEntries = [];
  if (!Array.isArray(state.courses)) {
    errors.push("state.courses: expected an array");
  } else {
    if (state.courses.length > MAX_COURSE_RECORDS) {
      errors.push(`state.courses: at most ${MAX_COURSE_RECORDS} records are allowed`);
    }
    for (let index = 0; index < state.courses.length; index += 1) {
      const course = state.courses[index];
      const label = `state.courses[${index}]`;
      if (!isPlainObject(course)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      appendCourseErrors(course, label, errors);
      courseEntries.push({ record: course, label });
      if (typeof course.courseId === "string" && COURSE_ID_PATTERN.test(course.courseId)) {
        if (courseMap.has(course.courseId)) {
          errors.push(`${label}.courseId: duplicate course "${course.courseId}"`);
        } else {
          courseMap.set(course.courseId, { course, label });
        }
      }
      if (Array.isArray(course.lessons)) {
        for (let lessonIndex = 0; lessonIndex < course.lessons.length; lessonIndex += 1) {
          const lesson = course.lessons[lessonIndex];
          const lessonLabel = `${label}.lessons[${lessonIndex}]`;
          if (!isPlainObject(lesson) || typeof lesson.lessonId !== "string" || !LESSON_ID_PATTERN.test(lesson.lessonId)) {
            continue;
          }
          const existingLesson = lessonMap.get(lesson.lessonId);
          if (existingLesson) {
            // Within-course duplicates are already reported by appendCourseErrors.
            if (existingLesson.courseId !== course.courseId) {
              errors.push(`${lessonLabel}.lessonId: duplicate lesson "${lesson.lessonId}" across courses`);
            }
          } else {
            lessonMap.set(lesson.lessonId, { courseId: course.courseId, label: lessonLabel });
          }
        }
      }
    }
    appendSerialErrors(courseEntries, "courseId", "course-", state.nextCourseNumber, nextCourseValid, "nextCourseNumber", errors);
  }

  const learnerMap = new Map();
  const learnerEntries = [];
  if (!Array.isArray(state.learners)) {
    errors.push("state.learners: expected an array");
  } else {
    if (state.learners.length > MAX_LEARNER_RECORDS) {
      errors.push(`state.learners: at most ${MAX_LEARNER_RECORDS} records are allowed`);
    }
    for (let index = 0; index < state.learners.length; index += 1) {
      const learner = state.learners[index];
      const label = `state.learners[${index}]`;
      if (!isPlainObject(learner)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      appendLearnerErrors(learner, policyValid ? state.policy : null, label, errors);
      learnerEntries.push({ record: learner, label });
      if (isValidLearnerId(learner.learnerId)) {
        if (learnerMap.has(learner.learnerId)) {
          errors.push(`${label}.learnerId: duplicate learner "${learner.learnerId}"`);
        } else {
          learnerMap.set(learner.learnerId, { learner, label });
        }
      }
      if (Array.isArray(learner.enrollments)) {
        for (let enrollmentIndex = 0; enrollmentIndex < learner.enrollments.length; enrollmentIndex += 1) {
          const enrollment = learner.enrollments[enrollmentIndex];
          const enrollmentLabel = `${label}.enrollments[${enrollmentIndex}]`;
          if (!isPlainObject(enrollment)) continue;
          const courseEntry =
            typeof enrollment.courseId === "string" ? courseMap.get(enrollment.courseId) : undefined;
          if (!courseEntry) {
            errors.push(`${enrollmentLabel}.courseId: no matching course`);
            continue;
          }
          const ageBandsValid =
            isMember(AGE_BANDS, learner.ageBand) && Array.isArray(courseEntry.course.ageBands);
          if (ageBandsValid && !courseEntry.course.ageBands.includes(learner.ageBand)) {
            errors.push(`${enrollmentLabel}.courseId: course is not offered for the learner's age band`);
          }
          if (!Array.isArray(enrollment.completedLessonIds)) continue;
          for (const lessonId of enrollment.completedLessonIds) {
            const lessonEntry = typeof lessonId === "string" ? lessonMap.get(lessonId) : undefined;
            if (!lessonEntry || lessonEntry.courseId !== enrollment.courseId) {
              errors.push(`${enrollmentLabel}.completedLessonIds: lesson "${lessonId}" does not belong to ${enrollment.courseId}`);
            }
          }
        }
      }
    }
    appendSerialErrors(learnerEntries, "learnerId", "learner-", state.nextLearnerNumber, nextLearnerValid, "nextLearnerNumber", errors);
  }

  const tutorTurnEntries = [];
  if (!Array.isArray(state.tutorTurns)) {
    errors.push("state.tutorTurns: expected an array");
  } else {
    if (state.tutorTurns.length > MAX_TUTOR_TURN_RECORDS) {
      errors.push(`state.tutorTurns: at most ${MAX_TUTOR_TURN_RECORDS} records are allowed`);
    }
    const seen = new Set();
    for (let index = 0; index < state.tutorTurns.length; index += 1) {
      const turn = state.tutorTurns[index];
      const label = `state.tutorTurns[${index}]`;
      if (!isPlainObject(turn)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      appendTutorTurnErrors(turn, policyValid ? state.policy : null, label, errors);
      tutorTurnEntries.push({ record: turn, label });
      if (typeof turn.turnId === "string" && TUTOR_TURN_ID_PATTERN.test(turn.turnId)) {
        if (seen.has(turn.turnId)) {
          errors.push(`${label}.turnId: duplicate tutor turn "${turn.turnId}"`);
        } else {
          seen.add(turn.turnId);
        }
      }
      const learnerEntry = isValidLearnerId(turn.learnerId) ? learnerMap.get(turn.learnerId) : undefined;
      if (isValidLearnerId(turn.learnerId) && !learnerEntry) {
        errors.push(`${label}.learnerId: no matching learner`);
      }
      const lessonEntry =
        typeof turn.lessonId === "string" && LESSON_ID_PATTERN.test(turn.lessonId)
          ? lessonMap.get(turn.lessonId)
          : undefined;
      if (typeof turn.lessonId === "string" && LESSON_ID_PATTERN.test(turn.lessonId) && !lessonEntry) {
        errors.push(`${label}.lessonId: no matching lesson`);
      }
      if (learnerEntry && lessonEntry && Array.isArray(learnerEntry.learner.enrollments)) {
        const enrolled = learnerEntry.learner.enrollments.some(
          enrollment => isPlainObject(enrollment) && enrollment.courseId === lessonEntry.courseId
        );
        if (!enrolled) {
          errors.push(`${label}.learnerId: learner must be enrolled in the course that owns the lesson`);
        }
      }
    }
    appendSerialErrors(
      tutorTurnEntries,
      "turnId",
      "turn-",
      state.nextTutorTurnNumber,
      nextTutorTurnValid,
      "nextTutorTurnNumber",
      errors
    );
  }

  return errors;
}

// ---- Versioned state persistence (M3) ----
// JSON round-tripping follows the repository account-store pattern: parse
// always returns a valid, detached state (falling back to a fresh state on
// corrupt, wrong-version, incomplete, or PII-bearing payloads) and serialize
// refuses to write an invalid state.

export function serializeEducationState(state) {
  const errors = validateEducationState(state);
  if (errors.length) throw new Error(`Invalid education state: ${errors.join("; ")}`);
  return JSON.stringify(state);
}

export function parseEducationState(raw, fallbackPolicy = createDefaultEducationPolicy()) {
  // Throws only when fallbackPolicy itself is invalid (a caller bug); every
  // payload problem falls back safely.
  const empty = createEducationState(fallbackPolicy);
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!isPlainObject(data) || data.version !== EDUCATION_SCHEMA_VERSION) return empty;
  // Never resurrect raw PII/biometric/private-record payloads from storage,
  // even if the remaining record shape would validate.
  if (findRawPiiFields(data).length) return empty;
  if (validateEducationState(data).length) return empty;
  return structuredClone(data);
}
