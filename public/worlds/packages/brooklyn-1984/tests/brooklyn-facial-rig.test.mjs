import assert from "node:assert/strict";
import test from "node:test";

import {
  FACIAL_LOD_FULL,
  FACIAL_LOD_MID,
  FACIAL_LOD_SKIP,
  applyMorphWeights,
  createFacialRigOutput,
  createFacialRigState,
  resolveFacialLod,
  stepDampedSpring,
  stepFacialRig
} from "../src/scene/brooklyn-facial-rig.js";

function runSteps(state, ctx, out, steps, dt = 1 / 60) {
  for (let i = 0; i < steps; i += 1) {
    ctx.t += dt;
    ctx.dt = dt;
    stepFacialRig(state, ctx, out);
  }
  return out;
}

test("damped spring converges to target without NaN/overshoot explosion", () => {
  const s = { x: 0, v: 0 };
  for (let i = 0; i < 240; i += 1) stepDampedSpring(s, 1, 0.08, 1 / 60);
  assert.ok(Math.abs(s.x - 1) < 0.001);
  assert.ok(Math.abs(s.v) < 0.01);
  assert.ok(Number.isFinite(s.x) && Number.isFinite(s.v));

  const s2 = { x: 1, v: 0 };
  for (let i = 0; i < 240; i += 1) stepDampedSpring(s2, 0, 0.08, 1 / 60);
  assert.ok(Math.abs(s2.x) < 0.001);
});

test("facial rig is deterministic for same seed and inputs", () => {
  const mk = () => {
    const state = createFacialRigState({ seed: 7, hasMorphBlink: true, role: "walker" });
    const out = createFacialRigOutput();
    const ctx = { t: 0, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true, observerX: 0, observerY: 1.6, observerZ: 0, charX: 0, charZ: 5, charYaw: 0, role: "walker" };
    return { state, out, ctx };
  };
  const a = mk();
  const b = mk();
  for (let i = 0; i < 600; i += 1) {
    a.ctx.t += 1 / 60; b.ctx.t += 1 / 60;
    stepFacialRig(a.state, a.ctx, a.out);
    stepFacialRig(b.state, b.ctx, b.out);
  }
  assert.deepEqual(a.out, b.out);
  assert.equal(a.state.nextBlinkAt, b.state.nextBlinkAt);
});

test("natural blink timing stays in expected range and produces blink envelope", () => {
  const state = createFacialRigState({ seed: 3, hasMorphBlink: true, role: "walker" });
  const out = createFacialRigOutput();
  const ctx = { t: 0, dt: 1 / 60, reducedMotion: false, distance: 1, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 100, observerZ: 100, role: "walker" };
  let blinkCount = 0;
  let wasOpen = true;
  let lastBlinkT = -999;
  const intervals = [];
  for (let i = 0; i < 60 * 20; i += 1) {
    ctx.t += 1 / 60;
    stepFacialRig(state, ctx, out);
    const closed = out.blinkL > 0.6;
    if (closed && wasOpen) {
      blinkCount += 1;
      if (lastBlinkT > 0) intervals.push(ctx.t - lastBlinkT);
      lastBlinkT = ctx.t;
      wasOpen = false;
    }
    if (!closed && out.blinkL < 0.1) wasOpen = true;
    assert.ok(out.blinkL >= 0 && out.blinkL <= 1);
  }
  assert.ok(blinkCount >= 2, `expected some blinks, got ${blinkCount}`);
  for (const interval of intervals) {
    // Allow double-blink short interval; normal intervals should be >= ~1.8s
    assert.ok(interval > 0.1 && interval < 8.0, `blink interval out of range: ${interval}`);
  }
});

test("double blink can occur (probabilistic but deterministic seed)", () => {
  // Find a seed that produces a double blink in 30s window.
  let found = false;
  for (let seed = 0; seed < 40 && !found; seed += 1) {
    const state = createFacialRigState({ seed, hasMorphBlink: true, role: "walker" });
    const out = createFacialRigOutput();
    const ctx = { t: 0, dt: 1 / 60, reducedMotion: false, distance: 1, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 100, observerZ: 100, role: "walker" };
    let blinkEvents = [];
    let wasOpen = true;
    for (let i = 0; i < 60 * 30; i += 1) {
      ctx.t += 1 / 60;
      stepFacialRig(state, ctx, out);
      const closed = out.blinkL > 0.6;
      if (closed && wasOpen) { blinkEvents.push(ctx.t); wasOpen = false; }
      if (!closed && out.blinkL < 0.1) wasOpen = true;
    }
    for (let i = 1; i < blinkEvents.length; i += 1) {
      if ((blinkEvents[i] - blinkEvents[i - 1]) < 0.8) { found = true; break; }
    }
  }
  assert.ok(found, "expected at least one deterministic double-blink across seeds");
});

test("reflexive blink triggers on large gaze shift", () => {
  const state = createFacialRigState({ seed: 11, hasMorphBlink: true, role: "walker" });
  const out = createFacialRigOutput();
  const ctx = { t: 5, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 100, observerZ: 100, role: "walker" };
  // settle
  runSteps(state, ctx, out, 120);
  // Establish baseline then force a large target jump (>18 deg).
  state.lastGazeYawForBlink = 0;
  state.lastGazePitchForBlink = 0;
  state.gazeTargetYaw = 0.6; // ~34 deg
  state.gazeTargetPitch = 0;
  state.nextSaccadeAt = ctx.t + 999; // prevent scheduled blink from interfering
  state.blinkStart = -999;
  let maxBlink = 0;
  for (let i = 0; i < 40; i += 1) {
    ctx.t += 1 / 60;
    stepFacialRig(state, ctx, out);
    if (out.blinkL > maxBlink) maxBlink = out.blinkL;
  }
  assert.ok(maxBlink > 0.3, `expected reflex blink on >18deg shift, got ${maxBlink}`);
});

test("saccade-vs-fixation: gaze target changes are not every frame", () => {
  const state = createFacialRigState({ seed: 5, hasMorphBlink: true, role: "walker" });
  const out = createFacialRigOutput();
  const ctx = { t: 0, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 100, observerZ: 100, role: "walker" };
  let changes = 0;
  let lastTarget = 0;
  for (let i = 0; i < 300; i += 1) {
    ctx.t += 1 / 60;
    stepFacialRig(state, ctx, out);
    if (Math.abs(state.gazeTargetYaw - lastTarget) > 0.001) {
      changes += 1;
      lastTarget = state.gazeTargetYaw;
    }
  }
  // Should change sometimes (saccades) but not 300 times.
  assert.ok(changes >= 2 && changes < 120, `expected saccadic updates, got ${changes}`);
});

test("eyelid pitch droop increases blink when looking down", () => {
  const state = createFacialRigState({ seed: 2, hasMorphBlink: true, role: "walker" });
  const out = createFacialRigOutput();
  const ctx = { t: 10, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 0, observerZ: 2, observerY: 1.6, role: "walker" };
  // Force gaze pitch down.
  state.gazeYaw.x = 0; state.gazePitch.x = 0.2; state.gazeTargetYaw = 0; state.gazeTargetPitch = 0.2;
  state.nextBlinkAt = 999; state.blinkStart = -999; state.blinkAmount = 0;
  stepFacialRig(state, ctx, out);
  const downBlink = out.blinkL;
  state.gazePitch.x = -0.15; state.gazeTargetPitch = -0.15; state.blinkAmount = 0; state.blinkStart = -999;
  stepFacialRig(state, ctx, out);
  const upBlink = out.blinkL;
  assert.ok(downBlink > upBlink, `expected down droop > up (${downBlink} vs ${upBlink})`);
});

test("social glance activates in close forward cone and then enforces look-away break", () => {
  const state = createFacialRigState({ seed: 9, hasMorphBlink: true, role: "walker" });
  const out = createFacialRigOutput();
  const ctx = { t: 10, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 0, observerY: 1.6, observerZ: 2.0, role: "walker" };
  state.socialCooldownUntil = 0;
  let sawSocial = false;
  for (let i = 0; i < 240; i += 1) {
    ctx.t += 1 / 60;
    ctx.distance = 2.0;
    stepFacialRig(state, ctx, out);
    if (out.socialActive) { sawSocial = true; break; }
  }
  assert.ok(sawSocial, "expected social glance to activate");

  // After glance ends, look-away break should block immediate re-trigger.
  const breakUntil = state.socialLookAwayUntil;
  assert.ok(breakUntil > ctx.t + 2.0, "look-away break should last several seconds");

  // During break, no social activation even if observer remains close/front.
  let socialDuringBreak = false;
  for (let i = 0; i < 120; i += 1) {
    ctx.t += 1 / 60;
    if (ctx.t >= breakUntil) break;
    stepFacialRig(state, ctx, out);
    if (out.socialActive) socialDuringBreak = true;
  }
  assert.equal(socialDuringBreak, false);
});

test("LOD gating: >16m or off-frustum skips, 7-16m blinks only", () => {
  assert.equal(resolveFacialLod(3, true), FACIAL_LOD_FULL);
  assert.equal(resolveFacialLod(7, true), FACIAL_LOD_FULL);
  assert.equal(resolveFacialLod(7.01, true), FACIAL_LOD_MID);
  assert.equal(resolveFacialLod(16, true), FACIAL_LOD_MID);
  assert.equal(resolveFacialLod(16.01, true), FACIAL_LOD_SKIP);
  assert.equal(resolveFacialLod(2, false), FACIAL_LOD_SKIP);

  const state = createFacialRigState({ seed: 1, hasMorphBlink: true, role: "walker" });
  const out = createFacialRigOutput();
  const ctx = { t: 0, dt: 1 / 60, reducedMotion: false, distance: 20, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 0, observerZ: 0, role: "walker" };
  stepFacialRig(state, ctx, out);
  assert.equal(out.lod, FACIAL_LOD_SKIP);
  assert.equal(out.blinkL, 0);
  assert.equal(out.gazeYaw, 0);
});

test("reducedMotion freezes gaze/saccades/head sway and blink", () => {
  const state = createFacialRigState({ seed: 4, hasMorphBlink: true, role: "walker" });
  const out = createFacialRigOutput();
  const ctx = { t: 0, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 1, observerZ: 2, role: "walker" };
  runSteps(state, ctx, out, 120);
  ctx.reducedMotion = true;
  stepFacialRig(state, ctx, out);
  const snap = { ...out };
  runSteps(state, ctx, out, 120);
  assert.equal(out.gazeYaw, 0);
  assert.equal(out.gazePitch, 0);
  assert.equal(out.headYaw, 0);
  assert.equal(out.headPitch, 0);
  assert.equal(out.blinkL, 0);
  assert.equal(out.lod, snap.lod);
});

test("morph mapping supports L/R and symmetric fallback and avoids double-blink guard path", () => {
  const out = createFacialRigOutput();
  out.useMorphBlink = true;
  out.blinkL = 0.7; out.blinkR = 0.6;
  out.jawOpen = 0.2;
  out.mouthSmile = 0.3;
  out.mouthFrown = 0.1;

  // Symmetric-only mesh (like man_smoker)
  const symDict = { eyeBlinkLeft: 0, eyeBlinkRight: 1, jawOpen: 2, mouthSmile: 3, mouthFrown: 4, browInnerUp: 5 };
  const symInfl = [0, 0, 0, 0, 0, 0];
  applyMorphWeights(symDict, symInfl, out, { symmetricSmile: true, symmetricFrown: true });
  assert.equal(symInfl[0], 0.7);
  assert.equal(symInfl[1], 0.6);
  assert.equal(symInfl[2], 0.2);
  assert.equal(symInfl[3], 0.3);
  assert.equal(symInfl[4], 0.1);

  // L/R mesh
  const lrDict = { eyeBlinkLeft: 0, eyeBlinkRight: 1, mouthSmileLeft: 2, mouthSmileRight: 3, mouthFrownLeft: 4, mouthFrownRight: 5 };
  const lrInfl = [0, 0, 0, 0, 0, 0];
  out.mouthSmileL = 0.25; out.mouthSmileR = 0.2; out.mouthFrownL = 0.05; out.mouthFrownR = 0.04;
  applyMorphWeights(lrDict, lrInfl, out);
  assert.equal(lrInfl[2], 0.25);
  assert.equal(lrInfl[3], 0.2);
  assert.equal(lrInfl[4], 0.05);
  assert.equal(lrInfl[5], 0.04);

  // Morph blink guard: when useMorphBlink is false, do not touch blink morphs.
  const guardDict = { eyeBlinkLeft: 0, eyeBlinkRight: 1 };
  const guardInfl = [0.9, 0.9];
  out.useMorphBlink = false;
  out.blinkL = 1; out.blinkR = 1;
  applyMorphWeights(guardDict, guardInfl, out);
  assert.equal(guardInfl[0], 0.9);
  assert.equal(guardInfl[1], 0.9);
});

test("facial rig outputs remain finite (no NaNs)", () => {
  const state = createFacialRigState({ seed: 123, hasMorphBlink: true, role: "smoker" });
  const out = createFacialRigOutput();
  const ctx = { t: 0, dt: 1 / 60, reducedMotion: false, distance: 2, isVisible: true, charX: 0, charZ: 0, charYaw: 0, observerX: 1, observerY: 1.6, observerZ: 1, role: "smoker", isSmokingClipActive: true, puffAmount: 0.5, smokingPhase: 0.3 };
  for (let i = 0; i < 600; i += 1) {
    ctx.t += 1 / 60;
    ctx.puffAmount = (Math.sin(ctx.t) + 1) * 0.5;
    ctx.smokingPhase = (ctx.t % 4.43) / 4.43;
    stepFacialRig(state, ctx, out);
    for (const [k, v] of Object.entries(out)) {
      if (typeof v === "number") assert.ok(Number.isFinite(v), `${k} not finite at step ${i}`);
    }
  }
});
