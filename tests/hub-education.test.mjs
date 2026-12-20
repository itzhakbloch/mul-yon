import test from "node:test";
import assert from "node:assert/strict";

import {
  createSeedTours,
  validateTourCollection,
  createTourProgressState,
  startTour,
  advanceCheckpoint,
  getTourProgress,
  serializeTourProgress,
  parseTourProgress
} from "../public/src/hub/education-tours.js";

test("education tours: seed tours are valid and bilingual", () => {
  const tours = createSeedTours();
  assert.deepEqual(validateTourCollection(tours), []);
  assert.equal(tours.length, 4);
  const ids = tours.map((t) => t.id);
  assert.ok(ids.includes("brooklyn-waterfront-architecture"));
  assert.ok(ids.includes("harbor-marine-science"));
  assert.ok(ids.includes("orbital-mechanics-basics"));
  assert.ok(ids.includes("everyday-street-physics"));
  for (const t of tours) {
    assert.ok(t.titleHe && t.titleEn);
    assert.ok(t.summaryHe && t.summaryEn);
    for (const cp of t.checkpoints) {
      assert.ok(cp.titleHe && cp.titleEn);
      assert.ok(cp.promptHe && cp.promptEn);
    }
  }
});

test("education tours: progress state machine and quiz evaluation", () => {
  const tour = createSeedTours().find((t) => t.id === "orbital-mechanics-basics");
  let state = createTourProgressState();
  let res = startTour(state, tour.id);
  assert.equal(res.ok, true);
  state = res.state;
  assert.equal(getTourProgress(state, tour.id).started, true);

  // first checkpoint observe
  res = advanceCheckpoint(state, tour, "cp-1", null);
  assert.equal(res.ok, true);
  state = res.state;

  // quiz multiple choice correct
  res = advanceCheckpoint(state, tour, "cp-2", 0);
  assert.equal(res.ok, true);
  assert.equal(res.correct, true);
  state = res.state;
  assert.equal(getTourProgress(state, tour.id).score, 1);

  // observe
  res = advanceCheckpoint(state, tour, "cp-3", null);
  state = res.state;

  // numeric tolerance
  res = advanceCheckpoint(state, tour, "cp-4", 7.9);
  assert.equal(res.ok, true);
  assert.equal(res.correct, true);
  state = res.state;
  const progress = getTourProgress(state, tour.id);
  assert.equal(progress.completed, true);
  assert.equal(progress.score, 2);

  // wrong numeric
  let state2 = startTour(createTourProgressState(), tour.id).state;
  state2 = advanceCheckpoint(state2, tour, "cp-4", 2).state;
  // not completed (only advanced that checkpoint index) but answer wrong
  const p2 = getTourProgress(state2, tour.id);
  assert.equal(p2.answers["cp-4"].correct, false);
});

test("education tours: snapshot round-trip and PII-free validation", () => {
  const tour = createSeedTours()[0];
  let state = startTour(createTourProgressState(), tour.id).state;
  state = advanceCheckpoint(state, tour, "cp-1", null).state;
  const raw = serializeTourProgress(state);
  const parsed = parseTourProgress(raw);
  assert.deepEqual(parsed, state);
  assert.deepEqual(parseTourProgress(""), createTourProgressState());
  assert.deepEqual(parseTourProgress("not json"), createTourProgressState());

  // PII rejection
  const bad = { ...tour, email: "x@example.com" };
  const errors = validateTourCollection([bad]);
  assert.ok(errors.some((e) => e.includes("PII")));
});
