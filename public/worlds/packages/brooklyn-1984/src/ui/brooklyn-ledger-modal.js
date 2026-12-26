// Readable aged-newsprint broadsheet modal: THE BROOKLYN LEDGER (Autumn 1984).
// 100% safe DOM createElement (zero innerHTML), zero external URLs, zero Hebrew.

import { BROOKLYN_LEDGER_EDITION } from "../data/brooklyn-flavor-copy.js";

export function createBrooklynLedgerModal({ onClose = null } = {}) {
  let root = null;
  let pageContainer = null;
  let pageLabel = null;
  let prevBtn = null;
  let nextBtn = null;
  let closeBtn = null;
  let currentPage = 1;
  let open = false;
  let lastFocus = null;

  function renderPage() {
    if (!pageContainer) return;
    while (pageContainer.firstChild) pageContainer.removeChild(pageContainer.firstChild);
    const articles = currentPage === 1 ? BROOKLYN_LEDGER_EDITION.page1 : BROOKLYN_LEDGER_EDITION.page2;
    for (const item of articles) {
      const card = document.createElement("article");
      card.className = "ledger-article";
      const h = document.createElement("h3");
      h.className = "ledger-headline";
      h.textContent = item.headline;
      const p = document.createElement("p");
      p.className = "ledger-subhead";
      p.textContent = item.subhead;
      card.appendChild(h);
      card.appendChild(p);
      pageContainer.appendChild(card);
    }
    if (pageLabel) pageLabel.textContent = `PAGE ${currentPage} OF 2`;
    if (prevBtn) prevBtn.disabled = currentPage === 1;
    if (nextBtn) nextBtn.disabled = currentPage === 2;
  }

  function ensureMounted() {
    if (root || typeof document === "undefined") return;
    root = document.createElement("div");
    root.id = "brooklyn-ledger-dialog";
    root.className = "brooklyn-ledger-backdrop";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", BROOKLYN_LEDGER_EDITION.masthead);
    root.hidden = true;

    const sheet = document.createElement("div");
    sheet.className = "brooklyn-ledger-sheet";

    const header = document.createElement("header");
    header.className = "ledger-header";
    const vol = document.createElement("p");
    vol.className = "ledger-volume";
    vol.textContent = BROOKLYN_LEDGER_EDITION.volumeLine;
    const title = document.createElement("h2");
    title.className = "ledger-masthead";
    title.textContent = BROOKLYN_LEDGER_EDITION.masthead;
    const dateLine = document.createElement("p");
    dateLine.className = "ledger-dateline";
    dateLine.textContent = BROOKLYN_LEDGER_EDITION.dateline;
    closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "ledger-close";
    closeBtn.setAttribute("aria-label", "Close The Brooklyn Ledger");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => close(true));
    header.appendChild(closeBtn);
    header.appendChild(vol);
    header.appendChild(title);
    header.appendChild(dateLine);

    const weather = document.createElement("aside");
    weather.className = "ledger-weather";
    const wTitle = document.createElement("strong");
    wTitle.textContent = BROOKLYN_LEDGER_EDITION.weatherBox.title;
    const wForecast = document.createElement("p");
    wForecast.textContent = BROOKLYN_LEDGER_EDITION.weatherBox.forecast;
    const wTides = document.createElement("p");
    wTides.className = "ledger-tides";
    wTides.textContent = BROOKLYN_LEDGER_EDITION.weatherBox.tides;
    weather.appendChild(wTitle);
    weather.appendChild(wForecast);
    weather.appendChild(wTides);

    pageContainer = document.createElement("div");
    pageContainer.className = "ledger-columns";

    const footer = document.createElement("footer");
    footer.className = "ledger-footer";
    prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "ledger-nav-btn";
    prevBtn.textContent = "← Page 1";
    prevBtn.addEventListener("click", () => { currentPage = 1; renderPage(); });
    pageLabel = document.createElement("span");
    pageLabel.className = "ledger-page-indicator";
    nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "ledger-nav-btn";
    nextBtn.textContent = "Page 2 →";
    nextBtn.addEventListener("click", () => { currentPage = 2; renderPage(); });
    footer.appendChild(prevBtn);
    footer.appendChild(pageLabel);
    footer.appendChild(nextBtn);

    sheet.appendChild(header);
    sheet.appendChild(weather);
    sheet.appendChild(pageContainer);
    sheet.appendChild(footer);
    root.appendChild(sheet);
    root.addEventListener("click", evt => {
      if (evt.target === root) close(true);
    });
    document.body.appendChild(root);
    renderPage();
  }

  function show(page = 1) {
    ensureMounted();
    currentPage = page === 2 ? 2 : 1;
    open = true;
    lastFocus = typeof document !== "undefined" ? document.activeElement : null;
    if (root) root.hidden = false;
    renderPage();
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
    if (code === "ArrowRight" || code === "KeyD") {
      currentPage = 2;
      renderPage();
      return true;
    }
    if (code === "ArrowLeft" || code === "KeyA") {
      currentPage = 1;
      renderPage();
      return true;
    }
    return false;
  }

  function dispose() {
    open = false;
    if (root?.parentNode) root.parentNode.removeChild(root);
    root = null;
    pageContainer = null;
  }

  return {
    isOpen: () => open,
    getPage: () => currentPage,
    show,
    close,
    handleKeyDown,
    dispose
  };
}
