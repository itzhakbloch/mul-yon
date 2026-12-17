// Shared internal helpers for the education pillar (M2).
// Platform-neutral: no DOM, storage, network, or WebGL dependencies.
// Used by engine.js and socratic.js inside this pillar; nothing here is
// exported to app.js or other pillars.
//
// The engine convention mirrors the sibling pillars: operations never throw
// for domain errors. They return { ok, code, error, ... } result objects and
// always leave the input state untouched.

import { findRawPiiFields, validateEducationState } from "./schema.js";

export function clone(value) {
  return structuredClone(value);
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

export function isMember(list, value) {
  return typeof value === "string" && list.includes(value);
}

// `undefined` keeps the documented default; any explicitly passed value must
// be a real timestamp (0 included). Negative, null, or fractional values are
// rejected instead of silently falling back.
export function resolveNow(now, fallback = 0) {
  if (now === undefined) return { ok: true, nowMs: fallback };
  if (!isTimestamp(now)) {
    return { ok: false, code: "invalid-request", error: "now: expected a non-negative integer" };
  }
  return { ok: true, nowMs: now };
}

export function padSerial(serial) {
  return String(serial).padStart(4, "0");
}

export function failure(code, error, state) {
  const result = { ok: false, code, error };
  if (state !== undefined) result.state = isPlainObject(state) ? clone(state) : state;
  return result;
}

export function success(code, fields = {}) {
  return { ok: true, code, error: "", ...fields };
}

export function guardEducationState(state) {
  if (!isPlainObject(state)) {
    return { ok: false, code: "invalid-state", error: "state: expected a plain object" };
  }
  const errors = validateEducationState(state);
  if (errors.length) return { ok: false, code: "invalid-state", error: errors[0] };
  return { ok: true };
}

// Safety net after a mutation: an engine bug must never publish invalid state.
export function guardNextEducationState(nextState, previousState) {
  const errors = validateEducationState(nextState);
  if (errors.length) return failure("invalid-state", errors[0], previousState);
  return { ok: true };
}

export function rejectRawPii(value) {
  const fields = findRawPiiFields(value);
  if (fields.length) {
    return {
      ok: false,
      code: "raw-pii-rejected",
      error: `Raw PII/private-record fields are not allowed: ${fields.join(", ")}`
    };
  }
  return { ok: true };
}

export function checkUnknownKeys(value, allowedKeys, label = "request") {
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, code: "invalid-request", error: `${label}.${key}: unknown field` };
    }
  }
  return { ok: true };
}

export function requireFields(value, fields) {
  for (const field of fields) {
    if (!(field in value)) {
      return { ok: false, code: "invalid-request", error: `${field}: missing required field` };
    }
  }
  return { ok: true };
}

export function findCampusInState(state, campusId) {
  return state.campuses.find(campus => campus.campusId === campusId) ?? null;
}

export function findCourseInState(state, courseId) {
  return state.courses.find(course => course.courseId === courseId) ?? null;
}

export function findLearnerInState(state, learnerId) {
  return state.learners.find(learner => learner.learnerId === learnerId) ?? null;
}

export function findLessonInState(state, lessonId) {
  for (const course of state.courses) {
    for (const lesson of course.lessons) {
      if (lesson.lessonId === lessonId) return { course, lesson };
    }
  }
  return null;
}
