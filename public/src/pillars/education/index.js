// Education pillar lifecycle adapter (M4).
// Pure and platform-neutral: no DOM, storage, network, or WebGL access, and
// no sibling-pillar imports. Owns only isolated in-memory state and exposes
// the uniform init/update/dispose contract declared in pillar.json.
//
// Pillar instance shape:
//   { id: "education", version: 1, status: "ready" | "disposed",
//     locale: "en" | "he", state: <education state> | null }
//
// `init` returns a fresh instance (throwing on invalid options, like the
// schema factories). `update` never mutates its input: it returns an
// engine-style { ok, code, error, ...payload, pillar } result. Socratic events
// also return the next `session` while leaving the caller's session object
// untouched. `dispose` clears the isolated state and is idempotent.

import {
  createDefaultEducationPolicy,
  createEducationState,
  findRawPiiFields,
  validateEducationState
} from "./schema.js";
import {
  enrollLearner,
  publishCourse,
  recordLessonCompletion,
  registerCampus,
  registerLearner,
  setPrivateRecordsConsent
} from "./engine.js";
import {
  advanceSocraticPrompt,
  askSocraticQuestion,
  createSocraticSession,
  offerSocraticHint
} from "./socratic.js";
import { EDUCATION_LOCALES, createEducationLocaleAdapter } from "./locale.js";
import { clone, isPlainObject, isTimestamp } from "./shared.js";

export const EDUCATION_PILLAR_ID = "education";
export const EDUCATION_PILLAR_VERSION = 1;
export const EDUCATION_PILLAR_STATUSES = Object.freeze(["ready", "disposed"]);

const INIT_OPTION_KEYS = new Set(["policy", "state", "locale"]);
const UPDATE_EVENT_KEYS = Object.freeze({
  "register-campus": new Set(["type", "request", "now"]),
  "publish-course": new Set(["type", "request"]),
  "register-learner": new Set(["type", "request", "now"]),
  "enroll-learner": new Set(["type", "request", "now"]),
  "complete-lesson": new Set(["type", "request", "now"]),
  "set-consent": new Set(["type", "request", "now"]),
  "start-socratic-session": new Set(["type", "request"]),
  "ask-socratic-question": new Set(["type", "session", "now"]),
  "offer-socratic-hint": new Set(["type", "session", "request", "now"]),
  "advance-socratic-prompt": new Set(["type", "session"]),
  "set-locale": new Set(["type", "locale"])
});

function failure(code, error, pillar) {
  return { ok: false, code, error, pillar };
}

function makePillar(state, locale) {
  return {
    id: EDUCATION_PILLAR_ID,
    version: EDUCATION_PILLAR_VERSION,
    status: "ready",
    locale,
    state
  };
}

// ---- init ----

export function init(options = {}) {
  if (!isPlainObject(options)) throw new TypeError("options: expected a plain object");
  for (const key of Object.keys(options)) {
    if (!INIT_OPTION_KEYS.has(key)) throw new Error(`options.${key}: unknown field`);
  }
  const locale = options.locale === undefined ? "en" : options.locale;
  if (!EDUCATION_LOCALES.includes(locale)) {
    throw new Error(`options.locale: expected one of ${EDUCATION_LOCALES.join(", ")}`);
  }
  let state;
  if (options.state !== undefined) {
    if (options.policy !== undefined) throw new Error("options: provide either policy or state, not both");
    if (!isPlainObject(options.state)) throw new TypeError("options.state: expected a plain object");
    const piiFields = findRawPiiFields(options.state);
    if (piiFields.length) {
      throw new Error(
        `Invalid education state: raw PII/private-record fields are not allowed: ${piiFields.join(", ")}`
      );
    }
    const errors = validateEducationState(options.state);
    if (errors.length) throw new Error(`Invalid education state: ${errors.join("; ")}`);
    state = clone(options.state);
  } else {
    const policy = options.policy === undefined ? createDefaultEducationPolicy() : options.policy;
    // createEducationState validates the policy and clones it into the state.
    state = createEducationState(policy);
  }
  return makePillar(state, locale);
}

// ---- update ----

function pillarGuard(pillar) {
  if (!isPlainObject(pillar)) {
    return { ok: false, code: "invalid-pillar", error: "pillar: expected a plain object" };
  }
  if (pillar.id !== EDUCATION_PILLAR_ID || pillar.version !== EDUCATION_PILLAR_VERSION) {
    return {
      ok: false,
      code: "invalid-pillar",
      error: `pillar: expected ${EDUCATION_PILLAR_ID} version ${EDUCATION_PILLAR_VERSION}`
    };
  }
  if (!EDUCATION_PILLAR_STATUSES.includes(pillar.status)) {
    return {
      ok: false,
      code: "invalid-pillar",
      error: `pillar.status: expected one of ${EDUCATION_PILLAR_STATUSES.join(", ")}`
    };
  }
  if (pillar.status === "disposed") {
    return { ok: false, code: "pillar-disposed", error: "pillar has been disposed" };
  }
  if (!EDUCATION_LOCALES.includes(pillar.locale)) {
    return {
      ok: false,
      code: "invalid-pillar",
      error: `pillar.locale: expected one of ${EDUCATION_LOCALES.join(", ")}`
    };
  }
  const stateErrors = validateEducationState(pillar.state);
  if (stateErrors.length) return { ok: false, code: "invalid-pillar", error: stateErrors[0] };
  return { ok: true };
}

function runEvent(pillar, event) {
  switch (event.type) {
    case "register-campus":
      return registerCampus(pillar.state, event.request, event.now);
    case "publish-course":
      return publishCourse(pillar.state, event.request);
    case "register-learner":
      return registerLearner(pillar.state, event.request, event.now);
    case "enroll-learner":
      return enrollLearner(pillar.state, event.request, event.now);
    case "complete-lesson":
      return recordLessonCompletion(pillar.state, event.request, event.now);
    case "set-consent":
      return setPrivateRecordsConsent(pillar.state, event.request, event.now);
    case "start-socratic-session":
      return createSocraticSession(pillar.state, event.request);
    case "ask-socratic-question":
      return askSocraticQuestion(pillar.state, event.session, event.now);
    case "offer-socratic-hint":
      return offerSocraticHint(pillar.state, event.session, event.request, event.now);
    case "advance-socratic-prompt":
      return advanceSocraticPrompt(pillar.state, event.session);
    default:
      return failure("invalid-update", `event.type: unknown "${event.type}"`, pillar.state);
  }
}

export function update(pillar, event) {
  const guard = pillarGuard(pillar);
  if (!guard.ok) return failure(guard.code, guard.error, pillar);
  if (!isPlainObject(event)) return failure("invalid-update", "event: expected a plain object", pillar);
  const type = event.type;
  if (typeof type !== "string" || !Object.hasOwn(UPDATE_EVENT_KEYS, type)) {
    return failure(
      "invalid-update",
      `event.type: expected one of ${Object.keys(UPDATE_EVENT_KEYS).join(", ")}`,
      pillar
    );
  }
  for (const key of Object.keys(event)) {
    if (!UPDATE_EVENT_KEYS[type].has(key)) {
      return failure("invalid-update", `event.${key}: unknown field`, pillar);
    }
  }
  if ("now" in event && !isTimestamp(event.now)) {
    return failure("invalid-update", "event.now: expected a non-negative integer", pillar);
  }
  if (type === "set-locale") {
    if (!EDUCATION_LOCALES.includes(event.locale)) {
      return failure(
        "invalid-update",
        `event.locale: expected one of ${EDUCATION_LOCALES.join(", ")}`,
        pillar
      );
    }
    return { ok: true, code: "locale-updated", error: "", pillar: { ...pillar, locale: event.locale } };
  }
  const result = runEvent(pillar, event);
  if (!result.ok) return failure(result.code, result.error, pillar);
  const { state, ...payload } = result;
  // Session-only transitions (advance) return no state: keep the current one.
  return { ...payload, pillar: { ...pillar, state: state === undefined ? pillar.state : state } };
}

// ---- dispose ----

export function dispose(pillar) {
  if (!isPlainObject(pillar)) return failure("invalid-pillar", "pillar: expected a plain object", null);
  if (pillar.id !== EDUCATION_PILLAR_ID || pillar.version !== EDUCATION_PILLAR_VERSION) {
    return failure(
      "invalid-pillar",
      `pillar: expected ${EDUCATION_PILLAR_ID} version ${EDUCATION_PILLAR_VERSION}`,
      pillar
    );
  }
  if (pillar.status === "disposed") {
    return { ok: true, code: "already-disposed", error: "", pillar };
  }
  if (pillar.status !== "ready") {
    return failure(
      "invalid-pillar",
      `pillar.status: expected one of ${EDUCATION_PILLAR_STATUSES.join(", ")}`,
      pillar
    );
  }
  return {
    ok: true,
    code: "disposed",
    error: "",
    pillar: { ...pillar, status: "disposed", state: null }
  };
}

// ---- presentation helper ----

// Locale labels are presentation-only; canonical values stay in state.
export function getEducationPillarLocale(pillar) {
  if (!isPlainObject(pillar) || !EDUCATION_LOCALES.includes(pillar.locale)) return null;
  return createEducationLocaleAdapter(pillar.locale);
}
