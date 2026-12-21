// Companion memory import preview/confirm/cancel and JSON export.

import {
  DEFAULT_TRANSCRIPT_WINDOW,
  MAX_MEMORY_EXPORT_BYTES,
  exportPersonaMemory,
  getPersonaMemory,
  importPersonaMemory,
  parsePersonaMemoryExport,
  previewPersonaMemoryImport
} from "./companion.js";
import { DEFAULT_COMPANION_SUGGESTIONS } from "./companion-ui-state.js";
import { memoryRoleLabel } from "./companion-ui-memory.js";

function formatCompanionExportTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function attachCompanionMemoryTransfer(ui) {
  const dom = ui.dom;
  const state = ui.state;
  const {
    companionImportPreview,
    companionImportSummary,
    companionImportList,
    companionImportConfirm,
    companionImportError,
    companionMemoryFile,
    companionMemoryImport
  } = dom;

  function getCompanionImportMode() {
    const checked = companionImportPreview.querySelector('input[name="companion-import-mode"]:checked');
    return checked ? checked.value : "merge";
  }

  function clearCompanionImportPreview() {
    state.companionPendingImport = null;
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
    const persona = ui.getSelectedCompanion();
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
    const persona = ui.getSelectedCompanion();
    if (!state.companionPendingImport || !persona || persona.id !== state.companionPendingImport.personaId) {
      clearCompanionImportPreview();
      return;
    }
    try {
      const preview = previewPersonaMemoryImport(state.companionStore, persona.id, state.companionPendingImport.exportData, {
        mode: getCompanionImportMode()
      });
      renderCompanionImportPreview(preview);
      ui.updateCompanionControls();
    } catch (error) {
      companionImportPreview.hidden = false;
      companionImportSummary.textContent = "Import preview unavailable.";
      companionImportList.replaceChildren();
      companionImportError.textContent = error.message;
      companionImportConfirm.disabled = true;
      ui.setCompanionStatus(`Import preview failed: ${error.message}`, "error");
    }
  }

  function startCompanionImportPreview(raw) {
    const persona = ui.getSelectedCompanion();
    if (!persona) return;
    clearCompanionImportPreview();
    try {
      const exportData = parsePersonaMemoryExport(raw);
      if (exportData.personaId !== persona.id) {
        throw new Error(`This export belongs to ${exportData.personaId}. Select that companion before importing.`);
      }
      state.companionPendingImport = { personaId: persona.id, exportData };
      updateCompanionImportPreview();
      ui.setCompanionStatus(`Import preview ready for ${persona.name}. Review and confirm to apply.`, "muted");
      if (!companionImportPreview.hidden && !companionImportConfirm.disabled) companionImportConfirm.focus();
    } catch (error) {
      ui.setCompanionStatus(`Import rejected: ${error.message}`, "error");
    }
  }

  async function handleCompanionMemoryFile() {
    const file = companionMemoryFile.files && companionMemoryFile.files[0];
    if (!file) return;
    const personaId = state.companionStore.selectedPersonaId;
    if (!personaId) {
      clearCompanionImportPreview();
      return;
    }
    if (file.size > MAX_MEMORY_EXPORT_BYTES) {
      clearCompanionImportPreview();
      ui.setCompanionStatus(`Import file is too large (maximum ${Math.round(MAX_MEMORY_EXPORT_BYTES / 1024)} KB).`, "error");
      return;
    }
    try {
      const raw = await file.text();
      if (state.companionStore.selectedPersonaId !== personaId) {
        ui.setCompanionStatus("The selected companion changed while the file was loading. Try the import again.", "error");
        return;
      }
      startCompanionImportPreview(raw);
    } catch (error) {
      clearCompanionImportPreview();
      ui.setCompanionStatus(`Could not read import file: ${error.message}`, "error");
    }
  }

  function confirmCompanionImport() {
    const pending = state.companionPendingImport;
    const persona = ui.getSelectedCompanion();
    if (!pending || !persona || persona.id !== pending.personaId || state.companionBusy) return;
    const mode = getCompanionImportMode();
    try {
      const before = getPersonaMemory(state.companionStore, persona.id).length;
      const imported = importPersonaMemory(state.companionStore, persona.id, pending.exportData, { mode });
      const after = getPersonaMemory(imported, persona.id).length;
      state.companionStore = imported;
      const saved = ui.saveCompanionStore();
      state.companionEditingEntryId = null;
      state.companionDeletingEntryId = null;
      clearCompanionImportPreview();
      ui.cancelCompanionCaptionReveal();
      state.companionSuggestionList = [...DEFAULT_COMPANION_SUGGESTIONS];
      state.companionTranscriptVisibleCount = DEFAULT_TRANSCRIPT_WINDOW;
      ui.setCompanionStatus(
        saved
          ? `Imported memory for ${persona.name}: ${before} → ${after} entries (${mode}).`
          : `Imported memory for ${persona.name} in this tab only (${before} → ${after}, ${mode}); local storage could not save it.`,
        saved ? "ok" : "error"
      );
      ui.renderCompanionPanel();
      companionMemoryImport.focus();
    } catch (error) {
      companionImportError.textContent = error.message;
      ui.setCompanionStatus(`Import failed: ${error.message}`, "error");
    }
  }

  function cancelCompanionImport() {
    if (!state.companionPendingImport) return;
    clearCompanionImportPreview();
    ui.setCompanionStatus("Import cancelled. Local memory was not changed.", "muted");
    companionMemoryImport.focus();
  }

  function exportCompanionMemory() {
    const persona = ui.getSelectedCompanion();
    if (!persona || state.companionBusy) return;
    const entries = getPersonaMemory(state.companionStore, persona.id);
    if (!entries.length) {
      ui.setCompanionStatus("No memory entries to export.", "muted");
      return;
    }
    try {
      const exportData = exportPersonaMemory(state.companionStore, persona.id);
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
      ui.setCompanionStatus(`Exported ${entries.length} memory entries for ${persona.name}.`, "ok");
    } catch (error) {
      ui.setCompanionStatus(`Could not export memory: ${error.message}`, "error");
    }
  }

  Object.assign(ui, {
    clearCompanionImportPreview,
    updateCompanionImportPreview,
    handleCompanionMemoryFile,
    confirmCompanionImport,
    cancelCompanionImport,
    exportCompanionMemory
  });
}
