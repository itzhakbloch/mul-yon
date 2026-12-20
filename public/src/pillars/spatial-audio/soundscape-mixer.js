import { AUDIO_BUSES, MAX_VOICES, clamp, createDefaultBuses, validateBuses } from "./schema.js";
import { computeEmitterGain } from "./attenuation.js";

function isFiniteNum(v) { return typeof v === "number" && Number.isFinite(v); }
function isPlainObject(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }

export function clampBusGains(buses) {
  const base = createDefaultBuses();
  const src = isPlainObject(buses) ? buses : {};
  const out = {};
  for (const bus of AUDIO_BUSES) {
    const b = isPlainObject(src[bus]) ? src[bus] : base[bus];
    out[bus] = {
      gain: clamp(isFiniteNum(b.gain) ? b.gain : base[bus].gain, 0, 1),
      muted: typeof b.muted === "boolean" ? b.muted : base[bus].muted
    };
  }
  return out;
}

export function applyBusMix(busGain, masterGain, muted) {
  if (muted) return 0;
  return clamp(busGain * masterGain, 0, 1);
}

export function rampGain(current, target, dtMs, rampMs = 120) {
  const from = clamp(isFiniteNum(current) ? current : 0, 0, 1);
  const to = clamp(isFiniteNum(target) ? target : 0, 0, 1);
  const dt = clamp(isFiniteNum(dtMs) ? dtMs : 0, 0, 60000);
  const ramp = clamp(isFiniteNum(rampMs) ? rampMs : 120, 1, 60000);
  if (dt <= 0) return from;
  const step = dt / ramp;
  if (Math.abs(to - from) <= step) return to;
  return from + Math.sign(to - from) * step;
}

export function ambientBedLevels(timeOfDay, crossfadeMs = 0) {
  // Deterministic crossfade schedule. crossfadeMs is offset into transition window (0..30000).
  const t = clamp(isFiniteNum(crossfadeMs) ? crossfadeMs : 0, 0, 30000) / 30000;
  if (timeOfDay === "day") return { day: 1, dusk: 0, night: 0 };
  if (timeOfDay === "dusk") {
    // blend day->dusk based on crossfade progress
    return { day: clamp(1 - t, 0, 1), dusk: clamp(t, 0, 1), night: 0 };
  }
  if (timeOfDay === "night") {
    // blend dusk->night based on crossfade progress
    return { dusk: clamp(1 - t, 0, 1), night: clamp(t, 0, 1), day: 0 };
  }
  return { day: 1, dusk: 0, night: 0 };
}

function emitterSortKey(a, b) {
  // Higher effective priority first, then louder gain, then stable id.
  if (b.priority !== a.priority) return b.priority - a.priority;
  if (b.computedGain !== a.computedGain) return b.computedGain - a.computedGain;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function selectActiveVoices(candidates, maxVoices = MAX_VOICES) {
  const cap = clamp(Number.isInteger(maxVoices) ? maxVoices : MAX_VOICES, 1, MAX_VOICES);
  const list = Array.isArray(candidates) ? candidates.slice() : [];
  list.sort(emitterSortKey);
  const active = list.slice(0, cap);
  const dropped = list.slice(cap).map((v) => v.id);
  return { active, dropped };
}

export function buildRenderPlan({ emitters, listener, zones = [], buses, previousGains = {}, dtMs = 0, maxVoices = MAX_VOICES }) {
  const safeBuses = clampBusGains(buses);
  const busErrors = validateBuses(safeBuses);
  const prev = isPlainObject(previousGains) ? previousGains : {};
  const zoneList = Array.isArray(zones) ? zones : [];
  const candidates = [];

  for (const emitter of Array.isArray(emitters) ? emitters : []) {
    if (!emitter || typeof emitter !== "object") continue;
    const zone = zoneList.find((z) => z && z.id === emitter.zoneId) || null;
    const computed = computeEmitterGain({ emitter, listener, zone });
    const bus = safeBuses[emitter.bus] || { gain: 1, muted: false };
    const master = safeBuses.master;
    const busMixed = applyBusMix(bus.gain, master.gain, master.muted || bus.muted);
    const targetGain = clamp(computed.gain * busMixed, 0, 1);
    candidates.push({
      id: emitter.id,
      bus: emitter.bus,
      priority: isFiniteNum(emitter.priority) ? emitter.priority : 0,
      computedGain: targetGain,
      targetGain,
      pan: computed.pan,
      lowpassHz: computed.lowpassHz,
      pitch: computed.pitch,
      distance: computed.distance ?? null,
      reason: computed.reason,
      loop: Boolean(emitter.loop)
    });
  }

  const { active, dropped } = selectActiveVoices(candidates, maxVoices);
  const voices = active.map((voice) => {
    const prevGain = clamp(isFiniteNum(prev[voice.id]) ? prev[voice.id] : 0, 0, 1);
    const gain = rampGain(prevGain, voice.targetGain, dtMs, 120);
    return { ...voice, gain };
  });

  // include ramped-down voices for previously active emitters that were dropped or absent
  for (const [id, prevGain] of Object.entries(prev)) {
    if (!isFiniteNum(prevGain) || prevGain <= 0.001) continue;
    if (voices.find((v) => v.id === id)) continue;
    const gain = rampGain(prevGain, 0, dtMs, 120);
    if (gain > 0.001) {
      voices.push({ id, bus: "spatial", priority: -1, computedGain: 0, targetGain: 0, pan: 0, lowpassHz: 20000, pitch: 1, distance: null, reason: "release", loop: false, gain });
    }
  }

  const gainsById = {};
  for (const v of voices) gainsById[v.id] = v.gain;

  return {
    ok: busErrors.length === 0,
    errors: busErrors,
    buses: safeBuses,
    voices,
    droppedVoiceIds: dropped,
    gainsById,
    voiceCount: voices.filter((v) => v.gain > 0.001).length
  };
}
