import test from "node:test";
import assert from "node:assert/strict";
import {
  CAMERA_RIG_MODES,
  MODULE_REGISTRY_VERSION,
  VEHICLE_CONTROLLER_MODES,
  createModuleRegistry
} from "../public/src/module-registry.js";

test("exports version and supported camera/vehicle mode lists", () => {
  assert.equal(MODULE_REGISTRY_VERSION, 1);
  assert.deepEqual(CAMERA_RIG_MODES, ["first-person", "third-person", "overhead"]);
  assert.deepEqual(VEHICLE_CONTROLLER_MODES, ["walk", "car", "submarine", "spaceship"]);
});

test("rejects invalid and duplicate module registrations", () => {
  const reg = createModuleRegistry();
  assert.equal(reg.register(null).ok, false);
  assert.equal(reg.register({ id: "Bad ID" }).ok, false);
  assert.equal(reg.register({ id: "valid-mod", priority: Number.NaN }).ok, false);
  assert.equal(reg.register({ id: "valid-mod", onTick: "nope" }).ok, false);
  assert.equal(reg.register({ id: "valid-mod", priority: 10 }).ok, true);
  assert.equal(reg.register({ id: "valid-mod", priority: 20 }).ok, false);
});

test("executes hooks in priority order with deterministic id tie-breaks", () => {
  const reg = createModuleRegistry();
  const order = [];
  reg.register({ id: "mod-b", priority: 5, onTick: () => order.push("b") });
  reg.register({ id: "mod-a", priority: 5, onTick: () => order.push("a") });
  reg.register({ id: "mod-high", priority: 10, onTick: () => order.push("high") });
  reg.register({ id: "mod-low", priority: -1, onTick: () => order.push("low") });

  const res = reg.tick(0.016, {});
  assert.equal(res.called, 4);
  assert.equal(res.errors.length, 0);
  assert.deepEqual(order, ["high", "a", "b", "low"]);
  assert.equal(reg.tick(-1, {}).called, 0);
  assert.equal(reg.tick(Number.NaN, {}).called, 0);
});

test("gates flagged modules off by default and honors dynamic flag toggles", () => {
  const reg = createModuleRegistry();
  let calls = 0;
  reg.register({
    id: "beta-feature",
    featureFlag: "exp.beta",
    onWorldLoad: () => { calls += 1; }
  });
  assert.equal(reg.isEnabled("exp.beta"), false);
  assert.equal(reg.notifyWorldLoad({}).called, 0);
  assert.equal(calls, 0);

  reg.setFlag("exp.beta", true);
  assert.equal(reg.isEnabled("exp.beta"), true);
  assert.equal(reg.notifyWorldLoad({}).called, 1);
  assert.equal(calls, 1);
  assert.equal(reg.getFlags()["exp.beta"], true);
});

test("arbitrates E-key interactions by highest priority", () => {
  const reg = createModuleRegistry();
  const noop = () => {};
  reg.register({ id: "low-prompt", priority: 1, onInteract: () => ({ label: "LOW", onTrigger: noop }) });
  reg.register({ id: "pass-prompt", priority: 50, onInteract: () => null });
  reg.register({ id: "high-prompt", priority: 20, onInteract: () => ({ id: "hp", label: "HIGH", keyHint: "E", onTrigger: noop }) });

  const hit = reg.resolveInteraction({});
  assert.equal(hit.id, "hp");
  assert.equal(hit.label, "HIGH");
  assert.equal(hit.moduleId, "high-prompt");
});

test("tracks overlay stack and arbitrates Escape handling", () => {
  const reg = createModuleRegistry();
  const events = [];
  reg.register({
    id: "observer",
    priority: 1,
    onOverlayOpen: id => events.push(`open:${id}`),
    onOverlayClose: id => events.push(`close:${id}`),
    onEscape: () => { events.push("escape:observer"); return true; }
  });
  reg.register({
    id: "top-handler",
    priority: 10,
    onEscape: () => { events.push("escape:top"); return true; }
  });

  reg.notifyOverlayOpen("menu", {});
  reg.notifyOverlayOpen("settings", {});
  assert.deepEqual(reg.getActiveOverlays(), ["menu", "settings"]);

  const esc = reg.handleEscape({});
  assert.equal(esc.handled, true);
  assert.equal(esc.moduleId, "top-handler");
  assert.deepEqual(events, ["open:menu", "open:settings", "escape:top"]);

  reg.notifyOverlayClose("settings", {});
  assert.deepEqual(reg.getActiveOverlays(), ["menu"]);
});

test("isolates hook errors and keeps sibling modules running", () => {
  const reported = [];
  const reg = createModuleRegistry({ onError: info => reported.push(info) });
  let siblingRan = false;
  reg.register({
    id: "broken-mod",
    priority: 10,
    onTick: () => { throw new Error("boom"); },
    onInteract: () => { throw new Error("interact-boom"); },
    onDispose: () => { throw new Error("dispose-boom"); }
  });
  reg.register({
    id: "healthy-mod",
    priority: 1,
    onTick: () => { siblingRan = true; },
    onInteract: () => ({ label: "OK", onTrigger: () => {} })
  });

  const tickRes = reg.tick(0.016, {});
  assert.equal(siblingRan, true);
  assert.equal(tickRes.errors.length, 1);
  assert.equal(reg.resolveInteraction({}).moduleId, "healthy-mod");
  assert.equal(reg.disposeAll({}).errors.length, 1);
  assert.equal(reported.length, 3);
});

test("disposeAll runs in reverse priority order and is idempotent", () => {
  const reg = createModuleRegistry();
  const disposed = [];
  reg.register({ id: "first", priority: 10, onDispose: () => disposed.push("first") });
  reg.register({ id: "second", priority: 1, onDispose: () => disposed.push("second") });

  const firstRun = reg.disposeAll({});
  const secondRun = reg.disposeAll({});
  assert.equal(firstRun.disposed, 2);
  assert.equal(secondRun.disposed, 0);
  assert.deepEqual(disposed, ["second", "first"]);
  assert.deepEqual(reg.getActiveOverlays(), []);
});

test("supports swappable camera rig contract with feature-flag gating", () => {
  const reg = createModuleRegistry({ flags: { "cam.third": false } });
  const trace = [];
  assert.equal(reg.registerCameraRig({ id: "bad-cam", mode: "isometric" }).ok, false);
  assert.equal(reg.registerCameraRig({
    id: "fp-rig",
    mode: "first-person",
    onActivate: () => trace.push("fp:on"),
    onDeactivate: () => trace.push("fp:off")
  }).ok, true);
  assert.equal(reg.registerCameraRig({
    id: "tp-rig",
    mode: "third-person",
    featureFlag: "cam.third",
    onActivate: () => trace.push("tp:on"),
    onDeactivate: () => trace.push("tp:off")
  }).ok, true);

  assert.equal(reg.setActiveCameraRig("fp-rig", {}).ok, true);
  assert.equal(reg.setActiveCameraRig("tp-rig", {}).ok, false);
  assert.equal(reg.getActiveCameraRig().id, "fp-rig");

  reg.setFlag("cam.third", true);
  assert.equal(reg.setActiveCameraRig("tp-rig", {}).ok, true);
  assert.equal(reg.getActiveCameraRig().mode, "third-person");
  assert.deepEqual(trace, ["fp:on", "fp:off", "tp:on"]);
  assert.equal(reg.listCameraRigs().length, 2);
});

test("supports swappable vehicle controller contract including submarine and spaceship", () => {
  const reg = createModuleRegistry({ flags: { "veh.sub": true } });
  const trace = [];
  assert.equal(reg.registerVehicleController({ id: "bad-veh", mode: "hoverboard" }).ok, false);
  assert.equal(reg.registerVehicleController({
    id: "sub-ctrl",
    mode: "submarine",
    featureFlag: "veh.sub",
    onEnter: () => trace.push("sub:enter"),
    onExit: () => trace.push("sub:exit")
  }).ok, true);
  assert.equal(reg.registerVehicleController({
    id: "space-ctrl",
    mode: "spaceship",
    featureFlag: "veh.space",
    onEnter: () => trace.push("space:enter")
  }).ok, true);

  assert.equal(reg.setActiveVehicleController("sub-ctrl", {}).ok, true);
  assert.equal(reg.getActiveVehicleController().mode, "submarine");
  assert.equal(reg.setActiveVehicleController("space-ctrl", {}).ok, false);
  reg.setFlag("veh.space", true);
  assert.equal(reg.setActiveVehicleController("space-ctrl", {}).ok, true);
  assert.equal(reg.getActiveVehicleController().mode, "spaceship");
  assert.deepEqual(trace, ["sub:enter", "sub:exit", "space:enter"]);
});
