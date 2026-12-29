// Browser-shell bridge between the spatial-audio pillar and a guarded WebAudio
// synthesizer. The pillar is consumed read-only; the synthesizer produces all
// sound procedurally (zero audio files) and stays strictly OFF until the player
// flips the "Spatial audio" menu toggle. No DOM, storage, or network here.

import {
  dispose as disposeSpatialAudio,
  getRenderPlan,
  init,
  registerEmitter,
  registerZone,
  setListener,
  setSoundscape,
  update as updateSpatialAudio
} from "../../pillars/spatial-audio/index.js";

export const AUDIO_BRIDGE_VERSION = 1;
export const AUDIO_STATUS = Object.freeze(["off", "active", "unavailable"]);
export const AUDIO_MASTER_GAIN = 0.12;

const STREET_EMITTER = Object.freeze({
  id: "street-ambience",
  bus: "ambience",
  position: Object.freeze({ x: 0, y: 0, z: 0 }),
  gain: 0.35,
  refDistance: 5,
  maxDistance: 80,
  rolloff: "inverse-clamped",
  priority: 10,
  loop: true,
  zoneId: null
});

const DINER_EMITTER = Object.freeze({
  id: "diner-room",
  bus: "spatial",
  position: Object.freeze({ x: 0, y: 0, z: 0 }),
  gain: 0.5,
  refDistance: 2,
  maxDistance: 30,
  rolloff: "inverse-clamped",
  priority: 25,
  loop: true,
  zoneId: "diner-interior"
});

const FOOTSTEP_EMITTER = Object.freeze({
  id: "footsteps",
  bus: "sfx",
  position: Object.freeze({ x: 0, y: 0, z: 0 }),
  gain: 0.25,
  refDistance: 1,
  maxDistance: 8,
  rolloff: "linear",
  priority: 40,
  loop: false,
  zoneId: null
});

const QUIET_EMITTER = Object.freeze({
  id: "quiet-hum",
  bus: "ambience",
  position: Object.freeze({ x: -8, y: 0, z: -30 }),
  gain: 0.3,
  refDistance: 2,
  maxDistance: 20,
  rolloff: "inverse-clamped",
  priority: 5,
  loop: true,
  zoneId: "quiet-promenade"
});

const DINER_ZONE = Object.freeze({
  id: "diner-interior",
  kind: "interior-room",
  center: Object.freeze({ x: 0, y: 0, z: 0 }),
  radius: 12,
  reverbSend: 0.25,
  lowpassHz: 2200,
  gainScale: 0.75
});

const QUIET_ZONE = Object.freeze({
  id: "quiet-promenade",
  kind: "street",
  center: Object.freeze({ x: -8, y: 0, z: -30 }),
  radius: 6,
  reverbSend: 0.05,
  lowpassHz: 12000,
  gainScale: 0.45
});

const round3 = value => Math.round((Number.isFinite(value) ? value : 0) * 1000) / 1000;

/** Build the demo street soundscape on a fresh pillar state. */
export function createAudioPillar({ timeOfDay = "day" } = {}) {
  const errors = [];
  let pillar = init({ maxVoices: 8 });
  const steps = [
    () => registerZone(pillar, DINER_ZONE),
    () => registerZone(pillar, QUIET_ZONE),
    () => registerEmitter(pillar, STREET_EMITTER),
    () => registerEmitter(pillar, DINER_EMITTER),
    () => registerEmitter(pillar, FOOTSTEP_EMITTER),
    () => registerEmitter(pillar, QUIET_EMITTER),
    () => setSoundscape(pillar, { id: "brooklyn-day", timeOfDay, ambienceBedId: "street-hum", ambienceGain: 0.3 })
  ];
  for (const step of steps) {
    const result = step();
    if (!result.ok) {
      errors.push(result.error);
    } else {
      pillar = result.pillar;
    }
  }
  return { ok: errors.length === 0, errors, pillar };
}

/** Nearest registered zone containing the listener, or null. */
export function findListenerZone(listener, zones) {
  if (!listener?.position || !Array.isArray(zones)) return null;
  for (const zone of zones) {
    if (!zone?.center) continue;
    const distance = Math.hypot(
      listener.position.x - zone.center.x,
      listener.position.y - zone.center.y,
      listener.position.z - zone.center.z
    );
    if (distance <= zone.radius) return zone;
  }
  return null;
}

/** Plain, render-ready snapshot of the pillar mixer plan (no pillar state leaks). */
export function buildAudioSnapshot(pillar, { dtMs = 0, listener = null } = {}) {
  const planResult = getRenderPlan(pillar, { dtMs });
  if (!planResult.ok) {
    return {
      ok: false,
      error: planResult.error,
      voices: [],
      ambient: { day: 0, dusk: 0, night: 0 },
      buses: {},
      activeSoundscapeId: null,
      quietZoneId: null,
      masterGain: 1
    };
  }
  const listenerState = listener ?? pillar.state.listener;
  // The master dip is driven by quiet street zones only: interior-room zones
  // already muffle their own emitters and must not be applied twice.
  const quietZone = findListenerZone(listenerState, pillar.state.zones.filter(zone => zone.kind === "street"));
  return {
    ok: true,
    error: "",
    voices: planResult.plan.voices.map(voice => ({
      id: voice.id,
      bus: voice.bus,
      gain: round3(voice.gain),
      pan: round3(voice.pan),
      lowpassHz: voice.lowpassHz
    })),
    ambient: { ...planResult.ambient },
    buses: planResult.plan.buses,
    activeSoundscapeId: planResult.activeSoundscapeId,
    quietZoneId: quietZone?.id ?? null,
    masterGain: quietZone ? quietZone.gainScale : 1
  };
}

/** English status label for the menu toggle. */
export function describeAudioStatus(status) {
  if (status === "active") return "Active";
  if (status === "unavailable") return "Unavailable";
  return "Off";
}

function defaultAudioContextFactory() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (typeof AudioContextClass !== "function") return null;
  try {
    return new AudioContextClass();
  } catch {
    return null;
  }
}

function setParam(param, value, at) {
  if (!param) return;
  try {
    if (typeof param.setTargetAtTime === "function") param.setTargetAtTime(value, at, 0.08);
    else param.value = value;
  } catch {
    param.value = value;
  }
}

/**
 * Create the live bridge. Nothing is constructed or resumed until toggle()
 * is called; without a usable AudioContext the toggle reports "Unavailable".
 */
export function createAudioBridge({
  state,
  audioContextFactory = defaultAudioContextFactory,
  now = () => (typeof performance === "undefined" ? 0 : performance.now())
} = {}) {
  const built = createAudioPillar();
  let pillar = built.pillar;
  let enabled = false;
  let status = "off";
  let context = null;
  let graph = null;
  let lastTickAt = 0;
  let footstepAccumulator = 0;
  let pausedByVisibility = false;
  let snapshot = buildAudioSnapshot(pillar);

  function getStatusLabel() {
    return describeAudioStatus(status);
  }

  function getMenuState() {
    const label = `Spatial audio · ${getStatusLabel()}`;
    const description =
      status === "active"
        ? "Mute the procedural street and interior soundscape."
        : status === "unavailable"
          ? "WebAudio is unavailable in this browser."
          : "Enable the opt-in procedural soundscape.";
    return { label, description, status: getStatusLabel() };
  }

  function buildListener() {
    const camera = state?.camera ?? {};
    const position = Array.isArray(camera.position) ? camera.position : [0, 0, 0];
    const yaw = Number.isFinite(camera.yaw) ? camera.yaw : 0;
    return {
      position: { x: position[0] ?? 0, y: position[1] ?? 0, z: position[2] ?? 0 },
      forward: { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) },
      right: { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) },
      velocity: { x: 0, y: 0, z: 0 },
      environment: state?.world?.mode === "interior" ? "interior-room" : "street"
    };
  }

  function buildGraph(ctx) {
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 20000;
    lowpass.connect(master);
    const beds = [];
    for (const spec of [{ frequency: 110, type: "sine" }, { frequency: 165, type: "triangle" }]) {
      const oscillator = ctx.createOscillator();
      oscillator.type = spec.type;
      oscillator.frequency.value = spec.frequency;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      oscillator.connect(gain);
      gain.connect(lowpass);
      oscillator.start();
      beds.push({ oscillator, gain });
    }
    const footstep = ctx.createOscillator();
    footstep.type = "square";
    footstep.frequency.value = 90;
    const footstepGain = ctx.createGain();
    footstepGain.gain.value = 0;
    footstep.connect(footstepGain);
    footstepGain.connect(master);
    footstep.start();
    return { master, lowpass, beds, footstep, footstepGain };
  }

  function applySnapshot() {
    if (!graph || !context) return;
    const at = context.currentTime ?? 0;
    const master = snapshot.masterGain ?? 1;
    setParam(graph.master.gain, AUDIO_MASTER_GAIN * master, at);
    graph.beds.forEach((bed, index) => {
      const level = index === 0 ? snapshot.ambient.day ?? 0.5 : snapshot.ambient.dusk ?? 0.2;
      setParam(bed.gain.gain, 0.02 * level * master, at);
    });
    const muffled = snapshot.voices.some(voice => voice.id === "diner-room" && voice.gain > 0);
    if (graph.lowpass.frequency) graph.lowpass.frequency.value = muffled ? 1800 : 20000;
  }

  function start() {
    if (enabled) return getStatusLabel();
    if (pillar.status === "disposed") pillar = createAudioPillar().pillar;
    const ctx = audioContextFactory();
    if (!ctx || typeof ctx.createGain !== "function") {
      status = "unavailable";
      return getStatusLabel();
    }
    try {
      if (!pausedByVisibility) Promise.resolve(ctx.resume?.()).catch(() => {});
    } catch {
      // Autoplay policies may block resume; the context stays suspended and silent.
    }
    context = ctx;
    graph = buildGraph(ctx);
    enabled = true;
    status = "active";
    lastTickAt = now();
    footstepAccumulator = 0;
    applySnapshot();
    return getStatusLabel();
  }

  function stop() {
    if (enabled && graph) {
      const at = context?.currentTime ?? 0;
      setParam(graph.master.gain, 0, at);
      for (const bed of graph.beds) {
        try {
          bed.oscillator.stop?.();
        } catch {
          // Already stopped.
        }
      }
      try {
        graph.footstep.stop?.();
      } catch {
        // Already stopped.
      }
    }
    enabled = false;
    status = "off";
    graph = null;
    const ctx = context;
    context = null;
    try {
      Promise.resolve(ctx?.close?.()).catch(() => {});
    } catch {
      // Closing an already-closed context is harmless.
    }
  }

  function toggle() {
    if (enabled) {
      stop();
      return "Spatial audio is Off.";
    }
    const label = start();
    if (label === "Unavailable") return "Spatial audio is unavailable in this browser.";
    return "Spatial audio is Active (procedural WebAudio demo).";
  }

  function setPaused(paused) {
    pausedByVisibility = Boolean(paused);
    if (!enabled || !context) return false;
    try {
      if (pausedByVisibility) Promise.resolve(context.suspend?.()).catch(() => {});
      else Promise.resolve(context.resume?.()).catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  function update(deltaSeconds = 0) {
    if (!enabled || !context || !graph || pausedByVisibility) return null;
    const stamp = now();
    const dtMs = Math.min(Math.max((stamp - lastTickAt) || 0, 0), 1000);
    lastTickAt = stamp;
    const listener = buildListener();
    const listenerResult = setListener(pillar, listener);
    if (listenerResult.ok) pillar = listenerResult.pillar;
    const stepped = updateSpatialAudio(pillar, dtMs);
    if (stepped.ok) pillar = stepped.pillar;
    snapshot = buildAudioSnapshot(pillar, { dtMs, listener });
    applySnapshot();
    footstepAccumulator += dtMs || Math.min(Math.max(Number(deltaSeconds) * 1000 || 0, 0), 1000);
    if (footstepAccumulator >= 520) {
      footstepAccumulator = 0;
      const at = context.currentTime ?? 0;
      try {
        graph.footstepGain.gain.cancelScheduledValues?.(at);
        graph.footstepGain.gain.setValueAtTime?.(0.015, at);
        graph.footstepGain.gain.exponentialRampToValueAtTime?.(0.0001, at + 0.12);
      } catch {
        // Envelope scheduling is best-effort.
      }
    }
    return snapshot;
  }

  function dispose() {
    stop();
    const disposed = disposeSpatialAudio(pillar);
    if (disposed.ok) pillar = disposed.pillar;
    return { ok: true, status: getStatusLabel() };
  }

  function getSnapshot() {
    return snapshot;
  }

  function getPillar() {
    return pillar;
  }

  return {
    version: AUDIO_BRIDGE_VERSION,
    toggle,
    setPaused,
    isPausedByVisibility: () => pausedByVisibility,
    update,
    dispose,
    isEnabled: () => enabled,
    getStatusLabel,
    getMenuState,
    getSnapshot,
    getPillar
  };
}
