// Browser-shell transparency panel for the merged `moderation` pillar
// (consumed read-only through its public index.js lifecycle contract).
// Runs the real timed-suspension/appeal state machine on an isolated local
// sample fixture: no server, no account data, no PII, no raw biometrics.

import {
  dispose as disposePillar,
  getModerationPillarLocale,
  init as initPillar,
  update as updatePillar
} from "../../pillars/moderation/index.js";

export const MODERATION_PANEL_VERSION = 1;
export const MODERATION_PREVIEW_LABEL = "Local transparency preview — no server or account data";
export const MODERATION_SAMPLE_HOUR_MS = 60 * 60 * 1000;
export const MODERATION_SAMPLE_DAY_MS = 24 * MODERATION_SAMPLE_HOUR_MS;
export const MODERATION_SAMPLE_STATEMENT = "Sample appeal: I would like a second moderator to review this.";
export const MODERATION_SAMPLE_EVIDENCE = Object.freeze({
  summary: "Sample chat excerpt: three repeated insults inside two minutes (fictional preview data).",
  source: "player-report",
  referenceIds: Object.freeze(["report-sample-0007"])
});

function clone(value) {
  return structuredClone(value);
}

/** Seed one sample enforcement so the panel can demonstrate the real state machine. */
export function createModerationPreview({ now = 0 } = {}) {
  const pillar = initPillar({ locale: "en" });
  const issued = updatePillar(pillar, {
    type: "issue",
    request: {
      targetAccountId: "acct-0001",
      action: "suspension",
      severity: "minor",
      reasonCode: "harassment",
      publicReason: "Sample: repeated targeted harassment in a public channel.",
      evidence: { ...MODERATION_SAMPLE_EVIDENCE, observedAtMs: now },
      issuedBy: "moderator-0001",
      durationMs: 2 * MODERATION_SAMPLE_DAY_MS,
      issuedAtMs: now
    },
    now
  });
  if (!issued.ok) return { ok: false, error: issued.error, pillar, enforcementId: null };
  return { ok: true, error: "", pillar: issued.pillar, enforcementId: issued.enforcement.enforcementId };
}

/** Plain, bounded snapshot of the preview's enforcements and appeals. */
export function summarizeModerationPreview(pillar) {
  const state = pillar?.state;
  if (!state) return { ok: false, error: "moderation preview unavailable", enforcements: [], appeals: [] };
  return {
    ok: true,
    error: "",
    enforcements: (state.enforcements ?? []).map(enforcement => ({
      enforcementId: enforcement.enforcementId,
      targetAccountId: enforcement.targetAccountId,
      action: enforcement.action,
      severity: enforcement.severity,
      status: enforcement.status,
      reasonCode: enforcement.reasonCode,
      publicReason: enforcement.publicReason,
      evidenceSummary: enforcement.evidence?.summary ?? "",
      issuedAtMs: enforcement.issuedAtMs,
      expiresAtMs: enforcement.expiresAtMs,
      remainingMs: enforcement.expiresAtMs === null ? 0 : Math.max(0, enforcement.expiresAtMs - enforcement.issuedAtMs)
    })),
    appeals: (state.appeals ?? []).map(appeal => ({
      appealId: appeal.appealId,
      enforcementId: appeal.enforcementId,
      status: appeal.status,
      statement: appeal.statement,
      decisionOutcome: appeal.decision?.outcome ?? null,
      decisionSummary: appeal.decision?.summary ?? ""
    }))
  };
}

export function describeModerationPreview(pillar) {
  const summary = summarizeModerationPreview(pillar);
  if (!summary.ok) return summary.error;
  const enforcement = summary.enforcements[0] ?? null;
  const appeal = summary.appeals[0] ?? null;
  if (!enforcement) return "No sample enforcement is loaded.";
  const expiry = enforcement.expiresAtMs === null ? "no expiry" : `expires at ${enforcement.expiresAtMs}`;
  return `${enforcement.action} · ${enforcement.status} · ${expiry}${appeal ? ` · appeal ${appeal.status}` : ""}`;
}

function applyEvent(pillar, event) {
  const result = updatePillar(pillar, event);
  return result.ok
    ? { ok: true, error: "", pillar: result.pillar, payload: result }
    : { ok: false, error: result.error, pillar, payload: result };
}

export function filePreviewAppeal(pillar, enforcementId, now = 0) {
  return applyEvent(pillar, {
    type: "file-appeal",
    request: { enforcementId, statement: MODERATION_SAMPLE_STATEMENT },
    now
  });
}

export function decidePreviewAppeal(pillar, appealId, outcome = "upheld", now = 0) {
  if (!["upheld", "overturned", "reduced"].includes(outcome)) {
    return { ok: false, error: `decision.outcome: expected upheld, overturned, or reduced`, pillar };
  }
  const decision = {
    outcome,
    decidedBy: "moderator-0002",
    decidedAtMs: now,
    summary: outcome === "upheld" ? "Sample review upheld the sample enforcement." : "Sample review changed the sample enforcement."
  };
  if (outcome === "reduced") decision.adjustedDurationMs = MODERATION_SAMPLE_HOUR_MS;
  return applyEvent(pillar, { type: "decide-appeal", appealId, decision, now });
}

export function expirePreviewEnforcement(pillar, now = 0) {
  return applyEvent(pillar, { type: "expire", now });
}

/** English presentation labels from the pillar's own locale adapter. */
export function describeModerationLocale(pillar) {
  const adapter = getModerationPillarLocale(pillar);
  return adapter ? { locale: adapter.locale, direction: adapter.direction } : null;
}

export function getModerationDomElements(root) {
  const byId = id => root.querySelector(`#${id}`);
  return {
    moderationPanel: byId("moderation-panel"),
    moderationClose: byId("moderation-close"),
    moderationNotice: byId("moderation-notice"),
    moderationEnforcement: byId("moderation-enforcement"),
    moderationExpiry: byId("moderation-expiry"),
    moderationEvidence: byId("moderation-evidence"),
    moderationAppeal: byId("moderation-appeal"),
    moderationAppealSubmit: byId("moderation-appeal-submit"),
    moderationAppealUphold: byId("moderation-appeal-uphold"),
    moderationAppealOverturn: byId("moderation-appeal-overturn"),
    moderationExpire: byId("moderation-expire"),
    moderationStatus: byId("moderation-status")
  };
}

export function createModerationPanel({ dom, actions, now = () => 0 }) {
  const elements = dom ?? {};
  let pillar = null;
  let enforcementId = null;
  let returnFocus = null;
  let stamp = 0;
  const nextNow = () => {
    stamp = Math.max(stamp + 1, Math.trunc(now()));
    return stamp;
  };
  const isOpen = () => Boolean(elements.moderationPanel) && elements.moderationPanel.hidden === false;

  function setStatus(message) {
    if (elements.moderationStatus) elements.moderationStatus.textContent = message;
  }

  function render() {
    const summary = summarizeModerationPreview(pillar);
    const enforcement = summary.enforcements[0] ?? null;
    const appeal = summary.appeals[0] ?? null;
    if (elements.moderationNotice) elements.moderationNotice.textContent = MODERATION_PREVIEW_LABEL;
    if (elements.moderationEnforcement) {
      elements.moderationEnforcement.textContent = enforcement
        ? `${enforcement.action} · ${enforcement.status} · reason: ${enforcement.reasonCode} · ${enforcement.publicReason}`
        : "No sample enforcement is loaded.";
    }
    if (elements.moderationExpiry) {
      elements.moderationExpiry.textContent = enforcement
        ? enforcement.expiresAtMs === null
          ? "No expiry (warning)."
          : `Expires at ${enforcement.expiresAtMs} (${Math.round(enforcement.remainingMs / MODERATION_SAMPLE_HOUR_MS)}h sample window).`
        : "";
    }
    if (elements.moderationEvidence) {
      elements.moderationEvidence.textContent = enforcement ? `Evidence summary: ${enforcement.evidenceSummary}` : "";
    }
    if (elements.moderationAppeal) {
      elements.moderationAppeal.textContent = appeal
        ? `Appeal ${appeal.appealId} · ${appeal.status}${appeal.decisionOutcome ? ` · decision: ${appeal.decisionOutcome}` : " · awaiting a decision"} · "${appeal.statement}"`
        : "No appeal filed yet. Submit a sample appeal to see the real review path.";
    }
    if (elements.moderationAppealUphold) elements.moderationAppealUphold.disabled = !appeal || appeal.status !== "pending";
    if (elements.moderationAppealOverturn) elements.moderationAppealOverturn.disabled = !appeal || appeal.status !== "pending";
    if (elements.moderationAppealSubmit) elements.moderationAppealSubmit.disabled = Boolean(appeal) || !enforcement;
  }

  function apply(result, message) {
    if (!result.ok) {
      setStatus(result.error);
      return;
    }
    pillar = result.pillar;
    setStatus(message);
    render();
  }

  function isFocusableReturnTarget(el) {
    return Boolean(
      el &&
      typeof el.focus === "function" &&
      el.isConnected !== false &&
      el.hidden !== true &&
      el.offsetParent !== null &&
      (typeof el.closest !== "function" || !el.closest("[hidden]")) &&
      (typeof document === "undefined" || el !== document.body)
    );
  }

  function open({ returnFocus: explicitReturnFocus } = {}) {
    const capturedFocus = explicitReturnFocus ?? (typeof document !== "undefined" ? document.activeElement : null);
    const created = createModerationPreview({ now: nextNow() });
    pillar = created.pillar;
    enforcementId = created.enforcementId;
    returnFocus = capturedFocus;
    render();
    setStatus(created.ok ? "Sample enforcement loaded. Nothing leaves this page." : created.error);
    if (elements.moderationPanel) elements.moderationPanel.hidden = false;
    elements.moderationClose?.focus();
    return { ok: created.ok };
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    elements.moderationPanel.hidden = true;
    if (restoreFocus) {
      const target = isFocusableReturnTarget(returnFocus)
        ? returnFocus
        : isFocusableReturnTarget(elements.menuButton)
          ? elements.menuButton
          : null;
      target?.focus();
    }
    returnFocus = null;
  }

  function bindEvents() {
    elements.moderationClose?.addEventListener("click", () => close());
    elements.moderationAppealSubmit?.addEventListener("click", () => {
      if (!enforcementId) return;
      apply(filePreviewAppeal(pillar, enforcementId, nextNow()), "Sample appeal filed.");
    });
    elements.moderationAppealUphold?.addEventListener("click", () => {
      const appeal = pillar?.state?.appeals?.[0];
      if (appeal) apply(decidePreviewAppeal(pillar, appeal.appealId, "upheld", nextNow()), "Sample appeal upheld.");
    });
    elements.moderationAppealOverturn?.addEventListener("click", () => {
      const appeal = pillar?.state?.appeals?.[0];
      if (appeal) apply(decidePreviewAppeal(pillar, appeal.appealId, "overturned", nextNow()), "Sample appeal overturned.");
    });
    elements.moderationExpire?.addEventListener("click", () => {
      apply(expirePreviewEnforcement(pillar, nextNow()), "Expiry pass complete.");
    });
  }

  function dispose() {
    if (pillar) {
      const disposed = disposePillar(pillar);
      if (disposed.ok) pillar = disposed.pillar;
    }
    return { ok: true };
  }

  return {
    version: MODERATION_PANEL_VERSION,
    open,
    close,
    render,
    bindEvents,
    dispose,
    isOpen,
    getPillar: () => pillar
  };
}
