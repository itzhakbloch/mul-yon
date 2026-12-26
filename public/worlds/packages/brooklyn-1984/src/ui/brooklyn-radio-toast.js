// Compact warm-amber FM radio frequency toast (auto-fades after 2.5s).
// Zero innerHTML, zero external URLs, zero Hebrew, zero permanent HUD clutter.

import { getRadioDjBlurb } from "../data/brooklyn-flavor-copy.js";

export function createBrooklynRadioToast({ durationMs = 2500 } = {}) {
  let root = null;
  let freqEl = null;
  let nameEl = null;
  let blurbEl = null;
  let timerId = null;
  let seq = 0;

  function ensureMounted() {
    if (root || typeof document === "undefined") return;
    root = document.createElement("div");
    root.id = "brooklyn-radio-toast";
    root.className = "brooklyn-radio-toast";
    root.setAttribute("role", "status");
    root.setAttribute("aria-live", "polite");
    root.hidden = true;

    freqEl = document.createElement("strong");
    freqEl.className = "radio-toast-freq";
    nameEl = document.createElement("span");
    nameEl.className = "radio-toast-name";
    blurbEl = document.createElement("p");
    blurbEl.className = "radio-toast-blurb";
    root.appendChild(freqEl);
    root.appendChild(nameEl);
    root.appendChild(blurbEl);
    document.body.appendChild(root);
  }

  function hide() {
    if (timerId !== null && typeof clearTimeout === "function") {
      clearTimeout(timerId);
      timerId = null;
    }
    if (root) root.hidden = true;
  }

  function show(stationId, clockHour = 10) {
    ensureMounted();
    const info = getRadioDjBlurb(stationId, clockHour, seq);
    seq += 1;
    if (freqEl) freqEl.textContent = info.frequency;
    if (nameEl) nameEl.textContent = info.stationName;
    if (blurbEl) blurbEl.textContent = info.blurb;
    if (root) root.hidden = false;
    if (timerId !== null && typeof clearTimeout === "function") {
      clearTimeout(timerId);
    }
    if (typeof setTimeout === "function") {
      timerId = setTimeout(() => { hide(); }, durationMs);
    }
    return info;
  }

  function dispose() {
    hide();
    if (root?.parentNode) root.parentNode.removeChild(root);
    root = null;
  }

  return { show, hide, dispose };
}
