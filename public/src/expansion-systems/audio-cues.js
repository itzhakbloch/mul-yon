// Pure procedural audio cue descriptors for ocean, space, and camera states.
// No AudioContext, DOM, WebGL, storage, network, or wall clock: the browser
// shell maps these layers to real nodes. Gains are always clamped to 0..1.

export const AUDIO_CUES_VERSION = 1;
export const SOUND_SPEED_SEAWATER = 1500;
export const SOUND_SPEED_AIR = 343;
export const OCEAN_LAYER_IDS = Object.freeze([
  "oceanAmbient", "hullCreak", "sonarPing", "bubbleBursts", "propulsionHum", "footsteps"
]);
export const SPACE_LAYER_IDS = Object.freeze([
  "lifeSupport", "thrusterRumble", "reentryCrackle", "dockingChime", "beaconPulse", "footsteps"
]);
export const CAMERA_LAYER_IDS = Object.freeze(["interiorTransition"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function numberOr(value, fallback) {
  return isFiniteNumber(value) ? value : fallback;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function layer(gain, params = {}) {
  const resolved = { gain: clamp(numberOr(gain, 0), 0, 1) };
  for (const [key, value] of Object.entries(params)) {
    if (isFiniteNumber(value)) resolved[key] = value;
    else if (typeof value === "boolean" || typeof value === "string") resolved[key] = value;
    else if (Array.isArray(value)) resolved[key] = value.filter(item => typeof item === "string" || isFiniteNumber(item));
  }
  return resolved;
}

/**
 * Map a world/vehicle/camera snapshot to target sound layers.
 * Snapshot fields are all optional and sanitized:
 * environment, depth, pressure, speed, throttle, boost, heat, hullIntegrity,
 * currentSpeed, bubbleRate, sonar { active, pingRadius, maxRadius, echoes },
 * insideHull, atmosphereDensity, dockingLatched, beacon, cameraMode,
 * muted, reducedAudio, timeSeconds.
 */
export function generateAudioCues(snapshot = {}) {
  const input = isPlainObject(snapshot) ? snapshot : {};
  const environment = input.environment === "space" ? "space" : "ocean";
  const muted = input.muted === true;
  const reducedAudio = input.reducedAudio === true;
  const insideHull = input.insideHull === true;
  const depth = clamp(numberOr(input.depth, 0), 0, 1000);
  const pressure = clamp(numberOr(input.pressure, depth / 140), 0, 1);
  const speed = clamp(numberOr(input.speed, 0), 0, 200);
  const throttle = clamp(numberOr(input.throttle, 0), -1, 1);
  const heat = clamp(numberOr(input.heat, 0), 0, 1);
  const hullIntegrity = clamp(numberOr(input.hullIntegrity, 1), 0, 1);
  const currentSpeed = clamp(numberOr(input.currentSpeed, 0), 0, 20);
  const bubbleRate = clamp(numberOr(input.bubbleRate, 2), 0, 40);
  const atmosphereDensity = clamp(numberOr(input.atmosphereDensity, environment === "ocean" ? 1 : 0), 0, 1);
  const cameraMode = typeof input.cameraMode === "string" ? input.cameraMode : "third-person";
  const onFoot = cameraMode === "first-person" || cameraMode === "third-person";
  const timeSeconds = Math.max(0, numberOr(input.timeSeconds, 0));
  const vacuumAttenuation = environment === "space" && atmosphereDensity <= 0.001 && !insideHull ? 0 : 1;

  const sonarSource = isPlainObject(input.sonar) ? input.sonar : {};
  const sonarActive = sonarSource.active === true;
  const pingRadius = clamp(numberOr(sonarSource.pingRadius, 0), 0, 1000);
  const maxRadius = clamp(numberOr(sonarSource.maxRadius, 45), 1, 1000);
  const echoes = (Array.isArray(sonarSource.echoes) ? sonarSource.echoes : [])
    .filter(echo => isPlainObject(echo) && typeof echo.id === "string" && isFiniteNumber(echo.distance) && echo.distance >= 0)
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
  const nearestEcho = echoes[0] ?? null;

  const layers = {};
  if (environment === "ocean") {
    layers.oceanAmbient = layer(0.26 + currentSpeed * 0.02, {
      lowpassHz: lerp(6000, 320, clamp(depth / 140, 0, 1)),
      currentGain: clamp(currentSpeed / 10, 0, 1),
      depth
    });
    layers.hullCreak = layer(pressure * pressure * 0.3, {
      probabilityPerSecond: pressure * pressure * 0.4,
      centerHz: 90 + pressure * 140,
      pressure,
      hullIntegrity
    });
    layers.sonarPing = layer(sonarActive ? 0.7 * (1 - clamp(pingRadius / maxRadius, 0, 1) * 0.5) : 0, {
      frequencyHz: clamp(1400 - depth * 4, 420, 1400),
      echoDistance: nearestEcho ? nearestEcho.distance : -1,
      echoDelaySeconds: nearestEcho ? (2 * nearestEcho.distance) / SOUND_SPEED_SEAWATER : 0,
      echoIds: echoes.map(echo => echo.id)
    });
    layers.bubbleBursts = layer(clamp(bubbleRate / 40, 0, 1) * 0.2, {
      ratePerSecond: bubbleRate,
      popHz: 320 + bubbleRate * 6
    });
    layers.propulsionHum = layer(clamp(speed / 8, 0, 1) * 0.3, {
      pitchHz: 55 + speed * 9,
      speed
    });
    layers.footsteps = layer(onFoot ? clamp(speed / 5, 0, 1) * 0.25 : 0, {
      strideHz: 1.6 + speed * 0.35
    });
  } else {
    layers.lifeSupport = layer(insideHull ? 0.18 : 0, { humHz: 120, fanHz: 240 });
    layers.thrusterRumble = layer(Math.abs(throttle) * 0.45 * vacuumAttenuation, {
      pitchHz: 40 + Math.abs(throttle) * 80 + (input.boost === true ? 60 : 0),
      boost: input.boost === true,
      attenuation: vacuumAttenuation
    });
    layers.reentryCrackle = layer(heat * 0.6 * vacuumAttenuation, {
      brightness: 0.3 + heat * 0.7,
      heat
    });
    layers.dockingChime = layer(input.dockingLatched === true ? 0.55 : 0, { frequencyHz: 880 });
    const beacon = input.beacon === true;
    const pulse = 0.5 + 0.5 * Math.sin((timeSeconds * Math.PI * 2) / 6);
    layers.beaconPulse = layer(beacon ? 0.12 * pulse : 0, { frequencyHz: 520, pulse });
    layers.footsteps = layer(insideHull && onFoot ? clamp(speed / 5, 0, 1) * 0.2 : 0, {
      strideHz: 1.6 + speed * 0.35
    });
  }
  layers.interiorTransition = layer(0.08, { crossfade: insideHull ? 1 : 0 });

  for (const id of Object.keys(layers)) {
    const gain = layers[id].gain;
    layers[id] = {
      ...layers[id],
      gain: muted ? 0 : clamp(reducedAudio ? gain * 0.5 : gain, 0, 1)
    };
  }

  return {
    version: AUDIO_CUES_VERSION,
    environment,
    muted,
    reducedAudio,
    vacuumAttenuation,
    masterGain: muted ? 0 : reducedAudio ? 0.5 : 0.9,
    layers
  };
}

export function createAudioCueState() {
  return {
    version: AUDIO_CUES_VERSION,
    timeSeconds: 0,
    environment: "ocean",
    masterGain: 0,
    layers: {}
  };
}

export function normalizeAudioCueState(state) {
  if (!isPlainObject(state) || state.version !== AUDIO_CUES_VERSION) return createAudioCueState();
  const layers = {};
  if (isPlainObject(state.layers)) {
    for (const [id, value] of Object.entries(state.layers)) {
      if (!isPlainObject(value)) continue;
      const cleaned = {};
      for (const [key, entry] of Object.entries(value)) {
        if (isFiniteNumber(entry)) cleaned[key] = entry;
        else if (typeof entry === "boolean" || typeof entry === "string") cleaned[key] = entry;
        else if (Array.isArray(entry)) cleaned[key] = entry.filter(item => typeof item === "string");
      }
      cleaned.gain = clamp(numberOr(cleaned.gain, 0), 0, 1);
      layers[id] = cleaned;
    }
  }
  return {
    version: AUDIO_CUES_VERSION,
    timeSeconds: Math.max(0, numberOr(state.timeSeconds, 0)),
    environment: state.environment === "space" ? "space" : "ocean",
    masterGain: clamp(numberOr(state.masterGain, 0), 0, 1),
    layers
  };
}

/**
 * Exponentially ramp every numeric layer parameter toward the target cues, so
 * a mode change never clicks. Returns a fresh state.
 */
export function stepAudioCues(state, snapshot = {}, dt = 0, options = {}) {
  const current = normalizeAudioCueState(state);
  const input = isPlainObject(snapshot) ? snapshot : {};
  const target = generateAudioCues({
    ...input,
    muted: input.muted ?? options.muted,
    reducedAudio: input.reducedAudio ?? options.reducedAudio
  });
  const delta = clamp(numberOr(dt, 0), 0, 0.1);
  if (delta === 0) return current;
  const rampRate = Math.max(0.1, numberOr(options.rampRate, 8));
  const factor = 1 - Math.exp(-rampRate * delta);
  const ids = new Set([...Object.keys(current.layers), ...Object.keys(target.layers)]);
  const layers = {};
  for (const id of ids) {
    const to = target.layers[id] ?? { ...(current.layers[id] ?? { gain: 0 }), gain: 0 };
    const from = current.layers[id] ?? { ...to, gain: 0 };
    const merged = {};
    for (const [key, value] of Object.entries(to)) {
      if (isFiniteNumber(value)) merged[key] = lerp(numberOr(from[key], value), value, factor);
      else merged[key] = value;
    }
    merged.gain = clamp(numberOr(merged.gain, 0), 0, 1);
    layers[id] = merged;
  }
  return {
    version: AUDIO_CUES_VERSION,
    timeSeconds: current.timeSeconds + delta,
    environment: target.environment,
    masterGain: clamp(lerp(current.masterGain, target.masterGain, factor), 0, 1),
    layers
  };
}

export function getActiveAudioLayers(cues) {
  const layers = isPlainObject(cues?.layers) ? cues.layers : {};
  return Object.entries(layers)
    .filter(([, value]) => numberOr(value.gain, 0) > 1e-4)
    .map(([id, value]) => ({ id, gain: value.gain }));
}

export function describeAudioCues(cues) {
  if (!isPlainObject(cues)) return "No audio cues.";
  const active = getActiveAudioLayers(cues);
  return `${cues.environment} audio · ${active.length} active layers · master ${numberOr(cues.masterGain, 0).toFixed(2)}${cues.muted ? " · muted" : ""}.`;
}
