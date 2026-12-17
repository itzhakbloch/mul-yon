// Viewer media preferences and adaptation-disclosure formatting.
// Pure and platform-neutral: no DOM, storage, network, speech engine, or media
// assets. Preferences are versioned plain data; the disclosure formatter reads
// already-validated rights manifests and cue-point tracks and summarizes the
// attribution, adapted references, and preserved protected facts/names.

import { normalizeMediaLocale, validateRegionalTrackAdaptation } from "./media-locale.js";
import { MEDIA_ADAPTATION_KINDS, evaluateMediaRights, validateMediaRightsManifest } from "./media-rights.js";
import { validateMediaTrack } from "./media-tracks.js";

export const MEDIA_PREFERENCES_VERSION = 1;
export const MEDIA_CAPTION_MODES = Object.freeze(["auto", "on", "off"]);
export const MEDIA_DUBBING_MODES = Object.freeze(["auto", "on", "off"]);
export const MEDIA_DISCLOSURE_LEVELS = Object.freeze(["summary", "detailed"]);
export const DEFAULT_MEDIA_LOCALE = "en-US";
export const MAX_DISCLOSED_REFERENCES = 64;
export const MAX_DISCLOSED_PROTECTED_ITEMS = 64;

export const DEFAULT_MEDIA_PREFERENCES = Object.freeze({
  version: MEDIA_PREFERENCES_VERSION,
  locale: DEFAULT_MEDIA_LOCALE,
  captions: "auto",
  dubbing: "auto",
  speechSynthesisConsent: false,
  disclosureLevel: "summary"
});

const PREFERENCES_KEYS = new Set([
  "version",
  "locale",
  "captions",
  "dubbing",
  "speechSynthesisConsent",
  "disclosureLevel"
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkKeys(value, allowed, label, errors) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}.${key}: unknown field`);
  }
  for (const key of allowed) {
    if (!(key in value)) errors.push(`${label}.${key}: missing field`);
  }
}

export function createDefaultMediaPreferences() {
  return {
    version: MEDIA_PREFERENCES_VERSION,
    locale: DEFAULT_MEDIA_LOCALE,
    captions: DEFAULT_MEDIA_PREFERENCES.captions,
    dubbing: DEFAULT_MEDIA_PREFERENCES.dubbing,
    speechSynthesisConsent: DEFAULT_MEDIA_PREFERENCES.speechSynthesisConsent,
    disclosureLevel: DEFAULT_MEDIA_PREFERENCES.disclosureLevel
  };
}

export function resetMediaPreferences() {
  return createDefaultMediaPreferences();
}

export function validateMediaPreferences(preferences) {
  const errors = [];
  if (!isPlainObject(preferences)) return ["mediaPreferences: expected a plain object"];
  checkKeys(preferences, PREFERENCES_KEYS, "mediaPreferences", errors);
  if (preferences.version !== MEDIA_PREFERENCES_VERSION) {
    errors.push(`mediaPreferences.version: expected ${MEDIA_PREFERENCES_VERSION}`);
  }
  if (!normalizeMediaLocale(preferences.locale)) {
    errors.push('mediaPreferences.locale: expected a locale tag such as "he-IL"');
  }
  if (!MEDIA_CAPTION_MODES.includes(preferences.captions)) {
    errors.push(`mediaPreferences.captions: expected one of ${MEDIA_CAPTION_MODES.join(", ")}`);
  }
  if (!MEDIA_DUBBING_MODES.includes(preferences.dubbing)) {
    errors.push(`mediaPreferences.dubbing: expected one of ${MEDIA_DUBBING_MODES.join(", ")}`);
  }
  if (typeof preferences.speechSynthesisConsent !== "boolean") {
    errors.push("mediaPreferences.speechSynthesisConsent: expected a boolean");
  }
  if (!MEDIA_DISCLOSURE_LEVELS.includes(preferences.disclosureLevel)) {
    errors.push(`mediaPreferences.disclosureLevel: expected one of ${MEDIA_DISCLOSURE_LEVELS.join(", ")}`);
  }
  return errors;
}

/**
 * Forgiving runtime normalization: unknown or invalid fields fall back to the
 * safe defaults, and an explicitly different version resets the whole object.
 */
export function normalizeMediaPreferences(value) {
  const normalized = createDefaultMediaPreferences();
  if (!isPlainObject(value)) return normalized;
  if ("version" in value && value.version !== MEDIA_PREFERENCES_VERSION) return normalized;
  const locale = normalizeMediaLocale(value.locale);
  if (locale) normalized.locale = locale;
  if (MEDIA_CAPTION_MODES.includes(value.captions)) normalized.captions = value.captions;
  if (MEDIA_DUBBING_MODES.includes(value.dubbing)) normalized.dubbing = value.dubbing;
  if (typeof value.speechSynthesisConsent === "boolean") {
    normalized.speechSynthesisConsent = value.speechSynthesisConsent;
  }
  if (MEDIA_DISCLOSURE_LEVELS.includes(value.disclosureLevel)) {
    normalized.disclosureLevel = value.disclosureLevel;
  }
  return normalized;
}

export function parseMediaPreferences(raw) {
  if (raw === null || raw === undefined || raw === "") return createDefaultMediaPreferences();
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createDefaultMediaPreferences();
    }
  }
  if (!isPlainObject(parsed)) return createDefaultMediaPreferences();
  if (parsed.version !== MEDIA_PREFERENCES_VERSION) return createDefaultMediaPreferences();
  return normalizeMediaPreferences(parsed);
}

export function serializeMediaPreferences(preferences) {
  return JSON.stringify(normalizeMediaPreferences(preferences));
}

export function updateMediaPreferences(preferences, patch = {}) {
  const next = normalizeMediaPreferences(preferences);
  if (!isPlainObject(patch)) return next;
  const locale = normalizeMediaLocale(patch.locale);
  if (locale) next.locale = locale;
  if (MEDIA_CAPTION_MODES.includes(patch.captions)) next.captions = patch.captions;
  if (MEDIA_DUBBING_MODES.includes(patch.dubbing)) next.dubbing = patch.dubbing;
  if (typeof patch.speechSynthesisConsent === "boolean") {
    next.speechSynthesisConsent = patch.speechSynthesisConsent;
  }
  if (MEDIA_DISCLOSURE_LEVELS.includes(patch.disclosureLevel)) {
    next.disclosureLevel = patch.disclosureLevel;
  }
  return next;
}

export function isSpeechSynthesisAllowed(preferences) {
  return normalizeMediaPreferences(preferences).speechSynthesisConsent;
}

export function describeMediaPreferences(preferences) {
  const normalized = normalizeMediaPreferences(preferences);
  const speech = normalized.speechSynthesisConsent ? "opted in" : "off";
  return `Media preferences: locale ${normalized.locale}; captions ${normalized.captions}; dubbing ${normalized.dubbing}; speech preview ${speech}; disclosure ${normalized.disclosureLevel}.`;
}

function disclosureFailure(code, error) {
  return {
    ok: false,
    code,
    error,
    mediaId: "",
    requestedLocale: "",
    originalTrackId: "",
    regionalTrackId: null,
    playableTrackId: "",
    playableLocale: "",
    adapted: false,
    rights: null,
    attribution: null,
    changedReferences: [],
    changedReferenceCount: 0,
    truncatedReferences: false,
    protectedStoryFacts: [],
    protectedFactCount: 0,
    protectedNames: [],
    protectedNameCount: 0,
    truncatedProtectedItems: false,
    fallbackReason: "",
    summary: ""
  };
}

/**
 * Summarize an adaptation decision for the theater UI: attribution, the
 * adapted references with their rationales, and the protected facts/names.
 * Output arrays are bounded; the full counts are reported separately.
 */
export function buildMediaAdaptationDisclosure({
  rightsManifest,
  originalTrack,
  regionalTrack = null,
  locale = "",
  adaptationKind = "cultural-reference"
} = {}) {
  const manifestErrors = validateMediaRightsManifest(rightsManifest);
  if (manifestErrors.length) return disclosureFailure("invalid-manifest", manifestErrors[0]);
  const originalErrors = validateMediaTrack(originalTrack);
  if (originalErrors.length) return disclosureFailure("invalid-track", `original ${originalErrors[0]}`);
  if (originalTrack.kind !== "original") {
    return disclosureFailure("invalid-track", 'originalTrack must have kind "original"');
  }
  if (!MEDIA_ADAPTATION_KINDS.includes(adaptationKind)) {
    return disclosureFailure(
      "invalid-adaptation-kind",
      `adaptationKind must be one of ${MEDIA_ADAPTATION_KINDS.join(", ")}`
    );
  }
  if (rightsManifest.mediaId !== originalTrack.mediaId) {
    return disclosureFailure("mismatched-media", "rights manifest and original track must reference the same mediaId");
  }
  if (rightsManifest.manifestId !== originalTrack.rightsManifestId) {
    return disclosureFailure("mismatched-media", "original track must reference the rights manifest by id");
  }
  let requestedLocale;
  if (locale === "" || locale === undefined || locale === null) {
    requestedLocale = normalizeMediaLocale(regionalTrack?.locale ?? originalTrack.locale);
  } else {
    requestedLocale = normalizeMediaLocale(locale);
  }
  if (!requestedLocale) {
    return disclosureFailure("invalid-locale", 'locale must be a BCP-47-like tag such as "he-IL"');
  }
  if (regionalTrack !== null) {
    const regionalErrors = validateRegionalTrackAdaptation(originalTrack, regionalTrack);
    if (regionalErrors.length) return disclosureFailure("invalid-regional-track", regionalErrors[0]);
    if (regionalTrack.locale.toLowerCase() !== requestedLocale.toLowerCase()) {
      return disclosureFailure(
        "locale-mismatch",
        `regional track locale "${regionalTrack.locale}" does not match requested locale "${requestedLocale}"`
      );
    }
  }

  const rights = evaluateMediaRights(rightsManifest, { locale: requestedLocale, adaptationKind });
  const adapted = Boolean(regionalTrack) && rights.allowed;
  const playableTrack = adapted ? regionalTrack : originalTrack;

  const changedReferences = [];
  const seenReferences = new Set();
  let changedReferenceCount = 0;
  const protectedFacts = new Set();
  const protectedNames = new Set();
  for (const cue of playableTrack.cues) {
    const policy = cue.adaptationPolicy;
    if (!policy) continue;
    for (const reference of policy.adaptableReferences) {
      const identity = `${cue.cueId}:${reference.referenceId}`;
      if (seenReferences.has(identity)) continue;
      seenReferences.add(identity);
      changedReferenceCount += 1;
      if (changedReferences.length < MAX_DISCLOSED_REFERENCES) {
        changedReferences.push({
          cueId: cue.cueId,
          referenceId: reference.referenceId,
          kind: reference.kind,
          rationale: reference.rationale
        });
      }
    }
    for (const fact of policy.protectedStoryFacts) protectedFacts.add(fact);
    for (const name of policy.protectedNames) protectedNames.add(name);
  }
  const protectedStoryFacts = [...protectedFacts].slice(0, MAX_DISCLOSED_PROTECTED_ITEMS);
  const protectedNameList = [...protectedNames].slice(0, MAX_DISCLOSED_PROTECTED_ITEMS);

  let fallbackReason = "";
  if (!adapted) {
    if (!regionalTrack) {
      fallbackReason = rights.allowed
        ? "no regional track was provided for this locale."
        : rights.reason;
    } else {
      fallbackReason = rights.reason;
    }
  }

  const attribution = {
    title: rightsManifest.title,
    creator: rightsManifest.creator.name,
    rightsHolder: rightsManifest.creator.rightsHolder,
    license: rightsManifest.license,
    attributionText: rightsManifest.attributionText
  };
  const summary = adapted
    ? `Playing the ${playableTrack.locale} adaptation "${playableTrack.trackId}" of ${playableTrack.mediaId}: ${changedReferenceCount} reference(s) adapted, ${protectedFacts.size} protected fact(s) and ${protectedNames.size} name(s) preserved.`
    : `Playing the original ${originalTrack.locale} track of ${originalTrack.mediaId}: ${fallbackReason}`;

  return {
    ok: true,
    code: "resolved",
    error: "",
    mediaId: originalTrack.mediaId,
    requestedLocale,
    originalTrackId: originalTrack.trackId,
    regionalTrackId: regionalTrack?.trackId ?? null,
    playableTrackId: playableTrack.trackId,
    playableLocale: playableTrack.locale,
    adapted,
    rights: { allowed: rights.allowed, code: rights.code, reason: rights.reason },
    attribution,
    changedReferences,
    changedReferenceCount,
    truncatedReferences: changedReferenceCount > changedReferences.length,
    protectedStoryFacts,
    protectedFactCount: protectedFacts.size,
    protectedNames: protectedNameList,
    protectedNameCount: protectedNames.size,
    truncatedProtectedItems:
      protectedFacts.size > protectedStoryFacts.length || protectedNames.size > protectedNameList.length,
    fallbackReason,
    summary
  };
}

export function formatMediaAdaptationDisclosure(disclosure, { level = "summary" } = {}) {
  if (!isPlainObject(disclosure) || disclosure.ok !== true) {
    const reason =
      isPlainObject(disclosure) && typeof disclosure.error === "string" && disclosure.error
        ? disclosure.error
        : "invalid result";
    return `Media adaptation disclosure unavailable: ${reason}`;
  }
  const effectiveLevel = MEDIA_DISCLOSURE_LEVELS.includes(level) ? level : "summary";
  const attribution = disclosure.attribution;
  const lines = [
    `${attribution.title} (${disclosure.mediaId})`,
    `Attribution: ${attribution.creator} (rights holder: ${attribution.rightsHolder}); license ${attribution.license}.`
  ];
  if (attribution.attributionText) lines.push(attribution.attributionText);
  lines.push(disclosure.summary);
  if (!disclosure.rights.allowed) lines.push(`Rights: ${disclosure.rights.reason}`);
  if (effectiveLevel === "detailed") {
    for (const reference of disclosure.changedReferences) {
      lines.push(`- ${reference.cueId} ${reference.referenceId} (${reference.kind}): ${reference.rationale}`);
    }
    if (disclosure.truncatedReferences) {
      lines.push(`- ... ${disclosure.changedReferenceCount - disclosure.changedReferences.length} more reference(s)`);
    }
    if (disclosure.protectedStoryFacts.length) {
      lines.push(`Protected facts: ${disclosure.protectedStoryFacts.join(" | ")}`);
    }
    if (disclosure.protectedNames.length) {
      lines.push(`Protected names: ${disclosure.protectedNames.join(", ")}`);
    }
  }
  return lines.join("\n");
}

export function describeMediaAdaptationDisclosure(disclosure) {
  if (!isPlainObject(disclosure) || disclosure.ok !== true) {
    const reason =
      isPlainObject(disclosure) && typeof disclosure.error === "string" && disclosure.error
        ? disclosure.error
        : "invalid result";
    return `Media adaptation disclosure unavailable: ${reason}`;
  }
  return `Media adaptation disclosure for ${disclosure.mediaId}: ${disclosure.summary}`;
}
