import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CANNON from "../public/vendor/cannon-es/cannon-es.js";

import {
  BROOKLYN_DOOR_SPECS,
  DOOR_COLLIDER_OPEN_THRESHOLD,
  createDoorSystemState,
  toggleDoorState,
  stepDoorSystem,
  getDoorColliderSpec,
  findNearestInteractableDoor
} from "../public/src/three/brooklyn-doors.js";
import {
  PIANO_APARTMENT_BOUNDS,
  PIANO_STAIR_SPEC,
  PIANO_LANDING_SLAB,
  PIANO_ROOM_SLAB,
  PIANO_VESTIBULE_SLAB,
  isPointInPianoApartment,
  samplePianoEnvelope
} from "../public/src/three/brooklyn-piano-apartment.js";
import {
  computePianoRoomAcoustics,
  createBrooklynAudioEngine
} from "../public/src/audio/brooklyn-audio.js";
import { createBrooklynPhysicsWorld } from "../public/src/three/physics-world.js";

const atlantic = JSON.parse(readFileSync(new URL("../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8"));
const pianoEnvelope = JSON.parse(readFileSync(new URL("../public/assets/audio/piano-envelope.json", import.meta.url), "utf8"));

test("hinged doors default closed on stairwell & apartment, ease open, and toggle AABB collider", () => {
  assert.equal(BROOKLYN_DOOR_SPECS.length, 6);
  const sys = createDoorSystemState();
  const stair = sys.doors.get("stairwell-street-door");
  const apt = sys.doors.get("apartment-entry-door");
  assert.equal(stair.isOpen, false);
  assert.equal(apt.isOpen, false);
  assert.ok(getDoorColliderSpec(stair), "closed stairwell door blocks passage");
  assert.ok(getDoorColliderSpec(apt), "closed apartment door blocks passage");

  toggleDoorState(sys, "apartment-entry-door", true);
  for (let i = 0; i < 40; i += 1) stepDoorSystem(sys, 0.05);
  assert.ok(apt.openAmount >= DOOR_COLLIDER_OPEN_THRESHOLD);
  assert.equal(getDoorColliderSpec(apt), null, "open apartment door clears collider");

  const near = findNearestInteractableDoor(sys, [-11.4, 3.55 + 1.65, -10.5]);
  assert.equal(near?.id, "apartment-entry-door");

  // Storefront door auto-pushes open when player approaches
  const barber = sys.doors.get("door-empire-barber");
  assert.equal(barber.isOpen, false);
  stepDoorSystem(sys, 0.1, { playerPos: [-6.1, 1.65, -7.0] });
  assert.equal(barber.isOpen, true);
  assert.ok(barber.openAmount > 0.2);
});

test("staircase ramp climbs smoothly from 0.19m to 3.55m and Y-filtering isolates 2nd floor", () => {
  const phys = createBrooklynPhysicsWorld({
    CANNON,
    worldData: atlantic,
    parallelEnabled: true,
    seamlessWalkInIds: ["empire-barber"]
  });
  phys.addWalkableSurface(PIANO_VESTIBULE_SLAB);
  phys.addWalkableSurface(PIANO_STAIR_SPEC);
  phys.addWalkableSurface(PIANO_LANDING_SLAB);
  phys.addWalkableSurface(PIANO_ROOM_SLAB);
  // Add a ground-only furniture collider underneath the 2nd-floor room
  phys.setDynamicCollider("test-ground-chair", {
    minX: -10.5, maxX: -9.5, minZ: -6.5, maxZ: -5.5, minY: 0.19, maxY: 1.2, kind: "chair"
  });
  // Ground level stays blocked by chair
  assert.equal(phys.isBlocked(-10.0, -6.0, 0.3, null, null, 0.19), true);
  // 2nd floor (feetY = 3.55) walks right over ground chair with zero blockage
  assert.equal(phys.isBlocked(-10.0, -6.0, 0.3, null, null, 3.55), false);

  // Climb from vestibule (-7.1, -10.8) westward up the ramp
  phys.setPlayerPose([-7.1, 1.65, -10.8], -Math.PI * 0.5);
  let lastY = 0;
  for (let i = 0; i < 65; i += 1) {
    const res = phys.stepPlayer(0.03, { forward: 1, strafe: 0, yaw: -Math.PI * 0.5 });
    assert.ok(res.surfaceY >= lastY - 0.05, `monotone climb at step ${i}: ${res.surfaceY} vs ${lastY}`);
    lastY = res.surfaceY;
  }
  assert.ok(lastY >= 3.45, `reached 2nd-floor landing height: ${lastY}`);
  assert.ok(phys.getPlayerPosition()[1] >= 5.0, "eye height elevated onto 2nd floor");

  assert.equal(phys.dispose() >= 0, true);
});

test("Audio_006.mp3 acoustics are strictly 0.0 outdoors/ground shops and active inside piano room", () => {
  const spots = [
    [0, 1.65, 19],      // Atlantic Ave spawn
    [-4, 1.65, -7],     // right outside Empire Barber
    [13, 1.65, -1],     // mid-block alley
    [26, 1.65, -40],    // Greenpoint pier
    [9.5, 1.84, -19],   // inside Corner Pharmacy
    [9.5, 1.84, -7],    // inside Needle & Groove
    [9.5, 1.84, 5],     // inside Marina Diner
    [-9.5, 1.84, -7]    // directly beneath piano room inside Empire Barber
  ];
  for (const pos of spots) {
    const ac = computePianoRoomAcoustics({ playerPos: pos, roomBounds: PIANO_APARTMENT_BOUNDS, doorOpenAmount: 1 });
    assert.equal(ac.gain, 0, `expected strictly 0.0 piano bleed at ${JSON.stringify(pos)}`);
    assert.equal(ac.insideRoom, false);
  }

  // On 2nd-floor landing far from closed door -> 0.0
  const landingFar = computePianoRoomAcoustics({
    playerPos: [-11.4, 5.20, -11.4],
    roomBounds: PIANO_APARTMENT_BOUNDS,
    doorOpenAmount: 0
  });
  assert.equal(landingFar.gain, 0);

  // Right at closed door jamb -> ultra-faint heavily muffled
  const landingJamb = computePianoRoomAcoustics({
    playerPos: [-11.4, 5.20, -10.3],
    roomBounds: PIANO_APARTMENT_BOUNDS,
    doorOpenAmount: 0
  });
  assert.ok(landingJamb.gain <= 0.025 && landingJamb.filterHz < 260);

  // Door swung open on landing -> audible bleed
  const landingOpen = computePianoRoomAcoustics({
    playerPos: [-11.4, 5.20, -10.5],
    roomBounds: PIANO_APARTMENT_BOUNDS,
    doorOpenAmount: 1
  });
  assert.ok(landingOpen.gain > 0.25 && landingOpen.filterHz > 5000);

  // Inside piano apartment -> full clarity
  assert.equal(isPointInPianoApartment(-9.5, 5.20, -6.0), true);
  const inside = computePianoRoomAcoustics({
    playerPos: [-9.5, 5.20, -6.0],
    roomBounds: PIANO_APARTMENT_BOUNDS,
    doorOpenAmount: 0
  });
  assert.equal(inside.insideRoom, true);
  assert.ok(inside.gain >= 0.7);
  assert.ok(inside.filterHz >= 12000);
});

test("piano-envelope.json validates and drives smooth pianist sync math", () => {
  assert.equal(pianoEnvelope.schemaVersion, 1);
  assert.equal(pianoEnvelope.sourceFile, "audio/Audio_006.mp3");
  assert.ok(pianoEnvelope.durationSeconds > 60);
  assert.ok(Array.isArray(pianoEnvelope.frames) && pianoEnvelope.frames.length > 500);

  const active = samplePianoEnvelope(pianoEnvelope, 12.0);
  assert.ok(active.timeScale >= 0.14 && active.timeScale <= 0.65);
  assert.ok(active.swayRad >= 0 && active.swayRad <= 0.08);

  const restFrame = pianoEnvelope.frames.find(f => f.rest);
  if (restFrame) {
    const restSample = samplePianoEnvelope(pianoEnvelope, restFrame.t);
    assert.equal(restSample.rest, true);
    assert.ok(restSample.timeScale < 0.2);
  }
});

test("door creak and piano audio bus dispose cleanly", () => {
  const mkParam = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const mkNode = () => ({
    connect(next) { return next || this; },
    disconnect() {},
    start() {},
    stop() {},
    gain: mkParam(),
    frequency: mkParam(),
    Q: mkParam(),
    positionX: mkParam(),
    positionY: mkParam(),
    positionZ: mkParam(),
    setPosition() {}
  });
  class MockCtx {
    constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = "running"; this.destination = mkNode(); this.listener = { positionX: mkParam(), positionY: mkParam(), positionZ: mkParam(), forwardX: mkParam(), forwardY: mkParam(), forwardZ: mkParam(), upX: mkParam(), upY: mkParam(), upZ: mkParam() }; }
    createGain() { return mkNode(); }
    createOscillator() { return mkNode(); }
    createBiquadFilter() { return mkNode(); }
    createPanner() { return mkNode(); }
    createBufferSource() { return mkNode(); }
    createBuffer(_ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    close() { return Promise.resolve(); }
    resume() { return Promise.resolve(); }
  }
  const engine = createBrooklynAudioEngine({ AudioContextCtor: MockCtx });
  assert.equal(engine.unlock(), true);
  assert.equal(engine.playDoorCreak(true), true);
  engine.update(0.05, { x: 0, y: 1.65, z: 19, mode: "exterior" });
  assert.equal(engine.getPianoGainTarget(), 0);
  engine.update(0.05, { x: -9.5, y: 5.20, z: -6.0, mode: "exterior", pianoDoorOpenAmount: 1 });
  assert.ok(engine.getPianoGainTarget() > 0.7);
  assert.equal(engine.dispose(), true);
});
