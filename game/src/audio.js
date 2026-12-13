// audio.js — every sound is synthesized with WebAudio oscillators:
// select blips, footsteps, bow and fire whooshes, hits, misses, healing
// chimes, and little victory / defeat jingles. No audio files at all.

"use strict";

const SoundBank = {
  context: null,
  muted: false,
  unlocked: false,

  // Browsers only allow audio after a user gesture (and warn in the
  // console otherwise), so nothing is created until the first real
  // click or key press calls unlock(). Scripted play stays silent.
  unlock() {
    // Synthetic events (scripted tests) carry no user activation;
    // creating a context for them would only earn a console warning.
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    this.unlocked = true;
    this.ensureContext();
  },

  ensureContext() {
    if (!this.unlocked) return null;
    if (!this.context) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) this.context = new AudioCtor();
    }
    if (this.context && this.context.state === "suspended") this.context.resume();
    return this.context;
  },

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  },

  tone(frequency, seconds, options) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const opts = options || {};
    const start = ctx.currentTime + (opts.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.wave || "sine";
    osc.frequency.setValueAtTime(frequency, start);
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, start + seconds);
    gain.gain.setValueAtTime(opts.volume || 0.12, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  },

  noiseBurst(seconds, options) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const opts = options || {};
    const start = ctx.currentTime + (opts.delay || 0);
    const frames = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.filter || "lowpass";
    filter.frequency.value = opts.cutoff || 900;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(opts.volume || 0.15, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(start);
  },

  select() { this.tone(660, 0.08, { wave: "triangle", volume: 0.08 }); },
  step() { this.noiseBurst(0.05, { cutoff: 500, volume: 0.05 }); },
  confirm() { this.tone(520, 0.09, { wave: "triangle" }); this.tone(780, 0.12, { wave: "triangle", delay: 0.07 }); },
  cancel() { this.tone(380, 0.1, { wave: "triangle", slideTo: 260 }); },
  bowShot() { this.noiseBurst(0.16, { filter: "highpass", cutoff: 1600, volume: 0.1 }); },
  fireCast() { this.noiseBurst(0.32, { cutoff: 1400, volume: 0.16 }); this.tone(180, 0.3, { wave: "sawtooth", slideTo: 420, volume: 0.05 }); },
  meleeSwing() { this.noiseBurst(0.12, { filter: "bandpass", cutoff: 1100, volume: 0.12 }); },
  hit() { this.noiseBurst(0.14, { cutoff: 700, volume: 0.2 }); this.tone(140, 0.16, { wave: "square", slideTo: 70, volume: 0.1 }); },
  crit() { this.hit(); this.tone(990, 0.2, { wave: "square", slideTo: 1500, volume: 0.08, delay: 0.03 }); },
  miss() { this.noiseBurst(0.2, { filter: "bandpass", cutoff: 2200, volume: 0.07 }); },
  heal() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.22, { wave: "sine", delay: i * 0.09, volume: 0.1 })); },
  death() { this.tone(320, 0.45, { wave: "triangle", slideTo: 80, volume: 0.14 }); },
  turnStart() { this.tone(440, 0.12, { wave: "triangle" }); this.tone(587, 0.16, { wave: "triangle", delay: 0.1 }); },
  enemyPhase() { this.tone(233, 0.22, { wave: "sawtooth", volume: 0.07 }); this.tone(220, 0.3, { wave: "sawtooth", delay: 0.16, volume: 0.07 }); },
  victory() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.34, { wave: "triangle", delay: i * 0.14, volume: 0.13 })); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, { wave: "triangle", delay: i * 0.18, volume: 0.12 })); },
};
