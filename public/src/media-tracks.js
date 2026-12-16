// Declarative cue-point media tracks for lightweight client-side switching.
// Pure and platform-neutral: no DOM, storage, network, media assets, or scripts.

import { validateMediaAdaptationPolicy } from "./media-adaptation-policy.js";

export const MEDIA_TRACK_VERSION = 1;
export const MEDIA_TRACK_KINDS = Object.freeze(["original", "regional"]);
export const MAX_MEDIA_TRACK_CUES = 500;
export const MAX_MEDIA_TRACK_BYTES = 512 * 1024;
export const MAX_MEDIA_TRACK_DURATION_MS = 6 * 60 * 60 * 1000;
export const MAX_MEDIA_CUE_DURATION_MS = 2 * 60 * 1000;
export const MAX_MEDIA_SUBTITLE_LENGTH = 1000;
export const MAX_MEDIA_DUBBING_LENGTH = 1500;
export const MAX_MEDIA_CULTURAL_TAGS = 16;

const TRACK_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;
const CUE_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,47}$/;
const LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const LANGUAGE_PATTERN = /^[a-z]{2,3}$/;
const CULTURAL_TAG_PATTERN = /^[a-z][a-z0-9-]*(?::[a-z0-9][a-z0-9_-]*)+$/;
const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

const TRACK_KEYS = new Set([
  "version",
  "trackId",
  "mediaId",
  "locale",
  "language",
  "kind",
  "sourceTrackId",
  "rightsManifestId",
  "cues"
]);
const CUE_KEYS = new Set([
  "cueId",
  "startMs",
  "endMs",
  "speaker",
  "subtitle",
  "dubbingText",
  "culturalReferenceTags",
  "adaptationPolicy"
]);
const OPTIONAL_CUE_KEYS = new Set(["adaptationPolicy"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkKeys(value, allowed, label, errors, optionalKeys = null) {
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${label}: unknown field "${key}"`);
  }
  for (const key of allowed) {
    if (optionalKeys?.has(key)) continue;
    if (!(key in value)) errors.push(`${label}: missing field "${key}"`);
  }
}

function isBoundedText(value, minLength, maxLength) {
  if (typeof value !== "string") return false;
  if (CONTROL_CHARS_PATTERN.test(value)) return false;
  const trimmed = value.trim();
  return trimmed.length >= minLength && value.length <= maxLength;
}

function validateCueText(value, maxLength) {
  return typeof value === "string" && !CONTROL_CHARS_PATTERN.test(value) && value.length <= maxLength;
}

function isValidInteger(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function serializedSize(value) {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return Infinity;
  }
}

function validateCue(cue, index, errors) {
  const label = `track.cues[${index}]`;
  if (!isPlainObject(cue)) {
    errors.push(`${label}: expected a plain object`);
    return;
  }
  checkKeys(cue, CUE_KEYS, label, errors, OPTIONAL_CUE_KEYS);

  if (typeof cue.cueId !== "string" || !CUE_ID_PATTERN.test(cue.cueId)) {
    errors.push(`${label}.cueId: expected a 1-48 character lowercase id`);
  }
  if (!isValidInteger(cue.startMs, 0, MAX_MEDIA_TRACK_DURATION_MS)) {
    errors.push(`${label}.startMs: expected an integer from 0 to ${MAX_MEDIA_TRACK_DURATION_MS}`);
  }
  if (!isValidInteger(cue.endMs, 1, MAX_MEDIA_TRACK_DURATION_MS)) {
    errors.push(`${label}.endMs: expected an integer from 1 to ${MAX_MEDIA_TRACK_DURATION_MS}`);
  }
  if (Number.isInteger(cue.startMs) && Number.isInteger(cue.endMs)) {
    if (cue.endMs <= cue.startMs) {
      errors.push(`${label}.endMs: must be greater than startMs`);
    } else if (cue.endMs - cue.startMs > MAX_MEDIA_CUE_DURATION_MS) {
      errors.push(`${label}: cue duration must be at most ${MAX_MEDIA_CUE_DURATION_MS} ms`);
    }
  }
  if (!isBoundedText(cue.speaker, 1, 80)) {
    errors.push(`${label}.speaker: expected 1-80 printable characters`);
  }
  if (!validateCueText(cue.subtitle, MAX_MEDIA_SUBTITLE_LENGTH)) {
    errors.push(`${label}.subtitle: expected a string of at most ${MAX_MEDIA_SUBTITLE_LENGTH} printable characters`);
  }
  if (!validateCueText(cue.dubbingText, MAX_MEDIA_DUBBING_LENGTH)) {
    errors.push(`${label}.dubbingText: expected a string of at most ${MAX_MEDIA_DUBBING_LENGTH} printable characters`);
  }
  if (typeof cue.subtitle === "string" && typeof cue.dubbingText === "string") {
    if (!cue.subtitle.trim() && !cue.dubbingText.trim()) {
      errors.push(`${label}: at least one of subtitle or dubbingText must be non-empty`);
    }
  }
  if (!Array.isArray(cue.culturalReferenceTags)) {
    errors.push(`${label}.culturalReferenceTags: expected an array`);
  } else {
    if (cue.culturalReferenceTags.length > MAX_MEDIA_CULTURAL_TAGS) {
      errors.push(`${label}.culturalReferenceTags: at most ${MAX_MEDIA_CULTURAL_TAGS} tags are allowed`);
    }
    const seen = new Set();
    for (let tagIndex = 0; tagIndex < cue.culturalReferenceTags.length; tagIndex += 1) {
      const tag = cue.culturalReferenceTags[tagIndex];
      if (typeof tag !== "string" || !CULTURAL_TAG_PATTERN.test(tag)) {
        errors.push(`${label}.culturalReferenceTags[${tagIndex}]: expected a namespace:value lowercase tag`);
        continue;
      }
      if (seen.has(tag)) errors.push(`${label}.culturalReferenceTags[${tagIndex}]: duplicate tag "${tag}"`);
      seen.add(tag);
    }
  }
  if ("adaptationPolicy" in cue) {
    const cueTags = Array.isArray(cue.culturalReferenceTags) ? cue.culturalReferenceTags : null;
    const policyErrors = validateMediaAdaptationPolicy(cue.adaptationPolicy, { cueTags });
    for (const error of policyErrors) errors.push(`${label}.${error}`);
  }
}

export function validateMediaTrack(track) {
  const errors = [];
  if (!isPlainObject(track)) return ["track: expected a plain object"];
  checkKeys(track, TRACK_KEYS, "track", errors);

  if (track.version !== MEDIA_TRACK_VERSION) {
    errors.push(`track.version: expected ${MEDIA_TRACK_VERSION}`);
  }
  if (typeof track.trackId !== "string" || !TRACK_ID_PATTERN.test(track.trackId)) {
    errors.push("track.trackId: expected a 2-64 character lowercase id");
  }
  if (typeof track.mediaId !== "string" || !TRACK_ID_PATTERN.test(track.mediaId)) {
    errors.push("track.mediaId: expected a 2-64 character lowercase id");
  }
  if (typeof track.locale !== "string" || !LOCALE_PATTERN.test(track.locale)) {
    errors.push("track.locale: expected a locale such as en-US or he-IL");
  }
  if (typeof track.language !== "string" || !LANGUAGE_PATTERN.test(track.language)) {
    errors.push("track.language: expected a 2-3 letter language code");
  }
  if (!MEDIA_TRACK_KINDS.includes(track.kind)) {
    errors.push(`track.kind: expected one of ${MEDIA_TRACK_KINDS.join(", ")}`);
  }
  if (track.kind === "original") {
    if (track.sourceTrackId !== null) {
      errors.push("track.sourceTrackId: must be null for an original track");
    }
  } else if (track.kind === "regional") {
    if (typeof track.sourceTrackId !== "string" || !TRACK_ID_PATTERN.test(track.sourceTrackId)) {
      errors.push("track.sourceTrackId: regional tracks require the source original track id");
    } else if (track.sourceTrackId === track.trackId) {
      errors.push("track.sourceTrackId: a regional track cannot point to itself");
    }
  }
  if (typeof track.rightsManifestId !== "string" || !TRACK_ID_PATTERN.test(track.rightsManifestId)) {
    errors.push("track.rightsManifestId: expected a 2-64 character lowercase id");
  }

  if (!Array.isArray(track.cues)) {
    errors.push("track.cues: expected an array");
  } else {
    if (track.cues.length === 0) errors.push("track.cues: expected at least one cue");
    if (track.cues.length > MAX_MEDIA_TRACK_CUES) {
      errors.push(`track.cues: at most ${MAX_MEDIA_TRACK_CUES} cues are allowed`);
    }
    const seenCueIds = new Set();
    let previousEnd = null;
    for (let index = 0; index < track.cues.length; index += 1) {
      const cue = track.cues[index];
      validateCue(cue, index, errors);
      if (!isPlainObject(cue)) {
        previousEnd = null;
        continue;
      }
      if (typeof cue.cueId === "string") {
        if (seenCueIds.has(cue.cueId)) errors.push(`track.cues[${index}].cueId: duplicate cue id "${cue.cueId}"`);
        seenCueIds.add(cue.cueId);
      }
      if (Number.isInteger(cue.startMs) && Number.isInteger(cue.endMs)) {
        if (previousEnd !== null && cue.startMs < previousEnd) {
          errors.push(`track.cues[${index}]: cues must be ordered by startMs and must not overlap (startMs ${cue.startMs} is before previous endMs ${previousEnd})`);
        }
        previousEnd = Number.isInteger(cue.endMs) ? cue.endMs : previousEnd;
      } else {
        previousEnd = null;
      }
    }
  }

  if (serializedSize(track) > MAX_MEDIA_TRACK_BYTES) {
    errors.push(`track: serialized size must be at most ${MAX_MEDIA_TRACK_BYTES} bytes`);
  }
  return errors;
}

export function parseMediaTrack(raw) {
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
  if (validateMediaTrack(data).length > 0) return null;
  return structuredClone(data);
}

export function serializeMediaTrack(track) {
  const errors = validateMediaTrack(track);
  if (errors.length) throw new Error(`Invalid media track: ${errors.join("; ")}`);
  return JSON.stringify(track);
}

export function getMediaTrackDurationMs(track) {
  if (!isPlainObject(track) || !Array.isArray(track.cues) || track.cues.length === 0) return 0;
  let duration = 0;
  for (const cue of track.cues) {
    if (isPlainObject(cue) && Number.isInteger(cue.endMs) && cue.endMs > duration) {
      duration = cue.endMs;
    }
  }
  return duration;
}

export function formatMediaTrackTime(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "00:00.000";
  const totalMs = Math.floor(ms);
  const minutes = Math.floor(totalMs / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const millis = totalMs % 1000;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

export function describeMediaTrack(track) {
  const errors = validateMediaTrack(track);
  if (errors.length) return "Media track unavailable.";
  const duration = formatMediaTrackTime(getMediaTrackDurationMs(track));
  return `${track.kind === "original" ? "Original" : "Regional"} track ${track.locale} for ${track.mediaId}: ${track.cues.length} cues, ${duration} total.`;
}
