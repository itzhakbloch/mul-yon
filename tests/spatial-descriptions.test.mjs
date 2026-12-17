import assert from "node:assert/strict";
import {
  AVATAR_ACCESSORIES,
  AVATAR_TRAITS,
  createAvatarFromPreset
} from "../public/src/avatar-builder.js";
import {
  SPATIAL_DESCRIPTIONS_VERSION,
  SPATIAL_LANGUAGES,
  describeAvatarBilingually,
  describeAvatarSpatially,
  describeStorefrontBilingually,
  describeStorefrontSpatially,
  getSpatialTextDirection,
  normalizeSpatialLanguage
} from "../public/src/spatial-descriptions.js";

const clone = value => structuredClone(value);

assert.equal(SPATIAL_DESCRIPTIONS_VERSION, 1);
assert.deepEqual([...SPATIAL_LANGUAGES], ["en", "he"]);
assert.equal(normalizeSpatialLanguage("he-IL"), "he");
assert.equal(normalizeSpatialLanguage("EN-us"), "en");
assert.equal(normalizeSpatialLanguage("fr"), "");
assert.equal(normalizeSpatialLanguage(undefined), "");
assert.equal(getSpatialTextDirection("he"), "rtl");
assert.equal(getSpatialTextDirection("en"), "ltr");
assert.equal(getSpatialTextDirection("fr"), "ltr");

// ---- Storefront descriptions ----
const storefront = {
  storefrontId: "marina-diner",
  name: "Marina Diner",
  category: "diner",
  side: "right",
  distanceMeters: 12,
  direction: "ahead",
  entrance: "right",
  level: 0,
  openState: "open"
};
const storefrontSnapshot = clone(storefront);
const storefrontEn = describeStorefrontSpatially(storefront);
assert.equal(storefrontEn.ok, true);
assert.equal(storefrontEn.kind, "storefront");
assert.equal(storefrontEn.language, "en");
assert.equal(storefrontEn.direction, "ltr");
assert.ok(storefrontEn.text.includes("Marina Diner"));
assert.ok(storefrontEn.text.includes("diner"));
assert.ok(storefrontEn.text.includes("12 meters"));
assert.ok(storefrontEn.text.includes("ahead"));
assert.ok(storefrontEn.text.includes("right side of the street"));
assert.ok(storefrontEn.text.includes("street level"));
assert.ok(storefrontEn.text.includes("opens to your right"));
assert.ok(storefrontEn.text.includes("and is open"));
assert.ok(storefrontEn.text.includes("\u2068Marina Diner\u2069"), "display name is bidi-isolated");
assert.deepEqual(storefront, storefrontSnapshot);

const storefrontHe = describeStorefrontSpatially(storefront, { language: "he" });
assert.equal(storefrontHe.ok, true);
assert.equal(storefrontHe.language, "he");
assert.equal(storefrontHe.direction, "rtl");
assert.ok(storefrontHe.text.includes("Marina Diner"));
assert.ok(storefrontHe.text.includes("דיינר"));
assert.ok(storefrontHe.text.includes("12 מטרים"));
assert.ok(storefrontHe.text.includes("לפניך"));
assert.ok(storefrontHe.text.includes("ימין"));
assert.ok(storefrontHe.text.includes("מפלס הרחוב"));
assert.ok(storefrontHe.text.includes("נפתחת מימינך"));
assert.ok(storefrontHe.text.includes("פתוחה"));

const bilingualStorefront = describeStorefrontBilingually(storefront);
assert.equal(bilingualStorefront.en.ok, true);
assert.equal(bilingualStorefront.he.ok, true);

const nearStorefront = describeStorefrontSpatially({ ...storefront, distanceMeters: 0 });
assert.ok(nearStorefront.text.includes("is right here"));
assert.ok(describeStorefrontSpatially({ ...storefront, distanceMeters: 0 }, { language: "he" }).text.includes("כאן ממש"));
assert.ok(describeStorefrontSpatially({ ...storefront, distanceMeters: 1 }).text.includes("1 meter"));
assert.ok(describeStorefrontSpatially({ ...storefront, distanceMeters: 1 }, { language: "he" }).text.includes("מטר אחד"));
assert.ok(describeStorefrontSpatially({ ...storefront, level: 2 }).text.includes("at level 2"));
assert.ok(describeStorefrontSpatially({ ...storefront, level: -1 }, { language: "he" }).text.includes("במרתף 1"));
assert.ok(describeStorefrontSpatially({ ...storefront, openState: "closed" }).text.includes("currently closed"));
assert.ok(describeStorefrontSpatially({ ...storefront, openState: "unknown" }, { language: "he" }).text.includes("אינן ידועות"));
assert.ok(describeStorefrontSpatially({ ...storefront, category: "mystery" }, { language: "he" }).text.includes("mystery"));

for (const bad of [
  null,
  { ...storefront, name: "" },
  { ...storefront, side: "middle" },
  { ...storefront, distanceMeters: 501 },
  { ...storefront, direction: "up" },
  { ...storefront, entrance: "down" },
  { ...storefront, level: 21 },
  { ...storefront, openState: "maybe" },
  { ...storefront, extra: true },
  { ...storefront, name: "Bad\u0000Name" }
]) {
  const result = describeStorefrontSpatially(bad);
  assert.equal(result.ok, false);
  assert.ok(result.errors.length > 0);
  assert.equal(result.text, "");
}
assert.equal(describeStorefrontSpatially(storefront, { language: "fr" }).ok, false);

// ---- Avatar descriptions ----
const avatar = createAvatarFromPreset("fantastical-horns");
const avatarSnapshot = clone(avatar);
const avatarEn = describeAvatarSpatially(avatar);
assert.equal(avatarEn.ok, true);
assert.equal(avatarEn.kind, "avatar");
assert.equal(avatarEn.direction, "ltr");
assert.ok(avatarEn.text.includes("Horned Wanderer"));
assert.ok(avatarEn.text.includes("athletic build"));
assert.ok(avatarEn.text.includes("Horns on the head"));
assert.ok(avatarEn.text.includes("Tail on the body"));
assert.ok(avatarEn.text.includes("Fangs at the mouth"));
assert.ok(avatarEn.text.includes("Pendant necklace around the neck"));
assert.deepEqual(avatar, avatarSnapshot);

const avatarHe = describeAvatarSpatially(avatar, { language: "he" });
assert.equal(avatarHe.ok, true);
assert.equal(avatarHe.direction, "rtl");
assert.ok(avatarHe.text.includes("אווטאר"));
assert.ok(avatarHe.text.includes("קרניים"));
assert.ok(avatarHe.text.includes("זנב"));
assert.ok(avatarHe.text.includes("ניבים"));
assert.ok(avatarHe.text.includes("שרשרת עם תליון"));
assert.ok(avatarHe.text.includes("על הראש"));
assert.ok(avatarHe.text.includes("בפה"));
assert.ok(avatarHe.text.includes("\u2068Horned Wanderer\u2069"));

const bilingualAvatar = describeAvatarBilingually(avatar);
assert.equal(bilingualAvatar.en.ok, true);
assert.equal(bilingualAvatar.he.ok, true);

// Every declarative trait and accessory has a Hebrew description.
const maximalAvatar = clone(avatar);
maximalAvatar.traits = AVATAR_TRAITS.map(trait => ({
  traitId: trait.traitId,
  variantId: trait.variants[0],
  color: "#334455",
  scale: 1
}));
maximalAvatar.accessories = AVATAR_ACCESSORIES.map(accessory => ({
  accessoryId: accessory.accessoryId,
  slot: accessory.slot,
  color: "#556677"
}));
const maximalHe = describeAvatarSpatially(maximalAvatar, { language: "he" });
assert.equal(maximalHe.ok, true);
for (const label of ["קרניים", "זנב", "ניבים", "אוזניים", "כנפיים", "טפרים", "קשקשים", "קרני אייל", "סנפירים", "שפמים"]) {
  assert.ok(maximalHe.text.includes(label), `Hebrew trait label ${label} missing`);
}
for (const label of ["משקפיים עגולים", "משקפיים מרובעים", "עגילי חישוק", "שרשרת עם תליון", "כובע גרב", "צעיף קל", "תיק כתף"]) {
  assert.ok(maximalHe.text.includes(label), `Hebrew accessory label ${label} missing`);
}
assert.ok(describeAvatarSpatially({}).ok === false);
assert.ok(describeAvatarSpatially({}).errors.length > 0);
assert.equal(describeAvatarSpatially(avatar, { language: "fr" }).ok, false);

console.log("Spatial description tests OK: bilingual RTL/LTR storefront and avatar text, bidi isolation, Hebrew labels for every trait/accessory, and bounded input validation.");
