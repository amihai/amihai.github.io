// Procedural ambient sound: surf synced with the breaking waves, swash hiss, wind.
export class OceanAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const len = ctx.sampleRate * 6;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5 * 0.6 + w * 0.08;
      }
    }
    const src = (rate = 1) => {
      const s = ctx.createBufferSource();
      s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
      s.start(0, Math.random() * 5);
      return s;
    };
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);

    this.surfFilter = ctx.createBiquadFilter();
    this.surfFilter.type = 'lowpass'; this.surfFilter.frequency.value = 600; this.surfFilter.Q.value = 0.3;
    this.surfGain = ctx.createGain(); this.surfGain.gain.value = 0.2;
    src(1).connect(this.surfFilter).connect(this.surfGain).connect(this.master);

    this.washFilter = ctx.createBiquadFilter();
    this.washFilter.type = 'bandpass'; this.washFilter.frequency.value = 2200; this.washFilter.Q.value = 0.5;
    this.washGain = ctx.createGain(); this.washGain.gain.value = 0.0;
    src(1.3).connect(this.washFilter).connect(this.washGain).connect(this.master);

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 420; this.windFilter.Q.value = 0.9;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.05;
    src(0.7).connect(this.windFilter).connect(this.windGain).connect(this.master);

    this.lapFilter = ctx.createBiquadFilter();
    this.lapFilter.type = 'bandpass'; this.lapFilter.frequency.value = 900; this.lapFilter.Q.value = 1.4;
    this.lapGain = ctx.createGain(); this.lapGain.gain.value = 0;
    src(0.9).connect(this.lapFilter).connect(this.lapGain).connect(this.master);
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.3);
  }

  // phase: shore-wave phase at the breaking zone nearest to the listener (0 = crest breaking)
  update({ phase, distToSurf, height, overWater, time }) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const T = 8.5;
    const s = phase * T; // seconds since the wave broke
    const crash = Math.exp(-s / 1.6) * Math.min(1, s / 0.25 + 0.05) + Math.exp(-Math.pow((T - s) / 0.6, 2)) * 0.25;
    const wash = Math.exp(-Math.pow((s - 2.2) / 1.4, 2));
    const att = 1 / (1 + distToSurf / 22);
    this.surfGain.gain.setTargetAtTime((0.16 + 0.9 * crash) * att + 0.04, now, 0.08);
    this.surfFilter.frequency.setTargetAtTime(380 + 2400 * crash * att, now, 0.08);
    this.washGain.gain.setTargetAtTime(0.14 * wash * att * att * 2.2, now, 0.15);
    const gust = 0.5 + 0.5 * Math.sin(time * 0.31) * Math.sin(time * 0.13 + 1.0);
    this.windGain.gain.setTargetAtTime(0.025 + 0.06 * gust * Math.min(1, 0.4 + height / 8), now, 0.4);
    this.windFilter.frequency.setTargetAtTime(330 + 260 * gust, now, 0.4);
    const lap = overWater ? 0.05 * (0.6 + 0.4 * Math.sin(time * 1.7) * Math.sin(time * 0.9)) : 0;
    this.lapGain.gain.setTargetAtTime(lap, now, 0.2);
  }
}
