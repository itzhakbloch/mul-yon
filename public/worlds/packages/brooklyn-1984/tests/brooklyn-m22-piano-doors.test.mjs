import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { readFileSync } from "node:fs";
import * as CANNON from "../../../../vendor/cannon-es/cannon-es.js";
import * as THREE from "../../../../vendor/three/build/three.module.js";

import {
  BROOKLYN_DOOR_SPECS,
  DOOR_COLLIDER_OPEN_THRESHOLD,
  createDoorSystemState,
  toggleDoorState,
  stepDoorSystem,
  getDoorColliderSpec,
  findNearestInteractableDoor
} from "../src/scene/brooklyn-doors.js";
import {
  PIANO_APARTMENT_BOUNDS,
  PIANO_BLACK_KEY_COUNT,
  PIANO_KEYBOARD_LAYOUT,
  PIANO_MIDI_HIGH,
  PIANO_MIDI_LOW,
  PIANO_STAIR_SPEC,
  PIANO_LANDING_SLAB,
  PIANO_ROOM_SLAB,
  PIANO_VESTIBULE_SLAB,
  PIANO_WHITE_KEY_COUNT,
  PIANO_KEY_FINGER_RADIUS,
  PIANO_FRONT_RAIL_CLEARANCE,
  computePianistHandTargets,
  solveTwoBoneArmAngles,
  createBrooklynPianoApartment,
  createPianoPlaybackClock,
  fillPianoActiveTargets,
  isPointInPianoApartment,
  mapMidiToPianoKey,
  pianoKeyWorldZ,
  samplePianoActiveNotes,
  samplePianoEnvelope,
  summarisePianoHandCenters
} from "../src/scene/brooklyn-piano-apartment.js";
import {
  computePianoRoomAcoustics,
  createBrooklynAudioEngine
} from "../src/audio/brooklyn-audio.js";
import { createBrooklynPhysicsWorld } from "../src/scene/physics-world.js";

const atlantic = JSON.parse(readFileSync(new URL("../../../../../public/worlds/era/1980s/nyc/brooklyn/atlantic-ave.json", import.meta.url), "utf8"));
const pianoEnvelope = JSON.parse(readFileSync(new URL("../../../../../public/worlds/packages/brooklyn-1984/assets/audio/piano-envelope.json", import.meta.url), "utf8"));
const pianoNotes = JSON.parse(readFileSync(new URL("../../../../../public/worlds/packages/brooklyn-1984/assets/audio/piano-notes.json", import.meta.url), "utf8"));

test("hinged doors default closed on stairwell & apartment, ease open, and toggle AABB collider", () => {
  assert.equal(BROOKLYN_DOOR_SPECS.length, 8);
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
  assert.equal(pianoEnvelope.schemaVersion, 2);
  assert.equal(pianoEnvelope.sourceFile, "audio/Audio_006.mp3");
  assert.ok(pianoEnvelope.durationSeconds > 60);
  assert.ok(Array.isArray(pianoEnvelope.frames) && pianoEnvelope.frames.length > 500);
  assert.equal(pianoEnvelope.envelopeHz, 20);

  const active = samplePianoEnvelope(pianoEnvelope, 12.0);
  assert.ok(active.timeScale >= 0.14 && active.timeScale <= 0.65);
  assert.ok(active.swayRad >= 0 && active.swayRad <= 0.08);
  assert.ok(Number.isFinite(active.onset));
  assert.ok(Number.isFinite(active.centroidHz));
  assert.ok(Number.isInteger(active.dominantKey) && active.dominantKey >= 0 && active.dominantKey <= 51);

  const restFrame = pianoEnvelope.frames.find(f => f.rest);
  if (restFrame) {
    const restSample = samplePianoEnvelope(pianoEnvelope, restFrame.t);
    assert.equal(restSample.rest, true);
    assert.ok(restSample.timeScale === 0);
  }
});

test("piano-envelope v2 has strict opening silence and higher-register spectral features", () => {
  // Opening silence: frames from 0.0s until true first musical attack (~1.85-1.90s) must be rest/zero.
  const opening = pianoEnvelope.frames.filter(f => f.t < 1.85);
  assert.ok(opening.length >= 30, `expected >=30 opening frames, got ${opening.length}`);
  for (const f of opening) {
    assert.equal(f.rest, true, `expected rest at t=${f.t}`);
    assert.equal(f.energy, 0, `expected zero energy at t=${f.t}`);
    assert.equal(f.onset, 0, `expected zero onset at t=${f.t}`);
  }
  const firstActive = pianoEnvelope.frames.find(f => !f.rest);
  assert.ok(firstActive && firstActive.t >= 1.8 && firstActive.t <= 2.2, `first active t=${firstActive?.t}`);

  const activeFrames = pianoEnvelope.frames.filter(f => !f.rest);
  assert.ok(activeFrames.length > 100);
  const centroids = activeFrames.map(f => f.centroidHz).filter(Number.isFinite).sort((a, b) => a - b);
  const keys = activeFrames.map(f => f.dominantKey).filter(Number.isFinite).sort((a, b) => a - b);
  const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];
  const c10 = pct(centroids, 0.10);
  const c50 = pct(centroids, 0.50);
  const c90 = pct(centroids, 0.90);
  const k10 = pct(keys, 0.10);
  const k50 = pct(keys, 0.50);
  const k90 = pct(keys, 0.90);
  // Higher register than old dummy bassCenter=10..20.
  assert.ok(k50 > 20, `median dominantKey should be above old bass dummy (got ${k50})`);
  assert.ok(c50 > 250, `median centroidHz should be musical (got ${c50})`);
  assert.ok(c10 >= 0 && c90 < 5000, `centroid range unexpected ${c10}-${c90}`);
  assert.ok(k10 >= 0 && k90 <= 51, `dominantKey range unexpected ${k10}-${k90}`);
  // v2 fields present
  for (const f of activeFrames.slice(0, 20)) {
    assert.ok("lowEnergy" in f && "midEnergy" in f && "highEnergy" in f);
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

test("M34: server serves piano audio via no-suffix API route with clean binary headers", async (t) => {
  const port = 43180 + Math.floor(Math.random() * 400);
  const child = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port) },
    stdio: "ignore"
  });
  t.after(() => { try { child.kill(); } catch {} });

  const req = (headers = {}) => new Promise((resolve, reject) => {
    const r = http.get({ hostname: "127.0.0.1", port, path: "/api/world-audio/brooklyn-1984/piano", headers }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    r.on("error", reject);
  });

  let okRes = null;
  for (let i = 0; i < 30; i += 1) {
    try { okRes = await req(); break; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  assert.ok(okRes, "server responded");
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers["content-type"], "application/octet-stream");
  assert.equal(okRes.headers["x-content-type-options"], "nosniff");
  assert.equal(okRes.headers["cache-control"], "no-store");
  assert.equal(okRes.headers["content-disposition"], undefined);
  // M35: clean re-encoded MP3 (was 1180299 bytes with corrupt frame causing 1.85s decode truncation).
  assert.ok(Number(okRes.headers["content-length"]) > 1000000);
  assert.equal(okRes.body.length, Number(okRes.headers["content-length"]));
  // ID3 or MPEG sync header
  const head = okRes.body.slice(0, 3).toString("ascii");
  assert.ok(head === "ID3" || okRes.body[0] === 0xff, "expected MP3 header");
});

test("piano track time derives from AudioContext.currentTime (zero drift)", async () => {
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
    forwardX: mkParam(),
    forwardY: mkParam(),
    forwardZ: mkParam(),
    upX: mkParam(),
    upY: mkParam(),
    upZ: mkParam(),
    setPosition() {},
    setOrientation() {}
  });
  let mockCtx;
  class MockCtx {
    constructor() {
      mockCtx = this;
      this.currentTime = 100;
      this.sampleRate = 44100;
      this.state = "running";
      this.destination = mkNode();
      this.listener = { positionX: mkParam(), positionY: mkParam(), positionZ: mkParam(), forwardX: mkParam(), forwardY: mkParam(), forwardZ: mkParam(), upX: mkParam(), upY: mkParam(), upZ: mkParam(), setPosition() {}, setOrientation() {} };
    }
    createGain() { return mkNode(); }
    createOscillator() { return mkNode(); }
    createBiquadFilter() { return mkNode(); }
    createPanner() { return mkNode(); }
    createBufferSource() { return mkNode(); }
    createBuffer(_ch, len, sr) { return { duration: len / (sr || 44100), length: len, sampleRate: sr || 44100, getChannelData: () => new Float32Array(len) }; }
    decodeAudioData(_buf) { return Promise.resolve({ duration: 72.0, length: 72 * 44100, sampleRate: 44100, getChannelData: () => new Float32Array(72 * 44100) }); }
    close() { return Promise.resolve(); }
    resume() { return Promise.resolve(); }
  }

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) });
  try {
    const engine = createBrooklynAudioEngine({ AudioContextCtor: MockCtx });
    assert.equal(engine.unlock(), true);

    // Inside piano room: trigger load + start.
    engine.update(0.016, { x: -9.5, y: 5.20, z: -6.0, mode: "exterior", pianoDoorOpenAmount: 1 });
    await new Promise(r => setTimeout(r, 30));
    // Second update should start the source now that buffer is decoded.
    engine.update(0.016, { x: -9.5, y: 5.20, z: -6.0, mode: "exterior", pianoDoorOpenAmount: 1 });

    const t0 = engine.getPianoTrackTime();
    // Advance real audio clock by 5.0s, but feed mismatched tiny deltas (old bug would accumulate delta).
    mockCtx.currentTime += 5.0;
    for (let i = 0; i < 10; i += 1) {
      engine.update(0.016, { x: -9.5, y: 5.20, z: -6.0, mode: "exterior", pianoDoorOpenAmount: 1 });
    }
    const t1 = engine.getPianoTrackTime();
    const advanced = (t1 - t0 + 72) % 72;
    // Should reflect ~5s of AudioContext time, not 10*0.016=0.16s.
    assert.ok(advanced > 4.8 && advanced < 5.2, `expected ~5s advance from AudioContext clock, got ${advanced}`);

    // When suspended/not running, time must not advance.
    mockCtx.state = "suspended";
    const tSuspended = engine.getPianoTrackTime();
    mockCtx.currentTime += 3.0;
    const tSuspended2 = engine.getPianoTrackTime();
    assert.equal(tSuspended2, tSuspended);

    engine.dispose();
    // Verify door open slowdown hook via getDoorRateScale
    const sysSlow = createDoorSystemState();
    const sysFast = createDoorSystemState();
    toggleDoorState(sysSlow, "bedroom-stairwell-door", true);
    toggleDoorState(sysFast, "bedroom-stairwell-door", true);
    stepDoorSystem(sysSlow, 0.08, { getDoorRateScale: () => 0.42 });
    stepDoorSystem(sysFast, 0.08, { getDoorRateScale: () => 1.0 });
    assert.ok(
      sysSlow.doors.get("bedroom-stairwell-door").openAmount < sysFast.doors.get("bedroom-stairwell-door").openAmount,
      "door opens slower while loading"
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("M28: empire-barber stair partition isolates ground floor while open 2nd-floor door allows full entry/exit", () => {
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
  // Real empire-barber.glb col_stair_partition, col_wall_back, col_wall_side_b, and col_wall_side_a bounds.
  phys.setBuildingSmartColliders("empire-barber", [
    { id: "col_stair_partition", tag: "wall", blocksPlayer: true, aabb: { minX: -12.25, maxX: -6.75, minZ: -9.98, maxZ: -9.86, minY: 0.19, maxY: 3.42 } },
    { id: "col_wall_back", tag: "wall", blocksPlayer: true, aabb: { minX: -12.50, maxX: -12.25, minZ: -12.0, maxZ: -2.0, minY: 0.0, maxY: 12.0 } },
    { id: "col_wall_side_b", tag: "wall", blocksPlayer: true, aabb: { minX: -12.50, maxX: -6.50, minZ: -12.0, maxZ: -11.75, minY: 0.0, maxY: 12.0 } },
    { id: "col_wall_side_a", tag: "wall", blocksPlayer: true, aabb: { minX: -12.50, maxX: -6.50, minZ: -2.25, maxZ: -2.0, minY: 0.0, maxY: 12.0 } }
  ]);
  phys.setDynamicCollider("piano-apt-part-east", {
    minX: -10.85, maxX: -6.75, minZ: -10.02, maxZ: -9.80, minY: 3.55, maxY: 6.30, kind: "wall"
  });
  phys.setDynamicCollider("piano-apt-part-west", {
    minX: -12.30, maxX: -11.95, minZ: -10.02, maxZ: -9.80, minY: 3.55, maxY: 6.30, kind: "wall"
  });

  const doorSys = createDoorSystemState();
  const aptDoor = doorSys.doors.get("apartment-entry-door");
  const syncDoor = () => phys.setDynamicCollider("door-apartment-entry-door", getDoorColliderSpec(aptDoor));
  syncDoor();

  // Climb from stairwell vestibule onto 2nd-floor landing
  phys.setPlayerPose([-7.1, 1.84, -10.8], -Math.PI * 0.5);
  for (let i = 0; i < 90; i += 1) {
    phys.stepPlayer(0.03, { forward: 1, strafe: 0, yaw: -Math.PI * 0.5 });
  }
  const onLanding = phys.getPlayerPosition();
  assert.ok(onLanding[1] >= 5.0 && onLanding[0] <= -11.0, `reached landing: ${JSON.stringify(onLanding)}`);

  // Closed door blocks crossing into room (Z stays < -9.90)
  phys.setPlayerPose([-11.4, 3.55 + 1.65, -10.6], Math.PI);
  for (let i = 0; i < 30; i += 1) {
    phys.stepPlayer(0.03, { forward: 1, strafe: 0, yaw: Math.PI });
  }
  assert.ok(phys.getPlayerPosition()[2] < -9.90, "closed apartment door blocks entry");

  // Open door allows effortless walk deep into piano room and back out
  toggleDoorState(doorSys, "apartment-entry-door", true);
  for (let i = 0; i < 40; i += 1) stepDoorSystem(doorSys, 0.05);
  syncDoor();
  for (let i = 0; i < 40; i += 1) {
    phys.stepPlayer(0.03, { forward: 1, strafe: 0, yaw: Math.PI });
  }
  const insideRoom = phys.getPlayerPosition();
  assert.ok(insideRoom[2] >= -7.5 && insideRoom[1] >= 5.0, `walked deep into piano room: ${JSON.stringify(insideRoom)}`);

  for (let i = 0; i < 55; i += 1) {
    phys.stepPlayer(0.03, { forward: 1, strafe: 0, yaw: 0 });
  }
  const backOut = phys.getPlayerPosition();
  assert.ok(backOut[2] <= -10.2 && backOut[1] >= 5.0, `walked cleanly back onto landing: ${JSON.stringify(backOut)}`);
  phys.dispose();
});

test("M28: brooklyn-audio decodes Audio_006.mp3 via fetch + decodeAudioData and stops on exit", async () => {
  const mkParam = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  let stops = 0;
  let decodes = 0;
  let fetches = 0;
  const mkNode = () => ({
    connect(next) { return next || this; },
    disconnect() {},
    start() {},
    stop() { stops += 1; },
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
    decodeAudioData() { decodes += 1; return Promise.resolve({ duration: 120 }); }
    close() { return Promise.resolve(); }
    resume() { return Promise.resolve(); }
  }
  const prevFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    fetches += 1;
    return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(64) };
  };
  try {
    const engine = createBrooklynAudioEngine({ AudioContextCtor: MockCtx });
    assert.equal(engine.unlock(), true);
    engine.update(0.1, { x: -9.5, y: 5.20, z: -6.0, mode: "exterior", pianoDoorOpenAmount: 1 });
    await new Promise(r => setTimeout(r, 25));
    assert.equal(fetches, 1);
    assert.equal(decodes, 1);
    // Advance outdoors > 1.5s to verify source stops cleanly.
    for (let i = 0; i < 20; i += 1) {
      engine.update(0.1, { x: 0, y: 1.65, z: 19, mode: "exterior", pianoDoorOpenAmount: 0 });
    }
    assert.ok(stops >= 1, "piano source stops when silent outdoors");
    engine.dispose();
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("M36b: exact 88-key MIDI map (21..108) with zero off-by-one and bass-left/treble-right orientation", () => {
  assert.equal(PIANO_MIDI_LOW, 21);
  assert.equal(PIANO_MIDI_HIGH, 108);
  assert.equal(PIANO_WHITE_KEY_COUNT, 52);
  assert.equal(PIANO_BLACK_KEY_COUNT, 36);
  // Boundary keys
  assert.deepEqual(mapMidiToPianoKey(21), { midi: 21, type: "white", index: 0 });
  assert.deepEqual(mapMidiToPianoKey(108), { midi: 108, type: "white", index: 51 });
  assert.equal(mapMidiToPianoKey(20), null);
  assert.equal(mapMidiToPianoKey(109), null);
  // Known black keys around middle C
  assert.deepEqual(mapMidiToPianoKey(22), { midi: 22, type: "black", index: 0, whiteLeftIndex: 0 }); // A#0
  assert.deepEqual(mapMidiToPianoKey(61), { midi: 61, type: "black", index: 16, whiteLeftIndex: 23 }); // C#4 after C4 (white 23)
  assert.deepEqual(mapMidiToPianoKey(60), { midi: 60, type: "white", index: 23 }); // C4 (52 white keys from A0)
  // Full-range coverage: every MIDI 21..108 maps once, whites 0..51 and blacks 0..35 are a permutation.
  const whiteSeen = new Set();
  const blackSeen = new Set();
  const worldZs = [];
  for (let midi = 21; midi <= 108; midi += 1) {
    const m = mapMidiToPianoKey(midi);
    assert.ok(m, `midi ${midi} mapped`);
    if (m.type === "white") {
      assert.ok(!whiteSeen.has(m.index), `duplicate white ${m.index}`);
      whiteSeen.add(m.index);
      assert.ok(m.index >= 0 && m.index < 52);
    } else {
      assert.ok(!blackSeen.has(m.index), `duplicate black ${m.index}`);
      blackSeen.add(m.index);
      assert.ok(m.index >= 0 && m.index < 36);
    }
    worldZs.push(pianoKeyWorldZ(midi));
  }
  assert.equal(whiteSeen.size, 52);
  assert.equal(blackSeen.size, 36);
  // Bass A0 -> +Z (pianist's left), treble C8 -> -Z (pianist's right); monotonic decreasing.
  const a0z = pianoKeyWorldZ(21);
  const c8z = pianoKeyWorldZ(108);
  assert.ok(a0z > PIANO_APARTMENT_BOUNDS.pianoWorldPos[2], "A0 must sit on pianist-left (+Z) side");
  assert.ok(c8z < PIANO_APARTMENT_BOUNDS.pianoWorldPos[2], "C8 must sit on pianist-right (-Z) side");
  for (let i = 1; i < worldZs.length; i += 1) {
    assert.ok(worldZs[i] < worldZs[i - 1], `bass->treble Z monotonically decreases at midi ${21 + i}`);
  }
  // Key geometry clears the GLB tray front plane (0.305) and lid sits proud.
  assert.ok(PIANO_KEYBOARD_LAYOUT.keyFrontZ >= 0.308);
  assert.ok(PIANO_KEYBOARD_LAYOUT.keyTopZ > 0.732);
});

test("M36b: cleaned piano-notes.json has no ghost note in 0..1.85s opening silence", () => {
  assert.equal(pianoNotes.noteCount, pianoNotes.notes.length);
  assert.equal(pianoNotes.notes.length, 669);
  assert.ok(pianoNotes.firstNoteSeconds >= 1.85, `firstNoteSeconds=${pianoNotes.firstNoteSeconds}`);
  assert.ok(pianoNotes.firstNoteSeconds < 2.0);
  const early = pianoNotes.notes.filter(n => n.t < 1.85);
  assert.equal(early.length, 0, "no phantom notes during digital silence");
  // Zero active notes & zero key targets during opening silence (t=0.12s, 0.5s, 1.5s)
  for (const t of [0.1211, 0.5, 1.2, 1.8]) {
    assert.equal(samplePianoActiveNotes(pianoNotes, t).length, 0, `no active notes at ${t}`);
    const out = {
      whiteTargets: new Float32Array(PIANO_WHITE_KEY_COUNT),
      blackTargets: new Float32Array(PIANO_BLACK_KEY_COUNT),
      activeMidis: new Int16Array(8)
    };
    fillPianoActiveTargets(pianoNotes, t, out);
    assert.equal(out.activeCount, 0);
    assert.equal(out.whiteTargets.reduce((a, b) => a + b, 0), 0);
    assert.equal(out.blackTargets.reduce((a, b) => a + b, 0), 0);
  }
});

test("M36b: active chord keys match real piano-notes.json events at the first chord (t=1.95s)", () => {
  const active = samplePianoActiveNotes(pianoNotes, 1.95);
  const midis = active.map(n => n.midi).sort((a, b) => a - b);
  assert.deepEqual(midis, [57, 60, 64, 81]);
  for (const n of active) {
    const mapped = mapMidiToPianoKey(n.midi);
    assert.ok(mapped, `mapped ${n.midi}`);
    assert.equal(mapped.type, n.type);
    assert.equal(mapped.index, n.index);
  }
  const out = {
    whiteTargets: new Float32Array(PIANO_WHITE_KEY_COUNT),
    blackTargets: new Float32Array(PIANO_BLACK_KEY_COUNT),
    activeMidis: new Int16Array(16)
  };
  fillPianoActiveTargets(pianoNotes, 1.95, out);
  assert.equal(out.activeCount, 4);
  const pressed = [];
  for (let i = 0; i < 52; i += 1) if (out.whiteTargets[i] > 0) pressed.push({ type: "white", index: i });
  for (let i = 0; i < 36; i += 1) if (out.blackTargets[i] > 0) pressed.push({ type: "black", index: i });
  // A3=57 (white 21), C4=60 (white 23), E4=64 (white 25), A5=81 (white 35)
  assert.deepEqual(pressed.map(p => p.index).sort((a, b) => a - b), [21, 23, 25, 35]);
  assert.ok(pressed.every(p => p.type === "white"));
  // Hand-region centers track bass vs treble real notes
  const hands = summarisePianoHandCenters(active);
  assert.equal(hands.bassCount, 1);
  assert.equal(hands.trebleCount, 3);
  assert.ok(hands.bassMidi < hands.trebleMidi);
  assert.ok(hands.overallNorm > 0 && hands.overallNorm < 1);
  // A later black-key chord should light exact black key slots too (no off-by-one).
  let blackHit = null;
  for (let t = 2.0; t < 71.9 && !blackHit; t += 0.25) {
    const act = samplePianoActiveNotes(pianoNotes, t);
    const b = act.find(n => n.type === "black");
    if (b) blackHit = { t, b };
  }
  assert.ok(blackHit, "expected at least one black-key note in transcription");
  const out2 = {
    whiteTargets: new Float32Array(PIANO_WHITE_KEY_COUNT),
    blackTargets: new Float32Array(PIANO_BLACK_KEY_COUNT),
    activeMidis: new Int16Array(16)
  };
  fillPianoActiveTargets(pianoNotes, blackHit.t, out2);
  assert.ok(out2.blackTargets[blackHit.b.index] > 0, "black target mapped exactly");
});

test("M37a: piano playback fallback clock advances while silent/suspended and resyncs to AudioContext", () => {
  const clock = createPianoPlaybackClock({ durationSeconds: 73.82 });
  // Suspended/muted/headless: advances smoothly instead of freezing at 0
  const s1 = clock.step({ dt: 0.05, audioTrackTime: 0, audioClockRunning: false });
  const s2 = clock.step({ dt: 0.05, audioTrackTime: 0, audioClockRunning: false });
  assert.equal(s1.mode, "fallback");
  assert.equal(s2.mode, "fallback");
  assert.ok(s2.time > s1.time && s2.time > 0.09);

  // AudioContext begins running -> immediately resyncs with zero drift
  const a1 = clock.step({ dt: 0.016, audioTrackTime: 12.5, audioClockRunning: true });
  assert.equal(a1.mode, "audio");
  assert.ok(Math.abs(a1.time - 12.5) < 1e-6);

  // Audio drops back to suspended -> continues smoothly from last synced time
  const f1 = clock.step({ dt: 0.05, audioTrackTime: 0, audioClockRunning: false });
  assert.equal(f1.mode, "fallback");
  assert.ok(Math.abs(f1.time - 12.55) < 1e-6);

  // Reduced motion freezes playback time cleanly
  const rm = clock.step({ dt: 0.05, audioTrackTime: 0, audioClockRunning: false, reducedMotion: true });
  assert.equal(rm.mode, "reduced-motion");
  assert.ok(Math.abs(rm.time - 12.55) < 1e-6);
});

test("M37c: pianist 2-bone IK enforces hard keytop floor clamp, silence hover, and front-rail clearance", () => {
  const keyTopWorldY = PIANO_APARTMENT_BOUNDS.pianoWorldPos[1] + PIANO_KEYBOARD_LAYOUT.keyTopZ;
  const keyFrontWorldX = PIANO_APARTMENT_BOUNDS.pianoWorldPos[0] + PIANO_KEYBOARD_LAYOUT.keyFrontZ;

  const active = computePianistHandTargets({ bassMidi: 48, trebleMidi: 72, resting: false });
  assert.ok(active.left[1] >= keyTopWorldY + PIANO_KEY_FINGER_RADIUS, "left hand never sinks below keytop");
  assert.ok(active.right[1] >= keyTopWorldY + PIANO_KEY_FINGER_RADIUS, "right hand never sinks below keytop");
  assert.ok(active.left[0] >= keyFrontWorldX + PIANO_FRONT_RAIL_CLEARANCE, "wrists stay clear of front rail");
  assert.ok(active.left[2] > active.right[2], "bass hand sits left (+Z) of treble hand (-Z)");

  const rest = computePianistHandTargets({ bassMidi: 48, trebleMidi: 72, resting: true });
  assert.ok(rest.left[1] >= active.left[1] + 0.02, "silence hovers relaxed above keys");

  const ik = solveTwoBoneArmAngles(0.28, 0.25, 0.42);
  assert.equal(ik.clamped, false);
  assert.ok(ik.upperAngle > 0 && ik.elbowBend > 0);
  const ikClamped = solveTwoBoneArmAngles(0.28, 0.25, 5.0);
  assert.equal(ikClamped.clamped, true);
  assert.ok(ikClamped.distance < 0.53);
});

test("Stage 4A: piano apartment disposeFurnishings disposes tracked furnishings, protects shared persistent man_suit, and is idempotent", async () => {
  const parent = new THREE.Group();
  const trackSpy = (label, res, bucket) => {
    const orig = typeof res.dispose === "function" ? res.dispose.bind(res) : () => {};
    let calls = 0;
    res.dispose = () => {
      calls += 1;
      bucket.push({ label, calls });
      return orig();
    };
    return () => calls;
  };

  const propDisposals = [];
  const makePropRoot = (label) => {
    const root = new THREE.Group();
    const tex = new THREE.Texture();
    const mat = new THREE.MeshStandardMaterial({ map: tex });
    const geo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    root.add(new THREE.Mesh(geo, mat));
    const texCalls = trackSpy(`${label}:tex`, tex, propDisposals);
    const matCalls = trackSpy(`${label}:mat`, mat, propDisposals);
    const geoCalls = trackSpy(`${label}:geo`, geo, propDisposals);
    return { root, texCalls, matCalls, geoCalls };
  };
  const pianoProp = makePropRoot("piano");
  const benchProp = makePropRoot("bench");

  const sharedDisposals = [];
  const sharedRoot = new THREE.Group();
  const sharedTex = new THREE.Texture();
  const sharedMat = new THREE.MeshStandardMaterial({ map: sharedTex });
  const sharedGeo = new THREE.BoxGeometry(0.4, 1.7, 0.3);
  sharedRoot.add(new THREE.Mesh(sharedGeo, sharedMat));
  const sharedTexCalls = trackSpy("man_suit:tex", sharedTex, sharedDisposals);
  const sharedMatCalls = trackSpy("man_suit:mat", sharedMat, sharedDisposals);
  const sharedGeoCalls = trackSpy("man_suit:geo", sharedGeo, sharedDisposals);

  const stubClip = new THREE.AnimationClip("piano_playing", 1.0, []);
  const clipCalls = [];
  const rawGetClipCalls = [];
  const apt = createBrooklynPianoApartment({
    THREE,
    SkeletonUtils: { clone: src => src.clone(true) },
    parent,
    assetLoader: {
      loadOptionalGltf: async id => {
        if (id === "brooklyn-prop-upright-piano") return pianoProp.root;
        if (id === "brooklyn-prop-piano-bench") return benchProp.root;
        return null;
      }
    },
    animationLibrary: {
      isLoaded: () => true,
      getClip: name => {
        rawGetClipCalls.push(name);
        return name === "piano_playing" ? stubClip : null;
      },
      getClipForTarget: (name, targetRest) => {
        clipCalls.push({ name, targetRest });
        return stubClip;
      }
    },
    getSourceCharacter: label => (label === "man_suit" ? sharedRoot : null)
  });

  await apt.loadFurnishings();
  await new Promise(resolve => setTimeout(resolve, 0));
  apt.update(0.016, 1.0, { reducedMotion: false });
  assert.equal(apt.getPianistState().propsLoaded, true);
  assert.equal(apt.getPianistState().loaded, true);
  // The pianist clip must come from the retargeted per-target clip map.
  assert.equal(clipCalls.length, 1, "getClipForTarget must be used for piano_playing");
  assert.equal(clipCalls[0].name, "piano_playing");
  assert.ok(clipCalls[0].targetRest, "getClipForTarget must receive the target rest pose");
  assert.equal(rawGetClipCalls.includes("piano_playing"), false, "raw getClip must not be used for the pianist");

  const aptGroup = parent.getObjectByName("brooklyn-piano-apartment");
  assert.ok(aptGroup, "apartment shell mounted");
  const furnishingsGroup = aptGroup.getObjectByName("brooklyn-piano-furnishings");
  assert.ok(furnishingsGroup, "furnishings group mounted");

  // Record shell trim material before disposing furnishings (shared by casings & picture frames).
  const threshold = aptGroup.getObjectByName("piano-apt-threshold-saddle");
  assert.ok(threshold?.material, "shell threshold mesh exists");
  let shellTrimDisposed = 0;
  const origTrimDispose = threshold.material.dispose.bind(threshold.material);
  threshold.material.dispose = () => {
    shellTrimDisposed += 1;
    return origTrimDispose();
  };

  // Spy on every furnishing-owned geometry, material, texture, and InstancedMesh inside furnishingsGroup
  // (excluding pianist wrapper which references shared persistent man_suit resources).
  const furnishingDisposeCounts = new Map();
  const spyFurnishing = res => {
    if (!res || res === threshold.material || res === sharedGeo || res === sharedMat || res === sharedTex) return;
    if (furnishingDisposeCounts.has(res) || typeof res.dispose !== "function") return;
    const orig = res.dispose.bind(res);
    furnishingDisposeCounts.set(res, 0);
    res.dispose = () => {
      furnishingDisposeCounts.set(res, furnishingDisposeCounts.get(res) + 1);
      return orig();
    };
  };
  furnishingsGroup.children.forEach(child => {
    if (child.name === "piano-apartment-pianist") return;
    child.traverse(node => {
      if (node.geometry) spyFurnishing(node.geometry);
      if (node.material) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (const m of mats) {
          spyFurnishing(m);
          if (m.map) spyFurnishing(m.map);
        }
      }
      if (node.isInstancedMesh) spyFurnishing(node);
    });
  });
  assert.ok(furnishingDisposeCounts.size >= 10, "expected tracked furnishing resources");

  const firstCount = apt.disposeFurnishings();
  assert.ok(firstCount > 0, "disposeFurnishings must dispose tracked resources");
  assert.equal(aptGroup.getObjectByName("brooklyn-piano-furnishings"), undefined, "furnishings group detached");
  assert.equal(apt.getPianistState().propsLoaded, false);
  assert.equal(apt.getPianistState().loaded, false);

  // Every furnishing geometry/material/texture/InstancedMesh disposed exactly once.
  for (const [, calls] of furnishingDisposeCounts.entries()) {
    assert.equal(calls, 1, "each furnishing resource must be disposed exactly once");
  }
  assert.equal(pianoProp.geoCalls(), 1);
  assert.equal(pianoProp.matCalls(), 1);
  assert.equal(pianoProp.texCalls(), 1);
  assert.equal(benchProp.geoCalls(), 1);
  assert.equal(benchProp.matCalls(), 1);
  assert.equal(benchProp.texCalls(), 1);

  // Shared persistent man_suit and shell trimMat must NOT be disposed.
  assert.equal(sharedGeoCalls(), 0, "shared man_suit geometry untouched");
  assert.equal(sharedMatCalls(), 0, "shared man_suit material untouched");
  assert.equal(sharedTexCalls(), 0, "shared man_suit texture untouched");
  assert.equal(shellTrimDisposed, 0, "shell trimMat untouched by disposeFurnishings");

  // Idempotent second call + safe update/setAtmosphere after disposal.
  assert.equal(apt.disposeFurnishings(), 0, "second disposeFurnishings is idempotent");
  apt.setAtmosphere({ nightAmount: 0.8 });
  apt.update(0.016, 2.0, { reducedMotion: false });
  for (const [, calls] of furnishingDisposeCounts.entries()) {
    assert.equal(calls, 1, "no double disposal on repeat disposeFurnishings");
  }

  // Full dispose cleans up shell without double-disposing furnishings or touching shared man_suit.
  const shellDisposed = apt.dispose();
  assert.ok(shellDisposed > 0);
  assert.equal(shellTrimDisposed, 1, "shell trimMat disposed once on full dispose");
  assert.equal(sharedGeoCalls(), 0);
  assert.equal(sharedMatCalls(), 0);
  assert.equal(sharedTexCalls(), 0);
});

test("Wave 2: pianist prototype is instance-scoped and prefers assetLoader unposed root without getClip", async () => {
  const makeRig = (tag) => {
    const group = new THREE.Group();
    group.name = `rig-${tag}`;
    const rootBone = new THREE.Object3D();
    rootBone.name = "root";
    const spine = new THREE.Object3D();
    spine.name = "spine03";
    rootBone.add(spine);
    group.add(rootBone);
    return group;
  };

  const protoRoot = makeRig("proto");
  const fallbackRoot = makeRig("fallback");
  const stubClip = new THREE.AnimationClip("piano_playing", 1.0, []);

  // Instance 1: assetLoader supplies unposed brooklyn-man-suit prototype.
  const parent1 = new THREE.Group();
  let sourceLookups1 = 0;
  let rawGetClipCalls1 = 0;
  const retargetCalls1 = [];
  const apt1 = createBrooklynPianoApartment({
    THREE,
    SkeletonUtils: { clone: src => src.clone(true) },
    parent: parent1,
    assetLoader: {
      loadOptionalGltf: async id => (id === "brooklyn-man-suit" ? protoRoot : null)
    },
    animationLibrary: {
      isLoaded: () => true,
      getClip: () => {
        rawGetClipCalls1 += 1;
        return stubClip;
      },
      getClipForTarget: (name, targetRest) => {
        retargetCalls1.push({ name, targetRest });
        return stubClip;
      }
    },
    getSourceCharacter: () => {
      sourceLookups1 += 1;
      return fallbackRoot;
    }
  });

  await new Promise(resolve => setTimeout(resolve, 0));
  apt1.update(0.016, 1.0, { reducedMotion: false });
  assert.equal(apt1.getPianistState().loaded, true);
  assert.equal(sourceLookups1, 0, "must use unposed assetLoader prototype instead of getSourceCharacter");
  assert.equal(rawGetClipCalls1, 0, "must never call raw getClip");
  assert.equal(retargetCalls1.length, 1);
  assert.equal(retargetCalls1[0].name, "piano_playing");
  assert.ok(retargetCalls1[0].targetRest?.bones?.has("spine03"));
  const pianist1 = parent1.getObjectByName("piano-apartment-pianist");
  assert.ok(pianist1?.getObjectByName("rig-proto"), "instance 1 mounted prototype rig");

  // Instance 2: assetLoader returns null — must NOT inherit instance 1's cached prototype.
  const parent2 = new THREE.Group();
  let sourceLookups2 = 0;
  let rawGetClipCalls2 = 0;
  const retargetCalls2 = [];
  const apt2 = createBrooklynPianoApartment({
    THREE,
    SkeletonUtils: { clone: src => src.clone(true) },
    parent: parent2,
    assetLoader: {
      loadOptionalGltf: async () => null
    },
    animationLibrary: {
      isLoaded: () => true,
      getClip: () => {
        rawGetClipCalls2 += 1;
        return stubClip;
      },
      getClipForTarget: (name, targetRest) => {
        retargetCalls2.push({ name, targetRest });
        return stubClip;
      }
    },
    getSourceCharacter: label => {
      if (label === "man_suit") {
        sourceLookups2 += 1;
        return fallbackRoot;
      }
      return null;
    }
  });

  await new Promise(resolve => setTimeout(resolve, 0));
  apt2.update(0.016, 1.0, { reducedMotion: false });
  assert.equal(apt2.getPianistState().loaded, true);
  assert.equal(sourceLookups2, 1, "instance 2 must fall back to its own getSourceCharacter");
  assert.equal(rawGetClipCalls2, 0, "instance 2 must never call raw getClip");
  assert.equal(retargetCalls2.length, 1);
  const pianist2 = parent2.getObjectByName("piano-apartment-pianist");
  assert.ok(pianist2?.getObjectByName("rig-fallback"), "instance 2 mounted fallback rig, not instance 1 prototype");

  assert.ok(apt1.dispose() >= 0);
  assert.ok(apt2.dispose() >= 0);
});
