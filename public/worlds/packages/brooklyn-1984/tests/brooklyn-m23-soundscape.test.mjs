import test from "node:test";
import assert from "node:assert/strict";

import {
  SHOP_AMBIENCE_SOURCES,
  resolveSoundscapeProfile,
  shouldTriggerHarborFoghorn
} from "../src/audio/brooklyn-soundscape.js";
import { createBrooklynAudioEngine } from "../src/audio/brooklyn-audio.js";

function createMockAudioContext() {
  let oscCount = 0;
  let bufSrcCount = 0;
  let closed = false;
  const makeParam = (init = 0) => ({
    value: init,
    setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; }
  });
  const makeNode = (extra = {}) => ({
    connect(dest) { return dest; },
    disconnect() {},
    start() {},
    stop() {},
    ...extra
  });
  return {
    sampleRate: 44100,
    currentTime: 1.0,
    state: "running",
    destination: makeNode(),
    listener: {
      positionX: makeParam(0), positionY: makeParam(0), positionZ: makeParam(0),
      forwardX: makeParam(0), forwardY: makeParam(0), forwardZ: makeParam(-1),
      upX: makeParam(0), upY: makeParam(1), upZ: makeParam(0)
    },
    createGain: () => makeNode({ gain: makeParam(0) }),
    createBiquadFilter: () => makeNode({ type: "lowpass", frequency: makeParam(440), Q: makeParam(1) }),
    createOscillator: () => { oscCount += 1; return makeNode({ type: "sine", frequency: makeParam(440) }); },
    createBuffer: (_ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => { bufSrcCount += 1; return makeNode({ buffer: null, loop: false }); },
    createPanner: () => makeNode({
      panningModel: "HRTF",
      distanceModel: "inverse",
      refDistance: 1,
      maxDistance: 10,
      rolloffFactor: 1,
      positionX: makeParam(0), positionY: makeParam(0), positionZ: makeParam(0)
    }),
    resume: () => Promise.resolve(),
    close: () => { closed = true; return Promise.resolve(); },
    stats: () => ({ oscCount, bufSrcCount, closed })
  };
}

test("M23: sidewalk chatter peaks on Atlantic Ave storefronts and drops in alley, pier & late night", () => {
  const street = resolveSoundscapeProfile({ x: -6.5, y: 1.65, z: -6, clockHour: 11 });
  const alley = resolveSoundscapeProfile({ x: 13.0, y: 1.65, z: -1, clockHour: 11 });
  const pier = resolveSoundscapeProfile({ x: 26.0, y: 1.65, z: -48, clockHour: 11 });
  const night = resolveSoundscapeProfile({ x: -6.5, y: 1.65, z: -6, clockHour: 23.5 });

  assert.ok(street.chatterGain > alley.chatterGain * 2.5, "street should be much livelier than alley");
  assert.ok(street.chatterGain > pier.chatterGain * 3.0, "street should be much livelier than pier");
  assert.ok(night.chatterGain < street.chatterGain * 0.5, "late night chatter should calm down");
  assert.equal(pier.nearPier, true);
  assert.ok(pier.harborGain > 0.7);
  assert.equal(street.harborGain, 0);
});

test("M23: closed 2nd-floor piano room strictly isolates street chatter, traffic & shop radios", () => {
  const street = resolveSoundscapeProfile({ x: -5.0, y: 1.65, z: -6.0, trafficActive: true, trafficDist: 5, trafficSpeed: 9 });
  const closedRoom = resolveSoundscapeProfile({
    x: -9.5, y: 5.20, z: -5.8,
    pianoDoorOpenAmount: 0,
    trafficActive: true,
    trafficDist: 8,
    trafficSpeed: 9
  });
  const openRoom = resolveSoundscapeProfile({
    x: -9.5, y: 5.20, z: -5.8,
    pianoDoorOpenAmount: 1,
    trafficActive: true,
    trafficDist: 8,
    trafficSpeed: 9
  });

  assert.equal(closedRoom.inPianoRoom, true);
  assert.ok(closedRoom.isolationFactor <= 0.12, `isolationFactor=${closedRoom.isolationFactor}`);
  assert.ok(closedRoom.cityFilterHz <= 280, `cityFilterHz=${closedRoom.cityFilterHz}`);
  assert.ok(closedRoom.chatterFilterHz <= 280, `chatterFilterHz=${closedRoom.chatterFilterHz}`);
  assert.ok(closedRoom.cityGain < street.cityGain * 0.15);
  assert.ok(closedRoom.chatterGain < street.chatterGain * 0.15);
  assert.equal(closedRoom.shopRadio.active, false);
  assert.equal(closedRoom.shopHumGain, 0);

  assert.ok(openRoom.cityFilterHz > closedRoom.cityFilterHz);
  assert.ok(openRoom.isolationFactor > closedRoom.isolationFactor);
});

test("M23: passing-car whoosh scales with speed & distance; tire hiss only when driving", () => {
  const slowFar = resolveSoundscapeProfile({ x: -5, z: 0, trafficActive: true, trafficDist: 12, trafficSpeed: 3 });
  const fastNear = resolveSoundscapeProfile({ x: -5, z: 0, trafficActive: true, trafficDist: 3, trafficSpeed: 10 });
  const driving = resolveSoundscapeProfile({ x: 0, z: 0, driving: true, carSpeed: 11, trafficActive: true, trafficDist: 3 });

  assert.ok(fastNear.trafficPassGain > slowFar.trafficPassGain * 2);
  assert.ok(fastNear.trafficPassHz > slowFar.trafficPassHz);
  assert.equal(fastNear.tireHissGain, 0);
  assert.ok(driving.tireHissGain > 0.03);
  assert.equal(driving.trafficPassGain, 0);
});

test("M23: shop radios and fridge/fluorescent hums activate strictly inside/near their shops", () => {
  assert.equal(SHOP_AMBIENCE_SOURCES.length, 5);
  const barber = resolveSoundscapeProfile({ x: -9.2, y: 1.65, z: -5.5, activeSmartBuildingId: "empire-barber" });
  const needle = resolveSoundscapeProfile({ x: 9.8, y: 1.65, z: -7.2, activeSmartBuildingId: "needle-groove" });
  const diner = resolveSoundscapeProfile({ x: 11.2, y: 1.65, z: 5.0, activeSmartBuildingId: "marina-diner" });
  const pharmacy = resolveSoundscapeProfile({ x: 10.4, y: 1.65, z: -19.0, activeSmartBuildingId: "corner-pharmacy" });

  assert.equal(barber.shopRadio.stationId, "late-night-jazz");
  assert.equal(needle.shopRadio.stationId, "street-beat");
  assert.equal(diner.shopRadio.stationId, "fm-synth-funk");
  assert.ok(diner.shopHumGain > 0.02);
  assert.ok(pharmacy.shopHumGain > 0.03);
  assert.equal(pharmacy.shopRadio.active, false);
});

test("M23: harbor foghorn spacing and reducedMotion gating", () => {
  assert.equal(shouldTriggerHarborFoghorn({ nearPier: false, cooldownSec: 0 }), false);
  assert.equal(shouldTriggerHarborFoghorn({ nearPier: true, cooldownSec: 12 }), false);
  assert.equal(shouldTriggerHarborFoghorn({ nearPier: true, cooldownSec: 0, reducedMotion: true }), false);
  assert.equal(shouldTriggerHarborFoghorn({ nearPier: true, cooldownSec: 0, minSpacingSec: 45 }), true);
});

test("M23: audio engine wires static burst, foghorn, coffee sip, isolation update, mute & dispose", () => {
  const ctx = createMockAudioContext();
  const engine = createBrooklynAudioEngine({ AudioContextCtor: function Mock() { return ctx; } });
  assert.equal(engine.unlock(), true);

  const beforeSwitch = ctx.stats().bufSrcCount;
  engine.setRadioStation("fm-synth-funk");
  assert.ok(ctx.stats().bufSrcCount > beforeSwitch, "radio switch should emit tuning static burst");

  assert.equal(engine.playHarborFoghorn(), true);
  assert.equal(engine.playCoffeeSip(), true);
  assert.equal(engine.playTrafficWhoosh(0.06, 420), true);

  engine.update(0.05, { x: -9.5, y: 5.20, z: -5.8, pianoDoorOpenAmount: 0 });
  const prof = engine.getLastSoundscapeProfile();
  assert.equal(prof?.inPianoRoom, true);
  assert.ok(prof.cityFilterHz <= 280);

  engine.setMuted(true);
  assert.equal(engine.playHarborFoghorn(), false);
  assert.equal(engine.playCoffeeSip(), false);

  assert.equal(engine.dispose(), true);
  assert.equal(engine.dispose(), false);
  assert.equal(ctx.stats().closed, true);
  assert.equal(engine.getLastSoundscapeProfile(), null);
});

test("BUG-14: equalpower panner on coarse pointers, suspended unlock retry, and visibility suspend/resume", async () => {
  const desktopCtx = createMockAudioContext();
  const desktopEngine = createBrooklynAudioEngine({
    AudioContextCtor: function MockDesktop() { return desktopCtx; },
    coarsePointer: false
  });
  desktopEngine.unlock();
  assert.equal(desktopEngine.getPianoPanningModel(), "HRTF");
  desktopEngine.dispose();

  let suspendCalls = 0;
  let resumeCalls = 0;
  const mobileCtx = createMockAudioContext();
  mobileCtx.state = "suspended";
  mobileCtx.suspend = () => {
    suspendCalls += 1;
    mobileCtx.state = "suspended";
    return Promise.resolve();
  };
  mobileCtx.resume = () => {
    resumeCalls += 1;
    if (resumeCalls >= 2) mobileCtx.state = "running";
    return Promise.resolve();
  };

  const mobileEngine = createBrooklynAudioEngine({
    AudioContextCtor: function MockMobile() { return mobileCtx; },
    coarsePointer: true
  });
  let confirmed = 0;
  mobileEngine.unlock(() => { confirmed += 1; });
  await Promise.resolve();
  assert.equal(mobileEngine.getPianoPanningModel(), "equalpower");
  assert.equal(confirmed, 0, "callback must not fire while AudioContext stays suspended");
  assert.equal(mobileEngine.isContextRunning(), false);

  // Second user gesture resumes to running and confirms once
  mobileEngine.unlock(() => { confirmed += 1; });
  await Promise.resolve();
  assert.equal(confirmed, 1);
  assert.equal(mobileEngine.isContextRunning(), true);

  // Visibility hidden suspends and visible resumes when unlocked and unmuted
  assert.equal(mobileEngine.handleVisibilityChange(true), true);
  assert.equal(suspendCalls, 1);
  assert.equal(mobileEngine.handleVisibilityChange(false), true);
  assert.equal(resumeCalls, 3);

  // Muted engine does not suspend/resume on visibilitychange
  mobileEngine.setMuted(true);
  assert.equal(mobileEngine.handleVisibilityChange(true), false);
  assert.equal(suspendCalls, 1);
  mobileEngine.dispose();
});
