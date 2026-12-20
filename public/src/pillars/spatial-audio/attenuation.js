import { clamp } from "./schema.js";

function isFiniteNum(v) { return typeof v === "number" && Number.isFinite(v); }

export function vec3Sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
export function vec3Dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
export function vec3Length(v) { return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z); }
export function vec3Normalize(v) {
  const len = vec3Length(v);
  if (!isFiniteNum(len) || len <= 0.000001) return { x: 0, y: 0, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function distanceAttenuation(model, distance, refDistance, maxDistance) {
  const d = clamp(isFiniteNum(distance) ? distance : 0, 0, 100000);
  const ref = clamp(isFiniteNum(refDistance) ? refDistance : 1, 0.0001, 100000);
  const max = Math.max(ref, clamp(isFiniteNum(maxDistance) ? maxDistance : ref, 0.0001, 100000));
  if (d <= ref) return 1;
  if (d >= max) return 0;
  if (model === "linear") {
    return clamp(1 - (d - ref) / (max - ref), 0, 1);
  }
  if (model === "exponential") {
    // exponential falloff normalized so it reaches 0 at maxDistance
    const t = (d - ref) / (max - ref); // 0..1
    // use pow curve: (1-t)^2 gives smooth drop; ensure 0 at max
    return clamp((1 - t) * (1 - t), 0, 1);
  }
  // inverse-clamped (default)
  const ratio = ref / d;
  // normalize to 0 at maxDistance
  const ratioAtMax = ref / max;
  const norm = (ratio - ratioAtMax) / (1 - ratioAtMax);
  return clamp(norm, 0, 1);
}

export function computePan(listener, emitterPosition) {
  if (!listener || !emitterPosition) return 0;
  const toSource = vec3Sub(emitterPosition, listener.position);
  // ignore vertical for simple stereo pan
  const flat = { x: toSource.x, y: 0, z: toSource.z };
  const dir = vec3Normalize(flat);
  const right = vec3Normalize({ x: listener.right.x, y: 0, z: listener.right.z });
  if (vec3Length(dir) === 0 || vec3Length(right) === 0) return 0;
  return clamp(vec3Dot(dir, right), -1, 1);
}

export function computeDopplerPitch(options = {}) {
  const speedOfSound = clamp(isFiniteNum(options.speedOfSound) ? options.speedOfSound : 343, 1, 10000);
  const listenerVel = options.listenerVelocity || { x: 0, y: 0, z: 0 };
  const sourceVel = options.sourceVelocity || { x: 0, y: 0, z: 0 };
  const listenerPos = options.listenerPosition || { x: 0, y: 0, z: 0 };
  const sourcePos = options.sourcePosition || { x: 0, y: 0, z: 0 };
  const dir = vec3Sub(sourcePos, listenerPos);
  const dist = vec3Length(dir);
  if (dist <= 0.000001) return 1;
  const n = { x: dir.x / dist, y: dir.y / dist, z: dir.z / dist }; // listener -> source
  const vL = vec3Dot(listenerVel, n); // positive when moving toward source
  const vS = vec3Dot(sourceVel, n);   // positive when moving toward listener direction (away from listener)
  const numerator = speedOfSound + vL;
  const denominator = speedOfSound + vS;
  if (denominator <= 0.000001) return 2;
  return clamp(numerator / denominator, 0.5, 2.0);
}

export function occlusionLowpassFactor(occlusion) {
  const occ = clamp(isFiniteNum(occlusion) ? occlusion : 0, 0, 1);
  // 0 = clear (1.0), 1 = fully occluded (muffled, 0.15)
  return clamp(1 - occ * 0.85, 0.15, 1);
}

export function underwaterMuffle(depthMeters) {
  const depth = clamp(isFiniteNum(depthMeters) ? depthMeters : 0, 0, 10000);
  if (depth <= 0) return { gainScale: 1, lowpassHz: 20000 };
  // deeper = more muffled
  const t = clamp(depth / 40, 0, 1);
  return {
    gainScale: clamp(1 - t * 0.55, 0.45, 1),
    lowpassHz: Math.round(clamp(20000 - t * 18000, 800, 20000))
  };
}

export function vacuumExteriorGain(listenerEnvironment, emitterEnvironment) {
  // Hard vacuum exterior attenuation: if either side is in vacuum and the other is not in a sealed cockpit,
  // exterior sound is silenced.
  const listenerVacuum = listenerEnvironment === "vacuum";
  const emitterVacuum = emitterEnvironment === "vacuum";
  const listenerSealed = listenerEnvironment === "space-cockpit";
  const emitterSealed = emitterEnvironment === "space-cockpit";

  if (listenerVacuum && !emitterSealed) return 0;
  if (emitterVacuum && !listenerSealed) return 0;
  // sealed cockpit can hear internal sounds only (handled by zone matching), exterior vacuum -> cockpit is 0
  if (listenerSealed && emitterVacuum) return 0;
  if (emitterSealed && listenerVacuum) return 0;
  return 1;
}

export function computeEmitterGain({ emitter, listener, zone = null }) {
  const baseGain = clamp(isFiniteNum(emitter?.gain) ? emitter.gain : 0, 0, 1);
  if (baseGain <= 0) return { gain: 0, pan: 0, lowpassHz: 20000, pitch: 1, reason: "muted" };

  const envGate = vacuumExteriorGain(listener?.environment, zone?.kind || null);
  if (envGate <= 0) return { gain: 0, pan: 0, lowpassHz: 20000, pitch: 1, reason: "vacuum" };

  const toSource = vec3Sub(emitter.position, listener.position);
  const distance = vec3Length(toSource);
  const att = distanceAttenuation(emitter.rolloff, distance, emitter.refDistance, emitter.maxDistance);
  const pan = computePan(listener, emitter.position);
  const occ = occlusionLowpassFactor(emitter.occlusion || 0);
  const doppler = computeDopplerPitch({
    speedOfSound: 343,
    listenerVelocity: listener.velocity || { x: 0, y: 0, z: 0 },
    sourceVelocity: emitter.velocity || { x: 0, y: 0, z: 0 },
    listenerPosition: listener.position,
    sourcePosition: emitter.position
  });

  let zoneGain = 1;
  let zoneLowpass = 20000;
  if (zone) {
    zoneGain = clamp(isFiniteNum(zone.gainScale) ? zone.gainScale : 1, 0, 1);
    zoneLowpass = clamp(isFiniteNum(zone.lowpassHz) ? zone.lowpassHz : 20000, 100, 24000);
  }

  let underwater = { gainScale: 1, lowpassHz: 20000 };
  if (listener?.environment === "underwater" || zone?.kind === "underwater") {
    const depth = Math.max(0, -(listener?.position?.y ?? 0));
    underwater = underwaterMuffle(depth);
  }

  const gain = clamp(baseGain * att * zoneGain * underwater.gainScale, 0, 1);
  const lowpassHz = Math.round(clamp(Math.min(zoneLowpass, underwater.lowpassHz) * occ, 100, 20000));

  return {
    gain,
    pan: clamp(pan, -1, 1),
    lowpassHz,
    pitch: doppler,
    distance,
    attenuation: att,
    reason: "ok"
  };
}
