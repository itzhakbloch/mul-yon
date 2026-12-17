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
