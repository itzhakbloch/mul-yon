import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  BROOKLYN_AUDIO_VERSION,
  computeAudioAttenuation,
  createBrooklynAudioEngine,
  resolveAmbientBedMix,
  resolveSurfaceFootstepKind
} from "../public/src/audio/brooklyn-audio.js";
import {
  BROOKLYN_BENCH_SEAT_EYE_Y,
  BROOKLYN_NEWSBOX_HEADLINES,
  BROOKLYN_OCCUPIED_BENCH_IDS,
  createBrooklynInteractions
} from "../public/src/three/brooklyn-interactions.js";

test("brooklyn-audio pure helpers compute attenuation, footstep surfaces, and ambient bed mixes accurately", () => {
  assert.equal(BROOKLYN_AUDIO_VERSION, 1);
  assert.equal(computeAudioAttenuation(0, 20), 1);
  assert.equal(computeAudioAttenuation(20, 20), 0);
  assert.equal(computeAudioAttenuation(30, 20), 0);
  const mid = computeAudioAttenuation(10, 20, 1.5);
  assert.ok(mid > 0.2 && mid < 0.5, `expected mid attenuation ~0.35, got ${mid}`);

  assert.equal(resolveSurfaceFootstepKind({ mode: "interior" }), "wood");
  assert.equal(resolveSurfaceFootstepKind({ mode: "exterior", activeSmartBuildingId: "corner-pharmacy" }), "tile");
  assert.equal(resolveSurfaceFootstepKind({ mode: "exterior", activeSmartBuildingId: "needle-groove" }), "wood");
  assert.equal(resolveSurfaceFootstepKind({ mode: "exterior", x: 0, z: 0 }), "asphalt");
  assert.equal(resolveSurfaceFootstepKind({ mode: "exterior", x: 6.1, z: 0 }), "sidewalk");

  const atlantic = resolveAmbientBedMix({ mode: "exterior", x: 0, z: 0, parallelOffsetX: 26 });
  assert.equal(atlantic.harbor, 0);
  assert.ok(atlantic.city > 0.5);

  const harbor = resolveAmbientBedMix({ mode: "exterior", x: 26, z: -46, parallelOffsetX: 26 });
  assert.ok(harbor.harbor > 0.7, `expected harbor bed >0.7 at pier, got ${harbor.harbor}`);

  const withMusicNear = resolveAmbientBedMix({ mode: "exterior", x: 11.4, z: -7.0, musicActive: true, musicOrigin: [11.4, 1, -7.0] });
  const withMusicFar = resolveAmbientBedMix({ mode: "exterior", x: 11.4, z: 25.0, musicActive: true, musicOrigin: [11.4, 1, -7.0] });
  assert.ok(withMusicNear.music > 0.6);
  assert.equal(withMusicFar.music, 0);
});

test("brooklyn-audio degrades cleanly in Node/headless and handles mute, music, and disposal with fake AudioContext", () => {
  const noop = createBrooklynAudioEngine({ enabled: true });
  assert.equal(noop.isAvailable(), false);
  assert.equal(noop.unlock(), false);
  assert.equal(noop.playShopBell(), false);
  assert.equal(noop.dispose(), true);

  let closed = false;
  let stopped = 0;
  function makeParam() {
    return {
      value: 0,
      setValueAtTime(v) { this.value = v; },
      setTargetAtTime(v) { this.value = v; },
      exponentialRampToValueAtTime(v) { this.value = v; }
    };
  }
  function makeNode() {
    return {
      gain: makeParam(),
      frequency: makeParam(),
      Q: makeParam(),
      type: "",
      buffer: null,
      loop: false,
      connect(next) { return next || makeNode(); },
      disconnect() {},
      start() {},
      stop() { stopped += 1; }
    };
  }
  class FakeAudioContext {
    constructor() {
      this.state = "running";
      this.sampleRate = 44100;
      this.currentTime = 0;
      this.destination = makeNode();
    }
    createGain() { return makeNode(); }
    createBiquadFilter() { return makeNode(); }
    createOscillator() { return makeNode(); }
    createBufferSource() { return makeNode(); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    resume() { return Promise.resolve(); }
    close() { closed = true; return Promise.resolve(); }
  }

  const engine = createBrooklynAudioEngine({ AudioContextCtor: FakeAudioContext, enabled: true });
  assert.equal(engine.isAvailable(), true);
  assert.equal(engine.unlock(), true);
  assert.equal(engine.isUnlocked(), true);
  assert.equal(engine.isMuted(), false);
  assert.equal(engine.toggleMute(), true);
  assert.equal(engine.playShopBell(), false, "muted engine must suppress SFX");
  assert.equal(engine.toggleMute(), false);
  assert.equal(engine.playFootstep("tile"), true);
  assert.equal(engine.playShopBell(), true);
  assert.equal(engine.playBirdStartle("pigeon"), true);
  assert.equal(engine.playBirdStartle("gull"), true);
  assert.equal(engine.playCarIgnition(), true);
  assert.equal(engine.playCarHorn(), true);
  assert.equal(engine.playPayphoneDialTone(), true);
  assert.equal(engine.playTrafficWhoosh(), true);
  assert.equal(engine.setMusicPlaying(true, [11.4, 1, -7.0]), true);
  engine.update(0.1, { mode: "exterior", x: 11.4, z: -7.0, walkSpeed: 2.0 });
  assert.equal(engine.dispose(), true);
  assert.equal(engine.dispose(), false);
  assert.equal(closed, true);
  assert.ok(stopped >= 4);
});

test("M11 interactions cover payphone, newsbox headline cycle, unoccupied benches, barber mirror, and GLB NPC greetings", () => {
  let pos = [0, 1.65, 0];
  let dialPlayed = 0;
  let reacted = 0;
  const messages = [];
  const seatedState = { active: false, benchId: null, eyeY: BROOKLYN_BENCH_SEAT_EYE_Y };

  const physics = {
    getInspectState: () => ({ active: false }),
    getInspectableProps: () => [],
    getDrivingState: () => ({ active: false }),
    getMode: () => "exterior",
    getPlayerPosition: () => pos,
    getDrivableCars: () => []
  };
  const data = {
    streetFurniture: [
      { type: "bench", id: "bench-west-north", position: [-6.14, 0, 8.8] }, // occupied!
      { type: "bench", id: "bench-east-north", position: [6.14, 0, 14.8] }  // unoccupied!
    ]
  };
  const actions = {
    showInteractionMessage: msg => messages.push(msg),
    getBrooklynAudio: () => ({ unlock: () => {}, playPayphoneDialTone: () => { dialPlayed += 1; } })
  };
  const glbPeds = [{
    label: "clerk_pharmacy",
    static: true,
    x: 11.62,
    z: -19.0,
    wrapper: {
      visible: true,
      position: { x: 11.62, z: -19.0 },
      userData: { triggerReaction: () => { reacted += 1; } }
    }
  }];

  const ix = createBrooklynInteractions({
    physics,
    data,
    actions,
    runtime: { simTime: 5, yaw: 0, pitch: 0 },
    getClockPhase: () => 0,
    getGlbPedestrians: () => glbPeds,
    seatedState
  });

  // Payphone dial tone
  pos = [-6.2, 1.65, -13.0];
  const phone = ix.getNearbyPrompt();
  assert.equal(phone?.id, "payphone-payphone-atlantic-w");
  phone.onTrigger();
  assert.equal(dialPlayed, 1);

  // Newspaper honor box cycles 4 fictional 1984 headlines
  pos = [-6.1, 1.65, 14.3];
  const box = ix.getNearbyPrompt();
  assert.equal(box?.id, "newsbox-newsbox-atlantic-w");
  for (let i = 0; i < 4; i += 1) box.onTrigger();
  assert.equal(messages.slice(-4).length, BROOKLYN_NEWSBOX_HEADLINES.length);

  // Occupied bench skipped
  assert.ok(BROOKLYN_OCCUPIED_BENCH_IDS.includes("bench-west-north"));
  pos = [-6.14, 1.65, 8.8];
  assert.equal(ix.getNearbyPrompt(), null);

  // Unoccupied bench sit / stand toggle
  pos = [6.14, 1.65, 14.8];
  const sit = ix.getNearbyPrompt();
  assert.equal(sit?.id, "bench-sit-bench-east-north");
  sit.onTrigger();
  assert.equal(seatedState.active, true);
  assert.equal(seatedState.eyeY, BROOKLYN_BENCH_SEAT_EYE_Y);
  const stand = ix.getNearbyPrompt();
  assert.equal(stand?.id, "stand-bench");
  stand.onTrigger();
  assert.equal(seatedState.active, false);

  // GLB NPC greeting triggers M9 reaction gesture
  pos = [11.0, 1.65, -19.0];
  const greet = ix.getNearbyPrompt();
  assert.equal(greet?.id, "talk-clerk_pharmacy");
  greet.onTrigger();
  assert.equal(reacted, 1);

  // Keybindings preserve KeyM for menu and on-foot KeyH for HUD
  const inputSrc = fs.readFileSync("public/src/app/input-controller.js", "utf8");
  assert.ok(inputSrc.includes('event.code === "KeyM"'));
  assert.ok(inputSrc.includes('state.world?.driving?.active'));
  assert.ok(inputSrc.includes('event.code === "KeyU"'));
});
