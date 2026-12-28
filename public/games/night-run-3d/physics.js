/**
 * Night Run 3D — pure arcade driving simulation (zero DOM / Three.js / storage).
 * All state and events are plain objects; Node-runnable for unit verification.
 */
export const H = 1 / 60;
export const DT_MAX = 0.050;
export const MAX_SUBSTEPS = 3;
export const LAPS = 3;

export const K = Object.freeze({
  V_MAX: 46.0, V_BOOST_MAX: 58.0, V_REV_MAX: -11.0,
  ACCEL_BASE: 24.0, BOOST_ACCEL: 19.0, BRAKE_DECEL: 36.0, REV_ACCEL: 14.0,
  COAST_DRAG: 3.2, AERO_DRAG_K: 0.0038, DRIFT_SCRUB_K: 0.14,
  STEER_IN_RATE: 11.0, STEER_OUT_RATE: 14.0,
  OMEGA_BASE: 2.255, V_STEER_MIN: 3.5, V_STEER_HALF: 32.0,
  V_DRIFT_MIN: 16.0, STEER_DRIFT_ENTRY: 0.25,
  SLIP_MIN: 0.20, SLIP_MAX: 0.62, OMEGA_DRIFT_MIN: 1.045, OMEGA_DRIFT_MAX: 2.805,
  SLIP_ATTACK_RATE: 7.5, SLIP_RECOVER_RATE: 9.5, DRIFT_VEC_COUPLING: 0.58,
  CHARGE_BASE: 0.28, CHARGE_SLIP_GAIN: 0.34, METER_IDLE_DECAY: 0.045,
  TIER1_THRESHOLD: 0.35, TIER2_THRESHOLD: 0.80, MANUAL_BOOST_MIN: 0.50,
  BURST_TIER1_SEC: 0.90, BURST_TIER2_SEC: 1.65, BURST_PAD_SEC: 1.15, PAD_METER_BONUS: 0.30,
  CAR_HALF_WIDTH: 0.90, CAR_HALF_LENGTH: 2.15, WALL_CONTACT_LIMIT: 4.95,
  WALL_RESTITUTION: 0.25, WALL_SCRAPE_DRAG: 0.42, WALL_DRIFT_CANCEL_RAD: 0.49,
  CAPSULE_OFFSET: 1.25, CAPSULE_RADIUS: 0.96,
  HITSTOP_SHUNT: 0.028, HITSTOP_TAKEDOWN: 0.038,
  K_DMG_RIVAL: 4.2, K_DMG_PLAYER: 2.1,
  RESPAWN_PLAYER: 1.5, RESPAWN_RIVAL: 2.0, GHOST_SEC: 1.5,
  FOV_BASE: 58, FOV_SPEED_ADD: 6, FOV_BOOST_ADD: 9, FOV_LERP_RATE: 10,
  CAM_DIST_BASE: 6.4, CAM_DIST_BOOST: 5.7, CAM_HEIGHT: 2.25, CAM_LOOKAHEAD: 12.0, CAM_ROLL_MAX: 0.085,
  SHAKE_BOOST_AMP: 0.055, SHAKE_WALL_AMP: 0.110, SHAKE_DECAY: 8.0,
  PAR_TIME_SEC: 135.0,
});

export const PLACEMENT_BONUS = Object.freeze([5000, 3200, 2000, 1000]);

const RIVAL_PROFILES = Object.freeze([
  Object.freeze({ id: "rival_sedan", carId: "sedan_1984", slot: 0, p0: 1.020, dPref: -1.8, mu: 2.20, seek: 2.6 }),
  Object.freeze({ id: "rival_taxi", carId: "taxi_1984", slot: 1, p0: 1.000, dPref: 1.6, mu: 2.05, seek: 2.2 }),
  Object.freeze({ id: "rival_wagon", carId: "wagon_1984", slot: 2, p0: 0.975, dPref: -0.4, mu: 1.90, seek: 1.6 }),
]);

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function wrapForward(d, L) { return ((d % L) + L) % L; }
export function wrapPi(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
export function lerpAngle(a, b, t) { return a + wrapPi(b - a) * t; }

export function normalizeTrack(extras) {
  const L = extras.totalLength;
  const cl = extras.centerline;
  const n = cl.length;
  const ds = L / n;
  const track = {
    L, ds, n,
    roadHalfWidth: extras.roadHalfWidth,
    wallHalfWidth: extras.wallHalfWidth,
    lapLine: extras.lapLine,
    checkpoints: extras.checkpoints,
    boostZones: extras.boostZones,
    tunnelZones: extras.tunnelZones,
    spawnPoints: extras.spawnPoints,
    // Precomputed flat typed arrays: zero per-frame object allocation.
    cx: new Float64Array(n), cy: new Float64Array(n), cz: new Float64Array(n),
    tx: new Float64Array(n), tz: new Float64Array(n),
    r0x: new Float64Array(n), r0z: new Float64Array(n),
    yaw: new Float64Array(n), bank: new Float64Array(n), kappa: new Float64Array(n),
    // Scratch projection output (reused).
    proj: { s: 0, dLat: 0, y: 0, segIdx: 0, yawTrack: 0, bank: 0, kappa: 0, cx: 0, cy: 0, cz: 0, r0x: 0, r0z: 0, tx: 0, tz: 0 },
  };
  for (let i = 0; i < n; i += 1) {
    const t = cl[i];
    track.cx[i] = t[0]; track.cy[i] = t[1]; track.cz[i] = t[2];
    track.yaw[i] = t[3]; track.bank[i] = t[4];
    track.tx[i] = -Math.sin(t[3]); track.tz[i] = -Math.cos(t[3]);
    track.r0x[i] = -track.tz[i]; track.r0z[i] = track.tx[i];
  }
  // Signed horizontal curvature from yaw (circular neighbors), then 3-point smoothing.
  const rawKappa = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const i0 = (i - 1 + n) % n;
    const i1 = (i + 1) % n;
    rawKappa[i] = -wrapPi(track.yaw[i1] - track.yaw[i0]) / (2 * track.ds);
  }
  for (let i = 0; i < n; i += 1) {
    const prev = rawKappa[(i - 1 + n) % n];
    const next = rawKappa[(i + 1) % n];
    track.kappa[i] = 0.25 * prev + 0.5 * rawKappa[i] + 0.25 * next;
  }
  return track;
}

export function projectToTrack(track, x, z, hintIdx) {
  const n = track.n, L = track.L;
  let bestIdx = ((hintIdx % n) + n) % n;
  let bestD2 = Infinity;
  for (let k = -10; k <= 10; k += 1) {
    const i = ((bestIdx + k) % n + n) % n;
    const dx = x - track.cx[i], dz = z - track.cz[i];
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
  }
  // Refine with a linear along-track correction for sub-station precision.
  const i = bestIdx;
  const dx = x - track.cx[i], dz = z - track.cz[i];
  const along = clamp(dx * track.tx[i] + dz * track.tz[i], -track.ds, track.ds);
  const s = wrapForward(i * track.ds + along, L);
  // Interpolate center and frame at s using the two bracketing stations.
  const f = s / track.ds;
  const j = Math.floor(f) % n;
  const u = f - Math.floor(f);
  const j1 = (j + 1) % n;
  const p = track.proj;
  p.cx = track.cx[j] + (track.cx[j1] - track.cx[j]) * u;
  p.cy = track.cy[j] + (track.cy[j1] - track.cy[j]) * u;
  p.cz = track.cz[j] + (track.cz[j1] - track.cz[j]) * u;
  let tx = track.tx[j] + (track.tx[j1] - track.tx[j]) * u;
  let tz = track.tz[j] + (track.tz[j1] - track.tz[j]) * u;
  const tl = Math.hypot(tx, tz) || 1;
  tx /= tl; tz /= tl;
  p.tx = tx; p.tz = tz;
  p.r0x = -tz; p.r0z = tx;
  p.yawTrack = Math.atan2(-tx, -tz);
  p.bank = track.bank[j] + (track.bank[j1] - track.bank[j]) * u;
  p.kappa = track.kappa[j] + (track.kappa[j1] - track.kappa[j]) * u;
  p.dLat = (x - p.cx) * p.r0x + (z - p.cz) * p.r0z;
  p.y = p.cy - p.dLat * Math.tan(p.bank);
  p.s = s;
  p.segIdx = i;
  return p;
}

export function sampleCenter(track, s, out) {
  const f = wrapForward(s, track.L) / track.ds;
  const j = Math.floor(f) % track.n;
  const u = f - Math.floor(f);
  const j1 = (j + 1) % track.n;
  out.x = track.cx[j] + (track.cx[j1] - track.cx[j]) * u;
  out.y = track.cy[j] + (track.cy[j1] - track.cy[j]) * u;
  out.z = track.cz[j] + (track.cz[j1] - track.cz[j]) * u;
  out.tx = track.tx[j] + (track.tx[j1] - track.tx[j]) * u;
  out.tz = track.tz[j] + (track.tz[j1] - track.tz[j]) * u;
  const tl = Math.hypot(out.tx, out.tz) || 1;
  out.tx /= tl; out.tz /= tl;
  out.r0x = -out.tz; out.r0z = out.tx;
  out.yaw = Math.atan2(-out.tx, -out.tz);
  out.bank = track.bank[j] + (track.bank[j1] - track.bank[j]) * u;
  return out;
}

function makeCar(id, role, carId, slot, spawn) {
  return {
    id, role, carId, slot,
    x: spawn.position[0], y: spawn.position[1], z: spawn.position[2],
    prevX: spawn.position[0], prevY: spawn.position[1], prevZ: spawn.position[2],
    yaw: spawn.yaw, prevYaw: spawn.yaw,
    v: 0, steer: 0, phi: 0, drifting: false, driftDir: 1, driftCharge: 0,
    turboMeter: 0, boostTimer: 0, boostPadCooldown: 0,
    hp: 100, wrecked: false, respawnTimer: 0, ghostTimer: 0,
    shake: 0, wallShake: 0, wallScrapes: 0, gear: 1,
    segIdx: 0, s: spawn.s, dLat: spawn.lateralOffset, bank: 0, yawTrack: spawn.yaw,
    lap: 0, nextCheckpoint: 0, clearedCount: 0, progress: 0,
    wrongWayTimer: 0, wrongWay: false, finished: false, finishTime: 0,
    shuntCooldown: 0, shuntWindow: 0, nearMissCooldown: 0, dopplerCooldown: 0, lastPadId: -1,
    ai: null,
  };
}

export function createSimulation(extras, options = {}) {
  const track = normalizeTrack(extras);
  const reducedMotion = Boolean(options.reducedMotion);
  const cars = [];
  const spawnBySlot = extras.spawnPoints;
  for (let i = 0; i < RIVAL_PROFILES.length; i += 1) {
    const p = RIVAL_PROFILES[i];
    const c = makeCar(p.id, "rival", p.carId, p.slot, spawnBySlot[p.slot]);
    c.ai = { p0: p.p0, dPref: p.dPref, mu: p.mu, seek: p.seek };
    cars.push(c);
  }
  const player = makeCar("player", "player", "renault-5", 3, spawnBySlot[3]);
  cars.push(player);
  const scratch = { x: 0, y: 0, z: 0, tx: 0, tz: 0, r0x: 0, r0z: 0, yaw: 0, bank: 0 };
  const scratch2 = { x: 0, y: 0, z: 0, tx: 0, tz: 0, r0x: 0, r0z: 0, yaw: 0, bank: 0 };

  const state = {
    extras, track, cars, player,
    phase: "COUNTDOWN", paused: false,
    countdown: 3.0, launchWindow: 0, launchGranted: false, lastBeep: 4,
    time: 0, acc: 0, tRaw: 0, hitstopTimer: 0,
    reducedMotion,
    liveScore: 0, bestLap: 0, lapStartTime: 0, cleanLap: true,
    place: 4, finishTime: 0, finalScore: 0, newBest: false, best: 0,
    order: [0, 1, 2, 3],
    events: [],
    eventCount: 0,
    scratch, scratch2,
    emit(type, actorId, extra) {
      const e = extra || {};
      e.type = type; e.actorId = actorId;
      if (state.events.length < 64) state.events.push(e);
      state.eventCount += 1;
      return e;
    },
    drainEvents() {
      const out = state.events.slice(0);
      state.events.length = 0;
      return out;
    },
  };
  for (const c of cars) {
    const p = projectToTrack(track, c.x, c.z, 0);
    c.segIdx = p.segIdx; c.s = p.s; c.dLat = p.dLat; c.bank = p.bank; c.yawTrack = p.yawTrack;
    c.y = p.y - p.dLat * 0; // spawn bank is near zero
  }
  return state;
}

function gearOf(v) { return clamp(Math.floor(Math.abs(v) / K.V_MAX * 4) + 1, 1, 4); }

export function stepCarPhysics(car, input, state, Hstep) {
  const track = state.track;
  const T = input.throttle || 0, B = input.brake || 0;
  const rate = Math.abs(input.steer || 0) > Math.abs(car.steer) ? K.STEER_IN_RATE : K.STEER_OUT_RATE;
  car.steer += ((input.steer || 0) - car.steer) * (1 - Math.exp(-rate * Hstep));
  const v = car.v;
  const vCap = car.boostTimer > 0 ? K.V_BOOST_MAX : K.V_MAX;
  let a = 0;
  if (T > 0) {
    a = v < 0
      ? T * K.BRAKE_DECEL
      : T * K.ACCEL_BASE * Math.max(0.12, 1 - 0.45 * (Math.max(0, v) / vCap) ** 2)
        + (car.boostTimer > 0 ? K.BOOST_ACCEL : 0);
  } else if (B > 0 && v > 0.4) {
    a = -B * K.BRAKE_DECEL;
  } else if (B > 0 && v <= 0.4) {
    a = -B * K.REV_ACCEL;
  }
  const aDrag = -Math.sign(v) * (K.COAST_DRAG * (1 - T) + K.AERO_DRAG_K * v * v)
    - (car.drifting ? K.DRIFT_SCRUB_K * Math.abs(car.phi) * v : 0);
  car.v = clamp(v + (a + aDrag) * Hstep, K.V_REV_MAX, vCap);
  if (car.v > K.V_MAX && car.boostTimer <= 0) car.v = Math.max(K.V_MAX, car.v - 14.0 * Hstep);

  let omega = 0;
  const slip = car.phi;
  if (!car.drifting) {
    const av = Math.abs(car.v);
    const gSteer = clamp(av / K.V_STEER_MIN, 0, 1) / (1 + (av / K.V_STEER_HALF) ** 1.35);
    omega = car.steer * K.OMEGA_BASE * gSteer * Math.sign(car.v);
    car.phi *= Math.exp(-K.SLIP_RECOVER_RATE * Hstep);
    if (input.drift && car.v >= K.V_DRIFT_MIN && Math.abs(car.steer) >= K.STEER_DRIFT_ENTRY) {
      car.drifting = true;
      car.driftDir = Math.sign(car.steer);
      car.driftCharge = 0;
    }
  } else {
    if (!input.drift || car.v < K.V_DRIFT_MIN * 0.75) {
      car.drifting = false;
      if (car.driftCharge >= K.TIER2_THRESHOLD) {
        car.boostTimer = Math.max(car.boostTimer, K.BURST_TIER2_SEC);
        car.turboMeter = Math.max(0, car.turboMeter - 0.50);
        if (car === state.player) { state.liveScore += 150; state.emit("boost", car.id, { tier: 2 }); }
      } else if (car.driftCharge >= K.TIER1_THRESHOLD) {
        car.boostTimer = Math.max(car.boostTimer, K.BURST_TIER1_SEC);
        if (car === state.player) { state.liveScore += 60; state.emit("boost", car.id, { tier: 1 }); }
      }
      car.driftCharge = 0;
    } else {
      const u = clamp(car.driftDir * car.steer, -1, 1);
      const tU = 0.5 * (u + 1);
      const phiTarget = car.driftDir * (K.SLIP_MIN + (K.SLIP_MAX - K.SLIP_MIN) * tU);
      car.phi += (phiTarget - car.phi) * (1 - Math.exp(-K.SLIP_ATTACK_RATE * Hstep));
      omega = car.driftDir * (K.OMEGA_DRIFT_MIN + (K.OMEGA_DRIFT_MAX - K.OMEGA_DRIFT_MIN) * tU)
        * clamp(car.v / 26.0, 0.70, 1.15);
    }
  }
  car.yaw = wrapPi(car.yaw + omega * Hstep);
  const psiVel = car.yaw - car.phi * (1 - K.DRIFT_VEC_COUPLING);
  car.x -= Math.sin(psiVel) * car.v * Hstep;
  car.z -= Math.cos(psiVel) * car.v * Hstep;

  if (car.drifting) {
    const dM = (K.CHARGE_BASE + K.CHARGE_SLIP_GAIN * (Math.abs(car.phi) / K.SLIP_MAX) * clamp(car.v / K.V_MAX, 0.4, 1.2)) * Hstep;
    car.driftCharge = clamp(car.driftCharge + dM, 0, 1);
    car.turboMeter = clamp(car.turboMeter + 0.65 * dM, 0, 1);
  } else if (car.boostTimer <= 0) {
    car.turboMeter = Math.max(0, car.turboMeter - K.METER_IDLE_DECAY * Hstep);
  }
  if (input.boost && car.boostTimer <= 0 && car.turboMeter >= K.MANUAL_BOOST_MIN) {
    car.boostTimer = K.BURST_TIER2_SEC * car.turboMeter;
    car.turboMeter = 0;
    state.emit("boost", car.id, { tier: 2 });
  }
  car.boostPadCooldown = Math.max(0, car.boostPadCooldown - Hstep);
  if (car.boostPadCooldown <= 0) {
    for (let pi = 0; pi < track.boostZones.length; pi += 1) {
      const pad = track.boostZones[pi];
      const padMid = (pad.sStart + pad.sEnd) * 0.5;
      const dS = Math.abs(wrapForward(car.s - padMid + track.L * 0.5, track.L) - track.L * 0.5);
      if (dS <= pad.length * 0.5 && Math.abs(car.dLat - pad.lateralOffset) <= pad.halfWidth + 0.7) {
        car.boostTimer = Math.max(car.boostTimer, K.BURST_PAD_SEC);
        car.turboMeter = clamp(car.turboMeter + K.PAD_METER_BONUS, 0, 1);
        car.boostPadCooldown = 1.0;
        car.lastPadId = pi;
        if (car === state.player) { state.liveScore += 25; state.emit("pad", car.id, { intensity: pi }); }
        break;
      }
    }
  }
  car.boostTimer = Math.max(0, car.boostTimer - Hstep);

  const prevS = car.s;

  const p = projectToTrack(track, car.x, car.z, car.segIdx);
  car.segIdx = p.segIdx; car.s = p.s; car.dLat = p.dLat; car.bank = p.bank; car.yawTrack = p.yawTrack;
  car.y = p.y;
  if (Math.abs(car.dLat) > K.WALL_CONTACT_LIMIT) {
    const side = Math.sign(car.dLat);
    const thetaHit = Math.abs(wrapPi(psiVel - p.yawTrack));
    const slideCos = Math.max(0.4, Math.cos(thetaHit)); const sSlide = wrapForward(prevS + car.v * slideCos * Hstep, track.L);
    sampleCenter(track, sSlide, state.scratch);
    car.s = sSlide; car.segIdx = Math.floor((sSlide / track.L) * (track.segCount || track.tx.length)) % (track.segCount || track.tx.length);
    car.dLat = side * K.WALL_CONTACT_LIMIT;
    car.x = state.scratch.x + state.scratch.r0x * car.dLat;
    car.z = state.scratch.z + state.scratch.r0z * car.dLat;
    car.y = state.scratch.y - car.dLat * Math.tan(state.scratch.bank);
    car.bank = state.scratch.bank;
    car.yawTrack = state.scratch.yaw;
    car.yaw = lerpAngle(car.yaw, state.scratch.yaw, 0.35);
    if (car.v > 0) car.v = Math.max(0, car.v * (1 - 1.15 * Hstep) - 24.0 * Hstep); else if (car.v < 0) car.v = Math.min(0, car.v * (1 - 1.15 * Hstep) + 24.0 * Hstep);
    if (thetaHit > K.WALL_DRIFT_CANCEL_RAD) { car.drifting = false; car.driftCharge = 0; }
    car.shake = Math.max(car.shake, K.SHAKE_WALL_AMP);
    car.wallScrapes += 1;
    if (car === state.player) state.cleanLap = false;
    const moved = Math.hypot(car.x - car.prevX, car.z - car.prevZ);
    if (moved > 0.025 && Math.abs(car.v) > 1.5) {
      state.emit("wall", car.id, {
        intensity: clamp(Math.sin(thetaHit), 0.2, 1),
        wx: state.scratch.x + state.scratch.r0x * side * (K.WALL_CONTACT_LIMIT + K.CAR_HALF_WIDTH),
        wy: car.y + 0.45,
        wz: state.scratch.z + state.scratch.r0z * side * (K.WALL_CONTACT_LIMIT + K.CAR_HALF_WIDTH),
      });
    }
  }
  const newGear = gearOf(car.v);
  if (newGear !== car.gear) {
    if (newGear > car.gear) state.emit("gear", car.id, { gear: newGear });
    car.gear = newGear;
  }
  return slip;
}

function planeCross(prevX, prevY, prevZ, x, y, z, gate) {
  const f = gate.forward;
  const d0 = (prevX - gate.center[0]) * f[0] + (prevY - gate.center[1]) * f[1] + (prevZ - gate.center[2]) * f[2];
  const d1 = (x - gate.center[0]) * f[0] + (y - gate.center[1]) * f[1] + (z - gate.center[2]) * f[2];
  if (!(d0 < 0 && d1 >= 0)) return -1;
  const u = d0 / (d0 - d1);
  const hx = prevX + (x - prevX) * u, hy = prevY + (y - prevY) * u, hz = prevZ + (z - prevZ) * u;
  const rx = -f[2], rz = f[0];
  const rdot = (hx - gate.center[0]) * rx + (hz - gate.center[2]) * rz;
  if (Math.abs(rdot) > gate.halfWidth) return -1;
  if (Math.abs(hy - gate.center[1]) > gate.halfHeight) return -1;
  if ((x - prevX) * f[0] + (y - prevY) * f[1] + (z - prevZ) * f[2] <= 0) return -1;
  return u;
}

export function updateCheckpoints(car, state, Hstep, tPrev) {
  const track = state.track;
  const lapLine = { center: track.lapLine.center, forward: track.lapLine.forward, halfWidth: track.lapLine.halfWidth, halfHeight: 4.0 };
  const uLap = planeCross(car.prevX, car.prevY, car.prevZ, car.x, car.y, car.z, lapLine);
  const tCross = tPrev + Hstep * Math.max(0, uLap);
  if (car.lap === 0) {
    if (uLap >= 0) {
      car.lap = 1; car.nextCheckpoint = 0; car.clearedCount = 0;
      state.lapStartTime = tCross; state.cleanLap = true;
      state.emit("lap", car.id, { lap: 1 });
    }
    return;
  }
  if (car.lap >= 1 && car.nextCheckpoint < 8) {
    const k = car.nextCheckpoint;
    const u = planeCross(car.prevX, car.prevY, car.prevZ, car.x, car.y, car.z, track.checkpoints[k]);
    if (u >= 0) {
      car.clearedCount += 1; car.nextCheckpoint = k + 1;
      if (car === state.player) state.emit("checkpoint", car.id, { checkpoint: k });
    }
  }
  if (uLap >= 0 && car.clearedCount === 8) {
    const lapTime = tCross - state.lapStartTime;
    if (car === state.player) {
      if (state.bestLap === 0 || lapTime < state.bestLap) state.bestLap = lapTime;
      if (state.cleanLap) state.liveScore += 250;
      state.cleanLap = true;
    }
    car.clearedCount = 0; car.nextCheckpoint = 0;
    state.lapStartTime = tCross;
    if (car.lap < LAPS) {
      car.lap += 1;
      if (car === state.player) state.emit("lap", car.id, { lap: car.lap });
    } else {
      car.finished = true; car.finishTime = tCross;
      if (car === state.player) state.emit("finish", car.id, { place: state.place });
    }
  }
  const fx = -Math.sin(car.yaw) * track.tx[car.segIdx] + (-Math.cos(car.yaw)) * track.tz[car.segIdx];
  if (fx < -0.35 && car.v > 4) {
    car.wrongWayTimer += Hstep;
    car.wrongWay = car.wrongWayTimer > 1.0;
  } else { car.wrongWayTimer = 0; car.wrongWay = false; }
}

export function computeProgress(car, track) {
  if (car.lap === 0) return 0;
  const sectorLen = track.L / 9;
  const lastS = car.clearedCount > 0 ? track.checkpoints[car.clearedCount - 1].s : 0;
  const sinceGate = wrapForward(car.s - lastS, track.L);
  return Math.max(0, car.lap - 1) * track.L + car.clearedCount * sectorLen + clamp(sinceGate, 0, sectorLen * 1.15);
}

function capsuleCircles(car, out) {
  const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
  out[0] = car.x + fx * K.CAPSULE_OFFSET; out[1] = car.z + fz * K.CAPSULE_OFFSET;
  out[2] = car.x - fx * K.CAPSULE_OFFSET; out[3] = car.z - fz * K.CAPSULE_OFFSET;
}

const cA = new Float64Array(4), cB = new Float64Array(4);

function clampCarToWall(car, state) {
  const p = projectToTrack(state.track, car.x, car.z, car.segIdx);
  car.segIdx = p.segIdx; car.s = p.s; car.bank = p.bank; car.yawTrack = p.yawTrack;
  if (Math.abs(p.dLat) > K.WALL_CONTACT_LIMIT) {
    car.dLat = Math.sign(p.dLat) * K.WALL_CONTACT_LIMIT;
    car.x = p.cx + p.r0x * car.dLat; car.z = p.cz + p.r0z * car.dLat;
    car.y = p.cy - car.dLat * Math.tan(p.bank);
    return true;
  }
  car.dLat = p.dLat; car.y = p.y;
  return false;
}

function damageCar(car, dv, isAttacker, boosting, state) {
  const kd = isAttacker ? K.K_DMG_PLAYER : K.K_DMG_RIVAL * (boosting ? 1.45 : 1.0);
  const dhp = Math.round(Math.max(0, dv - 3.5) * kd);
  car.hp = Math.max(0, car.hp - dhp);
  if (car.hp <= 0 && !car.wrecked) {
    car.wrecked = true; car.hp = 0;
    car.respawnTimer = car === state.player ? K.RESPAWN_PLAYER : K.RESPAWN_RIVAL;
    car.drifting = false; car.driftCharge = 0; car.boostTimer = 0;
    car.yawSpin = (Math.sin(car.s * 0.7 + car.slot) >= 0 ? 1 : -1) * 8.5;
    car.vy = 1.6; car.hopY = 0; car.spinVel = (Math.random() < 0.5 ? -1 : 1) * 5.2; car.flipVel = 3.8;
    if (car === state.player) state.emit("wreck", car.id, { intensity: 1 });
    else if (state.player.shuntCooldown > 0 || dv >= 6.5) {
      state.emit("takedown", state.player.id, { targetId: car.id, intensity: 1 });
      state.liveScore += 300; state.player.turboMeter = clamp(state.player.turboMeter + 0.35, 0, 1);
      state.hitstopTimer = Math.max(state.hitstopTimer, K.HITSTOP_TAKEDOWN);
    }
  }
}

export function resolveCollisions(state, Hstep) {
  const cars = state.cars;
  for (let iter = 0; iter < 3; iter += 1) {
  for (let i = 0; i < cars.length; i += 1) {
    const a = cars[i];
    if (a.wrecked || a.ghostTimer > 0) continue;
    for (let j = i + 1; j < cars.length; j += 1) {
      const b = cars[j];
      if (b.wrecked || b.ghostTimer > 0) continue;
      capsuleCircles(a, cA); capsuleCircles(b, cB);
      let hit = false;
      let nx = 0, nz = 0, pen = 0;
      for (let ca = 0; ca < 2; ca += 1) {
        for (let cb = 0; cb < 2; cb += 1) {
          const dx = cA[ca * 2] - cB[cb * 2], dz = cA[ca * 2 + 1] - cB[cb * 2 + 1];
          const dist = Math.hypot(dx, dz);
          const overlap = 2 * K.CAPSULE_RADIUS - dist;
          if (overlap > pen) {
            const inv = dist > 1e-5 ? 1 / dist : 0;
            nx = dist > 1e-5 ? dx * inv : 1; nz = dist > 1e-5 ? dz * inv : 0;
            pen = overlap;
            hit = true;
          }
        }
      }
      if (!hit) continue;
      const playerInvolved = a === state.player || b === state.player;
      const vax = -Math.sin(a.yaw) * a.v, vaz = -Math.cos(a.yaw) * a.v;
      const vbx = -Math.sin(b.yaw) * b.v, vbz = -Math.cos(b.yaw) * b.v;
      const dv = Math.max(0, -((vax - vbx) * nx + (vaz - vbz) * nz));
      const aAttacker = a.v > b.v + 4.0;
      const bAttacker = b.v > a.v + 4.0;
      const wa = aAttacker ? 0.35 : bAttacker ? 0.65 : 0.5;
      const wb = 1 - wa;
      a.x += nx * pen * wa; a.z += nz * pen * wa;
      b.x -= nx * pen * wb; b.z -= nz * pen * wb;
      const eCar = 0.35;
      const jn = dv * (1 + eCar) * 0.5;
      a.v -= jn * 0.5; b.v += jn * 0.5;
      const shove = clamp(dv * 0.55, 0, 11.5);
      const sx = -nz * shove, sz = nx * shove;
      a.x += sx * wa * 0.12; a.z += sz * wa * 0.12;
      b.x -= sx * wb * 0.12; b.z -= sz * wb * 0.12;
      const imp = clamp(dv / 12, 0, 1.5);
      const sgnA = Math.sign(sx || 1), sgnB = -sgnA;
      a.spinVel = (a.spinVel || 0) + (a === state.player ? 1.8 : 3.2) * imp * sgnA;
      b.spinVel = (b.spinVel || 0) + (b === state.player ? 1.8 : 3.2) * imp * sgnB;
      if (dv >= 8.5) {
        a.flipVel = (a.flipVel || 0) + (dv >= 14 ? 4.8 : 2.1) * sgnA;
        b.flipVel = (b.flipVel || 0) + (dv >= 14 ? 4.8 : 2.1) * sgnB;
      }
      a.v *= 1 - 0.22 * Math.min(0.4, dv / 20);
      b.v *= 1 - 0.22 * Math.min(0.4, dv / 20);
      const aWall = clampCarToWall(a, state);
      const bWall = clampCarToWall(b, state);
      if (playerInvolved && state.player.shuntCooldown <= 0 && dv >= 4.0) {
        state.player.shuntCooldown = 1.2;
        if (dv >= 6.5) state.player.shuntWindow = 0.35;
        state.liveScore += 50;
        state.player.turboMeter = clamp(state.player.turboMeter + 0.12, 0, 1);
        state.emit("shunt", state.player.id, { targetId: a === state.player ? b.id : a.id, intensity: dv });
        if (dv >= 9.0) state.hitstopTimer = Math.max(state.hitstopTimer, K.HITSTOP_SHUNT);
      }
      damageCar(a, dv, aAttacker && a === state.player, b.boostTimer > 0, state);
      damageCar(b, dv, bAttacker && b === state.player, a.boostTimer > 0, state);
      if (dv >= 6.5 && state.player.shuntWindow > 0 && (aWall || bWall)) {
        const rival = a === state.player ? b : (b === state.player ? a : null);
        if (rival && rival.role === "rival" && !rival.wrecked) damageCar(rival, 25, true, false, state);
      }
      if (playerInvolved) state.player.shake = Math.max(state.player.shake, clamp(dv * 0.012, 0.03, 0.14));
      if (iter === 0) state.emit("collision", state.player.id, { intensity: dv }); } } }
}

function aiInput(car, state) {
  const track = state.track, L = track.L;
  const out = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false };
  if (car.wrecked) return out;
  const look = clamp(14.0 + 0.52 * car.v, 14.0, 38.0);
  sampleCenter(track, car.s + look, state.scratch);
  let dTarget = car.ai.dPref;
  for (let i = 0; i < state.cars.length; i += 1) {
    const other = state.cars[i];
    if (other === car || other.wrecked) continue;
    const fwd = wrapForward(other.s - car.s, L);
    if (fwd > 0 && fwd < 15.0 && Math.abs(other.dLat - dTarget) < 2.2) {
      dTarget = clamp(dTarget + (other.dLat > dTarget ? -2.6 : 2.6), -4.2, 4.2);
    }
  }
  for (let i = 0; i < track.boostZones.length; i += 1) {
    const pad = track.boostZones[i];
    const dPad = wrapForward((pad.sStart + pad.sEnd) * 0.5 - car.s, L);
    if (dPad > 4.0 && dPad < 26.0 && Math.abs(pad.lateralOffset - dTarget) < car.ai.seek) {
      dTarget += (pad.lateralOffset - dTarget) * 0.75;
      break;
    }
  }
  const ax = state.scratch.x + state.scratch.r0x * dTarget;
  const az = state.scratch.z + state.scratch.r0z * dTarget;
  const aimYaw = Math.atan2(-(ax - car.x), -(az - car.z));
  out.steer = clamp(wrapPi(aimYaw - car.yaw) / 0.42, -1, 1);
  let kMax = 0.0035;
  for (let k = 0; k <= 4; k += 1) kMax = Math.max(kMax, Math.abs(track.kappa[(car.segIdx + k * 2) % track.n]));
  sampleCenter(track, car.s + look * 0.5, state.scratch2);
  const vCorner = Math.sqrt((car.ai.mu * 9.81 + 9.81 * Math.tan(Math.abs(state.scratch2.bank))) / kMax);
  const dP = state.player.progress - car.progress;
  let rBand = clamp(1.0 + 0.14 * Math.tanh(dP / 65.0), 0.94, 1.15);
  if (state.player.lap === 3 && state.player.progress >= 2 * L + (L - 120.0) && dP > 0 && dP < 25.0) rBand = Math.min(rBand, 1.0);
  const vTarget = Math.min(K.V_MAX * car.ai.p0 * rBand, vCorner);
  out.throttle = clamp((vTarget - car.v) / 4.0, 0, 1);
  out.brake = car.v > vTarget + 3.5 ? clamp((car.v - vTarget) / 10.0, 0, 0.85) : 0;
  out.drift = kMax > 0.020 && car.v > 24.0 && Math.abs(out.steer) > 0.45;
  return out;
}

function updateOrder(state) {
  const track = state.track;
  for (let i = 0; i < state.cars.length; i += 1) state.cars[i].progress = computeProgress(state.cars[i], track);
  const ids = state.order;
  for (let i = 0; i < 4; i += 1) ids[i] = i;
  ids.sort((ia, ib) => {
    const a = state.cars[ia], b = state.cars[ib];
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (b.progress !== a.progress) return b.progress - a.progress;
    return a.slot - b.slot;
  });
  state.place = ids.indexOf(3) + 1;
}

function updateRespawn(car, state, Hstep) {
  if (car.ghostTimer > 0) car.ghostTimer = Math.max(0, car.ghostTimer - Hstep);
  if (car.spinVel) {
    car.yaw = wrapPi(car.yaw + car.spinVel * Hstep);
    car.spinVel *= Math.exp(-3.8 * Hstep);
    if (Math.abs(car.spinVel) < 0.04) car.spinVel = 0;
  }
  if (car.flipVel || car.flipAngle) {
    car.flipAngle = (car.flipAngle || 0) + (car.flipVel || 0) * Hstep;
    car.flipVel = (car.flipVel || 0) * Math.exp(-3.2 * Hstep);
    car.flipAngle *= Math.exp(-2.8 * Hstep);
    if (Math.abs(car.flipAngle) < 0.01 && Math.abs(car.flipVel) < 0.05) { car.flipAngle = 0; car.flipVel = 0; }
  }
  if (!car.wrecked) { car.hopY = 0; car.vy = 0; return; }
  car.respawnTimer -= Hstep;
  car.yaw = wrapPi(car.yaw + (car.yawSpin || 0) * Math.exp(-2.8 * (K.RESPAWN_PLAYER - car.respawnTimer)) * Hstep);
  car.hopY += car.vy * Hstep;
  car.vy -= 18.0 * Hstep;
  if (car.hopY <= 0.01) { car.hopY = 0; car.vy = Math.abs(car.vy) > 1.2 ? Math.abs(car.vy) * 0.15 : 0; }
  if (car.respawnTimer <= 0) {
    sampleCenter(state.track, car.s, state.scratch);
    car.x = state.scratch.x + state.scratch.r0x * car.dLat;
    car.z = state.scratch.z + state.scratch.r0z * car.dLat;
    car.y = state.scratch.y - car.dLat * Math.tan(state.scratch.bank);
    car.yaw = state.scratch.yaw;
    car.v = 12.0; car.hp = 100; car.wrecked = false;
    car.ghostTimer = K.GHOST_SEC; car.hopY = 0; car.vy = 0;
    car.drifting = false; car.phi = 0; car.shake = 0;
  }
}

function nearMisses(state) {
  const p = state.player;
  if (p.wrecked || p.v < 30.0) return;
  for (let i = 0; i < 3; i += 1) {
    const r = state.cars[i];
    if (r.wrecked || r.nearMissCooldown > 0 || Math.abs(p.v - r.v) < 6.0) continue;
    const d = Math.hypot(p.x - r.x, p.z - r.z);
    if (d > 1.76 && d < 2.85) {
      r.nearMissCooldown = 3.0;
      state.liveScore += 100;
      p.turboMeter = clamp(p.turboMeter + 0.10, 0, 1);
      state.emit("near_miss", p.id, { targetId: r.id, points: 100 });
    }
  }
}

function dopplerChecks(state) {
  const p = state.player;
  for (let i = 0; i < 3; i += 1) {
    const r = state.cars[i];
    if (r.dopplerCooldown > 0) continue;
    const d = Math.hypot(p.x - r.x, p.z - r.z);
    if (d < 12.0 && Math.abs(p.v - r.v) > 7.0) {
      r.dopplerCooldown = 1.5;
      const lat = (r.dLat - p.dLat) / 12.0;
      state.emit("doppler", p.id, { targetId: r.id, intensity: clamp(lat, -1, 1) });
    }
  }
}

export function stepSimulation(state, rawDt, playerInput) {
  const dtClamped = clamp(rawDt, 0, DT_MAX);
  state.tRaw += dtClamped;
  if (state.paused) return;
  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dtClamped);
    return;
  }
  const input = playerInput || {};
  if (state.phase === "COUNTDOWN") {
    if ((input.throttle || 0) > 0.5) state.launchWindow = 0.25;
    else state.launchWindow = Math.max(0, state.launchWindow - dtClamped);
    state.countdown -= dtClamped;
    const sec = Math.ceil(state.countdown);
    if (sec !== state.lastBeep && sec >= 0 && sec <= 3) {
      state.lastBeep = sec;
      state.emit("countdown", state.player.id, { gear: sec === 0 ? 4 : sec });
    }
    if (state.countdown <= 0) {
      state.phase = "RACING";
      state.time = 0;
      state.launchGranted = state.launchWindow > 0;
      state.launchWindow = 0;
      if (state.launchGranted) {
        state.player.boostTimer = Math.max(state.player.boostTimer, 0.65);
        state.emit("boost", state.player.id, { tier: 1 });
      }
      state.emit("go", state.player.id, {});
    }
    return;
  }
  if (state.phase !== "RACING") return;

  state.acc = Math.min(state.acc + dtClamped, 3 * H);
  while (state.acc >= H) {
    state.acc -= H;
    const tPrev = state.time;
    state.time += H;
    for (let i = 0; i < state.cars.length; i += 1) {
      const c = state.cars[i];
      c.prevX = c.x; c.prevY = c.y; c.prevZ = c.z; c.prevYaw = c.yaw;
      if (c.wrecked) { updateRespawn(c, state, H); continue; }
      c.shuntCooldown = Math.max(0, c.shuntCooldown - H);
      c.shuntWindow = Math.max(0, c.shuntWindow - H);
      c.nearMissCooldown = Math.max(0, c.nearMissCooldown - H);
      if (c.dopplerCooldown > 0) c.dopplerCooldown = Math.max(0, c.dopplerCooldown - H);
      const inp = c === state.player ? input : aiInput(c, state);
      stepCarPhysics(c, inp, state, H);
      updateCheckpoints(c, state, H, tPrev);
    }
    resolveCollisions(state, H);
    for (let i = 0; i < state.cars.length; i += 1) updateRespawn(state.cars[i], state, H);
    nearMisses(state);
    dopplerChecks(state);
    updateOrder(state);
    if (state.player.finished) {
      state.phase = "FINISHED";
      state.finishTime = state.player.finishTime;
      state.finalScore = Math.max(0, state.liveScore + PLACEMENT_BONUS[state.place - 1]
        + Math.round(Math.max(0, K.PAR_TIME_SEC - state.finishTime) * 40));
      state.emit("finish", state.player.id, { place: state.place, points: state.finalScore });
      break;
    }
  }
}

export function resetSimulation(state, options = {}) {
  const fresh = createSimulation(state.trackJson || state.extras, options);
  for (const key of Object.keys(state)) delete state[key];
  Object.assign(state, fresh);
  return state;
}
