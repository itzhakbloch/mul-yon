// Home editor pillar lifecycle adapter (M4).
// Pure and platform-neutral: no DOM, storage, network, or WebGL access, and no
// sibling-pillar imports. Owns only isolated in-memory state and exposes the
// uniform init/update/dispose contract declared in pillar.json.
//
// Pillar instance shape:
//   { id: "home-editor", version: 1, status: "ready" | "disposed",
//     locale: "en" | "he", state: <home editor state> | null }
//
// `init` returns a fresh instance (throwing on invalid options, like the
// schema factories). `update` never mutates its input: it returns an
// engine-style { ok, code, error, pillar } result. `dispose` clears the
// isolated state and is idempotent.

import {
  createDefaultHomeEditorPolicy,
  createHomeEditorState,
  validateHomeEditorState
} from "./schema.js";
import {
  createSpace,
  moveProp,
  placeProp,
  redo,
  removeProp,
  rotateProp,
  undo
} from "./engine.js";
import { HOME_EDITOR_LOCALES, createHomeEditorLocaleAdapter } from "./locale.js";

export const HOME_EDITOR_PILLAR_ID = "home-editor";
export const HOME_EDITOR_PILLAR_VERSION = 1;
export const HOME_EDITOR_PILLAR_STATUSES = Object.freeze(["ready", "disposed"]);

const INIT_OPTION_KEYS = new Set(["policy", "state", "locale"]);
const UPDATE_EVENT_KEYS = Object.freeze({
  "create-space": new Set(["type", "request", "now"]),
  "place-prop": new Set(["type", "spaceId", "request", "now"]),
  "move-prop": new Set(["type", "spaceId", "placementId", "position", "now"]),
  "rotate-prop": new Set(["type", "spaceId", "placementId", "rotationY", "now"]),
  "remove-prop": new Set(["type", "spaceId", "placementId", "now"]),
  undo: new Set(["type", "spaceId", "now"]),
  redo: new Set(["type", "spaceId", "now"]),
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
    id: HOME_EDITOR_PILLAR_ID,
    version: HOME_EDITOR_PILLAR_VERSION,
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
  if (!HOME_EDITOR_LOCALES.includes(locale)) {
    throw new Error(`options.locale: expected one of ${HOME_EDITOR_LOCALES.join(", ")}`);
  }
  let state;
  if (options.state !== undefined) {
    if (options.policy !== undefined) throw new Error("options: provide either policy or state, not both");
    if (!isPlainObject(options.state)) throw new TypeError("options.state: expected a plain object");
    // State validation also rejects raw PII/biometric field names.
    const errors = validateHomeEditorState(options.state);
    if (errors.length) throw new Error(`Invalid home editor state: ${errors.join("; ")}`);
    state = clone(options.state);
  } else {
    const policy = options.policy === undefined ? createDefaultHomeEditorPolicy() : options.policy;
    state = createHomeEditorState(policy);
  }
  return makePillar(state, locale);
}

// ---- update ----

function pillarGuard(pillar) {
  if (!isPlainObject(pillar)) {
    return { ok: false, code: "invalid-pillar", error: "pillar: expected a plain object" };
  }
  if (pillar.id !== HOME_EDITOR_PILLAR_ID || pillar.version !== HOME_EDITOR_PILLAR_VERSION) {
    return {
      ok: false,
      code: "invalid-pillar",
      error: `pillar: expected ${HOME_EDITOR_PILLAR_ID} version ${HOME_EDITOR_PILLAR_VERSION}`
    };
  }
  if (!HOME_EDITOR_PILLAR_STATUSES.includes(pillar.status)) {
    return {
      ok: false,
      code: "invalid-pillar",
      error: `pillar.status: expected one of ${HOME_EDITOR_PILLAR_STATUSES.join(", ")}`
    };
  }
  if (pillar.status === "disposed") {
    return { ok: false, code: "pillar-disposed", error: "pillar has been disposed" };
  }
  if (!HOME_EDITOR_LOCALES.includes(pillar.locale)) {
    return {
      ok: false,
      code: "invalid-pillar",
      error: `pillar.locale: expected one of ${HOME_EDITOR_LOCALES.join(", ")}`
    };
  }
  const stateErrors = validateHomeEditorState(pillar.state);
  if (stateErrors.length) return { ok: false, code: "invalid-pillar", error: stateErrors[0] };
  return { ok: true };
}

function runEngineUpdate(state, event) {
  switch (event.type) {
    case "create-space":
      return createSpace(state, event.request, event.now);
    case "place-prop":
      return placeProp(state, event.spaceId, event.request, event.now);
    case "move-prop":
      return moveProp(state, event.spaceId, event.placementId, event.position, event.now);
    case "rotate-prop":
      return rotateProp(state, event.spaceId, event.placementId, event.rotationY, event.now);
    case "remove-prop":
      return removeProp(state, event.spaceId, event.placementId, event.now);
    case "undo":
      return undo(state, event.spaceId, event.now);
    default:
      return redo(state, event.spaceId, event.now);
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
    if (!HOME_EDITOR_LOCALES.includes(event.locale)) {
      return failure(
        "invalid-update",
        `event.locale: expected one of ${HOME_EDITOR_LOCALES.join(", ")}`,
        pillar
      );
    }
    return { ok: true, code: "locale-updated", error: "", pillar: { ...pillar, locale: event.locale } };
  }
  const result = runEngineUpdate(pillar.state, event);
  if (!result.ok) return failure(result.code, result.error, pillar);
  return { ok: true, code: result.code, error: "", pillar: { ...pillar, state: result.state } };
}

// ---- dispose ----

export function dispose(pillar) {
  if (!isPlainObject(pillar)) return failure("invalid-pillar", "pillar: expected a plain object", null);
  if (pillar.id !== HOME_EDITOR_PILLAR_ID || pillar.version !== HOME_EDITOR_PILLAR_VERSION) {
    return failure(
      "invalid-pillar",
      `pillar: expected ${HOME_EDITOR_PILLAR_ID} version ${HOME_EDITOR_PILLAR_VERSION}`,
      pillar
    );
  }
  if (pillar.status === "disposed") {
    return { ok: true, code: "already-disposed", error: "", pillar };
  }
  if (pillar.status !== "ready") {
    return failure(
      "invalid-pillar",
      `pillar.status: expected one of ${HOME_EDITOR_PILLAR_STATUSES.join(", ")}`,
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

// Locale labels are presentation-only; canonical codes stay in state/history.
export function getHomeEditorPillarLocale(pillar) {
  if (!isPlainObject(pillar) || !HOME_EDITOR_LOCALES.includes(pillar.locale)) return null;
  return createHomeEditorLocaleAdapter(pillar.locale);
}
