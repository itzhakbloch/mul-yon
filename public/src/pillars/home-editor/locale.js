// Home editor localization hooks (M3).
// Pure, DOM-free and dependency-free: maps canonical schema vocabulary to
// display labels. Layouts, history records, and engine results keep using the
// canonical codes; only presentation goes through this adapter.

import { HISTORY_ACTIONS, PLACEMENT_SURFACES, SPACE_TYPES } from "./schema.js";

export const HOME_EDITOR_LOCALES = Object.freeze(["en", "he"]);

// History actions plus the two cursor transitions an editor UI can offer.
export const EDIT_ACTIONS = Object.freeze([...HISTORY_ACTIONS, "undo", "redo"]);

const LOCALE_DIRECTIONS = Object.freeze({ en: "ltr", he: "rtl" });

const SPACE_TYPE_LABELS = Object.freeze({
  en: Object.freeze({
    studio: "Studio",
    apartment: "Apartment",
    house: "House",
    gallery: "Gallery",
    workshop: "Workshop"
  }),
  he: Object.freeze({
    studio: "סטודיו",
    apartment: "דירה",
    house: "בית",
    gallery: "גלריה",
    workshop: "סדנה"
  })
});

const EDIT_ACTION_LABELS = Object.freeze({
  en: Object.freeze({
    place: "Place",
    move: "Move",
    rotate: "Rotate",
    remove: "Remove",
    undo: "Undo",
    redo: "Redo"
  }),
  he: Object.freeze({
    place: "הצבה",
    move: "הזזה",
    rotate: "סיבוב",
    remove: "הסרה",
    undo: "ביטול",
    redo: "ביצוע מחדש"
  })
});

const SURFACE_LABELS = Object.freeze({
  en: Object.freeze({ shelf: "Shelf", floor: "Floor", counter: "Counter", wall: "Wall" }),
  he: Object.freeze({ shelf: "מדף", floor: "רצפה", counter: "דלפק", wall: "קיר" })
});

function isSupportedLocale(locale) {
  return typeof locale === "string" && HOME_EDITOR_LOCALES.includes(locale);
}

export function createHomeEditorLocaleAdapter(locale) {
  if (!isSupportedLocale(locale)) return null;
  return {
    locale,
    direction: LOCALE_DIRECTIONS[locale],
    spaceTypeLabels: { ...SPACE_TYPE_LABELS[locale] },
    editActionLabels: { ...EDIT_ACTION_LABELS[locale] },
    surfaceLabels: { ...SURFACE_LABELS[locale] },
    resolveSpaceType(spaceType) {
      if (typeof spaceType !== "string" || !SPACE_TYPES.includes(spaceType)) return null;
      return SPACE_TYPE_LABELS[locale][spaceType] || null;
    },
    resolveEditAction(action) {
      if (typeof action !== "string" || !EDIT_ACTIONS.includes(action)) return null;
      return EDIT_ACTION_LABELS[locale][action] || null;
    },
    resolveSurface(surface) {
      if (typeof surface !== "string" || !PLACEMENT_SURFACES.includes(surface)) return null;
      return SURFACE_LABELS[locale][surface] || null;
    }
  };
}
