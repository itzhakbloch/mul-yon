export const SPATIAL_AUDIO_SCHEMA_VERSION = 1;

export const AUDIO_BUSES = Object.freeze(["master", "ambience", "sfx", "ui", "spatial"]);
export const ATTENUATION_MODELS = Object.freeze(["linear", "inverse-clamped", "exponential"]);
export const ZONE_KINDS = Object.freeze(["street", "interior-room", "waterfront", "underwater", "space-cockpit", "vacuum"]);
export const TIME_OF_DAY = Object.freeze(["day", "dusk", "night"]);

export const MAX_EMITTERS = 64;
export const MAX_ZONES = 32;
export const MAX_VOICES = 16;
export const MAX_GAIN = 1;
export const MAX_DISTANCE = 10000;

function isPlainObject(value) { return Boolean(value) && typeof value === "object" && !Array.isArray(value); }
function isFiniteNum(value) { return typeof value === "number" && Number.isFinite(value); }
function in01(value) { return isFiniteNum(value) && value >= 0 && value <= 1; }
function isVec3(v) { return isPlainObject(v) && isFiniteNum(v.x) && isFiniteNum(v.y) && isFiniteNum(v.z); }
function isId(value) { return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 64; }

export function clamp(value, min, max) {
  if (!isFiniteNum(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function validateEmitter(emitter) {
  const errors = [];
  if (!isPlainObject(emitter)) return ["emitter: expected plain object"];
  if (!isId(emitter.id)) errors.push("emitter.id: invalid");
  if (!AUDIO_BUSES.includes(emitter.bus) || emitter.bus === "master") errors.push("emitter.bus: invalid");
  if (!isVec3(emitter.position)) errors.push("emitter.position: expected vec3");
  if (!isFiniteNum(emitter.gain) || emitter.gain < 0 || emitter.gain > MAX_GAIN) errors.push("emitter.gain: 0..1");
  if (!isFiniteNum(emitter.refDistance) || emitter.refDistance < 0 || emitter.refDistance > MAX_DISTANCE) errors.push("emitter.refDistance: invalid");
  if (!isFiniteNum(emitter.maxDistance) || emitter.maxDistance < 0 || emitter.maxDistance > MAX_DISTANCE) errors.push("emitter.maxDistance: invalid");
  if (isFiniteNum(emitter.refDistance) && isFiniteNum(emitter.maxDistance) && emitter.maxDistance < emitter.refDistance) errors.push("emitter.maxDistance: must be >= refDistance");
  if (!ATTENUATION_MODELS.includes(emitter.rolloff)) errors.push("emitter.rolloff: invalid");
  if (!isFiniteNum(emitter.priority) || emitter.priority < 0 || emitter.priority > 100) errors.push("emitter.priority: 0..100");
  if (typeof emitter.loop !== "boolean") errors.push("emitter.loop: boolean required");
  if (!(emitter.zoneId === null || isId(emitter.zoneId))) errors.push("emitter.zoneId: invalid");
  if (!(emitter.occlusion === undefined || in01(emitter.occlusion))) errors.push("emitter.occlusion: 0..1");
  return errors;
}

export function validateZone(zone) {
  const errors = [];
  if (!isPlainObject(zone)) return ["zone: expected plain object"];
  if (!isId(zone.id)) errors.push("zone.id: invalid");
  if (!ZONE_KINDS.includes(zone.kind)) errors.push("zone.kind: invalid");
  if (!isVec3(zone.center)) errors.push("zone.center: expected vec3");
  if (!isFiniteNum(zone.radius) || zone.radius < 0 || zone.radius > MAX_DISTANCE) errors.push("zone.radius: invalid");
  if (!isFiniteNum(zone.reverbSend) || zone.reverbSend < 0 || zone.reverbSend > 1) errors.push("zone.reverbSend: 0..1");
  if (!isFiniteNum(zone.lowpassHz) || zone.lowpassHz < 100 || zone.lowpassHz > 24000) errors.push("zone.lowpassHz: 100..24000");
  if (!isFiniteNum(zone.gainScale) || zone.gainScale < 0 || zone.gainScale > 1) errors.push("zone.gainScale: 0..1");
  return errors;
}

export function validateSoundscape(soundscape) {
  const errors = [];
  if (!isPlainObject(soundscape)) return ["soundscape: expected plain object"];
  if (!isId(soundscape.id)) errors.push("soundscape.id: invalid");
  if (!TIME_OF_DAY.includes(soundscape.timeOfDay)) errors.push("soundscape.timeOfDay: invalid");
  if (!isId(soundscape.ambienceBedId)) errors.push("soundscape.ambienceBedId: invalid");
  if (!in01(soundscape.ambienceGain)) errors.push("soundscape.ambienceGain: 0..1");
  return errors;
}

export function createDefaultBuses() {
  return {
    master: { gain: 1, muted: false },
    ambience: { gain: 0.8, muted: false },
    sfx: { gain: 1, muted: false },
    ui: { gain: 0.9, muted: false },
    spatial: { gain: 1, muted: false }
  };
}

export function validateBuses(buses) {
  const errors = [];
  if (!isPlainObject(buses)) return ["buses: expected plain object"];
  for (const bus of AUDIO_BUSES) {
    const b = buses[bus];
    if (!isPlainObject(b)) { errors.push(`buses.${bus}: expected object`); continue; }
    if (!in01(b.gain)) errors.push(`buses.${bus}.gain: 0..1`);
    if (typeof b.muted !== "boolean") errors.push(`buses.${bus}.muted: boolean required`);
  }
  return errors;
}

export function validateListener(listener) {
  const errors = [];
  if (!isPlainObject(listener)) return ["listener: expected plain object"];
  if (!isVec3(listener.position)) errors.push("listener.position: expected vec3");
  if (!isVec3(listener.forward)) errors.push("listener.forward: expected vec3");
  if (!isVec3(listener.right)) errors.push("listener.right: expected vec3");
  if (!(listener.velocity === undefined || isVec3(listener.velocity))) errors.push("listener.velocity: expected vec3");
  if (!(listener.environment === undefined || ZONE_KINDS.includes(listener.environment))) errors.push("listener.environment: invalid");
  return errors;
}

export function defaultListener() {
  return { position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, right: { x: 1, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, environment: "street" };
}
