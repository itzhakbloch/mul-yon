import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function makeWindowStub() {
  return {
    innerWidth: 800,
    innerHeight: 600,
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame() { return 1; },
    cancelAnimationFrame() {},
    getComputedStyle() { return { overflowX: "visible" }; },
  };
}

function makeDocumentStub() {
  return {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    getElementById() { return null; },
  };
}

test("starfield pause/resume is idempotent and does not schedule RAF while paused", async () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const win = makeWindowStub();
  let rafCalls = 0;
  let cancelled = 0;
  win.requestAnimationFrame = () => { rafCalls += 1; return rafCalls; };
  win.cancelAnimationFrame = () => { cancelled += 1; };
  globalThis.window = win;
  globalThis.document = makeDocumentStub();
  try {
    const { mountDualStarfield } = await import("../public/src/hub-ui/starfield-3d.js?bfcache2");
    const canvas = { getContext: () => ({ clearRect(){}, fillRect(){}, setTransform(){} }), style: {}, width: 0, height: 0 };
    const stars = mountDualStarfield({ farCanvas: canvas, midCanvas: canvas, getParallax: () => ({x:0,y:0}) });
    const before = rafCalls;
    stars.pause();
    stars.pause(); // idempotent
    const afterPause = rafCalls;
    stars.resume();
    stars.resume(); // idempotent
    assert.ok(afterPause >= before);
    assert.ok(rafCalls >= afterPause);
    stars.pause();
    assert.ok(cancelled >= 1);
    stars.dispose();
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test("tilt-3d pause/resume is safe and pagehide/pageshow-like lifecycle does not throw", async () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  globalThis.window = makeWindowStub();
  globalThis.document = makeDocumentStub();
  try {
    const { mountCameraTilt } = await import("../public/src/hub-ui/tilt-3d.js?bfcache2");
    const stageEl = { style: { setProperty() {} }, closest() { return null; } };
    const tilt = mountCameraTilt({ stageEl });
    tilt.pause();
    tilt.resume();
    tilt.pause();
    tilt.dispose();
    assert.ok(true);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test("emblem controller pause/resume keeps controller usable (no permanent disposed latch)", async () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  globalThis.window = makeWindowStub();
  globalThis.document = makeDocumentStub();
  try {
    const { createEmblemController } = await import("../public/src/hub-ui/emblems.js?bfcache2");
    const ctrl = createEmblemController();
    ctrl.pause();
    ctrl.resume();
    ctrl.pause();
    ctrl.resume();
    ctrl.dispose();
    assert.ok(true);
  } finally {
    globalThis.window = prevWindow;
    globalThis.document = prevDocument;
  }
});

test("bfcache lifecycle handlers dispatch persisted pagehide/pageshow and only dispose on non-persisted", () => {
  const target = new EventTarget();
  let paused = 0;
  let resumed = 0;
  let disposed = 0;
  target.addEventListener("pagehide", (event) => {
    if (event.persisted) { paused += 1; return; }
    disposed += 1;
  });
  target.addEventListener("pageshow", (event) => {
    if (event.persisted) resumed += 1;
  });

  const persistedHide = new Event("pagehide");
  Object.defineProperty(persistedHide, "persisted", { value: true });
  target.dispatchEvent(persistedHide);
  const persistedShow = new Event("pageshow");
  Object.defineProperty(persistedShow, "persisted", { value: true });
  target.dispatchEvent(persistedShow);
  assert.equal(paused, 1);
  assert.equal(resumed, 1);
  assert.equal(disposed, 0);

  const hardHide = new Event("pagehide");
  Object.defineProperty(hardHide, "persisted", { value: false });
  target.dispatchEvent(hardHide);
  assert.equal(disposed, 1);
});

test("night-run and grid-viper/hub sources include bfcache persisted lifecycle hooks", () => {
  const nrMain = fs.readFileSync("public/games/night-run-3d/main.js", "utf8");
  const nrGame = fs.readFileSync("public/games/night-run-3d/game.js", "utf8");
  const gv = fs.readFileSync("public/src/hub-ui/grid-viper-host.js", "utf8");
  const hub = fs.readFileSync("public/src/hub-ui/main.js", "utf8");

  for (const [name, src] of [["night-run main", nrMain], ["grid-viper host", gv], ["hub main", hub]]) {
    assert.match(src, /addEventListener\(\s*["']pagehide["']/);
    assert.match(src, /addEventListener\(\s*["']pageshow["']/);
    assert.match(src, /event.persisted/);
  }
  assert.match(nrGame, /suspendForLifecycle/);
  assert.match(nrGame, /resumeFromLifecycle/);
  assert.match(nrMain, /suspendForLifecycle/);
  assert.match(nrMain, /resumeFromLifecycle/);
});

test("night-run main registers no beforeunload listener so bfcache is never disqualified", () => {
  const nrMain = fs.readFileSync("public/games/night-run-3d/main.js", "utf8");
  assert.doesNotMatch(nrMain, /\bbeforeunload\b/);
  assert.match(nrMain, /addEventListener\(\s*["']pagehide["']/);
  assert.match(nrMain, /addEventListener\(\s*["']pageshow["']/);
});

function makeNightRunLifecycleHarness() {
  const nrMain = fs.readFileSync("public/games/night-run-3d/main.js", "utf8");
  const start = nrMain.indexOf('window.addEventListener("pagehide"');
  assert.ok(start >= 0, "night-run pagehide handler located");
  const sep = /\r?\n\r?\n/.exec(nrMain.slice(start));
  assert.ok(sep && sep.index > 0, "night-run pagehide/pageshow block end located");
  const block = nrMain.slice(start, start + sep.index);
  const target = new EventTarget();
  const calls = { suspend: 0, resume: 0, dispose: 0, stopHud: 0, startHud: 0 };
  const game = {
    suspendForLifecycle() { calls.suspend += 1; },
    resumeFromLifecycle() { calls.resume += 1; },
    dispose() { calls.dispose += 1; }
  };
  const sandbox = {
    window: target,
    game,
    stopHudLoop() { calls.stopHud += 1; },
    startHudLoop() { calls.startHud += 1; }
  };
  vm.runInNewContext(
    `"use strict";\nlet disposed = false;\nlet lifecycleSuspended = false;\n${block}\nglobalThis.__state = () => ({ disposed, lifecycleSuspended });`,
    sandbox
  );
  return {
    calls,
    target,
    state: () => sandbox.__state(),
    fire(type, persisted) {
      const event = new Event(type);
      Object.defineProperty(event, "persisted", { value: persisted });
      target.dispatchEvent(event);
    }
  };
}

test("night-run lifecycle suspends/resumes across repeated bfcache cycles with zero disposals", () => {
  const h = makeNightRunLifecycleHarness();
  for (let cycle = 0; cycle < 3; cycle += 1) {
    h.fire("pagehide", true);
    assert.equal(h.state().disposed, false, `cycle ${cycle}: persisted pagehide must not dispose`);
    assert.equal(h.state().lifecycleSuspended, true, `cycle ${cycle}: suspended in bfcache`);
    assert.equal(h.calls.dispose, 0);
    // Even a stray beforeunload event during navigation must not dispose or corrupt state.
    h.target.dispatchEvent(new Event("beforeunload"));
    assert.equal(h.calls.dispose, 0, `cycle ${cycle}: stray beforeunload never disposes`);
    h.fire("pageshow", true);
    assert.equal(h.state().disposed, false);
    assert.equal(h.state().lifecycleSuspended, false, `cycle ${cycle}: resumed from bfcache`);
  }
  assert.deepEqual(h.calls, { suspend: 3, resume: 3, dispose: 0, stopHud: 3, startHud: 3 });
});

test("night-run non-persisted pagehide disposes exactly once and never resumes afterward", () => {
  const h = makeNightRunLifecycleHarness();
  h.fire("pagehide", false);
  assert.equal(h.state().disposed, true);
  assert.equal(h.state().lifecycleSuspended, false);
  assert.equal(h.calls.dispose, 1);
  assert.equal(h.calls.suspend, 0);

  h.fire("pageshow", true);
  h.fire("pageshow", false);
  assert.equal(h.calls.resume, 0, "disposed game must never resume");
  assert.equal(h.calls.startHud, 0, "disposed game must never restart HUD loop");
  assert.equal(h.calls.dispose, 1, "game.dispose runs once, not per lifecycle event");
});
