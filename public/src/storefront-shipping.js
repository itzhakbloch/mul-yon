// Storefront merchant inventory and shipping-quote calculator.
// Pure and platform-neutral: no DOM, WebGL, storage, network, or payment access.
// Quotes validate a storefront catalog's stock, aggregate a basket, select the
// cheapest eligible merchant shipping service for the destination zone, and
// compute a deterministic business-day delivery window in UTC.

import {
  STOREFRONT_DELIVERY_CLASSES,
  validateDeliveryAddress,
  validateStorefrontCatalog
} from "./storefront.js";

export const SHIPPING_POLICY_VERSION = 1;
export const SHIPPING_QUOTE_VERSION = 1;
export const MAX_SHIPPING_ZONES = 16;
export const MAX_SERVICES_PER_ZONE = 8;
export const MAX_COUNTRIES_PER_ZONE = 64;
export const MAX_SHIPPING_ITEMS = 20;
export const MAX_SHIPPING_ITEM_QUANTITY = 99;
export const MAX_SHIPPING_TOKEN_PRICE = 100000;
export const MAX_SHIPPING_TOTAL_TOKENS = 1000000;
export const MAX_SHIPPING_WEIGHT_GRAMS = 100000;
export const MAX_HANDLING_DAYS = 10;
export const MAX_TRANSIT_DAYS = 90;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const DAY_MS = 86400000;

const POLICY_KEYS = new Set([
  "version",
  "merchantId",
  "handlingDays",
  "dispatchCutoffHourUtc",
  "freeShippingThresholdTokens",
  "zones"
]);
const ZONE_KEYS = new Set(["zoneId", "countries", "services"]);
const SERVICE_KEYS = new Set([
  "serviceId",
  "name",
  "deliveryClasses",
  "baseTokenPrice",
  "perStepTokenPrice",
  "weightStepGrams",
  "maxWeightGrams",
  "transitMinDays",
  "transitMaxDays"
]);
const REQUEST_KEYS = new Set(["storefrontId", "items", "deliveryAddress"]);
const ITEM_KEYS = new Set(["productId", "quantity"]);
const OPTION_KEYS = new Set(["now", "serviceId"]);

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

function validateShippingService(service, label, seenServiceIds, errors) {
  if (!isPlainObject(service)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(service, SERVICE_KEYS, label, errors);
  if (!isId(service.serviceId)) {
    errors.push(`${label}.serviceId: expected a kebab-case identifier`);
  } else {
    if (seenServiceIds.has(service.serviceId)) errors.push(`${label}.serviceId: duplicate service "${service.serviceId}"`);
    seenServiceIds.add(service.serviceId);
  }
  if (!isBoundedText(service.name, 2, 60)) errors.push(`${label}.name: expected 2-60 printable characters`);

  if (!Array.isArray(service.deliveryClasses)) {
    errors.push(`${label}.deliveryClasses: expected an array`);
  } else {
    if (service.deliveryClasses.length === 0) errors.push(`${label}.deliveryClasses: expected at least one class`);
    if (service.deliveryClasses.length > STOREFRONT_DELIVERY_CLASSES.length) {
      errors.push(`${label}.deliveryClasses: at most ${STOREFRONT_DELIVERY_CLASSES.length} classes are allowed`);
    }
    const seenClasses = new Set();
    for (const deliveryClass of service.deliveryClasses) {
      if (!STOREFRONT_DELIVERY_CLASSES.includes(deliveryClass)) {
        errors.push(`${label}.deliveryClasses: expected one of ${STOREFRONT_DELIVERY_CLASSES.join(", ")}`);
      } else if (seenClasses.has(deliveryClass)) {
        errors.push(`${label}.deliveryClasses: duplicate class "${deliveryClass}"`);
      }
      seenClasses.add(deliveryClass);
    }
  }

  const baseValid =
    Number.isInteger(service.baseTokenPrice) &&
    service.baseTokenPrice >= 1 &&
    service.baseTokenPrice <= MAX_SHIPPING_TOKEN_PRICE;
  if (!baseValid) errors.push(`${label}.baseTokenPrice: expected an integer from 1 to ${MAX_SHIPPING_TOKEN_PRICE}`);
  const perStepValid =
    Number.isInteger(service.perStepTokenPrice) &&
    service.perStepTokenPrice >= 0 &&
    service.perStepTokenPrice <= MAX_SHIPPING_TOKEN_PRICE;
  if (!perStepValid) errors.push(`${label}.perStepTokenPrice: expected an integer from 0 to ${MAX_SHIPPING_TOKEN_PRICE}`);
  const stepValid = Number.isInteger(service.weightStepGrams) && service.weightStepGrams >= 1 && service.weightStepGrams <= 50000;
  if (!stepValid) errors.push(`${label}.weightStepGrams: expected an integer from 1 to 50000`);
  const maxWeightValid =
    Number.isInteger(service.maxWeightGrams) &&
    service.maxWeightGrams >= 1 &&
    service.maxWeightGrams <= MAX_SHIPPING_WEIGHT_GRAMS;
  if (!maxWeightValid) errors.push(`${label}.maxWeightGrams: expected an integer from 1 to ${MAX_SHIPPING_WEIGHT_GRAMS}`);
  const minDaysValid = Number.isInteger(service.transitMinDays) && service.transitMinDays >= 1 && service.transitMinDays <= MAX_TRANSIT_DAYS;
  if (!minDaysValid) errors.push(`${label}.transitMinDays: expected an integer from 1 to ${MAX_TRANSIT_DAYS}`);
  const maxDaysValid = Number.isInteger(service.transitMaxDays) && service.transitMaxDays >= 1 && service.transitMaxDays <= MAX_TRANSIT_DAYS;
  if (!maxDaysValid) errors.push(`${label}.transitMaxDays: expected an integer from 1 to ${MAX_TRANSIT_DAYS}`);
  if (minDaysValid && maxDaysValid && service.transitMaxDays < service.transitMinDays) {
    errors.push(`${label}.transitMaxDays: expected at least transitMinDays`);
  }
  if (baseValid && perStepValid && stepValid && maxWeightValid) {
    const worstCaseSteps = Math.max(1, Math.ceil(service.maxWeightGrams / service.weightStepGrams));
    const worstCasePrice = service.baseTokenPrice + (worstCaseSteps - 1) * service.perStepTokenPrice;
    if (worstCasePrice > MAX_SHIPPING_TOKEN_PRICE) {
      errors.push(`${label}: worst-case price ${worstCasePrice} exceeds ${MAX_SHIPPING_TOKEN_PRICE} tokens`);
    }
  }
}

function validateShippingZone(zone, index, seen, errors) {
  const label = `policy.zones[${index}]`;
  if (!isPlainObject(zone)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(zone, ZONE_KEYS, label, errors);
  if (!isId(zone.zoneId)) {
    errors.push(`${label}.zoneId: expected a kebab-case identifier`);
  } else {
    if (seen.zoneIds.has(zone.zoneId)) errors.push(`${label}.zoneId: duplicate zone "${zone.zoneId}"`);
    seen.zoneIds.add(zone.zoneId);
  }

  if (!Array.isArray(zone.countries)) {
    errors.push(`${label}.countries: expected an array`);
  } else {
    if (zone.countries.length === 0) errors.push(`${label}.countries: expected at least one country`);
    if (zone.countries.length > MAX_COUNTRIES_PER_ZONE) {
      errors.push(`${label}.countries: at most ${MAX_COUNTRIES_PER_ZONE} countries are allowed`);
    }
    const localCountries = new Set();
    for (const country of zone.countries) {
      if (typeof country !== "string" || !COUNTRY_PATTERN.test(country)) {
        errors.push(`${label}.countries: expected two-letter uppercase country codes`);
        continue;
      }
      if (localCountries.has(country)) errors.push(`${label}.countries: duplicate country "${country}"`);
      localCountries.add(country);
      if (seen.countries.has(country)) errors.push(`${label}.countries: country "${country}" already belongs to another zone`);
      seen.countries.add(country);
    }
  }

  if (!Array.isArray(zone.services)) {
    errors.push(`${label}.services: expected an array`);
    return;
  }
  if (zone.services.length === 0) errors.push(`${label}.services: expected at least one service`);
  if (zone.services.length > MAX_SERVICES_PER_ZONE) {
    errors.push(`${label}.services: at most ${MAX_SERVICES_PER_ZONE} services are allowed`);
  }
  for (let serviceIndex = 0; serviceIndex < zone.services.length; serviceIndex += 1) {
    validateShippingService(zone.services[serviceIndex], `${label}.services[${serviceIndex}]`, seen.serviceIds, errors);
  }
}

export function validateShippingPolicy(policy) {
  const errors = [];
  if (!isPlainObject(policy)) return ["policy: expected a plain object"];
  checkKeys(policy, POLICY_KEYS, "policy", errors);
  if (policy.version !== SHIPPING_POLICY_VERSION) {
    errors.push(`policy.version: expected ${SHIPPING_POLICY_VERSION}`);
  }
  if (!isId(policy.merchantId)) errors.push("policy.merchantId: expected a kebab-case identifier");
  if (!Number.isInteger(policy.handlingDays) || policy.handlingDays < 0 || policy.handlingDays > MAX_HANDLING_DAYS) {
    errors.push(`policy.handlingDays: expected an integer from 0 to ${MAX_HANDLING_DAYS}`);
  }
  if (!Number.isInteger(policy.dispatchCutoffHourUtc) || policy.dispatchCutoffHourUtc < 0 || policy.dispatchCutoffHourUtc > 23) {
    errors.push("policy.dispatchCutoffHourUtc: expected an integer from 0 to 23");
  }
  if (
    !Number.isInteger(policy.freeShippingThresholdTokens) ||
    policy.freeShippingThresholdTokens < 0 ||
    policy.freeShippingThresholdTokens > MAX_SHIPPING_TOTAL_TOKENS
  ) {
    errors.push(`policy.freeShippingThresholdTokens: expected an integer from 0 to ${MAX_SHIPPING_TOTAL_TOKENS}`);
  }
  if (!Array.isArray(policy.zones)) {
    errors.push("policy.zones: expected an array");
    return errors;
  }
  if (policy.zones.length === 0) errors.push("policy.zones: expected at least one zone");
  if (policy.zones.length > MAX_SHIPPING_ZONES) errors.push(`policy.zones: at most ${MAX_SHIPPING_ZONES} zones are allowed`);
  const seen = { zoneIds: new Set(), countries: new Set(), serviceIds: new Set() };
  for (let index = 0; index < policy.zones.length; index += 1) {
    validateShippingZone(policy.zones[index], index, seen, errors);
  }
  return errors;
}

export function parseShippingPolicy(raw) {
  if (typeof raw !== "string") return { ok: false, policy: null, errors: ["policy: expected JSON text"] };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, policy: null, errors: ["policy: invalid JSON"] };
  }
  const errors = validateShippingPolicy(data);
  if (errors.length) return { ok: false, policy: null, errors };
  return { ok: true, policy: structuredClone(data), errors: [] };
}

export function serializeShippingPolicy(policy) {
  const errors = validateShippingPolicy(policy);
  if (errors.length) throw new Error(`Invalid shipping policy: ${errors.join("; ")}`);
  return JSON.stringify(policy);
}

export function describeShippingPolicy(policy) {
  const errors = validateShippingPolicy(policy);
  if (errors.length) return `Shipping policy unavailable: ${errors[0]}`;
  const serviceCount = policy.zones.reduce((total, zone) => total + zone.services.length, 0);
  const countryCount = policy.zones.reduce((total, zone) => total + zone.countries.length, 0);
  return `Shipping policy for ${policy.merchantId}: ${policy.zones.length} zone(s), ${countryCount} country/countries, ${serviceCount} service(s).`;
}

function calculateServicePrice(service, totalWeightGrams) {
  const steps = Math.max(1, Math.ceil(totalWeightGrams / service.weightStepGrams));
  return service.baseTokenPrice + (steps - 1) * service.perStepTokenPrice;
}

function startOfUtcDay(timestamp) {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function isBusinessDay(timestamp) {
  const day = new Date(timestamp).getUTCDay();
  return day !== 0 && day !== 6;
}

function addBusinessDays(timestamp, days) {
  let cursor = timestamp;
  let remaining = days;
  while (remaining > 0) {
    cursor += DAY_MS;
    if (isBusinessDay(cursor)) remaining -= 1;
  }
  return cursor;
}

function formatUtcDate(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function computeShippingDeliveryWindow(now, cutoffHourUtc, handlingDays, transitMinDays, transitMaxDays) {
  if (
    !Number.isFinite(now) ||
    now < 0 ||
    !Number.isInteger(cutoffHourUtc) ||
    cutoffHourUtc < 0 ||
    cutoffHourUtc > 23 ||
    !Number.isInteger(handlingDays) ||
    handlingDays < 0 ||
    !Number.isInteger(transitMinDays) ||
    transitMinDays < 1 ||
    !Number.isInteger(transitMaxDays) ||
    transitMaxDays < transitMinDays
  ) {
    return null;
  }
  let dispatch = startOfUtcDay(now);
  if (new Date(now).getUTCHours() >= cutoffHourUtc) dispatch += DAY_MS;
  while (!isBusinessDay(dispatch)) dispatch += DAY_MS;
  return {
    dispatchDate: formatUtcDate(dispatch),
    earliestDeliveryDate: formatUtcDate(addBusinessDays(dispatch, handlingDays + transitMinDays)),
    latestDeliveryDate: formatUtcDate(addBusinessDays(dispatch, handlingDays + transitMaxDays))
  };
}

function quoteFailure(code, error) {
  return { ok: false, code, error, quote: null };
}

export function createShippingQuote(catalog, policy, request, options = {}) {
  const catalogErrors = validateStorefrontCatalog(catalog);
  if (catalogErrors.length) return quoteFailure("invalid-catalog", catalogErrors[0]);
  const policyErrors = validateShippingPolicy(policy);
  if (policyErrors.length) return quoteFailure("invalid-policy", policyErrors[0]);
  if (!isPlainObject(options)) return quoteFailure("invalid-options", "Options must be a plain object.");
  const optionErrors = [];
  checkKeys(options, OPTION_KEYS, "options", optionErrors, OPTION_KEYS);
  if ("now" in options && (!Number.isFinite(options.now) || options.now < 0)) {
    optionErrors.push("options.now: expected a non-negative timestamp");
  }
  if ("serviceId" in options && !isId(options.serviceId)) {
    optionErrors.push("options.serviceId: expected a kebab-case identifier");
  }
  if (optionErrors.length) return quoteFailure("invalid-options", optionErrors[0]);

  if (!isPlainObject(request)) return quoteFailure("invalid-request", "Quote request must be a plain object.");
  const requestErrors = [];
  checkKeys(request, REQUEST_KEYS, "request", requestErrors);
  if (!isId(request.storefrontId)) requestErrors.push("request.storefrontId: expected a kebab-case identifier");
  if (!Array.isArray(request.items)) {
    requestErrors.push("request.items: expected an array");
  } else {
    if (request.items.length === 0) requestErrors.push("request.items: expected at least one item");
    if (request.items.length > MAX_SHIPPING_ITEMS) requestErrors.push(`request.items: at most ${MAX_SHIPPING_ITEMS} items are allowed`);
    for (let index = 0; index < request.items.length; index += 1) {
      const item = request.items[index];
      const label = `request.items[${index}]`;
      if (!isPlainObject(item)) {
        requestErrors.push(`${label}: expected a plain object`);
        continue;
      }
      checkKeys(item, ITEM_KEYS, label, requestErrors);
      if (!isId(item.productId)) requestErrors.push(`${label}.productId: expected a kebab-case identifier`);
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_SHIPPING_ITEM_QUANTITY) {
        requestErrors.push(`${label}.quantity: expected an integer from 1 to ${MAX_SHIPPING_ITEM_QUANTITY}`);
      }
    }
  }
  requestErrors.push(...validateDeliveryAddress(request.deliveryAddress));
  if (requestErrors.length) return quoteFailure("invalid-request", requestErrors[0]);

  const storefront = catalog.storefronts.find(entry => entry.storefrontId === request.storefrontId);
  if (!storefront) return quoteFailure("unknown-storefront", `Storefront "${request.storefrontId}" was not found.`);
  if (storefront.merchantId !== policy.merchantId) {
    return quoteFailure("merchant-mismatch", `Shipping policy belongs to merchant "${policy.merchantId}", not "${storefront.merchantId}".`);
  }

  const quantities = new Map();
  for (const item of request.items) {
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity);
  }
  const lines = [];
  for (const productId of [...quantities.keys()].sort()) {
    const quantity = quantities.get(productId);
    const product = storefront.products.find(entry => entry.productId === productId);
    if (!product) return quoteFailure("unknown-product", `Product "${productId}" was not found in that storefront.`);
    if (quantity > product.physical.inStock) {
      return quoteFailure("out-of-stock", `Only ${product.physical.inStock} of ${product.name} remain in stock.`);
    }
    lines.push({ product, quantity });
  }

  const itemCount = lines.reduce((total, line) => total + line.quantity, 0);
  const totalWeightGrams = lines.reduce((total, line) => total + line.quantity * line.product.physical.weightGrams, 0);
  const subtotalTokens = lines.reduce((total, line) => total + line.quantity * line.product.tokenPrice, 0);
  if (subtotalTokens > MAX_SHIPPING_TOTAL_TOKENS) {
    return quoteFailure("order-too-expensive", `Order subtotal exceeds ${MAX_SHIPPING_TOTAL_TOKENS} tokens.`);
  }
  const deliveryClasses = STOREFRONT_DELIVERY_CLASSES.filter(deliveryClass =>
    lines.some(line => line.product.physical.deliveryClass === deliveryClass)
  );

  const destinationCountry = request.deliveryAddress.country;
  const zone = policy.zones.find(entry => entry.countries.includes(destinationCountry));
  if (!zone) return quoteFailure("unsupported-destination", `No shipping zone covers ${destinationCountry}.`);

  const classServices = zone.services.filter(service =>
    deliveryClasses.every(deliveryClass => service.deliveryClasses.includes(deliveryClass))
  );
  if (classServices.length === 0) {
    return quoteFailure("unsupported-delivery-class", `No service in ${zone.zoneId} supports ${deliveryClasses.join(", ")}.`);
  }
  const weightServices = classServices.filter(service => totalWeightGrams <= service.maxWeightGrams);
  if (weightServices.length === 0) {
    return quoteFailure("over-weight", `The ${totalWeightGrams} g basket exceeds every eligible service limit in ${zone.zoneId}.`);
  }

  let service;
  if ("serviceId" in options) {
    service = zone.services.find(entry => entry.serviceId === options.serviceId);
    if (!service) return quoteFailure("unknown-service", `Service "${options.serviceId}" was not found in ${zone.zoneId}.`);
    if (!classServices.includes(service)) {
      return quoteFailure("unsupported-delivery-class", `Service "${service.serviceId}" does not support ${deliveryClasses.join(", ")}.`);
    }
    if (!weightServices.includes(service)) {
      return quoteFailure("over-weight", `The ${totalWeightGrams} g basket exceeds the ${service.maxWeightGrams} g limit of ${service.serviceId}.`);
    }
  } else {
    service = weightServices.reduce((best, candidate) => {
      const bestPrice = calculateServicePrice(best, totalWeightGrams);
      const candidatePrice = calculateServicePrice(candidate, totalWeightGrams);
      if (candidatePrice < bestPrice) return candidate;
      if (candidatePrice === bestPrice && candidate.serviceId < best.serviceId) return candidate;
      return best;
    });
  }

  const baseShippingTokens = calculateServicePrice(service, totalWeightGrams);
  const freeShippingApplied =
    policy.freeShippingThresholdTokens > 0 && subtotalTokens >= policy.freeShippingThresholdTokens;
  const shippingTokens = freeShippingApplied ? 0 : baseShippingTokens;
  const totalTokens = subtotalTokens + shippingTokens;
  const now = "now" in options ? options.now : Date.now();
  const window = computeShippingDeliveryWindow(
    now,
    policy.dispatchCutoffHourUtc,
    policy.handlingDays,
    service.transitMinDays,
    service.transitMaxDays
  );

  const quote = {
    version: SHIPPING_QUOTE_VERSION,
    storefrontId: storefront.storefrontId,
    merchantId: storefront.merchantId,
    zoneId: zone.zoneId,
    serviceId: service.serviceId,
    serviceName: service.name,
    destinationCountry,
    deliveryClasses,
    itemCount,
    totalWeightGrams,
    subtotalTokens,
    shippingTokens,
    totalTokens,
    freeShippingApplied,
    dispatchDate: window.dispatchDate,
    earliestDeliveryDate: window.earliestDeliveryDate,
    latestDeliveryDate: window.latestDeliveryDate,
    items: lines.map(({ product, quantity }) => ({
      productId: product.productId,
      name: product.name,
      quantity,
      deliveryClass: product.physical.deliveryClass,
      unitTokenPrice: product.tokenPrice,
      lineTokenCost: quantity * product.tokenPrice,
      weightGrams: quantity * product.physical.weightGrams
    }))
  };
  return { ok: true, code: "quote-ready", error: "", quote };
}

export function describeShippingQuote(quote) {
  if (!isPlainObject(quote) || quote.version !== SHIPPING_QUOTE_VERSION) return "Shipping quote unavailable.";
  const shipping = quote.freeShippingApplied ? "free shipping" : `${quote.shippingTokens} token(s) shipping`;
  return `Shipping quote: ${quote.itemCount} item(s), ${quote.totalWeightGrams} g via ${quote.serviceName} to ${quote.destinationCountry}; ${shipping}, ${quote.totalTokens} token(s) total; delivery ${quote.earliestDeliveryDate} to ${quote.latestDeliveryDate}.`;
}
