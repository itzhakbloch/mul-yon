// Browser-shell study desk for the merged `education` pillar (consumed
// read-only through its public index.js lifecycle contract). The adapter seeds
// an original local demo curriculum, walks Socratic prompts, and stores
// privacy-preserving progress. Pure helpers stay DOM-free.

import {
  dispose as disposePillar,
  getEducationPillarLocale,
  init as initPillar,
  update as updatePillar
} from "../../pillars/education/index.js";

export const EDUCATION_PANEL_VERSION = 1;
export const EDUCATION_PROGRESS_KEY = "mulyon.education.progress.v1";
export const STUDY_HINT_PROMPT = "Look for one detail you can observe directly, then one idea it suggests.";
export const STUDY_REALMS = Object.freeze([
  Object.freeze({ realm: "era", realityLabel: "reconstruction", label: "Era reconstruction · 1984 Brooklyn" }),
  Object.freeze({ realm: "real-world", realityLabel: "documented", label: "Real world · documented science" }),
  Object.freeze({ realm: "fiction", realityLabel: "imagined", label: "Fiction · imagined deep sea" })
]);
export const STUDY_CURRICULUM = Object.freeze([
  Object.freeze({
    title: "The 1984 corner block",
    objectives: Object.freeze(["Describe what a reconstructed street can and cannot claim"]),
    socraticPrompts: Object.freeze([
      "What can you see from the stoop in 1984?",
      "What would change if the pier flooded?"
    ]),
    estimatedMinutes: 20
  }),
  Object.freeze({
    title: "Water in our world",
    objectives: Object.freeze(["Explain evaporation and condensation"]),
    socraticPrompts: Object.freeze([
      "Where does a puddle go after the rain?",
      "What makes a cloud heavy enough to drop its water?"
    ]),
    estimatedMinutes: 25
  }),
  Object.freeze({
    title: "The drowned Bijou",
    objectives: Object.freeze(["Reason about light and sound underwater"]),
    socraticPrompts: Object.freeze([
      "What would echo inside a flooded theater?",
      "Which lights would survive underwater, and why?"
    ]),
    estimatedMinutes: 20
  })
]);

export function describeStudyRealm(lessonIndex) {
  const index = Number.isInteger(lessonIndex) && lessonIndex >= 0 ? lessonIndex % STUDY_REALMS.length : 0;
  return { ...STUDY_REALMS[index] };
}

/** Seed the real education pillar with an original local demo campus/course. */
export function createEducationStudy({ now = 0 } = {}) {
  let pillar = initPillar({ locale: "en" });
  const run = event => {
    const result = updatePillar(pillar, event);
    if (result.ok) pillar = result.pillar;
    return result;
  };
  const campus = run({
    type: "register-campus",
    request: {
      name: "Bijou Study Room",
      campusType: "school",
      zoneType: "non-combat-safe-zone",
      educatorId: "educator-mulyon",
      educatorDisplayName: "Mul-Yon Tutor",
      accessibilityFeatures: ["captions", "screen-reader"],
      captionLanguages: ["en"],
      capacity: 40
    },
    now
  });
  if (!campus.ok) return { ok: false, error: campus.error, pillar, campusId: null, courseId: null, learnerId: null };
  const course = run({
    type: "publish-course",
    request: {
      title: "Three Worlds of Water",
      subject: "science",
      language: "en",
      ageBands: ["primary"],
      summary: "A local demo course about how a Brooklyn block, real science, and an imagined deep sea each talk about water.",
      lessons: STUDY_CURRICULUM.map(lesson => ({
        title: lesson.title,
        objectives: [...lesson.objectives],
        socraticPrompts: [...lesson.socraticPrompts],
        estimatedMinutes: lesson.estimatedMinutes
      }))
    }
  });
  if (!course.ok) return { ok: false, error: course.error, pillar, campusId: campus.campus.campusId, courseId: null, learnerId: null };
  const learner = run({ type: "register-learner", request: { ageBand: "primary" }, now });
  if (!learner.ok) return { ok: false, error: learner.error, pillar, campusId: campus.campus.campusId, courseId: course.course.courseId, learnerId: null };
  const enrolled = run({
    type: "enroll-learner",
    request: { learnerId: learner.learner.learnerId, courseId: course.course.courseId },
    now
  });
  if (!enrolled.ok) {
    return { ok: false, error: enrolled.error, pillar, campusId: campus.campus.campusId, courseId: course.course.courseId, learnerId: learner.learner.learnerId };
  }
  return {
    ok: true,
    error: "",
    pillar,
    campusId: campus.campus.campusId,
    courseId: course.course.courseId,
    learnerId: learner.learner.learnerId
  };
}

export function listStudyLessons(pillar) {
  const course = pillar?.state?.courses?.[0];
  if (!course) return [];
  return course.lessons.map((lesson, index) => ({
    lessonId: lesson.lessonId,
    title: lesson.title,
    estimatedMinutes: lesson.estimatedMinutes,
    promptCount: lesson.socraticPrompts.length,
    realm: describeStudyRealm(index)
  }));
}

function firstIds(pillar) {
  const course = pillar?.state?.courses?.[0] ?? null;
  const learner = pillar?.state?.learners?.[0] ?? null;
  return { courseId: course?.courseId ?? null, learnerId: learner?.learnerId ?? null };
}

export function startStudySession(pillar, lessonId, now = 0) {
  const { courseId, learnerId } = firstIds(pillar);
  if (!courseId || !learnerId) return { ok: false, error: "study desk is not enrolled", session: null, prompt: "", pillar };
  const result = updatePillar(pillar, {
    type: "start-socratic-session",
    request: { learnerId, lessonId }
  });
  if (!result.ok) return { ok: false, error: result.error, session: null, prompt: "", pillar };
  const lesson = pillar.state.courses[0].lessons.find(entry => entry.lessonId === lessonId);
  return {
    ok: true,
    error: "",
    session: result.session,
    prompt: lesson?.socraticPrompts?.[result.session.promptIndex] ?? "",
    pillar: result.pillar,
    now
  };
}

export function askStudyQuestion(pillar, session, now = 0) {
  const result = updatePillar(pillar, { type: "ask-socratic-question", session, now });
  if (!result.ok) return { ok: false, error: result.error, session, prompt: "", pillar };
  return { ok: true, error: "", session: result.session, prompt: result.turn.prompt, pillar: result.pillar };
}

export function offerStudyHint(pillar, session, now = 0) {
  const result = updatePillar(pillar, {
    type: "offer-socratic-hint",
    session,
    request: { hintPrompt: STUDY_HINT_PROMPT },
    now
  });
  if (!result.ok) return { ok: false, error: result.error, session, prompt: "", pillar };
  return { ok: true, error: "", session: result.session, prompt: result.turn.prompt, pillar: result.pillar };
}

export function advanceStudyPrompt(pillar, session) {
  const result = updatePillar(pillar, { type: "advance-socratic-prompt", session });
  if (!result.ok) return { ok: false, error: result.error, session, prompt: "", pillar };
  const lesson = pillar.state.courses[0]?.lessons.find(entry => entry.lessonId === result.session.lessonId);
  return {
    ok: true,
    error: "",
    session: result.session,
    prompt: result.session.status === "completed" ? "" : lesson?.socraticPrompts?.[result.session.promptIndex] ?? "",
    pillar: result.pillar
  };
}

export function completeStudyLesson(pillar, lessonId, now = 0) {
  const { courseId, learnerId } = firstIds(pillar);
  if (!courseId || !learnerId) return { ok: false, error: "study desk is not enrolled", pillar };
  const result = updatePillar(pillar, {
    type: "complete-lesson",
    request: { learnerId, courseId, lessonId },
    now
  });
  return result.ok ? { ok: true, error: "", pillar: result.pillar } : { ok: false, error: result.error, pillar };
}

export function createStudyProgress() {
  return { version: 1, completedLessonIds: [], lastLessonId: null };
}

export function recordCompletedLesson(progress, lessonId) {
  const base = progress && progress.version === 1 ? progress : createStudyProgress();
  const completedLessonIds = [...new Set([...(base.completedLessonIds ?? []), lessonId])].filter(id => typeof id === "string");
  return { version: 1, completedLessonIds, lastLessonId: lessonId };
}

export function loadStudyProgress(storage) {
  if (!storage || typeof storage.getItem !== "function") return { ok: false, error: "storage unavailable", progress: createStudyProgress() };
  try {
    const raw = storage.getItem(EDUCATION_PROGRESS_KEY);
    if (typeof raw !== "string" || raw === "") return { ok: false, error: "no saved progress", progress: createStudyProgress() };
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.completedLessonIds)) {
      return { ok: false, error: "saved progress is invalid", progress: createStudyProgress() };
    }
    return {
      ok: true,
      error: "",
      progress: {
        version: 1,
        completedLessonIds: parsed.completedLessonIds.filter(id => typeof id === "string"),
        lastLessonId: typeof parsed.lastLessonId === "string" ? parsed.lastLessonId : null
      }
    };
  } catch (error) {
    return { ok: false, error: error.message, progress: createStudyProgress() };
  }
}

export function saveStudyProgress(storage, progress) {
  if (!storage || typeof storage.setItem !== "function") return { ok: false, error: "storage unavailable" };
  try {
    const clean = {
      version: 1,
      completedLessonIds: [...new Set(progress?.completedLessonIds ?? [])].filter(id => typeof id === "string"),
      lastLessonId: typeof progress?.lastLessonId === "string" ? progress.lastLessonId : null
    };
    storage.setItem(EDUCATION_PROGRESS_KEY, JSON.stringify(clean));
    return { ok: true, error: "" };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

/** English presentation labels from the pillar's own locale adapter. */
export function describeStudyLocale(pillar) {
  const adapter = getEducationPillarLocale(pillar);
  return adapter ? { locale: adapter.locale, direction: adapter.direction } : null;
}

export function getEducationDomElements(root) {
  const byId = id => root.querySelector(`#${id}`);
  return {
    educationPanel: byId("education-panel"),
    educationClose: byId("education-close"),
    educationCourse: byId("education-course"),
    educationLessonList: byId("education-lesson-list"),
    educationRealm: byId("education-realm"),
    educationPrompt: byId("education-prompt"),
    educationStart: byId("education-start"),
    educationAsk: byId("education-ask"),
    educationHint: byId("education-hint"),
    educationNext: byId("education-next"),
    educationComplete: byId("education-complete"),
    educationTurns: byId("education-turns"),
    educationProgress: byId("education-progress"),
    educationStatus: byId("education-status")
  };
}

export function createEducationPanel({ dom, actions, getBrowserStorage }) {
  const elements = dom ?? {};
  let study = null;
  let session = null;
  let currentPrompt = "";
  let selectedLessonId = null;
  let progress = createStudyProgress();
  let returnFocus = null;
  let stamp = 0;
  const nextNow = () => (stamp += 1);
  const isOpen = () => Boolean(elements.educationPanel) && elements.educationPanel.hidden === false;

  function setStatus(message) {
    if (elements.educationStatus) elements.educationStatus.textContent = message;
  }

  function currentLesson() {
    return listStudyLessons(study?.pillar).find(lesson => lesson.lessonId === selectedLessonId) ?? null;
  }

  function render() {
    const lessons = listStudyLessons(study?.pillar);
    const lesson = currentLesson() ?? lessons[0] ?? null;
    if (lesson && !selectedLessonId) selectedLessonId = lesson.lessonId;
    const course = study?.pillar?.state?.courses?.[0] ?? null;
    if (elements.educationCourse) elements.educationCourse.textContent = course ? `${course.title} · ${study.pillar.state.campuses[0]?.name ?? "Local campus"}` : "Study desk";
    if (elements.educationRealm) elements.educationRealm.textContent = lesson ? lesson.realm.label : "No lesson selected";
    if (elements.educationPrompt) {
      const lessonIndex = lesson ? lessons.findIndex(entry => entry.lessonId === lesson.lessonId) : -1;
      elements.educationPrompt.textContent = session
        ? currentPrompt || getSessionPrompt()
        : lesson
          ? `Prompt 1 of ${lesson.promptCount}: ${STUDY_CURRICULUM[lessonIndex]?.socraticPrompts?.[0] ?? ""}`
          : "Choose a lesson to begin.";
    }
    if (elements.educationProgress) {
      elements.educationProgress.textContent = `${progress.completedLessonIds.length} of ${lessons.length} lesson(s) completed on this device.`;
    }
    if (elements.educationLessonList && typeof document !== "undefined") {
      const select = elements.educationLessonList;
      select.replaceChildren();
      lessons.forEach((entry, index) => {
        const option = document.createElement("option");
        option.value = entry.lessonId;
        option.textContent = `${index + 1}. ${entry.title} · ${entry.realm.realm}`;
        select.append(option);
      });
      if (selectedLessonId) select.value = selectedLessonId;
    }
  }

  function getSessionPrompt() {
    const lesson = currentLesson();
    if (!session) return "";
    if (session.status === "completed") return "This Socratic session is complete. Mark the lesson complete or pick another.";
    return lesson ? `Prompt ${session.promptIndex + 1} of ${lesson.promptCount}` : "";
  }

  function applyResult(result) {
    if (!result.ok) {
      setStatus(result.error);
      return false;
    }
    study = { ...study, pillar: result.pillar };
    if (result.session) session = result.session;
    if (result.prompt) {
      currentPrompt = result.prompt;
      if (elements.educationTurns) elements.educationTurns.textContent = result.prompt;
    }
    render();
    return true;
  }

  function isFocusableReturnTarget(el) {
    return Boolean(
      el &&
      typeof el.focus === "function" &&
      el.isConnected !== false &&
      el.hidden !== true &&
      el.offsetParent !== null &&
      (typeof el.closest !== "function" || !el.closest("[hidden]")) &&
      (typeof document === "undefined" || el !== document.body)
    );
  }

  function open({ returnFocus: explicitReturnFocus } = {}) {
    const capturedFocus = explicitReturnFocus ?? (typeof document !== "undefined" ? document.activeElement : null);
    if (!study) {
      const created = createEducationStudy({ now: nextNow() });
      study = created;
      if (!created.ok) setStatus(created.error);
    }
    const loaded = loadStudyProgress(getBrowserStorage?.());
    progress = loaded.progress;
    session = null;
    selectedLessonId = listStudyLessons(study.pillar)[0]?.lessonId ?? null;
    returnFocus = capturedFocus;
    render();
    if (elements.educationPanel) elements.educationPanel.hidden = false;
    elements.educationClose?.focus();
    return { ok: true, restored: loaded.ok };
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    elements.educationPanel.hidden = true;
    if (restoreFocus) {
      const target = isFocusableReturnTarget(returnFocus)
        ? returnFocus
        : isFocusableReturnTarget(elements.menuButton)
          ? elements.menuButton
          : null;
      target?.focus();
    }
    returnFocus = null;
  }

  function bindEvents() {
    elements.educationClose?.addEventListener("click", () => close());
    elements.educationLessonList?.addEventListener("change", event => {
      selectedLessonId = event.target.value;
      session = null;
      render();
    });
    elements.educationStart?.addEventListener("click", () => {
      if (!selectedLessonId) return;
      applyResult(startStudySession(study.pillar, selectedLessonId, nextNow()));
      setStatus("Socratic session started.");
    });
    elements.educationAsk?.addEventListener("click", () => {
      if (!session) return setStatus("Start a session first.");
      applyResult(askStudyQuestion(study.pillar, session, nextNow()));
    });
    elements.educationHint?.addEventListener("click", () => {
      if (!session) return setStatus("Start a session first.");
      applyResult(offerStudyHint(study.pillar, session, nextNow()));
    });
    elements.educationNext?.addEventListener("click", () => {
      if (!session) return setStatus("Start a session first.");
      applyResult(advanceStudyPrompt(study.pillar, session));
    });
    elements.educationComplete?.addEventListener("click", () => {
      if (!selectedLessonId) return;
      const result = completeStudyLesson(study.pillar, selectedLessonId, nextNow());
      if (!result.ok) return setStatus(result.error);
      study = { ...study, pillar: result.pillar };
      progress = recordCompletedLesson(progress, selectedLessonId);
      const saved = saveStudyProgress(getBrowserStorage?.(), progress);
      setStatus(saved.ok ? "Lesson recorded locally." : `Lesson recorded in memory only: ${saved.error}`);
      render();
    });
  }

  function dispose() {
    if (study?.pillar) {
      const disposed = disposePillar(study.pillar);
      if (disposed.ok) study = { ...study, pillar: disposed.pillar };
    }
    return { ok: true };
  }

  return {
    version: EDUCATION_PANEL_VERSION,
    open,
    close,
    render,
    bindEvents,
    dispose,
    isOpen,
    getStudy: () => study,
    getProgress: () => ({ ...progress, completedLessonIds: [...progress.completedLessonIds] })
  };
}
