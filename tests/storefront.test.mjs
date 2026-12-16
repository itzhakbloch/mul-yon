import assert from "node:assert/strict";
import {
  confirmCompanionProposal,
  createCompanionLedger,
  getCompanionProposalPreview,
  validateCompanionProposalAgainstLedger
} from "../public/src/companion-proposals.js";
import {
  MAX_PRODUCTS_PER_STOREFRONT,
  STOREFRONT_CATALOG_VERSION,
  STOREFRONT_DELIVERY_CLASSES,
  STOREFRONT_ORDER_VERSION,
  createStorefrontOrderProposal,
  describeStorefrontCatalog,
  getStorefront,
  getStorefrontProduct,
  parseStorefrontCatalog,
  serializeStorefrontCatalog,
  validateDeliveryAddress,
  validateStorefrontCatalog
} from "../public/src/storefront.js";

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
          productId: "postcard-set",
          name: "Postcard Set",
          description: "",
          tokenPrice: 3,
          currency: "tokens",
          physical: { weightGrams: 90, deliveryClass: "letter", inStock: 0, shipsFrom: "US" }
        }
      ]
    }
  ]
};

const address = {
  recipientName: "Miri Cohen",
  line1: "12 Atlantic Avenue",
  line2: "Apt 3",
  city: "Brooklyn",
  region: "NY",
  postalCode: "11201",
  country: "US",
  instructions: "Leave at the front desk."
};

const buyerPersona = {
  id: "miri",
  name: "Miri",
  permissions: { defaultTools: [], confirmationRequired: ["proposal:purchase"] }
};

assert.equal(STOREFRONT_CATALOG_VERSION, 1);
assert.equal(STOREFRONT_ORDER_VERSION, 1);
assert.deepEqual([...STOREFRONT_DELIVERY_CLASSES], ["letter", "parcel", "freight"]);

// ---- Catalog validation, lookup, and serialization ----
assert.deepEqual(validateStorefrontCatalog(catalog), []);
assert.equal(getStorefront(catalog, "atlantic-books").name, "Atlantic Books & Curios");
assert.equal(getStorefront(catalog, "missing"), null);
assert.equal(getStorefrontProduct(catalog, "brooklyn-notebook").product.name, "Brooklyn Notebook");
assert.equal(getStorefrontProduct(catalog, "missing"), null);

const serialized = serializeStorefrontCatalog(catalog);
assert.deepEqual(parseStorefrontCatalog(serialized), catalog);
assert.deepEqual(parseStorefrontCatalog("not json"), { version: 1, storefronts: [] });
assert.deepEqual(parseStorefrontCatalog(JSON.stringify({ version: 9, storefronts: [] })), { version: 1, storefronts: [] });
assert.ok(describeStorefrontCatalog(catalog).includes("2 storefront(s)"));
assert.ok(describeStorefrontCatalog(catalog).includes("3 product(s)"));
assert.ok(describeStorefrontCatalog({}).includes("unavailable"));

const unknownCatalogField = clone(catalog);
unknownCatalogField.extra = true;
assert.ok(validateStorefrontCatalog(unknownCatalogField).some(error => /unknown field/.test(error)));

const badVersion = clone(catalog);
badVersion.version = 2;
assert.ok(validateStorefrontCatalog(badVersion).some(error => /version/.test(error)));

const duplicateStorefront = clone(catalog);
duplicateStorefront.storefronts.push(clone(duplicateStorefront.storefronts[0]));
assert.ok(validateStorefrontCatalog(duplicateStorefront).some(error => /duplicate storefront/.test(error)));

const duplicateProduct = clone(catalog);
duplicateProduct.storefronts[1].products[0].productId = "brooklyn-notebook";
assert.ok(validateStorefrontCatalog(duplicateProduct).some(error => /duplicate product/.test(error)));

const emptyProducts = clone(catalog);
emptyProducts.storefronts[0].products = [];
assert.ok(validateStorefrontCatalog(emptyProducts).some(error => /at least one product/.test(error)));

const tooManyProducts = clone(catalog);
tooManyProducts.storefronts[0].products = Array.from({ length: MAX_PRODUCTS_PER_STOREFRONT + 1 }, (_, index) => ({
  productId: `product-${index}`,
  name: `Product ${index}`,
  description: "",
  tokenPrice: 1,
  currency: "tokens",
  physical: { weightGrams: 1, deliveryClass: "letter", inStock: 1, shipsFrom: "US" }
}));
assert.ok(validateStorefrontCatalog(tooManyProducts).some(error => /at most/.test(error)));

for (const mutate of [
  product => { product.tokenPrice = 0; },
  product => { product.currency = "usd"; },
  product => { product.physical.weightGrams = 0; },
  product => { product.physical.deliveryClass = "teleport"; },
  product => { product.physical.inStock = -1; },
  product => { product.physical.shipsFrom = "us"; },
  product => { product.name = "x"; }
]) {
  const bad = clone(catalog);
  mutate(bad.storefronts[0].products[0]);
  assert.ok(validateStorefrontCatalog(bad).length > 0);
}

const badWorldRef = clone(catalog);
badWorldRef.storefronts[0].worldRef = "../secret/world.json";
assert.ok(validateStorefrontCatalog(badWorldRef).some(error => /worldRef/.test(error)));

assert.throws(() => serializeStorefrontCatalog(unknownCatalogField), /Invalid storefront catalog/);

// ---- Delivery address validation ----
assert.deepEqual(validateDeliveryAddress(address), []);
assert.ok(validateDeliveryAddress({ ...address, recipientName: "" }).length > 0);
assert.ok(validateDeliveryAddress({ ...address, country: "us" }).length > 0);
assert.ok(validateDeliveryAddress({ ...address, postalCode: "1" }).length > 0);
assert.ok(validateDeliveryAddress({ ...address, instructions: "x".repeat(201) }).length > 0);
assert.ok(validateDeliveryAddress({ ...address, extra: true }).some(error => /unknown field/.test(error)));

// ---- Order proposal bridge ----
const orderRequest = { storefrontId: "atlantic-books", productId: "brooklyn-notebook", quantity: 2, deliveryAddress: address };
const catalogSnapshot = clone(catalog);
const personaSnapshot = clone(buyerPersona);
const addressSnapshot = clone(address);
const result = createStorefrontOrderProposal(catalog, orderRequest, { persona: buyerPersona, now: 1000, proposalId: "order-1" });
assert.equal(result.ok, true);
assert.equal(result.code, "proposal-created");
assert.equal(result.proposal.kind, "purchase");
assert.equal(result.proposal.tool, "proposal:purchase");
assert.equal(result.proposal.request.itemId, "brooklyn-notebook");
assert.equal(result.proposal.request.itemName, "Brooklyn Notebook");
assert.equal(result.proposal.request.quantity, 2);
assert.equal(result.proposal.request.unitPrice, 4);
assert.equal(result.proposal.request.currency, "tokens");
assert.equal(result.proposal.totalCost, 8);
assert.equal(result.order.version, 1);
assert.equal(result.order.storefrontId, "atlantic-books");
assert.equal(result.order.merchantId, "merchant-atlantic");
assert.equal(result.order.productId, "brooklyn-notebook");
assert.equal(result.order.quantity, 2);
assert.equal(result.order.unitTokenPrice, 4);
assert.equal(result.order.totalTokenCost, 8);
assert.deepEqual(result.order.deliveryAddress, address);
assert.deepEqual(result.order.physical, catalog.storefronts[0].products[0].physical);
assert.ok(result.preview.summary.includes("Buy 2× Brooklyn Notebook"));
assert.deepEqual(catalog, catalogSnapshot, "catalog must not be mutated");
assert.deepEqual(buyerPersona, personaSnapshot, "persona must not be mutated");
assert.deepEqual(address, addressSnapshot, "address must not be mutated");

assert.equal(createStorefrontOrderProposal(catalog, { ...orderRequest, quantity: 0 }, { persona: buyerPersona }).code, "invalid-order");
assert.equal(createStorefrontOrderProposal(catalog, { ...orderRequest, quantity: 25 }, { persona: buyerPersona }).code, "out-of-stock");
assert.equal(createStorefrontOrderProposal(catalog, { ...orderRequest, quantity: 1.5 }, { persona: buyerPersona }).code, "invalid-order");
assert.equal(createStorefrontOrderProposal(catalog, { ...orderRequest, storefrontId: "missing" }, { persona: buyerPersona }).code, "unknown-storefront");
assert.equal(createStorefrontOrderProposal(catalog, { ...orderRequest, productId: "missing" }, { persona: buyerPersona }).code, "unknown-product");
assert.equal(createStorefrontOrderProposal(catalog, { ...orderRequest, extra: true }, { persona: buyerPersona }).code, "invalid-order");
assert.equal(createStorefrontOrderProposal(catalog, { ...orderRequest, deliveryAddress: { ...address, country: "us" } }, { persona: buyerPersona }).code, "invalid-order");
assert.equal(createStorefrontOrderProposal(catalog, { storefrontId: "bijou-stand", productId: "postcard-set", quantity: 1, deliveryAddress: address }, { persona: buyerPersona }).code, "out-of-stock");
assert.equal(createStorefrontOrderProposal(catalog, orderRequest, {}).code, "proposal-rejected");
assert.equal(createStorefrontOrderProposal(catalog, orderRequest, {
  persona: { id: "miri", name: "Miri", permissions: { defaultTools: ["proposal:purchase"], confirmationRequired: [] } }
}).code, "proposal-rejected");

// ---- Confirmation through the canonical proposal pipeline ----
let ledger = createCompanionLedger({ tokens: 20 });
const pendingPreview = getCompanionProposalPreview(result.proposal, { now: 2000, ledger });
assert.equal(pendingPreview.pending, true);
assert.equal(pendingPreview.canConfirm, true);
assert.ok(pendingPreview.consequences.includes("20 → 12"));

const confirmation = { confirmed: true, proposalId: result.proposal.id, kind: "purchase" };
const ledgerSnapshot = clone(ledger);
const confirmed = confirmCompanionProposal(result.proposal, ledger, {
  now: 2000,
  confirmation,
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(confirmed.ok, true);
assert.equal(confirmed.code, "confirmed");
assert.equal(confirmed.ledger.balances.tokens, 12);
assert.equal(confirmed.ledger.inventory[0].itemId, "brooklyn-notebook");
assert.equal(confirmed.ledger.inventory[0].quantity, 2);
assert.equal(confirmed.proposal.status, "confirmed");
assert.deepEqual(ledger, ledgerSnapshot, "confirmation must not mutate the source ledger");
assert.equal(confirmCompanionProposal(confirmed.proposal, confirmed.ledger, {
  now: 2000,
  confirmation,
  validator: validateCompanionProposalAgainstLedger
}).code, "not-pending");

const poorLedger = createCompanionLedger({ tokens: 3 });
const poorPreview = getCompanionProposalPreview(result.proposal, { now: 2000, ledger: poorLedger });
assert.equal(poorPreview.canConfirm, false);
assert.equal(poorPreview.validationCode, "insufficient-tokens");
const poorConfirm = confirmCompanionProposal(result.proposal, poorLedger, {
  now: 2000,
  confirmation,
  validator: validateCompanionProposalAgainstLedger
});
assert.equal(poorConfirm.ok, false);
assert.equal(poorConfirm.ledger.balances.tokens, 3);

console.log("Storefront tests OK: catalog schema, lookup, parse/serialize, address validation, physical-delivery order proposals, stock limits, and canonical ledger confirmation.");
