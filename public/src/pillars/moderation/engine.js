// Pure moderation pillar engine (M2).
// Platform-neutral: no DOM, storage, network, or WebGL dependencies.
// Implements the state machine on top of schema.js: enforcement issuance
// with sequential ids, deterministic auto-expiry, appeal filing/decisions
// (upheld/reduced/overturned), revocation, and query helpers.
// Raw PII/biometric fields are rejected everywhere, and Non-Combat Safe Zone
// vs PvP zone context tags are validated on incidents (enforcement records)
// and appeals.

import {
  MODERATION_ACTIONS,
  MODERATION_SCHEMA_VERSION,
  SEVERITY_LEVELS,
  REASON_CODES,
  APPEAL_OUTCOMES,
  MAX_ENFORCEMENT_RECORDS,
  MAX_APPEAL_RECORDS,
  MAX_ENFORCEMENT_ID_SERIAL,
  MAX_APPEAL_ID_SERIAL,
  MIN_TEMPORARY_HOLD_MS,
  MAX_TEMPORARY_HOLD_MS,
  MIN_DECISION_SUMMARY_CHARS,
  MAX_DECISION_SUMMARY_CHARS,
  CONTEXT_ZONE_TYPES,
  findRawPiiFields,
  isValidAccountId,
  validateModerationState,
  validateEnforcementRecord,
  validateAppeal
} from "./schema.js";

const ENFORCEMENT_REQUEST_KEYS = new Set([
  "targetAccountId",
  "action",
  "severity",
  "reasonCode",
  "publicReason",
  "evidence",
  "issuedBy",
  "issuedAtMs",
  "durationMs",
  "contextTags"
]);
const APPEAL_REQUEST_KEYS = new Set(["enforcementId", "statement", "submittedAtMs", "contextTags"]);
const DECISION_REQUEST_KEYS = new Set(["outcome", "summary", "decidedBy", "decidedAtMs", "adjustedDurationMs"]);
const REQUIRED_ENFORCEMENT_FIELDS = ["targetAccountId", "action", "severity", "reasonCode", "publicReason", "evidence", "issuedBy"];

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isTimestamp(value) {
  return Number.isInteger(value) && value >= 0;
}

function isKebabId(value) {
  return typeof value === "string" && value.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function isMember(list, value) {
  return typeof value === "string" && list.includes(value);
}

function isValidPrintableText(value, minLength, maxLength) {
  if (typeof value !== "string") return false;
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function clone(value) {
  return structuredClone(value);
}

function failure(code, error, state) {
  return { ok: false, code, error, state: isPlainObject(state) ? clone(state) : state };
}

function stateGuard(state) {
  if (!isPlainObject(state)) return { ok: false, code: "invalid-state", error: "state: expected a plain object" };
  const errors = validateModerationState(state);
  if (errors.length) return { ok: false, code: "invalid-state", error: errors[0] };
  return { ok: true };
}

function rejectRawPii(value) {
  const fields = findRawPiiFields(value);
  if (fields.length) {
    return { ok: false, code: "raw-pii-rejected", error: `Raw PII/biometric fields are not allowed: ${fields.join(", ")}` };
  }
  return { ok: true };
}

function parseContextTagsInput(contextTags) {
  if (contextTags === undefined || contextTags === null) return { ok: true, tags: [] };
  if (!Array.isArray(contextTags)) {
    return { ok: false, code: "invalid-request", error: "contextTags: expected an array" };
  }
  const seen = new Set();
  for (let index = 0; index < contextTags.length; index += 1) {
    const tag = contextTags[index];
    if (!isMember(CONTEXT_ZONE_TYPES, tag)) {
      return { ok: false, code: "invalid-request", error: `contextTags[${index}]: expected one of ${CONTEXT_ZONE_TYPES.join(", ")}` };
    }
    if (seen.has(tag)) {
      return { ok: false, code: "invalid-request", error: `contextTags[${index}]: duplicate zone tag "${tag}"` };
    }
    seen.add(tag);
  }
  return { ok: true, tags: contextTags.slice() };
}

function checkUnknownKeys(value, allowedKeys, code) {
  for (const key of Object.keys(value)) {
    if (!allowedKeys.has(key)) return { ok: false, code, error: `${key}: unknown request field` };
  }
  return { ok: true };
}

// ---- Query bounds ----

function checkAccountQuery(targetAccountId) {
  if (!isValidAccountId(targetAccountId)) {
    return { ok: false, code: "invalid-query", error: "targetAccountId: expected an id such as acct-0001" };
  }
  return { ok: true };
}

function checkNowQuery(now) {
  if (now === undefined || now === null) return { ok: true, nowMs: null };
  if (!isTimestamp(now)) return { ok: false, code: "invalid-query", error: "now: expected a non-negative integer" };
  return { ok: true, nowMs: now };
}

function findEnforcementRecord(state, enforcementId) {
  return (state.enforcements || []).find(record => record && record.enforcementId === enforcementId) || null;
}

function findAppealRecord(state, appealId) {
  return (state.appeals || []).find(record => record && record.appealId === appealId) || null;
}

// ---- Issuance ----

export function issueEnforcement(state, request, now) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isPlainObject(request)) return failure("invalid-request", "request: expected a plain object", state);
  const piiCheck = rejectRawPii(request);
  if (!piiCheck.ok) return failure(piiCheck.code, piiCheck.error, state);
  const unknownKeyCheck = checkUnknownKeys(request, ENFORCEMENT_REQUEST_KEYS, "invalid-request");
  if (!unknownKeyCheck.ok) return failure(unknownKeyCheck.code, unknownKeyCheck.error, state);
  const contextCheck = parseContextTagsInput(request.contextTags);
  if (!contextCheck.ok) return failure(contextCheck.code, contextCheck.error, state);
  for (const field of REQUIRED_ENFORCEMENT_FIELDS) {
    if (!(field in request)) return failure("invalid-request", `${field}: missing required field`, state);
  }
  if (!isMember(MODERATION_ACTIONS, request.action)) return failure("invalid-request", `action: expected one of ${MODERATION_ACTIONS.join(", ")}`, state);
  if (!isMember(SEVERITY_LEVELS, request.severity)) return failure("invalid-request", `severity: expected one of ${SEVERITY_LEVELS.join(", ")}`, state);
  if (!isMember(REASON_CODES, request.reasonCode)) return failure("invalid-request", `reasonCode: expected one of ${REASON_CODES.join(", ")}`, state);

  const nowMs = isTimestamp(now) ? now : 0;
  const issuedAtMs = isTimestamp(request.issuedAtMs) ? request.issuedAtMs : nowMs;
  let durationMs = 0;
  if (request.action === "warning") {
    if (request.durationMs !== undefined && request.durationMs !== 0) {
      return failure("invalid-request", "warning: durationMs must be 0", state);
    }
  } else if (request.action === "temporary-hold") {
    if (!Number.isInteger(request.durationMs)) return failure("invalid-request", "temporary-hold: durationMs is required", state);
    if (request.durationMs < MIN_TEMPORARY_HOLD_MS || request.durationMs > state.policy.temporaryHoldMaxDurationMs) {
      return failure("invalid-request", `temporary-hold: durationMs must be ${MIN_TEMPORARY_HOLD_MS}-${state.policy.temporaryHoldMaxDurationMs} ms`, state);
    }
    durationMs = request.durationMs;
  } else {
    if (!Number.isInteger(request.durationMs)) return failure("invalid-request", "suspension: durationMs is required", state);
    const tier = state.policy.tiers.find(entry => entry.severity === request.severity);
    if (!tier || request.durationMs < tier.minDurationMs || request.durationMs > tier.maxDurationMs) {
      return failure(
        "invalid-request",
        `suspension: ${request.severity} durationMs must be ${tier ? `${tier.minDurationMs}-${tier.maxDurationMs}` : "?"} ms`,
        state
      );
    }
    durationMs = request.durationMs;
  }

  if (state.nextEnforcementNumber > MAX_ENFORCEMENT_ID_SERIAL) {
    return failure("enforcement-limit", `Enforcement id serials are limited to ${MAX_ENFORCEMENT_ID_SERIAL}.`, state);
  }
  const record = {
    version: MODERATION_SCHEMA_VERSION,
    enforcementId: `enf-${String(state.nextEnforcementNumber).padStart(4, "0")}`,
    targetAccountId: request.targetAccountId,
    action: request.action,
    severity: request.severity,
    reasonCode: request.reasonCode,
    publicReason: request.publicReason,
    evidence: clone(request.evidence),
    issuedBy: request.issuedBy,
    issuedAtMs,
    durationMs,
    expiresAtMs: request.action === "warning" ? null : issuedAtMs + durationMs,
    status: "active",
    resolvedAtMs: null,
    contextTags: contextCheck.tags
  };
  const recordErrors = validateEnforcementRecord(record, state.policy);
  if (recordErrors.length) return failure("invalid-enforcement", recordErrors[0], state);
  if (state.enforcements.length >= MAX_ENFORCEMENT_RECORDS) {
    return failure("enforcement-limit", `At most ${MAX_ENFORCEMENT_RECORDS} enforcement records are allowed.`, state);
  }
  const nextState = {
    ...state,
    nextEnforcementNumber: state.nextEnforcementNumber + 1,
    enforcements: [...state.enforcements.map(clone), record]
  };
  return { ok: true, code: "enforcement-issued", error: "", enforcement: clone(record), state: nextState };
}

// Domain alias: an incident is represented by an enforcement record.
export function issueIncident(state, request, now) {
  return issueEnforcement(state, request, now);
}

// ---- Appeals ----

export function fileAppeal(state, request, now) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (!isPlainObject(request)) return failure("invalid-request", "request: expected a plain object", state);
  const piiCheck = rejectRawPii(request);
  if (!piiCheck.ok) return failure(piiCheck.code, piiCheck.error, state);
  const unknownKeyCheck = checkUnknownKeys(request, APPEAL_REQUEST_KEYS, "invalid-request");
  if (!unknownKeyCheck.ok) return failure(unknownKeyCheck.code, unknownKeyCheck.error, state);
  const contextCheck = parseContextTagsInput(request.contextTags);
  if (!contextCheck.ok) return failure(contextCheck.code, contextCheck.error, state);
  if (!("enforcementId" in request) || !("statement" in request)) {
    return failure("invalid-request", "enforcementId and statement are required", state);
  }
  const enforcement = findEnforcementRecord(state, request.enforcementId);
  if (!enforcement) return failure("unknown-enforcement", `no matching enforcement "${request.enforcementId}"`, state);
  if (enforcement.status === "revoked" || enforcement.status === "overturned") {
    return failure(
      "enforcement-not-appealable",
      `enforcement "${enforcement.enforcementId}" is ${enforcement.status} and cannot be appealed`,
      state
    );
  }
  const nowMs = isTimestamp(now) ? now : 0;
  const submittedAtMs = isTimestamp(request.submittedAtMs) ? request.submittedAtMs : nowMs;
  if (submittedAtMs < enforcement.issuedAtMs) {
    return failure("appeal-too-early", "submittedAtMs must not be before the enforcement was issued", state);
  }
  if (submittedAtMs > enforcement.issuedAtMs + state.policy.appealWindowMs) {
    return failure("appeal-window-elapsed", `appeal window of ${state.policy.appealWindowMs} ms has elapsed`, state);
  }
  if (state.appeals.some(appeal => appeal.enforcementId === enforcement.enforcementId)) {
    return failure("duplicate-appeal", `an appeal already exists for enforcement "${enforcement.enforcementId}"`, state);
  }
  if (state.appeals.length >= MAX_APPEAL_RECORDS) {
    return failure("appeal-limit", `At most ${MAX_APPEAL_RECORDS} appeal records are allowed.`, state);
  }
  if (state.nextAppealNumber > MAX_APPEAL_ID_SERIAL) {
    return failure("appeal-limit", `Appeal id serials are limited to ${MAX_APPEAL_ID_SERIAL}.`, state);
  }
  const appeal = {
    version: MODERATION_SCHEMA_VERSION,
    appealId: `app-${String(state.nextAppealNumber).padStart(4, "0")}`,
    enforcementId: enforcement.enforcementId,
    targetAccountId: enforcement.targetAccountId,
    statement: request.statement,
    submittedAtMs,
    status: "pending",
    decision: null,
    contextTags: contextCheck.tags
  };
  const appealErrors = validateAppeal(appeal);
  if (appealErrors.length) return failure("invalid-appeal", appealErrors[0], state);
  const nextState = {
    ...state,
    nextAppealNumber: state.nextAppealNumber + 1,
    appeals: [...state.appeals.map(clone), appeal]
  };
  return { ok: true, code: "appeal-filed", error: "", appeal: clone(appeal), state: nextState };
}

export function decideAppeal(state, appealId, decision, now) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (typeof appealId !== "string") return failure("invalid-appeal", "appealId must be a string", state);
  const appeal = findAppealRecord(state, appealId);
  if (!appeal) return failure("unknown-appeal", `no matching appeal "${appealId}"`, state);
  if (appeal.status !== "pending") return failure("appeal-not-pending", `appeal "${appealId}" is not pending`, state);
  if (!isPlainObject(decision)) return failure("invalid-decision", "decision: expected a plain object", state);
  const piiCheck = rejectRawPii(decision);
  if (!piiCheck.ok) return failure(piiCheck.code, piiCheck.error, state);
  const unknownKeyCheck = checkUnknownKeys(decision, DECISION_REQUEST_KEYS, "invalid-decision");
  if (!unknownKeyCheck.ok) return failure(unknownKeyCheck.code, unknownKeyCheck.error, state);
  if (!("outcome" in decision)) return failure("invalid-decision", "outcome: missing required field", state);
  if (!isMember(APPEAL_OUTCOMES, decision.outcome)) return failure("invalid-decision", `outcome: expected one of ${APPEAL_OUTCOMES.join(", ")}`, state);
  if (!isValidPrintableText(decision.summary, MIN_DECISION_SUMMARY_CHARS, MAX_DECISION_SUMMARY_CHARS)) {
    return failure(
      "invalid-decision",
      `summary: expected ${MIN_DECISION_SUMMARY_CHARS}-${MAX_DECISION_SUMMARY_CHARS} printable characters`,
      state
    );
  }
  const decidedBy = typeof decision.decidedBy === "string" ? decision.decidedBy : "moderator";
  if (!isKebabId(decidedBy)) return failure("invalid-decision", "decidedBy: expected a kebab-case identifier of at most 48 characters", state);
  const decidedAtMs = isTimestamp(decision.decidedAtMs) ? decision.decidedAtMs : (isTimestamp(now) ? now : appeal.submittedAtMs);
  if (!isTimestamp(decidedAtMs)) return failure("invalid-decision", "decidedAtMs: expected a non-negative integer", state);
  if (decidedAtMs < appeal.submittedAtMs) return failure("invalid-decision", "decidedAtMs: must not be before submittedAtMs", state);
  const outcome = decision.outcome;
  let adjustedDurationMs = null;
  if (outcome === "reduced") {
    if (!Number.isInteger(decision.adjustedDurationMs) || decision.adjustedDurationMs <= 0) {
      return failure("invalid-decision", "adjustedDurationMs: reduced appeals require a positive integer duration", state);
    }
    adjustedDurationMs = decision.adjustedDurationMs;
  }
  const enforcement = findEnforcementRecord(state, appeal.enforcementId);
  if (!enforcement) return failure("unknown-enforcement", `no matching enforcement "${appeal.enforcementId}"`, state);
  // Only duration-changing decisions (reduced, overturned) require the
  // enforcement to still be active; an upheld decision may land after the
  // enforcement already expired.
  if (outcome !== "upheld" && enforcement.status !== "active") {
    return failure("enforcement-not-active", `enforcement "${enforcement.enforcementId}" is not active`, state);
  }
  if (outcome === "reduced") {
    if (enforcement.action === "warning") return failure("invalid-decision", "warnings have no duration to reduce", state);
    if (enforcement.action === "temporary-hold") {
      if (adjustedDurationMs < MIN_TEMPORARY_HOLD_MS || adjustedDurationMs > state.policy.temporaryHoldMaxDurationMs) {
        return failure(
          "invalid-decision",
          `adjustedDurationMs: temporary holds must last ${MIN_TEMPORARY_HOLD_MS}-${state.policy.temporaryHoldMaxDurationMs} ms`,
          state
        );
      }
    } else {
      const tier = state.policy.tiers.find(entry => entry.severity === enforcement.severity);
      if (!tier || adjustedDurationMs < tier.minDurationMs || adjustedDurationMs > tier.maxDurationMs) {
        return failure(
          "invalid-decision",
          `adjustedDurationMs: ${enforcement.severity} suspensions must last ${tier ? `${tier.minDurationMs}-${tier.maxDurationMs}` : "?"} ms`,
          state
        );
      }
    }
  }

  const updatedAppeal = {
    ...appeal,
    status: outcome,
    decision: { outcome, decidedBy, decidedAtMs, summary: decision.summary, adjustedDurationMs }
  };
  let updatedEnforcements = state.enforcements;
  if (outcome === "reduced") {
    updatedEnforcements = state.enforcements.map(record =>
      record.enforcementId === enforcement.enforcementId
        ? { ...record, durationMs: adjustedDurationMs, expiresAtMs: record.issuedAtMs + adjustedDurationMs }
        : record
    );
  } else if (outcome === "overturned") {
    updatedEnforcements = state.enforcements.map(record =>
      record.enforcementId === enforcement.enforcementId
        ? { ...record, status: "overturned", resolvedAtMs: decidedAtMs }
        : record
    );
  }
  const updatedAppeals = state.appeals.map(record =>
    record.appealId === appeal.appealId ? updatedAppeal : record
  );
  const nextState = { ...state, enforcements: updatedEnforcements, appeals: updatedAppeals };
  const nextErrors = validateModerationState(nextState);
  if (nextErrors.length) return failure("invalid-state", nextErrors[0], state);
  return { ok: true, code: "appeal-decided", error: "", appeal: clone(updatedAppeal), state: nextState };
}

// ---- Revocation ----

export function revokeEnforcement(state, enforcementId, now) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (typeof enforcementId !== "string") return failure("invalid-request", "enforcementId must be a string", state);
  const enforcement = findEnforcementRecord(state, enforcementId);
  if (!enforcement) return failure("unknown-enforcement", `no matching enforcement "${enforcementId}"`, state);
  if (enforcement.status !== "active") return failure("enforcement-not-active", `enforcement "${enforcementId}" is not active`, state);
  const resolvedAtMs = isTimestamp(now) ? now : enforcement.issuedAtMs;
  if (resolvedAtMs < enforcement.issuedAtMs) return failure("invalid-request", "now: must not be before issuedAtMs", state);
  const updated = state.enforcements.map(record =>
    record.enforcementId === enforcementId ? { ...record, status: "revoked", resolvedAtMs } : record
  );
  const nextState = { ...state, enforcements: updated };
  const errors = validateModerationState(nextState);
  if (errors.length) return failure("invalid-state", errors[0], state);
  const revoked = updated.find(record => record.enforcementId === enforcementId);
  return { ok: true, code: "enforcement-revoked", error: "", enforcement: clone(revoked), state: nextState };
}

// ---- Expiry ----

export function expireDue(state, now) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const nowMs = isTimestamp(now) ? now : 0;
  let changed = false;
  const enforcements = state.enforcements.map(record => {
    if (record.status === "active" && record.action !== "warning" && isTimestamp(record.expiresAtMs) && record.expiresAtMs <= nowMs) {
      changed = true;
      return { ...record, status: "expired", resolvedAtMs: record.expiresAtMs };
    }
    return record;
  });
  if (!changed) return { ok: true, code: "no-expiry", error: "", state: clone(state) };
  const nextState = { ...state, enforcements: enforcements.map(clone) };
  const errors = validateModerationState(nextState);
  if (errors.length) return failure("invalid-state", errors[0], state);
  const expired = nextState.enforcements
    .filter(record => record.status === "expired")
    .map(record => record.enforcementId);
  return { ok: true, code: "expired", error: "", expired, state: nextState };
}

// Alias kept for callers that use the domain term "process expiry".
export const processExpiry = expireDue;

// ---- Query helpers ----

export function getEnforcementsForAccount(state, targetAccountId) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const accountCheck = checkAccountQuery(targetAccountId);
  if (!accountCheck.ok) return failure(accountCheck.code, accountCheck.error, state);
  const enforcements = (state.enforcements || [])
    .filter(record => record && record.targetAccountId === targetAccountId)
    .map(clone);
  return { ok: true, code: "enforcements", targetAccountId, enforcements };
}

export function getActiveEnforcements(state, targetAccountId, now) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const accountCheck = checkAccountQuery(targetAccountId);
  if (!accountCheck.ok) return failure(accountCheck.code, accountCheck.error, state);
  const nowCheck = checkNowQuery(now);
  if (!nowCheck.ok) return failure(nowCheck.code, nowCheck.error, state);
  const nowMs = nowCheck.nowMs;
  const enforcements = (state.enforcements || [])
    .filter(record => record && record.targetAccountId === targetAccountId && record.status === "active")
    .filter(record =>
      record.action === "warning" ||
      record.expiresAtMs === null ||
      nowMs === null ||
      record.expiresAtMs > nowMs
    )
    .map(clone);
  return { ok: true, code: "active-enforcements", targetAccountId, enforcements };
}

export function getPendingAppeals(state) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const appeals = (state.appeals || []).filter(record => record && record.status === "pending").map(clone);
  return { ok: true, code: "pending-appeals", appeals };
}

export function getAppealById(state, appealId) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  if (typeof appealId !== "string" || appealId.length === 0) {
    return failure("invalid-query", "appealId: expected a non-empty string", state);
  }
  const appeal = findAppealRecord(state, appealId);
  if (!appeal) return failure("unknown-appeal", `no matching appeal "${appealId}"`, state);
  return { ok: true, code: "appeal", appeal: clone(appeal) };
}

export function getAccountStatus(state, targetAccountId, now) {
  const stateCheck = stateGuard(state);
  if (!stateCheck.ok) return failure(stateCheck.code, stateCheck.error, state);
  const activeResult = getActiveEnforcements(state, targetAccountId, now);
  if (!activeResult.ok) return activeResult;
  const active = activeResult.enforcements;
  let status = "none";
  if (active.some(record => record.action === "suspension")) status = "suspended";
  else if (active.some(record => record.action === "temporary-hold")) status = "held";
  else if (active.length > 0) status = "warned";
  return { ok: true, code: "account-status", targetAccountId, status, enforcements: active };
}
