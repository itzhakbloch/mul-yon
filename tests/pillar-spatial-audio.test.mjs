import test from "node:test";
import assert from "node:assert/strict";

import {
  init,
  update,
  dispose,
  registerEmitter,
  setListener,
  setBus,
  getRenderPlan,
  registerZone
} from "../public/src/pillars/spatial-audio/index.js";
import {
  distanceAttenuation,
  computePan,
  computeDopplerPitch,
  vacuumExteriorGain
} from "../public/src/pillars/spatial-audio/attenuation.js";

function makeEmitter(id, overrides = {}) {
  return {
    id,
    bus: "spatial",
    position: { x: 0, y: 0, z: -5 },
    gain: 1,
    refDistance: 1,
    maxDistance: 20,
    rolloff: "inverse-clamped",
    priority: 10,
    loop: true,
    zoneId: null,
    occlusion: 0,
    ...overrides
  };
}

test("spatial-audio: panning is symmetric left/right", () => {
  const listener = { position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 } };
  const left = computePan(listener, { x: -5, y: 0, z: -5 });
  const right = computePan(listener, { x: 5, y: 0, z: -5 });
  assert.ok(left < 0);
  assert.ok(right > 0);
  assert.ok(Math.abs(Math.abs(left) - Math.abs(right)) < 0.0001);
  const center = computePan(listener, { x: 0, y: 0, z: -5 });
  assert.ok(Math.abs(center) < 0.0001);
});

test("spatial-audio: attenuation is monotonic and bounded", () => {
  const near = distanceAttenuation("inverse-clamped", 1, 1, 20);
  const mid = distanceAttenuation("inverse-clamped", 10, 1, 20);
  const far = distanceAttenuation("inverse-clamped", 19.9, 1, 20);
  const beyond = distanceAttenuation("inverse-clamped", 25, 1, 20);
  assert.equal(near, 1);
  assert.ok(mid < near);
  assert.ok(far < mid);
  assert.equal(beyond, 0);
  for (const model of ["linear", "inverse-clamped", "exponential"]) {
    const a = distanceAttenuation(model, 2, 1, 10);
    const b = distanceAttenuation(model, 5, 1, 10);
    const c = distanceAttenuation(model, 9, 1, 10);
    assert.ok(a >= b && b >= c);
    assert.ok(a <= 1 && c >= 0);
  }
});

test("spatial-audio: Doppler pitch is clamped safely", () => {
  const toward = computeDopplerPitch({
    speedOfSound: 343,
    listenerPosition: { x: 0, y: 0, z: 0 },
    sourcePosition: { x: 0, y: 0, z: -10 },
    listenerVelocity: { x: 0, y: 0, z: -100 },
    sourceVelocity: { x: 0, y: 0, z: 0 }
  });
  const away = computeDopplerPitch({
    speedOfSound: 343,
    listenerPosition: { x: 0, y: 0, z: 0 },
    sourcePosition: { x: 0, y: 0, z: -10 },
    listenerVelocity: { x: 0, y: 0, z: 100 },
    sourceVelocity: { x: 0, y: 0, z: 0 }
  });
  assert.ok(toward > 1);
  assert.ok(away < 1);
  assert.ok(toward <= 2);
  assert.ok(away >= 0.5);

  const extreme = computeDopplerPitch({
    speedOfSound: 343,
    listenerPosition: { x: 0, y: 0, z: 0 },
    sourcePosition: { x: 0, y: 0, z: -1 },
    listenerVelocity: { x: 0, y: 0, z: -999999 },
    sourceVelocity: { x: 0, y: 0, z: 0 }
  });
  assert.ok(extreme <= 2 && extreme >= 0.5);
});

test("spatial-audio: vacuum silences exterior sound but cockpit can be sealed", () => {
  assert.equal(vacuumExteriorGain("vacuum", "street"), 0);
  assert.equal(vacuumExteriorGain("street", "vacuum"), 0);
  assert.equal(vacuumExteriorGain("space-cockpit", "street"), 1);
  assert.equal(vacuumExteriorGain("street", "space-cockpit"), 1);
  assert.equal(vacuumExteriorGain("space-cockpit", "vacuum"), 0);
});

test("spatial-audio: voice budget caps active voices deterministically", () => {
  let p = init({ maxVoices: 3 });
  let res = setListener(p, { position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, environment: "street" });
  assert.equal(res.ok, true);
  p = res.pillar;
  for (let i = 0; i < 6; i += 1) {
    res = registerEmitter(p, makeEmitter(`e-${i}`, { position: { x: 0, y: 0, z: -2 - i }, priority: i }));
    assert.equal(res.ok, true);
    p = res.pillar;
  }
  const plan = getRenderPlan(p, { dtMs: 16 });
  assert.equal(plan.ok, true);
  const audible = plan.plan.voices.filter((v) => v.gain > 0 && v.reason !== "release");
  assert.ok(audible.length <= 3);
  const ids = audible.map((v) => v.id);
  assert.ok(ids.includes("e-5"));
  assert.ok(ids.includes("e-4"));
});

test("spatial-audio: underwater muffle and occlusion lower gain/brightness", () => {
  let p = init();
  let res = registerZone(p, { id: "pool", kind: "underwater", center: { x: 0, y: -2, z: 0 }, radius: 10, reverbSend: 0.2, lowpassHz: 1200, gainScale: 0.7 });
  assert.equal(res.ok, true);
  p = res.pillar;
  res = setListener(p, { position: { x: 0, y: -5, z: 0 }, forward: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, environment: "underwater" });
  p = res.pillar;
  res = registerEmitter(p, makeEmitter("under", { position: { x: 0, y: -5, z: -2 }, zoneId: "pool", occlusion: 0.8 }));
  p = res.pillar;
  const plan = getRenderPlan(p, { dtMs: 16 });
  const voice = plan.plan.voices.find((v) => v.id === "under");
  assert.ok(voice);
  assert.ok(voice.gain < 0.7);
  assert.ok(voice.lowpassHz < 5000);
});

test("spatial-audio: lifecycle init/update/dispose and error isolation", () => {
  let p = init();
  assert.equal(p.status, "ready");
  const reg = registerEmitter(p, makeEmitter("s1"));
  assert.equal(reg.ok, true);
  p = reg.pillar;
  const upd = update(p, 16);
  assert.equal(upd.ok, true);
  assert.equal(upd.pillar.status, "ready");
  assert.ok(upd.plan.voiceCount >= 1);
  p = upd.pillar;

  const bad = update(p, -1);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.pillar, p);

  const badBus = setBus(p, "nope", { gain: 0.2 });
  assert.equal(badBus.ok, false);

  const d1 = dispose(p);
  assert.equal(d1.ok, true);
  assert.equal(d1.pillar.status, "disposed");
  const d2 = dispose(d1.pillar);
  assert.equal(d2.ok, true);
  assert.equal(d2.code, "already-disposed");

  const after = registerEmitter(d1.pillar, makeEmitter("s2"));
  assert.equal(after.ok, false);
  assert.equal(after.code, "pillar-disposed");
});
