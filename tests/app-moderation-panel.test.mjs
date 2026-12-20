import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MODERATION_PREVIEW_LABEL,
  MODERATION_SAMPLE_DAY_MS,
  MODERATION_SAMPLE_STATEMENT,
  createModerationPanel,
  createModerationPreview,
  decidePreviewAppeal,
  describeModerationLocale,
  describeModerationPreview,
  expirePreviewEnforcement,
  filePreviewAppeal,
  summarizeModerationPreview
} from "../public/src/app/moderation-panel.js";

function makeElement(id) {
  const listeners = new Map();
  return {
    id,
    hidden: false,
    textContent: "",
    disabled: false,
    focused: false,
    isConnected: true,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      listeners.get(type)?.(event);
    },
    focus() {
      this.focused = true;
    }
  };
}

test("the moderation preview seeds one sample enforcement with expiry and evidence", () => {
  const now = 1_700_000_000_000;
  const preview = createModerationPreview({ now });
  assert.equal(preview.ok, true, preview.error);
  assert.equal(preview.pillar.id, "moderation");
  assert.equal(preview.enforcementId, "enf-0001");
  const summary = summarizeModerationPreview(preview.pillar);
  assert.equal(summary.ok, true);
  assert.equal(summary.enforcements.length, 1);
  const enforcement = summary.enforcements[0];
  assert.equal(enforcement.action, "suspension");
  assert.equal(enforcement.status, "active");
  assert.equal(enforcement.reasonCode, "harassment");
  assert.equal(enforcement.expiresAtMs, now + 2 * MODERATION_SAMPLE_DAY_MS);
  assert.match(enforcement.evidenceSummary, /Sample chat excerpt/);
  assert.deepEqual(summary.appeals, []);
  assert.match(describeModerationPreview(preview.pillar), /suspension · active/);
  assert.deepEqual(describeModerationLocale(preview.pillar), { locale: "en", direction: "ltr" });
  assert.equal(summarizeModerationPreview(null).ok, false);
});

test("appeal filing, decisions, and expiry run the real pillar state machine", () => {
  const preview = createModerationPreview({ now: 1000 });
  let pillar = preview.pillar;

  const filed = filePreviewAppeal(pillar, preview.enforcementId, 2000);
  assert.equal(filed.ok, true, filed.error);
  pillar = filed.pillar;
  let appeal = summarizeModerationPreview(pillar).appeals[0];
  assert.equal(appeal.status, "pending");
  assert.equal(appeal.statement, MODERATION_SAMPLE_STATEMENT);

  const duplicate = filePreviewAppeal(pillar, preview.enforcementId, 2500);
  assert.equal(duplicate.ok, false);

  const upheld = decidePreviewAppeal(pillar, appeal.appealId, "upheld", 3000);
  assert.equal(upheld.ok, true, upheld.error);
  pillar = upheld.pillar;
  appeal = summarizeModerationPreview(pillar).appeals[0];
  assert.equal(appeal.status, "upheld");
  assert.equal(appeal.decisionOutcome, "upheld");

  assert.equal(decidePreviewAppeal(pillar, appeal.appealId, "banished", 4000).ok, false);
  assert.equal(decidePreviewAppeal(pillar, "app-9999", "upheld", 4000).ok, false);

  const expired = expirePreviewEnforcement(createModerationPreview({ now: 10 }).pillar, 10 + 3 * MODERATION_SAMPLE_DAY_MS);
  assert.equal(expired.ok, true, expired.error);
  assert.equal(summarizeModerationPreview(expired.pillar).enforcements[0].status, "expired");
});

test("index.html ships one accessible labelled transparency dialog", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const panel = html.match(/<section class="moderation-panel"[\s\S]*?<\/section>/);
  assert.ok(panel, "moderation panel section must exist");
  const markup = panel[0];
  assert.match(markup, /id="moderation-panel"/);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, /aria-labelledby="moderation-title"/);
  assert.match(markup, /\bhidden\b/);
  assert.match(markup, /Local transparency preview/);
  for (const id of ["moderation-close", "moderation-notice", "moderation-enforcement", "moderation-expiry", "moderation-evidence", "moderation-appeal", "moderation-appeal-submit", "moderation-appeal-uphold", "moderation-appeal-overturn", "moderation-expire", "moderation-status"]) {
    assert.equal(html.split(`id="${id}"`).length, 2, `${id} must be unique`);
  }
  assert.doesNotMatch(html, /\/media\//);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  const source = readFileSync(new URL("../public/src/app/moderation-panel.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML/);
  assert.doesNotMatch(source, /localStorage|fetch\(/);
});

test("the moderation controller opens the sample, drives buttons, and closes", () => {
  const dom = {
    moderationPanel: makeElement("moderation-panel"),
    moderationClose: makeElement("moderation-close"),
    moderationNotice: makeElement("moderation-notice"),
    moderationEnforcement: makeElement("moderation-enforcement"),
    moderationExpiry: makeElement("moderation-expiry"),
    moderationEvidence: makeElement("moderation-evidence"),
    moderationAppeal: makeElement("moderation-appeal"),
    moderationAppealSubmit: makeElement("moderation-appeal-submit"),
    moderationAppealUphold: makeElement("moderation-appeal-uphold"),
    moderationAppealOverturn: makeElement("moderation-appeal-overturn"),
    moderationExpire: makeElement("moderation-expire"),
    moderationStatus: makeElement("moderation-status")
  };
  dom.moderationPanel.hidden = true;
  const panel = createModerationPanel({ dom, actions: {} });
  panel.bindEvents();
  assert.equal(panel.isOpen(), false);
  assert.equal(panel.open().ok, true);
  assert.equal(panel.isOpen(), true);
  assert.equal(dom.moderationClose.focused, true);
  assert.equal(dom.moderationNotice.textContent, MODERATION_PREVIEW_LABEL);
  assert.match(dom.moderationEnforcement.textContent, /suspension/);
  assert.match(dom.moderationExpiry.textContent, /Expires at/);
  assert.equal(dom.moderationAppealUphold.disabled, true);

  dom.moderationAppealSubmit.dispatch("click");
  assert.match(dom.moderationAppeal.textContent, /pending/);
  assert.equal(dom.moderationAppealUphold.disabled, false);
  dom.moderationAppealUphold.dispatch("click");
  assert.match(dom.moderationAppeal.textContent, /upheld/);
  dom.moderationExpire.dispatch("click");
  assert.match(dom.moderationStatus.textContent, /Expiry pass complete/);

  panel.close();
  assert.equal(panel.isOpen(), false);
  assert.equal(panel.dispose().ok, true);
});
