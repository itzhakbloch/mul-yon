// Mutable controller state and shared defaults for the companion panel.
// Pure data: no DOM access, so modules can share state through one owner object.

import {
  DEFAULT_TRANSCRIPT_WINDOW,
  createCompanionStore,
  createOfflineAdapter
} from "./companion.js";
import { normalizeCompanionAccessibility } from "./companion-accessibility.js";
import { createCompanionLedger } from "./companion-proposals.js";

export const COMPANION_STORAGE_KEY = "mulyon.companion.store.v1";
export const DEFAULT_COMPANION_SUGGESTIONS = ["Where am I?", "Any arcade tips?"];

export function createCompanionUIState() {
  return {
    companionAdapter: createOfflineAdapter(),
    companionReturnFocus: null,
    companionCatalog: null,
    companionStorageIssue: null,
    companionStore: createCompanionStore(),
    companionBusy: false,
    companionSuggestionList: [...DEFAULT_COMPANION_SUGGESTIONS],
    companionEditingEntryId: null,
    companionDeletingEntryId: null,
    companionPendingImport: null,
    companionPendingExternalStore: null,
    companionTranscriptVisibleCount: DEFAULT_TRANSCRIPT_WINDOW,
    companionAccessibility: normalizeCompanionAccessibility({}),
    companionCaptionReveal: null,
    companionAnnouncementTimer: 0,
    companionLedger: createCompanionLedger(),
    companionPendingProposal: null,
    companionProposalSerial: 0
  };
}
