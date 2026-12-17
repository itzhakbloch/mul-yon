import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_MEDIA_LOCALE,
  DEFAULT_MEDIA_PREFERENCES,
  MEDIA_CAPTION_MODES,
  MEDIA_DISCLOSURE_LEVELS,
  MEDIA_DUBBING_MODES,
  MEDIA_PREFERENCES_VERSION,
  buildMediaAdaptationDisclosure,
  createDefaultMediaPreferences,
  describeMediaAdaptationDisclosure,
  describeMediaPreferences,
  formatMediaAdaptationDisclosure,
  isSpeechSynthesisAllowed,
  normalizeMediaPreferences,
  parseMediaPreferences,
  resetMediaPreferences,
  serializeMediaPreferences,
  updateMediaPreferences,
  validateMediaPreferences
} from "../public/src/media-preferences.js";

const clone = value => structuredClone(value);
const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const rights = readJson("../public/media/rights/brooklyn-corner-rights.json");
const originalTrack = readJson("../public/media/tracks/corner-lights-original-en-us.json");
const heTrack = readJson("../public/media/tracks/corner-lights-regional-he-il.json");
const esTrack = readJson("../public/media/tracks/corner-lights-regional-es-mx.json");

// ---- Preference schema ----
assert.equal(MEDIA_PREFERENCES_VERSION, 1);
assert.equal(DEFAULT_MEDIA_LOCALE, "en-US");
assert.deepEqual([...MEDIA_CAPTION_MODES], ["auto", "on", "off"]);
assert.deepEqual([...MEDIA_DUBBING_MODES], ["auto", "on", "off"]);
assert.deepEqual([...MEDIA_DISCLOSURE_LEVELS], ["summary", "detailed"]);
assert.deepEqual(validateMediaPreferences(DEFAULT_MEDIA_PREFERENCES), []);

const defaults = createDefaultMediaPreferences();
assert.deepEqual(defaults, DEFAULT_MEDIA_PREFERENCES);
assert.notEqual(defaults, DEFAULT_MEDIA_PREFERENCES);
defaults.locale = "he-IL";
assert.equal(createDefaultMediaPreferences().locale, "en-US");
assert.deepEqual(resetMediaPreferences(), DEFAULT_MEDIA_PREFERENCES);

for (const mutate of [
  preferences => { preferences.extra = true; },
  preferences => { preferences.version = 2; },
  preferences => { preferences.locale = "not a locale"; },
  preferences => { preferences.captions = "maybe"; },
  preferences => { preferences.dubbing = "sometimes"; },
  preferences => { preferences.speechSynthesisConsent = "yes"; },
  preferences => { preferences.disclosureLevel = "full"; }
]) {
  const bad = clone(DEFAULT_MEDIA_PREFERENCES);
  mutate(bad);
  assert.ok(validateMediaPreferences(bad).length > 0);
}
assert.ok(validateMediaPreferences(null).length > 0);

// ---- Forgiving normalization / parse / serialize ----
assert.deepEqual(normalizeMediaPreferences(null), DEFAULT_MEDIA_PREFERENCES);
assert.deepEqual(normalizeMediaPreferences({ version: 2, locale: "he-IL" }), DEFAULT_MEDIA_PREFERENCES);
assert.deepEqual(
  normalizeMediaPreferences({
    locale: " he-IL ",
    captions: "on",
    dubbing: "off",
    speechSynthesisConsent: true,
    disclosureLevel: "detailed"
  }),
  {
    version: 1,
    locale: "he-IL",
    captions: "on",
    dubbing: "off",
    speechSynthesisConsent: true,
    disclosureLevel: "detailed"
  }
);
assert.equal(normalizeMediaPreferences({ locale: "not a locale", captions: "maybe" }).locale, "en-US");
assert.equal(normalizeMediaPreferences({ captions: "maybe" }).captions, "auto");

assert.deepEqual(parseMediaPreferences(null), DEFAULT_MEDIA_PREFERENCES);
assert.deepEqual(parseMediaPreferences(""), DEFAULT_MEDIA_PREFERENCES);
assert.deepEqual(parseMediaPreferences("not json"), DEFAULT_MEDIA_PREFERENCES);
assert.deepEqual(parseMediaPreferences(42), DEFAULT_MEDIA_PREFERENCES);
assert.deepEqual(parseMediaPreferences(JSON.stringify({ version: 2, locale: "he-IL" })), DEFAULT_MEDIA_PREFERENCES);
const roundTripPreferences = {
  version: 1,
  locale: "es-MX",
  captions: "off",
  dubbing: "on",
  speechSynthesisConsent: true,
  disclosureLevel: "detailed"
};
assert.deepEqual(parseMediaPreferences(serializeMediaPreferences(roundTripPreferences)), roundTripPreferences);
assert.deepEqual(parseMediaPreferences(roundTripPreferences), roundTripPreferences);

// ---- Partial update ----
const basePreferences = { locale: "he-IL", speechSynthesisConsent: true };
const patched = updateMediaPreferences(basePreferences, {
  captions: "off",
  dubbing: "on",
  disclosureLevel: "detailed",
  locale: "es-MX",
  speechSynthesisConsent: false,
  bogus: "ignored"
});
assert.deepEqual(patched, {
  version: 1,
  locale: "es-MX",
  captions: "off",
  dubbing: "on",
  speechSynthesisConsent: false,
  disclosureLevel: "detailed"
});
assert.deepEqual(basePreferences, { locale: "he-IL", speechSynthesisConsent: true }, "update must not mutate input");
assert.deepEqual(
  updateMediaPreferences(patched, {
    captions: "sometimes",
    dubbing: "always",
    locale: "!!",
    speechSynthesisConsent: "yes",
    disclosureLevel: "all"
  }),
  patched
);
assert.equal(isSpeechSynthesisAllowed(DEFAULT_MEDIA_PREFERENCES), false);
assert.equal(isSpeechSynthesisAllowed({ speechSynthesisConsent: true }), true);
assert.ok(describeMediaPreferences({ locale: "he-IL", speechSynthesisConsent: true }).includes("he-IL"));
assert.ok(describeMediaPreferences(null).includes("en-US"));

// ---- Adaptation disclosure ----
const heDisclosure = buildMediaAdaptationDisclosure({
  rightsManifest: rights,
  originalTrack,
  regionalTrack: heTrack
});
assert.equal(heDisclosure.ok, true);
assert.equal(heDisclosure.code, "resolved");
assert.equal(heDisclosure.mediaId, "corner-lights");
assert.equal(heDisclosure.requestedLocale, "he-IL");
assert.equal(heDisclosure.originalTrackId, "corner-lights-original-en-us");
assert.equal(heDisclosure.regionalTrackId, "corner-lights-regional-he-il");
assert.equal(heDisclosure.playableTrackId, "corner-lights-regional-he-il");
assert.equal(heDisclosure.playableLocale, "he-IL");
assert.equal(heDisclosure.adapted, true);
assert.deepEqual(heDisclosure.rights, { allowed: true, code: "approved", reason: "" });
assert.equal(heDisclosure.attribution.creator, "Mul-Yon Originals");
assert.equal(heDisclosure.attribution.rightsHolder, "Mul-Yon Originals");
assert.equal(heDisclosure.attribution.license, "creator-opt-in");
assert.ok(heDisclosure.attribution.title.includes("Lights on the Corner"));
assert.ok(heDisclosure.attribution.attributionText.length > 0);
assert.equal(heDisclosure.changedReferenceCount, 3);
assert.equal(heDisclosure.changedReferences.length, 3);
assert.equal(heDisclosure.truncatedReferences, false);
assert.deepEqual(
  heDisclosure.changedReferences.map(reference => reference.referenceId),
  ["holiday:hanukkah", "food:diner", "sports:baseball"]
);
assert.ok(heDisclosure.changedReferences.every(reference => reference.rationale.length >= 8));
assert.equal(heDisclosure.protectedFactCount, 3);
assert.equal(heDisclosure.protectedNameCount, 2);
assert.deepEqual(heDisclosure.protectedNames, ["Nora", "Sam"]);
assert.equal(heDisclosure.truncatedProtectedItems, false);
assert.ok(heDisclosure.summary.includes("he-IL"));
assert.ok(heDisclosure.summary.includes("3 reference(s) adapted"));

const esDisclosure = buildMediaAdaptationDisclosure({
  rightsManifest: rights,
  originalTrack,
  regionalTrack: esTrack,
  locale: "es-MX"
});
assert.equal(esDisclosure.adapted, true);
assert.equal(esDisclosure.requestedLocale, "es-MX");
assert.ok(esDisclosure.changedReferenceCount > 0);

// No regional track: the original plays with an explicit fallback reason.
const originalOnly = buildMediaAdaptationDisclosure({
  rightsManifest: rights,
  originalTrack,
  locale: "en-US"
});
assert.equal(originalOnly.adapted, false);
assert.equal(originalOnly.playableTrackId, originalTrack.trackId);
assert.equal(originalOnly.regionalTrackId, null);
assert.ok(originalOnly.fallbackReason.includes("no regional track"));
assert.ok(originalOnly.summary.includes("original en-US"));

// A regional track for a locale the creator has not approved never plays.
const frTrack = {
  ...clone(heTrack),
  trackId: "corner-lights-regional-fr-fr",
  locale: "fr-FR",
  language: "fr"
};
const deniedLocale = buildMediaAdaptationDisclosure({
  rightsManifest: rights,
  originalTrack,
  regionalTrack: frTrack
});
assert.equal(deniedLocale.ok, true);
assert.equal(deniedLocale.adapted, false);
assert.equal(deniedLocale.rights.allowed, false);
assert.equal(deniedLocale.rights.code, "locale-not-allowed");
assert.equal(deniedLocale.playableTrackId, originalTrack.trackId);
assert.ok(deniedLocale.fallbackReason.includes("not approved"));

// A rights manifest that does not approve the adaptation kind also denies playback.
const subtitleOnlyRights = { ...clone(rights), allowedAdaptationKinds: ["subtitle"] };
const deniedKind = buildMediaAdaptationDisclosure({
  rightsManifest: subtitleOnlyRights,
  originalTrack,
  regionalTrack: heTrack
});
assert.equal(deniedKind.adapted, false);
assert.equal(deniedKind.rights.code, "adaptation-not-approved");

// Failure paths.
assert.equal(buildMediaAdaptationDisclosure({}).code, "invalid-manifest");
assert.equal(
  buildMediaAdaptationDisclosure({ rightsManifest: rights, originalTrack: {} }).code,
  "invalid-track"
);
assert.equal(
  buildMediaAdaptationDisclosure({ rightsManifest: rights, originalTrack: heTrack }).code,
  "invalid-track"
);
assert.equal(
  buildMediaAdaptationDisclosure({
    rightsManifest: rights,
    originalTrack,
    regionalTrack: { ...clone(heTrack), sourceTrackId: "wrong-track" }
  }).code,
  "invalid-regional-track"
);
assert.equal(
  buildMediaAdaptationDisclosure({
    rightsManifest: { ...clone(rights), mediaId: "other-show" },
    originalTrack
  }).code,
  "mismatched-media"
);
assert.equal(
  buildMediaAdaptationDisclosure({ rightsManifest: rights, originalTrack, locale: "not a locale" }).code,
  "invalid-locale"
);
assert.equal(
  buildMediaAdaptationDisclosure({ rightsManifest: rights, originalTrack, regionalTrack: heTrack, locale: "es-MX" }).code,
  "locale-mismatch"
);
assert.equal(
  buildMediaAdaptationDisclosure({ rightsManifest: rights, originalTrack, adaptationKind: "hologram" }).code,
  "invalid-adaptation-kind"
);

// Disclosure inputs stay unmodified.
const rightsBefore = clone(rights);
const originalBefore = clone(originalTrack);
const heBefore = clone(heTrack);
buildMediaAdaptationDisclosure({ rightsManifest: rights, originalTrack, regionalTrack: heTrack });
assert.deepEqual(rights, rightsBefore);
assert.deepEqual(originalTrack, originalBefore);
assert.deepEqual(heTrack, heBefore);

// ---- Disclosure formatting ----
const summaryText = formatMediaAdaptationDisclosure(heDisclosure);
assert.ok(summaryText.includes("Lights on the Corner"));
assert.ok(summaryText.includes("Attribution: Mul-Yon Originals"));
assert.ok(summaryText.includes(heDisclosure.summary));
assert.ok(!summaryText.includes("holiday:hanukkah (holiday)"));
const detailedText = formatMediaAdaptationDisclosure(heDisclosure, { level: "detailed" });
assert.ok(detailedText.includes("holiday:hanukkah (holiday):"));
assert.ok(detailedText.includes("Protected facts:"));
assert.ok(detailedText.includes("Protected names: Nora, Sam"));
assert.equal(formatMediaAdaptationDisclosure(heDisclosure, { level: "NOPE" }), summaryText);
assert.ok(formatMediaAdaptationDisclosure({}).includes("unavailable"));
assert.ok(describeMediaAdaptationDisclosure(heDisclosure).includes("corner-lights"));
assert.ok(describeMediaAdaptationDisclosure(deniedLocale).includes("original en-US"));
assert.ok(describeMediaAdaptationDisclosure({}).includes("unavailable"));

console.log(
  "Media preference tests OK: versioned/resettable viewer preferences, speech consent, bounded adaptation disclosure with rationales and protected items, rights-gated playback, and formatting."
);
