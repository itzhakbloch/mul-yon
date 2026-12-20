export const HUB_REGISTRY_VERSION = 1;

export const HUB_MODULE_IDS = Object.freeze([
  "multiverse",
  "shops",
  "games",
  "maps",
  "education",
  "events"
]);

export const HUB_MODULE_STATUSES = Object.freeze(["ready", "preview", "planned"]);

const MODULES = Object.freeze([
  Object.freeze({
    id: "multiverse",
    titleKey: "module.multiverse.title",
    subtitleKey: "module.multiverse.subtitle",
    status: "ready",
    route: "#launch/multiverse",
    entryTarget: "./index.html",
    iconKey: "multiverse",
    realmAware: true,
    featureFlag: null,
    requiresWebGL: true,
    sortOrder: 10
  }),
  Object.freeze({
    id: "shops",
    titleKey: "module.shops.title",
    subtitleKey: "module.shops.subtitle",
    status: "preview",
    route: "#shops",
    entryTarget: "#shops",
    iconKey: "shops",
    realmAware: false,
    featureFlag: "hub.shops",
    requiresWebGL: false,
    sortOrder: 20
  }),
  Object.freeze({
    id: "games",
    titleKey: "module.games.title",
    subtitleKey: "module.games.subtitle",
    status: "ready",
    route: "#games",
    entryTarget: "#games",
    iconKey: "games",
    realmAware: false,
    featureFlag: "hub.games",
    requiresWebGL: false,
    sortOrder: 30
  }),
  Object.freeze({
    id: "maps",
    titleKey: "module.maps.title",
    subtitleKey: "module.maps.subtitle",
    status: "ready",
    route: "#maps",
    entryTarget: "#maps",
    iconKey: "maps",
    realmAware: true,
    featureFlag: "hub.maps",
    requiresWebGL: false,
    sortOrder: 40
  }),
  Object.freeze({
    id: "education",
    titleKey: "module.education.title",
    subtitleKey: "module.education.subtitle",
    status: "ready",
    route: "#education",
    entryTarget: "#education",
    iconKey: "education",
    realmAware: true,
    featureFlag: "hub.education",
    requiresWebGL: false,
    sortOrder: 50
  }),
  Object.freeze({
    id: "events",
    titleKey: "module.events.title",
    subtitleKey: "module.events.subtitle",
    status: "ready",
    route: "#events",
    entryTarget: "#events",
    iconKey: "events",
    realmAware: true,
    featureFlag: "hub.events",
    requiresWebGL: false,
    sortOrder: 60
  })
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isRelativePath(value) {
  if (typeof value !== "string" || !value) return false;
  if (value.startsWith("#")) return true;
  if (value.startsWith("./") || value.startsWith("../")) return true;
  // allow simple relative file names like index.html?...
  if (/^[a-zA-Z0-9._/-]+(\?[a-zA-Z0-9._=&%-]*)?$/.test(value) && !value.includes(":")) return true;
  return false;
}

export function validateHubModule(module) {
  const errors = [];
  if (!isPlainObject(module)) return ["module: expected a plain object"];
  if (typeof module.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(module.id)) {
    errors.push("module.id: expected kebab-case id");
  }
  if (typeof module.titleKey !== "string" || !module.titleKey) errors.push("module.titleKey: expected string");
  if (typeof module.subtitleKey !== "string" || !module.subtitleKey) errors.push("module.subtitleKey: expected string");
  if (!HUB_MODULE_STATUSES.includes(module.status)) {
    errors.push(`module.status: expected one of ${HUB_MODULE_STATUSES.join(", ")}`);
  }
  if (typeof module.route !== "string" || !module.route.startsWith("#")) {
    errors.push("module.route: expected hash route");
  }
  if (!isRelativePath(module.entryTarget)) {
    errors.push("module.entryTarget: expected relative path or hash");
  }
  if (typeof module.iconKey !== "string" || !module.iconKey) errors.push("module.iconKey: expected string");
  if (typeof module.realmAware !== "boolean") errors.push("module.realmAware: expected boolean");
  if (!(module.featureFlag === null || (typeof module.featureFlag === "string" && module.featureFlag.length > 0))) {
    errors.push("module.featureFlag: expected null or non-empty string");
  }
  if (typeof module.requiresWebGL !== "boolean") errors.push("module.requiresWebGL: expected boolean");
  if (!Number.isInteger(module.sortOrder)) errors.push("module.sortOrder: expected integer");
  // no absolute/external URLs
  for (const field of ["route", "entryTarget"]) {
    const v = module[field];
    if (typeof v === "string" && (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(v) || v.startsWith("//"))) {
      errors.push(`module.${field}: absolute/external URLs are not allowed`);
    }
  }
  return errors;
}

export function validateHubRegistry(modules = MODULES) {
  const errors = [];
  if (!Array.isArray(modules)) return ["registry: expected an array"];
  const seenIds = new Set();
  const seenRoutes = new Set();
  const seenOrders = new Set();
  for (let i = 0; i < modules.length; i += 1) {
    const mod = modules[i];
    const modErrors = validateHubModule(mod).map((e) => `registry[${i}]: ${e}`);
    errors.push(...modErrors);
    if (isPlainObject(mod)) {
      if (seenIds.has(mod.id)) errors.push(`registry[${i}].id: duplicate "${mod.id}"`);
      seenIds.add(mod.id);
      if (seenRoutes.has(mod.route)) errors.push(`registry[${i}].route: duplicate "${mod.route}"`);
      seenRoutes.add(mod.route);
      if (seenOrders.has(mod.sortOrder)) errors.push(`registry[${i}].sortOrder: duplicate ${mod.sortOrder}`);
      seenOrders.add(mod.sortOrder);
    }
  }
  return errors;
}

export function listHubModules(options = {}) {
  const includePlanned = options.includePlanned !== false;
  const modules = MODULES.filter((mod) => includePlanned || mod.status !== "planned");
  return modules
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((mod) => ({ ...mod }));
}

export function getHubModule(id) {
  if (typeof id !== "string") return null;
  const found = MODULES.find((mod) => mod.id === id);
  return found ? { ...found } : null;
}

export function getDefaultHubModuleId() {
  return "multiverse";
}

export function getHubRegistryVersion() {
  return HUB_REGISTRY_VERSION;
}
