// Pure Web Audio API procedural soundscape for 1984 Brooklyn.
// Zero external audio files, zero URLs, zero CDNs, zero innerHTML, zero Hebrew.
// All pure helpers and the engine degrade to safe no-ops in Node / headless runtimes.

import {
  SHOP_AMBIENCE_SOURCES,
  resolveSoundscapeProfile,
  shouldTriggerHarborFoghorn
} from "./brooklyn-soundscape.js";

export { SHOP_AMBIENCE_SOURCES, resolveSoundscapeProfile, shouldTriggerHarborFoghorn };

export const BROOKLYN_AUDIO_VERSION = 1;

export const BROOKLYN_RADIO_STATIONS = Object.freeze([
  Object.freeze({ id: "off", label: "Radio Off", bpm: 0 }),
  Object.freeze({ id: "fm-synth-funk", label: "FM Synth-Funk 84", bpm: 108 }),
  Object.freeze({ id: "late-night-jazz", label: "Late-Night Jazz", bpm: 76 }),
  Object.freeze({ id: "street-beat", label: "Street Beat 98.4", bpm: 96 })
]);

export function resolveRadioStationById(id) {
  return BROOKLYN_RADIO_STATIONS.find(st => st.id === id) || BROOKLYN_RADIO_STATIONS[0];
}

export function getNextRadioStationId(currentId = "off") {
  const idx = BROOKLYN_RADIO_STATIONS.findIndex(st => st.id === currentId);
  const next = idx === -1 ? 1 : (idx + 1) % BROOKLYN_RADIO_STATIONS.length;
  return BROOKLYN_RADIO_STATIONS[next].id;
}

export function computeAudioAttenuation(distance, maxDistance = 24, rolloff = 1.5) {
  if (!Number.isFinite(distance) || distance < 0) return 0;
  const maxD = Number.isFinite(maxDistance) && maxDistance > 0 ? maxDistance : 24;
  if (distance >= maxD) return 0;
  const t = 1 - distance / maxD;
  const exp = Number.isFinite(rolloff) && rolloff > 0 ? rolloff : 1.5;
  return Math.max(0, Math.min(1, Math.pow(t, exp)));
}

export function resolveSurfaceFootstepKind({
  mode = "exterior",
  x = 0,
  z = 0,
  parallelOffsetX = 26,
  activeSmartBuildingId = null
} = {}) {
  if (mode !== "exterior") {
    return "wood";
  }
  if (activeSmartBuildingId === "corner-pharmacy" || activeSmartBuildingId === "empire-barber" || activeSmartBuildingId === "marina-diner") {
    return "tile";
  }
  if (activeSmartBuildingId === "needle-groove") {
    return "wood";
  }
  // Check whether player is on Greenpoint parallel street or Atlantic Ave
  const inGreenpoint = parallelOffsetX > 0 && x > parallelOffsetX * 0.65;
  const localX = inGreenpoint ? x - parallelOffsetX : x;
  if (Math.abs(localX) <= 5.5) {
    return "asphalt";
  }
  if (z >= -2.2 && z <= 0.2 && x > 6.5 && parallelOffsetX > 0 && x < parallelOffsetX - 6.5) {
    return "sidewalk";
  }
  return "sidewalk";
}

export function resolveAmbientBedMix({
  mode = "exterior",
  x = 0,
  z = 0,
  parallelOffsetX = 26,
  isGreenpointPrimary = false,
  musicActive = false,
  musicOrigin = null
} = {}) {
  const inInterior = mode !== "exterior";
  const nearGreenpointHarbor = isGreenpointPrimary
    ? z < -28
    : (parallelOffsetX > 0 && x > parallelOffsetX * 0.65 && z < -28);
  const harborDist = nearGreenpointHarbor ? Math.max(0, -z - 28) : -1;
  const harbor = inInterior ? 0 : (harborDist >= 0 ? Math.min(1, 0.25 + harborDist / 24) : 0);
  const city = inInterior ? 0.14 : Math.max(0.28, 0.68 - harbor * 0.38);
  const interior = inInterior ? 0.42 : 0;

  let music = 0;
  if (musicActive && Array.isArray(musicOrigin) && musicOrigin.length >= 3) {
    const dist = Math.hypot(x - musicOrigin[0], z - musicOrigin[2]);
    music = computeAudioAttenuation(dist, 20, 1.4) * (inInterior ? 0.85 : 0.72);
  }
  return { city, harbor, interior, music };
}

export function computeBedroomAcoustics({
  playerPos = [0, 1.65, 0],
  roomBounds = null,
  doorOpenAmount = 0,
  doorPos = [11.40, 4.65, -9.90]
} = {}) {
  const px = Number(playerPos?.[0]) || 0;
  const py = Number(playerPos?.[1]) || 0;
  const pz = Number(playerPos?.[2]) || 0;
  const feetY = py - 1.65;
  const b = roomBounds || {
    minX: 6.75, maxX: 12.25, minZ: -9.89, maxZ: -2.25, floorY: 3.55, ceilingY: 6.30
  };
  const doorOpen = Math.max(0, Math.min(1, Number(doorOpenAmount) || 0));

  // Ground floor, street, alley, Greenpoint pier, and all 4 shops: STRICTLY 0.0 bedroom gain.
  if (feetY < b.floorY - 0.85) {
    return {
      roomToneGain: 0,
      clockTickGain: 0,
      streetMuffleFactor: 1,
      streetFilterHz: 16000,
      insideRoom: false,
      isolatedOutside: true
    };
  }

  const insideRoom = (
    feetY >= b.floorY - 0.55 &&
    feetY <= b.ceilingY &&
    px >= b.minX && px <= b.maxX &&
    pz >= b.minZ && pz <= b.maxZ
  );
  if (insideRoom) {
    // Tightly muffles street traffic/chatter/radios when the bedroom door is closed.
    const streetMuffleFactor = 0.06 + doorOpen * 0.34;
    const streetFilterHz = 190 + doorOpen * 2600;
    return {
      roomToneGain: 0.14,
      clockTickGain: 0.05,
      streetMuffleFactor,
      streetFilterHz,
      insideRoom: true,
      isolatedOutside: false
    };
  }

  const doorDist = Math.hypot(px - doorPos[0], pz - doorPos[2]);
  if (doorOpen < 0.05 || doorDist > 3.2) {
    return {
      roomToneGain: 0,
      clockTickGain: 0,
      streetMuffleFactor: 1,
      streetFilterHz: 16000,
      insideRoom: false,
      isolatedOutside: true
    };
  }
  const atten = computeAudioAttenuation(doorDist, 3.2, 1.3) * doorOpen;
  return {
    roomToneGain: atten * 0.08,
    clockTickGain: atten * 0.025,
    streetMuffleFactor: 1 - atten * 0.25,
    streetFilterHz: 12000,
    insideRoom: false,
    isolatedOutside: atten < 0.05
  };
}

export function computePianoRoomAcoustics({
  playerPos = [0, 1.65, 0],
  roomBounds = null,
  doorOpenAmount = 0,
  doorPos = [-11.40, 4.65, -9.90]
} = {}) {
  const px = Number(playerPos?.[0]) || 0;
  const py = Number(playerPos?.[1]) || 0;
  const pz = Number(playerPos?.[2]) || 0;
  const feetY = py - 1.65;
  const b = roomBounds || {
    minX: -12.25, maxX: -6.75, minZ: -9.90, maxZ: -2.25, floorY: 3.55, ceilingY: 6.30
  };
  const doorOpen = Math.max(0, Math.min(1, Number(doorOpenAmount) || 0));

  // Ground floor, street, alley, Greenpoint pier, and all 4 ground shops:
  // STRICTLY 0.0 gain (zero outdoor or ground-floor bleed!).
  if (feetY < b.floorY - 0.85) {
    return { gain: 0, filterHz: 180, insideRoom: false, isolatedOutside: true };
  }

  const insideRoom = (
    feetY >= b.floorY - 0.55 &&
    feetY <= b.ceilingY &&
    px >= b.minX && px <= b.maxX &&
    pz >= b.minZ && pz <= b.maxZ
  );
  if (insideRoom) {
    return { gain: 0.78, filterHz: 16000, insideRoom: true, isolatedOutside: false };
  }

  // On the 2nd-floor upper landing right outside the apartment door:
  const doorDist = Math.hypot(px - doorPos[0], pz - doorPos[2]);
  if (doorOpen < 0.05) {
    // Closed door: strictly 0.0 beyond 1.1m, ultra-faint heavily muffled right at the jamb.
    if (doorDist <= 1.1) {
      return { gain: 0.018, filterHz: 230, insideRoom: false, isolatedOutside: true };
    }
    return { gain: 0, filterHz: 180, insideRoom: false, isolatedOutside: true };
  }

  // Door swung open from upper landing: smooth distance-weighted bleed onto landing.
  const landAtten = computeAudioAttenuation(doorDist, 3.8, 1.3);
  const gain = landAtten * doorOpen * 0.52;
  const filterHz = 360 + doorOpen * 10500;
  return { gain, filterHz, insideRoom: false, isolatedOutside: gain < 0.01 };
}

function createNoiseBuffer(ctx, seconds = 2.0) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.04 * white) / 1.04;
    data[i] = Math.max(-1, Math.min(1, last * 2.6));
  }
  return buf;
}

export function createBrooklynAudioEngine({ AudioContextCtor = null, enabled = true, coarsePointer = null } = {}) {
  const ctor = AudioContextCtor || (typeof globalThis !== "undefined" ? (globalThis.AudioContext || globalThis.webkitAudioContext || null) : null);
  const available = Boolean(enabled && typeof ctor === "function");
  const useEqualPower = typeof coarsePointer === "boolean"
    ? coarsePointer
    : Boolean(typeof globalThis !== "undefined" && globalThis.matchMedia?.("(pointer: coarse)")?.matches);

  let ctx = null;
  let masterGain = null;
  let cityGain = null;
  let cityLp = null;
  let chatterGain = null;
  let chatterLp = null;
  let harborGain = null;
  let interiorGain = null;
  let humGain = null;
  let tireGain = null;
  let engineGain = null;
  let engineOsc = null;
  let musicGain = null;
  let musicLp = null;
  let noiseBuf = null;
  let unlocked = false;
  let muted = false;
  let disposed = false;
  let suspendedByVisibility = false;
  let musicPlaying = false;
  let radioStationId = "off";
  let shopRadioActive = false;
  let shopRadioStationId = "off";
  let musicOrigin = [11.4, 1.0, -7.0];
  let musicTimer = 0;
  let musicStepIdx = 0;
  let activeNodes = [];
  let footstepCooldown = 0;
  let trafficCooldown = 6;
  let foghornCooldown = 14;
  let gullCryCooldown = 10;
  let lastSoundscapeProfile = null;
  let pianoGainNode = null;
  let pianoFilterNode = null;
  let pianoPannerNode = null;
  let pianoAudioBuf = null;
  let pianoSourceNode = null;
  let pianoLoadStarted = false;
  let pianoLoadInFlight = false;
  let pianoLoadRetryAfter = 0;
  let pianoDecodeUsed = false;
  let pianoStartOffset = 0;
  let pianoSourceStartCtxTime = 0;
  let pianoSourceStartOffset = 0;
  let pianoLastGain = 0;
  let pianoSilentSeconds = 0;

  // Distinct 1984 procedural loops per station (Hz)
  const STATION_CHORDS = {
    "late-night-jazz": [
      [196.0, 246.94, 293.66, 369.99], // Gmaj7
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [146.83, 220.0, 261.63, 329.63], // D9
      [196.0, 246.94, 293.66, 349.23]  // G7
    ],
    "fm-synth-funk": [
      [110.0, 220.0, 261.63, 329.63],  // Am funk bass+stab
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [146.83, 220.0, 261.63, 349.23], // Dm7
      [123.47, 196.0, 246.94, 293.66]  // G/B
    ],
    "street-beat": [
      [98.0, 146.83, 233.08, 293.66],  // Gm groove
      [87.31, 130.81, 220.0, 261.63],  // F
      [77.78, 155.56, 233.08, 311.13], // Eb
      [73.42, 146.83, 220.0, 293.66]   // D
    ]
  };

  function tryResume(onConfirmed = null) {
    if (!ctx || disposed) return false;
    if (ctx.state === "running") {
      onConfirmed?.();
      return true;
    }
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      try {
        const res = ctx.resume();
        if (res && typeof res.then === "function") {
          res.then(() => {
            if (ctx && !disposed && ctx.state === "running") {
              onConfirmed?.();
            }
          }).catch(() => {});
        }
      } catch {
        // Ignore resume rejections on locked iOS Safari gestures; next gesture retries.
      }
    }
    return false;
  }

  function handleVisibilityChange(hidden) {
    if (!ctx || disposed) return false;
    if (hidden) {
      if (unlocked && !muted && ctx.state === "running" && typeof ctx.suspend === "function") {
        suspendedByVisibility = true;
        try {
          const res = ctx.suspend();
          if (res && typeof res.catch === "function") res.catch(() => {});
        } catch {}
        return true;
      }
      return false;
    }
    if (!suspendedByVisibility) return false;
    suspendedByVisibility = false;
    if (unlocked && !muted && ctx.state === "suspended" && typeof ctx.resume === "function") {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch {}
      return true;
    }
    return false;
  }

  const onDocumentVisibilityChange = () => {
    if (typeof document !== "undefined") {
      handleVisibilityChange(Boolean(document.hidden));
    }
  };
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", onDocumentVisibilityChange);
  }

  function ensureContext(onConfirmed = null) {
    if (!available || disposed) return null;
    if (ctx) {
      tryResume(onConfirmed);
      return ctx;
    }
    try {
      ctx = new ctor();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.42;
      masterGain.connect(ctx.destination);

      noiseBuf = createNoiseBuffer(ctx, 2.5);

      // Ambient city hum (soft low-pass brown noise, muffled when piano door closes)
      const citySrc = ctx.createBufferSource();
      citySrc.buffer = noiseBuf;
      citySrc.loop = true;
      cityLp = ctx.createBiquadFilter();
      cityLp.type = "lowpass";
      cityLp.frequency.value = 1200;
      cityGain = ctx.createGain();
      cityGain.gain.value = 0.0;
      citySrc.connect(cityLp).connect(cityGain).connect(masterGain);
      citySrc.start();

      // Natural multi-formant sidewalk chatter murmur (low-pass isolated indoors)
      const chatSrc = ctx.createBufferSource();
      chatSrc.buffer = noiseBuf;
      chatSrc.loop = true;
      const chatBp1 = ctx.createBiquadFilter();
      chatBp1.type = "bandpass";
      chatBp1.frequency.value = 520;
      chatBp1.Q.value = 1.6;
      const chatBp2 = ctx.createBiquadFilter();
      chatBp2.type = "bandpass";
      chatBp2.frequency.value = 1120;
      chatBp2.Q.value = 1.9;
      chatterLp = ctx.createBiquadFilter();
      chatterLp.type = "lowpass";
      chatterLp.frequency.value = 1180;
      chatterGain = ctx.createGain();
      chatterGain.gain.value = 0.0;
      chatSrc.connect(chatBp1);
      chatSrc.connect(chatBp2);
      chatBp1.connect(chatterLp);
      chatBp2.connect(chatterLp);
      chatterLp.connect(chatterGain).connect(masterGain);
      chatSrc.start();

      // Shop refrigerator compressor / fluorescent hum (Pharmacy & Marina Diner)
      const humOsc = ctx.createOscillator();
      humOsc.type = "sine";
      humOsc.frequency.value = 120;
      humGain = ctx.createGain();
      humGain.gain.value = 0.0;
      humOsc.connect(humGain).connect(masterGain);
      humOsc.start();

      // Soft tire hiss when driving
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;
      const tireHp = ctx.createBiquadFilter();
      tireHp.type = "highpass";
      tireHp.frequency.value = 1050;
      tireGain = ctx.createGain();
      tireGain.gain.value = 0.0;
      tireSrc.connect(tireHp).connect(tireGain).connect(masterGain);
      tireSrc.start();

      // Harbor breeze / lapping water
      const harborSrc = ctx.createBufferSource();
      harborSrc.buffer = noiseBuf;
      harborSrc.loop = true;
      const harborBp = ctx.createBiquadFilter();
      harborBp.type = "bandpass";
      harborBp.frequency.value = 440;
      harborBp.Q.value = 0.9;
      harborGain = ctx.createGain();
      harborGain.gain.value = 0.0;
      harborSrc.connect(harborBp).connect(harborGain).connect(masterGain);
      harborSrc.start();

      // Warm muffled interior room tone
      const intOsc = ctx.createOscillator();
      intOsc.type = "sine";
      intOsc.frequency.value = 72;
      interiorGain = ctx.createGain();
      interiorGain.gain.value = 0.0;
      intOsc.connect(interiorGain).connect(masterGain);
      intOsc.start();

      // Car engine bed (RPM mapped)
      engineOsc = ctx.createOscillator();
      engineOsc.type = "sawtooth";
      engineOsc.frequency.value = 48;
      const engLp = ctx.createBiquadFilter();
      engLp.type = "lowpass";
      engLp.frequency.value = 180;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      engineOsc.connect(engLp).connect(engineGain).connect(masterGain);
      engineOsc.start();

      // Lo-fi 1980s music bus
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.0;
      musicLp = ctx.createBiquadFilter();
      musicLp.type = "lowpass";
      musicLp.frequency.value = 1450;
      musicGain.connect(musicLp).connect(masterGain);

      // 2nd-floor upright piano bus (strictly 0.0 outdoors; HRTF PannerNode at keyboard)
      pianoFilterNode = ctx.createBiquadFilter();
      pianoFilterNode.type = "lowpass";
      pianoFilterNode.frequency.value = 180;
      pianoGainNode = ctx.createGain();
      pianoGainNode.gain.value = 0.0;
      if (typeof ctx.createPanner === "function") {
        pianoPannerNode = ctx.createPanner();
        pianoPannerNode.panningModel = useEqualPower ? "equalpower" : "HRTF";
        pianoPannerNode.distanceModel = "inverse";
        pianoPannerNode.refDistance = 1.4;
        pianoPannerNode.maxDistance = 11;
        pianoPannerNode.rolloffFactor = 1.2;
        if (pianoPannerNode.positionX) {
          pianoPannerNode.positionX.value = -10.22;
          pianoPannerNode.positionY.value = 4.28;
          pianoPannerNode.positionZ.value = -5.85;
        } else if (typeof pianoPannerNode.setPosition === "function") {
          pianoPannerNode.setPosition(-10.22, 4.28, -5.85);
        }
        pianoGainNode.connect(pianoFilterNode).connect(pianoPannerNode).connect(masterGain);
      } else {
        pianoGainNode.connect(pianoFilterNode).connect(masterGain);
      }

      activeNodes = [citySrc, chatSrc, humOsc, tireSrc, harborSrc, intOsc, engineOsc];
      unlocked = true;
      tryResume(onConfirmed);
      return ctx;
    } catch {
      return null;
    }
  }

  function unlock(onConfirmed = null) {
    if (!available || disposed) return false;
    return Boolean(ensureContext(onConfirmed));
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.05);
    }
    if (!muted && unlocked && !disposed && ctx && ctx.state === "suspended") {
      tryResume();
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function triggerMusicChord() {
    const activePlay = musicPlaying || shopRadioActive;
    if (!ctx || !musicGain || disposed || muted || !activePlay) return;
    const stationId = musicPlaying
      ? (radioStationId !== "off" ? radioStationId : "late-night-jazz")
      : (shopRadioStationId !== "off" ? shopRadioStationId : "late-night-jazz");
    const chords = STATION_CHORDS[stationId] || STATION_CHORDS["late-night-jazz"];
    const now = ctx.currentTime;
    const step = musicStepIdx;
    musicStepIdx += 1;
    const notes = chords[step % chords.length];
    const isFunk = stationId === "fm-synth-funk";
    const isBeat = stationId === "street-beat";
    const dur = isFunk ? 0.55 : isBeat ? 0.65 : 2.15;
    for (let i = 0; i < notes.length; i += 1) {
      const freq = notes[i];
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isFunk ? (i === 0 ? "sawtooth" : "square") : isBeat ? (i === 0 ? "triangle" : "sine") : "triangle";
      osc.frequency.setValueAtTime(freq, now);
      const peak = isFunk ? (i === 0 ? 0.075 : 0.024) : isBeat ? (i === 0 ? 0.08 : 0.036) : 0.055;
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(peak, now + (isFunk ? 0.02 : 0.08));
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g).connect(musicGain);
      osc.start(now);
      osc.stop(now + dur + 0.06);
    }
    if ((isBeat || isFunk) && noiseBuf) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = isBeat ? 1800 : 3200;
      const g = ctx.createGain();
      const t0 = now + (isFunk ? 0.26 : 0.31);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.exponentialRampToValueAtTime(isBeat ? 0.048 : 0.028, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);
      src.connect(hp).connect(g).connect(musicGain);
      src.start(t0, Math.random() * 0.8, 0.09);
    }
  }

  function playFootstep(surface = "sidewalk") {
    if (!unlocked || muted || !ctx || !masterGain || !noiseBuf || disposed) return false;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = surface === "asphalt" ? 520 : surface === "wood" ? 310 : surface === "tile" ? 980 : 660;
    filter.Q.value = surface === "tile" ? 2.4 : 1.4;
    const g = ctx.createGain();
    const peak = surface === "tile" ? 0.08 : 0.065;
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    src.connect(filter).connect(g).connect(masterGain);
    src.start(now, Math.random() * 1.4, 0.11);
    return true;
  }

  function playShopBell() {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    for (const [freq, delay] of [[1318.5, 0], [1760.0, 0.09]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0.001, now + delay);
      g.gain.exponentialRampToValueAtTime(0.085, now + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.55);
      osc.connect(g).connect(masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.58);
    }
    return true;
  }

  function playBirdStartle(species = "pigeon") {
    if (!unlocked || muted || !ctx || !masterGain || !noiseBuf || disposed) return false;
    const now = ctx.currentTime;
    if (species === "gull") {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.34);
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.045, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(g).connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.38);
      return true;
    }
    // Pigeon wing-flutter burst
    for (let i = 0; i < 3; i += 1) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 620 + i * 110;
      const g = ctx.createGain();
      const t0 = now + i * 0.065;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.055);
      src.connect(bp).connect(g).connect(masterGain);
      src.start(t0, Math.random() * 1.0, 0.065);
    }
    return true;
  }

  function playCarIgnition() {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(62, now);
    osc.frequency.exponentialRampToValueAtTime(118, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.5);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 280;
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.11, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(lp).connect(g).connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.58);
    return true;
  }

  function playCarHorn() {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    // Classic warm 1980s dual-tone F/A sedan horn
    for (const freq of [349.23, 440.0]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1100;
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.065, now + 0.02);
      g.gain.setValueAtTime(0.06, now + 0.28);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(lp).connect(g).connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.38);
    }
    return true;
  }

  function playPayphoneDialTone() {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    // Classic US dial tone: 350 Hz + 440 Hz
    for (const freq of [350, 440]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.055, now + 0.03);
      g.gain.setValueAtTime(0.05, now + 0.85);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
      osc.connect(g).connect(masterGain);
      osc.start(now);
      osc.stop(now + 1.0);
    }
    return true;
  }

  function playTrafficWhoosh(gainScale = 0.055, startHz = 340) {
    if (!unlocked || muted || !ctx || !masterGain || !noiseBuf || disposed) return false;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    const sHz = Math.max(180, Math.min(620, Number(startHz) || 340));
    bp.frequency.setValueAtTime(sHz, now);
    bp.frequency.exponentialRampToValueAtTime(Math.max(110, sHz * 0.45), now + 1.15);
    const g = ctx.createGain();
    const peak = Math.max(0.008, Math.min(0.095, Number(gainScale) || 0.055));
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.42);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.18);
    src.connect(bp).connect(g).connect(masterGain);
    src.start(now, 0, 1.22);
    return true;
  }

  function playRadioStaticBurst() {
    if (!unlocked || muted || !ctx || !masterGain || !noiseBuf || disposed) return false;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1950, now);
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.042, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp).connect(g).connect(masterGain);
    src.start(now, Math.random() * 0.9, 0.18);
    return true;
  }

  function playHarborFoghorn() {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    for (const freq of [78.0, 117.0]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 190;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(freq < 100 ? 0.055 : 0.028, now + 0.45);
      g.gain.setValueAtTime(freq < 100 ? 0.05 : 0.024, now + 2.1);
      g.gain.exponentialRampToValueAtTime(0.001, now + 3.4);
      osc.connect(lp).connect(g).connect(masterGain);
      osc.start(now);
      osc.stop(now + 3.5);
    }
    return true;
  }

  function playCoffeeSip() {
    if (!unlocked || muted || !ctx || !masterGain || !noiseBuf || disposed) return false;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(740, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.032, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(bp).connect(g).connect(masterGain);
    src.start(now, Math.random() * 0.6, 0.28);
    return true;
  }

  function playArcadeBeep(kind = "eat") {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = kind === "crash" ? "sawtooth" : "square";
    if (kind === "eat") {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);
    } else if (kind === "crash") {
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.32);
    } else {
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.14);
    }
    const dur = kind === "crash" ? 0.34 : kind === "start" ? 0.16 : 0.1;
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.055, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
    return true;
  }

  function getPianoTrackTimeNow() {
    const dur = Number(pianoAudioBuf?.duration) || 0;
    if (pianoSourceNode && ctx && ctx.state === "running" && Number.isFinite(ctx.currentTime) && dur > 0) {
      const elapsed = Math.max(0, ctx.currentTime - pianoSourceStartCtxTime);
      return (pianoSourceStartOffset + elapsed) % dur;
    }
    if (dur > 0) return ((pianoStartOffset % dur) + dur) % dur;
    return Math.max(0, Number(pianoStartOffset) || 0);
  }

  function stopPianoSource() {
    if (!pianoSourceNode) return;
    // Capture the actual audio-clock position before stopping to avoid drift on resume.
    pianoStartOffset = getPianoTrackTimeNow();
    try { pianoSourceNode.stop?.(); } catch {}
    try { pianoSourceNode.disconnect?.(); } catch {}
    pianoSourceNode = null;
  }

  function loadPianoTrackIfNeeded() {
    if (pianoAudioBuf || pianoLoadInFlight || disposed || !ctx || typeof fetch !== "function" || typeof ctx.decodeAudioData !== "function") return;
    const nowMs = Date.now();
    if (pianoLoadStarted && nowMs < pianoLoadRetryAfter) return;
    pianoLoadStarted = true;
    pianoLoadInFlight = true;
    const url = "/api/world-audio/brooklyn-1984/piano";
    fetch(url, { cache: "no-store" })
      .then(res => (res.ok ? res.arrayBuffer() : null))
      .then(buf => {
        if (!buf || disposed || !ctx) return null;
        pianoDecodeUsed = true;
        return ctx.decodeAudioData(buf);
      })
      .then(decoded => {
        pianoLoadInFlight = false;
        if (!decoded || disposed || !ctx) {
          pianoLoadRetryAfter = Date.now() + 4000;
          return;
        }
        pianoAudioBuf = decoded;
        if (pianoLastGain > 0.005) startPianoSource();
      })
      .catch(() => {
        pianoLoadInFlight = false;
        pianoLoadRetryAfter = Date.now() + 4000;
      });
  }

  function startPianoSource() {
    if (pianoSourceNode || !pianoAudioBuf || !ctx || !pianoGainNode || disposed) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = pianoAudioBuf;
      src.loop = true;
      src.connect(pianoGainNode);
      const dur = pianoAudioBuf.duration > 0 ? pianoAudioBuf.duration : 0;
      const offset = dur > 0 ? ((pianoStartOffset % dur) + dur) % dur : 0;
      src.start(0, offset);
      pianoSourceNode = src;
      pianoSourceStartCtxTime = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
      pianoSourceStartOffset = offset;
    } catch {
      pianoSourceNode = null;
    }
  }

  function playDoorCreak(opening = true) {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    // Soft latch click
    const click = ctx.createOscillator();
    const clickG = ctx.createGain();
    click.type = "triangle";
    click.frequency.setValueAtTime(opening ? 410 : 320, now);
    click.frequency.exponentialRampToValueAtTime(opening ? 190 : 120, now + 0.055);
    clickG.gain.setValueAtTime(0.001, now);
    clickG.gain.exponentialRampToValueAtTime(0.06, now + 0.008);
    clickG.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    click.connect(clickG).connect(masterGain);
    click.start(now);
    click.stop(now + 0.07);

    // Subtle wooden hinge creak
    const creak = ctx.createOscillator();
    const creakG = ctx.createGain();
    const creakBp = ctx.createBiquadFilter();
    creakBp.type = "bandpass";
    creakBp.frequency.value = 540;
    creakBp.Q.value = 3.2;
    creak.type = "sawtooth";
    creak.frequency.setValueAtTime(opening ? 225 : 275, now + 0.05);
    creak.frequency.linearRampToValueAtTime(opening ? 290 : 195, now + 0.34);
    creakG.gain.setValueAtTime(0.001, now + 0.05);
    creakG.gain.exponentialRampToValueAtTime(0.018, now + 0.14);
    creakG.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    creak.connect(creakBp).connect(creakG).connect(masterGain);
    creak.start(now + 0.05);
    creak.stop(now + 0.40);
    return true;
  }

  function playErrandChime() {
    if (!unlocked || muted || !ctx || !masterGain || disposed) return false;
    const now = ctx.currentTime;
    for (const [freq, delay] of [[523.25, 0], [659.25, 0.09], [783.99, 0.18]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + delay);
      g.gain.setValueAtTime(0.001, now + delay);
      g.gain.exponentialRampToValueAtTime(0.065, now + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.36);
      osc.connect(g).connect(masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.38);
    }
    return true;
  }

  function playElTrainRumble(distanceNorm = 0.5) {
    if (!unlocked || muted || !ctx || !masterGain || !noiseBuf || disposed) return false;
    const atten = Math.max(0.05, Math.min(1, 1 - distanceNorm));
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(115, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.08 * atten, now + 0.8);
    g.gain.setValueAtTime(0.07 * atten, now + 3.2);
    g.gain.exponentialRampToValueAtTime(0.001, now + 5.2);
    src.connect(lp).connect(g).connect(masterGain);
    src.start(now, 0, 5.3);
    return true;
  }

  function setRadioStation(stationId, origin = null) {
    const prevId = radioStationId;
    const station = resolveRadioStationById(stationId);
    radioStationId = station.id;
    musicPlaying = station.id !== "off";
    if (Array.isArray(origin) && origin.length >= 3) {
      musicOrigin = [origin[0], origin[1], origin[2]];
    }
    if (station.id !== prevId && unlocked) {
      playRadioStaticBurst();
    }
    if (musicPlaying) {
      musicTimer = 0;
      triggerMusicChord();
    }
    return station;
  }

  function cycleRadioStation(origin = null) {
    const nextId = getNextRadioStationId(radioStationId);
    return setRadioStation(nextId, origin);
  }

  function setMusicPlaying(active, origin = null) {
    if (active) {
      setRadioStation(radioStationId !== "off" ? radioStationId : "late-night-jazz", origin);
    } else {
      setRadioStation("off", origin);
    }
    return musicPlaying;
  }

  function update(dt, snapshot = {}) {
    if (!unlocked || disposed || !ctx) return;
    const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const now = ctx.currentTime;
    const profile = resolveSoundscapeProfile({
      mode: snapshot.mode || "exterior",
      x: snapshot.x || 0,
      y: snapshot.y ?? 1.65,
      z: snapshot.z || 0,
      parallelOffsetX: snapshot.parallelOffsetX ?? 26,
      isGreenpointPrimary: Boolean(snapshot.isGreenpointPrimary),
      activeSmartBuildingId: snapshot.activeSmartBuildingId || null,
      pianoRoomBounds: snapshot.pianoRoomBounds || null,
      pianoDoorOpenAmount: snapshot.pianoDoorOpenAmount || 0,
      driving: Boolean(snapshot.driving),
      carSpeed: snapshot.carSpeed || 0,
      trafficActive: Boolean(snapshot.trafficActive),
      trafficDist: snapshot.trafficDist ?? 99,
      trafficSpeed: snapshot.trafficSpeed || 0,
      clockHour: snapshot.clockHour ?? 10,
      reducedMotion: Boolean(snapshot.reducedMotion)
    });
    lastSoundscapeProfile = profile;

    const bedroomAcoustics = computeBedroomAcoustics({
      playerPos: [snapshot.x || 0, snapshot.y ?? 1.65, snapshot.z || 0],
      roomBounds: snapshot.bedroomRoomBounds || null,
      doorOpenAmount: snapshot.bedroomDoorOpenAmount || 0,
      doorPos: snapshot.bedroomDoorPos || [11.40, 4.65, -9.90]
    });

    const muffle = bedroomAcoustics.insideRoom ? bedroomAcoustics.streetMuffleFactor : 1;
    const cityFilterTarget = bedroomAcoustics.insideRoom
      ? Math.min(profile.cityFilterHz, bedroomAcoustics.streetFilterHz)
      : profile.cityFilterHz;
    const chatterFilterTarget = bedroomAcoustics.insideRoom
      ? Math.min(profile.chatterFilterHz, bedroomAcoustics.streetFilterHz)
      : profile.chatterFilterHz;

    cityGain?.gain.setTargetAtTime(profile.cityGain * 0.12 * muffle, now, 0.22);
    cityLp?.frequency.setTargetAtTime(cityFilterTarget, now, 0.22);
    chatterGain?.gain.setTargetAtTime(profile.chatterGain * muffle, now, 0.25);
    chatterLp?.frequency.setTargetAtTime(chatterFilterTarget, now, 0.25);
    harborGain?.gain.setTargetAtTime(profile.harborGain * 0.14 * muffle, now, 0.25);
    interiorGain?.gain.setTargetAtTime(
      bedroomAcoustics.insideRoom ? bedroomAcoustics.roomToneGain * 0.28 : profile.interiorToneGain,
      now,
      0.2
    );
    humGain?.gain.setTargetAtTime(bedroomAcoustics.insideRoom ? 0 : profile.shopHumGain, now, 0.25);
    tireGain?.gain.setTargetAtTime(bedroomAcoustics.insideRoom ? 0 : profile.tireHissGain, now, 0.12);

    // Shop ambient radio plays softly when nearby & user radio is off (isolated out of piano & bedroom rooms).
    shopRadioActive = !musicPlaying && !profile.inPianoRoom && !bedroomAcoustics.insideRoom && !snapshot.driving && profile.shopRadio.active;
    shopRadioStationId = profile.shopRadio.stationId;
    const mix = resolveAmbientBedMix({
      mode: snapshot.mode || "exterior",
      x: snapshot.x || 0,
      z: snapshot.z || 0,
      parallelOffsetX: snapshot.parallelOffsetX ?? 26,
      isGreenpointPrimary: Boolean(snapshot.isGreenpointPrimary),
      musicActive: musicPlaying && !snapshot.driving,
      musicOrigin
    });
    const musicTarget = profile.inPianoRoom
      ? 0
      : (snapshot.driving && musicPlaying
        ? 0.58
        : (musicPlaying ? mix.music * 0.55 : (shopRadioActive ? profile.shopRadio.gain : 0)));
    musicGain?.gain.setTargetAtTime(musicTarget, now, 0.18);
    musicLp?.frequency.setTargetAtTime(snapshot.driving ? 980 : (shopRadioActive ? 1180 : 1450), now, 0.2);

    if (snapshot.driving) {
      const speedNorm = Math.min(1, Math.abs(snapshot.carSpeed || 0) / 14);
      engineOsc?.frequency.setTargetAtTime(44 + speedNorm * 68, now, 0.08);
      engineGain?.gain.setTargetAtTime(0.032 + speedNorm * 0.045, now, 0.1);
    } else {
      engineGain?.gain.setTargetAtTime(0, now, 0.15);
    }

    if (musicPlaying || shopRadioActive) {
      const activeSt = musicPlaying ? radioStationId : shopRadioStationId;
      const period = activeSt === "fm-synth-funk" ? 0.56 : activeSt === "street-beat" ? 0.625 : 2.2;
      musicTimer += delta;
      if (musicTimer >= period) {
        musicTimer -= period;
        triggerMusicChord();
      }
    }

    if (!snapshot.driving && (snapshot.walkSpeed || 0) > 0.65 && !snapshot.reducedMotion) {
      footstepCooldown -= delta;
      if (footstepCooldown <= 0) {
        const surf = resolveSurfaceFootstepKind(snapshot);
        playFootstep(surf);
        footstepCooldown = (snapshot.walkSpeed || 0) > 5 ? 0.31 : 0.46;
      }
    } else {
      footstepCooldown = 0.12;
    }

    if (snapshot.trafficActive && !snapshot.driving && snapshot.mode === "exterior" && !profile.inPianoRoom) {
      trafficCooldown -= delta;
      if (trafficCooldown <= 0 && profile.trafficPassGain > 0.015) {
        playTrafficWhoosh(profile.trafficPassGain, profile.trafficPassHz);
        trafficCooldown = 12;
      }
    }

    if (profile.nearPier && !snapshot.reducedMotion) {
      foghornCooldown -= delta;
      if (shouldTriggerHarborFoghorn({ nearPier: true, cooldownSec: foghornCooldown, reducedMotion: snapshot.reducedMotion })) {
        playHarborFoghorn();
        foghornCooldown = 52;
      }
      gullCryCooldown -= delta;
      if (gullCryCooldown <= 0) {
        playBirdStartle("gull");
        gullCryCooldown = 22;
      }
    }

    // 2nd-floor piano apartment acoustics (strictly 0.0 gain outdoors/ground floor)
    if (pianoGainNode && pianoFilterNode) {
      const pianoAc = computePianoRoomAcoustics({
        playerPos: [snapshot.x || 0, snapshot.y ?? 1.65, snapshot.z || 0],
        roomBounds: snapshot.pianoRoomBounds || null,
        doorOpenAmount: snapshot.pianoDoorOpenAmount || 0,
        doorPos: snapshot.pianoDoorPos || [-11.40, 4.65, -9.90]
      });
      pianoLastGain = pianoAc.gain;
      if (pianoAc.gain > 0.005) {
        pianoSilentSeconds = 0;
        loadPianoTrackIfNeeded();
        if (!pianoSourceNode && pianoAudioBuf) startPianoSource();
        // Track time is derived from AudioContext.currentTime while the source plays (zero drift).
      } else {
        pianoSilentSeconds += delta;
        if (pianoSilentSeconds > 1.5 && pianoSourceNode) {
          stopPianoSource();
        }
      }
      if (pianoAc.gain === 0) {
        pianoGainNode.gain.setTargetAtTime(0, now, 0.08);
      } else {
        pianoGainNode.gain.setTargetAtTime(pianoAc.gain, now, 0.16);
      }
      pianoFilterNode.frequency.setTargetAtTime(pianoAc.filterHz, now, 0.16);

      // Update Web Audio 3D listener pose for natural stereo panning inside piano room
      const listener = ctx.listener;
      if (listener) {
        const yaw = Number(snapshot.yaw) || 0;
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        if (listener.positionX) {
          listener.positionX.value = snapshot.x || 0;
          listener.positionY.value = snapshot.y ?? 1.65;
          listener.positionZ.value = snapshot.z || 0;
          listener.forwardX.value = fx;
          listener.forwardY.value = 0;
          listener.forwardZ.value = fz;
          listener.upX.value = 0;
          listener.upY.value = 1;
          listener.upZ.value = 0;
        } else if (typeof listener.setPosition === "function") {
          listener.setPosition(snapshot.x || 0, snapshot.y ?? 1.65, snapshot.z || 0);
          listener.setOrientation?.(fx, 0, fz, 0, 1, 0);
        }
      }
    }
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
    suspendedByVisibility = false;
    if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
      document.removeEventListener("visibilitychange", onDocumentVisibilityChange);
    }
    musicPlaying = false;
    for (const node of activeNodes) {
      try { node.stop?.(); } catch {}
      try { node.disconnect?.(); } catch {}
    }
    activeNodes = [];
    if (ctx && typeof ctx.close === "function") {
      try { ctx.close().catch(() => {}); } catch {}
    }
    ctx = null;
    masterGain = null;
    cityGain = null;
    cityLp = null;
    chatterGain = null;
    chatterLp = null;
    harborGain = null;
    interiorGain = null;
    humGain = null;
    tireGain = null;
    engineGain = null;
    engineOsc = null;
    musicGain = null;
    musicLp = null;
    noiseBuf = null;
    shopRadioActive = false;
    shopRadioStationId = "off";
    lastSoundscapeProfile = null;
    stopPianoSource();
    pianoAudioBuf = null;
    pianoGainNode = null;
    pianoFilterNode = null;
    pianoPannerNode = null;
    pianoLoadStarted = false;
    pianoLoadInFlight = false;
    pianoLoadRetryAfter = 0;
    pianoDecodeUsed = false;
    pianoLastGain = 0;
    pianoSilentSeconds = 0;
    pianoStartOffset = 0;
    pianoSourceStartCtxTime = 0;
    pianoSourceStartOffset = 0;
    unlocked = false;
    radioStationId = "off";
    return true;
  }

  return {
    version: BROOKLYN_AUDIO_VERSION,
    isAvailable: () => available,
    isUnlocked: () => unlocked,
    isContextRunning: () => Boolean(ctx && !disposed && ctx.state === "running"),
    getContextState: () => (ctx && !disposed ? String(ctx.state || "") : "closed"),
    getPianoPanningModel: () => pianoPannerNode?.panningModel ?? null,
    handleVisibilityChange,
    isMuted: () => muted,
    isMusicPlaying: () => musicPlaying,
    getRadioState: () => ({ id: radioStationId, label: resolveRadioStationById(radioStationId).label, playing: musicPlaying }),
    unlock,
    setMuted,
    toggleMute,
    setMusicPlaying,
    setRadioStation,
    cycleRadioStation,
    playFootstep,
    playShopBell,
    playBirdStartle,
    playCarIgnition,
    playCarHorn,
    playPayphoneDialTone,
    playTrafficWhoosh,
    playRadioStaticBurst,
    playHarborFoghorn,
    playCoffeeSip,
    playArcadeBeep,
    playErrandChime,
    playDoorCreak,
    playElTrainRumble,
    getLastSoundscapeProfile: () => lastSoundscapeProfile,
    getPianoTrackTime: () => getPianoTrackTimeNow(),
    isPianoAudioClockRunning: () => Boolean(!disposed && !muted && ctx && ctx.state === "running" && pianoSourceNode && pianoAudioBuf),
    getPianoGainTarget: () => pianoLastGain,
    getPianoLoadState: () => ({
      loadStarted: pianoLoadStarted,
      inFlight: pianoLoadInFlight,
      decoded: Boolean(pianoAudioBuf),
      decodeUsed: pianoDecodeUsed,
      sourceActive: Boolean(pianoSourceNode)
    }),
    update,
    dispose
  };
}
