import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LOADING_DOOR_RATE_SCALE,
  DEFAULT_UNLOAD_GRACE_MS,
  STREAMER_STATES,
  createInteriorStreamer
} from "../public/src/core/engine/interior-streamer.js";

test("interior streamer defaults to 25s grace and follows unloaded -> loading -> loaded -> grace -> unloaded", async () => {
  assert.equal(DEFAULT_UNLOAD_GRACE_MS, 25000);
  const transitions = [];
  let resolveLoad = null;
  let loadCalls = 0;
  let disposeCalls = 0;

  const streamer = createInteriorStreamer({
    onTransition: ev => transitions.push(`${ev.id}:${ev.from}->${ev.to}`)
  });

  streamer.registerZone({
    id: "bedroom_apartment",
    doorIds: ["bedroom-stairwell-door", "bedroom-entry-door"],
    prewarmed: false,
    isInsideOrApproach: pos => pos[0] >= 6.2 && pos[2] <= -2.0 && pos[2] >= -12.2,
    load: () => {
      loadCalls += 1;
      return new Promise(resolve => { resolveLoad = resolve; });
    },
    dispose: () => { disposeCalls += 1; }
  });
  streamer.registerZone({
    id: "piano_apartment",
    doorIds: ["stairwell-street-door", "apartment-entry-door"],
    prewarmed: true
  });

  // Initial states
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.UNLOADED);
  assert.equal(streamer.getZoneState("piano_apartment").state, STREAMER_STATES.LOADED);
  assert.equal(streamer.getDoorOpenRateScale("bedroom-stairwell-door"), 1.0);
  assert.equal(streamer.getDoorOpenRateScale("stairwell-street-door"), 1.0);

  // Door interaction begins loading and slows ONLY that zone's door
  const started = streamer.notifyDoorInteraction("bedroom-stairwell-door", 1000);
  assert.deepEqual(started, ["bedroom_apartment"]);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.LOADING);
  assert.equal(streamer.getDoorOpenRateScale("bedroom-stairwell-door"), DEFAULT_LOADING_DOOR_RATE_SCALE);
  assert.equal(streamer.getDoorOpenRateScale("bedroom-entry-door"), DEFAULT_LOADING_DOOR_RATE_SCALE);
  assert.equal(streamer.getDoorOpenRateScale("stairwell-street-door"), 1.0);

  // Complete load -> door speed returns to normal 1.0
  resolveLoad();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.LOADED);
  assert.equal(streamer.getDoorOpenRateScale("bedroom-stairwell-door"), 1.0);
  assert.equal(loadCalls, 1);

  // Leave zone -> enters grace, does NOT dispose before 25s
  streamer.update(5000, [0, 1.65, 19]);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.GRACE);
  assert.equal(disposeCalls, 0);
  streamer.update(29999, [0, 1.65, 19]);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.GRACE);
  assert.equal(disposeCalls, 0);

  // Grace expires at +25000ms -> disposes cleanly and returns to unloaded
  streamer.update(30000, [0, 1.65, 19]);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.UNLOADED);
  assert.equal(disposeCalls, 1);

  // Prewarmed piano_apartment never unloads even when player is far away
  assert.equal(streamer.getZoneState("piano_apartment").state, STREAMER_STATES.LOADED);
  assert.deepEqual(transitions, [
    "bedroom_apartment:unloaded->loading",
    "bedroom_apartment:loading->loaded",
    "bedroom_apartment:loaded->grace",
    "bedroom_apartment:grace->unloaded"
  ]);
});

test("quick return during grace cancels unload without reloading or disposing", async () => {
  let loadCalls = 0;
  let disposeCalls = 0;
  const streamer = createInteriorStreamer({ defaultUnloadGraceMs: 25000 });
  streamer.registerZone({
    id: "bedroom_apartment",
    doorIds: ["bedroom-stairwell-door"],
    prewarmed: false,
    isInsideOrApproach: pos => pos[0] > 6,
    load: async () => { loadCalls += 1; },
    dispose: () => { disposeCalls += 1; }
  });

  await streamer.requestLoad("bedroom_apartment", 0);
  assert.equal(loadCalls, 1);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.LOADED);

  // Step outside -> grace
  streamer.update(1000, [0, 1.65, 10]);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.GRACE);

  // Quick return 5s later -> cancels grace back to loaded, 0 extra loads, 0 disposes
  streamer.update(6000, [9.5, 5.2, -6.0]);
  const state = streamer.getZoneState("bedroom_apartment");
  assert.equal(state.state, STREAMER_STATES.LOADED);
  assert.equal(state.graceCancelCount, 1);
  assert.equal(loadCalls, 1);
  assert.equal(disposeCalls, 0);
});

test("failed load reverts cleanly to unloaded so a subsequent door open retries", async () => {
  let attempt = 0;
  const streamer = createInteriorStreamer();
  streamer.registerZone({
    id: "bedroom_apartment",
    doorIds: ["bedroom-stairwell-door"],
    load: async () => {
      attempt += 1;
      if (attempt === 1) throw new Error("boom");
    }
  });

  const ok1 = await streamer.requestLoad("bedroom_apartment", 0);
  assert.equal(ok1, false);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.UNLOADED);

  const ok2 = await streamer.requestLoad("bedroom_apartment", 1000);
  assert.equal(ok2, true);
  assert.equal(streamer.getZoneState("bedroom_apartment").state, STREAMER_STATES.LOADED);
  assert.equal(attempt, 2);
});
