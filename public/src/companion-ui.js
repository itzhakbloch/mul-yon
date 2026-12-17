import {
  COMPANION_ACCESSIBILITY_STORAGE_KEY,
  COMPANION_CAPTION_SPEEDS,
  describeCompanionAccessibility,
  getCompanionCaptionReveal,
  normalizeCompanionAccessibility,
  parseCompanionAccessibility,
  serializeCompanionAccessibility,
  updateCompanionAccessibility
} from "./companion-accessibility.js";
import {
  DEFAULT_TRANSCRIPT_PAGE_SIZE,
  DEFAULT_TRANSCRIPT_WINDOW,
  MAX_MEMORY_EXPORT_BYTES,
  appendPersonaMemory,
  askCompanion,
  clearPersonaMemory,
  createCompanionStore,
  createOfflineAdapter,
  deletePersonaMemoryEntry,
  editPersonaMemoryEntry,
  exportPersonaMemory,
  getCompanionTranscriptWindow,
  getPersonaMemory,
  importPersonaMemory,
  parseCompanionStore,
  parsePersonaMemoryExport,
  previewPersonaMemoryImport,
  serializeCompanionStore,
  setSelectedCompanion,
  validateCompanionCatalog
} from "./companion.js";
import {
  COMPANION_LEDGER_STORAGE_KEY,
  cancelCompanionProposal,
  confirmCompanionProposal,
  createCompanionLedger,
  createCompanionProposalForPersona,
  formatCompanionLedgerSummary,
  getCompanionProposalPreview,
  parseCompanionLedger,
  serializeCompanionLedger,
  validateCompanionProposalAgainstLedger,
  validateCompanionProposalRequest
} from "./companion-proposals.js";

const COMPANION_STORAGE_KEY = "mulyon.companion.store.v1";
const DEFAULT_COMPANION_SUGGESTIONS = ["Where am I?", "Any arcade tips?"];

function isStorageQuotaError(error) {
  if (!error) return false;
  return error.name === "QuotaExceededError"
    || error.name === "NS_ERROR_DOM_QUOTA_REACHED"
    || error.code === 22
    || error.code === 1014;
}

function formatCompanionExportTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function createCompanionUI({
  shell,
  canvas,
  lookHint,
  getWorldContext,
  onBeforeOpen
}) {
  const companionButton = document.querySelector("#companion-button");
  const companionPanel = document.querySelector("#companion-panel");
  const companionClose = document.querySelector("#companion-close");
  const companionRoster = document.querySelector("#companion-roster");
  const companionHeading = document.querySelector("#companion-heading");
  const companionSubtitle = document.querySelector("#companion-subtitle");
  const companionSummary = document.querySelector("#companion-summary");
  const companionTraits = document.querySelector("#companion-traits");
  const companionRoles = document.querySelector("#companion-roles");
  const companionGreeting = document.querySelector("#companion-greeting");
  const companionReducedMotion = document.querySelector("#companion-reduced-motion");
  const companionTextSize = document.querySelector("#companion-text-size");
  const companionCaptionSpeed = document.querySelector("#companion-caption-speed");
  const companionAccessibilityNote = document.querySelector("#companion-accessibility-note");
  const companionAnnouncer = document.querySelector("#companion-announcer");
  const companionTranscriptBar = document.querySelector("#companion-transcript-bar");
  const companionShowEarlier = document.querySelector("#companion-show-earlier");
  const companionTranscriptCount = document.querySelector("#companion-transcript-count");
  const companionChat = document.querySelector("#companion-chat");
  const companionSuggestions = document.querySelector("#companion-suggestions");
  const companionForm = document.querySelector("#companion-form");
  const companionInput = document.querySelector("#companion-input");
  const companionInputLabel = document.querySelector("#companion-input-label");
  const companionSend = document.querySelector("#companion-send");
  const companionStatus = document.querySelector("#companion-status");
  const companionMemoryCount = document.querySelector("#companion-memory-count");
  const companionMemoryList = document.querySelector("#companion-memory-list");
  const companionMemoryReset = document.querySelector("#companion-memory-reset");
  const companionMemoryExport = document.querySelector("#companion-memory-export");
  const companionMemoryImport = document.querySelector("#companion-memory-import");
  const companionMemoryFile = document.querySelector("#companion-memory-file");
  const companionImportPreview = document.querySelector("#companion-import-preview");
  const companionImportSummary = document.querySelector("#companion-import-summary");
  const companionImportList = document.querySelector("#companion-import-list");
  const companionImportConfirm = document.querySelector("#companion-import-confirm");
  const companionImportCancel = document.querySelector("#companion-import-cancel");
  const companionImportError = document.querySelector("#companion-import-error");
  const companionStorageNotice = document.querySelector("#companion-storage-notice");
  const companionLedgerSummary = document.querySelector("#companion-ledger-summary");
  const companionProposalForm = document.querySelector("#companion-proposal-form");
  const companionProposalKind = document.querySelector("#companion-proposal-kind");
  const companionProposalAction = document.querySelector("#companion-proposal-action");
  const companionProposalItemId = document.querySelector("#companion-proposal-item-id");
  const companionProposalItemName = document.querySelector("#companion-proposal-item-name");
  const companionProposalQuantity = document.querySelector("#companion-proposal-quantity");
  const companionProposalUnitPrice = document.querySelector("#companion-proposal-unit-price");
  const companionProposalSlotId = document.querySelector("#companion-proposal-slot-id");
  const companionProposalTitle = document.querySelector("#companion-proposal-title");
  const companionProposalHour = document.querySelector("#companion-proposal-hour");
  const companionProposalDuration = document.querySelector("#companion-proposal-duration");
  const companionProposalCreate = document.querySelector("#companion-proposal-create");
  const companionProposalFormError = document.querySelector("#companion-proposal-form-error");
  const companionProposalPreview = document.querySelector("#companion-proposal-preview");
  const companionProposalPreviewTitle = document.querySelector("#companion-proposal-preview-title");
  const companionProposalSummary = document.querySelector("#companion-proposal-summary");
  const companionProposalDetail = document.querySelector("#companion-proposal-detail");
  const companionProposalConsequences = document.querySelector("#companion-proposal-consequences");
  const companionProposalStatus = document.querySelector("#companion-proposal-status");
  const companionProposalConfirm = document.querySelector("#companion-proposal-confirm");
  const companionProposalCancel = document.querySelector("#companion-proposal-cancel");
  const companionProposalError = document.querySelector("#companion-proposal-error");

  const companionAdapter = createOfflineAdapter();
  let companionReturnFocus = null;
  let companionCatalog = null;
  let companionStorageIssue = null;
  let companionStore = loadCompanionStore();
  let companionBusy = false;
  let companionSuggestionList = [...DEFAULT_COMPANION_SUGGESTIONS];
  let companionEditingEntryId = null;
  let companionDeletingEntryId = null;
  let companionPendingImport = null;
  let companionPendingExternalStore = null;
  let companionTranscriptVisibleCount = DEFAULT_TRANSCRIPT_WINDOW;
  let companionAccessibility = loadCompanionAccessibility();
  let companionCaptionReveal = null;
  let companionAnnouncementTimer = 0;
  let companionLedger = loadCompanionLedger();
  let companionPendingProposal = null;
  let companionProposalSerial = 0;

  function renderCompanionStorageNotice() {
    const issue = companionStorageIssue;
    companionStorageNotice.hidden = !issue;
    companionStorageNotice.textContent = issue ? issue.message : "";
    companionStorageNotice.dataset.kind = issue ? issue.kind : "";
  }

  function loadCompanionStore() {
    try {
      return parseCompanionStore(window.localStorage.getItem(COMPANION_STORAGE_KEY));
    } catch (error) {
      companionStorageIssue = {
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
      window.localStorage.setItem(COMPANION_STORAGE_KEY, serializeCompanionStore(companionStore));
      if (companionStorageIssue) {
        companionStorageIssue = null;
        renderCompanionStorageNotice();
      }
      return true;
    } catch (error) {
      const quota = isStorageQuotaError(error);
      companionStorageIssue = quota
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
      window.localStorage.setItem(COMPANION_LEDGER_STORAGE_KEY, serializeCompanionLedger(companionLedger));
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
      window.localStorage.setItem(COMPANION_ACCESSIBILITY_STORAGE_KEY, serializeCompanionAccessibility(companionAccessibility));
      companionAccessibilityNote.textContent = "Saved on this device. Reduced motion also turns off reply reveal.";
      return true;
    } catch (error) {
      companionAccessibilityNote.textContent = "Kept in this tab only; local storage could not save this preference.";
      console.warn("Companion accessibility preferences could not be saved.", error);
      return false;
    }
  }

  function cancelCompanionCaptionReveal() {
    if (companionCaptionReveal?.timer) clearTimeout(companionCaptionReveal.timer);
    companionCaptionReveal = null;
  }

  function applyCompanionAccessibility(prefs, { persist = false } = {}) {
    const previous = companionAccessibility;
    companionAccessibility = normalizeCompanionAccessibility(prefs);
    companionReducedMotion.checked = companionAccessibility.reducedMotion;
    companionTextSize.value = companionAccessibility.textSize;
    companionCaptionSpeed.value = companionAccessibility.captionSpeed;
    companionPanel.dataset.textSize = companionAccessibility.textSize;
    shell.dataset.reducedMotion = companionAccessibility.reducedMotion ? "true" : "false";
    const pacingChanged = previous.reducedMotion !== companionAccessibility.reducedMotion
      || previous.captionSpeed !== companionAccessibility.captionSpeed;
    const revealInProgress = Boolean(companionCaptionReveal && !companionCaptionReveal.complete);
    if (revealInProgress && pacingChanged) {
      cancelCompanionCaptionReveal();
      if (!companionPanel.hidden) renderCompanionPanel();
    }
    let saved = true;
    if (persist) saved = saveCompanionAccessibility();
    if (saved) companionAccessibilityNote.textContent = "Saved on this device. Reduced motion also turns off reply reveal.";
    return saved;
  }

  function announceCompanion(message) {
    const text = String(message ?? "").trim();
    if (!text || !companionAnnouncer) return;
    clearTimeout(companionAnnouncementTimer);
    companionAnnouncer.textContent = "";
    companionAnnouncementTimer = setTimeout(() => {
      companionAnnouncer.textContent = text;
      companionAnnouncementTimer = 0;
    }, 20);
  }

  function normalizeCompanionSelectionForCatalog() {
    if (!companionCatalog || !companionStore.selectedPersonaId) return;
    if (!companionCatalog.personas.some(persona => persona.id === companionStore.selectedPersonaId)) {
      companionStore = setSelectedCompanion(companionStore, null);
    }
  }

  function resetCompanionTransientState() {
    companionEditingEntryId = null;
    companionDeletingEntryId = null;
    clearCompanionImportPreview();
    clearCompanionProposalPreview();
    cancelCompanionCaptionReveal();
    companionSuggestionList = [...DEFAULT_COMPANION_SUGGESTIONS];
    companionTranscriptVisibleCount = DEFAULT_TRANSCRIPT_WINDOW;
  }

  function adoptExternalCompanionStore(nextStore) {
    companionStore = parseCompanionStore(nextStore);
    resetCompanionTransientState();
    normalizeCompanionSelectionForCatalog();
    renderCompanionPanel();
    if (!companionPanel.hidden) {
      setCompanionStatus("Companion memory updated from another tab.", "muted");
    }
  }

  function adoptPendingExternalCompanionStore() {
    if (!companionPendingExternalStore) return false;
    companionStore = companionPendingExternalStore;
    companionPendingExternalStore = null;
    resetCompanionTransientState();
    normalizeCompanionSelectionForCatalog();
    return true;
  }

  function handleCompanionStorageEvent(event) {
    if (event.key === COMPANION_ACCESSIBILITY_STORAGE_KEY) {
      applyCompanionAccessibility(parseCompanionAccessibility(event.newValue), { persist: false });
      if (!companionPanel.hidden) {
        announceCompanion(`Display settings updated from another tab. ${describeCompanionAccessibility(companionAccessibility)}`);
      }
      return;
    }
    if (event.key === COMPANION_LEDGER_STORAGE_KEY) {
      companionLedger = parseCompanionLedger(event.newValue);
      renderCompanionPanel();
      if (!companionPanel.hidden) {
        setCompanionStatus("Practice ledger updated from another tab.", "muted");
        announceCompanion("Practice ledger updated from another tab.");
      }
      return;
    }
    if (event.key !== COMPANION_STORAGE_KEY && event.key !== null) return;
    if (event.key === null) {
      applyCompanionAccessibility(parseCompanionAccessibility(null), { persist: false });
      companionLedger = createCompanionLedger();
    }
    const nextStore = parseCompanionStore(event.key === null ? null : event.newValue);
    if (companionBusy) {
      companionPendingExternalStore = nextStore;
      return;
    }
    adoptExternalCompanionStore(nextStore);
  }

  function getSelectedCompanion() {
    if (!companionCatalog || !companionStore.selectedPersonaId) return null;
    return companionCatalog.personas.find(persona => persona.id === companionStore.selectedPersonaId) || null;
  }

  function setCompanionStatus(message, tone = "muted") {
    companionStatus.textContent = message;
    companionStatus.classList.toggle("is-ok", tone === "ok");
    companionStatus.classList.toggle("is-muted", tone === "muted");
  }

  function updateCompanionProposalFieldVisibility() {
    const kind = companionProposalKind.value;
    for (const field of companionProposalForm.querySelectorAll("[data-proposal-show]")) {
      field.hidden = !field.dataset.proposalShow.split(/\s+/).includes(kind);
    }
  }

  function readCompanionProposalInteger(input) {
    const raw = input.value.trim();
    if (!raw) return Number.NaN;
    return Number(raw);
  }

  function readCompanionProposalRequest() {
    const kind = companionProposalKind.value;
    if (kind === "inventory") {
      return {
        kind: "inventory",
        action: companionProposalAction.value,
        itemId: companionProposalItemId.value.trim().toLowerCase(),
        itemName: companionProposalItemName.value.trim(),
        quantity: readCompanionProposalInteger(companionProposalQuantity)
      };
    }
    if (kind === "purchase") {
      return {
        kind: "purchase",
        itemId: companionProposalItemId.value.trim().toLowerCase(),
        itemName: companionProposalItemName.value.trim(),
        quantity: readCompanionProposalInteger(companionProposalQuantity),
        unitPrice: readCompanionProposalInteger(companionProposalUnitPrice),
        currency: "tokens"
      };
    }
    return {
      kind: "schedule",
      slotId: companionProposalSlotId.value.trim().toLowerCase(),
      title: companionProposalTitle.value.trim(),
      hour: readCompanionProposalInteger(companionProposalHour),
      durationMinutes: readCompanionProposalInteger(companionProposalDuration)
    };
  }

  function clearCompanionProposalPreview() {
    companionPendingProposal = null;
    companionProposalFormError.textContent = "";
    companionProposalError.textContent = "";
    companionProposalPreview.hidden = true;
    companionProposalPreview.removeAttribute("data-status");
    companionProposalPreviewTitle.textContent = "";
    companionProposalSummary.textContent = "";
    companionProposalDetail.textContent = "";
    companionProposalConsequences.textContent = "";
    companionProposalStatus.textContent = "";
    companionProposalConfirm.disabled = true;
    companionProposalCancel.disabled = true;
  }

  function nextCompanionProposalId() {
    companionProposalSerial += 1;
    return `proposal-${Date.now().toString(36)}-${companionProposalSerial}`;
  }

  function renderCompanionProposalSection() {
    companionLedgerSummary.textContent = formatCompanionLedgerSummary(companionLedger);
    updateCompanionProposalFieldVisibility();
    const persona = getSelectedCompanion();
    if (companionPendingProposal && (!persona || companionPendingProposal.personaId !== persona.id)) {
      clearCompanionProposalPreview();
    }
    const preview = companionPendingProposal
      ? getCompanionProposalPreview(companionPendingProposal, { now: Date.now(), ledger: companionLedger })
      : null;
    if (!preview) {
      companionProposalPreview.hidden = true;
      return;
    }
    companionProposalPreview.hidden = false;
    companionProposalPreview.dataset.status = preview.status;
    companionProposalPreviewTitle.textContent = `${preview.title} · ${preview.id}`;
    companionProposalSummary.textContent = preview.summary;
    companionProposalDetail.textContent = `${preview.personaName}: ${preview.detail}`;
    companionProposalConsequences.textContent = preview.consequences;
    companionProposalStatus.textContent = preview.statusLabel;
    companionProposalConfirm.textContent = preview.confirmLabel;
    companionProposalCancel.textContent = preview.cancelLabel;
    companionProposalConfirm.setAttribute("aria-label", `${preview.confirmLabel} proposal ${preview.id}`);
    companionProposalCancel.setAttribute("aria-label", `${preview.cancelLabel} proposal ${preview.id}`);
    companionProposalConfirm.disabled = companionBusy || !preview.canConfirm;
    companionProposalCancel.disabled = companionBusy || !preview.canCancel;
  }

  function previewCompanionProposalFromForm() {
    const persona = getSelectedCompanion();
    if (!persona || companionBusy) return;
    companionProposalError.textContent = "";
    companionProposalFormError.textContent = "";
    const request = readCompanionProposalRequest();
    const requestErrors = validateCompanionProposalRequest(request);
    if (requestErrors.length) {
      companionProposalFormError.textContent = requestErrors[0];
      setCompanionStatus(`Proposal request invalid: ${requestErrors[0]}`, "error");
      announceCompanion(`Proposal request invalid. ${requestErrors[0]}`);
      return;
    }
    try {
      const proposal = createCompanionProposalForPersona(persona, request, {
        now: Date.now(),
        proposalId: nextCompanionProposalId()
      });
      companionPendingProposal = proposal;
      const preview = getCompanionProposalPreview(proposal, { now: Date.now(), ledger: companionLedger });
      renderCompanionProposalSection();
      setCompanionStatus("Proposal preview ready. Nothing has been applied yet.", "muted");
      announceCompanion(`Proposal preview: ${preview.summary} ${preview.statusLabel}.`);
      if (preview.canConfirm) companionProposalConfirm.focus();
      else companionProposalCancel.focus();
    } catch (error) {
      companionPendingProposal = null;
      renderCompanionProposalSection();
      companionProposalFormError.textContent = error.message;
      setCompanionStatus(`Proposal not created: ${error.message}`, "error");
      announceCompanion(`Proposal not created. ${error.message}`);
    }
  }

  function appendCompanionProposalAudit(persona, auditText) {
    if (!persona || !auditText) return true;
    companionStore = appendPersonaMemory(companionStore, persona.id, { role: "note", text: auditText });
    return saveCompanionStore();
  }

  function confirmCompanionProposalFromPreview() {
    const persona = getSelectedCompanion();
    const proposal = companionPendingProposal;
    if (!persona || !proposal || companionBusy) return;
    if (proposal.personaId !== persona.id) {
      clearCompanionProposalPreview();
      renderCompanionPanel();
      return;
    }
    const result = confirmCompanionProposal(proposal, companionLedger, {
      now: Date.now(),
      confirmation: { confirmed: true, proposalId: proposal.id, kind: proposal.kind },
      validator: validateCompanionProposalAgainstLedger
    });
    companionPendingProposal = result.proposal;
    companionProposalError.textContent = result.ok ? "" : result.error || "Proposal was not applied.";
    let ledgerSaved = true;
    if (result.ok) {
      companionLedger = result.ledger;
      ledgerSaved = saveCompanionLedger();
    }
    const memorySaved = appendCompanionProposalAudit(persona, result.auditText);
    if (result.ok) {
      setCompanionStatus(
        ledgerSaved && memorySaved
          ? "Proposal confirmed and applied to the local practice ledger."
          : "Proposal confirmed in this tab only; local storage could not save everything.",
        ledgerSaved && memorySaved ? "ok" : "error"
      );
      announceCompanion("Proposal confirmed and audit note added to memory.");
    } else {
      setCompanionStatus(`Proposal not applied: ${result.error || "validation failed"}`, "error");
      announceCompanion(`Proposal not applied. ${result.error || "validation failed"}`);
    }
    renderCompanionPanel();
    if (result.ok || result.code === "expired" || companionPendingProposal?.status !== "pending") {
      companionProposalCreate.focus();
    } else {
      companionProposalConfirm.focus();
    }
  }

  function cancelCompanionProposalFromPreview() {
    const persona = getSelectedCompanion();
    const proposal = companionPendingProposal;
    if (!persona || !proposal || companionBusy) return;
    const result = cancelCompanionProposal(proposal, { now: Date.now() });
    companionPendingProposal = result.proposal;
    companionProposalError.textContent = result.ok ? "" : result.error || "Proposal could not be cancelled.";
    const memorySaved = appendCompanionProposalAudit(persona, result.auditText);
    if (result.ok) {
      setCompanionStatus(
        memorySaved
          ? "Proposal cancelled. No ledger changes were applied."
          : "Proposal cancelled in this tab only; local storage could not save the audit note.",
        memorySaved ? "muted" : "error"
      );
      announceCompanion("Proposal cancelled. No ledger changes were applied.");
    } else {
      setCompanionStatus(`Proposal could not be cancelled: ${result.error}`, "error");
      announceCompanion(`Proposal not cancelled. ${result.error}`);
    }
    renderCompanionPanel();
    companionProposalCreate.focus();
  }

  function updateCompanionControls() {
    const persona = getSelectedCompanion();
    const disabled = !persona || companionBusy;
    const memoryCount = persona ? getPersonaMemory(companionStore, persona.id).length : 0;
    companionInput.disabled = disabled;
    companionSend.disabled = disabled;
    companionMemoryExport.disabled = disabled || memoryCount === 0;
    companionMemoryImport.disabled = disabled;
    companionMemoryReset.disabled = disabled || memoryCount === 0;
    companionImportConfirm.disabled = companionBusy;
    companionShowEarlier.disabled = companionBusy;
    companionProposalCreate.disabled = disabled;
    const proposalPreview = companionPendingProposal
      ? getCompanionProposalPreview(companionPendingProposal, { now: Date.now(), ledger: companionLedger })
      : null;
    companionProposalConfirm.disabled = companionBusy || !proposalPreview?.canConfirm;
    companionProposalCancel.disabled = companionBusy || !proposalPreview?.canCancel;
    for (const button of companionMemoryList.querySelectorAll("[data-memory-action]")) {
      if (button.dataset.memoryAction === "cancel-edit" || button.dataset.memoryAction === "cancel-delete") continue;
      button.disabled = companionBusy;
    }
    const editInput = companionMemoryList.querySelector(".companion-memory-edit input");
    if (editInput) editInput.disabled = companionBusy;
  }

  function renderCompanionRoster() {
    companionRoster.replaceChildren();
    if (!companionCatalog) return;
    for (const [index, persona] of companionCatalog.personas.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "companion-persona";
      button.dataset.personaId = persona.id;
      const selected = persona.id === companionStore.selectedPersonaId;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
      button.tabIndex = selected || (!companionStore.selectedPersonaId && index === 0) ? 0 : -1;
      const name = document.createElement("strong");
      name.textContent = persona.name;
      const title = document.createElement("span");
      title.textContent = persona.title;
      button.append(name, title);
      companionRoster.append(button);
    }
  }

  function renderCompanionSuggestions(persona) {
    companionSuggestions.replaceChildren();
    if (!persona) return;
    companionSuggestionList.forEach((suggestion, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "companion-suggestion";
      button.dataset.suggestionIndex = String(index);
      button.textContent = suggestion;
      button.disabled = companionBusy;
      companionSuggestions.append(button);
    });
  }

  function scheduleCompanionCaptionReveal(reveal, body) {
    if (reveal.timer) clearTimeout(reveal.timer);
    const tick = () => {
      reveal.timer = 0;
      if (companionCaptionReveal !== reveal) return;
      const state = getCompanionCaptionReveal(reveal.fullText, performance.now() - reveal.startedAt, reveal.speed);
      if (body.isConnected) {
        body.textContent = state.text;
        companionChat.scrollTop = companionChat.scrollHeight;
      }
      if (state.complete) {
        reveal.complete = true;
        return;
      }
      reveal.timer = setTimeout(tick, 30);
    };
    reveal.timer = setTimeout(tick, 30);
  }

  function startCompanionCaptionReveal(persona, entry) {
    cancelCompanionCaptionReveal();
    if (!persona || !entry || entry.role !== "companion" || typeof entry.text !== "string" || !entry.text) return null;
    if (companionAccessibility.reducedMotion) return null;
    const speed = companionAccessibility.captionSpeed;
    if (speed === "instant" || !COMPANION_CAPTION_SPEEDS.includes(speed)) return null;
    companionCaptionReveal = {
      personaId: persona.id,
      entryId: entry.id,
      fullText: entry.text,
      speed,
      startedAt: performance.now(),
      complete: false,
      timer: 0
    };
    return companionCaptionReveal;
  }

  function renderCompanionChat(persona, entries, scrollMode = "bottom") {
    companionChat.replaceChildren();
    companionTranscriptCount.textContent = "";
    if (!persona) {
      companionTranscriptBar.hidden = true;
      const empty = document.createElement("p");
      empty.className = "companion-empty";
      empty.textContent = "Select a companion above to start a conversation. Exchanges are kept per companion on this device.";
      companionChat.append(empty);
      return;
    }
    if (!entries.length) {
      companionTranscriptBar.hidden = true;
      const empty = document.createElement("p");
      empty.className = "companion-empty";
      empty.textContent = `No saved messages with ${persona.name} yet. Say hello or pick a suggestion below.`;
      companionChat.append(empty);
      return;
    }
    const windowed = getCompanionTranscriptWindow(entries, {
      visibleCount: companionTranscriptVisibleCount,
      pageSize: DEFAULT_TRANSCRIPT_PAGE_SIZE
    });
    companionShowEarlier.disabled = companionBusy;
    if (windowed.hasEarlier) {
      companionTranscriptBar.hidden = false;
      companionShowEarlier.textContent = `Show earlier (${windowed.earlierCount})`;
      companionShowEarlier.setAttribute("aria-label", `Show ${windowed.earlierCount} earlier messages; ${windowed.hiddenCount} hidden`);
      companionTranscriptCount.textContent = `Showing ${windowed.visibleCount} of ${windowed.totalCount}`;
    } else {
      companionTranscriptBar.hidden = true;
      companionShowEarlier.textContent = "Show earlier";
      companionShowEarlier.removeAttribute("aria-label");
    }
    const activeReveal = companionCaptionReveal
      && companionCaptionReveal.personaId === persona.id
      && !companionCaptionReveal.complete
      ? companionCaptionReveal
      : null;
    let revealBody = null;
    for (const entry of windowed.entries) {
      const message = document.createElement("div");
      const isUser = entry.role === "user";
      message.className = `companion-message ${isUser ? "is-user" : "is-companion"}`;
      const meta = document.createElement("span");
      meta.className = "companion-message-meta";
      meta.textContent = isUser ? "You" : entry.role === "note" ? "Note" : persona.name;
      const body = document.createElement("span");
      const matchesReveal = activeReveal && entry.role === "companion" && entry.id === activeReveal.entryId;
      if (matchesReveal) {
        const state = getCompanionCaptionReveal(activeReveal.fullText, performance.now() - activeReveal.startedAt, activeReveal.speed);
        if (state.complete) {
          activeReveal.complete = true;
          body.textContent = entry.text;
          message.append(meta, body);
        } else {
          body.textContent = state.text;
          body.dataset.captionBody = "true";
          body.setAttribute("aria-hidden", "true");
          const srText = document.createElement("span");
          srText.className = "sr-only";
          srText.textContent = entry.text;
          message.append(meta, body, srText);
          revealBody = body;
        }
      } else {
        body.textContent = entry.text;
        message.append(meta, body);
      }
      companionChat.append(message);
    }
    if (activeReveal) {
      if (revealBody) scheduleCompanionCaptionReveal(activeReveal, revealBody);
      else if (!activeReveal.complete) activeReveal.complete = true;
    }
    companionChat.scrollTop = scrollMode === "top" ? 0 : companionChat.scrollHeight;
  }

  function showEarlierCompanionMessages() {
    if (companionBusy) return;
    const persona = getSelectedCompanion();
    if (!persona) return;
    const entries = getPersonaMemory(companionStore, persona.id);
    const windowed = getCompanionTranscriptWindow(entries, {
      visibleCount: companionTranscriptVisibleCount,
      pageSize: DEFAULT_TRANSCRIPT_PAGE_SIZE
    });
    if (!windowed.hasEarlier) return;
    companionTranscriptVisibleCount = windowed.visibleCount + windowed.pageSize;
    renderCompanionPanel({ chatScroll: "top" });
    if (companionTranscriptBar.hidden) companionInput.focus();
  }

  function memoryRoleLabel(entry, persona) {
    if (entry.role === "user") return "User";
    if (entry.role === "note") return "Note";
    return persona ? persona.name : "Companion";
  }

  function renderCompanionMemory(persona, entries) {
    companionMemoryList.replaceChildren();
    companionMemoryCount.textContent = String(entries.length);
    for (const entry of entries) {
      const item = document.createElement("li");
      item.className = "companion-memory-item";
      item.dataset.entryId = entry.id;
      const roleLabel = memoryRoleLabel(entry, persona);
      if (companionEditingEntryId === entry.id && persona) {
        item.classList.add("is-editing");
        const form = document.createElement("form");
        form.className = "companion-memory-edit";
        form.dataset.entryId = entry.id;
        const label = document.createElement("label");
        label.className = "sr-only";
        label.htmlFor = "companion-memory-edit-input";
        label.textContent = `Edit ${roleLabel} memory entry`;
        const input = document.createElement("input");
        input.id = "companion-memory-edit-input";
        input.type = "text";
        input.maxLength = 1000;
        input.autocomplete = "off";
        input.value = entry.text;
        const actions = document.createElement("div");
        actions.className = "companion-memory-edit-actions";
        const save = document.createElement("button");
        save.type = "submit";
        save.className = "companion-memory-entry-action is-save";
        save.textContent = "Save";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "companion-memory-entry-action";
        cancel.dataset.memoryAction = "cancel-edit";
        cancel.dataset.entryId = entry.id;
        cancel.textContent = "Cancel";
        actions.append(save, cancel);
        form.append(label, input, actions);
        item.append(form);
      } else {
        const content = document.createElement("div");
        content.className = "companion-memory-entry";
        const label = document.createElement("strong");
        label.textContent = roleLabel;
        const text = document.createElement("span");
        text.textContent = entry.text;
        content.append(label, text);
        if (companionDeletingEntryId === entry.id) {
          item.classList.add("is-deleting");
          const note = document.createElement("em");
          note.className = "companion-memory-confirm-note";
          note.textContent = "Delete this entry?";
          content.append(note);
        }
        const actions = document.createElement("div");
        actions.className = "companion-memory-entry-actions";
        const excerpt = entry.text.slice(0, 60);
        if (companionDeletingEntryId === entry.id) {
          const confirm = document.createElement("button");
          confirm.type = "button";
          confirm.className = "companion-memory-entry-action is-danger";
          confirm.dataset.memoryAction = "confirm-delete";
          confirm.dataset.entryId = entry.id;
          confirm.setAttribute("aria-label", `Confirm delete memory entry: ${excerpt}`);
          confirm.textContent = "Delete";
          const cancel = document.createElement("button");
          cancel.type = "button";
          cancel.className = "companion-memory-entry-action";
          cancel.dataset.memoryAction = "cancel-delete";
          cancel.dataset.entryId = entry.id;
          cancel.setAttribute("aria-label", `Cancel deleting memory entry: ${excerpt}`);
          cancel.textContent = "Cancel";
          actions.append(confirm, cancel);
        } else {
          const edit = document.createElement("button");
          edit.type = "button";
          edit.className = "companion-memory-entry-action";
          edit.dataset.memoryAction = "edit";
          edit.dataset.entryId = entry.id;
          edit.setAttribute("aria-label", `Edit memory entry: ${excerpt}`);
          edit.textContent = "Edit";
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "companion-memory-entry-action";
          remove.dataset.memoryAction = "delete";
          remove.dataset.entryId = entry.id;
          remove.setAttribute("aria-label", `Delete memory entry: ${excerpt}`);
          remove.textContent = "Delete";
          actions.append(edit, remove);
        }
        item.append(content, actions);
      }
      companionMemoryList.append(item);
    }
    companionMemoryList.scrollTop = companionMemoryList.scrollHeight;
  }

  function getCompanionImportMode() {
    const checked = companionImportPreview.querySelector('input[name="companion-import-mode"]:checked');
    return checked ? checked.value : "merge";
  }

  function clearCompanionImportPreview() {
    companionPendingImport = null;
    companionImportPreview.hidden = true;
    companionImportSummary.textContent = "";
    companionImportList.replaceChildren();
    companionImportError.textContent = "";
    const mergeRadio = companionImportPreview.querySelector('input[name="companion-import-mode"][value="merge"]');
    const replaceRadio = companionImportPreview.querySelector('input[name="companion-import-mode"][value="replace"]');
    if (mergeRadio) mergeRadio.checked = true;
    if (replaceRadio) replaceRadio.checked = false;
    companionMemoryFile.value = "";
    companionImportConfirm.textContent = "Apply import";
  }

  function renderCompanionImportPreview(preview) {
    const exported = formatCompanionExportTime(preview.exportedAt);
    if (preview.mode === "merge") {
      companionImportSummary.textContent = `Export from ${exported} · ${preview.importedCount} entries · ${preview.newCount} new, ${preview.duplicateCount} duplicate, ${preview.droppedCount} dropped · memory ${preview.currentCount} → ${preview.totalAfter}.`;
      companionImportConfirm.textContent = "Merge into memory";
    } else {
      companionImportSummary.textContent = `Export from ${exported} · ${preview.newCount} entries will replace ${preview.currentCount} local entries (${preview.droppedCount} dropped) · memory ${preview.currentCount} → ${preview.totalAfter}.`;
      companionImportConfirm.textContent = "Replace local memory";
    }
    companionImportList.replaceChildren();
    const persona = getSelectedCompanion();
    const shown = preview.entries.slice(0, 12);
    for (const entry of shown) {
      const item = document.createElement("li");
      const label = document.createElement("strong");
      label.textContent = memoryRoleLabel(entry, persona);
      const text = document.createElement("span");
      text.textContent = entry.text;
      item.append(label, text);
      companionImportList.append(item);
    }
    if (preview.entries.length > shown.length) {
      const more = document.createElement("li");
      more.className = "companion-import-more";
      more.textContent = `…and ${preview.entries.length - shown.length} more entries.`;
      companionImportList.append(more);
    }
    companionImportError.textContent = "";
    companionImportPreview.hidden = false;
  }

  function updateCompanionImportPreview() {
    const persona = getSelectedCompanion();
    if (!companionPendingImport || !persona || persona.id !== companionPendingImport.personaId) {
      clearCompanionImportPreview();
      return;
    }
    try {
      const preview = previewPersonaMemoryImport(companionStore, persona.id, companionPendingImport.exportData, {
        mode: getCompanionImportMode()
      });
      renderCompanionImportPreview(preview);
      updateCompanionControls();
    } catch (error) {
      companionImportPreview.hidden = false;
      companionImportSummary.textContent = "Import preview unavailable.";
      companionImportList.replaceChildren();
      companionImportError.textContent = error.message;
      companionImportConfirm.disabled = true;
      setCompanionStatus(`Import preview failed: ${error.message}`, "error");
    }
  }

  function startCompanionImportPreview(raw) {
    const persona = getSelectedCompanion();
    if (!persona) return;
    clearCompanionImportPreview();
    try {
      const exportData = parsePersonaMemoryExport(raw);
      if (exportData.personaId !== persona.id) {
        throw new Error(`This export belongs to ${exportData.personaId}. Select that companion before importing.`);
      }
      companionPendingImport = { personaId: persona.id, exportData };
      updateCompanionImportPreview();
      setCompanionStatus(`Import preview ready for ${persona.name}. Review and confirm to apply.`, "muted");
      if (!companionImportPreview.hidden && !companionImportConfirm.disabled) companionImportConfirm.focus();
    } catch (error) {
      setCompanionStatus(`Import rejected: ${error.message}`, "error");
    }
  }

  async function handleCompanionMemoryFile() {
    const file = companionMemoryFile.files && companionMemoryFile.files[0];
    if (!file) return;
    const personaId = companionStore.selectedPersonaId;
    if (!personaId) {
      clearCompanionImportPreview();
      return;
    }
    if (file.size > MAX_MEMORY_EXPORT_BYTES) {
      clearCompanionImportPreview();
      setCompanionStatus(`Import file is too large (maximum ${Math.round(MAX_MEMORY_EXPORT_BYTES / 1024)} KB).`, "error");
      return;
    }
    try {
      const raw = await file.text();
      if (companionStore.selectedPersonaId !== personaId) {
        setCompanionStatus("The selected companion changed while the file was loading. Try the import again.", "error");
        return;
      }
      startCompanionImportPreview(raw);
    } catch (error) {
      clearCompanionImportPreview();
      setCompanionStatus(`Could not read import file: ${error.message}`, "error");
    }
  }

  function confirmCompanionImport() {
    const pending = companionPendingImport;
    const persona = getSelectedCompanion();
    if (!pending || !persona || persona.id !== pending.personaId || companionBusy) return;
    const mode = getCompanionImportMode();
    try {
      const before = getPersonaMemory(companionStore, persona.id).length;
      const imported = importPersonaMemory(companionStore, persona.id, pending.exportData, { mode });
      const after = getPersonaMemory(imported, persona.id).length;
      companionStore = imported;
      const saved = saveCompanionStore();
      companionEditingEntryId = null;
      companionDeletingEntryId = null;
      clearCompanionImportPreview();
      cancelCompanionCaptionReveal();
      companionSuggestionList = [...DEFAULT_COMPANION_SUGGESTIONS];
      companionTranscriptVisibleCount = DEFAULT_TRANSCRIPT_WINDOW;
      setCompanionStatus(
        saved
          ? `Imported memory for ${persona.name}: ${before} → ${after} entries (${mode}).`
          : `Imported memory for ${persona.name} in this tab only (${before} → ${after}, ${mode}); local storage could not save it.`,
        saved ? "ok" : "error"
      );
      renderCompanionPanel();
      companionMemoryImport.focus();
    } catch (error) {
      companionImportError.textContent = error.message;
      setCompanionStatus(`Import failed: ${error.message}`, "error");
    }
  }

  function cancelCompanionImport() {
    if (!companionPendingImport) return;
    clearCompanionImportPreview();
    setCompanionStatus("Import cancelled. Local memory was not changed.", "muted");
    companionMemoryImport.focus();
  }

  function exportCompanionMemory() {
    const persona = getSelectedCompanion();
    if (!persona || companionBusy) return;
    const entries = getPersonaMemory(companionStore, persona.id);
    if (!entries.length) {
      setCompanionStatus("No memory entries to export.", "muted");
      return;
    }
    try {
      const exportData = exportPersonaMemory(companionStore, persona.id);
      const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `mulyon-${persona.id}-memory.json`;
      anchor.style.display = "none";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCompanionStatus(`Exported ${entries.length} memory entries for ${persona.name}.`, "ok");
    } catch (error) {
      setCompanionStatus(`Could not export memory: ${error.message}`, "error");
    }
  }

  function startEditingMemoryEntry(entryId) {
    const persona = getSelectedCompanion();
    if (!persona || companionBusy) return;
    if (!getPersonaMemory(companionStore, persona.id).some(entry => entry.id === entryId)) return;
    companionEditingEntryId = entryId;
    companionDeletingEntryId = null;
    clearCompanionImportPreview();
    renderCompanionPanel();
    const input = document.querySelector("#companion-memory-edit-input");
    if (input) {
      input.focus();
      input.select();
    }
  }

  function cancelEditingMemoryEntry(entryId) {
    companionEditingEntryId = null;
    renderCompanionPanel();
    const editButton = companionMemoryList.querySelector(`[data-memory-action="edit"][data-entry-id="${entryId}"]`);
    (editButton || companionInput).focus();
  }

  function companionMemoryEditFallback() {
    return getSelectedCompanion() ? companionInput : companionMemoryImport;
  }

  function saveMemoryEdit(entryId, text) {
    const persona = getSelectedCompanion();
    if (!persona || companionBusy) return;
    try {
      companionStore = editPersonaMemoryEntry(companionStore, persona.id, entryId, { text });
      const saved = saveCompanionStore();
      companionEditingEntryId = null;
      setCompanionStatus(
        saved ? "Memory entry updated." : "Memory entry updated in this tab only; local storage could not save it.",
        saved ? "ok" : "error"
      );
      renderCompanionPanel();
      const editButton = companionMemoryList.querySelector(`[data-memory-action="edit"][data-entry-id="${entryId}"]`);
      (editButton || companionMemoryEditFallback()).focus();
    } catch (error) {
      setCompanionStatus(`Could not save memory edit: ${error.message}`, "error");
      const input = document.querySelector("#companion-memory-edit-input");
      if (input) input.focus();
    }
  }

  function startDeletingMemoryEntry(entryId) {
    const persona = getSelectedCompanion();
    if (!persona || companionBusy) return;
    if (!getPersonaMemory(companionStore, persona.id).some(entry => entry.id === entryId)) return;
    companionDeletingEntryId = entryId;
    companionEditingEntryId = null;
    clearCompanionImportPreview();
    renderCompanionPanel();
    const confirmButton = companionMemoryList.querySelector(`[data-memory-action="confirm-delete"][data-entry-id="${entryId}"]`);
    if (confirmButton) confirmButton.focus();
  }

  function cancelDeletingMemoryEntry(entryId) {
    companionDeletingEntryId = null;
    renderCompanionPanel();
    const deleteButton = companionMemoryList.querySelector(`[data-memory-action="delete"][data-entry-id="${entryId}"]`);
    (deleteButton || companionInput).focus();
  }

  function confirmDeleteMemoryEntry(entryId) {
    const persona = getSelectedCompanion();
    if (!persona || companionBusy) return;
    try {
      const before = getPersonaMemory(companionStore, persona.id).length;
      companionStore = deletePersonaMemoryEntry(companionStore, persona.id, entryId);
      const saved = saveCompanionStore();
      companionDeletingEntryId = null;
      companionEditingEntryId = null;
      clearCompanionImportPreview();
      const after = getPersonaMemory(companionStore, persona.id).length;
      setCompanionStatus(
        saved
          ? `Deleted memory entry (${before} → ${after} kept).`
          : `Deleted memory entry in this tab only (${before} → ${after} kept); local storage could not save it.`,
        saved ? "ok" : "error"
      );
      renderCompanionPanel();
      companionInput.focus();
    } catch (error) {
      setCompanionStatus(`Could not delete memory entry: ${error.message}`, "error");
    }
  }

  function renderCompanionPanel({ chatScroll = "bottom" } = {}) {
    if (!companionCatalog) {
      updateCompanionControls();
      return;
    }
    renderCompanionRoster();
    const persona = getSelectedCompanion();
    if (!persona) {
      companionHeading.textContent = "Choose a companion";
      companionSubtitle.textContent = `${companionCatalog.personas.length} original personas ready offline. Select one to chat.`;
      companionSummary.textContent = "Pick a companion to preview their personality, roles, and greeting. Nothing leaves this device.";
      companionTraits.textContent = "";
      companionRoles.textContent = "";
      companionGreeting.textContent = "";
      companionInputLabel.textContent = "Message a companion";
      companionInput.placeholder = "Choose a companion first";
      companionMemoryCount.textContent = "0";
      renderCompanionSuggestions(null);
      renderCompanionChat(null, [], chatScroll);
      renderCompanionMemory(null, []);
    } else {
      const entries = getPersonaMemory(companionStore, persona.id);
      companionHeading.textContent = `Chat with ${persona.name}`;
      companionSubtitle.textContent = `${persona.title} · offline scripted · local-first`;
      companionSummary.textContent = persona.summary;
      companionTraits.textContent = persona.personality.traits.join(" · ");
      companionRoles.textContent = persona.roles.join(" · ");
      companionGreeting.textContent = persona.personality.greeting;
      companionInputLabel.textContent = `Message ${persona.name}`;
      companionInput.placeholder = `Ask ${persona.name}…`;
      renderCompanionSuggestions(persona);
      renderCompanionChat(persona, entries, chatScroll);
      renderCompanionMemory(persona, entries);
    }
    renderCompanionProposalSection();
    updateCompanionControls();
    companionInput.value = companionInput.value.slice(0, 500);
  }

  function selectCompanion(personaId) {
    if (!companionCatalog || !companionCatalog.personas.some(persona => persona.id === personaId)) return;
    if (companionStore.selectedPersonaId === personaId) {
      companionInput.focus();
      return;
    }
    resetCompanionTransientState();
    companionStore = setSelectedCompanion(companionStore, personaId);
    const saved = saveCompanionStore();
    const persona = getSelectedCompanion();
    setCompanionStatus(
      saved
        ? `Selected ${persona.name}. Say hello or pick a suggestion.`
        : `Selected ${persona.name} in this tab only; local storage could not save the selection.`,
      saved ? "ok" : "error"
    );
    renderCompanionPanel();
    const selectedButton = companionRoster.querySelector(".is-selected");
    if (selectedButton) selectedButton.focus();
    announceCompanion(`Selected ${persona.name}. ${persona.title}.`);
  }

  async function sendCompanionMessage(rawMessage) {
    const persona = getSelectedCompanion();
    const message = String(rawMessage ?? "").trim().slice(0, 500);
    if (!persona || !message || companionBusy) return;
    companionBusy = true;
    companionEditingEntryId = null;
    companionDeletingEntryId = null;
    clearCompanionImportPreview();
    cancelCompanionCaptionReveal();
    companionTranscriptVisibleCount = DEFAULT_TRANSCRIPT_WINDOW;
    companionInput.value = "";
    const userCreatedAt = Date.now();
    companionStore = appendPersonaMemory(companionStore, persona.id, { role: "user", text: message, createdAt: userCreatedAt });
    saveCompanionStore();
    renderCompanionPanel();
    setCompanionStatus(`${persona.name} is thinking…`, "muted");
    try {
      const context = getWorldContext();
      const result = await askCompanion(companionAdapter, {
        persona,
        message,
        context,
        memory: getPersonaMemory(companionStore, persona.id)
      });
      const adoptedExternal = adoptPendingExternalCompanionStore();
      if (adoptedExternal) {
        const entriesAfterSync = getPersonaMemory(companionStore, persona.id);
        if (!entriesAfterSync.some(entry => entry.role === "user" && entry.text === message && entry.createdAt === userCreatedAt)) {
          companionStore = appendPersonaMemory(companionStore, persona.id, { role: "user", text: message, createdAt: userCreatedAt });
        }
      }
      const priorEntryIds = new Set(getPersonaMemory(companionStore, persona.id).map(entry => entry.id));
      companionStore = appendPersonaMemory(companionStore, persona.id, { role: "companion", text: result.text });
      const saved = saveCompanionStore();
      companionBusy = false;
      const selectedAfterReply = companionStore.selectedPersonaId === persona.id;
      if (selectedAfterReply) {
        const replyEntry = getPersonaMemory(companionStore, persona.id)
          .find(entry => entry.role === "companion" && !priorEntryIds.has(entry.id)) || null;
        startCompanionCaptionReveal(persona, replyEntry);
        companionSuggestionList = result.suggestions.length ? result.suggestions : [...DEFAULT_COMPANION_SUGGESTIONS];
      } else {
        cancelCompanionCaptionReveal();
      }
      setCompanionStatus(
        saved
          ? `${persona.name} replied. Saved locally.`
          : `${persona.name} replied, but local storage could not save it. Kept in this tab only.`,
        saved ? "ok" : "error"
      );
      renderCompanionPanel();
      if (!companionPanel.hidden && selectedAfterReply) companionInput.focus();
    } catch (error) {
      console.error("Companion request failed.", error);
      adoptPendingExternalCompanionStore();
      companionBusy = false;
      setCompanionStatus(`Companion unavailable: ${error.message}`, "error");
      renderCompanionPanel();
      if (!companionPanel.hidden && companionStore.selectedPersonaId === persona.id) companionInput.focus();
    }
  }

  function resetCompanionMemory() {
    const persona = getSelectedCompanion();
    if (!persona || companionBusy) return;
    companionStore = clearPersonaMemory(companionStore, persona.id);
    const saved = saveCompanionStore();
    resetCompanionTransientState();
    setCompanionStatus(
      saved
        ? `Cleared saved memory for ${persona.name}.`
        : `Cleared memory for ${persona.name} in this tab only; local storage could not save the change.`,
      saved ? "ok" : "error"
    );
    renderCompanionPanel();
    companionInput.focus();
  }

  function open() {
    if (!companionPanel.hidden) return;
    companionReturnFocus = document.activeElement;
    if (onBeforeOpen) onBeforeOpen();
    companionPanel.hidden = false;
    companionButton.setAttribute("aria-expanded", "true");
    if (document.pointerLockElement === canvas) {
      lookHint.textContent = "drag to look around";
      document.exitPointerLock();
    }
    renderCompanionPanel();
    const target = companionRoster.querySelector(".is-selected") || companionRoster.querySelector("button") || companionClose;
    target.focus();
    const persona = getSelectedCompanion();
    announceCompanion(persona
      ? `Companion panel opened. Chat with ${persona.name}.`
      : "Companion panel opened. Choose a companion.");
  }

  function close(restoreFocus = true) {
    if (companionPanel.hidden) return;
    companionPanel.hidden = true;
    companionButton.setAttribute("aria-expanded", "false");
    if (restoreFocus) {
      let target = companionReturnFocus;
      if (!(target instanceof HTMLElement) || !target.isConnected || target === document.body) target = companionButton;
      if (target === canvas && !shell.classList.contains("is-playing")) target = companionButton;
      target.focus();
    }
    companionReturnFocus = null;
    announceCompanion("Companion panel closed.");
  }

  function toggle() {
    if (companionPanel.hidden) open();
    else close();
  }

  function focusRoster() {
    const target = companionRoster.querySelector(".is-selected") || companionRoster.querySelector("button") || companionClose;
    target.focus();
  }

  window.addEventListener("storage", handleCompanionStorageEvent);
  companionButton.addEventListener("click", toggle);
  companionClose.addEventListener("click", () => close());
  companionReducedMotion.addEventListener("change", () => {
    const saved = applyCompanionAccessibility(
      updateCompanionAccessibility(companionAccessibility, { reducedMotion: companionReducedMotion.checked }),
      { persist: true }
    );
    announceCompanion(`Reduced motion ${companionReducedMotion.checked ? "on" : "off"}.${saved ? "" : " Saved in this tab only."}`);
  });
  companionTextSize.addEventListener("change", () => {
    const next = updateCompanionAccessibility(companionAccessibility, { textSize: companionTextSize.value });
    const saved = applyCompanionAccessibility(next, { persist: true });
    announceCompanion(`Text size ${next.textSize}.${saved ? "" : " Saved in this tab only."}`);
  });
  companionCaptionSpeed.addEventListener("change", () => {
    const next = updateCompanionAccessibility(companionAccessibility, { captionSpeed: companionCaptionSpeed.value });
    const saved = applyCompanionAccessibility(next, { persist: true });
    announceCompanion(`Caption speed ${next.captionSpeed}.${saved ? "" : " Saved in this tab only."}`);
  });
  companionRoster.addEventListener("keydown", event => {
    const buttons = [...companionRoster.querySelectorAll("button[data-persona-id]")];
    if (!buttons.length) return;
    const currentIndex = buttons.indexOf(document.activeElement);
    if (currentIndex === -1) return;
    let nextIndex = currentIndex;
    if (event.code === "ArrowRight" || event.code === "ArrowDown") nextIndex = (currentIndex + 1) % buttons.length;
    else if (event.code === "ArrowLeft" || event.code === "ArrowUp") nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
    else if (event.code === "Home") nextIndex = 0;
    else if (event.code === "End") nextIndex = buttons.length - 1;
    else return;
    event.preventDefault();
    for (const [index, button] of buttons.entries()) button.tabIndex = index === nextIndex ? 0 : -1;
    buttons[nextIndex].focus();
  });
  companionRoster.addEventListener("click", event => {
    const button = event.target instanceof HTMLElement ? event.target.closest("button[data-persona-id]") : null;
    if (!button || !companionRoster.contains(button)) return;
    selectCompanion(button.dataset.personaId);
  });
  companionSuggestions.addEventListener("click", event => {
    const button = event.target instanceof HTMLElement ? event.target.closest("button[data-suggestion-index]") : null;
    if (!button || button.disabled) return;
    const suggestion = companionSuggestionList[Number(button.dataset.suggestionIndex)];
    if (suggestion) sendCompanionMessage(suggestion);
  });
  companionForm.addEventListener("submit", event => {
    event.preventDefault();
    sendCompanionMessage(companionInput.value);
  });
  companionMemoryReset.addEventListener("click", resetCompanionMemory);
  companionMemoryExport.addEventListener("click", exportCompanionMemory);
  companionMemoryImport.addEventListener("click", () => {
    if (companionMemoryImport.disabled) return;
    companionMemoryFile.click();
  });
  companionMemoryFile.addEventListener("change", handleCompanionMemoryFile);
  companionImportPreview.addEventListener("change", event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.name !== "companion-import-mode") return;
    if (companionPendingImport) updateCompanionImportPreview();
  });
  companionShowEarlier.addEventListener("click", showEarlierCompanionMessages);
  companionImportConfirm.addEventListener("click", confirmCompanionImport);
  companionImportCancel.addEventListener("click", cancelCompanionImport);
  companionProposalKind.addEventListener("change", () => {
    updateCompanionProposalFieldVisibility();
    companionProposalFormError.textContent = "";
  });
  companionProposalForm.addEventListener("input", () => {
    companionProposalFormError.textContent = "";
  });
  companionProposalForm.addEventListener("submit", event => {
    event.preventDefault();
    previewCompanionProposalFromForm();
  });
  companionProposalConfirm.addEventListener("click", confirmCompanionProposalFromPreview);
  companionProposalCancel.addEventListener("click", cancelCompanionProposalFromPreview);
  companionMemoryList.addEventListener("click", event => {
    const button = event.target instanceof HTMLElement ? event.target.closest("button[data-memory-action]") : null;
    if (!button || !companionMemoryList.contains(button) || button.disabled) return;
    const entryId = button.dataset.entryId;
    if (!entryId) return;
    switch (button.dataset.memoryAction) {
      case "edit":
        startEditingMemoryEntry(entryId);
        break;
      case "delete":
        startDeletingMemoryEntry(entryId);
        break;
      case "cancel-edit":
        cancelEditingMemoryEntry(entryId);
        break;
      case "cancel-delete":
        cancelDeletingMemoryEntry(entryId);
        break;
      case "confirm-delete":
        confirmDeleteMemoryEntry(entryId);
        break;
    }
  });
  companionMemoryList.addEventListener("submit", event => {
    const form = event.target instanceof HTMLFormElement ? event.target.closest(".companion-memory-edit") : null;
    if (!form || !companionMemoryList.contains(form)) return;
    event.preventDefault();
    const input = form.querySelector("input");
    if (input && form.dataset.entryId) saveMemoryEdit(form.dataset.entryId, input.value);
  });

  applyCompanionAccessibility(companionAccessibility);
  renderCompanionProposalSection();

  return {
    isOpen() {
      return !companionPanel.hidden;
    },
    open,
    close,
    toggle,
    focusRoster,
    async initialize() {
      try {
        const response = await fetch(new URL("../companions/personas.json", import.meta.url));
        if (!response.ok) throw new Error(`Could not load companion roster (${response.status}).`);
        const catalog = await response.json();
        const errors = validateCompanionCatalog(catalog);
        if (errors.length) throw new Error(errors[0]);
        companionCatalog = catalog;
        if (companionStore.selectedPersonaId && !catalog.personas.some(persona => persona.id === companionStore.selectedPersonaId)) {
          companionStore = setSelectedCompanion(companionStore, null);
          saveCompanionStore();
        }
        companionSuggestionList = [...DEFAULT_COMPANION_SUGGESTIONS];
        renderCompanionPanel();
        const persona = getSelectedCompanion();
        setCompanionStatus(
          persona ? `${persona.name} is ready. Exchanges are saved only in this browser.` : "Choose a companion to begin.",
          "muted"
        );
      } catch (error) {
        console.error("Unable to load companion roster.", error);
        companionHeading.textContent = "Companion unavailable";
        companionSubtitle.textContent = "The local roster could not be loaded. World exploration is unaffected.";
        companionRoster.replaceChildren();
        companionMemoryList.replaceChildren();
        setCompanionStatus(`Companion roster unavailable: ${error.message}`, "error");
        updateCompanionControls();
      }
    }
  };
}
