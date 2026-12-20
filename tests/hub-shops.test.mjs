import test from "node:test";
import assert from "node:assert/strict";

import {
  SHOPS_CURRENCY,
  listShopProducts,
  listDemoProducts,
  validateCatalog,
  validateProduct,
  filterProducts,
  createEmptyCart,
  addToCart,
  updateCartQuantity,
  removeFromCart,
  getCartTotalMinor,
  getCartItemCount,
  toggleWishlist,
  serializeCart,
  parseCart
} from "../public/src/hub/shops-catalog.js";

import {
  createCommerceAdapter,
  createDemoCommerceAdapter,
  getCommerceAdapterContract
} from "../public/src/hub/commerce-adapter.js";

const SAMPLE_PRODUCTS = Object.freeze([
  Object.freeze({
    id: "sample-item-a",
    titleHe: "פריט בדיקה א",
    titleEn: "Sample Item A",
    category: "art",
    priceMinor: 2500,
    currency: SHOPS_CURRENCY,
    available: true,
    tags: Object.freeze(["alpha"])
  }),
  Object.freeze({
    id: "sample-item-b",
    titleHe: "פריט בדיקה ב",
    titleEn: "Sample Item B",
    category: "digital",
    priceMinor: 0,
    currency: SHOPS_CURRENCY,
    available: true,
    tags: Object.freeze(["free"])
  })
]);

test("shops catalog: default catalog is strictly empty with no fake products", () => {
  assert.deepEqual(listShopProducts(), []);
  assert.deepEqual(listDemoProducts(), []);
  assert.deepEqual(validateCatalog(), []);
});

test("shops catalog: validates product schema and rejects PII/payment fields", () => {
  assert.deepEqual(validateCatalog(SAMPLE_PRODUCTS), []);
  const bad = validateProduct({ ...SAMPLE_PRODUCTS[0], creditCard: "4111", email: "a@b.test" });
  assert.ok(bad.some((e) => e.includes("creditCard")));
  assert.ok(bad.some((e) => e.includes("email")));
});

test("shops catalog: search/filter is deterministic on caller-provided list", () => {
  const art = filterProducts(SAMPLE_PRODUCTS, { category: "art" });
  assert.equal(art.length, 1);
  assert.equal(art[0].id, "sample-item-a");
  const free = filterProducts(SAMPLE_PRODUCTS, { priceBand: "free" });
  assert.equal(free.length, 1);
  assert.equal(free[0].id, "sample-item-b");
  assert.deepEqual(filterProducts(SAMPLE_PRODUCTS, { text: "alpha" }), filterProducts(SAMPLE_PRODUCTS, { text: "alpha" }));
});

test("shops cart: integer minor-units arithmetic and quantity clamps", () => {
  let cart = createEmptyCart();
  const p1 = addToCart(cart, "sample-item-a", 2, SAMPLE_PRODUCTS);
  assert.equal(p1.ok, true);
  cart = p1.cart;
  assert.equal(getCartItemCount(cart), 2);
  assert.equal(getCartTotalMinor(cart, SAMPLE_PRODUCTS), 5000);

  assert.equal(addToCart(cart, "sample-item-a", 0, SAMPLE_PRODUCTS).ok, false);
  assert.equal(addToCart(cart, "sample-item-a", -1, SAMPLE_PRODUCTS).ok, false);
  assert.equal(addToCart(cart, "sample-item-a", 1.5, SAMPLE_PRODUCTS).ok, false);
  assert.equal(addToCart(cart, "sample-item-a", NaN, SAMPLE_PRODUCTS).ok, false);
  assert.equal(addToCart(cart, "sample-item-a", 98, SAMPLE_PRODUCTS).error, "quantity-limit");

  const updated = updateCartQuantity(cart, "sample-item-a", 1);
  assert.equal(updated.ok, true);
  assert.equal(getCartTotalMinor(updated.cart, SAMPLE_PRODUCTS), 2500);
  const removed = removeFromCart(updated.cart, "sample-item-a");
  assert.equal(getCartItemCount(removed.cart), 0);

  const roundTrip = parseCart(serializeCart(cart), SAMPLE_PRODUCTS);
  assert.deepEqual(roundTrip, cart);
  assert.deepEqual(parseCart("not json", SAMPLE_PRODUCTS), createEmptyCart());
});

test("shops wishlist: toggle and reject unknown products", () => {
  const w0 = { version: 1, productIds: [] };
  const w1 = toggleWishlist(w0, "sample-item-a", SAMPLE_PRODUCTS);
  assert.equal(w1.ok, true);
  assert.equal(w1.active, true);
  const w2 = toggleWishlist(w1.wishlist, "sample-item-a", SAMPLE_PRODUCTS);
  assert.equal(w2.active, false);
  assert.deepEqual(w2.wishlist.productIds, []);
  assert.equal(toggleWishlist(w0, "missing", SAMPLE_PRODUCTS).ok, false);
});

test("commerce adapter: default unconfigured adapter returns empty list and preserves contract", () => {
  assert.equal(createCommerceAdapter, createDemoCommerceAdapter);
  const contract = getCommerceAdapterContract();
  assert.deepEqual([...contract.methods], ["listProducts", "getInventory", "createCheckoutIntent", "verifyOrderStatus", "refundOrder"]);
  const emptyAdapter = createCommerceAdapter({ nowMs: 1700000000000 });
  assert.deepEqual(emptyAdapter.listProducts().products, []);
  assert.equal(emptyAdapter.getInventory("sample-item-a").ok, false);
});

test("commerce adapter: lifecycle, integer math, and PII/payment rejection", () => {
  const adapter = createCommerceAdapter({ nowMs: 1700000000000, products: SAMPLE_PRODUCTS });
  assert.equal(adapter.getInventory("sample-item-a").ok, true);

  const intent = adapter.createCheckoutIntent({
    nowMs: 1700000000000,
    items: [{ productId: "sample-item-a", quantity: 3 }]
  });
  assert.equal(intent.ok, true);
  assert.equal(intent.checkoutIntent.totalMinor, 7500);

  const status = adapter.verifyOrderStatus({ orderId: intent.checkoutIntent.orderId });
  assert.equal(status.ok, true);

  const refund = adapter.refundOrder({ orderId: intent.checkoutIntent.orderId, amountMinor: 2500, nowMs: 1700000000100 });
  assert.equal(refund.ok, true);
  assert.equal(refund.refund.amountMinor, 2500);

  assert.equal(adapter.createCheckoutIntent({ nowMs: 1, email: "x@example.com", items: [{ productId: "sample-item-a", quantity: 1 }] }).error, "forbidden-fields");
  assert.equal(adapter.createCheckoutIntent({ nowMs: 1, items: [{ productId: "sample-item-a", quantity: 1, creditCard: "4111" }] }).ok, false);
  assert.equal(adapter.refundOrder({ orderId: intent.checkoutIntent.orderId, amountMinor: 999999 }).ok, false);
});
