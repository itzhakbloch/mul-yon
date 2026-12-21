// Companion proposal form/preview and explicit confirm/cancel flows. Every
// proposal confirms through companion-proposals validation and audits to memory.

import { appendPersonaMemory } from "./companion.js";
import {
  cancelCompanionProposal,
  confirmCompanionProposal,
  createCompanionProposalForPersona,
  formatCompanionLedgerSummary,
  getCompanionProposalPreview,
  validateCompanionProposalAgainstLedger,
  validateCompanionProposalRequest
} from "./companion-proposals.js";

export function attachCompanionProposals(ui) {
  const dom = ui.dom;
  const state = ui.state;
  const {
    companionLedgerSummary,
    companionProposalForm,
    companionProposalKind,
    companionProposalAction,
    companionProposalItemId,
    companionProposalItemName,
    companionProposalQuantity,
    companionProposalUnitPrice,
    companionProposalSlotId,
    companionProposalTitle,
    companionProposalHour,
    companionProposalDuration,
    companionProposalFormError,
    companionProposalPreview,
    companionProposalPreviewTitle,
    companionProposalSummary,
    companionProposalDetail,
    companionProposalConsequences,
    companionProposalStatus,
    companionProposalConfirm,
    companionProposalCancel,
    companionProposalCreate,
    companionProposalError
  } = dom;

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
    state.companionPendingProposal = null;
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
    state.companionProposalSerial += 1;
    return `proposal-${Date.now().toString(36)}-${state.companionProposalSerial}`;
  }

  function renderCompanionProposalSection() {
    companionLedgerSummary.textContent = formatCompanionLedgerSummary(state.companionLedger);
    updateCompanionProposalFieldVisibility();
    const persona = ui.getSelectedCompanion();
    if (state.companionPendingProposal && (!persona || state.companionPendingProposal.personaId !== persona.id)) {
      clearCompanionProposalPreview();
    }
    const preview = state.companionPendingProposal
      ? getCompanionProposalPreview(state.companionPendingProposal, { now: Date.now(), ledger: state.companionLedger })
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
    companionProposalConfirm.disabled = state.companionBusy || !preview.canConfirm;
    companionProposalCancel.disabled = state.companionBusy || !preview.canCancel;
  }

  function previewCompanionProposalFromForm() {
    const persona = ui.getSelectedCompanion();
    if (!persona || state.companionBusy) return;
    companionProposalError.textContent = "";
    companionProposalFormError.textContent = "";
    const request = readCompanionProposalRequest();
    const requestErrors = validateCompanionProposalRequest(request);
    if (requestErrors.length) {
      companionProposalFormError.textContent = requestErrors[0];
      ui.setCompanionStatus(`Proposal request invalid: ${requestErrors[0]}`, "error");
      ui.announceCompanion(`Proposal request invalid. ${requestErrors[0]}`);
      return;
    }
    try {
      const proposal = createCompanionProposalForPersona(persona, request, {
        now: Date.now(),
        proposalId: nextCompanionProposalId()
      });
      state.companionPendingProposal = proposal;
      const preview = getCompanionProposalPreview(proposal, { now: Date.now(), ledger: state.companionLedger });
      renderCompanionProposalSection();
      ui.setCompanionStatus("Proposal preview ready. Nothing has been applied yet.", "muted");
      ui.announceCompanion(`Proposal preview: ${preview.summary} ${preview.statusLabel}.`);
      if (preview.canConfirm) companionProposalConfirm.focus();
      else companionProposalCancel.focus();
    } catch (error) {
      state.companionPendingProposal = null;
      renderCompanionProposalSection();
      companionProposalFormError.textContent = error.message;
      ui.setCompanionStatus(`Proposal not created: ${error.message}`, "error");
      ui.announceCompanion(`Proposal not created. ${error.message}`);
    }
  }

  function appendCompanionProposalAudit(persona, auditText) {
    if (!persona || !auditText) return true;
    state.companionStore = appendPersonaMemory(state.companionStore, persona.id, { role: "note", text: auditText });
    return ui.saveCompanionStore();
  }

  function confirmCompanionProposalFromPreview() {
    const persona = ui.getSelectedCompanion();
    const proposal = state.companionPendingProposal;
    if (!persona || !proposal || state.companionBusy) return;
    if (proposal.personaId !== persona.id) {
      clearCompanionProposalPreview();
      ui.renderCompanionPanel();
      return;
    }
    const result = confirmCompanionProposal(proposal, state.companionLedger, {
      now: Date.now(),
      confirmation: { confirmed: true, proposalId: proposal.id, kind: proposal.kind },
      validator: validateCompanionProposalAgainstLedger
    });
    state.companionPendingProposal = result.proposal;
    companionProposalError.textContent = result.ok ? "" : result.error || "Proposal was not applied.";
    let ledgerSaved = true;
    if (result.ok) {
      state.companionLedger = result.ledger;
      ledgerSaved = ui.saveCompanionLedger();
    }
    const memorySaved = appendCompanionProposalAudit(persona, result.auditText);
    if (result.ok) {
      ui.setCompanionStatus(
        ledgerSaved && memorySaved
          ? "Proposal confirmed and applied to the local practice ledger."
          : "Proposal confirmed in this tab only; local storage could not save everything.",
        ledgerSaved && memorySaved ? "ok" : "error"
      );
      ui.announceCompanion("Proposal confirmed and audit note added to memory.");
    } else {
      ui.setCompanionStatus(`Proposal not applied: ${result.error || "validation failed"}`, "error");
      ui.announceCompanion(`Proposal not applied. ${result.error || "validation failed"}`);
    }
    ui.renderCompanionPanel();
    if (result.ok || result.code === "expired" || state.companionPendingProposal?.status !== "pending") {
      companionProposalCreate.focus();
    } else {
      companionProposalConfirm.focus();
    }
  }

  function cancelCompanionProposalFromPreview() {
    const persona = ui.getSelectedCompanion();
    const proposal = state.companionPendingProposal;
    if (!persona || !proposal || state.companionBusy) return;
    const result = cancelCompanionProposal(proposal, { now: Date.now() });
    state.companionPendingProposal = result.proposal;
    companionProposalError.textContent = result.ok ? "" : result.error || "Proposal could not be cancelled.";
    const memorySaved = appendCompanionProposalAudit(persona, result.auditText);
    if (result.ok) {
      ui.setCompanionStatus(
        memorySaved
          ? "Proposal cancelled. No ledger changes were applied."
          : "Proposal cancelled in this tab only; local storage could not save the audit note.",
        memorySaved ? "muted" : "error"
      );
      ui.announceCompanion("Proposal cancelled. No ledger changes were applied.");
    } else {
      ui.setCompanionStatus(`Proposal could not be cancelled: ${result.error}`, "error");
      ui.announceCompanion(`Proposal not cancelled. ${result.error}`);
    }
    ui.renderCompanionPanel();
    companionProposalCreate.focus();
  }

  Object.assign(ui, {
    clearCompanionProposalPreview,
    updateCompanionProposalFieldVisibility,
    renderCompanionProposalSection,
    previewCompanionProposalFromForm,
    confirmCompanionProposalFromPreview,
    cancelCompanionProposalFromPreview
  });
}
