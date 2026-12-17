// Education localization hooks (M3).
// Pure, DOM-free and dependency-free: maps canonical schema vocabulary to
// display labels plus RTL/LTR direction hints. Records and state keep using
// the canonical values from schema.js; only presentation goes through this
// adapter. No external dependencies.

import { ACCESSIBILITY_FEATURES, AGE_BANDS, CAMPUS_TYPES, MASTERY_LEVELS } from "./schema.js";

export const EDUCATION_LOCALES = Object.freeze(["en", "he"]);

const LOCALE_DIRECTIONS = Object.freeze({ en: "ltr", he: "rtl" });

const CAMPUS_TYPE_LABELS = Object.freeze({
  en: Object.freeze({
    school: "School",
    university: "University",
    library: "Library",
    laboratory: "Laboratory",
    workshop: "Workshop",
    "study-hall": "Study hall"
  }),
  he: Object.freeze({
    school: "בית ספר",
    university: "אוניברסיטה",
    library: "ספרייה",
    laboratory: "מעבדה",
    workshop: "סדנה",
    "study-hall": "אולם לימודים"
  })
});

const MASTERY_LEVEL_LABELS = Object.freeze({
  en: Object.freeze({
    exploring: "Exploring",
    developing: "Developing",
    secure: "Secure",
    mastered: "Mastered"
  }),
  he: Object.freeze({
    exploring: "בחקירה",
    developing: "בהתפתחות",
    secure: "יציב",
    mastered: "שולט"
  })
});

const AGE_BAND_LABELS = Object.freeze({
  en: Object.freeze({
    "early-childhood": "Early childhood",
    primary: "Primary",
    middle: "Middle school",
    teen: "Teen",
    adult: "Adult"
  }),
  he: Object.freeze({
    "early-childhood": "גיל הרך",
    primary: "יסודי",
    middle: "חטיבת ביניים",
    teen: "נוער",
    adult: "מבוגרים"
  })
});

const ACCESSIBILITY_FEATURE_LABELS = Object.freeze({
  en: Object.freeze({
    captions: "Captions",
    "screen-reader": "Screen reader",
    "high-contrast": "High contrast",
    "sign-language": "Sign language",
    "audio-description": "Audio description"
  }),
  he: Object.freeze({
    captions: "כתוביות",
    "screen-reader": "קורא מסך",
    "high-contrast": "ניגודיות גבוהה",
    "sign-language": "שפת סימנים",
    "audio-description": "תיאור קולי"
  })
});

function isSupportedLocale(locale) {
  return typeof locale === "string" && EDUCATION_LOCALES.includes(locale);
}

function resolveLabel(table, allowed, value) {
  if (typeof value !== "string" || !allowed.includes(value)) return null;
  return table[value] || null;
}

export function createEducationLocaleAdapter(locale) {
  if (!isSupportedLocale(locale)) return null;
  return {
    locale,
    direction: LOCALE_DIRECTIONS[locale],
    campusTypeLabels: { ...CAMPUS_TYPE_LABELS[locale] },
    masteryLevelLabels: { ...MASTERY_LEVEL_LABELS[locale] },
    ageBandLabels: { ...AGE_BAND_LABELS[locale] },
    accessibilityFeatureLabels: { ...ACCESSIBILITY_FEATURE_LABELS[locale] },
    resolveCampusType(campusType) {
      return resolveLabel(CAMPUS_TYPE_LABELS[locale], CAMPUS_TYPES, campusType);
    },
    resolveMasteryLevel(masteryLevel) {
      return resolveLabel(MASTERY_LEVEL_LABELS[locale], MASTERY_LEVELS, masteryLevel);
    },
    resolveAgeBand(ageBand) {
      return resolveLabel(AGE_BAND_LABELS[locale], AGE_BANDS, ageBand);
    },
    resolveAccessibilityFeature(feature) {
      return resolveLabel(ACCESSIBILITY_FEATURE_LABELS[locale], ACCESSIBILITY_FEATURES, feature);
    }
  };
}

export function resolveEducationDirection(locale) {
  return isSupportedLocale(locale) ? LOCALE_DIRECTIONS[locale] : null;
}

export function resolveEducationCampusType(campusType, locale = "en") {
  const adapter = createEducationLocaleAdapter(locale);
  return adapter ? adapter.resolveCampusType(campusType) : null;
}

export function resolveEducationMasteryLevel(masteryLevel, locale = "en") {
  const adapter = createEducationLocaleAdapter(locale);
  return adapter ? adapter.resolveMasteryLevel(masteryLevel) : null;
}

export function resolveEducationAgeBand(ageBand, locale = "en") {
  const adapter = createEducationLocaleAdapter(locale);
  return adapter ? adapter.resolveAgeBand(ageBand) : null;
}

export function resolveEducationAccessibilityFeature(feature, locale = "en") {
  const adapter = createEducationLocaleAdapter(locale);
  return adapter ? adapter.resolveAccessibilityFeature(feature) : null;
}
