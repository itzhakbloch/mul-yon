// Locale/region resolution for rights-gated media tracks.
// Pure and platform-neutral: no DOM, storage, network, or media assets.

import {
  evaluateMediaRights,
  validateMediaRightsManifest
} from "./media-rights.js";
import {
  validateMediaAdaptationPolicy
} from "./media-adaptation-policy.js";
import {
  validateMediaTrack
} from "./media-tracks.js";

const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sameStringSet(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((value, index) => value === b[index]);
}

export function normalizeMediaLocale(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return LOCALE_PATTERN.test(trimmed) ? trimmed : "";
}

export function isSupportedMediaLocale(value) {
  return normalizeMediaLocale(value) !== "";
}

// Validates that a regional track stays synchronized with its source track,
// preserves protected story facts/names, and only changes references that the
// source cue's adaptation policy explicitly allows.
export function validateRegionalTrackAdaptation(originalTrack, regionalTrack) {
  const errors = [];
  const originalErrors = validateMediaTrack(originalTrack);
  if (originalErrors.length) return [...originalErrors.map(error => `original ${error}`)];
  const regionalErrors = validateMediaTrack(regionalTrack);
  if (regionalErrors.length) return [...regionalErrors.map(error => `regional ${error}`)];
  if (originalTrack.kind !== "original") errors.push("original track must have kind \"original\"");
  if (regionalTrack.kind !== "regional") errors.push("regional track must have kind \"regional\"");
  if (regionalTrack.mediaId !== originalTrack.mediaId) errors.push("regional track must reference the same mediaId");
  if (regionalTrack.sourceTrackId !== originalTrack.trackId) errors.push("regional track sourceTrackId must match the original trackId");
  if (regionalTrack.rightsManifestId !== originalTrack.rightsManifestId) errors.push("regional track must reference the same rightsManifestId");
  if (regionalTrack.locale.toLowerCase() === originalTrack.locale.toLowerCase()) {
    errors.push("regional track locale must differ from the original track locale");
  }
  if (regionalTrack.cues.length !== originalTrack.cues.length) {
    errors.push("regional track must contain the same number of cues as the original");
  }

  const cueCount = Math.min(regionalTrack.cues.length, originalTrack.cues.length);
  for (let index = 0; index < cueCount; index += 1) {
    const originalCue = originalTrack.cues[index];
    const regionalCue = regionalTrack.cues[index];
    if (regionalCue.cueId !== originalCue.cueId) {
      errors.push(`cue ${index}: cueId must match the original cue`);
    }
    if (regionalCue.startMs !== originalCue.startMs || regionalCue.endMs !== originalCue.endMs) {
      errors.push(`cue ${regionalCue.cueId}: timing must match the original cue`);
    }
    const originalTags = originalCue.culturalReferenceTags;
    const regionalTags = regionalCue.culturalReferenceTags;
    const originalPolicy = originalCue.adaptationPolicy || null;
    const regionalPolicy = regionalCue.adaptationPolicy || null;
    if (originalPolicy && !regionalPolicy) {
      errors.push(`cue ${regionalCue.cueId}: regional cue must include adaptationPolicy when the original cue has one`);
    }
    if (originalPolicy && regionalPolicy) {
      if (!sameStringSet(originalPolicy.protectedStoryFacts, regionalPolicy.protectedStoryFacts)) {
        errors.push(`cue ${regionalCue.cueId}: protected story facts must match the original cue`);
      }
      if (!sameStringSet(originalPolicy.protectedNames, regionalPolicy.protectedNames)) {
        errors.push(`cue ${regionalCue.cueId}: protected names must match the original cue`);
      }
    }
    if (regionalPolicy) {
      const policyErrors = validateMediaAdaptationPolicy(regionalPolicy, { cueTags: regionalTags });
      for (const error of policyErrors) errors.push(`cue ${regionalCue.cueId}: ${error}`);
    }
    const removedTags = originalTags.filter(tag => !regionalTags.includes(tag));
    const addedTags = regionalTags.filter(tag => !originalTags.includes(tag));
    if (removedTags.length || addedTags.length) {
      if (!originalPolicy) {
        errors.push(`cue ${regionalCue.cueId}: cultural references cannot change because the original cue has no adaptationPolicy`);
      } else {
        for (const removed of removedTags) {
          const allowed = originalPolicy.adaptableReferences.some(reference => reference.referenceId === removed);
          if (!allowed) {
            errors.push(`cue ${regionalCue.cueId}: original reference "${removed}" is protected or not listed as adaptable`);
          }
        }
      }
      if (!regionalPolicy) {
        errors.push(`cue ${regionalCue.cueId}: regional cue changes cultural references without an adaptationPolicy`);
      } else {
        for (const added of addedTags) {
          const declared = regionalPolicy.adaptableReferences.some(reference => reference.referenceId === added);
          if (!declared) {
            errors.push(`cue ${regionalCue.cueId}: adapted reference "${added}" must be declared in the regional adaptationPolicy`);
          }
        }
        for (const removed of removedTags) {
          const replacementKind = originalPolicy?.adaptableReferences.find(reference => reference.referenceId === removed)?.kind;
          const matchingRegional = regionalPolicy.adaptableReferences.some(reference => reference.kind === replacementKind);
          if (replacementKind && !matchingRegional) {
            errors.push(`cue ${regionalCue.cueId}: regional adaptationPolicy must declare a replacement for ${replacementKind} reference "${removed}"`);
          }
        }
      }
    }
  }
  return errors;
}

function failedResolution(requestedLocale, reasonCode, reason, disclosure) {
  return {
    track: null,
    trackId: null,
    kind: null,
    adapted: false,
    requestedLocale,
    resolvedLocale: null,
    originalTrackId: null,
    fallbackOriginal: false,
    reasonCode,
    reason,
    disclosure,
    rightsCode: null,
    mediaId: null,
    manifestId: null
  };
}

function selectedResolution(track, originalTrack, {
  requestedLocale,
  adapted,
  fallbackOriginal,
  reasonCode,
  reason,
  disclosure,
  rightsCode,
  manifest
}) {
  return {
    track: structuredClone(track),
    trackId: track.trackId,
    kind: track.kind,
    adapted,
    requestedLocale,
    resolvedLocale: track.locale,
    originalTrackId: originalTrack.trackId,
    fallbackOriginal,
    reasonCode,
    reason,
    disclosure,
    rightsCode,
    mediaId: track.mediaId,
    manifestId: manifest.manifestId
  };
}

// Resolves the best playable track for a requested locale:
// 1. original locale/language requests play the original track,
// 2. otherwise a matching regional track is used only when approved by creator
//    rights, adaptation kind, and cue-level adaptation policy,
// 3. every other case falls back to the original with an explicit disclosure.
export function resolveMediaTrack({
  requestedLocale = "",
  mediaId = null,
  manifest = null,
  tracks = [],
  adaptationKind = "subtitle"
} = {}) {
  const requested = normalizeMediaLocale(requestedLocale);
  if (!requested) {
    return failedResolution(
      typeof requestedLocale === "string" ? requestedLocale.trim() : "",
      "invalid-locale",
      "Requested locale is missing or malformed.",
      "Playback unavailable: invalid locale."
    );
  }
  if (!isPlainObject(manifest)) {
    return failedResolution(requested, "invalid-manifest", "Media rights manifest is missing or invalid.", "Playback unavailable: media rights are missing or invalid.");
  }
  const manifestErrors = validateMediaRightsManifest(manifest);
  if (manifestErrors.length) {
    return failedResolution(
      requested,
      "invalid-manifest",
      `Media rights manifest is invalid: ${manifestErrors[0]}`,
      "Playback unavailable: media rights are missing or invalid."
    );
  }
  if (manifest.revocation.revoked || manifest.consentStatus !== "approved" || !manifest.optIn.enabled) {
    const rights = evaluateMediaRights(manifest, { locale: requested, adaptationKind });
    const code = manifest.revocation.revoked ? "revoked" : "consent-not-approved";
    const snapshot = failedResolution(
      requested,
      "rights-denied",
      rights.code === code ? rights.reason : `Creator/studio consent is ${manifest.consentStatus}.`,
      "Playback unavailable: media rights are not approved."
    );
    snapshot.rightsCode = code;
    snapshot.manifestId = manifest.manifestId;
    return snapshot;
  }
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return failedResolution(requested, "invalid-tracks", "No media tracks were provided.", "Playback unavailable: media tracks are missing.");
  }
  const validTracks = tracks.filter(track => validateMediaTrack(track).length === 0);
  const originals = validTracks
    .filter(track => (
      track.kind === "original" &&
      track.mediaId === manifest.mediaId &&
      track.rightsManifestId === manifest.manifestId &&
      (mediaId === null || track.mediaId === mediaId)
    ))
    .sort((a, b) => a.trackId.localeCompare(b.trackId));
  if (mediaId !== null && manifest.mediaId !== mediaId) {
    return failedResolution(
      requested,
      "rights-denied",
      `Rights manifest "${manifest.manifestId}" does not match media "${mediaId}".`,
      "Playback unavailable: media rights do not match this media item."
    );
  }
  if (originals.length === 0) {
    return failedResolution(requested, "original-not-found", "No valid original track was found for this media.", "Playback unavailable: original track not found.");
  }
  const requestedLower = requested.toLowerCase();
  const original = originals.find(track => track.locale.toLowerCase() === requestedLower) || originals[0];
  const originalLocaleAllowed = manifest.allowedLocales.some(
    item => item.toLowerCase() === original.locale.toLowerCase()
  );
  if (!originalLocaleAllowed) {
    const rights = evaluateMediaRights(manifest, { locale: original.locale, adaptationKind });
    const snapshot = failedResolution(
      requested,
      "rights-denied",
      rights.reason,
      "Playback unavailable: original track locale is not approved in rights manifest."
    );
    snapshot.rightsCode = rights.code;
    snapshot.manifestId = manifest.manifestId;
    snapshot.mediaId = original.mediaId;
    return snapshot;
  }

  if (
    requestedLower === original.locale.toLowerCase() ||
    requestedLower === original.language.toLowerCase()
  ) {
    return selectedResolution(original, original, {
      requestedLocale: requested,
      adapted: false,
      fallbackOriginal: false,
      reasonCode: "original-selected",
      reason: "",
      disclosure: "",
      rightsCode: "approved",
      manifest
    });
  }

  const regionals = validTracks.filter(track => (
    track.kind === "regional" &&
    track.mediaId === original.mediaId &&
    track.rightsManifestId === manifest.manifestId &&
    track.sourceTrackId === original.trackId
  ));
  let candidates = regionals.filter(track => track.locale.toLowerCase() === requestedLower);
  if (candidates.length === 0 && !requestedLower.includes("-")) {
    candidates = regionals.filter(track => track.language.toLowerCase() === requestedLower);
  }
  if (candidates.length === 0) {
    return selectedResolution(original, original, {
      requestedLocale: requested,
      adapted: false,
      fallbackOriginal: true,
      reasonCode: "no-regional-track",
      reason: `No approved regional track was found for ${requested}.`,
      disclosure: `Not adapted for your region (${requested}); showing the original ${original.locale} track.`,
      rightsCode: null,
      manifest
    });
  }
  if (candidates.length > 1) {
    return selectedResolution(original, original, {
      requestedLocale: requested,
      adapted: false,
      fallbackOriginal: true,
      reasonCode: "ambiguous-regional-track",
      reason: `Multiple regional tracks match ${requested}.`,
      disclosure: `Not adapted for your region (${requested}); multiple variants match, showing the original ${original.locale} track.`,
      rightsCode: null,
      manifest
    });
  }
  const candidate = candidates[0];
  const rights = evaluateMediaRights(manifest, { locale: candidate.locale, adaptationKind });
  if (!rights.allowed) {
    return selectedResolution(original, original, {
      requestedLocale: requested,
      adapted: false,
      fallbackOriginal: true,
      reasonCode: "rights-denied",
      reason: rights.reason,
      disclosure: `Not adapted for your region (${requested}): ${rights.reason} Showing the original ${original.locale} track.`,
      rightsCode: rights.code,
      manifest
    });
  }
  const hasCulturalTagChanges = candidate.cues.some((cue, index) => {
    const origCue = original.cues[index];
    return !origCue || !sameStringSet(origCue.culturalReferenceTags, cue.culturalReferenceTags);
  });
  if (hasCulturalTagChanges) {
    const culturalRights = evaluateMediaRights(manifest, {
      locale: candidate.locale,
      adaptationKind: "cultural-reference"
    });
    if (!culturalRights.allowed) {
      return selectedResolution(original, original, {
        requestedLocale: requested,
        adapted: false,
        fallbackOriginal: true,
        reasonCode: "rights-denied",
        reason: culturalRights.reason,
        disclosure: `Not adapted for your region (${requested}): ${culturalRights.reason} Showing the original ${original.locale} track.`,
        rightsCode: culturalRights.code,
        manifest
      });
    }
  }
  const adaptationErrors = validateRegionalTrackAdaptation(original, candidate);
  if (adaptationErrors.length) {
    return selectedResolution(original, original, {
      requestedLocale: requested,
      adapted: false,
      fallbackOriginal: true,
      reasonCode: "adaptation-not-approved",
      reason: adaptationErrors[0],
      disclosure: `Not adapted for your region (${requested}): ${adaptationErrors[0]} Showing the original ${original.locale} track.`,
      rightsCode: "approved",
      manifest
    });
  }
  return selectedResolution(candidate, original, {
    requestedLocale: requested,
    adapted: true,
    fallbackOriginal: false,
    reasonCode: "regional-selected",
    reason: "",
    disclosure: "",
    rightsCode: "approved",
    manifest
  });
}

export function describeMediaResolution(resolution) {
  if (!resolution || !resolution.track) return "Media playback unavailable.";
  if (resolution.adapted) {
    return `Regional ${resolution.track.locale} adaptation selected (source ${resolution.originalTrackId}).`;
  }
  if (resolution.fallbackOriginal) {
    return resolution.disclosure || `Not adapted for your region (${resolution.requestedLocale}); showing the original ${resolution.track.locale} track.`;
  }
  return `Original ${resolution.track.locale} track selected.`;
}
