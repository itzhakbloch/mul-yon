// Pure moderation pillar schemas and validators (M1).
// Platform-neutral: no DOM, storage, network, or WebGL dependencies.
// Defines proportional timed moderation records: warnings, short temporary
// holds, and tiered timed suspensions with stated reasons, evidence
// summaries, appeal paths, and automatic expiry instead of opaque shadowbans.

export const MODERATION_SCHEMA_VERSION = 1;

export const MS_PER_MINUTE = 60 * 1000;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

export const MODERATION_ACTIONS = Object.freeze(["warning", "temporary-hold", "suspension"]);
export const SEVERITY_LEVELS = Object.freeze(["minor", "moderate", "severe"]);
export const REASON_CODES = Object.freeze([
  "harassment",
  "hate-speech",
  "spam",
  "fraud",
  "impersonation",
  "safety",
  "other"
]);
export const EVIDENCE_SOURCES = Object.freeze(["player-report", "automated-signal", "moderator-observation"]);
export const ENFORCEMENT_STATUSES = Object.freeze(["active", "expired", "revoked", "overturned"]);
export const APPEAL_STATUSES = Object.freeze(["pending", "upheld", "reduced", "overturned"]);
export const APPEAL_OUTCOMES = Object.freeze(["upheld", "reduced", "overturned"]);

export const MIN_TEMPORARY_HOLD_MS = 15 * MS_PER_MINUTE;
export const MAX_TEMPORARY_HOLD_MS = 24 * MS_PER_HOUR;
export const MIN_SUSPENSION_MS = MS_PER_HOUR;
export const MAX_SUSPENSION_MS = 90 * MS_PER_DAY;
export const MIN_APPEAL_WINDOW_MS = MS_PER_HOUR;
export const MAX_APPEAL_WINDOW_MS = 90 * MS_PER_DAY;
export const DEFAULT_APPEAL_WINDOW_MS = 14 * MS_PER_DAY;

export const MAX_ENFORCEMENT_RECORDS = 500;
export const MAX_APPEAL_RECORDS = 500;
// Largest id serial allowed by the id patterns (4-12 digits).
export const MAX_ENFORCEMENT_ID_SERIAL = 999999999999;
export const MAX_APPEAL_ID_SERIAL = 999999999999;

export const MIN_PUBLIC_REASON_CHARS = 10;
export const MAX_PUBLIC_REASON_CHARS = 500;
export const MIN_EVIDENCE_SUMMARY_CHARS = 10;
export const MAX_EVIDENCE_SUMMARY_CHARS = 500;
export const MAX_EVIDENCE_REFERENCES = 8;
export const MIN_APPEAL_STATEMENT_CHARS = 10;
export const MAX_APPEAL_STATEMENT_CHARS = 1000;
export const MIN_DECISION_SUMMARY_CHARS = 10;
export const MAX_DECISION_SUMMARY_CHARS = 500;

const DEFAULT_TIER_DEFINITIONS = Object.freeze([
  Object.freeze({ severity: "minor", minDurationMs: MS_PER_DAY, maxDurationMs: 3 * MS_PER_DAY }),
  Object.freeze({ severity: "moderate", minDurationMs: 3 * MS_PER_DAY, maxDurationMs: 14 * MS_PER_DAY }),
  Object.freeze({ severity: "severe", minDurationMs: 14 * MS_PER_DAY, maxDurationMs: 90 * MS_PER_DAY })
]);

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ACCOUNT_ID_PATTERN = /^acct-[0-9]{4,12}$/;
const ENFORCEMENT_ID_PATTERN = /^enf-[0-9]{4,12}$/;
const APPEAL_ID_PATTERN = /^app-[0-9]{4,12}$/;

const POLICY_KEYS = new Set(["version", "tiers", "temporaryHoldMaxDurationMs", "appealWindowMs"]);
const TIER_KEYS = new Set(["severity", "minDurationMs", "maxDurationMs"]);
const EVIDENCE_KEYS = new Set(["summary", "observedAtMs", "source", "referenceIds"]);
const RECORD_KEYS = new Set([
  "version",
  "enforcementId",
  "targetAccountId",
  "action",
  "severity",
  "reasonCode",
  "publicReason",
  "evidence",
  "issuedBy",
  "issuedAtMs",
  "durationMs",
  "expiresAtMs",
  "status",
  "resolvedAtMs",
  "contextTags"
]);
const APPEAL_KEYS = new Set([
  "version",
  "appealId",
  "enforcementId",
  "targetAccountId",
  "statement",
  "submittedAtMs",
  "status",
  "decision",
  "contextTags"
]);
const DECISION_KEYS = new Set(["outcome", "decidedBy", "decidedAtMs", "summary", "adjustedDurationMs"]);
const STATE_KEYS = new Set(["version", "policy", "nextEnforcementNumber", "nextAppealNumber", "enforcements", "appeals"]);
// Optional fields (explicit defaults are applied by engines; absence is allowed).
const OPTIONAL_RECORD_KEYS = new Set(["contextTags"]);

// Zone context tags: Non-Combat Safe Zones vs PvP zones.
export const CONTEXT_ZONE_TYPES = Object.freeze(["non-combat-safe-zone", "pvp-zone"]);

// Raw PII / biometric field names are never accepted on records, requests,
// evidence, or decisions.
export const RAW_PII_FIELD_NAMES = new Set([
  "biometricData",
  "biometric",
  "rawPii",
  "pii",
  "email",
  "phone",
  "fullName",
  "realName",
  "identityCard",
  "governmentId",
  "irisImage",
  "rawIris",
  "irisCode",
  "biometricSample",
  "template",
  "dateOfBirth",
  "socialId"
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

function isMember(list, value) {
  return typeof value === "string" && list.includes(value);
}

// Account ids are queried by engine helpers too, so expose the check instead
// of duplicating the pattern outside this module.
export function isValidAccountId(value) {
  return typeof value === "string" && ACCOUNT_ID_PATTERN.test(value);
}

function checkKeys(value, allowed, label, errors, optionalKeys = new Set()) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (!(key in value) && !optionalKeys.has(key)) errors.push(`${label}.${key}: missing field`);
  }
}

// Collects paths (e.g. "biometricData", "evidence.email") of raw PII /
// biometric field names anywhere inside a value.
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
    errors.push(`${label}.${field}: raw PII/biometric fields are not allowed`);
  }
}

function appendContextTagsErrors(value, label, errors) {
  if (!isPlainObject(value) || !("contextTags" in value)) return;
  if (!Array.isArray(value.contextTags)) {
    errors.push(`${label}.contextTags: expected an array`);
    return;
  }
  const seen = new Set();
  for (let index = 0; index < value.contextTags.length; index += 1) {
    const tag = value.contextTags[index];
    if (!isMember(CONTEXT_ZONE_TYPES, tag)) {
      errors.push(`${label}.contextTags[${index}]: expected one of ${CONTEXT_ZONE_TYPES.join(", ")}`);
    } else if (seen.has(tag)) {
      errors.push(`${label}.contextTags[${index}]: duplicate zone tag "${tag}"`);
    } else {
      seen.add(tag);
    }
  }
}

export function createDefaultModerationPolicy() {
  return {
    version: MODERATION_SCHEMA_VERSION,
    tiers: DEFAULT_TIER_DEFINITIONS.map(tier => ({
      severity: tier.severity,
      minDurationMs: tier.minDurationMs,
      maxDurationMs: tier.maxDurationMs
    })),
    temporaryHoldMaxDurationMs: MAX_TEMPORARY_HOLD_MS,
    appealWindowMs: DEFAULT_APPEAL_WINDOW_MS
  };
}

export function validateModerationPolicy(policy) {
  const errors = [];
  if (!isPlainObject(policy)) return ["policy: expected a plain object"];
  checkKeys(policy, POLICY_KEYS, "policy", errors);
  if (policy.version !== MODERATION_SCHEMA_VERSION) {
    errors.push(`policy.version: expected ${MODERATION_SCHEMA_VERSION}`);
  }
  if (!Array.isArray(policy.tiers)) {
    errors.push("policy.tiers: expected an array");
  } else {
    if (policy.tiers.length !== SEVERITY_LEVELS.length) {
      errors.push(`policy.tiers: expected exactly ${SEVERITY_LEVELS.length} tiers (${SEVERITY_LEVELS.join(", ")})`);
    }
    let previousMax = null;
    for (let index = 0; index < policy.tiers.length; index += 1) {
      const tier = policy.tiers[index];
      const label = `policy.tiers[${index}]`;
      if (!isPlainObject(tier)) {
        errors.push(`${label}: expected a plain object`);
        previousMax = null;
        continue;
      }
      checkKeys(tier, TIER_KEYS, label, errors);
      const expectedSeverity = SEVERITY_LEVELS[index];
      if (expectedSeverity && tier.severity !== expectedSeverity) {
        errors.push(`${label}.severity: expected "${expectedSeverity}" in ascending severity order`);
      }
      const minValid = Number.isInteger(tier.minDurationMs) && tier.minDurationMs >= MIN_SUSPENSION_MS;
      const maxValid = Number.isInteger(tier.maxDurationMs) && tier.maxDurationMs <= MAX_SUSPENSION_MS;
      if (!minValid) errors.push(`${label}.minDurationMs: expected an integer of at least ${MIN_SUSPENSION_MS}`);
      if (!maxValid) errors.push(`${label}.maxDurationMs: expected an integer of at most ${MAX_SUSPENSION_MS}`);
      if (minValid && maxValid) {
        if (tier.maxDurationMs < tier.minDurationMs) {
          errors.push(`${label}.maxDurationMs: must not be less than minDurationMs`);
          previousMax = null;
        } else {
          if (previousMax !== null && tier.minDurationMs < previousMax) {
            errors.push(`${label}.minDurationMs: tiers must be ordered and non-overlapping`);
          }
          previousMax = tier.maxDurationMs;
        }
      } else {
        previousMax = null;
      }
    }
  }
  if (
    !Number.isInteger(policy.temporaryHoldMaxDurationMs) ||
    policy.temporaryHoldMaxDurationMs < MIN_TEMPORARY_HOLD_MS ||
    policy.temporaryHoldMaxDurationMs > MAX_TEMPORARY_HOLD_MS
  ) {
    errors.push(`policy.temporaryHoldMaxDurationMs: expected an integer from ${MIN_TEMPORARY_HOLD_MS} to ${MAX_TEMPORARY_HOLD_MS}`);
  }
  if (
    !Number.isInteger(policy.appealWindowMs) ||
    policy.appealWindowMs < MIN_APPEAL_WINDOW_MS ||
    policy.appealWindowMs > MAX_APPEAL_WINDOW_MS
  ) {
    errors.push(`policy.appealWindowMs: expected an integer from ${MIN_APPEAL_WINDOW_MS} to ${MAX_APPEAL_WINDOW_MS}`);
  }
  return errors;
}

function appendEvidenceErrors(evidence, label, errors) {
  if (!isPlainObject(evidence)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(evidence, EVIDENCE_KEYS, label, errors);
  if (!isPrintableText(evidence.summary, MIN_EVIDENCE_SUMMARY_CHARS, MAX_EVIDENCE_SUMMARY_CHARS)) {
    errors.push(`${label}.summary: expected ${MIN_EVIDENCE_SUMMARY_CHARS}-${MAX_EVIDENCE_SUMMARY_CHARS} printable characters`);
  }
  if (!isTimestamp(evidence.observedAtMs)) {
    errors.push(`${label}.observedAtMs: expected a non-negative integer`);
  }
  if (!isMember(EVIDENCE_SOURCES, evidence.source)) {
    errors.push(`${label}.source: expected one of ${EVIDENCE_SOURCES.join(", ")}`);
  }
  if (!Array.isArray(evidence.referenceIds)) {
    errors.push(`${label}.referenceIds: expected an array`);
  } else {
    if (evidence.referenceIds.length > MAX_EVIDENCE_REFERENCES) {
      errors.push(`${label}.referenceIds: at most ${MAX_EVIDENCE_REFERENCES} references are allowed`);
    }
    const seen = new Set();
    for (let index = 0; index < evidence.referenceIds.length; index += 1) {
      const reference = evidence.referenceIds[index];
      const referenceLabel = `${label}.referenceIds[${index}]`;
      if (!isKebabId(reference, 64)) {
        errors.push(`${referenceLabel}: expected a kebab-case identifier of at most 64 characters`);
      } else if (seen.has(reference)) {
        errors.push(`${referenceLabel}: duplicate reference "${reference}"`);
      } else {
        seen.add(reference);
      }
    }
  }
}

export function validateEvidenceSummary(evidence) {
  const errors = [];
  appendEvidenceErrors(evidence, "evidence", errors);
  return errors;
}

function appendEnforcementErrors(record, policy, label, errors) {
  if (!isPlainObject(record)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(record, RECORD_KEYS, label, errors, OPTIONAL_RECORD_KEYS);
  appendRawPiiErrors(record, label, errors);
  appendContextTagsErrors(record, label, errors);
  if (record.version !== MODERATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${MODERATION_SCHEMA_VERSION}`);
  }
  if (typeof record.enforcementId !== "string" || !ENFORCEMENT_ID_PATTERN.test(record.enforcementId)) {
    errors.push(`${label}.enforcementId: expected an id such as enf-0001`);
  }
  if (!isValidAccountId(record.targetAccountId)) {
    errors.push(`${label}.targetAccountId: expected an id such as acct-0001`);
  }
  if (!isMember(MODERATION_ACTIONS, record.action)) {
    errors.push(`${label}.action: expected one of ${MODERATION_ACTIONS.join(", ")}`);
  }
  if (!isMember(SEVERITY_LEVELS, record.severity)) {
    errors.push(`${label}.severity: expected one of ${SEVERITY_LEVELS.join(", ")}`);
  }
  if (!isMember(REASON_CODES, record.reasonCode)) {
    errors.push(`${label}.reasonCode: expected one of ${REASON_CODES.join(", ")}`);
  }
  if (!isPrintableText(record.publicReason, MIN_PUBLIC_REASON_CHARS, MAX_PUBLIC_REASON_CHARS)) {
    errors.push(`${label}.publicReason: expected ${MIN_PUBLIC_REASON_CHARS}-${MAX_PUBLIC_REASON_CHARS} printable characters`);
  }
  appendEvidenceErrors(record.evidence, `${label}.evidence`, errors);
  if (!isKebabId(record.issuedBy, 48)) {
    errors.push(`${label}.issuedBy: expected a kebab-case identifier of at most 48 characters`);
  }
  const issuedValid = isTimestamp(record.issuedAtMs);
  if (!issuedValid) {
    errors.push(`${label}.issuedAtMs: expected a non-negative integer`);
  }
  if (
    isPlainObject(record.evidence) &&
    issuedValid &&
    isTimestamp(record.evidence.observedAtMs) &&
    record.evidence.observedAtMs > record.issuedAtMs
  ) {
    errors.push(`${label}.evidence.observedAtMs: must not be after issuedAtMs`);
  }
  const durationValid = Number.isInteger(record.durationMs) && record.durationMs >= 0;
  if (!durationValid) {
    errors.push(`${label}.durationMs: expected a non-negative integer`);
  }
  if (record.expiresAtMs !== null && !isTimestamp(record.expiresAtMs)) {
    errors.push(`${label}.expiresAtMs: expected null or a non-negative integer`);
  }

  if (record.action === "warning") {
    if (durationValid && record.durationMs !== 0) {
      errors.push(`${label}.durationMs: warnings must have zero duration`);
    }
    if (record.expiresAtMs !== null) {
      errors.push(`${label}.expiresAtMs: warnings have no expiry and must use null`);
    }
  } else if (record.action === "temporary-hold") {
    if (policy && Number.isInteger(policy.temporaryHoldMaxDurationMs) && durationValid) {
      if (record.durationMs < MIN_TEMPORARY_HOLD_MS || record.durationMs > policy.temporaryHoldMaxDurationMs) {
        errors.push(`${label}.durationMs: temporary holds must last ${MIN_TEMPORARY_HOLD_MS}-${policy.temporaryHoldMaxDurationMs} ms`);
      }
    }
    if (issuedValid && durationValid && record.expiresAtMs !== record.issuedAtMs + record.durationMs) {
      errors.push(`${label}.expiresAtMs: must equal issuedAtMs + durationMs`);
    }
  } else if (record.action === "suspension") {
    const tier = Array.isArray(policy?.tiers)
      ? policy.tiers.find(entry => isPlainObject(entry) && entry.severity === record.severity)
      : null;
    if (tier && Number.isInteger(tier.minDurationMs) && Number.isInteger(tier.maxDurationMs) && durationValid) {
      if (record.durationMs < tier.minDurationMs || record.durationMs > tier.maxDurationMs) {
        errors.push(`${label}.durationMs: ${record.severity} suspensions must last ${tier.minDurationMs}-${tier.maxDurationMs} ms`);
      }
    }
    if (issuedValid && durationValid && record.expiresAtMs !== record.issuedAtMs + record.durationMs) {
      errors.push(`${label}.expiresAtMs: must equal issuedAtMs + durationMs`);
    }
  }

  if (!isMember(ENFORCEMENT_STATUSES, record.status)) {
    errors.push(`${label}.status: expected one of ${ENFORCEMENT_STATUSES.join(", ")}`);
  }
  if (record.resolvedAtMs !== null && !isTimestamp(record.resolvedAtMs)) {
    errors.push(`${label}.resolvedAtMs: expected null or a non-negative integer`);
  }
  if (record.status === "active") {
    if (record.resolvedAtMs !== null) {
      errors.push(`${label}.resolvedAtMs: active enforcements must use null`);
    }
  } else if (isMember(ENFORCEMENT_STATUSES, record.status)) {
    if (!isTimestamp(record.resolvedAtMs)) {
      errors.push(`${label}.resolvedAtMs: resolved enforcements must record a timestamp`);
    } else {
      if (issuedValid && record.resolvedAtMs < record.issuedAtMs) {
        errors.push(`${label}.resolvedAtMs: must not be before issuedAtMs`);
      }
      if (record.status === "expired") {
        if (record.expiresAtMs === null) {
          errors.push(`${label}.status: only timed enforcements can expire`);
        } else if (isTimestamp(record.expiresAtMs) && record.resolvedAtMs !== record.expiresAtMs) {
          errors.push(`${label}.resolvedAtMs: expired enforcements resolve at expiresAtMs`);
        }
      }
    }
  }
}

export function validateEnforcementRecord(record, policy = createDefaultModerationPolicy()) {
  const policyErrors = validateModerationPolicy(policy);
  if (policyErrors.length) return policyErrors;
  const errors = [];
  appendEnforcementErrors(record, policy, "enforcement", errors);
  return errors;
}

function appendAppealErrors(appeal, label, errors) {
  if (!isPlainObject(appeal)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(appeal, APPEAL_KEYS, label, errors, OPTIONAL_RECORD_KEYS);
  appendRawPiiErrors(appeal, label, errors);
  appendContextTagsErrors(appeal, label, errors);
  if (appeal.version !== MODERATION_SCHEMA_VERSION) {
    errors.push(`${label}.version: expected ${MODERATION_SCHEMA_VERSION}`);
  }
  if (typeof appeal.appealId !== "string" || !APPEAL_ID_PATTERN.test(appeal.appealId)) {
    errors.push(`${label}.appealId: expected an id such as app-0001`);
  }
  if (typeof appeal.enforcementId !== "string" || !ENFORCEMENT_ID_PATTERN.test(appeal.enforcementId)) {
    errors.push(`${label}.enforcementId: expected an id such as enf-0001`);
  }
  if (!isValidAccountId(appeal.targetAccountId)) {
    errors.push(`${label}.targetAccountId: expected an id such as acct-0001`);
  }
  if (!isPrintableText(appeal.statement, MIN_APPEAL_STATEMENT_CHARS, MAX_APPEAL_STATEMENT_CHARS)) {
    errors.push(`${label}.statement: expected ${MIN_APPEAL_STATEMENT_CHARS}-${MAX_APPEAL_STATEMENT_CHARS} printable characters`);
  }
  const submittedValid = isTimestamp(appeal.submittedAtMs);
  if (!submittedValid) {
    errors.push(`${label}.submittedAtMs: expected a non-negative integer`);
  }
  const statusValid = isMember(APPEAL_STATUSES, appeal.status);
  if (!statusValid) {
    errors.push(`${label}.status: expected one of ${APPEAL_STATUSES.join(", ")}`);
  }
  if (appeal.status === "pending") {
    if (appeal.decision !== null) {
      errors.push(`${label}.decision: pending appeals must use null`);
    }
  } else if (statusValid) {
    if (!isPlainObject(appeal.decision)) {
      errors.push(`${label}.decision: decided appeals require a decision object`);
    } else {
      const decision = appeal.decision;
      const decisionLabel = `${label}.decision`;
      checkKeys(decision, DECISION_KEYS, decisionLabel, errors);
      if (!isMember(APPEAL_OUTCOMES, decision.outcome)) {
        errors.push(`${decisionLabel}.outcome: expected one of ${APPEAL_OUTCOMES.join(", ")}`);
      } else if (decision.outcome !== appeal.status) {
        errors.push(`${decisionLabel}.outcome: must match appeal status "${appeal.status}"`);
      }
      if (!isKebabId(decision.decidedBy, 48)) {
        errors.push(`${decisionLabel}.decidedBy: expected a kebab-case identifier of at most 48 characters`);
      }
      const decidedValid = isTimestamp(decision.decidedAtMs);
      if (!decidedValid) {
        errors.push(`${decisionLabel}.decidedAtMs: expected a non-negative integer`);
      } else if (submittedValid && decision.decidedAtMs < appeal.submittedAtMs) {
        errors.push(`${decisionLabel}.decidedAtMs: must not be before submittedAtMs`);
      }
      if (!isPrintableText(decision.summary, MIN_DECISION_SUMMARY_CHARS, MAX_DECISION_SUMMARY_CHARS)) {
        errors.push(`${decisionLabel}.summary: expected ${MIN_DECISION_SUMMARY_CHARS}-${MAX_DECISION_SUMMARY_CHARS} printable characters`);
      }
      if (decision.outcome === "reduced") {
        if (
          !Number.isInteger(decision.adjustedDurationMs) ||
          decision.adjustedDurationMs <= 0 ||
          decision.adjustedDurationMs > MAX_SUSPENSION_MS
        ) {
          errors.push(`${decisionLabel}.adjustedDurationMs: reduced appeals require a positive integer duration of at most ${MAX_SUSPENSION_MS} ms`);
        }
      } else if (decision.adjustedDurationMs !== null) {
        errors.push(`${decisionLabel}.adjustedDurationMs: only reduced appeals may set a duration and must otherwise use null`);
      }
    }
  }
}

export function validateAppeal(appeal) {
  const errors = [];
  appendAppealErrors(appeal, "appeal", errors);
  return errors;
}

export function createModerationState(policy = createDefaultModerationPolicy()) {
  const policyErrors = validateModerationPolicy(policy);
  if (policyErrors.length) {
    throw new Error(`Invalid moderation policy: ${policyErrors.join("; ")}`);
  }
  return {
    version: MODERATION_SCHEMA_VERSION,
    policy: structuredClone(policy),
    nextEnforcementNumber: 1,
    nextAppealNumber: 1,
    enforcements: [],
    appeals: []
  };
}

export function validateModerationState(state) {
  const errors = [];
  if (!isPlainObject(state)) return ["state: expected a plain object"];
  checkKeys(state, STATE_KEYS, "state", errors);
  if (state.version !== MODERATION_SCHEMA_VERSION) {
    errors.push(`state.version: expected ${MODERATION_SCHEMA_VERSION}`);
  }
  const policyErrors = validateModerationPolicy(state.policy);
  errors.push(...policyErrors);
  const policyValid = policyErrors.length === 0;
  const nextEnforcementValid =
    Number.isInteger(state.nextEnforcementNumber) &&
    state.nextEnforcementNumber >= 1 &&
    state.nextEnforcementNumber <= MAX_ENFORCEMENT_ID_SERIAL + 1;
  if (!nextEnforcementValid) {
    errors.push(`state.nextEnforcementNumber: expected an integer from 1 to ${MAX_ENFORCEMENT_ID_SERIAL + 1}`);
  }
  const nextAppealValid =
    Number.isInteger(state.nextAppealNumber) &&
    state.nextAppealNumber >= 1 &&
    state.nextAppealNumber <= MAX_APPEAL_ID_SERIAL + 1;
  if (!nextAppealValid) {
    errors.push(`state.nextAppealNumber: expected an integer from 1 to ${MAX_APPEAL_ID_SERIAL + 1}`);
  }

  const enforcementMap = new Map();
  if (!Array.isArray(state.enforcements)) {
    errors.push("state.enforcements: expected an array");
  } else {
    if (state.enforcements.length > MAX_ENFORCEMENT_RECORDS) {
      errors.push(`state.enforcements: at most ${MAX_ENFORCEMENT_RECORDS} records are allowed`);
    }
    for (let index = 0; index < state.enforcements.length; index += 1) {
      const record = state.enforcements[index];
      const label = `state.enforcements[${index}]`;
      if (!isPlainObject(record)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      if (policyValid) {
        appendEnforcementErrors(record, state.policy, label, errors);
      }
      if (typeof record.enforcementId === "string" && ENFORCEMENT_ID_PATTERN.test(record.enforcementId)) {
        if (enforcementMap.has(record.enforcementId)) {
          errors.push(`${label}.enforcementId: duplicate enforcement "${record.enforcementId}"`);
        } else {
          enforcementMap.set(record.enforcementId, { record, label });
        }
        if (nextEnforcementValid) {
          const serial = Number(record.enforcementId.slice(4));
          if (serial >= state.nextEnforcementNumber) {
            errors.push(`${label}.enforcementId: serial must be below nextEnforcementNumber`);
          }
        }
      }
    }
  }

  const appealEntries = [];
  const seenAppealIds = new Set();
  if (!Array.isArray(state.appeals)) {
    errors.push("state.appeals: expected an array");
  } else {
    if (state.appeals.length > MAX_APPEAL_RECORDS) {
      errors.push(`state.appeals: at most ${MAX_APPEAL_RECORDS} records are allowed`);
    }
    for (let index = 0; index < state.appeals.length; index += 1) {
      const appeal = state.appeals[index];
      const label = `state.appeals[${index}]`;
      if (!isPlainObject(appeal)) {
        errors.push(`${label}: expected a plain object`);
        continue;
      }
      appendAppealErrors(appeal, label, errors);
      appealEntries.push({ appeal, label });
      if (typeof appeal.appealId === "string" && APPEAL_ID_PATTERN.test(appeal.appealId)) {
        if (seenAppealIds.has(appeal.appealId)) {
          errors.push(`${label}.appealId: duplicate appeal "${appeal.appealId}"`);
        } else {
          seenAppealIds.add(appeal.appealId);
        }
        if (nextAppealValid) {
          const serial = Number(appeal.appealId.slice(4));
          if (serial >= state.nextAppealNumber) {
            errors.push(`${label}.appealId: serial must be below nextAppealNumber`);
          }
        }
      }
    }
  }

  if (policyValid && Array.isArray(state.enforcements)) {
    const seenEnforcementAppeals = new Set();
    for (const { appeal, label } of appealEntries) {
      if (typeof appeal.enforcementId !== "string" || !ENFORCEMENT_ID_PATTERN.test(appeal.enforcementId)) continue;
      if (seenEnforcementAppeals.has(appeal.enforcementId)) {
        errors.push(`${label}.enforcementId: only one appeal is allowed per enforcement`);
      } else {
        seenEnforcementAppeals.add(appeal.enforcementId);
      }
      const target = enforcementMap.get(appeal.enforcementId);
      if (!target) {
        errors.push(`${label}.enforcementId: no matching enforcement`);
        continue;
      }
      const record = target.record;
      if (appeal.targetAccountId !== record.targetAccountId) {
        errors.push(`${label}.targetAccountId: must match the enforcement targetAccountId`);
      }
      if (isTimestamp(appeal.submittedAtMs) && isTimestamp(record.issuedAtMs)) {
        if (appeal.submittedAtMs < record.issuedAtMs) {
          errors.push(`${label}.submittedAtMs: must not be before the enforcement was issued`);
        } else if (appeal.submittedAtMs > record.issuedAtMs + state.policy.appealWindowMs) {
          errors.push(`${label}.submittedAtMs: appeal window of ${state.policy.appealWindowMs} ms has elapsed`);
        }
      }
      const decision = isPlainObject(appeal.decision) ? appeal.decision : null;
      if (!decision) continue;
      if (decision.outcome === "overturned") {
        if (record.status !== "overturned") {
          errors.push(`${label}.decision.outcome: overturned appeals require the enforcement status to be "overturned"`);
        }
        if (record.resolvedAtMs !== decision.decidedAtMs) {
          errors.push(`${label}.decision.decidedAtMs: overturned enforcements must resolve at decidedAtMs`);
        }
      } else if (decision.outcome === "reduced") {
        if (record.action === "warning") {
          errors.push(`${label}.decision.adjustedDurationMs: warnings have no duration to reduce`);
        } else {
          if (record.durationMs !== decision.adjustedDurationMs) {
            errors.push(`${label}.decision.adjustedDurationMs: enforcement durationMs must match the reduced duration`);
          }
          if (
            isTimestamp(record.issuedAtMs) &&
            record.expiresAtMs !== record.issuedAtMs + decision.adjustedDurationMs
          ) {
            errors.push(`${label}.decision.adjustedDurationMs: enforcement expiresAtMs must equal issuedAtMs + adjustedDurationMs`);
          }
        }
        if (record.status === "overturned") {
          errors.push(`${label}.decision.outcome: reduced appeals cannot target an overturned enforcement`);
        }
      }
    }
    for (const { record, label } of enforcementMap.values()) {
      if (record.status !== "overturned") continue;
      const appealEntry = appealEntries.find(entry => entry.appeal.enforcementId === record.enforcementId);
      const decision = appealEntry && isPlainObject(appealEntry.appeal.decision) ? appealEntry.appeal.decision : null;
      if (!decision || decision.outcome !== "overturned") {
        errors.push(`${label}.status: overturned enforcements require an overturned appeal`);
      }
    }
  }

  return errors;
}

// ---- Versioned state persistence (M3) ----
// JSON round-tripping follows the repository account-store pattern: parse
// always returns a valid, detached state (falling back to a fresh state on
// corrupt, wrong-version, incomplete, or unsafe payloads) and serialize
// refuses to write an invalid state.

export function serializeModerationState(state) {
  const errors = validateModerationState(state);
  if (errors.length) throw new Error(`Invalid moderation state: ${errors.join("; ")}`);
  return JSON.stringify(state);
}

export function parseModerationState(raw, fallbackPolicy = createDefaultModerationPolicy()) {
  // Throws only when fallbackPolicy itself is invalid (a caller bug); every
  // payload problem falls back safely.
  const empty = createModerationState(fallbackPolicy);
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (!isPlainObject(data) || data.version !== MODERATION_SCHEMA_VERSION) return empty;
  // Never resurrect raw PII/biometric payloads from storage, even if the
  // remaining record shape would validate.
  if (findRawPiiFields(data).length) return empty;
  if (validateModerationState(data).length) return empty;
  return structuredClone(data);
}
