import assert from "node:assert/strict";
import {
  AVATAR_ACCESSORIES,
  AVATAR_TRAITS,
  createAvatarFromPreset,
  withAvatarTraits
} from "../public/src/avatar-builder.js";
import {
  SPATIAL_DESCRIPTIONS_VERSION,
  SPATIAL_FALLBACK_LOCALE,
  SPATIAL_LANGUAGES,
  SPATIAL_LOCALES,
  buildAvatarPreviewAnnouncement,
  buildStorefrontEntryAnnouncement,
  buildStorefrontItemAnnouncement,
  describeAvatarBilingually,
  describeAvatarSpatially,
  describeStorefrontBilingually,
  describeStorefrontSpatially,
  getSpatialTextDirection,
  normalizeSpatialLanguage,
  resolveSpatialLocale
} from "../public/src/spatial-descriptions.js";

const clone = value => structuredClone(value);
const HEBREW_PATTERN = /[\u0590-\u05FF]/;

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

// ---- Locale-aware announcements (ported from fix/issue-5) ----
assert.deepEqual([...SPATIAL_LOCALES], ["en", "he"]);
assert.equal(SPATIAL_FALLBACK_LOCALE, "en");
assert.deepEqual(resolveSpatialLocale("en"), {
  requestedLocale: "en",
  locale: "en",
  languageTag: "en",
  direction: "ltr",
  fallback: false
});
for (const hebrewVariant of ["he-IL", "he_IL", "HE", "iw", "iw-IL", "  he-IL  "]) {
  const resolved = resolveSpatialLocale(hebrewVariant);
  assert.equal(resolved.locale, "he", `${hebrewVariant} must resolve to Hebrew`);
  assert.equal(resolved.direction, "rtl", `${hebrewVariant} must be RTL`);
  assert.equal(resolved.fallback, false, `${hebrewVariant} must not be a fallback`);
  assert.equal(resolved.languageTag, "he");
}
for (const unsupported of ["fr", "ar", "ru-RU", "", "   ", null, undefined, 42, {}]) {
  const resolved = resolveSpatialLocale(unsupported);
  assert.equal(resolved.locale, "en", `${String(unsupported)} must fall back to English`);
  assert.equal(resolved.direction, "ltr");
  assert.equal(resolved.fallback, true);
}

const announcementStorefront = {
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
};
const announcementStorefrontSnapshot = clone(announcementStorefront);

// Storefront entry announcements.
const entryEn = buildStorefrontEntryAnnouncement(announcementStorefront, { locale: "en" });
assert.equal(entryEn.ok, true);
assert.equal(entryEn.available, true);
assert.equal(entryEn.kind, "storefront-entry");
assert.equal(entryEn.locale, "en");
assert.equal(entryEn.direction, "ltr");
assert.equal(entryEn.fallback, false);
assert.equal(entryEn.errors.length, 0);
assert.equal(
  entryEn.text,
  "Entering \u2068Atlantic Books & Curios\u2069. Walk-in 1984 Brooklyn bookshop. 2 items on the shelves, 26 in stock."
);

const entryHe = buildStorefrontEntryAnnouncement(announcementStorefront, { locale: "he-IL" });
assert.equal(entryHe.locale, "he");
assert.equal(entryHe.direction, "rtl");
assert.ok(HEBREW_PATTERN.test(entryHe.text));
assert.ok(entryHe.text.includes("\u2068Atlantic Books & Curios\u2069"), "Hebrew announcement isolates the Latin name");
assert.ok(entryHe.text.includes("כניסה אל"));
assert.ok(entryHe.text.includes("2 פריטים על המדפים"));
assert.ok(entryHe.text.includes("סה״כ במלאי: 26"));
assert.deepEqual(announcementStorefront, announcementStorefrontSnapshot, "storefront must not be mutated");

const entryFallback = buildStorefrontEntryAnnouncement(announcementStorefront, { locale: "fr" });
assert.equal(entryFallback.locale, "en");
assert.equal(entryFallback.direction, "ltr");
assert.equal(entryFallback.fallback, true);
assert.equal(entryFallback.requestedLocale, "fr");
assert.ok(entryFallback.text.startsWith("Entering "));
assert.equal(buildStorefrontEntryAnnouncement(announcementStorefront, null).locale, "en");
assert.equal(buildStorefrontEntryAnnouncement(announcementStorefront, { language: "he" }).locale, "he");

const singleShelf = buildStorefrontEntryAnnouncement(
  { name: "Bijou Stand", products: [announcementStorefront.products[1]] },
  { locale: "en" }
);
assert.ok(singleShelf.text.includes("1 item on the shelf"));
assert.ok(
  buildStorefrontEntryAnnouncement({ name: "Empty Booth", products: [] }, { locale: "en" }).text.includes(
    "no items on the shelves"
  )
);
assert.ok(
  buildStorefrontEntryAnnouncement({ name: "Empty Booth", products: [] }, { locale: "he" }).text.includes(
    "אין פריטים על המדפים"
  )
);

for (const bad of [
  null,
  undefined,
  {},
  { name: "   " },
  "atlantic-books",
  { name: "x".repeat(61) },
  { name: "Books", description: "x".repeat(241) },
  { name: "Books", products: "many" }
]) {
  const en = buildStorefrontEntryAnnouncement(bad, { locale: "en" });
  assert.equal(en.ok, false);
  assert.equal(en.available, false);
  assert.equal(en.text, "Storefront details unavailable.");
  assert.ok(en.errors.length > 0);
  const he = buildStorefrontEntryAnnouncement(bad, { locale: "he" });
  assert.equal(he.text, "פרטי החנות אינם זמינים.");
  assert.equal(he.direction, "rtl");
}

// Storefront item announcements.
const notebook = announcementStorefront.products[0];
const notebookSnapshot = clone(notebook);
const itemEn = buildStorefrontItemAnnouncement(notebook, { locale: "en" });
assert.equal(itemEn.ok, true);
assert.equal(itemEn.kind, "storefront-item");
assert.equal(itemEn.direction, "ltr");
assert.equal(
  itemEn.text,
  "\u2068Brooklyn Notebook\u2069. Price: 4 tokens. In stock: 24. Shipping: parcel, 320 g, ships from US."
);
assert.deepEqual(notebook, notebookSnapshot, "product must not be mutated");

const itemHe = buildStorefrontItemAnnouncement(notebook, { locale: "he" });
assert.equal(itemHe.locale, "he");
assert.equal(itemHe.direction, "rtl");
assert.ok(itemHe.text.includes("\u2068Brooklyn Notebook\u2069"));
assert.ok(itemHe.text.includes("מחיר: 4 אסימונים"));
assert.ok(itemHe.text.includes("במלאי: 24"));
assert.ok(itemHe.text.includes("משלוח: חבילה, 320 גרם"));
assert.ok(itemHe.text.includes("\u2068US\u2069"));

const lowStock = clone(notebook);
lowStock.physical.inStock = 2;
assert.ok(buildStorefrontItemAnnouncement(lowStock, { locale: "en" }).text.includes("Low stock: 2 left."));
assert.ok(buildStorefrontItemAnnouncement(lowStock, { locale: "he" }).text.includes("מלאי נמוך: נותרו 2."));

const outOfStock = clone(notebook);
outOfStock.physical.inStock = 0;
outOfStock.tokenPrice = 1;
assert.ok(buildStorefrontItemAnnouncement(outOfStock, { locale: "en" }).text.includes("Price: 1 token."));
assert.ok(buildStorefrontItemAnnouncement(outOfStock, { locale: "en" }).text.includes("Out of stock."));
assert.ok(buildStorefrontItemAnnouncement(outOfStock, { locale: "he" }).text.includes("אזל מהמלאי."));

const partialItem = buildStorefrontItemAnnouncement({ name: "Mystery Box", tokenPrice: 5 }, { locale: "en" });
assert.equal(partialItem.ok, true);
assert.ok(partialItem.text.includes("Price: 5 tokens."));
assert.ok(partialItem.text.includes("Stock details unavailable."));
assert.ok(partialItem.text.includes("Shipping details unavailable."));
const partialItemHe = buildStorefrontItemAnnouncement({ name: "Mystery Box" }, { locale: "he" });
assert.ok(partialItemHe.text.includes("פרטי המלאי אינם זמינים."));
assert.ok(partialItemHe.text.includes("פרטי המשלוח אינם זמינים."));

for (const bad of [
  null,
  undefined,
  {},
  { name: " " },
  7,
  { name: "Box", tokenPrice: -1 },
  { name: "Box", physical: "none" },
  { name: "Box", physical: { inStock: 1.5 } }
]) {
  const result = buildStorefrontItemAnnouncement(bad, { locale: "en" });
  assert.equal(result.ok, false);
  assert.equal(result.available, false);
  assert.equal(result.text, "Item details unavailable.");
  assert.ok(result.errors.length > 0);
}
assert.equal(buildStorefrontItemAnnouncement(notebook, { locale: "de" }).fallback, true);

// Avatar preview announcements.
const fantastical = createAvatarFromPreset("fantastical-horns");
const fantasticalSnapshot = clone(fantastical);
const avatarAnnouncementEn = buildAvatarPreviewAnnouncement(fantastical, { locale: "en" });
assert.equal(avatarAnnouncementEn.ok, true);
assert.equal(avatarAnnouncementEn.kind, "avatar-preview");
assert.equal(avatarAnnouncementEn.locale, "en");
assert.equal(avatarAnnouncementEn.direction, "ltr");
assert.ok(avatarAnnouncementEn.text.includes("\u2068Horned Wanderer\u2069"));
assert.ok(avatarAnnouncementEn.text.includes("athletic build"));
assert.ok(avatarAnnouncementEn.text.includes("1.9 meters tall"));
assert.ok(avatarAnnouncementEn.text.includes("Custom traits: curved horns, long tail, small fangs."));
assert.ok(avatarAnnouncementEn.text.includes("Accessory: Pendant necklace."));
assert.deepEqual(fantastical, fantasticalSnapshot, "avatar must not be mutated");

const avatarAnnouncementHe = buildAvatarPreviewAnnouncement(fantastical, { locale: "he" });
assert.equal(avatarAnnouncementHe.locale, "he");
assert.equal(avatarAnnouncementHe.direction, "rtl");
assert.ok(HEBREW_PATTERN.test(avatarAnnouncementHe.text));
assert.ok(avatarAnnouncementHe.text.includes("\u2068Horned Wanderer\u2069"));
assert.ok(avatarAnnouncementHe.text.includes("תצוגה מקדימה של אווטאר"));
assert.ok(avatarAnnouncementHe.text.includes("מבנה גוף ספורטיבי"));
assert.ok(avatarAnnouncementHe.text.includes("גובה 1.9 מטרים"));
assert.ok(avatarAnnouncementHe.text.includes("תכונות מיוחדות: קרניים מעוקלות, זנב ארוך, ניבים קטנים."));
assert.ok(avatarAnnouncementHe.text.includes("אביזרים: שרשרת עם תליון."));

const realistic = createAvatarFromPreset("realistic-everyday");
const realisticEn = buildAvatarPreviewAnnouncement(realistic, { locale: "en" });
assert.ok(realisticEn.text.includes("average build"));
assert.ok(realisticEn.text.includes("No custom traits."));
assert.ok(realisticEn.text.includes("No accessories."));
const realisticHe = buildAvatarPreviewAnnouncement(realistic, { locale: "he" });
assert.ok(realisticHe.text.includes("ללא תכונות מיוחדות."));
assert.ok(realisticHe.text.includes("ללא אביזרים."));

const expressive = withAvatarTraits(createAvatarFromPreset("realistic-expressive"), [
  { traitId: "horns", variantId: "spiral", color: "#aa8866", scale: 1.1 },
  { traitId: "tail", variantId: "fluffy", color: "#553322", scale: 1 }
]);
const expressiveEn = buildAvatarPreviewAnnouncement(expressive, { locale: "en" });
assert.ok(expressiveEn.text.includes("spiral horns, fluffy tail"));
assert.ok(expressiveEn.text.includes("Accessory: Round glasses."));
const expressiveHe = buildAvatarPreviewAnnouncement(expressive, { locale: "he" });
assert.ok(expressiveHe.text.includes("קרניים מסתלסלות"));
assert.ok(expressiveHe.text.includes("זנב שעיר"));
assert.ok(expressiveHe.text.includes("אביזרים: משקפיים עגולים"));

const unknownCustom = {
  displayName: "Mystery",
  body: {},
  face: {},
  traits: [{ traitId: "laser-eyes", variantId: "beam" }],
  accessories: [{ accessoryId: "hover-board" }]
};
const unknownEn = buildAvatarPreviewAnnouncement(unknownCustom, { locale: "en" });
assert.ok(unknownEn.text.includes("beam laser eyes"));
assert.ok(unknownEn.text.includes("Accessory: hover board."));
const unknownHe = buildAvatarPreviewAnnouncement(unknownCustom, { locale: "he" });
assert.ok(unknownHe.text.includes("beam laser eyes"));
assert.ok(unknownHe.text.includes("hover board"));

assert.ok(
  buildAvatarPreviewAnnouncement({ body: {}, face: {}, traits: [], accessories: [] }, { locale: "en" }).text.includes(
    "\u2068Unnamed avatar\u2069"
  )
);
assert.ok(
  buildAvatarPreviewAnnouncement({ body: {}, face: {}, traits: [], accessories: [] }, { locale: "he" }).text.includes(
    "\u2068אווטאר ללא שם\u2069"
  )
);

for (const bad of [
  null,
  undefined,
  [],
  "avatar",
  { displayName: "x".repeat(61) },
  { traits: Array.from({ length: 17 }, () => ({})) },
  { accessories: Array.from({ length: 9 }, () => ({})) }
]) {
  const en = buildAvatarPreviewAnnouncement(bad, { locale: "en" });
  assert.equal(en.ok, false);
  assert.equal(en.available, false);
  assert.equal(en.text, "Avatar preview unavailable.");
  const he = buildAvatarPreviewAnnouncement(bad, { locale: "he" });
  assert.equal(he.ok, false);
  assert.equal(he.direction, "rtl");
  assert.equal(he.text, "תצוגה מקדימה של אווטאר אינה זמינה.");
}

const avatarFallback = buildAvatarPreviewAnnouncement(fantastical, { locale: "es-MX" });
assert.equal(avatarFallback.locale, "en");
assert.equal(avatarFallback.direction, "ltr");
assert.equal(avatarFallback.fallback, true);
assert.equal(avatarFallback.requestedLocale, "es-MX");

// Output stays concise, grammatical, and free of leaked internals.
for (const sample of [entryEn, entryHe, itemEn, itemHe, avatarAnnouncementEn, avatarAnnouncementHe]) {
  assert.ok(sample.text.length > 0 && sample.text.length <= 320, `announcement must stay concise: ${sample.text}`);
  assert.ok(sample.text.endsWith("."), `announcement must end with a period: ${sample.text}`);
  assert.ok(!/\s{2,}/.test(sample.text), `announcement must not contain repeated spaces: ${sample.text}`);
  assert.ok(!/undefined|NaN|\[object/.test(sample.text), `announcement must not leak internals: ${sample.text}`);
}
const longEntry = buildStorefrontEntryAnnouncement(
  { name: "A Very Long Shop Name That Fits", description: "x".repeat(240), products: [] },
  { locale: "en" }
);
assert.ok(longEntry.text.length <= 320);
assert.ok(longEntry.text.endsWith("."));

console.log(
  "Spatial description tests OK: bilingual RTL/LTR storefront and avatar text, bidi isolation, Hebrew labels for every trait/accessory, bounded input validation, and locale-aware storefront/item/avatar announcements."
);
