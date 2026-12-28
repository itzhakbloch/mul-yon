/**
 * Night Run 3D — guarded WebAudio synthesizer (zero audio files, <= 16 peak nodes).
 * Lazily constructs AudioContext on the first user gesture; consumes physics events.
 */
import { K } from "./physics.js";

const CTOR = () => (typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null);

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineGain = null, filter = null, osc1 = null, osc2 = null;
  let screechGain = null, screechFilter = null, screechSrc = null, noiseBuf = null;
  let delay = null, feedback = null, wetFilter = null, tunnelWet = null;
  let fxBus = null;
  let active = 0;
  let muted = false;
  let suspended = false;

  function node(n) { active += 1; return n; }
  function release(n) { if (n) { try { n.disconnect(); } catch {} active = Math.max(0, active - 1); } }

  function ensure() {
    if (ctx) return true;
    const C = CTOR();
    if (!C) return false;
    try { ctx = new C(); } catch { return false; }
    master = node(ctx.createGain());
    master.gain.value = muted ? 0 : 0.22;
    master.connect(ctx.destination);

    // Battery tunnel echo bus (persistent DelayNode + feedback + lowpass)
    delay = node(ctx.createDelay(0.5));
    delay.delayTime.value = 0.125;
    feedback = node(ctx.createGain());
    feedback.gain.value = 0.28;
    wetFilter = node(ctx.createBiquadFilter());
    wetFilter.type = "lowpass"; wetFilter.frequency.value = 1200;
    tunnelWet = node(ctx.createGain());
    tunnelWet.gain.value = 0.0;
    delay.connect(feedback); feedback.connect(wetFilter);
    wetFilter.connect(delay); wetFilter.connect(tunnelWet); tunnelWet.connect(master);

    fxBus = node(ctx.createGain());
    fxBus.gain.value = 1.0;
    fxBus.connect(master); fxBus.connect(delay);

    // Engine hum (2 persistent oscillators -> lowpass -> gain)
    osc1 = node(ctx.createOscillator()); osc1.type = "sawtooth";
    osc2 = node(ctx.createOscillator()); osc2.type = "triangle";
    const osc2Gain = node(ctx.createGain()); osc2Gain.gain.value = 0.6;
    filter = node(ctx.createBiquadFilter()); filter.type = "lowpass"; filter.Q.value = 2.4;
    engineGain = node(ctx.createGain()); engineGain.gain.value = 0.0001;
    osc1.connect(filter); osc2.connect(osc2Gain); osc2Gain.connect(filter);
    filter.connect(engineGain); engineGain.connect(master); engineGain.connect(delay);
    osc1.start(); osc2.start();

    // 1.0 s mono white noise buffer shared by screech & one-shots
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.0), ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let seed = 0x84a1c3;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    screechSrc = node(ctx.createBufferSource());
    screechSrc.buffer = noiseBuf; screechSrc.loop = true;
    screechFilter = node(ctx.createBiquadFilter());
    screechFilter.type = "bandpass"; screechFilter.Q.value = 7.5;
    screechGain = node(ctx.createGain()); screechGain.gain.value = 0.0001;
    screechSrc.connect(screechFilter); screechFilter.connect(screechGain);
    screechGain.connect(master); screechGain.connect(delay);
    screechSrc.start();
    return true;
  }

  function noiseOneShot(dur, type, f0, f1, gainPeak, pan = 0, q = 1.5) {
    if (!ctx || !noiseBuf) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const filt = ctx.createBiquadFilter(); filt.type = type; filt.Q.value = q;
    filt.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) filt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, gainPeak), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = pan !== 0 && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    src.connect(filt); filt.connect(g);
    if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(fxBus); }
    else g.connect(fxBus);
    src.start(t); src.stop(t + dur + 0.01);
    src.onended = () => { release(src); release(filt); release(g); if (p) release(p); };
  }

  function tone(dur, type, f0, f1, gainPeak, delaySec = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delaySec;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(fxBus);
    o.start(t); o.stop(t + dur + 0.01);
    o.onended = () => { release(o); release(g); };
  }

  function blowOff() {
    noiseOneShot(0.16, "highpass", 2600, 2600, 0.05, 0, 3.0);
    tone(0.075, "sine", 150, 48, 0.055);
    noiseOneShot(0.06, "bandpass", 420, 420, 0.035, 0, 2.5);
  }

  function whoosh() {
    noiseOneShot(0.55, "bandpass", 320, 480, 0.11, 0, 1.2);
    tone(0.18, "triangle", 110, 330, 0.07);
  }

  function collision(dv) {
    const g = Math.max(0.04, Math.min(0.14, dv / 18));
    tone(0.14, "sine", 115, 38, g);
    noiseOneShot(0.22, "bandpass", 920, 600, g * 0.6, 0, 2.0);
  }

  function tinkle() {
    for (let i = 0; i < 3; i += 1) {
      tone(0.045, "sine", 2400 + i * 700, 2100 + i * 600, 0.035, i * 0.035);
    }
  }

  function update(state, dt) {
    if (!ctx || suspended) return;
    const t = ctx.currentTime;
    const p = state.player;
    const av = Math.abs(p.v);
    const gearFrac = (av / K.V_MAX) * 4;
    const rpm = Math.max(0.18, Math.min(1.15, 0.18 + 0.82 * ((gearFrac % 1) + 1) % 1));
    const f = 42 + 138 * rpm;
    osc1.frequency.setTargetAtTime(f, t, 0.03);
    osc2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    let inTunnel = false;
    for (let i = 0; i < state.track.tunnelZones.length; i += 1) {
      const z = state.track.tunnelZones[i];
      if (p.s >= z.sStart && p.s <= z.sEnd) { inTunnel = true; break; }
    }
    filter.frequency.setTargetAtTime((220 + 1400 * rpm) * (inTunnel ? 0.55 : 1.0), t, 0.04);
    engineGain.gain.setTargetAtTime(0.08 + 0.09 * Math.min(1, av / K.V_MAX), t, 0.04);
    const slipRatio = Math.abs(p.phi) / K.SLIP_MAX;
    screechFilter.frequency.setTargetAtTime(1350 + 350 * slipRatio, t, 0.03);
    screechGain.gain.setTargetAtTime(p.drifting && !p.wrecked ? 0.07 * Math.max(0.2, Math.min(1, slipRatio)) : 0.0001, t, 0.02);
    tunnelWet.gain.setTargetAtTime(inTunnel ? 0.25 : 0.0, t, 0.08);
  }

  function handleEvents(events) {
    if (!ctx || suspended) return;
    for (let i = 0; i < events.length; i += 1) {
      const e = events[i];
      switch (e.type) {
        case "countdown":
          if (e.gear === 0) { tone(0.26, "triangle", 880, 880, 0.08); tone(0.26, "triangle", 1320, 1320, 0.05); }
          else tone(0.11, "square", 440, 440, 0.06);
          break;
        case "boost": whoosh(); blowOff(); break;
        case "pad": whoosh(); break;
        case "gear": if (e.gear > 1) blowOff(); break;
        case "shunt": collision(e.intensity || 6); break;
        case "collision": collision(e.intensity || 6); break;
        case "takedown": collision(16); tinkle(); break;
        case "wall": noiseOneShot(0.14, "bandpass", 780, 420, 0.045, 0, 2.0); break;
        case "lap": tone(0.10, "triangle", 587.3, 587.3, 0.07); tone(0.10, "triangle", 880.0, 880.0, 0.07, 0.11); break;
        case "finish":
          [587.3, 740.0, 880.0, 1174.7].forEach((freq, k) => tone(0.16, "triangle", freq, freq, 0.08, k * 0.13));
          break;
        case "doppler": {
          const pan = Math.max(-1, Math.min(1, e.intensity || 0));
          noiseOneShot(0.45, "bandpass", 640, 280, 0.06, pan, 1.8);
          tone(0.45, "sawtooth", 680, 260, 0.045);
          break;
        }
        default: break;
      }
    }
  }

  return {
    unlock() {
      if (!ensure()) return false;
      if (!suspended && ctx.state !== "running") ctx.resume().catch(() => {});
      return ctx.state === "running";
    },
    update, handleEvents,
    setMuted(v) {
      muted = Boolean(v);
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.22, ctx.currentTime, 0.02);
    },
    isMuted() { return muted; },
    setPaused(v) {
      suspended = Boolean(v);
      if (!ctx) return;
      if (suspended && ctx.state === "running") ctx.suspend().catch(() => {});
      else if (!suspended && ctx.state === "suspended") ctx.resume().catch(() => {});
    },
    getActiveNodes() { return active; },
    dispose() {
      if (osc1) { try { osc1.stop(); } catch {} }
      if (osc2) { try { osc2.stop(); } catch {} }
      if (screechSrc) { try { screechSrc.stop(); } catch {} }
      [master, engineGain, filter, screechGain, screechFilter, screechSrc, delay, feedback, wetFilter, tunnelWet, fxBus].forEach(release);
      if (ctx) { ctx.close().catch(() => {}); ctx = null; }
      active = 0;
    },
  };
}
