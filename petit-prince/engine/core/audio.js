// Sound without a single audio file: everything is synthesized, quiet by default, and starts with the first click or key
// (browsers do not allow it earlier). Layers are 0..1; one-shots are methods (step, wade, splash, pop, note, whoosh...).
//   new Soundscape({ wind: 0.5, leaves: 0.4, birds: 0.6 })          a garden
//   new Soundscape({ sea: 0.9, wind: 0.6 })                         a shore (feed it with ocean.surfInfo)
//   new Soundscape({ pad: 0.6 })                                    a soft chord for a studio or an abstract space
const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

export class Soundscape {
  constructor({ wind = 0, leaves = 0, birds = 0, sea = 0, water = 0, pad = 0, reverb = 0.12, volume = 0.9 } = {}) {
    this.mix = { wind, leaves, birds, sea, water, pad };
    this.reverb = reverb; this.volume = volume;
    this.ctx = null;
    this.enabled = true;
    this.under = false;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC(), m = this.mix;
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? this.volume : 0;
    this.muffle = this.filter('lowpass', 20000, 0.7);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    this.master.connect(this.muffle).connect(comp).connect(ctx.destination);
    // pink noise (Paul Kellet's filter), a loop without an audible seam
    const len = ctx.sampleRate * 5, buf = (this.noise = ctx.createBuffer(1, len, ctx.sampleRate)), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
    }
    for (let i = 0; i < 3000; i++) { const k = i / 3000; d[i] = d[i] * k + d[len - 3000 + i] * (1 - k); }
    // a small room for the one-shots
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / ch.length) ** 3 * Math.min(1, i / 300); }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir;
    this.verbGain = this.gain(this.reverb);
    this.verb.connect(this.verbGain).connect(this.master);

    const layer = (rate, type, freq, q) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 4);
      const f = this.filter(type, freq, q), g = this.gain(0);
      s.connect(f).connect(g).connect(this.master);
      return { f, g };
    };
    this.layers = {};
    if (m.wind) this.layers.wind = layer(0.9, 'lowpass', 420, 0.3);
    if (m.leaves) this.layers.leaves = layer(1.1, 'bandpass', 3200, 0.5);
    if (m.sea) { this.layers.surf = layer(1, 'lowpass', 600, 0.3); this.layers.wash = layer(1.3, 'bandpass', 2200, 0.5); }
    if (m.water) this.layers.lap = layer(0.9, 'bandpass', 900, 1.4);
    if (m.pad) {
      this.padFilter = this.filter('lowpass', 700, 0.4);
      const g = this.gain(0); this.padFilter.connect(g); g.connect(this.master); g.connect(this.verb);
      for (const [f, type] of [[130.81, 'sine'], [196, 'triangle'], [261.63, 'sine'], [329.63, 'triangle'], [392, 'sine']]) for (const det of [-6, 6]) {
        const o = ctx.createOscillator(), v = this.gain(0.026); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(v).connect(this.padFilter); o.start();
      }
      g.gain.setTargetAtTime(0.5 * m.pad, ctx.currentTime, 2.5);
    }
    this.nextBird = ctx.currentTime + 1.5;
  }
  gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  filter(type, f, q = 0.7) { const n = this.ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; }
  get ready() { return !!this.ctx && this.enabled && this.ctx.state === 'running'; }

  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.25); }
  setUnderwater(u) { if (this.ctx && this.under !== u) { this.under = u; this.muffle.frequency.setTargetAtTime(u ? 420 : 20000, this.ctx.currentTime, 0.06); } }

  // indoor 0..1 shelters from the wind and adds room · surf: { phase 0..1 (0 = breaking), dist (m) } from ocean.surfInfo
  update({ indoor = 0, surf = null, nearWater = 0 } = {}) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, L = this.layers, m = this.mix, to = (p, v, k = 0.4) => p.setTargetAtTime(v, t, k);
    const gust = 0.55 + 0.3 * Math.sin(t * 0.13) + 0.15 * Math.sin(t * 0.41 + 1.3) + 0.1 * Math.sin(t * 1.07), shelter = 1 - 0.5 * indoor;
    if (L.wind) { to(L.wind.g.gain, 0.16 * m.wind * gust * shelter); to(L.wind.f.frequency, 300 + 260 * gust); }
    if (L.leaves) to(L.leaves.g.gain, 0.045 * m.leaves * gust * gust * shelter);
    if (L.lap) to(L.lap.g.gain, 0.12 * m.water * nearWater * (0.6 + 0.4 * Math.sin(t * 1.7) * Math.sin(t * 0.9)), 0.2);
    if (L.surf) {
      const T = 8.5, s = (surf?.phase ?? 0.5) * T, att = 1 / (1 + (surf?.dist ?? 60) / 22);
      const crash = Math.exp(-s / 1.6) * Math.min(1, s / 0.25 + 0.05) + Math.exp(-(((T - s) / 0.6) ** 2)) * 0.25, wash = Math.exp(-(((s - 2.2) / 1.4) ** 2));
      to(L.surf.g.gain, ((0.22 + 1.1 * crash) * att + 0.05) * m.sea, 0.08); to(L.surf.f.frequency, 380 + 2400 * crash * att, 0.08);
      to(L.wash.g.gain, 0.4 * wash * att * att * m.sea, 0.15);
    }
    if (this.verbGain) to(this.verbGain.gain, this.reverb * (1 + 2.5 * indoor), 0.3);
    if (m.birds && t > this.nextBird) { this.bird(m.birds); this.nextBird = t + (2.5 + Math.random() * 8) / Math.max(0.3, m.birds); }
  }

  // ---------- one-shots ----------
  env(peak, attack, decay, t = this.ctx.currentTime) { const g = this.gain(0); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); return g; }
  hiss(type, f0, f1, q, peak, attack, decay, room = true) {
    const t = this.ctx.currentTime, s = this.ctx.createBufferSource(), f = this.filter(type, f0, q), e = this.env(peak, attack, decay, t);
    s.buffer = this.noise; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    s.connect(f).connect(e); e.connect(this.master); if (room) e.connect(this.verb);
    s.start(t, Math.random() * 3, attack + decay + 0.1);
  }
  tone(f0, f1, peak, decay, { type = 'sine', delay = 0, attack = 0.006, room = true } = {}) {
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), e = this.env(peak, attack, decay, t);
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + decay);
    o.connect(e); e.connect(this.master); if (room) e.connect(this.verb);
    o.start(t); o.stop(t + attack + decay + 0.05);
  }
  // surface: 'stone' | 'wood' | 'sand' | 'grass'
  step(strength = 0.5, surface = 'stone') {
    if (!this.ready) return;
    const r = 0.85 + Math.random() * 0.3;
    if (surface === 'sand' || surface === 'grass') return this.hiss('bandpass', (surface === 'sand' ? 1900 : 2900) * r, 900, 0.6, 0.16 * strength, 0.02, 0.13, false);
    this.hiss('bandpass', (surface === 'wood' ? 700 : 1500) * r, 500, 0.9, 0.3 * strength, 0.004, 0.09);
    this.tone(surface === 'wood' ? 170 : 140, 60, (surface === 'wood' ? 0.2 : 0.12) * strength, 0.06, { room: surface === 'wood' });
  }
  wade(strength = 0.5) { if (this.ready) { this.hiss('bandpass', 2400, 900, 0.8, 0.22 * strength, 0.03, 0.26); this.hiss('bandpass', 700, 300, 1.4, 0.3 * strength, 0.03, 0.36); } }
  splash(strength = 0.6) { if (this.ready) { const s = Math.min(strength, 1.3); this.hiss('lowpass', 1800 + 3000 * s, 260, 0.7, 0.25 + 0.9 * s, 0.015, 0.3 + s, false); } }
  whoosh(vol = 0.12) { if (this.ready) this.hiss('bandpass', 300, 2400, 1.2, vol, 0.3, 0.5, false); }
  click() { if (this.ready) this.tone(1200, 700, 0.05, 0.05); }
  note(k = 0, vol = 0.14, delay = 0) { if (this.ready) { const f = SCALE[k % SCALE.length]; this.tone(f, f, vol, 0.9, { delay }); this.tone(f * 4, f * 4, vol * 0.25, 0.25, { delay }); } }
  pop(strength = 1) { if (this.ready) { this.tone(420, 90, 0.4 * strength, 0.3, { attack: 0.01 }); [0, 2, 4].forEach((n, i) => this.note(n, 0.08 * strength, 0.08 + i * 0.07)); } }
  bird(level = 1) {
    const ctx = this.ctx, pan = ctx.createStereoPanner(), g = this.gain((0.02 + Math.random() * 0.025) * Math.min(1, level + 0.3));
    pan.pan.value = Math.random() * 1.6 - 0.8; g.connect(pan).connect(this.master);
    const base = 2600 + Math.random() * 1800;
    for (let i = 0, n = 2 + Math.floor(Math.random() * 5), t = ctx.currentTime + 0.05; i < n; i++) {
      const o = ctx.createOscillator(), dur = 0.05 + Math.random() * 0.07, e = this.env(1, 0.008, dur, t), f0 = base * (0.9 + Math.random() * 0.25);
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * (Math.random() < 0.5 ? 1.35 : 0.72), t + dur);
      o.connect(e).connect(g); o.start(t); o.stop(t + dur + 0.05); t += dur + 0.04 + Math.random() * 0.09;
    }
  }
}
