export const SHOPS_CATALOG_VERSION = 1;
export const SHOPS_CURRENCY = "ILS";
export const SHOPS_MAX_QUANTITY = 99;
export const SHOPS_MAX_CART_ITEMS = 50;

export const SHOP_CATEGORIES = Object.freeze(["all", "apparel", "art", "souvenirs", "digital"]);

const DEMO_PRODUCTS = Object.freeze([
  Object.freeze({
    id: "my-cap-classic",
    titleHe: "כובע מול-יון קלאסי",
    titleEn: "Mul-Yon Classic Cap",
    category: "apparel",
    priceMinor: 6900,
    currency: SHOPS_CURRENCY,
    available: true,
    isDemo: true,
    tags: Object.freeze(["hat", "classic"]),
    imageKey: "cap"
  }),
  Object.freeze({
    id: "my-tee-brooklyn",
    titleHe: "חולצת ברוקלין 1980s",
    titleEn: "Brooklyn 1980s Tee",
    category: "apparel",
    priceMinor: 8900,
    currency: SHOPS_CURRENCY,
    available: true,
    isDemo: true,
    tags: Object.freeze(["shirt", "brooklyn"]),
    imageKey: "tee"
  }),
  Object.freeze({
    id: "my-poster-atlantic",
    titleHe: "פוסטר אטלנטיק אווניו",
    titleEn: "Atlantic Avenue Poster",
    category: "art",
    priceMinor: 3500,
    currency: SHOPS_CURRENCY,
    available: true,
    isDemo: true,
    tags: Object.freeze(["poster", "atlantic-ave"]),
    imageKey: "poster"
  }),
  Object.freeze({
    id: "my-sticker-pack",
    titleHe: "חבילת מדבקות שכונה",
    titleEn: "Neighborhood Sticker Pack",
    category: "souvenirs",
    priceMinor: 1200,
    currency: SHOPS_CURRENCY,
    available: true,
    isDemo: true,
    tags: Object.freeze(["stickers"]),
    imageKey: "stickers"
  }),
  Object.freeze({
    id: "my-map-print-greenpoint",
    titleHe: "הדפס מפת גרינפוינט",
    titleEn: "Greenpoint Map Print",
    category: "art",
    priceMinor: 4200,
    currency: SHOPS_CURRENCY,
    available: true,
    isDemo: true,
    tags: Object.freeze(["map", "greenpoint"]),
    imageKey: "map"
  }),
  Object.freeze({
    id: "my-digital-postcard",
    titleHe: "גלויה דיגיטלית (דמו)",
    titleEn: "Digital Postcard (Demo)",
    category: "digital",
    priceMinor: 0,
    currency: SHOPS_CURRENCY,
    available: true,
    isDemo: true,
    tags: Object.freeze(["digital", "postcard"]),
    imageKey: "postcard"
  })
]);

const FORBIDDEN_PRODUCT_FIELDS = new Set([
  "creditCard", "cardNumber", "cvv", "cvc", "pan", "expiry", "expiration",
  "ssn", "socialSecurity", "password", "secret", "email", "phone", "address",
  "fullName", "realName", "birthDate", "dob"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isSafeMinorUnits(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100000000;
}

function isSafeQuantity(value) {
  return Number.isInteger(value) && value >= 0 && value <= SHOPS_MAX_QUANTITY;
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function listDemoProducts() {
  return DEMO_PRODUCTS.map((p) => ({ ...p, tags: [...p.tags] }));
}

export function getProductById(productId) {
  if (typeof productId !== "string") return null;
  const found = DEMO_PRODUCTS.find((p) => p.id === productId);
  return found ? { ...found, tags: [...found.tags] } : null;
}

export function validateProduct(product) {
  const errors = [];
  if (!isPlainObject(product)) return ["product: expected plain object"];
  for (const key of Object.keys(product)) {
    if (FORBIDDEN_PRODUCT_FIELDS.has(key)) errors.push(`product.${key}: forbidden field`);
  }
  if (typeof product.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.id)) {
    errors.push("product.id: invalid");
  }
  if (typeof product.titleHe !== "string" || !product.titleHe.trim()) errors.push("product.titleHe: required");
  if (typeof product.titleEn !== "string" || !product.titleEn.trim()) errors.push("product.titleEn: required");
  if (!SHOP_CATEGORIES.includes(product.category) || product.category === "all") errors.push("product.category: invalid");
  if (!isSafeMinorUnits(product.priceMinor)) errors.push("product.priceMinor: must be safe integer minor units");
  if (product.currency !== SHOPS_CURRENCY) errors.push("product.currency: unsupported");
  if (typeof product.available !== "boolean") errors.push("product.available: boolean required");
  if (product.isDemo !== true) errors.push("product.isDemo: demo catalog must be explicitly flagged");
  return errors;
}

export function validateCatalog(products = DEMO_PRODUCTS) {
  const errors = [];
  if (!Array.isArray(products)) return ["catalog: expected array"];
  const seen = new Set();
  for (let i = 0; i < products.length; i += 1) {
    const p = products[i];
    for (const err of validateProduct(p)) errors.push(`catalog[${i}]: ${err}`);
    if (isPlainObject(p) && typeof p.id === "string") {
      if (seen.has(p.id)) errors.push(`catalog[${i}].id: duplicate ${p.id}`);
      seen.add(p.id);
    }
  }
  return errors;
}

export function filterProducts(products, query = {}) {
  const list = Array.isArray(products) ? products : listDemoProducts();
  const q = normalizeText(query.text);
  const category = typeof query.category === "string" ? query.category : "all";
  const availableOnly = query.availableOnly === true;
  const priceBand = typeof query.priceBand === "string" ? query.priceBand : "all";
  return list.filter((p) => {
    if (!isPlainObject(p)) return false;
    if (category && category !== "all" && p.category !== category) return false;
    if (availableOnly && p.available !== true) return false;
    if (priceBand === "free" && p.priceMinor !== 0) return false;
    if (priceBand === "low" && !(p.priceMinor > 0 && p.priceMinor <= 5000)) return false;
    if (priceBand === "mid" && !(p.priceMinor > 5000 && p.priceMinor <= 15000)) return false;
    if (priceBand === "high" && !(p.priceMinor > 15000)) return false;
    if (q) {
      const hay = [
        p.id, p.titleHe, p.titleEn, p.category,
        ...(Array.isArray(p.tags) ? p.tags : [])
      ].map(normalizeText).join(" ");
      if (!hay.includes(q)) return false;
    }
    return true;
  }).map((p) => ({ ...p, tags: Array.isArray(p.tags) ? [...p.tags] : [] }));
}

export function createEmptyCart() {
  return Object.freeze({ version: 1, currency: SHOPS_CURRENCY, items: Object.freeze([]) });
}

function cloneCart(cart) {
  const base = isPlainObject(cart) ? cart : createEmptyCart();
  const items = Array.isArray(base.items) ? base.items.map((it) => ({ productId: it.productId, quantity: it.quantity })) : [];
  return { version: 1, currency: SHOPS_CURRENCY, items };
}

export function getCartItemCount(cart) {
  const base = isPlainObject(cart) && Array.isArray(cart.items) ? cart.items : [];
  let total = 0;
  for (const item of base) {
    if (isPlainObject(item) && isSafeQuantity(item.quantity)) total += item.quantity;
  }
  return total;
}

export function getCartTotalMinor(cart, products = DEMO_PRODUCTS) {
  const base = isPlainObject(cart) && Array.isArray(cart.items) ? cart.items : [];
  let total = 0;
  for (const item of base) {
    if (!isPlainObject(item)) continue;
    const product = (Array.isArray(products) ? products : []).find((p) => p && p.id === item.productId);
    if (!product || !isSafeMinorUnits(product.priceMinor) || !isSafeQuantity(item.quantity)) continue;
    // integer minor-units math only
    total += product.priceMinor * item.quantity;
    if (!Number.isSafeInteger(total) || total > 100000000) return 100000000;
  }
  return total;
}

export function addToCart(cart, productId, quantity = 1) {
  if (typeof productId !== "string" || !getProductById(productId)) {
    return { ok: false, error: "unknown-product", cart: cloneCart(cart) };
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > SHOPS_MAX_QUANTITY) {
    return { ok: false, error: "invalid-quantity", cart: cloneCart(cart) };
  }
  const next = cloneCart(cart);
  const existing = next.items.find((it) => it.productId === productId);
  if (existing) {
    const newQty = existing.quantity + quantity;
    if (newQty > SHOPS_MAX_QUANTITY) return { ok: false, error: "quantity-limit", cart: next };
    existing.quantity = newQty;
  } else {
    if (next.items.length >= SHOPS_MAX_CART_ITEMS) return { ok: false, error: "cart-limit", cart: next };
    next.items.push({ productId, quantity });
  }
  return { ok: true, error: null, cart: next };
}

export function updateCartQuantity(cart, productId, quantity) {
  if (typeof productId !== "string") return { ok: false, error: "invalid-product", cart: cloneCart(cart) };
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > SHOPS_MAX_QUANTITY) {
    return { ok: false, error: "invalid-quantity", cart: cloneCart(cart) };
  }
  const next = cloneCart(cart);
  const idx = next.items.findIndex((it) => it.productId === productId);
  if (idx < 0) return { ok: false, error: "not-in-cart", cart: next };
  if (quantity === 0) {
    next.items.splice(idx, 1);
  } else {
    next.items[idx].quantity = quantity;
  }
  return { ok: true, error: null, cart: next };
}

export function removeFromCart(cart, productId) {
  return updateCartQuantity(cart, productId, 0);
}

export function clearCart() {
  return cloneCart(createEmptyCart());
}

export function createEmptyWishlist() {
  return Object.freeze({ version: 1, productIds: Object.freeze([]) });
}

export function toggleWishlist(wishlist, productId) {
  if (typeof productId !== "string" || !getProductById(productId)) {
    const base = isPlainObject(wishlist) && Array.isArray(wishlist.productIds) ? wishlist.productIds : [];
    return { ok: false, error: "unknown-product", wishlist: { version: 1, productIds: [...base] } };
  }
  const base = isPlainObject(wishlist) && Array.isArray(wishlist.productIds) ? wishlist.productIds : [];
  const set = new Set(base.filter((id) => typeof id === "string"));
  let active;
  if (set.has(productId)) { set.delete(productId); active = false; }
  else { set.add(productId); active = true; }
  return { ok: true, error: null, active, wishlist: { version: 1, productIds: [...set].sort() } };
}

export function serializeCart(cart) {
  return JSON.stringify(cloneCart(cart));
}

export function parseCart(raw) {
  if (typeof raw !== "string" || !raw.trim()) return cloneCart(createEmptyCart());
  try {
    const data = JSON.parse(raw);
    if (!isPlainObject(data) || !Array.isArray(data.items)) return cloneCart(createEmptyCart());
    const next = createEmptyCart();
    const cart = { version: 1, currency: SHOPS_CURRENCY, items: [] };
    for (const item of data.items) {
      if (!isPlainObject(item) || typeof item.productId !== "string") continue;
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > SHOPS_MAX_QUANTITY) continue;
      if (!getProductById(item.productId)) continue;
      if (cart.items.find((x) => x.productId === item.productId)) continue;
      cart.items.push({ productId: item.productId, quantity: item.quantity });
      if (cart.items.length >= SHOPS_MAX_CART_ITEMS) break;
    }
    return cart;
  } catch {
    return cloneCart(createEmptyCart());
  }
}
