import { isSafeRelativeHref } from "./hub-router.js";

export const MEDIA_INDEX_VERSION = 1;
export const MEDIA_KINDS = Object.freeze(["audio", "video", "image", "stream"]);

const DEFAULT_MEDIA = Object.freeze([
  Object.freeze({
    id: "mysterious-blues",
    titleEn: "Mysterious Blues",
    kind: "video",
    src: "./media/mysterious-blues.mp4",
    tags: Object.freeze(["original", "blues", "music"])
  })
]);

const FORBIDDEN_MEDIA_FIELDS = new Set([
  "creditCard", "cardNumber", "cvv", "cvc", "pan", "expiry", "expiration",
  "ssn", "socialSecurity", "password", "secret", "email", "phone", "address",
  "fullName", "realName", "birthDate", "dob"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeText(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function cloneItem(item) {
  return { ...item, tags: Array.isArray(item.tags) ? [...item.tags] : [] };
}

export function listMediaItems(items = DEFAULT_MEDIA) {
  return (Array.isArray(items) ? items : DEFAULT_MEDIA).map(cloneItem);
}

export function getMediaItem(id, items = DEFAULT_MEDIA) {
  if (typeof id !== "string") return null;
  const list = Array.isArray(items) ? items : DEFAULT_MEDIA;
  const found = list.find((item) => item && item.id === id);
  return found ? cloneItem(found) : null;
}

export function validateMediaItem(item) {
  const errors = [];
  if (!isPlainObject(item)) return ["media: expected plain object"];
  for (const key of Object.keys(item)) {
    if (FORBIDDEN_MEDIA_FIELDS.has(key)) errors.push(`media.${key}: forbidden field`);
  }
  if (typeof item.id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.id)) {
    errors.push("media.id: invalid");
  }
  if (typeof item.titleEn !== "string" || !item.titleEn.trim()) errors.push("media.titleEn: required");
  if (!MEDIA_KINDS.includes(item.kind)) errors.push("media.kind: invalid");
  if (typeof item.src !== "string" || !isSafeRelativeHref(item.src) || item.src.startsWith("#")) {
    errors.push("media.src: must be a safe relative path");
  }
  if (item.durationSeconds !== undefined) {
    if (!Number.isInteger(item.durationSeconds) || item.durationSeconds < 0 || item.durationSeconds > 86400) {
      errors.push("media.durationSeconds: invalid");
    }
  }
  return errors;
}

export function validateMediaIndex(items = DEFAULT_MEDIA) {
  const errors = [];
  if (!Array.isArray(items)) return ["mediaIndex: expected array"];
  const seen = new Set();
  for (let i = 0; i < items.length; i += 1) {
    for (const err of validateMediaItem(items[i])) errors.push(`mediaIndex[${i}]: ${err}`);
    if (isPlainObject(items[i]) && typeof items[i].id === "string") {
      if (seen.has(items[i].id)) errors.push(`mediaIndex[${i}].id: duplicate ${items[i].id}`);
      seen.add(items[i].id);
    }
  }
  return errors;
}

export function filterMediaItems(items = DEFAULT_MEDIA, query = {}) {
  const list = Array.isArray(items) ? items : listMediaItems();
  const kind = typeof query.kind === "string" ? query.kind : "all";
  const text = normalizeText(query.text);
  return list.filter((item) => {
    if (!isPlainObject(item)) return false;
    if (kind !== "all" && item.kind !== kind) return false;
    if (text) {
      const hay = [item.id, item.titleEn, item.kind, ...(Array.isArray(item.tags) ? item.tags : [])]
        .map(normalizeText).join(" ");
      if (!hay.includes(text)) return false;
    }
    return true;
  }).map(cloneItem);
}
