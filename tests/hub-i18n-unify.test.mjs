import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_LOCALE,
  LOCALE_META,
  applyDirToElement,
  createI18n,
  hubEn,
  interpolate
} from "../public/src/i18n/index.js";
import * as hubI18n from "../public/src/hub/hub-i18n.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const EXPECTED_EXPORTS = [
  "HUB_DEFAULT_LOCALE",
  "HUB_I18N_VERSION",
  "HUB_LOCALES",
  "getHubLocaleDirection",
  "getHubStrings",
  "isHubLocale",
  "listHubI18nKeys",
  "normalizeHubLocale",
  "t"
].sort();

// Golden snapshot of the pre-consolidation Hub English table.
const EXPECTED_STRINGS = Object.freeze({
  "app.title": "Mul-Yon",
  "nav.home": "Hub",
  "nav.back": "Back",
  "nav.forward": "Forward",
  "nav.skipToContent": "Skip to content",
  "module.multiverse.title": "Multiverse 3D",
  "module.multiverse.subtitle": "Enter the 3D world",
  "module.shops.title": "Shops",
  "module.shops.subtitle": "Storefronts & merchants",
  "module.games.title": "Games",
  "module.games.subtitle": "Standalone playable games",
  "module.maps.title": "Maps",
  "module.maps.subtitle": "Present-day real-world maps",
  "module.learningZone.title": "Learning Zone",
  "module.learningZone.subtitle": "Study & interactive guides",
  "module.media.title": "Media",
  "module.media.subtitle": "Audio, video & channels",
  "status.ready": "Ready",
  "status.preview": "Preview",
  "status.comingSoon": "Coming soon",
  "action.open": "Open",
  "action.launch": "Enter",
  "action.backToHub": "Back to Hub",
  "action.close": "Close",
  "shops.heading": "Shops",
  "shops.empty": "No shops yet.",
  "shops.openFirst": "Open the first shop",
  "shops.onboardingTitle": "Merchant onboarding",
  "shops.onboardingBody": "Merchant onboarding is not live yet. Shop creation will open here once storefronts launch. No personal or payment details are collected.",
  "games.heading": "Games",
  "games.empty": "No playable games yet.",
  "games.play": "Play now",
  "games.mode.standalone": "Direct standalone",
  "games.highScores": "Local high scores",
  "games.noScores": "No scores yet.",
  "games.backToHub": "Back to Hub",
  "games.score": "SCORE",
  "games.best": "BEST",
  "games.pause": "Pause",
  "games.resume": "Resume",
  "games.restart": "Restart",
  "games.status.playing": "PLAYING",
  "games.status.paused": "PAUSED",
  "games.status.gameOver": "GAME OVER",
  "games.status.won": "CLEARED",
  "games.hint": "Arrows / WASD steer \u00B7 P pause \u00B7 R restart \u00B7 Esc hub",
  "maps.heading": "Maps",
  "maps.empty": "No present-day real-world maps yet.",
  "learningZone.heading": "Learning Zone",
  "learningZone.empty": "No learning content yet.",
  "media.heading": "Media",
  "media.empty": "No media yet.",
  "a11y.moduleCard": "Module slab",
  "a11y.mainNav": "Main navigation",
  "a11y.close": "Close",
  "a11y.directionControls": "Direction controls",
  "a11y.up": "Up",
  "a11y.down": "Down",
  "a11y.left": "Left",
  "a11y.right": "Right"
});

test("hub-i18n facade: exact export surface and unchanged constants", () => {
  assert.deepEqual(Object.keys(hubI18n).sort(), EXPECTED_EXPORTS);
  assert.equal(hubI18n.HUB_I18N_VERSION, 3);
  assert.equal(hubI18n.HUB_DEFAULT_LOCALE, "en");
  assert.equal(hubI18n.HUB_DEFAULT_LOCALE, DEFAULT_LOCALE);
  assert.deepEqual(hubI18n.HUB_LOCALES, ["en"]);
  assert.equal(Object.isFrozen(hubI18n.HUB_LOCALES), true);
});

test("hub-i18n facade: dictionary, key order, and lookup behavior are identical", () => {
  const strings = hubI18n.getHubStrings();
  assert.equal(Object.isFrozen(strings), true);
  assert.deepEqual({ ...strings }, { ...EXPECTED_STRINGS });
  assert.deepEqual(hubI18n.listHubI18nKeys(), Object.keys(EXPECTED_STRINGS).sort());
  assert.deepEqual(hubI18n.listHubI18nKeys("he"), Object.keys(EXPECTED_STRINGS).sort());

  for (const [key, value] of Object.entries(EXPECTED_STRINGS)) {
    assert.equal(hubI18n.t("en", key), value);
    assert.equal(hubI18n.t("he", key), value);
  }
  assert.equal(hubI18n.t("en", "missing.key"), "missing.key");
  assert.equal(hubI18n.t("en", ""), "");
  assert.equal(hubI18n.t("en", "toString"), "toString");
  assert.equal(hubI18n.t("en", 42), 42);
  assert.equal(hubI18n.t("en", null), null);
});

test("hub-i18n facade: strict English-only and LTR policy survives", () => {
  for (const locale of ["en", "he", "en-US", "EN", "xx", "", null, undefined]) {
    assert.equal(hubI18n.isHubLocale(locale), locale === "en");
    assert.equal(hubI18n.normalizeHubLocale(locale), "en");
    assert.equal(hubI18n.getHubLocaleDirection(locale), "ltr");
  }
  const keys = hubI18n.listHubI18nKeys();
  for (const forbidden of ["nav.languageToggle", "nav.language", "a11y.languageSwitch"]) {
    assert.equal(keys.includes(forbidden), false);
  }
  for (const [key, value] of Object.entries(hubI18n.getHubStrings())) {
    assert.doesNotMatch(value, /[\u0590-\u05FF]/, `Hebrew found in EN key ${key}`);
  }
  // The shared engine still knows RTL metadata for future UI surfaces.
  assert.equal(LOCALE_META.he.dir, "rtl");
  assert.equal(typeof globalThis.document, "undefined");
});

test("hub-i18n facade: delegates lookup, interpolation, fallback, and metadata to shared engine", () => {
  const facadeSrc = read("public/src/hub/hub-i18n.js");
  const packSrc = read("public/src/i18n/locales/hub.js");

  assert.match(facadeSrc, /from "\.\.\/i18n\/index\.js"/);
  assert.match(facadeSrc, /createI18n\(/);
  assert.match(facadeSrc, /engine\.t\(key\)/);
  assert.match(facadeSrc, /engine\.getDir\(\)/);
  assert.match(facadeSrc, /engine\.getLocale\(\)/);
  assert.match(facadeSrc, /engine\.getKeys\(\)/);
  assert.doesNotMatch(facadeSrc, /hasOwnProperty|PLACEHOLDER_RE|\.replace\(|Object\.keys\(/);
  assert.doesNotMatch(facadeSrc, /"ltr"|"rtl"|"en"/);
  assert.doesNotMatch(facadeSrc, /\bdocument\b|\bwindow\b|applyDirToElement|innerHTML|https?:\/\//);

  assert.equal(hubI18n.getHubStrings(), hubEn);
  assert.doesNotMatch(facadeSrc + packSrc, /[\u0590-\u05FF]/);

  // Shared engine owns the generic primitives the facade relies on.
  const engine = createI18n({ locales: { en: hubEn } });
  assert.equal(engine.getDir(), "ltr");
  assert.deepEqual(engine.getKeys(), hubI18n.listHubI18nKeys());
  assert.equal(engine.t("games.empty"), hubI18n.t("en", "games.empty"));
  assert.equal(engine.t("missing.key"), hubI18n.t("en", "missing.key"));
  const rtlSample = "\u05D0\u05D1";
  assert.equal(interpolate("Hello {name}", { name: rtlSample }), `Hello ${rtlSample}`);
  assert.equal(interpolate("Hello {name}", {}), "Hello {name}");
});

test("hub-i18n facade: RTL canvas-isolation contract remains UI-only", () => {
  const calls = [];
  const overlay = { setAttribute: (name, value) => calls.push([name, value]) };
  assert.equal(applyDirToElement(overlay, "RTL"), true);
  assert.deepEqual(calls, [["dir", "rtl"]]);
  assert.equal(applyDirToElement(overlay, hubI18n.getHubLocaleDirection()), true);
  assert.deepEqual(calls[1], ["dir", "ltr"]);
  assert.equal(applyDirToElement(null, "rtl"), false);
  const facadeSrc = read("public/src/hub/hub-i18n.js");
  assert.doesNotMatch(facadeSrc, /\bcanvas\b|WebGL|renderer/i);
});
