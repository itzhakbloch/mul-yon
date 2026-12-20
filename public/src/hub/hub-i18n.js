export const HUB_I18N_VERSION = 2;
export const HUB_DEFAULT_LOCALE = "en";
export const HUB_LOCALES = Object.freeze(["en", "he"]);

const EN = Object.freeze({
  "app.title": "Mul-Yon",
  "nav.home": "Hub",
  "nav.back": "Back",
  "nav.forward": "Forward",
  "nav.language": "Language",
  "nav.languageToggle": "EN / עברית",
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
  "a11y.languageSwitch": "Switch language",
  "a11y.close": "Close",
  "a11y.directionControls": "Direction controls",
  "a11y.up": "Up",
  "a11y.down": "Down",
  "a11y.left": "Left",
  "a11y.right": "Right"
});

const HE = Object.freeze({
  "app.title": "Mul-Yon",
  "nav.home": "ראשי",
  "nav.back": "חזרה",
  "nav.forward": "קדימה",
  "nav.language": "שפה",
  "nav.languageToggle": "EN / עברית",
  "nav.skipToContent": "דילוג לתוכן",
  "module.multiverse.title": "מולטי-יוניברס 3D",
  "module.multiverse.subtitle": "כניסה לעולם התלת־ממדי",
  "module.shops.title": "חנויות",
  "module.shops.subtitle": "חנויות וסוחרים",
  "module.games.title": "משחקים",
  "module.games.subtitle": "משחקים עצמאיים להפעלה ישירה",
  "module.maps.title": "מפות",
  "module.maps.subtitle": "מפות עולם אמיתי עכשוויות",
  "module.learningZone.title": "אזור למידה",
  "module.learningZone.subtitle": "למידה ומדריכים",
  "module.media.title": "מדיה",
  "module.media.subtitle": "אודיו, וידאו וערוצים",
  "status.ready": "מוכן",
  "status.preview": "תצוגה מקדימה",
  "action.open": "פתיחה",
  "action.launch": "כניסה",
  "action.backToHub": "חזרה למסך הראשי",
  "action.close": "סגירה",
  "shops.heading": "חנויות",
  "shops.empty": "אין עדיין חנויות.",
  "shops.openFirst": "פתח את החנות הראשונה",
  "shops.onboardingTitle": "הצטרפות סוחרים",
  "shops.onboardingBody": "הצטרפות סוחרים עדיין אינה פעילה. פתיחת חנויות תהיה זמינה כאן עם ההשקה. לא נאספים פרטים אישיים או פרטי תשלום.",
  "games.heading": "משחקים",
  "games.empty": "אין עדיין משחקים פעילים.",
  "games.play": "שחק עכשיו",
  "games.mode.standalone": "הפעלה ישירה",
  "games.highScores": "שיאים מקומיים",
  "games.noScores": "אין עדיין שיאים.",
  "games.backToHub": "חזרה למסך הראשי",
  "games.score": "ניקוד",
  "games.best": "שיא",
  "games.pause": "השהיה",
  "games.resume": "המשך",
  "games.restart": "התחל מחדש",
  "games.status.playing": "משחק פעיל",
  "games.status.paused": "מושהה",
  "games.status.gameOver": "סוף משחק",
  "games.status.won": "ניצחון",
  "games.hint": "חצים / WASD היגוי · P השהיה · R התחלה מחדש · Esc ראשי",
  "maps.heading": "מפות",
  "maps.empty": "אין עדיין מפות עולם אמיתי עכשוויות.",
  "learningZone.heading": "אזור למידה",
  "learningZone.empty": "אין עדיין תוכן למידה.",
  "media.heading": "מדיה",
  "media.empty": "אין עדיין מדיה.",
  "a11y.moduleCard": "לוח מודול",
  "a11y.mainNav": "ניווט ראשי",
  "a11y.languageSwitch": "החלפת שפה",
  "a11y.close": "סגירה",
  "a11y.directionControls": "בקרי כיוון",
  "a11y.up": "למעלה",
  "a11y.down": "למטה",
  "a11y.left": "שמאלה",
  "a11y.right": "ימינה"
});

const TABLES = Object.freeze({ en: EN, he: HE });

export function getHubLocaleDirection(locale) {
  return locale === "he" ? "rtl" : "ltr";
}

export function isHubLocale(locale) {
  return HUB_LOCALES.includes(locale);
}

export function normalizeHubLocale(locale) {
  return isHubLocale(locale) ? locale : HUB_DEFAULT_LOCALE;
}

export function getHubStrings(locale) {
  const normalized = normalizeHubLocale(locale);
  return TABLES[normalized];
}

export function t(locale, key) {
  const table = getHubStrings(locale);
  if (Object.prototype.hasOwnProperty.call(table, key)) return table[key];
  const fallback = TABLES[HUB_DEFAULT_LOCALE];
  if (Object.prototype.hasOwnProperty.call(fallback, key)) return fallback[key];
  return key;
}

export function listHubI18nKeys(locale = HUB_DEFAULT_LOCALE) {
  return Object.keys(getHubStrings(locale)).sort();
}

export function getHubI18nParityReport() {
  const enKeys = Object.keys(EN).sort();
  const heKeys = Object.keys(HE).sort();
  const enSet = new Set(enKeys);
  const heSet = new Set(heKeys);
  const missingInEn = heKeys.filter((k) => !enSet.has(k));
  const missingInHe = enKeys.filter((k) => !heSet.has(k));
  return {
    ok: missingInEn.length === 0 && missingInHe.length === 0,
    enCount: enKeys.length,
    heCount: heKeys.length,
    missingInEn,
    missingInHe
  };
}
