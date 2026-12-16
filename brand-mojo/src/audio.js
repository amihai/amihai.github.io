// A soft synthesized score: an airy pad that warms up with the world, pops for the colour bursts,
// marimba notes when a surface takes the style.
const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

export class MojoAudio {
  constructor() { this.ctx = null; this.enabled = true; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.8 : 0;
    this.master.connect(ctx.destination);
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 2.6);
    }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir;
    const vg = ctx.createGain(); vg.gain.value = 0.35;
    this.verb.connect(vg).connect(this.master);
    // pad: a few detuned voices through a slowly moving filter
    this.padFilter = ctx.createBiquadFilter(); this.padFilter.type = 'lowpass'; this.padFilter.frequency.value = 500; this.padFilter.Q.value = 0.4;
    this.padGain = ctx.createGain(); this.padGain.gain.value = 0.0;
    this.padFilter.connect(this.padGain); this.padGain.connect(this.master); this.padGain.connect(this.verb);
    this.voices = [];
    for (const [f, type] of [[130.81, 'sine'], [196.0, 'triangle'], [261.63, 'sine'], [329.63, 'triangle'], [392.0, 'sine']]) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain(); g.gain.value = 0.03;
        o.connect(g).connect(this.padFilter); o.start();
        this.voices.push({ o, g, f });
      }
    }
    this.padGain.gain.setTargetAtTime(0.5, ctx.currentTime, 2.0);
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.25);
  }

  // warm 0..1: the pad opens up and moves from a cool fifth to a warm major chord
  update(warm, color) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    this.padFilter.frequency.setTargetAtTime(420 + 900 * warm + 600 * color + 120 * Math.sin(t * 0.2), t, 0.6);
    this.voices.forEach((v, i) => {
      const third = v.f === 329.63 || v.f === 392.0;
      v.g.gain.setTargetAtTime(third ? 0.03 * (0.2 + 0.8 * warm) : 0.03, t, 0.8);
    });
  }

  pop(strength = 1) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.25);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * strength, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g); g.connect(this.master); g.connect(this.verb);
    o.start(t); o.stop(t + 0.4);
    [0, 2, 4].forEach((n, i) => this.note(NOTES[n] * 2, 0.08 + i * 0.07, 0.12 * strength));
  }

  note(f, delay = 0, vol = 0.14) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    for (const [mul, v, d] of [[1, 1, 0.9], [4, 0.25, 0.25]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * mul;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(this.master); g.connect(this.verb);
      o.start(t); o.stop(t + d + 0.05);
    }
  }
  marimba(k) { this.note(NOTES[k % NOTES.length], 0, 0.16); }
  // a head hitting a wall: a short dropping thud and a woody tick
  bonk() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(95, t + 0.2);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g); g.connect(this.master); g.connect(this.verb);
    o.start(t); o.stop(t + 0.35);
    this.note(1567.98, 0, 0.06);
  }
  whoosh() {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const len = ctx.sampleRate * 0.8, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1);
    const s = ctx.createBufferSource(); s.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2400, t + 0.6);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    s.connect(bp).connect(g).connect(this.master);
    s.start(t);
  }
}
