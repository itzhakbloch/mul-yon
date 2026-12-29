import assert from "node:assert/strict";
import test from "node:test";

import {
  createEmblemController,
  parseEmblemManifest,
  MOBILE_ACTIVE_SHEET_LIMIT,
  MOBILE_EMBLEM_VISIBILITY_THRESHOLD
} from "../public/src/hub-ui/emblems.js";

const MOCKED_GLOBALS = ["window", "document", "Image", "IntersectionObserver"];

function installEnv(t, { coarse = true, reducedMotion = false } = {}) {
  const originals = {};
  for (const key of MOCKED_GLOBALS) {
    originals[key] = Object.getOwnPropertyDescriptor(globalThis, key);
  }

  const state = { hidden: false, coarse, reducedMotion };
  const images = [];
  const observers = [];
  const docListeners = new Map();
  const winListeners = new Map();
  const rafMap = new Map();
  let rafSeq = 0;

  const addListener = (map, type, fn) => {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  };
  const removeListener = (map, type, fn) => {
    if (map.has(type)) map.get(type).delete(fn);
  };
  const dispatch = (map, type, event) => {
    const set = map.get(type);
    if (!set) return;
    for (const fn of [...set]) fn(event);
  };

  const matchMedia = (query) => ({
    get matches() {
      if (query.includes("prefers-reduced-motion")) return state.reducedMotion;
      if (query.includes("pointer: coarse")) return state.coarse;
      return false;
    },
    addEventListener() {},
    removeEventListener() {}
  });

  class FakeIntersectionObserver {
    constructor(callback, options = {}) {
      this.callback = callback;
      this.options = options;
      this.observed = new Set();
      observers.push(this);
    }
    observe(target) {
      this.observed.add(target);
    }
    unobserve(target) {
      this.observed.delete(target);
    }
    disconnect() {
      this.observed.clear();
    }
    trigger(entries) {
      this.callback(entries, this);
    }
  }

  class FakeImage {
    constructor() {
      this.onload = null;
      this.onerror = null;
      this.decoding = "";
      this._src = "";
      images.push(this);
    }
    set src(value) {
      this._src = value;
    }
    get src() {
      return this._src;
    }
  }

  const windowObject = {
    matchMedia,
    addEventListener: (type, fn) => addListener(winListeners, type, fn),
    removeEventListener: (type, fn) => removeListener(winListeners, type, fn),
    requestAnimationFrame: (fn) => {
      rafSeq += 1;
      rafMap.set(rafSeq, fn);
      return rafSeq;
    },
    cancelAnimationFrame: (id) => {
      rafMap.delete(id);
    }
  };
  windowObject.IntersectionObserver = FakeIntersectionObserver;

  const documentObject = {
    get hidden() {
      return state.hidden;
    },
    addEventListener: (type, fn) => addListener(docListeners, type, fn),
    removeEventListener: (type, fn) => removeListener(docListeners, type, fn)
  };

  globalThis.window = windowObject;
  globalThis.document = documentObject;
  globalThis.Image = FakeImage;
  globalThis.IntersectionObserver = FakeIntersectionObserver;

  t.after(() => {
    for (const key of MOCKED_GLOBALS) {
      const descriptor = originals[key];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });

  return {
    images,
    observers,
    setHidden(value) {
      state.hidden = Boolean(value);
      dispatch(docListeners, "visibilitychange", { type: "visibilitychange" });
    }
  };
}

function createSlab(id) {
  const classes = new Set();
  const listeners = new Map();
  return {
    id,
    isConnected: true,
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name)
    },
    getAttribute: () => null,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      listeners.set(type, list.filter((item) => item !== fn));
    },
    contains: () => false,
    dispatch(type, event = {}) {
      for (const fn of listeners.get(type) || []) fn(event);
    }
  };
}

function createBox() {
  const classes = new Set();
  return {
    classList: {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name)
    }
  };
}

function createSprite() {
  return {
    style: { backgroundImage: "", backgroundPosition: "", backgroundSize: "" }
  };
}

function makeEntry(id) {
  return parseEmblemManifest({
    emblems: {
      [id]: {
        poster: `./hub-assets/emblems/${id}-poster.webp`,
        sheet: `./hub-assets/emblems/${id}-sheet.webp`,
        frameWidth: 512,
        frameHeight: 384,
        cols: 4,
        rows: 4,
        frames: 16,
        fps: 12
      }
    }
  })[id];
}

function createFixture(id) {
  return {
    id,
    entry: makeEntry(id),
    slab: createSlab(id),
    box: createBox(),
    sprite: createSprite()
  };
}

test("mobile emblems autoplay at >=20% visibility and revert to poster off-screen", (t) => {
  const env = installEnv(t, { coarse: true });
  const controller = createEmblemController();
  t.after(() => controller.dispose());

  const fixture = createFixture("games");
  controller.bindSlab(fixture.slab, fixture.box, fixture.sprite, fixture.entry);

  assert.equal(env.observers.length, 1);
  assert.deepEqual(env.observers[0].options.threshold, [0, MOBILE_EMBLEM_VISIBILITY_THRESHOLD]);
  assert.equal(env.observers[0].observed.has(fixture.slab), true);

  const io = env.observers[0];
  io.trigger([{ target: fixture.slab, isIntersecting: true, intersectionRatio: 0.1 }]);
  assert.equal(env.images.length, 0, "below 20% visibility must stay on the poster");

  io.trigger([{ target: fixture.slab, isIntersecting: true, intersectionRatio: 0.2 }]);
  assert.equal(env.images.length, 1);
  env.images[0].onload();
  assert.equal(fixture.box.classList.contains("is-animating"), true);
  assert.equal(fixture.sprite.style.backgroundImage, 'url("./hub-assets/emblems/games-sheet.webp")');

  io.trigger([{ target: fixture.slab, isIntersecting: false, intersectionRatio: 0 }]);
  assert.equal(fixture.box.classList.contains("is-animating"), false);
  assert.equal(fixture.sprite.style.backgroundImage, "");
});

test("mobile emblems cap concurrent active sheets at 2 and evict the oldest to its poster", (t) => {
  const env = installEnv(t, { coarse: true });
  const controller = createEmblemController();
  t.after(() => controller.dispose());

  const fixtures = ["games", "media", "maps"].map(createFixture);
  for (const fixture of fixtures) {
    controller.bindSlab(fixture.slab, fixture.box, fixture.sprite, fixture.entry);
  }

  const io = env.observers[0];
  io.trigger(fixtures.map((fixture) => ({
    target: fixture.slab,
    isIntersecting: true,
    intersectionRatio: 0.6
  })));
  assert.equal(env.images.length, 3);
  for (const img of [...env.images]) img.onload();

  const active = fixtures.filter((fixture) => fixture.box.classList.contains("is-animating"));
  assert.equal(MOBILE_ACTIVE_SHEET_LIMIT, 2);
  assert.equal(active.length, 2);
  assert.equal(fixtures[0].box.classList.contains("is-animating"), false, "oldest sheet is evicted");
  assert.equal(fixtures[0].sprite.style.backgroundImage, "");
  assert.equal(fixtures[1].box.classList.contains("is-animating"), true);
  assert.equal(fixtures[2].box.classList.contains("is-animating"), true);
});

test("mobile emblems pause under document.hidden and resume visible slabs when shown again", (t) => {
  const env = installEnv(t, { coarse: true });
  const controller = createEmblemController();
  t.after(() => controller.dispose());

  const fixture = createFixture("media");
  controller.bindSlab(fixture.slab, fixture.box, fixture.sprite, fixture.entry);
  const io = env.observers[0];
  io.trigger([{ target: fixture.slab, isIntersecting: true, intersectionRatio: 0.75 }]);
  env.images[0].onload();
  assert.equal(fixture.box.classList.contains("is-animating"), true);

  env.setHidden(true);
  assert.equal(fixture.box.classList.contains("is-animating"), false);
  assert.equal(fixture.sprite.style.backgroundImage, "");

  env.setHidden(false);
  assert.equal(fixture.box.classList.contains("is-animating"), true);
  assert.equal(fixture.sprite.style.backgroundImage, 'url("./hub-assets/emblems/media-sheet.webp")');
});

test("mobile emblems stay poster-only under prefers-reduced-motion", (t) => {
  const env = installEnv(t, { coarse: true, reducedMotion: true });
  const controller = createEmblemController();
  t.after(() => controller.dispose());

  const fixture = createFixture("games");
  controller.bindSlab(fixture.slab, fixture.box, fixture.sprite, fixture.entry);
  const io = env.observers[0];
  io.trigger([{ target: fixture.slab, isIntersecting: true, intersectionRatio: 1 }]);

  assert.equal(env.images.length, 0);
  assert.equal(fixture.box.classList.contains("is-animating"), false);
  assert.equal(fixture.sprite.style.backgroundImage, "");
});

test("desktop hover emblems keep single-sheet behavior and release on mouseleave", (t) => {
  const env = installEnv(t, { coarse: false });
  const controller = createEmblemController();
  t.after(() => controller.dispose());

  const first = createFixture("games");
  const second = createFixture("media");
  controller.bindSlab(first.slab, first.box, first.sprite, first.entry);
  controller.bindSlab(second.slab, second.box, second.sprite, second.entry);
  assert.equal(env.observers.length, 0, "desktop should not create a mobile IntersectionObserver");

  first.slab.dispatch("mouseenter");
  env.images[0].onload();
  assert.equal(first.box.classList.contains("is-animating"), true);

  second.slab.dispatch("mouseenter");
  assert.equal(first.box.classList.contains("is-animating"), false);
  assert.equal(first.sprite.style.backgroundImage, "");
  env.images[1].onload();
  assert.equal(second.box.classList.contains("is-animating"), true);

  second.slab.dispatch("mouseleave");
  assert.equal(second.box.classList.contains("is-animating"), false);
  assert.equal(second.sprite.style.backgroundImage, "");
});
