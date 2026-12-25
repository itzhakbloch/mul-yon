// Pure Web Audio API procedural soundscape for 1984 Brooklyn.
// Zero external audio files, zero URLs, zero CDNs, zero innerHTML, zero Hebrew.
// All pure helpers and the engine degrade to safe no-ops in Node / headless runtimes.

export const BROOKLYN_AUDIO_VERSION = 1;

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

export function createBrooklynAudioEngine({ AudioContextCtor = null, enabled = true } = {}) {
  const ctor = AudioContextCtor || (typeof globalThis !== "undefined" ? (globalThis.AudioContext || globalThis.webkitAudioContext || null) : null);
  const available = Boolean(enabled && typeof ctor === "function");

  let ctx = null;
  let masterGain = null;
  let cityGain = null;
  let harborGain = null;
  let interiorGain = null;
  let engineGain = null;
  let engineOsc = null;
  let musicGain = null;
  let noiseBuf = null;
  let unlocked = false;
  let muted = false;
  let disposed = false;
  let musicPlaying = false;
  let musicOrigin = [11.4, 1.0, -7.0];
  let musicTimer = 0;
  let musicChordIdx = 0;
  let activeNodes = [];
  let footstepCooldown = 0;
  let trafficCooldown = 6;

  // Warm 1980s electric piano jazz/soul chord progression (Hz)
  const CHORDS = [
    [196.0, 246.94, 293.66, 369.99], // Gmaj7
    [220.0, 261.63, 329.63, 392.0],  // Am7
    [146.83, 220.0, 261.63, 329.63], // D9
    [196.0, 246.94, 293.66, 349.23]  // G7
  ];

  function ensureContext() {
    if (!available || disposed) return null;
    if (ctx) {
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    try {
      ctx = new ctor();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.42;
      masterGain.connect(ctx.destination);

      noiseBuf = createNoiseBuffer(ctx, 2.5);

      // Ambient city hum (soft low-pass brown noise)
      const citySrc = ctx.createBufferSource();
      citySrc.buffer = noiseBuf;
      citySrc.loop = true;
      const cityLp = ctx.createBiquadFilter();
      cityLp.type = "lowpass";
      cityLp.frequency.value = 260;
      cityGain = ctx.createGain();
      cityGain.gain.value = 0.0;
      citySrc.connect(cityLp).connect(cityGain).connect(masterGain);
      citySrc.start();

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
      const musicLp = ctx.createBiquadFilter();
      musicLp.type = "lowpass";
      musicLp.frequency.value = 1450;
      musicGain.connect(musicLp).connect(masterGain);

      activeNodes = [citySrc, harborSrc, intOsc, engineOsc];
      unlocked = true;
      return ctx;
    } catch {
      return null;
    }
  }

  function unlock() {
    if (!available || disposed) return false;
    return Boolean(ensureContext());
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.05);
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function triggerMusicChord() {
    if (!ctx || !musicGain || disposed || muted || !musicPlaying) return;
    const now = ctx.currentTime;
    const notes = CHORDS[musicChordIdx % CHORDS.length];
    musicChordIdx += 1;
    for (const freq of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.exponentialRampToValueAtTime(0.055, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
      osc.connect(g).connect(musicGain);
      osc.start(now);
      osc.stop(now + 2.25);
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

  function playTrafficWhoosh() {
    if (!unlocked || muted || !ctx || !masterGain || !noiseBuf || disposed) return false;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(160, now + 1.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(0.055, now + 0.42);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    src.connect(bp).connect(g).connect(masterGain);
    src.start(now, 0, 1.2);
    return true;
  }

  function setMusicPlaying(active, origin = null) {
    musicPlaying = Boolean(active);
    if (Array.isArray(origin) && origin.length >= 3) {
      musicOrigin = [origin[0], origin[1], origin[2]];
    }
    if (musicPlaying) {
      musicTimer = 0;
      triggerMusicChord();
    }
    return musicPlaying;
  }

  function update(dt, snapshot = {}) {
    if (!unlocked || disposed || !ctx) return;
    const delta = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const now = ctx.currentTime;
    const mix = resolveAmbientBedMix({
      mode: snapshot.mode || "exterior",
      x: snapshot.x || 0,
      z: snapshot.z || 0,
      parallelOffsetX: snapshot.parallelOffsetX ?? 26,
      isGreenpointPrimary: Boolean(snapshot.isGreenpointPrimary),
      musicActive: musicPlaying,
      musicOrigin
    });

    cityGain?.gain.setTargetAtTime(mix.city * 0.12, now, 0.25);
    harborGain?.gain.setTargetAtTime(mix.harbor * 0.14, now, 0.25);
    interiorGain?.gain.setTargetAtTime(mix.interior * 0.05, now, 0.2);
    musicGain?.gain.setTargetAtTime(mix.music * 0.55, now, 0.18);

    if (snapshot.driving) {
      const speedNorm = Math.min(1, Math.abs(snapshot.carSpeed || 0) / 14);
      engineOsc?.frequency.setTargetAtTime(44 + speedNorm * 68, now, 0.08);
      engineGain?.gain.setTargetAtTime(0.032 + speedNorm * 0.045, now, 0.1);
    } else {
      engineGain?.gain.setTargetAtTime(0, now, 0.15);
    }

    if (musicPlaying) {
      musicTimer += delta;
      if (musicTimer >= 2.2) {
        musicTimer -= 2.2;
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

    if (snapshot.trafficActive && !snapshot.driving && snapshot.mode === "exterior") {
      trafficCooldown -= delta;
      if (trafficCooldown <= 0 && (snapshot.trafficDist ?? 99) < 12) {
        playTrafficWhoosh();
        trafficCooldown = 14;
      }
    }
  }

  function dispose() {
    if (disposed) return false;
    disposed = true;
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
    harborGain = null;
    interiorGain = null;
    engineGain = null;
    engineOsc = null;
    musicGain = null;
    noiseBuf = null;
    unlocked = false;
    return true;
  }

  return {
    version: BROOKLYN_AUDIO_VERSION,
    isAvailable: () => available,
    isUnlocked: () => unlocked,
    isMuted: () => muted,
    isMusicPlaying: () => musicPlaying,
    unlock,
    setMuted,
    toggleMute,
    setMusicPlaying,
    playFootstep,
    playShopBell,
    playBirdStartle,
    playCarIgnition,
    playCarHorn,
    playPayphoneDialTone,
    playTrafficWhoosh,
    update,
    dispose
  };
}
