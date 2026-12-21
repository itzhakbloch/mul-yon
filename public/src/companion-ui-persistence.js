// Companion panel persistence, accessibility preferences, storage-event sync,
// announcements, and transient-state reset.

import {
  COMPANION_ACCESSIBILITY_STORAGE_KEY,
  describeCompanionAccessibility,
  normalizeCompanionAccessibility,
  parseCompanionAccessibility,
  serializeCompanionAccessibility
} from "./companion-accessibility.js";
import {
  DEFAULT_TRANSCRIPT_WINDOW,
  createCompanionStore,
  parseCompanionStore,
  serializeCompanionStore,
  setSelectedCompanion
} from "./companion.js";
import {
  COMPANION_LEDGER_STORAGE_KEY,
  createCompanionLedger,
  parseCompanionLedger,
  serializeCompanionLedger
} from "./companion-proposals.js";
import {
  COMPANION_STORAGE_KEY,
  DEFAULT_COMPANION_SUGGESTIONS
} from "./companion-ui-state.js";

function isStorageQuotaError(error) {
  if (!error) return false;
  return error.name === "QuotaExceededError"
    || error.name === "NS_ERROR_DOM_QUOTA_REACHED"
    || error.code === 22
    || error.code === 1014;
}

export function attachCompanionPersistence(ui, shell) {
  const {
    companionStorageNotice,
    companionAccessibilityNote,
    companionReducedMotion,
    companionTextSize,
    companionCaptionSpeed,
    companionPanel,
    companionAnnouncer,
    companionStatus
  } = ui.dom;
  const state = ui.state;

  function renderCompanionStorageNotice() {
    const issue = state.companionStorageIssue;
    companionStorageNotice.hidden = !issue;
    companionStorageNotice.textContent = issue ? issue.message : "";
    companionStorageNotice.dataset.kind = issue ? issue.kind : "";
  }

  function loadCompanionStore() {
    try {
      return parseCompanionStore(window.localStorage.getItem(COMPANION_STORAGE_KEY));
    } catch (error) {
      state.companionStorageIssue = {
        kind: "unavailable",
        message: "Local storage could not be read. Companion changes will be kept in this tab only until storage is available."
      };
      renderCompanionStorageNotice();
      console.warn("Companion storage is unavailable; using an in-memory store.", error);
      return createCompanionStore();
    }
  }

  function saveCompanionStore() {
    try {
      window.localStorage.setItem(COMPANION_STORAGE_KEY, serializeCompanionStore(state.companionStore));
      if (state.companionStorageIssue) {
        state.companionStorageIssue = null;
        renderCompanionStorageNotice();
      }
      return true;
    } catch (error) {
      const quota = isStorageQuotaError(error);
      state.companionStorageIssue = quota
        ? {
          kind: "quota",
          message: "Local storage is full. Companion changes are kept in this tab only. Free browser storage or delete some saved memory, then try again."
        }
        : {
          kind: "unavailable",
          message: "Local storage is unavailable. Companion changes are kept in this tab only until saving works again."
        };
      renderCompanionStorageNotice();
      console.warn(quota ? "Companion storage quota exceeded." : "Could not save companion memory to local storage.", error);
      return false;
    }
  }

  function loadCompanionLedger() {
    try {
      return parseCompanionLedger(window.localStorage.getItem(COMPANION_LEDGER_STORAGE_KEY));
    } catch (error) {
      console.warn("Companion practice ledger could not be read; using a fresh local ledger.", error);
      return createCompanionLedger();
    }
  }

  function saveCompanionLedger() {
    try {
      window.localStorage.setItem(COMPANION_LEDGER_STORAGE_KEY, serializeCompanionLedger(state.companionLedger));
      return true;
    } catch (error) {
      console.warn("Companion practice ledger could not be saved.", error);
      return false;
    }
  }

  function loadCompanionAccessibility() {
    try {
      return parseCompanionAccessibility(window.localStorage.getItem(COMPANION_ACCESSIBILITY_STORAGE_KEY));
    } catch (error) {
      console.warn("Companion accessibility preferences could not be read; using defaults.", error);
      return normalizeCompanionAccessibility({});
    }
  }

  function saveCompanionAccessibility() {
    try {
      window.localStorage.setItem(COMPANION_ACCESSIBILITY_STORAGE_KEY, serializeCompanionAccessibility(state.companionAccessibility));
      companionAccessibilityNote.textContent = "Saved on this device. Reduced motion also turns off reply reveal.";
      return true;
    } catch (error) {
      companionAccessibilityNote.textContent = "Kept in this tab only; local storage could not save this preference.";
      console.warn("Companion accessibility preferences could not be saved.", error);
      return false;
    }
  }

  function cancelCompanionCaptionReveal() {
    if (state.companionCaptionReveal?.timer) clearTimeout(state.companionCaptionReveal.timer);
    state.companionCaptionReveal = null;
  }

  function applyCompanionAccessibility(prefs, { persist = false } = {}) {
    const previous = state.companionAccessibility;
    state.companionAccessibility = normalizeCompanionAccessibility(prefs);
    companionReducedMotion.checked = state.companionAccessibility.reducedMotion;
    companionTextSize.value = state.companionAccessibility.textSize;
    companionCaptionSpeed.value = state.companionAccessibility.captionSpeed;
    companionPanel.dataset.textSize = state.companionAccessibility.textSize;
    shell.dataset.reducedMotion = state.companionAccessibility.reducedMotion ? "true" : "false";
    const pacingChanged = previous.reducedMotion !== state.companionAccessibility.reducedMotion
      || previous.captionSpeed !== state.companionAccessibility.captionSpeed;
    const revealInProgress = Boolean(state.companionCaptionReveal && !state.companionCaptionReveal.complete);
    if (revealInProgress && pacingChanged) {
      cancelCompanionCaptionReveal();
      if (!companionPanel.hidden) ui.renderCompanionPanel();
    }
    let saved = true;
    if (persist) saved = saveCompanionAccessibility();
    if (saved) companionAccessibilityNote.textContent = "Saved on this device. Reduced motion also turns off reply reveal.";
    return saved;
  }

  function announceCompanion(message) {
    const text = String(message ?? "").trim();
    if (!text || !companionAnnouncer) return;
    clearTimeout(state.companionAnnouncementTimer);
    companionAnnouncer.textContent = "";
    state.companionAnnouncementTimer = setTimeout(() => {
      companionAnnouncer.textContent = text;
      state.companionAnnouncementTimer = 0;
    }, 20);
  }

  function setCompanionStatus(message, tone = "muted") {
    companionStatus.textContent = message;
    companionStatus.classList.toggle("is-ok", tone === "ok");
    companionStatus.classList.toggle("is-muted", tone === "muted");
  }

  function normalizeCompanionSelectionForCatalog() {
    if (!state.companionCatalog || !state.companionStore.selectedPersonaId) return;
    if (!state.companionCatalog.personas.some(persona => persona.id === state.companionStore.selectedPersonaId)) {
      state.companionStore = setSelectedCompanion(state.companionStore, null);
    }
  }

  function resetCompanionTransientState() {
    state.companionEditingEntryId = null;
    state.companionDeletingEntryId = null;
    ui.clearCompanionImportPreview();
    ui.clearCompanionProposalPreview();
    cancelCompanionCaptionReveal();
    state.companionSuggestionList = [...DEFAULT_COMPANION_SUGGESTIONS];
    state.companionTranscriptVisibleCount = DEFAULT_TRANSCRIPT_WINDOW;
  }

  function adoptExternalCompanionStore(nextStore) {
    state.companionStore = parseCompanionStore(nextStore);
    resetCompanionTransientState();
    normalizeCompanionSelectionForCatalog();
    ui.renderCompanionPanel();
    if (!companionPanel.hidden) {
      setCompanionStatus("Companion memory updated from another tab.", "muted");
    }
  }

  function adoptPendingExternalCompanionStore() {
    if (!state.companionPendingExternalStore) return false;
    state.companionStore = state.companionPendingExternalStore;
    state.companionPendingExternalStore = null;
    resetCompanionTransientState();
    normalizeCompanionSelectionForCatalog();
    return true;
  }

  function handleCompanionStorageEvent(event) {
    if (event.key === COMPANION_ACCESSIBILITY_STORAGE_KEY) {
      applyCompanionAccessibility(parseCompanionAccessibility(event.newValue), { persist: false });
      if (!companionPanel.hidden) {
        announceCompanion(`Display settings updated from another tab. ${describeCompanionAccessibility(state.companionAccessibility)}`);
      }
      return;
    }
    if (event.key === COMPANION_LEDGER_STORAGE_KEY) {
      state.companionLedger = parseCompanionLedger(event.newValue);
      ui.renderCompanionPanel();
      if (!companionPanel.hidden) {
        setCompanionStatus("Practice ledger updated from another tab.", "muted");
        announceCompanion("Practice ledger updated from another tab.");
      }
      return;
    }
    if (event.key !== COMPANION_STORAGE_KEY && event.key !== null) return;
    if (event.key === null) {
      applyCompanionAccessibility(parseCompanionAccessibility(null), { persist: false });
      state.companionLedger = createCompanionLedger();
    }
    const nextStore = parseCompanionStore(event.key === null ? null : event.newValue);
    if (state.companionBusy) {
      state.companionPendingExternalStore = nextStore;
      return;
    }
    adoptExternalCompanionStore(nextStore);
  }

  Object.assign(ui, {
    loadCompanionStore,
    saveCompanionStore,
    loadCompanionLedger,
    saveCompanionLedger,
    loadCompanionAccessibility,
    saveCompanionAccessibility,
    cancelCompanionCaptionReveal,
    applyCompanionAccessibility,
    announceCompanion,
    setCompanionStatus,
    resetCompanionTransientState,
    adoptPendingExternalCompanionStore,
    handleCompanionStorageEvent
  });
}
