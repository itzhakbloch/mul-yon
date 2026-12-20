import test from "node:test";
import assert from "node:assert/strict";

import {
  SHOPS_CURRENCY,
  listDemoProducts,
  validateCatalog,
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
  createDemoCommerceAdapter,
  getCommerceAdapterContract
} from "../public/src/hub/commerce-adapter.js";

test("shops catalog: demo catalog is valid and explicitly demo-flagged", () => {
  const products = listDemoProducts();
  assert.ok(products.length >= 4);
  assert.deepEqual(validateCatalog(products), []);
  for (const p of products) {
    assert.equal(p.isDemo, true);
    assert.equal(p.currency, SHOPS_CURRENCY);
    assert.equal(Number.isInteger(p.priceMinor), true);
    assert.ok(p.priceMinor >= 0);
  }
});

test("shops catalog: search/filter is deterministic and category/price-band aware", () => {
  const products = listDemoProducts();
  const art = filterProducts(products, { category: "art" });
  assert.ok(art.length >= 1);
  assert.ok(art.every((p) => p.category === "art"));
  const search = filterProducts(products, { text: "Greenpoint" });
  assert.equal(search.length, 1);
  assert.equal(search[0].id, "my-map-print-greenpoint");
  const free = filterProducts(products, { priceBand: "free" });
  assert.ok(free.every((p) => p.priceMinor === 0));
  const low = filterProducts(products, { priceBand: "low" });
  assert.ok(low.every((p) => p.priceMinor > 0 && p.priceMinor <= 5000));
  // deterministic
  assert.deepEqual(filterProducts(products, { text: "brooklyn" }), filterProducts(products, { text: "brooklyn" }));
});

test("shops cart: integer minor-units arithmetic and quantity clamps", () => {
  let cart = createEmptyCart();
  const p1 = addToCart(cart, "my-cap-classic", 2); // 6900 * 2
  assert.equal(p1.ok, true);
  cart = p1.cart;
  const p2 = addToCart(cart, "my-sticker-pack", 3); // 1200 * 3
  assert.equal(p2.ok, true);
  cart = p2.cart;
  assert.equal(getCartItemCount(cart), 5);
  assert.equal(getCartTotalMinor(cart), 6900 * 2 + 1200 * 3);

  // invalid quantities rejected
  assert.equal(addToCart(cart, "my-cap-classic", 0).ok, false);
  assert.equal(addToCart(cart, "my-cap-classic", -1).ok, false);
  assert.equal(addToCart(cart, "my-cap-classic", 1.5).ok, false);
  assert.equal(addToCart(cart, "my-cap-classic", NaN).ok, false);
  assert.equal(addToCart(cart, "my-cap-classic", Infinity).ok, false);

  // quantity limit
  const limited = addToCart(cart, "my-cap-classic", 98);
  assert.equal(limited.ok, false);
  assert.equal(limited.error, "quantity-limit");

  // update and remove
  const updated = updateCartQuantity(cart, "my-sticker-pack", 1);
  assert.equal(updated.ok, true);
  assert.equal(getCartTotalMinor(updated.cart), 6900 * 2 + 1200 * 1);
  const removed = removeFromCart(updated.cart, "my-sticker-pack");
  assert.equal(removed.ok, true);
  assert.equal(getCartItemCount(removed.cart), 2);
});

test("shops cart: JSON round-trip is safe and ignores invalid entries", () => {
  let cart = addToCart(createEmptyCart(), "my-cap-classic", 1).cart;
  cart = addToCart(cart, "my-poster-atlantic", 2).cart;
  const raw = serializeCart(cart);
  const parsed = parseCart(raw);
  assert.deepEqual(parsed, cart);
  // corrupt / invalid
  assert.deepEqual(parseCart("not json"), createEmptyCart());
  assert.deepEqual(parseCart(""), createEmptyCart());
  const mixed = JSON.stringify({ version: 1, currency: "ILS", items: [
    { productId: "my-cap-classic", quantity: 1 },
    { productId: "my-cap-classic", quantity: 2 }, // dup
    { productId: "nope", quantity: 1 },
    { productId: "my-poster-atlantic", quantity: -1 },
    { productId: "my-poster-atlantic", quantity: 1.2 }
  ]});
  const cleaned = parseCart(mixed);
  assert.equal(cleaned.items.length, 1);
  assert.equal(cleaned.items[0].productId, "my-cap-classic");
});

test("shops wishlist: toggle and reject unknown products", () => {
  const w0 = { version: 1, productIds: [] };
  const w1 = toggleWishlist(w0, "my-cap-classic");
  assert.equal(w1.ok, true);
  assert.equal(w1.active, true);
  const w2 = toggleWishlist(w1.wishlist, "my-cap-classic");
  assert.equal(w2.ok, true);
  assert.equal(w2.active, false);
  assert.deepEqual(w2.wishlist.productIds, []);
  const bad = toggleWishlist(w0, "unknown-product");
  assert.equal(bad.ok, false);
});

test("commerce adapter: demo lifecycle and integer validation", () => {
  const adapter = createDemoCommerceAdapter({ nowMs: 1700000000000 });
  const contract = getCommerceAdapterContract();
  assert.deepEqual([...contract.methods], ["listProducts", "getInventory", "createCheckoutIntent", "verifyOrderStatus", "refundOrder"]);

  const listed = adapter.listProducts();
  assert.equal(listed.ok, true);
  assert.ok(listed.products.length > 0);

  const inv = adapter.getInventory("my-cap-classic");
  assert.equal(inv.ok, true);
  assert.equal(inv.inventory.isDemo, true);

  const intent = adapter.createCheckoutIntent({
    nowMs: 1700000000000,
    items: [
      { productId: "my-cap-classic", quantity: 2 },
      { productId: "my-sticker-pack", quantity: 1 }
    ]
  });
  assert.equal(intent.ok, true);
  assert.equal(intent.checkoutIntent.isDemo, true);
  assert.equal(intent.checkoutIntent.status, "pending-demo");
  assert.equal(intent.checkoutIntent.totalMinor, 6900 * 2 + 1200 * 1);

  const status = adapter.verifyOrderStatus({ orderId: intent.checkoutIntent.orderId });
  assert.equal(status.ok, true);
  assert.equal(status.order.orderId, intent.checkoutIntent.orderId);

  const refund = adapter.refundOrder({ orderId: intent.checkoutIntent.orderId, amountMinor: 1200, nowMs: 1700000000100 });
  assert.equal(refund.ok, true);
  assert.equal(refund.refund.isDemo, true);
  assert.equal(refund.refund.amountMinor, 1200);
});

test("commerce adapter: rejects negative/NaN/float/PII/forbidden fields", () => {
  const adapter = createDemoCommerceAdapter({ nowMs: 1700000000000 });

  // negative / float / NaN quantity
  for (const badQty of [0, -1, 1.5, NaN, Infinity, "2"]) {
    const res = adapter.createCheckoutIntent({ nowMs: 1, items: [{ productId: "my-cap-classic", quantity: badQty }] });
    assert.equal(res.ok, false);
  }

  // PII / payment fields rejected
  const pii = adapter.createCheckoutIntent({
    nowMs: 1,
    email: "x@example.com",
    items: [{ productId: "my-cap-classic", quantity: 1 }]
  });
  assert.equal(pii.ok, false);
  assert.equal(pii.error, "forbidden-fields");

  const card = adapter.createCheckoutIntent({
    nowMs: 1,
    items: [{ productId: "my-cap-classic", quantity: 1, creditCard: "4111111111111111" }]
  });
  assert.equal(card.ok, false);

  // bad refund
  const intent = adapter.createCheckoutIntent({ nowMs: 1, items: [{ productId: "my-sticker-pack", quantity: 1 }] });
  assert.equal(adapter.refundOrder({ orderId: intent.checkoutIntent.orderId, amountMinor: -1 }).ok, false);
  assert.equal(adapter.refundOrder({ orderId: intent.checkoutIntent.orderId, amountMinor: 1.2 }).ok, false);
  assert.equal(adapter.refundOrder({ orderId: intent.checkoutIntent.orderId, amountMinor: 999999 }).ok, false);
  assert.equal(adapter.refundOrder({ orderId: "nope", amountMinor: 1 }).ok, false);
});
