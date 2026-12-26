import test from "node:test";
import assert from "node:assert/strict";

import {
  GRID_VIPER_CONFIG,
  GRID_VIPER_STORAGE_KEY,
  createGridViperState,
  setGridViperDirection,
  stepGridViper,
  loadGridViperHighScore,
  saveGridViperHighScore
} from "../src/extensions/grid-viper-arcade.js";
import {
  BROOKLYN_RADIO_STATIONS,
  getNextRadioStationId,
  createBrooklynAudioEngine
} from "../src/audio/brooklyn-audio.js";
import {
  BROOKLYN_ERRANDS,
  createErrandTracker,
  markErrandDone,
  getErrandSummary
} from "../src/extensions/brooklyn-errands.js";
import { getWindowGlow, getLampGlow } from "../src/scene/brooklyn-look.js";
import { readFileSync } from "node:fs";

test("main edition app.js keeps errands checklist and Grid Viper modal detached behind worldExtensions", () => {
  const appSrc = readFileSync(new URL("../../../../../public/src/app.js", import.meta.url), "utf8");
  assert.doesNotMatch(appSrc, /createErrandOverlay/);
  assert.doesNotMatch(appSrc, /createGridViperOverlay/);
  assert.match(appSrc, /createWorldExtensionRegistry/);
  const livingSrc = readFileSync(new URL("../../../../../public/worlds/packages/brooklyn-1984/src/scene/brooklyn-living-world.js", import.meta.url), "utf8");
  assert.match(livingSrc, /marina-diner-grid-viper-attract/);
});

test("Grid Viper moves, eats food, grows, prevents 180 reversal, and detects wall collision", () => {
  const s = createGridViperState({ cols: 10, rows: 10, seed: 42, highScore: 0 });
  assert.equal(s.snake.length, 3);
  assert.equal(s.status, "playing");
  assert.equal(setGridViperDirection(s, "left"), false, "180 reversal must be rejected");
  assert.equal(setGridViperDirection(s, "up"), true);

  // Place food directly above head and step once.
  const head = s.snake[0];
  s.food = { x: head.x, y: head.y - 1 };
  const eatRes = stepGridViper(s, GRID_VIPER_CONFIG.stepSeconds);
  assert.equal(eatRes.ate, true);
  assert.equal(s.snake.length, 4);
  assert.equal(s.score, GRID_VIPER_CONFIG.pointsPerFood);
  assert.equal(s.highScore, GRID_VIPER_CONFIG.pointsPerFood);

  // Drive straight into the top wall.
  let crashed = false;
  for (let i = 0; i < 12; i += 1) {
    const res = stepGridViper(s, GRID_VIPER_CONFIG.stepSeconds);
    if (res.crashed) { crashed = true; break; }
  }
  assert.equal(crashed, true);
  assert.equal(s.status, "gameover");
});

test("Grid Viper high-score storage falls back safely when localStorage is unavailable or throws", () => {
  assert.equal(loadGridViperHighScore(null), 0);
  const brokenStore = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); }
  };
  assert.equal(loadGridViperHighScore(brokenStore), 0);
  assert.equal(saveGridViperHighScore(120, brokenStore), 120);

  const mem = new Map();
  const okStore = {
    getItem: k => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v)
  };
  assert.equal(saveGridViperHighScore(50, okStore), 50);
  assert.equal(saveGridViperHighScore(20, okStore), 50, "must preserve higher best score");
  assert.equal(Number(mem.get(GRID_VIPER_STORAGE_KEY)), 50);
});

test("Brooklyn audio radio stations cycle cleanly, mute safely, and dispose idempotently", () => {
  assert.equal(BROOKLYN_RADIO_STATIONS.length, 4);
  assert.equal(BROOKLYN_RADIO_STATIONS[0].id, "off");
  assert.equal(getNextRadioStationId("off"), "fm-synth-funk");
  assert.equal(getNextRadioStationId("street-beat"), "off");

  const makeMockAudioCtx = () => {
    const mkParam = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
    const mkNode = () => ({
      connect(next) { return next || this; },
      disconnect() {},
      start() {},
      stop() {},
      gain: mkParam(),
      frequency: mkParam(),
      Q: mkParam(),
      type: "sine",
      buffer: null,
      loop: false
    });
    return class MockAudioContext {
      constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = "running"; this.destination = mkNode(); }
      createGain() { return mkNode(); }
      createOscillator() { return mkNode(); }
      createBiquadFilter() { return mkNode(); }
      createBufferSource() { return mkNode(); }
      createBuffer(_ch, len) { return { getChannelData: () => new Float32Array(len) }; }
      close() { return Promise.resolve(); }
      resume() { return Promise.resolve(); }
    };
  };

  const audio = createBrooklynAudioEngine({ AudioContextCtor: makeMockAudioCtx() });
  assert.equal(audio.isUnlocked(), false);
  assert.equal(audio.unlock(), true);
  const s1 = audio.cycleRadioStation();
  assert.equal(s1.id, "fm-synth-funk");
  assert.equal(audio.isMusicPlaying(), true);
  assert.equal(audio.playArcadeBeep("eat"), true);
  assert.equal(audio.playErrandChime(), true);
  assert.equal(audio.playElTrainRumble(0.4), true);
  audio.setMuted(true);
  assert.equal(audio.playArcadeBeep("crash"), false, "muted engine stays silent");
  assert.equal(audio.dispose(), true);
  assert.equal(audio.dispose(), false, "double dispose is idempotent");
});

test("Brooklyn neighborhood errands track all 5 moments without double-counting", () => {
  assert.equal(BROOKLYN_ERRANDS.length, 5);
  const tracker = createErrandTracker();
  assert.equal(getErrandSummary(tracker).completed, 0);
  assert.equal(markErrandDone(tracker, "nonexistent").newlyDone, false);
  assert.equal(markErrandDone(tracker, "headlines").newlyDone, true);
  assert.equal(markErrandDone(tracker, "headlines").newlyDone, false);
  for (const id of ["payphone", "mirror", "diner", "pier"]) {
    assert.equal(markErrandDone(tracker, id).newlyDone, true);
  }
  const summary = getErrandSummary(tracker);
  assert.equal(summary.completed, 5);
  assert.equal(summary.allDone, true);
});

test("M17 dusk/night window and lamp glow ramps stay bounded and brighten smoothly at night", () => {
  const dayWin = getWindowGlow(0);
  const nightWin = getWindowGlow(1);
  assert.ok(nightWin > dayWin + 1.2);
  assert.ok(nightWin <= 2.0);
  const dayLamp = getLampGlow(0);
  const nightLamp = getLampGlow(1);
  assert.ok(nightLamp > dayLamp + 2.5);
  assert.ok(nightLamp <= 3.5);
});
