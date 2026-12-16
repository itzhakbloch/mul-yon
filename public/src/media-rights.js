// Rights-first declarations for media inside Mul-Yon.
// This module is pure and platform-neutral: no DOM, storage, network, or secrets.

export const MEDIA_RIGHTS_VERSION = 1;
export const MEDIA_RIGHTS_LICENSES = Object.freeze([
  "original",
  "public-domain",
  "cc0",
  "creator-opt-in",
  "licensed"
]);
export const MEDIA_ADAPTATION_KINDS = Object.freeze([
  "subtitle",
  "dubbing",
  "cultural-reference"
]);
export const MEDIA_CONSENT_STATUSES = Object.freeze([
  "approved",
  "pending",
  "denied",
  "revoked"
]);
export const MAX_MEDIA_RIGHTS_LOCALES = 64;
export const MAX_MEDIA_RIGHTS_BYTES = 64 * 1024;

const MEDIA_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const ISO_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const MANIFEST_KEYS = new Set([
  "version",
  "manifestId",
  "mediaId",
  "title",
  "creator",
  "license",
  "consentStatus",
  "allowedLocales",
  "allowedAdaptationKinds",
  "optIn",
  "revocation",
  "attributionText"
]);
const CREATOR_KEYS = new Set(["name", "rightsHolder"]);
const OPT_IN_KEYS = new Set(["enabled", "approvedBy", "approvedAt"]);
const REVOCATION_KEYS = new Set(["revoked", "revokedAt", "reason"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkKeys(value, allowed, label, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}: unknown field "${key}"`);
  }
  for (const key of allowed) {
    if (!(key in value)) errors.push(`${label}: missing field "${key}"`);
  }
}

function isValidMediaId(value) {
  return typeof value === "string" && MEDIA_ID_PATTERN.test(value);
}

function isValidLocale(value) {
  return typeof value === "string" && LOCALE_PATTERN.test(value);
}

function isIsoUtc(value) {
  return typeof value === "string" && ISO_UTC_PATTERN.test(value) && Number.isFinite(Date.parse(value));
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string") return false;
  if (CONTROL_CHARS_PATTERN.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function validateStringArray(value, label, { allowed = null, maxItems = Infinity, pattern = null, caseInsensitive = false } = {}, errors) {
  if (!Array.isArray(value)) {
    errors.push(`${label}: expected an array`);
    return;
  }
  if (value.length > maxItems) {
    errors.push(`${label}: at most ${maxItems} values are allowed`);
  }
  const seen = new Set();
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (typeof item !== "string" || !item) {
      errors.push(`${label}[${index}]: expected a non-empty string`);
      continue;
    }
    if (allowed && !allowed.has(item)) {
      errors.push(`${label}[${index}]: unsupported value "${item}"`);
    }
    if (pattern && !pattern.test(item)) {
      errors.push(`${label}[${index}]: invalid value "${item}"`);
    }
    const key = caseInsensitive ? item.toLowerCase() : item;
    if (seen.has(key)) errors.push(`${label}[${index}]: duplicate value "${item}"`);
    seen.add(key);
  }
}

function serializedSize(value) {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return Infinity;
  }
}

export function validateMediaRightsManifest(manifest) {
  const errors = [];
  if (!isPlainObject(manifest)) return ["manifest: expected a plain object"];
  checkKeys(manifest, MANIFEST_KEYS, "manifest", errors);

  if (manifest.version !== MEDIA_RIGHTS_VERSION) {
    errors.push(`manifest.version: expected ${MEDIA_RIGHTS_VERSION}`);
  }
  if (!isValidMediaId(manifest.manifestId)) {
    errors.push("manifest.manifestId: expected a 2-64 character lowercase id");
  }
  if (!isValidMediaId(manifest.mediaId)) {
    errors.push("manifest.mediaId: expected a 2-64 character lowercase id");
  }
  if (!isBoundedText(manifest.title, 1, 120)) {
    errors.push("manifest.title: expected 1-120 printable characters");
  }

  if (!isPlainObject(manifest.creator)) {
    errors.push("manifest.creator: expected an object");
  } else {
    checkKeys(manifest.creator, CREATOR_KEYS, "manifest.creator", errors);
    if (!isBoundedText(manifest.creator.name, 1, 120)) {
      errors.push("manifest.creator.name: expected 1-120 printable characters");
    }
    if (!isBoundedText(manifest.creator.rightsHolder, 1, 120)) {
      errors.push("manifest.creator.rightsHolder: expected 1-120 printable characters");
    }
  }

  if (!MEDIA_RIGHTS_LICENSES.includes(manifest.license)) {
    errors.push(`manifest.license: expected one of ${MEDIA_RIGHTS_LICENSES.join(", ")}`);
  }
  if (!MEDIA_CONSENT_STATUSES.includes(manifest.consentStatus)) {
    errors.push(`manifest.consentStatus: expected one of ${MEDIA_CONSENT_STATUSES.join(", ")}`);
  }

  if (!Array.isArray(manifest.allowedLocales) || manifest.allowedLocales.length === 0) {
    errors.push("manifest.allowedLocales: expected a non-empty array");
  } else {
    validateStringArray(
      manifest.allowedLocales,
      "manifest.allowedLocales",
      { maxItems: MAX_MEDIA_RIGHTS_LOCALES, pattern: LOCALE_PATTERN, caseInsensitive: true },
      errors
    );
  }

  if (!Array.isArray(manifest.allowedAdaptationKinds)) {
    errors.push("manifest.allowedAdaptationKinds: expected an array");
  } else {
    validateStringArray(
      manifest.allowedAdaptationKinds,
      "manifest.allowedAdaptationKinds",
      { maxItems: MEDIA_ADAPTATION_KINDS.length, allowed: new Set(MEDIA_ADAPTATION_KINDS) },
      errors
    );
  }

  const validOptInObject = isPlainObject(manifest.optIn);
  if (!validOptInObject) {
    errors.push("manifest.optIn: expected an object");
  } else {
    checkKeys(manifest.optIn, OPT_IN_KEYS, "manifest.optIn", errors);
    if (typeof manifest.optIn.enabled !== "boolean") {
      errors.push("manifest.optIn.enabled: expected a boolean");
    }
    if (manifest.optIn.enabled === true) {
      if (!isBoundedText(manifest.optIn.approvedBy, 1, 120)) {
        errors.push("manifest.optIn.approvedBy: required when opt-in is enabled");
      }
      if (!isIsoUtc(manifest.optIn.approvedAt)) {
        errors.push("manifest.optIn.approvedAt: expected an ISO UTC timestamp when opt-in is enabled");
      }
    } else if (manifest.optIn.enabled === false) {
      if (manifest.optIn.approvedBy !== null) {
        errors.push("manifest.optIn.approvedBy: must be null when opt-in is disabled");
      }
      if (manifest.optIn.approvedAt !== null) {
        errors.push("manifest.optIn.approvedAt: must be null when opt-in is disabled");
      }
    }
  }

  const validRevocationObject = isPlainObject(manifest.revocation);
  if (!validRevocationObject) {
    errors.push("manifest.revocation: expected an object");
  } else {
    checkKeys(manifest.revocation, REVOCATION_KEYS, "manifest.revocation", errors);
    if (typeof manifest.revocation.revoked !== "boolean") {
      errors.push("manifest.revocation.revoked: expected a boolean");
    }
    if (manifest.revocation.revoked === true) {
      if (!isIsoUtc(manifest.revocation.revokedAt)) {
        errors.push("manifest.revocation.revokedAt: required when revoked is true");
      }
    } else if (manifest.revocation.revoked === false) {
      if (manifest.revocation.revokedAt !== null) {
        errors.push("manifest.revocation.revokedAt: must be null when not revoked");
      }
      if (manifest.revocation.reason !== "") {
        errors.push("manifest.revocation.reason: must be an empty string when not revoked");
      }
    }
    if (typeof manifest.revocation.reason !== "string" || manifest.revocation.reason.length > 240 || CONTROL_CHARS_PATTERN.test(manifest.revocation.reason)) {
      errors.push("manifest.revocation.reason: expected a string of at most 240 printable characters");
    }
  }

  if (!isBoundedText(manifest.attributionText, 1, 500)) {
    errors.push("manifest.attributionText: expected 1-500 printable characters");
  }

  // Consent, opt-in, and revocation flags must tell one consistent story.
  if (manifest.consentStatus === "approved") {
    if (validOptInObject && manifest.optIn.enabled !== true) {
      errors.push("manifest.optIn.enabled: must be true when consentStatus is approved");
    }
    if (validRevocationObject && manifest.revocation.revoked === true) {
      errors.push("manifest.revocation.revoked: cannot be true while consentStatus is approved");
    }
  } else if (MEDIA_CONSENT_STATUSES.includes(manifest.consentStatus)) {
    if (validOptInObject && manifest.optIn.enabled === true) {
      errors.push("manifest.optIn.enabled: must be false unless consentStatus is approved");
    }
  }
  if (manifest.consentStatus === "revoked") {
    if (validRevocationObject && manifest.revocation.revoked !== true) {
      errors.push("manifest.revocation.revoked: must be true when consentStatus is revoked");
    }
  } else if (MEDIA_CONSENT_STATUSES.includes(manifest.consentStatus)) {
    if (validRevocationObject && manifest.revocation.revoked === true) {
      errors.push("manifest.revocation.revoked: can only be true when consentStatus is revoked");
    }
  }

  if (serializedSize(manifest) > MAX_MEDIA_RIGHTS_BYTES) {
    errors.push(`manifest: serialized size must be at most ${MAX_MEDIA_RIGHTS_BYTES} bytes`);
  }
  return errors;
}

export function parseMediaRightsManifest(raw) {
  let data = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return null;
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isPlainObject(data)) return null;
  if (validateMediaRightsManifest(data).length > 0) return null;
  return structuredClone(data);
}

export function serializeMediaRightsManifest(manifest) {
  const errors = validateMediaRightsManifest(manifest);
  if (errors.length) throw new Error(`Invalid media rights manifest: ${errors.join("; ")}`);
  return JSON.stringify(manifest);
}

// Default deny: anything missing, malformed, revoked, unapproved, or
// out-of-scope for the requested locale/adaptation kind is not playable.
export function evaluateMediaRights(manifest, { locale = "", adaptationKind = "" } = {}) {
  const errors = validateMediaRightsManifest(manifest);
  if (errors.length) {
    return { allowed: false, code: "invalid-manifest", reason: `Media rights manifest is invalid: ${errors[0]}` };
  }
  if (manifest.revocation.revoked) {
    return { allowed: false, code: "revoked", reason: `Media adaptation rights were revoked: ${manifest.revocation.reason || "no reason provided"}` };
  }
  if (manifest.consentStatus !== "approved" || !manifest.optIn.enabled) {
    return { allowed: false, code: "consent-not-approved", reason: `Creator/studio consent is ${manifest.consentStatus}, not approved.` };
  }
  const normalizedLocale = typeof locale === "string" ? locale.trim().toLowerCase() : "";
  if (!normalizedLocale) {
    return { allowed: false, code: "locale-not-allowed", reason: "A locale is required to check media rights." };
  }
  const localeAllowed = manifest.allowedLocales.some(item => item.toLowerCase() === normalizedLocale);
  if (!localeAllowed) {
    return { allowed: false, code: "locale-not-allowed", reason: `Locale "${locale}" is not approved for this media.` };
  }
  if (!MEDIA_ADAPTATION_KINDS.includes(adaptationKind) || !manifest.allowedAdaptationKinds.includes(adaptationKind)) {
    return { allowed: false, code: "adaptation-not-approved", reason: `Adaptation kind "${adaptationKind || "(missing)"}" is not approved for this media.` };
  }
  return { allowed: true, code: "approved", reason: "" };
}

export function describeMediaRights(manifest) {
  const errors = validateMediaRightsManifest(manifest);
  if (errors.length) return "Media rights unavailable.";
  const status = manifest.revocation.revoked
    ? "revoked"
    : manifest.consentStatus;
  const locales = manifest.allowedLocales.join(", ");
  const kinds = manifest.allowedAdaptationKinds.length ? manifest.allowedAdaptationKinds.join(", ") : "none";
  return `${manifest.title} (${manifest.license}): ${status} for ${locales}; adaptations: ${kinds}.`;
}
