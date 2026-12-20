import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  EDUCATION_PROGRESS_KEY,
  STUDY_HINT_PROMPT,
  advanceStudyPrompt,
  askStudyQuestion,
  completeStudyLesson,
  createEducationPanel,
  createEducationStudy,
  createStudyProgress,
  describeStudyLocale,
  describeStudyRealm,
  listStudyLessons,
  loadStudyProgress,
  offerStudyHint,
  recordCompletedLesson,
  saveStudyProgress,
  startStudySession
} from "../public/src/app/education-panel.js";

function makeStorage() {
  const map = new Map();
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value)
  };
}

function makeElement(id) {
  const listeners = new Map();
  return {
    id,
    hidden: false,
    textContent: "",
    value: "",
    focused: false,
    isConnected: true,
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    dispatch(type, event = {}) {
      listeners.get(type)?.(event);
    },
    focus() {
      this.focused = true;
    }
  };
}

test("the study desk seeds the real education pillar with realm-labeled lessons", () => {
  const study = createEducationStudy({ now: 1 });
  assert.equal(study.ok, true, study.error);
  assert.equal(study.pillar.id, "education");
  assert.equal(study.pillar.status, "ready");
  assert.equal(study.campusId, "campus-0001");
  assert.equal(study.courseId, "course-0001");
  assert.equal(study.learnerId, "learner-0001");
  const lessons = listStudyLessons(study.pillar);
  assert.equal(lessons.length, 3);
  assert.deepEqual(lessons.map(lesson => lesson.realm.realm), ["era", "real-world", "fiction"]);
  assert.deepEqual(lessons.map(lesson => lesson.realm.realityLabel), ["reconstruction", "documented", "imagined"]);
  assert.deepEqual(describeStudyRealm(3), describeStudyRealm(0));
  assert.deepEqual(describeStudyLocale(study.pillar), { locale: "en", direction: "ltr" });
  assert.deepEqual(listStudyLessons(null), []);
});

test("Socratic sessions step through ask, hint, advance, and lesson completion", () => {
  const study = createEducationStudy({ now: 1 });
  const lessonId = listStudyLessons(study.pillar)[0].lessonId;
  let pillar = study.pillar;

  const started = startStudySession(pillar, lessonId, 2);
  assert.equal(started.ok, true, started.error);
  assert.equal(started.session.lessonId, lessonId);
  assert.match(started.prompt, /1984/);
  pillar = started.pillar;

  const asked = askStudyQuestion(pillar, started.session, 3);
  assert.equal(asked.ok, true, asked.error);
  assert.match(asked.prompt, /stoop/);
  assert.equal(asked.session.questionAsked, true);
  pillar = asked.pillar;

  const hinted = offerStudyHint(pillar, asked.session, 4);
  assert.equal(hinted.ok, true, hinted.error);
  assert.equal(hinted.prompt, STUDY_HINT_PROMPT);
  pillar = hinted.pillar;

  const advanced = advanceStudyPrompt(pillar, hinted.session);
  assert.equal(advanced.ok, true, advanced.error);
  assert.equal(advanced.session.promptIndex, 1);
  assert.equal(advanced.session.hintLevel, 0);
  pillar = advanced.pillar;

  const completed = completeStudyLesson(pillar, lessonId, 5);
  assert.equal(completed.ok, true, completed.error);
  assert.equal(completed.pillar.state.learners[0].enrollments[0].completedLessonIds.includes(lessonId), true);

  assert.equal(startStudySession(pillar, "lesson-9999-01", 6).ok, false);
  assert.equal(startStudySession({ state: {} }, lessonId, 6).ok, false);
});

test("study progress is deduplicated, versioned, and storage-safe", () => {
  let progress = createStudyProgress();
  assert.deepEqual(progress, { version: 1, completedLessonIds: [], lastLessonId: null });
  progress = recordCompletedLesson(progress, "lesson-0001-01");
  progress = recordCompletedLesson(progress, "lesson-0001-01");
  progress = recordCompletedLesson(progress, "lesson-0001-02");
  assert.deepEqual(progress.completedLessonIds, ["lesson-0001-01", "lesson-0001-02"]);
  assert.equal(progress.lastLessonId, "lesson-0001-02");

  const storage = makeStorage();
  assert.equal(saveStudyProgress(storage, progress).ok, true);
  assert.equal(storage.map.has(EDUCATION_PROGRESS_KEY), true);
  assert.deepEqual(loadStudyProgress(storage).progress, progress);

  storage.setItem(EDUCATION_PROGRESS_KEY, "{broken");
  const corrupted = loadStudyProgress(storage);
  assert.equal(corrupted.ok, false);
  assert.deepEqual(corrupted.progress, createStudyProgress());
  storage.setItem(EDUCATION_PROGRESS_KEY, JSON.stringify({ version: 2, completedLessonIds: [] }));
  assert.equal(loadStudyProgress(storage).ok, false);
  assert.equal(loadStudyProgress(null).ok, false);
  assert.equal(saveStudyProgress(null, progress).ok, false);
});

test("index.html ships one accessible English-chrome study dialog", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const panel = html.match(/<section class="education-panel"[\s\S]*?<\/section>/);
  assert.ok(panel, "education panel section must exist");
  const markup = panel[0];
  assert.match(markup, /id="education-panel"/);
  assert.match(markup, /role="dialog"/);
  assert.match(markup, /aria-modal="true"/);
  assert.match(markup, /aria-labelledby="education-title"/);
  assert.match(markup, /\bhidden\b/);
  for (const id of ["education-close", "education-course", "education-lesson-list", "education-realm", "education-prompt", "education-start", "education-ask", "education-hint", "education-next", "education-complete", "education-turns", "education-progress", "education-status"]) {
    assert.equal(html.split(`id="${id}"`).length, 2, `${id} must be unique`);
  }
  assert.match(markup, /Start session/);
  assert.match(markup, /Mark lesson complete/);
  assert.doesNotMatch(html, /\/media\//);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  const source = readFileSync(new URL("../public/src/app/education-panel.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /innerHTML/);
});

test("the study desk controller opens, restores progress, and closes with focus return", () => {
  const dom = {
    educationPanel: makeElement("education-panel"),
    educationClose: makeElement("education-close"),
    educationCourse: makeElement("education-course"),
    educationLessonList: makeElement("education-lesson-list"),
    educationRealm: makeElement("education-realm"),
    educationPrompt: makeElement("education-prompt"),
    educationStart: makeElement("education-start"),
    educationAsk: makeElement("education-ask"),
    educationHint: makeElement("education-hint"),
    educationNext: makeElement("education-next"),
    educationComplete: makeElement("education-complete"),
    educationTurns: makeElement("education-turns"),
    educationProgress: makeElement("education-progress"),
    educationStatus: makeElement("education-status")
  };
  dom.educationPanel.hidden = true;
  const storage = makeStorage();
  saveStudyProgress(storage, recordCompletedLesson(createStudyProgress(), "lesson-0001-02"));
  const panel = createEducationPanel({ dom, actions: {}, getBrowserStorage: () => storage });
  assert.equal(panel.isOpen(), false);
  const opened = panel.open();
  assert.equal(opened.ok, true);
  assert.equal(opened.restored, true);
  assert.equal(panel.isOpen(), true);
  assert.equal(dom.educationClose.focused, true);
  assert.equal(panel.getProgress().completedLessonIds.length, 1);
  assert.match(dom.educationProgress.textContent, /1 of 3 lesson/);
  assert.match(dom.educationRealm.textContent, /Era reconstruction/);
  panel.close();
  assert.equal(panel.isOpen(), false);
  assert.equal(panel.dispose().ok, true);
});
