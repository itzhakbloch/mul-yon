import assert from "node:assert/strict";
import {
  MAX_SHIPPING_ITEMS,
  SHIPPING_POLICY_VERSION,
  SHIPPING_QUOTE_VERSION,
  computeShippingDeliveryWindow,
  createShippingQuote,
  describeShippingPolicy,
  describeShippingQuote,
  parseShippingPolicy,
  serializeShippingPolicy,
  validateShippingPolicy
} from "../public/src/storefront-shipping.js";

const clone = value => structuredClone(value);

const catalog = {
  version: 1,
  storefronts: [
    {
      storefrontId: "atlantic-books",
      merchantId: "merchant-atlantic",
      name: "Atlantic Books & Curios",
      description: "Walk-in 1984 Brooklyn bookshop.",
      worldRef: "era:1980s:nyc:brooklyn:atlantic-ave",
      products: [
        {
          productId: "brooklyn-notebook",
          name: "Brooklyn Notebook",
          description: "Cloth-bound notebook.",
          tokenPrice: 4,
          currency: "tokens",
          physical: { weightGrams: 320, deliveryClass: "parcel", inStock: 24, shipsFrom: "US" }
        },
        {
          productId: "enamel-pin",
          name: "Enamel Pin",
          description: "Rights-cleared skyline pin.",
          tokenPrice: 2,
          currency: "tokens",
          physical: { weightGrams: 20, deliveryClass: "letter", inStock: 2, shipsFrom: "US" }
        },
        {
          productId: "cast-iron-skillet",
          name: "Cast Iron Skillet",
          description: "Heirloom kitchen iron.",
          tokenPrice: 12,
          currency: "tokens",
          physical: { weightGrams: 2200, deliveryClass: "freight", inStock: 5, shipsFrom: "US" }
        },
        {
          productId: "postcard-set",
          name: "Postcard Set",
          description: "",
          tokenPrice: 3,
          currency: "tokens",
          physical: { weightGrams: 90, deliveryClass: "letter", inStock: 0, shipsFrom: "US" }
        }
      ]
    },
    {
      storefrontId: "bijou-stand",
      merchantId: "merchant-bijou",
      name: "Bijou Stand",
      description: "",
      worldRef: "era:1980s:nyc:brooklyn:atlantic-ave",
      products: [
        {
          productId: "bijou-postcard",
          name: "Bijou Postcard",
          description: "",
          tokenPrice: 3,
          currency: "tokens",
          physical: { weightGrams: 90, deliveryClass: "letter", inStock: 5, shipsFrom: "US" }
        }
      ]
    }
  ]
};

const policy = {
  version: 1,
  merchantId: "merchant-atlantic",
  handlingDays: 1,
  dispatchCutoffHourUtc: 17,
  freeShippingThresholdTokens: 20,
  zones: [
    {
      zoneId: "domestic-us",
      countries: ["US"],
      services: [
        {
          serviceId: "letter-post",
          name: "Letter Post",
          deliveryClasses: ["letter"],
          baseTokenPrice: 1,
          perStepTokenPrice: 1,
          weightStepGrams: 100,
          maxWeightGrams: 500,
          transitMinDays: 2,
          transitMaxDays: 5
        },
        {
          serviceId: "ground-parcel",
          name: "Ground Parcel",
          deliveryClasses: ["parcel", "letter"],
          baseTokenPrice: 3,
          perStepTokenPrice: 1,
          weightStepGrams: 500,
          maxWeightGrams: 20000,
          transitMinDays: 2,
          transitMaxDays: 5
        },
        {
          serviceId: "freight-crate",
          name: "Freight Crate",
          deliveryClasses: ["freight", "parcel"],
          baseTokenPrice: 10,
          perStepTokenPrice: 2,
          weightStepGrams: 1000,
          maxWeightGrams: 50000,
          transitMinDays: 4,
          transitMaxDays: 9
        }
      ]
    },
    {
      zoneId: "international-il",
      countries: ["IL"],
      services: [
        {
          serviceId: "air-parcel",
          name: "Air Parcel",
          deliveryClasses: ["letter", "parcel"],
          baseTokenPrice: 6,
          perStepTokenPrice: 2,
          weightStepGrams: 250,
          maxWeightGrams: 10000,
          transitMinDays: 5,
          transitMaxDays: 12
        }
      ]
    }
  ]
};

const address = {
  recipientName: "Miri Cohen",
  line1: "12 Atlantic Avenue",
  city: "Brooklyn",
  region: "NY",
  postalCode: "11201",
  country: "US"
};

const israelAddress = {
  recipientName: "Miri Cohen",
  line1: "5 Rothschild Boulevard",
  city: "Tel Aviv",
  postalCode: "6100000",
  country: "IL"
};

const frenchAddress = {
  recipientName: "Miri Cohen",
  line1: "10 Rue de Rivoli",
  city: "Paris",
  postalCode: "75001",
  country: "FR"
};

const request = {
  storefrontId: "atlantic-books",
  items: [{ productId: "brooklyn-notebook", quantity: 2 }],
  deliveryAddress: address
};

// Thursday, December 17, 2026, 10:00 UTC.
const thursdayMorning = Date.UTC(2026, 11, 17, 10);
const thursdayEvening = Date.UTC(2026, 11, 17, 18);
const saturdayMorning = Date.UTC(2026, 11, 19, 10);

assert.equal(SHIPPING_POLICY_VERSION, 1);
assert.equal(SHIPPING_QUOTE_VERSION, 1);
assert.equal(MAX_SHIPPING_ITEMS, 20);

// ---- Policy validation ----
assert.deepEqual(validateShippingPolicy(policy), []);

const unknownPolicyField = clone(policy);
unknownPolicyField.currency = "tokens";
assert.ok(validateShippingPolicy(unknownPolicyField).some(error => /unknown field/.test(error)));

const badVersion = clone(policy);
badVersion.version = 2;
assert.ok(validateShippingPolicy(badVersion).some(error => /version/.test(error)));

const badMerchant = clone(policy);
badMerchant.merchantId = "Merchant_Atlantic";
assert.ok(validateShippingPolicy(badMerchant).some(error => /merchantId/.test(error)));

for (const mutate of [
  candidate => { candidate.handlingDays = -1; },
  candidate => { candidate.handlingDays = 11; },
  candidate => { candidate.handlingDays = 1.5; },
  candidate => { candidate.dispatchCutoffHourUtc = 24; },
  candidate => { candidate.freeShippingThresholdTokens = -1; },
  candidate => { candidate.zones = "none"; },
  candidate => { candidate.zones = []; }
]) {
  const bad = clone(policy);
  mutate(bad);
  assert.ok(validateShippingPolicy(bad).length > 0);
}

const duplicateZone = clone(policy);
duplicateZone.zones.push({ ...clone(duplicateZone.zones[0]), countries: ["CA"] });
assert.ok(validateShippingPolicy(duplicateZone).some(error => /duplicate zone/.test(error)));

const duplicateCountryInZone = clone(policy);
duplicateCountryInZone.zones[0].countries = ["US", "US"];
assert.ok(validateShippingPolicy(duplicateCountryInZone).some(error => /duplicate country/.test(error)));

const countryInTwoZones = clone(policy);
countryInTwoZones.zones[1].countries = ["US"];
assert.ok(validateShippingPolicy(countryInTwoZones).some(error => /already belongs to another zone/.test(error)));

const lowercaseCountry = clone(policy);
lowercaseCountry.zones[0].countries = ["us"];
assert.ok(validateShippingPolicy(lowercaseCountry).some(error => /country codes/.test(error)));

const duplicateService = clone(policy);
duplicateService.zones[1].services[0].serviceId = "ground-parcel";
assert.ok(validateShippingPolicy(duplicateService).some(error => /duplicate service/.test(error)));

const emptyServices = clone(policy);
emptyServices.zones[0].services = [];
assert.ok(validateShippingPolicy(emptyServices).some(error => /at least one service/.test(error)));

const badDeliveryClass = clone(policy);
badDeliveryClass.zones[0].services[0].deliveryClasses = ["teleport"];
assert.ok(validateShippingPolicy(badDeliveryClass).some(error => /expected one of/.test(error)));

const duplicateDeliveryClass = clone(policy);
duplicateDeliveryClass.zones[0].services[0].deliveryClasses = ["letter", "letter"];
assert.ok(validateShippingPolicy(duplicateDeliveryClass).some(error => /duplicate class/.test(error)));

const badTransit = clone(policy);
badTransit.zones[0].services[0].transitMinDays = 6;
assert.ok(validateShippingPolicy(badTransit).some(error => /at least transitMinDays/.test(error)));

for (const mutate of [
  candidate => { candidate.zones[0].services[0].baseTokenPrice = 0; },
  candidate => { candidate.zones[0].services[0].weightStepGrams = 0; },
  candidate => { candidate.zones[0].services[0].maxWeightGrams = 0; },
  candidate => { candidate.zones[0].services[0].transitMinDays = 0; }
]) {
  const bad = clone(policy);
  mutate(bad);
  assert.ok(validateShippingPolicy(bad).length > 0);
}

const overflowingService = clone(policy);
overflowingService.zones[0].services[0].baseTokenPrice = 100000;
overflowingService.zones[0].services[0].perStepTokenPrice = 100000;
overflowingService.zones[0].services[0].weightStepGrams = 1;
overflowingService.zones[0].services[0].maxWeightGrams = 2;
assert.ok(validateShippingPolicy(overflowingService).some(error => /worst-case price/.test(error)));

const tooManyZones = clone(policy);
tooManyZones.zones = Array.from({ length: 17 }, (_, index) => ({
  zoneId: `zone-${index}`,
  countries: [String.fromCharCode(65 + Math.floor(index / 26)) + String.fromCharCode(65 + (index % 26))],
  services: [{
    serviceId: `service-${index}`,
    name: `Service ${index}`,
    deliveryClasses: ["letter"],
    baseTokenPrice: 1,
    perStepTokenPrice: 0,
    weightStepGrams: 100,
    maxWeightGrams: 500,
    transitMinDays: 1,
    transitMaxDays: 2
  }]
}));
assert.ok(validateShippingPolicy(tooManyZones).some(error => /at most 16 zones/.test(error)));

const tooManyServices = clone(policy);
tooManyServices.zones[0].services = Array.from({ length: 9 }, (_, index) => ({
  serviceId: `extra-service-${index}`,
  name: `Extra Service ${index}`,
  deliveryClasses: ["letter"],
  baseTokenPrice: 1,
  perStepTokenPrice: 0,
  weightStepGrams: 100,
  maxWeightGrams: 500,
  transitMinDays: 1,
  transitMaxDays: 2
}));
assert.ok(validateShippingPolicy(tooManyServices).some(error => /at most 8 services/.test(error)));

// ---- Policy parse/serialize/describe ----
const serializedPolicy = serializeShippingPolicy(policy);
const parsedPolicy = parseShippingPolicy(serializedPolicy);
assert.equal(parsedPolicy.ok, true);
assert.deepEqual(parsedPolicy.policy, policy);
assert.notEqual(parsedPolicy.policy, policy, "parsed policy must be detached");
parsedPolicy.policy.zones[0].zoneId = "mutated";
assert.equal(policy.zones[0].zoneId, "domestic-us", "mutating a parsed policy must not touch the source");

assert.equal(parseShippingPolicy("not json").ok, false);
assert.equal(parseShippingPolicy("not json").policy, null);
assert.ok(parseShippingPolicy("not json").errors[0].includes("invalid JSON"));
assert.equal(parseShippingPolicy(42).ok, false);
assert.equal(parseShippingPolicy(JSON.stringify({ version: 9, zones: [] })).ok, false);
assert.throws(() => serializeShippingPolicy(unknownPolicyField), /Invalid shipping policy/);

assert.ok(describeShippingPolicy(policy).includes("merchant-atlantic"));
assert.ok(describeShippingPolicy(policy).includes("2 zone(s)"));
assert.ok(describeShippingPolicy(policy).includes("4 service(s)"));
assert.ok(describeShippingPolicy({}).includes("unavailable"));

// ---- Deterministic delivery windows (UTC business days) ----
assert.deepEqual(computeShippingDeliveryWindow(thursdayMorning, 17, 1, 2, 5), {
  dispatchDate: "2026-12-17",
  earliestDeliveryDate: "2026-12-22",
  latestDeliveryDate: "2026-12-25"
});
assert.deepEqual(computeShippingDeliveryWindow(thursdayEvening, 17, 1, 2, 5), {
  dispatchDate: "2026-12-18",
  earliestDeliveryDate: "2026-12-23",
  latestDeliveryDate: "2026-12-28"
});
assert.deepEqual(computeShippingDeliveryWindow(saturdayMorning, 17, 1, 2, 5), {
  dispatchDate: "2026-12-21",
  earliestDeliveryDate: "2026-12-24",
  latestDeliveryDate: "2026-12-29"
});
assert.equal(computeShippingDeliveryWindow(-1, 17, 1, 2, 5), null);
assert.equal(computeShippingDeliveryWindow(thursdayMorning, 24, 1, 2, 5), null);
assert.equal(computeShippingDeliveryWindow(thursdayMorning, 17, 1, 6, 5), null);

// ---- Happy-path quote ----
const catalogSnapshot = clone(catalog);
const policySnapshot = clone(policy);
const requestSnapshot = clone(request);
const addressSnapshot = clone(address);

const result = createShippingQuote(catalog, policy, request, { now: thursdayMorning });
assert.equal(result.ok, true);
assert.equal(result.code, "quote-ready");
assert.equal(result.error, "");
assert.equal(result.quote.version, 1);
assert.equal(result.quote.storefrontId, "atlantic-books");
assert.equal(result.quote.merchantId, "merchant-atlantic");
assert.equal(result.quote.zoneId, "domestic-us");
assert.equal(result.quote.serviceId, "ground-parcel");
assert.equal(result.quote.serviceName, "Ground Parcel");
assert.equal(result.quote.destinationCountry, "US");
assert.deepEqual(result.quote.deliveryClasses, ["parcel"]);
assert.equal(result.quote.itemCount, 2);
assert.equal(result.quote.totalWeightGrams, 640);
assert.equal(result.quote.subtotalTokens, 8);
assert.equal(result.quote.shippingTokens, 4);
assert.equal(result.quote.totalTokens, 12);
assert.equal(result.quote.freeShippingApplied, false);
assert.equal(result.quote.dispatchDate, "2026-12-17");
assert.equal(result.quote.earliestDeliveryDate, "2026-12-22");
assert.equal(result.quote.latestDeliveryDate, "2026-12-25");
assert.equal(result.quote.items.length, 1);
assert.deepEqual(result.quote.items[0], {
  productId: "brooklyn-notebook",
  name: "Brooklyn Notebook",
  quantity: 2,
  deliveryClass: "parcel",
  unitTokenPrice: 4,
  lineTokenCost: 8,
  weightGrams: 640
});
assert.deepEqual(catalog, catalogSnapshot, "catalog must not be mutated");
assert.deepEqual(policy, policySnapshot, "policy must not be mutated");
assert.deepEqual(request, requestSnapshot, "request must not be mutated");
assert.deepEqual(address, addressSnapshot, "address must not be mutated");

// Same inputs produce the same quote.
assert.deepEqual(
  createShippingQuote(catalog, policy, request, { now: thursdayMorning }).quote,
  result.quote
);

// A quote without an explicit clock still produces a well-formed window.
const clocklessQuote = createShippingQuote(catalog, policy, request);
assert.equal(clocklessQuote.ok, true);
assert.match(clocklessQuote.quote.dispatchDate, /^\d{4}-\d{2}-\d{2}$/);
assert.match(clocklessQuote.quote.earliestDeliveryDate, /^\d{4}-\d{2}-\d{2}$/);
assert.match(clocklessQuote.quote.latestDeliveryDate, /^\d{4}-\d{2}-\d{2}$/);

// ---- Cheapest service, free shipping, forced service ----
const freeQuote = createShippingQuote(
  catalog,
  policy,
  { ...request, items: [{ productId: "brooklyn-notebook", quantity: 5 }] },
  { now: thursdayMorning }
);
assert.equal(freeQuote.ok, true);
assert.equal(freeQuote.quote.subtotalTokens, 20);
assert.equal(freeQuote.quote.shippingTokens, 0);
assert.equal(freeQuote.quote.totalTokens, 20);
assert.equal(freeQuote.quote.freeShippingApplied, true);
assert.equal(freeQuote.quote.serviceId, "ground-parcel");

const freightQuote = createShippingQuote(
  catalog,
  policy,
  { storefrontId: "atlantic-books", items: [{ productId: "cast-iron-skillet", quantity: 1 }], deliveryAddress: address },
  { now: thursdayMorning, serviceId: "freight-crate" }
);
assert.equal(freightQuote.ok, true);
assert.equal(freightQuote.quote.serviceId, "freight-crate");
assert.equal(freightQuote.quote.shippingTokens, 14);
assert.equal(freightQuote.quote.totalTokens, 26);
assert.equal(freightQuote.quote.earliestDeliveryDate, "2026-12-24");
assert.equal(freightQuote.quote.latestDeliveryDate, "2026-12-31");

// A letter + parcel basket can only ride the service supporting both classes.
const mixedQuote = createShippingQuote(
  catalog,
  policy,
  {
    storefrontId: "atlantic-books",
    items: [
      { productId: "brooklyn-notebook", quantity: 1 },
      { productId: "enamel-pin", quantity: 1 }
    ],
    deliveryAddress: address
  },
  { now: thursdayMorning }
);
assert.equal(mixedQuote.ok, true);
assert.deepEqual(mixedQuote.quote.deliveryClasses, ["letter", "parcel"]);
assert.equal(mixedQuote.quote.serviceId, "ground-parcel");
assert.equal(mixedQuote.quote.totalWeightGrams, 340);
assert.equal(mixedQuote.quote.shippingTokens, 3);
assert.equal(mixedQuote.quote.totalTokens, 9);

// Destination zones select their own services.
const israelQuote = createShippingQuote(
  catalog,
  policy,
  { storefrontId: "atlantic-books", items: [{ productId: "enamel-pin", quantity: 1 }], deliveryAddress: israelAddress },
  { now: thursdayMorning }
);
assert.equal(israelQuote.ok, true);
assert.equal(israelQuote.quote.zoneId, "international-il");
assert.equal(israelQuote.quote.serviceId, "air-parcel");
assert.equal(israelQuote.quote.destinationCountry, "IL");
assert.equal(israelQuote.quote.shippingTokens, 6);
assert.equal(israelQuote.quote.totalTokens, 8);

// Duplicate product lines are aggregated before stock, weight, and price checks.
const aggregatedQuote = createShippingQuote(
  catalog,
  policy,
  {
    storefrontId: "atlantic-books",
    items: [
      { productId: "brooklyn-notebook", quantity: 1 },
      { productId: "enamel-pin", quantity: 1 },
      { productId: "brooklyn-notebook", quantity: 1 },
      { productId: "enamel-pin", quantity: 1 }
    ],
    deliveryAddress: address
  },
  { now: thursdayMorning }
);
assert.equal(aggregatedQuote.ok, true);
assert.equal(aggregatedQuote.quote.itemCount, 4);
assert.equal(aggregatedQuote.quote.items.length, 2);
assert.equal(aggregatedQuote.quote.items[0].productId, "brooklyn-notebook");
assert.equal(aggregatedQuote.quote.items[0].quantity, 2);
assert.equal(aggregatedQuote.quote.items[1].productId, "enamel-pin");
assert.equal(aggregatedQuote.quote.items[1].quantity, 2);
assert.equal(aggregatedQuote.quote.totalWeightGrams, 680);

// ---- Quote rejection paths ----
const reject = (candidateCatalog, candidatePolicy, candidateRequest, options = { now: thursdayMorning }) =>
  createShippingQuote(candidateCatalog, candidatePolicy, candidateRequest, options).code;

assert.equal(reject({}, policy, request), "invalid-catalog");
assert.equal(reject(catalog, {}, request), "invalid-policy");
assert.equal(reject(catalog, policy, request, { now: -1 }), "invalid-options");
assert.equal(reject(catalog, policy, request, { now: "yesterday" }), "invalid-options");
assert.equal(reject(catalog, policy, request, { serviceId: "Bad_Service" }), "invalid-options");
assert.equal(reject(catalog, policy, request, { extra: true }), "invalid-options");
assert.equal(createShippingQuote(catalog, policy, request, null).code, "invalid-options");

assert.equal(reject(catalog, policy, null), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, items: [] }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, items: "none" }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, items: [{ productId: "brooklyn-notebook", quantity: 0 }] }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, items: [{ productId: "brooklyn-notebook", quantity: 100 }] }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, items: [{ productId: "brooklyn-notebook", quantity: 1.5 }] }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, items: [{ productId: "brooklyn-notebook", quantity: 1, extra: true }] }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, extra: true }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, deliveryAddress: undefined }), "invalid-request");
assert.equal(reject(catalog, policy, { ...request, deliveryAddress: { ...address, country: "us" } }), "invalid-request");
assert.equal(
  reject(catalog, policy, {
    ...request,
    items: Array.from({ length: MAX_SHIPPING_ITEMS + 1 }, () => ({ productId: "brooklyn-notebook", quantity: 1 }))
  }),
  "invalid-request"
);

assert.equal(reject(catalog, policy, { ...request, storefrontId: "missing" }), "unknown-storefront");
assert.equal(reject(catalog, policy, { ...request, items: [{ productId: "missing", quantity: 1 }] }), "unknown-product");
assert.equal(
  reject(catalog, policy, { ...request, items: [{ productId: "postcard-set", quantity: 1 }] }),
  "out-of-stock"
);
assert.equal(
  reject(catalog, policy, { ...request, items: [{ productId: "brooklyn-notebook", quantity: 25 }] }),
  "out-of-stock"
);
assert.equal(
  reject(catalog, policy, {
    ...request,
    items: [
      { productId: "enamel-pin", quantity: 2 },
      { productId: "enamel-pin", quantity: 1 }
    ]
  }),
  "out-of-stock"
);
assert.equal(reject(catalog, policy, { ...request, deliveryAddress: frenchAddress }), "unsupported-destination");

const otherMerchantPolicy = clone(policy);
otherMerchantPolicy.merchantId = "merchant-bijou";
assert.equal(reject(catalog, otherMerchantPolicy, request), "merchant-mismatch");

const letterOnlyPolicy = clone(policy);
letterOnlyPolicy.zones[0].services = [clone(letterOnlyPolicy.zones[0].services[0])];
assert.equal(reject(catalog, letterOnlyPolicy, request), "unsupported-delivery-class");

const lightPolicy = clone(policy);
for (const service of lightPolicy.zones[0].services) service.maxWeightGrams = 100;
assert.equal(reject(catalog, lightPolicy, request), "over-weight");

assert.equal(reject(catalog, policy, request, { now: thursdayMorning, serviceId: "missing-service" }), "unknown-service");
assert.equal(reject(catalog, policy, request, { now: thursdayMorning, serviceId: "letter-post" }), "unsupported-delivery-class");

const forcedHigherQuote = createShippingQuote(catalog, policy, request, { now: thursdayMorning, serviceId: "freight-crate" });
assert.equal(forcedHigherQuote.ok, true);
assert.equal(forcedHigherQuote.quote.serviceId, "freight-crate");
assert.equal(forcedHigherQuote.quote.shippingTokens, 10);
assert.equal(forcedHigherQuote.quote.totalTokens, 18);

const letterHeavyPolicy = clone(policy);
letterHeavyPolicy.zones[0].services[0].maxWeightGrams = 30;
assert.equal(
  reject(catalog, letterHeavyPolicy, {
    ...request,
    items: [{ productId: "enamel-pin", quantity: 2 }]
  }, { now: thursdayMorning, serviceId: "letter-post" }),
  "over-weight"
);

const expensiveCatalog = clone(catalog);
expensiveCatalog.storefronts[0].products.push({
  productId: "gilded-rug",
  name: "Gilded Rug",
  description: "",
  tokenPrice: 100000,
  currency: "tokens",
  physical: { weightGrams: 1000, deliveryClass: "parcel", inStock: 99, shipsFrom: "US" }
});
assert.equal(
  reject(expensiveCatalog, policy, { ...request, items: [{ productId: "gilded-rug", quantity: 99 }] }),
  "order-too-expensive"
);

// ---- Quote description ----
const describedQuote = describeShippingQuote(result.quote);
assert.ok(describedQuote.includes("Ground Parcel"));
assert.ok(describedQuote.includes("to US"));
assert.ok(describedQuote.includes("2026-12-22"));
assert.ok(describedQuote.includes("2026-12-25"));
assert.ok(describeShippingQuote(freeQuote.quote).includes("free shipping"));
assert.ok(describeShippingQuote({}).includes("unavailable"));

console.log(
  "Storefront shipping tests OK: policy validation, parse/serialize, zone and service selection, inventory aggregation, stock and weight limits, free shipping, and deterministic business-day delivery windows."
);
