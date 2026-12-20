export const EDUCATION_TOURS_VERSION = 1;

export const TOUR_REALMS = Object.freeze(["real-world", "era", "fiction"]);
export const CHECKPOINT_TYPES = Object.freeze(["observe", "action", "quiz"]);

function isPlainObject(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
function isId(v) { return typeof v === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 80; }
function isText(v, max = 240) { return typeof v === "string" && v.trim().length > 0 && v.length <= max; }

const FORBIDDEN_PII = new Set(["email", "phone", "address", "fullName", "realName", "birthDate", "dob"]);

function hasForbiddenPii(value) {
  if (!isPlainObject(value)) return false;
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_PII.has(k)) return true;
    if (isPlainObject(v) && hasForbiddenPii(v)) return true;
  }
  return false;
}

export function createSeedTours() {
  return [
    {
      id: "brooklyn-waterfront-architecture",
      titleHe: "אדריכלות קו המים בברוקלין",
      titleEn: "Brooklyn Waterfront Architecture",
      summaryHe: "סיור קצר על רציפים, מחסנים וחזיתות אבן לאורך המים.",
      summaryEn: "A short tour of piers, warehouses, and stone facades along the waterfront.",
      realm: "era",
      worldId: "greenpoint",
      checkpoints: [
        { id: "cp-1", type: "observe", titleHe: "רציף העץ", titleEn: "The Timber Pier", promptHe: "שימו לב לקורות העץ ולחיבורים.", promptEn: "Notice the timber beams and joints." },
        { id: "cp-2", type: "observe", titleHe: "חזית האבן", titleEn: "Stone Facade", promptHe: "אבן מקומית שומרת על קור בקיץ.", promptEn: "Local stone helps keep interiors cool in summer." },
        { id: "cp-3", type: "quiz", titleHe: "שאלה קצרה", titleEn: "Quick Question", promptHe: "איזה חומר נפוץ במחסני נמל?", promptEn: "Which material was common in harbor warehouses?", quiz: { kind: "multiple-choice", optionsHe: ["עץ ואבן", "פלסטיק", "זכוכית בלבד"], optionsEn: ["Wood and stone", "Plastic", "Glass only"], answerIndex: 0, explanationHe: "מחסנים רבים נבנו מעץ ואבן.", explanationEn: "Many warehouses were built from wood and stone." } },
        { id: "cp-4", type: "action", titleHe: "נקודת מבט", titleEn: "Viewpoint", promptHe: "עמדו בנקודת התצפית ובחרו מה הכי מעניין.", promptEn: "Stand at the viewpoint and pick what interests you most." }
      ]
    },
    {
      id: "harbor-marine-science",
      titleHe: "מדע ימי במפרץ",
      titleEn: "Harbor Marine Science",
      summaryHe: "איך גאות, מליחות ומערכות אקולוגיות פועלות בנמל עירוני.",
      summaryEn: "How tides, salinity, and ecosystems work in an urban harbor.",
      realm: "real-world",
      worldId: "greenpoint",
      checkpoints: [
        { id: "cp-1", type: "observe", titleHe: "גאות ושפל", titleEn: "Tides", promptHe: "גובה המים משתנה לאורך היום.", promptEn: "Water level changes through the day." },
        { id: "cp-2", type: "quiz", titleHe: "מליחות", titleEn: "Salinity", promptHe: "מה משפיע על מליחות המים?", promptEn: "What affects water salinity?", quiz: { kind: "multiple-choice", optionsHe: ["ערבוב מים מתוקים ומלוחים", "צבע הסירה", "צורת הענן"], optionsEn: ["Mixing fresh and salt water", "Boat color", "Cloud shape"], answerIndex: 0, explanationHe: "מפגש נהר וים משנה מליחות.", explanationEn: "River and sea mixing changes salinity." } },
        { id: "cp-3", type: "observe", titleHe: "בית גידול", titleEn: "Habitat", promptHe: "שולי המזח הם בית גידול.", promptEn: "Pier edges can be habitats." },
        { id: "cp-4", type: "action", titleHe: "בדיקה", titleEn: "Check", promptHe: "סמנו מה שמתם לב אליו.", promptEn: "Mark what you noticed." }
      ]
    },
    {
      id: "orbital-mechanics-basics",
      titleHe: "יסודות מכניקת מסלול",
      titleEn: "Orbital Mechanics Basics",
      summaryHe: "מהירות, מסלול וכבידה — בצורה בטוחה וברורה.",
      summaryEn: "Velocity, orbit, and gravity — explained safely and clearly.",
      realm: "fiction",
      worldId: "atlantic-ave",
      checkpoints: [
        { id: "cp-1", type: "observe", titleHe: "מהירות", titleEn: "Velocity", promptHe: "מהירות קובעת את צורת המסלול.", promptEn: "Velocity shapes the orbit." },
        { id: "cp-2", type: "quiz", titleHe: "כבידה", titleEn: "Gravity", promptHe: "מה מושך גוף למסלול?", promptEn: "What keeps a body in orbit?", quiz: { kind: "multiple-choice", optionsHe: ["כבידה", "צבע", "רעש"], optionsEn: ["Gravity", "Color", "Noise"], answerIndex: 0, explanationHe: "כבידה מספקת את הכוח המרכזי.", explanationEn: "Gravity provides the central force." } },
        { id: "cp-3", type: "observe", titleHe: "מסלול", titleEn: "Orbit", promptHe: "מסלול הוא נפילה מתמשכת סביב גוף.", promptEn: "An orbit is continuous falling around a body." },
        { id: "cp-4", type: "quiz", titleHe: "בדיקת מספר", titleEn: "Number Check", promptHe: "אם מהירות מסלול היא 7.8 קמ״ש בקירוב (דמה), מה הערך הקרוב?", promptEn: "If an orbital speed is about 7.8 (demo units), what is the closest value?", quiz: { kind: "numeric", answer: 7.8, tolerance: 0.3, explanationHe: "ערך קרוב ל-7.8 מתקבל.", explanationEn: "A value near 7.8 is accepted." } }
      ]
    },
    {
      id: "everyday-street-physics",
      titleHe: "פיזיקה של רחוב יומיומי",
      titleEn: "Everyday Street Physics",
      summaryHe: "חיכוך, צל, קול ותנועה כפי שהם מורגשים ברחוב.",
      summaryEn: "Friction, shadow, sound, and motion as felt on a city street.",
      realm: "era",
      worldId: "atlantic-ave",
      checkpoints: [
        { id: "cp-1", type: "observe", titleHe: "חיכוך", titleEn: "Friction", promptHe: "מדרכה ומסילה יוצרים חיכוך שונה.", promptEn: "Sidewalk and track create different friction." },
        { id: "cp-2", type: "quiz", titleHe: "צל", titleEn: "Shadow", promptHe: "מה משנה את אורך הצל?", promptEn: "What changes shadow length?", quiz: { kind: "multiple-choice", optionsHe: ["זווית האור", "שם הרחוב", "צבע הדלת"], optionsEn: ["Light angle", "Street name", "Door color"], answerIndex: 0, explanationHe: "זווית מקור האור קובעת את הצל.", explanationEn: "Light source angle determines the shadow." } },
        { id: "cp-3", type: "observe", titleHe: "קול", titleEn: "Sound", promptHe: "קול נחלש עם מרחק.", promptEn: "Sound fades with distance." },
        { id: "cp-4", type: "action", titleHe: "סיכום", titleEn: "Wrap-up", promptHe: "בחרו תופעה אחת שתרצו לחקור.", promptEn: "Pick one phenomenon to explore next." }
      ]
    }
  ];
}

export function validateTour(tour) {
  const errors = [];
  if (!isPlainObject(tour)) return ["tour: expected object"];
  if (hasForbiddenPii(tour)) errors.push("tour: forbidden PII field");
  if (!isId(tour.id)) errors.push("tour.id: invalid");
  if (!isText(tour.titleHe) || !isText(tour.titleEn)) errors.push("tour.title: HE/EN required");
  if (!isText(tour.summaryHe, 300) || !isText(tour.summaryEn, 300)) errors.push("tour.summary: HE/EN required");
  if (!TOUR_REALMS.includes(tour.realm)) errors.push("tour.realm: invalid");
  if (!isId(tour.worldId)) errors.push("tour.worldId: invalid");
  if (!Array.isArray(tour.checkpoints) || tour.checkpoints.length < 1) errors.push("tour.checkpoints: required");
  const seen = new Set();
  for (let i = 0; i < (tour.checkpoints || []).length; i += 1) {
    const cp = tour.checkpoints[i];
    if (!isPlainObject(cp)) { errors.push(`checkpoint[${i}]: object required`); continue; }
    if (!isId(cp.id)) errors.push(`checkpoint[${i}].id: invalid`);
    if (seen.has(cp.id)) errors.push(`checkpoint[${i}].id: duplicate`);
    seen.add(cp.id);
    if (!CHECKPOINT_TYPES.includes(cp.type)) errors.push(`checkpoint[${i}].type: invalid`);
    if (!isText(cp.titleHe) || !isText(cp.titleEn)) errors.push(`checkpoint[${i}].title: HE/EN required`);
    if (!isText(cp.promptHe, 400) || !isText(cp.promptEn, 400)) errors.push(`checkpoint[${i}].prompt: HE/EN required`);
    if (cp.type === "quiz") {
      const q = cp.quiz;
      if (!isPlainObject(q)) errors.push(`checkpoint[${i}].quiz: required`);
      else if (q.kind === "multiple-choice") {
        if (!Array.isArray(q.optionsHe) || !Array.isArray(q.optionsEn) || q.optionsHe.length < 2 || q.optionsHe.length !== q.optionsEn.length) errors.push(`checkpoint[${i}].quiz.options: invalid`);
        if (!Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex >= (q.optionsHe || []).length) errors.push(`checkpoint[${i}].quiz.answerIndex: invalid`);
      } else if (q.kind === "numeric") {
        if (typeof q.answer !== "number" || !Number.isFinite(q.answer)) errors.push(`checkpoint[${i}].quiz.answer: invalid`);
        if (typeof q.tolerance !== "number" || !Number.isFinite(q.tolerance) || q.tolerance < 0) errors.push(`checkpoint[${i}].quiz.tolerance: invalid`);
      } else {
        errors.push(`checkpoint[${i}].quiz.kind: invalid`);
      }
    }
  }
  return errors;
}

export function validateTourCollection(tours) {
  const errors = [];
  if (!Array.isArray(tours)) return ["tours: expected array"];
  const seen = new Set();
  for (let i = 0; i < tours.length; i += 1) {
    for (const err of validateTour(tours[i])) errors.push(`tours[${i}]: ${err}`);
    if (isPlainObject(tours[i])) {
      if (seen.has(tours[i].id)) errors.push(`tours[${i}].id: duplicate ${tours[i].id}`);
      seen.add(tours[i].id);
    }
  }
  return errors;
}

export function createTourProgressState() {
  return { version: 1, tours: {} };
}

function cloneState(state) {
  const base = isPlainObject(state) && isPlainObject(state.tours) ? state.tours : {};
  const tours = {};
  for (const [k, v] of Object.entries(base)) {
    if (!isPlainObject(v)) continue;
    tours[k] = {
      started: v.started === true,
      completed: v.completed === true,
      currentIndex: Number.isInteger(v.currentIndex) ? v.currentIndex : 0,
      answers: isPlainObject(v.answers) ? { ...v.answers } : {},
      score: Number.isInteger(v.score) ? v.score : 0
    };
  }
  return { version: 1, tours };
}

export function startTour(state, tourId) {
  const next = cloneState(state);
  if (!isId(tourId)) return { ok: false, error: "invalid-tour-id", state: next };
  const prev = next.tours[tourId] || { started: false, completed: false, currentIndex: 0, answers: {}, score: 0 };
  next.tours[tourId] = { ...prev, started: true };
  return { ok: true, error: null, state: next };
}

export function advanceCheckpoint(state, tour, checkpointId, answer) {
  const next = cloneState(state);
  if (!isPlainObject(tour) || !Array.isArray(tour.checkpoints)) return { ok: false, error: "invalid-tour", state: next };
  if (!isId(checkpointId)) return { ok: false, error: "invalid-checkpoint-id", state: next };
  const idx = tour.checkpoints.findIndex((cp) => cp && cp.id === checkpointId);
  if (idx < 0) return { ok: false, error: "checkpoint-not-found", state: next };
  const cp = tour.checkpoints[idx];
  const progress = next.tours[tour.id] || { started: true, completed: false, currentIndex: 0, answers: {}, score: 0 };
  progress.started = true;
  let correct = null;
  let explanation = null;
  if (cp.type === "quiz" && isPlainObject(cp.quiz)) {
    if (cp.quiz.kind === "multiple-choice") {
      correct = Number.isInteger(answer) && answer === cp.quiz.answerIndex;
      explanation = progressLocaleText(cp.quiz, "explanation");
    } else if (cp.quiz.kind === "numeric") {
      const n = typeof answer === "number" ? answer : Number(answer);
      correct = Number.isFinite(n) && Math.abs(n - cp.quiz.answer) <= cp.quiz.tolerance;
      explanation = progressLocaleText(cp.quiz, "explanation");
    }
    progress.answers[checkpointId] = { answer, correct };
    if (correct === true) progress.score += 1;
  } else {
    progress.answers[checkpointId] = { done: true };
  }
  if (idx >= progress.currentIndex) progress.currentIndex = Math.min(idx + 1, tour.checkpoints.length);
  if (progress.currentIndex >= tour.checkpoints.length) progress.completed = true;
  next.tours[tour.id] = progress;
  return { ok: true, error: null, correct, explanation, state: next, completed: progress.completed };
}

function progressLocaleText(obj, base) {
  // return both so UI can choose; keep deterministic
  return { he: obj[`${base}He`] || "", en: obj[`${base}En`] || "" };
}

export function getTourProgress(state, tourId) {
  const next = cloneState(state);
  return next.tours[tourId] || { started: false, completed: false, currentIndex: 0, answers: {}, score: 0 };
}

export function serializeTourProgress(state) { return JSON.stringify(cloneState(state)); }
export function parseTourProgress(raw) {
  if (typeof raw !== "string" || !raw.trim()) return createTourProgressState();
  try {
    const data = JSON.parse(raw);
    return cloneState(data);
  } catch {
    return createTourProgressState();
  }
}

export function listDemoTours() { return createSeedTours(); }
