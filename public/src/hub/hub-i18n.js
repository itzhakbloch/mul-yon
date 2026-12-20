export const HUB_I18N_VERSION = 3;
export const HUB_DEFAULT_LOCALE = "en";
export const HUB_LOCALES = Object.freeze(["en"]);

const EN = Object.freeze({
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
  "games.hint": "Arrows / WASD steer · P pause · R restart · Esc hub",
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

const TABLES = Object.freeze({ en: EN });

export function getHubLocaleDirection() {
  return "ltr";
}

export function isHubLocale(locale) {
  return locale === "en";
}

export function normalizeHubLocale() {
  return HUB_DEFAULT_LOCALE;
}

export function getHubStrings() {
  return EN;
}

export function t(_locale, key) {
  return Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
}

export function listHubI18nKeys() {
  return Object.keys(EN).sort();
}
