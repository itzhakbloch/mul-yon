import assert from "node:assert/strict";
import { test } from "node:test";
import {
  AUDIO_CUES_VERSION,
  CAMERA_LAYER_IDS,
  OCEAN_LAYER_IDS,
  SOUND_SPEED_SEAWATER,
  SPACE_LAYER_IDS,
  createAudioCueState,
  describeAudioCues,
  generateAudioCues,
  getActiveAudioLayers,
  normalizeAudioCueState,
  stepAudioCues
} from "../public/src/expansion-systems/audio-cues.js";

const frozen = value => JSON.stringify(value);
const allGainsBounded = cues => Object.values(cues.layers).every(layer => Number.isFinite(layer.gain) && layer.gain >= 0 && layer.gain <= 1);

test("depth drives the ocean lowpass cutoff monotonically downward", () => {
  let previous = Infinity;
  for (let depth = 0; depth <= 200; depth += 5) {
    const cues = generateAudioCues({ environment: "ocean", depth, currentSpeed: 0 });
    assert.equal(cues.version, AUDIO_CUES_VERSION);
    assert.equal(cues.environment, "ocean");
    const cutoff = cues.layers.oceanAmbient.lowpassHz;
    assert.ok(Number.isFinite(cutoff));
    assert.ok(cutoff >= 320 && cutoff <= 6000);
    assert.ok(cutoff <= previous + 1e-12, `cutoff rose at depth ${depth}`);
    previous = cutoff;
    assert.ok(allGainsBounded(cues));
  }
  assert.deepEqual(OCEAN_LAYER_IDS.every(id => typeof id === "string"), true);
  assert.deepEqual(CAMERA_LAYER_IDS, ["interiorTransition"]);
});

test("ocean layers react to pressure, speed, bubbles, and sonar echoes", () => {
  const shallow = generateAudioCues({ environment: "ocean", depth: 5, pressure: 0.05, speed: 0, bubbleRate: 0 });
  const deep = generateAudioCues({ environment: "ocean", depth: 130, pressure: 0.95, speed: 0, bubbleRate: 0 });
  assert.ok(deep.layers.hullCreak.probabilityPerSecond > shallow.layers.hullCreak.probabilityPerSecond);
  assert.ok(deep.layers.hullCreak.centerHz > shallow.layers.hullCreak.centerHz);

  const slow = generateAudioCues({ environment: "ocean", speed: 1 });
  const fast = generateAudioCues({ environment: "ocean", speed: 7 });
  assert.ok(fast.layers.propulsionHum.pitchHz > slow.layers.propulsionHum.pitchHz);
  assert.ok(fast.layers.propulsionHum.gain > slow.layers.propulsionHum.gain);

  const bubbly = generateAudioCues({ environment: "ocean", bubbleRate: 30 });
  assert.ok(bubbly.layers.bubbleBursts.gain > shallow.layers.bubbleBursts.gain);

  const sonar = generateAudioCues({
    environment: "ocean",
    depth: 30,
    sonar: {
      active: true,
      pingRadius: 15,
      maxRadius: 45,
      echoes: [
        { id: "far-wreck", distance: 300 },
        { id: "near-rock", distance: 150 }
      ]
    }
  });
  assert.deepEqual(sonar.layers.sonarPing.echoIds, ["near-rock", "far-wreck"]);
  assert.equal(sonar.layers.sonarPing.echoDistance, 150);
  assert.ok(Math.abs(sonar.layers.sonarPing.echoDelaySeconds - (2 * 150) / SOUND_SPEED_SEAWATER) < 1e-12);
  assert.ok(sonar.layers.sonarPing.frequencyHz >= 420 && sonar.layers.sonarPing.frequencyHz <= 1400);
  const idle = generateAudioCues({ environment: "ocean", sonar: { active: false } });
  assert.equal(idle.layers.sonarPing.gain, 0);
  assert.equal(idle.layers.sonarPing.echoDistance, -1);
  assert.equal(idle.layers.sonarPing.echoDelaySeconds, 0);
});

test("hard vacuum silences everything outside the hull", () => {
  const outside = generateAudioCues({
    environment: "space",
    insideHull: false,
    atmosphereDensity: 0,
    throttle: 1,
    boost: true,
    heat: 1
  });
  assert.equal(outside.vacuumAttenuation, 0);
  assert.equal(outside.layers.thrusterRumble.gain, 0);
  assert.equal(outside.layers.reentryCrackle.gain, 0);
  assert.equal(outside.layers.lifeSupport.gain, 0);
  assert.equal(outside.layers.interiorTransition.crossfade, 0);

  const inside = generateAudioCues({
    environment: "space",
    insideHull: true,
    atmosphereDensity: 0,
    throttle: 1,
    boost: true,
    heat: 1
  });
  assert.equal(inside.vacuumAttenuation, 1);
  assert.ok(inside.layers.thrusterRumble.gain > 0);
  assert.ok(inside.layers.reentryCrackle.gain > 0);
  assert.ok(inside.layers.lifeSupport.gain > 0);
  assert.equal(inside.layers.interiorTransition.crossfade, 1);
  assert.ok(SPACE_LAYER_IDS.every(id => typeof id === "string"));
});

test("camera and event cues: footsteps, docking chime, beacon pulse", () => {
  const walking = generateAudioCues({ environment: "ocean", cameraMode: "first-person", speed: 4 });
  assert.ok(walking.layers.footsteps.gain > 0);
  for (const cameraMode of ["drone", "photo-orbit", "overhead"]) {
    assert.equal(generateAudioCues({ environment: "ocean", cameraMode, speed: 4 }).layers.footsteps.gain, 0);
  }
  assert.ok(generateAudioCues({ environment: "space", insideHull: true, cameraMode: "third-person", speed: 4 }).layers.footsteps.gain > 0);

  const docked = generateAudioCues({ environment: "space", dockingLatched: true });
  assert.ok(docked.layers.dockingChime.gain > 0);
  assert.equal(generateAudioCues({ environment: "space", dockingLatched: false }).layers.dockingChime.gain, 0);

  const beaconAtZero = generateAudioCues({ environment: "space", beacon: true, timeSeconds: 0 });
  const beaconAtPeak = generateAudioCues({ environment: "space", beacon: true, timeSeconds: 1.5 });
  assert.ok(Math.abs(beaconAtZero.layers.beaconPulse.pulse - 0.5) < 1e-12);
  assert.ok(Math.abs(beaconAtPeak.layers.beaconPulse.pulse - 1) < 1e-12);
  assert.ok(beaconAtPeak.layers.beaconPulse.gain > beaconAtZero.layers.beaconPulse.gain);
  assert.equal(generateAudioCues({ environment: "space", beacon: false }).layers.beaconPulse.gain, 0);
});

test("mute zeroes every layer and reducedAudio halves the mix", () => {
  const normal = generateAudioCues({ environment: "ocean", depth: 20, speed: 5 });
  const muted = generateAudioCues({ environment: "ocean", depth: 20, speed: 5, muted: true });
  assert.equal(muted.muted, true);
  assert.equal(muted.masterGain, 0);
  for (const layer of Object.values(muted.layers)) assert.equal(layer.gain, 0);
  const reduced = generateAudioCues({ environment: "ocean", depth: 20, speed: 5, reducedAudio: true });
  assert.ok(Math.abs(reduced.layers.oceanAmbient.gain - normal.layers.oceanAmbient.gain / 2) < 1e-12);
  assert.equal(reduced.masterGain, 0.5);
  assert.equal(normal.masterGain, 0.9);
});

test("hostile snapshots never leak NaN or out-of-range gains", () => {
  const cues = generateAudioCues({
    environment: "warp-drive",
    depth: NaN,
    pressure: Infinity,
    speed: -1e9,
    throttle: 1e12,
    heat: 99,
    hullIntegrity: -4,
    currentSpeed: "fast",
    bubbleRate: Infinity,
    atmosphereDensity: NaN,
    insideHull: "yes",
    sonar: {
      active: true,
      pingRadius: -50,
      maxRadius: 0,
      echoes: [{ id: 7, distance: -3 }, { id: "ok", distance: 12 }, null, { id: "bad", distance: NaN }]
    }
  });
  assert.equal(cues.environment, "ocean");
  assert.ok(allGainsBounded(cues));
  assert.ok(cues.masterGain >= 0 && cues.masterGain <= 1);
  for (const layer of Object.values(cues.layers)) {
    for (const [key, value] of Object.entries(layer)) {
      if (typeof value === "number") assert.ok(Number.isFinite(value), `${key} is not finite`);
    }
  }
  assert.deepEqual(cues.layers.sonarPing.echoIds, ["ok"]);
  assert.deepEqual(generateAudioCues({ environment: "ocean", depth: 12 }), generateAudioCues({ environment: "ocean", depth: 12 }));
});

test("layer parameters ramp smoothly instead of clicking", () => {
  const snapshot = { environment: "ocean", depth: 30, speed: 4 };
  const target = generateAudioCues(snapshot).layers.oceanAmbient.gain;
  let state = createAudioCueState();
  state = stepAudioCues(state, snapshot, 0.016);
  assert.ok(state.layers.oceanAmbient.gain > 0);
  assert.ok(state.layers.oceanAmbient.gain < target, "no abrupt jump to the target gain");
  for (let step = 0; step < 400; step += 1) state = stepAudioCues(state, snapshot, 0.016);
  assert.ok(Math.abs(state.layers.oceanAmbient.gain - target) < 1e-3);
  assert.ok(Math.abs(state.masterGain - 0.9) < 1e-3);

  const beforeMute = state.layers.oceanAmbient.gain;
  state = stepAudioCues(state, { ...snapshot, muted: true }, 0.016);
  assert.ok(state.layers.oceanAmbient.gain > 0, "mute fades instead of cutting");
  assert.ok(state.layers.oceanAmbient.gain < beforeMute);
  for (let step = 0; step < 400; step += 1) state = stepAudioCues(state, { ...snapshot, muted: true }, 0.016);
  assert.ok(state.layers.oceanAmbient.gain < 1e-3);
  assert.ok(state.masterGain < 1e-3);
});

test("audio states are deterministic, immutable, and serializable", () => {
  const snapshot = { environment: "space", insideHull: true, throttle: 0.6, heat: 0.4, timeSeconds: 3 };
  const state = createAudioCueState();
  const before = frozen([state, snapshot]);
  const a = stepAudioCues(state, snapshot, 0.05);
  const b = stepAudioCues(state, snapshot, 0.05);
  assert.deepEqual(a, b);
  assert.equal(frozen([state, snapshot]), before);
  assert.deepEqual(a, JSON.parse(JSON.stringify(a)));
  assert.deepEqual(normalizeAudioCueState(a), a);
  assert.deepEqual(normalizeAudioCueState(null), createAudioCueState());
  assert.deepEqual(stepAudioCues(state, snapshot, 0), normalizeAudioCueState(state));
  assert.deepEqual(stepAudioCues(state, snapshot, 5), stepAudioCues(state, snapshot, 0.1));
  assert.ok(describeAudioCues(a).includes("space audio"));
  assert.ok(getActiveAudioLayers(a).every(entry => entry.gain > 0));
  assert.equal(describeAudioCues(null), "No audio cues.");
});
