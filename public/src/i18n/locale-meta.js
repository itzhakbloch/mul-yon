// Locale metadata registry: language code -> text direction and display label.
// Pure data only: no DOM, storage, network, or Intl dependency.
// `en` is the only bundled runtime pack for now; extra entries (such as `he`)
// describe future RTL/LTR support without shipping any translated UI text.

export const DEFAULT_LOCALE = "en";

export const LOCALE_META = Object.freeze({
  en: Object.freeze({ code: "en", dir: "ltr", label: "English" }),
  he: Object.freeze({ code: "he", dir: "rtl", label: "Hebrew" })
});

const FALLBACK_META = LOCALE_META.en;

/**
 * Lowercase a BCP 47-ish tag and keep only safe ASCII tag characters.
 * `" HE_il "` -> `"he-il"`.
 */
export function normalizeLocaleCode(value) {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/_/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Primary subtag: `"he-IL"` -> `"he"`. */
export function baseLocaleCode(value) {
  const normalized = normalizeLocaleCode(value);
  const dash = normalized.indexOf("-");
  return dash === -1 ? normalized : normalized.slice(0, dash);
}

/**
 * Resolve metadata for an exact tag, then its primary subtag, then `en`.
 * Always returns a frozen registry entry (never a fresh object per call).
 */
export function getLocaleMeta(code, registry = LOCALE_META) {
  const normalized = normalizeLocaleCode(code);
  if (!normalized) return FALLBACK_META;
  const table = registry && typeof registry === "object" ? registry : LOCALE_META;
  const exact = table[normalized];
  if (exact && typeof exact === "object") return exact;
  const byBase = table[baseLocaleCode(normalized)];
  if (byBase && typeof byBase === "object") return byBase;
  return FALLBACK_META;
}

/** True when the exact tag or its primary subtag is registered. */
export function isKnownLocale(code, registry = LOCALE_META) {
  const normalized = normalizeLocaleCode(code);
  if (!normalized) return false;
  const table = registry && typeof registry === "object" ? registry : LOCALE_META;
  return Boolean(table[normalized] || table[baseLocaleCode(normalized)]);
}
