import { listShopProducts, getProductById, SHOPS_CURRENCY } from "./shops-catalog.js";

export const COMMERCE_ADAPTER_VERSION = 1;
export const COMMERCE_PROVIDER_DEFAULT = "unconfigured";

const FORBIDDEN_FIELDS = new Set([
  "creditCard", "cardNumber", "cvv", "cvc", "pan", "expiry", "expiration",
  "ssn", "socialSecurity", "password", "secret", "email", "phone", "address",
  "fullName", "realName", "birthDate", "dob", "bankAccount", "iban", "swift"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isSafeMinorUnits(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100000000;
}

function isSafeQuantity(value) {
  return Number.isInteger(value) && value >= 1 && value <= 99;
}

function findForbiddenFields(value, path = "input") {
  const found = [];
  if (!isPlainObject(value)) return found;
  for (const [key, inner] of Object.entries(value)) {
    if (FORBIDDEN_FIELDS.has(key)) found.push(`${path}.${key}`);
    if (isPlainObject(inner)) found.push(...findForbiddenFields(inner, `${path}.${key}`));
    if (Array.isArray(inner)) {
      inner.forEach((item, idx) => {
        if (isPlainObject(item)) found.push(...findForbiddenFields(item, `${path}.${key}[${idx}]`));
      });
    }
  }
  return found;
}

function assertNoForbidden(value) {
  const found = findForbiddenFields(value);
  if (found.length > 0) {
    return { ok: false, error: "forbidden-fields", fields: found };
  }
  return { ok: true };
}

function makeId(prefix, counter) {
  return `${prefix}-${String(counter).padStart(6, "0")}`;
}

export function createCommerceAdapter(options = {}) {
  const provider = typeof options.provider === "string" && options.provider ? options.provider : COMMERCE_PROVIDER_DEFAULT;
  const products = listShopProducts(Array.isArray(options.products) ? options.products : []);
  const clockStart = Number.isInteger(options.nowMs) && options.nowMs >= 0 ? options.nowMs : 1700000000000;
  let nowMs = clockStart;
  let orderCounter = 0;
  let refundCounter = 0;
  const orders = new Map();
  const refunds = new Map();

  function now() {
    const value = nowMs;
    nowMs += 1;
    return value;
  }

  function resolveNow(callNowMs) {
    return Number.isInteger(callNowMs) && callNowMs >= 0 ? callNowMs : now();
  }

  function listProducts() {
    return { ok: true, provider, products: listShopProducts(products) };
  }

  function getInventory(productId) {
    if (typeof productId !== "string" || !productId) {
      return { ok: false, error: "invalid-product-id" };
    }
    const product = getProductById(productId, products);
    if (!product) return { ok: false, error: "unknown-product" };
    return {
      ok: true,
      provider,
      inventory: {
        productId: product.id,
        available: product.available === true,
        stock: product.available === true ? 999 : 0
      }
    };
  }

  function createCheckoutIntent(input) {
    if (!isPlainObject(input)) return { ok: false, error: "invalid-input" };
    const forbidden = assertNoForbidden(input);
    if (!forbidden.ok) return forbidden;
    const items = Array.isArray(input.items) ? input.items : null;
    if (!items || items.length === 0) return { ok: false, error: "empty-items" };
    if (items.length > 50) return { ok: false, error: "too-many-items" };
    const normalized = [];
    let totalMinor = 0;
    for (const item of items) {
      if (!isPlainObject(item)) return { ok: false, error: "invalid-item" };
      const forbiddenItem = assertNoForbidden(item);
      if (!forbiddenItem.ok) return forbiddenItem;
      const { productId, quantity } = item;
      if (typeof productId !== "string") return { ok: false, error: "invalid-product-id" };
      if (!isSafeQuantity(quantity)) return { ok: false, error: "invalid-quantity" };
      const product = getProductById(productId, products);
      if (!product) return { ok: false, error: "unknown-product" };
      if (product.available !== true) return { ok: false, error: "product-unavailable" };
      if (!isSafeMinorUnits(product.priceMinor)) return { ok: false, error: "invalid-price" };
      const lineTotal = product.priceMinor * quantity;
      if (!Number.isSafeInteger(lineTotal)) return { ok: false, error: "amount-overflow" };
      totalMinor += lineTotal;
      if (!Number.isSafeInteger(totalMinor) || totalMinor > 100000000) {
        return { ok: false, error: "amount-overflow" };
      }
      normalized.push({ productId, quantity, unitPriceMinor: product.priceMinor, lineTotalMinor: lineTotal });
    }
    orderCounter += 1;
    const orderId = makeId("order-intent", orderCounter);
    const createdAtMs = resolveNow(input.nowMs);
    const order = {
      orderId,
      provider,
      status: "pending",
      currency: SHOPS_CURRENCY,
      totalMinor,
      items: normalized,
      createdAtMs
    };
    orders.set(orderId, order);
    return { ok: true, provider, checkoutIntent: { ...order, items: order.items.map((i) => ({ ...i })) } };
  }

  function verifyOrderStatus(input) {
    const orderId = isPlainObject(input) ? input.orderId : input;
    if (typeof orderId !== "string" || !orderId) return { ok: false, error: "invalid-order-id" };
    const order = orders.get(orderId);
    if (!order) return { ok: false, error: "unknown-order" };
    return { ok: true, provider, order: { ...order, items: order.items.map((i) => ({ ...i })) } };
  }

  function refundOrder(input) {
    if (!isPlainObject(input)) return { ok: false, error: "invalid-input" };
    const forbidden = assertNoForbidden(input);
    if (!forbidden.ok) return forbidden;
    const { orderId, amountMinor } = input;
    if (typeof orderId !== "string" || !orderId) return { ok: false, error: "invalid-order-id" };
    const order = orders.get(orderId);
    if (!order) return { ok: false, error: "unknown-order" };
    if (!isSafeMinorUnits(amountMinor) || amountMinor < 1) return { ok: false, error: "invalid-amount" };
    if (amountMinor > order.totalMinor) return { ok: false, error: "refund-exceeds-total" };
    refundCounter += 1;
    const refundId = makeId("refund", refundCounter);
    const refund = {
      refundId,
      orderId,
      amountMinor,
      currency: SHOPS_CURRENCY,
      status: "refunded",
      createdAtMs: resolveNow(input.nowMs)
    };
    refunds.set(refundId, refund);
    return { ok: true, provider, refund: { ...refund } };
  }

  return Object.freeze({
    provider,
    version: COMMERCE_ADAPTER_VERSION,
    listProducts,
    getInventory,
    createCheckoutIntent,
    verifyOrderStatus,
    refundOrder
  });
}

export const createDemoCommerceAdapter = createCommerceAdapter;

export function getCommerceAdapterContract() {
  return Object.freeze({
    version: COMMERCE_ADAPTER_VERSION,
    methods: Object.freeze(["listProducts", "getInventory", "createCheckoutIntent", "verifyOrderStatus", "refundOrder"]),
    notes: Object.freeze([
      "Provider-agnostic commerce contract; no live merchant backend is configured yet.",
      "Server-side payment provider credentials must never be stored in static client files.",
      "PII and payment-card fields are rejected."
    ])
  });
}
