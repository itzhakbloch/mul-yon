// Pure education pillar engines (M2).
// Platform-neutral: no DOM, storage, network, or WebGL dependencies.
// Campus, course, and learner engines apply validated, immutable updates to
// the isolated education state defined in schema.js: sequential ids, bounded
// collections, age-appropriate enrollment, consent-gated private records, and
// mastery levels derived from completed lessons.

import {
  AGE_BANDS,
  CAMPUS_TYPES,
  EDUCATION_SCHEMA_VERSION,
  isValidCampusId,
  isValidCourseId,
  isValidLearnerId,
  isValidLessonId,
  MAX_CAMPUS_ID_SERIAL,
  MAX_CAMPUS_RECORDS,
  MAX_COURSE_ID_SERIAL,
  MAX_COURSE_RECORDS,
  MAX_LEARNER_ID_SERIAL,
  MAX_LEARNER_RECORDS,
  MAX_LESSONS_PER_COURSE,
  validateCampus,
  validateCourse,
  validateLearnerProgress
} from "./schema.js";
import {
  checkUnknownKeys,
  clone,
  failure,
  findCampusInState,
  findCourseInState,
  findLearnerInState,
  findLessonInState,
  guardEducationState,
  guardNextEducationState,
  isMember,
  isPlainObject,
  isTimestamp,
  padSerial,
  rejectRawPii,
  requireFields,
  resolveNow,
  success
} from "./shared.js";

const CAMPUS_REQUEST_KEYS = new Set([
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
const COURSE_REQUEST_KEYS = new Set(["title", "subject", "language", "ageBands", "summary", "lessons"]);
const LESSON_REQUEST_KEYS = new Set([
  "title",
  "objectives",
  "socraticPrompts",
  "estimatedMinutes",
  "mediaReferences"
]);
const LEARNER_REQUEST_KEYS = new Set(["ageBand", "privateRecordsConsent", "consentGrantedAtMs"]);
const ENROLLMENT_REQUEST_KEYS = new Set(["learnerId", "courseId"]);
const COMPLETION_REQUEST_KEYS = new Set(["learnerId", "courseId", "lessonId"]);
const CONSENT_REQUEST_KEYS = new Set(["learnerId", "consent"]);

function checkRequest(state, request, allowedKeys, requiredFields) {
  if (!isPlainObject(request)) return failure("invalid-request", "request: expected a plain object", state);
  const piiCheck = rejectRawPii(request);
  if (!piiCheck.ok) return failure(piiCheck.code, piiCheck.error, state);
  const keyCheck = checkUnknownKeys(request, allowedKeys);
  if (!keyCheck.ok) return failure(keyCheck.code, keyCheck.error, state);
  const fieldsCheck = requireFields(request, requiredFields);
  if (!fieldsCheck.ok) return failure(fieldsCheck.code, fieldsCheck.error, state);
  return { ok: true };
}

function replaceLearner(state, updatedLearner) {
  return {
    ...state,
    learners: state.learners.map(learner =>
      learner.learnerId === updatedLearner.learnerId ? updatedLearner : clone(learner)
    )
  };
}

// Mastery is a pure function of progress, never a free-form claim:
// 0% exploring, >=25% developing, >=75% secure, 100% mastered.
export function masteryLevelForProgress(completedCount, totalLessons) {
  if (
    !Number.isInteger(completedCount) ||
    !Number.isInteger(totalLessons) ||
    totalLessons < 1 ||
    completedCount < 0 ||
    completedCount > totalLessons
  ) {
    return null;
  }
  if (completedCount === totalLessons) return "mastered";
  const ratio = completedCount / totalLessons;
  if (ratio >= 0.75) return "secure";
  if (ratio >= 0.25) return "developing";
  return "exploring";
}

// ---- Campus engine ----

export function registerCampus(state, request, now) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const requestCheck = checkRequest(state, request, CAMPUS_REQUEST_KEYS, [
    "name",
    "campusType",
    "zoneType",
    "educatorId",
    "educatorDisplayName",
    "accessibilityFeatures",
    "captionLanguages",
    "capacity"
  ]);
  if (!requestCheck.ok) return requestCheck;
  if (state.campuses.length >= MAX_CAMPUS_RECORDS) {
    return failure("campus-limit", `At most ${MAX_CAMPUS_RECORDS} campus records are allowed.`, state);
  }
  if (state.nextCampusNumber > MAX_CAMPUS_ID_SERIAL) {
    return failure("campus-limit", `Campus id serials are limited to ${MAX_CAMPUS_ID_SERIAL}.`, state);
  }
  if (request.createdAtMs !== undefined && !isTimestamp(request.createdAtMs)) {
    return failure("invalid-request", "createdAtMs: expected a non-negative integer", state);
  }
  const nowCheck = resolveNow(now);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  const campus = {
    version: EDUCATION_SCHEMA_VERSION,
    campusId: `campus-${padSerial(state.nextCampusNumber)}`,
    name: request.name,
    campusType: request.campusType,
    zoneType: request.zoneType,
    educatorId: request.educatorId,
    educatorDisplayName: request.educatorDisplayName,
    accessibilityFeatures: Array.isArray(request.accessibilityFeatures)
      ? request.accessibilityFeatures.slice()
      : request.accessibilityFeatures,
    captionLanguages: Array.isArray(request.captionLanguages)
      ? request.captionLanguages.slice()
      : request.captionLanguages,
    capacity: request.capacity,
    createdAtMs: isTimestamp(request.createdAtMs) ? request.createdAtMs : nowMs
  };
  const campusErrors = validateCampus(campus);
  if (campusErrors.length) return failure("invalid-campus", campusErrors[0], state);
  const nextState = {
    ...state,
    nextCampusNumber: state.nextCampusNumber + 1,
    campuses: [...state.campuses.map(clone), campus]
  };
  const nextCheck = guardNextEducationState(nextState, state);
  if (!nextCheck.ok) return nextCheck;
  return success("campus-registered", { campus: clone(campus), state: nextState });
}

export function findCampus(state, campusId) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isValidCampusId(campusId)) {
    return failure("invalid-query", "campusId: expected an id such as campus-0001", state);
  }
  const campus = findCampusInState(state, campusId);
  if (!campus) return failure("unknown-campus", `no matching campus "${campusId}"`, state);
  return success("campus", { campus: clone(campus) });
}

export function listCampusesByType(state, campusType) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isMember(CAMPUS_TYPES, campusType)) {
    return failure("invalid-query", `campusType: expected one of ${CAMPUS_TYPES.join(", ")}`, state);
  }
  const campuses = state.campuses.filter(campus => campus.campusType === campusType).map(clone);
  return success("campuses", { campuses });
}

// ---- Course engine ----

export function publishCourse(state, request) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const requestCheck = checkRequest(state, request, COURSE_REQUEST_KEYS, [
    "title",
    "subject",
    "language",
    "ageBands",
    "summary",
    "lessons"
  ]);
  if (!requestCheck.ok) return requestCheck;
  if (!Array.isArray(request.lessons)) {
    return failure("invalid-request", "lessons: expected an array", state);
  }
  if (request.lessons.length < 1 || request.lessons.length > MAX_LESSONS_PER_COURSE) {
    return failure("invalid-request", `lessons: expected 1-${MAX_LESSONS_PER_COURSE} entries`, state);
  }
  if (state.courses.length >= MAX_COURSE_RECORDS) {
    return failure("course-limit", `At most ${MAX_COURSE_RECORDS} course records are allowed.`, state);
  }
  if (state.nextCourseNumber > MAX_COURSE_ID_SERIAL) {
    return failure("course-limit", `Course id serials are limited to ${MAX_COURSE_ID_SERIAL}.`, state);
  }

  const courseSerial = padSerial(state.nextCourseNumber);
  const lessons = [];
  for (let index = 0; index < request.lessons.length; index += 1) {
    const lessonRequest = request.lessons[index];
    const lessonLabel = `lessons[${index}]`;
    if (!isPlainObject(lessonRequest)) {
      return failure("invalid-request", `${lessonLabel}: expected a plain object`, state);
    }
    const piiCheck = rejectRawPii(lessonRequest);
    if (!piiCheck.ok) return failure(piiCheck.code, piiCheck.error, state);
    const keyCheck = checkUnknownKeys(lessonRequest, LESSON_REQUEST_KEYS, lessonLabel);
    if (!keyCheck.ok) return failure(keyCheck.code, keyCheck.error, state);
    const fieldsCheck = requireFields(lessonRequest, [
      "title",
      "objectives",
      "socraticPrompts",
      "estimatedMinutes"
    ]);
    if (!fieldsCheck.ok) return failure(fieldsCheck.code, fieldsCheck.error, state);
    lessons.push({
      version: EDUCATION_SCHEMA_VERSION,
      lessonId: `lesson-${courseSerial}-${String(index + 1).padStart(2, "0")}`,
      title: lessonRequest.title,
      objectives: Array.isArray(lessonRequest.objectives)
        ? lessonRequest.objectives.slice()
        : lessonRequest.objectives,
      socraticPrompts: Array.isArray(lessonRequest.socraticPrompts)
        ? lessonRequest.socraticPrompts.slice()
        : lessonRequest.socraticPrompts,
      estimatedMinutes: lessonRequest.estimatedMinutes,
      mediaReferences:
        lessonRequest.mediaReferences === undefined ? [] : clone(lessonRequest.mediaReferences)
    });
  }

  const course = {
    version: EDUCATION_SCHEMA_VERSION,
    courseId: `course-${courseSerial}`,
    title: request.title,
    subject: request.subject,
    language: request.language,
    ageBands: Array.isArray(request.ageBands) ? request.ageBands.slice() : request.ageBands,
    summary: request.summary,
    lessons
  };
  const courseErrors = validateCourse(course);
  if (courseErrors.length) return failure("invalid-course", courseErrors[0], state);
  const nextState = {
    ...state,
    nextCourseNumber: state.nextCourseNumber + 1,
    courses: [...state.courses.map(clone), course]
  };
  const nextCheck = guardNextEducationState(nextState, state);
  if (!nextCheck.ok) return nextCheck;
  return success("course-published", { course: clone(course), state: nextState });
}

export function findCourse(state, courseId) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isValidCourseId(courseId)) {
    return failure("invalid-query", "courseId: expected an id such as course-0001", state);
  }
  const course = findCourseInState(state, courseId);
  if (!course) return failure("unknown-course", `no matching course "${courseId}"`, state);
  return success("course", { course: clone(course) });
}

export function findLesson(state, lessonId) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isValidLessonId(lessonId)) {
    return failure("invalid-query", "lessonId: expected an id such as lesson-0001-01", state);
  }
  const entry = findLessonInState(state, lessonId);
  if (!entry) return failure("unknown-lesson", `no matching lesson "${lessonId}"`, state);
  return success("lesson", { course: clone(entry.course), lesson: clone(entry.lesson) });
}

export function listCoursesForAgeBand(state, ageBand) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isMember(AGE_BANDS, ageBand)) {
    return failure("invalid-query", `ageBand: expected one of ${AGE_BANDS.join(", ")}`, state);
  }
  const courses = state.courses.filter(course => course.ageBands.includes(ageBand)).map(clone);
  return success("courses", { courses });
}

// ---- Learner engine ----

export function registerLearner(state, request, now) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const requestCheck = checkRequest(state, request, LEARNER_REQUEST_KEYS, ["ageBand"]);
  if (!requestCheck.ok) return requestCheck;
  if (
    request.privateRecordsConsent !== undefined &&
    typeof request.privateRecordsConsent !== "boolean"
  ) {
    return failure("invalid-request", "privateRecordsConsent: expected a boolean", state);
  }
  if (
    request.consentGrantedAtMs !== undefined &&
    request.consentGrantedAtMs !== null &&
    !isTimestamp(request.consentGrantedAtMs)
  ) {
    return failure("invalid-request", "consentGrantedAtMs: expected a non-negative integer or null", state);
  }
  // A timestamp without consent is contradictory: reject it instead of
  // silently discarding the timestamp.
  if (
    request.privateRecordsConsent !== true &&
    request.consentGrantedAtMs !== undefined &&
    request.consentGrantedAtMs !== null
  ) {
    return failure("invalid-request", "consentGrantedAtMs: must be null or omitted without consent", state);
  }
  if (state.learners.length >= MAX_LEARNER_RECORDS) {
    return failure("learner-limit", `At most ${MAX_LEARNER_RECORDS} learner records are allowed.`, state);
  }
  if (state.nextLearnerNumber > MAX_LEARNER_ID_SERIAL) {
    return failure("learner-limit", `Learner id serials are limited to ${MAX_LEARNER_ID_SERIAL}.`, state);
  }
  const nowCheck = resolveNow(now);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  // Private records are consent-gated (default deny) and the grant is timestamped.
  const privateRecordsConsent = request.privateRecordsConsent === true;
  const learner = {
    version: EDUCATION_SCHEMA_VERSION,
    learnerId: `learner-${padSerial(state.nextLearnerNumber)}`,
    ageBand: request.ageBand,
    privateRecordsConsent,
    consentGrantedAtMs: privateRecordsConsent
      ? isTimestamp(request.consentGrantedAtMs)
        ? request.consentGrantedAtMs
        : nowMs
      : null,
    enrollments: [],
    lastActiveAtMs: nowMs
  };
  const learnerErrors = validateLearnerProgress(learner, state.policy);
  if (learnerErrors.length) return failure("invalid-learner", learnerErrors[0], state);
  const nextState = {
    ...state,
    nextLearnerNumber: state.nextLearnerNumber + 1,
    learners: [...state.learners.map(clone), learner]
  };
  const nextCheck = guardNextEducationState(nextState, state);
  if (!nextCheck.ok) return nextCheck;
  return success("learner-registered", { learner: clone(learner), state: nextState });
}

export function enrollLearner(state, request, now) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const requestCheck = checkRequest(state, request, ENROLLMENT_REQUEST_KEYS, ["learnerId", "courseId"]);
  if (!requestCheck.ok) return requestCheck;
  const learner = findLearnerInState(state, request.learnerId);
  if (!learner) return failure("unknown-learner", `no matching learner "${request.learnerId}"`, state);
  const course = findCourseInState(state, request.courseId);
  if (!course) return failure("unknown-course", `no matching course "${request.courseId}"`, state);
  if (learner.enrollments.some(enrollment => enrollment.courseId === course.courseId)) {
    return failure(
      "already-enrolled",
      `learner "${learner.learnerId}" is already enrolled in "${course.courseId}"`,
      state
    );
  }
  if (learner.enrollments.length >= state.policy.maxEnrollmentsPerLearner) {
    return failure(
      "enrollment-limit",
      `at most ${state.policy.maxEnrollmentsPerLearner} enrollments are allowed per learner`,
      state
    );
  }
  if (!course.ageBands.includes(learner.ageBand)) {
    return failure(
      "age-band-not-offered",
      `course "${course.courseId}" is not offered for age band "${learner.ageBand}"`,
      state
    );
  }
  const nowCheck = resolveNow(now, learner.lastActiveAtMs);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  const enrollment = {
    courseId: course.courseId,
    enrolledAtMs: nowMs,
    completedLessonIds: [],
    masteryLevel: "exploring"
  };
  const updatedLearner = {
    ...clone(learner),
    enrollments: [...learner.enrollments.map(clone), enrollment],
    lastActiveAtMs: Math.max(learner.lastActiveAtMs, nowMs)
  };
  const learnerErrors = validateLearnerProgress(updatedLearner, state.policy);
  if (learnerErrors.length) return failure("invalid-learner", learnerErrors[0], state);
  const nextState = replaceLearner(state, updatedLearner);
  const nextCheck = guardNextEducationState(nextState, state);
  if (!nextCheck.ok) return nextCheck;
  return success("learner-enrolled", { enrollment: clone(enrollment), state: nextState });
}

export function recordLessonCompletion(state, request, now) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const requestCheck = checkRequest(state, request, COMPLETION_REQUEST_KEYS, [
    "learnerId",
    "courseId",
    "lessonId"
  ]);
  if (!requestCheck.ok) return requestCheck;
  const learner = findLearnerInState(state, request.learnerId);
  if (!learner) return failure("unknown-learner", `no matching learner "${request.learnerId}"`, state);
  const course = findCourseInState(state, request.courseId);
  if (!course) return failure("unknown-course", `no matching course "${request.courseId}"`, state);
  const enrollmentIndex = learner.enrollments.findIndex(
    enrollment => enrollment.courseId === course.courseId
  );
  if (enrollmentIndex === -1) {
    return failure(
      "not-enrolled",
      `learner "${learner.learnerId}" is not enrolled in "${course.courseId}"`,
      state
    );
  }
  const lessonEntry = findLessonInState(state, request.lessonId);
  if (!lessonEntry) return failure("unknown-lesson", `no matching lesson "${request.lessonId}"`, state);
  if (lessonEntry.course.courseId !== course.courseId) {
    return failure(
      "lesson-not-in-course",
      `lesson "${lessonEntry.lesson.lessonId}" does not belong to "${course.courseId}"`,
      state
    );
  }
  const enrollment = learner.enrollments[enrollmentIndex];
  if (enrollment.completedLessonIds.includes(lessonEntry.lesson.lessonId)) {
    return failure(
      "lesson-already-completed",
      `lesson "${lessonEntry.lesson.lessonId}" is already completed`,
      state
    );
  }
  const nowCheck = resolveNow(now, learner.lastActiveAtMs);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  const completedLessonIds = [...enrollment.completedLessonIds, lessonEntry.lesson.lessonId];
  const updatedEnrollment = {
    ...clone(enrollment),
    completedLessonIds,
    masteryLevel:
      masteryLevelForProgress(completedLessonIds.length, course.lessons.length) ??
      enrollment.masteryLevel
  };
  const updatedLearner = {
    ...clone(learner),
    enrollments: learner.enrollments.map((entry, index) =>
      index === enrollmentIndex ? updatedEnrollment : clone(entry)
    ),
    lastActiveAtMs: Math.max(learner.lastActiveAtMs, nowMs)
  };
  const learnerErrors = validateLearnerProgress(updatedLearner, state.policy);
  if (learnerErrors.length) return failure("invalid-learner", learnerErrors[0], state);
  const nextState = replaceLearner(state, updatedLearner);
  const nextCheck = guardNextEducationState(nextState, state);
  if (!nextCheck.ok) return nextCheck;
  return success("lesson-completed", { enrollment: clone(updatedEnrollment), state: nextState });
}

export function setPrivateRecordsConsent(state, request, now) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const requestCheck = checkRequest(state, request, CONSENT_REQUEST_KEYS, ["learnerId", "consent"]);
  if (!requestCheck.ok) return requestCheck;
  if (typeof request.consent !== "boolean") {
    return failure("invalid-request", "consent: expected a boolean", state);
  }
  const learner = findLearnerInState(state, request.learnerId);
  if (!learner) return failure("unknown-learner", `no matching learner "${request.learnerId}"`, state);
  const nowCheck = resolveNow(now, learner.lastActiveAtMs);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  // Re-granting an existing consent is idempotent: keep the original grant
  // timestamp instead of refreshing it. Revoking always clears it.
  const consentGrantedAtMs = request.consent
    ? learner.privateRecordsConsent === true && isTimestamp(learner.consentGrantedAtMs)
      ? learner.consentGrantedAtMs
      : nowMs
    : null;
  const updatedLearner = {
    ...clone(learner),
    privateRecordsConsent: request.consent,
    consentGrantedAtMs,
    lastActiveAtMs: Math.max(learner.lastActiveAtMs, nowMs)
  };
  const learnerErrors = validateLearnerProgress(updatedLearner, state.policy);
  if (learnerErrors.length) return failure("invalid-learner", learnerErrors[0], state);
  const nextState = replaceLearner(state, updatedLearner);
  const nextCheck = guardNextEducationState(nextState, state);
  if (!nextCheck.ok) return nextCheck;
  return success("consent-updated", { learner: clone(updatedLearner), state: nextState });
}

// ---- Learner queries ----

export function getLearnerProfile(state, learnerId) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isValidLearnerId(learnerId)) {
    return failure("invalid-query", "learnerId: expected an id such as learner-0001", state);
  }
  const learner = findLearnerInState(state, learnerId);
  if (!learner) return failure("unknown-learner", `no matching learner "${learnerId}"`, state);
  return success("learner", { learner: clone(learner) });
}

export function getEnrollment(state, learnerId, courseId) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isValidLearnerId(learnerId)) {
    return failure("invalid-query", "learnerId: expected an id such as learner-0001", state);
  }
  if (!isValidCourseId(courseId)) {
    return failure("invalid-query", "courseId: expected an id such as course-0001", state);
  }
  const learner = findLearnerInState(state, learnerId);
  if (!learner) return failure("unknown-learner", `no matching learner "${learnerId}"`, state);
  const enrollment = learner.enrollments.find(entry => entry.courseId === courseId);
  if (!enrollment) {
    return failure("not-enrolled", `learner "${learnerId}" is not enrolled in "${courseId}"`, state);
  }
  return success("enrollment", { enrollment: clone(enrollment) });
}
