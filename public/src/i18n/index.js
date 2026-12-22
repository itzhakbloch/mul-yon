// Public barrel for the platform i18n foundation.

export {
  DEFAULT_LOCALE,
  LOCALE_META,
  baseLocaleCode,
  getLocaleMeta,
  isKnownLocale,
  normalizeLocaleCode
} from "./locale-meta.js";

export {
  applyDirToElement,
  createI18n,
  detectPreferredLocale,
  flattenMessages,
  interpolate,
  normalizeDirection
} from "./i18n.js";

export { en } from "./locales/en.js";
export { hubEn } from "./locales/hub.js";
