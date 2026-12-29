import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  listHubGameCards,
  getGamePreviewSpec,
  resolveGamePreviewSpec,
  validateGamePreviewRegistry,
  buildGameFilterChips,
  filterGamesByChip,
  paintGamePreview,
  createGamePreview,
  setPreviewActive,
  isPreviewActive,
  resolvePreviewDpr,
  attachGamePreviewHover
} from "../public/src/hub-ui/game-previews.js";

const root = process.cwd();

const EXPECTED_IDS = [
  "grid-viper",
  "neon-alley",
  "court-rally",
  "signal-bastion",
  "harbor-tiles",
  "neon-brick-breaker-3d",
  "sky-hopper-3d",
  "stack-spire-3d",
  "orbit-blaster-3d",
  "pinball-pop-3d",
  "simon-totem-3d",
  "night-run-3d"
];

const REMOVED_IDS = ["viper-grid-3d", "maze-runner-3d", "tile-match-cube-3d", "kart-drift-trial-3d"];

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function fakeCtx() {
  return new Proxy({}, {
    get(target, prop) {
      if (prop === "calls") return target.calls;
      return function noop() {};
    },
    set() {
      return true;
    }
  });
}

test("game preview registry: exactly the 12 kept hub games", () => {
  const report = validateGamePreviewRegistry();
  assert.equal(report.ok, true);
  assert.deepEqual(report.ids, EXPECTED_IDS);
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.unknown, []);
  assert.equal(listHubGameCards().length, 12);
  for (const id of REMOVED_IDS) {
    assert.equal(getGamePreviewSpec(id), null, `removed game must not resolve: ${id}`);
  }
});

test("game preview specs: one per kept id with draw, mode, hook and href", () => {
  for (const id of EXPECTED_IDS) {
    const spec = getGamePreviewSpec(id);
    assert.ok(spec, `missing spec for ${id}`);
    assert.equal(spec.id, id);
    assert.equal(typeof spec.draw, "function", `spec ${id} needs a draw function`);
    assert.ok(spec.hook && spec.hook.length > 0, `spec ${id} needs a 1-line hook`);
    assert.doesNotMatch(spec.hook, /\bdeterministic\b/i, `spec ${id} hook should be player-facing`);
    const wordCount = spec.hook.trim().split(/\s+/).length;
    assert.ok(wordCount >= 3 && wordCount <= 5, `spec ${id} hook should be 3-5 words (got ${wordCount}: "${spec.hook}")`);
    assert.ok(["2D", "3D"].includes(spec.mode));
    if (spec.mode === "3D") assert.ok(spec.href && spec.href.startsWith("./games/"));
    if (spec.mode === "2D") assert.ok(spec.href && spec.href.startsWith("./games/"));
  }
  const unknown = resolveGamePreviewSpec("not-a-real-game");
  assert.ok(unknown, "unknown id must fall back to a clean placeholder spec");
  assert.equal(typeof unknown.draw, "function");
  assert.equal(getGamePreviewSpec("not-a-real-game"), null);
});

test("night-run-3d is the hero card; others are not", () => {
  for (const card of listHubGameCards()) {
    assert.equal(card.isHero, card.id === "night-run-3d");
  }
});

test("filter chips: All=12, 3D=7, 2D Arcade=5, Action=8, Puzzle=3, Racing=1", () => {
  const chips = buildGameFilterChips(listHubGameCards());
  assert.deepEqual(chips.map((c) => c.id), ["All", "3D", "2D Arcade", "Action", "Puzzle", "Racing"]);
  assert.deepEqual(chips.map((c) => c.count), [12, 7, 5, 8, 3, 1]);
  const all = filterGamesByChip(listHubGameCards(), "All");
  assert.equal(all.length, 12);
  const threeD = filterGamesByChip(listHubGameCards(), "3D");
  assert.equal(threeD.length, 7);
  assert.ok(threeD.every((g) => g.kind === "3d"));
  const twoD = filterGamesByChip(listHubGameCards(), "2D Arcade");
  assert.equal(twoD.length, 5);
  assert.ok(twoD.every((g) => g.kind === "2d"));
  const action = filterGamesByChip(listHubGameCards(), "Action");
  assert.deepEqual(action.map((g) => g.id), [
    "grid-viper",
    "neon-alley",
    "court-rally",
    "signal-bastion",
    "neon-brick-breaker-3d",
    "sky-hopper-3d",
    "orbit-blaster-3d",
    "pinball-pop-3d"
  ]);
  const puzzle = filterGamesByChip(listHubGameCards(), "Puzzle");
  assert.deepEqual(puzzle.map((g) => g.id), ["harbor-tiles", "stack-spire-3d", "simon-totem-3d"]);
  const racing = filterGamesByChip(listHubGameCards(), "Racing");
  assert.deepEqual(racing.map((g) => g.id), ["night-run-3d"]);
  assert.equal(racing.some((g) => g.id === "court-rally"), false);
});

test("paintGamePreview renders a static frame for every kept game without throwing", () => {
  const cards = listHubGameCards();
  for (const card of cards) {
    const spec = getGamePreviewSpec(card.id);
    const ctx = fakeCtx();
    paintGamePreview(ctx, spec, 0, { width: 320, height: 180 });
    paintGamePreview(ctx, spec, 1.5, { width: 320, height: 180 });
  }
  const fallback = resolveGamePreviewSpec("not-a-real-game");
  const ctx = fakeCtx();
  paintGamePreview(ctx, fallback, 0, { width: 320, height: 180 });
});

test("createGamePreview mounts a static frame at device pixel ratio 1 in Node", () => {
  const canvas = {
    clientWidth: 200,
    clientHeight: 100,
    width: 0,
    height: 0,
    getContext: () => fakeCtx(),
    getBoundingClientRect: () => ({ width: 200, height: 100 })
  };
  const preview = createGamePreview(canvas, "grid-viper");
  assert.ok(preview, "preview should mount");
  assert.equal(canvas.width, 200);
  assert.equal(canvas.height, 100);
  assert.equal(preview.dpr, 1);
  assert.equal(preview.spec.id, "grid-viper");
  assert.equal(createGamePreview(null, "grid-viper"), null);
});

test("createGamePreview re-measures via ResizeObserver and disconnects on dispose", () => {
  const savedRO = globalThis.ResizeObserver;
  let observeCallback = null;
  let observedNode = null;
  let disconnected = false;
  globalThis.ResizeObserver = class MockResizeObserver {
    constructor(cb) { observeCallback = cb; }
    observe(node) { observedNode = node; }
    disconnect() { disconnected = true; }
  };
  try {
    const canvas = {
      clientWidth: 200,
      clientHeight: 112,
      width: 0,
      height: 0,
      getContext: () => fakeCtx(),
      getBoundingClientRect: () => ({ width: 200, height: 112 })
    };
    const preview = createGamePreview(canvas, "night-run-3d");
    assert.ok(preview);
    assert.equal(observedNode, canvas);
    assert.equal(canvas.width, 200);
    assert.equal(canvas.height, 112);
    observeCallback([{ contentRect: { width: 480, height: 270 } }]);
    assert.equal(canvas.width, 480);
    assert.equal(canvas.height, 270);
    assert.deepEqual(preview.size, { width: 480, height: 270 });
    preview.dispose();
    assert.equal(disconnected, true);
  } finally {
    if (savedRO === undefined) delete globalThis.ResizeObserver;
    else globalThis.ResizeObserver = savedRO;
  }
});

test("hover wiring: enter activates the preview, leave clears it", () => {
  const handlers = {};
  const card = {
    addEventListener(type, fn) {
      if (!handlers[type]) handlers[type] = [];
      handlers[type].push(fn);
    }
  };
  const canvas = {
    clientWidth: 200,
    clientHeight: 100,
    width: 0,
    height: 0,
    getContext: () => fakeCtx(),
    getBoundingClientRect: () => ({ width: 200, height: 100 })
  };
  const preview = createGamePreview(canvas, "grid-viper");
  assert.ok(preview);
  attachGamePreviewHover(card, preview);
  assert.equal(isPreviewActive(), false);
  handlers.mouseenter[0]();
  assert.equal(isPreviewActive(), true);
  handlers.mouseleave[0]();
  assert.equal(isPreviewActive(), false);
  setPreviewActive(null);
});

test("game-previews.js source has zero forbidden tokens", () => {
  const src = read("public/src/hub-ui/game-previews.js");
  assert.doesNotMatch(src, /\binnerHTML\b/);
  assert.doesNotMatch(src, /https?:\/\//i);
  assert.doesNotMatch(src, /shadowBlur/);
  assert.doesNotMatch(src, /WebGL/);
  assert.doesNotMatch(src, /backdrop-filter/);
  assert.doesNotMatch(src, /createElement/);
  assert.doesNotMatch(src, /Math\.random/);
  assert.doesNotMatch(src, /Date\.now/);
  assert.doesNotMatch(src, /performance\.now/);
  assert.doesNotMatch(src, /\bevent\.hidden\b/, "must use document.hidden, not event.hidden");
});

test("hub UI sources (main.js, launcher.css, launcher.html) have zero forbidden tokens", () => {
  const strip = (text) => text
    .replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, "")
    .replace(/http:\/\/www\.w3\.org\/2000\/svg/g, "SVG_NS")
    .replace(/http:\/\/www\.w3\.org\/1999\/xlink/g, "XLINK_NS")
    .replace(/http:\/\/www\.w3\.org\//g, "W3_NS_");
  const files = [
    "public/src/hub-ui/main.js",
    "public/launcher.css",
    "public/launcher.html"
  ];
  for (const rel of files) {
    const src = strip(read(rel));
    assert.doesNotMatch(src, /\binnerHTML\b/, `${rel} must not use innerHTML`);
    assert.doesNotMatch(src, /https?:\/\//i, `${rel} must not contain external URLs`);
    assert.doesNotMatch(src, /shadowBlur/, `${rel} must not use shadowBlur`);
    assert.doesNotMatch(src, /WebGL/, `${rel} must not use WebGL`);
    assert.doesNotMatch(src, /backdrop-filter/, `${rel} must not use backdrop-filter`);
  }
});

test("resolvePreviewDpr: Node default is 1; reduced motion forces 1; coarse pointer forces 1.5", () => {
  assert.equal(resolvePreviewDpr(), 1);
  const savedWindow = globalThis.window;
  globalThis.window = {
    matchMedia: (query) => ({ matches: query.includes("reduce") })
  };
  try {
    assert.equal(resolvePreviewDpr(), 1, "prefers-reduced-motion must force DPR 1");
  } finally {
    if (savedWindow === undefined) delete globalThis.window;
    else globalThis.window = savedWindow;
  }
  globalThis.window = {
    matchMedia: (query) => ({ matches: query.includes("pointer: coarse") }),
    devicePixelRatio: 3
  };
  try {
    assert.equal(resolvePreviewDpr(), 1.5, "coarse pointer must force DPR 1.5");
  } finally {
    if (savedWindow === undefined) delete globalThis.window;
    else globalThis.window = savedWindow;
  }
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
    devicePixelRatio: 3
  };
  try {
    assert.equal(resolvePreviewDpr(), 2, "desktop DPR is capped at 2");
  } finally {
    if (savedWindow === undefined) delete globalThis.window;
    else globalThis.window = savedWindow;
  }
});
