import {
  SPATIAL_AUDIO_SCHEMA_VERSION,
  MAX_EMITTERS,
  MAX_ZONES,
  MAX_VOICES,
  createDefaultBuses,
  validateEmitter,
  validateZone,
  validateListener,
  validateBuses,
  validateSoundscape,
  defaultListener,
  clamp
} from "./schema.js";
import { buildRenderPlan, ambientBedLevels, clampBusGains } from "./soundscape-mixer.js";

export const SPATIAL_AUDIO_PILLAR_ID = "spatial-audio";
export const SPATIAL_AUDIO_PILLAR_VERSION = 1;

function isPlainObject(v) { return Boolean(v) && typeof v === "object" && !Array.isArray(v); }
function isFiniteNum(v) { return typeof v === "number" && Number.isFinite(v); }
function clone(v) { return structuredClone(v); }

function failure(code, error, pillar) {
  return { ok: false, code, error, pillar };
}

function makeState() {
  return {
    version: SPATIAL_AUDIO_SCHEMA_VERSION,
    buses: createDefaultBuses(),
    listener: defaultListener(),
    emitters: [],
    zones: [],
    soundscapes: [],
    activeSoundscapeId: null,
    crossfadeMs: 0,
    previousGains: {},
    maxVoices: MAX_VOICES
  };
}

export function init(options = {}) {
  if (!isPlainObject(options)) throw new TypeError("options: expected a plain object");
  const maxVoices = options.maxVoices === undefined ? MAX_VOICES : options.maxVoices;
  if (!Number.isInteger(maxVoices) || maxVoices < 1 || maxVoices > MAX_VOICES) {
    throw new Error(`options.maxVoices: expected integer 1..${MAX_VOICES}`);
  }
  const state = makeState();
  state.maxVoices = maxVoices;
  if (options.buses !== undefined) {
    const errs = validateBuses(options.buses);
    if (errs.length) throw new Error(`Invalid buses: ${errs[0]}`);
    state.buses = clampBusGains(options.buses);
  }
  if (options.listener !== undefined) {
    const errs = validateListener(options.listener);
    if (errs.length) throw new Error(`Invalid listener: ${errs[0]}`);
    state.listener = clone(options.listener);
  }
  return { id: SPATIAL_AUDIO_PILLAR_ID, version: SPATIAL_AUDIO_PILLAR_VERSION, status: "ready", state };
}

function guard(pillar) {
  if (!isPlainObject(pillar)) return { ok: false, code: "invalid-pillar", error: "pillar: expected plain object" };
  if (pillar.id !== SPATIAL_AUDIO_PILLAR_ID || pillar.version !== SPATIAL_AUDIO_PILLAR_VERSION) {
    return { ok: false, code: "invalid-pillar", error: "pillar: wrong id/version" };
  }
  if (pillar.status !== "ready" && pillar.status !== "disposed") {
    return { ok: false, code: "invalid-pillar", error: "pillar.status: invalid" };
  }
  if (pillar.status === "disposed") return { ok: false, code: "pillar-disposed", error: "pillar has been disposed" };
  if (!isPlainObject(pillar.state)) return { ok: false, code: "invalid-pillar", error: "pillar.state: missing" };
  return { ok: true };
}

function withState(pillar, nextState, payload = {}) {
  return { ok: true, code: payload.code || "ok", error: "", ...payload, pillar: { ...pillar, state: nextState } };
}

export function registerEmitter(pillar, emitter) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  const errs = validateEmitter(emitter); if (errs.length) return failure("invalid-emitter", errs[0], pillar);
  const next = clone(pillar.state);
  if (next.emitters.find((e) => e.id === emitter.id)) return failure("duplicate-emitter", `emitter "${emitter.id}" already exists`, pillar);
  if (next.emitters.length >= MAX_EMITTERS) return failure("emitter-limit", `max ${MAX_EMITTERS} emitters`, pillar);
  next.emitters.push(clone(emitter));
  return withState(pillar, next, { code: "emitter-registered", emitterId: emitter.id });
}

export function removeEmitter(pillar, emitterId) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  if (typeof emitterId !== "string") return failure("invalid-emitter-id", "emitterId: expected string", pillar);
  const next = clone(pillar.state);
  const before = next.emitters.length;
  next.emitters = next.emitters.filter((e) => e.id !== emitterId);
  if (next.emitters.length === before) return failure("not-found", `emitter "${emitterId}" not found`, pillar);
  delete next.previousGains[emitterId];
  return withState(pillar, next, { code: "emitter-removed", emitterId });
}

export function setListener(pillar, listener) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  const errs = validateListener(listener); if (errs.length) return failure("invalid-listener", errs[0], pillar);
  const next = clone(pillar.state);
  next.listener = clone(listener);
  return withState(pillar, next, { code: "listener-updated" });
}

export function registerZone(pillar, zone) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  const errs = validateZone(zone); if (errs.length) return failure("invalid-zone", errs[0], pillar);
  const next = clone(pillar.state);
  if (next.zones.find((z) => z.id === zone.id)) return failure("duplicate-zone", `zone "${zone.id}" already exists`, pillar);
  if (next.zones.length >= MAX_ZONES) return failure("zone-limit", `max ${MAX_ZONES} zones`, pillar);
  next.zones.push(clone(zone));
  return withState(pillar, next, { code: "zone-registered", zoneId: zone.id });
}

export function setBus(pillar, busId, patch) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  if (typeof busId !== "string" || !(busId in pillar.state.buses)) return failure("invalid-bus", "unknown bus", pillar);
  if (!isPlainObject(patch)) return failure("invalid-bus-patch", "patch: expected object", pillar);
  const next = clone(pillar.state);
  const bus = { ...next.buses[busId] };
  if ("gain" in patch) {
    if (!isFiniteNum(patch.gain) || patch.gain < 0 || patch.gain > 1) return failure("invalid-bus-patch", "gain: 0..1", pillar);
    bus.gain = patch.gain;
  }
  if ("muted" in patch) {
    if (typeof patch.muted !== "boolean") return failure("invalid-bus-patch", "muted: boolean", pillar);
    bus.muted = patch.muted;
  }
  next.buses[busId] = bus;
  return withState(pillar, next, { code: "bus-updated", busId });
}

export function setSoundscape(pillar, soundscape) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  const errs = validateSoundscape(soundscape); if (errs.length) return failure("invalid-soundscape", errs[0], pillar);
  const next = clone(pillar.state);
  next.soundscapes = next.soundscapes.filter((s) => s.id !== soundscape.id);
  next.soundscapes.push(clone(soundscape));
  next.activeSoundscapeId = soundscape.id;
  next.crossfadeMs = 0;
  return withState(pillar, next, { code: "soundscape-set", soundscapeId: soundscape.id });
}

export function getRenderPlan(pillar, options = {}) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  const dtMs = options.dtMs === undefined ? 0 : options.dtMs;
  if (!isFiniteNum(dtMs) || dtMs < 0 || dtMs > 60000) return failure("invalid-dt", "dtMs: 0..60000", pillar);
  const plan = buildRenderPlan({
    emitters: pillar.state.emitters,
    listener: pillar.state.listener,
    zones: pillar.state.zones,
    buses: pillar.state.buses,
    previousGains: pillar.state.previousGains,
    dtMs,
    maxVoices: pillar.state.maxVoices
  });
  const activeSoundscape = pillar.state.soundscapes.find((s) => s.id === pillar.state.activeSoundscapeId) || null;
  const ambient = activeSoundscape ? ambientBedLevels(activeSoundscape.timeOfDay, pillar.state.crossfadeMs) : ambientBedLevels("day", 0);
  return { ok: true, code: "render-plan", error: "", pillar, plan, ambient, activeSoundscapeId: pillar.state.activeSoundscapeId };
}

export function update(pillar, dtMs = 0) {
  const g = guard(pillar); if (!g.ok) return failure(g.code, g.error, pillar);
  if (!isFiniteNum(dtMs) || dtMs < 0 || dtMs > 60000) return failure("invalid-dt", "dtMs: 0..60000", pillar);
  const planResult = getRenderPlan(pillar, { dtMs });
  if (!planResult.ok) return planResult;
  const next = clone(pillar.state);
  next.previousGains = planResult.plan.gainsById;
  next.crossfadeMs = clamp((isFiniteNum(next.crossfadeMs) ? next.crossfadeMs : 0) + dtMs, 0, 30000);
  return withState(pillar, next, { code: "updated", plan: planResult.plan, ambient: planResult.ambient, dtMs });
}

export function dispose(pillar) {
  if (!isPlainObject(pillar)) return failure("invalid-pillar", "pillar: expected plain object", null);
  if (pillar.id !== SPATIAL_AUDIO_PILLAR_ID || pillar.version !== SPATIAL_AUDIO_PILLAR_VERSION) {
    return failure("invalid-pillar", "pillar: wrong id/version", pillar);
  }
  if (pillar.status === "disposed") return { ok: true, code: "already-disposed", error: "", pillar };
  if (pillar.status !== "ready") return failure("invalid-pillar", "pillar.status: invalid", pillar);
  return { ok: true, code: "disposed", error: "", pillar: { ...pillar, status: "disposed", state: null } };
}
