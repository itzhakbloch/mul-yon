import assert from "node:assert/strict";
import {
  MAX_MENU_ITEMS,
  MENU_GROUPS,
  MENU_GROUP_LABELS,
  MENU_ORDER_MAX,
  MENU_ORDER_MIN,
  createMenuRegistry,
  getMenuSections
} from "../public/src/ui-menu.js";

const baseItems = [
  { id: "help-move", group: "help", label: "Move", hint: "WASD", order: 10 },
  { id: "help-look", group: "help", label: "Look around", hint: "Mouse", order: 20 },
  { id: "companion-toggle", group: "world", label: "Companion", actionId: "toggle-companion", order: 10 }
];

assert.deepEqual([...MENU_GROUPS], ["help", "account", "commerce", "world", "context"]);
assert.equal(MENU_GROUP_LABELS.help, "Controls & Help");
assert.equal(MENU_GROUP_LABELS.context, "Nearby");

// ---- Registration and immutable snapshots ----
const empty = createMenuRegistry();
assert.deepEqual(empty.getMenuSections(), []);
assert.equal(empty.items.length, 0);
assert.equal(Object.isFrozen(empty), true);
assert.equal(Object.isFrozen(empty.items), true);

const registry = createMenuRegistry(baseItems);
assert.equal(registry.items.length, 3);
assert.notEqual(registry, empty);
assert.equal(empty.items.length, 0, "the source registry must not change");

const added = registry.register({ id: "help-menu", group: "help", label: "Menu", hint: "M", order: 30 });
assert.equal(added.items.length, 4);
assert.equal(registry.items.length, 3, "register must return a new registry");
assert.equal(registry.has("help-menu"), false);
assert.equal(added.has("help-menu"), true);

// ---- Duplicate rejection ----
assert.throws(() => createMenuRegistry([...baseItems, { id: "help-move", group: "world", label: "Duplicate" }]), /Duplicate menu item id/);
assert.throws(() => registry.register({ id: "help-move", group: "help", label: "Duplicate" }), /Duplicate menu item id/);

// ---- Unregister and replace ----
const removed = registry.unregister("help-look");
assert.equal(removed.items.length, 2);
assert.equal(registry.items.length, 3, "unregister must return a new registry");
assert.equal(registry.unregister("missing-id"), registry, "unregistering a missing id is a no-op");

const replaced = registry.replace({ id: "help-move", group: "help", label: "Walk", hint: "WASD", order: 5 });
assert.equal(replaced.getItem("help-move").label, "Walk");
assert.equal(registry.getItem("help-move").label, "Move", "replace must not mutate the source registry");
assert.throws(() => registry.replace({ id: "missing-id", group: "help", label: "Nope" }), /Cannot replace unknown menu item/);

assert.deepEqual(registry.getItem("companion-toggle"), {
  id: "companion-toggle",
  group: "world",
  label: "Companion",
  hint: "",
  description: "",
  order: 10,
  actionId: "toggle-companion",
  when: null
});
assert.equal(registry.getItem("missing-id"), null);

// ---- Ordering: groups first, then explicit order, label, id ----
const ordered = createMenuRegistry([
  { id: "world-z", group: "world", label: "Zeta", order: 0 },
  { id: "help-b", group: "help", label: "Bravo", order: 5 },
  { id: "help-a", group: "help", label: "Alpha", order: 5 },
  { id: "help-first", group: "help", label: "First", order: -1 },
  { id: "account-one", group: "account", label: "Account one" }
]);
const orderedSections = ordered.getMenuSections();
assert.deepEqual(orderedSections.map(section => section.group), ["help", "account", "world"]);
assert.deepEqual(orderedSections[0].items.map(item => item.id), ["help-first", "help-a", "help-b"]);
assert.equal(orderedSections[1].items[0].id, "account-one");

// Empty groups are omitted, never rendered as dead headings.
assert.equal(orderedSections.some(section => section.group === "commerce" || section.group === "context"), false);

// ---- when(context) filtering ----
let receivedContext = null;
const contextual = createMenuRegistry([
  ...baseItems,
  {
    id: "context-theater",
    group: "context",
    label: "Watch the screening",
    actionId: "watch-theater",
    when: context => {
      receivedContext = context;
      assert.equal(Object.isFrozen(context), true);
      return context.mode === "interior";
    }
  },
  {
    id: "context-broken",
    group: "context",
    label: "Broken predicate",
    when: () => {
      throw new Error("boom");
    }
  }
]);
const inputContext = { worldId: "era:1980s:nyc:brooklyn:atlantic-ave", mode: "exterior" };
const exteriorSections = contextual.getMenuSections(inputContext);
assert.deepEqual(inputContext, { worldId: "era:1980s:nyc:brooklyn:atlantic-ave", mode: "exterior" }, "predicates must not mutate the context");
assert.equal(exteriorSections.some(section => section.group === "context"), false);
assert.equal(receivedContext.mode, "exterior");

const interiorSections = contextual.getMenuSections({ mode: "interior" });
assert.deepEqual(interiorSections.find(section => section.group === "context").items.map(item => item.id), ["context-theater"]);

// Standalone snapshot helper works on a registry's items too.
assert.deepEqual(getMenuSections(contextual.items, { mode: "interior" }), interiorSections);

// ---- Snapshot immutability ----
const snapshot = registry.getMenuSections();
assert.equal(Object.isFrozen(snapshot), true);
assert.equal(Object.isFrozen(snapshot[0]), true);
assert.equal(Object.isFrozen(snapshot[0].items), true);
assert.equal(Object.isFrozen(snapshot[0].items[0]), true);
assert.throws(() => {
  snapshot[0].items.push({ id: "nope" });
}, TypeError);
assert.throws(() => {
  snapshot[0].items[0].label = "Mutated";
}, TypeError);
assert.equal("when" in snapshot[0].items[0], false, "predicates stay private to the registry");

// ---- Defaults ----
const defaults = createMenuRegistry([{ id: "minimal-item", group: "help", label: "Minimal" }]).getMenuSections()[0].items[0];
assert.deepEqual(defaults, {
  id: "minimal-item",
  group: "help",
  label: "Minimal",
  hint: "",
  description: "",
  order: 0,
  actionId: null
});

// ---- Validation ----
for (const badItem of [
  null,
  {},
  { id: "Bad_Id", group: "help", label: "Bad" },
  { id: "bad-group", group: "nope", label: "Bad" },
  { id: "bad-label", group: "help", label: "" },
  { id: "bad-hint", group: "help", label: "Bad hint", hint: "x".repeat(25) },
  { id: "bad-description", group: "help", label: "Bad description", description: "x".repeat(161) },
  { id: "bad-order", group: "help", label: "Bad order", order: 1.5 },
  { id: "bad-order-range", group: "help", label: "Bad order", order: MENU_ORDER_MAX + 1 },
  { id: "bad-order-min", group: "help", label: "Bad order", order: MENU_ORDER_MIN - 1 },
  { id: "bad-action", group: "help", label: "Bad action", actionId: "Bad_Id" },
  { id: "bad-when", group: "help", label: "Bad when", when: "always" },
  { id: "bad-extra", group: "help", label: "Bad extra", extra: true }
]) {
  assert.throws(() => createMenuRegistry([badItem]), /Invalid menu item/);
}
assert.throws(() => createMenuRegistry("none"), /Menu items must be an array/);
assert.throws(
  () => createMenuRegistry(Array.from({ length: MAX_MENU_ITEMS + 1 }, (_, index) => ({ id: `item-${index}`, group: "help", label: `Item ${index}` }))),
  /At most/
);
assert.throws(() => registry.getMenuSections("context"), /Menu context must be a plain object/);

// The registry never mutates the caller's array.
const sourceItems = [{ id: "keep-me", group: "help", label: "Keep me" }];
createMenuRegistry(sourceItems);
assert.equal(sourceItems.length, 1);
assert.equal(sourceItems[0].id, "keep-me");

console.log("UI menu tests OK: registration, ordering, context predicates, duplicate rejection, unregister/replace, and immutable snapshots.");
