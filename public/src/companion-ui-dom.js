// Shared DOM lookup table for the companion panel. Keeps every existing DOM ID
// and returns the same element references the original controller queried.

const COMPANION_SELECTORS = Object.freeze({
  companionPanel: "#companion-panel",
  companionClose: "#companion-close",
  companionRoster: "#companion-roster",
  companionHeading: "#companion-heading",
  companionSubtitle: "#companion-subtitle",
  companionSummary: "#companion-summary",
  companionTraits: "#companion-traits",
  companionRoles: "#companion-roles",
  companionGreeting: "#companion-greeting",
  companionReducedMotion: "#companion-reduced-motion",
  companionTextSize: "#companion-text-size",
  companionCaptionSpeed: "#companion-caption-speed",
  companionAccessibilityNote: "#companion-accessibility-note",
  companionAnnouncer: "#companion-announcer",
  companionTranscriptBar: "#companion-transcript-bar",
  companionShowEarlier: "#companion-show-earlier",
  companionTranscriptCount: "#companion-transcript-count",
  companionChat: "#companion-chat",
  companionSuggestions: "#companion-suggestions",
  companionForm: "#companion-form",
  companionInput: "#companion-input",
  companionInputLabel: "#companion-input-label",
  companionSend: "#companion-send",
  companionStatus: "#companion-status",
  companionMemoryCount: "#companion-memory-count",
  companionMemoryList: "#companion-memory-list",
  companionMemoryReset: "#companion-memory-reset",
  companionMemoryExport: "#companion-memory-export",
  companionMemoryImport: "#companion-memory-import",
  companionMemoryFile: "#companion-memory-file",
  companionImportPreview: "#companion-import-preview",
  companionImportSummary: "#companion-import-summary",
  companionImportList: "#companion-import-list",
  companionImportConfirm: "#companion-import-confirm",
  companionImportCancel: "#companion-import-cancel",
  companionImportError: "#companion-import-error",
  companionStorageNotice: "#companion-storage-notice",
  companionLedgerSummary: "#companion-ledger-summary",
  companionProposalForm: "#companion-proposal-form",
  companionProposalKind: "#companion-proposal-kind",
  companionProposalAction: "#companion-proposal-action",
  companionProposalItemId: "#companion-proposal-item-id",
  companionProposalItemName: "#companion-proposal-item-name",
  companionProposalQuantity: "#companion-proposal-quantity",
  companionProposalUnitPrice: "#companion-proposal-unit-price",
  companionProposalSlotId: "#companion-proposal-slot-id",
  companionProposalTitle: "#companion-proposal-title",
  companionProposalHour: "#companion-proposal-hour",
  companionProposalDuration: "#companion-proposal-duration",
  companionProposalCreate: "#companion-proposal-create",
  companionProposalFormError: "#companion-proposal-form-error",
  companionProposalPreview: "#companion-proposal-preview",
  companionProposalPreviewTitle: "#companion-proposal-preview-title",
  companionProposalSummary: "#companion-proposal-summary",
  companionProposalDetail: "#companion-proposal-detail",
  companionProposalConsequences: "#companion-proposal-consequences",
  companionProposalStatus: "#companion-proposal-status",
  companionProposalConfirm: "#companion-proposal-confirm",
  companionProposalCancel: "#companion-proposal-cancel",
  companionProposalError: "#companion-proposal-error"
});

export function queryCompanionElements(doc = document) {
  const elements = {};
  for (const [key, selector] of Object.entries(COMPANION_SELECTORS)) {
    elements[key] = doc.querySelector(selector);
  }
  return elements;
}
