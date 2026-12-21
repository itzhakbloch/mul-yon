// Companion memory list rendering and inline edit/delete transactions.

import {
  deletePersonaMemoryEntry,
  editPersonaMemoryEntry,
  getPersonaMemory
} from "./companion.js";

export function memoryRoleLabel(entry, persona) {
  if (entry.role === "user") return "User";
  if (entry.role === "note") return "Note";
  return persona ? persona.name : "Companion";
}

export function attachCompanionMemory(ui) {
  const dom = ui.dom;
  const state = ui.state;
  const {
    companionMemoryList,
    companionMemoryCount,
    companionInput,
    companionMemoryImport
  } = dom;

  function renderCompanionMemory(persona, entries) {
    companionMemoryList.replaceChildren();
    companionMemoryCount.textContent = String(entries.length);
    for (const entry of entries) {
      const item = document.createElement("li");
      item.className = "companion-memory-item";
      item.dataset.entryId = entry.id;
      const roleLabel = memoryRoleLabel(entry, persona);
      if (state.companionEditingEntryId === entry.id && persona) {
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
        if (state.companionDeletingEntryId === entry.id) {
          item.classList.add("is-deleting");
          const note = document.createElement("em");
          note.className = "companion-memory-confirm-note";
          note.textContent = "Delete this entry?";
          content.append(note);
        }
        const actions = document.createElement("div");
        actions.className = "companion-memory-entry-actions";
        const excerpt = entry.text.slice(0, 60);
        if (state.companionDeletingEntryId === entry.id) {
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

  function startEditingMemoryEntry(entryId) {
    const persona = ui.getSelectedCompanion();
    if (!persona || state.companionBusy) return;
    if (!getPersonaMemory(state.companionStore, persona.id).some(entry => entry.id === entryId)) return;
    state.companionEditingEntryId = entryId;
    state.companionDeletingEntryId = null;
    ui.clearCompanionImportPreview();
    ui.renderCompanionPanel();
    const input = document.querySelector("#companion-memory-edit-input");
    if (input) {
      input.focus();
      input.select();
    }
  }

  function cancelEditingMemoryEntry(entryId) {
    state.companionEditingEntryId = null;
    ui.renderCompanionPanel();
    const editButton = companionMemoryList.querySelector(`[data-memory-action="edit"][data-entry-id="${entryId}"]`);
    (editButton || companionInput).focus();
  }

  function companionMemoryEditFallback() {
    return ui.getSelectedCompanion() ? companionInput : companionMemoryImport;
  }

  function saveMemoryEdit(entryId, text) {
    const persona = ui.getSelectedCompanion();
    if (!persona || state.companionBusy) return;
    try {
      state.companionStore = editPersonaMemoryEntry(state.companionStore, persona.id, entryId, { text });
      const saved = ui.saveCompanionStore();
      state.companionEditingEntryId = null;
      ui.setCompanionStatus(
        saved ? "Memory entry updated." : "Memory entry updated in this tab only; local storage could not save it.",
        saved ? "ok" : "error"
      );
      ui.renderCompanionPanel();
      const editButton = companionMemoryList.querySelector(`[data-memory-action="edit"][data-entry-id="${entryId}"]`);
      (editButton || companionMemoryEditFallback()).focus();
    } catch (error) {
      ui.setCompanionStatus(`Could not save memory edit: ${error.message}`, "error");
      const input = document.querySelector("#companion-memory-edit-input");
      if (input) input.focus();
    }
  }

  function startDeletingMemoryEntry(entryId) {
    const persona = ui.getSelectedCompanion();
    if (!persona || state.companionBusy) return;
    if (!getPersonaMemory(state.companionStore, persona.id).some(entry => entry.id === entryId)) return;
    state.companionDeletingEntryId = entryId;
    state.companionEditingEntryId = null;
    ui.clearCompanionImportPreview();
    ui.renderCompanionPanel();
    const confirmButton = companionMemoryList.querySelector(`[data-memory-action="confirm-delete"][data-entry-id="${entryId}"]`);
    if (confirmButton) confirmButton.focus();
  }

  function cancelDeletingMemoryEntry(entryId) {
    state.companionDeletingEntryId = null;
    ui.renderCompanionPanel();
    const deleteButton = companionMemoryList.querySelector(`[data-memory-action="delete"][data-entry-id="${entryId}"]`);
    (deleteButton || companionInput).focus();
  }

  function confirmDeleteMemoryEntry(entryId) {
    const persona = ui.getSelectedCompanion();
    if (!persona || state.companionBusy) return;
    try {
      const before = getPersonaMemory(state.companionStore, persona.id).length;
      state.companionStore = deletePersonaMemoryEntry(state.companionStore, persona.id, entryId);
      const saved = ui.saveCompanionStore();
      state.companionDeletingEntryId = null;
      state.companionEditingEntryId = null;
      ui.clearCompanionImportPreview();
      const after = getPersonaMemory(state.companionStore, persona.id).length;
      ui.setCompanionStatus(
        saved
          ? `Deleted memory entry (${before} → ${after} kept).`
          : `Deleted memory entry in this tab only (${before} → ${after} kept); local storage could not save it.`,
        saved ? "ok" : "error"
      );
      ui.renderCompanionPanel();
      companionInput.focus();
    } catch (error) {
      ui.setCompanionStatus(`Could not delete memory entry: ${error.message}`, "error");
    }
  }

  Object.assign(ui, {
    renderCompanionMemory,
    startEditingMemoryEntry,
    cancelEditingMemoryEntry,
    saveMemoryEdit,
    startDeletingMemoryEntry,
    cancelDeletingMemoryEntry,
    confirmDeleteMemoryEntry
  });
}
