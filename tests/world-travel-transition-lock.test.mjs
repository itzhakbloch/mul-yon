import test from "node:test";
import assert from "node:assert/strict";

function withGlobals(fn) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevPerformance = globalThis.performance;
  const prevFetch = globalThis.fetch;

  globalThis.window = { location: { origin: "http://localhost:3000", href: "http://localhost:3000/", search: "" } };
  globalThis.document = { baseURI: "http://localhost:3000/", pointerLockElement: null, hidden: false, body: { classList: { contains: () => false } } };
  globalThis.performance = { now: () => 0 };

  const restore = () => {
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
    if (prevDocument === undefined) delete globalThis.document; else globalThis.document = prevDocument;
    if (prevPerformance === undefined) delete globalThis.performance; else globalThis.performance = prevPerformance;
    if (prevFetch === undefined) delete globalThis.fetch; else globalThis.fetch = prevFetch;
  };

  return Promise.resolve()
    .then(fn)
    .finally(restore);
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("transitionThroughPortal clears lock when superseded mid-transition (engine swap/token invalidation)", async () => {
  await withGlobals(async () => {
    const { createWorldTravelController } = await import("../public/src/core/app/world-travel.js?test=transition-lock-1");

    const registryDeferred = deferred();
    let fetchCalls = 0;
    globalThis.fetch = async (url) => {
      fetchCalls += 1;
      // world-registry.json load
      if (String(url).includes("world-registry.json")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            version: 1,
            worlds: [
              { id: "target-world", realmType: "real-world", era: "modern", path: "public/worlds/real-world/modern/target.json" }
            ]
          }),
          text: async () => ""
        };
      }
      // target world fetch: hang until released
      if (String(url).includes("target.json")) {
        await registryDeferred.promise;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "target-world",
            name: "Target World",
            realmType: "real-world",
            spawn: { position: [0, 1.65, 0], yaw: 0 },
            portals: [],
            street: { blocks: [] }
          }),
          text: async () => ""
        };
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    };

    const state = {
      travelGeneration: 0,
      transitionGuard: null,
      currentWorldPath: "public/worlds/real-world/modern/source.json",
      activeEngine: "webgl1",
      camera: { position: [0, 1.65, 0], yaw: 0, pitch: 0, velocity: [0, 0, 0] },
      keys: new Set(),
      preferredBrooklynEngine: null,
      world: {
        engine: "webgl1",
        name: "Source World",
        transitioning: false,
        data: { id: "source-world", realmType: "real-world", portals: [] },
        portals: []
      }
    };

    const messages = [];
    const actions = {
      showInteractionMessage: (msg) => messages.push(msg),
      releaseVehicleControls: () => {},
      resetTouchState: () => {},
      recordJournalEntry: () => {}
    };

    const travel = createWorldTravelController({
      dom: {
        canvas: { style: {} },
        shell: { classList: { remove() {}, add() {} } },
        welcomeCard: { classList: { remove() {}, add() {} } },
        connectionLabel: { textContent: "" },
        worldName: { textContent: "" },
        arcadePanel: { hidden: true },
        storefrontPanel: { hidden: true },
        realmGateNotice: { textContent: "" },
        timeOfDayLabel: { textContent: "" }
      },
      state,
      renderer: {
        isDisposed: () => false,
        activateEngine: () => "webgl1",
        rebuildLabels: () => {},
        createWorldPrograms: () => ({ activeScene: { colliders: [] }, exterior: { colliders: [] } }),
        buildWorldGeometry: () => {},
        disposeWorldResources: () => {},
        resizeCanvas: () => {}
      },
      moduleRegistry: { notifyWorldLoad: () => {} },
      getModuleContext: () => ({}),
      actions
    });

    const portal = {
      id: "p1",
      label: "Target",
      targetWorld: "public/worlds/real-world/modern/target.json",
      position: [0, -10],
      width: 2,
      direction: -1
    };

    // Hold the world-registry fetch open so transitionThroughPortal is mid-flight.
    let releaseRegistry;
    const registryGate = new Promise((resolve) => { releaseRegistry = resolve; });
    globalThis.fetch = async (url) => {
      const s = String(url);
      if (s.includes("registry.json")) {
        await registryGate;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            version: 1,
            worlds: [
              { id: "target-world", realmType: "real-world", era: "modern", path: "public/worlds/real-world/modern/target.json" }
            ]
          }),
          text: async () => ""
        };
      }
      if (s.includes("target.json")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: "target-world",
            name: "Target World",
            realmType: "real-world",
            spawn: { position: [0, 1.65, 0], yaw: 0 },
            portals: [],
            street: { blocks: [] }
          }),
          text: async () => ""
        };
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    };

    const p = travel.transitionThroughPortal(portal);
    // Let the transition start and reach the awaited registry fetch.
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(state.world.transitioning, true, "transition should be in flight");

    // Simulate an engine swap/token invalidation while the portal transition is awaiting.
    state.travelGeneration += 1;
    releaseRegistry();

    await p;

    assert.equal(state.world.transitioning, false, "stale transition must clear its lock");

    // A subsequent portal travel attempt must not be blocked by a stale lock.
    // Make the target fetch fail fast (404) so the travel attempts and then exits cleanly.
    globalThis.fetch = async (url) => {
      const s = String(url);
      if (s.includes("registry.json")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            version: 1,
            worlds: [
              { id: "target-world", realmType: "real-world", era: "modern", path: "public/worlds/real-world/modern/target.json" }
            ]
          }),
          text: async () => ""
        };
      }
      if (s.includes("target.json")) {
        return { ok: false, status: 404, json: async () => ({}), text: async () => "missing" };
      }
      return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    };

    const before = messages.length;
    await travel.transitionThroughPortal({ ...portal, id: "p2" });
    const afterMessages = messages.slice(before);
    assert.equal(state.world.transitioning, false, "lock remains clear after next attempt");
    assert.ok(
      afterMessages.some((m) => String(m).includes("Traveling to")),
      "subsequent travel should start, not be blocked by stale lock"
    );
    assert.ok(
      afterMessages.some((m) => String(m).includes("Could not enter")),
      "subsequent travel should proceed to its own error handling"
    );
  });
});
