// Quiet ambience, all synthesized: wind in the pines, distant birds, footsteps on stone (with a little hall reverb).
export class PavilionAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.indoor = 0;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    this.master.connect(ctx.destination);

    // pink noise (Paul Kellet's filter), 4 s loop
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    // smooth the loop point
    for (let i = 0; i < 2000; i++) { const k = i / 2000; d[i] = d[i] * k + d[len - 2000 + i] * (1 - k); }
    this.noise = buf;

    const loop = (rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    // wind: low roar
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 0.3;
    const wg = ctx.createGain(); wg.gain.value = 0.1;
    loop(0.9).connect(lp).connect(wg).connect(this.master);
    // needles rustling
    const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 3200; hp.Q.value = 0.5;
    const rg = ctx.createGain(); rg.gain.value = 0.015;
    loop(1.1).connect(hp).connect(rg).connect(this.master);
    this.wind = { lp, wg, rg };

    // a small hall reverb for the footsteps
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 3.2) * (i < 300 ? i / 300 : 1);
    }
    this.verb = ctx.createConvolver();
    this.verb.buffer = ir;
    this.verbGain = ctx.createGain();
    this.verbGain.gain.value = 0.12;
    this.verb.connect(this.verbGain).connect(this.master);

    this.nextBird = ctx.currentTime + 1.5;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.25);
  }

  update({ indoor = 0 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const gust = 0.55 + 0.3 * Math.sin(t * 0.13) + 0.15 * Math.sin(t * 0.41 + 1.3) + 0.1 * Math.sin(t * 1.07);
    const shelter = 1 - 0.45 * indoor;
    this.wind.wg.gain.setTargetAtTime(0.09 * gust * shelter, t, 0.4);
    this.wind.lp.frequency.setTargetAtTime(300 + 260 * gust, t, 0.4);
    this.wind.rg.gain.setTargetAtTime(0.018 * gust * gust * shelter, t, 0.4);
    this.verbGain.gain.setTargetAtTime(0.1 + 0.3 * indoor, t, 0.3);
    if (t > this.nextBird) {
      this.bird();
      this.nextBird = t + 2.5 + Math.random() * 8;
    }
  }

  // a short phrase of chirps somewhere in the trees
  bird() {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.05;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    const g = ctx.createGain(); g.gain.value = 0.02 + Math.random() * 0.025;
    lp.connect(g).connect(pan).connect(this.master);
    const n = 2 + Math.floor(Math.random() * 5);
    const base = 2600 + Math.random() * 1800;
    let t = t0;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator();
      const e = ctx.createGain();
      o.type = 'sine';
      const f0 = base * (0.9 + Math.random() * 0.25), f1 = f0 * (Math.random() < 0.5 ? 1.35 : 0.72);
      const dur = 0.05 + Math.random() * 0.07;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(1, t + 0.008);
      e.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(e).connect(lp);
      o.start(t); o.stop(t + dur + 0.02);
      t += dur + 0.04 + Math.random() * 0.09;
    }
  }

  // a foot moving through shallow water: a low gurgle under a bright splash
  wade(strength = 0.5) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const [f0, f1, q, g, d] of [[2400, 900, 0.8, 0.22, 0.28], [700, 300, 1.4, 0.3, 0.38]]) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0 * (0.85 + Math.random() * 0.3), t);
      bp.frequency.exponentialRampToValueAtTime(f1, t + d);
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(g * strength, t + 0.03);
      e.gain.exponentialRampToValueAtTime(0.001, t + d);
      src.connect(bp).connect(e);
      e.connect(this.master);
      e.connect(this.verb);
      src.start(t, Math.random() * 3, d + 0.05);
    }
  }

  // footstep on stone
  step(strength = 0.5) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300 + Math.random() * 500; bp.Q.value = 0.9;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(0.32 * strength, t + 0.004);
    e.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(bp).connect(e);
    e.connect(this.master);
    e.connect(this.verb);
    src.start(t, Math.random() * 3, 0.12);
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.05);
    og.gain.setValueAtTime(0.12 * strength, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(og).connect(this.master);
    o.start(t); o.stop(t + 0.08);
  }
}
