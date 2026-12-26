import test from "node:test";
import assert from "node:assert/strict";

import {
  WORLD_EXTENSIONS_VERSION,
  createWorldExtensionRegistry
} from "../public/src/core/app/world-extensions.js";

test("world extension registry validates ids, manages lifecycle hooks, and disposes cleanly", () => {
  assert.equal(WORLD_EXTENSIONS_VERSION, 1);
  const log = [];
  const reg = createWorldExtensionRegistry();

  assert.throws(() => reg.registerWorldExtension({}), /non-empty string id/);

  const unregister = reg.registerWorldExtension({
    id: "sample-ext",
    init: ctx => log.push(`init:${ctx.world}`),
    onInteract: ev => {
      log.push(`interact:${ev.kind}`);
      return ev.kind === "arcade-cabinet";
    },
    onKeyDown: ev => {
      if (ev.code === "KeyJ") {
        log.push("key:J");
        return true;
      }
      return false;
    },
    onTick: dt => log.push(`tick:${dt}`),
    getExtraPrompts: () => [{ id: "extra-1", label: "SAMPLE", keyHint: "E" }],
    setPhotoMode: flag => log.push(`photo:${flag}`),
    isOverlayOpen: () => false,
    reset: () => log.push("reset"),
    dispose: () => log.push("dispose")
  });

  assert.throws(() => reg.registerWorldExtension({ id: "sample-ext" }), /already registered/);
  assert.deepEqual(reg.listExtensions(), ["sample-ext"]);
  assert.equal(reg.hasExtension("sample-ext"), true);

  reg.initAll({ world: "brooklyn" });
  assert.equal(reg.onInteract({ kind: "arcade-cabinet" }), true);
  assert.equal(reg.onInteract({ kind: "other" }), false);
  assert.equal(reg.onKeyDown({ code: "KeyJ" }), true);
  assert.equal(reg.onKeyDown({ code: "KeyX" }), false);
  reg.onTick(0.016, {});
  assert.equal(reg.getExtraPrompts({}).length, 1);
  reg.setPhotoMode(true);
  assert.equal(reg.isAnyOverlayOpen(), false);
  reg.resetAll();
  assert.equal(unregister(), true);
  assert.equal(unregister(), false);
  assert.equal(reg.hasExtension("sample-ext"), false);

  assert.deepEqual(log, [
    "init:brooklyn",
    "interact:arcade-cabinet",
    "interact:other",
    "key:J",
    "tick:0.016",
    "photo:true",
    "reset",
    "dispose"
  ]);
});

test("world extension registry isolates errors and supports late registration after initAll", () => {
  const errors = [];
  const reg = createWorldExtensionRegistry({
    onError: info => errors.push(`${info.extensionId}:${info.hook}`)
  });
  reg.initAll({ ready: true });

  let lateInitCalled = false;
  reg.registerWorldExtension({
    id: "broken-ext",
    init: () => { throw new Error("boom-init"); },
    onTick: () => { throw new Error("boom-tick"); },
    isOverlayOpen: () => { throw new Error("boom-overlay"); }
  });
  reg.registerWorldExtension({
    id: "healthy-ext",
    init: () => { lateInitCalled = true; },
    isOverlayOpen: () => true
  });

  reg.onTick(0.1, {});
  assert.equal(lateInitCalled, true);
  assert.equal(reg.isAnyOverlayOpen(), true);
  assert.deepEqual(errors, ["broken-ext:init", "broken-ext:onTick", "broken-ext:isOverlayOpen"]);
  reg.disposeAll();
  assert.deepEqual(reg.listExtensions(), []);
  assert.equal(reg.isAnyOverlayOpen(), false);
});
