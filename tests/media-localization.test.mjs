import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import {
  MAX_ADAPTABLE_REFERENCES,
  MAX_ADAPTATION_POLICY_BYTES,
  MAX_PROTECTED_ITEMS,
  MEDIA_ADAPTABLE_REFERENCE_KINDS,
  createEmptyMediaAdaptationPolicy,
  describeMediaAdaptationPolicy,
  evaluateMediaReferenceAdaptation,
  getMediaAdaptableReference,
  validateMediaAdaptationPolicy
} from "../public/src/media-adaptation-policy.js";
import {
  MEDIA_ADAPTATION_KINDS,
  MEDIA_CONSENT_STATUSES,
  MAX_MEDIA_RIGHTS_BYTES,
  MAX_MEDIA_RIGHTS_LOCALES,
  MEDIA_RIGHTS_LICENSES,
  MEDIA_RIGHTS_VERSION,
  describeMediaRights,
  evaluateMediaRights,
  parseMediaRightsManifest,
  serializeMediaRightsManifest,
  validateMediaRightsManifest
} from "../public/src/media-rights.js";
import {
  describeMediaResolution,
  isSupportedMediaLocale,
  normalizeMediaLocale,
  resolveMediaTrack,
  validateRegionalTrackAdaptation
} from "../public/src/media-locale.js";
import {
  MEDIA_TIMELINE_MAX_RATE,
  MEDIA_TIMELINE_MIN_RATE,
  MEDIA_TIMELINE_VERSION,
  advanceMediaTimeline,
  createMediaTimeline,
  describeMediaTimeline,
  findMediaCueAt,
  getMediaTimelineCue,
  pauseMediaTimeline,
  playMediaTimeline,
  seekMediaTimeline,
  setMediaTimelineRate,
  switchMediaTimelineTrack,
  validateMediaTimelineTrackSwitch
} from "../public/src/media-timeline.js";
import {
  MEDIA_CAPTIONS_VERSION,
  MAX_READING_CHARS_PER_SECOND,
  RTL_LANGUAGE_CODES,
  RTL_FONT_IDS,
  isRtlLocale,
  isRtlScriptText,
  getCaptionDirection,
  getRequiredReadingMs,
  checkCaptionReadingSpeed,
  getCueCaptionText,
  formatCaptionSpeaker,
  withCaptionSpeaker,
  resolveCaptionCue,
  splitCaptionTextIntoChunks,
  buildCaptionSegments,
  buildCaptionTranscript,
  isRtlCapableFont,
  describeMediaCaptions
} from "../public/src/media-captions.js";
import {
  MEDIA_SPEECH_VERSION,
  KNOWN_SPEECH_VOICES,
  isKnownSpeechVoiceId,
  validateSpeechVoice,
  isSpeechConsentGranted,
  buildSpeechPreview,
  describeSpeechPreview
} from "../public/src/media-speech.js";
import {
  MEDIA_SESSION_STATUSES,
  MEDIA_SESSION_VERSION,
  advanceMediaSession,
  createMediaSession,
  describeMediaSession,
  getMediaSessionPresentation,
  pauseMediaSession,
  playMediaSession,
  seekMediaSession,
  setMediaSessionConsent,
  setMediaSessionRate,
  switchMediaSessionLocale,
  switchMediaSessionTrack
} from "../public/src/media-session.js";
import {
  MAX_MEDIA_TRACK_BYTES,
  MAX_MEDIA_TRACK_CUES,
  MAX_MEDIA_TRACK_DURATION_MS,
  MAX_MEDIA_CUE_DURATION_MS,
  MAX_MEDIA_CULTURAL_TAGS,
  MAX_MEDIA_DUBBING_LENGTH,
  MAX_MEDIA_SUBTITLE_LENGTH,
  MEDIA_TRACK_KINDS,
  MEDIA_TRACK_VERSION,
  describeMediaTrack,
  formatMediaTrackTime,
  getMediaTrackDurationMs,
  parseMediaTrack,
  serializeMediaTrack,
  validateMediaTrack
} from "../public/src/media-tracks.js";

const clone = value => structuredClone(value);

const approvedManifest = {
  version: 1,
  manifestId: "rights-brooklyn-short",
  mediaId: "brooklyn-short",
  title: "A Brooklyn Corner",
  creator: { name: "Mul-Yon Originals", rightsHolder: "Mul-Yon Originals" },
  license: "creator-opt-in",
  consentStatus: "approved",
  allowedLocales: ["en-US", "he-IL"],
  allowedAdaptationKinds: ["subtitle", "dubbing", "cultural-reference"],
  optIn: { enabled: true, approvedBy: "Studio Review", approvedAt: "2026-12-16T10:00:00Z" },
  revocation: { revoked: false, revokedAt: null, reason: "" },
  attributionText: "Original short created for Mul-Yon."
};

const originalTrack = {
  version: 1,
  trackId: "corner-original-en-us",
  mediaId: "brooklyn-short",
  locale: "en-US",
  language: "en",
  kind: "original",
  sourceTrackId: null,
  rightsManifestId: "rights-brooklyn-short",
  cues: [
    {
      cueId: "c1",
      startMs: 0,
      endMs: 3000,
      speaker: "Narrator",
      subtitle: "Every winter, the block hangs its lights.",
      dubbingText: "Every winter, the block hangs its lights.",
      culturalReferenceTags: ["holiday:christmas"]
    },
    {
      cueId: "c2",
      startMs: 3000,
      endMs: 6000,
      speaker: "Nora",
      subtitle: "Meet me at the diner after the game.",
      dubbingText: "Meet me at the diner after the game.",
      culturalReferenceTags: ["food:diner", "sports:baseball"]
    }
  ]
};

const regionalTrack = {
  version: 1,
  trackId: "corner-regional-he-il",
  mediaId: "brooklyn-short",
  locale: "he-IL",
  language: "he",
  kind: "regional",
  sourceTrackId: "corner-original-en-us",
  rightsManifestId: "rights-brooklyn-short",
  cues: [
    {
      cueId: "c1",
      startMs: 0,
      endMs: 3000,
      speaker: "מקריא",
      subtitle: "בכל חורף השכונה תולה אורות של חנוכה.",
      dubbingText: "בכל חורף השכונה תולה אורות של חנוכה.",
      culturalReferenceTags: ["holiday:hanukkah"]
    },
    {
      cueId: "c2",
      startMs: 3000,
      endMs: 6000,
      speaker: "נורה",
      subtitle: "תפגוש אותי בדיינר אחרי המשחק.",
      dubbingText: "תפגוש אותי בדיינר אחרי המשחק.",
      culturalReferenceTags: ["food:diner", "sports:baseball"]
    }
  ]
};

// ---- Constants and approved rights manifests ----
assert.equal(MEDIA_RIGHTS_VERSION, 1);
assert.deepEqual([...MEDIA_RIGHTS_LICENSES], ["original", "public-domain", "cc0", "creator-opt-in", "licensed"]);
assert.deepEqual([...MEDIA_ADAPTATION_KINDS], ["subtitle", "dubbing", "cultural-reference"]);
assert.deepEqual([...MEDIA_CONSENT_STATUSES], ["approved", "pending", "denied", "revoked"]);
assert.ok(MAX_MEDIA_RIGHTS_LOCALES >= 2 && MAX_MEDIA_RIGHTS_BYTES >= 4096);

assert.deepEqual(validateMediaRightsManifest(approvedManifest), []);
const serializedManifest = serializeMediaRightsManifest(approvedManifest);
assert.deepEqual(JSON.parse(serializedManifest), approvedManifest);
const parsedManifest = parseMediaRightsManifest(serializedManifest);
assert.deepEqual(parsedManifest, approvedManifest);
assert.notEqual(parsedManifest, approvedManifest, "parse returns a detached copy");
assert.equal(parseMediaRightsManifest(approvedManifest) !== approvedManifest, true);
assert.equal(parseMediaRightsManifest(serializedManifest).optIn.enabled, true);
assert.deepEqual(parseMediaRightsManifest(null), null);
assert.deepEqual(parseMediaRightsManifest(""), null);
assert.deepEqual(parseMediaRightsManifest("{bad json"), null);
assert.deepEqual(parseMediaRightsManifest([]), null);
assert.deepEqual(parseMediaRightsManifest({ ...approvedManifest, version: 2 }), null);
assert.deepEqual(parseMediaRightsManifest({ ...approvedManifest, extra: true }), null);
assert.throws(() => serializeMediaRightsManifest({ ...approvedManifest, extra: true }), /Invalid media rights manifest/);

const manifestSnapshot = clone(approvedManifest);
validateMediaRightsManifest(approvedManifest);
serializeMediaRightsManifest(approvedManifest);
parseMediaRightsManifest(serializedManifest);
assert.deepEqual(approvedManifest, manifestSnapshot, "rights helpers do not mutate inputs");

assert.deepEqual(evaluateMediaRights(approvedManifest, { locale: "he-IL", adaptationKind: "dubbing" }), { allowed: true, code: "approved", reason: "" });
assert.equal(evaluateMediaRights(approvedManifest, { locale: "he-il", adaptationKind: "subtitle" }).allowed, true, "locale comparisons are case-insensitive");
assert.equal(evaluateMediaRights(approvedManifest, { locale: "en-US", adaptationKind: "cultural-reference" }).allowed, true);
assert.equal(evaluateMediaRights(approvedManifest, { locale: "fr-FR", adaptationKind: "dubbing" }).code, "locale-not-allowed");
assert.equal(evaluateMediaRights(approvedManifest, { locale: "", adaptationKind: "dubbing" }).code, "locale-not-allowed");
assert.equal(evaluateMediaRights(approvedManifest, { locale: "en-US", adaptationKind: "lip-sync" }).code, "adaptation-not-approved");
assert.equal(evaluateMediaRights(approvedManifest, { locale: "en-US", adaptationKind: "" }).code, "adaptation-not-approved");
assert.equal(evaluateMediaRights(null, { locale: "en-US", adaptationKind: "subtitle" }).code, "invalid-manifest");
assert.equal(evaluateMediaRights({ ...approvedManifest, version: 99 }, { locale: "en-US", adaptationKind: "subtitle" }).allowed, false);

assert.equal(
  describeMediaRights(approvedManifest),
  "A Brooklyn Corner (creator-opt-in): approved for en-US, he-IL; adaptations: subtitle, dubbing, cultural-reference."
);
assert.equal(describeMediaRights({ ...approvedManifest, version: 2 }), "Media rights unavailable.");
assert.equal(describeMediaRights({ ...approvedManifest, allowedAdaptationKinds: [] }), "A Brooklyn Corner (creator-opt-in): approved for en-US, he-IL; adaptations: none.");

// Default deny for pending, denied, revoked, or narrowed scopes.
const pendingManifest = {
  ...approvedManifest,
  consentStatus: "pending",
  optIn: { enabled: false, approvedBy: null, approvedAt: null }
};
assert.deepEqual(validateMediaRightsManifest(pendingManifest), []);
assert.equal(evaluateMediaRights(pendingManifest, { locale: "en-US", adaptationKind: "subtitle" }).code, "consent-not-approved");

const deniedManifest = {
  ...approvedManifest,
  consentStatus: "denied",
  optIn: { enabled: false, approvedBy: null, approvedAt: null }
};
assert.deepEqual(validateMediaRightsManifest(deniedManifest), []);
assert.equal(evaluateMediaRights(deniedManifest, { locale: "en-US", adaptationKind: "subtitle" }).allowed, false);

const revokedManifest = {
  ...approvedManifest,
  consentStatus: "revoked",
  optIn: { enabled: false, approvedBy: null, approvedAt: null },
  revocation: { revoked: true, revokedAt: "2026-12-16T11:00:00Z", reason: "Rights holder withdrew approval." }
};
assert.deepEqual(validateMediaRightsManifest(revokedManifest), []);
const revokedDecision = evaluateMediaRights(revokedManifest, { locale: "en-US", adaptationKind: "subtitle" });
assert.equal(revokedDecision.allowed, false);
assert.equal(revokedDecision.code, "revoked");
assert.match(revokedDecision.reason, /withdrew approval/);
assert.equal(describeMediaRights(revokedManifest), "A Brooklyn Corner (creator-opt-in): revoked for en-US, he-IL; adaptations: subtitle, dubbing, cultural-reference.");

const subtitleOnlyManifest = { ...approvedManifest, allowedAdaptationKinds: ["subtitle"] };
assert.equal(evaluateMediaRights(subtitleOnlyManifest, { locale: "en-US", adaptationKind: "subtitle" }).allowed, true);
assert.equal(evaluateMediaRights(subtitleOnlyManifest, { locale: "en-US", adaptationKind: "dubbing" }).code, "adaptation-not-approved");
const publicDomainManifest = { ...approvedManifest, license: "public-domain" };
assert.deepEqual(validateMediaRightsManifest(publicDomainManifest), []);
assert.equal(evaluateMediaRights(publicDomainManifest, { locale: "en-US", adaptationKind: "subtitle" }).allowed, true);

// Invalid rights manifests.
const rightsErrorCases = [
  [null, /plain object/],
  [[], /plain object/],
  [{ ...approvedManifest, extra: true }, /unknown field "extra"/],
  [(() => { const value = clone(approvedManifest); delete value.attributionText; return value; })(), /missing field "attributionText"/],
  [{ ...approvedManifest, version: 2 }, /manifest\.version/],
  [{ ...approvedManifest, manifestId: "Bad_ID" }, /manifest\.manifestId/],
  [{ ...approvedManifest, mediaId: "x" }, /manifest\.mediaId/],
  [{ ...approvedManifest, title: "   " }, /manifest\.title/],
  [{ ...approvedManifest, creator: null }, /manifest\.creator/],
  [{ ...approvedManifest, creator: { name: "A" } }, /missing field "rightsHolder"/],
  [{ ...approvedManifest, creator: { name: "A", rightsHolder: "B", extra: 1 } }, /unknown field "extra"/],
  [{ ...approvedManifest, creator: { name: "A", rightsHolder: "\u0000bad" } }, /rightsHolder/],
  [{ ...approvedManifest, license: "all-rights-reserved" }, /manifest\.license/],
  [{ ...approvedManifest, consentStatus: "maybe" }, /manifest\.consentStatus/],
  [{ ...approvedManifest, allowedLocales: [] }, /allowedLocales: expected a non-empty array/],
  [{ ...approvedManifest, allowedLocales: "en-US" }, /allowedLocales: expected a non-empty array/],
  [{ ...approvedManifest, allowedLocales: ["english"] }, /invalid value/],
  [{ ...approvedManifest, allowedLocales: ["en-US", "en-us"] }, /duplicate value/],
  [{ ...approvedManifest, allowedLocales: Array.from({ length: MAX_MEDIA_RIGHTS_LOCALES + 1 }, (_, i) => `en-US`) }, /at most 64/],
  [{ ...approvedManifest, allowedAdaptationKinds: "subtitle" }, /allowedAdaptationKinds: expected an array/],
  [{ ...approvedManifest, allowedAdaptationKinds: ["subtitle", "telepathy"] }, /unsupported value/],
  [{ ...approvedManifest, allowedAdaptationKinds: ["subtitle", "subtitle"] }, /duplicate value/],
  [{ ...approvedManifest, optIn: null }, /manifest\.optIn/],
  [{ ...approvedManifest, optIn: { ...approvedManifest.optIn, enabled: "yes" } }, /optIn\.enabled/],
  [{ ...approvedManifest, optIn: { enabled: true, approvedBy: "", approvedAt: "2026-12-16T10:00:00Z" } }, /approvedBy/],
  [{ ...approvedManifest, optIn: { enabled: true, approvedBy: "Studio", approvedAt: "yesterday" } }, /approvedAt/],
  [{ ...approvedManifest, optIn: { enabled: false, approvedBy: "Studio", approvedAt: null } }, /approvedBy.*null/],
  [{ ...approvedManifest, optIn: { enabled: false, approvedBy: null, approvedAt: "2026-12-16T10:00:00Z" } }, /approvedAt.*null/],
  [{ ...approvedManifest, revocation: null }, /manifest\.revocation/],
  [{ ...approvedManifest, revocation: { revoked: "no", revokedAt: null, reason: "" } }, /revocation\.revoked/],
  [{ ...approvedManifest, revocation: { revoked: true, revokedAt: null, reason: "x" } }, /revokedAt/],
  [{ ...approvedManifest, revocation: { revoked: false, revokedAt: "2026-12-16T10:00:00Z", reason: "" } }, /revokedAt.*null/],
  [{ ...approvedManifest, revocation: { revoked: false, revokedAt: null, reason: "oops" } }, /reason.*empty/],
  [{ ...approvedManifest, revocation: { revoked: false, revokedAt: null, reason: "x".repeat(241) } }, /reason/],
  [{ ...approvedManifest, attributionText: "" }, /attributionText/],
  [{ ...approvedManifest, attributionText: "x".repeat(501) }, /attributionText/],
  [{ ...approvedManifest, consentStatus: "approved", optIn: { enabled: false, approvedBy: null, approvedAt: null } }, /optIn\.enabled.*approved/],
  [{ ...approvedManifest, consentStatus: "pending", optIn: { ...approvedManifest.optIn } }, /optIn\.enabled.*approved/],
  [{ ...approvedManifest, consentStatus: "revoked", revocation: { revoked: false, revokedAt: null, reason: "" } }, /revocation\.revoked/],
  [{ ...approvedManifest, consentStatus: "pending", optIn: { enabled: false, approvedBy: null, approvedAt: null }, revocation: { revoked: true, revokedAt: "2026-12-16T11:00:00Z", reason: "Withdrawn" } }, /revoked.*revoked/],
  [{ ...approvedManifest, consentStatus: "approved", revocation: { revoked: true, revokedAt: "2026-12-16T11:00:00Z", reason: "Withdrawn" } }, /revoked/]
];
for (const [manifest, pattern] of rightsErrorCases) {
  const errors = validateMediaRightsManifest(manifest);
  assert.ok(errors.some(error => pattern.test(error)), `expected rights error matching ${pattern}, got: ${errors.join(" | ")}`);
  assert.equal(parseMediaRightsManifest(manifest), null);
}

// ---- Cue-point media tracks ----
assert.equal(MEDIA_TRACK_VERSION, 1);
assert.deepEqual([...MEDIA_TRACK_KINDS], ["original", "regional"]);
assert.ok(MAX_MEDIA_TRACK_CUES >= 100 && MAX_MEDIA_TRACK_BYTES >= 65536);
assert.ok(MAX_MEDIA_TRACK_DURATION_MS > MAX_MEDIA_CUE_DURATION_MS);
assert.ok(MAX_MEDIA_CULTURAL_TAGS > 0 && MAX_MEDIA_SUBTITLE_LENGTH > 0 && MAX_MEDIA_DUBBING_LENGTH > 0);

assert.deepEqual(validateMediaTrack(originalTrack), []);
assert.deepEqual(validateMediaTrack(regionalTrack), []);
const serializedTrack = serializeMediaTrack(originalTrack);
assert.deepEqual(JSON.parse(serializedTrack), originalTrack);
const parsedTrack = parseMediaTrack(serializedTrack);
assert.deepEqual(parsedTrack, originalTrack);
assert.notEqual(parsedTrack, originalTrack, "parse returns a detached copy");
assert.equal(parseMediaTrack(originalTrack) !== originalTrack, true);
assert.equal(parseMediaTrack(serializedTrack).cues.length, 2);
assert.deepEqual(parseMediaTrack(null), null);
assert.deepEqual(parseMediaTrack(""), null);
assert.deepEqual(parseMediaTrack("{bad json"), null);
assert.deepEqual(parseMediaTrack([]), null);
assert.deepEqual(parseMediaTrack({ ...originalTrack, version: 2 }), null);
assert.deepEqual(parseMediaTrack({ ...originalTrack, extra: true }), null);
assert.throws(() => serializeMediaTrack({ ...originalTrack, extra: true }), /Invalid media track/);

const trackSnapshot = clone(originalTrack);
validateMediaTrack(originalTrack);
serializeMediaTrack(originalTrack);
parseMediaTrack(serializedTrack);
assert.deepEqual(originalTrack, trackSnapshot, "track helpers do not mutate inputs");

assert.equal(getMediaTrackDurationMs(originalTrack), 6000);
assert.equal(getMediaTrackDurationMs(regionalTrack), 6000);
assert.equal(getMediaTrackDurationMs(null), 0);
assert.equal(getMediaTrackDurationMs({ cues: [] }), 0);
assert.equal(formatMediaTrackTime(0), "00:00.000");
assert.equal(formatMediaTrackTime(3000), "00:03.000");
assert.equal(formatMediaTrackTime(60500), "01:00.500");
assert.equal(formatMediaTrackTime(1234567), "20:34.567");
assert.equal(formatMediaTrackTime(-1), "00:00.000");
assert.equal(formatMediaTrackTime(Number.NaN), "00:00.000");
assert.equal(describeMediaTrack(originalTrack), "Original track en-US for brooklyn-short: 2 cues, 00:06.000 total.");
assert.equal(describeMediaTrack(regionalTrack), "Regional track he-IL for brooklyn-short: 2 cues, 00:06.000 total.");
assert.equal(describeMediaTrack({ ...originalTrack, version: 2 }), "Media track unavailable.");

const withCue = (overrides, index = 0) => {
  const track = clone(originalTrack);
  track.cues[index] = { ...track.cues[index], ...overrides };
  return track;
};
const withCues = cues => ({ ...clone(originalTrack), cues });
const cueBase = {
  cueId: "c3",
  startMs: 6000,
  endMs: 9000,
  speaker: "Nora",
  subtitle: "Third line.",
  dubbingText: "",
  culturalReferenceTags: []
};

// Valid edge cases.
assert.deepEqual(validateMediaTrack({ ...clone(originalTrack), cues: [originalTrack.cues[0], { ...cueBase, startMs: 3000, endMs: 6000 }] }), [], "adjacent cues are allowed");
assert.deepEqual(validateMediaTrack({ ...clone(originalTrack), cues: [originalTrack.cues[0], { ...cueBase, startMs: 4000, endMs: 5000 }] }), [], "gaps between cues are allowed");
assert.deepEqual(validateMediaTrack(withCue({ subtitle: "", dubbingText: "Spoken only." })), [], "dubbing-only cues are allowed");
assert.deepEqual(validateMediaTrack(withCue({ subtitle: "Subtitle only.", dubbingText: "" })), [], "subtitle-only cues are allowed");
assert.deepEqual(validateMediaTrack(withCue({ culturalReferenceTags: [] })), [], "cues may have no cultural reference tags");
assert.ok(validateMediaTrack({ ...clone(originalTrack), extra: undefined }).some(error => error.includes("unknown field")));

// Invalid tracks and cues.
const trackErrorCases = [
  [null, /plain object/],
  [[], /plain object/],
  [{ ...originalTrack, extra: true }, /unknown field "extra"/],
  [(() => { const value = clone(originalTrack); delete value.cues; return value; })(), /missing field "cues"/],
  [{ ...originalTrack, version: 2 }, /track\.version/],
  [{ ...originalTrack, trackId: "Bad_ID" }, /track\.trackId/],
  [{ ...originalTrack, trackId: "x" }, /track\.trackId/],
  [{ ...originalTrack, mediaId: "Bad" }, /track\.mediaId/],
  [{ ...originalTrack, locale: "english" }, /track\.locale/],
  [{ ...originalTrack, language: "english" }, /track\.language/],
  [{ ...originalTrack, kind: "dub" }, /track\.kind/],
  [{ ...originalTrack, sourceTrackId: "something" }, /sourceTrackId.*null/],
  [{ ...regionalTrack, sourceTrackId: null }, /sourceTrackId/],
  [{ ...regionalTrack, sourceTrackId: regionalTrack.trackId }, /cannot point to itself/],
  [{ ...originalTrack, rightsManifestId: "x" }, /rightsManifestId/],
  [{ ...originalTrack, cues: null }, /track\.cues: expected an array/],
  [withCues([]), /at least one cue/],
  [withCues(Array.from({ length: MAX_MEDIA_TRACK_CUES + 1 }, (_, index) => ({
    ...cueBase,
    cueId: `c${index}`,
    startMs: index * 1000,
    endMs: index * 1000 + 500
  }))), /at most 500 cues/],
  [withCues([null]), /cues\[0\]: expected a plain object/],
  [withCues([{ ...cueBase, extra: true }]), /unknown field "extra"/],
  [withCues([(() => { const cue = { ...cueBase }; delete cue.speaker; return cue; })()]), /missing field "speaker"/],
  [withCue({ cueId: "Bad Cue" }), /cueId/],
  [withCues([originalTrack.cues[0], { ...originalTrack.cues[0], startMs: 3000, endMs: 6000 }]), /duplicate cue id/],
  [withCue({ startMs: -1 }), /startMs/],
  [withCue({ startMs: 1.5 }), /startMs/],
  [withCue({ startMs: MAX_MEDIA_TRACK_DURATION_MS + 1 }), /startMs/],
  [withCue({ endMs: "3000" }), /endMs/],
  [withCue({ endMs: 0, startMs: 0 }), /endMs/],
  [withCue({ endMs: 0, startMs: 0 }), /greater than startMs/],
  [withCue({ endMs: MAX_MEDIA_CUE_DURATION_MS + 1 }), /cue duration/],
  [withCue({ endMs: MAX_MEDIA_TRACK_DURATION_MS + 1 }), /endMs/],
  [withCue({ speaker: "" }), /speaker/],
  [withCue({ speaker: "x".repeat(81) }), /speaker/],
  [withCue({ speaker: "Bad\u0000Name" }), /speaker/],
  [withCue({ subtitle: "x".repeat(MAX_MEDIA_SUBTITLE_LENGTH + 1) }), /subtitle/],
  [withCue({ dubbingText: "x".repeat(MAX_MEDIA_DUBBING_LENGTH + 1) }), /dubbingText/],
  [withCue({ subtitle: "bad\u0007text" }), /subtitle/],
  [withCue({ subtitle: "", dubbingText: "" }), /at least one of subtitle or dubbingText/],
  [withCue({ subtitle: "   ", dubbingText: "" }), /at least one of subtitle or dubbingText/],
  [withCue({ culturalReferenceTags: "holiday:christmas" }), /culturalReferenceTags: expected an array/],
  [withCue({ culturalReferenceTags: Array.from({ length: MAX_MEDIA_CULTURAL_TAGS + 1 }, (_, i) => `tag:t${i}`) }), /at most 16 tags/],
  [withCue({ culturalReferenceTags: ["Not-A-Tag"] }), /namespace:value/],
  [withCue({ culturalReferenceTags: ["holiday:christmas", "holiday:christmas"] }), /duplicate tag/],
  [withCues([originalTrack.cues[0], { ...cueBase, startMs: 2999, endMs: 5000 }]), /must be ordered by startMs and must not overlap/],
  [withCues([originalTrack.cues[1], originalTrack.cues[0]]), /must be ordered by startMs and must not overlap/]
];
for (const [track, pattern] of trackErrorCases) {
  const errors = validateMediaTrack(track);
  assert.ok(errors.some(error => pattern.test(error)), `expected track error matching ${pattern}, got: ${errors.join(" | ")}`);
  assert.equal(parseMediaTrack(track), null);
}

// Oversized serialized track is rejected even with an otherwise valid shape.
const hugeTrack = {
  ...clone(originalTrack),
  trackId: "huge-original-en-us",
  cues: Array.from({ length: 500 }, (_, index) => ({
    cueId: `c${index}`,
    startMs: index * 1000,
    endMs: index * 1000 + 900,
    speaker: "Narrator",
    subtitle: "s".repeat(MAX_MEDIA_SUBTITLE_LENGTH),
    dubbingText: "d".repeat(MAX_MEDIA_DUBBING_LENGTH),
    culturalReferenceTags: []
  }))
};
assert.ok(validateMediaTrack(hugeTrack).some(error => error.includes(`at most ${MAX_MEDIA_TRACK_BYTES} bytes`)));
assert.equal(parseMediaTrack(hugeTrack), null);
assert.throws(() => serializeMediaTrack(hugeTrack), /Invalid media track/);

// ---- Per-cue adaptation policy metadata ----
assert.equal(MAX_ADAPTABLE_REFERENCES, 16);
assert.equal(MAX_PROTECTED_ITEMS, 24);
assert.ok(MAX_ADAPTATION_POLICY_BYTES >= 4096);
assert.deepEqual([...MEDIA_ADAPTABLE_REFERENCE_KINDS], ["holiday", "food", "sports", "local-institution", "slang", "humor"]);

const validPolicy = {
  adaptableReferences: [
    {
      referenceId: "holiday:christmas",
      kind: "holiday",
      rationale: "Localizes the winter holiday reference while preserving the December street-lights scene."
    },
    {
      referenceId: "sports:baseball",
      kind: "sports",
      rationale: "Localizes the sport reference while preserving the after-game meetup."
    }
  ],
  protectedStoryFacts: ["Every December the block hangs winter lights over the avenue."],
  protectedNames: ["Nora", "Sam"]
};
const policyTags = ["holiday:christmas", "sports:baseball", "food:diner"];

const emptyPolicy = createEmptyMediaAdaptationPolicy();
assert.deepEqual(emptyPolicy, { adaptableReferences: [], protectedStoryFacts: [], protectedNames: [] });
assert.deepEqual(validateMediaAdaptationPolicy(emptyPolicy), []);
assert.deepEqual(validateMediaAdaptationPolicy(validPolicy), []);
assert.deepEqual(validateMediaAdaptationPolicy(validPolicy, { cueTags: policyTags }), []);
assert.equal(describeMediaAdaptationPolicy(validPolicy), "Adaptation policy: 2 adaptable references (holiday, sports); 1 protected fact; 2 protected names.");
assert.equal(describeMediaAdaptationPolicy(emptyPolicy), "Adaptation policy: 0 adaptable references (none); 0 protected facts; 0 protected names.");
assert.equal(describeMediaAdaptationPolicy({ ...validPolicy, extra: true }), "Adaptation policy unavailable.");

const policySnapshot = clone(validPolicy);
validateMediaAdaptationPolicy(validPolicy);
describeMediaAdaptationPolicy(validPolicy);
getMediaAdaptableReference(validPolicy, "holiday:christmas");
assert.deepEqual(validPolicy, policySnapshot, "policy helpers do not mutate inputs");

const adaptableRef = getMediaAdaptableReference(validPolicy, "holiday:christmas");
assert.deepEqual(adaptableRef, validPolicy.adaptableReferences[0]);
assert.notEqual(adaptableRef, validPolicy.adaptableReferences[0], "returns a detached copy");
adaptableRef.kind = "humor";
assert.equal(validPolicy.adaptableReferences[0].kind, "holiday");
assert.equal(getMediaAdaptableReference(validPolicy, "food:diner"), null);
assert.equal(getMediaAdaptableReference({ ...validPolicy, extra: true }, "holiday:christmas"), null);

const allowedAdaptation = evaluateMediaReferenceAdaptation(validPolicy, {
  originalReferenceId: "holiday:christmas",
  adaptedReferenceId: "holiday:hanukkah",
  cueTags: policyTags
});
assert.deepEqual(allowedAdaptation, {
  allowed: true,
  code: "adaptable",
  reason: validPolicy.adaptableReferences[0].rationale
});
assert.equal(evaluateMediaReferenceAdaptation(validPolicy, {
  originalReferenceId: "holiday:christmas",
  adaptedReferenceId: "holiday:christmas",
  cueTags: policyTags
}).code, "unchanged");
assert.equal(evaluateMediaReferenceAdaptation(validPolicy, {
  originalReferenceId: "food:diner",
  adaptedReferenceId: "food:fonda",
  cueTags: policyTags
}).code, "reference-not-adaptable");
assert.equal(evaluateMediaReferenceAdaptation(validPolicy, {
  originalReferenceId: "food:diner",
  adaptedReferenceId: "food:fonda",
  cueTags: ["holiday:christmas", "sports:baseball"]
}).code, "reference-not-in-cue");
assert.equal(evaluateMediaReferenceAdaptation(validPolicy, {
  originalReferenceId: "holiday:christmas",
  adaptedReferenceId: "Not A Tag",
  cueTags: policyTags
}).code, "invalid-reference");
assert.equal(evaluateMediaReferenceAdaptation(validPolicy, {
  originalReferenceId: "",
  adaptedReferenceId: "holiday:hanukkah",
  cueTags: policyTags
}).code, "invalid-reference");
assert.equal(evaluateMediaReferenceAdaptation({ ...validPolicy, extra: true }, {
  originalReferenceId: "holiday:christmas",
  adaptedReferenceId: "holiday:hanukkah"
}).code, "invalid-policy");

// A cue with a protected reference policy denies changing that reference by default.
const strictPolicy = createEmptyMediaAdaptationPolicy();
strictPolicy.protectedStoryFacts = ["Every December the block hangs winter lights over the avenue."];
strictPolicy.protectedNames = ["Nora"];
assert.deepEqual(validateMediaAdaptationPolicy(strictPolicy), []);
assert.equal(evaluateMediaReferenceAdaptation(strictPolicy, {
  originalReferenceId: "holiday:christmas",
  adaptedReferenceId: "holiday:hanukkah"
}).code, "reference-not-adaptable");

const policyErrorCases = [
  [null, /plain object/],
  [[], /plain object/],
  [{ ...clone(validPolicy), extra: true }, /unknown field "extra"/],
  [(() => { const value = clone(validPolicy); delete value.protectedNames; return value; })(), /missing field "protectedNames"/],
  [{ ...clone(validPolicy), adaptableReferences: null }, /adaptableReferences: expected an array/],
  [{ ...clone(validPolicy), adaptableReferences: Array.from({ length: MAX_ADAPTABLE_REFERENCES + 1 }, (_, i) => ({ referenceId: `tag:t${i}`, kind: "holiday", rationale: "A valid rationale." })) }, /at most 16 references/],
  [{ ...clone(validPolicy), adaptableReferences: [null] }, /expected a plain object/],
  [{ ...clone(validPolicy), adaptableReferences: [{ ...clone(validPolicy.adaptableReferences[0]), extra: true }] }, /unknown field "extra"/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "holiday:christmas", kind: "holiday" }] }, /missing field "rationale"/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "Christmas", kind: "holiday", rationale: "A valid rationale." }] }, /referenceId/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "holiday", kind: "holiday", rationale: "A valid rationale." }] }, /referenceId/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "holiday:christmas", kind: "holiday", rationale: "A valid rationale." }, { referenceId: "holiday:christmas", kind: "holiday", rationale: "Another valid rationale." }] }, /duplicate reference id/],
  [{ ...clone(validPolicy), adaptableReferences: [validPolicy.adaptableReferences[0]] }, /must be listed in the cue's culturalReferenceTags/, { cueTags: ["sports:baseball"] }],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "holiday:christmas", kind: "religion", rationale: "A valid rationale." }] }, /expected one of/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "holiday:christmas", kind: "holiday", rationale: "" }] }, /rationale: required/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "holiday:christmas", kind: "holiday", rationale: "short" }] }, /rationale: required/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: "holiday:christmas", kind: "holiday", rationale: "x".repeat(241) }] }, /rationale: required/],
  [{ ...clone(validPolicy), adaptableReferences: [{ referenceId: `holiday:${"x".repeat(80)}`, kind: "holiday", rationale: "A valid rationale." }] }, /referenceId/],
  [{ ...clone(validPolicy), protectedStoryFacts: "none" }, /protectedStoryFacts: expected an array/],
  [{ ...clone(validPolicy), protectedStoryFacts: Array.from({ length: MAX_PROTECTED_ITEMS + 1 }, (_, i) => `Fact ${i}.`) }, /at most 24 values/],
  [{ ...clone(validPolicy), protectedStoryFacts: [""] }, /protectedStoryFacts\[0\]/],
  [{ ...clone(validPolicy), protectedStoryFacts: ["x".repeat(161)] }, /protectedStoryFacts\[0\]/],
  [{ ...clone(validPolicy), protectedStoryFacts: ["Same fact.", "same fact."] }, /duplicate value/],
  [{ ...clone(validPolicy), protectedNames: [42] }, /protectedNames\[0\]/],
  [{ ...clone(validPolicy), protectedNames: Array.from({ length: MAX_PROTECTED_ITEMS + 1 }, (_, i) => `Name ${i}`) }, /at most 24 values/],
  [{ ...clone(validPolicy), protectedNames: ["x".repeat(81)] }, /protectedNames\[0\]/],
  [{ ...clone(validPolicy), protectedNames: ["Nora", "nora"] }, /duplicate value/],
  [{ ...clone(validPolicy), protectedStoryFacts: ["Nora"], protectedNames: ["Nora"] }, /cannot be both a protected story fact and a protected name/],
  [{ ...clone(validPolicy), protectedNames: ["holiday:christmas"] }, /cannot also be protected/],
  [{ ...clone(validPolicy), protectedStoryFacts: ["sports:baseball"] }, /cannot also be protected/]
];
for (const [policy, pattern, options] of policyErrorCases) {
  const errors = validateMediaAdaptationPolicy(policy, options);
  assert.ok(errors.some(error => pattern.test(error)), `expected policy error matching ${pattern}, got: ${errors.join(" | ")}`);
}

const oversizedPolicy = {
  adaptableReferences: Array.from({ length: MAX_ADAPTABLE_REFERENCES }, (_, index) => ({
    referenceId: `holiday:reference-number-${String(index).padStart(2, "0")}-${"x".repeat(40)}`,
    kind: "holiday",
    rationale: "r".repeat(240)
  })),
  protectedStoryFacts: Array.from({ length: MAX_PROTECTED_ITEMS }, (_, index) => `Protected story fact ${index} ${"f".repeat(130)}`),
  protectedNames: Array.from({ length: MAX_PROTECTED_ITEMS }, (_, index) => `Protected name ${index} ${"n".repeat(60)}`)
};
assert.ok(validateMediaAdaptationPolicy(oversizedPolicy).some(error => error.includes(`at most ${MAX_ADAPTATION_POLICY_BYTES} bytes`)));

// Cue policies are integrated into track validation and remain optional for older tracks.
const policyCueTrack = (() => {
  const track = clone(originalTrack);
  track.cues[0].adaptationPolicy = {
    adaptableReferences: [
      {
        referenceId: "holiday:christmas",
        kind: "holiday",
        rationale: "Localizes the winter holiday reference while preserving the December street-lights scene."
      }
    ],
    protectedStoryFacts: ["Every December the block hangs winter lights over the avenue."],
    protectedNames: []
  };
  return track;
})();
assert.deepEqual(validateMediaTrack(policyCueTrack), []);
assert.deepEqual(parseMediaTrack(serializeMediaTrack(policyCueTrack)), policyCueTrack);
assert.notEqual(parseMediaTrack(serializeMediaTrack(policyCueTrack)), policyCueTrack);

const badPolicyTrack = clone(policyCueTrack);
badPolicyTrack.cues[0].adaptationPolicy.adaptableReferences[0].rationale = "";
assert.ok(validateMediaTrack(badPolicyTrack).some(error => error.includes("cues[0].adaptationPolicy.adaptableReferences[0].rationale")));
const wrongTagPolicyTrack = clone(policyCueTrack);
wrongTagPolicyTrack.cues[0].adaptationPolicy.adaptableReferences[0].referenceId = "holiday:hanukkah";
assert.ok(validateMediaTrack(wrongTagPolicyTrack).some(error => error.includes("must be listed in the cue's culturalReferenceTags")));
const nonObjectPolicyTrack = clone(policyCueTrack);
nonObjectPolicyTrack.cues[0].adaptationPolicy = "holiday";
assert.ok(validateMediaTrack(nonObjectPolicyTrack).some(error => error.includes("cues[0].adaptationPolicy: expected a plain object")));
const undefinedPolicyTrack = clone(policyCueTrack);
undefinedPolicyTrack.cues[0].adaptationPolicy = undefined;
assert.ok(validateMediaTrack(undefinedPolicyTrack).some(error => error.includes("cues[0].adaptationPolicy: expected a plain object")));
const noPolicyTrack = clone(originalTrack);
assert.equal("adaptationPolicy" in noPolicyTrack.cues[0], false);
assert.deepEqual(validateMediaTrack(noPolicyTrack), [], "tracks without cue adaptation policies remain backward-compatible");

// ---- Original demonstration media fixtures (phases 623–624) ----
const readFixture = relativePath => JSON.parse(fs.readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8"));
const demoManifestRaw = readFixture("public/media/rights/brooklyn-corner-rights.json");
const demoOriginalRaw = readFixture("public/media/tracks/corner-lights-original-en-us.json");
const demoHebrewRaw = readFixture("public/media/tracks/corner-lights-regional-he-il.json");
const demoSpanishRaw = readFixture("public/media/tracks/corner-lights-regional-es-mx.json");
const demoRegionalRaw = [demoHebrewRaw, demoSpanishRaw];

assert.deepEqual(validateMediaRightsManifest(demoManifestRaw), []);
assert.deepEqual(parseMediaRightsManifest(serializeMediaRightsManifest(demoManifestRaw)), demoManifestRaw);
assert.equal(demoManifestRaw.license, "creator-opt-in");
assert.equal(demoManifestRaw.consentStatus, "approved");
assert.match(demoManifestRaw.title, /Original/i);
assert.match(demoManifestRaw.attributionText, /Original/i);
assert.deepEqual([...demoManifestRaw.allowedLocales], ["en-US", "he-IL", "es-MX"]);
assert.deepEqual([...demoManifestRaw.allowedAdaptationKinds], ["subtitle", "dubbing", "cultural-reference"]);

assert.deepEqual(validateMediaTrack(demoOriginalRaw), []);
assert.equal(parseMediaTrack(JSON.stringify(demoOriginalRaw)) !== demoOriginalRaw, true);
assert.equal(demoOriginalRaw.kind, "original");
assert.equal(demoOriginalRaw.sourceTrackId, null);
assert.equal(demoOriginalRaw.locale, "en-US");
assert.equal(demoOriginalRaw.language, "en");
assert.equal(demoOriginalRaw.mediaId, demoManifestRaw.mediaId);
assert.equal(demoOriginalRaw.rightsManifestId, demoManifestRaw.manifestId);
assert.equal(demoOriginalRaw.cues.length, 3);
assert.equal(getMediaTrackDurationMs(demoOriginalRaw), 10500);
assert.equal(describeMediaTrack(demoOriginalRaw), "Original track en-US for corner-lights: 3 cues, 00:10.500 total.");
assert.deepEqual(demoOriginalRaw.cues.map(cue => [cue.cueId, cue.startMs, cue.endMs]), [
  ["c1", 0, 3500],
  ["c2", 3500, 7000],
  ["c3", 7000, 10500]
]);
assert.deepEqual(demoOriginalRaw.cues.map(cue => cue.culturalReferenceTags), [
  ["holiday:christmas"],
  ["food:diner", "sports:baseball"],
  ["local-institution:arcade"]
]);

const expectedRegional = [
  { locale: "he-IL", language: "he", trackId: "corner-lights-regional-he-il", firstTag: "holiday:hanukkah", secondTags: ["food:diner", "sports:baseball"] },
  { locale: "es-MX", language: "es", trackId: "corner-lights-regional-es-mx", firstTag: "holiday:posadas", secondTags: ["food:fonda", "sports:futbol"] }
];

for (let variantIndex = 0; variantIndex < demoRegionalRaw.length; variantIndex += 1) {
  const track = demoRegionalRaw[variantIndex];
  const expected = expectedRegional[variantIndex];
  assert.deepEqual(validateMediaTrack(track), []);
  assert.equal(parseMediaTrack(JSON.stringify(track)) !== track, true);
  assert.equal(track.kind, "regional");
  assert.equal(track.sourceTrackId, demoOriginalRaw.trackId);
  assert.equal(track.mediaId, demoOriginalRaw.mediaId);
  assert.equal(track.rightsManifestId, demoManifestRaw.manifestId);
  assert.equal(track.locale, expected.locale);
  assert.equal(track.language, expected.language);
  assert.equal(track.trackId, expected.trackId);
  assert.equal(track.cues.length, demoOriginalRaw.cues.length);
  assert.equal(getMediaTrackDurationMs(track), getMediaTrackDurationMs(demoOriginalRaw));
  assert.equal(describeMediaTrack(track), `Regional track ${expected.locale} for corner-lights: 3 cues, 00:10.500 total.`);
  assert.equal(track.cues[0].culturalReferenceTags[0], expected.firstTag);
  assert.deepEqual(track.cues[1].culturalReferenceTags, expected.secondTags);
  assert.deepEqual(track.cues[2].culturalReferenceTags, demoOriginalRaw.cues[2].culturalReferenceTags);

  // Rights evaluation allows approved locales and adaptation kinds only.
  for (const adaptationKind of ["subtitle", "dubbing", "cultural-reference"]) {
    assert.equal(evaluateMediaRights(demoManifestRaw, { locale: track.locale, adaptationKind }).allowed, true);
  }
  assert.equal(evaluateMediaRights(demoManifestRaw, { locale: track.locale, adaptationKind: "lip-sync" }).code, "adaptation-not-approved");
  assert.equal(evaluateMediaRights(demoManifestRaw, { locale: "fr-FR", adaptationKind: "dubbing" }).code, "locale-not-allowed");

  // Cue timing, speakers, text, policies, and protected items stay synchronized.
  for (let cueIndex = 0; cueIndex < track.cues.length; cueIndex += 1) {
    const originalCue = demoOriginalRaw.cues[cueIndex];
    const cue = track.cues[cueIndex];
    assert.equal(cue.cueId, originalCue.cueId);
    assert.equal(cue.startMs, originalCue.startMs);
    assert.equal(cue.endMs, originalCue.endMs);
    assert.ok(cue.speaker.trim().length > 0);
    assert.ok(cue.subtitle.trim().length > 0);
    assert.ok(cue.dubbingText.trim().length > 0);
    assert.equal(cue.subtitle, cue.dubbingText, "demo subtitle and dubbing cues stay synchronized");
    assert.deepEqual(validateMediaAdaptationPolicy(cue.adaptationPolicy, { cueTags: cue.culturalReferenceTags }), []);
    assert.deepEqual(cue.adaptationPolicy.protectedStoryFacts, originalCue.adaptationPolicy.protectedStoryFacts);
    assert.deepEqual(cue.adaptationPolicy.protectedNames, originalCue.adaptationPolicy.protectedNames);

    // Default deny: any tag that changed must be explicitly adaptable on the
    // original cue and declared on the regional cue's policy.
    const changedFromOriginal = originalCue.culturalReferenceTags.filter(tag => !cue.culturalReferenceTags.includes(tag));
    const introducedInVariant = cue.culturalReferenceTags.filter(tag => !originalCue.culturalReferenceTags.includes(tag));
    if (changedFromOriginal.length || introducedInVariant.length) {
      assert.equal(changedFromOriginal.length, introducedInVariant.length, "changed cultural references replace one-for-one");
      for (let changeIndex = 0; changeIndex < changedFromOriginal.length; changeIndex += 1) {
        const decision = evaluateMediaReferenceAdaptation(originalCue.adaptationPolicy, {
          originalReferenceId: changedFromOriginal[changeIndex],
          adaptedReferenceId: introducedInVariant[changeIndex],
          cueTags: originalCue.culturalReferenceTags
        });
        assert.equal(decision.allowed, true);
        assert.equal(decision.code, "adaptable");
        assert.ok(cue.adaptationPolicy.adaptableReferences.some(reference => reference.referenceId === introducedInVariant[changeIndex]));
      }
    }
  }
  assert.equal(validateMediaTrack(demoOriginalRaw).length, 0);
}

// Explicit cultural adaptation expectations for the original demo scene.
const hanukkahDecision = evaluateMediaReferenceAdaptation(demoOriginalRaw.cues[0].adaptationPolicy, {
  originalReferenceId: "holiday:christmas",
  adaptedReferenceId: "holiday:hanukkah",
  cueTags: demoOriginalRaw.cues[0].culturalReferenceTags
});
assert.equal(hanukkahDecision.allowed, true);
assert.match(hanukkahDecision.reason, /holiday|holiday reference|Christmas/i);
assert.equal(evaluateMediaReferenceAdaptation(demoOriginalRaw.cues[2].adaptationPolicy, {
  originalReferenceId: "local-institution:arcade",
  adaptedReferenceId: "local-institution:mall",
  cueTags: demoOriginalRaw.cues[2].culturalReferenceTags
}).code, "reference-not-adaptable");
assert.equal(demoHebrewRaw.cues[0].adaptationPolicy.adaptableReferences[0].referenceId, "holiday:hanukkah");
assert.match(demoHebrewRaw.cues[0].adaptationPolicy.adaptableReferences[0].rationale, /Hanukkah/);
assert.match(demoSpanishRaw.cues[0].adaptationPolicy.adaptableReferences[0].rationale, /Posadas/);
assert.equal(demoSpanishRaw.cues[1].adaptationPolicy.adaptableReferences.length, 2);
assert.equal(validateMediaAdaptationPolicy(demoOriginalRaw.cues[1].adaptationPolicy, {
  cueTags: demoOriginalRaw.cues[1].culturalReferenceTags
}).length, 0);

// CLI smoke check on the new pure modules.
const checkModules = spawnSync(process.execPath, ["--check", "public/src/media-rights.js"], { cwd: process.cwd() });
assert.equal(checkModules.status, 0);
const checkTracks = spawnSync(process.execPath, ["--check", "public/src/media-tracks.js"], { cwd: process.cwd() });
assert.equal(checkTracks.status, 0);
const checkPolicy = spawnSync(process.execPath, ["--check", "public/src/media-adaptation-policy.js"], { cwd: process.cwd() });
assert.equal(checkPolicy.status, 0);
const checkLocale = spawnSync(process.execPath, ["--check", "public/src/media-locale.js"], { cwd: process.cwd() });
assert.equal(checkLocale.status, 0);
const checkTimeline = spawnSync(process.execPath, ["--check", "public/src/media-timeline.js"], { cwd: process.cwd() });
assert.equal(checkTimeline.status, 0);

// Phase 625: Pure locale/region resolution with rights-first fallback.
assert.equal(normalizeMediaLocale(" he-IL "), "he-IL");
assert.equal(isSupportedMediaLocale("en"), true);
assert.equal(isSupportedMediaLocale("en_US"), false);
assert.equal(isSupportedMediaLocale(""), false);

const demoTracks = [demoOriginalRaw, demoHebrewRaw, demoSpanishRaw];
const resOriginal = resolveMediaTrack({
  requestedLocale: "en-US",
  mediaId: demoOriginalRaw.mediaId,
  manifest: demoManifestRaw,
  tracks: demoTracks
});
assert.equal(resOriginal.reasonCode, "original-selected");
assert.equal(resOriginal.adapted, false);
assert.equal(resOriginal.fallbackOriginal, false);
assert.equal(resOriginal.trackId, demoOriginalRaw.trackId);
assert.match(describeMediaResolution(resOriginal), /Original en-US/);

const resHebrewByLang = resolveMediaTrack({
  requestedLocale: "he",
  mediaId: demoOriginalRaw.mediaId,
  manifest: demoManifestRaw,
  tracks: demoTracks,
  adaptationKind: "cultural-reference"
});
assert.equal(resHebrewByLang.reasonCode, "regional-selected");
assert.equal(resHebrewByLang.adapted, true);
assert.equal(resHebrewByLang.resolvedLocale, "he-IL");
assert.equal(resHebrewByLang.trackId, demoHebrewRaw.trackId);
assert.match(describeMediaResolution(resHebrewByLang), /Regional he-IL/);

// Returned resolution track is cloned (cannot mutate input fixture).
resHebrewByLang.track.cues[0].subtitle = "mutated";
assert.notEqual(demoHebrewRaw.cues[0].subtitle, "mutated");

const resUnsupportedLocale = resolveMediaTrack({
  requestedLocale: "fr-FR",
  mediaId: demoOriginalRaw.mediaId,
  manifest: demoManifestRaw,
  tracks: demoTracks
});
assert.equal(resUnsupportedLocale.reasonCode, "no-regional-track");
assert.equal(resUnsupportedLocale.adapted, false);
assert.equal(resUnsupportedLocale.fallbackOriginal, true);
assert.equal(resUnsupportedLocale.trackId, demoOriginalRaw.trackId);
assert.match(resUnsupportedLocale.disclosure, /Not adapted for your region \(fr-FR\)/);

// Default-deny when manifest is revoked, unapproved, or mismatched.
const revokedDemoManifest = {
  ...clone(demoManifestRaw),
  consentStatus: "revoked",
  optIn: { enabled: false, approvedBy: null, approvedAt: null },
  revocation: { revoked: true, revokedAt: "2026-12-16T12:00:00Z", reason: "Withdrawn" }
};
const resRevoked = resolveMediaTrack({
  requestedLocale: "he-IL",
  manifest: revokedDemoManifest,
  tracks: demoTracks
});
assert.equal(resRevoked.track, null);
assert.equal(resRevoked.reasonCode, "rights-denied");
assert.equal(resRevoked.rightsCode, "revoked");
assert.equal(describeMediaResolution(resRevoked), "Media playback unavailable.");

const mismatchedMediaManifest = clone(demoManifestRaw);
mismatchedMediaManifest.mediaId = "other-short";
assert.equal(resolveMediaTrack({
  requestedLocale: "en-US",
  mediaId: demoOriginalRaw.mediaId,
  manifest: mismatchedMediaManifest,
  tracks: demoTracks
}).reasonCode, "rights-denied");

// Subtitle-only consent blocks cultural-tag changes in regional track.
const subtitleOnlyDemoManifest = clone(demoManifestRaw);
subtitleOnlyDemoManifest.allowedAdaptationKinds = ["subtitle"];
const resCulturalBlocked = resolveMediaTrack({
  requestedLocale: "he-IL",
  manifest: subtitleOnlyDemoManifest,
  tracks: demoTracks,
  adaptationKind: "subtitle"
});
assert.equal(resCulturalBlocked.reasonCode, "rights-denied");
assert.equal(resCulturalBlocked.rightsCode, "adaptation-not-approved");
assert.equal(resCulturalBlocked.fallbackOriginal, true);
assert.equal(resCulturalBlocked.trackId, demoOriginalRaw.trackId);

// Protected story fact / reference drift causes adaptation-not-approved fallback.
const driftedHebrew = clone(demoHebrewRaw);
driftedHebrew.cues[0].adaptationPolicy.protectedStoryFacts = ["Different fact"];
assert.ok(validateRegionalTrackAdaptation(demoOriginalRaw, driftedHebrew).some(e => /protected story facts/i.test(e)));
const resDrifted = resolveMediaTrack({
  requestedLocale: "he-IL",
  manifest: demoManifestRaw,
  tracks: [demoOriginalRaw, driftedHebrew],
  adaptationKind: "cultural-reference"
});
assert.equal(resDrifted.reasonCode, "adaptation-not-approved");
assert.equal(resDrifted.fallbackOriginal, true);
assert.equal(resDrifted.trackId, demoOriginalRaw.trackId);

// Ambiguous duplicate regional tracks fall back safely to original.
const secondHebrew = clone(demoHebrewRaw);
secondHebrew.trackId = "corner-regional-he-il-alt";
assert.equal(resolveMediaTrack({
  requestedLocale: "he-IL",
  manifest: demoManifestRaw,
  tracks: [demoOriginalRaw, demoHebrewRaw, secondHebrew]
}).reasonCode, "ambiguous-regional-track");

// Phase 626: Pure cue-timeline player state & boundary-safe switching.
assert.throws(() => createMediaTimeline(null), /Invalid media track/);
assert.throws(() => createMediaTimeline(demoOriginalRaw, { rate: MEDIA_TIMELINE_MIN_RATE - 0.1 }), /Invalid media timeline rate/);
assert.throws(() => createMediaTimeline(demoOriginalRaw, { rate: MEDIA_TIMELINE_MAX_RATE + 1 }), /Invalid media timeline rate/);

let timeline = createMediaTimeline(demoOriginalRaw);
assert.equal(timeline.version, MEDIA_TIMELINE_VERSION);
assert.equal(timeline.playing, false);
assert.equal(timeline.positionMs, 0);
assert.equal(timeline.activeCueId, demoOriginalRaw.cues[0].cueId);
assert.equal(timeline.ended, false);

const cueAtStart = getMediaTimelineCue(timeline);
assert.equal(cueAtStart.cueId, demoOriginalRaw.cues[0].cueId);
cueAtStart.subtitle = "mutated";
assert.notEqual(getMediaTimelineCue(timeline).subtitle, "mutated");

// Play, advance mid-cue, and queue a regional switch at the cue boundary.
timeline = playMediaTimeline(timeline);
assert.equal(timeline.playing, true);
timeline = advanceMediaTimeline(timeline, 1500);
assert.equal(timeline.positionMs, 1500);
const firstCueEnd = demoOriginalRaw.cues[0].endMs;

timeline = switchMediaTimelineTrack(timeline, demoHebrewRaw, { atBoundary: true });
assert.equal(timeline.trackId, demoOriginalRaw.trackId, "mid-cue switch waits for cue boundary");
assert.equal(timeline.pendingTrackId, demoHebrewRaw.trackId);
assert.match(describeMediaTimeline(timeline), /pending switch to/);

// Advancing past the first cue boundary commits the pending regional track cleanly.
timeline = advanceMediaTimeline(timeline, firstCueEnd - 1500);
assert.equal(timeline.trackId, demoHebrewRaw.trackId);
assert.equal(timeline.pendingTrackId, null);
assert.equal(timeline.locale, "he-IL");
assert.equal(timeline.activeCueId, demoHebrewRaw.cues[1].cueId);

// Switching back to the already-active track clears a pending switch.
timeline = advanceMediaTimeline(timeline, 500);
timeline = switchMediaTimelineTrack(timeline, demoSpanishRaw, { atBoundary: true });
assert.equal(timeline.pendingTrackId, demoSpanishRaw.trackId);
timeline = switchMediaTimelineTrack(timeline, demoHebrewRaw, { atBoundary: true });
assert.equal(timeline.pendingTrackId, null);

// Seeking backward across a cue boundary also commits pending track.
timeline = switchMediaTimelineTrack(timeline, demoSpanishRaw, { atBoundary: true });
timeline = seekMediaTimeline(timeline, 500);
assert.equal(timeline.trackId, demoSpanishRaw.trackId);
assert.equal(timeline.pendingTrackId, null);
assert.equal(timeline.activeCueId, demoSpanishRaw.cues[0].cueId);

// Rate multiplier and end-of-track clamping.
timeline = setMediaTimelineRate(timeline, 2);
timeline = advanceMediaTimeline(timeline, timeline.durationMs);
assert.equal(timeline.positionMs, timeline.durationMs);
assert.equal(timeline.ended, true);
assert.equal(timeline.playing, false);
assert.equal(timeline.activeCueId, null);
assert.equal(playMediaTimeline(timeline).playing, false);
assert.equal(pauseMediaTimeline(timeline).playing, false);
assert.equal(findMediaCueAt(demoOriginalRaw, timeline.durationMs), null);

// Reject mismatched track switching.
const badManifestTrack = clone(demoHebrewRaw);
badManifestTrack.rightsManifestId = "other-rights";
assert.ok(validateMediaTimelineTrackSwitch(demoOriginalRaw, badManifestTrack).some(e => /rightsManifestId/i.test(e)));
assert.throws(() => switchMediaTimelineTrack(timeline, badManifestTrack), /Cannot switch timeline track/);

// ---- Original in-world theater screen fixture (phase 629) ----
const theaterManifestRaw = readFixture("public/media/rights/theater-corner-rights.json");
const theaterOriginalRaw = readFixture("public/media/tracks/theater-original-en-us.json");
const theaterHebrewRaw = readFixture("public/media/tracks/theater-regional-he-il.json");

assert.deepEqual(validateMediaRightsManifest(theaterManifestRaw), []);
assert.deepEqual(validateMediaTrack(theaterOriginalRaw), []);
assert.deepEqual(validateMediaTrack(theaterHebrewRaw), []);
assert.deepEqual(parseMediaTrack(JSON.stringify(theaterOriginalRaw)), clone(theaterOriginalRaw));
assert.deepEqual(parseMediaTrack(JSON.stringify(theaterHebrewRaw)), clone(theaterHebrewRaw));

const theaterTracks = [theaterOriginalRaw, theaterHebrewRaw];
const theaterResolutionEn = resolveMediaTrack({ requestedLocale: "en-US", manifest: theaterManifestRaw, tracks: theaterTracks });
assert.equal(theaterResolutionEn.adapted, false);
assert.equal(theaterResolutionEn.trackId, "theater-corner-original-en-us");
assert.equal(theaterResolutionEn.fallbackOriginal, false);
const theaterResolutionHe = resolveMediaTrack({ requestedLocale: "he-IL", manifest: theaterManifestRaw, tracks: theaterTracks });
assert.equal(theaterResolutionHe.adapted, true);
assert.equal(theaterResolutionHe.trackId, "theater-corner-regional-he-il");
assert.equal(theaterResolutionHe.fallbackOriginal, false);
const theaterResolutionUnsupported = resolveMediaTrack({ requestedLocale: "es-MX", manifest: theaterManifestRaw, tracks: theaterTracks });
assert.equal(theaterResolutionUnsupported.adapted, false);
assert.equal(theaterResolutionUnsupported.fallbackOriginal, true);
assert.equal(theaterResolutionUnsupported.trackId, "theater-corner-original-en-us");

assert.equal(theaterHebrewRaw.cues.length, theaterOriginalRaw.cues.length);
assert.equal(theaterHebrewRaw.cues[0].cueId, theaterOriginalRaw.cues[0].cueId);
assert.equal(theaterHebrewRaw.cues[0].startMs, theaterOriginalRaw.cues[0].startMs);
assert.equal(theaterHebrewRaw.cues[0].endMs, theaterOriginalRaw.cues[0].endMs);
assert.equal(theaterHebrewRaw.cues[1].cueId, theaterOriginalRaw.cues[1].cueId);
assert.equal(theaterHebrewRaw.cues[1].startMs, theaterOriginalRaw.cues[1].startMs);
assert.equal(theaterHebrewRaw.cues[1].endMs, theaterOriginalRaw.cues[1].endMs);
console.log("Media localization tests OK: rights manifests default-deny unless approved, scoped, and unrevoked; cue-point tracks validate timing, ordering, bounds, tags, and size; adaptation policies separate adaptable references from protected facts/names with rationales; original demo tracks (en-US, he-IL Hanukkah adaptation, es-MX) stay timed and rights-cleared; locale resolution and cue-timeline playback/switching pass.");

// ---- Media captions: RTL/BiDi-safe subtitle/caption rendering adapter ----
assert.equal(MEDIA_CAPTIONS_VERSION, 1);
assert.equal(MAX_READING_CHARS_PER_SECOND, 20);
assert.ok(RTL_LANGUAGE_CODES.includes("he"));
assert.ok(RTL_FONT_IDS.includes("hebrew"));

assert.equal(isRtlLocale("he-IL"), true);
assert.equal(isRtlLocale("ar"), true);
assert.equal(isRtlLocale("en-US"), false);
assert.equal(isRtlLocale("xx"), false);
assert.equal(isRtlScriptText("שלום"), true);
assert.equal(isRtlScriptText("Hello"), false);
assert.equal(getCaptionDirection("he-IL"), "rtl");
assert.equal(getCaptionDirection("en-US"), "ltr");

assert.equal(getRequiredReadingMs("abcd"), 200);
const speedCheckOk = checkCaptionReadingSpeed("abcd", 200);
assert.equal(speedCheckOk.ok, true);
assert.equal(speedCheckOk.requiredMs, 200);
const speedCheckShort = checkCaptionReadingSpeed("abcd", 199);
assert.equal(speedCheckShort.ok, false);
assert.equal(speedCheckShort.shortfallMs, 1);

const cueWithSubtitle = { cueId: "x1", startMs: 0, endMs: 1000, speaker: "Nora", subtitle: "Hello there" };
assert.equal(getCueCaptionText(cueWithSubtitle), "Hello there");
const cueDubbingOnly = { cueId: "x2", startMs: 0, endMs: 1000, speaker: "Nora", dubbingText: "Hello there" };
assert.equal(getCueCaptionText(cueDubbingOnly), "Hello there");
assert.equal(getCueCaptionText({}), "");

assert.equal(formatCaptionSpeaker(null), "");
assert.equal(formatCaptionSpeaker("  Nora  "), "Nora");
assert.equal(withCaptionSpeaker("Hello", "Nora"), "Nora: Hello");
assert.equal(withCaptionSpeaker("Hello", null), "Hello");
assert.equal(withCaptionSpeaker("Hello", "Nora", { include: false }), "Hello");

const resolvedRegional = resolveCaptionCue({ cue: cueWithSubtitle });
assert.equal(resolvedRegional.source, "regional");
assert.equal(resolvedRegional.text, "Hello there");
const resolvedFallback = resolveCaptionCue({ cue: { cueId: "x3", startMs: 0, endMs: 1000 }, sourceCue: cueWithSubtitle });
assert.equal(resolvedFallback.source, "original-fallback");
assert.equal(resolvedFallback.text, "Hello there");
assert.equal(resolveCaptionCue({ cue: { cueId: "x4" } }), null);

assert.deepEqual(splitCaptionTextIntoChunks("aaa bbb ccc", 7), ["aaa bbb", "ccc"]);
assert.deepEqual(splitCaptionTextIntoChunks("abcdefgh", 3), ["abc", "def", "gh"]);
assert.deepEqual(splitCaptionTextIntoChunks("abcdefgh", 10), ["abcdefgh"]);
assert.deepEqual(splitCaptionTextIntoChunks("aaa", 0), []);

// Segments from original track cues (timing allows reading speed).
const segments = buildCaptionSegments({ cues: originalTrack.cues });
assert.equal(segments.length, 2);
assert.equal(segments[0].cueId, "c1");
assert.equal(segments[0].startMs, 0);
assert.equal(segments[0].endMs, 3000);
assert.equal(segments[0].text, "Every winter, the block hangs its lights.");
assert.equal(segments[0].displayText, "Narrator: Every winter, the block hangs its lights.");
assert.equal(segments[0].source, "regional");
assert.equal(segments[0].direction, "ltr");

// A cue whose duration cannot satisfy the reading speed limit is skipped.
const slowCue = { cueId: "slow", startMs: 0, endMs: 500, speaker: "Narrator", subtitle: "This is a very long subtitle text" };
const slowSegments = buildCaptionSegments({ cues: [slowCue] });
assert.equal(slowSegments.length, 0);
const slowTranscript = buildCaptionTranscript({ cues: [slowCue] });
assert.equal(slowTranscript.length, 1);
assert.equal(slowTranscript[0].readingSpeedOk, false);

// Original-text fallback: a regional cue without text uses the source cue text.
const regionalMissingText = [{ cueId: "c1", startMs: 0, endMs: 3000, speaker: "מקריא", subtitle: "" }];
const fallbackSegments = buildCaptionSegments({ cues: regionalMissingText, sourceTrack: originalTrack });
assert.equal(fallbackSegments.length, 1);
assert.equal(fallbackSegments[0].text, "Every winter, the block hangs its lights.");
assert.equal(fallbackSegments[0].source, "original-fallback");

// RTL direction and speaker labels for Hebrew cues.
const rtlSegments = buildCaptionSegments({ cues: regionalTrack.cues, options: { locale: "he-IL" } });
assert.equal(rtlSegments.length, 2);
assert.equal(rtlSegments[0].direction, "rtl");
assert.equal(rtlSegments[0].text, "בכל חורף השכונה תולה אורות של חנוכה.");
assert.equal(rtlSegments[0].displayText, "מקריא: בכל חורף השכונה תולה אורות של חנוכה.");

// RTL font unavailable: regional cue text falls back to the original cue text.
const fontUnavailableSegments = buildCaptionSegments({
  cues: regionalTrack.cues,
  sourceTrack: originalTrack,
  options: { locale: "he-IL", font: "arial" }
});
assert.equal(fontUnavailableSegments.length, 2);
assert.equal(fontUnavailableSegments[0].source, "original-fallback");
assert.equal(fontUnavailableSegments[0].text, "Every winter, the block hangs its lights.");
assert.equal(fontUnavailableSegments[0].direction, "rtl");

// Transcript entries keep effective text and source info.
const transcript = buildCaptionTranscript({ cues: originalTrack.cues });
assert.equal(transcript.length, 2);
assert.equal(transcript[0].cueId, "c1");
assert.equal(transcript[0].text, "Every winter, the block hangs its lights.");
assert.equal(transcript[0].source, "regional");
assert.equal(transcript[0].readingSpeedOk, true);
assert.equal(transcript[0].direction, "ltr");

// Font capability checks.
assert.equal(isRtlCapableFont("hebrew", { locale: "en-US" }), true);
assert.equal(isRtlCapableFont("hebrew"), true);
assert.equal(isRtlCapableFont("arial", { locale: "he-IL" }), false);
assert.equal(isRtlCapableFont("arial", { locale: "en-US" }), false);

// Description helper.
const description = describeMediaCaptions({ cues: originalTrack.cues });
assert.ok(description.includes("direction ltr"));

// ---- Media speech preview: opt-in local speech for dubbing cues ----
assert.equal(MEDIA_SPEECH_VERSION, 1);
assert.equal(KNOWN_SPEECH_VOICES.length, 3);
assert.ok(isKnownSpeechVoiceId("he-il-female"));
assert.equal(isKnownSpeechVoiceId("bogus-voice"), false);
assert.equal(validateSpeechVoice({ voiceId: "he-il-female", lang: "he-IL", rate: 1, pitch: 1 }).length, 0);
assert.ok(validateSpeechVoice({ voiceId: "bogus", lang: "he-IL", rate: 1, pitch: 1 }).length > 0);
assert.ok(validateSpeechVoice({ voiceId: "he-il-female", lang: "he-IL", rate: 0, pitch: 1 }).length > 0);
assert.ok(validateSpeechVoice({ voiceId: "he-il-female", lang: "he-IL", rate: 1 }).length > 0);
assert.equal(isSpeechConsentGranted(true), true);
assert.equal(isSpeechConsentGranted(false), false);
assert.equal(isSpeechConsentGranted(undefined), false);

const dubbingCueWithVoice = { cueId: "c1", startMs: 0, endMs: 2000, dubbingText: "ברכה", voiceId: "he-il-female" };
const plan = buildSpeechPreview({ cues: [dubbingCueWithVoice], consent: true });
assert.equal(plan.entries.length, 1);
assert.equal(plan.entries[0].voiceId, "he-il-female");
assert.equal(plan.entries[0].lang, "he-IL");
assert.equal(plan.entries[0].text, "ברכה");
assert.equal(plan.entries[0].source, "dubbing");
assert.equal(plan.entries[0].startMs, 0);
assert.equal(plan.entries[0].endMs, 2000);
assert.equal(plan.fallbacks.length, 0);

// Missing consent denies speech; cues fall back to subtitle.
const noConsentPlan = buildSpeechPreview({ cues: [dubbingCueWithVoice] });
assert.equal(noConsentPlan.entries.length, 0);
assert.equal(noConsentPlan.fallbacks.length, 1);
assert.equal(noConsentPlan.fallbacks[0].reason, "consent-not-granted");

// Unknown voice id falls back (no voice cloning).
const badVoiceCue = { cueId: "c2", startMs: 0, endMs: 2000, dubbingText: "text", voiceId: "bogus" };
const badVoicePlan = buildSpeechPreview({ cues: [badVoiceCue], consent: true });
assert.equal(badVoicePlan.entries.length, 0);
assert.equal(badVoicePlan.fallbacks[0].reason, "unknown-voice");

// Missing per-cue voice metadata falls back.
const noVoiceIdCue = { cueId: "c3", startMs: 0, endMs: 2000, dubbingText: "text" };
const noVoicePlan = buildSpeechPreview({ cues: [noVoiceIdCue], consent: true });
assert.equal(noVoicePlan.fallbacks[0].reason, "missing-voice-id");

// Missing dubbing text falls back.
const noTextCue = { cueId: "c4", startMs: 0, endMs: 2000, voiceId: "he-il-female" };
const noTextPlan = buildSpeechPreview({ cues: [noTextCue], consent: true });
assert.equal(noTextPlan.fallbacks[0].reason, "missing-dubbing-text");

// A restricted voice allowlist permits only declared voices.
const customPlan = buildSpeechPreview({
  cues: [{ cueId: "c5", startMs: 0, endMs: 2000, dubbingText: "hello", voiceId: "custom-voice" }],
  consent: true,
  voices: [{ voiceId: "custom-voice", lang: "en-US", rate: 1, pitch: 1 }]
});
assert.equal(customPlan.entries.length, 1);
assert.equal(customPlan.entries[0].voiceId, "custom-voice");

// Default allowlist blocks custom voices.
const defaultPlan = buildSpeechPreview({
  cues: [{ cueId: "c6", startMs: 0, endMs: 2000, dubbingText: "hello", voiceId: "custom-voice" }],
  consent: true
});
assert.equal(defaultPlan.entries.length, 0);
assert.equal(defaultPlan.fallbacks[0].reason, "unknown-voice");

// Mixed cues: only consent + known voice + dubbing text produce speech entries.
const mixedPlan = buildSpeechPreview({ cues: [dubbingCueWithVoice, badVoiceCue, noVoiceIdCue], consent: true });
assert.equal(mixedPlan.entries.length, 1);
assert.equal(mixedPlan.fallbacks.length, 2);

// Description helper.
const speechDescription = describeSpeechPreview(plan);
assert.ok(speechDescription.includes("1 dubbing cues with speech"));

// ---- Media session orchestrator (phase 630) ----
assert.equal(MEDIA_SESSION_VERSION, 1);
assert.deepEqual([...MEDIA_SESSION_STATUSES], ["unavailable", "paused", "playing", "ended"]);

const theaterSessionEn = createMediaSession({
  manifest: theaterManifestRaw,
  tracks: theaterTracks,
  requestedLocale: "en-US"
});
assert.equal(theaterSessionEn.track.trackId, "theater-corner-original-en-us");
assert.equal(theaterSessionEn.timeline.durationMs, 6000);
assert.equal(theaterSessionEn.status, "paused");
assert.equal(theaterSessionEn.captions.segments.length, 2);
assert.equal(theaterSessionEn.captions.transcript.length, 2);
assert.equal(theaterSessionEn.speech.entries.length, 0);
assert.equal(theaterSessionEn.speech.fallbacks.length, 2);
assert.equal(theaterSessionEn.speech.fallbacks[0].reason, "consent-not-granted");

// Controls return new state and never mutate the input session.
const theaterSessionSnapshot = clone(theaterSessionEn);
let theaterPresentation = getMediaSessionPresentation(theaterSessionEn);
assert.equal(theaterPresentation.cueId, "t1");
assert.equal(theaterPresentation.caption.text, "At the Bijou Room, house lights dim and curtains rise.");
assert.equal(theaterPresentation.caption.direction, "ltr");
assert.equal(theaterPresentation.speech, null);
assert.equal(theaterPresentation.rightsApproved, true);
assert.equal(theaterPresentation.disclosure, "");

const playingSession = playMediaSession(theaterSessionEn);
assert.equal(playingSession.status, "playing");
assert.equal(theaterSessionEn.status, "paused");
assert.deepEqual(theaterSessionEn, theaterSessionSnapshot);

let advancedSession = advanceMediaSession(playingSession, 1500);
assert.equal(getMediaSessionPresentation(advancedSession).cueId, "t1");
advancedSession = advanceMediaSession(advancedSession, 2000);
assert.equal(getMediaSessionPresentation(advancedSession).cueId, "t2");
assert.equal(getMediaSessionPresentation(advancedSession).caption.text, "Mira takes her front-row seat as the screen glows.");
advancedSession = advanceMediaSession(advancedSession, 5000);
assert.equal(advancedSession.status, "ended");
assert.equal(getMediaSessionPresentation(advancedSession).cueId, null);
assert.equal(playMediaSession(advancedSession).status, "ended");

let seekedSession = seekMediaSession(theaterSessionEn, 3200);
assert.equal(getMediaSessionPresentation(seekedSession).cueId, "t2");
assert.equal(seekedSession.status, "paused");
seekedSession = setMediaSessionRate(seekedSession, 2);
assert.equal(seekedSession.timeline.rate, 2);
assert.throws(() => setMediaSessionRate(seekedSession, 0), /Invalid media timeline rate/);

// Hebrew regional session: RTL captions, source track, and speech fallback.
const theaterSessionHe = createMediaSession({
  manifest: theaterManifestRaw,
  tracks: theaterTracks,
  requestedLocale: "he-IL",
  font: "hebrew",
  consent: true
});
assert.equal(theaterSessionHe.track.trackId, "theater-corner-regional-he-il");
assert.equal(theaterSessionHe.track.kind, "regional");
assert.equal(theaterSessionHe.sourceTrack.trackId, "theater-corner-original-en-us");
assert.equal(theaterSessionHe.captions.segments.length, 2);
assert.equal(theaterSessionHe.captions.segments[0].direction, "rtl");
assert.equal(theaterSessionHe.captions.segments[0].source, "regional");
assert.equal(theaterSessionHe.speech.entries.length, 0);
assert.equal(theaterSessionHe.speech.fallbacks[0].reason, "missing-voice-id");
assert.equal(getMediaSessionPresentation(theaterSessionHe).caption.direction, "rtl");
assert.equal(getMediaSessionPresentation(theaterSessionHe).rightsApproved, true);

// RTL font unavailable: captions fall back to the original English text.
const theaterSessionHeNoFont = createMediaSession({
  manifest: theaterManifestRaw,
  tracks: theaterTracks,
  requestedLocale: "he-IL",
  font: "latin"
});
assert.equal(theaterSessionHeNoFont.captions.segments[0].source, "original-fallback");
assert.equal(theaterSessionHeNoFont.captions.segments[0].text, "At the Bijou Room, house lights dim and curtains rise.");
assert.equal(theaterSessionHeNoFont.captions.segments[0].direction, "rtl");

// Unsupported locale keeps the original playable with an explicit disclosure.
const theaterSessionEs = createMediaSession({
  manifest: theaterManifestRaw,
  tracks: theaterTracks,
  requestedLocale: "es-MX"
});
assert.equal(theaterSessionEs.track.trackId, "theater-corner-original-en-us");
assert.equal(theaterSessionEs.resolution.fallbackOriginal, true);
assert.ok(theaterSessionEs.resolution.disclosure.includes("Not adapted for your region"));
assert.ok(getMediaSessionPresentation(theaterSessionEs).disclosure.includes("Not adapted"));
assert.equal(theaterSessionEs.status, "paused");

// Invalid locale or missing rights leave the session unavailable without throwing.
const invalidLocaleSession = createMediaSession({ manifest: theaterManifestRaw, tracks: theaterTracks, requestedLocale: "" });
assert.equal(invalidLocaleSession.status, "unavailable");
assert.equal(invalidLocaleSession.timeline, null);
assert.equal(playMediaSession(invalidLocaleSession).status, "unavailable");
assert.equal(getMediaSessionPresentation(invalidLocaleSession).caption, null);
assert.equal(getMediaSessionPresentation(invalidLocaleSession).rightsApproved, false);
const noRightsSession = createMediaSession({ tracks: theaterTracks, requestedLocale: "en-US" });
assert.equal(noRightsSession.status, "unavailable");
assert.equal(getMediaSessionPresentation(noRightsSession).rightsApproved, false);
assert.ok(describeMediaSession(noRightsSession).includes("unavailable"));
assert.throws(() => createMediaSession({ manifest: theaterManifestRaw, tracks: theaterTracks, requestedLocale: "en-US", rate: 0 }), /Invalid media session rate/);

// Variant switching waits for a cue boundary, then rebuilds captions for the new track.
let variantSession = createMediaSession({ manifest: theaterManifestRaw, tracks: theaterTracks, requestedLocale: "en-US" });
variantSession = seekMediaSession(variantSession, 3200);
variantSession = switchMediaSessionTrack(variantSession, theaterHebrewRaw);
assert.equal(variantSession.timeline.pendingTrackId, "theater-corner-regional-he-il");
assert.equal(variantSession.track.trackId, "theater-corner-original-en-us");
assert.ok(variantSession.announcement.includes("queued"));
variantSession = advanceMediaSession(playMediaSession(variantSession), 4000);
assert.equal(variantSession.track.trackId, "theater-corner-regional-he-il");
assert.equal(variantSession.resolution.adapted, true);
assert.equal(variantSession.captions.segments[0].direction, "rtl");

let immediateVariant = createMediaSession({ manifest: theaterManifestRaw, tracks: theaterTracks, requestedLocale: "en-US" });
immediateVariant = switchMediaSessionTrack(immediateVariant, theaterHebrewRaw);
assert.equal(immediateVariant.track.trackId, "theater-corner-regional-he-il");
assert.equal(immediateVariant.timeline.pendingTrackId, null);
assert.equal(immediateVariant.captions.segments[0].direction, "rtl");
assert.ok(immediateVariant.announcement.includes("switched"));

// Locale switching preserves playback position and follows rights resolution.
let localeSession = seekMediaSession(theaterSessionEn, 3500);
localeSession = switchMediaSessionLocale(localeSession, "he-IL");
assert.equal(localeSession.track.trackId, "theater-corner-regional-he-il");
assert.equal(localeSession.timeline.positionMs, 3500);
assert.equal(localeSession.resolution.adapted, true);
assert.equal(getMediaSessionPresentation(localeSession).cueId, "t2");

// Consent toggles rebuild only the speech preview plan.
const consentSession = setMediaSessionConsent(theaterSessionEn, true);
assert.equal(consentSession.speech.entries.length, 0);
assert.equal(consentSession.speech.fallbacks[0].reason, "missing-voice-id");
assert.equal(theaterSessionEn.speech.fallbacks[0].reason, "consent-not-granted");
assert.equal(setMediaSessionConsent(consentSession, false).speech.fallbacks[0].reason, "consent-not-granted");

// Description helper.
const sessionDescription = describeMediaSession(theaterSessionEn);
assert.ok(sessionDescription.includes("Original en-US track selected"));
assert.ok(sessionDescription.includes("Captions: 2 segments"));
