// Phygital 3D storefront catalog and physical-delivery order-proposal bridge.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or payment access.
// Physical orders are inert purchase proposals in the local practice ledger
// until the player explicitly confirms them through companion-proposals.js.

import {
  MAX_PROPOSAL_QUANTITY,
  MAX_PROPOSAL_UNIT_PRICE,
  MAX_PURCHASE_TOTAL,
  createCompanionProposalForPersona,
  getCompanionProposalPreview
} from "./companion-proposals.js";

export const STOREFRONT_CATALOG_VERSION = 1;
export const STOREFRONT_ORDER_VERSION = 1;
export const MAX_STOREFRONTS = 32;
export const MAX_PRODUCTS_PER_STOREFRONT = 64;
export const MAX_STOREFRONT_DESCRIPTION = 240;
export const MAX_DELIVERY_INSTRUCTIONS = 200;
export const STOREFRONT_DELIVERY_CLASSES = Object.freeze(["letter", "parcel", "freight"]);

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const POSTAL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 -]{2,15}$/;
const WORLD_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

const CATALOG_KEYS = new Set(["version", "storefronts"]);
const STOREFRONT_KEYS = new Set(["storefrontId", "merchantId", "name", "description", "worldRef", "products"]);
const PRODUCT_KEYS = new Set(["productId", "name", "description", "tokenPrice", "currency", "physical"]);
const PHYSICAL_KEYS = new Set(["weightGrams", "deliveryClass", "inStock", "shipsFrom"]);
const ORDER_KEYS = new Set(["storefrontId", "productId", "quantity", "deliveryAddress"]);
const ADDRESS_KEYS = new Set(["recipientName", "line1", "line2", "city", "region", "postalCode", "country", "instructions"]);
const OPTIONAL_ADDRESS_KEYS = new Set(["line2", "region", "instructions"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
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

function isWorldRef(value) {
  if (typeof value !== "string" || !WORLD_REF_PATTERN.test(value)) return false;
  return !value.split("/").includes("..");
}

function validateProduct(product, index, storefrontId, seenProductIds, errors) {
  const label = `catalog.storefronts[${storefrontId}].products[${index}]`;
  if (!isPlainObject(product)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(product, PRODUCT_KEYS, label, errors);
  if (!isId(product.productId)) {
    errors.push(`${label}.productId: expected a kebab-case identifier`);
  } else {
    if (seenProductIds.has(product.productId)) errors.push(`${label}.productId: duplicate product "${product.productId}"`);
    seenProductIds.add(product.productId);
  }
  if (!isBoundedText(product.name, 2, 60)) errors.push(`${label}.name: expected 2-60 printable characters`);
  if (!isBoundedText(product.description, 0, MAX_STOREFRONT_DESCRIPTION)) {
    errors.push(`${label}.description: expected at most ${MAX_STOREFRONT_DESCRIPTION} printable characters`);
  }
  if (!Number.isInteger(product.tokenPrice) || product.tokenPrice < 1 || product.tokenPrice > MAX_PROPOSAL_UNIT_PRICE) {
    errors.push(`${label}.tokenPrice: expected an integer from 1 to ${MAX_PROPOSAL_UNIT_PRICE}`);
  }
  if (product.currency !== "tokens") errors.push(`${label}.currency: expected tokens`);
  if (!isPlainObject(product.physical)) {
    errors.push(`${label}.physical: expected a plain object`);
    return;
  }
  const physicalLabel = `${label}.physical`;
  checkKeys(product.physical, PHYSICAL_KEYS, physicalLabel, errors);
  if (!Number.isInteger(product.physical.weightGrams) || product.physical.weightGrams < 1 || product.physical.weightGrams > 50000) {
    errors.push(`${physicalLabel}.weightGrams: expected an integer from 1 to 50000`);
  }
  if (!STOREFRONT_DELIVERY_CLASSES.includes(product.physical.deliveryClass)) {
    errors.push(`${physicalLabel}.deliveryClass: expected one of ${STOREFRONT_DELIVERY_CLASSES.join(", ")}`);
  }
  if (!Number.isInteger(product.physical.inStock) || product.physical.inStock < 0 || product.physical.inStock > 9999) {
    errors.push(`${physicalLabel}.inStock: expected an integer from 0 to 9999`);
  }
  if (typeof product.physical.shipsFrom !== "string" || !COUNTRY_PATTERN.test(product.physical.shipsFrom)) {
    errors.push(`${physicalLabel}.shipsFrom: expected a two-letter uppercase country code`);
  }
}

export function validateStorefrontCatalog(catalog) {
  const errors = [];
  if (!isPlainObject(catalog)) return ["catalog: expected a plain object"];
  checkKeys(catalog, CATALOG_KEYS, "catalog", errors);
  if (catalog.version !== STOREFRONT_CATALOG_VERSION) {
    errors.push(`catalog.version: expected ${STOREFRONT_CATALOG_VERSION}`);
  }
  if (!Array.isArray(catalog.storefronts)) {
    errors.push("catalog.storefronts: expected an array");
    return errors;
  }
  if (catalog.storefronts.length > MAX_STOREFRONTS) {
    errors.push(`catalog.storefronts: at most ${MAX_STOREFRONTS} storefronts are allowed`);
  }
  const seenStorefrontIds = new Set();
  const seenProductIds = new Set();
  for (let index = 0; index < catalog.storefronts.length; index += 1) {
    const storefront = catalog.storefronts[index];
    const label = `catalog.storefronts[${index}]`;
    if (!isPlainObject(storefront)) {
      errors.push(`${label}: expected a plain object`);
      continue;
    }
    checkKeys(storefront, STOREFRONT_KEYS, label, errors);
    if (!isId(storefront.storefrontId)) {
      errors.push(`${label}.storefrontId: expected a kebab-case identifier`);
    } else {
      if (seenStorefrontIds.has(storefront.storefrontId)) errors.push(`${label}.storefrontId: duplicate storefront "${storefront.storefrontId}"`);
      seenStorefrontIds.add(storefront.storefrontId);
    }
    if (!isId(storefront.merchantId)) errors.push(`${label}.merchantId: expected a kebab-case identifier`);
    if (!isBoundedText(storefront.name, 2, 60)) errors.push(`${label}.name: expected 2-60 printable characters`);
    if (!isBoundedText(storefront.description, 0, MAX_STOREFRONT_DESCRIPTION)) {
      errors.push(`${label}.description: expected at most ${MAX_STOREFRONT_DESCRIPTION} printable characters`);
    }
    if (!isWorldRef(storefront.worldRef)) errors.push(`${label}.worldRef: expected a safe world reference`);
    if (!Array.isArray(storefront.products)) {
      errors.push(`${label}.products: expected an array`);
      continue;
    }
    if (storefront.products.length === 0) errors.push(`${label}.products: expected at least one product`);
    if (storefront.products.length > MAX_PRODUCTS_PER_STOREFRONT) {
      errors.push(`${label}.products: at most ${MAX_PRODUCTS_PER_STOREFRONT} products are allowed`);
    }
    for (let productIndex = 0; productIndex < storefront.products.length; productIndex += 1) {
      validateProduct(storefront.products[productIndex], productIndex, storefront.storefrontId ?? index, seenProductIds, errors);
    }
  }
  return errors;
}

export function validateDeliveryAddress(address) {
  const errors = [];
  if (!isPlainObject(address)) return ["deliveryAddress: expected a plain object"];
  checkKeys(address, ADDRESS_KEYS, "deliveryAddress", errors, OPTIONAL_ADDRESS_KEYS);
  if (!isBoundedText(address.recipientName, 2, 60)) errors.push("deliveryAddress.recipientName: expected 2-60 printable characters");
  if (!isBoundedText(address.line1, 3, 120)) errors.push("deliveryAddress.line1: expected 3-120 printable characters");
  if ("line2" in address && !isBoundedText(address.line2, 0, 120)) errors.push("deliveryAddress.line2: expected at most 120 printable characters");
  if (!isBoundedText(address.city, 2, 60)) errors.push("deliveryAddress.city: expected 2-60 printable characters");
  if ("region" in address && !isBoundedText(address.region, 0, 60)) errors.push("deliveryAddress.region: expected at most 60 printable characters");
  if (typeof address.postalCode !== "string" || !POSTAL_PATTERN.test(address.postalCode)) {
    errors.push("deliveryAddress.postalCode: expected 3-16 postal characters");
  }
  if (typeof address.country !== "string" || !COUNTRY_PATTERN.test(address.country)) {
    errors.push("deliveryAddress.country: expected a two-letter uppercase country code");
  }
  if ("instructions" in address && !isBoundedText(address.instructions, 0, MAX_DELIVERY_INSTRUCTIONS)) {
    errors.push(`deliveryAddress.instructions: expected at most ${MAX_DELIVERY_INSTRUCTIONS} printable characters`);
  }
  return errors;
}

export function getStorefront(catalog, storefrontId) {
  if (!isPlainObject(catalog) || !Array.isArray(catalog.storefronts)) return null;
  const storefront = catalog.storefronts.find(entry => isPlainObject(entry) && entry.storefrontId === storefrontId);
  return storefront ? structuredClone(storefront) : null;
}

export function getStorefrontProduct(catalog, productId) {
  if (!isPlainObject(catalog) || !Array.isArray(catalog.storefronts)) return null;
  for (const storefront of catalog.storefronts) {
    if (!isPlainObject(storefront) || !Array.isArray(storefront.products)) continue;
    const product = storefront.products.find(entry => isPlainObject(entry) && entry.productId === productId);
    if (product) {
      const { products: _products, ...storefrontSummary } = storefront;
      return { storefront: structuredClone(storefrontSummary), product: structuredClone(product) };
    }
  }
  return null;
}

function orderFailure(code, error) {
  return { ok: false, code, error, proposal: null, order: null, preview: null };
}

export function createStorefrontOrderProposal(catalog, orderRequest, options = {}) {
  const catalogErrors = validateStorefrontCatalog(catalog);
  if (catalogErrors.length) return orderFailure("invalid-catalog", catalogErrors[0]);
  if (!isPlainObject(orderRequest)) return orderFailure("invalid-order", "Order request must be a plain object.");
  const orderErrors = [];
  checkKeys(orderRequest, ORDER_KEYS, "order", orderErrors);
  if (!isId(orderRequest.storefrontId)) orderErrors.push("order.storefrontId: expected a kebab-case identifier");
  if (!isId(orderRequest.productId)) orderErrors.push("order.productId: expected a kebab-case identifier");
  if (!Number.isInteger(orderRequest.quantity) || orderRequest.quantity < 1 || orderRequest.quantity > MAX_PROPOSAL_QUANTITY) {
    orderErrors.push(`order.quantity: expected an integer from 1 to ${MAX_PROPOSAL_QUANTITY}`);
  }
  orderErrors.push(...validateDeliveryAddress(orderRequest.deliveryAddress));
  if (orderErrors.length) return orderFailure("invalid-order", orderErrors[0]);

  const storefront = catalog.storefronts.find(entry => entry.storefrontId === orderRequest.storefrontId);
  if (!storefront) return orderFailure("unknown-storefront", `Storefront "${orderRequest.storefrontId}" was not found.`);
  const product = storefront.products.find(entry => entry.productId === orderRequest.productId);
  if (!product) return orderFailure("unknown-product", `Product "${orderRequest.productId}" was not found in that storefront.`);
  if (orderRequest.quantity > product.physical.inStock) {
    return orderFailure("out-of-stock", `Only ${product.physical.inStock} of ${product.name} remain in stock.`);
  }
  const totalTokenCost = orderRequest.quantity * product.tokenPrice;
  if (totalTokenCost > MAX_PURCHASE_TOTAL) {
    return orderFailure("order-too-expensive", `Order total exceeds ${MAX_PURCHASE_TOTAL} tokens.`);
  }

  const config = isPlainObject(options) ? options : {};
  const persona = config.persona;
  let proposal;
  try {
    proposal = createCompanionProposalForPersona(
      persona,
      {
        kind: "purchase",
        itemId: product.productId,
        itemName: product.name,
        quantity: orderRequest.quantity,
        unitPrice: product.tokenPrice,
        currency: "tokens"
      },
      {
        now: Number.isFinite(config.now) ? config.now : Date.now(),
        proposalId: config.proposalId === undefined ? "storefront-order" : config.proposalId
      }
    );
  } catch (error) {
    return orderFailure("proposal-rejected", error?.message || "The companion could not create this order proposal.");
  }

  const order = {
    version: STOREFRONT_ORDER_VERSION,
    storefrontId: storefront.storefrontId,
    merchantId: storefront.merchantId,
    productId: product.productId,
    quantity: orderRequest.quantity,
    unitTokenPrice: product.tokenPrice,
    totalTokenCost,
    deliveryAddress: structuredClone(orderRequest.deliveryAddress),
    physical: structuredClone(product.physical)
  };
  return {
    ok: true,
    code: "proposal-created",
    error: "",
    proposal,
    order,
    preview: getCompanionProposalPreview(proposal, { now: proposal.createdAt })
  };
}

export function parseStorefrontCatalog(raw) {
  const empty = { version: STOREFRONT_CATALOG_VERSION, storefronts: [] };
  if (typeof raw !== "string" || raw.trim() === "") return empty;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return empty;
  }
  if (validateStorefrontCatalog(data).length) return empty;
  return structuredClone(data);
}

export function serializeStorefrontCatalog(catalog) {
  const errors = validateStorefrontCatalog(catalog);
  if (errors.length) throw new Error(`Invalid storefront catalog: ${errors.join("; ")}`);
  return JSON.stringify(catalog);
}

export function describeStorefrontCatalog(catalog) {
  const errors = validateStorefrontCatalog(catalog);
  if (errors.length) return `Storefront catalog unavailable: ${errors[0]}`;
  const productCount = catalog.storefronts.reduce((total, storefront) => total + storefront.products.length, 0);
  const inStock = catalog.storefronts.reduce(
    (total, storefront) => total + storefront.products.reduce((sum, product) => sum + product.physical.inStock, 0),
    0
  );
  return `Storefront catalog: ${catalog.storefronts.length} storefront(s), ${productCount} product(s), ${inStock} unit(s) in stock.`;
}
