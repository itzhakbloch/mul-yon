import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  SPLASH_FAILSAFE_MS,
  SPLASH_STAGES,
  createSplashProgress,
  mountSplashScreen
} from "../public/src/core/app/splash-screen.js";

const repoFile = relative => readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

function createFakeTimers() {
  let nextHandle = 1;
  const pending = new Map();
  const cancelled = [];
  return {
    cancelled,
    schedule(callback, delay) {
      const handle = nextHandle++;
      pending.set(handle, { callback, delay });
      return handle;
    },
    cancel(handle) {
      cancelled.push(handle);
      pending.delete(handle);
    },
    fire(handle) {
      const entry = pending.get(handle);
      pending.delete(handle);
      entry?.callback();
    },
    pendingCount: () => pending.size
  };
}

// ---- Stage machine ----

test("splash stages climb monotonically to 100 and keep the boot copy", () => {
  assert.ok(SPLASH_STAGES.length >= 5);
  const ids = SPLASH_STAGES.map(stage => stage.id);
  assert.equal(new Set(ids).size, ids.length, "stage ids are unique");
  let previous = -1;
  for (const stage of SPLASH_STAGES) {
    assert.ok(stage.progress >= previous, `${stage.id} must not regress`);
    assert.ok(stage.progress >= 0 && stage.progress <= 100);
    previous = stage.progress;
  }
  assert.equal(SPLASH_STAGES[0].label, "Initializing engine...");
  assert.equal(SPLASH_STAGES[SPLASH_STAGES.length - 1].label, "Ready");
  assert.ok(ids.includes("street") && ids.includes("dusk") && ids.includes("details"));
  assert.equal(SPLASH_FAILSAFE_MS, 9000);
});

test("progress is monotonic, clamped, and updates the status label", () => {
  const splash = createSplashProgress({ failsafeMs: 0 });
  assert.deepEqual(splash.getSnapshot(), {
    stageId: "boot",
    label: "Initializing engine...",
    progress: 6,
    dismissed: false,
    expired: false
  });

  const street = splash.setStage("street");
  assert.equal(street.stageId, "street");
  assert.equal(street.label, "Building Brooklyn street...");
  assert.equal(street.progress, 38);

  const dusk = splash.setStage("dusk");
  assert.equal(dusk.progress, 62);

  assert.equal(splash.setStage("world"), null, "an earlier stage never moves the bar backwards");
  assert.equal(splash.getSnapshot().stageId, "dusk");
  assert.equal(splash.getSnapshot().progress, 62);
  assert.equal(splash.setStage("unknown-stage"), null);
});

test("out-of-range stage values clamp to 0..100", () => {
  const splash = createSplashProgress({
    failsafeMs: 0,
    stages: [
      { id: "boot", label: "Boot", progress: -50 },
      { id: "mid", label: "Mid", progress: 140 },
      { id: "ready", label: "Ready", progress: 100 }
    ]
  });
  assert.equal(splash.getSnapshot().progress, 0);
  assert.equal(splash.setStage("mid").progress, 100);
  assert.equal(splash.setStage("ready"), null, "equal progress is a no-op");
});

// ---- Dismissal ----

test("dismiss is idempotent and reports one reason", () => {
  const calls = [];
  const splash = createSplashProgress({ failsafeMs: 0, onDismiss: snapshot => calls.push(snapshot) });
  assert.equal(splash.dismiss("manual"), true);
  assert.equal(splash.dismiss("manual"), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].reason, "manual");
  assert.equal(calls[0].dismissed, true);
  assert.equal(splash.setStage("street"), null, "dismissed splashes ignore late stages");
});

test("the failsafe timer dismisses the splash at 100% even if boot stalls", () => {
  const timers = createFakeTimers();
  const calls = [];
  const splash = createSplashProgress({
    failsafeMs: 9000,
    schedule: timers.schedule,
    cancel: timers.cancel,
    onDismiss: snapshot => calls.push(snapshot)
  });
  assert.equal(timers.pendingCount(), 1);
  timers.fire(1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].reason, "failsafe");
  assert.equal(calls[0].progress, 100);
  assert.equal(calls[0].expired, true);
  assert.equal(splash.getSnapshot().stageId, "ready");
  assert.equal(timers.pendingCount(), 0);
});

test("reaching ready clears the failsafe timer before it can fire", () => {
  const timers = createFakeTimers();
  const calls = [];
  const splash = createSplashProgress({
    failsafeMs: 9000,
    schedule: timers.schedule,
    cancel: timers.cancel,
    onDismiss: snapshot => calls.push(snapshot)
  });
  assert.equal(splash.ready(), true);
  assert.deepEqual(timers.cancelled, [1]);
  assert.equal(timers.pendingCount(), 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].reason, "ready");
  assert.equal(calls[0].progress, 100);
  assert.equal(splash.getSnapshot().expired, false);
  assert.equal(splash.ready(), false, "ready after dismissal is a no-op");
});

test("dispose clears the timer without dismissing", () => {
  const timers = createFakeTimers();
  const calls = [];
  const splash = createSplashProgress({
    failsafeMs: 9000,
    schedule: timers.schedule,
    cancel: timers.cancel,
    onDismiss: snapshot => calls.push(snapshot)
  });
  splash.dispose();
  assert.deepEqual(timers.cancelled, [1]);
  assert.equal(calls.length, 0);
  assert.equal(splash.getSnapshot().dismissed, false);
});

// ---- DOM adapter ----

test("mountSplashScreen degrades to an inert controller without a DOM", () => {
  const splash = mountSplashScreen();
  assert.equal(splash.isSupported, false);
  assert.equal(splash.setStage("street"), null);
  assert.equal(splash.ready(), false);
  assert.equal(splash.dismiss("manual"), false);
  assert.doesNotThrow(() => splash.dispose());
  assert.equal(splash.getSnapshot().dismissed, true);

  const hollowDocument = mountSplashScreen({ documentRef: { getElementById: () => null } });
  assert.equal(hollowDocument.isSupported, false);
});

// ---- Static markup and style guards ----

test("brooklyn.html ships the splash markup with relative-only resources", () => {
  const html = repoFile("public/brooklyn.html");
  const start = html.indexOf('<div class="splash-screen"');
  const end = html.indexOf('<main class="world-shell"');
  assert.notEqual(start, -1, "splash markup must exist");
  assert.ok(end > start, "splash must sit before the world shell");
  const splashMarkup = html.slice(start, end);

  for (const id of ["splash-screen", "splash-stars", "splash-progress", "splash-progress-fill", "splash-status", "splash-percent"]) {
    assert.match(splashMarkup, new RegExp(`id="${id}"`), id);
  }
  assert.match(splashMarkup, /role="progressbar"/);
  assert.match(splashMarkup, /aria-live="polite"/);

  assert.doesNotMatch(splashMarkup, /https?:\/\//i, "no external URLs in the splash");
  assert.doesNotMatch(splashMarkup, /innerHTML|<script|<img|<video|<audio|<iframe/i);
  assert.match(html, /<link rel="stylesheet" href="\.\/splash\.css">/);

  // M35: 3D drone-orbit splash host + clean static fallback (no yellow trace strokes).
  assert.match(splashMarkup, /id="splash-3d-host"/);
  assert.match(splashMarkup, /class="splash-mark splash-mark-fallback"/);
  assert.match(splashMarkup, /class="splash-mark-buildings"/);
  assert.match(splashMarkup, /class="splash-mark-portal"/);
  assert.match(splashMarkup, /class="splash-planet"/);
  assert.match(splashMarkup, />MUL-YON</);
  assert.doesNotMatch(splashMarkup, /splash-mark-trace|splash-trace--/);
  assert.doesNotMatch(splashMarkup, /splash-logo-sheen|splash-logo-halo|splash-glow--portal|splash-glow--horizon/);
});

test("splash.css stays local, compositor-friendly, and reduced-motion aware", () => {
  const css = repoFile("public/splash.css");
  assert.doesNotMatch(css, /https?:\/\//i);
  assert.doesNotMatch(css, /@import/);
  assert.doesNotMatch(css, /backdrop-filter/);
  assert.doesNotMatch(css, /splash-logo-sheen|splash-logo-halo|splash-glow--portal|splash-glow--horizon/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.splash-3d-host/);
  assert.match(css, /\.splash-3d-host\.is-active/);
  assert.match(css, /\.splash-mark-fallback/);
  assert.match(css, /\.splash-screen\.is-leaving\s*\{[^}]*opacity:\s*0[^}]*pointer-events:\s*none/);

  const keyframes = [];
  const opener = /@keyframes\s+([\w-]+)\s*\{/g;
  let match;
  while ((match = opener.exec(css))) {
    let depth = 1;
    let cursor = opener.lastIndex;
    while (cursor < css.length && depth > 0) {
      if (css[cursor] === "{") depth += 1;
      else if (css[cursor] === "}") depth -= 1;
      cursor += 1;
    }
    keyframes.push({ name: match[1], body: css.slice(opener.lastIndex, cursor - 1) });
  }
  assert.ok(keyframes.length >= 6, `expected several keyframes, found ${keyframes.length}`);
  for (const frame of keyframes) {
    assert.doesNotMatch(
      frame.body,
      /(?:^|[;{]\s*)(?:width|height|top|left|right|bottom|margin|padding|filter|box-shadow)\s*:/m,
      `${frame.name} must only animate transform and opacity`
    );
  }
});

test("splash-screen.js is deterministic, star-rich, and free of innerHTML", () => {
  const source = repoFile("public/src/core/app/splash-screen.js");
  assert.doesNotMatch(source, /innerHTML|outerHTML|document\.write/);
  assert.doesNotMatch(source, /Math\.random/);
  assert.doesNotMatch(source, /fetch\s*\(/);
  assert.match(source, /createElementNS/, "SVG sparkles are built without innerHTML");
  const m = /SPLASH_STAR_COUNT\s*=\s*(\d+)/.exec(source);
  assert.ok(m && Number(m[1]) >= 250, `expected >= 250 stars, got ${m?.[1]}`);
});

test("splash-3d computeSplashCameraDistance keeps logo unclipped on narrow portrait mobile and unchanged on desktop", async () => {
  const { computeSplashCameraDistance } = await import("../public/src/core/app/splash-3d.js");
  const tanHalfV = Math.tan((36 * Math.PI) / 360);

  // Desktop 1280x720 stays at baseDistance (6.9).
  assert.equal(computeSplashCameraDistance(6.9, 16 / 9, 3.15, 1.85, 36, 1.14), 6.9);

  // Portrait mobile (390x844 and 412x915) pulls back cleanly with safe side margins.
  for (const aspect of [371 / 641, 391 / 695]) {
    const dist = computeSplashCameraDistance(6.9, aspect, 3.15, 1.85, 36, 1.14);
    assert.ok(dist > 15, `expected pulled-back distance for aspect ${aspect}, got ${dist}`);
    const visibleHalfW = dist * tanHalfV * aspect;
    assert.ok(visibleHalfW >= 3.15 * 1.12, `visible half-width ${visibleHalfW} must fit logo + ring`);
  }
});
