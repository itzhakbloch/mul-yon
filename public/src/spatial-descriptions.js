// Bilingual (English/Hebrew) spatial screen-reader descriptions.
// Pure and platform-neutral: no DOM, storage, network, or WebGL.
// Text is descriptive only; RTL output keeps embedded display names in bidi
// isolates so a Latin storefront or avatar name does not reorder the sentence.

import {
  AVATAR_ACCESSORIES,
  AVATAR_TRAITS,
  validateAvatar
} from "./avatar-builder.js";

export const SPATIAL_DESCRIPTIONS_VERSION = 1;
export const SPATIAL_LANGUAGES = Object.freeze(["en", "he"]);
export const SPATIAL_MAX_DISTANCE_METERS = 500;
export const SPATIAL_DIRECTIONS = Object.freeze(["ahead", "left", "right", "behind"]);
export const SPATIAL_SIDES = Object.freeze(["left", "right"]);
export const SPATIAL_OPEN_STATES = Object.freeze(["open", "closed", "unknown"]);

const FSI = "\u2068";
const PDI = "\u2069";
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const STOREFRONT_KEYS = new Set([
  "storefrontId",
  "name",
  "category",
  "side",
  "distanceMeters",
  "direction",
  "entrance",
  "level",
  "openState"
]);
const OPTIONAL_STOREFRONT_KEYS = new Set(["category", "level", "openState"]);

const CATEGORY_LABELS_HE = Object.freeze({
  diner: "דיינר",
  barber: "מספרה",
  records: "חנות תקליטים",
  laundromat: "מכבסה",
  pharmacy: "בית מרקחת",
  grocer: "מכולת",
  cinema: "קולנוע",
  arcade: "ארקייד",
  bookstore: "חנות ספרים",
  cafe: "בית קפה",
  home: "בית",
  shop: "חנות"
});

const BUILD_LABELS = Object.freeze({
  slim: { en: "slim", he: "רזה" },
  average: { en: "average", he: "ממוצע" },
  athletic: { en: "athletic", he: "ספורטיבי" },
  curvy: { en: "curvy", he: "מעוגל" },
  broad: { en: "broad", he: "רחב" }
});
const FACE_SHAPE_LABELS = Object.freeze({
  oval: { en: "oval", he: "סגלגל" },
  round: { en: "round", he: "עגול" },
  square: { en: "square", he: "מרובע" },
  heart: { en: "heart-shaped", he: "בצורת לב" },
  diamond: { en: "diamond-shaped", he: "בצורת יהלום" },
  long: { en: "long", he: "מוארך" }
});
const EYE_SHAPE_LABELS = Object.freeze({
  almond: { en: "almond", he: "שקדיים" },
  round: { en: "round", he: "עגולים" },
  hooded: { en: "hooded", he: "כבדי עפעף" },
  wide: { en: "wide", he: "רחבים" },
  upturned: { en: "upturned", he: "זוויתיים כלפי מעלה" },
  downturned: { en: "downturned", he: "זוויתיים כלפי מטה" }
});
const HAIR_LABELS = Object.freeze({
  "short-cropped": { en: "short-cropped hair", he: "שיער קצר" },
  "wavy-shoulder": { en: "shoulder-length wavy hair", he: "שיער גלי עד הכתפיים" },
  "curly-volume": { en: "voluminous curly hair", he: "שיער מתולתל ונפחי" },
  "straight-long": { en: "long straight hair", he: "שיער חלק ארוך" },
  braided: { en: "braided hair", he: "שיער אסוף בצמות" },
  buzzed: { en: "buzzed hair", he: "שיער קצוץ" },
  bald: { en: "a bald head", he: "ראש קרח" }
});
const TRAIT_LABELS_HE = Object.freeze({
  horns: "קרניים",
  tail: "זנב",
  fangs: "ניבים",
  ears: "אוזניים",
  wings: "כנפיים",
  claws: "טפרים",
  scales: "קשקשים",
  antlers: "קרני אייל",
  fins: "סנפירים",
  whiskers: "שפמים"
});
const ACCESSORY_LABELS_HE = Object.freeze({
  "glasses-round": "משקפיים עגולים",
  "glasses-square": "משקפיים מרובעים",
  "earrings-hoop": "עגילי חישוק",
  "necklace-pendant": "שרשרת עם תליון",
  "hat-beanie": "כובע גרב",
  "scarf-light": "צעיף קל",
  "bag-shoulder": "תיק כתף"
});
const SLOT_PHRASES = Object.freeze({
  head: { en: "on the head", he: "על הראש" },
  body: { en: "on the body", he: "על הגוף" },
  mouth: { en: "at the mouth", he: "בפה" },
  back: { en: "on the back", he: "על הגב" },
  hands: { en: "on the hands", he: "על הידיים" },
  face: { en: "on the face", he: "על הפנים" },
  ears: { en: "on the ears", he: "על האוזניים" },
  neck: { en: "around the neck", he: "על הצוואר" }
});
const DIRECTION_LABELS = Object.freeze({
  ahead: { en: "ahead", he: "לפניך" },
  left: { en: "to your left", he: "משמאלך" },
  right: { en: "to your right", he: "מימינך" },
  behind: { en: "behind you", he: "מאחוריך" }
});
const ENTRANCE_LABELS = Object.freeze({
  ahead: { en: "faces you", he: "מולך" },
  left: { en: "opens to your left", he: "נפתחת משמאלך" },
  right: { en: "opens to your right", he: "נפתחת מימינך" },
  behind: { en: "is behind you", he: "מאחוריך" }
});

const TRAIT_BY_ID = new Map(AVATAR_TRAITS.map(trait => [trait.traitId, trait]));
const ACCESSORY_BY_ID = new Map(AVATAR_ACCESSORIES.map(accessory => [accessory.accessoryId, accessory]));

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string" || CONTROL_CHARS.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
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

function isolate(text) {
  return `${FSI}${text}${PDI}`;
}

export function normalizeSpatialLanguage(value) {
  if (typeof value !== "string") return "";
  const normalized = value.trim().toLowerCase();
  if (normalized === "en" || normalized === "en-us" || normalized === "english") return "en";
  if (normalized === "he" || normalized === "he-il" || normalized === "hebrew") return "he";
  return "";
}

export function getSpatialTextDirection(language) {
  return normalizeSpatialLanguage(language) === "he" ? "rtl" : "ltr";
}

function success(kind, language, text) {
  return {
    version: SPATIAL_DESCRIPTIONS_VERSION,
    ok: true,
    kind,
    language,
    direction: getSpatialTextDirection(language),
    text,
    errors: []
  };
}

function failure(kind, language, errors) {
  return {
    version: SPATIAL_DESCRIPTIONS_VERSION,
    ok: false,
    kind,
    language,
    direction: getSpatialTextDirection(language),
    text: "",
    errors
  };
}

function resolveLanguage(options, errors) {
  const requested = isPlainObject(options) && options.language !== undefined ? options.language : "en";
  const language = normalizeSpatialLanguage(requested);
  if (!language) errors.push("language: expected en or he");
  return language || "en";
}

function formatMeters(value, language) {
  const rounded = Math.round(value * 10) / 10;
  const display = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  if (language === "he") return rounded === 1 ? "מטר אחד" : `${display} מטרים`;
  return rounded === 1 ? "1 meter" : `${display} meters`;
}

function formatDistance(value, language) {
  if (value < 0.5) return language === "he" ? "כאן ממש" : "right here";
  const meters = formatMeters(value, language);
  return language === "he" ? `במרחק ${meters}` : meters;
}

function formatLevel(level, language) {
  if (language === "he") {
    if (level === 0) return "במפלס הרחוב";
    return level > 0 ? `במפלס ${level}` : `במרתף ${Math.abs(level)}`;
  }
  if (level === 0) return "at street level";
  return level > 0 ? `at level ${level}` : `at basement level ${Math.abs(level)}`;
}

function formatOpenState(openState, language) {
  if (language === "he") {
    if (openState === "open") return "והיא פתוחה";
    if (openState === "closed") return "והיא סגורה כרגע";
    return "; שעות הפתיחה אינן ידועות";
  }
  if (openState === "open") return "and is open";
  if (openState === "closed") return "and is currently closed";
  return "; opening hours are unknown";
}

function validateStorefrontInput(storefront) {
  const errors = [];
  if (!isPlainObject(storefront)) return ["storefront: expected a plain object"];
  checkKeys(storefront, STOREFRONT_KEYS, "storefront", errors, OPTIONAL_STOREFRONT_KEYS);
  if (typeof storefront.storefrontId !== "string" || storefront.storefrontId.length > 48 || !ID_PATTERN.test(storefront.storefrontId)) {
    errors.push("storefront.storefrontId: expected a kebab-case identifier");
  }
  if (!isBoundedText(storefront.name, 2, 60)) errors.push("storefront.name: expected 2-60 printable characters");
  if ("category" in storefront && !isBoundedText(storefront.category, 2, 40)) {
    errors.push("storefront.category: expected 2-40 printable characters");
  }
  if (!SPATIAL_SIDES.includes(storefront.side)) errors.push("storefront.side: expected left or right");
  if (typeof storefront.distanceMeters !== "number" || !Number.isFinite(storefront.distanceMeters)
    || storefront.distanceMeters < 0 || storefront.distanceMeters > SPATIAL_MAX_DISTANCE_METERS) {
    errors.push(`storefront.distanceMeters: expected a number from 0 to ${SPATIAL_MAX_DISTANCE_METERS}`);
  }
  if (!SPATIAL_DIRECTIONS.includes(storefront.direction)) errors.push("storefront.direction: expected ahead, left, right, or behind");
  if (!SPATIAL_DIRECTIONS.includes(storefront.entrance)) errors.push("storefront.entrance: expected ahead, left, right, or behind");
  if ("level" in storefront && (!Number.isInteger(storefront.level) || storefront.level < -3 || storefront.level > 20)) {
    errors.push("storefront.level: expected an integer from -3 to 20");
  }
  if ("openState" in storefront && !SPATIAL_OPEN_STATES.includes(storefront.openState)) {
    errors.push("storefront.openState: expected open, closed, or unknown");
  }
  return errors;
}

export function describeStorefrontSpatially(storefront, options = {}) {
  const errors = [];
  const language = resolveLanguage(options, errors);
  errors.push(...validateStorefrontInput(storefront));
  if (errors.length) return failure("storefront", language, errors);
  const category = storefront.category ?? "shop";
  const level = storefront.level ?? 0;
  const openState = storefront.openState ?? "unknown";
  const name = isolate(storefront.name.trim());
  const categoryText = language === "he"
    ? (CATEGORY_LABELS_HE[category.toLowerCase()] || isolate(category))
    : category;
  const sideText = language === "he"
    ? `בצד ${storefront.side === "left" ? "שמאל" : "ימין"} של הרחוב`
    : `on the ${storefront.side} side of the street`;
  const distanceText = formatDistance(storefront.distanceMeters, language);
  const directionText = DIRECTION_LABELS[storefront.direction][language];
  const entranceText = ENTRANCE_LABELS[storefront.entrance][language];
  const levelText = formatLevel(level, language);
  const openText = formatOpenState(openState, language);
  const locationText = storefront.distanceMeters < 0.5
    ? (language === "he" ? "נמצא כאן ממש" : "is right here")
    : (language === "he" ? `${distanceText} ${directionText}` : `is ${distanceText} ${directionText}`);
  const text = language === "he"
    ? `${name} (${categoryText}) ${locationText}, ${sideText}, ${levelText}. הכניסה ${entranceText} ${openText}.`
    : `${name} (${categoryText}) ${locationText}, ${sideText}, ${levelText}. The entrance ${entranceText} ${openText}.`;
  return success("storefront", language, text);
}

export function describeAvatarSpatially(avatar, options = {}) {
  const errors = [];
  const language = resolveLanguage(options, errors);
  errors.push(...validateAvatar(avatar));
  if (errors.length) return failure("avatar", language, errors);
  const name = isolate(avatar.displayName.trim());
  const build = BUILD_LABELS[avatar.body.build][language];
  const faceShape = FACE_SHAPE_LABELS[avatar.face.faceShape][language];
  const eyeShape = EYE_SHAPE_LABELS[avatar.face.eyeShape][language];
  const hair = HAIR_LABELS[avatar.body.hair.styleId][language];
  const height = formatMeters(avatar.body.heightMeters, language);
  const traitPhrases = avatar.traits.map(trait => {
    const catalog = TRAIT_BY_ID.get(trait.traitId);
    const label = language === "he" ? (TRAIT_LABELS_HE[trait.traitId] || catalog.label) : catalog.label;
    return `${label} ${SLOT_PHRASES[catalog.slot][language]}`;
  });
  const accessoryPhrases = avatar.accessories.map(accessory => {
    const catalog = ACCESSORY_BY_ID.get(accessory.accessoryId);
    const label = language === "he" ? (ACCESSORY_LABELS_HE[accessory.accessoryId] || catalog.label) : catalog.label;
    return `${label} ${SLOT_PHRASES[catalog.slot][language]}`;
  });
  const traitsText = traitPhrases.length ? traitPhrases.join(", ") : (language === "he" ? "ללא" : "none");
  const accessoriesText = accessoryPhrases.length ? accessoryPhrases.join(", ") : (language === "he" ? "ללא" : "none");
  const text = language === "he"
    ? `אווטאר ${name}: גובה ${height}, מבנה גוף ${build}, פנים ${faceShape}, עיניים ${eyeShape}, ${hair}. תכונות אקספרסיביות: ${traitsText}. אביזרים: ${accessoriesText}.`
    : `Avatar ${name}: ${height} tall, ${build} build, ${faceShape} face, ${eyeShape} eyes, ${hair}. Expressive traits: ${traitsText}. Accessories: ${accessoriesText}.`;
  return success("avatar", language, text);
}

export function describeStorefrontBilingually(storefront) {
  return {
    en: describeStorefrontSpatially(storefront, { language: "en" }),
    he: describeStorefrontSpatially(storefront, { language: "he" })
  };
}

export function describeAvatarBilingually(avatar) {
  return {
    en: describeAvatarSpatially(avatar, { language: "en" }),
    he: describeAvatarSpatially(avatar, { language: "he" })
  };
}

// ---- Locale-aware scene announcements (ported from fix/issue-5) ----
// These helpers follow the module's success envelope while accepting either
// `{ locale }` (the original announcement API) or `{ language }` (description
// convention). Embedded display names stay bidi-isolated.

export const SPATIAL_LOCALES = Object.freeze(["en", "he"]);
export const SPATIAL_FALLBACK_LOCALE = "en";
export const MAX_ANNOUNCEMENT_LENGTH = 320;

const HEBREW_LANGUAGE_ALIASES = Object.freeze({ iw: "he" });
const HEBREW_DELIVERY_LABELS = Object.freeze({
  letter: "מכתב",
  parcel: "חבילה",
  freight: "מטען"
});
// Hebrew adjectives are keyed per trait so gender and number agree with the noun.
const HEBREW_TRAIT_VARIANT_LABELS = Object.freeze({
  horns: Object.freeze({ curved: "מעוקלות", straight: "ישרות", spiral: "מסתלסלות", short: "קצרות" }),
  tail: Object.freeze({ long: "ארוך", short: "קצר", fluffy: "שעיר", tufted: "עם ציצית" }),
  fangs: Object.freeze({ small: "קטנים", prominent: "בולטים" }),
  ears: Object.freeze({ pointed: "מחודדות", round: "עגולות", long: "ארוכות" }),
  wings: Object.freeze({ feather: "בעלות נוצות", membrane: "קרומיות", small: "קטנות" }),
  claws: Object.freeze({ soft: "רכים", sharp: "חדים" }),
  scales: Object.freeze({ fine: "עדינים", bold: "בולטים" }),
  antlers: Object.freeze({ branching: "מסתעפות", simple: "פשוטות" }),
  fins: Object.freeze({ dorsal: "גביים", side: "צדדיים" }),
  whiskers: Object.freeze({ short: "קצרים", long: "ארוכים" })
});
const UNAVAILABLE_TEXT = Object.freeze({
  en: Object.freeze({
    storefront: "Storefront details unavailable.",
    item: "Item details unavailable.",
    avatar: "Avatar preview unavailable."
  }),
  he: Object.freeze({
    storefront: "פרטי החנות אינם זמינים.",
    item: "פרטי הפריט אינם זמינים.",
    avatar: "תצוגה מקדימה של אווטאר אינה זמינה."
  })
});

function cleanText(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function lowerFirst(text) {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : "";
}

function humanizeId(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[-_]+/g, " ").trim().toLowerCase();
}

function ensureSentence(text) {
  if (!text) return "";
  return /[.!?׃]$/.test(text) ? text : `${text}.`;
}

function boundAnnouncement(text) {
  if (text.length <= MAX_ANNOUNCEMENT_LENGTH) return text;
  const cut = text
    .slice(0, MAX_ANNOUNCEMENT_LENGTH - 1)
    .replace(/\s+\S*$/, "")
    .replace(/[.\s]+$/, "");
  return `${cut}.`;
}

export function resolveSpatialLocale(locale) {
  const requestedLocale = typeof locale === "string" ? locale.trim() : "";
  const match = /^([A-Za-z]{2,3})(?:[-_].*)?$/.exec(requestedLocale);
  const language = match ? match[1].toLowerCase() : "";
  const normalized = HEBREW_LANGUAGE_ALIASES[language] || language;
  const supported = SPATIAL_LANGUAGES.includes(normalized);
  const resolved = supported ? normalized : SPATIAL_FALLBACK_LOCALE;
  return {
    requestedLocale,
    locale: resolved,
    languageTag: resolved,
    direction: getSpatialTextDirection(resolved),
    fallback: !supported
  };
}

function resolveAnnouncementLocale(options) {
  if (!isPlainObject(options)) return resolveSpatialLocale("en");
  const requested = options.locale !== undefined ? options.locale : options.language;
  return resolveSpatialLocale(requested === undefined ? "en" : requested);
}

function announcement(kind, resolved, text, errors = []) {
  const ok = errors.length === 0;
  return {
    version: SPATIAL_DESCRIPTIONS_VERSION,
    ok,
    available: ok,
    kind,
    language: resolved.locale,
    locale: resolved.locale,
    requestedLocale: resolved.requestedLocale,
    fallback: resolved.fallback,
    direction: getSpatialTextDirection(resolved.locale),
    text: ok ? boundAnnouncement(text) : text,
    errors
  };
}

function englishItemCount(count) {
  if (count === 0) return "no items on the shelves";
  if (count === 1) return "1 item on the shelf";
  return `${count} items on the shelves`;
}

function hebrewItemCount(count) {
  if (count === 0) return "אין פריטים על המדפים";
  if (count === 1) return "פריט אחד על המדף";
  return `${count} פריטים על המדפים`;
}

function englishTokenCount(count) {
  return count === 1 ? "1 token" : `${count} tokens`;
}

function hebrewTokenCount(count) {
  return count === 1 ? "אסימון אחד" : `${count} אסימונים`;
}

function validateStorefrontAnnouncementInput(storefront) {
  const errors = [];
  if (!isPlainObject(storefront)) return ["storefront: expected a plain object"];
  if (!isBoundedText(storefront.name, 2, 60)) errors.push("storefront.name: expected 2-60 printable characters");
  if ("description" in storefront && !isBoundedText(storefront.description, 0, 240)) {
    errors.push("storefront.description: expected at most 240 printable characters");
  }
  if ("products" in storefront && !Array.isArray(storefront.products)) {
    errors.push("storefront.products: expected an array");
  } else if (Array.isArray(storefront.products) && storefront.products.length > 64) {
    errors.push("storefront.products: at most 64 products are allowed");
  }
  return errors;
}

export function buildStorefrontEntryAnnouncement(storefront, options = {}) {
  const resolved = resolveAnnouncementLocale(options);
  const language = resolved.locale;
  const errors = validateStorefrontAnnouncementInput(storefront);
  if (errors.length) return announcement("storefront-entry", resolved, UNAVAILABLE_TEXT[language].storefront, errors);
  const products = Array.isArray(storefront.products)
    ? storefront.products.filter(product => isPlainObject(product))
    : [];
  const inStock = Math.min(
    999999,
    products.reduce(
      (total, product) =>
        total +
        (isPlainObject(product.physical) && Number.isInteger(product.physical.inStock) && product.physical.inStock > 0
          ? product.physical.inStock
          : 0),
      0
    )
  );
  const name = isolate(cleanText(storefront.name));
  const description = ensureSentence(cleanText(storefront.description));
  const segments = language === "he" ? [`כניסה אל ${name}.`] : [`Entering ${name}.`];
  if (description) segments.push(description);
  segments.push(
    language === "he"
      ? `${hebrewItemCount(products.length)}, סה״כ במלאי: ${inStock}.`
      : `${englishItemCount(products.length)}, ${inStock} in stock.`
  );
  return announcement("storefront-entry", resolved, segments.join(" "));
}

function validateItemAnnouncementInput(product) {
  const errors = [];
  if (!isPlainObject(product)) return ["product: expected a plain object"];
  if (!isBoundedText(product.name, 2, 60)) errors.push("product.name: expected 2-60 printable characters");
  if (
    "tokenPrice" in product &&
    (!Number.isInteger(product.tokenPrice) || product.tokenPrice < 0 || product.tokenPrice > 100000)
  ) {
    errors.push("product.tokenPrice: expected an integer from 0 to 100000");
  }
  if ("physical" in product && product.physical !== null && !isPlainObject(product.physical)) {
    errors.push("product.physical: expected a plain object or null");
  }
  if (isPlainObject(product.physical)) {
    const physical = product.physical;
    if ("inStock" in physical && (!Number.isInteger(physical.inStock) || physical.inStock < 0 || physical.inStock > 999999)) {
      errors.push("product.physical.inStock: expected an integer from 0 to 999999");
    }
    if ("weightGrams" in physical && (!Number.isInteger(physical.weightGrams) || physical.weightGrams < 1 || physical.weightGrams > 1000000)) {
      errors.push("product.physical.weightGrams: expected an integer from 1 to 1000000");
    }
    if ("deliveryClass" in physical && !isBoundedText(physical.deliveryClass, 2, 40)) {
      errors.push("product.physical.deliveryClass: expected 2-40 printable characters");
    }
    if ("shipsFrom" in physical && !isBoundedText(physical.shipsFrom, 2, 80)) {
      errors.push("product.physical.shipsFrom: expected 2-80 printable characters");
    }
  }
  return errors;
}

export function buildStorefrontItemAnnouncement(product, options = {}) {
  const resolved = resolveAnnouncementLocale(options);
  const language = resolved.locale;
  const errors = validateItemAnnouncementInput(product);
  if (errors.length) return announcement("storefront-item", resolved, UNAVAILABLE_TEXT[language].item, errors);
  const segments = [ensureSentence(isolate(cleanText(product.name)))];
  const hasPrice = Number.isInteger(product.tokenPrice) && product.tokenPrice >= 0;
  const physical = isPlainObject(product.physical) ? product.physical : null;
  const hasStock = Boolean(physical) && Number.isInteger(physical.inStock) && physical.inStock >= 0;
  const hasShipping =
    Boolean(physical) &&
    typeof physical.deliveryClass === "string" &&
    physical.deliveryClass.trim() !== "" &&
    Number.isInteger(physical.weightGrams) &&
    physical.weightGrams > 0 &&
    typeof physical.shipsFrom === "string" &&
    physical.shipsFrom.trim() !== "";
  if (language === "he") {
    if (hasPrice) segments.push(ensureSentence(`מחיר: ${hebrewTokenCount(product.tokenPrice)}`));
    if (hasStock) {
      if (physical.inStock === 0) segments.push("אזל מהמלאי.");
      else if (physical.inStock <= 3) segments.push(ensureSentence(`מלאי נמוך: נותרו ${physical.inStock}`));
      else segments.push(ensureSentence(`במלאי: ${physical.inStock}`));
    } else {
      segments.push("פרטי המלאי אינם זמינים.");
    }
    if (hasShipping) {
      const deliveryClass = HEBREW_DELIVERY_LABELS[physical.deliveryClass] || humanizeId(physical.deliveryClass);
      segments.push(
        ensureSentence(
          `משלוח: ${deliveryClass}, ${physical.weightGrams} גרם, נשלח מ-${isolate(cleanText(physical.shipsFrom))}`
        )
      );
    } else {
      segments.push("פרטי המשלוח אינם זמינים.");
    }
  } else {
    if (hasPrice) segments.push(ensureSentence(`Price: ${englishTokenCount(product.tokenPrice)}`));
    if (hasStock) {
      if (physical.inStock === 0) segments.push("Out of stock.");
      else if (physical.inStock <= 3) segments.push(ensureSentence(`Low stock: ${physical.inStock} left`));
      else segments.push(ensureSentence(`In stock: ${physical.inStock}`));
    } else {
      segments.push("Stock details unavailable.");
    }
    if (hasShipping) {
      const deliveryClass = humanizeId(physical.deliveryClass) || "standard";
      segments.push(
        ensureSentence(
          `Shipping: ${deliveryClass}, ${physical.weightGrams} g, ships from ${cleanText(physical.shipsFrom)}`
        )
      );
    } else {
      segments.push("Shipping details unavailable.");
    }
  }
  return announcement("storefront-item", resolved, segments.join(" "));
}

function englishTraitPhrase(trait) {
  if (!isPlainObject(trait)) return "";
  const traitId = cleanText(trait.traitId);
  if (!traitId) return "";
  const catalog = TRAIT_BY_ID.get(traitId);
  const traitLabel = catalog ? lowerFirst(catalog.label) : humanizeId(traitId);
  const variantLabel = humanizeId(trait.variantId);
  return variantLabel ? `${variantLabel} ${traitLabel}` : traitLabel;
}

function hebrewTraitPhrase(trait) {
  if (!isPlainObject(trait)) return "";
  const traitId = cleanText(trait.traitId);
  if (!traitId) return "";
  const traitLabel = TRAIT_LABELS_HE[traitId];
  const variantLabel = HEBREW_TRAIT_VARIANT_LABELS[traitId]?.[cleanText(trait.variantId)] || humanizeId(trait.variantId);
  if (!traitLabel) {
    const fallbackLabel = humanizeId(traitId);
    return variantLabel ? `${variantLabel} ${fallbackLabel}` : fallbackLabel;
  }
  return variantLabel ? `${traitLabel} ${variantLabel}` : traitLabel;
}

function accessoryIdOf(accessory) {
  if (typeof accessory === "string") return cleanText(accessory);
  if (isPlainObject(accessory)) return cleanText(accessory.accessoryId);
  return "";
}

function englishAccessoryLabel(accessoryId) {
  return ACCESSORY_BY_ID.get(accessoryId)?.label ?? humanizeId(accessoryId);
}

function hebrewAccessoryLabel(accessoryId) {
  return ACCESSORY_LABELS_HE[accessoryId] ?? humanizeId(accessoryId);
}

function validateAvatarPreviewInput(avatar) {
  const errors = [];
  if (!isPlainObject(avatar)) return ["avatar: expected a plain object"];
  if ("displayName" in avatar && !isBoundedText(avatar.displayName, 0, 60)) {
    errors.push("avatar.displayName: expected at most 60 printable characters");
  }
  if ("body" in avatar && !isPlainObject(avatar.body)) errors.push("avatar.body: expected a plain object");
  if ("face" in avatar && !isPlainObject(avatar.face)) errors.push("avatar.face: expected a plain object");
  if ("traits" in avatar && (!Array.isArray(avatar.traits) || avatar.traits.length > 16)) {
    errors.push("avatar.traits: expected an array of at most 16 traits");
  }
  if ("accessories" in avatar && (!Array.isArray(avatar.accessories) || avatar.accessories.length > 8)) {
    errors.push("avatar.accessories: expected an array of at most 8 accessories");
  }
  return errors;
}

export function buildAvatarPreviewAnnouncement(avatar, options = {}) {
  const resolved = resolveAnnouncementLocale(options);
  const language = resolved.locale;
  const errors = validateAvatarPreviewInput(avatar);
  if (errors.length) return announcement("avatar-preview", resolved, UNAVAILABLE_TEXT[language].avatar, errors);

  const body = isPlainObject(avatar.body) ? avatar.body : {};
  const face = isPlainObject(avatar.face) ? avatar.face : {};
  const traits = Array.isArray(avatar.traits) ? avatar.traits : [];
  const accessories = Array.isArray(avatar.accessories) ? avatar.accessories : [];
  const rawName = cleanText(avatar.displayName);

  let text;
  if (language === "he") {
    const name = isolate(rawName || "אווטאר ללא שם");
    const details = [];
    if (BUILD_LABELS[body.build]) details.push(`מבנה גוף ${BUILD_LABELS[body.build].he}`);
    if (isFiniteNumber(body.heightMeters)) details.push(`גובה ${formatMeters(body.heightMeters, "he")}`);
    if (isPlainObject(body.hair) && HAIR_LABELS[body.hair.styleId]) details.push(`שיער: ${HAIR_LABELS[body.hair.styleId].he}`);
    if (FACE_SHAPE_LABELS[face.faceShape]) details.push(`פנים: ${FACE_SHAPE_LABELS[face.faceShape].he}`);
    const segments = [
      details.length
        ? ensureSentence(`תצוגה מקדימה של אווטאר ${name}: ${details.join(", ")}`)
        : ensureSentence(`תצוגה מקדימה של אווטאר ${name}`)
    ];
    const traitPhrases = traits.map(hebrewTraitPhrase).filter(Boolean);
    segments.push(traitPhrases.length ? ensureSentence(`תכונות מיוחדות: ${traitPhrases.join(", ")}`) : "ללא תכונות מיוחדות.");
    const accessoryLabels = accessories.map(accessoryIdOf).filter(Boolean).map(hebrewAccessoryLabel);
    segments.push(accessoryLabels.length ? ensureSentence(`אביזרים: ${accessoryLabels.join(", ")}`) : "ללא אביזרים.");
    text = segments.join(" ");
  } else {
    const name = isolate(rawName || "Unnamed avatar");
    const details = [];
    if (BUILD_LABELS[body.build]) details.push(`${BUILD_LABELS[body.build].en} build`);
    if (isFiniteNumber(body.heightMeters)) details.push(`${formatMeters(body.heightMeters, "en")} tall`);
    if (isPlainObject(body.hair) && HAIR_LABELS[body.hair.styleId]) details.push(`hair: ${HAIR_LABELS[body.hair.styleId].en}`);
    if (FACE_SHAPE_LABELS[face.faceShape]) details.push(`face: ${FACE_SHAPE_LABELS[face.faceShape].en}`);
    const segments = [
      details.length
        ? ensureSentence(`Previewing avatar ${name}: ${details.join(", ")}`)
        : ensureSentence(`Previewing avatar ${name}`)
    ];
    const traitPhrases = traits.map(englishTraitPhrase).filter(Boolean);
    segments.push(traitPhrases.length ? ensureSentence(`Custom traits: ${traitPhrases.join(", ")}`) : "No custom traits.");
    const accessoryLabels = accessories.map(accessoryIdOf).filter(Boolean).map(englishAccessoryLabel);
    segments.push(
      accessoryLabels.length
        ? ensureSentence(`${accessoryLabels.length === 1 ? "Accessory" : "Accessories"}: ${accessoryLabels.join(", ")}`)
        : "No accessories."
    );
    text = segments.join(" ");
  }
  return announcement("avatar-preview", resolved, text);
}
