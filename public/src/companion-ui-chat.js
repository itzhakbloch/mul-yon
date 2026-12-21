// Companion roster, suggestion chips, transcript windowing, and progressive
// caption reveal rendering. All DOM writes preserve the original IDs/copy.

import {
  COMPANION_CAPTION_SPEEDS,
  getCompanionCaptionReveal
} from "./companion-accessibility.js";
import {
  DEFAULT_TRANSCRIPT_PAGE_SIZE,
  getCompanionTranscriptWindow,
  getPersonaMemory
} from "./companion.js";

export function attachCompanionChat(ui) {
  const dom = ui.dom;
  const state = ui.state;

  function renderCompanionRoster() {
    dom.companionRoster.replaceChildren();
    if (!state.companionCatalog) return;
    for (const [index, persona] of state.companionCatalog.personas.entries()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "companion-persona";
      button.dataset.personaId = persona.id;
      const selected = persona.id === state.companionStore.selectedPersonaId;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
      button.tabIndex = selected || (!state.companionStore.selectedPersonaId && index === 0) ? 0 : -1;
      const name = document.createElement("strong");
      name.textContent = persona.name;
      const title = document.createElement("span");
      title.textContent = persona.title;
      button.append(name, title);
      dom.companionRoster.append(button);
    }
  }

  function renderCompanionSuggestions(persona) {
    dom.companionSuggestions.replaceChildren();
    if (!persona) return;
    state.companionSuggestionList.forEach((suggestion, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "companion-suggestion";
      button.dataset.suggestionIndex = String(index);
      button.textContent = suggestion;
      button.disabled = state.companionBusy;
      dom.companionSuggestions.append(button);
    });
  }

  function scheduleCompanionCaptionReveal(reveal, body) {
    if (reveal.timer) clearTimeout(reveal.timer);
    const tick = () => {
      reveal.timer = 0;
      if (state.companionCaptionReveal !== reveal) return;
      const frame = getCompanionCaptionReveal(reveal.fullText, performance.now() - reveal.startedAt, reveal.speed);
      if (body.isConnected) {
        body.textContent = frame.text;
        dom.companionChat.scrollTop = dom.companionChat.scrollHeight;
      }
      if (frame.complete) {
        reveal.complete = true;
        return;
      }
      reveal.timer = setTimeout(tick, 30);
    };
    reveal.timer = setTimeout(tick, 30);
  }

  function startCompanionCaptionReveal(persona, entry) {
    ui.cancelCompanionCaptionReveal();
    if (!persona || !entry || entry.role !== "companion" || typeof entry.text !== "string" || !entry.text) return null;
    if (state.companionAccessibility.reducedMotion) return null;
    const speed = state.companionAccessibility.captionSpeed;
    if (speed === "instant" || !COMPANION_CAPTION_SPEEDS.includes(speed)) return null;
    state.companionCaptionReveal = {
      personaId: persona.id,
      entryId: entry.id,
      fullText: entry.text,
      speed,
      startedAt: performance.now(),
      complete: false,
      timer: 0
    };
    return state.companionCaptionReveal;
  }

  function renderCompanionChat(persona, entries, scrollMode = "bottom") {
    dom.companionChat.replaceChildren();
    dom.companionTranscriptCount.textContent = "";
    if (!persona) {
      dom.companionTranscriptBar.hidden = true;
      const empty = document.createElement("p");
      empty.className = "companion-empty";
      empty.textContent = "Select a companion above to start a conversation. Exchanges are kept per companion on this device.";
      dom.companionChat.append(empty);
      return;
    }
    if (!entries.length) {
      dom.companionTranscriptBar.hidden = true;
      const empty = document.createElement("p");
      empty.className = "companion-empty";
      empty.textContent = `No saved messages with ${persona.name} yet. Say hello or pick a suggestion below.`;
      dom.companionChat.append(empty);
      return;
    }
    const windowed = getCompanionTranscriptWindow(entries, {
      visibleCount: state.companionTranscriptVisibleCount,
      pageSize: DEFAULT_TRANSCRIPT_PAGE_SIZE
    });
    dom.companionShowEarlier.disabled = state.companionBusy;
    if (windowed.hasEarlier) {
      dom.companionTranscriptBar.hidden = false;
      dom.companionShowEarlier.textContent = `Show earlier (${windowed.earlierCount})`;
      dom.companionShowEarlier.setAttribute("aria-label", `Show ${windowed.earlierCount} earlier messages; ${windowed.hiddenCount} hidden`);
      dom.companionTranscriptCount.textContent = `Showing ${windowed.visibleCount} of ${windowed.totalCount}`;
    } else {
      dom.companionTranscriptBar.hidden = true;
      dom.companionShowEarlier.textContent = "Show earlier";
      dom.companionShowEarlier.removeAttribute("aria-label");
    }
    const activeReveal = state.companionCaptionReveal
      && state.companionCaptionReveal.personaId === persona.id
      && !state.companionCaptionReveal.complete
      ? state.companionCaptionReveal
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
        const frame = getCompanionCaptionReveal(activeReveal.fullText, performance.now() - activeReveal.startedAt, activeReveal.speed);
        if (frame.complete) {
          activeReveal.complete = true;
          body.textContent = entry.text;
          message.append(meta, body);
        } else {
          body.textContent = frame.text;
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
      dom.companionChat.append(message);
    }
    if (activeReveal) {
      if (revealBody) scheduleCompanionCaptionReveal(activeReveal, revealBody);
      else if (!activeReveal.complete) activeReveal.complete = true;
    }
    dom.companionChat.scrollTop = scrollMode === "top" ? 0 : dom.companionChat.scrollHeight;
  }

  function showEarlierCompanionMessages() {
    if (state.companionBusy) return;
    const persona = ui.getSelectedCompanion();
    if (!persona) return;
    const entries = getPersonaMemory(state.companionStore, persona.id);
    const windowed = getCompanionTranscriptWindow(entries, {
      visibleCount: state.companionTranscriptVisibleCount,
      pageSize: DEFAULT_TRANSCRIPT_PAGE_SIZE
    });
    if (!windowed.hasEarlier) return;
    state.companionTranscriptVisibleCount = windowed.visibleCount + windowed.pageSize;
    ui.renderCompanionPanel({ chatScroll: "top" });
    if (dom.companionTranscriptBar.hidden) dom.companionInput.focus();
  }

  Object.assign(ui, {
    renderCompanionRoster,
    renderCompanionSuggestions,
    startCompanionCaptionReveal,
    renderCompanionChat,
    showEarlierCompanionMessages
  });
}
