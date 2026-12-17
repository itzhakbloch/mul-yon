// Moderation localization hooks (M3).
// Pure, DOM-free and dependency-free: maps canonical reason codes and zone
// tags from schema.js to display labels. Records, requests, and state keep
// using canonical codes; only presentation goes through this adapter.

import { REASON_CODES, CONTEXT_ZONE_TYPES } from "./schema.js";

export const MODERATION_LOCALES = Object.freeze(["en", "he"]);

const LOCALE_DIRECTIONS = Object.freeze({ en: "ltr", he: "rtl" });

const REASON_CODE_LABELS = Object.freeze({
  en: Object.freeze({
    harassment: "Harassment",
    "hate-speech": "Hate speech",
    spam: "Spam",
    fraud: "Fraud",
    impersonation: "Impersonation",
    safety: "Safety",
    other: "Other"
  }),
  he: Object.freeze({
    harassment: "הטרדה",
    "hate-speech": "דברי שנאה",
    spam: "ספאם",
    fraud: "הונאה",
    impersonation: "התחזות",
    safety: "בטיחות",
    other: "אחר"
  })
});

const ZONE_TAG_LABELS = Object.freeze({
  en: Object.freeze({
    "non-combat-safe-zone": "Non-Combat Safe Zone",
    "pvp-zone": "PvP Zone"
  }),
  he: Object.freeze({
    "non-combat-safe-zone": "אזור בטוח ללא לחימה",
    "pvp-zone": "אזור קרב בין שחקנים (PvP)"
  })
});

function isSupportedLocale(locale) {
  return typeof locale === "string" && MODERATION_LOCALES.includes(locale);
}

export function createModerationLocaleAdapter(locale) {
  if (!isSupportedLocale(locale)) return null;
  return {
    locale,
    direction: LOCALE_DIRECTIONS[locale],
    reasonCodeLabels: { ...REASON_CODE_LABELS[locale] },
    zoneTagLabels: { ...ZONE_TAG_LABELS[locale] },
    resolveReasonCode(reasonCode) {
      if (typeof reasonCode !== "string" || !REASON_CODES.includes(reasonCode)) return null;
      return REASON_CODE_LABELS[locale][reasonCode] || null;
    },
    resolveZoneTag(tag) {
      if (typeof tag !== "string" || !CONTEXT_ZONE_TYPES.includes(tag)) return null;
      return ZONE_TAG_LABELS[locale][tag] || null;
    }
  };
}

export function resolveModerationReasonCode(reasonCode, locale = "en") {
  const adapter = createModerationLocaleAdapter(locale);
  return adapter ? adapter.resolveReasonCode(reasonCode) : null;
}

export function resolveZoneTag(tag, locale = "en") {
  const adapter = createModerationLocaleAdapter(locale);
  return adapter ? adapter.resolveZoneTag(tag) : null;
}
