// Pure Socratic session flow (M2).
// Platform-neutral: no DOM, storage, network, or WebGL dependencies.
// A session walks one lesson's curated Socratic prompts for an enrolled
// learner: ask the current question, offer bounded hints, advance, complete.
// Every tutor turn is validated by schema.js and can never reveal the answer.

import {
  EDUCATION_SCHEMA_VERSION,
  MAX_HINT_LEVEL,
  MAX_TUTOR_TURN_ID_SERIAL,
  MAX_TUTOR_TURN_RECORDS,
  validateEducationState,
  validateTutorTurn
} from "./schema.js";
import {
  checkUnknownKeys,
  clone,
  failure,
  findLearnerInState,
  findLessonInState,
  guardEducationState,
  guardNextEducationState,
  isMember,
  isPlainObject,
  padSerial,
  requireFields,
  resolveNow,
  success
} from "./shared.js";

export const SOCRATIC_SESSION_STATUSES = Object.freeze(["active", "completed"]);

const SESSION_KEYS = new Set([
  "version",
  "learnerId",
  "lessonId",
  "courseId",
  "promptIndex",
  "hintLevel",
  "questionAsked",
  "turnCount",
  "maxHintLevel",
  "status"
]);
const SESSION_REQUEST_KEYS = new Set(["learnerId", "lessonId"]);
const HINT_REQUEST_KEYS = new Set(["hintPrompt"]);

export function validateSocraticSession(state, session) {
  const stateErrors = validateEducationState(state);
  if (stateErrors.length) return stateErrors.map(error => `state: ${error}`);
  if (!isPlainObject(session)) return ["session: expected a plain object"];
  const errors = [];
  for (const key of Object.keys(session)) {
    if (!SESSION_KEYS.has(key)) errors.push(`session.${key}: unknown field`);
  }
  for (const key of SESSION_KEYS) {
    if (!(key in session)) errors.push(`session.${key}: missing field`);
  }
  if (session.version !== EDUCATION_SCHEMA_VERSION) {
    errors.push(`session.version: expected ${EDUCATION_SCHEMA_VERSION}`);
  }
  const learner =
    typeof session.learnerId === "string" ? findLearnerInState(state, session.learnerId) : null;
  if (!learner) errors.push("session.learnerId: no matching learner");
  const lessonEntry =
    typeof session.lessonId === "string" ? findLessonInState(state, session.lessonId) : null;
  if (!lessonEntry) errors.push("session.lessonId: no matching lesson");
  if (lessonEntry && session.courseId !== lessonEntry.course.courseId) {
    errors.push(`session.courseId: expected "${lessonEntry.course.courseId}"`);
  }
  if (
    learner &&
    lessonEntry &&
    !learner.enrollments.some(enrollment => enrollment.courseId === lessonEntry.course.courseId)
  ) {
    errors.push("session.learnerId: learner must be enrolled in the course that owns the lesson");
  }
  if (
    !Number.isInteger(session.maxHintLevel) ||
    session.maxHintLevel < 1 ||
    session.maxHintLevel > MAX_HINT_LEVEL
  ) {
    errors.push(`session.maxHintLevel: expected an integer from 1 to ${MAX_HINT_LEVEL}`);
  }
  const promptCount = lessonEntry ? lessonEntry.lesson.socraticPrompts.length : 0;
  if (
    !Number.isInteger(session.promptIndex) ||
    session.promptIndex < 0 ||
    session.promptIndex > promptCount
  ) {
    errors.push(`session.promptIndex: expected an integer from 0 to ${promptCount}`);
  }
  const maxHint = Number.isInteger(session.maxHintLevel) ? session.maxHintLevel : MAX_HINT_LEVEL;
  if (!Number.isInteger(session.hintLevel) || session.hintLevel < 0 || session.hintLevel > maxHint) {
    errors.push(`session.hintLevel: expected an integer from 0 to ${maxHint}`);
  }
  if (typeof session.questionAsked !== "boolean") {
    errors.push("session.questionAsked: expected a boolean");
  }
  if (!Number.isInteger(session.turnCount) || session.turnCount < 0) {
    errors.push("session.turnCount: expected a non-negative integer");
  }
  if (!isMember(SOCRATIC_SESSION_STATUSES, session.status)) {
    errors.push(`session.status: expected one of ${SOCRATIC_SESSION_STATUSES.join(", ")}`);
  }
  if (session.hintLevel > 0 && session.questionAsked !== true) {
    errors.push("session.hintLevel: hints require the current question to be asked first");
  }
  if (lessonEntry && Number.isInteger(session.promptIndex)) {
    if (session.status === "active" && session.promptIndex >= promptCount) {
      errors.push("session.promptIndex: active sessions need an unasked prompt");
    }
    if (session.status === "completed" && session.promptIndex < promptCount) {
      errors.push("session.status: completed sessions must have consumed every prompt");
    }
  }
  return errors;
}

export function createSocraticSession(state, request) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isPlainObject(request)) return failure("invalid-request", "request: expected a plain object", state);
  const keyCheck = checkUnknownKeys(request, SESSION_REQUEST_KEYS);
  if (!keyCheck.ok) return failure(keyCheck.code, keyCheck.error, state);
  const fieldsCheck = requireFields(request, ["learnerId", "lessonId"]);
  if (!fieldsCheck.ok) return failure(fieldsCheck.code, fieldsCheck.error, state);
  const learner = findLearnerInState(state, request.learnerId);
  if (!learner) return failure("unknown-learner", `no matching learner "${request.learnerId}"`, state);
  const lessonEntry = findLessonInState(state, request.lessonId);
  if (!lessonEntry) return failure("unknown-lesson", `no matching lesson "${request.lessonId}"`, state);
  if (!learner.enrollments.some(enrollment => enrollment.courseId === lessonEntry.course.courseId)) {
    return failure(
      "not-enrolled",
      `learner "${learner.learnerId}" must be enrolled in "${lessonEntry.course.courseId}"`,
      state
    );
  }
  const session = {
    version: EDUCATION_SCHEMA_VERSION,
    learnerId: learner.learnerId,
    lessonId: lessonEntry.lesson.lessonId,
    courseId: lessonEntry.course.courseId,
    promptIndex: 0,
    hintLevel: 0,
    questionAsked: false,
    turnCount: 0,
    maxHintLevel: state.policy.tutorMaxHintLevel,
    status: "active"
  };
  const sessionErrors = validateSocraticSession(state, session);
  if (sessionErrors.length) return failure("invalid-session", sessionErrors[0], state);
  return success("session-created", { session });
}

export function getCurrentSocraticPrompt(state, session) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const sessionErrors = validateSocraticSession(state, session);
  if (sessionErrors.length) return failure("invalid-session", sessionErrors[0], state);
  if (session.status === "completed") {
    return success("session-completed", { prompt: null, promptIndex: session.promptIndex });
  }
  const lessonEntry = findLessonInState(state, session.lessonId);
  return success("socratic-prompt", {
    prompt: lessonEntry.lesson.socraticPrompts[session.promptIndex],
    promptIndex: session.promptIndex
  });
}

function appendTutorTurn(state, session, prompt, hintLevel, nowMs) {
  if (state.tutorTurns.length >= MAX_TUTOR_TURN_RECORDS) {
    return failure("tutor-turn-limit", `At most ${MAX_TUTOR_TURN_RECORDS} tutor turn records are allowed.`, state);
  }
  if (state.nextTutorTurnNumber > MAX_TUTOR_TURN_ID_SERIAL) {
    return failure("tutor-turn-limit", `Tutor turn id serials are limited to ${MAX_TUTOR_TURN_ID_SERIAL}.`, state);
  }
  const turn = {
    version: EDUCATION_SCHEMA_VERSION,
    turnId: `turn-${padSerial(state.nextTutorTurnNumber)}`,
    learnerId: session.learnerId,
    lessonId: session.lessonId,
    hintLevel,
    prompt,
    // Socratic guardrail: a tutor turn never hands over the final answer.
    revealsAnswer: false,
    createdAtMs: nowMs
  };
  const turnErrors = validateTutorTurn(turn, state.policy);
  if (turnErrors.length) return failure("invalid-tutor-turn", turnErrors[0], state);
  const nextState = {
    ...state,
    nextTutorTurnNumber: state.nextTutorTurnNumber + 1,
    tutorTurns: [...state.tutorTurns.map(clone), turn]
  };
  const nextCheck = guardNextEducationState(nextState, state);
  if (!nextCheck.ok) return nextCheck;
  return { ok: true, turn, nextState };
}

export function askSocraticQuestion(state, session, now) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const sessionErrors = validateSocraticSession(state, session);
  if (sessionErrors.length) return failure("invalid-session", sessionErrors[0], state);
  if (session.status === "completed") {
    return failure("session-complete", "the Socratic session is already completed", state);
  }
  if (session.questionAsked) {
    return failure("invalid-transition", "the current question has already been asked", state);
  }
  const nowCheck = resolveNow(now);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  const lessonEntry = findLessonInState(state, session.lessonId);
  const prompt = lessonEntry.lesson.socraticPrompts[session.promptIndex];
  const appended = appendTutorTurn(state, session, prompt, 0, nowMs);
  if (!appended.ok) return appended;
  const nextSession = { ...clone(session), questionAsked: true, turnCount: session.turnCount + 1 };
  const nextSessionErrors = validateSocraticSession(appended.nextState, nextSession);
  if (nextSessionErrors.length) return failure("invalid-session", nextSessionErrors[0], state);
  return success("question-asked", {
    turn: clone(appended.turn),
    session: nextSession,
    state: appended.nextState
  });
}

export function offerSocraticHint(state, session, request, now) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const sessionErrors = validateSocraticSession(state, session);
  if (sessionErrors.length) return failure("invalid-session", sessionErrors[0], state);
  if (!isPlainObject(request)) return failure("invalid-request", "request: expected a plain object", state);
  const keyCheck = checkUnknownKeys(request, HINT_REQUEST_KEYS);
  if (!keyCheck.ok) return failure(keyCheck.code, keyCheck.error, state);
  const fieldsCheck = requireFields(request, ["hintPrompt"]);
  if (!fieldsCheck.ok) return failure(fieldsCheck.code, fieldsCheck.error, state);
  if (session.status === "completed") {
    return failure("session-complete", "the Socratic session is already completed", state);
  }
  if (!session.questionAsked) {
    return failure("invalid-transition", "ask the current question before offering a hint", state);
  }
  if (session.hintLevel >= session.maxHintLevel) {
    return failure("hint-limit", `at most ${session.maxHintLevel} hints are allowed per prompt`, state);
  }
  const nowCheck = resolveNow(now);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  const appended = appendTutorTurn(state, session, request.hintPrompt, session.hintLevel + 1, nowMs);
  if (!appended.ok) return appended;
  const nextSession = {
    ...clone(session),
    hintLevel: session.hintLevel + 1,
    turnCount: session.turnCount + 1
  };
  const nextSessionErrors = validateSocraticSession(appended.nextState, nextSession);
  if (nextSessionErrors.length) return failure("invalid-session", nextSessionErrors[0], state);
  return success("hint-offered", {
    turn: clone(appended.turn),
    session: nextSession,
    state: appended.nextState
  });
}

export function advanceSocraticPrompt(state, session) {
  const stateCheck = guardEducationState(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const sessionErrors = validateSocraticSession(state, session);
  if (sessionErrors.length) return failure("invalid-session", sessionErrors[0], state);
  if (session.status === "completed") {
    return failure("session-complete", "the Socratic session is already completed", state);
  }
  if (!session.questionAsked) {
    return failure("invalid-transition", "ask the current question before advancing", state);
  }
  const lessonEntry = findLessonInState(state, session.lessonId);
  const promptCount = lessonEntry.lesson.socraticPrompts.length;
  const promptIndex = session.promptIndex + 1;
  const nextSession = {
    ...clone(session),
    promptIndex,
    hintLevel: 0,
    questionAsked: false,
    status: promptIndex >= promptCount ? "completed" : "active"
  };
  const nextSessionErrors = validateSocraticSession(state, nextSession);
  if (nextSessionErrors.length) return failure("invalid-session", nextSessionErrors[0], state);
  return success("prompt-advanced", { session: nextSession });
}
