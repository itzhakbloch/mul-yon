// Thin compatibility facade for Hub UI. All generic dictionary lookup,
// {param} interpolation, fallback resolution, locale/direction metadata, and
// key enumeration are delegated to the shared public/src/i18n engine.
// Hub-specific policy kept here: strict English-only/LTR (LOCALE_META.he is
// never registered), versioned compatibility exports, and legacy strict
// locale/non-string-key handling.

import {
  DEFAULT_LOCALE,
  createI18n
} from "../i18n/index.js";
import { hubEn } from "../i18n/locales/hub.js";

export const HUB_I18N_VERSION = 3;
export const HUB_DEFAULT_LOCALE = DEFAULT_LOCALE;
export const HUB_LOCALES = Object.freeze([HUB_DEFAULT_LOCALE]);

const engine = createI18n({
  defaultLocale: HUB_DEFAULT_LOCALE,
  fallbackLocale: HUB_DEFAULT_LOCALE,
  locales: { [HUB_DEFAULT_LOCALE]: hubEn }
});

export function getHubLocaleDirection() {
  return engine.getDir();
}

export function isHubLocale(locale) {
  return locale === HUB_DEFAULT_LOCALE;
}

export function normalizeHubLocale() {
  return engine.getLocale();
}

export function getHubStrings() {
  return hubEn;
}

export function t(_locale, key) {
  // Preserve Hub's legacy identity return for non-string keys.
  if (typeof key !== "string") return key;
  return engine.t(key);
}

export function listHubI18nKeys() {
  return engine.getKeys();
}
