// Pure, DOM-free menu registry for the Mul-Yon browser shell.
// Modules register declarative sections/items by group; the shell renders the
// immutable snapshots and dispatches action ids to its own handlers.

export const UI_MENU_VERSION = 1;
export const MENU_GROUPS = Object.freeze(["help", "account", "commerce", "world", "context"]);
export const MENU_GROUP_LABELS = Object.freeze({
  help: "Controls & Help",
  account: "Account",
  commerce: "Commerce",
  world: "World",
  context: "Nearby"
});
export const MAX_MENU_ITEMS = 64;
export const MAX_MENU_LABEL = 60;
export const MAX_MENU_HINT = 24;
export const MAX_MENU_DESCRIPTION = 160;
export const MENU_ORDER_MIN = -1000;
export const MENU_ORDER_MAX = 1000;

const ITEM_KEYS = new Set(["id", "group", "label", "hint", "description", "order", "actionId", "when"]);
const OPTIONAL_ITEM_KEYS = new Set(["hint", "description", "order", "actionId", "when"]);
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  return value.trim().length >= minLength && value.length <= maxLength;
}

function isId(value) {
  return typeof value === "string" && value.length <= 48 && ID_PATTERN.test(value);
}

function checkKeys(value, allowed, label, errors, optional = null) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (optional?.has(key)) continue;
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

function normalizeMenuItem(item, index) {
  const label = `items[${index}]`;
  if (!isPlainObject(item)) throw new Error(`Invalid menu item at ${label}: expected a plain object`);
  const errors = [];
  checkKeys(item, ITEM_KEYS, label, errors, OPTIONAL_ITEM_KEYS);
  if (!isId(item.id)) errors.push(`${label}.id: expected a kebab-case identifier`);
  if (!MENU_GROUPS.includes(item.group)) errors.push(`${label}.group: expected one of ${MENU_GROUPS.join(", ")}`);
  if (!isBoundedText(item.label, 1, MAX_MENU_LABEL)) errors.push(`${label}.label: expected 1-${MAX_MENU_LABEL} printable characters`);
  if ("hint" in item && !isBoundedText(item.hint, 0, MAX_MENU_HINT)) {
    errors.push(`${label}.hint: expected at most ${MAX_MENU_HINT} printable characters`);
  }
  if ("description" in item && !isBoundedText(item.description, 0, MAX_MENU_DESCRIPTION)) {
    errors.push(`${label}.description: expected at most ${MAX_MENU_DESCRIPTION} printable characters`);
  }
  if ("order" in item && (!Number.isInteger(item.order) || item.order < MENU_ORDER_MIN || item.order > MENU_ORDER_MAX)) {
    errors.push(`${label}.order: expected an integer from ${MENU_ORDER_MIN} to ${MENU_ORDER_MAX}`);
  }
  if ("actionId" in item && item.actionId !== null && !isId(item.actionId)) {
    errors.push(`${label}.actionId: expected a kebab-case identifier`);
  }
  if ("when" in item && item.when !== null && typeof item.when !== "function") errors.push(`${label}.when: expected a function`);
  if (errors.length) {
    const name = isId(item.id) ? ` "${item.id}"` : "";
    throw new Error(`Invalid menu item${name}: ${errors.join("; ")}`);
  }
  return Object.freeze({
    id: item.id,
    group: item.group,
    label: item.label,
    hint: item.hint ?? "",
    description: item.description ?? "",
    order: item.order ?? 0,
    actionId: item.actionId ?? null,
    when: item.when ?? null
  });
}

function normalizeMenuItems(items) {
  if (!Array.isArray(items)) throw new Error("Menu items must be an array.");
  if (items.length > MAX_MENU_ITEMS) throw new Error(`At most ${MAX_MENU_ITEMS} menu items are allowed.`);
  const seen = new Set();
  const normalized = [];
  for (let index = 0; index < items.length; index += 1) {
    const item = normalizeMenuItem(items[index], index);
    if (seen.has(item.id)) throw new Error(`Duplicate menu item id: "${item.id}"`);
    seen.add(item.id);
    normalized.push(item);
  }
  return normalized;
}

function compareMenuItems(first, second) {
  if (first.order !== second.order) return first.order - second.order;
  if (first.label !== second.label) return first.label < second.label ? -1 : 1;
  return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
}

/**
 * Return an immutable, ordered snapshot of the visible menu sections.
 * `when(context)` predicates receive a frozen shallow copy of the context and
 * run for each item; a predicate that throws is treated as hidden.
 */
export function getMenuSections(registryItems, context = {}) {
  if (!isPlainObject(context)) throw new Error("Menu context must be a plain object.");
  const frozenContext = Object.freeze({ ...context });
  const visible = registryItems.filter(item => {
    if (!item.when) return true;
    try {
      return Boolean(item.when(frozenContext));
    } catch {
      return false;
    }
  });
  return Object.freeze(
    MENU_GROUPS.filter(group => visible.some(item => item.group === group)).map(group =>
      Object.freeze({
        group,
        label: MENU_GROUP_LABELS[group],
        items: Object.freeze(
          visible
            .filter(item => item.group === group)
            .sort(compareMenuItems)
            .map(item =>
              Object.freeze({
                id: item.id,
                group: item.group,
                label: item.label,
                hint: item.hint,
                description: item.description,
                order: item.order,
                actionId: item.actionId
              })
            )
        )
      })
    )
  );
}

/**
 * Create an immutable menu registry.
 *
 * Every mutation returns a new registry; the receiver is never changed.
 * Future modules plug in by registering items, for example:
 *
 *   const next = registry.register({
 *     id: "account-profile",
 *     group: "account",
 *     label: "Profile",
 *     actionId: "open-profile"
 *   });
 *
 *   registry.register({
 *     id: "commerce-buy",
 *     group: "commerce",
 *     label: "Buy from this shop",
 *     actionId: "buy-item",
 *     when: context => Boolean(context.nearbyStorefrontId)
 *   });
 *
 *   registry.register({
 *     id: "context-theater",
 *     group: "context",
 *     label: "Watch the screening",
 *     actionId: "watch-theater",
 *     when: context => context.mode === "interior" && context.worldId === "era:1980s:nyc:brooklyn:atlantic-ave"
 *   });
 *
 * The shell renders `getMenuSections(context)` and dispatches `actionId` values
 * to its own handlers; this module never touches the DOM or browser storage.
 */
export function createMenuRegistry(initialItems = []) {
  const items = Object.freeze(normalizeMenuItems(initialItems));
  const registry = {
    items,
    /** Register one item and return the next registry. */
    register(item) {
      return createMenuRegistry([...items, item]);
    },
    /** Remove an item by id. Missing ids are a no-op so modules can tear down safely. */
    unregister(id) {
      if (!items.some(item => item.id === id)) return registry;
      return createMenuRegistry(items.filter(item => item.id !== id));
    },
    /** Replace an existing item (matched by id) and return the next registry. */
    replace(item) {
      const id = isPlainObject(item) ? item.id : undefined;
      if (!items.some(entry => entry.id === id)) throw new Error(`Cannot replace unknown menu item: ${String(id)}`);
      return createMenuRegistry(items.map(entry => (entry.id === id ? item : entry)));
    },
    has(id) {
      return items.some(item => item.id === id);
    },
    getItem(id) {
      const found = items.find(item => item.id === id);
      return found ? { ...found } : null;
    },
    /** Immutable snapshot of the visible sections for a context. */
    getMenuSections(context = {}) {
      return getMenuSections(items, context);
    }
  };
  return Object.freeze(registry);
}
