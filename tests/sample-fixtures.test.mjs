import assert from "node:assert/strict";
import {
  createSampleAvatars,
  createSampleFixtureBundle,
  createSampleStorefrontCatalog
} from "../public/src/sample-fixtures.js";
import {
  describeStorefrontCatalog,
  parseStorefrontCatalog,
  serializeStorefrontCatalog,
  validateStorefrontCatalog
} from "../public/src/storefront.js";
import {
  parseAvatar,
  serializeAvatar,
  validateAvatar
} from "../public/src/avatar-builder.js";

const knownWorldRefs = new Set([
  "era:1980s:nyc:brooklyn:atlantic-ave",
  "era:1980s:nyc:brooklyn:greenpoint"
]);

// ---- Storefront catalog fixture ----
const catalog = createSampleStorefrontCatalog();
assert.deepEqual(validateStorefrontCatalog(catalog), []);
assert.equal(catalog.version, 1);
assert.equal(catalog.storefronts.length, 3);
assert.equal(catalog.storefronts.reduce((total, storefront) => total + storefront.products.length, 0), 7);

const storefrontIds = catalog.storefronts.map(storefront => storefront.storefrontId);
assert.deepEqual(storefrontIds, ["atlantic-books", "marina-diner-counter", "greenpoint-florist"]);
assert.equal(new Set(storefrontIds).size, storefrontIds.length);
assert.equal(new Set(catalog.storefronts.map(storefront => storefront.merchantId)).size, catalog.storefronts.length);

const productIds = catalog.storefronts.flatMap(storefront => storefront.products.map(product => product.productId));
assert.equal(new Set(productIds).size, productIds.length);

for (const storefront of catalog.storefronts) {
  assert.ok(knownWorldRefs.has(storefront.worldRef), `worldRef ${storefront.worldRef} must point at a registered world`);
  assert.ok(storefront.description.length > 0);
  for (const product of storefront.products) {
    assert.equal(product.currency, "tokens");
    assert.ok(product.tokenPrice > 0);
    assert.ok(product.physical.weightGrams > 0);
    assert.ok(product.physical.inStock >= 0);
  }
}

// The sample spans every delivery class so shipping fixtures can exercise each path.
const deliveryClasses = new Set(
  catalog.storefronts.flatMap(storefront => storefront.products.map(product => product.physical.deliveryClass))
);
assert.deepEqual([...deliveryClasses].sort(), ["freight", "letter", "parcel"]);

assert.deepEqual(parseStorefrontCatalog(serializeStorefrontCatalog(catalog)), catalog);
assert.ok(describeStorefrontCatalog(catalog).includes("3 storefront(s)"));
assert.ok(describeStorefrontCatalog(catalog).includes("7 product(s)"));

// ---- Avatar fixtures ----
const avatars = createSampleAvatars();
assert.equal(avatars.length, 3);
assert.equal(new Set(avatars.map(fixture => fixture.fixtureId)).size, avatars.length);
assert.equal(new Set(avatars.map(fixture => fixture.avatar.avatarId)).size, avatars.length);

for (const fixture of avatars) {
  assert.ok(fixture.label.length > 0);
  assert.deepEqual(validateAvatar(fixture.avatar), []);
  const roundTrip = parseAvatar(serializeAvatar(fixture.avatar));
  assert.equal(roundTrip.ok, true);
  assert.deepEqual(roundTrip.avatar, fixture.avatar);
}

const realistic = avatars.filter(fixture => fixture.avatar.traits.length === 0);
assert.equal(realistic.length, 2);
const expressive = avatars.find(fixture => fixture.fixtureId === "odette-starlit");
assert.ok(expressive);
assert.equal(expressive.avatar.traits.length, 4);
assert.equal(expressive.avatar.accessories.length, 2);
assert.deepEqual(expressive.avatar.traits.map(trait => trait.traitId), ["horns", "tail", "fangs", "wings"]);

// ---- Fresh detached copies ----
const firstCatalog = createSampleStorefrontCatalog();
firstCatalog.storefronts[0].name = "Mutated";
firstCatalog.storefronts[0].products[0].physical.weightGrams = 1;
assert.equal(createSampleStorefrontCatalog().storefronts[0].name, "Atlantic Books & Curios");
assert.equal(createSampleStorefrontCatalog().storefronts[0].products[0].physical.weightGrams, 320);

const firstAvatars = createSampleAvatars();
firstAvatars[0].avatar.traits.push({ traitId: "horns", variantId: "curved", color: "#000000", scale: 1 });
assert.equal(createSampleAvatars()[0].avatar.traits.length, 0);

// ---- Combined bundle ----
const bundle = createSampleFixtureBundle();
assert.deepEqual(bundle.storefrontCatalog, createSampleStorefrontCatalog());
assert.deepEqual(bundle.avatars, createSampleAvatars());
assert.notEqual(bundle.storefrontCatalog, catalog);
bundle.avatars[2].avatar.displayName = "Mutated";
assert.equal(createSampleFixtureBundle().avatars[2].avatar.displayName, "Odette");

console.log("Sample fixture tests OK: storefront catalog and avatar fixtures validate, round-trip, cover every delivery class, and stay detached.");
