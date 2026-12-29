// Companion panel orchestrator: shared state, chat send/reset flows, panel
// lifecycle, event wiring, and catalog initialization. Feature modules live in
// sibling companion-ui-*.js files with one-way imports.

import { updateCompanionAccessibility } from "./companion-accessibility.js";
import { fetchWithTimeout } from "./core/fetch-with-timeout.js";
import {
  DEFAULT_TRANSCRIPT_WINDOW,
  appendPersonaMemory,
  askCompanion,
  clearPersonaMemory,
  getPersonaMemory,
  setSelectedCompanion,
  validateCompanionCatalog
} from "./companion.js";
import { getCompanionProposalPreview } from "./companion-proposals.js";
import { queryCompanionElements } from "./companion-ui-dom.js";
import { DEFAULT_COMPANION_SUGGESTIONS, createCompanionUIState } from "./companion-ui-state.js";
import { attachCompanionPersistence } from "./companion-ui-persistence.js";
import { attachCompanionChat } from "./companion-ui-chat.js";
import { attachCompanionMemory } from "./companion-ui-memory.js";
import { attachCompanionMemoryTransfer } from "./companion-ui-memory-transfer.js";
import { attachCompanionProposals } from "./companion-ui-proposals.js";

export function createCompanionUI({
  shell,
  canvas,
  fallbackFocus,
  getWorldContext,
  onBeforeOpen
}) {
  const dom = queryCompanionElements();
  const state = createCompanionUIState();
  const ui = { dom, state };

  attachCompanionPersistence(ui, shell);
  state.companionStore = ui.loadCompanionStore();
  state.companionAccessibility = ui.loadCompanionAccessibility();
  state.companionLedger = ui.loadCompanionLedger();
  attachCompanionChat(ui);
  attachCompanionMemory(ui);
  attachCompanionMemoryTransfer(ui);
  attachCompanionProposals(ui);

  function getSelectedCompanion() {
    if (!state.companionCatalog || !state.companionStore.selectedPersonaId) return null;
    return state.companionCatalog.personas.find(persona => persona.id === state.companionStore.selectedPersonaId) || null;
  }

  function updateCompanionControls() {
    const persona = getSelectedCompanion();
    const disabled = !persona || state.companionBusy;
    const memoryCount = persona ? getPersonaMemory(state.companionStore, persona.id).length : 0;
    dom.companionInput.disabled = disabled;
    dom.companionSend.disabled = disabled;
    dom.companionMemoryExport.disabled = disabled || memoryCount === 0;
    dom.companionMemoryImport.disabled = disabled;
    dom.companionMemoryReset.disabled = disabled || memoryCount === 0;
    dom.companionImportConfirm.disabled = state.companionBusy;
    dom.companionShowEarlier.disabled = state.companionBusy;
    dom.companionProposalCreate.disabled = disabled;
    const proposalPreview = state.companionPendingProposal
      ? getCompanionProposalPreview(state.companionPendingProposal, { now: Date.now(), ledger: state.companionLedger })
      : null;
    dom.companionProposalConfirm.disabled = state.companionBusy || !proposalPreview?.canConfirm;
    dom.companionProposalCancel.disabled = state.companionBusy || !proposalPreview?.canCancel;
    for (const button of dom.companionMemoryList.querySelectorAll("[data-memory-action]")) {
      if (button.dataset.memoryAction === "cancel-edit" || button.dataset.memoryAction === "cancel-delete") continue;
      button.disabled = state.companionBusy;
    }
    const editInput = dom.companionMemoryList.querySelector(".companion-memory-edit input");
    if (editInput) editInput.disabled = state.companionBusy;
  }

  function renderCompanionPanel({ chatScroll = "bottom" } = {}) {
    if (!state.companionCatalog) {
      updateCompanionControls();
      return;
    }
    ui.renderCompanionRoster();
    const persona = getSelectedCompanion();
    if (!persona) {
      dom.companionHeading.textContent = "Choose a companion";
      dom.companionSubtitle.textContent = `${state.companionCatalog.personas.length} original personas ready offline. Select one to chat.`;
      dom.companionSummary.textContent = "Pick a companion to preview their personality, roles, and greeting. Nothing leaves this device.";
      dom.companionTraits.textContent = "";
      dom.companionRoles.textContent = "";
      dom.companionGreeting.textContent = "";
      dom.companionInputLabel.textContent = "Message a companion";
      dom.companionInput.placeholder = "Choose a companion first";
      dom.companionMemoryCount.textContent = "0";
      ui.renderCompanionSuggestions(null);
      ui.renderCompanionChat(null, [], chatScroll);
      ui.renderCompanionMemory(null, []);
    } else {
      const entries = getPersonaMemory(state.companionStore, persona.id);
      dom.companionHeading.textContent = `Chat with ${persona.name}`;
      dom.companionSubtitle.textContent = `${persona.title} · offline scripted · local-first`;
      dom.companionSummary.textContent = persona.summary;
      dom.companionTraits.textContent = persona.personality.traits.join(" · ");
      dom.companionRoles.textContent = persona.roles.join(" · ");
      dom.companionGreeting.textContent = persona.personality.greeting;
      dom.companionInputLabel.textContent = `Message ${persona.name}`;
      dom.companionInput.placeholder = `Ask ${persona.name}…`;
      ui.renderCompanionSuggestions(persona);
      ui.renderCompanionChat(persona, entries, chatScroll);
      ui.renderCompanionMemory(persona, entries);
    }
    ui.renderCompanionProposalSection();
    updateCompanionControls();
    dom.companionInput.value = dom.companionInput.value.slice(0, 500);
  }

  function selectCompanion(personaId) {
    if (!state.companionCatalog || !state.companionCatalog.personas.some(persona => persona.id === personaId)) return;
    if (state.companionStore.selectedPersonaId === personaId) {
      dom.companionInput.focus();
      return;
    }
    ui.resetCompanionTransientState();
    state.companionStore = setSelectedCompanion(state.companionStore, personaId);
    const saved = ui.saveCompanionStore();
    const persona = getSelectedCompanion();
    ui.setCompanionStatus(
      saved
        ? `Selected ${persona.name}. Say hello or pick a suggestion.`
        : `Selected ${persona.name} in this tab only; local storage could not save the selection.`,
      saved ? "ok" : "error"
    );
    renderCompanionPanel();
    const selectedButton = dom.companionRoster.querySelector(".is-selected");
    if (selectedButton) selectedButton.focus();
    ui.announceCompanion(`Selected ${persona.name}. ${persona.title}.`);
  }

  async function sendCompanionMessage(rawMessage) {
    const persona = getSelectedCompanion();
    const message = String(rawMessage ?? "").trim().slice(0, 500);
    if (!persona || !message || state.companionBusy) return;
    state.companionBusy = true;
    state.companionEditingEntryId = null;
    state.companionDeletingEntryId = null;
    ui.clearCompanionImportPreview();
    ui.cancelCompanionCaptionReveal();
    state.companionTranscriptVisibleCount = DEFAULT_TRANSCRIPT_WINDOW;
    dom.companionInput.value = "";
    const userCreatedAt = Date.now();
    state.companionStore = appendPersonaMemory(state.companionStore, persona.id, { role: "user", text: message, createdAt: userCreatedAt });
    ui.saveCompanionStore();
    renderCompanionPanel();
    ui.setCompanionStatus(`${persona.name} is thinking…`, "muted");
    try {
      const context = getWorldContext();
      const result = await askCompanion(state.companionAdapter, {
        persona,
        message,
        context,
        memory: getPersonaMemory(state.companionStore, persona.id)
      });
      const adoptedExternal = ui.adoptPendingExternalCompanionStore();
      if (adoptedExternal) {
        const entriesAfterSync = getPersonaMemory(state.companionStore, persona.id);
        if (!entriesAfterSync.some(entry => entry.role === "user" && entry.text === message && entry.createdAt === userCreatedAt)) {
          state.companionStore = appendPersonaMemory(state.companionStore, persona.id, { role: "user", text: message, createdAt: userCreatedAt });
        }
      }
      const priorEntryIds = new Set(getPersonaMemory(state.companionStore, persona.id).map(entry => entry.id));
      state.companionStore = appendPersonaMemory(state.companionStore, persona.id, { role: "companion", text: result.text });
      const saved = ui.saveCompanionStore();
      state.companionBusy = false;
      const selectedAfterReply = state.companionStore.selectedPersonaId === persona.id;
      if (selectedAfterReply) {
        const replyEntry = getPersonaMemory(state.companionStore, persona.id)
          .find(entry => entry.role === "companion" && !priorEntryIds.has(entry.id)) || null;
        ui.startCompanionCaptionReveal(persona, replyEntry);
        state.companionSuggestionList = result.suggestions.length ? result.suggestions : [...DEFAULT_COMPANION_SUGGESTIONS];
      } else {
        ui.cancelCompanionCaptionReveal();
      }
      ui.setCompanionStatus(
        saved
          ? `${persona.name} replied. Saved locally.`
          : `${persona.name} replied, but local storage could not save it. Kept in this tab only.`,
        saved ? "ok" : "error"
      );
      renderCompanionPanel();
      if (!dom.companionPanel.hidden && selectedAfterReply) dom.companionInput.focus();
    } catch (error) {
      console.error("Companion request failed.", error);
      ui.adoptPendingExternalCompanionStore();
      state.companionBusy = false;
      ui.setCompanionStatus(`Companion unavailable: ${error.message}`, "error");
      renderCompanionPanel();
      if (!dom.companionPanel.hidden && state.companionStore.selectedPersonaId === persona.id) dom.companionInput.focus();
    }
  }

  function resetCompanionMemory() {
    const persona = getSelectedCompanion();
    if (!persona || state.companionBusy) return;
    state.companionStore = clearPersonaMemory(state.companionStore, persona.id);
    const saved = ui.saveCompanionStore();
    ui.resetCompanionTransientState();
    ui.setCompanionStatus(
      saved
        ? `Cleared saved memory for ${persona.name}.`
        : `Cleared memory for ${persona.name} in this tab only; local storage could not save the change.`,
      saved ? "ok" : "error"
    );
    renderCompanionPanel();
    dom.companionInput.focus();
  }

  function open() {
    if (!dom.companionPanel.hidden) return;
    state.companionReturnFocus = document.activeElement;
    if (onBeforeOpen) onBeforeOpen();
    dom.companionPanel.hidden = false;
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock();
    }
    renderCompanionPanel();
    const target = dom.companionRoster.querySelector(".is-selected") || dom.companionRoster.querySelector("button") || dom.companionClose;
    target.focus();
    const persona = getSelectedCompanion();
    ui.announceCompanion(persona
      ? `Companion panel opened. Chat with ${persona.name}.`
      : "Companion panel opened. Choose a companion.");
  }

  function close(restoreFocus = true) {
    if (dom.companionPanel.hidden) return;
    dom.companionPanel.hidden = true;
    if (restoreFocus) {
      const fallback = fallbackFocus || canvas;
      let target = state.companionReturnFocus;
      if (!(target instanceof HTMLElement) || !target.isConnected || target === document.body || target.offsetParent === null) {
        target = fallback;
      }
      if (target === canvas && !shell.classList.contains("is-playing")) target = fallback;
      target.focus();
    }
    state.companionReturnFocus = null;
    ui.announceCompanion("Companion panel closed.");
  }

  function toggle() {
    if (dom.companionPanel.hidden) open();
    else close();
  }

  function focusRoster() {
    const target = dom.companionRoster.querySelector(".is-selected") || dom.companionRoster.querySelector("button") || dom.companionClose;
    target.focus();
  }

  Object.assign(ui, {
    getSelectedCompanion,
    updateCompanionControls,
    renderCompanionPanel,
    selectCompanion,
    sendCompanionMessage,
    resetCompanionMemory,
    open,
    close,
    toggle,
    focusRoster
  });

  window.addEventListener("storage", ui.handleCompanionStorageEvent);
  dom.companionClose.addEventListener("click", () => close());
  dom.companionReducedMotion.addEventListener("change", () => {
    const saved = ui.applyCompanionAccessibility(
      updateCompanionAccessibility(state.companionAccessibility, { reducedMotion: dom.companionReducedMotion.checked }),
      { persist: true }
    );
    ui.announceCompanion(`Reduced motion ${dom.companionReducedMotion.checked ? "on" : "off"}.${saved ? "" : " Saved in this tab only."}`);
  });
  dom.companionTextSize.addEventListener("change", () => {
    const next = updateCompanionAccessibility(state.companionAccessibility, { textSize: dom.companionTextSize.value });
    const saved = ui.applyCompanionAccessibility(next, { persist: true });
    ui.announceCompanion(`Text size ${next.textSize}.${saved ? "" : " Saved in this tab only."}`);
  });
  dom.companionCaptionSpeed.addEventListener("change", () => {
    const next = updateCompanionAccessibility(state.companionAccessibility, { captionSpeed: dom.companionCaptionSpeed.value });
    const saved = ui.applyCompanionAccessibility(next, { persist: true });
    ui.announceCompanion(`Caption speed ${next.captionSpeed}.${saved ? "" : " Saved in this tab only."}`);
  });
  dom.companionRoster.addEventListener("keydown", event => {
    const buttons = [...dom.companionRoster.querySelectorAll("button[data-persona-id]")];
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
  dom.companionRoster.addEventListener("click", event => {
    const button = event.target instanceof HTMLElement ? event.target.closest("button[data-persona-id]") : null;
    if (!button || !dom.companionRoster.contains(button)) return;
    selectCompanion(button.dataset.personaId);
  });
  dom.companionSuggestions.addEventListener("click", event => {
    const button = event.target instanceof HTMLElement ? event.target.closest("button[data-suggestion-index]") : null;
    if (!button || button.disabled) return;
    const suggestion = state.companionSuggestionList[Number(button.dataset.suggestionIndex)];
    if (suggestion) sendCompanionMessage(suggestion);
  });
  dom.companionForm.addEventListener("submit", event => {
    event.preventDefault();
    sendCompanionMessage(dom.companionInput.value);
  });
  dom.companionMemoryReset.addEventListener("click", resetCompanionMemory);
  dom.companionMemoryExport.addEventListener("click", ui.exportCompanionMemory);
  dom.companionMemoryImport.addEventListener("click", () => {
    if (dom.companionMemoryImport.disabled) return;
    dom.companionMemoryFile.click();
  });
  dom.companionMemoryFile.addEventListener("change", ui.handleCompanionMemoryFile);
  dom.companionImportPreview.addEventListener("change", event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.name !== "companion-import-mode") return;
    if (state.companionPendingImport) ui.updateCompanionImportPreview();
  });
  dom.companionShowEarlier.addEventListener("click", () => ui.showEarlierCompanionMessages());
  dom.companionImportConfirm.addEventListener("click", ui.confirmCompanionImport);
  dom.companionImportCancel.addEventListener("click", ui.cancelCompanionImport);
  dom.companionProposalKind.addEventListener("change", () => {
    ui.updateCompanionProposalFieldVisibility();
    dom.companionProposalFormError.textContent = "";
  });
  dom.companionProposalForm.addEventListener("input", () => {
    dom.companionProposalFormError.textContent = "";
  });
  dom.companionProposalForm.addEventListener("submit", event => {
    event.preventDefault();
    ui.previewCompanionProposalFromForm();
  });
  dom.companionProposalConfirm.addEventListener("click", ui.confirmCompanionProposalFromPreview);
  dom.companionProposalCancel.addEventListener("click", ui.cancelCompanionProposalFromPreview);
  dom.companionMemoryList.addEventListener("click", event => {
    const button = event.target instanceof HTMLElement ? event.target.closest("button[data-memory-action]") : null;
    if (!button || !dom.companionMemoryList.contains(button) || button.disabled) return;
    const entryId = button.dataset.entryId;
    if (!entryId) return;
    switch (button.dataset.memoryAction) {
      case "edit":
        ui.startEditingMemoryEntry(entryId);
        break;
      case "delete":
        ui.startDeletingMemoryEntry(entryId);
        break;
      case "cancel-edit":
        ui.cancelEditingMemoryEntry(entryId);
        break;
      case "cancel-delete":
        ui.cancelDeletingMemoryEntry(entryId);
        break;
      case "confirm-delete":
        ui.confirmDeleteMemoryEntry(entryId);
        break;
    }
  });
  dom.companionMemoryList.addEventListener("submit", event => {
    const form = event.target instanceof HTMLFormElement ? event.target.closest(".companion-memory-edit") : null;
    if (!form || !dom.companionMemoryList.contains(form)) return;
    event.preventDefault();
    const input = form.querySelector("input");
    if (input && form.dataset.entryId) ui.saveMemoryEdit(form.dataset.entryId, input.value);
  });

  ui.applyCompanionAccessibility(state.companionAccessibility);
  ui.renderCompanionProposalSection();

  return {
    isOpen() {
      return !dom.companionPanel.hidden;
    },
    open,
    close,
    toggle,
    focusRoster,
    async initialize() {
      try {
        const response = await fetchWithTimeout(new URL("../companions/personas.json", import.meta.url));
        if (!response.ok) throw new Error(`Could not load companion roster (${response.status}).`);
        const catalog = await response.json();
        const errors = validateCompanionCatalog(catalog);
        if (errors.length) throw new Error(errors[0]);
        state.companionCatalog = catalog;
        if (state.companionStore.selectedPersonaId && !catalog.personas.some(persona => persona.id === state.companionStore.selectedPersonaId)) {
          state.companionStore = setSelectedCompanion(state.companionStore, null);
          ui.saveCompanionStore();
        }
        state.companionSuggestionList = [...DEFAULT_COMPANION_SUGGESTIONS];
        renderCompanionPanel();
        const persona = getSelectedCompanion();
        ui.setCompanionStatus(
          persona ? `${persona.name} is ready. Exchanges are saved only in this browser.` : "Choose a companion to begin.",
          "muted"
        );
      } catch (error) {
        console.error("Unable to load companion roster.", error);
        dom.companionHeading.textContent = "Companion unavailable";
        dom.companionSubtitle.textContent = "The local roster could not be loaded. World exploration is unaffected.";
        dom.companionRoster.replaceChildren();
        dom.companionMemoryList.replaceChildren();
        ui.setCompanionStatus(`Companion roster unavailable: ${error.message}`, "error");
        updateCompanionControls();
      }
    }
  };
}
