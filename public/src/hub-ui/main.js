import { listHubModules } from "../hub/hub-registry.js";
import {
  parseHubRoute,
  buildWorldLaunchHref,
  createHubHistoryState,
  navigateHubHistory,
  goBackHubHistory,
  goForwardHubHistory
} from "../hub/hub-router.js";
import {
  HUB_DEFAULT_LOCALE,
  getHubLocaleDirection,
  normalizeHubLocale,
  t
} from "../hub/hub-i18n.js";
import {
  listDemoProducts,
  filterProducts,
  createEmptyCart,
  addToCart,
  removeFromCart,
  updateCartQuantity,
  getCartTotalMinor,
  getCartItemCount,
  parseCart,
  serializeCart
} from "../hub/shops-catalog.js";
import { createDemoCommerceAdapter } from "../hub/commerce-adapter.js";
import { listGames, getHighScores, parseScoreBoard, createEmptyScoreBoard } from "../hub/games-index.js";
import {
  listWorldAtlasEntries,
  filterWorldAtlas,
  buildAtlasLaunchHref,
  recordRecentWorld,
  toggleWorldBookmark,
  parseWorldLists,
  serializeWorldLists,
  createEmptyWorldLists
} from "../hub/maps-index.js";
import { getBrowserStorage, loadJson, saveJson } from "./storage-safe.js";

const STORAGE = getBrowserStorage("local");
const STORAGE_KEYS = {
  locale: "mulyon.hub.locale.v1",
  cart: "mulyon.hub.cart.v1",
  worldLists: "mulyon.hub.worlds.v1",
  scores: "mulyon.hub.scores.v1",
  rsvps: "mulyon.hub.rsvps.v1"
};

const state = {
  locale: normalizeHubLocale(loadJson(STORAGE, STORAGE_KEYS.locale, HUB_DEFAULT_LOCALE)),
  route: parseHubRoute(window.location.hash || "#hub"),
  history: createHubHistoryState(window.location.hash || "#hub"),
  cart: createEmptyCart(),
  worldLists: createEmptyWorldLists(),
  scores: createEmptyScoreBoard(),
  shopQuery: { text: "", category: "all" },
  mapQuery: { text: "", realm: "all" },
  eventFilter: "upcoming",
  events: [],
  tours: [],
  rsvps: {}
};

function hydrateState() {
  try {
    const raw = STORAGE ? STORAGE.getItem(STORAGE_KEYS.cart) : null;
    state.cart = parseCart(typeof raw === "string" ? raw : "");
  } catch { state.cart = createEmptyCart(); }
  try {
    const raw = STORAGE ? STORAGE.getItem(STORAGE_KEYS.worldLists) : null;
    state.worldLists = parseWorldLists(typeof raw === "string" ? raw : "");
  } catch { state.worldLists = createEmptyWorldLists(); }
  try {
    const raw = STORAGE ? STORAGE.getItem(STORAGE_KEYS.scores) : null;
    state.scores = parseScoreBoard(typeof raw === "string" ? raw : "");
  } catch { state.scores = createEmptyScoreBoard(); }
  try {
    const raw = loadJson(STORAGE, STORAGE_KEYS.rsvps, {});
    state.rsvps = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch { state.rsvps = {}; }
}

const commerce = createDemoCommerceAdapter({ nowMs: 1700000000000 });

function tr(key) { return t(state.locale, key); }
function byId(id) { return document.getElementById(id); }
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "className") node.className = value;
    else if (key === "text") node.textContent = String(value);
    else if (key === "dataset") { for (const [dk, dv] of Object.entries(value)) node.dataset[dk] = String(dv); }
    else if (key === "attrs") { for (const [ak, av] of Object.entries(value)) node.setAttribute(ak, String(av)); }
    else node.setAttribute(key, value === true ? "" : String(value));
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
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = (d, attrs = {}) => { const p = document.createElementNS(ns, "path"); p.setAttribute("d", d); for (const [k,v] of Object.entries(attrs)) p.setAttribute(k, String(v)); return p; };
  const circle = (cx,cy,r) => { const c = document.createElementNS(ns, "circle"); c.setAttribute("cx", String(cx)); c.setAttribute("cy", String(cy)); c.setAttribute("r", String(r)); return c; };
  const rect = (x,y,w,h,rx=0) => { const r = document.createElementNS(ns, "rect"); r.setAttribute("x", String(x)); r.setAttribute("y", String(y)); r.setAttribute("width", String(w)); r.setAttribute("height", String(h)); if (rx) r.setAttribute("rx", String(rx)); return r; };
  const icons = {
    multiverse: () => [circle(12,12,8), path("M3 12h18"), path("M12 4c3 2.5 4.5 5.2 4.5 8S15 17.5 12 20c-3-2.5-4.5-5.2-4.5-8S9 6.5 12 4Z")],
    shops: () => [path("M5 8l1-3h12l1 3"), path("M5 8v10a1 1 0 001 1h12a1 1 0 001-1V8"), path("M9 12a3 3 0 006 0")],
    games: () => [rect(4,7,16,10,3), path("M8 12h2m-1-1v2"), path("M15 11h.01M17 13h.01", { "stroke-width": "2" })],
    maps: () => [path("M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6Z"), path("M9 4v14M15 6v14")],
    education: () => [path("M4 6.5 12 3l8 3.5-8 3.5L4 6.5Z"), path("M7 8v4c0 1.7 2.2 3 5 3s5-1.3 5-3V8")],
    events: () => [rect(4,5,16,15,2), path("M8 3v4M16 3v4M4 9h16"), path("M10 14h4")]
  };
  (icons[name] || icons.multiverse)().forEach((n) => svg.appendChild(n));
  return svg;
}

function setLocale(locale) {
  state.locale = normalizeHubLocale(locale);
  saveJson(STORAGE, STORAGE_KEYS.locale, state.locale);
  document.documentElement.lang = state.locale;
  document.documentElement.dir = getHubLocaleDirection(state.locale);
  applyStaticI18n();
  render();
}

function applyStaticI18n() {
  document.querySelectorAll("[data-i18n]").forEach((node) => { const key = node.getAttribute("data-i18n"); if (key) node.textContent = tr(key); });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => { const key = node.getAttribute("data-i18n-placeholder"); if (key) node.setAttribute("placeholder", tr(key)); });
  document.querySelectorAll("[data-i18n-aria]").forEach((node) => { const key = node.getAttribute("data-i18n-aria"); if (key) node.setAttribute("aria-label", tr(key)); });
  const langBtn = byId("lang-toggle"); if (langBtn) langBtn.textContent = tr("nav.languageToggle");
}

function navigate(hash) {
  const parsed = parseHubRoute(typeof hash === "string" ? hash : "#hub");
  window.location.hash = parsed.ok ? parsed.hash : "#hub";
}

function currentModuleId() {
  const route = state.route;
  if (!route || !route.ok) return null;
  if (route.routeId === "launch-multiverse") return "multiverse";
  if (["shops","games","maps","education","events"].includes(route.routeId)) return route.routeId;
  return null;
}

function onModuleOpen(mod) {
  if (mod.id === "multiverse") {
    const world = state.route && state.route.params && state.route.params.world ? state.route.params.world : "atlantic-ave";
    const href = buildWorldLaunchHref(world);
    window.location.href = href.ok ? href.href : "./index.html?world=atlantic-ave";
    return;
  }
  navigate(mod.route);
}

function showSubview(name) {
  const ids = ["hub-hero","hub-grid","subview-shops","subview-games","subview-maps","subview-education","subview-events"];
  ids.forEach((id) => {
    const node = byId(id);
    if (!node) return;
    const show = (name === "hub" && (id === "hub-hero" || id === "hub-grid")) || id === `subview-${name}`;
    node.classList.toggle("hidden", !show);
  });
}

function formatMinorIls(minor) {
  const safe = Number.isInteger(minor) ? minor : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  return `${sign}₪${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

function renderHubGrid() {
  const grid = byId("hub-grid");
  clear(grid);
  for (const mod of listHubModules()) {
    const card = el("button", { className: "module-card", type: "button", dataset: { moduleId: mod.id }, attrs: { "aria-label": `${tr(mod.titleKey)}. ${tr(mod.subtitleKey)}` } });
    card.append(
      el("div", { className: "card-icon" }, [makeIcon(mod.iconKey)]),
      el("h2", { className: "card-title", text: tr(mod.titleKey) }),
      el("p", { className: "card-subtitle", text: tr(mod.subtitleKey) }),
      el("div", { className: "card-meta" }, [
        el("span", { className: `status-badge status-${mod.status}`, text: tr(`status.${mod.status}`) }),
        el("span", { className: "card-cta", text: mod.id === "multiverse" ? tr("action.launch") : tr("action.open") })
      ])
    );
    card.addEventListener("click", () => onModuleOpen(mod));
    card.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onModuleOpen(mod); } });
    grid.appendChild(card);
  }
}

function persistCart() { try { if (STORAGE) STORAGE.setItem(STORAGE_KEYS.cart, serializeCart(state.cart)); } catch {} }

function syncShopFilterChips() {
  document.querySelectorAll("[data-shop-filter]").forEach((btn) => btn.classList.toggle("active", btn.getAttribute("data-shop-filter") === state.shopQuery.category));
}

function renderShopsCart() {
  const list = byId("shops-cart-items");
  const totalNode = byId("shops-cart-total");
  const countNode = byId("shops-cart-count");
  clear(list);
  const items = Array.isArray(state.cart.items) ? state.cart.items : [];
  if (items.length === 0) {
    list.appendChild(el("div", { className: "empty-state", text: tr("shops.cartEmpty") }));
  } else {
    for (const item of items) {
      const product = listDemoProducts().find((p) => p.id === item.productId);
      const row = el("div", { className: "cart-item" });
      const left = el("div", {});
      left.append(el("div", { className: "cart-item-title", text: product ? (state.locale === "he" ? product.titleHe : product.titleEn) : item.productId }));
      left.append(el("div", { className: "cart-item-meta", text: `${formatMinorIls(product ? product.priceMinor : 0)} × ${item.quantity}` }));
      const actions = el("div", { className: "cart-item-actions" });
      const minus = el("button", { className: "qty-btn", type: "button", text: "−", attrs: { "aria-label": "Decrease quantity" } });
      minus.addEventListener("click", () => { state.cart = updateCartQuantity(state.cart, item.productId, item.quantity - 1).cart; persistCart(); renderShopsCart(); });
      const plus = el("button", { className: "qty-btn", type: "button", text: "+", attrs: { "aria-label": "Increase quantity" } });
      plus.addEventListener("click", () => { state.cart = addToCart(state.cart, item.productId, 1).cart; persistCart(); renderShopsCart(); });
      const remove = el("button", { className: "qty-btn", type: "button", text: "×", attrs: { "aria-label": tr("action.remove") } });
      remove.addEventListener("click", () => { state.cart = removeFromCart(state.cart, item.productId).cart; persistCart(); renderShopsCart(); });
      actions.append(minus, plus, remove);
      row.append(left, actions);
      list.appendChild(row);
    }
  }
  totalNode.textContent = formatMinorIls(getCartTotalMinor(state.cart));
  countNode.textContent = String(getCartItemCount(state.cart));
}

function renderShops() {
  const grid = byId("shops-grid");
  clear(grid);
  const products = filterProducts(listDemoProducts(), state.shopQuery);
  if (products.length === 0) {
    grid.appendChild(el("div", { className: "empty-state", text: tr("shops.empty") }));
  } else {
    for (const p of products) {
      const card = el("article", { className: "content-card" });
      const top = el("div", { className: "card-topline" }, [el("div", { className: "card-icon-sm" }, [makeIcon("shops")]), el("span", { className: "price-tag", text: formatMinorIls(p.priceMinor) })]);
      const title = el("h3", { text: state.locale === "he" ? p.titleHe : p.titleEn });
      const meta = el("p", { className: "meta-line", text: `${tr("shops.demoBadge")} · ${p.category}` });
      const actions = el("div", { className: "card-actions" });
      const add = el("button", { className: "primary-btn", type: "button", text: tr("action.addToCart") });
      add.addEventListener("click", () => { state.cart = addToCart(state.cart, p.id, 1).cart; persistCart(); renderShopsCart(); });
      actions.append(add);
      card.append(top, title, meta, actions);
      grid.appendChild(card);
    }
  }
  renderShopsCart();
  syncShopFilterChips();
}

function renderScores() {
  const node = byId("games-scores-list");
  clear(node);
  const scores = getHighScores(state.scores, "grid-viper", 5);
  if (scores.length === 0) { node.appendChild(el("div", { className: "empty-state", text: tr("games.noScores") })); return; }
  scores.forEach((s, idx) => {
    const row = el("div", { className: "score-row" });
    row.append(el("span", { className: "score-rank", text: `#${idx + 1}` }), el("span", { text: `${s.nickname} — ${s.score}` }));
    node.appendChild(row);
  });
}

function renderGames() {
  const grid = byId("games-grid");
  clear(grid);
  for (const game of listGames()) {
    const card = el("article", { className: "content-card" });
    card.append(
      el("div", { className: "card-topline" }, [el("div", { className: "card-icon-sm" }, [makeIcon("games")]), el("span", { className: `status-badge status-${game.status}`, text: tr(`status.${game.status}`) })]),
      el("h3", { text: state.locale === "he" ? game.titleHe : game.titleEn }),
      el("p", { text: state.locale === "he" ? game.descriptionHe : game.descriptionEn }),
      el("p", { className: "meta-line", text: Array.isArray(game.launchModes) ? game.launchModes.map((m) => tr(`games.mode.${m === "in-world" ? "inWorld" : "standalone"}`)).join(" · ") : "" })
    );
    const actions = el("div", { className: "card-actions" });
    if (game.status === "ready" && game.launchModes.includes("in-world") && game.worldEntryRoute) {
      actions.append(el("a", { className: "world-link-btn", text: tr("games.play"), attrs: { href: game.worldEntryRoute } }));
    } else {
      const btn = el("button", { className: "secondary-btn", type: "button", text: tr("status.planned") }); btn.disabled = true; actions.append(btn);
    }
    card.append(actions);
    grid.appendChild(card);
  }
  renderScores();
}

function syncMapFilterChips() {
  document.querySelectorAll("[data-map-realm]").forEach((btn) => btn.classList.toggle("active", btn.getAttribute("data-map-realm") === state.mapQuery.realm));
}

function renderMapsRecent() {
  const node = byId("maps-recent-list");
  clear(node);
  const recent = Array.isArray(state.worldLists.recent) ? state.worldLists.recent : [];
  if (recent.length === 0) { node.appendChild(el("div", { className: "empty-state", text: tr("maps.noRecent") })); return; }
  for (const key of recent) {
    const row = el("div", { className: "recent-row" });
    const href = buildAtlasLaunchHref(key);
    row.append(el("span", { text: key }), el("a", { className: "world-link-btn", text: tr("action.open"), attrs: { href: href.ok ? href.href : "./index.html" } }));
    node.appendChild(row);
  }
}

function renderMaps() {
  const grid = byId("maps-grid");
  clear(grid);
  const entries = filterWorldAtlas(listWorldAtlasEntries(), state.mapQuery);
  if (entries.length === 0) { grid.appendChild(el("div", { className: "empty-state", text: tr("maps.empty") })); }
  else {
    for (const entry of entries) {
      const card = el("article", { className: "content-card" });
      card.append(
        el("div", { className: "card-topline" }, [el("div", { className: "card-icon-sm" }, [makeIcon("maps")]), el("span", { className: `status-badge status-${entry.status}`, text: tr(`status.${entry.status}`) })]),
        el("h3", { text: state.locale === "he" ? entry.nameHe : entry.nameEn }),
        el("p", { className: "meta-line", text: `${tr(`filter.realm.${entry.realmType}`)} · ${entry.environment}` }),
        el("p", { text: `${entry.city} / ${entry.district}` })
      );
      const actions = el("div", { className: "card-actions" });
      const href = buildAtlasLaunchHref(entry.key);
      const link = el("a", { className: "world-link-btn", text: tr("maps.launchWorld"), attrs: { href: href.ok ? href.href : "./index.html" } });
      link.addEventListener("click", () => { const res = recordRecentWorld(state.worldLists, entry.key); if (res.ok) { state.worldLists = res.state; saveJson(STORAGE, STORAGE_KEYS.worldLists, state.worldLists); } });
      const save = el("button", { className: "secondary-btn", type: "button", text: tr("action.bookmark") });
      save.addEventListener("click", () => { const res = toggleWorldBookmark(state.worldLists, entry.key); if (res.ok) { state.worldLists = res.state; saveJson(STORAGE, STORAGE_KEYS.worldLists, state.worldLists); renderMapsRecent(); } });
      actions.append(link, save);
      card.append(actions);
      grid.appendChild(card);
    }
  }
  syncMapFilterChips();
  renderMapsRecent();
}

function getDemoTours() {
  return [
    { id: "brooklyn-waterfront-architecture", titleHe: "אדריכלות קו המים בברוקלין", titleEn: "Brooklyn Waterfront Architecture", summaryHe: "סיור קצר על רציפים, מחסנים וחזיתות אבן לאורך המים.", summaryEn: "A short tour of piers, warehouses, and stone facades along the waterfront.", realm: "era", checkpoints: 4 },
    { id: "harbor-marine-science", titleHe: "מדע ימי במפרץ", titleEn: "Harbor Marine Science", summaryHe: "איך גאות, מליחות ומערכות אקולוגיות פועלות בנמל עירוני.", summaryEn: "How tides, salinity, and ecosystems work in an urban harbor.", realm: "real-world", checkpoints: 4 },
    { id: "orbital-mechanics-basics", titleHe: "יסודות מכניקת מסלול", titleEn: "Orbital Mechanics Basics", summaryHe: "מהירות, מסלול וכבידה — בצורה בטוחה וברורה.", summaryEn: "Velocity, orbit, and gravity — explained safely and clearly.", realm: "fiction", checkpoints: 4 },
    { id: "everyday-street-physics", titleHe: "פיזיקה של רחוב יומיומי", titleEn: "Everyday Street Physics", summaryHe: "חיכוך, צל, קול ותנועה כפי שהם מורגשים ברחוב.", summaryEn: "Friction, shadow, sound, and motion as felt on a city street.", realm: "era", checkpoints: 4 }
  ];
}

function getDemoEvents() {
  return [
    { id: "evt-001", titleHe: "סיור אדריכלות באטלנטיק אווניו", titleEn: "Atlantic Avenue Architecture Tour", worldId: "atlantic-ave", realm: "era", category: "architecture-tour", startMs: 1710000000000, endMs: 1710003600000, status: "upcoming", capacity: 20 },
    { id: "evt-002", titleHe: "מפגש מדע ימי בגרינפוינט", titleEn: "Greenpoint Marine Science Meetup", worldId: "greenpoint", realm: "era", category: "science-talk", startMs: 1709996400000, endMs: 1710000000000, status: "upcoming", capacity: 15 },
    { id: "evt-003", titleHe: "שעת לימוד שקטה", titleEn: "Quiet Study Session", worldId: "atlantic-ave", realm: "era", category: "study-session", startMs: 1710010800000, endMs: 1710014400000, status: "upcoming", capacity: 12 }
  ];
}

function showTourDetail(tour) {
  const panel = byId("education-detail");
  clear(panel);
  panel.classList.remove("hidden");
  panel.append(el("h3", { text: state.locale === "he" ? tour.titleHe : tour.titleEn }));
  panel.append(el("p", { text: state.locale === "he" ? tour.summaryHe : tour.summaryEn }));
  panel.append(el("p", { className: "meta-line", text: `${tr("maps.realm")}: ${tr(`filter.realm.${tour.realm}`)}` }));
  const actions = el("div", { className: "card-actions" });
  const close = el("button", { className: "secondary-btn", type: "button", text: tr("a11y.close") });
  close.addEventListener("click", () => { panel.classList.add("hidden"); clear(panel); });
  actions.append(close);
  panel.append(actions);
  panel.scrollIntoView({ block: "nearest" });
}

function renderEducation() {
  const grid = byId("education-grid");
  clear(grid);
  const tours = state.tours.length ? state.tours : getDemoTours();
  if (tours.length === 0) { grid.appendChild(el("div", { className: "empty-state", text: tr("education.empty") })); return; }
  for (const tour of tours) {
    const card = el("article", { className: "content-card" });
    card.append(
      el("div", { className: "card-topline" }, [el("div", { className: "card-icon-sm" }, [makeIcon("education")]), el("span", { className: "status-badge status-ready", text: tr(`filter.realm.${tour.realm}`) })]),
      el("h3", { text: state.locale === "he" ? tour.titleHe : tour.titleEn }),
      el("p", { text: state.locale === "he" ? tour.summaryHe : tour.summaryEn }),
      el("p", { className: "meta-line", text: `${tr("education.checkpoint")}: ${tour.checkpoints}` })
    );
    const actions = el("div", { className: "card-actions" });
    const btn = el("button", { className: "primary-btn", type: "button", text: tr("education.start") });
    btn.addEventListener("click", () => showTourDetail(tour));
    actions.append(btn);
    card.append(actions);
    grid.appendChild(card);
  }
}

function pad2(n) { return String(n).padStart(2, "0"); }
function toIcsUtc(ms) { const d = new Date(ms); return `${d.getUTCFullYear()}${pad2(d.getUTCMonth()+1)}${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`; }
function icsEscape(text) { return String(text ?? "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;"); }
function buildIcs(ev) {
  const title = state.locale === "he" ? ev.titleHe : ev.titleEn;
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Mul-Yon//Hub//EN","CALSCALE:GREGORIAN","BEGIN:VEVENT",`UID:${icsEscape(ev.id)}@mulyon.local`,`DTSTAMP:${toIcsUtc(1700000000000)}`,`DTSTART:${toIcsUtc(ev.startMs)}`,`DTEND:${toIcsUtc(ev.endMs)}`,`SUMMARY:${icsEscape(title)}`,`LOCATION:${icsEscape(ev.worldId)}`,"DESCRIPTION:Mul-Yon community event","END:VEVENT","END:VCALENDAR"];
  return `${lines.join("\r\n")}\r\n`;
}
function downloadIcs(ev) {
  const content = buildIcs(ev);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `${ev.id}.ics`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function syncEventFilterChips() {
  document.querySelectorAll("[data-event-filter]").forEach((btn) => btn.classList.toggle("active", btn.getAttribute("data-event-filter") === state.eventFilter));
}

function renderEvents() {
  const grid = byId("events-grid");
  clear(grid);
  const events = (state.events.length ? state.events : getDemoEvents()).filter((ev) => state.eventFilter === "all" ? true : ev.status === state.eventFilter);
  if (events.length === 0) { grid.appendChild(el("div", { className: "empty-state", text: tr("events.empty") })); return; }
  for (const ev of events) {
    const card = el("article", { className: "content-card" });
    card.append(
      el("div", { className: "card-topline" }, [el("div", { className: "card-icon-sm" }, [makeIcon("events")]), el("span", { className: "status-badge status-preview", text: ev.category })]),
      el("h3", { text: state.locale === "he" ? ev.titleHe : ev.titleEn }),
      el("p", { className: "meta-line", text: `${ev.worldId} · ${tr(`filter.realm.${ev.realm}`)}` }),
      el("p", { className: "meta-line", text: `${tr("events.capacity")}: ${ev.capacity}` })
    );
    const actions = el("div", { className: "card-actions" });
    const rsvpActive = Boolean(state.rsvps && state.rsvps[ev.id]);
    const rsvpBtn = el("button", { className: "primary-btn", type: "button", text: rsvpActive ? tr("action.cancelRsvp") : tr("action.rsvp") });
    rsvpBtn.addEventListener("click", () => { state.rsvps = { ...(state.rsvps || {}) }; if (state.rsvps[ev.id]) delete state.rsvps[ev.id]; else state.rsvps[ev.id] = { eventId: ev.id, savedAtMs: 1700000000000 }; saveJson(STORAGE, STORAGE_KEYS.rsvps, state.rsvps); renderEvents(); });
    const icsBtn = el("button", { className: "secondary-btn", type: "button", text: tr("action.exportIcs") });
    icsBtn.addEventListener("click", () => downloadIcs(ev));
    actions.append(rsvpBtn, icsBtn);
    card.append(actions);
    grid.appendChild(card);
  }
  syncEventFilterChips();
}

function render() {
  const route = parseHubRoute(window.location.hash || "#hub");
  state.route = route;
  const name = route.ok ? route.routeId : "hub";
  const heroTitle = byId("view-title");
  const heroSubtitle = byId("view-subtitle");
  if (name === "hub") { heroTitle.textContent = tr("hub.heading"); heroSubtitle.textContent = tr("hub.subheading"); showSubview("hub"); renderHubGrid(); }
  else if (name === "shops") { heroTitle.textContent = tr("shops.heading"); heroSubtitle.textContent = tr("shops.subheading"); showSubview("shops"); renderShops(); }
  else if (name === "games") { heroTitle.textContent = tr("games.heading"); heroSubtitle.textContent = tr("games.subheading"); showSubview("games"); renderGames(); }
  else if (name === "maps") { heroTitle.textContent = tr("maps.heading"); heroSubtitle.textContent = tr("maps.subheading"); showSubview("maps"); renderMaps(); }
  else if (name === "education") { heroTitle.textContent = tr("education.heading"); heroSubtitle.textContent = tr("education.subheading"); showSubview("education"); renderEducation(); }
  else if (name === "events") { heroTitle.textContent = tr("events.heading"); heroSubtitle.textContent = tr("events.subheading"); showSubview("events"); renderEvents(); }
  else if (name === "launch-multiverse") { const world = route.params && route.params.world ? route.params.world : "atlantic-ave"; const href = buildWorldLaunchHref(world); window.location.href = href.ok ? href.href : "./index.html?world=atlantic-ave"; return; }
  else { showSubview("hub"); renderHubGrid(); }
  const langBtn = byId("lang-toggle"); if (langBtn) langBtn.textContent = tr("nav.languageToggle");
  document.body.dataset.view = name;
}

function wireEvents() {
  byId("lang-toggle").addEventListener("click", () => setLocale(state.locale === "he" ? "en" : "he"));
  byId("brand-home").addEventListener("click", () => navigate("#hub"));
  byId("nav-home").addEventListener("click", () => navigate("#hub"));
  byId("nav-back").addEventListener("click", () => { state.history = goBackHubHistory(state.history); if (state.history.changed) window.location.hash = state.history.current; else navigate("#hub"); });
  byId("nav-forward").addEventListener("click", () => { state.history = goForwardHubHistory(state.history); if (state.history.changed) window.location.hash = state.history.current; });
  window.addEventListener("hashchange", () => { state.history = navigateHubHistory(state.history, window.location.hash || "#hub"); render(); });
  byId("shops-search").addEventListener("input", (e) => { state.shopQuery = { ...state.shopQuery, text: e.target.value || "" }; renderShops(); });
  document.querySelectorAll("[data-shop-filter]").forEach((btn) => btn.addEventListener("click", () => { state.shopQuery = { ...state.shopQuery, category: btn.getAttribute("data-shop-filter") || "all" }; renderShops(); }));
  byId("shops-cart-toggle").addEventListener("click", () => { byId("shops-cart-panel").classList.toggle("hidden"); });
  byId("shops-cart-close").addEventListener("click", () => { byId("shops-cart-panel").classList.add("hidden"); });
  byId("shops-checkout-demo").addEventListener("click", () => {
    const items = Array.isArray(state.cart.items) ? state.cart.items : [];
    if (items.length === 0) return;
    const result = commerce.createCheckoutIntent({ nowMs: 1700000000000, items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })) });
    const note = byId("shops-checkout-note");
    note.textContent = result.ok ? `${tr("shops.checkoutDemo")}: ${result.checkoutIntent.orderId} (${tr("shops.demoBadge")})` : tr("footer.localOnly");
  });
  byId("maps-search").addEventListener("input", (e) => { state.mapQuery = { ...state.mapQuery, text: e.target.value || "" }; renderMaps(); });
  document.querySelectorAll("[data-map-realm]").forEach((btn) => btn.addEventListener("click", () => { state.mapQuery = { ...state.mapQuery, realm: btn.getAttribute("data-map-realm") || "all" }; renderMaps(); }));
  document.querySelectorAll("[data-event-filter]").forEach((btn) => btn.addEventListener("click", () => { state.eventFilter = btn.getAttribute("data-event-filter") || "upcoming"; renderEvents(); }));
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") { const name = parseHubRoute(window.location.hash || "#hub").routeId; if (name !== "hub") navigate("#hub"); } });
}

async function tryLoadPillars() {
  try {
    const eventsMod = await import("../pillars/events/index.js");
    if (eventsMod && typeof eventsMod.createEventsPillar === "function") {
      const pillar = eventsMod.createEventsPillar({ nowMs: 1700000000000 });
      if (pillar && typeof pillar.listEvents === "function") {
        const listed = pillar.listEvents({ nowMs: 1700000000000, filter: "all" });
        if (Array.isArray(listed) && listed.length > 0) state.events = listed;
      }
    } else if (eventsMod && typeof eventsMod.listDemoEvents === "function") {
      const listed = eventsMod.listDemoEvents();
      if (Array.isArray(listed) && listed.length > 0) state.events = listed;
    }
  } catch { /* fallback demo */ }
  try {
    const eduMod = await import("../pillars/education/index.js");
    if (eduMod && typeof eduMod.listDemoTours === "function") {
      const tours = eduMod.listDemoTours();
      if (Array.isArray(tours) && tours.length > 0) state.tours = tours;
    }
  } catch { /* fallback demo */ }
}

function init() {
  hydrateState();
  document.documentElement.lang = state.locale;
  document.documentElement.dir = getHubLocaleDirection(state.locale);
  state.tours = getDemoTours();
  state.events = getDemoEvents();
  applyStaticI18n();
  wireEvents();
  render();
  tryLoadPillars().then(() => render()).catch(() => {});
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
