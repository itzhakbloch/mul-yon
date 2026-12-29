import assert from "node:assert/strict";
import test from "node:test";
import {
  AUDIO_BRIDGE_VERSION,
  buildAudioSnapshot,
  createAudioBridge,
  createAudioPillar,
  describeAudioStatus,
  findListenerZone
} from "../public/src/core/app/audio-bridge.js";

function makeParam() {
  return {
    value: 0,
    setValueAtTime(value) {
      this.value = value;
    },
    setTargetAtTime(value) {
      this.value = value;
    },
    cancelScheduledValues() {},
    exponentialRampToValueAtTime(value) {
      this.value = value;
    }
  };
}

function makeNode(extra = {}) {
  return {
    connect() {},
    start() {
      this.started = true;
    },
    stop() {
      this.stopped = true;
    },
    ...extra
  };
}

function makeContext() {
  return {
    currentTime: 0,
    destination: {},
    state: "running",
    resumed: 0,
    closed: false,
    resume() {
      this.resumed += 1;
    },
    close() {
      this.closed = true;
    },
    createGain() {
      return makeNode({ gain: makeParam() });
    },
    createOscillator() {
      return makeNode({ frequency: makeParam(), type: "" });
    },
    createBiquadFilter() {
      return makeNode({ frequency: makeParam(), type: "" });
    }
  };
}

const interiorListener = {
  position: { x: 0, y: 1.65, z: 0 },
  forward: { x: 0, y: 0, z: -1 },
  right: { x: 1, y: 0, z: 0 },
  environment: "interior-room"
};

test("the demo soundscape builds deterministically with street, diner, and quiet zones", () => {
  const first = createAudioPillar();
  const second = createAudioPillar();
  assert.equal(first.ok, true, first.errors.join("; "));
  assert.equal(second.ok, true, second.errors.join("; "));
  assert.deepEqual(buildAudioSnapshot(first.pillar), buildAudioSnapshot(second.pillar));

  const snapshot = buildAudioSnapshot(first.pillar);
  assert.equal(snapshot.ok, true);
  assert.ok(snapshot.voices.length >= 3);
  assert.equal(snapshot.activeSoundscapeId, "brooklyn-day");
  assert.deepEqual(snapshot.ambient, { day: 1, dusk: 0, night: 0 });
  assert.equal(snapshot.quietZoneId, null);
  assert.equal(snapshot.masterGain, 1);

  const night = createAudioPillar({ timeOfDay: "night" });
  assert.equal(night.ok, true);
  assert.equal(buildAudioSnapshot(night.pillar).ambient.night >= 0, true);
});

test("interior rooms muffle and quiet zones dip the mix", () => {
  const { pillar } = createAudioPillar();
  const interior = buildAudioSnapshot(pillar, { listener: interiorListener });
  const diner = interior.voices.find(voice => voice.id === "diner-room");
  const street = interior.voices.find(voice => voice.id === "street-ambience");
  assert.ok(diner, "diner voice present");
  assert.ok(street, "street voice present");
  assert.ok(diner.lowpassHz <= 2200, `diner should be muffled, got ${diner.lowpassHz}`);
  assert.equal(street.lowpassHz, 20000);
  assert.equal(findListenerZone(interiorListener, pillar.state.zones).id, "diner-interior");
  assert.equal(interior.masterGain, 1, "interior rooms muffle through their emitters, not the master dip");

  const quietListener = {
    ...interiorListener,
    position: { x: -8, y: 1.65, z: -30 },
    environment: "street"
  };
  const quiet = buildAudioSnapshot(pillar, { listener: quietListener });
  assert.equal(quiet.quietZoneId, "quiet-promenade");
  assert.equal(quiet.masterGain, 0.45);
  assert.equal(findListenerZone(quietListener, pillar.state.zones).id, "quiet-promenade");
  assert.equal(findListenerZone(null, pillar.state.zones), null);
});

test("the bridge is muted by default and constructs no AudioContext before opt-in", () => {
  let created = 0;
  const contexts = [];
  const bridge = createAudioBridge({
    state: { camera: { position: [0, 1.65, 0], yaw: 0 }, world: { mode: "exterior" } },
    audioContextFactory: () => {
      created += 1;
      const context = makeContext();
      contexts.push(context);
      return context;
    }
  });
  assert.equal(AUDIO_BRIDGE_VERSION, 1);
  assert.equal(bridge.isEnabled(), false);
  assert.equal(bridge.getStatusLabel(), "Off");
  assert.equal(created, 0);
  assert.equal(bridge.update(0.016), null);
  assert.equal(created, 0);
  assert.equal(bridge.getMenuState().status, "Off");
  assert.equal(describeAudioStatus("active"), "Active");
  assert.equal(describeAudioStatus("unavailable"), "Unavailable");
  assert.equal(describeAudioStatus("anything-else"), "Off");

  assert.match(bridge.toggle(), /Active/);
  assert.equal(created, 1);
  assert.equal(contexts[0].resumed, 1);
  assert.ok(bridge.update(0.2));
  assert.equal(bridge.getMenuState().status, "Active");

  assert.match(bridge.toggle(), /Off/);
  assert.equal(bridge.getStatusLabel(), "Off");
  assert.equal(contexts[0].closed, true);
  assert.deepEqual(bridge.dispose(), { ok: true, status: "Off" });
  assert.deepEqual(bridge.dispose(), { ok: true, status: "Off" });
});

test("unavailable WebAudio degrades cleanly to an Unavailable toggle", () => {
  const bridge = createAudioBridge({
    state: { camera: { position: [0, 0, 0], yaw: 0 }, world: { mode: "exterior" } },
    audioContextFactory: () => null
  });
  assert.match(bridge.toggle(), /unavailable/);
  assert.equal(bridge.getStatusLabel(), "Unavailable");
  assert.match(bridge.getMenuState().label, /Unavailable/);
  assert.equal(bridge.update(0.016), null);
  bridge.dispose();
});

test("visibility pause suspends the active context and suppresses updates until resumed", () => {
  const ctx = makeContext();
  let suspendCalls = 0;
  let resumeCalls = 0;
  ctx.suspend = () => {
    suspendCalls += 1;
  };
  const resume = ctx.resume.bind(ctx);
  ctx.resume = () => {
    resumeCalls += 1;
    return resume();
  };
  const bridge = createAudioBridge({
    state: { camera: { position: [0, 1.65, 0], yaw: 0 }, world: { mode: "exterior" } },
    audioContextFactory: () => ctx
  });
  assert.match(bridge.toggle(), /Active/);
  assert.equal(bridge.isPausedByVisibility(), false);
  assert.equal(bridge.setPaused(true), true);
  assert.equal(bridge.isPausedByVisibility(), true);
  assert.equal(suspendCalls, 1);
  assert.equal(bridge.update(0.016), null);
  assert.equal(bridge.setPaused(false), true);
  assert.equal(bridge.isPausedByVisibility(), false);
  assert.equal(resumeCalls >= 1, true);
  assert.ok(bridge.update(0.016));
  bridge.dispose();
});

test("camera moves update the listener and the quiet-zone snapshot", () => {
  const state = { camera: { position: [0, 1.65, 8], yaw: 0 }, world: { mode: "exterior" } };
  const bridge = createAudioBridge({ state, audioContextFactory: () => makeContext() });
  bridge.toggle();
  bridge.update(0.2);
  assert.equal(bridge.getSnapshot().quietZoneId, null);
  state.camera.position = [-8, 1.65, -30];
  bridge.update(0.2);
  assert.equal(bridge.getSnapshot().quietZoneId, "quiet-promenade");
  assert.equal(bridge.getSnapshot().masterGain, 0.45);
  bridge.dispose();
});
