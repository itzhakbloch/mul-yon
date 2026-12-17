// Moderation pillar lifecycle adapter (M4).
// Pure and platform-neutral: no DOM, storage, network, or WebGL access, and
// no sibling-pillar imports. Owns only isolated in-memory state and exposes
// the uniform init/update/dispose contract declared in pillar.json.
//
// Pillar instance shape:
//   { id: "moderation", version: 1, status: "ready" | "disposed",
//     locale: "en" | "he", state: <moderation state> | null }
//
// `init` returns a fresh instance (throwing on invalid options, like the
// schema factories). `update` never mutates its input: it returns an
// engine-style { ok, code, error, ...payload, pillar } result. `dispose`
// clears the isolated state and is idempotent.

import {
  createDefaultModerationPolicy,
  createModerationState,
  validateModerationState
} from "./schema.js";
import {
  decideAppeal,
  expireDue,
  fileAppeal,
  issueEnforcement,
  revokeEnforcement
} from "./engine.js";
import { MODERATION_LOCALES, createModerationLocaleAdapter } from "./locale.js";

export const MODERATION_PILLAR_ID = "moderation";
export const MODERATION_PILLAR_VERSION = 1;
export const MODERATION_PILLAR_STATUSES = Object.freeze(["ready", "disposed"]);

const INIT_OPTION_KEYS = new Set(["policy", "state", "locale"]);
const UPDATE_EVENT_KEYS = Object.freeze({
  issue: new Set(["type", "request", "now"]),
  "file-appeal": new Set(["type", "request", "now"]),
  "decide-appeal": new Set(["type", "appealId", "decision", "now"]),
  revoke: new Set(["type", "enforcementId", "now"]),
  expire: new Set(["type", "now"]),
  "set-locale": new Set(["type", "locale"])
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function clone(value) {
  return structuredClone(value);
}

function failure(code, error, pillar) {
  return { ok: false, code, error, pillar };
}

function makePillar(state, locale) {
  return {
    id: MODERATION_PILLAR_ID,
    version: MODERATION_PILLAR_VERSION,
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
  if (!MODERATION_LOCALES.includes(locale)) {
    throw new Error(`options.locale: expected one of ${MODERATION_LOCALES.join(", ")}`);
  }
  let state;
  if (options.state !== undefined) {
    if (options.policy !== undefined) throw new Error("options: provide either policy or state, not both");
    if (!isPlainObject(options.state)) throw new TypeError("options.state: expected a plain object");
    const errors = validateModerationState(options.state);
    if (errors.length) throw new Error(`Invalid moderation state: ${errors.join("; ")}`);
    state = clone(options.state);
  } else {
    const policy = options.policy === undefined ? createDefaultModerationPolicy() : options.policy;
    state = createModerationState(policy);
  }
  return makePillar(state, locale);
}

// ---- update ----

function pillarGuard(pillar) {
  if (!isPlainObject(pillar)) return { ok: false, code: "invalid-pillar", error: "pillar: expected a plain object" };
  if (pillar.id !== MODERATION_PILLAR_ID || pillar.version !== MODERATION_PILLAR_VERSION) {
    return { ok: false, code: "invalid-pillar", error: `pillar: expected ${MODERATION_PILLAR_ID} version ${MODERATION_PILLAR_VERSION}` };
  }
  if (!MODERATION_PILLAR_STATUSES.includes(pillar.status)) {
    return { ok: false, code: "invalid-pillar", error: `pillar.status: expected one of ${MODERATION_PILLAR_STATUSES.join(", ")}` };
  }
  if (pillar.status === "disposed") return { ok: false, code: "pillar-disposed", error: "pillar has been disposed" };
  if (!MODERATION_LOCALES.includes(pillar.locale)) {
    return { ok: false, code: "invalid-pillar", error: `pillar.locale: expected one of ${MODERATION_LOCALES.join(", ")}` };
  }
  const stateErrors = validateModerationState(pillar.state);
  if (stateErrors.length) return { ok: false, code: "invalid-pillar", error: stateErrors[0] };
  return { ok: true };
}

function runEngineUpdate(pillar, event) {
  switch (event.type) {
    case "issue":
      return issueEnforcement(pillar.state, event.request, event.now);
    case "file-appeal":
      return fileAppeal(pillar.state, event.request, event.now);
    case "decide-appeal":
      return decideAppeal(pillar.state, event.appealId, event.decision, event.now);
    case "revoke":
      return revokeEnforcement(pillar.state, event.enforcementId, event.now);
    default:
      return expireDue(pillar.state, event.now);
  }
}

export function update(pillar, event) {
  const guard = pillarGuard(pillar);
  if (!guard.ok) return failure(guard.code, guard.error, pillar);
  if (!isPlainObject(event)) return failure("invalid-update", "event: expected a plain object", pillar);
  const type = event.type;
  if (typeof type !== "string" || !Object.hasOwn(UPDATE_EVENT_KEYS, type)) {
    return failure("invalid-update", `event.type: expected one of ${Object.keys(UPDATE_EVENT_KEYS).join(", ")}`, pillar);
  }
  for (const key of Object.keys(event)) {
    if (!UPDATE_EVENT_KEYS[type].has(key)) return failure("invalid-update", `event.${key}: unknown field`, pillar);
  }
  if ("now" in event && !isTimestamp(event.now)) {
    return failure("invalid-update", "event.now: expected a non-negative integer", pillar);
  }
  if (type === "set-locale") {
    if (!MODERATION_LOCALES.includes(event.locale)) {
      return failure("invalid-update", `event.locale: expected one of ${MODERATION_LOCALES.join(", ")}`, pillar);
    }
    return { ok: true, code: "locale-updated", error: "", pillar: { ...pillar, locale: event.locale } };
  }
  const engineResult = runEngineUpdate(pillar, event);
  if (!engineResult.ok) return failure(engineResult.code, engineResult.error, pillar);
  const { state, ...payload } = engineResult;
  return { ...payload, pillar: { ...pillar, state } };
}

// ---- dispose ----

export function dispose(pillar) {
  if (!isPlainObject(pillar)) return failure("invalid-pillar", "pillar: expected a plain object", null);
  if (pillar.id !== MODERATION_PILLAR_ID || pillar.version !== MODERATION_PILLAR_VERSION) {
    return failure("invalid-pillar", `pillar: expected ${MODERATION_PILLAR_ID} version ${MODERATION_PILLAR_VERSION}`, pillar);
  }
  if (pillar.status === "disposed") {
    return { ok: true, code: "already-disposed", error: "", pillar };
  }
  if (pillar.status !== "ready") {
    return failure("invalid-pillar", `pillar.status: expected one of ${MODERATION_PILLAR_STATUSES.join(", ")}`, pillar);
  }
  return {
    ok: true,
    code: "disposed",
    error: "",
    pillar: { ...pillar, status: "disposed", state: null }
  };
}

// ---- presentation helper ----

// Locale labels are presentation-only; canonical codes/tags stay in state.
export function getModerationPillarLocale(pillar) {
  if (!isPlainObject(pillar) || !MODERATION_LOCALES.includes(pillar.locale)) return null;
  return createModerationLocaleAdapter(pillar.locale);
}
