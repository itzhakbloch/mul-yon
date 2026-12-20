export const HUB_I18N_VERSION = 1;
export const HUB_DEFAULT_LOCALE = "he";
export const HUB_LOCALES = Object.freeze(["he", "en"]);

const HE = Object.freeze({
  "app.title": "Mul-Yon",
  "app.subtitle": "שער כניסה לעולם פתוח",
  "app.tagline": "בחרו מודול והתחילו לחקור",
  "nav.home": "בית",
  "nav.back": "חזרה",
  "nav.forward": "קדימה",
  "nav.language": "שפה",
  "nav.languageToggle": "English",
  "nav.skipToContent": "דילוג לתוכן",
  "hub.heading": "מה תרצו לעשות היום?",
  "hub.subheading": "הכל במקום אחד — חנויות, משחקים, מפות, לימוד, אירועים והעולם התלת־ממדי.",
  "module.multiverse.title": "מולטי-יוניברס 3D",
  "module.multiverse.subtitle": "כניסה לעולם התלת־ממדי של מול-יון",
  "module.shops.title": "חנויות",
  "module.shops.subtitle": "קטלוג דמו, רשימת משאלות ועגלה מקומית",
  "module.games.title": "משחקים",
  "module.games.subtitle": "משחקי ארקייד ומיני-משחקים",
  "module.maps.title": "מפות",
  "module.maps.subtitle": "אטלס עולמות ושכונות לפי ממד",
  "module.education.title": "לימוד",
  "module.education.subtitle": "סיורים מודרכים ושאלות ידע",
  "module.events.title": "אירועים",
  "module.events.subtitle": "מפגשים, סיורים ופעילויות קהילה",
  "status.ready": "מוכן",
  "status.preview": "תצוגה מקדימה",
  "status.planned": "בקרוב",
  "action.open": "פתיחה",
  "action.launch": "כניסה",
  "action.backToHub": "חזרה לבית",
  "action.viewDetails": "פרטים",
  "action.addToCart": "הוספה לעגלה",
  "action.remove": "הסרה",
  "action.bookmark": "שמירה",
  "action.unbookmark": "ביטול שמירה",
  "action.copyLink": "העתקת קישור",
  "action.startTour": "התחלת סיור",
  "action.rsvp": "אישור הגעה",
  "action.cancelRsvp": "ביטול הגעה",
  "action.exportIcs": "ייצוא ליומן",
  "filter.all": "הכל",
  "filter.ready": "מוכנים",
  "filter.preview": "תצוגה מקדימה",
  "filter.realm.real-world": "עולם אמיתי",
  "filter.realm.era": "תקופה",
  "filter.realm.fiction": "בדיוני",
  "filter.category.all": "כל הקטגוריות",
  "search.placeholder": "חיפוש...",
  "shops.heading": "חנויות",
  "shops.subheading": "קטלוג הדגמה בלבד — ללא תשלום אמיתי, ללא פרטי אשראי.",
  "shops.cart": "עגלה",
  "shops.wishlist": "שמורים",
  "shops.empty": "לא נמצאו מוצרים.",
  "shops.cartEmpty": "העגלה ריקה.",
  "shops.total": "סה״כ",
  "shops.demoBadge": "דמו",
  "shops.checkoutDemo": "תשלום (דמו)",
  "shops.priceBand.free": "חינם",
  "shops.priceBand.low": "עד ₪50",
  "shops.priceBand.mid": "₪50–₪150",
  "shops.priceBand.high": "מעל ₪150",
  "games.heading": "משחקים",
  "games.subheading": "משחקים מקוריים ונקיים — שיאים נשמרים מקומית בלבד.",
  "games.empty": "אין משחקים להצגה.",
  "games.play": "שחק",
  "games.mode.standalone": "עצמאי",
  "games.mode.inWorld": "בתוך העולם",
  "games.highScores": "שיאים מקומיים",
  "games.noScores": "עדיין אין שיאים.",
  "maps.heading": "מפות",
  "maps.subheading": "בחרו עולם או שכונה ופתחו אותו במולטי-יוניברס.",
  "maps.empty": "אין עולמות תואמים.",
  "maps.launchWorld": "פתיחת עולם",
  "maps.recent": "אחרונים",
  "maps.bookmarks": "מועדפים",
  "maps.noRecent": "אין עולמות אחרונים.",
  "maps.realm": "ממד",
  "maps.environment": "סביבה",
  "education.heading": "לימוד",
  "education.subheading": "סיורים מודרכים בנושאי היסטוריה, אדריכלות, מדע ופיזיקה.",
  "education.empty": "אין סיורים זמינים.",
  "education.start": "התחלה",
  "education.continue": "המשך",
  "education.checkpoint": "נקודת בדיקה",
  "education.quiz": "שאלה",
  "education.correct": "נכון!",
  "education.incorrect": "לא הפעם — נסו שוב.",
  "events.heading": "אירועים",
  "events.subheading": "פעילויות קהילה נקיות ובטוחות בכל הממדים.",
  "events.empty": "אין אירועים קרובים.",
  "events.upcoming": "קרובים",
  "events.active": "פעילים עכשיו",
  "events.past": "עברו",
  "events.rsvpCount": "נרשמים",
  "events.capacity": "מקומות",
  "events.exported": "קובץ יומן נוצר",
  "a11y.moduleCard": "כרטיס מודול",
  "a11y.mainNav": "ניווט ראשי",
  "a11y.languageSwitch": "החלפת שפה",
  "a11y.close": "סגירה",
  "a11y.openMenu": "פתיחת תפריט",
  "a11y.cartCount": "פריטים בעגלה",
  "a11y.search": "חיפוש",
  "a11y.filter": "סינון",
  "a11y.statusBadge": "מצב מודול",
  "a11y.worldCard": "כרטיס עולם",
  "a11y.eventCard": "כרטיס אירוע",
  "a11y.tourCard": "כרטיס סיור",
  "empty.generic": "אין פריטים להצגה כרגע.",
  "footer.note": "Mul-Yon — פלטפורמה קהילתית נקייה למשפחה.",
  "footer.localOnly": "הדגמה מקומית בלבד. ללא תשלומים אמיתיים."
});

const EN = Object.freeze({
  "app.title": "Mul-Yon",
  "app.subtitle": "Open-world entry hub",
  "app.tagline": "Pick a module and start exploring",
  "nav.home": "Home",
  "nav.back": "Back",
  "nav.forward": "Forward",
  "nav.language": "Language",
  "nav.languageToggle": "עברית",
  "nav.skipToContent": "Skip to content",
  "hub.heading": "What would you like to do today?",
  "hub.subheading": "Everything in one place — shops, games, maps, learning, events, and the 3D multiverse.",
  "module.multiverse.title": "Multiverse 3D",
  "module.multiverse.subtitle": "Enter the Mul-Yon 3D world",
  "module.shops.title": "Shops",
  "module.shops.subtitle": "Demo catalog, wishlist, and local cart",
  "module.games.title": "Games",
  "module.games.subtitle": "Arcade and mini-games",
  "module.maps.title": "Maps",
  "module.maps.subtitle": "World atlas by realm",
  "module.education.title": "Learning",
  "module.education.subtitle": "Guided tours and knowledge quizzes",
  "module.events.title": "Events",
  "module.events.subtitle": "Meetups, tours, and community activities",
  "status.ready": "Ready",
  "status.preview": "Preview",
  "status.planned": "Coming soon",
  "action.open": "Open",
  "action.launch": "Launch",
  "action.backToHub": "Back to hub",
  "action.viewDetails": "Details",
  "action.addToCart": "Add to cart",
  "action.remove": "Remove",
  "action.bookmark": "Save",
  "action.unbookmark": "Unsave",
  "action.copyLink": "Copy link",
  "action.startTour": "Start tour",
  "action.rsvp": "RSVP",
  "action.cancelRsvp": "Cancel RSVP",
  "action.exportIcs": "Export to calendar",
  "filter.all": "All",
  "filter.ready": "Ready",
  "filter.preview": "Preview",
  "filter.realm.real-world": "Real world",
  "filter.realm.era": "Era",
  "filter.realm.fiction": "Fiction",
  "filter.category.all": "All categories",
  "search.placeholder": "Search...",
  "shops.heading": "Shops",
  "shops.subheading": "Demo catalog only — no real payments, no credit card details.",
  "shops.cart": "Cart",
  "shops.wishlist": "Saved",
  "shops.empty": "No products found.",
  "shops.cartEmpty": "Your cart is empty.",
  "shops.total": "Total",
  "shops.demoBadge": "Demo",
  "shops.checkoutDemo": "Checkout (demo)",
  "shops.priceBand.free": "Free",
  "shops.priceBand.low": "Up to $15",
  "shops.priceBand.mid": "$15–$45",
  "shops.priceBand.high": "Over $45",
  "games.heading": "Games",
  "games.subheading": "Original, clean games — high scores stay local only.",
  "games.empty": "No games to show.",
  "games.play": "Play",
  "games.mode.standalone": "Standalone",
  "games.mode.inWorld": "In-world",
  "games.highScores": "Local high scores",
  "games.noScores": "No scores yet.",
  "maps.heading": "Maps",
  "maps.subheading": "Pick a world or neighborhood and open it in the Multiverse.",
  "maps.empty": "No matching worlds.",
  "maps.launchWorld": "Open world",
  "maps.recent": "Recent",
  "maps.bookmarks": "Bookmarks",
  "maps.noRecent": "No recent worlds.",
  "maps.realm": "Realm",
  "maps.environment": "Environment",
  "education.heading": "Learning",
  "education.subheading": "Guided tours on history, architecture, science, and physics.",
  "education.empty": "No tours available.",
  "education.start": "Start",
  "education.continue": "Continue",
  "education.checkpoint": "Checkpoint",
  "education.quiz": "Quiz",
  "education.correct": "Correct!",
  "education.incorrect": "Not quite — try again.",
  "events.heading": "Events",
  "events.subheading": "Clean, safe community activities across realms.",
  "events.empty": "No upcoming events.",
  "events.upcoming": "Upcoming",
  "events.active": "Active now",
  "events.past": "Past",
  "events.rsvpCount": "RSVPs",
  "events.capacity": "Capacity",
  "events.exported": "Calendar file created",
  "a11y.moduleCard": "Module card",
  "a11y.mainNav": "Main navigation",
  "a11y.languageSwitch": "Switch language",
  "a11y.close": "Close",
  "a11y.openMenu": "Open menu",
  "a11y.cartCount": "Items in cart",
  "a11y.search": "Search",
  "a11y.filter": "Filter",
  "a11y.statusBadge": "Module status",
  "a11y.worldCard": "World card",
  "a11y.eventCard": "Event card",
  "a11y.tourCard": "Tour card",
  "empty.generic": "No items to show right now.",
  "footer.note": "Mul-Yon — a clean, family-friendly community platform.",
  "footer.localOnly": "Local demo only. No real payments."
});

const TABLES = Object.freeze({ he: HE, en: EN });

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
  // fallback to default locale then key
  const fallback = TABLES[HUB_DEFAULT_LOCALE];
  if (Object.prototype.hasOwnProperty.call(fallback, key)) return fallback[key];
  return key;
}

export function listHubI18nKeys(locale = HUB_DEFAULT_LOCALE) {
  return Object.keys(getHubStrings(locale)).sort();
}

export function getHubI18nParityReport() {
  const heKeys = Object.keys(HE).sort();
  const enKeys = Object.keys(EN).sort();
  const heSet = new Set(heKeys);
  const enSet = new Set(enKeys);
  const missingInEn = heKeys.filter((k) => !enSet.has(k));
  const missingInHe = enKeys.filter((k) => !heSet.has(k));
  return {
    ok: missingInEn.length === 0 && missingInHe.length === 0,
    heCount: heKeys.length,
    enCount: enKeys.length,
    missingInEn,
    missingInHe
  };
}
