import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  MAX_CATALOG_ITEMS,
  STOREFRONT_CATALOGS,
  buildStorefrontCard,
  describeStorefrontCard,
  formatStorefrontNextChange,
  getStorefrontCatalog,
  validateStorefrontCatalog
} from "../public/src/storefront-catalog.js";

const atlantic = JSON.parse(readFileSync(new URL("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8"));
const greenpoint = JSON.parse(readFileSync(new URL("../public/worlds/era/1980s/nyc/brooklyn/greenpoint.json", import.meta.url), "utf8"));
const marinaSchedule = atlantic.storefrontHours.storefronts.find(entry => entry.storefrontId === "marina-diner");
const recordsSchedule = greenpoint.storefrontHours.storefronts.find(entry => entry.storefrontId === "greenpoint-records");

// Tuesday Oct 16 1984, 11:00 America/New_York (EDT) and neighbors.
const TUESDAY_NOON_ISH = Date.UTC(1984, 9, 16, 15, 0);
const TUESDAY_CLOSING = Date.UTC(1984, 9, 17, 1, 45);
const TUESDAY_PRE_DAWN = Date.UTC(1984, 9, 16, 7, 0);
// Monday Oct 15 1984, 12:00 America/New_York (EDT): the record shop is closed.
const MONDAY_NOON = Date.UTC(1984, 9, 15, 16, 0);

test("every authored catalog validates cleanly", () => {
  const ids = Object.keys(STOREFRONT_CATALOGS);
  assert.ok(ids.length >= 7);
  for (const id of ids) {
    const catalog = STOREFRONT_CATALOGS[id];
    assert.deepEqual(validateStorefrontCatalog(catalog), [], `${id} should validate`);
    assert.equal(catalog.storefrontId, id);
    assert.ok(catalog.items.length >= 1 && catalog.items.length <= MAX_CATALOG_ITEMS);
  }
});

test("catalogs are served as detached copies", () => {
  const first = getStorefrontCatalog("marina-diner");
  assert.ok(first);
  first.items[0].label = "MUTATED";
  first.windowTitle = "MUTATED";
  const second = getStorefrontCatalog("marina-diner");
  assert.notEqual(second.items[0].label, "MUTATED");
  assert.notEqual(second.windowTitle, "MUTATED");
  assert.equal(getStorefrontCatalog("no-such-shop"), null);
  assert.equal(getStorefrontCatalog("Not An Id"), null);
});

test("open storefronts build a read-only period card", () => {
  const result = buildStorefrontCard({
    storefrontId: "marina-diner",
    name: "Marina Diner",
    schedule: marinaSchedule,
    nowMs: TUESDAY_NOON_ISH
  });
  assert.equal(result.ok, true, result.errors.join("; "));
  const card = result.card;
  assert.equal(card.state, "open");
  assert.equal(card.badge, "OPEN");
  assert.match(card.statusLine, /Open until 22:00/);
  assert.match(card.nextChangeLine, /Closes Tuesday at 22:00/);
  assert.equal(card.readOnly, true);
  assert.equal(card.timeZone, "America/New_York");
  assert.ok(card.items.length >= 4);
  assert.ok(card.items.every(item => typeof item.price === "string"));
  assert.ok(!("tokenPrice" in card) && !("currency" in card) && !("checkout" in card));
  assert.match(describeStorefrontCard(card), /Marina Diner: OPEN/);
});

test("closing-soon and closed states report the next change", () => {
  const closing = buildStorefrontCard({
    storefrontId: "marina-diner",
    name: "Marina Diner",
    schedule: marinaSchedule,
    nowMs: TUESDAY_CLOSING
  });
  assert.equal(closing.card.state, "closing-soon");
  assert.equal(closing.card.badge, "CLOSING SOON");
  assert.match(closing.card.statusLine, /Closing soon/);

  const closed = buildStorefrontCard({
    storefrontId: "marina-diner",
    name: "Marina Diner",
    schedule: marinaSchedule,
    nowMs: TUESDAY_PRE_DAWN
  });
  assert.equal(closed.card.state, "closed");
  assert.equal(closed.card.badge, "CLOSED");
  assert.match(closed.card.nextChangeLine, /Opens Tuesday at 08:00/);

  const recordShop = buildStorefrontCard({
    storefrontId: "greenpoint-records",
    name: "Needle Drop Records",
    schedule: recordsSchedule,
    nowMs: MONDAY_NOON
  });
  assert.equal(recordShop.card.state, "closed");
  assert.match(recordShop.card.nextChangeLine, /Opens Tuesday at 12:00/);
});

test("shops without a posted schedule still render a clear read-only card", () => {
  const result = buildStorefrontCard({ storefrontId: "marina-diner", name: "Marina Diner", schedule: null });
  assert.equal(result.ok, true);
  assert.equal(result.card.state, "unposted");
  assert.equal(result.card.badge, "HOURS NOT POSTED");
  assert.match(result.card.statusLine, /No hours are posted/);
  assert.equal(result.card.nextChangeLine, "");
  assert.ok(result.card.items.length >= 4, "the window card still lists the shop's items");
  assert.equal(result.card.readOnly, true);
});

test("a shop with no authored catalog falls back gracefully", () => {
  const result = buildStorefrontCard({ storefrontId: "quiet-corner", name: "Quiet Corner" });
  assert.equal(result.ok, true);
  assert.equal(result.card.title, "Quiet Corner");
  assert.equal(result.card.boardTitle, "TODAY AT THE COUNTER");
  assert.deepEqual(result.card.items, []);
  assert.equal(result.card.state, "unposted");
});

test("next-change formatting handles every kind and rejects junk", () => {
  assert.equal(formatStorefrontNextChange({ kind: "open", localWeekday: "mon", localTime: "08:00", wallClockMinutesUntil: 65 }), "Opens Monday at 08:00 (in 65 min)");
  assert.equal(formatStorefrontNextChange({ kind: "close", localWeekday: "sat", localTime: "21:30", wallClockMinutesUntil: 0 }), "Closes Saturday at 21:30 (in 0 min)");
  assert.equal(formatStorefrontNextChange({ kind: "shift", localWeekday: "sun", localTime: "10:00" }), "Changes Sunday at 10:00");
  assert.equal(formatStorefrontNextChange({ kind: "open", localWeekday: "moon", localTime: "08:00" }), "");
  assert.equal(formatStorefrontNextChange(null), "");
});

test("invalid card input is rejected with exact errors", () => {
  const missingId = buildStorefrontCard({ name: "Shop" });
  assert.equal(missingId.ok, false);
  assert.match(missingId.errors[0], /input\.storefrontId/);

  const badName = buildStorefrontCard({ storefrontId: "marina-diner", name: "" });
  assert.equal(badName.ok, false);
  assert.match(badName.errors[0], /input\.name/);

  const missingNow = buildStorefrontCard({ storefrontId: "marina-diner", name: "Marina Diner", schedule: marinaSchedule });
  assert.equal(missingNow.ok, false);
  assert.match(missingNow.errors[0], /input\.nowMs/);

  const badNow = buildStorefrontCard({ storefrontId: "marina-diner", name: "Marina Diner", schedule: marinaSchedule, nowMs: "noon" });
  assert.equal(badNow.ok, false);

  assert.equal(buildStorefrontCard(null).ok, false);
  assert.equal(describeStorefrontCard(null), "Storefront window card unavailable.");
});

test("an invalid schedule degrades to an unposted card instead of throwing", () => {
  const result = buildStorefrontCard({
    storefrontId: "marina-diner",
    name: "Marina Diner",
    schedule: { storefrontId: "marina-diner", timeZone: "Not/AZone", weekly: {} },
    nowMs: TUESDAY_NOON_ISH
  });
  assert.equal(result.ok, true);
  assert.equal(result.card.state, "unposted");
  assert.match(result.card.statusLine, /Hours are unavailable/);
});

test("every Brooklyn storefront posts a schedule and a window card", () => {
  const shops = [];
  for (const [world, data] of [["atlantic", atlantic], ["greenpoint", greenpoint]]) {
    const ids = data.buildings
      .filter(building => building.type === "store" || building.type === "diner")
      .map(building => building.id);
    assert.ok(ids.length > 0, `${world} has shops`);
    for (const id of ids) {
      const schedule = data.storefrontHours.storefronts.find(entry => entry.storefrontId === id);
      assert.ok(schedule, `${world}/${id} is missing storefrontHours`);
      assert.ok(STOREFRONT_CATALOGS[id], `${world}/${id} is missing a window card`);
      const built = buildStorefrontCard({ storefrontId: id, name: id, schedule, nowMs: TUESDAY_NOON_ISH });
      assert.equal(built.ok, true, `${world}/${id}: ${built.errors.join("; ")}`);
      assert.notEqual(built.card.state, "unposted", `${world}/${id} should resolve an availability state`);
      shops.push(`${world}/${id}`);
    }
  }
  assert.equal(new Set(shops).size, 14);
});

test("catalog validation rejects malformed documents", () => {
  const valid = getStorefrontCatalog("marina-diner");
  const cases = [
    [null, "catalog: expected a plain object"],
    [{ ...valid, version: 2 }, "catalog.version"],
    [{ ...valid, storefrontId: "Bad Id" }, "catalog.storefrontId"],
    [{ ...valid, windowTitle: "" }, "catalog.windowTitle"],
    [{ ...valid, boardTitle: "x".repeat(80) }, "catalog.boardTitle"],
    [{ ...valid, mystery: 1 }, "catalog.mystery: unknown field"],
    [{ ...valid, items: [] }, "catalog.items"],
    [{ ...valid, items: new Array(MAX_CATALOG_ITEMS + 1).fill(valid.items[0]) }, "catalog.items"],
    [{ ...valid, items: [{ ...valid.items[0], price: "" }] }, "catalog.items[0].price"],
    [{ ...valid, items: [{ ...valid.items[0], extra: true }] }, "catalog.items[0].extra: unknown field"],
    [{ ...valid, items: [valid.items[0], { ...valid.items[0] }] }, "duplicate item"],
    [{ ...valid, footer: "x".repeat(200) }, "catalog.footer"]
  ];
  for (const [candidate, expected] of cases) {
    const errors = validateStorefrontCatalog(candidate);
    assert.ok(errors.some(error => error.includes(expected)), `missing ${expected}: ${errors.join("; ")}`);
  }
});
