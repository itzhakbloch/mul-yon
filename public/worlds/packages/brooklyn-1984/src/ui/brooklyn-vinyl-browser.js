// Needle & Groove Records — 8-sleeve fictional 1984 vinyl browser modal.
// Procedural Canvas 2D album cover art, zero innerHTML, zero external URLs, zero Hebrew.

import { BROOKLYN_VINYL_SLEEVES } from "../data/brooklyn-flavor-copy.js";

function drawSleeveCover(canvas, sleeve, seedIdx = 0) {
  if (!canvas || typeof canvas.getContext !== "function") return;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof ctx.fillRect !== "function") return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = sleeve.palette.bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle 1984 geometric print motif unique per sleeve.
    ctx.fillStyle = sleeve.palette.accent;
    if (seedIdx % 4 === 0) {
      ctx.beginPath?.();
      ctx.arc?.(w * 0.5, h * 0.44, w * 0.28, 0, Math.PI * 2);
      ctx.fill?.();
      ctx.fillStyle = sleeve.palette.bg;
      ctx.beginPath?.();
      ctx.arc?.(w * 0.5, h * 0.44, w * 0.08, 0, Math.PI * 2);
      ctx.fill?.();
    } else if (seedIdx % 4 === 1) {
      for (let i = 0; i < 6; i += 1) {
        ctx.fillRect(24, 34 + i * 18, w - 48, 8);
      }
    } else if (seedIdx % 4 === 2) {
      ctx.fillRect(22, 22, w * 0.44, h * 0.44);
      ctx.fillStyle = sleeve.palette.ink;
      ctx.fillRect(w * 0.42, h * 0.34, w * 0.42, 16);
    } else {
      ctx.fillRect(0, h * 0.54, w, h * 0.46);
      ctx.fillStyle = sleeve.palette.bg;
      ctx.fillRect(26, 26, w - 52, h * 0.36);
    }

    // Worn top vinyl ring crease
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(0, 0, w, 4);
    ctx.fillStyle = sleeve.palette.ink;
    ctx.font = "bold 13px Georgia, serif";
    ctx.fillText(sleeve.year, 16, h - 18);
  } catch {}
}

export function createBrooklynVinylBrowser({ onSpinTrack = null, onClose = null } = {}) {
  let root = null;
  let coverCanvas = null;
  let titleEl = null;
  let artistEl = null;
  let genreEl = null;
  let noteEl = null;
  let counterEl = null;
  let spinBtn = null;
  let closeBtn = null;
  let index = 0;
  let open = false;
  let lastFocus = null;

  function renderSleeve() {
    const sleeve = BROOKLYN_VINYL_SLEEVES[index % BROOKLYN_VINYL_SLEEVES.length];
    if (coverCanvas) drawSleeveCover(coverCanvas, sleeve, index);
    if (titleEl) titleEl.textContent = sleeve.title;
    if (artistEl) artistEl.textContent = sleeve.artist;
    if (genreEl) genreEl.textContent = `${sleeve.genre} · ${sleeve.year}`;
    if (noteEl) noteEl.textContent = `"${sleeve.stickerNote}"`;
    if (counterEl) counterEl.textContent = `${index + 1} / ${BROOKLYN_VINYL_SLEEVES.length}`;
  }

  function ensureMounted() {
    if (root || typeof document === "undefined") return;
    root = document.createElement("div");
    root.id = "brooklyn-vinyl-dialog";
    root.className = "brooklyn-vinyl-backdrop";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Needle & Groove Vinyl Bin");
    root.hidden = true;

    const card = document.createElement("div");
    card.className = "brooklyn-vinyl-card";

    const header = document.createElement("header");
    header.className = "vinyl-header";
    const kicker = document.createElement("p");
    kicker.className = "vinyl-kicker";
    kicker.textContent = "NEEDLE & GROOVE RECORDS · CRATE BROWSER";
    closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "vinyl-close";
    closeBtn.setAttribute("aria-label", "Close vinyl browser");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => close(true));
    header.appendChild(kicker);
    header.appendChild(closeBtn);

    const body = document.createElement("div");
    body.className = "vinyl-body";

    coverCanvas = document.createElement("canvas");
    coverCanvas.width = 220;
    coverCanvas.height = 220;
    coverCanvas.className = "vinyl-cover";

    const info = document.createElement("div");
    info.className = "vinyl-info";
    titleEl = document.createElement("h2");
    titleEl.className = "vinyl-title";
    artistEl = document.createElement("p");
    artistEl.className = "vinyl-artist";
    genreEl = document.createElement("p");
    genreEl.className = "vinyl-genre";
    noteEl = document.createElement("p");
    noteEl.className = "vinyl-sticky-note";
    spinBtn = document.createElement("button");
    spinBtn.type = "button";
    spinBtn.className = "vinyl-spin-btn";
    spinBtn.textContent = "Spin on Turntable";
    spinBtn.addEventListener("click", () => {
      const sleeve = BROOKLYN_VINYL_SLEEVES[index % BROOKLYN_VINYL_SLEEVES.length];
      onSpinTrack?.(sleeve);
    });
    info.appendChild(titleEl);
    info.appendChild(artistEl);
    info.appendChild(genreEl);
    info.appendChild(noteEl);
    info.appendChild(spinBtn);

    body.appendChild(coverCanvas);
    body.appendChild(info);

    const footer = document.createElement("footer");
    footer.className = "vinyl-footer";
    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "vinyl-nav-btn";
    prevBtn.textContent = "← Prev Sleeve";
    prevBtn.addEventListener("click", () => { step(-1); });
    counterEl = document.createElement("span");
    counterEl.className = "vinyl-counter";
    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "vinyl-nav-btn";
    nextBtn.textContent = "Next Sleeve →";
    nextBtn.addEventListener("click", () => { step(1); });
    footer.appendChild(prevBtn);
    footer.appendChild(counterEl);
    footer.appendChild(nextBtn);

    card.appendChild(header);
    card.appendChild(body);
    card.appendChild(footer);
    root.appendChild(card);
    root.addEventListener("click", evt => {
      if (evt.target === root) close(true);
    });
    document.body.appendChild(root);
    renderSleeve();
  }

  function step(delta) {
    const n = BROOKLYN_VINYL_SLEEVES.length;
    index = ((index + delta) % n + n) % n;
    renderSleeve();
    return BROOKLYN_VINYL_SLEEVES[index];
  }

  function show(startIndex = null) {
    ensureMounted();
    if (Number.isInteger(startIndex) && startIndex >= 0) {
      index = startIndex % BROOKLYN_VINYL_SLEEVES.length;
    }
    open = true;
    lastFocus = typeof document !== "undefined" ? document.activeElement : null;
    if (root) root.hidden = false;
    renderSleeve();
    try { closeBtn?.focus?.(); } catch {}
    return true;
  }

  function close(restoreFocus = true) {
    if (!open) return false;
    open = false;
    if (root) root.hidden = true;
    if (restoreFocus) {
      try { lastFocus?.focus?.(); } catch {}
    }
    lastFocus = null;
    onClose?.();
    return true;
  }

  function handleKeyDown(evt) {
    if (!open) return false;
    const code = evt?.code || evt?.key;
    if (code === "Escape" || code === "KeyE" || code === "e" || code === "E") {
      evt?.preventDefault?.();
      return close(true);
    }
    if (code === "ArrowRight" || code === "KeyD") { step(1); return true; }
    if (code === "ArrowLeft" || code === "KeyA") { step(-1); return true; }
    if (code === "Enter" || code === "Space") {
      onSpinTrack?.(BROOKLYN_VINYL_SLEEVES[index]);
      return true;
    }
    return false;
  }

  function dispose() {
    open = false;
    if (root?.parentNode) root.parentNode.removeChild(root);
    root = null;
  }

  return {
    isOpen: () => open,
    getIndex: () => index,
    getCurrentSleeve: () => BROOKLYN_VINYL_SLEEVES[index],
    step,
    show,
    close,
    handleKeyDown,
    dispose
  };
}
