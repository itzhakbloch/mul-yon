import { listHubModules } from "../hub/hub-registry.js";
import {
  parseHubRoute,
  buildWorldLaunchHref,
  preserveRuntimeQueryParams,
  createHubHistoryState,
  navigateHubHistory,
  goBackHubHistory
} from "../hub/hub-router.js";
import {
  HUB_DEFAULT_LOCALE,
  t
} from "../hub/hub-i18n.js";
import { getHighScores, parseScoreBoard, createEmptyScoreBoard } from "../hub/games-index.js";
import { listShopProducts } from "../hub/shops-catalog.js";
import { listWorldAtlasEntries } from "../hub/maps-index.js";
import { listMediaItems } from "../hub/media-index.js";
import { getBrowserStorage } from "./storage-safe.js";
import { handleGameCardClick } from "./game-card-click.js";
import { mountDualStarfield } from "./starfield-3d.js";
import { mountCameraTilt } from "./tilt-3d.js";
import {
  listHubGameCards,
  filterGamesByChip,
  buildGameFilterChips,
  createGamePreview,
  attachGamePreviewHover
} from "./game-previews.js";

const STORAGE = getBrowserStorage("local");
const STORAGE_KEYS = Object.freeze({
  scores: "mulyon.hub.scores.v1"
});

const SUBVIEW_IDS = Object.freeze([
  "shops",
  "games",
  "maps",
  "learning-zone",
  "media"
]);

const state = {
  route: parseHubRoute(window.location.hash || "#hub"),
  history: createHubHistoryState(window.location.hash || "#hub"),
  scores: createEmptyScoreBoard(),
  gameFilter: "All"
};

function tr(key) {
  return t(HUB_DEFAULT_LOCALE, key);
}

function byId(id) {
  return document.getElementById(id);
}

function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "className") node.className = value;
    else if (key === "text") node.textContent = String(value);
    else if (key === "dataset") {
      for (const [dk, dv] of Object.entries(value)) node.dataset[dk] = String(dv);
    } else if (key === "attrs") {
      for (const [ak, av] of Object.entries(value)) node.setAttribute(ak, String(av));
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function makeIcon(name) {
  const ns = "http://www.w3.org/" + "2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.65");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = (d, attrs = {}) => {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", d);
    for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, String(v));
    return p;
  };
  const circle = (cx, cy, r) => {
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("cx", String(cx));
    c.setAttribute("cy", String(cy));
    c.setAttribute("r", String(r));
    return c;
  };
  const rect = (x, y, w, h, rx = 0) => {
    const r = document.createElementNS(ns, "rect");
    r.setAttribute("x", String(x));
    r.setAttribute("y", String(y));
    r.setAttribute("width", String(w));
    r.setAttribute("height", String(h));
    if (rx) r.setAttribute("rx", String(rx));
    return r;
  };
  const icons = {
    multiverse: () => [
      circle(12, 12, 8),
      path("M4 12h16"),
      path("M12 4c2.8 2.4 4.2 5.1 4.2 8S14.8 17.6 12 20c-2.8-2.4-4.2-5.1-4.2-8S9.2 6.4 12 4Z")
    ],
    shops: () => [
      path("M5 9l1.2-4h11.6L19 9"),
      path("M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"),
      path("M9 13a3 3 0 0 0 6 0")
    ],
    games: () => [
      rect(3, 7, 18, 10, 3),
      path("M7.5 12h3M9 10.5v3"),
      circle(15.5, 11.2, 0.7),
      circle(17.5, 12.8, 0.7)
    ],
    maps: () => [
      path("M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z"),
      path("M9 4v13.5M15 6.5V20")
    ],
    "learning-zone": () => [
      path("M3.5 7 12 3.5 20.5 7 12 10.5 3.5 7Z"),
      path("M7 8.8V14c0 1.8 2.2 3.2 5 3.2s5-1.4 5-3.2V8.8")
    ],
    media: () => [
      rect(3.5, 5.5, 17, 13, 2.5),
      path("M10 9.2 15.2 12 10 14.8V9.2Z")
    ]
  };
  (icons[name] || icons.multiverse)().forEach((n) => svg.appendChild(n));
  return svg;
}

function hydrateScores() {
  try {
    const raw = STORAGE ? STORAGE.getItem(STORAGE_KEYS.scores) : null;
    state.scores = parseScoreBoard(typeof raw === "string" ? raw : "");
  } catch {
    state.scores = createEmptyScoreBoard();
  }
}

function applyStaticI18n() {
  document.documentElement.lang = "en";
  document.documentElement.dir = "ltr";
  document.documentElement.setAttribute("translate", "no");
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    const key = node.getAttribute("data-i18n");
    if (key) node.textContent = tr(key);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
    const key = node.getAttribute("data-i18n-aria");
    if (key) node.setAttribute("aria-label", tr(key));
  });
}

function navigate(hash) {
  const parsed = parseHubRoute(typeof hash === "string" ? hash : "#hub");
  window.location.hash = parsed.ok ? parsed.hash : "#hub";
}

function showView(name) {
  const grid = byId("hub-grid");
  const navHome = byId("nav-home");
  if (grid) grid.classList.toggle("hidden", name !== "hub");
  if (navHome) navHome.classList.toggle("hidden", name === "hub");
  for (const id of SUBVIEW_IDS) {
    const node = byId(`subview-${id}`);
    if (node) node.classList.toggle("hidden", id !== name);
  }
}

function createExtrudedSides(prefix = "slab") {
  return [
    el("span", { className: `${prefix}-side-top`, attrs: { "aria-hidden": "true" } }),
    el("span", { className: `${prefix}-side-bottom`, attrs: { "aria-hidden": "true" } }),
    el("span", { className: `${prefix}-side-left`, attrs: { "aria-hidden": "true" } }),
    el("span", { className: `${prefix}-side-right`, attrs: { "aria-hidden": "true" } }),
    el("span", { className: `${prefix}-shadow`, attrs: { "aria-hidden": "true" } })
  ];
}

function renderHubGrid() {
  const grid = byId("hub-grid");
  if (!grid) return;
  clear(grid);

  const modules = listHubModules();
  const enabledModuleIds = new Set(["multiverse", "games"]);

  modules.forEach((mod, idx) => {
    const indexLabel = String(idx + 1).padStart(2, "0");
    const isEnabled = enabledModuleIds.has(mod.id);
    const isMultiverse = mod.id === "multiverse";
    const ctaLabel = isMultiverse ? tr("action.launch") : tr("action.open");

    const launchSearch = window.location?.search || "";
    const footerChildren = isMultiverse
      ? [
          el("a", {
            className: "slab-link slab-link-primary",
            href: preserveRuntimeQueryParams(mod.entryTarget, launchSearch),
            draggable: "false",
            dataset: { launch: "world" },
            text: tr("action.launch")
          })
        ]
      : [
          el("span", { text: ctaLabel }),
          el("span", { className: "slab-arrow", text: "↗", attrs: { "aria-hidden": "true" } })
        ];

    const faceChildren = [
      el("span", { className: "slab-top-row" }, [
        el("span", { className: "slab-icon" }, [makeIcon(mod.iconKey)]),
        el("span", { className: "slab-index", text: indexLabel })
      ]),
      el("span", { className: "slab-copy" }, [
        el("h2", { className: "slab-title", text: tr(mod.titleKey) }),
        el("p", { className: "slab-subtitle", text: tr(mod.subtitleKey) })
      ])
    ];

    if (!isEnabled) {
      faceChildren.push(el("span", { className: "slab-badge slab-badge-muted", text: tr("status.comingSoon") }));
    } else {
      faceChildren.push(el("span", { className: isMultiverse ? "slab-footer slab-footer-links" : "slab-footer" }, footerChildren));
    }

    const ariaLabel = isEnabled
      ? `${tr(mod.titleKey)} — ${tr(mod.subtitleKey)}`
      : `${tr(mod.titleKey)} — ${tr(mod.subtitleKey)} — ${tr("status.comingSoon")}`;

    let slab;
    if (isMultiverse) {
      const face = el("span", { className: "slab-face-front" }, faceChildren);
      slab = el("div", {
        className: "slab-3d slab-3d--actions",
        dataset: { moduleId: mod.id },
        attrs: { "role": "group", "aria-label": ariaLabel }
      }, [...createExtrudedSides("slab"), face]);
    } else if (isEnabled) {
      const face = el("a", {
        className: "slab-face-front slab-face-link",
        href: mod.route || "#games",
        draggable: "false",
        attrs: { "aria-label": ariaLabel }
      }, faceChildren);
      slab = el("div", {
        className: "slab-3d slab-3d--nav",
        dataset: { moduleId: mod.id }
      }, [...createExtrudedSides("slab"), face]);
    } else {
      const face = el("span", { className: "slab-face-front" }, faceChildren);
      slab = el("button", {
        className: "slab-3d is-disabled",
        type: "button",
        dataset: { moduleId: mod.id },
        attrs: { "aria-label": ariaLabel, "aria-disabled": "true", "disabled": "" }
      }, [...createExtrudedSides("slab"), face]);
    }

    grid.appendChild(slab);
  });
}

function renderShops() {
  const emptyMsg = byId("shops-empty-message");
  const products = listShopProducts();
  if (emptyMsg && products.length === 0) {
    emptyMsg.textContent = tr("shops.empty");
  }
}

function renderScores() {
  const node = byId("games-scores-list");
  if (!node) return;
  clear(node);
  const scores = getHighScores(state.scores, "grid-viper", 5);
  if (scores.length === 0) {
    node.appendChild(el("p", { className: "scores-empty", text: tr("games.noScores") }));
    return;
  }
  scores.forEach((entry, idx) => {
    node.appendChild(
      el("div", { className: "score-row" }, [
        el("span", { className: "score-rank", text: `#${idx + 1}` }),
        el("span", { text: entry.nickname }),
        el("strong", { text: String(entry.score) })
      ])
    );
  });
}

function renderGameFilterChips() {
  const chipsRow = byId("games-filter-chips");
  if (!chipsRow) return;
  clear(chipsRow);
  const cards = listHubGameCards();
  for (const chip of buildGameFilterChips(cards)) {
    const btn = el("button", {
      className: chip.id === state.gameFilter ? "game-chip is-active" : "game-chip",
      dataset: { filter: chip.id },
      text: chip.id,
      attrs: { "aria-pressed": chip.id === state.gameFilter ? "true" : "false" }
    });
    btn.addEventListener("click", () => {
      state.gameFilter = chip.id;
      renderGames();
    });
    chipsRow.appendChild(btn);
  }
}

function appendGameCard(parent, game) {
  const canvas = el("canvas", {
    className: "game-preview-canvas",
    attrs: { "aria-hidden": "true", "data-preview-game": game.id }
  });
  const face = el("div", { className: "game-card-face" }, [
    el("div", { className: "game-preview" }, [canvas]),
    el("div", { className: "game-card-info" }, [
      el("span", { className: "game-mode-tag", text: game.mode }),
      el("span", { className: "game-genre-pill", text: game.genreLabel }),
      el("h2", { text: game.title }),
      el("p", { text: game.hook })
    ]),
    el("a", {
      className: "slab-btn slab-btn-primary game-play-btn",
      href: game.href,
      draggable: "false",
      dataset: { gameLaunch: game.id },
      text: tr("games.play")
    })
  ]);
  const cardClass = "game-card" + (game.isHero ? " game-card--hero" : "");
  const card = el("article", {
    className: cardClass,
    draggable: "false",
    dataset: { gameId: game.id, href: game.href }
  }, [...createExtrudedSides("card"), face]);
  parent.appendChild(card);
  const preview = createGamePreview(canvas, game.id);
  if (preview) attachGamePreviewHover(card, preview);
  return card;
}

function renderGames() {
  hydrateScores();
  const grid = byId("games-grid");
  if (!grid) return;
  clear(grid);
  renderGameFilterChips();

  const allCards = listHubGameCards();
  const visibleCards = filterGamesByChip(allCards, state.gameFilter);
  if (visibleCards.length === 0) {
    grid.appendChild(el("p", { className: "empty-message", text: tr("games.empty") }));
  }
  for (const game of visibleCards) {
    if (game.kind === "2d") appendGameCard(grid, game);
  }

  // Additive: Classic 3D section (separate from existing 2D games list).
  const existingClassic = byId("games-classic-3d-section");
  if (existingClassic && existingClassic.parentNode) existingClassic.parentNode.removeChild(existingClassic);
  const classicGames = visibleCards.filter((g) => g.kind === "3d");
  if (classicGames.length > 0 && grid.parentNode) {
    const classicGrid = el("div", { className: "games-grid", id: "games-classic-3d-grid", attrs: { "aria-live": "polite" } });
    for (const game of classicGames) {
      appendGameCard(classicGrid, game);
    }
    const section = el("section", { className: "games-classic-3d-section", id: "games-classic-3d-section", attrs: { "aria-label": "Classic 3D games" } }, [
      el("h2", { className: "scores-title", text: "Classic 3D" }),
      classicGrid
    ]);
    grid.insertAdjacentElement("afterend", section);
    // The classic 3D section is a sibling of #games-grid, so the delegated
    // #games-grid handler never sees its card clicks. Bind the same handler
    // to the freshly created section (recreated on every renderGames call).
    section.addEventListener("click", onGameCardClick);
  }

  renderScores();
}

function renderMaps() {
  const emptyMsg = byId("maps-empty-message");
  const entries = listWorldAtlasEntries();
  if (emptyMsg && entries.length === 0) {
    emptyMsg.textContent = tr("maps.empty");
  }
}

function renderLearningZone() {
  const emptyMsg = byId("learning-empty-message");
  if (emptyMsg) emptyMsg.textContent = tr("learningZone.empty");
}

function renderMedia() {
  const emptyMsg = byId("media-empty-message");
  const items = listMediaItems();
  if (emptyMsg && items.length === 0) {
    emptyMsg.textContent = tr("media.empty");
  }
}

function render() {
  const route = parseHubRoute(window.location.hash || "#hub");
  state.route = route;
  const name = route.ok ? route.routeId : "hub";

  if (name === "launch-multiverse") {
    const launchSearch = window.location?.search || "";
    const world = route.params && route.params.world ? route.params.world : "atlantic-ave";
    const href = buildWorldLaunchHref(world, { search: launchSearch });
    window.location.href = href.ok ? href.href : preserveRuntimeQueryParams("./index.html", launchSearch);
    return;
  }

  if (name === "hub") {
    showView("hub");
    renderHubGrid();
  } else if (name === "shops") {
    showView("shops");
    renderShops();
  } else if (name === "games") {
    showView("games");
    renderGames();
  } else if (name === "maps") {
    showView("maps");
    renderMaps();
  } else if (name === "learning-zone") {
    showView("learning-zone");
    renderLearningZone();
  } else if (name === "media") {
    showView("media");
    renderMedia();
  } else {
    showView("hub");
    renderHubGrid();
  }

  document.body.dataset.view = name;
}

function onGameCardClick(event) {
  handleGameCardClick(event, (href) => {
    window.location.href = href;
  });
}

function wireEvents() {
  const brandHome = byId("brand-home");
  const navHome = byId("nav-home");
  if (brandHome) brandHome.setAttribute("draggable", "false");
  if (navHome) navHome.setAttribute("draggable", "false");
  brandHome?.addEventListener("click", () => navigate("#hub"));
  navHome?.addEventListener("click", () => navigate("#hub"));

  // One delegated handler for every module slab: a click anywhere inside a
  // slab (face, footer text) opens its route, while real links keep their own
  // navigation without double-firing.
  byId("hub-grid")?.addEventListener("click", (event) => {
    const target = event.target;
    if (!target || typeof target.closest !== "function") return;
    if (target.closest("a")) return;
    const slab = target.closest("[data-module-id]");
    if (!slab || slab.getAttribute("aria-disabled") === "true") return;
    const moduleId = slab.dataset.moduleId;
    const mod = listHubModules().find((entry) => entry.id === moduleId);
    if (mod && mod.route) navigate(mod.route);
  });

  // Matching delegated handler for game cards so clicking anywhere on a card
  // opens its game while the Play anchor keeps native navigation. The classic
  // 3D section is a sibling of #games-grid and binds the same handler in
  // renderGames() when it is created.
  byId("games-grid")?.addEventListener("click", onGameCardClick);

  byId("shops-open-first")?.addEventListener("click", () => {
    const panel = byId("shops-onboarding-panel");
    if (panel) panel.classList.toggle("hidden");
  });

  byId("shops-onboarding-close")?.addEventListener("click", () => {
    byId("shops-onboarding-panel")?.classList.add("hidden");
  });

  window.addEventListener("hashchange", () => {
    state.history = navigateHubHistory(state.history, window.location.hash || "#hub");
    byId("shops-onboarding-panel")?.classList.add("hidden");
    render();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const onboarding = byId("shops-onboarding-panel");
      if (onboarding && !onboarding.classList.contains("hidden")) {
        onboarding.classList.add("hidden");
        return;
      }
      const route = parseHubRoute(window.location.hash || "#hub");
      if (route.routeId !== "hub") {
        const back = goBackHubHistory(state.history);
        state.history = back;
        navigate(back.changed ? back.current : "#hub");
      }
    }
  });
}

function init() {
  hydrateScores();
  applyStaticI18n();
  wireEvents();
  render();

  const rigEl = byId("hub-rig");
  const farCanvas = byId("starfield-far");
  const midCanvas = byId("starfield-mid");

  const tilt = mountCameraTilt({ stageEl: rigEl });
  const stars = mountDualStarfield({
    farCanvas,
    midCanvas,
    getParallax: () => tilt.getOffset()
  });

  window.addEventListener("pagehide", () => {
    tilt.dispose();
    stars.dispose();
  });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
