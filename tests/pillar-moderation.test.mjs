import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  APPEAL_OUTCOMES,
  APPEAL_STATUSES,
  CONTEXT_ZONE_TYPES,
  DEFAULT_APPEAL_WINDOW_MS,
  EVIDENCE_SOURCES,
  ENFORCEMENT_STATUSES,
  MAX_APPEAL_RECORDS,
  MAX_ENFORCEMENT_RECORDS,
  MAX_EVIDENCE_REFERENCES,
  MAX_APPEAL_ID_SERIAL,
  MAX_ENFORCEMENT_ID_SERIAL,
  MAX_SUSPENSION_MS,
  MAX_TEMPORARY_HOLD_MS,
  MIN_APPEAL_WINDOW_MS,
  MIN_SUSPENSION_MS,
  MIN_TEMPORARY_HOLD_MS,
  MODERATION_ACTIONS,
  MODERATION_SCHEMA_VERSION,
  MS_PER_DAY,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  REASON_CODES,
  SEVERITY_LEVELS,
  createDefaultModerationPolicy,
  createModerationState,
  findRawPiiFields,
  isValidAccountId,
  parseModerationState,
  serializeModerationState,
  validateAppeal,
  validateEnforcementRecord,
  validateEvidenceSummary,
  validateModerationPolicy,
  validateModerationState
} from "../public/src/pillars/moderation/schema.js";
import {
  decideAppeal,
  expireDue,
  fileAppeal,
  getAccountStatus,
  getActiveEnforcements,
  getAppealById,
  getEnforcementsForAccount,
  getPendingAppeals,
  issueEnforcement,
  issueIncident,
  processExpiry,
  revokeEnforcement
} from "../public/src/pillars/moderation/engine.js";
import {
  MODERATION_LOCALES,
  createModerationLocaleAdapter,
  resolveModerationReasonCode,
  resolveZoneTag
} from "../public/src/pillars/moderation/locale.js";
import {
  MODERATION_PILLAR_ID,
  MODERATION_PILLAR_STATUSES,
  MODERATION_PILLAR_VERSION,
  dispose,
  getModerationPillarLocale,
  init,
  update
} from "../public/src/pillars/moderation/index.js";

const clone = value => structuredClone(value);

function assertError(errors, fragment, label = "validation") {
  assert.ok(Array.isArray(errors), `${label}: expected an error array`);
  assert.ok(
    errors.some(error => error.includes(fragment)),
    `${label}: expected an error containing "${fragment}", got: ${errors.join(" | ") || "(none)"}`
  );
}

// ---- Manifest & progress docs ----
const manifest = JSON.parse(
  readFileSync(new URL("../public/src/pillars/moderation/pillar.json", import.meta.url), "utf8")
);
assert.equal(manifest.id, "moderation");
assert.equal(manifest.version, 1);
assert.equal(manifest.folder, "public/src/pillars/moderation");
assert.equal(manifest.entry, "index.js");
assert.equal(manifest.schemaModule, "schema.js");
assert.equal(manifest.tests, "tests/pillar-moderation.test.mjs");
assert.deepEqual(manifest.lifecycle.exports, ["init", "update", "dispose"]);
assert.equal(manifest.state.isolated, true);
assert.equal(manifest.state.schemaVersion, MODERATION_SCHEMA_VERSION);
assert.equal(manifest.status, "complete");
assert.deepEqual(manifest.milestones.map(milestone => milestone.id), ["M1", "M2", "M3", "M4"]);
assert.equal(manifest.milestones.find(milestone => milestone.id === "M1").status, "completed");
assert.equal(manifest.milestones.find(milestone => milestone.id === "M2").status, "completed");
assert.equal(manifest.milestones.find(milestone => milestone.id === "M3").status, "completed");
assert.equal(manifest.milestones.find(milestone => milestone.id === "M4").status, "completed");

const progress = readFileSync(
  new URL("../public/src/pillars/moderation/PROGRESS.md", import.meta.url),
  "utf8"
);
assert.ok(progress.includes("M1"));
assert.ok(progress.includes("M2"));
assert.ok(progress.includes("M3"));
assert.ok(progress.includes("M4"));

// ---- Constants ----
assert.equal(MODERATION_SCHEMA_VERSION, 1);
assert.equal(DEFAULT_APPEAL_WINDOW_MS, 14 * MS_PER_DAY);
assert.ok(MIN_TEMPORARY_HOLD_MS < MAX_TEMPORARY_HOLD_MS);
assert.ok(MIN_SUSPENSION_MS < MAX_SUSPENSION_MS);
assert.ok(MIN_APPEAL_WINDOW_MS < DEFAULT_APPEAL_WINDOW_MS);
assert.deepEqual([...MODERATION_ACTIONS], ["warning", "temporary-hold", "suspension"]);
assert.deepEqual([...SEVERITY_LEVELS], ["minor", "moderate", "severe"]);
assert.deepEqual([...APPEAL_OUTCOMES], ["upheld", "reduced", "overturned"]);
assert.ok(REASON_CODES.includes("harassment"));
assert.ok(EVIDENCE_SOURCES.includes("player-report"));
assert.ok(ENFORCEMENT_STATUSES.includes("expired"));
assert.ok(APPEAL_STATUSES.includes("pending"));
assert.ok(Object.isFrozen(MODERATION_ACTIONS));
assert.ok(Object.isFrozen(REASON_CODES));

// ---- Default policy ----
const defaultPolicy = createDefaultModerationPolicy();
assert.deepEqual(validateModerationPolicy(defaultPolicy), []);
assert.equal(defaultPolicy.tiers.length, 3);
assert.deepEqual(defaultPolicy.tiers.map(tier => tier.severity), ["minor", "moderate", "severe"]);
assert.equal(defaultPolicy.temporaryHoldMaxDurationMs, MAX_TEMPORARY_HOLD_MS);
assert.equal(defaultPolicy.appealWindowMs, DEFAULT_APPEAL_WINDOW_MS);

const mutatedDefault = createDefaultModerationPolicy();
mutatedDefault.tiers[0].maxDurationMs = 2 * MS_PER_DAY;
assert.equal(createDefaultModerationPolicy().tiers[0].maxDurationMs, 3 * MS_PER_DAY, "default policy factory must return fresh objects");

// ---- Policy validation ----
assertError(validateModerationPolicy(null), "expected a plain object");
assertError(validateModerationPolicy([]), "expected a plain object");

const badPolicyVersion = createDefaultModerationPolicy();
badPolicyVersion.version = 2;
assertError(validateModerationPolicy(badPolicyVersion), "policy.version");

const unknownPolicyField = createDefaultModerationPolicy();
unknownPolicyField.extra = true;
assertError(validateModerationPolicy(unknownPolicyField), "policy.extra: unknown field");

const missingPolicyField = createDefaultModerationPolicy();
delete missingPolicyField.appealWindowMs;
assertError(validateModerationPolicy(missingPolicyField), "policy.appealWindowMs: missing field");

const shortTiers = createDefaultModerationPolicy();
shortTiers.tiers.pop();
assertError(validateModerationPolicy(shortTiers), "expected exactly 3 tiers");

const nonArrayTiers = createDefaultModerationPolicy();
nonArrayTiers.tiers = "minor";
assertError(validateModerationPolicy(nonArrayTiers), "policy.tiers: expected an array");

const wrongTierOrder = createDefaultModerationPolicy();
wrongTierOrder.tiers.reverse();
assertError(validateModerationPolicy(wrongTierOrder), "ascending severity order");

const nonObjectTier = createDefaultModerationPolicy();
nonObjectTier.tiers[1] = null;
assertError(validateModerationPolicy(nonObjectTier), "policy.tiers[1]: expected a plain object");

const unknownTierField = createDefaultModerationPolicy();
unknownTierField.tiers[0].extra = true;
assertError(validateModerationPolicy(unknownTierField), "policy.tiers[0].extra: unknown field");

const tierTooShort = createDefaultModerationPolicy();
tierTooShort.tiers[0].minDurationMs = MIN_SUSPENSION_MS - 1;
assertError(validateModerationPolicy(tierTooShort), "policy.tiers[0].minDurationMs");

const tierTooLong = createDefaultModerationPolicy();
tierTooLong.tiers[2].maxDurationMs = MAX_SUSPENSION_MS + MS_PER_DAY;
assertError(validateModerationPolicy(tierTooLong), "policy.tiers[2].maxDurationMs");

const invertedTier = createDefaultModerationPolicy();
invertedTier.tiers[0].minDurationMs = 2 * MS_PER_DAY;
invertedTier.tiers[0].maxDurationMs = MS_PER_DAY;
assertError(validateModerationPolicy(invertedTier), "must not be less than minDurationMs");

const overlappingTiers = createDefaultModerationPolicy();
overlappingTiers.tiers[0].maxDurationMs = 5 * MS_PER_DAY;
assertError(validateModerationPolicy(overlappingTiers), "ordered and non-overlapping");

const holdPolicyTooLong = createDefaultModerationPolicy();
holdPolicyTooLong.temporaryHoldMaxDurationMs = MAX_TEMPORARY_HOLD_MS + MS_PER_HOUR;
assertError(validateModerationPolicy(holdPolicyTooLong), "policy.temporaryHoldMaxDurationMs");

const holdPolicyTooShort = createDefaultModerationPolicy();
holdPolicyTooShort.temporaryHoldMaxDurationMs = MIN_TEMPORARY_HOLD_MS - 1;
assertError(validateModerationPolicy(holdPolicyTooShort), "policy.temporaryHoldMaxDurationMs");

const narrowAppealWindow = createDefaultModerationPolicy();
narrowAppealWindow.appealWindowMs = MIN_APPEAL_WINDOW_MS - 1;
assertError(validateModerationPolicy(narrowAppealWindow), "policy.appealWindowMs");

const longAppealWindow = createDefaultModerationPolicy();
longAppealWindow.appealWindowMs = 91 * MS_PER_DAY;
assertError(validateModerationPolicy(longAppealWindow), "policy.appealWindowMs");

const customPolicy = createDefaultModerationPolicy();
customPolicy.tiers = [
  { severity: "minor", minDurationMs: MS_PER_HOUR, maxDurationMs: 2 * MS_PER_HOUR },
  { severity: "moderate", minDurationMs: 2 * MS_PER_HOUR, maxDurationMs: 4 * MS_PER_HOUR },
  { severity: "severe", minDurationMs: 4 * MS_PER_HOUR, maxDurationMs: 6 * MS_PER_HOUR }
];
assert.deepEqual(validateModerationPolicy(customPolicy), []);

const narrowHoldPolicy = createDefaultModerationPolicy();
narrowHoldPolicy.temporaryHoldMaxDurationMs = 2 * MS_PER_HOUR;
assert.deepEqual(validateModerationPolicy(narrowHoldPolicy), []);

// ---- Fixtures ----
const baseTime = 100 * MS_PER_DAY;
const baseEvidence = {
  summary: "Chat transcript shows repeated targeted insults over three minutes.",
  observedAtMs: baseTime - 5 * MS_PER_MINUTE,
  source: "player-report",
  referenceIds: ["report-0007", "chat-log-12"]
};

function makeEnforcement(overrides = {}) {
  const durationMs = "durationMs" in overrides ? overrides.durationMs : 2 * MS_PER_DAY;
  return {
    version: MODERATION_SCHEMA_VERSION,
    enforcementId: "enf-0001",
    targetAccountId: "acct-0001",
    action: "suspension",
    severity: "minor",
    reasonCode: "harassment",
    publicReason: "Targeted harassment of another player in public chat.",
    evidence: clone(baseEvidence),
    issuedBy: "moderator-0001",
    issuedAtMs: baseTime,
    durationMs,
    expiresAtMs: "expiresAtMs" in overrides ? overrides.expiresAtMs : baseTime + durationMs,
    status: "active",
    resolvedAtMs: null,
    ...overrides
  };
}

function makeAppeal(overrides = {}) {
  return {
    version: MODERATION_SCHEMA_VERSION,
    appealId: "app-0001",
    enforcementId: "enf-0001",
    targetAccountId: "acct-0001",
    statement: "I believe this was a misunderstanding; here is the surrounding context.",
    submittedAtMs: baseTime + MS_PER_DAY,
    status: "pending",
    decision: null,
    ...overrides
  };
}

function makeDecision(overrides = {}) {
  return {
    outcome: "upheld",
    decidedBy: "moderator-0002",
    decidedAtMs: baseTime + MS_PER_DAY + MS_PER_HOUR,
    summary: "Reviewed the chat logs and evidence summary carefully.",
    adjustedDurationMs: null,
    ...overrides
  };
}

// ---- Evidence summaries ----
assert.deepEqual(validateEvidenceSummary(baseEvidence), []);
assertError(validateEvidenceSummary(null), "expected a plain object");
assertError(validateEvidenceSummary({ ...clone(baseEvidence), summary: "too short" }), "evidence.summary");
assertError(validateEvidenceSummary({ ...clone(baseEvidence), summary: "bad\u0007text with control character" }), "evidence.summary");
assertError(validateEvidenceSummary({ ...clone(baseEvidence), source: "rumor" }), "evidence.source");
assertError(validateEvidenceSummary({ ...clone(baseEvidence), observedAtMs: -1 }), "evidence.observedAtMs");
assertError(validateEvidenceSummary({ ...clone(baseEvidence), referenceIds: "report-0007" }), "expected an array");

const tooManyReferences = Array.from({ length: MAX_EVIDENCE_REFERENCES + 1 }, (_, index) => `ref-${index}`);
assertError(
  validateEvidenceSummary({ ...clone(baseEvidence), referenceIds: tooManyReferences }),
  `at most ${MAX_EVIDENCE_REFERENCES} references`
);
assertError(
  validateEvidenceSummary({ ...clone(baseEvidence), referenceIds: ["report-0007", "report-0007"] }),
  "duplicate reference"
);
assertError(
  validateEvidenceSummary({ ...clone(baseEvidence), referenceIds: ["https://example.com/log"] }),
  "kebab-case identifier"
);
const unknownEvidenceField = clone(baseEvidence);
unknownEvidenceField.extra = true;
assertError(validateEvidenceSummary(unknownEvidenceField), "evidence.extra: unknown field");
const missingEvidenceField = clone(baseEvidence);
delete missingEvidenceField.source;
assertError(validateEvidenceSummary(missingEvidenceField), "evidence.source: missing field");

// ---- Enforcement records ----
const validSuspension = makeEnforcement();
const validSuspensionSnapshot = clone(validSuspension);
assert.deepEqual(validateEnforcementRecord(validSuspension, defaultPolicy), []);
assert.deepEqual(validSuspension, validSuspensionSnapshot, "validation must not mutate the record");

const validWarning = makeEnforcement({ action: "warning", durationMs: 0, expiresAtMs: null });
assert.deepEqual(validateEnforcementRecord(validWarning), []);

const validHold = makeEnforcement({
  action: "temporary-hold",
  severity: "moderate",
  durationMs: 6 * MS_PER_HOUR,
  expiresAtMs: baseTime + 6 * MS_PER_HOUR
});
assert.deepEqual(validateEnforcementRecord(validHold), []);

const expiredSuspension = makeEnforcement({ status: "expired", resolvedAtMs: baseTime + 2 * MS_PER_DAY });
assert.deepEqual(validateEnforcementRecord(expiredSuspension), []);

const revokedSuspension = makeEnforcement({ status: "revoked", resolvedAtMs: baseTime + MS_PER_HOUR });
assert.deepEqual(validateEnforcementRecord(revokedSuspension), []);

const overturnedSuspension = makeEnforcement({ status: "overturned", resolvedAtMs: baseTime + MS_PER_HOUR });
assert.deepEqual(validateEnforcementRecord(overturnedSuspension), [], "standalone record validation leaves appeal checks to state validation");

// Custom policy proportionality
const shortSuspension = makeEnforcement({ durationMs: 2 * MS_PER_HOUR });
assert.deepEqual(validateEnforcementRecord(shortSuspension, customPolicy), []);
assertError(validateEnforcementRecord(shortSuspension), "minor suspensions must last");

const threeHourHold = makeEnforcement({
  action: "temporary-hold",
  durationMs: 3 * MS_PER_HOUR,
  expiresAtMs: baseTime + 3 * MS_PER_HOUR
});
assert.deepEqual(validateEnforcementRecord(threeHourHold, defaultPolicy), []);
assertError(validateEnforcementRecord(threeHourHold, narrowHoldPolicy), "temporary holds must last");

const invalidPolicyForRecord = { ...createDefaultModerationPolicy(), version: 9 };
assertError(validateEnforcementRecord(validSuspension, invalidPolicyForRecord), "policy.version");

// Enforcement rejections
assertError(validateEnforcementRecord(null), "enforcement: expected a plain object");
assertError(validateEnforcementRecord(makeEnforcement({ version: 2 })), "enforcement.version");
assertError(validateEnforcementRecord(makeEnforcement({ enforcementId: "enf-1" })), "enforcement.enforcementId");
assertError(validateEnforcementRecord(makeEnforcement({ targetAccountId: "acct-1" })), "enforcement.targetAccountId");
assertError(validateEnforcementRecord(makeEnforcement({ action: "shadowban" })), "enforcement.action");
assertError(validateEnforcementRecord(makeEnforcement({ severity: "extreme" })), "enforcement.severity");
assertError(validateEnforcementRecord(makeEnforcement({ reasonCode: "vibes" })), "enforcement.reasonCode");
assertError(validateEnforcementRecord(makeEnforcement({ issuedBy: "Moderator One" })), "enforcement.issuedBy");
assertError(validateEnforcementRecord(makeEnforcement({ publicReason: "too short" })), "enforcement.publicReason");
assertError(validateEnforcementRecord(makeEnforcement({ publicReason: "bad\u0000reason that breaks text" })), "enforcement.publicReason");
assertError(validateEnforcementRecord(makeEnforcement({ issuedAtMs: -5 })), "enforcement.issuedAtMs");
assertError(validateEnforcementRecord(makeEnforcement({ durationMs: -1, expiresAtMs: baseTime - 1 })), "enforcement.durationMs");
assertError(validateEnforcementRecord(makeEnforcement({ expiresAtMs: baseTime + MS_PER_DAY })), "must equal issuedAtMs + durationMs");
assertError(validateEnforcementRecord(makeEnforcement({ status: "hidden" })), "enforcement.status");
assertError(validateEnforcementRecord(makeEnforcement({ resolvedAtMs: "later", status: "revoked" })), "enforcement.resolvedAtMs");
assertError(validateEnforcementRecord(makeEnforcement({ status: "active", resolvedAtMs: baseTime })), "active enforcements must use null");
assertError(validateEnforcementRecord(makeEnforcement({ status: "expired", resolvedAtMs: baseTime + MS_PER_DAY })), "expired enforcements resolve at expiresAtMs");
assertError(validateEnforcementRecord(makeEnforcement({ status: "revoked", resolvedAtMs: baseTime - 1 })), "must not be before issuedAtMs");
assertError(validateEnforcementRecord(makeEnforcement({ status: "revoked", resolvedAtMs: null })), "resolved enforcements must record a timestamp");

// Proportionality bounds by tier
assertError(validateEnforcementRecord(makeEnforcement({ durationMs: MS_PER_HOUR })), "minor suspensions must last");
assertError(validateEnforcementRecord(makeEnforcement({ durationMs: 4 * MS_PER_DAY })), "minor suspensions must last");
assertError(validateEnforcementRecord(makeEnforcement({ severity: "moderate", durationMs: 2 * MS_PER_DAY })), "moderate suspensions must last");
assertError(validateEnforcementRecord(makeEnforcement({ severity: "severe", durationMs: 13 * MS_PER_DAY })), "severe suspensions must last");
assertError(validateEnforcementRecord(makeEnforcement({ severity: "severe", durationMs: 91 * MS_PER_DAY })), "severe suspensions must last");
const severeMax = makeEnforcement({ severity: "severe", durationMs: MAX_SUSPENSION_MS });
assert.deepEqual(validateEnforcementRecord(severeMax), []);

// Action-specific rules
assertError(validateEnforcementRecord(makeEnforcement({ action: "warning", durationMs: MS_PER_HOUR, expiresAtMs: baseTime + MS_PER_HOUR })), "warnings must have zero duration");
assertError(validateEnforcementRecord(makeEnforcement({ action: "warning", durationMs: 0, expiresAtMs: baseTime })), "warnings have no expiry");
assertError(
  validateEnforcementRecord(makeEnforcement({ action: "temporary-hold", durationMs: MAX_TEMPORARY_HOLD_MS + MS_PER_HOUR })),
  "temporary holds must last"
);
assertError(
  validateEnforcementRecord(makeEnforcement({ action: "temporary-hold", durationMs: MIN_TEMPORARY_HOLD_MS - 1 })),
  "temporary holds must last"
);
const expiredWarning = makeEnforcement({
  action: "warning",
  durationMs: 0,
  expiresAtMs: null,
  status: "expired",
  resolvedAtMs: baseTime + MS_PER_HOUR
});
assertError(validateEnforcementRecord(expiredWarning), "only timed enforcements can expire");

// Evidence timing, unknown fields, missing fields
const afterIssueEvidence = makeEnforcement();
afterIssueEvidence.evidence.observedAtMs = baseTime + 1;
assertError(validateEnforcementRecord(afterIssueEvidence), "evidence.observedAtMs: must not be after issuedAtMs");

const unknownRecordField = makeEnforcement();
unknownRecordField.extra = true;
assertError(validateEnforcementRecord(unknownRecordField), "enforcement.extra: unknown field");
const missingRecordField = makeEnforcement();
delete missingRecordField.publicReason;
assertError(validateEnforcementRecord(missingRecordField), "enforcement.publicReason: missing field");

// ---- Appeals ----
const pendingAppeal = makeAppeal();
const pendingAppealSnapshot = clone(pendingAppeal);
assert.deepEqual(validateAppeal(pendingAppeal), []);
assert.deepEqual(pendingAppeal, pendingAppealSnapshot, "validation must not mutate the appeal");

const upheldAppeal = makeAppeal({ status: "upheld", decision: makeDecision() });
assert.deepEqual(validateAppeal(upheldAppeal), []);
const overturnedAppeal = makeAppeal({ status: "overturned", decision: makeDecision({ outcome: "overturned" }) });
assert.deepEqual(validateAppeal(overturnedAppeal), []);
const reducedAppeal = makeAppeal({
  status: "reduced",
  decision: makeDecision({ outcome: "reduced", adjustedDurationMs: MS_PER_DAY })
});
assert.deepEqual(validateAppeal(reducedAppeal), []);

assertError(validateAppeal(null), "appeal: expected a plain object");
assertError(validateAppeal(makeAppeal({ version: 2 })), "appeal.version");
assertError(validateAppeal(makeAppeal({ appealId: "app-1" })), "appeal.appealId");
assertError(validateAppeal(makeAppeal({ enforcementId: "ebf-0001" })), "appeal.enforcementId");
assertError(validateAppeal(makeAppeal({ targetAccountId: "acct-1" })), "appeal.targetAccountId");
assertError(validateAppeal(makeAppeal({ statement: "too short" })), "appeal.statement");
assertError(validateAppeal(makeAppeal({ submittedAtMs: -1 })), "appeal.submittedAtMs");
assertError(validateAppeal(makeAppeal({ status: "ignored" })), "appeal.status");
assertError(validateAppeal(makeAppeal({ decision: makeDecision() })), "pending appeals must use null");
assertError(validateAppeal(makeAppeal({ status: "upheld", decision: null })), "decided appeals require a decision object");
assertError(validateAppeal(makeAppeal({ status: "upheld", decision: null, extra: true })), "appeal.extra: unknown field");

const mismatchedOutcome = makeAppeal({
  status: "upheld",
  decision: makeDecision({ outcome: "reduced", adjustedDurationMs: MS_PER_DAY })
});
assertError(validateAppeal(mismatchedOutcome), 'must match appeal status "upheld"');

const badOutcome = makeAppeal({ status: "upheld", decision: makeDecision({ outcome: "pending" }) });
assertError(validateAppeal(badOutcome), "appeal.decision.outcome");

const earlyDecision = makeAppeal({ status: "upheld", decision: makeDecision({ decidedAtMs: baseTime }) });
assertError(validateAppeal(earlyDecision), "must not be before submittedAtMs");

assertError(
  validateAppeal(makeAppeal({ status: "upheld", decision: makeDecision({ decidedBy: "Mod Two" }) })),
  "appeal.decision.decidedBy"
);
assertError(
  validateAppeal(makeAppeal({ status: "upheld", decision: makeDecision({ summary: "short" }) })),
  "appeal.decision.summary"
);
assertError(
  validateAppeal(makeAppeal({ status: "reduced", decision: makeDecision({ outcome: "reduced", adjustedDurationMs: null }) })),
  "adjustedDurationMs: reduced appeals require"
);
assertError(
  validateAppeal(makeAppeal({ status: "reduced", decision: makeDecision({ outcome: "reduced", adjustedDurationMs: 0 }) })),
  "adjustedDurationMs: reduced appeals require"
);
assertError(
  validateAppeal(makeAppeal({ status: "reduced", decision: makeDecision({ outcome: "reduced", adjustedDurationMs: MAX_SUSPENSION_MS + 1 }) })),
  "adjustedDurationMs: reduced appeals require"
);
assertError(
  validateAppeal(makeAppeal({ status: "upheld", decision: makeDecision({ adjustedDurationMs: MS_PER_DAY }) })),
  "only reduced appeals may set a duration"
);
const unknownDecisionField = makeDecision();
unknownDecisionField.extra = true;
assertError(validateAppeal(makeAppeal({ status: "upheld", decision: unknownDecisionField })), "appeal.decision.extra: unknown field");
const missingDecisionField = makeDecision();
delete missingDecisionField.summary;
assertError(validateAppeal(makeAppeal({ status: "upheld", decision: missingDecisionField })), "appeal.decision.summary: missing field");

// ---- State container ----
const emptyState = createModerationState();
assert.deepEqual(emptyState, {
  version: MODERATION_SCHEMA_VERSION,
  policy: createDefaultModerationPolicy(),
  nextEnforcementNumber: 1,
  nextAppealNumber: 1,
  enforcements: [],
  appeals: []
});
assert.deepEqual(validateModerationState(emptyState), []);
assert.throws(() => createModerationState({ version: 1 }), /Invalid moderation policy/);

const mutableCustomPolicy = createDefaultModerationPolicy();
const clonedPolicyState = createModerationState(mutableCustomPolicy);
mutableCustomPolicy.appealWindowMs = MIN_APPEAL_WINDOW_MS;
assert.equal(clonedPolicyState.policy.appealWindowMs, DEFAULT_APPEAL_WINDOW_MS, "state policy must be detached from caller input");

function makeState(overrides = {}) {
  return {
    version: MODERATION_SCHEMA_VERSION,
    policy: createDefaultModerationPolicy(),
    nextEnforcementNumber: 2,
    nextAppealNumber: 2,
    enforcements: [makeEnforcement()],
    appeals: [],
    ...overrides
  };
}

const statePending = makeState({ appeals: [makeAppeal()] });
const statePendingSnapshot = clone(statePending);
assert.deepEqual(validateModerationState(statePending), []);
assert.deepEqual(statePending, statePendingSnapshot, "state validation must not mutate state");

const decidedAtMs = baseTime + MS_PER_DAY + MS_PER_HOUR;
const stateOverturned = makeState({
  enforcements: [makeEnforcement({ status: "overturned", resolvedAtMs: decidedAtMs })],
  appeals: [makeAppeal({
    status: "overturned",
    decision: makeDecision({ outcome: "overturned", decidedAtMs })
  })]
});
assert.deepEqual(validateModerationState(stateOverturned), []);

const reducedDurationMs = 2 * MS_PER_DAY;
const stateReduced = makeState({
  enforcements: [makeEnforcement({ durationMs: reducedDurationMs })],
  appeals: [makeAppeal({
    status: "reduced",
    decision: makeDecision({ outcome: "reduced", adjustedDurationMs: reducedDurationMs })
  })]
});
assert.deepEqual(validateModerationState(stateReduced), []);

assertError(validateModerationState(null), "state: expected a plain object");
assertError(validateModerationState({ ...makeState(), version: 2 }), "state.version");
assertError(validateModerationState({ ...makeState(), extra: true }), "state.extra: unknown field");
assertError(validateModerationState({ ...makeState(), policy: { version: 2 } }), "policy.");
assertError(validateModerationState(makeState({ nextEnforcementNumber: 0 })), "state.nextEnforcementNumber");
assertError(validateModerationState(makeState({ nextAppealNumber: 0 })), "state.nextAppealNumber");
assertError(validateModerationState(makeState({ enforcements: null })), "state.enforcements: expected an array");
assertError(validateModerationState(makeState({ appeals: null })), "state.appeals: expected an array");
assertError(validateModerationState(makeState({ nextEnforcementNumber: 1 })), "serial must be below nextEnforcementNumber");
assertError(validateModerationState(makeState({ appeals: [makeAppeal()], nextAppealNumber: 1 })), "serial must be below nextAppealNumber");
assertError(validateModerationState(makeState({ enforcements: [null] })), "state.enforcements[0]: expected a plain object");
assertError(validateModerationState(makeState({ appeals: [null] })), "state.appeals[0]: expected a plain object");

const duplicateEnforcements = makeState({
  nextEnforcementNumber: 3,
  enforcements: [makeEnforcement(), makeEnforcement()]
});
assertError(validateModerationState(duplicateEnforcements), 'duplicate enforcement "enf-0001"');

const duplicateAppeals = makeState({
  nextEnforcementNumber: 3,
  nextAppealNumber: 3,
  enforcements: [
    makeEnforcement(),
    makeEnforcement({ enforcementId: "enf-0002" })
  ],
  appeals: [
    makeAppeal(),
    makeAppeal({ appealId: "app-0001", enforcementId: "enf-0002" })
  ]
});
assertError(validateModerationState(duplicateAppeals), 'duplicate appeal "app-0001"');

const orphanAppeal = makeState({ appeals: [makeAppeal({ enforcementId: "enf-0002" })] });
assertError(validateModerationState(orphanAppeal), "no matching enforcement");

const wrongTargetAppeal = makeState({ appeals: [makeAppeal({ targetAccountId: "acct-0002" })] });
assertError(validateModerationState(wrongTargetAppeal), "must match the enforcement targetAccountId");

const earlyAppeal = makeState({ appeals: [makeAppeal({ submittedAtMs: baseTime - 1 })] });
assertError(validateModerationState(earlyAppeal), "must not be before the enforcement was issued");

const lateAppeal = makeState({
  appeals: [makeAppeal({ submittedAtMs: baseTime + DEFAULT_APPEAL_WINDOW_MS + 1 })]
});
assertError(validateModerationState(lateAppeal), "appeal window");

const duplicatePerEnforcement = makeState({
  nextAppealNumber: 3,
  appeals: [makeAppeal(), makeAppeal({ appealId: "app-0002" })]
});
assertError(validateModerationState(duplicatePerEnforcement), "only one appeal is allowed per enforcement");

const overturnedWithoutOverturnedAppealStatus = makeState({
  enforcements: [makeEnforcement()],
  appeals: [makeAppeal({ status: "overturned", decision: makeDecision({ outcome: "overturned", decidedAtMs }) })]
});
assertError(validateModerationState(overturnedWithoutOverturnedAppealStatus), 'overturned appeals require the enforcement status to be "overturned"');
assertError(validateModerationState(overturnedWithoutOverturnedAppealStatus), "overturned enforcements must resolve at decidedAtMs");

const overturnedResolvedMismatch = makeState({
  enforcements: [makeEnforcement({ status: "overturned", resolvedAtMs: decidedAtMs + 1 })],
  appeals: [makeAppeal({ status: "overturned", decision: makeDecision({ outcome: "overturned", decidedAtMs }) })]
});
assertError(validateModerationState(overturnedResolvedMismatch), "overturned enforcements must resolve at decidedAtMs");

const overturnedWithoutAppeal = makeState({
  enforcements: [makeEnforcement({ status: "overturned", resolvedAtMs: decidedAtMs })],
  appeals: []
});
assertError(validateModerationState(overturnedWithoutAppeal), "overturned enforcements require an overturned appeal");

const pendingOnOverturned = makeState({
  enforcements: [makeEnforcement({ status: "overturned", resolvedAtMs: decidedAtMs })],
  appeals: [makeAppeal()]
});
assertError(validateModerationState(pendingOnOverturned), "overturned enforcements require an overturned appeal");

const reducedNotApplied = makeState({
  enforcements: [makeEnforcement({ durationMs: 3 * MS_PER_DAY })],
  appeals: [makeAppeal({
    status: "reduced",
    decision: makeDecision({ outcome: "reduced", adjustedDurationMs: 2 * MS_PER_DAY })
  })]
});
assertError(validateModerationState(reducedNotApplied), "enforcement durationMs must match the reduced duration");
assertError(validateModerationState(reducedNotApplied), "enforcement expiresAtMs must equal issuedAtMs + adjustedDurationMs");

const reducedWarning = makeState({
  enforcements: [makeEnforcement({ action: "warning", durationMs: 0, expiresAtMs: null })],
  appeals: [makeAppeal({
    status: "reduced",
    decision: makeDecision({ outcome: "reduced", adjustedDurationMs: MS_PER_DAY })
  })]
});
assertError(validateModerationState(reducedWarning), "warnings have no duration to reduce");

const reducedOverturned = makeState({
  enforcements: [makeEnforcement({ status: "overturned", resolvedAtMs: decidedAtMs })],
  appeals: [makeAppeal({
    status: "reduced",
    decision: makeDecision({ outcome: "reduced", adjustedDurationMs: 2 * MS_PER_DAY })
  })]
});
assertError(validateModerationState(reducedOverturned), "reduced appeals cannot target an overturned enforcement");

// Bounds on state arrays
const bigEnforcements = [];
const bigAppeals = [];
const bigCount = Math.max(MAX_ENFORCEMENT_RECORDS, MAX_APPEAL_RECORDS) + 1;
for (let index = 1; index <= bigCount; index += 1) {
  const suffix = String(index).padStart(4, "0");
  bigEnforcements.push(makeEnforcement({ enforcementId: `enf-${suffix}` }));
  bigAppeals.push(makeAppeal({
    appealId: `app-${suffix}`,
    enforcementId: `enf-${suffix}`,
    submittedAtMs: baseTime + MS_PER_HOUR
  }));
}
const oversizedState = makeState({
  nextEnforcementNumber: bigCount + 1,
  nextAppealNumber: bigCount + 1,
  enforcements: bigEnforcements,
  appeals: bigAppeals
});
const oversizedErrors = validateModerationState(oversizedState);
assert.equal(oversizedErrors.length, 2, `expected only the two array-limit errors, got: ${oversizedErrors.join(" | ")}`);
assertError(oversizedErrors, `at most ${MAX_ENFORCEMENT_RECORDS} records are allowed`);
assertError(oversizedErrors, `at most ${MAX_APPEAL_RECORDS} records are allowed`);

// ---- M2 schema extensions: zone context tags and raw PII rejection ----
assert.deepEqual(validateEnforcementRecord(makeEnforcement({ contextTags: ["non-combat-safe-zone"] })), []);
assert.deepEqual(validateEnforcementRecord(makeEnforcement({ contextTags: ["non-combat-safe-zone", "pvp-zone"] })), []);
assertError(validateEnforcementRecord(makeEnforcement({ contextTags: ["space"] })), "contextTags[0]: expected one of");
assertError(validateEnforcementRecord(makeEnforcement({ contextTags: ["pvp-zone", "pvp-zone"] })), "duplicate zone tag");
assertError(validateEnforcementRecord(makeEnforcement({ contextTags: "non-combat-safe-zone" })), "contextTags: expected an array");
assertError(validateEnforcementRecord(makeEnforcement({ biometricData: "raw" })), "raw PII/biometric fields are not allowed");
assertError(validateEnforcementRecord(makeEnforcement({ evidence: { ...clone(baseEvidence), biometricData: "raw" } })), "raw PII/biometric fields are not allowed");
assertError(validateEnforcementRecord(makeEnforcement({ evidence: { ...clone(baseEvidence), email: "a@b" } })), "raw PII/biometric fields are not allowed");
assert.deepEqual(findRawPiiFields({ biometricData: "raw" }), ["biometricData"]);
assert.deepEqual(findRawPiiFields({ evidence: { email: "a@b" } }), ["evidence.email"]);
assert.deepEqual(validateAppeal(makeAppeal({ contextTags: ["non-combat-safe-zone"] })), []);
assertError(validateAppeal(makeAppeal({ biometricSample: "raw" })), "raw PII/biometric fields are not allowed");
assert.ok(CONTEXT_ZONE_TYPES.includes("non-combat-safe-zone"));
assert.ok(CONTEXT_ZONE_TYPES.includes("pvp-zone"));

// ---- M2 engine: issuance ----
const engineState = createModerationState();
const issueRequest = {
  targetAccountId: "acct-0001",
  action: "suspension",
  severity: "minor",
  reasonCode: "harassment",
  publicReason: "Repeated targeted harassment in public chat channels.",
  evidence: clone(baseEvidence),
  issuedBy: "moderator-0001",
  durationMs: 2 * MS_PER_DAY,
  issuedAtMs: baseTime
};
const issueResult = issueEnforcement(engineState, issueRequest, baseTime);
assert.ok(issueResult.ok, `issueEnforcement should succeed: ${issueResult.error}`);
assert.equal(issueResult.ok, true);
assert.equal(issueResult.code, "enforcement-issued");
assert.equal(issueResult.enforcement.enforcementId, "enf-0001");
assert.equal(issueResult.enforcement.status, "active");
assert.equal(issueResult.enforcement.durationMs, 2 * MS_PER_DAY);
assert.equal(issueResult.enforcement.expiresAtMs, baseTime + 2 * MS_PER_DAY);
assert.equal(issueResult.enforcement.resolvedAtMs, null);
assert.equal(issueResult.enforcement.contextTags.length, 0);
assert.equal(issueResult.state.nextEnforcementNumber, 2);
assert.equal(issueResult.state.enforcements.length, 1);
assert.deepEqual(engineState.enforcements, [], "issuance must not mutate the input state");
const secondResult = issueEnforcement(issueResult.state, { ...issueRequest, targetAccountId: "acct-0002" }, baseTime);
assert.equal(secondResult.enforcement.enforcementId, "enf-0002");
assert.equal(secondResult.state.nextEnforcementNumber, 3);
const badProportionality = issueEnforcement(engineState, { ...issueRequest, durationMs: MS_PER_HOUR }, baseTime);
assert.ok(!badProportionality.ok);
assert.equal(badProportionality.code, "invalid-request");
const piiRequest = issueEnforcement(engineState, { ...issueRequest, biometricData: "raw" }, baseTime);
assert.ok(!piiRequest.ok);
assert.equal(piiRequest.code, "raw-pii-rejected");
const unknownField = issueEnforcement(engineState, { ...issueRequest, extra: 1 }, baseTime);
assert.ok(!unknownField.ok);
assert.equal(unknownField.code, "invalid-request");
const missingField = issueEnforcement(engineState, { targetAccountId: "acct-0001" }, baseTime);
assert.ok(!missingField.ok);
assert.equal(missingField.code, "invalid-request");
const badContext = issueEnforcement(engineState, { ...issueRequest, contextTags: ["space"] }, baseTime);
assert.ok(!badContext.ok);
assert.equal(badContext.code, "invalid-request");
const ctxResult = issueEnforcement(engineState, { ...issueRequest, contextTags: ["non-combat-safe-zone", "pvp-zone"] }, baseTime);
assert.ok(ctxResult.ok);
assert.deepEqual(ctxResult.enforcement.contextTags, ["non-combat-safe-zone", "pvp-zone"]);

const warningRequest = {
  targetAccountId: "acct-0003",
  action: "warning",
  severity: "minor",
  reasonCode: "spam",
  publicReason: "Player spammed the shared channel repeatedly.",
  evidence: clone(baseEvidence),
  issuedBy: "moderator-0001",
  issuedAtMs: baseTime
};
const warningResult = issueEnforcement(engineState, warningRequest, baseTime);
assert.ok(warningResult.ok, warningResult.error);
assert.equal(warningResult.enforcement.action, "warning");
assert.equal(warningResult.enforcement.durationMs, 0);
assert.equal(warningResult.enforcement.expiresAtMs, null);
const warningWithDuration = issueEnforcement(engineState, { ...warningRequest, durationMs: MS_PER_HOUR }, baseTime);
assert.ok(!warningWithDuration.ok);
const holdRequest = {
  targetAccountId: "acct-0001",
  action: "temporary-hold",
  severity: "moderate",
  reasonCode: "safety",
  publicReason: "Account left a safe zone repeatedly without consent.",
  evidence: clone(baseEvidence),
  issuedBy: "moderator-0001",
  durationMs: 6 * MS_PER_HOUR,
  issuedAtMs: baseTime
};
const holdResult = issueEnforcement(engineState, holdRequest, baseTime);
assert.ok(holdResult.ok, holdResult.error);
assert.equal(holdResult.enforcement.expiresAtMs, baseTime + 6 * MS_PER_HOUR);
const shortHold = issueEnforcement(engineState, { ...holdRequest, durationMs: MS_PER_MINUTE }, baseTime);
assert.ok(!shortHold.ok);
const incidentResult = issueIncident(engineState, { ...issueRequest, targetAccountId: "acct-0009" }, baseTime);
assert.ok(incidentResult.ok);
assert.equal(incidentResult.code, "enforcement-issued");
assert.equal(incidentResult.enforcement.enforcementId, "enf-0001");

// ---- M2 engine: appeals ----
const appealState = createModerationState();
const appealEnf = issueEnforcement(appealState, issueRequest, baseTime);
const appealRequest = {
  enforcementId: "enf-0001",
  statement: "I believe this was a misunderstanding; here is the context."
};
const appealResult = fileAppeal(appealEnf.state, appealRequest, baseTime + MS_PER_HOUR);
assert.ok(appealResult.ok, appealResult.error);
assert.equal(appealResult.code, "appeal-filed");
assert.equal(appealResult.appeal.appealId, "app-0001");
assert.equal(appealResult.appeal.status, "pending");
assert.equal(appealResult.appeal.decision, null);
assert.equal(appealResult.state.nextAppealNumber, 2);
const dupAppeal = fileAppeal(appealResult.state, appealRequest, baseTime + MS_PER_HOUR);
assert.ok(!dupAppeal.ok);
assert.equal(dupAppeal.code, "duplicate-appeal");
const m2LateAppeal = fileAppeal(appealResult.state, { ...appealRequest, submittedAtMs: baseTime + DEFAULT_APPEAL_WINDOW_MS + 1 }, baseTime + MS_PER_DAY);
assert.ok(!m2LateAppeal.ok);
assert.equal(m2LateAppeal.code, "appeal-window-elapsed");
const m2EarlyAppeal = fileAppeal(appealResult.state, { ...appealRequest, submittedAtMs: baseTime - 1 }, baseTime);
assert.ok(!m2EarlyAppeal.ok);
assert.equal(m2EarlyAppeal.code, "appeal-too-early");
const unknownEnfAppeal = fileAppeal(appealResult.state, { enforcementId: "enf-9999", statement: "I have a complaint about something else entirely." }, baseTime);
assert.ok(!unknownEnfAppeal.ok);
assert.equal(unknownEnfAppeal.code, "unknown-enforcement");
const piiAppeal = fileAppeal(appealResult.state, { ...appealRequest, biometricData: "raw" }, baseTime + MS_PER_HOUR);
assert.ok(!piiAppeal.ok);
assert.equal(piiAppeal.code, "raw-pii-rejected");

// ---- M2 engine: appeal decisions ----
const decideBase = { outcome: "upheld", summary: "Reviewed the evidence and the account history." };
const upheldResult = decideAppeal(appealResult.state, "app-0001", { ...decideBase, decidedBy: "moderator-0002", decidedAtMs: baseTime + MS_PER_DAY + MS_PER_HOUR }, baseTime + MS_PER_DAY + MS_PER_HOUR);
assert.ok(upheldResult.ok, upheldResult.error);
assert.equal(upheldResult.code, "appeal-decided");
assert.equal(upheldResult.appeal.status, "upheld");
assert.equal(upheldResult.appeal.decision.outcome, "upheld");
assert.equal(upheldResult.appeal.decision.adjustedDurationMs, null);
const replayResult = decideAppeal(upheldResult.state, "app-0001", decideBase, baseTime);
assert.ok(!replayResult.ok);
assert.equal(replayResult.code, "appeal-not-pending");
assert.equal(decideAppeal(appealResult.state, "app-9999", decideBase, baseTime).code, "unknown-appeal");
const badOutcomeDecision = decideAppeal(appealResult.state, "app-0001", { outcome: "ignored", summary: "Reviewed the evidence and the account history." }, baseTime);
assert.ok(!badOutcomeDecision.ok);
assert.equal(badOutcomeDecision.code, "invalid-decision");

const reducedState = createModerationState();
const reducedEnf = issueEnforcement(reducedState, issueRequest, baseTime);
const m2ReducedAppeal = fileAppeal(reducedEnf.state, appealRequest, baseTime + MS_PER_HOUR);
const badReducedDuration = decideAppeal(m2ReducedAppeal.state, "app-0001", {
  outcome: "reduced",
  adjustedDurationMs: MS_PER_HOUR,
  summary: "The suspension was longer than needed for the violation."
}, baseTime + MS_PER_DAY + MS_PER_HOUR);
assert.ok(!badReducedDuration.ok);
assert.equal(badReducedDuration.code, "invalid-decision");
const reducedResult = decideAppeal(m2ReducedAppeal.state, "app-0001", {
  outcome: "reduced",
  adjustedDurationMs: MS_PER_DAY,
  summary: "The suspension was longer than needed for the violation.",
  decidedBy: "moderator-0002",
  decidedAtMs: baseTime + MS_PER_DAY + MS_PER_HOUR
}, baseTime + MS_PER_DAY + MS_PER_HOUR);
assert.ok(reducedResult.ok, reducedResult.error);
assert.equal(reducedResult.appeal.status, "reduced");
assert.equal(reducedResult.appeal.decision.outcome, "reduced");
assert.equal(reducedResult.appeal.decision.adjustedDurationMs, MS_PER_DAY);
assert.equal(reducedResult.state.enforcements[0].durationMs, MS_PER_DAY);
assert.equal(reducedResult.state.enforcements[0].expiresAtMs, baseTime + MS_PER_DAY);

const overturnedState = createModerationState();
const oEnf = issueEnforcement(overturnedState, issueRequest, baseTime);
const oAppeal = fileAppeal(oEnf.state, appealRequest, baseTime + MS_PER_HOUR);
const oResult = decideAppeal(oAppeal.state, "app-0001", {
  outcome: "overturned",
  summary: "The account was not harassing anyone.",
  decidedBy: "moderator-0002",
  decidedAtMs: baseTime + MS_PER_DAY + MS_PER_HOUR
}, baseTime + MS_PER_DAY + MS_PER_HOUR);
assert.ok(oResult.ok, oResult.error);
assert.equal(oResult.appeal.status, "overturned");
assert.equal(oResult.state.enforcements[0].status, "overturned");
assert.equal(oResult.state.enforcements[0].resolvedAtMs, baseTime + MS_PER_DAY + MS_PER_HOUR);

const warningAppealState = createModerationState();
const wEnf = issueEnforcement(warningAppealState, warningRequest, baseTime);
const wAppeal = fileAppeal(wEnf.state, { enforcementId: "enf-0001", statement: "I think the warning was unfair." }, baseTime + MS_PER_HOUR);
const wReduced = decideAppeal(wAppeal.state, "app-0001", {
  outcome: "reduced",
  adjustedDurationMs: MS_PER_DAY,
  summary: "The warning should be removed."
}, baseTime + MS_PER_DAY + MS_PER_HOUR);
assert.ok(!wReduced.ok);
assert.equal(wReduced.code, "invalid-decision");

// upheld may be decided after the enforcement already expired; reduced/overturned may not.
const upheldExpiredState = createModerationState();
const heEnf = issueEnforcement(upheldExpiredState, issueRequest, baseTime);
const heAppeal = fileAppeal(heEnf.state, appealRequest, baseTime + MS_PER_HOUR);
const heExpired = expireDue(heAppeal.state, baseTime + 2 * MS_PER_DAY);
const heUpheld = decideAppeal(heExpired.state, "app-0001", {
  outcome: "upheld",
  summary: "Reviewed the evidence and the account history."
}, baseTime + 2 * MS_PER_DAY + MS_PER_HOUR);
assert.ok(heUpheld.ok, heUpheld.error);
assert.equal(heUpheld.appeal.status, "upheld");
const heReduced = decideAppeal(heExpired.state, "app-0001", {
  outcome: "reduced",
  adjustedDurationMs: MS_PER_DAY,
  summary: "The suspension was longer than needed for the violation."
}, baseTime + 2 * MS_PER_DAY + MS_PER_HOUR);
assert.ok(!heReduced.ok);
assert.equal(heReduced.code, "enforcement-not-active");

// ---- M2 engine: expiry ----
const expState = createModerationState();
const expEnf = issueEnforcement(expState, issueRequest, baseTime);
const beforeExpiry = expireDue(expEnf.state, baseTime + 2 * MS_PER_DAY - 1);
assert.ok(beforeExpiry.ok);
assert.equal(beforeExpiry.code, "no-expiry");
assert.equal(beforeExpiry.state.enforcements[0].status, "active");
const afterExpiry = expireDue(expEnf.state, baseTime + 2 * MS_PER_DAY);
assert.ok(afterExpiry.ok);
assert.equal(afterExpiry.code, "expired");
assert.deepEqual(afterExpiry.expired, ["enf-0001"]);
assert.equal(afterExpiry.state.enforcements[0].status, "expired");
assert.equal(afterExpiry.state.enforcements[0].resolvedAtMs, baseTime + 2 * MS_PER_DAY);
const idempotentExpiry = expireDue(afterExpiry.state, baseTime + 2 * MS_PER_DAY + MS_PER_HOUR);
assert.equal(idempotentExpiry.code, "no-expiry");
const expWarningState = createModerationState();
const expWarningEnf = issueEnforcement(expWarningState, warningRequest, baseTime);
const expWarningResult = expireDue(expWarningEnf.state, baseTime + 90 * MS_PER_DAY);
assert.equal(expWarningResult.code, "no-expiry");
assert.equal(expWarningResult.state.enforcements[0].status, "active");

// ---- M2 engine: queries and revocation ----
const queryState = createModerationState();
const qEnf1 = issueEnforcement(queryState, issueRequest, baseTime);
const qEnf2 = issueEnforcement(qEnf1.state, warningRequest, baseTime);
const enforcements = getEnforcementsForAccount(qEnf2.state, "acct-0001");
assert.ok(enforcements.ok);
assert.equal(enforcements.code, "enforcements");
assert.equal(enforcements.enforcements.length, 1);
const active = getActiveEnforcements(qEnf2.state, "acct-0001", baseTime + MS_PER_HOUR);
assert.ok(active.ok);
assert.equal(active.code, "active-enforcements");
assert.equal(active.enforcements.length, 1);
const status = getAccountStatus(qEnf2.state, "acct-0001", baseTime + MS_PER_HOUR);
assert.equal(status.status, "suspended");
const qExpired = expireDue(qEnf2.state, baseTime + 2 * MS_PER_DAY);
const qActiveAfter = getActiveEnforcements(qExpired.state, "acct-0001", baseTime + 2 * MS_PER_DAY + MS_PER_HOUR);
assert.equal(qActiveAfter.enforcements.length, 0);
const qStatusAfter = getAccountStatus(qExpired.state, "acct-0001", baseTime + 2 * MS_PER_DAY + MS_PER_HOUR);
assert.equal(qStatusAfter.status, "none");
const qWarningAfter = getActiveEnforcements(qExpired.state, "acct-0003", baseTime + 2 * MS_PER_DAY + MS_PER_HOUR);
assert.equal(qWarningAfter.enforcements.length, 1);
const pending = getPendingAppeals(appealResult.state);
assert.ok(pending.ok);
assert.equal(pending.code, "pending-appeals");
assert.equal(pending.appeals.length, 1);
const appealById = getAppealById(appealResult.state, "app-0001");
assert.ok(appealById.ok);
assert.equal(appealById.appeal.appealId, "app-0001");
const revokeState = createModerationState();
const r1 = issueEnforcement(revokeState, issueRequest, baseTime);
const revokedResult = revokeEnforcement(r1.state, "enf-0001", baseTime + MS_PER_HOUR);
assert.ok(revokedResult.ok, revokedResult.error);
assert.equal(revokedResult.code, "enforcement-revoked");
assert.equal(revokedResult.state.enforcements[0].status, "revoked");
assert.equal(revokedResult.state.enforcements[0].resolvedAtMs, baseTime + MS_PER_HOUR);
const revokedAgain = revokeEnforcement(revokedResult.state, "enf-0001", baseTime + 2 * MS_PER_HOUR);
assert.ok(!revokedAgain.ok);
assert.equal(revokedAgain.code, "enforcement-not-active");
const unknownRevoke = revokeEnforcement(revokeState, "enf-9999", baseTime);
assert.ok(!unknownRevoke.ok);
assert.equal(unknownRevoke.code, "unknown-enforcement");

// ---- M2 engine: additional rejections and zone-tag storage on appeals ----
assert.equal(issueEnforcement(engineState, { ...issueRequest, action: "shadowban" }, baseTime).code, "invalid-request");
const holdStatusResult = getAccountStatus(holdResult.state, "acct-0001", baseTime + MS_PER_HOUR);
assert.ok(holdStatusResult.ok);
assert.equal(holdStatusResult.status, "held");
const holdAppeal = fileAppeal(holdResult.state, { enforcementId: "enf-0001", statement: "I think the hold was too long.", contextTags: ["non-combat-safe-zone"] }, baseTime + MS_PER_HOUR);
assert.ok(holdAppeal.ok, holdAppeal.error);
assert.deepEqual(holdAppeal.appeal.contextTags, ["non-combat-safe-zone"]);
const piiDecision = decideAppeal(holdAppeal.state, "app-0001", { outcome: "upheld", summary: "Reviewed the evidence and the account history.", biometricData: "raw" }, baseTime + MS_PER_HOUR);
assert.ok(!piiDecision.ok);
assert.equal(piiDecision.code, "raw-pii-rejected");

// ---- M3: versioned state persistence (serialize/parse recovery) ----
const persistenceSeed = createModerationState();
const pEnf = issueEnforcement(persistenceSeed, issueRequest, baseTime);
const pAppeal = fileAppeal(pEnf.state, appealRequest, baseTime + MS_PER_HOUR);
assert.ok(pAppeal.ok, pAppeal.error);
const persistedState = pAppeal.state;
const persistedSnapshot = clone(persistedState);
const serializedState = serializeModerationState(persistedState);
assert.equal(typeof serializedState, "string");
assert.deepEqual(persistedState, persistedSnapshot, "serialization must not mutate the state");
const parsedState = parseModerationState(serializedState);
assert.deepEqual(parsedState, persistedState);
assert.deepEqual(validateModerationState(parsedState), []);
assert.notEqual(parsedState, persistedState, "parse must return a detached copy");
assert.notEqual(parsedState.policy, persistedState.policy);
assert.notEqual(parsedState.enforcements, persistedState.enforcements);
assert.notEqual(parsedState.enforcements[0], persistedState.enforcements[0]);
assert.notEqual(parsedState.appeals[0], persistedState.appeals[0]);
parsedState.enforcements[0].publicReason = "Mutated after parsing.";
parsedState.policy.appealWindowMs = MIN_APPEAL_WINDOW_MS;
assert.notEqual(persistedState.enforcements[0].publicReason, "Mutated after parsing.");
assert.equal(persistedState.policy.appealWindowMs, DEFAULT_APPEAL_WINDOW_MS);
assert.deepEqual(parseModerationState(serializeModerationState(createModerationState())), createModerationState());

const defaultRecovered = () => createModerationState();
const wrongPolicyVersionPayload = JSON.stringify({
  ...createModerationState(),
  policy: { ...createDefaultModerationPolicy(), version: 9 }
});
const orphanAppealPayload = JSON.stringify({
  ...createModerationState(),
  nextAppealNumber: 2,
  appeals: [makeAppeal()]
});
for (const badPayload of [
  "",
  "   ",
  "{not json",
  "null",
  "42",
  "[]",
  JSON.stringify({ version: 2 }),
  JSON.stringify({ ...createModerationState(), version: 99 }),
  JSON.stringify({ version: MODERATION_SCHEMA_VERSION }),
  JSON.stringify({ ...createModerationState(), extra: true }),
  JSON.stringify({ ...createModerationState(), nextEnforcementNumber: 0 }),
  wrongPolicyVersionPayload,
  orphanAppealPayload
]) {
  assert.deepEqual(parseModerationState(badPayload), defaultRecovered(), `payload should recover to defaults: ${badPayload}`);
}
assert.deepEqual(parseModerationState(null), defaultRecovered());
assert.deepEqual(parseModerationState(42), defaultRecovered());
assert.deepEqual(parseModerationState({}), defaultRecovered());

const piiPayload = clone(persistedState);
piiPayload.enforcements[0].biometricData = "raw-iris";
piiPayload.appeals[0].biometricSample = "raw-iris";
const recoveredPii = parseModerationState(JSON.stringify(piiPayload));
assert.deepEqual(recoveredPii, defaultRecovered(), "raw PII/biometric payloads must never be recovered");
assert.equal(JSON.stringify(recoveredPii).includes("biometric"), false);
const nestedPiiPayload = clone(persistedState);
nestedPiiPayload.enforcements[0].evidence.email = "a@b.example";
assert.deepEqual(parseModerationState(JSON.stringify(nestedPiiPayload)), defaultRecovered());

const customFallbackPolicy = createDefaultModerationPolicy();
customFallbackPolicy.appealWindowMs = MIN_APPEAL_WINDOW_MS;
const customFallbackState = parseModerationState("corrupt", customFallbackPolicy);
assert.equal(customFallbackState.policy.appealWindowMs, MIN_APPEAL_WINDOW_MS);
customFallbackPolicy.appealWindowMs = DEFAULT_APPEAL_WINDOW_MS;
assert.equal(customFallbackState.policy.appealWindowMs, MIN_APPEAL_WINDOW_MS, "fallback policy must be detached");

assert.throws(() => serializeModerationState(null), /Invalid moderation state/);
assert.throws(() => serializeModerationState({ ...clone(persistedState), extra: true }), /Invalid moderation state/);
assert.throws(() => serializeModerationState({ ...clone(persistedState), version: 2 }), /Invalid moderation state/);

// ---- M3: explicit edge cases and limits ----
// Zero is a valid timestamp everywhere.
const zeroEvidence = { ...clone(baseEvidence), observedAtMs: 0 };
assert.deepEqual(
  validateEnforcementRecord(makeEnforcement({ issuedAtMs: 0, expiresAtMs: 2 * MS_PER_DAY, evidence: zeroEvidence })),
  []
);
const zeroState = createModerationState();
const zeroIssued = issueEnforcement(zeroState, { ...issueRequest, issuedAtMs: 0, evidence: zeroEvidence }, 0);
assert.ok(zeroIssued.ok, zeroIssued.error);
assert.equal(zeroIssued.enforcement.issuedAtMs, 0);
assert.equal(zeroIssued.enforcement.expiresAtMs, 2 * MS_PER_DAY);
assert.equal(expireDue(zeroIssued.state, 0).code, "no-expiry");
const zeroAppealed = fileAppeal(zeroIssued.state, appealRequest, 0);
assert.ok(zeroAppealed.ok, zeroAppealed.error);
assert.equal(zeroAppealed.appeal.submittedAtMs, 0);
const zeroDecided = decideAppeal(
  zeroAppealed.state,
  "app-0001",
  { outcome: "upheld", summary: "Reviewed the zero-timestamp appeal.", decidedAtMs: 0 },
  0
);
assert.ok(zeroDecided.ok, zeroDecided.error);
assert.equal(zeroDecided.appeal.decision.decidedAtMs, 0);
assert.deepEqual(parseModerationState(serializeModerationState(zeroDecided.state)), zeroDecided.state);
const zeroWarning = issueEnforcement(zeroState, { ...warningRequest, issuedAtMs: 0, evidence: zeroEvidence }, 0);
assert.ok(zeroWarning.ok, zeroWarning.error);
assert.equal(getActiveEnforcements(zeroWarning.state, "acct-0003", 0).enforcements.length, 1);

// Maximum id serials: the last serial is issuable, then the id space is exhausted.
const maxIdState = createModerationState();
maxIdState.nextEnforcementNumber = MAX_ENFORCEMENT_ID_SERIAL;
const maxIdIssued = issueEnforcement(maxIdState, issueRequest, baseTime);
assert.ok(maxIdIssued.ok, maxIdIssued.error);
assert.equal(maxIdIssued.enforcement.enforcementId, `enf-${MAX_ENFORCEMENT_ID_SERIAL}`);
assert.equal(maxIdIssued.state.nextEnforcementNumber, MAX_ENFORCEMENT_ID_SERIAL + 1);
assert.deepEqual(validateModerationState(maxIdIssued.state), []);
const exhaustedIdSpace = issueEnforcement(maxIdIssued.state, { ...issueRequest, targetAccountId: "acct-0002" }, baseTime);
assert.ok(!exhaustedIdSpace.ok);
assert.equal(exhaustedIdSpace.code, "enforcement-limit");
assertError(
  validateModerationState({ ...clone(maxIdIssued.state), nextEnforcementNumber: MAX_ENFORCEMENT_ID_SERIAL + 2 }),
  "state.nextEnforcementNumber"
);

const maxAppealSeed = issueEnforcement(createModerationState(), issueRequest, baseTime);
const maxAppealState = { ...maxAppealSeed.state, nextAppealNumber: MAX_APPEAL_ID_SERIAL };
const maxAppealFiled = fileAppeal(maxAppealState, appealRequest, baseTime + MS_PER_HOUR);
assert.ok(maxAppealFiled.ok, maxAppealFiled.error);
assert.equal(maxAppealFiled.appeal.appealId, `app-${MAX_APPEAL_ID_SERIAL}`);
assert.equal(maxAppealFiled.state.nextAppealNumber, MAX_APPEAL_ID_SERIAL + 1);
assert.deepEqual(validateModerationState(maxAppealFiled.state), []);
assertError(
  validateModerationState({ ...clone(maxAppealFiled.state), nextAppealNumber: MAX_APPEAL_ID_SERIAL + 2 }),
  "state.nextAppealNumber"
);

// Record-count caps: exactly at the cap is valid, but no further issuance.
const cappedEnforcements = [];
for (let index = 1; index <= MAX_ENFORCEMENT_RECORDS; index += 1) {
  cappedEnforcements.push(makeEnforcement({ enforcementId: `enf-${String(index).padStart(4, "0")}` }));
}
const cappedState = makeState({
  nextEnforcementNumber: MAX_ENFORCEMENT_RECORDS + 1,
  enforcements: cappedEnforcements
});
assert.deepEqual(validateModerationState(cappedState), []);
const cappedIssue = issueEnforcement(cappedState, issueRequest, baseTime);
assert.ok(!cappedIssue.ok);
assert.equal(cappedIssue.code, "enforcement-limit");

const cappedAppealEnforcements = [];
const cappedAppeals = [];
for (let index = 1; index <= MAX_APPEAL_RECORDS; index += 1) {
  const suffix = String(index).padStart(4, "0");
  cappedAppealEnforcements.push(makeEnforcement({ enforcementId: `enf-${suffix}` }));
  cappedAppeals.push(makeAppeal({
    appealId: `app-${suffix}`,
    enforcementId: `enf-${suffix}`,
    submittedAtMs: baseTime + MS_PER_HOUR
  }));
}
const cappedAppealState = makeState({
  nextEnforcementNumber: MAX_APPEAL_RECORDS + 1,
  nextAppealNumber: MAX_APPEAL_RECORDS + 1,
  enforcements: cappedAppealEnforcements,
  appeals: cappedAppeals
});
assert.deepEqual(validateModerationState(cappedAppealState), []);

// Revoked or overturned enforcements cannot receive new appeals.
const revokedSeed = issueEnforcement(createModerationState(), issueRequest, baseTime);
const revokedTarget = revokeEnforcement(revokedSeed.state, "enf-0001", baseTime + MS_PER_HOUR);
assert.ok(revokedTarget.ok, revokedTarget.error);
const revokedTargetAppeal = fileAppeal(revokedTarget.state, appealRequest, baseTime + 2 * MS_PER_HOUR);
assert.ok(!revokedTargetAppeal.ok);
assert.equal(revokedTargetAppeal.code, "enforcement-not-appealable");
assert.deepEqual(revokedTargetAppeal.state, revokedTarget.state, "rejection must not mutate the state");

const overturnedSeed = issueEnforcement(createModerationState(), issueRequest, baseTime);
const overturnedSeedAppeal = fileAppeal(overturnedSeed.state, appealRequest, baseTime + MS_PER_HOUR);
const overturnedDecided = decideAppeal(
  overturnedSeedAppeal.state,
  "app-0001",
  { outcome: "overturned", summary: "The evidence did not support the action.", decidedAtMs: baseTime + MS_PER_HOUR },
  baseTime + MS_PER_HOUR
);
assert.ok(overturnedDecided.ok, overturnedDecided.error);
const overturnedTargetAppeal = fileAppeal(overturnedDecided.state, appealRequest, baseTime + 2 * MS_PER_HOUR);
assert.ok(!overturnedTargetAppeal.ok);
assert.equal(overturnedTargetAppeal.code, "enforcement-not-appealable");

// Expired enforcements remain appealable while the appeal window is open.
const expiredSeed = issueEnforcement(createModerationState(), issueRequest, baseTime);
const expiredForAppeal = expireDue(expiredSeed.state, baseTime + 2 * MS_PER_DAY);
const expiredTargetAppeal = fileAppeal(expiredForAppeal.state, appealRequest, baseTime + 2 * MS_PER_DAY + MS_PER_HOUR);
assert.ok(expiredTargetAppeal.ok, expiredTargetAppeal.error);

// Query helper bounds and detached results.
assert.equal(isValidAccountId("acct-0001"), true);
assert.equal(isValidAccountId("acct-1"), false);
assert.equal(isValidAccountId(42), false);
assert.equal(getEnforcementsForAccount(qEnf2.state, "not-an-account").code, "invalid-query");
assert.equal(getEnforcementsForAccount(qEnf2.state, 42).code, "invalid-query");
assert.equal(getActiveEnforcements(qEnf2.state, "acct-0001", -1).code, "invalid-query");
assert.equal(getActiveEnforcements(qEnf2.state, "acct-0001", "now").code, "invalid-query");
assert.equal(getActiveEnforcements(qEnf2.state, "nope", baseTime).code, "invalid-query");
assert.equal(getAccountStatus(qEnf2.state, "acct-0001", -1).code, "invalid-query");
assert.equal(getAccountStatus(qEnf2.state, "nope").code, "invalid-query");
assert.equal(getAppealById(qEnf2.state, 42).code, "invalid-query");
assert.equal(getAppealById(qEnf2.state, "").code, "invalid-query");
assert.equal(getActiveEnforcements(qEnf2.state, "acct-0001", baseTime + 2 * MS_PER_DAY - 1).enforcements.length, 1);
assert.equal(getActiveEnforcements(qEnf2.state, "acct-0001", baseTime + 2 * MS_PER_DAY).enforcements.length, 0);
const detachedQuery = getEnforcementsForAccount(qEnf2.state, "acct-0001");
detachedQuery.enforcements[0].publicReason = "Mutated query result.";
assert.notEqual(
  getEnforcementsForAccount(qEnf2.state, "acct-0001").enforcements[0].publicReason,
  "Mutated query result."
);

// M2 aliases stay intact until the M4/pre-merge canonical-name review.
assert.equal(processExpiry, expireDue);
assert.equal(typeof issueIncident, "function");

// ---- M3: localization hooks ----
assert.deepEqual([...MODERATION_LOCALES], ["en", "he"]);
const enLocale = createModerationLocaleAdapter("en");
const heLocale = createModerationLocaleAdapter("he");
assert.equal(enLocale.locale, "en");
assert.equal(enLocale.direction, "ltr");
assert.equal(heLocale.locale, "he");
assert.equal(heLocale.direction, "rtl");
assert.equal(createModerationLocaleAdapter("fr"), null);
assert.equal(createModerationLocaleAdapter(null), null);
const HEBREW_TEXT = /[\u0590-\u05ff]/;
for (const reasonCode of REASON_CODES) {
  const enLabel = enLocale.resolveReasonCode(reasonCode);
  const heLabel = heLocale.resolveReasonCode(reasonCode);
  assert.equal(typeof enLabel, "string");
  assert.equal(typeof heLabel, "string");
  assert.ok(enLabel.length > 0 && heLabel.length > 0);
  assert.notEqual(enLabel, heLabel, `reason code ${reasonCode} should be localized`);
  assert.ok(HEBREW_TEXT.test(heLabel), `reason code ${reasonCode} should have a Hebrew label`);
}
for (const zoneTag of CONTEXT_ZONE_TYPES) {
  assert.equal(typeof enLocale.resolveZoneTag(zoneTag), "string");
  assert.ok(HEBREW_TEXT.test(heLocale.resolveZoneTag(zoneTag)), `zone tag ${zoneTag} should have a Hebrew label`);
}
assert.equal(enLocale.resolveReasonCode("vibes"), null);
assert.equal(enLocale.resolveReasonCode(42), null);
assert.equal(enLocale.resolveZoneTag("space"), null);
assert.equal(enLocale.resolveZoneTag(null), null);
assert.equal(resolveModerationReasonCode("harassment"), "Harassment");
assert.equal(resolveModerationReasonCode("harassment", "he"), "הטרדה");
assert.equal(resolveModerationReasonCode("harassment", "fr"), null);
assert.equal(resolveZoneTag("pvp-zone"), "PvP Zone");
assert.equal(resolveZoneTag("non-combat-safe-zone", "he"), "אזור בטוח ללא לחימה");
assert.equal(resolveZoneTag("pvp-zone", "fr"), null);
enLocale.reasonCodeLabels.harassment = "Mutated";
enLocale.zoneTagLabels["pvp-zone"] = "Mutated";
assert.equal(createModerationLocaleAdapter("en").reasonCodeLabels.harassment, "Harassment");
assert.equal(createModerationLocaleAdapter("en").zoneTagLabels["pvp-zone"], "PvP Zone");
// Localization never changes the canonical schema vocabulary.
assert.ok(REASON_CODES.includes("harassment"));
assert.ok(CONTEXT_ZONE_TYPES.includes("non-combat-safe-zone"));
assert.ok(CONTEXT_ZONE_TYPES.includes("pvp-zone"));

// ---- M4: lifecycle adapter (init/update/dispose) ----
assert.equal(MODERATION_PILLAR_ID, "moderation");
assert.equal(MODERATION_PILLAR_VERSION, manifest.version);
assert.deepEqual([...MODERATION_PILLAR_STATUSES], ["ready", "disposed"]);
assert.equal(typeof init, "function");
assert.equal(typeof update, "function");
assert.equal(typeof dispose, "function");

const defaultPillar = init();
assert.equal(defaultPillar.id, "moderation");
assert.equal(defaultPillar.version, 1);
assert.equal(defaultPillar.status, "ready");
assert.equal(defaultPillar.locale, "en");
assert.deepEqual(defaultPillar.state, createModerationState());
assert.deepEqual(validateModerationState(defaultPillar.state), []);
assert.deepEqual(init(), defaultPillar, "init must be deterministic");
assert.notEqual(init().state, init().state, "instances must not share state");
assert.notEqual(init().state.policy, init().state.policy);
assert.notEqual(init().state.policy.tiers, init().state.policy.tiers);

const hePillar = init({ locale: "he" });
assert.equal(hePillar.locale, "he");
assert.equal(getModerationPillarLocale(hePillar).direction, "rtl");
assert.equal(getModerationPillarLocale(hePillar).resolveReasonCode("harassment"), "הטרדה");
assert.equal(getModerationPillarLocale(defaultPillar).direction, "ltr");
assert.equal(getModerationPillarLocale({ ...hePillar, locale: "fr" }), null);
assert.equal(getModerationPillarLocale(null), null);

const customLifecyclePillar = init({ policy: customPolicy });
assert.deepEqual(customLifecyclePillar.state.policy, customPolicy);
assert.notEqual(customLifecyclePillar.state.policy, customPolicy);
assert.notEqual(customLifecyclePillar.state.policy.tiers, customPolicy.tiers);

const seededPillar = init({ state: persistedState });
assert.deepEqual(seededPillar.state, persistedState);
assert.notEqual(seededPillar.state, persistedState);
assert.notEqual(seededPillar.state.policy, persistedState.policy);
seededPillar.state.enforcements[0].publicReason = "Mutated pillar state.";
assert.notEqual(persistedState.enforcements[0].publicReason, "Mutated pillar state.");

assert.throws(() => init(null), /options: expected a plain object/);
assert.throws(() => init([]), /options: expected a plain object/);
assert.throws(() => init({ extra: true }), /options.extra: unknown field/);
assert.throws(() => init({ locale: "fr" }), /options.locale/);
assert.throws(() => init({ policy: { version: 9 } }), /Invalid moderation policy/);
assert.throws(() => init({ state: { version: 1 } }), /Invalid moderation state/);
assert.throws(() => init({ policy: customPolicy, state: persistedState }), /either policy or state/);
assert.throws(() => init({ state: null }), /options.state: expected a plain object/);

const lifecycleSeed = init();
const issuedUpdate = update(lifecycleSeed, { type: "issue", request: issueRequest, now: baseTime });
assert.ok(issuedUpdate.ok, issuedUpdate.error);
assert.equal(issuedUpdate.code, "enforcement-issued");
assert.equal(issuedUpdate.enforcement.enforcementId, "enf-0001");
assert.equal(issuedUpdate.pillar.state.enforcements.length, 1);
assert.deepEqual(lifecycleSeed.state.enforcements, [], "update must not mutate the input pillar");
assert.notEqual(issuedUpdate.pillar, lifecycleSeed);
assert.notEqual(issuedUpdate.pillar.state, lifecycleSeed.state);
assert.deepEqual(validateModerationState(issuedUpdate.pillar.state), []);

const filedUpdate = update(issuedUpdate.pillar, { type: "file-appeal", request: appealRequest, now: baseTime + MS_PER_HOUR });
assert.ok(filedUpdate.ok, filedUpdate.error);
assert.equal(filedUpdate.code, "appeal-filed");
assert.equal(filedUpdate.appeal.appealId, "app-0001");
const decidedUpdate = update(filedUpdate.pillar, {
  type: "decide-appeal",
  appealId: "app-0001",
  decision: { outcome: "upheld", summary: "Reviewed the lifecycle appeal.", decidedBy: "moderator-0002", decidedAtMs: baseTime + MS_PER_DAY },
  now: baseTime + MS_PER_DAY
});
assert.ok(decidedUpdate.ok, decidedUpdate.error);
assert.equal(decidedUpdate.code, "appeal-decided");
assert.equal(decidedUpdate.appeal.status, "upheld");

const expiredUpdate = update(issuedUpdate.pillar, { type: "expire", now: baseTime + 2 * MS_PER_DAY });
assert.ok(expiredUpdate.ok);
assert.equal(expiredUpdate.code, "expired");
assert.deepEqual(expiredUpdate.expired, ["enf-0001"]);
assert.equal(expiredUpdate.pillar.state.enforcements[0].status, "expired");
const revokedUpdate = update(issuedUpdate.pillar, { type: "revoke", enforcementId: "enf-0001", now: baseTime + MS_PER_HOUR });
assert.ok(revokedUpdate.ok);
assert.equal(revokedUpdate.code, "enforcement-revoked");
assert.equal(revokedUpdate.pillar.state.enforcements[0].status, "revoked");

const localeUpdate = update(defaultPillar, { type: "set-locale", locale: "he" });
assert.ok(localeUpdate.ok);
assert.equal(localeUpdate.code, "locale-updated");
assert.equal(localeUpdate.pillar.locale, "he");
assert.equal(defaultPillar.locale, "en", "set-locale must not mutate the input pillar");
assert.equal(update(defaultPillar, { type: "set-locale", locale: "fr" }).code, "invalid-update");

assert.equal(update(defaultPillar, null).code, "invalid-update");
assert.equal(update(defaultPillar, {}).code, "invalid-update");
assert.equal(update(defaultPillar, { type: "unknown" }).code, "invalid-update");
assert.equal(update(defaultPillar, { type: "issue", request: issueRequest, now: baseTime, extra: 1 }).code, "invalid-update");
assert.equal(update(defaultPillar, { type: "expire", now: -1 }).code, "invalid-update");
assert.equal(update(null, { type: "expire" }).code, "invalid-pillar");
assert.equal(update({ ...defaultPillar, version: 2 }, { type: "expire" }).code, "invalid-pillar");
assert.equal(update({ ...defaultPillar, locale: "fr" }, { type: "expire" }).code, "invalid-pillar");
assert.equal(update({ ...defaultPillar, state: { version: 1 } }, { type: "expire" }).code, "invalid-pillar");
assert.equal(update({ ...defaultPillar, status: "disposed", state: null }, { type: "expire" }).code, "pillar-disposed");

const badIssueUpdate = update(defaultPillar, { type: "issue", request: { ...issueRequest, durationMs: MS_PER_HOUR }, now: baseTime });
assert.ok(!badIssueUpdate.ok);
assert.equal(badIssueUpdate.code, "invalid-request");
assert.deepEqual(badIssueUpdate.pillar, defaultPillar);
const piiUpdate = update(defaultPillar, { type: "issue", request: { ...issueRequest, biometricData: "raw" }, now: baseTime });
assert.equal(piiUpdate.code, "raw-pii-rejected");
assert.deepEqual(piiUpdate.pillar, defaultPillar);

const isolatedA = init();
const isolatedB = init();
const isolatedAUpdated = update(isolatedA, { type: "issue", request: issueRequest, now: baseTime });
assert.equal(isolatedAUpdated.pillar.state.enforcements.length, 1);
assert.equal(isolatedB.state.enforcements.length, 0, "instances must stay isolated");

const disposal = dispose(defaultPillar);
assert.ok(disposal.ok);
assert.equal(disposal.code, "disposed");
assert.equal(disposal.pillar.status, "disposed");
assert.equal(disposal.pillar.state, null);
assert.equal(defaultPillar.status, "ready", "dispose must not mutate the input pillar");
assert.equal(defaultPillar.state.enforcements.length, 0);
const secondDisposal = dispose(disposal.pillar);
assert.ok(secondDisposal.ok);
assert.equal(secondDisposal.code, "already-disposed");
assert.equal(dispose(null).code, "invalid-pillar");
assert.equal(dispose({ ...defaultPillar, version: 9 }).code, "invalid-pillar");
const updateAfterDispose = update(disposal.pillar, { type: "expire", now: baseTime });
assert.equal(updateAfterDispose.code, "pillar-disposed");
assert.deepEqual(updateAfterDispose.pillar, disposal.pillar);

console.log("Moderation pillar M1+M2+M3+M4 tests OK: manifest, progress, policy tiers, evidence summaries, enforcement records, appeals, moderation state validation, engine issuance, expiry, appeal decisions, revocation, queries, zone context tags, raw PII rejection, versioned state recovery, id/count limits, query bounds, en/he localization hooks, and the isolated init/update/dispose lifecycle adapter.");
